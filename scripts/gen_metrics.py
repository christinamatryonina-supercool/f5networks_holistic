"""Generate views/holistic_search_metrics.view.lkml (refinement of the generated view)."""
import re, sys

import os
REPO = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = open(f"{REPO}/views/f5_networks_holistic_search_dtable.view.lkml", encoding="utf-8").read()
raw_numeric = re.findall(r"dimension: (\w+) \{\s*type: number", RAW)

GOOD, BAD, MUT = "#1E7B4D", "#C8102E", "#6B6B6B"

COND = {
    "amp_search": "${source} = 'Amplitude' AND ${channel} IN ('Paid','Organic')",
    "amp_paid":   "${source} = 'Amplitude' AND ${channel} = 'Paid'",
    "amp_org":    "${source} = 'Amplitude' AND ${channel} = 'Organic'",
    "amp_llm":    "${source} = 'Amplitude' AND ${channel} = 'LLM'",
    "gads":       "${source} = 'Google Ads'",
    "gads_conv":  "${source} = 'Google Ads (Conversions)'",
    "gsc":        "${source} = 'Google Search Console'",
    # Page-grain GSC columns only mean something on rows that have a page. GSC rows without a page
    # carry reconciliation values (negative page clicks / impressions) that showed up as "Unclassified".
    "gsc_page":   "${source} = 'Google Search Console' AND ${TABLE}.\"LANDING_PAGE\" IS NOT NULL",
    "semrush":    "${source} = 'Semrush'",
    "sem_all":    "${source} = 'SEM File (Marketo)' AND ${channel} IN ('Paid','Organic')",
    "sem_paid":   "${source} = 'SEM File (Marketo)' AND ${channel} = 'Paid'",
    "sem_org":    "${source} = 'SEM File (Marketo)' AND ${channel} = 'Organic'",
    "funnel":     "${source} = 'Funnel File (Marketo)'",
}

