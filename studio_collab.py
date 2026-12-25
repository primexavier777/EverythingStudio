"""MetaNova Collaboration, Memory, Skills & Event Triggers:
- #1 Shared Agent Channels (multi-agent threads, @mentions, handoffs)
- #2 Agent-to-Agent (A2A) direct messaging & review requests
- #4 Per-agent independent persistent DM history
- #8 Event-driven triggers (webhook / file change / manual) -> durable task queue
- #19 Proposed Skills (auto-draft SKILL.md -> approve/reject)
- #20 Multi-provider Skill sync (.agents/skills, .claude/skills, .codex/skills)
- #21 Global long-term user memory shared across all agents/projects
"""
import datetime
import json
import os
import re
import shutil
import threading
import time
import uuid

from paths import BASE_DIR

PROJECTS_DIR = os.path.join(BASE_DIR, "Projects")
CHANNELS_PATH = os.path.join(PROJECTS_DIR, "studio_channels.json")
A2A_PATH = os.path.join(PROJECTS_DIR, "studio_a2a.json")
AGENT_CHATS_DIR = os.path.join(PROJECTS_DIR, "agent_chats")
TRIGGERS_PATH = os.path.join(PROJECTS_DIR, "studio_triggers.json")
PROPOSED_SKILLS_PATH = os.path.join(PROJECTS_DIR, "studio_proposed_skills.json")
USER_MEMORY_PATH = os.path.join(PROJECTS_DIR, "studio_user_memory.json")
SKILLS_DIR = os.path.join(BASE_DIR, "Skills")

_LOCK = threading.RLock()
_WATCHER_STARTED = False
_STOP = threading.Event()
_FILE_MTIMES = {}


def _now_iso():
    return datetime.datetime.now().isoformat(timespec="seconds")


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


def _slug(s):
    s = re.sub(r"[^a-zA-Z0-9_-]+", "-", str(s or "").strip().lower()).strip("-")
    return s[:64] or f"item-{uuid.uuid4().hex[:6]}"


# ---------------------------------------------------------------------------
# #1 Shared Agent Channels
# ---------------------------------------------------------------------------
def _load_channels():
    data = _read_json(CHANNELS_PATH, {"channels": []})
    if not isinstance(data, dict):
        data = {"channels": []}
    data.setdefault("channels", [])
    return data


def list_channels():
    with _LOCK:
        store = _load_channels()
        return {"ok": True, "channels": list(store["channels"])}


def create_channel(name, description="", members=None):
    name = str(name or "").strip()
    if not name:
        return {"ok": False, "error": "Kanal adı zorunludur."}
    with _LOCK:
        store = _load_channels()
        if any((c.get("name") or "").lower() == name.lower() for c in store["channels"]):
            return {"ok": False, "error": f"'{name}' kanalı zaten mevcut."}
        ch = {
            "id": f"ch-{uuid.uuid4().hex[:8]}",
            "name": name[:60],
            "description": str(description or "")[:240],
            "members": list(members) if isinstance(members, list) else [],
            "messages": [],
            "createdAt": _now_iso(),
            "updatedAt": _now_iso(),
        }
        store["channels"].append(ch)
        _write_json_atomic(CHANNELS_PATH, store)
        return {"ok": True, "channel": ch, "channels": store["channels"]}


def post_channel_message(channel_id, sender, content, attachments=None, dispatch_mentions=True):
    content = str(content or "").strip()
    if not content:
        return {"ok": False, "error": "Mesaj boş olamaz."}
    mentions = sorted(set(re.findall(r"@([a-zA-Z0-9_ÇĞİÖŞÜçğıöşü-]+)", content)))
    with _LOCK:
        store = _load_channels()
        ch = next((c for c in store["channels"] if c.get("id") == channel_id), None)
        if not ch:
            return {"ok": False, "error": "Kanal bulunamadı."}
        msg = {
            "id": f"msg-{uuid.uuid4().hex[:8]}",
            "sender": str(sender or "Kullanıcı").strip(),
            "content": content,
            "mentions": mentions,
            "attachments": list(attachments) if isinstance(attachments, list) else [],
            "ts": _now_iso(),
        }
        ch.setdefault("messages", []).append(msg)
        if len(ch["messages"]) > 300:
            ch["messages"] = ch["messages"][-300:]
        ch["updatedAt"] = _now_iso()
        _write_json_atomic(CHANNELS_PATH, store)
        ch_name = ch["name"]

    dispatched = []
    if dispatch_mentions and mentions:
        try:
            import studio_runtime
            for m in mentions[:4]:
                res = studio_runtime.enqueue_task(
                    title=f"[#{ch_name}] @{m} etiketi",
                    prompt=f"Kanal #{ch_name} içinde {sender} seni etiketledi:\n\n{content}",
                    agent_name=m,
                    source="channel_mention",
                    priority=4,
                )
                if res.get("ok"):
                    dispatched.append(m)
        except Exception:
            pass
    return {"ok": True, "message": msg, "dispatchedMentions": dispatched, "channels": _load_channels()["channels"]}


