# Deployment Guide — GTM Intelligence Platform

> **Free deployment — no billing, no credit card needed.**
> Backend → **Render.com** | Frontend → **Vercel**

---

## Overview

```
LOCAL (dev)                        INTERNET (production)
────────────────                   ──────────────────────────────────────
localhost:3000  (React)    →       Vercel     (https://gtm-app.vercel.app)
localhost:5000  (Node.js)  →       Render.com (https://gtm-backend.onrender.com)
                                   BigQuery   (same — transporthub-e8f99)
                                   Gemini AI  (same — same API key)
```

---

## Step 0 — Push Project to GitHub

Both Render and Vercel deploy from GitHub. You need to push your project first.

### 0.1 — Create a GitHub repository

1. Go to https://github.com/new
2. Name it: `gtm-intelligence-platform`
3. Set to **Private** (keeps your keys safe)
4. Click **Create repository**

### 0.2 — Push from PowerShell

```powershell
cd c:\Users\kavi\Fullstack-gcp-bigquery

git init
git add .
git commit -m "Initial commit — GTM Intelligence Platform"
git branch -M main
git remote add origin https://github.com/YOUR_GITHUB_USERNAME/gtm-intelligence-platform.git
git push -u origin main
```

> Replace `YOUR_GITHUB_USERNAME` with your actual GitHub username.

### 0.3 — Confirm `.gitignore` protects secrets

Make sure this file exists at `backend/.gitignore`:

```
node_modules/
.env
service-account-key.json
*.log
```

> `service-account-key.json` must NEVER go to GitHub.

---

## PART 1 — Deploy Backend to Render.com

Render is a free cloud hosting platform. Free tier gives you a live Node.js server.

> **Free tier note:** The server sleeps after 15 minutes of inactivity and takes
> ~30 seconds to wake up on the first request. This is fine for demos.
> Paid plan ($7/month) keeps it always-on.

---

### Step 1 — Create Render Account

Go to: https://render.com → **Sign up with GitHub**

---

### Step 2 — Get your Service Account Key as a JSON string

You need to paste the key file content as an environment variable.

Run this in **PowerShell**:

```powershell
$json = Get-Content "c:\Users\kavi\Fullstack-gcp-bigquery\backend\service-account-key.json" -Raw
$json = $json.Trim()
Set-Clipboard $json
Write-Host "Copied to clipboard!"
```

This copies the JSON to your clipboard. You'll paste it in Step 4.

---

### Step 3 — Create a New Web Service on Render

1. Go to: https://dashboard.render.com
2. Click **+ New** → **Web Service**
3. Click **Connect a repository** → authorize GitHub → select `gtm-intelligence-platform`
4. Configure:

| Setting | Value |
|---------|-------|
| **Name** | `gtm-backend` |
| **Region** | Oregon (US West) |
| **Branch** | `main` |
| **Root Directory** | `backend` |
| **Runtime** | `Node` |
| **Build Command** | `npm install` |
| **Start Command** | `node src/server.js` |
| **Instance Type** | `Free` |

5. Click **Advanced** to expand environment variables section (next step).

---

### Step 4 — Add Environment Variables

In the **Environment Variables** section, add each one:

| Key | Value |
|-----|-------|
| `PORT` | `10000` |
| `NODE_ENV` | `production` |
| `GCP_PROJECT_ID` | `transporthub-e8f99` |
| `BIGQUERY_DATASET` | `gtm_intelligence` |
| `BIGQUERY_LOCATION` | `US` |
| `GEMINI_API_KEY` | `AIzaSyCio9NuuGnEA5Gn1NafXqxzUJzk6DLWNi0` |
| `GEMINI_MODEL` | `gemini-2.5-flash` |
| `GOOGLE_APPLICATION_CREDENTIALS_JSON` | *(paste the full JSON from Step 2)* |
| `FRONTEND_URL` | `https://gtm-app.vercel.app` *(update after Part 2)* |

> For `GOOGLE_APPLICATION_CREDENTIALS_JSON`: click **Secret** toggle so it's hidden in logs.

---

### Step 5 — Deploy

Click **Create Web Service**. Render will:
1. Clone your GitHub repo
2. Run `npm install`
3. Start `node src/server.js`

Wait 2-3 minutes. You'll see logs in real time.

When you see:
```
GTM Intelligence API running on http://localhost:10000
```

Your backend is live!

---

### Step 6 — Get your Backend URL and Test it