# key, label, column, condition, group, format, polarity(up/down/none), hidden, description
SUMS = [
    ("engaged_sessions", "★ Engaged Sessions", "ENGAGED_SESSIONS", "amp_search", "1 · Holistic", "decimal_0", "up", False,
     "North-star signal. Amplitude engaged sessions from search (paid + organic): 3+ page views, 60+ seconds, or a visit to a trial / demo page. Not comparable before Sep 7, 2026 (Adobe to Amplitude move); use Sep 7, 2026 as the baseline."),
    ("search_sessions", "Search Sessions", "SESSIONS", "amp_search", "1 · Holistic", "decimal_0", "up", False, "Amplitude sessions from paid + organic search."),
    ("web_form_submits", "Web Form Submits", "WEB_FORM_SUBMITS", "amp_search", "1 · Holistic", "decimal_0", "up", False, "Web form submits from paid + organic search sessions (Amplitude)."),
    ("returning_visitors", "Return Visitors", "RETURNING_VISITORS", "amp_search", "1 · Holistic", "decimal_0", "up", False, "Returning visitors from paid + organic search (Amplitude)."),
    ("key_site_actions", "Key Site Actions (HVAs)", "KEY_SITE_ACTIONS", "amp_search", "1 · Holistic", "decimal_0", "up", False, "High-value actions from search visits: trial, demo and Contact F5 requests, plus video starts and completes (Amplitude). Data starts Apr 1, 2026; video starts Sep 7, 2026, so earlier periods are lower and there is no last-year comparison yet."),
    ("page_views", "Page Views", "PAGE_VIEWS", "amp_search", "1 · Holistic", "decimal_0", "up", False, "Page views from paid + organic search sessions (Amplitude)."),
    ("mqls", "MQLs", "MQLS", "sem_all", "1 · Holistic", "decimal_0", "up", False, "Marketing Qualified Leads attributed to search, Marketo SEM file. The SEM file has almost no organic MQLs from Jul 2026 and is paid search (cpc) only from Oct 2026, so last-year comparisons are understated."),
    ("pipeline", "Pipeline", "PIPELINE", "sem_all", "1 · Holistic", "usd_0", "up", False, "Sales pipeline influenced by search, Marketo SEM file. The SEM file has almost no organic MQLs from Jul 2026 and is paid search (cpc) only from Oct 2026, so last-year comparisons are understated."),

    ("paid_engaged_sessions", "Paid · Engaged Sessions", "ENGAGED_SESSIONS", "amp_paid", "2 · Paid (SEM)", "decimal_0", "up", False, "Amplitude engaged sessions from paid search."),
    ("paid_sessions", "Paid · Landing Sessions", "SESSIONS", "amp_paid", "2 · Paid (SEM)", "decimal_0", "up", False, "Amplitude sessions from paid search. Used on page-level tables because Google Ads rows carry no landing page."),
    ("paid_wfs", "Paid · Web Form Submits", "WEB_FORM_SUBMITS", "amp_paid", "2 · Paid (SEM)", "decimal_0", "up", False, "Web form submits from paid search sessions (Amplitude)."),
    ("paid_cost", "Paid · Spend", "PAID_COST", "gads", "2 · Paid (SEM)", "usd_0", "none", False, "Google Ads cost."),
    ("paid_clicks", "Paid · Clicks", "PAID_CLICKS", "gads", "2 · Paid (SEM)", "decimal_0", "up", False, "Google Ads clicks."),
    ("paid_impressions", "Paid · Impressions", "PAID_IMPRESSIONS", "gads", "2 · Paid (SEM)", "decimal_0", "up", False, "Google Ads impressions."),
    ("paid_cs_clicks", "Paid · Click-share Clicks", "PAID_CS_CLICKS", "gads", "2 · Paid (SEM)", "decimal_0", "up", True, ""),
    ("paid_eligible_clicks", "Paid · Eligible Clicks", "PAID_ELIGIBLE_CLICKS", "gads", "2 · Paid (SEM)", "decimal_0", "up", True, ""),
    ("paid_mqls", "Paid · MQLs", "MQLS", "sem_paid", "2 · Paid (SEM)", "decimal_0", "up", False, "Marketing Qualified Leads attributed to paid search (SEM), Marketo SEM file."),
    ("paid_pipeline", "Paid · Pipeline", "PIPELINE", "sem_paid", "2 · Paid (SEM)", "usd_0", "up", False, "Pipeline attributed to paid search, Marketo SEM file."),
    ("gads_mqls", "Paid · MQLs (Google Ads conversions)", "GADS_MQLS", "gads_conv", "2 · Paid (SEM)", "decimal_0", "up", False, "MQL conversions as reported by Google Ads. Alternative to the Marketo count."),

    ("organic_engaged_sessions", "Organic · Engaged Sessions", "ENGAGED_SESSIONS", "amp_org", "3 · Organic (SEO)", "decimal_0", "up", False, "Amplitude engaged sessions from organic search."),
    ("natural_search_visits", "Organic · Natural Search Visits", "SESSIONS", "amp_org", "3 · Organic (SEO)", "decimal_0", "up", False, "Organic (SEO) sessions from search engines (Amplitude)."),
    ("natural_search_wfs", "Organic · Natural Search WFS", "WEB_FORM_SUBMITS", "amp_org", "3 · Organic (SEO)", "decimal_0", "up", False, "Web form submits from organic search traffic (Amplitude)."),
    ("organic_mqls", "Organic · MQLs", "MQLS", "sem_org", "3 · Organic (SEO)", "decimal_0", "up", False, "MQLs attributed to organic search, Marketo SEM file. Almost none from Jul 2026, and none from Oct 2026: the file is paid search (cpc) only."),
    ("organic_clicks", "Organic · Clicks (query)", "ORGANIC_CLICKS", "gsc", "3 · Organic (SEO)", "decimal_0", "up", False, "GSC clicks at query grain. Use on query-level analysis."),
    ("organic_impressions", "Organic · Impressions (query)", "ORGANIC_IMPRESSIONS", "gsc", "3 · Organic (SEO)", "decimal_0", "up", False, "GSC impressions at query grain."),
    ("organic_page_clicks", "Organic · Clicks (page)", "ORGANIC_PAGE_CLICKS", "gsc_page", "3 · Organic (SEO)", "decimal_0", "up", False, "GSC clicks at page grain. Use on page and page-type analysis."),
    ("organic_page_impressions", "Organic · Impressions (page)", "ORGANIC_PAGE_IMPRESSIONS", "gsc_page", "3 · Organic (SEO)", "decimal_0", "up", False, "Times F5 appeared in organic SERPs (GSC), page grain."),
    ("organic_pos_x_impr", "Organic · Position × Impressions", "ORGANIC_POSITION_X_IMPR", "gsc", "3 · Organic (SEO)", "decimal_0", "none", True, ""),
    ("semrush_traffic", "Organic · Semrush Traffic", "SEMRUSH_TRAFFIC", "semrush", "3 · Organic (SEO)", "decimal_0", "up", True, ""),
    ("semrush_volume", "Organic · Semrush Search Volume", "SEARCH_VOLUME", "semrush", "3 · Organic (SEO)", "decimal_0", "up", True, ""),

    ("llm_sessions", "AI · LLM Referral Sessions", "SESSIONS", "amp_llm", "4 · AI / LLM", "decimal_0", "up", False,
     "Sessions referred by LLM / AI-search surfaces (ChatGPT, Gemini, Perplexity, AI Overviews), Amplitude. Proxy for page-level citations."),
    ("llm_engaged_sessions", "AI · LLM Engaged Sessions", "ENGAGED_SESSIONS", "amp_llm", "4 · AI / LLM", "decimal_0", "up", False, "Engaged sessions referred by LLM / AI-search surfaces (Amplitude)."),
    ("llm_wfs", "AI · LLM Web Form Submits", "WEB_FORM_SUBMITS", "amp_llm", "4 · AI / LLM", "decimal_0", "up", False, "Web form submits from LLM-referred sessions (Amplitude)."),
    ("funnel_mqls", "Funnel · MQLs (all channels)", "FUNNEL_MQLS", "funnel", "5 · Funnel file", "decimal_0", "up", False, "MQLs from the Marketo funnel file, every channel. Context only, not search-attributed."),
]

