import { localDate, localMidnight } from "./energy";
import type { BaseFeeInterval } from "./config";

/** Average days of the intervals a base fee is given for (a month is a twelfth of a year). */
const INTERVAL_DAYS: Record<BaseFeeInterval, number> = { day: 1, month: 365 / 12, year: 365 };

/** The base fee of a period, ready to show. */
export interface BaseFee {
  /** amount per interval as configured */
  amount: number;
  interval: BaseFeeInterval;
  /** calendar days of the period that count (the running day counts whole) */
  days: number;
  /** the share of the fee that belongs to the period: amount * days / days of the interval */
  value: number;
}

/**
 * The base fee of the period from `start` until `until` (the end of the period, or now for the running
 * one): whole local calendar days, the day `until` falls on included. Undefined without a positive amount.
 */
export function baseFee(
  fee: { amount?: number; interval?: BaseFeeInterval } | undefined,
  start: Date,
  until: Date,
  timeZone: string,
): BaseFee | undefined {
  if (!fee?.amount || fee.amount <= 0) return undefined;
  const interval = fee.interval ?? "month";
  const [y0, m0, d0] = localDate(start, timeZone);
  // the end of a finished period is the start of the next one: its last day is the day before
  const [y1, m1, d1] = localDate(new Date(until.getTime() - 1), timeZone);
  const days = Math.max(0, Math.round((Date.UTC(y1, m1 - 1, d1) - Date.UTC(y0, m0 - 1, d0)) / 86_400_000) + 1);
  return { amount: fee.amount, interval, days, value: (fee.amount * days) / INTERVAL_DAYS[interval] };
}

/**
 * Start (local year, month, day) of the contract year that contains `now`: the billing day of the contract month,
 * this year or the year before. Without a contract month the calendar year (1 January).
 */
export function contractYearStart(now: Date, timeZone: string, month = 1, day = 1): [number, number, number] {
  const [y, m, d] = localDate(now, timeZone);
  const passed = m > month || (m === month && d >= day);
  return [passed ? y : y - 1, month, day];
}

/** Start and start of the next one of the contract year that contains `now`. */
export function contractYear(now: Date, timeZone: string, month = 1, day = 1): { start: Date; next: Date } {
  const [y, m, d] = contractYearStart(now, timeZone, month, day);
  return { start: localMidnight(y, m, d, timeZone), next: localMidnight(y + 1, m, d, timeZone) };
}
