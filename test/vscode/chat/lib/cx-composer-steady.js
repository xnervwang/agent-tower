// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The message box of a Codex conversation holds still while a turn runs, for test/vscode/chat/run.js, against the
 * stand-in app-server (test/fake-codex-app-server.js, with this file answering for the turns it drives) as the first
 * Codex channel. The step drives each turn a phase at a time through a file the stand-in reads (handle() below): the
 * turn starts, its thinking comes in, its reply streams in word by word, a command runs and ends, a command Codex
 * runs through its unified exec runs and ends (while it runs the agent map's pill says "1 terminal"), the plan and the
 * share of the context window in use change, and the turn ends. On pages 262, 393 and 541 pixels wide and as wide as
 * the editor area, and 4 pixels wider than the narrowest page whose row under the box is on one line (where a part that
 * comes into the row finds no room), in a dark and in a light theme, the page is read on every frame from the empty box
 * before the message to a while after the turn has ended, without touching the box: the box's bottom edge and the top
 * of its row of buttons each move by no more than a screen pixel (a page pixel, or one screen pixel of a zoomed
 * window), and no room opens in the box under the send button's line or under the box; on the page as wide as the
 * editor area, where the row has room for it, the agent map's pill says "1 terminal" while that command runs. The box grows only as the user types, attaches or widens the
 * page; nothing else the turn shows is to make it taller or shorter. The theme, the layout and the channel setting go
 * back as they were, and the tab closes.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const EDITOR = '#workbench\\.parts\\.editor';
const CHANNEL = 'Steady box stand-in';
const QUIET = 'agentTower.notifications.waiting';
/* The page widths read; 0 is the editor area's own width, and 'edge' a little more than the narrowest page over the
   narrow box whose row fits on one line, where any part that comes into the row has no room left (edgeAt). */
const WIDTHS = [262, 393, 541, 0, 'edge'];
/* The pixels the 'edge' page has over that narrowest one: room for the context ring's share to grow by a digit's
   fraction, none for a part more. */
const EDGE_SLACK = 4;
const THEMES = Object.freeze([['Dark 2026', 'vscode-dark'], ['Light 2026', 'vscode-light']]);
/* The words of a message whose turn the step drives. */
const WORD = 'Hold steady';
/* The frames read in a phase before the step goes on to the next. */
const FRAMES = 30;

/* ---- the stand-in's side ---- */

/*
 * The turn of a message that starts with WORD: it starts and stays in progress, and does what each line the step adds
 * to the file FAKE_CODEX_STEADY names says, one line at a time, in order:
 *   think <id>          a thinking item, its summary and its end
 *   stream <id> <n>     a reply item whose words come in as n deltas, 40ms apart, then its end
 *   cmd <id>            a command starts and runs
 *   cmdend <id>         that command ends
 *   exec <id>           a command starts through Codex's unified exec and runs, which the page counts among the
 *                       turn's terminals (src/engines/codex/conversation.js runningInTurn)
 *   execend <id>        that command ends
 *   plan <n>            the plan, with step n in progress
 *   usage <tokens>      the thread's tokens in use, of a 400000-token window
 *   end                 the turn ends
 * The lines in the file when the turn starts are an earlier turn's.
 */
function handle(method, params, fake) {
  if (method === 'thread/list') {
    fake.reply({ data: [], nextCursor: null });
    return true;
  }
  if (method !== 'turn/start') return false;
  const text = ((params.input || []).find((c) => c && c.type === 'text') || {}).text || '';
  if (!text.startsWith(WORD)) return false;
  const file = process.env.FAKE_CODEX_STEADY || '';
  const threadId = params.threadId;
  const turnId = `turn-steady-${fake.uuid()}`;
  fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  const n = (m, p) => fake.send({ method: m, params: { threadId, turnId, ...p } });
  const lines = () => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean); } catch (_) { return []; } };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const cmd = (id, unified) => ({ type: 'commandExecution', id, command: unified ? 'npm run build' : 'npm test', cwd: '/w', status: 'inProgress',
    commandActions: [{ type: 'unknown', command: unified ? 'npm run build' : 'npm test' }], aggregatedOutput: null, exitCode: null, durationMs: null,
    processId: unified ? '5300' : '5200', source: unified ? 'unifiedExecStartup' : 'agent' });
  const PLAN = ['Read the parser', 'Fix the totals', 'Run the tests'];
  async function act(line) {
    const [what, a, b] = line.split(' ');
    if (what === 'think') {
      n('item/started', { item: { type: 'reasoning', id: a, summary: [], content: [] }, startedAtMs: Date.now() });
      n('item/reasoning/summaryPartAdded', { itemId: a, summaryIndex: 0 });
      n('item/reasoning/summaryTextDelta', { itemId: a, delta: 'Reading how the totals are rounded', summaryIndex: 0 });
      await wait(200);
      n('item/completed', { item: { type: 'reasoning', id: a, summary: ['Reading how the totals are rounded'], content: [] }, completedAtMs: Date.now() });
    } else if (what === 'stream') {
      const count = Number(b) || 20;
      const words = [];
      n('item/started', { item: { type: 'agentMessage', id: a, text: '' }, startedAtMs: Date.now() });
      for (let i = 0; i < count; i++) {
        const w = i === count - 1 ? `done-${a}.` : `word${i}${i % 9 === 8 ? '\n\n' : ' '}`;
        words.push(w);
        n('item/agentMessage/delta', { itemId: a, delta: w });
        await wait(40);
      }
      n('item/completed', { item: { type: 'agentMessage', id: a, text: words.join('') }, completedAtMs: Date.now() });
    } else if (what === 'cmd') {
      n('item/started', { item: cmd(a), startedAtMs: Date.now() });
    } else if (what === 'cmdend') {
      n('item/completed', { item: { ...cmd(a), status: 'completed', aggregatedOutput: 'ok\n', exitCode: 0, durationMs: 900 }, completedAtMs: Date.now() });
    } else if (what === 'exec') {
      n('item/started', { item: cmd(a, true), startedAtMs: Date.now() });
    } else if (what === 'execend') {
      n('item/completed', { item: { ...cmd(a, true), status: 'completed', aggregatedOutput: 'built\n', exitCode: 0, durationMs: 1500 }, completedAtMs: Date.now() });
    } else if (what === 'plan') {
      const at = Number(a) || 0;
      n('turn/plan/updated', { explanation: null, plan: PLAN.map((step, i) => ({ step, status: i < at ? 'completed' : i === at ? 'inProgress' : 'pending' })) });
    } else if (what === 'usage') {
      const t = Number(a) || 0;
      const u = { totalTokens: t, inputTokens: t - 100, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 100, reasoningOutputTokens: 0 };
      n('thread/tokenUsage/updated', { tokenUsage: { total: u, last: u, modelContextWindow: 400000 } });
    } else if (what === 'end') {
      n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    }
  }
  let done = lines().length, busy = false;
  setImmediate(() => n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } }));
  const timer = setInterval(() => {
    if (busy) return;
    const all = lines();
    if (all.length <= done) return;
    const line = all[done++];
    busy = true;
    act(line).catch(() => {}).then(() => {
      busy = false;
      if (line === 'end') clearInterval(timer);
    });
  }, 25);
  return true;
}

