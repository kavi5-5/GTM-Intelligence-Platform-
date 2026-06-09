# Technical Design Document (TDD)
## Next Wave of AI Agents — GTM Intelligence Platform

---

## 1. Document Control

| Field | Value |
|-------|-------|
| **Program** | Next Wave of AI Agents |
| **Document Version** | 2.0 (Final) |
| **Date** | May 2026 |
| **Status** | Approved architecture |
| **GCP Project** | `transporthub-e8f99` |
| **Source** | “Next Wave of AI Agents” Technical Design Document (PDF) |
| **Related** | [IMPLEMENTATION-STATUS.md](./IMPLEMENTATION-STATUS.md), [Next-Wave-of-AI-Agents-TDD.pdf](./Next-Wave-of-AI-Agents-TDD.pdf), [GCP-ONLY-MEET-GUIDE.md](./GCP-ONLY-MEET-GUIDE.md), [GCP-SELLER-NOTIFICATIONS.md](./GCP-SELLER-NOTIFICATIONS.md), [architecture-next-wave-ai-agents.drawio](./architecture-next-wave-ai-agents.drawio) |

**Constraint:** Fully managed **Google Cloud Platform** stack only. No third-party clouds for core workloads.

---

## 2. Context

### 2.1 Objective

Transform conversational **dark data** into structured, actionable intelligence — empowering front-line sellers with **automated, data-driven coaching insights**.

**BRD targets:**
- **≥ 90%** Dark Data Completeness  
- **≥ 80%** Insight Acceptance Rate (action in CRM within 24h of alert)

### 2.2 Background

1. **Visibility gap** — Thousands of verbal interactions (1:1 syncs, discovery, deal reviews) hold strategic value but remain unrecorded dark data. Management lacks visibility for forecast, deal risk, and coaching.

2. **Operational inefficiency** — Manual CRM entry causes incomplete data, lagging indicators, and no proactive support.

3. **Systemic need** — An autonomous intelligence layer bridging **conversational reality** and **CRM system of record** (Concord CRM in target architecture).

---

## 3. Design Overview — Three Phases

```mermaid
flowchart LR
  subgraph P1 [Phase 1 — Deciphering Dark Data]
    A[Meet / Gemini transcript] --> B[GCS staging]
    B --> C[DLP redaction]
    C --> D[Gemini extraction + embeddings]
    D --> E[BigQuery Medallion + Vector Search]
  end

  subgraph P2 [Phase 2 — Proactive Intelligence Engine]
    F[Multi-agent workflow] --> G[Concord CRM compare]
    G --> H[Gap detection]
    H --> I[Seller notifications]
  end

  subgraph P3 [Phase 3 — Value Intelligence Hub]
    J[Executive dashboard]
    K[Super Analyst NL query]
    L[Acceptance telemetry]
  end

  P1 --> P2 --> P3
```

| Phase | Name | Outcome |
|-------|------|---------|
| **1** | Deciphering Dark Data | Record → redact → extract → store (Bronze/Silver/Gold) |
| **2** | Proactive Intelligence Engine | Agents detect gaps vs CRM → push contextual alerts |
| **3** | Value Intelligence Hub | Dashboards, trends, Super Analyst, closed-loop accountability |

---

## 4. Infrastructure (GCP)

| Layer | Services |
|-------|----------|
| **Compute** | Cloud Run (API, ingestion, agents), Cloud Functions (lightweight handlers) |
| **Orchestration** | Cloud Scheduler, Cloud Workflows, Eventarc |
| **Storage** | GCS (raw + redacted archive), BigQuery (Medallion), Memorystore Redis (agent state), PostgreSQL (LangGraph checkpoints — target) |
| **AI/ML** | Vertex AI — Gemini 3.1 Pro / 3.5 Flash, text-embedding-005, Vector Search |
| **Messaging** | Cloud Pub/Sub (`transcript-ingested`, `seller-notifications`, DLQ) |
| **Security** | Cloud DLP, Secret Manager, IAM least privilege, per-seller OAuth (no Domain-Wide Delegation) |

---

## 5. Phase 1 — Deciphering Dark Data

### 5.1 Transcript Acquisition

**Authentication:** Dedicated service account + **Enrolled Seller Registry** (GCL). Per-seller OAuth 2.0 (Calendar + Meet scopes). **No DWD.**

**Workflow:**

1. **Scheduled event detection** — Cloud Scheduler → Cloud Run polls calendar for enrolled sellers.
2. **Meet space + transcription** — Meet API creates conference space with `transcription: ENABLED`; Calendar `events.patch` replaces Meet link; disclosure in invite body.
3. **Artifact readiness** — Workspace Events API webhook `google.workspace.meet.conferenceRecord.v1.updated` → Cloud Run.
4. **Targeted retrieval** — `GET /v1/conferenceRecords/{id}/transcripts` (not Drive search) → stream to GCS staging bucket.
5. **Ingestion log** — Append row to `ingestion_logs` (audit ledger).

