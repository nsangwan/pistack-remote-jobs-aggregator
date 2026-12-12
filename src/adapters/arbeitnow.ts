import { decode } from 'he';
import { feedArray, fetchJson, record, str, strings } from '../http.js';
import type { Draft } from '../job.js';

const endpoint = 'https://www.arbeitnow.com/api/job-board-api';

export function* parseArbeitnow(payload: unknown): Generator<Draft> {
    for (const item of feedArray(record(payload).data)) {
        const job = record(item);
        if (job.remote !== true) continue;
        const description = str(job.description);
        yield {
            id: job.slug, title: job.title, company: job.company_name, logo: job.company_logo,
            location: job.location, jobType: job.job_types, category: job.category ?? strings(job.tags)[0],
            tags: job.tags, url: job.url, postedAt: job.created_at,
            description: /&lt;\/?[a-z]/i.test(description) ? decode(description) : description,
        };
    }
}

export async function* arbeitnow() {
    let url = endpoint;
    const seen = new Set<string>();
    while (url) {
        if (seen.has(url)) throw new Error('Arbeitnow repeated a pagination URL');
        seen.add(url);
        const payload = record(await fetchJson(url));
        yield* parseArbeitnow(payload);
        const next = str(record(payload.links).next);
        if (!next) return;
        const candidate = new URL(next, endpoint);
        if (!['www.arbeitnow.com', 'arbeitnow.com'].includes(candidate.host)
            || candidate.protocol !== 'https:' || candidate.pathname !== '/api/job-board-api'
            || candidate.username || candidate.password) {
            throw new Error('Arbeitnow returned an invalid pagination URL');
        }
        url = candidate.href;
    }
}
