# SEO to-do

Goal: let people find InterieurPlanner in search engines and AI search, in Dutch first and English second.

## Why (checked on the live site, 23 December 2026)

- Search engines only see an English page titled "InterieurPlanner". Dutch is chosen from `localStorage`
  (`client/src/context/LanguageContext.tsx`) and has no URL of its own.
- The HTML is an empty shell: no text, description, canonical or social preview tags.
- Unknown URLs, `/sitemap.xml` included, answer 200 with the app's HTML (the fallback in `server/src/app.ts`).
- `interieurplanner.com` and `www.interieurplanner.com` both answer 200: duplicate sites.
- `robots.txt` (`ROBOTS_TXT` in `server/src/app.ts`) lets in only Google, Bing and DuckDuckGo.
- Files are sent uncompressed and with `max-age=0`; the main script is 1.2 MB.

## Open questions

- [ ] Dutch at `/` and English at `/en/`? Proposed: yes. Not confirmed yet.
- [ ] Allow AI search (`OAI-SearchBot`, `Claude-SearchBot`) and keep blocking training (`GPTBot`, `ClaudeBot`)?
      Proposed: yes. Not confirmed yet.

## 1. Basics

- [x] nginx: redirect `www` to `https://interieurplanner.com`, the main address (decided 26 December 2026, so AI
      connectors and logins there keep working). The config lives outside this repo; Alex deploys it. `www`
      keeps answering `/api/`, `/mcp`, the OAuth endpoints and `/.well-known/`, for connectors added there
- [ ] Deploy `ci/site.hcl` (`PUBLIC_URL` and telemetry) and `ci/cron.yml` with the bare domain. Telemetry went to
      `www/otel/`, which nginx does not route to the collector: check that it arrives afterwards
- [x] nginx: turn on compression
- [ ] App: long caching for `/assets` only. Fix the 404s first or together with this: a missing asset now
      answers 200 with HTML, which must never be cached for long
- [ ] App: a real 404 for unknown URLs; app routes such as `/plans/:id` and `/view/:token` must keep working
- [ ] App: add `/sitemap.xml` and link it from `robots.txt`
- [ ] Shrink the three images in `client/public/landing` (250 to 320 KB each)
- [ ] Update `robots.txt` for AI search and link previews (depends on the open question)

## 2. Dutch and English pages

- [ ] Give each language its own URL (depends on the open question)
- [ ] Make the language switch go to the other URL, and set `<html lang>` correctly
- [ ] Pre-render both landing pages at build time (no move to Next.js needed)
- [ ] Give each its own title, description, canonical, `hreflang` and social preview tags
- [ ] Make a social preview image
- [ ] Rewrite the main heading and intro to mention "plattegrond" and "interieur"
- [ ] Add basic structured data, without star ratings (those need genuine reviews)
- [ ] Set titles for `/editor`, `/login` and `/signup`, and decide which should be indexed
- [ ] Test: status codes, page HTML, both languages, and logged-in use

## 3. New content pages, in both languages

Each with real examples and a link to the demo. No thin, near-identical keyword pages.

- [ ] Plattegrond tekenen
- [ ] Kamer inrichten in 3D
- [ ] Bouwtekening of makelaarsplattegrond importeren
- [ ] For interior designers: client presentations
- [ ] Floor plans with Claude and ChatGPT
- [ ] Link them from the landing page and footer, and add them to the sitemap

## 4. Outside the code (Alex)

- [ ] Check in admin whether the Dutch-only IP restriction is on. If so, AI search crawlers need an exception
      (`CRAWLER_SOURCES` in `server/src/services/ipAccess.ts`), and foreign visitors stay blocked
- [ ] Set up Search Console and Bing Webmaster Tools, then submit the sitemap once it is live
- [ ] Pitch id.nl, Consumentenbond and similar sites
- [ ] Submit the connector to MCP directories

## Skip

- `llms.txt` for Google: Google says it ignores it.
