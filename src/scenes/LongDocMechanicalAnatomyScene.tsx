import React from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';
import {lerp} from '../utils/loopTail';

/**
 * Template Note (Legacy Completed Episode vs Future 16:9 Docs):
 * - Completed legacy episode `motor-sanziman-sessiz-ariza-anatomisi-uzun` keeps `ch0_giris_tanitim` unchanged (do NOT re-render).
 * - All NEW 16:9 documentary scenes must follow the permanent hook order:
 *   0:00-0:05 hard technical hook (no greeting/self-intro) -> 0:05-0:08 Ahmet brief intro card -> technical chapters.
 */
interface Props {
  episode: EpisodeData;
  overrideFrame?: number;
}

const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';
const SANS = 'Inter, system-ui, -apple-system, sans-serif';

interface ChapterMeta {
  num: string;
  title: string;
  metricLabel: string;
  metricHealthy: string;
  metricDanger: string;
  unitNote: string;
  goodTitle: string;
  goodLine: string;
  badTitle: string;
  badLine: string;
}

const CHAPTER_META: Record<string, ChapterMeta> = {
  ch0_giris_tanitim: {
    num: '00',
    title: 'AHMET · MAKİNE MÜHENDİSİ ADAYI',
    metricLabel: 'ANALİZ EDİLECEK KRİTİK SİSTEM SAYISI',
    metricHealthy: '5 SİSTEM',
    metricDanger: '5 SİSTEM',
    unitNote: 'MOTOR · TURBO · ATF · ENJEKTÖR · FREN',
    goodTitle: 'MÜHENDİSLİK BAKIŞIYLA BAKIM',
    goodLine: 'Arıza çıkmadan fiziksel sebebi çöz',
    badTitle: 'ARIZA LAMBASINI BEKLEMEK',
    badLine: 'Görünmeyen aşınma büyüyerek ilerler',
  },
  ch1_soguk_yaglama: {
    num: '01',
    title: 'SOĞUK ÇALIŞTIRMA & YAĞ FİLMİ',
    metricLabel: 'SINIR YAĞLAMA FİLM KALINLIĞI',
    metricHealthy: '4.5 µm',
    metricDanger: '0.8 µm',
    unitNote: 'YÜKSEK DEVİRDE FİLM KOPMASI',
    goodTitle: '30–40 SN RÖLANTİ + SAKİN KALKIŞ',
    goodLine: 'Yağ tüm kanallara eşit yayılır',
    badTitle: 'SOĞUKKEN ANİ YÜKSEK GAZ VERMEK',
    badLine: 'Soğuk segman metal yüzeyi çizer',
  },
  ch2_turbo_karbonlasma: {
    num: '02',
    title: 'TURBO MİLİ & 300 MİKRON KANAL',
    metricLabel: 'TURBO YATAK SICAKLIĞI',
    metricHealthy: '240°C',
    metricDanger: '900°C',
    unitNote: '300 MİKRON KANALDA KAVRULMA',
    goodTitle: 'DURMADAN 60 SN RÖLANTİ BEKLE',
    goodLine: 'Dönen yağ ısıyı şafttan alır',
    badTitle: 'GAZLAYIP ANİ KONTAK KAPATMA',
    badLine: 'Duran yağ katran olup kanalı tıkar',
  },
  ch3_atf_sanziman: {
    num: '03',
    title: 'OTOMATİK ŞANZIMAN ATF & VALF',
    metricLabel: 'ATF KİR & SOLENOİD SÜRTÜNMESİ',
    metricHealthy: 'TEMİZ ATF',
    metricDanger: '80 BİN KM',
    unitNote: 'HİDROLİK BEYİN MİKRO KANALI',
    goodTitle: '60–80 BİN KM ONAYLI ATF DEĞİŞİM',
    goodLine: 'Solenoid valfler pürüzsüz atar',
    badTitle: 'ÖMÜRLÜK SANIP DEĞİŞTİRMEMEK',
    badLine: 'Balata tozu valfi kilitler',
  },
  ch4_enjektor_2000bar: {
    num: '04',
    title: '2000 BAR COMMON-RAIL ENJEKTÖR',
    metricLabel: 'PÜSKÜRTME BASINCI & ATOMİZASYON',
    metricHealthy: '120 µm SİS',
    metricDanger: 'DAMLATMA!',
    unitNote: 'PİSTON TEPESİ TERMAL AŞIRI YÜK',
    goodTitle: 'TEMİZ YAKIT + FİLTRE BAKIMI',
    goodLine: 'Saç teli delikler temiz kalır',
    badTitle: 'SULU VEYA TORTULU UCUZ YAKIT',
    badLine: 'Çizilen iğne pistonu eritir',
  },
  ch5_termostat_ve_disk: {
    num: '05',
    title: 'TERMOSTAT KİLİDİ & DİSK EĞİLMESİ',
    metricLabel: 'BLOK / DİSK TERMAL ŞOK',
    metricHealthy: '90°C / 0mm',
    metricDanger: '116°C / 0.15mm',
    unitNote: 'KAPALI TERMOSTAT VE SOĞUK SU ŞOKU',
    goodTitle: 'ALT HORTUM TESTİ + 10 DK SOĞUT',
    goodLine: '90°C açılış + düzenli soğuma',
    badTitle: 'HARARETTE SÜRÜŞ + DİSKE SU',
    badLine: 'Conta yanar ve pedal titrer',
  },
  ch6_bakim_protokolu: {
    num: '06',
    title: 'MÜHENDİSLİK KORUMA PROTOKOLÜ',
    metricLabel: 'TÜM GÜÇ AKTARMA SİSTEM SAĞLIĞI',
    metricHealthy: '%100 UYUM',
    metricDanger: '%100 RİSK',
    unitNote: '5 KRİTİK KONTROL NOKTASI AKTİF',
    goodTitle: 'ÖNLEYİCİ MÜHENDİSLİK BAKIMI',
    goodLine: 'Motor, turbo ve şanzıman korunur',
    badTitle: 'BELİRTİLERİ GÖRMEZDEN GELMEK',
    badLine: 'Küçük masraf rektifiyeye döner',
  },
};

