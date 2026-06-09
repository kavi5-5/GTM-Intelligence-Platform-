# Phase 1 — Project Proposal & Architecture Plan
## GTM Intelligence Platform

> **Document Type:** Pre-Implementation Proposal
> **Audience:** Project Manager, Stakeholders, Technical Lead
> **Phase:** Phase 1 — Design & Architecture
> **Project:** Enterprise GTM Intelligence Platform
> **GCP Project:** transporthub-e8f99
> **Date:** May 2026

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Problem Statement — Why This Project Exists](#2-problem-statement--why-this-project-exists)
3. [What is Dark Data](#3-what-is-dark-data)
4. [Proposed Solution Overview](#4-proposed-solution-overview)
5. [End-to-End Pipeline Architecture](#5-end-to-end-pipeline-architecture)
6. [Entity Extraction Approach for Dark Data](#6-entity-extraction-approach-for-dark-data)
7. [Data Sorting Strategy](#7-data-sorting-strategy)
8. [Technology Choices & Justification](#8-technology-choices--justification)
9. [What Will Be Built — Feature List](#9-what-will-be-built--feature-list)
10. [Risks & Mitigations](#10-risks--mitigations)
11. [Manager Q&A — How to Answer Key Questions](#11-manager-qa--how-to-answer-key-questions)
12. [Phase 1 Deliverables & Timeline](#12-phase-1-deliverables--timeline)

---

## 1. Executive Summary

Sales teams generate large volumes of conversations, meetings, and emails every day.
Most of this information is **never captured in CRM systems** — it exists only in
call recordings, email threads, and meeting notes. This is called **Dark Data**.

The GTM Intelligence Platform solves this by:

1. **Extracting structured signals** from unstructured conversation transcripts using Gemini AI
2. **Storing extracted signals** in Google BigQuery for querying and analytics
3. **Surfacing intelligence** across a live dashboard, risk monitor, and notification system
4. **Enabling natural language queries** — any business user can ask a question in plain English and get a BigQuery result with an AI-written business insight

**The result:** Sales managers and analysts gain visibility into deal health, customer
sentiment, and risk signals that were previously invisible.

---

## 2. Problem Statement — Why This Project Exists

### Current State (Before This Project)

```
What CRM captures today:          What CRM misses today:
──────────────────────────        ────────────────────────────────────
✅ Deal name                       ❌ Customer's tone in last call
✅ Deal value                      ❌ Budget concerns mentioned verbally
✅ Stage (Proposal, etc.)          ❌ Competitor mentioned by customer
✅ Close date                      ❌ Decision maker going on leave
✅ Last activity date              ❌ Customer intent (delay vs buy)
✅ Forecast category               ❌ Urgency of the situation
                                   ❌ Recommended next actions
                                   ❌ Sentiment trend over time
```

### The Business Impact of Ignoring Dark Data

| Problem | Business Cost |
|---------|--------------|
| Sales rep doesn't log risk signals from a call | Deal silently slips without manager awareness |
| Budget concern mentioned verbally but not in CRM | No escalation, deal lost without warning |
| Competitor offering discount not recorded | No competitive response prepared |
| Customer sentiment declining over 3 calls | No intervention until customer cancels |
| Manager reviews CRM and sees "Commit" | But call data shows customer is actually delaying |

### What We Need

A system that automatically reads unstructured conversation data, extracts
structured business signals, stores them in a queryable database, and surfaces
them as actionable alerts and risk scores — all in real time.

---

## 3. What is Dark Data

**Dark Data** is business information that exists in unstructured formats
and is never captured in structured systems like CRM.

### Sources of Dark Data in a Sales Organization

```
DARK DATA SOURCES
─────────────────────────────────────────────────────────
📞 Sales Call Recordings    → "Customer said budget frozen until Q3"
📧 Email Threads            → "CFO needs to review before approval"
📝 Meeting Notes            → "Competitor offered 20% discount"
💬 Chat Messages            → "They seem interested but hesitant"
📋 Support Tickets          → "Customer frustrated with onboarding"
📄 Proposal Feedback        → "Pricing is too high compared to alternatives"
─────────────────────────────────────────────────────────
All of this is valuable. None of it is in your database.
```

### Why Dark Data Matters

- **70% of business-critical information** exists only in unstructured formats
- Sales calls contain the **most honest signals** about deal health
- A customer will say things in a call that they will never type into a form
- Risk signals discovered early → intervention possible
- Risk signals discovered after deal is lost → too late

### Our Approach to Dark Data

We will convert dark data into **structured, queryable entities** using
Gemini AI — a process called **Entity Extraction**.

---

## 4. Proposed Solution Overview

### System at a Glance

```
┌──────────────────────────────────────────────────────────────────────┐
│                    GTM INTELLIGENCE PLATFORM                         │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│   USER INPUT                                                         │
│   ┌────────────────┐    ┌─────────────────────────────────────────┐  │
│   │ Business       │    │ Conversation Transcript                 │  │
│   │ Question       │    │ (paste from call / meeting notes)       │  │
│   │ (plain English)│    └─────────────────────────────────────────┘  │
│   └───────┬────────┘                    │                            │
│           │                             │                            │
│           ▼                             ▼                            │
│   ┌───────────────────────────────────────────────────────────────┐  │
│   │              GEMINI 2.5 FLASH AI ENGINE                       │  │
│   │  ┌──────────────────────┐   ┌──────────────────────────────┐  │  │
│   │  │  SQL Generation      │   │  Entity Extraction           │  │  │
│   │  │  NL → BigQuery SQL   │   │  Text → 9 Structured Fields  │  │  │
│   │  │  + Business Narrative│   │  (sentiment, risk, intent..) │  │  │
│   │  └──────────────────────┘   └──────────────────────────────┘  │  │
│   └───────────────────────────────────────────────────────────────┘  │
│                           │                                          │
│                           ▼                                          │
│   ┌───────────────────────────────────────────────────────────────┐  │
│   │              GOOGLE BIGQUERY (Cloud Database)                 │  │
│   │   opportunities table  │  signals table  │  transcripts table │  │
│   └───────────────────────────────────────────────────────────────┘  │
│                           │                                          │
│                           ▼                                          │
│   ┌───────────────────────────────────────────────────────────────┐  │
│   │                    INTELLIGENCE SURFACES                       │  │
│   │  Dashboard │ AI Analyst │ Opportunities │ Risk │ Notifications │  │
│   └───────────────────────────────────────────────────────────────┘  │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
```

---

## 5. End-to-End Pipeline Architecture

A **pipeline** is the complete journey data takes from the moment a user does
something (types a question, pastes a transcript) to the moment results appear
on screen and are stored in the database.

We are building **two pipelines** and **one read pipeline**.

---

### Pipeline A — Structured Query Pipeline

**Purpose:** Let any business user ask a question in plain English and get live
BigQuery data with an AI-written insight.

**Trigger:** User types a question on the Super Analyst page.

```
STEP 1 — USER TYPES A QUESTION
─────────────────────────────────────────────────────────
  "Which deals have been inactive for more than 20 days?"
                        │
                        ▼
STEP 2 — BACKEND FETCHES DATABASE SCHEMA
─────────────────────────────────────────────────────────
  System reads BigQuery to understand what tables and
  columns are available. This schema is passed to Gemini
  so it knows what data exists to write SQL against.

  Schema passed to AI:
  opportunities: deal_value, stage, risk_score, close_date...
  signals: signal_type, description, severity...
  transcripts: content, sentiment_score, risk_flags...
                        │
                        ▼
STEP 3 — GEMINI AI GENERATES SQL
─────────────────────────────────────────────────────────
  Gemini receives: question + schema + rules
  Gemini returns: a valid BigQuery SQL query

  Generated SQL:
  SELECT account_name, stage, deal_value,
    DATE_DIFF(CURRENT_DATE(), last_activity_date, DAY) AS days_inactive
  FROM gtm_intelligence.opportunities
  WHERE DATE_DIFF(CURRENT_DATE(), last_activity_date, DAY) >= 20
  ORDER BY days_inactive DESC
                        │
                        ▼
STEP 4 — SQL EXECUTES AGAINST BIGQUERY
─────────────────────────────────────────────────────────
  Backend sends SQL to BigQuery.
  BigQuery runs query against live data.
  Returns rows as structured results.
                        │
                        ▼
STEP 5 — GEMINI WRITES BUSINESS INSIGHT
─────────────────────────────────────────────────────────
  Gemini receives: question + SQL used + first 10 result rows
  Gemini returns: 2-4 sentence business narrative

  "Three opportunities have been inactive for over 20 days,
   with Acme Corp being the most concerning at 32 days.
   Immediate outreach is recommended to prevent Q2 pipeline
   slippage worth $250,000."
                        │
                        ▼
STEP 6 — DISPLAYED ON SCREEN
─────────────────────────────────────────────────────────
  User sees three sections:
  1. AI Business Insight (narrative)
  2. Generated SQL (for transparency)
  3. Results Table (live data from BigQuery)
```

---

### Pipeline B — Dark Data Pipeline

**Purpose:** Convert unstructured conversation transcripts into structured
business signals stored in BigQuery.

**Trigger:** User pastes a transcript on the Dark Data page.

```
STEP 1 — USER SUBMITS TRANSCRIPT
─────────────────────────────────────────────────────────
  User provides:
  - Opportunity ID: OPP-001 (optional, links signal to deal)
  - Transcript text: "Customer said budget is frozen, CFO
    reviewing until Q3. Competitor offered 20% discount.
    Team seems hesitant about the timeline..."
                        │
                        ▼
STEP 2 — GEMINI AI EXTRACTS ENTITIES
─────────────────────────────────────────────────────────
  System sends full transcript text to Gemini AI.
  Gemini reads the conversation as a sales intelligence
  expert and extracts 9 structured business entities.

  This is the ENTITY EXTRACTION step (details in Section 6).

  Extracted output:
  {
    sentiment:       "negative",
    sentiment_score: -0.7,
    risk_flags:      ["budget freeze", "competitor pressure"],
    intent:          "delay",
    urgency:         "high",
    forecast_impact: "negative",
    key_concerns:    ["pricing", "timeline"],
    action_items:    ["Schedule CFO call", "Send ROI doc"],
    summary:         "Deal at risk — budget frozen, competitor active."
  }
                        │
                        ▼
STEP 3A — SAVE TO BIGQUERY (if Opportunity ID given)
─────────────────────────────────────────────────────────
  signals table: one row per risk_flag detected
  ┌────────────┬────────────┬───────────────┬──────────┐
  │ signal_id  │ opp_id     │ description   │ severity │
  ├────────────┼────────────┼───────────────┼──────────┤
  │ uuid-001   │ OPP-001    │ budget freeze │ high     │
  │ uuid-002   │ OPP-001    │ competitor... │ high     │
  └────────────┴────────────┴───────────────┴──────────┘

  transcripts table: one row for the full conversation
  ┌──────────────┬─────────┬─────────────────┬───────────────┐
  │ transcript_id│ opp_id  │ sentiment_score │ risk_flags    │
  ├──────────────┼─────────┼─────────────────┼───────────────┤
  │ uuid-003     │ OPP-001 │ -0.7            │ [budget, ...]  │
  └──────────────┴─────────┴─────────────────┴───────────────┘
                        │
                        ▼
STEP 3B — DISPLAYED ON SCREEN (always)
─────────────────────────────────────────────────────────
  All 9 extracted entities shown immediately:
  - Sentiment chip (color-coded red/green/orange)
  - Sentiment meter bar (-1 to +1 scale)
  - Intent, Urgency, Forecast Impact chips
  - Risk Flags as red highlighted chips
  - Key Concerns as orange highlighted chips
  - Recommended Actions as a checklist
  - AI Summary paragraph
```

---

### Pipeline C — Dashboard Read Pipeline

**Purpose:** Show executive KPIs and charts by reading live BigQuery data
every time the Dashboard loads.

```
Dashboard page opens
        │
        ▼
5 queries run against BigQuery simultaneously:
        │
        ├── Query 1: COUNT deals, SUM pipeline value, AVG risk
        │           → Powers 4 KPI cards at top of dashboard
        │
        ├── Query 2: Pipeline value grouped by deal stage
        │           → Powers the bar chart
        │
        ├── Query 3: Signal counts by type and severity
        │           → Powers signal intelligence overview
        │
        ├── Query 4: Weekly average sentiment (last 12 weeks)
        │           → Powers the sentiment trend line chart
        │
        └── Query 5: Top 5 highest-risk open deals
                    → Powers the risk table at page bottom
```

---

## 6. Entity Extraction Approach for Dark Data

### What is Entity Extraction

Entity extraction is the process of identifying and pulling specific, named
pieces of information out of free-form text and converting them into a
structured format that can be stored, queried, and analyzed.

```
BEFORE EXTRACTION (unstructured — not queryable)
─────────────────────────────────────────────────
"The CFO mentioned the budget has been frozen and they won't
 move forward until Q3. They are also talking to another vendor
 who is cheaper. The team seems really concerned about timeline."

AFTER EXTRACTION (structured — fully queryable)
─────────────────────────────────────────────────
sentiment       = "negative"
sentiment_score = -0.72
risk_flags      = ["budget freeze", "competitor evaluation", "timeline concern"]
intent          = "delay"
urgency         = "high"
key_concerns    = ["budget", "pricing", "timeline"]
action_items    = ["Engage CFO", "Send competitive comparison"]
forecast_impact = "negative"
summary         = "Deal likely to slip to Q3 — budget frozen, competitor present."
```

### Chosen Approach: Zero-Shot AI Extraction

**What it means:** We give Gemini AI the raw transcript text plus a strict JSON
output schema. Gemini extracts all entities in a single API call — no training
data required, no custom ML model needed.

**Why this approach over alternatives:**

| Approach | What it is | Pros | Cons | Our Choice? |
|----------|-----------|------|------|-------------|
| **Zero-Shot AI (Gemini)** | Send text + schema to LLM, get JSON back | No training data needed, works immediately, understands context | API cost, rate limits | ✅ YES — Phase 1 |
| Rule-Based (regex) | Write rules like "if text contains 'budget'" | Fast, free, no API | Misses context, breaks on phrasing variations | ❌ Too brittle |
| Fine-Tuned ML Model | Train a custom NER model on labeled data | Very accurate, fast inference | Needs 1000+ labeled examples, months to build | ❌ Phase 3+ |
| Traditional NLP (spaCy) | Named entity recognition library | Open source, no API cost | Only finds people, places, orgs — not business signals | ❌ Wrong use case |

### The 9 Entities We Will Extract

| # | Entity | Type | What it captures | Example |
|---|--------|------|-----------------|---------|
| 1 | `sentiment` | Enum | Overall emotional tone | "negative" |
| 2 | `sentiment_score` | Float | Strength of sentiment | -0.72 |
| 3 | `risk_flags` | String Array | Specific risks mentioned | ["budget freeze", "competitor"] |
| 4 | `intent` | Enum | What customer plans to do | "delay" |
| 5 | `urgency` | Enum | How urgent is attention needed | "high" |
| 6 | `forecast_impact` | Enum | Effect on revenue forecast | "negative" |
| 7 | `key_concerns` | String Array | What customer worries about | ["pricing", "timeline"] |
| 8 | `action_items` | String Array | Recommended next steps | ["Call CFO", "Send ROI doc"] |
| 9 | `summary` | Generated text | One-sentence business summary | "Deal at risk — budget frozen." |

### Where Each Extracted Entity Goes

```
Entity              Saved to BigQuery?    Where               Used in App
──────────────────────────────────────────────────────────────────────────
sentiment           NO                   UI display only     Sentiment chip
sentiment_score     YES                  transcripts table   Dashboard trend chart
risk_flags          YES (×2)             transcripts + signals Risk Monitor, Alerts
intent              NO*                  UI display only     Intent chip
urgency             YES (as severity)    signals.severity    Risk Monitor filter
forecast_impact     NO*                  UI display only     Forecast chip
key_concerns        NO*                  UI display only     Key Concerns chips
action_items        NO*                  UI display only     Action Items list
summary             NO*                  UI display only     Summary paragraph

* Phase 2 will add storage for all remaining entities
```

---

## 7. Data Sorting Strategy

Once data is extracted and stored, how we sort it determines what users see
first. All sorting decisions are driven by **business priority** — the most
urgent, highest-risk information always appears at the top.

### Sorting Rules by Page

| Page | Data Sorted | Sort Rule | Business Reason |
|------|-------------|-----------|-----------------|
| **Dashboard — KPIs** | Aggregated numbers | No sort — single row | Totals and averages |
| **Dashboard — Pipeline Chart** | Deal stages | By total value DESC | Biggest revenue stages first |
| **Dashboard — Risk Table** | Open deals | By risk_score DESC, top 5 | Worst deals get attention first |
| **Dashboard — Sentiment Chart** | Weekly averages | By week DESC, last 12 | Most recent sentiment first |
| **Opportunities** | All deals | By risk_score DESC | Highest-risk deals at top |
| **Risk Monitor** | High-risk deals | By risk_score DESC (≥70%) | Most dangerous deals first |
| **Signals Feed** | All signals | By extracted_at DESC | Most recently detected risks first |
| **Notifications** | All alerts | By priority (high→medium→low) | Most urgent alerts first |
| **Dark Data** | Extracted entities | No sort — instant display | Results shown as extracted |

### Notification Priority Logic

Notifications are generated from 3 different business rules and then sorted
into a unified priority queue:

```
Rule 1: Deals with no activity for 20+ days
         → Priority: HIGH if inactive 30+ days
         → Priority: MEDIUM if inactive 20-29 days

Rule 2: Deals with risk_score ≥ 0.75
         → Priority: HIGH (always — high risk = urgent)

Rule 3: Deals closing within 14 days
         → Priority: HIGH if closing within 3 days
         → Priority: MEDIUM if closing within 4-14 days

Final combined sort:
  HIGH priority alerts first
  MEDIUM priority alerts second
  LOW priority alerts last
  Within same priority: most urgent business case first
```

---

## 8. Technology Choices & Justification

| Technology | Role | Why Chosen |
|------------|------|------------|
| **Google BigQuery** | Cloud data warehouse | Handles large data volumes, analytical SQL, integrates natively with Gemini, free 1TB/month queries |
| **Gemini 2.5 Flash** | AI engine | Google's latest model, understands sales context, returns structured JSON, no training needed |
| **Node.js + Express** | Backend API | Lightweight, fast, excellent BigQuery and Gemini SDK support |
| **React + TypeScript** | Frontend | Component-based UI, type safety, MUI design system |
| **GCP Service Account** | Authentication | Secure machine-to-machine auth, no passwords in code |
| **BigQuery Load Jobs** | Data insertion | Free-tier compatible, no streaming costs, reliable batch insert |

---

## 9. What Will Be Built — Feature List

### Phase 1 Deliverables

| Feature | Description | Data Source |
|---------|-------------|-------------|
| **Executive Dashboard** | KPI cards, pipeline bar chart, sentiment trend chart, risk table | BigQuery — opportunities + transcripts + signals |
| **Super Analyst** | Natural language → AI SQL → live results + business narrative | BigQuery + Gemini |
| **Opportunities Browser** | Filterable deal table with risk scores | BigQuery — opportunities |
| **Risk Monitor** | High-risk deals (risk ≥ 70%) + associated signals | BigQuery — opportunities + signals |
| **Dark Data Analyzer** | Paste transcript → AI extracts 9 entities → shows on screen + saves to BigQuery | Gemini + BigQuery |
| **Notifications** | Rule-based AI alerts for inactive, high-risk, and closing-soon deals | BigQuery — all tables |

---

## 10. Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Gemini API rate limit hit | Medium | Medium | Auto-retry with backoff + fallback to 3 alternative models |
| Gemini returns malformed JSON | Low | Medium | JSON.parse wrapped in try/catch, graceful error message shown |
| BigQuery returns wrapped objects ({value:...}) | Certain | High | sanitizeRow() function unwraps all values before sending to frontend |
| Free-tier BigQuery blocks streaming inserts | Certain | High | Use Load Jobs (NDJSON file upload) instead — free-tier compatible |
| Service account key exposed | Low | Critical | Key in .gitignore, never committed to GitHub |
| Gemini model unavailable (503) | Low | Medium | Automatic fallback chain: 2.5-flash → 2.5-flash-lite → 2.5-pro → 2.0-flash |

---

## 11. Manager Q&A — How to Answer Key Questions

### Q: "What is the E2E Pipeline Architecture?"

> "We are building a three-layer pipeline. In Layer 1, data enters from two
> sources — structured CRM data loaded into BigQuery, and unstructured
> conversation transcripts submitted by users. In Layer 2, our backend
> processes this data using Gemini AI — either generating SQL from plain
> English questions, or extracting structured signals from transcript text.
> In Layer 3, extracted signals are stored in BigQuery and surfaced across
> six application pages: a dashboard, AI analyst, opportunities browser,
> risk monitor, dark data analyzer, and notifications system."

---

### Q: "How will you discover entities from dark data?"

> "We will use zero-shot AI extraction. This means we send the raw transcript
> to Gemini AI with a strict JSON schema — 9 specific fields we want extracted.
> Gemini reads the full context of the conversation, understands sales language
> without any training, and returns a structured JSON object. No labeled
> training data is required. The 9 entities are: sentiment, sentiment score,
> risk flags, customer intent, urgency level, forecast impact, key concerns,
> recommended action items, and a one-sentence business summary."

---

### Q: "How will you sort the extracted data?"

> "All sorting decisions are driven by business priority. On every page, the
> highest-risk deals appear at the top, sorted by risk score descending.
> Signals are sorted by extraction time, newest first. Notifications are
> sorted into a priority queue — high urgency first, then medium, then low —
> regardless of when they were created. This ensures that the most critical
> information is always visible immediately without scrolling."

---

### Q: "Why BigQuery instead of a regular database?"

> "BigQuery is Google's analytical data warehouse. Unlike a regular database
> such as MySQL or PostgreSQL, BigQuery is designed for analytical queries —
> aggregations, joins across millions of rows, weekly trend calculations.
> It also integrates natively with our AI stack and gives us 1TB of free
> queries per month. For a sales intelligence platform that needs to calculate
> sentiment trends, risk distributions, and pipeline forecasts, BigQuery is
> the right tool."

---

### Q: "Why Gemini AI?"

> "Gemini understands natural business language out of the box, with no
> training data required. For entity extraction, we give it a transcript and
> a JSON schema and it extracts all 9 entities in a single API call. For the
> AI analyst feature, it converts plain English questions into valid BigQuery
> SQL and writes business narratives from query results. No other approach
> delivers this breadth of capability without a large labeled dataset and
> months of ML training."

---

### Q: "What happens if the AI gives a wrong answer?"

> "For SQL generation, the SQL runs against real BigQuery data, so wrong SQL
> either returns no results or a query error — both of which are surfaced to
> the user clearly. For entity extraction, we validate the JSON structure
> before saving — if Gemini returns an invalid format, the error is caught and
> shown to the user without corrupting the database. In Phase 2, we can add
> human review workflows for high-stakes signals."

---

## 12. Phase 1 Deliverables & Timeline

### Deliverables

| Deliverable | Description | Status |
|-------------|-------------|--------|
| GCP project setup | BigQuery dataset, service account, APIs enabled | Planned |
| Database schema | 3 tables: opportunities, signals, transcripts | Planned |
| Sample data | 8 opportunities, 5 signals, 3 transcripts seeded | Planned |
| Backend API | 5 routes: dashboard, analyst, opportunities, signals, notifications | Planned |
| Gemini AI service | NL→SQL, entity extraction, narrative generation with retry logic | Planned |
| BigQuery service | runQuery, insertRows (Load Jobs), getSchema, sanitizeRow | Planned |
| Frontend application | 6 pages with MUI design system | Planned |
| Documentation | Technical docs, GCP guide, data science guide, pipeline guide | Planned |

### Proposed Timeline

| Week | Focus | Key Output |
|------|-------|------------|
| Week 1 | GCP setup, BigQuery schema, seed data | Live database with sample data |
| Week 2 | Backend API + Gemini integration | All 5 API routes working |
| Week 3 | Frontend — Dashboard + Opportunities + Risk Monitor | 3 pages live |
| Week 4 | Frontend — Super Analyst + Dark Data + Notifications | All 6 pages live |
| Week 5 | Testing, error handling, documentation | Production-ready build |

### Success Criteria for Phase 1

| Criteria | Measure |
|----------|---------|
| Dashboard loads with real BigQuery data | All 4 KPI cards show accurate numbers |
| Super Analyst works end to end | User types question → SQL generated → results shown → narrative written |
| Dark Data extraction works | Transcript pasted → 9 entities extracted → signals saved to BigQuery |
| Notifications are accurate | Inactive, high-risk, and closing deals all trigger alerts |
| No secrets in codebase | service-account-key.json excluded from all commits |

---

*GTM Intelligence Platform — Phase 1 Proposal*
*GCP Project: transporthub-e8f99 | Prepared: May 2026*
