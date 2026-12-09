# Mech-Shorts Agent Instructions

Bu depo, otomotiv ve makine mühendisliği konuları için **Remotion + React/SVG** ve **ElevenLabs / Whisper** tabanlı otonom video üretim hattıdır (**9:16 V5.1 Yüksek Etkileşim YouTube Shorts** + **16:9 Uzun Belgesel**).

- **Ana Skill Dosyası:** [.agents/skills/mech-shorts/SKILL.md](.agents/skills/mech-shorts/SKILL.md) (ve `.agent/skills/mech-shorts/SKILL.md`)
- Yeni bir video üretmeden, senaryo yazmadan veya `16:9` belgesel oluşturmadan önce `SKILL.md` dosyasını mutlaka okuyun ve şu kurallara uyun:
  1. `data/topics_history.json` tekrar kontrolünü atlamayın; V5.1 Shorts'larda genel sürücü konuları YASAK, somut marka/motor/şanzıman/kronik arıza (`1.2 PureTech`, `DSG DQ200`, `1.5 dCi` vb.) ve zorunlu yorum kapanışı şarttır.
  2. V5.1 Shorts (`25–32 sn`, maks. `65–80 kelime`): alt bilgi kutuları yok, %65–75 dev mekanik kesit (`#FF2A2A` / `#FFB800`), `DynamicCameraRig` (hook zoom + fault zoom + 0.25s micro-shake + State Lock), `ImpactCalloutCard`, sağ >= %16 / alt >= %18 UI güvenli alan, `-22..-24 dB` arka plan ritmi (`bg_tension_loop.wav`) + `-12..-15 dB` SFX ve `tr_phonetics` altyazı koruması zorunludur.
  3. `16:9` uzun videolarda `0:00–0:05` sert mühendislik kancası → `0:05–0:08` kısa tanıtım sırasını koruyun.
  4. Final MP4 render öncesi `remotion still` ile görsel kare doğrulaması yapın (`--dry-run --no-drive-cache` ile 0 kredi kontrolü).
  5. Her video render'ı tamamlandığında `ELEVENLABS_TRACKER_SHEET_ID` Google Sheets tablosundaki `Özet_Bakiye` ve `Üretim_Logu` sekmelerinin canlı bakiye ile otomatik güncellenmesi zorunludur; çıktı sonrası kullanıcıya güncel kalan eski/ana kredi durumu buradan da doğrulanarak bildirilir.
  6. API anahtarlarını ve `.env` dosyasını asla repoya işlemeyin.
