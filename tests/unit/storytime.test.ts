import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BREAK_SHARE, civilDate, dayLabel, dayNumber, durationLabel, formatStoryDate, parseStoryDate, spanLabel, storyAxis, storyTime, ticks,
} from "../../src/lib/storytime";
import type { ViewerStory } from "../../src/lib/types";

describe("parseStoryDate", () => {
  it.each([
    ["1893-05-03", { year: 1893, month: 5, day: 3, precision: "day" }],
    ["1893-5-3", { year: 1893, month: 5, day: 3, precision: "day" }],
    ["1893/05/03", { year: 1893, month: 5, day: 3, precision: "day" }],
    ["1893-05-03T10:30", { year: 1893, month: 5, day: 3, precision: "day" }],
    ["1893-05", { year: 1893, month: 5, precision: "month" }],
    ["1893", { year: 1893, precision: "year" }],
    ["05-03", { month: 5, day: 3, precision: "day" }],
    ["3 May 1893", { year: 1893, month: 5, day: 3, precision: "day" }],
    ["May 3, 1893", { year: 1893, month: 5, day: 3, precision: "day" }],
    ["May 3rd 1893", { year: 1893, month: 5, day: 3, precision: "day" }],
    ["the 3rd of May, 1893", { year: 1893, month: 5, day: 3, precision: "day" }],
    ["Sept. 12", { month: 9, day: 12, precision: "day" }],
    ["May 1893", { year: 1893, month: 5, precision: "month" }],
    ["October", { month: 10, precision: "month" }],
    ["spring 1893", { year: 1893, month: 3, precision: "season" }],
    ["Year 3, autumn", { year: 3, month: 9, precision: "season", yearWord: true }],
    ["Year 12", { year: 12, precision: "year", yearWord: true }],
    ["300 BC", { year: -299, precision: "year" }],
    ["Day 12", { precision: "day", dayCount: 12 }],
  ])("reads %j", (input, expected) => {
    expect(parseStoryDate(input)).toEqual(expected);
  });

  it.each(["", "   ", "the next morning", "soon after", "13-40", "1893-13-01", "02-30", "12", "May 3 and 4", "Day 0"])(
    "leaves %j unplaced",
    (input) => {
      expect(parseStoryDate(input)).toBeNull();
    },
  );

  it("handles empty values", () => {
    expect(parseStoryDate(undefined)).toBeNull();
    expect(parseStoryDate(null)).toBeNull();
  });
});

describe("day numbers", () => {
  it("count from 1970-01-01", () => {
    expect(dayNumber(1970, 1, 1)).toBe(0);
    expect(dayNumber(2000, 3, 1)).toBe(11017);
  });

  it("round-trip across centuries, leap days and BC years", () => {
    for (const [y, m, d] of [[1893, 5, 3], [2000, 2, 29], [1900, 3, 1], [-299, 6, 15], [3, 1, 1]]) {
      expect(civilDate(dayNumber(y, m, d))).toEqual({ year: y, month: m, day: d });
    }
  });
});

