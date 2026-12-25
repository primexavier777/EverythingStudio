import json
import os
import shutil
import subprocess
import tempfile
import urllib.error
import urllib.request

from paths import DASHBOARD_DIR

REPO = "primexavier777/EverythingStudio"
BRANCH = "main"
VERSION_FILE = os.path.join(DASHBOARD_DIR, "VERSION")
RAW_BASE = f"https://raw.githubusercontent.com/{REPO}/{BRANCH}"
RELEASE_API = f"https://api.github.com/repos/{REPO}/releases/latest"

# Files updated directly via hot-update from GitHub main
MANAGED_FILES = [
    "index.html",
    "manifest.json",
    "css/app.css",
    "css/redesign.css",
    "js/app.js",
    "js/sistem_modal.js",
    "js/runtime.js",
    "js/openbot_ext.js",
    "js/voice.js",
    "js/vendor/model-viewer.min.js",
    "server.py",
    "peer_mesh.py",
    "studio_tools.py",
    "studio_bridge.py",
    "studio_collab.py",
    "studio_governance.py",
    "studio_runtime.py",
    "studio_memory_rag.py",
    "studio_protocols.py",
    "studio_sandbox.py",
    "studio_perf.py",
    "studio_trace.py",
    "studio_security.py",
    "studio_plugins.py",
    "plugins/hello_metanova/manifest.json",
    "plugins/hello_metanova/plugin.py",
    "acp_bridge.py",
    "paths.py",
    "updater.py",
    "sync_trello.py",
    "blender_autostart.py",
]


def get_local_version():
    try:
        with open(VERSION_FILE, "r", encoding="utf-8") as f:
            v = f.read().strip().lstrip("vV")
            return v or "1.0.0"
    except Exception:
        return "1.0.0"


def _parse_ver(v):
    raw = (v or "").strip().lstrip("vV").split("-")[0]
    parts = []
    for p in raw.split("."):
        try:
            parts.append(int(p))
        except ValueError:
            parts.append(0)
    while len(parts) < 3:
        parts.append(0)
    return tuple(parts[:3])


def _http_get_bytes(url, timeout=10, headers=None):
    import time as _time
    if "raw.githubusercontent.com" in url:
        sep = "&" if "?" in url else "?"
        url = f"{url}{sep}t={int(_time.time() * 1000)}"
    hdrs = {"User-Agent": "MetaNova-Updater/1.0", "Cache-Control": "no-cache, no-store", "Pragma": "no-cache"}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, headers=hdrs)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def check_update():
    local = get_local_version()
    local_t = _parse_ver(local)

    # 1. Check raw VERSION on main (fast, no manual release upload needed)
    remote_ver = ""
    mode = "hot"
    download_url = ""
    release_notes = ""

    try:
        raw_v = _http_get_bytes(f"{RAW_BASE}/VERSION", timeout=6).decode("utf-8", errors="ignore").strip().lstrip("vV")
        if raw_v and _parse_ver(raw_v) > local_t:
            remote_ver = raw_v
            mode = "hot"
    except Exception:
        pass

    # 2. Also check GitHub Releases latest (if a newer installer release exists)
    try:
        rel = json.loads(_http_get_bytes(RELEASE_API, timeout=6).decode("utf-8"))
        tag = (rel.get("tag_name") or "").strip().lstrip("vV")
        if tag and _parse_ver(tag) > local_t and _parse_ver(tag) >= _parse_ver(remote_ver or local):
            assets = rel.get("assets") or []
            exe_asset = next((a for a in assets if (a.get("name") or "").lower().endswith(".exe")), None)
            if exe_asset:
                remote_ver = tag
                download_url = exe_asset.get("browser_download_url") or ""
                release_notes = (rel.get("body") or "")[:400]
                # Prefer hot-update from main whenever VERSION matches/exists so auto-update
                # never kills its own parent process tree via silent installer.
                if mode != "hot":
                    mode = "installer"
    except Exception:
        pass

    has_update = bool(remote_ver and _parse_ver(remote_ver) > local_t)
    return {
        "ok": True,
        "localVersion": local,
        "remoteVersion": remote_ver or local,
        "hasUpdate": has_update,
        "mode": mode,
        "downloadUrl": download_url,
        "notes": release_notes,
        "repo": REPO,
    }


