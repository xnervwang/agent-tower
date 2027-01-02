// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The steps of a long conversation's earlier turns that a chat page lets go before its turns, as Claude Code's panel
 * does, for test/vscode/chat/run.js on the fake backend: Agent Tower's own chat panel (chat/src/ui/chat-panel.js) in a
 * tab of this window, on a made-up conversation of TURNS turns, each a message, a thought, a remark, CALLS shell calls
 * and a reply, whose live turns the step plays into the panel as an engine sends them. Its prompts and replies make 120
 * rows and its steps 630, past their line (chat/src/host/turn-pages.js stepLine), so the earliest calls and thoughts go.
 *
 *   SC1 open     (Claude Code) every turn kept, the steps OVER rows under their line; in the log the line "Older steps
 *                are not shown", in italic, then Show older steps, a button upright in the link colour, between the
 *                first turn's message and its remark, where its thought was; pictured
 *   SC2 find     a call that went is not found, the bar saying "Older steps are not searched"; a call kept is found
 *   SC3 marks    a bookmarked reply keeps its bookmark as calls before it go
 *   SC4 reader   the row being read stays where it is on the screen as calls before it go
 *   SC5 pin      with the log at its end, the last message pinned over it before and after calls go
 *   SC6 line     its Show older steps pressed: the earliest calls come back where it was, the line under the next ones that went
 *   SC7 others   an OpenCode page shows the line too; a Codex page, as Codex's own, lets no step go
 *
 * What each check saw is in <out>/steps-cap.json.
 */
const fs = require('fs');
const path = require('path');

const TURNS = 30;
const CALLS = 20;
const OVER = 100;
const LINE = 'Older steps are not shown';
const FIND_KEY = process.platform === 'darwin' ? 'Meta+F' : 'Control+F';
const EDITOR = '#workbench\\.parts\\.editor';

/* Turn `n`: its message, a thought, a remark, CALLS shell calls and a reply; without its end with `open`. */
function busy(n, open = false) {
  const at = Date.now() - 3 * 3600e3 + n * 60e3;
  const out = [{ type: 'turnStart', turnId: `s${n}`, at }, { type: 'userMessage', messageId: `us${n}`, text: `busy ${n}`, at },
    { type: 'reasoning', delta: `thinking ${n}`, at: at + 1 }, { type: 'text', delta: `remark ${n}`, at: at + 2 }];
  for (let k = 0; k < CALLS; k++) {
    out.push({ type: 'toolCall', id: `s${n}-${k}`, name: 'Bash', input: { command: `echo ${n}.${k}` }, at: at + 3 + k });
    out.push({ type: 'toolResult', id: `s${n}-${k}`, content: `${n}.${k}`, isError: false, at: at + 3 + k });
  }
  out.push({ type: 'text', delta: `busy reply ${n}`, at: at + CALLS + 4 });
  out.push({ type: 'usage', input: 10, output: 5, contextUsed: 15, costUsd: 0.01, at: at + CALLS + 5 });
  if (!open) out.push({ type: 'turnEnd', turnId: `s${n}`, reason: 'endTurn', at: at + CALLS + 6 });
  return out;
}
const turnsOf = (from, to) => { const out = []; for (let n = from; n <= to; n++) out.push(...busy(n)); return out; };

/* In the extension host: a chat page of a conversation of `engine` in a tab, its view the replay of `events`.
   live(events) plays events into the panel as the conversation's own; info() says what the view holds. */
