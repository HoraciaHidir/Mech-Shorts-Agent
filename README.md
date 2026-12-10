# Mech-Shorts Agent (V5.1) — Otonom Mühendislik Video & Shorts Üretim Hattı

Kod tabanlı koyu stüdyo kesit animasyonları (`React + SVG + Remotion`), faz bazlı `DynamicCameraRig` + `ImpactCalloutCard` + Arıza Durumu Kilidi (`State Lock`), %65–75 tam ekran `#FF2A2A` / `#FFB800` mekanik kesitleri, sentetik `-22/-24 dB` arka plan gerilim ritmi + `-12/-15 dB` mekanik SFX miksajı (`public/audio/`), Türkçe otomotiv telaffuz sözlüğü + Display-vs-Spoken altyazı koruması (`scripts/tr_phonetics.py`) ve hem **9:16 V5.1 Shorts (`1080×1920 @ 60fps`)** hem **16:9 Uzun Belgesel (`1920×1080 @ 60fps`)** desteği sunan Antigravity otomasyon skill'i.

## Öne Çıkan Özellikler

- **44+ Prosedürel Mekanik & Otomotiv Sahnesi (`src/scenes/`):** Stok video/görsel kullanmadan matematiksel ve kinematik SVG kesitleri (Torsen diferansiyel, Desmodromik supap, Wankel epitrokoid, Çift Kütleli Volant, 2000 Bar Common-Rail Enjektör, Turbo karbonlaşma, Karter fazla yağ köpürmesi, 16:9 çok bölümlü belgesel görünümü vb.).
- **Antigravity Skill Entegrasyonu:** [.agents/skills/mech-shorts/SKILL.md](.agents/skills/mech-shorts/SKILL.md) ve [.agent/skills/mech-shorts/SKILL.md](.agent/skills/mech-shorts/SKILL.md) ile ajana kalıcı süre/kanca/ses/doğrulama kuralları kazandırır.
- **V5.1 Shorts Formatı (25–32 sn / 65–80 kelime — Dinamik Kamera, Ses Miksajı & State Lock):**
  - Somut marka/motor/şanzıman/kronik arıza kuralı (`1.2 PureTech`, `DSG DQ200`, `1.3 TCe`, `1.5 dCi`, `BMW N47` vb.) + zorunlu yorum tetikleyici kapanış
  - `DynamicCameraRig`: 0–3s hook zoom (`1.0→1.08`), arıza anında odak zoom (`1.25–1.38`) + `0.25s` micro-shake + `ImpactCalloutCard` (`100.000 TL`, `0 BAR`) ve arıza durumunu koruyan **Kapanış Kilidi (State Lock)**
  - `bg_tension_loop.wav` (`-22..-24 dB`, 0.3s fade-in / 0.5s fade-out) + `sfx_whoosh.wav` / `sfx_alert_hit.wav` / `sfx_tick_mech.wav` (`-12..-15 dB`)
  - Sağ kenardan >= %16, alttan >= %18 YouTube Shorts UI güvenli alan kilidi
  - Türkçe otomotiv telaffuz sözlüğü (`1.2 PureTech` → `bir iki Pürtek`, `3.8 bar` → `üç virgül sekiz bar`, `14:1` → `on dörde bir`) + Display-vs-Spoken altyazı koruması
  - Yakın plan + maks. 3 kelimelik dev başlıklı thumbnail (`ThumbnailView`)
- **16:9 Uzun Belgesel Formatı (`MechLongDoc`, `1920×1080 @ 60fps`):**
  - **Zorunlu 0:00–0:08 Kanca Sırası:** İlk `0:00–0:05` arası selamlamasız sert mühendislik/arıza kancası, ardından `0:05–0:08` arası kısa tanıtım ve ana bölümlere geçiş (`scripts/generate_script.py` otomatik doğrular).
  - Parça bazlı (`700–850` karakter) SHA-256 WAV/JSON önbellek (`cache/`), sıralı `1.5s` ElevenLabs istekleri, kredi üst sınırı + `--dry-run` kontrolü.
  - Gömülü altyazı kapalı (`disable_burned_subtitles: true`) + otomatik `subtitles.srt`.