describe("storyTime", () => {
  it("lays dated chapters out in order, with their gaps", () => {
    const t = storyTime([
      { id: "a", dateStart: "1893-05-03", dateEnd: "1893-05-05" },
      { id: "b", dateStart: "1893-05-10", dateEnd: "1893-05-12" },
      { id: "c", dateStart: "1893-06-01" },
    ]);
    expect(t.mode).toBe("dates");
    expect(t.hasYears).toBe(true);
    const [a, b, c] = t.chapters;
    expect(b!.start - a!.end).toBe(5);
    expect(b!.gap).toBe(4);
    expect(c!.start).toBe(c!.end);
    expect(t.min).toBe(dayNumber(1893, 5, 3));
    expect(t.max).toBe(dayNumber(1893, 6, 1));
    expect(t.chapters.some((x) => x!.flashback || x!.overlap)).toBe(false);
  });

  it("marks flashbacks and overlaps", () => {
    const t = storyTime([
      { id: "a", dateStart: "1893-05-10", dateEnd: "1893-05-20" },
      { id: "b", dateStart: "1893-05-15", dateEnd: "1893-05-25" },
      { id: "c", dateStart: "1880-01-01", dateEnd: "1880-01-02" },
    ]);
    expect(t.chapters[1]).toMatchObject({ overlap: true, flashback: false });
    expect(t.chapters[2]).toMatchObject({ flashback: true, overlap: false });
  });

  it("doesn't call a chapter that picks up on the same day an overlap", () => {
    const t = storyTime([{ id: "a", dateStart: "05-01", dateEnd: "05-05" }, { id: "b", dateStart: "05-05", dateEnd: "05-08" }]);
    expect(t.chapters[1]).toMatchObject({ overlap: false, flashback: false, gap: 0 });
  });

  it("carries year-less dates into the next year when the story moves on past December", () => {
    const t = storyTime([
      { id: "a", dateStart: "11-20", dateEnd: "12-10" },
      { id: "b", dateStart: "12-20", dateEnd: "01-05" },
      { id: "c", dateStart: "02-01" },
    ]);
    expect(t.hasYears).toBe(false);
    const [a, b, c] = t.chapters;
    expect(b!.end - b!.start).toBe(16);
    expect(civilDate(c!.start).year).toBe(civilDate(a!.start).year + 1);
    expect(c!.flashback).toBe(false);
  });

  it("gives year-less dates the year of the dated chapters around them", () => {
    const t = storyTime([{ id: "a", dateStart: "3 May 1893" }, { id: "b", dateStart: "05-10" }]);
    expect(civilDate(t.chapters[1]!.start)).toEqual({ year: 1893, month: 5, day: 10 });
  });

  it("uses events' dates when a chapter has none of its own", () => {
    const t = storyTime([
      { id: "a", dateStart: "1893-05-01" },
      { id: "b", eventDates: ["1893-05-09", undefined, "1893-05-04", "nonsense"] },
    ]);
    expect(t.chapters[1]).toMatchObject({ start: dayNumber(1893, 5, 4), end: dayNumber(1893, 5, 9) });
  });

  it("falls back to reading order when too few chapters have dates", () => {
    const t = storyTime([{ id: "a", dateStart: "1893-05-01" }, { id: "b" }, { id: "c" }, { id: "d", dateStart: "later" }]);
    expect(t.mode).toBe("order");
    expect(t.dated).toBe(1);
    expect(t.chapters.filter(Boolean)).toHaveLength(1);
    expect(storyTime([]).mode).toBe("order");
  });

  it("counts days for stories told as Day 1, Day 2…", () => {
    const t = storyTime([{ id: "a", dateStart: "Day 1" }, { id: "b", dateStart: "Day 300" }, { id: "c", dateStart: "Day 5" }]);
    expect(t.dayCounts).toBe(true);
    expect(t.chapters[2]!.start - t.origin).toBe(4);
    expect(t.chapters[2]!.flashback).toBe(true);
    expect(dayLabel(t.chapters[1]!.start, t)).toBe("Day 300");
  });

  it("reads every classic without stumbling, and places Dracula's chapters", () => {
    for (const slug of ["dracula", "hound-of-the-baskervilles", "great-gatsby", "eighty-days"]) {
      const story: ViewerStory = JSON.parse(readFileSync(new URL(`../../web/stories/${slug}.json`, import.meta.url), "utf8"));
      const t = storyTime(story.chapters.map((c) => ({
        id: String(c.chapter), dateStart: c.dateStart ?? undefined, dateEnd: c.dateEnd ?? undefined, eventDates: c.events.map((e) => e.date),
      })));
      expect(t.chapters).toHaveLength(story.chapters.length);
      for (const c of t.chapters) if (c) expect(c.end).toBeGreaterThanOrEqual(c.start);
      if (slug === "dracula") {
        expect(t.mode).toBe("dates");
        expect(t.dated).toBe(27);
        // Mina's letters (chapter 5) step back into the weeks Jonathan's journal covered
        expect(t.chapters[4]!.overlap).toBe(true);
        expect(t.max - t.min).toBeGreaterThan(180);
        expect(t.max - t.min).toBeLessThan(200);
      }
      if (slug === "great-gatsby") expect(t.mode).toBe("order");
    }
  });
});

