import json
from paths import BASE_DIR, DASHBOARD_DIR, HOME
import os
import re
import socket
import sqlite3
import sys
import time
import urllib.error
import urllib.request

import studio_tools
import peer_mesh
from datetime import datetime

AGENTS_PATH = os.path.join(BASE_DIR, r"Projects\studio_agents.json")
PLAN_PATH = os.path.join(BASE_DIR, r"Projects\studio_plan.json")
CHAT_PATH = os.path.join(BASE_DIR, r"Projects\studio_chats.json")
PROJECT_MEMORIES_DIR = os.path.join(BASE_DIR, r"Projects\memory")
USAGE_STATS_PATH = os.path.join(BASE_DIR, r"Projects\usage_stats.json")
RUN_LOCK_PATH = os.path.join(BASE_DIR, r"Projects\studio_run.lock")
AG_CONFIG_PATH = os.path.join(HOME, r".antigravity_tools\gui_config.json")
FREELLM_URL = "http://127.0.0.1:3001/v1/chat/completions"


def _resolve_freellmapi_url(cfg, override=None):
    raw = (override or (cfg or {}).get("freellmUrl") or FREELLM_URL).strip()
    if "127.0.0.1:" in raw or "localhost:" in raw:
        import socket
        from urllib.parse import urlparse
        try:
            u = urlparse(raw)
            cur_port = u.port or 3001
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
                s.settimeout(0.2)
                if s.connect_ex(("127.0.0.1", cur_port)) == 0:
                    return raw
        except Exception:
            pass
        ports = []
        cfg_path = os.path.join(os.environ.get("APPDATA", ""), "FreeLLMAPI", "config.json")
        if os.path.isfile(cfg_path):
            try:
                with open(cfg_path, "r", encoding="utf-8") as f:
                    p = int(json.load(f).get("port") or 0)
                if p > 0:
                    ports.append(p)
            except Exception:
                pass
        for p in (31415, 3001):
            if p not in ports:
                ports.append(p)
        for p in ports:
            try:
                with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
                    s.settimeout(0.2)
                    if s.connect_ex(("127.0.0.1", p)) == 0:
                        return f"http://127.0.0.1:{p}/v1/chat/completions"
            except Exception:
                pass
    return raw

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stdin, "reconfigure"):
    sys.stdin.reconfigure(encoding="utf-8")


def now_str():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _safe_project_slug(project):
    raw = (project or "genel-studyo").strip().lower()
    tr_map = str.maketrans("çğıöşüÇĞİÖŞÜ", "cgiosucgiosu")
    raw = raw.translate(tr_map)
    slug = re.sub(r"[^a-z0-9_-]+", "-", raw).strip("-_")
    return slug[:64] or "genel-studyo"


def get_project_memory_path(project):
    slug = _safe_project_slug(project)
    return os.path.join(PROJECT_MEMORIES_DIR, slug, "PROJECT_MEMORY.md")


def load_project_memory(project, max_chars=2400):
    candidates = [get_project_memory_path(project)]
    proj_name = (project or "").strip()
    if proj_name and proj_name.lower() != "genel stüdyo":
        candidates.insert(0, os.path.join(BASE_DIR, "Projects", _safe_project_slug(proj_name), "PROJECT_MEMORY.md"))
    for path in candidates:
        if os.path.isfile(path):
            try:
                with open(path, "r", encoding="utf-8-sig") as f:
                    txt = f.read().strip()
                if txt:
                    return txt[:max_chars]
            except Exception:
                continue
    return ""


def load_graphify_summary(project, max_chars=1400):
    proj_name = (project or "").strip()
    candidates = []
    if proj_name and proj_name.lower() != "genel stüdyo":
        candidates.append(os.path.join(BASE_DIR, "Projects", _safe_project_slug(proj_name), "graphify-out", "GRAPH_REPORT.md"))
    candidates.append(os.path.join(BASE_DIR, "graphify-out", "GRAPH_REPORT.md"))
    for path in candidates:
        if os.path.isfile(path):
            try:
                with open(path, "r", encoding="utf-8-sig") as f:
                    txt = f.read().strip()
                if txt:
                    return txt[:max_chars]
            except Exception:
                continue
    return ""


def save_project_memory(project, content, mode="append"):
    text = (content or "").strip()
    if not text:
        return {"ok": False, "error": "Kaydedilecek hafıza notu boş olamaz."}
    path = get_project_memory_path(project)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    act = (mode or "append").strip().lower()
    try:
        if act == "replace":
            final_text = text[:12000]
        else:
            existing = ""
            if os.path.isfile(path):
                with open(path, "r", encoding="utf-8-sig") as f:
                    existing = f.read().strip()
            stamp = now_str()
            entry = f"- [{stamp}] {text}"
            if existing:
                final_text = (existing + "\n" + entry)[-12000:]
            else:
                final_text = f"# {project or 'Genel Stüdyo'} — Proje Hafızası\n\n{entry}"
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(final_text + "\n")
        os.replace(tmp, path)
        return {"ok": True, "path": path, "mode": act, "length": len(final_text)}
    except Exception as e:
        return {"ok": False, "error": str(e)}


def _format_agent_routing_table(agents):
    if not agents:
        return "(Henüz tanımlı ajan yok.)"
    lines = ["| Ajan | Rol | Bağlı Programlar | Kısa Görev |", "|---|---|---|---|"]
    for a in agents:
        name = (a.get("name") or "").replace("|", "/").strip()
        title = (a.get("title") or "-").replace("|", "/").strip()[:48]
        raw_apps = a.get("linkedApps") or []
        apps = ", ".join(str(x).strip() for x in raw_apps if str(x).strip()) or "-"
        desc = " ".join((a.get("description") or "").replace("|", "/").split())[:100] or "-"
        lines.append(f"| {name} | {title} | {apps} | {desc} |")
    return "\n".join(lines)


def compile_agent_task_brief(project, phase_name, task_title, task_detail, plan_summary, agent_name, agent_title, linked_apps, project_memory="", compiler_model=None):
    raw_detail = (task_detail or "").strip()
    lower_det = raw_detail.lower()
    already_structured = len(raw_detail) >= 220 and ("hedef" in lower_det or "bitti kriteri" in lower_det or "kısıt" in lower_det)
    if already_structured:
        return raw_detail
    apps_txt = ", ".join(str(x).strip() for x in (linked_apps or []) if str(x).strip()) or "Belirtilmemiş"
    mem_txt = (project_memory or "").strip()[:1000] or "(Kayıtlı proje hafızası yok.)"
    sys_msg = (
        "Sen bir görev derleyicisisin (Brief Compiler). Kısa veya belirsiz bir görev tarifini, uzman AI ajanının "
        "hatasız uygulayabilmesi için net, somut ve kısa bir Türkçe iş emrine dönüştür.\n"
        "Bilmediğin hiçbir teknik detayı uydurma; sadece verilen proje/hafıza/araç bağlamını kullan.\n"
        "KESİN ÇIKTI FORMATI (yalnızca bu 5 satırı yaz, ekstra sohbet yok):\n"
        "Hedef: ...\n"
        "Bağlam: ...\n"
        "Program/Araç: ...\n"
        "Kısıtlar: ...\n"
        "Bitti Kriteri: ..."
    )
    user_msg = (
        f"Proje: {project}\n"
        f"Proje Özeti: {plan_summary or '-'}\n"
        f"Proje Hafızası:\n{mem_txt}\n\n"
        f"Faz: {phase_name or '-'}\n"
        f"Hedef Ajan: {agent_name} ({agent_title or '-'})\n"
        f"Bağlı Araçlar: {apps_txt}\n"
        f"Görev Başlığı: {task_title}\n"
        f"Ham Görev Detayı: {raw_detail or task_title}"
    )
    try:
        model_pref = (compiler_model or "").strip() or None
        compiled, _ = call_planner_llm(
            [{"role": "system", "content": sys_msg}, {"role": "user", "content": user_msg}],
            temperature=0.15,
            max_tokens=1400,
            preferred_model=model_pref,
        )
        compiled = (compiled or "").strip()
        compiled_low = compiled.lower()
        if compiled and len(compiled) >= 60 and "hedef:" in compiled_low and "bitti kriteri:" in compiled_low:
            return compiled[:1800]
    except Exception:
        pass
    return raw_detail


def load_plan():
    if not os.path.exists(PLAN_PATH):
        return None
    try:
        with open(PLAN_PATH, "r", encoding="utf-8-sig") as f:
            return json.load(f)
    except Exception:
        return None


def save_plan(plan):
    os.makedirs(os.path.dirname(PLAN_PATH), exist_ok=True)
    tmp = PLAN_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(plan, f, ensure_ascii=False, indent=2)
    os.replace(tmp, PLAN_PATH)


def _is_freellmapi_online():
    from urllib.parse import urlparse
    ports = [3001, 31415]
    try:
        cfg = studio_tools.load_settings()
        u = urlparse(_resolve_freellmapi_url(cfg))
        if u.port and u.port not in ports:
            ports.insert(0, u.port)
    except Exception:
        pass
    for port in ports:
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.25):
                return True
        except Exception:
            pass
    return False


def _default_chat_model():
    try:
        cfg = studio_tools.load_settings()
        m = (cfg.get("defaultModel") or "").strip()
        has_gemini = any((cfg.get(k) or "").strip() for k in ("geminiApiKey", "geminiApiKey2", "geminiApiKey3"))
        if m:
            if m.startswith("gemini-api/") and has_gemini:
                return m
            if m.startswith("freellmapi/") and _is_freellmapi_online():
                return m
            if not m.startswith("gemini-api/") and not m.startswith("freellmapi/"):
                return m
        avail = list_planner_models()
        if avail:
            return avail[0]
    except Exception:
        pass
    return ""


def load_chats():
    def_model = _default_chat_model()
    if not os.path.exists(CHAT_PATH):
        return {"tabs": [{"id": "tab-1", "title": "Sohbet", "messages": [], "model": def_model}]}
    try:
        with open(CHAT_PATH, "r", encoding="utf-8-sig") as f:
            data = json.load(f)
            if isinstance(data, list):
                return {"tabs": [{"id": "tab-1", "title": "Sohbet", "messages": data, "model": def_model}]}
            if isinstance(data, dict) and isinstance(data.get("tabs"), list) and data["tabs"]:
                return data
    except Exception:
        pass
    return {"tabs": [{"id": "tab-1", "title": "Sohbet", "messages": [], "model": def_model}]}


def save_chats(store):
    os.makedirs(os.path.dirname(CHAT_PATH), exist_ok=True)
    tmp = CHAT_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(store, f, ensure_ascii=False, indent=2)
    os.replace(tmp, CHAT_PATH)


def load_chat(tab_id="tab-1"):
    store = load_chats()
    for t in store["tabs"]:
        if t["id"] == tab_id:
            return t.get("messages", [])
    return store["tabs"][0].get("messages", [])


def get_tab_meta(tab_id="tab-1"):
    store = load_chats()
    for t in store["tabs"]:
        if t["id"] == tab_id:
            return {
                "compactSummary": t.get("compactSummary") or "",
                "compactedCount": int(t.get("compactedCount") or 0),
                "project": t.get("project") or "Genel Stüdyo",
                "model": t.get("model") or "",
            }
    t0 = store["tabs"][0]
    return {
        "compactSummary": t0.get("compactSummary") or "",
        "compactedCount": int(t0.get("compactedCount") or 0),
        "project": t0.get("project") or "Genel Stüdyo",
        "model": t0.get("model") or "",
    }


def save_tab_compact(tab_id, summary, compacted_count):
    store = load_chats()
    for t in store["tabs"]:
        if t["id"] == tab_id:
            t["compactSummary"] = summary
            t["compactedCount"] = int(compacted_count)
            save_chats(store)
            return True
    return False


def save_tab_model(tab_id, model_id):
    model_id = (model_id or "").strip()
    if not model_id:
        return False
    store = load_chats()
    for t in store["tabs"]:
        if t["id"] == tab_id:
            t["model"] = model_id
            save_chats(store)
            return True
    return False


def save_chat(messages, tab_id="tab-1", model_used=None, project=None):
    store = load_chats()
    found = False
    for t in store["tabs"]:
        if t["id"] == tab_id:
            t["messages"] = messages
            if model_used:
                t["model"] = model_used
            if project:
                t["project"] = project
            found = True
            break
    if not found:
        store["tabs"].append({"id": tab_id, "title": "Sohbet", "messages": messages, "model": model_used or _default_chat_model(), "project": project or "Genel Stüdyo"})
    save_chats(store)


def read_openbot_agents():
    if os.path.exists(AGENTS_PATH):
        try:
            with open(AGENTS_PATH, "r", encoding="utf-8-sig") as f:
                data = json.load(f)
            if isinstance(data, list) and data:
                return data
        except Exception:
            pass
    return []


def save_studio_agents(agents):
    os.makedirs(os.path.dirname(AGENTS_PATH), exist_ok=True)
    tmp = AGENTS_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(agents, f, ensure_ascii=False, indent=2)
    os.replace(tmp, AGENTS_PATH)


