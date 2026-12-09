---
name: mech-shorts
description: Autonomous mechanical & automotive YouTube Shorts (9:16, 1080x1920, 60fps, 25-32s) V5.1 "Yüksek Etkileşim, Dinamik Kamera & Ses Tasarımı" pipeline with DynamicCameraRig (hook/fault zoom + micro-shake + State Lock), ImpactCalloutCard, -22 dB background tension bed + -12..-15 dB SFX, Turkish automotive phonetics with Display-vs-Spoken subtitle preservation, 16% right / 18% bottom UI safe-zone lock, ElevenLabs Turkish voice clone, and local ./output/shorts/<YouTube Title>/ delivery (plus 16:9 long documentary rules).
---
# Mech-Shorts (V5.1) — "Dinamik Kamera, Ses Miksajı & Yüksek Etkileşim" YouTube Shorts Hattı

Bu skill, YouTube Shorts (**9:16 dikey, 1080×1920, 60 FPS, 25–32 saniye**) için **V5.1** standardında spesifik marka/motor/şanzıman odaklı dikey videolar, `-22/-24 dB` arka plan gerilim ritmi + `-12/-15 dB` mekanik SFX miksajı, faz bazlı `DynamicCameraRig`, yakın plan 3 kelimelik `1080×1920` kapak görseli (`Thumbnail`) ve Türkçe fonetik koruyucu altyazılı seslendirme üreten otomasyon hattını yönetir.

- **Birincil Seslendirme:** `.env` üzerinden **ElevenLabs klon ses** (`eleven_multilingual_v2`, varsayılan `edge-tts` sessiz fallback kapalıdır — yalnızca açıkça `--allow-edge-fallback` verilirse açılır).
- **Aktif Yerel Profil ve Çıktı Ayarları:** Yerel `output/shorts/` teslimatı, `CRF 21`, `AAC 128k`, `1.5s` sıralı istek (Google Drive senkronizasyonu ve yüklemesi varsayılan olarak **kapalıdır**):
  - **16:9 Uzun Videolar:** Doğrudan ana `40.000` kredilik Starter hesabı (`ELEVENLABS_API_KEY` + `canli` `H050uCDB0RF0GQqWJGVr`, `stability=0.35`, `style=0.38`, `speed=1.05`) kullanır.
  - **9:16 Shorts Videoları (Hibrit Çift-Hesap):** `ELEVENLABS_HYBRID_SHORTS_ENABLED=true` iken önce `ELEVENLABS_LEGACY_API_KEY` ile canlı bakiye (`GET /v1/user/subscription`) kontrol edilir; kalan kredi `>= ELEVENLABS_LEGACY_MIN_CREDITS` (`550`) ise eski hesap + `jzK0wDIuG03kfMfWlvoa` (`stability=0.30`, `style=0.45`, `speed=1.04`), `< 550` veya hata durumunda otomatik olarak ana Starter hesaba (`canli` `H050uCDB0RF0GQqWJGVr`, `stability=0.35`, `style=0.38`, `speed=1.05`) geçilir. Sıkı loop kesimi olarak son kelime bitiminden sonraki boşluk en fazla **`0.35 sn` (`21 kare @ 60 FPS`)** tutulur.
- **Zorunlu Google Sheets Kredi & Üretim Takibi (`ELEVENLABS_TRACKER_SHEET_ID`):** Her video render'ı tamamlandığında (`--dry-run` hariç, Google Drive kapalı kalsa bile) `scripts/track_credits_sheet.py` (otomatik olarak `scripts/build_video.py` içinden veya `--no-sheet-sync` verilmediği sürece) `Özet_Bakiye` ve `Üretim_Logu` sekmelerini canlı `/v1/user/subscription` verileriyle günceller; çıktı sonrası kullanıcıya güncel kalan eski/ana kredi durumu buradan da doğrulanarak bildirilir.
- **İsteğe Bağlı Kendi Sesinle Kayıt Modu (`ses.m4a` + PDF):** `--pdf` ile `okuma_rehberi.pdf` üretilir; bölüm klasörüne `ses.m4a` / `ses.wav` bırakıldığında (veya `--audio <yol>` verildiğinde) `clean_retakes.py` + `faster-whisper` TTS'i atlayıp sesi temizler (`0.55s → 0.20s`, retake kesim, `-14 LUFS`) ve aynı V5 zaman çizelgesine oturtur.

