/**
 * End-to-end pipeline check: L0 ingest → DLP → Gemini → BQ audit → notify (dry-run).
 * Usage: node src/scripts/e2ePipelineCheck.js
 */
require('dotenv').config();
const { v4: uuidv4 } = require('uuid');
const { runQuery, insertRows, DATASET } = require('../services/bigquery');
const { processIngestIntelligence } = require('../services/intelligencePipeline');
const { notifyHostAfterIntelligence } = require('../services/sellerNotifications');
const { getDlpConfig } = require('../services/dlp');

const TEST_MEETING_ID = `e2e-dlp-${Date.now()}`;
const TEST_TRANSCRIPT = `
Seller: Thanks for joining today Sarah Johnson from Acme Corp.
Buyer: Hi, this is Tom Williams. My email is tom.williams@buyer.com and you can reach me at 415-555-0199.
Seller: We discussed the budget freeze until Q3 and your concern about the integration timeline.
Buyer: Yes, we may delay the purchase until our CFO John Smith signs off next quarter.
`.trim();

async function main() {
  const traceId = `e2e-${Date.now()}`;
  const report = { trace_id: traceId, steps: [], dlp: getDlpConfig() };

  console.log('=== E2E Pipeline Check ===');
  console.log('DLP config:', report.dlp);

  // L0 — ingest
  const ingest_id = uuidv4();
  const row = {
    ingest_id,
    meeting_id: TEST_MEETING_ID,
    platform: 'google_meet',
    opportunity_id: null,
    transcript: TEST_TRANSCRIPT,
    title: 'E2E DLP Pipeline Test',
    organizer_email: 'muttikavi@gmail.com',
    meeting_start_at: new Date(Date.now() - 3600000).toISOString(),
    meeting_end_at: new Date().toISOString(),
    participants: ['muttikavi@gmail.com', 'tom.williams@buyer.com'],
    source: 'e2e-test',
    raw_payload: JSON.stringify({ session_status: 'finalized', e2e: true }),
    received_at: new Date().toISOString(),
    trace_id: traceId,
  };

  await insertRows('meeting_ingest_events', [row]);
  report.steps.push({ step: 'L0_ingest', ok: true, ingest_id, meeting_id: TEST_MEETING_ID });
  console.log('L0 ingest OK:', ingest_id);

  // L1.5 + L2 — DLP + Gemini
  let intel;
  try {
    intel = await processIngestIntelligence(row, traceId, { force: true });
    report.steps.push({
      step: 'L1.5_DLP_L2_Gemini',
      ok: !intel.skipped,
      skipped: intel.skipped,
      reason: intel.reason,
      extraction_source: intel.signals?.extraction_source,
      sentiment: intel.signals?.sentiment,
      summary: (intel.signals?.summary || '').slice(0, 120),
      alerts: intel.alerts?.length,
    });
    console.log('Intelligence OK:', intel.signals?.extraction_source, intel.signals?.sentiment);
  } catch (err) {
    report.steps.push({ step: 'L1.5_DLP_L2_Gemini', ok: false, error: err.message });
    console.error('Intelligence FAILED:', err.message);
    printReport(report);
    process.exit(1);
  }

  // Verify DLP audit log
  const dlpRows = await runQuery(
    `SELECT audit_id, status, finding_counts_json, original_chars, redacted_chars, created_at
     FROM \`${DATASET}.dlp_audit_log\`
     WHERE ingest_id = @ingest_id
     ORDER BY created_at DESC LIMIT 1`,
    { ingest_id }
  );
  report.steps.push({
    step: 'L1.5_dlp_audit_log',
    ok: report.dlp.enabled ? dlpRows.length > 0 && dlpRows[0].status === 'success' : dlpRows.length === 0,
    row: dlpRows[0] || null,
  });
  console.log('DLP audit:', dlpRows[0]?.status || 'none', dlpRows[0]?.finding_counts_json || '');

  // Verify meeting_intelligence
  const intelRows = await runQuery(
    `SELECT intelligence_id, sentiment, urgency, intent, summary, processed_at
     FROM \`${DATASET}.meeting_intelligence\`
     WHERE ingest_id = @ingest_id LIMIT 1`,
    { ingest_id }
  );
  report.steps.push({
    step: 'L2_meeting_intelligence',
    ok: intelRows.length > 0,
    row: intelRows[0] || null,
  });
  console.log('meeting_intelligence:', intelRows.length ? 'found' : 'MISSING');

  // L3/L4 — notifications (dry-run: stored only, no Gmail send)
  let notify;
  try {
    notify = await notifyHostAfterIntelligence({
      ingest: row,
      intel,
      traceId,
      send: false,
    });
    report.steps.push({
      step: 'L4_notifications_dry_run',
      ok: true,
      created: notify.created,
      delivered: notify.delivered,
      channels: notify.channels,
    });
    console.log('Notifications (dry-run):', notify.created, 'created');
  } catch (err) {
    report.steps.push({ step: 'L4_notifications', ok: false, error: err.message });
    console.error('Notifications FAILED:', err.message);
  }

  // Verify raw transcript preserved in ingest (PII still in BQ)
  const ingestCheck = await runQuery(
    `SELECT ingest_id, organizer_email, participants, SUBSTR(transcript, 1, 80) AS transcript_preview
     FROM \`${DATASET}.meeting_ingest_events\`
     WHERE ingest_id = @ingest_id LIMIT 1`,
    { ingest_id }
  );
  const hasPiiInBq = ingestCheck[0]?.transcript_preview?.includes('Sarah Johnson');
  report.steps.push({
    step: 'mapping_raw_transcript_preserved',
    ok: hasPiiInBq,
    organizer_email: ingestCheck[0]?.organizer_email,
    participants: ingestCheck[0]?.participants,
  });

  printReport(report);
  const allOk = report.steps.every((s) => s.ok);
  process.exit(allOk ? 0 : 1);
}

function printReport(report) {
  console.log('\n=== REPORT ===');
  for (const s of report.steps) {
    const icon = s.ok ? 'PASS' : 'FAIL';
    console.log(`${icon}  ${s.step}`, s.ok ? '' : JSON.stringify(s));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
