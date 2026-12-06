---
name: mech-shorts
description: Autonomous mechanical & automotive YouTube Shorts (9:16, 1080x1920, 60fps, 25-28s) V4 "Sürücü Merakı + Mekanik Gerçek" pipeline with giant callout badges, 2-3 word subtitles, -22 dB synthetic SFX, 0.7s seamless loop tail, thumbnail generator, ElevenLabs Turkish voice clone (plus optional human ses.m4a + clean_retakes + PDF teleprompter), and local ./output/<YouTube Title>/ delivery.
---
# Mech-Shorts (V4) — "Sürücü Merakı + Mekanik Gerçek" YouTube Shorts Hattı

Bu skill, YouTube Shorts (**9:16 dikey, 1080×1920, 60 FPS, kesin olarak 25–28 saniye**) için **"Sürücü Merakı + Mekanik Gerçek"** formatında yüksek izlenmeli dikey videolar, `-22 dB` mekanik ses efektleri (`SFX`), `1080×1920` kapak görseli (`Thumbnail`) ve kelime bazlı senkronize Türkçe seslendirme üreten V4 otomasyon hattını yönetir.

- **Birincil Seslendirme:** `.env` üzerinden **ElevenLabs klon ses** (`eleven_multilingual_v2`, `edge-tts` fallback).
- **İsteğe Bağlı Kendi Sesinle Kayıt Modu (`ses.m4a` + PDF):** `--pdf` ile `./output/<YouTube Başlığı>/okuma_rehberi.pdf` üretilir; bölüm klasörüne `ses.m4a` / `ses.wav` bırakıldığında (veya `--audio <yol>` verildiğinde) `clean_retakes.py` + `faster-whisper` TTS'i atlayıp sesi temizler (`0.55s → 0.20s`, retake kesim, `-14 LUFS`) ve aynı V4 zaman çizelgesine (`CalloutBadge`, `-22 dB SFX`, `0.7 sn` loop) oturtur.

## 1. Kesin Kurallar ve Teslimat Yapısı

1. **Sosyal Medyaya Otomatik Yükleme YASAK:** Tarayıcı otomasyonu (`browser subagent`), YouTube Studio veya Instagram girişi kesinlikle kurulmaz/çalıştırılmaz.
2. **Video Başlığıyla Klasörleme ve Dosya İsimlendirme (`./output/<YouTube Başlığı>/`):**
   - Her yeni video için yerel **`./output/<YouTube Başlığı>/`** dizini altında doğrudan **videonun YouTube başlığıyla bir alt klasör** açılır.
   - Google Drive yüklemesi varsayılan olarak **kapalıdır** (yalnızca kullanıcı açıkça isterse `--upload-drive` ile `anti/` altına yüklenir).
   - **Klasör İçindeki Zorunlu Dosyalar:**
     1. **`<YouTube Başlığı>.mp4`:** Video dosyasının adı doğrudan YouTube başlığı olur (dosya adı güvenliği için `: / \ * ? " < > |` karakterleri temizlenir).
     2. **`thumbnail.png`:** Remotion `<Still id="MechThumbnail">` bileşeni (`src/scenes/ThumbnailView.tsx`) ile `1080×1920` boyutunda üretilen yüksek kontrastlı mekanik kapak görseli.
     3. **`aciklama.txt`:** İçinde hiçbir `===` başlığı veya ek meta etiket bulunmayan, **doğrudan kopyala-yapıştır yapılmaya hazır** kısa açıklama + etiketler.
     4. *(Opsiyonel insan sesi kayıt modu)* **`okuma_rehberi.pdf`**: `--pdf` bayrağıyla üretilen, `/` (kısa nefes), `//` (kritik es) ve **kalın** vurgu işaretli tek sayfalık A4 teleprompter belgesi.
