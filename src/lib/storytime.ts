// Story time: reading the dates writers put on chapters and events ("1893-05-03", "05-03", "3 May 1893",
// "spring 1893", "Year 3, autumn", "Day 12") and laying the chapters out on one axis of days,
// so the timeline can show the book's pacing: gaps, overlaps and flashbacks.

export type Precision = "day" | "month" | "season" | "year";

export interface ParsedDate {
  /** astronomical year (1 BC is 0); missing when the writer gave none ("05-03", "3 May") */
  year?: number;
  /** 1..12 */
  month?: number;
  day?: number;
  precision: Precision;
  /** written as "Year 3" rather than "3" or "1893" */
  yearWord?: boolean;
  /** written as "Day 12": a count of days, not a calendar date */
  dayCount?: number;
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11,
  dec: 12, december: 12,
};
/** the month a season starts in (northern hemisphere, as most novels are) */
const SEASONS: Record<string, number> = { spring: 3, summer: 6, autumn: 9, fall: 9, winter: 12 };
const FILLER = new Set(["of", "the", "on", "in", "at", "around", "about", "c", "ca", "circa", "early", "mid", "late", "st", "nd", "rd", "th"]);
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** reads one date as a writer might write it; null when it isn't a date this can place */
export function parseStoryDate(input: string | null | undefined): ParsedDate | null {
  const s = (input ?? "").trim();
  if (!s) return null;

  // ISO and its shortenings: 1893-05-03, 1893-05, 1893/05/03, -0300-01-01, and the classics' year-less 05-03
  const iso = s.match(/^(-?\d{1,6})[-/](\d{1,2})(?:[-/](\d{1,2}))?(?:[T ].*)?$/);
  if (iso) {
    const [a, b, c] = [iso[1], iso[2], iso[3]];
    if (c === undefined && a.replace("-", "").length <= 2) {
      // MM-DD, no year
      const month = +a, day = +b;
      return validMonthDay(month, day) ? { month, day, precision: "day" } : null;
    }
    const year = +a, month = +b;
    if (month < 1 || month > 12) return null;
    if (c === undefined) return { year, month, precision: "month" };
    return validMonthDay(month, +c) ? { year, month, day: +c, precision: "day" } : null;
  }

  const tokens = s.toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, "$1").match(/[a-z]+|\d+/g);
  if (!tokens) return null;
  let year: number | undefined, month: number | undefined, day: number | undefined, season: number | undefined;
  let yearWord = false, dayCount: number | undefined, era = 0;
  const loose: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const next = tokens[i + 1];
    if (t === "year" && next && /^\d+$/.test(next)) { year = +next; yearWord = true; i++; continue; }
    if (t === "day" && next && /^\d+$/.test(next)) { dayCount = +next; i++; continue; }
    if (t in MONTHS) { if (month !== undefined) return null; month = MONTHS[t]; continue; }
    if (t in SEASONS) { season = SEASONS[t]; continue; }
    if (t === "bc" || t === "bce") { era = -1; continue; }
    if (t === "ad" || t === "ce") { era = 1; continue; }
    if (/^\d+$/.test(t)) { loose.push(t); continue; }
    if (FILLER.has(t)) continue;
    return null; // a word this doesn't know: better to leave the date unplaced than to misplace it
  }
  // next to a month, the first one- or two-digit number is the day ("3 May", "May 3, 1893"); any other number is the year
  if (month !== undefined) {
    const k = loose.findIndex((n) => n.length <= 2 && +n >= 1 && +n <= 31);
    if (k >= 0) day = +loose.splice(k, 1)[0];
  }
  for (const n of loose) {
    if (year !== undefined) return null;
    year = +n;
  }
  if (year !== undefined && era === -1) year = 1 - year;
  if (dayCount !== undefined) {
    if (month !== undefined || day !== undefined) return null;
    if (dayCount < 1) return null;
    return { ...(year !== undefined ? { year } : {}), precision: "day", dayCount, ...(yearWord ? { yearWord } : {}) };
  }
  if (month !== undefined) {
    if (day !== undefined && !validMonthDay(month, day)) return null;
    if (day === undefined && year === undefined) return { month, precision: "month" };
    return { ...(year !== undefined ? { year } : {}), month, ...(day !== undefined ? { day } : {}), precision: day !== undefined ? "day" : "month", ...(yearWord ? { yearWord } : {}) };
  }
  if (season !== undefined) return { ...(year !== undefined ? { year } : {}), month: season, precision: "season", ...(yearWord ? { yearWord } : {}) };
  if (year !== undefined) {
    // a lone small number ("12") is too ambiguous to be a year unless the writer said "Year 12" or gave an era
    if (!yearWord && era === 0 && year < 100) return null;
    return { year, precision: "year", ...(yearWord ? { yearWord } : {}) };
  }
  return null;
}

