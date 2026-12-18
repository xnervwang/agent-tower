// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The error a turn ended with has Bookmark under it on a Claude Code or OpenCode page, as the Claude Code panel has Copy
 * and Bookmark under a failed reply: the page puts it after Copy and before Switch model or Try again
 * (chat/media/chat.js fillTurnError), and a Codex page's failed row has none. The bookmark is kept as a reply's is:
 * the host names it by the message before it and keeps it for the conversation (chat/src/ui/fork-marks.js,
 * chat/src/ui/kept-marks.js), and the Bookmarks panel lists it (chat/media/bookmarks-panel.js rowsOf). Its button is
 * 24px square with a 16px icon, right after Copy with no gap and 4px before Try again
 * (chat/media/claude-log-gaps.css), and under an earlier failed row than the latest it shows as Copy does, while the
 * pointer or the focus is on the row, or at rest once the row is bookmarked (chat/media/chat.css).
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const forkMarks = require(path.join(root, 'chat', 'src', 'ui', 'fork-marks.js'));
  const keptMarks = require(path.join(root, 'chat', 'src', 'ui', 'kept-marks.js'));
  const panel = require(path.join(root, 'chat', 'media', 'bookmarks-panel.js'));

  /* A Claude Code conversation: a turn that replied, then one that failed. */
  const ERROR = 'API Error: Connection refused (ECONNREFUSED)';
  const items = vm.toView(vm.reduceAll([
    { type: 'turnStart', turnId: 't1', at: 1000 }, { type: 'userMessage', text: 'Say hi.', messageId: 'm1', at: 1000 },
    { type: 'text', delta: 'Hi.', at: 1500 }, { type: 'turnEnd', turnId: 't1', reason: 'done', at: 2000 },
    { type: 'turnStart', turnId: 't2', at: 3000 }, { type: 'userMessage', text: 'Now say bye.', messageId: 'm2', at: 3000 },
    { type: 'turnEnd', turnId: 't2', reason: 'error', error: { kind: 'unavailable', message: ERROR }, at: 4000 },
  ], vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' }), 5000)).items;
  const reply = items.find((it) => it.kind === 'text');
  const failed = items.find((it) => it.kind === 'notice' && it.turnError === true);
  eq([!!reply, !!failed && failed.text], [true, ERROR], 'the conversation has a reply and a failed row');
  if (!reply || !failed) return;

  eq([...forkMarks.bookmarkable(items)], [reply.id, failed.id], 'the failed row can be bookmarked, as the reply can');
  eq(forkMarks.named(items, [failed.id]), [{ messageId: 'm2', error: 0 }], 'a bookmark on it is named by the message before it and which error after that message it is, for a copy');
  const kept = keptMarks.name(items, [reply.id, failed.id]);
  eq(kept.map((m) => m.messageId), ['m1', 'm2'], 'the host keeps a bookmark on it for the conversation');
  eq(keptMarks.place(items, kept), { ids: [reply.id, failed.id], left: [] }, 'and finds it again in the next view');
  eq(panel.rowsOf(items, new Set([failed.id, reply.id])).map((r) => r.label), ['Hi.', ERROR],
    'the Bookmarks panel lists it in its place, by its first line');
  eq(panel.rowsOf([{ ...failed, turnError: false }, { id: 'n2', kind: 'notice', text: 'Compacted.' }], new Set([failed.id, 'n2'])), [],
    'no other notice is listed');

  /* The page */
  const page = fs.readFileSync(path.join(root, 'chat', 'media', 'chat.js'), 'utf8');
  const start = page.indexOf('  function fillTurnError(entry, item) {');
  const body = start >= 0 ? page.slice(start, page.indexOf('\n  }\n', start)) : '';
  eq([
    /ways\.append\(copy\);\s+if \(AGENT !== 'Codex'\) \{\s+entry\.markBtn = actButton\('error-bookmark', 'bookmark', 'Bookmark response'\);\s+ways\.append\(entry\.markBtn\);\s+\}\s+ways\.append\(model, again\);/.test(body),
    /if \(entry\.markBtn\) paintMark\(entry, item\);/.test(body),
    /function paintMark\(host, item = host\.item\) \{\s+const on = marked\.has\(item\.id\);/.test(page),
  ], [true, true, true],
  'a failed row has Copy, then Bookmark on a Claude Code or OpenCode page, then Switch model and Try again, its Bookmark painted pressed or not by the row\'s item');
  /* A click on it is the log's click on a reply-act button that is not Copy or the … menu: toggleMark. */
  eq(/const act = target\.closest\('button\.reply-act'\);[\s\S]{0,1200}\} else toggleMark\(entry\);/.test(page), true,
    'a click on it puts the bookmark on or takes it off, as a reply\'s Bookmark does');

  /* The declarations of the rules outside @media whose selector is exactly `sel`, as { property: value }. */
  const rule = (css, sel) => {
    const re = /([^{}]+)\{([^{}]*)\}/g;
    const flat = css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '');
    let out = null;
    for (let m; (m = re.exec(flat));) {
      if (m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim() !== sel) continue;
      out = out || {};
      for (const d of m[2].split(';')) {
        const i = d.indexOf(':');
        if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim();
      }
    }
    return out || {};
  };
  const gaps = fs.readFileSync(path.join(root, 'chat', 'media', 'claude-log-gaps.css'), 'utf8');
  eq([
    rule(gaps, 'body:not([data-agent="Codex"]) .turn-error.tl .error-ways > .error-copy'),
    rule(gaps, 'body:not([data-agent="Codex"]) .turn-error.tl .error-ways > .error-bookmark'),
    rule(gaps, 'body:not([data-agent="Codex"]) .turn-error .error-bookmark > .codicon'),
    rule(gaps, 'body:not([data-agent="Codex"]) .turn-error.tl .error-ways').gap,
  ], [{ 'box-sizing': 'border-box', width: '24px', height: '24px' }, { 'box-sizing': 'border-box', width: '24px', height: '24px', 'margin-left': '-4px' },
    { 'font-size': '16px' }, '4px'],
  'Copy and Bookmark are 24px square side by side with no gap, Bookmark\'s icon 16px, and Try again 4px after them');
  const chat = fs.readFileSync(path.join(root, 'chat', 'media', 'chat.css'), 'utf8');
  eq([
    rule(chat, 'body:not([data-agent="Codex"]) .turn-error:not(.last-fail) :is(.error-copy, .error-bookmark)'),
    rule(chat, 'body:not([data-agent="Codex"]) .turn-error:not(.last-fail):is(:hover, :focus-within) :is(.error-copy, .error-bookmark),\nbody:not([data-agent="Codex"]) .turn-error:not(.last-fail):has(.error-bookmark.on) :is(.error-copy, .error-bookmark)'),
  ], [{ opacity: '0' }, { opacity: '1' }],
  'under an earlier failed row Copy and Bookmark show with the pointer or the focus on it, or once it is bookmarked');
};
