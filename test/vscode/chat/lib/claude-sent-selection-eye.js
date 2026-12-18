// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The card of a selection on a sent message on a Claude Code page, as the Claude Code panel draws it (chat/media/chat.js
 * attachmentEl, src/engines/claude/conversation.js contentOf, mapper.js ideContextOf), for test/vscode/chat/run.js on
 * the stand-in claude program, with its transcript:
 *   sent       two messages, one with the lines selected in the editor, which go as Claude Code's <ide_selection>
 *              block, and one with a selection added to the message box, whose lines go after the message's words;
 *              each message's selection card ends with an eye button, Show the text that was sent, inside the card,
 *              and each message's words show as typed, without the path and the lines that went for the selection
 *   eye        a click on the eye opens an editor named Attachment holding the text that went for the selection: the
 *              words of the <ide_selection> block, without its tags, for the editor's, and the lines written after the
 *              words for the added one; not the file
 *   card       the card, a button, opens its file by Enter and by a click
 *   reloaded   after a reload of the window the conversation is drawn from its transcript: each message has its card
 *              again, the eye of each still opens the text that went for it, and the words still show as typed
 * The settings, the theme, the editors it opened and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const kit = require('./t7-bg-kit');
const { pointerAway } = require('./pointer-away');

const FILE = 'eye-harbour.txt';
const LINES = ['The harbour has three quays.', 'The north quay takes the ferries at dawn.', 'The south quay takes the freight.'];
/* The line selected for each message (0-based), and the word the stand-in answers with. */
const EDITOR_LINE = 1;
const ADDED_LINE = 2;
const FIRST = 'Reply with the single word PLUM.';
const SECOND = 'Reply with the single word FIG.';
const EYE = 'Show the text that was sent';

