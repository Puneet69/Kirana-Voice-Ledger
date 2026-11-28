import type { LanguageCode } from '../types/ledger';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000; // +05:30

export interface ISTDateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hours: number;
  minutes: number;
  seconds: number;
  dayKey: string; // YYYY-MM-DD in IST
  dayOfWeek: number; // 0 = Sun ... 6 = Sat
}

/**
 * Converts any Date (UTC instant) to IST wall-clock components deterministically
 * without relying on host OS timezone.
 */
export function getISTDateParts(date: Date = new Date()): ISTDateParts {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hours = shifted.getUTCHours();
  const minutes = shifted.getUTCMinutes();
  const seconds = shifted.getUTCSeconds();
  const dayOfWeek = shifted.getUTCDay();
  const dayKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, hours, minutes, seconds, dayKey, dayOfWeek };
}

export function getISTCalendarDayKey(date: Date = new Date()): string {
  return getISTDateParts(date).dayKey;
}

/**
 * Builds an ISO UTC string representing the same time-of-day (or noon if offset != 0)
 * on the target IST day offset from `now`.
 */
export function isoUtcWithISTDayOffset(dayOffset: number, now: Date = new Date()): string {
  if (dayOffset === 0) {
    return now.toISOString();
  }
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  shifted.setUTCDate(shifted.getUTCDate() + dayOffset);
  return new Date(shifted.getTime() - IST_OFFSET_MS).toISOString();
}

export function istDayKeyWithOffset(dayOffset: number, now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  shifted.setUTCDate(shifted.getUTCDate() + dayOffset);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isSameISTDay(isoUtc: string, targetDate: Date = new Date()): boolean {
  const parsed = new Date(isoUtc);
  if (Number.isNaN(parsed.getTime())) return false;
  return getISTCalendarDayKey(parsed) === getISTCalendarDayKey(targetDate);
}

/**
 * Computes integer IST calendar days elapsed between an ISO UTC timestamp and `now`.
 * Returns >= 0.
 */
export function diffISTDays(olderIsoUtc: string, now: Date = new Date()): number {
  const older = new Date(olderIsoUtc);
  if (Number.isNaN(older.getTime())) return 0;
  const olderParts = getISTDateParts(older);
  const nowParts = getISTDateParts(now);
  const olderMidnightUtc = Date.UTC(olderParts.year, olderParts.month - 1, olderParts.day);
  const nowMidnightUtc = Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day);
  return Math.max(0, Math.round((nowMidnightUtc - olderMidnightUtc) / 86400000));
}

export interface ParsedDateRef {
  dayOffset: number;
  dayKeyIst: string;
  isoUtc: string;
  matchedPhrase: string | null;
}

/**
 * Parses Hindi/Hinglish/English date references relative to `now` in IST.
 * - For `context === 'past'` (e.g. transaction date / report): `kal` -> -1, `parso` -> -2, `pichhle hafte` -> -7.
 * - For `context === 'future'` (e.g. promise date): `kal` -> +1, `parso` -> +2, `agle hafte` -> +7.
 */
export function parseISTDateReference(
  normalizedText: string,
  context: 'past' | 'future',
  now: Date = new Date(),
): ParsedDateRef {
  const t = normalizedText.toLowerCase();
  let dayOffset = 0;
  let matchedPhrase: string | null = null;

  // Explicit numeric days ago / later
  const daysAgoMatch = t.match(/\b(\d+)\s*(din|day|days)\s*(pahle|pehle|ago|pichhle)\b/);
  const daysLaterMatch = t.match(/\b(\d+)\s*(din|day|days)\s*(baad|bad|later|mein|me)\b/);

  if (daysAgoMatch) {
    dayOffset = -Math.min(365, parseInt(daysAgoMatch[1], 10));
    matchedPhrase = daysAgoMatch[0];
  } else if (daysLaterMatch && context === 'future') {
    dayOffset = Math.min(365, parseInt(daysLaterMatch[1], 10));
    matchedPhrase = daysLaterMatch[0];
  } else if (/\b(pichhle hafte|pichle hafte|last week|pichhla hafta)\b/.test(t)) {
    dayOffset = -7;
    matchedPhrase = 'pichhle hafte';
  } else if (/\b(agle hafte|next week|agla hafta)\b/.test(t)) {
    dayOffset = 7;
    matchedPhrase = 'agle hafte';
  } else if (/\b(parso|parson|day after tomorrow|day before yesterday)\b/.test(t)) {
    dayOffset = context === 'future' ? 2 : -2;
    matchedPhrase = 'parso';
  } else if (/\b(yesterday|beeta kal|bita kal)\b/.test(t)) {
    dayOffset = -1;
    matchedPhrase = 'yesterday';
  } else if (/\b(tomorrow|aane wala kal|aanewala kal)\b/.test(t)) {
    dayOffset = 1;
    matchedPhrase = 'tomorrow';
  } else if (/\b(kal)\b/.test(t)) {
    dayOffset = context === 'future' ? 1 : -1;
    matchedPhrase = 'kal';
  } else if (/\b(aaj|today|abhi)\b/.test(t)) {
    dayOffset = 0;
    matchedPhrase = 'aaj';
  }

  return {
    dayOffset,
    dayKeyIst: istDayKeyWithOffset(dayOffset, now),
    isoUtc: isoUtcWithISTDayOffset(dayOffset, now),
    matchedPhrase,
  };
}

export function formatISTDate(isoOrDayKey: string, lang: LanguageCode = 'hi'): string {
  if (!isoOrDayKey) return '—';
  // Support YYYY-MM-DD directly
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDayKey)) {
    const [y, m, d] = isoOrDayKey.split('-').map(Number);
    const utc = new Date(Date.UTC(y, m - 1, d, 6, 30, 0));
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-IN' : 'hi-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(utc);
  }
  const dt = new Date(isoOrDayKey);
  if (Number.isNaN(dt.getTime())) return isoOrDayKey;
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-IN' : 'hi-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

export function formatISTDateTime(isoUtc: string, lang: LanguageCode = 'hi'): string {
  const dt = new Date(isoUtc);
  if (Number.isNaN(dt.getTime())) return isoUtc;
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-IN' : 'hi-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(dt);
}
