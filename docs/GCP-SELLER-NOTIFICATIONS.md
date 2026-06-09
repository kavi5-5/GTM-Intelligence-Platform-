# Seller Notifications — Phase 2 Proactive Intelligence Engine

Part of **Next Wave of AI Agents** (see [TECHNICAL-DESIGN-DOCUMENT.md](./TECHNICAL-DESIGN-DOCUMENT.md)).

After Phase 1 transcript ingest, agents run **gap detection**, **sentiment rules**, and **T2 Notification Push** to sellers via Gmail + Pub/Sub + BigQuery.
Project: **transporthub-e8f99**

---

## What triggers alerts

| Category | Rule |
|----------|------|
| `activity_gap` | CRM `last_activity_date` ≥ 14 days before call |
| `sentiment` | Call sentiment score &lt; -0.3 |
| `sentiment_drop` | Dropped ≥ 0.25 vs previous call |
| `urgency` | Gemini urgency = high |
| `intent` | Customer intent = delay or cancel |
| `risk` | Each risk flag from Gemini |
| `crm_link` | Signals detected but no `opportunity_id` on ingest |

---

## GCP setup (one time)

### 1. Create BigQuery tables
```powershell
cd backend
npm run seed
```
Creates `meeting_intelligence`, `seller_notifications`.

### 2. Create Pub/Sub topic
```powershell
gcloud pubsub topics create seller-notifications --project=transporthub-e8f99
```

Grant Cloud Run SA **Pub/Sub Publisher**.

### 3. OAuth — add Gmail send
Re-consent after `gmail.send` scope was added:
```
https://YOUR-CLOUD-RUN-URL/api/auth/google/start
```

### 4. Environment (Cloud Run)
```env
SELLER_NOTIFY_VIA=stored,pubsub,gmail
SELLER_NOTIFY_EMAIL=muttikavi9968@gmail.com
PUBSUB_SELLER_TOPIC=seller-notifications
GEMINI_API_KEY=...
```

---

## API endpoints (Cloud Run)

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/meetings/agent/run-pipeline` | **Full E2E**: ingest + intelligence + notify |
| POST | `/api/notifications/process-seller-alerts` | Re-run alerts on existing ingests |
| GET | `/api/notifications?seller_email=...` | List alerts (Meet + CRM rules) |

### Test full pipeline
```powershell
Invoke-RestMethod -Method POST -Uri "https://YOUR-CLOUD-RUN-URL/api/meetings/agent/run-pipeline" `
  -ContentType "application/json" `
  -Body '{"email":"muttikavi9968@gmail.com","poll":true}'
```

### Test notifications only (existing transcripts)
```powershell
Invoke-RestMethod -Method POST -Uri "https://YOUR-CLOUD-RUN-URL/api/notifications/process-seller-alerts" `
  -ContentType "application/json" `
  -Body '{"email":"muttikavi9968@gmail.com","send":true}'
```

---

## Cloud Scheduler (automate)

```powershell
gcloud scheduler jobs create http gtm-seller-pipeline `
  --project=transporthub-e8f99 `
  --location=us-central1 `
  --schedule="*/30 * * * *" `
  --uri="https://YOUR-CLOUD-RUN-URL/api/meetings/agent/run-pipeline" `
  --http-method=POST `
  --headers="Content-Type=application/json" `
  --message-body='{"email":"muttikavi9968@gmail.com","poll":true,"send_notifications":true}'
```

---

## Where data is stored

| Table | Content |
|-------|---------|
| `meeting_intelligence` | Sentiment, gap_days, summary per ingest |
| `seller_notifications` | Each alert + delivery_status (sent/failed/stored) |
| `signals` / `transcripts` | Linked when `opportunity_id` on ingest |

---

## Delivery channels

| Channel | Config |
|---------|--------|
| **BigQuery** | Always (`stored`) |
| **Pub/Sub** | Topic `seller-notifications` |
| **Gmail** | Sends HTML summary to `SELLER_NOTIFY_EMAIL` |

Set `SELLER_NOTIFY_VIA=stored,pubsub` to skip email during testing.

---

## Quick test with dummy transcript (no real Meet call)

```powershell
cd backend
npm run seed
node src/scripts/testSellerNotifications.js
```

Uses a fake budget-freeze conversation linked to `OPP-001` so gap + sentiment alerts fire.
Check BigQuery `seller_notifications` and optionally email if `SELLER_NOTIFY_VIA` includes `gmail`.
