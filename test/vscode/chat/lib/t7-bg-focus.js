// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Focus view's folded row of a Claude Code turn, for test/vscode/chat/run.js on the fake backend, with Focus view on
 * (agentTower.chat.focusView). The stand-in claude program's turn t7-bg-focus reads a file and then thinks: the turn's
 * row says "Thinking…" and its one tool call, with the dot of a turn at work, and the working line names no call. The
 * thought folds with the calls on either side of it, as the Claude Code panel folds every step between two texts
 * (media/focus-folds.js), so the turn has one row: while the tests run in the foreground it says "Running a command…"
 * and "2 tool calls", with a Run in background button under it; the button, pressed from the keyboard, moves the tests
 * to the background, the button goes and the keyboard's focus moves on to the row, which says "2 tool calls" until the
 * turn's last reply comes, as the panel writes a fold that has not settled. Once the turn has ended with the tests still
 * running the row says "Read a file, started a command" and its dot is a hollow ring; when they end it says "Read a
 * file, ran a command" with a filled dot. Enter on the row shows its steps and Enter on its Collapse row folds them
 * again, the focus moving from that row to the turn's row. The next
 * turn, t7-bg-lint, lints in the foreground, and Claude Code says it could not move that call: the row gives the reason
 * at its left, over where the button was, until the call ends.
 */
const path = require('path');
const kit = require('./t7-bg-kit');
const { FOCUS } = require('../helper/stand-in-turns/t7-bg-focus');
const { LINT } = require('../helper/stand-in-turns/t7-bg-lint');
const { NOT_MOVED } = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'media', 'focus-view.js'));

const ASK = '[turn:t7-bg-focus] Read the README and run the tests.';
const LINT_ASK = '[turn:t7-bg-lint] Lint the sources.';
/* What Focus view shows where Run in background was, when Claude Code could not move the call. */
const NOT_FOUND = NOT_MOVED.notFound;

