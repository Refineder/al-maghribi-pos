# Al-Maghribi Cafe — Management System / POS

A complete web-based Cafe Management System with Point of Sale, room management,
invoice generation & printing, menu management, user management, reports and
Excel export.

- **Frontend**: React 18 + Vite + TypeScript + Tailwind CSS + shadcn-style UI + TanStack Query/Table + React Hook Form + Zod
- **Backend**: Node.js + Fastify 5 + TypeScript, REST API under `/api`
- **Database**: PostgreSQL + Prisma ORM (versioned migrations, seed scripts)
- **Exports**: ExcelJS (.xlsx) · **Tests**: Vitest (unit) + Playwright (E2E)

## Monorepo layout

```
apps/
  api/        Fastify backend (port 3001)
  web/        React frontend (port 5173)
packages/
  shared/     Shared DTO types + zod schemas (API contract)
scripts/
  dev-db.mjs  Embedded PostgreSQL for local dev (no Docker required)
docker-compose.yml  PostgreSQL via Docker (alternative)
```

## Requirements

- Node.js ≥ 20 and pnpm ≥ 9 (`corepack enable && corepack prepare pnpm@latest --activate`)
  - **Security baseline**: use Node.js **22.23.4 or newer** (`.nvmrc` pins it). Earlier 22.x
    releases are affected by the October 2026 CVEs (TLS hostname bypass, Brotli RCE,
    DNS NUL truncation). See https://nodejs.org/en/blog/vulnerability/october-2026-security-releases
- Either **Docker** (for `docker-compose.yml`) **or** nothing at all — the repo
  ships an embedded-PostgreSQL dev script that downloads real PostgreSQL
  binaries (no Docker, no system install needed).

## Quick start (local development)

```bash
# 1. Install dependencies
pnpm install
#    (if pnpm asks about build scripts, approve: @prisma/client, @prisma/engines,
#     prisma, esbuild, @embedded-postgres/* — they download database/engine binaries)

# 2. Configure environment
cp .env.example apps/api/.env      # adjust if needed; defaults work out of the box
cp /dev/null apps/web/.env 2>/dev/null || true   # optional; VITE_API_URL empty = dev proxy

# 3. Start PostgreSQL (choose ONE):
#    a) embedded dev database (no Docker):
pnpm db:start        # foreground; data in ./.pgdata, port 5433
#    b) or Docker:
docker compose up -d

# 4. Apply migrations + seed (10 rooms, demo menu, settings)
pnpm db:migrate        # first run: applies migrations (dev)
pnpm db:seed

# 5. Create the first administrator (no default password is ever seeded)
ADMIN_USERNAME=admin ADMIN_PASSWORD='pick-a-strong-password' pnpm seed:admin
#    or run `pnpm seed:admin` interactively and type credentials when prompted

# 6. Run the app (two terminals, while the db keeps running)
pnpm --filter @cafe/api dev      # API on http://localhost:3001
pnpm --filter @cafe/web dev      # Web on http://localhost:5173
```

Open http://localhost:5173 and sign in with the admin you created.

> **Note**: `scripts/dev-db.mjs` keeps PostgreSQL in the foreground. In day-to-day
> work keep it running in its own terminal. Stop it with `pnpm db:stop`.

## Environment variables

See [.env.example](.env.example). Key ones for `apps/api/.env`:

| Variable | Purpose | Default |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://cafe:cafe@127.0.0.1:5433/cafe` |
| `PORT` | API port | `3001` |
| `CORS_ORIGIN` | allowed web origins (comma-separated) | `http://localhost:5173` |
| `SESSION_SECRET` | cookie signing secret — long random string in production | — |
| `NODE_ENV` | `production` enables Secure cookies | `development` |
| `CAFE_TIMEZONE` / `CAFE_CURRENCY` | defaults (later editable in Settings UI) | `Africa/Khartoum` / `SDG` |

Frontend (`apps/web/.env`): `VITE_API_URL` — API base URL. Empty in dev (Vite
proxies `/api` to `:3001`). Set it (e.g. `https://api.example.com`) when the API
is hosted elsewhere; no application code changes are needed.

## Database commands

