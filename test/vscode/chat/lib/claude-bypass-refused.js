// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Bypass permissions chosen on a Claude Code page whose program started before the window's settings allowed it, as
 * Claude Code's panel takes it, for test/vscode/chat/run.js on the stand-in claude program, which refuses the switch
 * without --allow-dangerously-skip-permissions as the program does (helper/claude-stand-in.js). The setting that allows
 * Bypass permissions is off as the conversation starts, then turned on, and Bypass permissions picked in the mode menu:
 *   the line    the conversation gets Claude Code's line, "Couldn’t switch to bypass permissions · if you just allowed
 *               it, start a new session", once
 *   the mode    the mode menu's pill shows the mode the conversation was in, its icon and the page's mode too
 *   the program the stand-in started once, without the flag, and still runs with the same pid; the next message goes
 *               to it
 *   Shift+Tab   from the mode before Bypass permissions in the menu's order Shift+Tab goes on to Manual, passing over
 *               the Bypass permissions this program refused, and no other line comes
 * In Dark Modern and Light Modern. The channel setting, the setting that allows Bypass permissions, the theme and the
 * tab are put back as they were.
 */
const path = require('path');
const { kit, startsIn, linesOf } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const BYPASS = 'agentTower.chat.claude.allowDangerouslySkipPermissions';
const LINE = 'Couldn’t switch to bypass permissions · if you just allowed it, start a new session';
const FLAG = '--allow-dangerously-skip-permissions';

/* In the page: the mode the select holds and the pill shows, the modes offered in the menu's order, whether the mode
   menu is open, and the lines of the log that read `line`. */