# key, label, num, den, group, format, polarity, kind(pct|pts|diff), description
RATIOS = [
    ("paid_click_share", "Paid · Click Share", "paid_cs_clicks", "paid_eligible_clicks", "2 · Paid (SEM)", "percent_1", "up", "pts",
     "Share of available paid clicks F5 captured for its keyword set (SEM). Paid counterpart to organic Share of Voice."),
    ("organic_sov", "Organic · Share of Voice", "semrush_traffic", "semrush_volume", "3 · Organic (SEO)", "percent_2", "up", "pts",
     "Semrush estimated F5 organic traffic ÷ total search volume of the tracked keyword set. Definition pending F5 sign-off."),
    ("paid_cost_per_engaged_session", "Paid · Cost / Engaged Session", "paid_cost", "paid_engaged_sessions", "2 · Paid (SEM)", "usd", "down", "pct",
     "Paid spend ÷ paid engaged sessions. Primary efficiency benchmark (lower is better)."),
    ("paid_cost_per_mql", "Paid · Cost / MQL", "paid_cost", "paid_mqls", "2 · Paid (SEM)", "usd_0", "down", "pct",
     "Paid spend ÷ paid MQLs. Secondary efficiency benchmark (lower is better)."),
    ("paid_ctr", "Paid · CTR", "paid_clicks", "paid_impressions", "2 · Paid (SEM)", "percent_2", "up", "pts", "Paid clicks ÷ paid impressions."),
    ("paid_cpc", "Paid · CPC", "paid_cost", "paid_clicks", "2 · Paid (SEM)", "usd", "down", "pct", "Paid spend ÷ paid clicks."),
    ("organic_ctr", "Organic · CTR", "organic_page_clicks", "organic_page_impressions", "3 · Organic (SEO)", "percent_2", "up", "pts", "Organic clicks ÷ impressions (page grain)."),
    ("organic_avg_position", "Organic · Avg. Position", "organic_pos_x_impr", "organic_impressions", "3 · Organic (SEO)", "decimal_1", "down", "diff",
     "Impression-weighted average organic ranking position (lower is better)."),
    ("engagement_rate", "Engagement Rate", "engaged_sessions", "search_sessions", "1 · Holistic", "percent_1", "up", "pts", "Engaged sessions ÷ search sessions. Not comparable before Sep 7, 2026 (Adobe to Amplitude move); use Sep 7, 2026 as the baseline."),
    ("mql_rate", "MQL Rate (per engaged session)", "mqls", "engaged_sessions", "1 · Holistic", "percent_2", "up", "pts", "MQLs ÷ engaged sessions."),
]

