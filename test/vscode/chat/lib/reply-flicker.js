// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A chat page does not flicker as replies come in, for test/vscode/chat/run.js. Each page is recorded frame by frame
 * (the window's DevTools screencast) and read by lib/flicker-watch.js through these moments:
 *   stream    a reply streamed in, a paragraph, a list and a block of code, piece by piece
 *   end       the turn ending, from the reply's last words to a while after the page is idle
 *   card      a turn with a command: its card comes in running, takes its output and the turn ends
 *   expand    that card opened by a click on its summary, then closed
 *   long      a log made taller than its view and scrolled to its end, then a reply streamed in
 *   tab       another conversation's tab shown over the page, then the page's tab again
 *   here      (Claude Code, OpenCode) the page's tab closed and its conversation picked from the Recent sessions of an
 *             empty conversation's tab, which takes the tab over
 *   reload    (OpenCode, before `here`) the window reloaded and the conversation's tab shown again; (Claude Code,
 *             Codex) the webviews reloaded
 * and in the side bar (side-reply-flicker) stream, end, card and long, then the side bar moved to a new conversation
 * (switch) and back to the first from its Recent sessions (back).
 * In each moment, judged from the first frame the page shows rows in where it is built again: no row the page had
 * drawn is taken out and put in again with the same id; the layout shifts with no input just before them add up to
 * CLS_MAX at most; and in the moments where the log is at its end as the reply comes in, it stays there, never scrolled
 * up and never left behind for longer than lib/flicker-watch.js BEHIND_MS. The parts inside rows built again with the
 * same words are counted and noted, not checked. The frames, each moment's record and its judgement, and the frames
 * around each thing it found are kept in <out>/reply-flicker/<page>/<moment>/:
 *   claude-reply-flicker     a Claude Code page on the stand-in claude program (its turn helper/stand-in-turns/
 *                            claude-page-steady.js)
 *   cx-reply-flicker         a Codex page on the stand-in app-server (test/fake-codex-app-server.js), its turns driven
 *                            by lib/cx-composer-steady.js
 *   opencode-reply-flicker   an OpenCode page on the fake backend, its turns played from a script
 *   side-reply-flicker       an OpenCode page in the secondary side bar
 * Every tab and setting the step opens or changes goes back as it was.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const FW = require('./flicker-watch');
const common = require('./t3-replies-common');
const OC = require('./opencode-turns');
const SB = require('./steady-begun');
const { sendThroughForm } = require('./claude-page-steady');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CX_FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const CX_TURNS = path.join(__dirname, 'cx-composer-steady.js');
const CX_CHANNEL = 'Reply flicker stand-in';
const EDITOR = '#workbench\\.parts\\.editor';
const SIDE = '#workbench\\.parts\\.auxiliarybar';
/* The most the layout shifts of a moment may add up to, as a page's score (web.dev counts a page's 0.1 as good). */
const CLS_MAX = 0.05;
/* The moments in which the log is at its end as the reply comes in. */
const FOLLOWING = new Set(['stream', 'end', 'card', 'long']);
/* The moments in which the page may be built again: judged from the first frame it shows rows in. */
const OPENING = new Set(['tab', 'here', 'reload', 'switch', 'back']);

/* An OpenCode reply of markdown in pieces of about `size` characters, ending with `last`. */
function pieces(last, size = 14) {
  const text = ['Reading the notes before the change.', '', 'The parts that matter:', '', '- the parser keeps its totals', '- the report rounds each month',
    '- the ledger has one row a day', '', '```js', 'function total(rows) {', '  let sum = 0;', '  for (const r of rows) sum += r.value;', '  return sum;', '}', '```', '',
    `That is all of it. ${last}`].join('\n');
  const out = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}
const tallReply = (n) => Array.from({ length: n }, (_, i) => `- Line ${i + 1} of a reply long enough to fill the log past its view.`).join('\n');

