"""MetaNova Isolated Code Sandbox (Phase 4).

Executes Python or Node.js snippets in an isolated temporary directory with:
- Stripped environment variables (no API keys or user tokens leaked to child process)
- Strict wall-clock timeout (default 12s, max 30s)
- Bounded stdout/stderr capture
"""
import os
import shutil
import subprocess
import sys
import tempfile
import time

SAFE_ENV_KEYS = ("SYSTEMROOT", "WINDIR", "COMSPEC", "PATH", "PATHEXT", "TEMP", "TMP", "PYTHONIOENCODING")
BLOCKED_PATTERNS = (
    "format c:", "rmdir /s", "remove-item -recurse -force c:\\", "reg delete", "net user", "shutdown /",
)


def run_sandboxed_code(code, language="python", timeout_sec=12):
    src = str(code or "")
    if not src.strip():
        return {"ok": False, "error": "Çalıştırılacak kod boş olamaz."}
    low = src.lower()
    for pat in BLOCKED_PATTERNS:
        if pat in low:
            return {"ok": False, "error": f"Güvenlik politikası engeli: '{pat}' sandbox içinde çalıştırılamaz."}

    lang = str(language or "python").strip().lower()
    if lang not in ("python", "py", "node", "js", "javascript"):
        return {"ok": False, "error": f"Desteklenmeyen sandbox dili: {lang}"}
    is_node = lang in ("node", "js", "javascript")
    timeout = max(2, min(30, int(timeout_sec or 12)))

    work_dir = tempfile.mkdtemp(prefix="metanova_sbx_")
    t0 = time.time()
    try:
        ext = ".mjs" if is_node else ".py"
        script_path = os.path.join(work_dir, "main" + ext)
        with open(script_path, "w", encoding="utf-8") as f:
            f.write(src)

        clean_env = {k: os.environ[k] for k in SAFE_ENV_KEYS if k in os.environ}
        clean_env["PYTHONIOENCODING"] = "utf-8"
        clean_env["METANOVA_SANDBOX"] = "1"
        cmd = ["node", script_path] if is_node else [sys.executable, "-I", script_path]

        proc = subprocess.run(
            cmd,
            cwd=work_dir,
            env=clean_env,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        return {
            "ok": proc.returncode == 0,
            "language": "node" if is_node else "python",
            "exitCode": proc.returncode,
            "durationMs": int((time.time() - t0) * 1000),
            "stdout": (proc.stdout or "")[:8000],
            "stderr": (proc.stderr or "")[:4000],
        }
    except subprocess.TimeoutExpired:
        return {
            "ok": False,
            "language": "node" if is_node else "python",
            "exitCode": -1,
            "durationMs": int((time.time() - t0) * 1000),
            "error": f"Sandbox zaman aşımı ({timeout}s aşıldı).",
        }
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)