/* ---- read in the page ---- */

/*
 * Starts reading the page on every frame: a 1px probe off the page changes its width on each animation frame, and
 * its ResizeObserver, which runs after the frame's layout and before it is painted, reads the box as that frame draws
 * it, whatever the page's own scripts did on that frame. Each reading is kept with the phase the step last named
 * (window.__cxSteady.phase); where what makes the row and the box changes from one frame to the next (which parts are
 * shown and how wide, the row's and the box's marks, the box's own height and placeholder, what is over the box), the
 * change is kept too.
 */
function startReading() {
  if (window.__cxSteady && window.__cxSteady.on) window.__cxSteady.on = false;
  const st = { on: true, phase: 'idle', samples: [], changes: [], last: null };
  window.__cxSteady = st;
  const $ = (id) => document.getElementById(id);
  const r1 = (v) => Math.round(v * 100) / 100;
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
  const nameOf = (e) => e.id || [...e.classList].slice(0, 2).join('.') || e.tagName.toLowerCase();
  const marks = (e) => (e ? Object.entries(e.dataset).map(([k, v]) => (v ? `${k}=${v}` : k)).sort().join(' ') : '');
  function shape() {
    const tools = $('tools'), composer = $('composer'), input = $('input'), dock = $('dock'), bottom = $('bottom');
    const parts = {};
    for (const e of tools.children) if (shown(e)) { const b = e.getBoundingClientRect(); parts[nameOf(e)] = `${r1(b.width)}x${r1(b.height)}@${r1(b.top - tools.getBoundingClientRect().top)}`; }
    const over = {};
    for (const e of dock.children) if (e !== composer && shown(e)) over[nameOf(e)] = r1(e.getBoundingClientRect().height);
    for (const e of bottom.children) if (e !== dock && shown(e)) over[`bottom>${nameOf(e)}`] = r1(e.getBoundingClientRect().height);
    return { tools: marks(tools), composer: marks(composer), input: `${r1(input.getBoundingClientRect().height)} "${input.placeholder}"`,
      hint: (() => { const h = composer.querySelector('.cx-input-hint'); return shown(h) ? r1(h.getBoundingClientRect().height) : 0; })(),
      parts: JSON.stringify(parts), over: JSON.stringify(over) };
  }
  function read() {
    const composer = $('composer'), tools = $('tools'), bottom = $('bottom');
    if (!composer || !tools || !bottom) return;
    const c = composer.getBoundingClientRect(), t = tools.getBoundingClientRect(), b = bottom.getBoundingClientRect();
    const cs = getComputedStyle(composer);
    const inner = c.bottom - (parseFloat(cs.borderBottomWidth) || 0) - (parseFloat(cs.paddingBottom) || 0);
    /* The buttons' line is the send button's: what is under it inside the box is room the row gives nothing else. */
    const g = composer.querySelector('#tools .send-group');
    const line = g && shown(g) ? g.getBoundingClientRect().bottom : t.bottom;
    /* The agent map's pill's words where it shows in the row. */
    const bg = $('background');
    const pill = shown(bg) && !bg.classList.contains('solo') ? bg.querySelector('summary').textContent : '';
    const s = { at: Math.round(performance.now()), phase: st.phase, status: document.body.dataset.status || '', boxBottom: r1(c.bottom), boxHeight: r1(c.height),
      rowTop: r1(t.top), rowHeight: r1(t.height), footHeight: r1(b.height), under: r1(inner - line), below: r1(innerHeight - c.bottom), width: innerWidth, pill };
    st.samples.push(s);
    if (st.samples.length > 20000) st.samples.splice(0, 10000);
    const now = shape();
    if (st.last) {
      const diff = {};
      for (const k of Object.keys(now)) if (now[k] !== st.last[k]) diff[k] = [st.last[k], now[k]];
      if (Object.keys(diff).length && st.changes.length < 400) st.changes.push({ at: s.at, phase: st.phase, status: s.status, boxBottom: s.boxBottom, rowTop: s.rowTop, boxHeight: s.boxHeight, diff });
    }
    st.last = now;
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
/* Names the phase the readings from now on belong to; returns how many readings were kept so far. */
function phaseIs(name) {
  const st = window.__cxSteady;
  if (!st) return -1;
  st.phase = name;
  return st.samples.length;
}
/* How many readings phase `name` has. */
function framesOf(name) {
  const st = window.__cxSteady;
  return st ? st.samples.filter((s) => s.phase === name).length : -1;
}
/*
 * The narrowest page width from `lo` to `hi` pixels at which the row under the box, wider than the narrow box, is on one
 * line (codex-chrome.js rowLayout: no data-cx-line), the page made that wide as the window test of the goal pill makes it
 * (documentElement's width), each width read once the row has been fitted to it; null where the row is on one line at
 * `lo` or not at `hi`. The page is left `slack` pixels wider than that.
 */
async function edgeAt([lo, hi, slack]) {
  const html = document.documentElement, tools = document.getElementById('tools');
  const frames = (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
  const one = async (w) => {
    html.style.width = `${w}px`;
    html.style.overflowX = 'hidden';
    await frames(4);
    return getComputedStyle(tools, '::before').content === 'none' && tools.dataset.cxLine === undefined;
  };
  if (!(await one(hi)) || (await one(lo))) { html.style.width = ''; html.style.overflowX = ''; return null; }
  let a = lo, b = hi;
  while (b - a > 1) { const m = Math.floor((a + b) / 2); if (await one(m)) b = m; else a = m; }
  await one(b + slack);
  return b;
}
/* The page back to the window's width. */
function edgeOff() {
  document.documentElement.style.width = '';
  document.documentElement.style.overflowX = '';
  return true;
}
/* Stops reading and gives the readings, and the changes, with the screen pixel. */
function stopReading() {
  const st = window.__cxSteady;
  if (!st) return null;
  st.on = false;
  return { samples: st.samples, changes: st.changes, px: 1 / (window.devicePixelRatio || 1) };
}
/* Whether the box and its row have stood still for `n` frames running, its input empty: the page has settled. */
function settled(n) {
  return new Promise((resolve) => {
    let last = '', same = 0, frames = 0;
    const tick = () => {
      const c = document.getElementById('composer').getBoundingClientRect(), t = document.getElementById('tools').getBoundingClientRect();
      const key = [c.top, c.bottom, t.top, t.bottom, innerWidth].map((v) => Math.round(v * 10)).join(',');
      same = key === last ? same + 1 : 0;
      last = key;
      if (same >= n && !document.getElementById('input').value) { resolve(true); return; }
      if (++frames > 600) { resolve(false); return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/* What the readings of a turn say, the typing of its message left out: for the box's bottom edge, the row's top, the box's
   height and the foot's, each as least and most; the most room under the send button's line and under the box, against what
   the empty box had before the message; and per phase the same, for the notes. */
function summary(got) {
  const all = got.samples.filter((s) => s.phase !== 'typing');
  const span = (xs, k) => (xs.length ? { min: Math.min(...xs.map((s) => s[k])), max: Math.max(...xs.map((s) => s[k])) } : null);
  const of = (xs) => ({ frames: xs.length, boxBottom: span(xs, 'boxBottom'), rowTop: span(xs, 'rowTop'), boxHeight: span(xs, 'boxHeight'), footHeight: span(xs, 'footHeight'),
    under: span(xs, 'under'), below: span(xs, 'below') });
  const phases = {};
  for (const s of all) (phases[s.phase] = phases[s.phase] || []).push(s);
  const idle = phases.idle || [];
  const base = idle.length ? { under: Math.min(...idle.map((s) => s.under)), below: Math.min(...idle.map((s) => s.below)) } : null;
  const terminal = phases.terminal || [];
  return { all: of(all), base, phases: Object.fromEntries(Object.entries(phases).map(([k, v]) => [k, of(v)])), px: got.px,
    moved: got.changes.filter((c) => c.phase !== 'typing'), pill: { frames: terminal.length, shown: terminal.filter((x) => !!x.pill).length, words: [...new Set(terminal.map((x) => x.pill))] } };
}
const move = (sp) => (sp ? Math.round((sp.max - sp.min) * 100) / 100 : null);

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const { setting } = require('./window').helpers(call);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-steady-'));
  const ctl = path.join(dir, 'turn.txt');
  fs.writeFileSync(ctl, '');
  const say = (line) => fs.appendFileSync(ctl, `${line}\n`);
  const frame = () => until(async () => {
    const f = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
    if (!f) return null;
    return (await f.evaluate(() => !!document.body.dataset.status).catch(() => false)) ? f : null;
  }, 30000);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const setTheme = (name) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const themeWas = await call('const i = vscode.workspace.getConfiguration("workbench").inspect("colorTheme"); return i ? i.globalValue : undefined;').catch(() => undefined);
  let chat = null, k = 0;
  await setting(QUIET, false).catch(() => {});
  try {
    await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE], env: { FAKE_CODEX_EXTRA: __filename, FAKE_CODEX_STEADY: ctl } }]);
    await sleep(500);
    await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
    await sleep(1000);
    chat = await frame();
    if (!check(!!chat, 'a Codex page opens through the stand-in channel, for its message box while turns run')) return;
    /* A first turn, ended at once: the first message of a new conversation starts its thread and loads the page again. */
    const sendWait = async (words) => {
      await chat.fill('#input', words);
      await chat.press('#input', 'Enter');
      const f = await until(async () => {
        const x = await frame();
        return x && (await x.evaluate(() => document.body.dataset.status !== 'idle' && !document.getElementById('input').value).catch(() => false)) ? x : null;
      }, 30000);
      if (f) chat = f;
      return !!f;
    };
    const idleWait = async () => {
      const f = await until(async () => {
        const x = await frame();
        return x && (await x.evaluate(() => document.body.dataset.status === 'idle').catch(() => false)) ? x : null;
      }, 30000);
      if (f) chat = f;
      return !!f;
    };
    if (!check(await sendWait(`${WORD}, first`), 'a first message starts a turn the step drives')) return;
    await sleep(300);
    /* A share of the window in use from the start, which the turns raise a little at a time, as a conversation's
       share grows: two digits all along. */
    say('usage 120000');
    say('end');
    if (!check(await idleWait(), 'and that turn ends when the step ends it')) return;
    const all = await page.evaluate((sel) => { const e = document.querySelector(sel); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    /* The page `want` pixels wide (0: the editor area's own width), its conversation's group made that wide with an
       empty group beside it. */
    const widthTo = async (want) => {
      if (!want) {
        await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
        chat = (await frame()) || chat;
        return until(() => chat.evaluate((a) => (innerWidth >= a - 40 ? innerWidth : null), all).catch(() => null), 8000);
      }
      let share = all > 0 ? Math.min(0.85, Math.max(0.1, want / all)) : 0.45;
      let w = 0;
      for (let i = 0; i < 5; i++) {
        await layout(share);
        chat = (await frame()) || chat;
        w = await until(() => chat.evaluate(() => (innerWidth > 0 ? innerWidth : null)).catch(() => null), 5000);
        if (w && Math.abs(w - want) <= 2) break;
        if (w) share = Math.min(0.85, Math.max(0.05, share * want / w));
      }
      return w && Math.abs(w - want) <= 3 ? w : null;
    };
    /* Reads `n` frames of phase `name`, once the log has the words `shows` where it names any, within 20s. False where
       the words do not come or the page stopped being read (a page loaded again). */
    const phase = async (name, shows = '', n = FRAMES) => {
      if ((await chat.evaluate(phaseIs, name).catch(() => -1)) < 0) return false;
      const ok = !shows || !!(await until(() => chat.evaluate((w) => (document.getElementById('log').textContent.includes(w) ? true : null), shows).catch(() => null), 20000));
      const got = await until(() => chat.evaluate(framesOf, name).then((c) => (c >= n ? c : null)).catch(() => null), Math.max(5000, n * 200));
      return ok && !!got;
    };
    for (const [theme, kind] of THEMES) {
      await setTheme(theme);
      chat = (await frame()) || chat;
      const themed = await until(() => chat.evaluate((c) => (document.body.classList.contains(c) ? true : null), kind).catch(() => null), 10000);
      if (!check(!!themed, `the page takes ${theme}`)) continue;
      for (const want of WIDTHS) {
        let w = 0, label = '';
        if (want === 'edge') {
          w = await widthTo(0);
          const edge = w ? await chat.evaluate(edgeAt, [420, Math.floor(w) - 1, EDGE_SLACK]).catch(() => null) : null;
          label = `${theme}, ${edge ? edge + EDGE_SLACK : '?'}px (the row under the box just on one line at ${edge}px)`;
          if (!check(!!edge, `${theme}: some page width from 420px to the editor area's has the row under the box on one line, and narrower ones do not`, { w })) continue;
          w = edge + EDGE_SLACK;
        } else {
          w = await widthTo(want);
          label = `${theme}, ${want ? `${want}px` : `the editor area's width (${w}px)`}`;
          if (!check(!!w, `${label}: the page is as wide as asked`, await chat.evaluate(() => innerWidth).catch(() => 0))) continue;
        }
        await page.mouse.move(2, 450);
        const still = await chat.evaluate(settled, 20).catch(() => false);
        check(!!still, `${label}: the empty box stands still before the message`);
        k++;
        await chat.evaluate(startReading);
        const phases = [];
        phases.push(['idle', await phase('idle')]);
        await chat.evaluate(phaseIs, 'typing');
        const started = await sendWait(`${WORD}, turn ${k}`);
        if (!check(started, `${label}: the message starts a turn`)) { await chat.evaluate(stopReading).catch(() => {}); continue; }
        phases.push(['running', await phase('running')]);
        say(`think r${k}`);
        phases.push(['thinking', await phase('thinking')]);
        say(`usage ${121000 + k * 2000}`);
        say(`stream m${k} 60`);
        phases.push(['streaming', await phase('streaming', `done-m${k}.`)]);
        say(`cmd c${k}`);
        phases.push(['command', await phase('command', 'npm test')]);
        say(`cmdend c${k}`);
        say(`exec e${k}`);
        phases.push(['terminal', await phase('terminal', 'npm run build')]);
        say(`execend e${k}`);
        phases.push(['terminal ended', await phase('terminal ended')]);
        say('plan 1');
        phases.push(['plan', await phase('plan')]);
        say(`usage ${122000 + k * 2000}`);
        say('plan 2');
        phases.push(['usage', await phase('usage')]);
        if (want === 393 && theme === THEMES[0][0]) {
          await shot('cxst1-running-393', { features: ['codex-box-steady'], part: EDITOR,
            expect: 'A Codex conversation tab 393px wide whose turn is in progress: the reply streamed in as rows of words such as "word0 word1", then a command row for "npm test". At the bottom the message box, empty, its placeholder on one line, the row of buttons under it inside the box with no empty room under the buttons and none under the box.' });
        }
        say('end');
        await chat.evaluate(phaseIs, 'ending');
        const ended = await until(() => chat.evaluate(() => (document.body.dataset.status === 'idle' ? true : null)).catch(() => null), 15000);
        phases.push(['ended', !!ended && await phase('ended', '', FRAMES * 3)]);
        const got = await chat.evaluate(stopReading).catch(() => null);
        check(phases.every(([, ok]) => ok), `${label}: the turn goes through its phases (running, thinking, streaming, a command, a terminal, the plan and the context window's share, then idle)`, phases);
        if (!got) { check(false, `${label}: the page was read on every frame`); continue; }
        const sm = summary(got);
        const tol = Math.max(1, sm.px) + 0.01;
        const changesAt = (k1) => sm.moved.slice(0, 12).map((c) => ({ at: c.at, phase: c.phase, status: c.status, [k1]: c[k1], diff: c.diff }));
        console.log(`  note  ${label}: ${sm.all.frames} frames; box bottom ${JSON.stringify(sm.all.boxBottom)}, row top ${JSON.stringify(sm.all.rowTop)}, box height ${JSON.stringify(sm.all.boxHeight)}, foot ${JSON.stringify(sm.all.footHeight)}, under the send button's line ${JSON.stringify(sm.all.under)} and under the box ${JSON.stringify(sm.all.below)} (empty box ${JSON.stringify(sm.base)})`);
        console.log(`  note  ${label}: while the unified exec command runs the agent map's pill shows in ${sm.pill.shown} of ${sm.pill.frames} frames, saying ${JSON.stringify(sm.pill.words)}`);
        for (const [p, v] of Object.entries(sm.phases)) console.log(`  note  ${label}, ${p}: ${v.frames} frames, box bottom ${move(v.boxBottom)}px, row top ${move(v.rowTop)}px, box height ${JSON.stringify(v.boxHeight)}, foot ${JSON.stringify(v.footHeight)}`);
        if (move(sm.all.boxBottom) > tol || move(sm.all.rowTop) > tol) for (const c of sm.moved.slice(0, 16)) console.log(`  note  ${label}: change at ${c.at}ms (${c.phase}, ${c.status}): box bottom ${c.boxBottom}, row top ${c.rowTop}, box height ${c.boxHeight}: ${JSON.stringify(c.diff)}`);
        check(move(sm.all.boxBottom) <= tol, `${label}: the message box's bottom edge stays where it is, from the empty box before the message through the turn to a while after it, by ${move(sm.all.boxBottom)}px`, { box: sm.all.boxBottom, phases: Object.fromEntries(Object.entries(sm.phases).map(([p, v]) => [p, v.boxBottom])), changes: changesAt('boxBottom') });
        check(move(sm.all.rowTop) <= tol, `${label}: and so does the top of its row of buttons, by ${move(sm.all.rowTop)}px`, { row: sm.all.rowTop, phases: Object.fromEntries(Object.entries(sm.phases).map(([p, v]) => [p, v.rowTop])), changes: changesAt('rowTop') });
        check(!!sm.base && sm.all.under.max <= sm.base.under + tol && sm.all.below.max <= sm.base.below + tol,
          `${label}: no room opens in the box under the send button's line, or under the box`, { base: sm.base, under: sm.all.under, below: sm.all.below });
        /* Where the row has room for it, as on a page as wide as the editor area, the pill counts the turn's command. */
        if (want === 0) {
          check(sm.pill.frames > 0 && sm.pill.words.includes('1 terminal'), `${label}: while the command Codex runs through its unified exec runs, the agent map's pill says "1 terminal" in the row`, sm.pill);
        }
        if (want === 'edge') await chat.evaluate(edgeOff).catch(() => {});
      }
    }
  } finally {
    await setTheme(themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (chat) await chat.evaluate(stopReading).catch(() => {});
    if (chat) await chat.evaluate(edgeOff).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => {});
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
    await setting(QUIET, undefined).catch(() => {});
  }
}

module.exports = { run, handle, summary, WIDTHS, THEMES };
