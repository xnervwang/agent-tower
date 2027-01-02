// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Review changes in the header of an OpenCode conversation (chat/media/opencode-changes.js, src/host/opencode-changes.js),
 * on the fake backend, whose sessionChanges() gives the files a conversation's turns wrote as OpenCode 2's session.diff
 * does: a new conversation has no button; once a turn has written a file, the first of the header's buttons shows the
 * Changes mark alone, as nothing has been counted yet; a click opens a multi-file diff titled "Changes: <title>" with
 * the file empty on the left and its words on the right, and the button then shows the figures (+1), named after them;
 * a later turn that writes another file leaves the figures in a paler ink, its tooltip saying they were counted before
 * the latest turn; a click counts again and shows both files. Nothing is counted between the clicks: the backend's
 * sessionChanges() is called once for each.
 */
const fs = require('fs');
const path = require('path');

const EDITOR = '#workbench\\.parts\\.editor';

/* In the page: the button and the header's first button. */
function readButton() {
  const acts = document.querySelector('#pageHead .page-acts');
  const b = document.querySelector('.oc-review');
  if (!b || !acts) return null;
  const stats = b.querySelector('.cl-review-stats');
  const mark = b.querySelector('.cl-review-mark');
  return { shown: !b.hidden && b.getClientRects().length > 0, firstOfActs: acts.firstElementChild === b, unread: b.classList.contains('oc-unread'),
    stale: b.classList.contains('oc-stale'), busy: b.getAttribute('aria-busy') === 'true', words: stats ? [...stats.children].map((c) => c.textContent) : [],
    mark: mark ? getComputedStyle(mark).display : '', label: b.getAttribute('aria-label') || '', title: b.title || '',
    statsOpacity: stats ? Number(getComputedStyle(stats).opacity) : 1 };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, folder } = t;
  await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");');
  let chat = await frameWith(page, '#input', 20000);
  if (!check(!!chat, 'oc-review-changes: a new OpenCode conversation opens')) return;
  const read = () => chat.evaluate(readButton).catch(() => null);
  const before = await read();
  check(!!before && !before.shown, 'oc-review-changes: a conversation with no turn has no Review changes button', before);

  /* Asks the fake backend to write `name` holding `word`, allows the request, and waits for the turn to end. */
  const writeTurn = async (name, word) => {
    await chat.fill('#input', `Use the write tool to create a file named ${name} containing the word ${word}.`);
    await chat.press('#input', 'Enter');
    const allow = await until(() => chat.$('#log .permission:not(.settled) .perm-actions > button[data-decision="allowOnce"]:not([hidden])'), 30000);
    if (allow) await allow.click();
    await until(() => chat.evaluate(() => (document.body.dataset.status === 'idle' && !document.querySelector('#log .permission:not(.settled)')) || null), 30000);
    return !!allow && fs.existsSync(path.join(folder, name));
  };
  /* The changes tabs open: { label, kind } (the kind of the tab's input, for the log), found by their title. */
  const changeTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => /^Changes: /.test(x.label))
    .map((x) => ({ label: x.label, kind: x.input && x.input.constructor ? x.input.constructor.name : typeof x.input }));`);
  const closeChangeTabs = () => call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => /^Changes: /.test(x.label));
    if (tabs.length) await vscode.window.tabGroups.close(tabs, true); return tabs.length;`);
  /* The documents the diffs show, from the extension's changes scheme: { path, side, set, text }. */
  const changeDocs = () => call(`return vscode.workspace.textDocuments.filter((d) => d.uri.scheme === 'agenttowerchat-oc-changes')
    .map((d) => { const [set, side] = String(d.uri.query).split('/'); return { path: d.uri.path, side, set, text: d.getText() }; });`);
  const reads = () => call('const b = globalThis.__agentTowerChatFakeChanges; return b ? b.count : 0;');
  try {
    const first = 'review-a.txt';
    const second = 'review-b.txt';
    const wrote = await writeTurn(first, 'alpha');
    if (!check(wrote, `oc-review-changes: the conversation's turn writes ${first}`)) return;
    const unread = await until(async () => { const x = await read(); return x && x.shown ? x : null; }, 10000);
    check(!!unread && unread.firstOfActs && unread.unread && unread.mark === 'block' && unread.words.length === 0 && unread.label === 'Review changes',
      'oc-review-changes: once a turn has ended the first of the header\'s buttons is Review changes, with the Changes mark alone: nothing has been counted yet', unread || await read());
    check(!!unread && /counts this conversation's changes when you open them/.test(unread.title), 'oc-review-changes: its tooltip says the changes are counted when opened', unread && unread.title);
    await shot('oc-review-changes-01-unread', { features: ['oc-review-changes'], part: EDITOR,
      expect: 'An OpenCode chat tab after a turn that wrote review-a.txt. In the header at the top right, the first of the header\'s buttons, just left of the bookmark button, a small square icon (a box with a plus over a dash) with no frame and no figures. Not: figures such as +1, or the icon below the message box.' });

    const readsBefore = await reads();
    await chat.click('.oc-review');
    const opened = await until(async () => { const tabs = await changeTabs(); return tabs.length ? tabs : null; }, 15000);
    console.log(`  note  oc-review-changes: tabs ${JSON.stringify(opened)}`);
    check(!!opened && opened.length === 1 && /^Changes: Use the write tool/.test(opened[0].label),
      'oc-review-changes: a click opens one multi-file diff titled "Changes: <title>"', opened || await changeTabs());
    const shown = await until(async () => { const d = (await changeDocs()).filter((x) => /\/review-a\.txt$/.test(x.path)); return d.length ? d : null; }, 15000);
    check(!!shown && shown.length === 1 && shown[0].side === 'now' && shown[0].text === 'alpha',
      'oc-review-changes: it shows review-a.txt, new, with only a right side, which holds the file as the turn wrote it', shown || await changeDocs());
    const counted = await until(async () => { const x = await read(); return x && !x.unread && x.words.length ? x : null; }, 10000);
    check(!!counted && counted.words.join() === '+1' && counted.label === 'Review changes: 1 file, 1 line added' && !counted.stale && /^Review changes: 1 file, 1 line added\. Counted at \d\d:\d\d\.$/.test(counted.title),
      'oc-review-changes: the button then shows +1, named after the changes, with the time they were counted', counted || await read());
    check((await reads()) === readsBefore + 1, 'oc-review-changes: the click read the changes once', { before: readsBefore, after: await reads() });
    await chat.evaluate(() => document.getElementById('input').focus()).catch(() => {});
    await shot('oc-review-changes-02-opened', { features: ['oc-review-changes'], part: EDITOR,
      expect: 'A multi-file diff editor titled "Changes: …" (the conversation\'s title) holding review-a.txt, empty on the left and "alpha" on the right, beside or in front of the OpenCode chat. If the chat\'s header shows, its first button reads "+1" in green inside a thin frame.' });
    await closeChangeTabs();
    chat = await frameWith(page, '#input', 20000);

    await writeTurn(second, 'beta');
    const stale = await until(async () => { const x = await read(); return x && x.stale ? x : null; }, 10000);
    check(!!stale && stale.words.join() === '+1' && stale.statsOpacity < 1 && stale.mark !== 'none' && /before the latest turn: click to count again\.$/.test(stale.title),
      'oc-review-changes: after another turn the figures stay, in a paler ink, as counted before the latest turn, with the Changes mark before them as before the first count', stale || await read());
    check((await reads()) === readsBefore + 1, 'oc-review-changes: the turn that ended read nothing', { before: readsBefore, after: await reads() });
    await page.mouse.move(5, 5);
    await shot('oc-review-changes-03-stale', { features: ['oc-review-changes'], part: EDITOR,
      expect: 'An OpenCode chat tab after a second turn that wrote review-b.txt. In the header at the top right, the first button shows a small square icon with a plus and a minus in it and then "+1", inside a thin frame, the figure paler than a fresh green. Not: the icon alone with no frame, the figure alone, or "+2".' });
    await chat.click('.oc-review');
    const again = await until(async () => { const x = await read(); return x && !x.stale && x.words.join() === '+2' ? x : null; }, 15000);
    /* The second opening's documents: review-b.txt, and review-a.txt beside it in the same set. */
    const both = await until(async () => {
      const d = await changeDocs();
      const b = d.find((x) => /\/review-b\.txt$/.test(x.path));
      return b && d.some((x) => /\/review-a\.txt$/.test(x.path) && x.set === b.set) && b.text === 'beta' ? d : null;
    }, 15000);
    check(!!again && again.label === 'Review changes: 2 files, 2 lines added' && again.mark === 'none' && again.statsOpacity === 1 && !!both,
      'oc-review-changes: a click counts again: +2 in the usual ink with no mark, and the diff holds both files', { button: again || await read(), docs: both || await changeDocs(), tabs: await changeTabs() });
  } finally {
    await closeChangeTabs().catch(() => {});
    for (const f of ['review-a.txt', 'review-b.txt']) { try { fs.rmSync(path.join(folder, f), { force: true }); } catch (_) { /* gone */ } }
    await sleep(200);
  }
}

module.exports = { run, readButton };
