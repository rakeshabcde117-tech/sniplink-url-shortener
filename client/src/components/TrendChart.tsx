import { useMemo } from 'react';
import type { DailyPoint } from '../types';

type Props = { data: DailyPoint[]; compact?: boolean };

export function TrendChart({ data, compact = false }: Props) {
  const chart = useMemo(() => {
    const width = 720;
    const height = compact ? 72 : 184;
    const padX = 8;
    const padY = 12;
    const values = data.map((point) => point.clicks);
    const max = Math.max(1, ...values);
    const coords = data.map((point, index) => {
      const x = padX + (data.length <= 1 ? 0 : index * (width - padX * 2) / (data.length - 1));
      const y = height - padY - ((point.clicks / max) * (height - padY * 2));
      return { x, y };
    });
    const line = coords.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ');
    const area = `${line} L ${width - padX} ${height} L ${padX} ${height} Z`;
    return { width, height, line, area, coords };
  }, [data, compact]);

  if (!data.length) return <div className="chart-empty">Your click activity will appear here.</div>;
  return (
    <div className={`trend-chart ${compact ? 'trend-chart--compact' : ''}`}>
      <svg viewBox={`0 0 ${chart.width} ${chart.height}`} role="img" aria-label="Clicks over time">
        {!compact && [0.25, 0.5, 0.75].map((fraction) => (
          <line key={fraction} x1="8" x2="712" y1={chart.height * fraction} y2={chart.height * fraction} className="chart-gridline" />
        ))}
        <defs>
          <linearGradient id="sniplink-area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#7c83ff" stopOpacity=".25" />
            <stop offset="100%" stopColor="#7c83ff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={chart.area} fill="url(#sniplink-area)" />
        <path d={chart.line} className="chart-line" />
        {!compact && chart.coords.map((point, index) => (
          <circle key={data[index].date} cx={point.x} cy={point.y} r="3.2" className="chart-dot">
            <title>{`${data[index].date}: ${data[index].clicks} clicks`}</title>
          </circle>
        ))}
      </svg>
      {!compact && <div className="chart-labels"><span>{data[0]?.date.slice(5)}</span><span>{data[Math.floor(data.length / 2)]?.date.slice(5)}</span><span>{data[data.length - 1]?.date.slice(5)}</span></div>}
    </div>
  );
}
