/**
 * Job Radar retention: how long an inactive opening nobody marked is kept, from NAYA_RADAR_RETENTION_DAYS
 * (default 14 days). No database: the purge itself is covered in naya-radar.test.ts.
 */
import { describe, expect, test } from "bun:test";
import { RADAR_RETENTION_DAYS, RADAR_RETENTION_DAYS_MAX, radarRetentionDays } from "./modules/naya/radar-sync.js";

describe("NAYA_RADAR_RETENTION_DAYS", () => {
  test("unset or empty: 14 days", () => {
    expect(RADAR_RETENTION_DAYS).toBe(14);
    expect(radarRetentionDays(undefined)).toBe(14);
    expect(radarRetentionDays("")).toBe(14);
    expect(radarRetentionDays("   ")).toBe(14);
  });

  test("a whole number of days from 1 is taken as is", () => {
    expect(radarRetentionDays("1")).toBe(1);
    expect(radarRetentionDays("30")).toBe(30);
    expect(radarRetentionDays(" 21 ")).toBe(21);
  });

  test("zero, negative, fractions and words fall back to 14", () => {
    for (const value of ["0", "-5", "7.5", "1e3", "14d", "abc"]) expect([value, radarRetentionDays(value)]).toEqual([value, 14]);
  });

  test("more than ten years is cut to ten years", () => {
    expect(RADAR_RETENTION_DAYS_MAX).toBe(3650);
    expect(radarRetentionDays("3650")).toBe(3650);
    expect(radarRetentionDays("999999999")).toBe(3650);
  });

  test("reads the environment when called without a value", () => {
    const before = process.env.NAYA_RADAR_RETENTION_DAYS;
    try {
      process.env.NAYA_RADAR_RETENTION_DAYS = "45";
      expect(radarRetentionDays()).toBe(45);
      delete process.env.NAYA_RADAR_RETENTION_DAYS;
      expect(radarRetentionDays()).toBe(14);
    } finally {
      if (before === undefined) delete process.env.NAYA_RADAR_RETENTION_DAYS;
      else process.env.NAYA_RADAR_RETENTION_DAYS = before;
    }
  });
});
