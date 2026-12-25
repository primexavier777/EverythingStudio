"""MetaNova Workflow Templates (Phase 8) & Hot-Reload Plugin SDK (Phase 9).

- Ready-to-launch studio workflow templates (3D Asset Pipeline, Code Review & QA, Research & Report, Game Design Sprint)
- Standard plugins/<plugin_id>/manifest.json loader with hot-reload & toggle state
"""
import importlib.util
import json
import os
import threading

from paths import BASE_DIR

PLUGINS_DIR = os.path.join(BASE_DIR, "plugins")
PLUGINS_STATE_PATH = os.path.join(BASE_DIR, "Projects", "studio_plugins_state.json")
_PLUG_LOCK = threading.RLock()

WORKFLOW_TEMPLATES = [
    {
        "id": "tpl_3d_pipeline",
        "name": "3D Oyun Varlığı Hattı",
        "mode": "sequential",
        "requirePhaseApproval": True,
        "summary": "4/4 ortografik konsept -> Modly 3D üretim -> Blender temizlik & FBX/GLB dışa aktarım.",
        "phases": [
            {"name": "1. Konsept & Referans", "tasks": [
                {"title": "Referans ve renk paleti derle", "agent": "Araştırma Ajanı", "detail": "Hedef sanat stili için referans özetini çıkar."},
                {"title": "4/4 ortografik konsept görseli üret", "agent": "Konsept & 3D Sanatçısı", "detail": "Front/back/left/right temiz konsept görseli oluştur."},
            ]},
            {"name": "2. 3D Üretim & Temizlik", "tasks": [
                {"title": "3D mesh oluştur (Modly 3D)", "agent": "Konsept & 3D Sanatçısı", "detail": "Onaylı konseptten GLB mesh üret."},
                {"title": "Topoloji, UV ve ölçek kontrolü", "agent": "Blender Asistanı", "detail": "Oyun motoruna hazır pivot, UV ve LOD kontrolü yap."},
            ]},
        ],
    },
    {
        "id": "tpl_code_qa",
        "name": "Kod İnceleme & Otomatik QA",
        "mode": "concurrent",
        "requirePhaseApproval": False,
        "summary": "Paralel statik analiz, güvenlik taraması ve performans denetimi.",
        "phases": [
            {"name": "1. Paralel Denetim", "tasks": [
                {"title": "Kod kalitesi & hata taraması", "agent": "QA & Kod Denetçisi", "detail": "Syntax, edge-case ve bellek sızıntısı kontrolü yap."},
                {"title": "Mimari & modülerlik kontrolü", "agent": "Oyun Mimarı", "detail": "Katman ayrımı ve bakım kolaylığı raporu çıkar."},
            ]},
        ],
    },
    {
        "id": "tpl_research_report",
        "name": "Derin Araştırma & Karar Raporu",
        "mode": "manager",
        "requirePhaseApproval": False,
        "summary": "Konuyu araştır, alternatifleri karşılaştır ve uygulanabilir eylem planı üret.",
        "phases": [
            {"name": "1. Tarama & Karşılaştırma", "tasks": [
                {"title": "Kaynak ve teknoloji taraması", "agent": "Araştırma Ajanı", "detail": "En güncel açık kaynak araçları ve kıyaslama metriklerini topla."},
                {"title": "Uygulama yol haritası oluştur", "agent": "Oyun Mimarı", "detail": "Aşamalı uygulama planı ve risk tablosunu yaz."},
            ]},
        ],
    },
    {
        "id": "tpl_game_sprint",
        "name": "Oyun Mekaniği Prototip Sprinti",
        "mode": "group_chat",
        "requirePhaseApproval": True,
        "summary": "GDD tasarımı, motor kodu, UI/SFX ve QA testi tek akışta.",
        "phases": [
            {"name": "1. Tasarım & Çekirdek", "tasks": [
                {"title": "Mekanik tasarım belgesi (GDD)", "agent": "Oyun Mimarı", "detail": "Oynanış döngüsü ve veri yapılarını tanımla."},
                {"title": "Çekirdek mekanik kodu", "agent": "Güçlü kodlama modeli", "detail": "Temiz, test edilebilir mekanik modülünü yaz."},
            ]},
            {"name": "2. Arayüz & Doğrulama", "tasks": [
                {"title": "HUD & ses geri bildirimleri", "agent": "Ses & UI Uzmanı", "detail": "Arayüz bileşenleri ve ses efekt listesini hazırla."},
                {"title": "Uçtan uca QA doğrulaması", "agent": "QA & Kod Denetçisi", "detail": "Hata ve performans kontrol listesini doğrula."},
            ]},
        ],
    },
]


def list_workflow_templates():
    return {"ok": True, "templates": WORKFLOW_TEMPLATES}


