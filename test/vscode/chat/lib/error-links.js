// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The web address in a turn's error is a link on every agent's page (chat/media/chat.js fillTurnError, linksIn), as
 * Codex's own page links one, for test/vscode/chat/run.js: a made-up turn that failed with an error naming an address,
 * posted as the extension posts a conversation, to the page of a new OpenCode conversation, a new Claude Code one
 * (the stand-in claude program, lib/t3-replies-common.js) and a new Codex one (the stand-in app-server,
 * lib/cx-timeline-rows.js). On each the address is one link to itself, in another colour than the error's red words,
 * the bracket after it outside the link, and the error's words end with the program's own message (an OpenCode page
 * puts the error's kind before them).
 */
const path = require('path');
const vm = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'ui', 'view-model.js'));
const common = require('./t3-replies-common');
const { codexPage, dropStandIn } = require('./cx-timeline-rows');

const EDITOR = '#workbench\\.parts\\.editor';
const ADDRESS = 'http://127.0.0.1:9/v1/responses';
const SAID = `stream disconnected before completion: error sending request for url (${ADDRESS})`;

/* A conversation of `engine` whose one turn failed with SAID, as the extension posts it. */
function viewOf(engine, now) {
  const events = [{ type: 'turnStart', turnId: 't1', at: now - 5000 }, { type: 'userMessage', text: 'Where is the retry delay set?', at: now - 5000 },
    { type: 'turnEnd', turnId: 't1', reason: 'error', error: { kind: 'unavailable', message: SAID }, at: now - 4000 }];
  return vm.toView(vm.reduceAll(events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine }), now));
}
const post = (frame, v) => frame.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);

/* In the page: the links of the latest failed row, its words and the colour of its red words; null with no such row. */
function readRow() {
  const row = [...document.querySelectorAll('#log .turn-error')].pop();
  if (!row) return null;
  const head = row.querySelector('.error-head');
  return { agent: document.body.dataset.agent || '', words: (row.querySelector('.error-words') || {}).textContent || '', red: head ? getComputedStyle(head).color : '',
    links: [...row.querySelectorAll('a.error-link')].map((a) => ({ text: a.textContent, href: a.getAttribute('href'), color: getComputedStyle(a).color,
      shown: a.getBoundingClientRect().width > 0 })) };
}

/* Runs the checks on one page, `frame`, naming them for `agent`. */
async function checkPage(t, frame, agent, engine) {
  const { check, until } = t;
  await post(frame, viewOf(engine, Date.now()));
  const seen = await until(async () => { const r = await frame.evaluate(readRow).catch(() => null); return r && r.links.length ? r : null; }, 15000, 200)
    || await frame.evaluate(readRow).catch(() => null);
  if (!check(!!seen && seen.agent === agent, `${agent}: the page draws the turn's error as a failed row`, seen)) return;
  check(seen.links.length === 1 && seen.links[0].text === ADDRESS && seen.links[0].href === ADDRESS && seen.links[0].shown,
    `${agent}: the web address in the error is one link to itself, the bracket after it outside the link`, seen.links);
  check(seen.links.length === 1 && seen.links[0].color !== seen.red, `${agent}: the link is not coloured red like the error`, seen);
  check(seen.words.endsWith(SAID), `${agent}: the error's words end with what the program said`, seen.words);
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, frameWith } = t;
  const closeAll = () => call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => false);
  await closeAll();

  /* OpenCode, the engine a new conversation gets from the run's settings. */
  const tabId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
  await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  const id = await until(async () => (await tabId()) || null, 30000);
  const open = id ? await frameWith(page, 'body[data-agent="OpenCode"] #input', 30000, id) : null;
  if (check(!!open, 'OpenCode: a new conversation opens with its page')) {
    await checkPage(t, open, 'OpenCode', 'opencode');
    await shot('error-links-01-opencode', { features: ['error-links'], part: EDITOR,
      expect: 'An OpenCode chat tab: "Where is the retry delay set?", then a failed row with a red dot and "stream disconnected before completion: error sending request for url (http://127.0.0.1:9/v1/responses)", the address in the link colour and the bracket after it in the words\' colour.' });
  }
  await closeAll();

  const c = await common.open(t, 'error-links');
  if (c && check(!!c.f, 'Claude Code: its page loads')) {
    try {
      await checkPage(t, c.f, 'Claude Code', 'claude');
      await shot('error-links-02-claude', { features: ['error-links'], part: EDITOR,
        expect: 'A Claude Code chat tab with the same failed row, whose address is drawn as a link in the link colour.' });
    } finally {
      await c.close();
    }
  }
  await closeAll();

  try {
    const cx = await codexPage(t, {}, 'Error links stand-in');
    if (check(!!cx, 'Codex: a new conversation opens with its page')) {
      await checkPage(t, cx.chat, 'Codex', 'codex');
      await shot('error-links-03-codex', { features: ['error-links'], part: EDITOR,
        expect: 'A Codex chat tab with the same failed row, whose address is drawn as a link in the link colour.' });
    }
  } finally {
    await closeAll();
    await dropStandIn(call);
  }
}

module.exports = { run, viewOf, readRow, ADDRESS, SAID };
