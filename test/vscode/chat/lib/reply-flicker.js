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
 *   media     a reply with an image (a data: URL) and a closed Mermaid block in it, then words after them, streamed in
 *             (helper/media-reply.js)
 *   long      a log made taller than its view and scrolled to its end, then a reply streamed in
 *   tab       another conversation's tab shown over the page, then the page's tab again
 *   tabs      (editor tabs) SWITCHES times another conversation's tab of the same group shown and then the page's
 *             again, each switch read from the window's frames: how many show the editor area empty (FW.blanks), with
 *             what the two pages were sent, their long tasks and when each was shown and next drew a frame (noted)
 *   here      (Claude Code, OpenCode) the page's tab closed and its conversation picked from the Recent sessions of an
 *             empty conversation's tab, which takes the tab over
 *   reload    (OpenCode, before `here`) the window reloaded and the conversation's tab shown again; (Claude Code,
 *             Codex) the webviews reloaded
 *   winreload (Claude Code, before `here`; Codex, last) the window reloaded and the conversation's tab shown again
 * and in the side bar (side-reply-flicker) an OpenCode conversation's stream, end, card and long, then the side bar
 * moved to a new conversation (switch) and back to the first from its Recent sessions (back); then a Claude Code and
 * a Codex conversation's stream and end there, each a new conversation's first message.
 * In each moment, judged from the first frame the page shows rows in where it is built again: no row the page had
 * drawn is taken out and put in again with the same id; the layout shifts with no input just before them add up to
 * CLS_MAX at most; and in the moments where the log is at its end as the reply comes in, it stays there, never scrolled
 * up and never left behind for longer than lib/flicker-watch.js BEHIND_MS. In `media` no image and no diagram's picture
 * the page had drawn is taken out and made anew (its layout shifts, as the diagram takes its code's place, are noted).
 * In the side bar's first moment of each conversation, and from the first frame a page shows rows in where it is
 * shown again (tab, here, reload, winreload, switch, back), the page never shows its message box without the box's row
 * of buttons. In a window's reload the opening block shows in one tab only, the one that gets the conversation's page,
 * not first in the restored tab and then in another (lib/flicker-watch.js openings()), and the Claude Code and Codex
 * pages show their conversation's rows again, as many messages sent and the same last reply as before; so does the
 * Codex page as the webviews reload, a page its conversation took over from the one that waited. The parts inside
 * rows built again with the same words are counted and noted, not checked. The frames, each moment's record and its
 * judgement, and the frames around each thing it found are kept in <out>/reply-flicker/<page>/<moment>/:
 *   claude-reply-flicker     a Claude Code page on the stand-in claude program (its turn helper/stand-in-turns/
 *                            claude-page-steady.js), which keeps the conversation's transcript as Claude Code does, so
 *                            that the window's reload brings the conversation back and `here` finds its Recent
 *                            sessions row
 *   cx-reply-flicker         a Codex page on the stand-in app-server (test/fake-codex-app-server.js), its turns driven
 *                            by lib/cx-composer-steady.js, which keeps the conversation's turns as Codex keeps its
 *                            rollout (FAKE_CODEX_KEEP), so that the app-server the window's reload starts gives the
 *                            conversation back with them
 *   opencode-reply-flicker   an OpenCode page on the fake backend, its turns played from a script
 *   side-reply-flicker       an OpenCode, a Claude Code and a Codex page in the secondary side bar
 * Every tab and setting the step opens or changes goes back as it was, and the secondary side bar is left shown or
 * closed as the step found it (lib/editor-room.js).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const FW = require('./flicker-watch');
const common = require('./t3-replies-common');
const OC = require('./opencode-turns');
const SB = require('./steady-begun');
const { sideLeftAsFound } = require('./editor-room');
const { mediaPieces } = require('../helper/media-reply');
const CLAUDE_STAND_IN = require('./t3-replies-common').STAND_IN;

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CX_FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const CX_TURNS = path.join(__dirname, 'cx-composer-steady.js');
const CX_CHANNEL = 'Reply flicker stand-in';
const EDITOR = '#workbench\\.parts\\.editor';
const SIDE = '#workbench\\.parts\\.auxiliarybar';
/* The Claude Code page's first message, whose first words find its Recent sessions row in moment `here`: words of its
   own, since the steps before this one start conversations with "Reply with the single word READY" too, whose rows
   those words would find first. */
const CLAUDE_FIRST = 'Flicker watch: reply with the single word READY';
const CLAUDE_ROW = /Flicker watch: reply with/;
/* The most the layout shifts of a moment may add up to, as a page's score (web.dev counts a page's 0.1 as good). */
const CLS_MAX = 0.05;
/* How long the stand-in app-server takes to make the thread of the side bar's Codex conversation (sideFirst): longer
   than the page that waited takes to draw the message it sends (src/ui/chat-panel.js FLUSH_MS) on a slow machine. */
const SIDE_CX_START_MS = 400;
/* The moments in which the log is at its end as the reply comes in. */
const FOLLOWING = new Set(['stream', 'end', 'card', 'long']);
/* The moments in which the page may be built again: judged from the first frame it shows rows in. */
const OPENING = new Set(['tab', 'here', 'reload', 'winreload', 'switch', 'back']);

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
    /* The screencast's frames kept so far (those before the last moment's end are let go of). */
    frames: () => (rec ? rec.frames : []),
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
      return { j, got, err, f, from, to, r };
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
  return { read: true, lsOk: j.lsOk, ms: j.ms, pageFrames: j.pageFrames, builtAgain: j.pageBuiltAgain, judgedFrom: j.judgedFrom, cls: j.cls, maxShift: j.maxShift, shifts: j.shifts, leftOut: j.shiftsLeftOut,
    rebuilt: j.rebuilt.length, rebuiltRows: j.rebuilt.slice(0, 5), moved: j.moved, redrawn: j.redrawnAll, redrawnRows: Object.keys(j.redrawn).length, rowDels: j.rowDels,
    back: j.back.length, backAt: j.back.slice(0, 3), behind: j.behind.length, behindAt: j.behind.slice(0, 3), shrunk: j.shrunk.length, shrunkAt: j.shrunk.slice(0, 3),
    blank: j.blank.length, blankAt: j.blank.slice(0, 3), bareBox: (j.bareBox || []).length, bareAt: (j.bareBox || []).slice(0, 3),
    media: (j.media || []).length, mediaAt: (j.media || []).slice(0, 3), mediaShown: j.mediaShown || 0, heights: j.heights, end: j.end, topShift: j.top.slice(0, 2) };
}

