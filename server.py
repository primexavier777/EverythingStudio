import os
import sys
_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if _THIS_DIR not in sys.path:
    sys.path.insert(0, _THIS_DIR)

import json
from paths import BASE_DIR, DASHBOARD_DIR, HOME
import mimetypes
import socket
import subprocess
import threading
import time
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse
import urllib.parse

import hmac
import openbot_bridge
import studio_tools
import peer_mesh
import updater

ROOT = DASHBOARD_DIR
PLUSH_DIR = os.path.join(ROOT, "plush")
PROGRESS_PATH = os.path.join(BASE_DIR, r"Projects\PROGRESS.md")
TRELLO_STATS_PATH = os.path.join(BASE_DIR, r"Projects\trello_stats.json")
TRELLO_BOARDS_PATH = os.path.join(BASE_DIR, r"Projects\trello_boards.json")
TRELLO_AUTH_PATH = os.path.join(BASE_DIR, r"Projects\trello_auth.json")
TRELLO_SYNC_SCRIPT = os.path.join(ROOT, "sync_trello.py")
BRIDGE_SCRIPT = os.path.join(ROOT, "openbot_bridge.py")
STUDIO_PLAN_PATH = os.path.join(BASE_DIR, r"Projects\studio_plan.json")
VAULT_APPROVED_PATH = os.path.join(BASE_DIR, r"Projects\vault_approved.json")
VAULT_TRASH_DIR = os.path.join(BASE_DIR, r"Projects\vault_trash")
VAULT_TRASH_META = os.path.join(VAULT_TRASH_DIR, "trash_meta.json")
TRASH_TTL_SECONDS = 10 * 86400
PORT = 4173

os.makedirs(os.path.join(BASE_DIR, r"Exports"), exist_ok=True)


def test_local_port(port):
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.2):
            return True
    except Exception:
        return False


def count_ext(dirs, ext):
    total = 0
    for d in dirs:
        if not os.path.exists(d):
            continue
        for _, _, files in os.walk(d):
            for fn in files:
                if ext is None or fn.lower().endswith(ext):
                    total += 1
    return total


def get_hardware_telemetry():
    import ctypes
    import shutil
    hw = {
        "ramUsedGb": 0.0, "ramTotalGb": 16.0, "ramPct": 0,
        "vramUsedGb": 0.0, "vramTotalGb": 8.0, "vramPct": 0,
        "gpuLoad": 0, "gpuTemp": 0,
        "diskFreeGb": 0.0, "diskTotalGb": 0.0, "diskPct": 0,
    }
    try:
        class MEMORYSTATUSEX(ctypes.Structure):
            _fields_ = [
                ("dwLength", ctypes.c_ulong),
                ("dwMemoryLoad", ctypes.c_ulong),
                ("ullTotalPhys", ctypes.c_ulonglong),
                ("ullAvailPhys", ctypes.c_ulonglong),
                ("ullTotalPageFile", ctypes.c_ulonglong),
                ("ullAvailPageFile", ctypes.c_ulonglong),
                ("ullTotalVirtual", ctypes.c_ulonglong),
                ("ullAvailVirtual", ctypes.c_ulonglong),
                ("sullAvailExtendedVirtual", ctypes.c_ulonglong),
            ]
        ms = MEMORYSTATUSEX()
        ms.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(ms)):
            tot = ms.ullTotalPhys / (1024 ** 3)
            avail = ms.ullAvailPhys / (1024 ** 3)
            hw["ramTotalGb"] = round(tot, 1)
            hw["ramUsedGb"] = round(tot - avail, 1)
            hw["ramPct"] = int(ms.dwMemoryLoad)
    except Exception:
        pass
    try:
        du = shutil.disk_usage(os.path.splitdrive(BASE_DIR)[0] + "\\")
        hw["diskTotalGb"] = round(du.total / (1024 ** 3), 0)
        hw["diskFreeGb"] = round(du.free / (1024 ** 3), 1)
        hw["diskPct"] = int(round((du.used / du.total) * 100)) if du.total else 0
    except Exception:
        pass
    try:
        out = subprocess.check_output(
            ["nvidia-smi", "--query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu", "--format=csv,noheader,nounits"],
            creationflags=0x08000000,
            timeout=1.2,
            text=True,
        ).strip().splitlines()[0]
        parts = [float(x.strip()) for x in out.split(",")]
        if len(parts) >= 4:
            hw["gpuLoad"] = int(parts[0])
            hw["vramUsedGb"] = round(parts[1] / 1024.0, 1)
            hw["vramTotalGb"] = round(parts[2] / 1024.0, 1)
            hw["vramPct"] = int(round((parts[1] / parts[2]) * 100)) if parts[2] else 0
            hw["gpuTemp"] = int(parts[3])
    except Exception:
        pass
    return hw


_STATUS_CACHE = {"ts": 0.0, "data": None}


def _detect_freellmapi_port():
    ports = [3001]
    cfg_path = os.path.join(os.environ.get("APPDATA", ""), "FreeLLMAPI", "config.json")
    if os.path.isfile(cfg_path):
        try:
            with open(cfg_path, "r", encoding="utf-8") as f:
                p = int(json.load(f).get("port") or 0)
            if p > 0 and p not in ports:
                ports.append(p)
        except Exception:
            pass
    if 31415 not in ports:
        ports.append(31415)
    for p in ports:
        if test_local_port(p):
            return p
    return None


