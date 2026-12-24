# Roast & Reverie

Needs Node **20.11+** and a **Turso** (libSQL) database — or zero config locally (falls back to `server/local.db` SQLite when `TURSO_DATABASE_URL` is blank).

## Local Development

```bash
npm run setup
cp server/.env.example server/.env   # add Turso URL/token & ADMIN_EMAIL/ADMIN_PASSWORD
npm run server                       # terminal 1 (API on http://localhost:5000)
npm run client                       # terminal 2 (UI on http://localhost:5173)
```

> **Security note:** Never commit `server/.env`, `client/.env`, or put real tokens/passwords in `.env.example`.

## Setting Up Turso

```bash
turso db create roast-and-reverie
turso db show roast-and-reverie --url
turso db tokens create roast-and-reverie
```

Tables (`users`, `sessions`, `items`, `bookings`, `orders`, `messages`) and the 15 café menu items are created automatically on first start. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` to seed your `/admin` login.

## Production Build (Local)

```bash
npm run build && npm start           # open http://localhost:5000
```

- Health check: `/api/health`
- Customer login / signup: `/login`
- Customer profile & order/booking history: `/account`
- Staff desk (admin role required): `/admin`

## Deploying Free: GitHub + Firebase Hosting + Render API

### 1. Push to GitHub
Create an empty repository on GitHub, then push:
```bash
git remote add origin https://github.com/<your-username>/<repo-name>.git
git push -u origin main
```

### 2. Deploy the Backend API on Render (Free)
1. On [Render](https://render.com), choose **New → Blueprint** and select your GitHub repo (`render.yaml` deploys `server/` automatically).
2. Add these environment variables in Render:
   - `TURSO_DATABASE_URL`
   - `TURSO_AUTH_TOKEN`
   - `ADMIN_EMAIL`
   - `ADMIN_PASSWORD`
   - `ALLOWED_ORIGIN` — set after step 3 to your Firebase URLs, comma-separated:
     `https://<your-firebase-project>.web.app,https://<your-firebase-project>.firebaseapp.com`
3. Copy your live Render URL (e.g. `https://roast-and-reverie-api.onrender.com`) and verify `/api/health` returns `{"ok":true,"db":"turso"}`.

### 3. Deploy the Frontend on Firebase Hosting (Free Spark Plan)
1. Sign in to Firebase CLI:
   ```bash
   firebase login
   ```
2. Connect your Firebase project (create one in the [Firebase Console](https://console.firebase.google.com) if needed):
   ```bash
   firebase use --add
   ```
3. Build the frontend pointing to your Render API URL (PowerShell):
   ```powershell
   $env:VITE_API_URL = "https://roast-and-reverie-api.onrender.com"
   npm run build
   ```
   *(Or put `VITE_API_URL=...` in `client/.env.production` — gitignored.)*
4. Deploy:
   ```bash
   firebase deploy --only hosting
   ```
5. Go back to Render → set `ALLOWED_ORIGIN` to your live `https://<project>.web.app,https://<project>.firebaseapp.com` URLs so CORS and cross-origin `SameSite=None; Secure` login cookies work!

> **Browser tip:** Some browsers with strict third-party cookie blocking (like Safari ITP) may block cookies between `.web.app` and `.onrender.com`. Chrome/Edge/Firefox work normally, and if you ever want guaranteed same-origin cookies everywhere, you can serve the frontend from the same Render URL or use Firebase App Hosting (Blaze plan).