def _load_plugin_state():
    if os.path.isfile(PLUGINS_STATE_PATH):
        try:
            with open(PLUGINS_STATE_PATH, "r", encoding="utf-8-sig") as f:
                d = json.load(f)
                if isinstance(d, dict):
                    return d
        except Exception:
            pass
    return {"disabled": []}


def _save_plugin_state(state):
    os.makedirs(os.path.dirname(PLUGINS_STATE_PATH), exist_ok=True)
    tmp = PLUGINS_STATE_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(state, f, ensure_ascii=False, indent=2)
    os.replace(tmp, PLUGINS_STATE_PATH)


def ensure_sample_plugin():
    """Create a lightweight starter plugin template in plugins/hello_metanova/ if plugins dir is empty."""
    os.makedirs(PLUGINS_DIR, exist_ok=True)
    sample_dir = os.path.join(PLUGINS_DIR, "hello_metanova")
    manifest_p = os.path.join(sample_dir, "manifest.json")
    entry_p = os.path.join(sample_dir, "plugin.py")
    if not os.path.isfile(manifest_p):
        os.makedirs(sample_dir, exist_ok=True)
        with open(manifest_p, "w", encoding="utf-8") as f:
            json.dump({
                "id": "hello_metanova",
                "name": "MetaNova Örnek Eklenti (SDK)",
                "version": "1.0.0",
                "description": "Özel araç/otomasyon geliştirmek için resmi MetaNova Python eklenti şablonu.",
                "entry": "plugin.py",
                "languages": ["python"],
                "tools": [{"name": "ping", "description": "Eklenti sağlık ve sürüm testi döndürür."}],
            }, f, ensure_ascii=False, indent=2)
    if not os.path.isfile(entry_p):
        with open(entry_p, "w", encoding="utf-8") as f:
            f.write(
                'def run(tool_name="ping", args=None):\n'
                '    return {"ok": True, "plugin": "hello_metanova", "tool": tool_name, "echo": args or {}}\n'
            )


def list_plugins():
    with _PLUG_LOCK:
        ensure_sample_plugin()
        st = _load_plugin_state()
        disabled = set(st.get("disabled") or [])
        items = []
        for fn in sorted(os.listdir(PLUGINS_DIR)):
            pdir = os.path.join(PLUGINS_DIR, fn)
            mp = os.path.join(pdir, "manifest.json")
            if not os.path.isdir(pdir) or not os.path.isfile(mp):
                continue
            try:
                with open(mp, "r", encoding="utf-8-sig") as f:
                    mf = json.load(f)
                pid = str(mf.get("id") or fn)
                items.append({
                    "id": pid,
                    "name": mf.get("name") or pid,
                    "version": mf.get("version") or "1.0.0",
                    "description": mf.get("description") or "",
                    "entry": mf.get("entry") or "plugin.py",
                    "tools": mf.get("tools") or [],
                    "enabled": pid not in disabled,
                    "path": pdir,
                })
            except Exception as exc:
                items.append({"id": fn, "name": fn, "enabled": False, "error": str(exc), "path": pdir})
        return {"ok": True, "pluginsDir": PLUGINS_DIR, "plugins": items}


def toggle_plugin(plugin_id):
    pid = str(plugin_id or "").strip()
    if not pid:
        return {"ok": False, "error": "Eklenti kimliği gerekli."}
    with _PLUG_LOCK:
        st = _load_plugin_state()
        dis = set(st.get("disabled") or [])
        if pid in dis:
            dis.remove(pid)
        else:
            dis.add(pid)
        st["disabled"] = sorted(dis)
        _save_plugin_state(st)
        return list_plugins()


def run_plugin_tool(plugin_id, tool_name="ping", args=None):
    with _PLUG_LOCK:
        pl = next((p for p in list_plugins().get("plugins", []) if p["id"] == plugin_id), None)
        if not pl:
            return {"ok": False, "error": f"Eklenti bulunamadı: {plugin_id}"}
        if not pl.get("enabled"):
            return {"ok": False, "error": f"Eklenti devre dışı: {plugin_id}"}
        entry_path = os.path.join(pl["path"], pl.get("entry") or "plugin.py")
        if not os.path.isfile(entry_path):
            return {"ok": False, "error": f"Giriş dosyası yok: {entry_path}"}
        try:
            spec = importlib.util.spec_from_file_location(f"metanova_plugin_{plugin_id}", entry_path)
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            if not hasattr(mod, "run"):
                return {"ok": False, "error": "Eklenti içinde run(tool_name, args) fonksiyonu tanımlı değil."}
            res = mod.run(tool_name, args or {})
            return res if isinstance(res, dict) else {"ok": True, "result": res}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}
