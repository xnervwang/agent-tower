// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A chat page does not shift sideways while a turn runs, for test/vscode/chat/run.js: the conversation's log and the
 * message box keep their left and right edges, and the page itself never scrolls. The page is read on every frame, from
 * the empty box before a message to a few seconds after its turn has ended, without touching the box (the message goes
 * in through the page's own form): the left and right edges of the log (#log) and of the box (#composer), what
 * document.scrollingElement reports (scrollLeft, scrollTop, scrollWidth, scrollHeight, clientWidth, clientHeight),
 * innerWidth and documentElement.clientWidth, the width the page keeps for the log's scrollbar (--sb), the width of the
 * part the log's layout queries (#middle) and the page's side room (--page-side). Each edge moves by no more than a
 * page pixel (in a zoomed-out window, where a screen pixel is larger, by no more than one screen pixel) and both
 * scroll offsets stay 0. On a frame where anything moved or the page could be scrolled, the elements that reach past
 * the page's frame (selector and box) are kept with the reading and printed, which names the cause.
 *
 * Each turn goes through the same phases: the page at rest, the message sent and the turn running with no reply yet,
 * a reply streaming in word by word, a status line coming and going (on a Claude Code page a retry the program
 * announces, which the working line shows with a note under it until the retry starts; on the others the working line
 * standing while the turn goes on), the turn ending, and the page at rest again. Then, still read on every frame, two
 * elements are put past the page's right and bottom edges, as a part that reaches past the frame for a while makes room
 * to scroll, and scrolled into view with scrollIntoView() and focus(); then they are removed. The page stays put
 * through that too: nothing past its frame makes it narrower or scrolls it. Each page is read at 393 pixels wide and at
 * the editor area's width, in a dark and in a light theme:
 *   claude-page-steady     a Claude Code page on the stand-in claude program, its turn helper/stand-in-turns/
 *                          claude-page-steady.js
 *   cx-page-steady         a Codex page on the stand-in app-server (test/fake-codex-app-server.js), its turn the one
 *                          lib/cx-composer-steady.js drives
 *   opencode-page-steady   an OpenCode page on the fake backend, its turn a played script (lib/opencode-turns.js)
 * The theme, the layout and the channel settings go back as they were, and the tab closes.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const common = require('./t3-replies-common');
const OC = require('./opencode-turns');
const { pointerAway } = require('./pointer-away');
const TURN = require('../helper/stand-in-turns/claude-page-steady');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CX_FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const CX_TURNS = path.join(__dirname, 'cx-composer-steady.js');
const EDITOR = '#workbench\\.parts\\.editor';
const CX_CHANNEL = 'Page steady stand-in';
/* The page widths read; 0 is the editor area's own width. */
const WIDTHS = Object.freeze([393, 0]);
const THEMES = Object.freeze([['Dark 2026', 'vscode-dark'], ['Light 2026', 'vscode-light']]);
/* How long the page is read in each phase: at rest before the message and after the turn, while the turn runs before
   any reply, and while the status line comes and goes. A Claude Code page's retry is announced RETRY_MS ahead and is
   under way 2 seconds after that (chat/media/retry-note.js). */
const REST_MS = 1500;
const AFTER_MS = 3000;
const RUNNING_MS = 1200;
const RETRY_MS = 1000;
const STATUS_MS = RETRY_MS + 2000 + 800;
/* The phases while pushPast()'s elements are past the frame and just after they are removed, judged separately. */
const PAST = Object.freeze(['past the frame', 'taken away']);
/* The words of a reply, and how many words each delta of an OpenCode reply brings: four at a time keeps the OpenCode
   turn's played script, which is sent as the message's words, short. */
const WORDS = 60;
const OC_WORDS = 4;

/* ---- read in the page ---- */

/*
 * Starts reading the page on every frame: a 1px probe off the page changes its width on each animation frame, and its
 * ResizeObserver, which runs after the frame's layout and before it is painted, reads the page as that frame draws it.
 * The probe is fixed in place, outside the area the page can scroll. Each reading is kept with the phase the step last
 * named (window.__pageSteady.phase). The first reading is the one the others are measured from; where a reading's
 * edges are off it by more than `tol` pixels, or the page scrolls or could scroll, what reaches past the page's frame
 * is kept with it (`over`), for the first few such readings and for each change in the area the page can scroll.
 */
function startSteady() {
  if (window.__pageSteady && window.__pageSteady.on) window.__pageSteady.on = false;
  const tol = Math.max(1, 1 / (window.devicePixelRatio || 1)) + 0.01;
  const st = { on: true, phase: 'rest', samples: [], kept: [], tol, base: null, room: '' };
  window.__pageSteady = st;
  const r2 = (v) => Math.round(v * 100) / 100;
  const nameOf = (e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${[...e.classList].slice(0, 3).map((c) => `.${c}`).join('')}`;
  const pathOf = (e) => { const out = []; for (let n = e; n && n !== document.body && out.length < 4; n = n.parentElement) out.unshift(nameOf(n)); return out.join(' > '); };
  /* Whether `s` (a computed style) keeps what is in its box from adding to the area the page can scroll. */
  const clips = (s) => s.overflowX !== 'visible' || s.overflowY !== 'visible' || /paint|strict|content/.test(s.contain);
  /* The elements whose box reaches past the page's frame and adds to the area the page can scroll: none under a box
     that clips what it holds, none placed fixed. At most 12. */
  function over() {
    const se = document.scrollingElement || document.documentElement;
    const w = se.clientWidth, h = se.clientHeight, x0 = se.scrollLeft, y0 = se.scrollTop;
    const out = [];
    const walk = (node) => {
      for (const c of node.children) {
        if (out.length >= 12) return;
        const s = getComputedStyle(c);
        if (s.display === 'none' || s.position === 'fixed') continue;
        const r = c.getBoundingClientRect();
        const right = r.right + x0, bottom = r.bottom + y0;
        if ((r.width || r.height) && (right > w + 0.5 || bottom > h + 0.5)) {
          out.push({ sel: pathOf(c), box: [r2(r.left + x0), r2(r.top + y0), r2(right), r2(bottom)], position: s.position, past: [r2(Math.max(0, right - w)), r2(Math.max(0, bottom - h))] });
        }
        if (!clips(s)) walk(c);
      }
    };
    walk(document.body);
    return out;
  }
  function read() {
    const log = document.getElementById('log'), box = document.getElementById('composer'), mid = document.getElementById('middle');
    if (!log || !box) return;
    const se = document.scrollingElement || document.documentElement;
    const l = log.getBoundingClientRect(), b = box.getBoundingClientRect();
    const sb = document.body.style.getPropertyValue('--sb') || getComputedStyle(document.body).getPropertyValue('--sb');
    const s = { at: Math.round(performance.now()), phase: st.phase, status: document.body.dataset.status || '',
      logL: r2(l.left), logR: r2(l.right), boxL: r2(b.left), boxR: r2(b.right),
      sl: r2(se.scrollLeft), st: r2(se.scrollTop), sw: se.scrollWidth, sh: se.scrollHeight, cw: se.clientWidth, ch: se.clientHeight,
      iw: innerWidth, dw: document.documentElement.clientWidth, bsl: document.body.scrollLeft, bst: document.body.scrollTop,
      sb: sb.trim(), mid: mid ? r2(mid.getBoundingClientRect().width) : 0, side: getComputedStyle(log).getPropertyValue('--page-side').trim() };
    st.samples.push(s);
    if (st.samples.length > 30000) st.samples.splice(0, 15000);
    if (!st.base) st.base = s;
    const off = ['logL', 'logR', 'boxL', 'boxR'].some((k) => Math.abs(s[k] - st.base[k]) > tol);
    const scrolls = s.sl || s.st || s.bsl || s.bst;
    const room = `${s.sw}x${s.sh}/${s.cw}x${s.ch}`;
    const could = s.sw > s.cw || s.sh > s.ch;
    if (((off || scrolls || could) && st.kept.filter((k) => k.why !== 'room').length < 8) || (room !== st.room && st.kept.length < 24)) {
      st.kept.push({ why: off || scrolls ? 'moved' : could ? 'could scroll' : 'room', ...s, over: over() });
    }
    st.room = room;
  }
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:fixed;left:-20px;top:0;width:1px;height:1px;pointer-events:none;visibility:hidden';
  document.body.append(probe);
  const ro = new ResizeObserver(() => { if (st.on) read(); });
  ro.observe(probe);
  let w = 1;
  const tick = () => {
    if (!st.on) { ro.disconnect(); probe.remove(); return; }
    w = 3 - w;
    probe.style.width = `${w}px`;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return true;
}
/* Sets the phase the next readings belong to; returns how many readings were kept so far, -1 when none are taken. */
function phaseIs(name) {
  const st = window.__pageSteady;
  if (!st || !st.on) return -1;
  st.phase = name;
  return st.samples.length;
}
/* Stops reading and returns the readings, the ones kept with what reached past the frame, and the tolerance. */
function stopSteady() {
  const st = window.__pageSteady;
  if (!st) return null;
  st.on = false;
  return { samples: st.samples, kept: st.kept, tol: st.tol };
}
/* Sends `words` through the page's own form, as Enter in the box sends them, without moving the focus or the pointer. */
function sendThroughForm(words) {
  const input = document.getElementById('input'), form = document.getElementById('composer');
  if (!input || !form) return false;
  input.value = words;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  form.requestSubmit();
  return true;
}
/*
 * Puts two elements past the page's frame where a part of the page could put one: one beside the message box's dock
 * reaching past the page's right edge, one under the page's bottom edge, and asks the page to bring each into view, as
 * scrollIntoView() and a focus() without preventScroll do; the first takes the focus. Any part that reaches past the
 * frame for a while (a row of buttons wider than the box, a list or a note placed past the edge) has the same effect.
 */
function pushPast() {
  const dock = document.getElementById('dock') || document.body;
  const side = document.createElement('div');
  side.className = 'steady-past';
  side.tabIndex = -1;
  side.style.cssText = 'position:absolute;left:calc(100% + 40px);top:0;width:60px;height:20px';
  dock.append(side);
  const below = document.createElement('div');
  below.className = 'steady-past';
  below.style.cssText = 'position:absolute;left:0;top:calc(100% + 30px);width:20px;height:20px';
  document.body.append(below);
  side.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  below.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  side.focus();
  return true;
}
/* Takes pushPast()'s elements away again. */
function takePast() {
  for (const e of document.querySelectorAll('.steady-past')) e.remove();
  return true;
}
/* Whether the log and the box have stood still for `n` frames running, the box empty: the page has settled. */
function settled(n) {
  return new Promise((resolve) => {
    let last = '', same = 0, frames = 0;
    const tick = () => {
      const l = document.getElementById('log').getBoundingClientRect(), b = document.getElementById('composer').getBoundingClientRect();
      const key = [l.left, l.right, b.left, b.right, b.top, innerWidth].map((v) => Math.round(v * 10)).join(',');
      same = key === last ? same + 1 : 0;
      last = key;
      if (same >= n && !document.getElementById('input').value) { resolve(true); return; }
      if (++frames > 600) { resolve(false); return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/* ---- judged here ---- */

const r2 = (v) => Math.round(v * 100) / 100;

/* The readings `got` summed up: how far each edge moved from the first reading, the most each scroll offset reached,
   how far at most the area the page can scroll reached past its frame, the values --sb, --page-side, #middle's width
   and the page's frame took, and the readings per phase. */
function summary(got, keep = () => true) {
  const base = got.samples[0] || {};
  const xs = got.samples.filter(keep);
  const most = (k) => (xs.length ? r2(Math.max(...xs.map((s) => Math.abs(s[k] - base[k])))) : null);
  const top = (k) => (xs.length ? Math.max(...xs.map((s) => Math.abs(s[k]))) : null);
  const set = (f) => [...new Set(xs.map(f))];
  const phases = {};
  for (const s of xs) (phases[s.phase] = phases[s.phase] || []).push(s);
  return {
    frames: xs.length, tol: got.tol, base,
    moved: { logL: most('logL'), logR: most('logR'), boxL: most('boxL'), boxR: most('boxR') },
    scrolled: { left: top('sl'), top: top('st'), bodyLeft: top('bsl'), bodyTop: top('bst') },
    past: { x: xs.length ? Math.max(...xs.map((s) => s.sw - s.cw)) : null, y: xs.length ? Math.max(...xs.map((s) => s.sh - s.ch)) : null },
    widths: { inner: set((s) => s.iw), doc: set((s) => s.dw), sb: set((s) => s.sb), side: set((s) => s.side), middle: set((s) => s.mid) },
    phases: Object.fromEntries(Object.entries(phases).map(([p, v]) => [p, v.length])),
    kept: got.kept.filter(keep),
  };
}
/* Checks the readings `got` of a turn on page `label` against the first one, using only the readings `keep` accepts,
   and prints the notes. */
function judge(check, label, got, keep) {
  const sm = summary(got, keep);
  const tol = sm.tol;
  const m = sm.moved, sc = sm.scrolled;
  console.log(`  note  ${label}: ${sm.frames} frames (${JSON.stringify(sm.phases)}); from the first, the log's left edge moved ${m.logL}px and its right ${m.logR}px, the box's left ${m.boxL}px and its right ${m.boxR}px; the page scrolled ${sc.left}px sideways and ${sc.top}px down; the area it can scroll reached past its frame by ${sm.past.x}px sideways and ${sm.past.y}px down`);
  console.log(`  note  ${label}: innerWidth ${JSON.stringify(sm.widths.inner)}, documentElement.clientWidth ${JSON.stringify(sm.widths.doc)}, --sb ${JSON.stringify(sm.widths.sb)}, --page-side ${JSON.stringify(sm.widths.side)}, #middle ${JSON.stringify(sm.widths.middle)}; first reading ${JSON.stringify(sm.base)}`);
  for (const k of sm.kept.slice(0, 12)) {
    const { over, ...s } = k;
    console.log(`  note  ${label}: ${k.why} at ${s.at}ms (${s.phase}, ${s.status}): ${JSON.stringify(s)}; past the frame: ${over.length ? JSON.stringify(over) : 'nothing'}`);
  }
  const edges = Math.max(m.logL, m.logR, m.boxL, m.boxR);
  check(sm.frames > 0 && edges <= tol, `${label}: the log's and the message box's left and right edges stay put from before the message until a while after the turn (the most one moved: ${edges}px)`,
    { moved: m, tol, kept: sm.kept.filter((k) => k.why === 'moved').slice(0, 4) });
  check(sm.frames > 0 && !sc.left && !sc.top && !sc.bodyLeft && !sc.bodyTop, `${label}: and the page itself never scrolls (it scrolled ${sc.left}px sideways, ${sc.top}px down)`,
    { scrolled: sc, past: sm.past, kept: sm.kept.slice(0, 4) });
  return sm;
}

/* ---- the steps ---- */

/*
 * What each step shares: for each theme and width it lays the page out, waits for it to settle, reads it through one
 * turn that `turn(k, phase, f)` plays, and judges the readings. In `turn`, k counts the turns, f is the page's frame,
 * and phase(name, ms, shows) names the readings that follow and waits `ms`, after the log shows the words `shows` if
 * they are given. `d` is the page's driver: { f() returns the page's frame now, again() finds the page again, turn,
 * shot(label) takes the step's picture on the first page read }.
 */
async function eachPage(t, d, name) {
  const { page, call, check, until, sleep } = t;
  const setTheme = (theme) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', theme);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const single = () => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  const area = await page.evaluate((sel) => { const e = document.querySelector(sel); return e ? e.getBoundingClientRect().width : 0; }, EDITOR).catch(() => 0);
  /* Makes the page `want` pixels wide (0: the editor area's own width) by sizing its conversation's editor group beside
     an empty one, reading the page's own width once each layout is done: the same width in four reads in a row, two
     frames apart each. The width it got, or 0. */
  const widthTo = async (want) => {
    const width = async () => {
      let last = -1, same = 0;
      const w = await until(async () => {
        const f = d.f();
        const x = f ? await f.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(innerWidth))))).catch(() => 0) : 0;
        same = x > 0 && x === last ? same + 1 : 0;
        last = x;
        return same >= 3 ? x : null;
      }, 8000, 100);
      return w || 0;
    };
    if (!want) {
      await single();
      await d.again();
      return (await until(() => d.f().evaluate((a) => (innerWidth >= a - 40 ? innerWidth : null), area).catch(() => null), 8000)) || 0;
    }
    let share = area > 0 ? Math.min(0.85, Math.max(0.1, want / area)) : 0.45;
    let w = 0;
    for (let i = 0; i < 6; i++) {
      await layout(share);
      await d.again();
      w = await width();
      if (w && Math.abs(w - want) <= 2) break;
      if (w) share = Math.min(0.85, Math.max(0.05, share * want / w));
    }
    return w;
  };
  let k = 0, shotTaken = false;
  for (const [theme, kind] of THEMES) {
    await setTheme(theme);
    await d.again();
    const themed = await until(() => d.f().evaluate((c) => (document.body.classList.contains(c) ? true : null), kind).catch(() => null), 15000);
    if (!check(!!themed, `${name}: the page takes ${theme}`)) continue;
    for (const want of WIDTHS) {
      const w = await widthTo(want);
      await d.again();
      const label = `${name}, ${theme}, ${want ? `${want}px` : `the editor area's width (${w}px)`}`;
      if (!check(!!w && (!want || Math.abs(w - want) <= 3), `${label}: the page has the width asked for`, w)) continue;
      await pointerAway(page, d.f(), until);
      check(!!(await d.f().evaluate(settled, 20).catch(() => false)), `${label}: the page has settled before the message`);
      k++;
      await d.f().evaluate(startSteady);
      const phases = [];
      const phase = async (p, ms = 0, shows = '') => {
        const f = d.f();
        if ((await f.evaluate(phaseIs, p).catch(() => -1)) < 0) return false;
        const from = Date.now();
        const ok = !shows || !!(await until(() => f.evaluate((x) => (document.getElementById('log').textContent.includes(x) ? true : null), shows).catch(() => null), 20000));
        const left = ms - (Date.now() - from);
        if (left > 0) await sleep(left);
        phases.push([p, ok]);
        return ok;
      };
      await phase('rest', REST_MS);
      const played = await d.turn(k, phase);
      await phase('after', AFTER_MS);
      if (!shotTaken && played) { shotTaken = true; await d.shot(label); }
      await d.f().evaluate(phaseIs, PAST[0]);
      const pushed = await d.f().evaluate(pushPast).catch(() => false);
      await sleep(700);
      await d.f().evaluate(phaseIs, PAST[1]);
      await d.f().evaluate(takePast).catch(() => {});
      await sleep(500);
      const got = await d.f().evaluate(stopSteady).catch(() => null);
      check(played && phases.every(([, ok]) => ok), `${label}: the turn goes through its phases (at rest, running, a reply streaming, the status line, ended, at rest again)`, phases);
      if (!check(!!got && got.samples.length > 0, `${label}: the page was read on every frame`)) continue;
      judge(check, label, got, (s) => !PAST.includes(s.phase));
      check(pushed, `${label}: two elements are put past the page's right and bottom edges and brought into view`);
      judge(check, `${label}, with elements pushed past its right and bottom edges`, got, (s) => PAST.includes(s.phase));
    }
  }
}

