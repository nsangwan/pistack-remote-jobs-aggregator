import { feedArray, fetchJson, record, str, strings } from '../http.js';
import type { Draft } from '../job.js';

export function* parseHimalayas(payload: unknown): Generator<Draft> {
    for (const item of feedArray(record(payload).jobs)) {
        const job = record(item);
        const countries = strings(job.locationRestrictions);
        const timezones = strings(job.timezoneRestrictions);
        const location = [...countries, ...timezones];
        yield {
            id: job.guid ?? job.id, title: job.title, company: job.companyName, logo: job.companyLogo,
            location: location.length ? location : 'Worldwide', jobType: job.employmentType,
            category: job.parentCategories ?? job.categories, tags: job.categories,
            url: str(job.guid).startsWith('https://himalayas.app/') ? job.guid : job.applicationLink,
            applyUrl: job.applicationLink, postedAt: job.pubDate, description: job.description || job.excerpt,
            salary: { min: job.minSalary, max: job.maxSalary, currency: str(job.currency), period: str(job.salaryPeriod) },
        };
    }
}

export async function* himalayas() {
    const url = new URL('https://himalayas.app/jobs/api?limit=20&offset=0');
    const seen = new Set<string>();
    let offset = 0;
    for (;;) {
        const payload = record(await fetchJson(url));
        const jobs = feedArray(payload.jobs);
        if (!jobs.length) return;
        yield* parseHimalayas(payload);
        const cursor = str(payload.nextCursor);
        if (cursor) {
            if (seen.has(cursor)) throw new Error('Himalayas repeated a pagination cursor');
            seen.add(cursor);
            url.searchParams.delete('offset');
            url.searchParams.set('cursor', cursor);
        } else if (!Object.hasOwn(payload, 'nextCursor') && (offset += jobs.length) < Number(payload.totalCount)) {
            url.searchParams.set('offset', String(offset));
        } else {
            return;
        }
    }
}
