view: f5_networks_holistic_search_dtable {
  sql_table_name: "DBO"."F5Networks_Holistic_Search_dtable" ;;

  dimension: account_name {
    type: string
    sql: ${TABLE}."ACCOUNT_NAME" ;;
  }
  dimension: auction_abs_top_rate {
    type: number
    sql: ${TABLE}."AUCTION_ABS_TOP_RATE" ;;
  }
  dimension: auction_competitor_is {
    type: number
    sql: ${TABLE}."AUCTION_COMPETITOR_IS" ;;
  }
  dimension: auction_outranking_share {
    type: number
    sql: ${TABLE}."AUCTION_OUTRANKING_SHARE" ;;
  }
  dimension: auction_total_competitors {
    type: number
    sql: ${TABLE}."AUCTION_TOTAL_COMPETITORS" ;;
  }
  dimension: auction_win_rate {
    type: number
    sql: ${TABLE}."AUCTION_WIN_RATE" ;;
  }
  dimension: campaign_name {
    type: string
    sql: ${TABLE}."CAMPAIGN_NAME" ;;
  }
  dimension: channel {
    type: string
    sql: ${TABLE}."CHANNEL" ;;
  }
  dimension: channel_detail {
    type: string
    sql: ${TABLE}."CHANNEL_DETAIL" ;;
  }
  dimension: competitive_density {
    type: number
    sql: ${TABLE}."COMPETITIVE_DENSITY" ;;
  }
  dimension: device {
    type: string
    sql: ${TABLE}."DEVICE" ;;
  }
  dimension: engaged_sessions {
    type: number
    sql: ${TABLE}."ENGAGED_SESSIONS" ;;
  }
  dimension: funnel_mls {
    type: number
    sql: ${TABLE}."FUNNEL_MLS" ;;
  }
  dimension: funnel_mqls {
    type: number
    sql: ${TABLE}."FUNNEL_MQLS" ;;
  }
  dimension: funnel_sals {
    type: number
    sql: ${TABLE}."FUNNEL_SALS" ;;
  }
  dimension: funnel_sqls {
    type: number
    sql: ${TABLE}."FUNNEL_SQLS" ;;
  }
  dimension: funnel_tals {
    type: number
    sql: ${TABLE}."FUNNEL_TALS" ;;
  }
  dimension: funnel_tqls {
    type: number
    sql: ${TABLE}."FUNNEL_TQLS" ;;
  }
  dimension: gads_mqls {
    type: number
    sql: ${TABLE}."GADS_MQLS" ;;
  }
  dimension: gads_web_form_submits {
    type: number
    sql: ${TABLE}."GADS_WEB_FORM_SUBMITS" ;;
  }
  dimension: gtm_detail {
    type: string
    sql: ${TABLE}."GTM_DETAIL" ;;
  }
  dimension: gtm_pillar {
    type: string
    sql: ${TABLE}."GTM_PILLAR" ;;
  }
  dimension: holistic_clicks {
    type: number
    sql: ${TABLE}."HOLISTIC_CLICKS" ;;
  }
  dimension: holistic_impressions {
    type: number
    sql: ${TABLE}."HOLISTIC_IMPRESSIONS" ;;
  }
  dimension: is_high_priority {
    type: yesno
    sql: ${TABLE}."IS_HIGH_PRIORITY" ;;
  }
  dimension: is_prior_year {
    type: yesno
    sql: ${TABLE}."IS_PRIOR_YEAR" ;;
  }
  dimension: key_site_actions {
    type: number
    sql: ${TABLE}."KEY_SITE_ACTIONS" ;;
  }
  dimension: keyword_difficulty {
    type: number
    sql: ${TABLE}."KEYWORD_DIFFICULTY" ;;
  }
  dimension: landing_page {
    type: string
    sql: ${TABLE}."LANDING_PAGE" ;;
  }
  dimension_group: metric {
    type: time
    timeframes: [raw, date, week, month, quarter, year]
    convert_tz: no
    datatype: date
    sql: ${TABLE}."METRIC_DATE" ;;
  }
  dimension: mls {
    type: number
    sql: ${TABLE}."MLS" ;;
  }
  dimension: mqls {
    type: number
    sql: ${TABLE}."MQLS" ;;
  }
  dimension: new_visitors {
    type: number
    sql: ${TABLE}."NEW_VISITORS" ;;
  }
  dimension: organic_clicks {
    type: number
    sql: ${TABLE}."ORGANIC_CLICKS" ;;
  }
  dimension: organic_impressions {
    type: number
    sql: ${TABLE}."ORGANIC_IMPRESSIONS" ;;
  }
  dimension: organic_page_clicks {
    type: number
    sql: ${TABLE}."ORGANIC_PAGE_CLICKS" ;;
  }
  dimension: organic_page_impressions {
    type: number
    sql: ${TABLE}."ORGANIC_PAGE_IMPRESSIONS" ;;
  }
  dimension: organic_page_position_x_impr {
    type: number
    sql: ${TABLE}."ORGANIC_PAGE_POSITION_X_IMPR" ;;
  }
  dimension: organic_position_max {
    type: number
    sql: ${TABLE}."ORGANIC_POSITION_MAX" ;;
  }
  dimension: organic_position_min {
    type: number
    sql: ${TABLE}."ORGANIC_POSITION_MIN" ;;
  }
  dimension: organic_position_x_impr {
    type: number
    sql: ${TABLE}."ORGANIC_POSITION_X_IMPR" ;;
  }
  dimension: page_locale {
    type: string
    sql: ${TABLE}."PAGE_LOCALE" ;;
  }
  dimension: page_type {
    type: string
    sql: ${TABLE}."PAGE_TYPE" ;;
  }
  dimension: page_views {
    type: number
    sql: ${TABLE}."PAGE_VIEWS" ;;
  }
  dimension: paid_available_impressions {
    type: number
    sql: ${TABLE}."PAID_AVAILABLE_IMPRESSIONS" ;;
  }
  dimension: paid_clicks {
    type: number
    sql: ${TABLE}."PAID_CLICKS" ;;
  }
  dimension: paid_cost {
    type: number
    sql: ${TABLE}."PAID_COST" ;;
  }
  dimension: paid_cs_clicks {
    type: number
    sql: ${TABLE}."PAID_CS_CLICKS" ;;
  }
  dimension: paid_eligible_clicks {
    type: number
    sql: ${TABLE}."PAID_ELIGIBLE_CLICKS" ;;
  }
  dimension: paid_impressions {
    type: number
    sql: ${TABLE}."PAID_IMPRESSIONS" ;;
  }
  dimension: paid_is_impressions {
    type: number
    sql: ${TABLE}."PAID_IS_IMPRESSIONS" ;;
  }
  dimension: paid_status {
    type: string
    sql: ${TABLE}."PAID_STATUS" ;;
  }
  dimension: pipeline {
    type: number
    sql: ${TABLE}."PIPELINE" ;;
  }
  dimension: query {
    type: string
    sql: ${TABLE}."QUERY" ;;
  }
  dimension_group: report {
    type: time
    timeframes: [raw, date, week, month, quarter, year]
    convert_tz: no
    datatype: date
    sql: ${TABLE}."REPORT_DATE" ;;
  }
  dimension: returning_visitors {
    type: number
    sql: ${TABLE}."RETURNING_VISITORS" ;;
  }
  dimension: search_volume {
    type: number
    sql: ${TABLE}."SEARCH_VOLUME" ;;
  }
  dimension: segment {
    type: string
    sql: ${TABLE}."SEGMENT" ;;
  }
  dimension: semrush_position {
    type: number
    sql: ${TABLE}."SEMRUSH_POSITION" ;;
  }
  dimension: semrush_search_volume_kw {
    type: number
    sql: ${TABLE}."SEMRUSH_SEARCH_VOLUME_KW" ;;
  }
  dimension: semrush_traffic {
    type: number
    sql: ${TABLE}."SEMRUSH_TRAFFIC" ;;
  }
  dimension: sessions {
    type: number
    sql: ${TABLE}."SESSIONS" ;;
  }
  dimension: source {
    type: string
    sql: ${TABLE}."SOURCE" ;;
  }
  dimension: tals {
    type: number
    sql: ${TABLE}."TALS" ;;
  }
  dimension: theater {
    type: string
    sql: ${TABLE}."THEATER" ;;
  }
  dimension: tqls {
    type: number
    sql: ${TABLE}."TQLS" ;;
  }
  dimension: web_form_submits {
    type: number
    sql: ${TABLE}."WEB_FORM_SUBMITS" ;;
  }
  measure: count {
    type: count
    drill_fields: [campaign_name, account_name]
  }
}