/* The page's Focus view rows, last turn last, and where the keyboard's focus is. */
function readFocus() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  const lines = [...document.querySelectorAll('#log .focus-line')].map((l) => {
    const bg = l.nextElementSibling && l.nextElementSibling.classList.contains('focus-bg') ? l.nextElementSibling : null;
    const btn = bg ? bg.querySelector('.focus-bg-btn') : null;
    const s = getComputedStyle(l, '::before');
    /* Where the reason's words start, compared with where the row's own words start. */
    const noteEl = bg ? bg.querySelector('.focus-bg-note') : null;
    const wordsEl = l.querySelector('.focus-words');
    let noteFromWords = null;
    if (noteEl && wordsEl && noteEl.textContent.trim()) {
      const range = document.createRange();
      range.selectNodeContents(noteEl);
      noteFromWords = Math.round(range.getBoundingClientRect().left - wordsEl.getBoundingClientRect().left);
    }
    return { classes: l.className, words: text(l.querySelector('.focus-words')), rest: text(l.querySelector('.focus-rest')), restShown: shown(l.querySelector('.focus-rest')),
      bg: shown(bg), button: shown(btn), note: bg ? text(bg.querySelector('.focus-bg-note')) : '', noteFromWords, focused: document.activeElement === l,
      expanded: l.getAttribute('aria-expanded') === 'true', after: l.previousElementSibling ? text(l.previousElementSibling).slice(0, 80) : '',
      dot: { borderWidth: s.borderTopWidth, borderStyle: s.borderTopStyle, borderColor: s.borderTopColor, background: s.backgroundColor } };
  });
  const ends = [...document.querySelectorAll('#log .focus-end')].filter(shown).length;
  /* The working line's parts that name calls (chat.js renderStatus), which a Claude Code page leaves out. */
  const clock = [...document.querySelectorAll('#status .tool-clock')].filter(shown).map(text).filter(Boolean);
  return { on: document.body.classList.contains('focus-view'), lines, ends, clock, status: document.body.dataset.status || '', hasFocus: document.hasFocus(),
    active: document.activeElement ? `${document.activeElement.tagName}.${document.activeElement.className}` : '', log: text(document.getElementById('log')) };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const c = await kit.conversation(t, 'focus');
  if (!c) return;
  const read = () => c.f.evaluate(readFocus);
  const last = (v) => v.lines[v.lines.length - 1] || null;
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.focusView").globalValue;');
  try {
    await setting('agentTower.chat.focusView', true);
    const on = await until(async () => ((await read()).on ? true : null), 10000, 200);
    if (!check(!!on, 'agentTower.chat.focusView turns Focus view on in the Claude Code page', await read())) return;

    // F1. The model thinks between two calls: "Thinking…" and the one call so far.
    await c.send(ASK);
    const thinking = await until(async () => { const v = await read(); const l = last(v); return l && l.words === 'Thinking…' ? v : null; }, 60000, 200);
    const v1 = thinking || await read();
    const l1 = last(v1);
    check(!!thinking && l1.rest === '1 tool call' && l1.restShown && /\bstate-running\b/.test(l1.classes),
      'while the model thinks between two calls the turn\'s folded row says "Thinking…" and "1 tool call", with the dot of a turn at work', { view: v1, received: c.received() });
    check(v1.clock.length === 0, 'the working line names no call at its right end, as the Claude Code panel\'s spinner row', { clock: v1.clock });
    await shot('t7-bg-focus-01-thinking', { features: ['claude-focus-view-rows'], part: kit.EDITOR,
      expect: `A Claude Code chat tab in Focus view: the message "${ASK}", the reply "${FOCUS.opening}", and under it one folded row "Thinking…" followed by "1 tool call" in grey and a chevron, its dot a filled orange dot (at work); under that the working line, an orange "···" and a word ending in "…", with nothing at its right end; no call rows and no thought shown.` });

    // F2. The tests run in the foreground: "Running a command…" with Run in background under the row.
    c.open(FOCUS.think);
    const movable = await until(async () => { const v = await read(); const l = last(v); return l && l.button && /^Running a command/.test(l.words) ? v : null; }, 30000, 200);
    const v2 = movable || await read();
    check(!!movable && v2.lines.length === 1 && last(v2).rest === '2 tool calls' && !last(v2).note,
      'while the tests run in the foreground the turn\'s one row, the thought folded in it, says "Running a command…" and "2 tool calls", with a Run in background button under it and no reason beside it', v2);
    check(v2.clock.length === 0, 'nor while a command runs', { clock: v2.clock });
    await shot('t7-bg-focus-02-run-in-background', { features: ['claude-focus-view-rows'], part: kit.EDITOR,
      expect: `The same Focus view: the reply "${FOCUS.opening}", then one folded row, a small grey time line over its words "Running a command…" and "2 tool calls" in grey; no thought's row; under it, at the right end, a "Run in background" button with no grey text beside it; under that the working line with nothing at its right end.` });
    if (!movable) return;

    // F3. Run in background from the keyboard: the tests move, the button goes and the focus moves to the turn's row,
    // where it stays once the turn's last reply has come; the row says it started a command, with a hollow ring.
    await c.f.focus('#log .focus-bg:not([hidden]) .focus-bg-btn');
    await c.f.press('#log .focus-bg:not([hidden]) .focus-bg-btn', 'Enter');
    const moved = await until(async () => { const v = await read(); const l = last(v); return l && !l.bg && l.words === '2 tool calls' ? v : null; }, 30000, 200);
    const vm = moved || await read();
    check(!!moved && (!vm.hasFocus || last(vm).focused), 'once the tests have moved to the background and Run in background has gone, the keyboard\'s focus, on that button as it went, is on the turn\'s row',
      { moved: !!moved, hasFocus: vm.hasFocus, active: vm.active, row: last(vm) });
    c.open(FOCUS.reply);
    const started = await until(async () => {
      const v = await read(); const l = last(v);
      return v.status === 'idle' && v.log.includes(FOCUS.closing) && l && l.words === 'Read a file, started a command' ? v : null;
    }, 30000, 200);
    const v3 = started || await read();
    const l3 = last(v3);
    check(!!started && /\bgoes-on\b/.test(l3.classes) && kit.hollow(l3.dot) && !l3.bg,
      'with the turn over and the tests running on in the background, the turn\'s row says "Read a file, started a command", its dot a hollow ring, and Run in background is gone', v3);
    check(!v3.hasFocus || l3.focused, 'the keyboard\'s focus stays on the turn\'s row once the turn\'s last reply has come',
      { hasFocus: v3.hasFocus, active: v3.active, rowAfterBefore: last(vm).after, rowAfterNow: l3.after });
    await shot('t7-bg-focus-03-started', { features: ['claude-focus-view-rows'], part: kit.EDITOR,
      expect: `Focus view: under the message and the reply "${FOCUS.opening}", one folded row with a small grey time line over its words "Read a file, started a command" and a chevron, its dot a hollow orange ring, the row holding the keyboard's focus (a focus outline around it); no thought's row, no Run in background button and no grey reason; the reply "${FOCUS.closing}" under the row; the pill "1 task" under the message box.` });

    // F4. The tests end: the row says what was done, with a filled dot.
    c.open(FOCUS.end, 'completed');
    const ran = await until(async () => { const l = last(await read()); return l && l.words === 'Read a file, ran a command' && !/\bgoes-on\b/.test(l.classes) ? l : null; }, 30000, 200);
    check(!!ran && kit.filled(ran.dot), 'once the tests end the row says "Read a file, ran a command", with a filled dot', ran || last(await read()));

    // F5. The turn's steps opened and folded again from the keyboard: Enter on the row shows them, ended by a Collapse
    // row; Enter on that row folds them, the row goes and the keyboard's focus moves on to the turn's row.
    await c.f.press('#log .focus-line', 'Enter');
    const opened = await until(async () => { const v = await read(); return v.ends === 1 && v.lines.length === 1 && v.lines[0].expanded ? v : null; }, 10000, 200);
    if (check(!!opened, 'Enter on the row shows its steps, ended by a Collapse row', opened || await read())) {
      await c.f.press('#log .focus-end', 'Enter');
      const folded = await until(async () => { const v = await read(); return v.ends === 0 && v.lines.length === 1 && !v.lines[0].expanded ? v : null; }, 10000, 200);
      const vf = folded || await read();
      check(!!folded && (!vf.hasFocus || vf.lines[0].focused), 'Enter on the Collapse row folds the calls again, and the keyboard\'s focus, on that row as it went, is on the turn\'s row',
        { folded: !!folded, hasFocus: vf.hasFocus, active: vf.active, row: vf.lines[0] });
    }

    // F6. A call Claude Code says it could not move: the reason at the row's left, over where the button was, the button
    // gone, worded as in the Claude Code panel's new look.
    await c.send(LINT_ASK);
    const lint = await until(async () => { const v = await read(); const l = last(v); return v.lines.length >= 2 && l.button && /^Running a command/.test(l.words) ? v : null; }, 60000, 200);
    if (!check(!!lint, 'the next turn\'s row has Run in background while its lint runs in the foreground', lint || await read())) return;
    const lines = lint.lines.length;
    await c.f.evaluate((n) => { document.querySelectorAll('#log .focus-line')[n - 1].nextElementSibling.querySelector('.focus-bg-btn').click(); }, lines);
    const refused = await until(async () => { const v = await read(); const l = last(v); return l && l.note === NOT_FOUND ? v : null; }, 15000, 200);
    const v5 = refused || await read();
    check(!!refused && last(v5).bg && !last(v5).button && last(v5).noteFromWords !== null && Math.abs(last(v5).noteFromWords) <= 4,
      'when Claude Code did not move the call, the row says why at its left, where the folded row\'s words start, and the button is gone', v5);
    await shot('t7-bg-focus-04-not-moved', { features: ['claude-focus-view-rows'], part: kit.EDITOR,
      expect: `Focus view: the first turn's one row "Read a file, ran a command" with a filled green dot; then the message "${LINT_ASK}" and its turn's folded row "Running a command…", under it the grey text "${NOT_FOUND}" starting where the row's words start, and no Run in background button.` });
    c.open(LINT.gate);
    const over = await until(async () => { const v = await read(); return v.status === 'idle' && v.log.includes(LINT.closing) && !last(v).bg ? v : null; }, 30000, 200);
    check(!!over, 'once the call ends the reason goes with it', over || await read());
    await kit.clean(t, c, 'focus view');
  } finally {
    await setting('agentTower.chat.focusView', was).catch(() => {});
    await c.close();
  }
}

module.exports = { run, ASK, LINT_ASK };
