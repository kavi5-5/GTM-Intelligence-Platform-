-- Next Wave of AI Agents — BigQuery Schema (Medallion + Gold + Phase 2)
-- Project: transporthub-e8f99 | Dataset: gtm_intelligence
-- See docs/TECHNICAL-DESIGN-DOCUMENT.md
-- Step 1: Create dataset
CREATE SCHEMA IF NOT EXISTS `your-project.gtm_intelligence`
OPTIONS(location = 'US');

-- Step 2: Opportunities table (CRM data)
CREATE TABLE IF NOT EXISTS `gtm_intelligence.opportunities` (
  opportunity_id  STRING    NOT NULL,
  account_name    STRING,
  deal_value      FLOAT64,
  stage           STRING,        -- Discovery, Proposal, Negotiation, Closed Won, Closed Lost
  close_date      DATE,
  last_activity_date DATE,
  forecast_category STRING,      -- Pipeline, Best Case, Commit, Closed
  risk_score      FLOAT64        -- 0.0 (safe) to 1.0 (high risk)
);

-- Step 3: Transcripts table (Dark Data)
CREATE TABLE IF NOT EXISTS `gtm_intelligence.transcripts` (
  transcript_id   STRING    NOT NULL,
  opportunity_id  STRING,
  meeting_id      STRING,
  ingest_id       STRING,
  speaker         STRING,
  content         STRING,
  sentiment_score FLOAT64,       -- -1.0 (negative) to 1.0 (positive)
  risk_flags      ARRAY<STRING>,
  created_at      TIMESTAMP
);

-- Step 4: Signals table (AI-extracted intelligence)
CREATE TABLE IF NOT EXISTS `gtm_intelligence.signals` (
  signal_id       STRING    NOT NULL,
  opportunity_id  STRING,
  meeting_id      STRING,
  ingest_id       STRING,
  signal_type     STRING,        -- risk, sentiment, delay, escalation
  description     STRING,
  severity        STRING,        -- high, medium, low
  extracted_at    TIMESTAMP
);

-- Step 5: Passive Google Meet ingest events (L0 / Phase 1)
CREATE TABLE IF NOT EXISTS `gtm_intelligence.meeting_ingest_events` (
  ingest_id        STRING    NOT NULL,
  meeting_id       STRING    NOT NULL,
  platform         STRING,          -- google_meet
  opportunity_id   STRING,
  transcript       STRING,
  title            STRING,
  organizer_email  STRING,
  meeting_start_at TIMESTAMP,
  meeting_end_at   TIMESTAMP,
  participants     ARRAY<STRING>,
  source           STRING,          -- passive-agent / webhook
  raw_payload      STRING,          -- full original payload JSON
  received_at      TIMESTAMP,
  trace_id         STRING
);

-- Step 6: Agent job queue (calendar sync → passive agent targets Meet links)
CREATE TABLE IF NOT EXISTS `gtm_intelligence.meeting_agent_jobs` (
  job_id            STRING    NOT NULL,
  meeting_id        STRING    NOT NULL,
  calendar_email    STRING,
  title             STRING,
  meet_link         STRING,
  meeting_start_at  TIMESTAMP,
  meeting_end_at    TIMESTAMP,
  participants      ARRAY<STRING>,
  organizer_email   STRING,
  status            STRING,        -- scheduled | completed | failed
  agent_provider    STRING,        -- manual | recall | google_workspace
  created_at        TIMESTAMP,
  updated_at        TIMESTAMP
);

-- Step 7: Meeting intelligence (Gemini + gap detection per ingest)
CREATE TABLE IF NOT EXISTS `gtm_intelligence.meeting_intelligence` (
  intelligence_id   STRING    NOT NULL,
  ingest_id         STRING    NOT NULL,
  meeting_id        STRING,
  opportunity_id    STRING,
  seller_email      STRING,
  sentiment         STRING,
  sentiment_score   FLOAT64,
  sentiment_delta   FLOAT64,
  urgency           STRING,
  intent            STRING,
  summary           STRING,
  risk_flags        ARRAY<STRING>,
  gap_days          INT64,
  alerts_json       STRING,
  processed_at      TIMESTAMP,
  trace_id          STRING
);

-- L1.5: Cloud DLP audit (PII scan before Gemini — no raw PII values stored)
CREATE TABLE IF NOT EXISTS `gtm_intelligence.dlp_audit_log` (
  audit_id            STRING    NOT NULL,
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
);