3. **Tekrar Engeli (`./data/topics_history.json`):** Yeni video üretmeden önce `covered_topics` kontrol edilir; işlenen bir `slug` tekrar üretilmez.
4. **Stok Görüntü YASAK:** Tüm görseller ve kapak görselleri `src/` altında React + SVG/Canvas ile gerçek matematiksel/fiziksel modellerden çizilir (`TurboStopScene`, `IdleRpmScene`, `ExhaustWaterScene`, `OilViscosityScene`, `CoastNeutralScene`, `ColdStartScene`, `SynchromeshScene`, `PlanetaryScene`, `DesmodromicScene`, `TorsenScene`, `WankelScene`, `GenericMechScene`).

## 2. V4 Senaryo, Süre Kilidi ve Kitle Filtresi (25–28 sn / 65–75 Kelime)

1. **Kesin Süre ve Kelime Kilidi (`25–28 sn`, maks. `65–75 kelime`):**
   - Tüm Shorts senaryoları kesin olarak **25–28 saniye** ve maksimum **65–75 konuşma kelimesi (`total_tts_words <= 75`)** uzunluğunda yazılır (`scripts/generate_script.py` 75 kelime üstünü reddeder; `scripts/tts.py` 28.5 sn üstünde uyarı verir).
   - **30 saniyeyi aşan uzun akademik anlatımlar YASAKTIR.**
2. **Konu Seçimi (Kitle Filtresi — Sürücü Merakı + Mekanik Gerçek):**
   - Niş mühendislik denklemleri, akademik formül türetmeleri ve soyut teori dersleri yerine doğrudan **araç sahiplerinin günlük meraklarına ve arıza korkularına** odaklanılır.
   - Örnek konu çizgisi:
     - *"Devir saati neden 800'de durur?"*
     - *"Egzozdan su damlıyorsa motor mu bitiyor?"*
     - *"5W-30 yağdaki sayılar ne anlama gelir?"*
     - *"Soğuk motoru bekletmek zararlı mı?"*
     - *"Senkromeç halkası dişlileri nasıl eşitler?"*
3. **3 Perdeli Kanca Akışı:**
   - **`0–3 sn` (`hook` / Kanca):** Selamlama veya giriş cümlesi OLMADAN doğrudan soruyu ya da ezber bozan mekanik gerçeği vur.
   - **`3–22 sn` (`mechanism` / Mekanizma + Tek Somut Sayı):** Parçanın nasıl çalıştığını sade Türkçeyle anlat ve akılda kalan **tek bir çarpıcı fiziksel sayı** ver (ör. *"saniyede 13 krank turu"*, *"dakikada 200.000 devir"*, *"-30 derecede akış"*). Aynı sahnede birden fazla karmaşık formül gösterme.
   - **`22–27 sn` (`decision` / Pratik Karar):** İzleyiciye net aksiyon ver (*"Ne zaman normaldir, ne zaman vakit kaybetmeden servise gitmelisin?"*).
4. **Duygu, Tonlama ve Es Noktalaması Zorunluluğu (`scripts/generate_script.py` & `scripts/tts.py`):**
   - Seslendirmenin düz/monoton okumasını engellemek için senaryolar **yalnızca düz nokta (`.`) ve virgülle (`,`) yazılmaz**.
   - **Kanca ve merak sorularında:** Merak tonu için **`?`** kullanılır.
   - **Kritik teknik uyarılarda:** Belgesel vurgusu için **`!`** kullanılır.
   - **Vurgu öncesi nefes boşluklarında (es):** **`...`** kullanılır.
   - **Sert mekanik geçiş ve kırılmalarda:** **`—`** kullanılır.
   - `generate_script.py` (`normalize_for_tts` / `tokenize_and_align`) bu işaretleri (`?`, `!`, `...`, `—`) `tts_text` içinde kesinlikle silmez ve ElevenLabs'e olduğu gibi iletir.
   - **ElevenLabs Ses Ayarları (`eleven_multilingual_v2`):** `stability=0.35`, `similarity_boost=0.80`, `style=0.38`, `use_speaker_boost=True`, `speed=1.05` varsayılanlarına kilitlidir ve `ELEVENLABS_*` ortam değişkenleri veya `tts.py` CLI parametreleriyle (`--stability`, `--similarity-boost`, `--style`, `--speaker-boost` / `--no-speaker-boost`, `--speed`) ayarlanabilir.

