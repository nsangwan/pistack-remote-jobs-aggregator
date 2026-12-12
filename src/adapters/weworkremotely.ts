import { XMLParser } from 'fast-xml-parser';
import { fetchText, record, str } from '../http.js';
import type { Draft } from '../job.js';

const parser = new XMLParser({
    ignoreAttributes: false,
    parseTagValue: false,
    processEntities: false,
    cdataPropName: '#cdata',
    isArray: (_name, path) => path === 'rss.channel.item',
});

export function* parseWeWorkRemotely(xml: string): Generator<Draft> {
    const channel = record(record(record(parser.parse(xml)).rss).channel);
    if (!Object.keys(channel).length) throw new Error('Expected an RSS channel');
    const items = Array.isArray(channel.item) ? channel.item : [];
    for (const item of items) {
        const job = record(item);
        const headline = str(job.title);
        const separator = headline.indexOf(':');
        const company = str(job.company) || (separator >= 0 ? headline.slice(0, separator) : '');
        const title = separator >= 0 ? headline.slice(separator + 1) : headline;
        const skills = str(job.skills).split(/[,;]/);
        yield {
            id: str(job.guid) || record(job.guid)['#text'], title, company,
            logo: record(job['media:content'])['@_url'], location: str(job.region) || [job.state, job.country],
            jobType: job.type, category: job.category, tags: skills, url: job.link,
            applyUrl: job.apply_url, postedAt: job.pubDate,
            description: str(job.description) || record(job.description)['#cdata'] || record(job.description)['#text'],
        };
    }
}

export async function* weworkremotely() {
    yield* parseWeWorkRemotely(await fetchText('https://weworkremotely.com/remote-jobs.rss'));
}
