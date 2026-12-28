// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An Antigravity page's Agent map in Antigravity's own words (chat/media/chat.js WORK_NOTE, ENGINE_STOP_TIP and
 * ANTIGRAVITY_NO_STOP), for test/vscode/chat/run.js on the stand-in agy (lib/agy.js). agy reports no work of its own
 * that outlives a turn, and the stand-in has none to report, so the page is given the map a host would send for two
 * entries left running after the turn (an agentMap message): an agy run the engine can stop, and a command that left
 * Antigravity with no process id. In the map's Background tasks table, which the pill and the view's Table switch show,
 * the run's Stop has the hover text "Asks Antigravity to stop it.", and the command's Stop is greyed out with
 * "Antigravity did not say which process runs it." A click on the run's row shows the map's list beside the tables,
 * whose Work left running section has Antigravity's note on its heading. Nothing is stopped: a click on the greyed Stop
 * sends the host nothing. With the tables showing, the view's column of buttons stands where the conversation's rail
 * stood, at the left of the scroll bar down the page's right edge, its middle and its right edge the rail's within 1 px
 * (lib/agent-map-view.js readSide, sideFaults). So is the view of an Antigravity conversation in the secondary side bar,
 * as wide as the side bar opens and as wide as the editor area (lib/agent-map-view.js sideBarCells): the buttons up in
 * the bar at the top where the page is narrow enough to draw its rail only in use. The readings are written to
 * antigravity-side-align.json in the run's folder. The channel, the tab and the side bar are put back.
 */
const MAP_DIALOG = require('./map-dialog');
const AMV = require('./agent-map-view');
const fs = require('fs');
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
/* In the page: the map's pill, the rows of its Background tasks table with their Stop, and its list's Work left running
   section: its heading and hover, and each card's Stop. */
function readMap() {
  const t = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const bg = document.getElementById('background');
  const dlg = bg && bg.querySelector('.map-dialog');
  const work = dlg && dlg.querySelector('.map-section.map-work');
  const hd = work && work.querySelector('.map-head');
  const tipOf = (n) => (n ? [n.title, ...Object.values(n.dataset || {}), n.getAttribute('aria-description') || ''].filter(Boolean).join(' | ') : '');
  const stopOf = (b) => (b ? { tip: b.title, off: b.getAttribute('aria-disabled') === 'true' || b.classList.contains('off'), disabled: b.disabled } : null);
  const rows = [...document.querySelectorAll('#mapView .mv-tables section[data-table="work"] tr.mv-row')].map((tr) => {
    const b = tr.querySelector('.map-stop');
    return { key: b ? b.dataset.key || '' : '', name: t(tr.querySelector('td.mv-col-name')), stop: stopOf(b) };
  });
  return { pill: !!bg && !bg.hidden, open: !!bg && bg.open === true, dialog: !!dlg, rows, label: t(hd && hd.querySelector('.map-label')), badge: t(hd && hd.querySelector('.map-badge')),
    note: tipOf(hd), cards: work ? [...work.querySelectorAll('.map-item')].map((it) => { const b = it.querySelector('.map-stop');
      return { key: it.dataset.key || '', words: t(it).slice(0, 200), stop: b ? { tip: b.title, off: b.getAttribute('aria-disabled') === 'true' || b.classList.contains('off'), disabled: b.disabled } : null }; }) : [] };
}

