# Phase 1 — Data Pipeline Stages
## GTM Intelligence Platform

> **Document Type:** Data Pipeline Design
> **Pipeline Stages:** Ingest → Extract → Normalize → Store
> **Audience:** Project Manager, Data Engineer, Stakeholder
> **GCP Project:** `transporthub-e8f99`
> **BigQuery Dataset:** `gtm_intelligence`
> **Date:** May 2026

---

## Overview — The 4 Pipeline Stages

Every piece of data in this platform travels through exactly four stages
before it becomes a queryable, actionable business insight.

```
┌───────────────────────────────────────────────────────────────────────────┐
│                    DATA PIPELINE — 4 STAGES                               │
│                                                                           │
│  ┌──────────┐    ┌──────────┐    ┌───────────┐    ┌──────────┐          │
│  │          │    │          │    │           │    │          │          │
│  │  INGEST  │───►│ EXTRACT  │───►│ NORMALIZE │───►│  STORE   │          │
│  │          │    │          │    │           │    │          │          │
│  │ Raw data │    │ AI reads │    │ Clean &   │    │ BigQuery │          │
│  │ enters   │    │ text &   │    │ shape the │    │ tables   │          │
│  │ system   │    │ pulls    │    │ data for  │    │ ready to │          │
│  │          │    │ entities │    │ storage   │    │ query    │          │
│  └──────────┘    └──────────┘    └───────────┘    └──────────┘          │
│                                                                           │
│  Stage 1         Stage 2         Stage 3           Stage 4               │
│  Entry point     Gemini AI       sanitizeRow()     BigQuery              │
│  of all data     extraction      + row shaping     insertRows()          │
│                                                                           │
└───────────────────────────────────────────────────────────────────────────┘
```

This pipeline runs in **two modes** depending on the data type:

| Mode | Input | Stages |
|------|-------|--------|
| **Dark Data Mode** | Raw conversation transcript | Ingest → Extract → Normalize → Store |
| **CRM Data Mode** | Structured deal records | Ingest → (skip extract) → Normalize → Store |

---

## Stage 1 — INGEST

> **Definition:** The point where raw data first enters the system.
> No transformation happens here. Data arrives exactly as the source provides it.

### What Happens at This Stage

Ingestion is the **front door** of the pipeline. The system accepts data in its
original, unprocessed form. For our platform, ingestion happens in two ways:

---

### Ingestion Path A — Dark Data (Unstructured Text)

**Source:** User pastes a raw conversation transcript into the Dark Data page.

**What arrives:**
```
"Customer said the budget has been frozen by the CFO and they won't
 be able to move forward until Q3. They are also talking to a
 competitor who has offered a 20% discount. The team seems really
 concerned about the timeline and pricing..."
```

**Where in code:** `frontend/src/pages/Transcripts.tsx`

```
User pastes text into textarea
User optionally enters Opportunity ID: "OPP-001"
User clicks "Extract AI Signals"

Frontend fires:
POST /api/signals/extract
Body: {
  "transcript": "Customer said the budget has been frozen...",
  "opportunity_id": "OPP-001"
}
```

**What is validated at ingestion:**
- Is `transcript` present? If not → reject with 400 error
- Is `transcript` non-empty? If not → frontend blocks submission
- `opportunity_id` is optional — pipeline continues without it

**Data state at end of Stage 1:**
```
Raw unstructured string — unprocessed, unanalyzed, unstored
"Customer said the budget has been frozen by the CFO..."
```

---

### Ingestion Path B — CRM Data (Structured Records)

**Source:** Seed script loads pre-structured deal data into BigQuery.

**What arrives:**
```javascript
{
  opportunity_id:       'OPP-001',
  account_name:         'Acme Corp',
  deal_value:           250000,
  stage:                'Proposal',
  close_date:           '2026-06-15',
  last_activity_date:   '2026-04-10',
  forecast_category:    'Commit',
  risk_score:           0.82
}
```

**Where in code:** `backend/src/scripts/seedBigQuery.js`

```javascript
// Ingest step: data arrives as JS object array
const sampleOpportunities = [
  { opportunity_id: 'OPP-001', account_name: 'Acme Corp',
    deal_value: 250000, stage: 'Proposal', ... },
  ...
];
// Moves directly to Normalize → Store (no AI extraction needed)
```