## 1. Kesin Kurallar ve Teslimat Yapısı

1. **Sosyal Medyaya Otomatik Yükleme YASAK:** Tarayıcı otomasyonu (`browser subagent`), YouTube Studio veya Instagram girişi kesinlikle kurulmaz/çalıştırılmaz.
2. **Video Başlığıyla Klasörleme ve Dosya İsimlendirme (`./output/shorts/<YouTube Başlığı>/`):**
   - Her yeni Shorts videosu için `--output-subdir shorts` ile yerel **`./output/shorts/<YouTube Başlığı>/`** dizini altında doğrudan **videonun YouTube başlığıyla bir alt klasör** açılır.
   - Google Drive yüklemesi ve önbellek senkronizasyonu varsayılan olarak **kapalıdır** (yalnızca kullanıcı açıkça isterse `--upload-drive` ile yüklenir).
   - **Klasör İçindeki Zorunlu Dosyalar:**
     1. **`<YouTube Başlığı>.mp4`:** Video dosyasının adı doğrudan YouTube başlığı olur (dosya adı güvenliği için `: / \ * ? " < > |` karakterleri temizlenir; Shorts varsayılan kalite ayarı `--crf 21 --audio-bitrate 128k`).
     2. **`thumbnail.png`:** Remotion `<Still id="MechThumbnail">` bileşeni (`src/scenes/ThumbnailView.tsx`) ile `1080×1920` boyutunda üretilen yüksek kontrastlı yakın plan mekanik kapak görseli (küçük alt yazı/rozet yok, en fazla 3 kelimelik dev başlık).
     3. **`aciklama.txt`:** İçinde hiçbir `===` başlığı veya ek meta etiket bulunmayan, **doğrudan kopyala-yapıştır yapılmaya hazır** kısa açıklama + etiketler.
     4. *(Opsiyonel insan sesi kayıt modu)* **`okuma_rehberi.pdf`**: `--pdf` bayrağıyla üretilen, `/` (kısa nefes), `//` (kritik es) ve **kalın** vurgu işaretli tek sayfalık A4 teleprompter belgesi.
3. **Tekrar Engeli (`./data/topics_history.json`):** Yeni video üretmeden önce `covered_topics` kontrol edilir; işlenen bir `slug` ve aynı mekanik olay tekrar üretilmez.
4. **Stok Görüntü YASAK:** Tüm görseller ve kapak görselleri `src/` altında React + SVG/Canvas ile gerçek matematiksel/fiziksel modellerden çizilir (`PureTechWetBeltScene`, `DualMassFlywheelScene`, `OverfillOilFoamScene`, `TurboStopScene`, `TorsenScene` vb.).

## 2. V5 Konu, Başlık ve Senaryo Kuralları (25–32 sn / 65–80 Kelime)

1. **Genel Sürücü Konularını YASAKLA — Somut Marka / Motor / Şanzıman / Kronik Arıza Kilidi:**
   - *"Rölantide titreme"*, *"Yokuş aşağı boşa almak"*, *"Turbo hemen stop edilirse"* gibi genel geçer, marka/motor kodu içermeyen konular **YASAKTIR**.
   - Her yeni V5 Short, Türkiye pazarında yüksek arama ve tartışma hacmine sahip **somut bir marka, motor kodu, şanzıman kodu veya kronik arıza** üzerine kurulmak zorundadır:
     - Örnekler: `1.2 PureTech ıslak triger`, `DSG DQ200 mekatronik`, `1.3 TCe vs 1.5 TSI`, `1.5 dCi enjektör`, `1.6 Multijet DPF/EGR`, `BMW N47 zincir`, `Mazda Skyactiv-G 14:1`, `CVT çelik kayış`.
   - Başlık (`title`, `youtube_title`) ve ilk saniye (`segments[0]`) mutlaka **spesifik motor/parça adını ve net bir çatışma/risk unsurunu** içermelidir (`pipeline_version: "v5"` / `"v5.1"` için `scripts/generate_script.py` bunu otomatik doğrular).
   - **Ders/Tanım Başlıkları YASAK:** **"Nedir"**, **"Ne Anlama Gelir"**, **"Nasıl Çalışır"** gibi ders/tanım başlıkları **KESİNLİKLE YASAKTIR**. Tüm başlıklar (`title` / `youtube_title`) risk, masraf veya çatışma odağında **"Ne Olur?"** veya **"Gerçeği"** kalıbıyla kurulmak zorundadır.
