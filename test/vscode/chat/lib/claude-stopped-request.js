// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code call whose request card was still waiting when the user pressed Stop, for test/vscode/chat/run.js on
 * the stand-in claude program (helper/stand-in-turns/claude-stopped-request.js, with its profile and its transcript):
 * its row ends in Interrupted and its change is named "Stopped: Diff of total.js: …" for a screen reader, as Claude
 * Code's panel ends and names such a row, where an Edit declined with No ends in Declined and is named "Not applied: …".
 * Both end words look the same. Read in a dark and a light theme, and again once the tab is closed and the
 * conversation opened from its transcript, where both end in Declined and are named "Not applied: …", as the panel ends
 * them there: the transcript says neither call ran. The theme, the channels and the tabs are put back.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const { helpers } = require('./window');
const { pointerAway } = require('./pointer-away');
const palette = require('../../../../chat/test/ui/palette');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const MESSAGE = '[turn:claude-stopped-request] Count each item in the total.';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const DIFF = 'Diff of total.js: 1 line added, 1 removed';
const WANT = [
  { tool: 'Edit', state: 'Declined', label: `Not applied: ${DIFF}` },
  { tool: 'Edit', state: 'Interrupted', label: `Stopped: ${DIFF}` },
];
/* Opened again from the transcript. */
const AGAIN = [
  { tool: 'Edit', state: 'Declined', label: `Not applied: ${DIFF}` },
  { tool: 'Edit', state: 'Declined', label: `Not applied: ${DIFF}` },
];

/* The call rows with a change, in order: the tool's name, the word at the row's end and how it is drawn, the change's
   group; whether a card is open, whether the theme is light, the page's status and how many turn-end Interrupted rows
   it draws. */
