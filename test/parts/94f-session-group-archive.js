// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A group's header in the session list offers Archive Conversations, or Archive Matching Conversations while a search
 * is on, as the Claude Code panel's group menu offers Archive sessions and Archive matching sessions: what it archives
 * is the group's rows the list shows at that moment that can be archived, sent as an archive of those rows.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const list = fs.readFileSync(path.join(root, 'src', 'session-list.js'), 'utf8');
  const page = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
  eq(list.includes("{ name: 'archiveGroup', title: 'Archive Conversations', group: '8_archive', when: 'group && archivable && !searching' },"), true,
    'Archive Conversations on a group with a row to archive and no search');
  eq(list.includes("{ name: 'archiveMatching', title: 'Archive Matching Conversations', group: '8_archive', when: 'group && archivable && searching' },"), true,
    'Archive Matching Conversations while a search is on');
  eq(/const shownArchivable = \(se\) => \[\.\.\.se\._p\.rows\.values\(\)\]\.filter\(\(r\) => r\._shown !== false && r\._row && r\._row\.archivable\)\.map\(\(r\) => r\._row\.key\);/.test(page), true,
    'the rows it takes: those of the group the list shows, that can be archived');
  eq(/const items = itemsFor\(\{ \.\.\.head\._ctx, archivable: archive\.length > 0, searching: !!term\(\) \}, \[\]\);/.test(page), true,
    'the menu knows whether there is one and whether a search is on');
  eq(/else if \(it\.name === 'archiveGroup' \|\| it\.name === 'archiveMatching'\) send\(\{ kind: 'act', name: 'archive', keys: archive \}\);/.test(page), true,
    'and archives them as Archive N Conversations does');
  /* The page's menu takes an item whose `when` words all hold (holds()), as below. */
  const holds = (when, ctx) => String(when || '').split('&&').map((p) => p.trim()).filter(Boolean).every((p) => (p.charAt(0) === '!' ? !ctx[p.slice(1)] : !!ctx[p]));
  const at = (ctx) => ['group && archivable && !searching', 'group && archivable && searching'].map((w) => holds(w, ctx));
  eq(at({ group: true, made: true, archivable: true, searching: false }), [true, false], 'no search: Archive Conversations');
  eq(at({ group: true, made: true, archivable: true, searching: true }), [false, true], 'a search: Archive Matching Conversations');
  eq(at({ group: true, made: true, archivable: false, searching: true }), [false, false], 'nothing shown to archive: neither');
  eq(page.includes("return String(when || '').split('&&').map((p) => p.trim()).filter(Boolean).every((p) => (p.charAt(0) === '!' ? !ctx[p.slice(1)] : !!ctx[p]));"), true,
    'the page reads `when` so');
};
