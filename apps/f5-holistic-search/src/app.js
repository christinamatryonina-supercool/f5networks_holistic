// F5 Holistic Search Pulse — the app. No framework: one state object, one render(), event delegation.
import css from './styles.css';
import logoSvg from '../../../assets/f5-logo.svg';
import {
  f, PERIODS, COMPARES, RETIRED_SOURCES, AMP_BREAK, AMP_BREAK_KPIS, THEATERS, GTM, KPIS, LENSES, STAGES, PAGE_COLS, QUERY_COLS, RANK, GLOSSARY,
} from './model.js';
import { fmt, fmtDelta, tone, arrow, esc, shortDate, longDate, isNum } from './format.js';
import { sparkline, trendChart, columnChart } from './charts.js';

const logo = logoSvg.replace(/<\?xml[^>]*\?>/, '').replace('<svg ', '<svg width="100%" height="100%" ');

const TABS = [
  ['overview', 'Overview'], ['funnel', 'Funnel'], ['explore', 'Pages & Queries'], ['ai', 'AI Visibility'], ['defs', 'Definitions & Data'],
];
const GRAIN = { day: f('report_date'), week: f('report_week'), month: f('report_month') };
const GRAIN_FIELDS = Object.values(GRAIN);
const DIM_FIELDS = new Set([...GRAIN_FIELDS, f('theater'), f('page_type_group'), f('landing_page'), f('query'), f('source')]);
const STORE = 'f5-holistic-pulse:v2';
const PAGE_SIZE = 10;
// Queries that always compare with last year (trailing-12-month chart, data health).
const LY_ONLY = new Set(['llmTrend', 'fresh', 'through']);

// For "previous period" comparisons: every _ly / _yoy field maps back to its this-period measure.
const DERIVE = {};
[...Object.values(KPIS), ...PAGE_COLS.map((c) => ({ ...c, kind: 'pct' })), ...QUERY_COLS.map((c) => ({ ...c, kind: 'pct' }))].forEach((m) => {
  if (m.ly) DERIVE[m.ly] = { type: 'prev', cy: m.cy };
  if (m.yoy) DERIVE[m.yoy] = { type: 'delta', cy: m.cy, kind: m.kind || 'pct' };
});

// ---------- dates (UTC; F5 fiscal quarters are calendar quarters, the fiscal year starts Oct 1)
const DAY = 864e5;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const utc = (y, m, d) => Date.UTC(y, m, d);
const todayUtc = () => { const n = new Date(); return utc(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()); };
const qStart = (t) => { const d = new Date(t); return utc(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1); };
const fyStart = (t) => { const d = new Date(t); const y = d.getUTCMonth() >= 9 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; return utc(y, 9, 1); };
const addMonths = (t, n) => {
  const d = new Date(t);
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return utc(y, m, Math.min(d.getUTCDate(), last));
};