# key, label, a, b, group, format, polarity, description
ADDS = [
    ("holistic_clicks", "Holistic Clicks (query)", "paid_clicks", "organic_clicks", "1 · Holistic", "decimal_0", "up",
     "Paid + organic clicks at query grain, for like-for-like comparison."),
    ("holistic_impressions", "Holistic Impressions (query)", "paid_impressions", "organic_impressions", "1 · Holistic", "decimal_0", "up",
     "Paid + organic impressions at query grain."),
    ("holistic_page_clicks", "Holistic Clicks (page)", "paid_clicks", "organic_page_clicks", "1 · Holistic", "decimal_0", "up",
     "Paid + organic clicks at page grain. Google Ads rows carry no landing page, so on page tables this is effectively organic."),
    ("holistic_page_impressions", "Holistic Impressions (page)", "paid_impressions", "organic_page_impressions", "1 · Holistic", "decimal_0", "up",
     "Paid + organic impressions at page grain."),
]


def yoy_html(polarity, kind):
    unit = {"pct": "", "pts": "", "diff": ""}[kind]
    if polarity == "none":
        return f'<span style="color:{MUT}">{{{{ rendered_value }}}}</span>'
    up, down = (GOOD, BAD) if polarity == "up" else (BAD, GOOD)
    return (
        "{% if value == null %}<span style=\"color:" + MUT + "\">–</span>"
        "{% elsif value > 0 %}<span style=\"color:" + up + ";font-weight:600\">▲ {{ rendered_value }}</span>"
        "{% elsif value < 0 %}<span style=\"color:" + down + ";font-weight:600\">▼ {{ rendered_value }}</span>"
        "{% else %}<span style=\"color:" + MUT + "\">● {{ rendered_value }}</span>{% endif %}"
    )


SUM_KEYS = {k[0] for k in SUMS} | {k[0] for k in ADDS}
T = lambda k: f"total_{k}" if k in SUM_KEYS else k

out = []
w = out.append
w("""# ============================================================================
#  F5 Holistic Search · metrics layer
#  Refines the generated view (f5_networks_holistic_search_dtable.view.lkml),
#  which stays untouched so it can be regenerated from the table at any time.
#
#  How YoY works: the dtable stacks last year's rows onto this year's calendar
#  (IS_PRIOR_YEAR = TRUE, REPORT_DATE shifted +1 year). Filter REPORT_DATE to
#  the reporting period; every metric then has three fields:
#     <metric>      this year  (IS_PRIOR_YEAR = FALSE)
#     <metric>_ly   last year  (IS_PRIOR_YEAR = TRUE, same calendar window)
#     <metric>_yoy  % change, or point change for shares / rates
#
#  Every metric is pinned to the source that owns it, so the stacked sources
#  in the table never double-count:
#     Amplitude ............ sessions, engaged sessions, WFS, return visitors, LLM
#     Google Ads ........... spend, paid clicks / impressions, click share
#     Google Search Console  organic clicks / impressions / rank
#     Semrush .............. share of voice
#     SEM File (Marketo) ... MQLs, pipeline
#
#  GENERATED by scripts/gen_metrics.py — edit the script, not this file.
# ============================================================================

include: "/views/f5_networks_holistic_search_dtable.view.lkml"

view: +f5_networks_holistic_search_dtable {

  # ---------- hide the raw columns: analysts use the curated measures below
""")
for d in raw_numeric:
    w(f"  dimension: {d} {{ hidden: yes }}\n")