/* Puts the theme back to `was` and the editor area back to a single group. */
async function putBack(call, was) {
  await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', was).catch(() => {});
  await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
}
const themeNow = (call) => call('const i = vscode.workspace.getConfiguration("workbench").inspect("colorTheme"); return i ? i.globalValue : undefined;').catch(() => undefined);
/* Waits for page `f()` to show turn status `test` ('busy' or 'idle'); true once it does. */
const statusIs = (until, f, test, ms = 20000) => until(() => f().evaluate((x) => {
  const s = document.body.dataset.status || '';
  return (x === 'idle' ? s === 'idle' : !!s && s !== 'idle') ? true : null;
}, test).catch(() => null), ms).then((x) => !!x);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-steady-'));
  const ctl = path.join(dir, 'turn.txt');
  fs.writeFileSync(ctl, '');
  const say = (line) => fs.appendFileSync(ctl, `${line}\n`);
  const was = await themeNow(call);
  const c = await common.open(t, 'claude-page-steady', { CLAUDE_PAGE_STEADY: ctl });
  if (!c) return;
  try {
    await c.send('Reply with the single word READY');
    check(!!(await c.ended('READY', 30000)), 'claude-page-steady: a first turn runs and ends');
    const d = {
      f: () => c.f,
      again: () => c.again(),
      async turn(k, phase) {
        const id = `m${k}`;
        await c.f.evaluate(phaseIs, 'sending');
        if (!(await c.f.evaluate(sendThroughForm, `[turn:claude-page-steady] Hold steady, turn ${k}`).catch(() => false))) return false;
        if (!(await statusIs(until, () => c.f, 'busy'))) return false;
        await phase('running', RUNNING_MS);
        say(`stream ${id} ${WORDS}`);
        await phase('streaming', 300, TURN.wordOf(id, WORDS - 1, WORDS));
        say(`retry ${RETRY_MS}`);
        await phase('status', STATUS_MS, 'Retrying');
        say('end');
        await phase('ending');
        return statusIs(until, () => c.f, 'idle');
      },
      shot: (label) => shot('claude-page-steady-01', { features: ['page-steady'], part: EDITOR,
        expect: `A Claude Code chat tab (${label}) after a turn: your message "Hold steady, turn 1", then the reply's rows of words such as "word0 word1", ending with "done-m1.", and the empty message box under them; the log and the box start at the page's left margin and nothing is cut off at the page's right edge.` }),
    };
    await eachPage(t, d, 'claude-page-steady');
  } finally {
    await c.close();
    await putBack(call, was);
  }
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function runCodex(t) {
  const { call, check, shot, until, sleep, frameWith } = t;
  const { setting } = require('./window').helpers(call);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-page-steady-'));
  const ctl = path.join(dir, 'turn.txt');
  fs.writeFileSync(ctl, '');
  const say = (line) => fs.appendFileSync(ctl, `${line}\n`);
  const was = await themeNow(call);
  let f = null;
  const find = async () => {
    const x = await until(async () => {
      const fr = await frameWith(t.page, 'body[data-agent="Codex"] #input', 30000);
      return fr && (await fr.evaluate(() => !!document.body.dataset.status).catch(() => false)) ? fr : null;
    }, 30000);
    if (x) f = x;
    return f;
  };
  try {
    await setting('agentTower.chat.codex.channels', [{ name: CX_CHANNEL, program: process.execPath, args: [CX_FAKE],
      env: { FAKE_CODEX_EXTRA: CX_TURNS, FAKE_CODEX_STEADY: ctl } }]);
    await sleep(500);
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
    if (!check(!!(await find()), 'cx-page-steady: a Codex page opens through the stand-in channel')) return;
    /* One short turn first: a new conversation's first message starts its thread and loads the page again. */
    await f.evaluate(sendThroughForm, 'Hold steady, first');
    await until(async () => ((await find()) && (await statusIs(until, () => f, 'busy', 2000)) ? true : null), 30000);
    await sleep(300);
    say('end');
    await find();
    check(await statusIs(until, () => f, 'idle', 30000), 'cx-page-steady: a first turn runs and ends');
    const d = {
      f: () => f,
      again: find,
      async turn(k, phase) {
        const id = `m${k}`;
        await f.evaluate(phaseIs, 'sending');
        if (!(await f.evaluate(sendThroughForm, `Hold steady, turn ${k}`).catch(() => false))) return false;
        if (!(await statusIs(until, () => f, 'busy'))) return false;
        await phase('running', RUNNING_MS);
        say(`stream ${id} ${WORDS}`);
        await phase('streaming', 300, `done-${id}.`);
        say(`cmd c${k}`);
        await phase('status', 1500, 'npm test');
        say(`cmdend c${k}`);
        say('end');
        await phase('ending');
        return statusIs(until, () => f, 'idle');
      },
      shot: (label) => shot('cx-page-steady-01', { features: ['page-steady'], part: EDITOR,
        expect: `A Codex chat tab (${label}) after a turn: your message "Hold steady, turn 1", the reply's rows of words such as "word0 word1" ending with "done-m1.", a finished command row for "npm test", and the empty message box under them; nothing is cut off at the page's right edge.` }),
    };
    await eachPage(t, d, 'cx-page-steady');
  } finally {
    await putBack(call, was);
    await call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => {});
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
  }
}

