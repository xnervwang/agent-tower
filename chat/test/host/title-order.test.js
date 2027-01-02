// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the editor title bar puts the Agent Tower: Open button: right after the Claude Code and Codex buttons. VS Code
 * sorts an editor title bar's buttons by group, the navigation group first, then within a group by the order after
 * "@" (none counts as 0), then by command title (MenuService.compareMenuItems in the workbench). The Claude Code and
 * Codex buttons have no order and "Agent Tower: Open" would sort before them by title, so this one has an order just
 * after 0.
 *
 * The buttons that answer a proposed change or a request from its diff come before all of them, as the Claude Code
 * panel's Accept and Reject Proposed Changes do (its orders -20 and -19): VS Code shows only the first nine actions of
 * an editor's title bar and puts the rest in its "..." menu, so behind Agent Tower's own buttons and the other
 * extensions' they would be the ones left out.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
/* Agent Tower's package.json, which holds the chat pages' commands and menus. */
const pkg = require('../../../package.json');

const COMMAND = 'agentTower.chat.openLastConversation';

/* The order of the workbench's compareMenuItems, for entries { group: 'name@order', title }. */
function compare(a, b) {
  const split = (g) => { const i = g.lastIndexOf('@'); return i > 0 ? [g.slice(0, i), Number(g.slice(i + 1)) || 0] : [g, 0]; };
  const [ag, ao] = split(a.group || '');
  const [bg, bo] = split(b.group || '');
  if (ag !== bg) {
    if (!ag) return 1;
    if (!bg) return -1;
    if (ag === 'navigation') return -1;
    if (bg === 'navigation') return 1;
    const c = ag.localeCompare(bg);
    if (c) return c;
  }
  if (ao !== bo) return ao < bo ? -1 : 1;
  return a.title.localeCompare(b.title);
}

function ours() {
  const entry = pkg.contributes.menus['editor/title'].find((m) => m.command === COMMAND);
  const command = pkg.contributes.commands.find((c) => c.command === COMMAND);
  return { group: entry.group, title: command.title };
}

const CLAUDE = { group: 'navigation', title: 'Claude Code: Open' };
const CODEX = { group: 'navigation', title: 'Open Codex Sidebar' };
const CODEX_PLUS = { group: 'navigation', title: 'Codex Plus: New Codex Conversation in a Tab' };
const GITLENS = { group: 'navigation@97', title: 'Open Changes with Previous Revision' };

/* The buttons package.json adds to a proposed change's tab: the three for an OpenCode or Antigravity request, the
   three for a Codex one (Allow All Edits in place of Allow in This Project), and Accept and Reject for a Claude Code
   one. */
const button = (id) => {
  const m = pkg.contributes.menus['editor/title'].find((x) => x.command === id);
  return { command: id, group: m.group, title: pkg.contributes.commands.find((c) => c.command === id).title };
};
const DIFFS = [['diffAllowOnce', 'diffAllowInProject', 'diffDeny'], ['diffAllowOnce', 'diffAllowAllEdits', 'diffDeny'], ['acceptProposedDiff', 'rejectProposedDiff']]
  .map((ids) => ids.map((id) => button(`agentTower.chat.${id}`)));

test('the button is in the navigation group, with an order just after none; the answers of a diff come first', () => {
  assert.equal(ours().group, 'navigation@0.5');
  assert.deepEqual(DIFFS.map((DIFF) => DIFF.map((d) => d.group)),
    [['navigation@-20', 'navigation@-19', 'navigation@-18'], ['navigation@-20', 'navigation@-19', 'navigation@-18'], ['navigation@-20', 'navigation@-19']]);
  assert.equal(pkg.contributes.menus['editor/title'].filter((m) => /^agentTower\.chat\.diff/.test(m.command)).length, 4, 'no other');
});

test('it sorts right after the Claude Code and Codex buttons, before buttons that set a sort order', () => {
  for (const codex of [CODEX, CODEX_PLUS]) {
    const me = ours();
    const sorted = [GITLENS, me, codex, CLAUDE].sort(compare);
    assert.deepEqual(sorted.map((e) => e.title), [CLAUDE.title, codex.title, me.title, GITLENS.title], codex.title);
  }
  for (const DIFF of DIFFS) {
    const onDiff = [ours(), CLAUDE, CODEX, ...DIFF].sort(compare).map((e) => e.title);
    assert.deepEqual(onDiff, [...DIFF.map((d) => d.title), CLAUDE.title, CODEX.title, ours().title], "and after a diff's answers, which are first in its title bar");
  }
});

/* Fails for an answer of a diff placed after a button of Agent Tower's that a diff's title bar may show too (its
   Open, Temporary Conversation, Codex, dependency and conversation list buttons), as VS Code then leaves the answer
   out of sight, in the title bar's "..." menu, once the bar holds nine actions. */
test("a diff's answers come before every other button Agent Tower puts in an editor's title bar", () => {
  const title = pkg.contributes.menus['editor/title'];
  const answers = DIFFS.flat().map((d) => d.command);
  /* Show Latest Changes is on the tab of a conversation's changes alone, never on a request's diff. */
  const elsewhere = ['agentTower.chat.refreshSessionChanges'];
  const others = title.filter((m) => !answers.includes(m.command) && !elsewhere.includes(m.command) && /^navigation(@|$)/.test(m.group || ''))
    .map((m) => ({ group: m.group, title: (pkg.contributes.commands.find((c) => c.command === m.command) || {}).title || m.command }));
  assert.ok(others.length >= 5, 'the other buttons are read');
  for (const a of DIFFS.flat()) {
    const later = others.filter((o) => compare(a, o) > 0).map((o) => o.title);
    assert.deepEqual(later, [], `${a.title} sorts before every other button`);
  }
});