const OPEN = `
  const path = require('path');
  const ext = vscode.extensions.getExtension('xnervwang.agent-tower');
  const chatDir = path.join(ext.extensionPath, 'chat');
  const { ChatPanel } = require(path.join(chatDir, 'src', 'ui', 'chat-panel.js'));
  const pages = require(path.join(chatDir, 'src', 'host', 'turn-pages.js'));
  const listeners = new Set();
  const conversation = { id: arg.id, engine: arg.engine, cwd: arg.cwd, title: 'Steps cap ' + arg.engine,
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    send: async () => ({ type: 'turnEnd', reason: 'endTurn' }),
    abort: async () => {}, setModel: async () => {}, dispose: () => {} };
  const panel = vscode.window.createWebviewPanel('agentTowerTestStepsCap', 'Steps cap ' + arg.engine, vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
  const chat = new ChatPanel({ vscode, panel, extensionUri: vscode.Uri.file(chatDir), conversation, listModels: async () => [], respond: () => {}, history: [] });
  chat.replay(arg.events);
  const resets = [];
  const post = chat.post.bind(chat);
  chat.post = (m) => { if (m && m.type === 'reset') resets.push({ drop: m.drop || 0, moves: Array.isArray(m.moves) ? m.moves.length : 0 }); return post(m); };
  const info = () => {
    const items = chat.state.items;
    const k = pages.kindsOf(chat.events || [], chat.state.engine);
    const users = items.filter((i) => i.kind === 'user').map((i) => i.text);
    const line = items.findIndex((i) => i.olderSteps === true);
    return { prompts: k.prompts, steps: k.steps, line: pages.stepLine(k.prompts) + (chat.fetchedRows || 0), fetched: chat.fetchedRows || 0,
      turns: users.length, first: users[0] || '', last: users[users.length - 1] || '', lines: items.filter((i) => i.olderSteps === true).length,
      lineAfter: line >= 0 && items[line + 1] ? items[line + 1].text || '' : '', lineBefore: line > 0 ? items[line - 1].text || '' : '',
      calls: items.filter((i) => i.kind === 'tool').length, reading: chat.readingId || '', resets: resets.slice() };
  };
  globalThis.__agentTowerStepsCap = { chat, panel, info,
    live: (events) => { for (const ev of events) for (const l of [...listeners]) l(ev); return info(); },
    mark: (text) => { const it = chat.state.items.find((i) => i.kind === 'text' && i.text === text); if (it) chat.post({ type: 'marks', add: [it.id] }); return it ? it.id : ''; },
    idOf: (text) => (chat.state.items.find((i) => i.text === text) || {}).id || '',
    has: (summary) => chat.state.items.some((i) => i.kind === 'tool' && i.summary === summary) };
  return info();
`;
const L = 'globalThis.__agentTowerStepsCap';

