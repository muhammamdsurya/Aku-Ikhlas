# Keuangan Al-Ikhlas

Internal finance app for Yayasan Al-Ikhlas. Specification: [PRD.md](PRD.md). Decisions: [DECISIONS.md](DECISIONS.md).

## Requirements

Node.js 22 or newer, Docker Desktop, Microsoft Edge (screen tests).

## Development

```powershell
npm install
npx supabase start
npm run dev
```

`npx supabase db reset` rebuilds the local database from `supabase/migrations` and `supabase/seed.sql`.
It deletes all local data.

## Tests

| Command | Needs |
| --- | --- |
| `npm run lint` | |
| `npm run test:db` | `npx supabase start` |
| `npm run test:e2e` | `npm run build` |

## Production

Local Supabase is for development only. Production uses Supabase Cloud.

- Vercel: set the values in `.env.example`.
- Secret keys go to Supabase Edge Function secrets, never to Vercel.

## Conventions

Code, file names, and comments are in English. Screen text, tables, columns, database functions, and routes
are in Indonesian, as named in the PRD.
