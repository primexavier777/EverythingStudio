import json
import os
import sys
import uuid

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import openbot_bridge


_SESSIONS = {}


def _send(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def _extract_text(prompt_param):
    if isinstance(prompt_param, str):
        return prompt_param.strip()
    if isinstance(prompt_param, list):
        parts = []
        for item in prompt_param:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict) and item.get("type") == "text":
                parts.append(str(item.get("text") or ""))
        return "\n".join(p for p in parts if p).strip()
    if isinstance(prompt_param, dict):
        return str(prompt_param.get("text") or "").strip()
    return ""


def _handle_request(req):
    req_id = req.get("id")
    method = req.get("method") or ""
    params = req.get("params") or {}

    if method == "initialize":
        _send({
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": 1,
                "agentCapabilities": {"loadSession": False},
                "agentInfo": {"name": "EverythingStudio", "version": "1.0.0"},
            },
        })
        return

    if method == "session/new":
        sid = f"es-acp-{uuid.uuid4().hex[:10]}"
        _SESSIONS[sid] = []
        _send({"jsonrpc": "2.0", "id": req_id, "result": {"sessionId": sid}})
        return

    if method == "session/prompt":
        sid = params.get("sessionId") or "default"
        hist = _SESSIONS.setdefault(sid, [])
        user_text = _extract_text(params.get("prompt"))
        if user_text:
            hist.append({"role": "user", "content": user_text})
            try:
                reply, _, _, _, _, _, _ = openbot_bridge.call_planner_agent_loop(
                    list(hist),
                    temperature=0.35,
                    max_tokens=1200,
                    max_rounds=5,
                )
            except Exception as exc:
                reply = f"Everything Studio hatası: {exc}"
            hist.append({"role": "assistant", "content": reply})
        else:
            reply = ""

        _send({
            "jsonrpc": "2.0",
            "method": "session/update",
            "params": {
                "sessionId": sid,
                "update": {
                    "sessionUpdate": "agent_message_chunk",
                    "content": {"type": "text", "text": reply},
                },
            },
        })
        _send({"jsonrpc": "2.0", "id": req_id, "result": {"stopReason": "end_turn"}})
        return

    if method == "session/cancel":
        if req_id is not None:
            _send({"jsonrpc": "2.0", "id": req_id, "result": {"cancelled": True}})
        return

    if req_id is not None:
        _send({
            "jsonrpc": "2.0",
            "id": req_id,
            "error": {"code": -32601, "message": f"Method not found: {method}"},
        })


def main():
    for raw in sys.stdin:
        line = (raw or "").strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except Exception:
            continue
        _handle_request(req)


if __name__ == "__main__":
    main()
