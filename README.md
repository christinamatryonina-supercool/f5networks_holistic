# F5 · Holistic Search (LookML)

Paid + organic search reporting for F5, built by DEPT on `snowflake-dwh`
(`"DBO"."F5Networks_Holistic_Search_dtable"`). North Star: **★ Engaged Sessions**.

| What | Where |
|---|---|
| Executive dashboard (wireframe v5, 7 sections) | `dashboards/holistic_search_executive.dashboard.lookml` |
| **Holistic Search Pulse** app (Looker extension) | source `apps/f5-holistic-search/`, bundle `extensions/f5_holistic_search.js` |
| Metrics layer (~120 measures: this year / last year / YoY) | `views/holistic_search_metrics.view.lkml` |
| Generated view on the table (do not edit) | `views/f5_networks_holistic_search_dtable.view.lkml` |
| Source freshness + last-year cap | `views/source_freshness.view.lkml` |
| Model, explore `holistic_search`, F5 fiscal year (Oct 1) | `models/f5networks_holistic.model.lkml` |
| Extension registration | `manifest.lkml` |
| Generators + deploy | `scripts/gen_metrics.py`, `scripts/gen_dashboard.py`, `scripts/deploy.ps1` |

## How the numbers work

* **YoY on the same days.** The dtable stacks last year's rows onto this year's calendar
  (`IS_PRIOR_YEAR = TRUE`, `REPORT_DATE` shifted +1 year). Every metric has `<metric>` (this year),
  `<metric>_ly` and `<metric>_yoy` (% change, or points for shares). Last year is capped at each source's
  latest this-year day, so quarter-to-date compares like with like.
* **One owner per metric**, so stacked sources never double-count:

  | Source | Metrics |
  |---|---|
  | Amplitude | engaged sessions, sessions, WFS, return visitors, LLM referrals |
  | Google Ads | spend, paid clicks / impressions, click share |
  | Google Search Console | organic clicks / impressions / rank |
  | Semrush | share of voice |
  | Marketo SEM file | MQLs, pipeline |

## Known data gaps (seen on 2026-12-08)

* Google Ads rows have **no landing page**, so page tables show paid as Amplitude paid landing sessions.
* GSC theater is mostly **"Unassigned"** (and has no AMER rows), so organic metrics by theater are partial.
* **Semrush has no current-year rows** in recent quarters, so Share of Voice shows "—" until the feed is fixed.
* `KEY_SITE_ACTIONS` is empty everywhere (HVA framework pending F5 approval).
* Natural search visits are down about 44% YoY in Q4 FY26. Worth checking for an Amplitude channel-mapping change.

## Change things

```powershell
python scripts/gen_metrics.py        # after editing metric definitions
python scripts/gen_dashboard.py      # after editing the dashboard layout
cd apps/f5-holistic-search; npm install; npm run preview   # app with mock data on http://localhost:5178
npm run build                         # rebuild extensions/f5_holistic_search.js (commit it)
```

Deploy: see `DEPLOY.md`.
