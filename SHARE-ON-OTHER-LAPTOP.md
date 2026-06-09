# Setup on another laptop

## 1. Unzip

Extract `Fullstack-gcp-bigquery-share.zip` to any folder (e.g. `C:\Projects\Fullstack-gcp-bigquery`).

## 2. Install dependencies

```powershell
cd backend
npm install
cd ..\frontend
npm install
cd ..\docs
npm install
```

## 3. Secrets (not in zip — copy manually)

| File | Action |
|------|--------|
| `backend/.env` | Copy from your machine or create from `backend/.env.example` |
| `backend/service-account-key.json` | Download GCP service account JSON |
| `frontend/.env` | `REACT_APP_API_URL=http://localhost:5000/api` |

Never email API keys or service account JSON in the zip.

## 4. Chrome extension

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. **Load unpacked** → select `meet-extension` folder
4. Set backend URL in extension options if not localhost

## 5. Run

```powershell
# Terminal 1
cd backend
npm run dev

# Terminal 2
cd frontend
npm start
```

- Backend: http://localhost:5000
- Frontend: http://localhost:3000
- Connect Google OAuth once via Meetings page

## 6. BigQuery / GCP

Same project: `transporthub-e8f99`, dataset `gtm_intelligence`. Run `data-pipelines/schema.sql` if tables are missing.