-- Step 8: Seller notifications (email / Pub/Sub delivery audit)
CREATE TABLE IF NOT EXISTS `gtm_intelligence.seller_notifications` (
  notification_id   STRING    NOT NULL,
  seller_email        STRING,
  recipient_email     STRING,
  meeting_id          STRING,
  ingest_id           STRING,
  opportunity_id      STRING,
  category            STRING,
  type                STRING,
  priority            STRING,
  title               STRING,
  message             STRING,
  sentiment_score     FLOAT64,
  sentiment_delta     FLOAT64,
  gap_days            INT64,
  delivery_channel    STRING,
  delivery_status     STRING,
  delivered_at        TIMESTAMP,
  created_at          TIMESTAMP,
  trace_id            STRING
);

-- ═══ Phase 1 (TDD) — Ingestion audit & pipeline ledger ═══

CREATE TABLE IF NOT EXISTS `gtm_intelligence.ingestion_logs` (
  event_id       STRING    NOT NULL,
  meet_space_id  STRING,
  host_email     STRING,
  gcs_uri        STRING,
  status         STRING,        -- STAGED | FAILED_INGESTION
  ingested_at    TIMESTAMP
);

CREATE TABLE IF NOT EXISTS `gtm_intelligence.pipeline_history_logs` (
  log_id         STRING    NOT NULL,
  transcript_id  STRING,
  status         STRING,        -- READY_FOR_PII_REDACTION | READY_FOR_INSIGHT_EXTRACTION | ...
  gcs_uri        STRING,
  seller_email   STRING,
  logged_at      TIMESTAMP
);

CREATE TABLE IF NOT EXISTS `gtm_intelligence.transcripts_bronze` (
  line_id        STRING    NOT NULL,
  transcript_id  STRING,
  speaker_tag    STRING,
  dialog_line    STRING,
  received_at    TIMESTAMP
);

CREATE TABLE IF NOT EXISTS `gtm_intelligence.redacted_conversations_silver` (
  transcript_id  STRING    NOT NULL,
  seller_email   STRING,
  manager_email  STRING,
  conversation   JSON,
  multi_speaker_flag BOOL,
  redacted_at    TIMESTAMP
);

CREATE TABLE IF NOT EXISTS `gtm_intelligence.sales_intelligence_gold_physical` (
  transcript_id         STRING    NOT NULL,
  seller_email          STRING,
  manager_email         STRING,
  structured_insights   JSON,
  transcript_embedding  ARRAY<FLOAT64>,
  extracted_at          TIMESTAMP
);

-- ═══ Phase 2 (TDD) — Acceptance & gap tracking ═══

CREATE TABLE IF NOT EXISTS `gtm_intelligence.seller_action_tracking` (
  tracking_id      STRING    NOT NULL,
  notification_id  STRING,
  transcript_id    STRING,
  seller_email     STRING,
  gap_type         STRING,        -- STAGE_MISMATCH | FORECAST_DRIFT | COMMITMENT_GAP | ACTIVITY_GAP | ...
  outcome          STRING,        -- Accepted | Gap_Detected | Pending | Declined
  crm_updated_at   TIMESTAMP,
  evaluated_at     TIMESTAMP,
  window_hours     INT64           -- default 24
);

-- ═══ Phase 3 (TDD) — Semantic views (dataset: gold_views) ═══

CREATE SCHEMA IF NOT EXISTS `gold_views`
OPTIONS(location = 'US');

CREATE OR REPLACE VIEW `gold_views.call_summaries` AS
SELECT
  transcript_id,
  seller_email,
  manager_email,
  JSON_VALUE(structured_insights, '$.summary') AS executive_summary,
  JSON_VALUE(structured_insights, '$.sentiment.overall_label') AS overall_sentiment,
  JSON_VALUE(structured_insights, '$.deal_signals.interest_level.value') AS interest_level,
  extracted_at AS processed_at
FROM `gtm_intelligence.sales_intelligence_gold_physical`;

CREATE OR REPLACE VIEW `gold_views.action_items` AS
SELECT
  g.transcript_id,
  g.seller_email,
  JSON_VALUE(item, '$.assignee_role') AS assignee_role,
  JSON_VALUE(item, '$.task_description') AS task_description
FROM `gtm_intelligence.sales_intelligence_gold_physical` g,
UNNEST(JSON_QUERY_ARRAY(g.structured_insights, '$.action_items')) AS item;

CREATE OR REPLACE VIEW `gold_views.customer_objections` AS
SELECT
  g.transcript_id,
  JSON_VALUE(obj, '$.category') AS objection_category,
  JSON_VALUE(obj, '$.details') AS objection_details
FROM `gtm_intelligence.sales_intelligence_gold_physical` g,
UNNEST(JSON_QUERY_ARRAY(g.structured_insights, '$.customer_objections')) AS obj;
