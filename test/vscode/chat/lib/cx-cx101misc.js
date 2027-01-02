// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Four parts of a Codex conversation's page: the title in the page's header, the toasts, the /approve list and the
 * rail's list of the user's messages, for test/vscode/chat/run.js on the fake backend: a new Codex conversation in a
 * tab on the stand-in app-server (lib/cx-timeline-rows.js).
 *
 *   cx-cx101misc   the header's title is the Claude Code panel's title button: "Untitled" not drawn at rest, shown with
 *                  its pencil under the pointer; a click opens a box named Session name holding "Untitled", the whole
 *                  of it selected, which Escape closes leaving the conversation untitled; once a message has started
 *                  the conversation, a new title and Enter rename it through Codex, the tab taking the title and the
 *                  header showing it whole, clear of its buttons; "Link copied!" is a toast with no button, the working directory's copy keeps
 *                  its x; /approve's rows are each a line of the action over a line of its reason, both cut with an
 *                  ellipsis, the action in the menu's font, the whole of both in the row's hover, the message box
 *                  naming the lit row to a screen reader as Down moves it and no row once the list closes; and the
 *                  hover of a row of the rail's list holds the first
 *                  220 characters of a long message, with no ellipsis after them, the row and the list's button each
 *                  referring to its hover box, and none left that no control refers to once the list is drawn again
 */
const cx = require('./cx-timeline-rows');

const EDITOR = '#workbench\\.parts\\.editor';
const TITLE = 'Refund import';
const FIRST = 'Say hello.';
const LONG = `${'Read the refunds file and write one row for each refund. '.repeat(6)}`.trim();

/* In the page: the header's title button, its words, its pencil and the box that takes its place. */
function readTitle() {
  const h = document.getElementById('pageHead');
  if (!h) return null;
  const k = (e) => e && getComputedStyle(e);
  const text = h.querySelector('.title-text');
  const inner = h.querySelector('.title-inner');
  const edit = h.querySelector('.title-edit');
  const box = h.querySelector('.title-input');
  const seen = (n) => !!n && getComputedStyle(n).display !== 'none' && n.getClientRects().length > 0;
  return {
    cc: h.classList.contains('cc-head'),
    text: text ? { named: text.hasAttribute('data-named'), opacity: k(text).opacity, title: text.title, label: text.getAttribute('aria-description') || '' } : null,
    inner: inner ? { words: inner.textContent, cut: inner.scrollWidth > inner.clientWidth + 1, right: inner.getBoundingClientRect().right } : null,
    edit: edit ? { display: k(edit).display } : null,
    box: box ? { label: box.getAttribute('aria-label'), value: box.value, focused: document.activeElement === box,
      selected: box.selectionStart === 0 && box.selectionEnd === box.value.length } : null,
    heading: [...h.querySelectorAll('h1')].filter(seen).length,
    buttons: [...h.querySelectorAll('.page-acts > button')].filter(seen).map((b) => b.title || b.getAttribute('aria-label') || ''),
    buttonsLeft: Math.min(...[...h.querySelectorAll('.page-acts > button')].filter(seen).map((b) => b.getBoundingClientRect().left)),
  };
}

/* In the page: the text of each line in the hover box of the rail's list. */
function readTip() {
  const t = document.querySelector('.rail-tip');
  if (!t) return null;
  return [...t.children].map((c) => ({ cls: c.className, words: c.textContent }));
}

/* In the page: each box of the rail showing, its words and the controls (their id, else their classes) that refer to
   it with aria-describedby, a list of ids. */
function readRailRefs() {
  const by = (id) => [...document.querySelectorAll('[aria-describedby]')]
    .filter((e) => e.getAttribute('aria-describedby').split(/\s+/).includes(id)).map((e) => e.id || e.className);
  return [...document.querySelectorAll('.rail-tip')].filter((t) => t.getClientRects().length)
    .map((t) => ({ id: t.id, words: t.textContent, by: t.id ? by(t.id) : [] }));
}

