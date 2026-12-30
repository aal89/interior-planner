# Design patterns

The one agreed way to do each recurring thing in this repo, for humans and AI agents alike.

Read this before adding a router, a page, a data accessor, or a migration. Where the codebase
currently disagrees with a rule below, **the rule wins** — the known disagreements are listed in
[Refactor backlog](#refactor-backlog) so they can be cleaned up as those files are touched. Do not
"fix" surrounding code to match an old pattern just because it is what the file already does.

These conventions were set when the project was scaffolded. Keep this file up to date as the project
settles its own rules.

## Quick reference

| Concern | Rule |
| --- | --- |
| Router declaration | `export const xRouter = Router()` |
| Function style | `export const fn = () => {}` — both workspaces, components included |
| API responses | Always enveloped: `{ ok: true, data }` / `{ ok: false, message }` |
| Path param validation | `ok()` from `node:assert`; middleware maps it to 400 |
| Body validation | Explicit `typeof` guards returning 400 |
| Client HTTP | Always `http` from `lib/http.ts`, never bare `fetch` |
| Form errors | Inline `useState<string \| null>(null)` |
| Action errors | `toast.error()` |
| In-flight state | `loading`, always — not `saving`/`submitting`/`busy` |
| Timestamps at rest | Unix **seconds** (`nowSec()`) |
| Timestamps in memory | Milliseconds, durations and TTLs only |
| Booleans | Converted to real booleans **in the accessor** |
| Component files | `PascalCase.tsx` |
| Hooks, lib, `ui/` files | `kebab-case.ts` |
| Copy | `t.section.key` — except admin-only UI, which may hardcode English |
| New localStorage keys | `storageKey('name')` → `app_*` |
| Code for client and server | In `shared/` (no React, DOM or Node); see `shared/README.md` |
| MCP tools | `server/src/mcp/`: zod input schemas, errors as `isError` results the model can act on |

## Server

### Routers

One router per domain, declared and exported in a single statement. The router variable is the
export; no local alias, no default export.

```ts
// server/src/routers/things.ts
import { Router } from 'express';

export const thingsRouter = Router();

thingsRouter.get('/things', authMiddleware, (_req, res) => {
    return res.json({ ok: true, data: listThings() });
});
```

Register it in `server/src/routes.ts`. Order matters: `notFoundRouter` stays last.

Paths are written in full on each route (`'/admin/users/:id'`), not mounted under a prefix.
This is deliberate — one `grep` for the URL finds the handler.

### Auth

Apply middleware per route, never with `router.use(...)`. An endpoint's auth requirements should be
readable on the line that declares it, and a router-level `use` makes it far too easy to add a
public route to a protected router by accident.

```ts
adminRouter.get('/admin/users', authMiddleware, adminMiddleware, handler);
settingsRouter.get('/settings', authMiddleware, handler);
publicRouter.get('/public/features', handler); // no auth, and it is obvious
```

`authMiddleware` puts the JWT payload on `res.locals.user`; read it as
`res.locals.user as AuthUser`. `adminMiddleware` assumes `authMiddleware` ran first.

### Response envelope

Every JSON response is enveloped. Success carries `data`, failure carries `message`.

```ts
// success
return res.json({ ok: true, data: thing });
return res.status(201).json({ ok: true, data: created });

// no content
return res.status(204).send();

// failure
return res.status(400).json({ ok: false, message: 'subject is required' });
return res.status(403).json({ ok: false, message: 'Forbidden' });
```

`message` is for humans and is safe to show to the user — never put an exception string, a stack, or
a SQL error in it. The correlation ID is what ties a report back to the logs, and
`errorHandlerMiddleware` already attaches it on 500s.

Never use `{ ok: false, error }`. `error` and `message` meaning the same thing in different routes
is exactly the ambiguity the envelope exists to remove.

**The client wrapper must unwrap it.** `lib/http.ts` already returns its own
`{ ok, status, data }`, so an enveloped body would otherwise reach call sites as `res.data.data`.
When the envelope lands, `http.ts` reads the inner `data` on success and the `message` on failure,
so every call site keeps reading `res.data.token`. This is part of the same coordinated change —
the envelope is not done until the wrapper unwraps it.

### Validation

Two mechanisms, split by what is being validated.

**Path params** — `ok()` from `node:assert`. These are structural: a route matched `/:id`, so `id`
exists unless something is deeply wrong. `ok()` states the invariant without adding a branch to
every handler.

```ts
import { ok } from 'assert';

adminRouter.patch('/admin/users/:id', authMiddleware, adminMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    // ...
});
```

**Request bodies** — explicit guards that return 400. Bodies are attacker-controlled; each field
needs its own message so the client can tell the user what to fix.

```ts
const { subject, body } = req.body ?? {};

if (!subject || typeof subject !== 'string' || !subject.trim()) {
    return res.status(400).json({ ok: false, message: 'subject is required' });
}
if (subject.trim().length > 200) {
    return res.status(400).json({ ok: false, message: 'subject must be 200 characters or fewer' });
}
```

`errorHandlerMiddleware` maps `AssertionError` to **400**, not 500 — a failed `ok()` is a bad
request, not a server fault. Everything else is a 500 with the correlation ID.

### Errors and status codes

Return the response directly from the handler. `next(err)` is only for genuinely unexpected
failures — an upstream API dying, a query throwing — where a 500 is the right answer.

```ts
try {
    const result = await callUpstreamApi();
    return res.json({ ok: true, data: result });
} catch (err) {
    log().error({ err }, 'Upstream API call failed');
    return next(err);
}
```

Do **not** attach a status to an error and hope the middleware honours it. It does not:

```ts
// WRONG — the middleware ignores .status and sends 500
return next(Object.assign(new Error('Not found'), { status: 404 }));

// RIGHT
return res.status(404).json({ ok: false, message: 'Not found' });
```

### Data access

All SQL lives in `server/src/db/data/*`. Routers never contain a query. The parameterised `?` form
is the only accepted way to interpolate a value.

```ts
export const getUserById = (id: string): User | undefined =>
    getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) as User | undefined;
```

`db/data/` holds the SQLite accessors: synchronous, on the `bun:sqlite` handle from `getDb()`
(`db/sqlite.ts`), with timestamps as `integer` unix seconds.

An optional Postgres pool lives in `db/pool.ts` (`initDbPool()` runs at boot when
`PG_CONNECTION_STRING` is set; read with `getDbPool()`). Postgres accessors are **async** and use
the `sql` tagged template from `db/sql.ts`, which produces `$1`-style parameters. SQLite uses `?`
placeholders. Put Postgres accessors in `db/data/` too, one file per domain.

Booleans are converted **in the accessor**, so nothing above the data layer ever sees 0/1:

```ts
export type UserSettings = {
    notify_trade: boolean; // not number
};

// inside the accessor, once
notify_trade: row.notify_trade === 1,
```

Writes convert back at the same boundary. A router that writes `=== 1` or `? 1 : 0` is reaching
through the data layer.

### Timestamps

Unix **seconds** at rest — in every SQLite column and in every API payload. Milliseconds exist only
in memory, for durations, TTLs and deadlines.

```ts
// utils/time.ts
export const nowSec = () => Math.floor(Date.now() / 1000);

// storing / returning
created_at: nowSec()

// durations, TTLs, deadlines — ms, and never stored
const deadline = Date.now() + TimeInMs.Minute;
```

Never compare the two — a seconds value against a `Date.now()` fallback "works" by accident and
breaks the moment the comparison changes.

Use `TimeInMs` for any millisecond duration rather than writing arithmetic inline.

### Schema and migrations

`bun run migration:make <name>` in `server/`. Existing conventions, all consistent:

| Concern | Convention |
| --- | --- |
| Primary keys | `t.text('id').primary()` — a UUID string |
| Timestamps | `t.integer('created_at')` / `updated_at` — unix seconds |
| Booleans | `t.integer('flag').notNullable().defaultTo(0)` — 0/1 |
| Enums | `t.text('status')` + a comment listing the values |
| Site settings | a row in `site_settings`, seeded by the migration |

Every migration needs a real `down`. Add a comment when a seeded value encodes a decision:

```ts
// Seeded off: the new feature stays dark until an admin flips the switch on /dashboard/admin/settings.
export const up = async (knex: Knex): Promise<void> => {
    await knex('site_settings').insert({ key: 'my_feature_enabled', value: '0' });
};
```

Note that `getAllSiteSettings()` reads flags as `!== '0'`, so a **missing** row means enabled. If a
flag must default off, the migration has to write `'0'` explicitly.

Pending migrations run automatically at boot in every environment (a missing SQLite file is
created). Production runs a compiled binary that cannot list the migrations directory, so the
boot-time run in `app.ts` goes through `db/bundledMigrationSource.ts` and the static imports in
`db/migrations.generated.ts`. That manifest is regenerated by `bun start` and `bun run build`, so a
new migration needs nothing extra from you — but do not hand-edit the generated file, and do not rename or delete
an applied migration: its name is the key recorded in the `migrations` table, and the binary throws
on boot if the table names one it was not built with.

### Layers

| Folder | Holds | Rule |
| --- | --- | --- |
| `routers/` | HTTP handling | Validation, status codes, response shape. No SQL, no business logic |
| `db/data/` | Data accessors | SQL only. No HTTP, no domain rules |
| `services/` | Domain logic + external API clients | `backup.ts` (SQLite backup/restore) |
| `utils/` | Pure helpers | No I/O, no config reads beyond `config.get` |
| `middlewares/` | Express middleware | Cross-cutting concerns |
| `mail/` | Mail | `mailer.ts` sends, `templates/` renders |

New external API clients go in `services/`, one file per upstream, each outbound call wrapped in
`withSpan(..., SpanKind.CLIENT)`.

App identity (`APP_NAME`, `SERVICE_NAME`, `ALLOWED_LANGS`) lives in `server/src/constants.ts`.

### Config and logging

Every environment variable goes through `config.ts`. Required ones are asserted in `load()` so the
process dies at boot rather than at the first request. Read with dot notation:

```ts
config.get('smtp.host');
```

Never read `process.env` outside `config.ts`.

Logging is Pino via `log()`, which carries the request's correlation ID automatically. Structured
fields first, message second. `nonCorrelatedLogger()` is for boot and shutdown only, before a
request context exists. `noConsole` is a Biome error — `console.log` will fail the build.

```ts
log().error({ err, userId }, 'Failed to send welcome mail');
```

### Tracing

Bun cannot auto-instrument: `@opentelemetry/instrumentation` patches modules through CommonJS loader
hooks Bun does not implement, so there is no express, pg or fetch instrumentation to inherit. Every
span is created by hand through `trace.ts`, the tracing sibling of `metrics.ts` — never by importing
`@opentelemetry/api` directly.

The spans that already exist cover the common cases: the HTTP server span per request
(`middlewares/context.ts`, which also puts the correlation ID on it) and one per Postgres statement
(`db/pool.ts` patches `pool.query` once). New work that leaves the process needs its own:

```ts
await withSpan('payments POST', { 'url.full': url }, async (span) => { ... }, SpanKind.CLIENT);
```

Outside prod no provider is registered and the API hands back a no-op tracer, so the helpers cost
nothing and never need an environment check — the same bargain `metrics.ts` makes with its meter.

### MCP server

`server/src/mcp/` is a second way into the same data, for AI assistants. It is mounted at the root in
`app.ts`, before the app's CORS policy, because MCP clients call from other origins with OAuth bearer
tokens: `router.ts` (OAuth endpoints from the MCP SDK, `/mcp`), `oauthProvider.ts` (backed by
`db/data/oauth.ts`; tokens are stored as SHA-256 hashes), `server.ts` (the tools), `planEdits.ts`
(edit operations) and `planSummary.ts` (how `get_plan` describes a plan).

- The transport is stateless: a fresh `McpServer` per request, built for the token's user. Every
  tool goes through the same user-scoped accessors as the REST API.
- Tools speak in plan terms, not raw JSON: rooms, walls by id, compass directions, furniture types.
  Geometry comes from `shared/`, never re-implemented, so results match the editor.
- Mistakes the model can fix are returned as `isError` results that say what to do instead
  (`EditError` in `planEdits.ts`); an edit with any failing operation changes nothing.
- Plans carry a `revision`. `edit_plan` takes `base_revision`, and the editor's saves send theirs
  (`PATCH /api/plans/:id` with `base_revision`, 409 when stale); the editor polls
  `GET /api/plans/:id/revision` to pick up changes made elsewhere.
- No account management through MCP: profile, password and connections stay in the app.

## Client

### Components

Arrow-const, named export, one component per concern. No default exports except `App.tsx`.

```tsx
export const ThemeSelector = () => {
    const { t } = useLanguage();
    return <div>{/* ... */}</div>;
};
```

Props are typed inline for small components, or as a named `type` when reused:

```tsx
export const StatCard = ({ label, value }: { label: string; value: string }) => { /* ... */ };
```

### File naming

| Path | Case | Example |
| --- | --- | --- |
| `components/*.tsx` | PascalCase | `ThemeSelector.tsx` |
| `pages/*.tsx` | PascalCase | `Dashboard.tsx` |
| `context/*.tsx` | PascalCase | `ThemeContext.tsx` |
| `components/ui/*.tsx` | kebab-case | `alert-dialog.tsx` |
| `hooks/*.ts` | kebab-case | `use-mobile.ts` |
| `lib/*.ts` | kebab-case | `http.ts` |

`components/ui/` follows shadcn's own naming so `npx shadcn add` drops files in without a rename.
Do not hand-edit those files beyond what a component genuinely needs.

### Context providers

Every context follows the same four-part shape: a nullable context, a provider, a hook that throws
outside it, and a storage key if it persists.

```tsx
const ThemeContext = createContext<ThemeContextValue | null>(null);

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
    const [theme, setThemeState] = useState<Theme>(() => {
        const stored = localStorage.getItem(STORAGE_KEY); // lazy initialiser, not an effect
        return stored === 'light' || stored === 'dark' ? stored : 'system';
    });
    return <ThemeContext value={{ theme, setTheme }}>{children}</ThemeContext>;
};

export const useTheme = (): ThemeContextValue => {
    const ctx = useContext(ThemeContext);
    if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
    return ctx;
};
```

Note `<ThemeContext value={...}>` — React 19 shorthand, no `.Provider`. Persisted state reads
localStorage in a `useState` lazy initialiser so the first render is already correct.

Provider order in `App.tsx` is load-bearing: `BrowserRouter` outermost because the landing page's
address decides its language, then `ThemeProvider` so `Toaster` picks up the theme, `LanguageProvider`,
`TooltipProvider`, `AuthProvider`.

### HTTP

Always the `http` wrapper from `lib/http.ts`. Never bare `fetch`. The wrapper attaches the auth
token, `Accept-Language`, and the correlation ID, and syncs the correlation ID back from the
response — a bare `fetch` silently loses all four, which makes the request untraceable.

```tsx
const res = await http.post<{ token: string }>('/api/auth/login', { email, password });
if (res.ok) {
    login(res.data.token, res.data.user);
} else {
    setError(res.data.message ?? t.login.errorGeneric);
}
```

`res.ok` narrows the type: `res.data` is `T` on the success branch and `{ message?: string }` on the
failure branch. Always fall back to translated copy — `message` may be absent.

### Async state and errors

One name for in-flight state: **`loading`**. Not `saving`, `submitting`, or `busy`.

```tsx
const [loading, setLoading] = useState(true);  // reads that gate first render
const [loading, setLoading] = useState(false); // writes that disable a control
```

Errors have two presentations, chosen by what the user is doing:

**Form submissions** render inline, so the message survives while the user fixes the field:

```tsx
const [error, setError] = useState<string | null>(null);
{error && <p className="text-sm text-destructive">{error}</p>}
```

Always `useState<string | null>(null)` — not `''`, not a boolean.

**Actions on a list or row** (start, stop, delete, save a toggle) use a toast:

```tsx
if (res.ok) toast.success(t.settings.saveSuccess);
else toast.error(res.data.message ?? t.settings.saveError);
```

### Pages and search engines

A page in `App.tsx` must also be in `PAGE_ROUTES` (`shared/routes.ts`), or the server answers it with a 404.

A public page, one people should find in a search engine, needs more:

- its title and description in both languages under `seo` in `translations.ts`;
- a `writePage` in `client/scripts/prerender.tsx`, which writes its HTML at build time, and its file in
  `PRERENDERED` in `server/src/app.ts`;
- its tab title in `components/PageHead.tsx`, and its address in `SITEMAP_PATHS` (`server/src/routers/seo.ts`).

A content page (a guide such as `/plattegrond-tekenen`) needs only two of these: its addresses in `GUIDE_PATHS`
(`shared/routes.ts`) and its text in both languages in `client/src/i18n/guides.ts`. Routes, HTML, tab title, sitemap,
language switch and footer link follow from those. Its pictures go in `client/public/guides`. Write for the person
searching, with a real example, and claim only what the editor does.

The get started page (`/dashboard/get-started`) has its text in both languages in `client/src/i18n/get-started.ts` and
its screenshots, one per language, in `client/public/get-started`. Update both when the editor changes. The tour
(`components/EditorTour.tsx`) points at elements marked with `data-tour`; keep the marks when moving those.

Whatever is pre-rendered with its content runs once without a browser: no `window` or `localStorage` while
rendering, only in effects and handlers.

### Copy and i18n

All user-facing copy goes through `t` from `useLanguage()`, with keys in
`client/src/i18n/translations.ts`. `en` and `nl` must stay structurally identical — add to both, in
the same position, or the `typeof en` type will reject it.

```tsx
const { t } = useLanguage();
<h1>{t.landing.headline1}</h1>
```

**Exception:** admin-only UI (`/dashboard/admin`) may hardcode English. It is seen by one person and
translating it is pure overhead. This applies to `pages/Admin.tsx` and the `Admin*` files that belong to it only — everything a customer can
reach must be translated, including error and toast strings.

### Styling

TailwindCSS v4 with semantic tokens — `bg-background`, `text-muted-foreground`, `border-border`.
Never hardcode a colour that has a token, or it will break in one of the two themes.

The brand accents `#2dd4bf` and `#38bdf8` are the exception; they read correctly on both. Use `cn()`
from `lib/utils.ts` to merge conditional classes.

### localStorage

Keys are namespaced through `storageKey('name')` from `lib/app.ts`, which prefixes `app_`. `token`
and `x-correlation-id` are unprefixed by convention.

| Key | Holds |
| --- | --- |
| `token` | JWT |
| `x-correlation-id` | Last correlation ID |
| `app_lang` | `'en-US'` \| `'nl-NL'` |
| `app_theme` | `'light'` \| `'dark'`; absent means follow the OS |
| `app_theme_toggle` | Cached `theme_toggle_enabled` flag |
| `app_floor_plan` | The anonymous editor's plan (`FloorPlan` JSON from `lib/floor-plan.ts`), so visitors keep their work; a project can take it over after sign-up. Saved plans live on the server instead |
| `app_floor_plan_underlay` | The drawing under the plan (downscaled JPEG data URL plus its place, turn and visibility); kept out of undo history |
| `app_floor_plan_rotation` | Editor view rotation in quarter turns (0–3); turns the view only, not the plan |
| `app_floor_plan_sketch` | Pencil-style settings (JSON: on/off, thickness, grain, second pass, colour, rug wander, walls); a view preference, not part of the plan |
| `app_floor_plan_shadow` | Shadow settings (JSON: on/off, strength, softness, distance, direction, walls); a view preference, not part of the plan |
| `app_editor_tour_done` | `'1'` once the tour of the editor was finished or skipped in this browser; for accounts it is also `user_settings.editor_tour_done` |
| `app_cookie_consent` | `'granted'` \| `'denied'`: whether Google Ads may measure the visit; absent means not asked yet |
| `app_session_*` | Per-tab telemetry state (sessionStorage) |

`index.html` reads `app_theme` and `app_theme_toggle` in its inline pre-paint script — keep it in
sync if you change the prefix.

## Feature flags

Site-wide flags live in the `site_settings` table and are admin-toggleable. The full path, using
`theme_toggle_enabled` as the worked example:

1. **Migration** seeds the row — `'1'` or `'0'`, explicitly.
2. **`db/data/siteSettings.ts`** — add to the `SiteSettings` type and to `getAllSiteSettings()`,
   reading it as `map.x !== '0'`.
3. **`routers/admin.ts`** — destructure it in `PATCH /admin/settings` with a
   `typeof !== 'boolean'` → 400 guard.
4. **`components/AdminSiteSettings.tsx`** — add an `<Item variant="outline">` with a `<Switch>` to
   `SiteSettingsSection`.
5. **Expose it** — read it server-side with `getAllSiteSettings()`, or to the client through
   `GET /api/public/features` when unauthenticated UI needs it.

Because `getAllSiteSettings()` treats a missing row as enabled, a flag that must default off needs
the migration to write `'0'`. Never rely on the row's absence.

## Tooling

| Task | Command |
| --- | --- |
| Lint + format (applies fixes) | `bun run check` in `client/` or `server/` |
| Typecheck | `bun run typecheck` (in `client/` or `server/`, or at the root for both) |
| Build | `bun run build` — Vite output in `client/`, a compiled binary in `server/dist/` |
| New migration | `bun run migration:make <name>` (in `server/`) |
| Run migrations | `bun run migration:run` (in `server/`) |

Biome only — not ESLint or Prettier. 4-space indent, single quotes, semicolons, trailing commas,
120-column lines. `organizeImports` is off and import order is deliberately unregulated; do not
reorder imports in a file you are otherwise not changing.

`noExplicitAny` and `noConsole` are errors. When `any` is genuinely unavoidable, suppress it with a
reason:

```ts
// biome-ignore lint/suspicious/noExplicitAny: runtime sqlite binding values
const values: any[] = [];
```

## Testing

There is none. Both workspaces have `"test": "echo 'Testing not implemented yet'; exit 0"`, there is
no runner, and there are no test files.

Verify changes with:

```sh
cd client && bun run check && bun run build
cd server && bun run check && bun run build
```

`tsc` is the only automated safety net, which is worth remembering when changing anything it cannot
see: SQL strings, unit conversions, and behaviour behind a feature flag.

## Refactor backlog

Where the existing code still disagrees with this document. None is urgent; fix them as you touch these
files.

| Rule | Outstanding |
| --- | --- |
| Arrow-const functions | Many client components and contexts still use `export function` |
| Response envelope | `lib/http.ts` unwraps `{ ok: true, data }`, and `routers/projects.ts` follows the envelope. The older routers (auth, settings, admin, public/features) still send bare `{ message }` and unenveloped success bodies; move each to the envelope as you touch it, since call sites already read the unwrapped data |
| `nowSec()` helper | Lives in `server/src/utils/time.ts`; older code still inlines `Math.floor(Date.now() / 1000)` |
| Booleans in accessors | `User.banned` / `User.email_verified` are exposed as `number` |

Ordering note: when moving an older router to the envelope, check its call sites read the fields
`http.ts` now hands them (the inner `data`), and that error bodies carry `message`.
