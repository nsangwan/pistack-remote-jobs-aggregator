const MAX_RESPONSE_BYTES = 6 * 1024 * 1024;

export async function fetchText(url: string | URL): Promise<string> {
    const response = await fetch(url, {
        headers: { 'User-Agent': 'PiStack-Remote-Jobs-Aggregator/0.1' },
        signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok || !response.body) {
        await response.body?.cancel();
        throw new Error(`HTTP ${response.status} from ${new URL(url).hostname}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    let body = '';
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) return body + decoder.decode();
            bytes += value.byteLength;
            if (bytes > MAX_RESPONSE_BYTES) {
                await reader.cancel();
                throw new Error('Response exceeds the 6 MiB feed limit');
            }
            body += decoder.decode(value, { stream: true });
        }
    } finally {
        reader.releaseLock();
    }
}

export async function fetchJson(url: string | URL): Promise<unknown> {
    return JSON.parse(await fetchText(url));
}

export type RecordValue = Record<string, unknown>;

export function record(value: unknown): RecordValue {
    return value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : {};
}

export function feedArray(value: unknown): unknown[] {
    if (!Array.isArray(value)) throw new Error('Expected an array of jobs in the feed');
    return value;
}

export function str(value: unknown): string {
    if (typeof value === 'string') return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    return '';
}

export function strings(value: unknown): string[] {
    return (Array.isArray(value) ? value : [value]).map(str).filter(Boolean);
}
