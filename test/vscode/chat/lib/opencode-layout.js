// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode page whose parts come, go and grow without the rest of the page jumping, overlapping or being cut off,
 * for test/vscode/chat/run.js on the run's fake backend (lib/opencode-turns.js), its page read on every animation frame
 * (as lib/opencode-steady.js and lib/open-flash.js read theirs). What is checked is that nothing moves, overlaps or
 * leaves the page, never a length of its own: the page's header, the worktree bar, the read-only banner, the log and
 * the foot keep their order and their place, a log at its end stays within NEAR pixels of it (a page read on the
 * frame a change lands can be one frame behind it, so only two frames in a row off the end, or with its last row under
 * the foot, count), and what floats over the log stays inside the page.
 *   LA1  a new conversation's empty page in a folder with conversations: from the first frame seen the wordmark stays
 *        where it is and the page does not swap its hint for the list of the latest conversations (the hint is never
 *        seen, and the list is missing only while the page holds it back as it opens); the header keeps
 *        its height and its buttons stay in place when the title arrives late
 *   LA2  a reply streamed into a log at its end, its markdown laid out again as it grows: the log follows its end; the
 *        working line shows at the log's end while the turn runs and goes after it; as the turn ends with the reply's
 *        Copy and Bookmark and its usage, the reply's first line stays where it is and the log at its end
 *   LA3  a turn while the log is scrolled up: the row read keeps its place as the working line comes and goes
 *   LA4  the plan bar coming, changing and going, and a note over the message box: each in the foot above the box, the
 *        bar one line high, the log at its end; Codex's Implement this plan? never shows on an OpenCode page
 *   LA5  the / list, the @ list and the model menu: each over the box, inside the page, nothing under it moving
 *   LA6  images pasted into the box: they share out the lines of their row as the Claude Code panel's pills do, at
 *        most three lines in sight, the newest among them and the rest a scroll up, none cut short while its line has
 *        room, each name keeping its number and extension; the row grows the box a line at a time and it comes back
 *        when the last goes
 *   LA7  an image in a reply, drawn once it has loaded: the log is still at its end afterwards
 *   LA8  a call's card near the end of the log, opened while the log is at its end: its head stays under the pointer,
 *        and the next update brings the log back to its end
 *   LA9  what floats over the log: Jump to the latest message, the list of your messages, the pinned message of
 *        yours, the context box: none moves the log or a row of it, each inside the page
 *   LA10 an edit's change of a dozen lines as the log's last row, in a tab and in the sidebar: its height does not
 *        change once drawn, and the log stays at its end
 *   LA11 a conversation opened again with a long message of yours and with Focus view on: the message folded and the
 *        calls hidden from the first frame seen
 *   LA12 the window reloaded with the conversation's tab in front, its page read from before it takes the host's first
 *        message: the four checks of lib/open-flash.js, and nothing moving once seen
 *   LA13 a conversation whose folder is a worktree of the workspace folder's repository, opened from its id: its log
 *        never shows without the In worktree bar above it, and does not move
 *   LA14 a conversation the conversation host is busy with, its tab restored in front as the window reloads with
 *        agentTower.chat.runInBackground off: its log never shows without the read-only banner, and does not move
 * The frames read go into <out>/opencode-layout/<part>.json. The workspace folder's repository, the conversations'
 * tabs and the settings changed are put back as they were.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const oc = require('./opencode-turns');
const flash = require('./open-flash');
const { sideLeftAsFound } = require('./editor-room');
const { VIEWS } = require('./sidebar');

const EDITOR = oc.EDITOR;
const SIDE_PARTS = { [VIEWS[0]]: '#workbench\\.parts\\.sidebar', [VIEWS[1]]: '#workbench\\.parts\\.auxiliarybar' };
/* How far from its end a log can be and still count as at its end, in pixels. */
const NEAR = 2;
/* How far apart two places can be and still count as the same, in pixels. */
const SAME = 0.5;
/* The most lines of cards the row over the box shows: the Claude Code panel's two, and one more where the view has room
   to spare (claude-chat.css #attachments). */
const ATT_LINES = 3;
/* Lines enough to make a log longer than its view. */
const FILLER = Array.from({ length: 50 }, (_, i) => `- Layout note ${i + 1}, a line to fill the log.`).join('\n');
const STREAM = ['Here is how the run went:\n\n', '- the first step', ' passed\n', '- the second step passed\n\n', 'Then a paragraph ',
  'that grows word ', 'by word, with **bold** ', 'words, `code` and ', 'a [link](https://example.com) ', 'until it wraps ',
  'onto a second line ', 'of the log.', '\n\n| Step | Result |\n|---|---|\n', '| one | passed |\n', '| two | passed |\n\n', 'Streamed to its end.'];
const SUMMARY = Object.freeze({
  total: 3, done: 1, questions: 0, counts: { doing: 1, todo: 1, done: 1 }, asking: {},
  current: { number: '2', title: 'Lay out the page' }, asks: [],
  open: [{ number: '2', title: 'Lay out the page', state: 'doing', depth: 1 }, { number: '3', title: 'Check it', state: 'todo', depth: 1 }],
});
const CHANGED = Object.freeze({ ...SUMMARY, done: 2, counts: { doing: 1, done: 2 }, current: { number: '3', title: 'Check it' },
  open: [{ number: '3', title: 'Check it', state: 'doing', depth: 1 }] });
const FOLD = Array.from({ length: 30 }, (_, i) => `Fold line ${i + 1} of a long message of yours.`).join('\n');
const TABLE = Array.from({ length: 14 }, (_, i) => `row ${i + 1}: value ${i * 3} in the old table of layout values`);
const WORKTREE = 'lay-worktree';

/* A PNG of one colour, `w` by `h`. */
function solidPng(r, g, b, w, h) {
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = table[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [r, g, b]).flat())]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: h }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
}

