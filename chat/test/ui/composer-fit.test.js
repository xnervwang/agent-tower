// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for media/composer-fit.js: in a narrow message box whose buttons do not fit on the line under the model's name,
 * as in a side bar, the parts that go up to the model's line or are left out, in the Claude Code panel's order: the
 * prompt cache's minutes, the context ring and the cache's watch, the pill's last word, the / button with the buttons
 * beside it. The steps are checked on a model of the row that lays its parts out on lines as chat.css does, with the
 * widths of a Claude Code page in a side bar 289 and 240 pixels wide; chat.css's rules for each step, and the page's
 * loading the script, on the files.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('../../media/composer-fit');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = read('media', 'chat.css');
const SCRIPT = read('media', 'composer-fit.js');
const { at: pageAt } = require('./page-order');

/* chat.css's second set of rules for the narrow box: the steps'. Both sets answer to --fit-lines too, which a wider box
   whose row does not fit gets (composer-fit-wide.test.js). */
const STEP_RULES = (() => {
  const at = CSS.indexOf('@container composer (max-width: 400px) or style(--fit-lines: 1) {', CSS.indexOf('@container composer (max-width: 400px) or style(--fit-lines: 1) {') + 1);
  return at < 0 ? '' : CSS.slice(at, CSS.indexOf('\n}\n', at) + 2);
})();

const GAP = 2;
/* The mode's icon and its gaps before its words, and the send button after them: the room the send group takes
   besides the mode's words. */
const MODE_PARTS = 48;
/* The pill's font: 7em of it is what the panel counts the pill as needing. */
const PILL_EM = 13;

/*
 * A row `width` pixels wide inside, in the page's order: +, /, the ring, the model's name (`model` wide), the pill
 * (`pill` wide with its last word, `word` of it), the spacer, the cache's watch (`clock` wide while `warm` and showing
 * its minutes, 26 once `cold`, none with `cold` and `warm` both false), the information, Focus view and sound buttons,
 * and the send group with the mode's words (`mode` wide). Laid out as chat.css does: the buttons' line, then the
 * model's name with what went up after it and the pill last, each broken into lines where its parts' own widths do not
 * fit; on a line the send group grows to its own width before the spacer does, and the pill grows from 52px to its own.
 * `look(steps)` reads it as composer-fit.js reads the page, `lines(steps)` gives the lines from the bottom up.
 */
function rowOf({ width, model = 105, pill = 0, word = 55, warm = true, cold = false, clock = 44, mode = 46 }) {
  function layout(steps) {
    const has = (s) => steps.includes(s);
    const up = (s) => steps.length > 0 && has(s);
    const part = (name, w, more = {}) => ({ name, w, ...more });
    const clockPart = warm && !(has('countdown')) ? part('clock', clock) : cold ? part('clock', 26) : null;
    const pillNeed = pill - (has('word') ? word : 0);
    const buttons = [part('attach', 26), up('menu') ? null : part('slash', 26), up('readings') ? null : part('ring', 26), part('spacer', 0, { grow: 1 }),
      up('readings') ? null : clockPart, ...['info', 'focus', 'sound'].map((n) => (up('menu') ? null : part(n, 26))),
      part('send', 54, { grow: 999999, max: MODE_PARTS + mode })].filter(Boolean);
    const upper = [part('model', model), up('menu') ? part('slash', 26) : null, up('readings') ? part('ring', 26) : null, up('readings') ? clockPart : null,
      ...['info', 'focus', 'sound'].map((n) => (up('menu') ? part(n, 26) : null)), pill ? part('pill', 52, { grow: 1, max: pillNeed }) : null].filter(Boolean);
    const lines = [];
    for (const group of [buttons, upper]) {
      let line = null;
      for (const p of group) {
        const used = line ? line.reduce((n, q) => n + q.w + GAP, 0) : 0;
        if (!line || used + p.w > width) lines.push(line = []);
        line.push({ ...p });
      }
    }
    for (const line of lines) {
      let free = width - line.reduce((n, q) => n + q.w, 0) - GAP * (line.length - 1);
      for (const q of line.filter((x) => x.max).sort((a, b) => b.grow - a.grow)) { const add = Math.max(0, Math.min(free, q.max - q.w)); q.w += add; free -= add; }
      for (const q of line) q.w = Math.min(q.w, width);
    }
    return { lines, pillNeed };
  }
  const where = (lines, name) => lines.findIndex((l) => l.some((p) => p.name === name));
  const get = (lines, name) => lines.flat().find((p) => p.name === name);
  function look(steps) {
    const { lines, pillNeed } = layout(steps);
    const send = get(lines, 'send');
    const shown = send.w - MODE_PARTS;
    const modelLine = lines[where(lines, 'model')];
    const end = modelLine.reduce((n, q) => n + q.w + GAP, 0) - GAP;
    const p = get(lines, 'pill');
    const onLine = p && modelLine.includes(p);
    const over = p ? Math.max(0, pillNeed - p.w) : 0;
    const give = onLine ? Math.max(0, p.w - 7 * PILL_EM) : 0;
    const giveNoWord = onLine ? Math.max(give, !steps.includes('word') ? word - over - 1 : 0) : 0;
    const c = get(lines, 'clock');
    return { off: where(lines, 'send') !== where(lines, 'attach'), modeCut: Math.max(0, mode - shown), modeShown: shown, font: 13,
      warm: !!c && warm && !steps.includes('countdown'), readings: 28 + (c ? c.w + GAP : 0), room: width - end + give, roomNoWord: width - end + giveNoWord,
      wordCut: !!p && !steps.includes('word') && over > 1,
      /* What an earlier reading of the row gave, so that the same model checks it too. */
      pillCut: !!p && over > 1, modelCut: get(lines, 'model').w < model, upWrapped: where(lines, 'pill') > where(lines, 'model'), modelLines: lines.length,
      has: { countdown: warm, readings: true, word: !!pill, menu: true } };
  }
  const named = (steps) => layout(steps).lines.map((l) => l.filter((q) => q.name !== 'spacer').map((q) => q.name));
  const widths = (steps) => Object.fromEntries(layout(steps).lines.flat().map((q) => [q.name, q.w]));
  return { look, lines: named, widths, pillNeed: (steps) => layout(steps).pillNeed };
}

