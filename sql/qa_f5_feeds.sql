-- =====================================================================================
-- F5 data-feed QA (Dec 2026) - raw-table checks that Looker can't reach.  Read-only.
-- Paste each result back so we can act on it.
-- =====================================================================================

-- 1) SEM file since Nov 9: is Pipeline really missing, or did it land in the TAL column?
--    (the table definition notes "files from SEM_11.9.26 have no TAL/TQL (pipeline shifted into TAL)")
SELECT TRY_TO_DATE("Day of Engagement Date", 'MMMM DD, YYYY') AS day,
       COUNT(*)                         AS rows_,
       COUNT_IF(TQL IS NOT NULL)        AS rows_with_tql,
       COUNT_IF(TAL IS NOT NULL)        AS rows_with_tal,
       COUNT_IF("Multi Touch Pipeline" IS NOT NULL) AS rows_with_pipeline,
       ANY_VALUE(TAL)                   AS sample_tal,
       ANY_VALUE("Multi Touch Pipeline") AS sample_pipeline
FROM DWH.DBO."F5_sFTP_SEM"
WHERE TRY_TO_DATE("Day of Engagement Date", 'MMMM DD, YYYY') >= '2026-10-26'
GROUP BY 1 ORDER BY 1;

-- 2) SEM file: which UTM mediums exist by month (Organic MQLs fall to ~0 after July).
--    If no organic medium shows up after July, the records are missing from the export itself.
SELECT DATE_TRUNC('month', TRY_TO_DATE("Day of Engagement Date", 'MMMM DD, YYYY')) AS month,
       COALESCE(UTM_MEDIUM_C, '(null)') AS utm_medium, COUNT(*) AS rows_, SUM(MQL) AS mqls
FROM DWH.DBO."F5_sFTP_SEM"
WHERE TRY_TO_DATE("Day of Engagement Date", 'MMMM DD, YYYY') >= '2026-04-01'
GROUP BY 1, 2 ORDER BY 1, 4 DESC;

-- 3) Amplitude: how files land. When F5 re-sends Apr-Sep with display moved to Paid Display,
--    the corrected rows must REPLACE the old ones, or April-September counts twice.
--    a) columns that identify the file / load (look for a file name or load timestamp)
SELECT COLUMN_NAME, DATA_TYPE FROM DWH.INFORMATION_SCHEMA.COLUMNS
WHERE TABLE_SCHEMA = 'DBO' AND TABLE_NAME = 'F5_sFTP_AmpDataPull' ORDER BY ORDINAL_POSITION;
--    b) duplicates today: same day x channel x landing page x theater x GTM more than once
SELECT "DATE", "CHANNEL", "LANDING_PAGE", "THEATER", "GTM_PILLAR", COUNT(*) AS copies
FROM DWH.DBO."F5_sFTP_AmpDataPull"
GROUP BY 1, 2, 3, 4, 5 HAVING COUNT(*) > 1
ORDER BY copies DESC LIMIT 20;                                     -- expect 0 rows

-- 4) Amplitude: Paid Search vs Paid Display sessions by month (to compare with Matt's numbers:
--    display counted as Paid Search ~35K Apr, 87K May, 123K Jun, 63K Aug, 97K Sep).
SELECT DATE_TRUNC('month', "DATE") AS month, "CHANNEL", SUM("SESSIONS") AS sessions
FROM DWH.DBO."F5_sFTP_AmpDataPull"
WHERE "DATE" >= '2026-03-01' AND "CHANNEL" ILIKE 'Paid%'
GROUP BY 1, 2 ORDER BY 1, 2;

-- 5) New Amplitude columns (Dec 21 file amp_4.1.26-9.6.26.csv adds TRIAL_REQUESTS, DEMO_REQUESTS,
--    CONTACT_REQUESTS, VIDEO_STARTS, VIDEO_COMPLETES, HVA_TOTAL). Did the load keep them?
SELECT COLUMN_NAME FROM DWH.INFORMATION_SCHEMA.COLUMNS
WHERE TABLE_SCHEMA = 'DBO' AND TABLE_NAME = 'F5_sFTP_AmpDataPull'
  AND COLUMN_NAME IN ('TRIAL_REQUESTS','DEMO_REQUESTS','CONTACT_REQUESTS','VIDEO_STARTS','VIDEO_COMPLETES','HVA_TOTAL');  -- expect 6 rows

-- 6) After the Apr-Sep history file loads: Paid Search sessions per month should DROP to the file's numbers,
--    not add up.  Expected (from the file): Apr 49,009 · May 34,542 · Jun 37,651 · Jul 28,838 · Aug 34,379.
--    Before the reload the table had: Apr 61,214 · May 65,875 · Jun 115,983 · Jul 36,474 · Aug 93,922.
--    Anything ABOVE the old numbers means the file was appended -> double counting.
SELECT DATE_TRUNC('month', "DATE") AS month, SUM(IFF("CHANNEL" = 'Paid Search', "SESSIONS", 0)) AS paid_search_sessions,
       SUM(IFF("CHANNEL" = 'Paid Display', "SESSIONS", 0)) AS paid_display_sessions, COUNT(*) AS rows_
FROM DWH.DBO."F5_sFTP_AmpDataPull"
WHERE "DATE" BETWEEN '2026-04-01' AND '2026-09-06'
GROUP BY 1 ORDER BY 1;
