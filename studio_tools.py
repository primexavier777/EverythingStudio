import base64
from paths import BASE_DIR, DASHBOARD_DIR, HOME
import html as html_lib
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
import zipfile

PROJECTS_DIR = os.path.join(BASE_DIR, r"Projects")
TRELLO_AUTH_PATH = os.path.join(PROJECTS_DIR, "trello_auth.json")
TRELLO_BOARDS_PATH = os.path.join(PROJECTS_DIR, "trello_boards.json")
PAGES_PATH = os.path.join(PROJECTS_DIR, "studio_pages.json")
MEDIA_DIR = os.path.join(PROJECTS_DIR, "generated_media")
SETTINGS_PATH = os.path.join(PROJECTS_DIR, "studio_settings.json")

DEFAULT_SETTINGS = {
    "defaultView": "chat",
    "language": "tr",
    "trelloSyncSec": 60,
    "liveAgentPoll": True,
    "defaultModel": "gemini-api/gemini-3.5-flash",
    "agentDefaultModel": "freellmapi/auto",
    "fallbackEnabled": True,
    "fallbackModel": "freellmapi/auto",
    "freellmUrl": "http://127.0.0.1:3001/v1/chat/completions",
    "freellmApiKey": "",
    "geminiApiKey": "",
    "geminiApiKey2": "",
    "geminiApiKey3": "",
    "providerKeysExtra": {},
    "historyLimit": 60,
    "autoCompact": True,
    "agentCooldownSec": 2.0,
    "maxConcurrentAgents": 1,
    "lowPowerMode": False,
    "auto3dRender": True,
    "autonomousMode": False,
    "agenticReviewLoop": True,
    "maxReplanRounds": 2,
    "referencesDir": r"D:\AI Referans",
    "modelsDir": r"D:\AI Models",
    "localAiEnabled": False,
    "localAiUrl": "http://127.0.0.1:11434/v1",
    "localAiModel": "",
    "clickEffect": "spark",
    "theme": "obsidian_amber",
    "bgEffect": "auto",
    "agentStyle": "visor",
    "customProviders": [],
    "hiddenModels": [],
    "providerKeys": {},
}


def load_settings():
    res = dict(DEFAULT_SETTINGS)
    if os.path.exists(SETTINGS_PATH):
        try:
            with open(SETTINGS_PATH, "r", encoding="utf-8-sig") as f:
                data = json.load(f)
            if isinstance(data, dict):
                res.update(data)
        except Exception:
            pass
    return res


def save_settings(new_cfg):
    cur = load_settings()
    if isinstance(new_cfg, dict):
        cur.update(new_cfg)
    os.makedirs(PROJECTS_DIR, exist_ok=True)
    with open(SETTINGS_PATH, "w", encoding="utf-8") as f:
        json.dump(cur, f, ensure_ascii=False, indent=2)
    return cur

ALLOWED_ROOTS = (
    BASE_DIR,
    r"D:\AI Referans",
    r"D:\AI Models",
    os.path.join(HOME, r"Documents"),
    os.path.join(HOME, r"Desktop"),
    os.path.join(HOME, r"Downloads"),
    os.path.join(HOME, r"Pictures"),
    os.path.join(HOME, r"Videos"),
    os.path.join(HOME, r".gemini"),
)
SCREENSHOTS_DIR = os.path.join(PROJECTS_DIR, "screenshots")


def _now_str():
    return time.strftime("%Y-%m-%d %H:%M:%S")


def _trello_creds():
    if not os.path.exists(TRELLO_AUTH_PATH):
        raise RuntimeError("Trello API Key/Token kayıtlı değil.")
    with open(TRELLO_AUTH_PATH, "r", encoding="utf-8-sig") as f:
        auth = json.load(f)
    key = (auth.get("apiKey") or "").strip()
    token = (auth.get("token") or "").strip()
    if not key or not token:
        raise RuntimeError("Trello API Key veya Token boş.")
    return key, token


def _trello_req(method, path, params=None, data=None):
    key, token = _trello_creds()
    q = {"key": key, "token": token}
    if params:
        q.update(params)
    url = f"https://api.trello.com/1/{path}?{urllib.parse.urlencode(q)}"
    body = urllib.parse.urlencode(data).encode("utf-8") if data is not None else None
    req = urllib.request.Request(
        url,
        data=body,
        headers={"User-Agent": "GameStudioDashboard/2.0", "Connection": "close"},
        method=method,
    )
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode("utf-8"))


def _sync_trello():
    import sync_trello
    return sync_trello.main()


def _find_board(board_query):
    boards = _trello_req("GET", "members/me/boards", {"filter": "open", "fields": "id,name,shortLink"})
    q = (board_query or "").strip().lower()
    for b in boards:
        if q in (b.get("name") or "").lower() or q == (b.get("id") or "").lower():
            return b
    raise RuntimeError(f"Trello panosu bulunamadı: {board_query}")


def _find_list(board_id, list_query):
    lists = _trello_req("GET", f"boards/{board_id}/lists", {"filter": "open", "fields": "id,name,pos"})
    q = (list_query or "").strip().lower()
    for l in lists:
        if (l.get("name") or "").lower() == q:
            return l
    for l in lists:
        if q in (l.get("name") or "").lower():
            return l
    raise RuntimeError(f"Liste/Faz bulunamadı: {list_query}")


def tool_trello_sync_and_read(board=None, query=None):
    _sync_trello()
    if not os.path.exists(TRELLO_BOARDS_PATH):
        return {"ok": False, "error": "trello_boards.json bulunamadı."}
    with open(TRELLO_BOARDS_PATH, "r", encoding="utf-8-sig") as f:
        data = json.load(f)
    bq = (board or "").strip().lower()
    cq = (query or "").strip().lower()
    out_boards = []
    for b in data.get("boards", []):
        if bq and bq not in (b.get("name") or "").lower() and bq not in (b.get("id") or "").lower():
            continue
        lists_out = []
        for l in b.get("lists", []):
            cards = l.get("cards", [])
            if cq:
                cards = [c for c in cards if cq in (c.get("name") or "").lower() or cq in (c.get("desc") or "").lower()]
                if not cards and cq not in (l.get("name") or "").lower():
                    continue
            lists_out.append({
                "name": l.get("name"),
                "cardCount": len(l.get("cards", [])),
                "doneCount": sum(1 for c in l.get("cards", []) if c.get("dueComplete")),
                "cards": [
                    {
                        "name": c.get("name"),
                        "done": bool(c.get("dueComplete")),
                        "chk": f"{c.get('chkDone', 0)}/{c.get('chkTotal', 0)}" if c.get("chkTotal") else None,
                        "desc": c.get("desc") or "",
                    }
                    for c in cards[:30]
                ],
            })
        out_boards.append({
            "name": b.get("name"),
            "totalCards": b.get("totalCards"),
            "doneCards": b.get("doneCards"),
            "pct": b.get("progressPct"),
            "lists": lists_out,
        })
    return {"ok": True, "syncedAt": data.get("syncedAt"), "boards": out_boards}


def tool_trello_create_card(board, list_name, name, desc=""):
    b = _find_board(board)
    l = _find_list(b["id"], list_name)
    created = _trello_req("POST", "cards", data={"idList": l["id"], "name": name, "desc": desc or ""})
    _sync_trello()
    return {"ok": True, "board": b["name"], "list": l["name"], "card": {"id": created.get("id"), "name": created.get("name"), "url": created.get("url")}}


def tool_trello_update_card(board, card_name, new_name=None, new_desc=None, move_to_list=None, due_complete=None):
    b = _find_board(board)
    cards = _trello_req("GET", f"boards/{b['id']}/cards", {"filter": "open", "fields": "id,name,desc,idList,dueComplete"})
    cq = (card_name or "").strip().lower()
    target = next((c for c in cards if (c.get("name") or "").lower() == cq), None)
    if not target:
        target = next((c for c in cards if cq in (c.get("name") or "").lower()), None)
    if not target:
        raise RuntimeError(f"Kart bulunamadı: {card_name}")
    upd = {}
    if new_name is not None:
        upd["name"] = new_name
    if new_desc is not None:
        upd["desc"] = new_desc
    if move_to_list is not None:
        dest = _find_list(b["id"], move_to_list)
        upd["idList"] = dest["id"]
    if due_complete is not None:
        upd["dueComplete"] = "true" if due_complete else "false"
    if not upd:
        return {"ok": False, "error": "Güncellenecek alan verilmedi."}
    updated = _trello_req("PUT", f"cards/{target['id']}", data=upd)
    _sync_trello()
    return {"ok": True, "board": b["name"], "card": {"id": updated.get("id"), "name": updated.get("name"), "dueComplete": updated.get("dueComplete")}}


def tool_trello_create_list(board, name, pos="bottom"):
    b = _find_board(board)
    created = _trello_req("POST", "lists", data={"idBoard": b["id"], "name": name, "pos": pos or "bottom"})
    _sync_trello()
    return {"ok": True, "board": b["name"], "list": {"id": created.get("id"), "name": created.get("name")}}


def load_pages():
    if os.path.exists(PAGES_PATH):
        try:
            with open(PAGES_PATH, "r", encoding="utf-8-sig") as f:
                data = json.load(f)
            if isinstance(data.get("pages"), list):
                return data["pages"]
        except Exception:
            pass
    return []


def save_pages(pages):
    os.makedirs(PROJECTS_DIR, exist_ok=True)
    with open(PAGES_PATH, "w", encoding="utf-8") as f:
        json.dump({"pages": pages, "updatedAt": _now_str()}, f, ensure_ascii=False, indent=2)


def _sanitize_html(raw_html):
    # Strip <script> tags for safety while keeping rich dashboard HTML/CSS
    cleaned = re.sub(r"<script\b[^>]*>.*?</script>", "", raw_html or "", flags=re.IGNORECASE | re.DOTALL)
    cleaned = re.sub(r"\son\w+\s*=\s*(['\"]).*?\1", "", cleaned, flags=re.IGNORECASE | re.DOTALL)
    return cleaned


def tool_create_dashboard_page(title, subtitle="", icon="📄", content_html=""):
    pages = load_pages()
    slug = re.sub(r"[^a-z0-9]+", "-", (title or "sayfa").lower()).strip("-") or f"page-{int(time.time())}"
    page_id = f"page-{slug[:36]}"
    page_obj = {
        "id": page_id,
        "title": (title or "Yeni Sayfa").strip(),
        "subtitle": (subtitle or "MetaNova AI Sayfası").strip(),
        "icon": (icon or "📄").strip()[:4],
        "html": _sanitize_html(content_html),
        "updatedAt": _now_str(),
    }
    pages = [p for p in pages if p.get("id") != page_id]
    pages.append(page_obj)
    save_pages(pages)
    return {"ok": True, "page": {"id": page_id, "title": page_obj["title"], "subtitle": page_obj["subtitle"]}, "createdPageId": page_id}


def tool_list_dashboard_pages():
    return {"ok": True, "pages": [{"id": p["id"], "title": p["title"], "subtitle": p.get("subtitle", ""), "updatedAt": p.get("updatedAt", "")} for p in load_pages()]}


def tool_delete_dashboard_page(page_id):
    pages = load_pages()
    new_pages = [p for p in pages if p.get("id") != page_id]
    save_pages(new_pages)
    return {"ok": True, "deleted": len(pages) != len(new_pages), "pages": new_pages}


_BLOCKED_SYSTEM_PREFIXES = (
    r"c:\windows",
    r"c:\program files",
    r"c:\program files (x86)",
    r"c:\programdata",
    r"c:\recovery",
    r"c:\system volume information",
    r"c:\$recycle.bin",
    r"d:\$recycle.bin",
    r"d:\system volume information",
)


def _check_path(path):
    raw_p = str(path or "").strip() or BASE_DIR
    raw_norm = raw_p.replace("/", os.sep)
    low_norm = raw_norm.lower()
    _aliases = {
        "desktop": os.path.join(HOME, "Desktop"),
        "masaüstü": os.path.join(HOME, "Desktop"),
        "masaustu": os.path.join(HOME, "Desktop"),
        "documents": os.path.join(HOME, "Documents"),
        "belgeler": os.path.join(HOME, "Documents"),
        "downloads": os.path.join(HOME, "Downloads"),
        "indirilenler": os.path.join(HOME, "Downloads"),
        "pictures": os.path.join(HOME, "Pictures"),
        "resimler": os.path.join(HOME, "Pictures"),
        "videos": os.path.join(HOME, "Videos"),
        "videolar": os.path.join(HOME, "Videos"),
    }
    if low_norm.startswith("~"):
        raw_p = os.path.expanduser(raw_norm)
    elif low_norm in _aliases:
        raw_p = _aliases[low_norm]
    else:
        for _k, _v in _aliases.items():
            if low_norm.startswith(_k + os.sep):
                raw_p = os.path.join(_v, raw_norm[len(_k) + 1:])
                break
    ap = os.path.abspath(raw_p if os.path.isabs(raw_p) else os.path.join(BASE_DIR, raw_p))
    ap_low = ap.lower()
    for blk in _BLOCKED_SYSTEM_PREFIXES:
        try:
            if os.path.commonpath([ap_low, blk]) == blk:
                raise RuntimeError(f"Güvenlik sınırı: sistem dizininde işlem yapılamaz ({ap}).")
        except ValueError:
            continue
    return ap


def tool_list_files(path=BASE_DIR, max_items=80):
    ap = _check_path(path or BASE_DIR)
    if not os.path.isdir(ap):
        raise RuntimeError(f"Klasör bulunamadı: {ap}")
    items = []
    for name in sorted(os.listdir(ap))[:max_items]:
        full = os.path.join(ap, name)
        items.append({"name": name, "type": "dir" if os.path.isdir(full) else "file"})
    return {"ok": True, "path": ap, "items": items}


def tool_read_file(path, start_line=1, end_line=160):
    ap = _check_path(path)
    if not os.path.isfile(ap):
        raise RuntimeError(f"Dosya bulunamadı: {ap}")
    with open(ap, "r", encoding="utf-8-sig", errors="replace") as f:
        lines = f.readlines()
    s = max(1, int(start_line or 1))
    e = min(len(lines), int(end_line or (s + 159)))
    snippet = "".join(f"{i}: {lines[i-1]}" for i in range(s, e + 1))
    return {"ok": True, "path": ap, "totalLines": len(lines), "start": s, "end": e, "content": snippet[:12000]}


_BACKUP_DIR = os.path.join(BASE_DIR, ".metanova_backups")
_MAX_BACKUPS = 50


def _backup_file(ap):
    """Create a timestamped backup before modifying an existing file."""
    if not os.path.isfile(ap):
        return None
    os.makedirs(_BACKUP_DIR, exist_ok=True)
    ts = time.strftime("%Y%m%d_%H%M%S")
    safe_base = os.path.basename(ap)
    bname = f"{ts}_{int(time.time() * 1000) % 1000:03d}_{safe_base}.bak"
    bpath = os.path.join(_BACKUP_DIR, bname)
    with open(ap, "rb") as src, open(bpath, "wb") as dst:
        dst.write(src.read())
    # Prune old backups beyond _MAX_BACKUPS
    try:
        entries = [
            os.path.join(_BACKUP_DIR, f)
            for f in os.listdir(_BACKUP_DIR)
            if f.endswith(".bak")
        ]
        if len(entries) > _MAX_BACKUPS:
            entries.sort(key=lambda p: os.path.getmtime(p))
            for old in entries[: len(entries) - _MAX_BACKUPS]:
                try:
                    os.remove(old)
                except OSError:
                    pass
    except OSError:
        pass
    return bpath


def _verify_file_syntax(ap):
    """Run fast syntax check for JS, Python, and JSON files."""
    ext = os.path.splitext(ap)[1].lower()
    if ext in (".js", ".mjs", ".cjs"):
        try:
            r = subprocess.run(
                ["node", "--check", ap],
                capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=12,
            )
            if r.returncode != 0:
                return False, (r.stderr or r.stdout or "JS sözdizimi hatası").strip()[:1200]
            return True, "node --check OK"
        except FileNotFoundError:
            return True, "node bulunamadı (kontrol atlandı)"
    if ext == ".py":
        r = subprocess.run(
            ["python", "-m", "py_compile", ap],
            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=12,
        )
        if r.returncode != 0:
            return False, (r.stderr or r.stdout or "Python sözdizimi hatası").strip()[:1200]
        return True, "py_compile OK"
    if ext == ".json":
        try:
            with open(ap, "r", encoding="utf-8") as f:
                json.load(f)
            return True, "JSON OK"
        except Exception as e:
            return False, f"JSON hatası: {e}"
    return True, "Doğrulama gerekmiyor"


def tool_create_folder(path):
    ap = _check_path(path)
    existed = os.path.isdir(ap)
    os.makedirs(ap, exist_ok=True)
    return {"ok": True, "path": ap, "created": not existed, "alreadyExisted": existed}


