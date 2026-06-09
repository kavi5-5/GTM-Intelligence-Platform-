# GTM Intelligence Platform — Complete Knowledge Transfer Guide

## Beginner-friendly handover for Google Meet → Gemini → BigQuery → Email pipeline

**Audience:** New engineer joining the project  
**GCP Project:** transporthub-e8f99  
**Dataset:** gtm_intelligence  
**Last updated:** May 2026

---

## 1. What This Project Does (One Paragraph)

This platform listens for Google Meet meetings, automatically pulls the transcript (Gemini notes in Google Drive, Meet API, or live Chrome extension capture), stores everything in BigQuery, runs Gemini AI to extract sentiment, risks, and action items, then emails the meeting host and all calendar participants a formatted intelligence summary. It uses Google OAuth for user data (Calendar, Drive, Gmail), a GCP service account for BigQuery and Pub/Sub, and Google Workspace Events API to detect when a Meet ends so we do not need the user to click anything.

---

## 2. Tech Stack (Everything We Use)

| Layer | Technology | Purpose |
|-------|------------|---------|
| Frontend | React 19, TypeScript, MUI, Axios, React Router | Meetings dashboard, calendar sync, manual process buttons — runs on port 3000 |
| Backend | Node.js, Express | REST API — runs on port 5000 |
| Data warehouse | Google BigQuery (dataset gtm_intelligence) | All meeting ingests, intelligence, notifications, CRM signals |
| AI | Gemini API (@google/genai) — gemini-2.5-pro / flash | Extract sentiment, summary, risks from transcript (max 12,000 chars) |
| User auth | Google OAuth 2.0 | Calendar, Drive read, Meet API, Gmail send — per-user tokens |
| GCP infra auth | Service account JSON (GOOGLE_APPLICATION_CREDENTIALS) | BigQuery queries, Pub/Sub publish/subscribe — NOT for user Drive |
| Messaging | Cloud Pub/Sub | workspace-meet-events (Meet lifecycle), seller-notifications (optional fan-out) |
| Meet detection | Workspace Events API | Push Meet end + transcript-ready events to Pub/Sub |
| Chrome extension | meet-extension/ — Web Speech API | Live transcript capture during Meet (optional path) |
| Email | Gmail API via OAuth | HTML intelligence emails from connected account |

---

## 3. High-Level Architecture (Read This First)

```
User joins Google Meet (Gemini notes ON)
        │
        ▼
Meet ends → Google Workspace Events API fires
        │
        ▼
Event published to Cloud Pub/Sub topic: workspace-meet-events
        │
        ▼
Backend pull listener (or push endpoint) receives message
        │
        ▼
Resolve host from Calendar → fetch transcript from host's Drive (OAuth)
        │
        ▼
INSERT meeting_ingest_events (BigQuery) — BEFORE Gemini
        │
        ▼
Gemini extractSignals() → INSERT meeting_intelligence, signals
        │
        ▼
Build alerts → render email template → Gmail send to host + participants
        │
        ▼
INSERT seller_notifications (BigQuery audit per recipient)
```

**Three ways a transcript can enter the system:**

1. **Automatic (recommended):** Workspace Events → Pub/Sub → Drive/Meet API fetch
2. **Manual UI:** User clicks "Process meeting" on Meetings page → same pipeline
3. **Live Agent:** Chrome extension streams speech → backend session sync → finalize → Gemini

---

## 4. Why We Use Google Workspace Events

**Problem:** After a Meet ends, Gemini writes notes to the **host's Google Drive**. We need to know *when* the meeting ended and *when* the transcript file exists — without polling Calendar every minute.

**Solution:** Google Workspace Events API subscribes to Meet lifecycle events for each OAuth-connected user:

| Event type | When it fires | What we do |
|------------|---------------|------------|
| google.workspace.meet.conference.v2.ended | Conference ends | Wait ~3 min, then search Drive + Meet API for transcript |
| google.workspace.meet.transcript.v2.fileGenerated | Transcript file ready | Fetch directly from Meet API, fallback to Drive |

