/**
 * Send host emails for ingests with intelligence but no notification row.
 * Usage: node src/scripts/sendMissingEmails.js [--limit=10]
 */
require('dotenv').config();
const { runQuery, DATASET } = require('../services/bigquery');
const { notifyHostForIngestIfMissing } = require('../services/sellerNotifications');

async function main() {
  const limitArg = process.argv.find((a) => a.startsWith('--limit='));
  const limit = limitArg ? parseInt(limitArg.split('=')[1], 10) : 10;

  const rows = await runQuery(`
    SELECT i.*
    FROM \`${DATASET}.meeting_ingest_events\` i
    JOIN \`${DATASET}.meeting_intelligence\` intel ON intel.ingest_id = i.ingest_id
    LEFT JOIN \`${DATASET}.seller_notifications\` n ON n.ingest_id = i.ingest_id
    WHERE n.ingest_id IS NULL
    ORDER BY i.received_at DESC
    LIMIT @limit
  `, { limit });

  console.log(`Found ${rows.length} ingest(s) with intelligence but no email`);

  for (const ingest of rows) {
    const label = `${ingest.title || ingest.meeting_id} (${ingest.ingest_id.slice(0, 8)}…)`;
    try {
      const r = await notifyHostForIngestIfMissing({
        ingest,
        traceId: 'send-missing-emails',
        send: true,
      });
      console.log(
        r.delivered > 0 ? `SENT ${label} → ${r.rows?.[0]?.recipient_email}` : `SKIP ${label}: ${r.reason}`
      );
    } catch (err) {
      console.error(`FAIL ${label}:`, err.message);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
