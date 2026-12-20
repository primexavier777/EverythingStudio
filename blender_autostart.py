import bpy
import addon_utils

try:
    addon_utils.enable("blender_mcp", default_set=True)
except Exception as e:
    print("addon_enable error:", e)

def _start_mcp():
    try:
        res = bpy.ops.blendermcp.start_server()
        print("blendermcp.start_server ->", res)
    except Exception as e:
        print("start_server error:", e)
    return None

bpy.app.timers.register(_start_mcp, first_interval=1.5)
