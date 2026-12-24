// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A chart of one metric over the long run's time (test/longhaul/report.js), drawn into pixels here and written as a
 * PNG with test/vscode/lib/pixels.js, so that the report needs no browser and no package. The text is drawn with a
 * 5 by 7 bitmap font of the digits, the capital letters and a few marks (small letters are drawn as capitals), at twice
 * its size.
 *
 * draw({ title, unit, points, warmupHours, fit, reloads }) returns the PNG's bytes: the regular samples as a blue line,
 * the samples just before and after each reload as orange dots, each reload as a dashed grey line, the warm-up shaded,
 * and the fitted line in red over the hours after it.
 */
const { encode } = require('../vscode/lib/pixels');

const GLYPHS = {
  0: '01110,10001,10011,10101,11001,10001,01110', 1: '00100,01100,00100,00100,00100,00100,01110',
  2: '01110,10001,00001,00010,00100,01000,11111', 3: '11111,00010,00100,00010,00001,10001,01110',
  4: '00010,00110,01010,10010,11111,00010,00010', 5: '11111,10000,11110,00001,00001,10001,01110',
  6: '00110,01000,10000,11110,10001,10001,01110', 7: '11111,00001,00010,00100,01000,01000,01000',
  8: '01110,10001,10001,01110,10001,10001,01110', 9: '01110,10001,10001,01111,00001,00010,01100',
  A: '01110,10001,10001,11111,10001,10001,10001', B: '11110,10001,10001,11110,10001,10001,11110',
  C: '01110,10001,10000,10000,10000,10001,01110', D: '11100,10010,10001,10001,10001,10010,11100',
  E: '11111,10000,10000,11110,10000,10000,11111', F: '11111,10000,10000,11110,10000,10000,10000',
  G: '01110,10001,10000,10111,10001,10001,01111', H: '10001,10001,10001,11111,10001,10001,10001',
  I: '01110,00100,00100,00100,00100,00100,01110', J: '00111,00010,00010,00010,00010,10010,01100',
  K: '10001,10010,10100,11000,10100,10010,10001', L: '10000,10000,10000,10000,10000,10000,11111',
  M: '10001,11011,10101,10101,10001,10001,10001', N: '10001,10001,11001,10101,10011,10001,10001',
  O: '01110,10001,10001,10001,10001,10001,01110', P: '11110,10001,10001,11110,10000,10000,10000',
  Q: '01110,10001,10001,10001,10101,10010,01101', R: '11110,10001,10001,11110,10100,10010,10001',
  S: '01111,10000,10000,01110,00001,00001,11110', T: '11111,00100,00100,00100,00100,00100,00100',
  U: '10001,10001,10001,10001,10001,10001,01110', V: '10001,10001,10001,10001,10001,01010,00100',
  W: '10001,10001,10001,10101,10101,10101,01010', X: '10001,10001,01010,00100,01010,10001,10001',
  Y: '10001,10001,10001,01010,00100,00100,00100', Z: '11111,00001,00010,00100,01000,10000,11111',
  ' ': '00000,00000,00000,00000,00000,00000,00000', '.': '00000,00000,00000,00000,00000,01100,01100',
  ',': '00000,00000,00000,00000,01100,00100,01000', ':': '00000,01100,01100,00000,01100,01100,00000',
  '-': '00000,00000,00000,11111,00000,00000,00000', _: '00000,00000,00000,00000,00000,00000,11111',
  '/': '00000,00001,00010,00100,01000,10000,00000', '(': '00010,00100,01000,01000,01000,00100,00010',
  ')': '01000,00100,00010,00010,00010,00100,01000', '%': '11000,11001,00010,00100,01000,10011,00011',
  '+': '00000,00100,00100,11111,00100,00100,00000', '=': '00000,00000,11111,00000,11111,00000,00000',
  "'": '01100,00100,01000,00000,00000,00000,00000', '?': '01110,10001,00001,00010,00100,00000,00100',
  '#': '01010,01010,11111,01010,11111,01010,01010', '>': '01000,00100,00010,00001,00010,00100,01000',
  '<': '00010,00100,01000,10000,01000,00100,00010', '*': '00000,00100,10101,01110,10101,00100,00000',
};
const SCALE = 2;
const ADVANCE = 6 * SCALE;

const COLORS = { bg: [255, 255, 255], axis: [60, 60, 60], grid: [225, 225, 225], text: [30, 30, 30], line: [31, 119, 180],
  reload: [255, 127, 14], fit: [214, 39, 40], warm: [242, 242, 242], dash: [150, 150, 150] };

/* A canvas of `width` by `height` RGBA pixels: { width, height, data, set(x, y, rgb) }. */
function canvas(width, height) {
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) { data[i * 4] = 255; data[i * 4 + 1] = 255; data[i * 4 + 2] = 255; data[i * 4 + 3] = 255; }
  const set = (x, y, c) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = (y * width + x) * 4;
    data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255;
  };
  return { width, height, data, set };
}

/* A line from (x0, y0) to (x1, y1), `w` pixels thick; `dash` draws every other `dash` pixels. */
function line(cv, x0, y0, x1, y1, c, w = 1, dash = 0) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) {
    if (dash && Math.floor(i / dash) % 2) continue;
    const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
    for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < w; dy++) cv.set(x + dx - (w >> 1), y + dy - (w >> 1), c);
  }
}

