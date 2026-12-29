// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Presses with the window's own mouse, held 100 ms as a hand holds it, on the parts of a Claude Code page that each
 * update draws again, while updates come once a frame as a streaming turn's do (src/ui/chat-panel.js FLUSH_MS): from
 * inside the page, an update every 16 ms grows the output of a running command, folded over its middle, and the tokens
 * of a running subagent on the agent map. A button taken out of the page between the press and the release, or moved,
 * gets no click; each press here must click what it is on:
 *   - the count of more lines and Open in editor in the row of the command's fold;
 *   - the background pill's words;
 *   - in the agent map's details of that subagent (opened with /tasks), its back arrow and Close.
 * The clicks are taken in the capture phase and go no further, so that the page does nothing with them. What it posts
 * stays on the page until its conversation's tab closes, so a step runs it last. For lib/claude-map-look.js.
 */
const path = require('path');
const MAP_DIALOG = require('./map-dialog');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const agentMap = require(path.join(ROOT, 'chat', 'src', 'host', 'agent-map.js'));

const HOLD_MS = 100;
const PRESSES = 5;
const TICK_MS = 16;
/* The ids of what it posts, far past any row of the step's own conversation. */
const ROW_ID = 'i90001';
const TURN_ID = 'press-while-streaming';
const SUB_TITLE = 'Watch the stream';

/* The running command's row, and the map with the running subagent, as the host would post them. */
function made(now) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll([
    { type: 'turnStart', turnId: TURN_ID, at: now },
    { type: 'userMessage', text: 'Build it.', at: now },
    { type: 'toolCall', id: 'press-call', name: 'Bash', input: { command: 'make all', description: 'Build everything' }, at: now },
  ], s, now);
  const call = s.items.find((it) => it.kind === 'tool');
  const row = { ...call, id: ROW_ID, turn: TURN_ID, state: 'running' };
  const map = agentMap.mapOf({ title: 'Map look', activity: 'working', background: [{ kind: 'subagent', id: 'press-sub', title: SUB_TITLE, since: now - 5000, tokens: 1000 }] },
    null, { signals: false, engine: true });
  return { row, map };
}

/* In the page: from now on an update every TICK_MS, the command's output one line longer and the subagent's tokens
   higher each time; and the clicks taken while a press is marked. */
function start({ row, map, tick }) {
  const w = window;
  if (w.__pws) clearInterval(w.__pws.timer);
  const lines = (n) => Array.from({ length: n }, (_, i) => `step ${i + 1} of the build`).join('\n');
  const st = { n: 40, updates: 0, pressing: '', clicks: [] };
  if (!w.__pwsClicks) {
    w.__pwsClicks = true;
    w.addEventListener('click', (e) => {
      const p = w.__pws;
      if (!p || !p.pressing) return;
      const t = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
      p.clicks.push(!!t && !!t.closest(p.pressing));
      e.stopPropagation();
      e.preventDefault();
    }, true);
  }
  const post = () => {
    st.n++;
    st.updates++;
    const subs = map.subagents.map((x) => ({ ...x, tokens: 1000 + 37 * st.n }));
    w.postMessage({ type: 'update', items: [{ ...row, result: lines(st.n) }], agentMap: { ...map, subagents: subs }, now: Date.now() }, '*');
  };
  post();
  st.timer = setInterval(post, tick);
  w.__pws = st;
  return true;
}
function stop() { const p = window.__pws; if (p) clearInterval(p.timer); return p ? p.updates : 0; }
/* In the page: where the press on `sel` goes (its middle), in the frame, or null; and marks the press. */
function aim(sel) {
  const e = document.querySelector(sel);
  if (!e) return null;
  e.scrollIntoView({ block: 'nearest' });
  const b = e.getBoundingClientRect();
  if (!b.width || !b.height) return null;
  window.__pws.pressing = sel;
  window.__pws.clicks = [];
  return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
}
function took() { const p = window.__pws; const got = p.clicks.slice(); p.pressing = ''; return { clicks: got.length, on: got.filter(Boolean).length, updates: p.updates }; }

/* t: { page, check, sleep, until }; c: the conversation of lib/t7-bg-kit.js, whose page is c.f. */
async function run(t, c) {
  const { page, check, sleep, until } = t;
  const f = c.f;
  const { row, map } = made(Date.now());
  const sub = map.subagents[0];
  /* Where the frame's point is on the window's page. */
  const onPage = async (p) => {
    const fe = await f.frameElement().catch(() => null);
    const fb = fe ? await fe.boundingBox() : null;
    return fb && p ? { x: fb.x + p.x, y: fb.y + p.y } : null;
  };
  /* PRESSES presses on `sel` while the updates come: how many clicked it, and how many updates came meanwhile. */
  const press = async (sel) => {
    let on = 0;
    let clicks = 0;
    const from = (await f.evaluate(() => window.__pws.updates).catch(() => 0)) || 0;
    for (let i = 0; i < PRESSES; i++) {
      const at = await onPage(await f.evaluate(aim, sel).catch(() => null));
      if (!at) continue;
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await sleep(HOLD_MS);
      await page.mouse.up();
      await sleep(80);
      const r = await f.evaluate(took).catch(() => null);
      if (r) { on += r.on; clicks += r.clicks; }
      await sleep(60);
    }
    const to = (await f.evaluate(() => window.__pws.updates).catch(() => 0)) || 0;
    return { on, clicks, updates: to - from };
  };
  try {
    await f.evaluate(start, { row, map, tick: TICK_MS });
    const fold = `[data-id="${ROW_ID}"] .out-fold`;
    const folded = await until(() => f.evaluate((sel) => (document.querySelector(`${sel} .out-more`) ? true : null), fold), 10000, 100);
    check(!!folded, 'streaming: the running command\'s output is folded over its middle, its count of more lines in the fold\'s row');
    for (const [sel, what] of [[`${fold} .out-more`, 'its count of more lines'], [`${fold} .out-open`, 'its Open in editor']]) {
      const r = await press(sel);
      check(r.on === PRESSES && r.updates >= PRESSES * 10, `streaming: each of ${PRESSES} presses held ${HOLD_MS} ms on ${what} clicks it, with an update every ${TICK_MS} ms meanwhile`, r);
    }
    const words = await press('#background > summary .bg-words');
    check(words.on === PRESSES && words.updates >= PRESSES * 10, `streaming: each of ${PRESSES} presses on the pill's words clicks the pill`, words);
    check(await MAP_DIALOG.open(f), 'streaming: /tasks opens the agent map over the page');
    await f.click(`#background .map-card.map-row:has(.map-name[data-full="${SUB_TITLE}"])`).catch(() => {});
    const opened = await until(() => f.evaluate((key) => {
      const d = document.querySelector('#background .map-dialog .map-sub');
      return d && document.querySelector('#background .map-back') ? key : null;
    }, sub.key), 10000, 100);
    check(!!opened, 'streaming: a click on the running subagent\'s card shows its details');
    for (const [sel, what] of [['#background .map-back', 'the back arrow'], ['#background .map-close', 'Close']]) {
      const r = await press(sel);
      check(r.on === PRESSES && r.updates >= PRESSES * 10, `streaming: each of ${PRESSES} presses on the details' ${what} clicks it, the map drawn again with each update`, r);
    }
  } finally {
    const n = await f.evaluate(stop).catch(() => 0);
    console.log(`  note  ${n} updates posted while pressing`);
    await f.evaluate(() => { const b = document.getElementById('background'); if (b) b.open = false; }).catch(() => {});
  }
}

module.exports = { run, made, start, aim, took, stop, HOLD_MS, PRESSES, TICK_MS };
