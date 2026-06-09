require('dotenv').config();
const { BigQuery } = require('@google-cloud/bigquery');

const sql = `
CREATE TABLE IF NOT EXISTS \`gtm_intelligence.dlp_audit_log\` (
  audit_id            STRING NOT NULL,
  ingest_id           STRING,
  meeting_id          STRING,
  trace_id            STRING,
  status              STRING,
  info_types_json     STRING,
  finding_counts_json STRING,
  transformed_bytes   INT64,
  original_chars      INT64,
  redacted_chars      INT64,
  error_message       STRING,
  created_at          TIMESTAMP
)`;

async function main() {
  const bq = new BigQuery({
    projectId: process.env.GCP_PROJECT_ID,
    keyFilename: process.env.GOOGLE_APPLICATION_CREDENTIALS,
  });
  await bq.query({ query: sql, location: process.env.BIGQUERY_LOCATION || 'US' });
  console.log('dlp_audit_log table ready');
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