def tool_write_file(path, content, append=False):
    ap = _check_path(path)
    os.makedirs(os.path.dirname(ap), exist_ok=True)
    bpath = _backup_file(ap)
    mode = "a" if append else "w"
    with open(ap, mode, encoding="utf-8") as f:
        f.write(content or "")
    ok_syn, syn_msg = _verify_file_syntax(ap)
    if not ok_syn and bpath and os.path.isfile(bpath):
        with open(bpath, "rb") as src, open(ap, "wb") as dst:
            dst.write(src.read())
        return {
            "ok": False,
            "path": ap,
            "rolledBack": True,
            "backupPath": bpath,
            "error": f"Sözdizimi hatası nedeniyle değişiklik otomatik geri alındı: {syn_msg}",
        }
    return {
        "ok": True,
        "path": ap,
        "bytes": len((content or "").encode("utf-8")),
        "backupPath": bpath,
        "verified": ok_syn,
        "verifyMsg": syn_msg,
    }


def tool_edit_file(path, target, replacement, replace_all=False):
    """Safely patch an existing file with backup, syntax verification, and auto-rollback."""
    ap = _check_path(path)
    if not os.path.isfile(ap):
        return {"ok": False, "error": f"Dosya bulunamadı: {ap}"}
    if target is None or target == "":
        return {"ok": False, "error": "target boş olamaz."}
    with open(ap, "r", encoding="utf-8") as f:
        src = f.read()
    count = src.count(target)
    if count == 0:
        return {"ok": False, "path": ap, "error": "target metni dosyada bulunamadı (birebir eşleşme gerekir)."}
    if count > 1 and not replace_all:
        return {
            "ok": False,
            "path": ap,
            "matchCount": count,
            "error": f"target metni {count} yerde eşleşti. Daha fazla çevre satırı ver veya replace_all=true kullan.",
        }
    bpath = _backup_file(ap)
    new_src = src.replace(target, replacement or "") if replace_all else src.replace(target, replacement or "", 1)
    with open(ap, "w", encoding="utf-8") as f:
        f.write(new_src)
    ok_syn, syn_msg = _verify_file_syntax(ap)
    if not ok_syn and bpath and os.path.isfile(bpath):
        with open(bpath, "rb") as src_b, open(ap, "wb") as dst_b:
            dst_b.write(src_b.read())
        return {
            "ok": False,
            "path": ap,
            "rolledBack": True,
            "backupPath": bpath,
            "error": f"Sözdizimi hatası nedeniyle değişiklik otomatik geri alındı: {syn_msg}",
        }
    return {
        "ok": True,
        "path": ap,
        "replacedCount": count if replace_all else 1,
        "backupPath": bpath,
        "verified": ok_syn,
        "verifyMsg": syn_msg,
    }


def tool_list_backups(path=None):
    """List recent backups created by edit_file/write_file."""
    if not os.path.isdir(_BACKUP_DIR):
        return {"ok": True, "backups": []}
    base_filter = os.path.basename(str(path)).lower() if path else ""
    items = []
    for fname in os.listdir(_BACKUP_DIR):
        if not fname.endswith(".bak"):
            continue
        if base_filter and base_filter not in fname.lower():
            continue
        fp = os.path.join(_BACKUP_DIR, fname)
        try:
            st = os.stat(fp)
            items.append({
                "name": fname,
                "path": fp,
                "sizeBytes": st.st_size,
                "mtime": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(st.st_mtime)),
                "_ts": st.st_mtime,
            })
        except OSError:
            continue
    items.sort(key=lambda x: x["_ts"], reverse=True)
    for it in items:
        it.pop("_ts", None)
    return {"ok": True, "backups": items[:25]}


def tool_rollback_file(path, backup_path=None):
    """Restore a file from an explicit backup_path or its most recent backup."""
    ap = _check_path(path)
    chosen = None
    if backup_path:
        bp = os.path.abspath(str(backup_path))
        broot = os.path.abspath(_BACKUP_DIR)
        if os.path.commonpath([broot.lower(), bp.lower()]) == broot.lower() and os.path.isfile(bp):
            chosen = bp
        else:
            return {"ok": False, "error": "Geçersiz yedek yolu (yalnızca .metanova_backups içinden geri alınabilir)."}
    else:
        listing = tool_list_backups(ap).get("backups", [])
        if listing:
            chosen = listing[0]["path"]
    if not chosen:
        return {"ok": False, "path": ap, "error": "Bu dosya için kayıtlı yedek bulunamadı."}
    with open(chosen, "rb") as src, open(ap, "wb") as dst:
        dst.write(src.read())
    ok_syn, syn_msg = _verify_file_syntax(ap)
    return {"ok": True, "path": ap, "restoredFrom": chosen, "verified": ok_syn, "verifyMsg": syn_msg}


_DANGEROUS_CMD_RE = re.compile(
    r"(\bFormat-Volume\b|\bClear-Disk\b|\bStop-Computer\b|\brestart-computer\b|\bbcdedit\b|\breg\s+delete\b|\bcipher\s+/w\b|\bRemove-Item\b[^\n]*-Recurse[^\n]*(?:C:\\|D:\\Windows|D:\\Users))",
    re.I,
)


def tool_run_command(command):
    cmd_s = str(command or "")
    if _DANGEROUS_CMD_RE.search(cmd_s):
        raise RuntimeError("Güvenlik sınırı: yıkıcı sistem komutu engellendi.")
    res = subprocess.run(
        ["powershell", "-NoProfile", "-Command", cmd_s],
        cwd=BASE_DIR,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=45,
    )
    return {
        "ok": res.returncode == 0,
        "exitCode": res.returncode,
        "stdout": (res.stdout or "")[:5000],
        "stderr": (res.stderr or "")[:2000],
    }


APP_ALIASES = {
    "blender": {
        "proc": "blender",
        "paths": [
            r"D:\SteamLibrary\steamapps\common\Blender\blender.exe",
            r"C:\Program Files (x86)\Steam\steamapps\common\Blender\blender.exe",
            r"C:\Program Files\Blender Foundation",
            r"D:\Blender",
        ],
    },
    "modly": {"proc": "modly", "paths": [r"D:\Modly", os.path.join(HOME, r"AppData\Local\Programs")]},
    "roblox": {"proc": "RobloxStudioBeta", "paths": [os.path.join(HOME, r"AppData\Local\Roblox\Versions")]},
    "unity": {"proc": "Unity", "paths": [r"C:\Program Files\Unity\Hub\Editor", r"C:\Program Files\Unity Hub\Unity Hub.exe"]},
    "unreal": {"proc": "UnrealEditor", "paths": [r"C:\Program Files\Epic Games", r"D:\Epic Games"]},
}


def _resolve_app_path(app_name):
    raw_name = (app_name or "").strip()
    key = raw_name.lower()
    info = APP_ALIASES.get(key)
    proc_name = info["proc"] if info else re.sub(r"\.exe$", "", os.path.basename(raw_name), flags=re.I)
    if info:
        for p in info["paths"]:
            if os.path.isfile(p):
                return p
            if os.path.isdir(p):
                for root, _, files in os.walk(p):
                    for fn in files:
                        if fn.lower() == f"{proc_name.lower()}.exe" or (key == "blender" and fn.lower() == "blender.exe"):
                            return os.path.join(root, fn)
    return None


def tool_app_control(action, app_name, args=""):
    act = (action or "status").strip().lower()
    raw_name = (app_name or "").strip()
    key = raw_name.lower()
    info = APP_ALIASES.get(key)
    proc_name = info["proc"] if info else re.sub(r"\.exe$", "", os.path.basename(raw_name), flags=re.I)

    if act == "status":
        r = tool_run_command(f"Get-Process -Name '{proc_name}' -ErrorAction SilentlyContinue | Select-Object Id, ProcessName, MainWindowTitle | ConvertTo-Json -Compress")
        running = bool((r.get("stdout") or "").strip())
        return {"ok": True, "app": raw_name, "process": proc_name, "running": running, "detail": r.get("stdout", "")}

    if act == "close":
        r = tool_run_command(f"$p = Get-Process -Name '{proc_name}' -ErrorAction SilentlyContinue; if ($p) {{ $p | Stop-Process -Force; 'CLOSED' }} else {{ 'NOT_RUNNING' }}")
        return {"ok": r["ok"], "app": raw_name, "process": proc_name, "result": (r.get("stdout") or r.get("stderr") or "").strip()}

    if act == "open":
        target = _resolve_app_path(raw_name) or raw_name
        if key == "blender" and not args:
            auto_py = os.path.join(os.path.dirname(__file__), "blender_autostart.py")
            if os.path.isfile(auto_py):
                args = f'--python "{auto_py}"'
        arg_clause = f" -ArgumentList '{args}'" if args else ""
        r = tool_run_command(f"Start-Process -FilePath '{target}'{arg_clause}; 'OPENED'")
        return {"ok": r["ok"], "app": raw_name, "target": target, "result": (r.get("stdout") or r.get("stderr") or "").strip()}

    raise RuntimeError(f"Geçersiz action: {act} (open, close, status olmalı)")


def tool_blender_execute(code, host="127.0.0.1", port=9876):
    import socket
    src = (code or "").strip()
    if not src:
        raise RuntimeError("Blender Python kodu boş olamaz.")
    payload = json.dumps({"type": "execute_code", "params": {"code": src}}).encode("utf-8")
    with socket.create_connection((host, int(port)), timeout=30) as sock:
        sock.sendall(payload)
        chunks = []
        while True:
            data = sock.recv(65536)
            if not data:
                break
            chunks.append(data)
            try:
                resp = json.loads(b"".join(chunks).decode("utf-8", "replace"))
                break
            except Exception:
                continue
    raw = b"".join(chunks).decode("utf-8", "replace")
    resp = json.loads(raw) if raw else {}
    if resp.get("status") == "error":
        return {"ok": False, "error": resp.get("message", "Blender hatası"), "raw": resp}
    return {"ok": True, "result": resp.get("result", resp)}


def tool_web_search(query, limit=6):
    q = (query or "").strip()
    if not q:
        raise RuntimeError("Arama sorgusu boş olamaz.")
    url = "https://html.duckduckgo.com/html/?q=" + urllib.parse.quote(q)
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            "Accept-Language": "tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7",
        },
    )
    with urllib.request.urlopen(req, timeout=15) as r:
        raw = r.read().decode("utf-8", "replace")
    links = re.findall(r'<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>(.*?)</a>', raw, re.S)
    snippets = re.findall(r'<a[^>]*class="result__snippet"[^>]*>(.*?)</a>|<div[^>]*class="result__snippet"[^>]*>(.*?)</div>', raw, re.S)
    results = []
    for idx, (href, title_html) in enumerate(links[: max(1, min(int(limit or 6), 10))]):
        href = html_lib.unescape(href)
        if "uddg=" in href:
            parsed = urllib.parse.parse_qs(urllib.parse.urlparse(href).query)
            if parsed.get("uddg"):
                href = parsed["uddg"][0]
        title = html_lib.unescape(re.sub(r"<.*?>", "", title_html)).strip()
        snip = ""
        if idx < len(snippets):
            s_raw = snippets[idx][0] or snippets[idx][1] or ""
            snip = html_lib.unescape(re.sub(r"<.*?>", "", s_raw)).strip()
        results.append({"title": title, "url": href, "snippet": snip})
    return {"ok": True, "query": q, "count": len(results), "results": results}


def _find_chromium_browser():
    for cand in (
        r"C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    ):
        if os.path.exists(cand):
            return cand
    return None


def _playwright_fetch(url, screenshot_path=None, scroll=False, wait_ms=1600):
    from playwright.sync_api import sync_playwright
    exe = _find_chromium_browser()
    with sync_playwright() as p:
        launch_kw = {"headless": True, "args": ["--disable-gpu", "--no-first-run", "--disable-blink-features=AutomationControlled"]}
        if exe:
            launch_kw["executable_path"] = exe
        browser = p.chromium.launch(**launch_kw)
        try:
            ctx = browser.new_context(
                viewport={"width": 1280, "height": 860},
                user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            )
            page = ctx.new_page()
            page.goto(url, wait_until="domcontentloaded", timeout=22000)
            try:
                page.wait_for_load_state("networkidle", timeout=6000)
            except Exception:
                pass
            if wait_ms > 0:
                page.wait_for_timeout(min(5000, int(wait_ms)))
            if scroll:
                page.evaluate("window.scrollTo(0, Math.min(document.body.scrollHeight, 1400))")
                page.wait_for_timeout(900)
            title = (page.title() or "").strip()
            text = (page.inner_text("body") or "").strip()
            links = page.evaluate("""() => {
                return Array.from(document.querySelectorAll('a[href]')).slice(0, 25).map(a => ({
                    text: (a.innerText || '').trim().slice(0, 80),
                    href: a.href
                })).filter(x => x.href && x.href.startsWith('http'));
            }""")
            if screenshot_path:
                os.makedirs(os.path.dirname(screenshot_path), exist_ok=True)
                page.screenshot(path=screenshot_path, type="jpeg", quality=76)
            return {"title": title, "content": re.sub(r"\n{3,}", "\n\n", text)[:12000], "links": links}
        finally:
            browser.close()


def tool_web_fetch(url):
    u = (url or "").strip()
    if not (u.startswith("http://") or u.startswith("https://")):
        raise RuntimeError("Geçerli bir http/https URL verilmeli.")
    title = ""
    cleaned = ""
    need_browser = False
    try:
        req = urllib.request.Request(
            u,
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"},
        )
        with urllib.request.urlopen(req, timeout=12) as r:
            raw = r.read().decode("utf-8", "replace")
        tm = re.search(r"<title[^>]*>(.*?)</title>", raw, re.I | re.S)
        title = html_lib.unescape(re.sub(r"\s+", " ", tm.group(1))).strip() if tm else ""
        cleaned_raw = re.sub(r"<(script|style|noscript|svg)[^>]*>.*?</\1>", " ", raw, flags=re.I | re.S)
        cleaned_raw = re.sub(r"<[^>]+>", " ", cleaned_raw)
        cleaned = html_lib.unescape(re.sub(r"\s+", " ", cleaned_raw)).strip()
        low_raw = raw.lower()
        if len(cleaned) < 450 or any(k in low_raw for k in ('id="__next"', 'id="root"', 'id="app"', "enable javascript", "just a moment")):
            need_browser = True
    except Exception:
        need_browser = True

    if need_browser:
        try:
            pw_res = _playwright_fetch(u, wait_ms=1800)
            if pw_res.get("content") and len(pw_res["content"]) >= len(cleaned):
                return {
                    "ok": True,
                    "url": u,
                    "mode": "browser_js",
                    "title": pw_res.get("title") or title,
                    "content": pw_res["content"],
                    "links": pw_res.get("links", [])[:12],
                }
        except Exception:
            pass
    if not cleaned:
        raise RuntimeError(f"Sayfa okunamadı: {u}")
    return {"ok": True, "url": u, "mode": "http", "title": title, "content": cleaned[:12000]}


def tool_browser_inspect(url, scroll=False, wait_ms=1800, save_name=None):
    u = (url or "").strip()
    if not (u.startswith("http://") or u.startswith("https://")):
        raise RuntimeError("Geçerli bir http/https URL verilmeli.")
    os.makedirs(MEDIA_DIR, exist_ok=True)
    fname = re.sub(r"[^a-zA-Z0-9_.-]+", "_", (save_name or f"web_{int(time.time())}").strip())
    if not fname.lower().endswith(".jpg"):
        fname += ".jpg"
    out_path = os.path.join(MEDIA_DIR, fname)
    pw_res = _playwright_fetch(u, screenshot_path=out_path, scroll=bool(scroll), wait_ms=wait_ms)
    with open(out_path, "rb") as f:
        b64 = base64.b64encode(f.read()).decode("ascii")
    return {
        "ok": True,
        "url": u,
        "title": pw_res.get("title", ""),
        "content": pw_res.get("content", "")[:10000],
        "links": pw_res.get("links", [])[:15],
        "screenshotUrl": f"/media/{fname}",
        "vision_base64": b64,
        "vision_mime": "image/jpeg",
    }


def tool_capture_screenshot(save_name=None):
    os.makedirs(SCREENSHOTS_DIR, exist_ok=True)
    fname = re.sub(r"[^a-zA-Z0-9_.-]+", "_", (save_name or f"shot_{int(time.time())}").strip())
    if not fname.lower().endswith(".jpg"):
        fname += ".jpg"
    out_path = os.path.join(SCREENSHOTS_DIR, fname)
    ps_script = (
        "Add-Type -AssemblyName System.Windows.Forms; "
        "Add-Type -AssemblyName System.Drawing; "
        "$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; "
        "$bmp = New-Object System.Drawing.Bitmap($b.Width, $b.Height); "
        "$g = [System.Drawing.Graphics]::FromImage($bmp); "
        "$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); "
        "$g.Dispose(); "
        "$maxW = 1440; "
        "if ($bmp.Width -gt $maxW) { "
        "  $newH = [int]([double]$bmp.Height * $maxW / $bmp.Width); "
        "  $res = New-Object System.Drawing.Bitmap($maxW, $newH); "
        "  $rg = [System.Drawing.Graphics]::FromImage($res); "
        "  $rg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic; "
        "  $rg.DrawImage($bmp, 0, 0, $maxW, $newH); "
        "  $rg.Dispose(); $bmp.Dispose(); $bmp = $res; "
        "} "
        "$enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }; "
        "$ep = New-Object System.Drawing.Imaging.EncoderParameters(1); "
        "$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, 82L); "
        f"$bmp.Save('{out_path}', $enc, $ep); "
        "$bmp.Dispose();"
    )
    res = subprocess.run(["powershell", "-NoProfile", "-Command", ps_script], capture_output=True, text=True, timeout=15)
    if res.returncode != 0 or not os.path.exists(out_path):
        raise RuntimeError(f"Ekran görüntüsü alınamadı: {res.stderr}")
    with open(out_path, "rb") as f:
        b64 = base64.b64encode(f.read()).decode("ascii")
    return {"ok": True, "path": out_path, "__vision_b64__": b64, "__vision_mime__": "image/jpeg"}


def tool_inspect_image(path):
    ap_raw = os.path.abspath(path or "")
    ro_roots = [r"D:\Fooocus\outputs", os.path.join(os.environ.get("USERPROFILE", ""), "Documents", "Modly", "workspace")]
    ro_ok = False
    for r in ro_roots:
        if r and os.path.isdir(r):
            try:
                if os.path.commonpath([ap_raw.lower(), os.path.abspath(r).lower()]) == os.path.abspath(r).lower():
                    ro_ok = True
                    break
            except ValueError:
                pass
    ap = ap_raw if ro_ok else _check_path(path)
    if not os.path.isfile(ap):
        raise RuntimeError(f"Görsel bulunamadı: {ap}")
    ext = os.path.splitext(ap)[1].lower()
    mime = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}.get(ext)
    if not mime:
        raise RuntimeError("Sadece png, jpg, jpeg veya webp görseller okunabilir.")
    with open(ap, "rb") as f:
        raw = f.read()
    if len(raw) > 8 * 1024 * 1024:
        raise RuntimeError("Görsel 8 MB sınırını aşıyor.")
    b64 = base64.b64encode(raw).decode("ascii")
    return {"ok": True, "path": ap, "bytes": len(raw), "__vision_b64__": b64, "__vision_mime__": mime}


