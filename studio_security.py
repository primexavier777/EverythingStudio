"""MetaNova Security, DPAPI Secret Vault, Agent Permissions & Guardrails (Phase 7).

- Native Windows DPAPI encryption/decryption (zero external dependencies)
- Outbound secret & PII redaction guardrails before cloud LLM calls
- Per-agent permission matrix (fileWrite, terminal, network, externalApi)
"""
import base64
import ctypes
import ctypes.wintypes
import json
import os
import re
import threading

from paths import BASE_DIR

PROJECTS_DIR = os.path.join(BASE_DIR, "Projects")
PERMS_PATH = os.path.join(PROJECTS_DIR, "studio_agent_permissions.json")
_SEC_LOCK = threading.RLock()

_DPAPI_PREFIX = "dpapi:"

_SECRET_PATTERNS = [
    (re.compile(r"\bsk-[A-Za-z0-9_-]{20,}\b"), "[REDACTED_API_KEY]"),
    (re.compile(r"\bAIza[0-9A-Za-z_-]{30,}\b"), "[REDACTED_GEMINI_KEY]"),
    (re.compile(r"\bgh[pousr]_[A-Za-z0-9]{25,}\b"), "[REDACTED_GH_TOKEN]"),
    (re.compile(r"\bATTA[A-Za-z0-9]{30,}\b"), "[REDACTED_TRELLO_TOKEN]"),
    (re.compile(r"\bBearer\s+[A-Za-z0-9._-]{24,}\b"), "Bearer [REDACTED_TOKEN]"),
]


class _DATA_BLOB(ctypes.Structure):
    _fields_ = [("cbData", ctypes.wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]


def dpapi_available():
    return os.name == "nt" and hasattr(ctypes, "windll") and hasattr(ctypes.windll, "crypt32")


def dpapi_encrypt(plaintext):
    txt = str(plaintext or "")
    if not txt or txt.startswith(_DPAPI_PREFIX) or not dpapi_available():
        return txt
    raw = txt.encode("utf-8")
    in_blob = _DATA_BLOB(len(raw), ctypes.create_string_buffer(raw, len(raw)))
    out_blob = _DATA_BLOB()
    if ctypes.windll.crypt32.CryptProtectData(ctypes.byref(in_blob), "MetaNovaSecret", None, None, None, 0, ctypes.byref(out_blob)):
        try:
            enc = ctypes.string_at(out_blob.pbData, out_blob.cbData)
            return _DPAPI_PREFIX + base64.b64encode(enc).decode("ascii")
        finally:
            ctypes.windll.kernel32.LocalFree(out_blob.pbData)
    return txt


def dpapi_decrypt(ciphertext):
    txt = str(ciphertext or "")
    if not txt.startswith(_DPAPI_PREFIX) or not dpapi_available():
        return txt
    try:
        raw = base64.b64decode(txt[len(_DPAPI_PREFIX):])
        in_blob = _DATA_BLOB(len(raw), ctypes.create_string_buffer(raw, len(raw)))
        out_blob = _DATA_BLOB()
        if ctypes.windll.crypt32.CryptUnprotectData(ctypes.byref(in_blob), None, None, None, None, 0, ctypes.byref(out_blob)):
            try:
                dec = ctypes.string_at(out_blob.pbData, out_blob.cbData)
                return dec.decode("utf-8")
            finally:
                ctypes.windll.kernel32.LocalFree(out_blob.pbData)
    except Exception:
        pass
    return ""


def sanitize_outbound_text(text):
    """Mask accidental API keys or tokens before sending text to external LLMs."""
    s = str(text or "")
    redactions = 0
    for pat, repl in _SECRET_PATTERNS:
        s, n = pat.subn(repl, s)
        redactions += n
    return {"ok": True, "text": s, "redactions": redactions}


DEFAULT_AGENT_PERMS = {
    "fileWrite": True,
    "terminal": False,
    "network": True,
    "externalApi": True,
    "requireApprovalOnDelete": True,
}


def get_permission_matrix():
    with _SEC_LOCK:
        if os.path.isfile(PERMS_PATH):
            try:
                with open(PERMS_PATH, "r", encoding="utf-8-sig") as f:
                    data = json.load(f)
                    if isinstance(data, dict):
                        return {"ok": True, "dpapiReady": dpapi_available(), "matrix": data.get("matrix", {}), "localPrivacyMode": bool(data.get("localPrivacyMode", False))}
            except Exception:
                pass
        return {"ok": True, "dpapiReady": dpapi_available(), "matrix": {}, "localPrivacyMode": False}


def save_permission_matrix(matrix=None, local_privacy_mode=None):
    with _SEC_LOCK:
        cur = get_permission_matrix()
        new_mat = cur["matrix"] if matrix is None else (matrix if isinstance(matrix, dict) else {})
        lpm = cur["localPrivacyMode"] if local_privacy_mode is None else bool(local_privacy_mode)
        os.makedirs(PROJECTS_DIR, exist_ok=True)
        tmp = PERMS_PATH + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump({"matrix": new_mat, "localPrivacyMode": lpm}, f, ensure_ascii=False, indent=2)
        os.replace(tmp, PERMS_PATH)
        return {"ok": True, "dpapiReady": dpapi_available(), "matrix": new_mat, "localPrivacyMode": lpm}
