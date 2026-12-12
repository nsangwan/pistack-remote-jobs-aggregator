import { Actor, log } from 'apify';
import { resolveInput } from './input.js';
import type { Input } from './input.js';
import { aggregate } from './run.js';

const eventName = 'job-extracted';

await Actor.main(async () => {
    const input = resolveInput(await Actor.getInput<Partial<Input>>());
    const charging = Actor.getChargingManager();
    const { perEventPrices } = charging.getPricingInfo();
    if (Actor.isAtHome() && (!charging.isPayPerEvent || !(perEventPrices[eventName] > 0))) {
        throw new Error('Configure Pay-Per-Event with the job-extracted event in Apify Console before running this Actor');
    }
    if (perEventPrices['apify-default-dataset-item'] > 0) {
        throw new Error('Set the automatic dataset item event price to zero or disable it in Apify Console');
    }
    const summary = await aggregate(input, {
        push: (jobs) => Actor.pushData(jobs),
        billing: charging.isPayPerEvent ? {
            remaining: () => charging.calculateMaxEventChargeCountWithinLimit(eventName),
            charge: (count) => Actor.charge({ eventName, count }),
        } : undefined,
        onSourceError: (source, message) => log.warning(`${source}: ${message}`),
    });
    await Actor.setValue('SUMMARY', summary);
    log.info(`Emitted ${summary.jobsExtracted} jobs`, { ...summary });
});
