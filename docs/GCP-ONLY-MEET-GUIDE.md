# GCP-Only Meet Pipeline — Phase 1 Transcript Acquisition

Part of **Next Wave of AI Agents** program. See [TECHNICAL-DESIGN-DOCUMENT.md](./TECHNICAL-DESIGN-DOCUMENT.md) and [IMPLEMENTATION-STATUS.md](./IMPLEMENTATION-STATUS.md).

Run everything on **Cloud Run + Cloud Scheduler + BigQuery + Firestore** — no local frontend/backend for production.

Project: **transporthub-e8f99**

---

## Architecture (what runs where)

| Step | GCP service | What it does |
|------|-------------|--------------|
| 1 | **Cloud Run** `gtm-meet-api` | Hosts OAuth + Calendar/Drive/Gmail/Meet fetch (same Node code, deployed) |
| 2 | **Firestore** | Stores OAuth refresh token after you sign in once |
| 3 | **Cloud Scheduler** | Calls Cloud Run every 10–15 min |
| 4 | **BigQuery** | `meeting_agent_jobs`, `meeting_ingest_events` |

---

## Phase A — One-time setup

### A1. APIs enabled
You already ran `gcloud services enable ...` ✓

### A2. Firestore
https://console.cloud.google.com/firestore?project=transporthub-e8f99  
Create database (Native, **nam5**) if missing.

### A3. BigQuery tables
```powershell
cd backend
npm run seed
```
(Only seed needs local Node once; or run `schema.sql` in BigQuery Console.)

### A4. OAuth client — add Cloud Run redirect
1. https://console.cloud.google.com/auth/clients?project=transporthub-e8f99  
2. Add redirect URI (after deploy):  
   `https://gtm-meet-api-XXXX.run.app/api/auth/google/callback`  
3. Test user: `muttikavi9968@gmail.com`

### A5. Deploy Cloud Run
```powershell
cd c:\Users\kavi\Fullstack-gcp-bigquery\backend

gcloud run deploy gtm-meet-api `
  --source . `
  --region us-central1 `
  --project transporthub-e8f99 `
  --allow-unauthenticated `
  --set-env-vars "GCP_PROJECT_ID=transporthub-e8f99,BIGQUERY_DATASET=gtm_intelligence,BIGQUERY_LOCATION=US,NODE_ENV=production,MEET_AGENT_PROVIDER=google_native,GOOGLE_OAUTH_CLIENT_ID=YOUR_CLIENT_ID,GOOGLE_OAUTH_REDIRECT_URI=https://YOUR_CLOUD_RUN_URL/api/auth/google/callback" `
  --set-secrets "GOOGLE_OAUTH_CLIENT_SECRET=google-oauth-client-secret:latest,GEMINI_API_KEY=gemini-api-key:latest"
```

Copy the **Service URL** from output → update OAuth redirect URI and `GOOGLE_OAUTH_REDIRECT_URI`, then redeploy if needed.

### A6. Connect Google Calendar (once per user)
In Chrome as `muttikavi9968@gmail.com`, open:

```
https://YOUR_CLOUD_RUN_URL/api/auth/google/start
```

Approve permissions. Tokens save to Firestore.

**Verify:**
```
https://YOUR_CLOUD_RUN_URL/api/auth/google/status
```

---

## Phase B — Test connect meetings + fetch transcript (manual)

Replace `YOUR_CLOUD_RUN_URL` below.

### B1. List Meet events (connected?)
```powershell
$base = "https://YOUR_CLOUD_RUN_URL"
$email = "muttikavi9968@gmail.com"

Invoke-RestMethod "$base/api/auth/google/calendar/events?email=$email&past_days=7"
```

You should see events with `meet_link`.

### B2. Sync calendar → BigQuery jobs
```powershell
Invoke-RestMethod -Method POST "$base/api/meetings/agent/sync" `
  -ContentType "application/json" `
  -Body (@{ email = $email } | ConvertTo-Json)
```

Check BigQuery table `meeting_agent_jobs`.

### B3. Fetch transcripts for all ended meetings (main GCP job)
```powershell
Invoke-RestMethod -Method POST "$base/api/meetings/agent/process-ended" `
  -ContentType "application/json" `
  -Body (@{
    email = $email
    days_back = 7
    poll = $true
    poll_attempts = 4
    poll_delay_sec = 30
  } | ConvertTo-Json)
```

Response `outcomes[]` per meeting:
- `ingested` — transcript in BigQuery  
- `no_transcript` — no Gemini notes / Drive file (common on personal Gmail)  
- `already_ingested` — skipped  

### B4. Confirm in BigQuery
Console → BigQuery → `gtm_intelligence.meeting_ingest_events`

Or:
```powershell
Invoke-RestMethod "$base/api/meetings?limit=20"
```

---

## Phase C — Automate with Cloud Scheduler

### C1. Job: process ended meetings every 15 min
```powershell
gcloud scheduler jobs create http meet-process-ended `
  --project=transporthub-e8f99 `
  --location=us-central1 `
  --schedule="*/15 * * * *" `
  --uri="https://YOUR_CLOUD_RUN_URL/api/meetings/agent/process-ended" `
  --http-method=POST `
  --headers="Content-Type=application/json" `
  --message-body='{"email":"muttikavi9968@gmail.com","poll":true,"poll_attempts":3,"poll_delay_sec":30}'
```

### C2. Run job once now (test)
```powershell
gcloud scheduler jobs run meet-process-ended --location=us-central1 --project=transporthub-e8f99
```

View logs: Cloud Run → `gtm-meet-api` → Logs.

---

## Endpoints reference (GCP only)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/auth/google/start` | Connect calendar (browser, once) |
| GET | `/api/auth/google/status` | Who is connected |
| GET | `/api/auth/google/calendar/events?email=&past_days=7` | List Meet calls |
| POST | `/api/meetings/agent/sync` | Calendar → `meeting_agent_jobs` |
| POST | `/api/meetings/agent/process-ended` | **Ended calls → fetch transcript → BigQuery** |
| GET | `/api/meetings` | List ingests |

---

## Limits (important)

- **Personal Gmail + CC-only** → `process-ended` often returns `no_transcript`.  
- **Gemini notes in Meet** before/during call → Drive fetch may work.  
- **Workspace** → Meet API path works better.  
- **Audio path**: upload to GCS → Speech-to-Text (separate setup).

---

## What you do NOT need

| Not needed | Use instead |
|------------|-------------|
| `npm start` frontend | BigQuery / Power BI |
| Local `npm run dev` for ingest | Cloud Run + Scheduler |
| React Meet Agent page | `process-ended` API |

Local dev is optional for debugging only.
