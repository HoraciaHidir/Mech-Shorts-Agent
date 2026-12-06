import React, {useMemo} from 'react';

export function polarToCartesian(cx: number, cy: number, r: number, angleRad: number) {
  return {
    x: cx + r * Math.cos(angleRad),
    y: cy + r * Math.sin(angleRad),
  };
}

/**
 * Generates an accurate parametric involute-style external spur gear SVG path.
 */
export function generateGearPath(
  cx: number,
  cy: number,
  teeth: number,
  modulePx: number,
  pressureAngleDeg = 20,
): string {
  const pitchR = (teeth * modulePx) / 2;
  const addendum = modulePx * 0.92;
  const dedendum = modulePx * 1.12;
  const outerR = pitchR + addendum;
  const rootR = Math.max(8, pitchR - dedendum);

  const step = (Math.PI * 2) / teeth;
  const pressureShift = Math.tan((pressureAngleDeg * Math.PI) / 180) * (modulePx / pitchR) * 0.52;
  const halfToothPitch = step * 0.24;

  const parts: string[] = [];

  for (let i = 0; i < teeth; i++) {
    const baseAngle = i * step;
    const aRootL = baseAngle - halfToothPitch - pressureShift * 1.25;
    const aPitchL = baseAngle - halfToothPitch;
    const aTipL = baseAngle - halfToothPitch * 0.58 + pressureShift * 0.35;
    const aTipR = baseAngle + halfToothPitch * 0.58 - pressureShift * 0.35;
    const aPitchR = baseAngle + halfToothPitch;
    const aRootR = baseAngle + halfToothPitch + pressureShift * 1.25;

    const p0 = polarToCartesian(cx, cy, rootR, aRootL);
    const p1 = polarToCartesian(cx, cy, pitchR, aPitchL);
    const p2 = polarToCartesian(cx, cy, outerR, aTipL);
    const p3 = polarToCartesian(cx, cy, outerR, aTipR);
    const p4 = polarToCartesian(cx, cy, pitchR, aPitchR);
    const p5 = polarToCartesian(cx, cy, rootR, aRootR);

    parts.push(
      i === 0 ? `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)}` : `L ${p0.x.toFixed(2)} ${p0.y.toFixed(2)}`,
      `L ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
      `L ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
      `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
      `L ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
      `L ${p5.x.toFixed(2)} ${p5.y.toFixed(2)}`,
    );
  }
  parts.push('Z');
  return parts.join(' ');
}

interface SpurGearProps {
  cx: number;
  cy: number;
  teeth: number;
  modulePx: number;
  angleDeg: number;
  fill?: string;
  stroke?: string;
  accentColor?: string;
  boreRadius?: number;
  showPitchCircle?: boolean;
}

export const SpurGear: React.FC<SpurGearProps> = ({
  cx,
  cy,
  teeth,
  modulePx,
  angleDeg,
  fill = '#21262D',
  stroke = '#C9D1D9',
  accentColor = '#00E5FF',
  boreRadius = 16,
  showPitchCircle = true,
}) => {
  const path = useMemo(() => generateGearPath(0, 0, teeth, modulePx), [teeth, modulePx]);
  const pitchR = (teeth * modulePx) / 2;

  return (
    <g transform={`translate(${cx}, ${cy}) rotate(${angleDeg})`}>
      <path d={path} fill={fill} stroke={stroke} strokeWidth={2.2} strokeLinejoin="round" />
      {showPitchCircle && (
        <circle
          cx={0}
          cy={0}
          r={pitchR}
          fill="none"
          stroke={accentColor}
          strokeWidth={1.3}
          strokeDasharray="6 5"
          opacity={0.55}
        />
      )}
      <circle cx={0} cy={0} r={Math.max(boreRadius + 10, pitchR * 0.45)} fill="none" stroke={stroke} strokeWidth={1.5} opacity={0.4} />
      {[0, 120, 240].map((a) => {
        const rad = (a * Math.PI) / 180;
        const rBolt = Math.max(boreRadius + 6, pitchR * 0.34);
        return (
          <circle
            key={a}
            cx={Math.cos(rad) * rBolt}
            cy={Math.sin(rad) * rBolt}
            r={Math.max(4, modulePx * 0.45)}
            fill="#0D1117"
            stroke={stroke}
            strokeWidth={1.5}
          />
        );
      })}
      <circle cx={0} cy={0} r={boreRadius} fill="#0D1117" stroke={accentColor} strokeWidth={2.5} />
      {/* Keyway marker so rotation speed is immediately readable */}
      <rect
        x={-4}
        y={-boreRadius - 5}
        width={8}
        height={10}
        rx={1.5}
        fill={accentColor}
      />
    </g>
  );
};

