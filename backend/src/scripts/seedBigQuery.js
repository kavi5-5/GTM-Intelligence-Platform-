/**
 * Run this script once to create BigQuery tables and seed sample data.
 * Uses Load Jobs (free-tier compatible) instead of streaming inserts or DML.
 * Command: npm run seed
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { BigQuery } = require('@google-cloud/bigquery');

const bigquery = new BigQuery({
  projectId: process.env.GCP_PROJECT_ID,
  keyFilename: process.env.GOOGLE_APPLICATION_CREDENTIALS,
});

const DATASET = process.env.BIGQUERY_DATASET || 'gtm_intelligence';

const schemas = {
  opportunities: [
    { name: 'opportunity_id', type: 'STRING', mode: 'REQUIRED' },
    { name: 'account_name', type: 'STRING' },
    { name: 'deal_value', type: 'FLOAT' },
    { name: 'stage', type: 'STRING' },
    { name: 'close_date', type: 'DATE' },
    { name: 'last_activity_date', type: 'DATE' },
    { name: 'forecast_category', type: 'STRING' },
    { name: 'risk_score', type: 'FLOAT' },
  ],
  transcripts: [
    { name: 'transcript_id', type: 'STRING', mode: 'REQUIRED' },
    { name: 'opportunity_id', type: 'STRING' },
    { name: 'speaker', type: 'STRING' },
    { name: 'content', type: 'STRING' },
    { name: 'sentiment_score', type: 'FLOAT' },
    { name: 'risk_flags', type: 'STRING', mode: 'REPEATED' },
    { name: 'created_at', type: 'TIMESTAMP' },
  ],
  signals: [
    { name: 'signal_id', type: 'STRING', mode: 'REQUIRED' },
    { name: 'opportunity_id', type: 'STRING' },
    { name: 'signal_type', type: 'STRING' },
    { name: 'description', type: 'STRING' },
    { name: 'severity', type: 'STRING' },
    { name: 'extracted_at', type: 'TIMESTAMP' },
  ],
};

const sampleOpportunities = [
  { opportunity_id: 'OPP-001', account_name: 'Acme Corp', deal_value: 250000, stage: 'Proposal', close_date: '2026-06-15', last_activity_date: '2026-04-10', forecast_category: 'Commit', risk_score: 0.82 },
  { opportunity_id: 'OPP-002', account_name: 'TechGiant Inc', deal_value: 500000, stage: 'Negotiation', close_date: '2026-05-30', last_activity_date: '2026-05-08', forecast_category: 'Best Case', risk_score: 0.45 },
  { opportunity_id: 'OPP-003', account_name: 'GlobalRetail Ltd', deal_value: 180000, stage: 'Discovery', close_date: '2026-07-20', last_activity_date: '2026-04-01', forecast_category: 'Pipeline', risk_score: 0.91 },
  { opportunity_id: 'OPP-004', account_name: 'FinanceFirst', deal_value: 320000, stage: 'Closed Won', close_date: '2026-04-28', last_activity_date: '2026-04-28', forecast_category: 'Closed', risk_score: 0.10 },
  { opportunity_id: 'OPP-005', account_name: 'HealthPlus', deal_value: 95000, stage: 'Proposal', close_date: '2026-06-01', last_activity_date: '2026-04-15', forecast_category: 'Commit', risk_score: 0.68 },
  { opportunity_id: 'OPP-006', account_name: 'EduSystems', deal_value: 440000, stage: 'Negotiation', close_date: '2026-05-20', last_activity_date: '2026-05-10', forecast_category: 'Best Case', risk_score: 0.35 },
  { opportunity_id: 'OPP-007', account_name: 'CloudNative Co', deal_value: 670000, stage: 'Proposal', close_date: '2026-06-30', last_activity_date: '2026-03-25', forecast_category: 'Pipeline', risk_score: 0.77 },
  { opportunity_id: 'OPP-008', account_name: 'RetailMax', deal_value: 210000, stage: 'Closed Lost', close_date: '2026-04-10', last_activity_date: '2026-04-10', forecast_category: 'Closed', risk_score: 0.95 },
];

const sampleSignals = [
  { signal_id: 'SIG-001', opportunity_id: 'OPP-001', signal_type: 'risk', description: 'Customer mentioned budget freeze in Q2', severity: 'high', extracted_at: '2026-04-10T10:00:00Z' },
  { signal_id: 'SIG-002', opportunity_id: 'OPP-001', signal_type: 'risk', description: 'Decision maker on leave until June', severity: 'medium', extracted_at: '2026-04-10T10:05:00Z' },
  { signal_id: 'SIG-003', opportunity_id: 'OPP-003', signal_type: 'risk', description: 'Competitor pricing pressure detected', severity: 'high', extracted_at: '2026-04-01T09:00:00Z' },
  { signal_id: 'SIG-004', opportunity_id: 'OPP-007', signal_type: 'sentiment', description: 'Negative sentiment: unhappy with support response times', severity: 'high', extracted_at: '2026-03-25T14:00:00Z' },
  { signal_id: 'SIG-005', opportunity_id: 'OPP-005', signal_type: 'delay', description: 'Migration timeline pushed to Q3', severity: 'medium', extracted_at: '2026-04-15T11:30:00Z' },
];

const sampleTranscripts = [
  { transcript_id: 'TXN-001', opportunity_id: 'OPP-001', speaker: 'Seller', content: 'Customer mentioned that their CFO is reviewing the budget and may delay the purchase until Q3.', sentiment_score: -0.6, risk_flags: ['budget delay', 'Q3 slippage'], created_at: '2026-04-10T10:00:00Z' },
  { transcript_id: 'TXN-002', opportunity_id: 'OPP-003', speaker: 'Seller', content: 'The customer is comparing us with a competitor who offered a 20% discount. They seem interested but price-sensitive.', sentiment_score: -0.3, risk_flags: ['competitor pressure', 'price sensitivity'], created_at: '2026-04-01T09:00:00Z' },
  { transcript_id: 'TXN-003', opportunity_id: 'OPP-006', speaker: 'Seller', content: 'Great meeting! The customer is very excited about the AI features and wants to fast-track the procurement.', sentiment_score: 0.85, risk_flags: [], created_at: '2026-05-10T15:00:00Z' },
];

async function createDataset() {
  const [exists] = await bigquery.dataset(DATASET).exists();
  if (!exists) {
    await bigquery.createDataset(DATASET, { location: 'US' });
    console.log(`Dataset ${DATASET} created.`);
  } else {
    console.log(`Dataset ${DATASET} already exists.`);
  }
}

async function createTable(tableName, schema) {
  const dataset = bigquery.dataset(DATASET);
  const [exists] = await dataset.table(tableName).exists();
  if (!exists) {
    await dataset.createTable(tableName, { schema });
    console.log(`Table ${tableName} created.`);
  } else {
    console.log(`Table ${tableName} already exists.`);
  }
}

/**
 * Load rows using a BigQuery Load Job from a local NDJSON temp file.
 * Load jobs are free-tier compatible (no billing required).
 */
