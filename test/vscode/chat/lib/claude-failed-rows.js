// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's failed turns, as the Claude Code panel's new look draws them, for
 * test/vscode/chat/run.js, on the stand-in claude program (lib/t3-replies-common.js), with made-up turns posted to its
 * page the way the extension posts them:
 *   two failed turns   only the latest failed row keeps Copy, Bookmark and Try again at rest, Bookmark right after
 *                      Copy as the panel has it under a failed reply; the earlier one has no Try again and shows
 *                      Copy and Bookmark only while the pointer is on its row, or at rest once it is bookmarked;
 *                      Bookmark marks the row, which the Bookmarks panel then lists by its first words, and a second
 *                      press takes it off; Try again sends "Try again" (its hover says nothing more), every turn so
 *                      far having failed
 *   a turn that did    Try again under the failure after it sends the panel's words asking the agent to go on, which
 *   not fail first     its hover gives
 */
const path = require('path');
const common = require('./t3-replies-common');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const GO_ON = 'The server or the connection failed. Continue from where you left off. This doesn’t approve anything new.';

/* The view of a Claude Code conversation made of `events`, as the extension posts it. */
function viewOf(events, now) {
  return vm.toView(vm.reduceAll(events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' }), now));
}
const failed = (id, text, at) => [{ type: 'turnStart', turnId: id, at }, { type: 'userMessage', text, at },
  { type: 'turnEnd', turnId: id, reason: 'error', error: { kind: 'unavailable', message: 'API Error: Connection refused (ECONNREFUSED)' }, at: at + 1000 }];

/* Each failed row: whether it is marked the latest, whether Try again and Copy show, and Try again's hover; Bookmark's
   opacity, whether it is pressed, its name, and whether it sits right after Copy (its left edge on Copy's right one,
   on the same line). */
function readRows() {
  return [...document.querySelectorAll('#log .turn-error')].map((r) => {
    const again = r.querySelector('.error-again');
    const copy = r.querySelector('.error-copy');
    const mark = r.querySelector('.error-bookmark');
    const a = copy && copy.getBoundingClientRect(), b = mark && mark.getBoundingClientRect();
    return { id: r.dataset.id, latest: r.classList.contains('last-fail'), again: !!again && !again.hidden && getComputedStyle(again).display !== 'none',
      tip: again ? again.title : null, copy: copy ? getComputedStyle(copy).opacity : null,
      mark: mark ? getComputedStyle(mark).opacity : null, pressed: mark ? mark.getAttribute('aria-pressed') : null, name: mark ? mark.getAttribute('aria-label') : null,
      next: !!a && !!b && Math.abs(b.left - a.right) <= 1 && Math.round(b.top) === Math.round(a.top) && Math.round(b.width) === 24 && !!mark.querySelector('.codicon-bookmark') };
  });
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { check, shot, until } = t;
  const c = await common.open(t, 'failed-rows');
  if (!c) return;
  const post = (v) => c.f.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
  try {
    const now = Date.now();
    await post(viewOf([...failed('f1', 'Reply with the word hello.', now - 600000), ...failed('f2', 'Try again', now - 300000)], now));
    const two = await until(async () => { const x = await c.f.evaluate(readRows).catch(() => null); return x && x.length === 2 ? x : null; }, 20000, 200);
    if (!check(!!two, 'two failed turns are drawn as two failed rows', two)) return;
    await c.f.hover('#input').catch(() => {});
    const rest = await c.f.evaluate(readRows);
    const [first, second] = rest;
    check(!first.latest && second.latest, 'the second failed row is the latest, the first is not', rest);
    check(!first.again && second.again, 'only the latest failed row has Try again', rest);
    check(first.copy === '0' && second.copy === '1', 'at rest Copy shows under the latest failed row only', rest);
    check(first.mark === '0' && second.mark === '1' && second.next && second.name === 'Bookmark response' && second.pressed === 'false',
      'so does Bookmark, 24px wide with the bookmark icon right after Copy, named Bookmark response', rest);
    check(second.tip === '', 'every turn having failed, Try again sends "Try again", its hover saying nothing more', rest);
    await shot('claude-failed-rows-01-two', { part: common.EDITOR,
      expect: 'A Claude Code conversation: "Reply with the word hello." with a failed row under it (a red dot, its time, "API Error: Connection refused (ECONNREFUSED)"), then "Try again" with a second such row. Under the second row a copy icon, a bookmark icon right next to it and a Try again button; under the first, none of them. Not: Try again or the copy icon under both rows; not: the copy icon with no bookmark icon after it.' });
    await c.f.hover('#log .turn-error >> nth=0').catch(() => {});
    const over = await c.f.evaluate(readRows);
    check(over[0].copy === '1' && over[0].mark === '1' && !over[0].again, 'with the pointer on the earlier failed row its Copy and Bookmark show, and still no Try again', over);
    await c.f.hover('#input').catch(() => {});
    /* Bookmark under the latest row marks it, and the Bookmarks panel lists it; a second press takes it off. */
    const pressed = (i, want) => until(async () => { const x = await c.f.evaluate(readRows).catch(() => null); return x && x[i] && x[i].pressed === want ? x : null; }, 5000, 100);
    await c.f.click('#log .turn-error >> nth=1 >> .error-bookmark');
    const on = await pressed(1, 'true');
    check(!!on && on[1].name === 'Remove bookmark', 'pressed, Bookmark marks the latest failed row and is named Remove bookmark', on);
    await c.f.click('#headMarks');
    const listed = await until(() => c.f.evaluate(() => {
      const p = document.getElementById('marksPanel');
      if (!p || p.hidden || getComputedStyle(p).display === 'none') return null;
      const rows = [...p.querySelectorAll('.marks-row')].map((r) => ({ id: r.dataset.id, text: (r.querySelector('.marks-text') || {}).textContent || '' }));
      return rows.length ? rows : null;
    }).catch(() => null), 5000, 100);
    check(!!listed && !!on && listed.length === 1 && listed[0].id === on[1].id && listed[0].text === 'API Error: Connection refused (ECONNREFUSED)',
      'the Bookmarks panel lists the failed row by its first words', listed);
    await c.f.click('#headMarks').catch(() => {});
    await c.f.click('#log .turn-error >> nth=1 >> .error-bookmark');
    check(!!(await pressed(1, 'false')), 'pressed again, its bookmark is gone');
    /* The earlier row, once bookmarked, keeps Copy and Bookmark at rest, still with no Try again. */
    await c.f.hover('#log .turn-error >> nth=0').catch(() => {});
    await c.f.click('#log .turn-error >> nth=0 >> .error-bookmark');
    await pressed(0, 'true');
    await c.f.hover('#input').catch(() => {});
    const kept = await c.f.evaluate(readRows);
    check(kept[0].pressed === 'true' && kept[0].copy === '1' && kept[0].mark === '1' && !kept[0].again,
      'an earlier failed row once bookmarked keeps Copy and Bookmark at rest, and no Try again', kept);
    await c.f.click('#log .turn-error >> nth=0 >> .error-bookmark');
    await pressed(0, 'false');
    await c.f.hover('#input').catch(() => {});
    await post(viewOf([{ type: 'turnStart', turnId: 'o1', at: now - 600000 }, { type: 'userMessage', text: 'Say hi.', at: now - 600000 },
      { type: 'text', delta: 'Hi.', at: now - 599000 }, { type: 'turnEnd', turnId: 'o1', reason: 'done', at: now - 599000 },
      ...failed('o2', 'Now say bye.', now - 300000)], now));
    const after = await until(async () => { const x = await c.f.evaluate(readRows).catch(() => null); return x && x.length === 1 ? x : null; }, 20000, 200);
    check(!!after && after[0].latest && after[0].again && after[0].tip === `Sends “${GO_ON}”`,
      "after a turn that did not fail, Try again sends the panel's words asking the agent to go on, which its hover gives", after);
  } finally {
    await c.close();
  }
}

module.exports = { run, viewOf };
