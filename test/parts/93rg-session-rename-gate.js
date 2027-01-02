// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A row of the Conversations sidebar whose agent cannot rename its conversations (an Antigravity one's, an OpenCode 1
 * one's) has no pencil and no Rename in its menu (src/page/session-row.js, src/session-list.js rowMenu). F2 on it, and the
 * host's startRename for it, open no title for editing either: every way into the page's startRename goes through the
 * row's `renamable`, so the row never takes a title it would then refuse with "was not renamed".
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

module.exports = async ({ eq, root }) => {
  const src = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
  /* The page's startRename, as written, run on stand-ins for what it calls. */
  const at = src.indexOf('function startRename(r) {');
  let depth = 0, end = -1;
  for (let i = src.indexOf('{', at); i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) { end = i + 1; break; }
  }
  eq(at >= 0 && end > at, true, 'the page has its startRename');
  const edited = [];
  const box = vm.createContext({ model: { restricted: false }, expand() {}, hideHover() {}, send() {}, markTitle() {},
    editText: (el, title) => { edited.push(title); } });
  vm.runInContext(`${src.slice(at, end)}; this.startRename = startRename;`, box);
  const row = (renamable, title) => ({ _row: { key: `k-${title}`, title, archived: false, ctx: { row: true, renamable } }, _p: { title: {} }, draggable: true });
  box.startRename(row(true, 'Fix the parser'));
  box.startRename(row(false, 'An Antigravity conversation'));
  box.startRename({ _row: { key: 'k-none', title: 'No ctx', archived: false }, _p: { title: {} }, draggable: true });
  eq(edited, ['Fix the parser'], 'only a row whose agent can rename its conversation opens its title for editing');
  box.model.restricted = true;
  box.startRename(row(true, 'Restricted'));
  eq(edited, ['Fix the parser'], 'nor any row in Restricted Mode');
  /* Every way in is that one function: the menu's Rename, the row's pencil, F2 and the host's startRename. */
  eq([/if \(it\.name === 'rename'\) startRename\(r\);/.test(src), /if \(act\.dataset\.act === 'rename'\) startRename\(r\);/.test(src),
    /if \(e\.key === 'F2' && hl\) \{ e\.preventDefault\(\); startRename\(hl\); return; \}/.test(src),
    /msg\.type === 'startRename' && typeof msg\.key === 'string'\) startRename\(rowFor\(msg\.key\)\)/.test(src)], [true, true, true, true],
    'the menu, the pencil, F2 and the host all go through startRename');
};
