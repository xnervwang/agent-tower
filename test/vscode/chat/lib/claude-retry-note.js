// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The working line of a Claude Code turn whose model call is retried, as the Claude Code panel's new look writes its
 * spinner row and the note under it (media/retry-note.js, retry-note.css), for test/vscode/chat/run.js on the stand-in
 * claude program (lib/t6-asks-claude.js). The step sends the page the retries that the mapper builds from the program's
 * api_retry messages (api.test.dispatchTo): one with no answer from the server, attempt 7 of 15 in 15 s, whose row
 * reads "No answer from the server" in the strong ink with its dots in the warning colour and not moving, with no time
 * after it, and whose note under it reads "Retrying in 15s · attempt 7 of 15" in the quiet ink at 12/13 of the chat's
 * size, starting where the row's words start, the row keeping 0.175 of the chat's size over its words and under the
 * note as the panel pads a spinner row that wraps; one for an overloaded server, its dots in the quiet ink; and one
 * that names no reason, the turn's usual verb on the row and the note under it. It does so in a dark and in a light
 * theme, the colours compared with the theme's tokens as the page resolves them, then ends the turn and closes the
 * conversation.
 */
const { open } = require('./t6-asks-claude');

/* What the page shows of its working line: the row's words and time, the note, their colours, sizes and places. */
function readLine() {
  const s = document.getElementById('status');
  if (!s || s.hidden) return null;
  const word = s.querySelector('.st-word');
  const time = s.querySelector('.st-time');
  const dots = s.querySelector('.st-dots');
  const note = s.querySelector(':scope > .st-note');
  /* The tokens as the page resolves them, on a part of the line so that it inherits what the line does. */
  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;font-size:calc(var(--vscode-chat-font-size, 13px) * 12 / 13)';
  s.append(probe);
  const tok = (v) => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };
  const want = { quiet: tok('--cc-quiet'), warn: tok('--cc-warning-mark'), strong: tok('--cc-ink-strong'), size: parseFloat(getComputedStyle(probe).fontSize) };
  probe.remove();
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, bottom: r.bottom }; };
  const ns = note && getComputedStyle(note);
  return {
    cls: s.className, retry: s.dataset.retry || '', still: s.hasAttribute('data-retry-still'), want,
    word: word ? word.textContent : '', wordColor: word ? getComputedStyle(word).color : '', wordBox: word ? box(word) : null,
    time: time && !time.hidden ? time.textContent : '',
    dots: dots ? getComputedStyle(dots).color : '', dotMoves: dots && dots.firstElementChild ? getComputedStyle(dots.firstElementChild).animationName : '',
    note: note ? note.textContent : '', noteColor: ns ? ns.color : '', noteSize: ns ? parseFloat(ns.fontSize) : 0, noteNums: ns ? ns.fontVariantNumeric : '',
    notePad: ns ? parseFloat(ns.paddingLeft) : 0,
    noteBox: note ? box(note) : null,
    row: (() => { const r = s.getBoundingClientRect(), rs = getComputedStyle(s); return { top: r.top, bottom: r.bottom, height: r.height, padTop: parseFloat(rs.paddingTop), padBottom: parseFloat(rs.paddingBottom), size: parseFloat(rs.fontSize) }; })(),
  };
}