/* The step's recording of one page: the screencast, the moments and what each found. */
function session(t, page, label) {
  const dir = path.join(t.out || os.tmpdir(), 'reply-flicker', page);
  fs.mkdirSync(dir, { recursive: true });
  const done = [];
  const own = [];
  let rec = null;
  const S = {
    dir, done,
    async start() {
      await FW.install(t.page);
      rec = await FW.screencast(t.page);
    },
    restart: () => (rec ? rec.restart() : null),
    /* Notes a scroll the step makes itself. */
    scrolled() { own.push(Date.now()); },
    /*
     * Moment `name`: marks the page `frameOf()` gives, runs `fn`, waits `after` ms, then reads the page `frameOf()`
     * gives then (one built again since has its own watch from its start) and judges it.
     */
    async moment(name, frameOf, fn, { after = 1200 } = {}) {
      const f0 = await frameOf();
      if (f0) await FW.begin(f0, { mark: name }).catch(() => false);
      const from = Date.now();
      let err = '';
      try { await fn(); } catch (e) { err = String(e && e.message).slice(0, 300); }
      await t.sleep(after);
      const to = Date.now();
      const f = await frameOf();
      const got = f ? await f.evaluate(FW.take, from - 1000).catch(() => null) : null;
      let jFrom = from;
      const rebuilt = !!got && !!f0 && f !== f0;
      if (OPENING.has(name) && got) {
        const s = got.seen.find((x) => x.t >= from && x.vis > 0 && !x.hid);
        if (s) jFrom = s.t;
      }
      const j = FW.judge(got, jFrom, to, { own });
      j.pageBuiltAgain = rebuilt;
      j.judgedFrom = Math.round(jFrom - from);
      let kept = { frames: 0, fps: 0, events: [] };
      try { kept = FW.keep(path.join(dir, name), rec ? rec.frames : [], from, to, got, j); } catch (e) { err = err || `frames not kept: ${e.message}`; }
      if (rec) { const i = rec.frames.findIndex((x) => x.at > to); rec.frames.splice(0, i < 0 ? rec.frames.length : i); }
      const r = { page, name, from, to, err, kept: { frames: kept.frames, fps: kept.fps }, events: kept.events, ...summary(j) };
      done.push(r);
      console.log(`  note  ${label}, ${name}: ${JSON.stringify(r)}`);
      return { j, got, err, f };
    },
    async finish() {
      if (rec) await rec.stop();
      fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify(done, null, 1));
    },
  };
  return S;
}

/* The figures of judgement `j` a note and the report carry. */
function summary(j) {
  if (!j || !j.read) return { read: false };
  return { read: true, lsOk: j.lsOk, ms: j.ms, pageFrames: j.pageFrames, builtAgain: j.pageBuiltAgain, judgedFrom: j.judgedFrom, cls: j.cls, maxShift: j.maxShift, shifts: j.shifts,
    rebuilt: j.rebuilt.length, rebuiltRows: j.rebuilt.slice(0, 5), moved: j.moved, redrawn: j.redrawnAll, redrawnRows: Object.keys(j.redrawn).length, rowDels: j.rowDels,
    back: j.back.length, backAt: j.back.slice(0, 3), behind: j.behind.length, behindAt: j.behind.slice(0, 3), shrunk: j.shrunk.length, shrunkAt: j.shrunk.slice(0, 3),
    blank: j.blank.length, blankAt: j.blank.slice(0, 3), heights: j.heights, end: j.end, topShift: j.top.slice(0, 2) };
}

