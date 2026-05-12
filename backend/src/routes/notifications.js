const express = require('express');
const router = express.Router();
const { runQuery } = require('../services/bigquery');

/**
 * GET /api/notifications
 * Return proactive AI-generated alerts based on business rules
 */
router.get('/', async (req, res) => {
  try {
    const notifications = [];

    // Rule 1: Opportunities inactive for 20+ days
    const inactiveDeals = await runQuery(`
      SELECT opportunity_id, account_name, deal_value, stage,
             DATE_DIFF(CURRENT_DATE(), last_activity_date, DAY) as days_inactive
      FROM gtm_intelligence.opportunities
      WHERE DATE_DIFF(CURRENT_DATE(), last_activity_date, DAY) >= 20
        AND stage NOT IN ('Closed Won', 'Closed Lost')
      ORDER BY days_inactive DESC
      LIMIT 10
    `);

    inactiveDeals.forEach((deal) => {
      notifications.push({
        id: `inactive-${deal.opportunity_id}`,
        type: 'warning',
        category: 'inactivity',
        title: 'Opportunity Inactive',
        message: `${deal.account_name} has had no activity for ${deal.days_inactive} days. Follow-up recommended.`,
        opportunity_id: deal.opportunity_id,
        deal_value: deal.deal_value,
        priority: deal.days_inactive >= 30 ? 'high' : 'medium',
        created_at: new Date().toISOString(),
      });
    });

    // Rule 2: High risk opportunities
    const highRisk = await runQuery(`
      SELECT opportunity_id, account_name, deal_value, risk_score, stage
      FROM gtm_intelligence.opportunities
      WHERE risk_score >= 0.75
        AND stage NOT IN ('Closed Won', 'Closed Lost')
      ORDER BY risk_score DESC
      LIMIT 10
    `);

    highRisk.forEach((deal) => {
      notifications.push({
        id: `risk-${deal.opportunity_id}`,
        type: 'error',
        category: 'risk',
        title: 'High Risk Opportunity Detected',
        message: `${deal.account_name} has a risk score of ${(deal.risk_score * 100).toFixed(0)}%. Immediate action required.`,
        opportunity_id: deal.opportunity_id,
        deal_value: deal.deal_value,
        priority: 'high',
        created_at: new Date().toISOString(),
      });
    });

    // Rule 3: Deals missing close date approaching
    const closingDeals = await runQuery(`
      SELECT opportunity_id, account_name, deal_value, close_date, stage,
             DATE_DIFF(close_date, CURRENT_DATE(), DAY) as days_to_close
      FROM gtm_intelligence.opportunities
      WHERE DATE_DIFF(close_date, CURRENT_DATE(), DAY) BETWEEN 0 AND 14
        AND stage NOT IN ('Closed Won', 'Closed Lost')
      ORDER BY days_to_close ASC
      LIMIT 10
    `);

    closingDeals.forEach((deal) => {
      notifications.push({
        id: `closing-${deal.opportunity_id}`,
        type: 'info',
        category: 'closing',
        title: 'Deal Closing Soon',
        message: `${deal.account_name} is expected to close in ${deal.days_to_close} days. Ensure CRM is updated.`,
        opportunity_id: deal.opportunity_id,
        deal_value: deal.deal_value,
        priority: deal.days_to_close <= 3 ? 'high' : 'medium',
        created_at: new Date().toISOString(),
      });
    });

    // Sort by priority
    const priorityOrder = { high: 0, medium: 1, low: 2 };
    notifications.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);

    res.json({ count: notifications.length, notifications });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
