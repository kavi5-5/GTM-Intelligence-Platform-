require('dotenv').config();
const { runQuery, DATASET } = require('../services/bigquery');

async function main() {
  const ingests = await runQuery(`
    SELECT ingest_id, meeting_id, title, organizer_email, participants, source, received_at
    FROM ${DATASET}.meeting_ingest_events
    ORDER BY received_at DESC LIMIT 5
  `);
  console.log('Recent ingests:');
  for (const i of ingests) {
    console.log(JSON.stringify(i, null, 2));
  }

  const notifs = await runQuery(`
    SELECT ingest_id, recipient_email, delivery_status, category, created_at
    FROM ${DATASET}.seller_notifications
    ORDER BY created_at DESC LIMIT 30
  `);
  console.log('\nRecent notifications:');
  for (const n of notifs) {
    console.log(`${n.recipient_email} | ${n.delivery_status} | ${n.category} | ${n.ingest_id?.slice(0, 8)}`);
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