/* t: { page, call, ext, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, ext, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const conv = await open(t, 'claude-retry-note');
  if (!conv) return;
  const { id } = conv;
  const c = conv.page;
  const give = (ev) => ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { at: Date.now(), ...ev } });
  try {
    await give({ type: 'turnStart', turnId: 'retry-note' });
    for (const [name, light] of [['dark', false], ['light', true]]) {
      if (light) {
        await theme('Default Light Modern');
        check(!!await until(() => c.evaluate(() => (document.body.classList.contains('vscode-light') ? true : null)), 15000), 'the page takes the light theme');
      }
      await give({ type: 'retry', attempt: 7, maxAttempts: 15, waitMs: 15000, reason: 'noAnswer', hears: true, error: { kind: 'unavailable', message: 'unknown' } });
      const none = await until(async () => { const x = await c.evaluate(readLine); return x && x.retry === 'warns' && x.note ? x : null; }, 10000);
      check(!!none && none.word === 'No answer from the server' && none.time === '' && /^Retrying in 1[45]s · attempt 7 of 15$/.test(none.note),
        `${name}: with no answer from the server the row says so, without the time, and the note under it the wait and the attempt of how many`, none);
      check(!!none && none.dots === none.want.warn && none.wordColor === none.want.strong && none.still && none.dotMoves === 'none',
        `${name}: its dots are in the warning colour and stand still, its words in the strong ink`, none);
      check(!!none && none.noteColor === none.want.quiet && Math.abs(none.noteSize - none.want.size) <= 0.5 && /tabular-nums/.test(none.noteNums),
        `${name}: the note is in the quiet ink at 12/13 of the chat's size, in figures of one width`, none);
      check(!!none && !!none.noteBox && !!none.wordBox && Math.abs(none.noteBox.left + none.notePad - none.wordBox.left) <= 0.5 && none.noteBox.top >= none.wordBox.bottom - 0.5,
        `${name}: the note is on a line of its own under the row, its words starting where the row's words start`, none && { note: none.noteBox, pad: none.notePad, word: none.wordBox });
      /* As the panel pads a spinner row that wraps: 0.175 of the chat's size over the row's words and under the note, 42px
         in all at the chat's 13px. */
      const off = (a, b) => Math.abs(a - b) <= 0.5;
      check(!!none && off(none.row.padTop, none.row.size * 0.175) && off(none.row.padBottom, none.row.size * 0.175) && off(none.wordBox.top - none.row.top, none.row.padTop)
        && off(none.row.bottom - none.noteBox.bottom, none.row.padBottom), `${name}: with the note under it the row keeps 0.175 of the chat's size over its words and under the note`,
      none && { row: none.row, word: none.wordBox, note: none.noteBox });
      if (none) {
        const look = { features: ['claude retry note'], part: '#workbench\\.parts\\.editor', settle: 0,
          expect: `A Claude Code conversation in a ${name} theme, no message sent, so the empty page's mark and Recent sessions stay in the middle. At the top of the log the working line reads "No answer from the server" with three small dots before it in a muted amber, not orange, and no time after it; on the line under it, in smaller grey figures that start under the "N" of "No", "Retrying in 15s · attempt 7 of 15" (or 14s). No "Retrying, attempt", no "unknown" anywhere.` };
        if (light) await shot('claude-retry-note-02-light', look);
        else await shot('claude-retry-note-01-dark', look);
      }
      await give({ type: 'retry', attempt: 8, maxAttempts: 15, waitMs: 4000, reason: 'overloaded', hears: true });
      const busy = await until(async () => { const x = await c.evaluate(readLine); return x && x.retry === 'quiet' ? x : null; }, 10000);
      check(!!busy && busy.word === 'Server overloaded' && busy.dots === busy.want.quiet && /^Retrying in [34]s · attempt 8 of 15$/.test(busy.note),
        `${name}: an overloaded server is named with the dots in the quiet ink`, busy);
      await give({ type: 'retry', attempt: 2, maxAttempts: 10, waitMs: 30000 });
      const plain = await until(async () => { const x = await c.evaluate(readLine); return x && !x.retry && /attempt 2 of 10$/.test(x.note) ? x : null; }, 10000);
      check(!!plain && /…$/.test(plain.word) && !plain.still && /^Retrying in (30|29)s · attempt 2 of 10$/.test(plain.note),
        `${name}: a retry that names no reason keeps the turn's word and moving dots, with the note under it`, plain);
      await give({ type: 'retry', attempt: 0 });
      const gone = await until(async () => { const x = await c.evaluate(readLine); return x && !x.note && !x.retry ? x : null; }, 10000);
      check(!!gone && /…$/.test(gone.word), `${name}: once the retried call starts the note goes and the row is the turn's again`, gone);
    }
  } finally {
    await theme(themeWas).catch(() => {});
    await give({ type: 'turnEnd', turnId: 'retry-note', reason: 'endTurn' }).catch(() => {});
    await conv.close();
  }
}

module.exports = { run };
