// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A source map (version 3, https://sourcemaps.info/spec.html) read for the long run's report, so that a place in a
 * bundle made smaller (the chat pages' chat/bundle/page.js, build/pack-stage.js) is named by the file and line it came
 * from. A place maps to the last segment of its generated line at or before its column.
 *
 *   create(map)                 { at(line, column) }: `map` the parsed map; lines and columns count from 0, as the
 *                               DevTools protocol's call frames do. at() gives { source, line, column, name } (line and
 *                               column of the source, from 0; name '' where the segment has none), or null
 *   decode(mappings)            the mappings as [[[genColumn, source, line, column, name?], ...], ...] by generated line
 */
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const DIGIT = new Map([...B64].map((c, i) => [c, i]));

/* The numbers of one segment, from its base-64 VLQs. */
function vlqs(text) {
  const out = [];
  let value = 0, shift = 0;
  for (const c of text) {
    const d = DIGIT.get(c);
    if (d === undefined) return out;
    value += (d & 31) << shift;
    if (d & 32) { shift += 5; continue; }
    out.push(value & 1 ? -(value >>> 1) : value >>> 1);
    value = 0; shift = 0;
  }
  return out;
}

function decode(mappings) {
  const lines = [];
  let source = 0, line = 0, column = 0, name = 0;
  for (const text of String(mappings || '').split(';')) {
    const segs = [];
    let gen = 0;
    for (const seg of text.split(',')) {
      if (!seg) continue;
      const v = vlqs(seg);
      if (!v.length) continue;
      gen += v[0];
      if (v.length >= 4) {
        source += v[1]; line += v[2]; column += v[3];
        if (v.length >= 5) { name += v[4]; segs.push([gen, source, line, column, name]); } else segs.push([gen, source, line, column]);
      }
    }
    lines.push(segs);
  }
  return lines;
}

function create(map) {
  const m = map || {};
  const lines = decode(m.mappings);
  const sources = Array.isArray(m.sources) ? m.sources : [];
  const names = Array.isArray(m.names) ? m.names : [];
  return {
    at(line, column) {
      const segs = lines[line];
      if (!segs || !segs.length) return null;
      let lo = 0, hi = segs.length - 1, best = -1;
      while (lo <= hi) { const mid = (lo + hi) >> 1; if (segs[mid][0] <= column) { best = mid; lo = mid + 1; } else hi = mid - 1; }
      if (best < 0) return null;
      const s = segs[best];
      return { source: String(sources[s[1]] || ''), line: s[2], column: s[3], name: s.length >= 5 ? String(names[s[4]] || '') : '' };
    },
  };
}

module.exports = { create, decode, vlqs };
