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
 * list. The filter draws the panel's magnifier before its words, and Add server in the title bar opens the panel's
 * form, whose boxes are 26.2px high, whose two multi-line boxes are three lines high and whose choices have the
 * panel's own corner, with Learn more about MCP under it; the back button goes back to the list. A server clicked
 * opens its page: the back button and its name in the title bar, its state, its scope with what
 * the scope means, its buttons, and its tools with their read-only and destructive marks; Esc goes back to the list, and
 * Esc there closes the dialog. Then Customize's Permission rules, Memory, Hooks and Plugins open one after another. In
 * each, the contents start 16px inside the border at either side, as in the panel's dialogs. The first three keep room
 * for their scroll bar whether or not they scroll; Plugins starts 7px under its title and keeps its tabs at the top.
 * The working folder's row ends 8px below its content, a rule's Remove is 24px high, Memory's chevrons sit 6px from a
 * row's edge and its switch is 32px by 18px, and Add hook is 24.2px high. Last, in a second conversation whose program
 * does not answer mcp_status (profile t1-menu-picks), /mcp says Couldn't load servers: with the program's words and Try
 * again, with Add server in the title bar and Learn more about MCP, the panel's page on MCP, at the end, as the panel's
 * dialog has them; Add server opens the form with the focus in its Name box, and its back button goes back to the
 * failure. The channel setting and the tab are put back as they were.
 */
const path = require('path');
const { kit, startsIn, EDITOR } = require('./t1-menu');
const SP = require('./screen-px');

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
    /* What is compared with the panel's new look on the list and a server's page: the size and weight of a scope's
       heading, the first name's offset from that heading, the connected dot, and the gap between Remove and the right
       end of the buttons. */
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

/* The magnifier drawn before the filter box's text (its ::before), the space the text leaves for it, and the size of
   Add server in the title bar. */
function readGlass() {
  const box = [...document.querySelectorAll('.cl-dialog-box.cl-mcp-box')].find((b) => b.getClientRects().length > 0);
  const input = box && box.querySelector('.cl-search-box > .cl-mcp-filter');
  const add = box && box.querySelector('.cl-dialog-head-slot > .cl-hook-add');
  if (!input || !add) return null;
  const g = getComputedStyle(input.parentElement, '::before');
  const r = add.getBoundingClientRect();
  const words = add.querySelector('.cl-hook-add-words');
  const content = box.querySelector(':scope > .cl-dialog-content');
  return { icon: { width: parseFloat(g.width), left: parseFloat(g.marginLeft) + 1, mask: g.maskImage !== 'none' },
    padLeft: parseFloat(getComputedStyle(input).paddingLeft),
    /* The width of its label depends on the system's font; the rest of its width is the panel's 3 + 16 + 2 + 6px. */
    add: { width: r.width, height: r.height, rest: words ? r.width - words.getBoundingClientRect().width : null },
    scrolls: content ? content.scrollHeight > content.clientHeight : null };
}

/* The Add MCP server form: its title, the sizes, fonts and fills of its boxes and choices, the Transport options, and
   the footer under its button. */
function readForm() {
  const box = [...document.querySelectorAll('.cl-dialog-box.cl-mcp-box')].find((b) => b.getClientRects().length > 0);
  if (!box) return null;
  const boxes = [...box.querySelectorAll('.cl-hook-input, .cl-hook-select')].map((n) => {
    const cs = getComputedStyle(n);
    return { tag: n.tagName, height: n.getBoundingClientRect().height, minHeight: cs.minHeight, paddingTop: cs.paddingTop, paddingRight: cs.paddingRight, lineHeight: cs.lineHeight,
      mono: cs.fontFamily === getComputedStyle(document.body).getPropertyValue('--vscode-editor-font-family').trim() || /mono/i.test(cs.fontFamily),
      appearance: cs.appearance, image: cs.backgroundImage, fill: cs.backgroundColor };
  });
  const acts = box.querySelector('.cl-hook-actions');
  const foot = box.querySelector('.cl-hook-actions + .cl-hook-foot');
  const transport = box.querySelector('#cl-mcp-transport');
  const fill = boxes.length ? boxes[0].fill : '';
  /* macOS draws a one-line box taller than its line height plus its padding (27.07px with the same rules). */
  return { title: (box.querySelector('.cl-step-title') || {}).textContent || '', boxes, mac: /Mac/.test(navigator.platform),
    transports: transport ? [...transport.options].map((o) => o.textContent) : [],
    footLink: foot && foot.querySelector('.cl-link') ? foot.querySelector('.cl-link').textContent : '',
    footGap: acts && foot ? foot.getBoundingClientRect().top - acts.getBoundingClientRect().bottom : null,
    nameFocused: !!document.activeElement && document.activeElement.id === 'cl-hook-field-mcp-name',
    dark: document.body.classList.contains('vscode-dark'), wellDark: /\/ 0\.19\)|0\.19\)$/.test(fill) };
}

