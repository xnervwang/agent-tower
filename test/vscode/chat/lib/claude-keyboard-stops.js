// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where Tab stops and where the focus stays on a Claude Code page, as on the Claude Code panel's new look, for
 * test/vscode/chat/run.js on the stand-in claude program (helper/claude-stand-in.js):
 *   KS1  the empty page: the log is out of the order of Tab and the send button, with nothing to send, disabled; Tab
 *        from the top of the page goes through its head to the message box and out of the page with no stop on the
 *        log, and from the box through its buttons with no stop on the send button. With words typed the send button
 *        is the last stop, and with them gone it is out of the order again. (Shift+Tab in the box moves the permission
 *        mode on, as on the panel, so the order is walked forward only.)
 *   KS2  with a reply: the log, the region named "Claude Code session", is a stop of Tab from the top of the page
 *        before the message box
 *   KS3  the auto mode line (stand-in-profiles/t2-cards-auto.js): a click on Learn more leaves the focus on that
 *        button, now Show less and expanded, rather than in the message box, which keeps its edge at rest (the
 *        colour --box-at-rest resolves to, compared as the page computes both) at its sides, and at its top, under
 *        the docked line, the strong hairline (claude-mode-line-dock.css); the line's own edge is the box's at rest
 *        too; a click on Show less does the same
 *   KS4  the MCP servers dialog (stand-in-profiles/t1-menu-mcp.js): a click on Add server opens its form with the focus
 *        in the Name box, so that words typed then go into it
 * The channel setting and the tab are put back as they were (t2-cards.js open()). For KS3, a closed auto mode line that
 * an earlier step left on this computer is cleared from both the pages' storage and the extension's file
 * (lib/claude-mode-line-closed.js) and put back afterwards; if an earlier step left a mode other than Auto as the last
 * one used, a first page switches to Auto and the old mode is picked again at the end of KS3.
 */
const C = require('./t2-cards');
const LC = require('./claude-mode-line-closed');
const { readMcp } = require('./t1-menu-mcp');
const { rgba } = require('./claude-diff-sides');

/* At most this many presses of Tab in one walk: the page has fewer stops than that. */
const MAX_STOPS = 60;
/* Two colours the same within a 255th of each channel, however the page writes them. */
const sameInk = (a, b) => { const x = rgba(a), y = rgba(b); return !!x && !!y && x.every((v, i) => Math.abs(v - y[i]) <= 0.004); };
const WORD = 'KBSTOPS';

/* In the page: the element the keyboard is on, as '#id' or its tag with its classes, or null once the focus has left
   the page. */
