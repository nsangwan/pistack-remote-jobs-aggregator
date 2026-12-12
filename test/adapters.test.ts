import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseRemoteOk } from '../src/adapters/remoteok.js';
import { parseRemotive } from '../src/adapters/remotive.js';
import { arbeitnow, parseArbeitnow } from '../src/adapters/arbeitnow.js';
import { jobicy, parseJobicy } from '../src/adapters/jobicy.js';
import { himalayas, parseHimalayas } from '../src/adapters/himalayas.js';
import { parseWeWorkRemotely } from '../src/adapters/weworkremotely.js';
import { hn_hiring, parseHnComment } from '../src/adapters/hn_hiring.js';
import { normalizeJob } from '../src/job.js';

const url = 'https://example.com/jobs/platform';
const date = '2026-12-11T11:20:08Z';
const timestamp = Date.parse(date) / 1000;
const company = 'Acme';
const title = 'Platform Engineer';

afterEach(() => vi.unstubAllGlobals());

describe('feed fixtures', () => {
    it('skips the Remote OK metadata entry and preserves job IDs and apply links', () => {
        const [draft, ...rest] = [...parseRemoteOk([
            { legal: 'Attribution required' },
            { id: 123, position: title, company, url, apply_url: url + '/apply', date, salary_min: 120000, salary_max: 150000 },
        ])];
        expect(rest).toEqual([]);
        expect(normalizeJob('remoteok', draft, date)).toMatchObject({
            id: 'remoteok:123', title, company, url, applyUrl: url + '/apply', salaryMaxUsd: 150000,
        });
    });

    it('normalizes the Remotive publication date, wrapped job list, and visible description', () => {
        const [draft] = [...parseRemotive({ jobs: [{
            id: 456, title, company_name: company, url, publication_date: '2026-12-11T11:20:08',
            candidate_required_location: 'Worldwide', salary: 'USD 120k', description: '<p>Node &amp; TypeScript</p>',
        }] })];
        expect(normalizeJob('remotive', draft, date)).toMatchObject({
            sourceJobId: '456', location: 'Worldwide', postedAt: new Date(date).toISOString(),
            descriptionText: 'Node & TypeScript', salaryMaxUsd: 120000,
        });
    });

    it('excludes on-site Arbeitnow jobs and decodes escaped HTML', () => {
        const base = { slug: 'acme-123', title, company_name: company, url, created_at: timestamp };
        const [draft, ...rest] = [...parseArbeitnow({ data: [
            { ...base, remote: false },
            { ...base, remote: true, location: 'Berlin', description: '&lt;p&gt;Full stack&lt;/p&gt;' },
        ] })];
        expect(rest).toEqual([]);
        expect(normalizeJob('arbeitnow', draft, date)).toMatchObject({
            location: 'Berlin', descriptionText: 'Full stack', postedAt: new Date(date).toISOString(),
        });
    });

    it('accepts both Jobicy salary shapes and annualizes the new salary period', () => {
        const base = { id: 10, jobTitle: title, companyName: company, url, jobIndustry: ['Engineering'], jobType: ['Full-Time'] };
        const drafts = [...parseJobicy({ jobs: [
            { ...base, annualSalaryMin: 100000, annualSalaryMax: 120000, salaryCurrency: 'USD' },
            { ...base, salaryMin: 5000, salaryMax: 8000, salaryCurrency: 'USD', salaryPeriod: 'monthly' },
        ] })];
        expect(normalizeJob('jobicy', drafts[0], date)).toMatchObject({ salaryMaxUsd: 120000, category: 'Engineering' });
        expect(normalizeJob('jobicy', drafts[1], date)).toMatchObject({ salaryMaxUsd: 96000, jobType: 'Full-Time' });
    });

    it('uses the Himalayas permalink and preserves geographic and timezone eligibility', () => {
        const guid = 'https://himalayas.app/companies/acme/jobs/platform';
        const [draft] = [...parseHimalayas({ jobs: [{
            guid, title, companyName: company, applicationLink: url, pubDate: timestamp,
            locationRestrictions: ['United States'], timezoneRestrictions: ['UTC-05:00'], minSalary: 50,
            maxSalary: 60, currency: 'USD', salaryPeriod: 'hourly', categories: ['Infrastructure'],
        }] })];
        expect(normalizeJob('himalayas', draft, date)).toMatchObject({
            url: guid, applyUrl: url, location: 'United States, UTC-05:00', salaryMaxUsd: 124800,
        });
    });

    it('reads We Work Remotely RSS media, CDATA, and location and type fields', () => {
        const [draft] = [...parseWeWorkRemotely(`<rss xmlns:media="urn:test"><channel>
            <title>Remote jobs</title><item><guid isPermaLink="false">123</guid><link>${url}?a=1&amp;b=2</link>
            <title>Acme &amp; Co: Platform Engineer: Infrastructure</title>
            <region>Anywhere in the World</region><category>Back-End Programming</category>
            <type>Full-Time</type><skills>Node, PostgreSQL</skills><pubDate>Fri, 11 Dec 2026 11:20:08 GMT</pubDate>
            <media:content url="https://example.com/logo.png" /><description><![CDATA[<p>New role</p>]]></description>
            </item></channel></rss>`)];
        expect(normalizeJob('weworkremotely', draft, date)).toMatchObject({
            title: 'Platform Engineer: Infrastructure', company: 'Acme & Co', location: 'Worldwide',
            descriptionText: 'New role', companyLogo: 'https://example.com/logo.png', sourceJobId: '123',
            url: url + '?a=1&b=2', tags: ['Node', 'PostgreSQL'],
        });
    });

    it('parses remote top-level HN postings and skips replies and office-only posts', () => {
        const item = {
            objectID: '456', parent_id: 123, created_at: date,
            comment_text: 'Acme | Platform Engineer | REMOTE (US) | Full-time<p>Apply at <a href="https:&#x2F;&#x2F;example.com/jobs/platform">our site</a>',
        };
        const draft = parseHnComment(item, '123');
        expect(draft && normalizeJob('hn_hiring', draft, date)).toMatchObject({
            title, company, location: 'REMOTE (US)', isRemote: true, jobType: 'Full-time',
            url: 'https://news.ycombinator.com/item?id=456', applyUrl: url,
        });
        expect(parseHnComment({ ...item, parent_id: 931 }, '123')).toBeNull();
        expect(parseHnComment({ ...item, comment_text: 'Acme | Platform Engineer | Onsite | No remote' }, '123')).toBeNull();
        expect(parseHnComment({ ...item, comment_text: 'Location: US | I am looking for a remote developer job' }, '123')).toBeNull();
    });
});

