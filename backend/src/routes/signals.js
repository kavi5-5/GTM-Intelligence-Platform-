const express = require('express');
const router = express.Router();
const { extractSignals } = require('../services/gemini');
const { runQuery, insertRows } = require('../services/bigquery');
const { v4: uuidv4 } = require('uuid');

/**
 * POST /api/signals/extract
 * Extract AI signals from a transcript
 */
router.post('/extract', async (req, res) => {
  try {
    const { transcript, opportunity_id } = req.body;
    if (!transcript) {
      return res.status(400).json({ error: 'transcript is required' });
    }

    const signals = await extractSignals(transcript);

    // Persist to BigQuery
    if (opportunity_id) {
      const rows = signals.risk_flags.map((flag) => ({
        signal_id: uuidv4(),
        opportunity_id,
        signal_type: 'risk',
        description: flag,
        severity: signals.urgency,
        extracted_at: new Date().toISOString(),
      }));

      if (rows.length > 0) {
        await insertRows('signals', rows);
      }

      // Save transcript
      await insertRows('transcripts', [
        {
          transcript_id: uuidv4(),
          opportunity_id,
          speaker: 'seller',
          content: transcript,
          sentiment_score: signals.sentiment_score,
          risk_flags: signals.risk_flags,
          created_at: new Date().toISOString(),
        },
      ]);
    }

    res.json(signals);
  } catch (err) {
    console.error('Signal extraction error:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/signals
 * Get all signals, optionally filtered by opportunity_id
 */
router.get('/', async (req, res) => {
  try {
    const { opportunity_id, severity, limit = 50 } = req.query;
    let sql = `SELECT * FROM gtm_intelligence.signals`;
    const conditions = [];
    if (opportunity_id) conditions.push(`opportunity_id = '${opportunity_id}'`);
    if (severity) conditions.push(`severity = '${severity}'`);
    if (conditions.length > 0) sql += ` WHERE ${conditions.join(' AND ')}`;
    sql += ` ORDER BY extracted_at DESC LIMIT ${parseInt(limit)}`;

    const rows = await runQuery(sql);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
