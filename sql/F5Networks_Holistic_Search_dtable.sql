-- =====================================================================================
-- DWH.DBO."F5Networks_Holistic_Search_dtable"  -  source of truth for the dashboard table
-- =====================================================================================
-- Change 15 Dec 2026 (DTB-125): paid landing page.
--   Google Ads branch (1) took final_urls from google_keyword_new_fact, which is only filled
--   when a keyword has its own URL override. F5 sets the URL on the ad, so paid rows had
--   no landing page. Now:
--     * keyword has its own URL     -> use it (exact, as before)
--     * otherwise                   -> split the keyword's metrics across its ad group's ad
--                                      final URLs (google_ad_new_fact) by each URL's share of
--                                      the ad group's ad clicks that day (impressions if no
--                                      clicks, evenly if neither). Single-URL ad groups are exact.
--     * ad group has no ads that day -> keep the row, landing page NULL (nothing lost)
--   Shares of one ad group add up to 1, so paid totals do not change.
--   Search for "DTB-125" to see every edited line.
-- Also: COPY GRANTS added so the Looker role keeps SELECT after the replace.
-- Change 21 Dec 2026: Key Site Actions (HVAs) = Amplitude HVA_TOTAL. Apply only after
--   F5_sFTP_AmpDataPull has the HVA columns (sql/qa_f5_feeds.sql, check 5).
-- =====================================================================================

create or replace dynamic table DWH.DBO."F5Networks_Holistic_Search_dtable"(
	REPORT_DATE,
	IS_PRIOR_YEAR,
	METRIC_DATE,
	SOURCE,
	CHANNEL,
	CHANNEL_DETAIL,
	THEATER,
	GTM_PILLAR,
	GTM_DETAIL,
	SEGMENT,
	IS_HIGH_PRIORITY,
	PAID_STATUS,
	ACCOUNT_NAME,
	CAMPAIGN_NAME,
	DEVICE,
	PAGE_TYPE,
	PAGE_LOCALE,
	LANDING_PAGE,
	QUERY,
	PAID_IMPRESSIONS,
	PAID_CLICKS,
	PAID_COST,
	PAID_IS_IMPRESSIONS,
	PAID_AVAILABLE_IMPRESSIONS,
	PAID_CS_CLICKS,
	PAID_ELIGIBLE_CLICKS,
	GADS_MQLS,
	GADS_WEB_FORM_SUBMITS,
	ORGANIC_IMPRESSIONS,
	ORGANIC_CLICKS,
	ORGANIC_POSITION_X_IMPR,
	ORGANIC_PAGE_IMPRESSIONS,
	ORGANIC_PAGE_CLICKS,
	ORGANIC_PAGE_POSITION_X_IMPR,
	SEMRUSH_TRAFFIC,
	SEMRUSH_SEARCH_VOLUME_KW,
	SESSIONS,
	ENGAGED_SESSIONS,
	NEW_VISITORS,
	RETURNING_VISITORS,
	PAGE_VIEWS,
	WEB_FORM_SUBMITS,
	KEY_SITE_ACTIONS,
	MLS,
	MQLS,
	TALS,
	TQLS,
	PIPELINE,
	FUNNEL_MLS,
	FUNNEL_MQLS,
	FUNNEL_SALS,
	FUNNEL_SQLS,
	FUNNEL_TALS,
	FUNNEL_TQLS,
	AUCTION_COMPETITOR_IS,
	AUCTION_OUTRANKING_SHARE,
	AUCTION_WIN_RATE,
	AUCTION_ABS_TOP_RATE,
	AUCTION_TOTAL_COMPETITORS,
	ORGANIC_POSITION_MIN,
	ORGANIC_POSITION_MAX,
	SEARCH_VOLUME,
	KEYWORD_DIFFICULTY,
	COMPETITIVE_DENSITY,
	SEMRUSH_POSITION,
	HOLISTIC_CLICKS,
	HOLISTIC_IMPRESSIONS
) target_lag = '12 hours' refresh_mode = FULL initialize = ON_CREATE warehouse = ETL_HIGH
 COPY GRANTS
 COMMENT='F5 Holistic Search: one table for the Holistic Search dashboard (Paid + Organic + Site + Marketo), with prior-year rows for YoY.'
 as
WITH

-- RAW sFTP LANDING TABLES  (Matillion: F5_sFTP_Amp -> F5_sFTP_AmpDataPull, F5_sFTP_SEM -> F5_sFTP_SEM, F5_sFTP_FunnelMetrics -> F5_sFTP_FunnelMetrics)
amp_src AS (
    SELECT r.*
    FROM DWH.DBO."F5_sFTP_AmpDataPull" r
)
,sem_src AS (
    SELECT r.*,
           COALESCE(TRY_TO_DATE(r."Day of Engagement Date", 'MMMM DD, YYYY'),
                    TRY_TO_DATE(r."Day of Engagement Date")) AS engagement_date
    FROM DWH.DBO."F5_sFTP_SEM" r
)


