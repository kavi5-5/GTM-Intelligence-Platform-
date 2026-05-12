# GCP Usage Guide — What, Why & What To Do Next

> This document explains exactly what Google Cloud Platform (GCP) does in this project,
> why each service is used, and what actions you need to take.

---

## Table of Contents

1. [What is GCP in Simple Terms](#1-what-is-gcp-in-simple-terms)
2. [How GCP Fits Into This Project](#2-how-gcp-fits-into-this-project)
3. [GCP Service 1 — BigQuery](#3-gcp-service-1--bigquery)
4. [GCP Service 2 — Gemini AI](#4-gcp-service-2--gemini-ai)
5. [GCP Service 3 — Service Account (IAM)](#5-gcp-service-3--service-account-iam)
6. [Your Current Status — What's Done vs What's Left](#6-your-current-status--whats-done-vs-whats-left)
7. [What You Can Do Next](#7-what-you-can-do-next)
8. [Mental Model — How It All Connects](#8-mental-model--how-it-all-connects)

---

## 1. What is GCP in Simple Terms

**GCP (Google Cloud Platform)** is Google's cloud computing service — the same infrastructure
that powers Google Search, Gmail, and YouTube.

Instead of running a database and AI on your own computer (which is slow, limited, and only
available on your machine), GCP lets you use Google's powerful servers in the cloud.

```
WITHOUT GCP                          WITH GCP
─────────────────────                ──────────────────────────────────
Data stored in your laptop           Data stored in Google's cloud (BigQuery)
AI runs on your CPU (slow)           AI runs on Google's TPUs (instant)
App only works on your machine       App can work from anywhere in the world
You manage the server                Google manages everything for you
```

In this project, **your laptop runs the app** (React + Node.js), but **Google's cloud handles
the data and intelligence**.

---

## 2. How GCP Fits Into This Project

```
┌──────────────────────────────────────────────────────────────────┐
│                        YOUR LAPTOP                               │
│                                                                  │
│   ┌─────────────────┐          ┌───────────────────────┐        │
│   │  React Frontend  │ ──HTTP──► │  Node.js Backend     │        │
│   │  localhost:3000  │          │  localhost:5000       │        │
│   └─────────────────┘          └──────────┬────────────┘        │
│                                            │                     │
└────────────────────────────────────────────┼─────────────────────┘
                                             │
                              ───────────────┼───────────────
                                    INTERNET │
                              ───────────────┼───────────────
                                             │
                   ┌─────────────────────────┼──────────────────────┐
                   │          GOOGLE CLOUD PLATFORM (GCP)           │
                   │                         │                      │
                   │         ┌───────────────┴──────────────┐       │
                   │         │                              │       │
                   │         ▼                              ▼       │
                   │  ┌─────────────┐            ┌──────────────┐  │
                   │  │  BigQuery   │            │  Gemini AI   │  │
                   │  │  (Database) │            │ (Intelligence│  │
                   │  │             │            │   Engine)    │  │
                   │  │ gtm_intelligence          │              │  │
                   │  │ ├─opportunities│           │ 1.5-flash    │  │
                   │  │ ├─signals    │            │              │  │
                   │  │ └─transcripts│            └──────────────┘  │
                   │  └─────────────┘                               │
                   │                                                 │
                   └─────────────────────────────────────────────────┘

Project ID: transporthub-e8f99
```

---

## 3. GCP Service 1 — BigQuery

### What is BigQuery?

BigQuery is Google's **cloud data warehouse** — think of it as a super-powered database
that lives in Google's servers. It can query millions of rows in seconds.

### What BigQuery does in this project

It stores all your sales intelligence data across 3 tables:

```
Dataset: gtm_intelligence
│
├── opportunities     ← Your CRM deals (8 rows seeded)
│   Columns: opportunity_id, account_name, deal_value, stage,
│            close_date, last_activity_date, forecast_category, risk_score
│
├── signals           ← AI-extracted risk flags per deal (5 rows seeded)
│   Columns: signal_id, opportunity_id, signal_type,
│            description, severity, extracted_at
│
└── transcripts       ← Call/meeting conversation records (3 rows seeded)
    Columns: transcript_id, opportunity_id, speaker,
             content, sentiment_score, risk_flags, created_at
```

### Which app pages use BigQuery

| Page | What it fetches from BigQuery |
|------|-------------------------------|
| Dashboard | All KPIs, pipeline totals, stage counts, sentiment trends |
| Super Analyst | Runs AI-generated SQL queries live against all tables |
| Opportunities | Lists all deals with filters (stage, risk score) |
| Risk Monitor | High-risk deals (risk_score ≥ 0.7) + their signals |
| Notifications | Inactive deals, closing soon deals, high-risk deals |
| Dark Data | Saves new transcripts + signals after AI extraction |

### How your backend talks to BigQuery

Your backend uses the `@google-cloud/bigquery` Node.js SDK.
The key function is in `backend/src/services/bigquery.js`:

```javascript
// Every page uses this to get data:
const rows = await runQuery(`
  SELECT * FROM gtm_intelligence.opportunities
  WHERE risk_score >= 0.7
  ORDER BY risk_score DESC
`);
```

Authentication is handled by the **service account key** file at
`backend/service-account-key.json`.

### BigQuery Console Link

View your live tables and run SQL manually here:
🔗 https://console.cloud.google.com/bigquery?project=transporthub-e8f99

---

## 4. GCP Service 2 — Gemini AI

### What is Gemini AI?

Gemini is Google's large language model (LLM) — similar to ChatGPT but built by Google.
It reads text, understands context, and generates intelligent responses.

### What Gemini does in this project

Gemini is used in **3 specific ways**, all inside `backend/src/services/gemini.js`:

---

#### Job 1: Natural Language → SQL (Super Analyst page)

```
You type:  "Which deals have been inactive for more than 20 days?"
              │
              ▼
        Gemini receives:
        - Your question
        - The BigQuery table schemas (column names + types)
              │
              ▼
        Gemini generates:
        SELECT account_name, stage, deal_value,
               DATE_DIFF(CURRENT_DATE(), last_activity_date, DAY) AS days_inactive
        FROM gtm_intelligence.opportunities
        WHERE DATE_DIFF(CURRENT_DATE(), last_activity_date, DAY) >= 20
        ORDER BY days_inactive DESC
              │
              ▼
        Backend runs this SQL on BigQuery → returns rows to frontend
```

---

#### Job 2: Business Narrative (Super Analyst page — after results)

```
After the SQL runs and returns data rows:
              │
              ▼
        Gemini receives:
        - Original question
        - The SQL that was run
        - First 10 rows of results
              │
              ▼
        Gemini writes:
        "Three opportunities have been inactive for over 20 days, with
         Acme Corp being the most concerning at 32 days. Immediate outreach
         is recommended to prevent pipeline slippage."
              │
              ▼
        Shown as "AI Business Insight" card on screen
```

---

#### Job 3: Signal Extraction (Dark Data / Transcripts page)

```
You paste:  "Customer said the budget is frozen until Q3 and
             they are also talking to a competitor..."
              │
              ▼
        Gemini analyzes the text and returns structured JSON:
        {
          "sentiment": "negative",
          "sentiment_score": -0.7,
          "risk_flags": ["budget freeze", "competitor evaluation"],
          "intent": "delay",
          "urgency": "high",
          "action_items": ["Schedule CFO call", "Send competitive comparison"],
          "summary": "Customer is likely to delay due to budget constraints."
        }
              │
              ▼
        Shown on screen + saved to BigQuery signals & transcripts tables
```

### Gemini Model Used

| Setting | Value |
|---------|-------|
| Model | `gemini-1.5-flash` |
| Set in | `backend/.env` → `GEMINI_MODEL=gemini-1.5-flash` |
| API Key | `backend/.env` → `GEMINI_API_KEY=AIzaSyCLHFsCB8TKslBn__9De0qwJWhdK6OWq2c` |
| Free Tier | 15 requests/minute, 1,500 requests/day |

### Why gemini-1.5-flash (not 2.0)?

`gemini-2.0-flash` requires billing enabled — it has **0 free quota** on new projects.
`gemini-1.5-flash` works on the free tier with no billing needed.

### Gemini Console Links

| What | Link |
|------|------|
| Manage API Keys | https://aistudio.google.com/app/apikey |
| Check usage / rate limits | https://ai.dev/rate-limit |
| Model documentation | https://ai.google.dev/gemini-api/docs/models/gemini |

### Auto-Retry on Rate Limits

The `callGemini()` function in `gemini.js` automatically retries up to 3 times
if you hit the rate limit, waiting the exact number of seconds Google says to wait:

```
Request sent → 429 Rate Limit error
                │
                ▼
         Wait 56 seconds (from error response)
                │
                ▼
         Retry automatically → Success
```

---

## 5. GCP Service 3 — Service Account (IAM)

### What is a Service Account?

A service account is a **special Google identity for your backend app** — not a human user,
but a "robot user" that has specific permissions to use GCP services.

Think of it like a staff badge — your Node.js backend wears this badge to prove to
Google's servers that it has permission to read/write BigQuery.

### Your Service Account

| Property | Value |
|----------|-------|
| Name | `gtm-backend` |
| Email | `gtm-backend@transporthub-e8f99.iam.gserviceaccount.com` |
| Role | `roles/bigquery.admin` (can read + write all BigQuery tables) |
| Key file | `backend/service-account-key.json` |
| Referenced in `.env` | `GOOGLE_APPLICATION_CREDENTIALS=./service-account-key.json` |

### How it works

```
Node.js Backend starts
        │
        ▼
Reads service-account-key.json   ← JSON file with private key
        │
        ▼
BigQuery SDK uses this key to authenticate with Google
        │
        ▼
Google verifies: "Yes, gtm-backend service account has bigquery.admin role"
        │
        ▼
Queries are allowed ✅
```

### View it in the Console

🔗 https://console.cloud.google.com/iam-admin/serviceaccounts?project=transporthub-e8f99

### IMPORTANT: Security Rules

- **NEVER commit** `service-account-key.json` to Git
- **NEVER share** the key file publicly
- It is already listed in `.gitignore` — it will not be pushed to GitHub
- If the key is ever exposed, regenerate it immediately at the link above

---

## 6. Your Current Status — What's Done vs What's Left

### ✅ Fully Done — No Action Needed

| Task | Status |
|------|--------|
| GCP project created | ✅ `transporthub-e8f99` |
| BigQuery API enabled | ✅ |
| Generative Language API enabled | ✅ |
| Service account created | ✅ `gtm-backend` |
| Service account key downloaded | ✅ `backend/service-account-key.json` |
| `.env` configured | ✅ All values filled in |
| BigQuery dataset created | ✅ `gtm_intelligence` |
| BigQuery tables created | ✅ opportunities, signals, transcripts |
| Sample data seeded | ✅ 8 + 5 + 3 rows |
| Gemini API key configured | ✅ |
| Backend running | ✅ `localhost:5000` |
| Frontend running | ✅ `localhost:3000` |
| BigQuery `{value}` bug fixed | ✅ `sanitizeRow()` in bigquery.js |
| Free-tier insert bug fixed | ✅ Using Load Jobs instead of streaming |
| Gemini rate limit handling | ✅ Auto-retry with backoff |

### ⚠️ Optional — Only If You Need It

| Task | Why | Action |
|------|-----|--------|
| Enable Billing | Required for DML queries + gemini-2.0-flash | https://console.cloud.google.com/billing?project=transporthub-e8f99 |
| Add real sales data | Replace sample rows with actual deals | Edit `seedBigQuery.js` → `npm run seed` |
| Deploy to internet | Make app accessible beyond localhost | See Section 7 |

---

## 7. What You Can Do Next

### Option A — Add Real Data to BigQuery

Replace the sample data in `backend/src/scripts/seedBigQuery.js` with your
actual sales opportunities. Then run:

```powershell
cd c:\Users\kavi\Fullstack-gcp-bigquery\backend
npm run seed
```

Your Dashboard, Opportunities, and Risk Monitor pages will immediately
show the real data.

---

### Option B — Enable Billing (Unlock Full Features)

Go to: https://console.cloud.google.com/billing?project=transporthub-e8f99

GCP gives **$300 free credit** to new accounts. With billing enabled:
- Use `gemini-2.0-flash` (faster, smarter)
- Use BigQuery DML INSERT/UPDATE/DELETE directly
- Use BigQuery Streaming Insert (real-time data)
- Deploy to Cloud Run (hosting)

---

### Option C — Deploy the App to the Internet

**Deploy Backend to Cloud Run (Google's serverless hosting):**

```cmd
cd c:\Users\kavi\Fullstack-gcp-bigquery\backend
gcloud run deploy gtm-backend --source . --region us-central1 --allow-unauthenticated
```

**Deploy Frontend to Firebase Hosting:**

```cmd
cd c:\Users\kavi\Fullstack-gcp-bigquery\frontend
npm run build
firebase deploy
```

Console link: https://console.cloud.google.com/run?project=transporthub-e8f99

---

### Option D — Add More BigQuery Tables

Examples of tables you could add to expand the platform:

| Table | Purpose |
|-------|---------|
| `accounts` | Company-level data (industry, ARR, health score) |
| `contacts` | Individual people at each account |
| `activities` | Calls, emails, meetings log |
| `forecasts` | Monthly/quarterly forecast snapshots |
| `competitors` | Competitor mentions + win/loss tracking |

Follow the steps in `docs/DOCUMENTATION.md` → Section 10.

---

### Option E — Schedule Automatic Data Refresh

In BigQuery you can create **Scheduled Queries** that run SQL on a timer
and update your tables automatically.

Console: https://console.cloud.google.com/bigquery/scheduled-queries?project=transporthub-e8f99

---

## 8. Mental Model — How It All Connects

```
USER ACTION                 WHAT HAPPENS                    WHERE IN GCP
───────────────────────────────────────────────────────────────────────────

Open Dashboard         →   Node.js queries BigQuery     →  BigQuery
                           returns KPIs, charts, risks

Type a question        →   Node.js sends to Gemini       →  Gemini API
in Super Analyst           Gemini writes SQL
                           Node.js runs SQL on BigQuery  →  BigQuery
                           Gemini writes narrative       →  Gemini API
                           All shown on screen

Paste a transcript     →   Node.js sends to Gemini       →  Gemini API
in Dark Data               Gemini extracts signals JSON
                           Node.js saves to BigQuery     →  BigQuery
                           Results shown on screen

Open Notifications     →   Node.js runs 3 SQL rules      →  BigQuery
                           Builds alert list from results
                           Shown with priority badges
```

---

## Summary

| GCP Service | What it replaces | What it does in this project |
|-------------|------------------|------------------------------|
| **BigQuery** | Local database (MySQL/SQLite) | Stores and queries all sales data in the cloud |
| **Gemini AI** | Manual data analysis | Converts questions to SQL, extracts signals, writes insights |
| **Service Account** | Username/password auth | Lets your Node.js backend securely access GCP services |

**Your project is 100% working right now.** GCP is already fully integrated.
The app reads live data from BigQuery and uses real Gemini AI for every query.

---

*Project: transporthub-e8f99 | Last updated: May 2026*