const SIDE = 234;
const NARROWER = 185;

test('289 pixels wide with nothing selected the cache\'s minutes go and the ring goes up; the / button stays on the buttons\' line where the mode, Manual, is cut by no more than it shows', () => {
  const row = rowOf({ width: SIDE });
  const steps = F.lower(row.look);
  assert.deepEqual(steps, ['countdown', 'readings']);
  assert.deepEqual(row.lines(steps), [['attach', 'slash', 'info', 'focus', 'sound', 'send'], ['model', 'ring']]);
  const m = row.look(steps);
  assert.ok(m.modeCut > 0 && m.modeCut <= m.modeShown, `the mode cut short, by no more than it shows (${m.modeCut} of ${m.modeCut + m.modeShown})`);
  /* A mode with words short enough to fit keeps them, and nothing else moves. */
  assert.deepEqual(F.lower(rowOf({ width: SIDE, mode: 28 }).look), ['countdown', 'readings']);
});

test('289 pixels wide with lines selected the pill says "3 lines" after the ring, whole, on the model\'s line', () => {
  const row = rowOf({ width: SIDE, pill: 135 });
  const steps = F.lower(row.look);
  assert.deepEqual(steps, ['countdown', 'readings', 'word']);
  assert.deepEqual(row.lines(steps), [['attach', 'slash', 'info', 'focus', 'sound', 'send'], ['model', 'ring', 'pill']]);
  assert.ok(row.widths(steps).pill >= row.pillNeed(steps), '"3 lines" whole');
  assert.equal(row.widths(steps).model, 105, 'the model\'s name whole');
});

test('289 pixels wide with the cache cold and lines selected, the ring and the watch go up and the pill is cut short, not the model\'s name', () => {
  const row = rowOf({ width: SIDE, pill: 135, warm: false, cold: true });
  const steps = F.lower(row.look);
  assert.deepEqual(steps, ['readings', 'word']);
  assert.deepEqual(row.lines(steps), [['attach', 'slash', 'info', 'focus', 'sound', 'send'], ['model', 'ring', 'clock', 'pill']]);
  const w = row.widths(steps);
  assert.equal(w.model, 105, 'the model\'s name whole');
  assert.ok(w.pill < row.pillNeed(steps) && w.pill >= 52, `the pill cut short (${w.pill} of ${row.pillNeed(steps)})`);
  /* As the model lays them out, chat.css: the name in its own width and the pill growing into what is left. */
  assert.doesNotMatch(STEP_RULES, /\.model-pill \{[^}]*flex:/, 'the name given no flex of its own once steps are taken');
  assert.doesNotMatch(STEP_RULES, /\.ctx-pill \{[^}]*flex: none/, 'the pill not held whole');
});

