# Production-Grade Architecture — Research & Design
## Based on Manager Feedback (Sanket Maheshwari)

> **Manager Feedback Summary:**
> 1. Add Cloud DLP between L1 and L2 — no PII to Gemini directly
> 2. Notification layer after L5 — open source standards, flexible integration
> 3. No DAG to enforce execution order
> 4. No explicit failure handling paths
> 5. Make architecture visually clear
>
> **Date:** May 2026

### Scope clarification (May 2026 — Akbar / team)

| In scope | Out of scope |
|----------|----------------|
| Pipeline L0–L4: dark data ingest → DLP → Gemini **entity extraction** → BigQuery | **Super Analyst** (NL question → ad-hoc SQL → narrative UI) |
| **L5:** Microsoft **Power BI** on BigQuery (dashboards only) | **NL2SQL agent** layer (Sanket idea — not required if Power BI + rules suffice) |
| **L6:** **Notification engine** — fixed SQL rules on L4, Pub/Sub, Slack/email | Custom React/Node production frontend |
| Dark data “search” for alerts = query **structured** `signals` / `transcripts` / `opportunities` after M1 | Ad-hoc natural-language query over dark data |

**Notifications do not need NL2SQL.** The engine runs predefined BigQuery rules (inactive deals, high risk, closing soon) and optionally uses Gemini to **word** an alert from row data — not to invent SQL from user questions.

**Old docs** (`PHASE1-PROPOSAL.md`, repo `analyst` route) describe a broader prototype; align delivery to Power BI + notification engine unless the RFP is formally reopened.

### Official solution slides — Phase 1 vs Phase 2 (Fractal RFP)

These are **not** the same as “Phase 2” feature-engineering notes inside `PHASE1-PROPOSAL.md`. The RFP uses two solution phases:

#### Phase 1 — *Deciphering Dark Data · Extract signals into queryable database*

| RFP stage | What it does | Maps to our layers |
|-----------|----------------|-------------------|
| **INGEST** | Speech-to-Text (diarization), GCS raw transcripts / support tickets / GDrive, preprocessing (temporal resolution, topic segmentation, speaker resolution, **PII redaction**) | L0–L1 (+ L1.5 DLP) |
| **AI EXTRACT** | Vertex Gemini (function calling), NER + schema validation, risk scores, sentiment/intent, **Vector Search (ANN)** for retrieval | L2 |
| **NORMALIZE** | Embeddings, CRM matching, entity resolution | L3 |
| **Store** | **BigQuery** + row-level security | L4 (Milestone 1) |
| **Outputs** | Feeds **Proactive Intelligence Engine** + **Leadership Pulse Dashboard** | Data handoff to M2 + M3 |

**No NL2SQL. No Super Analyst.** Vector search here supports **retrieval** (e.g. matching conversation segments), not ad-hoc user SQL.

#### Phase 2 — *Proactive Intelligence Engine · Dark data enhanced signal detection & notification*

This is what **Akbar meant** for “notification engine” — not Sanket’s NL2SQL layer.

| RFP layer | What it does | Maps to our stack |
|-----------|----------------|-------------------|
| **L1 — Signal gap detection** (rules) | Commitment extraction, CRM staleness (e.g. commitment but no CRM update in 24h), entity risk flags, threshold config (Firestore) | L6 rules on BQ + config store |
| **L2 — User intelligence config** | Subscriptions, alert guardrails, **ANN hybrid retrieval**, IAM by persona (seller / manager / leadership) | L6 + Firestore + Vertex Vector Search |
| **L3 — Notification agent (Gemini)** | **OBSERVE → REASON → PLAN → ACT** on gaps; enrich with dark-data quotes; channels Email / Chat / CRM read-only | Cloud Functions + Gemini + Pub/Sub (not NL2SQL) |
| **A/B test** | Control vs treatment (with vs without dark data enrichment); acceptance rate, coverage, tokens | Product metric — not a pipeline layer |

**Channels:** Email, Chat, CRM (read only) — aligns with **no custom web app**; Leadership Pulse stays **Power BI**.

#### How this maps to milestones (Jaganath)

| Milestone | RFP alignment | Build focus |
|-----------|---------------|-------------|
| **M1** | **Phase 1** through BigQuery | Ingest → DLP → extract → normalize → BQ |
| **M2** | **Phase 2** Proactive Intelligence Engine | L1/L2/L3 notification stack (upgrade from simple `notifications.js` rules) |
| **M3** | **Phase 1 output** — Leadership Pulse Dashboard | **Power BI** on L4 (can run parallel with M2 after M1) |