describe('HTTP pagination', () => {
    it('follows Arbeitnow next links', async () => {
        const fetch = vi.fn()
            .mockResolvedValueOnce(Response.json({ data: [], links: { next: '?page=2' } }))
            .mockResolvedValueOnce(Response.json({ data: [{ remote: true, title }], links: { next: null } }));
        vi.stubGlobal('fetch', fetch);
        expect(await Array.fromAsync(arbeitnow())).toMatchObject([{ title }]);
        expect(fetch.mock.calls[1][0]).toBe('https://www.arbeitnow.com/api/job-board-api?page=2');
    });

    it('passes Himalayas and Jobicy cursors back to their feeds', async () => {
        const fetch = vi.fn()
            .mockResolvedValueOnce(Response.json({ jobs: [{ title }], nextCursor: 'h+1' }))
            .mockResolvedValueOnce(Response.json({ jobs: [{ title }], nextCursor: null }))
            .mockResolvedValueOnce(Response.json({ jobs: [{ jobTitle: title }], nextCursor: 'j+1', hasMore: true }))
            .mockResolvedValueOnce(Response.json({ jobs: [], hasMore: false }));
        vi.stubGlobal('fetch', fetch);
        expect(await Array.fromAsync(himalayas())).toHaveLength(2);
        expect(await Array.fromAsync(jobicy())).toHaveLength(1);
        expect(String(fetch.mock.calls[1][0])).toBe('https://himalayas.app/jobs/api?limit=20&cursor=h%2B1');
        expect(String(fetch.mock.calls[3][0])).toBe('https://jobicy.com/api/v2/remote-jobs?count=50&cursor=j%2B1');
    });

    it('selects the monthly HN thread and follows comment pages', async () => {
        const fetch = vi.fn()
            .mockResolvedValueOnce(Response.json({ hits: [{ objectID: '124', title: 'Ask HN: Who wants to be hired?' }] }))
            .mockResolvedValueOnce(Response.json({ hits: [{ objectID: '123', title: 'Ask HN: Who is hiring? (December 2026)' }] }))
            .mockResolvedValueOnce(Response.json({ nbPages: 2, hits: [{ parent_id: 987 }] }))
            .mockResolvedValueOnce(Response.json({ nbPages: 2, hits: [{
                objectID: '456', parent_id: 123, comment_text: 'Acme | Platform Engineer | Remote',
            }] }));
        vi.stubGlobal('fetch', fetch);
        expect(await Array.fromAsync(hn_hiring())).toMatchObject([{ title }]);
        expect(String(fetch.mock.calls[3][0])).toContain('tags=comment%2Cstory_123');
        expect(String(fetch.mock.calls[3][0])).toContain('page=1');
    });
});
