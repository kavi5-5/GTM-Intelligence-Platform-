# Deep Architecture — 6-Layer Data Pipeline
## GTM Intelligence Platform

> **Based on:** Manager review discussion — Sanket Maheshwari
> **Key Requirements:**
> - 6-layer design (Layer 0 through Layer 5)
> - Cloud Storage bucket design with TTL per bucket
> - Scalability: MVP (4K users) → Scale (10K+ users)
> - Future-proof: service swap = minimal code change
> - Draw.io flow diagram reference included
> **GCP Project:** `transporthub-e8f99`
> **Date:** May 2026

---

## Table of Contents

1. [Why 6 Layers — The Manager's Reasoning](#1-why-6-layers--the-managers-reasoning)
2. [Full 6-Layer Architecture Overview](#2-full-6-layer-architecture-overview)
3. [Layer 0 — Raw Data Collection](#3-layer-0--raw-data-collection)
4. [Layer 1 — Ingestion + Storage (Buckets)](#4-layer-1--ingestion--storage-buckets)
5. [Layer 2 — Extraction (AI Processing)](#5-layer-2--extraction-ai-processing)
6. [Layer 3 — Normalization + Transform](#6-layer-3--normalization--transform)
7. [Layer 4 — Analytical Storage (BigQuery)](#7-layer-4--analytical-storage-bigquery)
8. [Layer 5 — Intelligence Serving](#8-layer-5--intelligence-serving)
9. [Cloud Storage Bucket Design](#9-cloud-storage-bucket-design)
10. [Scalability Plan — MVP to 10K Users](#10-scalability-plan--mvp-to-10k-users)
11. [Future-Proof Service Design](#11-future-proof-service-design)
12. [Draw.io Flow Diagram Guide](#12-drawio-flow-diagram-guide)
13. [GCP Services Map — All Layers](#13-gcp-services-map--all-layers)

---

## 1. Why 6 Layers — The Manager's Reasoning

The 4-stage pipeline (Ingest → Extract → Normalize → Store) is correct in concept
but **too coarse for production design**. When we go to 10,000 users hitting the API,
we need to know exactly:

- Where does the raw data sit before processing? (Cloud Storage bucket)
- How long does it stay there? (TTL — Time to Live)
- What happens when processing fails? Is the raw data still there to retry?
- Can we swap Gemini 2.5 → Gemini 3 without changing the whole pipeline?
- Can we swap BigQuery → another warehouse without touching the app?

The 6-layer design answers all of these questions **before** we write code,
so we never have to say "we need to change the service" after deployment.

---

## 2. Full 6-Layer Architecture Overview

```
═══════════════════════════════════════════════════════════════════════════════
  LAYER 0          LAYER 1          LAYER 2        LAYER 3
  RAW COLLECTION   INGESTION +      EXTRACTION     NORMALIZATION
                   STORAGE          (AI)           + TRANSFORM
═══════════════════════════════════════════════════════════════════════════════

  Audio / Text  →  GCS Bucket 1  →  Gemini AI  →  Reshape +
  Transcripts      (Raw, TTL 30d)   extractSignals  Flatten +
  CRM Records      Pub/Sub event    NL→SQL          Validate +
  UI Paste         triggers         Narrative       Type cast
                   processing

═══════════════════════════════════════════════════════════════════════════════
  LAYER 4          LAYER 5
  ANALYTICAL       INTELLIGENCE
  STORAGE          SERVING
═══════════════════════════════════════════════════════════════════════════════

  BigQuery      →  Cloud Run API  →  React Frontend
  GCS Bucket 2     /api/signals       Dashboard
  (Clean, TTL 90d) /api/analyst       Risk Monitor
  GCS Bucket 3     /api/dashboard     Notifications
  (Archive)        /api/opportunities Super Analyst
```

---

## 3. Layer 0 — Raw Data Collection

> **Purpose:** The entry point. All raw, unprocessed data is collected here.
> Nothing is transformed. This layer is purely about **receiving**.

### What Enters Layer 0

```
SOURCE                     FORMAT              METHOD
─────────────────────────────────────────────────────────────────
Sales call transcript      Plain text          User paste via UI
Meeting notes              Plain text          User paste via UI
CRM deal records           JSON / CSV          Seed script / API
Email content (Phase 2)    Plain text          Gmail API
Zoom recording (Phase 2)   Audio → transcript  Zoom API + Speech-to-Text
Gong.io export (Phase 3)   Structured JSON     Gong API
```

### Layer 0 Design Decisions

| Decision | MVP Choice | Scale Choice | Swap Effort |
|----------|-----------|-------------|-------------|
| How to receive transcripts | UI text paste (React) | Webhook from Zoom/Gong | Low — add new ingestion endpoint |
| How to receive CRM data | Seed script (manual) | Pub/Sub event from Salesforce | Medium — add Pub/Sub consumer |
| Audio transcription | Not in scope | Cloud Speech-to-Text API | Low — pre-process step before Layer 1 |

### GCP Service at Layer 0

**MVP:** None — data comes directly via HTTP POST from frontend.

**Scale:** Cloud Pub/Sub — when data volume increases, sources push messages
to a Pub/Sub topic which decouples ingestion from processing.

```
Zoom webhook  ──►  Pub/Sub Topic: raw-transcripts  ──►  Layer 1
Gong export   ──►  Pub/Sub Topic: raw-transcripts  ──►  Layer 1
UI paste      ──►  Direct HTTP POST                ──►  Layer 1
```

---

## 4. Layer 1 — Ingestion + Storage (Buckets)

> **Purpose:** Accept raw data from Layer 0, store it safely in Cloud Storage,
> and trigger the processing pipeline. Raw data persists here independently
> of whether processing succeeds or fails — enabling retries.

### The Bucket Design (Sanket's Model)

Sanket's key insight: **raw data must be stored separately from processed data**
so if extraction fails, you can re-process from the raw without losing anything.

```
┌────────────────────────────────────────────────────────────────────────┐
│                    CLOUD STORAGE BUCKET DESIGN                         │
│                                                                        │
│  ┌─────────────────────────┐                                           │
│  │  BUCKET 1: RAW          │                                           │
│  │  gtm-raw-transcripts    │  ← Raw transcript arrives here FIRST     │
│  │                         │                                           │
│  │  TTL: 30 days           │  ← Auto-deleted after 30 days            │
│  │  Storage class: Standard│  ← Hot storage — accessed frequently     │
│  │  Versioning: ON         │  ← Keep previous versions for retry      │
│  └──────────┬──────────────┘                                           │
│             │ Triggers Cloud Function / Cloud Run on file upload        │
│             ▼                                                           │
│  ┌─────────────────────────┐                                           │
│  │  BUCKET 2: CLEAN        │                                           │
│  │  gtm-extracted-entities │  ← Extracted JSON entities stored here   │
│  │                         │                                           │
│  │  TTL: 90 days           │  ← Kept longer for audit trail           │
│  │  Storage class: Standard│  ← Still accessed by pipeline            │
│  │  Format: NDJSON         │  ← One JSON file per processed transcript│
│  └──────────┬──────────────┘                                           │
│             │ Loaded into BigQuery via Load Job                         │
│             ▼                                                           │
│  ┌─────────────────────────┐                                           │
│  │  BUCKET 3: ARCHIVE      │                                           │
│  │  gtm-archive            │  ← Long-term storage for compliance      │
│  │                         │                                           │
│  │  TTL: 7 years (legal)   │  ← Regulatory / audit retention         │
│  │  Storage class: Coldline│  ← Rarely accessed, very cheap           │
│  │  Encryption: CMEK       │  ← Customer-managed encryption keys      │
│  └─────────────────────────┘                                           │
└────────────────────────────────────────────────────────────────────────┘
```

### Bucket 1 — Raw Transcripts (`gtm-raw-transcripts`)

```
When a transcript arrives:
  1. Write raw text to: gs://gtm-raw-transcripts/{opportunity_id}/{uuid}.txt
  2. Cloud Storage triggers a Pub/Sub notification
  3. Pub/Sub message contains: bucket, file path, opportunity_id, timestamp
  4. Cloud Run picks up message and starts Layer 2 (Extraction)

File naming convention:
  gs://gtm-raw-transcripts/
    ├── OPP-001/
    │   ├── 2026-05-14_TXN-a1b2c3.txt   ← raw transcript
    │   └── 2026-05-14_TXN-d4e5f6.txt
    ├── OPP-002/
    │   └── 2026-05-15_TXN-g7h8i9.txt
    └── unlinked/                        ← transcripts without opportunity_id
        └── 2026-05-14_TXN-j0k1l2.txt

TTL policy: Files auto-deleted after 30 days
Why 30 days: Enough time for retry if processing fails
```

### Bucket 2 — Extracted Entities (`gtm-extracted-entities`)

```
After Gemini extraction succeeds:
  Write structured JSON to: gs://gtm-extracted-entities/{opportunity_id}/{uuid}.json

File contents example:
  {
    "transcript_id": "TXN-a1b2c3",
    "opportunity_id": "OPP-001",
    "extracted_at": "2026-05-14T07:15:00Z",
    "raw_file": "gs://gtm-raw-transcripts/OPP-001/2026-05-14_TXN-a1b2c3.txt",
    "entities": {
      "sentiment": "negative",
      "sentiment_score": -0.7,
      "risk_flags": ["budget freeze", "competitor pressure"],
      "intent": "delay",
      "urgency": "high",
      "action_items": ["Call CFO", "Send ROI doc"],
      "key_concerns": ["pricing", "timeline"],
      "forecast_impact": "negative",
      "summary": "Deal at risk due to budget freeze."
    }
  }

TTL policy: Files auto-deleted after 90 days
Why 90 days: Audit trail, re-load to BigQuery if needed, compliance window
```

### Bucket 3 — Archive (`gtm-archive`)

```
Purpose: Long-term storage for legal/compliance requirements
  - Raw transcripts moved here after Bucket 1 TTL expires
  - Extracted entities moved here after Bucket 2 TTL expires
  - Never deleted automatically

Storage class: Coldline (access < once per year)
Cost: ~$0.004/GB/month (vs $0.020/GB for Standard)
Encryption: CMEK (Customer-Managed Encryption Keys) for enterprise compliance
Access: Only authorized roles, audit logged
```

### Layer 1 GCP Services

| Service | Role | MVP | Scale |
|---------|------|-----|-------|
| Cloud Storage | Bucket 1, 2, 3 storage | ✅ Use now | ✅ Same |
| Cloud Storage Lifecycle | Auto-delete by TTL | ✅ Use now | ✅ Same |
| Cloud Pub/Sub | Trigger processing on file upload | ❌ Direct HTTP in MVP | ✅ Add at scale |
| Cloud Run | Receive ingestion requests | ✅ Use now (as backend) | ✅ Same, auto-scales |

---

## 5. Layer 2 — Extraction (AI Processing)

> **Purpose:** Read raw data from Bucket 1, send to Gemini AI, receive
> 9 structured entities, write result to Bucket 2.

### Extraction Flow

```
Cloud Run receives trigger (from Pub/Sub or direct HTTP)
        │
        ├─ Read raw transcript from Bucket 1
        │  gs://gtm-raw-transcripts/OPP-001/TXN-a1b2.txt
        │
        ├─ Build Gemini prompt (zero-shot entity extraction)
        │
        ├─ Call Gemini 2.5 Flash API
        │  → With retry on 429 (rate limit)
        │  → With retry on 503 (model overloaded)
        │  → With fallback chain: 2.5-flash → 2.5-flash-lite → 2.5-pro → 2.0-flash
        │
        ├─ Parse JSON response → 9 entities
        │
        └─ Write extracted JSON to Bucket 2
           gs://gtm-extracted-entities/OPP-001/TXN-a1b2.json
```

### Gemini AI — Future-Proof Design

```javascript
// Current implementation — model is an env variable:
const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

// When Gemini 3 launches:
// ONLY this env var changes: GEMINI_MODEL=gemini-3.0-flash
// Zero code changes required

// If request/response format changes in new model:
// Only extractSignals() function in gemini.js needs update
// All other layers (normalize, store, serve) stay identical
```

### Layer 2 GCP Services

| Service | Role | MVP | Scale |
|---------|------|-----|-------|
| Gemini 2.5 Flash | Entity extraction | ✅ Use now | ✅ Swap model via env var |
| Cloud Run | Run extraction job | ✅ Use now (as backend) | ✅ Same, auto-scales 0→N |
| Cloud Tasks (Phase 2) | Queue extraction jobs for rate limiting | ❌ Not yet | ✅ Add when volume grows |
| Vertex AI (Phase 3) | Fine-tuned extraction model | ❌ Not yet | ✅ Replace Gemini if needed |

---

## 6. Layer 3 — Normalization + Transform

> **Purpose:** Read extracted entities from Bucket 2, reshape to match
> BigQuery table schemas exactly, validate data types, generate IDs
> and timestamps, split into table-specific rows.

### Transform Operations

```
INPUT (from Bucket 2):                 OUTPUT (ready for BigQuery):
──────────────────────────────────     ────────────────────────────────────

entities.risk_flags[]          ───►    signals table rows (one per flag)
entities.urgency               ───►    signals.severity (renamed)
entities.sentiment_score       ───►    transcripts.sentiment_score
entities.risk_flags[]          ───►    transcripts.risk_flags[]
full transcript text           ───►    transcripts.content
opportunity_id from request    ───►    both tables (foreign key)

Generated fields:
  signal_id = UUID()
  transcript_id = UUID()
  extracted_at = now().toISOString()
  created_at = now().toISOString()
  speaker = 'seller' (Phase 1 hardcoded)

Dropped fields (Phase 1 — stored only in Bucket 2, not BigQuery):
  intent, action_items, key_concerns,
  forecast_impact, summary
```

### Validation Rules at Layer 3

```
Rule 1: sentiment_score must be between -1.0 and +1.0
  If out of range → clamp to -1 or +1, log warning

Rule 2: urgency must be "high", "medium", or "low"
  If invalid → default to "medium", log warning

Rule 3: risk_flags must be an array
  If null → use empty array [], skip signal row creation

Rule 4: transcript content must not be empty
  If empty → reject, return error to Layer 1

Rule 5: opportunity_id format if provided
  Must match pattern OPP-XXX or UUID
  If invalid → store as "unlinked"
```

### Layer 3 GCP Services

| Service | Role | MVP | Scale |
|---------|------|-----|-------|
| Cloud Run | Run normalization logic | ✅ Use now (in-process) | ✅ Same |
| Cloud Dataflow (Phase 3) | Streaming transforms at high volume | ❌ Not yet | ✅ Replace Cloud Run transforms |
| Data Catalog | Schema registry and metadata | ❌ Not yet | ✅ Add at scale |

---

## 7. Layer 4 — Analytical Storage (BigQuery)

> **Purpose:** Permanently store normalized rows in queryable tables.
> This is the source of truth for all intelligence surfaces.

### BigQuery Table Design

```
Dataset: gtm_intelligence  (location: US)
│
├── opportunities          ← CRM structured data
│   Partitioned by: close_date
│   Clustered by: stage, risk_score
│   Written by: seedBigQuery.js (MVP) / Salesforce sync (Scale)
│
├── signals                ← AI-extracted risk signals
│   Partitioned by: extracted_at (DATE)
│   Clustered by: severity, signal_type
│   Written by: Layer 4 insertRows() via Load Job
│
├── transcripts            ← Full conversation records
│   Partitioned by: created_at (DATE)
│   Clustered by: opportunity_id
│   Written by: Layer 4 insertRows() via Load Job
│
└── opportunity_features   ← Derived view for ML (Phase 2)
    Type: BigQuery VIEW (not a table)
    Joins: opportunities + signals + transcripts
    Used by: Data Science, ML models
```

### Write Path — Load Job Flow

```
Layer 3 normalized rows
        │
        ▼
bigquery.js: insertRows(tableName, rows)
        │
        ├─ Serialize rows as NDJSON
        │  { signal_id: "...", description: "budget freeze", ... }
        │  { signal_id: "...", description: "competitor pressure", ... }
        │
        ├─ Write to temp file: /tmp/bq_insert_signals_1715680000.ndjson
        │
        ├─ Submit BigQuery Load Job:
        │    sourceFormat: NEWLINE_DELIMITED_JSON
        │    writeDisposition: WRITE_APPEND
        │    location: US
        │
        ├─ Wait for Load Job to complete
        │
        ├─ Check job.status.errors
        │
        └─ Delete temp file (always, success or failure)
```

### Why Load Jobs Over Streaming

```
STREAMING INSERT             LOAD JOB (current)        DATAFLOW (scale)
────────────────             ──────────────────         ────────────────
Real-time rows               Batch via file             Streaming pipeline
Requires billing             FREE TIER ✅               Requires billing
~$0.01 per 200MB             Free up to 15TB/month      Billed per hour
Not suitable for MVP         Perfect for MVP             Scale option
```

### Layer 4 GCP Services

| Service | Role | MVP | Scale |
|---------|------|-----|-------|
| BigQuery | Analytical storage + queries | ✅ Use now | ✅ Same, scales infinitely |
| BigQuery Load Jobs | Free-tier data insertion | ✅ Use now | ✅ Same |
| BigQuery Streaming | Real-time insertion | ❌ Needs billing | ✅ Enable at scale |
| BigQuery ML | Train ML models with SQL | ❌ Phase 2 | ✅ Add for win probability |
| BigQuery Scheduled Queries | Auto-refresh derived tables | ❌ Not yet | ✅ Add for daily aggregations |
| Cloud Storage Bucket 2 | NDJSON source for Load Jobs | ✅ Use now | ✅ Same |

---

## 8. Layer 5 — Intelligence Serving

> **Purpose:** Expose BigQuery data to the frontend through a secure,
> scalable API. Handle AI-assisted queries. Surface intelligence across
> all application pages.

### Serving Architecture

```
React Frontend (Layer 5 Client)
        │
        │  HTTPS API calls
        ▼
Cloud Run — Node.js + Express API (Layer 5 Server)
        │
        ├── GET /api/dashboard/summary
        │     5 BigQuery queries → KPIs, charts, risk table
        │
        ├── POST /api/analyst/query
        │     Gemini NL→SQL → BigQuery execute → Gemini narrative
        │
        ├── GET /api/opportunities
        │     BigQuery SELECT with filters + ORDER BY risk_score DESC
        │
        ├── POST /api/signals/extract
        │     Gemini extract → Normalize → BigQuery store (full pipeline)
        │
        └── GET /api/notifications
              3 BigQuery rule queries → priority sort → alerts
```

### Scalability at Layer 5

```
MVP (current):
  Cloud Run — 1 instance
  Concurrency: 80 requests per instance (default)
  Max instances: 1
  Total capacity: ~80 concurrent users

Scale to 10K users:
  Cloud Run — auto-scale
  Concurrency: 80 per instance
  Max instances: 100
  Total capacity: ~8,000 concurrent requests

  Additional changes:
  - Add Cloud CDN in front of static frontend assets
  - Add Cloud Armor for DDoS protection
  - Add Cloud Load Balancer for multi-region
  - Add Redis / Memorystore for query result caching
```

### Layer 5 GCP Services

| Service | Role | MVP | Scale |
|---------|------|-----|-------|
| Cloud Run | Backend API hosting | ✅ Use now | ✅ Same, auto-scales 0→100 |
| Firebase Hosting | React frontend hosting | ✅ Use now | ✅ Same |
| Cloud CDN | Cache static assets globally | ❌ Not yet | ✅ Add at scale |
| Cloud Load Balancer | Multi-region traffic routing | ❌ Not yet | ✅ Add at scale |
| Memorystore (Redis) | Cache BigQuery query results | ❌ Not yet | ✅ Add at scale |
| Cloud Armor | DDoS and WAF protection | ❌ Not yet | ✅ Add at scale |
| Secret Manager | Store API keys securely | ❌ Env vars now | ✅ Migrate at scale |

---

## 9. Cloud Storage Bucket Design

### Complete Bucket Summary

| Bucket Name | Contents | TTL | Storage Class | Cost/GB/month | Access Pattern |
|------------|----------|-----|--------------|--------------|---------------|
| `gtm-raw-transcripts` | Raw transcript text files | 30 days | Standard | $0.020 | High — written + read frequently |
| `gtm-extracted-entities` | Extracted JSON entity files | 90 days | Standard | $0.020 | Medium — read by BigQuery Load Jobs |
| `gtm-archive` | Long-term raw + extracted files | 7 years | Coldline | $0.004 | Low — audit/compliance access only |

### Bucket Lifecycle Rules (GCP Configuration)

**Bucket 1 (`gtm-raw-transcripts`) lifecycle:**
```json
{
  "lifecycle": {
    "rule": [
      {
        "action": { "type": "SetStorageClass", "storageClass": "NEARLINE" },
        "condition": { "age": 7 }
      },
      {
        "action": { "type": "Delete" },
        "condition": { "age": 30 }
      }
    ]
  }
}
```

**Bucket 2 (`gtm-extracted-entities`) lifecycle:**
```json
{
  "lifecycle": {
    "rule": [
      {
        "action": { "type": "SetStorageClass", "storageClass": "NEARLINE" },
        "condition": { "age": 30 }
      },
      {
        "action": { "type": "SetStorageClass", "storageClass": "COLDLINE" },
        "condition": { "age": 60 }
      },
      {
        "action": { "type": "Delete" },
        "condition": { "age": 90 }
      }
    ]
  }
}
```

### Folder Structure Inside Buckets

```
gs://gtm-raw-transcripts/
  {opportunity_id}/
    {YYYY-MM-DD}_{transcript_id}.txt
  unlinked/
    {YYYY-MM-DD}_{transcript_id}.txt

gs://gtm-extracted-entities/
  {opportunity_id}/
    {YYYY-MM-DD}_{transcript_id}.json
  unlinked/
    {YYYY-MM-DD}_{transcript_id}.json

gs://gtm-archive/
  raw/{year}/{month}/
    {opportunity_id}_{transcript_id}.txt
  extracted/{year}/{month}/
    {opportunity_id}_{transcript_id}.json
```

---

## 10. Scalability Plan — MVP to 10K Users

### What Changes at Each Scale Level

```
SCALE LEVEL        USERS         CHANGES NEEDED
─────────────────────────────────────────────────────────────────────────────
MVP (now)          < 100         Current architecture. Direct HTTP.
                                 Cloud Run single instance. Load Jobs.

Early growth       100 – 1,000   Add Pub/Sub for async processing.
                                 Add Cloud Storage buckets (Bucket 1, 2, 3).
                                 Enable BigQuery partitioning + clustering.

Medium scale       1,000 – 5,000 Add Cloud Tasks for job queuing.
                                 Add Memorystore (Redis) for API caching.
                                 Enable Cloud CDN for frontend.
                                 Switch to BigQuery Streaming Inserts.

High scale         5,000 – 10K+  Add Cloud Load Balancer.
                                 Add Cloud Armor (DDoS).
                                 Multi-region Cloud Run deployment.
                                 BigQuery BI Engine for sub-second queries.
                                 Consider Dataflow for streaming transforms.
```

### Scaling Each Layer

| Layer | Current Bottleneck | Scale Solution |
|-------|------------------|----------------|
| Layer 0 (Collect) | Manual UI paste only | Add Pub/Sub + webhook receivers |
| Layer 1 (Ingest) | Direct HTTP, no buffer | Add Pub/Sub as ingestion buffer |
| Layer 2 (Extract) | Gemini rate limits | Add Cloud Tasks queue + batch processing |
| Layer 3 (Normalize) | In-process, single-threaded | Add Cloud Dataflow for streaming transforms |
| Layer 4 (Store) | Load Jobs (batch, ~30s delay) | Switch to BigQuery Streaming at scale |
| Layer 5 (Serve) | Single Cloud Run instance | Auto-scale Cloud Run + CDN + caching |

### Service Swap Matrix (Future-Proof Choices)

| Current Service | Swap Trigger | Replace With | Code Change Required |
|----------------|-------------|-------------|---------------------|
| Gemini 2.5 Flash | New model launches | Gemini 3.0 / newer | Change 1 env var: `GEMINI_MODEL` |
| BigQuery Load Jobs | Need real-time inserts | BigQuery Streaming API | Change `insertRows()` function only |
| Cloud Run (manual) | Traffic exceeds 1K RPS | Cloud Run + LB | Add LB config, no app code change |
| Direct HTTP ingest | Need async processing | Pub/Sub + Cloud Run | Add Pub/Sub consumer, keep same logic |
| Manual seed script | Need live CRM data | Salesforce → Pub/Sub | Add new Layer 0 source, others unchanged |

---

## 11. Future-Proof Service Design

### The Principle (From Sanket's Discussion)

> "When you move from service X to service Y, there won't be much change.
> Only the environment variable will change. The rest stays the same."

### How It's Applied in This Architecture

**Gemini Model Swap:**
```javascript
// In backend/.env:
GEMINI_MODEL=gemini-2.5-flash   ← today
GEMINI_MODEL=gemini-3.0-flash   ← tomorrow (just change this line)

// In gemini.js:
const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
// Model is referenced only here — one place to update
```

**BigQuery Insert Method Swap:**
```javascript
// MVP — Load Jobs (free tier):
async function insertRows(tableName, rows) {
  // write NDJSON → Load Job → delete file
}

// Scale — Streaming (when billing enabled):
async function insertRows(tableName, rows) {
  await bigquery.dataset(DATASET).table(tableName).insert(rows);
}
// Only this function changes — all callers stay identical
```

**Bucket-Based Processing (retry-safe):**
```
If Gemini extraction fails:
  Raw file still exists in Bucket 1 (TTL 30 days)
  Reprocess from Bucket 1 at any time
  No data loss, no need to ask user to paste again
```

---

## 12. Draw.io Flow Diagram Guide

> Sanket requested: use draw.io / diagrams.net for the architecture diagram.
> Link: https://app.diagrams.net

### How to Recreate This in Draw.io

**Shape guide:**
- Rectangles = Processing steps
- Cylinders = Storage (Cloud Storage buckets, BigQuery)
- Diamonds = Decision points (if opportunity_id present?)
- Arrows = Data flow direction
- Color code by layer:
  - Layer 0 = Grey (#9E9E9E)
  - Layer 1 = Blue (#1565C0)
  - Layer 2 = Purple (#6A1B9A)
  - Layer 3 = Teal (#00695C)
  - Layer 4 = Green (#1B5E20)
  - Layer 5 = Orange (#E65100)

**Nodes to draw (left to right):**
```
[User / Zoom / CRM]
    │
    ▼
[LAYER 0: Raw Input]
    │
    ▼
[Bucket 1: gtm-raw-transcripts] ──TTL 30d──► [Archive Bucket 3]
    │
    ▼ (Cloud Function trigger)
[LAYER 2: Gemini AI Extraction]
    │
    ├──► [Success] ──► [Bucket 2: gtm-extracted-entities] ──TTL 90d──► [Archive]
    │                       │
    │                       ▼ (Load Job trigger)
    │               [LAYER 3: Normalize + Transform]
    │                       │
    │                       ▼
    │               [LAYER 4: BigQuery]
    │               signals | transcripts | opportunities
    │                       │
    │                       ▼
    │               [LAYER 5: Cloud Run API]
    │               /api/signals /api/dashboard etc.
    │                       │
    │                       ▼
    │               [React Frontend Dashboard]
    │
    └──► [Failure] ──► [Dead Letter Queue / Pub/Sub] ──► [Retry]
```

---

## 13. GCP Services Map — All Layers

| GCP Service | Layer | MVP | Scale | Monthly Cost Estimate |
|-------------|-------|-----|-------|----------------------|
| Cloud Storage (3 buckets) | 1 | ✅ | ✅ | ~$0.50 (10GB) |
| Cloud Storage Lifecycle | 1 | ✅ | ✅ | Free |
| Pub/Sub | 0, 1 | ❌ | ✅ | ~$0.04 per 1M messages |
| Cloud Run (backend) | 5 | ✅ | ✅ | Free tier: 2M req/month |
| Cloud Run (processors) | 2, 3 | ❌ | ✅ | ~$0.00002 per vCPU-second |
| Cloud Tasks | 2 | ❌ | ✅ | ~$0.40 per 1M tasks |
| BigQuery Storage | 4 | ✅ | ✅ | Free: 10GB, then $0.02/GB |
| BigQuery Queries | 4, 5 | ✅ | ✅ | Free: 1TB/month |
| BigQuery Load Jobs | 4 | ✅ | ✅ | Free |
| BigQuery Streaming | 4 | ❌ | ✅ | $0.01 per 200MB |
| BigQuery ML | 4 | ❌ | ✅ | $250/TB processed |
| Gemini API (AI Studio) | 2 | ✅ | ✅ | Free tier then pay-per-use |
| Vertex AI | 2 | ❌ | ✅ | ~$0.0025/1K input chars |
| Firebase Hosting | 5 | ✅ | ✅ | Free: 10GB/month |
| Cloud CDN | 5 | ❌ | ✅ | $0.02/GB |
| Memorystore (Redis) | 5 | ❌ | ✅ | ~$35/month (1GB) |
| Cloud Armor | 5 | ❌ | ✅ | $5/policy + $1/M requests |
| Secret Manager | All | ❌ | ✅ | $0.06/secret/month |

---

*GTM Intelligence Platform — Deep Architecture (6 Layers)*
*Based on Manager Review with Sanket Maheshwari | May 2026*
*Next step: Recreate as Draw.io diagram at https://app.diagrams.net*