#### Sanket vs official slides

| Idea | On RFP slides? | Verdict |
|------|----------------|---------|
| NL2SQL agent / user query over dark data | **No** | Out of scope (Akbar confirmed) |
| Gemini in notifications | **Yes** — L3 Notification **Agent** | In scope for **M2**, but agent **plans and sends alerts**, does not generate ad-hoc SQL for users |
| Vector search | **Yes** — Phase 1 + L2 ANN retrieval | In scope for matching segments to rules/subscriptions, **not** Super Analyst |

---

## Table of Contents

1. [What Changed and Why](#1-what-changed-and-why)
2. [Addition 1 — Cloud DLP (PII Protection)](#2-addition-1--cloud-dlp-pii-protection)
3. [Addition 2 — Notification Layer](#3-addition-2--notification-layer)
4. [Addition 3 — DAG Orchestration](#4-addition-3--dag-orchestration)
5. [Addition 4 — Failure Handling Paths](#5-addition-4--failure-handling-paths)
6. [Revised Architecture — All 8 Layers](#6-revised-architecture--all-8-layers)
7. [New Layer Diagram (Text)](#7-new-layer-diagram-text)

---

## 1. What Changed and Why

### MVP vs Production Grade

| Concern | MVP (Phase 1) | Production Grade |
|---------|--------------|-----------------|
| PII in transcripts | Sent directly to Gemini | Scanned + masked by Cloud DLP first |
| Execution order | Linear code, no enforcement | DAG via Cloud Workflows / Composer |
| Failure handling | Basic try/catch, 500 error | DLQ + retry + alert + error log |
| Notifications | Rule-based SQL queries | Event-driven, open standards, multi-channel |
| Compliance | Not addressed | GDPR/HIPAA ready via DLP + CMEK |

---

## 2. Addition 1 — Cloud DLP (PII Protection)

### What is PII?

PII = **Personally Identifiable Information** — data that can identify a real person.

In sales call transcripts, PII appears naturally:
```
"John Smith called from +1-415-555-0123 and his email is john@acme.com.
 He mentioned his SSN ends in 4521 and his card is 4111-XXXX-XXXX."
```

If this text goes directly to Gemini AI (an external API), we have:
- **GDPR violation** — EU personal data sent to third party without consent
- **HIPAA violation** — if health data is mentioned
- **Security risk** — PII in AI logs, training data

### What is Cloud DLP?

**Cloud Data Loss Prevention (DLP)** is a GCP service that:
1. Scans text for 150+ PII types (names, emails, phones, SSNs, credit cards, IDs)
2. De-identifies it using one of several methods before it leaves your system

### De-identification Methods

| Method | Input | Output | Use Case |
|--------|-------|--------|----------|
| **Redact** | John Smith | `[REDACTED]` | Maximum privacy |
| **Mask** | john@acme.com | `xxxx@xxxx.xxx` | Partial visibility |
| **Replace with token** | +1-415-555-0123 | `[PHONE_NUMBER_1]` | ✅ Best for us |
| **Pseudonymization** | John Smith | `abc123xyz` | Reversible, auditable |
| **Encrypt (FPE)** | 4111-XXXX | `7823-XXXX` | Format-preserving |

### Our Approach — Token Replacement

```
BEFORE DLP (raw transcript in Bucket 1):
"Hi, this is Sarah Johnson from Acme Corp, my email is sarah@acme.com.
 Our CFO Tom Williams mentioned the budget is frozen until Q3."

AFTER DLP (de-identified transcript sent to Gemini):
"Hi, this is [PERSON_NAME_1] from [ORGANIZATION_1], my email is [EMAIL_1].
 Our CFO [PERSON_NAME_2] mentioned the budget is frozen until Q3."

Gemini reads the de-identified text and still correctly extracts:
  risk_flags: ["budget freeze", "Q3 delay"]
  intent: "delay"
  urgency: "high"
  (PII is gone, business signals are preserved)
```

### What DLP Stores (Audit Log)

DLP does NOT store the actual PII values. It logs:
- What categories of PII were found: `PERSON_NAME`, `EMAIL_ADDRESS`, `PHONE_NUMBER`
- How many instances: `2 PERSON_NAME found`
- Which transcript was scanned: `transcript_id`
- De-identification method applied

This audit log goes to **BigQuery `dlp_audit_log` table** for compliance reporting.

### Cloud DLP API Call

```javascript
// In a new service: backend/src/services/dlp.js
const { DlpServiceClient } = require('@google-cloud/dlp');
const dlp = new DlpServiceClient();

async function deidentifyTranscript(transcriptText) {
  const [response] = await dlp.deidentifyContent({
    parent: `projects/${process.env.GCP_PROJECT_ID}/locations/global`,
    deidentifyConfig: {
      infoTypeTransformations: {
        transformations: [{
          primitiveTransformation: {
            replaceWithInfoTypeConfig: {}  // Replace with [INFO_TYPE] token
          }
        }]
      }
    },
    inspectConfig: {
      infoTypes: [
        { name: 'PERSON_NAME' },
        { name: 'EMAIL_ADDRESS' },
        { name: 'PHONE_NUMBER' },
        { name: 'CREDIT_CARD_NUMBER' },
        { name: 'US_SOCIAL_SECURITY_NUMBER' },
        { name: 'ORGANIZATION_NAME' },
      ]
    },
    item: { value: transcriptText }
  });

  return {
    deidentifiedText: response.item.value,
    findings: response.overview.transformedBytes
  };
}
```

### Where DLP Sits in the Pipeline

```
Bucket 1 (raw transcript)
        │
        ▼
  Cloud DLP API
  ├── Scan for PII
  ├── Replace with tokens
  └── Write audit log → BigQuery dlp_audit_log
        │
        ▼
Bucket 2 (de-identified transcript)
        │
        ▼
  Gemini AI (never sees real PII)
```

### GCP Service Details

| Property | Value |
|----------|-------|
| Service name | Cloud Data Loss Prevention |
| API | `dlp.googleapis.com` |
| Pricing | $1 per GB inspected (first 1GB/month free) |
| Compliance | GDPR, HIPAA, PCI-DSS ready |
| Console | https://console.cloud.google.com/security/dlp |

---

## 3. Addition 2 — Notification Layer

### Manager's Requirement

> "Notification layer which follows open source standards — flexible integration"

This means: notifications should not be locked to one channel (email only, or Slack only). Any external system should be able to subscribe and receive events.

### Open Source Standard: CloudEvents

**CloudEvents** is a CNCF (Cloud Native Computing Foundation) open standard for describing event data in a common format. It is supported by:
- Google Cloud Pub/Sub
- Apache Kafka
- Knative
- Azure Event Grid
- Slack, PagerDuty, and hundreds of tools

A CloudEvent looks like:
```json
{
  "specversion": "1.0",
  "type": "com.salespipeline.signal.high-risk",
  "source": "//pipeline/signals-service",
  "id": "SIG-a1b2c3",
  "time": "2026-05-18T07:15:00Z",
  "datacontenttype": "application/json",
  "data": {
    "opportunity_id": "OPP-001",
    "account_name": "Acme Corp",
    "deal_value": 250000,
    "signal": "budget freeze",
    "severity": "high",
    "risk_score": 0.82
  }
}
```

### Notification Layer Architecture

```
TRIGGER EVENTS:
  ├── New high-severity signal extracted
  ├── Deal inactive 20+ days
  ├── Deal closing in < 7 days
  ├── Risk score crosses 0.75 threshold
  └── Pipeline value drops > 10% week-over-week

        │  CloudEvents format
        ▼
  Cloud Pub/Sub Topic
  (notification-events)
        │
        ├──► Subscription 1: Email (via SendGrid)
        │       Sales manager gets email alert
        │
        ├──► Subscription 2: Slack (via Slack API)
        │       #sales-alerts channel message
        │
        ├──► Subscription 3: PagerDuty (via webhook)
        │       On-call team alert for critical signals
        │
        ├──► Subscription 4: Custom Webhook
        │       Any external CRM/tool can subscribe
        │
        └──► Subscription 5: In-App Notifications
                Existing /api/notifications endpoint
```

### Open Source Tools for Integration

| Tool | Purpose | License |
|------|---------|---------|
| **Apache Kafka** | High-throughput event streaming | Apache 2.0 |
| **n8n** | Visual workflow automation (like Zapier) | Fair-code |
| **Apache Camel** | Enterprise integration patterns | Apache 2.0 |
| **Knative Eventing** | Kubernetes-native event routing | Apache 2.0 |
| **Temporal** | Durable workflow execution | MIT / Apache |

### Recommended for Our Stack

**Cloud Pub/Sub + CloudEvents format**
- Pub/Sub is not open source but supports open standards (CloudEvents spec)
- Any subscriber (Kafka, Slack, custom webhooks) can receive messages
- This satisfies "flexible integration" — new channels added by just adding a new subscription

At scale: **Apache Kafka on Confluent Cloud** — fully open source, battle-tested at billions of events/day.

---

## 4. Addition 3 — DAG Orchestration

### What is a DAG?

**DAG = Directed Acyclic Graph**

It is a way to define a workflow where:
- Steps execute in a specific order
- Each step depends on the previous one completing successfully
- Steps cannot loop back (acyclic)
- Failures at any step stop the downstream steps

### Why We Need It

Without a DAG, our pipeline is just code calling code:
```
// No DAG — fragile:
const raw = await ingest(transcript);
const entities = await extract(raw);        // what if this fails midway?
const rows = await normalize(entities);     // this still runs?
await store(rows);                          // with corrupt data?
```

With a DAG, each step is a node. If Step 2 fails, Steps 3, 4, 5 never run:
```
Ingest → DLP → Extract → Normalize → Store → Notify
  ✅       ✅      ❌         ⛔         ⛔      ⛔
           │      FAIL
           └──► Dead Letter Queue
                 Alert sent to ops team
```

### DAG Tool Options

| Tool | Type | Complexity | Best For |
|------|------|-----------|---------|
| **Cloud Workflows** | GCP serverless | Low | Simple sequential pipelines |
| **Cloud Composer** | Managed Airflow | Medium | Complex pipelines with schedules |
| **Apache Airflow** | Open source | High | Full control, on-prem option |
| **Temporal** | Open source | Medium | Long-running, stateful workflows |
| **Prefect** | Open source | Low-Medium | Modern Python workflows |

### Our Recommendation: Cloud Workflows (MVP) → Cloud Composer (Scale)

**Cloud Workflows** defines our pipeline as a YAML DAG:

```yaml
# pipeline-dag.yaml
main:
  steps:
    - ingest:
        call: http.post
        args:
          url: ${sys.get_env("INGEST_URL")}
          body: ${transcript}
        result: ingested

    - dlp_scan:
        call: http.post
        args:
          url: ${sys.get_env("DLP_URL")}
          body: ${ingested.body}
        result: deidentified

    - extract:
        call: http.post
        args:
          url: ${sys.get_env("EXTRACT_URL")}
          body: ${deidentified.body}
        result: entities

    - normalize:
        call: http.post
        args:
          url: ${sys.get_env("NORMALIZE_URL")}
          body: ${entities.body}
        result: rows

    - store:
        call: http.post
        args:
          url: ${sys.get_env("STORE_URL")}
          body: ${rows.body}

    - notify:
        call: http.post
        args:
          url: ${sys.get_env("NOTIFY_URL")}
          body:
            status: "success"
            transcript_id: ${ingested.body.transcript_id}
```

If any step fails, Cloud Workflows stops execution and triggers an error handler.

---

## 5. Addition 4 — Failure Handling Paths

### Types of Failures

| Failure Type | Example | Handler |
|-------------|---------|---------|
| **Transient** | Network timeout, 503 | Retry with exponential backoff |
| **Rate limit** | Gemini 429 | Wait + retry (exact delay from error) |
| **Data error** | Invalid JSON from Gemini | Send to DLQ + alert ops |
| **Schema error** | Wrong column type | Validation rejection + error log |
| **System error** | Cloud Run crash | Auto-restart + DLQ |
| **Permanent** | Unprocessable transcript | DLQ + human review queue |

### Dead Letter Queue (DLQ)

A DLQ is a special Pub/Sub topic that receives messages that failed processing after all retries are exhausted. Nothing is lost — it waits for human intervention.

```
Message enters pipeline
        │
        ▼
   Step fails (e.g. DLP error)
        │
        ├── Retry 1 (wait 3s)
        ├── Retry 2 (wait 6s)
        └── Retry 3 (wait 12s)
                │
                ▼ (all retries failed)
        Dead Letter Topic
        (dlq-pipeline-failures)
                │
                ├──► Ops team alert (PagerDuty / Slack)
                ├──► Error logged to BigQuery error_log table
                └──► Manual reprocess trigger when fixed
```

### Explicit Failure Paths per Layer

```
LAYER 0 (Collect):
  Failure: Invalid input format
  Handler: Return 400 to user → show error message on screen

LAYER 1 (Ingest):
  Failure: Cloud Storage write fails
  Handler: Retry 3× → if still fails → alert ops → return 500

LAYER 1.5 (DLP):
  Failure: DLP API unavailable
  Handler: Retry 3× → send to DLQ → block from going to Gemini
  Critical: NEVER skip DLP and send raw PII to Gemini

LAYER 2 (Extract):
  Failure: Gemini rate limit (429)
  Handler: Auto-retry with exact delay from error response
  Failure: Gemini overloaded (503)
  Handler: Retry 3× → fallback model chain
  Failure: Gemini returns malformed JSON
  Handler: JSON.parse fails → DLQ → alert → do not normalize

LAYER 3 (Normalize):
  Failure: Validation error (bad data type)
  Handler: Log to error_log table → DLQ → alert

LAYER 4 (Store):
  Failure: BigQuery Load Job fails
  Handler: Retry 3× → if fails → raw file stays in Bucket 1 → reprocess

LAYER 5 (Serve):
  Failure: Cloud Run instance crash
  Handler: Cloud Run auto-restarts → Load Balancer routes to healthy instance

LAYER 6 (Notify):
  Failure: Notification delivery fails
  Handler: Retry → DLQ → at-least-once delivery guarantee
```

### Monitoring & Alerting

| Tool | What it monitors | Alert trigger |
|------|-----------------|---------------|
| **Cloud Monitoring** | Error rate, latency, CPU | Error rate > 1% in 5 min |
| **Cloud Logging** | All logs from all services | ERROR level log appears |
| **BigQuery error_log** | Failed pipeline jobs | New row added |
| **Uptime Checks** | API health endpoint `/health` | Downtime > 1 min |
| **Pub/Sub DLQ** | Unprocessable messages | Message count > 0 |

---

## 6. Revised Architecture — All 8 Layers

```
Layer 0:   Raw Data Collection
           (UI paste, CRM records, Zoom/Gong future, Pub/Sub buffer)

Layer 1:   Ingestion + Cloud Storage
           (Bucket 1: raw TTL 30d, Bucket 3: archive 7yr)

Layer 1.5: PII De-identification  ← NEW
           (Cloud DLP: scan → tokenize → audit log)

Layer 2:   AI Extraction
           (Gemini 2.5 Flash: de-identified text only)
           (Bucket 2: extracted entities TTL 90d)

Layer 3:   Normalization + Transform
           (Flatten, validate, reshape, sanitize)

Layer 4:   Analytical Storage
           (BigQuery: signals, transcripts, opportunities, dlp_audit_log, error_log)

Layer 5:   Intelligence Serving
           (Cloud Run API + React Frontend)

Layer 6:   Notification Layer  ← NEW
           (CloudEvents + Pub/Sub + multi-channel: Slack, email, webhook, PagerDuty)

Cross-cutting:
  Orchestration:      Cloud Workflows DAG (enforces execution order)
  Failure Handling:   Dead Letter Queue + retry + Cloud Monitoring
  Security:           CMEK encryption, Secret Manager, IAM roles
```

---

## 7. New Layer Diagram (Text)

```
┌─────────────────────────────────────────────────────────────────────┐
│  ORCHESTRATION LAYER — Cloud Workflows DAG                          │
│  Enforces: L0 → L1 → L1.5 → L2 → L3 → L4 → L5 → L6              │
│  On failure: stop downstream → DLQ → alert                         │
└────────────────────────────┬────────────────────────────────────────┘
                             │ controls
┌────────────────────────────▼────────────────────────────────────────┐
│  L0   Raw Collection  →  L1  Ingest+Buckets  →  L1.5  Cloud DLP    │
│                                                         (PII Mask)  │
│  L2   Gemini Extract  →  L3  Normalize       →  L4   BigQuery      │
│  (de-identified only)                                               │
│  L5   Serving API     →  L6  Notification Layer                    │
│       React Frontend        (CloudEvents/Pub/Sub)                  │
└─────────────────────────────────────────────────────────────────────┘
                             │ on any failure
┌────────────────────────────▼────────────────────────────────────────┐
│  FAILURE HANDLING                                                   │
│  Dead Letter Queue → Cloud Monitoring Alert → Error Log (BigQuery) │
└─────────────────────────────────────────────────────────────────────┘
```

---

*Production-Grade Architecture Research*
*Based on Manager Review — Sanket Maheshwari | May 2026*
