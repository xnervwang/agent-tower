// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The room a Claude Code page keeps under the row its log ends with at rest, scrolled to its end (media/chat.js
 * markLines, media/chat.css), for test/vscode/chat/run.js on the stand-in claude program (lib/t3-replies-common.js), in
 * an editor tab in Dark 2026: the same room under each kind of row, clear of the bar's fading strip, so that the
 * conversation's end does not sit on it.
 *   LE1  after a reply, the reply marked as the log's end, its row's foot 40px over the message box's top
 *   LE2  after /copy, its note marked and the reply no longer, the note's foot as far over the box
 *   LE3  after a finished compaction, its line's row marked, its foot as far over the box
 *   LE4  rows put in after them as the page builds them: under a call whose subagent's steps are not shown and under an
 *        answered question's form as much room before a reply as under an open call's box, and before another call as
 *        much as before; none of them marked as the log's end
 * A block as high as two pages goes in at the log's start first, so that the log scrolls and its end is at the bar.
 * Lengths within a pixel, as the log's end is laid out at whole pixels of the bar's height. What is put in is taken
 * out again, the theme put back as it was.
 */
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');

const SUMMARY = 'The user asked for one word, and it was given.';
const near = (a, b, d = 1) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
/* The bar's fading strip (24px) and the room over it. */
const ROOM = 40;

/* In the page: the log scrolled to its end, the message box's top, the row the log ends with and its mark, the last
   reply's row and its Copy button, the last note of the panel's own and the last compaction's line; null while a turn
   runs. */
function readEnd() {
  const log = document.getElementById('log');
  if (!log || document.body.dataset.status !== 'idle') return null;
  log.scrollTop = log.scrollHeight;
  const box = document.getElementById('composer').getBoundingClientRect();
  const shown = (e) => !!e && e.getClientRects().length > 0;
  const rows = [...log.children].filter((e) => e.id !== 'status' && e.id !== 'queued' && shown(e));
  const end = rows[rows.length - 1] || null;
  const last = (sel) => [...log.querySelectorAll(sel)].filter(shown).pop() || null;
  const reply = last(':scope > .msg.reply');
  const copy = reply ? reply.querySelector(':scope > .reply-acts > .reply-act') : null;
  const note = last(':scope > .notice.panel-note');
  const line = last(':scope > .compaction.status-completed > .compaction-line');
  const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, mid: (b.top + b.bottom) / 2 }; };
  const marked = [...log.querySelectorAll(':scope > [data-log-end]')].map((e) => e.className.split(' ').slice(0, 3).join('.'));
  return { boxTop: box.top, end: end ? { cls: end.className, mark: end.hasAttribute('data-log-end'), margin: getComputedStyle(end).marginBottom, ...r(end) } : null,
    reply: r(reply), copy: r(copy), copyShown: copy ? getComputedStyle(copy).opacity : '', note: r(note), line: r(line), marked, atEnd: log.scrollTop + log.clientHeight >= log.scrollHeight - 1 };
}

/* In the page: rows built as the page builds them put in at the log's end, before the working line: each kind of
   boxed row once before a reply and once before another call; their room under them and their mark. */
function probeRooms() {
  const log = document.getElementById('log');
  const status = document.getElementById('status');
  const mk = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); const e = t.content.firstElementChild; e.classList.add('le-probe'); return e; };
  const kinds = {
    subagent: () => mk('<div class="tool tl has-prompt"><div class="tool-head"><span class="tool-name">Task</span></div><div class="tool-body" style="display:block"><pre>prompt</pre></div></div>'),
    question: () => mk('<div class="question settled tl"><div class="q-form"><div>Which one?</div><div>A</div></div></div>'),
    open: () => mk('<div class="tool tl open"><div class="tool-head"><span class="tool-name">Bash</span></div><div class="tool-body" style="display:block"><pre>out</pre></div></div>'),
  };
  const out = {};
  for (const [name, make] of Object.entries(kinds)) {
    const before = make();
    before.dataset.next = 'reply';
    const reply = mk('<div class="msg reply tl"><div class="md"><p>Words.</p></div></div>');
    const other = make();
    other.dataset.next = 'row';
    const call = mk('<div class="tool tl"><div class="tool-head"><span class="tool-name">Read</span></div></div>');
    log.insertBefore(before, status);
    log.insertBefore(reply, status);
    log.insertBefore(other, status);
    log.insertBefore(call, status);
    out[name] = { reply: getComputedStyle(before).paddingBottom, row: getComputedStyle(other).paddingBottom, mark: before.hasAttribute('data-log-end') || other.hasAttribute('data-log-end') };
  }
  return out;
}

/* In the page: a block at the log's start, as high as two pages, so that the log scrolls. */
function padStart() {
  const log = document.getElementById('log');
  const pad = document.createElement('div');
  pad.className = 'le-probe';
  pad.style.height = `${2 * innerHeight}px`;
  log.prepend(pad);
  return true;
}

function probeClear() {
  for (const e of document.querySelectorAll('#log > .le-probe')) e.remove();
  return true;
}

