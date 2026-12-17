// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Esc with the focus on a waiting Claude Code request card, out of its box for other words, as Claude Code's panel
 * takes it, for test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-stopped-request.js,
 * with its profile and its transcript):
 *   - on 1 Yes with the box empty, on the second answer and on No with words in the box: the request is answered no
 *     without the words, which ends the turn, the row ends in Declined, the words go to the message box on a line after
 *     its draft with the focus there, and are not in the call's result;
 *   - on the fold button of a card folded to its title: nothing, the card still waiting and the turn still running; a
 *     held key's repeat on 1 Yes: nothing; then Esc on 1 Yes declines it, Declined, as nothing stopped the turn before.
 * Each turn ends in an Interrupted row; the end words are pills in the theme's ink (claude-stop-kinds), read in a dark
 * and a light theme; once the conversation is opened again from its transcript all four rows end in Declined. The
 * theme, the channels and the tabs are put back.
 */
const path = require('path');
const C = require('./t2-cards');
const { helpers } = require('./window');
const { readRows } = require('./claude-stop-kinds');
const { pointerAway } = require('./pointer-away');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const MESSAGE = '[turn:claude-stopped-request] Count each item in the total.';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const CARD = '#log .permission:not(.settled)';
const BOX = `${CARD} input.perm-deny`;
const DRAFT = 'draft words';
const WORDS = { second: 'use t2 instead', no: 'put it in notes/t3', held: 'use t4 please' };
const ANSWER = { yes: 'allowOnce', second: 'allowSession', no: 'deny' };

/* The card's state: whether one waits, folded or not, the answer with the focus, and the Esc keys the page's window saw
   after the page, with whether the page took them (default prevented). */
function readCard(sel) {
  const card = document.querySelector(sel);
  const ae = document.activeElement;
  return { open: !!card, folded: !!card && !!card.querySelector('button.perm-fold[aria-expanded="false"]'),
    focus: ae && ae.dataset ? ae.dataset.decision || (ae.classList.contains('perm-fold') ? 'fold' : ae.id || ae.tagName) : null,
    status: document.body.dataset.status || '', seen: (window.__cardEsc || []).slice() };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root, home } */
