require('dotenv').config();
const { runQuery, DATASET } = require('../services/bigquery');
const { resolveNotificationRecipientsAsync } = require('../services/intelligencePipeline');
const { resolveRosterForIngest } = require('../services/calendarRoster');

async function main() {
  const ingests = await runQuery(`
    SELECT * FROM ${DATASET}.meeting_ingest_events
    WHERE organizer_email = 'kavimuthi1998@gmail.com'
       OR LOWER(title) LIKE '%transcript%'
       OR LOWER(title) LIKE '%project discussion%'
    ORDER BY received_at DESC LIMIT 8
  `);

  for (const ingest of ingests) {
    console.log('\n===', ingest.title, ingest.ingest_id.slice(0, 8), '===');
    console.log('organizer:', ingest.organizer_email);
    console.log('participants field:', ingest.participants);

    const roster = await resolveRosterForIngest(ingest);
    console.log('roster source:', roster.source);
    console.log(
      'roster participants:',
      (roster.participants || []).map((p) => `${p.name} <${p.email}>`).join(', ')
    );

    const recipients = await resolveNotificationRecipientsAsync(ingest);
    console.log('notify recipients:', recipients);

    const notifs = await runQuery(
      `SELECT recipient_email, delivery_status, category
       FROM ${DATASET}.seller_notifications
       WHERE ingest_id = @id
       ORDER BY recipient_email, category`,
      { id: ingest.ingest_id }
    );

    if (!notifs.length) console.log('NO notifications rows for this ingest');

    const failed = await runQuery(
      `SELECT recipient_email, delivery_status, category, title
       FROM ${DATASET}.seller_notifications
       WHERE ingest_id = @id AND delivery_status = 'failed'`,
      { id: ingest.ingest_id }
    );
    if (failed.length) console.log('FAILED rows:', failed.length);

    const byRecipient = {};
    for (const n of notifs) {
      if (!byRecipient[n.recipient_email]) byRecipient[n.recipient_email] = { delivered: 0, failed: 0, pending: 0 };
      const bucket = byRecipient[n.recipient_email];
      if (n.delivery_status === 'delivered' || n.delivery_status === 'stored') bucket.delivered++;
      else if (n.delivery_status === 'failed') bucket.failed++;
      else bucket.pending++;
    }
    console.log('delivery summary:', JSON.stringify(byRecipient, null, 2));
  }
}

async function checkWorkspaceEmails() {
  const rows = await runQuery(`
    SELECT recipient_email, delivery_status, title, ingest_id, created_at
    FROM ${DATASET}.seller_notifications
    WHERE recipient_email LIKE '%@google.com'
       OR recipient_email LIKE '%yveda%'
       OR recipient_email LIKE '%mutti%'
    ORDER BY created_at DESC LIMIT 40
  `);
  console.log('\n=== Workspace / mutti / yveda notification history ===');
  for (const r of rows) {
    console.log(r.recipient_email, r.delivery_status, r.title?.slice(0, 40), r.created_at);
  }
}

if (require.main === module) {
  main()
    .then(() => checkWorkspaceEmails())
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
