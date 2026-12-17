// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The MCP servers dialog of a Claude Code conversation's page (/mcp), as Claude Code's panel's new look draws it, for
 * test/vscode/chat/run.js, on the stand-in claude program (helper/claude-stand-in.js) of a channel of
 * agentTower.chat.claude.channels whose profile (helper/stand-in-profiles/t1-menu-mcp.js) answers mcp_status with a
 * server of each of the project, local and user scopes, two claude.ai connectors that never connected and the editor's
 * server the engine gives the program itself (claude-vscode).
 *
 * The dialog lists the servers under a heading for each scope with how many there are (Project, Local, User, then
 * claude.ai), each by name with its state; the two connectors fold under Show unused (2); Filter servers… has the
 * keyboard, words typed keep the servers whose names hold them and say No matching servers when none does. claude-vscode is in no
 * list. A server clicked opens its page: the back button and its name in the title bar, its state, its scope with what
 * the scope means, its buttons, and its tools with their read-only and destructive marks; Esc goes back to the list, and
 * Esc there closes the dialog. The channel setting and the tab are put back as they were.
 */
const path = require('path');
const { kit, startsIn, EDITOR } = require('./t1-menu');

/* What the page shows of the MCP servers dialog: its list (groups with their headings, rows and Show unused) or the page
   of a server, the filter and where the keyboard is. */