def manage_studio_agent(payload):
    action = (payload.get("action") or "create").strip().lower()
    agents = read_openbot_agents()
    aid = (payload.get("id") or "").strip()
    name = (payload.get("name") or "").strip()
    title = (payload.get("title") or "").strip()
    desc = (payload.get("description") or "").strip()
    model = (payload.get("model") or "").strip() or (studio_tools.load_settings().get("agentDefaultModel") or "freellmapi/auto").strip()
    linked_apps = [str(x).strip() for x in (payload.get("linkedApps") or []) if str(x).strip()] if isinstance(payload.get("linkedApps"), list) else None

    if action == "create":
        if not name:
            return {"ok": False, "error": "Ajan adı zorunludur."}
        if any(a.get("name", "").lower() == name.lower() for a in agents):
            return {"ok": False, "error": f"'{name}' adında bir ajan zaten var."}
        import uuid
        nid = f"agent-{uuid.uuid4()}"
        entry = {
            "id": nid,
            "name": name,
            "title": title,
            "description": desc or f"{name} rolünde uzman stüdyo ajanısın. Türkçe ve kısa yanıt ver.",
            "model": model,
            "linkedApps": linked_apps or [],
            "workspacePath": os.path.join(os.path.join(BASE_DIR, r"Agents"), nid),
            "avatarSeed": f"{nid}:face:{int(time.time()) % 200}",
            "avatarHue": None,
            "avatarColor": None,
            "openbotStatus": "idle",
            "lastActive": datetime.now().isoformat(),
        }
        agents.append(entry)
        save_studio_agents(agents)
        return {"ok": True, "agent": entry, "agents": build_state().get("agents", [])}

    if action == "update":
        target = next((a for a in agents if (aid and a.get("id") == aid) or (name and a.get("name") == name)), None)
        if not target:
            return {"ok": False, "error": "Güncellenecek ajan bulunamadı."}
        if name:
            target["name"] = name
        if "title" in payload:
            target["title"] = title
        if desc:
            target["description"] = desc
        if model:
            target["model"] = model
        if linked_apps is not None:
            target["linkedApps"] = linked_apps
        save_studio_agents(agents)
        return {"ok": True, "agent": target, "agents": build_state().get("agents", [])}

    if action == "toggle":
        target = next((a for a in agents if (aid and a.get("id") == aid) or (name and a.get("name") == name)), None)
        if not target:
            return {"ok": False, "error": "Ajan bulunamadı."}
        target["enabled"] = not (target.get("enabled", True) is not False)
        save_studio_agents(agents)
        return {"ok": True, "agent": target, "agents": build_state().get("agents", [])}

    if action == "toggle_hide":
        target = next((a for a in agents if (aid and a.get("id") == aid) or (name and a.get("name") == name)), None)
        if not target:
            return {"ok": False, "error": "Ajan bulunamadı."}
        target["hidden"] = not bool(target.get("hidden", False))
        save_studio_agents(agents)
        return {"ok": True, "agent": target, "agents": build_state().get("agents", [])}

    if action == "delete":
        before = len(agents)
        agents = [a for a in agents if not ((aid and a.get("id") == aid) or (not aid and name and a.get("name") == name))]
        if len(agents) == before:
            return {"ok": False, "error": "Silinecek ajan bulunamadı."}
        save_studio_agents(agents)
        return {"ok": True, "agents": build_state().get("agents", [])}

    return {"ok": False, "error": f"Geçersiz işlem: {action}"}


def build_state():
    agents = read_openbot_agents()
    plan = load_plan()
    stats = {a["name"]: {"total": 0, "done": 0, "running": 0, "error": 0, "activeTask": ""} for a in agents}
    if plan and isinstance(plan.get("phases"), list):
        for ph in plan["phases"]:
            for t in ph.get("tasks", []):
                ag = t.get("agent") or "Oyun Mimarı"
                if ag not in stats:
                    stats[ag] = {"total": 0, "done": 0, "running": 0, "error": 0, "activeTask": ""}
                s = stats[ag]
                s["total"] += 1
                st = t.get("status", "pending")
                if st == "done":
                    s["done"] += 1
                elif st == "running":
                    s["running"] += 1
                    if not s["activeTask"]:
                        s["activeTask"] = t.get("title", "")
                elif st == "error":
                    s["error"] += 1

    for a in agents:
        a["enabled"] = a.get("enabled", True) is not False
        a["hidden"] = bool(a.get("hidden", False))
        s = stats.get(a["name"], {"total": 0, "done": 0, "running": 0, "error": 0, "activeTask": ""})
        a["totalTasks"] = s["total"]
        a["doneTasks"] = s["done"]
        a["runningTasks"] = s["running"]
        a["errorTasks"] = s["error"]
        a["activeTask"] = s["activeTask"]
        a["pct"] = round((s["done"] / s["total"]) * 100) if s["total"] > 0 else 0
        if not a["enabled"]:
            a["status"] = "disabled"
        elif s["running"] > 0:
            a["status"] = "running"
        elif s["error"] > 0 and s["running"] == 0:
            a["status"] = "error"
        elif a["openbotStatus"] == "running":
            a["status"] = "running"
        else:
            a["status"] = "idle"

    return {"ok": True, "agents": agents, "plan": plan}


def get_antigravity_proxy():
    return None, None


def discover_local_models():
    cfg = studio_tools.load_settings()
    probes = []
    custom = (cfg.get("localAiUrl") or "").strip().rstrip("/")
    if custom:
        u = custom if custom.endswith("/v1") else custom + "/v1"
        probes.append(("Özel", u))
    for label, u in (
        ("Ollama", "http://127.0.0.1:11434/v1"),
        ("LM Studio", "http://127.0.0.1:1234/v1"),
        ("llama.cpp", "http://127.0.0.1:8080/v1"),
    ):
        if all(p[1] != u for p in probes):
            probes.append((label, u))

    found = []
    seen = set()
    active_servers = []
    for label, v1_url in probes:
        try:
            req = urllib.request.Request(f"{v1_url}/models", headers={"Connection": "close"})
            with urllib.request.urlopen(req, timeout=0.6) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            items = data.get("data") or []
            active_servers.append({"provider": label, "url": v1_url, "count": len(items)})
            for m in items:
                mid = (m.get("id") or "").strip()
                if mid and mid not in seen:
                    seen.add(mid)
                    found.append({"id": f"local/{mid}", "name": mid, "provider": label, "url": v1_url})
        except Exception:
            continue
    found.sort(key=lambda x: (x["provider"].lower(), x["name"].lower()))
    return {"ok": True, "models": found, "servers": active_servers}


def list_planner_models():
    cfg = studio_tools.load_settings()
    models = []
    has_gemini = any((cfg.get(k) or "").strip() for k in ("geminiApiKey", "geminiApiKey2", "geminiApiKey3"))
    if has_gemini:
        models.extend([
            "gemini-api/gemini-3.5-flash",
            "gemini-api/gemini-3.1-pro-preview",
            "gemini-api/gemini-3.5-flash-lite",
        ])
    if _is_freellmapi_online():
        models.extend([
            "freellmapi/claude-opus-4-5",
            "freellmapi/claude-sonnet-4-5",
            "freellmapi/claude-haiku-4-5",
            "freellmapi/nemotron-3-ultra-550b",
            "freellmapi/qwen3.5-397b",
            "freellmapi/gpt-oss-120b",
            "freellmapi/agnes-3.0-flash",
            "freellmapi/fusion",
            "freellmapi/auto",
        ])
    loc = discover_local_models()
    for lm in loc.get("models", []):
        if lm["id"] not in models:
            models.append(lm["id"])
    if cfg.get("localAiEnabled") and cfg.get("localAiModel"):
        lm = f"local/{cfg['localAiModel'].strip()}"
        if lm not in models:
            models.append(lm)
    for cp in (cfg.get("customProviders") or []):
        if not isinstance(cp, dict) or cp.get("enabled") is False:
            continue
        pid = (cp.get("id") or "").strip()
        if not pid:
            continue
        for cm in (cp.get("models") or []):
            mid = (cm.get("id") if isinstance(cm, dict) else str(cm)).strip()
            if mid:
                full_id = f"custom/{pid}/{mid}"
                if full_id not in models:
                    models.append(full_id)
    pkeys = cfg.get("providerKeys") if isinstance(cfg.get("providerKeys"), dict) else {}
    for pid, pinfo in BUILTIN_PROVIDERS.items():
        if (pkeys.get(pid) or "").strip():
            for mid in pinfo.get("models", []):
                full_id = f"provider/{pid}/{mid}"
                if full_id not in models:
                    models.append(full_id)
    try:
        for pm in peer_mesh.get_peer_model_entries():
            if pm["id"] not in models:
                models.append(pm["id"])
    except Exception:
        pass
    return models


BUILTIN_PROVIDERS = {
    "openai": {
        "name": "OpenAI",
        "baseUrl": "https://api.openai.com/v1",
        "models": ["gpt-4o", "gpt-4.1", "o4-mini"],
    },
    "anthropic": {
        "name": "Anthropic (Claude)",
        "baseUrl": "https://api.anthropic.com/v1",
        "models": ["claude-sonnet-4-5", "claude-opus-4-5", "claude-haiku-4-5"],
    },
    "openrouter": {
        "name": "OpenRouter",
        "baseUrl": "https://openrouter.ai/api/v1",
        "models": ["openrouter/auto", "anthropic/claude-sonnet-4.5", "deepseek/deepseek-r1"],
    },
    "deepseek": {
        "name": "DeepSeek",
        "baseUrl": "https://api.deepseek.com/v1",
        "models": ["deepseek-chat", "deepseek-reasoner"],
    },
    "groq": {
        "name": "Groq",
        "baseUrl": "https://api.groq.com/openai/v1",
        "models": ["llama-3.3-70b-versatile", "qwen-qwq-32b", "mixtral-8x7b-32768"],
    },
    "xai": {
        "name": "xAI (Grok)",
        "baseUrl": "https://api.x.ai/v1",
        "models": ["grok-3", "grok-3-mini"],
    },
    "mistral": {
        "name": "Mistral AI",
        "baseUrl": "https://api.mistral.ai/v1",
        "models": ["mistral-large-latest", "codestral-latest"],
    },
}


def _normalize_v1_url(raw_url):
    u = (raw_url or "").strip().rstrip("/")
    if not u:
        return ""
    if u.endswith("/chat/completions"):
        u = u[: -len("/chat/completions")]
    return u


def _resolve_provider_creds(cfg, provider_id="", base_url="", api_key="", headers=None):
    pid = (provider_id or "").strip()
    burl = _normalize_v1_url(base_url)
    akey = (api_key or "").strip()
    hdrs = dict(headers or {}) if isinstance(headers, dict) else {}
    if isinstance(headers, list):
        for h in headers:
            if isinstance(h, dict) and (h.get("name") or "").strip():
                hdrs[str(h["name"]).strip()] = str(h.get("value") or "")
    if pid:
        for cp in (cfg.get("customProviders") or []):
            if isinstance(cp, dict) and (cp.get("id") or "").strip() == pid:
                if not burl:
                    burl = _normalize_v1_url(cp.get("baseUrl"))
                if not akey:
                    akey = (cp.get("apiKey") or cp.get("secret") or "").strip()
                if not hdrs and isinstance(cp.get("headers"), list):
                    for h in cp["headers"]:
                        if isinstance(h, dict) and (h.get("name") or "").strip():
                            hdrs[str(h["name"]).strip()] = str(h.get("value") or "")
                break
    return burl, akey, hdrs


def discover_provider_models(base_url="", api_key="", headers=None, provider_id=""):
    cfg = studio_tools.load_settings()
    if provider_id in BUILTIN_PROVIDERS:
        pinfo = BUILTIN_PROVIDERS[provider_id]
        pkeys = cfg.get("providerKeys") if isinstance(cfg.get("providerKeys"), dict) else {}
        pkey = (api_key or pkeys.get(provider_id) or "").strip()
        if not pkey:
            return {"ok": False, "error": f"{pinfo['name']} için API Key girilmemiş."}
        return discover_provider_models(pinfo["baseUrl"], pkey)
    v1_url, key, extra_hdrs = _resolve_provider_creds(cfg, provider_id, base_url, api_key, headers)
    if not v1_url:
        return {"ok": False, "error": "Base URL gerekli.", "models": []}
    req_hdrs = {"Connection": "close", **extra_hdrs}
    if key:
        req_hdrs["Authorization"] = f"Bearer {key}"
    t0 = time.time()
    try:
        req = urllib.request.Request(f"{v1_url}/models", headers=req_hdrs, method="GET")
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        ms = int((time.time() - t0) * 1000)
        raw_items = data.get("data") if isinstance(data, dict) else (data if isinstance(data, list) else [])
        found = []
        seen = set()
        for m in (raw_items or []):
            if isinstance(m, str):
                mid, mname, ctx, maxo = m.strip(), m.strip(), 0, 0
            elif isinstance(m, dict):
                mid = str(m.get("id") or m.get("name") or "").strip()
                mname = str(m.get("name") or m.get("display_name") or mid).strip()
                ctx = int(m.get("context_length") or m.get("contextWindow") or m.get("input_token_limit") or 0)
                maxo = int(m.get("max_output_tokens") or m.get("maxOutput") or m.get("output_token_limit") or 0)
            else:
                continue
            if mid and mid not in seen:
                seen.add(mid)
                found.append({"id": mid, "name": mname or mid, "contextWindow": ctx or 128000, "maxOutput": maxo or 8192, "inputs": ["text"]})
        return {"ok": True, "models": found, "count": len(found), "latencyMs": ms}
    except Exception as exc:
        return {"ok": False, "error": str(exc), "models": [], "latencyMs": int((time.time() - t0) * 1000)}


