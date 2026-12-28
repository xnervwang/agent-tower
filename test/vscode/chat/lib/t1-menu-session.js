// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code conversation's command menu does to the session, for test/vscode/chat/run.js, on the stand-in
 * claude program (helper/claude-stand-in.js) of a channel of agentTower.chat.claude.channels:
 *
 *   - /help in a conversation whose program has not started (the folder not trusted for Claude Code, its question
 *     answered with Cancel) opens the Slash commands dialog, its filter box and the commands, and starts no program;
 *   - with nothing running in the background, /workflows and /tasks open the Agent map with this conversation's card
 *     alone, and after it, while agentTower.chat.scheduledTasks is on, as by default, Agent Tower's Scheduled tasks
 *     section with only its entry, Schedule a task for this conversation (lib/map-schedule-entry.js), and leave no pill
 *     under the box, while it is open (the pill's element takes no room there) and once it closes;
 *   - Open Claude in Terminal, the Customize section's last row, opens a terminal named Claude Code in the
 *     conversation's folder that, as Claude Code's, runs the user's shell and in it the channel's program with the
 *     channel's arguments alone (no --resume), and closes once that ends with exit code 0;
 *   - Clear session, while a turn runs, first asks "Start a new session?", and Cancel leaves the tab and its turn as they
 *     were; with the conversation idle it opens a new, empty Claude Code conversation in the same tab group and closes
 *     the old one's tab.
 *
 * The turn that runs is the stand-in's t1-menu-hold (helper/stand-in-turns/t1-menu-hold.js), which goes on until the
 * file it names exists. The step starts with every editor closed, so that no file an earlier step left open goes with
 * its messages. The folder is trusted again, and the channel setting, the tabs and the terminals put back.
 */
const fs = require('fs');
const path = require('path');
const { shellKind, commandLine } = require('../../../../chat/src/host/claude-terminal');
const { kit, readMenu, rowOf, sectionOf, startsIn, sentIn, linesOf, STAND_IN, EDITOR } = require('./t1-menu');
const HOLD = require('../helper/stand-in-turns/t1-menu-hold');
const SE = require('./map-schedule-entry');

const TRUST = 'Trust this folder in Claude Code?';
const ASK = 'Start a new session?';
const READY = 'Ready.';

/* What the page shows of the Slash commands dialog: its title, filter box, rows and whether it still loads the skills. */
function readHelp() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const box = [...document.querySelectorAll('.cl-dialog-box')].find((b) => b.getClientRects().length > 0);
  if (!box) return { open: false };
  const filter = box.querySelector('.cl-search');
  return { open: true, title: text(box.querySelector('.cl-dialog-title')), filter: filter ? filter.placeholder : '',
    rows: [...box.querySelectorAll('.cl-skill-name')].map(text), loading: [...box.querySelectorAll('.cl-help')].some((p) => /Loading skills/.test(p.textContent)),
    message: text(box.querySelector('.cl-dialog-message')) };
}

/* What the page shows of its agent map: whether it is open, its title, its sections and cards, its pill, and the box the
   pill's element itself takes under the message box (its size, its colour and whether it is laid out there). */