## 3. V4 Görsel Şablon, Dev Vurgu Etiketleri ve Altyazı Kuralları

1. **Temiz Koyu Stüdyo ve Merkez Kesit (`EpisodeComposition.tsx`, `BlueprintGrid.tsx`):**
   - Koyu mat stüdyo arka planı (`#0D1117` + sade ızgara) ve merkezdeki temiz prosedürel/3D görünümlü mekanik kesit animasyonu korunur.
   - Gereksiz alt açıklama kutuları, uydurma yüzde çubukları ve küçük teknik yazılar konmaz.
2. **Dev Vurgu Etiketleri (`src/components/CalloutBadge.tsx`):**
   - Her **3–5 saniyelik** sahne veya kritik eylem geçişinde (`timeline.callouts` ← segment `callout` / `callout_tone` / `stat_badge` ve cue `callout` alanları), o an anlatılan kritik aksiyonu özetleyen **2–3 kelimelik BÜYÜK HARF, yüksek kontrastlı dev vurgu etiketi (`54px`)** çıkar (`HAVA + YAKIT DOLAR`, `GÜCÜN TAMAMI BURADA`, `SERVİSE GÖSTER`).
   - Mobilde yarım saniyede okunacak kadar büyük ve nettir; isteğe bağlı olarak o sahnenin **tek somut sayısal rozeti** (`stat_badge`, ör. `13 TUR/SN`) etiketin yanında gösterilir.
3. **2–3 Kelimelik Dinamik Altyazılar ve Noktalama Temizliği (`src/components/DynamicSubtitles.tsx`):**
   - TTS sesine dokunmadan yalnızca ekrandaki görsel altyazı metninden gereksiz noktalama ve prosodi işaretleri (`;`, satır/kelime sonu `,`, `:`, cümle sonu `.`, `...`, `…`, `—`) temizlenir (sayısal ifadeler `3.33:1`, `5W-30`, `200.000`, `?`, `!` korunur).
   - Kelimeler **2–3 kelimelik** dengeli bloklar halinde gruplanır (`minWordsPerPage={2}`, `maxWordsPerPage={3}`); tek kalan son kelimeler (*orphan word*) mutlaka bir önceki bloğa birleştirilir.
   - Altyazı arka plan kutusu **`width: fit-content`** ile metne tam oturur.
4. **Kinematik Bağlantı ve Çıplak Kısaltma Yasağı:**
   - Mekanik parçalar tek ana faz açısı (`theta`) üzerinden fiziksel 0 px temas/eksenel kenetlenme ile hareket eder; çakışma/içinden geçme olmaz.
   - `PRONUNCIATION_MAP` (`scripts/generate_script.py`) tüm otomotiv ve mühendislik kısaltmalarını Türkçe okunuşa çevirir (`5W-30` → `beş ve otuz`, `RPM` → `devir`, `ECU` → `motor beyni`, `±0.01 mm` → `artı eksi sıfır virgül sıfır bir milimetre`). `tts_text` içine çıplak yabancı kısaltma bırakılmaz.

## 4. -22 dB Mekanik SFX ve 0.7 sn Kusursuz Döngü Kapanışı

1. **Otomatik Mekanik SFX Katmanı (`-22 dB`, `volume={0.08}`):**
   - `scripts/generate_sfx.py` harici dosya bağımlılığı olmadan `public/sfx/` altında **`lock.wav`** (tok mekanik kilit/klik) ve **`whoosh_mech.wav`** (yumuşak sahne geçişi) dosyalarını sentezler.
   - `scripts/tts.py` ve `EpisodeComposition.tsx` her **yeni sahne geçişine (`whoosh_mech.wav`)** ve her **vurgu etiketi / mekanik kilitleme girişine (`lock.wav`)** `volume={0.08}` (`~ -22 dB`) seviyesinde `<Audio>` katmanı ekler (aynı karede çakışan olaylar 3 kare penceresinde tekilleştirilir).
