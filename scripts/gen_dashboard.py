"""Generate dashboards/holistic_search_executive.dashboard.lookml from the wireframe (v5).

    python scripts/gen_dashboard.py

Seven sections, as in "F5 Holistic Search Dashboard Wireframe" v5:
  1 General Performance   2 Funnel by Stage   3 Page-Type Detail   4 Page-Level Detail
  5 Query-Level Detail    6 AI / LLM Visibility   7 Glossary & Definitions
"""
import json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "dashboards", "holistic_search_executive.dashboard.lookml")

MODEL, EXPLORE, V = "f5networks_holistic", "holistic_search", "f5_networks_holistic_search_dtable"
f = lambda n: f"{V}.{n}"

# ---------- F5 brand (f5.com: red mark, black hero bands, light-grey canvas, orange platform accents)
RED, INK, CHAR, GREY, MIST, LINE = "#E4002B", "#0F0F10", "#2B2B2E", "#6B6B6B", "#F4F4F4", "#E3E3E3"
BLUE, ORANGE, BURNT = "#0E6EB8", "#F29A36", "#B85C1E"
LY = "#A7A9AC"
STAGE = {"Awareness": CHAR, "Consideration": BURNT, "Capture": RED}
LOGO = "https://www.svgrepo.com/show/448220/f5.svg"

COMPACT = '[>=1000000]0.00,,"M";[>=1000]0.0,"K";0'
COMPACT_USD = '[>=1000000]$0.00,,"M";[>=1000]$0.0,"K";$0'

LISTEN = {"Period": f("report_date"), "Theater": f("theater"), "GTM Pillar": f("gtm_pillar")}
LISTEN_PAGE = {**LISTEN, "Page Type": f("page_type_group")}
LISTEN_QUERY = {**LISTEN_PAGE, "Landing Page": f("landing_page")}

elements = []
row = 0


def el(**kw):
    elements.append(kw)


def text(name, html, r, c, w, h):
    el(name=name, type="text", title_text="", body_text=html, row=r, col=c, width=w, height=h)


def section(num, title, sub):
    global row
    text(f"section_{num}",
         f'<div style="display:flex;align-items:center;gap:12px;padding:6px 4px;border-bottom:2px solid {INK}">'
         f'<span style="background:{RED};color:#fff;font-weight:800;border-radius:6px;padding:2px 9px;font-size:14px">{num}</span>'
         f'<span style="font-size:20px;font-weight:800;color:{INK};margin-left:10px">{title}</span>'
         f'<span style="font-size:13px;color:{GREY};margin-left:14px">{sub}</span></div>', row, 0, 24, 2)
    row += 2


def kpi(name, title, cy, cmp_field, tag, fmt, note, r, c, w=6, h=3, pts=False, reverse=False):
    tag_html = {"Holistic": "★ Holistic", "Paid": "Paid", "Organic": "Organic", "": ""}[tag]
    el(name=name, title=f"{tag_html + ' · ' if tag_html else ''}{title}", model=MODEL, explore=EXPLORE,
       type="single_value", fields=[f(cy), f(cmp_field)], listen=LISTEN,
       show_single_value_title=True, single_value_title=title, value_format=fmt,
       show_comparison=True, comparison_type="value" if pts else "change",
       comparison_reverse_colors=reverse, show_comparison_label=True,
       comparison_label="YoY" if pts else "vs last year",
       custom_color_enabled=True, custom_color=RED if tag == "Holistic" else INK,
       note_state="collapsed", note_display="hover", note_text=note,
       row=r, col=c, width=w, height=h)


def trend(name, cy, ly, fmt, r, c, w=6, h=3):
    el(name=name, title="", model=MODEL, explore=EXPLORE, type="looker_area",
       fields=[f("report_week"), f(cy), f(ly)], sorts=[f("report_week")], listen=LISTEN, limit=60,
       series_colors={f(cy): RED, f(ly): LY}, series_labels={f(cy): "This year", f(ly): "Last year"},
       series_types={f(ly): "line"}, interpolation="monotone", fill_opacity=0.12, point_style="none",
       show_legend=False, show_x_axis_label=False, show_x_axis_ticks=True, show_y_axis_labels=False,
       show_y_axis_ticks=False, y_axis_gridlines=False, x_axis_gridlines=False, show_view_names=False,
       y_axes=[{"showLabels": False, "showValues": False, "series": [{"id": f(cy)}, {"id": f(ly)}]}],
       x_axis_datetime_label="%b %d", defaults_version=1, title_hidden=True,
       row=r, col=c, width=w, height=h)


