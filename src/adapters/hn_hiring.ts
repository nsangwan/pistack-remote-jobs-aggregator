import { decode } from 'he';
import { feedArray, fetchJson, record, str } from '../http.js';
import { plainText, webUrl } from '../job.js';
import type { Draft } from '../job.js';

const endpoint = 'https://hn.algolia.com/api/v1/search_by_date';
const roleWords = /\b(engineer\w*|develop\w+|designer|product manager|scientist|architect|analyst|lead|founding|head of|director|intern|hiring|roles?)\b/i;
const remote = /\bremote\b/i;
const noRemote = /\b(?:no(?:t)? remote|remote (?:not|only during)|non[- ]remote)\b/i;
const jobType = /\b(?:full[- ]time|part[- ]time|contract(?:or)?|internship)\b/gi;
const eligibility = /\b(?:worldwide|global|europe|emea|apac|uk|us|usa|canada|utc|cet|est|pst|americas|anywhere|time ?zone)\b/i;

export function parseHnComment(item: unknown, storyId: string): Draft | null {
    const comment = record(item);
    if (str(comment.parent_id) !== storyId) return null;

    const html = str(comment.comment_text);
    const header = plainText(html.split(/<\/?(?:p|br)\b[^>]*>|\n/i)[0]);
    const description = plainText(html);
    const parts = header.split(/\s*\|\s*|\s+(?:—|–|-)\s+/).filter(Boolean);
    const id = str(comment.objectID);
    if (!id || !remote.test(description) || noRemote.test(description)) return null;

    const company = parts[0]?.replace(/^company:\s*/i, '');
    if (!company || /^(?:location|remote|contact|technologies|résumé|resume|looking for|seeking)\b/i.test(company)) return null;
    const role = parts.slice(1).find((part) => roleWords.test(part) && !/^\(?remote\b/i.test(part))
        ?? parts.slice(1).find((part) => /[a-z]/i.test(part)
            && !remote.test(part) && !eligibility.test(part) && !part.match(jobType) && !webUrl(part));
    if (!role) return null;

    const location = parts.slice(1).filter((part) => part !== role && remote.test(part));
    if (!location.length) {
        const mention = description.match(/\bremote\s*(\([^)]{2,100}\))/i);
        if (mention) location.push(mention[1].slice(1, -1));
    } else if (location.every((part) => /^remote$/i.test(part))) {
        const restriction = parts.slice(1).find((part) => part !== role && eligibility.test(part) && !webUrl(part));
        if (restriction) location.push(restriction);
    }
    const links = [...html.matchAll(/\bhref\s*=\s*["']([^"']+)["']/gi)]
        .map((match) => webUrl(decode(match[1])))
        .filter((url): url is string => url !== null);
    const url = `https://news.ycombinator.com/item?id=${encodeURIComponent(id)}`;
    const application = links.find((link) => /(?:greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|\/jobs?\/|\/careers?\/|\/apply(?:[/?]|$))/i.test(link));
    return {
        id, title: role, company, location, jobType: header.match(jobType),
        url, applyUrl: application, postedAt: comment.created_at ?? comment.created_at_i, description: html,
    };
}

export async function* hn_hiring() {
    const threads = new URL(endpoint);
    threads.search = new URLSearchParams({ tags: 'story,author_whoishiring', hitsPerPage: '1' }).toString();
    let thread = record(feedArray(record(await fetchJson(threads)).hits)[0]);
    if (!/^Ask HN: Who is hiring\?/i.test(str(thread.title))) {
        threads.searchParams.set('query', 'Ask HN: Who is hiring?');
        threads.searchParams.set('hitsPerPage', '10');
        thread = feedArray(record(await fetchJson(threads)).hits).map(record)
            .find((story) => /^Ask HN: Who is hiring\?/i.test(str(story.title))) ?? {};
    }
    const id = str(thread.objectID);
    if (!/^\d+$/.test(id)) throw new Error('No monthly HN Who is hiring thread found');

    const comments = new URL(endpoint);
    comments.search = new URLSearchParams({ tags: `comment,story_${id}`, hitsPerPage: '100' }).toString();
    for (let page = 0; ; page++) {
        comments.searchParams.set('page', String(page));
        const payload = record(await fetchJson(comments));
        const hits = feedArray(payload.hits);
        for (const item of hits) {
            const job = parseHnComment(item, id);
            if (job) yield job;
        }
        if (!hits.length || page + 1 >= Number(payload.nbPages ?? 1)) return;
    }
}