/* Runs in the page; reads the MCP servers dialog shown when the servers could not be read: the words of the failure and
   Try again, Add server in its title bar, and the link that ends its contents. Returns { open: false } while none is
   open. */
function readUnread() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const box = [...document.querySelectorAll('.cl-dialog-box.cl-mcp-box')].find((b) => b.getClientRects().length > 0);
  if (!box) return { open: false };
  const failed = box.querySelector('.cl-mcp-failed');
  const add = box.querySelector('.cl-dialog-head-slot .cl-hook-add');
  const content = box.querySelector('.cl-dialog-content');
  const foot = content ? content.lastElementChild : null;
  const link = foot && foot.classList.contains('cl-hook-foot') ? foot.querySelector('.cl-link') : null;
  return { open: true, failed: failed ? text(failed.querySelector('span')) : '', retry: !!(failed && failed.querySelector('.cl-mcp-retry')),
    add: add && add.getClientRects().length ? add.title : '', link: text(link), href: link ? link.getAttribute('href') : '', form: !!box.querySelector('.cl-step-title') };
}

/* Runs in the page; reads the Customize dialog that is open (Hooks, Permission rules, Memory or Plugins): how far its
   contents are from the inside of its border, and the parts TC5 measures. Returns { open: false } while none is
   open. */