test('346 pixels wide with lines selected and a mode as long as OpenCode\'s Ask before edits, the ring goes up before the pill\'s word, as the panel picks: the ring takes less room than the mode lacks', () => {
  const row = rowOf({ width: 302, model: 197, pill: 135, warm: false, cold: false, mode: 121.3 });
  const first = row.look([]);
  assert.ok(first.readings < first.modeCut, `leaving the pill's word out first is not picked: the ring's ${first.readings}px is less than the mode's ${first.modeCut}px cut`);
  const steps = F.lower(row.look);
  assert.deepEqual(steps, ['readings', 'word']);
  assert.deepEqual(row.lines(steps), [['attach', 'slash', 'info', 'focus', 'sound', 'send'], ['model', 'ring', 'pill']]);
  const w = row.widths(steps);
  assert.equal(w.model, 197, 'the model\'s name whole');
  assert.ok(w.pill < row.pillNeed(steps) && w.pill >= 52, `"3 lines" cut short on the model's line, as the panel's pill may be down to 52px (${w.pill} of ${row.pillNeed(steps)})`);
  const m = row.look(steps);
  assert.ok(m.modeCut < first.modeCut && m.modeCut <= m.modeShown, `the mode cut by less once the ring is up, and by no more than it shows, so / stays (${m.modeCut} of ${m.modeCut + m.modeShown})`);
});

test('240 pixels wide with lines selected, three lines with every part whole: the buttons beside / and the pill over the model\'s name, / and the ring', () => {
  const row = rowOf({ width: NARROWER, pill: 135 });
  const steps = F.lower(row.look);
  assert.deepEqual(steps, ['countdown', 'readings', 'menu', 'word']);
  assert.deepEqual(row.lines(steps), [['attach', 'send'], ['model', 'slash', 'ring'], ['info', 'focus', 'sound', 'pill']]);
  const w = row.widths(steps);
  const m = row.look(steps);
  assert.ok(w.model === 105 && w.pill >= row.pillNeed(steps) && m.modeCut === 0 && !m.off, 'the model\'s name, "3 lines" and the mode whole, the send button on its line');
});

test('240 pixels wide with nothing selected, the same three lines without the pill, the mode whole', () => {
  const row = rowOf({ width: NARROWER });
  const steps = F.lower(row.look);
  assert.deepEqual(steps, ['countdown', 'readings', 'menu']);
  assert.deepEqual(row.lines(steps), [['attach', 'send'], ['model', 'slash', 'ring'], ['info', 'focus', 'sound']]);
  assert.equal(row.look(steps).modeCut, 0);
});

/*
 * The row of a page in a side bar 262 pixels wide, as the window lays it out: inner edges at 22 and 240 pixels, parts
 * 26 wide with gaps of 2, and the send button 4 after the mode. The buttons' line holds +, / and the ring, the spacer,
 * the information, Focus view and sound buttons, the mode (`mode` wide, enough for its words, 32 of it besides the
 * words) and the send button. Over it is the model's name (`model` wide), then whatever went up, in the page's order
 * (/, the ring, the other buttons); each starts a new line above when the line it would go on is full. `look(steps)`
 * reads the row as composer-fit.js reads the page, its lines counted from the name's up.
 */
function sideCellOf({ left = 22, right = 240, model, mode }) {
  const MODE_OWN = 32;
  return (steps) => {
    const up = (s) => steps.includes(s);
    const before = left + (3 - (up('menu') ? 1 : 0) - (up('readings') ? 1 : 0)) * 28;
    const room = right - 26 - 4 - (before + 2 + (up('menu') ? 0 : 3) * 28);
    const shown = Math.max(0, Math.min(mode, room) - MODE_OWN);
    const upper = [['model', model], ...(up('menu') ? [['slash', 26]] : []), ...(up('readings') ? [['ring', 26]] : []),
      ...(up('menu') ? [['info', 26], ['focus', 26], ['sound', 26]] : [])];
    const lines = [[]];
    let x = left, nameEnd = left;
    for (const [name, w] of upper) {
      if (x > left && x + w > right) { lines.push([]); x = left; }
      lines[lines.length - 1].push(name);
      x += w + 2;
      if (lines.length === 1) nameEnd = x - 2;
    }
    return { off: room < MODE_OWN, modeCut: Math.max(0, mode - MODE_OWN - shown - 1), modeShown: shown, font: 13, warm: false, readings: 28,
      room: right - nameEnd, roomNoWord: right - nameEnd, wordCut: false, lines };
  };
}

