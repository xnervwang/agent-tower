// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * More words of the screen that the handbook quotes, each read against the code that shows them: OpenCode's and
 * Antigravity's Restart now notice, the two headings of a scheduled prompt's box on a Claude Code page, the two buttons of a scheduled task's
 * confirmation for a mode that runs every tool unasked, the brief's name for a row still to do, the agents whose page
 * marks your own messages, and the items of the Conversations sidebar's title bar that sit in its `...` menu.
 * Only the quoted words and the facts are read, not how the handbook words the sentences around them.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  const doc = (name) => read(path.join('docs', name));
  const section = (text, head) => {
    const lines = text.split('\n');
    const at = lines.findIndex((l) => /^#{1,6} /.test(l) && l.replace(/^#+ /, '') === head);
    if (at < 0) return '';
    const level = lines[at].match(/^#+/)[0].length;
    const end = lines.findIndex((l, i) => i > at && /^#{1,6} /.test(l) && l.match(/^#+/)[0].length <= level);
    return lines.slice(at, end < 0 ? lines.length : end).join('\n');
  };

  /* The notice over an OpenCode page's message box while OpenCode waits to restart with changed settings. */
  const { textOf, ACTION } = require(path.join(root, 'chat', 'src', 'host', 'engine-restart.js'));
  eq(section(doc('opencode.md'), 'The Restart now notice').includes(`\`${textOf('opencode')}\``), true, "opencode.md quotes the Restart now notice as OpenCode's pages show it");
  /* The same notice on an Antigravity page while agy waits to restart with changed channels, and its button. */
  const agy = section(doc('antigravity.md'), 'When Agent Tower starts and stops agy');
  eq([agy.includes(`\`${textOf('antigravity')}\``), agy.includes(`**${ACTION}**`)], [true, true],
    "antigravity.md quotes the Restart now notice and names its button as Antigravity's pages show them");

  /* A Claude Code page heads a prompt Claude Code scheduled by what fired it, and an Agent Tower task's by the task. */
  const vm = read('chat/src/ui/view-model.js');
  const fired = /schedule_wakeup: '([^']+)'/.exec(vm);
  const task = /item\.fired = woke\.name \? `(Scheduled task ")\$\{woke\.name\}(")`/.exec(vm);
  const runs = section(doc('chat.md'), 'Context and background work');
  eq([!!fired && runs.includes(`\`${fired[1]}\``), !!task && runs.includes(`\`${task[1]}<name>${task[2]}\``)], [true, true],
    "chat.md quotes both headings of a scheduled prompt's box on a Claude Code page");

  /* The confirmation a task asks for a mode that runs every tool unasked: Create Anyway, or Save Anyway for a change. */
  const { unaskedAsk } = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
  const made = unaskedAsk({ name: 'x', kind: 'command', target: { kind: 'new' } }, false).button;
  const changed = unaskedAsk({ name: 'x', kind: 'prompt' }, true).button;
  const pages = ['scheduled-tasks-new-conversations.md', 'scheduled-tasks-commands.md'].map(doc);
  eq(pages.map((p) => p.includes(`**${made}**`) && p.includes(`**${changed}**`)), [true, true],
    'the chapters on tasks that run every tool unasked name both buttons of the confirmation');

  /* The brief names a row still to do as the Work plan view does, and the panel's chapter uses that name. */
  const brief = require(path.join(root, 'src', 'brief.js'));
  const shown = brief.page({ top: [{ row: '1', title: 'x', state: 'todo', open: true }], hasPlan: true }, require(path.join(root, 'src', 'conversations-text.js')).textFor('en'), () => '');
  const word = (/\((.+)\)$/.exec(shown.sections[0].lines[0].text) || [])[1];
  const panel = doc('conversations-panel.md');
  eq([word, panel.includes(`\`${word}\``), panel.includes('`todo`')], ['to do', true, false], 'conversations-panel.md names a row still to do as the brief shows it');

  /* Every agent's page marks your own messages in its colour, and the setting's row names each page. */
  const registry = require(path.join(root, 'src', 'engines', 'registry.js'));
  const agents = registry.ids().map((id) => registry.labelOf(id));
  const row = doc('chat.md').split('\n').find((l) => l.startsWith('| `agentTower.chat.userMessageEdge`')) || '';
  const pkg = JSON.parse(read('package.json'));
  const props = [].concat(pkg.contributes.configuration).reduce((o, c) => Object.assign(o, c.properties), {});
  const said = props['agentTower.chat.userMessageEdge'].markdownDescription;
  eq([agents.length, agents.filter((a) => !row.includes(`${a} page`)), agents.filter((a) => !said.includes(`${a} page`))], [4, [], []],
    "the handbook's row and the setting's description of agentTower.chat.userMessageEdge name every agent's page");

  /* The README lists the Conversations sidebar's title bar, with the items of its `...` menu after it says so. */
  const titled = (id) => String((pkg.contributes.commands.find((c) => c.command === id) || {}).title || id).replace(/^Agent Tower: /, '');
  const bar = pkg.contributes.menus['view/title'].filter((m) => m.when === 'view == agentTower.sessions');
  const line = read('README.md').split('\n').find((l) => l.startsWith('- [Agent Tower - Conversations](docs/conversations.md): **Search')) || '';
  const menuAt = line.indexOf('`...` menu');
  const misplaced = bar.filter((m) => {
    const at = line.indexOf(`**${titled(m.command)}**`);
    return at < 0 || (/^navigation/.test(m.group) ? menuAt >= 0 && at > menuAt : at < menuAt);
  }).map((m) => titled(m.command));
  eq([menuAt > 0, misplaced], [true, []], "the README puts the Conversations sidebar's title bar buttons before its `...` menu and the menu's items after it");
};
