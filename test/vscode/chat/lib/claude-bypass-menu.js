// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Bypass permissions on a Claude Code page, picked in its mode menu (chat/src/ui/chat-panel.js confirmOption), for
 * test/vscode/chat/run.js on the stand-in claude program, which writes its transcripts so that a
 * conversation can be opened again, in Dark Modern:
 *   the row       listed in the menu with no setting to allow it, its name and its icon in the theme's error colour
 *                 (--vscode-errorForeground), no other row's name in that colour
 *   the warning   picking it in a conversation that has not been in it shows VS Code's warning "Enter Bypass
 *                 permissions?" with its detail and two buttons, Enter and Cancel; Cancel, and closing the warning with
 *                 Escape, leave the mode as it was; Enter switches
 *   agreed        in that conversation, once in it, the row and Shift+Tab take the mode again with no warning, and
 *                 presses of Shift+Tab go round every mode, Bypass permissions among them
 *   not agreed    in a conversation that has not been in it, presses of Shift+Tab go round the other modes and never
 *                 into it, with no warning: a new one with no mode used last, whose program answers initialize late,
 *                 the modes read once its mode button is no longer pending, which is once that answer's options came
 *   opened again  the conversation in Bypass permissions, its tab closed and opened again, is in it, with no warning
 *   new           a new conversation while agentTower.chat.claude.initialPermissionMode is bypassPermissions starts in
 *                 it, with no warning
 *   a supervisor  a conversation that leads another (the supervisors' table) has the row to pick like any other, and
 *                 Enter in the warning takes it
 * The program starts with --allow-dangerously-skip-permissions each time. The channel setting, the initial mode
 * setting, the mode used last (api.test.claudeLastMode), the theme, the supervisors' table and the tabs are put back as
 * they were.
 */
const fs = require('fs');
const path = require('path');
const { kit, startsIn, linesOf, STAND_IN } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const BW = require('./bypass-warning');

const EDITOR = '#workbench\\.parts\\.editor';
const FLAG = '--allow-dangerously-skip-permissions';
const INITIAL = 'agentTower.chat.claude.initialPermissionMode';
const SOURCE = 'claude-code';
const CORE = 'const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ap = (e.isActive ? e.exports : await e.activate()).agentTower;';
const CHANNELS = 'agentTower.chat.claude.channels';
/* How long the stand-in reads nothing after it starts in the conversation that has not been in Bypass permissions, so
   that its page draws the modes offered before the program's answer to initialize changes them. */
const LATE_MS = 3000;

/* In the page: the mode the select holds, the modes it offers, whether the mode button is pending (no mode named yet,
   media/claude-start-pills.js), the mode button's icon, and with the mode menu open its rows, each with its mode,
   whether it is off, and its name's and icon's colours, with the colour the theme's error foreground gives in the
   menu. */
function readMode() {
  const sel = document.getElementById('mode');
  const pick = document.querySelector('.send-group .mode-pick');
  const icon = pick && pick.firstElementChild && pick.firstElementChild !== sel ? pick.firstElementChild : null;
  const color = (n) => (n ? getComputedStyle(n).color : '');
  const menu = document.querySelector('.mode-menu:not([hidden])');
  let error = '';
  if (menu) { const p = document.createElement('span'); p.style.color = 'var(--vscode-errorForeground)'; menu.append(p); error = getComputedStyle(p).color; p.remove(); }
  const rows = menu ? [...menu.querySelectorAll('.mode-row')].map((r) => ({ mode: r.dataset.mode || '', off: r.classList.contains('off') || r.getAttribute('aria-disabled') === 'true',
    current: r.classList.contains('current'), name: color(r.querySelector('.menu-name')), icon: color(r.firstElementChild) })) : [];
  return { mode: sel ? sel.value : '', offered: sel ? [...sel.options].filter((o) => !o.disabled).map((o) => o.value) : [],
    pending: !!(pick && pick.hasAttribute('data-pending')), pill: icon ? icon.dataset.mode || '' : '', menu: !!menu, rows, error };
}

/* t: { page, call, ext, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const initialWas = await call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', INITIAL);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const shared = await call('const p = require("path"), os = require("os"); return process.env.AGENT_WORK_PLAN_HOME || p.join(os.homedir(), ".agent-work-plan");');
  const tableFile = path.join(shared, 'supervisors', 'stewards.json');
  let tableWas = null;
  try { tableWas = fs.readFileSync(tableFile, 'utf8'); } catch (_) { tableWas = null; }
  const writeTable = (text) => { fs.mkdirSync(path.dirname(tableFile), { recursive: true }); fs.writeFileSync(`${tableFile}.tmp`, text); fs.renameSync(`${tableFile}.tmp`, tableFile); };
  const log = path.join(root, 'claude-bypass-menu.jsonl');
  const ids = [];
  const openTab = (id) => call('await vscode.commands.executeCommand("agentTower.chat.openConversation", arg); return true;', id).catch(() => false);
  /* The mode menu of page `f` opened, read, and shut again. */
  const menuOf = async (f) => {
    await f.locator('.send-group .mode-pick').first().click({ timeout: 5000 });
    const x = await until(async () => { const y = await f.evaluate(readMode); return y.menu && y.rows.length ? y : null; }, 5000, 100) || await f.evaluate(readMode);
    await page.keyboard.press('Escape');
    await until(async () => (!(await f.evaluate(readMode)).menu ? true : null), 5000, 100);
    return x;
  };
  /* Mode `mode` picked in the mode menu of page `f`, no warning answered. */
  const pickRow = async (f, mode) => {
    await f.locator('.send-group .mode-pick').first().click({ timeout: 5000 });
    await f.locator(`.mode-menu .mode-row[data-mode="${mode}"]`).first().click({ timeout: 5000 });
    await until(async () => { const x = await f.evaluate(readMode); return x.mode === mode && !x.menu ? x : null; }, 5000, 100);
  };
  /* `presses` presses of Shift+Tab in page `f`'s message box: the modes each moved to, and whether the warning showed. */
  const shiftRound = async (f, presses) => {
    await f.locator('#input').focus();
    const seen = [];
    let warned = false;
    for (let i = 0; i < Math.max(6, presses); i++) {
      const at = (await f.evaluate(readMode)).mode;
      await page.keyboard.press('Shift+Tab');
      const x = await until(async () => { const y = await f.evaluate(readMode); return y.mode !== at ? y : null; }, 5000, 100) || await f.evaluate(readMode);
      seen.push(x.mode);
      if (await BW.read(page)) warned = true;
      await sleep(200);
    }
    return { seen, warned };
  };
  /* The stand-in's channel, with `env` added to its environment. */
  const channelOf = (env = {}) => ({ name: 'Stand-in bypass menu', program: process.execPath, args: [STAND_IN],
    env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: '', CLAUDE_STAND_IN_TRANSCRIPT: '1', ...env } });
  /* The mode used last, which a new conversation starts in, as the window tests' handle api.test.claudeLastMode gives
     it; null where the window has no such handle. */
  const lastWas = ext ? await ext('return typeof api.test.claudeLastMode === "function" ? api.test.claudeLastMode() : null;').catch(() => null) : null;
  /* A new Claude Code conversation's page once its mode list has Bypass permissions: { id, f } or null. */
  const fresh = async (what) => {
    const c = await k.open();
    if (c.id) ids.push(c.id);
    if (!check(!!c.f && (await c.f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', `New Claude Code Conversation opens a Claude Code chat page (${what})`, c.id)) return null;
    const listed = await until(async () => { const x = await c.f.evaluate(readMode); return x.offered.includes('bypassPermissions') && x.mode ? x : null; }, 30000, 200);
    return check(!!listed, `the mode list of the page has Bypass permissions (${what})`, await c.f.evaluate(readMode)) ? c : null;
  };
  try {
    await k.setting(CHANNELS, [channelOf()]);
    await k.setting(INITIAL, '');
    await theme('Default Dark Modern');
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await fresh('the first');
    if (!c) return;
    const f = c.f;
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    check(await k.send(f, log, '[turn:echo] Bypass permissions from the menu.'), 'the first message goes to the stand-in program', linesOf(log));
    await until(async () => (await f.evaluate(() => document.body.dataset.status === 'idle' && document.body.innerText.includes('Bypass permissions from the menu.'))) || null, 30000, 300);
    const started = startsIn(log);
    check(started.length >= 1 && started.every((s) => s.args.includes(FLAG)), `the program starts with ${FLAG}`, started.map((s) => s.args));
    const before = await f.evaluate(readMode);
    check(before.mode !== 'bypassPermissions', 'the conversation does not start in Bypass permissions', before);

    // The row in the menu, in red.
    const m = await menuOf(f);
    const row = m.rows.find((r) => r.mode === 'bypassPermissions');
    check(!!row && !row.off && !!m.error && row.name === m.error && row.icon === m.error,
      'the mode menu lists Bypass permissions, its name and its icon in the theme\'s error colour', { row, error: m.error });
    check(m.rows.filter((r) => r.mode !== 'bypassPermissions').every((r) => r.name !== m.error), 'no other row\'s name is in that colour', m.rows);

    // Cancel and Escape leave the mode as it was.
    await f.locator('.send-group .mode-pick').first().click({ timeout: 5000 });
    await f.locator('.mode-menu .mode-row[data-mode="bypassPermissions"]').first().click({ timeout: 5000 });
    const asked = await until(() => BW.read(page), 10000, 100);
    check(!!asked && asked.message === BW.ASK.title && asked.detail === BW.ASK.detail && asked.buttons.slice().sort().join() === 'Cancel,Enter',
      `picking it shows VS Code's warning "${BW.ASK.title}", its detail and the two buttons Enter and Cancel`, { asked, want: BW.ASK });
    await shot('claude-bypass-menu-01-warning', { features: ['claude-bypass-menu'],
      expect: `The whole VS Code window dimmed, with VS Code's modal dialog in its middle: a warning sign, the bold title "${BW.ASK.title}", under it the words "${BW.ASK.detail}", and two buttons, a blue "Enter" and "Cancel". Behind it a Claude Code chat tab with the message "[turn:echo] Bypass permissions from the menu." and its reply; the mode button under the box does not read Bypass permissions.` });
    check(await BW.answer(page, until, 'Cancel'), 'Cancel shuts the warning', await BW.read(page));
    const cancelled = await until(async () => { const x = await f.evaluate(readMode); return x.mode === before.mode && !x.menu ? x : null; }, 5000, 100) || await f.evaluate(readMode);
    check(cancelled.mode === before.mode && cancelled.pill === before.pill, `after Cancel the conversation is still in ${before.mode}, its button too`, { before, cancelled });
    await f.locator('.send-group .mode-pick').first().click({ timeout: 5000 });
    await f.locator('.mode-menu .mode-row[data-mode="bypassPermissions"]').first().click({ timeout: 5000 });
    if (check(!!await until(() => BW.read(page), 10000, 100), 'picking it again shows the warning again')) {
      await page.keyboard.press('Escape');
      await until(async () => (!(await BW.read(page)) ? true : null), 5000, 100);
    }
    const escaped = await until(async () => { const x = await f.evaluate(readMode); return x.mode === before.mode && !x.menu ? x : null; }, 5000, 100) || await f.evaluate(readMode);
    check(!(await BW.read(page)) && escaped.mode === before.mode, `the warning closed with Escape leaves it in ${before.mode} too`, escaped);

    // Enter switches.
    check(await BW.pick(page, f, until, 'Enter'), 'picked a third time, Enter in the warning takes it', await BW.read(page));
    const entered = await until(async () => { const x = await f.evaluate(readMode); return x.mode === 'bypassPermissions' && x.pill === 'bypassPermissions' ? x : null; }, 10000, 100) || await f.evaluate(readMode);
    check(entered.mode === 'bypassPermissions', 'after Enter the conversation is in Bypass permissions', entered);
    await pointerAway(page, f, until);
    await shot('claude-bypass-menu-02-entered', { features: ['claude-bypass-menu'], part: EDITOR,
      expect: 'A Claude Code chat tab in Dark Modern, the message box\'s edge red. At the right end of the row under it the mode button reads "Bypass permissions" after a shield struck through, both in a soft pink. No dialog.' });
    const inMenu = await f.locator('.send-group .mode-pick').first().click({ timeout: 5000 }).then(() => until(async () => { const y = await f.evaluate(readMode); return y.menu ? y : null; }, 5000, 100));
    if (inMenu) {
      await shot('claude-bypass-menu-03-menu', { features: ['claude-bypass-menu'], part: EDITOR,
        expect: 'The same tab with the mode menu open over the message box: "Mode" and "Shift Tab to switch" at its top, then the modes, Manual, Accept edits, Plan and the others in the menu\'s usual ink, and last "Bypass permissions" with its line "Runs even dangerous commands without asking": its name and its struck-through shield in red, its line in the quiet grey, the check at its right. No other row in red.' });
      await page.keyboard.press('Escape');
    }

    // Once in it: the row and Shift+Tab take it again with no warning.
    await pickRow(f, 'acceptEdits');
    await pickRow(f, 'bypassPermissions');
    const again = await until(async () => { const x = await f.evaluate(readMode); return x.mode === 'bypassPermissions' ? x : null; }, 10000, 100) || await f.evaluate(readMode);
    check(again.mode === 'bypassPermissions' && !(await BW.read(page)), 'once the conversation has been in it, its row takes it again with no warning', again);
    const round = await shiftRound(f, again.offered.length + 1);
    check(!round.warned && round.seen.includes('bypassPermissions') && new Set(round.seen).size === again.offered.length,
      'and presses of Shift+Tab go round every mode, Bypass permissions among them, with no warning', { ...round, offered: again.offered });

    // The tab closed and the conversation opened again, in Bypass permissions.
    await pickRow(f, 'bypassPermissions');
    const before2 = await until(async () => { const x = await f.evaluate(readMode); return x.mode === 'bypassPermissions' ? x : null; }, 10000, 100);
    if (check(!!before2, 'it is in Bypass permissions before its tab closes', await f.evaluate(readMode))) {
      await k.close(c.id);
      await sleep(1500);
      await openTab(c.id);
      const g = await until(() => k.pageOf(c.id), 30000, 300);
      const back = g ? await until(async () => { const x = await g.evaluate(readMode); return x.mode && x.offered.includes('bypassPermissions') ? x : null; }, 30000, 300) : null;
      check(!!back && back.mode === 'bypassPermissions' && !(await BW.read(page)), 'opened again, the conversation that was in Bypass permissions is in it, with no warning', back || (g && await g.evaluate(readMode)));
    }

    // A new conversation whose initial mode is Bypass permissions.
    await k.setting('agentTower.chat.claude.initialPermissionMode', 'bypassPermissions');
    const n = await fresh('initial mode bypassPermissions');
    if (n) {
      const x = await until(async () => { const y = await n.f.evaluate(readMode); return y.mode === 'bypassPermissions' ? y : null; }, 10000, 200) || await n.f.evaluate(readMode);
      check(x.mode === 'bypassPermissions' && !(await BW.read(page)), 'with agentTower.chat.claude.initialPermissionMode set to bypassPermissions a new conversation starts in it, with no warning', x);
    }
    await k.setting(INITIAL, '');

    // In a conversation that has not been in it, Shift+Tab passes over it.
    /* The modes it goes round are those of the options its program's answer to initialize brings: the list drawn before
       that answer still has Auto, which the answer takes out where no model of the program runs auto mode
       (src/engines/claude/conversation.js options(), program-dialogs.js autoModeOf()). With the initial mode setting
       on "last used" and no mode used last, nothing names the new conversation's mode before that answer, so its mode
       button stays pending until the options the answer brings (media/chat.js applyOptions(), paintModePill()): the
       list is read once the mark has gone and the select holds a mode. The program reads nothing for LATE_MS after it
       starts, so that its answer comes after the page has drawn the list it changes. */
    const cleared = lastWas !== null && await ext('return api.test.claudeLastMode(arg);', '').catch(() => false);
    await k.setting(CHANNELS, [channelOf({ CLAUDE_STAND_IN_START_MS: String(LATE_MS) })]);
    const lead = await fresh('the supervisor');
    if (lead) {
      const x = cleared ? await until(async () => { const y = await lead.f.evaluate(readMode); return y.mode && !y.pending ? y : null; }, 30000, 100) : null;
      if (check(!!x, 'with no mode used last, a new conversation\'s mode button is no longer pending once its program has answered, and holds a mode', { cleared, now: await lead.f.evaluate(readMode) })) {
        const round = await shiftRound(lead.f, x.offered.length + 1);
        const after = await lead.f.evaluate(readMode);
        const others = x.offered.filter((v) => v !== 'bypassPermissions');
        check(x.mode !== 'bypassPermissions' && !round.warned && round.seen.length > 0 && !round.seen.includes('bypassPermissions')
          && after.offered.join() === x.offered.join() && new Set(round.seen).size === others.length && round.seen.every((v) => others.includes(v)),
        'in a conversation that has not been in Bypass permissions presses of Shift+Tab go round the other modes and never into it, with no warning', { ...round, offered: x.offered, after: after.offered });
      }
    }

    // A supervisor picks it as any conversation does.
    const led = await fresh('the one it leads');
    if (lead && led) {
      const lKey = lead.id.toLowerCase(), cKey = led.id.toLowerCase();
      writeTable(JSON.stringify({ version: 5, stewards: { [lKey]: { manages: [cKey], at: Date.now(), title: 'Bypass lead', names: { [cKey]: 'Led' }, paths: {} } },
        leads: { [cKey]: { lead: lKey, term: 1, at: Date.now(), why: 'first' } }, tickets: {} }));
      const leads = await until(async () => {
        const x = await call(`${CORE} return ap.stewardsOf(${JSON.stringify(SOURCE)}, arg);`, led.id).catch(() => null);
        return Array.isArray(x) && x.some((y) => y.sessionId === lead.id && y.lead === true) ? x : null;
      }, 20000, 300);
      if (check(!!leads, 'the supervisors\' table makes the first of the two the lead of the other', leads)) {
        await openTab(lead.id);
        const lf = await until(() => k.pageOf(lead.id), 30000, 300);
        const marks = ext ? await until(async () => { const s = await ext('return api.test.supervisors();').catch(() => null); return Array.isArray(s) && s.includes(lead.id) ? s : null; }, 15000, 300) : null;
        const lm = lf ? await menuOf(lf) : null;
        const lrow = lm ? lm.rows.find((r) => r.mode === 'bypassPermissions') : null;
        check(!!lrow && !lrow.off, 'the supervisor\'s mode menu has Bypass permissions as a row to pick, not greyed', { marks, rows: lm && lm.rows });
        const took = lf && await BW.pick(page, lf, until, 'Enter');
        const lx = lf ? await until(async () => { const y = await lf.evaluate(readMode); return y.mode === 'bypassPermissions' ? y : null; }, 10000, 100) : null;
        check(!!took && !!lx, 'the supervisor goes into Bypass permissions with Enter in its warning', lf && await lf.evaluate(readMode));
      }
    }
  } finally {
    if (await BW.read(page)) await BW.answer(page, until, 'Cancel').catch(() => {});
    await page.mouse.move(2, 2).catch(() => {});
    if (tableWas !== null) writeTable(tableWas); else writeTable(JSON.stringify({ version: 5, stewards: {}, leads: {}, tickets: {} }));
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    for (const id of ids) await k.close(id);
    await k.setting(INITIAL, initialWas).catch(() => {});
    if (lastWas !== null) await ext('return api.test.claudeLastMode(arg);', lastWas).catch(() => {});
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readMode };
