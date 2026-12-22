# Woofie's of Rochester Hills: grooming request page

- `site/`: what Netlify publishes (`index.html` and `availability.json`).
- `scripts/sync.mjs`: reads Precise's private calendar feeds and writes `site/availability.json`.
- `.github/workflows/sync-availability.yml`: runs the sync twice a day and commits the result. Netlify redeploys on each commit.

**Secrets** (Settings → Secrets and variables → Actions):
- `PRECISE_SCHEDULE_FEED`: the Master Schedule calendar feed URL from Precise
- `PRECISE_TIMEOFF_FEED`: the Availability (time off) calendar feed URL from Precise

**Refresh now:** Actions → "Sync grooming availability" → Run workflow.

**Edit rules** (work days, holidays, hours, buffer, groomers): the constants at the top of `scripts/sync.mjs`.
