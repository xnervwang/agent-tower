// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A row's title on the Supervisor panel (src/supervisors/view.js) is on one line: the style cuts one that has no room
 * there with an ellipsis, and the panel's script (fitNames()) then gives it the whole title as its hover, before what a
 * click does. A title is cut when its words are wider than its box, its scroll width past its client width. A ticked
 * row's state gives way before the title: it takes the room the line leaves after the whole title, keeping 4em or its
 * own width, so the title is shrunk only after that; the title keeps 8em, a quarter of the panel or its own width,
 * whichever is least. A supervisor's gold icon is placed in the title's own room at its right, so the ellipsis never
 * cuts it.
 */
const path = require('path');
const vmod = require('vm');

module.exports = async ({ eq, root }) => {
  const view = require(path.join(root, 'src', 'supervisors', 'view.js'));
  const page = view.shell('', 'n', 'x');
  const style = (/<style>([\s\S]*?)<\/style>/.exec(page) || ['', ''])[1];
  const rule = (sel) => { const at = style.indexOf(`\n${sel}{`); return at < 0 ? '' : style.slice(at + sel.length + 2, style.indexOf('}', at)); };

  /* ── The style ── */
  const name = rule('.name');
  eq([['flex:0 1 auto', 'min-width:min(8em,25cqw)', 'min-width:calc-size(max-content,min(size,8em,25cqw))', 'max-width:max-content', 'overflow:hidden', 'text-overflow:ellipsis']
    .filter((d) => !name.includes(d)), /white-space:normal|line-clamp|overflow-wrap/.test(name) || /\.name(:not\(\.sup\)|\.whole)\{/.test(style), /\.row\{[^}]*white-space:nowrap/.test(style)], [[], false, true],
  'a row\'s title is on one line, cut with an ellipsis, at least 8em or a quarter of the panel and never wider than its own words; nothing in the style clamps or wraps it');
  const doing = rule('.doing');
  eq(['flex:1 1 0', 'min-width:4em', 'min-width:calc-size(max-content,min(size,4em))', 'max-width:max-content', 'text-overflow:ellipsis'].filter((d) => !doing.includes(d)), [],
    'a ticked row\'s state takes the room left after the whole title, up to its own width, and keeps 4em or its own width, so the title shrinks only after it');
  eq([/\.name\.sup\{position:relative;padding-right:22px\}/.test(style), /\.name \.steward\{position:absolute;right:0;top:50%;margin:0;transform:translateY\(-50%\)\}/.test(style)],
    [true, true], 'a supervisor\'s icon sits in the 22px kept at its title\'s right, outside what the ellipsis cuts');
  eq([style.includes('@container (max-width:420px){'), style.includes('@container (max-width:40em){.row:has(.take,.questions),.row:not(.managed):has(.twice){flex-wrap:wrap;row-gap:2px}'),
    style.includes('.row:has(.take,.questions) .doing{order:2;flex:1 1 0;min-width:0;margin-left:calc(18px + 6px + 4.6em * .85 + 6px + 8px + 6px)}') && style.includes('.row:has(.take,.questions) :is(.questions,.take){order:2}')], [true, true, true],
  'a row with questions or Lead it from here puts them and its state on a line of their own under its title up to 40em, as every row with a state does up to 420px, the state cut there before Lead it from here leaves the line');
  eq([style.includes('.row:not(.managed) .twice{order:2;flex:1 1 0;min-width:0;max-width:max-content;overflow:hidden;text-overflow:ellipsis;margin-left:calc(18px + 6px + 4.6em * .85 + 6px + 8px + 6px)}'), style.includes('.row:not(.managed) .stop-old{order:2}}')],
    [true, true], 'an unticked row that runs in more than one process puts its count and Stop the old process on the line under its title up to 40em, indented as a state is, the count cut there first');

  eq([style.includes('@container (max-width:60em){.row.managed:has(.twice){flex-wrap:wrap;row-gap:2px}'), style.includes('.row.managed:has(.twice)::before{order:1}.row.managed:has(.twice)::after{order:3}'),
    style.includes('.row.managed .twice{order:4;flex:1 1 0;min-width:0;max-width:max-content;overflow:hidden;text-overflow:ellipsis;margin-left:calc(18px + 6px + 4.6em * .85 + 6px + 8px + 6px)}.row.managed .stop-old{order:4}}')], [true, true, true],
  'a ticked row that runs in more than one process puts its count and Stop the old process on a third line under its state up to 60em, indented as the state is, the count cut there first');
  const INDENT = '18px + 6px + 4.6em * .85 + 6px + 8px + 6px';
  const narrow = (/@container \(max-width:30em\)\{([\s\S]*?\})\}/.exec(style) || ['', ''])[1];
  eq([style.lastIndexOf('@container') === style.indexOf('@container (max-width:30em){'),
    narrow.includes(`.row:has(.doing) .doing:has(~ .questions,~ .take),.row:has(.twice) .twice:has(~ .stop-old){flex:1 0 calc(100% - (${INDENT}));max-width:calc(100% - (${INDENT}))}`),
    narrow.includes(`.row .doing ~ :is(.questions,.take),.row .twice ~ .stop-old{margin-left:calc(${INDENT})}`), narrow.includes('.row .questions ~ .take{margin-left:0}')],
  [true, true, true, true],
  'up to 30em the state and the count each take their indented line, and the questions, Lead it from here and Stop the old process go on the line under it at the same indent, after the rules it overrides');

  /* ── The hover the script gives each title ── */
  const src = /\nconst fitNames = \(\) => \{[\s\S]*?\n\};\n/.exec(page);
  eq(!!src, true, 'the panel\'s script has a step that gives a row\'s title cut short its hover');
  if (!src) return;
  const GO = 'Go to the conversation';
  /* Each width the script reads, in order. */
  let reads = [];
  /* A row's title whose words are `words` px wide in a box `box` px wide. */
  const title = (key, words, box) => {
    const a = { key, words, box, textContent: `${key}, a title`, dataset: {}, attrs: { title: GO } };
    Object.defineProperty(a, 'title', { get: () => a.attrs.title || '', set: (v) => { reads.push(['set', key]); a.attrs.title = String(v); } });
    Object.defineProperty(a, 'clientWidth', { get: () => { reads.push(['read', key]); return a.box; } });
    Object.defineProperty(a, 'scrollWidth', { get: () => Math.max(a.words, a.box) });
    return a;
  };
  const run = (names) => {
    reads = [];
    vmod.runInNewContext(`${src[0]}\nfitNames();`, { document: { querySelectorAll: (s) => (s === 'li.row a.name' ? names : []) } });
  };
  const cut = (a) => `${a.textContent}\n${GO}`;
  const long = title('long', 400, 120), fits = title('fits', 80, 80), wide = title('wide', 60, 200);
  const all = [long, fits, wide];
  run(all);
  eq(all.map((a) => a.title), [cut(long), GO, GO],
    'a title wider than its box has the whole title and then what a click does as its hover; one that fits, or has room to spare, keeps its hover');
  const firstSet = reads.findIndex((r) => r[0] === 'set');
  eq([reads.filter((r) => r[0] === 'read').length, firstSet < 0 || reads.slice(firstSet).every((r) => r[0] === 'set')], [3, true],
    'every title is measured once, all of them before any hover is set, so that the page is laid out once however many rows there are');
  long.box = 400;
  run(all);
  eq(long.title, GO, 'once the panel is wide enough for it, the title has its hover as it was again');
  long.box = 150;
  run(all);
  run(all);
  eq(long.title, cut(long), 'narrower again, it has the whole title as its hover once, however many times the titles are measured');

  /* ── When the script measures ── */
  eq([/const apply = \(html\) => \{[^\n]*fitScroll\(\); fitNames\(\); \};/.test(page), /setTimeout\(\(\) => \{ fitDue = false; fitScroll\(\); fitNames\(\); \}, 0\)/.test(page),
    /\nfitScroll\(\);\nfitNames\(\);\n/.test(page)], [true, true, true],
  'the titles are measured when a list is drawn, when the page or its content changes size and when the panel opens, each time after the scroll bar is settled, which changes their room');
};