/* In the page: each sent message's selection cards, with their eye. */
function readCards() {
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
  return {
    status: document.body.dataset.status || '',
    messages: [...document.querySelectorAll('#log .msg.user')].map((m) => ({
      text: (m.querySelector('.msg-text, .text') || m).textContent.slice(0, 200),
      words: ((m.querySelector('.bubble') || {}).textContent || '').trim(),
      fences: m.querySelectorAll('.bubble pre, .bubble code').length,
      cards: [...m.querySelectorAll('.att-card')].map((c) => {
        const eye = c.querySelector('.att-sent');
        const box = c.getBoundingClientRect();
        const e = eye ? eye.getBoundingClientRect() : null;
        return { kind: [...c.classList].find((k) => k.startsWith('att-') && k !== 'att-card') || '', name: (c.querySelector('.att-name') || {}).textContent || '',
          path: c.dataset.path || '', role: c.getAttribute('role'), tab: c.tabIndex,
          eye: eye ? { title: eye.title, label: eye.getAttribute('aria-label'), shown: shown(eye), last: c.lastElementChild === eye,
            inside: e.left >= box.left - 0.5 && e.right <= box.right + 0.5 && e.top >= box.top - 0.5 && e.bottom <= box.bottom + 0.5 } : null };
      }),
    })),
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root, reload } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, reload } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const attachWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.attachSelection").globalValue;');
  await setting('workbench.colorTheme', 'Default Dark Modern');
  const file = path.join(folder, FILE);
  fs.writeFileSync(file, `${LINES.join('\n')}\n`);
  const c = await kit.conversation(t, 'sent-selection-eye', { CLAUDE_STAND_IN_TRANSCRIPT: '1' });
  if (!c) { await setting('workbench.colorTheme', themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const now = () => c.f.evaluate(readCards);
  const attachments = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => /^Attachment/.test(x.label) && x.input instanceof vscode.TabInputText)
    .map((x) => { const d = vscode.workspace.textDocuments.find((y) => y.uri.toString() === x.input.uri.toString()); return { label: x.label, text: d ? d.getText() : '' }; });`).then((x) => x || [], () => []);
  const closeAttachments = () => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => /^Attachment/.test(x.label))); return true;').catch(() => {});
  /* The tabs of the file, and closing them. */
  const fileTabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath.toLowerCase() === vscode.Uri.file(arg).fsPath.toLowerCase()).length;', file).then((n) => n || 0, () => 0);
  const closeFile = () => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath.toLowerCase() === vscode.Uri.file(arg).fsPath.toLowerCase())); return true;', file).catch(() => {});
  /* Selects line `n` of the file in an editor beside the chat, the focus in it, as the user does. */
  const select = (n) => call(`const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(arg.file));
    const ed = await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: false });
    ed.selection = new vscode.Selection(arg.n, 0, arg.n, arg.len); return true;`, { file, n, len: LINES[n].length });
  const pill = () => c.f.evaluate(() => { const p = document.getElementById('ctxPill'), b = document.getElementById('addSelection');
    return { pill: p && !p.hidden ? { kind: /ctx-selection/.test(p.className) ? 'selection' : /ctx-file/.test(p.className) ? 'file' : '', goes: p.classList.contains('on') } : null,
      add: b && !b.hidden ? b.textContent : '' }; });
  /* The selection card of the message whose words have `word`, or null. */
  const cardOf = (r, word) => { const m = r && r.messages.find((x) => x.text.includes(word)); return m ? m.cards.find((k) => k.kind === 'att-selection') || null : null; };
  /* Whether the message whose words have `word` shows `typed`, its words alone: no path of the file and no lines of it
     beside them, nor a block of code. */
  const wordsAlone = (r, word, typed) => { const m = r && r.messages.find((x) => x.text.includes(word));
    return !!m && m.words === typed && m.fences === 0 && !m.words.includes(FILE) && !LINES.some((l) => m.words.includes(l)); };
  const wordsOf = (r) => (r ? r.messages.map((x) => ({ words: x.words, fences: x.fences })) : null);
  /* The file's path as the text that went for a selection names it: as VS Code has the file's path, which on Windows
     writes the drive letter in lower case (c:\\…) whatever the folder's path given to the run has. */
  const sentPath = await call('return vscode.Uri.file(arg).fsPath;', file).catch(() => file) || file;
  const editorSaid = `The user selected the lines ${EDITOR_LINE + 1} to ${EDITOR_LINE + 1} from ${sentPath}:\n${LINES[EDITOR_LINE]}`;
  const addedSaid = `${sentPath}:${ADDED_LINE + 1}:\n\`\`\`\n${LINES[ADDED_LINE]}\n\`\`\``;
  /* A click on the eye of the selection card of the message with `word` opens an Attachment editor holding `want`. */
  const eyeOpens = async (word, ok) => {
    await closeAttachments();
    const before = await fileTabs();
    await c.f.evaluate((w) => { const m = [...document.querySelectorAll('#log .msg.user')].find((x) => x.textContent.includes(w)); const e = m && m.querySelector('.att-card.att-selection .att-sent'); if (e) e.scrollIntoView({ block: 'center' }); }, word);
    const eye = c.f.locator('#log .msg.user', { hasText: word }).locator('.att-card.att-selection .att-sent').first();
    await eye.click({ timeout: 8000 }).catch(() => {});
    const got = await until(async () => { const x = await attachments(); return x.some((d) => ok(d.text)) ? x : null; }, 10000, 200) || await attachments();
    return { tabs: got, opened: got.some((d) => /^Attachment/.test(d.label) && ok(d.text)), fileOpened: (await fileTabs()) > before };
  };
  /* The card of the message with `word` opens its file: by `how`, 'Enter' or 'click'. */
  const cardOpens = async (word, how) => {
    await closeFile();
    await until(async () => ((await fileTabs()) === 0 ? true : null), 5000, 200);
    const card = c.f.locator('#log .msg.user', { hasText: word }).locator('.att-card.att-selection').first();
    if (how === 'Enter') { await card.focus(); await card.press('Enter'); } else await card.locator('.att-name').click({ timeout: 8000 }).catch(() => {});
    return !!await until(async () => ((await fileTabs()) > 0 ? true : null), 10000, 200);
  };
  try {
    // SE1. A message with the lines selected in the editor, which go by themselves.
    await setting('agentTower.chat.attachSelection', undefined);
    await select(EDITOR_LINE);
    const on = await until(async () => { const x = await pill(); return x.pill && x.pill.kind === 'selection' && x.pill.goes ? x : null; }, 15000, 200);
    check(!!on, 'with a line selected in the editor, the selection goes with the message by itself', on || await pill());
    check(await c.send(FIRST), 'the first message goes', await now());
    const first = await until(async () => { const r = await now(); return r.status === 'idle' && cardOf(r, 'PLUM') ? r : null; }, 30000, 200);
    // SE2. A message with a selection added to the box: the button under it, "1 line selected", adds it as it is now,
    // and the editor's own then goes no more.
    await select(ADDED_LINE);
    const offered = await until(async () => { const x = await pill(); return /line selected/.test(x.add) ? x : null; }, 15000, 200);
    if (offered) await c.f.click('#addSelection');
    const added = await until(() => c.f.evaluate(() => document.querySelectorAll('#attachments .att-selection').length > 0 || null), 10000, 200);
    check(!!offered && !!added, 'with another line selected, "1 line selected" under the box adds it to the message as a card in the box', { offered, added: !!added, pill: await pill() });
    check(await c.send(SECOND), 'the second message goes, with the selection added to it', await now());
    const r = await until(async () => { const x = await now(); return x.status === 'idle' && cardOf(x, 'PLUM') && cardOf(x, 'FIG') ? x : null; }, 30000, 200);
    if (!check(!!r && !!first, 'both messages are drawn, each with a card of its selection', r || await now())) return;
    for (const [word, what] of [['PLUM', 'the lines selected in the editor'], ['FIG', 'the selection added to the box']]) {
      const k = cardOf(r, word);
      check(!!k.eye && k.eye.title === EYE && k.eye.label === EYE && k.eye.shown && k.eye.last && k.eye.inside && k.name.startsWith(FILE) && k.role === 'button' && k.tab === 0,
        `the card of ${what}, a button named after ${FILE}, ends with the eye, "${EYE}", inside the card`, k);
    }
    check(wordsAlone(r, 'PLUM', FIRST) && wordsAlone(r, 'FIG', SECOND),
      'each message shows its words as typed, without the path and the lines that went for its selection, as on Claude Code\'s panel', wordsOf(r));
    await pointerAway(page, c.f, until);
    await shot('claude-sent-selection-eye-01-cards', { features: ['claude-sent-selection-eye'], part: kit.EDITOR,
      expect: `A Claude Code chat tab in a dark theme with two sent messages, "${FIRST}" and "${SECOND}", each with a small card over its words naming ${FILE} and its line, and at the right end of each card, inside it, a small eye icon; each answered by one word, PLUM and FIG. Not: an eye outside a card, a card without one, nor a path of ${FILE} or a block of code under the words of either message.` });
    // SE3. The eye opens the text that went for the selection in an editor named Attachment, not the file.
    const fromEditor = await eyeOpens('PLUM', (x) => x.startsWith(editorSaid) && !x.includes('<ide_selection>') && !x.includes('</ide_selection>'));
    check(fromEditor.opened && !fromEditor.fileOpened, 'the eye of the editor\'s selection opens an editor named Attachment holding the words of its <ide_selection> block, without the tags, and not the file', { fromEditor, editorSaid });
    const fromBox = await eyeOpens('FIG', (x) => x === addedSaid);
    check(fromBox.opened && !fromBox.fileOpened, 'the eye of the added selection opens an editor named Attachment holding the lines written after the message\'s words', { fromBox, addedSaid });
    await closeAttachments();
    // SE4. The card itself, a button, opens its file by Enter and by a click.
    check(await cardOpens('PLUM', 'Enter'), 'Enter on the card of the editor\'s selection opens its file', await fileTabs());
    check(await cardOpens('FIG', 'click'), 'a click on the card of the added selection opens its file', await fileTabs());
    await closeFile();
    // SE5. After a reload of the window, drawn from the transcript, the editor's selection's eye still opens its text.
    if (typeof reload === 'function') {
      await reload();
      const tabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat").map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));');
      await until(async () => {
        const x = ((await tabs()) || []).find((y) => y.id === c.id);
        if (x && !x.active) await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', c.id).catch(() => false);
        return x && x.active ? true : null;
      }, 90000, 500);
      const f = await c.refind(60000);
      const again = f ? await until(async () => { const x = await now().catch(() => null); return x && cardOf(x, 'PLUM') && cardOf(x, 'FIG') ? x : null; }, 30000, 300) : null;
      if (check(!!again, 'after a reload of the window the conversation is drawn again, from its transcript, with the cards of both selections', again || { page: !!f })) {
        const k = cardOf(again, 'PLUM');
        check(!!k.eye && k.eye.title === EYE && k.eye.shown && k.eye.inside, 'the card of the editor\'s selection still ends with the eye', k);
        const reopened = await eyeOpens('PLUM', (x) => x.startsWith(editorSaid) && !x.includes('<ide_selection>'));
        check(reopened.opened && !reopened.fileOpened, 'and its eye still opens the words of the <ide_selection> block in an editor named Attachment', { reopened, editorSaid });
        const j = cardOf(again, 'FIG');
        check(!!j.eye && j.eye.title === EYE && j.eye.shown && j.eye.inside && j.name.startsWith(FILE) && j.role === 'button', 'the card of the added selection is drawn again too, a button named after the file, ending with the eye', j);
        const reopenedBox = await eyeOpens('FIG', (x) => x === addedSaid);
        check(reopenedBox.opened && !reopenedBox.fileOpened, 'and its eye opens the lines that went after the message\'s words', { reopenedBox, addedSaid });
        check(wordsAlone(again, 'PLUM', FIRST) && wordsAlone(again, 'FIG', SECOND), 'and each message still shows its words as typed', wordsOf(again));
        await closeAttachments();
      }
    } else console.log('  note  this run gives the step no reload, so the card drawn from the transcript is not checked');
  } finally {
    await closeAttachments();
    await closeFile();
    await setting('agentTower.chat.attachSelection', attachWas === undefined ? null : attachWas).catch(() => {});
    await setting('workbench.colorTheme', themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
    await sleep(300);
  }
}

module.exports = { run, readCards };
