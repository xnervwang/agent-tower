// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An Antigravity page's Agent map in Antigravity's own words (chat/media/chat.js WORK_NOTE, ENGINE_STOP_TIP and
 * ANTIGRAVITY_NO_STOP), for test/vscode/chat/run.js on the stand-in agy (lib/agy.js). agy reports no work of its own
 * that outlives a turn, and the stand-in has none to report, so the page is given the map a host would send for two
 * entries left running after the turn (an agentMap message): an agy run the engine can stop, and a command that left
 * Antigravity with no process id. The map's Work left running section then has Antigravity's note on its heading, the
 * run's Stop the hover text "Asks Antigravity to stop it.", and the command's Stop is greyed out with "Antigravity did
 * not say which process runs it." Nothing is stopped: a click on that Stop sends the host nothing. The channel and the
 * tab are put back.
 */
const path = require('path');
const agy = require('./agy');

const EDITOR = '#workbench\\.parts\\.editor';
const NOTE = 'Work this conversation started that is still running after its turn, such as commands that left Antigravity. '
  + 'A card\'s hover text is its command line, up to its first 500 characters.';
const ENGINE_TIP = 'Asks Antigravity to stop it.';
const NO_PID = 'Antigravity did not say which process runs it.';

/* In the page: the host's map message `m` taken as the host would send it. */
function post(m) {
  window.dispatchEvent(new MessageEvent('message', { data: { ...m, now: Date.now() } }));
  return true;
}
/* In the page: the map's pill and dialog, its Work left running section's heading and hover, and each card's Stop. */
function readMap() {
  const t = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const bg = document.getElementById('background');
  const dlg = bg && bg.querySelector('.map-dialog');
  const work = dlg && dlg.querySelector('.map-section.map-work');
  const hd = work && work.querySelector('.map-head');
  const tipOf = (n) => (n ? [n.title, ...Object.values(n.dataset || {}), n.getAttribute('aria-description') || ''].filter(Boolean).join(' | ') : '');
  return { pill: !!bg && !bg.hidden, open: !!bg && bg.open === true, dialog: !!dlg, label: t(hd && hd.querySelector('.map-label')), badge: t(hd && hd.querySelector('.map-badge')),
    note: tipOf(hd), cards: work ? [...work.querySelectorAll('.map-item')].map((it) => { const b = it.querySelector('.map-stop');
      return { key: it.dataset.key || '', words: t(it).slice(0, 200), stop: b ? { tip: b.title, off: b.getAttribute('aria-disabled') === 'true' || b.classList.contains('off'), disabled: b.disabled } : null }; }) : [] };
}

/* t: { page, call, check, shot, until, sleep, root } */
async function run(t) {
  const { page, check, shot, until, sleep, root } = t;
  const k = agy.kit(t);
  const was = await k.was();
  let id = '';
  try {
    await k.channel({ FAKE_AGY_LOG: path.join(root, 'antigravity-map.jsonl') });
    const o = await k.open();
    id = o.id;
    if (!check(!!o.f, 'antigravity map: New Antigravity Conversation opens a page', o.id)) return;
    const f = o.f;
    await k.send(f, 'text Leave a run going.');
    await until(() => k.answered('Leave a run going.'), 20000, 300);
    const now = Date.now();
    const map = { type: 'agentMap', shown: true, background: [], subagents: [], runs: [
      { key: 'run:4242:r1', kind: 'run', id: 'r1', pid: 4242, command: 'agy run --task nightly-build', title: 'Nightly build', startMs: now - 60000, stop: 'engine', sessionId: '' }],
    detached: [{ key: 'detached:0:watch', kind: 'detached', id: 'watch', pid: 0, command: 'nohup ./watch.sh', title: '', startMs: now - 30000, stop: '' }] };
    await f.evaluate(post, map);
    const pill = await until(async () => { const r = await f.evaluate(readMap).catch(() => null); return r && r.pill ? r : null; }, 5000, 100);
    if (!check(!!pill, 'antigravity map: with work left running the page shows the map\'s pill', await f.evaluate(readMap).catch(() => null))) return;
    await f.evaluate(() => { const s = document.querySelector('#background > summary'); if (s) s.click(); });
    const r = await until(async () => { const x = await f.evaluate(readMap).catch(() => null); return x && x.dialog && x.cards.length === 2 ? x : null; }, 5000, 100) || await f.evaluate(readMap).catch(() => null);
    check(!!r && r.label === 'Work left running' && r.badge === '2', 'antigravity map: the map lists both under Work left running, 2', r);
    check(!!r && r.note.includes(NOTE), 'antigravity map: the section\'s hover text is Antigravity\'s own, of commands that left Antigravity', r && r.note);
    const run1 = r && r.cards.find((c) => c.key === 'run:4242:r1');
    const cmd = r && r.cards.find((c) => c.key === 'detached:0:watch');
    check(!!run1 && !!run1.stop && !run1.stop.off && run1.stop.tip === ENGINE_TIP, `antigravity map: the run's Stop says "${ENGINE_TIP}"`, run1);
    check(!!cmd && !!cmd.stop && cmd.stop.off && cmd.stop.tip === NO_PID, `antigravity map: the command's Stop is greyed out and says "${NO_PID}"`, cmd);
    await page.mouse.move(2, 450);
    await shot('antigravity-map-01-work', { on: page, part: EDITOR, features: ['antigravity-map'],
      expect: 'An Antigravity conversation in a dark theme with its Agent map open over it: the conversation\'s own card, then a "Work left running" section with 2 in a badge and two cards, "nohup ./watch.sh" with its Stop greyed out and "Nightly build" with a Stop button; the run\'s line under its title says "opencode run", the map\'s word for an entry of that kind, which the step made up. Not: "OpenCode" or "Claude Code" in the section\'s heading or the conversation\'s own card, a card twice, or the dialog cut off.' });
    await f.evaluate(() => { const x = document.querySelector('#background .map-close'); if (x) x.click(); }).catch(() => {});
    await f.evaluate(post, { type: 'agentMap', shown: false });
    await sleep(300);
  } finally {
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readMap };