/* The checks of moment `name` of page `label`. */
function verdict(check, label, name, m) {
  const j = m.j;
  if (!check(!!j && j.read && j.lsOk && !m.err, `${label}, ${name}: the moment runs and the page is read through it, layout shifts and all`, { err: m.err, read: !!j && j.read, lsOk: j && j.lsOk })) return;
  check(!j.rebuilt.length, `${label}, ${name}: no row the page had drawn is taken out and put in again`, j.rebuilt.slice(0, 6));
  check(j.cls <= CLS_MAX, `${label}, ${name}: its layout shifts add up to ${CLS_MAX} at most (${j.cls})`, j.top.slice(0, 3));
  if (FOLLOWING.has(name)) {
    check(!j.back.length && !j.behind.length, `${label}, ${name}: the log, at its end, stays at its end as the reply comes in, never scrolled up nor left behind`,
      { back: j.back.slice(0, 4), behind: j.behind.slice(0, 4) });
  }
}

const statusIs = (until, f, test, ms = 20000) => until(() => f().evaluate((x) => {
  const s = document.body.dataset.status || '';
  return (x === 'idle' ? s === 'idle' : !!s && s !== 'idle') ? true : null;
}, test).catch(() => null), ms).then((x) => !!x);
const shows = (until, f, words, ms = 30000) => until(() => f().evaluate((x) => (document.getElementById('log').textContent.includes(x) ? true : null), words).catch(() => null), ms).then((x) => !!x);
/* Scrolls the log of page `f` to its end. */
const toEnd = (f) => f.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; return l.scrollHeight - l.scrollTop - l.clientHeight; }).catch(() => null);
/* Opens the last card's summary of page `f` with a click, waits, and closes it again. */
async function openCard(t, f) {
  const sel = '#log .tool .tool-summary';
  const n = await f.locator(sel).count().catch(() => 0);
  if (!n) throw new Error('no card summary to click');
  await f.locator(sel).last().scrollIntoViewIfNeeded().catch(() => {});
  await f.locator(sel).last().click({ timeout: 5000 });
  await t.sleep(1200);
  await f.locator(sel).last().click({ timeout: 5000 });
}
const chatTabs = (call) => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
  .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive, label: x.label }));`).catch(() => []);
const closeTab = (call, id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
const openConv = (call, id) => call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => false);
/* Opens another conversation's tab with `command` and then shows conversation `id`'s tab again; the other tab's id. */
async function otherTab(t, command, id) {
  const known = (await chatTabs(t.call)).map((x) => x.id);
  await t.call(`await vscode.commands.executeCommand(${JSON.stringify(command)}); return true;`).catch(() => {});
  const other = await t.until(async () => { const x = (await chatTabs(t.call)).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
  await t.sleep(1000);
  await openConv(t.call, id);
  return other;
}

/* The moments a page in an editor tab goes through. `d`: { f() its frame now, again() finds it again, stream(n, last),
   endTurn(), card(last), fill(), command (its New Conversation), id(), shot() the step's picture }. */
async function tabMoments(t, S, label, d) {
  const { check, until, sleep } = t;
  const v = (name, m) => verdict(check, label, name, m);
  // stream and end
  let ended = null;
  const st = await S.moment('stream', d.f, async () => { ended = await d.stream(1, 'FLKA1'); }, { after: 0 });
  v('stream', st);
  const en = await S.moment('end', d.f, async () => { await d.endTurn(ended); }, { after: 1500 });
  v('end', en);
  // card
  v('card', await S.moment('card', d.f, () => d.card('FLKC1'), { after: 1200 }));
  // expand
  v('expand', await S.moment('expand', d.f, () => openCard(t, d.f()), { after: 1000 }));
  // long
  check(await d.fill(), `${label}: the log is filled past its view`);
  await toEnd(d.f());
  S.scrolled();
  await sleep(600);
  const lg = await S.moment('long', d.f, async () => { const e = await d.stream(6, 'FLKA6'); await d.endTurn(e); }, { after: 1200 });
  v('long', lg);
  await d.shot();
  // tab
  let other = '';
  v('tab', await S.moment('tab', d.f, async () => { other = await otherTab(t, d.command, await d.id()); await d.again(); }, { after: 2000 }));
  if (other) await closeTab(t.call, other);
  await d.again();
  return { other };
}

/*
 * Moment `here` of conversation `c` (a page driver of lib/t3-replies-common.js or lib/opencode-turns.js): its tab
 * closed, a new conversation opened with `command`, and on that empty page the row of its Recent sessions whose words
 * match `title` clicked, which hands the tab over to `c`. The new tab's id, which the caller closes if it is still
 * open; nothing is judged where the empty page lists no such row.
 */
async function here(t, S, label, c, command, title) {
  const { call, check, until, sleep } = t;
  const known = (await chatTabs(call)).map((x) => x.id);
  await call(`await vscode.commands.executeCommand(${JSON.stringify(command)}); return true;`).catch(() => {});
  const other = await until(async () => { const x = (await chatTabs(call)).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
  await closeTab(call, c.id);
  const emptyPage = other ? await until(async () => {
    for (const fr of t.page.frames()) { if (await fr.evaluate((x) => document.body && document.body.dataset.conversation === x && !!document.getElementById('input'), other).catch(() => false)) return fr; }
    return null;
  }, 20000) : null;
  /* The list redraws its rows as their ages change, so the row is found and clicked in one go. */
  const pick = (f) => f.evaluate((re) => {
    const r = [...document.querySelectorAll('.recent-row')].find((b) => new RegExp(re).test(b.textContent));
    if (!r) return null;
    r.click();
    return true;
  }, title.source).catch(() => null);
  const row = emptyPage ? await until(() => emptyPage.evaluate((re) => ([...document.querySelectorAll('.recent-row')].some((b) => new RegExp(re).test(b.textContent)) ? true : null), title.source).catch(() => null), 8000) : null;
  let gone = !row;
  if (row) {
    /* The conversation's own page is gone with its tab until the click hands the tab over, so the moment starts on the
       empty page at once. A Claude Code page's empty page has been seen to list the row and then show a tip in place of
       its Recent sessions before the click: where the row is gone by then, the moment is noted and not judged, and the
       conversation opens in a tab again for the moments after it. */
    const m = await S.moment('here', async () => (await c.again(300)) || emptyPage, async () => {
      if (!(await pick(emptyPage))) { gone = true; return; }
      await sleep(1500);
      await c.again(15000);
    }, { after: 2500 });
    if (!gone) verdict(check, label, 'here', m);
  }
  if (gone) {
    console.log(`  note  ${label}, here: an empty conversation's tab showed no Recent sessions row for the conversation to click, so the tab is not switched in place (${emptyPage ? 'page found' : 'page not found'}${row ? ', the row was there a moment before' : ''})`);
    await openConv(call, c.id);
    await c.again();
  }
  return other;
}