**Data state at end of Stage 1:**
```
Structured JS object — ready for normalization, no extraction needed
{ opportunity_id: 'OPP-001', deal_value: 250000, risk_score: 0.82, ... }
```

---

### Stage 1 Summary

| Property | Dark Data Path | CRM Data Path |
|----------|---------------|---------------|
| **Input format** | Plain text (unstructured) | JS object (structured) |
| **Source** | User paste via UI | Seed script / future API |
| **Validation** | transcript must be present | Schema fields must match |
| **Next stage** | Extract (Stage 2) | Normalize (Stage 3) |
| **File responsible** | `Transcripts.tsx`, `signals.js` | `seedBigQuery.js` |

---

## Stage 2 — EXTRACT

> **Definition:** Pull specific, named business entities out of the raw
> unstructured text. Convert unreadable prose into a structured data object.
>
> **This stage only applies to Dark Data (unstructured text).**
> CRM structured data skips directly to Stage 3.

### What Happens at This Stage

The raw transcript text is sent to **Gemini 2.5 Flash AI** with a precise
instruction: read the conversation as a sales intelligence expert and return
exactly 9 named entities in JSON format.

This is called **Zero-Shot Entity Extraction** — no examples or training data
needed. Gemini understands sales language out of the box.

**Where in code:** `backend/src/services/gemini.js` → `extractSignals()`

---

### The Extraction Prompt (Actual)

```
"You are a sales intelligence AI. Analyze this seller-customer
 conversation and extract structured business signals.

Conversation:
"[RAW TRANSCRIPT TEXT]"

Return a JSON object with these fields:
{
  "sentiment": "positive" | "negative" | "neutral",
  "sentiment_score": number between -1 and 1,
  "risk_flags": array of strings describing detected risks,
  "intent": "buy" | "delay" | "cancel" | "evaluate" | "unknown",
  "action_items": array of recommended follow-up actions,
  "forecast_impact": "positive" | "negative" | "neutral",
  "key_concerns": array of strings,
  "urgency": "high" | "medium" | "low",
  "summary": one sentence business summary
}

Return only valid JSON, no explanation."
```

---

### What Gemini Returns (Raw API Response)

```
```json
{
  "sentiment": "negative",
  "sentiment_score": -0.7,
  "risk_flags": ["budget freeze", "competitor pressure", "timeline concern"],
  "intent": "delay",
  "action_items": ["Schedule CFO call", "Send competitive comparison doc"],
  "forecast_impact": "negative",
  "key_concerns": ["pricing", "timeline", "budget"],
  "urgency": "high",
  "summary": "Deal at risk due to budget freeze and competitor pressure."
}
```
```

---

### Post-Extraction Cleanup (End of Stage 2)

