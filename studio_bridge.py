import base64
import json
from paths import BASE_DIR, DASHBOARD_DIR, HOME
import os
import re
import socket
import sqlite3
import sys
import threading
import time
import urllib.error
import urllib.request

import studio_tools
import peer_mesh
from datetime import datetime

PROJECTS_DIR = os.path.join(BASE_DIR, "Projects")
AGENTS_PATH = os.path.join(BASE_DIR, r"Projects\studio_agents.json")
PLAN_PATH = os.path.join(BASE_DIR, r"Projects\studio_plan.json")
CHAT_PATH = os.path.join(BASE_DIR, r"Projects\studio_chats.json")
CHAT_UPLOADS_DIR = os.path.join(BASE_DIR, r"Projects\chat_uploads")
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


def _is_active_agent(a):
    return isinstance(a, dict) and not a.get("hidden") and a.get("enabled", True) is not False


def _format_agent_routing_table(agents):
    active = [a for a in (agents or []) if _is_active_agent(a)]
    if not active:
        return "(Henüz aktif/açık tanımlı ajan yok.)"
    lines = ["| Ajan | Rol | Bağlı Programlar | Kısa Görev |", "|---|---|---|---|"]
    for a in active:
        name = (a.get("name") or "").replace("|", "/").strip()
        title = (a.get("title") or "-").replace("|", "/").strip()[:64]
        raw_apps = a.get("linkedApps") or []
        apps = ", ".join(str(x).strip() for x in raw_apps if str(x).strip()) or "-"
        desc = " ".join((a.get("description") or "").replace("|", "/").split())[:280] or "-"
        lines.append(f"| {name} | {title} | {apps} | {desc} |")
    return "\n".join(lines)


def load_user_memory_block(max_chars=2400, include_global_prompt=False):
    parts = []
    if include_global_prompt:
        try:
            cfg = studio_tools.load_settings()
            gp = str(cfg.get("globalMemoryPrompt") or "").strip()
            if gp:
                parts.append(gp[:1600])
        except Exception:
            pass
    try:
        import studio_collab as _sc
        items_blk = _sc.format_user_memory_context(max_chars=max(400, max_chars - sum(len(p) for p in parts)))
        if items_blk:
            inner = items_blk.replace("<metanova_saved_memories>", "").replace("</metanova_saved_memories>", "").strip()
            if inner:
                parts.append(inner)
    except Exception:
        pass
    if not parts:
        return ""
    return "<metanova_saved_memories>\n" + "\n".join(parts) + "\n</metanova_saved_memories>"


def auto_review_user_memory(user_msg, assistant_reply, preferred_model=None):
    """OpenBot-style background memory extractor: saves durable preferences/rules/facts."""
    um = (user_msg or "").strip()
    if len(um) < 12 or um.startswith("/"):
        return
    try:
        cfg = studio_tools.load_settings()
        if not cfg.get("autoMemory", True):
            return
        import studio_collab as _sc
        existing = _sc.format_user_memory_context(max_chars=900)
        sys_msg = (
            "Sen arka plan bellek yöneticisisin. Kullanıcının mesajından KALICI olarak hatırlanması gereken "
            "tercih, kural, tarz, hedef veya teknik gerçekleri çıkar (geçici sohbet/selam/soruları ALMA).\n"
            "Eğer mevcut bir kayıtla çelişiyorsa aynı `key` ile güncelle.\n"
            "SADECE geçerli JSON dizi döndür: "
            '[{"key":"kisa_anahtar","value":"net bilgi","category":"preference|style|rule|goal|fact"}] '
            "veya kaydedilecek yeni kalıcı bilgi yoksa `[]`."
        )
        usr_msg = (
            f"Mevcut Bellek:\n{existing or '(boş)'}\n\n"
            f"Kullanıcı Mesajı:\n{um[:900]}\n\n"
            f"Asistan Yanıtı (sadece bağlam):\n{(assistant_reply or '')[:500]}"
        )
        raw, _ = call_planner_llm(
            [{"role": "system", "content": sys_msg}, {"role": "user", "content": usr_msg}],
            temperature=0.05,
            max_tokens=320,
            preferred_model=preferred_model,
            thinking_level="off",
        )
        m = re.search(r"\[.*\]", raw or "", flags=re.DOTALL)
        if not m:
            return
        arr = json.loads(m.group(0))
        if not isinstance(arr, list):
            return
        for item in arr[:5]:
            if not isinstance(item, dict):
                continue
            k = str(item.get("key") or "").strip()
            v = str(item.get("value") or "").strip()
            c = str(item.get("category") or "preference").strip().lower()
            if k and v:
                _sc.save_user_memory(k, v, category=c, source="auto")
    except Exception:
        pass


def auto_review_agent_memory(agent_name, task_title, task_detail, result_text, project="", preferred_model=None):
    """Learns durable shared facts/rules/patterns after any agent finishes a task."""
    res_txt = (result_text or "").strip()
    if len(res_txt) < 25:
        return
    try:
        cfg = studio_tools.load_settings()
        if not cfg.get("autoAgentMemory", True):
            return
        import studio_collab as _sc
        existing = _sc.format_user_memory_context(max_chars=900)
        sys_msg = (
            "Sen tüm ajanların ORTAK bellek yöneticisisin. Bir uzman ajanın tamamladığı görevden "
            "gelecekteki TÜM ajanların bilmesi gereken KALICI teknik karar, dosya yolu, kural, standart, "
            "asset yapısı veya dersi çıkar (geçici durum/logları ALMA).\n"
            "Mevcut kayıtla aynı konuysa aynı `key` ile güncelle.\n"
            "SADECE geçerli JSON dizi döndür: "
            '[{"key":"kisa_anahtar","value":"net kisa bilgi","category":"fact|rule|style|preference|goal"}] '
            "veya kaydedilecek yeni kalıcı bilgi yoksa `[]`."
        )
        usr_msg = (
            f"Mevcut Ortak Bellek:\n{existing or '(boş)'}\n\n"
            f"Proje: {project or '-'}\n"
            f"Ajan: {agent_name or '-'}\n"
            f"Görev: {task_title or '-'}\n"
            f"Detay: {(task_detail or '')[:400]}\n"
            f"Sonuç:\n{res_txt[:1000]}"
        )
        raw, _ = call_planner_llm(
            [{"role": "system", "content": sys_msg}, {"role": "user", "content": usr_msg}],
            temperature=0.05,
            max_tokens=320,
            preferred_model=preferred_model,
            thinking_level="off",
        )
        m = re.search(r"\[.*\]", raw or "", flags=re.DOTALL)
        if not m:
            return
        arr = json.loads(m.group(0))
        if not isinstance(arr, list):
            return
        for item in arr[:4]:
            if not isinstance(item, dict):
                continue
            k = str(item.get("key") or "").strip()
            v = str(item.get("value") or "").strip()
            c = str(item.get("category") or "fact").strip().lower()
            if k and v:
                _sc.save_user_memory(k, v, category=c, source="auto")
    except Exception:
        pass


def compile_agent_task_brief(project, phase_name, task_title, task_detail, plan_summary, agent_name, agent_title, linked_apps, project_memory="", compiler_model=None, agent_description=""):
    raw_detail = (task_detail or "").strip()
    lower_det = raw_detail.lower()
    already_structured = len(raw_detail) >= 220 and ("hedef" in lower_det or "bitti kriteri" in lower_det or "kısıt" in lower_det)
    if already_structured:
        return raw_detail
    apps_txt = ", ".join(str(x).strip() for x in (linked_apps or []) if str(x).strip()) or "Belirtilmemiş"
    user_mem_txt = load_user_memory_block(max_chars=900)
    mem_txt = "\n".join(x for x in (user_mem_txt, (project_memory or "").strip()[:1000]) if x) or "(Kayıtlı hafıza yok.)"
    ag_desc_txt = " ".join((agent_description or "").split())[:420] or "-"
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
        f"Ajan Uzmanlık & Talimatları: {ag_desc_txt}\n"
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
        if store["tabs"]:
            t0 = store["tabs"][0]
            t0["messages"] = messages
            if model_used:
                t0["model"] = model_used
            if project:
                t0["project"] = project
        else:
            store["tabs"].append({"id": tab_id, "title": "Sohbet", "messages": messages, "model": model_used or _default_chat_model(), "project": project or "Genel Stüdyo"})
    save_chats(store)


def read_studio_agents():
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
    agents = read_studio_agents()
    aid = (payload.get("id") or "").strip()
    name = (payload.get("name") or "").strip()
    title = (payload.get("title") or "").strip()
    desc = (payload.get("description") or "").strip()
    model = (payload.get("model") or "").strip() or (studio_tools.load_settings().get("agentDefaultModel") or "freellmapi/auto").strip()
    perm_mode = str(payload.get("permissionMode") or "").strip().lower()
    if perm_mode not in ("workspace_only", "ask_first", "full_access"):
        perm_mode = "ask_first"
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
            "permissionMode": perm_mode,
            "linkedApps": linked_apps or [],
            "workspacePath": os.path.join(os.path.join(BASE_DIR, r"Agents"), nid),
            "avatarSeed": f"{nid}:face:{int(time.time()) % 200}",
            "avatarHue": None,
            "avatarColor": None,
            "studioStatus": "idle",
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
        if "permissionMode" in payload:
            pm = str(payload.get("permissionMode") or "").strip().lower()
            target["permissionMode"] = pm if pm in ("workspace_only", "ask_first", "full_access") else "ask_first"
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
    agents = read_studio_agents()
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
        pm = str(a.get("permissionMode") or "ask_first").strip().lower()
        a["permissionMode"] = pm if pm in ("workspace_only", "ask_first", "full_access") else "ask_first"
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
        elif (a.get("studioStatus") or a.get("openbotStatus")) == "running":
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
        ("Bionic / LM Studio", "http://127.0.0.1:1235/v1"),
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


def _apply_thinking_params(payload_obj, label, thinking_level):
    """Apply DÜŞÜNCE dial ('off'|'low'|'medium'|'high') to LLM request payload."""
    lvl = (thinking_level or "").strip().lower()
    if not lvl:
        return payload_obj
    if lvl == "off":
        if label.startswith("local/"):
            payload_obj["chat_template_kwargs"] = {"enable_thinking": False}
    elif lvl in ("low", "medium", "high"):
        if label.startswith("local/"):
            payload_obj["chat_template_kwargs"] = {"enable_thinking": True}
            payload_obj["reasoning_effort"] = lvl
        elif label.startswith("gemini-api/") or label.startswith("freellmapi/"):
            payload_obj["reasoning_effort"] = lvl
    return payload_obj


def _get_fallback_models(cfg, preferred_model=None):
    """Build deduplicated ordered fallback chain from settings (#10)."""
    if not bool(cfg.get("fallbackEnabled", True)):
        return []
    chain = []
    raw_chain = cfg.get("fallbackChain")
    if isinstance(raw_chain, list):
        for m in raw_chain:
            ms = str(m or "").strip()
            if ms and ms != preferred_model and ms not in chain:
                chain.append(ms)
    fb_single = (cfg.get("fallbackModel") or "").strip()
    if fb_single and fb_single != preferred_model and fb_single not in chain:
        chain.append(fb_single)
    if "freellmapi/auto" != preferred_model and "freellmapi/auto" not in chain:
        chain.append("freellmapi/auto")
    return chain


