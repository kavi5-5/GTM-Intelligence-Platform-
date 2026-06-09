require('dotenv').config();
const { runQuery, DATASET } = require('../services/bigquery');
const { notifyHostForIngestIfMissing } = require('../services/sellerNotifications');

(async () => {
  const rows = await runQuery(`
    SELECT i.*
    FROM \`${DATASET}.meeting_ingest_events\` i
    JOIN \`${DATASET}.meeting_intelligence\` intel ON intel.ingest_id = i.ingest_id
    LEFT JOIN \`${DATASET}.seller_notifications\` n ON n.ingest_id = i.ingest_id
    WHERE n.ingest_id IS NULL
      AND (i.source IS NULL OR i.source != 'diagnostic-script')
    ORDER BY i.received_at DESC
    LIMIT 5
  `);
  console.log(`Found ${rows.length} intel rows without any notification`);
  for (const ingest of rows) {
    const r = await notifyHostForIngestIfMissing({ ingest, traceId: 'bulk-fix', send: true, force: true });
    console.log(
      (r.delivered > 0 ? 'SENT' : 'SKIP'),
      ingest.title?.slice(0, 40),
      '->',
      r.rows?.[0]?.recipient_email || r.reason
    );
  }
})().catch(console.error);