/* ---- the pages ---- */

/* t: { page, call, check, shot, until, sleep, folder, root, out } */
async function runClaude(t) {
  const { check, until, sleep } = t;
  const label = 'claude-reply-flicker';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reply-flicker-'));
  const ctl = path.join(dir, 'turn.txt');
  fs.writeFileSync(ctl, '');
  const say = (line) => fs.appendFileSync(ctl, `${line}\n`);
  const c = await common.open(t, 'reply-flicker', { CLAUDE_PAGE_STEADY: ctl });
  if (!c) return;
  const S = session(t, 'claude', label);
  let k = 0;
  let other = '';
  const begin = async () => {
    k++;
    if (!(await c.f.evaluate(sendThroughForm, `[turn:claude-page-steady] Flicker turn ${k}`).catch(() => false))) throw new Error('the message did not go');
    if (!(await statusIs(until, () => c.f, 'busy'))) throw new Error('the turn did not start');
    await sleep(300);
  };
  const endTurn = async () => { say('end'); if (!(await statusIs(until, () => c.f, 'idle', 30000))) throw new Error('the turn did not end'); };
  try {
    await c.send('Reply with the single word READY');
    check(!!(await c.ended('READY', 30000)), `${label}: a first turn runs and ends`);
    await S.start();
    await tabMoments(t, S, label, {
      f: () => c.f, again: () => c.again(), id: () => c.id, command: 'agentTower.chat.newClaudeConversation',
      async stream(n) { await begin(); say(`stream f${n} 120`); if (!(await shows(until, () => c.f, `done-f${n}.`))) throw new Error('the reply did not come'); },
      endTurn,
      async card() { await begin(); say('line'); await sleep(700); say('call'); await sleep(900); say(`stream c${k} 20`); await shows(until, () => c.f, `done-c${k}.`); await endTurn(); },
      async fill() {
        for (let i = 0; i < 3; i++) {
          const room = await c.f.evaluate(() => { const l = document.getElementById('log'); return l.scrollHeight - l.clientHeight; }).catch(() => 0);
          if (room > 400) return true;
          await begin(); say(`stream fill${i} 200`); await shows(until, () => c.f, `done-fill${i}.`); await endTurn();
        }
        return c.f.evaluate(() => { const l = document.getElementById('log'); return l.scrollHeight - l.clientHeight > 400; }).catch(() => false);
      },
      shot: () => t.shot('reply-flicker-claude-01', { features: ['reply flicker'], part: EDITOR,
        expect: 'A Claude Code chat tab after several turns, scrolled to its end: the last reply\'s lines of words such as "word0 word1" ending with "done-f6.", and the empty message box under them; nothing is cut off or drawn twice.' }),
    });
    other = await here(t, S, label, c, 'agentTower.chat.newClaudeConversation', /Reply with the single word READY/);
    v2(check, label, 'reload', await S.moment('reload', () => c.f, async () => {
      await t.call('await vscode.commands.executeCommand("workbench.action.webview.reloadWebviewAction"); return true;');
      await sleep(1500);
      await c.again();
    }, { after: 2500 }));
  } finally {
    await S.finish().catch(() => {});
    if (other) await closeTab(t.call, other);
    await c.close();
  }
}
const v2 = (check, label, name, m) => verdict(check, label, name, m);

