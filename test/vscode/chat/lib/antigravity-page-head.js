// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The header of an Antigravity conversation, which the Claude Code panel's look draws (chat/src/ui/claude-page-head.js)
 * with a title that cannot be edited: agy renames no conversation (the engine's canRename() is false). For
 * test/vscode/chat/run.js on the stand-in agy (lib/agy.js).
 *
 *   tab       a new conversation in a tab: the header holds Bookmarks alone and an empty title, which is a heading and
 *             not a button: no "Untitled" to click and no pencil. Once agy names the conversation after its first
 *             message, the header shows that name, as the tab does; a click on it opens no box to rename it in.
 *   sidebar   with agentTower.chat.engine set to antigravity, New Conversation in Side Bar shows a new Antigravity
 *             conversation in the secondary side bar, its header hidden but keeping its room until agy names it, then
 *             showing the name.
 * The channel, the engine for new conversations and the side bar's conversation are put back.
 */
const path = require('path');
const { NEW_IN_SIDEBAR } = require('./window');
const agy = require('./agy');
const { sideLeftAsFound } = require('./editor-room');

const EDITOR = '#workbench\\.parts\\.editor';
const SIDE = '#workbench\\.parts\\.auxiliarybar';
const TAB_WORDS = 'text Antigravity header';
const SIDE_WORDS = 'text Antigravity side header';

/* In the page: the header, its title and its buttons. */
function readHead() {
  const head = document.getElementById('pageHead');
  if (!head) return null;
  const k = getComputedStyle(head);
  const b = head.getBoundingClientRect();
  const title = head.querySelector('.page-title');
  return {
    place: document.documentElement.dataset.place || '', side: head.hasAttribute('data-side-bar'), visibility: k.visibility, display: k.display, h: b.height,
    title: title ? { tag: title.tagName, words: title.textContent, button: title.tagName === 'BUTTON' || title.getAttribute('role') === 'button' } : null,
    renamer: !!head.querySelector('.title-text, .title-edit, .title-input'),
    buttons: [...head.querySelectorAll('.head-btn')].map((x) => x.id),
  };
}

/* t: { page, call, ext, check, shot, until, sleep, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, root } = t;
  const k = agy.kit(t);
  const was = await k.was();
  const engineWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue;');
  const log = path.join(root, 'antigravity-page-head.jsonl');
  let id = '';
  try {
    await k.channel({ FAKE_AGY_LOG: log });
    // AH1. A new conversation in a tab: Bookmarks and an empty heading.
    const o = await k.open();
    id = o.id;
    if (!check(!!o.f && (await o.f.evaluate(() => document.body.dataset.agent)) === 'Antigravity', 'antigravity page head: New Antigravity Conversation opens an Antigravity page in a tab', o.id)) return;
    const f = o.f;
    const h0 = await until(() => f.evaluate(readHead), 10000) || {};
    check(!!h0.title && h0.title.tag === 'H1' && !h0.title.button && h0.title.words === '' && !h0.renamer && h0.buttons.join() === 'headMarks',
      'antigravity page head: before its first message the header has an empty heading, not a title button, no pencil, and Bookmarks alone', h0);
    // AH2. agy names it after the first message; the heading shows the name, which cannot be renamed.
    await k.send(f, TAB_WORDS);
    const named = await until(async () => { const h = await f.evaluate(readHead).catch(() => null); return h && h.title && h.title.words === TAB_WORDS ? h : null; }, 30000, 300);
    const tab = ((await k.tabs()) || []).find((x) => x.id === id) || {};
    check(!!named && tab.label === TAB_WORDS && !named.title.button && !named.renamer,
      `antigravity page head: once agy names the conversation "${TAB_WORDS}" the heading and the tab show that name, still not a button`, { head: named || await f.evaluate(readHead).catch(() => null), tab });
    await f.click('#pageHead .page-title').catch(() => {});
    await sleep(500);
    const clicked = await f.evaluate(readHead).catch(() => null);
    check(!!clicked && !clicked.renamer && clicked.title.words === TAB_WORDS, 'antigravity page head: a click on the heading opens no box to rename the conversation in', clicked);
    await page.mouse.move(2, 450);
    await shot('antigravity-page-head-01-tab', { on: page, part: EDITOR, features: ['antigravity-page-head'],
      expect: `An Antigravity conversation in a tab, with one message of yours, "${TAB_WORDS}", and agy's reply "you said ${TAB_WORDS}". At the top of the page the header shows "${TAB_WORDS}" at its left and one line-drawn bookmark button at its right. Not: a pencil beside the title, an "Untitled" button, a box to type a name in, or a clock or a plus beside the bookmark.` });
    await k.close(id);
    id = '';

    // AH3. In the side bar the header waits for the name.
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", "antigravity", vscode.ConfigurationTarget.Global); return true;');
    await call('await vscode.commands.executeCommand("agentTower.chat.sidebarSecondary.focus"); return true;').catch(() => {});
    const before = ((await ext('return api.test.sidebar();')) || {}).current || '';
    await call(NEW_IN_SIDEBAR);
    const side = await until(async () => { const s = (await ext('return api.test.sidebar();')) || {}; return s.current && s.current !== before ? s.current : null; }, 30000);
    const sf = side ? await until(() => k.pageOf(side), 30000) : null;
    if (!check(!!sf && (await sf.evaluate(() => document.body.dataset.agent)) === 'Antigravity',
      'antigravity page head: with agentTower.chat.engine antigravity, New Conversation in Side Bar shows an Antigravity conversation in the side bar', await ext('return api.test.sidebar();'))) return;
    const s0 = await until(() => sf.evaluate(readHead), 10000) || {};
    check(s0.side && s0.visibility === 'hidden' && s0.display !== 'none' && s0.h > 0 && !s0.renamer,
      'antigravity page head: in the side bar, before agy names the conversation, its header is hidden but keeps its room', s0);
    await k.send(sf, SIDE_WORDS);
    const s1 = await until(async () => { const h = await sf.evaluate(readHead).catch(() => null); return h && h.visibility === 'visible' && h.title && h.title.words === SIDE_WORDS ? h : null; }, 30000, 300);
    check(!!s1 && !s1.renamer && Math.abs(s1.h - s0.h) <= 1, `antigravity page head: once named, the side bar's header shows "${SIDE_WORDS}" in the room it kept, with no way to rename it`, s1 || await sf.evaluate(readHead).catch(() => null));
    await page.mouse.move(2, 450);
    await shot('antigravity-page-head-02-side', { on: page, part: SIDE, features: ['antigravity-page-head'],
      expect: `The secondary side bar shows an Antigravity conversation: your message "${SIDE_WORDS}" and agy's reply. Its header at the top shows "${SIDE_WORDS}" in bold at the left and the line-drawn bookmark at the right. Not: a pencil, an "Untitled" button, or an empty band where the header is.` });
  } finally {
    if (id) await k.close(id);
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', engineWas === undefined ? null : engineWas).catch(() => {});
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run: sideLeftAsFound(run), readHead };
