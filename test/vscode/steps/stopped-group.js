// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 100,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    writePlan('paused', { nodes: [{ title: 'Port the importer', state: 'todo' }, { title: 'Write the notes', state: 'done' }] });
    await conversations([conv('run', 'Running a turn', 'working', 'working'), conv('paused', 'Paused for the night', 'idle', 'stopped', false, { running: false })]);
    await showConversations();
    const group = await until(async () => (await convRows() || []).find((r) => r.title === '1 not running, with open rows'), 15000, 300);
    check(!!group && group.icon === 'codicon-history' && group.expanded === 'false', 'a stopped conversation with open rows is listed under 1 not running, with open rows, folded', group);
    await clearToasts();
    await rowLoc('agentTower.conversations', '1 not running, with open rows').locator('.monaco-tl-twistie').click();
    const child = await until(async () => (await convRows() || []).find((r) => r.title === 'Paused for the night'), 10000, 300);
    check(!!child && child.level === 2 && child.icon === 'codicon-blank' && /^1 open · idle$/.test(child.description), 'unfolded, it shows the conversation with no dot and its one open row', child);
    const read = await convRows() || [];
    const seen = { group: (read.find((r) => r.title === '1 not running, with open rows') || {}).shown || '', child: (read.find((r) => r.title === 'Paused for the night') || {}).shown || '' };
    check(seen.group.startsWith('1 not running') && /Paused for the night 1 open/.test(seen.child),
      'in the panel\'s half width neither the group\'s count nor the conversation\'s 1 open is cut off', seen);
    await look('stopped-group', { expect: 'The Conversations view: Running a turn with a green dot, then a row 1 not running, with open rows with a history icon, unfolded (the end of its label may be cut off), and under it Paused for the night with no dot and 1 open · idle beside it. Where the view is too narrow for the whole row, the · idle may be cut off, but not the 1 at the start of the group row or the 1 open.' }, pane('agentTower.conversations'));
  })(); },
};