/* In the page: where its parts are now, [x, y, width, height] each, null for one not shown; `arg` asks for more. */
function partsNow(arg) {
  const a = arg || {};
  const $ = (id) => document.getElementById(id);
  const vis = (e) => {
    if (!e || !e.isConnected || !e.getClientRects().length) return false;
    const s = getComputedStyle(e);
    return s.display !== 'none' && s.visibility !== 'hidden';
  };
  const q = (n) => Math.round(n * 10) / 10;
  const r = (e) => { if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return [q(b.x), q(b.y), q(b.width), q(b.height)]; };
  const body = document.body;
  const log = $('log');
  const lb = log ? log.getBoundingClientRect() : null;
  /* How far down the log's content `e` is, whatever the log's scroll. */
  const off = (e) => (e && lb && e.getClientRects().length ? q(e.getBoundingClientRect().top - lb.top + log.scrollTop) : null);
  const rows = log ? [...log.children].filter((n) => n.id !== 'status' && n.id !== 'queued' && vis(n)) : [];
  const st = $('status');
  const plan = document.querySelector('[data-agent-tower-plan-bar]');
  const welcome = $('welcome');
  const hint = welcome ? welcome.querySelector('.welcome-words > p') : null;
  const out = {
    t: Math.round(performance.now()), seen: !!body && getComputedStyle(body).visibility !== 'hidden', opening: body ? body.dataset.opening || '' : '',
    status: body ? body.dataset.status || '' : '', view: [innerWidth, innerHeight], px: 1 / (devicePixelRatio || 1),
    head: r($('pageHead')), btns: [...document.querySelectorAll('#pageHead .head-btn')].filter(vis).map((b) => [b.id, q(b.getBoundingClientRect().x)]),
    title: ((document.querySelector('#pageHead .title-inner') || {}).textContent || '').trim(),
    wt: vis($('worktreeBar')) ? r($('worktreeBar')) : null, wtText: (($('worktreeBar') || {}).textContent || '').trim(),
    held: vis($('heldBar')) ? r($('heldBar')) : null,
    mid: r($('middle')), midSeen: vis($('middle')) && !!body && getComputedStyle(body).visibility !== 'hidden',
    log: r(log), end: log ? Math.round(log.scrollHeight - log.scrollTop - log.clientHeight) : null, top: log ? Math.round(log.scrollTop) : null, sh: log ? log.scrollHeight : null,
    rows: rows.length, first: r(rows[0] || null), firstOff: off(rows[0] || null), last: r(rows[rows.length - 1] || null),
    foot: r($('bottom')), box: r($('composer')),
    note: vis($('note')) ? r($('note')) : null, plan: plan && vis(plan) ? r(plan) : null,
    work: vis(st) ? r(st) : null, workIn: st && st.parentElement ? st.parentElement.id : '', workLast: !!st && !!log && st.parentElement === log && (!st.nextElementSibling || st.nextElementSibling.id === 'queued'),
    implement: vis($('implementAsk')),
    welcome: vis(welcome), mark: vis(welcome) ? r(welcome.querySelector('.wordmark')) : null, hint: vis(hint), recent: vis($('recent')),
  };
  if (a.floats) for (const id of ['menu', 'modelMenu', 'toBottom', 'rail', 'outline', 'infoBox', 'ctxBox', 'pinned']) out[id] = vis($(id)) ? r($(id)) : null;
  if (a.att) {
    const box = $('attachments');
    out.att = vis(box) ? r(box) : null;
    out.chips = box ? [...box.children].filter(vis).map(r) : [];
    out.attScroll = box ? [box.scrollWidth, box.clientWidth] : null;
    /* The lines of cards: each line's top, whether it is in sight in the row, the room left after its last card and
       how many of its cards have their names cut short; and each card's name's end, with whether it shows whole. */
    if (box && vis(box)) {
      const b = box.getBoundingClientRect();
      const top = b.top + box.clientTop, bottom = top + box.clientHeight;
      const right = b.left + box.clientLeft + box.clientWidth - parseFloat(getComputedStyle(box).paddingRight);
      const cards = [...box.children].filter(vis).map((c) => {
        const cb = c.getBoundingClientRect(), n = c.querySelector('.att-name');
        const cut = (n && n.querySelector(':scope > .att-name-start')) || n, end = n && n.querySelector(':scope > .att-name-end');
        return { top: q(cb.top), bottom: cb.bottom, right: cb.right, cut: !!cut && cut.scrollWidth > cut.clientWidth + 1,
          end: end ? end.textContent : '', whole: !!end && end.scrollWidth <= end.clientWidth + 0.5 };
      });
      out.attLines = [...new Set(cards.map((c) => c.top))].map((t) => {
        const on = cards.filter((c) => c.top === t);
        return { top: t, seen: on.every((c) => c.top >= top - 0.5 && c.bottom <= bottom + 0.5), room: q(right - Math.max(...on.map((c) => c.right))), cut: on.filter((c) => c.cut).length };
      });
      out.attEnds = cards.map((c) => [c.end, c.whole]);
    }
  }
  if (a.reply) {
    const m = [...document.querySelectorAll('#log .msg.reply')].filter((n) => (n.textContent || '').includes(a.reply)).pop();
    const md = m && m.querySelector(':scope > .md');
    out.reply = m ? { off: off((md && md.firstElementChild) || md), acts: vis(m.querySelector(':scope > .reply-acts')) } : null;
  }
  if (a.user) {
    const m = [...document.querySelectorAll('#log .msg.user')].filter((n) => (n.textContent || '').includes(a.user)).pop();
    out.user = m && vis(m) ? q(m.getBoundingClientRect().height) : null;
  }
  if (a.tools) out.calls = [...document.querySelectorAll('#log .tool')].filter(vis).length;
  if (a.diff) {
    const row = [...document.querySelectorAll('#log .tool')].filter(vis).pop();
    const d = row ? [...row.querySelectorAll('.tool-diff')].filter(vis).pop() : null;
    out.diff = d ? q(d.getBoundingClientRect().height) : null;
    out.diffRow = row ? q(row.getBoundingClientRect().height) : null;
  }
  if (a.anchor) out.anchor = r(document.querySelector('[data-lay-anchor]'));
  if (a.card) {
    const e = document.querySelector('[data-lay-card]');
    out.card = r(e);
    out.cardHead = r(e && e.querySelector('.tool-head'));
  }
  if (a.img) {
    const i = [...document.querySelectorAll('#log img.reply-image')].pop();
    out.img = i && vis(i) ? r(i) : null;
    out.imgDone = !!i && i.complete && i.naturalHeight > 0 && !i.hidden;
  }
  return out;
}

/* In the page: reads the page with `read` now and on every later animation frame, into window.__lay. */
function startWatch([src, arg]) {
  const read = new Function(`return (${src})`)();
  const S = window.__lay = { samples: [], stop: false };
  const tick = () => {
    let v;
    try { v = read(arg); } catch (e) { v = { error: String((e && e.message) || e) }; }
    S.samples.push(v);
    if (S.samples.length < 5000 && !S.stop) requestAnimationFrame(tick);
  };
  tick();
  return true;
}
const stopWatch = (f) => f.evaluate(() => { const S = window.__lay; if (S) S.stop = true; return S ? S.samples : []; }).catch(() => []);
const watch = (f, arg = {}) => f.evaluate(startWatch, [String(partsNow), arg]);

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const bottomOf = (x) => x[1] + x[3];
const rightOf = (x) => x[0] + x[2];
/* Whether rectangles `a` and `b` are the same within SAME pixels. */
const near = (a, b) => (!a && !b) || (!!a && !!b && a.every((v, i) => Math.abs(v - b[i]) <= SAME));
/* What overlaps, is cut off or leaves the page in frame `s`: the header, the bars under it and the log's part one after
   the other, each inside the page, as the foot is; what the foot holds over the message box above it; the log's last
   row, or the working line after it, above everything the foot draws itself once the log is at its end (the log's
   part runs on under the foot, whose fading strip covers the space under the log's last row); what floats, inside
   the page. */
function flowProblems(s) {
  const bad = [];
  if (!s || !s.seen || s.error) return bad;
  const [W, H] = s.view;
  /* The page's width and height are whole pixels (innerWidth, innerHeight). A window drawn at fewer screen pixels than
     page pixels lays the page out to fractions of a pixel, so a part inside it may reach up to a screen pixel past
     those whole pixels. */
  const edge = Math.max(SAME, s.px || 0);
  const out = (x) => x[0] < -SAME || rightOf(x) > W + edge || x[1] < -SAME || bottomOf(x) > H + edge;
  const stack = [['header', s.head], ['worktree bar', s.wt], ['read-only banner', s.held], ['log', s.mid]].filter(([, x]) => x && x[3] > 0);
  for (let i = 1; i < stack.length; i++) if (stack[i][1][1] < bottomOf(stack[i - 1][1]) - SAME) bad.push(`the ${stack[i][0]} is over the ${stack[i - 1][0]}`);
  for (const [n, x] of [...stack, ['foot', s.foot]]) if (x && x[3] > 0 && out(x)) bad.push(`the ${n} leaves the page`);
  if (s.box) {
    for (const [n, x] of [['note', s.note], ['plan bar', s.plan]]) if (x && bottomOf(x) > s.box[1] + SAME) bad.push(`the ${n} is over the message box`);
    if (s.foot && bottomOf(s.box) > bottomOf(s.foot) + SAME) bad.push('the message box sticks out below the foot');
    const top = Math.min(...[s.note, s.plan, s.box].filter(Boolean).map((x) => x[1]));
    const last = Math.max(...[s.last, s.workIn === 'log' ? s.work : null].filter(Boolean).map(bottomOf));
    if (s.midSeen && typeof s.end === 'number' && s.end <= NEAR && Number.isFinite(last) && last > top + SAME) bad.push(`the log's last row, at ${Math.round(last)}, is under the foot, from ${Math.round(top)}`);
  }
  for (const id of ['menu', 'modelMenu', 'toBottom', 'rail', 'outline', 'infoBox', 'ctxBox', 'pinned']) if (s[id] && out(s[id])) bad.push(`#${id} leaves the page`);
  return bad;
}
/* The frames of `samples` with something wrong in them. A row under the foot counts only where the frame before or after
   has it too: on the frame a change lands, the page can be read before it has caught up, as with the log's end. */
