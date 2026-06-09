require('dotenv').config();
const { runQuery, DATASET } = require('../services/bigquery');
const { notifyHostAfterIntelligence } = require('../services/sellerNotifications');

async function main() {
  const rows = await runQuery(`
    SELECT i.*
    FROM \`${DATASET}.meeting_ingest_events\` i
    JOIN \`${DATASET}.meeting_intelligence\` intel ON intel.ingest_id = i.ingest_id
    LEFT JOIN \`${DATASET}.seller_notifications\` n ON n.ingest_id = i.ingest_id
    WHERE n.ingest_id IS NULL
    ORDER BY i.received_at DESC
    LIMIT 1
  `);

  const ingest = rows[0];
  if (!ingest) {
    console.log('All recent ingests already have notifications.');
    return;
  }

  const intel = {
    skipped: false,
    alerts: [
      {
        category: 'meeting_summary',
        type: 'info',
        priority: 'medium',
        title: `Meet summary: ${ingest.title || ingest.meeting_id}`,
        message: 'Test email from Live Agent pipeline.',
      },
    ],
    signals: { sentiment: 'neutral' },
  };

  console.log('Sending test email for', ingest.meeting_id, '→', ingest.organizer_email);
  const result = await notifyHostAfterIntelligence({
    ingest,
    intel,
    email: ingest.organizer_email,
    traceId: 'test-host-email',
    send: true,
  });
  console.log(JSON.stringify(result, null, 2));
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
