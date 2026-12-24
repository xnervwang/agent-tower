// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The bookmarks a copy of a conversation takes over (chat/src/ui/fork-marks.js): a page's bookmark, kept by the id of
 * the row it is on, is named by the record of the user message the row follows and its place among the rows of its
 * kind after it (a turn's last reply, any other block of reply, a turn's error); the copy's records name the same
 * message in the copy, and the copy's view finds the row again under its own ids. The page tells the host its
 * bookmarks, and takes those of a copy (chat/media/chat.js).
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const M = require(path.join(root, 'chat', 'src', 'ui', 'fork-marks.js'));
  /* A view: two turns of the message m1 (a wake-up's turn goes on after it), one of m2, and a turn still coming in. */
  const user = (id, turn, messageId) => ({ id, kind: 'user', turn, text: id, ...(messageId ? { messageId } : {}) });
  const text = (id, turn, more = {}) => ({ id, kind: 'text', turn, text: `reply ${id}`, ...more });
  const figures = (id, turn) => ({ id, kind: 'figures', turn });
  const view = (ids) => [
    user(ids[0], 't1', 'm1'), { id: ids[1], kind: 'toolCall', turn: 't1' }, text(ids[2], 't1'), figures(ids[3], 't1'),
    text(ids[4], 't2'), { id: ids[5], kind: 'aside', turn: 't2' }, figures(ids[6], 't2'),
    user(ids[7], 't3', 'm2'), text(ids[8], 't3', { quiet: true }), figures(ids[9], 't3'),
    user(ids[10], 't4', 'm3'), text(ids[11], 't4'),
  ];
  const original = view(Array.from({ length: 12 }, (_, i) => `i${i + 1}`));
  eq([...M.bookmarkable(original)], ['i3', 'i5', 'i12'],
    'a reply that shows can be bookmarked, one of a turn still coming in included; a quiet one cannot');
  eq(M.named(original, ['i5', 'i3', 'i9', 'i12', 'i1']), [{ messageId: 'm1', nth: 0 }, { messageId: 'm1', nth: 1 }, { messageId: 'm3', text: 0 }],
    'a bookmark is named by the record of the message before its reply and which turn\'s last reply after that message it is, or else which block of reply');
  /* A turn of m4 with three blocks of reply, a failed turn, and a turn that went on with no new message. */
  const kinds = [user('k1', 'u1', 'm4'), text('k2', 'u1'), { id: 'k3', kind: 'tool', turn: 'u1' }, text('k4', 'u1', { quiet: true }), text('k5', 'u1'),
    { id: 'k6', kind: 'tool', turn: 'u1' }, text('k7', 'u1'), figures('k8', 'u1'),
    { id: 'k9', kind: 'notice', turn: 'u2', turnError: true, text: 'API Error' }, figures('k10', 'u2'), text('k11', 'u3'), figures('k12', 'u3')];
  eq(M.named(kinds, ['k2', 'k5', 'k7', 'k9', 'k11']),
    [{ messageId: 'm4', text: 0 }, { messageId: 'm4', text: 2 }, { messageId: 'm4', nth: 0 }, { messageId: 'm4', error: 0 }, { messageId: 'm4', nth: 1 }],
    'each kind counts apart: a block of reply by the blocks after the message, quiet ones counted, a turn\'s error by the errors, a turn\'s last reply by the last replies');
  eq(M.placed(kinds, [{ messageId: 'm4', nth: 1 }, { messageId: 'm4', text: 3 }, { messageId: 'm4', error: 0 }, { messageId: 'm4', text: 1 }]),
    { ids: ['k7', 'k9', 'k11'], left: [{ messageId: 'm4', text: 1 }] },
    'a turn\'s last reply is found by its block too; the failed turn moves no last reply along; a quiet block is no place');
  eq(M.copied([{ messageId: 'm4', text: 2 }, { messageId: 'm4', error: 0 }, { messageId: 'm4', text: 2 }], { m4: 'c4' }), [{ messageId: 'c4', text: 2 }, { messageId: 'c4', error: 0 }],
    'a copy takes a block\'s and an error\'s bookmark by the same place');
  eq(M.named([text('i1', 't0'), figures('i2', 't0'), user('i3', 't1'), text('i4', 't1'), figures('i5', 't1')], ['i1', 'i4']), [],
    'a reply before any message, or after one with no record, has no name to go over by');
  const records = { m1: 'c1', m2: 'c2' };
  eq(M.copied([{ messageId: 'm1', nth: 0 }, { messageId: 'm1', nth: 1 }, { messageId: 'm3', nth: 0 }, { messageId: 'm1', nth: 0 }, { nth: 2 }], records),
    [{ messageId: 'c1', nth: 0 }, { messageId: 'c1', nth: 1 }],
    'the copy\'s records name the message in the copy; a message the copy does not have, a repeat or a mark of no message go');
  /* The copy's view: its rows numbered anew, after a row the original's view did not have. */
  const copy = [{ id: 'i1', kind: 'other', turn: null }, ...view(Array.from({ length: 12 }, (_, i) => `i${i + 2}`)).map((r) => (r.messageId ? { ...r, messageId: records[r.messageId] || `x${r.messageId}` } : r))];
  eq(M.placed(copy, [{ messageId: 'c1', nth: 1 }, { messageId: 'c1', nth: 0 }, { messageId: 'c2', nth: 0 }]), { ids: ['i4', 'i6'], left: [{ messageId: 'c2', nth: 0 }] },
    'the copy\'s view finds each reply under its own id, and keeps the marks whose reply it does not show');
  eq(M.placed(copy.slice(0, 2), [{ messageId: 'c1', nth: 0 }]), { ids: [], left: [{ messageId: 'c1', nth: 0 }] }, 'a turn not come in yet keeps its mark for later');
  M.hold('copy-a', [{ messageId: 'c1', nth: 0 }, { bad: true }]);
  eq([M.take('copy-a'), M.take('copy-a'), M.take('nobody')], [[{ messageId: 'c1', nth: 0 }], null, null], 'the marks held for a copy\'s page are given once');
  for (let i = 0; i < 60; i++) M.hold(`copy-${i}`, [{ messageId: 'c1', nth: 0 }]);
  eq([M.take('copy-0'), M.take('copy-59') !== null], [null, true], 'at most fifty copies wait for their pages, the oldest going first');

  /* The page */
  const page = require(path.join(root, 'chat', 'test', 'ui', 'page-text.js')).script();
  const tells = page.split("api.postMessage({ type: 'bookmarks', ids: [...marked] });").length - 1;
  eq([tells, page.includes("api.postMessage({ type: 'ready', tz, bookmarks: [...marked], tellsTaken: true });"), /m\.type === 'marks'\) \{[\s\S]{0,900}marked\.add\(id\)[\s\S]{0,200}keep\(\{ bookmarks/.test(page)],
    [3, true, true], 'the page tells the host its bookmarks when it starts and each time they change, and takes a copy\'s');
  const panel = fs.readFileSync(path.join(root, 'chat', 'src', 'ui', 'chat-panel.js'), 'utf8');
  eq([/case 'bookmarks':\s+this\.pageMarks = pageMarksOf\(msg\.ids\);/.test(panel), /this\.heldMarks = forkMarks\.take\(/.test(panel), (panel.match(/this\.postHeldMarks\(\);/g) || []).length],
    [true, true, 2], 'the panel keeps what its page says, takes the marks held for its conversation, and gives them after a reset and an update');
  const index = fs.readFileSync(path.join(root, 'chat', 'index.js'), 'utf8');
  const retitle = index.slice(index.indexOf('async function retitleTab'), index.indexOf('const retitleSoon'));
  eq([/fork-marks'\)\.hold\(id, chat\.marksToCarry\(\)\);[\s\S]{0,300}views-carry'\)\.hold\(id, chat\.pageViews\);\s+await vscode\.commands\.executeCommand\('vscode\.openWith'/.test(retitle),
    /marksToCarry\(\) \{\s+return \[\.\.\.forkMarks\.named\(this\.state\.items, \[\.\.\.new Set\(\[\.\.\.this\.pageMarks, \.\.\.this\.sentMarks\]\)\]\), \.\.\.\(this\.heldMarks \|\| \[\]\)\];/.test(panel)],
  [true, true], 'a tab opened again under its title hands its bookmarks, and those it has not shown yet, to the page that opens in its place');
};