function flowOf(samples) {
  const all = samples.map((s) => ({ t: s.t, bad: flowProblems(s) }));
  const cut = (x) => !!x && x.bad.some((b) => /under the foot/.test(b));
  return all.map((x, i) => ({ t: x.t, bad: x.bad.filter((b) => !/under the foot/.test(b) || cut(all[i - 1]) || cut(all[i + 1])) })).filter((x) => x.bad.length);
}
/* The runs of frames among `samples` with the log more than NEAR pixels off its end: [time of the first frame, frame
   count]. */
function offRuns(samples) {
  const runs = [];
  let at = null;
  for (const s of samples) {
    if (s && typeof s.end === 'number' && s.end > NEAR) { if (!at) runs.push(at = [s.t, 0, s.end]); at[1]++; at[2] = Math.max(at[2], s.end); } else at = null;
  }
  return runs;
}
/* Runs seen: two frames or more in a row off the end. */
const seenOff = (samples) => offRuns(samples).filter(([, n]) => n >= 2);

/* t: { page, call, ext, check, shot, until, sleep, frameWith, reload, chatHome, chatUris, front, folder, out } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, reload, chatHome, chatUris, front, folder } = t;
  const { setting } = require('./window').helpers(call);
  const out = path.join(t.out, 'opencode-layout');
  fs.mkdirSync(out, { recursive: true });
  const keep = (name, data) => { try { fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify(data, null, 1)); } catch (_) { /* the checks say what they saw */ } };
  const away = () => page.mouse.move(2, 450).catch(() => {});
  /* Runs `body` as one part of the step: if it throws, that part fails its own check and the next part still runs. */
  const part = async (what, body) => {
    try { await body(); } catch (e) { check(false, `${what} runs to its end`, (e && e.stack) || String(e)); }
  };
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const gone = (id) => until(async () => (((await tabs()) || []).some((x) => x.id === id) ? null : true), 15000);
  const openIt = (id) => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id);
  const toEnd = async (f) => { await f.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; l.dispatchEvent(new Event('scroll')); }); await sleep(400); };
  const lastOf = (samples) => samples.filter((s) => s && !s.error).pop() || null;
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  /* Sends conversation `id` the message `words`, which plays `steps`, from the extension rather than from its page, so
     that sending it does not bring the log to its end as the page's own box does (agentTower.chat.scrollToBottomOnSend). */
  const sendFromHost = (id, steps, words) => ext('await api.test.send(arg.id, arg.text); return true;', { id, text: `${words}\nPlay: ${JSON.stringify(steps)}` });

  /* While `go()` opens the conversation `which` names, reads its page from the first frame a script can reach, until
     it has shown its log for `after` ms, or `ms` went by: { f, samples, opened }. `which` is { test, arg }, run
     in each frame. */
  async function recordOpen(which, go, { ms = 30000, after = 1500, arg = {}, rows = true } = {}) {
    const t0 = Date.now();
    let found = null;
    const finder = (async () => {
      while (!found && Date.now() - t0 < ms) {
        for (const f of page.frames()) {
          if (found) break;
          try { if (await f.evaluate(which.test, which.arg)) found = f; } catch (_) { /* not ready, or gone */ }
        }
        if (!found) await sleep(5);
      }
    })();
    const opened = Promise.resolve().then(go).catch((e) => ({ error: String((e && e.message) || e) }));
    await finder;
    if (found) await watch(found, arg).catch(() => {});
    let shownAt = 0;
    while (found && Date.now() - t0 < ms) {
      const l = await found.evaluate(() => { const S = window.__lay; return S && S.samples[S.samples.length - 1]; }).catch(() => null);
      if (l && l.midSeen && !l.opening && (!rows || l.rows > 0)) { if (!shownAt) shownAt = Date.now(); else if (Date.now() - shownAt >= after) break; } else shownAt = 0;
      await sleep(50);
    }
    const samples = found ? await stopWatch(found) : [];
    return { f: found, samples, opened: await opened };
  }
  const byId = (id) => ({ test: (x) => !!document.body && document.body.dataset.conversation === x && !!document.getElementById('log'), arg: id });
  /* The frames of an opening that the user sees: the page and its log are both shown. */
  const seenLog = (samples) => samples.filter((s) => s && !s.error && s.midSeen);
  /* Reloads the window and reads the page of conversation `id` it builds, with the reader `src` (partsNow, or
     open-flash.js readNow), from the first frame a script can reach until `shown(last)` has held for 1500 ms: { f,
     samples, paint, up }. The pages from before the reload are marked, so that only the new one is read. With `early`
     the page is read as lib/open-flash.js reads an opening (earlyRead), by a script put in every frame the window loads
     from then on, first just before the page takes the host's first message: otherwise the reading starts once the
     test has found the frame, which on a slow window comes after the page has drawn its rows. */
  async function recordReload(id, src, arg, shown, early) {
    for (const f of page.frames()) await f.evaluate(() => { window.__layBefore = true; }).catch(() => {});
    if (early) await page.addInitScript(flash.earlyRead, { id, read: src, arg, until: Date.now() + 60000 });
    const t0 = Date.now();
    let found = null;
    const finder = (async () => {
      while (!found && Date.now() - t0 < 90000) {
        for (const f of page.frames()) {
          if (found) break;
          try {
            if (await f.evaluate(([x, e]) => !window.__layBefore && (e ? !!window.__openFlash
              : !!document.body && document.body.dataset.conversation === x && !!document.getElementById('log')), [id, !!early])) found = f;
          } catch (_) { /* not ready, or gone */ }
        }
        if (!found) await sleep(5);
      }
    })();
    const back = reloaded().catch((e) => ({ error: String((e && e.message) || e) }));
    await finder;
    if (found && !early) await found.evaluate(startWatch, [src, arg]).catch(() => {});
    const key = early ? '__openFlash' : '__lay';
    let at = 0;
    while (found && Date.now() - t0 < 90000) {
      const l = await found.evaluate((k) => { const S = window[k]; return S && S.samples[S.samples.length - 1]; }, key).catch(() => null);
      if (l && shown(l)) { if (!at) at = Date.now(); else if (Date.now() - at >= 1500) break; } else at = 0;
      await sleep(50);
    }
    const paint = found ? await found.evaluate(() => performance.getEntriesByType('paint').map((e) => [e.name, e.startTime])).catch(() => []) : [];
    const samples = !found ? [] : early ? await found.evaluate(() => { const S = window.__openFlash; if (S) S.stop = true; return S ? S.samples : []; }).catch(() => [])
      : await stopWatch(found);
    return { f: found, samples, paint, up: await back };
  }

  /* Plays an edit of a dozen lines as the last row of the conversation on page `f`, and watches it. */
  const editRow = async (f, play, ended, what, picture) => {
    const file = path.join(folder, 'lay-table.txt');
    fs.writeFileSync(file, `${TABLE.join('\n')}\n`);
    const oldString = TABLE.slice(1, 13).join('\n');
    const newString = TABLE.slice(1, 13).map((l, i) => l.replace(`value ${(i + 1) * 3}`, `value ${(i + 1) * 3 + 100} in the new and much longer table of layout values`)).join('\n');
    await toEnd(f);
    await watch(f, { diff: true });
    await play([{ type: 'toolCall', id: `la-edit-${what}`, name: 'edit', input: { filePath: file, oldString, newString } }, { wait: 150 },
      { type: 'toolResult', id: `la-edit-${what}`, content: 'Edit applied successfully.', isError: false }], 'Edit the layout table.');
    await ended();
    await sleep(1000);
    const s = (await stopWatch(f)).filter((x) => x && !x.error);
    keep(`la10-edit-${what}`, s);
    const drawn = s.filter((x) => x.diff);
    const last = lastOf(drawn);
    const heights = [...new Set(drawn.map((x) => x.diff))];
    check(!!last && heights.length === 1, `${what}: the edit's row keeps its height from the frame it is first drawn`, { heights, frames: drawn.length });
    check(!!last && !seenOff(drawn).length && lastOf(s).end <= NEAR, `${what}: and the log stays within ${NEAR}px of its end`, { off: offRuns(drawn).slice(0, 3), last: lastOf(s) && lastOf(s).end });
    check(!flowOf(s).length, `${what}: nothing overlaps or leaves the page`, flowOf(s).slice(0, 3));
    if (picture) await picture();
  };

  let c = null;
  const was = {
    focus: await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.focusView").globalValue;'),
    background: await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.runInBackground").globalValue;'),
  };
  try {
    c = await oc.open(t);
    if (!c) return;
    await c.play([{ type: 'text', delta: FILLER }], 'The notes are listed.', 'List the layout notes.');
    check(!!(await c.ended('The notes are listed.')), 'a first turn fills the log past its view', await c.state().catch(() => null));
    const A = c.id;

    // LA1. A new conversation's empty page, and its title coming late.
    await part('LA1', async () => {
      const known = [...((await tabs()) || []).map((x) => x.id), ...(((await ext('return api.test.chatPages();').catch(() => null)) || []))];
      const rec = await recordOpen({ test: (k) => !!document.body && !!document.getElementById('log') && !!document.body.dataset.conversation && !k.includes(document.body.dataset.conversation), arg: known },
        () => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newConversation");'),
        { rows: false, after: 2500 });
      keep('la1-empty-page', rec.samples);
      const seen = rec.samples.filter((s) => s && !s.error && s.seen);
      const last = lastOf(seen);
      const shows = (s) => [s.welcome, s.hint, s.recent];
      /* The list is held back while the page opens (body data-opening "recent"); from then on the page may only gain
         it, never show the hint first or lose the list again. */
      const listed = seen.findIndex((s) => s.recent);
      const swapped = seen.filter((s, i) => s.hint || (listed >= 0 && i > listed && !s.recent) || (!s.recent && !/\brecent\b/.test(s.opening || '')));
      check(!!last && last.welcome && last.recent, 'a new conversation in a folder that has others shows its empty page with the latest conversations listed', last);
      check(seen.length > 0 && !swapped.length, "from its first frame the empty page shows the latest conversations, never the hint in their place",
        { frames: seen.length, swaps: [...new Set(seen.map((s) => JSON.stringify(shows(s))))], first: seen[0] && { t: seen[0].t, shows: shows(seen[0]), opening: seen[0].opening }, lastChange: swapped.pop() });
      const marks = seen.filter((s) => s.mark && last.mark && !near(s.mark, last.mark));
      check(!marks.length, 'and its wordmark stays where it is', { moved: marks.slice(0, 2).map((s) => ({ t: s.t, mark: s.mark })), last: last && last.mark });
      check(!flowOf(seen).length, 'nothing on it overlaps or leaves the page', flowOf(seen).slice(0, 3));
      const B = rec.f ? await rec.f.evaluate(() => document.body.dataset.conversation) : '';
      if (rec.f && B) {
        await watch(rec.f);
        await ext('return api.test.rename(arg.id, arg.title);', { id: B, title: 'A title that came late' });
        await until(() => rec.f.evaluate(() => (document.querySelector('#pageHead .title-inner') || {}).textContent === 'A title that came late' || null).catch(() => null), 10000);
        await sleep(400);
        const named = (await stopWatch(rec.f)).filter((s) => s && !s.error);
        const end = lastOf(named);
        const heads = named.filter((s) => !near(s.head, end.head) || !same(s.btns, end.btns));
        check(!!end && end.title === 'A title that came late' && named.some((s) => s.title !== end.title) && !heads.length,
          'the header keeps its height and its buttons stay in place when the title appears', { titles: [...new Set(named.map((s) => s.title))], moved: heads.slice(0, 2), last: end && { head: end.head, btns: end.btns } });
        await closeTab(B);
        await gone(B);
      }
    });

    // LA2. A reply streaming into a log at its end, and the end of the turn.
    await part('LA2', async () => {
      await front(`agenttowerchat-session:/${A}`);
      await toEnd(c.f);
      await watch(c.f, { reply: 'Here is how the run went' });
      const reply = 'msg_la_2';
      await c.play([...STREAM.flatMap((d) => [{ type: 'text', delta: d, replyId: reply }, { wait: 120 }]), { type: 'usage', input: 5200, output: 160, contextUsed: 5360, costUsd: 0.0182 }],
        null, 'Stream a reply.');
      await c.ended('Streamed to its end.');
      await sleep(800);
      const s = (await stopWatch(c.f)).filter((x) => x && !x.error);
      keep('la2-stream', s);
      const during = s.filter((x) => x.status && x.status !== 'idle');
      const idleAt = (s.find((x, i) => i > 0 && x.status === 'idle' && s[i - 1].status !== 'idle') || {}).t;
      const after = s.filter((x) => x.status === 'idle' && x.reply && idleAt !== undefined && x.t >= idleAt + 300);
      const offDuring = seenOff(during);
      check(during.length > 0 && !offDuring.length, `while a reply streams in and its markdown is laid out again, the log stays within ${NEAR}px of its end`,
        { frames: during.length, off: offRuns(during).slice(0, 5), seen: offDuring.slice(0, 3) });
      const working = during.filter((x) => x.work);
      check(working.length > 0 && working.every((x) => x.workIn === 'log' && x.workLast) && after.length > 0 && after.every((x) => !x.work),
        "the working line shows at the log's end while the turn runs, and goes once it has ended", { working: working.length, where: [...new Set(during.map((x) => `${x.workIn}:${x.workLast}`))], after: after.length && after[after.length - 1].work });
      const lines = s.filter((x) => x.reply && x.reply.off !== null);
      const lastLine = lastOf(lines);
      const moved = lines.filter((x) => Math.abs(x.reply.off - lastLine.reply.off) > SAME);
      check(!!lastLine && lastLine.reply.acts && !moved.length, "when the turn ends and the reply gets Copy, Bookmark and its usage, the reply's first line does not move",
        { moved: moved.slice(0, 2).map((x) => ({ t: x.t, off: x.reply.off })), last: lastLine && lastLine.reply });
      check(!!lastLine && !seenOff(s.filter((x) => x.reply && x.reply.acts)).length && lastLine.end <= NEAR, `the log stays within ${NEAR}px of its end`, { last: lastLine && lastLine.end, off: offRuns(s.filter((x) => x.reply && x.reply.acts)) });
      check(!flowOf(s).length, 'nothing on the page overlaps or leaves it on any frame', flowOf(s).slice(0, 3));
      check(!s.some((x) => x.implement), 'Implement this plan? never shows on an OpenCode page', s.filter((x) => x.implement).length);
      await away();
      await shot('lay-01-streamed-end', { features: ['layout while a turn comes in'], part: EDITOR,
        expect: 'An OpenCode conversation scrolled to its end: "Stream a reply." then a reply "Here is how the run went:" with a two-item list, a paragraph with bold words, code and a link, a small table of two steps and "Streamed to its end.", then Copy and Bookmark under it, its time and usage on that line; the message box at the bottom, nothing cut off between the reply and the box.' });
    });

    // LA3. A turn while the log is scrolled up: the row being read keeps its place.
    await part('LA3', async () => {
      await c.f.evaluate(() => {
        const l = document.getElementById('log');
        l.scrollTop = Math.max(0, Math.round(l.scrollHeight / 3));
        l.dispatchEvent(new Event('scroll'));
        const lb = l.getBoundingClientRect();
        const row = [...l.children].find((n) => n.getClientRects().length && n.getBoundingClientRect().top >= lb.top + 20);
        if (row) row.setAttribute('data-lay-anchor', '');
      });
      await sleep(500);
      await watch(c.f, { anchor: true });
      await sendFromHost(A, [{ type: 'text', delta: 'A reply ', replyId: 'msg_la_3' }, { wait: 400 }, { type: 'text', delta: 'while you read above.', replyId: 'msg_la_3' }, { wait: 300 }], 'Reply while I read.');
      await c.ended('while you read above.');
      await sleep(500);
      const s = (await stopWatch(c.f)).filter((x) => x && !x.error);
      keep('la3-scrolled-up', s);
      const last = lastOf(s);
      const moved = s.filter((x) => !near(x.anchor, last.anchor));
      check(!!last && !!last.anchor && last.end > NEAR && s.some((x) => x.work) && !moved.length,
        'with the log scrolled up, the row being read keeps its place while the working line appears and disappears and the reply arrives',
        { moved: moved.slice(0, 2).map((x) => ({ t: x.t, anchor: x.anchor })), last: last && { anchor: last.anchor, end: last.end }, working: s.filter((x) => x.work).length });
      await c.f.evaluate(() => { const a = document.querySelector('[data-lay-anchor]'); if (a) a.removeAttribute('data-lay-anchor'); });
    });

    // LA4. The plan bar comes, changes and goes; a note shows over the box.
    await part('LA4', async () => {
      await toEnd(c.f);
      await watch(c.f);
      const marks = [];
      const at = async (what) => { await sleep(700); marks.push([what, await c.f.evaluate(() => Math.round(performance.now()))]); };
      await c.f.evaluate((m) => window.postMessage({ type: 'planBar', summary: m }, '*'), SUMMARY);
      await at('bar');
      await c.f.evaluate((m) => window.postMessage({ type: 'planBar', summary: m }, '*'), CHANGED);
      await at('changed');
      await c.f.evaluate(() => window.postMessage({ type: 'note', text: 'A note over the message box, for the layout check.' }, '*'));
      await at('note');
      await away();
      await shot('lay-02-plan-and-note', { features: ['plan bar and note over the box'], part: EDITOR,
        expect: 'An OpenCode conversation at its end: above the message box a one-line plan bar with its bubbles and "Check it", and a line of small text "A note over the message box, for the layout check." between the log and the bar; the last reply of the log fully in view above them, nothing overlapping.' });
      await c.f.evaluate(() => window.postMessage({ type: 'note', text: '' }, '*'));
      await at('no note');
      await c.f.evaluate(() => window.postMessage({ type: 'planBar', summary: null }, '*'));
      await at('no bar');
      const s = (await stopWatch(c.f)).filter((x) => x && !x.error);
      keep('la4-plan-note', { marks, samples: s });
      const settled = marks.map(([what, tm]) => [what, s.filter((x) => x.t <= tm).pop()]);
      const want = { bar: (x) => !!x.plan && !x.note, changed: (x) => !!x.plan && !x.note, note: (x) => !!x.plan && !!x.note, 'no note': (x) => !!x.plan && !x.note, 'no bar': (x) => !x.plan && !x.note };
      check(settled.every(([what, x]) => !!x && want[what](x) && x.end <= NEAR), `the plan bar and the note come and go above the message box, and the log stays within ${NEAR}px of its end each time`,
        settled.map(([what, x]) => [what, x && { plan: x.plan, note: x.note, end: x.end }]));
      check(!seenOff(s).length, 'the log is never off its end for two frames in a row while the bar and the note change', offRuns(s).slice(0, 5));
      const heights = [...new Set(s.filter((x) => x.plan).map((x) => x.plan[3]))];
      check(heights.length === 1, 'the plan bar is one line high and keeps that height as its text changes', heights);
      check(!flowOf(s).length, 'neither overlaps the log or the message box, nor leaves the page', flowOf(s).slice(0, 3));
    });

    // LA5. The / list, the @ list and the model menu over the box.
    await part('LA5', async () => {
      await toEnd(c.f);
      await watch(c.f, { floats: true });
      const before = await c.f.evaluate(partsNow, { floats: true });
      const opens = [];
      for (const [what, open, id] of [['the / list', () => c.f.fill('#input', '/'), 'menu'], ['the @ list', () => c.f.fill('#input', '@'), 'menu'],
        ['the model menu', () => c.f.click('#model'), 'modelMenu']]) {
        await open();
        const shown = await until(() => c.f.evaluate((x) => { const e = document.getElementById(x); return e && !e.hidden && e.getClientRects().length > 0 ? true : null; }, id).catch(() => null), 8000);
        await sleep(400);
        opens.push([what, !!shown, await c.f.evaluate(partsNow, { floats: true })]);
        await c.f.press('#input', 'Escape').catch(() => {});
        await c.f.fill('#input', '');
        await c.f.press('#input', 'Escape').catch(() => {});
        await until(() => c.f.evaluate((x) => (document.getElementById(x).hidden ? true : null), id).catch(() => null), 3000);
        await sleep(200);
      }
      const s = (await stopWatch(c.f)).filter((x) => x && !x.error);
      keep('la5-menus', { before, opens, samples: s });
      for (const [what, shown, x] of opens) {
        check(shown && near(x.log, before.log) && near(x.box, before.box) && Math.abs(x.top - before.top) <= SAME && x.end <= NEAR,
          `${what} opens over the message box and moves neither the log, its scroll nor the box`, { shown, before: { log: before.log, box: before.box, top: before.top }, open: { log: x.log, box: x.box, top: x.top, end: x.end, menu: x.menu, modelMenu: x.modelMenu } });
      }
      const moved = s.filter((x) => !near(x.log, before.log) || !near(x.box, before.box) || Math.abs(x.top - before.top) > SAME);
      check(!moved.length, 'neither the log nor the box moves on any frame while a list is open', moved.slice(0, 2).map((x) => ({ t: x.t, log: x.log, box: x.box, top: x.top })));
      check(!flowOf(s).length, 'each list stays inside the page', flowOf(s).slice(0, 3));
    });

    // LA6. Images pasted into the box.
    await part('LA6', async () => {
      await require('./window').pickModel(c.f, 'fake/fake-large');
      await until(() => c.f.evaluate(() => document.getElementById('model').dataset.current === 'fake/fake-large' || null).catch(() => null), 15000);
      await toEnd(c.f);
      await watch(c.f, { att: true });
      const paste = (b64, name) => c.f.evaluate(([data, n]) => {
        const bytes = Uint8Array.from(atob(data), (x) => x.charCodeAt(0));
        const dt = new DataTransfer();
        dt.items.add(new File([bytes], n, { type: 'image/png' }));
        const box = document.getElementById('input');
        box.focus();
        box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      }, [b64, name]);
      const count = (n) => until(() => c.f.evaluate((k) => (document.querySelectorAll('#attachments .att-image').length === k ? true : null), n).catch(() => null), 10000);
      /* As many as a message takes (media/chat.js MAX_IMAGES), with names too long for all of them to fit the row. */
      const colours = [[220, 40, 40], [40, 160, 60], [40, 80, 220], [200, 160, 20], [140, 60, 180], [20, 160, 160], [230, 120, 30], [120, 120, 120]];
      const added = [];
      for (let i = 0; i < colours.length; i++) {
        await paste(solidPng(...colours[i], 32, 32).toString('base64'), `a-square-pasted-into-the-box-with-a-rather-long-name-${i + 1}.png`);
        added.push(!!(await count(i + 1)));
        await sleep(300);
      }
      const full = await c.f.evaluate(partsNow, { att: true });
      await away();
      await shot('lay-03-attachments', { features: ['images in the box'], part: EDITOR,
        expect: 'An OpenCode conversation at its end; in the message box, above where you type, small image chips in two or three lines that fill the box\'s width, as many to a line as fit at about half of it each, each with a coloured thumbnail, its name cut short with "…" before its number and ".png", and a remove button; the last line holds the last chips pasted, ending with the one numbered 8, and the chips before them are above, out of sight, a scroll up in that strip. Not: a chip whose name ends without its number and ".png", a line with a chip cut short and empty room beside it, a chip past the box\'s right edge.' });
      const removed = [];
      for (let i = colours.length; i > 0; i--) {
        await c.f.evaluate(() => { const x = [...document.querySelectorAll('#attachments button[data-remove^="img:"]')].pop(); if (x) x.click(); });
        removed.push(!!(await count(i - 1)));
        await sleep(300);
      }
      const s = (await stopWatch(c.f)).filter((x) => x && !x.error);
      keep('la6-attachments', s);
      const heights = [];
      for (const x of s) if (x.box && (!heights.length || Math.abs(heights[heights.length - 1] - x.box[3]) > SAME)) heights.push(x.box[3]);
      check(added.every(Boolean) && removed.every(Boolean), 'eight pasted images show in the box one after the other, and each is removed by its remove button', { added, removed });
      const kinds = heights.filter((h, i) => heights.findIndex((g) => Math.abs(g - h) <= SAME) === i);
      check(kinds.length <= ATT_LINES + 1 && heights[0] === heights[heights.length - 1],
        `the box grows only as a line of images starts, to at most ${ATT_LINES} lines, not for each image, and comes back to its height once the last is removed`, { heights });
      const lines = (full && full.attLines) || [];
      const seen = lines.filter((l) => l.seen).length;
      check(!!full && full.chips.length === 8 && lines.length > 1 && seen >= Math.min(2, lines.length) && seen <= ATT_LINES && lines[lines.length - 1].seen
          && full.chips.every((r) => r[0] >= full.att[0] - SAME && r[0] + r[2] <= full.att[0] + full.att[2] + SAME) && !!full.attScroll && full.attScroll[0] <= full.attScroll[1] + 1,
        `the images wrap into lines within the row's width, two to ${ATT_LINES} of them in sight, the last one added among them, the rest a scroll up, the row not scrolling sideways`,
        { att: full && full.att, lines, scroll: full && full.attScroll });
      check(!!full && lines.every((l) => !l.cut || l.room <= 1),
        'no image\'s name is cut short while its line has room left', lines);
      check(!!full && (full.attEnds || []).length === 8 && full.attEnds.every(([end, whole], i) => end === `${i + 1}.png` && whole),
        'each image\'s name keeps its number and extension whole, as the Claude Code panel\'s new look keeps them', full && full.attEnds);
      check(!seenOff(s).length && lastOf(s).end <= NEAR, `the log stays within ${NEAR}px of its end as the box grows and shrinks`, offRuns(s).slice(0, 5));
      check(!flowOf(s).length, 'nothing overlaps or leaves the page', flowOf(s).slice(0, 3));
      await require('./window').pickModel(c.f, 'fake/fake-small').catch(() => {});
    });

    // LA7. An image in a reply, drawn once it has been read.
    await part('LA7', async () => {
      const file = path.join(folder, 'lay-chart.png');
      fs.writeFileSync(file, solidPng(30, 120, 200, 360, 220));
      await toEnd(c.f);
      await watch(c.f, { img: true });
      const words = `Here is the chart:\n\n![chart](${file.split(path.sep).join('/')})\n\nThat is the chart.`;
      await c.play([{ type: 'text', delta: words, replyId: 'msg_la_7' }], null, 'Show the chart.');
      await c.ended('That is the chart.');
      const drawn = await until(() => c.f.evaluate(() => { const i = [...document.querySelectorAll('#log img.reply-image')].pop(); return i && i.complete && i.naturalHeight > 0 && !i.hidden ? true : null; }).catch(() => null), 15000);
      await sleep(800);
      const s = (await stopWatch(c.f)).filter((x) => x && !x.error);
      keep('la7-reply-image', s);
      const shown = s.filter((x) => x.imgDone);
      const last = lastOf(s);
      check(!!drawn && shown.length > 0 && !seenOff(shown).length && last.end <= NEAR, `once the reply's image is drawn, the log is within ${NEAR}px of its end`,
        { drawn, off: offRuns(shown).slice(0, 3), last: last && { end: last.end, img: last.img } });
      check(!!last && !!last.img && last.img[2] <= last.log[2] + SAME, 'and the image is not wider than the log', last && { img: last.img, log: last.log });
    });

    // LA8. Opening a call's card at the end of the log.
    await part('LA8', async () => {
      const lines = Array.from({ length: 30 }, (_, i) => `file-${i + 1}.txt`).join('\n');
      await c.play([{ type: 'toolCall', id: 'la-ls', name: 'bash', input: { command: 'ls', description: 'List the files' } }, { wait: 100 },
        { type: 'toolResult', id: 'la-ls', content: lines, isError: false }], 'The files are listed.', 'List the files.');
      await c.ended('The files are listed.');
      await toEnd(c.f);
      const marked = await c.f.evaluate(() => { const r = [...document.querySelectorAll('#log .tool')].pop(); if (r) r.setAttribute('data-lay-card', ''); return !!r; });
      /* A command's card with output may already be open, so it is closed first and then opened at the log's end. */
      if (await c.f.evaluate(() => { const r = document.querySelector('[data-lay-card]'); return !!r && r.classList.contains('open'); })) {
        await c.f.click('[data-lay-card] .tool-head');
        await until(() => c.f.evaluate(() => (!document.querySelector('[data-lay-card]').classList.contains('open') ? true : null)).catch(() => null), 5000);
      }
      await toEnd(c.f);
      await watch(c.f, { card: true });
      await sleep(200);
      const head = await c.f.$('[data-lay-card] .tool-head');
      if (head) await head.click();
      await sleep(800);
      const opened = await c.f.evaluate(partsNow, { card: true });
      await sendFromHost(A, [{ type: 'text', delta: 'One more line after the card.', replyId: 'msg_la_8' }], 'Say one more line.');
      await c.ended('One more line after the card.');
      await sleep(800);
      const s = (await stopWatch(c.f)).filter((x) => x && !x.error);
      keep('la8-card', s);
      const first = s.find((x) => x.cardHead);
      const before = first && first.cardHead;
      const untilNext = s.filter((x) => x.t <= opened.t);
      const headMoved = untilNext.filter((x) => x.cardHead && before && Math.abs(x.cardHead[1] - before[1]) > SAME);
      check(marked && !!head && !!first && opened.card && opened.card[3] > first.card[3] + 50 && !headMoved.length,
        "opening a call's card near the end of the log grows it below its head, which stays where it was", { before: first && first.card, opened: opened.card, moved: headMoved.slice(0, 2).map((x) => ({ t: x.t, head: x.cardHead })) });
      const last = lastOf(s);
      check(!!last && last.end <= NEAR, `and the next update brings the log back to within ${NEAR}px of its end`, last && { end: last.end });
      await c.f.evaluate(() => { const r = document.querySelector('[data-lay-card]'); if (r) r.removeAttribute('data-lay-card'); });
    });

    // LA9. What floats over the log.
    await part('LA9', async () => {
      await c.f.evaluate(() => {
        const l = document.getElementById('log');
        l.scrollTop = Math.max(0, l.scrollHeight - l.clientHeight - 600);
        l.dispatchEvent(new Event('scroll'));
      });
      await sleep(600);
      await c.f.evaluate(() => {
        const l = document.getElementById('log');
        const lb = l.getBoundingClientRect();
        const row = [...l.children].find((n) => n.getClientRects().length && n.getBoundingClientRect().top >= lb.top + 60);
        if (row) row.setAttribute('data-lay-anchor', '');
      });
      await watch(c.f, { floats: true, anchor: true });
      const base = await c.f.evaluate(partsNow, { floats: true, anchor: true });
      const seen = [['Jump to the latest message', base.toBottom, base]];
      await c.f.click('#navBtn').catch(() => {});
      await sleep(600);
      const outline = await c.f.evaluate(partsNow, { floats: true, anchor: true });
      seen.push(['the list of your messages', outline.outline, outline]);
      await c.f.click('#navBtn').catch(() => {});
      await sleep(400);
      await c.f.hover('#ring').catch(() => {});
      await sleep(600);
      const ctx = await c.f.evaluate(partsNow, { floats: true, anchor: true });
      seen.push(['the context box', ctx.ctxBox, ctx]);
      await away();
      await sleep(600);
      const s = (await stopWatch(c.f)).filter((x) => x && !x.error);
      keep('la9-floats', { base, outline, ctx, samples: s });
      /* Your message pinned at the top of the log, as its reply is read with the message itself scrolled away above. */
      await c.f.evaluate(() => {
        const l = document.getElementById('log');
        const u = [...l.querySelectorAll('.msg.user')].find((m) => /List the layout notes/.test(m.textContent));
        if (u) { l.scrollTop = Math.round(u.getBoundingClientRect().top - l.getBoundingClientRect().top + l.scrollTop + u.offsetHeight + 300); l.dispatchEvent(new Event('scroll')); }
      });
      await sleep(800);
      const pinned = await c.f.evaluate(partsNow, { floats: true });
      seen.push(['your pinned message', pinned.pinned, { ...pinned, anchor: base.anchor, top: base.top }]);
      for (const [what, shown, x] of seen) {
        check(!!shown && near(x.log, base.log) && x.sh === base.sh && near(x.anchor, base.anchor) && x.top === base.top, `${what} shows over the log and moves neither the log nor a row of it`,
          { shown, log: [base.log, x.log], height: [base.sh, x.sh], anchor: [base.anchor, x.anchor], top: [base.top, x.top] });
      }
      const moved = s.filter((x) => x.t <= ctx.t && (!near(x.anchor, base.anchor) || !near(x.log, base.log) || x.sh !== base.sh));
      check(!moved.length, 'neither the log nor the row being read moves on any frame while what floats over the log comes and goes', moved.slice(0, 2).map((x) => ({ t: x.t, anchor: x.anchor, log: x.log, height: x.sh })));
      check(!flowOf(s).length, 'and what floats stays inside the page', flowOf(s).slice(0, 3));
      await c.f.evaluate(() => { const a = document.querySelector('[data-lay-anchor]'); if (a) a.removeAttribute('data-lay-anchor'); });
      await toEnd(c.f);
    });


    // LA10. In the tab.
    await part('LA10 tab', async () => {
      await editRow(c.f, (steps, words) => c.play(steps, null, words),
        () => until(() => c.f.evaluate(() => (document.body.dataset.status === 'idle' && /lay-table/.test(document.getElementById('log').textContent)) || null).catch(() => null), 30000), 'in a tab',
        async () => { await away(); await shot('lay-04-edit-tab', { features: ['edit change at the log end'], part: EDITOR,
          expect: 'An OpenCode conversation at its end: its last row an edit of lay-table.txt with its change of twelve lines, removed lines in red and added lines in green, whole, above the message box, nothing cut off between them.' }); });
    });

    // LA11. Opened again with a long message of yours, and with Focus view on.
    await part('LA11', async () => {
      await c.play([{ type: 'text', delta: 'That was a long message.' }], null, FOLD);
      await c.ended('That was a long message.');
      await setting('agentTower.chat.focusView', true);
      await sleep(500);
      await closeTab(A);
      await gone(A);
      const rec = await recordOpen(byId(A), () => openIt(A), { arg: { user: 'Fold line 1 of', tools: true }, after: 2000 });
      keep('la11-reopen', rec.samples);
      const s = seenLog(rec.samples);
      const last = lastOf(s);
      const heights = [...new Set(s.filter((x) => x.user !== null).map((x) => x.user))];
      check(!!last && last.user !== null && heights.length === 1, 'a reopened conversation has your long message folded from the first visible frame of its log', { heights, frames: s.length });
      const calls = [...new Set(s.map((x) => x.calls))];
      check(!!last && calls.length === 1 && calls[0] === 0, 'and with Focus view on, its calls hidden from that frame', { calls, frames: s.length });
      check(!flowOf(s).length, 'nothing on it overlaps or leaves the page', flowOf(s).slice(0, 3));
      await setting('agentTower.chat.focusView', was.focus);
      c.f = rec.f || await c.again();
      await until(() => c.f.evaluate(() => !document.body.classList.contains('focus-view') || null).catch(() => null), 10000);
    });

    // LA12. The window reloaded with the conversation's tab in front.
    await part('LA12', async () => {
      await call('await vscode.commands.executeCommand("workbench.action.closeOtherEditors"); return true;').catch(() => {});
      await front(`agenttowerchat-session:/${A}`);
      await sleep(500);
      const rec = await recordReload(A, String(flash.readNow), null, (l) => l.rows > 0 && l.seen && !l.opening, true);
      check(rec.up === true, 'the window reloads', rec.up);
      const tl = { found: rec.f ? 1 : null, opened: rec.up, paint: rec.paint, samples: rec.samples };
      keep('la12-reload', tl);
      console.log(`  note  opencode-layout ${flash.summary('reload', { ...tl, origin: 0, frames: [] })}`);
      flash.judge(check, 'after a reload', tl);
      flash.judgeSteady(check, 'after a reload', tl);
      c.f = await c.again(30000);
    });
  } finally {
    if (c) await c.close();
  }

  // LA10. In the sidebar.
  await part('LA10 sidebar', async () => {
    const where = await ext('return api.test.sidebar();').catch(() => null);
    const sidePart = SIDE_PARTS[(where || {}).viewId] || null;
    await call('return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");').catch(() => {});
    const id = await until(async () => { const s = (await ext('return api.test.sidebar();').catch(() => null)) || {}; return s.current || null; }, 20000);
    const f = id ? await frameWith(page, '#input', 30000, id) : null;
    check(!!f, 'a conversation opens in the sidebar', { id });
    if (!f) return;
    try {
      const play = async (steps, words) => { await f.fill('#input', `${words}\nPlay: ${JSON.stringify(steps)}`); await f.press('#input', 'Enter'); };
      const ended = () => until(() => f.evaluate(() => (document.body.dataset.status === 'idle' && /lay-table/.test(document.getElementById('log').textContent)) || null).catch(() => null), 30000);
      const width = await f.evaluate(() => innerWidth);
      console.log(`  note  opencode-layout: the sidebar's page is ${width}px wide`);
      await play([{ type: 'text', delta: FILLER }], 'List the layout notes.');
      await until(() => f.evaluate(() => (document.body.dataset.status === 'idle' && /Layout note 50/.test(document.getElementById('log').textContent)) || null).catch(() => null), 30000);
      await editRow(f, play, ended, 'in the sidebar', async () => { await away(); await shot('lay-05-edit-sidebar', { features: ['edit change at the log end'], part: sidePart,
        expect: 'The side bar shows an OpenCode conversation at its end, its last row an edit of lay-table.txt with its change of twelve lines folded or wrapped to the side bar\'s width, whole, above the message box, nothing cut off between them.' }); });
    } finally {
      await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    }
  });

  /* A conversation of the fake backend's record (chat/test/vscode/fake-backend.js) copied under a new id in folder `cwd`
     with `more` added: the new id. The record is in the window's AGENT_TOWER_CHAT_HOME, which a run on a corpus leaves
     unset, and then in /tmp, the fake backend's own default. */
  const copyRecord = (from, cwd, more = {}) => {
    const file = [path.join(chatHome, 'fake-backend.json'), path.join('/tmp', 'fake-backend.json')].find((f) => fs.existsSync(f)) || path.join(chatHome, 'fake-backend.json');
    const db = JSON.parse(fs.readFileSync(file, 'utf8'));
    const s = db.sessions[from];
    if (!s) return '';
    const id = `ses_lay${Date.now().toString(16)}`;
    db.sessions[id] = { ...JSON.parse(JSON.stringify(s)), id, cwd, title: more.title || s.title, createdAt: Date.now(), lastActiveAt: Date.now(), ...more };
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(db));
    fs.renameSync(`${file}.tmp`, file);
    return id;
  };
  const git = (args, cwd = folder) => cp.spawnSync('git', ['-c', 'user.name=Layout check', '-c', 'user.email=layout@example.com', '-c', 'init.defaultBranch=main', ...args], { cwd, encoding: 'utf8' });

  // LA13. A conversation in a worktree of the workspace folder's repository.
  await part('LA13', async () => {
    const hadGit = fs.existsSync(path.join(folder, '.git'));
    const dir = path.join(folder, WORKTREE);
    try {
      const steps = hadGit ? [] : [['init'], ['add', '-A'], ['commit', '-m', 'Layout check']];
      steps.push(['worktree', 'add', '-b', WORKTREE, dir]);
      const said = steps.map((a) => { const r = git(a); return [a.join(' '), r.status, (r.stderr || '').trim().slice(0, 200)]; });
      check(said.every(([, code]) => code === 0) && fs.existsSync(dir), 'the workspace folder is a repository with a worktree in a folder of its own', said);
      const c2 = await oc.open(t);
      if (!c2) return;
      await c2.play([{ type: 'text', delta: FILLER }], 'The worktree notes are listed.', 'List the worktree notes.');
      await c2.ended('The worktree notes are listed.');
      await c2.close();
      await gone(c2.id);
      const id = copyRecord(c2.id, dir, { title: 'In a worktree' });
      await ext('return api.test.sessionsChanged();').catch(() => {});
      const rec = await recordOpen(byId(id), () => openIt(id), { after: 2500 });
      keep('la13-worktree', rec.samples);
      const s = seenLog(rec.samples);
      const last = lastOf(s);
      check(!!last && !!last.wt && /In worktree/.test(last.wtText) && last.wtText.includes(WORKTREE), 'a conversation in a worktree opens with the In worktree bar naming it', last && { wt: last.wt, text: last.wtText });
      check(rec.samples.some((x) => x && /\bworktree\b/.test(x.opening || '')), 'its page keeps the log hidden while it asks git about the worktree', [...new Set(rec.samples.map((x) => x && x.opening))]);
      const without = s.filter((x) => !x.wt);
      const moved = s.filter((x) => !near(x.mid, last.mid) || x.firstOff !== last.firstOff);
      check(s.length > 0 && !without.length && !moved.length, 'the In worktree bar is above the log from the first frame it is seen, and the log does not move',
        { frames: s.length, without: without.slice(0, 2).map((x) => ({ t: x.t, mid: x.mid })), moved: moved.slice(0, 2).map((x) => ({ t: x.t, mid: x.mid, first: x.firstOff })), last: last && { mid: last.mid, first: last.firstOff } });
      check(!flowOf(s).length, 'the bar and the log do not overlap, nor leave the page', flowOf(s).slice(0, 3));
      await away();
      await shot('lay-06-worktree', { features: ['worktree bar'], part: EDITOR,
        expect: `An OpenCode conversation "In a worktree" in its tab: right under the header a thin bar with a branch icon, "In worktree", "${WORKTREE}" and an Open button at its right, then the log with "List the worktree notes." and its list, the message box at the bottom.` });
      await closeTab(id);
      await gone(id);
    } finally {
      git(['worktree', 'remove', '--force', dir]);
      git(['branch', '-D', WORKTREE]);
      if (!hadGit) fs.rmSync(path.join(folder, '.git'), { recursive: true, force: true });
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  // LA14. A conversation busy in the conversation host, with its tab restored on reload.
  await part('LA14', async () => {
    try {
      await setting('agentTower.chat.runInBackground', true);
      await reloaded();
      check(await ext('return api.test.usesHost();') === true, 'with agentTower.chat.runInBackground on, the chat pages use the conversation host');
      const h = await oc.open(t);
      if (!h) return;
      await h.play([{ type: 'text', delta: FILLER }], 'The host notes are listed.', 'List the host notes.');
      await h.ended('The host notes are listed.');
      await h.play([{ type: 'text', delta: 'Working in the background.' }, { wait: 80000 }, { type: 'text', delta: 'Done in the background.' }], null, 'Work for a while.');
      await until(() => h.f.evaluate(() => /Working in the background/.test(document.getElementById('log').textContent) || null).catch(() => null), 15000);
      await setting('agentTower.chat.runInBackground', false);
      /* As the window reloads, the tab in front is rebuilt, and this time it knows the host has the conversation. */
      const rec = await recordReload(h.id, String(partsNow), {}, (l) => l.midSeen && !l.opening && l.rows > 0);
      check(rec.up === true, 'the window reloads with the setting off', rec.up);
      keep('la14-held', rec.samples);
      const s = seenLog(rec.samples);
      const last = lastOf(s);
      check(!!last && !!last.held, "the restored tab of a conversation the host is busy with shows its history under the read-only banner", last && { held: last.held, opening: last.opening, rows: last.rows });
      check(rec.samples.some((x) => x && /\bheld\b/.test(x.opening || '')), 'its page keeps the log hidden until the banner is in place', [...new Set(rec.samples.map((x) => x && x.opening))]);
      const without = s.filter((x) => !x.held);
      const moved = s.filter((x) => !near(x.mid, last.mid) || x.firstOff !== last.firstOff);
      check(s.length > 0 && !without.length && !moved.length, 'the read-only banner is above the log from the first frame it is seen, and the log does not move',
        { frames: s.length, without: without.slice(0, 2).map((x) => ({ t: x.t, mid: x.mid })), moved: moved.slice(0, 2).map((x) => ({ t: x.t, mid: x.mid, first: x.firstOff })), last: last && { mid: last.mid, first: last.firstOff } });
      check(!flowOf(s).length, 'the banner and the log do not overlap, nor leave the page', flowOf(s).slice(0, 3));
      await away();
      await shot('lay-07-held', { features: ['read-only banner'], part: EDITOR,
        expect: 'An OpenCode conversation in its tab, restored after a reload, under a banner with a lock icon saying it runs in the Agent Tower background process and opens here once done, with a Try again button; under the banner the log with "List the host notes.", its list and "Work for a while." with "Working in the background.".' });
      const opened = await until(async () => {
        const g = await frameWith(page, '#input', 3000, h.id).catch(() => null);
        return g && await g.evaluate(() => (!document.getElementById('heldBar') && /Done in the background/.test(document.getElementById('log').textContent)) || null).catch(() => null);
      }, 120000);
      check(!!opened, 'once the turn there has ended, the tab opens the conversation here with its last reply');
      await closeTab(h.id);
    } finally {
      await setting('agentTower.chat.runInBackground', was.background);
      if (await ext('return api.test.usesHost();').catch(() => null)) await reloaded().catch(() => {});
    }
  });
}

module.exports = { run: sideLeftAsFound(run), partsNow, flowProblems };
