/**
 * Process Gemini extraction for ingested meetings missing meeting_intelligence rows.
 * Usage: node src/scripts/backfillIntelligence.js [--force] [--limit=10]
 */
require('dotenv').config();
const { runQuery, DATASET } = require('../services/bigquery');
const { processIngestIntelligence } = require('../services/intelligencePipeline');

async function main() {
  const force = process.argv.includes('--force');
  const limitArg = process.argv.find((a) => a.startsWith('--limit='));
  const limit = limitArg ? parseInt(limitArg.split('=')[1], 10) : 20;

  const rows = await runQuery(`
    SELECT i.*
    FROM \`${DATASET}.meeting_ingest_events\` i
    LEFT JOIN \`${DATASET}.meeting_intelligence\` intel ON intel.ingest_id = i.ingest_id
    WHERE i.transcript IS NOT NULL
      AND LENGTH(TRIM(i.transcript)) >= 50
      AND (i.source IS NULL OR i.source != 'diagnostic-script')
      AND (
        JSON_VALUE(i.raw_payload, '$.session_status') IS NULL
        OR JSON_VALUE(i.raw_payload, '$.session_status') = 'finalized'
      )
      ${force ? '' : 'AND intel.ingest_id IS NULL'}
    ORDER BY i.received_at DESC
    LIMIT @limit
  `, { limit });

  console.log(`Found ${rows.length} ingest(s) to process (force=${force})`);

  let ok = 0;
  let skipped = 0;
  let failed = 0;

  for (const ingest of rows) {
    const label = `${ingest.meeting_id} (${ingest.ingest_id.slice(0, 8)}…)`;
    try {
      const result = await processIngestIntelligence(ingest, 'backfill-script', { force });
      if (result.skipped) {
        skipped++;
        console.log(`SKIP ${label}: ${result.reason}`);
      } else {
        ok++;
        console.log(
          `OK   ${label}: ${result.signals?.extraction_source} | ${result.signals?.sentiment} | ${(result.signals?.summary || '').slice(0, 60)}`
        );
      }
    } catch (err) {
      failed++;
      console.error(`FAIL ${label}:`, err.message);
    }
  }

  console.log(`\nDone: ${ok} processed, ${skipped} skipped, ${failed} failed`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
