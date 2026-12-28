// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The two other answers in a permission request's diff, for test/vscode/chat/run.js after its other steps, on the fake
 * backend: in a new conversation the model asks to write a file twice; the first diff is answered with Deny in its title
 * bar and the file is not written, the second with Allow in This Project and it is. The fake backend's turn for "Use the
 * write tool to create a file named <name> containing the word <word>." asks before it writes (fake-backend.js PROMPTS).
 * Then a third request, to check where the focus goes when the page gets it back with nothing on it focused, which is
 * where the Claude Code panel puts it (lib/focus-back.js): from its Deny, on Deny; from the message box, in the box;
 * once it is answered and nothing waits, in the box. The card lights the answer the focus is on, as the panel's does; a
 * click on the log's empty room gives the log the focus while the lit answer stays lit, and coming back by such a
 * click puts the focus where coming back by its editor tab does; with nothing waiting a letter typed on the log goes
 * to the message box.
 */
const fs = require('fs');
const path = require('path');
const { helpers, focusDiffGroup } = require('./window');
const { awayAndBack, awayAndBackByLog, clickLog, where } = require('./focus-back');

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
    expect: 'A diff editor "deny-me.txt (proposed change)" is open in a group to the right of the conversation, the group too narrow for VS Code to show two sides, so in one column: an empty removed line 1 over the added line 1 "no"; at the right end of its tab row a check, a double check and a cross icon (Allow Once, Allow in This Project, Deny).' }));
  check(denied.asked && denied.button && denied.closed && /^Denied/.test(denied.said || '') && !fs.existsSync(path.join(folder, 'deny-me.txt')),
    "Deny in a diff's title bar refuses the request: the diff closes and the file is not written", denied);
  const allowed = await answer('project-ok.txt', 'yes', 'Allow in This Project', (act) => viaUi('agentTower.chat.diffAllowInProject', act), () => shot('diff-02-allow-in-project', { features: ['diff title bar answers'],
    expect: 'A diff editor "project-ok.txt (proposed change)" is open in a group to the right of the conversation, in one column as VS Code shows a change in a group this narrow: an empty removed line 1 over the added line 1 "yes"; at the right end of its tab row the check, double check and cross icons.' }));
  const written = (() => { try { return fs.readFileSync(path.join(folder, 'project-ok.txt'), 'utf8'); } catch (_) { return null; } })();
  check(allowed.asked && allowed.button && allowed.closed && /^Allowed in this project/.test(allowed.said || '') && written === 'yes',
    "Allow in This Project in the diff's title bar allows the request, closes the diff and writes the file", { ...allowed, written });
  await shot('diff-03-answered', { features: ['diff title bar answers'], part: EDITOR,
    expect: 'The conversation after the two requests: the write of deny-me.txt has a row ending "· Denied"; the write of project-ok.txt has no row of its own for its request, its write row is done, and the reply says project-ok.txt now holds yes. The page\'s header is the conversation\'s title, which the stand-in OpenCode makes of the first message\'s first 60 characters, so it stops at "contai" with no ellipsis, the header having room for more.' });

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
    check(fromDeny.left && fromDeny.back && fromDeny.at === 'answer deny', `${agent}'s page: focus that left from the request's Deny goes back to Deny when the page gets it back`, fromDeny);
    await chat.evaluate(() => document.getElementById('input').focus());
    const fromBox = await awayAndBack(t, chat);
    check(fromBox.left && fromBox.back && fromBox.at === 'message box', `${agent}'s page: from the message box, with the request waiting, the message box`, fromBox);
    /* The answer lit follows the focus; the log's empty room, as the panel's list of messages. */
    const SESSION = '#log .permission:not(.settled) .perm-actions > button[data-decision="allowSession"]';
    await chat.evaluate((sel) => document.querySelector(sel).focus(), DENY);
    const denyLit = await chat.evaluate(where);
    check(denyLit.at === 'answer deny' && denyLit.lit === 'deny', `${agent}'s page: with the focus on Deny, Deny is the lit answer`, denyLit);
    const onLog = await clickLog(t, chat);
    check(onLog.clicked && onLog.at === 'log' && onLog.lit === 'deny', `${agent}'s page: a click on the log's empty room gives the log the focus, and Deny stays lit`, onLog);
    await page.mouse.move(5, 5);
    await shot('focus-back-04-opencode-log', { features: ['focus-back'], part: EDITOR,
      expect: `The ${agent} conversation with the request to write back-here.txt waiting over the message box: its Deny lit, filled in the button colour, and Allow once and Allow in this project not filled; no focus ring round the log, and the message box without the focus colour or a caret.` });
    await chat.evaluate((sel) => document.querySelector(sel).focus(), DENY);
    const denyByLog = await awayAndBackByLog(t, chat);
    check(denyByLog.left && denyByLog.clicked && denyByLog.back && denyByLog.at === 'answer deny', `${agent}'s page: from Deny, back by a click on the log's empty room: Deny`, denyByLog);
    await chat.evaluate((sel) => document.querySelector(sel).focus(), SESSION);
    const fromSession = await awayAndBack(t, chat);
    check(fromSession.left && fromSession.back && fromSession.at === 'answer allowSession' && fromSession.lit === 'allowSession',
      `${agent}'s page: from Allow in this project, it has the focus again and is lit`, fromSession);
    await chat.evaluate((sel) => document.querySelector(sel).focus(), DENY);
    const denyAgain = await awayAndBack(t, chat);
    check(denyAgain.left && denyAgain.back && denyAgain.at === 'answer deny' && denyAgain.lit === 'deny', `${agent}'s page: and right after, from Deny, Deny again`, denyAgain);
    await chat.evaluate(() => document.getElementById('input').focus());
    const boxByLog = await awayAndBackByLog(t, chat);
    check(boxByLog.left && boxByLog.clicked && boxByLog.back && boxByLog.at === 'message box', `${agent}'s page: from the message box, back by a click on the log's empty room: the message box`, boxByLog);
    await chat.click(DENY);
    const idle = await until(() => chat.evaluate(() => (document.body.dataset.status === 'idle' && !document.querySelector('#log .permission:not(.settled)')) || null), 30000);
    const answered = await awayAndBack(t, chat);
    check(!!idle && answered.left && answered.back && answered.at === 'message box', `${agent}'s page: the request answered, nothing waits: the message box`, answered);
    const idleLog = await clickLog(t, chat);
    check(idleLog.clicked && idleLog.at === 'log', `${agent}'s page: nothing waits, a click on the log's empty room gives the log the focus`, idleLog);
    await page.keyboard.press('z');
    const typed = await until(async () => { const x = await chat.evaluate(() => ({ id: document.activeElement && document.activeElement.id, value: document.getElementById('input').value })); return x.id === 'input' && x.value === 'z' ? x : null; }, 3000, 100);
    check(!!typed, `${agent}'s page: a letter typed then goes to the message box`, typed || await chat.evaluate(() => ({ id: document.activeElement && document.activeElement.id, value: document.getElementById('input').value })));
    await chat.evaluate(() => { const i = document.getElementById('input'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); i.focus(); });
    await shot('focus-back-02-opencode', { features: ['focus-back'], part: EDITOR,
      expect: `The ${agent} conversation after the third request, denied: the write of back-here.txt ending in a grey "Declined", the reply under it, and the message box at the bottom with the focus, its border in the focus colour. No request card anywhere.` });
  }
  await page.mouse.move(5, 5);
  await sleep(300);
}

module.exports = { run };
