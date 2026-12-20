# Everything Studio

Oyun geliştirme, 3D/ses/UI üretimi ve çoklu AI ajan yönetimi için yerel masaüstü kontrol merkezi (**MetaNova** + **Görev Merkezi** + **Üretim Kasası** + **Arkadaş Ağı**).

## Özellikler
- **MetaNova Sohbet & Planlama:** Gemini, FreeLLMAPI, Ollama, LM Studio, llama.cpp ve özel OpenAI uyumlu uç noktalarla çalışma.
- **Arkadaş Ağı (Peer Mesh):** Aynı ağdaki (veya Cloudflare tüneli üzerinden) arkadaşların yerel AI modellerini güvenli token ile paylaşma ve ortak kullanma.
- **Çoklu Ajan Yönetimi:** Özelleştirilebilir uzman ajanlar, ajan başına model seçimi ve paralel iş dağıtımı.
- **Ücretsiz Yerel Araçlar:** Ses (TTS), görsel üretim, yerel LLM ve 3D/motor araçlarını tek yerden kurma ve başlatma.
- **Masaüstü & Yan Ekran Modu:** WebView2 tabanlı tam pencere ve sağ kenar mini sohbet paneli (`?dock=1`).

## Kurulum ve Çalıştırma
1. Depoyu bilgisayarına indir (veya klasörü kopyala).
2. **Masaüstü Uygulaması (Önerilen):** `App\publish\EverythingStudio.exe` dosyasını çalıştır.
   - Bilgisayarında **Python 3** kurulu değilse, uygulama ilk açılışta resmi Python 3.12 Embeddable (~10 MB) paketini otomatik indirip `.python\` klasörüne kurar.
3. **Tarayıcı Üzerinden:** `Baslat-Dashboard.bat` dosyasını çalıştırıp `http://127.0.0.1:4173/` adresini aç.

## Arkadaş Ağı (Peer Mesh) & Güvenlik Duvarı
- Yerel AI paylaşım servisi `0.0.0.0:4174` portunu dinler (`X-Studio-Peer-Token` ile korunur).
- Aynı yerel ağdaki (LAN/Hamachi) arkadaşlarının bilgisayarına bağlanabilmesi için **Windows Güvenlik Duvarı**'nda `4174` TCP gelen portuna izin ver.
- İnternet üzerinden bağlanmak için **Ayarlar → 👥 Arkadaş Ağı** bölümünden dahili tüneli başlatabilirsin.

## Klasör Yapısı
- `server.py` — Ana HTTP sunucusu (`127.0.0.1:4173`)
- `peer_mesh.py` — Token korumalı Arkadaş Ağı sunucusu (`0.0.0.0:4174`)
- `openbot_bridge.py` — Model yönlendirme, sohbet ve ajan orkestrasyonu
- `studio_tools.py` — Dosya, medya, yerel uygulama ve ayar araçları
- `paths.py` — Taşınabilir veri yolu yapılandırması (`Projects/`, `Exports/`)
- `App/` — .NET 8 + WebView2 masaüstü sarmalayıcı (`EverythingStudio.exe`)