/* t: { page, call, check, shot, until, sleep, frameWith, out } */
async function runCodex(t) {
  const { call, check, until, sleep, frameWith } = t;
  const label = 'cx-reply-flicker';
  const { setting } = require('./window').helpers(call);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-reply-flicker-'));
  const ctl = path.join(dir, 'turn.txt');
  fs.writeFileSync(ctl, '');
  const say = (line) => fs.appendFileSync(ctl, `${line}\n`);
  let f = null;
  let id = '';
  /* The Codex page of conversation `id` (before it is known, one with a turn status); with `shown`, after a reload of
     the webviews, whichever Codex page the window shows, noting its conversation where it is not `id`. */
  const find = async (shown = false) => {
    const x = await until(async () => {
      for (const fr of t.page.frames()) {
        const got = await fr.evaluate((want) => {
          if (!document.getElementById('input') || document.body.dataset.agent !== 'Codex') return null;
          const c = document.body.dataset.conversation || '';
          if (want.shown) return document.visibilityState === 'visible' && document.getElementById('log').getClientRects().length > 0 ? c || '-' : null;
          return (want.id ? c === want.id : !!document.body.dataset.status) ? c : null;
        }, { id, shown }).catch(() => null);
        if (got) { if (shown && got !== id) console.log(`  note  ${label}: the Codex page shown after the reload is of conversation ${got}, not ${id}`); return fr; }
      }
      return null;
    }, shown ? 15000 : 30000);
    if (x) f = x;
    return f;
  };
  const S = session(t, 'codex', label);
  let k = 0;
  const begin = async () => {
    k++;
    const before = SB.begun(ctl);
    if (!(await f.evaluate(sendThroughForm, `Hold steady, flicker ${k}`).catch(() => false))) throw new Error('the message did not go');
    if (!(await statusIs(until, () => f, 'busy')) || !(await SB.startedAfter(until, ctl, before))) throw new Error('the turn did not start');
    await sleep(300);
  };
  const endTurn = async () => { say('end'); if (!(await statusIs(until, () => f, 'idle', 30000))) throw new Error('the turn did not end'); };
  try {
    await setting('agentTower.chat.codex.channels', [{ name: CX_CHANNEL, program: process.execPath, args: [CX_FAKE], env: { FAKE_CODEX_EXTRA: CX_TURNS, FAKE_CODEX_STEADY: ctl } }]);
    await sleep(500);
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
    if (!check(!!(await find()), `${label}: a Codex page opens through the stand-in channel`)) return;
    const first = SB.begun(ctl);
    await f.evaluate(sendThroughForm, 'Hold steady, first');
    await until(async () => ((await find()) && (await statusIs(until, () => f, 'busy', 2000)) ? true : null), 30000);
    await SB.startedAfter(until, ctl, first);
    say('end');
    await find();
    check(await statusIs(until, () => f, 'idle', 30000), `${label}: a first turn runs and ends`);
    id = await f.evaluate(() => document.body.dataset.conversation || '').catch(() => '');
    await S.start();
    await tabMoments(t, S, label, {
      f: () => f, again: () => find(), id: () => id, command: 'agentTower.chat.newCodexConversation',
      async stream(n) { await begin(); say(`stream f${n} 120`); if (!(await shows(until, () => f, `done-f${n}.`))) throw new Error('the reply did not come'); },
      endTurn,
      async card() { await begin(); say(`cmd c${k}`); await sleep(1200); say(`cmdend c${k}`); await sleep(700); say(`stream c${k} 20`); await shows(until, () => f, `done-c${k}.`); await endTurn(); },
      async fill() {
        for (let i = 0; i < 3; i++) {
          const room = await f.evaluate(() => { const l = document.getElementById('log'); return l.scrollHeight - l.clientHeight; }).catch(() => 0);
          if (room > 400) return true;
          await begin(); say(`stream fill${i} 200`); await shows(until, () => f, `done-fill${i}.`); await endTurn();
        }
        return f.evaluate(() => { const l = document.getElementById('log'); return l.scrollHeight - l.clientHeight > 400; }).catch(() => false);
      },
      shot: () => t.shot('reply-flicker-cx-01', { features: ['reply flicker'], part: EDITOR,
        expect: 'A Codex chat tab after several turns, scrolled to its end: the last reply\'s lines of words such as "word0 word1" ending with "done-f6.", and the empty message box under them; nothing is cut off or drawn twice.' }),
    });
    v2(check, label, 'reload', await S.moment('reload', () => f, async () => {
      await call('await vscode.commands.executeCommand("workbench.action.webview.reloadWebviewAction"); return true;');
      await sleep(1500);
      await find(true);
    }, { after: 2500 }));
  } finally {
    await S.finish().catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => {});
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
  }
}

