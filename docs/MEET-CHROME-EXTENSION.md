# Live Meet Agent — Chrome Extension (Option B)

Runs **inside Google Meet** as a floating panel — same backend as the React app (`session/sync` → Gemini → seller alerts).

## Prerequisites

1. Backend running: `cd backend && npm run dev` (port **5000**)
2. Google OAuth connected once: extension **Connect Google** or `http://localhost:5000/api/auth/google/start`
3. **Chrome** or **Edge** (Web Speech API)

## Install (unpacked)

```powershell
cd meet-extension
node scripts/generate-icons.js
```

1. Open Chrome → `chrome://extensions`
2. Enable **Developer mode**
3. **Load unpacked** → select folder `meet-extension`
4. Pin the extension if you like

## Use in a call

1. Join **https://meet.google.com/xxx-yyyy-zzz**
2. Panel appears **bottom-right**
3. **Connect Google** (first time only)
4. **Start listening** when the call begins — allow microphone
5. **Stop & save** when done → signals + seller alerts (same as web app)
6. If the call drops → **Resume after reconnect**

## Settings

Extension icon → **Settings**, or right-click extension → Options:

| Setting | Default |
|---------|---------|
| Backend API URL | `http://localhost:5000/api` |
| Seller email | optional (uses OAuth account) |

For Cloud Run later, set API URL to `https://YOUR-SERVICE.run.app/api`.

## Meeting ID

Uses the **Meet code from the URL** (e.g. `bvo-wcvx-fug`), not the Calendar event id. Transcripts merge under that code in BigQuery (`source: meet-live-agent`).

If you also use the web **Meet Agent** page, the same call may use a different id (calendar `event_id`) until we add meet-link mapping.

## Architecture

```
meet.google.com
  └── content.js (panel UI)
  └── speech-bridge.js (page context — Web Speech)
  └── background.js → localhost:5000/api (no CORS)
```

## Troubleshooting

| Issue | Fix |
|-------|-----|
| Backend unreachable | Start `npm run dev` |
| No mic / speech | Chrome only; allow mic for meet.google.com |
| No email alerts | Re-OAuth; set `SELLER_NOTIFY_VIA=stored,pubsub,gmail` in backend `.env` |
| Panel missing | Refresh Meet tab after installing extension |
| CORS / not saving | Restart backend after pull; reload extension; refresh Meet tab |

See also [GCP-SELLER-NOTIFICATIONS.md](./GCP-SELLER-NOTIFICATIONS.md).