-- HELPERS
,semrush_src AS (
    SELECT s.*,
           ROW_NUMBER() OVER (PARTITION BY s."Timestamp", LOWER(TRIM(s."Keyword")) ORDER BY s."Position" NULLS LAST) AS kw_rn
    FROM DWH.DBO.F5_SEMRUSH_MANUAL s
    WHERE s."Timestamp" >= DATE_TRUNC('month', DATEADD('month', -37, CURRENT_DATE()))
)
,auction AS (
    -- pre-aggregate so the join can never multiply keyword rows
    SELECT "Account name"           AS account_name,
           UPPER(TRIM("Search keyword")) AS keyword,
           "Date"::DATE             AS auction_date,
           AVG("Avg Competitor Search IS %") AS competitor_is,
           AVG("Outranking Share")          AS outranking_share,
           AVG("Win Rate %")                AS win_rate,
           AVG("ABS Top of Page Rate %")    AS abs_top_rate,
           AVG("Total Competitors")         AS total_competitors
    FROM DWH.DBO."F5_GoogleAdsAuction_Agr"
    GROUP BY 1, 2, 3
)
-- DTB-125: landing pages of each ad group per day, from the AD fact (final_urls on 100% of rows)
,gads_ad_lp AS (
    SELECT a."date_id"                 AS date_id,
           a."adgroup_id"              AS adgroup_id,
           a."final_urls"              AS final_url,          -- normalised later in lp, like every source
           SUM(ZEROIFNULL(a."clicks"))      AS ad_clicks,
           SUM(ZEROIFNULL(a."impressions")) AS ad_impressions
    FROM DWH.DBO."google_ad_new_fact" a
    JOIN DWH.DBO."dim_date" d ON a."date_id" = d."date_id"
    WHERE a."client_id" = '1581'
      AND d."date" >= DATE_TRUNC('month', DATEADD('month', -37, CURRENT_DATE()))
    GROUP BY 1, 2, 3
)
-- DTB-125: each landing page's share of its ad group's day (sums to 1 per ad group x day)
,gads_lp_share AS (
    SELECT date_id, adgroup_id, final_url,
           COALESCE(
               ad_clicks      / NULLIF(SUM(ad_clicks)      OVER (PARTITION BY date_id, adgroup_id), 0),
               ad_impressions / NULLIF(SUM(ad_impressions) OVER (PARTITION BY date_id, adgroup_id), 0),
               1 / COUNT(*) OVER (PARTITION BY date_id, adgroup_id)
           ) AS lp_share
    FROM gads_ad_lp
)
,kw_gtm AS (          -- manual keyword -> GTM (deduped)
    SELECT UPPER(TRIM(KEYWORD)) AS k, ANY_VALUE(GTM) AS gtm
    FROM DWH.DBO.F5_NEWKEYWORDGTM_MANUAL GROUP BY 1
)
,kw_paid_gtm AS (     -- fallback: keyword -> GTM from its campaign name
    SELECT UPPER(TRIM("Keyword")) AS k, ANY_VALUE(NULLIF("PaidGTM", 'Unknown')) AS gtm
    FROM DWH.DBO."F5Networks_GAds_GTM" GROUP BY 1
)
,kw_high_priority AS (SELECT DISTINCT LOWER(TRIM("Keyword"))  AS k FROM DWH.DBO."F5_HighPriorityKeywords_Manual")
,kw_active        AS (SELECT DISTINCT LOWER(TRIM("criteria")) AS k FROM DWH.DBO."F5Networks_GAds_Active")

,gtm_map (raw, gtm_pillar) AS (
    SELECT * FROM VALUES
        ('ENTERPRISE AI', 'AI'), ('AI GUARDRAILS', 'AI'), ('AI DATA DELIVERY', 'AI'), ('AI', 'AI'),
        ('WIN AI DELIVERY & SECURITY', 'AI'),
        ('SECURITY', 'Security'), ('SCALE XC THROUGH SECURITY', 'Security'),
        ('ADSP', 'ADSP'), ('BIG-IP', 'ADSP'), ('NGINX', 'ADSP'), ('SELL THE ADSP PLATFORM', 'ADSP'),
        ('BIG-IP MOD', 'ADSP'),                                                        -- Amplitude
        ('ESTABLISH AI REVENUE', 'AI'), ('SELL SAAS AND SECURITY', 'Security'),        -- Marketo, previous naming
        ('SELL THE PLATFORM', 'ADSP'), ('SEIZE THE TECH REFRESH', 'ADSP'),             -- TODO confirm tech refresh = ADSP
        ('OTHER', 'Other')
)
,theater_map (raw, theater) AS (
    SELECT * FROM VALUES
        ('NA', 'AMER'), ('AMER', 'AMER'), ('NORTH AMERICA', 'AMER'), ('US', 'AMER'),
        ('EMEA', 'EMEA'), ('LATAM', 'LATAM'),
        ('APCJ', 'APCJ'), ('APAC', 'APCJ'), ('APJ', 'APCJ')
)
,locale_theater (locale, theater) AS (   -- organic rows have no theater: derive from URL locale (proxy)
    SELECT * FROM VALUES
        ('ja_jp', 'APCJ'), ('ko_kr', 'APCJ'), ('zh_cn', 'APCJ'), ('zh_tw', 'APCJ'), ('en_in', 'APCJ'), ('en_au', 'APCJ'),
        ('fr_fr', 'EMEA'), ('de_de', 'EMEA'), ('es_es', 'EMEA'), ('it_it', 'EMEA'), ('en_gb', 'EMEA'),
        ('pt_br', 'LATAM'), ('es_la', 'LATAM'), ('es_mx', 'LATAM')
),