- **Donanım Hızlandırma & Render Seçenekleri:** Varsayılan `--hardware-acceleration=if-possible` (GPU `h264_nvenc` + `--concurrency=8`) veya CPU `--crf 21 --audio-bitrate 128k` kontrolü.

## Hızlı Kurulum (Windows PowerShell)

```powershell
git clone https://github.com/HoraciaHidir/Mech-Shorts-Agent.git
cd Mech-Shorts-Agent
.\install.ps1
```

`install.ps1` şunları otomatik hazırlar:
1. `.env.example` → `.env`, `data/topics_history.example.json` → `data/topics_history.json`, `src/generated/episodeData.example.ts` → `src/generated/episodeData.ts` başlangıç dosyalarını kopyalar (mevcut dosyaları ezmez).
2. `mech-shorts` skill'ini `~/.gemini/config/skills/mech-shorts` altına global kurar.
3. Node (`npm install`) ve Python (`.venv`, `requirements.txt`) bağımlılıklarını kurar, sentetik SFX dosyalarını üretir ve `tsc --noEmit` doğrulaması yapar.

## Ortam Değişkenleri (`.env`)

`.env` içine kendi ElevenLabs bilgilerinizi girin:

```env
ELEVENLABS_API_KEY=your_elevenlabs_api_key
ELEVENLABS_VOICE_ID=your_voice_id
ELEVENLABS_MODEL_ID=eleven_multilingual_v2
ELEVENLABS_STABILITY=0.35
ELEVENLABS_SIMILARITY_BOOST=0.80
ELEVENLABS_STYLE=0.38
ELEVENLABS_SPEAKER_BOOST=true
ELEVENLABS_SPEED=1.05
```

> Not: Kendi ses kaydınızı (`ses.m4a` / `--audio`) kullandığınızda `clean_retakes.py` + `faster-whisper` TTS adımını atlayarak sesi otomatik hizalar. İsteğe bağlı Google Drive yüklemesi için `.env` içine `GOOGLE_DRIVE_ROOT_FOLDER_ID` eklenip `--upload-drive` verilebilir (varsayılan olarak kapalıdır).

## Kullanım Komutları

```powershell
# 1. Sıfır kredili maliyet + zaman çizelgesi + tek kare önizleme kontrolü
.\.venv\Scripts\python.exe scripts\build_video.py --spec data\episodes\torsen-diferansiyel.json --dry-run

# 2. Tam yerel V4 Short renderı (./output/shorts/<YouTube Başlığı>/ altına MP4 + thumbnail.png + aciklama.txt)
.\.venv\Scripts\python.exe scripts\build_video.py --spec data\episodes\torsen-diferansiyel.json --output-subdir shorts --crf 21 --audio-bitrate 128k

# 3. GPU hızlandırmalı (NVENC) render
.\.venv\Scripts\python.exe scripts\build_video.py --spec data\episodes\torsen-diferansiyel.json --output-subdir shorts

# 4. Kendi ses kaydınla (--audio) + tek sayfalık A4 okuma rehberi (--pdf)
.\.venv\Scripts\python.exe scripts\build_video.py --spec data\episodes\torsen-diferansiyel.json --audio yol\ses.m4a --pdf
```

## Klasör Yapısı

- `.agents/skills/mech-shorts/SKILL.md` & `.agent/skills/mech-shorts/SKILL.md`: Antigravity kalıcı skill yönergeleri
- `scripts/generate_script.py`: Türkçe teknik telaffuz motoru (`PRONUNCIATION_MAP`), V5 80 kelime & somut motor/yorum kilidi, 16:9 kanca doğrulaması ve A4 PDF teleprompter üreticisi
- `scripts/tts.py`: ElevenLabs `/with-timestamps` + SHA-256 parça bazlı cache + sıralı istek + `42 kare` loop ve `.srt` üreticisi
- `scripts/build_video.py`: Uçtan uca otomasyon (`MP4` + `thumbnail.png` + `aciklama.txt`)
- `scripts/generate_sfx.py` & `scripts/clean_retakes.py`: Sentetik mekanik SFX ve insan sesi temizleyici
- `src/scenes/`: Remotion 9:16 ve 16:9 React + SVG mekanik sahneleri
- `data/episodes/`: Örnek Shorts ve uzun video senaryo şablonları

## Lisans

Bu proje [MIT Lisansı](LICENSE) altında lisanslanmıştır.
