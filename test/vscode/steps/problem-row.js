// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 110,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    await showConversations();
    await src('return src.setProblem(arg);', 'the made-up agent could not read its sessions folder');
    const row = await until(async () => { const r = await convRows(); return r && r[0] && r[0].title === 'Could not list the running conversations' && r[0]; }, 15000, 300);
    check(!!row && row.icon === 'codicon-warning' && row.aria.includes('could not read its sessions folder'),
      'a source that says what went wrong with its list gets a warning row at the top, with what it said in the tooltip', row || await convRows());
    await look('problem-row', { expect: 'The Conversations view\'s first row is Could not list the running conversations, with an orange warning icon; a view this narrow may cut that title short. Any conversations listed follow it.' }, pane('agentTower.conversations'));
    await src('return src.setProblem("");');
    check(!!await until(async () => { const r = await convRows(); return r && !r.some((x) => x.title === 'Could not list the running conversations'); }, 15000, 300),
      'and the row goes once the list comes back without one');
  })(); },
};
