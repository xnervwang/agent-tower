// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A row's title on the Supervisor panel (src/supervisors/view.js) takes two lines at most: the line clamp cuts one that
 * has no room on them at the end of the second, with an ellipsis, and the panel's script (fitNames()) then gives it the
 * whole title as its hover, before what a click does. Whether the clamp cuts a title is told by the title's height with
 * the clamp lifted. Its scroll height would not tell: by CSS Overflow 4 what the clamp hides does not extend the
 * scrollable overflow area, so the stand-in titles here have the scroll height of their box, as in a browser that
 * follows it.
 */
const path = require('path');
const vmod = require('vm');

module.exports = async ({ eq, root }) => {
  const view = require(path.join(root, 'src', 'supervisors', 'view.js'));
  const page = view.shell('', 'n', 'x');
  const style = (/<style>([\s\S]*?)<\/style>/.exec(page) || ['', ''])[1];

  /* ── The style: the clamp, and the class that lifts it while the script measures ── */
  const clamp = style.indexOf('.name:not(.sup){display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;overflow:hidden}');
  const lift = style.indexOf('.name.whole{display:block;-webkit-line-clamp:none;line-clamp:none}');
  eq([clamp >= 0, lift > clamp], [true, true],
    'a row\'s title but a supervisor\'s is clamped to two lines, and .whole, a rule of the same weight after it, lifts the clamp');

  /* ── The hover the script gives each title ── */
  const src = /\nconst fitNames = \(\) => \{[\s\S]*?\n\};\n/.exec(page);
  eq(!!src, true, 'the panel\'s script has a step that gives a row\'s title cut by the clamp its hover');
  if (!src) return;
  const GO = 'Go to the conversation', LINE = 17;
  /* Each height the script reads, in order: the title's key and whether the clamp was lifted then. */
  let reads = [];
  /* A row's title that takes `lines` lines at its width, LINE px each: two at most while it is clamped, that is unless
     it is a supervisor's or the clamp is lifted. Its scroll and client heights are its box's. */
  const name = (key, lines, sup) => {
    const a = { key, lines, textContent: `${key}, a title of ${lines} lines`, dataset: {}, attrs: { title: GO }, classes: new Set(sup ? ['name', 'sup'] : ['name']) };
    a.classList = { add: (c) => a.classes.add(c), remove: (c) => a.classes.delete(c), contains: (c) => a.classes.has(c) };
    const box = () => (a.classes.has('sup') || a.classes.has('whole') ? a.lines : Math.min(a.lines, 2)) * LINE;
    Object.defineProperty(a, 'title', { get: () => a.attrs.title || '', set: (v) => { a.attrs.title = String(v); } });
    Object.defineProperty(a, 'clientHeight', { get: box });
    Object.defineProperty(a, 'scrollHeight', { get: box });
    a.getBoundingClientRect = () => { reads.push([key, a.classes.has('whole')]); return { width: 300, height: box(), top: 0, bottom: box(), left: 0, right: 300 }; };
    return a;
  };
  const run = (names) => {
    reads = [];
    vmod.runInNewContext(`${src[0]}\nfitNames();`, { document: { querySelectorAll: (s) => (s === 'li.row a.name' ? names : []) } });
  };
  const cut = (a) => `${a.textContent}\n${GO}`;
  const long = name('long', 5), two = name('two', 2), one = name('one', 1), sup = name('sup', 4, true);
  const all = [long, two, one, sup];
  run(all);
  eq(all.map((a) => a.title), [cut(long), GO, GO, GO],
    'a title of five lines has the whole title and then what a click does as its hover; one of two lines or one line keeps its hover, and so does a supervisor\'s, which is not clamped, of four lines');
  eq(all.filter((a) => a.classes.has('whole')).map((a) => a.key), [], 'the clamp is back on every title once they are measured');
  const lifted = reads.filter((r) => r[1]).length, firstClamped = reads.findIndex((r) => !r[1]);
  eq([lifted, reads.length - lifted, reads.slice(firstClamped).every((r) => !r[1])], [4, 4, true],
    'every title is measured once with the clamp lifted, all of them before any is measured clamped, so that the page is laid out twice however many rows there are');
  long.lines = 2;
  run(all);
  eq(long.title, GO, 'once the panel is wide enough for it on two lines, the title has its hover as it was again');
  long.lines = 3;
  run(all);
  run(all);
  eq(long.title, cut(long), 'narrower again, it has the whole title as its hover once, however many times the titles are measured');

  /* ── When the script measures ── */
  eq([/const apply = \(html\) => \{[^\n]*fitScroll\(\); fitNames\(\); \};/.test(page), /setTimeout\(\(\) => \{ fitDue = false; fitScroll\(\); fitNames\(\); \}, 0\)/.test(page),
    /\nfitScroll\(\);\nfitNames\(\);\n/.test(page)], [true, true, true],
  'the titles are measured when a list is drawn, when the page or its content changes size and when the panel opens, each time after the scroll bar is settled, so that lifting the clamps brings no scroll bar that would narrow them');
};