function readMap() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const bg = document.getElementById('background');
  const dlg = bg ? bg.querySelector('.map-dialog') : null;
  const sum = bg ? bg.querySelector('summary') : null;
  const r = bg ? bg.getBoundingClientRect() : null;
  const cs = bg ? getComputedStyle(bg) : null;
  return { shown: !!bg && !bg.hidden, open: !!bg && !bg.hidden && bg.open && !!dlg && dlg.getClientRects().length > 0,
    box: r ? { width: r.width, height: r.height, background: cs.backgroundColor, position: cs.position, padding: cs.padding,
      edges: ['Top', 'Right', 'Bottom', 'Left'].map((k) => parseFloat(cs[`border${k}Width`]) || 0), shadow: cs.boxShadow, outline: cs.outlineStyle,
      summary: sum && sum.getClientRects().length ? (() => { const q = sum.getBoundingClientRect(); return { width: q.width, height: q.height }; })() : null } : null,
    title: text(dlg && dlg.querySelector('.map-title')),
    sections: dlg ? [...dlg.querySelectorAll('.map-section')].map((s) => ({ cls: [...s.classList].filter((c) => c !== 'map-section').join(' '), label: text(s.querySelector('.map-label')),
      cards: [...s.querySelectorAll('.map-card')].map((c) => text(c)),
      dots: [...s.querySelectorAll('.map-card .map-dot')].map((d) => [...d.classList].find((x) => x.startsWith('dot-')) || '') })) : [],
    pill: !!sum && sum.getClientRects().length > 0 && getComputedStyle(sum).display !== 'none' && sum.getBoundingClientRect().height > 0 };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  /* A file an earlier step left open would go with this step's messages (<ide_opened_file>), and the stand-in would
     then not play the turn a message names: the step starts with no editor open. */
  await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const was = await k.channels();
  const log = path.join(root, 't1-menu-session.jsonl');
  const ids = [];
  let listening = false;
  try {
    await k.standIn('Stand-in session', 't1-menu-picks', log);

    // TS1. /help in a conversation whose program has not started.
    const untrusted = await k.untrust(folder);
    check(!!untrusted && !untrusted.trusted, 'the workspace folder is no longer trusted for Claude Code, as Claude Code records it', untrusted);
    const a = await k.open();
    if (a.id) ids.push(a.id);
    if (check(!!a.f, 'New Claude Code Conversation opens a chat page in a tab of its own', a.id)) {
      const trustBox = page.locator('.monaco-dialog-box', { hasText: TRUST });
      if (await until(async () => ((await trustBox.count()) > 0) || null, 20000)) {
        await trustBox.locator('.monaco-button', { hasText: 'Cancel' }).first().click();
        check(!!await until(async () => ((await trustBox.count()) === 0) || null, 5000), "Cancel puts Claude Code's question about the folder away", await trustBox.count());
      } else {
        console.log('  note  Claude Code did not ask whether it trusts the folder here');
      }
      const before = startsIn(log).length;
      check(before === 0, 'with the folder not trusted and its question cancelled, the conversation\'s program has not started', linesOf(log));
      await a.f.fill('#input', '/help');
      await a.f.press('#input', 'Enter');
      const help = await until(async () => { const x = await a.f.evaluate(readHelp); return x.open && !x.loading ? x : null; }, 15000);
      const seen = help || await a.f.evaluate(readHelp);
      check(!!help && help.title === 'Slash commands' && help.filter === 'Filter commands…' && help.rows.length > 0 && !help.rows.includes('/help'),
        '/help opens the Slash commands dialog: its title, Filter commands… and the commands of the menu\'s Slash commands section, /help not among them', seen);
      check(startsIn(log).length === before, 'and starts no program for it, as Claude Code\'s panel opens it from /help', linesOf(log));
      if (help) {
        await shot('t1-menu-session-01-help', { features: ['claude-menu-session'], part: EDITOR,
          expect: 'A Claude Code chat tab with a dialog near its top titled "Slash commands", a close button at the right of the title; under it a box "Filter commands…" with a blue focus border, then a list of commands in order of name, each a name starting with a slash and a grey description at its right, "/init" and "/pr-comments" of the program among them; no "/help" row, no "Loading skills…" line and no error. Behind the dimmed dialog, at the top of the page, a yellow banner begins "This folder isn\'t trusted", and the model button under the empty message box names no model it cannot know yet: "Model" in grey, or "Default" once an earlier run of the stand-in listed its models, never "Default model", no program having started.' });
      }
      await a.f.press('.cl-search', 'Escape').catch(() => {});
      await until(async () => !(await a.f.evaluate(readHelp)).open || null, 5000);
      await k.close(a.id);
    }
    const trusted = await k.trust(folder);
    check(!!trusted && trusted.trusted, 'the workspace folder is trusted for Claude Code again', trusted);

    // TS2. With nothing in the background, /workflows and /tasks open the agent map with this conversation's card alone.
    const startsThen = startsIn(log).length;
    const b = await k.open();
    if (b.id) ids.push(b.id);
    if (!check(!!b.f, 'another New Claude Code Conversation opens a chat page', b.id)) return;
    const f = b.f;
    /* The message goes once its program has started, as a message typed while it starts may come back to the box. */
    check(!!await until(() => (startsIn(log).length > startsThen ? true : null), 30000), 'with the folder trusted, its stand-in program starts once the page is up', linesOf(log));
    check(await k.send(f, log, `[turn:echo] ${READY}`), 'the first message goes to the stand-in program', { sent: sentIn(log), box: (await f.evaluate(readMenu)).input });
    const sched = await SE.scheduledOn(call).catch(() => null);
    /* The message holds READY too: the reply is its second time in the log. */
    const replied = await until(async () => { const x = await f.evaluate(readMenu); return x.status === 'idle' && x.log.split(READY).length > 2 ? x : null; }, 30000, 500);
    check(!!replied, "a first message plays the stand-in's turn, which ends with its reply", (await f.evaluate(readMenu)).log.slice(0, 500));
    for (const name of ['workflows', 'tasks']) {
      await f.fill('#input', '');
      await f.fill('#input', `/${name}`);
      await f.press('#input', 'Enter');
      const map = await until(async () => { const x = await f.evaluate(readMap); return x.open ? x : null; }, 10000);
      const got = map || await f.evaluate(readMap);
      const mine = SE.others(got.sections, (s) => s.cls);
      check(!!map && map.title === 'Agent map' && mine.length === 1 && /\bmap-me\b/.test(mine[0].cls) && mine[0].cards.length === 1
        && /Main agent/.test(mine[0].cards[0]) && mine[0].dots[0] === 'dot-stopped' && !map.pill,
      `/${name} with nothing in the background opens the Agent map with this conversation's card alone, "Main agent" on it, its dot that of an idle conversation, and no pill`, got);
      const tail = await until(async () => { const x = await f.evaluate(SE.readSchedule); return SE.bare(x, sched) ? x : null; }, 5000);
      check(!!tail, sched ? `and after it, as ${SE.SETTING} is on, Agent Tower's Scheduled tasks section with no count and no card, only "${SE.ENTRY}"`
        : `and, as ${SE.SETTING} is off, no Scheduled tasks section`, tail || { on: sched, sections: await f.evaluate(SE.readSchedule) });
      /* The pill's element holds the dialog, so it stays shown; it takes no room in the row under the box and draws nothing. */
      /* Of no width or no height it paints none of its fill; it draws nothing if no edge, shadow, outline or summary of its own shows either. */
      const bare = (x) => !!x && x.position === 'absolute' && (x.width === 0 || x.height === 0) && x.edges.every((w) => w === 0)
        && x.shadow === 'none' && x.outline === 'none' && (!x.summary || x.summary.width === 0 || x.summary.height === 0);
      check(!!map && bare(map.box),
        `and while it is open the pill's element takes no room under the box and draws nothing there, no empty circle beside the context ring`, got.box);
      if (map && name === 'workflows') {
        await shot('t1-menu-session-02-map', { features: ['claude-menu-session'], part: EDITOR,
          expect: `A Claude Code chat tab, dimmed, with the message "[turn:echo] Ready." at its top (the reply under it may be covered by the dialog), and near the top of the page a dialog titled "Agent map" with a close button. Under its title the quiet line "Agents and tasks show here while they run.", then, with no section heading, one row: a grey dot, the conversation's title "[turn:echo] Ready." in bold and a chevron at the row's right, and under the title the grey line "Main agent · Default" with the tokens in context.${sched ? ` Under it a section headed "SCHEDULED TASKS" with no count, holding only a "${SE.ENTRY}" button.` : ''} No other row (no background tasks, no sessions), no "Nothing is running" text, and no pill under the message box: nothing between the context ring and the model's name.` });
      }
      await f.locator('#background .map-close').first().click({ timeout: 5000 }).catch(() => f.press('#input', 'Escape'));
      const shut = await until(async () => { const x = await f.evaluate(readMap); return !x.shown ? x : null; }, 5000);
      check(!!shut, `closed, the map of /${name} leaves nothing under the box: no pill`, shut || await f.evaluate(readMap));
    }

    // TS3. Open Claude in Terminal: a terminal named Claude Code running the user's shell, and in it the channel's
    // program without --resume, in the folder; closed once that ends with exit code 0.
    await call(`globalThis.__t1MenuTerminals = [];
      globalThis.__t1MenuTerminalObjects = [];
      const mine = (x) => globalThis.__t1MenuTerminals[globalThis.__t1MenuTerminalObjects.indexOf(x)];
      globalThis.__t1MenuTerminalsSub = vscode.Disposable.from(vscode.window.onDidOpenTerminal((x) => {
        const o = x.creationOptions || {};
        globalThis.__t1MenuTerminalObjects.push(x);
        globalThis.__t1MenuTerminals.push({ name: x.name, shellPath: o.shellPath || "", shellArgs: Array.isArray(o.shellArgs) ? o.shellArgs : o.shellArgs ? [String(o.shellArgs)] : [],
          cwd: o.cwd ? (typeof o.cwd === "string" ? o.cwd : o.cwd.fsPath) : "", ended: [], closed: false });
      }), vscode.window.onDidEndTerminalShellExecution((ev) => {
        const r = mine(ev.terminal);
        if (r) r.ended.push({ line: ev.execution && ev.execution.commandLine ? String(ev.execution.commandLine.value || "") : "", exitCode: ev.exitCode === undefined ? null : ev.exitCode });
      }), vscode.window.onDidCloseTerminal((x) => { const r = mine(x); if (r) r.closed = true; }));
      return true;`);
    listening = true;
    const customize = await k.menuFor(f, '/', (x) => x.open && !!rowOf(x, 'Customize', 'Open Claude in Terminal'), 10000);
    const custom = sectionOf(customize || await f.evaluate(readMenu), 'Customize');
    check(!!customize && custom.length > 0 && custom[custom.length - 1].name === 'Open Claude in Terminal',
      'Open Claude in Terminal is the last row of Customize', custom.map((r) => r.name));
    await k.scrollTo(f, 'Customize');
    await shot('t1-menu-session-03-customize', { features: ['claude-menu-session'], part: EDITOR,
      expect: 'A Claude Code chat tab with the command menu open over the message box ("/"), scrolled so that the grey heading "Customize" is at its top: "MCP servers" (grey "Connected tools" at its right), "Plugins", "Slash commands", "Hooks", "Instructions" ("CLAUDE.md files"), "Memory" ("What Claude remembers"), "Permissions", "Sandbox" ("Limits for commands"), and "Open Claude in Terminal" last, with nothing at its right; then the heading "Settings" over "Extension settings".' });
    const startsBefore = linesOf(log).length;
    await k.viaUi('agentTower.chat.openClaudeInTerminal', () => f.locator('#menu .menu-item', { hasText: 'Open Claude in Terminal' }).first().click({ timeout: 5000 }));
    const term = await until(async () => ((await call('return globalThis.__t1MenuTerminals;')) || []).find((x) => x.name === 'Claude Code') || null, 15000);
    /* Windows names a folder whatever the case of its letters, and VS Code gives the conversation's folder with the
       drive letter in lower case. */
    const key = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
    const real = (p) => { try { return key(fs.realpathSync(p)); } catch (_) { return key(path.resolve(p)); } };
    check(!!term && term.shellPath === '' && term.shellArgs.length === 0 && real(term.cwd) === real(folder),
      "it opens a terminal named Claude Code in the conversation's folder that runs the user's shell, as Claude Code's, not the channel's program as the terminal's own", { term, folder });
    const ran = await until(() => linesOf(log).slice(startsBefore).find((l) => Array.isArray(l.args) && !l.args.includes('--input-format')) || null, 15000);
    check(!!ran && !ran.args.includes('--resume') && real(ran.cwd) === real(folder), 'the program in the terminal starts a new session (no --resume) in the folder', ran || linesOf(log).slice(startsBefore));
    /* The stand-in run so prints its version and ends with exit code 0. */
    const shell = await call('return vscode.env.shell || "";').catch(() => '');
    const line = commandLine(shellKind(process.platform, shell), process.execPath, [STAND_IN]);
    const done = await until(async () => {
      const x = ((await call('return globalThis.__t1MenuTerminals;')) || []).find((t) => t.name === 'Claude Code');
      return x && x.closed ? x : null;
    }, 30000) || ((await call('return globalThis.__t1MenuTerminals;')) || []).find((t) => t.name === 'Claude Code');
    check(!!done && done.ended.some((e) => e.line.trim() === line && e.exitCode === 0) && done.closed,
      "the shell runs the channel's program with the channel's arguments alone, and once that ends with exit code 0 the terminal closes, as Claude Code's", { line, shell, done });

    // TS4. Clear session while a turn runs asks first; Cancel leaves everything as it was.
    const release = path.join(root, 't1-menu-release');
    const held = await k.send(f, log, `[turn:t1-menu-hold] ${release}`);
    const holding = await until(async () => { const x = await f.evaluate(readMenu); return x.log.includes(HOLD.HOLDING) && x.status !== 'idle' ? x : null; }, 30000, 300);
    if (check(held && !!holding, "a message plays the stand-in's turn that runs until the step lets it go", { sent: held, status: (await f.evaluate(readMenu)).status })) {
      await k.menuFor(f, '/', (x) => x.open && !!rowOf(x, 'Session', 'Clear session'), 10000);
      await f.locator('#menu .menu-item', { hasText: 'Clear session' }).first().click({ timeout: 5000 });
      const box = page.locator('.monaco-dialog-box', { hasText: ASK });
      const asked = await until(async () => ((await box.count()) > 0) || null, 10000);
      check(!!asked, `Clear session while the turn runs asks "${ASK}" first`, await page.evaluate(() => [...document.querySelectorAll('.monaco-dialog-box')].map((d) => d.innerText)));
      if (asked) {
        const buttons = (await box.locator('.monaco-button').allTextContents()).map((x) => x.trim());
        check(buttons.includes('Start new session') && buttons.includes('Cancel'), 'with Start new session and Cancel', buttons);
        await shot('t1-menu-session-04-ask', { features: ['claude-menu-session'],
          expect: `The whole VS Code window, dimmed, with VS Code's modal dialog in its middle: a warning sign, the bold title "${ASK}", under it a line beginning "Claude is still working in this session." that says what a new session does to it, and the buttons "Cancel" and a blue "Start new session". Behind it the Claude Code chat tab shows the message "[turn:t1-menu-hold] …" and the reply "${HOLD.HOLDING}", the turn still running (its working line under the reply, the stop button in the message box).` });
        await box.locator('.monaco-button', { hasText: 'Cancel' }).first().click();
        await until(async () => ((await box.count()) === 0) || null, 5000);
        const tabs = (await k.tabs()) || [];
        const still = await f.evaluate(readMenu).catch(() => null);
        check(tabs.some((x) => x.id === b.id && x.active) && !!still && still.status !== 'idle' && !still.log.includes(HOLD.RELEASED),
          'Cancel leaves the tab in front with its turn still running', { tabs, status: still && still.status });
      }
    }
    fs.writeFileSync(release, '');
    const released = await until(async () => { const x = await f.evaluate(readMenu); return x.status === 'idle' && x.log.includes(HOLD.RELEASED) ? x : null; }, 30000, 300);
    check(!!released, 'the turn ends once the step lets it go', (await f.evaluate(readMenu)).status);

    // TS5. Clear session with the conversation idle: a new, empty conversation in the same group; the old tab closes.
    const groupBefore = ((await k.tabs()) || []).find((x) => x.id === b.id);
    const known = ((await k.tabs()) || []).map((x) => x.id);
    await k.menuFor(f, '/', (x) => x.open && !!rowOf(x, 'Session', 'Clear session'), 10000);
    await f.locator('#menu .menu-item', { hasText: 'Clear session' }).first().click({ timeout: 5000 });
    const fresh = await until(async () => { const x = ((await k.tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x : null; }, 20000);
    if (fresh) ids.push(fresh.id);
    /* The old tab closes only after the new one is open (src/host/claude-clear.js), so the step waits for that. */
    const left = (fresh && await until(async () => { const x = (await k.tabs()) || []; return x.some((y) => y.id === b.id) ? null : x; }, 10000)) || (await k.tabs()) || [];
    check(!!fresh && !!groupBefore && fresh.column === groupBefore.column && !left.some((x) => x.id === b.id),
      'Clear session with the conversation idle opens a new conversation\'s tab in the same group and closes the old one\'s, asking nothing', { fresh, before: groupBefore, tabs: left });
    const fp = fresh ? await until(() => k.pageOf(fresh.id), 30000) : null;
    const newPage = fp ? await fp.evaluate(readMenu) : null;
    check(!!newPage && newPage.agent === 'Claude Code' && !newPage.log.includes(READY) && !newPage.log.includes(HOLD.RELEASED),
      'its page is a new, empty Claude Code conversation', newPage && { agent: newPage.agent, log: newPage.log.slice(0, 300) });
    if (newPage) {
      await shot('t1-menu-session-05-cleared', { features: ['claude-menu-session'], part: EDITOR,
        expect: `The editor area with a Claude Code chat tab titled "Claude Code" in front, a new conversation: an empty page with the Claude Code mark in its middle and under it the hint, on one line or on two of about the same length, or, when the folder has other conversations with a title, "Recent sessions" listing them (each with the OpenCode mark, a title and how long ago); no row reads "(untitled)" or "New conversation": the window's first conversation, an OpenCode one never sent a message, is not listed there; no messages (no "${READY}", no "${HOLD.RELEASED}"), the message box empty with its "Ask Claude" hint. The tab strip has no tab titled "[turn:echo] Ready." any more.` });
    }
  } finally {
    if (listening) {
      await call(`if (globalThis.__t1MenuTerminalsSub) globalThis.__t1MenuTerminalsSub.dispose();
        for (const x of vscode.window.terminals) if (x.name === "Claude Code") x.dispose();
        delete globalThis.__t1MenuTerminalsSub; delete globalThis.__t1MenuTerminals; delete globalThis.__t1MenuTerminalObjects; return true;`).catch(() => {});
    }
    for (const id of ids) await k.close(id);
    await k.trust(folder).catch(() => {});
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readHelp, readMap };