async function run(t) {
  const { page, call, check, shot, until, frameWith, folder, root } = t;
  const { setting } = helpers(call);
  const { EDIT, OPENING } = C.turnOf('claude-stopped-request');
  C.putFiles(folder, { [EDIT.file]: EDIT.before });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const channelsWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], uri: x.input.uri.toString(), active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  let id = '';
  try {
    await theme(DARK);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    // CE1. The stand-in with its profile and its transcript, the folder trusted, and a new Claude Code conversation.
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in card Esc', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: path.join(root, 'claude-card-escape.jsonl'), CLAUDE_STAND_IN_PROFILE: 'claude-stopped-request', CLAUDE_STAND_IN_TRANSCRIPT: '1' } }]);
    const trusted = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, folder);
    check(trusted === true, 'the workspace folder is trusted for Claude Code before the conversation', trusted);
    const known = ((await chatTabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
    id = await until(async () => { const x = ((await chatTabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
    let f = id ? await frameWith(page, '#input', 30000, id) : null;
    if (!check(!!f && await f.evaluate(() => document.body.dataset.agent || '') === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat tab on the stand-in channel', { id })) return;
    await f.evaluate(() => { window.__cardEsc = []; window.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.__cardEsc.push({ prevented: e.defaultPrevented, repeat: e.repeat }); }); });
    const read = () => f.evaluate(readRows);
    const card = () => f.evaluate(readCard, CARD);
    const cardWith = () => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((c) => c.label === 'Make this edit to' && c.tool === `${path.basename(EDIT.file)}?`) || null; }, 30000, 300);
    /* Reads the rows until `n` calls have ended and the turn is over, in theme `kind`. */
    const settled = async (n, kind) => (await until(async () => {
      const v = await read();
      const done = v.rows.filter((r) => r.state && r.state !== 'Running…');
      return v.status === 'idle' && v.cards === 0 && done.length >= n && v.light === (kind === 'light') ? v : null;
    }, 30000, 300)) || read();
    /* Sends the message and waits for the Edit's card; then puts `draft` in the message box and `words` in the card's box. */
    const asks = async (tag, draft, words) => {
      await f.fill('#input', '');
      await C.send(f, MESSAGE);
      if (!check(!!(await cardWith()), `${tag}: the Edit of total.js asks with its card`, await f.evaluate(C.readCards))) return false;
      /* The card's change opens in a diff tab beside the conversation; it is waited for, so that its opening takes no
         focus once the request is answered, and a click in the message box gives the page the focus back. */
      const diff = await until(async () => ((await C.diffTabs(call)) || []).find((d) => d.label.includes(path.basename(EDIT.file))) || null, 15000, 200);
      check(!!diff, `${tag}: the change opens in its diff tab`, await C.diffTabs(call));
      if (words) {
        await C.tap(f, BOX);
        await page.keyboard.type(words);
      }
      await C.tap(f, '#input');
      if (draft) await f.fill('#input', draft);
      const ok = await until(() => f.evaluate(([sel, w, d]) => { const b = document.querySelector(sel); return !!b && b.value === w && document.getElementById('input').value === d && document.hasFocus(); }, [BOX, words || '', draft || '']), 10000, 100);
      return check(!!ok, `${tag}: the draft "${draft || ''}" in the message box, the words "${words || ''}" in the card's box`, await card());
    };
    /* Gives the focus to one of the card's answers, or its fold button, and waits until it has it. */
    const focusOn = async (what) => {
      const sel = what === 'fold' ? `${CARD} button.perm-fold` : `${CARD} button[data-decision="${ANSWER[what]}"]`;
      await f.evaluate((s) => { const b = document.querySelector(s); if (b) b.focus(); }, sel);
      return !!(await until(async () => ((await card()).focus === (what === 'fold' ? 'fold' : ANSWER[what])) || null, 5000, 100));
    };
    /* Esc on `what`; then the row ends in Declined, the words in the message box after the draft, the focus there. */
    const declines = async (tag, what, n, draft, words, kind) => {
      check(await focusOn(what), `${tag}: the focus on the card's ${what === 'yes' ? '1 Yes' : what === 'no' ? 'No' : 'second answer'}`, await card());
      const seen = (await card()).seen.length;
      await page.keyboard.press('Escape');
      const v = await settled(n, kind);
      const shut = await until(async () => (((await C.diffTabs(call)) || []).length ? null : true), 15000, 200);
      check(!!shut, `${tag}: the change's diff tab closes with the answer`, await C.diffTabs(call));
      const esc = (await card()).seen.slice(seen);
      check(esc.length === 1 && esc[0].prevented === true, `${tag}: the page takes the Esc`, esc);
      check(v.rows.length === n && v.rows[n - 1].state === 'Declined', `${tag}: the Edit ends in Declined, not Interrupted`, v.rows);
      const want = words ? (draft ? `${draft}\n${words}` : words) : draft;
      /* The diff tab closing moves VS Code's focus, which the page then gives back to the message box (focusBack). */
      const box = (await until(() => f.evaluate((w) => { const i = document.getElementById('input'); return i.value === w && document.activeElement === i && document.hasFocus() ? true : null; }, want), 5000, 100))
        || await f.evaluate(() => { const a = document.activeElement; return { input: document.getElementById('input').value, active: a ? `${a.tagName}#${a.id}.${String(a.className).slice(0, 40)}` : null, hasFocus: document.hasFocus() }; });
      check(box === true, `${tag}: the message box holds ${JSON.stringify(want)}, the focus there`, box);
      if (words) check(!v.log.includes(words), `${tag}: the words are not in the call's result: the request was answered no without them`, v.log.slice(-400));
      check(v.ended === n, `${tag}: the turn ended, with its Interrupted row`, v.ended);
      return v;
    };

    // CE2. Esc on 1 Yes, the box empty, the message box holding a draft.
    if (await asks('Esc on 1 Yes', DRAFT, '')) await declines('Esc on 1 Yes', 'yes', 1, DRAFT, '', 'dark');
    // CE3. Esc on the second answer with words in the box.
    if (await asks('Esc on the second answer', DRAFT, WORDS.second)) await declines('Esc on the second answer', 'second', 2, DRAFT, WORDS.second, 'dark');
    // CE4. Esc on No with words in the box and the message box empty.
    if (await asks('Esc on No', '', WORDS.no)) await declines('Esc on No', 'no', 3, '', WORDS.no, 'dark');
    /* The rows' words and their pills' look, in a theme. */
    const judge = async (tag, kind, n, want) => {
      const v = await settled(n, kind);
      check(JSON.stringify(v.rows.map((r) => r.state)) === JSON.stringify(want), `${tag}: the Edit rows end in ${want.join(', ')}`, v.rows);
      check(v.rows.length === n && v.rows.every((r) => r.color === v.want.color && r.background === v.want.background),
        `${tag}: each end word is in the theme's ${kind === 'light' ? 'strong ink on 15%' : 'reading ink on 17%'} of it`, { rows: v.rows, want: v.want });
      return v;
    };
    await judge('dark', 'dark', 3, ['Declined', 'Declined', 'Declined']);
    await f.fill('#input', '');
    await pointerAway(page, f, until);
    await shot('claude-card-escape-01-dark', { features: ['claude-card-escape'], part: C.EDITOR,
      expect: 'Three turns, each the message "[turn:claude-stopped-request] Count each item in the total.", the line "I will count each item in the total." and a row "Edit total.js" with its lines, then a turn-end row "Interrupted". Each Edit row ends in a pill "Declined", the three pills drawn alike. The message box is empty. Not: a card still open, "Interrupted" at the end of an Edit row, or the words "use t2 instead" or "put it in notes/t3" anywhere in the log.' });

    // CE5. In a light theme: Esc on the fold button of a folded card, a held key's repeat on 1 Yes, then Esc on 1 Yes.
    await theme(LIGHT);
    if (await asks('folded', DRAFT, WORDS.held)) {
      await C.tap(f, `${CARD} button.perm-fold`);
      const folded = await until(async () => ((await card()).folded) || null, 5000, 100);
      check(!!folded && await focusOn('fold'), 'folded: the card is folded to its title, the focus on its fold button', await card());
      const seen = (await card()).seen.length;
      await page.keyboard.press('Escape');
      const after = await card();
      const esc = after.seen.slice(seen);
      check(esc.length === 1 && esc[0].prevented === true && after.open && after.folded && after.focus === 'fold' && after.status !== 'idle',
        'folded: Esc is taken and does nothing: the card still waits, folded, the focus on its fold button, the turn running', { after, esc });
      check((await f.evaluate(() => document.getElementById('input').value)) === DRAFT, 'folded: the message box keeps its draft alone', await f.evaluate(() => document.getElementById('input').value));
      await pointerAway(page, f, until);
      await shot('claude-card-escape-02-folded-light', { features: ['claude-card-escape'], part: C.EDITOR,
        expect: 'In the light theme: after the earlier turns, a fourth turn with the line "I will count each item in the total." and its "Edit total.js" row showing its change, and under it the card folded to its title "Make this edit to total.js?" with its fold button, the Stop button showing as the turn still runs; the message box holds "draft words"; beside the conversation the change\'s diff tab "total.js · Claude Code" may be open. Not: the card\'s answers, a pill "Declined" or "Interrupted" on the fourth Edit row, or the words "use t4 please" in the message box.' });
      await C.tap(f, `${CARD} button.perm-fold`);
      const unfolded = await until(async () => { const c = await card(); return c.open && !c.folded ? c : null; }, 5000, 100);
      check(!!unfolded && await focusOn('yes'), 'unfolded again, the focus on 1 Yes', await card());
      const n0 = (await card()).seen.length;
      const taken = await f.evaluate(() => { const ev = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', repeat: true, bubbles: true, cancelable: true });
        return !document.activeElement.dispatchEvent(ev); });
      const held = await card();
      check(taken && held.open && held.focus === 'allowOnce' && held.status !== 'idle' && held.seen.length === n0 + 1,
        'a held key\'s repeat on 1 Yes is taken and does nothing: the card still waits, the turn running', { taken, held });
      await declines('Esc on 1 Yes after those', 'yes', 4, DRAFT, WORDS.held, 'light');
    }
    await judge('light', 'light', 4, ['Declined', 'Declined', 'Declined', 'Declined']);
    check(C.fileText(folder, EDIT.file) === EDIT.before, 'total.js is as it was', C.fileText(folder, EDIT.file));
    const cards = await f.evaluate(C.readCards);
    check(!cards.broken.length && !C.BROKEN.test(cards.log) && !cards.errors.length && cards.log.includes(OPENING), 'the page draws the four turns and logs no error', { broken: cards.broken, errors: cards.errors });
    await f.fill('#input', '');
    await pointerAway(page, f, until);
    await shot('claude-card-escape-03-light', { features: ['claude-card-escape'], part: C.EDITOR,
      expect: 'The same conversation in the light theme, on white, four turns: each "Edit total.js" row ends in a pill "Declined" in a dark ink on a light grey fill, and each turn in a row "Interrupted". The message box is empty. Not: a card still open, "Interrupted" at the end of an Edit row, or the words "use t4 please" in the log.' });
    await theme(DARK);

    // CE6. The tab closed and the conversation opened again: the rows come from its transcript.
    const uri = ((await chatTabs()) || []).find((x) => x.id === id);
    await closeTab(id);
    const gone = await until(async () => (((await chatTabs()) || []).some((x) => x.id === id) ? null : true), 15000, 300);
    check(!!gone && !!uri, 'the tab closes', { uri });
    /* The conversation's group, emptied, stays locked, so it is closed and the conversation opened in the first group. */
    await call('await vscode.commands.executeCommand("workbench.action.closeAllGroups"); return true;').catch(() => {});
    if (uri) await call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse(arg), "agentTower.chat.chat", { preview: false, viewColumn: vscode.ViewColumn.One }); return true;', uri.uri);
    f = await frameWith(page, '#input', 30000, id);
    if (!check(!!f, 'the conversation opens again in a tab of its own', { id })) return;
    await judge('opened again, dark', 'dark', 4, ['Declined', 'Declined', 'Declined', 'Declined']);
    await pointerAway(page, f, until);
    await shot('claude-card-escape-04-reopened', { features: ['claude-card-escape'], part: C.EDITOR,
      expect: 'The conversation opened again from its transcript, in the dark theme: four turns, each "Edit total.js" row ending in a pill "Declined", each turn ending in a row "Interrupted". Not: "Interrupted" at the end of an Edit row, "Stopped", or a card.' });
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    if (id) await closeTab(id);
    await setting('agentTower.chat.claude.channels', channelsWas === undefined ? null : channelsWas).catch(() => {});
  }
}

module.exports = { run };
