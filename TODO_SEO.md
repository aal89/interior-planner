# SEO to-do

Goal: let people find InterieurPlanner in search engines and AI search, in Dutch first and English second.

## Why (how the live site was on 23 December 2026, before this work)

- Search engines only see an English page titled "InterieurPlanner". Dutch is chosen from `localStorage`
  (`client/src/context/LanguageContext.tsx`) and has no URL of its own.
- The HTML is an empty shell: no text, description, canonical or social preview tags.
- Unknown URLs, `/sitemap.xml` included, answer 200 with the app's HTML (the fallback in `server/src/app.ts`).
- `interieurplanner.com` and `www.interieurplanner.com` both answer 200: duplicate sites.
- `robots.txt` (`ROBOTS_TXT` in `server/src/app.ts`) lets in only Google, Bing and DuckDuckGo.
- Files are sent uncompressed and with `max-age=0`; the main script is 1.2 MB.

## Decisions (26 December 2026)

- The main address is `https://interieurplanner.com`, without `www`.
- Dutch, the primary market, is at `/` and also at `/nl/`; English is at `/en/`. `/` and `/nl/` are the same page,
  so both name `/` as their canonical address.
- AI crawlers are welcome, for search as well as training: OpenAI's and Anthropic's.

## 1. Basics

- [x] nginx: redirect `www` to `https://interieurplanner.com`, the main address (decided 26 December 2026, so AI
      connectors and logins there keep working). The config lives outside this repo; Alex deploys it. `www`
      keeps answering `/api/`, `/mcp`, the OAuth endpoints and `/.well-known/`, for connectors added there
- [x] Deploy `ci/site.hcl` (`PUBLIC_URL` and telemetry) and `ci/cron.yml` with the bare domain. Telemetry went to
      `www/otel/`, which nginx does not route to the collector: check that it arrives afterwards
- [x] nginx: turn on compression
- [x] App: long caching for `/assets` only. Fix the 404s first or together with this: a missing asset now
      answers 200 with HTML, which must never be cached for long
- [x] App: a real 404 for unknown URLs; app routes such as `/plans/:id` and `/view/:token` must keep working
- [x] App: add `/sitemap.xml` and link it from `robots.txt`
- [x] Shrink the three images in `client/public/landing` (250 to 320 KB each)
- [x] Update `robots.txt` for AI search and link previews

## 2. Dutch and English pages

- [x] Give each language its own URL: `/` and `/nl/` Dutch, `/en/` English. New pages go in `PAGE_ROUTES`
      (`shared/routes.ts`) and `SITEMAP_PATHS` (`server/src/routers/seo.ts`)
- [x] Make the language switch go to the other URL, and set `<html lang>` correctly
- [x] Pre-render both landing pages at build time (no move to Next.js needed)
- [x] Give each its own title, description, canonical, `hreflang` and social preview tags
- [x] Make a social preview image
- [x] Rewrite the main heading and intro to mention "plattegrond" and "interieur"
- [x] Add basic structured data, without star ratings (those need genuine reviews)
- [x] Set titles for `/editor`, `/login` and `/signup`, and decide which should be indexed: all three may be, only
      `/editor` is in the sitemap
- [x] Test: status codes, page HTML, both languages, and logged-in use

## 3. New content pages, in both languages

How to add one: "Pages and search engines" in `DESIGN_PATTERNS.md`.

Each with real examples and a link to the demo. No thin, near-identical keyword pages.

- [x] Plattegrond tekenen: `/plattegrond-tekenen` and `/en/draw-floor-plan`
- [x] Kamer inrichten in 3D: `/kamer-inrichten-in-3d` and `/en/design-room-in-3d`
- [x] Bouwtekening of makelaarsplattegrond importeren: `/plattegrond-importeren` and `/en/import-floor-plan`
- [x] For interior designers: client presentations: `/interieurontwerp-presenteren` and
      `/en/interior-design-presentation`
- [x] Floor plans with Claude and ChatGPT: `/plattegrond-maken-met-ai` and `/en/ai-floor-plan`
- [x] Link each from a fitting place on the landing page (the footer and sitemap follow by themselves)

### Importer bugs found while making the import page

Visitors of `/plattegrond-importeren` try the importer with their own drawing, so these matter for that page. All in
`client/src/lib/floor-plan-import.ts`, found with a drawn test apartment on 26 December 2026:

- [ ] Doors drawn as a bare gap, without thin frame lines in the wall, are not found, even with a leaf and swing arc:
      `walkFramed` only bridges framed gaps. The wall is then cut in two as well
- [ ] With white room floors, doors between rooms become windows: `facesOutside` takes white for outside
- [ ] A door leaf as wide as its opening is probably missed (seen together with the white floors, not tested apart):
      `classifySpans` allows the swing only 3 px past the opening
- [ ] An open doorway is imported as a hinged door
- [ ] When fixed, update the tips and step 3 of `importFloorPlan` in `client/src/i18n/guides.ts`

### Before the AI page goes live

- [x] The connector's `get_3d_picture` took the live site down on 26 December 2026: it used far more than the 128 MB
      the server had. It now draws in strips, one picture at a time, and lets other requests through meanwhile
- [ ] After deploying: ask for one 3D picture on the live site at a quiet moment, and check that the site stays up

## 4. Outside the code (Alex)

- [x] Check in admin whether the Dutch-only IP restriction is on: it is (26 December 2026). The search engines and
      AI crawlers get through it; foreign visitors and most link previews do not
- [x] Set up Search Console and submit the sitemap (26 December 2026)
- [ ] Set up Bing Webmaster Tools and submit the sitemap. Verify by DNS record: the IP restriction may block the
      check of a file or tag on the site

## Skip

- `llms.txt` for Google: Google says it ignores it.
