# InterieurPlanner

InterieurPlanner is a web app for planning room layouts and interiors. It is built on a
full-stack foundation where the boring parts (auth, admin, i18n, mail, observability) are already
done, so work can focus on the planner itself.

**InterieurPlanner** is the public name: the one users see in the app, mails, the page title and the
AI connector. Everything technical (the repo, folders, packages, binary, Docker image, service name,
MCP server name) stays `interior-planner`.

- **Client**: Vite + React 19 (React Compiler), React Router 7, TailwindCSS v4, shadcn/ui (Base UI),
  Hugeicons, Sonner toasts, Recharts. Has light/dark/system theming and English/Dutch i18n.
- **Server**: Bun + Express 5, SQLite through `bun:sqlite` with Knex migrations, an optional
  Postgres pool, JWT auth with bcrypt, Nodemailer, Pino logging, and OpenTelemetry traces, metrics
  and logs over OTLP.
- **Tooling**: Biome (lint + format), TypeScript strict mode, Husky, a Dockerfile, and example
  Concourse/Nomad deployment templates.

## What's included

| Area | Features |
| --- | --- |
| Floor plan editor | Top-down 2D editor at `/plans/:id` for plans saved in an account (autosaved to the server, including their view styles and presentation sheet), and a demo at `/editor`: a finished plan (`client/public/demo/plan.json`) anyone can change without an account, kept in that browser only, with a reset button: walls (snapping to end points, walls, a 10 cm grid; Shift for 45°), open edges (a dashed boundary without a wall, for canopies, terraces and open-plan rooms, that closes off an area for a floor and a name); doors and windows cut into walls (doors with swing side and hinge), stairs (straight, or winding with a quarter turn at either end); wall labels show inner lengths per room; the view turns in 90° steps (for upright drawings on a landscape screen), and a centre button (also used on leaving the 3D view) puts the drawing back in the middle; a furniture library (living, dining, kitchen, bedroom, bathroom, office, rugs, decor; click or drag to place, wall-standing items turn to face the room and line up against walls and each other, optionally drawn in a pencil style with its own settings drawer: thickness, grain, second pass, pencil colour, freehand rugs, walls in pencil; and drop shadows with strength, softness, distance and direction); a paint tool that colours the floor enclosed by walls, plain or as planks, parquet, tiles, checker or terrazzo (it follows the room when walls move), and colours furniture too; hand-drawn pencil notes (a curvy pointer line with handwritten text at its end) to show a customer what they are looking at; a presentation sheet on A3 (the plan, a 3D view (the 3D view's opening overview, or one picked there with its camera button, also while walking) and the item list) to print or save as PDF; drag to edit, an inspector per element, undo/redo, saved to localStorage |
| Drawing import | Turns an image of a floor plan (solid black walls, as in estate agent drawings) into walls, doors and windows, entirely in the browser; scale from a two-point measurement; the drawing stays as a faded background to check against |
| Tour and Get started | A tour of the editor in six popovers that opens once per account (once per browser in the demo), and again from More, Tour. `/dashboard/get-started` explains everything with screenshots, with a tutorial for connecting an AI assistant. The AI button in the editor's toolbar says what an assistant can do and leads to Settings to connect one |
| Auth | Signup, login, email verification, forgot/reset password, change password, delete account, ban/unban |
| Landing page | `/` and `/nl/` in Dutch, `/en/` in English: what the tool is, with sign-up and see-the-demo calls to action. It shows the editor (`client/public/landing/editor.webp`, the demo plan with notes), the plan close up (`plan.webp`) and the same house in the 3D view with its walls low, in its garden (`room-3d.webp`), and presents working from Claude and ChatGPT as an integration |
| Projects | Logged-in users keep plans in projects (folders they create, rename and delete) at `/dashboard`; a project can take over the demo as the visitor changed it in this browser. API: `/api/projects`, `/api/projects/:id/plans`, `/api/plans/:id`, all scoped to the owner |
| Studio | `/dashboard/studio`: the shared library of furniture people made. New pieces come from the user's own AI assistant through the MCP tools `create_furniture` and `update_furniture` (from a photo or description shared in the chat), so the server needs no AI key. A piece is drawn in a finish (wood, bouclé, marble, … in `shared/materials.ts`): a seamless SVG texture in its colour and accent colour; the page explains how when no assistant is connected, and picks up new pieces as they are made. Each piece keeps its source (a product link, or words such as brand and article number), shown as a link on its card, so the original can be found again to buy it. Makers can correct or remove their pieces here. Pieces appear in the editor's furniture library |
| Support | `/dashboard/support`: users open tickets and talk with the admins on the site, since the site's mail address takes no replies. Admins answer from the Support tab of the Admin pages (`/dashboard/admin/support`). An answer sends the user a mail with a link, once until they open the ticket and only to a verified address; a user's message reopens a closed ticket. The menu counts unread replies and, for admins, tickets that need one |
| MCP server | `/mcp` lets AI assistants (Claude, as a custom connector) manage projects and plans, edit plans with plan-level operations (rooms, doors, furniture against walls, floors, notes) and make and correct Studio furniture. Assistants can look at their work: `get_plan_picture` draws a plan from above (doors with swings, numbered furniture) and `get_3d_picture` its 3D view (from outside, from above, standing in a room), both on the server. An architect's drawing (PDF, PNG or JPEG) can be sent through a one-time link and laid to scale under a plan (`get_drawing_upload_link`, `get_drawing`, `place_drawing`; in the editor: More, Drawing underneath). Plan results carry checks for windows blocked by furniture and doors that hit it. Users connect through OAuth (`/authorize`, `/token`, `/register`, with a consent page at `/oauth/consent`) and see and disconnect assistants in Settings. An open editor picks up changes made this way |
| Pages | Landing, editor, auth pages, dashboard shell with sidebar (projects, settings, admin), saved-plan editor |
| Admin | A page per section under `/dashboard/admin`, with tabs: support tickets, user management (role, name, language, ban, delete), site feature flags, a firewall (recent visits, an allow and a block list, Dutch visitors only), SQLite backup/restore/upload/download |
| Site flags | Registration on/off with a custom message, theme toggle on/off |
| Mail | Branded HTML + text templates (registration, verification, password reset, support reply) with a dev preview at `/dev/mail` |
| Cron | `POST /api/cron/run` (bearer secret) with a pluggable task list, plus backup endpoints |
| Observability | Correlation IDs on every request and log line, manual spans, HTTP/page-view/session/auth metrics, CPU and memory use |
| Telemetry | Anonymous SPA page views and session length via `/api/telemetry/*` |
| Google Ads | The Google Ads tag (`client/src/lib/ads.ts`), loaded only after a visitor accepts it in the banner on the landing and content pages; the footer has a link to change that choice |
| Privacy page | `/privacy` and `/en/privacy`: what is kept about people, why and for how long (`client/src/i18n/privacy.ts`); update it when that changes. Who is responsible is `PRIVACY_CONTACT` in `client/src/lib/app.ts` |

## Quick start

Requires [Bun](https://bun.sh) ≥ 1.4.

```sh
bun run bootstrap                       # install root, client and server dependencies
cp server/.env.example server/.env      # then set JWT_SECRET (openssl rand -hex 32)

# in two terminals
cd server && bun start                  # API on http://localhost:8080 (runs migrations on boot)
cd client && bun start                  # app on http://localhost:5173 (proxies /api and /dev)
```

Sign up in the app, then set `ADMIN_USER=<your email>` in `server/.env` and restart the server to
promote that account to admin. When `SMTP_HOST` is empty, mails are logged to the server console
instead of being sent, so the verification and reset links show up there.

Dev-only helpers (not mounted when `DEPLOYMENT_ENV=prod`):

- `http://localhost:8080/dev/mail`: preview every mail template and send test mails
- `http://localhost:8080/dev/cron`: trigger the cron tasks without the secret

## Still to do

The public name lives in `APP_NAME` in `server/src/constants.ts` and `client/src/lib/app.ts`, and
in `<title>` in `client/index.html`; the client's translations and the MCP instructions spell it out
too. The technical name is `SERVICE_NAME` and the `name` fields in the three `package.json` files.

1. Replace the placeholder logo in `server/src/mail/templates/layout.ts` with the brand mark (the
   one in `client/src/components/AppLogo.tsx` and `client/public/favicon.svg`).
2. Fill in or delete the deployment templates in `ci/`.

Read [DESIGN_PATTERNS.md](DESIGN_PATTERNS.md) before adding routers, pages, accessors or
migrations. It is the agreed way to do each recurring thing in this repo.

## Project layout

```
client/                  Vite + React SPA
  src/components/        App components (PascalCase); ui/ holds shadcn components (kebab-case)
  src/context/           Auth, language and theme providers
  scripts/prerender.tsx  Writes the public pages as complete HTML after the build, for search engines
  src/i18n/              Translations (en + nl, structurally identical)
  src/lib/               http wrapper, telemetry, app identity, utils
  src/pages/             One file per route
server/                  Bun + Express API (also serves the built client from public/)
  src/routers/           One router per domain, registered in routes.ts
  src/db/                SQLite handle, Knex adapter, migrations, data accessors (db/data/)
  src/mail/              Mailer and templates
  src/middlewares/       Auth, request context/tracing, error handler
  src/services/          Domain logic and external clients (backup.ts)
  src/utils/             Pure helpers (crypto, object paths, route templates)
shared/                  Plan geometry, furniture catalogue and rooms, used by both the client
                         (as @shared/…) and the server's MCP tools (see shared/README.md)
server/src/mcp/          MCP server: tools, plan edit operations, OAuth provider and /mcp router
ci/                      Dockerfile and example Concourse/Nomad/compose files
```

## Scripts

Root:

| Command | Does |
| --- | --- |
| `bun run bootstrap` | Install all dependencies (frozen lockfiles) |
| `bun run check` / `check:ci` | Biome lint + format (apply / verify) |
| `bun run typecheck` | Typecheck server and client |
| `bun run build` | Build client (`client/dist`) and server binary (`server/dist/interior-planner`) |
| `bun run build:ci` | Same, with a linux-x64 server binary for the Docker image |

`server/`: `start`, `build`, `typecheck`, `check`, `migration:make <name>`, `migration:run`.
`client/`: `start`, `build`, `preview`, `typecheck`, `check`.

## Configuration

All server configuration comes from environment variables, read only in `server/src/config.ts`.
See [`server/.env.example`](server/.env.example) for the full list. Only `DEPLOYMENT_ENV` and
`JWT_SECRET` are needed locally. In `prod` the three `OTEL_EXPORTER_OTLP_*_ENDPOINT` variables and
`CRON_SECRET` are required too.

## Production

`bun run build:ci` produces `client/dist` and a self-contained `server/dist/interior-planner-linux-x64`.
`ci/Dockerfile` packages both into a slim Debian image. Mount a persistent volume at `/data` and
point `SQLITE_PATH` at it (for example `/data/app.sqlite3`). Migrations run on boot.
High-quality 3D models of Studio furniture are GLB files kept beside the database (`/data/models`,
or `MODELS_PATH`); back that folder up along with the database.
