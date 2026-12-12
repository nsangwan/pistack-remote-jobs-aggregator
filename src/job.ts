import { createHash } from 'node:crypto';
import { decode } from 'he';
import { str, strings } from './http.js';
import type { Source } from './input.js';
import { normalizeSalary } from './salary.js';

export interface Draft {
    id?: unknown;
    title: unknown;
    company: unknown;
    logo?: unknown;
    location?: unknown;
    jobType?: unknown;
    category?: unknown;
    tags?: unknown;
    salary?: Parameters<typeof normalizeSalary>[0];
    url: unknown;
    applyUrl?: unknown;
    postedAt?: unknown;
    description?: unknown;
}

export interface Job {
    id: string;
    source: Source;
    sourceJobId: string;
    title: string;
    company: string;
    companyLogo: string | null;
    location: string | null;
    isRemote: true;
    jobType: string | null;
    category: string | null;
    tags: string[];
    salaryRaw: string | null;
    salaryMinUsd: number | null;
    salaryMaxUsd: number | null;
    salaryCurrency: string | null;
    url: string;
    applyUrl: string;
    postedAt: string | null;
    descriptionText: string | null;
    scrapedAt: string;
}

export function plainText(value: unknown): string {
    return decode(str(value)
        .replace(/<!--[^]*?-->/g, '')
        .replace(/<(script|style)\b[^>]*>[^]*?<\/\1\s*>/gi, '')
        .replace(/<\/?[a-z][^>]*>/gi, ' '))
        .replace(/\s+/g, ' ').trim();
}

export function webUrl(value: unknown, base?: string): string | null {
    const text = decode(str(value));
    if (!text) return null;
    try {
        const url = new URL(text, base);
        return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
    } catch {
        return null;
    }
}

function isoDate(value: unknown): string | null {
    const text = str(value);
    if (!text) return null;
    if (/^\d{10}(?:\.\d+)?$/.test(text)) return isoDate(Number(text) * 1000);
    const utc = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(text) ? `${text}Z` : text;
    const date = /^\d{13}$/.test(text) ? new Date(Number(text)) : new Date(utc);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function normalizeJob(source: Source, draft: Draft, scrapedAt: string): Job | null {
    const company = plainText(draft.company);
    const title = plainText(draft.title);
    const url = webUrl(draft.url);
    if (!url || !company || !title) return null;

    const sourceJobId = str(draft.id) || createHash('sha256').update(url).digest('hex').slice(0, 24);
    const descriptionText = plainText(draft.description);
    const location = strings(draft.location).map(plainText).filter(Boolean).join(', ');

    return {
        id: `${source}:${sourceJobId}`,
        source,
        sourceJobId,
        title,
        company,
        companyLogo: webUrl(draft.logo, url),
        location: /^(?:anywhere(?: in the world)?|global|worldwide|world-wide|remote worldwide)$/i.test(location)
            ? 'Worldwide' : location || null,
        isRemote: true,
        jobType: strings(draft.jobType).join(', ') || null,
        category: strings(draft.category).join(', ') || null,
        tags: [...new Set(strings(draft.tags).map(plainText).filter(Boolean))],
        ...normalizeSalary(draft.salary, descriptionText),
        url,
        applyUrl: webUrl(draft.applyUrl, url) ?? url,
        postedAt: isoDate(draft.postedAt),
        descriptionText: descriptionText || null,
        scrapedAt,
    };
}
