# Enterprise GTM Intelligence Platform — Complete Documentation

> **Stack:** React 19 + TypeScript · Node.js + Express · Google BigQuery · Gemini 1.5 Flash AI  
> **GCP Project:** `transporthub-e8f99`  
> **BigQuery Dataset:** `gtm_intelligence`

---

## Table of Contents

1. [Quick Links — GCP Console](#1-quick-links--gcp-console)
2. [Architecture Overview](#2-architecture-overview)
3. [Project Structure](#3-project-structure)
4. [GCP Setup — Pin to Pin](#4-gcp-setup--pin-to-pin)
5. [Environment Variables](#5-environment-variables)
6. [BigQuery — Entities & Schema](#6-bigquery--entities--schema)
7. [Backend API Reference](#7-backend-api-reference)
8. [Frontend Pages](#8-frontend-pages)
9. [Running the Project](#9-running-the-project)
10. [Adding New Features](#10-adding-new-features)
11. [Troubleshooting](#11-troubleshooting)

---

## 1. Quick Links — GCP Console

> Bookmark all of these. These are the exact pages you use in this project.

| What | Direct Link |
|------|-------------|
| **GCP Home (your project)** | https://console.cloud.google.com/home/dashboard?project=transporthub-e8f99 |
| **BigQuery Studio** | https://console.cloud.google.com/bigquery?project=transporthub-e8f99 |
| **BigQuery Dataset** | https://console.cloud.google.com/bigquery?project=transporthub-e8f99&ws=!1m4!1m3!3m2!1stransporthub-e8f99!2sgtm_intelligence |
| **IAM & Service Accounts** | https://console.cloud.google.com/iam-admin/serviceaccounts?project=transporthub-e8f99 |
| **Enabled APIs** | https://console.cloud.google.com/apis/dashboard?project=transporthub-e8f99 |
| **BigQuery API** | https://console.cloud.google.com/apis/api/bigquery.googleapis.com?project=transporthub-e8f99 |
| **Generative Language API (Gemini)** | https://console.cloud.google.com/apis/api/generativelanguage.googleapis.com?project=transporthub-e8f99 |
| **Billing** | https://console.cloud.google.com/billing?project=transporthub-e8f99 |
| **Quotas & Limits** | https://console.cloud.google.com/iam-admin/quotas?project=transporthub-e8f99 |
| **Logs Explorer** | https://console.cloud.google.com/logs/query?project=transporthub-e8f99 |

### Gemini / AI Studio Links

| What | Link |
|------|------|
| **Gemini API Keys** | https://aistudio.google.com/app/apikey |
| **Gemini Rate Limits** | https://ai.google.dev/gemini-api/docs/rate-limits |
| **Monitor Usage** | https://ai.dev/rate-limit |
| **Gemini Models List** | https://ai.google.dev/gemini-api/docs/models/gemini |

---

## 2. Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│                     USER BROWSER                        │
│          React + TypeScript (localhost:3000)            │
│   Dashboard | Analyst | Opportunities | Risk | Alerts   │
└────────────────────┬────────────────────────────────────┘
                     │  HTTP (Axios)
                     ▼
┌─────────────────────────────────────────────────────────┐
│              Node.js + Express API                      │
│                 (localhost:5000)                        │
│  /api/dashboard  /api/analyst  /api/opportunities       │
│  /api/signals    /api/notifications                     │
└──────────┬──────────────────────┬───────────────────────┘
           │                      │
           ▼                      ▼
┌──────────────────┐   ┌──────────────────────────────────┐
│   Google BigQuery │   │      Gemini 1.5 Flash AI         │
│  transporthub-e8f99 │   │  (via @google/genai SDK)         │
│  Dataset:         │   │  - Natural Language → SQL        │
│  gtm_intelligence │   │  - Transcript Signal Extraction  │
│  ├─ opportunities │   │  - Business Narrative Generator  │
│  ├─ signals       │   └──────────────────────────────────┘
│  └─ transcripts   │
└──────────────────┘
```

### How a "Super Analyst" query flows end to end:

```
User types question
      │
      ▼
Frontend sends POST /api/analyst/query { question }
      │
      ▼
Backend: getDatasetSchema() → fetches BigQuery table schemas
      │
      ▼
Backend: naturalLanguageToSQL(question, schema) → Gemini AI generates SQL
      │
      ▼
Backend: runQuery(sql) → BigQuery executes SQL, returns rows
      │
      ▼
Backend: generateNarrative(question, sql, rows) → Gemini writes business insight
      │
      ▼
Frontend displays: SQL + Results table + AI narrative
```

---

## 3. Project Structure

```
Fullstack-gcp-bigquery/
├── backend/                        # Node.js + Express API server
│   ├── src/
│   │   ├── server.js               # Express app entry point
│   │   ├── routes/
│   │   │   ├── analyst.js          # POST /api/analyst/query (NL→SQL→BigQuery)
│   │   │   ├── dashboard.js        # GET  /api/dashboard/summary + /forecast
│   │   │   ├── opportunities.js    # GET  /api/opportunities + /:id + /risk/high
│   │   │   ├── signals.js          # GET  /api/signals, POST /api/signals/extract
│   │   │   └── notifications.js    # GET  /api/notifications (rule-based AI alerts)
│   │   ├── services/
│   │   │   ├── bigquery.js         # BigQuery client, runQuery(), insertRows()
│   │   │   └── gemini.js           # Gemini AI client with retry/backoff
│   │   └── scripts/
│   │       └── seedBigQuery.js     # One-time: creates tables + seeds data
│   ├── .env                        # Environment config (see Section 5)
│   ├── service-account-key.json    # GCP service account credentials (DO NOT COMMIT)
│   └── package.json
│
├── frontend/                       # React 19 + TypeScript SPA
│   ├── src/
│   │   ├── App.tsx                 # Router setup
│   │   ├── api/index.ts            # All Axios API calls
│   │   ├── types/index.ts          # TypeScript interfaces
│   │   ├── components/
│   │   │   └── Layout.tsx          # Sidebar nav + AppBar
│   │   └── pages/
│   │       ├── Dashboard.tsx       # KPIs, charts, risk table
│   │       ├── SuperAnalyst.tsx    # NL question → SQL → results
│   │       ├── Opportunities.tsx   # CRM deal browser with filters
│   │       ├── RiskMonitor.tsx     # High-risk deals + AI signals
│   │       ├── Transcripts.tsx     # Paste transcript → AI extraction
│   │       └── Notifications.tsx   # AI-generated proactive alerts
│   ├── .env                        # REACT_APP_API_URL=http://localhost:5000/api
│   └── package.json
│
├── data-pipelines/
│   └── schema.sql                  # BigQuery DDL (for manual reference)
│
└── docs/
    └── DOCUMENTATION.md            # This file
```

---

## 4. GCP Setup — Pin to Pin

### Step 1: Install Google Cloud SDK

Download from: https://cloud.google.com/sdk/docs/install

After install, open **Cloud SDK Command Prompt** (not PowerShell) and verify:
```cmd
gcloud --version
```

---

### Step 2: Login and Set Project

```cmd
gcloud auth login
gcloud config set project transporthub-e8f99
gcloud config list
```

---

### Step 3: Enable Required APIs

```cmd
gcloud services enable bigquery.googleapis.com
gcloud services enable generativelanguage.googleapis.com
gcloud services enable aiplatform.googleapis.com
```

Verify in the console: https://console.cloud.google.com/apis/dashboard?project=transporthub-e8f99

---

### Step 4: Create Service Account

```cmd
gcloud iam service-accounts create gtm-backend --display-name="GTM Backend"
```

Grant BigQuery access:
```cmd
gcloud projects add-iam-policy-binding transporthub-e8f99 ^
  --member="serviceAccount:gtm-backend@transporthub-e8f99.iam.gserviceaccount.com" ^
  --role="roles/bigquery.admin"
```

---

### Step 5: Download Service Account Key

```cmd
gcloud iam service-accounts keys create "c:\Users\kavi\Fullstack-gcp-bigquery\backend\service-account-key.json" ^
  --iam-account="gtm-backend@transporthub-e8f99.iam.gserviceaccount.com"
```

> **IMPORTANT:** Never commit `service-account-key.json` to Git. It is already in `.gitignore`.

View it in the console: https://console.cloud.google.com/iam-admin/serviceaccounts?project=transporthub-e8f99

---

### Step 6: Get Gemini API Key

1. Go to: https://aistudio.google.com/app/apikey
2. Click **Create API Key**
3. Copy the key — it goes into `backend/.env` as `GEMINI_API_KEY`

Current key in this project: `AIzaSyCLHFsCB8TKslBn__9De0qwJWhdK6OWq2c`

---

### Step 7: Seed BigQuery

```cmd
cd c:\Users\kavi\Fullstack-gcp-bigquery\backend
npm run seed
```

Expected output:
```
Starting BigQuery setup...
Dataset gtm_intelligence already exists.
Table opportunities already exists.
Table transcripts already exists.
Table signals already exists.
Seeding sample data via Load Jobs...
Loaded 8 rows into opportunities.
Loaded 5 rows into signals.
Loaded 3 rows into transcripts.
BigQuery setup complete!
```

View tables live: https://console.cloud.google.com/bigquery?project=transporthub-e8f99

---

## 5. Environment Variables

### `backend/.env`

```env
PORT=5000
NODE_ENV=development

# Google Cloud
GCP_PROJECT_ID=transporthub-e8f99
GOOGLE_APPLICATION_CREDENTIALS=./service-account-key.json

# BigQuery
BIGQUERY_DATASET=gtm_intelligence
BIGQUERY_LOCATION=US

# Gemini AI
GEMINI_API_KEY=AIzaSyCLHFsCB8TKslBn__9De0qwJWhdK6OWq2c
GEMINI_MODEL=gemini-1.5-flash

# CORS
FRONTEND_URL=http://localhost:3000
```

### `frontend/.env`

```env
REACT_APP_API_URL=http://localhost:5000/api
```

### Why `gemini-1.5-flash` (not 2.0)?

`gemini-2.0-flash` has a free tier quota of **0** on new projects unless billing is enabled.  
`gemini-1.5-flash` offers **15 requests/minute, 1500 requests/day** on the free tier.

| Model | Free RPM | Free RPD | Notes |
|-------|----------|----------|-------|
| `gemini-1.5-flash` | 15 | 1,500 | Recommended for this project |
| `gemini-1.5-pro` | 2 | 50 | Smarter but very limited free tier |
| `gemini-2.0-flash` | 15 | 1,500 | Requires billing enabled |

---

## 6. BigQuery — Entities & Schema

### BigQuery Hierarchy

```
GCP Project: transporthub-e8f99
  └── Dataset: gtm_intelligence  (location: US)
        ├── Table: opportunities   (8 rows seeded)
        ├── Table: signals         (5 rows seeded)
        └── Table: transcripts     (3 rows seeded)
```

### Table: `opportunities`

Stores CRM deal data. Each row = one sales deal.

| Column | Type | Description |
|--------|------|-------------|
| `opportunity_id` | STRING (REQUIRED) | Primary key e.g. `OPP-001` |
| `account_name` | STRING | Company name e.g. `Acme Corp` |
| `deal_value` | FLOAT | Deal size in USD |
| `stage` | STRING | `Discovery` / `Proposal` / `Negotiation` / `Closed Won` / `Closed Lost` |
| `close_date` | DATE | Expected close date `YYYY-MM-DD` |
| `last_activity_date` | DATE | Last CRM activity date |
| `forecast_category` | STRING | `Pipeline` / `Best Case` / `Commit` / `Closed` |
| `risk_score` | FLOAT | `0.0` (safe) → `1.0` (high risk) |

### Table: `signals`

AI-extracted risk signals per deal.

| Column | Type | Description |
|--------|------|-------------|
| `signal_id` | STRING (REQUIRED) | Primary key e.g. `SIG-001` |
| `opportunity_id` | STRING | Foreign key → opportunities |
| `signal_type` | STRING | `risk` / `sentiment` / `delay` / `escalation` |
| `description` | STRING | Human-readable signal text |
| `severity` | STRING | `high` / `medium` / `low` |
| `extracted_at` | TIMESTAMP | When Gemini extracted this signal |

### Table: `transcripts`

Saved conversation transcripts with AI analysis.

| Column | Type | Description |
|--------|------|-------------|
| `transcript_id` | STRING (REQUIRED) | Primary key e.g. `TXN-001` |
| `opportunity_id` | STRING | Foreign key → opportunities |
| `speaker` | STRING | `Seller` / `Customer` |
| `content` | STRING | Full transcript text |
| `sentiment_score` | FLOAT | `-1.0` (negative) → `1.0` (positive) |
| `risk_flags` | ARRAY\<STRING\> | List of detected risks |
| `created_at` | TIMESTAMP | When transcript was recorded |

### Sample BigQuery SQL Queries

Run these directly in BigQuery Studio: https://console.cloud.google.com/bigquery?project=transporthub-e8f99

```sql
-- All opportunities ordered by risk
SELECT * FROM gtm_intelligence.opportunities ORDER BY risk_score DESC;

-- High-risk deals with their signals
SELECT o.account_name, o.deal_value, o.risk_score, s.description, s.severity
FROM gtm_intelligence.opportunities o
LEFT JOIN gtm_intelligence.signals s ON o.opportunity_id = s.opportunity_id
WHERE o.risk_score >= 0.7
ORDER BY o.risk_score DESC;

-- Pipeline value by stage
SELECT stage, COUNT(*) as deals, SUM(deal_value) as total_value
FROM gtm_intelligence.opportunities
GROUP BY stage ORDER BY total_value DESC;

-- Deals inactive for 20+ days
SELECT account_name, stage, deal_value,
       DATE_DIFF(CURRENT_DATE(), last_activity_date, DAY) AS days_inactive
FROM gtm_intelligence.opportunities
WHERE DATE_DIFF(CURRENT_DATE(), last_activity_date, DAY) >= 20
  AND stage NOT IN ('Closed Won', 'Closed Lost')
ORDER BY days_inactive DESC;

-- Average sentiment per deal
SELECT o.account_name, AVG(t.sentiment_score) as avg_sentiment
FROM gtm_intelligence.transcripts t
JOIN gtm_intelligence.opportunities o ON t.opportunity_id = o.opportunity_id
GROUP BY o.account_name ORDER BY avg_sentiment ASC;
```

---

## 7. Backend API Reference

Base URL: `http://localhost:5000/api`

### Health Check

```
GET /health
Response: { "status": "ok", "timestamp": "..." }
```

---

### Dashboard

#### `GET /api/dashboard/summary`
Returns all KPIs, stage breakdown, sentiment trend, and top risk deals in one call.

```json
{
  "kpis": {
    "total_opportunities": 8,
    "total_pipeline_value": 2665000,
    "avg_risk_score": 0.628,
    "high_risk_count": 4,
    "closed_won_count": 1,
    "closed_won_value": 320000
  },
  "stage_breakdown": [{ "stage": "Proposal", "count": 3, "value": 1015000 }, ...],
  "sentiment_trend": [{ "week": "2026-05-01", "avg_sentiment": -0.3, "transcript_count": 2 }],
  "top_risk_opportunities": [{ "opportunity_id": "OPP-003", "account_name": "GlobalRetail Ltd", ... }],
  "generated_at": "2026-05-12T..."
}
```

#### `GET /api/dashboard/forecast`
Returns pipeline grouped by forecast category.

---

### Super Analyst (AI)

#### `POST /api/analyst/query`
Converts a natural language question into SQL, runs it on BigQuery, and generates an AI business insight.

**Request:**
```json
{ "question": "Which deals have been inactive for more than 20 days?" }
```

**Response:**
```json
{
  "question": "Which deals have been inactive...",
  "sql": "SELECT account_name, stage, deal_value, DATE_DIFF(...) FROM ...",
  "results": [{ "account_name": "Acme Corp", "days_inactive": 32 }, ...],
  "narrative": "Three opportunities have been inactive for over 20 days...",
  "row_count": 3,
  "timestamp": "2026-05-12T..."
}
```

#### `GET /api/analyst/schema`
Returns BigQuery table schemas (used internally by Gemini for SQL generation).

---

### Opportunities

#### `GET /api/opportunities`
Query params: `stage`, `min_risk`, `limit` (default 100)

```
GET /api/opportunities?stage=Proposal&min_risk=0.5
```

Returns array of opportunity objects.

#### `GET /api/opportunities/:id`
Returns a single opportunity with its signals and transcripts.

```json
{
  "opportunity": { "opportunity_id": "OPP-001", ... },
  "signals": [...],
  "transcripts": [...]
}
```

#### `GET /api/opportunities/risk/high`
Returns opportunities with `risk_score >= 0.7`, joined with signal count.

---

### Signals

#### `GET /api/signals`
Query params: `opportunity_id`, `severity`, `limit` (default 50)

#### `POST /api/signals/extract`
Sends a transcript to Gemini AI, extracts signals, and optionally saves to BigQuery.

**Request:**
```json
{
  "transcript": "Customer said the budget has been frozen...",
  "opportunity_id": "OPP-001"
}
```

**Response:**
```json
{
  "sentiment": "negative",
  "sentiment_score": -0.7,
  "risk_flags": ["budget freeze", "Q3 slippage"],
  "intent": "delay",
  "action_items": ["Schedule CFO call", "Send pricing options"],
  "forecast_impact": "negative",
  "key_concerns": ["budget", "timeline"],
  "urgency": "high",
  "summary": "Customer is likely to delay purchase due to budget constraints."
}
```

---

### Notifications

#### `GET /api/notifications`
Returns AI-generated alerts based on 3 business rules:

| Rule | Trigger | Priority |
|------|---------|----------|
| Inactivity | No activity for 20+ days | high (30+ days), medium |
| High Risk | risk_score ≥ 0.75 | high |
| Closing Soon | Close date within 14 days | high (≤3 days), medium |

```json
{
  "count": 7,
  "notifications": [
    {
      "id": "risk-OPP-003",
      "type": "error",
      "category": "risk",
      "title": "High Risk Opportunity Detected",
      "message": "GlobalRetail Ltd has a risk score of 91%. Immediate action required.",
      "priority": "high"
    }
  ]
}
```

---

## 8. Frontend Pages

| Page | URL | API Called | Description |
|------|-----|------------|-------------|
| Dashboard | `/` | `GET /api/dashboard/summary` | KPI cards, pipeline bar chart, sentiment trend line chart, top risk table |
| Super Analyst | `/analyst` | `POST /api/analyst/query` | Text box → AI → SQL → results table + narrative |
| Opportunities | `/opportunities` | `GET /api/opportunities` | Filterable deal table (by stage, risk) |
| Risk Monitor | `/risk` | `GET /api/opportunities/risk/high` + `GET /api/signals` | High-risk deals + signal cards |
| Dark Data | `/transcripts` | `POST /api/signals/extract` | Paste transcript → Gemini extracts sentiment, risks, actions |
| Notifications | `/notifications` | `GET /api/notifications` | Rule-based AI alerts with priority badges |

---

## 9. Running the Project

### Start Backend (Terminal 1)

```powershell
cd c:\Users\kavi\Fullstack-gcp-bigquery\backend
npm run dev
```

Output: `GTM Intelligence API running on http://localhost:5000`

### Start Frontend (Terminal 2)

```powershell
cd c:\Users\kavi\Fullstack-gcp-bigquery\frontend
npm start
```

Output: Opens `http://localhost:3000` in browser automatically.

### Verify Everything Works

```powershell
# Test backend health
Invoke-RestMethod -Uri "http://localhost:5000/health"

# Test BigQuery connection
Invoke-RestMethod -Uri "http://localhost:5000/api/opportunities"

# Test Gemini AI
Invoke-RestMethod -Uri "http://localhost:5000/api/analyst/query" `
  -Method POST `
  -ContentType "application/json" `
  -Body '{"question":"Show all opportunities"}'
```

---

## 10. Adding New Features

### Add a New BigQuery Table

1. Add schema to `backend/src/scripts/seedBigQuery.js`:

```javascript
const schemas = {
  // ... existing ...
  accounts: [
    { name: 'account_id',    type: 'STRING', mode: 'REQUIRED' },
    { name: 'name',          type: 'STRING' },
    { name: 'industry',      type: 'STRING' },
    { name: 'arr',           type: 'FLOAT'  },
    { name: 'health_score',  type: 'FLOAT'  },
    { name: 'created_at',    type: 'TIMESTAMP' },
  ],
};
```

2. Add sample data and load it in `main()`:

```javascript
const sampleAccounts = [
  { account_id: 'ACC-001', name: 'Acme Corp', industry: 'Retail', arr: 120000, health_score: 0.85, created_at: '2026-01-01T00:00:00Z' },
];
// In main():
await loadSampleData('accounts', sampleAccounts);
```

3. Re-run: `npm run seed`

---

### Add a New API Route

Create `backend/src/routes/accounts.js`:

```javascript
const express = require('express');
const router = express.Router();
const { runQuery } = require('../services/bigquery');

router.get('/', async (req, res) => {
  try {
    const rows = await runQuery(`
      SELECT * FROM gtm_intelligence.accounts
      ORDER BY arr DESC LIMIT 100
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
```

Register in `backend/src/server.js`:

```javascript
const accountsRoutes = require('./routes/accounts');
app.use('/api/accounts', accountsRoutes);
```

---

### Add a New Frontend Page

1. Create `frontend/src/pages/Accounts.tsx`
2. Add API call to `frontend/src/api/index.ts`:

```typescript
export const getAccounts = () => api.get('/accounts');
```

3. Register route in `frontend/src/App.tsx`:

```tsx
import Accounts from './pages/Accounts';
<Route path="/accounts" element={<Accounts />} />
```

4. Add nav item in `frontend/src/components/Layout.tsx`:

```tsx
{ label: 'Accounts', path: '/accounts', icon: <BusinessIcon /> }
```

---

## 11. Troubleshooting

### Error: "Objects are not valid as a React child"

**Cause:** BigQuery returns `{value: "..."}` wrapper objects for FLOAT/DATE/INT64 columns.  
**Fixed in:** `backend/src/services/bigquery.js` → `sanitizeRow()` function  
**Status:** Already fixed — `runQuery()` auto-sanitizes all rows.

---

### Error: "Streaming insert is not allowed in the free tier" (Code 403)

**Cause:** BigQuery's `table.insert()` (streaming API) requires billing enabled.  
**Fixed in:** `seedBigQuery.js` and `bigquery.js` now use **Load Jobs** (NDJSON file upload).  
**Status:** Already fixed — `loadSampleData()` and `insertRows()` use Load Jobs.

---

### Error: "DML queries are not allowed in the free tier" (Code 403)

**Cause:** `INSERT INTO` SQL statements require billing enabled.  
**Fixed in:** Same as above — switched to Load Jobs.  
**Status:** Already fixed.

---

### Error: "Quota exceeded" / 429 from Gemini

**Cause:** Free tier hit rate limit (15 RPM, 1500 RPD for gemini-1.5-flash).  
**Fixed in:** `backend/src/services/gemini.js` — `callGemini()` retries up to 3× with backoff.  
**Status:** Already fixed. If it persists:
- Wait 60 seconds and retry
- Check usage: https://ai.dev/rate-limit
- Check if API is enabled: https://console.cloud.google.com/apis/api/generativelanguage.googleapis.com?project=transporthub-e8f99

---

### Error: "Billing has not been enabled for this project"

**Cause:** Some BigQuery operations require billing.  
**Solution:** Enable billing at https://console.cloud.google.com/billing  
Note: GCP gives **$300 free credit** for new accounts. BigQuery SELECT queries are free up to **1 TB/month**.

---

### Backend won't start — "Cannot find module"

```powershell
cd c:\Users\kavi\Fullstack-gcp-bigquery\backend
npm install
```

---

### Frontend won't start — "Cannot find module"

```powershell
cd c:\Users\kavi\Fullstack-gcp-bigquery\frontend
npm install
```

---

### BigQuery authentication fails

Check:
1. `service-account-key.json` exists at `backend/service-account-key.json`
2. `GCP_PROJECT_ID=transporthub-e8f99` in `backend/.env`
3. Service account has `roles/bigquery.admin` role:
   https://console.cloud.google.com/iam-admin/iam?project=transporthub-e8f99

---

*Last updated: May 2026 — transporthub-e8f99*
