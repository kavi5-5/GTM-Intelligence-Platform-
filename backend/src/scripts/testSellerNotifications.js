/**
 * Test seller notifications with a dummy Meet transcript (no real call needed).
 * Run: node src/scripts/testSellerNotifications.js
 */
require('dotenv').config();
const { v4: uuidv4 } = require('uuid');
const { insertRows } = require('../services/bigquery');
const { processIngestIntelligence } = require('../services/intelligencePipeline');
const { createAndDeliverSellerNotifications } = require('../services/sellerNotifications');

const SELLER_EMAIL = process.env.SELLER_NOTIFY_EMAIL || 'muttikavi9968@gmail.com';

// Written to trigger negative sentiment, urgency, risk flags, and activity gap (OPP-001)
const DUMMY_TRANSCRIPT = `
Seller: Thanks for joining today. I wanted to check in on the payment finalize timeline.

Customer: Honestly we are stuck. Our CFO put a budget freeze until Q3 and we cannot sign anything this quarter.
We are also talking to your competitor who offered twenty percent off and faster implementation.
If we do not see movement on pricing by Friday, we will pause the evaluation entirely.

Seller: I understand. Let me see what we can do on commercial terms.

Customer: Please send a revised proposal, but no promises — leadership is leaning toward delaying until next quarter.
`.trim();

async function main() {
  console.log('=== Seller notification test (dummy transcript) ===\n');

  const meetingId = `test-meet-${Date.now()}`;
  const ingest = {
    ingest_id: uuidv4(),
    meeting_id: meetingId,
    platform: 'google_meet',
    opportunity_id: 'OPP-001',
    transcript: DUMMY_TRANSCRIPT,
    title: 'Dummy test — budget freeze call',
    organizer_email: SELLER_EMAIL,
    meeting_start_at: new Date().toISOString(),
    meeting_end_at: new Date().toISOString(),
    participants: [SELLER_EMAIL],
    source: 'test-script',
    raw_payload: JSON.stringify({ test: true }),
    received_at: new Date().toISOString(),
    trace_id: 'test-seller-notify',
  };

  console.log('1. Inserting dummy L0 ingest into BigQuery...');
  await insertRows('meeting_ingest_events', [ingest]);
  console.log(`   ingest_id: ${ingest.ingest_id}`);
  console.log(`   meeting_id: ${meetingId}\n`);

  console.log('2. Running Gemini + gap detection...');
  const intel = await processIngestIntelligence(ingest, 'test-seller-notify');
  if (intel.skipped) {
    console.log('   Skipped (already processed).');
    return;
  }
  console.log(`   sentiment: ${intel.signals?.sentiment} (${intel.signals?.sentiment_score})`);
  console.log(`   urgency: ${intel.signals?.urgency}`);
  console.log(`   alerts: ${intel.alerts?.length}\n`);

  for (const a of intel.alerts || []) {
    console.log(`   - [${a.category}] ${a.title}: ${a.message.slice(0, 80)}...`);
  }

  console.log('\n3. Sending seller notifications...');
  console.log(`   channels: ${process.env.SELLER_NOTIFY_VIA || 'stored,pubsub,gmail'}`);
  console.log(`   recipient: ${SELLER_EMAIL}\n`);

  const delivery = await createAndDeliverSellerNotifications({
    sellerEmail: SELLER_EMAIL,
    meetingId,
    ingestId: ingest.ingest_id,
    alerts: intel.alerts,
    traceId: 'test-seller-notify',
    send: true,
  });

  console.log(`   created: ${delivery.created}`);
  console.log(`   delivered: ${delivery.delivered}`);
  for (const r of delivery.rows) {
    console.log(`   - ${r.category} → ${r.delivery_status}`);
  }

  console.log('\nDone. Check:');
  console.log('  BigQuery → gtm_intelligence.seller_notifications');
  console.log('  Email inbox (if SELLER_NOTIFY_VIA includes gmail)');
  console.log('  GET http://localhost:5000/api/notifications?seller_email=' + SELLER_EMAIL);
}

main().catch((err) => {
  console.error('FAILED:', err.message);
  process.exit(1);
});