-- MAIN SOURCES TABLE: every source, same columns
unioned AS (
    -- 1. Google Ads - keyword performance (paid clicks, impressions, cost, impression/click share, auction insights)
    --    DTB-125: landing page from the keyword override, else from the ad group's ads; metrics x lp_share
    SELECT
        CAST(d."date" AS DATE) AS metric_date,
        CAST('Google Ads' AS VARCHAR) AS source,
        CAST('Paid' AS VARCHAR) AS channel,
        CAST('Paid Search' AS VARCHAR) AS channel_detail,
        CAST(REGEXP_SUBSTR(g."account_name", '\\(([^)]+)\\)', 1, 1, 'e', 1) AS VARCHAR) AS theater_raw,
        CAST(CASE
            WHEN g."campaign_name" ILIKE ANY ('%Security%', '%WAAP%', '%Advanced WAF%', '%BOT%') THEN 'Security'
            WHEN g."campaign_name" ILIKE '%NGINX%'           THEN 'NGINX'
            WHEN g."campaign_name" ILIKE '%AIGuardrails%'    THEN 'AI Guardrails'
            WHEN g."campaign_name" ILIKE '%AIDataDelivery%'  THEN 'AI Data Delivery'  -- FIX: old '%AI_%' used '_' as a wildcard, so any name containing 'AI'+char (e.g. 'Brand General Main') became Enterprise AI
            WHEN REGEXP_LIKE(g."campaign_name", '.*(^|[^a-z])ai[_ -].*|.*(aiawareness|appworld).*', 'i') THEN 'Enterprise AI'
            WHEN g."campaign_name" ILIKE '%BIG-IP%'          THEN 'BIG-IP'
            WHEN g."campaign_name" ILIKE ANY ('%XC%', '%Distributed Cloud%', '%Multi-Cloud-Networking%',
                                              '%Brand General%', '%Application Network Performance%') THEN 'ADSP'
        END AS VARCHAR) AS gtm_raw,
        CAST(g."account_name" AS VARCHAR) AS account_name,
        CAST(g."campaign_name" AS VARCHAR) AS campaign_name,
        CAST(g."device_type" AS VARCHAR) AS device,
        CAST(COALESCE(NULLIF(TRANSLATE(COALESCE(g."final_urls", ''), '[]" ', ''), ''), s.final_url) AS VARCHAR) AS landing_page_raw,   -- DTB-125
        CAST(LOWER(TRIM(g."keyword_text")) AS VARCHAR) AS query,
        CAST(ZEROIFNULL(g."impressions") * COALESCE(s.lp_share, 1) AS FLOAT) AS paid_impressions,                                     -- DTB-125: x lp_share
        CAST(ZEROIFNULL(g."clicks") * COALESCE(s.lp_share, 1) AS FLOAT) AS paid_clicks,
        CAST(ZEROIFNULL(g."cost") * COALESCE(s.lp_share, 1) AS FLOAT) AS paid_cost,
        CAST(IFF(g."search_impression_share" IS NOT NULL, ZEROIFNULL(g."impressions"), 0) * COALESCE(s.lp_share, 1) AS FLOAT) AS paid_is_impressions,
        CAST(CASE WHEN g."search_impression_share" IS NULL THEN 0
             WHEN g."search_impression_share" = 0 THEN ZEROIFNULL(g."impressions") / 0.0999  -- Google reports <10% as 0
             ELSE ZEROIFNULL(g."impressions") / g."search_impression_share" END * COALESCE(s.lp_share, 1) AS FLOAT) AS paid_available_impressions,
        CAST(IFF(g."search_click_share" > 0, ZEROIFNULL(g."clicks"), 0) * COALESCE(s.lp_share, 1) AS FLOAT) AS paid_cs_clicks,
        CAST(IFF(g."search_click_share" > 0, ZEROIFNULL(g."clicks") / g."search_click_share", 0) * COALESCE(s.lp_share, 1) AS FLOAT) AS paid_eligible_clicks,
        CAST(ar.competitor_is AS FLOAT) AS auction_competitor_is,
        CAST(ar.outranking_share AS FLOAT) AS auction_outranking_share,
        CAST(ar.win_rate AS FLOAT) AS auction_win_rate,
        CAST(ar.abs_top_rate AS FLOAT) AS auction_abs_top_rate,
        CAST(ar.total_competitors AS FLOAT) AS auction_total_competitors,
        CAST(NULL AS FLOAT) AS gads_mqls,
        CAST(NULL AS FLOAT) AS gads_web_form_submits,
        CAST(NULL AS FLOAT) AS organic_impressions,
        CAST(NULL AS FLOAT) AS organic_clicks,
        CAST(NULL AS FLOAT) AS organic_position_x_impr,
        CAST(NULL AS FLOAT) AS organic_position,
        CAST(NULL AS FLOAT) AS organic_page_impressions,
        CAST(NULL AS FLOAT) AS organic_page_clicks,
        CAST(NULL AS FLOAT) AS organic_page_position_x_impr,
        CAST(NULL AS FLOAT) AS search_volume,
        CAST(NULL AS FLOAT) AS keyword_difficulty,
        CAST(NULL AS FLOAT) AS competitive_density,
        CAST(NULL AS FLOAT) AS semrush_position,
        CAST(NULL AS FLOAT) AS semrush_traffic,
        CAST(NULL AS FLOAT) AS semrush_search_volume_kw,
        CAST(NULL AS FLOAT) AS sessions,
        CAST(NULL AS FLOAT) AS engaged_sessions,
        CAST(NULL AS FLOAT) AS new_visitors,
        CAST(NULL AS FLOAT) AS returning_visitors,
        CAST(NULL AS FLOAT) AS page_views,
        CAST(NULL AS FLOAT) AS web_form_submits,
        CAST(NULL AS FLOAT) AS key_site_actions,
        CAST(NULL AS FLOAT) AS mls,
        CAST(NULL AS FLOAT) AS mqls,
        CAST(NULL AS FLOAT) AS tals,
        CAST(NULL AS FLOAT) AS tqls,
        CAST(NULL AS FLOAT) AS pipeline,
        CAST(NULL AS FLOAT) AS funnel_mls,
        CAST(NULL AS FLOAT) AS funnel_mqls,
        CAST(NULL AS FLOAT) AS funnel_sals,
        CAST(NULL AS FLOAT) AS funnel_sqls,
        CAST(NULL AS FLOAT) AS funnel_tals,
        CAST(NULL AS FLOAT) AS funnel_tqls
    FROM DWH.DBO."google_keyword_new_fact" g
    JOIN DWH.DBO."dim_date" d ON g."date_id" = d."date_id"
    LEFT JOIN auction ar
           ON ar.account_name = g."account_name"            -- FIX: old view joined AMER auction data to every account
          AND ar.keyword      = UPPER(TRIM(g."keyword_text"))
          AND ar.auction_date = d."date"
    LEFT JOIN gads_lp_share s                                                          -- DTB-125
           ON s.date_id    = g."date_id"
          AND s.adgroup_id = g."adgroup_id"
          AND NULLIF(TRANSLATE(COALESCE(g."final_urls", ''), '[]" ', ''), '') IS NULL  -- only when the keyword has no URL of its own
    WHERE g."client_id" = '1581'
      AND d."date" >= DATE_TRUNC('month', DATEADD('month', -37, CURRENT_DATE()))
      AND g."account_name" NOT ILIKE '%YouTube%'                                      -- video account, not search
      AND (ZEROIFNULL(g."impressions") > 0 OR ZEROIFNULL(g."clicks") > 0 OR ZEROIFNULL(g."cost") > 0)

    UNION ALL

    -- 2. Google Ads - keyword conversions (MQL / WFS as tracked in Google Ads)
    SELECT
        d."date" AS metric_date,
        'Google Ads (Conversions)' AS source,
        'Paid' AS channel,
        'Paid Search' AS channel_detail,
        REGEXP_SUBSTR(g."account_name", '\\(([^)]+)\\)', 1, 1, 'e', 1) AS theater_raw,
        CASE
            WHEN g."campaign_name" ILIKE ANY ('%Security%', '%WAAP%', '%Advanced WAF%', '%BOT%') THEN 'Security'
            WHEN g."campaign_name" ILIKE '%NGINX%'           THEN 'NGINX'
            WHEN g."campaign_name" ILIKE '%AIGuardrails%'    THEN 'AI Guardrails'
            WHEN g."campaign_name" ILIKE '%AIDataDelivery%'  THEN 'AI Data Delivery' -- FIX: old '%AI_%' used '_' as a wildcard, so any name containing 'AI'+char (e.g. 'Brand General Main') became Enterprise AI
            WHEN REGEXP_LIKE(g."campaign_name", '.*(^|[^a-z])ai[_ -].*|.*(aiawareness|appworld).*', 'i') THEN 'Enterprise AI'
            WHEN g."campaign_name" ILIKE '%BIG-IP%'          THEN 'BIG-IP'
            WHEN g."campaign_name" ILIKE ANY ('%XC%', '%Distributed Cloud%', '%Multi-Cloud-Networking%',
                                              '%Brand General%', '%Application Network Performance%') THEN 'ADSP'
        END AS gtm_raw,
        g."account_name" AS account_name,
        g."campaign_name" AS campaign_name,
        g."device_type" AS device,
        g."final_urls" AS landing_page_raw,
        LOWER(TRIM(g."criteria")) AS query,
        NULL AS paid_impressions,
        NULL AS paid_clicks,
        NULL AS paid_cost,
        NULL AS paid_is_impressions,
        NULL AS paid_available_impressions,
        NULL AS paid_cs_clicks,
        NULL AS paid_eligible_clicks,
        NULL AS auction_competitor_is,
        NULL AS auction_outranking_share,
        NULL AS auction_win_rate,
        NULL AS auction_abs_top_rate,
        NULL AS auction_total_competitors,
        IFF(g."conversion_type_name" = 'F5 Marketo MQL', ZEROIFNULL(g."all_conversions"), 0) AS gads_mqls,
        IFF(g."conversion_type_name" = 'Web Form Submit (Global)', ZEROIFNULL(g."all_conversions"), 0) AS gads_web_form_submits,
        NULL AS organic_impressions,
        NULL AS organic_clicks,
        NULL AS organic_position_x_impr,
        NULL AS organic_position,
        NULL AS organic_page_impressions,
        NULL AS organic_page_clicks,
        NULL AS organic_page_position_x_impr,
        NULL AS search_volume,
        NULL AS keyword_difficulty,
        NULL AS competitive_density,
        NULL AS semrush_position,
        NULL AS semrush_traffic,
        NULL AS semrush_search_volume_kw,
        NULL AS sessions,
        NULL AS engaged_sessions,
        NULL AS new_visitors,
        NULL AS returning_visitors,
        NULL AS page_views,
        NULL AS web_form_submits,
        NULL AS key_site_actions,
        NULL AS mls,
        NULL AS mqls,
        NULL AS tals,
        NULL AS tqls,
        NULL AS pipeline,
        NULL AS funnel_mls,
        NULL AS funnel_mqls,
        NULL AS funnel_sals,
        NULL AS funnel_sqls,
        NULL AS funnel_tals,
        NULL AS funnel_tqls
    FROM DWH.DBO."google_keyword_conversion_fact" g
    JOIN DWH.DBO."dim_date" d ON g."date_id" = d."date_id"
    WHERE g."client_id" = '1581'
      AND d."date" >= DATE_TRUNC('month', DATEADD('month', -37, CURRENT_DATE()))
      AND g."account_name" NOT ILIKE '%YouTube%'                                      -- video account, not search
      AND g."conversion_type_name" IN ('F5 Marketo MQL', 'Web Form Submit (Global)')
      AND ZEROIFNULL(g."all_conversions") <> 0

    UNION ALL

    -- 3. Google Search Console (F5_GSCQPD_Holistic) - query/page/device sets are each additive on their own
    SELECT
        gsc."Date"::DATE AS metric_date,
        'Google Search Console' AS source,
        'Organic' AS channel,
        'Organic Search' AS channel_detail,
        NULL AS theater_raw,
        NULL AS gtm_raw,
        NULL AS account_name,
        NULL AS campaign_name,
        gsc."Device" AS device,
        NULLIF(gsc."Page", '') AS landing_page_raw,
        LOWER(TRIM(gsc."Query")) AS query,
        NULL AS paid_impressions,
        NULL AS paid_clicks,
        NULL AS paid_cost,
        NULL AS paid_is_impressions,
        NULL AS paid_available_impressions,
        NULL AS paid_cs_clicks,
        NULL AS paid_eligible_clicks,
        NULL AS auction_competitor_is,
        NULL AS auction_outranking_share,
        NULL AS auction_win_rate,
        NULL AS auction_abs_top_rate,
        NULL AS auction_total_competitors,
        NULL AS gads_mqls,
        NULL AS gads_web_form_submits,
        gsc."Impressions_Query" AS organic_impressions,
        gsc."Clicks_Query" AS organic_clicks,
        gsc."Position_Query" * gsc."Impressions_Query" AS organic_position_x_impr,
        gsc."Position_Query" AS organic_position,
        gsc."Impressions_Page" AS organic_page_impressions,
        gsc."Clicks_Page" AS organic_page_clicks,
        gsc."Position_Page" * gsc."Impressions_Page" AS organic_page_position_x_impr,
        NULL AS search_volume,
        NULL AS keyword_difficulty,
        NULL AS competitive_density,
        NULL AS semrush_position,
        NULL AS semrush_traffic,
        NULL AS semrush_search_volume_kw,
        NULL AS sessions,
        NULL AS engaged_sessions,
        NULL AS new_visitors,
        NULL AS returning_visitors,
        NULL AS page_views,
        NULL AS web_form_submits,
        NULL AS key_site_actions,
        NULL AS mls,
        NULL AS mqls,
        NULL AS tals,
        NULL AS tqls,
        NULL AS pipeline,
        NULL AS funnel_mls,
        NULL AS funnel_mqls,
        NULL AS funnel_sals,
        NULL AS funnel_sqls,
        NULL AS funnel_tals,
        NULL AS funnel_tqls
    FROM DWH.DBO."F5_GSCQPD_Holistic" gsc
    WHERE gsc."Date"::DATE >= DATE_TRUNC('month', DATEADD('month', -37, CURRENT_DATE()))

    UNION ALL

    -- 4. Semrush (manual) - search volume, difficulty, competition, organic position
    SELECT
        s."Timestamp"::DATE AS metric_date,
        'Semrush' AS source,
        'Organic' AS channel,
        'Organic Search' AS channel_detail,
        NULL AS theater_raw,
        NULL AS gtm_raw,
        NULL AS account_name,
        NULL AS campaign_name,
        NULL AS device,
        s."URL" AS landing_page_raw,
        LOWER(TRIM(s."Keyword")) AS query,
        NULL AS paid_impressions,
        NULL AS paid_clicks,
        NULL AS paid_cost,
        NULL AS paid_is_impressions,
        NULL AS paid_available_impressions,
        NULL AS paid_cs_clicks,
        NULL AS paid_eligible_clicks,
        NULL AS auction_competitor_is,
        NULL AS auction_outranking_share,
        NULL AS auction_win_rate,
        NULL AS auction_abs_top_rate,
        NULL AS auction_total_competitors,
        NULL AS gads_mqls,
        NULL AS gads_web_form_submits,
        NULL AS organic_impressions,
        NULL AS organic_clicks,
        NULL AS organic_position_x_impr,
        NULL AS organic_position,
        NULL AS organic_page_impressions,
        NULL AS organic_page_clicks,
        NULL AS organic_page_position_x_impr,
        s."SearchVolume" AS search_volume,
        s."KeywordDifficulty" AS keyword_difficulty,
        s."Competition" AS competitive_density,
        s."Position" AS semrush_position,
        s."Traffic" AS semrush_traffic,
        IFF(s.kw_rn = 1, s."SearchVolume", NULL) AS semrush_search_volume_kw,
        NULL AS sessions,
        NULL AS engaged_sessions,
        NULL AS new_visitors,
        NULL AS returning_visitors,
        NULL AS page_views,
        NULL AS web_form_submits,
        NULL AS key_site_actions,
        NULL AS mls,
        NULL AS mqls,
        NULL AS tals,
        NULL AS tqls,
        NULL AS pipeline,
        NULL AS funnel_mls,
        NULL AS funnel_mqls,
        NULL AS funnel_sals,
        NULL AS funnel_sqls,
        NULL AS funnel_tals,
        NULL AS funnel_tqls
    FROM semrush_src s

    UNION ALL

    -- 5. Amplitude (sFTP amp_*.csv) - engaged sessions, visitors, WFS by landing page x theater x GTM
    SELECT
        a."DATE" AS metric_date,
        'Amplitude' AS source,
        CASE a."CHANNEL" WHEN 'Organic Search' THEN 'Organic' WHEN 'Paid Search' THEN 'Paid'
                       WHEN 'LLM Search' THEN 'LLM' ELSE 'Other' END AS channel,
        a."CHANNEL" AS channel_detail,
        IFF(UPPER(TRIM(a."GTM_PILLAR")) IN ('NA', 'AMER', 'EMEA', 'APCJ', 'LATAM')    -- FIX: theater landed in GTM_PILLAR
            AND COALESCE(UPPER(TRIM(a."THEATER")), 'UNKNOWN') = 'UNKNOWN', a."GTM_PILLAR", a."THEATER") AS theater_raw,
        IFF(UPPER(TRIM(a."GTM_PILLAR")) IN ('NA', 'AMER', 'EMEA', 'APCJ', 'LATAM'), NULL,
            NULLIF(TRIM(a."GTM_PILLAR"), '')) AS gtm_raw,
        NULL AS account_name,
        NULL AS campaign_name,
        NULL AS device,
        a."LANDING_PAGE" AS landing_page_raw,
        NULL AS query,
        NULL AS paid_impressions,
        NULL AS paid_clicks,
        NULL AS paid_cost,
        NULL AS paid_is_impressions,
        NULL AS paid_available_impressions,
        NULL AS paid_cs_clicks,
        NULL AS paid_eligible_clicks,
        NULL AS auction_competitor_is,
        NULL AS auction_outranking_share,
        NULL AS auction_win_rate,
        NULL AS auction_abs_top_rate,
        NULL AS auction_total_competitors,
        NULL AS gads_mqls,
        NULL AS gads_web_form_submits,
        NULL AS organic_impressions,
        NULL AS organic_clicks,
        NULL AS organic_position_x_impr,
        NULL AS organic_position,
        NULL AS organic_page_impressions,
        NULL AS organic_page_clicks,
        NULL AS organic_page_position_x_impr,
        NULL AS search_volume,
        NULL AS keyword_difficulty,
        NULL AS competitive_density,
        NULL AS semrush_position,
        NULL AS semrush_traffic,
        NULL AS semrush_search_volume_kw,
        a."SESSIONS" AS sessions,
        a."ENGAGED_SESSIONS" AS engaged_sessions,
        a."NEW_VISITORS" AS new_visitors,
        a."RETURNING_VISITORS" AS returning_visitors,
        a."PAGE_VIEWS" AS page_views,
        a."WEB_FORM_SUBMITS" AS web_form_submits,
        a."HVA_TOTAL" AS key_site_actions,                                          -- Dec 2026: HVA columns added by F5 (trial + demo + contact + video start + video complete)
        NULL AS mls,
        NULL AS mqls,
        NULL AS tals,
        NULL AS tqls,
        NULL AS pipeline,
        NULL AS funnel_mls,
        NULL AS funnel_mqls,
        NULL AS funnel_sals,
        NULL AS funnel_sqls,
        NULL AS funnel_tals,
        NULL AS funnel_tqls
    FROM amp_src a

    UNION ALL

    -- 6. SEM file (F5_sFTP_SEM, Marketo) - MLs, MQLs, TAL, TQL, multi-touch pipeline by theater x GTM
    SELECT
        s.engagement_date AS metric_date,
        'SEM File (Marketo)' AS source,
        CASE WHEN s.UTM_MEDIUM_C ILIKE ANY ('%cpc%', '%ppc%') THEN 'Paid'           -- multi-touch values: 'cpc,cpc', 'ppc,cpc'
             WHEN s.UTM_MEDIUM_C ILIKE '%organic%'           THEN 'Organic'
             ELSE 'Other' END AS channel,
        'UTM: ' || COALESCE(s.UTM_MEDIUM_C, 'n/a') AS channel_detail,
        s."Person Theater" AS theater_raw,
        s."GTM Priority" AS gtm_raw,
        NULL AS account_name,
        NULL AS campaign_name,
        NULL AS device,
        NULL AS landing_page_raw,
        NULL AS query,
        NULL AS paid_impressions,
        NULL AS paid_clicks,
        NULL AS paid_cost,
        NULL AS paid_is_impressions,
        NULL AS paid_available_impressions,
        NULL AS paid_cs_clicks,
        NULL AS paid_eligible_clicks,
        NULL AS auction_competitor_is,
        NULL AS auction_outranking_share,
        NULL AS auction_win_rate,
        NULL AS auction_abs_top_rate,
        NULL AS auction_total_competitors,
        NULL AS gads_mqls,
        NULL AS gads_web_form_submits,
        NULL AS organic_impressions,
        NULL AS organic_clicks,
        NULL AS organic_position_x_impr,
        NULL AS organic_position,
        NULL AS organic_page_impressions,
        NULL AS organic_page_clicks,
        NULL AS organic_page_position_x_impr,
        NULL AS search_volume,
        NULL AS keyword_difficulty,
        NULL AS competitive_density,
        NULL AS semrush_position,
        NULL AS semrush_traffic,
        NULL AS semrush_search_volume_kw,
        NULL AS sessions,
        NULL AS engaged_sessions,
        NULL AS new_visitors,
        NULL AS returning_visitors,
        NULL AS page_views,
        NULL AS web_form_submits,
        NULL AS key_site_actions,
        s."Marketing Leads" AS mls,
        s.MQL AS mqls,
        IFF(s.TQL IS NULL, NULL, s.TAL) AS tals,                                    -- files from SEM_11.9.26 have no TAL/TQL (pipeline shifted into TAL)
        s.TQL AS tqls,                                                              -- TAL/TQL names kept: from mid-Nov 2026 F5 fills them with DAL/DRM (new Marketo L2Q scoring, equivalent per F5)
        TRY_TO_NUMBER(REGEXP_REPLACE(UPPER(REPLACE(REPLACE(TRIM(s."Multi Touch Pipeline"), '$', ''), ',', '')), '[KMB]$', ''), 38, 2)
          * CASE RIGHT(UPPER(TRIM(s."Multi Touch Pipeline")), 1)
                WHEN 'K' THEN 1e3 WHEN 'M' THEN 1e6 WHEN 'B' THEN 1e9 ELSE 1 END AS pipeline,   -- '$736K', '8,149'
        NULL AS funnel_mls,
        NULL AS funnel_mqls,
        NULL AS funnel_sals,
        NULL AS funnel_sqls,
        NULL AS funnel_tals,
        NULL AS funnel_tqls
    FROM sem_src s

    UNION ALL

    -- 7. Funnel file (F5_sFTP_FunnelMetrics, Marketo) - ML / MQL / SAL / SQL / TAL / TQL by theater x GTM x medium
    SELECT
        f.STAGE_DATE AS metric_date,
        'Funnel File (Marketo)' AS source,
        CASE LOWER(f.DRIVER_MEDIUM) WHEN 'paid-search'    THEN 'Paid'             -- real medium values in the file
                                    WHEN 'organic-search' THEN 'Organic'
                                    ELSE 'Other' END AS channel,
        'Medium: ' || COALESCE(f.DRIVER_MEDIUM, 'n/a') AS channel_detail,
        f.PERSON_THEATER AS theater_raw,
        f.GTM_PRIORITY AS gtm_raw,
        NULL AS account_name,
        NULL AS campaign_name,
        NULL AS device,
        NULL AS landing_page_raw,
        NULL AS query,
        NULL AS paid_impressions,
        NULL AS paid_clicks,
        NULL AS paid_cost,
        NULL AS paid_is_impressions,
        NULL AS paid_available_impressions,
        NULL AS paid_cs_clicks,
        NULL AS paid_eligible_clicks,
        NULL AS auction_competitor_is,
        NULL AS auction_outranking_share,
        NULL AS auction_win_rate,
        NULL AS auction_abs_top_rate,
        NULL AS auction_total_competitors,
        NULL AS gads_mqls,
        NULL AS gads_web_form_submits,
        NULL AS organic_impressions,
        NULL AS organic_clicks,
        NULL AS organic_position_x_impr,
        NULL AS organic_position,
        NULL AS organic_page_impressions,
        NULL AS organic_page_clicks,
        NULL AS organic_page_position_x_impr,
        NULL AS search_volume,
        NULL AS keyword_difficulty,
        NULL AS competitive_density,
        NULL AS semrush_position,
        NULL AS semrush_traffic,
        NULL AS semrush_search_volume_kw,
        NULL AS sessions,
        NULL AS engaged_sessions,
        NULL AS new_visitors,
        NULL AS returning_visitors,
        NULL AS page_views,
        NULL AS web_form_submits,
        NULL AS key_site_actions,
        NULL AS mls,
        NULL AS mqls,
        NULL AS tals,
        NULL AS tqls,
        NULL AS pipeline,
        IFF(f.STAGE_NAME = 'ML',  f.VALUE, 0) AS funnel_mls,                       -- pivot: one column per stage
        IFF(f.STAGE_NAME = 'MQL', f.VALUE, 0) AS funnel_mqls,
        IFF(f.STAGE_NAME = 'SAL', f.VALUE, 0) AS funnel_sals,
        IFF(f.STAGE_NAME = 'SQL', f.VALUE, 0) AS funnel_sqls,
        IFF(f.STAGE_NAME = 'TAL', f.VALUE, 0) AS funnel_tals,
        IFF(f.STAGE_NAME = 'TQL', f.VALUE, 0) AS funnel_tqls
    FROM DWH.DBO."F5_sFTP_FunnelMetrics" f
    WHERE f.STAGE_DATE >= DATE_TRUNC('month', DATEADD('month', -37, CURRENT_DATE()))
)

