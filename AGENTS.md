# Mech-Shorts Agent Instructions

Bu depo, otomotiv ve makine mühendisliği konuları için **Remotion + React/SVG** ve **ElevenLabs / Whisper** tabanlı otonom video üretim hattıdır (**9:16 V4 YouTube Shorts** + **16:9 Uzun Belgesel**).

- **Ana Skill Dosyası:** [.agents/skills/mech-shorts/SKILL.md](.agents/skills/mech-shorts/SKILL.md) (ve `.agent/skills/mech-shorts/SKILL.md`)
- Yeni bir video üretmeden, senaryo yazmadan veya `16:9` belgesel oluşturmadan önce `SKILL.md` dosyasını mutlaka okuyun ve şu kurallara uyun:
  1. `data/topics_history.json` tekrar kontrolünü atlamayın.
  2. `16:9` uzun videolarda `0:00–0:05` sert mühendislik kancası → `0:05–0:08` kısa tanıtım sırasını koruyun.
  3. Final MP4 render öncesi `remotion still` ile görsel kare doğrulaması yapın.
  4. API anahtarlarını ve `.env` dosyasını asla repoya işlemeyin.
