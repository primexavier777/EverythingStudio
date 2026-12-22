"""MetaNova Governance, Security, Audit, Health, MCP, CLI & Browser/Sandbox:
- #3  Per-agent isolated sandbox workspace tree & environment
- #9  Local CLI subscription runner (claude, codex, gemini, cursor, cline, opencode, aider)
- #11 Provider lifecycle tracking (idle timeout, warm/unload status)
- #12 + #13 Persistent browser profiles & Human Browser Takeover state
- #14 Windows Computer Use (approval-gated & audited)
- #16 General MCP server registry (/mcp) with per-agent permissions
- #17 + #18 SaaS & external messaging connector catalog (config/token status)
- #24 Immutable SHA-256 hash-chained Audit Trail + JSON/CSV export
- #30 Local JSON/JSONL health check, backup & auto-repair
"""
import csv
import datetime
import hashlib
import io
import json
import os
import shutil
import subprocess
import threading
import time
import urllib.request
import uuid

from paths import BASE_DIR

PROJECTS_DIR = os.path.join(BASE_DIR, "Projects")
BACKUPS_DIR = os.path.join(PROJECTS_DIR, "_backups")
AUDIT_PATH = os.path.join(PROJECTS_DIR, "studio_audit.jsonl")
MCP_PATH = os.path.join(PROJECTS_DIR, "studio_mcp.json")
CONNECTORS_PATH = os.path.join(PROJECTS_DIR, "studio_connectors.json")
BROWSER_SESSIONS_PATH = os.path.join(PROJECTS_DIR, "studio_browser_sessions.json")
AGENTS_ROOT = os.path.join(BASE_DIR, "Agents")

_LOCK = threading.RLock()
_PROVIDER_ACTIVITY = {}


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


# ---------------------------------------------------------------------------
# #24 Immutable SHA-256 Hash-Chained Audit Trail
# ---------------------------------------------------------------------------
def _last_audit_hash():
    if not os.path.isfile(AUDIT_PATH):
        return "GENESIS"
    try:
        with open(AUDIT_PATH, "rb") as f:
            lines = f.read().splitlines()
        if not lines:
            return "GENESIS"
        obj = json.loads(lines[-1].decode("utf-8", "replace"))
        return str(obj.get("hash") or "GENESIS")
    except Exception:
        return "GENESIS"


def append_audit(actor, action, target="", status="ok", detail=""):
    with _LOCK:
        os.makedirs(PROJECTS_DIR, exist_ok=True)
        prev_hash = _last_audit_hash()
        entry = {
            "id": f"aud-{uuid.uuid4().hex[:8]}",
            "ts": _now_iso(),
            "actor": str(actor or "system"),
            "action": str(action or ""),
            "target": str(target or "")[:300],
            "status": str(status or "ok"),
            "detail": str(detail or "")[:400],
            "prevHash": prev_hash,
        }
        payload = json.dumps(entry, ensure_ascii=False, sort_keys=True).encode("utf-8")
        entry["hash"] = hashlib.sha256(payload).hexdigest()
        with open(AUDIT_PATH, "a", encoding="utf-8") as f:
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")
        return entry


def list_audit(limit=100, actor="", action=""):
    a_f = str(actor or "").strip().lower()
    ac_f = str(action or "").strip().lower()
    rows = []
    if os.path.isfile(AUDIT_PATH):
        with open(AUDIT_PATH, "r", encoding="utf-8", errors="replace") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    obj = json.loads(line)
                except Exception:
                    continue
                if a_f and a_f not in str(obj.get("actor", "")).lower():
                    continue
                if ac_f and ac_f not in str(obj.get("action", "")).lower():
                    continue
                rows.append(obj)
    lim = max(1, int(limit or 100))
    return {"ok": True, "total": len(rows), "entries": list(reversed(rows[-lim:]))}