function validMonthDay(month: number, day: number): boolean {
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(2000, month);
}

function daysInMonth(year: number, month: number): number {
  return [31, isLeap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}
function isLeap(y: number) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }

/** days since 1970-01-01 in the proleptic Gregorian calendar, for any year (H. Hinnant's algorithm) */
export function dayNumber(year: number, month: number, day: number): number {
  const y = year - (month <= 2 ? 1 : 0);
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const mp = (month + 9) % 12;
  const doy = Math.floor((153 * mp + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function civilDate(days: number): { year: number; month: number; day: number } {
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  return { year: yoe + era * 400 + (month <= 2 ? 1 : 0), month, day };
}

/** the first and last day a date covers, once it has a year */
export function dateRange(d: ParsedDate, year: number): [number, number] {
  if (d.dayCount !== undefined) {
    const start = dayNumber(year, 1, 1) + d.dayCount - 1;
    return [start, start];
  }
  switch (d.precision) {
    case "day": {
      const day = Math.min(d.day!, daysInMonth(year, d.month!));
      const n = dayNumber(year, d.month!, day);
      return [n, n];
    }
    case "month": return [dayNumber(year, d.month!, 1), dayNumber(year, d.month!, daysInMonth(year, d.month!))];
    case "season": {
      const end = civilDate(dayNumber(year, d.month!, 1) + 92);
      return [dayNumber(year, d.month!, 1), dayNumber(end.year, end.month, 1) - 1];
    }
    case "year": return [dayNumber(year, 1, 1), dayNumber(year, 12, 31)];
  }
}

/** a year-less date in the year that puts it nearest `near`: a story usually moves on, a little at a time */
export function placeNear(d: ParsedDate, near: number): [number, number] {
  if (d.year !== undefined) return dateRange(d, d.year);
  // "Day 12" counts from the story's first day, whatever the calendar
  if (d.dayCount !== undefined) return dateRange(d, NOMINAL_YEAR);
  const y = civilDate(near).year;
  let best: [number, number] = dateRange(d, y);
  for (const cand of [y - 1, y + 1]) {
    const r = dateRange(d, cand);
    if (Math.abs(r[0] - near) < Math.abs(best[0] - near)) best = r;
  }
  return best;
}

// ---------- the book's chapters on one axis ----------

export interface ChapterDates {
  id: string;
  dateStart?: string;
  dateEnd?: string;
  /** the dates of its events, used when the chapter itself has none, and to stretch its span */
  eventDates?: (string | undefined | null)[];
}

export interface PlacedChapter {
  id: string;
  index: number;
  /** first and last day the chapter covers (days since 1970-01-01) */
  start: number;
  end: number;
  /** wholly earlier than the chapter before it */
  flashback: boolean;
  /** goes back into time the chapter before it covered */
  overlap: boolean;
  /** days of story time skipped since the previous dated chapter ended (0 when none) */
  gap: number;
}

export interface StoryTime {
  /** dates: the chapters on a time axis; order: too few dates, so the strip shows reading order */
  mode: "dates" | "order";
  /** one per chapter, in reading order; null for a chapter without dates */
  chapters: (PlacedChapter | null)[];
  min: number;
  max: number;
  /** some date had a year; when none did, labels leave the year out */
  hasYears: boolean;
  yearWord: boolean;
  /** every date was a "Day N" count */
  dayCounts: boolean;
  dated: number;
  /** the day "Day 1" falls on, for stories counted in days */
  origin: number;
}

/** a nominal year for stories without years: a leap year, so 02-29 still has a day */
const NOMINAL_YEAR = 2000;

export function storyTime(chapters: ChapterDates[]): StoryTime {
  const parsed = chapters.map((c) => ({
    start: parseStoryDate(c.dateStart),
    end: parseStoryDate(c.dateEnd),
    events: (c.eventDates || []).map((d) => parseStoryDate(d)).filter((d): d is ParsedDate => !!d),
  }));
  const all = parsed.flatMap((p) => [p.start, p.end, ...p.events]).filter((d): d is ParsedDate => !!d);
  const firstYear = all.find((d) => d.year !== undefined)?.year;
  const hasYears = firstYear !== undefined;
  const yearWord = all.some((d) => d.yearWord);
  const dayCounts = all.length > 0 && all.every((d) => d.dayCount !== undefined);

  let cursor = dayNumber(firstYear ?? NOMINAL_YEAR, 1, 1);
  // with no years at all, start the nominal year at the book's first date so it doesn't wrap into the year before
  if (!hasYears && all[0]) cursor = dateRange(all[0], NOMINAL_YEAR)[0];

  const out: (PlacedChapter | null)[] = [];
  let prev: PlacedChapter | null = null;
  parsed.forEach((p, index) => {
    // the chapter's own dates when it has them; otherwise the span of its events' dates
    const own = p.start || p.end;
    const first = own ? (p.start ?? p.end)! : p.events[0];
    if (!first) { out.push(null); return; }
    const [start0, end0] = placeNear(first, cursor);
    let start = start0;
    let end = end0;
    if (own && p.end && p.start) {
      let [, e1] = placeNear(p.end, start0);
      // "12-28" to "01-03" runs into the new year
      if (e1 < start0) e1 = dateRange(p.end, civilDate(start0).year + 1)[1];
      end = Math.max(end, e1);
    }
    if (!own) {
      for (const e of p.events.slice(1)) {
        const [a, b] = placeNear(e, start0);
        start = Math.min(start, a);
        end = Math.max(end, b);
      }
    }
    const flashback = !!prev && end < prev.start;
    const placed: PlacedChapter = {
      id: chapters[index].id, index, start, end, flashback,
      overlap: !!prev && !flashback && start < prev.end,
      gap: prev ? Math.max(0, start - prev.end - 1) : 0,
    };
    out.push(placed);
    prev = placed;
    cursor = start;
  });

  const placed = out.filter((c): c is PlacedChapter => !!c);
  const dated = placed.length;
  const mode = dated >= 2 && dated >= chapters.length / 2 ? "dates" : "order";
  return {
    mode, chapters: out, hasYears, yearWord, dayCounts, dated, origin: dayNumber(NOMINAL_YEAR, 1, 1),
    min: placed.length ? Math.min(...placed.map((c) => c.start)) : 0,
    max: placed.length ? Math.max(...placed.map((c) => c.end)) : 0,
  };
}

// ---------- labels ----------

export interface LabelStyle { hasYears: boolean; yearWord?: boolean; dayCounts?: boolean; origin?: number }

function yearText(y: number, yearWord?: boolean): string {
  if (yearWord) return `Year ${y}`;
  return y <= 0 ? `${1 - y} BC` : String(y);
}

/** "3 May 1893", or "3 May" in a story without years */
export function dayLabel(days: number, style: LabelStyle): string {
  if (style.dayCounts) return `Day ${days - (style.origin ?? days) + 1}`;
  const { year, month, day } = civilDate(days);
  return `${day} ${MONTH_SHORT[month - 1]}${style.hasYears ? ` ${yearText(year, style.yearWord)}` : ""}`;
}

/** a chapter's span, compactly: "3–16 May", "16 May – 30 Jun", "4 Oct" */
export function spanLabel(start: number, end: number, style: LabelStyle): string {
  if (start === end) return dayLabel(start, style);
  if (style.dayCounts) return `${dayLabel(start, style)}–${end - (style.origin ?? start) + 1}`;
  const a = civilDate(start), b = civilDate(end);
  const y = (d: { year: number }) => (style.hasYears ? ` ${yearText(d.year, style.yearWord)}` : "");
  if (a.year === b.year && a.month === b.month) return `${a.day}–${b.day} ${MONTH_SHORT[a.month - 1]}${y(a)}`;
  if (a.year === b.year) return `${a.day} ${MONTH_SHORT[a.month - 1]} – ${b.day} ${MONTH_SHORT[b.month - 1]}${y(a)}`;
  return `${dayLabel(start, style)} – ${dayLabel(end, style)}`;
}

/** how long a stretch of days is, in words: "3 days", "5 weeks", "4 months", "2 years" */
export function durationLabel(days: number): string {
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  if (days < 14) return plural(days, "day");
  if (days < 61) return plural(Math.round(days / 7), "week");
  if (days < 548) return plural(Math.round(days / 30.44), "month");
  return plural(Math.round(days / 365.25), "year");
}

/** a date as the writer typed it, made readable where it's a form this knows ("05-03" → "3 May") */
export function formatStoryDate(input: string | null | undefined): string {
  const raw = (input ?? "").trim();
  const d = parseStoryDate(raw);
  if (!d || d.dayCount !== undefined || !/^-?\d/.test(raw)) return raw;
  const y = d.year !== undefined ? ` ${yearText(d.year, d.yearWord)}` : "";
  if (d.precision === "day") return `${d.day} ${MONTH_SHORT[d.month! - 1]}${y}`;
  if (d.precision === "month") return `${MONTH_SHORT[d.month! - 1]}${y}`;
  return raw;
}

export interface Tick { day: number; label: string; major: boolean }

/** axis marks between `min` and `max`: years, months or days, whichever gives a readable handful */
export function ticks(min: number, max: number, style: LabelStyle, most = 8): Tick[] {
  const span = Math.max(1, max - min);
  const out: Tick[] = [];
  if (style.dayCounts) {
    const step = niceStep(span / most, [1, 2, 5, 7, 10, 14, 20, 25, 50, 100, 200, 500, 1000]);
    const origin = style.origin ?? min;
    for (let d = origin + Math.ceil((min - origin) / step) * step; d <= max; d += step) out.push({ day: d, label: `Day ${d - origin + 1}`, major: false });
    return out;
  }
  const a = civilDate(min), b = civilDate(max);
  const years = span / 365.25;
  if (years > most / 2) {
    const step = niceStep(years / most, [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000]);
    for (let y = Math.ceil(a.year / step) * step; y <= b.year; y += step) {
      const day = dayNumber(y, 1, 1);
      if (day >= min) out.push({ day, label: style.hasYears ? yearText(y, style.yearWord) : "", major: true });
    }
    return out.filter((t) => t.label);
  }
  if (span > 45) {
    const months = (b.year - a.year) * 12 + b.month - a.month + 1;
    const step = niceStep(months / most, [1, 2, 3, 6]);
    for (let i = 0; i <= months; i++) {
      const m0 = a.month - 1 + i;
      const y = a.year + Math.floor(m0 / 12), m = (m0 % 12) + 1;
      const day = dayNumber(y, m, 1);
      if (day < min || day > max || (m - 1) % step !== 0) continue;
      const major = m === 1 && style.hasYears;
      out.push({ day, label: major ? yearText(y, style.yearWord) : MONTH_SHORT[m - 1], major });
    }
    return out;
  }
  const step = niceStep(span / most, [1, 2, 7, 14]);
  for (let d = min; d <= max; d += step) {
    const c = civilDate(d);
    out.push({ day: d, label: `${c.day} ${MONTH_SHORT[c.month - 1]}`, major: c.day === 1 });
  }
  return out;
}

function niceStep(raw: number, steps: number[]): number {
  return steps.find((s) => s >= raw) ?? steps[steps.length - 1];
}

// ---------- the strip's axis ----------

export interface Axis {
  /** where a day falls across the strip, 0..1 */
  x: (day: number) => number;
  /** stretches with no chapter in them, long enough to squeeze to a sliver so the rest of the book has room */
  breaks: { from: number; to: number; x0: number; x1: number }[];
  /** the stretches drawn to scale */
  segments: { from: number; to: number; x0: number; x1: number }[];
}

/** how much of the strip a squeezed stretch takes */
export const BREAK_SHARE = 0.04;

/**
 * a time axis for the chapters' spans (`end` inclusive). A long empty stretch (a prologue years before, a jump
 * of months) is squeezed to a sliver, so the chapters around it aren't crushed into a corner.
 */
export function storyAxis(spans: { start: number; end: number }[], min: number, max: number): Axis {
  const total = Math.max(1, max + 1 - min);
  const runs: [number, number][] = [];
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    const last = runs[runs.length - 1];
    if (last && s.start <= last[1]) last[1] = Math.max(last[1], s.end + 1);
    else runs.push([s.start, s.end + 1]);
  }
  const gaps: [number, number][] = [];
  for (let i = 1; i < runs.length; i++) {
    const g = runs[i][0] - runs[i - 1][1];
    if (g > 21 && g > total * 0.2) gaps.push([runs[i - 1][1], runs[i][0]]);
  }
  const squeezed = gaps.reduce((n, [a, b]) => n + (b - a), 0);
  const scale = (1 - gaps.length * BREAK_SHARE) / (total - squeezed);
  const segments: Axis["segments"] = [];
  const breaks: Axis["breaks"] = [];
  let from = min, x = 0;
  for (const [a, b] of gaps) {
    segments.push({ from, to: a, x0: x, x1: x + (a - from) * scale });
    x += (a - from) * scale;
    breaks.push({ from: a, to: b, x0: x, x1: x + BREAK_SHARE });
    x += BREAK_SHARE;
    from = b;
  }
  segments.push({ from, to: max + 1, x0: x, x1: 1 });
  const at = (d: number) => {
    for (const s of [...segments, ...breaks]) {
      if (d >= s.from && d <= s.to) return s.to === s.from ? s.x0 : s.x0 + ((d - s.from) / (s.to - s.from)) * (s.x1 - s.x0);
    }
    return d < min ? 0 : 1;
  };
  return { x: at, breaks, segments };
}
