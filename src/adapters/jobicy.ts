import { feedArray, fetchJson, record, str } from '../http.js';
import type { Draft } from '../job.js';

export function* parseJobicy(payload: unknown): Generator<Draft> {
    for (const item of feedArray(record(payload).jobs)) {
        const job = record(item);
        yield {
            id: job.id, title: job.jobTitle, company: job.companyName, logo: job.companyLogo,
            location: job.jobGeo, jobType: job.jobType, category: job.jobIndustry,
            tags: job.jobTags ?? job.jobIndustry, url: job.url, applyUrl: job.applyUrl,
            postedAt: job.pubDate, description: job.jobDescription || job.jobExcerpt,
            salary: {
                min: job.salaryMin ?? job.annualSalaryMin, max: job.salaryMax ?? job.annualSalaryMax,
                currency: str(job.salaryCurrency), period: str(job.salaryPeriod),
            },
        };
    }
}

export async function* jobicy() {
    const url = new URL('https://jobicy.com/api/v2/remote-jobs?count=50');
    const seen = new Set<string>();
    for (;;) {
        const payload = record(await fetchJson(url));
        yield* parseJobicy(payload);
        const cursor = str(payload.nextCursor);
        if (!cursor || payload.hasMore === false) return;
        if (seen.has(cursor)) throw new Error('Jobicy repeated a pagination cursor');
        seen.add(cursor);
        url.searchParams.set('cursor', cursor);
    }
}
