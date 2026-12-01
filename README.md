# AniVerse — Anime & Donghua Streaming Platform

A full-stack Anime, Donghua & Movie streaming platform built with **React + Tailwind CSS**, **Node.js + Express**, and **MongoDB** (with separated Admin & User databases, role-based access control, Free/Premium content control, and Rumble + Direct video providers).

---

## Deploy to GitHub & Vercel

### 1. Push Code to GitHub

1. Create a new empty repository on GitHub (e.g. `aniverse-streaming`).
2. Open a terminal in this project folder (`anistream/`) and run:
   ```bash
   git init
   git add .
   git commit -m "Initial AniVerse Anime & Donghua streaming platform"
   git branch -M main
   git remote add origin https://github.com/<YOUR-USERNAME>/<YOUR-REPO>.git
   git push -u origin main
   ```
   *(Make sure `server/.env` and `server/data/mongodb/` are NOT committed — `.gitignore` already excludes them.)*

### 2. Set Up MongoDB Atlas (Free Cloud MongoDB for Vercel)

Vercel serverless functions require a cloud MongoDB URI (like MongoDB Atlas free M0 tier):
1. Create a free cluster at https://www.mongodb.com/cloud/atlas.
2. Under **Network Access**, allow `0.0.0.0/0` so Vercel functions can connect.
3. Copy your connection string and create two database URIs:
   - `MONGODB_ADMIN_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/aniverse_admin?retryWrites=true&w=majority`
   - `MONGODB_USER_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/aniverse_user?retryWrites=true&w=majority`

### 3. Host on Vercel

1. Go to https://vercel.com/new and import your GitHub repository.
2. Leave **Root Directory** as `.` — [vercel.json](vercel.json) automatically builds `client/dist` and routes `/api/*` to [api/index.js](api/index.js).
3. Add these **Environment Variables** in Vercel Project Settings:
   - `MONGODB_ADMIN_URI` — your Atlas Admin DB URI
   - `MONGODB_USER_URI` — your Atlas User DB URI
   - `JWT_SECRET` — a long random secret string
   - `ADMIN_MOBILE` — your Admin login mobile number
   - `ADMIN_PASSWORD` — your Admin login password
4. Click **Deploy**.
5. Once live, open `/login` on your `*.vercel.app` domain and log in with `ADMIN_MOBILE` / `ADMIN_PASSWORD` to add Anime, Donghua, Movies, Rumble episodes, or external video URLs.

> **Note on Media Hosting in Vercel:** Vercel serverless storage is ephemeral, so use **Rumble**, external authorized video URLs, or **Find Poster by Title** / external image URLs when hosting on Vercel. Local PC uploads continue working when running locally.

---

## Running Locally

1. Install dependencies:
   ```bash
   cd server && npm install
   cd ../client && npm install
   ```
2. Copy `server/.env.example` to `server/.env` and fill in your values.
3. Build frontend & start the server (`http://localhost:5000`):
   ```bash
   cd client && npm run build
   cd ../server && npm start
   ```