def apply_update(prefer_installer=False):
    info = check_update()
    if not info.get("hasUpdate"):
        return {"ok": True, "updated": False, "message": f"Zaten güncelsin (v{info['localVersion']})."}

    # Mode A: Installer (.exe) update — only when explicitly requested (or no hot version on main).
    # Running a silent installer from inside the app with /CLOSEAPPLICATIONS can terminate the
    # updater process tree mid-flight, so default to atomic hot-update for reliability.
    if (prefer_installer or info.get("mode") == "installer") and info.get("downloadUrl"):
        try:
            tmp_exe = os.path.join(tempfile.gettempdir(), "MetaNova-Update.exe")
            log_path = os.path.join(tempfile.gettempdir(), "metanova_update.log")
            data = _http_get_bytes(info["downloadUrl"], timeout=120)
            with open(tmp_exe, "wb") as f:
                f.write(data)
            creation = getattr(subprocess, "DETACHED_PROCESS", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
            subprocess.Popen(
                [tmp_exe, "/SP-", "/SILENT", "/CLOSEAPPLICATIONS", "/RESTARTAPPLICATIONS", f"/LOG={log_path}"],
                creationflags=creation,
                close_fds=True,
            )
            return {
                "ok": True,
                "updated": True,
                "mode": "installer",
                "version": info["remoteVersion"],
                "restartRequired": True,
                "message": f"v{info['remoteVersion']} kurulumu başlatıldı. Uygulama yeniden başlayacak.",
            }
        except Exception as exc:
            return {"ok": False, "error": f"Kurulum indirilemedi: {exc}"}

    # Mode B: Hot-update directly from GitHub main (no manual .exe build needed!)
    backup_dir = os.path.join(DASHBOARD_DIR, ".update_backup")
    os.makedirs(backup_dir, exist_ok=True)
    updated_files = []
    errors = []

    for rel_path in MANAGED_FILES:
        dst = os.path.join(DASHBOARD_DIR, rel_path)
        try:
            raw = _http_get_bytes(f"{RAW_BASE}/{rel_path}", timeout=20)
            if not raw:
                continue
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            if os.path.isfile(dst):
                shutil.copy2(dst, os.path.join(backup_dir, rel_path.replace("/", "_")))
            tmp = dst + ".upd"
            with open(tmp, "wb") as f:
                f.write(raw)
            os.replace(tmp, dst)
            updated_files.append(rel_path)
        except urllib.error.HTTPError as exc:
            if exc.code != 404:
                errors.append(f"{rel_path}: HTTP {exc.code}")
        except Exception as exc:
            errors.append(f"{rel_path}: {exc}")

    if not updated_files:
        return {"ok": False, "error": "Hiçbir dosya indirilemedi: " + "; ".join(errors)}

    # Update VERSION last and only when all managed files succeeded so a partial
    # download never tricks future checks into thinking the app is up to date.
    if not errors:
        try:
            ver_bytes = _http_get_bytes(f"{RAW_BASE}/VERSION", timeout=10)
            if ver_bytes:
                ver_dst = os.path.join(DASHBOARD_DIR, "VERSION")
                if os.path.isfile(ver_dst):
                    shutil.copy2(ver_dst, os.path.join(backup_dir, "VERSION"))
                ver_tmp = ver_dst + ".upd"
                with open(ver_tmp, "wb") as f:
                    f.write(ver_bytes)
                os.replace(ver_tmp, ver_dst)
                updated_files.append("VERSION")
        except Exception as exc:
            errors.append(f"VERSION: {exc}")

    return {
        "ok": True,
        "updated": True,
        "mode": "hot",
        "version": info["remoteVersion"],
        "updatedFiles": updated_files,
        "errors": errors,
        "restartRequired": True,
        "message": f"v{info['remoteVersion']} uygulandı ({len(updated_files)} dosya). Değişiklikler için uygulamayı yeniden başlat.",
    }