2. **Kesin Süre ve Kelime Kilidi (`25–32 sn`, `65–80 konuşma kelimesi`):**
   - Tüm V5 Shorts senaryoları **25–32 saniye** ve maksimum **65–80 konuşma kelimesi (`MAX_V5_TTS_WORDS = 80`)** uzunluğunda yazılır (`scripts/generate_script.py` 80 kelime üstünü reddeder; `scripts/tts.py` 32.5 sn üstünde uyarı verir). Gereksiz dolgu cümlesi YASAKTIR.
3. **V5 3 Perdeli Retention & Yorum Kapanışı Akışı:**
   - **`0:00 – 0:02` (`hook` / Sert Kanca ve Çatışma):** Ders anlatır gibi giriş YASAK. İzleyiciyi ilk 2 saniyede kilitleyen keskin bir iddia, cüzdan acısı veya sanayi mitini yıkan cümleyle aç (ör. *"1.2 PureTech motoru 80 binde kilitleyen şey yağ değil, yağın içindeki o kayış!"*).
   - **`0:02 – 0:21` (Somut Mühendislik Kanıtı):** Tek bir net fiziksel mekanizma + en az **1 sert sayısal veri** (sıcaklık, basınç, km, masraf/parça kırılımı; ör. `110°C sıcak yağ`, `0 bar basınç`, `100.000 TL sandık motor faturası`).
   - **`0:21 – 0:28+` (`comment_cta` / Zorunlu Yorum Tetikleyici Kapanış):** *"Artık biliyorsun"*, *"Takipte kal"*, *"Beğenmeyi unutma"* gibi pasif kapanışlar **YASAKTIR**. Videoyu mutlaka araç sahiplerini taraf seçmeye veya kendi kilometre/sanayi tecrübesini yazmaya zorlayan keskin bir soruyla/meydan okumayla bitir (ör. *"Peki 1.2 PureTech'le 150 bini sorunsuz deviren var mı? Kilometreni ve sanayi tecrübeni yoruma yaz!"*).
4. **Duygu, Tonlama ve Es Noktalaması (`scripts/generate_script.py` & `scripts/tts.py`):**
   - Merak ve yorum sorularında **`?`**, sert uyarılarda **`!`**, nefes boşluklarında **`...`**, kırılma anlarında **`—`** kullanılır; `tokenize_and_align` bunları TTS metnine korur.
   - **ElevenLabs Varsayılanları (`eleven_multilingual_v2`):** `stability=0.35`, `similarity_boost=0.80`, `style=0.38`, `use_speaker_boost=True`, `speed=1.05` (sıralı istek, `edge-tts` sessiz fallback kapalı).

## 3. V5 Görsel Şablonu, Tam Ekran Mekanik ve Altyazı Kuralları

1. **Alt Bilgi Kutularını Kaldır & Ana Mekaniği %65–75 Büyüt (`src/scenes/`):**
   - Telefon ekranında okunmayan küçük alt bilgi panelleri (`y=1045` kutuları) ve gereksiz ince çerçeveli etiketler **KONMAZ**.
   - 2D mekanik kesit animasyonu dikey `1080×1920` ekranın **%65–75'ini** kaplayacak büyüklükte çizilir; kalın çizgiler (`strokeWidth >= 6`) ve yüksek kontrastlı renk paleti kullanılır: arıza/kritik parçalarda **parlak kırmızı (`#FF2A2A`)**, sıcaklık/uyarı vurgularında **amber/sarı (`#FFB800`)**.