def get_status_payload():
    now = time.time()
    if _STATUS_CACHE["data"] is not None and (now - _STATUS_CACHE["ts"]) < 3.0:
        d = dict(_STATUS_CACHE["data"])
        d["checkedAt"] = datetime.now().strftime("%H:%M:%S")
        return d

    user_prof = os.environ.get("USERPROFILE", "")
    fbx_count = count_ext([os.path.join(BASE_DIR, r"Exports")], ".fbx")
    glb_count = count_ext([os.path.join(BASE_DIR, r"Exports"), os.path.join(user_prof, "Documents", "Modly", "workspace")], ".glb")
    blend_count = count_ext([os.path.join(BASE_DIR, r"Exports")], ".blend")
    ref_count = count_ext([os.path.join(BASE_DIR, r"References")], None)

    data = {
        "checkedAt": datetime.now().strftime("%H:%M:%S"),
        "overall": 0,
        "done": 0,
        "inProgress": 0,
        "pending": 0,
        "blockers": 0,
        "services": {
            "freellmapi": _detect_freellmapi_port() is not None,
            "modly": test_local_port(8766) or test_local_port(8765),
            "blender": test_local_port(9876) or bool(studio_tools.tool_app_control("status", "blender").get("running")) or bool(studio_tools._resolve_app_path("blender")),
            "fooocus": test_local_port(7865),
        },
        "assets": {
            "fbx": fbx_count,
            "glb": glb_count,
            "blend": blend_count,
            "refs": ref_count,
            "trelloDone": fbx_count + glb_count,
            "trelloTarget": 0,
            "trelloSource": "Disk sayımı",
        },
        "hardware": get_hardware_telemetry(),
        "breakdown": [],
        "tasks": [],
        "blockersList": [],
        "nextSteps": [],
    }
    _STATUS_CACHE["ts"] = now
    _STATUS_CACHE["data"] = data
    return data


def load_vault_approved():
    try:
        if os.path.isfile(VAULT_APPROVED_PATH):
            with open(VAULT_APPROVED_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict):
                return data
    except Exception:
        pass
    return {}


