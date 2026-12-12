import type { Source } from '../input.js';
import type { Draft } from '../job.js';
import { remoteok } from './remoteok.js';
import { remotive } from './remotive.js';
import { arbeitnow } from './arbeitnow.js';
import { jobicy } from './jobicy.js';
import { himalayas } from './himalayas.js';
import { weworkremotely } from './weworkremotely.js';
import { hn_hiring } from './hn_hiring.js';

export type Adapter = () => AsyncGenerator<Draft>;
export const adapters: Record<Source, Adapter> = {
    remoteok, remotive, arbeitnow, jobicy, himalayas, weworkremotely, hn_hiring,
};