2. **İlk 2 Saniye Görsel Şok (`EpisodeComposition.tsx` & `CalloutBadge.tsx`):**
   - `0. kare`den itibaren statik giriş YASAK: arıza/kritik noktaya hızlı dinamik zoom (*pattern interrupt*), ekran çevresinde kırmızı (`#FF2A2A`) uyarı nabzı ve üst-orta güvenli alanda (`topPx = 132`) dev puntolu (`72px`) **2–4 kelimelik** yüksek kontrastlı başlık çıkar (`CalloutBadge`).
   - Küçük ikinci `stat_badge` alt kutusu V5'te gizlenir ki sahne kalabalıklaşmasın.
3. **Büyük, Renk Vurgulu 2–3 Kelimelik Dinamik Altyazılar (`src/components/DynamicSubtitles.tsx`):**
   - Alt-orta güvenli bölgede (`top: 1340`, YouTube Shorts alt arayüz butonlarının üstünde) tek seferde en fazla **2–3 kelime** gösteren büyük, kalın (`56px`, `fontWeight: 900`), yüksek kontrastlı altyazı gösterilir.
   - Noktalama işaretleri yalnızca görsel metinden temizlenir; tek kalan son kelime (*orphan word*) bir önceki bloğa birleştirilir; kutu `width: fit-content` ile oturur.
   - Arıza/tehlike kelimeleri **`#FF2A2A`** (parlak kırmızı), motor kodları, sayılar ve yorum CTA kelimeleri **`#FFB800`** (parlak amber/sarı) ile vurgulanır.
4. **Yakın Plan 3 Kelimelik Kapak (`src/scenes/ThumbnailView.tsx`):**
   - Dikey `9:16` kapaklarda küçük alt yazılar ve sarı rozet **KALDIRILIR**. Yüksek kontrastlı yakın plan mekanik detay büyütülerek (`scale(1.24)`) ve en fazla **3 kelimelik** dev başlık (`96px`) ile üretilir (`scripts/generate_script.py` `headline` kelime sayısını <= 3 olarak doğrular).
5. **Türkçe Otomotiv Telaffuz Sözlüğü & Altyazı Koruması (`scripts/tr_phonetics.py` & `scripts/tts.py`):**
   - ElevenLabs'e gönderilmeden önce `normalize_automotive_tts_text()` ön işleme katmanı çalışır:
     - **Motor hacimleri (nokta okunmadan):** `0.9` → `sıfır dokuz`, `1.0` → `bir sıfır`, `1.2` → `bir iki`, `1.3` → `bir üç`, `1.4` → `bir dört`, `1.5` → `bir beş`, `1.6` → `bir altı`, `1.8` → `bir sekiz`, `2.0` → `iki sıfır` (`3.8 bar` / `14:1` gibi fiziksel büyüklükler ise doğal `üç virgül sekiz bar`, `on dörde bir` okunur).
     - **Marka & teknik kısaltmalar:** `PureTech` → `Pürtek`, `TSI` → `Te Se İ`, `TCe` → `Te Ce E`, `DSG` → `De Se Ge`, `DQ200` → `De Ku iki yüz`, `EDC` → `E De Ce`, `EAT8` → `E A Te sekiz`, `CVT` → `Ce Ve Te`, `DCT` → `De Ce Te`, `DPF` → `De Pe Fe`, `EGR` → `E Ge Re`, `ABS` → `A Be Se`, `ATF` → `A Te Fe`, `dCi` → `De Ce İ`, `Multijet` → `Maltijet`, `Skyactiv` → `Skayaktiv`, `0W-20` → `sıfır ve yirmi`, `5W-30` → `beş ve otuz`, `5W-40` → `beş ve kırk`, `10W-40` → `on ve kırk`, `RPM` → `devir`, `kW` → `kilovat`, `HP` → `beygir`, `°C` → `derece`.
     - **Para/km değerleri:** `100.000 TL` → `yüz bin lira`, `80.000 km` → `seksen bin kilometre`, `90 binde` → `doksan binde`.
   - **Kritik Display-vs-Spoken Eşlemesi:** ElevenLabs zaman damgaları fonetik metne göre gelir ama `align_spoken_events_to_display_tokens` sayesinde ekrandaki altyazılarda **asla** `"bir iki Pürtek"` veya `"Te Se İ"` görünmez; daima orijinal yazılış (`1.2`, `PureTech`, `TSI`, `100.000`, `TL`) görünür.
