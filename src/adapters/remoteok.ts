import { feedArray, fetchJson, record, str, strings } from '../http.js';
import type { Draft } from '../job.js';

export function* parseRemoteOk(payload: unknown): Generator<Draft> {
    for (const item of feedArray(payload).slice(1)) {
        const job = record(item);
        yield {
            id: job.id ?? job.slug, title: job.position, company: job.company,
            logo: job.company_logo || job.logo, location: job.location,
            jobType: job.job_type, category: job.category ?? strings(job.tags)[0], tags: job.tags,
            salary: { min: job.salary_min, max: job.salary_max, raw: str(job.salary) },
            url: job.url, applyUrl: job.apply_url, postedAt: job.date ?? job.epoch, description: job.description,
        };
    }
}

export async function* remoteok() {
    yield* parseRemoteOk(await fetchJson('https://remoteok.com/api'));
}
