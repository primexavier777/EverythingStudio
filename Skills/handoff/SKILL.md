---
name: handoff
description: Context dolduğunda veya yeni sohbete geçmeden önce 6 başlıklı handoff.md devir teslim dosyası yazar ve yeni oturumda sıfır bağlamla devam etmeyi sağlar. Kullanıcı "handoff", "devir teslim", "yeni sohbete geçeceğim", "context doldu" dediğinde kullan.
---

# Session Handoff (`handoff.md`)

Mevcut oturumu kapatıp yeni bir sohbet açmadan önce projenin gerçek durumunu `handoff.md` dosyasına yaz.
Bu sayede bağlam çürümesi (context rot) ve eski hataların tekrar önerilmesi önlenir.

## Kurallar
- Sadece bu oturumda **gerçekten olanları** ve **dosya/komut çıktılarında görülenleri** yaz. Bilmediğin ayrıntıları tahmin etme.
- Doğrulanmamış bir işi "tamamlandı" olarak yazma; doğrulanmayı bekliyorsa açıkça belirt.
- Başarısız denemeleri mutlaka nedenleriyle yaz ve sonuna `Tekrar deneme` ekle.
- `Sıradaki adım` genel değil ("sorunu çöz" gibi değil), tek cümlelik somut ilk eylem olsun.

## Zorunlu 6 Başlıklı Şablon (`handoff.md`)

```markdown
## Hedef
[Bu işin bitmiş hali neye benziyor? Tek cümleyle yaz.]

## Şu anki durum
[Şu anda ne çalışıyor? Ne eksik veya doğrulanmayı bekliyor?]

## İlgili dosyalar
- [Dosyanın yolu ve bu işle ilgisi]

## Neler değişti
- [Bu oturumda eklenen, düzenlenen veya kaldırılan somut şeyler]

## Başarısızlıklar ve nedenleri
- [Denenen] | [Neden olmadı] | Tekrar deneme

## Sıradaki adım
[Bir sonraki oturumda yapılacak ilk somut işi yaz.]
```

## Kullanım
1. Mevcut sohbetin sonunda aktif proje köküne `handoff.md` dosyasını yaz (proje yoksa `Projects/handoff.md` veya kullanıcının çalışma klasörü).
2. Kullanıcıya dosyayı linkle ve yeni sohbete geçerken şu komutu/mesajı kullanabileceğini söyle:
   `@handoff.md dosyasını oku ve Sıradaki adım bölümünden devam et.`
