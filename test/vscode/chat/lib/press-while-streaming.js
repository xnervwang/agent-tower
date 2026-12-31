// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Presses with the window's own mouse, held 100 ms as a hand holds it, on the parts of a Claude Code page that each
 * update draws again, while updates come once a frame as a streaming turn's do (src/ui/chat-panel.js FLUSH_MS): from
 * inside the page, an update every 16 ms grows the output of a running command, folded over its middle, and the tokens
 * of a running subagent on the agent map, the age on its card a minute more each time. A button taken out of the page
 * between the press and the release, or moved, gets no click; each press here must click what it is on:
 *   - the count of more lines and Open in editor in the row of the command's fold;
 *   - the background pill's words;
 *   - in the agent map's details of that subagent (opened with /tasks), its back arrow and Close;
 *   - in the map view the pill turns to, that subagent's card, whose words change with each update.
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
/* How long a press waits for what it is aimed at to stay in one place (aim). */
const STEADY_MS = 2000;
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

/* In the page: from now on an update every TICK_MS, the command's output one line longer, the subagent's tokens higher
   and its age on its card a minute more each time; and the clicks taken while a press is marked. */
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
    const subs = map.subagents.map((x) => ({ ...x, tokens: 1000 + 37 * st.n, startMs: Date.now() - 60000 * (1 + (st.n % 40)) }));
    w.postMessage({ type: 'update', items: [{ ...row, result: lines(st.n) }], agentMap: { ...map, subagents: subs }, now: Date.now() }, '*');
  };
  post();
  st.timer = setInterval(post, tick);
  w.__pws = st;
  return true;
}
function stop() { const p = window.__pws; if (p) clearInterval(p.timer); return p ? p.updates : 0; }
/* In the page: where the press on `sel` goes (its middle), in the frame, or null; and marks the press. With `text`, the
   first `sel` whose card or row says it. The page scrolls its log to its end a frame after a change (media/chat.js
   scheduleEnd), such as the row just posted or the scroll into view here, which moves what is under the pointer: the
   point is read once the target's place is the same in two frames running, within `ms`, and is null when it is not. */
async function aim(arg) {
  const [sel, text, ms] = Array.isArray(arg) ? arg : [arg, '', 0];
  const find = () => [...document.querySelectorAll(sel)].find((x) => !text || (x.closest('tr, [data-key]') || x).textContent.includes(text)) || null;
  const first = find();
  if (!first) return null;
  first.scrollIntoView({ block: 'nearest' });
  const late = new Promise((r) => { setTimeout(() => r(false), ms); });
  const frame = () => new Promise((r) => { requestAnimationFrame(() => r(true)); });
  const placeOf = (x) => { const r = x.getBoundingClientRect(); return `${r.left} ${r.top}`; };
  let e = null;
  let was = null;
  for (;;) {
    if (!(await Promise.race([frame(), late]))) return null;
    e = find();
    const now = e ? placeOf(e) : null;
    if (now !== null && now === was) break;
    was = now;
  }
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
  const press = async (sel, text = '') => {
    let on = 0;
    let clicks = 0;
    const from = (await f.evaluate(() => window.__pws.updates).catch(() => 0)) || 0;
    for (let i = 0; i < PRESSES; i++) {
      const at = await onPage(await f.evaluate(aim, [sel, text, STEADY_MS]).catch(() => null));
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
    await f.evaluate(() => { const b = document.getElementById('background'); if (b) b.open = false; });
    await f.evaluate(() => { if (!document.body.classList.contains('map-view')) document.querySelector('#background > summary').click(); });
    const card = '.mv-canvas .gc-card .gc-frame';
    const shown = await until(() => f.evaluate(([sel, w]) => ([...document.querySelectorAll(sel)].some((x) => x.closest('[data-key]').textContent.includes(w)) ? true : null), [card, SUB_TITLE]), 10000, 100);
    check(!!shown, 'streaming: the pill turns the page to the map view, with the running subagent\'s card');
    const r = await press(card, SUB_TITLE);
    check(r.on === PRESSES && r.updates >= PRESSES * 10, `streaming: each of ${PRESSES} presses on the running subagent's card in the map view clicks it, its words changing with each update`, r);
    await f.evaluate(() => { if (document.body.classList.contains('map-view')) document.querySelector('#background > summary').click(); });
  } finally {
    const n = await f.evaluate(stop).catch(() => 0);
    console.log(`  note  ${n} updates posted while pressing`);
    await f.evaluate(() => { const b = document.getElementById('background'); if (b) b.open = false; }).catch(() => {});
  }
}

module.exports = { run, made, start, aim, took, stop, HOLD_MS, PRESSES, TICK_MS, STEADY_MS };
