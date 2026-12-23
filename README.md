# ERP Personnel

Internal work tracker for a development team: projects, tasks and subtasks,
blockers, workload, calendar, announcements, notifications, an audit log and an
Excel work report.

| Role | Can see |
|---|---|
| Admin | Everything; manages accounts and settings |
| Sub-Admin | Their own team |
| Employee | Their own work |

There is no public sign-up. An Admin invites people.

## Layout

| Path | What it is |
|---|---|
| `packages/api` | NestJS API (Prisma, PostgreSQL, cookie sessions) |
| `packages/web` | React + Vite + Tailwind web app |
| `packages/shared` | Types and validation used by both |
| `prisma` | Database schema and migrations |

## Run it locally

You need Node 22 or newer and PostgreSQL.

```sh
cp .env.example .env        # then set DATABASE_URL
npm ci
npx prisma generate
npx prisma migrate deploy   # creates the tables
npm run build               # the API needs the shared package built
node scripts/create-admin.js you@example.com
npm run dev
```

The web app is on http://localhost:5173 and the API on http://localhost:4000.
`create-admin.js` prints a temporary password; you are asked to replace it on
first sign-in.

## Checks

```sh
npm test
npm run lint    # type check
npm run build
```

## Deploy (Render)

`render.yaml` describes one web service that serves both the API and the web
app. It runs the database migrations each time it starts.

1. Create a PostgreSQL database.
2. In Render, create a Blueprint from this repository.
3. Set the environment variables below.
4. In the service shell run `node scripts/create-admin.js you@example.com`.

| Variable | Needed | Meaning |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `APP_URL` | yes | Public address, used in email links |
| `CORS_ORIGIN` | yes | Same as `APP_URL` |
| `RESEND_API_KEY` or `BREVO_API_KEY` or `SMTP_*` | yes, for email | Without one, invite and reset emails fail in production |
| `SMTP_FROM` | with email | Sender address |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | no | Browser push; make keys with `npx web-push generate-vapid-keys` |

## Good to know

- Task attachments are stored in the database (5 MB per file, 20 per task).
- Due dates are calendar dates. "Today" and "overdue" follow the organisation's
  time zone, set in Settings (default `Asia/Kolkata`).
- Sessions last 24 hours, and a new sign-in ends the previous one.