/**
 * Generates an accurate parametric internal ring gear SVG path (with inward-pointing involute teeth).
 * Inward teeth sit at integer multiples of 2*PI/teeth, matching external gear valley half-pitch offsets.
 */
export function generateInternalRingGearPath(
  teeth: number,
  modulePx: number,
  rimThicknessPx = 38,
  pressureAngleDeg = 20,
): string {
  const pitchR = (teeth * modulePx) / 2;
  const tipR = pitchR - modulePx * 0.64; // AGMA stubbed inward tooth tip (avoids trochoidal tip interference)
  const rootR = pitchR + modulePx * 1.18; // generous outward tooth valley
  const outerRimR = rootR + rimThicknessPx;

  const step = (Math.PI * 2) / teeth;
  const halfRoot = step * 0.205;
  const halfPitch = step * 0.17;
  const halfTip = step * 0.115;

  const innerParts: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const baseAngle = i * step;
    const aRootL = baseAngle - halfRoot;
    const aPitchL = baseAngle - halfPitch;
    const aTipL = baseAngle - halfTip;
    const aTipR = baseAngle + halfTip;
    const aPitchR = baseAngle + halfPitch;
    const aRootR = baseAngle + halfRoot;

    const p0 = polarToCartesian(0, 0, rootR, aRootL);
    const p1 = polarToCartesian(0, 0, pitchR, aPitchL);
    const p2 = polarToCartesian(0, 0, tipR, aTipL);
    const p3 = polarToCartesian(0, 0, tipR, aTipR);
    const p4 = polarToCartesian(0, 0, pitchR, aPitchR);
    const p5 = polarToCartesian(0, 0, rootR, aRootR);

    innerParts.push(
      i === 0 ? `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)}` : `L ${p0.x.toFixed(2)} ${p0.y.toFixed(2)}`,
      `L ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
      `L ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
      `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
      `L ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
      `L ${p5.x.toFixed(2)} ${p5.y.toFixed(2)}`,
    );
  }
  innerParts.push('Z');

  // Outer circle subpath (evenodd fill punches out inner toothed ring cleanly)
  const outerCircle = `M ${outerRimR} 0 A ${outerRimR} ${outerRimR} 0 1 0 ${-outerRimR} 0 A ${outerRimR} ${outerRimR} 0 1 0 ${outerRimR} 0 Z`;
  return `${outerCircle} ${innerParts.join(' ')}`;
}

interface InternalRingGearProps {
  cx: number;
  cy: number;
  teeth: number;
  modulePx: number;
  angleDeg: number;
  rimThicknessPx?: number;
  fill?: string;
  stroke?: string;
  accentColor?: string;
  showSplines?: boolean;
}

export const InternalRingGear: React.FC<InternalRingGearProps> = ({
  cx,
  cy,
  teeth,
  modulePx,
  angleDeg,
  rimThicknessPx = 38,
  fill = '#1B222C',
  stroke = '#C9D1D9',
  accentColor = '#3FB950',
  showSplines = true,
}) => {
  const path = useMemo(
    () => generateInternalRingGearPath(teeth, modulePx, rimThicknessPx),
    [teeth, modulePx, rimThicknessPx],
  );
  const pitchR = (teeth * modulePx) / 2;
  const outerRimR = pitchR + modulePx * 1.15 + rimThicknessPx;

  return (
    <g transform={`translate(${cx}, ${cy}) rotate(${angleDeg})`}>
      <path d={path} fill={fill} fillRule="evenodd" stroke={stroke} strokeWidth={2.2} strokeLinejoin="round" />
      <circle
        cx={0}
        cy={0}
        r={pitchR}
        fill="none"
        stroke={accentColor}
        strokeWidth={1.3}
        strokeDasharray="6 5"
        opacity={0.45}
      />
      {/* Perimeter brake splines / strobe markers so Ring velocity is unmistakable */}
      {showSplines &&
        Array.from({length: 12}).map((_, idx) => {
          const a = (idx * 30 * Math.PI) / 180;
          const rIn = outerRimR - 14;
          const rOut = outerRimR + 4;
          return (
            <line
              key={idx}
              x1={Math.cos(a) * rIn}
              y1={Math.sin(a) * rIn}
              x2={Math.cos(a) * rOut}
              y2={Math.sin(a) * rOut}
              stroke={idx === 0 ? '#F7C948' : accentColor}
              strokeWidth={idx === 0 ? 7 : 3}
              strokeLinecap="round"
            />
          );
        })}
    </g>
  );
};

