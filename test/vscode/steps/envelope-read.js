// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 70,
  window: 'main',
  needs: ['conversation-dots'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('conversation-dots');
    await openConv('done-new');
    await frontIs('Stopped with a reply not read');
    /* Opening an editor gives a maximized panel its height back. */
    await showConversations();
    const gone = await until(async () => { const r = await convRow('Stopped with a reply not read'); return r && !r.badge && r; }, 15000, 300);
    check(!!gone, 'opening a conversation with a reply not read takes the bell off its row', await convRow('Stopped with a reply not read'));
    const others = (await convRows() || []).filter((r) => r.badge).map((r) => r.title);
    check(sameList(others.sort(), ['Background work, reply not read', LONG, 'Running, with a reply not read yet'].sort()), 'and leaves the others\' bells', others);
    await look('envelope-read', { expect: 'The same eight rows. Stopped with a reply not read now has no bell and no dot (its long title may leave no room for the idle after it); Running, with a reply not read yet, Background work, reply not read and the long-titled row still end with a bell.' },
      pane('agentTower.conversations'));
    await patch('done-new', { unseen: true, state: 'unread' });
    await openNotes();
  })(); },
};