def save_vault_approved(data):
    os.makedirs(os.path.dirname(VAULT_APPROVED_PATH), exist_ok=True)
    with open(VAULT_APPROVED_PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def load_trash_meta():
    try:
        if os.path.isfile(VAULT_TRASH_META):
            with open(VAULT_TRASH_META, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, list):
                return data
    except Exception:
        pass
    return []


def save_trash_meta(items):
    os.makedirs(VAULT_TRASH_DIR, exist_ok=True)
    with open(VAULT_TRASH_META, "w", encoding="utf-8") as f:
        json.dump(items, f, ensure_ascii=False, indent=2)


def cleanup_expired_trash():
    now = time.time()
    items = load_trash_meta()
    kept = []
    changed = False
    for it in items:
        deleted_at = float(it.get("deletedAt") or 0)
        tp = it.get("trashPath") or ""
        if deleted_at and (now - deleted_at) >= TRASH_TTL_SECONDS:
            try:
                if tp and os.path.isfile(tp):
                    os.remove(tp)
            except Exception:
                pass
            changed = True
        elif tp and os.path.isfile(tp):
            kept.append(it)
        else:
            changed = True
    if changed:
        save_trash_meta(kept)
    return kept


def build_vault_payload():
    mod_root = os.path.abspath(studio_tools.load_settings().get("modelsDir") or r"D:\AI Models")
    med_root = os.path.abspath(studio_tools.MEDIA_DIR)
    model_exts = {".blend", ".fbx", ".glb", ".gltf", ".obj", ".stl"}
    img_exts = {".png", ".jpg", ".jpeg", ".webp"}
    ui_exts = {".svg", ".fig", ".html", ".tsx", ".jsx", ".css"}
    audio_exts = {".wav", ".mp3", ".ogg", ".flac", ".m4a"}
    models = []
    images = []
    ui_items = []
    audio_items = []
    seen_paths = set()

    def _is_ui_name(fn_low):
        return fn_low.startswith(("ui_", "hud_", "menu_", "icon_", "panel_"))

    def _add_asset(fpath, proj, source, url_val):
        ap = os.path.abspath(fpath)
        if ap in seen_paths or not os.path.isfile(ap):
            return
        seen_paths.add(ap)
        fn = os.path.basename(ap)
        fn_low = fn.lower()
        ext = os.path.splitext(fn)[1].lower()
        st = os.stat(ap)
        base = {
            "name": fn,
            "ext": ext.lstrip(".").upper(),
            "project": proj,
            "source": source,
            "sizeKb": round(st.st_size / 1024, 1),
            "mtime": int(st.st_mtime),
            "mtimeStr": datetime.fromtimestamp(st.st_mtime).strftime("%d.%m %H:%M"),
            "path": ap,
            "url": url_val,
        }
        if ext in audio_exts:
            audio_items.append(base)
        elif ext in ui_exts or (ext in img_exts and _is_ui_name(fn_low)):
            base["isImage"] = ext in img_exts or ext == ".svg"
            ui_items.append(base)
        elif ext in img_exts:
            images.append(base)

    if os.path.isdir(mod_root):
        for rdir, _, files in os.walk(mod_root):
            rel_dir = os.path.relpath(rdir, mod_root)
            proj = rel_dir.split(os.sep)[0] if rel_dir != "." else "Genel"
            fset = set(files)
            for fn in files:
                fpath = os.path.join(rdir, fn)
                ext = os.path.splitext(fn)[1].lower()
                rel = os.path.relpath(fpath, mod_root).replace("\\", "/")
                st = os.stat(fpath)
                if ext in model_exts:
                    stem = os.path.splitext(fn)[0]
                    prev_url = None
                    for cand in (f"{stem}_preview.png", f"{stem}_preview.jpg", f"{stem}.png"):
                        if cand in fset:
                            prev_rel = os.path.relpath(os.path.join(rdir, cand), mod_root).replace("\\", "/")
                            prev_url = "/ai-models/" + urllib.parse.quote(prev_rel)
                            break
                    models.append({
                        "name": fn,
                        "ext": ext.lstrip(".").upper(),
                        "project": proj,
                        "sizeKb": round(st.st_size / 1024, 1),
                        "mtime": int(st.st_mtime),
                        "mtimeStr": datetime.fromtimestamp(st.st_mtime).strftime("%d.%m %H:%M"),
                        "path": fpath,
                        "url": "/ai-models/" + urllib.parse.quote(rel),
                        "previewUrl": prev_url,
                    })
                elif ext in img_exts or ext in ui_exts or ext in audio_exts:
                    _add_asset(fpath, proj, "AI Models", "/ai-models/" + urllib.parse.quote(rel))

    if os.path.isdir(med_root):
        for fn in os.listdir(med_root):
            if fn.startswith("_"):
                continue
            fpath = os.path.join(med_root, fn)
            if not os.path.isfile(fpath):
                continue
            ext = os.path.splitext(fn)[1].lower()
            if ext in img_exts or ext in ui_exts or ext in audio_exts:
                _add_asset(fpath, "Üretim Görselleri", "Generated Media", "/media/" + urllib.parse.quote(fn))

    for extra_root, extra_src in ((os.path.join(BASE_DIR, r"Exports"), "Exports"), (os.path.join(BASE_DIR, r"Audio"), "Audio"), (os.path.join(BASE_DIR, r"Projects\ui"), "UI Tasarım")):
        if not os.path.isdir(extra_root):
            continue
        for rdir, _, files in os.walk(extra_root):
            rel_dir = os.path.relpath(rdir, extra_root)
            proj = rel_dir.split(os.sep)[0] if rel_dir != "." else extra_src
            for fn in files:
                fpath = os.path.join(rdir, fn)
                ext = os.path.splitext(fn)[1].lower()
                if ext in img_exts or ext in ui_exts or ext in audio_exts:
                    _add_asset(fpath, proj, extra_src, "/vault-file/?p=" + urllib.parse.quote(os.path.abspath(fpath)))

    app_map = load_vault_approved()
    for arr in (models, images, ui_items, audio_items):
        for it in arr:
            ap = app_map.get(os.path.abspath(it["path"]))
            it["isApproved"] = bool(ap)
            if ap:
                it["approvedNote"] = ap.get("note") or ""
                it["approvedAt"] = ap.get("approvedAt") or ""
        arr.sort(key=lambda x: x["mtime"], reverse=True)
    projects = sorted({x["project"] for x in models + images + ui_items + audio_items})
    approved_models = [m for m in models if m["isApproved"]]
    approved_images = [im for im in images if im["isApproved"]]
    approved_ui = [u for u in ui_items if u["isApproved"]]
    approved_audio = [a for a in audio_items if a["isApproved"]]
    trash_raw = cleanup_expired_trash()
    now = time.time()
    trash_items = []
    img_exts_set = {".png", ".jpg", ".jpeg", ".webp"}
    for it in trash_raw:
        rem_sec = max(0, TRASH_TTL_SECONDS - (now - float(it.get("deletedAt") or now)))
        days_left = max(1, int((rem_sec + 86399) // 86400))
        tp = it.get("trashPath") or ""
        ext = os.path.splitext(tp)[1].lower()
        trash_items.append({
            "id": it.get("id"),
            "name": it.get("name"),
            "project": it.get("project") or "Genel",
            "ext": (it.get("ext") or ext.lstrip(".")).upper(),
            "sizeKb": it.get("sizeKb") or 0,
            "daysLeft": days_left,
            "deletedStr": it.get("deletedStr") or "",
            "isImage": ext in img_exts_set,
            "url": "/vault-trash/" + urllib.parse.quote(os.path.basename(tp)) if ext in img_exts_set else None,
        })
    trash_items.sort(key=lambda x: x["daysLeft"])
    return {
        "ok": True, "models": models, "images": images, "ui": ui_items, "audio": audio_items,
        "approvedModels": approved_models, "approvedImages": approved_images,
        "approvedUi": approved_ui, "approvedAudio": approved_audio,
        "trash": trash_items, "projects": projects,
    }


class DashboardHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *args):
        pass

    def send_bytes(self, data, content_type, status=200, extra_headers=None):
        self.close_connection = True
        try:
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Connection", "close")
            if extra_headers:
                for k, v in extra_headers.items():
                    self.send_header(k, v)
            self.end_headers()
            self.wfile.write(data)
            self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
            pass

    def send_json(self, obj, status=200):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_bytes(data, "application/json; charset=utf-8", status=status)

    def read_body(self):
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return ""
        if length > 25 * 1024 * 1024:
            raise ValueError("İstek gövdesi 25 MB sınırını aşıyor.")
        return self.rfile.read(length).decode("utf-8")

    def do_GET(self):
        path = urlparse(self.path).path
        try:
            if path.startswith("/plush/"):
                fname = os.path.basename(path)
                fpath = os.path.join(PLUSH_DIR, fname)
                if os.path.isfile(fpath):
                    with open(fpath, "rb") as f:
                        data = f.read()
                    ctype = mimetypes.guess_type(fpath)[0] or "image/webp"
                    self.send_bytes(data, ctype, extra_headers={"Cache-Control": "public, max-age=86400"})
                else:
                    self.send_bytes(b"Not found", "text/plain", status=404)
            elif path.startswith("/media/"):
                fname = os.path.basename(path)
                fpath = os.path.join(studio_tools.MEDIA_DIR, fname)
                if os.path.isfile(fpath):
                    with open(fpath, "rb") as f:
                        data = f.read()
                    ctype = mimetypes.guess_type(fpath)[0] or "image/jpeg"
                    self.send_bytes(data, ctype, extra_headers={"Cache-Control": "public, max-age=86400"})
                else:
                    self.send_bytes(b"Not found", "text/plain", status=404)
            elif path.startswith("/ai-models/"):
                mod_root = os.path.abspath(studio_tools.load_settings().get("modelsDir") or r"D:\AI Models")
                rel = urllib.parse.unquote(path[len("/ai-models/"):]).lstrip("/\\")
                fpath = os.path.abspath(os.path.join(mod_root, rel))
                if os.path.commonpath([mod_root, fpath]) == mod_root and os.path.isfile(fpath):
                    with open(fpath, "rb") as f:
                        data = f.read()
                    ctype = mimetypes.guess_type(fpath)[0] or "application/octet-stream"
                    self.send_bytes(data, ctype, extra_headers={"Cache-Control": "public, max-age=300"})
                else:
                    self.send_bytes(b"Not found", "text/plain", status=404)
            elif path.startswith("/vault-file/"):
                qs = urllib.parse.parse_qs(urlparse(self.path).query)
                raw_p = (qs.get("p") or [""])[0]
                fpath = os.path.abspath(raw_p) if raw_p else ""
                mod_root = os.path.abspath(studio_tools.load_settings().get("modelsDir") or r"D:\AI Models")
                allowed_roots = [
                    mod_root,
                    os.path.abspath(studio_tools.MEDIA_DIR),
                    os.path.abspath(os.path.join(BASE_DIR, r"Exports")),
                    os.path.abspath(os.path.join(BASE_DIR, r"Audio")),
                    os.path.abspath(os.path.join(BASE_DIR, r"Projects\ui")),
                ]
                is_allowed = any(os.path.commonpath([ar, fpath]) == ar for ar in allowed_roots if os.path.isdir(ar))
                if fpath and is_allowed and os.path.isfile(fpath):
                    with open(fpath, "rb") as f:
                        data = f.read()
                    ctype = mimetypes.guess_type(fpath)[0] or "application/octet-stream"
                    self.send_bytes(data, ctype, extra_headers={"Cache-Control": "public, max-age=300"})
                else:
                    self.send_bytes(b"Not found", "text/plain", status=404)
            elif path.startswith("/vault-trash/"):
                fname = os.path.basename(urllib.parse.unquote(path[len("/vault-trash/"):]))
                fpath = os.path.abspath(os.path.join(VAULT_TRASH_DIR, fname))
                troot = os.path.abspath(VAULT_TRASH_DIR)
                if os.path.commonpath([troot, fpath]) == troot and os.path.isfile(fpath) and fname != "trash_meta.json":
                    with open(fpath, "rb") as f:
                        data = f.read()
                    ctype = mimetypes.guess_type(fpath)[0] or "application/octet-stream"
                    self.send_bytes(data, ctype, extra_headers={"Cache-Control": "no-cache"})
                else:
                    self.send_bytes(b"Not found", "text/plain", status=404)
            elif path == "/api/studio/vault":
                self.send_json(build_vault_payload())
            elif path == "/api/status":
                self.send_json(get_status_payload())
            elif path == "/api/agents":
                self.send_json(openbot_bridge.build_state())
            elif path == "/api/studio/plan":
                self.send_json({"ok": True, "plan": openbot_bridge.load_plan()})
            elif path == "/api/studio/chat":
                store = openbot_bridge.load_chats()
                self.send_json({"ok": True, "tabs": store["tabs"], "models": openbot_bridge.list_planner_models()})
            elif path == "/api/studio/usage":
                self.send_json(openbot_bridge.get_antigravity_usage())
            elif path == "/api/studio/pages":
                self.send_json({"ok": True, "pages": studio_tools.load_pages()})
            elif path == "/api/studio/settings":
                self.send_json({"ok": True, "settings": studio_tools.load_settings()})
            elif path == "/api/studio/local-models":
                self.send_json(openbot_bridge.discover_local_models())
            elif path == "/api/studio/local-apps":
                self.send_json(studio_tools.get_local_apps_status())
            elif path == "/api/peer/status":
                self.send_json(peer_mesh.build_status_payload())
            elif path == "/api/update/check":
                self.send_json(updater.check_update())
            elif path == "/api/peer/info":
                cfg_p = peer_mesh.ensure_peer_identity()
                tok = (self.headers.get("X-Studio-Peer-Token") or "").strip()
                expected = (cfg_p.get("peerToken") or "").strip()
                if not expected or not tok or not hmac.compare_digest(tok, expected):
                    self.send_json({"ok": False, "error": "Unauthorized"}, 401)
                else:
                    self.send_json({
                        "ok": True,
                        "name": cfg_p.get("peerDisplayName") or socket.gethostname(),
                        "teamName": cfg_p.get("teamName") or "",
                        "models": peer_mesh.get_shared_local_models(cfg_p),
                        "roster": peer_mesh.build_public_roster(cfg_p),
                    })
            elif path == "/api/trello":
                if os.path.isfile(TRELLO_BOARDS_PATH):
                    with open(TRELLO_BOARDS_PATH, "rb") as f:
                        self.send_bytes(f.read(), "application/json; charset=utf-8")
                else:
                    self.send_bytes(b'{"boards":[]}', "application/json; charset=utf-8")
            elif path == "/api/trello/auth":
                self.send_json({"connected": os.path.isfile(TRELLO_AUTH_PATH)})
            elif path in ("/extreme_logo.png", "/favicon.ico"):
                lpath = os.path.join(ROOT, "extreme_logo.png")
                if os.path.isfile(lpath):
                    with open(lpath, "rb") as f:
                        self.send_bytes(f.read(), "image/png", extra_headers={"Cache-Control": "public, max-age=86400"})
                else:
                    self.send_bytes(b"", "image/png", status=404)
            else:
                idx_path = os.path.join(ROOT, "index.html")
                with open(idx_path, "rb") as f:
                    self.send_bytes(f.read(), "text/html; charset=utf-8", extra_headers={"Cache-Control": "no-cache"})
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass
        except Exception as exc:
            self.send_json({"ok": False, "error": str(exc)}, status=500)

    def do_POST(self):
        path = urlparse(self.path).path
        try:
            if path == "/api/trello/auth":
                body = json.loads(self.read_body() or "{}")
                auth_obj = {"apiKey": str(body.get("apiKey", "")), "token": str(body.get("token", ""))}
                with open(TRELLO_AUTH_PATH, "w", encoding="utf-8") as f:
                    json.dump(auth_obj, f)
                proc = subprocess.run(
                    [sys.executable, TRELLO_SYNC_SCRIPT],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    creationflags=0x08000000,
                )
                if proc.returncode != 0:
                    self.send_json({"ok": False, "error": (proc.stderr or proc.stdout).strip()}, status=400)
                else:
                    self.send_bytes(proc.stdout.strip().encode("utf-8"), "application/json; charset=utf-8")
            elif path == "/api/trello/sync":
                proc = subprocess.run(
                    [sys.executable, TRELLO_SYNC_SCRIPT],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    creationflags=0x08000000,
                )
                if proc.returncode != 0:
                    self.send_json({"ok": False, "error": (proc.stderr or proc.stdout).strip()}, status=400)
                else:
                    self.send_bytes(proc.stdout.strip().encode("utf-8"), "application/json; charset=utf-8")
            elif path == "/api/studio/plan":
                body = json.loads(self.read_body() or "{}")
                res = openbot_bridge.cmd_plan(body)
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/plan":
                self.send_json({"ok": True, "plan": openbot_bridge.load_plan()})
            elif path == "/api/studio/chat":
                body = json.loads(self.read_body() or "{}")
                res = openbot_bridge.cmd_chat(body)
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/open-folder":
                body = json.loads(self.read_body() or "{}")
                target = os.path.abspath(str(body.get("path") or ""))
                mod_root = os.path.abspath(studio_tools.load_settings().get("modelsDir") or r"D:\AI Models")
                med_root = os.path.abspath(studio_tools.MEDIA_DIR)
                allowed = any(
                    os.path.commonpath([root, target]) == root
                    for root in (mod_root, med_root)
                )
                if not (allowed and os.path.exists(target)):
                    self.send_json({"ok": False, "error": "Geçersiz yol"}, status=400)
                else:
                    if body.get("mode") == "blender" and target.lower().endswith(".blend"):
                        studio_tools.tool_app_control("open", "blender")
                        blender_exe = studio_tools._resolve_app_path("blender")
                        if blender_exe:
                            subprocess.Popen([blender_exe, target], creationflags=0x08000000)
                    else:
                        subprocess.Popen(["explorer.exe", f"/select,{target}"])
                    self.send_json({"ok": True})
            elif path == "/api/studio/vault/approve":
                body = json.loads(self.read_body() or "{}")
                target = os.path.abspath(str(body.get("path") or ""))
                mod_root = os.path.abspath(studio_tools.load_settings().get("modelsDir") or r"D:\AI Models")
                med_root = os.path.abspath(studio_tools.MEDIA_DIR)
                allowed = any(
                    os.path.commonpath([root, target]) == root
                    for root in (mod_root, med_root)
                )
                if not (allowed and os.path.exists(target)):
                    self.send_json({"ok": False, "error": "Geçersiz yol"}, status=400)
                else:
                    app_map = load_vault_approved()
                    if body.get("approved", True):
                        app_map[target] = {
                            "note": str(body.get("note") or "").strip(),
                            "approvedAt": datetime.now().strftime("%d.%m %H:%M"),
                        }
                    else:
                        app_map.pop(target, None)
                    save_vault_approved(app_map)
                    self.send_json({"ok": True, "vault": build_vault_payload()})
            elif path == "/api/studio/vault/trash":
                import shutil
                body = json.loads(self.read_body() or "{}")
                action = body.get("action") or "trash"
                if action == "trash":
                    target = os.path.abspath(str(body.get("path") or ""))
                    mod_root = os.path.abspath(studio_tools.load_settings().get("modelsDir") or r"D:\AI Models")
                    med_root = os.path.abspath(studio_tools.MEDIA_DIR)
                    allowed = any(os.path.commonpath([root, target]) == root for root in (mod_root, med_root))
                    if not (allowed and os.path.isfile(target)):
                        self.send_json({"ok": False, "error": "Geçersiz dosya"}, status=400)
                    else:
                        os.makedirs(VAULT_TRASH_DIR, exist_ok=True)
                        tid = f"{int(time.time()*1000)}"
                        fn = os.path.basename(target)
                        tpath = os.path.join(VAULT_TRASH_DIR, f"{tid}_{fn}")
                        st = os.stat(target)
                        shutil.move(target, tpath)
                        app_map = load_vault_approved()
                        if target in app_map:
                            app_map.pop(target, None)
                            save_vault_approved(app_map)
                        items = load_trash_meta()
                        items.append({
                            "id": tid,
                            "name": fn,
                            "originalPath": target,
                            "trashPath": tpath,
                            "project": str(body.get("project") or "Genel"),
                            "ext": os.path.splitext(fn)[1].lstrip(".").upper(),
                            "sizeKb": round(st.st_size / 1024, 1),
                            "deletedAt": time.time(),
                            "deletedStr": datetime.now().strftime("%d.%m %H:%M"),
                        })
                        save_trash_meta(items)
                        self.send_json({"ok": True, "vault": build_vault_payload()})
                elif action == "purge_all":
                    items = load_trash_meta()
                    for it in items:
                        tp = it.get("trashPath") or ""
                        if tp and os.path.isfile(tp):
                            try:
                                os.remove(tp)
                            except Exception:
                                pass
                    save_trash_meta([])
                    self.send_json({"ok": True, "vault": build_vault_payload()})
                elif action in ("restore", "purge"):
                    tid = str(body.get("id") or "")
                    items = load_trash_meta()
                    kept = []
                    for it in items:
                        if str(it.get("id")) != tid:
                            kept.append(it)
                            continue
                        tp = it.get("trashPath") or ""
                        op = it.get("originalPath") or ""
                        if action == "restore" and tp and os.path.isfile(tp) and op:
                            os.makedirs(os.path.dirname(op), exist_ok=True)
                            shutil.move(tp, op)
                        elif action == "purge" and tp and os.path.isfile(tp):
                            os.remove(tp)
                    save_trash_meta(kept)
                    self.send_json({"ok": True, "vault": build_vault_payload()})
                else:
                    self.send_json({"ok": False, "error": "Geçersiz işlem"}, status=400)
            elif path == "/api/studio/service-toggle":
                body = json.loads(self.read_body() or "{}")
                svc = (body.get("service") or "").strip().lower()
                if svc in ("blender", "modly"):
                    is_up = bool(studio_tools.tool_app_control("status", svc).get("running"))
                    if svc == "modly" and not is_up:
                        is_up = test_local_port(8766) or test_local_port(8765)
                    res = studio_tools.tool_app_control("close" if is_up else "open", svc)
                    _STATUS_CACHE["ts"] = 0.0
                    self.send_json({"ok": bool(res.get("ok")), "running": not is_up, "services": get_status_payload()["services"]})
                elif svc == "fooocus":
                    is_up = test_local_port(7865)
                    if is_up:
                        subprocess.run(
                            ["powershell", "-NoProfile", "-Command",
                             "Get-CimInstance Win32_Process -Filter \"Name='python.exe'\" | Where-Object { $_.CommandLine -like '*entry_with_update.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"],
                            creationflags=0x08000000,
                            timeout=10,
                        )
                    else:
                        studio_tools._ensure_local_image_server()
                    _STATUS_CACHE["ts"] = 0.0
                    self.send_json({"ok": True, "running": not is_up, "services": get_status_payload()["services"]})
                elif svc == "freellmapi":
                    active_port = _detect_freellmapi_port()
                    is_up = active_port is not None
                    if is_up:
                        subprocess.run(
                            ["powershell", "-NoProfile", "-Command",
                             f"Get-NetTCPConnection -LocalPort {active_port} -ErrorAction SilentlyContinue | ForEach-Object {{ Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }}; Stop-Process -Name FreeLLMAPI -Force -ErrorAction SilentlyContinue"],
                            creationflags=0x08000000,
                            timeout=10,
                        )
                    else:
                        scratch_flm = os.path.join(os.environ.get("USERPROFILE", ""), ".gemini", "antigravity", "scratch", "freellmapi")
                        candidates = [
                            os.path.join(os.environ.get("USERPROFILE", ""), "Desktop", "FreeLLMAPI-Baslat.bat"),
                            os.path.join(scratch_flm, "package.json"),
                            os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs", "freellmapi-desktop", "FreeLLMAPI.exe"),
                            os.path.join(os.environ.get("USERPROFILE", ""), "Desktop", "FreeLLMAPI.lnk"),
                        ]
                        target = next((c for c in candidates if c and os.path.isfile(c)), None)
                        if target:
                            if target.lower().endswith(".bat"):
                                subprocess.Popen(
                                    ["cmd.exe", "/c", target],
                                    cwd=os.path.dirname(target),
                                    creationflags=0x08000000,
                                    stdout=subprocess.DEVNULL,
                                    stderr=subprocess.DEVNULL,
                                )
                            elif target.lower().endswith("package.json"):
                                env_flm = os.environ.copy()
                                env_flm["NODE_OPTIONS"] = "--use-system-ca"
                                subprocess.Popen(
                                    ["cmd.exe", "/c", "npm.cmd", "run", "dev"],
                                    cwd=os.path.dirname(target),
                                    env=env_flm,
                                    creationflags=0x08000000,
                                    stdout=subprocess.DEVNULL,
                                    stderr=subprocess.DEVNULL,
                                )
                            elif target.lower().endswith(".lnk"):
                                os.startfile(target)
                            else:
                                subprocess.Popen(
                                    [target],
                                    cwd=os.path.dirname(target),
                                    stdout=subprocess.DEVNULL,
                                    stderr=subprocess.DEVNULL,
                                )
                            for _ in range(12):
                                time.sleep(0.5)
                                if _detect_freellmapi_port() is not None:
                                    break
                        else:
                            self.send_json({"ok": False, "error": "FreeLLMAPI bulunamadı (FreeLLMAPI.exe / .bat)"}, status=404)
                            return
                    _STATUS_CACHE["ts"] = 0.0
                    self.send_json({"ok": True, "running": _detect_freellmapi_port() is not None, "services": get_status_payload()["services"]})
                else:
                    self.send_json({"ok": False, "error": "Bilinmeyen servis"}, status=400)
            elif path == "/api/studio/pages":
                body = json.loads(self.read_body() or "{}")
                if body.get("action") == "delete" and body.get("pageId"):
                    self.send_json(studio_tools.tool_delete_dashboard_page(body["pageId"]))
                else:
                    self.send_json({"ok": True, "pages": studio_tools.load_pages()})
            elif path == "/api/studio/settings":
                body = json.loads(self.read_body() or "{}")
                saved = studio_tools.save_settings(body)
                self.send_json({"ok": True, "settings": saved})
            elif path == "/api/studio/local-apps/install":
                body = json.loads(self.read_body() or "{}")
                self.send_json(studio_tools.start_local_app_install(body.get("appId")))
            elif path == "/api/studio/local-apps/launch":
                body = json.loads(self.read_body() or "{}")
                self.send_json(studio_tools.launch_local_app(body.get("appId")))
            elif path == "/api/studio/local-apps/stop":
                body = json.loads(self.read_body() or "{}")
                self.send_json(studio_tools.stop_local_app(body.get("appId")))
            elif path == "/api/studio/local-apps/launch-all":
                self.send_json(studio_tools.launch_all_installed())
            elif path == "/api/agents/manage":
                body = json.loads(self.read_body() or "{}")
                self.send_json(openbot_bridge.manage_studio_agent(body))
            elif path == "/api/peer/refresh":
                self.send_json({"ok": True, "peers": peer_mesh.refresh_peers(), "peerModels": peer_mesh.get_peer_model_entries()})
            elif path == "/api/peer/add":
                body = json.loads(self.read_body() or "{}")
                try:
                    self.send_json(peer_mesh.add_peer(body))
                except Exception as exc:
                    self.send_json({"ok": False, "error": str(exc)}, 400)
            elif path == "/api/peer/remove":
                body = json.loads(self.read_body() or "{}")
                self.send_json(peer_mesh.remove_peer(body.get("id", "")))
            elif path == "/api/peer/team/create":
                body = json.loads(self.read_body() or "{}")
                self.send_json(peer_mesh.set_team_leader(body.get("name", "")))
            elif path == "/api/peer/team/dissolve":
                self.send_json(peer_mesh.leave_or_dissolve_team())
            elif path == "/api/peer/join":
                cfg_p = peer_mesh.ensure_peer_identity()
                tok = (self.headers.get("X-Studio-Peer-Token") or "").strip()
                expected = (cfg_p.get("peerToken") or "").strip()
                if not expected or not tok or not hmac.compare_digest(tok, expected):
                    self.send_json({"ok": False, "error": "Unauthorized"}, 401)
                else:
                    body = json.loads(self.read_body() or "{}")
                    self.send_json(peer_mesh.handle_incoming_peer_join(body))
            elif path == "/api/peer/leave":
                cfg_p = peer_mesh.ensure_peer_identity()
                tok = (self.headers.get("X-Studio-Peer-Token") or "").strip()
                expected = (cfg_p.get("peerToken") or "").strip()
                if not expected or not tok or not hmac.compare_digest(tok, expected):
                    self.send_json({"ok": False, "error": "Unauthorized"}, 401)
                else:
                    body = json.loads(self.read_body() or "{}")
                    self.send_json(peer_mesh.handle_incoming_peer_leave(body))
            elif path == "/api/peer/toggle":
                body = json.loads(self.read_body() or "{}")
                self.send_json(peer_mesh.toggle_peer(body.get("id", "")))
            elif path == "/api/peer/tunnel/start":
                self.send_json({"ok": True, "tunnel": peer_mesh.start_tunnel()})
            elif path == "/api/peer/tunnel/stop":
                self.send_json({"ok": True, "tunnel": peer_mesh.stop_tunnel()})
            elif path == "/api/peer/p2p/start":
                self.send_json({"ok": True, "p2p": peer_mesh.start_p2p()})
            elif path == "/api/peer/p2p/stop":
                self.send_json({"ok": True, "p2p": peer_mesh.stop_p2p()})
            elif path == "/api/update/apply":
                self.send_json(updater.apply_update())
            elif path == "/api/peer/token/regen":
                self.send_json({"ok": True, "token": peer_mesh.regenerate_peer_token()})
            elif path == "/api/peer/share-settings":
                body = json.loads(self.read_body() or "{}")
                cfg_p = peer_mesh.ensure_peer_identity()
                if "enabled" in body:
                    cfg_p["peerEnabled"] = bool(body["enabled"])
                if "displayName" in body:
                    cfg_p["peerDisplayName"] = (body.get("displayName") or "").strip() or socket.gethostname()
                if isinstance(body.get("shareServices"), dict):
                    cfg_p["peerShareServices"] = body["shareServices"]
                if isinstance(body.get("sharedModels"), list):
                    cfg_p["peerSharedModels"] = [str(x).strip() for x in body["sharedModels"] if str(x).strip()]
                    cfg_p["peerShareCustom"] = True
                if "shareCustom" in body:
                    cfg_p["peerShareCustom"] = bool(body["shareCustom"])
                studio_tools.save_settings(cfg_p)
                self.send_json(peer_mesh.build_status_payload())
            elif path == "/api/peer/chat":
                cfg_p = peer_mesh.ensure_peer_identity()
                tok = (self.headers.get("X-Studio-Peer-Token") or "").strip()
                expected = (cfg_p.get("peerToken") or "").strip()
                if not expected or not tok or not hmac.compare_digest(tok, expected):
                    self.send_json({"ok": False, "error": "Unauthorized"}, 401)
                else:
                    body = json.loads(self.read_body() or "{}")
                    try:
                        self.send_json(peer_mesh.handle_incoming_peer_chat(body))
                    except Exception as exc:
                        self.send_json({"ok": False, "error": str(exc)}, 502)
            elif path == "/api/studio/providers/discover":
                body = json.loads(self.read_body() or "{}")
                res = openbot_bridge.discover_provider_models(
                    base_url=body.get("baseUrl", ""),
                    api_key=body.get("apiKey", ""),
                    headers=body.get("headers"),
                    provider_id=body.get("providerId", ""),
                )
                self.send_json(res)
            elif path == "/api/studio/providers/test":
                body = json.loads(self.read_body() or "{}")
                res = openbot_bridge.test_provider_connection(
                    provider_id=body.get("providerId", ""),
                    base_url=body.get("baseUrl", ""),
                    api_key=body.get("apiKey", ""),
                    model_id=body.get("modelId", ""),
                    headers=body.get("headers"),
                )
                self.send_json(res)
            elif path == "/api/studio/providers/save":
                body = json.loads(self.read_body() or "{}")
                cfg = studio_tools.load_settings()
                cps = list(cfg.get("customProviders") or [])
                action = (body.get("action") or "upsert").strip()
                if action == "delete":
                    pid = (body.get("id") or "").strip()
                    cps = [x for x in cps if isinstance(x, dict) and str(x.get("id") or "").strip() != pid]
                    saved = studio_tools.save_settings({"customProviders": cps})
                    self.send_json({"ok": True, "settings": saved, "models": openbot_bridge.list_planner_models()})
                else:
                    prov = body.get("provider") if isinstance(body.get("provider"), dict) else body
                    pid = (prov.get("id") or "").strip().lower()
                    name = (prov.get("name") or pid).strip()
                    burl = (prov.get("baseUrl") or "").strip().rstrip("/")
                    if not pid or not burl:
                        self.send_json({"ok": False, "error": "Sağlayıcı ID ve Base URL zorunludur."}, status=400)
                        return
                    prev = next((x for x in cps if isinstance(x, dict) and str(x.get("id") or "").strip() == pid), None)
                    new_key = (prov.get("apiKey") or "").strip()
                    if not new_key and not prov.get("clearKey") and prev:
                        new_key = (prev.get("apiKey") or prev.get("secret") or "").strip()
                    entry = {
                        "id": pid,
                        "name": name,
                        "baseUrl": burl,
                        "apiKey": new_key,
                        "models": prov.get("models") if isinstance(prov.get("models"), list) else [],
                        "headers": prov.get("headers") if isinstance(prov.get("headers"), list) else [],
                        "enabled": prov.get("enabled", True) is not False,
                    }
                    cps = [x for x in cps if isinstance(x, dict) and str(x.get("id") or "").strip() != pid]
                    cps.append(entry)
                    saved = studio_tools.save_settings({"customProviders": cps})
                    self.send_json({"ok": True, "settings": saved, "models": openbot_bridge.list_planner_models()})
            elif path == "/api/studio/chat/clear":
                body = json.loads(self.read_body() or "{}")
                tab_id = body.get("tabId", "tab-1")
                action = body.get("action", "clear")
                store = openbot_bridge.load_chats()
                if action == "new":
                    nid = f"tab-{int(time.time()*1000)}"
                    store["tabs"].append({"id": nid, "title": "Sohbet", "messages": [], "model": openbot_bridge._default_chat_model()})
                    openbot_bridge.save_chats(store)
                    self.send_json({"ok": True, "tabs": store["tabs"], "activeTab": nid})
                elif action == "set_model":
                    mdl = (body.get("model") or "").strip()
                    openbot_bridge.save_tab_model(tab_id, mdl)
                    self.send_json({"ok": True, "tabs": openbot_bridge.load_chats()["tabs"], "activeTab": tab_id})
                elif action == "close" and len(store["tabs"]) > 1:
                    store["tabs"] = [t for t in store["tabs"] if t["id"] != tab_id]
                    openbot_bridge.save_chats(store)
                    self.send_json({"ok": True, "tabs": store["tabs"], "activeTab": store["tabs"][0]["id"]})
                else:
                    openbot_bridge.save_chat([], tab_id)
                    openbot_bridge.save_tab_compact(tab_id, "", 0)
                    self.send_json({"ok": True, "tabs": openbot_bridge.load_chats()["tabs"], "activeTab": tab_id})
            elif path == "/api/studio/chat/compact":
                body = json.loads(self.read_body() or "{}")
                self.send_json(openbot_bridge.cmd_compact(body))
            elif path == "/api/studio/chat/handoff":
                body = json.loads(self.read_body() or "{}")
                self.send_json(openbot_bridge.cmd_handoff(body))
            elif path == "/api/studio/approve":
                body = json.loads(self.read_body() or "{}")
                if body.get("fromChat"):
                    plan_obj = openbot_bridge.load_plan()
                    if not plan_obj:
                        self.send_json({"ok": False, "error": "Onaylanacak aktif taslak plan bulunamadı."}, status=400)
                        return
                    plan_obj["sourceTabId"] = body.get("sourceTabId") or "tab-1"
                else:
                    plan_obj = body
                    if not plan_obj.get("sourceTabId"):
                        plan_obj["sourceTabId"] = "tab-1"
                plan_obj["status"] = "approved"
                plan_obj["approvedAt"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                openbot_bridge.save_plan(plan_obj)
                subprocess.Popen(
                    [sys.executable, BRIDGE_SCRIPT, "run"],
                    creationflags=0x08000000,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                self.send_json({"ok": True, "plan": plan_obj})
            elif path == "/api/studio/reset":
                if os.path.exists(STUDIO_PLAN_PATH):
                    os.remove(STUDIO_PLAN_PATH)
                self.send_json({"ok": True})
            else:
                self.send_json({"ok": False, "error": "Not found"}, status=404)
        except Exception as exc:
            self.send_json({"ok": False, "error": str(exc)}, status=500)


if __name__ == "__main__":
    import atexit
    import signal

    def _shutdown_p2p(*_args):
        try:
            peer_mesh.stop_all_p2p()
        except Exception:
            pass

    atexit.register(_shutdown_p2p)
    for _sig in (getattr(signal, "SIGTERM", None), getattr(signal, "SIGINT", None)):
        if _sig is not None:
            try:
                signal.signal(_sig, lambda *a: (_shutdown_p2p(), sys.exit(0)))
            except Exception:
                pass
    try:
        peer_mesh.start_peer_listener()
        if peer_mesh.ensure_peer_identity().get("peerEnabled", True) is not False:
            peer_mesh.start_p2p()
    except Exception:
        pass
    class FastThreadingHTTPServer(ThreadingHTTPServer):
        allow_reuse_address = True
        request_queue_size = 128
        daemon_threads = True

    server = FastThreadingHTTPServer(("127.0.0.1", PORT), DashboardHandler)
    print(f"Game Studio Mission Control (Threaded): http://127.0.0.1:{PORT}/", flush=True)
    server.serve_forever()