def delete_channel(channel_id):
    with _LOCK:
        store = _load_channels()
        before = len(store["channels"])
        store["channels"] = [c for c in store["channels"] if c.get("id") != channel_id]
        _write_json_atomic(CHANNELS_PATH, store)
        return {"ok": len(store["channels"]) != before, "channels": store["channels"]}


# ---------------------------------------------------------------------------
# #2 Agent-to-Agent (A2A) Direct Messaging & Review Requests
# ---------------------------------------------------------------------------
def _load_a2a():
    data = _read_json(A2A_PATH, {"messages": []})
    if not isinstance(data, dict):
        data = {"messages": []}
    data.setdefault("messages", [])
    return data


def list_a2a_messages(limit=50):
    with _LOCK:
        store = _load_a2a()
        return {"ok": True, "messages": list(reversed(store["messages"][-max(1, int(limit or 50)):]))}


def send_a2a_message(from_agent, to_agent, subject, content, msg_type="review", enqueue=True):
    subject = str(subject or "").strip()
    content = str(content or "").strip()
    to_agent = str(to_agent or "").strip()
    if not to_agent or not content:
        return {"ok": False, "error": "Hedef ajan ve içerik zorunludur."}
    with _LOCK:
        store = _load_a2a()
        entry = {
            "id": f"a2a-{uuid.uuid4().hex[:8]}",
            "fromAgent": str(from_agent or "Oyun Mimarı").strip(),
            "toAgent": to_agent,
            "type": str(msg_type or "review").strip().lower(),
            "subject": (subject or content[:60])[:120],
            "content": content,
            "status": "queued" if enqueue else "delivered",
            "ts": _now_iso(),
        }
        store["messages"].append(entry)
        if len(store["messages"]) > 200:
            store["messages"] = store["messages"][-200:]
        _write_json_atomic(A2A_PATH, store)

    task_id = ""
    if enqueue:
        try:
            import studio_runtime
            res = studio_runtime.enqueue_task(
                title=f"[A2A {entry['type'].upper()}] {entry['fromAgent']} → {to_agent}: {entry['subject']}",
                prompt=f"{entry['fromAgent']} sana bir '{entry['type']}' isteği gönderdi:\n\n{content}",
                agent_name=to_agent,
                source="a2a",
                priority=3,
            )
            if res.get("ok"):
                task_id = res["task"]["id"]
        except Exception:
            pass
    return {"ok": True, "entry": entry, "taskId": task_id, **list_a2a_messages()}


# ---------------------------------------------------------------------------
# #4 Per-Agent Independent Chat History
# ---------------------------------------------------------------------------
def _agent_chat_path(agent_id):
    return os.path.join(AGENT_CHATS_DIR, f"{_slug(agent_id)}.json")


def get_agent_chat(agent_id):
    p = _agent_chat_path(agent_id)
    with _LOCK:
        data = _read_json(p, {"agentId": str(agent_id or ""), "messages": []})
        if not isinstance(data, dict):
            data = {"agentId": str(agent_id or ""), "messages": []}
        data.setdefault("messages", [])
        return {"ok": True, **data}


def append_agent_chat(agent_id, role, content):
    p = _agent_chat_path(agent_id)
    with _LOCK:
        data = _read_json(p, {"agentId": str(agent_id or ""), "messages": []})
        data.setdefault("messages", []).append({
            "role": str(role or "user"),
            "content": str(content or ""),
            "ts": _now_iso(),
        })
        if len(data["messages"]) > 200:
            data["messages"] = data["messages"][-200:]
        _write_json_atomic(p, data)
        return {"ok": True, **data}


def clear_agent_chat(agent_id):
    p = _agent_chat_path(agent_id)
    with _LOCK:
        data = {"agentId": str(agent_id or ""), "messages": []}
        _write_json_atomic(p, data)
        return {"ok": True, **data}


