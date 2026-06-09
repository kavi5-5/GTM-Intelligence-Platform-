# End-to-End Pipeline Architecture & Entity Extraction
## GTM Intelligence Platform — Technical Deep Dive

> **Project:** Enterprise GTM Intelligence Platform
> **GCP Project:** `transporthub-e8f99`
> **BigQuery Dataset:** `gtm_intelligence`
> **AI Model:** Gemini 2.5 Flash (with fallbacks)
> **Last Updated:** May 2026

---

## Table of Contents

1. [What is a Pipeline in This Project](#1-what-is-a-pipeline-in-this-project)
2. [End-to-End Pipeline Architecture](#2-end-to-end-pipeline-architecture)
   - 2A. Structured Query Pipeline (Super Analyst)
   - 2B. Dark Data Pipeline (Transcripts)
   - 2C. Dashboard Read Pipeline
3. [Where Every File Fits](#3-where-every-file-fits)
4. [Entity Extraction — Full Breakdown](#4-entity-extraction--full-breakdown)
   - 4A. What is Entity Extraction
   - 4B. The Extraction Prompt (Actual Code)
   - 4C. Entity Types Extracted
   - 4D. How Each Entity is Used After Extraction
5. [How Data is Sorted in Every Table](#5-how-data-is-sorted-in-every-table)
6. [Data Flow Diagrams](#6-data-flow-diagrams)
7. [What is Missing / What Can Be Improved](#7-what-is-missing--what-can-be-improved)
8. [Glossary](#8-glossary)

---

## 1. What is a Pipeline in This Project

A **pipeline** is the complete journey data takes from the moment a user does something
(types a question, pastes a transcript) to the moment a result appears on screen and
is stored in BigQuery.

This project has **two active pipelines** and **one read pipeline**:

| Pipeline | Trigger | What it does |
|----------|---------|--------------|
| **Structured Query** | User types a question in Super Analyst | NL → AI → SQL → BigQuery → AI Narrative → Screen |
| **Dark Data** | User pastes a transcript in Dark Data page | Raw Text → AI Extraction → JSON → BigQuery → Screen |
| **Dashboard Read** | Page loads | 5 SQL queries → BigQuery → KPI cards + charts |

---

## 2. End-to-End Pipeline Architecture

---

### 2A. Structured Query Pipeline (Super Analyst)

This pipeline converts a plain English question into live BigQuery data using Gemini AI.

```
┌─────────────────────────────────────────────────────────────────────────┐
│  STEP 1 — USER INPUT                                                    │
│  File: frontend/src/pages/SuperAnalyst.tsx                              │
│                                                                         │
│  User types: "Which deals have been inactive for more than 20 days?"   │
│  Clicks "Ask AI"                                                        │
│  → POST /api/analyst/query  { "question": "..." }                      │
└────────────────────────────────┬────────────────────────────────────────┘
                                 │ HTTP POST
                                 ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  STEP 2 — SCHEMA FETCH                                                  │
│  File: backend/src/routes/analyst.js                                    │
│  Function: getDatasetSchema()  in  backend/src/services/bigquery.js    │
│                                                                         │
│  Calls BigQuery API to list all tables in gtm_intelligence dataset.    │
│  For each table, fetches column names and types.                        │
│                                                                         │
│  Returns schema object:                                                 │
│  {                                                                      │
│    opportunities: [ {name:'opportunity_id', type:'STRING'}, ... ]      │
│    signals:       [ {name:'signal_id', type:'STRING'}, ... ]           │
│    transcripts:   [ {name:'transcript_id', type:'STRING'}, ... ]       │
│  }                                                                      │
└────────────────────────────────┬────────────────────────────────────────┘
                                 │ schema object
                                 ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  STEP 3 — AI SQL GENERATION                                             │
│  File: backend/src/services/gemini.js                                   │
│  Function: naturalLanguageToSQL(question, schema)                       │
│                                                                         │
│  Builds a prompt with:                                                  │
│  - The user's question                                                  │
│  - All table schemas (so AI knows available columns)                   │
│  - Rules: use fully qualified names, LIMIT 500, ORDER BY, etc.         │
│                                                                         │
│  Sends to Gemini 2.5 Flash via Google Gen AI SDK (v1 API)              │
│  Strips markdown code fences (```sql) from response                    │
│                                                                         │
│  Returns SQL string:                                                    │
│  "SELECT account_name, stage, deal_value,                               │
│    DATE_DIFF(CURRENT_DATE(), last_activity_date, DAY) AS days_inactive │
│   FROM gtm_intelligence.opportunities                                   │
│   WHERE DATE_DIFF(...) >= 20                                            │
│   ORDER BY days_inactive DESC LIMIT 500"                               │
└────────────────────────────────┬────────────────────────────────────────┘
                                 │ SQL string
                                 ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  STEP 4 — BIGQUERY EXECUTION                                            │
│  File: backend/src/services/bigquery.js                                 │
│  Function: runQuery(sql)                                                │
│                                                                         │
│  Sends SQL to BigQuery using @google-cloud/bigquery Node.js SDK        │
│  Auth: service-account-key.json (local) or                             │
│        GOOGLE_APPLICATION_CREDENTIALS_JSON env var (production)        │
│                                                                         │
│  After rows return, sanitizeRow() is applied to every row:             │
│  - Unwraps BigQuery {value: "250000"} objects → 250000 (number)        │
│  - Unwraps DATE {value: "2026-06-15"} → "2026-06-15" (string)         │
│  - Handles arrays and nested objects recursively                        │
│                                                                         │
│  Returns: array of plain JS objects ready for JSON serialization       │
└────────────────────────────────┬────────────────────────────────────────┘
                                 │ rows[]
                                 ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  STEP 5 — AI NARRATIVE GENERATION                                       │
│  File: backend/src/services/gemini.js                                   │
│  Function: generateNarrative(question, sql, results)                    │
│                                                                         │
│  Sends to Gemini:                                                       │
│  - Original user question                                               │
│  - The SQL that was executed                                            │
│  - First 10 rows of results (to keep prompt small)                     │
│  - Total row count                                                      │
│                                                                         │
│  Receives: 2-4 sentence business insight                               │
│  Example: "Three opportunities have been inactive for over 20 days,    │
│  with Acme Corp being most concerning at 32 days. Immediate outreach   │
│  is recommended to prevent Q2 pipeline slippage."                      │
└────────────────────────────────┬────────────────────────────────────────┘
                                 │ { sql, results, narrative, row_count }
                                 ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  STEP 6 — FRONTEND DISPLAY                                              │
│  File: frontend/src/pages/SuperAnalyst.tsx                              │
│                                                                         │
│  Renders three cards:                                                   │
│  1. AI Business Insight  (narrative text)                              │
│  2. Generated SQL        (syntax-highlighted code block)               │
│  3. Query Results        (dynamic table, max 50 rows shown)            │
└─────────────────────────────────────────────────────────────────────────┘
```

**Total files involved:** `SuperAnalyst.tsx` → `analyst.js` → `bigquery.js` + `gemini.js`

---

### 2B. Dark Data Pipeline (Transcript → Entity Extraction → BigQuery)

This pipeline reads unstructured conversation text and converts it into structured,
queryable business intelligence stored in BigQuery.

```
┌─────────────────────────────────────────────────────────────────────────┐
│  STEP 1 — USER INPUT                                                    │
│  File: frontend/src/pages/Transcripts.tsx                               │
│                                                                         │
│  User provides:                                                         │
│  - Opportunity ID (optional):  "OPP-001"                               │
│  - Transcript text (required): "Customer said budget is frozen,         │
│    CFO reviewing until Q3. Competitor offered 20% discount.            │
│    Team seems hesitant about timeline..."                               │
│                                                                         │
│  Clicks "Extract AI Signals"                                            │
│  → POST /api/signals/extract                                           │
│    { "transcript": "...", "opportunity_id": "OPP-001" }               │
└────────────────────────────────┬────────────────────────────────────────┘
                                 │ HTTP POST
                                 ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  STEP 2 — AI ENTITY EXTRACTION                                          │
│  File: backend/src/routes/signals.js                                    │
│  File: backend/src/services/gemini.js                                   │
│  Function: extractSignals(transcriptText)                               │
│                                                                         │
│  Builds a prompt instructing Gemini to act as a sales intelligence AI  │
│  and return a fixed JSON schema (9 fields).                             │
│                                                                         │
│  Sends raw transcript text to Gemini 2.5 Flash                         │
│  Receives structured JSON. Strips ```json code fences.                 │
│  Parses JSON into JS object.                                            │
│                                                                         │
│  Returns entity object:                                                 │
│  {                                                                      │
│    sentiment:        "negative",                                        │
│    sentiment_score:  -0.7,                                              │
│    risk_flags:       ["budget freeze", "competitor pressure"],         │
│    intent:           "delay",                                           │
│    action_items:     ["Schedule CFO call", "Send ROI analysis"],       │
│    forecast_impact:  "negative",                                        │
│    key_concerns:     ["pricing", "timeline"],                          │
│    urgency:          "high",                                            │
│    summary:          "Deal at risk due to budget freeze and            │
│                       competitive pricing pressure."                   │
│  }                                                                      │
└───────────────┬──────────────────────────────┬─────────────────────────┘
                │                              │
   if opportunity_id provided                  │ always
                │                              │
                ▼                              ▼
┌──────────────────────────┐    ┌──────────────────────────────────────────┐
│  STEP 3A                 │    │  STEP 3B                                  │
│  SAVE SIGNALS            │    │  RETURN TO FRONTEND                       │
│  bigquery.js:insertRows  │    │  routes/signals.js: res.json(signals)    │
│                          │    │                                           │
│  For each risk_flag:     │    │  Frontend renders:                        │
│  INSERT into signals:    │    │  - Sentiment chip + score meter           │
│  {                       │    │  - Intent chip                            │
│    signal_id: uuid()     │    │  - Urgency chip                           │
│    opportunity_id        │    │  - Forecast Impact chip                   │
│    signal_type: 'risk'   │    │  - Risk Flags (red chips)                 │
│    description: flag     │    │  - Key Concerns (orange chips)            │
│    severity: urgency     │    │  - Action Items (bullet list)             │
│    extracted_at: now     │    │  - AI Summary paragraph                   │
│  }                       │    └──────────────────────────────────────────┘
│                          │
│  SAVE TRANSCRIPT         │
│  INSERT into transcripts:│
│  {                       │
│    transcript_id: uuid() │
│    opportunity_id        │
│    speaker: 'seller'     │
│    content: full text    │
│    sentiment_score       │
│    risk_flags: []        │
│    created_at: now       │
│  }                       │
│                          │
│  Method: NDJSON Load Job │
│  (free-tier compatible)  │
└──────────────────────────┘
```

**Total files involved:** `Transcripts.tsx` → `signals.js` → `gemini.js` + `bigquery.js`

---

### 2C. Dashboard Read Pipeline

This pipeline runs 5 parallel BigQuery queries every time the Dashboard page loads.

```
Browser opens Dashboard
        │
        ▼
GET /api/dashboard/summary
        │
        ├── Query 1: Pipeline KPIs (1 row)
        │   SELECT COUNT(*) total_opportunities,
        │          SUM(deal_value) total_pipeline_value,
        │          AVG(risk_score) avg_risk_score,
        │          COUNTIF(risk_score >= 0.7) high_risk_count,
        │          COUNTIF(stage = 'Closed Won') closed_won_count
        │   FROM gtm_intelligence.opportunities
        │
        ├── Query 2: Stage Breakdown (5 rows)
        │   SELECT stage, COUNT(*) count, SUM(deal_value) value
        │   GROUP BY stage ORDER BY value DESC
        │   → Powers the Pipeline bar chart
        │
        ├── Query 3: Signal Breakdown (grouped)
        │   SELECT signal_type, severity, COUNT(*) count
        │   GROUP BY signal_type, severity ORDER BY count DESC
        │   → Powers signal overview cards
        │
        ├── Query 4: Sentiment Trend (weekly, last 12 weeks)
        │   SELECT DATE_TRUNC(created_at, WEEK),
        │          AVG(sentiment_score), COUNT(*)
        │   FROM gtm_intelligence.transcripts
        │   GROUP BY week ORDER BY week DESC LIMIT 12
        │   → Powers the Sentiment Trend line chart
        │
        └── Query 5: Top Risk Opportunities (5 rows)
            SELECT opportunity_id, account_name, deal_value, risk_score, stage
            WHERE stage NOT IN ('Closed Won','Closed Lost')
            ORDER BY risk_score DESC LIMIT 5
            → Powers the risk table at bottom of Dashboard

All 5 results → res.json({ kpis, stage_breakdown, signal_breakdown,
                           sentiment_trend, top_risk_opportunities })
```

---

## 3. Where Every File Fits

```
c:\Users\kavi\Fullstack-gcp-bigquery\
│
├── frontend/src/
│   ├── pages/
│   │   ├── SuperAnalyst.tsx     → STRUCTURED QUERY PIPELINE (input + display)
│   │   ├── Transcripts.tsx      → DARK DATA PIPELINE (input + display)
│   │   ├── Dashboard.tsx        → DASHBOARD READ PIPELINE (display only)
│   │   ├── Opportunities.tsx    → Calls GET /api/opportunities
│   │   ├── RiskMonitor.tsx      → Calls GET /api/opportunities/risk/high
│   │   └── Notifications.tsx    → Calls GET /api/notifications
│   ├── api/index.ts             → All Axios API call definitions
│   └── types/index.ts           → TypeScript interfaces for all data shapes
│
├── backend/src/
│   ├── server.js                → Express app, route registration, CORS
│   ├── routes/
│   │   ├── analyst.js           → STRUCTURED QUERY PIPELINE (orchestration)
│   │   ├── signals.js           → DARK DATA PIPELINE (orchestration + storage)
│   │   ├── dashboard.js         → DASHBOARD READ PIPELINE (5 SQL queries)
│   │   ├── opportunities.js     → Read opportunities with filters
│   │   └── notifications.js    → 3 rule-based alert queries
│   └── services/
│       ├── gemini.js            → ALL AI CALLS
│       │                           naturalLanguageToSQL()
│       │                           extractSignals()
│       │                           generateNarrative()
│       │                           callGemini() with retry + fallback
│       └── bigquery.js          → ALL BIGQUERY OPERATIONS
│                                   runQuery() + sanitizeRow()
│                                   insertRows() via Load Jobs
│                                   getDatasetSchema()
│
└── backend/src/scripts/
    └── seedBigQuery.js          → ONE-TIME setup: creates tables + loads data
```

---

## 4. Entity Extraction — Full Breakdown

### 4A. What is Entity Extraction

Entity extraction (also called Named Entity Recognition or Information Extraction) is the
process of identifying and pulling specific, named pieces of information out of free-form
text and converting them into a structured format that can be stored, queried, and analyzed.

**Example:**

```
RAW TEXT (unstructured):
"The CFO mentioned the budget has been frozen and they won't be able
 to move forward until Q3. They are also talking to another vendor
 who is cheaper. The team seems really concerned about the timeline."

EXTRACTED ENTITIES (structured):
sentiment       = "negative"
sentiment_score = -0.72
risk_flags      = ["budget freeze", "competitor evaluation", "timeline concern"]
intent          = "delay"
urgency         = "high"
key_concerns    = ["budget", "pricing", "timeline"]
action_items    = ["Engage CFO directly", "Send competitive comparison", "Propose phased timeline"]
forecast_impact = "negative"
summary         = "Deal likely to slip to Q3 due to budget freeze and competitive pressure."
```

---

### 4B. The Extraction Prompt (Actual Code)

This is the exact prompt sent to Gemini from `backend/src/services/gemini.js`:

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

**Why this approach works:**
- Gemini reads the full context of the conversation
- The strict JSON schema forces structured output
- No ML training required — Gemini understands sales language zero-shot
- Code fences (```json) are stripped before JSON.parse()

**Approach Name:** Zero-Shot Prompt-Based Entity Extraction

---

### 4C. Entity Types Extracted — Detailed Breakdown

#### Entity 1: `sentiment` (Classification)
- **What it is:** Overall emotional tone of the conversation
- **Values:** `"positive"` / `"negative"` / `"neutral"`
- **How Gemini decides:** Reads tone, word choice, customer reactions
- **Example triggers:**
  - Positive → "excited", "love the features", "fast-track"
  - Negative → "concerned", "not sure", "talking to others"
  - Neutral → factual updates, scheduling, information requests

#### Entity 2: `sentiment_score` (Float Scalar)
- **What it is:** Numeric representation of sentiment strength
- **Range:** -1.0 (very negative) to +1.0 (very positive), 0 = neutral
- **Stored in:** `transcripts.sentiment_score` column
- **Used for:** Sentiment trend chart on Dashboard (weekly average)

#### Entity 3: `risk_flags` (String Array — Most Important Entity)
- **What it is:** Specific business risks detected in the conversation
- **Format:** Array of short phrases describing each risk
- **Stored in:**
  - `transcripts.risk_flags` → as an ARRAY\<STRING\> column (full list per transcript)
  - `signals.description` → one row per flag (individual signal records)
- **Common examples:**
  - "budget freeze" / "budget delay"
  - "competitor pressure" / "competitor evaluation"
  - "Q3 slippage" / "timeline pushed"
  - "decision maker absent" / "stakeholder change"
  - "price sensitivity"

#### Entity 4: `intent` (Enum Classification)
- **What it is:** What the customer is likely to do next
- **Values:**
  - `"buy"` → Positive signals, moving forward
  - `"delay"` → Wants to wait, timeline shifting
  - `"cancel"` → Withdrawing from the deal
  - `"evaluate"` → Still comparing options
  - `"unknown"` → Cannot determine from conversation
- **Currently NOT stored in BigQuery** — shown on UI only

#### Entity 5: `urgency` (Enum Classification — Used as Signal Severity)
- **What it is:** How urgently the deal needs attention
- **Values:** `"high"` / `"medium"` / `"low"`
- **Stored in:** `signals.severity` column (applied to all risk_flags from that session)
- **Note:** All risk_flags from one transcript get the same urgency level

#### Entity 6: `forecast_impact` (Classification)
- **What it is:** Whether this conversation will positively or negatively affect revenue forecast
- **Values:** `"positive"` / `"negative"` / `"neutral"`
- **Currently NOT stored in BigQuery** — shown on UI only

#### Entity 7: `key_concerns` (String Array)
- **What it is:** Specific topics the customer expressed concern about
- **Examples:** "pricing", "implementation timeline", "support quality", "ROI"
- **Difference from risk_flags:** risk_flags describe what happened, key_concerns describe what the customer worries about
- **Currently NOT stored in BigQuery** — shown on UI only

#### Entity 8: `action_items` (String Array)
- **What it is:** Recommended follow-up actions for the sales team
- **Examples:** "Schedule CFO call", "Send competitive analysis", "Propose phased rollout"
- **Currently NOT stored in BigQuery** — shown on UI only

#### Entity 9: `summary` (Generated Text)
- **What it is:** One-sentence AI-generated business summary of the conversation
- **Example:** "Deal at risk due to budget freeze and competitive pricing pressure from Q3."
- **Currently NOT stored in BigQuery** — shown on UI only

---

### 4D. How Each Entity is Used After Extraction

```
Entity               → Stored?  → Where               → Used In
──────────────────────────────────────────────────────────────────────────
sentiment            → NO       → UI only             → Sentiment chip (Dark Data page)
sentiment_score      → YES      → transcripts table   → Dashboard sentiment trend chart
risk_flags           → YES ×2   → transcripts + signals → Risk Monitor, Notifications
intent               → NO       → UI only             → Intent chip (Dark Data page)
urgency              → YES      → signals.severity    → Risk Monitor severity filter
forecast_impact      → NO       → UI only             → Forecast chip (Dark Data page)
key_concerns         → NO       → UI only             → Key Concerns chips (Dark Data page)
action_items         → NO       → UI only             → Action Items list (Dark Data page)
summary              → NO       → UI only             → Summary paragraph (Dark Data page)
```

---

## 5. How Data is Sorted in Every Table

### In BigQuery Queries (ORDER BY)

Every query in the backend has a specific sort order chosen for business relevance:

#### `opportunities` table queries

| Route | Query Context | Sort Order | Reason |
|-------|---------------|------------|--------|
| `GET /api/opportunities` | All deals list | `ORDER BY risk_score DESC` | Most dangerous deals shown first |
| `GET /api/opportunities/:id` | Single deal detail | No sort (single row) | Primary key lookup |
| `GET /api/opportunities/risk/high` | Risk Monitor | `ORDER BY risk_score DESC` | Highest risk first |
| `GET /api/dashboard/summary` (KPIs) | Aggregated stats | No sort (1 row result) | Scalar aggregate |
| `GET /api/dashboard/summary` (stages) | Stage breakdown | `ORDER BY value DESC` | Highest revenue stage first |
| `GET /api/dashboard/summary` (top risk) | Risk table | `ORDER BY risk_score DESC LIMIT 5` | Top 5 worst deals |

#### `signals` table queries

| Route | Query Context | Sort Order | Reason |
|-------|---------------|------------|--------|
| `GET /api/signals` | All signals list | `ORDER BY extracted_at DESC` | Most recently extracted first |
| `GET /api/dashboard/summary` (signals) | Signal breakdown | `ORDER BY count DESC` | Most frequent signal type first |

#### `transcripts` table queries

| Route | Query Context | Sort Order | Reason |
|-------|---------------|------------|--------|
| `GET /api/dashboard/summary` (sentiment trend) | Trend chart | `ORDER BY week DESC LIMIT 12` | Most recent weeks first, last 12 weeks |
| `GET /api/opportunities/:id` | Deal transcripts | `ORDER BY created_at DESC` | Most recent conversation first |

#### `notifications` sort logic

The notifications route runs 3 separate queries and combines results in Node.js:

```
Step 1: Query inactive deals      → sorted by days_inactive DESC
Step 2: Query high-risk deals     → sorted by risk_score DESC
Step 3: Query closing-soon deals  → sorted by days_to_close ASC

Step 4: Combined array sorted by priority:
  priorityOrder = { high: 0, medium: 1, low: 2 }
  notifications.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority])

Final result: high priority alerts → medium priority → low priority
```

### Sorting Logic for Entity Extraction Results

After Gemini extracts entities, the results are sorted and prioritized before storage:

```
risk_flags array → each flag becomes one row in signals table
  All flags from the same transcript:
  - Get the SAME signal_type = 'risk'
  - Get the SAME severity = urgency value from that extraction
  - Get the SAME extracted_at timestamp
  - Each gets its own unique signal_id (UUID)

  Example: transcript with urgency='high' and risk_flags=['budget freeze', 'competitor pressure']
  Creates 2 rows in signals:
  Row 1: {signal_id: uuid1, description: 'budget freeze', severity: 'high', ...}
  Row 2: {signal_id: uuid2, description: 'competitor pressure', severity: 'high', ...}
```

---

## 6. Data Flow Diagrams

### Full System Data Flow

```
                        USER
                          │
            ┌─────────────┴──────────────┐
            │                            │
     Types question               Pastes transcript
            │                            │
            ▼                            ▼
    SuperAnalyst.tsx            Transcripts.tsx
    POST /analyst/query        POST /signals/extract
            │                            │
            ▼                            ▼
      analyst.js                   signals.js
            │                            │
     ┌──────┤                     ┌──────┤
     │      │                     │      │
     ▼      ▼                     ▼      ▼
gemini.js  bigquery.js        gemini.js  bigquery.js
     │         │                  │         │
  NL→SQL   getSchema          extractSignals  insertRows
  Narrative runQuery          (entity ext.)  (load job)
     │         │                  │
     └──────┬──┘                  │
            │                     │
            ▼                     ▼
        JSON response         JSON response
            │                     │
            ▼                     ▼
   Display: SQL + Table    Display: Sentiment +
   + AI Insight            Risk flags + Actions
            │                     │
            │              ┌──────┘
            │              │
            ▼              ▼
       ┌─────────────────────────────┐
       │        BigQuery             │
       │   gtm_intelligence dataset  │
       │                             │
       │  ┌────────────┐             │
       │  │opportunities│            │
       │  │(read only) │            │
       │  └────────────┘             │
       │  ┌────────────┐             │
       │  │  signals   │ ← written   │
       │  │(risk flags)│   by Dark   │
       │  └────────────┘   Data      │
       │  ┌────────────┐   pipeline  │
       │  │transcripts │ ← written   │
       │  │(full text) │   by Dark   │
       │  └────────────┘   Data      │
       └─────────────────────────────┘
                    │
                    │ All tables read by:
                    ▼
          Dashboard / Risk Monitor /
          Notifications / Opportunities
```

### Entity Extraction Detail Flow

```
Raw Transcript Text
        │
        ▼
┌───────────────────────────────────┐
│  gemini.js: extractSignals()      │
│                                   │
│  Prompt construction:             │
│  "You are a sales intelligence    │
│   AI. Analyze this conversation   │
│   and return JSON with 9 fields"  │
└───────────────────┬───────────────┘
                    │ API call (v1/models/gemini-2.5-flash)
                    ▼
          Google Gemini 2.5 Flash
          (with retry + fallback)
                    │ Raw text response
                    ▼
┌───────────────────────────────────┐
│  Strip ```json code fences        │
│  JSON.parse() → JS object         │
└───────────────┬───────────────────┘
                │
    ┌───────────┴────────────────┐
    │                            │
    ▼                            ▼
 PERSIST                     DISPLAY
(if opportunity_id given)   (always)
    │                            │
    ├─ risk_flags[]           sentiment chip
    │  → signals table        sentiment meter
    │  (1 row per flag)       intent chip
    │                         urgency chip
    └─ full content           forecast chip
       sentiment_score        risk_flags chips
       risk_flags[]           key_concerns chips
       → transcripts table    action_items list
                              summary text
```

---

## 7. What is Missing / What Can Be Improved

### Missing Entity Storage

7 of 9 extracted entities are displayed but never saved to BigQuery:

| Missing Entity | Impact | Fix |
|----------------|--------|-----|
| `intent` | Cannot query "show all deals where customer intends to delay" | Add `intent` column to signals or transcripts table |
| `forecast_impact` | Cannot trend forecast impact over time | Add `forecast_impact` column to transcripts |
| `key_concerns` | Cannot find all deals with "pricing" as a concern | Add `key_concerns` as ARRAY\<STRING\> to transcripts |
| `action_items` | Sales reps cannot retrieve AI-recommended actions from BigQuery | Add `action_items` as ARRAY\<STRING\> to transcripts |
| `summary` | Cannot search or display past AI summaries | Add `summary` column to transcripts |
| `urgency` (deal-level) | Urgency saved as signal severity but not on the deal itself | Add `urgency` column to opportunities or a derived view |

### Missing Extraction Approaches

| Approach | What it adds | Complexity |
|----------|-------------|------------|
| **Speaker-level extraction** | Separate what seller said vs customer said | Medium — split transcript by speaker, run extraction per speaker |
| **Entity deduplication** | Prevent same risk flag creating 3 signals across 3 transcripts | Medium — check existing signals before INSERT |
| **Competitor mention detection** | Tag competitor names specifically | Low — add `competitor_mentions[]` field to prompt |
| **Topic classification** | Classify each transcript into predefined topics (Budget, Timeline, Technical, Relationship) | Low — add `topic` enum to prompt |
| **Keyword extraction (TF-IDF)** | Find most statistically significant words without Gemini | Medium — Python + scikit-learn |
| **Sentiment per speaker** | Customer sentiment vs seller sentiment separately | Medium — requires speaker-split input |

### Missing Pipeline Features

| Feature | Impact |
|---------|--------|
| File upload (.txt, .pdf) | Currently only paste is supported |
| Auto-update opportunity risk_score after extraction | Risk scores are static, not updated by signals |
| Trigger notification when high-severity signals detected | Notifications are query-based, not event-based |
| View all past transcripts in the app | No history browser for Dark Data page |
| Batch processing | Can only process one transcript at a time |

---

## 8. Glossary

| Term | Definition |
|------|-----------|
| **Pipeline** | The complete path data takes from input to storage to display |
| **Entity** | A specific named piece of information extracted from text (e.g., "budget freeze") |
| **Entity Extraction** | Converting unstructured text into named, typed, structured data fields |
| **Zero-Shot Prompting** | Asking an AI to perform a task without providing examples — just instructions |
| **Sentiment Score** | A number from -1.0 to +1.0 representing emotional tone (-1 = very negative, +1 = very positive) |
| **Risk Flag** | A specific risk detected in a conversation, stored as a text description |
| **Signal** | One extracted intelligence item about a deal (risk, delay, sentiment) stored in BigQuery |
| **Load Job** | A BigQuery data ingestion method that uploads an NDJSON file — free-tier compatible |
| **NDJSON** | Newline-Delimited JSON — one JSON object per line, used for bulk BigQuery inserts |
| **sanitizeRow** | A function in bigquery.js that unwraps BigQuery's `{value: "..."}` wrapper objects into plain JS values |
| **Dark Data** | Unstructured business information (transcripts, emails, notes) not captured in structured CRM fields |
| **Fallback Model** | A secondary AI model tried automatically if the primary model is unavailable (503) or rate-limited (429) |
| **schema** | The list of tables and columns in BigQuery, fetched dynamically and passed to Gemini for SQL generation |

---

*GTM Intelligence Platform — Pipeline & Entity Extraction Guide*
*GCP Project: transporthub-e8f99 | May 2026*
