# Implementation Status — Next Wave of AI Agents

Maps the **final TDD (PDF)** to this repository on GCP project **`transporthub-e8f99`**.

---

## Phase 1 — Deciphering Dark Data

| TDD component | Status | Repo location |
|---------------|--------|---------------|
| Enrolled seller OAuth (no DWD) | ✅ MVP | `backend/src/services/googleOAuth.js`, `tokenStore.js` |
| Cloud Scheduler calendar poll | ✅ MVP | `meetPipelineGcp.js`, `POST /api/meetings/agent/sync` |
| Meet API transcript fetch | ⚠️ Partial | `googleAutoFetch.js` — Drive/Gmail fallback; Meet API v2 for Workspace |
| Workspace Events webhook | ❌ Planned | Target: Cloud Run handler |
| GCS staging bucket | ⚠️ Partial | `GCS_MEET_AUDIO_BUCKET`, Speech-to-Text path |
| Eventarc GCS trigger | ❌ Planned | — |
| `ingestion_logs` table | ✅ DDL | `data-pipelines/schema.sql` |
| Bronze / Silver tables | ✅ DDL | `transcripts_bronze`, `redacted_conversations_silver` |
| Cloud DLP redaction | ❌ Planned | TDD Layer 1.5 — not wired in MVP |
| Gemini extraction | ✅ MVP | `backend/src/services/gemini.js` |
| Embeddings 768-dim | ❌ Planned | Target: Vertex text-embedding-005 |
| `sales_intelligence_gold_physical` | ✅ DDL | `data-pipelines/schema.sql` |
| `gold_views.*` | ✅ DDL | Views in `gold_views` dataset (schema.sql + seed) |
| Pub/Sub `transcript-ingested` | ❌ Planned | — |

**MVP ingest table (legacy name):** `meeting_ingest_events` → maps to Silver staging until full migration.

---

## Phase 2 — Proactive Intelligence Engine

| TDD component | Status | Repo location |
|---------------|--------|---------------|
| Orchestrator Agent (OA) | ⚠️ Partial | `intelligencePipeline.js` |
| A1 Commitment extraction | ⚠️ Partial | Gemini `action_items`, `intent` in extract schema |
| A2 Risk detection | ✅ MVP | `risk_flags`, severity in `intelligencePipeline.js` |
| A3 Validation / citations | ❌ Planned | TDD two-pass evaluation |
| A4 Notification formatter | ✅ MVP | `sellerNotifications.js` |
| T1 Threshold tool | ⚠️ Partial | Rule-based thresholds in `buildAlertsFromSignals` |
| T2 Notification push | ✅ MVP | Gmail API + `SELLER_NOTIFY_VIA` |
| T3 Pub/Sub tool | ✅ MVP | Topic `seller-notifications` |
| Concord CRM compare | ⚠️ MVP | BigQuery `opportunities` vs meeting outcomes |
| Gap types (Stage, Forecast, Commitment…) | ⚠️ Partial | `activity_gap`, `sentiment`, `intent`, `risk` categories |
| `seller_action_tracking` (Accepted / Gap) | ✅ DDL | schema.sql |
| Redis agent state | ❌ Planned | — |
| LangGraph DAG | ❌ Planned | Node orchestration today |

**API endpoints:**
- `POST /api/meetings/agent/run-pipeline` — ingest + intelligence + notify  
- `POST /api/notifications/process-seller-alerts` — Phase 2 on existing ingests  
- `GET /api/notifications` — list alerts  

---

## Phase 3 — Value Intelligence Hub

| TDD component | Status | Repo location |
|---------------|--------|---------------|
| Executive dashboard | ✅ MVP | `frontend/src/pages/Dashboard.tsx` |
| Risk monitor | ✅ MVP | `frontend/src/pages/RiskMonitor.tsx` |
| Notifications UI | ✅ MVP | `frontend/src/pages/Notifications.tsx` |
| Super Analyst (NL → SQL) | ✅ MVP | `frontend/src/pages/SuperAnalyst.tsx`, `backend/src/routes/analyst.js` |
| Meet Agent UI (dev) | ✅ MVP | `frontend/src/pages/Meetings.tsx` |
| **Chrome extension (in Meet)** | ✅ MVP | `meet-extension/` — see [MEET-CHROME-EXTENSION.md](./MEET-CHROME-EXTENSION.md) |
| Power BI / Looker | ❌ Planned | BigQuery gold_views ready |
| VECTOR_SEARCH Super Analyst | ❌ Planned | — |
| Insight acceptance 24h telemetry | ❌ Planned | `seller_action_tracking` DDL only |

---

## BigQuery datasets

| Dataset / table | Phase | Purpose |
|-----------------|-------|---------|
| `gtm_intelligence.opportunities` | CRM | Concord CRM MVP stand-in |
| `gtm_intelligence.ingestion_logs` | 1 | Meet acquisition audit |
| `gtm_intelligence.pipeline_history_logs` | 1 | State machine ledger |
| `gtm_intelligence.redacted_conversations_silver` | 1 | Post-DLP conversations |
| `gtm_intelligence.sales_intelligence_gold_physical` | 1 | Insights + embeddings |
| `gold_views.*` | 1/3 | Dashboard-facing semantic views |
| `gtm_intelligence.seller_notifications` | 2 | Alert delivery audit |
| `gtm_intelligence.seller_action_tracking` | 2 | Accepted / Gap Detected |
| `gtm_intelligence.meeting_ingest_events` | 1 MVP | Legacy L0 ingest |

---

## Recommended next build order

1. Wire **Eventarc + GCS** for transcript staging (PDF Phase 1 steps 4–6)  
2. Add **Cloud DLP** before Gemini (`intelligencePipeline.js`)  
3. Migrate ingest → **`ingestion_logs` + Silver**  
4. Implement **A3 citation validation** loop  
5. **Concord CRM API** replace `opportunities` seed data  
6. **seller_action_tracking** 24h acceptance job (Cloud Scheduler)  
7. Vertex **embeddings** + Super Analyst VECTOR_SEARCH  

---

## Test commands (MVP)

```powershell
cd backend
npm run seed
npm run test:seller-notify    # dummy transcript → Phase 2 alerts
npm run dev                   # local Cloud Run equivalent
```

GCP-only pipeline test: see [GCP-ONLY-MEET-GUIDE.md](./GCP-ONLY-MEET-GUIDE.md).