async function loadSampleData(tableName, rows) {
  const tmpFile = path.join(__dirname, `_tmp_${tableName}.ndjson`);

  // Write rows as newline-delimited JSON
  const ndjson = rows.map((r) => JSON.stringify(r)).join('\n');
  fs.writeFileSync(tmpFile, ndjson, 'utf8');

  try {
    const [job] = await bigquery.dataset(DATASET).table(tableName).load(tmpFile, {
      sourceFormat: 'NEWLINE_DELIMITED_JSON',
      autodetect: false,
      writeDisposition: 'WRITE_APPEND',
      location: 'US',
    });

    const errors = job.status.errors;
    if (errors && errors.length > 0) {
      throw new Error(errors.map((e) => e.message).join('; '));
    }
    console.log(`Loaded ${rows.length} rows into ${tableName}.`);
  } finally {
    fs.unlinkSync(tmpFile);
  }
}

async function main() {
  console.log('Starting BigQuery setup...\n');
  await createDataset();

  for (const [tableName, schema] of Object.entries(schemas)) {
    await createTable(tableName, schema);
  }

  console.log('\nSeeding sample data via Load Jobs...');
  await loadSampleData('opportunities', sampleOpportunities);
  await loadSampleData('signals', sampleSignals);
  await loadSampleData('transcripts', sampleTranscripts);

  console.log('\nBigQuery setup complete!');
}

main().catch(console.error);
