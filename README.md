# Woofie's of Rochester Hills: grooming request page

- `site/`: what Netlify publishes. The live page loads `availability.json` straight from this public repository, so availability updates never trigger a Netlify deploy (each production deploy costs Netlify credits).
- `scripts/sync.mjs`: reads Precise's private calendar feeds and writes `site/availability.json`.
- `.github/workflows/sync-availability.yml`: runs the sync hourly (about 6 AM to 8 PM Eastern) and commits with `[skip netlify]`. Netlify only redeploys when the page itself changes.

**Secrets** (Settings → Secrets and variables → Actions):
- `PRECISE_SCHEDULE_FEED`: the Master Schedule calendar feed URL from Precise
- `PRECISE_TIMEOFF_FEED`: the Availability (time off) calendar feed URL from Precise

**Refresh now:** Actions → "Sync grooming availability" → Run workflow.

**Edit rules** (work days, holidays, hours, buffer, groomers): the constants at the top of `scripts/sync.mjs`.

**Receipt email:** `netlify/functions/submission-created.mjs` emails each customer a "we got your request" summary. It needs two Netlify environment variables (Site configuration → Environment variables): `SMTP_USER` (a Gmail address used to send), `SMTP_PASS` (a Gmail app password) and optionally `REPLY_TO` (RochesterHills@woofies.com, so replies land in Outlook). Without them, the form still works and the email is simply skipped.

**Pricing page:** `site/prices/index.html` (served at /prices/). Breed prices are the `RAW` list inside it; add-ons are the `ADD` list. Ask Claude to update them.
