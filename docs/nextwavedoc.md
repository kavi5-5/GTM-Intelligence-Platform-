# Next Wave — Platform Setup & Operations Guide

**GCP Project:** `transporthub-e8f99`  
**Dataset:** `gtm_intelligence`  
**Last updated:** May 2026

This document walks through the platform **one step at a time** — from user access through GCP, BigQuery, Meet pipeline, and notifications. Complete each step before moving to the next.

---

## Step 1 — User Permission & User Access (How a User Registers)

### Overview

This project has **no username/password signup**. A user is “registered” when they **connect their Google account once** via OAuth. That grants the backend permission to access their Calendar, Drive (Gemini notes), Meet API, and Gmail (send intelligence emails).

**Important:** User OAuth access is **separate** from GCP IAM and **separate** from BigQuery. Connecting Google does not add someone as a GCP project member.

---

### 1.1 Three types of “access” (do not mix them)

| Type | Where you set it | Who it’s for | What it allows |
|------|------------------|--------------|----------------|
| **A. OAuth app access** | GCP Console → OAuth consent screen → **Test users** | Each seller / user Gmail | User can click **Allow** on the consent screen and connect |
| **B. Google connect (registration)** | User opens `/api/auth/google/start` | Same user | App stores OAuth tokens for Calendar, Drive, Gmail, Meet |
| **C. GCP IAM** | GCP Console → IAM → **Grant access** | Developers / admins only | Manage BigQuery, Pub/Sub, service accounts in Console |

| User role | Needs A + B (OAuth)? | Needs C (GCP IAM)? |
|-----------|----------------------|--------------------|
| Meeting **host** | **Yes** — Gemini notes live in their Drive | No |
| Seller using **Meetings UI** | **Yes** | No |
| **Participant** (only receives email) | **No** — must be on Calendar invite | No |
| **Developer** viewing BigQuery in Console | No | **Yes** — BigQuery Data Viewer or Admin |

For normal sellers and hosts: only **Step 1A + 1B** are required. Do **not** add seller Gmail accounts as GCP IAM members.

---

### 1.2 Part A — Admin adds user before they can connect

While the OAuth app is in **Testing** mode, only emails on the **Test users** list can connect.

#### Admin steps (once per new user email)