LOCAL_IMG_SERVER_PY = r"D:\Fooocus\entry_with_update.py"
LOCAL_IMG_PYTHON = r"D:\Fooocus\venv\Scripts\python.exe"
LOCAL_IMG_GEN_PY = r"D:\Fooocus\gen_one.py"
LOCAL_IMG_URL = "http://127.0.0.1:7865"


def _ensure_local_image_server(wait_if_cold=False):
    if not (os.path.exists(LOCAL_IMG_SERVER_PY) and os.path.exists(LOCAL_IMG_PYTHON)):
        return False
    try:
        with urllib.request.urlopen(f"{LOCAL_IMG_URL}/", timeout=2) as r:
            if r.status == 200:
                return True
    except Exception:
        pass
    if not wait_if_cold:
        return False
    try:
        cf = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
        subprocess.Popen(
            [LOCAL_IMG_PYTHON, LOCAL_IMG_SERVER_PY, "--listen", "127.0.0.1", "--port", "7865"],
            cwd=r"D:\Fooocus",
            creationflags=cf,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        for _ in range(90):
            time.sleep(0.5)
            try:
                with urllib.request.urlopen(f"{LOCAL_IMG_URL}/", timeout=1.5) as r:
                    if r.status == 200:
                        return True
            except Exception:
                pass
    except Exception:
        pass
    return False


def _generate_image_local(full_prompt, wait_if_cold=False):
    if not _ensure_local_image_server(wait_if_cold=wait_if_cold):
        return None
    tmp_out = os.path.join(MEDIA_DIR, f"_fooocus_tmp_{int(time.time()*1000)}.png")
    proc = subprocess.run(
        [LOCAL_IMG_PYTHON, LOCAL_IMG_GEN_PY, full_prompt, tmp_out, LOCAL_IMG_URL],
        cwd=r"D:\Fooocus",
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=240,
    )
    if proc.returncode == 0 and os.path.exists(tmp_out):
        with open(tmp_out, "rb") as f:
            data = f.read()
        try:
            os.remove(tmp_out)
        except Exception:
            pass
        return data
    raise RuntimeError(proc.stderr.strip() or proc.stdout.strip() or "Fooocus görsel üretemedi")


def tool_generate_image(prompt, title="Konsept Görsel", mode="concept", project=None):
    cfg = load_settings()
    os.makedirs(MEDIA_DIR, exist_ok=True)
    style_hint = (
        "character and prop turnaround reference sheet, 2x2 four-panel orthographic grid showing the exact same single 3D game asset from 4 angles (top-left front view, top-right back view, bottom-left left side profile, bottom-right right side profile), centered in each panel, uniform solid #E5E5E5 neutral light gray studio background, clean PBR materials, even studio lighting, no text, no labels, no watermark: "
        if mode == "3d_render"
        else "four-view orthographic turnaround concept sheet, 2x2 grid layout showing the exact same isolated 3D game asset in 4 consistent views (front view, back view, left side view, right side view), solid #E5E5E5 plain light gray background, crisp silhouette, high detail, no text, no labels: "
    )
    full_prompt = style_hint + (prompt or title)
    raw_bytes = None
    ext = "jpg"
    last_err = None

    # 1) Primary: Local Image AI (RTX 4060 Ti SDXL-Turbo)
    try:
        raw_bytes = _generate_image_local(full_prompt)
    except Exception as exc:
        last_err = exc

    # 2) Fallback: Google AI Studio (gemini-3.1-flash-image)
    if not raw_bytes:
        keys = [k for k in ((cfg.get("geminiApiKey") or "").strip(), (cfg.get("geminiApiKey2") or "").strip()) if k]
        if keys:
            payload = json.dumps({
                "contents": [{"parts": [{"text": full_prompt}]}],
                "generationConfig": {"responseModalities": ["TEXT", "IMAGE"]},
            }).encode("utf-8")
            for idx_k, gkey in enumerate(keys):
                url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent?key={urllib.parse.quote(gkey)}"
                req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json", "Connection": "close"}, method="POST")
                try:
                    with urllib.request.urlopen(req, timeout=60) as resp:
                        data = json.loads(resp.read().decode("utf-8"))
                    for cand in data.get("candidates") or []:
                        for part in (cand.get("content") or {}).get("parts") or []:
                            inl = part.get("inlineData") or part.get("inline_data") or {}
                            b64 = inl.get("data")
                            if b64:
                                mime = (inl.get("mimeType") or inl.get("mime_type") or "image/png").lower()
                                ext = "jpg" if "jpeg" in mime or "jpg" in mime else ("webp" if "webp" in mime else "png")
                                raw_bytes = base64.b64decode(b64)
                                break
                        if raw_bytes:
                            break
                    if raw_bytes:
                        break
                except urllib.error.HTTPError as exc:
                    last_err = exc
                    if exc.code == 429 and idx_k + 1 < len(keys):
                        continue
                except Exception as exc:
                    last_err = exc
                    break

    if not raw_bytes:
        raise RuntimeError(f"Görsel üretilemedi: {last_err or 'Yerel görsel sunucusu veya AI Studio yanıt vermedi'}")
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", (title or "img").lower()).strip("_")[:28] or "img"
    fname = f"{mode}_{slug}_{int(time.time()*1000) % 1000000}.{ext}"
    out_path = os.path.join(MEDIA_DIR, fname)
    with open(out_path, "wb") as f:
        f.write(raw_bytes)
    model_copy_path = None
    if mode == "3d_render":
        mod_root = load_settings().get("modelsDir") or r"D:\AI Models"
        proj_folder = re.sub(r'[<>:"/\\|?*]+', "_", (project or "Genel").strip()) or "Genel"
        dest_dir = os.path.join(mod_root, proj_folder)
        os.makedirs(dest_dir, exist_ok=True)
        model_copy_path = os.path.join(dest_dir, fname)
        with open(model_copy_path, "wb") as f:
            f.write(raw_bytes)
    return {"ok": True, "title": title, "mode": mode, "url": f"/media/{fname}", "path": out_path, "modelDirPath": model_copy_path}


def tool_submit_for_approval(title, summary, phases, images=None, project=None):
    import studio_bridge
    proj_name = (project or title or "Genel Stüdyo").strip()
    plan_obj = studio_bridge.build_plan_object(
        {"title": title, "summary": summary, "phases": phases or [], "project": proj_name},
        proj_name,
        summary or title,
    )
    if not plan_obj:
        raise RuntimeError("Onay için geçerli faz/görev listesi verilmedi.")
    studio_bridge.save_plan(plan_obj)
    return {
        "ok": True,
        "planId": plan_obj["id"],
        "project": plan_obj["project"],
        "title": plan_obj["title"],
        "summary": plan_obj["summary"],
        "taskCount": sum(len(ph.get("tasks", [])) for ph in plan_obj.get("phases", [])),
        "images": images or [],
    }


STUDIO_TOOL_SCHEMAS = [
    {
        "type": "function",
        "function": {
            "name": "trello_sync_and_read",
            "description": "Trello sunucusundan canlı senkronizasyon yapar ve MechForge, Another One, BrainZ panolarındaki güncel fazları ve kartları okur. Kullanıcının Trello'da yaptığı son değişiklikleri görmek için kullan.",
            "parameters": {
                "type": "object",
                "properties": {
                    "board": {"type": "string", "description": "İsteğe bağlı pano adı filtresi (örn: MechForge, Another One, BrainZ)"},
                    "query": {"type": "string", "description": "İsteğe bağlı kart/faz arama kelimesi"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "trello_create_card",
            "description": "Belirtilen Trello panosunda ve listede/fazda yeni bir kart oluşturur ve panoyu senkronize eder.",
            "parameters": {
                "type": "object",
                "properties": {
                    "board": {"type": "string", "description": "Pano adı (örn: Another One)"},
                    "list_name": {"type": "string", "description": "Liste/Faz adı (örn: Faz 10)"},
                    "name": {"type": "string", "description": "Kart başlığı"},
                    "desc": {"type": "string", "description": "Kart açıklaması"},
                },
                "required": ["board", "list_name", "name"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "trello_update_card",
            "description": "Mevcut bir Trello kartının adını, açıklamasını, listesini (fazını) veya tamamlandı durumunu (due_complete) günceller.",
            "parameters": {
                "type": "object",
                "properties": {
                    "board": {"type": "string", "description": "Pano adı"},
                    "card_name": {"type": "string", "description": "Güncellenecek kartın mevcut adı"},
                    "new_name": {"type": "string"},
                    "new_desc": {"type": "string"},
                    "move_to_list": {"type": "string", "description": "Taşınacak hedef liste/faz adı"},
                    "due_complete": {"type": "boolean", "description": "true=tamamlandı, false=açık"},
                },
                "required": ["board", "card_name"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "trello_create_list",
            "description": "Belirtilen Trello panosunda yeni bir faz/liste oluşturur.",
            "parameters": {
                "type": "object",
                "properties": {
                    "board": {"type": "string"},
                    "name": {"type": "string", "description": "Yeni liste/faz adı"},
                    "pos": {"type": "string", "description": "top veya bottom"},
                },
                "required": ["board", "name"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "manage_studio_agent",
            "description": "Stüdyoda yeni uzman AI ajanı oluşturur, mevcut ajanları listeler, günceller veya açıp kapatır. Kullanıcı projesini/derdini anlatıp veya kullandığı programları sayıp 'buna göre ajan hazırla / oluştur' dediğinde kullan.",
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {
                        "type": "string",
                        "enum": ["list", "create", "update", "toggle"],
                        "description": "list: mevcut ajanları gör, create: yeni ajan oluştur, update: mevcut ajanı güncelle, toggle: aç/kapat",
                    },
                    "id": {"type": "string", "description": "Güncelleme/toggle için ajan ID (opsiyonel)"},
                    "name": {"type": "string", "description": "Kısa, net ajan adı (örn: 'Unreal Oynanış Mimarı', 'Blender Prop Sanatçısı')"},
                    "title": {"type": "string", "description": "Ajanın rol başlığı / uzmanlık özeti"},
                    "description": {"type": "string", "description": "Ajanın ayrıntılı sistem talimatı (hangi programları kullandığı, sorumlulukları, Türkçe/kısa yanıt kuralı)"},
                    "linked_apps": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "Bağlı programlar (örn: ['blender', 'unreal', 'unity', 'roblox', 'godot', 'swarmui', 'comfyui', 'modly'])",
                    },
                    "model": {"type": "string", "description": "Opsiyonel özel model ID (boş bırakılırsa varsayılan kullanılır)"},
                },
                "required": ["action"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "save_project_memory",
            "description": "Aktif projenin kalıcı hafızasına (`PROJECT_MEMORY.md`) karar, kural, tarz, motor veya hedef kaydeder ya da mevcut hafızayı okur. Böylece tüm modeller ve uzman ajanlar bu bilgiyi sonraki sohbet ve görevlerde hatırlar.",
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {
                        "type": "string",
                        "enum": ["read", "append", "replace"],
                        "description": "read: hafızayı oku, append: yeni madde ekle, replace: hafızayı güncelle",
                    },
                    "project": {"type": "string", "description": "Hedef proje adı (örn: 'MechForge', 'Genel Stüdyo')"},
                    "content": {"type": "string", "description": "Kaydedilecek kısa, net karar/kural/özet (append/replace için)"},
                },
                "required": ["action", "project"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "manage_user_memory",
            "description": "Tüm sohbetlerde, planlayıcıda ve uzman ajanlarda ortak kullanılan **küresel uzun süreli belleği** (`studio_user_memory.json`) okur, kaydeder/günceller veya siler. Kullanıcı bir tercih, stil, kural, hedef veya düzeltme söylediğinde doğrudan kaydet.",
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {
                        "type": "string",
                        "enum": ["list", "save", "delete"],
                        "description": "list: kayıtları listele, save: ekle/güncelle, delete: sil",
                    },
                    "key": {"type": "string", "description": "Kısa benzersiz anahtar (örn: 'oyun_motoru', 'kod_dili', 'yanit_tarzi')"},
                    "value": {"type": "string", "description": "Hatırlanacak net bilgi (save için)"},
                    "category": {
                        "type": "string",
                        "enum": ["preference", "style", "rule", "goal", "fact"],
                        "description": "Bellek kategorisi",
                    },
                    "id": {"type": "string", "description": "Silinecek kayıt ID'si (delete için, key de verilebilir)"},
                },
                "required": ["action"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_dashboard_page",
            "description": "Durum Panosu sol menüsünde yeni bir özel sayfa/sekme açar veya günceller (GDD, Sprint panosu, rapor, tasarım sayfası vb.). Zengin HTML içerik verebilirsin (inline style desteklenir, script etiketi olmadan).",
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {"type": "string", "description": "Sol menüde görünecek kısa sayfa başlığı"},
                    "subtitle": {"type": "string", "description": "Kısa alt başlık"},
                    "icon": {"type": "string", "description": "Tek emoji/simge (örn: 📋, 🎮, ⚔️)"},
                    "content_html": {"type": "string", "description": "Sayfa gövdesi HTML içeriği (koyu tema #F5F2ED metin, #F59E0B vurgu uyumlu)"},
                },
                "required": ["title", "content_html"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_dashboard_pages",
            "description": "Açılmış özel dashboard sayfalarını listeler.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "delete_dashboard_page",
            "description": "Belirtilen özel dashboard sayfasını siler.",
            "parameters": {
                "type": "object",
                "properties": {"page_id": {"type": "string"}},
                "required": ["page_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_files",
            "description": "MetaNova çalışma alanı veya alt klasörlerindeki dosya/klasörleri listeler.",
            "parameters": {
                "type": "object",
                "properties": {"path": {"type": "string"}},
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_folder",
            "description": "İzinli çalışma klasörleri altında yeni klasör (ve gerekirse üst klasörlerini) oluşturur. Göreli yollar MetaNova ana klasörüne (BASE_DIR) göre çözülür.",
            "parameters": {
                "type": "object",
                "properties": {"path": {"type": "string", "description": "Oluşturulacak klasör yolu"}},
                "required": ["path"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "read_file",
            "description": "Belirtilen dosyanın satırlarını okur.",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string"},
                    "start_line": {"type": "integer"},
                    "end_line": {"type": "integer"},
                },
                "required": ["path"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "write_file",
            "description": "Yeni dosya oluşturur veya belirtilen dosyaya içerik yazar. Mevcut dosyalarda önce otomatik yedek alır; JS/PY/JSON sözdizimi bozuksa otomatik geri alır. Büyük/mevcut dosyalarda edit_file tercih et.",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string"},
                    "content": {"type": "string"},
                    "append": {"type": "boolean"},
                },
                "required": ["path", "content"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "edit_file",
            "description": "Mevcut bir dosyada yalnızca hedef (target) bloğu replacement ile güvenli şekilde değiştirir. Değişiklikten önce otomatik yedek alır, ardından JS/PY/JSON sözdizimi doğrulaması yapar; hata varsa değişikliği otomatik geri alır.",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string"},
                    "target": {"type": "string"},
                    "replacement": {"type": "string"},
                    "replace_all": {"type": "boolean"},
                },
                "required": ["path", "target", "replacement"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_backups",
            "description": "edit_file / write_file tarafından .metanova_backups altına alınan son yedekleri listeler.",
            "parameters": {
                "type": "object",
                "properties": {"path": {"type": "string"}},
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "rollback_file",
            "description": "Bir dosyayı belirtilen yedekten (veya en son yedeğinden) geri yükler.",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string"},
                    "backup_path": {"type": "string"},
                },
                "required": ["path"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "run_command",
            "description": "MetaNova çalışma alanında PowerShell komutu çalıştırır ve çıktıyı döndürür.",
            "parameters": {
                "type": "object",
                "properties": {"command": {"type": "string"}},
                "required": ["command"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "app_control",
            "description": "Gerektiğinde bilgisayardaki programları (blender, modly, roblox, unity, unreal veya .exe yolu) açar, kapatır veya çalışıp çalışmadığını kontrol eder.",
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {"type": "string", "enum": ["open", "close", "status"]},
                    "app_name": {"type": "string", "description": "Program adı (blender, modly, roblox, unity, unreal) veya tam .exe yolu"},
                    "args": {"type": "string", "description": "İsteğe bağlı başlatma argümanları"},
                },
                "required": ["action", "app_name"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "blender_execute",
            "description": "Açık Blender 5.3+ MCP sunucusuna (localhost:9876) doğrudan Python (bpy) kodu gönderip 3D model oluşturur, birleştirir, materyal atar ve D:\\AI Models altına FBX/GLB export eder.",
            "parameters": {
                "type": "object",
                "properties": {
                    "code": {"type": "string", "description": "Çalıştırılacak Blender bpy Python kodu"},
                },
                "required": ["code"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "web_search",
            "description": "İnternette canlı web araması yapar (DuckDuckGo) ve başlık, URL, özet listesi döndürür. Güncel doküman, hata çözümü, oyun tasarımı veya API araştırması için kullan.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Arama sorgusu"},
                    "limit": {"type": "integer", "description": "Maksimum sonuç sayısı (varsayılan 6)"},
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "web_fetch",
            "description": "Verilen http/https web sayfasının metin içeriğini çeker; JS/SPA sitelerinde otomatik headless tarayıcıyla render eder.",
            "parameters": {
                "type": "object",
                "properties": {"url": {"type": "string"}},
                "required": ["url"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "browser_inspect",
            "description": "Gerçek Chromium/Brave tarayıcısında URL'yi açar, JS'i render eder, linkleri/metni okur ve sayfanın ekran görüntüsünü çekip görsel olarak incelemeni sağlar (oyun referansları, ArtStation/Behance/Steam/UI/doküman siteleri için ideal).",
            "parameters": {
                "type": "object",
                "properties": {
                    "url": {"type": "string", "description": "Açılacak http/https URL"},
                    "scroll": {"type": "boolean", "description": "Aşağı kaydırıp daha fazla içerik yükle"},
                    "wait_ms": {"type": "integer", "description": "JS yüklenmesi için bekleme (ms, varsayılan 1800)"},
                },
                "required": ["url"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "capture_screenshot",
            "description": "Kullanıcının o anki Windows ekranının görüntüsünü alır ve görsel olarak incelemeni sağlar. Ekranda ne olduğunu, açık uygulamayı veya UI hatasını görmek istediğinde kullan.",
            "parameters": {
                "type": "object",
                "properties": {"save_name": {"type": "string", "description": "İsteğe bağlı dosya adı"}},
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "inspect_image",
            "description": "Bilgisayardaki bir PNG/JPG/WEBP görsel dosyasını açıp görsel olarak inceler.",
            "parameters": {
                "type": "object",
                "properties": {"path": {"type": "string", "description": "Görsel dosyasının tam yolu"}},
                "required": ["path"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "generate_concept_image",
            "description": "Silah, karakter, obje veya sahne için konsept art veya 3D render önizleme görseli üretir ve sohbette kullanıcıya gösterecek URL döndürür.",
            "parameters": {
                "type": "object",
                "properties": {
                    "prompt": {"type": "string", "description": "İngilizce detaylı görsel tarifi"},
                    "title": {"type": "string", "description": "Görselin altında görünecek kısa başlık"},
                    "mode": {"type": "string", "enum": ["concept", "3d_render"], "description": "concept=2D konsept art, 3d_render=3D stüdyo render"},
                },
                "required": ["prompt", "title"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "submit_for_approval",
            "description": "Hazırlanan tasarımları ve faz/görev planını sohbet içine tıklanabilir ONAY TUŞU ile sunar. Kullanıcı onayladığında iş otomatik Görev Merkezine gider ve ajanlar sonuçları bu sohbete raporlar.",
            "parameters": {
                "type": "object",
                "properties": {
                    "project": {"type": "string", "description": "Hangi oyun veya proje için olduğu (örn: MechForge, Another One, BrainZ)"},
                    "title": {"type": "string"},
                    "summary": {"type": "string"},
                    "phases": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "name": {"type": "string"},
                                "tasks": {
                                    "type": "array",
                                    "items": {
                                        "type": "object",
                                        "properties": {
                                            "title": {"type": "string"},
                                            "agent": {"type": "string"},
                                            "detail": {"type": "string"},
                                        },
                                        "required": ["title", "agent", "detail"],
                                    },
                                },
                            },
                            "required": ["name", "tasks"],
                        },
                    },
                },
                "required": ["title", "summary", "phases"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "install_local_app",
            "description": "Önerilen ücretsiz yerel (local) ses, görsel, 3D veya LLM uygulamasını indirir/kurar, durumunu kontrol eder veya başlatır.",
            "parameters": {
                "type": "object",
                "properties": {
                    "app_id": {
                        "type": "string",
                        "description": "Uygulama ID: kokoro-fastapi, piper-tts, chatterbox-tts, alltalk-tts, rvc-webui, audacity, fooocus, comfyui, sd-forge, ollama, lm-studio, blender, godot",
                    },
                    "action": {
                        "type": "string",
                        "enum": ["install", "status", "launch"],
                        "description": "Yapılacak işlem (varsayılan: install)",
                    },
                },
                "required": ["app_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "prism_download",
            "description": "Prism Download Manager (prism-native-host) üzerinden büyük dosyaları/modelleri kuyruğa ekler, listeler, duraklatır veya hız limiti koyar.",
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {
                        "type": "string",
                        "enum": ["add", "list", "pause", "limit", "status"],
                        "description": "Yapılacak işlem",
                    },
                    "url": {"type": "string", "description": "İndirilecek URL veya magnet bağlantısı (add için)"},
                    "wait": {"type": "boolean", "description": "İndirme bitene kadar bekle (add için)"},
                    "limit": {"type": "string", "description": "Hız limiti (örn: 5M, 500K; limit için)"},
                },
                "required": ["action"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "git_worktree",
            "description": "Orca tarzı izole git worktree dalları oluşturur, listeler, diff alır veya temizler (paralel kodlama görevlerini birbirinden izole etmek için).",
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {
                        "type": "string",
                        "enum": ["create", "list", "diff", "remove"],
                        "description": "Worktree işlemi",
                    },
                    "name": {"type": "string", "description": "Worktree/dal kısa adı (örn: task-ui)"},
                    "repo_path": {"type": "string", "description": "Git repo yolu (varsayılan: EverythingStudio kökü)"},
                },
                "required": ["action"],
            },
        },
    },
]

LOCAL_APPS_DIR = os.path.join(BASE_DIR, r"LocalApps")
LOCAL_SKILLS_DIR = os.path.join(BASE_DIR, r"Skills")
_INSTALL_JOBS = {}
_INSTALL_LOCK = threading.Lock()

LOCAL_APP_CATALOG = [
    {
        "id": "kokoro-fastapi",
        "name": "Kokoro-FastAPI (TTS)",
        "category": "audio",
        "categoryLabel": "Ses & TTS",
        "icon": "🎙️",
        "badge": "Önerilen",
        "desc": "Açık kaynak, ultra hızlı OpenAI-uyumlu (/v1/audio/speech) yerel seslendirme ve TTS API sunucusu.",
        "requirements": "82M model · CPU veya NVIDIA CUDA",
        "chips": ["NVIDIA", "CPU", "API :8880"],
        "port": 8880,
        "webUrl": "http://127.0.0.1:8880/web",
        "repoUrl": "https://github.com/remsky/Kokoro-FastAPI",
        "installType": "git",
        "gitUrl": "https://github.com/remsky/Kokoro-FastAPI.git",
        "dirName": "Kokoro-FastAPI",
        "launchCmd": ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", os.path.join(BASE_DIR, r"LocalApps\Kokoro-FastAPI\start-cpu.ps1")],
    },
    {
        "id": "piper-tts",
        "name": "Piper TTS (Hafif Ses)",
        "category": "audio",
        "categoryLabel": "Ses & TTS",
        "icon": "🔊",
        "badge": "Çok Hafif",
        "desc": "CPU dostu, düşük RAM tüketen hızlı yerel nöral metin-okuma (ONNX) motoru ve HTTP sunucusu.",
        "requirements": "CPU · ~150 MB RAM",
        "chips": ["CPU", "pip", "Port :5000"],
        "port": 5000,
        "webUrl": "http://127.0.0.1:5000",
        "repoUrl": "https://github.com/OHF-Voice/piper1-gpl",
        "installType": "pip",
        "pipPkg": "piper-tts[http]",
        "pipCheck": "piper-tts",
    },
    {
        "id": "chatterbox-tts",
        "name": "Chatterbox TTS",
        "category": "audio",
        "categoryLabel": "Ses & TTS",
        "icon": "🗣️",
        "badge": "Ses Klonlama",
        "desc": "Resemble AI tarafından geliştirilen MIT lisanslı, sıfır-örnek ses klonlama ve duygu kontrollü yerel TTS.",
        "requirements": "0.5B · CUDA veya CPU",
        "chips": ["NVIDIA", "CPU", "MIT"],
        "port": 0,
        "repoUrl": "https://github.com/resemble-ai/chatterbox",
        "installType": "pip",
        "pipPkg": "chatterbox-tts",
        "pipCheck": "chatterbox-tts",
    },
    {
        "id": "alltalk-tts",
        "name": "AllTalk TTS v2",
        "category": "audio",
        "categoryLabel": "Ses & TTS",
        "icon": "🎧",
        "badge": "Stüdyo TTS",
        "desc": "Çoklu ses motoru, ince ayar ve Gradio arayüzü sunan yerel TTS ve karakter seslendirme paketi.",
        "requirements": "~10 GB Disk · NVIDIA / CPU",
        "chips": ["NVIDIA", "CPU", "Port :7851"],
        "port": 7851,
        "webUrl": "http://127.0.0.1:7852",
        "repoUrl": "https://github.com/erew123/alltalk_tts",
        "installType": "git",
        "gitUrl": "https://github.com/erew123/alltalk_tts.git",
        "gitBranch": "alltalkbeta",
        "dirName": "alltalk_tts",
    },
    {
        "id": "rvc-webui",
        "name": "RVC WebUI (Ses Dönüştürme)",
        "category": "audio",
        "categoryLabel": "Ses & TTS",
        "icon": "🎛️",
        "badge": "Voice Changer",
        "desc": "Gerçek zamanlı ve toplu yapay zeka ses dönüştürme (Retrieval-based Voice Conversion) paketi.",
        "requirements": "4 GB+ VRAM · NVIDIA",
        "chips": ["NVIDIA", "Portable .7z", "Port :7897"],
        "port": 7897,
        "webUrl": "http://127.0.0.1:7897",
        "repoUrl": "https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI",
        "installType": "archive",
        "archiveUrl": "https://huggingface.co/lj1995/VoiceConversionWebUI/resolve/main/RVC20260718Nvidia.7z",
        "dirName": "RVC-WebUI",
    },
    {
        "id": "audacity",
        "name": "Audacity",
        "category": "audio",
        "categoryLabel": "Ses & TTS",
        "icon": "🎼",
        "badge": "Ücretsiz DAW",
        "desc": "Oyun içi ses efektlerini kırpma, temizleme ve mastering için açık kaynaklı masaüstü ses editörü.",
        "requirements": "CPU · ~120 MB Disk",
        "chips": ["Windows", "Winget", "Ücretsiz"],
        "port": 0,
        "repoUrl": "https://www.audacityteam.org/download/windows/",
        "installType": "winget",
        "wingetId": "Audacity.Audacity",
        "exePaths": [
            r"C:\Program Files\Audacity 4\bin\Audacity4.exe",
            r"C:\Program Files\Audacity\Audacity.exe",
            r"C:\Program Files (x86)\Audacity\Audacity.exe",
        ],
    },
    {
        "id": "fooocus",
        "name": "Fooocus (SDXL Görsel)",
        "category": "image",
        "categoryLabel": "Görsel Üretim",
        "icon": "🎨",
        "badge": "En Kolay",
        "desc": "Midjourney tarzında sade, yüksek kaliteli yerel SDXL görsel ve konsept sanat üreticisi.",
        "requirements": "4 GB+ NVIDIA VRAM · 8 GB RAM",
        "chips": ["NVIDIA", "Portable .7z", "Port :7865"],
        "port": 7865,
        "webUrl": "http://127.0.0.1:7865",
        "repoUrl": "https://github.com/lllyasviel/Fooocus",
        "installType": "archive",
        "archiveUrl": "https://github.com/lllyasviel/Fooocus/releases/download/v2.5.0/Fooocus_win64_2-5-0.7z",
        "dirName": "Fooocus",
        "extraDirs": [r"D:\Fooocus"],
    },
    {
        "id": "swarmui",
        "name": "SwarmUI (FLUX / Qwen-Image / ComfyUI)",
        "category": "image",
        "categoryLabel": "Görsel Üretim",
        "icon": "🐝",
        "badge": "Önerilen 4/4",
        "desc": "Arkada ComfyUI gücü, önde sade arayüz. FLUX, Qwen-Image ve 4'lü grid üretimi için yerel GPU dostu.",
        "requirements": "6 GB+ NVIDIA VRAM · .NET 8 · Git",
        "chips": ["FLUX", "Qwen-Image", "Port :7801"],
        "port": 7801,
        "webUrl": "http://127.0.0.1:7801",
        "repoUrl": "https://github.com/mcmonkeyprojects/SwarmUI",
        "installType": "git",
        "gitUrl": "https://github.com/mcmonkeyprojects/SwarmUI.git",
        "dirName": "SwarmUI",
        "launchScript": "launch-windows.bat",
    },
    {
        "id": "comfyui",
        "name": "ComfyUI (Node Görsel)",
        "category": "image",
        "categoryLabel": "Görsel Üretim",
        "icon": "🧩",
        "badge": "Pro İş Akışı",
        "desc": "Düğüm tabanlı, API destekli en güçlü yerel Stable Diffusion / Flux / Video üretim stüdyosu.",
        "requirements": "4 GB+ VRAM · 8 GB RAM",
        "chips": ["NVIDIA", "Portable .7z", "Port :8188"],
        "port": 8188,
        "webUrl": "http://127.0.0.1:8188",
        "repoUrl": "https://github.com/Comfy-Org/ComfyUI",
        "installType": "archive",
        "archiveUrl": "https://github.com/Comfy-Org/ComfyUI/releases/latest/download/ComfyUI_windows_portable_nvidia.7z",
        "dirName": "ComfyUI",
        "extraDirs": [r"D:\ComfyUI"],
    },
    {
        "id": "sd-forge",
        "name": "SD WebUI Forge",
        "category": "image",
        "categoryLabel": "Görsel Üretim",
        "icon": "🔥",
        "badge": "Düşük VRAM",
        "desc": "Flux ve SDXL modellerini düşük VRAM ile hızlı çalıştırmak için optimize edilmiş WebUI.",
        "requirements": "4 GB+ NVIDIA VRAM",
        "chips": ["NVIDIA", "Portable .7z", "Port :7860"],
        "port": 7860,
        "webUrl": "http://127.0.0.1:7860",
        "repoUrl": "https://github.com/lllyasviel/stable-diffusion-webui-forge",
        "installType": "archive",
        "archiveUrl": "https://github.com/lllyasviel/stable-diffusion-webui-forge/releases/download/latest/webui_forge_cu121_torch231.7z",
        "dirName": "SD-WebUI-Forge",
    },
    {
        "id": "zero123pp",
        "name": "Zero123++ (4/4 Çoklu Açı)",
        "category": "image",
        "categoryLabel": "Görsel Üretim",
        "icon": "🧭",
        "badge": "Modly 4/4 Önerilen",
        "desc": "Tek bir ön görselden birebir geometrik tutarlılıkla 4/6 açılı ortografik multiview görsel üretir (Modly 3D için ideal).",
        "requirements": "6 GB+ NVIDIA VRAM · Python",
        "chips": ["4/4 Multiview", "Modly", "Yerel"],
        "port": 0,
        "repoUrl": "https://github.com/SUDO-AI-3D/zero123plus",
        "installType": "git",
        "gitUrl": "https://github.com/SUDO-AI-3D/zero123plus.git",
        "dirName": "Zero123Plus",
    },
    {
        "id": "mv-adapter",
        "name": "MV-Adapter (SDXL/Flux 4/4)",
        "category": "image",
        "categoryLabel": "Görsel Üretim",
        "icon": "🧊",
        "badge": "4/4 Ortografik",
        "desc": "SDXL ve Flux üzerinde doğrudan Front/Back/Left/Right tutarlı 4/4 turnaround görselleri üreten multiview adaptörü.",
        "requirements": "8 GB+ NVIDIA VRAM · Python",
        "chips": ["4/4 Turnaround", "SDXL", "Yerel"],
        "port": 0,
        "repoUrl": "https://github.com/huanngzh/MV-Adapter",
        "installType": "git",
        "gitUrl": "https://github.com/huanngzh/MV-Adapter.git",
        "dirName": "MV-Adapter",
    },
    {
        "id": "era3d",
        "name": "Era3D (Yüksek Çizgi 4/4)",
        "category": "image",
        "categoryLabel": "Görsel Üretim",
        "icon": "✨",
        "badge": "Normal + RGB 4/4",
        "desc": "Tek görselden yüksek çözünürlüklü çok açılı RGB + Normal haritası üreterek 3D mesh kalitesini katlar.",
        "requirements": "8 GB+ NVIDIA VRAM · Python",
        "chips": ["Multiview", "Normal Map", "3D"],
        "port": 0,
        "repoUrl": "https://github.com/pengHTYX/Era3D",
        "installType": "git",
        "gitUrl": "https://github.com/pengHTYX/Era3D.git",
        "dirName": "Era3D",
    },
    {
        "id": "invokeai",
        "name": "InvokeAI (Profesyonel Tuval)",
        "category": "image",
        "categoryLabel": "Görsel Üretim",
        "icon": "🎨",
        "badge": "Katmanlı Tuval",
        "desc": "Katmanlı inpainting, ControlNet ve temiz sanatçı arayüzüyle yerel Flux/SDXL görsel üretim stüdyosu.",
        "requirements": "6 GB+ NVIDIA VRAM · pip",
        "chips": ["Canvas", "ControlNet", "Port :9090"],
        "port": 9090,
        "webUrl": "http://127.0.0.1:9090",
        "repoUrl": "https://github.com/invoke-ai/InvokeAI",
        "installType": "pip",
        "pipPkg": "invokeai",
        "pipCheck": "invokeai",
    },
    {
        "id": "ollama",
        "name": "Ollama (Yerel LLM)",
        "category": "llm",
        "categoryLabel": "Yerel LLM",
        "icon": "🦙",
        "badge": "Tek Tık",
        "desc": "Llama, Qwen, DeepSeek ve Mistral modellerini tek komutla yerel olarak çalıştıran API sunucusu.",
        "requirements": "NVIDIA / AMD / CPU · Port :11434",
        "chips": ["NVIDIA", "AMD", "CPU", "Winget"],
        "port": 11434,
        "webUrl": "http://127.0.0.1:11434",
        "repoUrl": "https://ollama.com/download/windows",
        "installType": "winget",
        "wingetId": "Ollama.Ollama",
        "whichCmd": "ollama",
        "exePaths": [os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs", "Ollama", "ollama app.exe")],
    },
    {
        "id": "lm-studio",
        "name": "LM Studio",
        "category": "llm",
        "categoryLabel": "Yerel LLM",
        "icon": "🧠",
        "badge": "Görsel Arayüz",
        "desc": "GGUF modellerini tarayıp indiren ve OpenAI-uyumlu yerel API sunan masaüstü LLM stüdyosu.",
        "requirements": "GPU veya RAM · Port :1234",
        "chips": ["NVIDIA", "AMD", "CPU", "Winget"],
        "port": 1234,
        "webUrl": "http://127.0.0.1:1234",
        "repoUrl": "https://lmstudio.ai/download",
        "installType": "winget",
        "wingetId": "ElementLabs.LMStudio",
        "exePaths": [os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs", "LM Studio", "LM Studio.exe")],
    },
    {
        "id": "blender",
        "name": "Blender",
        "category": "3d",
        "categoryLabel": "3D & Motor",
        "icon": "🧊",
        "badge": "3D Stüdyo",
        "desc": "Ücretsiz açık kaynaklı 3D modelleme, rig, animasyon ve render motoru (MCP entegrasyonlu).",
        "requirements": "64-bit Windows · GPU opsiyonel",
        "chips": ["Windows", "Winget", "Port :9876"],
        "port": 9876,
        "repoUrl": "https://www.blender.org/",
        "installType": "winget",
        "wingetId": "BlenderFoundation.Blender",
    },
    {
        "id": "godot",
        "name": "Godot Engine",
        "category": "3d",
        "categoryLabel": "3D & Motor",
        "icon": "🕹️",
        "badge": "Oyun Motoru",
        "desc": "Hafif, tamamen ücretsiz ve açık kaynaklı 2D/3D oyun motoru.",
        "requirements": "Vulkan 1.0 veya OpenGL 3.3",
        "chips": ["Windows", "Winget", "MIT"],
        "port": 0,
        "repoUrl": "https://godotengine.org/download/windows/",
        "installType": "winget",
        "wingetId": "GodotEngine.GodotEngine",
        "whichCmd": "godot",
        "exePaths": [
            os.path.join(os.environ.get("LOCALAPPDATA", ""), "Microsoft", "WinGet", "Packages", "GodotEngine.GodotEngine_Microsoft.Winget.Source_8wekyb3d8bbwe", "godot.exe"),
            os.path.join(os.environ.get("LOCALAPPDATA", ""), "Microsoft", "WinGet", "Links", "godot.exe"),
        ],
    },
    {
        "id": "prism",
        "name": "Prism Download Manager",
        "category": "llm",
        "categoryLabel": "Araç & İndirme",
        "icon": "⬇️",
        "badge": "AI / MCP",
        "desc": "AI ajanlarının büyük model ve asset dosyalarını kuyruğa ekleyip yönetebildiği (CLI + MCP destekli) açık kaynaklı indirme yöneticisi.",
        "requirements": "Windows · CLI & MCP (v1.3.0+)",
        "chips": ["MCP", "CLI", "Açık Kaynak"],
        "port": 0,
        "repoUrl": "https://github.com/FortoGraphy/prism-download-manager/releases",
        "installType": "archive",
        "archiveUrl": "https://github.com/FortoGraphy/prism-download-manager/releases/download/v1.4.2/Prism-1.4.2-windows-x64-portable.zip",
        "dirName": "Prism",
        "whichCmd": "prism-native-host",
        "exePaths": [
            os.path.join(LOCAL_APPS_DIR, "Prism", "prism-native-host.exe"),
            os.path.join(os.environ.get("LOCALAPPDATA", ""), "Prism", "prism-native-host.exe"),
            os.path.join(os.environ.get("ProgramFiles", r"C:\Program Files"), "Prism Download Manager", "prism-native-host.exe"),
        ],
    },
    {
        "id": "voicestudio",
        "name": "VoiceStudio (Local ElevenLabs)",
        "category": "audio",
        "categoryLabel": "Ses & TTS",
        "icon": "🎛️",
        "badge": "646 Dil",
        "desc": "Açık kaynaklı yerel ElevenLabs alternatifi: ses klonlama, ses tasarımı, dublaj, transkripsiyon ve sesli kitap üretimi.",
        "requirements": "Python / GPU önerilir · Yerel çalışma",
        "chips": ["Ses Klonlama", "Dublaj", "646 Dil"],
        "port": 0,
        "repoUrl": "https://github.com/debpalash/VoiceStudio",
        "installType": "git",
        "gitUrl": "https://github.com/debpalash/VoiceStudio.git",
        "dirName": "VoiceStudio",
    },
    {
        "id": "artex",
        "name": "ARTEX (AI Güvenlik / Pentest)",
        "category": "llm",
        "categoryLabel": "Güvenlik & QA",
        "icon": "🛡️",
        "badge": "AGPL-3.0",
        "desc": "Çoklu ajan destekli otonom güvenlik ve sızma testi (pentest) sistemi; her bulguyu HTTP trafiği kanıtıyla raporlar.",
        "requirements": "Go / Docker · Yerel veya sunucu",
        "chips": ["Güvenlik", "Pentest", "Go"],
        "port": 0,
        "repoUrl": "https://github.com/BaaRai/ARTEX",
        "installType": "git",
        "gitUrl": "https://github.com/BaaRai/ARTEX.git",
        "dirName": "ARTEX",
    },
    {
        "id": "rtk",
        "name": "RTK (Rust Token Killer)",
        "category": "llm",
        "categoryLabel": "Araç & İndirme",
        "icon": "⚡",
        "badge": "CLI Proxy",
        "desc": "Terminal çıktılarındaki (git, cargo, npm vb.) gereksiz gürültüyü kırpıp AI ajanlarına %60–90 daha az token ileten hızlı Rust CLI proxy.",
        "requirements": "Rust / Cargo veya binary · CLI",
        "chips": ["Token Tasarrufu", "Rust", "CLI"],
        "port": 0,
        "repoUrl": "https://github.com/rtk-ai/rtk",
        "installType": "git",
        "gitUrl": "https://github.com/rtk-ai/rtk.git",
        "dirName": "rtk",
        "whichCmd": "rtk",
    },
    {
        "id": "openrig",
        "name": "OpenRig (Çoklu Ajan Orkestrasyon)",
        "category": "llm",
        "categoryLabel": "Ajan & Orkestrasyon",
        "icon": "🏗️",
        "badge": "Multi-Agent",
        "desc": "Kodlama ajanlarını deklaratif topoloji dosyaları, SQLite durumu ve görev kuyruklarıyla kalıcı takımlar halinde koordine eden orkestrasyon platformu.",
        "requirements": "tmux / Linux-WSL · SQLite",
        "chips": ["Orkestrasyon", "Multi-Agent", "Topoloji"],
        "port": 0,
        "repoUrl": "https://github.com/mvschwarz/openrig",
        "installType": "git",
        "gitUrl": "https://github.com/mvschwarz/openrig.git",
        "dirName": "openrig",
    },
    {
        "id": "deeptutor",
        "name": "DeepTutor (Kişisel AI Öğretmen)",
        "category": "llm",
        "categoryLabel": "Eğitim & Araştırma",
        "icon": "🎓",
        "badge": "HKUDS",
        "desc": "PDF, ders kitabı ve makalelerden bilgi tabanı kurarak adım adım problem çözen, sınav hazırlayan ve rehberli öğrenme sunan açık kaynak AI öğretmen.",
        "requirements": "Python 3.10+ · LLM API veya yerel model",
        "chips": ["Eğitim", "RAG", "Kişisel Asistan"],
        "port": 0,
        "repoUrl": "https://github.com/HKUDS/DeepTutor",
        "installType": "git",
        "gitUrl": "https://github.com/HKUDS/DeepTutor.git",
        "dirName": "DeepTutor",
    },
    {
        "id": "academic-research-skills",
        "name": "Academic Research Skills",
        "category": "llm",
        "categoryLabel": "Eğitim & Araştırma",
        "icon": "📚",
        "badge": "Agent Skills",
        "desc": "AI asistanları için derin araştırma, planlama, yazım, çoklu hakem incelemesi (peer review) ve revizyon akışlarını kapsayan akademik skill paketi.",
        "requirements": "AI Coding Agent · Markdown Skills",
        "chips": ["Akademik", "Araştırma", "Skills"],
        "port": 0,
        "repoUrl": "https://github.com/imbad0202/academic-research-skills",
        "installType": "git",
        "gitUrl": "https://github.com/imbad0202/academic-research-skills.git",
        "dirName": "academic-research-skills",
    },
    {
        "id": "minimind",
        "name": "MiniMind (Sıfırdan LLM Eğitimi)",
        "category": "llm",
        "categoryLabel": "Eğitim & Araştırma",
        "icon": "🧠",
        "badge": "PyTorch",
        "desc": "Tüketici GPU'larında saatler içinde sıfırdan küçük LLM (64M–108M parametre; pretraining, SFT, LoRA, MoE) eğitmeyi öğreten hafif açık kaynak proje.",
        "requirements": "Python / PyTorch · GPU önerilir",
        "chips": ["LLM Eğitimi", "LoRA", "MoE"],
        "port": 0,
        "repoUrl": "https://github.com/jingyaogong/minimind",
        "installType": "git",
        "gitUrl": "https://github.com/jingyaogong/minimind.git",
        "dirName": "minimind",
    },
    {
        "id": "invidious",
        "name": "Invidious (Gizlilik Odaklı YouTube)",
        "category": "llm",
        "categoryLabel": "Araç & İndirme",
        "icon": "📺",
        "badge": "Crystal",
        "desc": "Reklamsız, takipçisiz, Google hesabı ve resmi YouTube API'si gerektirmeyen açık kaynak alternatif YouTube ön yüzü.",
        "requirements": "Docker / Crystal · PostgreSQL",
        "chips": ["YouTube", "Gizlilik", "Self-Hosted"],
        "port": 3000,
        "repoUrl": "https://github.com/iv-org/invidious",
        "installType": "git",
        "gitUrl": "https://github.com/iv-org/invidious.git",
        "dirName": "invidious",
    },
    {
        "id": "graphify",
        "name": "Graphify (SKILL.md)",
        "kind": "skill",
        "category": "llm",
        "categoryLabel": "Ajan Yetenekleri (SKILL.md)",
        "icon": "🕸️",
        "badge": "SKILL.md",
        "desc": "Kod tabanını, dokümanları ve ilişkileri kalıcı bilgi grafiğine (knowledge graph) dönüştürüp sorgulama yeteneği ekler.",
        "requirements": "Markdown Skill · Yerel/Global SKILL.md",
        "chips": ["SKILL.md", "Knowledge Graph", "Kod Analizi"],
        "port": 0,
        "repoUrl": "https://github.com/safishamsi/graphify",
        "installType": "skill",
        "dirName": "graphify",
        "skillSource": os.path.join(os.path.expanduser("~"), r".gemini\config\skills\graphify\SKILL.md"),
    },
    # --- AI Ajan SKILL.md Paketleri ---
    {
        "id": "handoff-skill",
        "name": "Handoff (SKILL.md)",
        "kind": "skill",
        "category": "llm",
        "categoryLabel": "Ajan Yetenekleri (SKILL.md)",
        "icon": "📋",
        "badge": "SKILL.md",
        "desc": "Uzun sohbetlerde bağlam dolduğunda 6 başlıklı handoff.md devir teslim dosyası üreterek sıfır kayıpla devam ettirir.",
        "requirements": "Markdown Skill",
        "chips": ["SKILL.md", "Devir Teslim", "Context"],
        "port": 0,
        "installType": "skill",
        "dirName": "handoff",
        "skillSource": os.path.join(os.path.expanduser("~"), r".gemini\config\skills\handoff\SKILL.md"),
    },
    {
        "id": "planning-and-research",
        "name": "Planning & Research (SKILL.md)",
        "kind": "skill",
        "category": "llm",
        "categoryLabel": "Ajan Yetenekleri (SKILL.md)",
        "icon": "🗺️",
        "badge": "SKILL.md",
        "desc": "Çok fazlı araştırma, teknik mimari tasarım, yol haritası çıkarma ve prompt mühendisliği iş akışı.",
        "requirements": "Markdown Skill",
        "chips": ["SKILL.md", "Planlama", "Mimari"],
        "port": 0,
        "installType": "skill",
        "dirName": "planning-and-research",
        "skillSource": os.path.join(os.path.expanduser("~"), r".gemini\config\skills\planning-and-research\SKILL.md"),
    },
    {
        "id": "impeccable-ui",
        "name": "Impeccable UI (SKILL.md)",
        "kind": "skill",
        "category": "image",
        "categoryLabel": "Ajan Yetenekleri (SKILL.md)",
        "icon": "✨",
        "badge": "SKILL.md",
        "desc": "Frontend UI/UX tasarım, hiyerarşi, tipografi, renk, animasyon ve erişilebilirlik denetim yeteneği.",
        "requirements": "Markdown Skill",
        "chips": ["SKILL.md", "UI/UX", "Tasarım"],
        "port": 0,
        "installType": "skill",
        "dirName": "impeccable",
        "skillSource": os.path.join(os.path.expanduser("~"), r".gemini\config\skills\impeccable\SKILL.md"),
    },
    {
        "id": "deep-research-skill",
        "name": "Deep Research (SKILL.md)",
        "kind": "skill",
        "category": "llm",
        "categoryLabel": "Ajan Yetenekleri (SKILL.md)",
        "icon": "🔬",
        "badge": "SKILL.md",
        "desc": "Çok kaynaklı doğrulama, literatür taraması, karşılaştırmalı sentez ve yapılandırılmış rapor üretimi.",
        "requirements": "Markdown Skill",
        "chips": ["SKILL.md", "Araştırma", "Sentez"],
        "port": 0,
        "installType": "skill",
        "dirName": "deep-research",
        "skillSource": os.path.join(os.path.expanduser("~"), r".gemini\config\skills\deep-research\SKILL.md"),
    },
    {
        "id": "awesome-design-md",
        "name": "Awesome Design.md (SKILL.md)",
        "kind": "skill",
        "category": "image",
        "categoryLabel": "Ajan Yetenekleri (SKILL.md)",
        "icon": "🎨",
        "badge": "SKILL.md",
        "desc": "134 popüler marka tasarım sistemi referansı ile tutarlı renk paleti, tipografi ve boşluk kuralları.",
        "requirements": "Markdown Skill",
        "chips": ["SKILL.md", "Design System", "Tema"],
        "port": 0,
        "installType": "skill",
        "dirName": "awesome-design-md",
        "skillSource": os.path.join(os.path.expanduser("~"), r".gemini\config\skills\awesome-design-md\SKILL.md"),
    },
    # --- Python AI / Medya / Kod / Otomasyon Araçları ---
    {
        "id": "edge-tts",
        "name": "Edge-TTS (Ücretsiz Doğal Ses)",
        "category": "audio",
        "categoryLabel": "Ses & TTS",
        "icon": "🗣️",
        "badge": "Hafif TTS",
        "desc": "GPU gerektirmeden doğal Türkçe/İngilizce nöral seslendirme üreten hızlı Python TTS aracı.",
        "requirements": "Python pip · İnternet",
        "chips": ["Türkçe", "TTS", "GPU Gerekmez"],
        "port": 0,
        "repoUrl": "https://github.com/rany2/edge-tts",
        "installType": "pip",
        "pipPkg": "edge-tts",
        "pipCheck": "edge-tts",
    },
    {
        "id": "faster-whisper",
        "name": "Faster-Whisper Large-v3-Turbo (Yerel STT)",
        "category": "audio",
        "categoryLabel": "Ses & TTS",
        "icon": "🎙️",
        "badge": "Türkçe Önerilen",
        "desc": "Whisper large-v3-turbo ile Türkçe ek, argo ve hızlı konuşmayı çok yüksek doğrulukla yerel olarak metne dönüştürür.",
        "requirements": "Python pip · GPU/CPU",
        "chips": ["STT", "Large-v3-Turbo", "Türkçe"],
        "port": 0,
        "repoUrl": "https://github.com/SYSTRAN/faster-whisper",
        "installType": "pip",
        "pipPkg": "faster-whisper",
        "pipCheck": "faster-whisper",
    },
    {
        "id": "silero-vad",
        "name": "Silero VAD v5 (Akıllı Ses Algılama)",
        "category": "audio",
        "categoryLabel": "Ses & TTS",
        "icon": "📡",
        "badge": "Düşük Gecikme",
        "desc": "Arka plan gürültüsünü filtreleyip konuşma başlangıcını ve bitişini milisaniye hassasiyetinde algılar (söz kesme destekli).",
        "requirements": "Python pip · CPU (<50 MB)",
        "chips": ["VAD", "Gürültü Filtresi", "Yerel"],
        "port": 0,
        "repoUrl": "https://github.com/snakers4/silero-vad",
        "installType": "pip",
        "pipPkg": "silero-vad",
        "pipCheck": "silero-vad",
    },
    {
        "id": "pocket-tts-tr",
        "name": "Pocket-TTS Turkish (Hızlı Yerel Ses)",
        "category": "audio",
        "categoryLabel": "Ses & TTS",
        "icon": "🔊",
        "badge": "Ultra Hızlı TR",
        "desc": "CPU üzerinde bile gerçek zamandan hızlı çalışan, düşük gecikmeli doğal Türkçe yerel metin-okuma motoru.",
        "requirements": "Python pip · CPU/GPU",
        "chips": ["TTS", "Türkçe", "Düşük Gecikme"],
        "port": 0,
        "repoUrl": "https://github.com/kyutai-labs/pocket-tts",
        "installType": "pip",
        "pipPkg": "pocket-tts",
        "pipCheck": "pocket-tts",
    },
    {
        "id": "fish-speech",
        "name": "Fish Speech (Duygulu Yerel TTS)",
        "category": "audio",
        "categoryLabel": "Ses & TTS",
        "icon": "🎙️",
        "badge": "Ses Klonlama",
        "desc": "Çok dilli, doğal tonlamalı ve sıfır-örnek ses klonlama destekli yeni nesil yerel sinirsel TTS motoru.",
        "requirements": "GPU 4+ GB VRAM",
        "chips": ["TTS", "Ses Klonlama", "GPU"],
        "port": 0,
        "repoUrl": "https://github.com/fishaudio/fish-speech",
        "installType": "pip",
        "pipPkg": "fish-speech",
        "pipCheck": "fish-speech",
    },
    {
        "id": "yt-dlp",
        "name": "yt-dlp (Medya İndirici)",
        "category": "audio",
        "categoryLabel": "Araç & İndirme",
        "icon": "📥",
        "badge": "CLI Aracı",
        "desc": "Referans video, ses efekti ve eğitim içeriklerini yüksek kalitede indirmek için standart CLI aracı.",
        "requirements": "Python pip",
        "chips": ["Video", "Ses", "CLI"],
        "port": 0,
        "repoUrl": "https://github.com/yt-dlp/yt-dlp",
        "installType": "pip",
        "pipPkg": "yt-dlp",
        "pipCheck": "yt-dlp",
    },
    {
        "id": "pillow",
        "name": "Pillow (Görsel İşleme)",
        "category": "image",
        "categoryLabel": "Görsel Üretim",
        "icon": "🖼️",
        "badge": "Python LIB",
        "desc": "Texture boyutlandırma, sprite kesme, ikon dönüştürme ve görsel optimizasyon için temel kütüphane.",
        "requirements": "Python pip",
        "chips": ["Texture", "Sprite", "PNG/WebP"],
        "port": 0,
        "repoUrl": "https://python-pillow.org/",
        "installType": "pip",
        "pipPkg": "Pillow",
        "pipCheck": "pillow",
    },
    {
        "id": "rembg",
        "name": "Rembg (Arka Plan Silici)",
        "category": "image",
        "categoryLabel": "Görsel Üretim",
        "icon": "✂️",
        "badge": "AI Cutout",
        "desc": "Konsept çizimleri, eşya ve karakter görsellerinin arka planını otomatik temizleyip şeffaf PNG üretir.",
        "requirements": "Python pip · ONNX",
        "chips": ["BG Remove", "Sprite", "PNG"],
        "port": 0,
        "repoUrl": "https://github.com/danielgatis/rembg",
        "installType": "pip",
        "pipPkg": "rembg",
        "pipCheck": "rembg",
    },
    {
        "id": "trimesh",
        "name": "Trimesh (3D Mesh Analiz)",
        "category": "3d",
        "categoryLabel": "3D & Motor",
        "icon": "📐",
        "badge": "GLB/OBJ/STL",
        "desc": "3D modellerde üçgen sayısı, bounding box, normaller ve GLB/OBJ/STL dönüşümlerini kodla denetler.",
        "requirements": "Python pip",
        "chips": ["3D", "GLB", "Geometri"],
        "port": 0,
        "repoUrl": "https://github.com/mikedh/trimesh",
        "installType": "pip",
        "pipPkg": "trimesh",
        "pipCheck": "trimesh",
    },
    {
        "id": "pytest",
        "name": "Pytest (Otomatik Test)",
        "category": "llm",
        "categoryLabel": "Geliştirme & QA",
        "icon": "🧪",
        "badge": "Test",
        "desc": "Ajanların ve stüdyo scriptlerinin birim/entegrasyon testlerini çalıştırıp raporlamasını sağlar.",
        "requirements": "Python pip",
        "chips": ["QA", "Unit Test", "Python"],
        "port": 0,
        "repoUrl": "https://docs.pytest.org/",
        "installType": "pip",
        "pipPkg": "pytest",
        "pipCheck": "pytest",
    },
    {
        "id": "ruff",
        "name": "Ruff (Hızlı Linter/Formatter)",
        "category": "llm",
        "categoryLabel": "Geliştirme & QA",
        "icon": "⚡",
        "badge": "Rust CLI",
        "desc": "Python kodunda stil, bug ve kullanılmayan import denetimini milisaniyeler içinde yapar.",
        "requirements": "Python pip",
        "chips": ["Linter", "Formatter", "QA"],
        "port": 0,
        "repoUrl": "https://github.com/astral-sh/ruff",
        "installType": "pip",
        "pipPkg": "ruff",
        "pipCheck": "ruff",
    },
    {
        "id": "playwright-py",
        "name": "Playwright (Tarayıcı Otomasyon)",
        "category": "llm",
        "categoryLabel": "Geliştirme & QA",
        "icon": "🎭",
        "badge": "E2E Test",
        "desc": "Web arayüzlerini otomatik test etme, ekran görüntüsü alma ve JS renderlı sayfaları okuma aracı.",
        "requirements": "Python pip",
        "chips": ["Browser", "E2E", "QA"],
        "port": 0,
        "repoUrl": "https://playwright.dev/python/",
        "installType": "pip",
        "pipPkg": "playwright",
        "pipCheck": "playwright",
    },
    {
        "id": "ddgs",
        "name": "DDGS (Ücretsiz Web Arama)",
        "category": "llm",
        "categoryLabel": "Eğitim & Araştırma",
        "icon": "🔎",
        "badge": "API-siz",
        "desc": "API anahtarı gerektirmeden DuckDuckGo üzerinden web, haber ve görsel arama sonuçları getirir.",
        "requirements": "Python pip",
        "chips": ["Search", "API-siz", "Araştırma"],
        "port": 0,
        "repoUrl": "https://github.com/deedy5/ddgs",
        "installType": "pip",
        "pipPkg": "ddgs",
        "pipCheck": "ddgs",
    },
    {
        "id": "uv-pkg",
        "name": "uv (Ultra Hızlı Paket Yöneticisi)",
        "category": "llm",
        "categoryLabel": "Geliştirme & QA",
        "icon": "🚀",
        "badge": "Rust CLI",
        "desc": "pip'e göre 10-100x daha hızlı Python sanal ortam ve bağımlılık kurulum aracı.",
        "requirements": "Python pip",
        "chips": ["Python", "Rust", "Hızlı"],
        "port": 0,
        "repoUrl": "https://github.com/astral-sh/uv",
        "installType": "pip",
        "pipPkg": "uv",
        "pipCheck": "uv",
    },
    {
        "id": "openai-whisper",
        "name": "OpenAI Whisper (Yerel STT)",
        "category": "audio",
        "categoryLabel": "Ses & TTS",
        "icon": "🔊",
        "badge": "PyTorch",
        "desc": "Çok dilli yüksek doğrulukta yerel konuşma tanıma ve altyazı (SRT/VTT) üretim modeli.",
        "requirements": "Python pip · PyTorch",
        "chips": ["STT", "Altyazı", "Çok Dilli"],
        "port": 0,
        "repoUrl": "https://github.com/openai/whisper",
        "installType": "pip",
        "pipPkg": "openai-whisper",
        "pipCheck": "openai-whisper",
    },
    # --- Açık Kaynak Git Araçları & MCP Köprüleri ---
    {
        "id": "promptfoo",
        "name": "Promptfoo (LLM Eval & Test)",
        "category": "llm",
        "categoryLabel": "Geliştirme & QA",
        "icon": "📊",
        "badge": "Eval",
        "desc": "AI ajan promptlarını, model kalitesini ve güvenlik/hallucination risklerini karşılaştırmalı test eder.",
        "requirements": "Node.js / Git",
        "chips": ["LLM Eval", "Test", "QA"],
        "port": 0,
        "repoUrl": "https://github.com/promptfoo/promptfoo",
        "installType": "git",
        "gitUrl": "https://github.com/promptfoo/promptfoo.git",
        "dirName": "promptfoo",
    },
    {
        "id": "gitleaks",
        "name": "Gitleaks (Gizli Anahtar Tarayıcı)",
        "category": "llm",
        "categoryLabel": "Geliştirme & QA",
        "icon": "🛡️",
        "badge": "Güvenlik",
        "desc": "Kod depolarında API key, token ve parola sızıntılarını commit öncesi tespit eden güvenlik aracı.",
        "requirements": "Git / CLI",
        "chips": ["Security", "Secret Scan", "Git"],
        "port": 0,
        "repoUrl": "https://github.com/gitleaks/gitleaks",
        "installType": "git",
        "gitUrl": "https://github.com/gitleaks/gitleaks.git",
        "dirName": "gitleaks",
    },
    {
        "id": "godot-mcp",
        "name": "Godot MCP (Oyun Motoru Köprüsü)",
        "category": "3d",
        "categoryLabel": "3D & Motor",
        "icon": "🔌",
        "badge": "MCP",
        "desc": "AI ajanlarının Godot sahne ağacını, scriptlerini ve editörünü MCP üzerinden yönetmesini sağlar.",
        "requirements": "Godot + Node.js",
        "chips": ["MCP", "Godot", "Oyun Motoru"],
        "port": 0,
        "repoUrl": "https://github.com/Coding-Solo/godot-mcp",
        "installType": "git",
        "gitUrl": "https://github.com/Coding-Solo/godot-mcp.git",
        "dirName": "godot-mcp",
    },
    {
        "id": "blender-mcp",
        "name": "Blender MCP (3D AI Köprüsü)",
        "category": "3d",
        "categoryLabel": "3D & Motor",
        "icon": "🧩",
        "badge": "MCP",
        "desc": "AI ajanlarının Blender içinde sahne, obje, materyal ve export işlemlerini doğrudan yürütmesini sağlar.",
        "requirements": "Blender + Python",
        "chips": ["MCP", "Blender", "3D"],
        "port": 9876,
        "repoUrl": "https://github.com/ahujasid/blender-mcp",
        "installType": "git",
        "gitUrl": "https://github.com/ahujasid/blender-mcp.git",
        "dirName": "blender-mcp",
    },
    {
        "id": "comfyui-manager",
        "name": "ComfyUI Manager (Eklenti Yöneticisi)",
        "category": "image",
        "categoryLabel": "Görsel Üretim",
        "icon": "🧰",
        "badge": "ComfyUI",
        "desc": "ComfyUI için eksik custom node ve modelleri tek tıkla indirip güncellemeyi sağlayan eklenti yöneticisi.",
        "requirements": "ComfyUI",
        "chips": ["ComfyUI", "Nodes", "Otomatik"],
        "port": 0,
        "repoUrl": "https://github.com/ltdrdata/ComfyUI-Manager",
        "installType": "git",
        "gitUrl": "https://github.com/ltdrdata/ComfyUI-Manager.git",
        "dirName": "ComfyUI-Manager",
    },
    # --- Ek AI Ajan SKILL.md Paketleri (Tasarım / Oyun / Kod / 3D / Araştırma) ---
    {
        "id": "hallmark-design",
        "name": "Hallmark Design (SKILL.md)",
        "kind": "skill",
        "category": "image",
        "categoryLabel": "Ajan Yetenekleri (SKILL.md)",
        "icon": "🏛️",
        "badge": "SKILL.md",
        "desc": "AI-şablon gibi durmayan, özgün tipografi ve görsel kimliğe sahip web/uygulama arayüzleri tasarlar.",
        "requirements": "Markdown Skill",
        "chips": ["SKILL.md", "Tasarım", "Web UI"],
        "port": 0,
        "installType": "skill",
        "dirName": "hallmark",
        "skillSource": os.path.join(os.path.expanduser("~"), r".gemini\config\skills\hallmark\SKILL.md"),
    },
    {
        "id": "code-review-skill",
        "name": "Code Review (SKILL.md)",
        "kind": "skill",
        "category": "llm",
        "categoryLabel": "Ajan Yetenekleri (SKILL.md)",
        "icon": "🧐",
        "badge": "SKILL.md",
        "desc": "Kod, PR, güvenlik ve kalite denetimi için yapılandırılmış bulgu ve düzeltme önerisi iş akışı.",
        "requirements": "Markdown Skill",
        "chips": ["SKILL.md", "QA", "Security"],
        "port": 0,
        "installType": "skill",
        "dirName": "code-review",
        "skillSource": os.path.join(os.path.expanduser("~"), r".gemini\config\plugins\coderabbit\skills\code-review\SKILL.md"),
    },
    {
        "id": "context7-docs",
        "name": "Context7 Docs (SKILL.md)",
        "kind": "skill",
        "category": "llm",
        "categoryLabel": "Ajan Yetenekleri (SKILL.md)",
        "icon": "📖",
        "badge": "SKILL.md",
        "desc": "Güncel kütüphane, framework ve API dokümantasyonunu doğrulayarak kod üretme iş akışı.",
        "requirements": "Markdown Skill",
        "chips": ["SKILL.md", "Docs", "API"],
        "port": 0,
        "installType": "skill",
        "dirName": "context7-mcp",
        "skillSource": os.path.join(os.path.expanduser("~"), r".gemini\config\plugins\context7\skills\context7-mcp\SKILL.md"),
    },
    {
        "id": "using-unity-skill",
        "name": "Unity Dev Suite (SKILL.md)",
        "kind": "skill",
        "category": "3d",
        "categoryLabel": "Ajan Yetenekleri (SKILL.md)",
        "icon": "🎮",
        "badge": "SKILL.md",
        "desc": "Unity oyun geliştirme (gameplay, grafik, UI, performans, multiplayer, build) uzmanlık rehberi.",
        "requirements": "Markdown Skill",
        "chips": ["SKILL.md", "Unity", "C#"],
        "port": 0,
        "installType": "skill",
        "dirName": "using-unity",
        "skillSource": os.path.join(os.path.expanduser("~"), r".gemini\config\plugins\unity\skills\using-unity\SKILL.md"),
    },
    {
        "id": "trello-use-skill",
        "name": "Trello Workflow (SKILL.md)",
        "kind": "skill",
        "category": "llm",
        "categoryLabel": "Ajan Yetenekleri (SKILL.md)",
        "icon": "🗂️",
        "badge": "SKILL.md",
        "desc": "Trello panoları, kartlar, kontrol listeleri ve sprint tarihlerini hatasız yönetme kuralları.",
        "requirements": "Markdown Skill",
        "chips": ["SKILL.md", "Trello", "Planlama"],
        "port": 0,
        "installType": "skill",
        "dirName": "trello-use",
        "skillSource": os.path.join(os.path.expanduser("~"), r".gemini\config\plugins\trello\skills\trello-use\SKILL.md"),
    },
    {
        "id": "tripo-3d-skill",
        "name": "Tripo 3D Pipeline (SKILL.md)",
        "kind": "skill",
        "category": "3d",
        "categoryLabel": "Ajan Yetenekleri (SKILL.md)",
        "icon": "🗿",
        "badge": "SKILL.md",
        "desc": "Metin/görselden 3D model üretimi, doku, rig, animasyon ve export iş akışı rehberi.",
        "requirements": "Markdown Skill",
        "chips": ["SKILL.md", "3D", "Rig/Export"],
        "port": 0,
        "installType": "skill",
        "dirName": "tripo-studio-mcp",
        "skillSource": os.path.join(os.path.expanduser("~"), r".gemini\config\plugins\tripo-studio-mcp\skills\tripo-studio-mcp\SKILL.md"),
    },
    {
        "id": "academic-paper-skill",
        "name": "Academic Paper (SKILL.md)",
        "kind": "skill",
        "category": "llm",
        "categoryLabel": "Ajan Yetenekleri (SKILL.md)",
        "icon": "📝",
        "badge": "SKILL.md",
        "desc": "Yapılandırılmış teknik/akademik rapor, alıntı doğrulama ve revizyon yazım hattı.",
        "requirements": "Markdown Skill",
        "chips": ["SKILL.md", "Yazım", "Rapor"],
        "port": 0,
        "installType": "skill",
        "dirName": "academic-paper",
        "skillSource": os.path.join(os.path.expanduser("~"), r".gemini\config\skills\academic-paper\SKILL.md"),
    },
    {
        "id": "academic-reviewer-skill",
        "name": "Multi-Perspective Reviewer (SKILL.md)",
        "kind": "skill",
        "category": "llm",
        "categoryLabel": "Ajan Yetenekleri (SKILL.md)",
        "icon": "⚖️",
        "badge": "SKILL.md",
        "desc": "5 perspektifli eleştirel değerlendirme ve devil's advocate mantık denetimi yeteneği.",
        "requirements": "Markdown Skill",
        "chips": ["SKILL.md", "Eleştiri", "QA"],
        "port": 0,
        "installType": "skill",
        "dirName": "academic-paper-reviewer",
        "skillSource": os.path.join(os.path.expanduser("~"), r".gemini\config\skills\academic-paper-reviewer\SKILL.md"),
    },
    {
        "id": "academic-pipeline-skill",
        "name": "Research Pipeline (SKILL.md)",
        "kind": "skill",
        "category": "llm",
        "categoryLabel": "Ajan Yetenekleri (SKILL.md)",
        "icon": "🔄",
        "badge": "SKILL.md",
        "desc": "Araştırma → yazım → doğrulama → inceleme → revizyon uçtan uca orkestrasyon akışı.",
        "requirements": "Markdown Skill",
        "chips": ["SKILL.md", "Pipeline", "Araştırma"],
        "port": 0,
        "installType": "skill",
        "dirName": "academic-pipeline",
        "skillSource": os.path.join(os.path.expanduser("~"), r".gemini\config\skills\academic-pipeline\SKILL.md"),
    },
    {
        "id": "sr-screener-skill",
        "name": "Systematic Screener (SKILL.md)",
        "kind": "skill",
        "category": "llm",
        "categoryLabel": "Ajan Yetenekleri (SKILL.md)",
        "icon": "🔎",
        "badge": "SKILL.md",
        "desc": "Kaynak ve belgeleri tanımlı kriterlere göre çift aşamalı eleme ve filtreleme protokolü.",
        "requirements": "Markdown Skill",
        "chips": ["SKILL.md", "Eleme", "Araştırma"],
        "port": 0,
        "installType": "skill",
        "dirName": "sr-screener",
        "skillSource": os.path.join(os.path.expanduser("~"), r".gemini\config\skills\sr-screener\SKILL.md"),
    },
]


def _port_open(port):
    if not port:
        return False
    try:
        with socket.create_connection(("127.0.0.1", int(port)), timeout=0.35):
            return True
    except Exception:
        return False


def _is_pip_installed(pkg):
    try:
        import importlib.metadata as ilm
        ilm.distribution(pkg)
        return True
    except Exception:
        return False


def _detect_local_app(app):
    aid = app["id"]
    running = _port_open(app.get("port"))
    installed = False
    install_path = ""
    if aid == "blender":
        p = _resolve_app_path("blender")
        if p:
            installed = True
            install_path = p
        running = running or bool(tool_app_control("status", "blender").get("running"))
    elif app.get("installType") == "skill":
        skill_md = os.path.join(LOCAL_SKILLS_DIR, app.get("dirName") or aid, "SKILL.md")
        if os.path.isfile(skill_md):
            installed = True
            install_path = skill_md
    elif app.get("installType") == "pip":
        installed = _is_pip_installed(app.get("pipCheck") or app.get("pipPkg"))
        install_path = sys.executable if installed else ""
    elif app.get("installType") == "winget":
        wcmd = app.get("whichCmd")
        if wcmd and shutil.which(wcmd):
            installed = True
            install_path = shutil.which(wcmd)
        if not installed:
            for ep in app.get("exePaths") or []:
                if ep and os.path.exists(ep):
                    installed = True
                    install_path = ep
                    break
    else:
        candidates = list(app.get("extraDirs") or [])
        if app.get("dirName"):
            candidates.append(os.path.join(LOCAL_APPS_DIR, app["dirName"]))
        for d in candidates:
            if d and os.path.isdir(d) and os.listdir(d):
                installed = True
                install_path = d
                break
    if running:
        installed = True
    return installed, running, install_path


def _find_skill_md_path(app):
    if not app:
        return ""
    dir_name = app.get("dirName") or app.get("id") or ""
    cands = [
        os.path.join(LOCAL_SKILLS_DIR, dir_name, "SKILL.md"),
        os.path.join(LOCAL_APPS_DIR, dir_name, "SKILL.md"),
    ]
    for p in cands:
        if p and os.path.isfile(p):
            return p
    return ""


def read_skill_markdown(app_id, max_chars=3500):
    app = next((a for a in LOCAL_APP_CATALOG if a["id"] == app_id), None)
    if not app:
        return ""
    p = _find_skill_md_path(app)
    if not p:
        return ""
    try:
        with open(p, "r", encoding="utf-8", errors="replace") as f:
            txt = f.read().strip()
        if len(txt) > max_chars:
            txt = txt[:max_chars].rstrip() + "\n... [SKILL.md kısaltıldı]"
        return txt
    except Exception:
        return ""


_LOCAL_APPS_CACHE = {"ts": 0.0, "data": None}


def get_local_apps_status():
    from concurrent.futures import ThreadPoolExecutor
    now = time.time()
    with _INSTALL_LOCK:
        jobs_snap = {k: dict(v) for k, v in _INSTALL_JOBS.items()}
    has_active_job = any(j.get("state") == "installing" for j in jobs_snap.values())
    if not has_active_job and _LOCAL_APPS_CACHE["data"] is not None and (now - _LOCAL_APPS_CACHE["ts"]) < 3.0:
        return _LOCAL_APPS_CACHE["data"]

    def _build_one(app):
        installed, running, install_path = _detect_local_app(app)
        job = jobs_snap.get(app["id"])
        item = dict(app)
        item["kind"] = app.get("kind") or ("skill" if app.get("installType") == "skill" else "app")
        item["skillPath"] = _find_skill_md_path(app)
        item["installed"] = installed
        item["running"] = running
        item["installPath"] = install_path
        item["job"] = job
        return item

    with ThreadPoolExecutor(max_workers=16) as ex:
        items = list(ex.map(_build_one, LOCAL_APP_CATALOG))

    res = {"ok": True, "apps": items, "installRoot": LOCAL_APPS_DIR, "skillsRoot": LOCAL_SKILLS_DIR}
    _LOCAL_APPS_CACHE["ts"] = now
    _LOCAL_APPS_CACHE["data"] = res
    return res


def _set_job(app_id, **kw):
    with _INSTALL_LOCK:
        cur = _INSTALL_JOBS.get(app_id) or {"appId": app_id, "state": "installing", "pct": 0, "stage": "", "log": "", "error": ""}
        cur.update(kw)
        _INSTALL_JOBS[app_id] = cur


def _run_install_worker(app):
    aid = app["id"]
    itype = app.get("installType")
    try:
        os.makedirs(LOCAL_APPS_DIR, exist_ok=True)
        if itype == "skill":
            os.makedirs(LOCAL_SKILLS_DIR, exist_ok=True)
            target_dir = os.path.join(LOCAL_SKILLS_DIR, app.get("dirName") or aid)
            os.makedirs(target_dir, exist_ok=True)
            target_md = os.path.join(target_dir, "SKILL.md")
            src_md = app.get("skillSource") or ""
            _set_job(aid, state="installing", pct=30, stage="SKILL.md kuruluyor...", log=target_md)
            if src_md and os.path.isfile(src_md):
                shutil.copy2(src_md, target_md)
            elif app.get("skillContent"):
                with open(target_md, "w", encoding="utf-8") as f:
                    f.write(app["skillContent"])
            elif app.get("gitUrl"):
                cmd = ["git", "clone", "--depth", "1", app["gitUrl"], target_dir]
                proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace", creationflags=0x08000000)
                rc = proc.wait()
                if rc != 0:
                    _set_job(aid, state="error", pct=0, stage="Skill git klonlama hatası", error=f"Çıkış kodu: {rc}")
                    return
            else:
                _set_job(aid, state="error", pct=0, stage="SKILL.md kaynağı bulunamadı", error=src_md or "skillSource/skillContent eksik")
                return
            _set_job(aid, state="done", pct=100, stage="SKILL.md kurulumu tamamlandı", log=target_md, error="")
        elif itype == "winget":
            _set_job(aid, state="installing", pct=15, stage="Winget ile kuruluyor...", log=f"winget install {app['wingetId']}")
            proc = subprocess.Popen(
                ["winget", "install", "--id", app["wingetId"], "-e", "--source", "winget", "--accept-package-agreements", "--accept-source-agreements", "--silent"],
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace", creationflags=0x08000000
            )
            last_line = ""
            for line in proc.stdout:
                s = line.strip()
                if s:
                    last_line = s[:140]
                    _set_job(aid, log=last_line, pct=60)
            rc = proc.wait()
            if rc != 0:
                _set_job(aid, state="error", pct=0, stage="Winget kurulumu başarısız", error=last_line or f"Çıkış kodu: {rc}")
                return
            _set_job(aid, state="done", pct=100, stage="Kurulum tamamlandı", error="")
        elif itype == "pip":
            pkg = app["pipPkg"]
            _set_job(aid, state="installing", pct=20, stage=f"pip install {pkg}...", log=f"Python paketleri kuruluyor: {pkg}")
            proc = subprocess.Popen(
                [sys.executable, "-m", "pip", "install", pkg],
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace", creationflags=0x08000000
            )
            last_line = ""
            for line in proc.stdout:
                s = line.strip()
                if s:
                    last_line = s[:140]
                    _set_job(aid, log=last_line, pct=65)
            rc = proc.wait()
            if rc != 0:
                _set_job(aid, state="error", pct=0, stage="pip kurulumu başarısız", error=last_line or f"Çıkış kodu: {rc}")
                return
            _set_job(aid, state="done", pct=100, stage="Kurulum tamamlandı", error="")
        elif itype == "git":
            target_dir = os.path.join(LOCAL_APPS_DIR, app["dirName"])
            if os.path.isdir(target_dir) and os.listdir(target_dir):
                _set_job(aid, state="done", pct=100, stage="Zaten indirilmiş", log=target_dir, error="")
                return
            _set_job(aid, state="installing", pct=20, stage="GitHub deposu klonlanıyor...", log=app["gitUrl"])
            cmd = ["git", "clone", "--depth", "1"]
            if app.get("gitBranch"):
                cmd.extend(["-b", app["gitBranch"]])
            cmd.extend([app["gitUrl"], target_dir])
            proc = subprocess.Popen(
                cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace", creationflags=0x08000000
            )
            last_line = ""
            for line in proc.stdout:
                s = line.strip()
                if s:
                    last_line = s[:140]
                    _set_job(aid, log=last_line, pct=65)
            rc = proc.wait()
            if rc != 0:
                _set_job(aid, state="error", pct=0, stage="Git klonlama hatası", error=last_line or f"Çıkış kodu: {rc}")
                return
            _set_job(aid, state="done", pct=100, stage="Klonlama tamamlandı", log=target_dir, error="")
        elif itype == "archive":
            dl_dir = os.path.join(LOCAL_APPS_DIR, "_downloads")
            os.makedirs(dl_dir, exist_ok=True)
            url = app["archiveUrl"]
            fname = os.path.basename(urllib.parse.urlparse(url).path) or f"{aid}.7z"
            arc_path = os.path.join(dl_dir, fname)
            target_dir = os.path.join(LOCAL_APPS_DIR, app["dirName"])
            _set_job(aid, state="installing", pct=5, stage="Arşiv indiriliyor...", log=fname)
            req = urllib.request.Request(url, headers={"User-Agent": "EverythingStudio/1.0"})
            with urllib.request.urlopen(req, timeout=60) as resp:
                total = int(resp.headers.get("Content-Length") or 0)
                downloaded = 0
                with open(arc_path, "wb") as f:
                    while True:
                        chunk = resp.read(1024 * 256)
                        if not chunk:
                            break
                        f.write(chunk)
                        downloaded += len(chunk)
                        if total > 0:
                            pct = min(80, max(5, int((downloaded / total) * 80)))
                            mb_d = round(downloaded / (1024 * 1024), 1)
                            mb_t = round(total / (1024 * 1024), 1)
                            _set_job(aid, pct=pct, stage=f"İndiriliyor ({mb_d} / {mb_t} MB)...", log=fname)
            _set_job(aid, pct=85, stage="Arşiv çıkarılıyor...", log=target_dir)
            os.makedirs(target_dir, exist_ok=True)
            if fname.lower().endswith(".zip"):
                with zipfile.ZipFile(arc_path, "r") as zf:
                    zf.extractall(target_dir)
            else:
                seven_z = shutil.which("7z") or (r"C:\Program Files\7-Zip\7z.exe" if os.path.exists(r"C:\Program Files\7-Zip\7z.exe") else None)
                if seven_z:
                    res = subprocess.run([seven_z, "x", arc_path, f"-o{target_dir}", "-y"], capture_output=True, text=True, creationflags=0x08000000)
                    if res.returncode != 0:
                        _set_job(aid, state="error", pct=0, stage="7z çıkarma hatası", error=(res.stderr or res.stdout)[:160])
                        return
                else:
                    res = subprocess.run(["tar", "-xf", arc_path, "-C", target_dir], capture_output=True, text=True, creationflags=0x08000000)
                    if res.returncode != 0:
                        _set_job(aid, state="error", pct=0, stage="Arşiv indirildi (7-Zip gerekli)", error=f"Dosya indirildi: {arc_path}. Çıkarmak için 7-Zip kurun.")
                        return
            _set_job(aid, state="done", pct=100, stage="İndirme ve çıkarma tamamlandı", log=target_dir, error="")
    except Exception as exc:
        _set_job(aid, state="error", pct=0, stage="Kurulum hatası", error=str(exc)[:180])


def start_local_app_install(app_id):
    app = next((a for a in LOCAL_APP_CATALOG if a["id"] == app_id), None)
    if not app:
        return {"ok": False, "error": f"Bilinmeyen uygulama: {app_id}"}
    with _INSTALL_LOCK:
        cur = _INSTALL_JOBS.get(app_id)
        if cur and cur.get("state") == "installing":
            return {"ok": True, "alreadyRunning": True, "job": cur}
        _INSTALL_JOBS[app_id] = {"appId": app_id, "state": "installing", "pct": 2, "stage": "Hazırlanıyor...", "log": "", "error": ""}
    t = threading.Thread(target=_run_install_worker, args=(app,), daemon=True)
    t.start()
    return {"ok": True, "started": True, "appId": app_id}


def launch_local_app(app_id, allow_open_folder=True):
    app = next((a for a in LOCAL_APP_CATALOG if a["id"] == app_id), None)
    if not app:
        return {"ok": False, "error": f"Bilinmeyen uygulama: {app_id}"}
    installed, running, install_path = _detect_local_app(app)
    if running and app.get("webUrl"):
        return {"ok": True, "running": True, "webUrl": app["webUrl"], "message": f"{app['name']} zaten çalışıyor."}
    if app_id == "blender":
        return tool_app_control("start", "blender")
    if app_id == "fooocus" and os.path.isdir(r"D:\Fooocus"):
        _ensure_local_image_server()
        return {"ok": True, "started": True, "webUrl": "http://127.0.0.1:7865", "message": "Fooocus (:7865) başlatılıyor."}
    if app.get("launchCmd"):
        subprocess.Popen(app["launchCmd"], creationflags=0x08000000, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return {"ok": True, "started": True, "message": f"{app['name']} başlatıldı."}
    if install_path and install_path.lower().endswith(".exe") and os.path.exists(install_path):
        subprocess.Popen([install_path], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return {"ok": True, "started": True, "message": f"{app['name']} açılıyor."}
    if app.get("id") == "piper-tts" and installed:
        subprocess.Popen([sys.executable, "-m", "piper_tts.http_server"], creationflags=0x08000000, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return {"ok": True, "started": True, "message": "Piper TTS HTTP sunucusu (:5000) başlatıldı."}
    if install_path and os.path.isdir(install_path):
        if not allow_open_folder:
            return {"ok": False, "skipped": True, "error": f"{app['name']} bir klasör/CLI aracı; toplu başlatmada atlandı."}
        os.startfile(install_path)
        return {"ok": True, "openedFolder": True, "path": install_path, "message": f"Klasör açıldı: {install_path}"}
    return {"ok": False, "error": f"{app['name']} henüz kurulu görünmüyor."}


def stop_local_app(app_id):
    app = next((a for a in LOCAL_APP_CATALOG if a["id"] == app_id), None)
    if not app:
        return {"ok": False, "error": f"Bilinmeyen uygulama: {app_id}"}
    if app_id == "blender":
        return tool_app_control("close", "blender")
    if app_id == "fooocus":
        subprocess.run(
            ["powershell", "-NoProfile", "-Command",
             "Get-CimInstance Win32_Process -Filter \"Name='python.exe'\" | Where-Object { $_.CommandLine -like '*entry_with_update.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"],
            creationflags=0x08000000, timeout=10,
        )
        return {"ok": True, "stopped": True}
    port = int(app.get("port") or 0)
    if port:
        subprocess.run(
            ["powershell", "-NoProfile", "-Command",
             f"Get-NetTCPConnection -LocalPort {port} -ErrorAction SilentlyContinue | ForEach-Object {{ Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }}"],
            creationflags=0x08000000, timeout=10,
        )
        return {"ok": True, "stopped": True}
    return {"ok": False, "error": f"{app['name']} için otomatik durdurma desteklenmiyor."}


def launch_all_installed():
    started = []
    skipped = []
    errors = []
    for app in LOCAL_APP_CATALOG:
        # Yalnızca gerçek arka plan servislerini/portlu sunucuları başlat; klasör veya GUI spam yapma.
        if app.get("installType") == "skill" or (not app.get("port") and app.get("id") not in ("fooocus", "piper-tts")):
            continue
        installed, running, _ = _detect_local_app(app)
        if not installed or running:
            continue
        try:
            res = launch_local_app(app["id"], allow_open_folder=False)
            if res.get("ok"):
                started.append(app["name"])
            elif res.get("skipped"):
                skipped.append(app["name"])
            else:
                errors.append(f"{app['name']}: {res.get('error', 'hata')}")
        except Exception as exc:
            errors.append(f"{app['name']}: {exc}")
    return {"ok": True, "started": started, "skipped": skipped, "errors": errors}


def tool_install_local_app(app_id, action="install"):
    action = (action or "install").strip().lower()
    if action == "status":
        st = get_local_apps_status()
        found = next((a for a in st["apps"] if a["id"] == app_id), None)
        return {"ok": bool(found), "app": found} if found else {"ok": False, "error": f"Bulunamadı: {app_id}"}
    if action == "launch":
        return launch_local_app(app_id)
    return start_local_app_install(app_id)


def _find_prism_cli():
    found = shutil.which("prism-native-host")
    if found:
        return found
    for cand in (
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "Prism", "prism-native-host.exe"),
        os.path.join(os.environ.get("ProgramFiles", r"C:\Program Files"), "Prism Download Manager", "prism-native-host.exe"),
    ):
        if cand and os.path.isfile(cand):
            return cand
    return None


def tool_prism_download(action="status", url="", wait=False, limit=""):
    action = (action or "status").strip().lower()
    cli = _find_prism_cli()
    if not cli:
        return {
            "ok": False,
            "installed": False,
            "error": "Prism Download Manager (prism-native-host) kurulu değil. Ayarlar → Ücretsiz Local Araçlar veya GitHub Releases üzerinden v1.3.0+ kurup Ayarlar › MCP & CLI'yi açın.",
            "installUrl": "https://github.com/FortoGraphy/prism-download-manager/releases",
        }
    if action == "status":
        cmd = [cli, "list", "--json"]
    elif action == "list":
        cmd = [cli, "list", "--json"]
    elif action == "add":
        if not (url or "").strip():
            return {"ok": False, "error": "url parametresi gerekli."}
        cmd = [cli, "add", url.strip()]
        if wait:
            cmd.append("--wait")
    elif action == "pause":
        cmd = [cli, "pause", "--all"]
    elif action == "limit":
        if not (limit or "").strip():
            return {"ok": False, "error": "limit parametresi gerekli (örn: 5M)."}
        cmd = [cli, "limit", limit.strip()]
    else:
        return {"ok": False, "error": f"Geçersiz prism_download işlemi: {action}"}

    cp = subprocess.run(cmd, capture_output=True, text=True, timeout=60 if wait else 12, creationflags=0x08000000)
    out = (cp.stdout or "").strip()
    err = (cp.stderr or "").strip()
    parsed = None
    if out:
        try:
            parsed = json.loads(out)
        except Exception:
            parsed = None
    return {
        "ok": cp.returncode == 0,
        "installed": True,
        "exitCode": cp.returncode,
        "data": parsed if parsed is not None else out,
        "stderr": err,
    }


def tool_git_worktree(action="list", name="", repo_path=""):
    action = (action or "list").strip().lower()
    repo = os.path.abspath(repo_path.strip()) if (repo_path or "").strip() else BASE_DIR
    if not os.path.isdir(os.path.join(repo, ".git")):
        return {"ok": False, "error": f"Git deposu bulunamadı: {repo}"}
    wt_root = os.path.join(repo, ".worktrees")
    safe_name = re.sub(r"[^a-zA-Z0-9._-]+", "-", (name or "").strip()).strip("-")
    if action == "list":
        cp = subprocess.run(["git", "-C", repo, "worktree", "list", "--porcelain"], capture_output=True, text=True, timeout=10, creationflags=0x08000000)
        return {"ok": cp.returncode == 0, "output": (cp.stdout or "").strip(), "stderr": (cp.stderr or "").strip()}
    if not safe_name:
        return {"ok": False, "error": "Geçerli bir worktree adı (name) gerekli."}
    wt_dir = os.path.join(wt_root, safe_name)
    branch = f"studio-wt/{safe_name}"
    if action == "create":
        os.makedirs(wt_root, exist_ok=True)
        if os.path.isdir(wt_dir):
            return {"ok": True, "path": wt_dir, "branch": branch, "alreadyExists": True}
        cp = subprocess.run(["git", "-C", repo, "worktree", "add", "-b", branch, wt_dir], capture_output=True, text=True, timeout=15, creationflags=0x08000000)
        return {"ok": cp.returncode == 0, "path": wt_dir, "branch": branch, "output": (cp.stdout or "").strip(), "stderr": (cp.stderr or "").strip()}
    if action == "diff":
        if not os.path.isdir(wt_dir):
            return {"ok": False, "error": f"Worktree bulunamadı: {wt_dir}"}
        cp = subprocess.run(["git", "-C", wt_dir, "status", "--short"], capture_output=True, text=True, timeout=10, creationflags=0x08000000)
        cp2 = subprocess.run(["git", "-C", wt_dir, "diff", "--stat"], capture_output=True, text=True, timeout=10, creationflags=0x08000000)
        return {"ok": True, "path": wt_dir, "status": (cp.stdout or "").strip(), "diffStat": (cp2.stdout or "").strip()}
    if action == "remove":
        cp = subprocess.run(["git", "-C", repo, "worktree", "remove", "--force", wt_dir], capture_output=True, text=True, timeout=15, creationflags=0x08000000)
        return {"ok": cp.returncode == 0, "removed": wt_dir, "stderr": (cp.stderr or "").strip()}
    return {"ok": False, "error": f"Geçersiz worktree işlemi: {action}"}


def execute_tool(name, args):
    args = dict(args) if isinstance(args, dict) else {}
    raw_name = str(name or "").strip()
    low_name = raw_name.lower()
    if low_name == "computer_use" and isinstance(args.get("action"), str):
        raw_name = args.pop("action").strip()
        low_name = raw_name.lower()
    _TOOL_ALIASES = {
        "search": "web_search",
        "search_web": "web_search",
        "google_search": "web_search",
        "internet_search": "web_search",
        "duckduckgo_search": "web_search",
        "fetch_url": "web_fetch",
        "open_url": "web_fetch",
        "read_url": "web_fetch",
        "browser": "browser_inspect",
        "open_browser": "browser_inspect",
        "bash": "run_command",
        "bash_tool": "run_command",
        "shell": "run_command",
        "powershell": "run_command",
        "cmd": "run_command",
        "exec": "run_command",
        "mkdir": "create_folder",
        "make_dir": "create_folder",
        "create_dir": "create_folder",
        "create_directory": "create_folder",
        "ls": "list_files",
        "list_dir": "list_files",
        "read": "read_file",
        "write": "write_file",
    }
    if low_name in _TOOL_ALIASES:
        name = _TOOL_ALIASES[low_name]
    elif low_name.endswith("__bash") or low_name.endswith("__shell"):
        name = "run_command"
    else:
        name = raw_name
    if name == "web_search" and "query" not in args and "q" in args:
        args["query"] = args["q"]
    if name == "run_command" and "command" not in args and "cmd" in args:
        args["command"] = args["cmd"]
    if name in ("read_file", "write_file", "edit_file", "list_files", "create_folder") and "path" not in args:
        for alt_k in ("file_path", "filepath", "dir", "directory", "folder", "target_path"):
            if alt_k in args:
                args["path"] = args[alt_k]
                break
    try:
        if name == "trello_sync_and_read":
            return tool_trello_sync_and_read(args.get("board"), args.get("query"))
        if name == "trello_create_card":
            return tool_trello_create_card(args["board"], args["list_name"], args["name"], args.get("desc", ""))
        if name == "trello_update_card":
            return tool_trello_update_card(
                args["board"],
                args["card_name"],
                args.get("new_name"),
                args.get("new_desc"),
                args.get("move_to_list"),
                args.get("due_complete"),
            )
        if name == "trello_create_list":
            return tool_trello_create_list(args["board"], args["name"], args.get("pos", "bottom"))
        if name == "manage_studio_agent":
            import studio_bridge as _ob
            act = (args.get("action") or "list").strip().lower()
            if act == "list":
                cur = _ob.read_studio_agents()
                return {
                    "ok": True,
                    "count": len(cur),
                    "agents": [
                        {
                            "id": a.get("id"),
                            "name": a.get("name"),
                            "title": a.get("title"),
                            "enabled": a.get("enabled", True) is not False,
                            "linkedApps": a.get("linkedApps") or [],
                        }
                        for a in cur
                    ],
                }
            if act not in ("create", "update", "toggle"):
                return {"ok": False, "error": "Desteklenmeyen ajan işlemi (sadece list/create/update/toggle)."}
            return _ob.manage_studio_agent({
                "action": act,
                "id": args.get("id", ""),
                "name": args.get("name", ""),
                "title": args.get("title", ""),
                "description": args.get("description", ""),
                "linkedApps": args.get("linked_apps") if isinstance(args.get("linked_apps"), list) else None,
                "model": args.get("model", ""),
            })
        if name == "save_project_memory":
            import studio_bridge as _ob
            act = (args.get("action") or "read").strip().lower()
            proj = (args.get("project") or "Genel Stüdyo").strip()
            if act == "read":
                txt = _ob.load_project_memory(proj, max_chars=4000)
                return {"ok": True, "project": proj, "path": _ob.get_project_memory_path(proj), "content": txt}
            if act in ("append", "replace"):
                return _ob.save_project_memory(proj, args.get("content", ""), mode=act)
            return {"ok": False, "error": "Desteklenmeyen işlem (read/append/replace)."}
        if name == "manage_user_memory":
            import studio_collab as _sc
            act = (args.get("action") or "list").strip().lower()
            if act == "list":
                return _sc.list_user_memory(args.get("key", ""), args.get("category", ""))
            if act == "save":
                return _sc.save_user_memory(
                    args.get("key", ""),
                    args.get("value", ""),
                    args.get("category", "preference"),
                    source="ai",
                )
            if act == "delete":
                return _sc.delete_user_memory(args.get("id", ""), key=args.get("key", ""))
            return {"ok": False, "error": "Desteklenmeyen işlem (list/save/delete)."}
        if name == "create_dashboard_page":
            return tool_create_dashboard_page(args["title"], args.get("subtitle", ""), args.get("icon", "📄"), args.get("content_html", ""))
        if name == "list_dashboard_pages":
            return tool_list_dashboard_pages()
        if name == "delete_dashboard_page":
            return tool_delete_dashboard_page(args["page_id"])
        if name == "list_files":
            return tool_list_files(args.get("path", BASE_DIR))
        if name == "create_folder":
            return tool_create_folder(args["path"])
        if name == "read_file":
            return tool_read_file(args["path"], args.get("start_line", 1), args.get("end_line", 160))
        if name == "write_file":
            return tool_write_file(args["path"], args.get("content", ""), bool(args.get("append", False)))
        if name == "edit_file":
            return tool_edit_file(args["path"], args.get("target", ""), args.get("replacement", ""), bool(args.get("replace_all", False)))
        if name == "list_backups":
            return tool_list_backups(args.get("path"))
        if name == "rollback_file":
            return tool_rollback_file(args["path"], args.get("backup_path"))
        if name == "run_command":
            return tool_run_command(args["command"])
        if name == "app_control":
            return tool_app_control(args["action"], args["app_name"], args.get("args", ""))
        if name == "blender_execute":
            return tool_blender_execute(args["code"])
        if name == "web_search":
            return tool_web_search(args["query"], args.get("limit", 6))
        if name == "web_fetch":
            return tool_web_fetch(args["url"])
        if name == "browser_inspect":
            return tool_browser_inspect(args["url"], bool(args.get("scroll", False)), int(args.get("wait_ms") or 1800), args.get("save_name"))
        if name == "capture_screenshot":
            return tool_capture_screenshot(args.get("save_name"))
        if name == "inspect_image":
            return tool_inspect_image(args["path"])
        if name == "generate_concept_image":
            return tool_generate_image(args["prompt"], args.get("title", "Konsept"), args.get("mode", "concept"))
        if name == "submit_for_approval":
            return tool_submit_for_approval(args["title"], args.get("summary", ""), args.get("phases", []), args.get("images"), args.get("project"))
        if name == "install_local_app":
            return tool_install_local_app(args["app_id"], args.get("action", "install"))
        if name == "prism_download":
            return tool_prism_download(args.get("action", "status"), args.get("url", ""), bool(args.get("wait", False)), args.get("limit", ""))
        if name == "git_worktree":
            return tool_git_worktree(args.get("action", "list"), args.get("name", ""), args.get("repo_path", ""))
        return {"ok": False, "error": f"Bilinmeyen araç: {name}"}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
