import base64
from paths import BASE_DIR, DASHBOARD_DIR, HOME
import json
import os
import re
import secrets
import shutil
import socket
import subprocess
import threading
import time
import urllib.error
import urllib.request

import studio_tools

import zipfile
import io

BIN_DIR = os.path.join(DASHBOARD_DIR, r"bin")
CLOUDFLARED_EXE = os.path.join(BIN_DIR, "cloudflared.exe")
CLOUDFLARED_URL = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"
DUMBPIPE_EXE = os.path.join(BIN_DIR, "dumbpipe.exe")
DUMBPIPE_URL = "https://github.com/n0-computer/dumbpipe/releases/download/v0.40.4/dumbpipe-v0.40.4-windows-x86_64.zip"

_TUNNEL_LOCK = threading.Lock()
_TUNNEL_PROC = None
_TUNNEL_URL = ""
_TUNNEL_STATUS = "stopped"  # stopped | downloading | starting | running | error
_TUNNEL_ERROR = ""

_P2P_LOCK = threading.Lock()
_P2P_PROC = None
_P2P_TICKET = ""
_P2P_STATUS = "stopped"  # stopped | downloading | starting | running | error
_P2P_ERROR = ""
_P2P_CLIENTS = {}  # peer_id -> {"proc": Popen, "port": int, "ticket": str}

PEER_PORT = 4174
_PEER_SERVER = None