/* In the page: the line about the steps left out, and the rows on either side of it. */
function lineState() {
  const log = document.getElementById('log');
  const rows = [...log.querySelectorAll(':scope > [data-id], :scope > .log-block > [data-id]')];
  const at = rows.findIndex((n) => n.classList.contains('older-steps'));
  /* The words of a row, a space between those of two of its parts. */
  const said = (n) => { if (!n) return ''; const out = []; const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); for (let t = w.nextNode(); t; t = w.nextNode()) out.push(t.nodeValue); return out.join(' ').replace(/\s+/g, ' ').trim(); };
  if (at < 0) return { found: false, rows: rows.length };
  const n = rows[at];
  const cs = getComputedStyle(n);
  const r = n.getBoundingClientRect();
  /* Its words and its Show older steps: their style, and whether the link sits on the words' line, after them. */
  const w = n.querySelector('.older-steps-words'), b = n.querySelector('.older-steps-show');
  const ws = w ? getComputedStyle(w) : null, bs = b ? getComputedStyle(b) : null;
  const wr = w ? w.getBoundingClientRect() : null, br = b ? b.getBoundingClientRect() : null;
  const link = b ? { tag: b.tagName, text: b.textContent, italic: bs.fontStyle === 'italic', color: bs.color, wordsColor: ws ? ws.color : '', wordsItalic: !!ws && ws.fontStyle === 'italic',
    after: !!wr && br.left >= wr.right - 0.5 && Math.abs((br.top + br.bottom) / 2 - (wr.top + wr.bottom) / 2) < 4, inside: br.right <= r.right + 0.5 } : null;
  return { found: true, rows: rows.length, words: said(n), id: n.dataset.id, before: said(rows[at - 1]).slice(0, 60), after: said(rows[at + 1]).slice(0, 60),
    italic: cs.fontStyle === 'italic', role: n.getAttribute('role'), shown: r.height > 0 && r.width > 0, lines: rows.filter((x) => x.classList.contains('older-steps')).length, link };
}
/* In the page: what the find bar shows. */
function readBar() {
  const bar = document.getElementById('claudeFind');
  const field = bar ? bar.querySelector('input') : null;
  const count = bar ? bar.querySelector('.cf-count') : null;
  const note = bar ? bar.querySelector('.cf-note') : null;
  return { made: !!bar, open: !!bar && !bar.hidden && bar.getBoundingClientRect().height > 0, words: field ? field.value : '',
    count: count ? count.textContent.trim() : '', note: note && !note.hidden ? note.textContent.trim() : '' };
}
/* In the page: how far below the log's top the row of item `id` starts, null when the log does not show it. */
function rowAt(id) {
  const log = document.getElementById('log');
  const n = id ? log.querySelector(`:scope > [data-id="${id}"], :scope > .log-block > [data-id="${id}"]`) : null;
  return { offset: n && n.getClientRects().length ? Math.round(n.getBoundingClientRect().top - log.getBoundingClientRect().top) : null, atEnd: log.scrollHeight - log.clientHeight - log.scrollTop < 30 };
}
/* In the page: puts the row of item `id` `offset` below the log's top; its offset after. */
async function placeId([id, offset]) {
  const log = document.getElementById('log');
  const n = log.querySelector(`:scope > [data-id="${id}"], :scope > .log-block > [data-id="${id}"]`);
  if (!n) return null;
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  for (let i = 0; i < 4; i++) { log.scrollTop += n.getBoundingClientRect().top - log.getBoundingClientRect().top - offset; await frame(); }
  return Math.round(n.getBoundingClientRect().top - log.getBoundingClientRect().top);
}
/* In the page: whether the reply of item `id` shows its bookmark pressed. */
function marked(id) {
  const n = document.querySelector(`#log [data-id="${id}"]`);
  const b = n ? n.querySelector('.reply-mark') : null;
  return b ? b.getAttribute('aria-pressed') : null;
}
/* In the page: the words of the message pinned over the log, '' for none. */
function pinned() {
  const pin = document.getElementById('pinned');
  if (!pin || pin.hidden || !pin.getClientRects().length) return '';
  return ((pin.querySelector('.pinned-text') || pin).textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
}
const toEnd = () => { const log = document.getElementById('log'); log.scrollTop = log.scrollHeight; return true; };
const toTop = () => { const log = document.getElementById('log'); log.scrollTop = 0; return true; };

/* t: { page, call, check, shot, until, sleep, frameWith, out, folder } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, out, folder } = t;
  const seen = {};
  const note = (k, v) => { seen[k] = v; console.log(`  note  steps-cap ${k}: ${JSON.stringify(v)}`); };
  const info = () => call(`return ${L}.info();`);
  const live = (evs) => call(`return ${L}.live(arg);`, evs, 60000);
  try {
    const opened = await call(OPEN, { id: 'steps-cap-claude', engine: 'claude', cwd: folder, events: turnsOf(1, TURNS) }, 120000);
    note('opened', opened);
    const chat = await frameWith(page, '#input', 60000, 'steps-cap-claude');
    if (!check(!!chat, 'steps-cap: the chat page of a long Claude Code conversation of many calls opens')) return;
    await until(() => chat.evaluate((w) => document.getElementById('log').innerText.includes(w), `busy reply ${TURNS}`).catch(() => false), 60000, 200);
    /* The log once its rows stop changing. */
    const steady = async () => {
      let last = '', since = Date.now();
      const by = Date.now() + 20000;
      while (Date.now() < by) {
        const s = await chat.evaluate(lineState).catch(() => null);
        const key = s ? `${s.rows}|${s.id || ''}|${s.after || ''}` : '';
        if (key && key === last) { if (Date.now() - since >= 1000) return s; } else { last = key; since = Date.now(); }
        await sleep(150);
      }
      return chat.evaluate(lineState).catch(() => null);
    };

    // SC1. Every turn kept, the earliest steps gone, the line where they were.
    const line = await steady();
    note('line', line);
    check(opened.turns === TURNS && opened.steps === opened.line - OVER && opened.lines === 1 && opened.lineBefore === 'busy 1' && opened.lineAfter === 'remark 1',
      `steps-cap: a long Claude Code conversation of many calls opens with all its ${TURNS} turns, its earliest calls and thoughts left out down to ${OVER} under their line, and the line over the first row after the first of them`, opened);
    check(!!line && line.found && line.words === `${LINE} \u00b7 Show older steps` && line.italic && line.shown && line.lines === 1 && /busy 1\b/.test(line.before) && /remark 1\b/.test(line.after),
      `steps-cap: the page draws "${LINE}" once, in italic, with Show older steps after it, between the first turn's message and its remark`, line);
    const link = line && line.link;
    check(!!link && link.tag === 'BUTTON' && link.wordsItalic && !link.italic && link.color !== link.wordsColor && link.after && link.inside && line.role === null,
      'steps-cap: Show older steps is a button of its own, upright in a colour of its own after the italic words, on their line and inside the row; the words are no button', line);
    if (line && line.found) {
      await chat.evaluate(placeId, [line.id, 120]);
      await sleep(600);
      await shot('steps-cap-line', { features: ['steps cap'], part: EDITOR,
        expect: `A chat page of a long made-up Claude Code conversation scrolled to its first turns: the message "busy 1", then a line: "${LINE}" in italic in the quiet ink, a middle dot and "Show older steps" upright in the link colour, on one line, then the remark "remark 1", the reply "busy reply 1" and its figures; no thought and no shell call in that turn. The next turns the same way without the line, each its message, its remark and its reply. Nothing broken in the rows.` });
    }

    // SC2. Find: a call that went is not found, and the bar says why; a call kept is.
    await chat.click('#log').catch(() => {});
    await page.keyboard.press(FIND_KEY);
    const bar = await until(async () => { const b = await chat.evaluate(readBar); return b.open ? b : null; }, 5000);
    if (check(!!bar, 'steps-cap: Ctrl+F opens the page\'s find bar', bar || await chat.evaluate(readBar))) {
      await page.keyboard.type('echo 1.5');
      const none = await until(async () => { const b = await chat.evaluate(readBar); return b.words === 'echo 1.5' && b.count === 'No results' ? b : null; }, 5000);
      note('find-gone', none);
      check(!!none && none.note === 'Older steps are not searched', 'steps-cap: a call that went is not found, the bar saying "Older steps are not searched"', none || await chat.evaluate(readBar));
      await page.keyboard.press('Control+A').catch(() => {});
      if (process.platform === 'darwin') await page.keyboard.press('Meta+A').catch(() => {});
      await page.keyboard.type(`echo ${TURNS}.5`);
      const found = await until(async () => { const b = await chat.evaluate(readBar); return b.words === `echo ${TURNS}.5` && /^1 of 1$/.test(b.count) ? b : null; }, 5000);
      note('find-kept', found);
      check(!!found && !found.note, 'steps-cap: and a call kept is found', found || await chat.evaluate(readBar));
      await page.keyboard.press('Escape');
      await sleep(300);
    }

    // SC3. A bookmarked reply keeps its bookmark as calls before it go.
    const reply = 'busy reply 20';
    const markId = await call(`return ${L}.mark(arg);`, reply);
    await until(async () => (await chat.evaluate(marked, markId)) === 'true' || null, 5000);
    const before = await info();

    // SC4. The row being read stays where it is on the screen as calls before it go.
    const target = await call(`return ${L}.idOf(arg);`, 'remark 22');
    await chat.locator('#log').hover().catch(() => {});
    await page.mouse.wheel(0, -400).catch(() => {});
    await sleep(300);
    const placed = await chat.evaluate(placeId, [target, 160]);
    await until(async () => ((await info()).reading ? true : null), 5000);
    const told = (await info()).reading;
    let n = TURNS + 1;
    let got = before;
    for (let k = 0; k < 8 && got.resets.length === before.resets.length; k++) got = await live(busy(n++));
    await steady();
    const after = await chat.evaluate(rowAt, await call(`return ${L}.idOf(arg);`, 'remark 22'));
    const went = got.resets[got.resets.length - 1] || null;
    note('reader', { target, placed, told, after, before: { steps: before.steps, calls: before.calls }, got: { steps: got.steps, calls: got.calls, turns: got.turns, resets: got.resets.slice(-2) } });
    check(!!went && went.moves > 0 && went.drop === 0 && got.turns === n - 1 && got.steps <= got.line - OVER,
      'steps-cap: as turns of calls come in, the earliest calls go again, every turn staying, the page told where its rows went', { went, got });
    check(placed !== null && after.offset !== null && Math.abs(after.offset - placed) <= 3, 'steps-cap: the row being read stays where it is on the screen as the calls before it go', { placed, after });
    const markNow = await call(`return ${L}.idOf(arg);`, reply);
    const pressed = await chat.evaluate(marked, markNow);
    note('marks', { markId, markNow, pressed });
    check(pressed === 'true', 'steps-cap: a bookmarked reply keeps its bookmark under its new place', { markId, markNow, pressed });

    // SC5. The last message pinned over the log at its end, before and after calls go.
    await chat.evaluate(toEnd);
    await sleep(800);
    const pinBefore = await chat.evaluate(pinned);
    const lastBefore = (await info()).last;
    const had = (await info()).resets.length;
    got = await info();
    for (let k = 0; k < 8 && got.resets.length === had; k++) got = await live(busy(n++));
    await chat.evaluate(toEnd);
    await sleep(800);
    const pinAfter = await chat.evaluate(pinned);
    note('pin', { pinBefore, lastBefore, pinAfter, last: got.last, resets: got.resets.length - had });
    check(pinBefore === lastBefore, 'steps-cap: with the log at its end, the last message is pinned over it', { pinBefore, lastBefore });
    check(got.resets.length > had && pinAfter === got.last, 'steps-cap: and still the last after calls before it went', { pinAfter, last: got.last, resets: got.resets.length - had });

    // SC6. The line's Show older steps pressed brings the earliest calls back where it was.
    await chat.evaluate(toTop);
    await sleep(500);
    const was = await info();
    await chat.evaluate(() => { const n = document.querySelector('#log .older-steps .older-steps-show'); if (n) n.click(); return !!n; });
    const back = await until(async () => { const i = await info(); return i.fetched > was.fetched ? i : null; }, 10000);
    const lineThen = await steady();
    const firstBack = await call(`return ${L}.has(arg);`, 'echo 1.0');
    note('back', { was: { steps: was.steps, fetched: was.fetched, lineAfter: was.lineAfter }, back, lineThen, firstBack });
    check(!!back && back.fetched - was.fetched >= 150 && back.steps > was.steps && firstBack && back.lineAfter !== was.lineAfter,
      'steps-cap: Show older steps pressed brings the earliest calls back, about 200 rows of them, the line under the next ones that went', { was, back, firstBack });
    check(!!lineThen && lineThen.found && lineThen.lines === 1, 'steps-cap: the page draws the line once, in its new place', lineThen);
    fs.writeFileSync(path.join(out, 'steps-cap.json'), JSON.stringify(seen, null, 1));
    await call(`${L}.panel.dispose(); return true;`);
    await sleep(500);

    // SC7. An OpenCode page shows the line too; a Codex page lets no step go.
    for (const engine of ['opencode', 'codex']) {
      const o = await call(OPEN, { id: `steps-cap-${engine}`, engine, cwd: folder, events: turnsOf(1, TURNS) }, 120000);
      const f = await frameWith(page, '#input', 60000, `steps-cap-${engine}`);
      const drawn = f ? await until(async () => { const s = await f.evaluate(lineState).catch(() => null); return s && s.rows > 0 ? s : null; }, 30000) : null;
      note(engine, { o, drawn });
      if (engine === 'opencode') check(o.turns === TURNS && o.lines === 1 && !!drawn && drawn.found, 'steps-cap: an OpenCode page lets the earliest steps go too and draws the line', { o, drawn });
      else check(o.lines === 0 && o.steps === TURNS * (CALLS + 1) && !!drawn && !drawn.found, 'steps-cap: a Codex page, as Codex\'s own, lets no step go', { o, drawn });
      await call(`${L}.panel.dispose(); return true;`);
      await sleep(500);
    }
  } finally {
    fs.writeFileSync(path.join(out, 'steps-cap.json'), JSON.stringify(seen, null, 1));
  }
}

module.exports = { run, TURNS, CALLS, busy };
