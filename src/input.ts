export const sourceNames = [
    'remoteok', 'remotive', 'arbeitnow', 'jobicy', 'himalayas', 'weworkremotely', 'hn_hiring',
] as const;

export type Source = typeof sourceNames[number];

export interface Input {
    sources: Source[];
    keywords: string[];
    excludeKeywords: string[];
    locations: string[];
    categories: string[];
    minSalaryUsd?: number;
    requireSalary: boolean;
    postedWithinDays: number;
    maxJobs: number;
    includeDescriptionText: boolean;
    deduplicate: boolean;
}

const defaults: Input = {
    sources: sourceNames.slice(0, 6),
    keywords: [],
    excludeKeywords: [],
    locations: [],
    categories: [],
    requireSalary: false,
    postedWithinDays: 30,
    maxJobs: 200,
    includeDescriptionText: true,
    deduplicate: true,
};

export function resolveInput(raw: Partial<Input> | null): Input {
    const input = { ...defaults, ...raw };

    for (const key of ['sources', 'keywords', 'excludeKeywords', 'locations', 'categories'] as const) {
        if (!Array.isArray(input[key]) || !input[key].every((value) => typeof value === 'string')) {
            throw new Error(`${key} must be an array of strings`);
        }
    }
    if (input.sources.some((source) => !sourceNames.includes(source))) {
        throw new Error('sources contains an unsupported source');
    }

    for (const key of ['keywords', 'excludeKeywords', 'locations', 'categories'] as const) {
        input[key] = input[key].map((word) => word.trim().toLowerCase()).filter(Boolean);
    }
    for (const key of ['includeDescriptionText', 'deduplicate', 'requireSalary'] as const) {
        if (typeof input[key] !== 'boolean') throw new Error(`${key} must be a boolean`);
    }
    if (!Number.isSafeInteger(input.maxJobs) || input.maxJobs < 1 || input.maxJobs > 10_000) {
        throw new Error('maxJobs must be an integer from 1 to 10000');
    }
    if (!Number.isSafeInteger(input.postedWithinDays) || input.postedWithinDays < 1) {
        throw new Error('postedWithinDays must be a positive integer');
    }
    if (input.minSalaryUsd !== undefined && (!Number.isSafeInteger(input.minSalaryUsd) || input.minSalaryUsd < 0)) {
        throw new Error('minSalaryUsd must be a non-negative integer');
    }
    input.sources = [...new Set(input.sources)];
    return input;
}