# ---------------------------------------------------------------------------
# #8 Event-Driven Triggers (webhook / file change / manual)
# ---------------------------------------------------------------------------
def _load_triggers():
    data = _read_json(TRIGGERS_PATH, {"triggers": []})
    if not isinstance(data, dict):
        data = {"triggers": []}
    data.setdefault("triggers", [])
    return data


def list_triggers():
    with _LOCK:
        return {"ok": True, "triggers": list(_load_triggers()["triggers"])}


def save_trigger(payload):
    if not isinstance(payload, dict):
        return {"ok": False, "error": "Geçersiz veri."}
    name = str(payload.get("name") or "").strip()
    prompt = str(payload.get("prompt") or "").strip()
    if not name or not prompt:
        return {"ok": False, "error": "Tetikleyici adı ve prompt zorunludur."}
    ttype = str(payload.get("type") or "webhook").strip().lower()
    if ttype not in ("webhook", "file_change", "manual"):
        ttype = "webhook"
    tid = str(payload.get("id") or "").strip() or f"trg-{uuid.uuid4().hex[:8]}"
    entry = {
        "id": tid,
        "name": name[:100],
        "type": ttype,
        "watchPath": str(payload.get("watchPath") or "").strip(),
        "webhookKey": str(payload.get("webhookKey") or "").strip() or _slug(name),
        "agentId": str(payload.get("agentId") or "").strip(),
        "agentName": str(payload.get("agentName") or "").strip() or "Oyun Mimarı",
        "prompt": prompt,
        "enabled": bool(payload.get("enabled", True)),
        "updatedAt": _now_iso(),
    }
    with _LOCK:
        store = _load_triggers()
        idx = next((i for i, x in enumerate(store["triggers"]) if x.get("id") == tid), None)
        if idx is not None:
            prev = store["triggers"][idx]
            entry["fireCount"] = int(prev.get("fireCount", 0))
            entry["lastFiredAt"] = prev.get("lastFiredAt", "")
            store["triggers"][idx] = entry
        else:
            entry["fireCount"] = 0
            entry["lastFiredAt"] = ""
            store["triggers"].append(entry)
        _write_json_atomic(TRIGGERS_PATH, store)
        return {"ok": True, "trigger": entry, "triggers": store["triggers"]}


def delete_trigger(trigger_id):
    with _LOCK:
        store = _load_triggers()
        before = len(store["triggers"])
        store["triggers"] = [x for x in store["triggers"] if x.get("id") != trigger_id]
        _write_json_atomic(TRIGGERS_PATH, store)
        return {"ok": len(store["triggers"]) != before, "triggers": store["triggers"]}


def fire_trigger(trigger_id=None, webhook_key=None, event_payload=None):
    with _LOCK:
        store = _load_triggers()
        trg = next(
            (
                x for x in store["triggers"]
                if (trigger_id and x.get("id") == trigger_id)
                or (webhook_key and x.get("webhookKey") == webhook_key)
            ),
            None,
        )
        if not trg:
            return {"ok": False, "error": "Tetikleyici bulunamadı."}
        if not trg.get("enabled", True):
            return {"ok": False, "error": "Tetikleyici pasif durumda."}
        trg["fireCount"] = int(trg.get("fireCount", 0)) + 1
        trg["lastFiredAt"] = _now_iso()
        _write_json_atomic(TRIGGERS_PATH, store)
        trg_copy = dict(trg)

    extra = f"\n\nOlay Verisi:\n{json.dumps(event_payload, ensure_ascii=False)[:1200]}" if event_payload else ""
    import studio_runtime
    qres = studio_runtime.enqueue_task(
        title=f"[Olay:{trg_copy['type']}] {trg_copy['name']}",
        prompt=f"{trg_copy['prompt']}{extra}",
        agent_id=trg_copy.get("agentId", ""),
        agent_name=trg_copy.get("agentName", ""),
        source="trigger",
        priority=3,
    )
    return {"ok": qres.get("ok", False), "trigger": trg_copy, "task": qres.get("task")}


def _check_file_triggers():
    with _LOCK:
        triggers = [dict(t) for t in _load_triggers()["triggers"] if t.get("enabled", True) and t.get("type") == "file_change" and t.get("watchPath")]
    for t in triggers:
        wp = t["watchPath"]
        if not os.path.exists(wp):
            continue
        try:
            if os.path.isfile(wp):
                sig = str(os.path.getmtime(wp))
            else:
                entries = sorted(os.listdir(wp))[:200]
                sig = "|".join(f"{e}:{int(os.path.getmtime(os.path.join(wp, e)))}" for e in entries)
        except Exception:
            continue
        prev = _FILE_MTIMES.get(t["id"])
        _FILE_MTIMES[t["id"]] = sig
        if prev is not None and prev != sig:
            fire_trigger(trigger_id=t["id"], event_payload={"watchPath": wp, "changed": True})