**Why Pub/Sub in the middle?** Workspace Events does not call our server directly in dev. It publishes to a **Cloud Pub/Sub topic**. Our backend either:

- **Pull subscription** (local dev): Node.js listens on workspace-meet-events-sub
- **Push subscription** (production): Pub/Sub POSTs to POST /api/meetings/workspace/pubsub on Cloud Run

**Important:** Subscriptions expire after ~7 days (WORKSPACE_EVENTS_TTL=604800s). Re-run subscribe weekly or automate renewal.

---

## 5. GCP Project Setup (Step by Step)

### 5.1 One-time GCP configuration

**Project ID:** transporthub-e8f99

1. **Enable APIs** (Google Cloud Console → APIs & Services → Library):
   - BigQuery API
   - Cloud Pub/Sub API
   - Google Workspace Events API (workspaceevents.googleapis.com)
   - People API (for Cloud Identity user ID)
   - Google Calendar API, Drive API, Gmail API, Meet API (via OAuth client)

2. **Create service account** for backend:
   - Download JSON key → save as backend/service-account-key.json
   - Grant roles: BigQuery Data Editor, BigQuery Job User, Pub/Sub Publisher, Pub/Sub Subscriber

3. **Create BigQuery dataset:**
   - Dataset: gtm_intelligence, location US
   - Run tables from data-pipelines/schema.sql

4. **Create Pub/Sub topics:**
   - workspace-meet-events (new — Meet lifecycle)
   - transcript-ingested (existing)
   - seller-notifications (existing)
   - pipeline-dlq (dead letter)

5. **Grant Workspace Events publisher to topic:**

```
gcloud pubsub topics add-iam-policy-binding workspace-meet-events \
  --project=transporthub-e8f99 \
  --member=serviceAccount:meet-api-event-push@system.gserviceaccount.com \
  --role=roles/pubsub.publisher
```

6. **Create pull subscription** (for local backend):

```
gcloud pubsub subscriptions create workspace-meet-events-sub \
  --topic=workspace-meet-events \
  --project=transporthub-e8f99
```

**Or run the setup script:**

```
cd backend
node src/scripts/setupWorkspaceEvents.js
```

---

## 6. How Pub/Sub Triggers the Pipeline (Line by Line)

### 6.1 Google publishes the event

When a subscribed user's Meet ends, Google's system service account meet-api-event-push@system.gserviceaccount.com publishes a JSON message to topic workspace-meet-events. The message includes CloudEvents attributes (ce-type) and a base64 payload with conferenceRecord or transcript resource names.

### 6.2 Backend receives the message

**File:** backend/src/services/workspaceEvents.js

On server start (backend/src/server.js), if WORKSPACE_EVENTS_PUBSUB_SUBSCRIPTION is set:

```
startWorkspaceEventsPullListener()
```

This attaches a listener to subscription workspace-meet-events-sub. For each message:

1. Decode base64 data → JSON payload
2. Read eventType from attributes ce-type
3. Call handlePubSubPush() → processWorkspaceEvent()

### 6.3 Event routing

| eventType | Handler | File |
|-----------|---------|------|
| conference.v2.ended | handleConferenceEnded() | meetWorkspacePipeline.js |
| transcript.v2.fileGenerated | handleTranscriptFileGenerated() | meetWorkspacePipeline.js |

Both handlers eventually call storeWorkspaceIngest() → processIngestIntelligence() → notifyHostAfterIntelligence().

### 6.4 Push endpoint (production alternative)

POST /api/meetings/workspace/pubsub — accepts Pub/Sub push envelope, returns 204 immediately, processes async. Configure push subscription URL to your Cloud Run service.

---

## 7. Connecting BigQuery

### 7.1 Authentication