w("""
  # ---------- dates (F5 fiscal year starts Oct 1, see fiscal_month_offset in the model)
  dimension_group: report {
    label: "Report"
    description: "Reporting calendar. Last-year rows are shifted onto this calendar, so filter here and compare with the _ly / _yoy fields."
    timeframes: [raw, date, week, month, quarter, year, fiscal_quarter, fiscal_year, fiscal_quarter_of_year, month_name, day_of_week]
  }
  dimension_group: metric {
    label: "Metric (actual)"
    description: "Actual date of activity. Differs from Report date on last-year rows."
  }

  # ---------- period flag
  dimension: is_prior_year {
    label: "Is Last Year"
    description: "Yes on the stacked last-year rows."
  }
  dimension: period {
    label: "Period"
    description: "This year or last year (same calendar window)."
    type: string
    sql: CASE WHEN COALESCE(${TABLE}."IS_PRIOR_YEAR", FALSE) THEN 'Last year' ELSE 'This year' END ;;
  }
  dimension: is_this_year {
    hidden: yes
    type: yesno
    sql: NOT COALESCE(${TABLE}."IS_PRIOR_YEAR", FALSE) ;;
  }

  # ---------- business dimensions
  dimension: theater {
    label: "Theater"
    description: "AMER, EMEA, LATAM, APCJ. GSC rows are mostly Unassigned (country mapping missing upstream)."
    order_by_field: theater_sort
    drill_fields: [gtm_pillar, page_type_group, landing_page]
  }
  dimension: theater_sort {
    hidden: yes
    type: number
    sql: CASE ${TABLE}."THEATER" WHEN 'AMER' THEN 1 WHEN 'EMEA' THEN 2 WHEN 'LATAM' THEN 3 WHEN 'APCJ' THEN 4 ELSE 9 END ;;
  }
  dimension: gtm_pillar {
    label: "GTM Pillar"
    description: "Go-to-market pillar: ADSP, Security, AI, Unassigned."
  }
  dimension: channel {
    label: "Channel"
    description: "Paid, Organic, LLM, Other."
  }
  dimension: page_type_group {
    label: "Page Type"
    description: "Executive page-type grouping of the raw URL folder (page_type)."
    type: string
    sql: CASE
      WHEN ${TABLE}."PAGE_TYPE" IS NULL THEN 'Unclassified'
      WHEN ${TABLE}."PAGE_TYPE" IN ('products','go/product') THEN 'Product Pages'
      WHEN ${TABLE}."PAGE_TYPE" IN ('solutions','go/solution','industries','ai') THEN 'Solution Pages'
      WHEN ${TABLE}."PAGE_TYPE" IN ('learn','labs','support','services','docs') THEN 'Documentation & Learning'
      WHEN ${TABLE}."PAGE_TYPE" LIKE 'resources/%' OR ${TABLE}."PAGE_TYPE" IN ('pdf','case-studies','go/report','go/ebook') THEN 'Resources / Whitepapers'
      WHEN ${TABLE}."PAGE_TYPE" = 'company/blog' THEN 'Blog'
      WHEN ${TABLE}."PAGE_TYPE" = 'glossary' THEN 'Glossary'
      WHEN ${TABLE}."PAGE_TYPE" = 'trials' THEN 'Free Trial'
      WHEN ${TABLE}."PAGE_TYPE" IN ('company/contact','go/contact') THEN 'Contact / Sales'
      WHEN ${TABLE}."PAGE_TYPE" = 'homepage' THEN 'Homepage'
      WHEN ${TABLE}."PAGE_TYPE" LIKE 'company%' THEN 'Company'
      ELSE 'Other'
    END ;;
    order_by_field: page_type_sort
    drill_fields: [landing_page]
  }
  dimension: page_type_sort {
    hidden: yes
    type: number
    sql: CASE ${page_type_group}
      WHEN 'Product Pages' THEN 1 WHEN 'Solution Pages' THEN 2 WHEN 'Documentation & Learning' THEN 3
      WHEN 'Resources / Whitepapers' THEN 4 WHEN 'Blog' THEN 5 WHEN 'Glossary' THEN 6 WHEN 'Free Trial' THEN 7
      WHEN 'Contact / Sales' THEN 8 WHEN 'Homepage' THEN 9 WHEN 'Company' THEN 10 ELSE 11 END ;;
  }
  dimension: page_type {
    label: "Page Type (raw folder)"
    group_label: "Raw"
  }
  dimension: landing_page {
    label: "Landing Page"
    link: {
      label: "Open page on f5.com"
      url: "{% if value contains 'http' %}{{ value }}{% else %}https://www.f5.com{{ value }}{% endif %}"
      icon_url: "https://www.f5.com/favicon.ico"
    }
    drill_fields: [query]
  }
  dimension: query {
    label: "Search Query"
    link: {
      label: "Search Google for this query"
      url: "https://www.google.com/search?q={{ value | url_encode }}"
      icon_url: "https://www.google.com/favicon.ico"
    }
  }
  dimension: source { label: "Data Source" }

  # ---------- freshness
  measure: data_through {
    label: "Data Through"
    description: "Last report date with this-year data."
    type: date
    sql: MAX(CASE WHEN ${is_this_year} THEN ${report_raw} END) ;;
    convert_tz: no
    html: {{ rendered_value | date: "%b %-d, %Y" }} ;;
  }
  measure: count { hidden: yes }
""")