function readMode(line) {
  const sel = document.getElementById('mode');
  const pick = document.querySelector('.send-group .mode-pick');
  const icon = pick && pick.firstElementChild && pick.firstElementChild !== sel ? pick.firstElementChild : null;
  const log = document.getElementById('log');
  const own = log ? [...log.querySelectorAll('*')].filter((e) => (e.textContent || '').trim() === line && ![...e.children].some((k) => (k.textContent || '').trim() === line)) : [];
  return { mode: sel ? sel.value : '', offered: sel ? [...sel.options].filter((o) => !o.disabled).map((o) => o.value) : [], pill: icon ? icon.dataset.mode || '' : '',
    page: document.body.dataset.clMode || '', menu: !!document.querySelector('.mode-menu:not([hidden])'), lines: own.filter((e) => e.getClientRects().length > 0).length,
    status: document.body.dataset.status || '' };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const bypassWas = await call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', BYPASS);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-bypass-refused.jsonl');
  let id = '';
  try {
    await k.setting('agentTower.chat.claude.allowDangerouslySkipPermissions', false);
    await k.standIn('Stand-in bypass refused', '', log);
    await theme('Default Dark Modern');
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    const read = () => f.evaluate(readMode, LINE);
    check(await k.send(f, log, '[turn:echo] Started before Bypass permissions was allowed.'), 'the first message goes to the stand-in program', linesOf(log));
    const idle = await until(async () => (await f.evaluate(() => document.body.dataset.status === 'idle' && document.body.innerText.includes('Started before Bypass permissions was allowed.'))) || null, 30000, 300);
    if (!check(!!idle, 'the stand-in answers it and the turn ends', await f.evaluate(() => document.body.innerText.slice(-300)))) return;
    const started = startsIn(log);
    if (!check(started.length === 1 && !started[0].args.includes(FLAG), `the program started once, without ${FLAG}`, started.map((s) => ({ pid: s.pid, args: s.args })))) return;
    const pid = started[0].pid;
    const before = await read();
    check(!before.offered.includes('bypassPermissions') && before.lines === 0, 'while the setting is off the mode menu does not offer Bypass permissions', before);

    await k.setting('agentTower.chat.claude.allowDangerouslySkipPermissions', true);
    const offered = await until(async () => { const x = await read(); return x.offered.includes('bypassPermissions') ? x : null; }, 10000, 200);
    if (!check(!!offered, 'once the setting allows it the mode menu offers Bypass permissions', await read())) return;
    await f.locator('.send-group .mode-pick').first().click({ timeout: 5000 });
    const row = f.locator('.mode-menu .mode-row[data-mode="bypassPermissions"]');
    if (!check(!!await until(async () => (await row.count()) > 0 || null, 5000, 100), 'the open mode menu lists Bypass permissions', await read())) return;
    await row.first().click({ timeout: 5000 });
    const refused = await until(async () => { const x = await read(); return x.lines >= 1 && x.mode === before.mode && !x.menu ? x : null; }, 10000, 100);
    const after = refused || await read();
    check(after.lines === 1, `the conversation gets the line "${LINE}" once`, after);
    check(after.mode === before.mode && after.pill === before.pill && after.page === before.mode,
      `the pill still shows the mode the conversation was in, ${before.mode}, with its icon, and so does the page`, { before, after });
    const now = startsIn(log);
    let alive = false;
    try { process.kill(pid, 0); alive = true; } catch (_) { alive = false; }
    check(now.length === 1 && alive, `the program is not started again: one start, and pid ${pid} still runs`, { starts: now.map((s) => s.pid), alive });
    await pointerAway(page, f, until);
    await shot('claude-bypass-refused-01-dark', { features: ['claude-bypass-refused'], part: EDITOR,
      expect: `A Claude Code chat tab in Dark Modern: the message "[turn:echo] Started before Bypass permissions was allowed." and its reply, and under them a line of the conversation reading "${LINE}". The mode pill at the message box's bottom right still shows the mode the conversation was in (Manual, a raised hand, or the one it showed before), not Bypass permissions and not its warning sign; the box's edge is not red. There is no error notice and no second such line.` });

    /* Shift+Tab from the mode before Bypass permissions goes on to Manual. */
    const order = after.offered;
    const prior = order[order.indexOf('bypassPermissions') - 1];
    if (check(!!prior && prior !== 'default', `the mode menu lists a mode before Bypass permissions (${order.join(', ')})`, order)) {
      await f.locator('.send-group .mode-pick').first().click({ timeout: 5000 });
      await f.locator(`.mode-menu .mode-row[data-mode="${prior}"]`).first().click({ timeout: 5000 });
      const atPrior = await until(async () => { const x = await read(); return x.mode === prior && !x.menu ? x : null; }, 5000, 100);
      if (check(!!atPrior, `${prior} is picked in the mode menu`, await read())) {
        await f.locator('#input').focus();
        await page.keyboard.press('Shift+Tab');
        const stepped = await until(async () => { const x = await read(); return x.mode !== prior ? x : null; }, 5000, 100) || await read();
        check(stepped.mode === 'default' && stepped.lines === 1, `Shift+Tab from ${prior} goes on to Manual, passing over the Bypass permissions this program refused, with no other line`, stepped);
      }
    }

    /* The next message goes to the same program. */
    check(await k.send(f, log, '[turn:echo] Still the same program.'), 'the next message goes to the stand-in program', linesOf(log).slice(-3));
    const took = await until(() => linesOf(log).find((l) => typeof l.received === 'string' && l.received.includes('Still the same program.')) || null, 15000, 100);
    check(!!took && took.pid === pid && startsIn(log).length === 1, `the program that refused takes it, pid ${pid}, not one started again`, { took, starts: startsIn(log).map((s) => s.pid) });
    await until(async () => (await f.evaluate(() => document.body.dataset.status === 'idle' && document.body.innerText.includes('Still the same program.'))) || null, 30000, 300);

    await theme('Default Light Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-light'))) || null, 15000, 200);
    const light = await read();
    check(light.lines === 1 && light.mode === 'default', 'in Light Modern the line is still there once, the mode Manual', light);
    await pointerAway(page, f, until);
    await shot('claude-bypass-refused-02-light', { features: ['claude-bypass-refused'], part: EDITOR,
      expect: `A Claude Code chat tab in Light Modern: the first message and its reply, the line "${LINE}", then the message "[turn:echo] Still the same program." and its reply. The mode pill shows Manual with its raised hand, not Bypass permissions. There is one such line, no error notice.` });
  } finally {
    await page.mouse.move(2, 2).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await k.setting(BYPASS, bypassWas).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readMode };