function readCustomize() {
  const box = [...document.querySelectorAll('.cl-cover > .cl-dialog-box')].find((b) => b.getClientRects().length > 0 && /\bcl-(settings|hooks|plugins)-box\b/.test(b.className));
  if (!box) return { open: false };
  const r = box.getBoundingClientRect();
  const bcs = getComputedStyle(box);
  const c = box.querySelector(':scope > .cl-dialog-content');
  const head = box.querySelector(':scope > .cl-dialog-head');
  if (!c || !head) return { open: true, drawn: false };
  const ccs = getComputedStyle(c);
  const cr = c.getBoundingClientRect();
  const at = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: b.left - r.left, right: r.right - b.right, top: b.top - r.top, bottom: b.bottom - r.top, width: b.width, height: b.height }; };
  const kind = /cl-plugins-box/.test(box.className) ? 'plugins' : /cl-hooks-box/.test(box.className) ? 'hooks' : box.querySelector('.cl-memory-row') ? 'memory' : box.querySelector('.cl-rule-section') ? 'permissions' : '';
  const rows = [...box.querySelectorAll('.cl-memory-row')].filter((row) => row.querySelector(':scope > .codicon')).map((row) => {
    const i = row.querySelector(':scope > .codicon').getBoundingClientRect();
    const w = row.querySelector(':scope > .cl-memory-words');
    const rr = row.getBoundingClientRect();
    return { chevronRight: rr.right - i.right, gap: w ? i.left - w.getBoundingClientRect().right : null };
  });
  const sw = box.querySelector('.cl-memory-row > .cl-switch');
  const sections = [...box.querySelectorAll('.cl-dialog-content > .cl-rule-section')];
  const last = sections.length ? sections[sections.length - 1].querySelector(':scope > .cl-rule-item:last-child') : null;
  const lastMain = last && last.querySelector(':scope > .cl-rule-main');
  const firstChild = c.firstElementChild;
  const firstHead = firstChild && firstChild.matches('.cl-rule-section') ? firstChild.querySelector(':scope > .cl-rule-heading') : null;
  const rules = [...box.querySelectorAll('.cl-rule-item.rule')].map((it) => { const cs = getComputedStyle(it); const rm = it.querySelector(':scope > .cl-rule-remove');
    return { padTop: cs.paddingTop, padBottom: cs.paddingBottom, desc: it.querySelector('.cl-rule-desc') ? it.querySelector('.cl-rule-desc').getBoundingClientRect().width : null, width: it.getBoundingClientRect().width,
      remove: rm ? { height: rm.getBoundingClientRect().height, right: it.getBoundingClientRect().right - rm.getBoundingClientRect().right, size: getComputedStyle(rm).fontSize, weight: getComputedStyle(rm).fontWeight } : null }; });
  const add = box.querySelector('.cl-dialog-head-slot > .cl-hook-add');
  const tabs = box.querySelector(':scope > .cl-dialog-content > .cl-tabs');
  return {
    open: true, drawn: true, kind,
    inner: { left: cr.left + c.clientLeft + parseFloat(ccs.paddingLeft) - r.left - parseFloat(bcs.borderLeftWidth),
      right: r.right - parseFloat(bcs.borderRightWidth) - (cr.left + c.clientLeft + c.clientWidth - parseFloat(ccs.paddingRight)) },
    gutter: ccs.scrollbarGutter, underHead: cr.top - head.getBoundingClientRect().bottom,
    rows, switch: sw ? at(sw) : null,
    workspace: last && lastMain ? { padBottom: getComputedStyle(last).paddingBottom, height: last.getBoundingClientRect().height, main: lastMain.getBoundingClientRect().height } : null,
    firstHead: firstHead ? getComputedStyle(firstHead).marginTop : null,
    rules,
    add: add ? { ...at(add), padding: getComputedStyle(add).padding } : null,
    groups: box.querySelectorAll('.cl-hook-group').length,
    tabs: tabs ? { position: getComputedStyle(tabs).position, width: tabs.getBoundingClientRect().width, inner: c.clientWidth - parseFloat(ccs.paddingLeft) - parseFloat(ccs.paddingRight) } : null,
    text: box.innerText.slice(0, 300),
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
    check(near(list.look.headSize, list.look.chat) && list.look.headWeight >= 600, 'a scope\'s heading is at the chat\'s size and weight 600, as in the panel\'s new look', list.look);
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

    // TC2b. The filter's magnifier, Add server in the title bar and the form it opens, drawn as in the panel's new look.
    const glass = await f.evaluate(readGlass);
    check(!!glass && near(glass.icon.width, 16) && near(glass.icon.left, 9) && near(glass.padLeft, 29) && glass.icon.mask,
      'Filter servers… has the panel\'s 16px magnifier 8px in from its edge, with its text after it', glass);
    check(!!glass && near(glass.add.rest, 27) && near(glass.add.height, 24.2), 'Add server in the title bar is 27px wider than its words (its plus, 2px, 3px and 6px round it) and 24.2px high, as in the panel', glass && glass.add);
    check(!!glass && glass.scrolls === false, 'the list, which fits in the dialog, does not scroll', glass);
    await f.locator('.cl-dialog-head-slot .cl-hook-add').first().click({ timeout: 5000 });
    const form = await until(async () => { const x = await f.evaluate(readForm); return x && x.boxes.length >= 4 ? x : null; }, 5000);
    const formSeen = form || await f.evaluate(readForm);
    if (check(!!form && form.title === 'Add MCP server', 'Add server opens the Add MCP server form', formSeen)) {
      const one = form.boxes.filter((b) => b.tag !== 'TEXTAREA');
      check(one.every((b) => b.minHeight === '26px' && b.paddingTop === '3px' && b.lineHeight === '18.2px' && (form.mac ? b.height <= 27.5 : near(b.height, 26.2))),
        'its one-line boxes and choices are at least 26px high, 3px over and under their words on lines 1.4 high: 26.2px (on macOS at most 27.5px)', one);
      check(form.boxes.filter((b) => b.tag === 'TEXTAREA').every((b) => near(b.height, 68.6)), 'its two multi-line boxes are three lines high, 68.6px', form.boxes);
      check(form.boxes.filter((b) => b.tag !== 'SELECT').every((b) => b.mono), 'what is typed in its boxes is in the editor\'s font', form.boxes);
      const picks = form.boxes.filter((b) => b.tag === 'SELECT');
      check(picks.length === 2 && picks.every((b) => b.appearance === 'none' && b.paddingRight === '28px' && /linear-gradient/.test(b.image)),
        'its two choices show the panel\'s own corner mark at the right instead of the system\'s arrow', picks);
      check(JSON.stringify(form.transports) === JSON.stringify(['stdio', 'HTTP', 'SSE']), 'Transport offers stdio, HTTP and SSE, in the panel\'s words', form.transports);
      check(form.footLink === 'Learn more about MCP' && near(form.footGap, 12), 'Learn more about MCP is under a hairline 12px under the button, as on the list', form);
      check(!!form.dark === !!form.wellDark, 'in a dark theme the boxes are filled with the dialog\'s well (19% of black)', form);
      await shot('t1-menu-mcp-03-add-form', { features: ['claude-mcp-add-form'], part: EDITOR,
        expect: 'The MCP servers dialog showing the form "Add MCP server": a back arrow close to the dialog\'s left edge and the bold title right after it, then the small labels Name, Transport, Command, "Arguments (one per line)", "Environment variables (KEY=value, one per line)" and Scope, each over a box of the same height with a thin grey edge, the placeholders "example-tools" and "npx" in a monospace font, the two choices reading "stdio" and "Local" with a small drawn chevron at their right end and no system arrow, the two boxes for lines three lines high, a blue "Add server" button, and a thin line over "Learn more about MCP" at the bottom.' });
      await f.locator('.cl-step-back').first().click({ timeout: 5000 });
      check(!!await until(async () => { const x = await f.evaluate(readMcp); return x.open && !x.server && x.groups.length ? x : null; }, 5000), 'the back button goes back to the list', await f.evaluate(readMcp));
    }

    // TC3. A server's page.
    await f.locator('.cl-mcp-row[data-server="docs"]').first().click({ timeout: 5000 });
    const docs = await until(async () => { const x = await f.evaluate(readMcp); return x.server === 'docs' ? x : null; }, 5000);
    const page2 = docs || await f.evaluate(readMcp);
    check(!!docs && docs.back && docs.state === '✓ Connected' && !docs.filter, 'a click on docs opens its page: the back button and its name in the title bar, ✓ Connected, no list', page2);
    const scope = (page2.facts || []).find((x) => x.label === 'Scope');
    check(!!scope && /^Project\b/.test(scope.value) && /Shared via \.mcp\.json in this project/.test(scope.value), 'its scope is Project, "Shared via .mcp.json in this project"', page2.facts);
    check(['Reconnect', 'Disable'].every((a) => (page2.actions || []).includes(a)), 'its buttons have Reconnect and Disable', page2.actions);
    check(!!page2.look && near(page2.look.removeGap, 0), 'Remove is at the right end of the buttons\' row, as in the panel\'s new look', page2.look);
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

    // TC5. Customize's Permission rules, Memory, Hooks and Plugins as wide as the panel's dialogs, their contents 16px
    // inside the border at either side, room kept for the scroll bar whether or not they scroll, and the sizes of their
    // parts as in the panel's new look.
    /* Within half a pixel, or one screen pixel where the window is zoomed out (screen-px.js). */
    const px = await SP.screenPx(t.page);
    const nearPx = (a, b, d = 0.5) => typeof a === 'number' && SP.near(a, b, px, d);
    for (const [cmd, kind] of [['/permissions', 'permissions'], ['/memory', 'memory'], ['/hooks', 'hooks'], ['/plugin', 'plugins']]) {
      await f.fill('#input', cmd);
      await f.press('#input', 'Enter');
      /* Waits until each dialog's contents have come; for Hooks, until the stand-in's hook is listed (its Add hook is
         then in the title bar). */
      const ready = (x) => x.open && x.drawn && x.kind === kind && (kind !== 'plugins' || !/Loading/.test(x.text)) && (kind !== 'hooks' || !!x.add || x.groups > 0);
      const x = await until(async () => { const y = await f.evaluate(readCustomize); return ready(y) ? y : null; }, 20000, 300);
      if (!check(!!x, `${cmd} opens its dialog`, x || await f.evaluate(readCustomize))) continue;
      check(nearPx(x.inner.left, 16) && nearPx(x.inner.right, 16), `${cmd}: the dialog's contents start 16px inside its border at either side, as in the panel's dialogs`, x.inner);
      if (kind === 'plugins') {
        check(nearPx(x.underHead, 7), `${cmd}: the dialog's contents start 7px under its title, with the tabs at the top`, x.underHead);
        if (x.tabs) check(x.tabs.position === 'sticky' && nearPx(x.tabs.width, x.tabs.inner), `${cmd}: the tabs stay at the top while the list scrolls, as wide as the list`, x.tabs);
      } else {
        check(x.gutter === 'stable', `${cmd}: room for its scroll bar is kept whether or not it scrolls`, x.gutter);
      }
      if (kind === 'permissions') {
        check(!!x.workspace && x.workspace.padBottom === '8px' && nearPx(x.workspace.height, x.workspace.main + 8), `${cmd}: the working folder's row ends 8px below its content, as a rule's does`, x.workspace);
        if (x.firstHead !== null) check(x.firstHead === '0px', `${cmd}: the first kind's heading is at the top of the dialog's contents`, x.firstHead);
        check(x.rules.length === 2 && x.rules.some((y) => y.desc !== null) && x.rules.every((y) => y.padBottom === '8px' && (y.desc === null || nearPx(y.desc, y.width)) && (!y.remove || (nearPx(y.remove.height, 24) && nearPx(y.remove.right, 0) && y.remove.weight === '500'))),
          `${cmd}: a rule ends 8px below its content, its description is as wide as its row, and Remove is 24px high at the row's right end, at weight 500`, x.rules);
      }
      if (kind === 'memory') {
        check(x.rows.length > 0 && x.rows.every((y) => nearPx(y.chevronRight, 6) && nearPx(y.gap, 4)), `${cmd}: a row's chevron is 6px from its right edge and 4px after its words`, x.rows);
        if (x.switch) check(nearPx(x.switch.width, 32) && nearPx(x.switch.height, 18), `${cmd}: the switch is 32px by 18px`, x.switch);
      }
      if (kind === 'hooks') {
        check(!!x.add && nearPx(x.add.height, 24.2) && x.add.padding === '3px 6px 3px 3px', `${cmd}: Add hook in the title bar is 24.2px high, with 3px of padding around its plus and words and 6px after them, as Add server has`, x.add);
      }
      await f.evaluate(() => { const b = document.querySelector('.cl-cover > .cl-dialog-box .cl-dialog-head [aria-label="Close"]'); if (b) b.click(); });
      check(!!await until(async () => !(await f.evaluate(readCustomize)).open || null, 5000, 100), `${cmd}: the close button closes it`, null);
    }

    // TC6. Servers the program does not list: Couldn't load servers: with Try again, Add server in the title bar and
    // Learn more about MCP at the end, as the panel's dialog has them.
    await k.close(id);
    id = '';
    const unread = path.join(root, 't1-menu-mcp-unread.jsonl');
    await k.standIn('Stand-in MCP unread', 't1-menu-picks', unread);
    const c2 = await k.open();
    id = c2.id;
    if (check(!!c2.f, 'a second conversation opens, on a program that does not answer mcp_status', c2.id)) {
      const g = c2.f;
      check(!!await until(() => (startsIn(unread).length ? true : null), 30000), 'its stand-in program starts once the page is up', startsIn(unread));
      await g.fill('#input', '/mcp');
      await g.press('#input', 'Enter');
      const failed = await until(async () => { const x = await g.evaluate(readUnread); return x.open && x.failed ? x : null; }, 30000, 300);
      if (check(!!failed && failed.failed === 'Couldn’t load servers: Unsupported: mcp_status' && failed.retry, '/mcp says Couldn\'t load servers: with the program\'s words, and Try again',
        failed || await g.evaluate(readUnread))) {
        check(failed.add === 'Add server', 'Add server is in the title bar beside the failure', failed);
        check(failed.link === 'Learn more about MCP' && failed.href === 'https://code.claude.com/docs/en/mcp', 'Learn more about MCP, the panel\'s page on MCP, ends the dialog', failed);
        await g.locator('.cl-dialog-head-slot .cl-hook-add').first().click({ timeout: 5000 });
        const form = await until(async () => { const x = await g.evaluate(readForm); return x && x.boxes.length >= 4 ? x : null; }, 5000);
        check(!!form && form.title === 'Add MCP server' && form.nameFocused, 'Add server opens the Add MCP server form with the focus in its Name box', form || await g.evaluate(readForm));
        await g.locator('.cl-step-back').first().click({ timeout: 5000 });
        const again = await until(async () => { const x = await g.evaluate(readUnread); return x.open && !x.form && x.failed && x.add ? x : null; }, 5000);
        check(!!again, 'its back button goes back to the failure, Add server still in the title bar', again || await g.evaluate(readUnread));
      }
      await t.page.keyboard.press('Escape');
    }
  } finally {
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readMcp, readCustomize };
