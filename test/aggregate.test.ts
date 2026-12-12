import { describe, expect, it, vi } from 'vitest';
import { adapters } from '../src/adapters/index.js';
import { resolveInput } from '../src/input.js';
import { normalizeJob } from '../src/job.js';
import type { Draft, Job } from '../src/job.js';
import { aggregate } from '../src/run.js';
import { normalizeSalary } from '../src/salary.js';
import { jobFilter } from '../src/filter.js';

const now = Date.now();
const base: Draft = {
    id: 'a', title: 'Senior Platform Engineer', company: 'Acme, Inc.', url: 'https://example.com/jobs/a',
    location: 'USA and Europe', postedAt: new Date(now).toISOString(), description: '<p>Work with Rust</p>',
    tags: ['backend'], salary: { raw: '$120k-$150k' },
};

describe('salary normalization', () => {
    it.each([
        ['$120k-$150k', 'USD', 120000, 150000],
        ['EUR 80,000', 'EUR', 92000, 92000],
        ['$40 – $60/hour', 'USD', 83200, 124800],
        ['USD 5,000 to 6,000 per month', 'USD', 60000, 72000],
        ['€80.000–€100.000 annually', 'EUR', 92000, 115000],
        ['£2,000 fortnightly', 'GBP', 69680, 69680],
        ['Level 4: USD 120,000–150k', 'USD', 120000, 150000],
    ])('annualizes %s', (raw, currency, min, max) => {
        expect(normalizeSalary({ raw })).toEqual({
            salaryRaw: raw, salaryMinUsd: min, salaryMaxUsd: max, salaryCurrency: currency,
        });
    });

    it('preserves unknown structured currencies and ignores non-salary numbers', () => {
        expect(normalizeSalary({ min: 25000, currency: 'XYZ' })).toMatchObject({ salaryCurrency: 'XYZ', salaryMaxUsd: null });
        expect(normalizeSalary({}, 'Join over 200 employees working on a $2m project')).toMatchObject({ salaryMaxUsd: null });
        expect(normalizeSalary({}, 'The compensation range is $50-$60/hour.')).toMatchObject({ salaryMaxUsd: 124800 });
    });
});

it('filters keywords, exclusions, location, category, age and salary', () => {
    const input = resolveInput({
        keywords: [' pytHon ', 'RUST'], excludeKeywords: ['principal'], locations: ['europe'], categories: ['engineering'],
        postedWithinDays: 7, minSalaryUsd: 145000,
    });
    const filter = jobFilter(input, now);
    const job = (changes: Partial<Draft> = {}) => normalizeJob('remoteok', { ...base, ...changes }, base.postedAt as string)!;
    expect(filter(job())).toBe(true);
    expect(filter(job({ title: 'Principal Engineer' }))).toBe(false);
    expect(filter(job({ description: 'Join the data team' }))).toBe(false);
    expect(filter(job({ location: 'Worldwide' }))).toBe(false);
    expect(filter(job({ title: 'Retail Associate' }))).toBe(false);
    expect(filter(job({ postedAt: '2020-01-01' }))).toBe(false);
    expect(filter(job({ postedAt: new Date(now + 60_000).toISOString() }))).toBe(false);
    expect(filter(job({ postedAt: 'unknown' }))).toBe(false);
    expect(filter(job({ salary: { raw: '$130k' } }))).toBe(false);
    expect(filter(job({ salary: {} }))).toBe(true);
    expect(jobFilter({ ...input, requireSalary: true }, now)(job({ salary: {} }))).toBe(false);
    expect(jobFilter(input, now)(job({ salary: { raw: '$145k' } }))).toBe(true);
});