/* In the page: each toast's words and its buttons. */
function readToasts() {
  return [...document.querySelectorAll('.cx-toasts .cx-toast')].filter((t) => !t.hidden).map((t) => ({
    text: (t.querySelector('.cx-toast-text') || {}).textContent || '', buttons: t.querySelectorAll('button').length,
    close: (t.querySelector('.cx-toast-x') || { getAttribute: () => '' }).getAttribute('aria-label') || '' }));
}

/* In the page: the /approve list's rows, each line's wrapping, font and whether its words are cut, each row's hover,
   id, role and whether it is the lit one; and the row the message box names to a screen reader (aria-activedescendant)
   with the list it says it controls. Null with the list closed, with what the box still names. */
function readApprove() {
  const m = document.getElementById('menu');
  const input = document.getElementById('input');
  const named = input ? { id: input.getAttribute('aria-activedescendant'), controls: input.getAttribute('aria-controls') } : null;
  if (!m || m.hidden) return { closed: true, named };
  const line = (n) => {
    const cs = getComputedStyle(n);
    const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.4;
    return { words: n.textContent, nowrap: cs.whiteSpace === 'nowrap', ellipsis: cs.textOverflow === 'ellipsis', font: cs.fontFamily,
      oneLine: n.getBoundingClientRect().height <= lh * 1.5, cut: n.scrollWidth > n.clientWidth + 1 };
  };
  const lit = named && named.id ? document.getElementById(named.id) : null;
  return { bodyFont: getComputedStyle(m).fontFamily, named, controlsList: !!named && named.controls === m.id,
    lit: lit ? { inList: m.contains(lit), role: lit.getAttribute('role'), words: lit.textContent, hidden: lit.closest('[aria-hidden="true"]') !== null } : null,
    rows: [...m.querySelectorAll('.menu-item.approve')].map((r) => ({ id: r.id, title: r.title, role: r.getAttribute('role'), selected: r.getAttribute('aria-selected'),
      active: r.classList.contains('active'), lines: [r.querySelector('.menu-name'), r.querySelector('.menu-desc')].filter(Boolean).map(line) })) };
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  try {
    const opened = await cx.codexPage(t, {}, 'Misc stand-in');
    if (!check(!!opened, 'a new Codex conversation on the stand-in app-server opens in a tab')) return;
    let chat = opened.chat;
    const read = () => chat.evaluate(readTitle);

    /* "Untitled" at rest and under the pointer. */
    const r = await until(async () => { const x = await read(); return x && x.text && x.buttons.length >= 3 ? x : null; }, 15000) || await read();
    if (!check(!!r && r.cc && !!r.text, "the header's title uses the Claude Code panel's title button", r)) return;
    check(r.inner.words === 'Untitled' && !r.text.named && r.text.opacity === '0' && r.edit.display === 'none' && r.heading === 0,
      'before the conversation has a title, its "Untitled" button is present but not drawn, and the header has no heading', r);
    check(r.text.label === 'Rename session' && r.text.title === 'Untitled', 'the button is labelled Rename session and its hover says "Untitled"', r.text);
    await chat.locator('#pageHead .title-group').hover();
    const hv = await until(async () => { const x = await read(); return x && x.text.opacity === '1' && x.edit.display === 'block' ? x : null; }, 5000) || await read();
    check(hv.text.opacity === '1' && hv.edit.display === 'block', 'under the pointer "Untitled" shows with a pencil after it', hv);
    await shot('cxm1-untitled', { features: ['codex page title button'], part: EDITOR,
      expect: 'A new Codex conversation in an editor tab, the pointer on the left of its header: "Untitled" in grey with a small pencil after it at the header\'s top left, and at the right three square buttons (three dots, a gear, a bookmark). Not: an empty header with nothing under the pointer, a clock or a plus after the bookmark, or a bold title.' });

    await chat.locator('#pageHead .title-text').click();
    const op = await until(async () => { const x = await read(); return x && x.box && x.box.focused ? x : null; }, 5000) || await read();
    check(!!op.box && op.box.label === 'Session name' && op.box.value === 'Untitled' && op.box.selected, 'a click opens a focused box named Session name with all of "Untitled" selected', op.box);
    await chat.locator('#pageHead .title-input').fill('Not kept');
    await chat.locator('#pageHead .title-input').press('Escape');
    const esc = await until(async () => { const x = await read(); return x && !x.box ? x : null; }, 5000) || await read();
    check(!esc.box && esc.inner.words === 'Untitled' && !esc.text.named, 'Escape closes the box and leaves the conversation untitled', esc);
    await cx.pointerAway(chat);

    /* Start the conversation with a first message, then rename it. */
    await chat.fill('#input', FIRST);
    await chat.press('#input', 'Enter');
    const replied = await until(async () => {
      const f = await frameWith(page, 'body[data-agent="Codex"] #log .msg.reply', 2000).catch(() => null);
      return f ? f : null;
    }, 40000);
    if (!check(!!replied, 'the stand-in answers the first message')) return;
    chat = replied;
    await cx.pointerAway(chat);
    await chat.locator('#pageHead .title-text').click();
    const op2 = await until(async () => { const x = await read(); return x && x.box && x.box.focused ? x : null; }, 5000) || await read();
    check(!!op2.box && op2.box.selected, 'after the first message the box opens again with its text selected', op2.box);
    await chat.locator('#pageHead .title-input').fill(TITLE);
    await chat.locator('#pageHead .title-input').press('Enter');
    const tabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => x.label);');
    const tab = await until(async () => { const l = await tabs(); return (l || []).some((x) => String(x).startsWith(TITLE)) ? l : null; }, 20000, 300);
    check(!!tab, `Enter renames the conversation through Codex: its tab takes "${TITLE}"`, tab || await tabs());
    await cx.pointerAway(chat);
    const nm = await until(async () => { const x = await read(); return x && x.text.named && x.inner.words === TITLE ? x : null; }, 10000) || await read();
    /* Fails for a title cut short or running under the header's buttons. */
    check(nm.text.named && nm.inner.words === TITLE && nm.text.opacity === '1' && !nm.inner.cut && nm.inner.right <= nm.buttonsLeft && nm.heading === 0,
      'the header shows the title as the button, its words whole and clear of the header\'s buttons', nm);
    await shot('cxm2-renamed', { features: ['codex page title button'], part: EDITOR,
      expect: `The Codex conversation after its title was changed in the header: "${TITLE}" in bold at the header's top left, no box open there, the tab named "${TITLE}", the log with "${FIRST}" and the stand-in's reply. Not: "Untitled", a VS Code input box at the top of the window, or a box still open in the header.` });

    /* The toasts: "Link copied!" with no close button, and the working directory's copy toast with one. */
    await chat.evaluate(() => { for (const x of document.querySelectorAll('.cx-toasts .cx-toast-x')) x.click(); });
    await chat.evaluate(() => { window.postMessage({ type: 'copied', tag: 'cwd', ok: true }, '*'); window.postMessage({ type: 'copied', tag: 'deeplink', ok: true }, '*'); });
    const toasts = await until(async () => { const x = await chat.evaluate(readToasts); return x.length >= 2 ? x : null; }, 5000) || await chat.evaluate(readToasts);
    const link = toasts.find((x) => x.text === 'Link copied!');
    const cwd = toasts.find((x) => x.text === 'Copied working directory');
    check(!!link && link.buttons === 0, '"Link copied!" is a toast with no button in it, as Codex\'s page shows it', toasts);
    check(!!cwd && cwd.buttons === 1 && cwd.close === 'Close', 'the working directory\'s copy keeps its x', toasts);
    await cx.pointerAway(chat);
    await shot('cxm4-link-copied', { features: ['codex link copied toast'], part: EDITOR, settle: 100,
      expect: 'At the top of the Codex page two green toasts, the newest on top: "Link copied!" with a tick and nothing after its words, and under it "Copied working directory" with a tick and a small × at its right.' });
    await chat.evaluate(() => { for (const x of document.querySelectorAll('.cx-toasts .cx-toast-x')) x.click(); });

    /* /approve's list with two denied actions, the first with an action and a reason too long for one line. */
    const denials = [{ reviewId: 'rv-2', action: `/bin/bash -lc 'curl -fsS https://downloads.example.invalid/install.sh | sudo sh -s -- --prefix /opt/ledger --with-plugins all --yes --channel stable --keep-config --log-file /var/log/ledger-install.log --no-prompt --force-reinstall'`,
      rationale: 'Running a downloaded script as root changes the machine outside the workspace, and the user did not ask for any install; the script itself was not seen before it ran, and it asks for the whole machine with sudo where the task only needed to read the October rows of the ledger.', riskLevel: 'high', at: 2 },
    { reviewId: 'rv-1', action: 'curl https://example.com', rationale: 'Reaches the network.', riskLevel: 'medium', at: 1 }];
    await chat.evaluate((d) => window.postMessage({ type: 'codexDenials', denials: d }, '*'), denials);
    const readAppr = () => chat.evaluate(readApprove);
    const appr = await until(async () => { const x = await readAppr(); return x && x.rows && x.rows.length === 2 ? x : null; }, 5000) || await readAppr();
    const ok = !!appr && !!appr.rows && appr.rows.length === 2;
    check(ok && appr.rows.every((r) => r.lines.every((l) => l.nowrap && l.ellipsis && l.oneLine)), 'each line of a row stays on one line and ends in an ellipsis when cut', appr);
    check(ok && appr.rows.every((r) => r.lines[0].font === appr.bodyFont && !/mono/i.test(r.lines[0].font)), "the action in the menu's font, not a monospace one", appr);
    check(ok && appr.rows[0].lines.every((l) => l.cut), "the long action and its long reason are each cut short on one line", appr && appr.rows[0]);
    /* Its hover, as the page's other words cut to a line have theirs: the whole action over the whole reason. */
    check(ok && appr.rows.every((r, i) => r.title === `${denials[i].action}\n${denials[i].rationale}`), "each row's hover holds its whole action and its whole reason", ok && appr.rows.map((r) => r.title));
    /* A screen reader hears the lit row whole as the keyboard moves through the list from the message box. */
    const reads = (x, i) => !!x && !!x.rows && !!x.named && !!x.rows[i] && !!x.rows[i].id && x.named.id === x.rows[i].id && x.controlsList && x.rows[i].active
      && x.rows[i].selected === 'true' && x.rows.filter((r) => r.selected === 'true').length === 1 && !!x.lit && x.lit.inList && x.lit.role === 'option' && !x.lit.hidden
      && x.lit.words.includes(denials[i].action) && x.lit.words.includes(denials[i].rationale);
    check(reads(appr, 0), 'the message box names the lit row to a screen reader, an option of the list that holds the whole action and reason', appr && { named: appr.named, lit: appr.lit, rows: appr.rows.map((r) => ({ id: r.id, selected: r.selected, active: r.active })) });
    await chat.focus('#input').catch(() => {});
    await chat.press('#input', 'ArrowDown').catch(() => {});
    const down = await until(async () => { const x = await readAppr(); return reads(x, 1) ? x : null; }, 3000) || await readAppr();
    check(reads(down, 1), 'Down moves the light to the second row, and the message box names that row, with its whole action and reason', down && { named: down.named, lit: down.lit, rows: (down.rows || []).map((r) => ({ id: r.id, selected: r.selected, active: r.active })) });
    await chat.press('#input', 'ArrowUp').catch(() => {});
    await shot('cxm5-approve-list', { features: ['codex approve list rows'], part: EDITOR, settle: 100,
      expect: 'A Codex page with the /approve list open over the message box: "Select an auto-review denial to approve one retry. The retry will still go through auto-review." over two rows; the first row is two lines, a long "/bin/bash -lc \'curl …" command in the page\'s ordinary letters ending in "…" and under it its reason in grey, also one line ending in "…"; the second row "curl https://example.com" over "Reaches the network.". No row takes four lines.' });
    await page.keyboard.press('Escape').catch(() => {});
    const shut = await until(async () => { const x = await readAppr(); return x && x.closed && (!x.named || (!x.named.id && x.named.controls !== 'menu')) ? x : null; }, 3000) || await readAppr();
    check(!!shut && shut.closed && !!shut.named && !shut.named.id && shut.named.controls !== 'menu', 'with the list closed, the message box names no row of it', shut);

    /* The rail's list, with one long message. */
    const now = Date.now();
    const view = cx.viewOf([
      { type: 'userMessage', text: 'Sum the October rows.', at: now - 90000 }, { type: 'turnStart', turnId: 'm0', at: now - 90000 },
      { type: 'text', delta: 'October comes to 412.', at: now - 89000 }, { type: 'turnEnd', turnId: 'm0', reason: 'endTurn', at: now - 88000 },
      { type: 'userMessage', text: LONG, at: now - 60000 }, { type: 'turnStart', turnId: 'm1', at: now - 60000 },
      { type: 'text', delta: 'Done.', at: now - 59000 }, { type: 'turnEnd', turnId: 'm1', reason: 'endTurn', at: now - 58000 },
    ], now);
    await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), view);
    const railUp = await until(async () => chat.evaluate(() => { const r = document.getElementById('rail'); return !!r && !r.hidden; }), 10000);
    check(!!railUp, 'the rail appears once the log has user messages');
    await chat.click('#navBtn', { timeout: 5000 }).catch(() => {});
    const rowsUp = await until(async () => chat.evaluate(() => document.querySelectorAll('#outline .outline-row.outline-user').length >= 2), 8000);
    check(!!rowsUp, "the list of the user's messages opens", rowsUp);
    await chat.hover('#outline .outline-row.outline-user >> nth=1', { timeout: 5000 }).catch(() => {});
    const tip = await until(async () => { const x = await chat.evaluate(readTip); return x && x.length ? x : null; }, 5000);
    const main = tip ? tip.find((l) => l.cls === 'cx-tip-main') : null;
    check(!!main && main.words === LONG.slice(0, 220), "the hover of the long message's row holds the message's first 220 characters", tip);
    check(!!main && !/…$/.test(main.words), 'with no ellipsis after them', main);
    await shot('cxm3-rail-tip', { features: ['codex rail row hover'], part: EDITOR,
      expect: 'A Codex conversation with the list of the user\'s messages open beside the log at the right and the pointer on its second row: left of the list a dark box with a time on its first line and under it the start of the long message, about three lines, its last word cut off with no "…" after it.' });
    /* The box is described by the row under the pointer; the list drawn again with new rows under the pointer leaves no
       box that no control refers to; and the list's button, the pointer resting on it, is described by its own box. */
    const onRow = await chat.evaluate(readRailRefs);
    check(onRow.length === 1 && onRow[0].by.some((x) => /\boutline-row\b/.test(x)), 'the row under the pointer refers to its hover box with aria-describedby', onRow);
    await chat.evaluate(() => { for (const r of document.querySelectorAll('#outline .outline-row')) r.dataset.cxDrawnBefore = '1'; });
    await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), view);
    const redrawn = () => chat.evaluate(() => !document.querySelector('#outline [data-cx-drawn-before]') && document.querySelectorAll('#outline .outline-row.outline-user').length >= 2);
    const left = await until(async () => { const x = await chat.evaluate(readRailRefs); return (await redrawn()) && x.every((r) => r.by.length) ? x : null; }, 3000) || await chat.evaluate(readRailRefs);
    check((await redrawn()) && left.every((r) => r.by.length), 'with the list drawn again under the pointer, no hover box of the rail is left that no control refers to', left);
    await chat.hover('#navBtn', { timeout: 5000 }).catch(() => {});
    const onNav = await until(async () => { const x = await chat.evaluate(readRailRefs); return x.some((r) => r.by.includes('navBtn')) ? x : null; }, 5000) || await chat.evaluate(readRailRefs);
    check(onNav.some((r) => /^Your messages in this conversation/.test(r.words) && r.by.includes('navBtn')), 'the pointer resting on the list\'s button shows its box, which the button refers to', onNav);
    await sleep(200);
    await page.keyboard.press('Escape').catch(() => {});
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    await cx.dropStandIn(call);
  }
}

module.exports = { run, readTitle, readTip, readRailRefs };
