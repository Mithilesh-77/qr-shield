# QR Shield - AI-Powered QR Code Security & Phishing Detection Platform

QR Shield is a cybersecurity SaaS platform designed to inspect QR codes and URLs, identify potential phishing risks, and generate comprehensive threat assessment reports.

This repository is configured for serverless deployment on **Netlify** with a distributed edge database powered by **Turso (libSQL)**.

---

## 1. Turso Database Setup

1. Install the Turso CLI and log in:
   ```bash
   turso auth signup
   # or
   turso auth login
   ```
2. Create a new Turso database:
   ```bash
   turso db create qr-shield-db
   ```
3. Retrieve your database URL:
   ```bash
   turso db show qr-shield-db --url
   ```
4. Generate an authentication token:
   ```bash
   turso db tokens create qr-shield-db
   ```

---

## 2. Environment Variables

Configure the following environment variables in your Netlify Site Settings (`Settings > Build & deploy > Environment`):

- `TURSO_DATABASE_URL`: Your Turso libSQL database URL (`libsql://...`).
- `TURSO_AUTH_TOKEN`: Your Turso database auth token.
- `JWT_SECRET`: A secure random secret key for session JWT signing.

For local development, copy `.env.example` to `.env` and fill in your values.

---

## 3. Database Schema

The application automatically provisions the following tables on first request:
- `users`: User accounts and roles (`user`, `admin`).
- `scans`: QR and URL security inspection records.
- `scan_findings`: Detailed threat indicators and severities.
- `reputation_results`: Provider lookup results.
- `saved_scans`: User bookmarks and personal notes.
- `audit_logs`: Administrative and security event audit trails.
- `system_settings`: Platform configuration settings.

---

## 4. Deployment on Netlify

1. Connect this repository to your Netlify account.
2. Netlify will automatically detect `netlify.toml` with:
   - Build command: `npm run build`
   - Publish directory: `dist`
   - Functions directory: `netlify/functions`
   - API redirects: `/api/*` -> `/.netlify/functions/api/:splat`
3. Add your environment variables in Netlify dashboard.
4. Trigger deploy.

---

## 5. Testing & Verification

- Run TypeScript type checks:
  ```bash
  npm run lint
  ```
- Run production frontend build:
  ```bash
  npm run build
  ```
