import { locale } from "./locale.ts";

/** One formatter for each locale and set of options: making one is slow, and a timeline asks for thousands of numbers. */
function kept<O, F>(make: (locale: string, options: O) => F) {
  const made = new Map<string, F>();
  return (options: O): F => {
    const key = `${locale()} ${JSON.stringify(options)}`;
    let format = made.get(key);
    if (!format) made.set(key, (format = make(locale(), options)));
    return format;
  };
}

const numbers = kept((locale: string, options: Intl.NumberFormatOptions) => new Intl.NumberFormat(locale, options));
const dates = kept((locale: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, options));

/** A number the way its reader writes it, such as "1,200.5" or "1.200,5", with at most `decimals` decimals. It is never "-0". */
export function numberText(value: number, decimals = 0, options: Intl.NumberFormatOptions = {}): string {
  return numbers({ maximumFractionDigits: decimals, signDisplay: "negative", ...options }).format(value);
}

/** A date or a time the way its reader writes it, such as "24 Dec" or "Dec 24". */
export function dateText(date: Date | string, options: Intl.DateTimeFormatOptions): string {
  return dates(options).format(typeof date === "string" ? new Date(date) : date);
}

/** Two times as one stretch, without saying the same thing twice, such as "8:42 – 9:06 AM". */
export function rangeText(from: Date | string, to: Date | string, options: Intl.DateTimeFormatOptions): string {
  return dates(options).formatRange(new Date(from), new Date(to));
}

const lists = kept((locale: string, options: Intl.ListFormatOptions) => new Intl.ListFormat(locale, options));

/** Several things as one line, such as "a, b and c". */
export const listText = (things: Iterable<string>): string => lists({ type: "conjunction" }).format(things);