test('at 262 pixels an OpenCode page in Ask before edits moves up the ring and then / with the buttons beside it, as the panel does there for any mode that loses more than it still shows, its own Manual included; only a mode as short as Auto stays shortened on the buttons\' line', () => {
  /* An OpenCode page as the window lays it out: its name with its variant is 197.4px and Ask before edits 121.3px, too
     wide for the buttons' line, so the send button is pushed off it. The ring has no room after the name but goes up
     anyway, leaving the mode none of its words; then / and the buttons beside it go up, because the mode still loses
     more than it shows, onto a line over the name, since the name's line has no room for them either. That makes three
     lines, with the mode whole. */
  const opencode = sideCellOf({ model: 197.4, mode: 121.3 });
  assert.equal(opencode([]).off, true, 'the send button off the buttons\' line before any step');
  const steps = F.lower(opencode);
  assert.deepEqual(steps, ['readings', 'menu']);
  assert.deepEqual(opencode(steps).lines, [['model'], ['slash', 'ring', 'info', 'focus', 'sound']]);
  assert.equal(opencode(steps).modeCut, 0, 'Ask before edits whole');
  /* A Claude Code page at the same width, with a 109.7px name. Manual (72.2px) takes the same two steps and three
     lines, some buttons after the name and the rest over it, as the panel's footer does in Manual. Auto (57.7px) takes
     only the ring's step and two lines; the mode is cut to its first letter, losing no more than it still shows, as in
     the panel's footer in Auto. */
  const manual = sideCellOf({ model: 109.7, mode: 72.2 });
  assert.deepEqual(F.lower(manual), ['readings', 'menu']);
  assert.deepEqual(manual(['readings', 'menu']).lines, [['model', 'slash', 'ring', 'info'], ['focus', 'sound']]);
  const auto = sideCellOf({ model: 109.7, mode: 57.7 });
  assert.deepEqual(F.lower(auto), ['readings']);
  const a = auto(['readings']);
  assert.deepEqual(a.lines, [['model', 'ring']]);
  assert.ok(a.modeCut > 0 && a.modeCut <= a.modeShown && a.modeShown === 14, `Auto loses no more than it still shows (${a.modeCut} of ${a.modeCut + a.modeShown})`);
  /* The same OpenCode name with a mode as short as Auto: the ring has no room after the name and goes up over it,
     and the mode then loses no more than it still shows, as the panel lays out its own footer with so long a name. */
  const shortMode = sideCellOf({ model: 197.4, mode: 57.7 });
  assert.deepEqual(F.lower(shortMode), ['readings']);
  assert.deepEqual(shortMode(['readings']).lines, [['model'], ['ring']]);
});

test('in a box where the buttons fit under the model\'s name, as with an editor beside the chat, nothing moves', () => {
  assert.deepEqual(F.lower(rowOf({ width: 337 }).look), []);
  assert.deepEqual(F.lower(rowOf({ width: 337, pill: 135 }).look), []);
  /* The pill cut alone, with the buttons fitting, is said in fewer words. */
  assert.deepEqual(F.lower(rowOf({ width: 337, model: 230, pill: 135 }).look), ['word']);
});

/*
 * The row of a page 346 pixels wide, as it is laid out in the window: the row's inner edges at 22 and 324 pixels, its
 * parts 26 wide with gaps of 2, the send button 4 after the mode. The buttons' line: +, / and the ring, the spacer, the
 * buttons in `more` (the information, Focus view and sound buttons, and a side bar's history button), the cache's watch
 * where `clock`, the mode (`mode` wide as its words need, 32 of it besides the words) and the send button. The model's
 * name (`model` wide) over it, with the ring and the watch after it once they go up. `look(steps)` reads it as
 * composer-fit.js reads the page.
 */
function cellOf({ left = 22, right = 324, model, mode, more = 3, clock = false }) {
  const MODE_OWN = 32;
  return (steps) => {
    const up = steps.includes('readings');
    const watch = clock ? 28 : 0;
    const before = left + 3 * 28 - (up ? 28 : 0);
    const room = right - 26 - 4 - (more * 28 + (up ? 0 : watch)) - (before + 2);
    const words = mode - MODE_OWN;
    const shown = Math.max(0, Math.min(mode, room) - MODE_OWN);
    const end = left + model + (up ? 28 + watch : 0);
    return { off: room < MODE_OWN, modeCut: Math.max(0, words - shown - 1), modeShown: shown, font: 13, warm: false, readings: 28 + watch,
      room: right - end, roomNoWord: right - end, wordCut: false, ring: up ? { line: 'model', x: left + model + 2 } : { line: 'buttons', x: left + 2 * 28 } };
  };
}