const CHAPTER_LIST = [
  {id: 'ch0_giris_tanitim', short: '00 · GİRİŞ (AHMET · MAKİNE MÜHENDİSİ ADAYI)'},
  {id: 'ch1_soguk_yaglama', short: '01 · SOĞUK ÇALIŞTIRMA VE YAĞ FİLMİ'},
  {id: 'ch2_turbo_karbonlasma', short: '02 · TURBO ŞAFTI VE 300µm KANAL'},
  {id: 'ch3_atf_sanziman', short: '03 · ŞANZIMAN ATF VE SOLENOİD VALF'},
  {id: 'ch4_enjektor_2000bar', short: '04 · 2000 BAR ENJEKTÖR VE PİSTON'},
  {id: 'ch5_termostat_ve_disk', short: '05 · TERMOSTAT VE FREN TERMAL ŞOK'},
  {id: 'ch6_bakim_protokolu', short: '06 · 5 MADDELİK KORUMA PROTOKOLÜ'},
];

export const LongDocMechanicalAnatomyScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const videoCfg = useVideoConfig();
  const fps = episode.video?.fps ?? videoCfg.fps ?? 60;
  const currentMs = (frame / fps) * 1000;

  const scenes = episode.timeline?.scenes ?? [];
  const activeIdxRaw = scenes.findIndex((s) => currentMs >= s.start_ms && currentMs < s.end_ms);
  const activeIdx = activeIdxRaw >= 0 ? activeIdxRaw : Math.max(0, scenes.length - 1);
  const activeScene = scenes[activeIdx];
  const activeId = activeScene?.id ?? 'ch1_soguk_yaglama';
  const meta = CHAPTER_META[activeId] ?? CHAPTER_META.ch1_soguk_yaglama;

  const scStart = activeScene?.start_frame ?? 0;
  const scEnd = Math.max(scStart + 60, activeScene?.end_frame ?? scStart + 1800);
  const localProgress = Math.min(1, Math.max(0, (frame - scStart) / (scEnd - scStart)));

  // Inside chapters 1..5: first 25% healthy baseline, middle 55% peak physical failure, final 20% mitigation
  const stressLevel =
    activeId === 'ch0_giris_tanitim'
      ? Math.min(1, 0.25 + localProgress * 0.75)
      : activeId === 'ch6_bakim_protokolu'
        ? Math.max(0.08, 0.9 - localProgress * 0.85)
        : localProgress < 0.25
          ? lerp(0.12, 0.4, localProgress / 0.25)
          : localProgress < 0.82
            ? lerp(0.4, 0.98, Math.min(1, (localProgress - 0.25) / 0.3))
            : lerp(0.98, 0.22, (localProgress - 0.82) / 0.18);

  const isCritical =
    activeId !== 'ch0_giris_tanitim' && activeId !== 'ch6_bakim_protokolu' && stressLevel >= 0.58;
  const accent = isCritical
    ? '#EF4444'
    : activeId === 'ch6_bakim_protokolu'
      ? '#34D399'
      : '#38BDF8';
  const phaseSec = frame / fps;
  const rotDeg = phaseSec * (isCritical ? 210 : 340);

  const radialBlades = (count: number, r: number) =>
    Array.from({length: count}, (_, i) => {
      const a = ((rotDeg + i * (360 / count)) * Math.PI) / 180;
      return {x2: Math.cos(a) * r, y2: Math.sin(a) * r};
    });

  return (
    <svg
      width={1920}
      height={1080}
      viewBox="0 0 1920 1080"
      style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}
    >
      {/* LEFT PANEL: Split 16:9 CAD Cutaway Chamber (x=56..1100, y=138..1018) */}
      <rect
        x={56}
        y={138}
        width={1044}
        height={880}
        rx={22}
        fill="#0B0F14"
        fillOpacity={0.94}
        stroke={accent}
        strokeWidth={3}
      />
      <text x={96} y={188} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={800}>
        BÖLÜM {meta.num} // {meta.title}
      </text>
      <line x1={96} y1={208} x2={1060} y2={208} stroke="#1E293B" strokeWidth={2} />

      {/* Dynamic Chapter CAD Artwork Centered at (578, 600) */}
      {activeId === 'ch0_giris_tanitim' && (
        <g transform="translate(578, 590)">
          <rect x={-420} y={-275} width={840} height={155} rx={20} fill="#111827" stroke="#00E5FF" strokeWidth={3.5} />
          <text x={0} y={-214} textAnchor="middle" fill="#38BDF8" fontFamily={MONO} fontSize={22} fontWeight={800}>
            HOŞ GELDİNİZ · TEKNİK ANALİZ SUNUMU
          </text>
          <text x={0} y={-158} textAnchor="middle" fill="#F8FAFC" fontFamily={SANS} fontSize={40} fontWeight={900}>
            AHMET · MAKİNE MÜHENDİSİ ADAYI
          </text>

          {[
            {x: -290, y: -25, t: '01 · SOĞUK YAĞ FİLMİ', s: '4.5 µm → 0.8 µm', c: '#38BDF8'},
            {x: 0, y: -25, t: '02 · TURBO KARBONU', s: '900°C · 300 µm Kanal', c: '#F97316'},
            {x: 290, y: -25, t: '03 · ŞANZIMAN ATF', s: '80.000 KM Valf', c: '#FBBF24'},
            {x: -155, y: 150, t: '04 · 2000 BAR ENJEKTÖR', s: '120 µm İğne', c: '#EF4444'},
            {x: 155, y: 150, t: '05 · TERMOSTAT & DİSK', s: '90°C · 0.15 mm', c: '#34D399'},
          ].map((card, i) => (
            <g key={`intro-c-${i}`} transform={`translate(${card.x}, ${card.y})`}>
              <rect x={-130} y={-64} width={260} height={128} rx={16} fill="#111827" stroke={card.c} strokeWidth={2.5} />
              <text x={0} y={-12} textAnchor="middle" fill={card.c} fontFamily={MONO} fontSize={17} fontWeight={900}>
                {card.t}
              </text>
              <text x={0} y={28} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={18} fontWeight={700}>
                {card.s}
              </text>
            </g>
          ))}
        </g>
      )}
      {activeId === 'ch1_soguk_yaglama' && (
        <g transform="translate(578, 590)">
          {/* Cylinder Wall & Piston Cutaway */}
          <rect x={-360} y={-250} width={340} height={470} rx={20} fill="#111827" stroke={accent} strokeWidth={4} />
          <text x={-190} y={-205} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={22} fontWeight={800}>
            PİSTON & GÖMLEK FİLMİ
          </text>
          {/* Oil film coating on walls */}
          <rect x={-330} y={-150} width={isCritical ? 5 : 16} height={310} fill={isCritical ? '#EF4444' : '#F59E0B'} />
          <rect x={-55} y={-150} width={isCritical ? 5 : 16} height={310} fill={isCritical ? '#EF4444' : '#F59E0B'} />
          {/* Reciprocating Piston */}
          <g transform={`translate(-190, ${Math.sin(phaseSec * 4.5) * 65})`}>
            <rect x={-110} y={-68} width={220} height={135} rx={12} fill="#334155" stroke="#94A3B8" strokeWidth={3} />
            <text x={0} y={8} textAnchor="middle" fill="#F8FAFC" fontFamily={MONO} fontSize={24} fontWeight={900}>
              {isCritical ? 'METAL SÜRTMESİ!' : 'YAĞ FİLMİ KORUR'}
            </text>
          </g>

          {/* Right side inside panel: Cam Lobe vs Boundary Layer Zoom */}
          <rect x={45} y={-250} width={350} height={470} rx={20} fill="#111827" stroke="#334155" strokeWidth={3} />
          <text x={220} y={-205} textAnchor="middle" fill="#FBBF24" fontFamily={MONO} fontSize={18} fontWeight={800}>
            EKSANTRİK KAM & YAĞ POMPASI
          </text>
          <g transform="translate(220, -25)">
            <circle cx={0} cy={0} r={96} fill="#1E293B" stroke="#64748B" strokeWidth={4} />
            {radialBlades(6, 72).map((b, i) => (
              <line key={i} x1={0} y1={0} x2={b.x2} y2={b.y2} stroke={isCritical ? '#94A3B8' : '#F59E0B'} strokeWidth={9} strokeLinecap="round" />
            ))}
            <circle cx={0} cy={0} r={24} fill={accent} />
          </g>
          <text x={220} y={145} textAnchor="middle" fill={isCritical ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={24} fontWeight={900}>
            FİLM: {isCritical ? '0.8 µm (İNCE!)' : '4.5 µm (GÜVENLİ)'}
          </text>
        </g>
      )}

      {activeId === 'ch2_turbo_karbonlasma' && (
        <g transform="translate(578, 595)">
          {/* Oil Sump Left */}
          <rect x={-430} y={-190} width={250} height={360} rx={20} fill="#111827" stroke="#F59E0B" strokeWidth={4} />
          <text x={-305} y={-140} textAnchor="middle" fill="#FBBF24" fontFamily={MONO} fontSize={22} fontWeight={800}>
            KARTER YAĞI
          </text>
          <rect x={-405} y={-40} width={200} height={185} rx={12} fill={isCritical ? '#292524' : '#D97706'} />
          <text x={-305} y={55} textAnchor="middle" fill="#F8FAFC" fontFamily={MONO} fontSize={22} fontWeight={900}>
            {isCritical ? 'KARBON / KATRAN' : 'TEMİZ AKIŞKAN'}
          </text>

          {/* 300-micron Supply Pipe Center */}
          <rect x={-180} y={-44} width={330} height={88} rx={12} fill="#0F172A" stroke={accent} strokeWidth={4} />
          <rect
            x={-172}
            y={isCritical ? -10 : -28}
            width={314}
            height={isCritical ? 20 : 56}
            rx={6}
            fill={isCritical ? '#EF4444' : '#F59E0B'}
          />
          <text x={-15} y={-74} textAnchor="middle" fill={accent} fontFamily={MONO} fontSize={21} fontWeight={900}>
            300 MİKRON YAĞ KANALI
          </text>
          <text x={-15} y={88} textAnchor="middle" fill={isCritical ? '#F87171' : '#94A3B8'} fontFamily={MONO} fontSize={18} fontWeight={800}>
            {isCritical ? 'KAVRULAN YAĞ TIKADI!' : 'BASINÇLI SOĞUTMA AKIŞI'}
          </text>

          {/* Glowing 900°C Turbo Rotor Right */}
          <g transform="translate(290, 0)">
            <circle cx={0} cy={0} r={148} fill={isCritical ? '#450A0A' : '#111827'} stroke={accent} strokeWidth={6} />
            <circle cx={0} cy={0} r={104} fill="#1E293B" stroke="#64748B" strokeWidth={3} />
            {radialBlades(8, 92).map((b, i) => (
              <line key={i} x1={0} y1={0} x2={b.x2} y2={b.y2} stroke={isCritical ? '#FCA5A5' : '#E2E8F0'} strokeWidth={8} strokeLinecap="round" />
            ))}
            <circle cx={0} cy={0} r={28} fill={accent} />
            <text x={0} y={-176} textAnchor="middle" fill={accent} fontFamily={MONO} fontSize={24} fontWeight={900}>
              TURBO MİLİ ({isCritical ? '900°C!' : '240°C'})
            </text>
          </g>
        </g>
      )}

      {activeId === 'ch3_atf_sanziman' && (
        <g transform="translate(578, 595)">
          {/* Left: Planetary Clutch Drum & ATF Fluid */}
          <rect x={-425} y={-230} width={380} height={440} rx={22} fill="#111827" stroke="#F59E0B" strokeWidth={4} />
          <text x={-235} y={-186} textAnchor="middle" fill="#FBBF24" fontFamily={MONO} fontSize={22} fontWeight={800}>
            KAVRAMA & ATF KARTERİ
          </text>
          <rect x={-400} y={-10} width={330} height={195} rx={14} fill={isCritical ? '#291D14' : '#9F1239'} />
          <g transform="translate(-235, -35)">
            <circle cx={0} cy={0} r={76} fill="#1E293B" stroke="#94A3B8" strokeWidth={4} />
            {radialBlades(8, 94).map((b, i) => (
              <line key={i} x1={0} y1={0} x2={b.x2} y2={b.y2} stroke="#CBD5E1" strokeWidth={9} strokeLinecap="round" />
            ))}
            <circle cx={0} cy={0} r={26} fill="#38BDF8" />
          </g>
          <text x={-235} y={142} textAnchor="middle" fill="#F8FAFC" fontFamily={MONO} fontSize={21} fontWeight={900}>
            {isCritical ? 'BALATA TOZU YAĞI KİRLETTİ!' : 'KİRAZ KIRMIZISI ATF YAĞI'}
          </text>

          {/* Feed Channel */}
          <rect x={-45} y={-20} width={95} height={40} fill={isCritical ? '#451A03' : '#BE123C'} stroke={accent} strokeWidth={3} />

          {/* Right: Hydraulic Valve Body Solenoid */}
          <rect x={50} y={-230} width={390} height={440} rx={22} fill="#111827" stroke={accent} strokeWidth={4} />
          <text x={245} y={-186} textAnchor="middle" fill={accent} fontFamily={MONO} fontSize={22} fontWeight={800}>
            HİDROLİK BEYİN SOLENOİDİ
          </text>
          <rect x={90} y={-55} width={310} height={95} rx={12} fill="#1E293B" stroke="#64748B" strokeWidth={3} />
          <g transform={`translate(${245 + (isCritical ? Math.sin(phaseSec * 16) * 4 : Math.sin(phaseSec * 3.5) * 42)}, -8)`}>
            <rect x={-82} y={-22} width={164} height={44} rx={8} fill={accent} stroke="#F8FAFC" strokeWidth={2.5} />
            <rect x={-25} y={-32} width={28} height={64} rx={4} fill="#E2E8F0" />
            <rect x={35} y={-32} width={28} height={64} rx={4} fill="#E2E8F0" />
          </g>
          <text x={245} y={120} textAnchor="middle" fill={isCritical ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={20} fontWeight={900}>
            {isCritical ? 'VALF TAKILI → VURUNTU!' : 'HASSAS BASINÇ KONTROLÜ'}
          </text>
        </g>
      )}

      {activeId === 'ch4_enjektor_2000bar' && (
        <g transform="translate(578, 595)">
          <rect x={-390} y={-260} width={780} height={510} rx={24} fill="#0F172A" stroke={accent} strokeWidth={4} />
          <rect x={-450} y={-225} width={410} height={40} rx={8} fill="#1E293B" stroke="#F59E0B" strokeWidth={3.5} />
          <text x={-265} y={-236} textAnchor="middle" fill="#FBBF24" fontFamily={MONO} fontSize={20} fontWeight={900}>
            2000 BAR COMMON-RAIL HATTI
          </text>
          {/* Injector Body */}
          <rect x={-48} y={-240} width={96} height={175} rx={12} fill="#334155" stroke="#94A3B8" strokeWidth={3} />
          <rect x={-20} y={-65} width={40} height={48} rx={5} fill="#64748B" />
          <polygon points="-10,-17 10,-17 0,4" fill={accent} />

          {!isCritical ? (
            <g>
              <polygon points="-6,4 -195,120 195,120 6,4" fill="#38BDF8" fillOpacity={0.3} />
              <text x={0} y={76} textAnchor="middle" fill="#E0F2FE" fontFamily={MONO} fontSize={24} fontWeight={900}>
                120 MİKRON SİS ATOMİZASYONU
              </text>
            </g>
          ) : (
            <g>
              {[-18, 0, 18].map((dx, i) => (
                <circle key={i} cx={dx} cy={22 + ((frame * 5 + i * 25) % 85)} r={12} fill="#F97316" stroke="#EF4444" strokeWidth={3} />
              ))}
              <text x={205} y={48} textAnchor="middle" fill="#F87171" fontFamily={MONO} fontSize={22} fontWeight={900}>
                SU & TORTU İĞNEYİ ÇİZDİ!
              </text>
            </g>
          )}

          {/* Piston Crown at Bottom */}
          <g transform={`translate(0, ${130 + Math.sin(phaseSec * 4.5) * 14})`}>
            <rect x={-260} y={0} width={520} height={95} rx={14} fill="#475569" stroke={accent} strokeWidth={3.5} />
            {isCritical && <ellipse cx={0} cy={8} rx={72} ry={18} fill="#DC2626" stroke="#FEF08A" strokeWidth={3} />}
            <text x={0} y={62} textAnchor="middle" fill="#F8FAFC" fontFamily={MONO} fontSize={24} fontWeight={900}>
              {isCritical ? 'LOKAL ALEV PİSTON TEPESİNİ ERİTİR!' : 'HOMOJEN YANMA · SAĞLAM PİSTON'}
            </text>
          </g>
        </g>
      )}

      {activeId === 'ch5_termostat_ve_disk' && (
        <g transform="translate(578, 595)">
          {/* Left half: Stuck Thermostat */}
          <rect x={-440} y={-230} width={455} height={460} rx={22} fill="#111827" stroke={accent} strokeWidth={3.5} />
          <text x={-212} y={-186} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={21} fontWeight={800}>
            90°C TERMOSTAT KİLİT ANALİZİ
          </text>
          <path d="M -370 -95 L -55 -95" stroke="#EF4444" strokeWidth={24} strokeLinecap="round" />
          <text x={-212} y={-118} textAnchor="middle" fill="#FCA5A5" fontFamily={MONO} fontSize={18} fontWeight={800}>
            ÜST HORTUM: {isCritical ? '116°C KAYNAMA!' : '88°C'}
          </text>
          <path d="M -370 115 L -55 115" stroke={isCritical ? '#38BDF8' : '#F59E0B'} strokeWidth={24} strokeLinecap="round" />
          <text x={-212} y={160} textAnchor="middle" fill={isCritical ? '#67E8F9' : '#FBBF24'} fontFamily={MONO} fontSize={18} fontWeight={800}>
            ALT HORTUM: {isCritical ? '28°C BUZ GİBİ!' : '72°C SICAK'}
          </text>
          <rect x={-285} y={-42} width={146} height={106} rx={14} fill="#1E293B" stroke={accent} strokeWidth={3.5} />
          <rect x={-252} y={isCritical ? -6 : -26} width={80} height={18} rx={4} fill={accent} />
          <text x={-212} y={40} textAnchor="middle" fill="#F8FAFC" fontFamily={MONO} fontSize={19} fontWeight={900}>
            {isCritical ? 'VALF KAPALI!' : '90°C AÇIK'}
          </text>

          {/* Right half: 400C Brake Disc Thermal Shock */}
          <rect x={40} y={-230} width={400} height={460} rx={22} fill="#111827" stroke="#F97316" strokeWidth={3.5} />
          <text x={240} y={-186} textAnchor="middle" fill="#FB923C" fontFamily={MONO} fontSize={21} fontWeight={800}>
            400°C DİSK SOĞUK SU ŞOKU
          </text>
          <g transform="translate(240, 5)">
            <circle cx={0} cy={0} r={116} fill="#7C2D12" stroke="#F97316" strokeWidth={12} />
            {radialBlades(8, 96).map((b, i) => (
              <line key={i} x1={0} y1={0} x2={b.x2} y2={b.y2} stroke="#F8FAFC" strokeWidth={4} strokeOpacity={0.6} />
            ))}
            <circle cx={0} cy={0} r={42} fill="#1E293B" stroke="#CBD5E1" strokeWidth={4} />
          </g>
          <text x={240} y={165} textAnchor="middle" fill={isCritical ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={21} fontWeight={900}>
            {isCritical ? '0.15 MM SALGI → PEDAL TİTRER!' : '10 DK SOĞUTUP YIKA'}
          </text>
        </g>
      )}

      {activeId === 'ch6_bakim_protokolu' && (
        <g transform="translate(578, 585)">
          {[
            {y: -210, label: '01 · SOĞUK MARŞ', rule: '30–40 SN BEKLE · SAKİN KALK', color: '#38BDF8'},
            {y: -105, label: '02 · TURBO KORUMA', rule: 'STOP ÖNCESİ 60 SN RÖLANTİ', color: '#34D399'},
            {y: 0, label: '03 · OTOMATİK ŞANZIMAN', rule: '60–80 BİN KM ATF & FİLTRE', color: '#38BDF8'},
            {y: 105, label: '04 · ENJEKTÖR HATTI', rule: 'TEMİZ YAKIT + YAKIT FİLTRESİ', color: '#34D399'},
            {y: 210, label: '05 · SOĞUTMA & FREN', rule: 'ALT HORTUM TESTİ + 10 DK SOĞUTMA', color: '#38BDF8'},
          ].map((item, idx) => (
            <g key={idx} transform={`translate(0, ${item.y})`}>
              <rect x={-410} y={-40} width={820} height={78} rx={14} fill="#111827" stroke={item.color} strokeWidth={3} />
              <circle cx={-368} cy={0} r={12} fill="#34D399" />
              <text x={-335} y={7} fill={item.color} fontFamily={MONO} fontSize={23} fontWeight={900}>
                {item.label}
              </text>
              <text x={385} y={7} textAnchor="end" fill="#F8FAFC" fontFamily={MONO} fontSize={22} fontWeight={800}>
                {item.rule}
              </text>
            </g>
          ))}
        </g>
      )}

      {/* RIGHT PANEL 1: Live Telemetry Gauge Card (x=1126..1864, y=138..372) */}
      <rect x={1126} y={138} width={738} height={234} rx={20} fill="#111827" fillOpacity={0.94} stroke={accent} strokeWidth={2.8} />
      <text x={1160} y={182} fill="#94A3B8" fontFamily={MONO} fontSize={20} fontWeight={800}>
        {meta.metricLabel}
      </text>
      <text x={1160} y={258} fill={accent} fontFamily={MONO} fontSize={54} fontWeight={900}>
        {isCritical ? meta.metricDanger : meta.metricHealthy}
      </text>
      <rect x={1160} y={288} width={670} height={22} rx={11} fill="#0F172A" stroke="#334155" strokeWidth={2} />
      <rect
        x={1163}
        y={291}
        width={Math.max(28, Math.round(664 * stressLevel))}
        height={16}
        rx={8}
        fill={accent}
      />
      <text x={1160} y={346} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
        ● {meta.unitNote}
      </text>

      {/* RIGHT PANEL 2: Factory Design vs Neglect Split Card (y=394..622) */}
      <rect x={1126} y={394} width={738} height={228} rx={20} fill="#111827" fillOpacity={0.94} stroke="#334155" strokeWidth={2.5} />
      {/* Left green half */}
      <rect x={1146} y={416} width={342} height={184} rx={14} fill="#052E16" fillOpacity={0.6} stroke="#34D399" strokeWidth={2} />
      <text x={1164} y={454} fill="#34D399" fontFamily={SANS} fontSize={19} fontWeight={900}>
        DOĞRU MÜHENDİSLİK
      </text>
      <text x={1164} y={500} fill="#F0FDF4" fontFamily={SANS} fontSize={16.5} fontWeight={800}>
        {meta.goodTitle}
      </text>
      <text x={1164} y={544} fill="#A7F3D0" fontFamily={SANS} fontSize={15.5} fontWeight={600}>
        {meta.goodLine}
      </text>
      {/* Right red half */}
      <rect x={1504} y={416} width={340} height={184} rx={14} fill="#450A0A" fillOpacity={0.6} stroke="#EF4444" strokeWidth={2} />
      <text x={1522} y={454} fill="#F87171" fontFamily={SANS} fontSize={19} fontWeight={900}>
        İHMAL & ARIZA SEBEBİ
      </text>
      <text x={1522} y={500} fill="#FEF2F2" fontFamily={SANS} fontSize={16.5} fontWeight={800}>
        {meta.badTitle}
      </text>
      <text x={1522} y={544} fill="#FCA5A5" fontFamily={SANS} fontSize={15.5} fontWeight={600}>
        {meta.badLine}
      </text>

      {/* RIGHT PANEL 3: Interactive 7-Chapter Roadmap (y=644..1018) */}
      <rect x={1126} y={644} width={738} height={374} rx={20} fill="#111827" fillOpacity={0.94} stroke="#334155" strokeWidth={2.5} />
      <text x={1160} y={680} fill="#94A3B8" fontFamily={MONO} fontSize={18} fontWeight={800}>
        BELGESEL BÖLÜM HARİTASI ({activeIdx + 1} / {CHAPTER_LIST.length})
      </text>
      {CHAPTER_LIST.map((ch, idx) => {
        const isCurrent = ch.id === activeId;
        const isDone = idx < activeIdx;
        const rowY = 696 + idx * 44;
        return (
          <g key={ch.id} transform={`translate(1154, ${rowY})`}>
            <rect
              x={0}
              y={0}
              width={682}
              height={36}
              rx={9}
              fill={isCurrent ? '#0F2942' : '#0B0F14'}
              stroke={isCurrent ? '#00E5FF' : isDone ? '#34D399' : '#1E293B'}
              strokeWidth={isCurrent ? 2.5 : 1.5}
            />
            <circle cx={22} cy={18} r={6.5} fill={isCurrent ? '#00E5FF' : isDone ? '#34D399' : '#475569'} />
            <text
              x={42}
              y={24}
              fill={isCurrent ? '#F8FAFC' : isDone ? '#A7F3D0' : '#94A3B8'}
              fontFamily={MONO}
              fontSize={17.5}
              fontWeight={isCurrent ? 900 : 700}
            >
              {ch.short}
            </text>
          </g>
        );
      })}
    </svg>
  );
};
