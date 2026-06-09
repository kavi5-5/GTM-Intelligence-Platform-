const express = require('express');
const router = express.Router();
const { listSellerNotifications } = require('../services/sellerNotifications');
const { runIntelligenceAndNotify } = require('../services/meetPipelineGcp');

function mapSellerRow(row) {
  return {
    id: row.notification_id,
    type: row.type || 'warning',
    category: row.category,
    title: row.title,
    message: row.message,
    opportunity_id: row.opportunity_id || row.meeting_id || '',
    meeting_id: row.meeting_id,
    seller_email: row.seller_email,
    deal_value: 0,
    priority: row.priority || 'medium',
    sentiment_score: row.sentiment_score,
    sentiment_delta: row.sentiment_delta,
    gap_days: row.gap_days,
    delivery_status: row.delivery_status,
    created_at: row.created_at,
    source: 'meet_intelligence',
  };
}

/**
 * GET /api/notifications
 * Live seller alerts from Meet pipeline only (no seeded CRM rules).
 */
router.get('/', async (req, res) => {
  const traceId = req.traceId;
  try {
    const { seller_email } = req.query;
    const sellerRows = await listSellerNotifications({
      seller_email: seller_email || undefined,
      limit: 50,
    });
    const notifications = sellerRows.map(mapSellerRow);

    const priorityOrder = { high: 0, medium: 1, low: 2 };
    notifications.sort(
      (a, b) => (priorityOrder[a.priority] ?? 2) - (priorityOrder[b.priority] ?? 2)
    );

    res.json({
      count: notifications.length,
      meet_alerts: notifications.length,
      crm_rules: 0,
      notifications,
      data_source: 'live_pipeline',
      trace_id: traceId,
    });
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

/**
 * POST /api/notifications/process-seller-alerts
 */
router.post('/process-seller-alerts', async (req, res) => {
  const traceId = req.traceId;
  const email = req.body?.email || req.query?.email;
  if (!email) {
    return res.status(400).json({
      error: 'email is required (seller calendar account)',
      trace_id: traceId,
    });
  }

  try {
    const result = await runIntelligenceAndNotify(
      email,
      {
        days_back: req.body?.days_back ?? 7,
        send_notifications: req.body?.send !== false,
        limit: req.body?.limit ?? 20,
      },
      traceId
    );
    res.json({ status: 'ok', ...result, trace_id: traceId });
  } catch (err) {
    res.status(500).json({ error: err.message, trace_id: traceId });
  }
});

module.exports = router;
