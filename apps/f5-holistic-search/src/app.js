// F5 Holistic Search Pulse — the app. No framework: one state object, one render(), event delegation.
import css from './styles.css';
import logoSvg from '../../../assets/f5-logo.svg';

const logo = logoSvg.replace(/<\?xml[^>]*\?>/, '').replace('<svg ', '<svg width="100%" height="100%" ');
import {
  f, PERIODS, THEATERS, GTM, KPIS, LENSES, STAGES, PAGE_COLS, QUERY_COLS, RANK, GLOSSARY,
} from './model.js';
import { fmt, fmtDelta, tone, arrow, esc, shortDate, longDate, isNum } from './format.js';
import { sparkline, trendChart, columnChart } from './charts.js';

const TABS = [
  ['overview', 'Overview'], ['funnel', 'Funnel'], ['explore', 'Pages & Queries'], ['ai', 'AI Visibility'], ['defs', 'Definitions & Data'],
];
const GRAIN = { day: f('report_date'), week: f('report_week'), month: f('report_month') };
const STORE = 'f5-holistic-pulse:v1';

export function createApp(root, api, host = {}) {
  const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; } })();
  const state = {
    tab: 'overview', period: 'fqtd', theaters: [], gtm: [], lens: 'holistic', focus: 'es', dark: false,
    pageType: null, page: null, pageSearch: '', sorts: {}, ...saved, data: {}, errors: {},
  };
  const persist = () => {
    const { tab, period, theaters, gtm, lens, dark } = state;
    try { localStorage.setItem(STORE, JSON.stringify({ tab, period, theaters, gtm, lens, dark })); } catch { /* storage off */ }
  };

  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
  const el = document.createElement('div');
  el.className = 'f5';
  root.appendChild(el);

  // ------------------------------------------------------------------ queries
  const period = () => PERIODS.find((p) => p.key === state.period) || PERIODS[0];
  const baseFilters = ({ theater = true } = {}) => {
    const out = { [f('report_date')]: period().expr };
    if (theater && state.theaters.length) out[f('theater')] = state.theaters.join(',');
    if (state.gtm.length) out[f('gtm_pillar')] = state.gtm.join(',');
    return out;
  };
  const allKpiFields = () => Object.values(KPIS).flatMap((k) => [k.cy, k.ly, k.yoy]);

  const Q = {
    kpi: () => ({ fields: [...allKpiFields(), f('data_through')], filters: baseFilters() }),
    trend: () => {
      const g = GRAIN[period().grain];
      return { fields: [g, ...Object.values(KPIS).flatMap((k) => [k.cy, k.ly])], filters: baseFilters(), sorts: [g], limit: 500 };
    },
    theater: () => ({
      fields: [f('theater'), ...['es', 'cs', 'sov', 'mql', 'cpes', 'cpmql', 'nsv', 'nswfs'].flatMap((k) => [KPIS[k].cy, KPIS[k].yoy])],
      filters: baseFilters({ theater: false }), sorts: [f('theater')], limit: 20,
    }),
    pageTypes: () => ({
      fields: [f('page_type_group'), ...PAGE_COLS.flatMap((c) => [c.cy, c.yoy]), RANK],
      filters: baseFilters(), sorts: [f('page_type_group')], limit: 30,
    }),
    pages: () => ({
      fields: [f('landing_page'), ...PAGE_COLS.flatMap((c) => [c.cy, c.yoy]), RANK],
      filters: { ...baseFilters(), [f('landing_page')]: '-NULL', ...(state.pageType ? { [f('page_type_group')]: state.pageType } : {}) },
      sorts: [`${PAGE_COLS[0].cy} desc`], limit: 200,
    }),
    queries: () => ({
      fields: [f('query'), ...QUERY_COLS.flatMap((c) => [c.cy, c.yoy]), RANK],
      filters: {
        ...baseFilters(), [f('query')]: '-NULL',
        ...(state.page ? { [f('landing_page')]: state.page } : state.pageType ? { [f('page_type_group')]: state.pageType } : {}),
      },
      sorts: [`${QUERY_COLS[0].cy} desc`], limit: 200,
    }),
    llmTrend: () => {
      const filters = { ...baseFilters(), [f('report_date')]: '12 months' };
      return { fields: [f('report_month'), KPIS.llm.cy, KPIS.llm.ly], filters, sorts: [f('report_month')], limit: 24 };
    },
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
    explore: ['pageTypes', 'pages', 'queries'],
    ai: ['kpi', 'llmTrend', 'llmPages'],
    defs: ['fresh', 'kpi'],
  };

  const inflight = {};
  async function load(key) {
    const q = Q[key]();
    const sig = JSON.stringify(q);
    if (state.data[key]?.sig === sig || inflight[key] === sig) return;
    inflight[key] = sig;
    delete state.errors[key];
    try {
      const rows = await api.run(q);
      if (inflight[key] !== sig) return; // a newer request superseded this one
      state.data[key] = { sig, rows };
    } catch (e) {
      if (inflight[key] !== sig) return;
      state.errors[key] = (e && e.message) || String(e);
    }
    delete inflight[key];
    render();
  }
  const refresh = () => { (NEEDS[state.tab] || []).forEach(load); if (!state.data.kpi) load('kpi'); };
  const rows = (k) => (state.data[k] && state.data[k].sig === JSON.stringify(Q[k]()) ? state.data[k].rows : null);
  const stale = (k) => state.data[k] && state.data[k].sig !== JSON.stringify(Q[k]());

  // ------------------------------------------------------------------ pieces
  const chip = (k, v) => `<span class="chip ${tone(v, k.good, k.kind)}">${arrow(v)} ${fmtDelta(v, k.kind)}</span>`;
  const tag = (t) => `<span class="tag ${t}">${t === 'Holistic' ? '★ ' : ''}${t}</span>`;
  const info = (t) => `<span class="info" data-tip="${esc(t)}">i</span>`;
  const skel = (h = 120) => `<div class="skel" style="height:${h}px"></div>`;
  const errBox = (k) => (state.errors[k] ? `<div class="err">Could not load: ${esc(state.errors[k])}</div>` : '');

  function kpiCard(key, k0, trendRows) {
    const k = KPIS[key];
    const r = k0 || {};
    const cy = trendRows ? trendRows.map((x) => x[k.cy]) : [];
    const ly = trendRows ? trendRows.map((x) => x[k.ly]) : [];
    return `<div class="card kpi ${k.star ? 'star' : ''} ${state.focus === key ? 'sel' : ''} fade-in" data-act="focus" data-v="${key}">
      <div class="top">${tag(k.tag)}${k.pending ? '<span class="pending">pending approval</span>' : ''}${info(k.desc)}</div>
      <div class="name">${k.star ? '★ ' : ''}${k.label}</div>
      <div class="val">${k0 ? fmt(r[k.cy], k.fmt) : '<span class="skel" style="display:inline-block;width:110px;height:28px"></span>'}</div>
      <div class="meta">${k0 ? `${chip(k, r[k.yoy])}<span>LY ${fmt(r[k.ly], k.fmt)}</span>` : ''}</div>
      ${trendRows ? sparkline(cy, ly, { id: key }) : '<div class="skel" style="height:46px"></div>'}
    </div>`;
  }

  function insights(r, pt) {
    if (!r) return [skel(60), skel(60), skel(60)].join('');
    const out = [];
    const core = LENSES.holistic.cards.map((key) => ({ key, k: KPIS[key], v: Number(r[KPIS[key].yoy]) }))
      .filter((x) => isNum(r[x.k.yoy]) && x.k.kind === 'pct');
    const scored = core.map((x) => ({ ...x, t: tone(x.v, x.k.good, x.k.kind), mag: Math.abs(x.v) })).sort((a, b) => b.mag - a.mag);
    const best = scored.find((x) => x.t === 'good');
    const worst = scored.find((x) => x.t === 'bad');
    if (best) out.push({ c: 'good', i: '▲', t: `${best.k.label} ${fmtDelta(best.v, 'pct')} vs last year`, d: `${fmt(r[best.k.cy], best.k.fmt)} this period against ${fmt(r[best.k.ly], best.k.fmt)} in the same window last year.` });
    if (worst) out.push({ c: 'bad', i: '▼', t: `${worst.k.label} ${fmtDelta(worst.v, 'pct')} vs last year`, d: `${fmt(r[worst.k.cy], worst.k.fmt)} vs ${fmt(r[worst.k.ly], worst.k.fmt)}. ${worst.k.good === 'down' ? 'Cost is up: lower is better here.' : 'Worth a look in Pages & Queries.'}` });
    const es = Number(r[KPIS.es.yoy]), cost = Number(r[KPIS.spend.yoy]);
    if (isNum(r[KPIS.es.yoy]) && isNum(r[KPIS.spend.yoy])) {
      const lev = es - cost;
      out.push({ c: lev >= 0 ? 'good' : 'bad', i: '⚖', t: lev >= 0 ? 'Engagement is outgrowing spend' : 'Spend is outgrowing engagement',
        d: `Paid spend ${fmtDelta(cost, 'pct')} while holistic engaged sessions moved ${fmtDelta(es, 'pct')}.` });
    }
    if (pt && pt.length) {
      const c = PAGE_COLS[0];
      const g = pt.filter((x) => isNum(x[c.yoy]) && Number(x[c.cy]) > 500).sort((a, b) => Number(b[c.yoy]) - Number(a[c.yoy]))[0];
      if (g) out.push({ c: 'neutral', i: '◎', t: `${g[f('page_type_group')]} lead page-type growth`, d: `${fmt(g[c.cy], 'compact')} holistic clicks, ${fmtDelta(g[c.yoy], 'pct')} YoY.` });
    }
    if (!isNum(r[KPIS.sov.cy])) out.push({ c: 'neutral', i: 'i', t: 'Share of Voice is waiting on Semrush', d: 'The Semrush feed has no rows for this window yet, so SOV shows "—".' });
    return out.slice(0, 4).map((x) => `<div class="ins ${x.c} fade-in"><div class="dot">${x.i}</div><div><div class="t">${esc(x.t)}</div><div class="d">${esc(x.d)}</div></div></div>`).join('');
  }

  function sortRows(id, list, cols, defKey) {
    const s = state.sorts[id] || { key: defKey, asc: false };
    const col = cols.find((c) => c.cy === s.key || c.key === s.key);
    if (!col) return { list, s };
    const field = col.cy || col.field;
    const out = [...list].sort((a, b) => {
      const x = a[field], y = b[field];
      if (typeof x === 'string' || typeof y === 'string') return s.asc ? String(x).localeCompare(String(y)) : String(y).localeCompare(String(x));
      return s.asc ? (Number(x) || 0) - (Number(y) || 0) : (Number(y) || 0) - (Number(x) || 0);
    });
    return { list: out, s };
  }

  // Generic metric table: first column a name, then value+YoY pairs, optional rank, a total row.
  function metricTable({ id, rows: list, nameField, nameLabel, cols, selected, act, rank = true, total = true, search = '' }) {
    const visible = cols.filter((c) => !c.lens || state.lens === 'holistic' || c.lens === state.lens);
    let data = search ? list.filter((r) => String(r[nameField] || '').toLowerCase().includes(search.toLowerCase())) : list;
    const sorted = sortRows(id, data, [{ key: 'name', field: nameField }, ...visible], visible[0].cy);
    data = sorted.list;
    const max = Math.max(1, ...data.map((r) => Number(r[visible[0].cy]) || 0));
    const sumCol = (c) => data.reduce((s, r) => s + (Number(r[c.cy]) || 0), 0);
    const th = (key, label) => `<th data-act="sort" data-id="${id}" data-v="${key}" class="${sorted.s.key === key ? `sorted ${sorted.s.asc ? 'asc' : ''}` : ''}">${label}</th>`;
    return `<div class="tbl-wrap"><table class="t"><thead><tr>${th(nameField, nameLabel)}${visible.map((c) => th(c.cy, c.label)).join('')}${rank ? '<th>Organic Rank</th>' : ''}</tr></thead><tbody>
      ${data.map((r) => {
        const name = r[nameField] ?? '(none)';
        return `<tr class="${act ? 'click' : ''} ${selected === name ? 'sel' : ''}" ${act ? `data-act="${act}" data-v="${esc(name)}"` : ''}>
          <td class="name" title="${esc(name)}">${esc(name)}</td>
          ${visible.map((c) => {
            const t = tone(r[c.yoy], 'up', 'pct');
            const val = fmt(r[c.cy], c.fmt);
            const y = `<span class="y ${t}">${isNum(r[c.yoy]) ? `${arrow(r[c.yoy])}${fmtDelta(r[c.yoy], 'pct')}` : ''}</span>`;
            return c.bar ? `<td><div class="bar-cell">${val}${y}<div class="b" style="width:${Math.max(2, (Number(r[c.cy]) || 0) / max * 70)}px"></div></div></td>` : `<td>${val}${y}</td>`;
          }).join('')}
          ${rank ? `<td class="muted">${esc(r[RANK] ?? '—')}</td>` : ''}
        </tr>`;
      }).join('') || `<tr><td colspan="${visible.length + 2}" class="empty">No rows for this selection.</td></tr>`}
      ${total && data.length ? `<tr class="total"><td>Total (${data.length})</td>${visible.map((c) => `<td>${fmt(sumCol(c), c.fmt)}</td>`).join('')}${rank ? '<td></td>' : ''}</tr>` : ''}
    </tbody></table></div>`;
  }

  // ------------------------------------------------------------------ views
  function viewOverview() {
    const kr = rows('kpi')?.[0];
    const tr = rows('trend');
    const g = period().grain;
    const fk = KPIS[state.focus] || KPIS.es;
    const lab = (tr || []).map((x) => (g === 'month' ? String(x[GRAIN.month]) : shortDate(x[GRAIN[g]])));
    const north = `<div class="card north fade-in">
      <div class="card-head" style="margin:0"><div><div class="label">${fk.key === 'es' ? '★ North Star · ' : ''}${fk.tag} · ${esc(period().label)}</div>
        <div class="big">${kr ? fmt(kr[fk.cy], fk.fmt) : '…'}</div>
        <div class="vs">${kr ? `${chip(fk, kr[fk.yoy])} &nbsp;vs ${fmt(kr[fk.ly], fk.fmt)} last year · ${esc(fk.label)}` : ''}</div></div>
        <div class="end legend" style="color:#BDBDC2"><span><i class="cy"></i>This year</span><span><i class="ly"></i>Last year</span></div></div>
      ${tr ? trendChart(tr, { labels: lab, cy: fk.cy, ly: fk.ly, kind: fk.fmt }) : skel(220)}
      <div class="pills">${['er', 'sess', 'mqls', 'pipe'].map((k) => `<div class="pill"><div class="k">${KPIS[k].label}</div><div class="v">${kr ? fmt(kr[KPIS[k].cy], KPIS[k].fmt) : '…'} ${kr ? `<span style="font-size:11px">${chip(KPIS[k], kr[KPIS[k].yoy])}</span>` : ''}</div></div>`).join('')}</div>
    </div>`;
    const ins = `<div class="card"><div class="card-head"><div><h3>What moved</h3><div class="hint">Auto-generated from this period vs the same days last year</div></div></div>
      <div class="insights">${insights(kr, rows('pageTypes'))}</div></div>`;
    const cards = LENSES[state.lens].cards.map((k) => kpiCard(k, kr, tr)).join('');
    const th = rows('theater');
    const tcols = ['es', 'cs', 'sov', 'mql', 'cpes', 'cpmql', 'nsv', 'nswfs'].map((k) => KPIS[k]);
    const theaterTbl = th ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Theater</th>${tcols.map((k) => `<th>${k.key === 'es' ? '★ ' : ''}${k.label}</th><th>YoY</th>`).join('')}</tr></thead><tbody>
      ${th.map((r) => { const name = r[f('theater')] || '(none)'; const on = state.theaters.includes(name);
        const unsupported = name === 'APCJ';
        return `<tr class="click ${on ? 'sel' : ''}" data-act="theater" data-v="${esc(name)}"><td>${esc(name)}${unsupported ? ' <span class="pending" title="APCJ has no paid search">no paid</span>' : ''}</td>
        ${tcols.map((k) => { const t = tone(r[k.yoy], k.good, k.kind); return `<td>${fmt(r[k.cy], k.fmt)}</td><td class="${t === 'good' ? 'heat-good' : t === 'bad' ? 'heat-bad' : ''}"><span class="y ${t}">${isNum(r[k.yoy]) ? `${arrow(r[k.yoy])} ${fmtDelta(r[k.yoy], k.kind)}` : '–'}</span></td>`; }).join('')}</tr>`; }).join('')}
      ${kr ? `<tr class="total"><td>Global total</td>${tcols.map((k) => `<td>${fmt(kr[k.cy], k.fmt)}</td><td><span class="y ${tone(kr[k.yoy], k.good, k.kind)}">${isNum(kr[k.yoy]) ? `${arrow(kr[k.yoy])} ${fmtDelta(kr[k.yoy], k.kind)}` : '–'}</span></td>`).join('')}</tr>` : ''}
      </tbody></table></div>` : (errBox('theater') || skel(220));
    return `
      <div class="row c-hero">${north}${ins}</div>
      <div class="sec"><div class="num">1</div><h2>General Performance</h2><span class="sub">Click a card to chart it above · Paid / Organic tags are channel-specific, untagged = Holistic</span>
        <span style="margin-left:auto" class="legend"><span><i class="cy"></i>This year</span><span><i class="ly"></i>Last year</span><span>Cost: lower is better</span></span></div>
      ${errBox('kpi')}
      <div class="row c4">${cards}</div>
      <div class="card"><div class="card-head"><div><h3>General performance by theater</h3><div class="hint">Click a theater to filter the whole app · GSC rows are mostly "Unassigned" upstream, so organic share is global</div></div></div>${theaterTbl}</div>`;
  }

  function viewFunnel() {
    const kr = rows('kpi')?.[0];
    const tr = rows('trend');
    const chev = `<div class="funnel">${STAGES.map((s) => `<div class="stage s${s.n}"><div class="n">STAGE ${s.n}</div><div class="nm">${s.name}</div><div class="sb">${s.sub}</div></div>`).join('')}</div>`;
    const colors = ['var(--st1)', 'var(--st2)', 'var(--st3)'];
    const cards = STAGES.map((s, i) => `<div class="card stage-card fade-in" style="--c:${colors[i]}">
      <div class="card-head"><div><h3>${s.name}</h3><div class="hint">${s.sub}</div></div></div>
      <div class="role">${s.role}</div>
      ${s.kpis.map((key) => { const k = KPIS[key]; return `<div class="metric-line"><div><div class="mn">${k.star ? '★ ' : ''}${k.label} ${k.pending ? '<span class="pending">pending</span>' : ''}</div>
        <div style="margin-top:4px">${kr ? chip(k, kr[k.yoy]) : ''}</div></div>
        <div style="width:110px">${tr ? sparkline(tr.map((x) => x[k.cy]), tr.map((x) => x[k.ly]), { w: 110, h: 34, id: `f${key}` }) : ''}</div>
        <div class="mv">${kr ? fmt(kr[k.cy], k.fmt) : '…'}</div></div>`; }).join('')}
      <div class="outcome"><b>Strategic outcome:</b> ${s.outcome}</div></div>`).join('');
    const conv = kr ? [
      ['Engaged session → Web form submit', Number(kr[KPIS.wfs.cy]) / Number(kr[KPIS.es.cy]), Number(kr[KPIS.wfs.ly]) / Number(kr[KPIS.es.ly]), 'pct2'],
      ['Web form submit → MQL', Number(kr[KPIS.mqls.cy]) / Number(kr[KPIS.wfs.cy]), Number(kr[KPIS.mqls.ly]) / Number(kr[KPIS.wfs.ly]), 'pct1'],
      ['Pipeline per MQL', Number(kr[KPIS.pipe.cy]) / Number(kr[KPIS.mqls.cy]), Number(kr[KPIS.pipe.ly]) / Number(kr[KPIS.mqls.ly]), 'usdc'],
      ['Pipeline per $1 paid spend', Number(kr[KPIS.pipe.cy]) / Number(kr[KPIS.spend.cy]), Number(kr[KPIS.pipe.ly]) / Number(kr[KPIS.spend.ly]), 'usd2'],
    ] : null;
    return `
      <div class="sec"><div class="num">2</div><h2>Funnel Performance by Stage</h2><span class="sub">Awareness Capture → Demand Consideration → Demand Capture</span></div>
      ${chev}
      <div class="north-strip">★ ENGAGED SESSIONS — THE UNIVERSAL QUALITY SIGNAL ACROSS ALL THREE STAGES</div>
      <div class="row c3">${cards}</div>
      <div class="card"><div class="card-head"><div><h3>Stage-to-stage conversion</h3><div class="hint">How efficiently engaged search traffic turns into leads and pipeline</div></div></div>
        ${conv ? `<div class="row c4" style="margin:0">${conv.map(([n, a, b, kind]) => { const d = isFinite(a) && isFinite(b) && b ? a / b - 1 : null;
          return `<div><div class="hint">${n}</div><div style="font-family:var(--display);font-size:26px;font-weight:800;margin:4px 0">${isFinite(a) ? fmt(a, kind) : '—'}</div>
          <span class="chip ${tone(d, 'up', 'pct')}">${arrow(d)} ${fmtDelta(d, 'pct')}</span> <span class="hint">LY ${isFinite(b) ? fmt(b, kind) : '—'}</span></div>`; }).join('')}</div>` : skel(80)}
      </div>`;
  }

  function viewExplore() {
    const pt = rows('pageTypes'), pg = rows('pages'), qs = rows('queries');
    const crumbs = `<div class="crumbs"><span class="hint">Drill path:</span>
      ${state.pageType ? `<button class="crumb" data-act="clearType">${esc(state.pageType)} <span>×</span></button>` : '<span class="hint">All page types</span>'}
      ${state.page ? `<span class="hint">›</span><button class="crumb" data-act="clearPage">${esc(state.page)} <span>×</span></button>` : ''}</div>`;
    return `
      <div class="sec"><div class="num">3</div><h2>Page-Type Detail</h2><span class="sub">Click a type to filter pages and queries</span><span style="margin-left:auto">${crumbs}</span></div>
      <div class="card">${errBox('pageTypes')}${pt ? metricTable({ id: 'pt', rows: pt, nameField: f('page_type_group'), nameLabel: 'Page Type', cols: PAGE_COLS, selected: state.pageType, act: 'pageType' }) : skel(260)}
        <div class="note" style="margin-top:10px">Google Ads rows carry no landing page, so paid shows as Amplitude paid landing sessions and Holistic Clicks on page tables is effectively organic. Organic rank is min–max, not average.</div></div>
      <div class="sec"><div class="num">4</div><h2>Page-Level Detail</h2><span class="sub">${state.pageType ? `Pages in <b>${esc(state.pageType)}</b>` : 'Top 200 landing pages'} · click a page to see its queries</span>
        <input class="search" style="margin-left:auto" placeholder="Filter pages (contains)…" data-act="search" value="${esc(state.pageSearch)}"/></div>
      <div class="card">${errBox('pages')}${pg ? metricTable({ id: 'pg', rows: pg, nameField: f('landing_page'), nameLabel: 'Landing Page', cols: PAGE_COLS, selected: state.page, act: 'page', search: state.pageSearch }) : skel(320)}</div>
      <div class="sec"><div class="num">5</div><h2>Query-Level Detail</h2><span class="sub">${state.page ? `Queries for <b>${esc(state.page)}</b> · organic only (Ads search terms have no page)` : state.pageType ? `Queries landing on ${esc(state.pageType)}` : 'Top 200 queries · holistic, paid & organic'}</span></div>
      <div class="card">${errBox('queries')}${qs ? metricTable({ id: 'qs', rows: qs, nameField: f('query'), nameLabel: 'Search Query', cols: QUERY_COLS }) : skel(320)}</div>`;
  }

  function viewAI() {
    const kr = rows('kpi')?.[0];
    const lt = rows('llmTrend'), lp = rows('llmPages');
    const share = kr && Number(kr[KPIS.sess.cy]) ? Number(kr[KPIS.llm.cy]) / (Number(kr[KPIS.sess.cy]) + Number(kr[KPIS.llm.cy])) : null;
    const max = lp ? Math.max(1, ...lp.map((r) => Number(r[KPIS.llm.cy]) || 0)) : 1;
    return `
      <div class="sec"><div class="num">6</div><h2>AI / LLM Visibility</h2><span class="sub">Where F5 shows up in generative answers (ChatGPT, Gemini, Perplexity, AI Overviews) · Amplitude LLM referrals</span></div>
      <div class="row c4">${['llm', 'llme', 'llmw'].map((k) => kpiCard(k, kr, null).replace(/<div class="skel" style="height:46px"><\/div>/, '')).join('')}
        <div class="card kpi"><div class="top">${tag('AI')}${info('LLM referral sessions as a share of search + LLM sessions.')}</div><div class="name">AI share of search-like traffic</div>
          <div class="val">${share != null ? fmt(share, 'pct1') : '…'}</div><div class="meta">of ${kr ? fmt(Number(kr[KPIS.sess.cy]) + Number(kr[KPIS.llm.cy]), 'compact') : '…'} sessions</div></div></div>
      <div class="row c-hero">
        <div class="card"><div class="card-head"><div><h3>LLM / AI referrals — trailing 12 months</h3><div class="hint">All pages · respects Theater and GTM</div></div>
          <div class="end legend"><span><i class="cy"></i>This year</span><span><i class="ly"></i>Last year</span></div></div>
          ${errBox('llmTrend')}${lt ? columnChart(lt, { labels: lt.map((r) => { const d = new Date(`${r[f('report_month')]}-01T00:00:00Z`); return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' }); }), cy: KPIS.llm.cy, ly: KPIS.llm.ly, kind: 'compact' }) : skel(230)}</div>
        <div class="card"><div class="card-head"><div><h3>Top pages by LLM / AI referrals</h3><div class="hint">${esc(period().label)}</div></div></div>
          ${errBox('llmPages')}${lp ? `<div class="insights">${lp.slice(0, 8).map((r) => `<div style="display:grid;grid-template-columns:1fr auto auto;gap:10px;align-items:center">
            <div style="min-width:0"><div style="font-weight:600;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(r[f('landing_page')])}">${esc(r[f('landing_page')])}</div>
              <div style="height:6px;border-radius:3px;background:var(--ai);opacity:.75;margin-top:5px;width:${(Number(r[KPIS.llm.cy]) || 0) / max * 100}%"></div></div>
            <b>${fmt(r[KPIS.llm.cy], 'compact')}</b>${chip(KPIS.llm, r[KPIS.llm.yoy])}</div>`).join('')}</div>` : skel(260)}</div>
      </div>
      <div class="callout">LLM referral sessions are a proxy for citations: a visit means an AI answer linked to F5. Pages that win here are the best candidates for structured, quotable content.</div>`;
  }

  function viewDefs() {
    const fr = rows('fresh');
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
      <div class="callout" style="margin-bottom:16px"><b>Labeling convention:</b> metrics tagged <b>Paid</b> (SEM) or <b>Organic</b> (SEO) are channel-specific; everything else is <b>Holistic</b> (paid + organic). Cost metrics are "lower is better", so their YoY colors are reversed.</div>
      <div class="card" style="margin-bottom:16px">${fw}<div class="note" style="margin-top:10px"><b>Framework benefit:</b> standardizes intent measurement across channels while allowing optimizations toward the secondary metrics of each funnel stage.</div></div>
      <div class="row c2"><div class="card">${defs.slice(0, half).join('')}</div><div class="card">${defs.slice(half).join('')}</div></div>
      <div class="row c2">
        <div class="card"><div class="card-head"><div><h3>Data health</h3><div class="hint">Latest this-year day loaded, per source</div></div></div>
          ${errBox('fresh')}${fr ? fr.map((r) => { const d = Number(r['source_freshness.days_behind']); return `<div class="health"><span class="lamp ${lampOf(d)}"></span><span class="src">${esc(r[f('source')])}</span><span class="when">${longDate(r['source_freshness.max_report_date'])} · ${isNum(d) ? `${d}d behind` : 'no current data'}</span></div>`; }).join('') : skel(200)}</div>
        <div class="card"><div class="card-head"><div><h3>How the numbers work</h3></div></div><div class="note">
          <p><b>YoY on the same days.</b> Last year's rows are stacked onto this year's calendar in the source table and capped at each source's latest day, so a quarter-to-date window compares like with like.</p>
          <p><b>One owner per metric.</b> Sessions and engagement come from Amplitude, spend and paid clicks from Google Ads, organic clicks and rank from Search Console, SOV from Semrush, MQLs and pipeline from Marketo. They never double-count.</p>
          <p><b>F5 fiscal calendar.</b> FY starts October 1: Fiscal QTD and YTD follow it.</p>
          <p><b>Known gaps.</b> Google Ads has no landing page (paid shows as landing sessions on page tables). GSC theater is mostly "Unassigned". APCJ has no paid search. Key Site Actions await F5's framework.</p>
          <p><button class="seg" style="padding:6px 14px;border-radius:999px" data-act="openDash">Open the classic LookML dashboard ↗</button></p></div></div>
      </div>`;
  }

  // ------------------------------------------------------------------ shell
  function render() {
    const kr = rows('kpi')?.[0];
    const through = kr && kr[f('data_through')];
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
            <span class="fresh"><i></i>${through ? `Data through ${longDate(through)}` : 'Loading…'}</span>
            <button class="icon-btn" data-act="refresh" title="Re-run queries">↻</button>
            <button class="icon-btn" data-act="dark" title="Toggle dark mode">${state.dark ? '☀' : '☾'}</button>
          </div></div>
        <nav class="tabs">${TABS.map(([k, l]) => `<button class="tab ${state.tab === k ? 'on' : ''}" data-act="tab" data-v="${k}">${l}</button>`).join('')}</nav>
      </header>
      <div class="bar">
        <div class="grp"><label>Period</label><select class="select" data-act="period">${PERIODS.map((x) => `<option value="${x.key}" ${x.key === state.period ? 'selected' : ''}>${x.label}</option>`).join('')}</select>
          <span class="compare">vs <b>same days last year</b></span></div>
        <div class="grp"><label>Theater</label><div class="seg">
          <button class="${state.theaters.length ? '' : 'on'}" data-act="theaterAll">Global</button>
          ${THEATERS.map((t) => `<button class="${state.theaters.includes(t) ? 'on' : ''}" data-act="theater" data-v="${t}">${t}</button>`).join('')}</div></div>
        <div class="grp"><label>GTM</label><div class="seg">
          <button class="${state.gtm.length ? '' : 'on'}" data-act="gtmAll">All</button>
          ${GTM.map((t) => `<button class="${state.gtm.includes(t) ? 'on' : ''}" data-act="gtm" data-v="${t}">${t}</button>`).join('')}</div></div>
        <div class="grp" style="margin-left:auto"><label>Lens</label><div class="seg lens">
          ${Object.entries(LENSES).map(([k, v]) => `<button class="${state.lens === k ? 'on' : ''}" data-act="lens" data-v="${k}">${v.label}</button>`).join('')}</div></div>
      </div>
      <main class="page">${body}
        <div class="foot">F5 Holistic Search Pulse · ${esc(p.label)} · Google Ads · Search Console · Semrush · Amplitude · Marketo · built by DEPT</div></main>`;
    if (searching) {
      const s = el.querySelector('[data-act="search"]');
      if (s) { s.focus(); s.setSelectionRange(caret, caret); }
    }
  }

  // ------------------------------------------------------------------ events
  const toggle = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const go = () => { persist(); render(); refresh(); };
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]');
    if (!t || t.tagName === 'SELECT' || t.tagName === 'INPUT') return;
    const v = t.dataset.v;
    switch (t.dataset.act) {
      case 'tab': state.tab = v; window.scrollTo?.(0, 0); break;
      case 'theater': state.theaters = toggle(state.theaters, v); break;
      case 'theaterAll': state.theaters = []; break;
      case 'gtm': state.gtm = toggle(state.gtm, v); break;
      case 'gtmAll': state.gtm = []; break;
      case 'lens': state.lens = v; if (!LENSES[v].cards.includes(state.focus)) state.focus = LENSES[v].cards[0]; break;
      case 'focus': state.focus = v; if (state.tab !== 'overview') state.tab = 'overview'; else window.scrollTo?.({ top: 0, behavior: 'smooth' }); break;
      case 'dark': state.dark = !state.dark; break;
      case 'refresh': state.data = {}; break;
      case 'pageType': state.pageType = state.pageType === v ? null : v; state.page = null; break;
      case 'page': state.page = state.page === v ? null : v; break;
      case 'clearType': state.pageType = null; state.page = null; break;
      case 'clearPage': state.page = null; break;
      case 'sort': {
        const cur = state.sorts[t.dataset.id];
        state.sorts[t.dataset.id] = { key: v, asc: cur && cur.key === v ? !cur.asc : false };
        render(); return;
      }
      case 'openDash': host.openDashboard?.(); return;
      default: return;
    }
    go();
  });
  el.addEventListener('change', (e) => {
    if (e.target.dataset.act === 'period') { state.period = e.target.value; go(); }
  });
  let debounce;
  el.addEventListener('input', (e) => {
    if (e.target.dataset.act !== 'search') return;
    clearTimeout(debounce);
    const val = e.target.value;
    debounce = setTimeout(() => { state.pageSearch = val; render(); }, 150);
  });

  render();
  refresh();
  return { state, render, refresh };
}
