const express = require('express');
const router = express.Router();
const { getDashboardSummary } = require('../services/realtimeMetrics');
const { runQuery, DATASET } = require('../services/bigquery');

/**
 * GET /api/dashboard/summary
 * Live pipeline KPIs (Meet ingests + intelligence + notifications).
 */
router.get('/summary', async (req, res) => {
  try {
    const data = await getDashboardSummary();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/dashboard/forecast
 * Meeting activity by week (live data).
 */
router.get('/forecast', async (req, res) => {
  try {
    const data = await runQuery(`
      SELECT
        DATE_TRUNC(received_at, WEEK) AS week,
        COUNT(*) AS meetings,
        SUM(LENGTH(transcript)) AS total_chars
      FROM \`${DATASET}.meeting_ingest_events\`
      WHERE transcript IS NOT NULL
        AND LENGTH(TRIM(transcript)) > 0
        AND (source IS NULL OR source != 'diagnostic-script')
      GROUP BY week
      ORDER BY week DESC
      LIMIT 12
    `);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
