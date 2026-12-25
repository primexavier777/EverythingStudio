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
import urllib.request
import html

import hmac
import re
import base64
import tempfile
import asyncio
import studio_bridge
import studio_runtime
import studio_collab
import studio_governance
import studio_memory_rag
import studio_perf
import studio_plugins
import studio_protocols
import studio_sandbox
import studio_security
import studio_trace
import studio_tools
import peer_mesh
import updater

import io
import wave
from collections import OrderedDict

_WHISPER_LOCK = threading.Lock()
_WHISPER_MODELS = {}
_WHISPER_DEFAULT_MODEL = "small"
_SILERO_LOCK = threading.Lock()
_SILERO_VAD = None


def _get_silero_vad():
    global _SILERO_VAD
    if _SILERO_VAD is not None:
        return _SILERO_VAD
    with _SILERO_LOCK:
        if _SILERO_VAD is None:
            from silero_vad import load_silero_vad
            _SILERO_VAD = load_silero_vad(onnx=True)
    return _SILERO_VAD
_PIPER_LOCK = threading.Lock()
_PIPER_VOICE = None
_PIPER_MODEL_PATH = os.path.join(_THIS_DIR, "models", "piper", "tr_TR-dfki-medium.onnx")
_TRUSTSTORE_OK = False
try:
    import truststore as _truststore
    _truststore.inject_into_ssl()
    _TRUSTSTORE_OK = True
except Exception:
    _TRUSTSTORE_OK = False

_TTS_CACHE_LOCK = threading.Lock()
_TTS_CACHE = OrderedDict()  # (engine, voice, rate, text) -> (content_type, bytes)
_TTS_CACHE_MAX = 64

_VOICE_STATS_LOCK = threading.Lock()
_VOICE_STATS = {
    "last_stt_ms": 0,
    "last_decode_ms": 0,
    "last_stt_total_ms": 0,
    "last_stt_filtered": False,
    "stt_calls": 0,
    "stt_filtered_count": 0,
    "last_tts_ms": 0,
    "last_tts_engine": "",
    "tts_calls": 0,
    "tts_cache_hits": 0,
}

_WHISPER_HALLUCINATION_RE = re.compile(
    r"^\s*(?:"
    r"bismillah(?:irrahmanirrahim)?|"
    r"selamün\s*aleyküm|"
    r"izlediğiniz için teşekkür(?:ler| ederim)|"
    r"abone ol(?:mayı unutmayın)?|"
    r"altyazı\s*(?:m\.?\s*k\.?|yapan|ekibi)?|"
    r"teşekkür(?:ler| ederim)|"
    r"görüşmek üzere|"
    r"beğenmeyi unutmayın|"
    r"thank you for watching|"
    r"thanks for watching|"
    r"subscribe to my channel|"
    r"subtitles by"
    r")[.!?\s]*$",
    re.IGNORECASE,
)


