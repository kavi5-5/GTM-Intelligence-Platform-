# Enterprise GTM Intelligence Platform

AI-powered sales intelligence platform built with React + Node.js + BigQuery + Gemini AI.

## Project Structure

```
├── backend/           # Node.js + Express API
│   ├── src/
│   │   ├── server.js
│   │   ├── routes/    # analyst, signals, opportunities, notifications, dashboard
│   │   ├── services/  # bigquery.js, gemini.js
│   │   └── scripts/   # seedBigQuery.js
├── frontend/          # React + TypeScript + MUI
│   ├── src/
│   │   ├── pages/     # Dashboard, SuperAnalyst, Opportunities, RiskMonitor, Transcripts, Notifications
│   │   ├── components/# Layout
│   │   ├── api/       # Axios API calls
│   │   └── types/     # TypeScript types
└── data-pipelines/    # BigQuery SQL schemas
```

## Setup

### 1. GCP Setup

```bash
gcloud auth login
gcloud projects create gtm-intelligence-platform
gcloud config set project gtm-intelligence-platform
gcloud services enable bigquery.googleapis.com aiplatform.googleapis.com
```

### 2. Service Account

```bash
gcloud iam service-accounts create gtm-backend
gcloud projects add-iam-policy-binding gtm-intelligence-platform \
  --member="serviceAccount:gtm-backend@gtm-intelligence-platform.iam.gserviceaccount.com" \
  --role="roles/bigquery.admin"
gcloud projects add-iam-policy-binding gtm-intelligence-platform \
  --member="serviceAccount:gtm-backend@gtm-intelligence-platform.iam.gserviceaccount.com" \
  --role="roles/aiplatform.user"
gcloud iam service-accounts keys create ./backend/service-account-key.json \
  --iam-account=gtm-backend@gtm-intelligence-platform.iam.gserviceaccount.com
```

### 3. Backend

```bash
cd backend
cp .env.example .env        # Fill in your GCP_PROJECT_ID
npm install
npm run seed                # Create BigQuery tables + sample data
npm run dev                 # Start on http://localhost:5000
```

### 4. Frontend

```bash
cd frontend
npm install
npm start                   # Start on http://localhost:3000
```

## Features

| Feature | Description |
|---|---|
| Executive Dashboard | KPIs, pipeline charts, risk table |
| Super Analyst | Natural language → SQL → BigQuery |
| Opportunities | CRM deal table with filters |
| Risk Monitor | AI signals + high risk deal tracker |
| Dark Data | Transcript analyzer with Gemini AI |
| Notifications | Proactive AI alerts |
