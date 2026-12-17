// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The pointer taken off what a chat page draws under it, for the window steps of test/vscode/chat/run.js. Moved out of
 * the page, to a corner of the window, the pointer leaves the page's last hover standing: the page's frame is not told
 * that the pointer has left it, and the row or answer it was on stays :hover. So the pointer is moved onto the page's
 * own left margin instead, onto the first of a few points down it where the page has nothing but the log or the body
 * under the pointer, and the step waits until the page has seen it there: the last element the page has under the
 * pointer is the one at that point.
 */

/* Where on the page's left margin the pointer may go: CSS pixels from the page's left, and shares of its height. */
const MARGIN_X = 3;
const HEIGHTS = Object.freeze([0.3, 0.5, 0.15, 0.7, 0.85]);

/* In the page: the first of points `at` ([[x, y]]) that has only the log or the body under it, else the first. */
function quietPoint(at) {
  const quiet = (e) => !!e && (e === document.body || e === document.documentElement || e.id === 'log');
  return at.find(([x, y]) => quiet(document.elementFromPoint(x, y))) || at[0];
}

/* In the page: whether the last element it has under the pointer is the one at point [x, y]. */
function seenAt([x, y]) {
  const at = document.elementFromPoint(x, y);
  const under = [...document.querySelectorAll(':hover')].pop() || null;
  return !!at && at === under;
}

/*
 * Moves the pointer of window `page` onto the left margin of chat page `f` (a frame of it) and waits, with `until`
 * (run.js's), up to `ms` for the page to have it there; true once it has, null when it had not by then or when the
 * page is not to be found.
 */
async function pointerAway(page, f, until, ms = 3000) {
  if (!f) return null;
  const frame = await f.frameElement().catch(() => null);
  const box = frame && await frame.boundingBox().catch(() => null);
  const size = box && await f.evaluate(() => [innerWidth, innerHeight]).catch(() => null);
  if (!box || !size || !size[0] || !size[1]) return null;
  const point = await f.evaluate(quietPoint, HEIGHTS.map((h) => [MARGIN_X, Math.round(size[1] * h)])).catch(() => null);
  if (!point) return null;
  await page.mouse.move(box.x + point[0] * box.width / size[0], box.y + point[1] * box.height / size[1]);
  return until(async () => (await f.evaluate(seenAt, point).catch(() => false)) || null, ms, 50);
}

module.exports = { pointerAway, quietPoint, seenAt, MARGIN_X, HEIGHTS };
