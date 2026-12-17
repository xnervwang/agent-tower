// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the editor title bar puts the Agent Tower: Open button: right after the Claude Code and Codex buttons. VS Code
 * sorts an editor title bar's buttons by group, the navigation group first, then within a group by the order after
 * "@" (none counts as 0), then by command title (MenuService.compareMenuItems in the workbench). The Claude Code and
 * Codex buttons have no order and "Agent Tower: Open" would sort before them by title, so this one has an
 * order between 0 and the 1 of the buttons of a proposed change.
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

/* The buttons package.json gives a proposed change's tab: three for a Codex request and three for an OpenCode one. */
const button = (id) => {
  const m = pkg.contributes.menus['editor/title'].find((x) => x.command === id);
  return { group: m.group, title: pkg.contributes.commands.find((c) => c.command === id).title };
};
const DIFFS = [['diffAllowOnce', 'diffAllowInProject', 'diffDeny'], ['diffYes', 'diffYesAlways', 'diffNo']]
  .map((ids) => ids.map((id) => button(`agentTower.chat.${id}`)));

test('the button is in the navigation group, with an order between none and 1', () => {
  assert.equal(ours().group, 'navigation@0.5');
  for (const DIFF of DIFFS) assert.deepEqual(DIFF.map((d) => d.group), ['navigation@1', 'navigation@2', 'navigation@3']);
  assert.equal(pkg.contributes.menus['editor/title'].filter((m) => /^agentTower\.chat\.diff/.test(m.command)).length, 6, 'no other');
});

test('it sorts right after the Claude Code and Codex buttons, before buttons that set a sort order', () => {
  for (const codex of [CODEX, CODEX_PLUS]) {
    const me = ours();
    const sorted = [GITLENS, me, codex, CLAUDE].sort(compare);
    assert.deepEqual(sorted.map((e) => e.title), [CLAUDE.title, codex.title, me.title, GITLENS.title], codex.title);
  }
  for (const DIFF of DIFFS) {
    const onDiff = [...DIFF, ours(), CLAUDE].sort(compare).map((e) => e.title);
    assert.deepEqual(onDiff, [CLAUDE.title, ours().title, ...DIFF.map((d) => d.title)], "and before a proposed change's own buttons");
  }
});