/* t: { page, call, check, shot, until, sleep } */
async function runOpenCode(t) {
  const { call, check, shot, until } = t;
  const was = await themeNow(call);
  const c = await OC.open(t);
  if (!c) return;
  try {
    const d = {
      f: () => c.f,
      again: () => c.again(),
      async turn(k, phase) {
        const id = `o${k}`;
        /* The turn waits before its reply, streams it OC_WORDS words at a time and waits again before it ends. */
        const words = Array.from({ length: WORDS }, (_, i) => TURN.wordOf(id, i, WORDS));
        const steps = [{ wait: RUNNING_MS + 300 }];
        for (let i = 0; i < WORDS; i += OC_WORDS) steps.push({ type: 'text', delta: words.slice(i, i + OC_WORDS).join('') }, { wait: TURN.DELTA_MS * OC_WORDS });
        steps.push({ wait: 2500 });
        await c.f.evaluate(phaseIs, 'sending');
        if (!(await c.f.evaluate(sendThroughForm, `Hold steady, turn ${k}\nPlay: ${JSON.stringify(steps)}`).catch(() => false))) return false;
        if (!(await statusIs(until, () => c.f, 'busy'))) return false;
        await phase('running', RUNNING_MS);
        await phase('streaming', 300, TURN.wordOf(id, WORDS - 1, WORDS));
        await phase('status', 1500);
        await phase('ending');
        return statusIs(until, () => c.f, 'idle');
      },
      shot: (label) => shot('opencode-page-steady-01', { features: ['page-steady'], part: EDITOR,
        expect: `An OpenCode chat tab (${label}) after a turn: your message "Hold steady, turn 1", the reply's rows of words such as "word0 word1" ending with "done-o1.", and the empty message box under them; nothing is cut off at the page's right edge.` }),
    };
    await eachPage(t, d, 'opencode-page-steady');
  } finally {
    await c.close();
    await putBack(call, was);
  }
}

module.exports = { run, runCodex, runOpenCode, summary, judge, startSteady, stopSteady, phaseIs, sendThroughForm, pushPast, takePast, WIDTHS, THEMES, PAST };
