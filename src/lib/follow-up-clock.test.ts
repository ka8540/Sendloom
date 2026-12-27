import { describe, expect, it } from "vitest";
import { followUpWindow, validFollowUpClock } from "./follow-up-clock";
import { followUpTimingLabel, formatFollowUpTime } from "./follow-up-delay";

describe("follow-up clock", () => {
  const plan = { delayMinutes: 1440, timeZone: "America/Phoenix", sendTime: "09:15:27" };
  it.each([
    ["2026-12-26T23:00:00Z", "2026-12-27T16:15:27Z"],
    ["2026-12-27T06:59:59Z", "2026-12-27T16:15:27Z"],
    ["2026-12-27T07:00:00Z", "2026-12-28T16:15:27Z"]
  ])("counts local dates from each confirmed send at %s", (start, expected) => {
    expect(followUpWindow(Date.parse(start), plan)?.earliest).toBe(Date.parse(expected));
  });

  it.each([
    ["2026-03-07T18:00:00Z", "02:30:05", "2026-03-08T07:30:05Z"],
    ["2026-10-31T18:00:00Z", "01:30:05", "2026-11-01T05:30:05Z"],
    ["2026-03-07T18:00:00Z", "09:00:00", "2026-03-08T13:00:00Z"]
  ])("resolves missing and repeated times exactly once for %s", (start, sendTime, expected) => {
    const bounds = followUpWindow(Date.parse(start), { ...plan, sendTime, timeZone: "America/New_York" });
    expect(bounds?.earliest).toBe(Date.parse(expected));
  });

  it("keeps the last second of day ten and expires at local midnight", () => {
    expect(
      followUpWindow(Date.parse("2026-12-26T22:00:00Z"), {
        ...plan,
        delayMinutes: 14400,
        sendTime: "23:59:59"
      })
    ).toEqual({
      earliest: Date.parse("2027-01-06T06:59:59Z"),
      expires: Date.parse("2027-01-06T07:00:00Z")
    });
  });
  it("honors an administrator's minimum wait even for a morning clock", () => {
    const start = Date.parse("2026-12-26T23:00:00Z");
    expect(followUpWindow(start, plan, 1440)?.earliest).toBe(start + 86400000);
  });
  it.each([null, 1440, 4320, 14400])("preserves the elapsed timer for unclocked plans (%s)", (delayMinutes) => {
    const start = Date.parse("2026-03-07T18:00:00.890Z");
    expect(followUpWindow(start, { delayMinutes, sendTime: null, timeZone: null })).toEqual({
      earliest: start + (delayMinutes ?? 1440) * 60000,
      expires: start + 11 * 86400000
    });
  });
  it.each(["9:15", "09:15", "24:00:00", "13:60:30", "13:01:60", "09:00:00 PM", ""])(
    "rejects malformed time %s",
    (sendTime) => {
      expect(validFollowUpClock({ ...plan, sendTime })).toBe(false);
    }
  );
  it("rejects incomplete clocks and invalid zones or delays", () => {
    expect(validFollowUpClock({ timeZone: "UTC" })).toBe(false);
    expect(validFollowUpClock({ sendTime: "00:00:00" })).toBe(false);
    expect(followUpWindow(0, { ...plan, timeZone: "Fake/Zone" })).toBeNull();
    expect(followUpWindow(0, { ...plan, delayMinutes: 14401 })).toBeNull();
  });
  it("shows midnight, noon, and seconds consistently in Review and the run card", () => {
    expect(formatFollowUpTime("00:00:00")).toBe("12:00:00 AM");
    expect(formatFollowUpTime("12:00:00")).toBe("12:00:00 PM");
    expect(followUpTimingLabel(4320, "14:45:30", "America/Phoenix")).toBe(
      "three days later at 02:45:30 PM (America/Phoenix)"
    );
    expect(followUpTimingLabel(1440)).toBe("one day after each send");
  });
});
