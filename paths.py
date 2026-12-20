"""Merkezi yol ayarları.

Tüm veri klasörleri EVERYTHING_STUDIO_HOME ortam değişkeninden türetilir.
Ayarlanmamışsa varsayılan: uygulamanın kendi klasörü (ör. D:\\EverythingStudio).
"""
import os

DASHBOARD_DIR = os.path.dirname(os.path.abspath(__file__))
BASE_DIR = os.environ.get("EVERYTHING_STUDIO_HOME") or DASHBOARD_DIR
HOME = os.path.expanduser("~")
PROJECTS_DIR = os.path.join(BASE_DIR, "Projects")

for _d in (PROJECTS_DIR, os.path.join(BASE_DIR, "Exports")):
    try:
        os.makedirs(_d, exist_ok=True)
    except Exception:
        pass
