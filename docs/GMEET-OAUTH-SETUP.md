# Google Meet Passive Agent — OAuth Setup (Testing)

**GCP project:** `transporthub-e8f99`  
**OAuth app name:** GTM Passive Meet Agent

## Test users (OAuth consent screen)

In [Audience → Test users](https://console.cloud.google.com/auth/audience?project=transporthub-e8f99), add:

| Email | Role |
|-------|------|
| **`muttikavi@google.com`** | **Primary — Workspace + Gemini Pro (Drive notes auto-fetch)** |
| `muttikavi9968@gmail.com` | Personal Gmail (Live Agent / extension only) |
| `kavimuthi1998@gmail.com` | Project owner / developer |

Do **not** use `yveda@google.com` for Phase 1 testing — Workspace `@google.com` accounts often require internal admin approval.

## OAuth client

- **Client ID:** `764974599848-c3t0g6cv4ir5dumq3umc0uqtpt8n122c.apps.googleusercontent.com`
- **Client secret:** store only in `backend/.env` (never commit)
- **Redirect URI (must match character-for-character):** `http://localhost:5000/api/auth/google/callback`

### Fix `Error 400: redirect_uri_mismatch`

1. Open [Clients](https://console.cloud.google.com/auth/clients?project=transporthub-e8f99)
2. Edit the **same** client as in `.env` (`764974599848-c3t0g6cv4ir5dumq3umc0uqtpt8n122c...`)
3. Under **Authorized redirect URIs**, add exactly (no trailing slash):
   ```
   http://localhost:5000/api/auth/google/callback
   ```
4. Do **not** use `127.0.0.1` unless you also change `GOOGLE_OAUTH_REDIRECT_URI` in `.env`
5. Confirm: http://localhost:5000/api/auth/google/debug → copy `redirect_uri` into Console
6. Save client, wait ~1 minute, retry http://localhost:5000/api/auth/google/start

**Common mistake:** redirect URI added to the **old** OAuth client, but `.env` uses the **new** client ID.
- **Created:** 27 May 2026

## Backend `.env`

```env
GOOGLE_OAUTH_CLIENT_ID=<your-client-id>.apps.googleusercontent.com
GOOGLE_OAUTH_CLIENT_SECRET=<from-console>
GOOGLE_OAUTH_REDIRECT_URI=http://localhost:5000/api/auth/google/callback
```

## Firestore (token storage)

OAuth tokens are saved to Firestore `calendar_connections` (or local `backend/.oauth-tokens.json` in dev if Firestore is missing).

If you saw `5 NOT_FOUND`, create the database once:

https://console.cloud.google.com/firestore?project=transporthub-e8f99 → **Create database** → Native → `nam5` (US)

Or: `gcloud firestore databases create --location=nam5 --type=firestore-native --project=transporthub-e8f99`

## Connect calendar (testing)

1. Start backend: `cd backend && npm run dev`
2. Sign in to Chrome as **`muttikavi@google.com`** (Workspace + Gemini Pro)  
   See [WORKSPACE-GEMINI-MEET.md](./WORKSPACE-GEMINI-MEET.md) for Gemini notes in Meet.
3. Open **only** the start URL (not callback):  
   http://localhost:5000/api/auth/google/start
4. On Google’s screen, click **Allow**
5. Google redirects you to `/callback?code=...&state=...` automatically — **do not open callback manually**
6. Verify: http://localhost:5000/api/auth/google/calendar/events?email=muttikavi@google.com

### Common mistake

| Wrong | Right |
|-------|--------|
| Open `/api/auth/google/callback` in browser or curl | Open `/api/auth/google/start` |
| Use Cursor embedded browser | Use Chrome/Edge full window |
| Restart server between start and Google redirect | Keep `npm run dev` running until callback finishes |

## Schedule a test Meet

1. In Google Calendar (as **`muttikavi@google.com`**), create an event with **Google Meet** and enable **Gemini notes** during the call.
2. After the meeting (or with a test transcript), send payload to:

`POST http://localhost:5000/api/meetings/passive-ingest`

See `backend/.env.example` for `GMEET_INGEST_API_KEY`.