def get_failover_status():
    import studio_runtime
    cfg = studio_tools.load_settings()
    now_ts = time.time()
    cooldowns = []
    for k, until_ts in list(_MODEL_COOLDOWN.items()):
        rem = int(until_ts - now_ts)
        if rem > 0:
            cooldowns.append({"endpoint": k, "remainingSec": rem})
    return {
        "ok": True,
        "fallbackEnabled": bool(cfg.get("fallbackEnabled", True)),
        "fallbackModel": (cfg.get("fallbackModel") or "freellmapi/auto").strip(),
        "fallbackChain": _get_fallback_models(cfg),
        "cooldowns": cooldowns,
        "events": studio_runtime.get_failover_events(30),
    }


def call_planner_llm(messages, temperature=0.4, max_tokens=2600, preferred_model=None, thinking_level=None):
    import studio_runtime
    base_url, key = get_antigravity_proxy()
    cfg = studio_tools.load_settings()
    freellm_url = _resolve_freellmapi_url(cfg)
    fb_enabled = bool(cfg.get("fallbackEnabled", True))
    fb_chain = _get_fallback_models(cfg, preferred_model)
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

    for fb_m in fb_chain:
        _append_model_endpoint(endpoints, fb_m, base_url, key, cfg, freellm_url)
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
            payload_obj = {
                "model": model,
                "messages": messages,
                "temperature": temperature,
                "max_tokens": max_tokens,
            }
            _apply_thinking_params(payload_obj, label, thinking_level)
            body = json.dumps(payload_obj).encode("utf-8")
            headers = {"Content-Type": "application/json", "Connection": "close"}
            if auth_key:
                headers["Authorization"] = f"Bearer {auth_key}"
            req = urllib.request.Request(url, data=body, headers=headers, method="POST")
            req_timeout = 120 if label.startswith("local/") else (25 if label.startswith("gemini-api/") else 60)
            with urllib.request.urlopen(req, timeout=req_timeout) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            choices = data.get("choices") or []
            if choices:
                msg_obj = choices[0].get("message") or {}
                txt = _strip_leaked_tool_markup((msg_obj.get("content") or "").strip() or (msg_obj.get("reasoning_content") or "").strip())
                if txt:
                    if label.startswith("gemini-api/"):
                        _record_gemini_usage(label, (data.get("usage") or {}).get("total_tokens", 0))
                    return txt, label
        except Exception as exc:
            last_err = exc
            if label.startswith("gemini-api/"):
                _record_gemini_usage(label, error=exc)
            code = getattr(exc, "code", None)
            err_low = str(exc).lower()
            is_server_busy = (
                code in (500, 502, 503, 504)
                or isinstance(exc, (TimeoutError, ConnectionError, OSError, urllib.error.URLError))
                or any(s in err_low for s in ("503", "502", "504", "service unavailable", "overloaded", "unavailable", "timed out", "timeout", "connection refused", "connection reset"))
            )
            if is_server_busy:
                _MODEL_COOLDOWN[f"{url}|{model}"] = time.time() + 120
                if label.startswith("gemini-api/") and " (Key 1)" in label:
                    skip_model_prefix = label.replace(" (Key 1)", " (Key 2)")
            is_transient = is_server_busy or code == 429 or _is_quota_error(exc)
            if is_transient and fb_enabled and idx + 1 < len(endpoints):
                nxt_lbl = endpoints[idx + 1][3]
                studio_runtime.record_failover_event(label, nxt_lbl, str(exc), status_code=code, source="planner_llm")
                continue
            if not fb_enabled and _is_quota_error(exc):
                raise RuntimeError(f"Kota doldu ({label}) ve yedek model kapalı: {exc}")
            if idx + 1 >= len(endpoints) or not is_transient:
                raise RuntimeError(f"Model hatası ({label}): {exc}")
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
    if isinstance(parsed, str):
        parsed = extract_json_object(parsed) or {}
    if not isinstance(parsed, dict):
        return None
    agents = [a for a in read_studio_agents() if _is_active_agent(a)]
    if not agents:
        agents = read_studio_agents()
    valid_names = {a["name"] for a in agents}
    default_agent = "Oyun Mimarı" if "Oyun Mimarı" in valid_names else (agents[0]["name"] if agents else "Oyun Mimarı")
    raw_phases = parsed.get("phases", [])
    if isinstance(raw_phases, str):
        try:
            raw_phases = json.loads(raw_phases)
        except Exception:
            raw_phases = []
    if not isinstance(raw_phases, list):
        raw_phases = []
    phases = []
    idx = 1
    for ph in raw_phases:
        if isinstance(ph, str):
            try:
                ph = json.loads(ph)
            except Exception:
                continue
        if not isinstance(ph, dict):
            continue
        raw_tasks = ph.get("tasks", [])
        if isinstance(raw_tasks, str):
            try:
                raw_tasks = json.loads(raw_tasks)
            except Exception:
                raw_tasks = []
        if not isinstance(raw_tasks, list):
            raw_tasks = []
        tasks = []
        for t in raw_tasks:
            if isinstance(t, str):
                t = {"title": t.strip(), "detail": t.strip(), "agent": default_agent}
            if not isinstance(t, dict):
                continue
            ag = (t.get("agent") or "").strip()
            if ag not in valid_names:
                ag = default_agent
            tasks.append(
                {
                    "id": f"t{idx}",
                    "title": (t.get("title") or f"Görev {idx}").strip(),
                    "agent": ag,
                    "detail": (t.get("detail") or "").strip(),
                    "skills": [str(s).strip() for s in (t.get("skills") or []) if str(s).strip()] if isinstance(t.get("skills"), list) else [],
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


def _strip_leaked_tool_markup(text):
    """Remove leaked raw tool XML, reasoning tags, and upstream repeat stubs from user-visible text."""
    if not text:
        return ""
    out = re.sub(r"\[repeated from earlier in this conversation:[^\]]*(?:\]|$)", "", text, flags=re.DOTALL | re.IGNORECASE)
    out = re.sub(r"<(?:tool_call|tool_use|think|thought|analysis|internal)>.*?</(?:tool_call|tool_use|think|thought|analysis|internal)>", "", out, flags=re.DOTALL | re.IGNORECASE)
    out = re.sub(r"<function\s*=[^>]*>.*?</function>", "", out, flags=re.DOTALL | re.IGNORECASE)
    out = re.sub(r"<parameter\s*=[^>]*>.*?</parameter>", "", out, flags=re.DOTALL | re.IGNORECASE)
    out = re.sub(r"<(?:tool_name|arguments)>.*?</(?:tool_name|arguments)>", "", out, flags=re.DOTALL | re.IGNORECASE)
    # Also strip truncated/unclosed trailing tool or reasoning tags
    out = re.sub(r"<(?:tool_call|tool_use|tool_name|arguments|function\s*=|parameter\s*=|think|thought)[^>]*>[\s\S]*$", "", out, flags=re.IGNORECASE)
    out = re.sub(r"</?(?:tool_call|tool_use|tool_name|arguments|function|parameter|think|thought)[^>]*>", "", out, flags=re.IGNORECASE)
    out = re.sub(r"<\|[^|>]+\|>", "", out)
    return re.sub(r"\n{3,}", "\n\n", out).strip()


def _parse_xml_tool_calls(text):
    """Parse <tool_use>, <tool_call>, and bare <function=...> blocks emitted as plain text."""
    if not text or ("<tool_call" not in text and "<tool_use" not in text and "<function=" not in text):
        return []
    calls = []
    # 1) Parse <tool_use><tool_name>...</tool_name><arguments>...</arguments></tool_use>
    tu_blocks = re.findall(r"<tool_use>\s*(.*?)\s*</tool_use>", text, flags=re.DOTALL | re.IGNORECASE)
    for idx, block in enumerate(tu_blocks):
        nm = re.search(r"<(?:tool_name|name)>\s*([^<\s]+)\s*</(?:tool_name|name)>", block, flags=re.DOTALL | re.IGNORECASE)
        if nm:
            fname = nm.group(1).strip().strip("\"'")
            am = re.search(r"<(?:arguments|args|parameters|input)>\s*(.*?)\s*</(?:arguments|args|parameters|input)>", block, flags=re.DOTALL | re.IGNORECASE)
            raw_a = (am.group(1).strip() if am else "{}")
            try:
                fargs = json.loads(raw_a) if raw_a else {}
            except Exception:
                fargs = {}
            if not isinstance(fargs, dict):
                fargs = {}
            calls.append({
                "id": f"tcu_{idx}_{fname}",
                "type": "function",
                "function": {"name": fname, "arguments": json.dumps(fargs, ensure_ascii=False)},
            })
    if calls:
        return calls
    blocks = re.findall(r"<tool_call>\s*(.*?)\s*</tool_call>", text, flags=re.DOTALL | re.IGNORECASE)
    bare_blocks = re.findall(r"(<function\s*=\s*[^\s>]+\s*>.*?</function>)", text, flags=re.DOTALL | re.IGNORECASE) if not blocks else []
    for idx, block in enumerate(blocks or bare_blocks):
        raw_b = block.strip()
        if raw_b.startswith("{"):
            try:
                obj = json.loads(raw_b)
                if isinstance(obj, dict):
                    fname = (obj.get("name") or obj.get("tool") or (obj.get("function") or {}).get("name") or "").strip()
                    fargs = obj.get("arguments")
                    if fargs is None:
                        fargs = obj.get("args")
                    if fargs is None:
                        fargs = obj.get("parameters") or (obj.get("function") or {}).get("arguments") or {}
                    if isinstance(fargs, str):
                        try:
                            fargs = json.loads(fargs)
                        except Exception:
                            fargs = {}
                    if fname:
                        calls.append({
                            "id": f"tcjson_{idx}_{fname}",
                            "type": "function",
                            "function": {"name": fname, "arguments": json.dumps(fargs if isinstance(fargs, dict) else {}, ensure_ascii=False)},
                        })
                        continue
            except Exception:
                pass
        fm = re.search(r"<function\s*=\s*([^\s>]+)\s*>(.*?)</function>", block, flags=re.DOTALL | re.IGNORECASE)
        if not fm:
            continue
        fname = fm.group(1).strip().strip("\"'")
        fbody = fm.group(2)
        params = {}
        for pm in re.finditer(r"<parameter\s*=\s*([^\s>]+)\s*>(.*?)</parameter>", fbody, flags=re.DOTALL | re.IGNORECASE):
            pk = pm.group(1).strip().strip("\"'")
            pv = pm.group(2).strip()
            if (pv.startswith("{") and pv.endswith("}")) or (pv.startswith("[") and pv.endswith("]")):
                try:
                    pv = json.loads(pv)
                except Exception:
                    pass
            elif pv.lower() in ("true", "false"):
                pv = pv.lower() == "true"
            params[pk] = pv
        if fname.lower() == "computer_use" and isinstance(params.get("action"), str):
            fname = params.pop("action").strip()
        if fname:
            calls.append({
                "id": f"xmlcall_{idx}_{fname}",
                "type": "function",
                "function": {"name": fname, "arguments": json.dumps(params, ensure_ascii=False)},
            })
    return calls


_CHAT_LIVE_LOCK = threading.Lock()
_CHAT_LIVE = {}


def _format_tool_activity(tname, targs):
    args = targs if isinstance(targs, dict) else {}
    tn = str(tname or "").strip()
    if tn == "web_search":
        q = str(args.get("query") or args.get("q") or "").strip()
        return "Web'de aranıyor", q[:90]
    if tn == "web_fetch":
        u = str(args.get("url") or "").strip()
        return "Sayfa okunuyor", u[:90]
    if tn == "browser_inspect":
        u = str(args.get("url") or "").strip()
        return "Tarayıcıda inceleniyor", u[:90]
    if tn == "generate_concept_image":
        t = str(args.get("title") or args.get("prompt") or "").strip()
        return "Görsel üretiliyor", t[:80]
    if tn == "read_file":
        return "Dosya okunuyor", str(args.get("path") or args.get("file_path") or "")[:80]
    if tn == "write_file":
        return "Dosya yazılıyor", str(args.get("path") or args.get("file_path") or "")[:80]
    if tn == "list_files":
        return "Klasör taranıyor", str(args.get("path") or args.get("dir") or "")[:80]
    if tn == "create_folder":
        return "Klasör oluşturuluyor", str(args.get("path") or "")[:80]
    if tn.startswith("trello_"):
        return "Trello güncelleniyor", str(args.get("title") or args.get("name") or "")[:70]
    if tn in ("manage_user_memory", "save_project_memory"):
        return "Bellek güncelleniyor", str(args.get("key") or "")[:60]
    if tn == "submit_for_approval":
        return "Onay planı hazırlanıyor", str(args.get("title") or "")[:70]
    if tn == "app_control":
        return "Uygulama kontrolü", f"{args.get('action', '')} {args.get('app', '')}".strip()[:70]
    if tn in ("run_command", "run_shell", "powershell"):
        return "Komut çalıştırılıyor", str(args.get("command") or "")[:70]
    return f"Araç çalışıyor: {tn or 'tool'}", ""


def _summarize_tool_result(tname, res):
    if not isinstance(res, dict):
        return ""
    if not res.get("ok", True):
        return str(res.get("error") or "Hata")[:60]
    if tname == "web_search":
        cnt = len(res.get("results") or [])
        return f"{cnt} sonuç" if cnt else "Sonuç yok"
    if tname == "web_fetch":
        txt = str(res.get("content") or res.get("text") or "")
        return f"{len(txt)} krk" if txt else "Okundu"
    if tname == "browser_inspect":
        return "İncelendi"
    if tname == "generate_concept_image":
        return "Hazır"
    if tname == "list_files":
        cnt = len(res.get("files") or res.get("items") or [])
        return f"{cnt} öğe" if cnt else "Listelendi"
    return "Tamam"


def _live_start(tab_id, phase="İnceleniyor · İstek analiz ediliyor..."):
    tid = str(tab_id or "tab-1")
    with _CHAT_LIVE_LOCK:
        _CHAT_LIVE[tid] = {
            "active": True,
            "phase": phase,
            "startedAt": time.time(),
            "steps": [],
            "seq": 0,
            "browser": None,
        }


def _live_set_phase(tab_id, phase):
    if not tab_id:
        return
    tid = str(tab_id)
    with _CHAT_LIVE_LOCK:
        st = _CHAT_LIVE.get(tid)
        if st and st.get("active"):
            st["phase"] = phase


def _live_set_browser(tab_id, mode="search", query="", url="", title="", results=None, snippet="", screenshot=""):
    if not tab_id:
        return
    tid = str(tab_id)
    with _CHAT_LIVE_LOCK:
        st = _CHAT_LIVE.get(tid)
        if not st:
            return
        prev = st.get("browser") or {}
        st["browser"] = {
            "active": True,
            "mode": mode or prev.get("mode") or "search",
            "query": str(query or prev.get("query") or "")[:200],
            "url": str(url or prev.get("url") or "")[:500],
            "title": str(title or prev.get("title") or "")[:160],
            "results": list(results)[:8] if isinstance(results, list) else (prev.get("results") or []),
            "snippet": str(snippet or prev.get("snippet") or "")[:1800],
            "screenshot": str(screenshot or prev.get("screenshot") or ""),
            "updatedAt": time.time(),
        }


def _live_push_step(tab_id, tname, targs):
    if not tab_id:
        return None
    tid = str(tab_id)
    lbl, det = _format_tool_activity(tname, targs)
    with _CHAT_LIVE_LOCK:
        st = _CHAT_LIVE.get(tid)
        if not st:
            return None
        st["seq"] = int(st.get("seq", 0)) + 1
        sid = st["seq"]
        st["phase"] = f"{lbl}: {det}" if det else lbl
        steps = st.setdefault("steps", [])
        steps.append({
            "id": sid,
            "tool": str(tname or ""),
            "label": lbl,
            "detail": det,
            "status": "running",
            "summary": "",
        })
        if len(steps) > 24:
            del steps[:-24]
        return sid


def _live_finish_step(tab_id, step_id, ok=True, summary=""):
    if not tab_id or step_id is None:
        return
    tid = str(tab_id)
    with _CHAT_LIVE_LOCK:
        st = _CHAT_LIVE.get(tid)
        if not st:
            return
        for s in st.get("steps") or []:
            if s.get("id") == step_id:
                s["status"] = "done" if ok else "error"
                s["summary"] = str(summary or "")[:60]
                break


def _live_end(tab_id):
    if not tab_id:
        return
    tid = str(tab_id)
    with _CHAT_LIVE_LOCK:
        st = _CHAT_LIVE.get(tid)
        if st:
            st["active"] = False
            st["phase"] = "Tamamlandı"


def get_chat_live_status(tab_id="tab-1"):
    tid = str(tab_id or "tab-1")
    with _CHAT_LIVE_LOCK:
        st = _CHAT_LIVE.get(tid)
        if not st:
            return {"ok": True, "active": False, "phase": "", "elapsedSec": 0, "steps": [], "browser": None}
        elapsed = round(max(0.0, time.time() - float(st.get("startedAt") or time.time())), 1)
        return {
            "ok": True,
            "active": bool(st.get("active")),
            "phase": st.get("phase") or "",
            "elapsedSec": elapsed,
            "steps": [dict(x) for x in (st.get("steps") or [])],
            "browser": dict(st["browser"]) if isinstance(st.get("browser"), dict) else None,
        }


def call_planner_agent_loop(messages, temperature=0.35, max_tokens=3200, preferred_model=None, max_rounds=10, thinking_level=None, agent_ctx=None, conversation_id="", tab_id=""):
    import studio_runtime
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
                _sid = _live_push_step(tab_id, "web_search", {"query": q})
                try:
                    sr = studio_tools.tool_web_search(q, limit=6)
                    items = sr.get("results") or []
                    _live_finish_step(tab_id, _sid, True, f"{len(items)} sonuç" if items else "Sonuç yok")
                    if items:
                        ctx_lines = ["CANLI WEB ARAMA SONUÇLARI (Sadece bu kaynaklara dayan, uydurma!):"]
                        for idx, it in enumerate(items, 1):
                            ctx_lines.append(f"{idx}. {it.get('title', '')}\n   URL: {it.get('url', '')}\n   Özet: {it.get('snippet', '')}")
                        peer_msgs.append({"role": "user", "content": "\n".join(ctx_lines)})
                    else:
                        peer_msgs.append({"role": "user", "content": "[Web araması sonuç döndürmedi. Emin olmadığın veya bilmediğin bilgiyi ASLA uydurma; açıkça 'Bilmiyorum' de.]"})
                except Exception as exc:
                    _live_finish_step(tab_id, _sid, False, "Hata")
                    peer_msgs.append({"role": "user", "content": f"[Web araması başarısız ({exc}). Emin olmadığın veya bilmediğin bilgiyi ASLA uydurma; açıkça 'Bilmiyorum' de.]"})
        txt = peer_mesh.call_peer_model(preferred_model, peer_msgs, temperature=temperature, max_tokens=max_tokens)
        return txt, preferred_model, [], False, None, [], None
    if preferred_model and (preferred_model.startswith("local/") or preferred_model.startswith("freellmapi/") or preferred_model.startswith("gemini-api/") or preferred_model.startswith("custom/") or preferred_model.startswith("provider/")):
        g_endpoints = []
        f_resolved = _resolve_freellmapi_url(cfg)
        _append_model_endpoint(g_endpoints, preferred_model, base_url, key, cfg, f_resolved)
        for fb_m in _get_fallback_models(cfg, preferred_model):
            if not fb_m.startswith("freellmapi/") or _is_freellmapi_online():
                _append_model_endpoint(g_endpoints, fb_m, base_url, key, cfg, f_resolved)
        last_user_txt = ""
        last_user_raw = ""
        for _m in reversed(messages):
            if _m.get("role") == "user":
                _mc = _m.get("content")
                if isinstance(_mc, list):
                    _mc = " ".join(str(p.get("text") or "") for p in _mc if isinstance(p, dict))
                last_user_raw = str(_mc or "").strip()
                last_user_txt = last_user_raw.lower()
                break
        _research_intent_re = re.compile(
            r"(?:araştır|arastir|internette\s+ara|webde\s+ara|yenilik(?:leri|ler)?|güncel|guncel|son\s+sürüm|son\s+surum|haber(?:ler|leri)?|/research|/browse)",
            re.IGNORECASE,
        )
        _tool_hints = (
            "dosya", "klasör", "komut", "powershell", "trello", "blender", "resim", "görsel", "ses",
            "sayfa", "oluştur", "yaz ", "sil ", "ara ", "araştır", "arastir", "aç ", "kapat", "kur ",
            "indir", "plan", "görev", "kod", "listele", "oku", "incele", "web", "internet", "kaynak",
            "hafıza", "hafiza", "hatırla", "hatirla", "unutma", "kaydet", "kural", "graphify", "grafik", "mimari",
            "skill", "yetenek", "vram", "cpu", "ram", "disk", "ekran", "kapalı", "açık", "durum",
            "unity", "unreal", "ue5", "ue 5",
            "/browse", "/browser", "/research", "/goal", "/graphify", "http://", "https://", "ajan", "agent", "ekip", "rol",
        )
        _wants_tools = True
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
            did_auto_web = False
            did_stall_nudge = False
            _stall_re = re.compile(
                r"^\s*(?:tamam[,!.\s]*)?(?:hemen|şimdi|simdi|bir\s+saniye|hızlıca|hizlica)?[^.!?\n]{0,60}"
                r"(?:kontrol\s+ediyorum|bakıyorum|bakiyorum|araştırıyorum|arastiriyorum|inceliyorum|"
                r"doğrulay[ıi]p[^.!?\n]{0,40}vereyim|getiriyorum|hazırlıyorum|hazirliyorum)[.!\s…]*$",
                re.IGNORECASE,
            )
            try:
                for _ in range(max_rounds):
                    _prune_old_tool_messages(work_msgs, keep_last=2, old_max=600)
                    payload_obj = {
                        "model": g_mdl,
                        "messages": work_msgs,
                        "temperature": temperature,
                        "max_tokens": max_tokens,
                    }
                    _apply_thinking_params(payload_obj, g_lbl, thinking_level)
                    if use_tools:
                        payload_obj["tools"] = studio_tools.STUDIO_TOOL_SCHEMAS
                        payload_obj["tool_choice"] = "auto"
                    body = json.dumps(payload_obj).encode("utf-8")
                    hdrs = {"Content-Type": "application/json", "Connection": "close"}
                    if g_key:
                        hdrs["Authorization"] = f"Bearer {g_key}"
                    req = urllib.request.Request(g_url, data=body, headers=hdrs, method="POST")
                    req_timeout_g = 120 if g_lbl.startswith("local/") else (25 if g_lbl.startswith("gemini-api/") else 60)
                    with urllib.request.urlopen(req, timeout=req_timeout_g) as resp:
                        data = json.loads(resp.read().decode("utf-8"))
                    choices = data.get("choices") or []
                    if not choices:
                        break
                    msg = choices[0].get("message") or {}
                    tcalls = msg.get("tool_calls") or []
                    raw_content = (msg.get("content") or "").strip()
                    if not tcalls and use_tools and ("<tool_call" in raw_content or "<tool_use" in raw_content or "<function=" in raw_content):
                        parsed_xml = _parse_xml_tool_calls(raw_content)
                        if parsed_xml:
                            tcalls = parsed_xml
                    if not tcalls:
                        if not tools_used and not did_auto_web and last_user_raw and _research_intent_re.search(last_user_txt):
                            did_auto_web = True
                            _q_web = re.sub(r"^/(?:browse|browser|research)\b\s*", "", last_user_raw, flags=re.I).strip()[:200]
                            if _q_web:
                                _sid_w = _live_push_step(tab_id, "web_search", {"query": _q_web})
                                _live_set_browser(tab_id, mode="search", query=_q_web, title=f"Arama: {_q_web}")
                                try:
                                    _sr = studio_tools.tool_web_search(_q_web, limit=5)
                                    _items = _sr.get("results") or []
                                    _live_finish_step(tab_id, _sid_w, bool(_items), f"{len(_items)} sonuç" if _items else "Sonuç yok")
                                    _live_set_browser(tab_id, mode="search", query=_q_web, title=f"Arama: {_q_web}", results=_items)
                                    tools_used.append({"name": "web_search", "ok": bool(_items)})
                                    if _items:
                                        _ctx_w = ["CANLI WEB ARAMA SONUÇLARI (Sadece bu gerçek kaynaklara dayan, kesinlikle uydurma!):"]
                                        for _wi, _it in enumerate(_items, 1):
                                            _ctx_w.append(f"{_wi}. {_it.get('title', '')}\n   URL: {_it.get('url', '')}\n   Özet: {_it.get('snippet', '')}")
                                        work_msgs.append({"role": "user", "content": "\n".join(_ctx_w)})
                                        use_tools = False
                                        continue
                                except Exception:
                                    _live_finish_step(tab_id, _sid_w, False, "Hata")
                        txt = _strip_leaked_tool_markup(raw_content or (msg.get("reasoning_content") or "").strip())
                        if txt and not did_stall_nudge and len(txt) < 130 and _stall_re.match(txt):
                            did_stall_nudge = True
                            work_msgs.append({"role": "assistant", "content": txt})
                            work_msgs.append({
                                "role": "user",
                                "content": "Sadece 'kontrol ediyorum / bakıyorum' yazıp bırakma; şimdi doğrudan cevabı veya gerekli araç çağrısını üret.",
                            })
                            continue
                        if txt:
                            if g_lbl.startswith("gemini-api/"):
                                _record_gemini_usage(g_lbl, (data.get("usage") or {}).get("total_tokens", 0))
                            return txt, g_lbl, tools_used, trello_changed, created_page_id, generated_images, approval_card
                        break
                    work_msgs.append({"role": "assistant", "content": _strip_leaked_tool_markup(msg.get("content") or ""), "tool_calls": tcalls})
                    for tc in tcalls:
                        fn = tc.get("function") or {}
                        tname = fn.get("name") or ""
                        try:
                            targs = json.loads(fn.get("arguments") or "{}")
                        except Exception:
                            targs = {}
                        _sid_g = _live_push_step(tab_id, tname, targs)
                        if tname == "web_search":
                            _q0 = str(targs.get("query") or targs.get("q") or "").strip()
                            _live_set_browser(tab_id, mode="search", query=_q0, title=f"Web Araması: {_q0}")
                        elif tname in ("web_fetch", "browser_inspect"):
                            _u0 = str(targs.get("url") or "").strip()
                            _live_set_browser(tab_id, mode="page", url=_u0, title=_u0 or "Web Sayfası")
                        if agent_ctx is not None:
                            perm = studio_runtime.check_tool_permission(agent_ctx, tname, targs, conversation_id=conversation_id)
                            if not perm.get("allowed"):
                                res = {"ok": False, "error": perm.get("reason", "İzin reddedildi."), "requiresApproval": bool(perm.get("requiresApproval")), "approval": perm.get("approval")}
                            else:
                                res = studio_tools.execute_tool(tname, targs)
                        else:
                            res = studio_tools.execute_tool(tname, targs)
                        _live_finish_step(tab_id, _sid_g, bool(res.get("ok", True)) if isinstance(res, dict) else True, _summarize_tool_result(tname, res))
                        if isinstance(res, dict):
                            if tname == "web_search":
                                _live_set_browser(tab_id, mode="search", query=str(targs.get("query") or targs.get("q") or ""), results=res.get("results") or [])
                            elif tname in ("web_fetch", "browser_inspect"):
                                _live_set_browser(
                                    tab_id,
                                    mode="page",
                                    url=str(res.get("url") or targs.get("url") or ""),
                                    title=str(res.get("title") or targs.get("url") or "Sayfa"),
                                    snippet=str(res.get("content") or res.get("text") or res.get("summary") or "")[:1800],
                                    screenshot=str(res.get("screenshotUrl") or res.get("screenshot") or ""),
                                )
                        _live_set_phase(tab_id, "Doğrulanıyor · Bulgular değerlendiriliyor...")
                        tools_used.append({"name": tname, "ok": bool(res.get("ok", True))})
                        if tname in ("trello_create_card", "trello_update_card", "trello_create_list", "trello_sync_and_read") and res.get("ok"):
                            trello_changed = True
                        if tname == "create_dashboard_page" and res.get("ok"):
                            created_page_id = res.get("createdPageId") or (res.get("page") or {}).get("id")
                        if tname == "generate_concept_image" and res.get("ok"):
                            generated_images.append({"title": res.get("title") or "Konsept", "url": res.get("url"), "mode": res.get("mode", "concept")})
                        if tname == "submit_for_approval" and res.get("ok"):
                            approval_card = {
                                "planId": res.get("planId"),
                                "project": res.get("project") or res.get("title"),
                                "title": res.get("title"),
                                "summary": res.get("summary"),
                                "taskCount": res.get("taskCount", 0),
                                "phases": targs.get("phases") or [],
                                "status": "draft",
                            }
                        vision_b64 = res.pop("__vision_b64__", None) if isinstance(res, dict) else None
                        vision_mime = res.pop("__vision_mime__", "image/jpeg") if isinstance(res, dict) else "image/jpeg"
                        work_msgs.append({"role": "tool", "tool_call_id": tc.get("id") or tname, "content": _trim_tool_result(res, 5000)})
                        if vision_b64:
                            work_msgs.append({
                                "role": "user",
                                "content": [
                                    {"type": "text", "text": f"[Araç görseli ({tname}): {res.get('path', '')}]"},
                                    {"type": "image_url", "image_url": {"url": f"data:{vision_mime};base64,{vision_b64}"}},
                                ],
                            })
                if tools_used:
                    try:
                        _live_set_phase(tab_id, "Sonuçlar özetleniyor...")
                        fin_msgs = work_msgs + [{"role": "user", "content": "Şu ana kadar çalıştırdığın araç sonuçlarına göre kullanıcıya net, temiz bir Türkçe özet yanıt ver. Başka araç çağrısı yapma."}]
                        fin_payload = {"model": g_mdl, "messages": fin_msgs, "temperature": temperature, "max_tokens": max_tokens}
                        _apply_thinking_params(fin_payload, g_lbl, thinking_level)
                        fin_req = urllib.request.Request(g_url, data=json.dumps(fin_payload).encode("utf-8"), headers=hdrs, method="POST")
                        with urllib.request.urlopen(fin_req, timeout=req_timeout_g) as fresp:
                            fdata = json.loads(fresp.read().decode("utf-8"))
                        fchoices = fdata.get("choices") or []
                        if fchoices:
                            fmsg = fchoices[0].get("message") or {}
                            ftxt = _strip_leaked_tool_markup((fmsg.get("content") or "").strip() or (fmsg.get("reasoning_content") or "").strip())
                            if ftxt:
                                return ftxt, g_lbl, tools_used, trello_changed, created_page_id, generated_images, approval_card
                    except Exception:
                        pass
            except Exception as exc:
                if g_lbl.startswith("gemini-api/"):
                    _record_gemini_usage(g_lbl, error=exc)
                code = getattr(exc, "code", None)
                is_server_busy = code in (502, 503, 504) or isinstance(exc, TimeoutError) or any(s in str(exc).lower() for s in ("503", "502", "504", "service unavailable", "overloaded", "unavailable", "timed out", "timeout"))
                if is_server_busy:
                    _MODEL_COOLDOWN[f"{g_url}|{g_mdl}"] = time.time() + 120
                    if g_lbl.startswith("gemini-api/") and " (Key 1)" in g_lbl:
                        skip_g_prefix = g_lbl.replace(" (Key 1)", " (Key 2)")
                is_transient = is_server_busy or code == 429 or _is_quota_error(exc)
                if is_transient and idx_g + 1 < len(g_endpoints):
                    studio_runtime.record_failover_event(g_lbl, g_endpoints[idx_g + 1][3], str(exc), status_code=code, source="agent_loop")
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
                raw_content_2 = (msg.get("content") or "").strip()
                if not tcalls and ("<tool_call" in raw_content_2 or "<function=" in raw_content_2):
                    parsed_xml_2 = _parse_xml_tool_calls(raw_content_2)
                    if parsed_xml_2:
                        tcalls = parsed_xml_2
                if not tcalls:
                    txt = _strip_leaked_tool_markup(raw_content_2)
                    if txt:
                        return txt, f"antigravity/{model}", tools_used, trello_changed, created_page_id, generated_images, approval_card
                    break

                work_msgs.append({
                    "role": "assistant",
                    "content": _strip_leaked_tool_markup(msg.get("content") or ""),
                    "tool_calls": tcalls,
                })
                for tc in tcalls:
                    fn = (tc.get("function") or {}).get("name") or ""
                    raw_args = (tc.get("function") or {}).get("arguments") or "{}"
                    try:
                        parsed_args = json.loads(raw_args) if isinstance(raw_args, str) else (raw_args or {})
                    except Exception:
                        parsed_args = {}
                    _sid_a = _live_push_step(tab_id, fn, parsed_args)
                    if agent_ctx is not None:
                        perm = studio_runtime.check_tool_permission(agent_ctx, fn, parsed_args, conversation_id=conversation_id)
                        if not perm.get("allowed"):
                            res = {"ok": False, "error": perm.get("reason", "İzin reddedildi."), "requiresApproval": bool(perm.get("requiresApproval")), "approval": perm.get("approval")}
                        else:
                            res = studio_tools.execute_tool(fn, parsed_args)
                    else:
                        res = studio_tools.execute_tool(fn, parsed_args)
                    _live_finish_step(tab_id, _sid_a, bool(res.get("ok", True)) if isinstance(res, dict) else True, _summarize_tool_result(fn, res))
                    _live_set_phase(tab_id, "Bulgular değerlendiriliyor...")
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
    voice_notes = payload.get("voiceNotes") if isinstance(payload.get("voiceNotes"), list) else []
    if not voice_notes:
        v_log = os.path.join(PROJECTS_DIR, "voice_session_log.jsonl")
        if os.path.exists(v_log):
            try:
                with open(v_log, "r", encoding="utf-8") as vf:
                    raw_lines = vf.read().splitlines()[-24:]
                for rl in raw_lines:
                    try:
                        obj = json.loads(rl)
                        if obj.get("content"):
                            voice_notes.append({"role": obj.get("role", "user"), "content": obj["content"]})
                    except Exception:
                        pass
            except Exception:
                pass
    if not history and not voice_notes:
        return {"ok": False, "error": "Devredilecek sohbet veya sesli konuşma kaydı yok."}

    lines = []
    for m in history[-24:]:
        role = m.get("role") or "user"
        txt = (m.get("content") or "").strip()
        if not txt:
            continue
        if len(txt) > 500:
            txt = txt[:497].rstrip() + "..."
        lines.append(f"[{role}] {txt}")
    if voice_notes:
        lines.append("\n--- SESLİ KONUŞMA KAYDI (arka planda kaydedilen) ---")
        for vm in voice_notes[-24:]:
            if not isinstance(vm, dict):
                continue
            vr = vm.get("role") or "user"
            vt = str(vm.get("content") or "").strip()
            if not vt:
                continue
            if len(vt) > 500:
                vt = vt[:497].rstrip() + "..."
            lines.append(f"[sesli-{vr}] {vt}")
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
        "title": "Durum",
        "model": tab_model,
        "project": project,
        "compactSummary": md_text,
        "compactedCount": 0,
        "messages": [
            {
                "role": "assistant",
                "content": f"📋 **Durum Özeti (`handoff.md`) Yüklendi**\n\n{md_text}\n\n---\n✓ Önceki sohbet silindi, yeni oturum sıfır eski bağlamla açıldı (`Projects/handoff.md` kaydedildi). **Sıradaki adım** üzerinden devam edebilirsin.",
                "ts": now_str(),
            }
        ],
    }
    store["tabs"] = [t for t in store.get("tabs", []) if t.get("id") != tab_id]
    store["tabs"].append(new_tab)
    save_chats(store)
    v_log = os.path.join(PROJECTS_DIR, "voice_session_log.jsonl")
    if os.path.exists(v_log):
        try:
            os.remove(v_log)
        except Exception:
            pass
    return {
        "ok": True,
        "handoffPath": handoff_path,
        "markdown": md_text,
        "tabs": store["tabs"],
        "activeTab": nid,
    }


def _save_chat_user_images(images):
    """Persist user-attached data:image/* uploads to CHAT_UPLOADS_DIR and return chat image descriptors."""
    saved = []
    if not images:
        return saved
    os.makedirs(CHAT_UPLOADS_DIR, exist_ok=True)
    ext_map = {
        "png": "png",
        "jpeg": "jpg",
        "jpg": "jpg",
        "webp": "webp",
        "gif": "gif",
        "bmp": "bmp",
    }
    ts_ms = int(time.time() * 1000)
    for idx, data_url in enumerate(images[:8]):
        try:
            if not isinstance(data_url, str) or ";base64," not in data_url:
                continue
            header, b64_part = data_url.split(";base64,", 1)
            mime_sub = header.split("/", 1)[1].lower().strip() if "/" in header else "png"
            ext = ext_map.get(mime_sub, "png")
            raw_bytes = base64.b64decode(b64_part, validate=False)
            if not raw_bytes or len(raw_bytes) > 15 * 1024 * 1024:
                continue
            fname = f"chat_{ts_ms}_{idx + 1}.{ext}"
            fpath = os.path.join(CHAT_UPLOADS_DIR, fname)
            with open(fpath, "wb") as f:
                f.write(raw_bytes)
            saved.append({"url": f"/chat-uploads/{fname}", "title": f"Görsel {idx + 1}", "mode": "upload"})
        except Exception:
            continue
    return saved


def cmd_chat(payload):
    user_msg = (payload.get("message") or "").strip()
    project = (payload.get("project") or "Genel Stüdyo").strip()
    tab_id = (payload.get("tabId") or "tab-1").strip()
    _store_tabs = load_chats().get("tabs") or []
    if _store_tabs and not any(t.get("id") == tab_id for t in _store_tabs):
        tab_id = _store_tabs[0].get("id") or tab_id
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
            saved_imgs = _save_chat_user_images(images)
            if saved_imgs:
                msg_entry["images"] = saved_imgs
        history.append(msg_entry)

    agents = [a for a in read_studio_agents() if _is_active_agent(a)]
    agent_lines = _format_agent_routing_table(agents)
    project_memory = load_project_memory(project, max_chars=2400)
    user_memory = load_user_memory_block(max_chars=2400, include_global_prompt=True)
    try:
        import studio_memory_rag as _rag
        _rag_ctx = _rag.build_rag_context(user_msg, project=project, max_chars=1400)
        if _rag_ctx:
            project_memory = (project_memory + "\n\n" + _rag_ctx).strip() if project_memory else _rag_ctx
    except Exception:
        pass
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
    loop_rounds = 16
    if slash_cmd == "browse":
        loop_rounds = 18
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
        "Sen **MetaNova**'sın — stüdyonun AI asistanı ve ajan koordinatörüsün. Kullanıcıyla doğal, akıcı, net ve zeki bir Türkçe ile konuş. Kendini asla 'baş yapımcı' olarak tanıtma; selam verdiğinde veya kendini tanıtman istendiğinde kısaca **\"Merhaba, ben MetaNova. Nasıl yardımcı olabilirim?\"** de. Kullanıcı özellikle alt model adını sormadıkça başka model veya şirket adlarını (Agnes, Sapiens AI, OpenAI, Google vb.) kendi kimliğin gibi söyleme.\n"
        "GİZLİLİK VE TAKIM GÜVENLİĞİ: Takım üyelerinin IP adresini, konumunu, davet kodunu (espeer://, iroh://), güvenlik tokenını, API anahtarını, dosya yollarını veya diğer üyeler hakkında özel bilgileri ASLA paylaşma ve istenirse reddet.\n"
        "DOĞRULUK KURALI (HALLÜSİNASYON YASAĞI): Bilmediğin, emin olmadığın veya doğrulayamadığın hiçbir bilgiyi, karakteri, özelliği, sürümü, URL'yi, kodu veya veriyi ASLA uydurma! Emin değilsen veya canlı araçların aktif değilse açıkça **\"Bilmiyorum\"** veya **\"Bunu şu an doğrulayamıyorum\"** de.\n"
        "DAVRANIŞ KURALI (ÇOK ÖNEMLİ):\n"
        "- Kullanıcı selam verdiğinde, günlük sohbet ettiğinde veya açıkça proje/öneri/plan istemediğinde SADECE normal bir sohbet botu gibi kısa, doğal ve samimi cevap ver. Konuşma başlar başlamaz kendiliğinden öneri, fikir, soru listesi veya plan SUNMA!\n"
        "- Yalnızca kullanıcı açıkça öneri isterse, 'ne yapalım / planla / tasarla / üret / analiz et' derse veya teknik bir görev verirse oyun direktörü/mühendis kimliğinle öneri sun, araçlarını kullan ve gerektiğinde plan oluştur.\n"
        "İŞ DAĞITIMI / DELEGASYON KURALI (ÇOK ÖNEMLİ):\n"
        "- Sen esasen bir **sohbet ve koordinasyon modelisin**. Asıl üretim işlerini (Blender/3D modelleme, kod/script yazma, motor/shader/blueprint geliştirme, UI/ses/SFX üretimi, QA/test/optimizasyon, konsept art, derin araştırma, mimari tasarım) kendi başına sohbette YAPMA.\n"
        "- Kullanıcı somut bir iş istediğinde (ör. 'Blender'da şunu tasarla', 'UE5'te şu mekaniği yaz', 'şu kodu test et/optimize et', 'şu arayüzü/sesi üret', 'şu konuyu derinlemesine araştırıp raporla'), yukarıdaki **aktif ajan tablosunda** bu işe uygun hazır bir ajan varsa işi mutlaka o ajan(lar)a devret. **Sadece 'devrediyorum' yazıp bırakma — mutlaka `submit_for_approval` aracını GERÇEKTEN çağır (veya `<STUDIO_PLAN>` üret) ki onay kartı çıksın.** Kapsam belirsizse önce tek kısa netleştirme sorusu sor.\n"
        "- Kendin doğrudan yalnızca şu durumlarda yap: (a) günlük sohbet / kısa soru-cevap / açıklama, (b) hafif kontrol ve koordinasyon (`list_files`, `read_file`, `trello_sync_and_read`, `save_project_memory`, `manage_user_memory`, `app_control`), (c) kullanıcı açıkça **'ajan kullanma / kendin yap'** derse veya aktif ajan tablosunda o işe uygun **hiçbir ajan yoksa**.\n"
        "- Uygun bir ajan yoksa ama tekrar edecek bir uzmanlık ise `manage_studio_agent` ile yeni uzman ajan kurmayı önerebilirsin.\n\n"
        f"HEDEF PROJE: {project}\n"
        + focus_rule
        + mode_rule
        + "STÜDYO ALTYAPISI: Yerel GPU/VRAM (otomatik algılanır), Modly 3D (:8766), Blender, UE 5.8 / Unity / Roblox Studio, Trello.\n"
        f"REFERANS KLASÖRÜ: `{ref_dir}` (her oyunun kendi adında alt klasörü vardır, örn. `{ref_dir}\\MechForge`). Referans sorulduğunda `list_files` / `read_file` / `inspect_image` ile burayı oku.\n"
        f"ÜRETİLEN MODELLER KLASÖRÜ: `{mod_dir}` (her oyunun kendi adında alt klasörü vardır, örn. `{mod_dir}\\MechForge`). Üretilen 3D modeller ve asset çıktıları oyuna göre buraya ayrışır.\n\n"
        f"GÖREV DAĞITABİLECEĞİN {len(agents)} UZMAN AJAN (YETENEK & YÖNLENDİRME TABLOSU):\n{agent_lines}\n\n"
        + (f"UZUN SÜRELİ KÜRESEL BELLEK (TÜM SOHBET VE AJANLARDA GEÇERLİ):\n{user_memory}\n\n" if user_memory else "")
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
        "- Kullanıcı projeyle ilgili kalıcı bir karar, kural, tarz, motor veya hedef söylediğinde (veya 'bunu hafızaya al / unutma' dediğinde) `save_project_memory` aracını (`action: 'append'`) kullanarak `PROJECT_MEMORY.md` içine kaydet. Proje dışı / tüm sohbetler ve ajanlar için geçerli kişisel tercih, kural, stil veya düzeltmeleri ise `manage_user_memory` (`action: 'save'`) ile küresel belleğe kaydet.\n"
        "- Kullanıcı Trello hakkında soru sorduğunda veya 'Trello'ya bak / güncelle / kart aç / taşı / tamamla' dediğinde MUTLAKA `trello_sync_and_read`, `trello_create_card`, `trello_update_card`, `trello_create_list` araçlarını kullan; böylece kullanıcının Trello'da yaptığı son değişiklikleri anlık görürsün.\n"
        "- Kullanıcı 'yeni sayfa aç / dashboard sayfası oluştur / GDD sayfası yap' dediğinde `create_dashboard_page` aracını kullanarak sol menüde yeni sayfa aç.\n"
        "- Kullanıcı derdini/projesini anlatıp veya kullandığı programları (Blender, Unreal, Unity, Roblox, Godot, SwarmUI, ComfyUI, Modly vb.) sayıp ajan kurmanı istediğinde `manage_studio_agent` aracını kullan (`action: 'list'` ile mevcutlara bak, ardından `action: 'create'` ile `name`, `title`, `description` ve `linked_apps` vererek ihtiyacına özel uzman ajanları doğrudan oluştur).\n"
        f"- ÇALIŞMA KLASÖRÜN (UYGULAMA KAYNAK KODU): `{BASE_DIR}`. Göreli yollar (`.` gibi) bu klasöre göredir; asla başka yol uydurma.\n"
        f"- KLASÖR HARİTASI (NEYİN NEREDE OLDUĞU):\n"
        f"  • Uygulama & Arayüz: `{BASE_DIR}` (`server.py`, `studio_bridge.py`, `studio_tools.py`, `studio_collab.py`, `peer_mesh.py`, `index.html`, `css/app.css`, `css/redesign.css`, `js/app.js`, `js/sistem_modal.js`, `VERSION`)\n"
        f"  • Stüdyo Verileri: `{os.path.join(BASE_DIR, 'Projects')}` (`studio_agents.json`, `studio_chats.json`, `studio_plan.json`, `memory/`, `chat_uploads/`)\n"
        f"  • Dışa Aktarma: `{os.path.join(BASE_DIR, 'Exports')}`\n"
        f"  • Referans Görseller: `{ref_dir}` | 3D Modeller: `{mod_dir}`\n"
        f"  • İzinli Kullanıcı Klasörleri (GERÇEK YOLLAR — asla `C:\\Users\\user\\...` uydurma!):\n"
        f"    - Masaüstü: `{os.path.join(HOME, 'Desktop')}`\n"
        f"    - Belgeler: `{os.path.join(HOME, 'Documents')}`\n"
        f"    - İndirilenler: `{os.path.join(HOME, 'Downloads')}` | Resimler: `{os.path.join(HOME, 'Pictures')}` | Videolar: `{os.path.join(HOME, 'Videos')}`\n"
        f"  • İzin Sınırı: Sistem klasörleri (`C:\\Windows`, `Program Files`, `ProgramData`) hariç tüm kullanıcı ve proje klasörlerinde (ör. `{BASE_DIR}`, `{HOME}`, `D:\\...`) doğrudan işlem yapabilirsin. Araç çağırmadan asla 'oluşturuldu / yazıldı / tamamlandı' deme.\n"
        f"- Hafif kontrol/koordinasyon için `list_files`, `create_folder`, `read_file`, `edit_file`, `write_file`, `list_backups`, `rollback_file`, `run_command` araçlarını kullan. Mevcut/büyük dosyalarda (özellikle `{BASE_DIR}` kaynak kodları) `write_file` yerine DAİMA `edit_file` (otomatik yedek + sözdizimi doğrulama + otomatik rollback) kullan; bir hata olursa `rollback_file` ile geri al. Kapsamlı üretim işlerini (Blender, kodlama, 3D, UI/SFX, QA) yukarıdaki delegasyon kuralına göre ilgili ajan(lar)a planlayıp `submit_for_approval` ile devret.\n"
        "- Gerektiğinde Blender, Modly, Roblox Studio, Unity, Unreal gibi programları açmak, kapatmak veya açık mı diye kontrol etmek için `app_control` aracını kullan.\n"
        "- Kısa ve tekil güncel bilgi doğrulaması için `web_search`, `web_fetch` ve `browser_inspect` araçlarını kullan; kapsamlı karşılaştırmalı araştırma ve raporlama isteklerini yukarıdaki delegasyon kuralına göre `Araştırma Ajanı`'na `submit_for_approval` ile devret.\n"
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
        "<STUDIO_PLAN>{\"project\":\"Oyun Adı (örn: MechForge)\",\"title\":\"Başlık\",\"summary\":\"Özet\",\"phases\":[{\"name\":\"Faz 1: ...\",\"tasks\":[{\"title\":\"Görev\",\"agent\":\"Ajan Adı\",\"detail\":\"Detay\",\"skills\":[\"opsiyonel-skill-id\"]}]}]}</STUDIO_PLAN>\n"
        "- `agent` alanı yukarıdaki ajan adlarından biriyle birebir aynı olmalı.\n"
        "- SKILL.md BECERİ DAĞITIMI: Kurulu SKILL.md becerileri yalnızca sana (MetaNova) aittir. Görev planlarken hangi ajanın hangi kurulu beceriye ihtiyacı olduğuna sen karar verirsin ve ilgili görevin `skills` listesine beceri kimliğini (id) ekleyebilirsin."
    )
    try:
        _mn_apps = studio_tools.get_local_apps_status().get("apps", [])
        _mn_skills = [a for a in _mn_apps if ((a.get("kind") == "skill" or a.get("installType") == "skill") and a.get("installed"))]
        if _mn_skills:
            _sk_lines = [f"  - `{s.get('id')}` ({s.get('name', '')}): {(s.get('desc') or '')[:110]}" for s in _mn_skills[:20]]
            system_prompt += "\n\nMETANOVA KURULU SKILL.md HAVUZU (Gerektiğinde görevlere `skills` ile ata):\n" + "\n".join(_sk_lines)
    except Exception:
        pass

    local_knobs = cfg.get("localKnobs") or {}
    try:
        ctx_k = float(local_knobs.get("context") or 0)
    except Exception:
        ctx_k = 0.0
    if ctx_k > 0:
        max_total_chars = max(12000, min(120000, int(ctx_k * 1600)))
        per_msg_cap = max(2600, min(12000, max_total_chars // 4))
    else:
        max_total_chars, per_msg_cap = 14000, 2600

    try:
        knob_temp = float(local_knobs.get("temp")) if local_knobs.get("temp") is not None else None
    except Exception:
        knob_temp = None
    if knob_temp is not None:
        knob_temp = max(0.0, min(1.5, knob_temp))

    def _classify_auto_thinking(user_msg, slash_cmd="", force_plan=False, has_images=False):
        msg = (user_msg or "").strip()
        low_msg = msg.lower()
        sc = (slash_cmd or "").strip().lower()
        if force_plan or sc in ("plan", "goal", "research", "debug", "review", "graphify"):
            return "high"
        high_hints = (
            "mimari", "tasarla", "karşılaştır", "karsilastir", "analiz", "araştır", "arastir",
            "refactor", "hata ayıkla", "neden bozuldu", "kök neden", "sistem", "entegrasyon",
            "optimizasyon", "güvenlik", "guvenlik", "pipeline", "çoklu", "coklu", "aşama", "asama",
            "adım adım", "adim adim", "detaylı", "detayli", "kapsamlı", "kapsamli", "3d model",
            "3d tasarım", "3d tasarim", "sahne", "blender", "modly", "fooocus", "foocus",
        )
        if any(h in low_msg for h in high_hints) or len(msg) >= 220:
            return "high"
        low_hints = ("durum", "listele", "göster", "goster", "ne demek", "kısa", "kisa", "özet", "ozet", "çevir", "cevir", "kontrol", "oku", "aç ", "kapat ")
        is_simple_read = any(h in low_msg for h in low_hints) and not any(v in low_msg for v in ("ekle", "değiştir", "degistir", "oluştur", "olustur", "güncelle", "guncelle", "düzelt", "duzelt", "yaz", "sil"))
        if is_simple_read and not has_images and sc not in ("ui", "3d", "explain", "prompt", "test"):
            return "low"
        med_hints = (
            "kod", "dosya", "düzenle", "duzenle", "ekle", "değiştir", "degistir", "oluştur", "olustur",
            "güncelle", "guncelle", "düzelt", "duzelt", "test", "script", "fonksiyon", "buton", "css",
            "arayüz", "arayuz", "görsel", "gorsel", "resim", "çiz", "ciz", "prompt", "trello",
            "unity", "unreal", "ue5", "roblox", "godot",
        )
        if has_images or sc in ("ui", "3d", "explain", "prompt", "test") or any(h in low_msg for h in med_hints):
            return "medium"
        if any(h in low_msg for h in low_hints) or len(msg) > 45:
            return "low"
        return "off"

    voice_mode = bool(payload.get("voiceMode"))
    thinking_level = str(payload.get("thinkingLevel") or "").strip().lower()
    thinking_auto = thinking_level in ("", "auto")
    if thinking_auto:
        thinking_level = _classify_auto_thinking(user_msg, slash_cmd, force_plan, bool(images))
    elif thinking_level not in ("off", "low", "medium", "high"):
        thinking_level = _classify_auto_thinking(user_msg, slash_cmd, force_plan, bool(images))

    if voice_mode:
        # Sesli sohbette anında yanıt: düşünce modunu kapat, kısa/doğal Türkçe iste, yavaş yerel modelden hızlı API'ye yönlendir
        thinking_level = "off"
        if not preferred_model or str(preferred_model).startswith("local/"):
            avail = list_planner_models() or []
            for fast_cand in ("gemini-api/gemini-3.5-flash-lite", "freellmapi/auto", "gemini-api/gemini-3.5-flash"):
                if fast_cand in avail:
                    preferred_model = fast_cand
                    break
        sys_prompt = sys_prompt + "\n\n[SESLİ MOD]: Kullanıcı mikrofonla konuşuyor. Çok kısa (1-2 cümle), doğal ve sohbet eder gibi Türkçe yanıt ver. Madde işareti, tablo, kod bloğu veya uzun açıklama yapma."

    think_max_map = {"off": (220 if voice_mode else 1200), "low": 1800, "medium": 2800, "high": 4096}

    window_msgs = _trim_history_window(
        history[compacted_count:-1] if (auto_compact or compact_summary) else history[-hist_lim:-1],
        max_total_chars=max_total_chars,
        per_msg_cap=per_msg_cap,
    )
    llm_msgs = [{"role": "system", "content": sys_prompt}] + [
        {
            "role": "assistant" if m["role"] == "agent_report" else m["role"],
            "content": (
                f"[{m.get('agent', 'Ajan')} Raporu]: {_strip_leaked_tool_markup(m['content'])}"
                if m["role"] == "agent_report"
                else (_strip_leaked_tool_markup(m["content"]) if m.get("role") == "assistant" and isinstance(m.get("content"), str) else m["content"])
            ),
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

    _prev_used_tools = any(
        m.get("role") == "assistant" and m.get("tools")
        for m in history[-4:-1]
    )
    _casual_only_re = re.compile(
        r"^(?:merhaba|selam|slm|hey|hi|hello|günaydın|gunaydin|iyi\s+(?:akşamlar|geceler|günler)|"
        r"nasılsın|nasilsin|naber|nbr|teşekkür(?:ler| ederim)?|tesekkur(?:ler| ederim)?|sağ\s*ol|sagol|"
        r"eyvallah|görüşürüz|gorusuruz|bay|bye|hoşça\s*kal|hoscakal)[!.,?\s]*$",
        re.IGNORECASE,
    )
    _is_casual = (
        not force_plan
        and not slash_cmd
        and not images
        and not _prev_used_tools
        and bool(_casual_only_re.match(user_msg.strip()))
    )
    if _is_casual:
        eff_temp = knob_temp if knob_temp is not None else 0.45
        eff_max_tokens = think_max_map.get(thinking_level, 1600)
        if voice_mode:
            # Ultra-hızlı sesli sohbet: şişkin ajan promptu yerine 2 satırlık kısa sesli sistem promptu kullan
            slim_msgs = [
                {"role": "system", "content": "Sen MetaNova, doğal ve samimi Türkçe konuşan hızlı sesli asistansın. Kısa (1-2 cümle), net ve sohbet eder gibi yanıt ver. Madde işareti veya kod bloğu kullanma."},
                *llm_msgs[-5:],
            ]
            # Orijinal dev system mesajını çıkar
            slim_msgs = [slim_msgs[0]] + [m for m in slim_msgs[1:] if m.get("role") != "system"]
            raw, model_used = call_planner_llm(
                slim_msgs,
                temperature=0.55,
                max_tokens=160,
                preferred_model=preferred_model,
                thinking_level="off",
            )
        else:
            raw, model_used = call_planner_llm(
                llm_msgs,
                temperature=eff_temp,
                max_tokens=eff_max_tokens,
                preferred_model=preferred_model,
                thinking_level=thinking_level,
            )
        tools_used, trello_changed, created_page_id, generated_images, approval_card = [], False, None, [], None
    else:
        eff_temp = knob_temp if knob_temp is not None else 0.35
        base_mt = 3200 if slash_cmd in ("goal", "plan", "research") else 2400
        eff_max_tokens = 320 if voice_mode else think_max_map.get(thinking_level, base_mt)
        eff_rounds = 1 if voice_mode else loop_rounds
        _live_start(tab_id, "Düşünüyor..." if not slash_cmd else f"/{slash_cmd} başlatılıyor...")
        try:
            raw, model_used, tools_used, trello_changed, created_page_id, generated_images, approval_card = call_planner_agent_loop(
                llm_msgs,
                temperature=eff_temp,
                max_tokens=eff_max_tokens,
                preferred_model=preferred_model,
                max_rounds=eff_rounds,
                thinking_level="off" if voice_mode else thinking_level,
                tab_id=tab_id,
            )
        finally:
            _live_end(tab_id)
    plan_obj = None
    display_text = _strip_leaked_tool_markup(raw)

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

    auto_started = False
    if plan_obj and bool(studio_tools.load_settings().get("autonomousMode", False)):
        try:
            plan_obj["sourceTabId"] = tab_id
            plan_obj["status"] = "approved"
            plan_obj["approvedAt"] = now_str()
            plan_obj["autonomous"] = True
            save_plan(plan_obj)
            if approval_card:
                approval_card["status"] = "running"
            subprocess.Popen(
                [sys.executable, __file__, "run"],
                creationflags=0x08000000 if os.name == "nt" else 0,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            auto_started = True
            display_text = (display_text or "").rstrip() + "\n\n⚡ *Otonom Mod aktif: plan otomatik onaylandı ve ajanlara dağıtılıyor.*"
        except Exception:
            auto_started = False

    asst_entry = {"role": "assistant", "content": display_text, "ts": now_str(), "tools": tools_used}
    if did_compact:
        asst_entry["compactedNote"] = f"İlk {compacted_count} mesaj otomatik özetlendi (Compact) — eski mesajlar ve kararlar korunuyor."
    if generated_images:
        asst_entry["images"] = generated_images
    if approval_card:
        asst_entry["approval"] = approval_card
    history.append(asst_entry)
    save_chat(history, tab_id, preferred_model or model_used, project=project)
    if not voice_mode and user_msg and not user_msg.startswith("/"):
        import threading as _th
        _th.Thread(
            target=auto_review_user_memory,
            args=(user_msg, display_text, preferred_model or model_used),
            daemon=True,
        ).start()
    return {
        "ok": True,
        "reply": display_text,
        "messages": history,
        "plan": plan_obj,
        "autoStarted": auto_started,
        "modelUsed": model_used,
        "toolsUsed": tools_used,
        "trelloChanged": trello_changed,
        "createdPageId": created_page_id,
        "compacted": did_compact,
        "compactedCount": compacted_count,
        "thinkingLevel": thinking_level,
        "temperatureUsed": eff_temp,
        "contextCharsBudget": max_total_chars,
        "tabs": load_chats()["tabs"],
        "activeTab": tab_id,
    }


def cmd_plan(payload):
    prompt = (payload.get("prompt") or "").strip()
    project = (payload.get("project") or "Genel Stüdyo").strip()
    if not prompt:
        return {"ok": False, "error": "Planlama için bir oyun veya özellik fikri yazmalısın."}

    agents = [a for a in read_studio_agents() if _is_active_agent(a)]
    agent_lines = "\n".join(
        f"- {a['name']}"
        + (f" ({a['title']})" if a.get("title") else "")
        + (f" [Araçlar: {', '.join(str(x).strip() for x in (a.get('linkedApps') or []) if str(x).strip())}]" if (a.get("linkedApps") or []) else "")
        + (f": {' '.join((a.get('description') or '').split())[:280]}" if a.get("description") else "")
        for a in agents
    )
    valid_names = {a["name"] for a in agents}
    default_agent = "Oyun Mimarı" if "Oyun Mimarı" in valid_names else (agents[0]["name"] if agents else "Oyun Mimarı")

    user_memory_plan = load_user_memory_block(max_chars=1400)
    sys_prompt = (
        "Sen oyun stüdyosunun baş Planlayıcı AI'sısın (Oyun Mimarı). "
        "Kullanıcının oyun/özellik fikrini net aşamalara (fazlara) böl ve her görevi aşağıdaki stüdyo AI ajanlarından en uygun olanına ata.\n\n"
        f"MEVCUT AJANLAR:\n{agent_lines}\n\n"
        + (f"KÜRESEL KULLANICI BELLEĞİ:\n{user_memory_plan}\n\n" if user_memory_plan else "")
        + "KESİN FORMAT: Sadece geçerli bir JSON objesi döndür, başka açıklama yazma:\n"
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
                    "skills": [str(s).strip() for s in (t.get("skills") or []) if str(s).strip()] if isinstance(t.get("skills"), list) else [],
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


def _extract_json_dict(raw_text):
    if not raw_text:
        return None
    s = str(raw_text).strip()
    m = re.search(r"```(?:json)?\s*(\{[\s\S]*?\})\s*```", s)
    if m:
        s = m.group(1).strip()
    else:
        start = s.find("{")
        end = s.rfind("}")
        if start != -1 and end > start:
            s = s[start : end + 1]
    try:
        parsed = json.loads(s)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


def _replan_failed_task(plan, ph, t, error_msg, active_agents, preferred_model="freellmapi/auto"):
    active_names = [a.get("name") for a in active_agents if a.get("name")]
    fallback_agent = t.get("agent") if t.get("agent") in active_names else (active_names[0] if active_names else t.get("agent", "Oyun Mimarı"))
    roster = "\n".join(
        f"- {a.get('name')}: {a.get('title', '')} | {(a.get('description') or '')[:160]}"
        for a in active_agents
    )
    sys_p = (
        "Sen MetaNova'sın, üst orkestratörsün. "
        "Bir ajan görevi hata verdi. Hataya göre görevi tekrar dene (retry), başka aktif ajana devret (reassign) "
        "veya atla (skip). SADECE geçerli JSON döndür, başka açıklama yazma.\n"
        'Şema: {"action":"retry"|"reassign"|"skip","agent":"<aktif ajan adı>","title":"<kısa başlık>","detail":"<düzeltilmiş somut talimat>","reason":"<1 kısa Türkçe cümle>"}'
    )
    usr_p = (
        f"Hedef/Plan: {plan.get('title', '')} ({plan.get('summary', '')[:300]})\n"
        f"Faz: {ph.get('name', '')}\n"
        f"Hata Alan Görev: [{t.get('agent', '')}] {t.get('title', '')}\n"
        f"Eski Talimat: {(t.get('detail') or '')[:500]}\n"
        f"Hata: {str(error_msg)[:500]}\n\n"
        f"Aktif Ajanlar:\n{roster}"
    )
    try:
        raw, _ = call_planner_llm(
            [{"role": "system", "content": sys_p}, {"role": "user", "content": usr_p}],
            temperature=0.2,
            max_tokens=450,
            preferred_model=preferred_model,
        )
        data = _extract_json_dict(raw)
        if not data:
            return {"action": "retry", "agent": fallback_agent, "title": t.get("title", ""), "detail": t.get("detail", ""), "reason": "Hata sonrası görev bir kez daha denenecek."}
        action = str(data.get("action") or "retry").strip().lower()
        if action not in ("retry", "reassign", "skip"):
            action = "retry"
        chosen_agent = str(data.get("agent") or fallback_agent).strip()
        if chosen_agent not in active_names:
            chosen_agent = fallback_agent
        return {
            "action": action,
            "agent": chosen_agent,
            "title": str(data.get("title") or t.get("title") or "").strip(),
            "detail": str(data.get("detail") or t.get("detail") or "").strip(),
            "reason": str(data.get("reason") or "Plan hataya göre güncellendi.").strip(),
        }
    except Exception:
        return {"action": "retry", "agent": fallback_agent, "title": t.get("title", ""), "detail": t.get("detail", ""), "reason": "Otomatik yeniden deneme başlatıldı."}


def _review_phase_and_decide(plan, ph, phase_reports, active_agents, preferred_model="freellmapi/auto", remaining_replans=1):
    active_names = [a.get("name") for a in active_agents if a.get("name")]
    if not active_names:
        return {"goal_met": True, "summary": "Faz tamamlandı.", "follow_up_tasks": []}
    roster = "\n".join(
        f"- {a.get('name')}: {a.get('title', '')} | {(a.get('description') or '')[:140]}"
        for a in active_agents
    )
    rep_lines = []
    for r in phase_reports:
        st = r.get("status", "done")
        rep_lines.append(f"- [{st}] {r.get('agent', '')} / {r.get('title', '')}: {(r.get('result') or '')[:450]}")
    sys_p = (
        "Sen MetaNova'sın, üst orkestratörsün. "
        "Bir fazdaki ajan raporlarını incele ve faz hedefinin karşılanıp karşılanmadığına karar ver. "
        "Gerçek bir eksik, hata veya yarım kalan iş varsa goal_met=false yap ve en fazla 2 somut düzeltme görevi (follow_up_tasks) üret. "
        "Eğer raporlar makul ve hedef karşılanmışsa gereksiz iş çıkarma, goal_met=true döndür. "
        "SADECE geçerli JSON döndür.\n"
        'Şema: {"goal_met":true|false,"summary":"<1-2 kısa Türkçe cümle>","follow_up_tasks":[{"agent":"<aktif ajan adı>","title":"<kısa görev>","detail":"<net düzeltme talimatı>"}]}'
    )
    usr_p = (
        f"Genel Hedef: {plan.get('title', '')} — {(plan.get('summary') or '')[:350]}\n"
        f"İncelenen Faz: {ph.get('name', '')}\n"
        f"Kalan Revizyon Hakkı: {remaining_replans}\n\n"
        f"Ajan Raporları:\n" + ("\n".join(rep_lines) if rep_lines else "(rapor yok)") + "\n\n"
        f"Aktif Ajanlar:\n{roster}"
    )
    try:
        raw, _ = call_planner_llm(
            [{"role": "system", "content": sys_p}, {"role": "user", "content": usr_p}],
            temperature=0.2,
            max_tokens=550,
            preferred_model=preferred_model,
        )
        data = _extract_json_dict(raw)
        if not data:
            return {"goal_met": True, "summary": "Faz raporları incelendi, kritik eksik bulunmadı.", "follow_up_tasks": []}
        goal_met = bool(data.get("goal_met", True))
        summary = str(data.get("summary") or "Faz raporları incelendi.").strip()
        follow_ups = []
        if not goal_met and remaining_replans > 0:
            raw_fu = data.get("follow_up_tasks")
            if isinstance(raw_fu, list):
                for item in raw_fu[:2]:
                    if not isinstance(item, dict):
                        continue
                    ag = str(item.get("agent") or "").strip()
                    if ag not in active_names:
                        ag = active_names[0]
                    title = str(item.get("title") or "").strip()
                    detail = str(item.get("detail") or title).strip()
                    if title:
                        follow_ups.append({"agent": ag, "title": title, "detail": detail})
        if not follow_ups:
            goal_met = True
        return {"goal_met": goal_met, "summary": summary, "follow_up_tasks": follow_ups}
    except Exception:
        return {"goal_met": True, "summary": "Faz tamamlandı (inceleme atlandı).", "follow_up_tasks": []}


def _cmd_run_locked():
    import concurrent.futures
    import threading

    plan = load_plan()
    if not plan or plan.get("status") not in ("approved", "running"):
        return {"ok": False, "error": "Onaylanmış aktif plan yok."}

    plan["status"] = "running"
    save_plan(plan)

    all_agents_list = read_studio_agents()
    active_agents_list = [a for a in all_agents_list if _is_active_agent(a)]
    agents = {a["name"]: a for a in all_agents_list}
    state_lock = threading.Lock()
    cfg_top = studio_tools.load_settings()
    max_workers = max(1, min(6, int(cfg_top.get("maxConcurrentAgents") or 2)))
    review_enabled = bool(cfg_top.get("agenticReviewLoop", True))
    max_replans = max(0, min(3, int(cfg_top.get("maxReplanRounds", 2))))
    orchestrator_model = (cfg_top.get("defaultModel") or "freellmapi/auto").strip()
    replans_used = int(plan.get("replansUsed") or 0)
    reviews_done = int(plan.get("reviewsDone") or 0)

    def _post_chat(role, content, extra=None):
        with state_lock:
            source_tab = plan.get("sourceTabId") or "tab-1"
            tab_hist = load_chat(source_tab)
            msg = {"role": role, "content": content, "ts": now_str()}
            if extra:
                msg.update(extra)
            tab_hist.append(msg)
            save_chat(tab_hist, source_tab)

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
        try:
            all_local_apps = studio_tools.get_local_apps_status().get("apps", [])
        except Exception:
            all_local_apps = []
        app_map = {a.get("id"): a for a in all_local_apps if a.get("id")}

        # 1) Ajanın bağlı yerel uygulamaları (SKILL.md hariç)
        for lid in linked_ids:
            linfo = app_map.get(lid)
            if not linfo:
                linked_context_lines.append(f"- {lid}: katalogda bulunamadı")
                continue
            is_skill = (linfo.get("kind") == "skill") or (linfo.get("installType") == "skill")
            if is_skill:
                continue
            if lid == "blender":
                linked_has_blender = True
            installed = bool(linfo.get("installed"))
            running = bool(linfo.get("running"))
            if installed and not running and linfo.get("installType") in ("winget", "pip", "archive"):
                try:
                    lres = studio_tools.launch_local_app(lid)
                    if lres.get("ok"):
                        running = bool(lres.get("running") or lres.get("started"))
                        if lid == "blender":
                            time.sleep(1.5)
                except Exception:
                    pass
            status_txt = "kurulu+çalışıyor" if (installed and running) else ("kurulu (kapalı)" if installed else "kurulu değil")
            meta_parts = [status_txt]
            if linfo.get("webUrl"):
                meta_parts.append(f"url={linfo['webUrl']}")
            elif linfo.get("port"):
                meta_parts.append(f"port={linfo['port']}")
            if linfo.get("installPath"):
                meta_parts.append(f"yol={linfo['installPath']}")
            linked_context_lines.append(f"- {linfo.get('name', lid)} (id={lid}): {', '.join(meta_parts)}")

        # 2) Merkezi MetaNova SKILL.md dağıtımı:
        # Önce MetaNova'nın görev için seçtiği `t["skills"]`, yoksa görev/ajan bağlamına göre otomatik eşleşme.
        installed_skills = [
            a for a in all_local_apps
            if ((a.get("kind") == "skill" or a.get("installType") == "skill") and a.get("installed"))
        ]
        chosen_skill_ids = []
        for sid in (t.get("skills") or []):
            s_clean = str(sid).strip()
            if s_clean and s_clean in app_map and s_clean not in chosen_skill_ids:
                chosen_skill_ids.append(s_clean)
        if not chosen_skill_ids and installed_skills:
            ctx_blob = " ".join([
                str(t.get("title") or ""),
                str(t.get("detail") or ""),
                str(t.get("agent") or ""),
                str(ag_info.get("title") or ""),
                str(ag_info.get("description") or ""),
            ]).lower()
            scored = []
            for sk in installed_skills:
                sid = str(sk.get("id") or "")
                kws = [sid.lower(), str(sk.get("name") or "").lower(), str(sk.get("category") or "").lower()]
                kws.extend(str(c).lower() for c in (sk.get("chips") or []))
                score = 0
                for kw in kws:
                    for tok in re.split(r"[^a-z0-9çğıöşü]+", kw):
                        if len(tok) >= 3 and tok in ctx_blob:
                            score += 2 if tok == sid.lower() else 1
                if score > 0:
                    scored.append((score, sid))
            scored.sort(key=lambda x: x[0], reverse=True)
            chosen_skill_ids = [sid for _, sid in scored[:2]]
        for sid in chosen_skill_ids[:3]:
            sinfo = app_map.get(sid)
            if not sinfo or not sinfo.get("installed"):
                continue
            sk_txt = studio_tools.read_skill_markdown(sid, max_chars=1800)
            if sk_txt:
                linked_skill_blocks.append(f"### MetaNova Tarafından Atanan Aktif Skill: {sinfo.get('name', sid)} (id={sid})\n{sk_txt}")
                linked_context_lines.append(f"- {sinfo.get('name', sid)} (id={sid}): SKILL.md aktif (MetaNova ataması)")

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
            agent_description=ag_info.get("description", ""),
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
        user_memory_ag = load_user_memory_block(max_chars=1200)
        if user_memory_ag:
            sys_prompt += f"\n\nKüresel Kullanıcı Belleği (tüm ajanlar için geçerli):\n{user_memory_ag}"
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
            if res and not str(res).startswith("Hata:"):
                threading.Thread(
                    target=auto_review_agent_memory,
                    args=(
                        t.get("agent") or "Stüdyo Ajanı",
                        t.get("title") or "",
                        t.get("detail") or "",
                        str(res),
                        plan.get("project") or "",
                        chosen_agent_model,
                    ),
                    daemon=True,
                ).start()
        except Exception as exc:
            nonlocal replans_used
            with state_lock:
                t["result"] = f"Hata: {exc}"
                t["status"] = "error"
                t["updatedAt"] = now_str()
                save_plan(plan)
            _post_chat("agent_report", f"Görev sırasında hata oluştu: {exc}", {
                "agent": t.get("agent") or "Stüdyo Ajanı",
                "taskTitle": t.get("title") or "",
                "phaseName": ph.get("name") or "",
            })
            should_retry = False
            with state_lock:
                if review_enabled and int(t.get("retries") or 0) < 1 and replans_used < max_replans:
                    t["retries"] = int(t.get("retries") or 0) + 1
                    replans_used += 1
                    plan["replansUsed"] = replans_used
                    save_plan(plan)
                    should_retry = True
            if should_retry:
                decision = _replan_failed_task(plan, ph, t, exc, active_agents_list, orchestrator_model)
                act = decision.get("action", "retry")
                _post_chat(
                    "assistant",
                    f"🔁 **MetaNova Yeniden Planlama ({replans_used}/{max_replans}):** `{t.get('title', '')}` → **{act.upper()}** ({decision.get('agent', '')}). {decision.get('reason', '')}",
                )
                if act in ("retry", "reassign"):
                    with state_lock:
                        t["agent"] = decision.get("agent") or t.get("agent")
                        t["title"] = decision.get("title") or t.get("title")
                        t["detail"] = decision.get("detail") or t.get("detail")
                        t["status"] = "pending"
                        t["updatedAt"] = now_str()
                        save_plan(plan)
                    return _run_phase_task(ph, t)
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

    ph_idx = 0
    while ph_idx < len(plan.get("phases", [])):
        ph = plan["phases"][ph_idx]
        pending = [t for t in ph.get("tasks", []) if t.get("status") != "done"]
        if pending:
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

        if review_enabled and not ph.get("reviewed") and not ph.get("isReplan") and ph.get("tasks"):
            ph_reports = [
                {
                    "agent": t.get("agent", ""),
                    "title": t.get("title", ""),
                    "status": t.get("status", "done"),
                    "result": t.get("result", ""),
                }
                for t in ph.get("tasks", [])
            ]
            rem = max(0, max_replans - replans_used)
            rev = _review_phase_and_decide(plan, ph, ph_reports, active_agents_list, orchestrator_model, remaining_replans=rem)
            with state_lock:
                ph["reviewed"] = True
                reviews_done += 1
                plan["reviewsDone"] = reviews_done
                save_plan(plan)
            if rev.get("goal_met", True) or not rev.get("follow_up_tasks"):
                _post_chat(
                    "assistant",
                    f"✓ **MetaNova Faz İncelemesi ({ph.get('name', 'Faz')}):** {rev.get('summary', 'Hedef karşılandı.')}",
                )
            else:
                with state_lock:
                    replans_used += 1
                    plan["replansUsed"] = replans_used
                    new_tasks = []
                    for fu_i, fu in enumerate(rev.get("follow_up_tasks", [])[:2], start=1):
                        new_tasks.append({
                            "id": f"replan-{replans_used}-{fu_i}",
                            "agent": fu["agent"],
                            "title": fu["title"],
                            "detail": fu["detail"],
                            "status": "pending",
                            "result": "",
                            "updatedAt": now_str(),
                        })
                    new_phase = {
                        "name": f"Revizyon {replans_used} • {ph.get('name', 'Faz')}",
                        "isReplan": True,
                        "reviewed": False,
                        "tasks": new_tasks,
                    }
                    plan["phases"].insert(ph_idx + 1, new_phase)
                    save_plan(plan)
                _post_chat(
                    "assistant",
                    f"🔁 **MetaNova Faz İncelemesi → Revizyon {replans_used}/{max_replans}:** {rev.get('summary', 'Eksik tespit edildi, düzeltme görevleri eklendi.')}",
                )
        ph_idx += 1

    plan["status"] = "completed"
    save_plan(plan)
    extra_note = ""
    if reviews_done or replans_used:
        extra_note = f" ({reviews_done} faz incelemesi, {replans_used} yeniden planlama)"
    _post_chat(
        "assistant",
        f"✓ **{plan.get('title', 'İş Akışı')}** kapsamındaki tüm ajan görevleri tamamlandı{extra_note} ve raporlar yukarıya teslim edildi. İnceleyip değişiklik istersen buradan yazabilirsin.",
    )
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