-- NORMALISE landing page -> page type / locale (same URL format across GSC, Ads, Amplitude, Semrush)
,lp AS (
    SELECT u.*,
           NULLIF(
             REGEXP_REPLACE(REGEXP_REPLACE(REGEXP_REPLACE(REGEXP_REPLACE(
               LOWER(TRIM(SPLIT_PART(TRANSLATE(u.landing_page_raw, '[]"', ''), ',', 1))),
               '^https?://', ''),            -- drop protocol (Amplitude has none, GSC has https)
               '[?#].*$', ''),               -- drop query string / fragment
               '/+$', ''),                   -- drop trailing slash
               '^f5\\.com', 'www.f5.com'),   -- bare domain -> www
           '') AS landing_page
    FROM unioned u
)
,lp2 AS (
    SELECT l.*,
           REGEXP_REPLACE(l.landing_page, '^[^/]*', '')                               AS lp_path,
           REGEXP_SUBSTR(lp_path, '^/([a-z]{2}_[a-z]{2})(/|$)', 1, 1, 'e', 1)       AS page_locale,
           REGEXP_REPLACE(lp_path, '^/[a-z]{2}_[a-z]{2}(/|$)', '/')                 AS lp_path_nolocale,
           REGEXP_SUBSTR(lp_path_nolocale, '^/([^/]+)', 1, 1, 'e', 1)                AS seg1,
           REGEXP_SUBSTR(lp_path_nolocale, '^/[^/]+/([^/]+)', 1, 1, 'e', 1)          AS seg2
    FROM lp l
)