/* t: { page, call, ext, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme('Dark 2026');
  const c = await common.open(t, 'log-end-room');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const settle = async (want) => {
    await pointerAway(page, c.f, until);
    return until(async () => { const x = await c.f.evaluate(readEnd).catch(() => null); return x && x.atEnd && x.end && want(x) ? x : null; }, 20000, 300);
  };
  try {
    await c.send('Reply with the single word READY');
    check(!!(await c.ended('READY')), 'the stand-in answers a first message', await c.state().catch(() => null));
    await c.f.evaluate(padStart);

    // LE1. A reply at the end.
    const a = await settle((x) => x.end.mark && /\breply\b/.test(x.end.cls));
    if (check(!!a, 'the reply the log ends with is marked as its end', a || await c.f.evaluate(readEnd).catch(() => null))) {
      check(near(a.boxTop - a.end.bottom, ROOM) && a.copyShown === '1' && a.boxTop - a.copy.bottom > 24 + 8,
        `its row's foot ${ROOM}px over the message box (${(a.boxTop - a.end.bottom).toFixed(2)}px), Copy and Bookmark shown at rest clear of the bar's fading strip`,
        { boxTop: a.boxTop, copy: a.copy, reply: a.reply, margin: a.end.margin });
      await shot('log-end-room-01-reply', { features: ['log-end-room'], part: common.EDITOR,
        expect: 'A Claude Code chat tab in Dark 2026 after one turn, scrolled to its end: the message "Reply with the single word READY", the reply "READY" with its Copy and Bookmark buttons under it, and between those buttons and the message box a clear gap, wider than the buttons are high. Not: the buttons pressed against the message box or half faded into the strip over it.' });
    }

    // LE2. /copy's note at the end.
    await c.f.fill('#input', '/copy');
    await c.f.press('#input', 'Enter');
    await until(async () => ((await c.f.evaluate(() => { const m = document.getElementById('menu'); return !m || m.hidden || !m.getClientRects().length; }).catch(() => false)) ? true : null), 10000, 100);
    if ((await c.f.evaluate(() => document.getElementById('input').value).catch(() => '')).trim()) await c.f.press('#input', 'Enter');
    const b = await settle((x) => x.end.mark && /\bpanel-note\b/.test(x.end.cls));
    if (check(!!b, "the note /copy leaves at the end is marked as the log's end, and the reply over it no longer", b || await c.f.evaluate(readEnd).catch(() => null))) {
      check(b.marked.length === 1, 'one row marked', b.marked);
      check(near(b.boxTop - b.note.bottom, ROOM), `the note's foot as far over the message box as the reply's was (${(b.boxTop - b.note.bottom).toFixed(2)}px)`, { boxTop: b.boxTop, note: b.note, margin: b.end.margin });
    }

    // LE3. A finished compaction at the end.
    await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id: c.id, ev: { type: 'compaction', status: 'completed', trigger: 'manual', preTokens: 21000, summary: SUMMARY } });
    const d = await settle((x) => x.end.mark && /\bcompaction\b/.test(x.end.cls) && !!x.line);
    if (check(!!d, "a finished compaction's line at the end is marked as the log's end", d || await c.f.evaluate(readEnd).catch(() => null))) {
      check(d.marked.length === 1, 'one row marked', d.marked);
      check(near(d.boxTop - d.end.bottom, ROOM) && d.boxTop - d.line.bottom > 24 + 8, `its row's foot as far over the message box (${(d.boxTop - d.end.bottom).toFixed(2)}px), its line clear of the bar's fading strip`,
        { boxTop: d.boxTop, line: d.line, row: d.end, margin: d.end.margin });
      await shot('log-end-room-02-compaction', { features: ['log-end-room'], part: common.EDITOR,
        expect: 'The same tab scrolled to its end: under the reply "READY" the grey line "Copied to clipboard (5 characters, 1 line)" with a short dash before it, then a centred grey line between two wavy lines saying the conversation was compacted, and under it a clear gap before the message box. Not: the compaction\'s line pressed against the box or faded into the strip over it.' });
    }

    // LE4. The room under boxed rows before a reply.
    const p = await c.f.evaluate(probeRooms).catch((e) => ({ error: String(e) }));
    if (check(!!p && !p.error, 'the probe rows go in', p)) {
      check(p.subagent.reply === '14.5px' && p.question.reply === '14.5px' && p.open.reply === '14.5px',
        "under a call whose subagent's steps are not shown and under an answered question's form 14.5px before a reply, as under an open call's box", p);
      check(p.subagent.row === '9.6px' && p.question.row === '9.6px' && ['9.5px', '9.6px'].includes(p.open.row), 'and before another call the room they had (9.6px; an open call 9.5px or 9.6px)', p);
      check(!p.subagent.mark && !p.question.mark && !p.open.mark, "none of them marked as the log's end", p);
    }
    await c.f.evaluate(probeClear).catch(() => {});
  } finally {
    await c.f.evaluate(probeClear).catch(() => {});
    await c.close();
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, readEnd };
