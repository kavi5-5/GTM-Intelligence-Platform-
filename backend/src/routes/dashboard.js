const express = require('express');
const router = express.Router();
const { runQuery } = require('../services/bigquery');

/**
 * GET /api/dashboard/summary
 * Return all KPIs for the executive dashboard in one call
 */
router.get('/summary', async (req, res) => {
  try {
    const [pipelineStats] = await runQuery(`
      SELECT
        COUNT(*) as total_opportunities,
        SUM(deal_value) as total_pipeline_value,
        AVG(risk_score) as avg_risk_score,
        COUNTIF(risk_score >= 0.7) as high_risk_count,
        COUNTIF(stage = 'Closed Won') as closed_won_count,
        SUM(IF(stage = 'Closed Won', deal_value, 0)) as closed_won_value
      FROM gtm_intelligence.opportunities
    `);

    const stageBreakdown = await runQuery(`
      SELECT stage, COUNT(*) as count, SUM(deal_value) as value
      FROM gtm_intelligence.opportunities
      GROUP BY stage
      ORDER BY value DESC
    `);

    const signalBreakdown = await runQuery(`
      SELECT signal_type, severity, COUNT(*) as count
      FROM gtm_intelligence.signals
      GROUP BY signal_type, severity
      ORDER BY count DESC
    `);

    const sentimentTrend = await runQuery(`
      SELECT
        DATE_TRUNC(created_at, WEEK) as week,
        AVG(sentiment_score) as avg_sentiment,
        COUNT(*) as transcript_count
      FROM gtm_intelligence.transcripts
      GROUP BY week
      ORDER BY week DESC
      LIMIT 12
    `);

    const topRiskOpportunities = await runQuery(`
      SELECT opportunity_id, account_name, deal_value, risk_score, stage
      FROM gtm_intelligence.opportunities
      WHERE stage NOT IN ('Closed Won', 'Closed Lost')
      ORDER BY risk_score DESC
      LIMIT 5
    `);

    res.json({
      kpis: pipelineStats,
      stage_breakdown: stageBreakdown,
      signal_breakdown: signalBreakdown,
      sentiment_trend: sentimentTrend,
      top_risk_opportunities: topRiskOpportunities,
      generated_at: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/dashboard/forecast
 * Forecast accuracy metrics
 */
router.get('/forecast', async (req, res) => {
  try {
    const data = await runQuery(`
      SELECT
        forecast_category,
        COUNT(*) as count,
        SUM(deal_value) as total_value,
        AVG(risk_score) as avg_risk
      FROM gtm_intelligence.opportunities
      GROUP BY forecast_category
      ORDER BY total_value DESC
    `);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
