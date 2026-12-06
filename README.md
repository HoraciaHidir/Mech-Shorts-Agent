# Mech-Shorts Agent (V4) — Otonom Mühendislik Video & Shorts Üretim Hattı

Kod tabanlı koyu stüdyo kesit animasyonları (`React + SVG + Remotion`), dev vurgu etiketleri (`CalloutBadge`), sentetik `-22 dB` mekanik ses efektleri (`SFX`), `0.7 sn` kusursuz döngü kapanışı (`loopTail`), kelime bazlı senkronize Türkçe seslendirme (`ElevenLabs` klon ses + opsiyonel insan sesi `ses.m4a` / `faster-whisper`) ve hem **9:16 V4 Shorts (`1080×1920 @ 60fps`)** hem **16:9 Uzun Belgesel (`1920×1080 @ 60fps`)** desteği sunan Antigravity otomasyon skill'i.

## Öne Çıkan Özellikler

- **44+ Prosedürel Mekanik & Otomotiv Sahnesi (`src/scenes/`):** Stok video/görsel kullanmadan matematiksel ve kinematik SVG kesitleri (Torsen diferansiyel, Desmodromik supap, Wankel epitrokoid, Çift Kütleli Volant, 2000 Bar Common-Rail Enjektör, Turbo karbonlaşma, Karter fazla yağ köpürmesi, 16:9 çok bölümlü belgesel görünümü vb.).
- **Antigravity Skill Entegrasyonu:** [.agents/skills/mech-shorts/SKILL.md](.agents/skills/mech-shorts/SKILL.md) ve [.agent/skills/mech-shorts/SKILL.md](.agent/skills/mech-shorts/SKILL.md) ile ajana kalıcı süre/kanca/ses/doğrulama kuralları kazandırır.
- **V4 Shorts Formatı (25–28 sn / maks. 65–75 kelime):**
  - 3 perdeli kanca akışı (`hook` → `mechanism` → `decision`)
  - 2–3 kelimelik `fit-content` dinamik altyazılar (`DynamicSubtitles`)
  - `-22 dB` sentetik mekanik sesler (`scripts/generate_sfx.py`)
  - `42 kare` (`0.7 sn`) kusursuz döngü kapanışı (`src/utils/loopTail.ts`)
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
- `scripts/generate_script.py`: Türkçe teknik telaffuz motoru (`PRONUNCIATION_MAP`), V4 75 kelime kilidi, 16:9 kanca doğrulaması ve A4 PDF teleprompter üreticisi
- `scripts/tts.py`: ElevenLabs `/with-timestamps` + SHA-256 parça bazlı cache + sıralı istek + `42 kare` loop ve `.srt` üreticisi
- `scripts/build_video.py`: Uçtan uca otomasyon (`MP4` + `thumbnail.png` + `aciklama.txt`)
- `scripts/generate_sfx.py` & `scripts/clean_retakes.py`: Sentetik mekanik SFX ve insan sesi temizleyici
- `src/scenes/`: Remotion 9:16 ve 16:9 React + SVG mekanik sahneleri
- `data/episodes/`: Örnek Shorts ve uzun video senaryo şablonları
