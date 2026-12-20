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

BIN_DIR = os.path.join(DASHBOARD_DIR, r"bin")
CLOUDFLARED_EXE = os.path.join(BIN_DIR, "cloudflared.exe")
CLOUDFLARED_URL = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"

_TUNNEL_LOCK = threading.Lock()
_TUNNEL_PROC = None
_TUNNEL_URL = ""
_TUNNEL_STATUS = "stopped"  # stopped | downloading | starting | running | error
_TUNNEL_ERROR = ""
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
            self._send({"ok": True, "name": cfg.get("peerDisplayName") or _default_name(), "models": get_shared_local_models(cfg)})

        def do_POST(self):
            if self.path.split("?")[0] != "/api/peer/chat":
                return self._send({"ok": False, "error": "Not found"}, 404)
            if not self._auth():
                return self._send({"ok": False, "error": "Unauthorized"}, 401)
            try:
                ln = min(int(self.headers.get("Content-Length") or 0), 2_000_000)
                body = json.loads(self.rfile.read(ln).decode("utf-8") or "{}")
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
    if changed:
        studio_tools.save_settings(cfg)
    return cfg


def regenerate_peer_token():
    cfg = ensure_peer_identity()
    cfg["peerToken"] = "es-peer-" + secrets.token_hex(12)
    studio_tools.save_settings(cfg)
    return cfg["peerToken"]


def make_invite_code(name, url, token):
    payload = json.dumps({"n": name, "u": url.rstrip("/"), "t": token}, ensure_ascii=False, separators=(",", ":"))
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
    if not url or not token:
        raise ValueError("Davet kodu eksik (URL veya token yok).")
    return {"name": name, "url": url, "token": token}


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


def get_shared_local_models(cfg=None):
    if cfg is None:
        cfg = ensure_peer_identity()
    if cfg.get("peerEnabled") is False:
        return []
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
        try:
            data = _http_json("http://127.0.0.1:1234/v1/models", timeout=1.0)
            for m in data.get("data") or []:
                mname = (m.get("id") or "").strip()
                if mname:
                    out.append({"id": f"lmstudio/{mname}", "name": mname, "provider": "LM Studio"})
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


def ping_peer(peer):
    url = (peer.get("url") or "").strip().rstrip("/")
    token = (peer.get("token") or "").strip()
    if not url or not token:
        return {**peer, "online": False, "error": "URL veya token eksik", "models": []}
    t0 = time.time()
    try:
        data = _http_json(f"{url}/api/peer/info", headers={"X-Studio-Peer-Token": token}, timeout=4.5)
        ms = int((time.time() - t0) * 1000)
        if not data.get("ok"):
            return {**peer, "online": False, "error": data.get("error") or "Yetki hatası", "models": []}
        return {
            **peer,
            "name": peer.get("name") or data.get("name") or "Arkadaş PC",
            "remoteName": data.get("name") or peer.get("name") or "Arkadaş PC",
            "online": True,
            "latencyMs": ms,
            "error": "",
            "models": data.get("models") or [],
            "lastSeen": time.strftime("%H:%M:%S"),
        }
    except urllib.error.HTTPError as exc:
        err = "Token geçersiz (401)" if exc.code == 401 else f"HTTP {exc.code}"
        return {**peer, "online": False, "error": err, "models": peer.get("models") or []}
    except Exception as exc:
        return {**peer, "online": False, "error": f"Bağlanılamadı: {exc}", "models": peer.get("models") or []}


def refresh_peers():
    cfg = ensure_peer_identity()
    peers = cfg.get("peers") or []
    updated = [ping_peer(p) for p in peers]
    cfg["peers"] = updated
    studio_tools.save_settings(cfg)
    return updated


def add_peer(payload):
    cfg = ensure_peer_identity()
    invite = (payload.get("inviteCode") or "").strip()
    if invite:
        parsed = parse_invite_code(invite)
        name = (payload.get("name") or "").strip() or parsed["name"]
        url = parsed["url"]
        token = parsed["token"]
    else:
        name = (payload.get("name") or "").strip() or "Arkadaş PC"
        url = (payload.get("url") or "").strip().rstrip("/")
        token = (payload.get("token") or "").strip()
        if url and not url.startswith("http"):
            url = f"http://{url}"
    if not url or not token:
        return {"ok": False, "error": "Davet kodu veya URL + Token gerekli."}

    pid = "peer-" + secrets.token_hex(4)
    candidate = {"id": pid, "name": name, "url": url, "token": token, "enabled": True, "models": []}
    checked = ping_peer(candidate)

    peers = cfg.get("peers") or []
    # Update existing if same URL
    idx = next((i for i, x in enumerate(peers) if (x.get("url") or "").rstrip("/") == url), None)
    if idx is not None:
        checked["id"] = peers[idx].get("id") or pid
        peers[idx] = checked
    else:
        peers.append(checked)
    cfg["peers"] = peers
    studio_tools.save_settings(cfg)
    return {"ok": True, "peer": checked, "peers": peers}


def remove_peer(peer_id):
    cfg = ensure_peer_identity()
    cfg["peers"] = [p for p in (cfg.get("peers") or []) if p.get("id") != peer_id]
    studio_tools.save_settings(cfg)
    return {"ok": True, "peers": cfg["peers"]}


def toggle_peer(peer_id):
    cfg = ensure_peer_identity()
    for p in cfg.get("peers") or []:
        if p.get("id") == peer_id:
            p["enabled"] = not (p.get("enabled", True) is not False)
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
    temperature = float(body.get("temperature", 0.35))
    max_tokens = int(body.get("max_tokens", 2000))

    if "/" in model_id:
        prov, raw_model = model_id.split("/", 1)
    else:
        prov, raw_model = "ollama", model_id

    if prov == "ollama":
        if not shares.get("ollama", True):
            return {"ok": False, "error": "Ollama paylaşımı kapalı."}
        target_url = "http://127.0.0.1:11434/v1/chat/completions"
    elif prov == "lmstudio":
        if not shares.get("lmstudio", True):
            return {"ok": False, "error": "LM Studio paylaşımı kapalı."}
        target_url = "http://127.0.0.1:1234/v1/chat/completions"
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

    req_body = {
        "model": raw_model,
        "messages": messages,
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
    url = (peer.get("url") or "").strip().rstrip("/")
    token = (peer.get("token") or "").strip()
    res = _http_json(
        f"{url}/api/peer/chat",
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
    net = detect_network_endpoints()
    name = (cfg.get("peerDisplayName") or _default_name()).strip()
    token = cfg.get("peerToken") or ""

    tunnel_invite = make_invite_code(name, tunnel["url"], token) if tunnel.get("url") else ""
    lan_invites = [
        {**ep, "inviteCode": make_invite_code(name, ep["url"], token)}
        for ep in net["endpoints"]
    ]
    return {
        "ok": True,
        "enabled": cfg.get("peerEnabled", True) is not False,
        "displayName": name,
        "token": token,
        "shareServices": cfg.get("peerShareServices") or {"ollama": True, "lmstudio": True, "freellmapi": False},
        "tunnel": tunnel,
        "tunnelInvite": tunnel_invite,
        "endpoints": lan_invites,
        "tailscaleInstalled": net["tailscaleInstalled"],
        "tailscalePeers": net["tailscalePeers"],
        "myModels": get_shared_local_models(cfg),
        "peers": cfg.get("peers") or [],
        "peerModels": get_peer_model_entries(),
    }