**`ingestion_logs` schema:**

| Column | Type | Description |
|--------|------|-------------|
| event_id | STRING | Workspace event ID |
| meet_space_id | STRING | conferenceRecords.name |
| host_email | STRING | Enrolled seller email |
| gcs_uri | STRING | Staging object URI |
| status | STRING | STAGED, FAILED_INGESTION |
| ingested_at | TIMESTAMP | Insert time |

### 5.2 Transcript Ingestion Pipeline

| Step | Component | Action |
|------|-----------|--------|
| 1 | Eventarc (GCS finalized) | Trigger Cloud Run ingestion |
| 2 | Cloud Run | Validate schema, size, speaker metadata |
| 3 | Cloud Run | Role mapping (Seller / Manager / multi_speaker_flag) |
| 4 | BigQuery | Bronze (raw lines) + Silver (cleansed conversation) |
| 5 | BigQuery | `pipeline_history_logs` → `READY_FOR_PII_REDACTION` |
| 6 | Pub/Sub | Publish `transcript-ingested` |

### 5.3 PII Redaction Pipeline

| Step | Component | Action |
|------|-----------|--------|
| 1 | Pub/Sub | Redaction service consumes event |
| 2 | Cloud DLP | Structural de-identification (email, phone, SSN…) |
| 3 | Gemini (Vertex) | Contextual semantic redaction |
| 4 | GCS | Archive redacted text (30-day lifecycle) |
| 5 | BigQuery | `redacted_conversations_silver` |
| 6 | Audit | Status → `READY_FOR_INSIGHT_EXTRACTION` |

### 5.4 Insights Extraction Pipeline

| Step | Component | Action |
|------|-----------|--------|
| 1 | BigQuery Silver | Stream new rows to extraction service |
| 2 | Gemini 3.1 Pro | Function calling → typed JSON `structured_insights` |
| 3 | Vertex Embeddings | text-embedding-005 → 768-dim vector |
| 4 | Validation | Schema check; fallback Gemini 3.5 Flash; DLQ on failure |
| 5 | BigQuery Gold | `sales_intelligence_gold_physical` |
| 6 | gold_views | Virtual views for dashboards |

**Gold physical table (`sales_intelligence_gold_physical`):**

| Column | Type | Description |
|--------|------|-------------|
| transcript_id | STRING | PK |
| seller_email | STRING | Front-line agent |
| manager_email | STRING | Sales manager |
| structured_insights | JSON | Gemini output |
| transcript_embedding | ARRAY<FLOAT64> | 768-dim embedding |
| extracted_at | TIMESTAMP | Pipeline time |

**Semantic views (dataset `gold_views`):**
- `call_summaries` — sentiment, interest_level, executive_summary  
- `action_items` — assignee_role, task_description  
- `customer_objections` — category (PRICE, TIMELINE, TECHNICAL, COMP_THREAT), details  

---

## 6. Phase 2 — Proactive Intelligence Engine

### 6.1 Core Framework

| Component | Technology |
|-----------|------------|
| Orchestration | LangGraph DAG (or native Google SDK — client choice) |
| API | FastAPI wrapping agent graph (target); **MVP: Node/Express on Cloud Run** |
| LLM | Vertex Gemini 3.1 Pro (reasoning), 3.5 Flash (routing/format) |
| CRM | **Concord CRM** (target compare); MVP uses `opportunities` table |
| State | Redis (in-flight), Firestore (notification thresholds) |

### 6.2 Agentic Workflow

| Agent | Role |
|-------|------|
| **OA** Orchestrator | CRM context + transcript → dispatch A1, A2 |
| **A1** Commitment Extraction | verbal_promise, deadline, deal_closure_forecast |
| **A2** Risk Detection | risk_category, severity_score, competitor_mentioned |
| **A3** Validation & Provenance | Citation check, hallucination guard, confidence threshold |
| **A4** Structured Response | Markdown notification + CloudEvents to warehouse |

**Tools:**
- **T1** Threshold & conditions (Firestore)  
- **T2** Notification push (Email / Chat / Slack)  
- **T3** Pub/Sub ingestion  

### 6.3 Gap Detection & Acceptance Tracking

Compare **meeting outcomes** vs **Concord CRM** state. Categories:

| Gap type | Trigger |
|----------|---------|
| Stage Mismatch | Verbal pipeline advance not in CRM |
| Missing Risk Notes | Competitor/churn verbalized, absent in CRM |
| Forecast Drift | Verbal confidence vs CRM forecast |
| Commitment Gap | Verbal promise not logged |
| Activity Gap | CRM last activity vs call date (≥14 days) |

**Outcomes:** `Accepted` | `Gap Detected` | `Pending` (24h window)