function readRows() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const look = (n) => { if (!n) return null; const s = getComputedStyle(n); return { color: s.color, background: s.backgroundColor, weight: s.fontWeight, size: s.fontSize, outline: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`, radius: s.borderTopLeftRadius }; };
  const rows = [...document.querySelectorAll('#log .tool:not(.other)')].map((r) => {
    const d = r.querySelector('.tool-diff');
    const st = r.querySelector('.tool-head > .tool-state');
    return { tool: text(r.querySelector('.tool-name')), state: text(st), look: look(st), role: d && !d.hidden ? d.getAttribute('role') : null, label: d && !d.hidden ? d.getAttribute('aria-label') : null };
  });
  return { rows, cards: document.querySelectorAll('#log .permission:not(.settled)').length, light: document.body.classList.contains('vscode-light'),
    status: document.body.dataset.status || '', ended: document.querySelectorAll('#log .interrupted-row').length };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root, home } */
async function run(t) {
  const { page, call, check, shot, until, frameWith, folder, root, home } = t;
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
    // SR1. The stand-in with its profile and its transcript, the folder trusted, and a new Claude Code conversation.
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in stopped request', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: path.join(root, 'claude-stopped-request.jsonl'), CLAUDE_STAND_IN_PROFILE: 'claude-stopped-request', CLAUDE_STAND_IN_TRANSCRIPT: '1' } }]);
    const trusted = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, folder);
    check(trusted === true, 'the workspace folder is trusted for Claude Code before the conversation', trusted);
    const known = ((await chatTabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
    id = await until(async () => { const x = ((await chatTabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
    let f = id ? await frameWith(page, '#input', 30000, id) : null;
    if (!check(!!f && await f.evaluate(() => document.body.dataset.agent || '') === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat tab on the stand-in channel', { id })) return;
    const read = () => f.evaluate(readRows);
    const cardWith = () => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((c) => c.label === 'Make this edit to' && c.tool === `${path.basename(EDIT.file)}?`) || null; }, 30000, 300);
    /* Reads the rows until `n` calls have ended and the turn is over, in theme `kind`. */
    const settled = async (n, kind) => (await until(async () => {
      const v = await read();
      const done = v.rows.filter((r) => r.state && r.state !== 'Running…');
      return v.status === 'idle' && v.cards === 0 && done.length >= n && v.light === (kind === 'light') ? v : null;
    }, 30000, 300)) || read();

    // SR2. The first Edit's card answered No.
    await C.send(f, MESSAGE);
    const first = await cardWith();
    if (!check(!!first, 'the Edit of total.js asks with its card', await f.evaluate(C.readCards))) return;
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="deny"][data-request="${first.request}"]`);
    const one = await settled(1, 'dark');
    check(one.rows.length === 1 && one.rows[0].state === 'Declined', 'the Edit answered No ends in Declined', one.rows);

    // SR3. The second Edit's card left waiting, and Stop pressed.
    await C.send(f, MESSAGE);
    const second = await cardWith();
    if (!check(!!second, 'the second Edit of total.js asks with its card', await f.evaluate(C.readCards))) return;
    const stopShown = await f.evaluate(() => { const b = document.getElementById('stop'); return !!b && !b.hidden && b.getClientRects().length > 0; });
    check(stopShown, 'the Stop button shows while the card waits');
    /* In either high contrast theme the Stop button stays in Claude's clay with an ivory mark and a clay edge, as the
       Claude Code panel's new look draws it there. */
    const stopLook = () => f.evaluate(() => {
      const b = document.getElementById('stop');
      const s = getComputedStyle(b);
      return { hc: document.body.classList.contains('vscode-high-contrast'), light: document.body.classList.contains('vscode-high-contrast-light'),
        background: s.backgroundColor, edge: s.borderTopColor, mark: getComputedStyle(b.querySelector('.stop-mark')).backgroundColor };
    });
    for (const [name, light, tag] of [['Default High Contrast', false, 'hc'], ['Default High Contrast Light', true, 'hcl']]) {
      await theme(name);
      const v = await until(async () => { const x = await stopLook(); return x.hc && x.light === light ? x : null; }, 15000, 200) || await stopLook();
      const deep = palette.rgbText(palette.colour('claude-code', 'deep'));
      check(v.background === deep && v.edge === deep && v.mark === 'rgb(250, 249, 245)',
        `${name}: the Stop button is the page's deeper orange, ${deep}, edge included, with an ivory mark, rgb(250, 249, 245)`, v);
      await pointerAway(page, f, until);
      const expect = `${name}: the Edit of total.js asks with its card, and the square Stop button at the message box's lower right is filled in an orange clay with a pale square mark and no white or blue edge. Not: a black or dark blue Stop button, or a white edge round it.`;
      if (tag === 'hc') await shot('stopped-request-00-stop-hc', { features: ['claude-stop-high-contrast'], part: C.EDITOR, expect });
      else await shot('stopped-request-00-stop-hcl', { features: ['claude-stop-high-contrast'], part: C.EDITOR, expect });
    }
    await theme(DARK);
    await until(async () => { const x = await stopLook(); return x.hc ? null : x; }, 15000, 200);
    await C.tap(f, '#stop');

    /* The two rows' words, names and end words' look, in a theme. */
    const judge = async (tag, kind, want = WANT) => {
      const v = await settled(2, kind);
      check(v.rows.length === want.length && v.rows.every((r, i) => r.tool === want[i].tool && r.state === want[i].state && r.role === 'group' && r.label === want[i].label),
        `${tag}: the Edit answered No ends in ${want[0].state} and is named "${want[0].label}"; the Edit stopped while its card waited ends in ${want[1].state} and is named "${want[1].label}"`, v.rows);
      const [a, b] = v.rows;
      check(!!a && !!b && JSON.stringify(a.look) === JSON.stringify(b.look), `${tag}: the second end word is drawn as the first is`, v.rows.map((r) => r.look));
      check(v.cards === 0, `${tag}: no card is left open`, v.cards);
      return v;
    };
    const live = await judge('dark', 'dark');
    check(live.ended === 1, 'the turn whose Edit was declined ends with an Interrupted row; the one whose Edit was stopped, its row ending in Interrupted, has none, as on the panel', live.ended);
    check(C.fileText(folder, EDIT.file) === EDIT.before, 'total.js is as it was', C.fileText(folder, EDIT.file));
    const cards = await f.evaluate(C.readCards);
    check(!cards.broken.length && !C.BROKEN.test(cards.log) && !cards.errors.length && cards.log.includes(OPENING), 'the page draws both turns and logs no error', { broken: cards.broken, errors: cards.errors });
    await pointerAway(page, f, until);
    await shot('stopped-request-01-dark', { features: ['claude-stopped-request'], part: C.EDITOR,
      expect: 'Two turns, each the message "[turn:claude-stopped-request] Count each item in the total.", the line "I will count each item in the total." and a row "Edit total.js" with its two lines (one removed, one added) drawn without colour. The first Edit row ends in the word "Declined" and is followed by a turn-end row "Interrupted"; the second ends in "Interrupted" with no row under it, both words drawn alike. The names a screen reader reads are not drawn. Not: a card still open, "Declined" on the second row, "Stopped" at a row\'s end, a turn-end row "Interrupted" under the second Edit row, or a row without its lines.' });
    await theme(LIGHT);
    await judge('light', 'light');
    await pointerAway(page, f, until);
    await shot('stopped-request-02-light', { features: ['claude-stopped-request'], part: C.EDITOR,
      expect: 'The same two turns in the light theme, on white: the first "Edit total.js" ends in "Declined", the second in "Interrupted", both words drawn alike, their lines without colour. Not: a card still open, "Declined" on the second row, or "Stopped" at a row\'s end.' });
    await theme(DARK);

    // SR4. The tab closed and the conversation opened again: the rows come from its transcript.
    const files = [];
    const projects = path.join(home, '.claude', 'projects');
    try { for (const d of fs.readdirSync(projects)) if (fs.existsSync(path.join(projects, d, `${id}.jsonl`))) files.push(path.join(projects, d, `${id}.jsonl`)); } catch (_) { /* none */ }
    const records = files.length ? fs.readFileSync(files[0], 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return {}; } }) : [];
    const denied = records.filter((r) => r.toolDenialKind === 'user-rejected').map((r) => r.toolCallEnded || '');
    check(files.length === 1 && JSON.stringify(denied) === JSON.stringify(['refused', 'stopped_before_run']), 'the transcript keeps the refusal as refused, and the stop as stopped_before_run', { files, denied });
    const uri = ((await chatTabs()) || []).find((x) => x.id === id);
    await closeTab(id);
    const gone = await until(async () => (((await chatTabs()) || []).some((x) => x.id === id) ? null : true), 15000, 300);
    check(!!gone && !!uri, 'the tab closes', { uri });
    if (uri) await call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse(arg), "agentTower.chat.chat", { preview: false }); return true;', uri.uri);
    f = await frameWith(page, '#input', 30000, id);
    if (!check(!!f, 'the conversation opens again in a tab of its own', { id })) return;
    const again = await judge('opened again, dark', 'dark', AGAIN);
    check(again.ended === 2, 'opened again, each turn ends with its Interrupted row', again.ended);
    await pointerAway(page, f, until);
    await shot('stopped-request-03-reopened', { features: ['claude-stopped-request'], part: C.EDITOR,
      expect: 'The conversation opened again from its transcript, in the dark theme: the same two turns, both "Edit total.js" rows ending in "Declined", both with their lines without colour, each turn ending in a row "Interrupted". Not: "Interrupted" at the end of an Edit row, "Stopped" at a row\'s end, or a card.' });
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    if (id) await closeTab(id);
    await setting('agentTower.chat.claude.channels', channelsWas === undefined ? null : channelsWas).catch(() => {});
  }
}

module.exports = { run, readRows };