describe("labels", () => {
  const withYears = { hasYears: true };
  const noYears = { hasYears: false };
  it("say spans compactly", () => {
    expect(spanLabel(dayNumber(1893, 5, 3), dayNumber(1893, 5, 16), withYears)).toBe("3–16 May 1893");
    expect(spanLabel(dayNumber(1893, 5, 16), dayNumber(1893, 6, 30), noYears)).toBe("16 May – 30 Jun");
    expect(spanLabel(dayNumber(1893, 12, 28), dayNumber(1894, 1, 2), withYears)).toBe("28 Dec 1893 – 2 Jan 1894");
    expect(spanLabel(dayNumber(1893, 5, 3), dayNumber(1893, 5, 3), withYears)).toBe("3 May 1893");
    expect(dayLabel(dayNumber(-299, 1, 1), withYears)).toBe("1 Jan 300 BC");
  });

  it("make known date forms readable and leave the rest as written", () => {
    expect(formatStoryDate("05-03")).toBe("3 May");
    expect(formatStoryDate("1893-05-03")).toBe("3 May 1893");
    expect(formatStoryDate("1893-05")).toBe("May 1893");
    expect(formatStoryDate("Year 3, spring")).toBe("Year 3, spring");
    expect(formatStoryDate("the next morning")).toBe("the next morning");
    expect(formatStoryDate(undefined)).toBe("");
  });

  it("say durations in words", () => {
    expect(durationLabel(1)).toBe("1 day");
    expect(durationLabel(20)).toBe("3 weeks");
    expect(durationLabel(120)).toBe("4 months");
    expect(durationLabel(800)).toBe("2 years");
  });

  it("put a readable handful of ticks on the axis", () => {
    const months = ticks(dayNumber(1893, 5, 1), dayNumber(1893, 11, 6), noYears);
    expect(months.map((t) => t.label)).toEqual(["May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov"]);
    const years = ticks(dayNumber(1775, 3, 1), dayNumber(1793, 12, 1), withYears);
    expect(years.length).toBeGreaterThan(2);
    expect(years.length).toBeLessThanOrEqual(10);
    expect(years.every((t) => /^\d{4}$/.test(t.label))).toBe(true);
    const days = ticks(dayNumber(1893, 5, 1), dayNumber(1893, 5, 10), noYears);
    expect(days[0].label).toBe("1 May");
  });
});

describe("storyAxis", () => {
  it("is plain and linear when the chapters follow on", () => {
    const min = dayNumber(1893, 5, 1);
    const a = storyAxis([{ start: min, end: min + 9 }, { start: min + 10, end: min + 19 }], min, min + 19);
    expect(a.breaks).toHaveLength(0);
    expect(a.x(min)).toBe(0);
    expect(a.x(min + 10)).toBeCloseTo(0.5);
    expect(a.x(min + 20)).toBe(1);
  });

  it("squeezes a long empty stretch so the chapters after it get the room", () => {
    const min = dayNumber(1889, 5, 4);
    const oct = dayNumber(1889, 10, 13);
    const a = storyAxis([{ start: min, end: min }, { start: oct, end: oct + 7 }], min, oct + 7);
    expect(a.breaks).toHaveLength(1);
    expect(a.breaks[0].x1 - a.breaks[0].x0).toBeCloseTo(BREAK_SHARE);
    // October takes nearly the whole strip instead of a twentieth of it
    expect(a.x(oct + 8) - a.x(oct)).toBeGreaterThan(0.8);
    // and the axis still runs left to right
    const xs = [min, min + 1, min + 50, oct, oct + 4, oct + 8].map(a.x);
    expect([...xs].sort((p, q) => p - q)).toEqual(xs);
  });
});
