## Hedef
**Everything Studio** (`D:\EverythingStudio`) uygulamasını Radmin'siz otomatik P2P davet kodu, otomatik GitHub güncelleme sistemi, düşük GPU'lu uzay teması ve sadeleştirilmiş ayarlar/sağ dock arayüzüyle arkadaş ekibi arasında sorunsuz çalıştırmak.

## Şu anki durum
- **Güncel sürüm:** `v1.0.3` (`origin/main` ile senkronize).
- **Otomatik P2P (`dumbpipe` / Iroh) aktif:** `bin\dumbpipe.exe` (`v0.40.4`) uygulama açılışında otomatik başlıyor (`status: "running"`, `INV_LEN: 325`, ~18 MB RAM), temelli kapatınca `stop_all_p2p()` ile temizce duruyor. Kalıcı `irohSecret` `settings.json` içinde saklanıyor.
- **Otomatik Güncelleme aktif:** Manuel butonlar kaldırıldı. Ana pencerede (`!IS_DOCK_MODE`) açılışta 4 sn sonra ve her 10 dakikada bir `/api/update/check` çalışıyor; yeni sürüm bulursa otomatik `/api/update/apply` yapıp sağ üstte sabit bildirim kartı + Windows bildirimi gösteriyor.
- **Görsel / UI tamamlandı:**
  - Ana arka plan: 9 adet saf CSS compositor-only yörünge halkası (parlak noktalı, şeritli gezegenler/oval `.r-ellipse` kaldırıldı) + yıldız parlaması + 2 kayan yıldız.
  - Sağ dock / MetaNova mini paneli: Uzay temalı nebula + yıldız + mini yörünge halkaları; tek renk koyu lacivert tutamaç (`.edge-dock`) `App/Program.cs` `Region` kesimine (`x = 12px`, `width: 352px`, `height: 472px`) birebir hizalandı ve düz sol çerçeve çizgisi tutamacın arkasından kesintisiz geçiyor.
  - Sekme adları: `Sohbet 1` / `Sohbet 2` yerine sadece `Sohbet`.
  - Ayarlar → Takım paneli sadeleştirildi: `Canlı Ağ Haritası (ACP)`, `İnternet Tüneli`, `Yerel Ağ/VPN` ve manuel IP formu kaldırıldı; takım üyeleri altlı üstlü dikey liste oldu.
  - `LIVE SERVICES` satırı sadece aktif çalışan servisleri gösterecek şekilde daraltıldı.
- **SwarmUI & Workspace:**
  - `studio_tools.py` içine `SwarmUI (FLUX / Qwen-Image / ComfyUI)` eklendi (`RTX 4060 Ti 8 GB` önerisi, `port :7801`).
  - `installLocalApp()` ile yeni indirilen her uygulama Workspace tuvaline otomatik node olarak sabitleniyor.

## İlgili dosyalar
- `D:\EverythingStudio\VERSION` — Güncel sürüm numarası (`1.0.3`).
- `D:\EverythingStudio\updater.py` — Hot-update (GitHub `main`) + GitHub Release `.exe` yedek güncelleyici.
- `D:\EverythingStudio\peer_mesh.py` — `dumbpipe` (`Iroh`) P2P dinleyici/köprü yöneticisi, `irohSecret` ve `stop_all_p2p()`.
- `D:\EverythingStudio\server.py` — `/api/peer/p2p/*`, `/api/update/*` ve açılışta otomatik `start_p2p()` / kapanışta `atexit` temizliği.
- `D:\EverythingStudio\studio_tools.py` — `SwarmUI` katalog kaydı ve `LocalApps` yönetimi.
- `D:\EverythingStudio\openbot_bridge.py` — Sekme başlıkları (`"Sohbet"`).
- `D:\EverythingStudio\index.html` — Uzay halkaları, sağ dock tasarımı, otomatik güncelleme zamanlayıcısı (`!IS_DOCK_MODE`), sadeleştirilmiş Takım/`LIVE SERVICES` paneli ve Workspace auto-pin.
- `D:\EverythingStudio\App\Program.cs` — `DockOverlayForm` pencere `Region` kesim ölçüleri (`FullW=364, FullH=472, cx=12, pr=6, cr=20`).

## Neler değişti
- `v1.0.1` (`3f8963c`): `dumbpipe` P2P davet kodu, `updater.py`, `VERSION`, `EverythingStudio.iss` ve açılış/kapanış otomasyonu eklendi.
- `v1.0.2` (`3ad381d`): Compositor-only uzay yörünge halkaları eklendi, `.r-ellipse` oval halka kaldırıldı, `Sohbet` sekme adı sadeleştirildi.
- `v1.0.3`:
  - Manuel güncelleme butonları kaldırılıp 10 dk otomatik kontrol + sağ üst bildirim kartı + Windows bildirimi eklendi; `IS_DOCK_MODE` çift çalışma race-condition'ı düzeltildi.
  - Sağ dock (`edge-pop` + `edge-dock`) uzay temasıyla baştan tasarlandı, tek renk tutamaç ve kesintisiz `1.5px` sol çerçeve çizgisi eklendi.
  - Ayarlar → Takım panelinden ACP/Ağ Haritası/Tünel/Radmin kalabalığı temizlendi; üyeler altlı üstlü dikey listeye alındı.
  - `LIVE SERVICES` sadece aktif servisleri gösterecek şekilde sadeleştirildi.
  - `SwarmUI` kataloğa eklendi ve `installLocalApp()` yeni indirilen uygulamaları Workspace tuvaline otomatik ekliyor.

## Başarısızlıklar ve nedenleri
- `dumbpipe generate-ticket` kısa biletiyle P2P bağlantısı `Remote end closed connection` verdi | Kısa bilet relay ve adres ipuçlarını içermiyordu | `listen-tcp` stderr çıktısından tam bilet okunarak çözüldü; tekrar deneme.
- Sağ dock panelinde sol kenar çizgisi görünmüyordu | `.edge-dock` `width: 11px; margin-right: -1px` nedeniyle panel `x=10`'da başlayıp `App/Program.cs` `Region` kesimi (`cx=12`) dışında kalıyordu | `width: 12px; margin-right: 0; border-right: 1.5px` ile çözüldü.
- Şeritli `repeating-linear-gradient` gezegen desenleri yapay durdu | Kullanıcı isteğiyle sade parlak noktalara geri dönüldü.

## Sıradaki adım
1. İki farklı bilgisayar arasında `espeer://` (Iroh P2P) davet kodu ve `v1.0.3` otomatik güncelleme bildirimini canlı test et.
2. İstenirse **SwarmUI** kurulumunu uygulama içinden başlatıp FLUX (quantized) / Qwen-Image modellerini test et.
3. İleride yeni sohbete geçerken `/compact` veya `@D:\EverythingStudio\handoff.md` kullan.
