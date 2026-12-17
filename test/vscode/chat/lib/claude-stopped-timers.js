// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The prompts a Claude Code conversation scheduled, once Stop Background Conversations has stopped the conversation
 * host, for test/vscode/chat/run.js on the stand-in claude program (helper/claude-stand-in.js). In the host, the
 * conversation's turn (helper/stand-in-turns/claude-stopped-timers.js) schedules a session-only prompt and a durable
 * one, and its Agent map has both, to be delivered. After Stop, with the host and its claude gone and no other session
 * of the project holding its scheduler lock, the open page's map drops the session-only prompt and has the durable one
 * as not to be delivered: a grey dot, and over it "Will not be delivered: no Claude Code runs in this project to
 * deliver it.", as when the conversation's claude ends on its own. The map, opened with /tasks before Stop, stays open
 * and is read in the page. The settings go back as they were and the window reloads with the host off.
 */
const path = require('path');
const { TIMERS } = require('../helper/stand-in-turns/claude-stopped-timers');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const EDITOR = '#workbench\\.parts\\.editor';
const NOT_DELIVERED = 'Will not be delivered: no Claude Code runs in this project to deliver it.';

/* In the page: the scheduled prompts' cards of the open Agent map, as [title, dot, hover]. */
function readCards() {
  return [...document.querySelectorAll('#background .map-dialog .map-card.bg-scheduled')].map((c) => {
    const dot = c.querySelector('.map-dot');
    const kind = dot ? ([...dot.classList].find((k) => k.startsWith('dot-')) || '').slice(4) : '';
    return [(c.querySelector('.map-name') || {}).textContent || '', kind, c.title || ''];
  });
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith, reload, home, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, reload, home, folder, root } = t;
  const { setting } = require('./window').helpers(call);
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const d = dirs(path.join(home, '.agent-tower'));
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const fresh = async (known) => until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
  /* The prompts the page's Agent map lists for `id` (the window's account of the conversation), as [id, armed]. */
  const scheduled = (id) => ext('const s = api.test.snapshot(arg); return s ? (s.scheduled || []).map((x) => [x.id, x.armed]) : null;', id).catch(() => null);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const standInLog = path.join(root, 'claude-stopped-timers-stand-in.jsonl');
  let id = '';
  try {
    // ST1. The stand-in's channel, the folder trusted for Claude Code, and the conversation host on.
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: standInLog, CLAUDE_STAND_IN_TRANSCRIPT: '1' } }]);
    await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, folder);
    await setting('agentTower.chat.runInBackground', true);
    await reloaded();
    if (!check(await ext('return api.test.usesHost();') === true, 'with agentTower.chat.runInBackground on, the chat pages use the conversation host')) return;

    // ST2. A turn schedules a session-only prompt and a durable one: the map has both, to be delivered.
    const known = ((await tabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
    id = await fresh(known);
    const f = id ? await frameWith(page, '#input', 30000, id) : null;
    if (!check(!!f, 'a Claude Code conversation opens in a tab', { id })) return;
    await f.fill('#input', '[turn:claude-stopped-timers] schedule two reminders');
    await f.press('#input', 'Enter');
    const both = [[TIMERS.session.id, true], [TIMERS.durable.id, true]];
    const armed = await until(async () => { const s = await scheduled(id); return s && same([...s].sort(), [...both].sort()) ? s : null; }, 30000, 250);
    if (!check(!!armed, 'the turn\'s two scheduled prompts are on the Agent map, both to be delivered', await scheduled(id))) return;
    const cards = () => f.evaluate(readCards).catch(() => null);
    await f.fill('#input', '/tasks');
    await f.press('#input', 'Enter');
    const shown = await until(async () => { const c = await cards(); return c && same(c.map((x) => x.slice(0, 2)).sort(), [[TIMERS.durable.prompt, 'timer'], [TIMERS.session.prompt, 'timer']].sort()) ? c : null; }, 15000, 250);
    check(!!shown, '/tasks opens the map with both prompts, each with the orange timer dot', await cards());

    // ST3. Stop Background Conversations stops the host; the open page's map then has only the durable prompt, not
    //      to be delivered.
    const dialog = () => page.evaluate(() => { const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); return b ? b.innerText : ''; });
    call('return vscode.commands.executeCommand("agentTower.chat.stopBackgroundConversations");', undefined, 60000).catch(() => {});
    const asked = await until(async () => { const x = await dialog(); return /background/.test(x) ? x : null; }, 15000);
    check(!!asked, 'Stop Background Conversations asks first', asked);
    await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button', { hasText: /^Stop$/ }).first().click().catch(() => {});
    const gone = await until(async () => ((await askHost('conversations', { d }).catch(() => null)) === null ? true : null), 20000, 250);
    check(!!gone, 'after Stop nothing answers on the host\'s entry');
    const left = [[TIMERS.durable.id, false]];
    const after = await until(async () => { const s = await scheduled(id); return same(s, left) ? s : null; }, 15000, 250);
    const trail = [];
    if (!after) for (let i = 0; i < 3; i++) { trail.push(await scheduled(id)); await sleep(1000); }
    check(!!after, 'once the host has stopped, the open page\'s Agent map drops the session-only prompt and has the durable one as not to be delivered', { want: left, trail });
    const drawn = await until(async () => { const c = await cards(); return c && c.length === 1 && c[0][0] === TIMERS.durable.prompt && c[0][1] === 'idle' && c[0][2].startsWith(NOT_DELIVERED) ? c : null; }, 15000, 250);
    check(!!drawn, 'and the open map draws it so: only the durable prompt, with the grey dot and the reason over it', await cards());
    await shot('cst1-stopped-timers', { features: ['claude-stopped-timers'], part: EDITOR,
      expect: `A Claude Code chat tab with the Agent map open near the top. Under the conversation's own row there is one scheduled prompt, "${TIMERS.durable.prompt}", with a small grey dot (not orange) before it; "${TIMERS.session.prompt}" is not listed.` });
    await f.click('#background .map-close').catch(() => {});
  } finally {
    if (id) await closeTab(id);
    await setting('agentTower.chat.claude.channels', was).catch(() => {});
    await setting('agentTower.chat.runInBackground', false).catch(() => {});
    await reloaded().catch(() => {});
  }
}

module.exports = { run };
