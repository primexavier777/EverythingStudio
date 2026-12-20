# Everything Studio

Oyun geliştirme, 3D/ses/UI üretimi, yerel AI araçları ve çoklu ajan yönetimi için **Galaxy Deep Space** temalı taşınabilir masaüstü kontrol merkezi (**MetaNova** + **Görev Merkezi** + **Workspace CAD** + **Üretim Kasası** + **Takım & Ağ**).

## Öne Çıkan Özellikler
- **MetaNova Orbital Komut Çubuğu:** Tek satırlı kapsül sohbet arayüzü, **14 `/` slash komutu** (`/browse`, `/goal`, `/grill-me`, `/compact`, `/plan`, `/debug`, `/review`, `/explain`, `/prompt`, `/3d`, `/ui`, `/handoff`, `/research`, `/test`) ve modele göre değişen döner **Düşünce Modu** düğmesi.
- **Çoklu Model & Sağlayıcı Desteği:** Google Gemini API, FreeLLMAPI (`:3001`), Ollama (`:11434`), LM Studio (`:1234`), llama.cpp ve özel OpenAI-uyumlu uç noktalar.
- **Akıllı Donanım Ayarlayıcı (`PC Tara & Öner`):** Canlı **VRAM**, **RAM**, **CPU çekirdek sayısı** ve aktif model boyutuna göre `Context`, `Temp`, `Threads` ve `VRAM Cap` değerlerini otomatik ayarlar.
- **Ajan Stüdyosu & `SKILL.md`:** Özelleştirilebilir uzman ajanlar, ajan başına model seçimi ve yerel araç/`SKILL.md` bağlama.
- **Workspace CAD & Üretim Kasası:** `IN / DATA / CTL / OUT` soketli canlı düğüm şeması (`+ NODE EKLE`, sürükle-bırak) ve üretilen tüm görsel/ses/3D dosyalar için merkezi kasa.
- **Takım & Ağ (P2P):** Adım adım takım kurma ve davet kodu paylaşımı. Radmin VPN (`26.x.x.x`), Tailscale (`100.x.x.x`) veya yerel LAN üzerinden **kalıcı sabit IP** ile arkadaşların yerel AI modellerini güvenli token (`X-Studio-Peer-Token`) ile birleştirme.

## Kurulum
### 1. Hazır Kurulum Dosyası (Önerilen)
GitHub **Releases** sayfasından `EverythingStudio-Setup.exe` dosyasını indirip kur.
- Python 3 kurulu değilse ilk açılışta resmi Python 3.12 Embeddable (~10 MB) paketi otomatik kurulur.

### 2. Kaynaktan Çalıştırma
```powershell
python server.py
```
Ardından tarayıcıda `http://127.0.0.1:4173/` adresini aç.

## Takım & Ağ (Radmin VPN / Tailscale / LAN)
1. **Lider:** **Ayarlar → Takım & Ağ** → takım adını yazıp **`+ Takım Kur`** de → **`Radmin VPN Daveti`** kodunu kopyalayıp arkadaşına gönder.
2. **Üye:** Aynı Radmin VPN / Tailscale / LAN ağına bağlan → **Takım & Ağ → `Davet kodun mu var?`** kısmına kodu yapıştır.
3. Bağlantı sorunu olursa **Windows Güvenlik Duvarı**'nda **`TCP 4174`** gelen portuna izin ver.

> **Not:** Kalıcı takım üyeliği için **Radmin VPN** veya **Tailscale** kullanın; ücretsiz Cloudflare Quick Tunnel her yeniden başlatmada adres değiştirir.

## Klasör Yapısı
- `server.py` — Ana HTTP sunucusu (`127.0.0.1:4173`)
- `peer_mesh.py` — Token korumalı Takım & Ağ sunucusu (`0.0.0.0:4174`)
- `openbot_bridge.py` — Model yönlendirme, sohbet ve ajan orkestrasyonu
- `studio_tools.py` — Dosya, medya, yerel uygulama ve ayar araçları
- `index.html` — Tek dosyalı Galaxy Deep Space masaüstü arayüzü
- `Skills/` — Ajan yetenek tanımları (`SKILL.md`)
- `EverythingStudio.iss` — Inno Setup kurulum scripti (`dist/EverythingStudio-Setup.exe`)
- `App/` — .NET 8 + WebView2 masaüstü sarmalayıcı
