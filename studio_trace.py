"""MetaNova Execution Trace & File Rollback Engine (Phase 6).

- Step-by-step execution traces (actor, tool/model, durationMs, tokens, status)
- Safe pre-edit file snapshots in Projects/rollback_snapshots/ with 1-click restore
"""
import datetime
import json
import os
import shutil
import threading
import uuid

from paths import BASE_DIR

PROJECTS_DIR = os.path.join(BASE_DIR, "Projects")
TRACES_PATH = os.path.join(PROJECTS_DIR, "studio_traces.json")
ROLLBACK_DIR = os.path.join(PROJECTS_DIR, "rollback_snapshots")
ROLLBACK_INDEX = os.path.join(ROLLBACK_DIR, "index.json")

_TRACE_LOCK = threading.RLock()
MAX_TRACES = 300
MAX_SNAPSHOTS = 40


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


def _write_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def record_trace(actor, step_type, name, status="ok", duration_ms=0, tokens=0, detail="", run_id=""):
    with _TRACE_LOCK:
        store = _read_json(TRACES_PATH, {"traces": []})
        traces = store.get("traces") if isinstance(store, dict) else []
        entry = {
            "id": f"tr-{uuid.uuid4().hex[:8]}",
            "at": _now_iso(),
            "runId": str(run_id or "")[:40],
            "actor": str(actor or "MetaNova")[:64],
            "type": str(step_type or "step")[:32],
            "name": str(name or "")[:120],
            "status": str(status or "ok")[:24],
            "durationMs": int(duration_ms or 0),
            "tokens": int(tokens or 0),
            "detail": str(detail or "")[:400],
        }
        traces.append(entry)
        if len(traces) > MAX_TRACES:
            traces = traces[-MAX_TRACES:]
        _write_json(TRACES_PATH, {"traces": traces})
        return entry


def list_traces(limit=60, actor="", run_id=""):
    with _TRACE_LOCK:
        store = _read_json(TRACES_PATH, {"traces": []})
        traces = list(reversed(store.get("traces", [])))
    if actor:
        al = actor.strip().lower()
        traces = [t for t in traces if al in (t.get("actor") or "").lower()]
    if run_id:
        traces = [t for t in traces if t.get("runId") == run_id]
    lim = max(1, min(200, int(limit or 60)))
    return {"ok": True, "traces": traces[:lim], "total": len(traces)}


def create_rollback_snapshot(file_path, label="", actor="MetaNova"):
    ap = os.path.abspath(str(file_path or ""))
    if not os.path.isfile(ap):
        return {"ok": False, "error": "Yedeklenecek dosya bulunamadı."}
    with _TRACE_LOCK:
        os.makedirs(ROLLBACK_DIR, exist_ok=True)
        snap_id = f"snap-{uuid.uuid4().hex[:8]}"
        dest = os.path.join(ROLLBACK_DIR, snap_id + ".bak")
        shutil.copy2(ap, dest)
        idx = _read_json(ROLLBACK_INDEX, {"snapshots": []})
        snaps = idx.get("snapshots", [])
        rec = {
            "id": snap_id,
            "at": _now_iso(),
            "filePath": ap,
            "fileName": os.path.basename(ap),
            "sizeBytes": os.path.getsize(dest),
            "label": str(label or f"{os.path.basename(ap)} anlık yedeği")[:120],
            "actor": str(actor or "MetaNova")[:64],
            "backupFile": dest,
        }
        snaps.append(rec)
        while len(snaps) > MAX_SNAPSHOTS:
            old = snaps.pop(0)
            try:
                if old.get("backupFile") and os.path.isfile(old["backupFile"]):
                    os.remove(old["backupFile"])
            except Exception:
                pass
        _write_json(ROLLBACK_INDEX, {"snapshots": snaps})
        return {"ok": True, "snapshot": rec}


def list_rollback_snapshots(limit=25):
    with _TRACE_LOCK:
        idx = _read_json(ROLLBACK_INDEX, {"snapshots": []})
        snaps = list(reversed(idx.get("snapshots", [])))
    return {"ok": True, "snapshots": snaps[: max(1, int(limit or 25))]}


def restore_rollback_snapshot(snap_id):
    with _TRACE_LOCK:
        idx = _read_json(ROLLBACK_INDEX, {"snapshots": []})
        snaps = idx.get("snapshots", [])
        rec = next((s for s in snaps if s.get("id") == snap_id), None)
        if not rec:
            return {"ok": False, "error": "Geri sarma noktası bulunamadı."}
        bak = rec.get("backupFile") or ""
        target = rec.get("filePath") or ""
        if not os.path.isfile(bak):
            return {"ok": False, "error": "Yedek dosyası diskte bulunamadı."}
        os.makedirs(os.path.dirname(target), exist_ok=True)
        shutil.copy2(bak, target)
        record_trace(rec.get("actor", "MetaNova"), "rollback", f"Restore {rec.get('fileName')}", status="ok", detail=target)
        return {"ok": True, "restored": target, "snapshot": rec}