def ly_cond(cy):
    # Last year is capped at the latest this-year date of the same source, so a
    # quarter-to-date window compares like with like (the stacked last-year rows
    # run to the end of the calendar).
    return "${is_this_year}" if cy else "NOT ${is_this_year} AND ${report_raw} <= ${source_freshness.max_report_date}"


for key, label, col, cond, group, fmt, pol, hidden, desc in SUMS:
    for suffix, cy, lab in (("", True, label), ("_ly", False, f"{label} · LY")):
        w(f"""
  measure: {T(key)}{suffix} {{
    label: "{lab}"
    group_label: "{group}"
    type: sum
    sql: CASE WHEN {ly_cond(cy)} AND {COND[cond]} THEN ${{TABLE}}."{col}" END ;;
    value_format_name: {fmt}""")
        if hidden or not cy:
            w("\n    hidden: yes" if hidden else "")
        if desc:
            w(f'\n    description: "{desc}{"" if cy else " Last year, same calendar window."}"')
        w("\n  }\n")
    if not hidden:
        w(f"""
  measure: {T(key)}_yoy {{
    label: "{label} · YoY %"
    group_label: "{group}"
    type: number
    sql: ${{{T(key)}}} / NULLIF(${{{T(key)}_ly}}, 0) - 1 ;;
    value_format_name: percent_1
    html: {yoy_html(pol, 'pct')} ;;
  }}
""")

for key, label, a, b, group, fmt, pol, desc in ADDS:
    for suffix, lab in (("", label), ("_ly", f"{label} · LY")):
        w(f"""
  measure: {T(key)}{suffix} {{
    label: "{lab}"
    group_label: "{group}"
    type: number
    sql: COALESCE(${{{T(a)}{suffix}}}, 0) + COALESCE(${{{T(b)}{suffix}}}, 0) ;;
    value_format_name: {fmt}
    description: "{desc}"
  }}
""")
    w(f"""
  measure: {T(key)}_yoy {{
    label: "{label} · YoY %"
    group_label: "{group}"
    type: number
    sql: ${{{T(key)}}} / NULLIF(${{{T(key)}_ly}}, 0) - 1 ;;
    value_format_name: percent_1
    html: {yoy_html(pol, 'pct')} ;;
  }}
""")