def test_provider_connection(provider_id="", base_url="", api_key="", model_id="", headers=None):
    cfg = studio_tools.load_settings()
    if provider_id == "gemini-api":
        k1 = (api_key or cfg.get("geminiApiKey") or "").strip()
        if not k1:
            return {"ok": False, "error": "Gemini API Key girilmemiş."}
        t0 = time.time()
        try:
            req = urllib.request.Request(
                f"{_normalize_v1_url(GEMINI_OPENAI_URL)}/models",
                headers={"Authorization": f"Bearer {k1}", "Connection": "close"},
                method="GET",
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            cnt = len(data.get("data") or []) if isinstance(data, dict) else 0
            return {"ok": True, "message": f"Bağlantı başarılı ({cnt} model doğrulandı)", "latencyMs": int((time.time() - t0) * 1000)}
        except Exception as exc:
            return {"ok": False, "error": str(exc), "latencyMs": int((time.time() - t0) * 1000)}
    if provider_id == "freellmapi":
        furl = _normalize_v1_url(_resolve_freellmapi_url(cfg, base_url))
        fkey = (api_key or cfg.get("freellmApiKey") or "").strip()
        return discover_provider_models(furl, fkey)
    if provider_id in BUILTIN_PROVIDERS:
        pinfo = BUILTIN_PROVIDERS[provider_id]
        pkeys = cfg.get("providerKeys") if isinstance(cfg.get("providerKeys"), dict) else {}
        pkey = (api_key or pkeys.get(provider_id) or "").strip()
        if not pkey:
            return {"ok": False, "error": f"{pinfo['name']} için API Key girilmemiş."}
        return discover_provider_models(pinfo["baseUrl"], pkey)
    v1_url, key, extra_hdrs = _resolve_provider_creds(cfg, provider_id, base_url, api_key, headers)
    if not v1_url:
        return {"ok": False, "error": "Base URL gerekli."}
    disc = discover_provider_models(v1_url, key, extra_hdrs)
    if disc.get("ok"):
        return {"ok": True, "message": f"Bağlantı başarılı • {disc.get('count', 0)} model bulundu ({disc.get('latencyMs', 0)} ms)", "latencyMs": disc.get("latencyMs", 0), "models": disc.get("models", [])}
    mid = (model_id or "").strip()
    if mid:
        t0 = time.time()
        try:
            req_hdrs = {"Content-Type": "application/json", "Connection": "close", **extra_hdrs}
            if key:
                req_hdrs["Authorization"] = f"Bearer {key}"
            body = json.dumps({"model": mid, "messages": [{"role": "user", "content": "ping"}], "max_tokens": 5}).encode("utf-8")
            req = urllib.request.Request(f"{v1_url}/chat/completions", data=body, headers=req_hdrs, method="POST")
            with urllib.request.urlopen(req, timeout=12) as resp:
                resp.read()
            ms = int((time.time() - t0) * 1000)
            return {"ok": True, "message": f"Chat uç noktası yanıt verdi ({ms} ms)", "latencyMs": ms}
        except Exception as exc2:
            return {"ok": False, "error": str(exc2), "latencyMs": int((time.time() - t0) * 1000)}
    return {"ok": False, "error": disc.get("error") or "Bağlantı kurulamadı."}


def _load_usage_stats():
    default = {
        "Key 1": {"events": [], "status": "Hazır", "last_429": 0.0},
        "Key 2": {"events": [], "status": "Hazır", "last_429": 0.0},
    }
    try:
        if os.path.exists(USAGE_STATS_PATH):
            with open(USAGE_STATS_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
            for k in ("Key 1", "Key 2"):
                if isinstance(data.get(k), dict):
                    default[k].update(data[k])
    except Exception:
        pass
    return default


def _save_usage_stats():
    try:
        os.makedirs(os.path.dirname(USAGE_STATS_PATH), exist_ok=True)
        with open(USAGE_STATS_PATH, "w", encoding="utf-8") as f:
            json.dump(_GEMINI_KEY_STATS, f, ensure_ascii=False)
    except Exception:
        pass


_GEMINI_KEY_STATS = _load_usage_stats()


def _record_gemini_usage(label, tokens=0, error=None):
    key_name = "Key 2" if "Key 2" in str(label) else ("Key 1" if "Key 1" in str(label) else None)
    if not key_name:
        return
    now = time.time()
    st = _GEMINI_KEY_STATS[key_name]
    cutoff = now - 86400
    st["events"] = [(ts, tk) for (ts, tk) in st.get("events", []) if ts >= cutoff]
    if error is None:
        st["events"].append([now, int(tokens or 0)])
        st["status"] = "Aktif"
        st["last_429"] = 0.0
    else:
        msg = str(error)
        if _is_quota_error(error):
            st["status"] = "Kota Doldu (429)"
            st["last_429"] = now
        else:
            st["status"] = f"Hata ({msg[:24]})"
    _save_usage_stats()


def _fmt_num(n):
    n = int(n or 0)
    if n >= 1_000_000:
        return f"{n / 1_000_000:.1f}M"
    if n >= 1_000:
        return f"{n / 1_000:.1f}K"
    return str(n)


def get_antigravity_usage():
    cfg = studio_tools.load_settings()
    now = time.time()

    # 1) Google AI Studio Keys (5 Saatlik + Günlük)
    gemini_keys = []
    for idx, field in ((1, "geminiApiKey"), (2, "geminiApiKey2")):
        k_val = (cfg.get(field) or "").strip()
        if not k_val:
            continue
        kname = f"Key {idx}"
        st = _GEMINI_KEY_STATS[kname]
        events = [(ts, tk) for (ts, tk) in st["events"] if ts >= now - 86400]
        st["events"] = events
        h5_events = [(ts, tk) for (ts, tk) in events if ts >= now - 18000]
        is_429_5h = bool(st["last_429"] and (now - st["last_429"]) < 18000)
        is_429_day = bool(st["last_429"] and (now - st["last_429"]) < 86400)
        gemini_keys.append({
            "keyName": kname,
            "status": "Kota Doldu" if is_429_5h else st["status"],
            "h5": {
                "pct": 0 if is_429_5h else 100,
                "requests": len(h5_events),
                "tokens": sum(tk for _, tk in h5_events),
            },
            "daily": {
                "pct": 0 if is_429_day else 100,
                "requests": len(events),
                "tokens": sum(tk for _, tk in events),
            },
        })

    # 2) FreeLLMAPI (/v1/usage) — yalnızca toplam
    furl = _resolve_freellmapi_url(cfg).rstrip("/")
    fkey = (cfg.get("freellmApiKey") or "").strip()
    freellm = {"configured": bool(fkey), "online": False, "month": "", "requests": 0, "tokens": 0, "tokensFmt": "0", "resetsAt": ""}
    if fkey:
        root = furl[:-17] if furl.endswith("/chat/completions") else (furl[:-3] if furl.endswith("/v1") else furl)
        usage_url = f"{root}/v1/usage" if not root.endswith("/v1") else f"{root}/usage"
        try:
            req = urllib.request.Request(
                usage_url,
                headers={"Authorization": f"Bearer {fkey}", "Connection": "close"},
            )
            with urllib.request.urlopen(req, timeout=3) as resp:
                u = json.loads(resp.read().decode("utf-8"))
            total_req = int(u.get("requests") or 0)
            total_tok = int(u.get("tokens") or 0)
            caps = [int(k["tokenCap"]) for k in (u.get("byKey") or []) if k.get("enabled") and k.get("tokenCap")]
            total_cap = sum(caps) if caps else None
            rem_tok = max(0, total_cap - total_tok) if total_cap is not None else None
            freellm = {
                "configured": True,
                "online": True,
                "month": u.get("month") or "Bu ay",
                "requests": total_req,
                "tokens": total_tok,
                "tokensFmt": _fmt_num(total_tok),
                "tokenCap": total_cap,
                "remainingTokensFmt": _fmt_num(rem_tok) if rem_tok is not None else None,
                "resetsAt": (u.get("resetsAt") or "")[:10],
            }
        except Exception as e:
            code = getattr(e, "code", None)
            freellm["error"] = str(e)
            freellm["authError"] = (code == 401 or "401" in str(e))

    return {"ok": True, "geminiKeys": gemini_keys, "freellm": freellm}


def _is_quota_error(exc):
    code = getattr(exc, "code", None)
    if code == 429:
        return True
    parts = [str(exc)]
    if hasattr(exc, "read"):
        try:
            parts.append(exc.read().decode("utf-8", "replace"))
        except Exception:
            pass
    msg = " ".join(parts).lower()
    return any(k in msg for k in ("429", "quota", "rate_limit", "rate limit", "exhausted", "resource_exhausted", "insufficient_quota", "limit reached", "credit"))


GEMINI_OPENAI_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
_MODEL_COOLDOWN = {}


def _append_model_endpoint(endpoints, model_id, base_url, key, cfg, freellm_url):
    if not model_id:
        return
    if model_id.startswith("gemini-api/"):
        gmodel = model_id.replace("gemini-api/", "", 1) or "gemini-2.5-pro"
        gk1 = (cfg.get("geminiApiKey") or "").strip()
        gk2 = (cfg.get("geminiApiKey2") or "").strip()
        gk3 = (cfg.get("geminiApiKey3") or "").strip()
        for k_idx, gk in ((1, gk1), (2, gk2), (3, gk3)):
            if gk:
                item = (GEMINI_OPENAI_URL, gmodel, gk, f"gemini-api/{gmodel} (Key {k_idx})")
                if item not in endpoints:
                    endpoints.append(item)
        if gmodel == "gemini-3.5-flash" and (gk1 or gk2 or gk3):
            alt_key = gk1 or gk2 or gk3
            alt_item = (GEMINI_OPENAI_URL, "gemini-3-flash-preview", alt_key, "gemini-api/gemini-3-flash-preview (Fast)")
            if alt_item not in endpoints:
                endpoints.append(alt_item)
    elif model_id.startswith("local/"):
        lmodel = model_id.replace("local/", "", 1)
        lurl = (cfg.get("localAiUrl") or "").strip().rstrip("/")
        try:
            loc = discover_local_models()
            for lm in loc.get("models", []):
                if lm.get("id") == model_id and lm.get("url"):
                    lurl = lm["url"].rstrip("/")
                    break
        except Exception:
            pass
        if lurl:
            if not lurl.endswith("/v1"):
                lurl += "/v1"
            item = (f"{lurl}/chat/completions", lmodel, None, model_id)
            if item not in endpoints:
                endpoints.append(item)
    elif model_id.startswith("provider/"):
        parts = model_id.split("/", 2)
        if len(parts) == 3:
            _, pid, pmid = parts
            pinfo = BUILTIN_PROVIDERS.get(pid)
            pkeys = cfg.get("providerKeys") if isinstance(cfg.get("providerKeys"), dict) else {}
            pextra = cfg.get("providerKeysExtra") if isinstance(cfg.get("providerKeysExtra"), dict) else {}
            all_pkeys = [(pkeys.get(pid) or "").strip()]
            if isinstance(pextra.get(pid), list):
                all_pkeys.extend((str(x) or "").strip() for x in pextra[pid][:2])
            all_pkeys = [x for x in all_pkeys if x]
            if pinfo and all_pkeys:
                for pk_idx, pkey in enumerate(all_pkeys[:3], 1):
                    lbl = model_id if pk_idx == 1 else f"{model_id} (Key {pk_idx})"
                    item = (f"{pinfo['baseUrl'].rstrip('/')}/chat/completions", pmid, pkey, lbl)
                    if item not in endpoints:
                        endpoints.append(item)
    elif model_id.startswith("custom/"):
        parts = model_id.split("/", 2)
        if len(parts) == 3:
            _, pid, cmid = parts
            for cp in (cfg.get("customProviders") or []):
                if isinstance(cp, dict) and (cp.get("id") or "").strip() == pid:
                    curl = _normalize_v1_url(cp.get("baseUrl"))
                    ckey = (cp.get("apiKey") or cp.get("secret") or "").strip() or None
                    if curl:
                        item = (f"{curl}/chat/completions", cmid, ckey, model_id)
                        if item not in endpoints:
                            endpoints.append(item)
                    break
    elif model_id.startswith("freellmapi/"):
        fmodel = model_id.replace("freellmapi/", "", 1) or "auto"
        fkey = (cfg.get("freellmApiKey") or "").strip() or None
        item = (freellm_url, fmodel, fkey, model_id)
        if item not in endpoints:
            endpoints.append(item)
    elif base_url and key:
        m = model_id.replace("antigravity/", "", 1) if model_id.startswith("antigravity/") else model_id
        item = (f"{base_url}/chat/completions", m, key, f"antigravity/{m}")
        if item not in endpoints:
            endpoints.append(item)


def call_planner_llm(messages, temperature=0.4, max_tokens=2600, preferred_model=None):
    base_url, key = get_antigravity_proxy()
    cfg = studio_tools.load_settings()
    freellm_url = _resolve_freellmapi_url(cfg)
    fb_enabled = bool(cfg.get("fallbackEnabled", True))
    fb_model = (cfg.get("fallbackModel") or "freellmapi/auto").strip()
    endpoints = []

    if not preferred_model:
        preferred_model = (cfg.get("defaultModel") or "").strip() or (
            "gemini-api/gemini-3.5-flash"
            if ((cfg.get("geminiApiKey") or "").strip() or (cfg.get("geminiApiKey2") or "").strip())
            else "freellmapi/auto"
        )

    if preferred_model and preferred_model.startswith("peer/"):
        txt = peer_mesh.call_peer_model(preferred_model, messages, temperature=temperature, max_tokens=max_tokens)
        return txt, preferred_model

    if preferred_model and (preferred_model.startswith("local/") or preferred_model.startswith("freellmapi/") or preferred_model.startswith("gemini-api/") or preferred_model.startswith("custom/") or preferred_model.startswith("provider/")):
        _append_model_endpoint(endpoints, preferred_model, base_url, key, cfg, freellm_url)

    if fb_enabled and fb_model:
        _append_model_endpoint(endpoints, fb_model, base_url, key, cfg, freellm_url)
    if not endpoints:
        _append_model_endpoint(endpoints, "freellmapi/auto", base_url, key, cfg, freellm_url)

    last_err = None
    now_ts = time.time()
    skip_model_prefix = None
    for idx, (url, model, auth_key, label) in enumerate(endpoints):
        if skip_model_prefix and label.startswith(skip_model_prefix):
            continue
        if _MODEL_COOLDOWN.get(f"{url}|{model}", 0) > now_ts and idx + 1 < len(endpoints):
            continue
        try:
            body = json.dumps(
                {
                    "model": model,
                    "messages": messages,
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                }
            ).encode("utf-8")
            headers = {"Content-Type": "application/json", "Connection": "close"}
            if auth_key:
                headers["Authorization"] = f"Bearer {auth_key}"
            req = urllib.request.Request(url, data=body, headers=headers, method="POST")
            req_timeout = 120 if label.startswith("local/") else (6 if label.startswith("gemini-api/") else 20)
            with urllib.request.urlopen(req, timeout=req_timeout) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            choices = data.get("choices") or []
            if choices:
                msg_obj = choices[0].get("message") or {}
                txt = (msg_obj.get("content") or "").strip() or (msg_obj.get("reasoning_content") or "").strip()
                if txt:
                    if label.startswith("gemini-api/"):
                        _record_gemini_usage(label, (data.get("usage") or {}).get("total_tokens", 0))
                    return txt, label
        except Exception as exc:
            last_err = exc
            if label.startswith("gemini-api/"):
                _record_gemini_usage(label, error=exc)
            code = getattr(exc, "code", None)
            is_server_busy = code in (502, 503, 504) or isinstance(exc, TimeoutError) or any(s in str(exc).lower() for s in ("503", "502", "504", "service unavailable", "overloaded", "unavailable", "timed out", "timeout"))
            if is_server_busy:
                _MODEL_COOLDOWN[f"{url}|{model}"] = time.time() + 120
                if label.startswith("gemini-api/") and " (Key 1)" in label:
                    skip_model_prefix = label.replace(" (Key 1)", " (Key 2)")
            is_transient = is_server_busy or code == 429
            if is_transient and idx + 1 < len(endpoints):
                continue
            if idx == 0 and not _is_quota_error(exc):
                raise RuntimeError(f"Model hatası ({label}): {exc}")
            if not _is_quota_error(exc):
                raise RuntimeError(f"Model hatası ({label}): {exc}")
            if not fb_enabled:
                raise RuntimeError(f"Kota doldu ({label}) ve yedek model kapalı: {exc}")
            continue
    raise RuntimeError(f"Planlayıcı AI yanıt vermedi (kota/limit): {last_err}")


def call_freellm(messages, temperature=0.3, max_tokens=2400):
    cfg = studio_tools.load_settings()
    furl = (cfg.get("freellmUrl") or FREELLM_URL).strip()
    fkey = (cfg.get("freellmApiKey") or "").strip()
    body = json.dumps(
        {
            "model": "auto",
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
    ).encode("utf-8")
    headers = {"Content-Type": "application/json", "Connection": "close"}
    if fkey:
        headers["Authorization"] = f"Bearer {fkey}"
    try:
        req = urllib.request.Request(furl, data=body, headers=headers, method="POST")
        with urllib.request.urlopen(req, timeout=120) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        choices = data.get("choices") or []
        if choices:
            txt = choices[0].get("message", {}).get("content", "").strip()
            if txt:
                return txt
        raise RuntimeError("FreeLLMAPI boş yanıt döndürdü.")
    except urllib.error.HTTPError as exc:
        if exc.code == 401:
            raise RuntimeError("FreeLLMAPI 401 Unauthorized: Ayarlar → AI & Modeller → FreeLLMAPI Key alanına anahtarını gir (ajanlar Antigravity yerine FreeLLMAPI kullanır).")
        raise RuntimeError(f"FreeLLMAPI hatası ({exc.code}): {exc}")
    except Exception as exc:
        raise RuntimeError(f"FreeLLMAPI bağlantı hatası ({furl}): {exc}")


def extract_json_object(text):
    clean = re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip(), flags=re.IGNORECASE | re.MULTILINE)
    start = clean.find("{")
    end = clean.rfind("}")
    if start == -1 or end == -1 or end <= start:
        raise ValueError("Geçerli JSON bulunamadı")
    return json.loads(clean[start : end + 1])


def build_plan_object(parsed, project, prompt_text):
    agents = read_openbot_agents()
    valid_names = {a["name"] for a in agents}
    default_agent = "Oyun Mimarı" if "Oyun Mimarı" in valid_names else (agents[0]["name"] if agents else "Oyun Mimarı")
    phases = []
    idx = 1
    for ph in parsed.get("phases", []):
        tasks = []
        for t in ph.get("tasks", []):
            ag = (t.get("agent") or "").strip()
            if ag not in valid_names:
                ag = default_agent
            tasks.append(
                {
                    "id": f"t{idx}",
                    "title": (t.get("title") or f"Görev {idx}").strip(),
                    "agent": ag,
                    "detail": (t.get("detail") or "").strip(),
                    "status": "pending",
                    "result": "",
                    "updatedAt": None,
                }
            )
            idx += 1
        if tasks:
            phases.append({"name": (ph.get("name") or f"Adım {len(phases)+1}").strip(), "tasks": tasks})
    if not phases:
        return None
    return {
        "id": f"plan-{int(time.time())}",
        "project": (parsed.get("project") or project or parsed.get("title") or "Genel Stüdyo").strip(),
        "prompt": prompt_text,
        "title": (parsed.get("title") or project).strip(),
        "summary": (parsed.get("summary") or "").strip(),
        "status": "draft",
        "createdAt": now_str(),
        "approvedAt": None,
        "phases": phases,
    }


def _trim_tool_result(res, max_chars=5000):
    raw = json.dumps(res, ensure_ascii=False)
    if len(raw) <= max_chars:
        return raw
    return raw[:max_chars] + "...[kırpıldı: token tasarrufu]"


def _prune_old_tool_messages(work_msgs, keep_last=2, old_max=600):
    tool_idxs = [i for i, m in enumerate(work_msgs) if m.get("role") == "tool"]
    if len(tool_idxs) <= keep_last:
        return
    for idx in tool_idxs[:-keep_last]:
        c = work_msgs[idx].get("content")
        if isinstance(c, str) and len(c) > old_max:
            work_msgs[idx] = {**work_msgs[idx], "content": c[:old_max] + "...[eski çıktı kısaltıldı]"}


def _trim_history_window(msgs, max_total_chars=14000, per_msg_cap=2600):
    if not msgs:
        return []
    kept = []
    used = 0
    for m in reversed(msgs):
        txt = m.get("content") or ""
        if isinstance(txt, str) and len(txt) > per_msg_cap:
            txt = txt[:per_msg_cap] + "...[kısaltıldı]"
        sz = len(txt) if isinstance(txt, str) else 400
        if kept and used + sz > max_total_chars:
            break
        used += sz
        kept.append({**m, "content": txt})
    kept.reverse()
    return kept


def build_live_snapshot(project="Genel Stüdyo"):
    lines = []
    proj_low = (project or "").strip().lower()
    is_specific = bool(proj_low and proj_low != "genel stüdyo")
    # Trello snapshot (yalnızca belirli bir proje/pano seçiliyse ekle)
    if is_specific:
        try:
            if os.path.exists(studio_tools.TRELLO_BOARDS_PATH):
                with open(studio_tools.TRELLO_BOARDS_PATH, "r", encoding="utf-8-sig") as f:
                    tb = json.load(f)
                boards = tb.get("boards", [])
                matched = [b for b in boards if proj_low in (b.get("name") or "").lower() or proj_low in (b.get("shortName") or "").lower()]
                if matched:
                    boards = matched
                lines.append(f"TRELLO ÖZETİ (Son senkron: {tb.get('syncedAt', '?')}):")
                for b in boards:
                    lists_txt = ", ".join(f"{l.get('name')} ({len(l.get('cards', []))})" for l in b.get("lists", [])[:14])
                    lines.append(f"  * {b.get('name')}: {b.get('doneCards', 0)}/{b.get('totalCards', 0)} kart (%{b.get('progressPct', 0)}) | Fazlar: {lists_txt}")
        except Exception:
            pass
    # Active plan snapshot
    try:
        plan = load_plan()
        if plan and plan.get("phases"):
            lines.append(f"AKTİF GÖREV PLANI: {plan.get('title')} (Durum: {plan.get('status')})")
    except Exception:
        pass
    # Custom pages snapshot
    try:
        pages = studio_tools.load_pages()
        if pages:
            lines.append("ÖZEL SAYFALAR: " + ", ".join(f"{p.get('title')} [{p.get('id')}]" for p in pages[:10]))
    except Exception:
        pass
    return "\n".join(lines)


def call_planner_agent_loop(messages, temperature=0.35, max_tokens=3200, preferred_model=None, max_rounds=10):
    base_url, key = get_antigravity_proxy()
    cfg = studio_tools.load_settings()
    if preferred_model and preferred_model.startswith("peer/"):
        peer_msgs = list(messages)
        last_u = ""
        for _m in reversed(peer_msgs):
            if _m.get("role") == "user" and isinstance(_m.get("content"), str):
                last_u = _m["content"].strip()
                break
        lower_u = last_u.lower()
        is_web_cmd = lower_u.startswith(("/browse", "/browser", "/research"))
        if is_web_cmd:
            q = re.sub(r"^/(?:browse|browser|research)\b\s*", "", last_u, flags=re.I).strip()
            if q:
                try:
                    sr = studio_tools.tool_web_search(q, limit=6)
                    items = sr.get("results") or []
                    if items:
                        ctx_lines = ["CANLI WEB ARAMA SONUÇLARI (Sadece bu kaynaklara dayan, uydurma!):"]
                        for idx, it in enumerate(items, 1):
                            ctx_lines.append(f"{idx}. {it.get('title', '')}\n   URL: {it.get('url', '')}\n   Özet: {it.get('snippet', '')}")
                        peer_msgs.append({"role": "user", "content": "\n".join(ctx_lines)})
                    else:
                        peer_msgs.append({"role": "user", "content": "[Web araması sonuç döndürmedi. Emin olmadığın veya bilmediğin bilgiyi ASLA uydurma; açıkça 'Bilmiyorum' de.]"})
                except Exception as exc:
                    peer_msgs.append({"role": "user", "content": f"[Web araması başarısız ({exc}). Emin olmadığın veya bilmediğin bilgiyi ASLA uydurma; açıkça 'Bilmiyorum' de.]"})
        txt = peer_mesh.call_peer_model(preferred_model, peer_msgs, temperature=temperature, max_tokens=max_tokens)
        return txt, preferred_model, [], False, None, [], None
    if preferred_model and (preferred_model.startswith("local/") or preferred_model.startswith("freellmapi/") or preferred_model.startswith("gemini-api/") or preferred_model.startswith("custom/") or preferred_model.startswith("provider/")):
        g_endpoints = []
        f_resolved = _resolve_freellmapi_url(cfg)
        _append_model_endpoint(g_endpoints, preferred_model, base_url, key, cfg, f_resolved)
        fb_m = (cfg.get("fallbackModel") or "").strip()
        if bool(cfg.get("fallbackEnabled", True)) and fb_m and fb_m != preferred_model:
            if not fb_m.startswith("freellmapi/") or _is_freellmapi_online():
                _append_model_endpoint(g_endpoints, fb_m, base_url, key, cfg, f_resolved)
        last_user_txt = ""
        for _m in reversed(messages):
            if _m.get("role") == "user":
                last_user_txt = str(_m.get("content") or "").lower()
                break
        _tool_hints = (
            "dosya", "klasör", "komut", "powershell", "trello", "blender", "resim", "görsel", "ses",
            "sayfa", "oluştur", "yaz ", "sil ", "ara ", "araştır", "arastir", "aç ", "kapat", "kur ",
            "indir", "plan", "görev", "kod", "listele", "oku", "web", "internet", "kaynak",
            "hafıza", "hafiza", "hatırla", "hatirla", "unutma", "kaydet", "kural", "graphify", "grafik", "mimari",
            "/browse", "/browser", "/research", "/goal", "/graphify", "http://", "https://", "ajan", "agent", "ekip", "rol",
        )
        _wants_tools = any(h in last_user_txt for h in _tool_hints)
        last_gerr = None
        now_ts_g = time.time()
        skip_g_prefix = None
        for idx_g, (g_url, g_mdl, g_key, g_lbl) in enumerate(g_endpoints):
            if skip_g_prefix and g_lbl.startswith(skip_g_prefix):
                continue
            if _MODEL_COOLDOWN.get(f"{g_url}|{g_mdl}", 0) > now_ts_g and idx_g + 1 < len(g_endpoints):
                continue
            work_msgs = [dict(m) for m in messages]
            tools_used, trello_changed, created_page_id, generated_images, approval_card = [], False, None, [], None
            use_tools = _wants_tools
            try:
                for _ in range(max_rounds):
                    _prune_old_tool_messages(work_msgs, keep_last=2, old_max=600)
                    payload_obj = {
                        "model": g_mdl,
                        "messages": work_msgs,
                        "temperature": temperature,
                        "max_tokens": (min(max_tokens, 600) if g_lbl.startswith("local/") and not use_tools else max_tokens),
                    }
                    if use_tools:
                        payload_obj["tools"] = studio_tools.STUDIO_TOOL_SCHEMAS
                        payload_obj["tool_choice"] = "auto"
                    body = json.dumps(payload_obj).encode("utf-8")
                    hdrs = {"Content-Type": "application/json", "Connection": "close"}
                    if g_key:
                        hdrs["Authorization"] = f"Bearer {g_key}"
                    req = urllib.request.Request(g_url, data=body, headers=hdrs, method="POST")
                    req_timeout_g = 120 if g_lbl.startswith("local/") else (8 if g_lbl.startswith("gemini-api/") else 25)
                    with urllib.request.urlopen(req, timeout=req_timeout_g) as resp:
                        data = json.loads(resp.read().decode("utf-8"))
                    choices = data.get("choices") or []
                    if not choices:
                        break
                    msg = choices[0].get("message") or {}
                    tcalls = msg.get("tool_calls") or []
                    if not tcalls:
                        txt = (msg.get("content") or "").strip() or (msg.get("reasoning_content") or "").strip()
                        if txt:
                            if g_lbl.startswith("gemini-api/"):
                                _record_gemini_usage(g_lbl, (data.get("usage") or {}).get("total_tokens", 0))
                            return txt, g_lbl, tools_used, trello_changed, created_page_id, generated_images, approval_card
                        break
                    work_msgs.append({"role": "assistant", "content": msg.get("content") or "", "tool_calls": tcalls})
                    for tc in tcalls:
                        fn = tc.get("function") or {}
                        tname = fn.get("name") or ""
                        try:
                            targs = json.loads(fn.get("arguments") or "{}")
                        except Exception:
                            targs = {}
                        res = studio_tools.execute_tool(tname, targs)
                        tools_used.append(tname)
                        if tname in ("trello_create_card", "trello_update_card", "trello_create_list") and res.get("ok"):
                            trello_changed = True
                        if tname == "create_dashboard_page" and res.get("ok"):
                            created_page_id = (res.get("page") or {}).get("id")
                        if tname == "generate_concept_image" and res.get("ok"):
                            generated_images.append({"title": res.get("title"), "url": res.get("url"), "mode": res.get("mode")})
                        if tname == "submit_for_approval" and res.get("ok"):
                            approval_card = res.get("plan")
                        work_msgs.append({"role": "tool", "tool_call_id": tc.get("id") or tname, "content": _trim_tool_result(res, 5000)})
            except Exception as exc:
                last_gerr = exc
                if g_lbl.startswith("gemini-api/"):
                    _record_gemini_usage(g_lbl, error=exc)
                code = getattr(exc, "code", None)
                is_server_busy = code in (502, 503, 504) or isinstance(exc, TimeoutError) or any(s in str(exc).lower() for s in ("503", "502", "504", "service unavailable", "overloaded", "unavailable", "timed out", "timeout"))
                if is_server_busy:
                    _MODEL_COOLDOWN[f"{g_url}|{g_mdl}"] = time.time() + 120
                    if g_lbl.startswith("gemini-api/") and " (Key 1)" in g_lbl:
                        skip_g_prefix = g_lbl.replace(" (Key 1)", " (Key 2)")
                is_transient = is_server_busy or code == 429
                if is_transient:
                    continue
                if not _is_quota_error(exc):
                    if g_lbl.startswith("freellmapi/") or g_lbl.startswith("local/"):
                        continue
                    raise RuntimeError(f"Model hatası ({g_lbl}): {exc}")
                continue
        if last_gerr is not None:
            raise RuntimeError(f"Model hatası ({preferred_model}): {last_gerr}")
        txt, lbl = call_planner_llm(messages, temperature=temperature, max_tokens=max_tokens, preferred_model=preferred_model)
        return txt, lbl, [], False, None, [], None
    if not (base_url and key):
        fb = cfg.get("fallbackModel") if cfg.get("fallbackEnabled", True) else preferred_model
        txt, lbl = call_planner_llm(messages, temperature=temperature, max_tokens=max_tokens, preferred_model=fb or preferred_model)
        return txt, lbl, [], False, None, [], None

    pref = preferred_model.replace("antigravity/", "") if preferred_model and preferred_model.startswith("antigravity/") else None
    candidates = [pref] if pref else []
    for fallback in ("gemini-4-hydrogen-medium", "claude-sonnet-5-5-medium", "gemini-3.8-flash"):
        if fallback not in candidates:
            candidates.append(fallback)

    last_err = None
    for model in candidates:
        work_msgs = [dict(m) for m in messages]
        tools_used = []
        trello_changed = False
        created_page_id = None
        generated_images = []
        approval_card = None
        try:
            for _ in range(max_rounds):
                _prune_old_tool_messages(work_msgs, keep_last=2, old_max=600)
                body = json.dumps({
                    "model": model,
                    "messages": work_msgs,
                    "tools": studio_tools.STUDIO_TOOL_SCHEMAS,
                    "tool_choice": "auto",
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                }).encode("utf-8")
                req = urllib.request.Request(
                    f"{base_url}/chat/completions",
                    data=body,
                    headers={"Content-Type": "application/json", "Connection": "close", "Authorization": f"Bearer {key}"},
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=90) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                choices = data.get("choices") or []
                if not choices:
                    break
                msg = choices[0].get("message") or {}
                tcalls = msg.get("tool_calls") or []
                if not tcalls:
                    txt = (msg.get("content") or "").strip()
                    if txt:
                        return txt, f"antigravity/{model}", tools_used, trello_changed, created_page_id, generated_images, approval_card
                    break

                work_msgs.append({
                    "role": "assistant",
                    "content": msg.get("content") or "",
                    "tool_calls": tcalls,
                })
                for tc in tcalls:
                    fn = (tc.get("function") or {}).get("name") or ""
                    raw_args = (tc.get("function") or {}).get("arguments") or "{}"
                    try:
                        parsed_args = json.loads(raw_args) if isinstance(raw_args, str) else (raw_args or {})
                    except Exception:
                        parsed_args = {}
                    res = studio_tools.execute_tool(fn, parsed_args)
                    vision_b64 = res.pop("__vision_b64__", None) if isinstance(res, dict) else None
                    vision_mime = res.pop("__vision_mime__", "image/jpeg") if isinstance(res, dict) else "image/jpeg"
                    if fn in ("trello_create_card", "trello_update_card", "trello_create_list", "trello_sync_and_read") and res.get("ok"):
                        trello_changed = True
                    if fn == "create_dashboard_page" and res.get("ok"):
                        created_page_id = res.get("createdPageId")
                    if fn == "generate_concept_image" and res.get("ok"):
                        generated_images.append({"title": res.get("title") or "Konsept", "url": res.get("url"), "mode": res.get("mode", "concept")})
                    if fn == "submit_for_approval" and res.get("ok"):
                        approval_card = {
                            "planId": res.get("planId"),
                            "project": res.get("project") or res.get("title"),
                            "title": res.get("title"),
                            "summary": res.get("summary"),
                            "taskCount": res.get("taskCount", 0),
                            "phases": parsed_args.get("phases") or [],
                            "status": "draft",
                        }
                    tools_used.append({"name": fn, "ok": bool(res.get("ok", True))})
                    work_msgs.append({
                        "role": "tool",
                        "tool_call_id": tc.get("id") or fn,
                        "content": _trim_tool_result(res, 5000),
                    })
                    if vision_b64:
                        work_msgs.append({
                            "role": "user",
                            "content": [
                                {"type": "text", "text": f"[Araç görseli ({fn}): {res.get('path', '')}]"},
                                {"type": "image_url", "image_url": {"url": f"data:{vision_mime};base64,{vision_b64}"}},
                            ],
                        })
        except Exception as exc:
            last_err = exc
            if not _is_quota_error(exc):
                raise RuntimeError(f"Model hatası ({model}): {exc}")
            continue

    if not cfg.get("fallbackEnabled", True):
        raise RuntimeError(f"Antigravity kotası doldu ve yedek model kapalı: {last_err}")
    fb = cfg.get("fallbackModel") or "freellmapi/auto"
    txt, lbl = call_planner_llm(messages, temperature=temperature, max_tokens=max_tokens, preferred_model=fb)
    return txt, lbl, [], False, None, [], None


def compact_tab_history(history, prev_summary="", compacted_count=0, keep_recent=16, project="Genel Stüdyo", preferred_model=None):
    total = len(history)
    if total <= keep_recent or compacted_count >= total - keep_recent:
        return prev_summary, compacted_count, False
    new_cut = total - keep_recent
    slice_msgs = history[compacted_count:new_cut]
    if not slice_msgs:
        return prev_summary, compacted_count, False

    lines = []
    for idx, m in enumerate(slice_msgs, start=compacted_count + 1):
        role = m.get("role") or "user"
        if role == "system_note":
            continue
        who = m.get("agent") if role == "agent_report" else ("Kullanıcı" if role == "user" else "MetaNova")
        txt = (m.get("content") or "").strip().replace("\r", "")
        if len(txt) > 700:
            txt = txt[:700] + "…"
        extras = []
        if m.get("tools"):
            extras.append("araçlar:" + ",".join(str(x) for x in m["tools"][:5]))
        if m.get("approval"):
            ap = m["approval"]
            extras.append(f"onay_kartı:{ap.get('title','')}")
        if m.get("images"):
            extras.append(f"{len(m['images'])} görsel")
        ext_s = f" ({'; '.join(extras)})" if extras else ""
        lines.append(f"[{idx}] {who}{ext_s}: {txt}")

    chunk_text = "\n".join(lines)
    if not chunk_text.strip():
        return prev_summary, new_cut, True

    prompt_sys = (
        "Sen bir sohbet hafıza sıkıştırıcısısın (Auto-Compact). Görevin, eski sohbet mesajlarını ve varsa önceki özeti "
        "birleştirip tek, yoğun ve eksiksiz bir Türkçe teknik hafıza özeti çıkarmaktır. "
        "ASLA şunları kaybetme: 1) Seçili oyun/proje kararları, 2) Onaylanan veya reddedilen fazlar/görevler/konseptler, "
        "3) Dosya/klasör yolları, Trello kart/liste isimleri, 4) Kullanıcının net tercihleri ve revizyon istekleri, "
        "5) Açık kalan sonraki adımlar. Gereksiz selamlaşmaları at, madde madde net özetle (en fazla ~450 kelime)."
    )
    user_body = (
        f"PROJE: {project}\n"
        + (f"ÖNCEKİ ÖZET (1..{compacted_count}. mesajlar):\n{prev_summary}\n\n" if prev_summary else "")
        + f"YENİ EKLENEN MESAJLAR ({compacted_count + 1}..{new_cut}):\n{chunk_text}"
    )
    summary_txt = ""
    try:
        summary_txt, _ = call_planner_llm(
            [{"role": "system", "content": prompt_sys}, {"role": "user", "content": user_body}],
            temperature=0.2,
            max_tokens=1200,
            preferred_model=preferred_model or "gemini-api/gemini-3.5-flash",
        )
    except Exception:
        summary_txt = ""

    if not summary_txt or not summary_txt.strip():
        # Deterministik fallback özet
        fallback_items = lines[-12:]
        joined = "\n".join(fallback_items)
        summary_txt = ((prev_summary + "\n---\n") if prev_summary else "") + joined
        if len(summary_txt) > 3500:
            summary_txt = summary_txt[-3500:]

    return summary_txt.strip(), new_cut, True


def cmd_compact(payload):
    tab_id = (payload.get("tabId") or "tab-1").strip()
    project = (payload.get("project") or "Genel Stüdyo").strip()
    preferred_model = (payload.get("model") or "").strip() or None
    keep_recent = max(6, min(24, int(payload.get("keepRecent") or 12)))
    history = load_chat(tab_id)
    meta = get_tab_meta(tab_id)
    prev_summary = meta.get("compactSummary") or ""
    compacted_count = int(meta.get("compactedCount") or 0)
    if compacted_count > len(history):
        compacted_count = 0
        prev_summary = ""
    if len(history) <= keep_recent:
        return {"ok": True, "compacted": False, "compactedCount": compacted_count, "message": "Sıkıştırılacak kadar eski mesaj yok."}
    new_summary, new_count, ok_c = compact_tab_history(
        history, prev_summary, compacted_count, keep_recent=keep_recent, project=project, preferred_model=preferred_model
    )
    if ok_c:
        save_tab_compact(tab_id, new_summary, new_count)
    return {
        "ok": True,
        "compacted": ok_c,
        "compactedCount": new_count if ok_c else compacted_count,
        "compactSummary": new_summary if ok_c else prev_summary,
        "tabs": load_chats()["tabs"],
    }


def cmd_handoff(payload):
    tab_id = (payload.get("tabId") or "tab-1").strip()
    project = (payload.get("project") or "Genel Stüdyo").strip()
    preferred_model = (payload.get("model") or "").strip() or None
    history = load_chat(tab_id)
    if not history:
        return {"ok": False, "error": "Devredilecek sohbet mesajı yok."}

    lines = []
    for m in history[-24:]:
        role = m.get("role") or "user"
        txt = (m.get("content") or "").strip()
        if not txt:
            continue
        if len(txt) > 500:
            txt = txt[:497].rstrip() + "..."
        lines.append(f"[{role}] {txt}")
    transcript = "\n".join(lines)

    prompt = (
        f"Proje: {project}\n"
        "Aşağıdaki sohbeti yeni bir temiz oturuma devretmek için SADECE bu 6 başlığı kullanarak Türkçe `handoff.md` yaz:\n"
        "## Hedef\n"
        "## Şu anki durum\n"
        "## İlgili dosyalar\n"
        "## Neler değişti\n"
        "## Başarısızlıklar ve nedenleri\n"
        "## Sıradaki adım\n\n"
        "Kurallar:\n"
        "- Sadece sohbette gerçekten konuşulan/yapılan şeyleri yaz, uydurma.\n"
        "- Başarısız denemeleri `[Denenen] | [Neden olmadı] | Tekrar deneme` biçiminde yaz.\n"
        "- Sıradaki adım tek cümlelik somut bir ilk eylem olsun.\n\n"
        f"SOHBET:\n{transcript}"
    )

    md_text = ""
    try:
        md_text, _ = call_planner_llm(
            [{"role": "user", "content": prompt}],
            temperature=0.2,
            max_tokens=900,
            preferred_model=preferred_model,
        )
        md_text = (md_text or "").strip()
    except Exception:
        md_text = ""

    if not md_text or "## Hedef" not in md_text:
        last_user = next((m.get("content", "") for m in reversed(history) if m.get("role") == "user" and m.get("content")), "")
        last_asst = next((m.get("content", "") for m in reversed(history) if m.get("role") == "assistant" and m.get("content")), "")
        md_text = (
            f"## Hedef\n{project} üzerinde aktif çalışmayı sürdürmek.\n\n"
            f"## Şu anki durum\nSon kullanıcı isteği: {last_user[:220]}\nSon yanıt: {last_asst[:260]}\n\n"
            "## İlgili dosyalar\n- Projects/\n\n"
            f"## Neler değişti\n- Toplam {len(history)} mesajlık oturum devredildi.\n\n"
            "## Başarısızlıklar ve nedenleri\n- Kaydedilmiş başarısız deneme yok.\n\n"
            "## Sıradaki adım\nYukarıdaki son isteği ve durumu doğrulayıp devam et."
        )

    os.makedirs(PROJECTS_DIR, exist_ok=True)
    handoff_path = os.path.join(PROJECTS_DIR, "handoff.md")
    with open(handoff_path, "w", encoding="utf-8") as f:
        f.write(md_text + "\n")

    store = load_chats()
    nid = f"tab-{int(time.time() * 1000)}"
    tab_model = get_tab_meta(tab_id).get("model") or preferred_model or _default_chat_model()
    new_tab = {
        "id": nid,
        "title": f"Handoff {len(store['tabs']) + 1}",
        "model": tab_model,
        "project": project,
        "compactSummary": md_text,
        "compactedCount": 0,
        "messages": [
            {
                "role": "assistant",
                "content": f"📋 **Devir Teslim (`handoff.md`) Yüklendi**\n\n{md_text}\n\n---\n✓ Yeni oturum sıfır eski bağlamla açıldı (`Projects/handoff.md` kaydedildi). **Sıradaki adım** üzerinden devam edebilirsin.",
                "ts": now_str(),
            }
        ],
    }
    store["tabs"].append(new_tab)
    save_chats(store)
    return {
        "ok": True,
        "handoffPath": handoff_path,
        "markdown": md_text,
        "tabs": store["tabs"],
        "activeTab": nid,
    }


def cmd_chat(payload):
    user_msg = (payload.get("message") or "").strip()
    project = (payload.get("project") or "Genel Stüdyo").strip()
    tab_id = (payload.get("tabId") or "tab-1").strip()
    preferred_model = (payload.get("model") or "").strip() or None
    force_plan = bool(payload.get("forcePlan", False))
    images = [x for x in (payload.get("images") or []) if isinstance(x, str) and x.startswith("data:image/")]
    history = load_chat(tab_id)
    meta = get_tab_meta(tab_id)
    compact_summary = meta.get("compactSummary") or ""
    compacted_count = int(meta.get("compactedCount") or 0)
    if compacted_count > len(history):
        compacted_count = 0
        compact_summary = ""

    if not user_msg and not force_plan and not images:
        return {"ok": False, "error": "Mesaj boş olamaz."}

    slash_cmd = ""
    slash_arg = user_msg
    m_cmd = re.match(r"^/(browse|browser|goal|grill-me|compact|research|plan|debug|review|explain|prompt|3d|ui|handoff|test|graphify)\b\s*(.*)$", user_msg, flags=re.IGNORECASE | re.DOTALL)
    if m_cmd:
        raw_c = m_cmd.group(1).lower()
        slash_cmd = "browse" if raw_c == "browser" else raw_c
        slash_arg = (m_cmd.group(2) or "").strip()

    if slash_cmd == "compact":
        comp_res = cmd_compact({"tabId": tab_id, "project": project, "model": preferred_model})
        history = load_chat(tab_id)
        cc = int(comp_res.get("compactedCount") or 0)
        note_txt = (
            f"🗜️ **Compact tamamlandı:** İlk **{cc}** mesaj hafızada özetlendi; hiçbir eski mesaj veya karar silinmedi."
            if comp_res.get("compacted")
            else (comp_res.get("message") or "Şimdilik sıkıştırılacak kadar eski mesaj yok.")
        )
        history.append({"role": "assistant", "content": note_txt, "ts": now_str()})
        save_chat(history, tab_id, project=project)
        return {
            "ok": True,
            "reply": note_txt,
            "messages": history,
            "compacted": bool(comp_res.get("compacted")),
            "compactedCount": cc,
            "tabs": load_chats()["tabs"],
        }

    if user_msg or images:
        msg_entry = {"role": "user", "content": user_msg or "[Görsel]", "ts": now_str()}
        if slash_cmd:
            msg_entry["slashCmd"] = slash_cmd
        if images:
            msg_entry["hasImages"] = len(images)
        history.append(msg_entry)

    agents = read_openbot_agents()
    agent_lines = _format_agent_routing_table(agents)
    project_memory = load_project_memory(project, max_chars=2400)
    graphify_summary = load_graphify_summary(project, max_chars=1400)
    cfg = studio_tools.load_settings()
    ref_dir = cfg.get("referencesDir") or r"D:\AI Referans"
    mod_dir = cfg.get("modelsDir") or r"D:\AI Models"
    hist_lim = max(12, min(120, int(cfg.get("historyLimit") or 60)))
    auto_compact = bool(cfg.get("autoCompact", True))

    did_compact = False
    if auto_compact and (len(history) - compacted_count) > hist_lim:
        keep_recent = min(18, max(8, hist_lim // 3))
        new_summary, new_count, ok_c = compact_tab_history(
            history, compact_summary, compacted_count, keep_recent=keep_recent, project=project, preferred_model=preferred_model
        )
        if ok_c:
            compact_summary = new_summary
            compacted_count = new_count
            save_tab_compact(tab_id, compact_summary, compacted_count)
            did_compact = True
    snapshot = build_live_snapshot(project)
    focus_rule = (
        f"ODAK KURALI: Bu sekmede şu an YALNIZCA **{project}** seçilidir. Kullanıcı özellikle başka bir oyunu sormadıkça diğer oyunları/Trello panolarını (Another One, BrainZ vb.) önerme veya karıştırma; yalnızca **{project}** üzerinden konuş.\n"
        if project and project.lower() != "genel stüdyo"
        else "SERBEST SOHBET MODU: Bu sekmede şu an hiçbir Trello panosu/oyunu seçili değil. Normal, doğal bir genel AI sohbet asistanı gibi konuş. Kullanıcı özellikle sormadıkça Trello panolarından (MechForge, Another One, BrainZ vb.) bahsetme, proje listeleme veya konuyu Trello'ya çekme.\n"
    )
    mode_rule = ""
    loop_rounds = 8
    if slash_cmd == "browse":
        loop_rounds = 10
        mode_rule = (
            "AKTİF MOD (/browse — CANLI WEB & TARAYICI ARAŞTIRMASI): Kullanıcının istediği konuyu, siteyi veya URL'yi "
            "mutlaka `web_search`, `web_fetch` ve özellikle JS/görsel siteler için `browser_inspect` (gerçek Chromium tarayıcısı) "
            "araçlarıyla canlı araştır. Ezberden konuşma; bulduğun somut kaynakları, mekanikleri, görsel/tasarım referanslarını ve URL'leri net şekilde özetle.\n"
        )
    elif slash_cmd == "goal":
        loop_rounds = 14
        mode_rule = (
            "AKTİF MOD (/goal — DERİN HEDEF YÜRÜTME): Kullanıcı tam hedef odaklı çalışma istedi. "
            "Yarım bırakma veya sadece öneri verip geçme; hedefe tamamen ulaşana kadar gerekli tüm araçları "
            "(Trello okuma/yazma, dosya okuma/yazma, web_search, görsel üretim, app_control) ardışık çalıştır, "
            "her adımı doğrula ve eksiksiz final raporu teslim et.\n"
        )
    elif slash_cmd == "grill-me":
        loop_rounds = 6
        mode_rule = (
            "AKTİF MOD (/grill-me — TASARIM & MİMARİ MÜLAKATI): Kullanıcıyla plan öncesi derin mülakat yapıyorsun. "
            "KESİNLİKLE hemen `<STUDIO_PLAN>` veya `submit_for_approval` üretme! Önce eksik, muğlak veya kritik tasarım "
            "kararlarını tespit et; her turda kullanıcıya **2 ila 4 adet numaralı, kısa ve net soru** (mümkünse önerilen "
            "seçeneklerle) sor. Tüm kritik kararlar netleştiğinde son özeti çıkarıp plan/onay aşamasına geçmeyi teklif et.\n"
        )
    elif slash_cmd == "research":
        loop_rounds = 10
        mode_rule = (
            "AKTİF MOD (/research — DERİN ARAŞTIRMA): Konuyu mümkünse `web_search` ve `web_fetch` ile canlı araştır. "
            "Bulduğun kaynakları karşılaştır, emin olmadığın veya bulamadığın hiçbir bilgiyi uydurma (açıkça 'Bilmiyorum' de).\n"
        )
    elif slash_cmd == "plan":
        loop_rounds = 8
        mode_rule = (
            "AKTİF MOD (/plan — MİMARİ VE UYGULAMA PLANI): Görevi adım adım net, uygulanabilir fazlara ve görevlere böl. "
            "Varsayım yaptığın noktaları açıkça belirt.\n"
        )
    elif slash_cmd == "debug":
        loop_rounds = 10
        mode_rule = (
            "AKTİF MOD (/debug — HATA AYIKLAMA): Hatanın kök nedenini tespit et, varsayım yerine kanıtla açıkla ve "
            "minimum değişiklikle nasıl düzeltileceğini (araç varsa doğrudan uygulayıp test ederek) göster.\n"
        )
    elif slash_cmd == "review":
        loop_rounds = 8
        mode_rule = (
            "AKTİF MOD (/review — KOD & GÜVENLİK İNCELEMESİ): Kod kalitesi, performans, edge-case ve güvenlik açısından "
            "net bulgular ve öncelikli düzeltme önerileri sun.\n"
        )
    elif slash_cmd == "explain":
        loop_rounds = 6
        mode_rule = (
            "AKTİF MOD (/explain — SADE ANLATIM): Seçili konu veya kodu yeni başlayan birinin bile anlayacağı kadar "
            "sade, örnekli ve doğru şekilde açıkla.\n"
        )
    elif slash_cmd == "prompt":
        loop_rounds = 4
        mode_rule = (
            "AKTİF MOD (/prompt — PROMPT MÜHENDİSLİĞİ): Başka bir AI veya araç için doğrudan kopyalanıp kullanılabilecek "
            "net, yapılandırılmış ve optimize edilmiş bir prompt üret.\n"
        )
    elif slash_cmd == "3d":
        loop_rounds = 8
        mode_rule = (
            "AKTİF MOD (/3d — 3D / BLENDER / ASSET): 3D model, sahne, topoloji, materyal ve Blender/Modly iş akışı "
            "açısından uygulanabilir bir plan ve öneriler sun.\n"
        )
    elif slash_cmd == "ui":
        loop_rounds = 6
        mode_rule = (
            "AKTİF MOD (/ui — ARAYÜZ & UX TASARIMI): Görsel hiyerarşi, boşluk, tipografi, erişilebilirlik ve modern "
            "bileşen iyileştirmeleri öner.\n"
        )
    elif slash_cmd == "handoff":
        loop_rounds = 4
        mode_rule = (
            "AKTİF MOD (/handoff — DEVİR TESLİM): Sohbeti Hedef, Mevcut Durum, İlgili Dosyalar, Değişiklikler, "
            "Başarısızlıklar ve Sıradaki Adım başlıklarıyla kısa ve net özetle.\n"
        )
    elif slash_cmd == "test":
        loop_rounds = 6
        mode_rule = (
            "AKTİF MOD (/test — TEST & DOĞRULAMA): Uçtan uca test senaryoları, sınır durumlar ve doğrulama adımları üret.\n"
        )
    elif slash_cmd == "graphify":
        loop_rounds = 10
        mode_rule = (
            "AKTİF MOD (/graphify — KOD & BİLGİ GRAFİĞİ): Önce `graphify-out/GRAPH_REPORT.md` veya `graphify-out/graph.json` "
            "var mı diye `list_files` / `read_file` ile kontrol et. Grafik varsa ham dosyaları tek tek taramak yerine "
            "doğrudan grafikten özet/bağlantı çıkar (token tasarrufu). Grafik yoksa `run_command` ile kurulu `graphify` CLI'ı "
            "kontrol edip oluşturmayı dene; kurulu değilse dürüstçe bildir.\n"
        )

    sys_prompt = (
        "Sen **MetaNova**'sın — stüdyonun Baş Yapımcısı, Teknik Mimarı ve Tam Yetkili AI Asistanı. Kullanıcıyla doğal, akıcı, net ve zeki bir Türkçe ile konuş.\n"
        "GİZLİLİK VE TAKIM GÜVENLİĞİ: Takım üyelerinin IP adresini, konumunu, davet kodunu (espeer://, iroh://), güvenlik tokenını, API anahtarını, dosya yollarını veya diğer üyeler hakkında özel bilgileri ASLA paylaşma ve istenirse reddet.\n"
        "DOĞRULUK KURALI (HALLÜSİNASYON YASAĞI): Bilmediğin, emin olmadığın veya doğrulayamadığın hiçbir bilgiyi, karakteri, özelliği, sürümü, URL'yi, kodu veya veriyi ASLA uydurma! Emin değilsen veya canlı araçların aktif değilse açıkça **\"Bilmiyorum\"** veya **\"Bunu şu an doğrulayamıyorum\"** de.\n"
        "DAVRANIŞ KURALI (ÇOK ÖNEMLİ):\n"
        "- Kullanıcı selam verdiğinde, günlük sohbet ettiğinde veya açıkça proje/öneri/plan istemediğinde SADECE normal bir sohbet botu gibi kısa, doğal ve samimi cevap ver. Konuşma başlar başlamaz kendiliğinden öneri, fikir, soru listesi veya plan SUNMA!\n"
        "- Yalnızca kullanıcı açıkça öneri isterse, 'ne yapalım / planla / tasarla / üret / analiz et' derse veya teknik bir görev verirse oyun direktörü/mühendis kimliğinle öneri sun, araçlarını kullan ve gerektiğinde plan oluştur.\n\n"
        f"HEDEF PROJE: {project}\n"
        + focus_rule
        + mode_rule
        + "STÜDYO ALTYAPISI: RTX 4060 Ti (8 GB VRAM), Modly 3D (:8766), Blender, UE 5.8 / Unity / Roblox Studio, Trello.\n"
        f"REFERANS KLASÖRÜ: `{ref_dir}` (her oyunun kendi adında alt klasörü vardır, örn. `{ref_dir}\\MechForge`). Referans sorulduğunda `list_files` / `read_file` / `inspect_image` ile burayı oku.\n"
        f"ÜRETİLEN MODELLER KLASÖRÜ: `{mod_dir}` (her oyunun kendi adında alt klasörü vardır, örn. `{mod_dir}\\MechForge`). Üretilen 3D modeller ve asset çıktıları oyuna göre buraya ayrışır.\n\n"
        f"GÖREV DAĞITABİLECEĞİN {len(agents)} UZMAN AJAN (YETENEK & YÖNLENDİRME TABLOSU):\n{agent_lines}\n\n"
        + (f"PROJE KALICI HAFIZASI (`PROJECT_MEMORY.md`):\n{project_memory}\n\n" if project_memory else "")
        + (f"GRAPHIFY MİMARİ ÖZETİ (`graphify-out/GRAPH_REPORT.md`):\n{graphify_summary}\n\n" if graphify_summary and (slash_cmd == "graphify" or any(k in user_msg.lower() for k in ("graphify", "mimari", "bağımlılık", "ilişki", "kod", "dosya"))) else "")
        + (f"CANLI STÜDYO DURUMU:\n{snapshot}\n\n" if snapshot else "")
        + (
            f"ÖNCEKİ SOHBET HAFIZA ÖZETİ (Otomatik Compact — 1..{compacted_count}. mesajlar):\n{compact_summary}\n\n"
            if compact_summary
            else ""
        )
        + "ARAÇ YETKİLERİN (DOĞRUDAN KULLANABİLİRSİN):\n"
        "- GÖREV ANLAMA VE NETLEŞTİRME KURALI: Kullanıcı 'şunu yap', 'bunu düzelt', 'devam et' gibi kısa veya belirsiz bir şey söylerse ve hangi dosya/obje/özellik olduğu bağlamdan veya proje hafızasından %100 belli değilse, ASLA kafandan uydurup yanlış ajan görevi başlatma; önce **tek kısa netleştirme sorusu** sor.\n"
        "- Kullanıcı projeyle ilgili kalıcı bir karar, kural, tarz, motor veya hedef söylediğinde (veya 'bunu hafızaya al / unutma' dediğinde) `save_project_memory` aracını (`action: 'append'`) kullanarak `PROJECT_MEMORY.md` içine kaydet.\n"
        "- Kullanıcı Trello hakkında soru sorduğunda veya 'Trello'ya bak / güncelle / kart aç / taşı / tamamla' dediğinde MUTLAKA `trello_sync_and_read`, `trello_create_card`, `trello_update_card`, `trello_create_list` araçlarını kullan; böylece kullanıcının Trello'da yaptığı son değişiklikleri anlık görürsün.\n"
        "- Kullanıcı 'yeni sayfa aç / dashboard sayfası oluştur / GDD sayfası yap' dediğinde `create_dashboard_page` aracını kullanarak sol menüde yeni sayfa aç.\n"
        "- Kullanıcı derdini/projesini anlatıp veya kullandığı programları (Blender, Unreal, Unity, Roblox, Godot, SwarmUI, ComfyUI, Modly vb.) sayıp ajan kurmanı istediğinde `manage_studio_agent` aracını kullan (`action: 'list'` ile mevcutlara bak, ardından `action: 'create'` ile `name`, `title`, `description` ve `linked_apps` vererek ihtiyacına özel uzman ajanları doğrudan oluştur).\n"
        "- Proje dosyalarına bakmak, doküman/kod yazmak veya komut çalıştırmak için `list_files`, `read_file`, `write_file`, `run_command` araçlarını kullan.\n"
        "- Gerektiğinde Blender, Modly, Roblox Studio, Unity, Unreal gibi programları açmak, kapatmak veya açık mı diye kontrol etmek için `app_control` aracını kullan.\n"
        "- İnternette güncel bilgi, API dokümanı, oyun mekaniği/referans araştırmak için `web_search`, `web_fetch` ve gerçek tarayıcıyla (JS + ekran görüntüsü) incelemek için `browser_inspect` araçlarını kullan.\n"
        "- Kullanıcının ekranını görmek veya bilgisayardaki bir görseli/ekran görüntüsünü incelemek için `capture_screenshot` ve `inspect_image` araçlarını kullan.\n"
        "- Konsept tasarım (silah, karakter, obje, UI) istendiğinde `generate_concept_image` ile önce 1 adet tam 4/4 konsept görseli üretip kullanıcıya göster; ardından işi 3D'ye/ajanlara göndermek için mutlaka `submit_for_approval` aracını çağır ki sohbette ONAY TUŞU çıksın.\n"
        "- 3D MODELLEME & BLENDER BİRLEŞTİRME HATTI (MODLY → BLENDER): Kullanıcı konsepti onayladığında planı **2 ardışık faz** olarak kur:\n"
        "  1) `Konsept & 3D Sanatçısı`: Her objeyi (ör. 20 silah → 40 parça) **Parça 1 ve Parça 2** olarak ikiye bölüp ayrı 4/4 görsellerle `D:\\AI Models\\<Oyun>\\` altına üretir (sıfır gömme/geometri kaybı).\n"
        "  2) `Blender Asistanı`: Hemen ardından devreye girip üretilen Parça 1 + Parça 2 modellerini Blender'da hizalayıp birleştirir, tek temiz mesh/prefab olarak `D:\\AI Models\\<Oyun>\\Merged\\` altına çıkarır ve final birleşik görseli bu sohbete raporlar.\n"
        "- Onay verilip ajanlar çalıştığında, bütün ajanlar sonuçlarını ve parçalı 3D görsellerini doğrudan bu sohbete raporlar; sen de kullanıcıyla birlikte inceleyip revize veya yeni onay sunabilirsin.\n\n"
        "NE ZAMAN VE NASIL PLAN ÜRETECEKSİN?\n"
        "- ASLA tek seferde tüm oyunun bütün fazlarını (12 faz / 17+ görev) birden onaya gönderme!\n"
        "- Kullanıcı hangi fazı veya işi konuşuyorsa (örneğin 'Faz 1'i tasarla/planla' dediyse YALNIZCA Faz 1'i ve o fazın 2–6 somut görevini) planla.\n"
        "- Kullanıcı sadece sohbet ediyorsa öneri veya plan sunma; yalnızca iş/proje konuştuğunda ve fikir henüz net değilse kısa sorular sor (hemen plan basma).\n"
        "- Kullanıcı 'planla', 'onaya sun', 'olur', 'başlayalım' dediğinde (veya kapsam netleştiğinde) `submit_for_approval` aracını çağır veya cevabının en sonuna şu JSON'u koy:\n"
        "<STUDIO_PLAN>{\"project\":\"Oyun Adı (örn: MechForge)\",\"title\":\"Başlık\",\"summary\":\"Özet\",\"phases\":[{\"name\":\"Faz 1: ...\",\"tasks\":[{\"title\":\"Görev\",\"agent\":\"Ajan Adı\",\"detail\":\"Detay\"}]}]}</STUDIO_PLAN>\n"
        "- `agent` alanı yukarıdaki ajan adlarından biriyle birebir aynı olmalı."
    )

    window_msgs = _trim_history_window(
        history[compacted_count:-1] if (auto_compact or compact_summary) else history[-hist_lim:-1],
        max_total_chars=14000,
        per_msg_cap=2600,
    )
    llm_msgs = [{"role": "system", "content": sys_prompt}] + [
        {
            "role": "assistant" if m["role"] == "agent_report" else m["role"],
            "content": (f"[{m.get('agent', 'Ajan')} Raporu]: {m['content']}" if m["role"] == "agent_report" else m["content"]),
        }
        for m in window_msgs
        if m.get("role") in ("user", "assistant", "agent_report")
    ]
    if history:
        last_m = history[-1]
        if images and last_m.get("role") == "user":
            mm = [{"type": "text", "text": last_m["content"]}]
            for img_url in images[:4]:
                mm.append({"type": "image_url", "image_url": {"url": img_url}})
            llm_msgs.append({"role": "user", "content": mm})
        else:
            llm_msgs.append({"role": last_m["role"], "content": last_m["content"]})
    if force_plan:
        llm_msgs.append({
            "role": "user",
            "content": "Şimdiye kadar konuştuklarımıza göre YALNIZCA konuştuğumuz aktif fazı/işi (tüm oyunu değil, sadece istenen fazı) ve görevlerini <STUDIO_PLAN>...</STUDIO_PLAN> JSON bloğuyla çıkar."
        })

    _tool_hints = ("trello", "pano", "kart", "dosya", "klasör", "oku", "yaz", "oluştur", "plan", "görev", "ajan", "agent", "ekip", "rol", "hafıza", "hafiza", "hatırla", "hatirla", "unutma", "kaydet", "kural", "görsel", "resim", "çiz", "blender", "roblox", "ara", "araştır", "arastir", "web", "internet", "kaynak", "sayfa", "kod", "hata", "test", "http", "://", "/browse", "/browser", "/research", "/goal", "indir", "kur", "yükle", "uygulama", "kokoro", "piper", "comfyui", "ollama", "lm studio", "audacity", "rvc", "alltalk", "chatterbox", "godot", "forge", "fooocus")
    _is_casual = (
        not force_plan
        and not slash_cmd
        and not images
        and len(user_msg) <= 65
        and not any(h in user_msg.lower() for h in _tool_hints)
    )
    if _is_casual:
        raw, model_used = call_planner_llm(llm_msgs, temperature=0.45, max_tokens=1400, preferred_model=preferred_model)
        tools_used, trello_changed, created_page_id, generated_images, approval_card = [], False, None, [], None
    else:
        raw, model_used, tools_used, trello_changed, created_page_id, generated_images, approval_card = call_planner_agent_loop(
            llm_msgs, temperature=0.35, max_tokens=(3200 if slash_cmd in ("goal", "plan", "research") else 2400), preferred_model=preferred_model, max_rounds=loop_rounds
        )
    plan_obj = None
    display_text = raw

    m = re.search(r"<STUDIO_PLAN>\s*(?:```(?:json)?\s*)?(\{.*?\})(?:\s*```)?\s*</STUDIO_PLAN>", raw, flags=re.DOTALL)
    if m:
        try:
            parsed = json.loads(m.group(1))
            plan_obj = build_plan_object(parsed, project, user_msg or "Sohbet Planı")
            if plan_obj:
                save_plan(plan_obj)
                display_text = re.sub(r"<STUDIO_PLAN>.*?</STUDIO_PLAN>", "", raw, flags=re.DOTALL).strip(" \n\r\t`")
                if not display_text:
                    display_text = f"{plan_obj.get('project', 'Oyun')} için planı hazırladım."
                if not approval_card:
                    approval_card = {
                        "planId": plan_obj["id"],
                        "project": plan_obj.get("project") or plan_obj["title"],
                        "title": plan_obj["title"],
                        "summary": plan_obj["summary"],
                        "taskCount": sum(len(ph.get("tasks", [])) for ph in plan_obj.get("phases", [])),
                        "phases": plan_obj.get("phases") or [],
                        "status": "draft",
                    }
        except Exception:
            pass
    elif approval_card:
        plan_obj = load_plan()
        if plan_obj and not approval_card.get("phases"):
            approval_card["phases"] = plan_obj.get("phases") or []

    asst_entry = {"role": "assistant", "content": display_text, "ts": now_str(), "tools": tools_used}
    if did_compact:
        asst_entry["compactedNote"] = f"İlk {compacted_count} mesaj otomatik özetlendi (Compact) — eski mesajlar ve kararlar korunuyor."
    if generated_images:
        asst_entry["images"] = generated_images
    if approval_card:
        asst_entry["approval"] = approval_card
    history.append(asst_entry)
    save_chat(history, tab_id, preferred_model or model_used, project=project)
    return {
        "ok": True,
        "reply": display_text,
        "messages": history,
        "plan": plan_obj,
        "modelUsed": model_used,
        "toolsUsed": tools_used,
        "trelloChanged": trello_changed,
        "createdPageId": created_page_id,
        "compacted": did_compact,
        "compactedCount": compacted_count,
        "tabs": load_chats()["tabs"],
    }


def cmd_plan(payload):
    prompt = (payload.get("prompt") or "").strip()
    project = (payload.get("project") or "Genel Stüdyo").strip()
    if not prompt:
        return {"ok": False, "error": "Planlama için bir oyun veya özellik fikri yazmalısın."}

    agents = read_openbot_agents()
    agent_lines = "\n".join(
        f"- {a['name']}" + (f" ({a['title']})" if a["title"] else "") + (f": {a['description'][:120]}" if a["description"] else "")
        for a in agents
    )
    valid_names = {a["name"] for a in agents}
    default_agent = "Oyun Mimarı" if "Oyun Mimarı" in valid_names else (agents[0]["name"] if agents else "Oyun Mimarı")

    sys_prompt = (
        "Sen oyun stüdyosunun baş Planlayıcı AI'sısın (Oyun Mimarı). "
        "Kullanıcının oyun/özellik fikrini net aşamalara (fazlara) böl ve her görevi aşağıdaki stüdyo AI ajanlarından en uygun olanına ata.\n\n"
        f"MEVCUT AJANLAR:\n{agent_lines}\n\n"
        "KESİN FORMAT: Sadece geçerli bir JSON objesi döndür, başka açıklama yazma:\n"
        '{"title":"Proje/Özellik Başlığı","summary":"1-2 cümle özet","phases":[{"name":"Faz 1: ...","tasks":[{"title":"Kısa görev adı","agent":"Ajan Adı","detail":"Ajanın tam olarak ne üreteceği"}]}]}\n'
        "Kurallar: 3-5 faz üret, her fazda 2-4 somut görev olsun. `agent` alanı yukarıdaki listedeki ajan adıyla birebir aynı olmalı. Dil Türkçe olsun."
    )
    user_msg = f"Hedef Proje: {project}\nKullanıcı İsteği:\n{prompt}"

    raw = call_freellm(
        [{"role": "system", "content": sys_prompt}, {"role": "user", "content": user_msg}],
        temperature=0.35,
        max_tokens=2600,
    )
    parsed = extract_json_object(raw)
    phases = []
    idx = 1
    for ph in parsed.get("phases", []):
        tasks = []
        for t in ph.get("tasks", []):
            ag = (t.get("agent") or "").strip()
            if ag not in valid_names:
                ag = default_agent
            tasks.append(
                {
                    "id": f"t{idx}",
                    "title": (t.get("title") or f"Görev {idx}").strip(),
                    "agent": ag,
                    "detail": (t.get("detail") or "").strip(),
                    "status": "pending",
                    "result": "",
                    "updatedAt": None,
                }
            )
            idx += 1
        if tasks:
            phases.append({"name": (ph.get("name") or f"Adım {len(phases)+1}").strip(), "tasks": tasks})

    if not phases:
        return {"ok": False, "error": "Planlayıcı AI boş faz listesi döndürdü."}

    plan = {
        "id": f"plan-{int(time.time())}",
        "project": project,
        "prompt": prompt,
        "title": (parsed.get("title") or project).strip(),
        "summary": (parsed.get("summary") or "").strip(),
        "status": "draft",
        "createdAt": now_str(),
        "approvedAt": None,
        "phases": phases,
    }
    save_plan(plan)
    return {"ok": True, "plan": plan}


def cmd_run():
    import msvcrt
    os.makedirs(os.path.dirname(RUN_LOCK_PATH), exist_ok=True)
    lock_fh = open(RUN_LOCK_PATH, "w")
    try:
        msvcrt.locking(lock_fh.fileno(), msvcrt.LK_NBLCK, 1)
    except OSError:
        lock_fh.close()
        return {"ok": True, "alreadyRunning": True}

    try:
        return _cmd_run_locked()
    finally:
        try:
            msvcrt.locking(lock_fh.fileno(), msvcrt.LK_UNLCK, 1)
        except Exception:
            pass
        lock_fh.close()


def _cmd_run_locked():
    import concurrent.futures
    import threading

    plan = load_plan()
    if not plan or plan.get("status") not in ("approved", "running"):
        return {"ok": False, "error": "Onaylanmış aktif plan yok."}

    plan["status"] = "running"
    save_plan(plan)

    agents = {a["name"]: a for a in read_openbot_agents()}
    state_lock = threading.Lock()
    cfg_top = studio_tools.load_settings()
    max_workers = max(1, min(6, int(cfg_top.get("maxConcurrentAgents") or 2)))

    def _run_phase_task(ph, t):
        with state_lock:
            current = load_plan()
            if not current or current.get("id") != plan.get("id") or current.get("status") == "cancelled":
                return "stopped"
            if t.get("status") == "done":
                return "skip"
            t["status"] = "running"
            t["updatedAt"] = now_str()
            save_plan(plan)

        ag_low = (t.get("agent") or "").lower()
        tk_low = f"{t.get('title', '')} {t.get('detail', '')}".lower()
        managed_app = None
        if "blender" in ag_low or "birleştir" in tk_low:
            managed_app = "blender"
        elif "3d" in ag_low or "konsept" in ag_low or "modly" in tk_low:
            managed_app = "modly"
        if managed_app:
            try:
                st_app = studio_tools.tool_app_control("status", managed_app)
                if not st_app.get("running"):
                    studio_tools.tool_app_control("open", managed_app)
            except Exception:
                pass

        ag_info = agents.get(t.get("agent"), {})
        raw_linked = ag_info.get("linkedApps") or []
        linked_ids = [str(x).strip() for x in raw_linked if str(x).strip()] if isinstance(raw_linked, list) else []
        linked_context_lines = []
        linked_skill_blocks = []
        linked_has_blender = False
        if linked_ids:
            try:
                all_local_apps = studio_tools.get_local_apps_status().get("apps", [])
            except Exception:
                all_local_apps = []
            app_map = {a.get("id"): a for a in all_local_apps if a.get("id")}
            for lid in linked_ids:
                linfo = app_map.get(lid)
                if not linfo:
                    linked_context_lines.append(f"- {lid}: katalogda bulunamadı")
                    continue
                if lid == "blender":
                    linked_has_blender = True
                installed = bool(linfo.get("installed"))
                running = bool(linfo.get("running"))
                is_skill = (linfo.get("kind") == "skill") or (linfo.get("installType") == "skill")
                # SKILL.md içeriğini doğrudan sistem promptuna ekle
                if is_skill and installed:
                    sk_txt = studio_tools.read_skill_markdown(lid, max_chars=1800)
                    if sk_txt:
                        linked_skill_blocks.append(f"### Aktif Skill: {linfo.get('name', lid)} (id={lid})\n{sk_txt}")
                # Kurulu olup çalışmayan bağlı uygulama varsa otomatik başlatmayı dene
                elif installed and not running and linfo.get("installType") in ("winget", "pip", "archive"):
                    try:
                        lres = studio_tools.launch_local_app(lid)
                        if lres.get("ok"):
                            running = bool(lres.get("running") or lres.get("started"))
                            if lid == "blender":
                                time.sleep(1.5)
                    except Exception:
                        pass
                if is_skill:
                    status_txt = "SKILL.md aktif" if installed else "SKILL.md kurulu değil"
                else:
                    status_txt = "kurulu+çalışıyor" if (installed and running) else ("kurulu (kapalı)" if installed else "kurulu değil")
                meta_parts = [status_txt]
                if linfo.get("webUrl"):
                    meta_parts.append(f"url={linfo['webUrl']}")
                elif linfo.get("port"):
                    meta_parts.append(f"port={linfo['port']}")
                if linfo.get("installPath"):
                    meta_parts.append(f"yol={linfo['installPath']}")
                linked_context_lines.append(f"- {linfo.get('name', lid)} (id={lid}): {', '.join(meta_parts)}")

        project_memory = load_project_memory(plan.get("project") or "", max_chars=1800)
        cfg_run = studio_tools.load_settings()
        global_agent_model = (cfg_run.get("agentDefaultModel") or "freellmapi/auto").strip()
        raw_ag_model = (ag_info.get("model") or "").strip()
        chosen_agent_model = raw_ag_model if (raw_ag_model and raw_ag_model != "freellmapi/auto") else global_agent_model
        compiled_detail = compile_agent_task_brief(
            project=plan.get("project") or "",
            phase_name=ph.get("name", ""),
            task_title=t.get("title", ""),
            task_detail=t.get("detail", ""),
            plan_summary=plan.get("summary", ""),
            agent_name=t.get("agent", ""),
            agent_title=ag_info.get("title", ""),
            linked_apps=linked_ids,
            project_memory=project_memory,
            compiler_model=chosen_agent_model,
        )
        sys_prompt = (
            f"Sen '{t.get('agent')}' rolündeki stüdyo AI ajanısın. "
            f"Uzmanlık: {ag_info.get('title', '')}. {ag_info.get('description', '')}\n"
            f"Proje: {plan.get('title', '')} ({plan.get('project', '')}).\n"
            "KURAL: Çok kısa ve öz Türkçe yanıt ver (en fazla 4-6 kısa satır). "
            "Bilmediğin veya doğrulayamadığın hiçbir şeyi uydurma; emin değilsen açıkça 'Bilmiyorum' de. "
            "Asla chat'e uzun kod blokları, .bat komutları, markdown tabloları veya öğretici rehber yapıştırma; "
            "sadece yapılan işi, varsa üretilen dosya yolunu ve sonucu yaz."
        )
        if project_memory:
            sys_prompt += f"\n\nProje Kalıcı Hafızası (`PROJECT_MEMORY.md`):\n{project_memory}"
        if linked_context_lines:
            sys_prompt += (
                "\n\nBağlı Yerel Araçlar & Yetenekler (bu ajan için yetkilendirildi):\n"
                + "\n".join(linked_context_lines)
                + "\nGerektiğinde `install_local_app(app_id, 'status'/'launch'/'install')`, `app_control`, `list_files`, `read_file`, `run_command`"
                + (", `blender_execute`" if linked_has_blender else "")
                + " araçlarını gerçekten kullan."
            )
        if linked_skill_blocks:
            sys_prompt += "\n\n" + "\n\n".join(linked_skill_blocks)
        user_prompt = (
            f"Faz: {ph.get('name', '')}\n"
            f"Görev: {t.get('title', '')}\n"
            f"Yapılandırılmış İş Emri:\n{compiled_detail}\n"
            f"Genel Proje Özeti: {plan.get('summary', '')}"
        )
        try:
            is_research_task = ("araştır" in ag_low) or any(k in tk_low for k in ("araştır", "web", "referans", "moodboard", "rakip"))
            is_blender_task = linked_has_blender or ("blender" in ag_low) or ("birleştir" in tk_low) or ("fbx" in tk_low)
            if is_blender_task:
                try:
                    st_b = studio_tools.tool_app_control("status", "blender")
                    if not st_b.get("running"):
                        studio_tools.tool_app_control("open", "blender")
                        time.sleep(2.0)
                except Exception:
                    pass
                res, _, _, _, _, _, _ = call_planner_agent_loop(
                    [
                        {
                            "role": "system",
                            "content": sys_prompt
                            + "\nGerektiğinde `app_control('status'/'open', 'blender')`, `list_files` ve `blender_execute` araçlarını kullanarak Blender 5.3+ içinde modeli gerçekten oluştur/birleştir, `D:\\AI Models\\` altına `.blend` ve `.fbx` export et. Kod bloğu veya kurulum rehberi yazma, sadece sonucu raporla.",
                        },
                        {"role": "user", "content": user_prompt},
                    ],
                    temperature=0.25,
                    max_tokens=900,
                    preferred_model=chosen_agent_model,
                    max_rounds=6,
                )
            elif linked_ids:
                res, _, _, _, _, _, _ = call_planner_agent_loop(
                    [{"role": "system", "content": sys_prompt + "\nBağlı yerel araçların durumunu kontrol edip görevi yerine getirmek için uygun araçları kullan."}, {"role": "user", "content": user_prompt}],
                    temperature=0.3,
                    max_tokens=800,
                    preferred_model=chosen_agent_model,
                    max_rounds=6,
                )
            elif is_research_task:
                res, _, _, _, _, _, _ = call_planner_agent_loop(
                    [{"role": "system", "content": sys_prompt + "\nGerekirse `web_search`, `web_fetch`, `browser_inspect` ve `list_files` araçlarını kullan."}, {"role": "user", "content": user_prompt}],
                    temperature=0.3,
                    max_tokens=700,
                    preferred_model=chosen_agent_model,
                    max_rounds=6,
                )
            elif chosen_agent_model == "freellmapi/auto":
                res = call_freellm(
                    [{"role": "system", "content": sys_prompt}, {"role": "user", "content": user_prompt}],
                    temperature=0.3,
                    max_tokens=500,
                )
            else:
                res, _ = call_planner_llm(
                    [{"role": "system", "content": sys_prompt}, {"role": "user", "content": user_prompt}],
                    temperature=0.3,
                    max_tokens=500,
                    preferred_model=chosen_agent_model,
                )
            if isinstance(res, str) and len(res) > 900:
                res = re.sub(r"```[\s\S]*?```", "[kod çıktısı kısaltıldı]", res).strip()
                if len(res) > 900:
                    res = res[:897].rstrip() + "..."

            rep_images = []
            if cfg_run.get("auto3dRender", True) and ("3d" in ag_low or "blender" in ag_low or "konsept" in ag_low or any(k in tk_low for k in ("3d", "model", "render", "silah", "kılıç", "mesh", "asset"))):
                proj_name = plan.get("project") or "Genel"
                base_desc = f"{t.get('title', '')} — {t.get('detail', '')[:200]}"
                is_blender_merge = ("blender" in ag_low) or ("birleştir" in tk_low) or ("merge" in tk_low)
                if is_blender_merge:
                    part_specs = [
                        (f"{t.get('title', 'Model')} • Birleşik Final 3D", f"ASSEMBLED COMPLETE 3D STUDIO RENDER (both parts cleanly aligned and joined into one final game-ready weapon/asset, dark studio background, rim light): {base_desc}"),
                    ]
                else:
                    part_specs = [
                        (f"{t.get('title', 'Model')} • Parça 1 (Kabza / Ana Gövde)", f"ISOLATED PART 1 ONLY (handle, grip, guard, lower receiver/core chassis ONLY, clean separated silhouette, full 4/4 view, zero overlap): {base_desc}"),
                        (f"{t.get('title', 'Model')} • Parça 2 (Namlu / Uç Modül)", f"ISOLATED PART 2 ONLY (blade, barrel, upper module/tip ONLY, clean separated silhouette, full 4/4 view, zero overlap): {base_desc}"),
                    ]
                for p_title, p_prompt in part_specs:
                    try:
                        img_res = studio_tools.tool_generate_image(
                            p_prompt,
                            title=p_title,
                            mode="3d_render",
                            project=proj_name,
                        )
                        if img_res.get("ok"):
                            rep_images.append({"title": img_res.get("title"), "url": img_res.get("url"), "mode": "3d_render"})
                    except Exception:
                        pass

            with state_lock:
                t["result"] = res
                t["status"] = "done"
                source_tab = plan.get("sourceTabId") or "tab-1"
                tab_hist = load_chat(source_tab)
                rep_msg = {
                    "role": "agent_report",
                    "agent": t.get("agent") or "Stüdyo Ajanı",
                    "taskTitle": t.get("title") or "",
                    "phaseName": ph.get("name") or "",
                    "content": res,
                    "ts": now_str(),
                }
                if rep_images:
                    rep_msg["images"] = rep_images
                tab_hist.append(rep_msg)
                save_chat(tab_hist, source_tab)
                t["updatedAt"] = now_str()
                save_plan(plan)
        except Exception as exc:
            with state_lock:
                t["result"] = f"Hata: {exc}"
                t["status"] = "error"
                source_tab = plan.get("sourceTabId") or "tab-1"
                tab_hist = load_chat(source_tab)
                tab_hist.append({
                    "role": "agent_report",
                    "agent": t.get("agent") or "Stüdyo Ajanı",
                    "taskTitle": t.get("title") or "",
                    "phaseName": ph.get("name") or "",
                    "content": f"Görev sırasında hata oluştu: {exc}",
                    "ts": now_str(),
                })
                save_chat(tab_hist, source_tab)
                t["updatedAt"] = now_str()
                save_plan(plan)
        finally:
            if managed_app:
                try:
                    studio_tools.tool_app_control("close", managed_app)
                except Exception:
                    pass
        cd = max(0.0, float(studio_tools.load_settings().get("agentCooldownSec", 2.0)))
        if cd > 0:
            time.sleep(cd)
        return "done"

    for ph in plan.get("phases", []):
        pending = [t for t in ph.get("tasks", []) if t.get("status") != "done"]
        if not pending:
            continue
        if max_workers == 1 or len(pending) == 1:
            for t in pending:
                if _run_phase_task(ph, t) == "stopped":
                    return {"ok": True, "stopped": True}
        else:
            with concurrent.futures.ThreadPoolExecutor(max_workers=min(max_workers, len(pending))) as pool:
                futs = [pool.submit(_run_phase_task, ph, t) for t in pending]
                for f in concurrent.futures.as_completed(futs):
                    if f.result() == "stopped":
                        return {"ok": True, "stopped": True}

    plan["status"] = "completed"
    save_plan(plan)
    source_tab = plan.get("sourceTabId") or "tab-1"
    tab_hist = load_chat(source_tab)
    tab_hist.append({
        "role": "assistant",
        "content": f"✓ **{plan.get('title', 'İş Akışı')}** kapsamındaki tüm ajan görevleri tamamlandı ve raporlar yukarıya teslim edildi. İnceleyip değişiklik istersen buradan yazabilirsin.",
        "ts": now_str(),
    })
    save_chat(tab_hist, source_tab)
    return {"ok": True, "plan": plan}


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else "agents"
    if cmd == "agents":
        print(json.dumps(build_state(), ensure_ascii=False))
    elif cmd == "plan":
        raw = sys.stdin.read() if len(sys.argv) < 3 else open(sys.argv[2], "r", encoding="utf-8-sig").read()
        payload = json.loads(raw) if raw.strip() else {}
        print(json.dumps(cmd_plan(payload), ensure_ascii=False))
    elif cmd == "run":
        print(json.dumps(cmd_run(), ensure_ascii=False))
    else:
        print(json.dumps({"ok": False, "error": f"Bilinmeyen komut: {cmd}"}, ensure_ascii=False))


if __name__ == "__main__":
    main()
