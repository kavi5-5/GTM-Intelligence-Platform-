const express = require('express');
const router = express.Router();
const { extractSignals } = require('../services/gemini');
const { insertRows } = require('../services/bigquery');
const { isDlpEnabled, isDlpRequired, deidentifyTranscript } = require('../services/dlp');
const { transcriptValidationMiddleware } = require('../middleware/validate');
const { getLiveSignals } = require('../services/realtimeMetrics');
const { v4: uuidv4 } = require('uuid');

/**
 * POST /api/signals/extract
 */
router.post('/extract', transcriptValidationMiddleware, async (req, res) => {
  const traceId = req.traceId;

  try {
    const { transcript, opportunity_id, meeting_id } = req.body;

    console.info(`[TRACE ${traceId}] L2: Starting extraction`);

    let transcriptForGemini = transcript;
    if (isDlpEnabled()) {
      const dlpResult = await deidentifyTranscript(transcript, { trace_id: traceId });
      if (!dlpResult.ok && isDlpRequired()) {
        return res.status(503).json({
          error: `DLP de-identification failed: ${dlpResult.error}`,
          trace_id: traceId,
          dlp_failed: true,
        });
      }
      if (dlpResult.ok && !dlpResult.skipped) {
        transcriptForGemini = dlpResult.deidentifiedText;
      }
    }

    const signals = await extractSignals(transcriptForGemini);

    const linkId = meeting_id || opportunity_id;
    if (linkId && signals.risk_flags?.length) {
      const rows = signals.risk_flags.map((flag) => ({
        signal_id: uuidv4(),
        opportunity_id: linkId,
        meeting_id: meeting_id || linkId,
        signal_type: 'risk',
        description: flag,
        severity: signals.urgency,
        extracted_at: new Date().toISOString(),
        trace_id: traceId,
      }));
      await insertRows('signals', rows);
    }

    res.json({ ...signals, trace_id: traceId });
  } catch (err) {
    console.error(`[TRACE ${traceId}] Pipeline error:`, err.message);

    if (err.message?.includes('circuit is OPEN')) {
      return res.status(503).json({
        error: 'AI service is temporarily unavailable. Please try again in a minute.',
        trace_id: traceId,
        circuit_open: true,
      });
    }

    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * GET /api/signals
 * Live risk flags from meeting_intelligence (not seeded CRM signals).
 */
router.get('/', async (req, res) => {
  const traceId = req.traceId;
  try {
    const { opportunity_id, severity, limit = 50 } = req.query;
    const rows = await getLiveSignals(limit, { opportunity_id, severity });
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

module.exports = router;