for key, label, n, d, group, fmt, pol, kind, desc in RATIOS:
    for suffix, lab in (("", label), ("_ly", f"{label} · LY")):
        w(f"""
  measure: {key}{suffix} {{
    label: "{lab}"
    group_label: "{group}"
    type: number
    sql: 1.0 * ${{{T(n)}{suffix}}} / NULLIF(${{{T(d)}{suffix}}}, 0) ;;
    value_format_name: {fmt}
    description: "{desc}"
  }}
""")
    if kind == "pct":
        w(f"""
  measure: {T(key)}_yoy {{
    label: "{label} · YoY %"
    group_label: "{group}"
    type: number
    sql: ${{{T(key)}}} / NULLIF(${{{T(key)}_ly}}, 0) - 1 ;;
    value_format_name: percent_1
    html: {yoy_html(pol, kind)} ;;
  }}
""")
    elif kind == "pts":
        w(f"""
  measure: {key}_yoy {{
    label: "{label} · YoY pts"
    group_label: "{group}"
    description: "Change in percentage points vs last year."
    type: number
    sql: 100.0 * (${{{key}}} - ${{{key}_ly}}) ;;
    value_format: "+0.0\\"pt\\";-0.0\\"pt\\";0\\"pt\\""
    html: {yoy_html(pol, kind)} ;;
  }}
""")
    else:
        w(f"""
  measure: {key}_yoy {{
    label: "{label} · YoY change"
    group_label: "{group}"
    type: number
    sql: ${{{key}}} - ${{{key}_ly}} ;;
    value_format: "+0.0;-0.0;0"
    html: {yoy_html(pol, kind)} ;;
  }}
""")

w("""
  # ---------- organic rank range (min–max, not average: a query can rank on several pages)
  measure: organic_rank_min {
    label: "Organic · Best Rank"
    group_label: "3 · Organic (SEO)"
    type: min
    sql: CASE WHEN ${is_this_year} AND ${source} = 'Google Search Console' AND ${TABLE}."ORGANIC_POSITION_MIN" > 0 THEN ${TABLE}."ORGANIC_POSITION_MIN" END ;;
    value_format_name: decimal_0
  }
  measure: organic_rank_max {
    label: "Organic · Worst Rank"
    group_label: "3 · Organic (SEO)"
    type: max
    sql: CASE WHEN ${is_this_year} AND ${source} = 'Google Search Console' AND ${TABLE}."ORGANIC_POSITION_MAX" > 0 THEN ${TABLE}."ORGANIC_POSITION_MAX" END ;;
    value_format_name: decimal_0
  }
  measure: organic_rank_range {
    label: "Organic · Rank (min–max)"
    group_label: "3 · Organic (SEO)"
    description: "Range of organic ranking positions held in the period, shown as min–max (not average)."
    type: string
    sql: CASE WHEN ${organic_rank_min} IS NULL THEN NULL
              WHEN ROUND(${organic_rank_min}) = ROUND(${organic_rank_max}) THEN TO_VARCHAR(ROUND(${organic_rank_min}))
              ELSE TO_VARCHAR(ROUND(${organic_rank_min})) || ' – ' || TO_VARCHAR(ROUND(${organic_rank_max})) END ;;
  }

  # ---------- sets
  set: kpi_cards {
    fields: [engaged_sessions, engaged_sessions_ly, engaged_sessions_yoy,
      paid_click_share, paid_click_share_ly, paid_click_share_yoy,
      organic_sov, organic_sov_ly, organic_sov_yoy,
      paid_mqls, paid_mqls_ly, paid_mqls_yoy,
      paid_cost_per_engaged_session, paid_cost_per_engaged_session_ly, paid_cost_per_engaged_session_yoy,
      paid_cost_per_mql, paid_cost_per_mql_ly, paid_cost_per_mql_yoy,
      natural_search_visits, natural_search_visits_ly, natural_search_visits_yoy,
      natural_search_wfs, natural_search_wfs_ly, natural_search_wfs_yoy]
  }
  set: search_detail {
    fields: [holistic_page_clicks, holistic_page_clicks_yoy, holistic_page_impressions, holistic_page_impressions_yoy,
      paid_sessions, paid_sessions_yoy, organic_page_clicks, organic_page_clicks_yoy,
      organic_page_impressions, organic_page_impressions_yoy, organic_rank_range]
  }
}
""")

text = "".join(out)
head, sets = text.split("# ---------- sets")
def T_set(name):
    base, suf = re.match(r"(.+?)(_ly|_yoy)?$", name).groups()
    return T(base) + (suf or "")
sets = re.sub(r"\b[a-z_]+\b", lambda m: T_set(m.group(0)), sets)
text = head + "# ---------- sets" + sets
open(f"{REPO}/views/holistic_search_metrics.view.lkml", "w", encoding="utf-8", newline="\n").write(text)
print("ok", len(raw_numeric), "raw numeric hidden")
