// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An Antigravity conversation's command menu, which the page draws as the Claude Code panel's (composer.js, the page's
 * acpCommands ability), for test/vscode/chat/run.js on the stand-in agy (lib/agy.js):
 *
 *   none     a conversation of an agy that lists no commands has no / button under its box and its box's hover text
 *            says nothing of "/ for commands"; a typed / still opens the menu, with the page's own commands
 *   listed   one whose agy lists /review has the / button and "/ for commands" once it has; the menu a typed / opens
 *            has the panel's sections in their order (Context, Session, Model, Customize, Settings, Slash commands,
 *            Support), Export session beside "Save as Markdown", Instructions beside "GEMINI.md files", the page's
 *            own Bookmarks under Session, as on an OpenCode page, MCP servers beside "Configured servers" under
 *            Customize, and agy's /review under Slash commands (the page's /help shows only once words follow the slash,
 *            composer.js filterOnly)
 *   /help    typed in full and sent with Enter, opens the Slash commands dialog, which lists /review; nothing reaches agy
 *   /review  lit by "/rev" and taken with Enter, is put in the box with a space after it, for words to follow, and is
 *            not sent
 *   MCP      Show MCP Servers with that page in front writes what the channel's `agy mcp list` printed (the stand-in's
 *            made-up servers) under the command that ran, then the servers of the plugins the stand-in's
 *            `agy plugin list --json` gives as enabled and a line for the folder's workspace configuration, and the way
 *            to add one with `agy mcp add`, and nothing of
 *            OpenCode's
 *   /mcp     typed on the page and sent with Enter, runs the same Show MCP Servers, whose output shows agy's servers;
 *            nothing reaches agy
 * The channel and the tabs are put back.
 */
const path = require('path');
const agy = require('./agy');

const EDITOR = '#workbench\\.parts\\.editor';
const SECTIONS = ['Context', 'Session', 'Model', 'Customize', 'Settings', 'Slash commands', 'Support'];
const REVIEW = [{ name: 'review', description: 'Review the changes in this folder' }];

/* In the page: the / button, the box's hover text and what it holds, the command menu's rows by section, and the Slash
   commands dialog's commands (null while it is closed). */
function readCommands() {
  const t = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const menu = document.getElementById('menu');
  const sections = [];
  for (const n of menu && !menu.hidden ? [...menu.querySelectorAll('.panel-section, .menu-item')] : []) {
    if (n.classList.contains('panel-section')) sections.push({ title: t(n), rows: [] });
    else if (sections.length) sections[sections.length - 1].rows.push({ name: t(n.querySelector('.menu-name')), desc: t(n.querySelector('.menu-desc')), lit: n.classList.contains('active') || n.getAttribute('aria-selected') === 'true' });
  }
  const slash = document.getElementById('slashBtn');
  const input = document.getElementById('input');
  const box = document.querySelector('.cl-slash-box');
  return { slash: !!slash && !slash.hidden && slash.getClientRects().length > 0, hover: input.title, input: input.value, open: !!menu && !menu.hidden, sections,
    dialog: box ? { names: [...box.querySelectorAll('.cl-skill-name')].map(t) } : null, caps: document.body.dataset.caps || '' };
}