interface HelicalWormScrewProps {
  cx: number;
  cy: number;
  length: number;
  radius: number;
  turns?: number;
  angleRad: number;
  accentColor?: string;
  heatGlow?: number; // 0..1
}

/**
 * Parametric horizontal worm gear (sonsuz vida) with animated axial helical thread phase.
 */
export const HelicalWormScrew: React.FC<HelicalWormScrewProps> = ({
  cx,
  cy,
  length,
  radius,
  turns = 5,
  angleRad,
  accentColor = '#00E5FF',
  heatGlow = 0,
}) => {
  const halfL = length / 2;
  const pitch = length / turns;
  const phaseShift = (((angleRad / (Math.PI * 2)) % 1) + 1) % 1;
  const clipId = useMemo(
    () => `worm-clip-${Math.round(cx)}-${Math.round(cy)}-${Math.round(length)}`,
    [cx, cy, length],
  );

  const threadColor = heatGlow > 0.2 ? '#FF6B35' : accentColor;

  return (
    <g transform={`translate(${cx}, ${cy})`}>
      <defs>
        <clipPath id={clipId}>
          <rect x={-halfL} y={-radius} width={length} height={radius * 2} rx={6} />
        </clipPath>
        <linearGradient id={`${clipId}-body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#30363D" />
          <stop offset="32%" stopColor="#8B949E" />
          <stop offset="55%" stopColor="#E6EDF3" />
          <stop offset="82%" stopColor="#484F58" />
          <stop offset="100%" stopColor="#161B22" />
        </linearGradient>
      </defs>

      {/* Main cylindrical body */}
      <rect
        x={-halfL}
        y={-radius * 0.72}
        width={length}
        height={radius * 1.44}
        rx={4}
        fill={`url(#${clipId}-body)`}
        stroke="#C9D1D9"
        strokeWidth={2}
      />

      {/* Helical screw threads shifting axially with phaseShift */}
      <g clipPath={`url(#${clipId})`}>
        {Array.from({length: turns + 3}).map((_, i) => {
          const baseX = -halfL - pitch + (i + phaseShift) * pitch;
          const slant = pitch * 0.42;
          return (
            <g key={i}>
              <polygon
                points={`${baseX},${-radius} ${baseX + pitch * 0.46},${-radius} ${baseX + pitch * 0.46 + slant},${radius} ${baseX + slant},${radius}`}
                fill={heatGlow > 0.35 ? 'rgba(255, 107, 53, 0.75)' : '#21262D'}
                stroke={threadColor}
                strokeWidth={2.2}
              />
              <line
                x1={baseX + pitch * 0.22}
                y1={-radius + 2}
                x2={baseX + pitch * 0.22 + slant}
                y2={radius - 2}
                stroke="#F0F6FC"
                strokeWidth={1.3}
                opacity={0.5}
              />
            </g>
          );
        })}
      </g>

      {/* Outer envelope border */}
      <rect
        x={-halfL}
        y={-radius}
        width={length}
        height={radius * 2}
        rx={6}
        fill="none"
        stroke={threadColor}
        strokeWidth={2.2}
      />
    </g>
  );
};

interface ElementalWormWheelProps {
  cx: number;
  cy: number;
  width: number;
  height: number;
  angleRad: number;
  accentColor?: string;
  lockGlow?: number; // 0..1
}

/**
 * Gleason Torsen Type-A Elemental Gear:
 * Center worm-wheel teeth mesh with axle worm; top & bottom spur sections mesh with paired elemental gear.
 */
export const ElementalWormWheel: React.FC<ElementalWormWheelProps> = ({
  cx,
  cy,
  width,
  height,
  angleRad,
  accentColor = '#00E5FF',
  lockGlow = 0,
}) => {
  const halfW = width / 2;
  const halfH = height / 2;
  const teethCount = 6;
  const toothSpan = width / teethCount;
  const phase = (((angleRad / (Math.PI * 2)) % 1) + 1) % 1;
  const strokeCol = lockGlow > 0.3 ? '#FF6B35' : accentColor;
  const clipId = useMemo(
    () => `elem-clip-${Math.round(cx)}-${Math.round(cy)}-${Math.round(width)}`,
    [cx, cy, width],
  );

  return (
    <g transform={`translate(${cx}, ${cy})`}>
      <defs>
        <clipPath id={clipId}>
          <rect x={-halfW} y={-halfH} width={width} height={height} rx={6} />
        </clipPath>
      </defs>

      {/* Body backing */}
      <rect
        x={-halfW}
        y={-halfH}
        width={width}
        height={height}
        rx={6}
        fill="#1B222C"
        stroke="#C9D1D9"
        strokeWidth={2}
      />

      <g clipPath={`url(#${clipId})`}>
        {/* Top & Bottom Spur Mesh Bands */}
        {Array.from({length: teethCount + 2}).map((_, idx) => {
          const x = -halfW - toothSpan + (idx + phase) * toothSpan;
          return (
            <g key={idx}>
              {/* Top spur tooth */}
              <rect
                x={x}
                y={-halfH}
                width={toothSpan * 0.48}
                height={height * 0.24}
                fill="#30363D"
                stroke="#C9D1D9"
                strokeWidth={1.6}
              />
              {/* Bottom spur tooth */}
              <rect
                x={x}
                y={halfH - height * 0.24}
                width={toothSpan * 0.48}
                height={height * 0.24}
                fill="#30363D"
                stroke="#C9D1D9"
                strokeWidth={1.6}
              />
              {/* Center angled helical worm-wheel teeth */}
              <polygon
                points={`${x + 4},${-halfH * 0.44} ${x + toothSpan * 0.52},${-halfH * 0.44} ${x + toothSpan * 0.36},${halfH * 0.44} ${x - 6},${halfH * 0.44}`}
                fill={lockGlow > 0.35 ? 'rgba(255, 107, 53, 0.65)' : 'rgba(0, 229, 255, 0.24)'}
                stroke={strokeCol}
                strokeWidth={2}
              />
            </g>
          );
        })}
      </g>

      {/* Dividing shoulder rings */}
      <line x1={-halfW} y1={-halfH * 0.48} x2={halfW} y2={-halfH * 0.48} stroke="#8B949E" strokeWidth={2} />
      <line x1={-halfW} y1={halfH * 0.48} x2={halfW} y2={halfH * 0.48} stroke="#8B949E" strokeWidth={2} />
      <rect x={-halfW} y={-halfH} width={width} height={height} rx={6} fill="none" stroke={strokeCol} strokeWidth={2.2} />
    </g>
  );
};

interface TireUnitProps {
  cx: number;
  cy: number;
  angleDeg: number;
  surface: 'ice' | 'asphalt' | 'airborne';
  sideLabel: string;
  torqueNm: number;
  sharePct?: number;
  rpmLabel: string;
  accentColor: string;
  slipping?: boolean;
  frame: number;
  badgeOffsetY?: number;
}

export const TireUnit: React.FC<TireUnitProps> = ({
  cx,
  cy,
  angleDeg,
  surface,
  sideLabel,
  torqueNm,
  sharePct,
  rpmLabel,
  accentColor,
  slipping = false,
  frame,
  badgeOffsetY = 0,
}) => {
  const wheelY = surface === 'airborne' ? cy - 36 : cy;
  const groundY = cy + 92;
  const treadCount = 12;

  return (
    <g>
      {/* Surface Patch */}
      {surface === 'ice' && (
        <g>
          <rect
            x={cx - 105}
            y={groundY}
            width={210}
            height={28}
            rx={6}
            fill="rgba(56, 189, 248, 0.2)"
            stroke="#38BDF8"
            strokeWidth={2}
          />
          <text
            x={cx}
            y={groundY + 46}
            textAnchor="middle"
            fill="#7DD3FC"
            fontFamily="ui-monospace, Menlo, monospace"
            fontSize="18"
            fontWeight="700"
          >
            BUZ (μ = 0.08)
          </text>
          {slipping &&
            [0, 1, 2].map((k) => {
              const offset = ((frame * 9 + k * 45) % 120) - 60;
              return (
                <line
                  key={k}
                  x1={cx + offset}
                  y1={groundY - 6}
                  x2={cx + offset - 26}
                  y2={groundY - 14 - k * 4}
                  stroke="#7DD3FC"
                  strokeWidth={3}
                  strokeLinecap="round"
                  opacity={0.75}
                />
              );
            })}
        </g>
      )}

      {surface === 'asphalt' && (
        <g>
          <rect
            x={cx - 105}
            y={groundY}
            width={210}
            height={28}
            rx={6}
            fill="rgba(63, 185, 80, 0.16)"
            stroke="#3FB950"
            strokeWidth={2}
          />
          <text
            x={cx}
            y={groundY + 46}
            textAnchor="middle"
            fill="#56D364"
            fontFamily="ui-monospace, Menlo, monospace"
            fontSize="18"
            fontWeight="700"
          >
            ASFALT (μ = 0.85)
          </text>
        </g>
      )}

      {surface === 'airborne' && (
        <g>
          <line
            x1={cx - 105}
            y1={groundY}
            x2={cx + 105}
            y2={groundY}
            stroke="#FF3E4D"
            strokeWidth={2.5}
            strokeDasharray="8 6"
          />
          <line
            x1={cx}
            y1={wheelY + 86}
            x2={cx}
            y2={groundY - 4}
            stroke="#FF3E4D"
            strokeWidth={2}
          />
          <text
            x={cx}
            y={groundY + 34}
            textAnchor="middle"
            fill="#FF6B6B"
            fontFamily="ui-monospace, Menlo, monospace"
            fontSize="18"
            fontWeight="800"
          >
            TEMAS YOK (μ = 0.00)
          </text>
        </g>
      )}

      {/* Rotating Tire Wheel */}
      <g transform={`translate(${cx}, ${wheelY}) rotate(${angleDeg})`}>
        <circle cx={0} cy={0} r={82} fill="#161B22" stroke={accentColor} strokeWidth={4} />
        <circle cx={0} cy={0} r={66} fill="#0D1117" stroke="#30363D" strokeWidth={2} />
        {Array.from({length: treadCount}).map((_, i) => {
          const a = (i * 360) / treadCount;
          return (
            <rect
              key={i}
              x={-5}
              y={-86}
              width={10}
              height={12}
              rx={2}
              fill={accentColor}
              transform={`rotate(${a})`}
            />
          );
        })}
        {/* Rim spokes */}
        {[0, 72, 144, 216, 288].map((a) => (
          <line
            key={a}
            x1={0}
            y1={0}
            x2={Math.cos((a * Math.PI) / 180) * 56}
            y2={Math.sin((a * Math.PI) / 180) * 56}
            stroke="#8B949E"
            strokeWidth={6}
            strokeLinecap="round"
          />
        ))}
        <circle cx={0} cy={0} r={18} fill="#21262D" stroke={accentColor} strokeWidth={3} />
      </g>

      {/* Telemetry Badge Above Tire */}
      <g transform={`translate(${cx}, ${wheelY - 148 + badgeOffsetY})`}>
        <rect
          x={-98}
          y={-42}
          width={196}
          height={90}
          rx={10}
          fill="rgba(13, 17, 23, 0.92)"
          stroke={accentColor}
          strokeWidth={2}
        />
        <text
          x={0}
          y={-18}
          textAnchor="middle"
          fill="#8B949E"
          fontFamily="ui-monospace, Menlo, monospace"
          fontSize="15"
          fontWeight="700"
        >
          {sideLabel} • {rpmLabel}
        </text>
        <text
          x={0}
          y={18}
          textAnchor="middle"
          fill={accentColor}
          fontFamily="ui-monospace, Menlo, monospace"
          fontSize="32"
          fontWeight="900"
        >
          {torqueNm} Nm
        </text>
        {sharePct !== undefined && (
          <text
            x={0}
            y={40}
            textAnchor="middle"
            fill="#E6EDF3"
            fontFamily="ui-monospace, Menlo, monospace"
            fontSize="16"
            fontWeight="700"
          >
            PAY: %{sharePct}
          </text>
        )}
      </g>
    </g>
  );
};