```bash
pnpm db:migrate            # prisma migrate dev (create/apply dev migrations)
pnpm db:migrate:deploy     # prisma migrate deploy (production)
pnpm db:seed               # rooms + demo menu + default settings (idempotent)
pnpm seed:admin            # create first ADMIN (env or interactive)
```

### Backup & restore

```bash
# backup
pg_dump "$DATABASE_URL" > backup-$(date +%F).sql
# restore
psql "$DATABASE_URL" < backup-2026-01-01.sql
```

With Docker: `docker compose exec db pg_dump -U cafe cafe > backup.sql`.
Schedule this daily (cron) in production and copy backups off-machine.

## Tests

```bash
pnpm test                  # unit tests (all workspaces, Vitest)
pnpm --filter @cafe/web test:e2e   # Playwright E2E (needs API+web+db running)
```

## Production build

```bash
pnpm build                                  # builds api (tsc) + web (vite)
# serve API:
cd apps/api && pnpm db:migrate:deploy && pnpm start
# serve the frontend build (apps/web/dist) with any static server / reverse proxy,
# proxying /api to the API server.
```

## Accessing from other computers / tablets (same network)

1. Run the API and web server on one machine (the "server").
2. Vite dev / a static file server must listen on `0.0.0.0` (Vite dev already does via `--host` config).
3. On other devices, browse to `http://<server-ip>:5173`. The dev proxy forwards
   `/api` to the API on the server, so all devices share one database.
4. For production: serve `apps/web/dist` behind a reverse proxy (nginx/Caddy)
   that also proxies `/api` → the Fastify server.

## Menu item images

Menu items support photos (JPEG/PNG/WebP, max 5 MB): upload them in
**Menu → edit item → image section** (Admin/Manager). Images are stored in
`apps/api/uploads/menu/` and served from `/api/uploads/menu/`. The seed script
bundles demo photos (`apps/api/prisma/seed-images/`) and assigns them to the 14
demonstration products automatically.

## Receipt & invoice printing

- Settings → **Receipt layout**: choose `thermal80` (80 mm thermal receipt) or `a4`.
- Printing uses the browser print dialog with dedicated print CSS (`@page`,
  `@media print`); only the receipt/invoice is printed.
- **80 mm thermal printer**: install the printer driver, in the print dialog
  select the thermal printer, paper width 80 mm, margins "None"/minimum,
  scale 100%.
- **A4 invoices**: select the A4 layout in Settings (or at print time), print
  with default A4 settings.
- "Save & Print" saves to the database first; "Reprint" on an invoice prints the
  same stored invoice without creating a duplicate.

## Security model

- Passwords hashed with Argon2id (`@node-rs/argon2`); never stored in plaintext.
- Sessions: DB-backed, HttpOnly + SameSite=Lax signed cookies; `Secure` in
  production; Origin checked on mutating requests (CSRF); no tokens in
  localStorage.
- Login endpoint rate-limited (10 req/min/IP).
- Roles: ADMIN (everything), MANAGER (operations, reports, void open invoices),
  CASHIER (POS, payments, printing). Enforced on every API route.
- Money: decimal arithmetic end-to-end (Prisma `Decimal(12,2)` + decimal.js);
  prices re-read from DB on save — client totals are never trusted.
- One OPEN invoice per room enforced by a partial unique index in PostgreSQL.
- Invoice numbers assigned from a DB counter inside the transaction (no duplicates
  under concurrency).
- Important actions (price changes, voids, payments, user/settings changes) are
  written to the audit log.

## Production deployment checklist

- [ ] `NODE_ENV=production`, strong random `SESSION_SECRET`, restrictive `CORS_ORIGIN`
- [ ] HTTPS via reverse proxy (nginx/Caddy) — cookies become `Secure` automatically
- [ ] Managed PostgreSQL or hardened local instance; least-privilege DB user
- [ ] `prisma migrate deploy` on release; tested backups (`pg_dump`) + restore drill
- [ ] Create admin via `pnpm seed:admin` with a strong password; deactivate demo data
- [ ] Firewall: only 80/443 exposed; API/db ports internal
- [ ] Log shipping/monitoring for the API process (e.g. journald, pino transport)
- [ ] Review Settings: cafe name/contacts, currency, timezone, tax/discount rules