/* The checks of moment `name` of page `label`; `first`, a new conversation's first message, where the page also never
   shows its message box without the box's row of buttons. */
function verdict(check, label, name, m, { first = false } = {}) {
  const j = m.j;
  if (!check(!!j && j.read && j.lsOk && !m.err, `${label}, ${name}: the moment runs and the page is read through it, layout shifts and all`, { err: m.err, read: !!j && j.read, lsOk: j && j.lsOk })) return;
  check(!j.rebuilt.length, `${label}, ${name}: no row the page had drawn is taken out and put in again`, j.rebuilt.slice(0, 6));
  if (name === 'media') {
    check(j.mediaShown > 0 && !j.media.length, `${label}, media: the image and the diagram are drawn, and none the page had drawn is taken out and made anew as the words after them come in (${j.media.length} made anew)`,
      { shown: j.mediaShown, anew: j.media.slice(0, 6) });
  } else check(j.cls <= CLS_MAX, `${label}, ${name}: its layout shifts add up to ${CLS_MAX} at most (${j.cls})`, j.top.slice(0, 3));
  if (FOLLOWING.has(name)) {
    check(!j.back.length && !j.behind.length, `${label}, ${name}: the log, at its end, stays at its end as the reply comes in, never scrolled up nor left behind`,
      { back: j.back.slice(0, 4), behind: j.behind.slice(0, 4) });
  }
  if (OPENING.has(name)) {
    /* From the first frame the page shows rows in where it is built again. */
    check(!(j.bareBox || []).length, `${label}, ${name}: as the page shows again, its message box shows with its row of buttons from the first frame`, { bare: (j.bareBox || []).slice(0, 4).map((x) => ({ at: Math.round(x.at - m.from), m: x.m })) });
  }
  if (first) {
    /* From the page's first frame, which may come before the moment: the page shows as the side bar opens it. */
    const bare = (m.got.seen || []).filter((x) => !x.hid && !x.cover && x.bare).map((x) => ({ at: Math.round(x.t - m.from), m: x.m }));
    check(!bare.length, `${label}, ${name}: from its first frame the page never shows its message box without the box's row of buttons`, { bare: bare.slice(0, 4), seen: (m.got.seen || []).slice(0, 8) });
  }
}

