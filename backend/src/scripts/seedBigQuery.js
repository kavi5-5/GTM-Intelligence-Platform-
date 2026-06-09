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
    { name: 'trace_id', type: 'STRING' },
  ],
  signals: [
    { name: 'signal_id', type: 'STRING', mode: 'REQUIRED' },
    { name: 'opportunity_id', type: 'STRING' },
    { name: 'signal_type', type: 'STRING' },
    { name: 'description', type: 'STRING' },
    { name: 'severity', type: 'STRING' },
    { name: 'extracted_at', type: 'TIMESTAMP' },
    { name: 'trace_id', type: 'STRING' },
  ],
  meeting_ingest_events: [
    { name: 'ingest_id', type: 'STRING', mode: 'REQUIRED' },
    { name: 'meeting_id', type: 'STRING', mode: 'REQUIRED' },
    { name: 'platform', type: 'STRING' },
    { name: 'opportunity_id', type: 'STRING' },
    { name: 'transcript', type: 'STRING' },
    { name: 'title', type: 'STRING' },
    { name: 'organizer_email', type: 'STRING' },
    { name: 'meeting_start_at', type: 'TIMESTAMP' },
    { name: 'meeting_end_at', type: 'TIMESTAMP' },
    { name: 'participants', type: 'STRING', mode: 'REPEATED' },
    { name: 'source', type: 'STRING' },
    { name: 'raw_payload', type: 'STRING' },
    { name: 'received_at', type: 'TIMESTAMP' },
    { name: 'trace_id', type: 'STRING' },
  ],
  meeting_agent_jobs: [
    { name: 'job_id', type: 'STRING', mode: 'REQUIRED' },
    { name: 'meeting_id', type: 'STRING', mode: 'REQUIRED' },
    { name: 'calendar_email', type: 'STRING' },
    { name: 'title', type: 'STRING' },
    { name: 'meet_link', type: 'STRING' },
    { name: 'meeting_start_at', type: 'TIMESTAMP' },
    { name: 'meeting_end_at', type: 'TIMESTAMP' },
    { name: 'participants', type: 'STRING', mode: 'REPEATED' },
    { name: 'organizer_email', type: 'STRING' },
    { name: 'status', type: 'STRING' },
    { name: 'agent_provider', type: 'STRING' },
    { name: 'created_at', type: 'TIMESTAMP' },
    { name: 'updated_at', type: 'TIMESTAMP' },
  ],
  meeting_intelligence: [
    { name: 'intelligence_id', type: 'STRING', mode: 'REQUIRED' },
    { name: 'ingest_id', type: 'STRING', mode: 'REQUIRED' },
    { name: 'meeting_id', type: 'STRING' },
    { name: 'opportunity_id', type: 'STRING' },
    { name: 'seller_email', type: 'STRING' },
    { name: 'sentiment', type: 'STRING' },
    { name: 'sentiment_score', type: 'FLOAT' },
    { name: 'sentiment_delta', type: 'FLOAT' },
    { name: 'urgency', type: 'STRING' },
    { name: 'intent', type: 'STRING' },
    { name: 'summary', type: 'STRING' },
    { name: 'risk_flags', type: 'STRING', mode: 'REPEATED' },
    { name: 'gap_days', type: 'INTEGER' },
    { name: 'alerts_json', type: 'STRING' },
    { name: 'processed_at', type: 'TIMESTAMP' },
    { name: 'trace_id', type: 'STRING' },
  ],
  seller_notifications: [
    { name: 'notification_id', type: 'STRING', mode: 'REQUIRED' },
    { name: 'seller_email', type: 'STRING' },
    { name: 'recipient_email', type: 'STRING' },
    { name: 'meeting_id', type: 'STRING' },
    { name: 'ingest_id', type: 'STRING' },
    { name: 'opportunity_id', type: 'STRING' },
    { name: 'category', type: 'STRING' },
    { name: 'type', type: 'STRING' },
    { name: 'priority', type: 'STRING' },
    { name: 'title', type: 'STRING' },
    { name: 'message', type: 'STRING' },
    { name: 'sentiment_score', type: 'FLOAT' },
    { name: 'sentiment_delta', type: 'FLOAT' },
    { name: 'gap_days', type: 'INTEGER' },
    { name: 'delivery_channel', type: 'STRING' },
    { name: 'delivery_status', type: 'STRING' },
    { name: 'delivered_at', type: 'TIMESTAMP' },
    { name: 'created_at', type: 'TIMESTAMP' },
    { name: 'trace_id', type: 'STRING' },
  ],
  // TDD Phase 1 — Medallion
  ingestion_logs: [
    { name: 'event_id', type: 'STRING', mode: 'REQUIRED' },
    { name: 'meet_space_id', type: 'STRING' },
    { name: 'host_email', type: 'STRING' },
    { name: 'gcs_uri', type: 'STRING' },
    { name: 'status', type: 'STRING' },
    { name: 'ingested_at', type: 'TIMESTAMP' },
  ],
  pipeline_history_logs: [
    { name: 'log_id', type: 'STRING', mode: 'REQUIRED' },
    { name: 'transcript_id', type: 'STRING' },
    { name: 'status', type: 'STRING' },
    { name: 'gcs_uri', type: 'STRING' },
    { name: 'seller_email', type: 'STRING' },
    { name: 'logged_at', type: 'TIMESTAMP' },
  ],
  transcripts_bronze: [
    { name: 'line_id', type: 'STRING', mode: 'REQUIRED' },
    { name: 'transcript_id', type: 'STRING' },
    { name: 'speaker_tag', type: 'STRING' },
    { name: 'dialog_line', type: 'STRING' },
    { name: 'received_at', type: 'TIMESTAMP' },
  ],
  redacted_conversations_silver: [
    { name: 'transcript_id', type: 'STRING', mode: 'REQUIRED' },
    { name: 'seller_email', type: 'STRING' },
    { name: 'manager_email', type: 'STRING' },
    { name: 'conversation', type: 'JSON' },
    { name: 'multi_speaker_flag', type: 'BOOLEAN' },
    { name: 'redacted_at', type: 'TIMESTAMP' },
  ],
  sales_intelligence_gold_physical: [
    { name: 'transcript_id', type: 'STRING', mode: 'REQUIRED' },
    { name: 'seller_email', type: 'STRING' },
    { name: 'manager_email', type: 'STRING' },
    { name: 'structured_insights', type: 'JSON' },
    { name: 'transcript_embedding', type: 'FLOAT', mode: 'REPEATED' },
    { name: 'extracted_at', type: 'TIMESTAMP' },
  ],
  // TDD Phase 2 — Acceptance tracking
  seller_action_tracking: [
    { name: 'tracking_id', type: 'STRING', mode: 'REQUIRED' },
    { name: 'notification_id', type: 'STRING' },
    { name: 'transcript_id', type: 'STRING' },
    { name: 'seller_email', type: 'STRING' },
    { name: 'gap_type', type: 'STRING' },
    { name: 'outcome', type: 'STRING' },
    { name: 'crm_updated_at', type: 'TIMESTAMP' },
    { name: 'evaluated_at', type: 'TIMESTAMP' },
    { name: 'window_hours', type: 'INTEGER' },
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

const sampleMeetingIngestEvents = [
  {
    ingest_id: 'ING-001',
    meeting_id: 'meet-abc-123',
    platform: 'google_meet',
    opportunity_id: 'OPP-001',
    transcript: 'Customer discussed budget approval timeline and asked for final commercial details by next week.',
    title: 'Acme Weekly Deal Review',
    organizer_email: 'seller@company.com',
    meeting_start_at: '2026-05-10T09:00:00Z',
    meeting_end_at: '2026-05-10T09:30:00Z',
    participants: ['seller@company.com', 'buyer@acme.com'],
    source: 'passive-agent',
    raw_payload: JSON.stringify({ sample: true }),
    received_at: '2026-05-10T09:31:00Z',
    trace_id: 'seed-trace-001',
  },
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

async function createGoldViews() {
  const project = process.env.GCP_PROJECT_ID;
  const goldDataset = 'gold_views';

  const [exists] = await bigquery.dataset(goldDataset).exists();
  if (!exists) {
    await bigquery.createDataset(goldDataset, { location: 'US' });
    console.log(`Dataset ${goldDataset} created.`);
  }

  const views = [
    `CREATE OR REPLACE VIEW \`${project}.${goldDataset}.call_summaries\` AS
     SELECT transcript_id, seller_email, manager_email,
       JSON_VALUE(structured_insights, '$.summary') AS executive_summary,
       JSON_VALUE(structured_insights, '$.sentiment.overall_label') AS overall_sentiment,
       JSON_VALUE(structured_insights, '$.deal_signals.interest_level.value') AS interest_level,
       extracted_at AS processed_at
     FROM \`${project}.${DATASET}.sales_intelligence_gold_physical\``,
    `CREATE OR REPLACE VIEW \`${project}.${goldDataset}.action_items\` AS
     SELECT g.transcript_id, g.seller_email,
       JSON_VALUE(item, '$.assignee_role') AS assignee_role,
       JSON_VALUE(item, '$.task_description') AS task_description
     FROM \`${project}.${DATASET}.sales_intelligence_gold_physical\` g,
     UNNEST(JSON_QUERY_ARRAY(g.structured_insights, '$.action_items')) AS item`,
    `CREATE OR REPLACE VIEW \`${project}.${goldDataset}.customer_objections\` AS
     SELECT g.transcript_id,
       JSON_VALUE(obj, '$.category') AS objection_category,
       JSON_VALUE(obj, '$.details') AS objection_details
     FROM \`${project}.${DATASET}.sales_intelligence_gold_physical\` g,
     UNNEST(JSON_QUERY_ARRAY(g.structured_insights, '$.customer_objections')) AS obj`,
  ];

  for (const q of views) {
    try {
      await bigquery.query({ query: q, location: 'US' });
      console.log('Gold view created/updated.');
    } catch (e) {
      console.warn('Gold view skip:', e.message);
    }
  }
}

async function main() {
  console.log('Starting BigQuery setup (Next Wave of AI Agents)...\n');
  await createDataset();

  for (const [tableName, schema] of Object.entries(schemas)) {
    await createTable(tableName, schema);
  }

  await createGoldViews();

  console.log('\nSeeding sample data via Load Jobs...');
  await loadSampleData('opportunities', sampleOpportunities);
  await loadSampleData('signals', sampleSignals);
  await loadSampleData('transcripts', sampleTranscripts);
  await loadSampleData('meeting_ingest_events', sampleMeetingIngestEvents);

  console.log('\nBigQuery setup complete!');
}

main().catch(console.error);
