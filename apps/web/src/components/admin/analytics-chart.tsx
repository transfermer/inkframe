/** Server-rendered SVG chart (no chart library): views as bars, unique visitors as a line. */
import tx from "@locale/components/admin/analytics-chart";
export function AnalyticsChart({ days }: { days: { day: string; views: number; uniques: number }[] }) {
  const W = 1000;
  const H = 220;
  const padL = 40;
  const padB = 24;
  const padT = 8;
  const n = Math.max(1, days.length);
  const max = Math.max(4, ...days.map((d) => d.views), ...days.map((d) => d.uniques));
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / step) * step;
  const iw = W - padL - 8;
  const ih = H - padB - padT;
  const bw = iw / n;
  const y = (v: number) => padT + ih - (v / top) * ih;
  const x = (i: number) => padL + i * bw;
  const label = Math.max(1, Math.ceil(n / 10));
  const ticks = [0, top / 2, top];
  const line = days.map((d, i) => `${(x(i) + bw / 2).toFixed(1)},${y(d.uniques).toFixed(1)}`).join(" ");
  return (
    <div className="an-chart" data-testid="an-chart">
      <div className="lg"><span className="v"><i />{tx.views}</span><span className="u"><i />{tx.uniqueVisitors}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tx.dailyViewsUniqueVisitors(days.length)}>
        {ticks.map((tv) => (
          <g key={tv}>
            <line x1={padL} x2={W - 8} y1={y(tv)} y2={y(tv)} stroke="#111" strokeOpacity={tv ? 0.15 : 1} strokeWidth={tv ? 1 : 1.5} />
            <text x={padL - 6} y={y(tv) + 4} textAnchor="end" fontSize="11" fontFamily="var(--m)">{Math.round(tv)}</text>
          </g>
        ))}
        {days.map((d, i) => (
          <g key={d.day}>
            <rect x={x(i) + bw * 0.15} y={y(d.views)} width={Math.max(1, bw * 0.7)} height={Math.max(0, padT + ih - y(d.views))} fill="#111">
              <title>{tx.viewsUnique(d.day, d.views, d.uniques)}</title>
            </rect>
            {i % label === 0 ? <text x={x(i) + bw / 2} y={H - 6} textAnchor="middle" fontSize="11" fontFamily="var(--m)">{d.day.slice(5).replace("-", ".")}</text> : null}
          </g>
        ))}
        {days.length > 1 ? <polyline points={line} fill="none" stroke="#e4002b" strokeWidth={2.5} /> : null}
        {days.map((d, i) => <circle key={`u${d.day}`} cx={x(i) + bw / 2} cy={y(d.uniques)} r={n > 60 ? 0 : 3} fill="#e4002b" />)}
      </svg>
    </div>
  );
}