GRID = dict(type="looker_grid", show_view_names=False, show_row_numbers=False, truncate_column_names=False,
            hide_totals=False, hide_row_totals=False, table_theme="white", limit_displayed_rows=False,
            enable_conditional_formatting=False, header_text_alignment="left", header_font_size="12",
            rows_font_size="12", show_totals=True, show_row_totals=False, size_to_fit=True,
            header_font_color="#FFFFFF", header_background_color=INK, minimum_column_width=70)

# =========================================================================== header
text("header",
     f'<div style="display:flex;align-items:center;gap:18px;background:{INK};border-radius:14px;padding:18px 24px;'
     f'border-top:4px solid {RED};overflow:hidden">'
     f'<img src="{LOGO}" style="height:52px;width:52px" alt="F5"/>'
     f'<div><div style="color:#fff;font-size:26px;font-weight:800;letter-spacing:-.3px">Holistic Search — Executive Dashboard</div>'
     f'<div style="color:#C9C9C9;font-size:13px;margin-top:4px">Paid + Organic · North Star: <b style="color:#fff">★ Engaged Sessions</b>'
     f' · YoY on the same calendar window · Prepared by DEPT</div></div></div>', 0, 0, 19, 3)
el(name="data_through", title="Data through", model=MODEL, explore=EXPLORE, type="single_value",
   fields=[f("data_through")], listen={"Period": f("report_date")}, custom_color_enabled=True, custom_color=INK,
   show_single_value_title=True, single_value_title="Data through", value_format="mmm d, yyyy",
   note_state="collapsed", note_display="hover",
   note_text="Latest day loaded for this year. Last year is capped at each source's latest day, so YoY compares the same days.",
   row=0, col=19, width=5, height=3)
row = 3

# =========================================================================== 1 general performance
section(1, "General Performance",
        "Uniform KPI cards with YoY trends · metrics tagged Paid / Organic are channel-specific; untagged = Holistic")
K = [
    ("es", "Engaged Sessions", "total_engaged_sessions", "total_engaged_sessions_ly", "Holistic", COMPACT, False, False,
     "North-star signal. Amplitude engaged sessions from paid + organic search, measured once across both channels."),
    ("cs", "Paid Click Share", "paid_click_share", "paid_click_share_yoy", "Paid", "0.0%", True, False,
     "Share of available paid clicks F5 captured for its keyword set (Google Ads). Comparison: change in points."),
    ("sov", "Share of Voice", "organic_sov", "organic_sov_yoy", "Organic", "0.00%", True, False,
     "Semrush estimated F5 organic traffic ÷ search volume of the tracked keyword set. Empty while the Semrush feed has no current-year rows."),
    ("mql", "MQLs", "total_paid_mqls", "total_paid_mqls_ly", "Paid", "#,##0", False, False,
     "Marketing Qualified Leads attributed to paid search (Marketo SEM file)."),
    ("cpes", "Cost / Engaged Session", "paid_cost_per_engaged_session", "paid_cost_per_engaged_session_ly", "Paid", "$0.00", False, True,
     "Paid spend ÷ paid engaged sessions. Lower is better: a decrease is green."),
    ("cpmql", "Cost / MQL", "paid_cost_per_mql", "paid_cost_per_mql_ly", "Paid", "$#,##0", False, True,
     "Paid spend ÷ paid MQLs. Lower is better: a decrease is green."),
    ("nsv", "Natural Search Visits", "total_natural_search_visits", "total_natural_search_visits_ly", "Organic", COMPACT, False, False,
     "Organic (SEO) sessions from search engines (Amplitude)."),
    ("nswfs", "Natural Search WFS", "total_natural_search_wfs", "total_natural_search_wfs_ly", "Organic", "#,##0", False, False,
     "Web form submits from organic search traffic (Amplitude)."),
]
AWAITING = {"sov"}   # Semrush retired; F5 to confirm the new SOV source


