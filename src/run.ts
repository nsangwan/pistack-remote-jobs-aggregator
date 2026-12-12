import { adapters } from './adapters/index.js';
import type { Adapter } from './adapters/index.js';
import { duplicateChecker, jobFilter } from './filter.js';
import type { Input, Source } from './input.js';
import { normalizeJob } from './job.js';
import type { Job } from './job.js';

export interface Summary {
    sourcesQueried: Source[];
    perSourceCounts: Partial<Record<Source, number>>;
    sourceErrors: Partial<Record<Source, string>>;
    jobsExtracted: number;
    duplicatesSkipped: number;
    chargeLimitReached: boolean;
    durationMs: number;
}

interface Output {
    push(jobs: Job[]): Promise<unknown>;
    billing?: {
        remaining(): number;
        charge(count: number): Promise<{ chargedCount: number; eventChargeLimitReached: boolean }>;
    };
    onSourceError?(source: Source, message: string): void;
}

export async function aggregate(input: Input, output: Output, sources = adapters): Promise<Summary> {
    const start = Date.now();
    const scrapedAt = new Date(start).toISOString();
    const summary: Summary = {
        sourcesQueried: [], perSourceCounts: {}, sourceErrors: {}, jobsExtracted: 0,
        duplicatesSkipped: 0, chargeLimitReached: false, durationMs: 0,
    };

    const matches = jobFilter(input, start);
    const isDuplicate = duplicateChecker();
    const active: { source: Source; iterator: ReturnType<Adapter> }[] = input.sources.map((source) => ({
        source, iterator: sources[source](),
    }));

    try {
        while (active.length && summary.jobsExtracted < input.maxJobs) {
            const remaining = output.billing?.remaining() ?? Infinity;
            if (remaining <= 0) {
                summary.chargeLimitReached = true;
                break;
            }

            const batch: Job[] = [];
            const batchSize = Math.min(20, remaining, input.maxJobs - summary.jobsExtracted);
            while (active.length && batch.length < batchSize) {
                const entry = active.shift()!;
                const { source, iterator } = entry;
                if (summary.perSourceCounts[source] === undefined) {
                    summary.sourcesQueried.push(source);
                    summary.perSourceCounts[source] = 0;
                }
                let job: Job | null;
                try {
                    const next = await iterator.next();
                    if (next.done) continue;
                    job = normalizeJob(source, next.value, scrapedAt);
                    active.push(entry);
                } catch (error) {
                    const message = error instanceof Error ? error.message : String(error);
                    summary.sourceErrors[source] = message;
                    output.onSourceError?.(source, message);
                    await iterator.return(undefined);
                    continue;
                }

                if (!job || !matches(job)) continue;
                if (input.deduplicate && isDuplicate(job)) {
                    summary.duplicatesSkipped++;
                    continue;
                }
                if (!input.includeDescriptionText) job.descriptionText = null;
                batch.push(job);
            }

            if (!batch.length) continue;
            if (output.billing) {
                const result = await output.billing.charge(batch.length);
                summary.chargeLimitReached = result.eventChargeLimitReached || result.chargedCount < batch.length;
                batch.length = Math.min(batch.length, result.chargedCount);
            }

            if (batch.length) {
                await output.push(batch);
                summary.jobsExtracted += batch.length;
                for (const { source } of batch) summary.perSourceCounts[source]!++;
            }
            if (summary.chargeLimitReached) break;
        }
    } finally {
        await Promise.all(active.map(({ iterator }) => iterator.return(undefined)));
    }

    summary.durationMs = Date.now() - start;
    return summary;
}
