# Bright Tuition Centre

Static site for Bright Tuition Centre (BTC), including the 2027 class schedule and online registration form.

## Local / Grok Build

```bash
npm start
```

Runs `server.js` (static files + `POST /api/register`).

## Vercel (live Google Sheet submissions)

Static HTML/CSS/JS is served from the repo root. Registration uses the Serverless Function at [`api/register.js`](api/register.js) (`POST /api/register`), which forwards the form JSON to Google Apps Script when configured.

**Without the env var, the form still shows the formal success message in sample mode, and nothing is written to the sheet.**

### Exact setup

1. Open the Vercel project for this repo.
2. Go to **Project → Settings → Environment Variables**.
3. Add (or edit) **Production**:
   - **Name:** `REGISTRATION_WEBHOOK_URL`
   - **Value:** the centre’s Google Apps Script web app URL ending in `/exec`
     (shape: `https://script.google.com/macros/s/…/exec`)
4. Save, then **Redeploy** the Production deployment (env changes do not apply to an already-running deployment until redeploy).
5. Submit a test registration and confirm a new row appears in the Google Sheet.

Optional: also set the same variable for Preview if you test preview deployments.

Apps Script deploy tip: **Deploy → Manage deployments** (or New deployment) → Execute as **Me** → Who has access **Anyone**. If Google returns Access Denied, create a fresh deployment and update `REGISTRATION_WEBHOOK_URL` to the new `/exec` URL.

## Environment

See [`.env.example`](.env.example). Never commit `.env` or webhook secrets. Do not put the `/exec` URL in client-side HTML/JS.