const rect = (cv, x0, y0, x1, y1, c) => { for (let y = Math.round(y0); y <= Math.round(y1); y++) for (let x = Math.round(x0); x <= Math.round(x1); x++) cv.set(x, y, c); };
const dot = (cv, x, y, c, r = 3) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r) cv.set(x + dx, y + dy, c); };

/* The width in pixels of `text` as text() draws it. */
const textWidth = (text) => String(text).length * ADVANCE;

/* Draws `text` with its top left at (x, y). */
function text(cv, x, y, s, c = COLORS.text) {
  let cx = x;
  for (const ch of String(s)) {
    const g = GLYPHS[ch] || GLYPHS[ch.toUpperCase()] || GLYPHS['?'];
    g.split(',').forEach((row, ry) => {
      for (let rx = 0; rx < 5; rx++) if (row[rx] === '1') rect(cv, cx + rx * SCALE, y + ry * SCALE, cx + rx * SCALE + SCALE - 1, y + ry * SCALE + SCALE - 1, c);
    });
    cx += ADVANCE;
  }
}

/* Round steps for an axis from `lo` to `hi`: about `want` of them. */
function ticks(lo, hi, want = 5) {
  if (!(hi > lo)) { const d = Math.abs(lo) || 1; lo -= d / 2; hi += d / 2; }
  const raw = (hi - lo) / want;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) || 10 * p;
  const out = [];
  /* The last tick is the first one at or above hi, so that the largest value is inside the axis. */
  for (let v = Math.floor(lo / step) * step; ; v += step) {
    out.push(Math.round(v / step) * step);
    if (v >= hi - step * 1e-9) break;
  }
  return { lo: out[0], hi: out[out.length - 1], step, values: out };
}

/* The axes' range: hours up to the last sample or reload; values of the samples and of the fitted line at both its ends,
   the line being drawn from the end of the warm-up to the last hour. */
function range({ points = [], fit = null, warmupHours = 0, reloads = [] }) {
  const vals = points.filter((p) => Number.isFinite(p.v)).map((p) => p.v);
  const hours = Math.max(0.1, ...points.map((p) => p.t), ...reloads);
  if (vals.length && fit && Number.isFinite(fit.slope)) for (const t of [Math.max(warmupHours, 0), hours]) vals.push(fit.intercept + fit.slope * t);
  return vals.length ? { lo: Math.min(...vals), hi: Math.max(...vals), hours } : { lo: 0, hi: 1, hours };
}

const label = (v) => (Math.abs(v) >= 1000 ? String(Math.round(v)) : String(Math.round(v * 100) / 100));

/* The chart's PNG bytes. points: [{ t (hours), v, kind }]; fit: { slope, intercept } or null; reloads: hours. */
function draw({ title, unit = '', points = [], warmupHours = 0, fit = null, reloads = [], note = '', width = 960, height = 440 }) {
  const cv = canvas(width, height);
  const L = 110, R = 24, T = 48, B = 64;
  const pw = width - L - R, ph = height - T - B;
  const span = range({ points, fit, warmupHours, reloads });
  const hours = span.hours;
  const tx = ticks(0, hours, Math.min(10, Math.max(3, Math.ceil(hours))));
  const ty = ticks(span.lo, span.hi, 5);
  const X = (t) => L + ((t - tx.lo) / (tx.hi - tx.lo)) * pw;
  const Y = (v) => T + ph - ((v - ty.lo) / (ty.hi - ty.lo)) * ph;
  text(cv, L, 12, title.slice(0, Math.floor((width - L) / ADVANCE)));
  if (warmupHours > 0) rect(cv, X(0), T, Math.min(X(warmupHours), L + pw), T + ph, COLORS.warm);
  for (const v of ty.values) {
    line(cv, L, Y(v), L + pw, Y(v), COLORS.grid);
    const s = label(v);
    text(cv, L - 8 - textWidth(s), Y(v) - 7, s);
  }
  for (const t of tx.values) {
    line(cv, X(t), T + ph, X(t), T + ph + 5, COLORS.axis);
    const s = `${label(t)}H`;
    text(cv, X(t) - textWidth(s) / 2, T + ph + 10, s);
  }
  for (const r of reloads) line(cv, X(r), T, X(r), T + ph, COLORS.dash, 1, 4);
  line(cv, L, T, L, T + ph, COLORS.axis, 2);
  line(cv, L, T + ph, L + pw, T + ph, COLORS.axis, 2);
  const regular = points.filter((p) => p.kind === 'sample');
  let last = null;
  for (const p of regular) {
    if (!Number.isFinite(p.v)) { last = null; continue; }
    if (last) line(cv, X(last.t), Y(last.v), X(p.t), Y(p.v), COLORS.line, 2);
    dot(cv, X(p.t), Y(p.v), COLORS.line, 2);
    last = p;
  }
  for (const p of points.filter((x) => x.kind !== 'sample' && Number.isFinite(x.v))) dot(cv, X(p.t), Y(p.v), COLORS.reload, 3);
  if (fit && Number.isFinite(fit.slope)) {
    const t0 = Math.max(warmupHours, tx.lo), t1 = hours;
    const clampY = (v) => Math.min(T + ph, Math.max(T, Y(v)));
    line(cv, X(t0), clampY(fit.intercept + fit.slope * t0), X(t1), clampY(fit.intercept + fit.slope * t1), COLORS.fit, 2);
  }
  text(cv, L, height - 24, `${unit ? `${unit}. ` : ''}${note}`.slice(0, Math.floor((width - L) / ADVANCE)));
  return encode(cv);
}

module.exports = { draw, ticks, range, textWidth, GLYPHS };