2. **Kusursuz Döngü Kapanışı (`0.7 sn` / `42 Kare @ 60 FPS`):**
   - Son kelime ve ses bitiminden sonra kompozisyon süresine **`0.7 saniye` (`42 kare`)** eklenir (`tts.py`, `src/utils/loopTail.ts`, `src/Root.tsx`).
   - Bu son 42 karede mekanik parçalar ve kamera yumuşak *ease-in-out* geçişiyle `0. kare` konumuna pürüzsüz geri döner.

## 5. Zorunlu Render Öncesi Görsel Doğrulama ve Üretim Komutları

Windows ortamında proje sanal ortamı (`.\.venv\Scripts\python.exe`) ve yerel Node (`.tools\node\npx.cmd`) kullanılır (`build_video.py` `.tools\node` dizinini otomatik ekler); Linux/macOS'ta doğrudan `python3` ve `npx` çalışır.

1. **Varsayılan V4 Üretim (ElevenLabs Klon Ses):**
   ```powershell
   .\.venv\Scripts\python.exe scripts\generate_script.py --spec data\episodes\<slug>.json
   .\.venv\Scripts\python.exe scripts\tts.py
   ```
   *(Mevcut ElevenLabs ses/zaman damgalarını API kotası harcamadan güncel V4 loop/callout/SFX zaman çizelgesiyle yeniden paketlemek için `--retime-only` kullanılabilir.)*

2. **İsteğe Bağlı Kendi Sesinle Kayıt + PDF Okuma Rehberi:**
   ```powershell
   # Tek sayfalık okuma_rehberi.pdf üret (output/<YouTube Başlığı>/ içine)
   .\.venv\Scripts\python.exe scripts\generate_script.py --spec data\episodes\<slug>.json --pdf

   # Kullanıcı ses.m4a / ses.wav eklediğinde (veya --audio ile verildiğinde) TTS otomatik atlanır:
   .\.venv\Scripts\python.exe scripts\tts.py --audio <ses.m4a>
   ```
   - `clean_retakes.py` (`0.55s → 0.20s`, tekrar kesme, `-14 LUFS`) ve `faster-whisper` hizalaması çalışarak aynı `CalloutBadge`, `-22 dB SFX`, `DynamicSubtitles` ve `0.7 sn` loop zaman çizelgesini kurar (ElevenLabs'e zorlamak için `--force-tts` verilebilir).

3. **Zorunlu Görsel Doğrulama (Render Öncesi):**
   - Final `.mp4` render'ını başlatmadan önce `npx remotion still` (Windows: `npx.cmd remotion still`) ile kritik kareleri (`MechShorts`: Dev Vurgu Etiketi girişi, mekanik kesit fazları, loop son karesi vs `0. kare`; ve `MechThumbnail` kapağını) çıkarıp `read_file` ile gözle kontrol et.

4. **Tek Komutla Tam Üretim, Thumbnail ve Yerel Klasör (`./output/<YouTube Başlığı>/`) Teslimi:**
   ```powershell
   .\.venv\Scripts\python.exe scripts\build_video.py --spec data\episodes\<slug>.json
   ```
   - İnsan sesi ile tek komut: `--audio <ses.m4a>` (veya bölüm klasörüne `ses.m4a` koyup çalıştır; `--pdf` okuma rehberi üretir)
   - Mevcut ses/senaryoyu tekrar TTS kredisi harcamadan renderlamak için: `--skip-tts`
   - İsteğe bağlı olarak Google Drive `anti/` klasörüne yüklemek için: `--upload-drive`

5. **Çıktı Doğrulama:** `ffprobe` ile `1080×1920`, `60 fps`, `h264 + aac`; `./output/<YouTube Başlığı>/` altında `<YouTube Başlığı>.mp4`, `thumbnail.png` ve `aciklama.txt` dosyalarının eksiksiz bulunduğunu doğrula.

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
