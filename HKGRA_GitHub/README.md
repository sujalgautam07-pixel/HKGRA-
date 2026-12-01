# HKGRA — Healthcare Knowledge Graph

> An interactive biomedical Knowledge Graph exploration and educational clinical decision-support prototype built on **Neo4j**, **FastAPI**, **React**, **Recharts**, and **Sigma.js (WebGL)**.  
> *Educational use only, not medical advice.*

---

## 📌 Overview

**HKGRA** integrates the **Kaggle Disease–Symptom Prediction** dataset with the **SIDER (Side Effect Resource)** pharmacological database inside a unified Neo4j property graph (**2,502 entities** and **20,785 relationships**), enabling:

- **Analytics Dashboard:** Live graph telemetry and Top-10 distributions for diseases, common symptoms, and SIDER adverse drug reactions.
- **Differential Diagnosis (Symptom-match ranking):** Deterministic overlap counting across `(Disease)-[:HAS_SYMPTOM]->(Symptom)` edges to rank matching diseases from user-selected symptoms.
- **Comparative Pathology:** Side-by-side comparison of any two diseases showing shared symptoms, exclusive symptoms, treatments/medications, and **Jaccard similarity**.
- **Knowledge Graph Matrix (WebGL Explorer):** Interactive exploration of all 2,502 entities with continuous ambient drift and concentric **Focus Mode** + **Clinical Profile Inspector Drawer** (including indirect medication side-effect links).

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| Graph Database | Neo4j (`neo4j://127.0.0.1:7687` locally or Neo4j AuraDB in cloud) |
| Backend API | FastAPI + Uvicorn (`uvicorn[standard]`) + `neo4j` Python driver |
| Frontend Framework | React 18 + Vite + Tailwind CSS |
| Visualizations | Sigma.js (WebGL) + Graphology + Recharts + Lucide React |

---

## ⚙️ Local Setup & Run

### 1. Load Data into Neo4j
```bash
pip install -r backend/requirements.txt
python load_to_neo4j.py
```

### 2. Start Backend (Port 8000)
```bash
cd backend
uvicorn main:app --reload --port 8000
```

### 3. Start Frontend (Port 5173)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

---

## ☁️ Cloud Deployment Guide (Free Tiers)

This project is pre-configured to deploy across **Neo4j AuraDB Free** + **Render** + **Vercel** so it works from any device:

### Step 1: Database — Neo4j AuraDB Free
1. Create a free database at [neo4j.com/cloud/platform/aura-graph-database](https://neo4j.com/cloud/platform/aura-graph-database/) and save the `neo4j+s://...` URI and password.
2. From the project root on your PC, push all 2,502 nodes and 20,785 relationships to AuraDB once:
   - **PowerShell:**
     ```powershell
     $env:NEO4J_URI="neo4j+s://YOUR_ID.databases.neo4j.io"
     $env:NEO4J_USER="neo4j"
     $env:NEO4J_PASSWORD="YOUR_PASSWORD"
     $env:NEO4J_DATABASE="neo4j"
     python load_to_neo4j.py
     ```

### Step 2: Backend — Render (Python Web Service)
1. Push this repository to GitHub (or use the included [`render.yaml`](render.yaml) Blueprint).
2. Create a **New Web Service** on [render.com](https://render.com) pointing to your repo:
   - **Root Directory:** `backend`
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/health`
3. Add Environment Variables (see [`backend/.env.example`](backend/.env.example)):
   - `NEO4J_URI`, `NEO4J_USER`, `NEO4J_PASSWORD`, `NEO4J_DATABASE=neo4j`
   - `ALLOWED_ORIGINS=*` (or your Vercel URL once deployed)
4. Verify `https://<your-backend>.onrender.com/health` returns `{"status": "ok", "neo4j": "connected"}`.

### Step 3: Frontend — Vercel (Vite Static App)
1. Import the repo on [vercel.com](https://vercel.com) with **Root Directory** set to `frontend` (Framework Preset: **Vite**).
2. Add Environment Variable (see [`frontend/.env.example`](frontend/.env.example)):
   - `VITE_API_BASE=https://<your-backend>.onrender.com/api`
3. Deploy! [`frontend/vercel.json`](frontend/vercel.json) is already included for clean SPA routing.

---

## 🗄️ Knowledge Graph Schema & Counts

| Entity Type | Count | Relationships | Count |
|---|---:|---|---:|
| Disease | 41 | `(Disease)-[:HAS_SYMPTOM]->(Symptom)` | 321 |
| Symptom | 1,089 | `(Medication)-[:HAS_SIDE_EFFECT]->(Symptom)` | 20,429 |
| Medication | 1,347 | `(Disease)-[:REQUIRES_TEST]->(Test)` | 14 |
| Test | 13 | `(Disease)-[:TREATED_BY]->(Treatment)` | 13 |
| Treatment | 12 | `(Treatment)-[:USES_MEDICATION]->(Medication)` | 8 |
| **Total Nodes** | **2,502** | **Total Relationships** | **20,785** |
