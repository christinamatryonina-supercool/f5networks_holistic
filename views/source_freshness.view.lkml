# Latest this-year report date per source.
#
# Two jobs:
#  1. Caps the stacked last-year rows, so a quarter-to-date window compares the
#     same days in both years (the last-year rows run to the end of the calendar,
#     this year stops at the last load).
#  2. Feeds the "Data through" badge and the freshness strip on the dashboard.

view: source_freshness {
  derived_table: {
    sql:
      SELECT "SOURCE"               AS source,
             MAX("REPORT_DATE")     AS max_report_date
      FROM "DBO"."F5Networks_Holistic_Search_dtable"
      WHERE NOT COALESCE("IS_PRIOR_YEAR", FALSE)
      GROUP BY 1 ;;
    # Ephemeral on purpose: snowflake-dwh has no PDT scratch schema, so Looker
    # inlines this as a subquery (one cheap GROUP BY) instead of persisting it.
  }

  dimension: source {
    primary_key: yes
    hidden: yes
    sql: ${TABLE}.source ;;
  }

  dimension: max_report_date {
    label: "Source Data Through"
    group_label: "Data freshness"
    type: date
    datatype: date
    convert_tz: no
    sql: ${TABLE}.max_report_date ;;
  }

  dimension: days_behind {
    label: "Days Behind"
    group_label: "Data freshness"
    type: number
    sql: DATEDIFF(day, ${TABLE}.max_report_date, CURRENT_DATE()) ;;
    html: {% if value <= 2 %}<span style="color:#1E7B4D;font-weight:600">● {{ value }}d</span>{% elsif value <= 7 %}<span style="color:#B76E00;font-weight:600">● {{ value }}d</span>{% else %}<span style="color:#C8102E;font-weight:600">● {{ value }}d</span>{% endif %} ;;
  }
}
