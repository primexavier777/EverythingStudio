"""MetaNova Protocol Bridge (Phase 3):
- Standard A2A Agent Card (`/.well-known/agent.json`)
- A2A Task Delegation (`POST /api/a2a/task`)
- MCP Tool Exposure (`GET /api/mcp/tools`, `POST /api/mcp/call`)
- Unified API & Protocol Discovery Manifest (`GET /api/studio/api-docs`)
"""
import datetime
import json
import os
import uuid

from paths import BASE_DIR


def _read_version():
    vp = os.path.join(BASE_DIR, "VERSION")
    try:
        with open(vp, "r", encoding="utf-8") as f:
            return f.read().strip() or "1.0.34"
    except Exception:
        return "1.0.34"


def build_a2a_agent_card(host_url="http://127.0.0.1:4173"):
    import studio_bridge

    agents = studio_bridge.read_studio_agents()
    skills = []
    for a in agents:
        if a.get("enabled") is False:
            continue
        skills.append({
            "id": a.get("id") or a.get("name", "agent").lower().replace(" ", "_"),
            "name": a.get("name", "MetaNova Agent"),
            "description": (a.get("title") or a.get("description") or "")[:240],
            "tags": ["metanova", "studio"],
        })
    return {
        "protocolVersion": "0.2.1",
        "name": "MetaNova Studio Suite",
        "description": "Çoklu-ajan oyun & yazılım üretim stüdyosu — Orkestrasyon, Yerel RAG, MCP ve P2P destekli.",
        "url": host_url,
        "version": _read_version(),
        "capabilities": {
            "streaming": True,
            "pushNotifications": False,
            "stateTransitionHistory": True,
            "mcpBridge": True,
            "orchestrationModes": ["sequential", "concurrent", "manager", "group_chat"],
        },
        "defaultInputModes": ["text/plain", "application/json"],
        "defaultOutputModes": ["text/plain", "application/json"],
        "endpoints": {
            "a2aTask": f"{host_url}/api/a2a/task",
            "mcpTools": f"{host_url}/api/mcp/tools",
            "mcpCall": f"{host_url}/api/mcp/call",
            "orchestration": f"{host_url}/api/studio/orchestration",
            "ragSearch": f"{host_url}/api/studio/memory/rag",
        },
        "skills": skills,
    }


def handle_a2a_task(payload):
    """Standard A2A task delegation -> enqueues into durable MetaNova queue."""
    import studio_runtime

    if not isinstance(payload, dict):
        return {"ok": False, "error": "Geçersiz A2A isteği."}
    task_id = str(payload.get("id") or f"a2a-{uuid.uuid4().hex[:8]}")
    target_agent = str(payload.get("agent") or payload.get("skillId") or "MetaNova").strip()
    message = payload.get("message") or payload.get("prompt") or ""
    if isinstance(message, dict):
        parts = message.get("parts") or []
        message = "\n".join(str(p.get("text") or "") for p in parts if isinstance(p, dict)).strip()
    prompt = str(message or "").strip()
    if not prompt:
        return {"ok": False, "error": "A2A görev mesajı boş olamaz."}
    title = str(payload.get("title") or f"A2A: {prompt[:48]}")
    enq = studio_runtime.enqueue_task(
        title=title,
        prompt=prompt,
        agent_name=target_agent,
        source="a2a",
        priority=int(payload.get("priority") or 4),
    )
    if not enq.get("ok"):
        return enq
    t = enq.get("task") or {}
    return {
        "ok": True,
        "id": task_id,
        "queueTaskId": t.get("id"),
        "status": {"state": "submitted", "timestamp": datetime.datetime.now().isoformat(timespec="seconds")},
        "agent": target_agent,
    }


def list_exposed_mcp_tools():
    return {
        "ok": True,
        "protocol": "mcp-http-bridge/1.0",
        "tools": [
            {
                "name": "metanova_search_memory",
                "description": "MetaNova 3 katmanlı yerel belleğinde ve proje dokümanlarında semantik RAG araması yapar.",
                "inputSchema": {"type": "object", "properties": {"query": {"type": "string"}, "scope": {"type": "string"}}, "required": ["query"]},
            },
            {
                "name": "metanova_save_memory",
                "description": "MetaNova kalıcı belleğine (user/project/agent kapsamında) bilgi kaydeder.",
                "inputSchema": {"type": "object", "properties": {"key": {"type": "string"}, "value": {"type": "string"}, "scope": {"type": "string"}}, "required": ["key", "value"]},
            },
            {
                "name": "metanova_enqueue_task",
                "description": "MetaNova dayanıklı görev kuyruğuna bir ajan görevi ekler.",
                "inputSchema": {"type": "object", "properties": {"title": {"type": "string"}, "prompt": {"type": "string"}, "agentName": {"type": "string"}}, "required": ["prompt"]},
            },
            {
                "name": "metanova_orchestration_status",
                "description": "Aktif orkestrasyon ve checkpoint durumlarını döndürür.",
                "inputSchema": {"type": "object", "properties": {}},
            },
        ],
    }


def call_exposed_mcp_tool(name, arguments=None):
    import studio_collab
    import studio_memory_rag
    import studio_runtime

    args = arguments if isinstance(arguments, dict) else {}
    n = str(name or "").strip()
    if n == "metanova_search_memory":
        return studio_memory_rag.search_memory_rag(
            query=args.get("query", ""),
            scope=args.get("scope", "all"),
            project=args.get("project", ""),
            agent_id=args.get("agentId", ""),
        )
    if n == "metanova_save_memory":
        return studio_collab.save_user_memory(
            key=args.get("key", ""),
            value=args.get("value", ""),
            category=args.get("category", "fact"),
            scope=args.get("scope", "user"),
            scope_id=args.get("scopeId", ""),
            source="ai",
        )
    if n == "metanova_enqueue_task":
        return studio_runtime.enqueue_task(
            title=args.get("title", ""),
            prompt=args.get("prompt", ""),
            agent_name=args.get("agentName", "MetaNova"),
            source="mcp",
        )
    if n == "metanova_orchestration_status":
        return studio_runtime.list_orchestration_runs(limit=10)
    return {"ok": False, "error": f"Bilinmeyen MCP aracı: {n}"}


def build_api_docs(host_url="http://127.0.0.1:4173"):
    import studio_governance

    mcp = studio_governance.list_mcp_servers()
    return {
        "ok": True,
        "version": _read_version(),
        "baseUrl": host_url,
        "a2aAgentCard": f"{host_url}/.well-known/agent.json",
        "mcpServerCount": len(mcp.get("servers", [])),
        "endpoints": [
            {"method": "GET", "path": "/.well-known/agent.json", "desc": "A2A Agent Card keşif profili"},
            {"method": "POST", "path": "/api/a2a/task", "desc": "Harici A2A görev delegasyonu"},
            {"method": "GET", "path": "/api/mcp/tools", "desc": "MetaNova MCP araç listesi"},
            {"method": "POST", "path": "/api/mcp/call", "desc": "MetaNova MCP araç çağrısı"},
            {"method": "GET", "path": "/api/studio/orchestration", "desc": "Orkestrasyon & checkpoint durumları"},
            {"method": "POST", "path": "/api/studio/orchestration/start", "desc": "Sıralı/Paralel/Yönetici/Grup Sohbet başlat"},
            {"method": "GET", "path": "/api/studio/memory/rag", "desc": "Yerel hibrit semantik RAG araması"},
        ],
    }
