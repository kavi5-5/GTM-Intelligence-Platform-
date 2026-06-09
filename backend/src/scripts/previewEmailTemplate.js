/**
 * Preview the Meet intelligence email HTML locally.
 * Usage: node src/scripts/previewEmailTemplate.js > preview.html
 */
require('dotenv').config();
const { renderMeetIntelligenceEmailHtml } = require('../templates/meetIntelligenceEmail');

const html = renderMeetIntelligenceEmailHtml({
  hostEmail: 'seller@example.com',
  meetingTitle: 'Q2 Budget Review — Acme Corp',
  meetingId: 'rnf-sayn-jws',
  receivedAt: new Date().toISOString(),
  ingestId: 'f032b0a0-92dc-4ebc-b18d-eb19e1c0f4d7',
  signals: {
    sentiment: 'negative',
    sentiment_score: -0.62,
    urgency: 'high',
    intent: 'delay',
    extraction_source: 'gemini',
    summary:
      'Customer is facing severe budget constraints and needs to push the project timeline to Q3. They expressed concern about pricing and requested a discount on the annual plan.',
    risk_flags: ['Budget constraints mentioned', 'Timeline delay signals', 'Pricing pushback'],
    key_concerns: ['Internal budget approval pending', 'Competing vendor quote'],
    action_items: [
      'Send revised pricing proposal by Friday',
      'Schedule follow-up with finance stakeholder',
      'Document Q3 timeline in CRM',
    ],
  },
  alerts: [
    {
      category: 'meeting_summary',
      priority: 'high',
      title: 'Meet summary: Q2 Budget Review',
      message: 'See summary above',
    },
    {
      category: 'urgency',
      priority: 'high',
      title: 'High urgency — act today',
      message: 'Customer needs immediate follow-up on budget and timeline.',
    },
    {
      category: 'risk',
      priority: 'medium',
      title: 'Risk flag from call',
      message: 'Budget constraints mentioned',
    },
  ],
  appUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  traceId: 'preview-trace',
});

console.log(html);