-- ENRICH: theater, GTM, brand segment, priority, paid status, page type
,enriched AS (
    SELECT
        x.metric_date,
        x.source,
        x.channel,
        x.channel_detail,
        CASE
            WHEN x.theater_raw IS NOT NULL THEN COALESCE(tm.theater, 'Unknown')
            WHEN x.source IN ('Google Search Console', 'Semrush') THEN COALESCE(lt.theater, 'Unassigned')
            ELSE 'Unknown'
        END                                                              AS theater,
        COALESCE(gm.gtm_pillar, 'Unassigned')                            AS gtm_pillar,
        COALESCE(NULLIF(x.gtm_raw, 'Unknown'), kg.gtm, kp.gtm)           AS gtm_detail,
        CASE WHEN x.query IS NULL THEN NULL
             WHEN x.query = 'google hidden queries' THEN 'Hidden'
             WHEN REGEXP_LIKE(x.query, '(.*[^a-z0-9])?(f5|nginx)([^a-z0-9].*)?')       -- FIX: word f5 / nginx anywhere ('f5 networks', 'nginx plus')
               OR x.query ILIKE ANY ('%big ip%', '%big-ip%', '%bigip%', '%big iq%', '%big-iq%', '%bigiq%',
                                     '%sslo%', '%ssl orchestrator%', '%distributed cloud services%', '%ihealth%')
             THEN 'Brand' ELSE 'Non-Brand' END                           AS segment,
        IFF(x.query IS NULL, NULL, hp.k IS NOT NULL)                     AS is_high_priority,
        CASE WHEN x.query IS NULL THEN NULL
             WHEN ak.k IS NOT NULL THEN 'Active' ELSE 'Paused' END       AS paid_status,
        x.account_name,
        x.campaign_name,
        x.device,
        CASE WHEN x.landing_page IS NULL THEN NULL
             WHEN x.seg1 IS NULL THEN 'homepage'
             WHEN x.seg1 IN ('company', 'go', 'resources') AND x.seg2 IS NOT NULL THEN x.seg1 || '/' || x.seg2
             ELSE x.seg1 END                                             AS page_type,   -- TODO: F5 to confirm page-type list
        x.page_locale,
        x.landing_page,
        x.query,
        x.paid_impressions, x.paid_clicks, x.paid_cost, x.paid_is_impressions, x.paid_available_impressions, x.paid_cs_clicks, x.paid_eligible_clicks, x.auction_competitor_is, x.auction_outranking_share, x.auction_win_rate, x.auction_abs_top_rate, x.auction_total_competitors, x.gads_mqls, x.gads_web_form_submits, x.organic_impressions, x.organic_clicks, x.organic_position_x_impr, x.organic_position, x.organic_page_impressions, x.organic_page_clicks, x.organic_page_position_x_impr, x.search_volume, x.keyword_difficulty, x.competitive_density, x.semrush_position, x.semrush_traffic, x.semrush_search_volume_kw, x.sessions, x.engaged_sessions, x.new_visitors, x.returning_visitors, x.page_views, x.web_form_submits, x.key_site_actions, x.mls, x.mqls, x.tals, x.tqls, x.pipeline, x.funnel_mls, x.funnel_mqls, x.funnel_sals, x.funnel_sqls, x.funnel_tals, x.funnel_tqls
    FROM lp2 x
    LEFT JOIN theater_map      tm ON tm.raw = UPPER(TRIM(x.theater_raw))
    LEFT JOIN locale_theater   lt ON lt.locale = x.page_locale
    LEFT JOIN kw_gtm           kg ON kg.k = UPPER(x.query)
    LEFT JOIN kw_paid_gtm      kp ON kp.k = UPPER(x.query)
    LEFT JOIN gtm_map          gm ON gm.raw = UPPER(TRIM(COALESCE(NULLIF(x.gtm_raw, 'Unknown'), kg.gtm, kp.gtm)))
    LEFT JOIN kw_high_priority hp ON hp.k = x.query
    LEFT JOIN kw_active        ak ON ak.k = x.query
)

