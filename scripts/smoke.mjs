import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resourceUsage } from 'node:process';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { resolveInput, sourceNames } from '../dist/input.js';
import { aggregate } from '../dist/run.js';

const schema = JSON.parse(await readFile(new URL('../.actor/dataset_schema.json', import.meta.url), 'utf8'));
const validate = addFormats(new Ajv()).compile(schema.fields);
const input = resolveInput({
    sources: [...sourceNames],
    maxJobs: 70,
    deduplicate: false,
    postedWithinDays: 60,
});

const summary = await aggregate(input, {
    onSourceError: (source, error) => console.error(source, error),
    async push(jobs) {
        for (const job of jobs) {
            assert.ok(validate(job), JSON.stringify(validate.errors));
            assert.equal(job.id, `${job.source}:${job.sourceJobId}`);
            assert.ok(job.title && job.company && job.postedAt);
            assert.ok(job.salaryMinUsd === null || job.salaryMaxUsd >= job.salaryMinUsd);
        }
    },
});
console.log(JSON.stringify({ ...summary, peakRssMiB: resourceUsage().maxRSS / 1024 }, null, 2));
assert.ok(resourceUsage().maxRSS < 256 * 1024, 'Actor reached the memory ceiling');
assert.deepEqual(summary.sourceErrors, {});
for (const source of sourceNames) {
    assert.ok(summary.perSourceCounts[source] > 0, `No normalized live jobs from ${source}`);
}