Backend uses @google-cloud/bigquery with GOOGLE_APPLICATION_CREDENTIALS pointing to service account JSON. This is **separate** from user OAuth — BigQuery never uses the user's Google login.

### 7.2 Environment variables

```
GCP_PROJECT_ID=transporthub-e8f99
GOOGLE_APPLICATION_CREDENTIALS=./service-account-key.json
BIGQUERY_DATASET=gtm_intelligence
BIGQUERY_LOCATION=US
```

### 7.3 Key tables and write order

| Order | Table | When written | Contents |
|-------|-------|--------------|----------|
| 1 | meeting_ingest_events | Immediately when transcript found | Full transcript, host, participants, source, raw_payload |
| 2 | meeting_intelligence | After Gemini runs | Summary, sentiment, risks, alerts_json |
| 3 | seller_notifications | After email sent | Per-recipient delivery audit |
| 4 | signals | If opportunity linked | Individual AI-extracted signals |
| 5 | transcripts | If opportunity linked | Chunked transcript rows |

**Rule:** Gemini never runs before ingest is stored. If ingest fails validation (transcript too short), pipeline stops.

### 7.4 Core service

**File:** backend/src/services/bigquery.js — runQuery(), insertRows(), DATASET constant.

---

## 8. Google OAuth — How Users Grant Access Initially

### 8.1 Why OAuth?

User's Calendar, Drive (Gemini notes), and Gmail belong to **their** Google account. A service account cannot read personal Gmail/Drive unless domain-wide delegation is configured. We use **OAuth 2.0** so each seller connects their account once.

### 8.2 First-time connect flow

1. User opens: http://localhost:5000/api/auth/google/start
2. Backend (googleOAuth.js) redirects to Google consent screen with scopes:
   - calendar.events.readonly, calendar.readonly
   - drive.readonly
   - meetings.space.readonly
   - gmail.readonly, gmail.send
   - openid, email, profile