function readMcp() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  /* A state badge's mark and word, a space between them as the badge draws one. */
  const badge = (n) => (n ? [...n.childNodes].map((c) => c.textContent.trim()).filter(Boolean).join(' ') : '');
  const box = [...document.querySelectorAll('.cl-dialog-box.cl-mcp-box')].find((b) => b.getClientRects().length > 0);
  if (!box) return { open: false };
  const filter = box.querySelector('.cl-mcp-filter');
  const facts = [...box.querySelectorAll('.cl-mcp-facts dt')].map((dt) => ({ label: text(dt), value: text(dt.nextElementSibling) }));
  return {
    open: true,
    title: text(box.querySelector('.cl-dialog-title')),
    filter: filter ? { placeholder: filter.placeholder, value: filter.value, focused: document.activeElement === filter } : null,
    groups: [...box.querySelectorAll('.cl-mcp-group')].map((g) => ({ label: text(g.querySelector('.cl-mcp-scope')),
      rows: [...g.querySelectorAll('.cl-mcp-row')].map((r) => ({ name: text(r.querySelector('.cl-mcp-name')), state: badge(r.querySelector('.cl-mcp-badge')) })),
      unused: text(g.querySelector('.cl-mcp-unused')) })),
    message: [...box.querySelectorAll('.cl-dialog-message')].map(text).join(' | '),
    server: text(box.querySelector('.cl-step-title')),
    back: !!box.querySelector('.cl-step-back'),
    state: badge(box.querySelector('.cl-mcp-detail-head .cl-mcp-badge')),
    facts,
    actions: [...box.querySelectorAll('.cl-mcp-detail-actions button')].map(text),
    tools: [...box.querySelectorAll('.cl-mcp-tool')].map(text),
    text: text(box),
    /* How the panel's new look draws the list and a server's page: a scope's heading's size and weight, the first
       name's offset from that heading, the connected dot, and how far Remove ends from the buttons' right end. */
    look: (() => {
      const head = box.querySelector('.cl-mcp-scope');
      const name = box.querySelector('.cl-mcp-row .cl-mcp-name');
      const dot = box.querySelector('.cl-mcp-badge[data-state="connected"] > .cl-mcp-badge-mark');
      const acts = box.querySelector('.cl-mcp-detail-actions');
      const remove = box.querySelector('.cl-mcp-detail-actions > .cl-mcp-remove');
      return {
        chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
        headSize: head ? parseFloat(getComputedStyle(head).fontSize) : 0,
        headWeight: head ? Number(getComputedStyle(head).fontWeight) : 0,
        nameOff: head && name ? name.getBoundingClientRect().left - head.getBoundingClientRect().left : null,
        dot: dot ? { width: dot.getBoundingClientRect().width, height: dot.getBoundingClientRect().height, radius: getComputedStyle(dot).borderTopLeftRadius } : null,
        removeGap: acts && remove ? acts.getBoundingClientRect().right - remove.getBoundingClientRect().right : null,
      };
    })(),
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const log = path.join(root, 't1-menu-mcp.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in MCP', 't1-menu-mcp', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code', trust);
    const c = await k.open();
    id = c.id;
    if (!check(!!c.f, 'New Claude Code Conversation opens a chat page in a tab of its own', c.id)) return;
    const f = c.f;
    check(!!await until(() => (startsIn(log).length ? true : null), 30000), 'its stand-in program starts once the page is up', startsIn(log));
    const listed = (x) => x.open && x.groups.length > 0;

    // TC1. /mcp: the servers by scope, the unused connectors folded, the filter with the keyboard, no claude-vscode.
    await f.fill('#input', '/mcp');
    await f.press('#input', 'Enter');
    const list = await until(async () => { const x = await f.evaluate(readMcp); return listed(x) ? x : null; }, 20000);
    const seen = list || await f.evaluate(readMcp);
    if (!check(!!list && list.title === 'MCP servers', '/mcp opens the MCP servers dialog with its servers listed', seen)) return;
    check(JSON.stringify(list.groups.map((g) => g.label)) === JSON.stringify(['Project (1)', 'Local (1)', 'User (1)', 'claude.ai']),
      'the servers come under a heading for each scope with how many it shows: Project (1), Local (1), User (1), then claude.ai', list.groups);
    const byName = Object.fromEntries(list.groups.flatMap((g) => g.rows.map((r) => [r.name, r.state])));
    check(byName.docs === '✓ Connected' && byName.tracker === '⚠ Needs sign-in' && byName.builds === '✗ Failed',
      'each row is the server\'s name and its state: ✓ Connected, ⚠ Needs sign-in, ✗ Failed', byName);
    const ai = list.groups.find((g) => g.label === 'claude.ai') || { rows: [], unused: '' };
    check(ai.rows.length === 0 && ai.unused === 'Show unused (2)', 'the two claude.ai connectors that never connected fold under Show unused (2)', ai);
    check(!!list.filter && list.filter.placeholder === 'Filter servers…' && list.filter.focused, 'Filter servers… is over the list, with the keyboard in it', list.filter);
    check(!list.groups.some((g) => g.rows.some((r) => r.name === 'claude-vscode')) && !/claude-vscode/.test(list.text),
      "the editor's server the engine gives the program itself (claude-vscode) is not listed", list.text.slice(0, 600));
    const near = (a, b) => typeof a === 'number' && Math.abs(a - b) <= 0.5;
    check(near(list.look.headSize, list.look.chat) && list.look.headWeight >= 600, 'a scope\'s heading is in the chat\'s size at 600, as the panel\'s new look draws it', list.look);
    check(near(list.look.nameOff, 0), 'a server\'s name starts at the same edge as its scope\'s heading', list.look);
    check(!!list.look.dot && near(list.look.dot.width, 6) && near(list.look.dot.height, 6) && list.look.dot.radius === '50%', 'a connected server\'s mark is a round dot 6px wide', list.look.dot);
    await shot('t1-menu-mcp-01-list', { features: ['claude-mcp-dialog'], part: EDITOR,
      expect: 'A Claude Code chat tab with a dialog near its top titled "MCP servers", with "+ Add server" and a close button at the right of the title. Under the title a box "Filter servers…" with a blue focus border, then bold headings in the usual text size, "Project (1)" over the row "docs" starting at the same left edge, with a small green dot and a grey "Connected" then a "›" at its right, "Local (1)" over "tracker" with "⚠ Needs sign-in", "User (1)" over "builds" with a red crossed circle and a red "Failed", and "claude.ai" over a blue "Show unused (2)" link; no row named "claude-vscode". A thin line over "Learn more about MCP" at the bottom. The page behind it is dimmed.' });

    // TC2. The filter.
    await f.fill('.cl-mcp-filter', 'zzz');
    const none = await until(async () => { const x = await f.evaluate(readMcp); return /No matching servers/.test(x.message) ? x : null; }, 5000);
    check(!!none && none.groups.length === 0, 'words no server\'s name holds say No matching servers', none || await f.evaluate(readMcp));
    await f.fill('.cl-mcp-filter', 'doc');
    const doc = await until(async () => { const x = await f.evaluate(readMcp); return x.groups.length === 1 ? x : null; }, 5000);
    check(!!doc && doc.groups[0].rows.map((r) => r.name).join() === 'docs', '"doc" keeps docs alone', doc || await f.evaluate(readMcp));
    await f.fill('.cl-mcp-filter', '');
    await until(async () => (await f.evaluate(readMcp)).groups.length === 4 || null, 5000);
    await f.locator('.cl-mcp-unused').first().click({ timeout: 5000 });
    const unfolded = await until(async () => { const x = await f.evaluate(readMcp); const g = x.groups.find((y) => y.label.startsWith('claude.ai')); return g && g.rows.length === 2 ? x : null; }, 5000);
    const g2 = unfolded ? unfolded.groups.find((y) => y.label.startsWith('claude.ai')) : null;
    check(!!g2 && g2.rows.map((r) => r.name).join() === 'Calendar,Drive' && g2.rows.every((r) => r.state === '○ Not connected') && g2.unused === 'Hide unused (2)',
      'Show unused unfolds the connectors, by their names without "claude.ai ", each Not connected, and becomes Hide unused (2)', g2 || await f.evaluate(readMcp));

    // TC3. A server's page.
    await f.locator('.cl-mcp-row[data-server="docs"]').first().click({ timeout: 5000 });
    const docs = await until(async () => { const x = await f.evaluate(readMcp); return x.server === 'docs' ? x : null; }, 5000);
    const page2 = docs || await f.evaluate(readMcp);
    check(!!docs && docs.back && docs.state === '✓ Connected' && !docs.filter, 'a click on docs opens its page: the back button and its name in the title bar, ✓ Connected, no list', page2);
    const scope = (page2.facts || []).find((x) => x.label === 'Scope');
    check(!!scope && /^Project\b/.test(scope.value) && /Shared via \.mcp\.json in this project/.test(scope.value), 'its scope is Project, "Shared via .mcp.json in this project"', page2.facts);
    check(['Reconnect', 'Disable'].every((a) => (page2.actions || []).includes(a)), 'its buttons have Reconnect and Disable', page2.actions);
    check(!!page2.look && near(page2.look.removeGap, 0), 'Remove is at the right end of the buttons\' row, as the panel\'s new look puts it', page2.look);
    check((page2.tools || []).length === 2 && /search_pages.*read-only/.test(page2.tools[0]) && /delete_page.*destructive/.test(page2.tools[1]),
      'its two tools are listed open, search_pages read-only and delete_page destructive', page2.tools);
    await shot('t1-menu-mcp-02-server', { features: ['claude-mcp-dialog'], part: EDITOR,
      expect: 'The same dialog now showing the page of the server docs: in its title bar a back arrow, "docs" in bold and the close button; under it a small green dot and a grey "Connected", then the label "Scope" with "Project" right after it and the smaller grey words "Shared via .mcp.json in this project" beside it, the buttons "Reconnect" and "Disable" at the left and "Remove" at the right end, all three alike with a grey edge and no red, a grey "Tools (2) ⌄" over "search_pages" with a grey "read-only" tag and "delete_page" with a red "destructive" tag, and "Learn more about MCP" under a thin line at the bottom. No filter box and no list of servers.' });

    // TC4. Esc goes back to the list, then closes the dialog.
    await t.page.keyboard.press('Escape');
    const back = await until(async () => { const x = await f.evaluate(readMcp); return x.open && !x.server && x.groups.length ? x : null; }, 5000);
    check(!!back, 'Esc on a server\'s page goes back to the list', back || await f.evaluate(readMcp));
    await t.page.keyboard.press('Escape');
    const closed = await until(async () => { const x = await f.evaluate(readMcp); return !x.open ? x : null; }, 5000);
    check(!!closed, 'and Esc on the list closes the dialog', closed || await f.evaluate(readMcp));
  } finally {
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readMcp };