def _trigger_watcher_loop():
    while not _STOP.is_set():
        try:
            _check_file_triggers()
        except Exception:
            pass
        _STOP.wait(10.0)


def start_trigger_watcher():
    global _WATCHER_STARTED
    with _LOCK:
        if _WATCHER_STARTED:
            return
        _WATCHER_STARTED = True
        threading.Thread(target=_trigger_watcher_loop, name="es-triggers", daemon=True).start()


# ---------------------------------------------------------------------------
# #19 Proposed Skills (auto-draft SKILL.md -> approval)
# ---------------------------------------------------------------------------
def _load_proposed_skills():
    data = _read_json(PROPOSED_SKILLS_PATH, {"proposals": []})
    if not isinstance(data, dict):
        data = {"proposals": []}
    data.setdefault("proposals", [])
    return data


def list_proposed_skills():
    with _LOCK:
        return {"ok": True, "proposals": list(reversed(_load_proposed_skills()["proposals"]))}


def propose_skill(name, description, body_md, scope="personal", source_note=""):
    name = str(name or "").strip()
    if not name or not str(body_md or "").strip():
        return {"ok": False, "error": "Skill adı ve içerik zorunludur."}
    slug = _slug(name)
    md = str(body_md or "").strip()
    if not md.startswith("---"):
        md = f"---\nname: {slug}\ndescription: {str(description or name).strip()}\nscope: {scope}\n---\n\n{md}\n"
    with _LOCK:
        store = _load_proposed_skills()
        prop = {
            "id": f"skp-{uuid.uuid4().hex[:8]}",
            "slug": slug,
            "name": name[:80],
            "description": str(description or "")[:240],
            "scope": "deployment" if scope == "deployment" else "personal",
            "sourceNote": str(source_note or "")[:200],
            "markdown": md,
            "status": "pending",
            "createdAt": _now_iso(),
        }
        store["proposals"].append(prop)
        _write_json_atomic(PROPOSED_SKILLS_PATH, store)
        return {"ok": True, "proposal": prop, **list_proposed_skills()}


def decide_proposed_skill(proposal_id, approve=True):
    with _LOCK:
        store = _load_proposed_skills()
        prop = next((p for p in store["proposals"] if p.get("id") == proposal_id), None)
        if not prop:
            return {"ok": False, "error": "Skill önerisi bulunamadı."}
        if approve:
            target_dir = os.path.join(SKILLS_DIR, prop["slug"])
            os.makedirs(target_dir, exist_ok=True)
            out_path = os.path.join(target_dir, "SKILL.md")
            with open(out_path, "w", encoding="utf-8") as f:
                f.write(prop["markdown"])
            prop["status"] = "approved"
            prop["installedPath"] = out_path
        else:
            prop["status"] = "rejected"
        prop["decidedAt"] = _now_iso()
        _write_json_atomic(PROPOSED_SKILLS_PATH, store)
        return {"ok": True, "proposal": prop, **list_proposed_skills()}


# ---------------------------------------------------------------------------
# #20 Multi-Provider Skill Sync
# ---------------------------------------------------------------------------
DEFAULT_SYNC_TARGETS = [
    os.path.join(BASE_DIR, ".agents", "skills"),
    os.path.join(BASE_DIR, ".claude", "skills"),
    os.path.join(BASE_DIR, ".codex", "skills"),
]


def sync_skills(targets=None):
    target_dirs = [t for t in (targets or DEFAULT_SYNC_TARGETS) if str(t or "").strip()]
    if not os.path.isdir(SKILLS_DIR):
        return {"ok": False, "error": f"Skills klasörü bulunamadı: {SKILLS_DIR}"}
    skill_names = sorted(
        d for d in os.listdir(SKILLS_DIR)
        if os.path.isfile(os.path.join(SKILLS_DIR, d, "SKILL.md"))
    )
    results = []
    for tdir in target_dirs:
        os.makedirs(tdir, exist_ok=True)
        copied = 0
        for sname in skill_names:
            src = os.path.join(SKILLS_DIR, sname, "SKILL.md")
            dst_dir = os.path.join(tdir, sname)
            os.makedirs(dst_dir, exist_ok=True)
            dst = os.path.join(dst_dir, "SKILL.md")
            shutil.copy2(src, dst)
            copied += 1
        results.append({"target": tdir, "syncedCount": copied})
    return {"ok": True, "skillsFound": len(skill_names), "targets": results}