/* t: { page, call, ext, check, shot, until, sleep, reload, out } */
async function runOpenCode(t) {
  const { call, check, until, sleep } = t;
  const label = 'opencode-reply-flicker';
  const c = await OC.open(t);
  if (!c) return;
  const S = session(t, 'opencode', label);
  /* The played script goes through the page's form in one task, as the Codex and Claude Code messages do: typed into
     the box, a script hundreds of characters long would make the box taller for the frames before Enter, which is the
     box holding what was typed, not the page flickering. */
  c.play = (steps, done, words) => c.f.evaluate(sendThroughForm, `${words ? `${words}\n` : ''}Play: ${JSON.stringify(done ? [...steps, { type: 'text', delta: done }] : steps)}`);
  const delta = (s) => ({ type: 'text', delta: s });
  /* A turn whose reply streams in pieces and whose last piece is `last`, then holds `hold` ms before it ends. */
  const streamed = (last, hold = 1500) => pieces(last).flatMap((p) => [delta(p), { wait: 60 }]).concat([{ wait: hold }]);
  let other = '';
  try {
    await S.start();
    await tabMoments(t, S, label, {
      f: () => c.f, again: () => c.again(), id: () => c.id, command: 'agentTower.chat.newConversation',
      async stream(n, last) { await c.play(streamed(last), null, `Flicker stream turn ${n}`); if (!(await shows(until, () => c.f, last))) throw new Error('the reply did not come'); return last; },
      async endTurn() { if (!(await statusIs(until, () => c.f, 'idle', 30000))) throw new Error('the turn did not end'); },
      async card(last) {
        const out = Array.from({ length: 24 }, (_, i) => `file-${i + 1}.txt`).join('\n');
        await c.play([delta('Listing the files first.'), { type: 'toolCall', id: 'flk-ls', name: 'bash', input: { command: 'ls', description: 'List the files' } }, { wait: 1000 },
          { type: 'toolResult', id: 'flk-ls', content: out, isError: false }, { wait: 500 }, delta(`They are listed. ${last}`)], null, 'Flicker card turn');
        if (!(await c.ended(last, 30000))) throw new Error('the card turn did not end');
      },
      async fill() {
        await c.play([delta(tallReply(80))], 'FLKFILL', 'Flicker fill turn');
        return !!(await c.ended('FLKFILL', 30000)) && c.f.evaluate(() => { const l = document.getElementById('log'); return l.scrollHeight - l.clientHeight > 400; }).catch(() => false);
      },
      shot: () => t.shot('reply-flicker-opencode-01', { features: ['reply flicker'], part: EDITOR,
        expect: 'An OpenCode chat tab after several turns, scrolled to its end: the last reply with a short list of three points, a block of JavaScript code of a function total, and the line "That is all of it. FLKA6", then the empty message box; nothing is cut off or drawn twice.' }),
    });
    // reload: the window reloaded, then the conversation's tab shown.
    if (t.reload) {
      const m = await S.moment('reload', () => c.f, async () => {
        await t.reload();
        await S.restart();
        await until(() => t.ext('return !!(api && api.test);').catch(() => false), 60000);
        await until(async () => {
          const x = (await chatTabs(call)).find((y) => y.id === c.id);
          if (x && !x.active) await openConv(call, c.id);
          return c.again(2000);
        }, 60000, 500);
      }, { after: 3000 });
      verdict(check, label, 'reload', m);
    }
    other = await here(t, S, label, c, 'agentTower.chat.newConversation', /Flicker stream turn/);
  } finally {
    await S.finish().catch(() => {});
    if (other) await closeTab(call, other);
    await c.close();
  }
}