def _strip_md_for_tts(text):
    s = str(text or "")
    s = re.sub(r"```[\s\S]*?```", " kod bloğu eklendi. ", s)
    s = re.sub(r"`([^`]+)`", r"\1", s)
    s = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", s)
    s = re.sub(r"https?://\S+", "", s)
    s = re.sub(r"[*_~#>|•→✓🔁⚡🎙️🔊⏳🧠⏹]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s[:900]


def _get_whisper_model(model_name=None):
    name = str(model_name or _WHISPER_DEFAULT_MODEL).strip().lower()
    if name not in ("base", "small"):
        name = _WHISPER_DEFAULT_MODEL
    if name in _WHISPER_MODELS:
        return _WHISPER_MODELS[name], name
    with _WHISPER_LOCK:
        if name not in _WHISPER_MODELS:
            from faster_whisper import WhisperModel
            _WHISPER_MODELS[name] = WhisperModel(name, device="cpu", compute_type="int8")
    return _WHISPER_MODELS[name], name


def _get_piper_voice():
    global _PIPER_VOICE
    if _PIPER_VOICE is not None:
        return _PIPER_VOICE
    if not os.path.exists(_PIPER_MODEL_PATH):
        return None
    with _PIPER_LOCK:
        if _PIPER_VOICE is None:
            from piper import PiperVoice
            _PIPER_VOICE = PiperVoice.load(_PIPER_MODEL_PATH)
    return _PIPER_VOICE


def _normalize_speech_f32(audio_np):
    import numpy as np
    if audio_np is None or len(audio_np) == 0:
        return audio_np
    audio_np = audio_np - float(np.mean(audio_np))
    peak = float(np.max(np.abs(audio_np)))
    if peak > 1e-4:
        # Sadece hafif ve doğrusal kazanç (dynaudnorm gibi ilk ünsüzü ezmez)
        gain = min(8.0, 0.85 / peak)
        if gain > 1.05 or peak > 0.98:
            audio_np = np.clip(audio_np * gain, -1.0, 1.0)
    return audio_np.astype(np.float32, copy=False)


def _decode_audio_to_f32(raw_audio, ext=".webm"):
    import io
    import numpy as np
    import shutil
    import wave
    # Fast path: istemciden gelen 16kHz mono PCM WAV'ı ffmpeg olmadan doğrudan çöz (~1ms)
    if ext == ".wav" and raw_audio[:4] == b"RIFF":
        try:
            with wave.open(io.BytesIO(raw_audio), "rb") as wf:
                sr = wf.getframerate()
                ch = wf.getnchannels()
                sw = wf.getsampwidth()
                if sr == 16000 and ch == 1 and sw == 2:
                    frames = wf.readframes(wf.getnframes())
                    if frames:
                        arr = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
                        return _normalize_speech_f32(arr)
        except Exception:
            pass
    ffmpeg_bin = shutil.which("ffmpeg") or "ffmpeg"
    flags = 0x08000000 if os.name == "nt" else 0
    # Sadece 80Hz altı uğultuyu kes; konuşma başını bozmamak için dynaudnorm yerine doğrusal kazanç kullan
    af_chain = "highpass=f=80"
    if ext in (".webm", ".ogg", ".wav"):
        ff_res = subprocess.run(
            [ffmpeg_bin, "-nostdin", "-v", "error", "-i", "pipe:0", "-af", af_chain, "-f", "s16le", "-ac", "1", "-ar", "16000", "pipe:1"],
            input=raw_audio,
            capture_output=True,
            timeout=20,
            creationflags=flags,
        )
        if ff_res.returncode == 0 and ff_res.stdout:
            return _normalize_speech_f32(np.frombuffer(ff_res.stdout, dtype=np.int16).astype(np.float32) / 32768.0)
    # Fallback path: temp file for seek-required formats (e.g. mp4/m4a)
    tmp_path = None
    try:
        fd, tmp_path = tempfile.mkstemp(suffix=ext, prefix="mn_voice_")
        with os.fdopen(fd, "wb") as f:
            f.write(raw_audio)
        ff_res = subprocess.run(
            [ffmpeg_bin, "-nostdin", "-v", "error", "-i", tmp_path, "-af", af_chain, "-f", "s16le", "-ac", "1", "-ar", "16000", "pipe:1"],
            capture_output=True,
            timeout=20,
            creationflags=flags,
        )
        if ff_res.returncode != 0 or not ff_res.stdout:
            err_txt = (ff_res.stderr or b"").decode("utf-8", errors="ignore").strip()
            raise RuntimeError(f"Ses çözülemedi: {err_txt or 'ffmpeg boş çıktı'}")
        return _normalize_speech_f32(np.frombuffer(ff_res.stdout, dtype=np.int16).astype(np.float32) / 32768.0)
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass


def _tts_cache_get(key):
    with _TTS_CACHE_LOCK:
        hit = _TTS_CACHE.get(key)
        if hit is not None:
            _TTS_CACHE.move_to_end(key)
        return hit


def _tts_cache_put(key, content_type, data):
    if not data or len(data) > 2_000_000:
        return
    with _TTS_CACHE_LOCK:
        _TTS_CACHE[key] = (content_type, data)
        _TTS_CACHE.move_to_end(key)
        while len(_TTS_CACHE) > _TTS_CACHE_MAX:
            _TTS_CACHE.popitem(last=False)

ROOT = DASHBOARD_DIR
PLUSH_DIR = os.path.join(ROOT, "plush")
PROGRESS_PATH = os.path.join(BASE_DIR, r"Projects\PROGRESS.md")
TRELLO_STATS_PATH = os.path.join(BASE_DIR, r"Projects\trello_stats.json")
TRELLO_BOARDS_PATH = os.path.join(BASE_DIR, r"Projects\trello_boards.json")
TRELLO_AUTH_PATH = os.path.join(BASE_DIR, r"Projects\trello_auth.json")
TRELLO_SYNC_SCRIPT = os.path.join(ROOT, "sync_trello.py")
BRIDGE_SCRIPT = os.path.join(ROOT, "studio_bridge.py")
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


_HW_PREV = {
    "cpu_ts": 0.0,
    "cpu_idle": 0,
    "cpu_kern": 0,
    "cpu_user": 0,
    "cpu_pct": 0.0,
    "net_ts": 0.0,
    "net_rx": 0,
    "net_tx": 0,
    "net_down_kbps": 0.0,
    "net_up_kbps": 0.0,
}


def _read_cpu_times():
    import ctypes
    from ctypes import wintypes

    class FILETIME(ctypes.Structure):
        _fields_ = [("dwLowDateTime", wintypes.DWORD), ("dwHighDateTime", wintypes.DWORD)]

    idle, kern, user = FILETIME(), FILETIME(), FILETIME()
    if not ctypes.windll.kernel32.GetSystemTimes(ctypes.byref(idle), ctypes.byref(kern), ctypes.byref(user)):
        return None
    return (
        (idle.dwHighDateTime << 32) | idle.dwLowDateTime,
        (kern.dwHighDateTime << 32) | kern.dwLowDateTime,
        (user.dwHighDateTime << 32) | user.dwLowDateTime,
    )


_APP_NET_STATS = {"rx": 0, "tx": 0}
_APP_NET_LOCK = threading.Lock()


def _record_app_net(rx_bytes=0, tx_bytes=0):
    with _APP_NET_LOCK:
        if rx_bytes > 0:
            _APP_NET_STATS["rx"] += int(rx_bytes)
        if tx_bytes > 0:
            _APP_NET_STATS["tx"] += int(tx_bytes)


def _install_app_net_hooks():
    """Measure all outbound HTTP/HTTPS traffic made by MetaNova itself (APIs, web search, Trello, peers) without counting other PC apps."""
    import http.client as _hc
    if getattr(_hc, "_metanova_net_hooked", False):
        return
    _orig_send = _hc.HTTPConnection.send
    _orig_read = _hc.HTTPResponse.read

    def _wrapped_send(self, data):
        try:
            if isinstance(data, (bytes, bytearray, memoryview)):
                _record_app_net(tx_bytes=len(data))
            elif isinstance(data, str):
                _record_app_net(tx_bytes=len(data.encode("utf-8", errors="ignore")))
        except Exception:
            pass
        return _orig_send(self, data)

    def _wrapped_read(self, amt=None):
        chunk = _orig_read(self, amt)
        try:
            if chunk:
                _record_app_net(rx_bytes=len(chunk))
        except Exception:
            pass
        return chunk

    _hc.HTTPConnection.send = _wrapped_send
    _hc.HTTPResponse.read = _wrapped_read
    _hc._metanova_net_hooked = True


_install_app_net_hooks()


def _read_net_bytes():
    """Return ONLY MetaNova application network bytes (rx, tx), never system-wide PC traffic."""
    with _APP_NET_LOCK:
        return _APP_NET_STATS["rx"], _APP_NET_STATS["tx"]


_GPU_CACHE = {"ts": 0.0, "name": "", "vram_total_gb": 0.0}


def _clean_gpu_name(raw):
    s = " ".join(str(raw or "").split())
    for pfx in ("NVIDIA GeForce ", "AMD Radeon(TM) ", "AMD Radeon "):
        if s.startswith(pfx) and len(s) > len(pfx) + 2:
            return s[len(pfx):]
    return s


def _detect_fallback_gpu():
    now = time.monotonic()
    if _GPU_CACHE["ts"] > 0 and (now - _GPU_CACHE["ts"]) < 60.0:
        return _GPU_CACHE["name"], _GPU_CACHE["vram_total_gb"]
    name = ""
    vram_gb = 0.0
    try:
        ps = "Get-CimInstance Win32_VideoController | Sort-Object AdapterRAM -Descending | Select-Object -First 1 Name,AdapterRAM | ConvertTo-Json -Compress"
        out = subprocess.check_output(
            ["powershell", "-NoProfile", "-Command", ps],
            creationflags=0x08000000,
            timeout=3.0,
            text=True,
        ).strip()
        if out:
            obj = json.loads(out)
            if isinstance(obj, list):
                obj = obj[0] if obj else {}
            name = _clean_gpu_name(obj.get("Name") or "")
            raw_ram = float(obj.get("AdapterRAM") or 0)
            if raw_ram > 0:
                vram_gb = round(raw_ram / (1024 ** 3), 1)
    except Exception:
        pass
    _GPU_CACHE["ts"] = now
    _GPU_CACHE["name"] = name
    _GPU_CACHE["vram_total_gb"] = vram_gb
    return name, vram_gb


def get_hardware_telemetry():
    import ctypes
    import shutil
    app_drive = os.path.splitdrive(os.path.abspath(BASE_DIR))[0] or "C:"
    hw = {
        "cpuPct": round(_HW_PREV["cpu_pct"], 1),
        "cpuCores": os.cpu_count() or 0,
        "ramUsedGb": 0.0, "ramTotalGb": 0.0, "ramPct": 0,
        "gpuName": "",
        "vramUsedGb": 0.0, "vramTotalGb": 0.0, "vramPct": 0,
        "gpuLoad": None, "gpuTemp": None,
        "diskDrive": app_drive,
        "diskUsedGb": 0.0, "diskFreeGb": 0.0, "diskTotalGb": 0.0, "diskPct": 0,
        "netDownKbps": round(_HW_PREV["net_down_kbps"], 1),
        "netUpKbps": round(_HW_PREV["net_up_kbps"], 1),
    }
    now = time.monotonic()
    try:
        ct = _read_cpu_times()
        if ct is not None:
            idle, kern, user = ct
            if _HW_PREV["cpu_ts"] > 0 and (now - _HW_PREV["cpu_ts"]) >= 0.25:
                di = idle - _HW_PREV["cpu_idle"]
                dk = kern - _HW_PREV["cpu_kern"]
                du = user - _HW_PREV["cpu_user"]
                tot = dk + du
                if tot > 0:
                    pct = max(0.0, min(100.0, 100.0 * (1.0 - (di / tot))))
                    _HW_PREV["cpu_pct"] = pct
                    hw["cpuPct"] = round(pct, 1)
                _HW_PREV["cpu_ts"] = now
                _HW_PREV["cpu_idle"], _HW_PREV["cpu_kern"], _HW_PREV["cpu_user"] = idle, kern, user
            elif _HW_PREV["cpu_ts"] == 0:
                _HW_PREV["cpu_ts"] = now
                _HW_PREV["cpu_idle"], _HW_PREV["cpu_kern"], _HW_PREV["cpu_user"] = idle, kern, user
    except Exception:
        pass
    try:
        nb = _read_net_bytes()
        if nb is not None:
            rx, tx = nb
            dt = now - _HW_PREV["net_ts"]
            if _HW_PREV["net_ts"] > 0 and dt >= 0.25:
                drx = rx - _HW_PREV["net_rx"]
                dtx = tx - _HW_PREV["net_tx"]
                if drx < 0:
                    drx = 0
                if dtx < 0:
                    dtx = 0
                _HW_PREV["net_down_kbps"] = (drx / 1024.0) / dt
                _HW_PREV["net_up_kbps"] = (dtx / 1024.0) / dt
                hw["netDownKbps"] = round(_HW_PREV["net_down_kbps"], 1)
                hw["netUpKbps"] = round(_HW_PREV["net_up_kbps"], 1)
                _HW_PREV["net_ts"] = now
                _HW_PREV["net_rx"], _HW_PREV["net_tx"] = rx, tx
            elif _HW_PREV["net_ts"] == 0:
                _HW_PREV["net_ts"] = now
                _HW_PREV["net_rx"], _HW_PREV["net_tx"] = rx, tx
    except Exception:
        pass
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
        du = shutil.disk_usage(app_drive + "\\")
        hw["diskTotalGb"] = round(du.total / (1024 ** 3), 0)
        hw["diskUsedGb"] = round(du.used / (1024 ** 3), 1)
        hw["diskFreeGb"] = round(du.free / (1024 ** 3), 1)
        hw["diskPct"] = int(round((du.used / du.total) * 100)) if du.total else 0
    except Exception:
        pass
    gpu_ok = False
    try:
        out = subprocess.check_output(
            ["nvidia-smi", "--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu", "--format=csv,noheader,nounits"],
            creationflags=0x08000000,
            timeout=1.5,
            text=True,
        ).strip().splitlines()[0]
        parts = [x.strip() for x in out.split(",")]
        if len(parts) >= 5:
            hw["gpuName"] = _clean_gpu_name(parts[0])
            hw["gpuLoad"] = int(float(parts[1])) if parts[1] not in ("", "N/A", "[N/A]") else None
            used_mb = float(parts[2]) if parts[2] not in ("", "N/A", "[N/A]") else 0.0
            tot_mb = float(parts[3]) if parts[3] not in ("", "N/A", "[N/A]") else 0.0
            hw["vramUsedGb"] = round(used_mb / 1024.0, 1)
            hw["vramTotalGb"] = round(tot_mb / 1024.0, 1)
            hw["vramPct"] = int(round((used_mb / tot_mb) * 100)) if tot_mb else 0
            hw["gpuTemp"] = int(float(parts[4])) if parts[4] not in ("", "N/A", "[N/A]") else None
            gpu_ok = True
    except Exception:
        pass
    if not gpu_ok:
        gname, gvram = _detect_fallback_gpu()
        if gname:
            hw["gpuName"] = gname
        if gvram > 0:
            hw["vramTotalGb"] = gvram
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
            "blender": test_local_port(9876) or bool(studio_tools.tool_app_control("status", "blender").get("running")),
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


def _get_vault_allowed_roots():
    mod_root = os.path.abspath(studio_tools.load_settings().get("modelsDir") or r"D:\AI Models")
    med_root = os.path.abspath(studio_tools.MEDIA_DIR)
    modly_ws = os.path.abspath(os.path.join(os.environ.get("USERPROFILE", ""), "Documents", "Modly", "workspace"))
    fooocus_out = os.path.abspath(r"D:\Fooocus\outputs")
    return [
        mod_root,
        med_root,
        os.path.abspath(os.path.join(BASE_DIR, "Exports")),
        os.path.abspath(os.path.join(BASE_DIR, "Audio")),
        os.path.abspath(os.path.join(BASE_DIR, "Projects", "ui")),
        modly_ws,
        fooocus_out,
    ]


def _is_allowed_vault_path(target):
    ap = os.path.abspath(str(target or ""))
    if not ap:
        return False
    for root in _get_vault_allowed_roots():
        try:
            if os.path.commonpath([root, ap]) == root:
                return True
        except ValueError:
            continue
    return False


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

    # Modly workspace (.glb / .fbx / .blend)
    modly_ws = os.path.join(os.environ.get("USERPROFILE", ""), "Documents", "Modly", "workspace")
    if os.path.isdir(modly_ws):
        for rdir, _, files in os.walk(modly_ws):
            rel_dir = os.path.relpath(rdir, modly_ws)
            proj = f"Modly / {rel_dir.split(os.sep)[0]}" if rel_dir != "." else "Modly"
            fset = set(files)
            for fn in files:
                ext = os.path.splitext(fn)[1].lower()
                if ext not in model_exts:
                    continue
                fpath = os.path.join(rdir, fn)
                if not os.path.isfile(fpath):
                    continue
                st = os.stat(fpath)
                stem = os.path.splitext(fn)[0]
                prev_url = None
                for cand in (f"{stem}_preview.png", f"{stem}_preview.jpg", f"{stem}.png"):
                    if cand in fset:
                        prev_url = "/vault-file/?p=" + urllib.parse.quote(os.path.abspath(os.path.join(rdir, cand)))
                        break
                models.append({
                    "name": fn,
                    "ext": ext.lstrip(".").upper(),
                    "project": proj,
                    "source": "Modly",
                    "sizeKb": round(st.st_size / 1024, 1),
                    "mtime": int(st.st_mtime),
                    "mtimeStr": datetime.fromtimestamp(st.st_mtime).strftime("%d.%m %H:%M"),
                    "path": fpath,
                    "url": "/vault-file/?p=" + urllib.parse.quote(os.path.abspath(fpath)),
                    "previewUrl": prev_url,
                })

    # Fooocus outputs (.png / .jpg / .webp)
    fooocus_out = r"D:\Fooocus\outputs"
    if os.path.isdir(fooocus_out):
        for rdir, _, files in os.walk(fooocus_out):
            for fn in files:
                ext = os.path.splitext(fn)[1].lower()
                if ext not in img_exts:
                    continue
                fpath = os.path.join(rdir, fn)
                if os.path.isfile(fpath):
                    _add_asset(fpath, "Fooocus", "Fooocus", "/vault-file/?p=" + urllib.parse.quote(os.path.abspath(fpath)))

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
    timeout = 15

    def log_message(self, format, *args):
        pass

    def send_bytes(self, data, content_type, status=200, extra_headers=None):
        import gzip
        ae = (self.headers.get("Accept-Encoding") or "").lower()
        ct_l = (content_type or "").lower()
        use_gzip = (
            "gzip" in ae
            and len(data) >= 2048
            and any(t in ct_l for t in ("text/", "application/json", "javascript", "svg"))
        )
        if use_gzip:
            data = gzip.compress(data, compresslevel=5)
        try:
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            if use_gzip:
                self.send_header("Content-Encoding", "gzip")
                self.send_header("Vary", "Accept-Encoding")
            self.send_header("Content-Length", str(len(data)))
            if extra_headers:
                for k, v in extra_headers.items():
                    self.send_header(k, v)
            self.end_headers()
            view = memoryview(data)
            _record_app_net(tx_bytes=len(view))
            for off in range(0, len(view), 65536):
                self.wfile.write(view[off:off + 65536])
            self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
            self.close_connection = True

    def send_json(self, obj, status=200):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_bytes(data, "application/json; charset=utf-8", status=status)

    def read_body(self):
        self._body_consumed = True
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return ""
        if length > 25 * 1024 * 1024:
            raise ValueError("İstek gövdesi 25 MB sınırını aşıyor.")
        raw = self.rfile.read(length)
        _record_app_net(rx_bytes=len(raw))
        return raw.decode("utf-8")

    def do_GET(self):
        path = urlparse(self.path).path
        _record_app_net(rx_bytes=len(self.path.encode("utf-8", errors="ignore")) + 128)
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
            elif path.startswith("/chat-uploads/"):
                fname = os.path.basename(path)
                fpath = os.path.join(studio_bridge.CHAT_UPLOADS_DIR, fname)
                if os.path.isfile(fpath):
                    with open(fpath, "rb") as f:
                        data = f.read()
                    ctype = mimetypes.guess_type(fpath)[0] or "image/png"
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
                    ext_low = os.path.splitext(fpath)[1].lower()
                    if ext_low == ".glb":
                        ctype = "model/gltf-binary"
                    elif ext_low == ".gltf":
                        ctype = "model/gltf+json"
                    else:
                        ctype = mimetypes.guess_type(fpath)[0] or "application/octet-stream"
                    self.send_bytes(data, ctype, extra_headers={"Cache-Control": "public, max-age=300"})
                else:
                    self.send_bytes(b"Not found", "text/plain", status=404)
            elif path.startswith("/vault-file/"):
                qs = urllib.parse.parse_qs(urlparse(self.path).query)
                raw_p = (qs.get("p") or [""])[0]
                fpath = os.path.abspath(raw_p) if raw_p else ""
                mod_root = os.path.abspath(studio_tools.load_settings().get("modelsDir") or r"D:\AI Models")
                modly_ws = os.path.abspath(os.path.join(os.environ.get("USERPROFILE", ""), "Documents", "Modly", "workspace"))
                fooocus_out = os.path.abspath(r"D:\Fooocus\outputs")
                allowed_roots = [
                    mod_root,
                    os.path.abspath(studio_tools.MEDIA_DIR),
                    os.path.abspath(os.path.join(BASE_DIR, r"Exports")),
                    os.path.abspath(os.path.join(BASE_DIR, r"Audio")),
                    os.path.abspath(os.path.join(BASE_DIR, r"Projects\ui")),
                    modly_ws,
                    fooocus_out,
                ]
                is_allowed = False
                if fpath:
                    fp_low = fpath.lower()
                    for ar in allowed_roots:
                        if not os.path.isdir(ar):
                            continue
                        try:
                            ar_low = os.path.abspath(ar).lower()
                            if os.path.commonpath([ar_low, fp_low]) == ar_low:
                                is_allowed = True
                                break
                        except ValueError:
                            continue
                if fpath and is_allowed and os.path.isfile(fpath):
                    with open(fpath, "rb") as f:
                        data = f.read()
                    ext_low = os.path.splitext(fpath)[1].lower()
                    if ext_low == ".glb":
                        ctype = "model/gltf-binary"
                    elif ext_low == ".gltf":
                        ctype = "model/gltf+json"
                    else:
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
                self.send_json(studio_bridge.build_state())
            elif path == "/api/studio/plan":
                self.send_json({"ok": True, "plan": studio_bridge.load_plan()})
            elif path == "/api/studio/chat":
                store = studio_bridge.load_chats()
                self.send_json({"ok": True, "tabs": store["tabs"], "models": studio_bridge.list_planner_models()})
            elif path == "/api/studio/chat/live":
                qs = urllib.parse.parse_qs(urlparse(self.path).query)
                tab_id = (qs.get("tabId") or ["tab-1"])[0]
                self.send_json(studio_bridge.get_chat_live_status(tab_id))
            elif path == "/api/studio/browser/preview":
                qs = urllib.parse.parse_qs(urlparse(self.path).query)
                target_url = (qs.get("url") or [""])[0].strip()
                if not target_url.startswith(("http://", "https://")):
                    self.send_response(400)
                    self.send_header("Content-Type", "text/html; charset=utf-8")
                    self.end_headers()
                    self.wfile.write(b"<html><body style='background:#050712;color:#E0F2FE;font-family:sans-serif;padding:24px'>Gecersiz URL</body></html>")
                    return
                try:
                    req = urllib.request.Request(
                        target_url,
                        headers={
                            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
                            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                            "Accept-Language": "tr-TR,tr;q=0.9,en;q=0.8",
                        },
                    )
                    with urllib.request.urlopen(req, timeout=10) as resp:
                        raw = resp.read(1500000)
                        ctype = resp.headers.get("Content-Type", "text/html; charset=utf-8")
                        final_url = resp.geturl() or target_url
                    if "html" in ctype.lower():
                        html_txt = raw.decode("utf-8", errors="replace")
                        base_tag = f'<base href="{html.escape(final_url, quote=True)}" target="_blank">'
                        if "<head" in html_txt.lower():
                            html_txt = re.sub(r"(<head[^>]*>)", r"\1" + base_tag, html_txt, count=1, flags=re.I)
                        else:
                            html_txt = base_tag + html_txt
                        out_bytes = html_txt.encode("utf-8")
                        self.send_response(200)
                        self.send_header("Content-Type", "text/html; charset=utf-8")
                        self.send_header("Content-Length", str(len(out_bytes)))
                        self.end_headers()
                        self.wfile.write(out_bytes)
                    else:
                        self.send_response(200)
                        self.send_header("Content-Type", ctype)
                        self.send_header("Content-Length", str(len(raw)))
                        self.end_headers()
                        self.wfile.write(raw)
                except Exception as exc:
                    err_html = f"<html><body style='background:#050712;color:#E0F2FE;font-family:system-ui,sans-serif;padding:24px'><h3>Sayfa önizlemesi alınamadı</h3><p style='color:#94A3B8'>{html.escape(str(exc))}</p><p><a href='{html.escape(target_url, quote=True)}' target='_blank' style='color:#7DD3FC'>Tarayıcıda aç →</a></p></body></html>".encode("utf-8")
                    self.send_response(200)
                    self.send_header("Content-Type", "text/html; charset=utf-8")
                    self.send_header("Content-Length", str(len(err_html)))
                    self.end_headers()
                    self.wfile.write(err_html)
            elif path == "/api/studio/usage":
                self.send_json(studio_bridge.get_antigravity_usage())
            elif path == "/api/studio/pages":
                self.send_json({"ok": True, "pages": studio_tools.load_pages()})
            elif path == "/api/studio/settings":
                self.send_json({"ok": True, "settings": studio_tools.load_settings()})
            elif path == "/api/studio/failover":
                self.send_json(studio_bridge.get_failover_status())
            elif path == "/api/studio/approvals":
                self.send_json(studio_runtime.list_approvals())
            elif path == "/api/studio/queue":
                self.send_json(studio_runtime.list_queue())
            elif path == "/api/studio/orchestration":
                self.send_json(studio_runtime.list_orchestration_runs())
            elif path == "/api/studio/routines":
                self.send_json(studio_runtime.list_routines())
            elif path == "/api/studio/runtime-summary":
                q = studio_runtime.list_queue()
                a = studio_runtime.list_approvals()
                r = studio_runtime.list_routines()
                o = studio_runtime.list_orchestration_runs(limit=5)
                self.send_json({
                    "ok": True,
                    "pendingApprovals": len(a.get("pending", [])),
                    "recoveredPending": q.get("recoveredPending", 0),
                    "queuedCount": q.get("counts", {}).get("queued", 0),
                    "runningCount": q.get("counts", {}).get("running", 0),
                    "enabledRoutines": sum(1 for x in r.get("routines", []) if x.get("enabled", True)),
                    "resumableOrchestrations": o.get("resumableCount", 0),
                    "activeOrchestration": o.get("activeRun"),
                })
            elif path == "/manifest.json":
                mp = os.path.join(ROOT, "manifest.json")
                if os.path.isfile(mp):
                    with open(mp, "rb") as f:
                        self.send_bytes(f.read(), "application/manifest+json; charset=utf-8")
                else:
                    self.send_bytes(b"{}", "application/json", status=404)
            elif path == "/api/studio/channels":
                self.send_json(studio_collab.list_channels())
            elif path == "/api/studio/a2a":
                self.send_json(studio_collab.list_a2a_messages())
            elif path == "/api/studio/agent-chat":
                qs = urllib.parse.parse_qs(urlparse(self.path).query)
                self.send_json(studio_collab.get_agent_chat((qs.get("agentId") or [""])[0]))
            elif path == "/api/studio/triggers":
                self.send_json(studio_collab.list_triggers())
            elif path == "/api/studio/skills/proposed":
                self.send_json(studio_collab.list_proposed_skills())
            elif path == "/api/studio/memory":
                qs = urllib.parse.parse_qs(urlparse(self.path).query)
                self.send_json(studio_collab.list_user_memory(
                    (qs.get("q") or [""])[0],
                    (qs.get("category") or [""])[0],
                    (qs.get("scope") or [""])[0],
                    (qs.get("scopeId") or [""])[0],
                ))
            elif path == "/api/studio/memory/rag":
                qs = urllib.parse.parse_qs(urlparse(self.path).query)
                self.send_json(studio_memory_rag.search_memory_rag(
                    query=(qs.get("q") or [""])[0],
                    scope=(qs.get("scope") or ["all"])[0],
                    project=(qs.get("project") or [""])[0],
                    agent_id=(qs.get("agentId") or [""])[0],
                    top_k=int((qs.get("topK") or ["6"])[0] or 6),
                ))
            elif path == "/api/studio/memory/rag/stats":
                self.send_json(studio_memory_rag.get_rag_stats())
            elif path == "/api/studio/audit":
                qs = urllib.parse.parse_qs(urlparse(self.path).query)
                self.send_json(studio_governance.list_audit(
                    limit=int((qs.get("limit") or ["100"])[0] or 100),
                    actor=(qs.get("actor") or [""])[0],
                    action=(qs.get("action") or [""])[0],
                ))
            elif path == "/api/studio/audit/verify":
                self.send_json(studio_governance.verify_audit_chain())
            elif path == "/api/studio/audit/export":
                qs = urllib.parse.parse_qs(urlparse(self.path).query)
                fmt = (qs.get("format") or ["json"])[0].lower()
                ctype, data = studio_governance.export_audit(fmt)
                ext = "csv" if fmt == "csv" else "json"
                self.send_bytes(data.encode("utf-8"), ctype, extra_headers={"Content-Disposition": f'attachment; filename="audit_trail.{ext}"'})
            elif path == "/api/studio/health":
                self.send_json(studio_governance.check_local_health(auto_repair=False))
            elif path in ("/api/studio/mcp/list", "/api/studio/mcp"):
                self.send_json(studio_governance.list_mcp_servers())
            elif path == "/.well-known/agent.json":
                host = self.headers.get("Host") or "127.0.0.1:4173"
                self.send_json(studio_protocols.build_a2a_agent_card(f"http://{host}"))
            elif path == "/api/mcp/tools":
                self.send_json(studio_protocols.list_exposed_mcp_tools())
            elif path == "/api/studio/api-docs":
                host = self.headers.get("Host") or "127.0.0.1:4173"
                self.send_json(studio_protocols.build_api_docs(f"http://{host}"))
            elif path == "/api/studio/vram/status":
                self.send_json(studio_perf.get_vram_queue_status())
            elif path == "/api/studio/traces":
                qs = urllib.parse.parse_qs(urlparse(self.path).query)
                self.send_json(studio_trace.list_traces(
                    limit=int((qs.get("limit") or ["60"])[0] or 60),
                    actor=(qs.get("actor") or [""])[0],
                    run_id=(qs.get("runId") or [""])[0],
                ))
            elif path == "/api/studio/rollback/list":
                self.send_json(studio_trace.list_rollback_snapshots())
            elif path == "/api/studio/security/status":
                self.send_json(studio_security.get_permission_matrix())
            elif path == "/api/studio/templates":
                self.send_json(studio_plugins.list_workflow_templates())
            elif path == "/api/studio/plugins":
                self.send_json(studio_plugins.list_plugins())
            elif path == "/api/studio/cli/list":
                self.send_json(studio_governance.detect_cli_tools())
            elif path == "/api/studio/providers/lifecycle":
                self.send_json(studio_governance.get_provider_lifecycle())
            elif path == "/api/studio/browser/sessions":
                self.send_json(studio_governance.list_browser_sessions())
            elif path == "/api/studio/connectors":
                self.send_json(studio_governance.list_connectors())
            elif path == "/api/studio/voice/status":
                with _VOICE_STATS_LOCK:
                    stats_snap = dict(_VOICE_STATS)
                self.send_json({
                    "ok": True,
                    "truststore": _TRUSTSTORE_OK,
                    "whisper_loaded": bool(_WHISPER_MODELS),
                    "whisper_loaded_models": list(_WHISPER_MODELS.keys()),
                    "whisper_model": _WHISPER_DEFAULT_MODEL,
                    "piper_available": os.path.exists(_PIPER_MODEL_PATH),
                    "piper_loaded": _PIPER_VOICE is not None,
                    "piper_model": os.path.basename(_PIPER_MODEL_PATH) if os.path.exists(_PIPER_MODEL_PATH) else "",
                    "silero_vad_loaded": _SILERO_VAD is not None,
                    "edge_voices": [
                        "tr-TR-EmelNeural",
                        "tr-TR-AhmetNeural",
                        "en-US-AvaMultilingualNeural",
                        "en-US-AndrewMultilingualNeural",
                        "en-US-EmmaMultilingualNeural",
                        "en-US-BrianMultilingualNeural",
                    ],
                    "stats": stats_snap,
                })
            elif path == "/api/studio/local-models":
                self.send_json(studio_bridge.discover_local_models())
            elif path == "/api/studio/local-apps":
                self.send_json(studio_tools.get_local_apps_status())
            elif path == "/api/studio/skill":
                qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                sid = (qs.get("id") or [""])[0].strip()
                if not sid:
                    self.send_json({"ok": False, "error": "Skill id gerekli"}, 400)
                else:
                    app = next((a for a in studio_tools.LOCAL_APP_CATALOG if a.get("id") == sid), None)
                    sp = studio_tools._find_skill_md_path(app) if app else ""
                    txt = studio_tools.read_skill_markdown(sid, max_chars=40000)
                    if not txt:
                        self.send_json({"ok": False, "error": "SKILL.md bulunamadı"}, 404)
                    else:
                        self.send_json({
                            "ok": True,
                            "id": sid,
                            "name": (app or {}).get("name", sid),
                            "path": sp,
                            "content": txt,
                        })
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
            elif path.startswith(("/css/", "/js/", "/assets/")):
                rel = path.lstrip("/").replace("/", os.sep)
                fpath = os.path.realpath(os.path.join(ROOT, rel))
                root_real = os.path.realpath(ROOT)
                if os.path.commonpath([root_real, fpath]).lower() == root_real.lower() and os.path.isfile(fpath):
                    ctype = mimetypes.guess_type(fpath)[0] or "application/octet-stream"
                    if fpath.endswith(".js"):
                        ctype = "application/javascript; charset=utf-8"
                    elif fpath.endswith(".css"):
                        ctype = "text/css; charset=utf-8"
                    with open(fpath, "rb") as f:
                        self.send_bytes(f.read(), ctype, extra_headers={"Cache-Control": "no-store"})
                else:
                    self.send_bytes(b"Not found", "text/plain; charset=utf-8", status=404)
            else:
                idx_path = os.path.join(ROOT, "index.html")
                with open(idx_path, "r", encoding="utf-8") as f:
                    html = f.read()
                try:
                    ver_path = os.path.join(ROOT, "VERSION")
                    if os.path.exists(ver_path):
                        cur_ver = open(ver_path, "r", encoding="utf-8").read().strip()
                        if cur_ver:
                            html = re.sub(r'(class="app-ver-badge"[^>]*>)v?[0-9]+\.[0-9]+\.[0-9]+(</span>)', rf'\g<1>v{cur_ver}\g<2>', html)
                except Exception:
                    pass
                self.send_bytes(html.encode("utf-8"), "text/html; charset=utf-8", extra_headers={"Cache-Control": "no-store"})
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass
        except Exception as exc:
            self.send_json({"ok": False, "error": str(exc)}, status=500)
        finally:
            if not getattr(self, "_body_consumed", False):
                try:
                    length = int(self.headers.get("Content-Length", "0") or "0")
                    if 0 < length <= 25 * 1024 * 1024:
                        self.rfile.read(length)
                except Exception:
                    pass

    def do_POST(self):
        path = urlparse(self.path).path
        self._body_consumed = False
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
                res = studio_bridge.cmd_plan(body)
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/plan":
                self.send_json({"ok": True, "plan": studio_bridge.load_plan()})
            elif path == "/api/studio/chat":
                body = json.loads(self.read_body() or "{}")
                res = studio_bridge.cmd_chat(body)
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/failover/clear":
                studio_runtime.clear_failover_events()
                self.send_json(studio_bridge.get_failover_status())
            elif path == "/api/studio/approvals/decide":
                body = json.loads(self.read_body() or "{}")
                res = studio_runtime.decide_approval(str(body.get("id") or ""), str(body.get("scope") or ""))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/approvals/revoke":
                body = json.loads(self.read_body() or "{}")
                res = studio_runtime.revoke_always_approval(str(body.get("id") or ""))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/queue/enqueue":
                body = json.loads(self.read_body() or "{}")
                res = studio_runtime.enqueue_task(
                    title=body.get("title", ""),
                    prompt=body.get("prompt", ""),
                    agent_id=body.get("agentId", ""),
                    agent_name=body.get("agentName", ""),
                    source=body.get("source", "manual"),
                    priority=body.get("priority", 5),
                )
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/queue/action":
                body = json.loads(self.read_body() or "{}")
                res = studio_runtime.queue_action(
                    task_id=str(body.get("id") or ""),
                    action=str(body.get("action") or ""),
                    agent_id=str(body.get("agentId") or ""),
                    agent_name=str(body.get("agentName") or ""),
                )
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/queue/recover":
                res = studio_runtime.recover_interrupted_tasks()
                self.send_json({**res, **studio_runtime.list_queue()})
            elif path == "/api/studio/orchestration/start":
                body = json.loads(self.read_body() or "{}")
                plan_obj = body.get("plan") or studio_bridge.load_plan()
                res = studio_runtime.start_orchestration_run(
                    plan=plan_obj,
                    mode=str(body.get("mode") or "sequential"),
                    require_phase_approval=bool(body.get("requirePhaseApproval")),
                )
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/orchestration/action":
                body = json.loads(self.read_body() or "{}")
                res = studio_runtime.orchestration_action(
                    run_id=str(body.get("runId") or ""),
                    action=str(body.get("action") or ""),
                    phase_idx=body.get("phaseIdx"),
                    task_idx=body.get("taskIdx"),
                    handoff_to=str(body.get("handoffTo") or ""),
                    note=str(body.get("note") or ""),
                )
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/routines/save":
                body = json.loads(self.read_body() or "{}")
                res = studio_runtime.save_routine(body)
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/routines/toggle":
                body = json.loads(self.read_body() or "{}")
                res = studio_runtime.toggle_routine(str(body.get("id") or ""))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/routines/delete":
                body = json.loads(self.read_body() or "{}")
                res = studio_runtime.delete_routine(str(body.get("id") or ""))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/routines/run-now":
                body = json.loads(self.read_body() or "{}")
                res = studio_runtime.trigger_routine_now(str(body.get("id") or ""))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/channels/create":
                body = json.loads(self.read_body() or "{}")
                res = studio_collab.create_channel(body.get("name", ""), body.get("description", ""), body.get("members"))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/channels/post":
                body = json.loads(self.read_body() or "{}")
                res = studio_collab.post_channel_message(body.get("channelId", ""), body.get("sender", "Kullanıcı"), body.get("content", ""), body.get("attachments"))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/channels/delete":
                body = json.loads(self.read_body() or "{}")
                res = studio_collab.delete_channel(str(body.get("id") or ""))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/a2a/send":
                body = json.loads(self.read_body() or "{}")
                res = studio_collab.send_a2a_message(body.get("fromAgent", ""), body.get("toAgent", ""), body.get("subject", ""), body.get("content", ""), body.get("type", "review"), bool(body.get("enqueue", True)))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/agent-chat/append":
                body = json.loads(self.read_body() or "{}")
                res = studio_collab.append_agent_chat(body.get("agentId", ""), body.get("role", "user"), body.get("content", ""))
                self.send_json(res)
            elif path == "/api/studio/agent-chat/clear":
                body = json.loads(self.read_body() or "{}")
                res = studio_collab.clear_agent_chat(body.get("agentId", ""))
                self.send_json(res)
            elif path == "/api/studio/triggers/save":
                body = json.loads(self.read_body() or "{}")
                res = studio_collab.save_trigger(body)
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/triggers/delete":
                body = json.loads(self.read_body() or "{}")
                res = studio_collab.delete_trigger(str(body.get("id") or ""))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/triggers/fire":
                body = json.loads(self.read_body() or "{}")
                res = studio_collab.fire_trigger(trigger_id=body.get("id"), webhook_key=body.get("webhookKey"), event_payload=body.get("payload"))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/skills/propose":
                body = json.loads(self.read_body() or "{}")
                res = studio_collab.propose_skill(body.get("name", ""), body.get("description", ""), body.get("markdown", ""), body.get("scope", "personal"), body.get("sourceNote", ""))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/skills/decide":
                body = json.loads(self.read_body() or "{}")
                res = studio_collab.decide_proposed_skill(str(body.get("id") or ""), bool(body.get("approve", True)))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/skills/sync":
                body = json.loads(self.read_body() or "{}")
                res = studio_collab.sync_skills(body.get("targets"))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/memory/save":
                body = json.loads(self.read_body() or "{}")
                res = studio_collab.save_user_memory(
                    body.get("key", ""),
                    body.get("value", ""),
                    body.get("category", "preference"),
                    source=body.get("source", "manual"),
                    scope=body.get("scope", "user"),
                    scope_id=body.get("scopeId", ""),
                )
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/memory/rag/reindex":
                _ = self.read_body()
                self.send_json(studio_memory_rag.rebuild_rag_index())
            elif path == "/api/a2a/task":
                body = json.loads(self.read_body() or "{}")
                res = studio_protocols.handle_a2a_task(body)
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/mcp/call":
                body = json.loads(self.read_body() or "{}")
                res = studio_protocols.call_exposed_mcp_tool(body.get("name", ""), body.get("arguments"))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/sandbox/run":
                body = json.loads(self.read_body() or "{}")
                res = studio_sandbox.run_sandboxed_code(
                    code=body.get("code", ""),
                    language=body.get("language", "python"),
                    timeout_sec=body.get("timeoutSec", 12),
                )
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/vram/acquire":
                body = json.loads(self.read_body() or "{}")
                res = studio_perf.acquire_vram_lease(
                    owner=body.get("owner", "MetaNova"),
                    kind=body.get("kind", "gpu"),
                    est_mb=body.get("estMb", 3200),
                    ttl_sec=body.get("ttlSec", 300),
                )
                self.send_json(res, status=200 if res.get("ok") else 409)
            elif path == "/api/studio/vram/release":
                body = json.loads(self.read_body() or "{}")
                self.send_json(studio_perf.release_vram_lease(body.get("leaseId", "")))
            elif path == "/api/studio/rollback/snapshot":
                body = json.loads(self.read_body() or "{}")
                res = studio_trace.create_rollback_snapshot(body.get("filePath", ""), body.get("label", ""), body.get("actor", "MetaNova"))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/rollback/restore":
                body = json.loads(self.read_body() or "{}")
                res = studio_trace.restore_rollback_snapshot(body.get("id", ""))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/security/permissions":
                body = json.loads(self.read_body() or "{}")
                self.send_json(studio_security.save_permission_matrix(body.get("matrix"), body.get("localPrivacyMode")))
            elif path == "/api/studio/security/guardrails":
                body = json.loads(self.read_body() or "{}")
                self.send_json(studio_security.sanitize_outbound_text(body.get("text", "")))
            elif path == "/api/studio/plugins/toggle":
                body = json.loads(self.read_body() or "{}")
                res = studio_plugins.toggle_plugin(body.get("id", ""))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/plugins/run":
                body = json.loads(self.read_body() or "{}")
                res = studio_plugins.run_plugin_tool(body.get("id", ""), body.get("tool", "ping"), body.get("args"))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/skills/upload":
                body = json.loads(self.read_body() or "{}")
                raw_name = str(body.get("name") or "yeni_beceri").strip()
                content = str(body.get("content") or "").strip()
                if not content:
                    self.send_json({"ok": False, "error": "SKILL.md içeriği boş olamaz."}, status=400)
                else:
                    slug = re.sub(r"[^a-zA-Z0-9_-]+", "-", raw_name.replace(".md", "").lower()).strip("-") or "custom-skill"
                    sdir = os.path.join(BASE_DIR, "StudioPack", "skills", slug)
                    os.makedirs(sdir, exist_ok=True)
                    sp = os.path.join(sdir, "SKILL.md")
                    with open(sp, "w", encoding="utf-8") as sf:
                        sf.write(content)
                    self.send_json({"ok": True, "slug": slug, "path": sp})
            elif path == "/api/studio/memory/delete":
                body = json.loads(self.read_body() or "{}")
                res = studio_collab.delete_user_memory(str(body.get("id") or ""))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/health/repair":
                _ = self.read_body()
                res = studio_governance.check_local_health(auto_repair=True)
                self.send_json(res)
            elif path == "/api/studio/mcp/save":
                body = json.loads(self.read_body() or "{}")
                res = studio_governance.save_mcp_server(body)
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/mcp/delete":
                body = json.loads(self.read_body() or "{}")
                res = studio_governance.delete_mcp_server(str(body.get("id") or ""))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/mcp/probe":
                body = json.loads(self.read_body() or "{}")
                res = studio_governance.probe_mcp_server(str(body.get("id") or ""))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/cli/run":
                body = json.loads(self.read_body() or "{}")
                res = studio_governance.run_cli_prompt(body.get("id", ""), body.get("prompt", ""), body.get("timeoutSec", 60))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/sandbox/ensure":
                body = json.loads(self.read_body() or "{}")
                self.send_json(studio_governance.ensure_agent_sandbox(body.get("agentId", "default")))
            elif path == "/api/studio/browser/takeover":
                body = json.loads(self.read_body() or "{}")
                self.send_json(studio_governance.set_browser_takeover(body.get("agentId", "default"), body.get("url", ""), body.get("state", "takeover_requested"), body.get("note", "")))
            elif path == "/api/studio/computer-use":
                body = json.loads(self.read_body() or "{}")
                self.send_json(studio_governance.request_computer_use(body.get("agentId", ""), body.get("agentName", ""), body.get("actionType", ""), body.get("target", ""), body.get("params")))
            elif path == "/api/studio/connectors/save":
                body = json.loads(self.read_body() or "{}")
                res = studio_governance.save_connector(body.get("id", ""), body.get("token", ""), body.get("extra"))
                self.send_json(res, status=200 if res.get("ok") else 400)
            elif path == "/api/studio/open-folder":
                body = json.loads(self.read_body() or "{}")
                target = os.path.normpath(os.path.abspath(str(body.get("path") or "")))
                if not (_is_allowed_vault_path(target) and os.path.exists(target)):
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
                if not (_is_allowed_vault_path(target) and os.path.exists(target)):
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
                    if not (_is_allowed_vault_path(target) and os.path.isfile(target)):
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
                self.send_json(studio_bridge.manage_studio_agent(body))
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
            elif path == "/api/update/restart":
                _ = self.read_body()
                self.send_json({"ok": True, "restarting": True})
                def _do_restart():
                    try:
                        srv_script = os.path.abspath(__file__)
                        no_win = 0x08000000  # CREATE_NO_WINDOW (never flash CMD window)
                        subprocess.Popen(
                            [sys.executable, "-u", srv_script],
                            cwd=os.path.dirname(srv_script),
                            creationflags=no_win,
                            stdin=subprocess.DEVNULL,
                            stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL,
                            close_fds=True,
                        )
                    except Exception:
                        pass
                    os._exit(0)
                threading.Timer(0.8, _do_restart).start()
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
                res = studio_bridge.discover_provider_models(
                    base_url=body.get("baseUrl", ""),
                    api_key=body.get("apiKey", ""),
                    headers=body.get("headers"),
                    provider_id=body.get("providerId", ""),
                )
                self.send_json(res)
            elif path == "/api/studio/providers/test":
                body = json.loads(self.read_body() or "{}")
                res = studio_bridge.test_provider_connection(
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
                    self.send_json({"ok": True, "settings": saved, "models": studio_bridge.list_planner_models()})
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
                    self.send_json({"ok": True, "settings": saved, "models": studio_bridge.list_planner_models()})
            elif path == "/api/studio/chat/clear":
                body = json.loads(self.read_body() or "{}")
                tab_id = body.get("tabId", "tab-1")
                action = body.get("action", "clear")
                store = studio_bridge.load_chats()
                if action == "new":
                    nid = f"tab-{int(time.time()*1000)}"
                    store["tabs"].append({"id": nid, "title": "Sohbet", "messages": [], "model": studio_bridge._default_chat_model()})
                    studio_bridge.save_chats(store)
                    self.send_json({"ok": True, "tabs": store["tabs"], "activeTab": nid})
                elif action == "set_model":
                    mdl = (body.get("model") or "").strip()
                    studio_bridge.save_tab_model(tab_id, mdl)
                    self.send_json({"ok": True, "tabs": studio_bridge.load_chats()["tabs"], "activeTab": tab_id})
                elif action == "close" and len(store["tabs"]) > 1:
                    store["tabs"] = [t for t in store["tabs"] if t["id"] != tab_id]
                    studio_bridge.save_chats(store)
                    self.send_json({"ok": True, "tabs": store["tabs"], "activeTab": store["tabs"][0]["id"]})
                else:
                    studio_bridge.save_chat([], tab_id)
                    studio_bridge.save_tab_compact(tab_id, "", 0)
                    self.send_json({"ok": True, "tabs": studio_bridge.load_chats()["tabs"], "activeTab": tab_id})
            elif path == "/api/studio/chat/compact":
                body = json.loads(self.read_body() or "{}")
                self.send_json(studio_bridge.cmd_compact(body))
            elif path == "/api/studio/chat/handoff":
                body = json.loads(self.read_body() or "{}")
                self.send_json(studio_bridge.cmd_handoff(body))
            elif path == "/api/studio/approve":
                body = json.loads(self.read_body() or "{}")
                if body.get("fromChat"):
                    plan_obj = studio_bridge.load_plan()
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
                studio_bridge.save_plan(plan_obj)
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
            elif path == "/api/studio/voice/tts":
                t0 = time.perf_counter()
                body = json.loads(self.read_body() or "{}")
                text = _strip_md_for_tts(body.get("text") or "")
                if not text:
                    self.send_json({"ok": False, "error": "Seslendirilecek metin boş."}, status=400)
                    return
                lang = str(body.get("language") or "tr").lower()
                req_engine = str(body.get("engine") or "auto").strip().lower()
                default_voice = "en-US-AndrewNeural" if lang.startswith("en") else "tr-TR-EmelNeural"
                voice = str(body.get("voice") or default_voice).strip()
                rate = str(body.get("rate") or "+4%").strip()

                # Resolve engine order: auto -> natural Edge Neural first, Piper offline fallback only
                if req_engine == "browser":
                    self.send_json({"ok": False, "fallback": "browser", "engine": "browser"}, status=200)
                    return
                elif req_engine == "piper":
                    order = ["piper", "edge"]
                elif req_engine == "edge":
                    order = ["edge", "piper"] if not lang.startswith("en") else ["edge"]
                else:  # auto
                    order = ["edge", "piper"] if (not lang.startswith("en") and os.path.exists(_PIPER_MODEL_PATH)) else ["edge"]

                cache_key = (order[0], voice if order[0] == "edge" else "tr_TR-dfki-medium", rate, text)
                cached = _tts_cache_get(cache_key)
                if cached is not None:
                    ctype, audio_bytes = cached
                    ms = int((time.perf_counter() - t0) * 1000)
                    with _VOICE_STATS_LOCK:
                        _VOICE_STATS["tts_calls"] += 1
                        _VOICE_STATS["tts_cache_hits"] += 1
                        _VOICE_STATS["last_tts_ms"] = ms
                        _VOICE_STATS["last_tts_engine"] = order[0] + ":cache"
                    self.send_response(200)
                    self.send_header("Content-Type", ctype)
                    self.send_header("Content-Length", str(len(audio_bytes)))
                    self.send_header("X-Voice-Engine", order[0])
                    self.send_header("X-Voice-Ms", str(ms))
                    self.send_header("X-Voice-Cache", "hit")
                    self.send_header("Cache-Control", "no-store")
                    self.end_headers()
                    self.wfile.write(audio_bytes)
                    return

                last_err = None
                for eng in order:
                    try:
                        if eng == "piper":
                            if lang.startswith("en"):
                                continue
                            pv = _get_piper_voice()
                            if pv is None:
                                raise RuntimeError("Piper TR modeli bulunamadı")
                            buf = io.BytesIO()
                            with wave.open(buf, "wb") as wf:
                                pv.synthesize_wav(text, wf)
                            audio_bytes = buf.getvalue()
                            if not audio_bytes:
                                raise RuntimeError("Piper boş ses çıktısı")
                            ctype = "audio/wav"
                            used_key = ("piper", "tr_TR-dfki-medium", rate, text)
                        else:
                            import edge_tts

                            async def _synth():
                                comm = edge_tts.Communicate(text, voice, rate=rate)
                                b = bytearray()
                                async for ch in comm.stream():
                                    if ch.get("type") == "audio":
                                        b.extend(ch["data"])
                                return bytes(b)

                            audio_bytes = asyncio.run(_synth())
                            if not audio_bytes:
                                raise RuntimeError("Edge TTS boş ses çıktısı")
                            ctype = "audio/mpeg"
                            used_key = ("edge", voice, rate, text)

                        ms = int((time.perf_counter() - t0) * 1000)
                        _tts_cache_put(used_key, ctype, audio_bytes)
                        with _VOICE_STATS_LOCK:
                            _VOICE_STATS["tts_calls"] += 1
                            _VOICE_STATS["last_tts_ms"] = ms
                            _VOICE_STATS["last_tts_engine"] = eng
                        self.send_response(200)
                        self.send_header("Content-Type", ctype)
                        self.send_header("Content-Length", str(len(audio_bytes)))
                        self.send_header("X-Voice-Engine", eng)
                        self.send_header("X-Voice-Ms", str(ms))
                        self.send_header("X-Voice-Cache", "miss")
                        self.send_header("Cache-Control", "no-store")
                        self.end_headers()
                        self.wfile.write(audio_bytes)
                        return
                    except Exception as exc:
                        last_err = exc
                self.send_json({"ok": False, "fallback": "browser", "error": str(last_err or "TTS başarısız")}, status=503)
            elif path == "/api/studio/voice/stt":
                t0 = time.perf_counter()
                body = json.loads(self.read_body() or "{}")
                b64 = str(body.get("audio_b64") or "").strip()
                if not b64:
                    self.send_json({"ok": False, "error": "Ses verisi boş."}, status=400)
                    return
                if "," in b64 and b64.startswith("data:"):
                    b64 = b64.split(",", 1)[1]
                mime = str(body.get("mime") or "audio/webm").lower()
                ext = ".wav" if "wav" in mime else (".ogg" if "ogg" in mime else (".mp4" if "mp4" in mime else ".webm"))
                lang = str(body.get("language") or "tr").strip().lower()
                lang = "en" if lang.startswith("en") else "tr"
                raw_audio = base64.b64decode(b64)
                req_model = str(body.get("model") or "").strip().lower() or None
                audio_np = _decode_audio_to_f32(raw_audio, ext=ext)
                decode_ms = int((time.perf_counter() - t0) * 1000)
                # Silero VAD (ONNX, ~16-44ms): gürültü/tık seslerini Whisper'a sokmadan ele
                vad_has_speech = True
                try:
                    import torch as _torch
                    from silero_vad import get_speech_timestamps as _gst
                    vad_m = _get_silero_vad()
                    if vad_m is not None and len(audio_np) > 0:
                        ts = _gst(_torch.from_numpy(audio_np), vad_m, sampling_rate=16000, min_speech_duration_ms=140)
                        vad_has_speech = bool(ts)
                except Exception:
                    vad_has_speech = True
                if not vad_has_speech:
                    total_ms = int((time.perf_counter() - t0) * 1000)
                    with _VOICE_STATS_LOCK:
                        _VOICE_STATS["stt_calls"] += 1
                        _VOICE_STATS["last_decode_ms"] = decode_ms
                        _VOICE_STATS["last_stt_ms"] = 0
                        _VOICE_STATS["last_stt_total_ms"] = total_ms
                        _VOICE_STATS["last_stt_filtered"] = True
                        _VOICE_STATS["stt_filtered_count"] += 1
                    self.send_json({
                        "ok": True,
                        "text": "",
                        "language": lang,
                        "model": "silero-vad",
                        "decode_ms": decode_ms,
                        "stt_ms": 0,
                        "total_ms": total_ms,
                        "filtered": True,
                    })
                    return
                t_stt = time.perf_counter()
                model, used_model = _get_whisper_model(req_model)
                prompt = (
                    "English conversation. MetaNova."
                    if lang == "en"
                    else "Türkçe sohbet. MetaNova."
                )
                segments, info = model.transcribe(
                    audio_np,
                    language=lang,
                    vad_filter=True,
                    vad_parameters={"min_silence_duration_ms": 400, "speech_pad_ms": 320},
                    beam_size=4,
                    temperature=0.0,
                    condition_on_previous_text=False,
                    no_speech_threshold=0.65,
                    initial_prompt=prompt,
                )
                kept = []
                filtered = False
                for seg in segments:
                    txt = (seg.text or "").strip()
                    if not txt:
                        continue
                    nsp = float(getattr(seg, "no_speech_prob", 0.0) or 0.0)
                    alp = float(getattr(seg, "avg_logprob", 0.0) or 0.0)
                    cr = float(getattr(seg, "compression_ratio", 0.0) or 0.0)
                    if nsp > 0.72 or alp < -1.15 or cr > 2.4 or _WHISPER_HALLUCINATION_RE.match(txt):
                        filtered = True
                        continue
                    kept.append(txt)
                transcript = " ".join(kept).strip()
                stt_ms = int((time.perf_counter() - t_stt) * 1000)
                total_ms = int((time.perf_counter() - t0) * 1000)
                with _VOICE_STATS_LOCK:
                    _VOICE_STATS["stt_calls"] += 1
                    _VOICE_STATS["last_decode_ms"] = decode_ms
                    _VOICE_STATS["last_stt_ms"] = stt_ms
                    _VOICE_STATS["last_stt_total_ms"] = total_ms
                    _VOICE_STATS["last_stt_filtered"] = bool(filtered and not transcript)
                    if filtered and not transcript:
                        _VOICE_STATS["stt_filtered_count"] += 1
                self.send_json({
                    "ok": True,
                    "text": transcript,
                    "language": getattr(info, "language", lang),
                    "model": used_model,
                    "decode_ms": decode_ms,
                    "stt_ms": stt_ms,
                    "total_ms": total_ms,
                    "filtered": bool(filtered and not transcript),
                })
            elif path == "/api/studio/voice/live-turn":
                import aiohttp
                t0 = time.perf_counter()
                body = json.loads(self.read_body() or "{}")
                b64 = str(body.get("audio_b64") or "").strip()
                user_prompt_text = str(body.get("text") or "").strip()
                lang = str(body.get("language") or "tr").strip().lower()
                lang = "en" if lang.startswith("en") else "tr"
                voice = str(body.get("voice") or "Aoede").strip()
                allowed_voices = {
                    "Aoede", "Kore", "Leda", "Zephyr", "Puck", "Charon", "Fenrir", "Orus",
                    "Achernar", "Achird", "Algenib", "Algieba", "Alnilam", "Autonoe", "Callirrhoe",
                    "Despina", "Enceladus", "Erinome", "Gacrux", "Iapetus", "Laomedeia", "Pulcherrima",
                    "Rasalgethi", "Sadachbia", "Sadaltager", "Schedar", "Sulafat", "Umbriel",
                    "Vindemiatrix", "Zubenelgenubi",
                }
                if voice not in allowed_voices:
                    voice = "Aoede"
                live_model = str(body.get("model") or "models/gemini-3.8-live").strip()
                if not live_model.startswith("models/"):
                    live_model = "models/" + live_model
                history = body.get("history") if isinstance(body.get("history"), list) else []

                # Read Gemini API key from studio_settings.json
                settings_path = os.path.join(_THIS_DIR, "Projects", "studio_settings.json")
                gemini_key = ""
                if os.path.exists(settings_path):
                    try:
                        sd = json.load(open(settings_path, encoding="utf-8"))
                        gemini_key = str(sd.get("geminiApiKey") or sd.get("geminiApiKey2") or sd.get("geminiApiKey3") or "").strip()
                    except Exception:
                        gemini_key = ""
                if not gemini_key:
                    self.send_json({"ok": False, "error": "Gemini API anahtarı bulunamadı.", "fallback": "classic"}, status=400)
                    return

                pcm16 = b""
                if b64:
                    if "," in b64 and b64.startswith("data:"):
                        b64 = b64.split(",", 1)[1]
                    mime = str(body.get("mime") or "audio/wav").lower()
                    ext = ".wav" if "wav" in mime else (".ogg" if "ogg" in mime else (".mp4" if "mp4" in mime else ".webm"))
                    raw_audio = base64.b64decode(b64)
                    audio_np = _decode_audio_to_f32(raw_audio, ext=ext)
                    import numpy as np
                    pcm16 = np.clip(audio_np * 32767.0, -32768, 32767).astype(np.int16).tobytes()
                elif not user_prompt_text:
                    self.send_json({"ok": False, "error": "Ses veya metin boş."}, status=400)
                    return

                sys_lines = [
                    "Sen MetaNova'sın, sesli yapay zekâ asistanısın."
                    if lang == "tr"
                    else "You are MetaNova, the live voice AI assistant.",
                    "Doğal, samimi, akıcı ve insan gibi Türkçe konuş; kısa ve net yanıt ver (1–3 cümle)."
                    if lang == "tr"
                    else "Speak naturally, warmly, and concisely in English (1-3 sentences).",
                ]
                if history:
                    ctx_parts = []
                    for item in history[-6:]:
                        if not isinstance(item, dict):
                            continue
                        r = "Kullanıcı" if item.get("role") == "user" else "MetaNova"
                        c = str(item.get("content") or "").strip().replace("\n", " ")[:260]
                        if c:
                            ctx_parts.append(f"{r}: {c}")
                    if ctx_parts:
                        sys_lines.append("Son sohbet bağlamı:\n" + "\n".join(ctx_parts))
                sys_instruction = "\n".join(sys_lines)

                async def _run_live_turn():
                    ws_url = f"wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key={gemini_key}"
                    setup_msg = {
                        "setup": {
                            "model": live_model,
                            "generationConfig": {
                                "responseModalities": ["AUDIO"],
                                "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}},
                            },
                            "inputAudioTranscription": {},
                            "outputAudioTranscription": {},
                            "systemInstruction": {"parts": [{"text": sys_instruction}]},
                        }
                    }
                    if pcm16:
                        setup_msg["setup"]["realtimeInputConfig"] = {"automaticActivityDetection": {"disabled": True}}
                    async with aiohttp.ClientSession() as session:
                        async with session.ws_connect(ws_url, timeout=15) as ws:
                            await ws.send_json(setup_msg)
                            first = await asyncio.wait_for(ws.receive(), timeout=12)
                            first_data = json.loads(first.data.decode() if isinstance(first.data, bytes) else first.data)
                            if "setupComplete" not in first_data:
                                raise RuntimeError(f"Gemini Live setup başarısız: {str(first_data)[:180]}")

                            if pcm16:
                                await ws.send_json({"realtimeInput": {"activityStart": {}}})
                                chunk_sz = 6400
                                for i in range(0, len(pcm16), chunk_sz):
                                    await ws.send_json({
                                        "realtimeInput": {
                                            "audio": {
                                                "mimeType": "audio/pcm;rate=16000",
                                                "data": base64.b64encode(pcm16[i:i + chunk_sz]).decode("ascii"),
                                            }
                                        }
                                    })
                                await ws.send_json({"realtimeInput": {"activityEnd": {}}})
                            else:
                                await ws.send_json({
                                    "clientContent": {
                                        "turns": [{"role": "user", "parts": [{"text": user_prompt_text}]}],
                                        "turnComplete": True,
                                    }
                                })

                            user_tr = []
                            ai_tr = []
                            out_pcm = bytearray()
                            first_ms = None
                            while True:
                                msg = await asyncio.wait_for(ws.receive(), timeout=18)
                                if msg.type in (aiohttp.WSMsgType.TEXT, aiohttp.WSMsgType.BINARY):
                                    d = json.loads(msg.data.decode() if isinstance(msg.data, bytes) else msg.data)
                                    sc = d.get("serverContent") or {}
                                    it = (sc.get("inputTranscription") or {}).get("text")
                                    ot = (sc.get("outputTranscription") or {}).get("text")
                                    if it:
                                        user_tr.append(it)
                                    if ot:
                                        ai_tr.append(ot)
                                    for p in (sc.get("modelTurn") or {}).get("parts") or []:
                                        inl = p.get("inlineData") or {}
                                        if inl.get("data"):
                                            if first_ms is None:
                                                first_ms = int((time.perf_counter() - t0) * 1000)
                                            out_pcm.extend(base64.b64decode(inl["data"]))
                                    if sc.get("turnComplete"):
                                        break
                                elif msg.type in (aiohttp.WSMsgType.ERROR, aiohttp.WSMsgType.CLOSE):
                                    break
                            return ("".join(user_tr).strip(), "".join(ai_tr).strip(), bytes(out_pcm), first_ms)

                user_txt, ai_txt, out_pcm, first_ms = asyncio.run(_run_live_turn())
                if not out_pcm:
                    self.send_json({"ok": False, "error": "Gemini Live boş ses döndürdü.", "fallback": "classic"}, status=502)
                    return
                wav_buf = io.BytesIO()
                with wave.open(wav_buf, "wb") as wf:
                    wf.setnchannels(1)
                    wf.setsampwidth(2)
                    wf.setframerate(24000)
                    wf.writeframes(out_pcm)
                wav_bytes = wav_buf.getvalue()
                total_ms = int((time.perf_counter() - t0) * 1000)
                self.send_json({
                    "ok": True,
                    "user_text": user_txt or user_prompt_text,
                    "text": ai_txt,
                    "audio_b64": base64.b64encode(wav_bytes).decode("ascii"),
                    "mime": "audio/wav",
                    "voice": voice,
                    "model": live_model,
                    "first_ms": first_ms or total_ms,
                    "total_ms": total_ms,
                })
            elif path == "/api/studio/voice/log":
                body = json.loads(self.read_body() or "{}")
                role = str(body.get("role") or "user").strip().lower()
                if role not in ("user", "assistant"):
                    role = "user"
                content = str(body.get("content") or "").strip()
                if not content:
                    self.send_json({"ok": False, "error": "empty"}, status=400)
                    return
                proj_dir = os.path.join(_THIS_DIR, "Projects")
                os.makedirs(proj_dir, exist_ok=True)
                log_path = os.path.join(proj_dir, "voice_session_log.jsonl")
                rec = {"ts": time.strftime("%Y-%m-%d %H:%M:%S"), "role": role, "content": content[:1200]}
                with open(log_path, "a", encoding="utf-8") as lf:
                    lf.write(json.dumps(rec, ensure_ascii=False) + "\n")
                self.send_json({"ok": True})
            elif path == "/api/studio/voice/generate-image":
                body = json.loads(self.read_body() or "{}")
                prompt = str(body.get("prompt") or "").strip()
                title = str(body.get("title") or "Konsept Görsel").strip()
                mode = str(body.get("mode") or "concept").strip()
                project = body.get("project")
                if not prompt:
                    self.send_json({"ok": False, "error": "empty prompt"}, status=400)
                    return
                try:
                    res = studio_tools.tool_generate_image(prompt, title=title, mode=mode, project=project)
                    self.send_json(res)
                except Exception as exc:
                    self.send_json({"ok": False, "error": str(exc)}, status=500)
            elif path == "/api/studio/voice/send-to-modly":
                import shutil
                body = json.loads(self.read_body() or "{}")
                img_url = str(body.get("url") or "").strip()
                title = str(body.get("title") or "concept").strip()
                if not img_url:
                    self.send_json({"ok": False, "error": "empty url"}, status=400)
                    return
                # Resolve /media/<file> safely inside EverythingStudio/media
                fname = os.path.basename(urllib.parse.unquote(img_url.split("?")[0]))
                src_path = os.path.join(_THIS_DIR, "media", fname)
                if not os.path.isfile(src_path):
                    self.send_json({"ok": False, "error": f"Görsel bulunamadı: {fname}"}, status=404)
                    return
                modly_refs = os.path.join(os.environ.get("USERPROFILE", ""), "Documents", "Modly", "workspace", "refs")
                os.makedirs(modly_refs, exist_ok=True)
                slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", title.lower()).strip("_")[:32] or "ref"
                ext = os.path.splitext(fname)[1] or ".png"
                dst_path = os.path.join(modly_refs, f"{slug}_{int(time.time())}{ext}")
                shutil.copy2(src_path, dst_path)
                modly_exe = os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs", "Modly", "Modly.exe")
                launched = False
                if os.path.isfile(modly_exe):
                    try:
                        # Check if already running
                        chk = subprocess.run(
                            ["tasklist", "/FI", "IMAGENAME eq Modly.exe"],
                            capture_output=True, text=True, creationflags=0x08000000,
                        )
                        if "Modly.exe" not in (chk.stdout or ""):
                            subprocess.Popen([modly_exe], creationflags=0x08000000)
                            launched = True
                    except Exception:
                        pass
                self.send_json({"ok": True, "refPath": dst_path, "modlyLaunched": launched, "modlyFound": os.path.isfile(modly_exe)})
            elif path == "/api/studio/voice/live-stream":
                import aiohttp
                t0 = time.perf_counter()
                body = json.loads(self.read_body() or "{}")
                b64 = str(body.get("audio_b64") or "").strip()
                user_prompt_text = str(body.get("text") or "").strip()
                lang = str(body.get("language") or "tr").strip().lower()
                lang = "en" if lang.startswith("en") else "tr"
                voice = str(body.get("voice") or "Aoede").strip()
                allowed_voices = {
                    "Aoede", "Kore", "Leda", "Zephyr", "Puck", "Charon", "Fenrir", "Orus",
                    "Achernar", "Achird", "Algenib", "Algieba", "Alnilam", "Autonoe", "Callirrhoe",
                    "Despina", "Enceladus", "Erinome", "Gacrux", "Iapetus", "Laomedeia", "Pulcherrima",
                    "Rasalgethi", "Sadachbia", "Sadaltager", "Schedar", "Sulafat", "Umbriel",
                    "Vindemiatrix", "Zubenelgenubi",
                }
                if voice not in allowed_voices:
                    voice = "Aoede"
                live_model = str(body.get("model") or "models/gemini-3.8-live").strip()
                if not live_model.startswith("models/"):
                    live_model = "models/" + live_model
                history = body.get("history") if isinstance(body.get("history"), list) else []

                settings_path = os.path.join(_THIS_DIR, "Projects", "studio_settings.json")
                gemini_key = ""
                if os.path.exists(settings_path):
                    try:
                        sd = json.load(open(settings_path, encoding="utf-8"))
                        gemini_key = str(sd.get("geminiApiKey") or sd.get("geminiApiKey2") or sd.get("geminiApiKey3") or "").strip()
                    except Exception:
                        gemini_key = ""
                if not gemini_key:
                    self.send_json({"ok": False, "error": "Gemini API anahtarı bulunamadı.", "fallback": "classic"}, status=400)
                    return

                pcm16 = b""
                if b64:
                    if "," in b64 and b64.startswith("data:"):
                        b64 = b64.split(",", 1)[1]
                    mime = str(body.get("mime") or "audio/wav").lower()
                    ext = ".wav" if "wav" in mime else (".ogg" if "ogg" in mime else (".mp4" if "mp4" in mime else ".webm"))
                    raw_audio = base64.b64decode(b64)
                    audio_np = _decode_audio_to_f32(raw_audio, ext=ext)
                    import numpy as np
                    pcm16 = np.clip(audio_np * 32767.0, -32768, 32767).astype(np.int16).tobytes()
                elif not user_prompt_text:
                    self.send_json({"ok": False, "error": "Ses veya metin boş."}, status=400)
                    return

                sys_lines = [
                    "Sen MetaNova'sın, ana orkestratör ve canlı sesli asistansın."
                    if lang == "tr"
                    else "You are MetaNova, the main orchestrator and live voice AI assistant.",
                    "ÖNEMLİ YETENEKLERİN (ASLA 'görsel üretemem' veya 'ben metin tabanlıyım' DEME): "
                    "Sen tek başına bir sohbet botu değilsin; arka planda 9 yapay zekâ ajanı ve yerel stüdyo araçlarını yönetiyorsun: "
                    "1) Fooocus (SDXL) ile yerel konsept & 4 yönlü 3D referans görsel üretimi, "
                    "2) Blender MCP ve Modly 3D ile 3D modelleme/sahne/FBX-GLB, "
                    "3) Araştırma Ajanı (canlı web/Steam verisi), "
                    "4) Ses & UI Uzmanı, QA & Kod Denetçisi, Roblox Studio, Unity, Unreal Engine, Trello ve dosya/komut araçları. "
                    "Kullanıcı görsel üretmeni, çizmeni, 3D tasarım/plan yapmanı veya araştırma yaptırmanı isterse "
                    "hemen kısa (1-2 cümle) ve net biçimde 'Tamam, Fooocus görsel ajanına gönderiyorum, ekranda açılacak' "
                    "veya 'Tamam, ilgili ajana devrediyorum' de. Doğal, samimi, akıcı Türkçe konuş."
                    if lang == "tr"
                    else "IMPORTANT CAPABILITIES (NEVER say 'I cannot generate images' or 'I am text-only'): "
                    "You orchestrate 9 AI agents and local tools in MetaNova: Fooocus SDXL image generation, "
                    "Blender MCP & Modly 3D, Research Agent, Audio & UI, QA & Code, Roblox/Unity/Unreal, and Trello. "
                    "When asked to generate an image, design 3D assets, research, or create a plan, confirm briefly in 1-2 sentences "
                    "that you are dispatching it to the studio agent and it will appear on screen shortly.",
                ]
                if history:
                    ctx_parts = []
                    for item in history[-6:]:
                        if not isinstance(item, dict):
                            continue
                        r = "Kullanıcı" if item.get("role") == "user" else "MetaNova"
                        c = str(item.get("content") or "").strip().replace("\n", " ")[:240]
                        if c:
                            ctx_parts.append(f"{r}: {c}")
                    if ctx_parts:
                        sys_lines.append("Son sohbet bağlamı:\n" + "\n".join(ctx_parts))
                sys_instruction = "\n".join(sys_lines)

                self.send_response(200)
                self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                self.send_header("X-Accel-Buffering", "no")
                self.send_header("Connection", "close")
                self.end_headers()

                def _emit(obj):
                    line = (json.dumps(obj, ensure_ascii=False) + "\n").encode("utf-8")
                    self.wfile.write(line)
                    self.wfile.flush()

                async def _run_live_stream():
                    ws_url = f"wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key={gemini_key}"
                    setup_msg = {
                        "setup": {
                            "model": live_model,
                            "generationConfig": {
                                "responseModalities": ["AUDIO"],
                                "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}},
                            },
                            "inputAudioTranscription": {},
                            "outputAudioTranscription": {},
                            "systemInstruction": {"parts": [{"text": sys_instruction}]},
                        }
                    }
                    if pcm16:
                        setup_msg["setup"]["realtimeInputConfig"] = {"automaticActivityDetection": {"disabled": True}}
                    async with aiohttp.ClientSession() as session:
                        candidate_models = [live_model]
                        for fb_lm in ("models/gemini-2.5-flash-native-audio-latest", "models/gemini-2.0-flash-live-001"):
                            if fb_lm not in candidate_models:
                                candidate_models.append(fb_lm)
                        last_setup_err = None
                        ws = None
                        used_live_model = live_model
                        for cand_m in candidate_models:
                            setup_msg["setup"]["model"] = cand_m
                            try:
                                ws_try = await session.ws_connect(ws_url, timeout=15)
                                await ws_try.send_json(setup_msg)
                                first = await asyncio.wait_for(ws_try.receive(), timeout=12)
                                if first.type not in (aiohttp.WSMsgType.TEXT, aiohttp.WSMsgType.BINARY):
                                    close_reason = f"WS kapandı (type={first.type.name}, code={first.data}, extra={first.extra})"
                                    await ws_try.close()
                                    last_setup_err = close_reason
                                    continue
                                first_data = json.loads(first.data.decode("utf-8", "replace") if isinstance(first.data, bytes) else str(first.data))
                                if "setupComplete" not in first_data:
                                    await ws_try.close()
                                    last_setup_err = f"Gemini Live setup başarısız ({cand_m}): {str(first_data)[:180]}"
                                    continue
                                ws = ws_try
                                used_live_model = cand_m
                                break
                            except Exception as se:
                                last_setup_err = str(se)
                        if ws is None:
                            raise RuntimeError(last_setup_err or "Gemini Live bağlantısı kurulamadı")
                        try:
                            if pcm16:
                                await ws.send_json({"realtimeInput": {"activityStart": {}}})
                                chunk_sz = 6400
                                for i in range(0, len(pcm16), chunk_sz):
                                    await ws.send_json({
                                        "realtimeInput": {
                                            "audio": {
                                                "mimeType": "audio/pcm;rate=16000",
                                                "data": base64.b64encode(pcm16[i:i + chunk_sz]).decode("ascii"),
                                            }
                                        }
                                    })
                                await ws.send_json({"realtimeInput": {"activityEnd": {}}})
                            else:
                                await ws.send_json({
                                    "clientContent": {
                                        "turns": [{"role": "user", "parts": [{"text": user_prompt_text}]}],
                                        "turnComplete": True,
                                    }
                                })

                            first_ms = None
                            got_audio = False
                            while True:
                                msg = await asyncio.wait_for(ws.receive(), timeout=18)
                                if msg.type in (aiohttp.WSMsgType.TEXT, aiohttp.WSMsgType.BINARY):
                                    d = json.loads(msg.data.decode("utf-8", "replace") if isinstance(msg.data, bytes) else str(msg.data))
                                    sc = d.get("serverContent") or {}
                                    it = (sc.get("inputTranscription") or {}).get("text")
                                    ot = (sc.get("outputTranscription") or {}).get("text")
                                    if it:
                                        _emit({"type": "user", "text": it})
                                    if ot:
                                        _emit({"type": "ai", "text": ot})
                                    for p in (sc.get("modelTurn") or {}).get("parts") or []:
                                        inl = p.get("inlineData") or {}
                                        if inl.get("data"):
                                            if first_ms is None:
                                                first_ms = int((time.perf_counter() - t0) * 1000)
                                            got_audio = True
                                            _emit({"type": "audio", "pcm": inl["data"], "rate": 24000, "first_ms": first_ms})
                                    if sc.get("turnComplete"):
                                        break
                                elif msg.type in (aiohttp.WSMsgType.ERROR, aiohttp.WSMsgType.CLOSE):
                                    break
                            total_ms = int((time.perf_counter() - t0) * 1000)
                            if not got_audio:
                                _emit({"type": "error", "error": "Gemini Live boş ses döndürdü."})
                            else:
                                _emit({"type": "done", "first_ms": first_ms or total_ms, "total_ms": total_ms, "voice": voice, "model": used_live_model})
                        finally:
                            await ws.close()

                try:
                    asyncio.run(_run_live_stream())
                except BrokenPipeError:
                    pass
                except Exception as exc:
                    try:
                        _emit({"type": "error", "error": str(exc)})
                    except Exception:
                        pass
            else:
                self.send_json({"ok": False, "error": "Not found"}, status=404)
        except Exception as exc:
            self.send_json({"ok": False, "error": str(exc)}, status=500)
        finally:
            if not getattr(self, "_body_consumed", False):
                try:
                    length = int(self.headers.get("Content-Length", "0") or "0")
                    if 0 < length <= 25 * 1024 * 1024:
                        self.rfile.read(length)
                except Exception:
                    pass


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
    # Arka planda Whisper base ve Piper TR modellerini önceden yükle (ilk konuşmada 0 ms soğuk başlangıç!)
    def _prewarm_voice():
        try:
            _get_silero_vad()
        except Exception:
            pass
        try:
            _get_whisper_model("small")
        except Exception:
            pass
        try:
            _get_piper_voice()
        except Exception:
            pass
    threading.Thread(target=_prewarm_voice, daemon=True).start()
    try:
        studio_runtime.start_background_services()
        studio_collab.start_trigger_watcher()
        studio_governance.append_audit("system", "server_start", f"http://127.0.0.1:{PORT}/", "ok")
    except Exception as _rt_exc:
        print(f"[studio_runtime] start error: {_rt_exc}", flush=True)
    class FastThreadingHTTPServer(ThreadingHTTPServer):
        allow_reuse_address = True
        request_queue_size = 128
        daemon_threads = True

    server = FastThreadingHTTPServer(("127.0.0.1", PORT), DashboardHandler)
    print(f"Game Studio Mission Control (Threaded): http://127.0.0.1:{PORT}/", flush=True)
    server.serve_forever()
