// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/* Whether `text` is how the page writes a time of the last `withinMs` that it drew or drew again since (chat/media/kit.js
   stamp): HH:MM:SS, or, where the day turned between that time and the drawing, the time with its MM/DD in front, and
   the year in front of that where the year turned too. */
function drawnLately(text, now = Date.now(), withinMs = 60 * 60e3) {
  const m = /^(?:(?:(\d{4})\/)?(\d\d)\/(\d\d) )?(\d\d):(\d\d):(\d\d)$/.exec(String(text || ''));
  if (!m) return false;
  if (!m[2]) return true;
  const n = new Date(now);
  const t = new Date(m[1] ? Number(m[1]) : n.getFullYear(), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]));
  return t.getTime() <= now && now - t.getTime() <= withinMs && t.toDateString() !== n.toDateString() && !!m[1] === (t.getFullYear() !== n.getFullYear());
}

module.exports = { drawnLately };
