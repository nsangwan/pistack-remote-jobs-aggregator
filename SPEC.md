# PiStack Remote Tech & Startup Jobs Aggregator API (`remote-jobs-aggregator`)

## 1. Goal & Value Proposition
Build a fast, zero-proxy, zero-CAPTCHA Apify Pay-Per-Event (PPE) Actor in TypeScript (Node 22, 256 MB RAM) that aggregates remote tech, engineering, product, and startup job listings from **6 official public JSON/RSS job APIs** into one clean, deduplicated, salary-normalized dataset.

- **Slug (`actor.json` `name`):** `remote-jobs-aggregator`
- **Title (`actor.json` `title`, ≤ 63 chars):** `Remote Tech & Startup Jobs Aggregator API` (41 chars)
- **Pricing (PPE):**
  - Default start event (automatic by Apify platform — do NOT call `Actor.charge` for start): `apify-actor-start` (`$0.001`)
  - Primary custom event (charged by Actor code): `job-extracted` (`$0.001` = `$1.00 / 1,000` jobs; Store discounts down to `$0.70/1k`)

## 2. Public Zero-CAPTCHA Sources (Adapter Architecture)
Implement clean, isolated source adapters (each resilient to individual source downtime — log error into `SUMMARY.sourceErrors` without failing other sources):
1. **`remoteok`**: `https://remoteok.com/api` (JSON array; first element is legal/metadata header — skip it!)
2. **`remotive`**: `https://remotive.com/api/remote-jobs` (supports `category` & `search` query params)
3. **`arbeitnow`**: `https://www.arbeitnow.com/api/job-board-api` (paginated JSON with `links.next`)
4. **`jobicy`**: `https://jobicy.com/api/v2/remote-jobs?count=50` (public JSON v2 API, supports `tag`, `geo`, `industry`)
5. **`himalayas`**: `https://himalayas.app/jobs/api?limit=20&offset=0` (paginated public JSON API)
6. **`weworkremotely`**: Public RSS feeds (`https://weworkremotely.com/remote-jobs.rss`)
7. **`hn_hiring`** (optional, included in default or toggleable): Latest Hacker News "Ask HN: Who is hiring?" monthly thread via `https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=1` + comments (`tags=comment,story_<id>`), parsed into company/title/location/remote/url/description!

## 3. Input Schema (`.actor/input_schema.json`)
- `sources`: array of enum `["remoteok", "remotive", "arbeitnow", "jobicy", "himalayas", "weworkremotely", "hn_hiring"]`, default `["remoteok", "remotive", "arbeitnow", "jobicy", "himalayas", "weworkremotely"]`
- `keywords`: string array (case-insensitive match across title, tags, company, description), default `[]`
- `excludeKeywords`: string array, default `[]`
- `locations`: string array (substring match on candidate location / remote eligibility, e.g. `["Worldwide", "USA", "Europe"]`), default `[]`
- `categories`: string array (e.g. `["engineering", "product", "design", "ai"]`), default `[]`
- `minSalaryUsd`: optional integer (filter jobs with parsed annualized USD max salary ≥ value; keep jobs without salary unless `requireSalary: true`)
- `requireSalary`: boolean, default `false`
- `postedWithinDays`: optional integer (e.g. `7`, `30`), default `30`
- `maxJobs`: integer (1–10000), default `200`
- `includeDescriptionText`: boolean, default `true`
- `deduplicate`: boolean, default `true` (deduplicate across boards by normalized `company + title` or canonical apply URL)

## 4. Normalized Dataset Output Schema
`id`, `source`, `sourceJobId`, `title`, `company`, `companyLogo`, `location`, `isRemote`, `jobType`, `category`, `tags`, `salaryRaw`, `salaryMinUsd`, `salaryMaxUsd`, `salaryCurrency`, `url`, `applyUrl`, `postedAt`, `descriptionText`, `scrapedAt`.

## 5. Pay-Per-Event Charging & Spending Limit Compliance
- Never call `Actor.charge` for start events (`apify-actor-start` is automatic).
- Charge `Actor.charge({ eventName: 'job-extracted', count })` per emitted job, respecting `eventChargeLimitReached`.
- Write `SUMMARY` JSON to default Key-Value Store (`{ sourcesQueried, perSourceCounts, sourceErrors, jobsExtracted, duplicatesSkipped, chargeLimitReached, durationMs }`).

## 6. Verification Requirements
- `npm test` (Vitest): every adapter parser (fixture tests), salary normalization (`$120k-$150k`, `EUR 80,000`, hourly/monthly), HN Who's Hiring comment parser, cross-source deduplication, keyword/date/salary filters, PPE spending limit cutoff.
- `npm run build`: clean TypeScript compile on Node 22.
- `npm run smoke`: live run across all enabled sources verifying live jobs are returned and normalized with `0` crashes.
- `Dockerfile` on `apify/actor-node:22`; build and verify container runs cleanly.
- Store-ready `README.md` with source table, pricing (`$1.00/1k` jobs), MCP/AI agent examples, and sample JSON output.
