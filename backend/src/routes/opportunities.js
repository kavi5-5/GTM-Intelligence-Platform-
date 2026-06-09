const express = require('express');
const router = express.Router();
const { runQuery, DATASET } = require('../services/bigquery');
const { getMeetingPipeline, getHighRiskMeetings } = require('../services/realtimeMetrics');

/**
 * GET /api/opportunities
 * Live meeting pipeline (from ingests + intelligence), not seeded CRM rows.
 */
router.get('/', async (req, res) => {
  try {
    const { limit = 100 } = req.query;
    const rows = await getMeetingPipeline(limit);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/opportunities/risk/high
 * High-risk meetings from live intelligence.
 */
router.get('/risk/high', async (req, res) => {
  try {
    const rows = await getHighRiskMeetings(req.query.limit || 20);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/opportunities/:id
 * Single meeting with intelligence + transcript.
 */
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const [ingest] = await runQuery(
      `SELECT * FROM \`${DATASET}.meeting_ingest_events\`
       WHERE meeting_id = @meeting_id
       ORDER BY received_at DESC LIMIT 1`,
      { meeting_id: id }
    );
    if (!ingest) {
      return res.status(404).json({ error: 'Meeting not found' });
    }

    const [intel] = await runQuery(
      `SELECT * FROM \`${DATASET}.meeting_intelligence\`
       WHERE meeting_id = @meeting_id OR ingest_id = @ingest_id
       ORDER BY processed_at DESC LIMIT 1`,
      { meeting_id: id, ingest_id: ingest.ingest_id }
    );

    const signals = intel?.risk_flags
      ? intel.risk_flags.map((flag, i) => ({
          signal_id: `${intel.intelligence_id}-${i}`,
          opportunity_id: id,
          signal_type: 'risk',
          description: flag,
          severity: intel.urgency || 'medium',
          extracted_at: intel.processed_at,
        }))
      : [];

    res.json({
      opportunity: {
        opportunity_id: id,
        account_name: ingest.title || id,
        deal_value: 0,
        stage: intel ? 'Processed' : 'Ingested',
        close_date: ingest.received_at,
        last_activity_date: intel?.processed_at || ingest.received_at,
        forecast_category: intel?.intent || ingest.source,
        risk_score: intel?.sentiment_score != null ? Math.max(0, -intel.sentiment_score) : 0,
      },
      signals,
      transcripts: [
        {
          transcript_id: ingest.ingest_id,
          opportunity_id: id,
          meeting_id: id,
          content: ingest.transcript,
          sentiment_score: intel?.sentiment_score,
          created_at: ingest.received_at,
        },
      ],
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
