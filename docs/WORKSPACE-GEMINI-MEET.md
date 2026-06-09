# Workspace + Gemini Pro — Auto transcript from Drive

> **You don't have Gemini transcription?** Skip this doc. Use the **Chrome extension** or **Live Agent** instead — see [MEET-CHROME-EXTENSION.md](./MEET-CHROME-EXTENSION.md).

Use **`muttikavi@google.com`** (Google Workspace + Gemini Pro) as **host and seller** only if Gemini **Meet notes** are enabled during the call.

---

## One-time setup

### 1. GCP OAuth test user

Add to [OAuth test users](https://console.cloud.google.com/auth/audience?project=transporthub-e8f99):

- **`muttikavi@google.com`**

### 2. Backend `.env`

```env
DEFAULT_CALENDAR_EMAIL=muttikavi@google.com
SELLER_NOTIFY_EMAIL=muttikavi@google.com
SELLER_NOTIFY_VIA=stored,pubsub,gmail
```

### 3. Connect Google (sign in as Workspace account)

1. `cd backend && npm run dev`
2. Chrome → signed in as **`muttikavi@google.com`**
3. Open: http://localhost:5000/api/auth/google/start
4. Allow Calendar + Drive + Gmail + Meet scopes
5. Verify:
   ```
   http://localhost:5000/api/auth/google/calendar/events?email=muttikavi@google.com
   ```

### 4. Extension / web app

- Extension **Settings** → Seller email: `muttikavi@google.com`
- Web **Meet Agent** → Connect Google (same account)

---

## During the Meet call (host)

As **host** on `muttikavi@google.com`:

1. Join the Meet as **host** (you said host will join and listen)
2. In Meet, open **Activities** (right side) → **Take notes with Gemini** (or Gemini notes)
3. Keep notes **on** for the whole call
4. End the meeting normally

Gemini saves a **Google Doc** to your Drive (often named like *Notes by Gemini* or includes the meeting title).

---

## After the call — auto-fetch (5–15 min)

Our backend tries in order:

1. Calendar attachments / description links  
2. **Drive** — Gemini / Meet notes docs (by meet code + title)  
3. **Meet API** transcripts (Workspace)  
4. **Gmail** — Gemini summary emails  

### Web app

1. Open http://localhost:3000/meetings  
2. Turn **Google auto-fetch ON**  
3. Select the meeting → wait or click **Retry fetch**  
4. Status should change to **Ingested**

### API

```powershell
Invoke-RestMethod -Method POST -Uri "http://localhost:5000/api/meetings/agent/process-meeting" `
  -ContentType "application/json" `
  -Body '{"email":"muttikavi@google.com","meeting_id":"<calendar-event-id>","meet_link":"https://meet.google.com/xxx-yyyy-zzz","title":"project deliver","poll":true,"poll_attempts":6,"poll_delay_sec":60,"extract_signals":true}'
```

### Full pipeline + seller email

```powershell
Invoke-RestMethod -Method POST -Uri "http://localhost:5000/api/notifications/process-seller-alerts" `
  -ContentType "application/json" `
  -Body '{"email":"muttikavi@google.com","send":true}'
```

---

## Fallback if Drive notes are slow

| Option | When |
|--------|------|
| **Retry fetch** | 10–15 min after call |
| **Chrome extension** | Capture live if Gemini doc never appears |
| **Dark Data paste** | Manual transcript on `/transcripts` |

---

## Checklist for “project deliver” style meetings

- [ ] Calendar event created on **`muttikavi@google.com`**
- [ ] Host joined with **Gemini notes enabled**
- [ ] OAuth connected for **`muttikavi@google.com`** (not personal Gmail)
- [ ] Wait **5–15 min** after call ends
- [ ] **Retry fetch** or run `process-meeting` with `poll: true`

Notifications go to **`muttikavi@google.com`** (see `SELLER_NOTIFY_EMAIL`).
