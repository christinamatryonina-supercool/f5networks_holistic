-- =====================================================================================
-- DTB-125 · paid landing page: checks to run BEFORE and AFTER the table change
-- The change itself is in sql/F5Networks_Holistic_Search_dtable.sql
-- =====================================================================================

-- STEP 0 (before): note the paid totals for the last 90 days, to compare after.
SELECT ROUND(SUM(PAID_CLICKS)) AS paid_clicks, ROUND(SUM(PAID_IMPRESSIONS)) AS paid_impr, ROUND(SUM(PAID_COST), 2) AS paid_cost
FROM DWH.DBO."F5Networks_Holistic_Search_dtable"
WHERE SOURCE = 'Google Ads' AND NOT IS_PRIOR_YEAR AND REPORT_DATE >= DATEADD(day, -90, CURRENT_DATE());

-- STEP 0b (before): who can read the table today (should still be there after: COPY GRANTS).
SHOW GRANTS ON DYNAMIC TABLE DWH.DBO."F5Networks_Holistic_Search_dtable";


-- ---------- run sql/F5Networks_Holistic_Search_dtable.sql, wait for it to finish ----------


-- CHECK 1 (after): same totals as STEP 0 (tiny rounding differences are fine).
SELECT ROUND(SUM(PAID_CLICKS)) AS paid_clicks, ROUND(SUM(PAID_IMPRESSIONS)) AS paid_impr, ROUND(SUM(PAID_COST), 2) AS paid_cost
FROM DWH.DBO."F5Networks_Holistic_Search_dtable"
WHERE SOURCE = 'Google Ads' AND NOT IS_PRIOR_YEAR AND REPORT_DATE >= DATEADD(day, -90, CURRENT_DATE());

-- CHECK 2 (after): share of paid clicks that now have a landing page (expect close to 100%).
SELECT ROUND(100 * SUM(IFF(LANDING_PAGE IS NOT NULL, PAID_CLICKS, 0)) / NULLIF(SUM(PAID_CLICKS), 0), 1) AS pct_paid_clicks_with_page
FROM DWH.DBO."F5Networks_Holistic_Search_dtable"
WHERE SOURCE = 'Google Ads' AND NOT IS_PRIOR_YEAR AND REPORT_DATE >= DATEADD(day, -90, CURRENT_DATE());

-- CHECK 3 (after): top paid pages look like the GSC / Amplitude pages (www.f5.com/..., real page types).
SELECT PAGE_TYPE, LANDING_PAGE, ROUND(SUM(PAID_CLICKS)) AS paid_clicks
FROM DWH.DBO."F5Networks_Holistic_Search_dtable"
WHERE SOURCE = 'Google Ads' AND NOT IS_PRIOR_YEAR AND REPORT_DATE >= DATEADD(day, -90, CURRENT_DATE())
GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 20;
