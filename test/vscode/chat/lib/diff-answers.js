// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The two other answers in a permission request's diff, for test/vscode/chat/run.js after its other steps, on the fake
 * backend: in a new conversation the model asks to write a file twice; the first diff is answered with Deny in its title
 * bar and the file is not written, the second with Allow in This Project and it is. The fake backend's turn for "Use the
 * write tool to create a file named <name> containing the word <word>." asks before it writes (fake-backend.js PROMPTS).
 * Then a third request, for where the focus goes back to once the page has it again with nothing on it focused, as the
 * Claude Code panel puts it (lib/focus-back.js): from its Deny, on Deny; from the message box, in the box; once it is
 * answered and nothing waits, in the box.
 */
const fs = require('fs');
const path = require('path');
const { helpers, focusDiffGroup } = require('./window');
const { awayAndBack } = require('./focus-back');

const EDITOR = '#workbench\\.parts\\.editor';

/* t: { page, call, check, shot, until, sleep, frameWith, folder } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, folder } = t;
  const { viaUi } = helpers(call);
  const diffOpen = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).some((x) => /proposed change/.test(x.label));');
  await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");');
  let chat = await frameWith(page, '#input', 20000);
  if (!check(!!chat, 'a new conversation opens for the diff answers')) return;

  /* Asks for `name`, opens the request's diff and answers it from the diff's title bar with the button `label`,
     clicked through `click` once `picture` has taken the diff; gives what the request says it was answered with, and
     whether the diff closed. */
  const answer = async (name, word, label, click, picture) => {
    await chat.fill('#input', `Use the write tool to create a file named ${name} containing the word ${word}.`);
    await chat.press('#input', 'Enter');
    const view = await until(() => chat.$('#log .permission:not(.settled) button.diff:not([hidden])'), 30000);
    if (!view) return { asked: false };
    await view.click();
    await focusDiffGroup(call);
    const button = await page.waitForSelector(`.editor-actions [aria-label="${label}"]`, { timeout: 15000 }).catch(() => null);
    if (button) {
      await picture();
      await click(() => page.locator(`.editor-actions [aria-label="${label}"]`).first().click());
    }
    const closed = await until(async () => (!(await diffOpen()) ? true : null), 10000);
    chat = await frameWith(page, '#input', 30000);
    const said = await until(() => chat.evaluate(() => { const r = [...document.querySelectorAll('#log .permission.settled .perm-result')].pop(); return r && r.textContent ? r.textContent : null; }), 15000);
    await until(() => chat.evaluate(() => document.body.dataset.status === 'idle' || null), 30000);
    return { asked: true, button: !!button, closed: !!closed, said };
  };

  const denied = await answer('deny-me.txt', 'no', 'Deny', (act) => viaUi('agentTower.chat.diffDeny', act), () => shot('diff-01-deny', { features: ['diff title bar answers'],
    expect: 'A diff editor "deny-me.txt (proposed change)" is open in a group to the right of the conversation, empty on the left and "no" on the right; at the right end of its tab row a check, a double check and a cross icon (Allow Once, Allow in This Project, Deny).' }));
  check(denied.asked && denied.button && denied.closed && /^Denied/.test(denied.said || '') && !fs.existsSync(path.join(folder, 'deny-me.txt')),
    "Deny in a diff's title bar refuses the request: the diff closes and the file is not written", denied);
  const allowed = await answer('project-ok.txt', 'yes', 'Allow in This Project', (act) => viaUi('agentTower.chat.diffAllowInProject', act), () => shot('diff-02-allow-in-project', { features: ['diff title bar answers'],
    expect: 'A diff editor "project-ok.txt (proposed change)" is open in a group to the right of the conversation, empty on the left and "yes" on the right; at the right end of its tab row the check, double check and cross icons.' }));
  const written = (() => { try { return fs.readFileSync(path.join(folder, 'project-ok.txt'), 'utf8'); } catch (_) { return null; } })();
  check(allowed.asked && allowed.button && allowed.closed && /^Allowed in this project/.test(allowed.said || '') && written === 'yes',
    "Allow in This Project in a diff's title bar allows the request: the diff closes and the file is written", { ...allowed, written });
  await shot('diff-03-answered', { features: ['diff title bar answers'], part: EDITOR,
    expect: 'The conversation after the two requests: the write of deny-me.txt has a row ending "· Denied"; the write of project-ok.txt has no row of its own for its request, its write row is done, and the reply says project-ok.txt now holds yes.' });

  /* Where the focus goes back to while a request waits, then once it is answered. */
  const DENY = '#log .permission:not(.settled) .perm-actions > button[data-decision="deny"]';
  await call('await vscode.commands.executeCommand("workbench.action.focusActiveEditorGroup"); return true;');
  await chat.fill('#input', 'Use the write tool to create a file named back-here.txt containing the word back.');
  await chat.press('#input', 'Enter');
  const waits = await until(() => chat.$(`${DENY}:not([hidden])`), 30000);
  if (check(!!waits, 'a third request waits, for where the focus goes back to')) {
    const agent = await chat.evaluate(() => document.body.dataset.agent);
    await chat.evaluate((sel) => document.querySelector(sel).focus(), DENY);
    const fromDeny = await awayAndBack(t, chat);
    check(fromDeny.left && fromDeny.back && fromDeny.at === 'answer deny', `${agent}'s page: from the request's Deny, Deny has the focus again once the page has it back`, fromDeny);
    await chat.evaluate(() => document.getElementById('input').focus());
    const fromBox = await awayAndBack(t, chat);
    check(fromBox.left && fromBox.back && fromBox.at === 'message box', `${agent}'s page: from the message box, with the request waiting, the message box`, fromBox);
    await chat.click(DENY);
    const idle = await until(() => chat.evaluate(() => (document.body.dataset.status === 'idle' && !document.querySelector('#log .permission:not(.settled)')) || null), 30000);
    const answered = await awayAndBack(t, chat);
    check(!!idle && answered.left && answered.back && answered.at === 'message box', `${agent}'s page: the request answered, nothing waits: the message box`, answered);
    await shot('focus-back-02-opencode', { features: ['focus-back'], part: EDITOR,
      expect: `The ${agent} conversation after the third request, denied: the write of back-here.txt with a red dot and "The user denied the change." under its line, the reply under it, and the message box at the bottom with the focus, its border in the focus colour. No request card anywhere.` });
  }
  await page.mouse.move(5, 5);
  await sleep(300);
}

module.exports = { run };