```javascript
// In gemini.js — after API call:
const text = await callGemini(prompt);

// Strip markdown code fences Gemini sometimes adds
const json = text
  .replace(/```json\n?/gi, '')
  .replace(/```\n?/gi, '')
  .trim();

// Parse into JS object
return JSON.parse(json);
```

**What happens if JSON is malformed?**
`JSON.parse()` throws an error → caught by the route handler → 500 error
returned to frontend with the error message.

---

### The 9 Extracted Entities

| Entity | Type | Raw Value | Business Meaning |
|--------|------|-----------|-----------------|
| `sentiment` | Enum | `"negative"` | Overall tone of conversation |
| `sentiment_score` | Float | `-0.7` | Strength: -1.0 (worst) to +1.0 (best) |
| `risk_flags` | String[] | `["budget freeze", "competitor"]` | Specific risks detected in text |
| `intent` | Enum | `"delay"` | What customer plans to do next |
| `action_items` | String[] | `["Call CFO", "Send doc"]` | AI-recommended next steps |
| `forecast_impact` | Enum | `"negative"` | Effect on quarterly forecast |
| `key_concerns` | String[] | `["pricing", "timeline"]` | What customer is worried about |
| `urgency` | Enum | `"high"` | How urgently deal needs attention |
| `summary` | Text | `"Deal at risk..."` | One-sentence business summary |

**Data state at end of Stage 2:**
```javascript
// Structured JS object — all entities extracted, not yet shaped for storage
{
  sentiment: "negative",
  sentiment_score: -0.7,
  risk_flags: ["budget freeze", "competitor pressure"],
  intent: "delay",
  urgency: "high",
  ...
}
```

---

### Stage 2 Summary

| Property | Value |
|----------|-------|
| **Input** | Raw transcript string |
| **Tool** | Gemini 2.5 Flash (via Google Gen AI SDK v1 API) |
| **Method** | Zero-Shot Prompt-Based Extraction |
| **Output** | Structured JS object with 9 named entities |
| **Error handling** | JSON parse failure → 500 returned to user |
| **Retry logic** | callGemini() retries 3× on 429 (rate limit) and 503 (overload) |
| **Fallback models** | 2.5-flash → 2.5-flash-lite → 2.5-pro → 2.0-flash |
| **File responsible** | `backend/src/services/gemini.js` |

---

## Stage 3 — NORMALIZE

> **Definition:** Shape, clean, and restructure the extracted data to match
> the exact schema of BigQuery tables. Resolve type mismatches. Assign
> system-generated fields (IDs, timestamps). Split one entity object into
> multiple table-ready rows.

### What Happens at This Stage

After extraction, the data is a single JS object with 9 fields. BigQuery
has two separate tables — `signals` and `transcripts` — each with their
own schema. Normalization transforms the extracted object into rows that
exactly match each table's column structure.

There are **two normalization sub-steps:**

---

### Sub-Step 3A — Normalize for the `signals` Table

**Rule:** Each `risk_flag` string becomes one row in the `signals` table.
All flags from the same transcript share the same `urgency` (severity).

**Where in code:** `backend/src/routes/signals.js`

```javascript
// Extracted object has:
// risk_flags: ["budget freeze", "competitor pressure"]
// urgency: "high"

// Normalization: flatten array → one row per flag
const rows = signals.risk_flags.map((flag) => ({
  signal_id:      uuidv4(),           // generated unique ID
  opportunity_id: opportunity_id,     // from request body
  signal_type:    'risk',             // hardcoded category
  description:    flag,               // one flag per row
  severity:       signals.urgency,    // urgency → severity field
  extracted_at:   new Date().toISOString(),  // current timestamp
}));
```

**Normalization transformations applied:**
- `risk_flags[]` array → flattened to individual rows (1 array → N rows)
- `urgency` field renamed to `severity` (schema alignment)
- `signal_type` assigned as `'risk'` (business categorization)
- `signal_id` generated as UUID (primary key generation)
- `extracted_at` set to current ISO timestamp

**Before normalization:**
```javascript
{ risk_flags: ["budget freeze", "competitor pressure"], urgency: "high" }
```

**After normalization — 2 separate rows ready for BigQuery:**
```javascript
[
  {
    signal_id:      "a1b2c3d4-...",
    opportunity_id: "OPP-001",
    signal_type:    "risk",
    description:    "budget freeze",
    severity:       "high",
    extracted_at:   "2026-05-14T07:15:00.000Z"
  },
  {
    signal_id:      "e5f6g7h8-...",
    opportunity_id: "OPP-001",
    signal_type:    "risk",
    description:    "competitor pressure",
    severity:       "high",
    extracted_at:   "2026-05-14T07:15:00.000Z"
  }
]
```

---

### Sub-Step 3B — Normalize for the `transcripts` Table

**Rule:** The full transcript + selected entities become one row in `transcripts`.
Only `sentiment_score` and `risk_flags` are stored from the 9 extracted entities.

**Where in code:** `backend/src/routes/signals.js`

```javascript
await insertRows('transcripts', [
  {
    transcript_id:   uuidv4(),                  // generated unique ID
    opportunity_id:  opportunity_id,            // from request body
    speaker:         'seller',                  // hardcoded (Phase 1)
    content:         transcript,                // full raw text
    sentiment_score: signals.sentiment_score,   // float -1.0 to 1.0
    risk_flags:      signals.risk_flags,        // array stored as-is
    created_at:      new Date().toISOString(),  // current timestamp
  },
]);
```

**Normalization transformations applied:**
- `transcript_id` generated as UUID (primary key)
- `speaker` hardcoded as `'seller'` (Phase 1 simplification)
- Only `sentiment_score` and `risk_flags` saved (7 other entities dropped)
- `created_at` set to current ISO timestamp
- `content` = full raw transcript text preserved

**Before normalization:**
```javascript
// 9 extracted entities + original transcript text
{
  transcript: "Customer said budget is frozen...",  // original text
  sentiment_score: -0.7,
  risk_flags: ["budget freeze", "competitor pressure"],
  intent: "delay",                // NOT stored in Phase 1
  urgency: "high",                // NOT stored here (used as severity in signals)
  action_items: [...],            // NOT stored in Phase 1
  key_concerns: [...],            // NOT stored in Phase 1
  ...
}
```

**After normalization — 1 row ready for BigQuery transcripts table:**
```javascript
{
  transcript_id:   "i9j0k1l2-...",
  opportunity_id:  "OPP-001",
  speaker:         "seller",
  content:         "Customer said budget is frozen...",
  sentiment_score: -0.7,
  risk_flags:      ["budget freeze", "competitor pressure"],
  created_at:      "2026-05-14T07:15:00.000Z"
}
```

---

### Sub-Step 3C — BigQuery Response Normalization (on READ)

When data is **read back** from BigQuery (all queries), BigQuery wraps
certain data types in `{value: "..."}` wrapper objects. These must be
normalized before sending to the frontend.

**Where in code:** `backend/src/services/bigquery.js` → `sanitizeRow()`

```javascript
function sanitizeRow(obj) {
  if (obj === null || obj === undefined) return obj;

  // Unwrap BigQuery's type-safety wrappers
  if (typeof obj === 'object' && Object.keys(obj).length === 1 && 'value' in obj) {
    const v = obj.value;
    // Convert numeric strings to actual numbers
    if (typeof v === 'string' && v !== '' && !isNaN(Number(v))) return Number(v);
    return v;
  }

  // Recurse into arrays and nested objects
  if (Array.isArray(obj)) return obj.map(sanitizeRow);
  if (typeof obj === 'object') {
    const result = {};
    for (const key of Object.keys(obj)) result[key] = sanitizeRow(obj[key]);
    return result;
  }
  return obj;
}
```

**Before sanitizeRow (BigQuery raw response):**
```javascript
{
  deal_value:    { value: "250000" },   // string-wrapped float
  risk_score:    { value: "0.82" },     // string-wrapped float
  close_date:    { value: "2026-06-15" },
  created_at:    { value: "2026-05-14T07:15:00Z" }
}
```

**After sanitizeRow (normalized for frontend):**
```javascript
{
  deal_value:   250000,           // real number
  risk_score:   0.82,             // real number
  close_date:   "2026-06-15",     // plain string
  created_at:   "2026-05-14T07:15:00Z"
}
```

---

### Stage 3 Summary

| Sub-Step | Input | Output | File |
|----------|-------|--------|------|
| **3A — signals rows** | Extracted object with `risk_flags[]` | N rows (one per flag) shaped for signals table | `signals.js` |
| **3B — transcripts row** | Extracted object + raw text | 1 row shaped for transcripts table | `signals.js` |
| **3C — read sanitize** | BigQuery raw query response | Plain JS primitives (no `{value:}` wrappers) | `bigquery.js` |

**Normalization rules applied across all sub-steps:**
- Array flattening (`risk_flags[]` → individual rows)
- Field renaming (`urgency` → `severity`)
- Type coercion (string "250000" → number 250000)
- ID generation (UUID for every new row)
- Timestamp stamping (`new Date().toISOString()`)
- Field selection (7 of 9 entities dropped in Phase 1)

---

## Stage 4 — STORE

> **Definition:** Write the normalized, schema-compliant rows into BigQuery
> tables permanently. Data is now queryable, joinable, and available to all
> application surfaces.

### What Happens at This Stage

Normalized rows are written to BigQuery using **Load Jobs** — the free-tier
compatible insert method. A temporary NDJSON file is written locally, uploaded
to BigQuery as a batch, then deleted.

**Where in code:** `backend/src/services/bigquery.js` → `insertRows()`

---

### How insertRows() Works (Step by Step)

```javascript
async function insertRows(tableName, rows) {

  // Step 1: Write rows to a temp NDJSON file
  // Each row becomes one line of JSON
  const tmpFile = path.join(os.tmpdir(),
    `bq_insert_${tableName}_${Date.now()}.ndjson`
  );

  const ndjson = rows.map((r) => JSON.stringify(r)).join('\n');
  fs.writeFileSync(tmpFile, ndjson, 'utf8');

  // Temp file contents (signals example):
  // {"signal_id":"a1b2...","opportunity_id":"OPP-001","description":"budget freeze","severity":"high","extracted_at":"..."}
  // {"signal_id":"e5f6...","opportunity_id":"OPP-001","description":"competitor pressure","severity":"high","extracted_at":"..."}

  try {
    // Step 2: Submit Load Job to BigQuery
    const [job] = await bigquery.dataset(DATASET).table(tableName).load(tmpFile, {
      sourceFormat:     'NEWLINE_DELIMITED_JSON',  // file format
      autodetect:       false,                     // use existing table schema
      writeDisposition: 'WRITE_APPEND',            // add to existing rows (not replace)
      location:         'US',                      // BigQuery dataset region
    });

    // Step 3: Check for errors in the Load Job result
    const errors = job.status.errors;
    if (errors && errors.length > 0) {
      throw new Error(errors.map((e) => e.message).join('; '));
    }
    // Load Job succeeded — rows are now in BigQuery

  } finally {
    // Step 4: Always delete the temp file (success or failure)
    fs.unlinkSync(tmpFile);
  }
}
```

---

### Why Load Jobs (Not Streaming Inserts)

| Method | Free Tier? | How it works |
|--------|-----------|-------------|
| **Streaming Insert** (`table.insert()`) | ❌ NO — blocked | Sends rows directly via API in real time |
| **Load Job** (`table.load()`) | ✅ YES — free | Writes NDJSON file → uploads → BigQuery loads batch |
| **DML INSERT SQL** | ❌ NO — blocked | SQL `INSERT INTO` statement via query API |

**We use Load Jobs because BigQuery streaming and DML require billing enabled.**
Load Jobs are free up to 15 TB loaded per month.

---

### What Gets Stored — Final State in BigQuery

#### After processing one transcript for OPP-001:

**`gtm_intelligence.signals` table — 2 new rows added:**

| signal_id | opportunity_id | signal_type | description | severity | extracted_at |
|-----------|---------------|------------|-------------|----------|-------------|
| a1b2c3... | OPP-001 | risk | budget freeze | high | 2026-05-14T07:15:00Z |
| e5f6g7... | OPP-001 | risk | competitor pressure | high | 2026-05-14T07:15:00Z |

**`gtm_intelligence.transcripts` table — 1 new row added:**

| transcript_id | opportunity_id | speaker | content | sentiment_score | risk_flags | created_at |
|--------------|---------------|---------|---------|----------------|------------|-----------|
| i9j0k1... | OPP-001 | seller | Customer said budget... | -0.7 | [budget freeze, competitor...] | 2026-05-14T07:15:00Z |

---

### Stage 4 Summary

| Property | Value |
|----------|-------|
| **Input** | Normalized rows (schema-matched JS objects) |
| **Method** | BigQuery Load Job via NDJSON temp file |
| **Write mode** | WRITE_APPEND (adds to existing data, never replaces) |
| **Free tier** | Yes — no billing required |
| **Temp file** | Written to OS temp dir, deleted after upload |
| **Error handling** | Load Job errors surfaced and thrown |
| **File responsible** | `backend/src/services/bigquery.js` |

---

## Complete Pipeline — End to End

```
══════════════════════════════════════════════════════════════════════════
STAGE 1: INGEST
══════════════════════════════════════════════════════════════════════════

  User pastes transcript text into Dark Data page (Transcripts.tsx)
  Frontend sends POST /api/signals/extract { transcript, opportunity_id }
  signals.js receives raw text — validates transcript is present

  Raw data state:
  "Customer said budget is frozen, CFO reviewing until Q3.
   Competitor offered 20% discount. Team hesitant..."

                              │
                              ▼
══════════════════════════════════════════════════════════════════════════
STAGE 2: EXTRACT
══════════════════════════════════════════════════════════════════════════

  signals.js calls gemini.js → extractSignals(transcript)
  Gemini 2.5 Flash reads conversation as sales intelligence expert
  Strips code fences → JSON.parse() → returns structured object

  Extracted state:
  {
    sentiment:        "negative",
    sentiment_score:  -0.7,
    risk_flags:       ["budget freeze", "competitor pressure"],
    intent:           "delay",
    urgency:          "high",
    forecast_impact:  "negative",
    key_concerns:     ["pricing", "timeline"],
    action_items:     ["Call CFO", "Send comparison doc"],
    summary:          "Deal at risk due to budget freeze."
  }

                              │
                              ▼
══════════════════════════════════════════════════════════════════════════
STAGE 3: NORMALIZE
══════════════════════════════════════════════════════════════════════════

  Sub-step 3A — Shape for signals table:
    risk_flags[] array flattened → 2 individual signal rows
    urgency renamed to severity
    signal_id (UUID), signal_type ('risk'), extracted_at (now) added

  Sub-step 3B — Shape for transcripts table:
    1 row built: transcript_id (UUID), speaker ('seller'),
    content (full text), sentiment_score, risk_flags, created_at (now)
    7 of 9 entities intentionally dropped (Phase 1 scope)

  Normalized state — signals (2 rows):
  { signal_id: "a1b2...", description: "budget freeze", severity: "high", ... }
  { signal_id: "e5f6...", description: "competitor pressure", severity: "high", ... }

  Normalized state — transcripts (1 row):
  { transcript_id: "i9j0...", sentiment_score: -0.7,
    risk_flags: ["budget freeze", "competitor pressure"], ... }

                              │
                              ▼
══════════════════════════════════════════════════════════════════════════
STAGE 4: STORE
══════════════════════════════════════════════════════════════════════════

  bigquery.js → insertRows('signals', rows)
    Write 2 rows as NDJSON to temp file
    Submit BigQuery Load Job
    Delete temp file

  bigquery.js → insertRows('transcripts', rows)
    Write 1 row as NDJSON to temp file
    Submit BigQuery Load Job
    Delete temp file

  Final stored state in BigQuery:
  gtm_intelligence.signals     ← 2 new rows permanently stored
  gtm_intelligence.transcripts ← 1 new row permanently stored

  Now queryable by:
  - Risk Monitor (reads signals by severity)
  - Notifications (reads inactive/high-risk deals)
  - Dashboard sentiment trend (reads transcripts by week)
  - Super Analyst (any SQL query via Gemini)

══════════════════════════════════════════════════════════════════════════
```

---

## Pipeline Stages — Quick Reference Card

| Stage | Name | What It Does | Input | Output | File |
|-------|------|-------------|-------|--------|------|
| 1 | **INGEST** | Accept raw data into system | UI paste / seed script | Raw string or JS object | `Transcripts.tsx`, `signals.js`, `seedBigQuery.js` |
| 2 | **EXTRACT** | Pull named entities from unstructured text | Raw transcript string | Structured 9-field JS object | `gemini.js → extractSignals()` |
| 3 | **NORMALIZE** | Reshape extracted data to match BigQuery schema | Extracted 9-field object | Multiple table-ready rows + sanitized read responses | `signals.js`, `bigquery.js → sanitizeRow()` |
| 4 | **STORE** | Write normalized rows into BigQuery permanently | Schema-matched rows | Rows in BigQuery tables, queryable | `bigquery.js → insertRows()` |

---

## Error Handling at Each Stage

| Stage | Possible Error | What Happens |
|-------|---------------|-------------|
| **INGEST** | transcript missing from request body | 400 Bad Request returned immediately |
| **INGEST** | Frontend blocks empty submission | Button disabled until textarea has text |
| **EXTRACT** | Gemini rate limit (429) | Auto-retry up to 3× with exact delay from error response |
| **EXTRACT** | Gemini model overloaded (503) | Auto-retry 3× then fall through to next fallback model |
| **EXTRACT** | Gemini returns malformed JSON | JSON.parse throws → 500 error returned to user |
| **NORMALIZE** | `risk_flags` is empty array | `rows` array is empty → `insertRows` skips (no signals written) |
| **STORE** | BigQuery Load Job fails | Error thrown, caught by route handler, 500 returned |
| **READ** | BigQuery returns `{value:...}` objects | `sanitizeRow()` unwraps automatically on every query |

---

*GTM Intelligence Platform — Phase 1 Data Pipeline Stages*
*Ingest → Extract → Normalize → Store*
*GCP Project: transporthub-e8f99 | May 2026*