/* t: { page, call, check, shot, until, sleep, root, out } */
async function run(t) {
  const { page, check, shot, until, sleep, root } = t;
  AMV.ALIGN.length = 0;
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
    await page.mouse.move(2, 2);
    const railBefore = await f.evaluate(AMV.readRail).catch(() => null);
    await MAP_DIALOG.table(f);
    /* The view's column where the conversation's rail stood, at the left of the scroll bar. Where it stands, not which
       buttons it has: this page has no links, so no Dependencies. */
    const where = (x) => AMV.sideFaults(x, null).filter((w) => !/^the column shows /.test(w));
    const placed = await until(async () => { const x = await f.evaluate(AMV.readSide).catch(() => null); return x && !where(x).length ? x : null; }, 3000, 150)
      || await f.evaluate(AMV.readSide).catch(() => null);
    const shown = placed ? placed.buttons.filter((b) => b.box) : [];
    const mid = shown.length ? (Math.min(...shown.map((b) => b.box.top)) + Math.max(...shown.map((b) => b.box.bottom))) / 2 : NaN;
    check(!!placed && !where(placed).length && (placed.up || !railBefore || (Math.abs(mid - railBefore.mid) <= 1 && Math.abs(placed.side.right - railBefore.right) <= 1)),
      "antigravity map: the view's column of buttons stands where the conversation's rail stood, its middle and its right edge within 1 px, at the left of the scroll bar down the page's right edge",
      { faults: placed ? where(placed).slice(0, 6) : null, rail: railBefore, column: placed && { up: placed.up, right: placed.side.right, mid }, scroll: placed && placed.scroller });
    const tr = await until(async () => { const x = await f.evaluate(readMap).catch(() => null); return x && x.rows.length === 2 ? x : null; }, 5000, 100) || await f.evaluate(readMap).catch(() => null);
    const run1 = tr && tr.rows.find((c) => c.key === 'run:4242:r1');
    const cmd = tr && tr.rows.find((c) => c.key === 'detached:0:watch');
    check(!!run1 && run1.name === 'Nightly build' && !!run1.stop && !run1.stop.off && run1.stop.tip === ENGINE_TIP,
      `antigravity map: the map's Background tasks table has a row for the run, whose Stop says "${ENGINE_TIP}"`, tr && tr.rows);
    check(!!cmd && !!cmd.stop && cmd.stop.off && cmd.stop.tip === NO_PID, `antigravity map: and one for the command, whose Stop is greyed out and says "${NO_PID}"`, cmd);
    const side = await MAP_DIALOG.pick(f, /^Nightly build$/);
    const r = await until(async () => { const x = await f.evaluate(readMap).catch(() => null); return x && x.dialog && x.open && x.cards.length === 2 ? x : null; }, 5000, 100) || await f.evaluate(readMap).catch(() => null);
    check(side === 'list' && !!r && r.label === 'Work left running' && r.badge === '2', "antigravity map: a click on the run's row shows the map's list beside the tables, both under Work left running, 2", { side, r });
    check(!!r && r.note.includes(NOTE), 'antigravity map: the section\'s hover text is Antigravity\'s own, of commands that left Antigravity', r && r.note);
    await page.mouse.move(2, 450);
    await shot('antigravity-map-01-work', { on: page, part: EDITOR, features: ['antigravity-map'],
      expect: 'An Antigravity conversation in a dark theme with its agent map\'s tables in its place: a "Background tasks" table with two rows, "nohup ./watch.sh" with its Stop greyed out and "Nightly build" with a Stop button, the "Nightly build" row selected; beside the tables at the right, the map\'s list: the conversation\'s own card, then a "Work left running" section with 2 in a badge and the two cards; the run\'s line under its title says "opencode run", the map\'s word for an entry of that kind, which the step made up. Not: "OpenCode" or "Claude Code" in a heading or the conversation\'s own card, a row or a card twice, or the list cut off.' });
    await MAP_DIALOG.leave(f).catch(() => {});
    await f.evaluate(post, { type: 'agentMap', shown: false });
    await sleep(300);

    // The same page in the secondary side bar: a conversation of its own, one message and the same map.
    const SAID = 'Leave a run going in the side bar.';
    await AMV.sideBarCells(t, { engine: 'antigravity', label: 'Antigravity', prepare: async (sf) => {
      await k.send(sf, `text ${SAID}`);
      if (!(await until(() => k.answered(SAID), 20000, 300))) return false;
      await sf.evaluate(post, map);
      return !!(await until(async () => { const x = await sf.evaluate(readMap).catch(() => null); return x && x.pill ? x : null; }, 5000, 100));
    } });
  } finally {
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    if (t.out) fs.writeFileSync(path.join(t.out, 'antigravity-side-align.json'), JSON.stringify(AMV.ALIGN, null, 1));
  }
}

module.exports = { run, readMap };