const sources = {
    ...adapters,
    async *remoteok() { yield base; },
    async *remotive() {
        yield { ...base, id: 'b', company: 'ACME INC', title: 'SENIOR PLATFORM ENGINEER', url: 'https://example.com/jobs/b' };
        yield { ...base, id: 'c', title: 'Platform Developer', url: 'https://www.example.com/jobs/a/?utm_source=remotive#apply' };
        yield { ...base, id: 'd', title: 'Application Engineer', url: 'https://example.com/jobs/a?id=2' };
    },
    async *jobicy() { throw new Error('Simulated outage'); },
};

it('deduplicates across feeds, strips optional descriptions after matching, and isolates source errors', async () => {
    const emitted: Job[] = [];
    const input = resolveInput({
        sources: ['remoteok', 'remotive', 'jobicy'], keywords: ['rust'], includeDescriptionText: false,
    });
    const summary = await aggregate(input, { push: async (jobs) => emitted.push(...jobs) }, sources);
    expect(emitted.map(({ id, descriptionText }) => [id, descriptionText])).toEqual([
        ['remoteok:a', null], ['remotive:d', null],
    ]);
    expect(summary).toMatchObject({
        sourcesQueried: ['remoteok', 'remotive', 'jobicy'], perSourceCounts: { remoteok: 1, remotive: 1, jobicy: 0 },
        sourceErrors: { jobicy: 'Simulated outage' }, duplicatesSkipped: 2, jobsExtracted: 2,
    });
    const all = await aggregate({ ...input, deduplicate: false }, { push: async () => {} }, sources);
    expect(all.jobsExtracted).toBe(4);
});

describe('spending limits', () => {
    it('never requests more paid events than the remaining budget', async () => {
        const push = vi.fn().mockResolvedValue(undefined);
        const charge = vi.fn().mockResolvedValue({ chargedCount: 1, eventChargeLimitReached: true });
        const input = resolveInput({ sources: ['remoteok', 'remotive'], deduplicate: false });
        const summary = await aggregate(input, { push, billing: { remaining: () => 1, charge } }, sources);
        expect(charge).toHaveBeenCalledExactlyOnceWith(1);
        expect(push).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({ id: 'remoteok:a' })]);
        expect(summary).toMatchObject({ chargeLimitReached: true, jobsExtracted: 1 });
    });

    it('emits only the paid prefix of a partially charged batch', async () => {
        const push = vi.fn().mockResolvedValue(undefined);
        const charge = vi.fn().mockResolvedValue({ chargedCount: 1, eventChargeLimitReached: true });
        const input = resolveInput({ sources: ['remoteok', 'remotive'], deduplicate: false });
        const summary = await aggregate(input, { push, billing: { remaining: () => 10, charge } }, sources);
        expect(charge).toHaveBeenCalledExactlyOnceWith(4);
        expect(push).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({ id: 'remoteok:a' })]);
        expect(summary).toMatchObject({ chargeLimitReached: true, jobsExtracted: 1 });
    });

    it('never fetches or charges when a start fee leaves no result budget', async () => {
        const charge = vi.fn();
        const push = vi.fn();
        const input = resolveInput({ sources: ['remoteok'] });
        const summary = await aggregate(input, { push, billing: { remaining: () => 0, charge } }, sources);
        expect(charge).not.toHaveBeenCalled();
        expect(push).not.toHaveBeenCalled();
        expect(summary).toMatchObject({ chargeLimitReached: true, jobsExtracted: 0, sourcesQueried: [] });
    });

    it('honors maxJobs across feeds and charges only the filtered, unique jobs it emits', async () => {
        const push = vi.fn().mockResolvedValue(undefined);
        const charge = vi.fn().mockResolvedValue({ chargedCount: 2, eventChargeLimitReached: false });
        const input = resolveInput({ sources: ['remoteok', 'jobicy', 'remotive'], maxJobs: 2 });
        const summary = await aggregate(input, { push, billing: { remaining: () => Infinity, charge } }, sources);
        expect(charge).toHaveBeenCalledExactlyOnceWith(2);
        expect(summary).toMatchObject({ jobsExtracted: 2, duplicatesSkipped: 2, chargeLimitReached: false });
    });
});
