# Keuangan Al-Ikhlas

Internal finance app for Yayasan Al-Ikhlas. Specification: [PRD.md](PRD.md). Decisions: [DECISIONS.md](DECISIONS.md).

## Requirements

Node.js 22 or newer, Docker Desktop, Microsoft Edge (screen tests).

## Development

```powershell
npm install
npm run setup
npm run dev
```

`npm run setup` starts Supabase, applies migrations, writes `.env.local` and `supabase/.env`, and adds test users.
Accounts are in [tests/db/test-users.js](tests/db/test-users.js). No mail is sent locally, codes are in the log:

```powershell
docker logs -f supabase_edge_runtime_AkuIkhlas
```

`npx supabase db reset` rebuilds the local database and deletes its data. Run `npm run setup` after it.

## Tests

| Command | Needs |
| --- | --- |
| `npm run lint` | |
| `npm run test:unit` | |
| `npm run test:db` | `npm run setup` |
| `npm run test:e2e` | `npm run setup`, `npm run build` |
| `npm run test:restore` | `npm run setup`. Wipes the local database and restores it from a backup |
| `$env:VOLUME=1; npx playwright test volume` | Same as `test:e2e`. Adds 100,000 transactions (NF-1), reset the database after it |

## Production

Local Supabase is for development only. Production uses Supabase Cloud, Vercel, Resend and GitHub Actions.

- Installation: [docs/PEMASANGAN.md](docs/PEMASANGAN.md)
- Backup and restore: [docs/PEMULIHAN.md](docs/PEMULIHAN.md)

Secret keys go to Supabase Edge Function secrets and GitHub Actions secrets, never to Vercel.

## Conventions

Code, file names, and comments are in English. Screen text, tables, columns, database functions, and routes
are in Indonesian, as named in the PRD.
