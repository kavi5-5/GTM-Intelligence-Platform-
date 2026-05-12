const express = require('express');
const router = express.Router();
const { runQuery } = require('../services/bigquery');

/**
 * GET /api/opportunities
 * List opportunities with optional filters
 */
router.get('/', async (req, res) => {
  try {
    const { stage, min_risk, limit = 100 } = req.query;
    let sql = `SELECT * FROM gtm_intelligence.opportunities`;
    const conditions = [];
    if (stage) conditions.push(`stage = '${stage}'`);
    if (min_risk) conditions.push(`risk_score >= ${parseFloat(min_risk)}`);
    if (conditions.length > 0) sql += ` WHERE ${conditions.join(' AND ')}`;
    sql += ` ORDER BY risk_score DESC LIMIT ${parseInt(limit)}`;

    const rows = await runQuery(sql);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/opportunities/:id
 * Get single opportunity with its signals and transcripts
 */
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const [opportunity] = await runQuery(
      `SELECT * FROM gtm_intelligence.opportunities WHERE opportunity_id = '${id}' LIMIT 1`
    );
    if (!opportunity) return res.status(404).json({ error: 'Opportunity not found' });

    const signals = await runQuery(
      `SELECT * FROM gtm_intelligence.signals WHERE opportunity_id = '${id}' ORDER BY extracted_at DESC`
    );

    const transcripts = await runQuery(
      `SELECT * FROM gtm_intelligence.transcripts WHERE opportunity_id = '${id}' ORDER BY created_at DESC`
    );

    res.json({ opportunity, signals, transcripts });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/opportunities/risk/high
 * Get high-risk opportunities (risk_score >= 0.7)
 */
router.get('/risk/high', async (req, res) => {
  try {
    const rows = await runQuery(`
      SELECT o.*, COUNT(s.signal_id) as signal_count
      FROM gtm_intelligence.opportunities o
      LEFT JOIN gtm_intelligence.signals s ON o.opportunity_id = s.opportunity_id
      WHERE o.risk_score >= 0.7
      GROUP BY o.opportunity_id, o.account_name, o.deal_value, o.stage, 
               o.close_date, o.last_activity_date, o.forecast_category, o.risk_score
      ORDER BY o.risk_score DESC
      LIMIT 20
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
