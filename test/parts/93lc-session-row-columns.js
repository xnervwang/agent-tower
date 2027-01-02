// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The classes of a list's root that keep the icons at its rows' end in columns (src/page/session-row.js columnClasses,
 * session-row.css): which rows turn each on, none of them for Needs input; that the Conversations view
 * (src/page/session-list-page.js) and the chat pages' history list (chat/media/history-list.js) both set them from the
 * rows they draw, with the same rule, and both have a row keep that room only while it costs the row nothing it shows
 * (fitRows, sl-crowded), and leave out what a row's end wraps out of view (sl-out), once the rows are drawn and when the
 * list's width changes, the time or Needs input never wrapping nor running over the count of processes, which gives way
 * instead; and that a narrow row that waits for you shows the short pill in place of Needs input. The history list's label of a row that runs or waits stays out of
 * the place the time and Needs input share, which draws its children over each other, and comes first at the row's end
 * (history-list.css).
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const Row = require(path.join(root, 'src', 'page', 'session-row.js'));
  const on = (rows) => Object.fromEntries((typeof Row.columnClasses === 'function' ? Row.columnClasses(rows) : []).filter(([, v]) => v).map(([k]) => [k, true]));
  eq([on([]), on([{ away: 'window' }, { unread: true }]), on([{ away: 'window', unread: true }]), on([{ pinned: true, unread: true }]),
    on([{ away: 'background', pinned: true }]), on([{ needs: true }]), on([{ needs: true, unread: true }]), on([{ needs: true, away: 'terminal' }])],
  [{}, {}, { 'sl-away-unread': true }, { 'sl-pinned-unread': true }, { 'sl-away-pinned': true }, {}, {}, {}],
  'a row with a window or terminal icon and a reply not read keeps that room on such rows, and a pinned one the pin\'s; a row that waits for you keeps no room of Needs input on others; the same marks on two rows apart turn none on');
  const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
  const page = read('src', 'page', 'session-list-page.js'), hist = read('chat', 'media', 'history-list.js');
  eq([/columnClasses\(/.test(page), /columnClasses\(/.test(hist), /classList\.toggle\('sl-(away-unread|pinned-unread)'/.test(page)], [true, true, false],
    'the Conversations view and the history list both set the classes from the rows they draw by that one rule');
  eq([/function filter\(\)[\s\S]*?fitColumns\(\);\n  \}/.test(page), /new ResizeObserver\(\(\) => fitColumns\(\)\)\.observe\(body\)/.test(page),
    /agentTowerSessionRow\.fitRows\(body\.querySelectorAll\('\.sl-row'\)\)/.test(page), /Row\.fitRows\(rowsShown\(\)\)/.test(hist),
    /new ResizeObserver\(\(\) => fitColumns\(\)\)\.observe\(listEl\)/.test(hist), /columnClasses\(rowsNow\)[^\n]*\n\s*fitColumns\(\);/.test(hist), typeof Row.fitRows],
  [true, true, true, true, true, true, 'function'], 'both lists fit their rows\' kept room once they draw or filter them and when their width changes');
  const rowCss = read('src', 'page', 'session-row.css');
  eq([/\.sl-away-pinned \.sl-row:not\(\[data-away=""\]\):not\(\.sl-crowded\) \.sl-pinned\.sl-hidden:not\(\.sl-out\) \{/.test(rowCss),
    /\.sl-away-unread \.sl-row:not\(\[data-away=""\]\):not\(\.sl-crowded\)(:not\(:hover\):not\(\.sl-hl\))? \.sl-mail,/.test(rowCss), /\.sl-pinned-unread \.sl-row\[data-pinned="1"\]:not\(\.sl-crowded\)(:not\(:hover\):not\(\.sl-hl\))? \.sl-mail \{ display: inline-flex; \}/.test(rowCss),
    /sl-end-needs/.test(rowCss), /visibility: hidden/.test(rowCss.slice(rowCss.indexOf('.sl-end {'), rowCss.indexOf('.sl-end {') + 400))],
  [true, true, true, false, false], 'a crowded row keeps no room for the pin or the bell, and no row keeps the room of Needs input');
  /* The rules that keep the bell's room outweigh the one that hides the bell under the pointer: they are kept off a row
     the pointer or the arrow keys are on, whose buttons take the bell's place (docs/conversations.md, Read a row). */
  eq([/\.sl-away-unread \.sl-row:not\(\[data-away=""\]\):not\(\.sl-crowded\):not\(:hover\):not\(\.sl-hl\) \.sl-mail,/.test(rowCss),
    /\.sl-pinned-unread \.sl-row\[data-pinned="1"\]:not\(\.sl-crowded\):not\(:hover\):not\(\.sl-hl\) \.sl-mail \{ display: inline-flex; \}/.test(rowCss)], [true, true],
  'a row the pointer or the arrow keys are on shows its buttons in place of its bell, also where other rows keep the bell\'s room');
  eq([/\n\.sl-meta > \.sl-out \{ display: none !important; \}/.test(rowCss), /\.sl-meta::before/.test(rowCss), /\n\.sl-meta > \.sl-end \{ order: 1; height: 100%; \}/.test(rowCss)],
    [true, false, true], 'what a row\'s end wrapped out of view is left out, and its time or Needs input comes first, as tall as the row, so it never wraps');
  const rowJs = read('src', 'page', 'session-row.js');
  eq([/\n\.sl-row > \.sl-procs\.sl-out \{ display: none !important; \}/.test(rowCss),
    /\.sl-row:has\(> \.sl-procs:not\(\.sl-hidden\):not\(\.sl-out\)\) > :is\(\.sl-name, \.sl-meta\) \{ --sl-procs-gap:/.test(rowCss),
    /p\.procs\.classList\.remove\('sl-out'\)/.test(rowJs), /p\.end\.offsetWidth > p\.end\.parentElement\.clientWidth/.test(rowJs),
    /r\._p\.procs\.classList\.add\('sl-out'\)/.test(rowJs)], [true, true, true, true, true],
    'a row too narrow for its time beside its count of processes leaves the count out, and its end keeps no room for it then, rather than the time running over it');
  const narrow = rowCss.slice(rowCss.indexOf('@container (max-width: 259px)'));
  eq([/\.sl-row\.sl-needs-input:not\(\.sl-current\) \.sl-needs \{ display: none; \}/.test(narrow),
    /\.sl-row\.sl-needs-input:not\(\.sl-current\):not\(:hover\):not\(\.sl-hl\) \.sl-needs-short \{ display: inline-block; \}/.test(narrow),
    /\.sl-time \{ display: inline/.test(narrow), /\n\.sl-needs-short \{ display: none;[^}]*min-width: 2\.8em;[^}]*border-radius: 1em;/.test(rowCss)], [true, true, false, true],
    'a narrow row that waits for you shows the short pill, as wide as a time, in place of Needs input, and not its time');
  eq(/\(r\._p\.end \|\| r\._p\.time\)\.before\(r\._tag\)/.test(hist), true, 'the history list puts its label before the place the time and Needs input share, not in it');
  const css = read('chat', 'media', 'history-list.css');
  eq(/\.hl-root \.sl-meta > \.hl-tag \{ order: 5; \}/.test(css) && /\.sl-meta > \.sl-away \{ order: 4; \}/.test(read('src', 'page', 'session-row.css')), true,
    'and it comes first at the row\'s end, before the window or terminal icon');
};
