import { describe, expect, it } from "vitest";
import { baseFee, contractYearStart } from "../src/model/billing";
import { periodRange, offeredPeriods } from "../src/model/energy";
import { periodLabel } from "../src/model/browse";
import { validateConfig } from "../src/model/config";

const TZ = "Europe/Berlin";
const now = new Date("2026-12-02T12:00:00Z");

describe("billing period", () => {
  it("starts on the billing day of this month or of the month before", () => {
    expect(periodRange("billing", now, TZ, 1, 0, 15).start.toISOString()).toBe("2026-11-14T23:00:00.000Z");
    expect(periodRange("billing", now, TZ, 1, 0, 1).start.toISOString()).toBe("2026-11-30T23:00:00.000Z");
  });
  it("browses back and ends where the next one starts", () => {
    const r = periodRange("billing", now, TZ, 1, -1, 15);
    expect(r.start.toISOString()).toBe("2026-10-14T22:00:00.000Z");
    expect(r.end.toISOString()).toBe("2026-11-14T23:00:00.000Z");
  });
  it("offers the period only with a billing day", () => {
    expect(offeredPeriods(undefined)).not.toContain("billing");
    expect(offeredPeriods(undefined, true)).toContain("billing");
    expect(offeredPeriods(["billing"], false)).toEqual(["today", "week", "month"]);
  });
  it("labels the days it covers, the running one too", () => {
    const text = { yesterday: "y", week: (n: number) => `KW ${n}` };
    expect(periodLabel("billing", 0, now, TZ, 1, "de", text, 15)).toBe("15.11. – 14.12.2026");
    expect(periodLabel("billing", -1, now, TZ, 1, "de", text, 15)).toBe("15.10. – 14.11.2026");
  });
  it("validates the options", () => {
    const v = (options: object) => () => validateConfig({ type: "x", rooms: [], options });
    expect(v({ billing_start_day: 15 })).not.toThrow();
    expect(v({ billing_start_day: 29 })).toThrow(/billing_start_day/);
    expect(v({ billing_contract_start_month: 13 })).toThrow(/billing_contract_start_month/);
    expect(v({ base_fee: { amount: 12.9, interval: "month" } })).not.toThrow();
    expect(v({ base_fee: { amount: -1 } })).toThrow(/base_fee.amount/);
    expect(v({ base_fee: { amount: 1, interval: "week" } })).toThrow(/base_fee.interval/);
  });
});

describe("base fee", () => {
  const start = periodRange("billing", now, TZ, 1, 0, 15).start;
  it("counts the running day whole and prorates by the interval", () => {
    const f = baseFee({ amount: 12.9, interval: "month" }, start, now, TZ)!;
    expect(f.days).toBe(18);
    expect(f.value).toBeCloseTo((12.9 * 18) / (365 / 12), 6);
  });
  it("counts the days of a finished period", () => {
    const r = periodRange("billing", now, TZ, 1, -1, 15);
    expect(baseFee({ amount: 365, interval: "year" }, r.start, r.end, TZ)!.value).toBeCloseTo(31, 6);
    expect(baseFee({ amount: 1, interval: "day" }, r.start, r.end, TZ)!.days).toBe(31);
  });
  it("is off without a positive amount", () => {
    expect(baseFee(undefined, start, now, TZ)).toBeUndefined();
    expect(baseFee({ interval: "day" }, start, now, TZ)).toBeUndefined();
    expect(baseFee({ amount: 0 }, start, now, TZ)).toBeUndefined();
  });
});

describe("contract year", () => {
  it("starts on the contract month and billing day, this year or the year before", () => {
    expect(contractYearStart(now, TZ, 3, 15)).toEqual([2026, 3, 15]);
    expect(contractYearStart(now, TZ, 12, 15)).toEqual([2025, 12, 15]);
    expect(contractYearStart(now, TZ, 12, 2)).toEqual([2026, 12, 2]);
  });
});
