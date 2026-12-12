# PiStack Remote Tech & Startup Jobs Aggregator API

Collect remote tech and startup jobs from six public JSON and RSS feeds, with an optional Hacker News source. Each run returns one dataset with consistent fields, deduplicated listings, and estimated annual salaries in USD. The Actor uses direct HTTP requests without browser automation or proxies.

## Sources

| Input value | Feed | Default |
| --- | --- | --- |
| `remoteok` | [Remote OK JSON API](https://remoteok.com/api) | Yes |
| `remotive` | [Remotive public remote jobs API](https://remotive.com/api-documentation) | Yes |
| `arbeitnow` | [Arbeitnow job board API](https://www.arbeitnow.com/api/job-board-api) | Yes |
| `jobicy` | [Jobicy remote jobs API](https://jobicy.com/jobs-rss-feed) | Yes |
| `himalayas` | [Himalayas remote jobs API](https://himalayas.app/api) | Yes |
| `weworkremotely` | [We Work Remotely RSS](https://weworkremotely.com/remote-jobs.rss) | Yes |
| `hn_hiring` | [Hacker News Who is hiring? via Algolia](https://hn.algolia.com/) | Optional |

When displaying listings, credit the named source and link to the original listing in `url`. Remotive's feed is delayed by 24 hours. Follow its attribution, redistribution, and request-frequency terms when scheduling runs or displaying results. [Remotive API terms](https://remotive.com/api-documentation)

## Search inputs

| Field | Default | Behavior |
| --- | --- | --- |
| `sources` | The first six sources above | The Actor cycles through the selected feeds. |
| `keywords` | `[]` | Keep jobs matching any term in the title, tags, company, or description. |
| `excludeKeywords` | `[]` | Exclude jobs matching any term in those same fields. |
| `locations` | `[]` | Match any substring of the source's remote eligibility text. Add `Worldwide` as a separate term to include explicitly worldwide jobs. |
| `categories` | `[]` | Match any category or role term in the source category, title, or tags. |
| `minSalaryUsd` | Unset | Keep jobs whose estimated annual maximum is at least this value. Jobs with unknown pay are kept unless `requireSalary` is enabled. |
| `requireSalary` | `false` | Require a salary that can be normalized to USD. |
| `postedWithinDays` | `30` | Keep jobs with a known publication date within the last N days. |
| `maxJobs` | `200` | Limit total output across all feeds. Allowed range is 1–10,000. |
| `includeDescriptionText` | `true` | Include plain-text descriptions. Keyword filters still use the description when this is off. |
| `deduplicate` | `true` | Keep the first match by normalized company and title or canonical application URL. |

Text matching is case-insensitive. Search coverage depends on the listings available in each public feed. Hacker News results come from remote, top-level postings with identifiable roles in the latest monthly thread, so unusual comment formats can be skipped.

## Pricing

| Event | Price |
| --- | ---: |
| Run start, automatically billed by Apify | $0.001 |
| Each dataset job | $0.001, or **$1.00 per 1,000 jobs** |

Apify Store discounts can lower the item price to $0.70 per 1,000 jobs. A run that emits 200 jobs at the base rate costs $0.201 including the start. Set **Maximum cost per run** in Apify to cap total spend. The Actor ends collection when the budget can no longer cover another job.

For publishing, choose **Pay per event** in Apify Console. Set `apify-actor-start` to $0.001 and make `job-extracted` the primary event at $0.001. Disable the automatic `apify-default-dataset-item` event or leave its price at zero. The Actor definition supplies the schemas and memory settings. Apify Console supplies the prices. [Apify monetization setup](https://docs.apify.com/actors/monetize/set-up-monetization)

## API example

Set `APIFY_ACTOR_OWNER` to the account that publishes the Actor and supply an Apify API token through `APIFY_TOKEN`.

```bash
curl --fail-with-body \
  -X POST "https://api.apify.com/v2/acts/${APIFY_ACTOR_OWNER}~remote-jobs-aggregator/run-sync-get-dataset-items?maxTotalChargeUsd=0.051" \
  -H "Authorization: Bearer ${APIFY_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{
    "keywords": ["TypeScript", "Node.js"],
    "excludeKeywords": ["intern"],
    "locations": ["Worldwide", "USA", "Europe"],
    "maxJobs": 50,
    "includeDescriptionText": false
  }'
```

## MCP and AI agent example

Connect an MCP client to the [Apify MCP server](https://docs.apify.com/mcp) and select the published `<owner>/remote-jobs-aggregator` Actor tool. Its arguments are the Actor input.

```json
{
  "sources": ["remoteok", "himalayas", "hn_hiring"],
  "keywords": ["platform engineer", "site reliability"],
  "locations": ["USA", "United States", "Worldwide"],
  "postedWithinDays": 14,
  "minSalaryUsd": 140000,
  "requireSalary": true,
  "maxJobs": 25
}
```

Example agent prompt

> Find up to 25 remote platform or site reliability engineering jobs posted in the last two weeks. Include jobs available in the United States or worldwide and require salary data with an annual USD maximum of at least $140,000. Use the Remote Tech & Startup Jobs Aggregator, retrieve the results with `get-dataset-items`, and cite each source listing. Check the `SUMMARY` record for sources that failed or a spending limit that ended the run early.

## Output

Each dataset item contains the original source and application URLs. Salary fields are estimates for comparison, with 2,080 hours, 260 workdays, 52 weeks, or 12 months per year and fixed indicative exchange rates. Unknown values appear as `null`.

```json
{
  "id": "remoteok:12345",
  "source": "remoteok",
  "sourceJobId": "12345",
  "title": "Senior Platform Engineer",
  "company": "Example Labs",
  "companyLogo": null,
  "location": "Worldwide",
  "isRemote": true,
  "jobType": "Full-time",
  "category": "Engineering",
  "tags": ["TypeScript", "Infrastructure"],
  "salaryRaw": "$120k-$150k",
  "salaryMinUsd": 120000,
  "salaryMaxUsd": 150000,
  "salaryCurrency": "USD",
  "url": "https://remoteok.com/remote-jobs/example-platform-engineer-12345",
  "applyUrl": "https://example.com/careers/platform-engineer",
  "postedAt": "2026-12-10T10:00:00.000Z",
  "descriptionText": "Build and operate infrastructure for a distributed engineering team.",
  "scrapedAt": "2026-12-12T10:15:00.000Z"
}
```

The default key-value store contains `SUMMARY` with `sourcesQueried`, `perSourceCounts`, `sourceErrors`, `jobsExtracted`, `duplicatesSkipped`, `chargeLimitReached`, and `durationMs`. Counts refer to emitted jobs. A failed feed is recorded in `sourceErrors` while the other feeds continue.

## Local development

```bash
export PATH="/usr/local/bin:$PATH"
npm ci
npm test
npm run build
npm run smoke
apify validate-schema
docker build -t pistack-remote-jobs-aggregator .
docker run --rm --memory=256m --memory-swap=256m pistack-remote-jobs-aggregator
```

The smoke test makes live requests and checks that all seven adapters return normalized jobs. To supply local Actor input, use Apify CLI storage or place `INPUT.json` in `storage/key_value_stores/default/` before running `npm start`.