1. Open [OAuth consent → Test users](https://console.cloud.google.com/auth/audience?project=transporthub-e8f99)
2. Click **Add users**
3. Add the user’s Gmail address, for example:
   - `kavimuthi1998@gmail.com`
   - `muttikavi@gmail.com`
   - `muttikavi9968@gmail.com`
4. Save

#### If you skip this step

The user will see errors such as:

- *Access blocked: This app’s request is invalid*
- *The app is in testing mode and only available to test users*

This is **OAuth test-user access**, not BigQuery IAM.

#### OAuth client configuration (admin one-time)

Ensure these match `backend/.env`:

| Setting | Value |
|---------|--------|
| OAuth client | Web application — see [GCP Clients](https://console.cloud.google.com/auth/clients?project=transporthub-e8f99) |
| Redirect URI | `http://localhost:5000/api/auth/google/callback` (exact match, no trailing slash) |
| Env vars | `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI` |

Verify redirect URI:

```
http://localhost:5000/api/auth/google/debug
```

Copy the `redirect_uri` from the response into GCP Console if you get `redirect_uri_mismatch`.

See also: [GMEET-OAUTH-SETUP.md](./GMEET-OAUTH-SETUP.md)

---

### 1.3 Part B — User “registers” (connects Google account)

There is no signup form. Registration = OAuth connect flow.

```
User → Connect Google → Google consent → tokens saved → user appears in app
```

#### Prerequisites

- Backend running: `cd backend && npm run dev` (port 5000)
- Frontend optional: `cd frontend && npm start` (port 3000)
- User signed into **Chrome** with the Gmail you added as a test user

#### User steps

1. Open the **start URL** (never open `/callback` directly):

   ```
   http://localhost:5000/api/auth/google/start
   ```

   Or from the Meetings UI → **Connect Google Calendar**

2. Google shows the consent screen → user clicks **Allow**

3. Google redirects to `/api/auth/google/callback?code=...&state=...` automatically

4. Backend saves tokens and redirects to:

   ```
   http://localhost:3000/meetings?connected=1&email=user@gmail.com
   ```

5. Verify the user is connected:

   ```
   http://localhost:5000/api/auth/google/status
   ```

   Response should include their email under `connected_users`.

#### Force re-consent (new scopes or Gmail send failed)

```
http://localhost:5000/api/auth/google/start?force_consent=1
```

---

### 1.4 What permissions (scopes) the user grants

When the user clicks **Allow**, they grant these scopes (defined in `backend/src/services/googleOAuth.js`):

| Scope | Purpose |
|-------|---------|
| `calendar.events.readonly` / `calendar.readonly` | Read Calendar events, host, participants, Meet links |
| `drive.readonly` | Fetch Gemini notes / Meet docs from Drive |
| `meetings.space.readonly` | Meet API transcript access |
| `gmail.readonly` | Optional Gmail fallback for transcript links |
| `gmail.send` | Send Meet intelligence emails |
| `openid`, `email`, `profile` | Identify connected user |

---

### 1.5 Where tokens are stored (not BigQuery)

| Environment | Storage | Location |
|-------------|---------|----------|
| **Local dev** | JSON file | `backend/.oauth-tokens.json` (gitignored) |
| **Production** | Firestore | Collection `calendar_connections`, document ID = user email |

Each stored connection includes:

- `email`
- `access_token` (short-lived, ~1 hour)
- `refresh_token` (long-lived, used to get new access tokens)
- `expiry_date`
- `scope`
- `updated_at`

**BigQuery does not store OAuth tokens.** BigQuery only stores meeting data and email delivery audit rows after processing.

Token storage code: `backend/src/services/tokenStore.js`, `backend/src/services/googleOAuth.js`

---

### 1.6 Who must connect OAuth?

| Person | Connect required? | Reason |
|--------|-------------------|--------|
| **Meeting host** | **Yes** | Gemini “Take notes for me” saves to **host’s** Drive |
| **Any seller using the Meetings dashboard** | **Yes** | Load calendar, process meetings, send emails |
| **Calendar participant** | **No** | Receives email if their address is on the Calendar invite |
| **Developer viewing data in BigQuery Console** | **No** (uses GCP IAM instead) | Console access only |

Each Google account that **hosts** Meets should complete OAuth once.

---

### 1.7 How the app knows who is connected

| Method | Details |
|--------|---------|
| **API** | `GET /api/auth/google/status` → lists `connected_users` |
| **Frontend** | Meetings page (`frontend/src/pages/Meetings.tsx`) loads connected users and shows account dropdown |
| **Local file** | `backend/.oauth-tokens.json` — top-level keys are email addresses |

**Auth routes:** `backend/src/routes/auth.js`

| Endpoint | Purpose |
|----------|---------|
| `GET /api/auth/google/start` | Begin OAuth (redirect to Google) |
| `GET /api/auth/google/callback` | Google redirect handler — saves tokens |
| `GET /api/auth/google/status` | List connected accounts |
| `GET /api/auth/google/debug` | Show redirect URI for GCP Console |
| `GET /api/auth/google/calendar/events?email=` | Calendar events with Meet links |

---

### 1.8 Common mistakes

| Wrong | Right |
|-------|-------|
| Open `/api/auth/google/callback` manually | Open `/api/auth/google/start` only |
| Add seller Gmail in GCP IAM | Add seller in OAuth **Test users** only |
| Expect BigQuery to store login tokens | Tokens in `.oauth-tokens.json` or Firestore |
| Restart backend between start and Google redirect | Keep backend running until callback completes |
| Use `127.0.0.1` in redirect unless `.env` matches | Use `localhost` consistently |
| Chrome signed in as different Gmail than test user | Sign in as the same email added to test users |

---

### 1.9 End-to-end checklist — add a new user

| Step | Who | Action |
|------|-----|--------|
| 1 | Admin | Add user email to OAuth **Test users** in GCP Console |
| 2 | Admin | Confirm OAuth client redirect URI matches `backend/.env` |
| 3 | User | Sign into Chrome as that Gmail |
| 4 | User | Open `http://localhost:5000/api/auth/google/start` |
| 5 | User | Click **Allow** on Google consent screen |
| 6 | Admin / user | Verify `GET /api/auth/google/status` lists the email |
| 7 | Admin (optional) | Subscribe Workspace Events: `POST /api/meetings/workspace/subscribe` with `{ "email": "host@gmail.com" }` |
| 8 | User | Host a Meet with **Take notes for me** (Gemini) enabled |

---

### 1.10 Quick verification commands

**List connected users:**

```
http://localhost:5000/api/auth/google/status
```

**Check calendar access for one user:**

```
http://localhost:5000/api/auth/google/calendar/events?email=muttikavi@gmail.com
```

**Check local token file (dev):**

```
backend/.oauth-tokens.json
```

Each key should be an email; `scope` should include `gmail.send`.

---

### 1.11 Summary

| Question | Answer |
|----------|--------|
| How does a user register? | Visit `/api/auth/google/start` and click **Allow** |
| Where is admin setup? | GCP OAuth consent → **Test users** |
| Where are tokens stored? | `.oauth-tokens.json` (dev) or Firestore `calendar_connections` (prod) |
| Is registration in BigQuery? | **No** |
| Do participants need OAuth? | **No** — only hosts / dashboard users |

**One-line summary:** Admin adds email to OAuth test users → user visits `/api/auth/google/start` → Allow → user is registered.

---

## Step 2 — OAuth Tokens: How We Get Them, Where They Live, What Happens When They Expire

After Step 1 (user connected Google), the backend holds **two tokens** per user. This step explains how they are obtained, stored, refreshed automatically, and when the user must connect again.

---

### 2.1 Two tokens per user

| Token | Lifetime | Purpose |
|-------|----------|---------|
| **access_token** | ~1 hour | Sent on every Google API call (Calendar, Drive, Gmail) |
| **refresh_token** | Long-lived (until revoked) | Used to get a **new** access_token without user clicking Allow again |

You never manually copy tokens. The backend gets them from Google during OAuth and saves them.

---

### 2.2 How we get tokens (first time — after Step 1 Part B)

```
User opens /api/auth/google/start
        │
        ▼
Backend redirects to Google consent URL
  • access_type=offline     ← asks Google for a refresh_token
  • scope=calendar,drive,gmail,meet,...
        │
        ▼
User clicks Allow
        │
        ▼
Google redirects to /api/auth/google/callback?code=...&state=...
        │
        ▼
Backend: exchangeCodeForTokens(code)
  POST https://oauth2.googleapis.com/token
  grant_type=authorization_code
        │
        ▼
Google returns JSON:
  • access_token
  • refresh_token        ← only on first consent (or force_consent=1)
  • expires_in           ← usually 3600 seconds
  • scope
        │
        ▼
Backend: fetchUserEmail(access_token) → get Gmail address
        │
        ▼
Backend: saveConnection(email, tokens) → tokenStore
```

**Code:** `backend/src/routes/auth.js` (callback), `backend/src/services/googleOAuth.js` (`exchangeCodeForTokens`, `saveConnection`)

**Important:** `access_type=offline` in `buildAuthUrl()` is required so Google issues a `refresh_token`. Without it, when the access token expires the user must reconnect manually.

---

### 2.3 Where tokens are stored

| Environment | Storage | Path / location |
|-------------|---------|-----------------|
| **Local dev** (`NODE_ENV=development`) | JSON file | `backend/.oauth-tokens.json` |
| **Local dev** (explicit) | JSON file | Set `OAUTH_TOKEN_STORE=file` |
| **Production** | Firestore | Collection `calendar_connections`, document ID = user email |

**Not stored in:** BigQuery, frontend, git (file is in `.gitignore`).

#### Example shape in `.oauth-tokens.json`

```json
{
  "muttikavi@gmail.com": {
    "email": "muttikavi@gmail.com",
    "access_token": "ya29....",
    "refresh_token": "1//0g....",
    "expiry_date": 1716825600000,
    "scope": "... gmail.send ... calendar.readonly ...",
    "updated_at": "2026-05-27T10:00:00.000Z"
  }
}
```

**Code:** `backend/src/services/tokenStore.js` (`saveConnection`, `getConnection`)

When refreshing, if Google does not return a new `refresh_token`, the store **keeps the old refresh_token** so it is not lost.

---

### 2.4 How the app uses tokens (every API call)

Any feature that needs Google data calls:

```javascript
getValidAccessToken(email)   // googleOAuth.js
```

Used by: Calendar events, Drive fetch, Gmail send, Workspace Events subscribe, Meet API.

Flow inside `getValidAccessToken()`:

```
Load connection for email from tokenStore
        │
        ▼
Is access_token still valid? (expiry_date > now + 60 seconds)
        │
   YES ─┴─► Return access_token immediately
        │
   NO
        │
        ▼
Is refresh_token present?
        │
   NO ──┴─► ERROR: "Re-connect via /api/auth/google/start"
        │
   YES
        │
        ▼
POST https://oauth2.googleapis.com/token
  grant_type=refresh_token
        │
        ▼
Save new access_token (+ expiry) to tokenStore
        │
        ▼
Return new access_token
```

**This refresh is automatic.** The user does not need to do anything when the access token expires (~1 hour), as long as `refresh_token` exists.

---

### 2.5 When access token expires — what happens

| Scenario | What the app does | What the user does |
|----------|-------------------|-------------------|
| Access token expired, refresh_token OK | **Auto-refresh** on next API call | **Nothing** |
| No connection for email | Returns null / API error | Complete Step 1 Part B again |
| refresh_token missing | Error: reconnect | Open `/api/auth/google/start?force_consent=1` |
| User revoked app access in Google Account | Refresh fails | Reconnect via `/api/auth/google/start` |
| New scopes added in code | Old token missing scopes | Reconnect with `?force_consent=1` |
| refresh_token expired / invalid (rare) | Refresh fails | Reconnect with `?force_consent=1` |

#### Google Account → Third-party access

User can revoke at: https://myaccount.google.com/permissions  
After revoke, reconnect with `/api/auth/google/start`.

---

### 2.6 How to verify tokens are healthy

**List connected users and refresh_token status:**

```
GET http://localhost:5000/api/auth/google/status
```

Response includes `has_refresh_token: true/false` per user.  
If `false`, user should reconnect with `force_consent=1`.

**Inspect local file (dev only):**

```
backend/.oauth-tokens.json
```

Check:

- Email key exists
- `refresh_token` is not null
- `scope` includes `gmail.send` (for emails) and `drive.readonly` (for Gemini notes)

**Test Calendar API (proves token works):**

```
GET http://localhost:5000/api/auth/google/calendar/events?email=USER@gmail.com
```

If this works, token get/refresh is working.

---

### 2.7 Force reconnect (when auto-refresh is not enough)

Use when:

- Gmail send fails (“no gmail.send scope”)
- Drive fetch fails with 401/403
- `has_refresh_token: false` in status
- Scopes were added to the app after first connect

**URL:**

```
http://localhost:5000/api/auth/google/start?force_consent=1
```

This shows the Google consent screen again and issues a new `refresh_token`.

---

### 2.8 Token lifecycle diagram

```
┌─────────────────────────────────────────────────────────────┐
│  FIRST CONNECT (Step 1)                                     │
│  code → access_token + refresh_token → saved to store       │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  NORMAL OPERATION (hours/days/weeks)                        │
│  getValidAccessToken() → use access_token for Google APIs   │
└─────────────────────────────────────────────────────────────┘
                            │
              access_token expires (~1 hr)
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  AUTO REFRESH (no user action)                              │
│  refresh_token → new access_token → update store            │
└─────────────────────────────────────────────────────────────┘
                            │
         refresh fails OR revoked OR no refresh_token
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  MANUAL RECONNECT                                           │
│  /api/auth/google/start?force_consent=1                     │
└─────────────────────────────────────────────────────────────┘
```

---

### 2.9 Service account vs user OAuth token (reminder)

| | User OAuth token | Service account (`service-account-key.json`) |
|--|------------------|---------------------------------------------|
| **Used for** | Calendar, Drive, Gmail, Meet (user data) | BigQuery, Pub/Sub, Firestore |
| **Stored in** | `.oauth-tokens.json` / Firestore | JSON key file / env var |
| **Expires** | access_token ~1 hr; auto-refresh | Key does not expire (rotate if leaked) |
| **Step** | Step 1 + Step 2 (this section) | Step 3 (next) |

Do not use the service account to read a user's Drive or send Gmail.

---

### 2.10 Common errors and fixes

| Error / symptom | Cause | Fix |
|-----------------|-------|-----|
| `No calendar connection for email` | User never completed Step 1 | `/api/auth/google/start` |
| `Calendar token expired ... Re-connect` | No refresh_token saved | `/api/auth/google/start?force_consent=1` |
| `No OAuth token for X ... gmail.send` | Missing scope or wrong account | Reconnect with force_consent |
| Token works locally but not on server | `.oauth-tokens.json` not on server | Use Firestore in prod or copy store securely |
| Multiple accounts — wrong one used | Pick account in Meetings UI dropdown | Select correct connected email |

---

### 2.11 Step 2 checklist

| Step | Action |
|------|--------|
| 1 | User completed Step 1 (connected Google) |
| 2 | Confirm `GET /api/auth/google/status` shows email with `has_refresh_token: true` |
| 3 | Confirm `backend/.oauth-tokens.json` has `access_token`, `refresh_token`, `expiry_date` |
| 4 | Test `GET /api/auth/google/calendar/events?email=...` returns events |
| 5 | Wait 1+ hour or delete `access_token` in file — next API call should still work (auto-refresh) |
| 6 | If refresh fails, use `/api/auth/google/start?force_consent=1` |

---

### 2.12 Summary

| Question | Answer |
|----------|--------|
| How do we get tokens? | Google OAuth callback exchanges `code` for tokens |
| Where stored? | `backend/.oauth-tokens.json` (dev) or Firestore `calendar_connections` (prod) |
| Access token expired? | Backend **auto-refreshes** using `refresh_token` |
| User action needed? | **Only** if refresh_token missing, revoked, or scopes changed |
| In BigQuery? | **No** — tokens never go to BigQuery |

**One-line summary:** First connect saves access + refresh tokens; every API call uses `getValidAccessToken()` which auto-refreshes hourly — user only reconnects if refresh breaks.

---

## Step 3 — Google Calendar API: Fetch Meetings & Extract Metadata

After Step 1 (user connected) and Step 2 (tokens stored), the app reads the user’s Google Calendar to list Meet events and extract host, participants, duration, Meet link, and other metadata.

---

### 3.1 Which Google API we use

| API | Version | OAuth scope | Purpose in this project |
|-----|---------|-------------|-------------------------|
| **Google Calendar API** | v3 | `calendar.readonly`, `calendar.events.readonly` | List events, read host, attendees, Meet link, times |
| Google Drive API | v3 | `drive.readonly` | Fetch Gemini notes (Step 4+ — transcript path) |
| Gmail API | v1 | `gmail.readonly`, `gmail.send` | Send intelligence emails (later step) |
| Google Meet API | v2 | `meetings.space.readonly` | Conference records / transcripts (later step) |
| People API | v1 | (via profile scope) | Cloud Identity user ID for Workspace Events |

**Step 3 focuses on Calendar API only** — how meetings appear in the UI and how metadata is built.

**Base URL used in code:**

```
https://www.googleapis.com/calendar/v3/calendars/primary/events
```

**Auth:** User OAuth `access_token` from Step 2 — **not** the service account.

---

### 3.2 End-to-end flow (UI → backend → Google)

```
Meetings page (frontend)
        │
        ▼
GET /api/auth/google/calendar/events?email=USER@gmail.com&past_days=7&limit=30
        │
        ▼
auth.js → listUpcomingMeetings(email)
        │
        ▼
getValidAccessToken(email)          ← Step 2 auto-refresh
        │
        ▼
GET calendar/v3/calendars/primary/events?timeMin=...&timeMax=...&singleEvents=true
        │
        ▼
mapCalendarEvent() for each item    ← extract metadata
        │
        ▼
Filter: only events with meet_link  ← backend route
        │
        ▼
JSON returned to frontend → Meetings list
```

**Frontend call:** `frontend/src/api/index.ts` → `getCalendarMeetEvents(email, pastDays)`  
**Backend route:** `backend/src/routes/auth.js` → `GET /google/calendar/events`  
**Core logic:** `backend/src/services/googleOAuth.js` → `listUpcomingMeetings`, `mapCalendarEvent`

---

### 3.3 How we fetch all Google Meet events from Calendar

#### Backend API

```
GET /api/auth/google/calendar/events?email={userEmail}&past_days=7&limit=30
```

| Query param | Default | Meaning |
|-------------|---------|---------|
| `email` | *(required)* | Connected OAuth account whose calendar to read |
| `past_days` | 0 (upcoming only) or 7 from UI | How many days back to include |
| `limit` | 20 (max 50) | Max events returned from Google |

#### What Google Calendar API request looks like

```
GET https://www.googleapis.com/calendar/v3/calendars/primary/events
  ?maxResults=30
  &singleEvents=true
  &orderBy=startTime
  &timeMin=2026-05-20T00:00:00.000Z    ← now minus past_days
  &timeMax=2026-06-10T00:00:00.000Z    ← optional, ~14 days ahead from route
Authorization: Bearer {user access_token}
```

**Notes:**

- Reads **`primary`** calendar of the connected user (the calendar of the Gmail they OAuth’d with)
- `singleEvents=true` expands recurring meetings into individual instances
- Backend returns **all** mapped events; route filters to **`with_meet_link`** only (events that have a Google Meet URL)

#### Frontend (Meetings page)

```typescript
// frontend/src/pages/Meetings.tsx
getCalendarMeetEvents(userEmail, 7)  // past 7 days + upcoming
```

User picks account from dropdown → `loadCalendar(email)` → events shown in UI.

---

### 3.4 How meeting metadata is extracted

Raw Google Calendar event JSON is transformed by **`mapCalendarEvent(ev)`** in `googleOAuth.js`.

#### Source fields from Google → our fields

| Google Calendar field | Extracted as | Example |
|----------------------|--------------|---------|
| `ev.id` | `event_id` | Calendar event ID (used as `meeting_id` in ingest) |
| `ev.summary` | `summary` | `"Project discussion"` |
| `ev.description` | `description` | Event body text (may contain doc links) |
| `ev.location` | `location` | Room or address |
| `ev.status` | `status` | `confirmed`, `cancelled` |
| `ev.start.dateTime` / `date` | `start` | Meeting start ISO time |
| `ev.end.dateTime` / `date` | `end` | Meeting end ISO time |
| computed from start/end | `duration_minutes`, `duration_seconds`, `duration_label` | `"45 min"`, `"1h 30m"` |
| `ev.organizer.email` | `organizer`, `host_email` | Host Gmail |
| `ev.organizer.displayName` | `organizer_name` | Display name |
| `ev.attendees[]` | `participants`, `attendees` | List with email, name, role, RSVP |
| `ev.hangoutLink` or `conferenceData.entryPoints` | `meet_link` | `https://meet.google.com/abc-defg-hij` |
| from meet_link | `meeting_id` (meet code) | `abc-defg-hij` |
| `ev.htmlLink` | `html_link` | Open in Google Calendar |
| `ev.created`, `ev.updated` | `created`, `updated` | Audit timestamps |

#### Meet link extraction (two sources)

```javascript
const meet_link =
  ev.hangoutLink ||
  ev.conferenceData?.entryPoints?.find((e) => e.entryPointType === 'video')?.uri ||
  null;
```

#### Meet code extraction

From URL `https://meet.google.com/abc-defg-hij`:

```javascript
extractMeetCodeFromLink(meet_link)  →  "abc-defg-hij"
```

Pattern: `[a-z]{3}-[a-z]{4}-[a-z]{3}`

#### Host vs participants

For each attendee in `ev.attendees`:

| Field | Logic |
|-------|--------|
| `email` | Attendee email (skip `@resource.calendar.google.com` room resources) |
| `name` | `displayName` or part before `@` |
| `role` | `"host"` if `attendee.organizer` or email matches `organizer.email`, else `"participant"` |
| `response` | `responseStatus` — `accepted`, `declined`, `tentative`, `needsAction` |

If organizer is not in attendees list, host is added from `ev.organizer`.

**Output object shape (one event):**

```json
{
  "event_id": "abc123xyz",
  "meeting_id": "abc-defg-hij",
  "summary": "Project discussion",
  "description": "...",
  "start": "2026-05-27T10:00:00+05:30",
  "end": "2026-05-27T10:45:00+05:30",
  "duration_minutes": 45,
  "duration_label": "45 min",
  "organizer": "host@gmail.com",
  "organizer_name": "Host Name",
  "host_email": "host@gmail.com",
  "host": { "email": "host@gmail.com", "name": "Host Name", "role": "host" },
  "participants": [
    { "email": "host@gmail.com", "name": "Host Name", "role": "host", "response": "accepted" },
    { "email": "guest@gmail.com", "name": "Guest", "role": "participant", "response": "accepted" }
  ],
  "attendees": ["host@gmail.com", "guest@gmail.com"],
  "meet_link": "https://meet.google.com/abc-defg-hij",
  "html_link": "https://calendar.google.com/..."
}
```

---

### 3.5 Roster service — metadata for pipeline & emails

**File:** `backend/src/services/calendarRoster.js`

When processing a meeting (ingest, emails, Drive fetch), the app needs host + participants even if the UI did not send full data. **`resolveMeetingRoster()`** resolves metadata using this priority:

```
1. Google Calendar lookup (source of truth)
      lookupCalendarEventBy event_id OR meet code OR title
      across ALL connected OAuth accounts
        │
        ▼
2. Client-provided roster (from Meetings UI)
        │
        ▼
3. Explicit organizer_email only
        │
        ▼
4. Fallback empty / unknown
```

**`buildRosterFromEvent()`** converts calendar event → roster:

| Roster field | Source |
|--------------|--------|
| `source` | `"google_calendar"` |
| `event_id` | Calendar event ID |
| `meeting_id` | Meet code |
| `title` | Event summary |
| `host_email` / `host` | Organizer |
| `participants` | All attendees with roles |
| `participant_emails` | Email list for notifications |
| `meet_link` | Meet URL |
| `duration_*` | Computed duration |

**Cross-account lookup:** If host calendar is on a different connected account, `findCalendarEventAcrossAccounts()` searches every OAuth-connected email — important when viewer ≠ host.

---

### 3.6 Calendar API endpoints in this project

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/auth/google/calendar/events?email=` | List Meet events for Meetings UI |
| GET | *(internal)* `getCalendarEvent(email, eventId)` | Single event by ID |
| GET | *(internal)* `getCalendarMeetingMetadata(...)` | Full metadata for pipeline |
| GET | *(internal)* `findCalendarEventByMeetCode(...)` | Find event after Meet ends |

---

### 3.7 Example: test Calendar fetch manually

**1. Ensure user connected (Step 1 + 2)**

**2. Call API:**

```
GET http://localhost:5000/api/auth/google/calendar/events?email=muttikavi@gmail.com&past_days=7&limit=30
```

**3. Sample response:**

```json
{
  "email": "muttikavi@gmail.com",
  "total": 12,
  "with_meet_link": 5,
  "events": [
    {
      "event_id": "...",
      "summary": "Weekly sync",
      "meet_link": "https://meet.google.com/xxx-yyyy-zzz",
      "host_email": "muttikavi@gmail.com",
      "participants": [ ... ]
    }
  ]
}
```

Only events **with** `meet_link` are in the `events` array.

---

### 3.8 What metadata is used later in the pipeline

| Metadata | Used for |
|----------|----------|
| `host_email` | Drive fetch (Gemini notes in host’s Drive), email From resolution |
| `participants` / `participant_emails` | Intelligence email recipients |
| `meet_link` / `meeting_id` | Drive search, Meet API, dedupe in BigQuery |
| `event_id` | `meeting_id` in `meeting_ingest_events` |
| `start` / `end` / `duration_*` | UI display, meeting_end_at |
| `summary` | Email subject, BigQuery title |
| `description` | Calendar attachment / doc link discovery |

---

### 3.9 Common issues

| Problem | Cause | Fix |
|---------|-------|-----|
| Empty events list | No Meet links on calendar events | Create Calendar event with **Add Google Meet video conferencing** |
| `404 No calendar connection` | Email not in OAuth store | Step 1 — connect that Gmail |
| Wrong host shown | Viewer account ≠ organizer | Roster uses `organizer.email`; check `host_email` in response |
| Event missing | Outside `past_days` window | Increase `past_days` query param |
| Only one calendar | API reads `primary` only | User must OAuth with the account that owns the calendar |
| Participant names ≠ emails | Google `displayName` vs email | Use `participants[].email` for notifications, not display name |

---

### 3.10 Step 3 checklist

| Step | Action |
|------|--------|
| 1 | User connected with Calendar scopes (Step 1 + 2) |
| 2 | Create a Calendar event with Google Meet link |
| 3 | `GET /api/auth/google/calendar/events?email=...&past_days=7` returns the event |
| 4 | Confirm response includes `meet_link`, `host_email`, `participants` |
| 5 | Open Meetings UI — same event appears in list |
| 6 | Verify `meeting_id` (meet code) matches URL |

---

### 3.11 Summary

| Question | Answer |
|----------|--------|
| Which API? | **Google Calendar API v3** |
| How fetched? | `listUpcomingMeetings()` with user OAuth token |
| Our API endpoint? | `GET /api/auth/google/calendar/events?email=` |
| Meet-only filter? | Backend keeps events where `meet_link` is not null |
| How metadata extracted? | `mapCalendarEvent()` + `calendarRoster.js` |
| Where stored? | Returned to UI; later copied into BigQuery on ingest |

**One-line summary:** User OAuth token → Calendar API lists primary calendar events → `mapCalendarEvent()` pulls host, participants, times, Meet link, and meet code → Meetings UI and pipeline use that roster.

---

## Step 4 — Gemini Notes in Drive: Detect, Trigger & Fetch Transcript

During a Google Meet, if the host enables **“Take notes for me”** (Gemini), Google writes a Google Doc to the **host’s Drive** after/during the call. This step explains how we know the transcript exists, what triggers our backend, which APIs fetch it, and how text reaches BigQuery.

**Prerequisite:** Steps 1–3 complete (OAuth connected, host on Calendar, Workspace Events subscribed for that user).

---

### 4.1 What Google does during / after the Meet

```
Host starts Meet with "Take notes for me" (Gemini) ON
        │
        ▼
During call: Gemini captures notes in real time
        │
        ▼
After call ends: Google saves a Google Doc to HOST's Google Drive
  • Typical names: "Notes by Gemini", "Meeting notes", title + meet code in doc
        │
        ▼
Google may also expose transcript via Meet API v2 (Workspace accounts)
```

**Critical rule:** The Gemini doc lives in the **meeting host’s** Drive (Calendar `organizer`), not necessarily the viewer’s account. We fetch using **host OAuth token first** (`resolveHostDriveFetchPlan`).

---

### 4.2 How we identify the transcript is saved (detection)

We do **not** poll Drive every second. We use **Google Workspace Events API** + optional manual UI trigger.

#### Automatic detection — two event types

| Event | When Google fires it | Meaning |
|-------|----------------------|---------|
| `google.workspace.meet.conference.v2.ended` | Meet conference ends | Start fetch after delay — doc may still be writing |
| `google.workspace.meet.transcript.v2.fileGenerated` | Transcript file is ready | Strong signal — fetch immediately via Meet API or Drive |

**Flow:**

```
Meet ends / transcript ready
        │
        ▼
Google Workspace Events API
        │
        ▼
Cloud Pub/Sub topic: workspace-meet-events
        │
        ▼
Backend pull listener (workspace-meet-events-sub)
  OR push: POST /api/meetings/workspace/pubsub
        │
        ▼
processWorkspaceEvent() → route by eventType
        │
        ├─ conference.ended     → handleConferenceEnded()
        └─ transcript.fileGenerated → handleTranscriptFileGenerated()
```

**Code:** `backend/src/services/workspaceEvents.js`, `backend/src/services/meetWorkspacePipeline.js`

**Setup required (one-time per host):**

```
POST /api/meetings/workspace/subscribe
Body: { "email": "host@gmail.com" }
```

Subscription TTL ~7 days — renew weekly (`WORKSPACE_EVENTS_TTL=604800s`).

#### Manual detection (UI / API)

| Method | When used |
|--------|-----------|
| **Meetings UI → Process meeting** | User clicks after call; polls Drive |
| `POST /api/meetings/agent/process-meeting` | Same pipeline without Workspace Events |
| `probeGeminiArtifacts()` | Check if doc exists in Drive **without** ingesting |

Probe returns: `gemini_notes_in_drive`, `meet_transcript_in_drive`, `meet_api_transcript_ready`, `recommended_source`.

---

### 4.3 What triggers the fetch (automatic path)

#### Trigger 1 — Conference ended

`handleConferenceEnded()` in `meetWorkspacePipeline.js`:

1. Receive Pub/Sub message with `conferenceRecord.name`
2. `fetchConferenceRecord()` → get meet code + end time
3. `resolveFetchContext()` → Calendar event + **host Drive account**
4. **Wait** `WORKSPACE_DRIVE_FETCH_DELAY_MS` (default **3 minutes**) — Gemini doc may not exist yet
5. `autoFetchWithRetryForMeeting()` — up to **8 attempts**, **60s** apart
6. If found → `storeWorkspaceIngest()` → BigQuery → Gemini intelligence → email

#### Trigger 2 — Transcript file generated (preferred)

`handleTranscriptFileGenerated()`:

1. Receive Pub/Sub with `transcript.name` resource
2. `fetchTranscriptByResourceName()` — Meet API direct pull
3. If empty → fallback to Drive search (same as Trigger 1)
4. Store ingest → intelligence → email

**Env vars:**

```env
WORKSPACE_EVENTS_PUBSUB_TOPIC=workspace-meet-events
WORKSPACE_EVENTS_PUBSUB_SUBSCRIPTION=workspace-meet-events-sub
WORKSPACE_DRIVE_FETCH_DELAY_MS=180000
WORKSPACE_FETCH_ATTEMPTS=8
WORKSPACE_FETCH_DELAY_SEC=60
```

**Server start:** If `WORKSPACE_EVENTS_PUBSUB_SUBSCRIPTION` is set, `server.js` calls `startWorkspaceEventsPullListener()`.

---

### 4.4 APIs used to fetch transcript (in order)

All calls use **host OAuth `access_token`** (Step 2), not service account.

| # | API | Endpoint / method | Purpose |
|---|-----|-------------------|---------|
| 1 | **Google Calendar API** | `GET .../calendars/primary/events/{eventId}` | Attachments + doc links in event description |
| 2 | **Google Drive API** | `GET drive/v3/files?q=...` | Search Gemini docs by meet code / title |
| 3 | **Google Drive API** | `GET drive/v3/files/{id}/export?mimeType=text/plain` | Export Google Doc → plain text transcript |
| 4 | **Google Meet API v2** | `GET meet.googleapis.com/v2/conferenceRecords` | List recent conferences |
| 5 | **Google Meet API v2** | `GET .../conferenceRecords/{id}/transcripts` | List transcripts for conference |
| 6 | **Google Meet API v2** | `GET .../transcripts/{id}/entries` | Read transcript lines (speaker text) |
| 7 | **Google Meet API v2** | `GET .../transcripts/{id}` | Get `docsDestination` → Drive doc ID |
| 8 | **Gmail API** | `GET gmail/v1/users/me/messages?q=...` | Fallback: Gemini summary email + doc links |

**OAuth scopes required:** `drive.readonly`, `meetings.space.readonly`, `gmail.readonly`, `calendar.readonly`

**Code:** `backend/src/services/googleAutoFetch.js`, `backend/src/services/googleNativeMeet.js`

---

### 4.5 Fetch order inside `autoFetchTranscript()` (line by line)

For each account in **host-first try order**:

```
Step A — Calendar event attachments
  • attachments[].fileId on calendar event
  • docs.google.com links in event description
  • exportDriveFileAsText(fileId)

Step B — Drive search (main path for Gemini notes)
  • Query examples:
    mimeType='application/vnd.google-apps.document'
    AND fullText contains 'abc-defg-hij'   ← meet code
    AND (name contains 'Gemini' OR 'Notes by Gemini' OR 'Meeting notes')
  • classifyDriveArtifact() → prefer gemini_notes
  • Pick newest doc after meeting_end_at
  • exportDriveFileAsText()

Step C — Meet API v2
  • List conferenceRecords → match by time / meet code
  • List transcripts → fetch entries OR docsDestination doc

Step D — Gmail fallback
  • Search: gemini, meeting notes, transcript
  • Parse body or linked Drive doc IDs
```

Minimum transcript length: **50 characters** or try next source.

**Host-first accounts:** `resolveHostDriveFetchPlan()` → `[hostEmail, ...other connected OAuth emails]`

---

### 4.6 Drive search — how we match the right doc

**File name patterns** (`googleAutoFetch.js`):

- `notes by gemini`
- `gemini notes`
- `take notes for me`
- `meeting notes`
- `meet notes`

**Search also uses:**

- Meet code in document **fullText** (from Meet URL `abc-defg-hij`)
- Calendar event **title** in document name
- **createdTime** after meeting (within ~1 hour before `meeting_end_at`)

**Export:**

```
GET https://www.googleapis.com/drive/v3/files/{fileId}/export?mimeType=text/plain
Authorization: Bearer {host access_token}
→ plain text transcript string
```

---

### 4.7 End-to-end diagram (automatic pipeline)

```
┌─────────────────────────────────────────────────────────────────┐
│  USER: Host runs Meet with Gemini notes ON                      │
└─────────────────────────────────────────────────────────────────┘
                            │
                     Meet ends
                            │
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│  DETECT: Workspace Events → Pub/Sub → backend listener          │
│  Events: conference.ended | transcript.fileGenerated            │
└─────────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│  RESOLVE: Calendar roster → host email → host OAuth token        │
└─────────────────────────────────────────────────────────────────┘
                            │
                   Wait 3 min (conference.ended only)
                            │
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│  FETCH: Calendar → Drive → Meet API → Gmail (retry 8×60s)       │
└─────────────────────────────────────────────────────────────────┘
                            │
                     transcript found
                            │
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│  STORE: INSERT meeting_ingest_events (BigQuery)                   │
│  source: workspace-events-google-drive-gemini-notes (example)   │
└─────────────────────────────────────────────────────────────────┘
                            │
                            ▼
                    Step 5+ → Gemini extract → email
```

---

### 4.8 What gets stored when fetch succeeds

**Table:** `gtm_intelligence.meeting_ingest_events`

| Field | Source |
|-------|--------|
| `transcript` | Exported doc text or Meet API entries |
| `meeting_id` | Calendar `event_id` or meet code |
| `organizer_email` | Host from Calendar roster |
| `participants` | From Calendar roster |
| `source` | e.g. `workspace-events-google-drive-gemini-notes` |
| `raw_payload` | `drive_link`, `drive_account`, `host_email`, `conference_record`, `steps_tried` |

**Validation:** Transcript must pass `validateMeetingIngestPayload()` (minimum length).

**Dedupe:** Same meeting not re-ingested within 1 hour if source includes `workspace`.

---

### 4.9 Manual trigger (without Workspace Events)

If Pub/Sub is not set up or event missed:

**UI:** Meetings page → select event → **Process meeting**

**API:**

```
POST /api/meetings/agent/process-meeting
{
  "email": "host@gmail.com",
  "meeting_id": "calendar_event_id",
  "meet_link": "https://meet.google.com/abc-defg-hij",
  "title": "Project discussion",
  "meeting_end_at": "2026-05-27T11:00:00Z",
  "poll": true,
  "poll_attempts": 4,
  "poll_delay_sec": 30,
  "extract_signals": true
}
```

Same fetch logic — polls Drive until doc appears or attempts exhausted.

**Probe only (no ingest):**

```
GET /api/meetings/agent/gemini-probe?email=...&meet_link=...&meeting_id=...
```

Returns whether Gemini doc is visible in Drive yet.

---

### 4.10 API summary — what each is for

| API | Use in Step 4 |
|-----|----------------|
| **Workspace Events API** | Subscribe to Meet end / transcript ready → triggers pipeline |
| **Cloud Pub/Sub** | Delivers events to backend (pull subscription in dev) |
| **Google Calendar API** | Find host, meet code, attachments (Step 3 roster) |
| **Google Drive API** | **Primary:** search + export Gemini Google Doc from host Drive |
| **Google Meet API v2** | Direct transcript entries when Workspace exposes them |
| **Gmail API** | Last-resort fetch from recap emails |
| **BigQuery** | Store fetched transcript in `meeting_ingest_events` |

**Not used for Drive fetch:** Service account (`service-account-key.json`) — cannot read personal `@gmail.com` Drive without domain-wide delegation.

---

### 4.11 Common issues

| Symptom | Cause | Fix |
|---------|-------|-----|
| `transcript_not_ready` | Gemini doc not written yet | Wait 5–15 min; increase `WORKSPACE_DRIVE_FETCH_DELAY_MS` |
| Empty Drive search | Host did not enable Gemini notes | Turn on **Take notes for me** in Meet |
| `oauth_not_connected` for host | Host never did Step 1 | Host must `/api/auth/google/start` |
| Wrong account searched | Viewer ≠ host | Host must connect OAuth; check `drive_account` in raw_payload |
| No Pub/Sub events | Subscription expired or not created | `POST /workspace/subscribe` again |
| Workspace Events not firing | User not subscribed | Subscribe each host email |
| `@gmail.com` limited | Consumer Gmail may lack Drive auto-notes | Use extension live capture or manual process |

---

### 4.12 Step 4 checklist

| Step | Action |
|------|--------|
| 1 | Host connected OAuth with `drive.readonly` (Steps 1–2) |
| 2 | `POST /api/meetings/workspace/subscribe` for host email |
| 3 | Backend running with `WORKSPACE_EVENTS_PUBSUB_SUBSCRIPTION` set |
| 4 | Pub/Sub topic + IAM for `meet-api-event-push@system.gserviceaccount.com` |
| 5 | Run Meet with **Take notes for me** enabled |
| 6 | End meeting — watch backend logs: `[workspaceEvents]` |
| 7 | After 3–10 min — check BigQuery `meeting_ingest_events` for new row |
| 8 | Or probe: `gemini-probe` API → `gemini_notes_in_drive: true` |
| 9 | Confirm `raw_payload.drive_link` points to host’s Google Doc |

---

### 4.13 Summary

| Question | Answer |
|----------|--------|
| Where does Gemini store notes? | **Host’s Google Drive** (Google Doc) |
| How do we know it’s saved? | Workspace Events `transcript.fileGenerated` or poll Drive after `conference.ended` |
| What triggers fetch? | Pub/Sub → `handleConferenceEnded` / `handleTranscriptFileGenerated` |
| Main fetch API? | **Drive API** search + export; Meet API v2 as backup |
| Whose token? | **Host OAuth** first, then other connected accounts |
| Where does text go? | `meeting_ingest_events.transcript` in BigQuery |

**One-line summary:** Meet ends → Workspace Events → Pub/Sub triggers backend → wait → search host Drive for Gemini doc → export as text → store in BigQuery.

---

## Step 5 — Store Transcript in BigQuery (Fetch → Validate → Insert)

Step 4 fetched plain-text transcript from Drive / Meet API. Step 5 covers **how that text is written to BigQuery**: authentication, validation, row shape, insert method, and how to verify in GCP Console.

---

### 5.1 Big picture (after transcript text exists in memory)

```
Transcript string (from Step 4 fetch)
        │
        ▼
validateMeetingIngestPayload()     ← min 50 chars, 10 words, meeting_id required
        │
        ▼
resolveMeetingRoster()             ← host + participants from Calendar (Step 3)
        │
        ▼
Build row object for meeting_ingest_events
        │
        ▼
insertRows('meeting_ingest_events', [row])   ← service account → BigQuery load job
        │
        ▼
processIngestIntelligence()      ← Step 6: Gemini → meeting_intelligence table
        │
        ▼
notifyHostAfterIntelligence()      ← Step 7: seller_notifications + Gmail
```

**Rule:** Transcript is stored in BigQuery **before** Gemini runs. If validation fails, nothing is written.

---

### 5.2 Who authenticates to BigQuery (not user OAuth)

| Auth type | Used for | Config |
|-----------|----------|--------|
| **Service account** | BigQuery read/write | `GOOGLE_APPLICATION_CREDENTIALS=./service-account-key.json` |
| User OAuth | Drive fetch only (Step 4) | `.oauth-tokens.json` |

**Service account email:** `gtm-backend@transporthub-e8f99.iam.gserviceaccount.com`

**Code:** `backend/src/services/bigquery.js`

```javascript
const bigquery = new BigQuery({
  projectId: process.env.GCP_PROJECT_ID,           // transporthub-e8f99
  location: process.env.BIGQUERY_LOCATION || 'US',
  keyFilename: process.env.GOOGLE_APPLICATION_CREDENTIALS,
});
const DATASET = process.env.BIGQUERY_DATASET || 'gtm_intelligence';
```

**Required IAM roles on service account:**

- `roles/bigquery.dataEditor` (or `bigquery.admin`)
- `roles/bigquery.jobUser`

**Env vars:**

```env
GCP_PROJECT_ID=transporthub-e8f99
GOOGLE_APPLICATION_CREDENTIALS=./service-account-key.json
BIGQUERY_DATASET=gtm_intelligence
BIGQUERY_LOCATION=US
```

---

### 5.3 Which code paths store the transcript

All paths end at `insertRows('meeting_ingest_events', [row])`.

| Entry path | Function | Typical `source` value |
|------------|----------|------------------------|
| Workspace Events (auto) | `storeWorkspaceIngest()` in `meetWorkspacePipeline.js` | `workspace-events-google-drive-gemini-notes` |
| Manual Process meeting | `storeIngestFromTranscript()` in `meetings.js` | `google-auto-fetch` |
| Agent / extension finalize | `storeIngestFromTranscript()` | `meet-agent-session` |
| Passive ingest webhook | `POST /api/meetings/passive-ingest` | `passive-agent` |
| GCP pipeline batch | `storeIngest()` in `meetPipelineGcp.js` | varies |

**Automatic path (Step 4 → Step 5):**

```
handleConferenceEnded / handleTranscriptFileGenerated
  → autoFetchWithRetryForMeeting() returns { transcript, source, drive_link, ... }
  → storeWorkspaceIngest({ transcript, meeting_id, ... })
  → insertRows('meeting_ingest_events', [row])
  → runIntelligenceAndNotify()
```

---

### 5.4 Validation before insert (L0 gate)

**File:** `backend/src/middleware/validate.js` → `validateMeetingIngestPayload()`

| Rule | Value |
|------|-------|
| `meeting_id` | Required non-empty string |
| `transcript` min length | **50 characters** |
| `transcript` max length | **50,000 characters** |
| Min words | **10 words** |

If validation fails → `{ ok: false, reason: '...' }` — **no BigQuery write**.

Same rules apply whether transcript came from Drive export or Meet API entries.

---

### 5.5 Row built for `meeting_ingest_events`

**Schema:** `data-pipelines/schema.sql`

| Column | Type | How we set it |
|--------|------|----------------|
| `ingest_id` | STRING | New UUID (`uuidv4()`) — primary key for this ingest |
| `meeting_id` | STRING | Calendar `event_id` OR meet code (`abc-defg-hij`) |
| `platform` | STRING | `"google_meet"` |
| `opportunity_id` | STRING | CRM link if provided, else `null` |
| `transcript` | STRING | **Full plain text** from Drive export / Meet API |
| `title` | STRING | Calendar event summary |
| `organizer_email` | STRING | Host from Calendar roster |
| `meeting_start_at` | TIMESTAMP | Optional (often null on auto path) |
| `meeting_end_at` | TIMESTAMP | Conference end time or now |
| `participants` | ARRAY&lt;STRING&gt; | All attendee emails from roster |
| `source` | STRING | Where transcript came from (audit trail) |
| `raw_payload` | STRING | JSON string: drive_link, host_email, steps_tried, roster |
| `received_at` | TIMESTAMP | Insert time (ISO) |
| `trace_id` | STRING | Correlation ID for logs |

**Example row (conceptual):**

```json
{
  "ingest_id": "a1b2c3d4-....",
  "meeting_id": "calendar_event_id_xyz",
  "platform": "google_meet",
  "opportunity_id": null,
  "transcript": "Host: Welcome everyone...\nGuest: Thanks for joining...",
  "title": "Project discussion",
  "organizer_email": "host@gmail.com",
  "meeting_end_at": "2026-05-27T11:00:00.000Z",
  "participants": ["host@gmail.com", "guest@gmail.com"],
  "source": "workspace-events-google-drive-gemini-notes",
  "raw_payload": "{\"drive_link\":\"https://docs.google.com/...\",\"host_email\":\"host@gmail.com\",\"workspace_event\":true}",
  "received_at": "2026-05-27T11:05:00.000Z",
  "trace_id": "WS-PULL-12345"
}
```

**Dedupe:** `storeWorkspaceIngest()` skips if same `meeting_id` was ingested from a workspace source within the **last 1 hour**.

---

### 5.6 How `insertRows()` writes to BigQuery (technical)

**File:** `backend/src/services/bigquery.js`

```
1. Build JavaScript object (row)
2. JSON.stringify(row) → NDJSON line
3. Write temp file: /tmp/bq_insert_meeting_ingest_events_{timestamp}.ndjson
4. BigQuery Load Job:
     dataset: gtm_intelligence
     table:   meeting_ingest_events
     format:  NEWLINE_DELIMITED_JSON
     mode:    WRITE_APPEND
5. Delete temp file
```

Uses **load job** (not streaming insert) — works on free tier / lower cost pattern.

**Full table path:**

```
transporthub-e8f99.gtm_intelligence.meeting_ingest_events
```

---

### 5.7 Write order across all BigQuery tables

| Order | Table | When | Contains |
|-------|-------|------|----------|
| **1** | `meeting_ingest_events` | Immediately after transcript fetch | **Full transcript** + metadata |
| **2** | `meeting_intelligence` | After Gemini (`processIngestIntelligence`) | Summary, sentiment, alerts_json |
| **3** | `seller_notifications` | After email sent | Per-recipient delivery audit |
| 4 | `signals` | If `opportunity_id` linked | Individual risk signals |
| 4 | `transcripts` | If `opportunity_id` linked | CRM transcript copy |

**Step 5 = row 1 only.** Gemini and emails happen after ingest is safely stored.

---

### 5.8 How to read transcript data back

#### GCP Console

1. Open: https://console.cloud.google.com/bigquery?project=transporthub-e8f99  
2. Expand `transporthub-e8f99` → `gtm_intelligence` → `meeting_ingest_events`  
3. **Preview** tab or run query:

```sql
SELECT
  ingest_id,
  meeting_id,
  title,
  organizer_email,
  participants,
  source,
  received_at,
  LEFT(transcript, 200) AS transcript_preview,
  LENGTH(transcript) AS transcript_chars
FROM `transporthub-e8f99.gtm_intelligence.meeting_ingest_events`
ORDER BY received_at DESC
LIMIT 10;
```

**Full transcript:**

```sql
SELECT transcript
FROM `transporthub-e8f99.gtm_intelligence.meeting_ingest_events`
WHERE ingest_id = 'YOUR_INGEST_ID';
```

#### Backend API (Meetings UI)

| Endpoint | Purpose |
|----------|---------|
| `GET /api/meetings` | List recent ingests |
| `GET /api/meetings/ingest/:ingest_id` | Single ingest with full transcript |

Frontend `Meetings.tsx` calls these to show transcript preview in the dashboard.

---

### 5.9 End-to-end flow diagram (Step 4 + Step 5)

```
┌─────────────────── STEP 4 ───────────────────┐
│ Host Drive / Meet API                        │
│ OAuth token → export plain text              │
│ result.transcript = "Host: Hello..."         │
└───────────────────┬──────────────────────────┘
                    │
                    ▼
┌─────────────────── STEP 5 ───────────────────┐
│ validateMeetingIngestPayload()               │
│ resolveMeetingRoster() → participants        │
│ build row { ingest_id, transcript, ... }     │
│ insertRows() via SERVICE ACCOUNT             │
└───────────────────┬──────────────────────────┘
                    │
                    ▼
         BigQuery: meeting_ingest_events
         transporthub-e8f99.gtm_intelligence
                    │
                    ▼
              (Step 6+) Gemini + email
```

---

### 5.10 Common issues

| Symptom | Cause | Fix |
|---------|-------|-----|
| `Transcript is too short` | Drive doc empty or partial | Wait longer; re-run fetch |
| BigQuery insert error | Service account missing roles | Grant `bigquery.dataEditor` + `jobUser` |
| `NOT_FOUND: Dataset` | Schema not created | Run `data-pipelines/schema.sql` |
| Row missing in Console | Wrong GCP project selected | Select `transporthub-e8f99` |
| Duplicate skipped | Same meeting within 1 hour | Expected — check existing `ingest_id` |
| Transcript in logs but not BQ | Validation failed | Check backend error / `reason` in response |
| `GOOGLE_APPLICATION_CREDENTIALS` missing | No service account key | Add `backend/service-account-key.json` |

---

### 5.11 Step 5 checklist

| Step | Action |
|------|--------|
| 1 | `service-account-key.json` exists and `.env` has `GCP_PROJECT_ID`, `BIGQUERY_DATASET` |
| 2 | Dataset `gtm_intelligence` + table `meeting_ingest_events` created (`schema.sql`) |
| 3 | Service account has BigQuery Data Editor + Job User |
| 4 | Complete Step 4 — transcript fetched successfully |
| 5 | Backend logs show ingest stored (no validation error) |
| 6 | Query BigQuery — new row with `transcript`, `source`, `organizer_email` |
| 7 | `GET /api/meetings` returns the same ingest in UI |
| 8 | Confirm `raw_payload` contains `drive_link` / `host_email` for audit |

---

### 5.12 Summary

| Question | Answer |
|----------|--------|
| How is transcript fetched? | Step 4 — Drive export / Meet API (user OAuth) |
| How is it stored? | `insertRows('meeting_ingest_events')` via **service account** |
| Which table? | `transporthub-e8f99.gtm_intelligence.meeting_ingest_events` |
| What column holds text? | `transcript` (full string) |
| Validated first? | Yes — min 50 chars, 10 words, `meeting_id` required |
| Before or after Gemini? | **Before** — ingest always first |
| Where to view? | BigQuery Console or `GET /api/meetings` |

**One-line summary:** Fetched transcript text → validate → build row with roster metadata → service account load job → append to `meeting_ingest_events` in BigQuery.

---

## Step 6 — How Metadata Maps to Transcript (+ Gemini Intelligence)

### Your doubt answered first

> *“We are storing all metadata — then how are we mapping it to the transcript?”*

**We do not store metadata and transcript in separate places and join them later in BigQuery.**

At ingest time we **merge them into one row** in `meeting_ingest_events`:

| Same row contains | Examples |
|-------------------|----------|
| **Transcript** | `transcript` column — full text from Drive / Meet API |
| **Metadata** | `title`, `organizer_email`, `participants`, `meeting_end_at` |
| **Linking keys** | `meeting_id`, `ingest_id` |
| **Audit JSON** | `raw_payload` — drive_link, host_email, calendar_roster, steps_tried |

So mapping is achieved **at write time**, not by a SQL JOIN after the fact.

---

### 6.1 Where data lives before BigQuery (three Google sources)

```
┌─────────────────────┐   ┌─────────────────────┐   ┌─────────────────────┐
│  Google Calendar    │   │  Google Drive       │   │  Workspace Event    │
│  (Step 3)           │   │  (Step 4)           │   │  (Step 4 trigger)   │
│  • event_id         │   │  • Gemini Google Doc│   │  • conferenceRecord │
│  • title            │   │  • plain text body  │   │  • meet code        │
│  • host             │   │                     │   │  • end time         │
│  • participants     │   │                     │   │                     │
│  • meet_link        │   │                     │   │                     │
└──────────┬──────────┘   └──────────┬──────────┘   └──────────┬──────────┘
           │                         │                          │
           └─────────────────────────┼──────────────────────────┘
                                     │
                          MERGE at ingest (Step 5)
                                     │
                                     ▼
                    ONE BigQuery row: meeting_ingest_events
                    transcript + metadata + keys together
```

Calendar gives **who / when / title**.  
Drive gives **what was said** (transcript text).  
Workspace event gives **when to fetch** and **meet code**.

The backend **matches** them using shared keys (below), then writes **one combined record**.

---

### 6.2 Mapping keys — how we know “this transcript = this meeting”

| Key | What it is | Used to |
|-----|------------|---------|
| **`meeting_id`** | Usually Calendar `event_id` OR meet code `abc-defg-hij` | Primary ID in BigQuery; links UI calendar row ↔ ingest |
| **`meet_link`** | `https://meet.google.com/abc-defg-hij` | Drive search (`fullText contains meet code`); Calendar lookup |
| **Meet code** | `abc-defg-hij` parsed from link | Drive search + find calendar event after Meet ends |
| **`title`** | Calendar event summary | Drive search (`name contains title`) |
| **`ingest_id`** | New UUID per ingest | Links ingest → intelligence → notifications |
| **`organizer_email`** | Calendar host | Drive fetch account + email recipients |

**Matching flow after Meet ends:**

```
1. Workspace event → conferenceRecord → meet code "abc-defg-hij"
2. findCalendarEventAcrossAccounts(meet code)
     → Calendar event: event_id, title, host, participants, meet_link
3. Drive search using meet code + title + meeting_end_at
     → Gemini doc → export text
4. storeWorkspaceIngest({
     meeting_id: calEvent.event_id OR meet code,
     transcript: exported text,
     title, organizer_email, participants from roster,
     raw_payload: { drive_link, host_email, calendar_roster }
   })
```

**Code:** `meetWorkspacePipeline.js` → `resolveFetchContext()`, `storeWorkspaceIngest()`  
**Roster:** `calendarRoster.js` → `resolveMeetingRoster()`, `lookupCalendarRoster()`

---

### 6.3 How merge happens in code (line by line)

When `storeWorkspaceIngest()` or `storeIngestFromTranscript()` runs:

```
Step 1 — Transcript already fetched (Step 4)
         transcript = "Host: Welcome...\nGuest: ..."

Step 2 — resolveMeetingRoster({
           calendarEmail, eventId: meeting_id, meetLink, organizerEmail
         })
         → Looks up Calendar by event_id / meet code / title
         → Returns host, participants, title, meet_link

Step 3 — Build ONE row:
         {
           ingest_id:     uuid(),                    ← unique ingest key
           meeting_id:    event_id or meet code,     ← calendar ↔ ingest key
           transcript:    <full text>,              ← from Drive
           title:         roster.title,              ← from Calendar
           organizer_email: roster.host.email,       ← from Calendar
           participants:  roster.participant_emails, ← from Calendar
           raw_payload:   JSON.stringify({
                            drive_link,
                            host_email,
                            calendar_roster: roster,  ← full roster copy in JSON
                            steps_tried
                          })
         }

Step 4 — insertRows('meeting_ingest_events', [row])
```

**Important:** `raw_payload.calendar_roster` is a **snapshot** of Calendar metadata at ingest time — even if Calendar changes later, the ingest row keeps the mapping frozen.

---

### 6.4 Example: one merged row

| Column | Value | Source |
|--------|-------|--------|
| `ingest_id` | `f47ac10b-58cc-...` | Generated |
| `meeting_id` | `k8j3mn2p4q` | Calendar `event_id` |
| `transcript` | `"Sarah: Budget review...\nTom: Q3 delay..."` | Drive export |
| `title` | `"Escalation on Project delay"` | Calendar `summary` |
| `organizer_email` | `host@gmail.com` | Calendar `organizer` |
| `participants` | `["host@gmail.com","guest@gmail.com"]` | Calendar `attendees` |
| `source` | `workspace-events-google-drive-gemini-notes` | Fetch path |
| `raw_payload` | `{"drive_link":"https://docs.google.com/...","host_email":"host@gmail.com","calendar_roster":{...}}` | Audit |

Query proof — transcript and metadata together:

```sql
SELECT
  ingest_id,
  meeting_id,
  title,
  organizer_email,
  participants,
  LEFT(transcript, 100) AS transcript_start,
  JSON_VALUE(raw_payload, '$.drive_link') AS drive_link
FROM `transporthub-e8f99.gtm_intelligence.meeting_ingest_events`
WHERE meeting_id = 'YOUR_EVENT_ID'
ORDER BY received_at DESC
LIMIT 1;
```

No JOIN needed — **everything is already in one row**.

---

### 6.5 Linking across tables (after ingest)

Later pipeline steps add **related** rows linked by keys:

```
meeting_ingest_events
  ingest_id  ──────────────┬──────────────────────────┐
  meeting_id               │                          │
                           ▼                          ▼
              meeting_intelligence          seller_notifications
              (ingest_id FK)                (ingest_id FK)
              Gemini summary                email audit per recipient
```

| Link | From → To |
|------|-----------|
| `ingest_id` | Ingest → intelligence, notifications (exact 1 ingest → 1 intelligence row) |
| `meeting_id` | Same calendar meeting across multiple ingests (re-process) |
| `opportunity_id` | Optional CRM link → `signals`, `transcripts` tables |

**Gemini always receives the full ingest object:**

```javascript
processIngestIntelligence(ingest, traceId)
// ingest.transcript + ingest.title + ingest.organizer_email + roster from Calendar
```

Gemini gets transcript **and** meeting context (title, host, participants) in one call — see `intelligencePipeline.js` → `meetingContext` passed to `extractSignals()`.

---

### 6.6 How the UI maps Calendar event ↔ ingest ↔ transcript

**Frontend:** `Meetings.tsx` → `ingestByMeeting(meetingId)`

```
1. Find ingest where ingest.meeting_id === calendar event_id
2. If not found, extract meet code from event.meet_link
   → find ingest where ingest.meeting_id === meet code
3. Show status: calendar event + linked ingest + transcript preview
```

This handles both storage patterns:

- `meeting_id` = Calendar `event_id` (preferred)
- `meeting_id` = meet code only (fallback when Calendar event not found)

---

### 6.7 Gemini intelligence (what happens after mapping)

Once the **merged ingest row** exists:

```
processIngestIntelligence(ingest)
        │
        ├─ Read ingest.transcript from BigQuery (or in-memory row)
        ├─ resolveRosterForIngest(ingest) — refresh/enrich from Calendar if needed
        ├─ extractSignals(transcript, meetingContext) — Gemini API
        ├─ buildAlertsFromSignals() — summary, sentiment, risks
        │
        ▼
INSERT meeting_intelligence
  ingest_id  = ingest.ingest_id     ← links back to transcript row
  meeting_id = ingest.meeting_id
  summary, sentiment_score, alerts_json (includes roster snapshot)
        │
        ▼
notifyHostAfterIntelligence() → emails host + participants
INSERT seller_notifications (ingest_id linked)
```

**API:** Gemini via `GEMINI_API_KEY` — not service account.  
**Max transcript to Gemini:** 12,000 chars (`GEMINI_EXTRACT_MAX_CHARS`).

---

### 6.8 Two ways metadata can attach to transcript

| Mode | When | How mapping works |
|------|------|-------------------|
| **Automatic (Workspace Events)** | Meet ends | meet code from event → Calendar lookup → Drive search → one merged row |
| **Manual (Process meeting)** | User clicks in UI | UI sends `meeting_id`, `meet_link`, `title` → same roster + fetch → one merged row |

Both use the same `storeIngestFromTranscript()` / `storeWorkspaceIngest()` merge logic.

---

### 6.9 What if Calendar and Drive don’t match?

| Situation | Behavior |
|-----------|----------|
| Drive doc found, Calendar not found | `meeting_id` = meet code; `organizer_email` from OAuth account; participants may be empty |
| Calendar found, Drive not ready | No ingest yet — retry until doc appears |
| Wrong host Drive searched | `resolveHostDriveFetchPlan()` tries host OAuth first |
| Participant list incomplete | `mergeParticipantsFromIngest()` merges Calendar + ingest arrays at email time |

Always check `raw_payload` in BigQuery to see exactly what was mapped.

---

### 6.10 Step 6 checklist

| Step | Verify |
|------|--------|
| 1 | One ingest row has both `transcript` AND `organizer_email` / `participants` |
| 2 | `meeting_id` matches Calendar `event_id` or meet code |
| 3 | `raw_payload` contains `drive_link` and `calendar_roster` |
| 4 | `meeting_intelligence.ingest_id` matches `meeting_ingest_events.ingest_id` |
| 5 | UI shows calendar event as “Ingested” via `ingestByMeeting()` |
| 6 | Gemini summary in `meeting_intelligence.summary` for same `ingest_id` |

---

### 6.11 Summary

| Question | Answer |
|----------|--------|
| Are metadata and transcript stored separately? | **No** — same row in `meeting_ingest_events` |
| How are they matched? | **meet code / event_id / title** during fetch, then merged at insert |
| What links ingest to Gemini output? | **`ingest_id`** |
| What links calendar UI to ingest? | **`meeting_id`** (= event_id or meet code) |
| Where is full roster snapshot? | `raw_payload.calendar_roster` JSON |
| Does Gemini see both? | Yes — `ingest.transcript` + roster context in one call |

**One-line summary:** Calendar metadata and Drive transcript are matched by meet code / event ID / title at ingest time, then written as **one BigQuery row**; `ingest_id` links that row to Gemini intelligence and email notifications.

---

## Step 7 — Gemini Extraction (Transcript → Intelligence)

After Step 5 stores the transcript in `meeting_ingest_events`, **Gemini AI** reads that text and extracts summary, sentiment, risks, and action items. Results are saved to `meeting_intelligence` and drive email alerts (Step 8).

---

### 7.1 What Gemini does (vs what it does not do)

| Gemini **does** | Gemini **does not** |
|-----------------|---------------------|
| Read transcript text from ingest row | Fetch transcript from Drive |
| Extract sentiment, summary, risks, intent | Send emails (Step 8) |
| Use Calendar roster names in prompt | Write to BigQuery directly (pipeline does) |
| Return structured JSON signals | Use service account (uses API key) |

**Auth:** `GEMINI_API_KEY` in `backend/.env` — separate from OAuth and service account.

---

### 7.2 End-to-end flow

```
meeting_ingest_events row exists (Step 5)
        │
        ▼
processIngestIntelligence(ingest, traceId)     ← intelligencePipeline.js
        │
        ├─ Skip if already processed (idempotent)
        ├─ resolveRosterForIngest(ingest)        ← host + participants for prompt
        ├─ extractSignals(transcript, context)   ← gemini.js → Gemini API
        ├─ getPreviousSentiment()                ← compare vs last call
        ├─ detectActivityGap()                   ← if opportunity_id linked to CRM
        ├─ buildAlertsFromSignals()              ← email-ready alert objects
        │
        ▼
INSERT meeting_intelligence (BigQuery)
        │
        ▼
Return { signals, alerts } → notifyHostAfterIntelligence() (Step 8)
```

**Triggered automatically after:**

- Workspace Events pipeline (`runIntelligenceAndNotify` in `meetWorkspacePipeline.js`)
- Manual **Process meeting** (`runPostFinalizeIntelligence` in `meetings.js`)
- Extension finalize / backfill scripts

---

### 7.3 Configuration (`.env`)

```env
GEMINI_API_KEY=your-key-from-aistudio.google.com
GEMINI_MODEL=gemini-2.5-pro
GEMINI_EXTRACT_MODEL=gemini-2.5-flash,gemini-2.5-pro,gemini-2.5-flash-lite
GEMINI_EXTRACT_MAX_CHARS=12000
GEMINI_MIN_INTERVAL_MS=2000
GEMINI_EXTRACT_FALLBACK=false
```

| Variable | Purpose |
|----------|---------|
| `GEMINI_API_KEY` | Required — Google AI Studio API key |
| `GEMINI_EXTRACT_MODEL` | Models tried in order for extraction (flash first = faster/cheaper) |
| `GEMINI_EXTRACT_MAX_CHARS` | Max transcript chars sent to model (default 8000 in code, 12000 in `.env.example`) |
| `GEMINI_MIN_INTERVAL_MS` | Minimum gap between extract API calls (rate protection) |
| `GEMINI_EXTRACT_FALLBACK` | If `true`, use rule-based extract when Gemini fails |

**Check config:** `GET http://localhost:5000/health` → `gemini` + `circuit_breaker` status.

---

### 7.4 What goes into the Gemini prompt

**Function:** `extractSignals(transcriptText, meetingContext)` in `gemini.js`

**Step 1 — Truncate transcript**

```javascript
truncateTranscript(text)  // keeps LAST N chars if over limit
```

Long meetings: only the **most recent** portion is sent (up to `GEMINI_EXTRACT_MAX_CHARS`).

**Step 2 — Add Calendar roster context**

From Step 6 mapping — real names for attribution:

```
Known meeting roster (from Google Calendar):
Host: Sarah (host@gmail.com)
Participants: Tom (tom@corp.com), ...
```

**Step 3 — Send prompt asking for JSON**

Gemini must return JSON with:

| Field | Type | Meaning |
|-------|------|---------|
| `sentiment` | positive / negative / neutral | Overall call tone |
| `sentiment_score` | -1 to 1 | Numeric sentiment |
| `risk_flags` | string[] | e.g. "Budget constraints mentioned" |
| `intent` | buy / delay / cancel / evaluate / unknown | Deal direction |
| `action_items` | string[] | Follow-ups |
| `urgency` | high / medium / low | How fast to act |
| `summary` | string | Call summary paragraph |
| `speaker_analysis` | array | Per-person summary + sentiment |
| `host_name`, `active_participants` | strings | Named attribution |

**API call:** `@google/genai` → `ai.models.generateContent()` with JSON mode.

---

### 7.5 Reliability: queue, throttle, retry, circuit breaker

| Mechanism | Purpose |
|-----------|---------|
| **Extract queue** | One Gemini extract at a time (`enqueueExtract`) |
| **Throttle** | Min interval between calls (`GEMINI_MIN_INTERVAL_MS`) |
| **Model fallback** | Tries flash → pro → flash-lite if one fails |
| **Retry** | Rate limit (429) and unavailable (503) with backoff |
| **Circuit breaker** | After 5 failures, fail fast for 60s — protects quota |

**Code:** `gemini.js`, `circuitBreaker.js`

If Gemini fails and `GEMINI_EXTRACT_FALLBACK=true`:

→ `extractSignalsLocally()` — keyword rules (`localSignalExtract.js`)  
→ `extraction_source: 'rules_fallback'` in results

---

### 7.6 From Gemini JSON → alerts → BigQuery

**`buildAlertsFromSignals()`** in `intelligencePipeline.js` converts signals into alert objects:

| Alert category | When created |
|----------------|--------------|
| `meeting_summary` | **Always** — main email body |
| `sentiment` | `sentiment_score < -0.3` |
| `sentiment_drop` | Dropped ≥ 0.25 vs previous call |
| `urgency` | `urgency === 'high'` |
| `intent` | delay or cancel |
| `risk` | Each item in `risk_flags` |
| `activity_gap` | CRM last activity > 14 days before call |
| `crm_link` | Signals but no `opportunity_id` |

**Stored in `meeting_intelligence`:**

| Column | Content |
|--------|---------|
| `intelligence_id` | New UUID |
| `ingest_id` | **Links to transcript row** |
| `meeting_id` | Same as ingest |
| `seller_email` | Host email |
| `sentiment`, `sentiment_score`, `sentiment_delta` | From Gemini + history |
| `urgency`, `intent` | From Gemini |
| `summary` | Gemini summary text |
| `risk_flags` | Array from Gemini |
| `gap_days` | CRM activity gap if any |
| `alerts_json` | Full alerts + speaker_analysis + roster JSON |
| `processed_at`, `trace_id` | Audit |

**Optional CRM tables** (if `opportunity_id` set on ingest):

- `signals` — one row per risk flag  
- `transcripts` — copy of transcript with sentiment

---

### 7.7 Idempotency (won’t run twice on same ingest)

`processIngestIntelligence()` skips if:

- `raw_payload.intelligence_processed === true`, OR  
- Row already exists in `meeting_intelligence` for this `ingest_id`

Force re-run: pass `{ force: true }` or use backfill API:

```
POST /api/meetings/intelligence/backfill
{ "limit": 10, "force": true }
```

---

### 7.8 How transcript maps to Gemini input

Gemini never queries BigQuery itself. The pipeline passes the **in-memory ingest object**:

```javascript
const signals = await extractSignals(ingest.transcript, meetingContext);
//                    ↑ from Step 5          ↑ from Step 6 roster
```

| Input | Source |
|-------|--------|
| `ingest.transcript` | `meeting_ingest_events.transcript` column |
| `meetingContext.title` | `ingest.title` |
| `meetingContext.host` | Calendar roster via `resolveRosterForIngest(ingest)` |
| `meetingContext.participants` | Calendar + ingest.participants |

Same `ingest_id` links input transcript row → output intelligence row.

---

### 7.9 API endpoints (Gemini-related)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/health` | Gemini config + circuit breaker status |
| GET | `/api/meetings/ingest/:id/intelligence` | Read stored intelligence for an ingest |
| POST | `/api/meetings/intelligence/backfill` | Re-run Gemini on recent ingests |
| POST | `/api/signals/extract` | Manual extract on raw transcript (testing) |

**Automatic:** No separate “call Gemini” button required — runs after successful ingest in pipeline.

---

### 7.10 Verify Gemini extraction worked

**BigQuery:**

```sql
SELECT
  i.ingest_id,
  i.title,
  i.source AS ingest_source,
  intel.summary,
  intel.sentiment,
  intel.sentiment_score,
  intel.urgency,
  intel.intent,
  intel.processed_at
FROM `transporthub-e8f99.gtm_intelligence.meeting_ingest_events` i
JOIN `transporthub-e8f99.gtm_intelligence.meeting_intelligence` intel
  ON i.ingest_id = intel.ingest_id
ORDER BY intel.processed_at DESC
LIMIT 10;
```

**Backend logs:**

```
Gemini extractSignals OK in 2340ms (8420 chars, roster=true)
```

**UI:** Meetings page → select ingested meeting → intelligence panel shows summary/sentiment.

**If fallback used:** summary starts with `[Rule-based]` or `extraction_source: rules_fallback` in alerts_json.

---

### 7.11 Common issues

| Symptom | Cause | Fix |
|---------|-------|-----|
| `GEMINI_API_KEY not configured` | Missing key in `.env` | Add key from [Google AI Studio](https://aistudio.google.com/app/apikey) |
| `skipped: already_processed` | Idempotent skip | Use `force: true` to re-run |
| `CircuitBreaker OPEN` | Too many API failures | Wait 60s; check quota/billing |
| `429` / rate limit | Too many calls | Increase `GEMINI_MIN_INTERVAL_MS`; wait |
| Summary only covers end of call | Transcript truncated | Expected — last 12k chars sent |
| `[Rule-based]` summary | Gemini failed, fallback on | Fix API key/quota; set `GEMINI_EXTRACT_FALLBACK=false` to see errors |
| No intelligence row | Ingest validation failed earlier | Fix Step 5 first |

---

### 7.12 Step 7 checklist

| Step | Action |
|------|--------|
| 1 | `GEMINI_API_KEY` set in `backend/.env` |
| 2 | Ingest row exists in `meeting_ingest_events` with transcript ≥ 50 chars |
| 3 | Pipeline runs `processIngestIntelligence()` (auto or Process meeting) |
| 4 | Row appears in `meeting_intelligence` with same `ingest_id` |
| 5 | `summary`, `sentiment_score`, `alerts_json` populated |
| 6 | Backend log shows `Gemini extractSignals OK` |
| 7 | UI or SQL join shows transcript ↔ intelligence linked |

---

### 7.13 Summary

| Question | Answer |
|----------|--------|
| What API? | **Google Gemini** via `@google/genai` + `GEMINI_API_KEY` |
| Input? | `ingest.transcript` + Calendar roster context |
| Output table? | `meeting_intelligence` linked by `ingest_id` |
| Max transcript size? | 12,000 chars (configurable) — uses **last** portion if longer |
| What is extracted? | Summary, sentiment, risks, intent, urgency, action items, speaker analysis |
| When does it run? | Automatically after BigQuery ingest (Step 5) |
| Fallback? | Rule-based local extract if Gemini unavailable |

**One-line summary:** Ingest row transcript + roster → Gemini JSON extract → alerts built → stored in `meeting_intelligence` by `ingest_id` → triggers email (Step 8).

---

## Step 8 — Gmail Notifications (Intelligence → Inbox)

After Step 7 (Gemini extraction), the backend emails the **host and all calendar participants** a formatted HTML intelligence summary using the **Gmail API** and user OAuth. Every send is audited in BigQuery `seller_notifications`.

---

### 8.1 What triggers the email

Emails run **automatically** at the end of the pipeline — no separate cron job.

```
processIngestIntelligence()  (Step 7)
        │
        ▼
notifyHostAfterIntelligence({ ingest, intel, send: true })
        │
        ▼
createAndDeliverSellerNotifications()
        │
        ├─ For each recipient email
        ├─ Render HTML + plain text template
        ├─ sendViaGmail() → Gmail API
        └─ persistNotification() → BigQuery seller_notifications
```

**Called from:**

| Trigger | File |
|---------|------|
| Workspace Events auto pipeline | `meetWorkspacePipeline.js` → `runIntelligenceAndNotify()` |
| Process meeting (UI) | `meetings.js` → `runPostFinalizeIntelligence()` |
| Re-send missing emails | `POST /api/meetings/ingest/:ingest_id/notify` |

**Skipped when:**

- Gemini skipped (`intel.skipped`)
- No alerts built (`no_alerts`)
- All recipients already delivered for this `ingest_id` (`already_notified`)

---

### 8.2 Auth — Gmail uses OAuth, not service account

| Auth | Used for |
|------|----------|
| **User OAuth** (`gmail.send` scope) | **Sending email** via Gmail API |
| Service account | BigQuery audit rows only |
| Gemini API key | Step 7 — not involved in send |

**Sender account:** `resolveGmailSender()` picks first connected OAuth user with `gmail.send`:

1. Host email  
2. Recipients  
3. `DEFAULT_CALENDAR_EMAIL`  
4. `SELLER_NOTIFY_EMAIL`  
5. Any other connected account with send scope  

Email appears **From** that Gmail address (e.g. `muttikavi@gmail.com`).

**Required scope** (granted at Step 1):

```
https://www.googleapis.com/auth/gmail.send
```

Re-connect if missing: `http://localhost:5000/api/auth/google/start?force_consent=1`

---

### 8.3 Who receives the email

**Function:** `resolveNotificationRecipientsAsync()` in `intelligencePipeline.js`

| Recipient | Included? |
|-----------|-----------|
| Calendar **host** (organizer) | Yes |
| All **participant emails** from Calendar + `ingest.participants` | Yes — each gets own email |
| OAuth login account only | No — unless they are host/participant |

**Dedupe:**

- Per `ingest_id` + `recipient_email` — won’t send twice to same person for same ingest
- Per recipient + alert category — 24h window for non-summary alerts

---

### 8.4 Email template

**File:** `backend/src/templates/meetIntelligenceEmail.js`

| Function | Output |
|----------|--------|
| `buildEmailSubject()` | `[Meet Intelligence] {title} - {sentiment}` |
| `renderMeetIntelligenceEmailHtml()` | Styled HTML email |
| `renderMeetIntelligenceEmailText()` | Plain-text fallback |

**Email includes:**

- Greeting with recipient email
- Sentiment badge (positive / neutral / negative + score)
- Meeting title, meet code, capture time
- Gemini **summary** paragraph
- Customer intent, urgency (if detected)
- **Action items** list
- **Risk flags** / additional alerts (sentiment drop, activity gap, etc.)
- Link to Meetings dashboard (`FRONTEND_URL`)

Template data comes from Step 7:

```javascript
templateContext: {
  hostEmail,
  meetingId: ingest.meeting_id,
  receivedAt: ingest.received_at,
  signals: intel.signals,      // Gemini output
  alerts: intel.alerts,        // built alert objects
  appUrl: FRONTEND_URL,
  traceId,
}
```

---

### 8.5 How Gmail API send works

**Function:** `sendViaGmail()` in `sellerNotifications.js`

```
1. getValidAccessToken(fromEmail)     ← Step 2 OAuth token
2. Build MIME message:
     To: recipient@gmail.com
     From: sender@gmail.com
     Subject: [Meet Intelligence] ...
     multipart/alternative: text/plain + text/html
3. Base64url-encode as raw message
4. POST https://gmail.googleapis.com/gmail/v1/users/me/messages/send
     Authorization: Bearer {access_token}
     Body: { "raw": "..." }
5. Gmail delivers to recipient inbox
```

**Not SMTP** — direct Gmail REST API as the authenticated Google user.

---

### 8.6 Delivery channels (configurable)

**Env:** `SELLER_NOTIFY_VIA=stored,pubsub,gmail` (default)

| Channel | What happens |
|---------|----------------|
| `gmail` | Sends real email via Gmail API |
| `pubsub` | Publishes JSON to topic `seller-notifications` (optional downstream) |
| `stored` | Writes BigQuery audit only (no email) |

Related env:

```env
SELLER_NOTIFY_VIA=stored,pubsub,gmail
SELLER_NOTIFY_EMAIL=muttikavi@gmail.com
DEFAULT_CALENDAR_EMAIL=muttikavi@gmail.com
FRONTEND_URL=http://localhost:3000
PUBSUB_SELLER_TOPIC=seller-notifications
```

**Pub/Sub note:** Publishes notification metadata for other systems — **does not** send the email. Gmail API does.

---

### 8.7 BigQuery audit — `seller_notifications`

Every alert × every recipient → one row (service account write):

| Column | Example |
|--------|---------|
| `notification_id` | UUID |
| `ingest_id` | Links to transcript + intelligence |
| `meeting_id` | Calendar / meet ID |
| `recipient_email` | Who received it |
| `seller_email` | Host email |
| `category` | `meeting_summary`, `sentiment`, `risk`, … |
| `title`, `message` | Alert content |
| `delivery_status` | `delivered` \| `failed` \| `stored` |
| `delivered_at` | Timestamp when Gmail succeeded |
| `trace_id` | Pipeline correlation ID |

**Verify sends:**

```sql
SELECT
  recipient_email,
  category,
  delivery_status,
  delivered_at,
  meeting_id,
  ingest_id
FROM `transporthub-e8f99.gtm_intelligence.seller_notifications`
ORDER BY created_at DESC
LIMIT 20;
```

**Full pipeline join:**

```sql
SELECT
  i.title,
  intel.summary,
  n.recipient_email,
  n.delivery_status,
  n.delivered_at
FROM `transporthub-e8f99.gtm_intelligence.meeting_ingest_events` i
JOIN `transporthub-e8f99.gtm_intelligence.meeting_intelligence` intel
  ON i.ingest_id = intel.ingest_id
JOIN `transporthub-e8f99.gtm_intelligence.seller_notifications` n
  ON i.ingest_id = n.ingest_id
WHERE n.category = 'meeting_summary'
ORDER BY n.created_at DESC
LIMIT 10;
```

---

### 8.8 End-to-end diagram (Steps 1–8)

```
Step 1  OAuth connect (test user + Allow)
Step 2  Tokens stored (.oauth-tokens.json)
Step 3  Calendar API → meeting metadata
Step 4  Workspace Events → Drive fetch transcript
Step 5  BigQuery meeting_ingest_events (transcript + metadata)
Step 6  Same row links transcript ↔ roster (ingest_id)
Step 7  Gemini → meeting_intelligence
Step 8  Gmail API → host + participants inbox
        └─ seller_notifications audit in BigQuery
```

---

### 8.9 Manual re-send

If intelligence exists but email failed or was missed:

```
POST /api/meetings/ingest/{ingest_id}/notify
```

Optional body: `{ "force": true }` to resend even if already delivered.

**UI:** Meetings page may show email status per ingest from `seller_notifications` query.

**Debug scripts:**

```bash
node backend/src/scripts/checkNotifications.js
node backend/src/scripts/debugRecipients.js
```

---

### 8.10 API endpoints (notifications)

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/meetings/ingest/:ingest_id/notify` | Re-send email for an ingest |
| GET | `/api/notifications?seller_email=` | List notification audit rows |
| POST | `/api/notifications/process-seller-alerts` | Batch alert processing |

---

### 8.11 Common issues

| Symptom | Cause | Fix |
|---------|-------|-----|
| No email received | `gmail` not in `SELLER_NOTIFY_VIA` | Set `SELLER_NOTIFY_VIA=...,gmail` |
| `no OAuth account with gmail.send` | Scope missing | Re-OAuth with `force_consent=1` |
| Only host got email, not guest | Guest not on Calendar invite | Check `participants` in ingest row |
| `already_notified` | Dedupe working | Use `force: true` to resend |
| `delivery_status: failed` in BQ | Gmail API error | Check backend log `[sellerNotify] Gmail failed` |
| Email in spam | New OAuth app | Mark not spam; use verified domain in prod |
| Wrong From address | Sender resolution order | Set `DEFAULT_CALENDAR_EMAIL` |

---

### 8.12 Step 8 checklist

| Step | Action |
|------|--------|
| 1 | OAuth connected with `gmail.send` in token scope |
| 2 | `SELLER_NOTIFY_VIA` includes `gmail` |
| 3 | `FRONTEND_URL` set in `.env` |
| 4 | Step 7 complete — `meeting_intelligence` row exists |
| 5 | Pipeline runs `notifyHostAfterIntelligence()` |
| 6 | Check host + participant inboxes |
| 7 | BigQuery `seller_notifications` shows `delivery_status: delivered` |
| 8 | Subject line: `[Meet Intelligence] {meeting title}` |

---

### 8.13 Summary

| Question | Answer |
|----------|--------|
| How is email sent? | **Gmail API** with user OAuth `gmail.send` |
| Who receives? | **Host + all calendar participants** |
| What’s in the email? | Gemini summary, sentiment, risks, action items, dashboard link |
| Template file? | `backend/src/templates/meetIntelligenceEmail.js` |
| Audit table? | `seller_notifications` linked by `ingest_id` |
| Auto or manual? | **Auto** after Gemini; manual via `/ingest/:id/notify` |
| Service account for Gmail? | **No** — OAuth only |

**One-line summary:** Step 7 alerts → HTML template → Gmail API (OAuth) to host + participants → audit in `seller_notifications`.

---

## Complete pipeline summary (Steps 1–8)

| Step | Topic | Key output |
|------|-------|------------|
| 1 | User OAuth registration | Connected Google account |
| 2 | Token storage & refresh | `.oauth-tokens.json` / Firestore |
| 3 | Calendar API | Meeting metadata, host, participants |
| 4 | Drive fetch + Workspace Events | Plain-text transcript |
| 5 | BigQuery ingest | `meeting_ingest_events` |
| 6 | Metadata ↔ transcript mapping | One merged row + `ingest_id` |
| 7 | Gemini extraction | `meeting_intelligence` |
| 8 | Gmail notifications | Inbox + `seller_notifications` |

---

## Step 9 — Gmail API Deep Dive: Which API, How Send Works

Step 8 explained *who* gets email and *when*. Step 9 explains **exactly which Google API sends it**, **how the HTTP request is built**, and **how that differs from Pub/Sub or SMTP**.

---

### 9.1 Which API we use (one answer)

| API | Version | Endpoint | Purpose |
|-----|---------|----------|---------|
| **Gmail API** | v1 | `POST https://gmail.googleapis.com/gmail/v1/users/me/messages/send` | **Send** Meet intelligence email |

We do **not** use:

| Not used | Why |
|----------|-----|
| SMTP (`smtp.gmail.com`) | App uses REST API instead |
| SendGrid / Mailgun | Not in this project |
| Service account | Cannot send as user's Gmail inbox |
| Gmail **push notifications** (watch) | We **send** mail; we don't listen for incoming mail |
| Workspace Events API | Triggers Meet pipeline only — not email delivery |

**Enable in GCP Console:** Gmail API (`gmail.googleapis.com`) on project `transporthub-e8f99`.

---

### 9.2 Auth for Gmail send

```
OAuth 2.0 user token (Step 1 + 2)
  scope: https://www.googleapis.com/auth/gmail.send
  stored: backend/.oauth-tokens.json
  refreshed: getValidAccessToken(fromEmail) before each send
```

**Request header on every Gmail call:**

```
Authorization: Bearer ya29.a0AfB...   ← user access_token
Content-Type: application/json
```

The token belongs to the **sender** Gmail account (`From:` address), not the recipient.

**Code:** `googleOAuth.js` → `getValidAccessToken()`  
**Send:** `sellerNotifications.js` → `sendViaGmail()`

---

### 9.3 Full send flow (notification → inbox)

```
Step A — Pipeline finishes Gemini (Step 7)
         intel.alerts[] ready (includes meeting_summary)

Step B — notifyHostAfterIntelligence({ ingest, intel })
         resolveNotificationRecipientsAsync() → [host, participant1, participant2]

Step C — resolveGmailSender([hostEmail, ...])
         → first OAuth account with gmail.send scope
         → e.g. muttikavi@gmail.com

Step D — For EACH recipient (loop in createAndDeliverSellerNotifications):

         D1. buildEmailSubject(title, signals)
             → "[Meet Intelligence] Project discussion - neutral"

         D2. buildEmailHtml(recipient, alerts, title, templateContext)
             → renderMeetIntelligenceEmailHtml()  (meetIntelligenceEmail.js)

         D3. buildEmailText(...)                  ← plain-text fallback

         D4. sendViaGmail(senderEmail, recipient, subject, html, text)
             → see Section 9.4

         D5. On success: delivery_status = 'delivered'
             persistNotification() → BigQuery seller_notifications

Step E — Recipient sees email in Gmail inbox (or spam folder initially)
```

**File chain:**

```
meetWorkspacePipeline.js / meetings.js
  → sellerNotifications.js → notifyHostAfterIntelligence()
  → createAndDeliverSellerNotifications()
  → deliverNotificationsToRecipient()
  → sendViaGmail()
  → meetIntelligenceEmail.js (template)
```

---

### 9.4 Inside `sendViaGmail()` — line by line

**File:** `backend/src/services/sellerNotifications.js`

#### Step 1 — Get OAuth token

```javascript
const accessToken = await getValidAccessToken(fromEmail);
```

Uses sender's stored token; auto-refreshes if expired (Step 2).

#### Step 2 — Build RFC 2822 MIME message

```
To: guest@gmail.com
From: muttikavi@gmail.com
Subject: [Meet Intelligence] Project discussion - neutral
Content-Type: multipart/alternative; boundary="nw_1716825600000"

--nw_1716825600000
Content-Type: text/plain; charset=utf-8

(plain text version)

--nw_1716825600000
Content-Type: text/html; charset=utf-8

(HTML version from template)

--nw_1716825600000--
```

`multipart/alternative` lets Gmail clients pick HTML or plain text.

#### Step 3 — Base64url encode (Gmail requirement)

```javascript
Buffer.from(raw).toString('base64')
  .replace(/\+/g, '-')
  .replace(/\//g, '_')
  .replace(/=+$/, '');
```

Gmail API expects **URL-safe base64** in the `raw` field — not standard SMTP wire format sent directly.

#### Step 4 — POST to Gmail API

```http
POST https://gmail.googleapis.com/gmail/v1/users/me/messages/send
Authorization: Bearer {user_access_token}
Content-Type: application/json

{
  "raw": "VG8gZ3Vlc3RAZ21haWwuY29t..."
}
```

`users/me` = the Google account that owns the OAuth token (the sender).

#### Step 5 — Gmail response

Success JSON includes:

```json
{
  "id": "18c4f2a1b3d4e5f6",
  "threadId": "18c4f2a1b3d4e5f6",
  "labelIds": ["SENT"]
}
```

Backend logs:

```
[sellerNotify] Email sent from muttikavi@gmail.com to guest@gmail.com for {meeting_id} (3 alert(s))
```

---

### 9.5 Sequence diagram

```
Backend                    Google OAuth              Gmail API              Recipient
   │                            │                       │                      │
   │ getValidAccessToken()      │                       │                      │
   │ ─────────────────────────► │ refresh if needed     │                      │
   │ ◄───────────────────────── │ access_token          │                      │
   │                            │                       │                      │
   │ POST messages/send         │                       │                      │
   │ ─────────────────────────────────────────────────► │                      │
   │                            │                       │ deliver email        │
   │ ◄───────────────────────────────────────────────── │                      │
   │ { id, threadId }           │                       │ ───────────────────► │
   │                            │                       │                      │ inbox
   │ insertRows seller_notifications                    │                      │
```

---

### 9.6 Gmail API vs Pub/Sub `seller-notifications`

Both can run in the same pipeline — **different jobs**:

| | Gmail API | Pub/Sub topic `seller-notifications` |
|--|-----------|----------------------------------------|
| **Purpose** | Deliver email to human inbox | Publish JSON event for other apps |
| **Auth** | User OAuth | Service account |
| **Recipient** | host@gmail.com, guest@gmail.com | Subscribers (Cloud Functions, etc.) |
| **Function** | `sendViaGmail()` | `publishPubSub()` |
| **Controlled by** | `SELLER_NOTIFY_VIA` includes `gmail` | includes `pubsub` |

**Pub/Sub does NOT send email.** It only broadcasts:

```javascript
pubsub.topic('seller-notifications').publishMessage({ json: notificationRow });
```

Use Pub/Sub if you later add Slack, SMS, or CRM webhook — Gmail API handles the actual email.

---

### 9.7 What data goes into the email body

Template receives Gemini output from Step 7:

| Template input | Source |
|----------------|--------|
| `signals.summary` | Gemini |
| `signals.sentiment`, `sentiment_score` | Gemini |
| `signals.urgency`, `intent` | Gemini |
| `signals.action_items` | Gemini |
| `alerts[]` | `buildAlertsFromSignals()` — summary, risk, sentiment drop, etc. |
| `meetingTitle` | `ingest.title` |
| `receivedAt` | `ingest.received_at` |
| `appUrl` | `FRONTEND_URL` → link to Meetings dashboard |

**Subject line builder:**

```javascript
buildEmailSubject(title, signals)
// → "[Meet Intelligence] Project discussion - neutral"
```

---

### 9.8 Per-recipient loop (one API call per person)

If 3 people were on the call:

```
sendViaGmail(sender, host@gmail.com,     subject, html, text)   → 1 Gmail API call
sendViaGmail(sender, guest1@gmail.com,   subject, html, text)   → 1 Gmail API call
sendViaGmail(sender, guest2@gmail.com,   subject, html, text)   → 1 Gmail API call
```

Same HTML content; `To:` header changes per recipient.  
Each send creates rows in `seller_notifications` (one per alert category × recipient).

---

### 9.9 GCP & OAuth setup for Gmail API

| Requirement | Where |
|-------------|--------|
| Enable **Gmail API** | GCP Console → APIs & Services |
| OAuth client (Web) | Same client as Calendar/Drive |
| Scope `gmail.send` | Granted at `/api/auth/google/start` |
| Test user | OAuth consent → Test users (Step 1) |
| Token in store | `.oauth-tokens.json` — check `scope` contains `gmail.send` |

**Verify token scope:**

```
GET http://localhost:5000/api/auth/google/status
```

Connect with force consent if send fails:

```
http://localhost:5000/api/auth/google/start?force_consent=1
```

---

### 9.10 Environment variables (Gmail path)

```env
SELLER_NOTIFY_VIA=stored,pubsub,gmail
SELLER_NOTIFY_EMAIL=muttikavi@gmail.com
DEFAULT_CALENDAR_EMAIL=muttikavi@gmail.com
FRONTEND_URL=http://localhost:3000
PUBSUB_SELLER_TOPIC=seller-notifications
```

To **disable** Gmail but keep audit:

```
SELLER_NOTIFY_VIA=stored
```

To **test without email** but log to Pub/Sub:

```
SELLER_NOTIFY_VIA=stored,pubsub
```

---

### 9.11 Manual test endpoints

**Re-send for one ingest:**

```http
POST http://localhost:5000/api/meetings/ingest/{ingest_id}/notify
Content-Type: application/json

{ "force": true }
```

**Check delivery in BigQuery:**

```sql
SELECT recipient_email, delivery_status, delivered_at, title, message
FROM `transporthub-e8f99.gtm_intelligence.seller_notifications`
WHERE ingest_id = 'YOUR_INGEST_ID'
ORDER BY created_at;
```

**Backend error log:**

```
[sellerNotify] Gmail failed for guest@gmail.com (meeting_id): ...
```

---

### 9.12 Common Gmail API errors

| Error | Meaning | Fix |
|-------|---------|-----|
| `Insufficient Permission` | Missing `gmail.send` | Re-OAuth with force_consent |
| `No OAuth token for X` | Sender not connected | Step 1 for that Gmail |
| `Invalid grant` | Refresh token revoked | Re-connect OAuth |
| `Mail service not enabled` | Gmail API disabled in GCP | Enable Gmail API |
| Email not in inbox | Spam / Promotions | Check spam; mark not spam |
| `401 Unauthorized` | Expired token not refreshed | Check refresh_token in store |

---

### 9.13 Step 9 checklist

| Step | Verify |
|------|--------|
| 1 | Gmail API enabled in GCP project |
| 2 | OAuth token has `gmail.send` in scope string |
| 3 | `SELLER_NOTIFY_VIA` includes `gmail` |
| 4 | After pipeline, log shows `Email sent from X to Y` |
| 5 | Gmail API returns `{ id, threadId }` (no error) |
| 6 | `seller_notifications.delivery_status = 'delivered'` |
| 7 | Email visible in recipient inbox |
| 8 | Subject starts with `[Meet Intelligence]` |

---

### 9.14 Summary

| Question | Answer |
|----------|--------|
| Which API sends notification? | **Gmail API v1** — `users/me/messages/send` |
| How is it called? | `fetch()` POST with OAuth Bearer token + base64url `raw` MIME |
| Who authenticates? | **User OAuth** (`gmail.send`) — sender account |
| How is body built? | HTML template + plain text → MIME multipart |
| How many API calls? | **One per recipient** per notification batch |
| Does Pub/Sub send email? | **No** — optional side channel only |
| Where audited? | BigQuery `seller_notifications` |

**One-line summary:** Render template → build MIME → base64url encode → `POST gmail.googleapis.com/gmail/v1/users/me/messages/send` with user OAuth token → Gmail delivers to each host/participant inbox.

---

## Complete pipeline summary (Steps 1–9)

| Step | Topic | Key output |
|------|-------|------------|
| 1 | User OAuth registration | Connected Google account |
| 2 | Token storage & refresh | `.oauth-tokens.json` / Firestore |
| 3 | Calendar API | Meeting metadata, host, participants |
| 4 | Drive fetch + Workspace Events | Plain-text transcript |
| 5 | BigQuery ingest | `meeting_ingest_events` |
| 6 | Metadata ↔ transcript mapping | One merged row + `ingest_id` |
| 7 | Gemini extraction | `meeting_intelligence` |
| 8 | Gmail notifications (overview) | Inbox + `seller_notifications` |
| 9 | Gmail API deep dive | `messages/send` + OAuth + MIME |

---

## Appendix A — Workspace Events vs Gmail vs Other APIs (Do Not Mix Them)

This section answers a common question: *“Is email sent via Workspace Events?”* **No.** Each Google/GCP service has one job in this project. Use this table when explaining the pipeline to someone new.

---

### A.1 Quick answer

| Question | Answer |
|----------|--------|
| Is Gmail notification sent via Workspace Events? | **No** |
| What sends the email? | **Gmail API** (`messages/send`) + user OAuth `gmail.send` |
| What is Workspace Events for? | **Automatic trigger** when Meet ends or transcript file is ready |
| Are they the same Pub/Sub topic? | **No** — two different topics (see A.4) |

---

### A.2 What is Google Workspace Events?

**Google Workspace Events API** notifies your backend when something happens in Google Meet — without polling Calendar or Drive every minute.

| Event type | When Google fires it | What our backend does |
|------------|----------------------|------------------------|
| `google.workspace.meet.conference.v2.ended` | Conference ends | Wait ~3 min → search host Drive → ingest → Gemini → Gmail |
| `google.workspace.meet.transcript.v2.fileGenerated` | Transcript resource ready | Fetch from Meet API → ingest → Gemini → Gmail |

**Flow:**

```
Meet ends
    → Workspace Events API
    → Cloud Pub/Sub topic: workspace-meet-events
    → Backend pull listener (or push endpoint)
    → meetWorkspacePipeline.js
    → (rest of pipeline)
```

**Setup:** `POST /api/meetings/workspace/subscribe` with host email (Step 4).  
**Code:** `backend/src/services/workspaceEvents.js`

**Workspace Events does NOT:**

- Send email
- Read Drive directly
- Write to BigQuery
- Call Gemini

It only **starts** the pipeline.

---

### A.3 Full stack map — what each piece is

```
┌─────────────────────────────────────────────────────────────────┐
│  WORKSPACE EVENTS API                                           │
│  + Pub/Sub topic: workspace-meet-events                         │
│  Role: TRIGGER — "Meet ended / transcript ready"                │
│  Auth: User OAuth (subscribe) + Google system SA publishes      │
│  Step: 4                                                        │
└─────────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│  USER OAUTH 2.0                                                 │
│  Scopes: calendar, drive, meet, gmail.send                      │
│  Role: Read Calendar/Drive/Meet + SEND Gmail as that user       │
│  Storage: .oauth-tokens.json / Firestore calendar_connections  │
│  Steps: 1, 2, 3, 4 (fetch), 8, 9 (email send)                   │
└─────────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│  SERVICE ACCOUNT (gtm-backend)                                  │
│  Role: BigQuery read/write + optional Pub/Sub publish           │
│  Auth: service-account-key.json                                 │
│  Steps: 5, 7 (BQ write), 8 (audit), NOT Gmail/Drive             │
└─────────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│  GEMINI API (GEMINI_API_KEY)                                    │
│  Role: AI extract — summary, sentiment, risks on transcript     │
│  Step: 7                                                        │
└─────────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│  GMAIL API v1 — users/me/messages/send                          │
│  Role: DELIVER intelligence email to host + participant inboxes │
│  Auth: User OAuth gmail.send (NOT Workspace Events)             │
│  Steps: 8, 9                                                    │
└─────────────────────────────────────────────────────────────────┘
```

---

### A.4 Which step uses which technology

| Step | Workspace Events? | Actual technology |
|------|-------------------|-------------------|
| 1 User connect | No | OAuth consent screen |
| 2 Tokens | No | Token store (file / Firestore) |
| 3 Calendar metadata | No | **Calendar API** + OAuth |
| 4 Transcript fetch (auto trigger) | **Yes — trigger only** | Workspace Events → Pub/Sub → then **Drive API** + OAuth |
| 4 Transcript fetch (manual) | No | UI **Process meeting** → Drive API |
| 5 BigQuery ingest | No | **BigQuery** + service account |
| 6 Metadata ↔ transcript | No | Same ingest row + `ingest_id` |
| 7 Gemini | No | **Gemini API** + API key |
| 8–9 Email notification | **No** | **Gmail API** + OAuth |

---

### A.5 Two Pub/Sub topics (often confused)

| Topic | Who publishes | Who consumes | Sends email? |
|-------|---------------|--------------|--------------|
| `workspace-meet-events` | **Google** system SA `meet-api-event-push@system.gserviceaccount.com` | Your backend (pull sub) | **No** — triggers pipeline |
| `seller-notifications` | **Your backend** (service account) | Optional downstream apps | **No** — JSON fan-out only |

**Gmail API** sends the actual email. Neither Pub/Sub topic delivers mail to an inbox.

---

### A.6 Automatic vs manual pipeline

| Path | Trigger | Rest of pipeline |
|------|---------|------------------|
| **Automatic** | Workspace Events → Pub/Sub | Drive fetch → BQ → Gemini → Gmail API |
| **Manual** | Meetings UI → Process meeting | Same: Drive fetch → BQ → Gemini → Gmail API |

Both paths end with **Gmail API** for email. Only the **start** differs.

---

### A.7 One-line definitions

| Term | One line |
|------|----------|
| **Workspace Events** | Google pushes “Meet ended” to Pub/Sub — **starts** auto pipeline |
| **Pub/Sub (workspace-meet-events)** | Message bus between Google Meet events and your backend |
| **OAuth** | User permission for Calendar, Drive, **and Gmail send** |
| **Service account** | Robot identity for **BigQuery** (and optional Pub/Sub publish) |
| **Gmail API** | **Sends** the intelligence email to inboxes |
| **Gemini API** | Reads transcript text → returns summary/sentiment |

---

### A.8 FAQ

**Q: If I disable Workspace Events, do emails still work?**  
A: Yes — use **Process meeting** manually after each call. Gmail API path is unchanged.

**Q: If Gmail OAuth fails, does Workspace Events still fire?**  
A: Yes — events still arrive; ingest and Gemini may succeed; only email step fails.

**Q: Do participants need Workspace Events subscription?**  
A: No — only the **host** (or subscribed user) needs Workspace Events. Participants only need to be on the Calendar invite to **receive email**.

**Q: Is Workspace Events the same as Gmail push notifications?**  
A: No. Workspace Events = Meet lifecycle. Gmail API send = outbound email we create.

---

*Next Wave GTM Intelligence Platform — Operations Guide (Steps 1–9 + Appendix A)*