def verify_audit_chain():
    if not os.path.isfile(AUDIT_PATH):
        return {"ok": True, "valid": True, "count": 0, "brokenAt": None}
    prev = "GENESIS"
    count = 0
    with open(AUDIT_PATH, "r", encoding="utf-8", errors="replace") as f:
        for idx, line in enumerate(f, 1):
            line = line.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
            except Exception:
                return {"ok": True, "valid": False, "count": count, "brokenAt": idx, "reason": "JSON bozuk"}
            recorded_hash = obj.pop("hash", "")
            if obj.get("prevHash") != prev:
                return {"ok": True, "valid": False, "count": count, "brokenAt": idx, "reason": "Zincir kırık (prevHash)"}
            calc = hashlib.sha256(json.dumps(obj, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()
            if recorded_hash != calc:
                return {"ok": True, "valid": False, "count": count, "brokenAt": idx, "reason": "Hash uyuşmuyor"}
            prev = recorded_hash
            count += 1
    return {"ok": True, "valid": True, "count": count, "brokenAt": None}


def export_audit(fmt="json"):
    entries = list_audit(limit=5000).get("entries", [])
    if fmt == "csv":
        buf = io.StringIO()
        writer = csv.DictWriter(buf, fieldnames=["id", "ts", "actor", "action", "target", "status", "detail", "prevHash", "hash"])
        writer.writeheader()
        for e in entries:
            writer.writerow({k: e.get(k, "") for k in writer.fieldnames})
        return "text/csv; charset=utf-8", buf.getvalue()
    return "application/json; charset=utf-8", json.dumps({"entries": entries}, ensure_ascii=False, indent=2)


# ---------------------------------------------------------------------------
# #30 Local JSON/JSONL Health Check & Auto-Repair
# ---------------------------------------------------------------------------
HEALTH_DEFAULTS = {
    "studio_task_queue.json": {"tasks": [], "lastRecoveryAt": "", "recoveredCount": 0},
    "studio_routines.json": {"routines": []},
    "studio_approvals.json": {"pending": [], "alwaysBot": [], "history": []},
    "studio_channels.json": {"channels": []},
    "studio_a2a.json": {"messages": []},
    "studio_triggers.json": {"triggers": []},
    "studio_proposed_skills.json": {"proposals": []},
    "studio_user_memory.json": {"items": []},
    "studio_mcp.json": {"servers": []},
    "studio_connectors.json": {"configured": {}},
    "studio_browser_sessions.json": {"sessions": {}},
}


def check_local_health(auto_repair=False):
    os.makedirs(PROJECTS_DIR, exist_ok=True)
    report = []
    repaired = 0
    broken = 0

    for fname in sorted(os.listdir(PROJECTS_DIR)):
        fpath = os.path.join(PROJECTS_DIR, fname)
        if not os.path.isfile(fpath):
            continue
        if fname.endswith(".json"):
            try:
                with open(fpath, "r", encoding="utf-8-sig") as f:
                    json.load(f)
                report.append({"file": fname, "status": "ok", "bytes": os.path.getsize(fpath)})
            except Exception as exc:
                broken += 1
                item = {"file": fname, "status": "corrupt", "error": str(exc)[:180]}
                if auto_repair:
                    os.makedirs(BACKUPS_DIR, exist_ok=True)
                    bak = os.path.join(BACKUPS_DIR, f"{fname}.{int(time.time())}.bak")
                    shutil.copy2(fpath, bak)
                    default_obj = HEALTH_DEFAULTS.get(fname, {})
                    _write_json_atomic(fpath, default_obj)
                    item["repaired"] = True
                    item["backup"] = bak
                    repaired += 1
                report.append(item)
        elif fname.endswith(".jsonl"):
            bad_lines = 0
            total_lines = 0
            with open(fpath, "r", encoding="utf-8", errors="replace") as f:
                for line in f:
                    s = line.strip()
                    if not s:
                        continue
                    total_lines += 1
                    try:
                        json.loads(s)
                    except Exception:
                        bad_lines += 1
            status = "ok" if bad_lines == 0 else "warn"
            if bad_lines > 0:
                broken += 1
            report.append({"file": fname, "status": status, "lines": total_lines, "badLines": bad_lines})

    if auto_repair and repaired:
        append_audit("system", "health_repair", PROJECTS_DIR, "ok", f"{repaired} bozuk dosya onarıldı")
    return {
        "ok": True,
        "checked": len(report),
        "broken": broken,
        "repaired": repaired,
        "files": report,
        "auditChain": verify_audit_chain(),
    }


# ---------------------------------------------------------------------------
# #16 General MCP Manager (/mcp)
# ---------------------------------------------------------------------------
def _load_mcp():
    data = _read_json(MCP_PATH, {"servers": []})
    if not isinstance(data, dict):
        data = {"servers": []}
    data.setdefault("servers", [])
    return data


def list_mcp_servers():
    with _LOCK:
        return {"ok": True, "servers": list(_load_mcp()["servers"])}


def save_mcp_server(payload):
    if not isinstance(payload, dict):
        return {"ok": False, "error": "Geçersiz veri."}
    name = str(payload.get("name") or "").strip()
    if not name:
        return {"ok": False, "error": "MCP sunucu adı zorunludur."}
    transport = str(payload.get("transport") or "stdio").strip().lower()
    if transport not in ("stdio", "http", "sse"):
        transport = "stdio"
    sid = str(payload.get("id") or "").strip() or f"mcp-{uuid.uuid4().hex[:8]}"
    entry = {
        "id": sid,
        "name": name[:80],
        "transport": transport,
        "command": str(payload.get("command") or "").strip(),
        "args": payload.get("args") if isinstance(payload.get("args"), list) else [],
        "url": str(payload.get("url") or "").strip(),
        "enabled": bool(payload.get("enabled", True)),
        "allowedAgents": payload.get("allowedAgents") if isinstance(payload.get("allowedAgents"), list) else ["*"],
        "updatedAt": _now_iso(),
    }
    with _LOCK:
        store = _load_mcp()
        idx = next((i for i, s in enumerate(store["servers"]) if s.get("id") == sid), None)
        if idx is not None:
            store["servers"][idx] = entry
        else:
            store["servers"].append(entry)
        _write_json_atomic(MCP_PATH, store)
    append_audit("user", "mcp_save", name, "ok", f"{transport}")
    return {"ok": True, "server": entry, "servers": _load_mcp()["servers"]}


def delete_mcp_server(server_id):
    with _LOCK:
        store = _load_mcp()
        before = len(store["servers"])
        store["servers"] = [s for s in store["servers"] if s.get("id") != server_id]
        _write_json_atomic(MCP_PATH, store)
    append_audit("user", "mcp_delete", server_id, "ok")
    return {"ok": len(store["servers"]) != before, "servers": _load_mcp()["servers"]}


def probe_mcp_server(server_id):
    srv = next((s for s in _load_mcp()["servers"] if s.get("id") == server_id), None)
    if not srv:
        return {"ok": False, "error": "MCP sunucusu bulunamadı."}
    if srv["transport"] in ("http", "sse"):
        url = srv.get("url") or ""
        if not url:
            return {"ok": False, "error": "URL tanımsız."}
        try:
            req = urllib.request.Request(url, method="GET")
            with urllib.request.urlopen(req, timeout=5) as resp:
                return {"ok": True, "reachable": True, "status": resp.status}
        except Exception as exc:
            return {"ok": True, "reachable": False, "error": str(exc)[:180]}
    cmd = srv.get("command") or ""
    found = shutil.which(cmd) if cmd else None
    return {"ok": True, "reachable": bool(found), "binary": found or "", "error": "" if found else f"'{cmd}' PATH'te bulunamadı."}


# ---------------------------------------------------------------------------
# #9 Local CLI Subscriptions Runner
# ---------------------------------------------------------------------------
CLI_CATALOG = [
    {"id": "claude", "name": "Claude Code CLI", "cmd": "claude"},
    {"id": "codex", "name": "OpenAI Codex CLI", "cmd": "codex"},
    {"id": "gemini", "name": "Gemini CLI", "cmd": "gemini"},
    {"id": "cursor", "name": "Cursor CLI", "cmd": "cursor"},
    {"id": "cline", "name": "Cline CLI", "cmd": "cline"},
    {"id": "opencode", "name": "OpenCode CLI", "cmd": "opencode"},
    {"id": "aider", "name": "Aider CLI", "cmd": "aider"},
    {"id": "ollama", "name": "Ollama CLI", "cmd": "ollama"},
]


def detect_cli_tools():
    out = []
    for c in CLI_CATALOG:
        path = shutil.which(c["cmd"])
        out.append({
            **c,
            "installed": bool(path),
            "path": path or "",
        })
    return {"ok": True, "tools": out}


def run_cli_prompt(tool_id, prompt, timeout_sec=60):
    tool = next((c for c in CLI_CATALOG if c["id"] == tool_id), None)
    if not tool:
        return {"ok": False, "error": f"Bilinmeyen CLI: {tool_id}"}
    binary = shutil.which(tool["cmd"])
    if not binary:
        return {"ok": False, "error": f"'{tool['cmd']}' kurulu değil."}
    prompt = str(prompt or "").strip()
    if not prompt:
        return {"ok": False, "error": "Prompt boş olamaz."}

    args_map = {
        "claude": [binary, "-p", prompt],
        "gemini": [binary, "-p", prompt],
        "codex": [binary, "exec", prompt],
        "aider": [binary, "--message", prompt, "--yes-always"],
        "opencode": [binary, "run", prompt],
    }
    cmd = args_map.get(tool_id, [binary, prompt])
    try:
        res = subprocess.run(
            cmd,
            cwd=BASE_DIR,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=max(5, int(timeout_sec or 60)),
            creationflags=0x08000000 if os.name == "nt" else 0,
        )
        append_audit("user", "cli_run", tool_id, "ok" if res.returncode == 0 else "error", f"exit={res.returncode}")
        return {
            "ok": res.returncode == 0,
            "exitCode": res.returncode,
            "stdout": (res.stdout or "")[:8000],
            "stderr": (res.stderr or "")[:2000],
        }
    except Exception as exc:
        append_audit("user", "cli_run", tool_id, "error", str(exc))
        return {"ok": False, "error": str(exc)}


# ---------------------------------------------------------------------------
# #11 Provider Lifecycle Management
# ---------------------------------------------------------------------------
def touch_provider(provider_id):
    with _LOCK:
        _PROVIDER_ACTIVITY[str(provider_id or "default")] = time.time()


def get_provider_lifecycle(idle_timeout_sec=600):
    now_ts = time.time()
    items = []
    with _LOCK:
        for pid, ts in _PROVIDER_ACTIVITY.items():
            idle = int(now_ts - ts)
            items.append({
                "provider": pid,
                "idleSec": idle,
                "state": "idle_expired" if idle >= idle_timeout_sec else "warm",
            })
    return {"ok": True, "idleTimeoutSec": idle_timeout_sec, "providers": items}


# ---------------------------------------------------------------------------
# #3 Per-Agent Isolated Sandbox Workspace
# ---------------------------------------------------------------------------
def ensure_agent_sandbox(agent_id):
    safe_id = "".join(ch for ch in str(agent_id or "default") if ch.isalnum() or ch in "-_")
    root = os.path.join(AGENTS_ROOT, safe_id)
    subdirs = ("workspace", "browser_profile", "logs", "tmp")
    for sd in subdirs:
        os.makedirs(os.path.join(root, sd), exist_ok=True)
    return {
        "ok": True,
        "agentId": safe_id,
        "root": root,
        "workspace": os.path.join(root, "workspace"),
        "browserProfile": os.path.join(root, "browser_profile"),
        "logs": os.path.join(root, "logs"),
        "tmp": os.path.join(root, "tmp"),
    }


# ---------------------------------------------------------------------------
# #12 + #13 Persistent Browser Profiles & Human Takeover State
# ---------------------------------------------------------------------------
def _load_browser_sessions():
    data = _read_json(BROWSER_SESSIONS_PATH, {"sessions": {}})
    if not isinstance(data, dict):
        data = {"sessions": {}}
    data.setdefault("sessions", {})
    return data


def list_browser_sessions():
    with _LOCK:
        return {"ok": True, "sessions": _load_browser_sessions()["sessions"]}


def set_browser_takeover(agent_id, url="", state="takeover_requested", note=""):
    sb = ensure_agent_sandbox(agent_id)
    with _LOCK:
        store = _load_browser_sessions()
        store["sessions"][sb["agentId"]] = {
            "agentId": sb["agentId"],
            "profileDir": sb["browserProfile"],
            "url": str(url or "")[:500],
            "state": str(state or "idle"),
            "note": str(note or "")[:240],
            "updatedAt": _now_iso(),
        }
        _write_json_atomic(BROWSER_SESSIONS_PATH, store)
    append_audit(sb["agentId"], "browser_takeover", url, "ok", state)
    return {"ok": True, "session": store["sessions"][sb["agentId"]], "sessions": store["sessions"]}


# ---------------------------------------------------------------------------
# #14 Windows Computer Use (Approval-Gated)
# ---------------------------------------------------------------------------
def request_computer_use(agent_id, agent_name, action_type, target="", params=None):
    import studio_runtime
    agent = {"id": agent_id or "computer_use", "name": agent_name or "Computer Use", "permissionMode": "ask_first"}
    perm = studio_runtime.check_tool_permission(
        agent,
        "app_control",
        {"action": action_type, "app_name": target, "params": params or {}},
        conversation_id="computer_use",
    )
    append_audit(agent["name"], "computer_use_request", f"{action_type}:{target}", "allowed" if perm.get("allowed") else "pending_approval")
    return {"ok": True, "permission": perm}


# ---------------------------------------------------------------------------
# #17 + #18 SaaS & Messaging Connector Catalog
# ---------------------------------------------------------------------------
CONNECTOR_CATALOG = [
    {"id": "slack", "name": "Slack", "kind": "messaging", "requires": "Bot Token (xoxb-...)"},
    {"id": "telegram", "name": "Telegram", "kind": "messaging", "requires": "Bot Token"},
    {"id": "whatsapp", "name": "WhatsApp", "kind": "messaging", "requires": "Cloud API Token"},
    {"id": "teams", "name": "Microsoft Teams", "kind": "messaging", "requires": "Webhook / App Token"},
    {"id": "github", "name": "GitHub", "kind": "saas", "requires": "Personal Access Token"},
    {"id": "notion", "name": "Notion", "kind": "saas", "requires": "Integration Token"},
    {"id": "linear", "name": "Linear", "kind": "saas", "requires": "API Key"},
    {"id": "figma", "name": "Figma", "kind": "saas", "requires": "Personal Access Token"},
    {"id": "canva", "name": "Canva", "kind": "saas", "requires": "OAuth Client"},
    {"id": "google_workspace", "name": "Google Workspace", "kind": "saas", "requires": "OAuth Credentials"},
]


def list_connectors():
    cfg = _read_json(CONNECTORS_PATH, {"configured": {}})
    configured = cfg.get("configured", {}) if isinstance(cfg, dict) else {}
    items = []
    for c in CONNECTOR_CATALOG:
        val = configured.get(c["id"], {})
        items.append({
            **c,
            "connected": bool(val.get("token")),
            "updatedAt": val.get("updatedAt", ""),
        })
    return {"ok": True, "connectors": items}


def save_connector(connector_id, token="", extra=None):
    cid = str(connector_id or "").strip().lower()
    if not any(c["id"] == cid for c in CONNECTOR_CATALOG):
        return {"ok": False, "error": f"Bilinmeyen bağlayıcı: {cid}"}
    with _LOCK:
        cfg = _read_json(CONNECTORS_PATH, {"configured": {}})
        cfg.setdefault("configured", {})
        if str(token or "").strip():
            cfg["configured"][cid] = {"token": str(token).strip(), "extra": extra or {}, "updatedAt": _now_iso()}
        else:
            cfg["configured"].pop(cid, None)
        _write_json_atomic(CONNECTORS_PATH, cfg)
    append_audit("user", "connector_update", cid, "ok", "connected" if str(token or "").strip() else "disconnected")
    return list_connectors()
