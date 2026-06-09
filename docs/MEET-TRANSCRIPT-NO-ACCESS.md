# Meet says "You don't have access" to Transcribe

## Why this happens

**`muttikavi9968@gmail.com`** is a **personal Gmail** account.  
Meet **Transcribe** ("Capture the conversation") is often **Workspace-only**:

- Google Workspace Business / Enterprise
- Host must have a license that includes Meet transcription
- Your GCP project **cannot** turn this on — it is controlled by **Google Meet / Google account**, not by our backend

We **cannot** fix this from code or from the GCP Console OAuth settings.

---

## What you can do (Google-only, no Recall)

### Option 1 — Auto-fetch from Google (no copy) — **NEW**

After the call (with **Gemini notes** started in Meet):

```powershell
$body = @{
  email = "muttikavi9968@gmail.com"
  meeting_id = "0uct7qngerd803our4ctmpv1in"
  meet_link = "https://meet.google.com/vbp-yndp-ytv"
  title = "contract call"
  poll = $true
  poll_attempts = 6
  poll_delay_sec = 60
} | ConvertTo-Json

Invoke-RestMethod -Method POST -Uri "http://localhost:5000/api/meetings/agent/auto-ingest" `
  -ContentType "application/json" -Body $body
```

This checks **Calendar attachments → Drive (Gemini doc) → Meet API → Gmail** and stores in BigQuery automatically.

**First time:** re-run OAuth for Gmail scope: http://localhost:5000/api/auth/google/start

View: http://localhost:5000/api/meetings

### Option 2 — Manual copy (fallback)

1. In Meet: **CC** (captions) ON during the call  
2. Open **Activities** → **Transcript** (if shown)  
3. Copy text after the call  
4. POST to:

```powershell
$body = @{
  meeting_id = "0uct7qngerd803our4ctmpv1in"
  transcript = "Paste caption text here - minimum fifty characters and ten words required for validation..."
  metadata = @{ title = "contract call"; source = "meet-captions-manual" }
} | ConvertTo-Json

Invoke-RestMethod -Method POST -Uri "http://localhost:5000/api/meetings/agent/webhook" `
  -ContentType "application/json" `
  -Headers @{ "x-passive-agent-key" = "dev-passive-ingest-key" } `
  -Body $body
```

### Option 2 — Cloud Speech-to-Text (Google GCP, needs billing)

1. Enable billing on project `transporthub-e8f99`  
2. Enable Speech API: `gcloud services enable speech.googleapis.com`  
3. Record the Meet (phone voice memo, OBS, or Meet record if available)  
4. Upload:

```powershell
curl.exe -X POST "http://localhost:5000/api/meetings/agent/transcribe-audio" `
  -H "x-passive-agent-key: dev-passive-ingest-key" `
  -F "audio=@C:\path\to\recording.webm" `
  -F "meeting_id=0uct7qngerd803our4ctmpv1in" `
  -F "title=contract call" `
  -F "email=muttikavi9968@gmail.com"
```

### Option 3 — Google Workspace (if company provides)

Ask IT for a **Workspace** account with Meet transcription. Then:

1. Host starts **Transcribe** in Meet  
2. After call: `POST /api/meetings/agent/fetch-transcript`

---

## Gemini notes on your screenshot

**"Use Gemini to take notes"** may work on Gmail where **Transcribe** does not.

1. Click **Start** on **Gemini to take notes** (instead of Transcribe)  
2. After meeting, check Gmail / Meet for **Gemini notes** link  
3. Copy notes → `agent/webhook`

---

## Verify transcript in platform

```text
http://localhost:5000/api/meetings
```
