# Bright Tuition Centre

Static site for Bright Tuition Centre (BTC), including the 2027 class schedule and online registration form.

## Local / Grok Build

```bash
npm start
```

Runs `server.js` (static files + `POST /api/register`).

## Vercel

Static HTML/CSS/JS is served from the repo root. Registration uses the Serverless Function at [`api/register.js`](api/register.js) (`POST /api/register`).

**Required for live submissions:** set the Vercel project environment variable `REGISTRATION_WEBHOOK_URL` to the centre’s Google Apps Script web app `/exec` URL. If unset, registration stays in sample mode (accepted locally, not sent to Google).

## Environment

See [`.env.example`](.env.example). Never commit `.env` or webhook secrets.