/* The check of a window's reload, moment `m` of the conversation of tab `id`: the window shows the opening block in one
   tab only. Every tab's block counts, whatever conversation it names: the stand-in app-server gives a Codex
   conversation another id once the window has reloaded, and a tab restored behind others gets no page to show one. */
function oneOpening(t, label, name, id, m) {
  const o = FW.openings(t.page, '', m.from - 500, m.to);
  console.log(`  note  ${label}, ${name}: the tabs that showed the opening block (conversation ${id} before the reload): ${JSON.stringify(o)}`);
  t.check(o.ok && o.tabs.length === 1, `${label}, ${name}: the opening block shows once, in the one tab that gets the conversation's page, not first in the restored tab and again in another (${o.tabs.length} tab(s))`, o);
}

/* Moment `winreload` of a page (`d` as for tabMoments): the window reloaded, then the conversation's tab shown again.
   With `d.rows()`, what the page shows of its conversation ({ sent, last }), the page shows the same after the reload. */
async function windowReload(t, S, label, d) {
  const id = await d.id();
  const before = (await chatTabs(t.call)).find((x) => x.id === id);
  const rows = d.rows ? await d.rows() : null;
  console.log(`  note  ${label}, winreload: before the reload the tab is ${JSON.stringify(before || null)}${d.rows ? `; the page shows ${JSON.stringify(rows)}` : ''}`);
  const m = await S.moment('winreload', d.f, async () => {
    await t.reload();
    await S.restart();
    await t.until(() => t.ext('return !!(api && api.test);').catch(() => false), 60000);
    await t.until(async () => {
      const x = (await chatTabs(t.call)).find((y) => y.id === id);
      if (x && !x.active) await openConv(t.call, id);
      return d.again(2000);
    }, 60000, 500);
  }, { after: 3000 });
  verdict(t.check, label, 'winreload', m);
  oneOpening(t, label, 'winreload', id, m);
  if (d.rows) {
    /* What was kept of the conversation (a Claude Code one's transcript, the turns a Codex one's app-server keeps) is all
       the reloaded window has to draw it from. */
    const same = (x) => !!x && !!rows && x.sent === rows.sent && x.last === rows.last;
    const after = (await t.until(async () => { const x = await d.rows(); return same(x) ? x : null; }, 15000, 500)) || await d.rows();
    t.check(!!rows && rows.sent > 0 && same(after), `${label}, winreload: the page shows the conversation's rows again, as many messages sent (${rows ? rows.sent : '?'}) and the same last reply (${rows ? rows.last : '?'}) as before the reload`,
      { before: rows, after });
  }
  console.log(`  note  ${label}, winreload: after the reload the tab is ${JSON.stringify((await chatTabs(t.call)).find((x) => x.id === id) || null)}; the chat tabs: ${JSON.stringify(await chatTabs(t.call))}`);
  return m;
}

const statusIs = (until, f, test, ms = 20000) => until(() => f().evaluate((x) => {
  const s = document.body.dataset.status || '';
  return (x === 'idle' ? s === 'idle' : !!s && s !== 'idle') ? true : null;
}, test).catch(() => null), ms).then((x) => !!x);
/* What the log of page `f` shows of a conversation whose replies each end with a word done-<id>., as those of the Claude
   Code stand-in's turn helper/stand-in-turns/claude-page-steady.js (its wordOf()) and of the Codex stand-in's turns of
   lib/cx-composer-steady.js do: the messages sent in it and the last such word, or null. */
