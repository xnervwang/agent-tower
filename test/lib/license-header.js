// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The license header a source file of this repository starts with, after its #! line if it has one. Its years are
 * the year the file was made, or, for a file changed in a later year, the year it was made and the latest year it was
 * changed, joined by a hyphen with no spaces: "2026", "2026-2027". The rest of the three lines is always the same.
 *
 *   FIRST                  the year the repository's first files were made; no header names an earlier one
 *   header(years)          the three lines, each ending in a newline, with `years` as years() gives them
 *   years(made, year)      the years of a file made in `made` and written in `year`: "2027" for one made that year,
 *                          "2026-2027" for one made before it
 *   read(text, latest)     { years, made, last, length } of the header `text` starts with, or null when it starts
 *                          with none of these shapes: one year from FIRST to `latest`, or two, the first from FIRST
 *                          and before the second, the second no later than `latest`
 *   latestYear(now)        the latest year a clock anywhere shows at `now`, for `latest`: a file written on a clock
 *                          east of this machine's zone can already carry the next year
 *   thisYear(now)          the year of this machine's clock, the one a file written here takes
 *   restamp(text, year)    `text` with the years of its header made those of a file changed in `year`; as it is when it
 *                          starts with no header of these shapes
 */
const FIRST = 2026;
/* The farthest zone east of UTC, UTC+14, is 14 hours ahead of it. */
const AHEAD_MS = 14 * 3600e3;
const SHAPE = /^\/\/ BSD 3-Clause License\n\/\/ Copyright \(c\) (\d{4})(?:-(\d{4}))?, Xnerv Wang\n\/\/ All rights reserved\.\n/;

const header = (years) => `// BSD 3-Clause License\n// Copyright (c) ${years}, Xnerv Wang\n// All rights reserved.\n`;
const years = (made, year) => (Number(made) < Number(year) ? `${made}-${year}` : String(year));
const latestYear = (now = Date.now()) => new Date(now + AHEAD_MS).getUTCFullYear();
const thisYear = (now = Date.now()) => new Date(now).getFullYear();

function read(text, latest = latestYear()) {
  const m = SHAPE.exec(String(text));
  if (!m) return null;
  const made = Number(m[1]);
  const last = m[2] === undefined ? made : Number(m[2]);
  const fits = made >= FIRST && last <= latest && (m[2] === undefined || made < last);
  return fits ? { years: m[2] === undefined ? m[1] : `${m[1]}-${m[2]}`, made, last, length: m[0].length } : null;
}

function restamp(text, year = thisYear()) {
  const had = read(text, Math.max(year, latestYear()));
  return had ? header(years(had.made, year)) + text.slice(had.length) : text;
}

module.exports = { FIRST, header, years, read, latestYear, thisYear, restamp };
