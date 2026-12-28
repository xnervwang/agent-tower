// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 990,
  window: 'restricted',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    check(await call('return vscode.workspace.isTrusted;') === false, 'the window opens the folder in Restricted Mode');
    /* VS Code asks for trust when something of its own needs it, such as a terminal it puts back in the panel; that is
       not this extension's, and the folder stays untrusted. */
    const trust = page.locator('.monaco-dialog-box').filter({ hasText: 'Do you trust the authors' }).first();
    if (await trust.waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false)) {
      note(`VS Code asked to trust the folder on its own (${((await dialog()) || {}).text || ''}); cancelled`.replace(/\s+/g, ' '));
      await trust.locator('.dialog-buttons .monaco-button').filter({ hasText: /^Cancel$/ }).first().click();
    }
    const r = await src('return src.result;');
    check(!!r && r.accepted, 'the stand-in source registers there too', r);
    await conversations(QCONVS());
    await showConversations();
    const listed = await until(async () => !!await convRow(`1. ${Q1}`), 20000, 300);
    check(!!listed, 'the Conversations view still lists the conversations and their questions', await convRows());
    if (!listed) return;
    await clickRow('agentTower.conversations', `1. ${Q1}`);
    const f = await answerFrame({ title: 'Asked about the release branch' });
    const s = f && await answerSays(f);
    check(!!s && s.status === 'Restricted Mode: this window does not send answers. Trust the workspace to send one.' && !s.box && !s.send
      && s.placeholder === '', 'the Answer view shows the question, says Restricted Mode sends no answer, and has its box and Send disabled, '
      + 'with no placeholder saying Ctrl+Enter sends', s);
    const faded = f && await f.evaluate(() => Number(getComputedStyle(document.getElementById('text')).opacity));
    check(faded > 0 && faded < 1, 'the disabled box is drawn faded, like the disabled Send, rather than as an empty box to type in', faded);
    const mine = (() => { try { return fs.readdirSync(path.join(profile.shared, 'attention')).filter((n) => fs.statSync(path.join(profile.shared, 'attention', n)).mtimeMs > launchedAt); } catch (_) { return []; } })();
    check(!mine.length, 'and the window writes nothing to the folder the windows share', mine);
    await showSessions('agentTower.sessions');
    const note = await until(() => sl.evaluate(() => { const n = document.querySelector('.sl-notice'); return n && n.innerText; }), 10000, 300);
    check(!!note && /Restricted Mode/.test(note) && /Manage Workspace Trust/.test(note) && !!await slWait((r) => r.some((x) => x.title === 'Asked about the release branch')),
      'the session list still shows the conversations, says it changes nothing in Restricted Mode, and offers Manage Workspace Trust', note);
    check(await sl.evaluate(() => document.querySelector('.sl-new-row').classList.contains('sl-hidden')), 'and has no New bar or temporary toggle');
    const wrote = (() => { try { const d = path.join(profile.shared, 'session-list'); return fs.readdirSync(d).filter((n) => fs.statSync(path.join(d, n)).mtimeMs > launchedAt); } catch (_) { return []; } })();
    check(!wrote.length, 'and writes none of its own data to the folder the windows share', wrote);
    await look('sessions-restricted', { expect: 'The Conversations side bar in Restricted Mode: no New bar, a note saying Restricted Mode: the list shows conversations and changes nothing, with a Manage Workspace Trust button, and the conversations listed below.' }, sidebarBox());
    await look('restricted', { expect: 'The window in Restricted Mode (a Restricted Mode badge at the left of the status bar). The Conversations view lists Asked about the release branch with its question; the Answer view shows that question with a greyed-out box and Send, and says Restricted Mode: this window does not send answers. Trust the workspace to send one.' },
      page.locator('#workbench\\.parts\\.panel'));
  })(); },
};
