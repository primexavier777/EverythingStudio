"""MetaNova GPU/VRAM Concurrency Guard & Performance Manager (Phase 5).

Prevents heavy local GPU workloads (Modly 3D, ComfyUI, SD Forge, Local LLM)
from colliding and exhausting VRAM simultaneously.
"""
import datetime
import threading
import time
import uuid

_VRAM_LOCK = threading.RLock()
_ACTIVE_LEASES = {}  # lease_id -> {owner, kind, estMb, startedAt, expiresAt}
_DEFAULT_BUDGET_MB = 7200


def _prune_expired():
    now = time.time()
    dead = [k for k, v in _ACTIVE_LEASES.items() if v.get("expiresAt", 0) <= now]
    for k in dead:
        _ACTIVE_LEASES.pop(k, None)


def get_vram_queue_status(budget_mb=_DEFAULT_BUDGET_MB):
    with _VRAM_LOCK:
        _prune_expired()
        used = sum(int(v.get("estMb", 0)) for v in _ACTIVE_LEASES.values())
        leases = [
            {
                "leaseId": k,
                "owner": v["owner"],
                "kind": v["kind"],
                "estMb": v["estMb"],
                "startedAt": v["startedAt"],
            }
            for k, v in _ACTIVE_LEASES.items()
        ]
        return {
            "ok": True,
            "budgetMb": int(budget_mb),
            "reservedMb": used,
            "availableMb": max(0, int(budget_mb) - used),
            "activeLeases": leases,
        }


def acquire_vram_lease(owner, kind="3d", est_mb=3200, ttl_sec=300, budget_mb=_DEFAULT_BUDGET_MB):
    with _VRAM_LOCK:
        _prune_expired()
        est = max(256, int(est_mb or 2048))
        used = sum(int(v.get("estMb", 0)) for v in _ACTIVE_LEASES.values())
        if used + est > int(budget_mb) and _ACTIVE_LEASES:
            holders = [v["owner"] for v in _ACTIVE_LEASES.values()]
            return {
                "ok": False,
                "queued": True,
                "error": f"VRAM koruma kilidi aktif ({used}/{budget_mb} MB kullanımda: {', '.join(holders)}).",
                **get_vram_queue_status(budget_mb),
            }
        lid = f"vram-{uuid.uuid4().hex[:8]}"
        _ACTIVE_LEASES[lid] = {
            "owner": str(owner or "MetaNova")[:64],
            "kind": str(kind or "gpu")[:32],
            "estMb": est,
            "startedAt": datetime.datetime.now().isoformat(timespec="seconds"),
            "expiresAt": time.time() + max(30, min(1800, int(ttl_sec or 300))),
        }
        return {"ok": True, "leaseId": lid, **get_vram_queue_status(budget_mb)}


def release_vram_lease(lease_id):
    with _VRAM_LOCK:
        removed = _ACTIVE_LEASES.pop(str(lease_id or ""), None) is not None
        return {"ok": True, "released": removed, **get_vram_queue_status()}
