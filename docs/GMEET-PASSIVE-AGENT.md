# Add Passive Agent to Google Meet — Phase 1

Your calendar is connected. This guide adds the **agent** that captures transcripts and sends them to your pipeline.

## Architecture

```
Calendar (OAuth)  →  /agent/sync  →  meeting_agent_jobs (BigQuery)
                                              │
Meet link ──────────►  Agent joins / records ──┘
                                              │
                         /agent/webhook  →  meeting_ingest_events (L0)
```

**No external services (Recall, etc.)** — use **`google_native`** only:

| Mode | What happens | Bot visible in Meet? |
|------|----------------|----------------------|
| **google_native** | Meet transcript → Google Drive → your API pulls it | **No** (Google does not allow custom bots on Gmail Meet) |
| **manual** | You paste transcript | No |
| **record + Speech-to-Text** | Record → upload to GCS → Cloud STT (all GCP) | No |

**Important:** Personal `@gmail.com` often does **not** auto-save Meet transcripts to Drive. **Google Workspace** with Transcript turned **ON** during the call works best.

---

## Step 1 — Create BigQuery table

```powershell
cd backend
npm run seed
```

Creates `meeting_agent_jobs` if missing.

---

## Step 2 — Sync your Meet from calendar

```http
POST http://localhost:5000/api/meetings/agent/sync
Content-Type: application/json

{
  "email": "muttikavi9968@gmail.com"
}
```

**PowerShell:**

```powershell
Invoke-RestMethod -Method POST -Uri "http://localhost:5000/api/meetings/agent/sync" `
  -ContentType "application/json" `
  -Body '{"email":"muttikavi9968@gmail.com"}'
```

Response includes `meet_link` for **contract call** (`https://meet.google.com/vbp-yndp-ytv`).

List jobs:

```http
GET http://localhost:5000/api/meetings/agent/jobs?email=muttikavi9968@gmail.com
```

---

## Step 3 — Choose how the agent joins Meet

### Option A — Manual (fastest, no extra cost)

1. Join: https://meet.google.com/vbp-yndp-ytv  
2. During/after call: enable **Captions** or copy notes  
3. After meeting, POST transcript:

```http
POST http://localhost:5000/api/meetings/agent/webhook
Content-Type: application/json
x-passive-agent-key: dev-passive-ingest-key

{
  "meeting_id": "0uct7qngerd803our4ctmpv1in",
  "transcript": "We discussed contract terms, budget approval, and sending commercials by Friday. The buyer asked for a revised timeline...",
  "metadata": {
    "title": "contract call",
    "meet_link": "https://meet.google.com/vbp-yndp-ytv",
    "organizer_email": "muttikavi9968@gmail.com",
    "participants": ["muttikavi9968@gmail.com", "muttikavi@gmail.com", "yveda@google.com"],
    "source": "manual-agent"
  }
}
```

### Option B — Google-native fetch (no external bot) — **recommended**

1. **Re-connect OAuth** (adds Drive + Meet scopes):  
   http://localhost:5000/api/auth/google/start  
2. **During the Meet call** (host): **Activities** → **Transcript** → **Start transcript**  
3. Wait **2–10 minutes** after the call for Google to create a Doc in Drive  
4. Fetch into your platform:

```powershell
$body = @{
  email = "muttikavi9968@gmail.com"
  meeting_id = "0uct7qngerd803our4ctmpv1in"
  meet_link = "https://meet.google.com/vbp-yndp-ytv"
  title = "contract call"
} | ConvertTo-Json

Invoke-RestMethod -Method POST -Uri "http://localhost:5000/api/meetings/agent/fetch-transcript" `
  -ContentType "application/json" -Body $body
```

5. View: http://localhost:5000/api/meetings  

You will **not** see an agent in the participant list — transcript comes from **your Google Drive**, not a joining bot.

### Option C — Recall.ai (external — skip if you want Google-only)

1. Sign up: https://www.recall.ai/  
2. Create a bot with **Google Meet** support  
3. When creating meeting, pass `meet_link` from sync response  
4. Webhook URL (use ngrok for local dev):

   ```text
   https://YOUR-NGROK-ID.ngrok.io/api/meetings/agent/webhook
   ```

5. Header: `x-passive-agent-key: dev-passive-ingest-key`  
6. In `backend/.env`:

   ```env
   MEET_AGENT_PROVIDER=recall
   ```

Recall sends transcript → your webhook → BigQuery L0.

### Option C — Google Workspace Meet API

Only if meetings are on **Workspace** with transcript/recording enabled.  
Enable `meet.googleapis.com` and fetch `conferenceRecords` after the call.  
Set `MEET_AGENT_PROVIDER=google_workspace` (automation = Phase 2).

---

## Step 4 — Verify

```http
GET http://localhost:5000/api/meetings
GET http://localhost:5000/api/meetings/agent/setup
```

---

## API reference

| Endpoint | Purpose |
|----------|---------|
| `GET /api/meetings/agent/setup` | Instructions for your provider |
| `POST /api/meetings/agent/sync` | Calendar → job queue |
| `GET /api/meetings/agent/jobs` | Scheduled Meet jobs |
| `POST /api/meetings/agent/webhook` | Agent delivers transcript |
| `POST /api/meetings/passive-ingest` | Direct L0 ingest (same data) |

---

## Your current meeting

From your calendar sync:

- **Event:** contract call  
- **Meet:** https://meet.google.com/vbp-yndp-ytv  
- **event_id:** `0uct7qngerd803our4ctmpv1in`  

Use that `meeting_id` in webhook payloads.
