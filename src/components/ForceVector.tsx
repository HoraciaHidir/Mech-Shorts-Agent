import React from 'react';

interface ForceVectorProps {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  strokeWidth?: number;
  label?: string;
  labelDx?: number;
  labelDy?: number;
  dashed?: boolean;
  pulse?: number;
}

export const ForceVector: React.FC<ForceVectorProps> = ({
  x1,
  y1,
  x2,
  y2,
  color,
  strokeWidth = 5,
  label,
  labelDx = 0,
  labelDy = -14,
  dashed = false,
  pulse = 1,
}) => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 4) return null;

  const angle = Math.atan2(dy, dx);
  const headLen = Math.min(20, Math.max(11, strokeWidth * 2.6));
  const tipX = x2;
  const tipY = y2;
  const leftX = tipX - headLen * Math.cos(angle - Math.PI / 6);
  const leftY = tipY - headLen * Math.sin(angle - Math.PI / 6);
  const rightX = tipX - headLen * Math.cos(angle + Math.PI / 6);
  const rightY = tipY - headLen * Math.sin(angle + Math.PI / 6);

  const lineEndX = tipX - headLen * 0.65 * Math.cos(angle);
  const lineEndY = tipY - headLen * 0.65 * Math.sin(angle);
  const midX = (x1 + x2) / 2 + labelDx;
  const midY = (y1 + y2) / 2 + labelDy;

  return (
    <g opacity={pulse}>
      <line
        x1={x1}
        y1={y1}
        x2={lineEndX}
        y2={lineEndY}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={dashed ? '10 8' : undefined}
      />
      <polygon points={`${tipX},${tipY} ${leftX},${leftY} ${rightX},${rightY}`} fill={color} />
      {label && (
        <text
          x={midX}
          y={midY}
          textAnchor="middle"
          fill={color}
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          fontSize="20"
          fontWeight="800"
        >
          {label}
        </text>
      )}
    </g>
  );
};