const pageRows = (f) => (f ? f.evaluate(() => {
  const log = document.getElementById('log');
  if (!log) return null;
  const ends = log.textContent.match(/done-[a-z0-9]+\./g) || [];
  return { sent: log.querySelectorAll('.msg.user').length, last: ends.length ? ends[ends.length - 1] : '' };
}).catch(() => null) : Promise.resolve(null));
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
  .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive, label: x.label, resource: decodeURIComponent(x.input.uri.path.split("/").pop()) }));`).catch(() => []);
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
   endTurn(), card(last), media(last), fill(), command (its New Conversation), id(), shot() the step's picture }. */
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
  // media
  await toEnd(d.f());
  S.scrolled();
  v('media', await S.moment('media', d.f, () => d.media('FLKM1'), { after: 1500 }));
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
  await tabsMoment(t, S, label, d);
  return { other };
}

/* How many times moment `tabs` shows another conversation's tab and then the page's own. */
const SWITCHES = 4;
/* In a page: when its watch saw it shown and drawn around a switch at wall-clock time `at`, and what it was sent and
   did then. */
const AROUND = ({ from, to }) => {
  const st = window.__fw;
  if (!st) return null;
  const inside = (x) => x.t >= from && x.t <= to;
  return { conversation: (document.body && document.body.dataset.conversation) || '', vises: (st.vises || []).filter(inside), msgs: (st.msgs || []).filter(inside),
    longs: (st.longs || []).filter((x) => x.t + x.d >= from && x.t <= to), frames: (st.frames || []).filter((t) => t >= from && t <= to) };
};
/* Moment `tabs` of a page in an editor tab (`d` as for tabMoments): noted, not judged; the frames are read for the
   editor area's empty ones (FW.inks, FW.blanks). */
async function tabsMoment(t, S, label, d) {
  const id = await d.id();
  const other = await otherTab(t, d.command, id);
  await d.again();
  if (!other) { console.log(`  note  ${label}, tabs: no other conversation's tab opened`); return; }
  const otherFrame = async () => {
    for (const fr of t.page.frames()) { if (await fr.evaluate((x) => !!document.body && document.body.dataset.conversation === x, other).catch(() => false)) return fr; }
    return null;
  };
  await t.sleep(1000);
  const from = Date.now();
  const at = [];
  for (let i = 0; i < SWITCHES; i++) {
    for (const [to, name] of [[other, 'away'], [id, 'back']]) {
      at.push({ name, t0: Date.now() });
      await openConv(t.call, to);
      await t.sleep(900);
    }
  }
  const to = Date.now();
  await d.again();
  const seen = await FW.inks(t.page, S.frames(), from - 200, to + 200);
  const mine = d.f();
  const theirs = await otherFrame();
  const out = [];
  for (let i = 0; i < at.length; i++) {
    const a = at[i];
    const end = i + 1 < at.length ? at[i + 1].t0 : to;
    const b = FW.blanks(seen.filter((x) => x.at < end), a.t0);
    const near = { from: a.t0 - 100, to: Math.min(end, a.t0 + 600) };
    const rel = (x) => (x ? { ...x, vises: x.vises.map((v) => ({ at: Math.round(v.t - a.t0), hidden: v.hidden })), msgs: x.msgs.map((m) => `${Math.round(m.t - a.t0)}:${m.type}`),
      longs: x.longs.map((l) => `${Math.round(l.t - a.t0)}+${l.d}`), firstFrame: x.frames.length ? Math.round(x.frames.find((f) => f >= a.t0) - a.t0) : null, frames: x.frames.length } : null);
    const pageNow = mine ? rel(await mine.evaluate(AROUND, near).catch(() => null)) : null;
    const otherNow = theirs ? rel(await theirs.evaluate(AROUND, near).catch(() => null)) : null;
    out.push({ n: i + 1, to: a.name, ...b, page: pageNow, other: otherNow });
  }
  fs.writeFileSync(path.join(S.dir, 'tabs.json'), JSON.stringify({ from, to, switches: out, inks: seen.map((x) => ({ at: x.at - from, ink: x.ink })) }, null, 1));
  const backs = out.filter((x) => x.to === 'back');
  console.log(`  note  ${label}, tabs: empty editor-area frames on each switch back to the page ${JSON.stringify(backs.map((x) => x.blank))}, away ${JSON.stringify(out.filter((x) => x.to === 'away').map((x) => x.blank))}; frames read ${seen.length}`);
  for (const x of out) console.log(`  note  ${label}, tabs ${x.n} ${x.to}: ${JSON.stringify(x)}`);
  t.check(seen.length > 0 && seen.some((x) => x.ink >= FW.BLANK_INK), `${label}, tabs: the window's frames are read over the switches`, { frames: seen.length });
  await closeTab(t.call, other);
  await d.again();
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
  const c = await common.open(t, 'reply-flicker', { CLAUDE_PAGE_STEADY: ctl, CLAUDE_STAND_IN_TRANSCRIPT: '1' });
  if (!c) return;
  const S = session(t, 'claude', label);
  let k = 0;
  let other = '';
  const begin = async () => {
    k++;
    if (!(await c.f.evaluate(FW.sendFromBox, `[turn:claude-page-steady] Flicker turn ${k}`).catch(() => false))) throw new Error('the message did not go');
    if (!(await statusIs(until, () => c.f, 'busy'))) throw new Error('the turn did not start');
    await sleep(300);
  };
  const endTurn = async () => { say('end'); if (!(await statusIs(until, () => c.f, 'idle', 30000))) throw new Error('the turn did not end'); };
  try {
    await c.send(CLAUDE_FIRST);
    check(!!(await c.ended('READY', 30000)), `${label}: a first turn runs and ends`);
    await S.start();
    await tabMoments(t, S, label, {
      f: () => c.f, again: () => c.again(), id: () => c.id, command: 'agentTower.chat.newClaudeConversation',
      async stream(n) { await begin(); say(`stream f${n} 120`); if (!(await shows(until, () => c.f, `done-f${n}.`))) throw new Error('the reply did not come'); },
      endTurn,
      async card() { await begin(); say('line'); await sleep(700); say('call'); await sleep(900); say(`stream c${k} 20`); await shows(until, () => c.f, `done-c${k}.`); await endTurn(); },
      async media() { await begin(); say(`media m${k} 60`); if (!(await shows(until, () => c.f, `done-m${k}.`))) throw new Error('the reply did not come'); await endTurn(); },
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
    if (t.reload) await windowReload(t, S, label, { f: () => c.f, again: (ms) => c.again(ms), id: () => c.id, rows: () => pageRows(c.f) });
    other = await here(t, S, label, c, 'agentTower.chat.newClaudeConversation', CLAUDE_ROW);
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
    if (!(await f.evaluate(FW.sendFromBox, `Hold steady, flicker ${k}`).catch(() => false))) throw new Error('the message did not go');
    if (!(await statusIs(until, () => f, 'busy')) || !(await SB.startedAfter(until, ctl, before))) throw new Error('the turn did not start');
    await sleep(300);
  };
  const endTurn = async () => { say('end'); if (!(await statusIs(until, () => f, 'idle', 30000))) throw new Error('the turn did not end'); };
  try {
    await setting('agentTower.chat.codex.channels', [{ name: CX_CHANNEL, program: process.execPath, args: [CX_FAKE],
      env: { FAKE_CODEX_EXTRA: CX_TURNS, FAKE_CODEX_STEADY: ctl, FAKE_CODEX_KEEP: path.join(dir, 'threads.json') } }]);
    await sleep(500);
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
    if (!check(!!(await find()), `${label}: a Codex page opens through the stand-in channel`)) return;
    const first = SB.begun(ctl);
    await f.evaluate(FW.sendFromBox, 'Hold steady, first');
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
      async media() { await begin(); say(`media m${k} 60`); if (!(await shows(until, () => f, `done-m${k}.`))) throw new Error('the reply did not come'); await endTurn(); },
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
    /* The conversation took over the page its first message was sent on, and VS Code builds the page again from that
       page's HTML, which names the conversation that waited (src/ui/page-rebuild.js pageWatch): the page built again
       shows what the page showed before, as many messages sent and the same last reply. */
    const shownBefore = await pageRows(f);
    v2(check, label, 'reload', await S.moment('reload', () => f, async () => {
      await call('await vscode.commands.executeCommand("workbench.action.webview.reloadWebviewAction"); return true;');
      await sleep(1500);
      await find(true);
    }, { after: 2500 }));
    {
      const same = (x) => !!x && !!shownBefore && x.sent === shownBefore.sent && x.last === shownBefore.last;
      const shownAfter = (await until(async () => { const x = await pageRows(f); return same(x) ? x : null; }, 15000, 500)) || await pageRows(f);
      const named = await f.evaluate(() => document.body.dataset.conversation || '').catch(() => '');
      check(!!shownBefore && shownBefore.sent > 0 && same(shownAfter), `${label}, reload: the page built again shows the conversation's rows again, as many messages sent (${shownBefore ? shownBefore.sent : '?'}) and the same last reply (${shownBefore ? shownBefore.last : '?'}) as before the reload`,
        { before: shownBefore, after: shownAfter, conversation: named, was: id });
    }
    if (t.reload) {
      /* The tab's own id, which its resource carries; the page may name the conversation by its thread's. */
      const tab = (await chatTabs(call)).find((x) => x.active) || {};
      await windowReload(t, S, label, { f: () => f, again: () => find(true), id: () => tab.id || id, rows: () => pageRows(f) });
    }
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
     box holding what was typed, not the page flickering. The page keeps the words in its box until its panel takes the
     message, which a frame or two can show; the watch leaves out what that moves (lib/flicker-watch.js sendFromBox). */
  c.play = (steps, done, words) => c.f.evaluate(FW.sendFromBox, `${words ? `${words}\n` : ''}Play: ${JSON.stringify(done ? [...steps, { type: 'text', delta: done }] : steps)}`);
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
      async media(last) {
        await c.play(mediaPieces('m1', 60).flatMap((p) => [delta(p), { wait: 40 }]), last, 'Flicker media turn');
        if (!(await c.ended(last, 30000))) throw new Error('the media turn did not end');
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
      oneOpening(t, label, 'reload', c.id, m);
    }
    other = await here(t, S, label, c, 'agentTower.chat.newConversation', /Flicker stream turn/);
  } finally {
    await S.finish().catch(() => {});
    if (other) await closeTab(call, other);
    await c.close();
  }
}

/* The shown page of agent `agent` ('OpenCode', 'Claude Code', 'Codex') in the secondary side bar of window `page`, of
   conversation `id` where given. */
async function sidePageOf(page, agent, id = '') {
  const r = await page.locator(SIDE).first().boundingBox().catch(() => null);
  if (!r) return null;
  for (const f of page.frames()) {
    try {
      const m = await f.evaluate(() => ({ box: !!document.getElementById('input'), agent: (document.body && document.body.dataset.agent) || '', conversation: (document.body && document.body.dataset.conversation) || '' }));
      if (!m.box || m.agent !== agent || (id && m.conversation !== id)) continue;
      let top = f;
      while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
      const el = top.parentFrame() ? await top.frameElement() : null;
      const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
      if (b && b.width > 0 && b.x + b.width / 2 >= r.x && b.x + b.width / 2 <= r.x + r.width) return f;
    } catch (_) { /* detached */ }
  }
  return null;
}

/* t: { page, call, ext, check, shot, until, sleep, folder, out } */
async function runSide(t) {
  await sideOpenCode(t);
  for (const agent of ['claude', 'codex']) await sideFirst(t, agent);
}

/* An OpenCode conversation in the secondary side bar, from its first message. */
async function sideOpenCode(t) {
  const { page, call, ext, check, until, sleep } = t;
  const label = 'side-reply-flicker';
  const sidebarNow = () => ext('return api.test.sidebar();').catch(() => ({}));
  const sidePage = (id = '') => sidePageOf(page, 'OpenCode', id);
  await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar"); return true;').catch(() => {});
  let id = await until(async () => { const s = await sidebarNow(); return s && s.current ? s.current : null; }, 30000, 200) || '';
  let f = id ? await until(() => sidePage(id), 30000, 300) : null;
  if (!check(!!f, `${label}: New Conversation in Sidebar shows an OpenCode page in the side bar`, await sidebarNow())) return;
  const S = session(t, 'side', label);
  const first = id;
  const again = async (want = id) => { const x = await until(() => sidePage(want), 20000, 200); if (x) f = x; return f; };
  const play = (steps, words) => f.evaluate(FW.sendFromBox, `${words}\nPlay: ${JSON.stringify(steps)}`);
  const delta = (s) => ({ type: 'text', delta: s });
  const streamed = (last, hold = 1500) => pieces(last, 10).flatMap((p) => [delta(p), { wait: 60 }]).concat([{ wait: hold }]);
  try {
    await S.start();
    const v = (name, m, o) => verdict(check, label, name, m, o);
    v('stream', await S.moment('stream', () => f, async () => { await play(streamed('FLKS1'), 'Flicker side turn'); if (!(await shows(until, () => f, 'FLKS1'))) throw new Error('the reply did not come'); }, { after: 0 }), { first: true });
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

/* A new Claude Code (`agent` 'claude', on the stand-in claude program) or Codex ('codex', on the stand-in app-server)
   conversation in the secondary side bar: its first message (stream) and the end of that turn (end). */
async function sideFirst(t, agent) {
  const { page, call, ext, check, until, sleep } = t;
  const name = agent === 'claude' ? 'Claude Code' : 'Codex';
  const label = `side-reply-flicker, ${name}`;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const read = (key) => call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', key).catch(() => undefined);
  const sidebarNow = () => ext('return api.test.sidebar();').catch(() => ({}));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `side-flicker-${agent}-`));
  const ctl = path.join(dir, 'turn.txt');
  fs.writeFileSync(ctl, '');
  const say = (line) => fs.appendFileSync(ctl, `${line}\n`);
  const keys = agent === 'claude' ? ['agentTower.chat.claude.channels', 'agentTower.chat.engine'] : ['agentTower.chat.codex.channels'];
  const was = {};
  for (const k of keys) was[k] = await read(k);
  let S = null;
  try {
    if (agent === 'claude') {
      await setting('agentTower.chat.claude.channels', [{ name: 'Side flicker stand-in', program: process.execPath, args: [CLAUDE_STAND_IN],
        env: { CLAUDE_STAND_IN_LOG: path.join(dir, 'stand-in.jsonl'), CLAUDE_PAGE_STEADY: ctl } }]);
      await setting('agentTower.chat.engine', 'claude');
      if (t.folder) await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
        return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, t.folder).catch(() => false);
    } else {
      /* The page that waits draws the message as it sends while the conversation started in its place is made, which
         takes Codex a while: the stand-in makes its thread as slowly, so that the page is taken over after it has drawn
         the message, as it is with Codex, rather than before when the stand-in is quick. */
      await setting('agentTower.chat.codex.channels', [{ name: CX_CHANNEL, program: process.execPath, args: [CX_FAKE],
        env: { FAKE_CODEX_EXTRA: CX_TURNS, FAKE_CODEX_STEADY: ctl, FAKE_CODEX_START_MS: String(SIDE_CX_START_MS) } }]);
    }
    await sleep(500);
    const before = ((await sidebarNow()) || {}).current || '';
    const command = agent === 'claude' ? 'agentTower.chat.newConversationInSidebar' : 'agentTower.chat.newCodexConversationInSidebar';
    await call(`await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("${command}"); return true;`).catch(() => {});
    await until(async () => { const x = await sidebarNow(); return x && x.current && x.current !== before ? true : null; }, 20000, 200);
    /* The page found as soon as it has its box, under its opening block where it still shows one. */
    let f = await until(() => sidePageOf(page, name), 30000, 100);
    if (!check(!!f, `${label}: ${command} shows a ${name} page in the side bar`, await sidebarNow())) return;
    S = session(t, `side-${agent}`, label);
    await S.start();
    const sent = agent === 'claude' ? '[turn:claude-page-steady] Flicker side first message' : 'Hold steady, side first message';
    verdict(check, label, 'stream', await S.moment('stream', () => f, async () => {
      const started = SB.begun(ctl);
      if (!(await f.evaluate(FW.sendFromBox, sent).catch(() => false))) throw new Error('the message did not go');
      if (!(await statusIs(until, () => f, 'busy'))) throw new Error('the turn did not start');
      if (agent === 'codex' && !(await SB.startedAfter(until, ctl, started))) throw new Error('the stand-in did not start the turn');
      await sleep(300);
      say('stream s1 60');
      if (!(await shows(until, () => f, 'done-s1.'))) throw new Error('the reply did not come');
    }, { after: 0 }), { first: true });
    verdict(check, label, 'end', await S.moment('end', () => f, async () => {
      say('end');
      if (!(await statusIs(until, () => f, 'idle', 30000))) throw new Error('the turn did not end');
    }, { after: 1500 }));
    f = (await sidePageOf(page, name)) || f;
  } finally {
    if (S) await S.finish().catch(() => {});
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    for (const k of keys) await setting(k, was[k]).catch(() => {});
  }
}

module.exports = { runClaude, runCodex, runOpenCode, runSide: sideLeftAsFound(runSide), verdict, summary, CLS_MAX, FOLLOWING, OPENING };
