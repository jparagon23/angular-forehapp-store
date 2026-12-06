import { formatDate } from '@angular/common';

/**
 * Estimated delivery window for an order: 2 to 4 business days from the day it was placed.
 * Weekends and Colombian public holidays don't count.
 */
export const DELIVERY_MIN_BUSINESS_DAYS = 2;
export const DELIVERY_MAX_BUSINESS_DAYS = 4;

export interface DeliveryWindow {
  from: Date;
  to: Date;
}

export function estimateDelivery(placedAt: string | Date): DeliveryWindow {
  const start = startOfDay(new Date(placedAt));
  return {
    from: addBusinessDays(start, DELIVERY_MIN_BUSINESS_DAYS),
    to:   addBusinessDays(start, DELIVERY_MAX_BUSINESS_DAYS),
  };
}

/** "Entre el miércoles 9 y el viernes 11 de diciembre" */
export function formatDeliveryWindow({ from, to }: DeliveryWindow, locale: string): string {
  const sameMonth = from.getMonth() === to.getMonth();
  const fromText = formatDate(from, sameMonth ? 'EEEE d' : "EEEE d 'de' MMMM", locale);
  const toText   = formatDate(to, "EEEE d 'de' MMMM", locale);
  return `Entre el ${fromText} y el ${toText}`;
}

export function addBusinessDays(start: Date, days: number): Date {
  const date = startOfDay(start);
  let added = 0;
  while (added < days) {
    date.setDate(date.getDate() + 1);
    if (isBusinessDay(date)) added++;
  }
  return date;
}

export function isBusinessDay(date: Date): boolean {
  const dow = date.getDay();
  if (dow === 0 || dow === 6) return false;
  return !colombianHolidays(date.getFullYear()).has(dayKey(date));
}

// ── Colombian holidays (Ley 51 de 1983, "Ley Emiliani") ─────────────────────────

const holidayCache = new Map<number, Set<string>>();

export function colombianHolidays(year: number): Set<string> {
  const cached = holidayCache.get(year);
  if (cached) return cached;

  const days: Date[] = [];
  const fixed = (m: number, d: number) => days.push(new Date(year, m - 1, d));
  const movedToMonday = (m: number, d: number) => days.push(nextMonday(new Date(year, m - 1, d)));

  // Fixed
  fixed(1, 1); fixed(5, 1); fixed(7, 20); fixed(8, 7); fixed(12, 8); fixed(12, 25);
  // Moved to the following Monday
  movedToMonday(1, 6); movedToMonday(3, 19); movedToMonday(6, 29); movedToMonday(8, 15);
  movedToMonday(10, 12); movedToMonday(11, 1); movedToMonday(11, 11);
  // Easter-based
  const easter = easterSunday(year);
  const fromEaster = (offset: number) => {
    const d = new Date(easter);
    d.setDate(d.getDate() + offset);
    days.push(d);
  };
  fromEaster(-3);  // Holy Thursday
  fromEaster(-2);  // Good Friday
  fromEaster(43);  // Ascension (Monday)
  fromEaster(64);  // Corpus Christi (Monday)
  fromEaster(71);  // Sacred Heart (Monday)

  const set = new Set(days.map(dayKey));
  holidayCache.set(year, set);
  return set;
}

/** Anonymous Gregorian algorithm (Meeus/Jones/Butcher). */
function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

function nextMonday(date: Date): Date {
  const d = new Date(date);
  const dow = d.getDay();
  if (dow !== 1) d.setDate(d.getDate() + ((8 - dow) % 7));
  return d;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}
