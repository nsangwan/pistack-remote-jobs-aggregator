import type { Input } from './input.js';
import type { Job } from './job.js';

export function jobFilter(input: Input, now: number): (job: Job) => boolean {
    const cutoff = now - input.postedWithinDays * 86_400_000;
    const categoryAliases: Record<string, RegExp> = {
        engineering: /\b(engineer\w*|developer\w*|programmer\w*|devops)\b/i,
        ai: /\b(ai|artificial intelligence|machine learning|llm)\b/i,
    };
    const categories = input.categories.map((term) => {
        if (Object.hasOwn(categoryAliases, term)) return categoryAliases[term];
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu');
    });
    return (job) => {
        const posted = job.postedAt ? Date.parse(job.postedAt) : NaN;
        if (!Number.isFinite(posted) || posted < cutoff || posted > now) return false;
        if (job.salaryMaxUsd === null ? input.requireSalary : job.salaryMaxUsd < (input.minSalaryUsd ?? 0)) return false;
        const searchable = [job.title, job.company, job.descriptionText, ...job.tags]
            .map((value) => value?.toLowerCase() ?? '');
        if (input.keywords.length && !input.keywords.some((keyword) => searchable.some((text) => text.includes(keyword)))) return false;
        if (input.excludeKeywords.some((keyword) => searchable.some((text) => text.includes(keyword)))) return false;
        if (input.locations.length && !input.locations.some((location) => job.location?.toLowerCase().includes(location))) return false;
        return !categories.length || categories.some((pattern) => [job.category ?? '', job.title, ...job.tags]
            .some((text) => pattern.test(text)));
    };
}

function normalizeKey(value: string): string {
    return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function canonicalApplyUrl(value: string): string {
    const url = new URL(value);
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
        if (/^(?:utm_.+|fbclid|gclid|msclkid|gh_src|source|ref|referrer)$/i.test(key)) {
            url.searchParams.delete(key);
        }
    }
    url.searchParams.sort();
    return url.host.toLowerCase().replace(/^www\./, '') + url.pathname.replace(/\/+$/, '') + url.search;
}

export function duplicateChecker(): (job: Job) => boolean {
    const nameKeys = new Set<string>();
    const urls = new Set<string>();
    return (job) => {
        const company = normalizeKey(job.company);
        const title = normalizeKey(job.title);
        const nameKey = company && title ? `${company}\0${title}` : null;
        const url = canonicalApplyUrl(job.applyUrl);
        if ((nameKey && nameKeys.has(nameKey)) || urls.has(url)) return true;
        if (nameKey) nameKeys.add(nameKey);
        urls.add(url);
        return false;
    };
}