export function createApp(root, api, host = {}) {
  const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; } })();
  const state = {
    tab: 'overview', period: 'fqtd', compare: 'ly', theaters: [], gtm: [], lens: 'holistic', focus: 'es', dark: false,
    pageType: null, page: null, pageSearch: '', sorts: {}, pager: { pg: 0, qs: 0 }, ...saved, data: {}, errors: {},
  };
  state.pager = { pg: 0, qs: 0 };
  const persist = () => {
    const { tab, period, compare, theaters, gtm, lens, dark } = state;
    try { localStorage.setItem(STORE, JSON.stringify({ tab, period, compare, theaters, gtm, lens, dark })); } catch { /* storage off */ }
  };

  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
  const el = document.createElement('div');
  el.className = 'f5';
  root.appendChild(el);

  // ------------------------------------------------------------------ periods & comparison windows
  const period = () => PERIODS.find((p) => p.key === state.period) || PERIODS[0];
  const cmp = () => COMPARES.find((c) => c.key === state.compare) || COMPARES[0];
  const through = () => state.data.through?.rows?.[0]?.[f('data_through')] || null;

  // This period as explicit dates [start, end] (inclusive), capped at the last loaded day.
  function curRange() {
    const T = todayUtc();
    const th = through() ? Date.parse(`${String(through()).slice(0, 10)}T00:00:00Z`) : T;
    const asOf = Math.min(T, th);
    switch (state.period) {
      case 'fqtd': return [qStart(asOf), asOf];
      case 'lfq': { const s = qStart(qStart(T) - DAY); return [s, qStart(T) - DAY]; }
      case 'fytd': return [fyStart(asOf), asOf];
      case 'lfy': { const s = fyStart(fyStart(T) - DAY); return [s, fyStart(T) - DAY]; }
      case 'd28': return [T - 27 * DAY, asOf];
      case 'd90': return [T - 89 * DAY, asOf];
      default: return [qStart(asOf), asOf];
    }
  }
  function prevRange() {
    const [s, e] = curRange();
    const c = cmp();
    if (c.days) return [s - c.days * DAY, e - c.days * DAY];
    return [addMonths(s, -c.months), addMonths(e, -c.months)];
  }
  const rangeExpr = ([s, e]) => `${iso(s)} to ${iso(e + DAY)}`; // Looker's "to" is exclusive
  const rangeText = ([s, e]) => `${shortDate(iso(s))} – ${longDate(iso(e))}`;
  const prior = () => state.compare !== 'ly';
  // True when this period or its comparison window reaches back before the Amplitude change.
  const crossesBreak = () => {
    const b = Date.parse(`${AMP_BREAK}T00:00:00Z`);
    const [s, e] = curRange();
    const ps = prior() ? prevRange()[0] : addMonths(s, -12);
    return e >= b && (s < b || ps < b);
  };
  const brk = (key) => AMP_BREAK_KPIS.includes(key) && crossesBreak();
  const BRK_TIP = 'F5 moved from Adobe to Amplitude on Sep 7, 2026, so this comparison is not like-for-like.';
  const brkMark = (key) => (brk(key) ? `<span class="brk" title="${BRK_TIP}">⚠</span>` : '');

  // ------------------------------------------------------------------ queries
  const baseFilters = ({ theater = true } = {}) => {
    const out = { [f('report_date')]: period().expr };
    if (theater && state.theaters.length) out[f('theater')] = state.theaters.join(',');
    if (state.gtm.length) out[f('gtm_pillar')] = state.gtm.join(',');
    return out;
  };
  const allKpiFields = () => Object.values(KPIS).flatMap((k) => [k.cy, k.ly, k.yoy]);
  const pageFilter = () => (state.pageType ? { [f('page_type_group')]: state.pageType } : {});
  const queryFilter = () => (state.page ? { [f('landing_page')]: state.page } : pageFilter());
  const colFields = (cols) => cols.flatMap((c) => [c.cy, c.yoy]);

  const Q = {
    through: () => ({ fields: [f('data_through')], filters: { [f('report_date')]: '400 days' } }),
    kpi: () => ({ fields: [...allKpiFields(), f('data_through')], filters: baseFilters() }),
    trend: () => {
      const g = GRAIN[period().grain];
      return { fields: [g, ...Object.values(KPIS).flatMap((k) => [k.cy, k.ly])], filters: baseFilters(), sorts: [g], limit: 500 };
    },
    theater: () => ({
      fields: [f('theater'), ...['es', 'cs', 'sov', 'mql', 'cpes', 'cpmql', 'nsv', 'nswfs'].flatMap((k) => [KPIS[k].cy, KPIS[k].yoy])],
      filters: baseFilters({ theater: false }), sorts: [f('theater')], limit: 20,
    }),
    pageTypes: () => ({ fields: [f('page_type_group'), ...colFields(PAGE_COLS), RANK], filters: baseFilters(), sorts: [f('page_type_group')], limit: 30 }),
    pageTypesTotal: () => ({ fields: colFields(PAGE_COLS), filters: baseFilters(), limit: 1 }),
    pages: () => ({
      fields: [f('landing_page'), ...colFields(PAGE_COLS), RANK],
      filters: { ...baseFilters(), [f('landing_page')]: '-NULL', ...pageFilter() }, sorts: [`${PAGE_COLS[0].cy} desc`], limit: 200,
    }),
    pagesTotal: () => ({ fields: colFields(PAGE_COLS), filters: { ...baseFilters(), [f('landing_page')]: '-NULL', ...pageFilter() }, limit: 1 }),
    queries: () => ({
      fields: [f('query'), ...colFields(QUERY_COLS), RANK],
      filters: { ...baseFilters(), [f('query')]: '-NULL', ...queryFilter() }, sorts: [`${QUERY_COLS[0].cy} desc`], limit: 200,
    }),
    queriesTotal: () => ({ fields: colFields(QUERY_COLS), filters: { ...baseFilters(), [f('query')]: '-NULL', ...queryFilter() }, limit: 1 }),
    llmTrend: () => ({
      fields: [f('report_month'), KPIS.llm.cy, KPIS.llm.ly],
      filters: { ...baseFilters(), [f('report_date')]: '12 months' }, sorts: [f('report_month')], limit: 24,
    }),
    llmPages: () => ({
      fields: [f('landing_page'), KPIS.llm.cy, KPIS.llm.yoy, KPIS.llme.cy, KPIS.llmw.cy],
      filters: { ...baseFilters(), [f('landing_page')]: '-NULL' }, sorts: [`${KPIS.llm.cy} desc`], limit: 15,
    }),
    fresh: () => ({
      fields: [f('source'), 'source_freshness.max_report_date', 'source_freshness.days_behind'],
      filters: { [f('report_date')]: '400 days' }, sorts: [f('source')], limit: 20,
    }),
  };
  const NEEDS = {
    overview: ['kpi', 'trend', 'theater', 'pageTypes'],
    funnel: ['kpi', 'trend'],
    explore: ['pageTypes', 'pageTypesTotal', 'pages', 'pagesTotal', 'queries', 'queriesTotal'],
    ai: ['kpi', 'llmTrend', 'llmPages'],
    defs: ['fresh', 'kpi'],
  };

  // The signature decides whether cached rows still match the current selection.
  const sigOf = (key) => {
    const q = Q[key]();
    if (!prior() || LY_ONLY.has(key)) return JSON.stringify({ q });
    return JSON.stringify({ q, c: state.compare, cur: rangeExpr(curRange()), prev: rangeExpr(prevRange()) });
  };

  const num = (v) => (isNum(v) ? Number(v) : null);
  const delta = (c, p, kind) => {
    if (c == null || p == null) return null;
    if (kind === 'pts') return (c - p) * 100;
    if (kind === 'diff') return c - p;
    return p ? c / p - 1 : null;
  };

  // Previous-period mode: run the query on this window and on the shifted window, then rebuild the
  // _ly / _yoy fields from the two, so every view renders the same row shape in both modes.
  async function runPrior(q) {
    const dateF = f('report_date');
    const fields = [...new Set(q.fields.map((x) => DERIVE[x]?.cy || x))];
    const qc = { ...q, fields, filters: { ...q.filters, [dateF]: rangeExpr(curRange()) } };
    const qp = { ...qc, filters: { ...qc.filters, [dateF]: rangeExpr(prevRange()) } };
    const [cur, prev] = await Promise.all([api.run(qc), api.run(qp)]);
    const dims = q.fields.filter((x) => DIM_FIELDS.has(x));
    const byIndex = dims.some((d) => GRAIN_FIELDS.includes(d));
    const key = (r) => dims.map((d) => r[d]).join('|');
    const pmap = new Map(prev.map((r) => [key(r), r]));
    return cur.map((r, i) => {
      const p = byIndex ? prev[i] : dims.length ? pmap.get(key(r)) : prev[0];
      const out = { ...r };
      q.fields.forEach((fld) => {
        const d = DERIVE[fld];
        if (!d) return;
        const c = num(r[d.cy]), pv = p ? num(p[d.cy]) : null;
        out[fld] = d.type === 'prev' ? pv : delta(c, pv, d.kind);
      });
      return out;
    });
  }

  const inflight = {};
  async function load(key) {
    if (prior() && !LY_ONLY.has(key) && !through()) { await load('through'); }
    const sig = sigOf(key);
    if (state.data[key]?.sig === sig || inflight[key] === sig) return;
    inflight[key] = sig;
    delete state.errors[key];
    try {
      const q = Q[key]();
      const rows = prior() && !LY_ONLY.has(key) ? await runPrior(q) : await api.run(q);
      if (inflight[key] !== sig) return; // a newer request superseded this one
      state.data[key] = { sig, rows };
    } catch (e) {
      if (inflight[key] !== sig) return;
      state.errors[key] = (e && e.message) || String(e);
    }
    delete inflight[key];
    render();
  }
  const refresh = () => {
    if (!through()) load('through');
    (NEEDS[state.tab] || []).forEach(load);
    if (state.tab !== 'overview') load('kpi');
  };
  const rows = (k) => (state.data[k] && state.data[k].sig === sigOf(k) ? state.data[k].rows : null);

  // ------------------------------------------------------------------ pieces
  const chip = (k, v) => `<span class="chip ${tone(v, k.good, k.kind)}">${arrow(v)} ${fmtDelta(v, k.kind)}</span>`;
  const tag = (t) => `<span class="tag ${t}">${t === 'Holistic' ? '★ ' : ''}${t}</span>`;
  const info = (t) => `<span class="info" data-tip="${esc(t)}">i</span>`;
  const skel = (h = 120) => `<div class="skel" style="height:${h}px"></div>`;
  const errBox = (k) => (state.errors[k] ? `<div class="err">Could not load: ${esc(state.errors[k])}</div>` : '');
  const pillOf = (k) => `<span class="pending">${esc(k.pill || 'awaiting source')}</span>`;
  const vsText = () => (prior() ? `vs ${rangeText(prevRange())}` : 'vs same days last year');

  function kpiCard(key, k0, trendRows) {
    const k = KPIS[key];
    const r = k0 || {};
    const cy = trendRows ? trendRows.map((x) => x[k.cy]) : [];
    const ly = trendRows ? trendRows.map((x) => x[k.ly]) : [];
    if (k.awaiting) {
      return `<div class="card kpi" title="${esc(k.desc)}">
        <div class="top">${tag(k.tag)}${pillOf(k)}${info(k.desc)}</div>
        <div class="name">${k.label}</div>
        <div class="val" style="color:var(--mut)">—</div>
        <div class="meta">${esc(k.note || 'Source to be confirmed by F5')}</div>
        <div class="spark-empty">${esc(k.pill || 'awaiting source')}</div></div>`;
    }
    return `<div class="card kpi ${k.star ? 'star' : ''} ${state.focus === key ? 'sel' : ''}" data-act="focus" data-v="${key}">
      <div class="top">${tag(k.tag)}${k.pending ? '<span class="pending">pending approval</span>' : ''}${info(k.desc)}</div>
      <div class="name">${k.star ? '★ ' : ''}${k.label}</div>
      <div class="val">${k0 ? fmt(r[k.cy], k.fmt) : '<span class="skel" style="display:inline-block;width:110px;height:28px"></span>'}</div>
      <div class="meta">${k0 ? `${chip(k, r[k.yoy])}${brkMark(key)}<span>${cmp().abbr} ${fmt(r[k.ly], k.fmt)}</span>` : ''}</div>
      ${trendRows === undefined ? '' : trendRows ? sparkline(cy, ly, { id: key }) : '<div class="skel" style="height:46px"></div>'}
    </div>`;
  }

  function insights(r, pt) {
    if (!r) return [skel(60), skel(60), skel(60)].join('');
    const out = [];
    const c = cmp();
    const core = LENSES.holistic.cards.map((key) => ({ key, k: KPIS[key], v: Number(r[KPIS[key].yoy]) }))
      .filter((x) => !x.k.awaiting && !brk(x.key) && isNum(r[x.k.yoy]) && x.k.kind === 'pct');
    const scored = core.map((x) => ({ ...x, t: tone(x.v, x.k.good, x.k.kind), mag: Math.abs(x.v) })).sort((a, b) => b.mag - a.mag);
    const best = scored.find((x) => x.t === 'good');
    const worst = scored.find((x) => x.t === 'bad');
    if (best) out.push({ c: 'good', i: '▲', t: `${best.k.label} ${fmtDelta(best.v, 'pct')} vs ${c.long}`, d: `${fmt(r[best.k.cy], best.k.fmt)} this period against ${fmt(r[best.k.ly], best.k.fmt)} in the same days of the ${c.long}.` });
    if (worst) out.push({ c: 'bad', i: '▼', t: `${worst.k.label} ${fmtDelta(worst.v, 'pct')} vs ${c.long}`, d: `${fmt(r[worst.k.cy], worst.k.fmt)} vs ${fmt(r[worst.k.ly], worst.k.fmt)}. ${worst.k.good === 'down' ? 'Cost is up: lower is better here.' : 'Worth a look in Pages & Queries.'}` });
    const es = Number(r[KPIS.es.yoy]), cost = Number(r[KPIS.spend.yoy]);
    if (!brk('es') && isNum(r[KPIS.es.yoy]) && isNum(r[KPIS.spend.yoy])) {
      const lev = es - cost;
      out.push({ c: lev >= 0 ? 'good' : 'bad', i: '⚖', t: lev >= 0 ? 'Engagement is outgrowing spend' : 'Spend is outgrowing engagement',
        d: `Paid spend ${fmtDelta(cost, 'pct')} while holistic engaged sessions moved ${fmtDelta(es, 'pct')} (${c.short}).` });
    }
    if (pt && pt.length) {
      const col = PAGE_COLS[0];
      const g = pt.filter((x) => isNum(x[col.yoy]) && Number(x[col.cy]) > 500).sort((a, b) => Number(b[col.yoy]) - Number(a[col.yoy]))[0];
      if (g) out.push({ c: 'neutral', i: '◎', t: `${g[f('page_type_group')]} lead page-type growth`, d: `${fmt(g[col.cy], 'compact')} holistic clicks, ${fmtDelta(g[col.yoy], 'pct')} ${c.short}.` });
    }
    out.push({ c: 'neutral', i: 'i', t: 'Share of Voice: awaiting source', d: 'Semrush is retired. SOV returns once F5 confirms where it will be sent.' });
    return out.slice(0, 4).map((x) => `<div class="ins ${x.c}"><div class="dot">${x.i}</div><div><div class="t">${esc(x.t)}</div><div class="d">${esc(x.d)}</div></div></div>`).join('');
  }

  function sortRows(id, list, cols, defKey) {
    const s = state.sorts[id] || { key: defKey, asc: false };
    const col = cols.find((c) => c.cy === s.key || c.field === s.key);
    if (!col) return { list, s };
    const field = col.cy || col.field;
    const out = [...list].sort((a, b) => {
      const x = a[field], y = b[field];
      if (typeof x === 'string' || typeof y === 'string') return s.asc ? String(x).localeCompare(String(y)) : String(y).localeCompare(String(x));
      return s.asc ? (Number(x) || 0) - (Number(y) || 0) : (Number(y) || 0) - (Number(x) || 0);
    });
    return { list: out, s };
  }

  const yoyCell = (v) => `<span class="y ${tone(v, 'up', 'pct')}">${isNum(v) ? `${arrow(v)}${fmtDelta(v, 'pct')}` : ''}</span>`;
  const valCell = (c, v) => (c.awaiting && !Number(v)
    ? `<span class="muted" title="${esc(c.awaiting)}">—</span>`
    : fmt(v, c.fmt));

  // Metric table: name column, value + change pairs, optional rank, paging, and a Total row that
  // comes from its own query (so it covers every row, not just the visible page).
  function metricTable({ id, rows: list, nameField, nameLabel, cols, selected, act, rank = true, totalRow = null, search = '', paged = false }) {
    const visible = cols.filter((c) => !c.lens || state.lens === 'holistic' || c.lens === state.lens);
    let data = search ? list.filter((r) => String(r[nameField] || '').toLowerCase().includes(search.toLowerCase())) : list;
    const sorted = sortRows(id, data, [{ field: nameField }, ...visible], visible[0].cy);
    data = sorted.list;
    const n = data.length;
    const pages = Math.max(1, Math.ceil(n / PAGE_SIZE));
    const pi = paged ? Math.min(state.pager[id] || 0, pages - 1) : 0;
    const shown = paged ? data.slice(pi * PAGE_SIZE, pi * PAGE_SIZE + PAGE_SIZE) : data;
    const max = Math.max(1, ...data.map((r) => Number(r[visible[0].cy]) || 0));
    const th = (key, label) => `<th data-act="sort" data-id="${id}" data-v="${key}" class="${sorted.s.key === key ? `sorted ${sorted.s.asc ? 'asc' : ''}` : ''}">${label}</th>`;
    const tot = search
      ? Object.fromEntries(visible.map((c) => [c.cy, data.reduce((s, r) => s + (Number(r[c.cy]) || 0), 0)]))
      : totalRow;
    const capped = list.length >= 200;
    const pager = paged && n > PAGE_SIZE ? `<div class="pager">
        <span>${pi * PAGE_SIZE + 1}–${Math.min(n, (pi + 1) * PAGE_SIZE)} of ${n}${capped && !search ? ' (top 200)' : ''}</span>
        <button data-act="pageNav" data-id="${id}" data-v="-1" ${pi === 0 ? 'disabled' : ''}>‹ Prev</button>
        <span class="pnum">Page ${pi + 1} / ${pages}</span>
        <button data-act="pageNav" data-id="${id}" data-v="1" ${pi >= pages - 1 ? 'disabled' : ''}>Next ›</button></div>` : '';
    return `<div class="tbl-wrap"><table class="t"><thead><tr>${th(nameField, nameLabel)}${visible.map((c) => th(c.cy, c.label)).join('')}${rank ? '<th>Organic Rank</th>' : ''}</tr></thead><tbody>
      ${shown.map((r) => {
        const name = r[nameField] ?? '(none)';
        return `<tr class="${act ? 'click' : ''} ${selected === name ? 'sel' : ''}" ${act ? `data-act="${act}" data-v="${esc(name)}"` : ''}>
          <td class="name" title="${esc(name)}">${esc(name)}</td>
          ${visible.map((c) => {
            const val = valCell(c, r[c.cy]);
            const y = c.awaiting && !Number(r[c.cy]) ? '' : yoyCell(r[c.yoy]);
            return c.bar ? `<td><div class="bar-cell">${val}${y}<div class="b" style="width:${Math.max(2, (Number(r[c.cy]) || 0) / max * 70)}px"></div></div></td>` : `<td>${val}${y}</td>`;
          }).join('')}
          ${rank ? `<td class="muted">${esc(r[RANK] ?? '—')}</td>` : ''}
        </tr>`;
      }).join('') || `<tr><td colspan="${visible.length + 2}" class="empty">No rows for this selection.</td></tr>`}
      ${tot && n ? `<tr class="total"><td>${search ? `Total (${n} matching)` : 'Total'}</td>${visible.map((c) => `<td>${valCell(c, tot[c.cy])}${search || (c.awaiting && !Number(tot[c.cy])) ? '' : yoyCell(tot[c.yoy])}</td>`).join('')}${rank ? '<td></td>' : ''}</tr>` : ''}
    </tbody></table></div>${pager}`;
  }

  // ------------------------------------------------------------------ views
  function viewOverview() {
    const kr = rows('kpi')?.[0];
    const tr = rows('trend');
    const g = period().grain;
    const c = cmp();
    const fk = KPIS[state.focus] && !KPIS[state.focus].awaiting ? KPIS[state.focus] : KPIS.es;
    const lab = (tr || []).map((x) => (g === 'month' ? String(x[GRAIN.month]) : shortDate(x[GRAIN[g]])));
    const north = `<div class="card north">
      <div class="card-head" style="margin:0"><div><div class="label">${fk.key === 'es' ? '★ North Star · ' : ''}${fk.tag} · ${esc(period().label)}</div>
        <div class="big">${kr ? fmt(kr[fk.cy], fk.fmt) : '…'}</div>
        <div class="vs">${kr ? `${chip(fk, kr[fk.yoy])}${brkMark(fk.key)} &nbsp;vs ${fmt(kr[fk.ly], fk.fmt)} ${c.long} · ${esc(fk.label)}` : ''}</div></div>
        <div class="end legend" style="color:#BDBDC2"><span><i class="cy"></i>This period</span><span><i class="ly"></i>${c.legend}</span></div></div>
      ${tr ? trendChart(tr, { labels: lab, cy: fk.cy, ly: fk.ly, kind: fk.fmt }) : skel(220)}
      <div class="pills">${['er', 'sess', 'mqls', 'pipe'].map((k) => `<div class="pill"><div class="k">${KPIS[k].label}</div><div class="v">${kr ? fmt(kr[KPIS[k].cy], KPIS[k].fmt) : '…'} ${kr ? `<span style="font-size:11px">${chip(KPIS[k], kr[KPIS[k].yoy])}${brkMark(k)}</span>` : ''}</div></div>`).join('')}</div>
    </div>`;
    const ins = `<div class="card"><div class="card-head"><div><h3>What moved</h3><div class="hint">Auto-generated: this period ${esc(vsText())}</div></div></div>
      <div class="insights">${insights(kr, rows('pageTypes'))}</div></div>`;
    const cards = LENSES[state.lens].cards.map((k) => kpiCard(k, kr, tr)).join('');
    const th = rows('theater');
    const tcols = ['es', 'cs', 'sov', 'mql', 'cpes', 'cpmql', 'nsv', 'nswfs'].map((k) => KPIS[k]);
    const cell = (k, r) => {
      if (k.awaiting) return `<td class="muted" title="${esc(k.pill || 'awaiting source')}">—</td><td></td>`;
      const t = tone(r[k.yoy], k.good, k.kind);
      return `<td>${fmt(r[k.cy], k.fmt)}</td><td class="${t === 'good' ? 'heat-good' : t === 'bad' ? 'heat-bad' : ''}"><span class="y ${t}">${isNum(r[k.yoy]) ? `${arrow(r[k.yoy])} ${fmtDelta(r[k.yoy], k.kind)}` : '–'}</span></td>`;
    };
    const theaterTbl = th ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Theater</th>${tcols.map((k) => `<th>${k.key === 'es' ? '★ ' : ''}${k.label}${k.awaiting ? ` (${esc(k.pill || 'awaiting source')})` : ''}</th><th>${c.short}${brkMark(k.key)}</th>`).join('')}</tr></thead><tbody>
      ${th.map((r) => { const name = r[f('theater')] || '(none)'; const on = state.theaters.includes(name);
        return `<tr class="click ${on ? 'sel' : ''}" data-act="theater" data-v="${esc(name)}"><td>${esc(name)}${name === 'APCJ' ? ' <span class="pending" title="APCJ has no paid search">no paid</span>' : ''}</td>
        ${tcols.map((k) => cell(k, r)).join('')}</tr>`; }).join('')}
      ${kr ? `<tr class="total"><td>Global total</td>${tcols.map((k) => cell(k, kr)).join('')}</tr>` : ''}
      </tbody></table></div>` : (errBox('theater') || skel(220));
    return `
      <div class="row c-hero">${north}${ins}</div>
      <div class="sec"><div class="num">1</div><h2>General Performance</h2><span class="sub">Click a card to chart it above · Paid / Organic tags are channel-specific, untagged = Holistic</span>
        <span style="margin-left:auto" class="legend"><span><i class="cy"></i>This period</span><span><i class="ly"></i>${c.legend}</span><span>Cost: lower is better</span></span></div>
      ${errBox('kpi')}
      <div class="row c4">${cards}</div>
      <div class="card"><div class="card-head"><div><h3>General performance by theater</h3><div class="hint">Click a theater to filter the whole app · GSC rows are mostly "Unassigned" upstream, so organic share is global</div></div></div>${theaterTbl}</div>`;
  }

  function viewFunnel() {
    const kr = rows('kpi')?.[0];
    const tr = rows('trend');
    const c = cmp();
    const chev = `<div class="funnel">${STAGES.map((s) => `<div class="stage s${s.n}"><div class="n">STAGE ${s.n}</div><div class="nm">${s.name}</div><div class="sb">${s.sub}</div></div>`).join('')}</div>`;
    const colors = ['var(--st1)', 'var(--st2)', 'var(--st3)'];
    const line = (key) => {
      const k = KPIS[key];
      if (k.awaiting) {
        return `<div class="metric-line"><div><div class="mn">${k.label} ${pillOf(k)}</div><div class="hint" style="margin-top:4px">${esc(k.note || 'Source to be confirmed by F5')}</div></div><div class="mv" style="color:var(--mut)">—</div></div>`;
      }
      return `<div class="metric-line"><div><div class="mn">${k.star ? '★ ' : ''}${k.label} ${k.pending ? '<span class="pending">pending</span>' : ''}</div>
        <div style="margin-top:4px">${kr ? chip(k, kr[k.yoy]) + brkMark(key) : ''}</div></div>
        <div style="width:110px">${tr ? sparkline(tr.map((x) => x[k.cy]), tr.map((x) => x[k.ly]), { w: 110, h: 34, id: `f${key}` }) : ''}</div>
        <div class="mv">${kr ? fmt(kr[k.cy], k.fmt) : '…'}</div></div>`;
    };
    const cards = STAGES.map((s, i) => `<div class="card stage-card" style="--c:${colors[i]}">
      <div class="card-head"><div><h3>${s.name}</h3><div class="hint">${s.sub}</div></div></div>
      <div class="role">${s.role}</div>
      ${s.kpis.map(line).join('')}
      <div class="outcome"><b>Strategic outcome:</b> ${s.outcome}</div></div>`).join('');
    const conv = kr ? [
      ['Engaged session → Web form submit', Number(kr[KPIS.wfs.cy]) / Number(kr[KPIS.es.cy]), Number(kr[KPIS.wfs.ly]) / Number(kr[KPIS.es.ly]), 'pct2'],
      ['Web form submit → MQL', Number(kr[KPIS.mqls.cy]) / Number(kr[KPIS.wfs.cy]), Number(kr[KPIS.mqls.ly]) / Number(kr[KPIS.wfs.ly]), 'pct1'],
      ['Pipeline per MQL', Number(kr[KPIS.pipe.cy]) / Number(kr[KPIS.mqls.cy]), Number(kr[KPIS.pipe.ly]) / Number(kr[KPIS.mqls.ly]), 'usdc'],
      ['Pipeline per $1 paid spend', Number(kr[KPIS.pipe.cy]) / Number(kr[KPIS.spend.cy]), Number(kr[KPIS.pipe.ly]) / Number(kr[KPIS.spend.ly]), 'usd2'],
    ] : null;
    return `
      <div class="sec"><div class="num">2</div><h2>Funnel Performance by Stage</h2><span class="sub">Awareness Capture → Demand Consideration → Demand Capture · ${esc(vsText())}</span></div>
      ${chev}
      <div class="north-strip">★ ENGAGED SESSIONS — THE UNIVERSAL QUALITY SIGNAL ACROSS ALL THREE STAGES</div>
      <div class="row c3">${cards}</div>
      <div class="card"><div class="card-head"><div><h3>Stage-to-stage conversion</h3><div class="hint">How efficiently engaged search traffic turns into leads and pipeline</div></div></div>
        ${conv ? `<div class="row c4" style="margin:0">${conv.map(([n, a, b, kind]) => { const d = isFinite(a) && isFinite(b) && b ? a / b - 1 : null;
          return `<div><div class="hint">${n}</div><div style="font-family:var(--display);font-size:26px;font-weight:800;margin:4px 0">${isFinite(a) ? fmt(a, kind) : '—'}</div>
          <span class="chip ${tone(d, 'up', 'pct')}">${arrow(d)} ${fmtDelta(d, 'pct')}</span> <span class="hint">${c.abbr} ${isFinite(b) ? fmt(b, kind) : '—'}</span></div>`; }).join('')}</div>` : skel(80)}
      </div>`;
  }

  function viewExplore() {
    const pt = rows('pageTypes'), pg = rows('pages'), qs = rows('queries');
    const crumbs = `<div class="crumbs"><span class="hint">Drill path:</span>
      ${state.pageType ? `<button class="crumb" data-act="clearType">${esc(state.pageType)} <span>×</span></button>` : '<span class="hint">All page types</span>'}
      ${state.page ? `<span class="hint">›</span><button class="crumb" data-act="clearPage">${esc(state.page)} <span>×</span></button>` : ''}</div>`;
    const t1 = (k) => rows(k)?.[0] || null;
    return `
      <div class="sec"><div class="num">3</div><h2>Page-Type Detail</h2><span class="sub">Click a type to filter pages and queries · change ${esc(vsText())}</span><span style="margin-left:auto">${crumbs}</span></div>
      <div class="card">${errBox('pageTypes')}${pt ? metricTable({ id: 'pt', rows: pt, nameField: f('page_type_group'), nameLabel: 'Page Type', cols: PAGE_COLS, selected: state.pageType, act: 'pageType', totalRow: t1('pageTypesTotal') }) : skel(260)}
        <div class="note" style="margin-top:10px"><b>Paid Clicks by page is estimated.</b> Google Ads doesn't report clicks by landing page, so each keyword's clicks are split across its ad group's landing pages by their share of ad clicks (about 12% exact, 88% estimated). Organic rank is min–max, not average.</div></div>
      <div class="sec"><div class="num">4</div><h2>Page-Level Detail</h2><span class="sub">${state.pageType ? `Pages in <b>${esc(state.pageType)}</b>` : 'Landing pages'} · click a page to see its queries</span>
        <input class="search" style="margin-left:auto" placeholder="Filter pages (contains)…" data-act="search" value="${esc(state.pageSearch)}"/></div>
      <div class="card">${errBox('pages')}${pg ? metricTable({ id: 'pg', rows: pg, nameField: f('landing_page'), nameLabel: 'Landing Page', cols: PAGE_COLS, selected: state.page, act: 'page', search: state.pageSearch, paged: true, totalRow: t1('pagesTotal') }) : skel(320)}</div>
      <div class="sec"><div class="num">5</div><h2>Query-Level Detail</h2><span class="sub">${state.page ? `Queries for <b>${esc(state.page)}</b> · organic only (Ads search terms have no page)` : state.pageType ? `Queries landing on ${esc(state.pageType)}` : 'Holistic, paid & organic'}</span></div>
      <div class="card">${errBox('queries')}${qs ? metricTable({ id: 'qs', rows: qs, nameField: f('query'), nameLabel: 'Search Query', cols: QUERY_COLS, paged: true, totalRow: t1('queriesTotal') }) : skel(320)}</div>`;
  }

  function viewAI() {
    const kr = rows('kpi')?.[0];
    const lt = rows('llmTrend'), lp = rows('llmPages');
    const share = kr && Number(kr[KPIS.sess.cy]) ? Number(kr[KPIS.llm.cy]) / (Number(kr[KPIS.sess.cy]) + Number(kr[KPIS.llm.cy])) : null;
    const max = lp ? Math.max(1, ...lp.map((r) => Number(r[KPIS.llm.cy]) || 0)) : 1;
    return `
      <div class="sec"><div class="num">6</div><h2>AI / LLM Visibility</h2><span class="sub">Where F5 shows up in generative answers (ChatGPT, Gemini, Perplexity, AI Overviews) · Amplitude LLM referrals</span></div>
      <div class="row c4">${['llm', 'llme', 'llmw'].map((k) => kpiCard(k, kr, undefined)).join('')}
        <div class="card kpi"><div class="top">${tag('AI')}${info('LLM referral sessions as a share of search + LLM sessions.')}</div><div class="name">AI share of search-like traffic</div>
          <div class="val">${share != null ? fmt(share, 'pct1') : '…'}</div><div class="meta">of ${kr ? fmt(Number(kr[KPIS.sess.cy]) + Number(kr[KPIS.llm.cy]), 'compact') : '…'} sessions</div></div></div>
      <div class="row c-hero">
        <div class="card"><div class="card-head"><div><h3>LLM / AI referrals — trailing 12 months</h3><div class="hint">All pages · respects Theater and GTM · always vs last year</div></div>
          <div class="end legend"><span><i class="cy"></i>This year</span><span><i class="ly"></i>Last year</span></div></div>
          ${errBox('llmTrend')}${lt ? columnChart(lt, { labels: lt.map((r) => { const d = new Date(`${r[f('report_month')]}-01T00:00:00Z`); return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' }); }), cy: KPIS.llm.cy, ly: KPIS.llm.ly, kind: 'compact' }) : skel(230)}</div>
        <div class="card"><div class="card-head"><div><h3>Top pages by LLM / AI referrals</h3><div class="hint">${esc(period().label)} · ${esc(vsText())}</div></div></div>
          ${errBox('llmPages')}${lp ? `<div class="insights">${lp.slice(0, 8).map((r) => `<div style="display:grid;grid-template-columns:1fr auto auto;gap:10px;align-items:center">
            <div style="min-width:0"><div style="font-weight:600;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(r[f('landing_page')])}">${esc(r[f('landing_page')])}</div>
              <div style="height:6px;border-radius:3px;background:var(--ai);opacity:.75;margin-top:5px;width:${(Number(r[KPIS.llm.cy]) || 0) / max * 100}%"></div></div>
            <b>${fmt(r[KPIS.llm.cy], 'compact')}</b>${chip(KPIS.llm, r[KPIS.llm.yoy])}</div>`).join('')}</div>` : skel(260)}</div>
      </div>
      <div class="callout">LLM referral sessions are a proxy for citations: a visit means an AI answer linked to F5. Pages that win here are the best candidates for structured, quotable content.</div>`;
  }

  function viewDefs() {
    const fr = (rows('fresh') || null)?.filter((r) => !RETIRED_SOURCES.includes(r[f('source')]));
    const fw = `<div class="tbl-wrap"><table class="t"><thead><tr><th>KPI framework</th>${STAGES.map((s) => `<th style="text-align:left">Stage ${s.n} · ${s.name}</th>`).join('')}</tr></thead><tbody>
      <tr><td><b>Channel role</b></td>${STAGES.map((s) => `<td style="white-space:normal;text-align:left">${s.role}</td>`).join('')}</tr>
      <tr><td><b>Quality / optimization signal</b></td><td colspan="3" style="text-align:center;color:var(--accent);font-weight:800;letter-spacing:.1em;background:var(--accent-wash)">★ ENGAGED SESSIONS</td></tr>
      <tr><td><b>Secondary KPIs</b></td>${STAGES.map((s) => `<td style="white-space:normal;text-align:left">${s.kpis.filter((k) => k !== 'es').map((k) => KPIS[k].label).join(' · ')}</td>`).join('')}</tr>
      <tr><td><b>Strategic outcome</b></td>${STAGES.map((s) => `<td style="white-space:normal;text-align:left">${s.outcome}</td>`).join('')}</tr></tbody></table></div>`;
    const defs = GLOSSARY.map(([t, n, d]) => `<div class="def">${tag(t)}<span class="dn">${n}</span><div class="dd">${d}</div></div>`);
    const half = Math.ceil(defs.length / 2);
    const lampOf = (d) => (d <= 2 ? 'ok' : d <= 7 ? 'lag' : 'stale');
    return `
      <div class="sec"><div class="num">7</div><h2>Glossary & Definitions</h2><span class="sub">KPI framework, metric definitions & labeling convention</span></div>
      <div class="callout" style="margin-bottom:16px"><b>Labeling convention:</b> metrics tagged <b>Paid</b> (SEM) or <b>Organic</b> (SEO) are channel-specific; everything else is <b>Holistic</b> (paid + organic). Cost metrics are "lower is better", so their change colors are reversed.</div>
      <div class="card" style="margin-bottom:16px">${fw}<div class="note" style="margin-top:10px"><b>Framework benefit:</b> standardizes intent measurement across channels while allowing optimizations toward the secondary metrics of each funnel stage.</div></div>
      <div class="row c2"><div class="card">${defs.slice(0, half).join('')}</div><div class="card">${defs.slice(half).join('')}</div></div>
      <div class="row c2">
        <div class="card"><div class="card-head"><div><h3>Data health</h3><div class="hint">Latest this-year day loaded, per source</div></div></div>
          ${errBox('fresh')}${fr ? fr.map((r) => { const d = Number(r['source_freshness.days_behind']); return `<div class="health"><span class="lamp ${lampOf(d)}"></span><span class="src">${esc(r[f('source')])}</span><span class="when">${longDate(r['source_freshness.max_report_date'])} · ${isNum(d) ? `${d}d behind` : 'no current data'}</span></div>`; }).join('') : skel(200)}
          <div class="health"><span class="lamp lag"></span><span class="src">Share of Voice</span><span class="when">awaiting source (to be confirmed by F5)</span></div></div>
        <div class="card"><div class="card-head"><div><h3>How the numbers work</h3></div></div><div class="note">
          <p><b>Comparison.</b> "Same days last year" uses last year's rows, stacked onto this year's calendar and capped at each source's latest day. "Same days previous quarter / month / week" compares the same window moved back by a quarter, a month or 7 days, up to the last loaded day.</p>
          <p><b>One owner per metric.</b> Sessions and engagement come from Amplitude, spend and paid clicks from Google Ads, organic clicks and rank from Search Console, MQLs and pipeline from the Marketo SEM file. They never double-count. Share of Voice is awaiting its new source.</p>
          <p><b>F5 fiscal calendar.</b> FY starts October 1: Fiscal QTD and YTD follow it.</p>
          <p><b>Known gaps.</b> Paid Clicks by page is estimated by ad group (Google Ads has no clicks by landing page). GSC theater is mostly "Unassigned". APCJ has no paid search. Key Site Actions (HVAs) start Apr 2026, and video actions Sep 7, 2026. MQLs and Pipeline are paid search only from Oct 2026 (almost no organic from Jul 2026).</p>
          <p><button class="seg" style="padding:6px 14px;border-radius:999px" data-act="openDash">Open the classic LookML dashboard ↗</button></p></div></div>
      </div>`;
  }

  // ------------------------------------------------------------------ shell
  function render() {
    const th = through();
    const p = period();
    const body = { overview: viewOverview, funnel: viewFunnel, explore: viewExplore, ai: viewAI, defs: viewDefs }[state.tab]();
    const focusEl = document.activeElement;
    const searching = focusEl && focusEl.dataset && focusEl.dataset.act === 'search';
    const caret = searching ? focusEl.selectionStart : null;
    el.className = `f5${state.dark ? ' dark' : ''}`;
    el.innerHTML = `
      <header class="hero">
        <div class="brand"><div class="logo">${logo}</div>
          <div><h1>Holistic Search Pulse</h1><div class="sub">Paid + Organic · North Star: <b>★ Engaged Sessions</b> · F5 × DEPT</div></div>
          <div class="hero-right">
            <span class="fresh"><i></i>${th ? `Data through ${longDate(th)}` : 'Loading…'}</span>
            <button class="icon-btn" data-act="refresh" title="Re-run queries">↻</button>
            <button class="icon-btn" data-act="dark" title="Toggle dark mode">${state.dark ? '☀' : '☾'}</button>
          </div></div>
        <nav class="tabs">${TABS.map(([k, l]) => `<button class="tab ${state.tab === k ? 'on' : ''}" data-act="tab" data-v="${k}">${l}</button>`).join('')}</nav>
      </header>
      <div class="bar">
        <div class="grp"><label>Period</label><select class="select" data-act="period">${PERIODS.map((x) => `<option value="${x.key}" ${x.key === state.period ? 'selected' : ''}>${x.label}</option>`).join('')}</select></div>
        <div class="grp"><label>Compare</label><select class="select" data-act="compare">${COMPARES.map((x) => `<option value="${x.key}" ${x.key === state.compare ? 'selected' : ''}>${x.label}</option>`).join('')}</select>
          ${prior() && th ? `<span class="compare">${esc(rangeText(curRange()))} <b>vs</b> ${esc(rangeText(prevRange()))}</span>` : ''}</div>
        <div class="grp"><label>Theater</label><div class="seg">
          <button class="${state.theaters.length ? '' : 'on'}" data-act="theaterAll">Global</button>
          ${THEATERS.map((t) => `<button class="${state.theaters.includes(t) ? 'on' : ''}" data-act="theater" data-v="${t}">${t}</button>`).join('')}</div></div>
        <div class="grp"><label>GTM</label><div class="seg">
          <button class="${state.gtm.length ? '' : 'on'}" data-act="gtmAll">All</button>
          ${GTM.map((t) => `<button class="${state.gtm.includes(t) ? 'on' : ''}" data-act="gtm" data-v="${t}">${t}</button>`).join('')}</div></div>
        <div class="grp" style="margin-left:auto"><label>Lens</label><div class="seg lens">
          ${Object.entries(LENSES).map(([k, v]) => `<button class="${state.lens === k ? 'on' : ''}" data-act="lens" data-v="${k}">${v.label}</button>`).join('')}</div></div>
      </div>
      <main class="page">${through() && crossesBreak() ? `<div class="brk-banner"><b>⚠ Not like-for-like:</b> F5 moved web analytics from Adobe to Amplitude on September 7, 2026. The engaged-session rule is the same, but one-page visits can now be timed, cookie decliners drop out of Organic / Paid and display traffic fell away (engagement rate 13% → 71%). F5 advises treating Sep 7 as a new baseline. Comparisons marked ⚠ (Engaged Sessions, Sessions, Engagement Rate, Return Visitors, Natural Search Visits, Cost / Engaged Session) reach back before that change. For a fair read, compare periods after Sep 7 (e.g. Last 28 days vs previous month), or use page views and form fills for YoY.</div>` : ''}${body}
        <div class="foot">F5 Holistic Search Pulse · ${esc(p.label)} · ${esc(cmp().label)} · Google Ads · Search Console · Amplitude · Marketo SEM · built by DEPT</div></main>`;
    if (searching) {
      const s = el.querySelector('[data-act="search"]');
      if (s) { s.focus(); s.setSelectionRange(caret, caret); }
    }
  }

  // ------------------------------------------------------------------ events
  const toggle = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const resetPager = () => { state.pager = { pg: 0, qs: 0 }; };
  const go = () => { persist(); render(); refresh(); };
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]');
    if (!t || t.tagName === 'SELECT' || t.tagName === 'INPUT' || t.disabled) return;
    const v = t.dataset.v;
    switch (t.dataset.act) {
      case 'tab': state.tab = v; window.scrollTo?.(0, 0); break;
      case 'theater': state.theaters = toggle(state.theaters, v); resetPager(); break;
      case 'theaterAll': state.theaters = []; resetPager(); break;
      case 'gtm': state.gtm = toggle(state.gtm, v); resetPager(); break;
      case 'gtmAll': state.gtm = []; resetPager(); break;
      case 'lens': state.lens = v; if (!LENSES[v].cards.includes(state.focus) || KPIS[state.focus].awaiting) state.focus = LENSES[v].cards.find((k) => !KPIS[k].awaiting); break;
      case 'focus': state.focus = v; if (state.tab !== 'overview') state.tab = 'overview'; else window.scrollTo?.({ top: 0, behavior: 'smooth' }); break;
      case 'dark': state.dark = !state.dark; break;
      case 'refresh': state.data = {}; break;
      case 'pageType': state.pageType = state.pageType === v ? null : v; state.page = null; resetPager(); break;
      case 'page': state.page = state.page === v ? null : v; state.pager.qs = 0; break;
      case 'clearType': state.pageType = null; state.page = null; resetPager(); break;
      case 'clearPage': state.page = null; state.pager.qs = 0; break;
      case 'pageNav': state.pager[t.dataset.id] = Math.max(0, (state.pager[t.dataset.id] || 0) + Number(v)); render(); return;
      case 'sort': {
        const cur = state.sorts[t.dataset.id];
        state.sorts[t.dataset.id] = { key: v, asc: cur && cur.key === v ? !cur.asc : false };
        state.pager[t.dataset.id] = 0;
        render(); return;
      }
      case 'openDash': host.openDashboard?.(); return;
      default: return;
    }
    go();
  });
  el.addEventListener('change', (e) => {
    if (e.target.dataset.act === 'period') { state.period = e.target.value; resetPager(); go(); }
    if (e.target.dataset.act === 'compare') { state.compare = e.target.value; go(); }
  });
  let debounce;
  el.addEventListener('input', (e) => {
    if (e.target.dataset.act !== 'search') return;
    clearTimeout(debounce);
    const val = e.target.value;
    debounce = setTimeout(() => { state.pageSearch = val; state.pager.pg = 0; render(); }, 150);
  });

  render();
  refresh();
  return { state, render, refresh };
}
