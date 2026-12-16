// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The subagent filter of a Claude Code conversation's page when a subagent's own transcript cannot be read, on the
 * stand-in claude program (lib/t3-replies-common.js), whose turn writes the session's transcript but not the
 * subagent's, as Claude Code Plus's filter tells it. While the conversation runs, picking the subagent in the filter
 * shows its reply and no note. After a window reload the page is read back from the transcript: the subagent is still
 * in the filter, and picking it leaves only its Agent call, with "No messages loaded for this agent. Sub-agents keep
 * their own transcript files, which the panel does not replay when a session is restored." at the top of the page;
 * back to All, the note goes.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { AGENT, CLOSING, transcriptOf } = require('../helper/stand-in-turns/t3-replies-subagent');

const NOTE = 'No messages loaded for this agent. Sub-agents keep their own transcript files, which the panel does not replay when a session is restored.';

/* The filter's pill, the rows shown, and the note when one is on the page: its words and where it is. */
function readFilter(note) {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const btn = document.getElementById('subBtn');
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none' && getComputedStyle(n).visibility !== 'hidden';
  const said = [...document.querySelectorAll('body *')].filter((n) => text(n) === note && shown(n)).filter((n) => ![...n.children].some((x) => text(x) === note)).shift();
  const r = said ? said.getBoundingClientRect() : null;
  const log = document.getElementById('log');
  return { pill: btn && !btn.hidden ? text(btn) : null, log: log ? text(log) : '', rows: [...document.querySelectorAll('#log .tool, #log .msg')].filter(shown).map((n) => (n.classList.contains('tool') ? text(n.querySelector('.tool-name')) : n.className.split(' ').slice(0, 2).join('.'))),
    note: r ? { top: Math.round(r.top), height: Math.round(r.height), inner: window.innerHeight } : null };
}

/* t: { page, call, check, shot, until, sleep, reload, ext, home, folder, root }; `home` the window's home folder. */
async function run(t) {
  const { check, shot, until, sleep, reload, ext } = t;
  const c = await common.open(t, 'subagent');
  if (!c) return;
  const filter = () => c.f.evaluate(readFilter, NOTE);
  /* Picks the row named `name` in the subagent filter's menu, and waits for the pill to name it (All with the count of
     subagents after it). */
  const pick = async (name) => {
    await c.f.click('#subBtn');
    await until(() => c.f.evaluate(() => !document.getElementById('subMenu').hidden || null), 5000);
    await c.f.evaluate((n) => {
      const row = [...document.querySelectorAll('#subMenu .menu-item.sub-view')].find((r) => (r.querySelector('.menu-name') || r).textContent.trim() === n);
      if (row) row.click();
    }, name);
    return until(async () => { const x = await filter(); return x.pill === name || (name === 'All' && /^All\b/.test(x.pill || '')) ? x : null; }, 5000);
  };
  try {
    // S1. The turn, and its subagent picked while the conversation runs.
    await c.send('[turn:t3-replies-subagent]');
    const ended = await c.ended(CLOSING);
    if (!check(!!ended, "the message plays the stand-in's turn, an Agent call and a last reply", await c.state().catch(() => null))) return;
    const live = await pick(AGENT.description);
    check(!!live && live.log.includes(AGENT.reply) && !live.note, 'picked in the filter while the conversation runs, the subagent shows its reply and no note', live || await filter());
    await pick('All');

    // S2. A reload reads the session back from its transcript, which has none of the subagent's messages.
    const written = (c.received().filter((l) => Array.isArray(l.args) && l.args.includes('--input-format')).pop() || {}).args || [];
    const sid = written[written.indexOf('--session-id') + 1] || written[written.indexOf('--resume') + 1] || '';
    const file = sid ? transcriptOf(t.folder, sid, path.join(t.home, '.claude')) : '';
    check(!!file && fs.existsSync(file) && !fs.existsSync(path.join(file.replace(/\.jsonl$/, ''), 'subagents')),
      "the session's transcript is on disk, without a transcript of the subagent's", { file, args: written });
    await reload();
    await until(() => ext('return !!(api && api.test);'), 60000);
    const f = await c.again(60000);
    if (!check(!!f, "after the reload the conversation's tab has its page again")) return;
    const back = await c.ended(CLOSING, 30000);
    check(!!back && !back.log.includes(AGENT.reply), 'the page reads the turn back from the transcript, without the subagent\'s reply', back || await c.state().catch(() => null));

    // S3. The subagent picked: only its call, and the note at the top of the page.
    const none = await pick(AGENT.description);
    check(!!none, 'the subagent is still in the filter after the reload, and can be picked', none || await filter());
    check(!!none && none.rows.join() === 'Agent', 'picked, the page shows only the subagent\'s Agent call', none || await filter());
    const noted = await until(async () => { const x = await filter(); return x.note ? x : null; }, 5000);
    check(!!noted && noted.note.top < noted.note.inner / 4, `and says at its top "${NOTE}"`, noted || await filter());
    await shot('t3-subagent-note', { features: ['claude-subagent-unloaded-note'], part: common.EDITOR,
      expect: `A Claude Code chat tab after a window reload, filtered to one subagent: the filter's pill in the message box's bottom row reads "${AGENT.description}", the log shows only the call row "Agent ${AGENT.description}" with a box saying Finished, and no reply of the subagent, and near the top of the page a small note reads "${NOTE}". No red error card.` });
    const all = await pick('All');
    check(!!all && !all.note && all.log.includes(CLOSING), 'back to All, the note goes and the whole turn shows again', all || await filter());

    common.drewCleanly(check, await c.state(), 'the conversation read back without its subagent\'s transcript');
  } finally {
    await c.close();
    await sleep(300);
  }
}

module.exports = { run, readFilter, NOTE };
