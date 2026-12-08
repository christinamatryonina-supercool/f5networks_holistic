connection: "snowflake-dwh"
label: "F5 · Holistic Search"

include: "/views/**/*.view.lkml"
include: "/dashboards/**/*.dashboard.lookml"

# F5's fiscal year starts on October 1 (FY26 = Oct 2025 – Sep 2026),
# so "this fiscal quarter" and the Fiscal Quarter timeframes follow F5's calendar.
fiscal_month_offset: -3
week_start_day: monday

# The dtable is rebuilt once a day: re-query when the latest report date moves.
datagroup: f5_holistic_daily {
  sql_trigger: SELECT MAX("REPORT_DATE") FROM "DBO"."F5Networks_Holistic_Search_dtable" ;;
  max_cache_age: "24 hours"
}

persist_with: f5_holistic_daily

# ---------------------------------------------------------------------------
# Holistic Search: the curated explore behind the executive dashboard and the
# F5 Holistic Search app. Paid (Google Ads), organic (GSC, Semrush), on-site
# (Amplitude) and leads (Marketo) in one table; every measure is pinned to the
# source that owns it, so they can sit side by side without double counting.
# ---------------------------------------------------------------------------
explore: holistic_search {
  view_name: f5_networks_holistic_search_dtable
  label: "Holistic Search"
  description: "Paid + organic search, on-site engagement, leads and AI / LLM visibility for F5. Filter Report Date to the period; every metric has Last Year (LY) and YoY fields."

  # ~30M rows: keep a date window on every query.
  always_filter: {
    filters: [f5_networks_holistic_search_dtable.report_date: "this fiscal quarter"]
  }

  join: source_freshness {
    type: left_outer
    relationship: many_to_one
    sql_on: ${f5_networks_holistic_search_dtable.source} = ${source_freshness.source} ;;
  }
}

# Raw explore on the generated view, for debugging and reconciliation only.
explore: f5_networks_holistic_search_dtable {
  label: "Holistic Search (raw, debugging)"
  hidden: yes
  join: source_freshness {
    type: left_outer
    relationship: many_to_one
    sql_on: ${f5_networks_holistic_search_dtable.source} = ${source_freshness.source} ;;
  }
}
