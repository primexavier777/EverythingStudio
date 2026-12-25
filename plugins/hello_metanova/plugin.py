def run(tool_name="ping", args=None):
    return {"ok": True, "plugin": "hello_metanova", "tool": tool_name, "echo": args or {}}