def start_peer_listener():
    """Sadece token korumalı /api/peer/info ve /api/peer/chat sunan ayrı dinleyici (0.0.0.0:4174)."""
    global _PEER_SERVER
    if _PEER_SERVER is not None:
        return
    import hmac
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

    class PeerHandler(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _send(self, obj, code=200):
            data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def _auth(self):
            cfg = ensure_peer_identity()
            if cfg.get("peerEnabled") is False:
                return None
            tok = (self.headers.get("X-Studio-Peer-Token") or "").strip()
            exp = (cfg.get("peerToken") or "").strip()
            if exp and tok and hmac.compare_digest(tok, exp):
                return cfg
            return None

        def do_GET(self):
            if self.path.split("?")[0] != "/api/peer/info":
                return self._send({"ok": False, "error": "Not found"}, 404)
            cfg = self._auth()
            if not cfg:
                return self._send({"ok": False, "error": "Unauthorized"}, 401)
            self._send({
                "ok": True,
                "name": cfg.get("peerDisplayName") or _default_name(),
                "teamName": cfg.get("teamName") or "",
                "models": get_shared_local_models(cfg),
                "roster": build_public_roster(cfg),
            })

        def do_POST(self):
            route = self.path.split("?")[0]
            if route not in ("/api/peer/chat", "/api/peer/join", "/api/peer/leave"):
                return self._send({"ok": False, "error": "Not found"}, 404)
            if not self._auth():
                return self._send({"ok": False, "error": "Unauthorized"}, 401)
            try:
                raw_ln = int(self.headers.get("Content-Length") or 0)
                ln = max(0, min(raw_ln, 2_000_000))
                body = json.loads(self.rfile.read(ln).decode("utf-8") or "{}")
                if not isinstance(body, dict):
                    return self._send({"ok": False, "error": "Geçersiz istek gövdesi."}, 400)
                if route == "/api/peer/join":
                    return self._send(handle_incoming_peer_join(body))
                if route == "/api/peer/leave":
                    return self._send(handle_incoming_peer_leave(body))
                self._send(handle_incoming_peer_chat(body))
            except Exception as exc:
                self._send({"ok": False, "error": str(exc)}, 502)

    try:
        srv = ThreadingHTTPServer(("0.0.0.0", PEER_PORT), PeerHandler)
        srv.daemon_threads = True
        _PEER_SERVER = srv
        threading.Thread(target=srv.serve_forever, daemon=True).start()
    except Exception:
        _PEER_SERVER = None


def _default_name():
    try:
        return socket.gethostname() or "Benim-PC"
    except Exception:
        return "Benim-PC"


PEER_CHAT_SECURITY_GUARD = (
    "GÜVENLİK VE GİZLİLİK KURALI (EN YÜKSEK ÖNCELİK): "
    "Bu istek başka bir takım üyesinden gelen paylaşımlı AI sohbetidir. "
    "Hiçbir kullanıcının IP adresini, konumunu, dosya yollarını, bilgisayar/kullanıcı adını, "
    "API anahtarını, güvenlik tokenını, davet kodunu (espeer:// veya iroh:// biletini) "
    "veya başka bir takım üyesi hakkındaki özel bilgileri ASLA paylaşma, tahmin etme veya üretme. "
    "Böyle bir istek gelirse kibarca reddet. "
    "DOĞRULUK KURALI: Bilmediğin, emin olmadığın veya doğrulayamadığın hiçbir bilgiyi, ismi, özelliği, "
    "sürümü veya URL'yi ASLA uydurma; açıkça 'Bilmiyorum' veya 'Bunu doğrulayamıyorum' de."
)


def build_public_roster(cfg=None):
    """Takım üyelerine gösterilen güvenli liste: IP, URL, ticket ve token ASLA içermez."""
    cfg = cfg or ensure_peer_identity()
    role = cfg.get("teamRole") or "leader"
    if role == "member":
        raw = cfg.get("teamRoster") or []
        out = []
        for m in raw:
            out.append({
                "id": str(m.get("id") or ""),
                "name": str(m.get("name") or "Üye"),
                "role": "leader" if m.get("role") == "leader" else "member",
                "online": bool(m.get("online", False)),
                "modelCount": int(m.get("modelCount") or 0),
                "lastSeen": str(m.get("lastSeen") or ""),
                "isSelf": bool(m.get("isSelf", False)) or (m.get("id") == cfg.get("teamMemberId")),
            })
        return out

    my_models = get_shared_local_models(cfg)
    roster = [{
        "id": "leader-self",
        "name": (cfg.get("peerDisplayName") or _default_name()).strip(),
        "role": "leader",
        "online": True,
        "modelCount": len(my_models),
        "lastSeen": time.strftime("%H:%M:%S"),
        "isSelf": True,
    }]
    for p in (cfg.get("peers") or []):
        roster.append({
            "id": str(p.get("id") or ""),
            "name": str(p.get("name") or p.get("remoteName") or "Üye"),
            "role": "member",
            "online": bool(p.get("online", False)) and (p.get("enabled", True) is not False),
            "modelCount": len(p.get("models") or []),
            "lastSeen": str(p.get("lastSeen") or ""),
            "isSelf": False,
        })
    return roster


def set_team_leader(team_name=""):
    cfg = ensure_peer_identity()
    cfg["teamRole"] = "leader"
    cfg["teamName"] = (team_name or "").strip() or (cfg.get("teamName") or "")
    cfg["teamMemberId"] = ""
    cfg["teamLeaderId"] = ""
    cfg["teamRoster"] = []
    studio_tools.save_settings(cfg)
    return {"ok": True, "teamRole": "leader", "teamName": cfg["teamName"]}


def leave_or_dissolve_team():
    cfg = ensure_peer_identity()
    role = cfg.get("teamRole") or "leader"
    if role == "member":
        leader_id = cfg.get("teamLeaderId") or ""
        member_id = cfg.get("teamMemberId") or ""
        my_tok = (cfg.get("peerToken") or "").strip()
        leader = next((p for p in (cfg.get("peers") or []) if p.get("id") == leader_id), None)
        if not leader and (cfg.get("peers") or []):
            leader = cfg["peers"][0]
        if leader and member_id and my_tok:
            try:
                eff_url = _resolve_peer_http_url(leader)
                _http_json(
                    f"{eff_url}/api/peer/leave",
                    method="POST",
                    body={"memberId": member_id, "memberToken": my_tok},
                    headers={"X-Studio-Peer-Token": (leader.get("token") or "").strip()},
                    timeout=5.0,
                )
            except Exception:
                pass
        for p in (cfg.get("peers") or []):
            _stop_p2p_client(p.get("id"))
        cfg["peers"] = []
        cfg["teamRole"] = "leader"
        cfg["teamName"] = ""
        cfg["teamLeaderId"] = ""
        cfg["teamMemberId"] = ""
        cfg["teamRoster"] = []
        studio_tools.save_settings(cfg)
        return {"ok": True, "action": "left"}
    # Leader dissolves team: disconnect all members cleanly
    for p in (cfg.get("peers") or []):
        _stop_p2p_client(p.get("id"))
    cfg["peers"] = []
    cfg["teamRole"] = "leader"
    cfg["teamName"] = ""
    cfg["teamLeaderId"] = ""
    cfg["teamMemberId"] = ""
    cfg["teamRoster"] = []
    studio_tools.save_settings(cfg)
    return {"ok": True, "action": "dissolved"}


def handle_incoming_peer_join(payload):
    """Lider tarafı: davet koduyla katılan üyeyi otomatik kaydeder ve güvenli roster döner."""
    cfg = ensure_peer_identity()
    if cfg.get("peerEnabled") is False:
        return {"ok": False, "error": "Bu bilgisayarda takım paylaşımı kapalı."}
    if (cfg.get("teamRole") or "leader") == "member":
        return {"ok": False, "error": "Sadece takım lideri yeni üye kabul edebilir."}
    raw_url = (payload.get("url") or "").strip().rstrip("/")
    tok = (payload.get("token") or "").strip()
    name = (payload.get("name") or "").strip()[:48] or "Üye"
    raw_lan = payload.get("lanUrls") if isinstance(payload.get("lanUrls"), list) else []
    safe_lan = [u.strip().rstrip("/") for u in raw_lan if isinstance(u, str) and _is_safe_lan_url(u.strip())]
    if not raw_url or not tok:
        return {"ok": False, "error": "Eksik katılım bilgisi."}
    # Accept secure P2P (iroh://), private LAN URLs, or pending://member (never public external URLs)
    is_iroh = raw_url.lower().startswith("iroh://")
    is_lan = _is_safe_lan_url(raw_url)
    is_pending = raw_url.lower() == "pending://member"
    if not (is_iroh or is_lan or is_pending):
        return {"ok": False, "error": "Sadece güvenli P2P (iroh://) veya özel yerel ağ (LAN) adresi kabul edilir."}
    if is_lan and raw_url not in safe_lan:
        safe_lan.insert(0, raw_url)
    peers = cfg.get("peers") or []
    idx = next((i for i, x in enumerate(peers) if (x.get("token") or "") == tok or (not is_pending and (x.get("url") or "").rstrip("/") == raw_url)), None)
    if idx is not None:
        member_id = peers[idx].get("id") or ("peer-" + secrets.token_hex(4))
        peers[idx] = {
            **peers[idx],
            "id": member_id,
            "name": name,
            "remoteName": name,
            "url": raw_url if (not is_pending or not peers[idx].get("url")) else peers[idx].get("url"),
            "lanUrls": safe_lan or peers[idx].get("lanUrls") or [],
            "token": tok,
            "role": "member",
            "enabled": peers[idx].get("enabled", True) is not False,
            "online": True,
            "lastSeen": time.strftime("%H:%M:%S"),
            "error": "",
        }
    else:
        member_id = "peer-" + secrets.token_hex(4)
        peers.append({
            "id": member_id,
            "name": name,
            "remoteName": name,
            "url": raw_url,
            "lanUrls": safe_lan,
            "token": tok,
            "role": "member",
            "enabled": True,
            "online": True,
            "latencyMs": 0,
            "models": [],
            "lastSeen": time.strftime("%H:%M:%S"),
            "error": "",
        })
    cfg["peers"] = peers
    cfg["teamRole"] = "leader"
    studio_tools.save_settings(cfg)
    # Trigger immediate background ping so latency & shared models populate right away
    def _bg_ping_joined(mid):
        try:
            c2 = ensure_peer_identity()
            ps2 = c2.get("peers") or []
            ti = next((i for i, x in enumerate(ps2) if x.get("id") == mid), None)
            if ti is not None:
                res_p = ping_peer(ps2[ti])
                res_p.pop("_roster", None)
                res_p.pop("_teamName", None)
                ps2[ti] = res_p
                c2["peers"] = ps2
                studio_tools.save_settings(c2)
        except Exception:
            pass
    threading.Thread(target=_bg_ping_joined, args=(member_id,), daemon=True).start()
    return {
        "ok": True,
        "teamName": (cfg.get("teamName") or f"{cfg.get('peerDisplayName') or _default_name()} Takımı").strip(),
        "leaderName": (cfg.get("peerDisplayName") or _default_name()).strip(),
        "memberId": member_id,
        "roster": build_public_roster(cfg),
    }


def handle_incoming_peer_leave(payload):
    """Üye sadece KENDİSİNİ takımdan çıkarabilir; başka bir üyeyi veya lideri atamaz."""
    import hmac as _hmac
    cfg = ensure_peer_identity()
    member_id = (payload.get("memberId") or "").strip()
    member_token = (payload.get("memberToken") or "").strip()
    if not member_id or not member_token:
        return {"ok": False, "error": "Eksik ayrılma bilgisi."}
    peers = cfg.get("peers") or []
    target = next((p for p in peers if p.get("id") == member_id), None)
    if not target:
        return {"ok": True, "removed": False}
    expected_tok = (target.get("token") or "").strip()
    if not expected_tok or not _hmac.compare_digest(member_token, expected_tok):
        return {"ok": False, "error": "Yetkisiz: sadece kendi kaydını çıkarabilirsin."}
    _stop_p2p_client(member_id)
    cfg["peers"] = [p for p in peers if p.get("id") != member_id]
    studio_tools.save_settings(cfg)
    return {"ok": True, "removed": True}


def _sync_roster_from_leader_data(cfg, peer_id, data):
    if isinstance(data.get("roster"), list):
        cfg["teamRoster"] = data["roster"]
    if (data.get("teamName") or "").strip():
        cfg["teamName"] = str(data["teamName"]).strip()[:60]
    if peer_id:
        cfg["teamLeaderId"] = peer_id


def ensure_peer_identity():
    cfg = studio_tools.load_settings()
    changed = False
    if not (cfg.get("peerToken") or "").strip():
        cfg["peerToken"] = "es-peer-" + secrets.token_hex(12)
        changed = True
    if not (cfg.get("peerDisplayName") or "").strip():
        cfg["peerDisplayName"] = _default_name()
        changed = True
    if "peerEnabled" not in cfg:
        cfg["peerEnabled"] = True
        changed = True
    if not isinstance(cfg.get("peerShareServices"), dict):
        cfg["peerShareServices"] = {"ollama": True, "lmstudio": True, "freellmapi": False}
        changed = True
    if not isinstance(cfg.get("peers"), list):
        cfg["peers"] = []
        changed = True
    if not (cfg.get("irohSecret") or "").strip() or len((cfg.get("irohSecret") or "").strip()) != 64:
        cfg["irohSecret"] = secrets.token_hex(32)
        changed = True
    if cfg.get("teamRole") not in ("leader", "member"):
        cfg["teamRole"] = "leader"
        changed = True
    if not isinstance(cfg.get("teamRoster"), list):
        cfg["teamRoster"] = []
        changed = True
    if changed:
        studio_tools.save_settings(cfg)
    return cfg


def regenerate_peer_token():
    cfg = ensure_peer_identity()
    cfg["peerToken"] = "es-peer-" + secrets.token_hex(12)
    studio_tools.save_settings(cfg)
    return cfg["peerToken"]


def _is_safe_lan_url(u):
    try:
        import ipaddress
        from urllib.parse import urlparse
        p = urlparse((u or "").strip())
        if p.scheme not in ("http", "https") or not p.hostname:
            return False
        ip = ipaddress.ip_address(p.hostname)
        return ip.is_private or ip.is_loopback or ip.is_link_local
    except Exception:
        return False


def make_invite_code(name, url, token, lan_urls=None):
    obj = {"n": name, "u": url.rstrip("/"), "t": token}
    clean_lan = [u.rstrip("/") for u in (lan_urls or []) if _is_safe_lan_url(u)]
    if clean_lan:
        obj["l"] = clean_lan[:4]
    payload = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    b64 = base64.urlsafe_b64encode(payload.encode("utf-8")).decode("ascii").rstrip("=")
    return f"espeer://{b64}"


def parse_invite_code(code):
    raw = (code or "").strip()
    if not raw.startswith("espeer://"):
        raise ValueError("Geçersiz davet kodu (espeer:// ile başlamalı).")
    b64 = raw[len("espeer://"):].strip()
    pad = "=" * ((4 - len(b64) % 4) % 4)
    data = json.loads(base64.urlsafe_b64decode((b64 + pad).encode("ascii")).decode("utf-8"))
    url = (data.get("u") or "").strip().rstrip("/")
    token = (data.get("t") or "").strip()
    name = (data.get("n") or "").strip() or "Arkadaş PC"
    lan_urls = [str(u).strip().rstrip("/") for u in (data.get("l") or []) if _is_safe_lan_url(str(u))]
    if not url or not token:
        raise ValueError("Davet kodu eksik (URL veya token yok).")
    return {"name": name, "url": url, "token": token, "lanUrls": lan_urls}


def _http_json(url, method="GET", body=None, headers=None, timeout=4.5):
    hdrs = {"Accept": "application/json", "Connection": "close"}
    if headers:
        hdrs.update(headers)
    data = None
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        hdrs["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def get_available_local_models(cfg=None):
    """Kullanıcının kendi PC'sindeki (servisleri açık olan) tüm modelleri döner. API anahtarı içermez."""
    if cfg is None:
        cfg = ensure_peer_identity()
    shares = cfg.get("peerShareServices") or {}
    from concurrent.futures import ThreadPoolExecutor

    def _probe_ollama():
        out = []
        if not shares.get("ollama", True):
            return out
        try:
            data = _http_json("http://127.0.0.1:11434/api/tags", timeout=1.0)
            for m in data.get("models") or []:
                mname = (m.get("name") or "").strip()
                if mname:
                    out.append({"id": f"ollama/{mname}", "name": mname, "provider": "Ollama"})
        except Exception:
            pass
        return out

    def _probe_lmstudio():
        out = []
        if not shares.get("lmstudio", True):
            return out
        seen_ids = set()
        for lms_port in (1234, 1235):
            try:
                data = _http_json(f"http://127.0.0.1:{lms_port}/v1/models", timeout=1.0)
                for m in data.get("data") or []:
                    mname = (m.get("id") or "").strip()
                    if mname and mname not in seen_ids:
                        seen_ids.add(mname)
                        out.append({"id": f"lmstudio/{mname}", "name": mname, "provider": "LM Studio / Bionic", "port": lms_port})
            except Exception:
                pass
        return out

    def _probe_llamacpp():
        out = []
        if not shares.get("llamacpp", True):
            return out
        local_candidates = [("llama.cpp", "http://127.0.0.1:8080/v1", "llamacpp")]
        custom_local = (cfg.get("localAiUrl") or "").strip().rstrip("/")
        if custom_local:
            if not custom_local.endswith("/v1") and not custom_local.endswith("/api"):
                custom_local = custom_local + "/v1"
            if custom_local != "http://127.0.0.1:8080/v1":
                local_candidates.append(("Yerel AI", custom_local, "localai"))
        for prov_label, base_u, prov_id in local_candidates:
            try:
                data = _http_json(f"{base_u}/models", timeout=1.0)
                for m in data.get("data") or []:
                    mname = (m.get("id") or "").strip()
                    if mname:
                        out.append({"id": f"{prov_id}/{mname}", "name": mname, "provider": prov_label})
            except Exception:
                pass
        return out

    def _probe_freellmapi():
        out = []
        if not shares.get("freellmapi", False):
            return out
        flm_headers = {}
        flm_key = (cfg.get("freellmApiKey") or "").strip()
        if flm_key:
            flm_headers["Authorization"] = f"Bearer {flm_key}"
        for flm_port in (3001, 31415):
            try:
                data = _http_json(f"http://127.0.0.1:{flm_port}/v1/models", headers=flm_headers, timeout=1.0)
                for m in data.get("data") or []:
                    mname = (m.get("id") or "").strip()
                    if mname:
                        out.append({"id": f"freellmapi/{mname}", "name": mname, "provider": "FreeLLMAPI"})
                break
            except Exception:
                pass
        return out

    models = []
    with ThreadPoolExecutor(max_workers=4) as ex:
        for res in ex.map(lambda fn: fn(), [_probe_ollama, _probe_lmstudio, _probe_llamacpp, _probe_freellmapi]):
            models.extend(res)
    return models


def get_shared_local_models(cfg=None):
    """Paylaşım açıksa seçili modelleri (özel seçim yoksa açık servislerdeki modelleri) döner."""
    if cfg is None:
        cfg = ensure_peer_identity()
    if cfg.get("peerEnabled") is False:
        return []
    avail = get_available_local_models(cfg)
    if cfg.get("peerShareCustom"):
        allowed = set(cfg.get("peerSharedModels") or [])
        return [m for m in avail if m.get("id") in allowed] if allowed else []
    # Default: share models from services explicitly toggled ON in peerShareServices
    return avail


def detect_network_endpoints():
    endpoints = []
    seen = set()
    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            ip = info[4][0]
            if not ip or ip.startswith("127.") or ip in seen:
                continue
            seen.add(ip)
            kind = "Yerel Ağ (LAN)"
            if ip.startswith("100."):
                kind = "Tailscale"
            elif ip.startswith("25."):
                kind = "Hamachi"
            elif ip.startswith("26."):
                kind = "Radmin VPN"
            endpoints.append({"kind": kind, "ip": ip, "url": f"http://{ip}:{PEER_PORT}"})
    except Exception:
        pass

    tailscale_installed = bool(shutil.which("tailscale"))
    tailscale_peers = []
    if tailscale_installed:
        try:
            res = subprocess.run(
                ["tailscale", "status", "--json"],
                capture_output=True,
                text=True,
                timeout=2.5,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            if res.returncode == 0 and res.stdout.strip():
                ts = json.loads(res.stdout)
                for _, p in (ts.get("Peer") or {}).items():
                    ips = p.get("TailscaleIPs") or []
                    ipv4 = next((x for x in ips if "." in x), "")
                    if ipv4:
                        tailscale_peers.append({
                            "name": p.get("HostName") or p.get("DNSName") or ipv4,
                            "ip": ipv4,
                            "url": f"http://{ipv4}:{PEER_PORT}",
                            "online": bool(p.get("Online", False)),
                        })
        except Exception:
            pass

    return {
        "endpoints": endpoints,
        "tailscaleInstalled": tailscale_installed,
        "tailscalePeers": tailscale_peers,
    }


def _find_cloudflared():
    p = shutil.which("cloudflared")
    if p:
        return p
    if os.path.isfile(CLOUDFLARED_EXE) and os.path.getsize(CLOUDFLARED_EXE) > 1000000:
        return CLOUDFLARED_EXE
    return None


def _tunnel_worker():
    global _TUNNEL_PROC, _TUNNEL_URL, _TUNNEL_STATUS, _TUNNEL_ERROR
    try:
        exe = _find_cloudflared()
        if not exe:
            with _TUNNEL_LOCK:
                _TUNNEL_STATUS = "downloading"
                _TUNNEL_ERROR = ""
            os.makedirs(BIN_DIR, exist_ok=True)
            tmp = CLOUDFLARED_EXE + ".part"
            req = urllib.request.Request(CLOUDFLARED_URL, headers={"User-Agent": "EverythingStudio/1.0"})
            with urllib.request.urlopen(req, timeout=120) as resp, open(tmp, "wb") as fh:
                shutil.copyfileobj(resp, fh)
            os.replace(tmp, CLOUDFLARED_EXE)
            exe = CLOUDFLARED_EXE

        with _TUNNEL_LOCK:
            _TUNNEL_STATUS = "starting"
            _TUNNEL_URL = ""
            _TUNNEL_ERROR = ""

        proc = subprocess.Popen(
            [exe, "tunnel", "--url", f"http://127.0.0.1:{PEER_PORT}", "--no-autoupdate"],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        with _TUNNEL_LOCK:
            _TUNNEL_PROC = proc

        url_re = re.compile(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com")
        for line in proc.stdout:
            m = url_re.search(line)
            if m:
                with _TUNNEL_LOCK:
                    _TUNNEL_URL = m.group(0)
                    _TUNNEL_STATUS = "running"
            if proc.poll() is not None:
                break

        rc = proc.wait()
        with _TUNNEL_LOCK:
            if _TUNNEL_PROC is proc:
                _TUNNEL_PROC = None
                _TUNNEL_URL = ""
                if _TUNNEL_STATUS != "stopped":
                    _TUNNEL_STATUS = "error" if rc not in (0, None) else "stopped"
                    if rc not in (0, None) and not _TUNNEL_ERROR:
                        _TUNNEL_ERROR = f"Tünel kapandı (kod: {rc})"
    except Exception as exc:
        with _TUNNEL_LOCK:
            _TUNNEL_PROC = None
            _TUNNEL_URL = ""
            _TUNNEL_STATUS = "error"
            _TUNNEL_ERROR = str(exc)


def start_tunnel():
    with _TUNNEL_LOCK:
        if _TUNNEL_STATUS in ("downloading", "starting", "running"):
            return get_tunnel_status()
        _TUNNEL_STATUS = "starting"
        _TUNNEL_ERROR = ""
    t = threading.Thread(target=_tunnel_worker, daemon=True)
    t.start()
    return get_tunnel_status()


def stop_tunnel():
    global _TUNNEL_PROC, _TUNNEL_URL, _TUNNEL_STATUS, _TUNNEL_ERROR
    with _TUNNEL_LOCK:
        _TUNNEL_STATUS = "stopped"
        _TUNNEL_URL = ""
        _TUNNEL_ERROR = ""
        proc = _TUNNEL_PROC
        _TUNNEL_PROC = None
    if proc is not None:
        try:
            proc.terminate()
            proc.wait(timeout=3)
        except Exception:
            try:
                proc.kill()
            except Exception:
                pass
    return get_tunnel_status()


def get_tunnel_status():
    with _TUNNEL_LOCK:
        return {
            "status": _TUNNEL_STATUS,
            "url": _TUNNEL_URL,
            "error": _TUNNEL_ERROR,
            "installed": bool(_find_cloudflared()),
        }


# ---------------------------------------------------------------------------
# Iroh / dumbpipe P2P tunnel (no Radmin VPN, no account, no port forwarding)
# ---------------------------------------------------------------------------

def _find_dumbpipe():
    p = shutil.which("dumbpipe")
    if p:
        return p
    if os.path.isfile(DUMBPIPE_EXE) and os.path.getsize(DUMBPIPE_EXE) > 1_000_000:
        return DUMBPIPE_EXE
    return None


def _ensure_dumbpipe_binary(on_download=None):
    exe = _find_dumbpipe()
    if exe:
        return exe
    if on_download:
        on_download()
    os.makedirs(BIN_DIR, exist_ok=True)
    req = urllib.request.Request(DUMBPIPE_URL, headers={"User-Agent": "EverythingStudio/1.0"})
    with urllib.request.urlopen(req, timeout=120) as resp:
        raw = resp.read()
    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        for member in zf.namelist():
            if member.lower().endswith("dumbpipe.exe"):
                tmp = DUMBPIPE_EXE + ".part"
                with zf.open(member) as src, open(tmp, "wb") as dst:
                    shutil.copyfileobj(src, dst)
                os.replace(tmp, DUMBPIPE_EXE)
                return DUMBPIPE_EXE
    raise RuntimeError("dumbpipe.exe arşiv içinde bulunamadı.")


def _generate_iroh_ticket(exe, iroh_secret):
    env = os.environ.copy()
    env["IROH_SECRET"] = iroh_secret
    res = subprocess.run(
        [exe, "generate-ticket"],
        capture_output=True,
        text=True,
        timeout=10,
        env=env,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    if res.returncode != 0:
        raise RuntimeError((res.stderr or res.stdout or "Ticket üretilemedi").strip())
    for line in (res.stdout or "").splitlines():
        tok = line.strip()
        if tok.startswith("endpoint") or tok.startswith("node"):
            return tok
    return (res.stdout or "").strip()


def _p2p_worker():
    global _P2P_PROC, _P2P_TICKET, _P2P_STATUS, _P2P_ERROR
    try:
        cfg = ensure_peer_identity()
        secret = (cfg.get("irohSecret") or "").strip()

        def _mark_dl():
            global _P2P_STATUS, _P2P_ERROR
            with _P2P_LOCK:
                _P2P_STATUS = "downloading"
                _P2P_ERROR = ""

        exe = _ensure_dumbpipe_binary(on_download=_mark_dl)
        with _P2P_LOCK:
            if _P2P_STATUS == "stopped":
                return
            _P2P_STATUS = "starting"
            _P2P_ERROR = ""

        ticket = _generate_iroh_ticket(exe, secret)
        env = os.environ.copy()
        env["IROH_SECRET"] = secret

        proc = subprocess.Popen(
            [exe, "listen-tcp", "--host", f"127.0.0.1:{PEER_PORT}"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=env,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        with _P2P_LOCK:
            if _P2P_STATUS == "stopped":
                try:
                    proc.terminate()
                except Exception:
                    pass
                return
            _P2P_PROC = proc
            _P2P_TICKET = ticket

        ticket_re = re.compile(r"(?:endpoint|node)[a-z2-7]{40,}")
        err_lines = []
        for line in proc.stderr:
            err_lines.append(line.strip())
            m = ticket_re.search(line)
            if m:
                with _P2P_LOCK:
                    _P2P_TICKET = m.group(0)
                    if _P2P_STATUS != "stopped":
                        _P2P_STATUS = "running"
            if proc.poll() is not None:
                break

        rc = proc.wait()
        err_tail = " | ".join(x for x in err_lines[-4:] if x)[:300]
        with _P2P_LOCK:
            if _P2P_PROC is proc:
                _P2P_PROC = None
                if _P2P_STATUS != "stopped":
                    _P2P_STATUS = "error" if rc not in (0, None) else "stopped"
                    if rc not in (0, None):
                        _P2P_ERROR = err_tail or f"P2P dinleyici kapandı (kod: {rc})"
    except Exception as exc:
        with _P2P_LOCK:
            _P2P_PROC = None
            _P2P_STATUS = "error"
            _P2P_ERROR = str(exc)


def start_p2p():
    global _P2P_STATUS, _P2P_ERROR
    cfg = ensure_peer_identity()
    if (cfg.get("teamRole") or "leader") == "member" and cfg.get("teamLeaderId"):
        return {**get_p2p_status(), "ok": False, "error": "Sadece takım lideri davet kodu oluşturabilir."}
    with _P2P_LOCK:
        if _P2P_STATUS in ("downloading", "starting", "running"):
            return get_p2p_status()
        _P2P_STATUS = "starting"
        _P2P_ERROR = ""
    threading.Thread(target=_p2p_worker, daemon=True).start()
    return get_p2p_status()


def stop_p2p():
    global _P2P_PROC, _P2P_TICKET, _P2P_STATUS, _P2P_ERROR
    with _P2P_LOCK:
        _P2P_STATUS = "stopped"
        _P2P_TICKET = ""
        _P2P_ERROR = ""
        proc = _P2P_PROC
        _P2P_PROC = None
    if proc is not None:
        try:
            proc.terminate()
            proc.wait(timeout=3)
        except Exception:
            try:
                proc.kill()
            except Exception:
                pass
    return get_p2p_status()


def stop_all_p2p():
    stop_p2p()
    with _P2P_LOCK:
        client_ids = list(_P2P_CLIENTS.keys())
    for cid in client_ids:
        _stop_p2p_client(cid)


def get_p2p_status():
    with _P2P_LOCK:
        ticket = _P2P_TICKET
        return {
            "status": _P2P_STATUS,
            "ticket": ticket,
            "error": _P2P_ERROR,
            "installed": bool(_find_dumbpipe()),
        }


def _pick_free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _wait_local_port(port, timeout=3.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.3):
                return True
        except OSError:
            time.sleep(0.1)
    return False


def _stop_p2p_client(peer_id):
    with _P2P_LOCK:
        entry = _P2P_CLIENTS.pop(peer_id, None)
    if entry and entry.get("proc") is not None:
        try:
            entry["proc"].terminate()
            entry["proc"].wait(timeout=2)
        except Exception:
            try:
                entry["proc"].kill()
            except Exception:
                pass


def _resolve_peer_http_url(peer):
    lan_url = (peer.get("activeLanUrl") or "").strip().rstrip("/")
    if lan_url and _is_safe_lan_url(lan_url):
        return lan_url
    raw_url = (peer.get("url") or "").strip().rstrip("/")
    if not raw_url.lower().startswith("iroh://"):
        return raw_url
    ticket = raw_url[len("iroh://"):].strip()
    if not ticket:
        raise RuntimeError("P2P bilet (ticket) boş.")
    peer_id = peer.get("id") or ticket[:16]
    with _P2P_LOCK:
        entry = _P2P_CLIENTS.get(peer_id)
        if entry and entry.get("ticket") == ticket and entry["proc"].poll() is None:
            return f"http://127.0.0.1:{entry['port']}"
    _stop_p2p_client(peer_id)
    exe = _ensure_dumbpipe_binary()
    port = _pick_free_port()
    proc = subprocess.Popen(
        [exe, "connect-tcp", "--addr", f"127.0.0.1:{port}", ticket],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    err_lines = []
    def _drain_stderr():
        try:
            for line in proc.stderr:
                s = line.strip()
                if s:
                    err_lines.append(s)
                    if len(err_lines) > 6:
                        del err_lines[0]
        except Exception:
            pass
    drain_t = threading.Thread(target=_drain_stderr, daemon=True)
    drain_t.start()
    with _P2P_LOCK:
        _P2P_CLIENTS[peer_id] = {"proc": proc, "port": port, "ticket": ticket}
    deadline = time.time() + 10.0
    while time.time() < deadline:
        if proc.poll() is not None:
            drain_t.join(timeout=0.5)
            err_msg = " | ".join(err_lines)[-240:]
            _stop_p2p_client(peer_id)
            raise RuntimeError(err_msg or f"P2P köprüsü beklenmedik şekilde kapandı (kod: {proc.returncode}).")
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.3):
                return f"http://127.0.0.1:{port}"
        except OSError:
            time.sleep(0.1)
    raise RuntimeError("Yerel P2P köprüsü başlatılamadı (zaman aşımı).")


def ping_peer(peer):
    url = (peer.get("url") or "").strip().rstrip("/")
    token = (peer.get("token") or "").strip()
    if not url or not token:
        return {**peer, "online": False, "error": "URL veya token eksik", "models": []}
    # Auto LAN fast-path: if invite included safe LAN URLs, try direct LAN before P2P relay
    lan_urls = [u.rstrip("/") for u in (peer.get("lanUrls") or []) if _is_safe_lan_url(u)]
    for lu in lan_urls:
        t0_lan = time.time()
        try:
            data = _http_json(f"{lu}/api/peer/info", headers={"X-Studio-Peer-Token": token}, timeout=1.2)
            if data.get("ok"):
                ms = int((time.time() - t0_lan) * 1000)
                return {
                    **peer,
                    "name": peer.get("name") or data.get("name") or "Arkadaş PC",
                    "remoteName": data.get("name") or peer.get("name") or "Arkadaş PC",
                    "online": True,
                    "latencyMs": ms,
                    "activeTransport": "lan",
                    "activeLanUrl": lu,
                    "error": "",
                    "models": data.get("models") or [],
                    "lastSeen": time.strftime("%H:%M:%S"),
                    "_roster": data.get("roster") if isinstance(data.get("roster"), list) else None,
                    "_teamName": (data.get("teamName") or "").strip() if data.get("teamName") else None,
                }
        except Exception:
            continue
    t0 = time.time()
    try:
        eff_url = _resolve_peer_http_url(peer)
        req_timeout = 12.0 if url.startswith("iroh://") else 4.5
        data = _http_json(f"{eff_url}/api/peer/info", headers={"X-Studio-Peer-Token": token}, timeout=req_timeout)
        ms = int((time.time() - t0) * 1000)
        if not data.get("ok"):
            return {**peer, "online": False, "error": data.get("error") or "Yetki hatası", "models": []}
        return {
            **peer,
            "name": peer.get("name") or data.get("name") or "Arkadaş PC",
            "remoteName": data.get("name") or peer.get("name") or "Arkadaş PC",
            "online": True,
            "latencyMs": ms,
            "activeTransport": "p2p" if url.startswith("iroh://") else "lan",
            "activeLanUrl": "",
            "error": "",
            "models": data.get("models") or [],
            "lastSeen": time.strftime("%H:%M:%S"),
            "_roster": data.get("roster") if isinstance(data.get("roster"), list) else None,
            "_teamName": (data.get("teamName") or "").strip() if data.get("teamName") else None,
        }
    except urllib.error.HTTPError as exc:
        err = "Token geçersiz (401)" if exc.code == 401 else f"HTTP {exc.code}"
        return {**peer, "online": False, "error": err, "models": peer.get("models") or []}
    except Exception as exc:
        return {**peer, "online": False, "error": f"Bağlanılamadı: {exc}", "models": peer.get("models") or []}


def refresh_peers():
    cfg = ensure_peer_identity()
    peers = cfg.get("peers") or []
    updated = []
    for p in peers:
        res = ping_peer(p)
        r_list = res.pop("_roster", None)
        t_name = res.pop("_teamName", None)
        if (cfg.get("teamRole") or "leader") == "member" and (p.get("id") == cfg.get("teamLeaderId") or len(peers) == 1):
            if isinstance(r_list, list):
                cfg["teamRoster"] = r_list
            if t_name:
                cfg["teamName"] = t_name
        updated.append(res)
    cfg["peers"] = updated
    studio_tools.save_settings(cfg)
    return updated


def add_peer(payload):
    cfg = ensure_peer_identity()
    if (cfg.get("teamRole") or "leader") == "member" and cfg.get("teamLeaderId"):
        return {"ok": False, "error": "Sadece takım lideri yeni üye davet edebilir."}
    invite = (payload.get("inviteCode") or "").strip()
    lan_urls = []
    if invite:
        parsed = parse_invite_code(invite)
        name = (payload.get("name") or "").strip() or parsed["name"]
        url = parsed["url"]
        token = parsed["token"]
        lan_urls = parsed.get("lanUrls") or []
    else:
        name = (payload.get("name") or "").strip() or "Arkadaş PC"
        url = (payload.get("url") or "").strip().rstrip("/")
        token = (payload.get("token") or "").strip()
        if url and not url.lower().startswith(("http://", "https://", "iroh://")):
            url = f"http://{url}"
    if not url or not token:
        return {"ok": False, "error": "Davet kodu veya URL + Token gerekli."}

    pid = "peer-" + secrets.token_hex(4)
    candidate = {"id": pid, "name": name, "url": url, "token": token, "lanUrls": lan_urls, "enabled": True, "models": []}
    checked = ping_peer(candidate)
    r_list = checked.pop("_roster", None)
    t_name = checked.pop("_teamName", None)

    peers = cfg.get("peers") or []
    # Update existing if same URL
    idx = next((i for i, x in enumerate(peers) if (x.get("url") or "").rstrip("/") == url), None)
    if idx is not None:
        checked["id"] = peers[idx].get("id") or pid
        peers[idx] = checked
    else:
        peers.append(checked)
    cfg["peers"] = peers

    # Mutual join: ALWAYS register with Leader (using Iroh ticket if ready, else safe LAN URL / pending)
    if invite and checked.get("online"):
        p2p = get_p2p_status()
        my_net = detect_network_endpoints()
        my_lan_urls = [ep["url"] for ep in my_net.get("endpoints") or [] if ep.get("url") and _is_safe_lan_url(ep["url"])]
        if p2p.get("ticket"):
            my_join_url = f"iroh://{p2p['ticket']}"
        elif my_lan_urls:
            my_join_url = my_lan_urls[0]
        else:
            my_join_url = "pending://member"
        try:
            eff_url = _resolve_peer_http_url(checked)
            join_res = _http_json(
                f"{eff_url}/api/peer/join",
                method="POST",
                body={
                    "name": (cfg.get("peerDisplayName") or _default_name()).strip(),
                    "url": my_join_url,
                    "lanUrls": my_lan_urls,
                    "token": (cfg.get("peerToken") or "").strip(),
                },
                headers={"X-Studio-Peer-Token": token},
                timeout=10.0,
            )
            if join_res.get("ok"):
                cfg["teamRole"] = "member"
                cfg["teamLeaderId"] = checked["id"]
                cfg["teamMemberId"] = join_res.get("memberId") or ""
                cfg["teamName"] = join_res.get("teamName") or t_name or f"{checked.get('name', 'Takım')} Takımı"
                if isinstance(join_res.get("roster"), list):
                    cfg["teamRoster"] = join_res["roster"]
        except Exception:
            if isinstance(r_list, list):
                cfg["teamRoster"] = r_list
        if t_name and not cfg.get("teamName"):
            cfg["teamName"] = t_name

    studio_tools.save_settings(cfg)
    return {
        "ok": True,
        "peer": checked,
        "peers": peers,
        "teamRole": cfg.get("teamRole") or "leader",
        "teamName": cfg.get("teamName") or "",
        "roster": build_public_roster(cfg),
    }


def remove_peer(peer_id):
    cfg = ensure_peer_identity()
    if (cfg.get("teamRole") or "leader") == "member":
        # Members cannot kick other members; only leaving the team is allowed
        if peer_id == cfg.get("teamLeaderId") or len(cfg.get("peers") or []) == 1:
            return leave_or_dissolve_team()
        return {"ok": False, "error": "Sadece takım lideri üye çıkarabilir."}
    _stop_p2p_client(peer_id)
    cfg["peers"] = [p for p in (cfg.get("peers") or []) if p.get("id") != peer_id]
    studio_tools.save_settings(cfg)
    return {"ok": True, "peers": cfg["peers"], "roster": build_public_roster(cfg)}


def toggle_peer(peer_id):
    cfg = ensure_peer_identity()
    for p in cfg.get("peers") or []:
        if p.get("id") == peer_id:
            new_enabled = not (p.get("enabled", True) is not False)
            p["enabled"] = new_enabled
            if not new_enabled:
                _stop_p2p_client(peer_id)
            break
    studio_tools.save_settings(cfg)
    return {"ok": True, "peers": cfg["peers"]}


def get_peer_model_entries():
    cfg = ensure_peer_identity()
    out = []
    for p in cfg.get("peers") or []:
        if p.get("enabled", True) is False or not p.get("online"):
            continue
        pname = p.get("name") or p.get("remoteName") or "Arkadaş"
        pid = p.get("id") or ""
        for m in p.get("models") or []:
            mid = (m.get("id") or "").strip()
            if not mid:
                continue
            out.append({
                "id": f"peer/{pid}/{mid}",
                "peerId": pid,
                "peerName": pname,
                "modelId": mid,
                "label": f"👥 {pname} • {m.get('provider', 'Local')}: {m.get('name', mid)}",
            })
    return out


def handle_incoming_peer_chat(body):
    cfg = ensure_peer_identity()
    if cfg.get("peerEnabled") is False:
        return {"ok": False, "error": "Bu bilgisayarda AI paylaşımı kapalı."}
    shares = cfg.get("peerShareServices") or {}
    model_id = (body.get("model") or "").strip()
    messages = body.get("messages") or []
    try:
        temperature = max(0.0, min(float(body.get("temperature", 0.35)), 2.0))
    except (TypeError, ValueError):
        temperature = 0.35
    try:
        max_tokens = max(1, min(int(body.get("max_tokens", 2000)), 4096))
    except (TypeError, ValueError):
        max_tokens = 2000

    if "/" in model_id:
        prov, raw_model = model_id.split("/", 1)
    else:
        prov, raw_model = "ollama", model_id

    full_id = f"{prov}/{raw_model}"
    shared_ids = {m.get("id") for m in get_shared_local_models(cfg) if m.get("id")}
    if full_id not in shared_ids:
        return {"ok": False, "error": "Bu model şu anda paylaşıma kapalı."}

    if prov == "ollama":
        if not shares.get("ollama", True):
            return {"ok": False, "error": "Ollama paylaşımı kapalı."}
        target_url = "http://127.0.0.1:11434/v1/chat/completions"
    elif prov == "lmstudio":
        if not shares.get("lmstudio", True):
            return {"ok": False, "error": "LM Studio paylaşımı kapalı."}
        target_url = "http://127.0.0.1:1234/v1/chat/completions"
        for lms_port in (1234, 1235):
            try:
                _http_json(f"http://127.0.0.1:{lms_port}/v1/models", timeout=0.6)
                target_url = f"http://127.0.0.1:{lms_port}/v1/chat/completions"
                break
            except Exception:
                pass
    elif prov == "llamacpp":
        if not shares.get("llamacpp", True):
            return {"ok": False, "error": "llama.cpp paylaşımı kapalı."}
        target_url = "http://127.0.0.1:8080/v1/chat/completions"
    elif prov == "localai":
        if not shares.get("llamacpp", True):
            return {"ok": False, "error": "Yerel AI paylaşımı kapalı."}
        custom_local = (cfg.get("localAiUrl") or "").strip().rstrip("/")
        if not custom_local:
            return {"ok": False, "error": "Yerel AI URL tanımlı değil."}
        if not custom_local.endswith("/v1") and not custom_local.endswith("/api"):
            custom_local = custom_local + "/v1"
        target_url = f"{custom_local}/chat/completions"
    elif prov == "freellmapi":
        if not shares.get("freellmapi", False):
            return {"ok": False, "error": "FreeLLMAPI paylaşımı kapalı."}
        target_url = "http://127.0.0.1:3001/v1/chat/completions"
    else:
        return {"ok": False, "error": f"Desteklenmeyen paylaşım sağlayıcısı: {prov}"}

    filtered_msgs = []
    for m in (messages if isinstance(messages, list) else [])[-40:]:
        if not isinstance(m, dict):
            continue
        role = str(m.get("role") or "").lower()
        if role not in ("user", "assistant"):
            # Block incoming system/tool role overrides (prompt injection hardening)
            continue
        content = m.get("content")
        if isinstance(content, str) and content.strip():
            filtered_msgs.append({"role": role, "content": content[:24000]})
    if not filtered_msgs:
        return {"ok": False, "error": "Geçerli mesaj bulunamadı."}
    safe_messages = [{"role": "system", "content": PEER_CHAT_SECURITY_GUARD}] + filtered_msgs
    req_body = {
        "model": raw_model,
        "messages": safe_messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    headers = {}
    if prov == "freellmapi" and (cfg.get("freellmApiKey") or "").strip():
        headers["Authorization"] = f"Bearer {(cfg.get('freellmApiKey') or '').strip()}"

    data = _http_json(target_url, method="POST", body=req_body, headers=headers, timeout=120)
    choices = data.get("choices") or []
    msg_obj = choices[0].get("message", {}) if choices else {}
    txt = (msg_obj.get("content") or msg_obj.get("reasoning_content") or "").strip()
    if not txt:
        return {"ok": False, "error": "Yerel AI boş yanıt döndürdü."}
    return {"ok": True, "content": txt}


def call_peer_model(full_model_id, messages, temperature=0.35, max_tokens=2000):
    # full_model_id: peer/<peer_id>/<provider>/<model_name>
    parts = full_model_id.split("/", 2)
    if len(parts) < 3:
        raise RuntimeError(f"Geçersiz arkadaş model ID: {full_model_id}")
    peer_id, inner_model = parts[1], parts[2]
    cfg = ensure_peer_identity()
    peer = next((p for p in (cfg.get("peers") or []) if p.get("id") == peer_id), None)
    if not peer:
        raise RuntimeError("Bağlı arkadaş bulunamadı.")
    if peer.get("enabled", True) is False:
        raise RuntimeError(f"{peer.get('name', 'Arkadaş')} devre dışı.")
    eff_url = _resolve_peer_http_url(peer)
    token = (peer.get("token") or "").strip()
    res = _http_json(
        f"{eff_url}/api/peer/chat",
        method="POST",
        body={
            "model": inner_model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        },
        headers={"X-Studio-Peer-Token": token},
        timeout=95,
    )
    if not res.get("ok"):
        raise RuntimeError(res.get("error") or "Arkadaş AI yanıt veremedi.")
    return res.get("content", "")


def build_status_payload():
    cfg = ensure_peer_identity()
    tunnel = get_tunnel_status()
    p2p = get_p2p_status()
    net = detect_network_endpoints()
    name = (cfg.get("peerDisplayName") or _default_name()).strip()
    token = cfg.get("peerToken") or ""

    tunnel_invite = make_invite_code(name, tunnel["url"], token) if tunnel.get("url") else ""
    lan_ep_urls = [ep["url"] for ep in net["endpoints"] if ep.get("url")]
    is_member_role = (cfg.get("teamRole") or "leader") == "member"
    p2p_invite = (make_invite_code(name, f"iroh://{p2p['ticket']}", token, lan_urls=lan_ep_urls) if (p2p.get("ticket") and not is_member_role) else "")
    lan_invites = [
        {**ep, "inviteCode": make_invite_code(name, ep["url"], token)}
        for ep in net["endpoints"]
    ]
    safe_peers = []
    for p in (cfg.get("peers") or []):
        safe_peers.append({
            "id": p.get("id"),
            "name": p.get("name"),
            "remoteName": p.get("remoteName"),
            "role": p.get("role") or "member",
            "enabled": p.get("enabled", True) is not False,
            "online": bool(p.get("online", False)),
            "latencyMs": p.get("latencyMs") or 0,
            "error": p.get("error") or "",
            "models": p.get("models") or [],
            "lastSeen": p.get("lastSeen") or "",
        })
    return {
        "ok": True,
        "enabled": cfg.get("peerEnabled", True) is not False,
        "displayName": name,
        "token": token,
        "teamRole": cfg.get("teamRole") or "leader",
        "teamName": cfg.get("teamName") or "",
        "roster": build_public_roster(cfg),
        "shareServices": cfg.get("peerShareServices") or {"ollama": True, "lmstudio": True, "freellmapi": False},
        "tunnel": tunnel,
        "tunnelInvite": tunnel_invite,
        "p2p": p2p,
        "p2pInvite": p2p_invite,
        "endpoints": lan_invites,
        "tailscaleInstalled": net["tailscaleInstalled"],
        "tailscalePeers": net["tailscalePeers"],
        "myModels": get_shared_local_models(cfg),
        "availableShareModels": get_available_local_models(cfg),
        "peerSharedModels": list(cfg.get("peerSharedModels") or []),
        "peerShareCustom": bool(cfg.get("peerShareCustom", False)),
        "peers": safe_peers,
        "peerModels": get_peer_model_entries(),
    }
