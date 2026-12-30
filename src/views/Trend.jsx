import React from 'react';

// 一張簡單的趨勢圖：label 是標題，pick 決定要畫哪個數值
export default function Trend({ history, label, pick }) {
  const points = history
    .filter((v) => !v.voided)
    .map((v) => ({ time: v.time, value: Number(pick(v)) }))
    .filter((d) => d.value > 0)
    .sort((a, b) => a.time.localeCompare(b.time));
  if (points.length < 2) return <div className="muted">{label}：至少要 2 筆才能畫趨勢</div>;

  const max = Math.max(...points.map((d) => d.value));
  const min = Math.min(...points.map((d) => d.value));
  const x = (i) => 20 + (i * 260) / (points.length - 1);
  const y = (value) => (max === min ? 50 : 80 - ((value - min) / (max - min)) * 60);

  return (
    <div>
      <strong>{label}</strong>
      <svg viewBox="0 0 300 100" width="100%" role="img" aria-label={`${label}趨勢圖`}>
        <polyline fill="none" stroke="#0284c7" strokeWidth="2" points={points.map((d, i) => `${x(i)},${y(d.value)}`).join(' ')} />
        {points.map((d, i) => (
          <g key={i}>
            <circle cx={x(i)} cy={y(d.value)} r="3" fill="#0284c7"><title>{d.time}</title></circle>
            <text x={x(i)} y={y(d.value) - 7} fontSize="9" textAnchor="middle">{d.value}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}