/* t: { page, call, ext, check, shot, until, sleep, out } */
async function runSide(t) {
  const { page, call, ext, check, until, sleep } = t;
  const label = 'side-reply-flicker';
  const sidebarNow = () => ext('return api.test.sidebar();').catch(() => ({}));
  /* The shown OpenCode page in the secondary side bar, of conversation `id` where given. */
  const sidePage = async (id = '') => {
    const r = await page.locator(SIDE).first().boundingBox().catch(() => null);
    if (!r) return null;
    for (const f of page.frames()) {
      try {
        const m = await f.evaluate(() => ({ box: !!document.getElementById('input'), agent: (document.body && document.body.dataset.agent) || '', conversation: (document.body && document.body.dataset.conversation) || '' }));
        if (!m.box || m.agent !== 'OpenCode' || (id && m.conversation !== id)) continue;
        let top = f;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.width > 0 && b.x + b.width / 2 >= r.x && b.x + b.width / 2 <= r.x + r.width) return f;
      } catch (_) { /* detached */ }
    }
    return null;
  };
  await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar"); return true;').catch(() => {});
  let id = await until(async () => { const s = await sidebarNow(); return s && s.current ? s.current : null; }, 30000, 200) || '';
  let f = id ? await until(() => sidePage(id), 30000, 300) : null;
  if (!check(!!f, `${label}: New Conversation in Sidebar shows an OpenCode page in the side bar`, await sidebarNow())) return;
  const S = session(t, 'side', label);
  const first = id;
  const again = async (want = id) => { const x = await until(() => sidePage(want), 20000, 200); if (x) f = x; return f; };
  const play = (steps, words) => f.evaluate(sendThroughForm, `${words}\nPlay: ${JSON.stringify(steps)}`);
  const delta = (s) => ({ type: 'text', delta: s });
  const streamed = (last, hold = 1500) => pieces(last, 10).flatMap((p) => [delta(p), { wait: 60 }]).concat([{ wait: hold }]);
  try {
    await S.start();
    const v = (name, m) => verdict(check, label, name, m);
    v('stream', await S.moment('stream', () => f, async () => { await play(streamed('FLKS1'), 'Flicker side turn'); if (!(await shows(until, () => f, 'FLKS1'))) throw new Error('the reply did not come'); }, { after: 0 }));
    v('end', await S.moment('end', () => f, async () => { await statusIs(until, () => f, 'idle', 30000); }, { after: 1500 }));
    v('card', await S.moment('card', () => f, async () => {
      await play([delta('Listing the files first.'), { type: 'toolCall', id: 'flks-ls', name: 'bash', input: { command: 'ls', description: 'List the files' } }, { wait: 1000 },
        { type: 'toolResult', id: 'flks-ls', content: 'a.txt\nb.txt\nc.txt', isError: false }, { wait: 500 }, delta('They are listed. FLKS3')], 'Flicker side card');
      await shows(until, () => f, 'FLKS3');
      await statusIs(until, () => f, 'idle', 30000);
    }, { after: 1200 }));
    await play([delta(tallReply(60)), delta('\n\nFLKSFILL')], 'Flicker side fill');
    await shows(until, () => f, 'FLKSFILL');
    await statusIs(until, () => f, 'idle', 30000);
    await toEnd(f);
    S.scrolled();
    await sleep(600);
    v('long', await S.moment('long', () => f, async () => { await play(streamed('FLKS6'), 'Flicker side long'); await shows(until, () => f, 'FLKS6'); await statusIs(until, () => f, 'idle', 30000); }, { after: 1200 }));
    await t.shot('reply-flicker-side-01', { features: ['reply flicker'], part: SIDE,
      expect: 'An OpenCode conversation in the secondary side bar, scrolled to its end: the last reply with a short list of three points, a block of JavaScript code of a function total, and the line "That is all of it. FLKS6", then the empty message box; nothing is cut off or drawn twice.' });
    // switch: the side bar moved to a new conversation, then back to the first from its Recent sessions.
    let next = '';
    v('switch', await S.moment('switch', async () => (next ? (await again(next)) : f), async () => {
      await call('await vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar"); return true;');
      next = await until(async () => { const s = await sidebarNow(); return s && s.current && s.current !== first ? s.current : null; }, 20000, 200) || '';
      if (next) await again(next);
    }, { after: 2000 }));
    const picked = next ? await until(() => f.evaluate(() => ([...document.querySelectorAll('.recent-row')].some((b) => /Flicker side/.test(b.textContent)) ? true : null)).catch(() => null), 8000) : null;
    if (picked) {
      v('back', await S.moment('back', async () => (await sidePage(first)) || f, async () => {
        const hit = await f.evaluate(() => { const r = [...document.querySelectorAll('.recent-row')].find((b) => /Flicker side/.test(b.textContent)); if (r) r.click(); return !!r; }).catch(() => false);
        if (!hit) throw new Error('the Recent sessions row went before it was clicked');
        await sleep(1500);
        await again(first);
      }, { after: 2500 }));
    } else console.log(`  note  ${label}, back: the new conversation's page in the side bar shows no Recent sessions row for the first one`);
    id = first;
  } finally {
    await S.finish().catch(() => {});
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
  }
}

module.exports = { runClaude, runCodex, runOpenCode, runSide, verdict, summary, CLS_MAX, FOLLOWING, OPENING };