# ---------------------------------------------------------------------------
# #21 Global Long-Term User Memory
# ---------------------------------------------------------------------------
def _load_user_memory():
    data = _read_json(USER_MEMORY_PATH, {"items": []})
    if not isinstance(data, dict):
        data = {"items": []}
    data.setdefault("items", [])
    return data


def list_user_memory(query="", category="", scope="", scope_id=""):
    q = str(query or "").strip().lower()
    cat = str(category or "").strip().lower()
    sc = str(scope or "").strip().lower()
    sid = str(scope_id or "").strip().lower()
    with _LOCK:
        items = list(_load_user_memory()["items"])
    if sc in ("user", "project", "agent"):
        items = [i for i in items if (i.get("scope") or "user").lower() == sc]
    if sid:
        items = [i for i in items if (i.get("scopeId") or "").lower() == sid]
    if cat:
        items = [i for i in items if (i.get("category") or "").lower() == cat]
    if q:
        items = [i for i in items if q in (i.get("key", "") + " " + i.get("value", "")).lower()]
    return {"ok": True, "items": list(reversed(items))}


MAX_USER_MEMORY = 120


def save_user_memory(key, value, category="preference", source="manual", scope="user", scope_id=""):
    key = str(key or "").strip()
    value = str(value or "").strip()
    if not key or not value:
        return {"ok": False, "error": "Anahtar ve değer zorunludur."}
    cat = str(category or "preference").strip().lower()
    if cat not in ("preference", "style", "rule", "goal", "fact"):
        cat = "preference"
    src = str(source or "manual").strip().lower()
    if src not in ("manual", "auto", "ai"):
        src = "manual"
    sc = str(scope or "user").strip().lower()
    if sc not in ("user", "project", "agent"):
        sc = "user"
    sid = str(scope_id or "").strip()[:80]
    with _LOCK:
        store = _load_user_memory()
        existing = next(
            (i for i in store["items"]
             if (i.get("key") or "").lower() == key.lower()
             and (i.get("scope") or "user").lower() == sc
             and (i.get("scopeId") or "").lower() == sid.lower()),
            None,
        )
        if existing:
            existing["value"] = value[:1200]
            existing["category"] = cat
            existing["scope"] = sc
            existing["scopeId"] = sid
            existing["source"] = src if src != "auto" or existing.get("source") != "manual" else "manual"
            existing["updatedAt"] = _now_iso()
            item = existing
        else:
            item = {
                "id": f"mem-{uuid.uuid4().hex[:8]}",
                "key": key[:80],
                "value": value[:1200],
                "category": cat,
                "scope": sc,
                "scopeId": sid,
                "source": src,
                "createdAt": _now_iso(),
                "updatedAt": _now_iso(),
            }
            store["items"].append(item)
            if len(store["items"]) > MAX_USER_MEMORY:
                auto_idx = [idx for idx, x in enumerate(store["items"]) if x.get("source") == "auto"]
                while len(store["items"]) > MAX_USER_MEMORY and auto_idx:
                    store["items"].pop(auto_idx.pop(0))
                while len(store["items"]) > MAX_USER_MEMORY:
                    store["items"].pop(0)
        _write_json_atomic(USER_MEMORY_PATH, store)
        return {"ok": True, "item": item, **list_user_memory()}


def delete_user_memory(mem_id, key=""):
    mid = str(mem_id or "").strip()
    k = str(key or "").strip().lower()
    with _LOCK:
        store = _load_user_memory()
        before = len(store["items"])
        store["items"] = [
            i for i in store["items"]
            if not ((mid and i.get("id") == mid) or (k and (i.get("key") or "").lower() == k))
        ]
        _write_json_atomic(USER_MEMORY_PATH, store)
        return {"ok": len(store["items"]) != before, **list_user_memory()}


def format_user_memory_context(max_chars=1800):
    items = list_user_memory().get("items", [])
    if not items:
        return ""
    lines = ["<metanova_saved_memories>"]
    total = len(lines[0])
    for it in items:
        line = f"- [{it.get('category', 'preference')}] {it.get('key')}: {it.get('value')}"
        if total + len(line) + 30 > max_chars:
            break
        lines.append(line)
        total += len(line) + 1
    lines.append("</metanova_saved_memories>")
    return "\n".join(lines)