Render gives you a URL like:
```
https://gtm-backend.onrender.com
```

Test it in your browser:
```
https://gtm-backend.onrender.com/health
```

Expected:
```json
{ "status": "ok", "timestamp": "2026-05-13T..." }
```

Test BigQuery:
```
https://gtm-backend.onrender.com/api/opportunities
```

**Copy this URL — you need it in Part 2.**

---

## PART 2 — Deploy Frontend to Vercel

Vercel is the easiest way to deploy React apps. Free forever for personal projects.

---

### Step 1 — Create Vercel Account

Go to: https://vercel.com → **Sign up with GitHub**

---

### Step 2 — Import Your Repository

1. Go to: https://vercel.com/new
2. Click **Import** next to `gtm-intelligence-platform`
3. Configure:

| Setting | Value |
|---------|-------|
| **Framework Preset** | `Create React App` |
| **Root Directory** | `frontend` |
| **Build Command** | `npm run build` |
| **Output Directory** | `build` |

---

### Step 3 — Add Environment Variable

In the **Environment Variables** section:

| Key | Value |
|-----|-------|
| `REACT_APP_API_URL` | `https://gtm-backend.onrender.com/api` |

> Replace with your actual Render URL from Part 1 Step 6.

---

### Step 4 — Deploy

Click **Deploy**. Vercel will:
1. Install dependencies
2. Run `npm run build`
3. Deploy to its CDN

Wait 1-2 minutes. When done:
```
https://gtm-intelligence-platform.vercel.app
```

Your full app is live!

---

### Step 5 — Update CORS on Backend

Go to Render dashboard → `gtm-backend` → **Environment**

Update `FRONTEND_URL` to your actual Vercel URL:
```
FRONTEND_URL=https://gtm-intelligence-platform.vercel.app
```

Click **Save Changes** — Render will auto-redeploy.

---

## PART 3 — Verify Everything Works

Open your Vercel URL and test each page:

| Page | Test |
|------|------|
| **Dashboard** | KPI numbers load — shows $2.67M pipeline |
| **Opportunities** | Table shows 8 deals |
| **Super Analyst** | Ask: *"Show all high risk deals"* → Gemini responds with SQL + results |
| **Risk Monitor** | Shows GlobalRetail Ltd, CloudNative Co etc. |
| **Dark Data** | Paste transcript → Gemini extracts signals |
| **Notifications** | Shows inactive deal alerts |

---

## Re-deploying After Code Changes

### Update Backend
```powershell
cd c:\Users\kavi\Fullstack-gcp-bigquery
git add .
git commit -m "Update backend"
git push
```
Render auto-deploys on every push to `main`. ✅

### Update Frontend
```powershell
cd c:\Users\kavi\Fullstack-gcp-bigquery
git add .
git commit -m "Update frontend"
git push
```
Vercel auto-deploys on every push to `main`. ✅

---

## Summary of URLs

After deployment you'll have:

| What | URL |
|------|-----|
| **Live App** | `https://gtm-intelligence-platform.vercel.app` |
| **Backend API** | `https://gtm-backend.onrender.com` |
| **Health Check** | `https://gtm-backend.onrender.com/health` |
| **Render Dashboard** | https://dashboard.render.com |
| **Vercel Dashboard** | https://vercel.com/dashboard |
| **BigQuery Console** | https://console.cloud.google.com/bigquery?project=transporthub-e8f99 |

---

## Troubleshooting

### "Service unavailable" on first load
The free Render tier sleeps after 15 min inactivity. The first request takes 30-60 seconds to wake up. Subsequent requests are instant.

### "CORS error" in browser console
- Check `FRONTEND_URL` in Render env vars matches your Vercel URL exactly
- No trailing slash: `https://app.vercel.app` ✅ not `https://app.vercel.app/` ❌

### "Failed to load dashboard"
- Check `REACT_APP_API_URL` in Vercel env vars points to your Render URL
- Must include `/api` at the end: `https://gtm-backend.onrender.com/api`
- After changing Vercel env vars, click **Redeploy** in Vercel dashboard

### BigQuery errors on Render
- Verify `GOOGLE_APPLICATION_CREDENTIALS_JSON` is the full JSON (starts with `{"type":"service_account"`)
- Check it has no line breaks (must be single line)
- View logs: Render Dashboard → gtm-backend → **Logs**

---

*Project: transporthub-e8f99 | Deployed on Render + Vercel | May 2026*