/* t: { page, call, check, shot, until, sleep, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, root } = t;
  const k = agy.kit(t);
  const was = await k.was();
  const made = [];
  const read = (f) => f.evaluate(readCommands).catch(() => null);
  const rows = (r, title) => ((r && r.sections.find((s) => s.title === title)) || { rows: [] }).rows;
  const named = (r, title, name) => rows(r, title).find((x) => x.name === name) || null;
  const typed = async (f, words, ok) => until(async () => { await f.fill('#input', ''); await f.type('#input', words); const r = await read(f); return r && ok(r) ? r : null; }, 15000, 500);
  try {
    // CM1. An agy that lists no commands.
    const quiet = path.join(root, 'antigravity-commands-none.jsonl');
    await k.channel({ FAKE_AGY_LOG: quiet, FAKE_AGY_COMMANDS: '[]' });
    const a = await k.open();
    if (a.id) made.push(a.id);
    if (!check(!!a.f, 'antigravity commands: New Antigravity Conversation opens a page (agy listing no commands)', a.id)) return;
    await until(() => (agy.read(quiet).some((m) => m.method === 'session/new') || null), 20000, 200);
    await sleep(1500);
    const r0 = await read(a.f);
    check(!!r0 && !r0.slash && !/\/ for commands/.test(r0.hover), 'antigravity commands: while agy lists no commands the page has no / button and its box\'s hover text has no "/ for commands"', r0);
    const own = await typed(a.f, '/', (r) => r.open && r.sections.length > 0);
    check(!!own && SECTIONS.every((s) => own.sections.some((x) => x.title === s) || s === 'Slash commands'), 'antigravity commands: a typed / still opens the menu, with the page\'s own commands', own);
    await a.f.fill('#input', '');
    await k.close(a.id);

    // CM2. An agy that lists /review.
    const log = path.join(root, 'antigravity-commands.jsonl');
    await k.channel({ FAKE_AGY_LOG: log, FAKE_AGY_COMMANDS: JSON.stringify(REVIEW) });
    const b = await k.open();
    if (b.id) made.push(b.id);
    if (!check(!!b.f, 'antigravity commands: New Antigravity Conversation opens a page (agy listing /review)', b.id)) return;
    const f = b.f;
    const shown = await until(async () => { const r = await read(f); return r && r.slash && /\/ for commands/.test(r.hover) ? r : null; }, 20000, 300);
    check(!!shown, 'antigravity commands: once agy lists its commands the page has the / button and "/ for commands" in its box\'s hover text', shown || await read(f));
    const m = await typed(f, '/', (r) => r.open && rows(r, 'Slash commands').some((x) => x.name === '/review'));
    const mm = m || await read(f);
    check(!!m && JSON.stringify(m.sections.map((s) => s.title)) === JSON.stringify(SECTIONS), `antigravity commands: the menu has the panel's sections, ${SECTIONS.join(', ')}`, mm && mm.sections.map((s) => s.title));
    const exp = named(mm, 'Session', 'Export session');
    const ins = named(mm, 'Customize', 'Instructions');
    check(!!exp && exp.desc === 'Save as Markdown' && !!ins && ins.desc === 'GEMINI.md files', 'antigravity commands: Export session says "Save as Markdown" and Instructions "GEMINI.md files"', { exp, ins });
    check(!!named(mm, 'Slash commands', '/review'), 'antigravity commands: agy\'s /review is under Slash commands', rows(mm, 'Slash commands'));
    check(!!named(mm, 'Session', 'Bookmarks'), 'antigravity commands: the page\'s own Bookmarks is under Session, as on an OpenCode page', rows(mm, 'Session'));
    const mcpRow = named(mm, 'Customize', 'MCP servers');
    check(!!mcpRow && mcpRow.desc === 'Configured servers', 'antigravity commands: MCP servers is under Customize, beside "Configured servers", for Show MCP Servers, which is not in the Command Palette', rows(mm, 'Customize'));
    await page.mouse.move(2, 450);
    await shot('antigravity-commands-01-menu', { on: page, part: EDITOR, features: ['antigravity-commands'],
      expect: 'An empty Antigravity conversation in a dark theme, its command menu open over the message box, which holds "/". The menu\'s sections from the top: Context, Session (Export session, "Save as Markdown" beside it), Model, Customize (MCP servers, "Configured servers" beside it, then Instructions, "GEMINI.md files" beside it), Settings, then Slash commands, whose rows run on past the menu\'s foot (the menu scrolls to the rest and to Support). Not: CLAUDE.md, a section twice, or rows cut off at the right.' });

    // CM3. /help opens the Slash commands dialog.
    const prompts0 = k.prompts(log).length;
    await f.fill('#input', '/help');
    await sleep(300);
    await f.press('#input', 'Enter');
    const d = await until(async () => { const r = await read(f); return r && r.dialog ? r : null; }, 10000, 200);
    check(!!d && d.dialog.names.some((n) => /review/.test(n)), 'antigravity commands: /help opens the Slash commands dialog, which lists agy\'s /review', d || await read(f));
    check(k.prompts(log).length === prompts0, 'antigravity commands: and sends nothing to agy', k.prompts(log).slice(prompts0));
    if (d) {
      await page.mouse.move(2, 450);
      await shot('antigravity-commands-02-help', { on: page, part: EDITOR, features: ['antigravity-commands'],
        expect: 'The same Antigravity conversation with the Slash commands dialog open over it: a search field and a list of commands, /review among them. Not: "Loading skills", an empty list, or the dialog cut off.' });
    }
    await f.press('body', 'Escape').catch(() => {});
    await until(async () => { const r = await read(f); return r && !r.dialog ? r : null; }, 5000, 200);

    // CM4. agy's /review, lit and taken, only fills the box.
    const lit = await typed(f, '/rev', (r) => r.open && rows(r, 'Slash commands').some((x) => x.name === '/review'));
    check(!!lit, 'antigravity commands: "/rev" shows /review in the menu', lit || await read(f));
    const p1 = k.prompts(log).length;
    await f.press('#input', 'Enter');
    const filled = await until(async () => { const r = await read(f); return r && r.input === '/review ' ? r : null; }, 5000, 200);
    await sleep(1000);
    check(!!filled && k.prompts(log).length === p1, 'antigravity commands: Enter puts "/review " in the box for words to follow, and sends nothing to agy', { box: (filled || await read(f) || {}).input, sent: k.prompts(log).slice(p1) });
    await f.fill('#input', '');

    // CM5. Show MCP Servers with the Antigravity page in front.
    const mcp = await call('return await vscode.commands.executeCommand("agentTower.chat.showMcpServers");').catch((e) => `failed: ${e.message}`);
    const said = String(mcp || '');
    check(/^\$ \S.*fake-agy\.js mcp list \(/.test(said) && said.includes('docs-search  http  enabled  https://docs.example/mcp') && said.includes('`agy mcp add`') && !said.includes('opencode mcp') && !said.includes("OpenCode's"),
      "antigravity commands: Show MCP Servers with an Antigravity page in front writes what the channel's agy mcp list printed, and nothing of OpenCode's", said);
    const lines = said.split('\n');
    const under = (head) => { const i = lines.findIndex((l) => l.startsWith(head)); return i < 0 ? null : lines[i + 1]; };
    check(under("MCP servers of agy's enabled plugins (") === 'work_plan (plugin agent-work-plan)' && /^\(none|\S/.test(under('MCP servers of this workspace') || ''),
      "antigravity commands: after it, the servers of agy's enabled plugins from the channel's agy plugin list --json, and a line for the workspace's .agents/mcp_config.json", said);
    await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});

    // CM6. /mcp on the page runs the same Show MCP Servers, with nothing sent to agy.
    const p2 = k.prompts(log).length;
    await f.fill('#input', '/mcp');
    await sleep(300);
    await f.press('#input', 'Enter');
    const PANEL = '#workbench\\.parts\\.panel';
    const out = await until(() => page.evaluate((sel) => { const p = document.querySelector(sel); const s = p && p.getClientRects().length ? p.innerText : ''; return /MCP Servers/.test(s) && /docs-search/.test(s) ? s.slice(0, 400) : null; }, PANEL), 20000, 300);
    check(!!out && k.prompts(log).length === p2, "antigravity commands: /mcp on the page opens Show MCP Servers' output, agy's servers in it, and sends nothing to agy", { out, sent: k.prompts(log).slice(p2) });
    await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});
  } finally {
    for (const id of made) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readCommands };
