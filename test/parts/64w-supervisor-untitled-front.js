// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Supervisor panel (src/supervisors/view.js) with a conversation in front that has no title yet. The Claude Code
 * and OpenCode sources list it under their placeholder title. The panel names it as a new
 * conversation, "Managed by this new conversation: 0", lists it by its key in the Supervisor box rather than as
 * "New conversation (Claude Code)", and shows its session id on its row. One that has had no message yet (the session
 * table's `empty`) is New conversation on its row and in the Supervisor box alike, as the session list names it, and
 * never its bare id. A conversation with a title of its own keeps it.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const view = require(path.join(root, 'src', 'supervisors', 'view.js'));
  const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
  const source = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
  const cid = (n) => `c0de0000-0000-4000-8000-0000000000a${n}`;
  const placeholder = source.toConversation({ sessionId: cid(1) }).title;
  eq(placeholder, view.PLACEHOLDER, 'the panel knows the placeholder title the Claude Code source gives an untitled conversation');
  const towerSource = fs.readFileSync(path.join(root, 'chat', 'src', 'host', 'agenttower-source.js'), 'utf8');
  eq(towerSource.includes(`title: String(s.title || '${view.PLACEHOLDER}')`), true, 'and the one the OpenCode source gives');

  const cl = (n, title, extra = {}) => ({ key: cid(n), sourceId: 'claude-code', sessionId: cid(n), label: 'Claude Code', title, open: true,
    activity: 'stopped', lastActiveAt: NOW - n * 60000, supervises: true, ...extra });
  const oc = { key: keys.keyOf('opencode', 'ses_untitled1'), sourceId: 'opencode', sessionId: 'ses_untitled1', label: 'OpenCode', title: placeholder, open: true,
    activity: 'stopped', lastActiveAt: NOW - 9 * 60000, supervises: true };
  const list = [cl(1, placeholder), cl(2, 'Budget review'), oc];
  const svc = (tbl) => ({ sessions: () => list, titleOf: (k) => (list.find((c) => c.key === k) || {}).title || '', roomOf: () => [],
    state: () => ({ table: tbl, leads: {} }), now: () => NOW });

  /* ── A new Claude Code conversation in front ── */
  const m = view.model(svc({}), { sourceId: 'claude-code', sessionId: cid(1) }, { windows: [] });
  eq(m.front.title, '', 'the conversation in front with the placeholder title has no title in the panel');
  const h = view.body(m);
  eq(/Managed by <\/span><b><span class="t">this new conversation<\/span>/.test(h), true, 'its heading reads "Managed by this new conversation"');
  eq(h.includes('>New conversation<'), false, 'and not "Managed by New conversation"');
  eq(m.groups.flatMap((g) => g.rows.map((r) => r.title)), ['Budget review', 'ses_untitled1'], 'an untitled one\'s row is named by its session id');
  eq(m.choose.list.map((c) => [c.key, c.name]), [[cid(1), cid(1)], [cid(2), 'Budget review'], [oc.key, oc.key]],
    'in the Supervisor box an untitled one is listed by its key, a titled one by its title');
  eq(h.includes('New conversation (Claude Code)') || h.includes('New conversation (OpenCode)'), false, 'no "New conversation (…)" in the Supervisor box');

  /* ── One with no message yet, beside the one in front: the same name on its row and in the Supervisor box ── */
  const fresh = cl(3, placeholder, { empty: true, cwd: '/w/alpha' });
  const withFresh = [cl(2, 'Budget review'), fresh];
  const svcF = { sessions: () => withFresh, titleOf: (k) => (withFresh.find((c) => c.key === k) || {}).title || '', roomOf: () => [],
    state: () => ({ table: {}, leads: {} }), now: () => NOW };
  const mf = view.model(svcF, { sourceId: 'claude-code', sessionId: cid(2) }, { windows: [] });
  const freshRow = mf.groups.flatMap((g) => g.rows).find((r) => r.key === cid(3));
  const freshBox = mf.choose.list.find((c) => c.key === cid(3));
  eq([freshRow && freshRow.title, freshBox && freshBox.name], [view.PLACEHOLDER, view.PLACEHOLDER],
    'a conversation with no message yet is New conversation on its row and in the Supervisor box');
  const hf = view.body(mf);
  eq(hf.includes(`>${cid(3)} (Claude Code)<`), false, 'the Supervisor box has no option that is only its id');
  eq(hf.includes(`>${view.PLACEHOLDER} (Claude Code)</option>`), true, 'its option reads "New conversation (Claude Code)"');

  /* ── A new OpenCode conversation in front, and a titled one ── */
  const mo = view.model(svc({}), { sourceId: 'opencode', sessionId: 'ses_untitled1' }, { windows: [] });
  eq(/Managed by <\/span><b><span class="t">this new conversation<\/span>/.test(view.body(mo)), true, 'a new OpenCode conversation in front is "this new conversation" too');
  const mt = view.model(svc({}), { sourceId: 'claude-code', sessionId: cid(2) }, { windows: [] });
  eq(/Managed by <\/span><b><span class="t">Budget review<\/span>/.test(view.body(mt)), true, 'a conversation with its own title is shown under that title');
};
