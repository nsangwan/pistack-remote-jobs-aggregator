import { feedArray, fetchJson, record, str } from '../http.js';
import type { Draft } from '../job.js';

export function* parseRemotive(payload: unknown): Generator<Draft> {
    for (const item of feedArray(record(payload).jobs)) {
        const job = record(item);
        yield {
            id: job.id, title: job.title, company: job.company_name, logo: job.company_logo,
            location: job.candidate_required_location, jobType: job.job_type, category: job.category,
            tags: job.tags, salary: { raw: str(job.salary) }, url: job.url,
            postedAt: job.publication_date, description: job.description,
        };
    }
}

export async function* remotive() {
    yield* parseRemotive(await fetchJson('https://remotive.com/api/remote-jobs'));
}
