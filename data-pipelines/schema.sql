-- GTM Intelligence Platform — BigQuery Schema
-- Run these in BigQuery Console or via the seed script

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
  signal_type     STRING,        -- risk, sentiment, delay, escalation
  description     STRING,
  severity        STRING,        -- high, medium, low
  extracted_at    TIMESTAMP
);