**MVP implementation:** `seller_notifications` + `seller_action_tracking` tables; Gmail + Pub/Sub delivery.

### 6.4 Evaluation (A3)

- **Pass 1:** Programmatic citation substring match (≥95%)  
- **Pass 2:** Gemini Flash semantic grounding judge  
- Retry loop to A1/A2; max retries → DLQ  

---

## 7. Phase 3 — Value Intelligence Hub

Executive **“Pulse of the Business”** dashboard + **Super Analyst** conversational query (embeddings + Text-to-SQL).

### 7.1 Dashboard metric catalogue

**System success criteria:**
- Dark Data Completeness ≥ 90%  
- Insight Acceptance Rate ≥ 80%  

**Business metrics (from `gold_views`):**

| # | Metric | Source |
|---|--------|--------|
| 1 | Strategic View / Executive Strategic | call_summaries.overall_sentiment |
| 2 | Revenue Velocity | interest_level + CRM stage transitions |
| 3 | Cost Reclaim | pipeline_history_logs × manual entry savings |
| 4 | Performance Success Rate | Accepted / (Accepted + Declined) |
| 5 | Seller Management | Filter by manager_email |
| 6 | Seller Behaviour | action_items where assignee_role = SELLER |
| 7 | Customer Objection Trend | customer_objections by category |
| 8 | Signal Distribution (Gap Type) | Phase 2 gap flags |

### 7.2 Super Analyst

- Vertex Embeddings text-embedding-005 → VECTOR_SEARCH  
- Gemini 3.1 Pro Text-to-SQL on BigQuery gold views  
- Auto charts + citations  

---

## 8. Messaging & Event Topics

| Topic | Publisher | Consumer |
|-------|-----------|----------|
| `transcript-ingested` | Ingestion service | DLP / redaction |
| `insight-extracted` | Extraction service | Phase 2 agents |
| `seller-notifications` | Notification tool (T2) | Email workers / audit |
| `pipeline-dlq` | Any stage | Ops replay |

---

## 9. Security & Privacy

- Per-seller OAuth; enrolled seller registry only  
- DLP before any Gemini call on raw text  
- GCS lifecycle on ephemeral staging (30 days redacted archive)  
- IAM least privilege on Cloud Run SA  
- Transcription disclosure in Calendar invite (consent)  

---

## 10. Repo Implementation Map (MVP vs Target)

See **[IMPLEMENTATION-STATUS.md](./IMPLEMENTATION-STATUS.md)** for file-level mapping.

| PDF target | MVP in repo (`transporthub-e8f99`) |
|------------|-------------------------------------|
| Meet API + Workspace Events webhook | Partial — OAuth + Calendar sync + Drive/Gmail fallback |
| GCS staging + Eventarc | Planned — bucket `gtm-raw-meetings` |
| Medallion Bronze/Silver/Gold | Partial — `meeting_ingest_events`, `meeting_intelligence`, gold table DDL |
| DLP pipeline | Planned — middleware stub |
| LangGraph A1–A4 | Partial — `intelligencePipeline.js` + `sellerNotifications.js` |
| Concord CRM | MVP — BigQuery `opportunities` |
| Value Intelligence Hub UI | React app — Dashboard, Risk, Notifications, Super Analyst |
| Insight acceptance 24h | Planned — `seller_action_tracking` |

---

## 11. Alternatives Considered

| Dimension | Proposed (GCP Medallion + Agents) | Alt: CRM-only alerts | Alt: Third-party recorder (Recall) |
|-----------|-----------------------------------|----------------------|-----------------------------------|
| Data completeness | High (native Meet transcript) | Low | High |
| Engineering | Medium | Low | Low integration, external dep |
| GCP-only compliance | Yes | Yes | No |
| Personal Gmail | Limited (OAuth per user) | N/A | Varies |

**Selected:** GCP-native pipeline with per-seller OAuth and phased agent rollout.

---

## 12. Dependencies

| Dependency | Required for startup | Degraded mode |
|------------|---------------------|---------------|
| BigQuery | Yes | None |
| Vertex/Gemini API | Yes (extraction) | Queue for retry |
| Google Calendar/Meet OAuth | Yes (Phase 1 ingest) | Manual transcript ingest |
| Cloud DLP | Phase 1 production | Skip in dev with warning |
| Pub/Sub | Phase 2 notifications | Store-only in BigQuery |
| Concord CRM API | Phase 2 full | Use BigQuery opportunities |

---

## 13. Launch & Operations

- **Rollback:** Cloud Run revision rollback; Pub/Sub DLQ replay  
- **Monitoring:** Cloud Run logs, BigQuery audit tables, `/health` + circuit breaker  
- **Scheduler:** Calendar poll + post-call pipeline every 15–30 min  

---

*End of Technical Design Document — Next Wave of AI Agents*
