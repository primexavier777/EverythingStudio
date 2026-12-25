"""MetaNova Runtime Services:
- #10 Failover event telemetry & ordered fallback helpers
- #22 + #23 Per-agent permission modes & scoped tool approvals
- #5 + #6 Durable task queue with pause/resume/cancel/reassign & crash recovery
- #7 Scheduled routines (interval / daily / 5-field cron) dispatching into the queue
"""
import collections
import concurrent.futures
import datetime
import json
import os
import re
import threading
import time
import uuid

from paths import BASE_DIR

PROJECTS_DIR = os.path.join(BASE_DIR, "Projects")
QUEUE_PATH = os.path.join(PROJECTS_DIR, "studio_task_queue.json")
ROUTINES_PATH = os.path.join(PROJECTS_DIR, "studio_routines.json")
APPROVALS_PATH = os.path.join(PROJECTS_DIR, "studio_approvals.json")
CHECKPOINTS_DIR = os.path.join(PROJECTS_DIR, "checkpoints")

ORCH_MODES = ("sequential", "concurrent", "manager", "group_chat")
ORCH_MODE_LABELS = {
    "sequential": "Sıralı",
    "concurrent": "Paralel",
    "manager": "Yönetici",
    "group_chat": "Grup Sohbet",
}

_LOCK = threading.RLock()
_SERVICES_STARTED = False
_STOP_EVENT = threading.Event()

# ---------------------------------------------------------------------------
# Atomic JSON helpers
# ---------------------------------------------------------------------------
def _read_json(path, default):
    if not os.path.isfile(path):
        return default
    try:
        with open(path, "r", encoding="utf-8-sig") as f:
            return json.load(f)
    except Exception:
        return default