def awaiting_card(name, title, tag, r, c, w, h, pill="awaiting source", note="Semrush is retired · source to be confirmed by F5"):
    text(name,
         f'<div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;'
         f'text-align:center;gap:6px;padding:8px">'
         f'<span style="font-size:10px;font-weight:800;letter-spacing:1px;color:{GREY}">{tag.upper()}</span>'
         f'<span style="font-size:15px;font-weight:700;color:{INK}">{title}</span>'
         f'<span style="font-size:11px;font-weight:700;color:#B85C1E;background:#FBEBDD;border-radius:999px;padding:3px 10px">'
         f'{pill}</span>'
         f'<span style="font-size:11px;color:{GREY}">{note}</span></div>',
         r, c, w, h)


TREND_LY = {"paid_click_share_yoy": "paid_click_share_ly", "organic_sov_yoy": "organic_sov_ly"}
for i, (key, title, cy, cmp_, tag, fmt, pts, rev, note) in enumerate(K):
    r = row + (i // 4) * 6
    c = (i % 4) * 6
    if key in AWAITING:
        awaiting_card(f"kpi_{key}", title, tag, r, c, 6, 6)
        continue
    kpi(f"kpi_{key}", title, cy, cmp_, tag, fmt, note, r, c, pts=pts, reverse=rev)
    trend(f"trend_{key}", cy, TREND_LY.get(cmp_, cmp_), fmt, r + 3, c)
row += 12
text("legend",
     f'<div style="font-size:12px;color:{GREY};padding:2px 4px">'
     f'<span style="color:{RED};font-weight:800">━</span> This year &nbsp;&nbsp;'
     f'<span style="color:{LY};font-weight:800">━</span> Last year (YoY, same calendar window) &nbsp;·&nbsp; '
     f'Cost metrics: lower is better (<span style="color:#1E7B4D">▼ green</span> / <span style="color:#C8102E">▲ red</span>)'
     f'<br/><span style="color:#B85C1E;font-weight:700">⚠ Adobe → Amplitude move on Sep 7, 2026</span> '
     f'(engagement rate 13% → 71%): YoY for Engaged Sessions, Engagement Rate, Return Visitors, '
     f'Natural Search Visits and Cost / Engaged Session is not like-for-like.</div>',
     row, 0, 24, 3)
row += 3

el(name="by_theater", title="General performance by theater", model=MODEL, explore=EXPLORE, **GRID,
   fields=[f("theater"), f("total_engaged_sessions"), f("total_engaged_sessions_yoy"), f("paid_click_share"), f("paid_click_share_yoy"),
           f("organic_sov"), f("organic_sov_yoy"), f("total_paid_mqls"), f("total_paid_mqls_yoy"),
           f("paid_cost_per_engaged_session"), f("paid_cost_per_engaged_session_yoy"), f("paid_cost_per_mql"), f("paid_cost_per_mql_yoy"),
           f("total_natural_search_visits"), f("total_natural_search_visits_yoy"), f("total_natural_search_wfs"), f("total_natural_search_wfs_yoy")],
   sorts=[f("theater")], filters={f("theater"): "-Unassigned"},   # Search Console rows: no theater, empty here
   listen={"Period": f("report_date"), "GTM Pillar": f("gtm_pillar")},
   series_labels={f("total_engaged_sessions"): "★ Engaged Sessions", f("total_engaged_sessions_yoy"): "YoY",
                  f("paid_click_share"): "Paid Click Share", f("paid_click_share_yoy"): "YoY",
                  f("organic_sov"): "Organic SOV (awaiting source)", f("organic_sov_yoy"): "YoY",
                  f("total_paid_mqls"): "MQLs", f("total_paid_mqls_yoy"): "YoY",
                  f("paid_cost_per_engaged_session"): "Cost / Eng. Sess.", f("paid_cost_per_engaged_session_yoy"): "YoY",
                  f("paid_cost_per_mql"): "Cost / MQL", f("paid_cost_per_mql_yoy"): "YoY",
                  f("total_natural_search_visits"): "Natural Search Visits", f("total_natural_search_visits_yoy"): "YoY",
                  f("total_natural_search_wfs"): "Natural Search WFS", f("total_natural_search_wfs_yoy"): "YoY"},
   note_state="collapsed", note_display="hover",
   note_text="APCJ has no paid search. Unknown = visits without a region in the Amplitude file. Search Console has no theater, so its rows are not listed.",
   row=row, col=0, width=24, height=6)
row += 6

# =========================================================================== 2 funnel
section(2, "Funnel Performance by Stage",
        "Awareness Capture → Demand Consideration → Demand Capture · Engaged Sessions = universal signal")
stages = [
    ("Awareness", "Awareness Capture", "Upper-funnel search · intercept broad category searches", [
        ("f_es", "★ Engaged Sessions", "total_engaged_sessions", "total_engaged_sessions_ly", "#,##0", False),
        ("f_cs", "Paid Click Share", "paid_click_share", "paid_click_share_yoy", "0.0%", True),
        ("f_sov", "Organic SOV", "organic_sov", "organic_sov_yoy", "0.00%", True)]),
    ("Consideration", "Demand Consideration", "Mid-funnel search · engage evaluating researchers", [
        ("f_ksa", "Key Site Actions (HVAs)", "total_key_site_actions", "total_key_site_actions_ly", "#,##0", False),
        ("f_ret", "Return Visitors", "total_returning_visitors", "total_returning_visitors_ly", "#,##0", False),
        ("f_er", "Engagement Rate", "engagement_rate", "engagement_rate_yoy", "0.0%", True)]),
    ("Capture", "Demand Capture", "Lower-funnel search · capture active buyers", [
        ("f_mql", "MQLs", "total_mqls", "total_mqls_ly", "#,##0", False),
        ("f_pipe", "Pipeline", "total_pipeline", "total_pipeline_ly", COMPACT_USD, False),
        ("f_wfs", "Web Form Submits", "total_web_form_submits", "total_web_form_submits_ly", "#,##0", False)]),
]
for s, (key, name, sub, tiles) in enumerate(stages):
    c = s * 8
    text(f"stage_{key.lower()}",
         f'<div style="background:{STAGE[key]};color:#fff;border-radius:12px;padding:10px 16px;line-height:1.35">'
         f'<div style="font-size:10px;letter-spacing:1.5px;opacity:.8">STAGE {s + 1}</div>'
         f'<div style="font-size:17px;font-weight:800">{name}</div>'
         f'<div style="font-size:11.5px;opacity:.85">{sub}</div></div>', row, c, 8, 3)
    for t, (tk, title, cy, cmp_, fmt, pts) in enumerate(tiles):
        if tk == "f_sov":
            awaiting_card(tk, title, "Organic", row + 3 + t * 3, c, 8, 3)
            continue
        if tk == "f_ksa":
            # no last-year data until Apr 2027, so no comparison on this tile
            el(name=tk, title=title, model=MODEL, explore=EXPLORE, type="single_value", fields=[f(cy)],
               listen=LISTEN, show_single_value_title=True, single_value_title=f"{title} · since Apr 2026",
               value_format=fmt, show_comparison=False, custom_color_enabled=True, custom_color=STAGE[key],
               row=row + 3 + t * 3, col=c, width=8, height=3)
            continue
        el(name=tk, title=title, model=MODEL, explore=EXPLORE, type="single_value", fields=[f(cy), f(cmp_)],
           listen=LISTEN, show_single_value_title=True, single_value_title=title, value_format=fmt,
           show_comparison=True, comparison_type="value" if pts else "change", show_comparison_label=True,
           comparison_label="YoY" if pts else "vs last year", custom_color_enabled=True, custom_color=STAGE[key],
           row=row + 3 + t * 3, col=c, width=8, height=3)
row += 12

# =========================================================================== 3 page type
section(3, "Page-Type Detail", "Performance by page type · click a type to filter the pages and queries below")
PAGE_FIELDS = ["total_holistic_page_clicks", "total_holistic_page_clicks_yoy", "total_holistic_page_impressions",
               "total_holistic_page_impressions_yoy", "total_paid_clicks", "total_paid_clicks_yoy",
               "total_organic_page_clicks", "total_organic_page_clicks_yoy", "total_organic_page_impressions",
               "total_organic_page_impressions_yoy", "organic_rank_range"]
PAGE_LABELS = {f("total_holistic_page_clicks"): "Holistic Clicks", f("total_holistic_page_impressions"): "Holistic Impr.",
               f("total_paid_clicks"): "Paid Clicks", f("total_organic_page_clicks"): "Organic Clicks",
               f("total_organic_page_impressions"): "Organic Impr.", f("organic_rank_range"): "Organic Rank (min–max)",
               **{f(x): "YoY" for x in PAGE_FIELDS if x.endswith("_yoy")}}
PAGE_NOTE = ("Paid Clicks by page is estimated: Google Ads doesn't report clicks by landing page, so each keyword's "
             "clicks are split across its ad group's landing pages by their share of ad clicks (about 12% exact, 88% estimated). "
             "Organic rank is min–max, not average.")
el(name="page_type", title="Performance by page type", model=MODEL, explore=EXPLORE, **GRID,
   fields=[f("page_type_group")] + [f(x) for x in PAGE_FIELDS], sorts=[f("page_type_group")],
   listen=LISTEN_PAGE, series_labels={f("page_type_group"): "Page Type", **PAGE_LABELS},
   note_state="collapsed", note_display="hover", note_text=PAGE_NOTE, row=row, col=0, width=24, height=7)
row += 7

# =========================================================================== 4 page level
section(4, "Page-Level Detail", "Landing-page performance · click a page to filter the query table below")
el(name="landing_pages", title="Top landing pages", model=MODEL, explore=EXPLORE, **GRID,
   fields=[f("landing_page")] + [f(x) for x in PAGE_FIELDS], sorts=[f("total_holistic_page_clicks") + " desc"], limit=50,
   listen=LISTEN_PAGE, series_labels={f("landing_page"): "Landing Page", **PAGE_LABELS},
   filters={f("landing_page"): "-NULL"},
   note_state="collapsed", note_display="hover", note_text=PAGE_NOTE + " Top 50 by holistic clicks.",
   row=row, col=0, width=24, height=8)
row += 8

# =========================================================================== 5 query level
section(5, "Query-Level Detail", "Queries for the selected page · holistic, paid & organic clicks and impressions · organic rank min–max")
Q_FIELDS = ["total_holistic_clicks", "total_holistic_clicks_yoy", "total_holistic_impressions", "total_holistic_impressions_yoy",
            "total_paid_clicks", "total_paid_clicks_yoy", "total_paid_impressions", "total_paid_impressions_yoy",
            "total_organic_clicks", "total_organic_clicks_yoy", "total_organic_impressions", "total_organic_impressions_yoy",
            "organic_rank_range"]
el(name="queries", title="Top search queries", model=MODEL, explore=EXPLORE, **GRID,
   fields=[f("query")] + [f(x) for x in Q_FIELDS], sorts=[f("total_holistic_clicks") + " desc"], limit=100,
   listen=LISTEN_QUERY, filters={f("query"): "-NULL"},
   series_labels={f("query"): "Search Query", f("total_holistic_clicks"): "Holistic Clicks", f("total_holistic_impressions"): "Holistic Impr.",
                  f("total_paid_clicks"): "Paid Clicks", f("total_paid_impressions"): "Paid Impr.",
                  f("total_organic_clicks"): "Organic Clicks", f("total_organic_impressions"): "Organic Impr.",
                  f("organic_rank_range"): "Organic Rank (min–max)", **{f(x): "YoY" for x in Q_FIELDS if x.endswith("_yoy")}},
   note_state="collapsed", note_display="hover",
   note_text="Top 100 by holistic clicks. When a landing page is selected only organic remains: Google Ads search terms carry no landing page.",
   row=row, col=0, width=24, height=9)
row += 9

# =========================================================================== 6 AI / LLM
section(6, "AI / LLM Visibility", "Page-level LLM & AI-search referrals · sourced from Amplitude")
el(name="llm_trend", title="LLM / AI referral sessions — trailing 12 months", model=MODEL, explore=EXPLORE,
   type="looker_column", fields=[f("report_month"), f("total_llm_sessions"), f("total_llm_sessions_ly")],
   sorts=[f("report_month")], filters={f("report_date"): "12 months"}, listen={"Theater": f("theater"), "GTM Pillar": f("gtm_pillar")},
   series_colors={f("total_llm_sessions"): RED, f("total_llm_sessions_ly"): LY},
   series_labels={f("total_llm_sessions"): "This year", f("total_llm_sessions_ly"): "Last year"},
   series_types={f("total_llm_sessions_ly"): "line"}, show_view_names=False, show_x_axis_label=False,
   y_axis_gridlines=True, x_axis_gridlines=False, show_value_labels=False, legend_position="center",
   x_axis_datetime_label="%b %y", defaults_version=1,
   note_state="collapsed", note_display="hover",
   note_text="Sessions referred by ChatGPT, Gemini, Perplexity, Copilot and AI Overviews (Amplitude channel = LLM). Proxy for citations.",
   row=row, col=0, width=14, height=7)
el(name="llm_pages", title="Top pages by LLM / AI referrals", model=MODEL, explore=EXPLORE, **GRID,
   fields=[f("landing_page"), f("total_llm_sessions"), f("total_llm_sessions_yoy"), f("total_llm_engaged_sessions")],
   sorts=[f("total_llm_sessions") + " desc"], limit=10, listen=LISTEN,
   series_labels={f("landing_page"): "Page", f("total_llm_sessions"): "LLM Sessions", f("total_llm_sessions_yoy"): "YoY",
                  f("total_llm_engaged_sessions"): "Engaged"},
   row=row, col=14, width=10, height=7)
row += 7

# =========================================================================== 7 glossary
section(7, "Glossary & Definitions", "KPI framework, metric definitions & labeling convention")
text("glossary_convention",
     f'<div style="background:{MIST};border-left:4px solid {RED};border-radius:8px;padding:10px 14px;font-size:13px">'
     f'<b>Labeling convention:</b> metrics tagged <b>Paid</b> (SEM) or <b>Organic</b> (SEO) are channel-specific; everything else is '
     f'<b>Holistic</b> (paid + organic) by default. Cost metrics are "lower is better", so their YoY colors are reversed '
     f'(decrease = green, increase = red).</div>', row, 0, 24, 2)
row += 2


def fw_cell(t, bg="#fff", color=INK, bold=False):
    return (f'<td style="padding:8px 10px;border-bottom:1px solid {LINE};background:{bg};color:{color};'
            f'{"font-weight:700;" if bold else ""}vertical-align:top">{t}</td>')


fw_rows = [
    ("FUNNEL STAGE", ["<b>Awareness Capture</b><br/><span style='color:#6B6B6B'>Upper-funnel search</span>",
                      "<b>Demand Consideration</b><br/><span style='color:#6B6B6B'>Mid-funnel search</span>",
                      "<b>Demand Capture</b><br/><span style='color:#6B6B6B'>Lower-funnel search</span>"]),
    ("CHANNEL ROLE", ["Intercept broad category searches before vendor criteria are set.",
                      "Engage evaluating researchers with educational &amp; comparative content.",
                      "Capture active buyers evaluating specific solutions."]),
    ("SECONDARY KPIs", ["• Paid Click Share<br/>• Organic SOV", "• Key Site Actions (HVAs)", "• MQLs &amp; Pipeline"]),
    ("STRATEGIC OUTCOME", ["Maximize share of voice among actively engaged searchers.",
                           "Scale engaged sessions to deepen consideration &amp; drive key site actions.",
                           "Convert engaged sessions into qualified lead capture &amp; pipeline."]),
]
tbl = f'<table style="width:100%;border-collapse:collapse;font-size:13px">'
tbl += "<tr>" + fw_cell("KPI FRAMEWORK", INK, "#fff", True) + "".join(
    fw_cell(n, STAGE[k], "#fff", True) for k, n in (("Awareness", "STAGE 1"), ("Consideration", "STAGE 2"), ("Capture", "STAGE 3"))) + "</tr>"
for lab, cells in fw_rows[:2]:
    tbl += "<tr>" + fw_cell(lab, MIST, INK, True) + "".join(fw_cell(c) for c in cells) + "</tr>"
tbl += ("<tr>" + fw_cell("QUALITY / OPTIMIZATION SIGNAL", MIST, INK, True) +
        f'<td colspan="3" style="padding:10px;text-align:center;background:#FDECEF;color:{RED};font-weight:800;'
        f'letter-spacing:1px;border-bottom:1px solid {LINE}">★ ENGAGED SESSIONS</td></tr>')
for lab, cells in fw_rows[2:]:
    tbl += "<tr>" + fw_cell(lab, MIST, INK, True) + "".join(fw_cell(c) for c in cells) + "</tr>"
tbl += "</table>"
tbl += (f'<div style="margin-top:8px;background:#EEF6EE;border-left:4px solid #1E7B4D;padding:8px 12px;font-size:12px;border-radius:6px">'
        f'<b>Framework benefit:</b> standardizes intent measurement across channels while allowing optimizations toward the '
        f'secondary metrics tailored to each funnel stage.</div>')
text("glossary_framework", tbl, row, 0, 24, 10)
row += 10

DEFS = [
    ("Holistic", "Engaged Sessions", "North-star signal. A search session with 3+ page views, 60+ seconds, or a visit to a trial / demo page (F5 definition), measured once across paid + organic (Amplitude). Not comparable before Sep 7, 2026 (Adobe to Amplitude move); use Sep 7, 2026 as the baseline."),
    ("Paid", "Paid Click Share", "Share of available paid clicks F5 captured for its keyword set (Google Ads). Paid counterpart to organic Share of Voice."),
    ("Organic", "Share of Voice (SOV)", "F5's share of organic search visibility for the tracked keyword set. Organic counterpart to Paid Click Share. Awaiting source: Semrush is retired and F5 is confirming the new source."),
    ("Paid", "MQLs", "Marketing Qualified Leads attributed to paid search (Marketo SEM file)."),
    ("Paid", "Cost / Engaged Session", "Paid spend ÷ paid engaged sessions. Primary efficiency benchmark (lower is better)."),
    ("Paid", "Cost / MQL", "Paid spend ÷ paid MQLs. Secondary efficiency benchmark (lower is better)."),
    ("Organic", "Natural Search Visits", "Organic (SEO) sessions from search engines (Amplitude)."),
    ("Organic", "Natural Search WFS", "Web form submits from organic search traffic (Amplitude)."),
    ("Organic", "Organic Impressions", "Times F5 appeared in organic SERPs (Google Search Console)."),
    ("Holistic", "Key Site Actions (HVAs)", "High-value actions from search visits: trial, demo and Contact F5 requests, plus video starts and completes (Amplitude). Data starts Apr 1, 2026; video starts Sep 7, 2026, so earlier periods are lower and there is no last-year comparison yet."),
    ("Holistic", "Pipeline", "Sales pipeline influenced by search (Marketo SEM file). The SEM file has almost no organic MQLs from Jul 2026 and is paid search (cpc) only from Oct 2026, so last-year comparisons are understated."),
    ("Organic", "Organic Rank (min–max)", "Range of organic ranking positions a page / query holds, shown as min–max (not average), since a query can rank across multiple pages."),
    ("Holistic", "Holistic (Clicks / Impr.)", "Paid + organic, summed for like-for-like comparison."),
    ("AI", "LLM / AI Referrals", "Sessions referred by LLM and AI-search surfaces (Amplitude channel = LLM). Proxy for page-level citations."),
]
TAGC = {"Holistic": ("#FDECEF", RED), "Paid": ("#E7F0FA", BLUE), "Organic": ("#FDF1E4", BURNT), "AI": ("#EFEAF7", "#5B3FA0")}


def defs_html(items):
    h = '<div style="font-size:13px">'
    for tag, name, d in items:
        bg, fg = TAGC[tag]
        h += (f'<div style="padding:8px 4px;border-bottom:1px solid {LINE}"><span style="background:{bg};color:{fg};font-size:10px;'
              f'font-weight:800;letter-spacing:.8px;border-radius:4px;padding:2px 6px">{tag.upper()}</span> '
              f'<b style="color:{INK}">{name}</b><div style="color:{GREY};margin-top:3px">{d}</div></div>')
    return h + "</div>"


half = (len(DEFS) + 1) // 2
text("glossary_defs_1", defs_html(DEFS[:half]), row, 0, 12, 13)
text("glossary_defs_2", defs_html(DEFS[half:]), row, 12, 12, 13)
row += 13
text("footer", f'<div style="text-align:center;color:{GREY};font-size:11px;padding:6px">'
               f'Holistic Search Executive Dashboard · F5 × DEPT · built from wireframe v5 · '
               f'Sources: Google Ads, Google Search Console, Amplitude, Marketo SEM file</div>', row, 0, 24, 2)

# =========================================================================== filters
filters = [
    dict(name="Period", title="Period", type="field_filter", default_value="this fiscal quarter", allow_multiple_values=True,
         required=True, ui_config={"type": "advanced", "display": "popover"}, model=MODEL, explore=EXPLORE, field=f("report_date")),
    dict(name="Theater", title="Theater", type="field_filter", default_value="", allow_multiple_values=True, required=False,
         ui_config={"type": "button_group", "display": "inline"}, model=MODEL, explore=EXPLORE, field=f("theater")),
    dict(name="GTM Pillar", title="GTM", type="field_filter", default_value="", allow_multiple_values=True, required=False,
         ui_config={"type": "button_group", "display": "inline"}, model=MODEL, explore=EXPLORE, field=f("gtm_pillar")),
    dict(name="Page Type", title="Page Type", type="field_filter", default_value="", allow_multiple_values=True, required=False,
         ui_config={"type": "tag_list", "display": "popover"}, model=MODEL, explore=EXPLORE, field=f("page_type_group")),
    dict(name="Landing Page", title="Landing Page", type="field_filter", default_value="", allow_multiple_values=True, required=False,
         ui_config={"type": "tag_list", "display": "popover"}, model=MODEL, explore=EXPLORE, field=f("landing_page")),
]


# =========================================================================== emit YAML (flow style via JSON for nested values)
def scalar(v):
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return str(v)
    if isinstance(v, (list, dict)):
        return json.dumps(v, ensure_ascii=False)
    return json.dumps(str(v), ensure_ascii=False)


ORDER = ["name", "title", "model", "explore", "type", "fields", "sorts", "limit", "filters", "listen"]
lines = [
    "# GENERATED by scripts/gen_dashboard.py from the F5 Holistic Search wireframe (v5). Edit the script, then re-run it.",
    "- dashboard: holistic_search_executive",
    '  title: "F5 · Holistic Search — Executive Dashboard"',
    "  layout: newspaper",
    "  preferred_viewer: dashboards-next",
    "  crossfilter_enabled: true",
    '  description: "Paid + organic search performance for F5 with YoY on the same calendar window. North star: Engaged Sessions."',
    "  refresh: 12 hours",
    "  auto_run: true",
    "  embed_style:",
    f'    background_color: "{MIST}"',
    "    show_title: false",
    "    show_filters_bar: true",
    f'    tile_text_color: "{INK}"',
    '    text_tile_text_color: ""',
    "  elements:",
]
for e in elements:
    keys = [k for k in ORDER if k in e] + sorted(k for k in e if k not in ORDER)
    for i, k in enumerate(keys):
        lines.append(f"  {'- ' if i == 0 else '  '}{k}: {scalar(e[k])}")
lines.append("  filters:")
for flt in filters:
    for i, (k, v) in enumerate(flt.items()):
        lines.append(f"  {'- ' if i == 0 else '  '}{k}: {scalar(v)}")
os.makedirs(os.path.dirname(OUT), exist_ok=True)
open(OUT, "w", encoding="utf-8", newline="\n").write("\n".join(lines) + "\n")
print(f"wrote {OUT}: {len(elements)} elements, {len(filters)} filters, {row} rows")