6. **Kalıcı YouTube Shorts UI Güvenli Alan Kilidi:** Tüm V5.1 sahne ve bileşenlerinde sağ kenardan en az **`%16`**, alttan en az **`%18`** arayüz boşluğu korunur.

## 4. Dinamik Kamera Rig'i (`DynamicCameraRig`), Ses Miksajı ve Arıza Durumu Kilidi

1. **Faz Bazlı Kamera Hareketi (`src/components/DynamicCameraRig.tsx`, `src/components/ImpactCalloutCard.tsx`):**
   - **0:00 – 0:03 (Hook Zoom) & 0:03 – 0:14 (Orta Faz Akışı):** İlk 3 saniyede `scale: 1.0 → 1.14` belirgin yakınlaşma, devamında orta fazda `1.14 → 1.20` akıcı kadraj hareketi ile ilk 14 saniye canlı tutulur.
   - **Arıza / Kritik An (Fault Impact):** `callout_tone === 'danger'` / kritik sahnede hedefe smooth zoom (`scale: 1.25–1.38` + `translateX/Y`) + `0.25 sn` (`15 kare`) kontrollü mikro sarsıntı + `sfx_alert_hit.wav`.
   - **Maliyet / Etki Kesiti (`ImpactCalloutCard`):** Yüksek masraf/sayı (`100.000 TL`, `0 BAR`, `80.000 KM`) geçtiğinde `1.5–2.0 sn` yüksek kontrastlı vurgu kartı girer (sağdan >= %16, alttan >= %18 güvenli alanda).
   - **Kapanış Kilidi (State Lock):** Arıza gerçekleştikten sonra kapanış yorumu sorulurken sahne ASLA başlangıçtaki normal/sağlıklı değerlere (`3.8 BAR` gibi) veya uzak kadraja geri dönmez; arıza durumunu koruyarak biter (`state_lock`).
2. **V5.1 Arka Plan Müziği + Mekanik SFX Miksajı (`public/audio/` & `EpisodeComposition.tsx`):**
   - `scripts/generate_sfx.py` (`ensure_v51_audio_assets`) harici indirme olmadan 4 sentetik varlık üretir: `bg_tension_loop.wav` (düşük frekanslı dark pulse), `sfx_whoosh.wav` (geçiş), `sfx_alert_hit.wav` (arıza bas darbesi), `sfx_tick_mech.wav` (ilk 2 sn mekanik tık).
   - Anlatıcı sesi `0 dB` (`volume={1.0}`) önde kalır; arka plan ritmi `-22 dB` ila `-24 dB` (`volume={0.08}`, başlangıç `0.3 sn` fade-in, bitiş `0.5 sn` fade-out); mekanik SFX'ler yalnızca faz/arıza geçişlerinde `-12 dB` ila `-15 dB` (`volume=0.18..0.24`) seviyesinde tetiklenir.

## 5. Zorunlu Render Öncesi Görsel Doğrulama ve Üretim Komutları

Windows ortamında proje sanal ortamı (`.\.venv\Scripts\python.exe`) ve yerel Node (`.tools\node\npx.cmd`) kullanılır.

1. **Sıfır Kredili Dry-Run Kontrolü (TTS Kredisi Harcamaz):**
   ```powershell
   .\.venv\Scripts\python.exe scripts\generate_script.py --spec data\episodes\<slug>.json
   .\.venv\Scripts\python.exe scripts\tts.py --dry-run --no-drive-cache --max-credits 5200
   ```