def _write_json_atomic(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.{os.getpid()}.{threading.get_ident()}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def _now_iso():
    return datetime.datetime.now().isoformat(timespec="seconds")


# ---------------------------------------------------------------------------
# #10 Failover event telemetry
# ---------------------------------------------------------------------------
_FAILOVER_EVENTS = collections.deque(maxlen=60)


def record_failover_event(from_model, to_model, reason, status_code=None, source="chat"):
    with _LOCK:
        ev = {
            "id": f"fo-{uuid.uuid4().hex[:8]}",
            "ts": _now_iso(),
            "from": str(from_model or ""),
            "to": str(to_model or ""),
            "reason": str(reason or "")[:240],
            "statusCode": status_code,
            "source": source,
        }
        _FAILOVER_EVENTS.appendleft(ev)
        return ev


def get_failover_events(limit=25):
    with _LOCK:
        return list(_FAILOVER_EVENTS)[:max(1, int(limit or 25))]


def clear_failover_events():
    with _LOCK:
        _FAILOVER_EVENTS.clear()
    return True


# ---------------------------------------------------------------------------
# #22 + #23 Permission modes & scoped approvals
# ---------------------------------------------------------------------------
PERMISSION_MODES = ("workspace_only", "ask_first", "full_access")
APPROVAL_SCOPES = ("once", "conversation", "always_bot", "deny")

# Tools that mutate state, run shell commands, or control external apps
RISKY_TOOLS = {
    "write_file",
    "run_command",
    "app_control",
    "blender_execute",
    "install_local_app",
    "trello_create_card",
    "trello_update_card",
    "trello_create_list",
    "create_dashboard_page",
    "delete_dashboard_page",
}

WRITE_TOOLS = {"write_file"}
COMMAND_TOOLS = {"run_command", "app_control", "blender_execute", "install_local_app"}

# In-memory scopes:
#   conversation: set of (agent_id, tool_name, conversation_id)
#   once_grants: dict of (agent_id, tool_name) -> count
_CONV_GRANTS = set()
_ONCE_GRANTS = {}


def normalize_permission_mode(mode):
    m = str(mode or "").strip().lower()
    if m in PERMISSION_MODES:
        return m
    return "ask_first"


def _load_approvals_store():
    raw = _read_json(APPROVALS_PATH, {"pending": [], "alwaysBot": [], "history": []})
    if not isinstance(raw, dict):
        raw = {"pending": [], "alwaysBot": [], "history": []}
    raw.setdefault("pending", [])
    raw.setdefault("alwaysBot", [])
    raw.setdefault("history", [])
    return raw


def _save_approvals_store(store):
    if len(store.get("history", [])) > 150:
        store["history"] = store["history"][-150:]
    _write_json_atomic(APPROVALS_PATH, store)


def _summarize_args(tool_name, args):
    if not isinstance(args, dict):
        return str(args or "")[:180]
    for key in ("command", "path", "app_name", "name", "title", "url"):
        if args.get(key):
            return f"{key}={str(args[key])[:160]}"
    return json.dumps(args, ensure_ascii=False)[:180]


def _is_path_inside(target_path, root_path):
    if not target_path or not root_path:
        return False
    try:
        tp = os.path.abspath(target_path).lower()
        rp = os.path.abspath(root_path).lower()
        return os.path.commonpath([tp, rp]) == rp
    except ValueError:
        return False


def check_tool_permission(agent, tool_name, args=None, conversation_id=""):
    """Evaluate #22 permissionMode and #23 scoped approvals.

    Returns dict:
      {"allowed": True, "reason": "..."}
      or
      {"allowed": False, "requiresApproval": True, "approval": {...}, "reason": "..."}
      or
      {"allowed": False, "requiresApproval": False, "reason": "..."}
    """
    tname = str(tool_name or "").strip()
    if tname not in RISKY_TOOLS:
        return {"allowed": True, "reason": "read_only_or_safe"}

    aid = str((agent or {}).get("id") or "studio").strip()
    aname = str((agent or {}).get("name") or "MetaNova").strip()
    mode = normalize_permission_mode((agent or {}).get("permissionMode"))
    ws_path = str((agent or {}).get("workspacePath") or "").strip()
    args = args if isinstance(args, dict) else {}

    # Full access bypasses approval prompts (still subject to studio_tools safety regex/roots)
    if mode == "full_access":
        return {"allowed": True, "reason": "full_access"}

    # Workspace-only mode: allow writes strictly inside workspacePath; deny commands or outside paths
    if mode == "workspace_only":
        if tname in WRITE_TOOLS:
            target = str(args.get("path") or "").strip()
            if ws_path and _is_path_inside(target, ws_path):
                return {"allowed": True, "reason": "inside_agent_workspace"}
            return {
                "allowed": False,
                "requiresApproval": False,
                "reason": f"workspace_only modu: '{aname}' yalnızca kendi çalışma klasörüne ({ws_path or 'tanımsız'}) yazabilir.",
            }
        if tname in COMMAND_TOOLS:
            return {
                "allowed": False,
                "requiresApproval": False,
                "reason": f"workspace_only modu: '{aname}' için komut/uygulama çalıştırma kapalı.",
            }

    # Check existing scoped grants (#23)
    with _LOCK:
        once_key = (aid, tname)
        if _ONCE_GRANTS.get(once_key, 0) > 0:
            _ONCE_GRANTS[once_key] -= 1
            if _ONCE_GRANTS[once_key] <= 0:
                _ONCE_GRANTS.pop(once_key, None)
            return {"allowed": True, "reason": "granted_once"}

        conv_key = (aid, tname, str(conversation_id or ""))
        if conversation_id and conv_key in _CONV_GRANTS:
            return {"allowed": True, "reason": "granted_conversation"}

        store = _load_approvals_store()
        for g in store["alwaysBot"]:
            if g.get("agentId") == aid and g.get("tool") == tname:
                return {"allowed": True, "reason": "granted_always_bot"}

        # Create pending approval request (deduplicate identical pending)
        summary = _summarize_args(tname, args)
        for p in store["pending"]:
            if p.get("agentId") == aid and p.get("tool") == tname and p.get("summary") == summary:
                return {
                    "allowed": False,
                    "requiresApproval": True,
                    "approval": p,
                    "reason": f"Onay bekleniyor ({tname}): {p['id']}",
                }

        req = {
            "id": f"apr-{uuid.uuid4().hex[:8]}",
            "agentId": aid,
            "agentName": aname,
            "tool": tname,
            "summary": summary,
            "args": args,
            "conversationId": str(conversation_id or ""),
            "createdAt": _now_iso(),
            "status": "pending",
        }
        store["pending"].append(req)
        _save_approvals_store(store)
        return {
            "allowed": False,
            "requiresApproval": True,
            "approval": req,
            "reason": f"Onay gerekli ({tname}). Otomasyon & Kuyruk → Onaylar panelinden izin verin.",
        }


def list_approvals():
    with _LOCK:
        store = _load_approvals_store()
        return {
            "ok": True,
            "pending": list(store.get("pending", [])),
            "alwaysBot": list(store.get("alwaysBot", [])),
            "history": list(reversed(store.get("history", [])[-40:])),
            "conversationGrantCount": len(_CONV_GRANTS),
        }


def decide_approval(approval_id, scope):
    sc = str(scope or "").strip().lower()
    if sc not in APPROVAL_SCOPES:
        return {"ok": False, "error": f"Geçersiz onay kapsamı: {scope}"}
    with _LOCK:
        store = _load_approvals_store()
        target = next((p for p in store["pending"] if p.get("id") == approval_id), None)
        if not target:
            return {"ok": False, "error": "Onay isteği bulunamadı."}
        store["pending"] = [p for p in store["pending"] if p.get("id") != approval_id]

        aid = target.get("agentId") or "studio"
        tname = target.get("tool") or ""
        cid = target.get("conversationId") or ""

        if sc == "once":
            key = (aid, tname)
            _ONCE_GRANTS[key] = _ONCE_GRANTS.get(key, 0) + 1
        elif sc == "conversation":
            _CONV_GRANTS.add((aid, tname, cid))
        elif sc == "always_bot":
            exists = any(g.get("agentId") == aid and g.get("tool") == tname for g in store["alwaysBot"])
            if not exists:
                store["alwaysBot"].append({
                    "id": f"gr-{uuid.uuid4().hex[:8]}",
                    "agentId": aid,
                    "agentName": target.get("agentName") or aid,
                    "tool": tname,
                    "createdAt": _now_iso(),
                })

        hist = dict(target)
        hist["status"] = "denied" if sc == "deny" else "approved"
        hist["scope"] = sc
        hist["decidedAt"] = _now_iso()
        store["history"].append(hist)
        _save_approvals_store(store)
        return {"ok": True, "decision": hist, **list_approvals()}


def revoke_always_approval(grant_id):
    with _LOCK:
        store = _load_approvals_store()
        before = len(store["alwaysBot"])
        store["alwaysBot"] = [g for g in store["alwaysBot"] if g.get("id") != grant_id]
        _save_approvals_store(store)
        return {"ok": len(store["alwaysBot"]) != before, **list_approvals()}


# ---------------------------------------------------------------------------
# #5 + #6 Durable task queue & crash/session recovery
# ---------------------------------------------------------------------------
def _load_queue():
    raw = _read_json(QUEUE_PATH, {"tasks": [], "lastRecoveryAt": "", "recoveredCount": 0})
    if not isinstance(raw, dict):
        raw = {"tasks": [], "lastRecoveryAt": "", "recoveredCount": 0}
    raw.setdefault("tasks", [])
    return raw


def _save_queue(store):
    if len(store.get("tasks", [])) > 200:
        store["tasks"] = store["tasks"][-200:]
    _write_json_atomic(QUEUE_PATH, store)


def recover_interrupted_tasks():
    """#6 Crash/session recovery: convert any orphaned 'running' tasks to 'paused'."""
    with _LOCK:
        store = _load_queue()
        recovered = 0
        for t in store["tasks"]:
            if t.get("status") == "running":
                t["status"] = "paused"
                t["recoveredFromCrash"] = True
                t["updatedAt"] = _now_iso()
                t["error"] = "Oturum/sunucu yeniden başlatıldığı için duraklatıldı (sürdürülebilir)."
                recovered += 1
        if recovered > 0:
            store["lastRecoveryAt"] = _now_iso()
            store["recoveredCount"] = int(store.get("recoveredCount", 0)) + recovered
            _save_queue(store)
        return {"ok": True, "recovered": recovered, "tasks": store["tasks"]}


def list_queue():
    with _LOCK:
        store = _load_queue()
        tasks = list(reversed(store.get("tasks", [])))
        counts = collections.Counter(t.get("status", "queued") for t in tasks)
        recovered_pending = sum(1 for t in tasks if t.get("recoveredFromCrash") and t.get("status") == "paused")
        return {
            "ok": True,
            "tasks": tasks,
            "counts": dict(counts),
            "recoveredPending": recovered_pending,
            "lastRecoveryAt": store.get("lastRecoveryAt", ""),
        }


def enqueue_task(title, prompt, agent_id="", agent_name="", source="manual", routine_id="", priority=5):
    title = str(title or "").strip() or (str(prompt or "").strip()[:60] or "Görev")
    prompt = str(prompt or "").strip()
    if not prompt:
        return {"ok": False, "error": "Görev içeriği (prompt) boş olamaz."}
    with _LOCK:
        store = _load_queue()
        task = {
            "id": f"tsk-{uuid.uuid4().hex[:8]}",
            "title": title[:120],
            "prompt": prompt,
            "agentId": str(agent_id or "").strip(),
            "agentName": str(agent_name or "").strip() or "MetaNova",
            "source": source,
            "routineId": routine_id,
            "priority": int(priority or 5),
            "status": "queued",
            "attempts": 0,
            "result": "",
            "error": "",
            "modelUsed": "",
            "recoveredFromCrash": False,
            "createdAt": _now_iso(),
            "updatedAt": _now_iso(),
        }
        store["tasks"].append(task)
        _save_queue(store)
        return {"ok": True, "task": task, **list_queue()}


def queue_action(task_id, action, agent_id="", agent_name=""):
    act = str(action or "").strip().lower()
    with _LOCK:
        store = _load_queue()
        task = next((t for t in store["tasks"] if t.get("id") == task_id), None)
        if not task:
            return {"ok": False, "error": "Görev bulunamadı."}

        if act == "pause":
            if task["status"] in ("queued", "running"):
                task["status"] = "paused"
                task["updatedAt"] = _now_iso()
        elif act == "resume":
            if task["status"] in ("paused", "failed", "waiting_approval"):
                task["status"] = "queued"
                task["recoveredFromCrash"] = False
                task["error"] = ""
                task["updatedAt"] = _now_iso()
        elif act == "cancel":
            if task["status"] in ("queued", "running", "paused", "waiting_approval"):
                task["status"] = "cancelled"
                task["updatedAt"] = _now_iso()
        elif act == "retry":
            task["status"] = "queued"
            task["recoveredFromCrash"] = False
            task["error"] = ""
            task["updatedAt"] = _now_iso()
        elif act == "reassign":
            if agent_id:
                task["agentId"] = str(agent_id).strip()
            if agent_name:
                task["agentName"] = str(agent_name).strip()
            if task["status"] in ("paused", "failed"):
                task["status"] = "queued"
                task["recoveredFromCrash"] = False
                task["error"] = ""
            task["updatedAt"] = _now_iso()
        elif act == "remove":
            store["tasks"] = [t for t in store["tasks"] if t.get("id") != task_id]
        else:
            return {"ok": False, "error": f"Geçersiz işlem: {act}"}

        _save_queue(store)
        return {"ok": True, "task": task if act != "remove" else None, **list_queue()}


def _claim_next_task():
    with _LOCK:
        store = _load_queue()
        candidates = [t for t in store["tasks"] if t.get("status") == "queued"]
        if not candidates:
            return None
        candidates.sort(key=lambda t: (int(t.get("priority", 5)), t.get("createdAt", "")))
        chosen = candidates[0]
        chosen["status"] = "running"
        chosen["attempts"] = int(chosen.get("attempts", 0)) + 1
        chosen["startedAt"] = _now_iso()
        chosen["updatedAt"] = _now_iso()
        chosen["error"] = ""
        _save_queue(store)
        return dict(chosen)


def _finish_task(task_id, status, result="", error="", model_used=""):
    with _LOCK:
        store = _load_queue()
        for t in store["tasks"]:
            if t.get("id") == task_id:
                # Respect user cancellation/pause made while running
                if t.get("status") in ("cancelled", "paused") and status == "completed":
                    break
                t["status"] = status
                t["result"] = str(result or "")[:6000]
                t["error"] = str(error or "")[:1200]
                t["modelUsed"] = str(model_used or "")
                t["finishedAt"] = _now_iso()
                t["updatedAt"] = _now_iso()
                break
        _save_queue(store)


def _execute_queued_task(task):
    """Run one queued task through studio_bridge with failover & agent prompt."""
    import studio_bridge

    agents = studio_bridge.read_studio_agents()
    agent = None
    aid = task.get("agentId") or ""
    aname = task.get("agentName") or ""
    if aid:
        agent = next((a for a in agents if a.get("id") == aid), None)
    if not agent and aname:
        agent = next((a for a in agents if (a.get("name") or "").lower() == aname.lower()), None)

    sys_prompt = (
        (agent.get("description") if agent else "")
        or "Sen MetaNova otonom görev ajanısın. Kısa, net ve Türkçe yanıt ver."
    )
    preferred_model = (agent.get("model") if agent else None) or None
    msgs = [
        {"role": "system", "content": sys_prompt},
        {"role": "user", "content": f"Görev: {task.get('title')}\n\n{task.get('prompt')}"},
    ]
    try:
        out = studio_bridge.call_planner_agent_loop(
            msgs,
            temperature=0.35,
            max_tokens=1800,
            preferred_model=preferred_model,
            max_rounds=6,
            agent_ctx=agent,
            conversation_id=f"queue:{task.get('id')}",
        )
        txt = out[0] if isinstance(out, tuple) else str(out)
        model_used = out[1] if isinstance(out, tuple) and len(out) > 1 else ""
        _finish_task(task["id"], "completed", result=txt, model_used=model_used)
    except Exception as exc:
        _finish_task(task["id"], "failed", error=str(exc))


# ---------------------------------------------------------------------------
# #7 Scheduled routines (Routines / cron)
# ---------------------------------------------------------------------------
def _load_routines():
    raw = _read_json(ROUTINES_PATH, {"routines": []})
    if not isinstance(raw, dict):
        raw = {"routines": []}
    raw.setdefault("routines", [])
    return raw


def _save_routines(store):
    _write_json_atomic(ROUTINES_PATH, store)


def _cron_field_matches(expr, val, min_v, max_v):
    expr = str(expr or "*").strip()
    if expr == "*":
        return True
    for part in expr.split(","):
        part = part.strip()
        if not part:
            continue
        if part.startswith("*/"):
            step = int(part[2:])
            if step > 0 and (val - min_v) % step == 0:
                return True
        elif "-" in part:
            a, b = part.split("-", 1)
            if int(a) <= val <= int(b):
                return True
        elif part.isdigit() and int(part) == val:
            return True
    return False


def _matches_5field_cron(cron_expr, dt):
    parts = str(cron_expr or "").split()
    if len(parts) != 5:
        return False
    minute, hour, dom, month, dow = parts
    # Python weekday: Mon=0..Sun=6; cron: Sun=0..Sat=6
    cron_dow = (dt.weekday() + 1) % 7
    try:
        return (
            _cron_field_matches(minute, dt.minute, 0, 59)
            and _cron_field_matches(hour, dt.hour, 0, 23)
            and _cron_field_matches(dom, dt.day, 1, 31)
            and _cron_field_matches(month, dt.month, 1, 12)
            and _cron_field_matches(dow, cron_dow, 0, 6)
        )
    except ValueError:
        return False


def _is_routine_due(r, now_dt):
    if not r.get("enabled", True):
        return False
    stype = str(r.get("scheduleType") or "every_minutes").lower()
    last_ts = float(r.get("lastRunEpoch") or 0)
    now_ts = now_dt.timestamp()
    last_min_key = str(r.get("lastRunMinuteKey") or "")
    cur_min_key = now_dt.strftime("%Y-%m-%d %H:%M")

    if stype == "every_minutes":
        mins = max(1, int(r.get("intervalMinutes") or 60))
        return (now_ts - last_ts) >= (mins * 60)

    if stype == "daily_at":
        hhmm = str(r.get("dailyAt") or "09:00").strip()
        if not re.match(r"^\d{2}:\d{2}$", hhmm):
            return False
        if now_dt.strftime("%H:%M") == hhmm and last_min_key != cur_min_key:
            return True
        return False

    if stype == "cron":
        expr = str(r.get("cron") or "").strip()
        if expr and _matches_5field_cron(expr, now_dt) and last_min_key != cur_min_key:
            return True
        return False

    return False


def list_routines():
    with _LOCK:
        store = _load_routines()
        return {"ok": True, "routines": list(store.get("routines", []))}


def save_routine(payload):
    if not isinstance(payload, dict):
        return {"ok": False, "error": "Geçersiz veri."}
    rid = str(payload.get("id") or "").strip()
    name = str(payload.get("name") or "").strip()
    prompt = str(payload.get("prompt") or "").strip()
    if not name or not prompt:
        return {"ok": False, "error": "Rutin adı ve prompt zorunludur."}

    stype = str(payload.get("scheduleType") or "every_minutes").strip().lower()
    if stype not in ("every_minutes", "daily_at", "cron"):
        stype = "every_minutes"

    entry = {
        "id": rid or f"rtn-{uuid.uuid4().hex[:8]}",
        "name": name[:100],
        "prompt": prompt,
        "agentId": str(payload.get("agentId") or "").strip(),
        "agentName": str(payload.get("agentName") or "").strip() or "Oyun Mimarı",
        "scheduleType": stype,
        "intervalMinutes": max(1, int(payload.get("intervalMinutes") or 60)),
        "dailyAt": str(payload.get("dailyAt") or "09:00").strip(),
        "cron": str(payload.get("cron") or "0 9 * * *").strip(),
        "enabled": bool(payload.get("enabled", True)),
        "updatedAt": _now_iso(),
    }

    with _LOCK:
        store = _load_routines()
        idx = next((i for i, r in enumerate(store["routines"]) if r.get("id") == entry["id"]), None)
        if idx is not None:
            prev = store["routines"][idx]
            entry["createdAt"] = prev.get("createdAt") or _now_iso()
            entry["lastRunAt"] = prev.get("lastRunAt", "")
            entry["lastRunEpoch"] = prev.get("lastRunEpoch", 0)
            entry["lastRunMinuteKey"] = prev.get("lastRunMinuteKey", "")
            entry["runCount"] = int(prev.get("runCount", 0))
            store["routines"][idx] = entry
        else:
            entry["createdAt"] = _now_iso()
            entry["lastRunAt"] = ""
            entry["lastRunEpoch"] = 0
            entry["lastRunMinuteKey"] = ""
            entry["runCount"] = 0
            store["routines"].append(entry)
        _save_routines(store)
        return {"ok": True, "routine": entry, **list_routines()}


def toggle_routine(routine_id):
    with _LOCK:
        store = _load_routines()
        target = next((r for r in store["routines"] if r.get("id") == routine_id), None)
        if not target:
            return {"ok": False, "error": "Rutin bulunamadı."}
        target["enabled"] = not bool(target.get("enabled", True))
        target["updatedAt"] = _now_iso()
        _save_routines(store)
        return {"ok": True, "routine": target, **list_routines()}


def delete_routine(routine_id):
    with _LOCK:
        store = _load_routines()
        before = len(store["routines"])
        store["routines"] = [r for r in store["routines"] if r.get("id") != routine_id]
        _save_routines(store)
        return {"ok": len(store["routines"]) != before, **list_routines()}


def trigger_routine_now(routine_id):
    with _LOCK:
        store = _load_routines()
        target = next((r for r in store["routines"] if r.get("id") == routine_id), None)
        if not target:
            return {"ok": False, "error": "Rutin bulunamadı."}
        now_dt = datetime.datetime.now()
        target["lastRunAt"] = _now_iso()
        target["lastRunEpoch"] = now_dt.timestamp()
        target["lastRunMinuteKey"] = now_dt.strftime("%Y-%m-%d %H:%M")
        target["runCount"] = int(target.get("runCount", 0)) + 1
        _save_routines(store)
        r_copy = dict(target)
    return enqueue_task(
        title=f"[Rutin] {r_copy['name']}",
        prompt=r_copy["prompt"],
        agent_id=r_copy.get("agentId", ""),
        agent_name=r_copy.get("agentName", ""),
        source="routine",
        routine_id=r_copy["id"],
        priority=4,
    )


def _tick_routines():
    due_ids = []
    now_dt = datetime.datetime.now()
    with _LOCK:
        store = _load_routines()
        changed = False
        for r in store["routines"]:
            if _is_routine_due(r, now_dt):
                r["lastRunAt"] = _now_iso()
                r["lastRunEpoch"] = now_dt.timestamp()
                r["lastRunMinuteKey"] = now_dt.strftime("%Y-%m-%d %H:%M")
                r["runCount"] = int(r.get("runCount", 0)) + 1
                due_ids.append(dict(r))
                changed = True
        if changed:
            _save_routines(store)
    for r in due_ids:
        enqueue_task(
            title=f"[Rutin] {r['name']}",
            prompt=r["prompt"],
            agent_id=r.get("agentId", ""),
            agent_name=r.get("agentName", ""),
            source="routine",
            routine_id=r["id"],
            priority=4,
        )


# ---------------------------------------------------------------------------
# Phase 1: Multi-Pattern Orchestration & Durable Checkpoint Engine
# ---------------------------------------------------------------------------
_ORCH_LOCK = threading.RLock()
_ORCH_ACTIVE_THREADS = {}


def _orch_path(run_id):
    os.makedirs(CHECKPOINTS_DIR, exist_ok=True)
    safe = re.sub(r"[^a-zA-Z0-9_-]", "", str(run_id or ""))
    return os.path.join(CHECKPOINTS_DIR, f"{safe}.json")


def _load_orch_run(run_id):
    p = _orch_path(run_id)
    data = _read_json(p, None)
    return data if isinstance(data, dict) else None


def _save_orch_run(run):
    if not isinstance(run, dict) or not run.get("runId"):
        return
    run["updatedAt"] = _now_iso()
    _write_json_atomic(_orch_path(run["runId"]), run)


def list_orchestration_runs(limit=15):
    with _ORCH_LOCK:
        os.makedirs(CHECKPOINTS_DIR, exist_ok=True)
        runs = []
        for fn in os.listdir(CHECKPOINTS_DIR):
            if not fn.endswith(".json"):
                continue
            d = _read_json(os.path.join(CHECKPOINTS_DIR, fn), None)
            if isinstance(d, dict) and d.get("runId"):
                runs.append(d)
        runs.sort(key=lambda x: x.get("updatedAt") or x.get("createdAt") or "", reverse=True)
        runs = runs[: max(1, int(limit or 15))]
        active = next((r for r in runs if r.get("status") in ("running", "waiting_approval", "paused")), None)
        resumable = sum(1 for r in runs if r.get("status") in ("paused", "failed", "waiting_approval"))
        return {
            "ok": True,
            "modes": [{"id": m, "label": ORCH_MODE_LABELS[m]} for m in ORCH_MODES],
            "runs": runs,
            "activeRun": active,
            "resumableCount": resumable,
        }


def get_orchestration_run(run_id):
    with _ORCH_LOCK:
        run = _load_orch_run(run_id)
        if not run:
            return {"ok": False, "error": "Checkpoint oturumu bulunamadı."}
        return {"ok": True, "run": run}


def recover_interrupted_orchestrations():
    with _ORCH_LOCK:
        os.makedirs(CHECKPOINTS_DIR, exist_ok=True)
        recovered = 0
        for fn in os.listdir(CHECKPOINTS_DIR):
            if not fn.endswith(".json"):
                continue
            p = os.path.join(CHECKPOINTS_DIR, fn)
            run = _read_json(p, None)
            if isinstance(run, dict) and run.get("status") == "running":
                run["status"] = "paused"
                run["recoverable"] = True
                run["lastNote"] = "Sunucu yeniden başlatıldığı için checkpoint noktasında duraklatıldı."
                for ph in run.get("phases", []):
                    for t in ph.get("tasks", []):
                        if t.get("status") == "running":
                            t["status"] = "pending"
                _save_orch_run(run)
                recovered += 1
        return recovered


def _execute_single_orch_step(run, phase_idx, task_idx, handoff_ctx=""):
    import studio_bridge

    ph = run["phases"][phase_idx]
    task = ph["tasks"][task_idx]
    agents = studio_bridge.read_studio_agents()
    aname = (task.get("agent") or "").strip()
    agent = next((a for a in agents if (a.get("name") or "").lower() == aname.lower()), None)
    sys_prompt = (
        (agent.get("description") if agent else "")
        or "Sen MetaNova uzman stüdyo ajanısın. Verilen görevi kısa, uygulanabilir ve Türkçe olarak tamamla."
    )
    preferred_model = (agent.get("model") if agent else None) or None
    mode = run.get("mode", "sequential")
    user_parts = [
        f"Proje: {run.get('title', 'MetaNova Görevi')}",
        f"Aşama {phase_idx + 1}: {ph.get('name', '')}",
        f"Görev: {task.get('title', '')}",
    ]
    if task.get("detail"):
        user_parts.append(f"Detay: {task.get('detail')}")
    if handoff_ctx:
        user_parts.append(f"Önceki Ajan Devri (Handoff Bağlamı):\n{handoff_ctx[-2200:]}")
    if mode == "group_chat":
        user_parts.append("Not: Grup sohbeti modundasın; önceki ajanların çıktılarını değerlendirip bir sonraki adımı netleştir.")
    elif mode == "manager":
        user_parts.append("Not: Yönetici koordinasyon modundasın; sonraki ajana net teslimat özeti bırak.")

    msgs = [
        {"role": "system", "content": sys_prompt},
        {"role": "user", "content": "\n\n".join(user_parts)},
    ]
    out = studio_bridge.call_planner_agent_loop(
        msgs,
        temperature=0.35,
        max_tokens=1600,
        preferred_model=preferred_model,
        max_rounds=5,
        agent_ctx=agent,
        conversation_id=f"orch:{run['runId']}:p{phase_idx}:t{task_idx}",
    )
    txt = out[0] if isinstance(out, tuple) else str(out)
    model_used = out[1] if isinstance(out, tuple) and len(out) > 1 else ""
    return txt, model_used


def _spawn_orch_worker(run_id):
    with _ORCH_LOCK:
        th = _ORCH_ACTIVE_THREADS.get(run_id)
        if th and th.is_alive():
            return
        t = threading.Thread(target=_run_orchestration_worker, args=(run_id,), name=f"es-orch-{run_id}", daemon=True)
        _ORCH_ACTIVE_THREADS[run_id] = t
        t.start()


def _run_orchestration_worker(run_id):
    try:
        while not _STOP_EVENT.is_set():
            with _ORCH_LOCK:
                run = _load_orch_run(run_id)
                if not run or run.get("status") != "running":
                    return
                phases = run.get("phases", [])
                mode = run.get("mode", "sequential")
                cur_pi = None
                for pi, ph in enumerate(phases):
                    if any(t.get("status") not in ("done", "skipped") for t in ph.get("tasks", [])):
                        cur_pi = pi
                        break
                if cur_pi is None:
                    run["status"] = "completed"
                    run["completedAt"] = _now_iso()
                    run["lastNote"] = "Tüm aşamalar ve checkpoint'ler tamamlandı."
                    _save_orch_run(run)
                    return

                # Phase human-in-the-loop gate check
                if run.get("requirePhaseApproval") and cur_pi > 0 and not phases[cur_pi].get("gateApproved"):
                    run["status"] = "waiting_approval"
                    run["currentPhaseIdx"] = cur_pi
                    run["lastNote"] = f"Aşama {cur_pi + 1} ({phases[cur_pi].get('name', '')}) insan onayı bekliyor."
                    _save_orch_run(run)
                    return

                run["currentPhaseIdx"] = cur_pi
                ph = phases[cur_pi]
                pending_indices = [ti for ti, t in enumerate(ph.get("tasks", [])) if t.get("status") not in ("done", "skipped")]
                prev_handoff = run.get("lastHandoffSummary", "")
                if mode == "concurrent" and len(pending_indices) > 1:
                    for ti in pending_indices:
                        ph["tasks"][ti]["status"] = "running"
                        ph["tasks"][ti]["startedAt"] = _now_iso()
                    _save_orch_run(run)
                    run_snap = json.loads(json.dumps(run))
                else:
                    ti = pending_indices[0]
                    ph["tasks"][ti]["status"] = "running"
                    ph["tasks"][ti]["startedAt"] = _now_iso()
                    _save_orch_run(run)
                    run_snap = json.loads(json.dumps(run))
                    pending_indices = [ti]

            # Execute step(s) outside lock
            step_results = []
            if len(pending_indices) > 1:
                with concurrent.futures.ThreadPoolExecutor(max_workers=min(4, len(pending_indices))) as pool:
                    fut_map = {
                        pool.submit(_execute_single_orch_step, run_snap, cur_pi, ti, prev_handoff): ti
                        for ti in pending_indices
                    }
                    for fut in concurrent.futures.as_completed(fut_map):
                        ti = fut_map[fut]
                        try:
                            txt, mdl = fut.result()
                            step_results.append((ti, True, txt, mdl, ""))
                        except Exception as exc:
                            step_results.append((ti, False, "", "", str(exc)))
            else:
                ti = pending_indices[0]
                try:
                    txt, mdl = _execute_single_orch_step(run_snap, cur_pi, ti, prev_handoff)
                    step_results.append((ti, True, txt, mdl, ""))
                except Exception as exc:
                    step_results.append((ti, False, "", "", str(exc)))

            # Persist checkpoint atomically
            with _ORCH_LOCK:
                run = _load_orch_run(run_id)
                if not run:
                    return
                any_failed = False
                for ti, ok, txt, mdl, err in sorted(step_results, key=lambda x: x[0]):
                    t = run["phases"][cur_pi]["tasks"][ti]
                    if ok:
                        t["status"] = "done"
                        t["output"] = str(txt or "")[:5000]
                        t["modelUsed"] = mdl
                        t["error"] = ""
                        t["finishedAt"] = _now_iso()
                        run["completedSteps"] = sum(
                            1 for p in run["phases"] for x in p.get("tasks", []) if x.get("status") == "done"
                        )
                        # Record handoff trail
                        next_agent = ""
                        if ti + 1 < len(run["phases"][cur_pi]["tasks"]):
                            next_agent = run["phases"][cur_pi]["tasks"][ti + 1].get("agent", "")
                        elif cur_pi + 1 < len(run["phases"]) and run["phases"][cur_pi + 1].get("tasks"):
                            next_agent = run["phases"][cur_pi + 1]["tasks"][0].get("agent", "")
                        handoff_rec = {
                            "at": _now_iso(),
                            "phaseIdx": cur_pi,
                            "taskIdx": ti,
                            "fromAgent": t.get("agent") or "MetaNova",
                            "toAgent": next_agent or "Tamamlandı",
                            "summary": str(txt or "")[:360],
                        }
                        run.setdefault("handoffs", []).append(handoff_rec)
                        run["handoffs"] = run["handoffs"][-40:]
                        run["lastHandoffSummary"] = f"[{t.get('agent', 'Ajan')} → {next_agent or 'Sonraki'}]: {str(txt or '')[:900]}"
                    else:
                        any_failed = True
                        t["status"] = "failed"
                        t["error"] = str(err or "Adım hatası")[:800]
                        t["finishedAt"] = _now_iso()
                if any_failed:
                    run["status"] = "failed"
                    run["recoverable"] = True
                    run["lastNote"] = f"Aşama {cur_pi + 1} adımında hata oluştu; checkpoint kaydedildi, kaldığı yerden devam edilebilir."
                    _save_orch_run(run)
                    return
                _save_orch_run(run)
    finally:
        with _ORCH_LOCK:
            _ORCH_ACTIVE_THREADS.pop(run_id, None)


def start_orchestration_run(plan, mode="sequential", require_phase_approval=False):
    if not isinstance(plan, dict) or not isinstance(plan.get("phases"), list) or not plan["phases"]:
        return {"ok": False, "error": "Başlatılacak geçerli bir aşama planı bulunamadı."}
    m = str(mode or "sequential").strip().lower()
    if m not in ORCH_MODES:
        m = "sequential"

    phases = []
    total_steps = 0
    for pi, ph in enumerate(plan.get("phases", [])):
        tasks = []
        for ti, t in enumerate(ph.get("tasks", [])):
            tasks.append({
                "id": t.get("id") or f"p{pi}_t{ti}",
                "title": str(t.get("title") or f"Görev {ti + 1}").strip(),
                "detail": str(t.get("detail") or "").strip(),
                "agent": str(t.get("agent") or "MetaNova").strip(),
                "status": "pending",
                "output": "",
                "error": "",
                "modelUsed": "",
            })
            total_steps += 1
        phases.append({
            "name": str(ph.get("name") or f"Aşama {pi + 1}").strip(),
            "gateApproved": (pi == 0),
            "tasks": tasks,
        })
    if total_steps == 0:
        return {"ok": False, "error": "Planda çalıştırılacak görev yok."}

    run_id = f"orch-{uuid.uuid4().hex[:8]}"
    run = {
        "runId": run_id,
        "title": str(plan.get("title") or "Stüdyo Orkestrasyonu").strip(),
        "project": str(plan.get("project") or "Genel Stüdyo").strip(),
        "mode": m,
        "modeLabel": ORCH_MODE_LABELS[m],
        "requirePhaseApproval": bool(require_phase_approval),
        "status": "running",
        "recoverable": False,
        "currentPhaseIdx": 0,
        "totalSteps": total_steps,
        "completedSteps": 0,
        "phases": phases,
        "handoffs": [],
        "lastHandoffSummary": "",
        "lastNote": f"{ORCH_MODE_LABELS[m]} modda başlatıldı.",
        "createdAt": _now_iso(),
        "updatedAt": _now_iso(),
    }
    with _ORCH_LOCK:
        _save_orch_run(run)
    _spawn_orch_worker(run_id)
    return {"ok": True, "run": run, **list_orchestration_runs()}


def orchestration_action(run_id, action, phase_idx=None, task_idx=None, handoff_to="", note=""):
    act = str(action or "").strip().lower()
    with _ORCH_LOCK:
        run = _load_orch_run(run_id)
        if not run:
            return {"ok": False, "error": "Checkpoint oturumu bulunamadı."}

        if act == "pause":
            if run.get("status") == "running":
                run["status"] = "paused"
                run["recoverable"] = True
                run["lastNote"] = "Kullanıcı tarafından duraklatıldı."
                _save_orch_run(run)
        elif act == "cancel":
            run["status"] = "cancelled"
            run["recoverable"] = False
            run["lastNote"] = "İptal edildi."
            _save_orch_run(run)
        elif act == "resume":
            for ph in run.get("phases", []):
                for t in ph.get("tasks", []):
                    if t.get("status") in ("failed", "running"):
                        t["status"] = "pending"
                        t["error"] = ""
            run["status"] = "running"
            run["recoverable"] = False
            run["lastNote"] = "Checkpoint noktasından devam ediliyor."
            _save_orch_run(run)
            _spawn_orch_worker(run_id)
        elif act == "approve_gate":
            pi = int(run.get("currentPhaseIdx", 0)) if phase_idx is None else int(phase_idx)
            if 0 <= pi < len(run.get("phases", [])):
                run["phases"][pi]["gateApproved"] = True
            run["status"] = "running"
            run["lastNote"] = f"Aşama {pi + 1} onaylandı, devam ediliyor."
            _save_orch_run(run)
            _spawn_orch_worker(run_id)
        elif act == "retry_step":
            pi = int(phase_idx or 0)
            ti = int(task_idx or 0)
            if 0 <= pi < len(run["phases"]) and 0 <= ti < len(run["phases"][pi]["tasks"]):
                t = run["phases"][pi]["tasks"][ti]
                t["status"] = "pending"
                t["error"] = ""
                run["status"] = "running"
                run["lastNote"] = f"Aşama {pi + 1} · Görev {ti + 1} tekrar deneniyor."
                _save_orch_run(run)
                _spawn_orch_worker(run_id)
        elif act == "handoff":
            pi = int(phase_idx or run.get("currentPhaseIdx", 0))
            ti = int(task_idx or 0)
            if 0 <= pi < len(run["phases"]) and 0 <= ti < len(run["phases"][pi]["tasks"]) and handoff_to:
                t = run["phases"][pi]["tasks"][ti]
                prev = t.get("agent", "MetaNova")
                t["agent"] = str(handoff_to).strip()
                run.setdefault("handoffs", []).append({
                    "at": _now_iso(), "phaseIdx": pi, "taskIdx": ti,
                    "fromAgent": prev, "toAgent": t["agent"],
                    "summary": str(note or "Manuel görev devri"),
                })
                run["lastNote"] = f"Görev devredildi: {prev} → {t['agent']}"
                _save_orch_run(run)
        elif act == "delete":
            p = _orch_path(run_id)
            if os.path.isfile(p):
                os.remove(p)
            return {"ok": True, **list_orchestration_runs()}
        else:
            return {"ok": False, "error": f"Geçersiz orkestrasyon eylemi: {act}"}
        return {"ok": True, "run": run, **list_orchestration_runs()}


# ---------------------------------------------------------------------------
# Background daemon loops
# ---------------------------------------------------------------------------
def _queue_worker_loop():
    while not _STOP_EVENT.is_set():
        try:
            task = _claim_next_task()
            if task:
                _execute_queued_task(task)
                continue
        except Exception:
            pass
        _STOP_EVENT.wait(2.0)


def _routine_scheduler_loop():
    while not _STOP_EVENT.is_set():
        try:
            _tick_routines()
        except Exception:
            pass
        _STOP_EVENT.wait(25.0)


def start_background_services():
    """Run crash recovery and start queue worker + routine scheduler threads once."""
    global _SERVICES_STARTED
    with _LOCK:
        if _SERVICES_STARTED:
            return
        _SERVICES_STARTED = True
        rec = recover_interrupted_tasks()
        if rec.get("recovered", 0) > 0:
            print(f"[studio_runtime] Recovered {rec['recovered']} interrupted task(s) -> paused.", flush=True)
        orch_rec = recover_interrupted_orchestrations()
        if orch_rec > 0:
            print(f"[studio_runtime] Recovered {orch_rec} interrupted orchestration checkpoint(s) -> paused.", flush=True)
        threading.Thread(target=_queue_worker_loop, name="es-task-queue", daemon=True).start()
        threading.Thread(target=_routine_scheduler_loop, name="es-routines", daemon=True).start()
