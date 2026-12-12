// Indicative USD per currency unit. This keeps one run deterministic and independent of an FX API.
const usdRates: Record<string, number> = {
    USD: 1, EUR: 1.15, GBP: 1.34, CAD: 0.73, AUD: 0.65, NZD: 0.57,
    CHF: 1.23, JPY: 0.0067, INR: 0.0115, SGD: 0.77, HKD: 0.128,
    PLN: 0.27, SEK: 0.105, NOK: 0.098, DKK: 0.154, CZK: 0.046,
    BRL: 0.18, MXN: 0.054, ZAR: 0.056, AED: 0.2723, PHP: 0.017,
    CNY: 0.139, ILS: 0.29, KRW: 0.00072, COP: 0.00025, IDR: 0.000061,
};

const symbols: Record<string, string> = {
    '$': 'USD', 'US$': 'USD', 'CA$': 'CAD', 'C$': 'CAD', 'AU$': 'AUD', 'A$': 'AUD',
    'NZ$': 'NZD', 'HK$': 'HKD', 'S$': 'SGD', 'R$': 'BRL', '€': 'EUR', '£': 'GBP', '₹': 'INR',
};
const currencyPattern = `(?:\\b(?:${Object.keys(usdRates).join('|')})\\b|(?:US|CA|AU|NZ|HK|[ACSR])?\\$|[€£₹])`;
const amountPattern = String.raw`(\d{1,3}(?:[ ,.'’]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?:\s*([km])\b)?`;
const moneyPattern = String.raw`(${currencyPattern})?\s*${amountPattern}\s*(${currencyPattern})?`;
const salaryRange = new RegExp(String.raw`${moneyPattern}(?:\s*(?:[-–—]|\bto\b)\s*${moneyPattern})?`, 'gi');
const periodPattern = /\b(hour(?:ly|s)?|hrs?|weeks?|weekly|fortnight(?:ly|s)?|biweekly|months?|monthly|days?|daily|years?|yearly|annually?|annum)\b/i;

interface SalaryInput {
    raw?: string;
    min?: unknown;
    max?: unknown;
    currency?: string;
    period?: string;
}

export interface Salary {
    salaryRaw: string | null;
    salaryMinUsd: number | null;
    salaryMaxUsd: number | null;
    salaryCurrency: string | null;
}

function annualMultiplier(period: string): number {
    const unit = period.match(periodPattern)?.[0].toLowerCase() ?? '';
    if (/^(hour|hr)/.test(unit)) return 2080;
    if (/^(fortnight|biweekly)/.test(unit)) return 26;
    if (unit.startsWith('week')) return 52;
    if (unit.startsWith('month')) return 12;
    if (/^(day|daily)/.test(unit)) return 260;
    return 1;
}

function amount(value: unknown, suffix = ''): number | null {
    const compact = String(value ?? '').replace(/[\s'’]/g, '');
    const normalized = compact.replace(/[.,](?=\d{3}(?:[.,]|$))/g, '').replace(',', '.');
    const number = Number(normalized) * (suffix === 'k' ? 1_000 : suffix === 'm' ? 1_000_000 : 1);
    return number > 0 && Number.isFinite(number) ? number : null;
}

function currencyCode(token: string | undefined): string | undefined {
    if (!token) return undefined;
    const code = token.trim().toUpperCase();
    return symbols[code] ?? (/^[A-Z]{3}$/.test(code) ? code : undefined);
}

function scaledAmount(value: string, suffix?: string, otherSuffix?: string): number | null {
    const scale = suffix || ((amount(value) ?? Infinity) < 1000 ? otherSuffix : undefined);
    return amount(value, scale?.toLowerCase());
}

export function normalizeSalary(input: SalaryInput = {}, description = ''): Salary {
    let { raw, period = '' } = input;
    let currency = currencyCode(input.currency);
    let min = amount(input.min);
    let max = amount(input.max);

    if (min === null && max === null) {
        const textToScan = raw || description;
        const matches = textToScan.matchAll(salaryRange);
        for (const match of matches) {
            const [text, firstCurrency, first, firstSuffix, firstTrailing, secondCurrency, second, secondSuffix, secondTrailing] = match;
            const codes = [firstCurrency, firstTrailing, secondCurrency, secondTrailing].map(currencyCode).filter(Boolean);
            const context = textToScan.slice(Math.max(0, match.index - 55), match.index + text.length + 28);
            const afterAmount = textToScan.slice(match.index + text.length, match.index + text.length + 35);
            const payPeriod = afterAmount.match(/^\s*(?:(?:\/|per\b|an?\b|each\b)\s*)?(hour(?:ly|s)?|hrs?|weekly|weeks?|fortnight(?:ly|s)?|biweekly|monthly|months?|daily|days?|yearly|years?|annually?|annum)\b/i)?.[1];
            const hasPayContext = /\b(salary|compensation|base pay|pay rate|pay range|hourly rate|annual pay)\b/i.test(context);
            if (!raw && (!codes.length || (!payPeriod && !hasPayContext))) continue;
            if (!codes.length && !payPeriod && !second && !firstSuffix && (amount(first) ?? 0) < 1000) continue;
            if (/^\s*%/.test(afterAmount) || new Set(codes).size > 1) continue;

            currency ??= codes[0] ?? 'USD';
            min = scaledAmount(first, firstSuffix, secondSuffix);
            max = second ? scaledAmount(second, secondSuffix, firstSuffix) : min;
            period ||= payPeriod || (raw ? context : '');
            raw ??= `${text.trim()}${payPeriod ? ` per ${payPeriod}` : ''}`;
            break;
        }
    } else {
        currency ??= 'USD';
        raw ||= `${currency} ${[min, max].filter((value, index) => value !== null && (index === 0 || value !== min)).join('–')}${period ? ` per ${period}` : ''}`;
    }

    if (min !== null && max !== null && min > max) [min, max] = [max, min];
    const rate = currency ? usdRates[currency] : undefined;
    const multiplier = annualMultiplier(period);
    const usd = (value: number | null) => {
        const converted = value !== null && rate ? Math.round(value * rate * multiplier) : null;
        return Number.isSafeInteger(converted) ? converted : null;
    };

    return {
        salaryRaw: raw || null,
        salaryMinUsd: usd(min),
        salaryMaxUsd: usd(max ?? min),
        salaryCurrency: currency ?? null,
    };
}
