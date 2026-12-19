// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The message box of a Codex conversation holds still while a turn runs, for test/vscode/chat/run.js, against the
 * stand-in app-server (test/fake-codex-app-server.js, which loads this file to answer the turns the step drives) as the
 * first Codex channel. The step drives each turn a phase at a time through a file the stand-in reads (handle() below):
 * the turn starts, its thinking comes in, its reply streams in word by word, a command runs and ends, a command run
 * through Codex's unified exec starts and ends (the agent map's pill counts it as a terminal while it runs), the plan
 * and the share of the context window in use change, and the turn ends. On pages 262, 393 and 541 pixels wide and as
 * wide as the editor area, and 4 pixels wider than the narrowest page whose row under the box is on one line (where a
 * part that comes into the row finds no room), in a dark and in a light theme, the page is read on every frame from the
 * empty box before the message to a while after the turn has ended, without touching the box: the box's bottom edge and
 * the top of its row of buttons each move by no more than a page pixel (in a zoomed-out window, where a screen pixel
 * is larger, by no more than one screen pixel), and no room opens in the box under the send button's line or under the
 * box; on the page as wide as the editor area, where the row has room for it, the agent map's pill says "1 terminal"
 * while that command runs; and at rest before each message the row under the box is fitted again fewer than 10 times
 * in 3 seconds. Then the same, with a turn that runs one unified exec command, while the host's map has a
 * pill of its own: first a paused goal's ("goal paused", set with /goal and paused in a turn of
 * test/fake-codex/goals.js), then, the goal cleared, a command an earlier turn left running ("1 terminal"); on the page
 * as wide as the editor area the pill counts the turn's command with its own ("1 terminal · goal paused",
 * "2 terminals"). The box changes height only as the user types or attaches something, or as the page's width changes;
 * nothing else the turn shows is to make it taller or shorter. The theme, the layout and the channel setting go back as
 * they were, and the tab it opened closes by its id (lib/own-tabs.js).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ownTabsClosed, chatTabs, closeNew } = require('./own-tabs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const GOALS = path.join(ROOT, 'test', 'fake-codex', 'goals.js');
const EDITOR = '#workbench\\.parts\\.editor';
const CHANNEL = 'Steady box stand-in';
const QUIET = 'agentTower.notifications.waiting';
/* The page widths read; 0 is the editor area's own width, and 'edge' a little more than the narrowest page over the
   narrow box whose row fits on one line, where any part that comes into the row has no room left (edgeAt). */
const WIDTHS = [262, 393, 541, 0, 'edge'];
/* The pixels the 'edge' page has over that narrowest one: room for the context ring's share to grow by a digit's
   fraction, but not for one more part. */
const EDGE_SLACK = 4;
const THEMES = Object.freeze([['Dark 2026', 'vscode-dark'], ['Light 2026', 'vscode-light']]);
/* The words each message the step sends starts with; handle() takes only those turns. */
const WORD = 'Hold steady';
/* The frames read in a phase before the step goes on to the next. */
const FRAMES = 30;
/* Each pill the host's map has of its own before the turn, paired with its words while the turn runs one unified exec
   command, where the row has room for them. */
const HOSTS = Object.freeze([['goal paused', '1 terminal · goal paused'], ['1 terminal', '2 terminals']]);

/* ---- the stand-in's side ---- */

/*
 * The turn of a message that starts with WORD: it starts and stays in progress, and does what each line the step adds
 * to the file FAKE_CODEX_STEADY names says, one line at a time, in order:
 *   think <id>          a thinking item, its summary and its end
 *   stream <id> <n>     a reply item whose words come in as n deltas, 40ms apart, then its end
 *   media <id> <n>      the same with an image and a Mermaid diagram before the n words (helper/media-reply.js)
 *   cmd <id>            a command starts and runs
 *   cmdend <id>         that command ends
 *   exec <id>           a command starts through Codex's unified exec and runs, which the page counts among the
 *                       turn's terminals (src/engines/codex/conversation.js runningInTurn)
 *   execend <id>        that command ends
 *   run <id>            a command named after <id> starts through Codex's unified exec and runs
 *   runend <id>         that command ends
 *   keep <id>           like run, with the command running on after the turn's end, listed by
 *                       thread/backgroundTerminals/list, as Codex runs a command the model stopped waiting on
 *   bgend <id>          that command ends, its item/completed naming the turn it started in
 *   plan <n>            the plan, with step n in progress
 *   usage <tokens>      the thread's tokens in use, of a 400000-token window
 *   end                 the turn ends
 * The lines in the file when the turn starts are an earlier turn's. Each such turn, once it has counted them, appends
 * its id as a line to `<file>.started`, so that the step writes the lines for the turn after that.
 */
/* The commands kept running after their turn (keep), by item id: { threadId, turnId, item }. */
const kept = new Map();
function handle(method, params, fake) {
  if (method === 'thread/list') {
    fake.reply({ data: [], nextCursor: null });
    return true;
  }
  if (method === 'thread/backgroundTerminals/list') {
    fake.reply({ data: [...kept.values()].filter((c) => c.threadId === params.threadId)
      .map((c) => ({ itemId: c.item.id, processId: c.item.processId, command: c.item.command, cwd: '/w', osPid: null, cpuPercent: null, rssKb: null })), nextCursor: null });
    return true;
  }
  if (method === 'thread/backgroundTerminals/clean' || method === 'thread/backgroundTerminals/terminate') {
    fake.reply({});
    for (const [k, c] of [...kept]) {
      if (c.threadId !== params.threadId || (method.endsWith('terminate') && c.item.processId !== params.processId)) continue;
      kept.delete(k);
      fake.send({ method: 'item/completed', params: { threadId: c.threadId, turnId: c.turnId, item: { ...c.item, status: 'failed', exitCode: null }, completedAtMs: Date.now() } });
    }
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
  const cmd = (id, unified, title = unified ? 'npm run build' : 'npm test', pid = unified ? '5300' : '5200') => ({ type: 'commandExecution', id, command: title, cwd: '/w',
    status: 'inProgress', commandActions: [{ type: 'unknown', command: title }], aggregatedOutput: null, exitCode: null, durationMs: null,
    processId: pid, source: unified ? 'unifiedExecStartup' : 'agent' });
  const PLAN = ['Read the parser', 'Fix the totals', 'Run the tests'];
  async function act(line) {
    const [what, a, b] = line.split(' ');
    if (what === 'think') {
      n('item/started', { item: { type: 'reasoning', id: a, summary: [], content: [] }, startedAtMs: Date.now() });
      n('item/reasoning/summaryPartAdded', { itemId: a, summaryIndex: 0 });
      n('item/reasoning/summaryTextDelta', { itemId: a, delta: 'Reading how the totals are rounded', summaryIndex: 0 });
      await wait(200);
      n('item/completed', { item: { type: 'reasoning', id: a, summary: ['Reading how the totals are rounded'], content: [] }, completedAtMs: Date.now() });
    } else if (what === 'stream' || what === 'media') {
      const count = Number(b) || 20;
      const words = [];
      const parts = what === 'media' ? require('../helper/media-reply').mediaPieces(a, count)
        : Array.from({ length: count }, (_, i) => (i === count - 1 ? `done-${a}.` : `word${i}${i % 9 === 8 ? '\n\n' : ' '}`));
      n('item/started', { item: { type: 'agentMessage', id: a, text: '' }, startedAtMs: Date.now() });
      for (const w of parts) {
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
    } else if (what === 'run' || what === 'keep') {
      const item = cmd(a, true, `npm run ${what === 'run' ? 'watch' : 'serve'} ${a}`, `53-${a}`);
      if (what === 'keep') kept.set(a, { threadId, turnId, item });
      n('item/started', { item, startedAtMs: Date.now() });
    } else if (what === 'runend') {
      n('item/completed', { item: { ...cmd(a, true, `npm run watch ${a}`, `53-${a}`), status: 'completed', aggregatedOutput: 'watched\n', exitCode: 0, durationMs: 1200 }, completedAtMs: Date.now() });
    } else if (what === 'bgend') {
      const c = kept.get(a);
      if (c) {
        kept.delete(a);
        fake.send({ method: 'item/completed', params: { threadId: c.threadId, turnId: c.turnId, item: { ...c.item, status: 'completed', aggregatedOutput: 'served\n', exitCode: 0, durationMs: 9000 }, completedAtMs: Date.now() } });
      }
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
  if (file) { try { fs.appendFileSync(`${file}.started`, `${turnId}\n`); } catch (_) { /* the step waits for it in vain, and says so */ } }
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
 * Starts reading the page on every frame: a 1px probe off the page changes its width on each animation frame, and its
 * ResizeObserver, which runs after the frame's layout and before it is painted, reads the box as that frame draws it,
 * whatever the page's own scripts did on that frame. Each reading is kept with the phase the step last named
 * (window.__cxSteady.phase); when anything that shapes the row and the box changes from one frame to the next (which
 * parts are shown and how wide, the row's and the box's marks, the box's own height and placeholder, what is over the
 * box), the change is kept too.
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
    /* The buttons' line is the send button's: any room under it inside the box is empty space. */
    const g = composer.querySelector('#tools .send-group');
    const line = g && shown(g) ? g.getBoundingClientRect().bottom : t.bottom;
    /* The text the agent map's pill shows in the row (innerText: only the words it draws); '' where it is not. */
    const bg = $('background');
    const pill = shown(bg) && !bg.classList.contains('solo') ? bg.querySelector('summary').innerText.trim() : '';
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
/* Sets the phase the next readings belong to; returns how many readings were kept so far. */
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
 * The narrowest page width from `lo` to `hi` pixels at which the row under the box, wider than the narrow box, is on
 * one line (codex-chrome.js rowLayout: no data-cx-line). Each width is set on documentElement, as the goal pill's
 * window test sets it, and read once the row has been fitted to it; null where the row is on one line at `lo` or not at
 * `hi`. The page is left `slack` pixels wider than that.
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
/* Sets the page back to the window's width. */
function edgeOff() {
  document.documentElement.style.width = '';
  document.documentElement.style.overflowX = '';
  return true;
}
/* Stops reading and returns the readings, the changes and the size of a screen pixel in page pixels. */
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

/* Sums up a turn's readings, leaving out those taken while its message was typed: the min and max of the box's bottom
   edge, the row's top, the box's height and the foot's height; the most room under the send button's line and under the
   box, next to the room the empty box had before the message; and the same per phase, for the notes. */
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
    moved: got.changes.filter((c) => c.phase !== 'typing'), pill: { frames: terminal.length, shown: terminal.filter((x) => !!x.pill).length, words: [...new Set(terminal.map((x) => x.pill))] },
    idlePill: [...new Set(idle.map((x) => x.pill))] };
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
  /* The window's chat tabs before the step; at its end, only tabs the step opened are closed. */
  const had = await chatTabs(call);
  await setting(QUIET, false).catch(() => {});
  try {
    await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE],
      env: { FAKE_CODEX_EXTRA: [__filename, GOALS].join(path.delimiter), FAKE_CODEX_STEADY: ctl, FAKE_CODEX_GOALS: path.join(dir, 'goals.json') } }]);
    await sleep(500);
    await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
    await sleep(1000);
    chat = await frame();
    if (!check(!!chat, 'a Codex page opens through the stand-in channel')) return;
    /* How many turns the stand-in has started (handle() above). The page is no guide: it shows the turn running as
       soon as the message is given back, before Codex starts the turn. */
    const begun = () => { try { return fs.readFileSync(`${ctl}.started`, 'utf8').split('\n').filter(Boolean).length; } catch (_) { return 0; } };
    /* A first turn, ended at once: the first message of a new conversation starts its thread and loads the page again. */
    const sendWait = async (words) => {
      const before = begun();
      await chat.fill('#input', words);
      await chat.press('#input', 'Enter');
      const f = await until(async () => {
        const x = await frame();
        return x && (await x.evaluate(() => document.body.dataset.status !== 'idle' && !document.getElementById('input').value).catch(() => false)) ? x : null;
      }, 30000);
      if (f) chat = f;
      return !!f && !!(await until(() => (begun() > before ? true : null), 30000, 20));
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
    /* Part of the context window is in use from the start, and each turn raises the share a little, as it grows in a
       conversation; it has two digits all along. */
    say('usage 120000');
    say('end');
    if (!check(await idleWait(), 'and that turn ends when the step tells it to')) return;
    const all = await page.evaluate((sel) => { const e = document.querySelector(sel); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    /* Makes the page `want` pixels wide (0: the editor area's own width) by sizing its conversation's editor group
       beside an empty one. */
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
    /* Reads `n` frames of phase `name`, after waiting up to 20s for the log to show the words `shows` when they are
       given. False where the words do not come or the page stopped being read (a page loaded again). */
    const phase = async (name, shows = '', n = FRAMES) => {
      if ((await chat.evaluate(phaseIs, name).catch(() => -1)) < 0) return false;
      const ok = !shows || !!(await until(() => chat.evaluate((w) => (document.getElementById('log').textContent.includes(w) ? true : null), shows).catch(() => null), 20000));
      const got = await until(() => chat.evaluate(framesOf, name).then((c) => (c >= n ? c : null)).catch(() => null), Math.max(5000, n * 200));
      return ok && !!got;
    };
    /* Makes the page `want` pixels wide (WIDTHS) and returns its label for the checks in theme `theme`; '' where it
       could not be made that wide. */
    const widthCase = async (theme, want) => {
      if (want === 'edge') {
        const w = await widthTo(0);
        const edge = w ? await chat.evaluate(edgeAt, [420, Math.floor(w) - 1, EDGE_SLACK]).catch(() => null) : null;
        if (!check(!!edge, `${theme}: the row under the box is on one line just under the editor area's width and not at 420px`, { w })) return '';
        return `${theme}, ${edge + EDGE_SLACK}px (the row under the box just on one line at ${edge}px)`;
      }
      const w = await widthTo(want);
      const label = `${theme}, ${want ? `${want}px` : `the editor area's width (${w}px)`}`;
      return check(!!w, `${label}: the page is as wide as asked`, await chat.evaluate(() => innerWidth).catch(() => 0)) ? label : '';
    };
    /* Checks the readings `got` of a turn on page `label`: the box and its row stood still and no room opened under
       them; where the page is as wide as the editor area (`want` 0), the pill said `words` while the unified exec
       command ran. */
    const judge = (label, got, want, words) => {
      const sm = summary(got);
      const tol = Math.max(1, sm.px) + 0.01;
      const changesAt = (k1) => sm.moved.slice(0, 12).map((c) => ({ at: c.at, phase: c.phase, status: c.status, [k1]: c[k1], diff: c.diff }));
      console.log(`  note  ${label}: ${sm.all.frames} frames; box bottom ${JSON.stringify(sm.all.boxBottom)}, row top ${JSON.stringify(sm.all.rowTop)}, box height ${JSON.stringify(sm.all.boxHeight)}, foot ${JSON.stringify(sm.all.footHeight)}, under the send button's line ${JSON.stringify(sm.all.under)} and under the box ${JSON.stringify(sm.all.below)} (empty box ${JSON.stringify(sm.base)})`);
      console.log(`  note  ${label}: the agent map's pill says ${JSON.stringify(sm.idlePill)} before the message; while the unified exec command runs it shows in ${sm.pill.shown} of ${sm.pill.frames} frames, saying ${JSON.stringify(sm.pill.words)}`);
      for (const [p, v] of Object.entries(sm.phases)) console.log(`  note  ${label}, ${p}: ${v.frames} frames, box bottom ${move(v.boxBottom)}px, row top ${move(v.rowTop)}px, box height ${JSON.stringify(v.boxHeight)}, foot ${JSON.stringify(v.footHeight)}`);
      if (move(sm.all.boxBottom) > tol || move(sm.all.rowTop) > tol) for (const c of sm.moved.slice(0, 16)) console.log(`  note  ${label}: change at ${c.at}ms (${c.phase}, ${c.status}): box bottom ${c.boxBottom}, row top ${c.rowTop}, box height ${c.boxHeight}: ${JSON.stringify(c.diff)}`);
      check(move(sm.all.boxBottom) <= tol, `${label}: the message box's bottom edge stays put from the empty box before the message, through the turn, to a while after it (it moved ${move(sm.all.boxBottom)}px)`, { box: sm.all.boxBottom, phases: Object.fromEntries(Object.entries(sm.phases).map(([p, v]) => [p, v.boxBottom])), changes: changesAt('boxBottom') });
      check(move(sm.all.rowTop) <= tol, `${label}: and so does the top of its row of buttons (it moved ${move(sm.all.rowTop)}px)`, { row: sm.all.rowTop, phases: Object.fromEntries(Object.entries(sm.phases).map(([p, v]) => [p, v.rowTop])), changes: changesAt('rowTop') });
      check(!!sm.base && sm.all.under.max <= sm.base.under + tol && sm.all.below.max <= sm.base.below + tol,
        `${label}: no room opens in the box under the send button's line, or under the box`, { base: sm.base, under: sm.all.under, below: sm.all.below });
      /* Where the row has room for it, as on a page as wide as the editor area, the pill counts the turn's command. */
      if (want === 0) {
        check(sm.pill.frames > 0 && sm.pill.words.includes(words), `${label}: while the unified exec command runs, the agent map's pill says "${words}" in the row`, sm.pill);
      }
    };
    for (const [theme, kind] of THEMES) {
      await setTheme(theme);
      chat = (await frame()) || chat;
      const themed = await until(() => chat.evaluate((c) => (document.body.classList.contains(c) ? true : null), kind).catch(() => null), 10000);
      if (!check(!!themed, `the page takes ${theme}`)) continue;
      for (const want of WIDTHS) {
        const label = await widthCase(theme, want);
        if (!label) continue;
        await page.mouse.move(2, 450);
        const still = await chat.evaluate(settled, 20).catch(() => false);
        check(!!still, `${label}: the empty box has settled before the message`);
        /* At rest the row is fitted again only now and then (the cache's watch changing its minutes): a fitting and the
           watch on the row's parts' sizes starting each other would fit it on every frame (composer-fit.js F.fits). */
        const fits = () => chat.evaluate(() => (window.ComposerFit && window.ComposerFit.fits) || 0).catch(() => null);
        const fitsAt = await fits();
        await sleep(3000);
        const fitsNow = await fits();
        check(fitsAt !== null && fitsNow !== null && fitsNow - fitsAt < 10, `${label}: the row under the box at rest is fitted again fewer than 10 times in 3 seconds`, { fitsAt, fitsNow });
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
            expect: 'A Codex conversation tab 393px wide whose turn is in progress: the reply streamed in as rows of words such as "word0 word1", then a command row for "npm test". At the bottom the empty message box with its placeholder on one line and the row of buttons under it, inside the box, with no empty space below the buttons or below the box.' });
        }
        say('end');
        await chat.evaluate(phaseIs, 'ending');
        const ended = await until(() => chat.evaluate(() => (document.body.dataset.status === 'idle' ? true : null)).catch(() => null), 15000);
        phases.push(['ended', !!ended && await phase('ended', '', FRAMES * 3)]);
        const got = await chat.evaluate(stopReading).catch(() => null);
        check(phases.every(([, ok]) => ok), `${label}: the turn goes through its phases (running, thinking, streaming, a command, a terminal, the plan and the context window's share, then idle)`, phases);
        if (!got) { check(false, `${label}: the page was read on every frame`); continue; }
        judge(label, got, want, '1 terminal');
        if (want === 'edge') await chat.evaluate(edgeOff).catch(() => {});
      }
    }
    /* The text the pill shows in the row (innerText: only the words it draws); '' where it is not. */
    const pillNow = () => chat.evaluate(() => {
      const bg = document.getElementById('background');
      return bg && !bg.hidden && !bg.classList.contains('solo') && getComputedStyle(bg).display !== 'none' ? bg.querySelector('summary').innerText.trim() : '';
    }).catch(() => null);
    /* Runs a turn with one unified exec command on each page of WIDTHS in each theme, for a pill of the host's map that
       says `host` before the message, read as above; where the row has room, the pill says `words` while the command
       runs. */
    const hostTurns = async (host, words) => {
      for (const [theme, kind] of THEMES) {
        await setTheme(theme);
        chat = (await frame()) || chat;
        const themed = await until(() => chat.evaluate((c) => (document.body.classList.contains(c) ? true : null), kind).catch(() => null), 10000);
        if (!check(!!themed, `the page takes ${theme}, with the pill "${host}"`)) continue;
        for (const want of WIDTHS) {
          const at = await widthCase(theme, want);
          if (!at) continue;
          const label = `${at}, with the pill "${host}"`;
          await page.mouse.move(2, 450);
          const still = await chat.evaluate(settled, 20).catch(() => false);
          check(!!still, `${label}: the empty box has settled before the message`);
          check(await pillNow() === host, `${label}: the agent map's pill says "${host}" before the message`, await pillNow());
          k++;
          await chat.evaluate(startReading);
          const phases = [];
          phases.push(['idle', await phase('idle')]);
          await chat.evaluate(phaseIs, 'typing');
          const started = await sendWait(`${WORD}, turn ${k}`);
          if (!check(started, `${label}: the message starts a turn`)) { await chat.evaluate(stopReading).catch(() => {}); continue; }
          phases.push(['running', await phase('running')]);
          say(`run w${k}`);
          phases.push(['terminal', await phase('terminal', `npm run watch w${k}`)]);
          say(`runend w${k}`);
          phases.push(['terminal ended', await phase('terminal ended')]);
          say('end');
          await chat.evaluate(phaseIs, 'ending');
          const ended = await until(() => chat.evaluate(() => (document.body.dataset.status === 'idle' ? true : null)).catch(() => null), 15000);
          phases.push(['ended', !!ended && await phase('ended', '', FRAMES * 3)]);
          const got = await chat.evaluate(stopReading).catch(() => null);
          check(phases.every(([, ok]) => ok), `${label}: the turn goes through its phases (running, a terminal, then idle)`, phases);
          if (!got) { check(false, `${label}: the page was read on every frame`); continue; }
          judge(label, got, want, words);
          if (want === 'edge') await chat.evaluate(edgeOff).catch(() => {});
        }
      }
    };
    /* The pill of a paused goal, set with /goal and then paused by the model in a turn (test/fake-codex/goals.js). */
    await widthTo(0);
    await chat.fill('#input', '/goal Keep the monthly totals right');
    await chat.press('#input', 'Enter');
    await sleep(1500);
    const goalSet = await until(async () => {
      const f = await frame();
      return f && (await f.evaluate(() => document.body.dataset.status === 'idle' && !!document.querySelector('.goal-bar:not([hidden])')).catch(() => false)) ? f : null;
    }, 40000);
    if (check(!!goalSet, 'the goal set with /goal is drawn over the message box')) {
      chat = goalSet;
      await chat.fill('#input', 'goal paused');
      await chat.press('#input', 'Enter');
      const paused = await until(async () => (await chat.evaluate(() => document.body.dataset.status === 'idle').catch(() => false)) && (await pillNow()) === HOSTS[0][0] ? true : null, 30000);
      if (check(!!paused, `the pill says "${HOSTS[0][0]}" once the goal is paused`, await pillNow())) await hostTurns(...HOSTS[0]);
      await widthTo(0);
      await chat.click('.goal-bar:not([hidden]) button[data-goal="clear"]', { timeout: 5000 }).catch(() => {});
      const cleared = await until(async () => (!(await chat.evaluate(() => !!document.querySelector('.goal-bar:not([hidden])')).catch(() => true)) && (await pillNow()) === '' ? true : null), 15000);
      check(!!cleared, 'Clear goal on the goal bar removes the goal and its pill');
    }
    /* A command left running by an earlier turn, whose pill says "1 terminal". */
    await widthTo(0);
    if (check(await sendWait(`${WORD}, keep a command running`), 'a message starts a turn that leaves a command running')) {
      say('keep bg1');
      await until(() => chat.evaluate(() => (document.getElementById('log').textContent.includes('npm run serve bg1') ? true : null)).catch(() => null), 20000);
      say('end');
      const left = (await idleWait()) && await until(async () => ((await pillNow()) === HOSTS[1][0] ? true : null), 20000);
      if (check(!!left, `once that turn has ended the pill says "${HOSTS[1][0]}"`, await pillNow())) await hostTurns(...HOSTS[1]);
      await widthTo(0);
      if (await sendWait(`${WORD}, end the command left running`)) {
        say('bgend bg1');
        say('end');
        await idleWait();
        check(!!(await until(async () => ((await pillNow()) === '' ? true : null), 20000)), 'the command left running ends, and the pill goes with it', await pillNow());
      }
    }
  } finally {
    await setTheme(themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (chat) await chat.evaluate(stopReading).catch(() => {});
    if (chat) await chat.evaluate(edgeOff).catch(() => {});
    await closeNew(call, had);
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
    await setting(QUIET, undefined).catch(() => {});
  }
}

module.exports = { run: ownTabsClosed(run), handle, summary, WIDTHS, THEMES };