2. **Zorunlu Görsel Doğrulama (MP4 Render Öncesi):**
   - `npx.cmd remotion still src/index.ts MechShorts ... --frame=0 --gl=angle` (`f0.png`), orta aksiyon karesi (`fmid.png`) ve `MechThumbnail` (`thumb.png`) karelerini üretip `read_file` ile görsel olarak doğrula.
3. **Tam Yerel Üretim (`output/shorts/`, `CRF 21`, `AAC 128k`):**
   ```powershell
   .\.venv\Scripts\python.exe scripts\build_video.py --spec data\episodes\<slug>.json --output-subdir shorts --crf 21 --audio-bitrate 128k
   ```
   - Kredi harcamadan mevcut sesi yeniden renderlamak için `--skip-tts`; insan sesi (`ses.m4a`) için `--audio <ses.m4a>` (ve teleprompter için `--pdf`).
4. **Çıktı Doğrulama:** `ffprobe` ile `1080×1920`, `60 fps`, `h264 + aac`; `./output/shorts/<YouTube Başlığı>/` altında `<YouTube Başlığı>.mp4`, `thumbnail.png` ve `aciklama.txt` dosyalarının eksiksiz bulunduğunu doğrula.

## 6. 16:9 Uzun Video (Belgesel) Kuralları ve Zorunlu Kanca (Hook) Sırası

Bundan sonraki tüm **16:9 yatay uzun videolarda (`1920×1080 @ 60 FPS`, `MechLongDoc`)** aşağıdaki yapı ve kanca sırası kalıcı olarak zorunludur:

1. **Zorunlu 0:00 – 0:08 Kanca & Tanıtım Yapısı (Selamlama İlk 5 Saniyede YASAK):**
   - **0:00 – 0:05 arası (Sert Mühendislik Kancası — `segments[0]`, `phase: "hook"`):** Videoya **asla** selamlama (*"Merhaba, hoş geldiniz..."*) veya kendini tanıtma cümlesiyle başlama. İlk 5 saniyede izleyiciyi kilitleyen sert bir teknik soru, karşıt görüş veya arıza/mühendislik kancası ver.
   - **0:05 – 0:08 arası (Kısa Tanıtım + Konuya Bağlantı — `segments[1]`, `phase: "intro"`):** Kancadan hemen sonra kısa tanıtım cümlesini (*"Ben Ahmet, makine mühendisi adayıyım..."*) yerleştir ve ana teknik bölümlere bağla.
   - *(Tamamlanmış olan `motor-sanziman-sessiz-ariza-anatomisi-uzun` bölümü eski yapıyla tamamlanmıştır ve TEKRAR RENDER ALINMAZ; bu kural yalnızca bundan sonra üretilecek yeni `16:9` videolarda geçerlidir. `scripts/generate_script.py` yeni `16:9` senaryolarda bu sırayı otomatik doğrular.)*
2. **Parça Bazlı Ses Sentezi, Sıralı İstek ve Önbellek:**
   - Metin bölüm/sahne bazında `700–850` karakterlik parçalara bölünür; `(tts_text + voice_id + model_id + voice_settings)` SHA-256 hash'i ile `cache/<slug>/part_XX_<hash>.wav/.json` olarak saklanır.
   - ElevenLabs çağrıları `1.5 saniye` aralıklı **sıralı** atılır (`edge-tts` sessiz fallback kapalıdır). Başlamadan önce `--dry-run` ile toplam maliyet (`<= 5.200 kredi`) ve tek kare önizleme doğrulanır.
3. **Altyazı ve Teslimat:**
   - `16:9` kompozisyonda gömülü Shorts altyazısı (`DynamicSubtitles`) kapalıdır (`disable_burned_subtitles: true`); yerine `./output/<YouTube Başlığı>/subtitles.srt` üretilir ve Drive senkronizasyonu varsayılan olarak kapalı tutulur.