test('346 pixels wide, the ring goes after the model\'s name where the mode\'s words do not fit with it on the buttons\' line, as the panel takes its readings step, and not where they fit', () => {
  /* An OpenCode page: Ask before edits 121.3px wide, its name 197.4px; the readings in the window put the ring at x 221.4. */
  const opencode = cellOf({ model: 197.4, mode: 121.3 });
  assert.ok(opencode([]).modeCut > 0, 'the words cut with the ring on the buttons\' line');
  const steps = F.lower(opencode);
  assert.deepEqual(steps, ['readings']);
  const m = opencode(steps);
  assert.equal(m.modeCut, 0, 'the words whole once the ring is up');
  assert.deepEqual(m.ring, { line: 'model', x: 221.4 }, 'the ring right after the model\'s name');
  /* In a side bar, where the history button is on the buttons' line too: the same step alone, the mode then cut by no
     more than it shows (102px of its 121.3 in the window), as the panel leaves such a mode as it is. */
  const opencodeSide = cellOf({ model: 197.4, mode: 121.3, more: 4 });
  assert.deepEqual(F.lower(opencodeSide), ['readings']);
  const ms = opencodeSide(['readings']);
  assert.ok(ms.modeCut > 0 && ms.modeCut <= ms.modeShown && ms.modeShown + 32 === 102, `cut by no more than it shows (${ms.modeCut} of ${ms.modeCut + ms.modeShown})`);
  /* The panel's own modes at the same width: Manual 71.2px and Accept edits 99px fit, so nothing moves and the ring
     stays at x 78; a mode wider than the 102px the mode has there takes the step, as the panel's Bypass permissions does. */
  for (const mode of [71.2, 99, 102]) {
    const cell = cellOf({ model: 109.7, mode });
    assert.deepEqual(F.lower(cell), [], `a ${mode}px mode fits with the ring on the buttons' line`);
    assert.deepEqual(cell([]).ring, { line: 'buttons', x: 78 });
  }
  assert.deepEqual(F.lower(cellOf({ model: 109.7, mode: 104 })), ['readings'], 'a mode 2px too wide for its room takes it');
  /* The same step, nothing else, where the words lose their room to a side bar's history button and the cold cache's
     watch instead: a Claude Code page in Manual in a side bar 344 pixels wide. */
  const side = cellOf({ right: 322, model: 109.2, mode: 72.2, more: 4, clock: true });
  assert.ok(side([]).modeCut > 0);
  assert.deepEqual(F.lower(side), ['readings']);
  assert.equal(side(['readings']).modeCut, 0);
});

test('each step is picked from the row as it reads after the steps before it, and it stops at a pick already taken', () => {
  const seen = [];
  const m = { off: true, modeCut: 0, modeShown: 0, font: 13, warm: false, readings: 0, room: 0, roomNoWord: 0, wordCut: false };
  assert.deepEqual(F.lower((steps) => { seen.push(steps.join(' ')); return m; }), ['menu']);
  assert.deepEqual(seen, ['', 'menu'], 'each look has the steps taken before it, and menu picked again ends it');
  assert.deepEqual(F.STEPS, ['countdown', 'readings', 'word', 'menu', 'agents-up', 'agents', 'pills']);
  const base = { off: false, modeCut: 20, modeShown: 40, font: 13, warm: false, readings: 28, room: 0, roomNoWord: 0, wordCut: false };
  assert.equal(F.next({ ...base, warm: true }, []), 'countdown', 'the warm minutes first');
  assert.equal(F.next({ ...base, room: 28 }, []), 'readings', 'the ring where the model\'s line has room for it');
  assert.equal(F.next({ ...base, readings: 30, room: 10, roomNoWord: 30 }, []), 'word', 'the pill\'s word where leaving it out makes that room');
  assert.equal(F.next({ ...base, readings: 10, room: 0, roomNoWord: 30, wordCut: true }, []), 'readings',
    'not where the ring is narrower than what the mode lost: the ring goes up even so, the mode losing much');
  assert.equal(F.next({ ...base, modeCut: 4, modeShown: 80 }, []), null, 'a mode that keeps most of its words stays as it is');
  assert.equal(F.next({ ...base, modeCut: 50, modeShown: 30, readings: 0 }, []), 'menu', 'the / button for a mode cut by more than it shows');
  assert.equal(F.next({ ...base, modeCut: 0, wordCut: true }, ['readings']), 'word', 'with the buttons fitting, the pill\'s word where the pill is cut');
  assert.equal(F.next({ ...base, off: true, readings: 0 }, ['menu']), null, 'nothing more to take');
});