function stopOf() {
  if (!document.hasFocus()) return null;
  const e = document.activeElement;
  if (!e || e === document.body || e === document.documentElement) return null;
  return e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}${[...e.classList].map((c) => `.${c}`).join('')}`;
}
/* In the page: a mark at the start of the page, out of the order of Tab, that takes the focus until Tab moves it on and
   then goes. */
function topMark() {
  const t = document.createElement('span');
  t.tabIndex = -1;
  document.body.prepend(t);
  t.addEventListener('blur', () => t.remove(), { once: true });
  t.focus();
}
/* In the page: the log's and the send button's part in the order of Tab, and the message box's words. */
function readStops() {
  const log = document.getElementById('log'), send = document.getElementById('send'), input = document.getElementById('input');
  return { log: log ? { tabIndex: log.tabIndex, role: log.getAttribute('role'), label: log.getAttribute('aria-label') } : null,
    send: send ? { disabled: send.disabled, empty: send.classList.contains('empty'), hidden: send.hidden } : null,
    input: input ? input.value : null, status: document.body.dataset.status || '', rows: !!document.querySelector('#welcome.log-has-rows'),
    text: (log ? log.textContent : '').slice(-300) };
}
/* In the page: the auto mode line's Learn more button and where the focus is; the message box's side and top edges,
   the colour of its edge at rest and of the strong hairline as the theme's variables resolve them, the docked line's
   top edge, and whether every transition in the box has finished. */
function readMore() {
  const more = document.querySelector('.cl-mode-line .cl-mode-line-more');
  const a = document.activeElement;
  if (!window.__ksMore && more) window.__ksMore = more;
  const box = document.getElementById('composer');
  const probe = document.createElement('span');
  probe.style.color = 'var(--box-at-rest, var(--at-hairline-strong))';
  box.append(probe);
  const rest = getComputedStyle(probe).color;
  probe.style.color = 'var(--at-hairline-strong)';
  const hairline = getComputedStyle(probe).color;
  probe.remove();
  const line = document.querySelector('#dock > .cl-mode-line');
  return { shown: !!more, title: (document.querySelector('.cl-mode-line .cl-mode-line-head') || {}).textContent || '',
    text: more ? more.textContent : '', expanded: more ? more.getAttribute('aria-expanded') : '',
    focused: !!more && a === more, same: !!more && more === window.__ksMore, inInput: !!a && a.id === 'input',
    ring: !!more && more.matches(':focus-visible'), link: !!document.querySelector('.cl-mode-line .cl-mode-line-link'),
    edge: getComputedStyle(box).borderLeftColor, top: getComputedStyle(box).borderTopColor, rest, hairline,
    lineEdge: line ? getComputedStyle(line).borderTopColor : '', settled: box.getAnimations().every((x) => x.playState !== 'running') };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, check, shot, until } = t;
  /* Presses Tab from where the focus is until it leaves page `f`: the stops on the way. */
  const walk = async (f) => {
    const seen = [];
    for (let i = 0; i < MAX_STOPS; i++) {
      await page.keyboard.press('Tab');
      const at = await f.evaluate(stopOf);
      if (!at) return { seen, left: true };
      seen.push(at);
    }
    return { seen, left: false };
  };
  /* The focus put in the message box by a click, as a user puts it there. */
  const intoBox = async (f) => { await f.click('#input', { timeout: 5000 }); return f.evaluate(stopOf); };
  /* Tab from the top of page `f`: a click in the box gives the page the keyboard, then a mark at the start of the page
     that takes the focus for the moment and goes once it loses it, so that Tab starts at the page's first stop (a
     blur would leave Tab going on from the box). */
  const fromTop = async (f) => { await intoBox(f); await f.evaluate(topMark); return walk(f); };

  // KS1. The empty page.
  let conv = await C.open(t, { channel: 'Stand-in keyboard stops' });
  if (!conv) return;
  try {
    const f = conv.f;
    const empty = await until(async () => { const x = await f.evaluate(readStops); return x.log && x.send && x.send.disabled && x.log.tabIndex === -1 ? x : null; }, 30000, 200) || await f.evaluate(readStops);
    check(!!empty.log && empty.log.tabIndex === -1 && empty.log.role === 'region' && empty.log.label === 'Claude Code session' && !empty.rows,
      'on the empty page the log, the region named Claude Code session, is out of the order of Tab', empty);
    check(!!empty.send && empty.send.disabled && empty.send.empty && !empty.send.hidden, 'with nothing to send the send button is shown, dimmed and disabled', empty.send);
    check(await intoBox(f) === '#input', 'a click puts the focus in the message box');
    const ahead = await walk(f);
    check(ahead.left && ahead.seen.length > 0 && !ahead.seen.includes('#send') && !ahead.seen.includes('#log'),
      'Tab from the empty message box goes through its buttons and out of the page, with no stop on the send button', ahead);
    const top = await fromTop(f);
    check(top.left && top.seen.includes('#input') && !top.seen.includes('#log') && !top.seen.includes('#send'),
      'Tab from the top of the page goes through its head to the message box and out of the page, with no stop on the log', top);
    /* The last stop before the focus leaves, held by the keyboard, for the picture. */
    await intoBox(f);
    for (let i = 0; i < ahead.seen.length; i++) await page.keyboard.press('Tab');
    const last = await f.evaluate(stopOf);
    check(last === ahead.seen[ahead.seen.length - 1], 'Tab as many times again lands on the last stop of the walk', { last, ahead: ahead.seen });
    await shot('claude-keyboard-stops-01-empty', { features: ['claude-keyboard-stops'], part: C.EDITOR,
      expect: 'An empty Claude Code chat tab, the message box at the bottom with "Ask Claude" in it. The keyboard\'s focus ring is round the last button of the box\'s row before the send button (the permission mode button, "Auto" or "Ask before edits"), and the send button at the right end is dimmed with no ring. Not: a ring round the send button, or round the whole conversation area above the box.' });

    await f.fill('#input', 'Some words');
    const typed = await until(async () => { const x = await f.evaluate(readStops); return x.send && !x.send.disabled ? x : null; }, 5000, 100);
    check(!!typed && !typed.send.empty, 'with words typed the send button is enabled and lit', typed || await f.evaluate(readStops));
    await intoBox(f);
    const withWords = await walk(f);
    check(withWords.left && withWords.seen[withWords.seen.length - 1] === '#send', 'and it is the last stop of Tab before the focus leaves the page', withWords);
    await f.fill('#input', '');
    const cleared = await until(async () => { const x = await f.evaluate(readStops); return x.send && x.send.disabled ? x : null; }, 5000, 100);
    check(!!cleared, 'the words gone, the send button is disabled again', cleared || await f.evaluate(readStops));

    // KS2. With a reply.
    const sent = await C.send(f, `Reply with the single word ${WORD}`);
    const replied = await until(async () => { const x = await f.evaluate(readStops); return x.rows && x.status === 'idle' && x.text.includes(WORD) ? x : null; }, 30000, 200);
    if (check(sent && !!replied, `the message goes and the stand-in answers ${WORD}`, replied || await f.evaluate(readStops))) {
      check(replied.log.tabIndex === 0 && replied.send.disabled && replied.input === '', 'with a reply the log is in the order of Tab, and the send button disabled with the box empty', replied);
      const top2 = await fromTop(f);
      const logAt = top2.seen.indexOf('#log'), boxAt = top2.seen.indexOf('#input');
      check(top2.left && logAt >= 0 && boxAt > logAt, 'Tab from the top of the page stops on the log, the region named Claude Code session, before the message box', top2);
      await intoBox(f);
      const ahead2 = await walk(f);
      check(ahead2.left && !ahead2.seen.includes('#send'), 'and Tab from the empty box still goes past the send button', ahead2);
    }
  } finally {
    await conv.close();
  }

  // KS3. The auto mode line: an earlier step may have closed it, and both the pages' storage and the extension's file
  // remember that, so both are cleared first (the file before the first page opens) and put back after.
  const putFile = await LC.keepFile(t.call, { clear: true });
  try {
    if (!(await keyLine(t))) return;
  } finally {
    await putFile().catch(() => {});
  }

  // KS4. Add server in the MCP servers dialog.
  conv = await C.open(t, { channel: 'Stand-in keyboard stops MCP', profile: 't1-menu-mcp' });
  if (!conv) return;
  try {
    const f = conv.f;
    await f.fill('#input', '/mcp');
    await f.press('#input', 'Enter');
    const list = await until(async () => { const x = await f.evaluate(readMcp); return x.open && x.groups.length > 0 ? x : null; }, 20000, 200);
    if (check(!!list && list.title === 'MCP servers', '/mcp opens the MCP servers dialog with its servers listed', list || await f.evaluate(readMcp))) {
      await f.click('.cl-mcp-box .cl-hook-add', { timeout: 5000 });
      const name = await until(async () => {
        const x = await f.evaluate(() => { const n = document.getElementById('cl-hook-field-mcp-name'); return n ? { focused: document.activeElement === n, value: n.value, title: (document.querySelector('.cl-mcp-box .cl-step-title') || {}).textContent || '' } : null; });
        return x && x.focused ? x : null;
      }, 5000, 100) || await f.evaluate(() => ({ at: document.activeElement && (document.activeElement.id || document.activeElement.className) }));
      check(!!name.focused && name.title === 'Add MCP server', 'a click on Add server opens Add MCP server with the focus in its Name box', name);
      await page.keyboard.type('kb-tools');
      const value = await until(async () => { const v = await f.evaluate(() => (document.getElementById('cl-hook-field-mcp-name') || {}).value); return v === 'kb-tools' ? v : null; }, 5000, 100);
      check(value === 'kb-tools', 'words typed then go into the Name box', value);
      await shot('claude-keyboard-stops-03-mcp-name', { features: ['claude-keyboard-stops'], part: C.EDITOR,
        expect: 'A Claude Code chat tab with the dialog "Add MCP server": a back arrow and the title at its top, the Name box first with "kb-tools" typed in it, its edge in the focus colour and the caret after the words, then Transport, Command, Arguments, Environment variables and Scope under it. Not: an empty Name box, or the focus on the back arrow or nowhere.' });
      await page.keyboard.press('Escape');
      await until(async () => { const x = await f.evaluate(readMcp); return x.open && x.groups.length ? x : null; }, 5000, 100);
      await page.keyboard.press('Escape');
      await until(async () => (!(await f.evaluate(readMcp)).open ? true : null), 5000, 100);
    }
  } finally {
    await conv.close();
  }
}

/* KS3 on the auto mode line, run once the extension's file of closed lines is cleared; resolves with false if a chat
   tab did not open. */
async function keyLine(t) {
  const { page, check, shot, until } = t;
  let conv = await C.open(t, { channel: 'Stand-in keyboard stops line', profile: 't2-cards-auto' });
  if (!conv) return false;
  const putPage = await LC.keepPage(conv.f, { clear: true });
  /* If an earlier step left a mode other than Auto as the last one used, LC.autoFirst() switches the first page to
     Auto, and that mode is picked again at the end. */
  const mode = await LC.autoFirst(conv.f, until);
  if (mode.picked && !check(mode.ok, `with ${mode.was} as the mode used last, Auto is picked on a first page and its line shows, so the conversation under test starts in Auto`)) {
    await conv.close();
    return true;
  }
  await conv.close();
  conv = await C.open(t, { channel: 'Stand-in keyboard stops line', profile: 't2-cards-auto' });
  if (!conv) return false;
  try {
    const f = conv.f;
    const line = await until(async () => { const x = await f.evaluate(readMore); return x.shown ? x : null; }, 30000, 200);
    if (check(!!line && line.text === 'Learn more' && line.expanded === 'false', 'a new conversation in auto mode shows the auto mode line with Learn more', line || await f.evaluate(readMore))) {
      await f.click('#input', { timeout: 5000 });
      await f.click('.cl-mode-line .cl-mode-line-more', { timeout: 5000 });
      const less = await until(async () => { const x = await f.evaluate(readMore); return x.text === 'Show less' && x.settled ? x : null; }, 5000, 100) || await f.evaluate(readMore);
      check(less.text === 'Show less' && less.expanded === 'true' && less.link, 'a click on Learn more shows the description, the Permission modes link and Show less', less);
      check(less.focused && less.same && !less.inInput, 'the focus stays on that button, now Show less, the same element, not in the message box', less);
      check(!less.ring, 'with no focus ring after a click', less);
      check(less.edge === less.rest && less.top === less.hairline,
        'the message box keeps its resting edge colour, not the mode\'s colour, while the focus is in the line, and has the strong hairline at its top under the line', { edge: less.edge, top: less.top, rest: less.rest, hairline: less.hairline });
      check(sameInk(less.lineEdge, less.rest), 'and the docked line\'s edge is the box\'s at rest', { line: less.lineEdge, rest: less.rest });
      await shot('claude-keyboard-stops-02-show-less', { features: ['claude-keyboard-stops'], part: C.EDITOR,
        expect: `An empty Claude Code chat tab whose message box has at its top the auto mode line opened: "${less.title}" with the longer description of auto mode, the link "Permission modes" and a small bordered button "Show less". The message box under it has no orange focus edge and no caret in it. Not: the whole box ringed in orange, or a focus ring round Show less.` });
      await f.click('.cl-mode-line .cl-mode-line-more', { timeout: 5000 });
      const back = await until(async () => { const x = await f.evaluate(readMore); return x.text === 'Learn more' ? x : null; }, 5000, 100) || await f.evaluate(readMore);
      check(back.expanded === 'false' && !back.link && back.focused && back.same && !back.inInput, 'a click on Show less puts the line back and leaves the focus on the same button, Learn more', back);
      await page.keyboard.press('Enter');
      const keyed = await until(async () => { const x = await f.evaluate(readMore); return x.text === 'Show less' ? x : null; }, 5000, 100) || await f.evaluate(readMore);
      check(keyed.focused && keyed.same && keyed.expanded === 'true', 'Enter on Learn more opens the line again, the focus still on the button', keyed);
    }
  } finally {
    await putPage(conv.f).catch(() => {});
    if (mode.picked) await LC.modeBack(conv.f, mode.was, until);
    await conv.close();
  }
  return true;
}

module.exports = { run, stopOf, readStops, readMore };
