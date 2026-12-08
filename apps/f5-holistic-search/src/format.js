// Every number on screen goes through these.
export const isNum = (v) => v != null && v !== '' && Number.isFinite(Number(v));
const n = (v) => Number(v);

export function fmt(v, kind) {
  if (!isNum(v)) return '—';
  const x = n(v);
  const a = Math.abs(x);
  const s = x < 0 ? '−' : '';
  switch (kind) {
    case 'compact':
      if (a >= 1e9) return `${s}${(a / 1e9).toFixed(2)}B`;
      if (a >= 1e6) return `${s}${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M`;
      if (a >= 1e4) return `${s}${(a / 1e3).toFixed(0)}K`;
      if (a >= 1e3) return `${s}${(a / 1e3).toFixed(1)}K`;
      return `${s}${a.toFixed(0)}`;
    case 'usdc':
      if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(2)}M`;
      if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(a >= 1e5 ? 0 : 1)}K`;
      return `${s}$${a.toFixed(0)}`;
    case 'int': return `${s}${Math.round(a).toLocaleString('en-US')}`;
    case 'usd0': return `${s}$${Math.round(a).toLocaleString('en-US')}`;
    case 'usd2': return `${s}$${a.toFixed(2)}`;
    case 'pct1': return `${s}${(a * 100).toFixed(1)}%`;
    case 'pct2': return `${s}${(a * 100).toFixed(2)}%`;
    case 'dec1': return `${s}${a.toFixed(1)}`;
    default: return String(v);
  }
}

// YoY chip text. kind pct -> "+12.4%", pts -> "+1.3pt", diff -> "+0.4"
export function fmtDelta(v, kind) {
  if (!isNum(v)) return 'n/a';
  const x = n(v);
  const sign = x > 0 ? '+' : x < 0 ? '−' : '±';
  const a = Math.abs(x);
  if (kind === 'pts') return `${sign}${a.toFixed(1)}pt`;
  if (kind === 'diff') return `${sign}${a.toFixed(1)}`;
  return `${sign}${(a * 100).toFixed(a >= 1 ? 0 : 1)}%`;
}

// good | bad | flat | na, given the metric's polarity
export function tone(v, good, kind) {
  if (!isNum(v)) return 'na';
  const x = n(v);
  const eps = kind === 'pct' ? 0.005 : 0.05;
  if (Math.abs(x) < eps || good === 'none') return 'flat';
  return (x > 0) === (good === 'up') ? 'good' : 'bad';
}

export const arrow = (v) => (!isNum(v) ? '' : n(v) > 0 ? '▲' : n(v) < 0 ? '▼' : '●');

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function shortDate(iso) {
  if (!iso) return '';
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}
export function longDate(iso) {
  if (!iso) return '';
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}