3. User clicks Allow
4. Google redirects to GOOGLE_OAUTH_REDIRECT_URI (http://localhost:5000/api/auth/google/callback)
5. Backend exchanges code for access_token + refresh_token
6. Tokens saved in tokenStore (local file in dev)
7. Check status: GET /api/auth/google/status

### 8.3 GCP Console OAuth client setup

1. APIs & Services → Credentials → Create OAuth 2.0 Client ID (Web application)
2. Authorized redirect URI: http://localhost:5000/api/auth/google/callback (must match exactly)
3. OAuth consent screen → add test users (required while app is in Testing mode)
4. Copy Client ID and Secret to backend/.env:

```
GOOGLE_OAUTH_CLIENT_ID=....apps.googleusercontent.com
GOOGLE_OAUTH_CLIENT_SECRET=...
GOOGLE_OAUTH_REDIRECT_URI=http://localhost:5000/api/auth/google/callback
```

### 8.4 Multiple accounts

Each team member who **hosts** meetings must connect OAuth. The Meetings UI has an account dropdown to pick which calendar to view. Drive fetch tries **host's OAuth first**, then other connected accounts.

### 8.5 Re-consent when scopes change

If new scopes are added to googleOAuth.js, user must visit /api/auth/google/start?force=1 to grant new permissions.

---

## 9. Workspace Events Subscription Setup

### 9.1 Prerequisites

- User must complete OAuth (Section 8)
- Pub/Sub topic + IAM grant (Section 5)
- People API enabled

### 9.2 Subscribe a user

POST /api/meetings/workspace/subscribe

Body: { "email": "host@gmail.com" }

**What happens internally (workspaceEvents.js):**

1. getValidAccessToken(email)
2. Call People API people/me → get Cloud Identity user ID (NOT email!)
3. Build targetResource: //cloudidentity.googleapis.com/users/{USER_ID}
4. POST to workspaceevents.googleapis.com/v1/subscriptions with:
   - eventTypes: conference.ended + transcript.fileGenerated
   - notificationEndpoint.pubsubTopic: projects/transporthub-e8f99/topics/workspace-meet-events
   - ttl: 604800s (7 days)

**Critical fix we made:** targetResource must use Cloud Identity user ID, NOT //meet.googleapis.com/users/{email}.

### 9.3 Verify subscription

GET /api/meetings/workspace/subscriptions?email=host@gmail.com

GET /api/meetings/workspace/setup — returns gcloud commands and topic names

### 9.4 Environment

```
WORKSPACE_EVENTS_PUBSUB_TOPIC=workspace-meet-events
WORKSPACE_EVENTS_PUBSUB_SUBSCRIPTION=workspace-meet-events-sub
WORKSPACE_DRIVE_FETCH_DELAY_MS=180000
WORKSPACE_FETCH_ATTEMPTS=8
WORKSPACE_FETCH_DELAY_SEC=60
WORKSPACE_EVENTS_TTL=604800s
DEFAULT_CALENDAR_EMAIL=muttikavi@gmail.com
```

---

## 10. Google Drive Transcript Fetch — Line by Line

**File:** backend/src/services/googleAutoFetch.js

When a Meet ends, Gemini saves "Notes by Gemini" to the **meeting host's** Drive. We must use the host's OAuth token.

### Step 0 — Resolve who owns the Drive file

**File:** calendarRoster.js → resolveHostDriveFetchPlan()

1. Search Calendar across all connected OAuth accounts for the Meet link / event ID
2. Read organizer.email from calendar event → this is hostEmail
3. Build tryOrder: [hostEmail, ...other connected accounts]

### Step 1 — Wait for Gemini to finish writing

handleConferenceEnded() sleeps WORKSPACE_DRIVE_FETCH_DELAY_MS (default 3 minutes), then retries up to 8 times with 60s delay.

### Step 2 — autoFetchWithRetryForMeeting()

For each email in tryOrder, call autoFetchTranscriptForMeeting():

#### 2a. Calendar attachments (fetchFromCalendarEvent)

- GET Calendar event by event_id
- Check attachments[] for fileId
- Parse description for docs.google.com/document/d/... links
- exportDriveFileAsText(fileId) → plain text

#### 2b. Drive search (fetchFromDriveGeminiNotes)

Build search queries with meet code + title:

```
mimeType='application/vnd.google-apps.document' and fullText contains 'abc-defg-hij'
name contains 'Gemini' or 'Notes by Gemini' or 'Meeting notes'
```

- driveSearch() lists candidates
- classifyDriveArtifact() prefers gemini_notes
- exportDriveFileAsText() for best match

#### 2c. Meet API transcript (fetchFromMeetApiTranscript)

- List conferenceRecords → find by meet code
- List transcripts under conference record
- Fetch transcript entries (speaker + text)

#### 2d. Gmail fallback (fetchFromGmail)

- Search Gmail for Meet recap / Gemini subject lines
- Extract doc links from email body

### Step 3 — Export Google Doc as text

**File:** googleNativeMeet.js → exportDriveFileAsText()

```
GET https://www.googleapis.com/drive/v3/files/{fileId}/export?mimeType=text/plain
Authorization: Bearer {host OAuth token}
```

Minimum 50 characters required or try next candidate.

### Step 4 — Store in BigQuery

storeWorkspaceIngest() in meetWorkspacePipeline.js:

- validateMeetingIngestPayload()
- Dedupe if same meeting ingested within 1 hour
- resolveMeetingRoster() for host + participant emails
- insertRows('meeting_ingest_events', row)

---

## 11. Gemini Intelligence Pipeline

**File:** backend/src/services/intelligencePipeline.js

After ingest is stored:

1. processIngestIntelligence(ingest, traceId)
2. Truncate transcript to GEMINI_EXTRACT_MAX_CHARS (12000)
3. extractSignals() via gemini.js — summary, sentiment_score, risks, action_items
4. detectActivityGap() if opportunity_id linked to CRM
5. buildAlertsFromSignals() — sentiment drop, activity gap, high risks
6. INSERT meeting_intelligence row
7. Optional INSERT signals + transcripts tables

**Circuit breaker:** gemini.js has rate limiting (GEMINI_MIN_INTERVAL_MS) and circuit breaker to avoid API storms.

---

## 12. Notifications and Email Templates

### 12.1 Who gets emailed?

**File:** sellerNotifications.js → resolveNotificationRecipientsAsync()

- Meeting host (organizer from Calendar)
- All participant emails from Calendar attendees + ingest.participants
- NOT collapsed to a single explicit recipient (bug we fixed)

### 12.2 Delivery flow

1. notifyHostAfterIntelligence({ ingest, intel, send: true })
2. createAndDeliverSellerNotifications()
3. For each recipient:
   - Check wasRecentlyNotified() per recipient (24h dedupe)
   - buildEmailHtml() / buildEmailText()
   - sendViaGmail() using OAuth account with gmail.send
   - persistNotification() → seller_notifications table
4. Optional: publish to Pub/Sub topic seller-notifications if SELLER_NOTIFY_VIA includes pubsub

### 12.3 Email template

**File:** backend/src/templates/meetIntelligenceEmail.js

Functions:

- renderMeetIntelligenceEmailHtml() — styled HTML with summary, sentiment, alerts, action items
- renderMeetIntelligenceEmailText() — plain text fallback
- buildEmailSubject() — e.g. "Meet intelligence: {title}"
- normalizeMeetingTitle()

Template receives: hostEmail, recipientEmail, meetingTitle, signals, alerts, appUrl, traceId

### 12.4 Environment

```
SELLER_NOTIFY_VIA=stored,pubsub,gmail
SELLER_NOTIFY_EMAIL=muttikavi@gmail.com
FRONTEND_URL=http://localhost:3000
```

---

## 13. Chrome Meet Extension (Live Agent Path)

**Folder:** meet-extension/

- content.js injects into meet.google.com
- Uses Web Speech API for live caption capture
- Sends chunks to POST /api/meetings/agent/session/sync
- On meeting end, POST /api/meetings/agent/process-meeting
- Backend stores draft ingest, then runs same Gemini + email pipeline

Use when Workspace Events / Drive path is unavailable (e.g. Gemini notes off, personal Gmail without Workspace subscription).

---

## 14. Frontend (Meetings Dashboard)

**File:** frontend/src/pages/Meetings.tsx

- Account dropdown: pick which OAuth calendar email to load
- Lists calendar events with Meet links
- Shows ingests from BigQuery with transcript preview
- "Process meeting" — manual trigger for Drive fetch + Gemini + email
- Displays participant emails and email delivery status per ingest

**API client:** frontend/src/api/index.ts

**Run:**

```
cd frontend && npm start    # port 3000
cd backend && npm start     # port 5000
```

---

## 15. Key API Endpoints (Quick Reference)

| Method | Path | Purpose |
|--------|------|---------|
| GET | /api/auth/google/start | Begin OAuth |
| GET | /api/auth/google/status | List connected accounts |
| GET | /api/auth/google/calendar/events | Calendar events for email |
| GET | /api/meetings/workspace/setup | Workspace Events setup info |
| POST | /api/meetings/workspace/subscribe | Subscribe user to Meet events |
| GET | /api/meetings/workspace/subscriptions | List active subscriptions |
| POST | /api/meetings/workspace/pubsub | Pub/Sub push handler |
| POST | /api/meetings/agent/process-meeting | Manual / extension processing |
| POST | /api/meetings/agent/session/sync | Live extension sync |
| GET | /health | Backend + Gemini circuit breaker status |

---

## 16. Local Developer Setup Checklist

1. Clone repo
2. cd backend && npm install && cp .env.example .env — fill all keys
3. Place service-account-key.json in backend/
4. Run schema.sql in BigQuery console
5. Enable GCP APIs + Pub/Sub topic/subscription (Section 5)
6. Create OAuth client, add test users
7. npm start backend (port 5000)
8. Visit /api/auth/google/start — connect each test account
9. POST /api/meetings/workspace/subscribe for each host
10. cd frontend && npm install && npm start (port 3000)
11. Join a Meet with Gemini notes, end meeting, watch backend logs for [workspaceEvents]

---

## 17. Debugging Tips

| Symptom | Check |
|---------|-------|
| No events after Meet ends | GET /workspace/subscriptions — expired? Re-subscribe |
| transcript_not_ready | Increase WORKSPACE_DRIVE_FETCH_DELAY_MS; host must have Gemini notes ON |
| No OAuth for host | Host must visit /api/auth/google/start |
| Wrong participants emailed | Calendar attendee emails vs display names — check debugRecipients.js |
| Emails not sent | Gmail scope missing — re-OAuth with force=1; check seller_notifications table |
| BigQuery insert fails | Service account roles; dataset name in .env |
| CORS errors | FRONTEND_URL in backend .env |

**Debug scripts:**

```
node backend/src/scripts/debugRecipients.js
node backend/src/scripts/checkNotifications.js
```

---

## 18. Demo Script for Stakeholders

1. Show Meetings UI — connected account, upcoming Meet
2. Join Google Meet — enable "Take notes for me" (Gemini)
3. End meeting — explain Workspace Events → Pub/Sub (show backend log)
4. Wait 3–5 minutes — refresh UI — ingest appears
5. Show BigQuery meeting_ingest_events row
6. Show meeting_intelligence — Gemini summary
7. Show email in host + participant inboxes
8. Optional: show Chrome extension live capture path

---

## 19. Security Notes

- Never commit .env, service-account-key.json, or frontend/.env with secrets
- OAuth tokens stored locally in dev — use Secret Manager in production
- passive-ingest endpoint protected by GMEET_INGEST_API_KEY header
- Pub/Sub push endpoint should verify JWT in production (not yet enforced in dev)

---

## 20. File Map (Where to Look)

| Concern | File |
|---------|------|
| Workspace Events + Pub/Sub | backend/src/services/workspaceEvents.js |
| Meet end → Drive → BQ → Gemini | backend/src/services/meetWorkspacePipeline.js |
| Drive / Calendar / Meet fetch | backend/src/services/googleAutoFetch.js |
| Host resolution | backend/src/services/calendarRoster.js |
| OAuth | backend/src/services/googleOAuth.js |
| BigQuery | backend/src/services/bigquery.js |
| Gemini | backend/src/services/gemini.js |
| Intelligence | backend/src/services/intelligencePipeline.js |
| Email + notify | backend/src/services/sellerNotifications.js |
| Email HTML template | backend/src/templates/meetIntelligenceEmail.js |
| API routes | backend/src/routes/meetings.js, auth.js |
| Server startup | backend/src/server.js |
| Schema | data-pipelines/schema.sql |
| UI | frontend/src/pages/Meetings.tsx |
| Extension | meet-extension/content.js |
| Setup CLI | backend/src/scripts/setupWorkspaceEvents.js |

---

## 21. Glossary

| Term | Meaning |
|------|---------|
| Ingest | One transcript capture event stored in meeting_ingest_events |
| Host | Calendar event organizer — owns Gemini notes in Drive |
| Workspace Events | Google API that pushes Meet lifecycle changes to Pub/Sub |
| Cloud Identity user ID | Numeric ID from People API — required for event subscriptions |
| Pull subscription | Backend actively reads messages from Pub/Sub |
| Gemini notes | Google Doc auto-created by Meet "Take notes for me" |
| trace_id | Correlation ID across logs, BQ rows, and emails |

---

*End of Knowledge Transfer Guide — GTM Intelligence Platform*
