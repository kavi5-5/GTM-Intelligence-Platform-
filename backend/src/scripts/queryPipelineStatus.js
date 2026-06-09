require('dotenv').config();
const { runQuery, DATASET } = require('../services/bigquery');

async function main() {
  const dlp = await runQuery(`
    SELECT ingest_id, status, finding_counts_json, original_chars, redacted_chars, created_at
    FROM \`${DATASET}.dlp_audit_log\`
    ORDER BY created_at DESC LIMIT 5`);
  console.log('=== dlp_audit_log (latest 5) ===');
  console.log(JSON.stringify(dlp, null, 2));

  const intel = await runQuery(`
    SELECT ingest_id, meeting_id, sentiment, urgency, summary, processed_at
    FROM \`${DATASET}.meeting_intelligence\`
    ORDER BY processed_at DESC LIMIT 3`);
  console.log('\n=== meeting_intelligence (latest 3) ===');
  console.log(JSON.stringify(intel, null, 2));

  const notify = await runQuery(`
    SELECT notification_id, recipient_email, category, delivery_status, delivery_channel, created_at
    FROM \`${DATASET}.seller_notifications\`
    ORDER BY created_at DESC LIMIT 3`);
  console.log('\n=== seller_notifications (latest 3) ===');
  console.log(JSON.stringify(notify, null, 2));

  const ingest = await runQuery(`
    SELECT ingest_id, meeting_id, source, organizer_email, received_at
    FROM \`${DATASET}.meeting_ingest_events\`
    WHERE source != 'diagnostic-script'
    ORDER BY received_at DESC LIMIT 5`);
  console.log('\n=== meeting_ingest_events (latest 5) ===');
  console.log(JSON.stringify(ingest, null, 2));
}

main().catch(console.error);