test("chat.css draws the steps from the bottom up, the buttons' line lowest: the model's name over it, what went up after the name, the pill last", () => {
  const block = STEP_RULES;
  assert.ok(block, 'a second set of rules for the narrow box');
  assert.match(block, /body\[data-agent\] #tools\[data-lowered\] \{\n\s*flex-wrap: wrap-reverse;\n\s*\}/, 'what has no room goes on a line over the model\'s');
  assert.match(block, /#tools\[data-lowered\]::before \{\n\s*order: 1;/);
  assert.match(block, /#tools\[data-lowered\] \.model-pill \{\n\s*order: 2;\n\s*\}/, 'the name in its own width, giving way only where it is alone on its line');
  assert.match(block, /#tools\[data-lowered~="readings"\] :is\(#ring, \.cl-cache\),\n\s*body\[data-agent\] #tools\[data-lowered~="menu"\] :is\(#slashBtn, #historyBtn, #infoBtn, #focusBtn, #sound\) \{\n\s*order: 3;/);
  assert.match(block, /#tools\[data-lowered\] \.ctx-pill \{\n\s*order: 4;\n\s*box-sizing: border-box;\n\s*\}/, 'the pill keeps its 52px, padding and all, to its own width, cut short before the name');
  assert.match(block, /#tools\[data-lowered~="menu"\] #subBtn \{\n\s*order: 4;\n\s*\}/, 'the subagent filter\'s pill last, after the selection\'s pill, which comes before it in the page');
  assert.match(block, /#tools\[data-lowered~="countdown"\] \.cl-cache\[data-cache-window="warm"\] \{\n\s*display: none;/);
  assert.match(block, /#tools\[data-lowered~="word"\] #addSelection \.sel-word \{\n\s*display: none;/);
  assert.doesNotMatch(block, /flex: (none|999999)/, 'neither the name nor the pill is given a flex of its own here');
  assert.doesNotMatch(block, /#ideCtx/, "Codex's IDE context switch stays where it is");
  /* Before any step the two lines are the narrow box's: the pill after the model's name with its 52px, the break, the
     buttons. */
  assert.match(CSS, /body\[data-agent\] #tools \.ctx-pill \{\n\s*order: -2;\n\s*flex: 1 1 52px;/);
  assert.match(CSS, /body\[data-agent\] #tools::before \{\n\s*content: "";\n\s*order: -1;/);
});

test('the ring is not left out at any width, as the panel keeps it on the model\'s line', () => {
  assert.doesNotMatch(CSS, /@container tools \(max-width: \d+px\) \{\n\s*body\[data-agent\] #tools #ring \{\n\s*display: none;/);
});

test('the pill keeps its last word apart, and the page loads the script after chat.js; it leaves data-lowered out of what it watches', () => {
  const PAGE = read('media', 'chat.js');
  assert.match(PAGE, /selBtn\.replaceChildren\(`\$\{lineCount\} line\$\{lineCount === 1 \? '' : 's'\}`, el\('span', 'sel-word', ' selected'\)\);/);
  assert.ok(pageAt('composer-fit.js') > pageAt('chat.js') && pageAt('chat.js') > 0, 'loaded after the page script');
  assert.match(SCRIPT, /attributeFilter: \['hidden', 'class', 'data-cache-window', 'style'\]/);
  assert.match(SCRIPT, /const narrow = \(\) => getComputedStyle\(tools, '::before'\)\.content !== 'none';/, 'only where the narrow box\'s break is drawn');
  /* A wider box takes none of the steps, unless its row goes to the narrow box's lines (composer-fit-wide.test.js). */
  assert.match(SCRIPT, /stageAt\(0, \[\]\);\n\s*if \(composer\.dataset\.fit !== undefined\) delete composer\.dataset\.fit;/, 'each fit starts from stage 0 with no mark');
  assert.match(SCRIPT, /if \(narrow\(\)\) \{ held = null; set\(F\.lower\(look\)\); return; \}\n\s*set\(\[\]\);/, 'a wide box has none');
});
