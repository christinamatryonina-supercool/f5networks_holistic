// Local preview with mock data (npm run preview). Shapes match the real explore; numbers are fake.
import { createApp } from './app.js';
import { V } from './model.js';

let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const strip = (fld) => fld.replace(`${V}.`, '');

const BASE = {
  total_engaged_sessions: 1.42e6, total_search_sessions: 4.1e6, total_web_form_submits: 9800, total_returning_visitors: 162e3,
  total_key_site_actions: 21400, total_page_views: 9e6, total_mqls: 3900, total_pipeline: 14.2e6,
  total_paid_engaged_sessions: 520e3, total_paid_sessions: 1.6e6, total_paid_wfs: 3600, total_paid_cost: 1.03e6,
  total_paid_clicks: 410e3, total_paid_impressions: 11e6, total_paid_mqls: 3420, total_paid_pipeline: 9.8e6, total_gads_mqls: 2900,
  total_organic_engaged_sessions: 900e3, total_natural_search_visits: 1.21e6, total_natural_search_wfs: 6120, total_organic_mqls: 480,
  total_organic_clicks: 1.1e6, total_organic_impressions: 120e6, total_organic_page_clicks: 1.2e6, total_organic_page_impressions: 110e6,
  total_llm_sessions: 142e3, total_llm_engaged_sessions: 61e3, total_llm_wfs: 380, total_funnel_mqls: 22000,
  total_holistic_clicks: 1.5e6, total_holistic_impressions: 131e6, total_holistic_page_clicks: 1.6e6, total_holistic_page_impressions: 121e6,
  paid_click_share: 0.38, organic_sov: 0.29, paid_cost_per_engaged_session: 0.87, paid_cost_per_mql: 184, paid_ctr: 0.037, paid_cpc: 2.51,
  organic_ctr: 0.011, organic_avg_position: 8.4, engagement_rate: 0.346, mql_rate: 0.0027,
};
const YOY = {
  total_engaged_sessions: 0.146, paid_click_share: 4, organic_sov: 3, total_paid_mqls: 0.11, paid_cost_per_engaged_session: -0.064,
  paid_cost_per_mql: -0.072, total_natural_search_visits: 0.097, total_natural_search_wfs: 0.065, total_paid_cost: 0.04,
  total_llm_sessions: 0.38, organic_avg_position: -0.6, total_key_site_actions: 0.098, total_returning_visitors: 0.083,
};

const DIMS = {
  theater: ['AMER', 'EMEA', 'LATAM', 'APCJ', 'Unassigned'],
  gtm_pillar: ['ADSP', 'Security', 'AI', 'Unassigned'],
  page_type_group: ['Product Pages', 'Solution Pages', 'Documentation & Learning', 'Resources / Whitepapers', 'Blog', 'Glossary', 'Free Trial', 'Contact / Sales', 'Homepage', 'Company', 'Other'],
  landing_page: ['/products/big-ip', '/solutions/api-security', '/products/nginx', '/trials', '/resources/white-papers/waf-guide', '/company/contact/sales',
    '/glossary/what-is-a-waf', '/products/distributed-cloud-services', '/solutions/ai-gateway', '/company/blog/llm-security', '/glossary/load-balancer', '/products/big-ip/local-traffic-manager'],
  query: ['application security', 'big-ip load balancer', 'application delivery controller', 'f5 waf', 'ssl vpn', 'nginx plus', 'api gateway', 'what is a waf', 'ddos protection', 'f5 distributed cloud', 'ai gateway', 'bot defense'],
  source: ['Amplitude', 'Funnel File (Marketo)', 'Google Ads', 'Google Ads (Conversions)', 'Google Search Console', 'SEM File (Marketo)', 'Semrush'],
};

function dateDim(kind, n) {
  const out = [];
  const end = Date.UTC(2026, 11, 7);
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(kind === 'month' ? Date.UTC(2026, 11 - i, 1) : end - i * (kind === 'week' ? 7 : 1) * 864e5);
    out.push(kind === 'month' ? d.toISOString().slice(0, 7) : d.toISOString().slice(0, 10));
  }
  return out;
}

function measure(name, share, i, len) {
  const ly = name.endsWith('_ly'), yoy = name.endsWith('_yoy');
  const base = name.replace(/_(ly|yoy)$/, '');
  if (name === 'organic_rank_range') { const a = 1 + Math.floor(rnd() * 6); return `${a} – ${a + 2 + Math.floor(rnd() * 12)}`; }
  if (name === 'data_through') return '2026-12-07';
  const g = YOY[base] ?? (rnd() * 0.4 - 0.12);
  const ratio = !base.startsWith('total_');
  if (yoy) return ratio && YOY[base] !== undefined && Math.abs(YOY[base]) >= 1 ? YOY[base] + (rnd() - 0.5) : g + (rnd() - 0.5) * 0.08;
  if (base === 'organic_sov' && !ly && share === 1) return null; // like prod: Semrush gap
  const wave = len > 1 ? 1 + 0.12 * Math.sin(i / 1.7) + (i / len) * 0.15 : 1;
  let v = (BASE[base] ?? 1000) * (ratio ? 1 : share) * wave * (0.92 + rnd() * 0.16);
  if (ly) v = ratio && Math.abs(YOY[base] ?? 0) >= 1 ? v - (YOY[base] / 100) : v / (1 + g);
  return v;
}

const api = {
  async run({ fields, filters, limit }) {
    await new Promise((r) => setTimeout(r, 250 + rnd() * 450));
    const dims = fields.filter((x) => /date|week|month|theater|gtm_pillar|page_type_group|landing_page|\.query$|\.source$|source_freshness/.test(x) && !/data_through/.test(x));
    const meas = fields.filter((x) => !dims.includes(x));
    const dim = dims.find((x) => !x.startsWith('source_freshness'));
    let keys = [null];
    if (dim) {
      const s = strip(dim);
      if (s === 'report_week') keys = dateDim('week', 10);
      else if (s === 'report_month') keys = dateDim('month', String(filters[`${V}.report_date`]).includes('12') ? 12 : 3);
      else if (s === 'report_date') keys = dateDim('day', 28);
      else keys = DIMS[s] || ['A', 'B'];
      if (s === 'landing_page' && filters[`${V}.page_type_group`]) keys = keys.filter(() => rnd() > 0.45);
    }
    keys = keys.slice(0, Number(limit) || 500);
    const weights = keys.map((_, i) => (dim && !/report_/.test(dim) ? 1 / (i + 1.3) : 1));
    const wsum = weights.reduce((a, b) => a + b, 0);
    return keys.map((k, i) => {
      const row = {};
      if (dim) row[dim] = k;
      const share = !dim ? 1 : /report_/.test(dim) ? 1 / keys.length : weights[i] / wsum;
      meas.forEach((m) => { row[m] = measure(strip(m), share, i, keys.length); });
      if (dim && strip(dim) === 'theater' && k === 'Unassigned') meas.forEach((m) => { row[m] = m.endsWith('_yoy') ? null : 0; }); // like prod
      if (fields.includes('source_freshness.max_report_date')) {
        const lag = { Semrush: 9, 'SEM File (Marketo)': 4 }[k] ?? (k === 'Amplitude' ? 2 : 1);
        row['source_freshness.max_report_date'] = new Date(Date.UTC(2026, 11, 8) - lag * 864e5).toISOString().slice(0, 10);
        row['source_freshness.days_behind'] = lag;
      }
      return row;
    });
  },
};

createApp(document.body, api, { openDashboard: () => alert('In Looker this opens the LookML dashboard.') });