-- AGGREGATE to the dashboard grain: date x source x channel x theater x GTM x segment x page type x page x query x device (+ account/campaign)
,agg AS (
    SELECT
        metric_date, source, channel, channel_detail, theater, gtm_pillar, gtm_detail, segment,
        is_high_priority, paid_status, account_name, campaign_name, device,
        page_type, page_locale, landing_page, query,
        SUM(paid_impressions) AS paid_impressions,
        SUM(paid_clicks) AS paid_clicks,
        SUM(paid_cost) AS paid_cost,
        SUM(paid_is_impressions) AS paid_is_impressions,
        SUM(paid_available_impressions) AS paid_available_impressions,
        SUM(paid_cs_clicks) AS paid_cs_clicks,
        SUM(paid_eligible_clicks) AS paid_eligible_clicks,
        SUM(gads_mqls) AS gads_mqls,
        SUM(gads_web_form_submits) AS gads_web_form_submits,
        SUM(organic_impressions) AS organic_impressions,
        SUM(organic_clicks) AS organic_clicks,
        SUM(organic_position_x_impr) AS organic_position_x_impr,
        SUM(organic_page_impressions) AS organic_page_impressions,
        SUM(organic_page_clicks) AS organic_page_clicks,
        SUM(organic_page_position_x_impr) AS organic_page_position_x_impr,
        SUM(semrush_traffic) AS semrush_traffic,
        SUM(semrush_search_volume_kw) AS semrush_search_volume_kw,
        SUM(sessions) AS sessions,
        SUM(engaged_sessions) AS engaged_sessions,
        SUM(new_visitors) AS new_visitors,
        SUM(returning_visitors) AS returning_visitors,
        SUM(page_views) AS page_views,
        SUM(web_form_submits) AS web_form_submits,
        SUM(key_site_actions) AS key_site_actions,
        SUM(mls) AS mls,
        SUM(mqls) AS mqls,
        SUM(tals) AS tals,
        SUM(tqls) AS tqls,
        SUM(pipeline) AS pipeline,
        SUM(funnel_mls) AS funnel_mls,
        SUM(funnel_mqls) AS funnel_mqls,
        SUM(funnel_sals) AS funnel_sals,
        SUM(funnel_sqls) AS funnel_sqls,
        SUM(funnel_tals) AS funnel_tals,
        SUM(funnel_tqls) AS funnel_tqls,
        AVG(auction_competitor_is) AS auction_competitor_is,
        AVG(auction_outranking_share) AS auction_outranking_share,
        AVG(auction_win_rate) AS auction_win_rate,
        AVG(auction_abs_top_rate) AS auction_abs_top_rate,
        AVG(auction_total_competitors) AS auction_total_competitors,
        MIN(organic_position) AS organic_position_min,
        MAX(organic_position) AS organic_position_max,
        AVG(search_volume) AS search_volume,
        AVG(keyword_difficulty) AS keyword_difficulty,
        AVG(competitive_density) AS competitive_density,
        AVG(semrush_position) AS semrush_position,
        SUM(ZEROIFNULL(paid_clicks) + ZEROIFNULL(organic_clicks)) AS holistic_clicks,
        SUM(ZEROIFNULL(paid_impressions) + ZEROIFNULL(organic_impressions)) AS holistic_impressions
    FROM enriched
    WHERE metric_date IS NOT NULL
    GROUP BY ALL
)

-- CURRENT + PRIOR-YEAR ROWS, Filter report_date for the period (QTD / custom); measures split by is_prior_year give CY and PY.
SELECT a.metric_date AS report_date, FALSE AS is_prior_year, a.*
FROM agg a
WHERE a.metric_date >= DATE_TRUNC('month', DATEADD('month', -24, CURRENT_DATE()))

UNION ALL

SELECT DATEADD('year', 1, a.metric_date) AS report_date, TRUE AS is_prior_year, a.*
FROM agg a
WHERE DATEADD('year', 1, a.metric_date) >= DATE_TRUNC('month', DATEADD('month', -24, CURRENT_DATE()))
  AND DATEADD('year', 1, a.metric_date) <= CURRENT_DATE();
