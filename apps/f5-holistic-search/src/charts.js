// Hand-drawn SVG charts: no chart library, so the bundle stays small and fully on-brand.
import { esc, fmt, isNum } from './format.js';

const num = (v) => (isNum(v) ? Number(v) : null);

function scale(vals, h, pad = 4) {
  const xs = vals.filter((v) => v != null);
  if (!xs.length) return () => h / 2;
  let lo = Math.min(...xs), hi = Math.max(...xs);
  if (lo === hi) { lo -= 1; hi += 1; }
  lo = Math.min(lo, 0) === 0 && lo > 0 && lo / hi < 0.35 ? 0 : lo - (hi - lo) * 0.08;
  return (v) => pad + (h - 2 * pad) * (1 - (v - lo) / (hi - lo));
}

function path(points) {
  // monotone-ish smoothing with quadratic midpoints
  const p = points.filter((d) => d[1] != null);
  if (p.length < 2) return '';
  let d = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`;
  for (let i = 1; i < p.length; i++) {
    const [x0, y0] = p[i - 1], [x1, y1] = p[i];
    const mx = (x0 + x1) / 2;
    d += ` C${mx.toFixed(1)},${y0.toFixed(1)} ${mx.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  return d;
}

// Sparkline: this year (accent, with fill) over last year (grey, thin).
export function sparkline(cy, ly, { w = 220, h = 46, id = 's' } = {}) {
  const a = cy.map(num), b = (ly || []).map(num);
  const y = scale([...a, ...b], h);
  const x = (i, len) => (len <= 1 ? w / 2 : (i * w) / (len - 1));
  const pa = a.map((v, i) => [x(i, a.length), v == null ? null : y(v)]);
  const pb = b.map((v, i) => [x(i, b.length), v == null ? null : y(v)]);
  const line = path(pa);
  if (!line) return `<div class="spark-empty">no trend yet</div>`;
  const lastPt = [...pa].reverse().find((d) => d[1] != null);
  const firstPt = pa.find((d) => d[1] != null);
  const area = `${line} L${lastPt[0].toFixed(1)},${h} L${firstPt[0].toFixed(1)},${h} Z`;
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="g${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".22"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
    <path d="${path(pb)}" fill="none" stroke="var(--ly)" stroke-width="1.5" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>
    <path d="${area}" fill="url(#g${id})"/>
    <path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2.2" vector-effect="non-scaling-stroke"/>
    <circle cx="${lastPt[0].toFixed(1)}" cy="${lastPt[1].toFixed(1)}" r="3" fill="var(--accent)" stroke="var(--card)" stroke-width="1.5"/>
  </svg>`;
}

// Full trend chart with axis labels and hover targets.
export function trendChart(rows, { labels, cy, ly, kind, w = 760, h = 240 }) {
  const a = rows.map((r) => num(r[cy])), b = rows.map((r) => num(r[ly]));
  const L = 56, R = 12, T = 14, B = 28;
  const iw = w - L - R, ih = h - T - B;
  const ys = scale([...a, ...b, 0], ih, 0);
  const x = (i) => L + (rows.length <= 1 ? iw / 2 : (i * iw) / (rows.length - 1));
  const pa = a.map((v, i) => [x(i), v == null ? null : T + ys(v)]);
  const pb = b.map((v, i) => [x(i), v == null ? null : T + ys(v)]);
  const vals = [...a, ...b].filter((v) => v != null);
  const hi = vals.length ? Math.max(...vals) : 1;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => hi * t);
  const every = Math.max(1, Math.ceil(rows.length / 8));
  const line = path(pa);
  const lastPt = [...pa].reverse().find((d) => d[1] != null);
  const firstPt = pa.find((d) => d[1] != null);
  return `<svg class="trend" viewBox="0 0 ${w} ${h}" role="img" aria-label="trend">
    <defs><linearGradient id="gt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".18"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
    ${ticks.map((t) => `<line x1="${L}" x2="${w - R}" y1="${T + ys(t)}" y2="${T + ys(t)}" class="grid"/><text x="${L - 8}" y="${T + ys(t) + 4}" class="axis" text-anchor="end">${fmt(t, kind)}</text>`).join('')}
    ${rows.map((r, i) => (i % every === 0 ? `<text x="${x(i)}" y="${h - 8}" class="axis" text-anchor="middle">${esc(labels[i])}</text>` : '')).join('')}
    <path d="${path(pb)}" fill="none" stroke="var(--ly)" stroke-width="2" stroke-dasharray="5 4"/>
    ${line ? `<path d="${line} L${lastPt[0]},${T + ih} L${firstPt[0]},${T + ih} Z" fill="url(#gt)"/>` : ''}
    <path d="${line}" fill="none" stroke="var(--accent)" stroke-width="3"/>
    ${pa.map((p, i) => (p[1] == null ? '' : `<g class="hov"><rect x="${p[0] - iw / rows.length / 2}" y="${T}" width="${iw / rows.length}" height="${ih}" fill="transparent"/>
       <line x1="${p[0]}" x2="${p[0]}" y1="${T}" y2="${T + ih}" class="hline"/>
       <circle cx="${p[0]}" cy="${p[1]}" r="4.5" fill="var(--accent)" stroke="var(--card)" stroke-width="2"/>
       <title>${esc(labels[i])}\nThis year: ${fmt(a[i], kind)}\nLast year: ${fmt(b[i], kind)}</title></g>`)).join('')}
  </svg>`;
}

// Columns (this year) with a last-year line.
export function columnChart(rows, { labels, cy, ly, kind, w = 760, h = 230 }) {
  const a = rows.map((r) => num(r[cy]) ?? 0), b = rows.map((r) => num(r[ly]));
  const L = 50, R = 10, T = 12, B = 26;
  const iw = w - L - R, ih = h - T - B;
  const hi = Math.max(1, ...a, ...b.filter((v) => v != null));
  const y = (v) => T + ih * (1 - v / hi);
  const bw = (iw / rows.length) * 0.62;
  const cx = (i) => L + (iw / rows.length) * (i + 0.5);
  const pb = b.map((v, i) => [cx(i), v == null ? null : y(v)]);
  return `<svg class="trend" viewBox="0 0 ${w} ${h}" role="img" aria-label="columns">
    ${[0, 0.5, 1].map((t) => `<line x1="${L}" x2="${w - R}" y1="${y(hi * t)}" y2="${y(hi * t)}" class="grid"/><text x="${L - 8}" y="${y(hi * t) + 4}" class="axis" text-anchor="end">${fmt(hi * t, kind)}</text>`).join('')}
    ${a.map((v, i) => `<g class="hov"><rect x="${cx(i) - bw / 2}" y="${y(v)}" width="${bw}" height="${Math.max(0, T + ih - y(v))}" rx="4" class="col ${i === a.length - 1 ? 'col-last' : ''}"/>
      <title>${esc(labels[i])}\nThis year: ${fmt(v, kind)}\nLast year: ${fmt(b[i], kind)}</title></g>
      <text x="${cx(i)}" y="${h - 8}" class="axis" text-anchor="middle">${esc(labels[i])}</text>`).join('')}
    <path d="${path(pb)}" fill="none" stroke="var(--ly)" stroke-width="2" stroke-dasharray="5 4"/>
  </svg>`;
}

// Horizontal share bar (e.g. theater mix).
export function donut(parts, { size = 148, stroke = 20 } = {}) {
  const total = parts.reduce((s, p) => s + (p.value || 0), 0) || 1;
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  let off = 0;
  return `<svg viewBox="0 0 ${size} ${size}" class="donut" aria-hidden="true">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--line)" stroke-width="${stroke}"/>
    ${parts.map((p) => { const len = (c * (p.value || 0)) / total; const s = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${p.color}" stroke-width="${stroke}" stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-off}" transform="rotate(-90 ${size / 2} ${size / 2})"><title>${esc(p.label)}: ${Math.round(((p.value || 0) / total) * 100)}%</title></circle>`; off += len; return s; }).join('')}
  </svg>`;
}
