// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The figures a Claude Code page's dialogs show as Claude Code's panel shows them, for test/vscode/chat/run.js on the
 * stand-in claude program (helper/claude-stand-in.js) with profile helper/stand-in-profiles/claude-usage-fresh.js, in
 * Default Dark Modern:
 *   - Account and usage (/usage) asks the program for its figures each time it opens, as the panel's dialog asks
 *     get_usage on opening: its Elapsed time is that of the answer the program gave as it opened, and opened again it
 *     is the next answer's, a minute later, not the one kept from the turn's end; the session list's View details,
 *     which draws the dialog in place from agentTower.chat.claudeAccountUsageView, asks again as well;
 *   - Context usage (a click on the ring) names the model of the program's account by its family and version, "Opus
 *     5.5" for claude-opus-5-5, with its id as the title, while the page is on the Default.
 * The channel setting and the theme are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const { kit, sentIn, STAND_IN } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = 'Reply with the single word ready.';
const PROFILE = 'claude-usage-fresh';

/* The time a session has run as the panel writes it. */
const { durationText } = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'media', 'claude-extras.js'));

/* In the page: the open Account and usage dialog's rows, or { open: false }. */
function readAccount() {
  const box = document.querySelector('.cl-cover > .cl-dialog-box.cl-usage-box');
  if (!box || !box.getClientRects().length) return { open: false };
  const rows = {};
  for (const dt of box.querySelectorAll('.cl-usage-session dt.cl-label')) rows[dt.textContent.trim()] = dt.nextElementSibling ? dt.nextElementSibling.textContent.trim() : '';
  return { open: true, drawn: !!box.querySelector('.cl-usage-session'), rows, text: box.innerText.slice(0, 400) };
}
/* In the page: the open Context usage dialog's model line, or { open: false }. */
function readContext() {
  const box = document.querySelector('.cl-cover > .cl-dialog-box.cu-box');
  if (!box || !box.getClientRects().length) return { open: false };
  const m = box.querySelector('.cu-model');
  return { open: true, drawn: !!m, model: m ? m.textContent.trim() : '', title: m ? m.title : '', text: box.innerText.slice(0, 300) };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const log = path.join(root, `${PROFILE}.jsonl`);
  const usageLog = path.join(root, `${PROFILE}-usage.jsonl`);
  /* The get_usage answers the stand-in gave so far, in order. */
  const answers = () => { try { return fs.readFileSync(usageLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
  let id = '';
  try {
    await call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', 'Default Dark Modern');
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in usage', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: PROFILE, CLAUDE_USAGE_FRESH_LOG: usageLog } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w === MESSAGE)), 'the message goes to the stand-in program', sentIn(log));
    const idle = await until(async () => (await f.evaluate(() => document.body.dataset.status === 'idle' && !!document.getElementById('ring') && document.getElementById('ring').getClientRects().length > 0)) || null, 30000, 300);
    if (!check(!!idle, 'the stand-in answers the message, the turn ends and the context ring is shown', await f.evaluate(() => document.body.innerText.slice(-300)))) return;
    /* The answers to get_usage asked once the program answered initialize and after the turn's end. */
    const settled = await until(() => (answers().length >= 2 ? answers().length : null), 15000, 200);
    check(!!settled, 'the program is asked for its figures once it has started and after the turn', answers());
    await pointerAway(page, f, until);

    /* Opens Account and usage with /usage, and resolves the dialog once its session's rows are drawn, or null. */
    const openAccount = async () => {
      await f.fill('#input', '/usage');
      await f.press('#input', 'Enter');
      return until(async () => {
        const a = await f.evaluate(readAccount);
        if (a.open && a.drawn) return a;
        if (!a.open && (await f.evaluate(() => document.getElementById('input').value)) === '/usage') await f.press('#input', 'Enter');
        return null;
      }, 20000, 200);
    };
    const closeDialog = async (read, what) => {
      await page.keyboard.press('Escape');
      check(!!await until(async () => !(await f.evaluate(read)).open || null, 5000, 100), `Esc closes ${what}`, null);
    };

    for (const [n, name] of [[1, 'first'], [2, 'again']]) {
      const before = answers().length;
      const a = await openAccount();
      if (!check(!!a, `/usage opens Account and usage with this session's figures (${name})`, await f.evaluate(readAccount))) break;
      const now = answers();
      const last = now[now.length - 1];
      check(now.length === before + 1, `opening Account and usage asks the program for its figures again (${name})`, { before, after: now });
      check(!!last && a.rows['Elapsed time'] === durationText(last.wallMs),
        `its Elapsed time, "${a.rows['Elapsed time']}", is that of the answer the program gave as it opened, "${last ? durationText(last.wallMs) : '?'}" (${name})`, { rows: a.rows, answers: now });
      if (n === 1) {
        await shot('claude-usage-fresh-01-account', { features: ['claude-usage-fresh'], part: EDITOR,
          expect: `A Claude Code chat tab in Dark Modern, the page dimmed under the dialog "Account and usage": "Sign-in" with "Amazon Bedrock", and under "Session" the rows "Estimated cost" with "$0.0123", "API time" with "2s", "Elapsed time" with "${a.rows['Elapsed time']}", and "Lines changed" with "0 added, 0 removed", then "Usage by model" with "Opus 5.5". Elapsed time is not "1m 7s", the time the program gave when it started.` });
      } else {
        await shot('claude-usage-fresh-02-account-again', { features: ['claude-usage-fresh'], part: EDITOR,
          expect: `The same dialog "Account and usage" opened a second time: its "Elapsed time" now reads "${a.rows['Elapsed time']}", a minute more than the first time, the other rows as before.` });
      }
      await closeDialog(readAccount, `Account and usage (${name})`);
    }

    /* The session list's View details draws the same dialog in place from the command it runs for it. */
    {
      const before = answers().length;
      const conv = await f.evaluate(() => document.body.dataset.conversation);
      const r = await call('return await vscode.commands.executeCommand("agentTower.chat.claudeAccountUsageView", arg);', { sessionId: conv });
      const now = answers();
      const last = now[now.length - 1];
      const row = r && r.view && r.view.usage && Array.isArray(r.view.usage.rows) ? r.view.usage.rows.find((x) => x[0] === 'Elapsed time') : null;
      check(now.length === before + 1 && !!last && !!row && row[1] === durationText(last.wallMs),
        `the session list's Account and usage asks the program again too, its Elapsed time "${row ? row[1] : '?'}" that answer's "${last ? durationText(last.wallMs) : '?'}"`, { r, answers: now });
    }

    await f.click('#ring');
    const u = await until(async () => { const y = await f.evaluate(readContext); return y.open && y.drawn && y.model ? y : null; }, 15000, 200);
    if (check(!!u, 'a click on the ring opens Context usage with the model over its count', await f.evaluate(readContext))) {
      check(u.model === 'Opus 5.5' && u.title === 'claude-opus-5-5', `the dialog names the model of the program's account "Opus 5.5", its id as the title, while the page is on the Default (named "${u.model}", title "${u.title}")`, u);
      await shot('claude-usage-fresh-03-context-model', { features: ['claude-usage-fresh'], part: EDITOR,
        expect: 'A Claude Code chat tab in Dark Modern, the page dimmed under the dialog "Context usage": over the bar the model\'s name "Opus 5.5" at the left and "21k / 200k tokens (11%)" at the right, then a grey bar with short coloured parts at its left, and the table of categories under it. The model is not written as "claude-opus-5-5" nor as "Default (recommended)".' });
      await closeDialog(readContext, 'Context usage');
    }
  } finally {
    await page.mouse.move(2, 2).catch(() => {});
    await call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readAccount, readContext };
