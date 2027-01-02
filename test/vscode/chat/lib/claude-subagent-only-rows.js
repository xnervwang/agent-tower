// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A subagent picked in a Claude Code page's subagent filter with Focus view on, on the stand-in claude program
 * (lib/t3-replies-common.js, the turn of stand-in-turns/t3-replies-subagent.js: an Agent call, its subagent's reply and
 * a last answer). Under All, Focus view folds the turn's calls into its line. With the subagent picked, the page shows
 * that subagent's rows alone, as the Claude Code panel's filter does: its reply, no line of the main conversation's
 * calls and not the main conversation's last answer. Back to All, the line and the answer come back. Focus view is
 * put back as it was.
 */
const common = require('./t3-replies-common');
const { AGENT, CLOSING } = require('../helper/stand-in-turns/t3-replies-subagent');

/* The filter's pill, the Focus view lines shown and the words the log shows. A drawn row of the log is skipped while out
   of sight (chat.css content-visibility: auto), and one that comes back from display: none, as the last answer does
   back under All, is skipped by innerText until the page's next frame finds it in sight, so the rows are made visible
   while the words are read and then get their own content-visibility back. */
function readRows() {
  const btn = document.getElementById('subBtn');
  const log = document.getElementById('log');
  const shown = (n) => n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none';
  let words = '';
  if (log) {
    const kept = [...log.children].map((r) => [r, r.style.contentVisibility]);
    for (const [r] of kept) r.style.contentVisibility = 'visible';
    words = log.innerText.replace(/\s+/g, ' ');
    for (const [r, v] of kept) r.style.contentVisibility = v;
  }
  return { pill: btn && !btn.hidden ? btn.textContent.trim() : null, focus: document.body.classList.contains('focus-view'),
    lines: [...document.querySelectorAll('#log .focus-line')].filter(shown).map((n) => n.textContent.replace(/\s+/g, ' ').trim()),
    words };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until, sleep } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const focusWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.focusView").globalValue;');
  await setting('agentTower.chat.focusView', true);
  const c = await common.open(t, 'subagent-only');
  if (!c) { await setting('agentTower.chat.focusView', focusWas === undefined ? null : focusWas).catch(() => {}); return; }
  const rows = () => c.f.evaluate(readRows);
  const pick = async (name, ok) => {
    await c.f.click('#subBtn');
    await until(() => c.f.evaluate(() => !document.getElementById('subMenu').hidden || null), 5000);
    await c.f.evaluate((n) => {
      const row = [...document.querySelectorAll('#subMenu .menu-item.sub-view')].find((r) => (r.querySelector('.menu-name') || r).textContent.trim() === n);
      if (row) row.click();
    }, name);
    return until(async () => { const x = await rows(); return ok(x) ? x : null; }, 5000);
  };
  try {
    await c.send('[turn:t3-replies-subagent]');
    if (!check(!!(await c.ended(CLOSING)), "the message plays the stand-in's turn, an Agent call and a last reply", await c.state().catch(() => null))) return;
    const all = await until(async () => { const x = await rows(); return x.focus && x.lines.length && x.words.includes(CLOSING) ? x : null; }, 10000);
    check(!!all, 'under All with Focus view on, the turn\'s calls are folded into its line and the last answer shows', all || await rows());

    const one = await pick(AGENT.description, (x) => x.pill === `Show: ${AGENT.description}`);
    check(!!one && one.focus && !one.lines.length, 'with the subagent picked, no line of the main conversation\'s calls shows', one || await rows());
    check(!!one && one.words.includes(AGENT.reply) && !one.words.includes(CLOSING), 'the subagent\'s reply shows and the main conversation\'s last answer does not', one || await rows());
    await shot('claude-subagent-only-rows-01-focus', { features: ['claude-subagent-only-rows'], part: common.EDITOR,
      expect: `A Claude Code chat tab in Focus view, filtered to one subagent: the filter's pill in the message box's bottom row reads "Show: ${AGENT.description}", and the log shows that subagent's rows, its reply "${AGENT.reply}" among them. Not: a folded line of the turn's calls (such as "1 tool call" or "Ran an agent"), the last answer "${CLOSING}", or the message box covered. No red error card.` });

    const back = await pick('All', (x) => x.pill === 'Show: All' && x.lines.length > 0);
    check(!!back && back.words.includes(CLOSING), 'back to All, the turn\'s line and the last answer show again', back || await rows());
    common.drewCleanly(check, await c.state(), 'the conversation filtered to its subagent in Focus view');
  } finally {
    await setting('agentTower.chat.focusView', focusWas === undefined ? null : focusWas).catch(() => {});
    await c.close();
    await sleep(300);
  }
}

module.exports = { run, readRows };
