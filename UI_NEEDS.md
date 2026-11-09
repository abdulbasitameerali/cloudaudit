# UI needs from the API

Requests from the frontend session. The UI works today without these, but each would make it faster or richer.

1. **Severity counts in `GET /api/scans`.** The dashboard donut needs findings by severity. The list only returns `_count.findings`, so the dashboard makes a second request to `GET /api/scans/:id` for the latest scan. Suggested addition per scan: `severityCounts: { critical, high, medium, low }`.
2. **Current user endpoint (`GET /api/auth/me` → `{ user: { id, email } }`).** The top-bar user menu shows "Signed in" instead of the email because no endpoint returns it.
3. **Redirect logged-in users away from `/login` and `/signup`.** Middleware (`src/middleware.ts`) only matches `/scans/*`. `/dashboard` and `/settings` are protected by the `(app)` layout, but adding them to the matcher would be cleaner.
