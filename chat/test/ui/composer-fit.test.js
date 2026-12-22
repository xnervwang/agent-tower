// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for media/composer-fit.js: in a narrow message box whose buttons do not fit on the line under the model's name,
 * as in a side bar, the parts that go up to the model's line or are left out, in the Claude Code panel's order: the
 * prompt cache's minutes, the context ring and the cache's watch, the pill's last word, this extension's own buttons
 * where the line they go to has room for them and the … button's menu for the rest, the / button. The steps are checked
 * on a model of the row that lays its parts out on lines as chat.css does (narrow-row.js), with the widths of a Claude
 * Code page in a side bar 289 and 240 pixels wide; chat.css's rules for each step, and the page's loading the script,
 * on the files.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('../../media/composer-fit');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = chatText.style();
const SCRIPT = read('media', 'composer-fit.js');
const { at: pageAt } = require('./page-order');
const { narrowRow } = require('./narrow-row');

/* chat.css's second set of rules for the narrow box: the steps'. Both sets answer to --fit-lines too, which a wider box
   whose row does not fit gets (composer-fit-wide.test.js). */
const STEP_RULES = (() => {
  const at = CSS.indexOf('@container composer (max-width: 400px) or style(--fit-lines: 1) {', CSS.indexOf('@container composer (max-width: 400px) or style(--fit-lines: 1) {') + 1);
  return at < 0 ? '' : CSS.slice(at, CSS.indexOf('\n}\n', at) + 2);
})();

/* The mode's icon and its gaps before its words, and the send button after them: the room the send group takes
   besides the mode's words. */
const MODE_PARTS = 48;

/*
 * A row `width` pixels wide inside, in the page's order: +, /, the ring, the model's name (`model` wide), the pill
 * (`pill` wide with its last word, `word` of it), the spacer, the cache's watch (`clock` wide while `warm` and showing
 * its minutes, 26 once `cold`, none with `cold` and `warm` both false), the information, Focus view and sound buttons,
 * the … button, and the send group with the mode's words (`mode` wide), laid out as chat.css does (narrow-row.js).
 * `lines(steps)` gives the lines from the bottom up.
 */
function rowOf({ width, model = 105, pill = 0, word = 55, warm = true, cold = false, clock = 44, mode = 46, whole = true }) {
  const b = (name, kind = 'left') => ({ name, kind, w: 26 });
  const watch = warm ? { name: 'clock', kind: 'clock', w: clock, warm: true } : cold ? { name: 'clock', kind: 'clock', w: 26 } : null;
  const row = narrowRow({ width, page: whole ? 'Claude Code' : 'Codex', parts: [b('attach'), b('slash'), b('ring', 'ring'), { name: 'model', kind: 'model', w: model },
    ...(pill ? [{ name: 'pill', kind: 'pill', w: pill, word }] : []), { name: 'spacer', kind: 'spacer', w: 0 }, ...(watch ? [watch] : []),
    b('info', 'own'), b('focus', 'own'), b('sound', 'own'), b('more', 'more'), { name: 'send', kind: 'send', w: MODE_PARTS + mode, words: mode }] });
  const named = (steps) => row.lines(steps).map((l) => l.filter((n) => n !== 'spacer')).reverse();
  return { look: row.look, lines: named, widths: row.widths, pillNeed: (steps) => pill - (steps.includes('word') ? word : 0) };
}

const SIDE = 234;
const NARROWER = 185;

test('289 pixels wide with nothing selected the cache\'s minutes go and the ring goes up, then the information button, so that the mode, Manual, is whole; + and / stay first on the buttons\' line', () => {
  const row = rowOf({ width: SIDE });
  /* With the panel's own two steps alone the mode is still cut short. */
  assert.ok(row.look(['countdown', 'readings']).modeCut > 0);
  const steps = F.lower(row.look);
  assert.deepEqual(steps, ['countdown', 'readings', 'icon1']);
  assert.deepEqual(row.lines(steps), [['attach', 'slash', 'focus', 'sound', 'send'], ['model', 'ring', 'info']]);
  assert.equal(row.look(steps).modeCut, 0, 'Manual whole');
  /* A mode with words short enough to fit keeps them, and nothing else moves. */
  assert.deepEqual(F.lower(rowOf({ width: SIDE, mode: 28 }).look), ['countdown', 'readings']);
});

test('289 pixels wide with lines selected the ring and the information button go up, and "3 lines selected", with no room left after them, keeps its words whole on a line of its own', () => {
  const row = rowOf({ width: SIDE, pill: 135 });
  const steps = F.lower(row.look);
  assert.deepEqual(steps, ['countdown', 'readings', 'icon1']);
  assert.deepEqual(row.lines(steps), [['attach', 'slash', 'focus', 'sound', 'send'], ['model', 'ring', 'info'], ['pill']]);
  assert.equal(row.look(steps).modeCut, 0, 'Manual whole');
  const w = row.widths(steps);
  assert.ok(w.pill >= row.pillNeed(steps), `"3 lines selected" whole (${w.pill} of ${row.pillNeed(steps)})`);
  assert.equal(w.model, 105, 'the model\'s name whole');
});

test('289 pixels wide with the cache cold and lines selected, the ring, the watch and the information button go up so the mode shows in full, and the pill, with no room left on their line, gets a line of its own above them, also in full', () => {
  const row = rowOf({ width: SIDE, pill: 135, warm: false, cold: true });
  /* With the panel's own steps alone the mode is still cut short. */
  const panel = row.look(['readings', 'word']);
  assert.ok(panel.modeCut > 0);
  const steps = F.lower(row.look);
  assert.deepEqual(steps, ['readings', 'icon1']);
  assert.deepEqual(row.lines(steps), [['attach', 'slash', 'focus', 'sound', 'send'], ['model', 'ring', 'clock', 'info'], ['pill']]);
  const w = row.widths(steps);
  assert.equal(w.model, 105, 'the model\'s name whole');
  assert.equal(row.look(steps).modeCut, 0, 'Manual whole');
  assert.ok(w.pill >= row.pillNeed(steps), `the pill in full (${w.pill} of ${row.pillNeed(steps)})`);
  /* As the model lays them out, chat.css: the name in its own width and the pill growing into what is left. */
  assert.doesNotMatch(STEP_RULES, /\.model-pill \{[^}]*flex:/, 'the name given no flex of its own once steps are taken');
  assert.doesNotMatch(STEP_RULES, /\.ctx-pill \{[^}]*flex: none/, 'the pill not held whole');
});

test('346 pixels wide with lines selected and a mode as long as OpenCode\'s Ask before edits, the ring goes up before the pill\'s word is left out, as the panel picks; the ring frees less room than the mode needs, so the information button goes up next and the mode shows in full', () => {
  const row = rowOf({ width: 302, model: 197, pill: 135, warm: false, cold: false, mode: 121.3 });
  const first = row.look([]);
  assert.ok(first.readings < first.modeCut, `leaving the pill's word out first is not picked: the ring's ${first.readings}px is less than the mode's ${first.modeCut}px cut`);
  const steps = F.lower(row.look);
  assert.deepEqual(steps, ['readings', 'icon1']);
  assert.deepEqual(row.lines(steps), [['attach', 'slash', 'focus', 'sound', 'send'], ['model', 'ring', 'info'], ['pill']]);
  const w = row.widths(steps);
  assert.equal(w.model, 197, 'the model\'s name whole');
  assert.ok(w.pill >= row.pillNeed(steps), `"3 lines selected" whole on a line of its own, since the model's line has no room for its minimum width, 52px (${w.pill} of ${row.pillNeed(steps)})`);
  assert.equal(row.look(steps).modeCut, 0, 'Ask before edits whole');
});

test('240 pixels wide with lines selected: + and / with the … button, the mode and the send button; the model\'s name, the ring and the information button over them; the pill whole on top; Focus view and sound in the … button\'s menu', () => {
  const row = rowOf({ width: NARROWER, pill: 135 });
  const steps = F.lower(row.look);
  assert.deepEqual(steps, ['countdown', 'readings', 'icon1', 'fold']);
  assert.deepEqual(row.lines(steps), [['attach', 'slash', 'more', 'send'], ['model', 'ring', 'info'], ['pill']]);
  const w = row.widths(steps);
  const m = row.look(steps);
  assert.ok(w.model === 105 && w.pill >= row.pillNeed(steps) && m.modeCut === 0 && !m.off, 'the model\'s name, "3 lines selected" and the mode whole, the send button on its line');
});

test('240 pixels wide with nothing selected, the same two lines without the pill, the mode whole: Focus view, which has no room after the information button, goes into the menu with sound rather than on a line over the model\'s name', () => {
  const row = rowOf({ width: NARROWER });
  const steps = F.lower(row.look);
  assert.deepEqual(steps, ['countdown', 'readings', 'icon1', 'fold']);
  assert.deepEqual(row.lines(steps), [['attach', 'slash', 'more', 'send'], ['model', 'ring', 'info']]);
  assert.equal(row.look(steps).modeCut, 0);
  /* Before the fold step, Focus view had no room after the information button: 28px for it, less than that left. */
  const m = row.look(['countdown', 'readings', 'icon1']);
  assert.ok(m.ownNext > m.spare, `Focus view's ${m.ownNext}px over the ${m.spare}px left`);
});

test('on a Claude Code or OpenCode page the mode keeps its words whole: the page\'s own buttons go up one at a time, the leftmost first, each where the line it goes to has room for it, the rest into the … button\'s menu, before the / button; a page that does not keep the words whole leaves a mode alone while no more of it is cut than shown', () => {
  const m = { off: false, modeCut: 4, modeShown: 80, font: 13, warm: false, readings: 0, room: 0, roomNoWord: 0, wordCut: false, whole: true, icons: 3,
    spare: 60, ownNext: 28, more: 28, slash: 28 };
  assert.equal(F.next(m, []), 'icon1', 'a mode cut short by a little moves the first of them up');
  assert.equal(F.next({ ...m, icons: 2 }, ['icon1']), 'icon2', 'then the next');
  assert.equal(F.next({ ...m, icons: 2, spare: 20 }, ['icon1']), 'fold', 'with no room for the next, the rest go into the menu');
  assert.equal(F.next({ ...m, icons: 0 }, ['icon1', 'fold']), 'more-up', 'the … button goes up where the line has room for it');
  assert.equal(F.next({ ...m, icons: 0, spare: 20 }, ['icon1', 'fold']), 'more-swap', 'else it takes the place of the last button that went up');
  assert.equal(F.next({ ...m, icons: 0, spare: 20 }, ['fold']), 'slash-fold', 'with none gone up, it stays where the buttons were, and the / button, with no room either, goes into the menu too');
  assert.equal(F.next({ ...m, icons: 0, spare: 20 }, ['fold', 'slash-fold']), null, 'which leaves nothing more to take');
  assert.equal(F.next({ ...m, icons: 0, spare: 20 }, []), null, 'not before the … button has come');
  assert.equal(F.next({ ...m, icons: 0 }, ['icon1', 'icon2', 'icon3']), 'menu', 'with none of them left on the buttons\' line, the / button where it has room');
  assert.equal(F.next({ ...m, icons: 0, spare: 20 }, ['icon1', 'icon2', 'icon3']), 'fold', 'where it has none, the buttons that went up make it room: first the … button comes');
  assert.equal(F.next({ ...m, icons: 0, spare: 20 }, ['icon1', 'icon2', 'icon3', 'fold']), 'more-swap', 'in the place of the last of them');
  assert.equal(F.next({ ...m, icons: 0, spare: 20 }, ['icon1', 'icon2', 'icon3', 'fold', 'more-swap']), 'more-swap2', 'then the one before it goes into the menu too');
  assert.equal(F.next({ ...m, icons: 0, spare: 48 }, ['icon1', 'icon2', 'icon3', 'fold', 'more-swap', 'more-swap2']), 'menu', 'and / goes up in its room');
  assert.equal(F.next({ ...m, off: true, modeCut: 0, icons: 1 }, []), 'icon1', 'the send button off its line takes them up too');
  assert.equal(F.next({ ...m, modeCut: 0 }, []), null, 'a mode whose words show in full moves nothing');
  assert.equal(F.next({ ...m, whole: false }, []), null, 'on a page that does not keep the words whole, a mode that shows most of its words is left alone');
  assert.equal(F.next({ ...m, whole: false, modeCut: 90, modeShown: 20 }, []), 'fold', 'one cut by more than it shows puts the page\'s own buttons into the menu, none going up');
  assert.equal(F.next({ ...m, whole: false, modeCut: 90, modeShown: 20, icons: 0 }, ['fold', 'more-up']), 'menu', 'and then takes the / button');
  /* + and / stay first on the buttons' line at every width of the row above; the buttons that went up are the
     leftmost of the page's own, and every one of them is in a line or in the … button's menu. */
  for (const width of [SIDE, NARROWER, 260, 300]) {
    for (const pill of [0, 135]) {
      const row = rowOf({ width, pill });
      const steps = F.lower(row.look);
      const lines = row.lines(steps);
      assert.deepEqual(lines[0].slice(0, 2), ['attach', 'slash'], `${width}px${pill ? ' with lines selected' : ''}: + and / first on the buttons' line (${JSON.stringify(lines)})`);
      const own = ['info', 'focus', 'sound'];
      const down = own.filter((n) => lines[0].includes(n));
      assert.deepEqual(down, own.slice(own.length - down.length), `${width}px: the ones left on the buttons' line are the rightmost (${JSON.stringify(lines)})`);
      const placed = own.filter((n) => lines.some((l) => l.includes(n)));
      assert.ok(placed.length === own.length || (steps.includes('fold') && lines.flat().includes('more')), `${width}px: each in a line, or the … button for the rest (${JSON.stringify(lines)})`);
      assert.ok(lines.length <= (pill ? 3 : 2), `${width}px: no line over the model's name but the pill's (${JSON.stringify(lines)})`);
      assert.equal(row.look(steps).modeCut, 0, `${width}px: the mode whole`);
    }
  }
});

/*
 * The row of a page in a side bar 262 pixels wide, as the window lays it out: 218 pixels inside, parts 26 wide with gaps
 * of 2, and the send button 4 after the mode. The buttons' line holds +, / and the ring, the spacer, the information,
 * Focus view and sound buttons, the … button once it shows, the mode (`mode` wide, enough for its words, 32 of it
 * besides the words) and the send button; over it the model's name (`model` wide) and whatever went up (narrow-row.js).
 * `look(steps)` reads the row as composer-fit.js reads the page, `lines(steps)` its lines from the top down.
 */
function sideCellOf({ model, mode, whole = true }) {
  const b = (name, kind = 'left') => ({ name, kind, w: 26 });
  const row = narrowRow({ width: 218, page: whole ? 'OpenCode' : 'Codex', parts: [b('attach'), b('slash'), b('ring', 'ring'), { name: 'model', kind: 'model', w: model },
    { name: 'spacer', kind: 'spacer', w: 0 }, b('info', 'own'), b('focus', 'own'), b('sound', 'own'), b('more', 'more'), { name: 'send', kind: 'send', w: mode + 30, words: mode - 32 }] });
  const look = (steps) => row.look(steps);
  look.lines = (steps) => row.lines(steps).map((l) => l.filter((n) => n !== 'spacer'));
  return look;
}

test('at 262 pixels an OpenCode page in Ask before edits, whose name leaves no room on its line, puts its own buttons into the … button\'s menu, and the ring and the … button take a line over the name; + and / stay together at the bottom with the mode whole', () => {
  /* An OpenCode page as the window lays it out: its name with its variant is 197.4px and Ask before edits 121.3px, too
     wide for the buttons' line, so the send button is pushed off it. Neither the ring nor any of the page's own buttons
     has room after the name. The own buttons go into the menu; with the mode still cut short, the ring goes up even so,
     onto a line over the name, and the … button after it. */
  const opencode = sideCellOf({ model: 197.4, mode: 121.3 });
  assert.equal(opencode([]).off, true, 'the send button off the buttons\' line before any step');
  const steps = F.lower(opencode);
  assert.deepEqual(steps, ['fold', 'readings', 'more-up']);
  assert.deepEqual(opencode.lines(steps), [['ring', 'more'], ['model'], ['attach', 'slash', 'send']]);
  assert.equal(opencode(steps).modeCut, 0, 'Ask before edits whole');
  /* A Claude Code page at the same width, with a 109.7px name: Manual (72.2px) and Auto (57.7px) take the ring's step
     and then the information button, two lines, the mode whole. */
  for (const mode of [72.2, 57.7]) {
    const cell = sideCellOf({ model: 109.7, mode });
    assert.deepEqual(F.lower(cell), ['readings', 'icon1'], `a ${mode}px mode`);
    assert.deepEqual(cell.lines(['readings', 'icon1']), [['model', 'ring', 'info'], ['attach', 'slash', 'focus', 'sound', 'send']]);
    assert.equal(cell(['readings', 'icon1']).modeCut, 0, `the ${mode}px mode whole`);
  }
  /* The same OpenCode name with a mode as short as Auto: the page's own buttons go into the menu and nothing goes up,
     two lines. */
  const shortMode = sideCellOf({ model: 197.4, mode: 57.7 });
  assert.deepEqual(F.lower(shortMode), ['fold']);
  assert.deepEqual(shortMode.lines(['fold']), [['model'], ['attach', 'slash', 'ring', 'more', 'send']]);
  /* Where the page does not keep the mode whole, its own buttons go into the menu and the ring over the name; Auto, cut
     by no more than it shows, is left as it is once the ring is up. */
  const legacy = sideCellOf({ model: 197.4, mode: 121.3, whole: false });
  assert.deepEqual(F.lower(legacy), ['fold', 'readings']);
  const a = sideCellOf({ model: 109.7, mode: 57.7, whole: false });
  assert.deepEqual(F.lower(a), ['readings']);
  assert.ok(a(['readings']).modeCut > 0 && a(['readings']).modeCut <= a(['readings']).modeShown);
});

test('in a box where the buttons fit under the model\'s name, as with an editor beside the chat, nothing moves', () => {
  assert.deepEqual(F.lower(rowOf({ width: 337 }).look), []);
  assert.deepEqual(F.lower(rowOf({ width: 337, pill: 135 }).look), []);
  /* The pill cut alone, with the buttons fitting, is said in fewer words. */
  assert.deepEqual(F.lower(rowOf({ width: 337, model: 230, pill: 135 }).look), ['word']);
});

/*
 * The row of a page 346 pixels wide, as it is laid out in the window: the row's inner edges at 22 and 324 pixels (`right`),
 * its parts 26 wide with gaps of 2, the send button 4 after the mode. The buttons' line: +, / and the ring, the spacer,
 * the cache's watch where `clock`, the buttons in `more` (a side bar's history button, the information, Focus view and
 * sound buttons), the … button once it shows, the mode (`mode` wide as its words need, 32 of it besides the words) and
 * the send button. The model's name (`model` wide) over it (narrow-row.js). `look(steps)` reads it as composer-fit.js
 * reads the page, with `ring` where the ring is: its line and its left edge in the window.
 */
function cellOf({ left = 22, right = 324, model, mode, more = 3, clock = false, whole = true }) {
  const b = (name, kind = 'left') => ({ name, kind, w: 26 });
  const own = ['history', 'info', 'focus', 'sound'].slice(4 - more);
  const row = narrowRow({ width: right - left, page: whole ? 'OpenCode' : 'Codex', parts: [b('attach'), b('slash'), b('ring', 'ring'), { name: 'model', kind: 'model', w: model },
    { name: 'spacer', kind: 'spacer', w: 0 }, ...(clock ? [{ name: 'clock', kind: 'clock', w: 26 }] : []), ...own.map((n) => b(n, 'own')), b('more', 'more'),
    { name: 'send', kind: 'send', w: mode + 30, words: mode - 32 }] });
  return (steps) => {
    const at = row.places(steps);
    const lines = row.lines(steps);
    const modelLine = lines.findIndex((l) => l.includes('model'));
    return { ...row.look(steps), ring: { line: at.ring.line === modelLine ? 'model' : 'buttons', x: Math.round((left + at.ring.x) * 10) / 10 } };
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
  /* In a side bar, where the history button is on the buttons' line too: the ring's step and then the history button,
     the first of the page's own, so that the mode is whole; where the page does not keep the mode whole, the ring's
     step alone, the mode cut by no more than it shows (102px of its 121.3 in the window). */
  const opencodeSide = cellOf({ model: 197.4, mode: 121.3, more: 4 });
  assert.deepEqual(F.lower(opencodeSide), ['readings', 'icon1']);
  assert.equal(opencodeSide(['readings', 'icon1']).modeCut, 0);
  const legacy = cellOf({ model: 197.4, mode: 121.3, more: 4, whole: false });
  assert.deepEqual(F.lower(legacy), ['readings']);
  const ms = legacy(['readings']);
  assert.ok(ms.modeCut > 0 && ms.modeCut <= ms.modeShown && Math.abs(ms.modeShown + 32 - 102) < 0.01, `cut by no more than it shows (${ms.modeCut} of ${ms.modeCut + ms.modeShown})`);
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
  const m = { off: true, modeCut: 0, modeShown: 0, font: 13, warm: false, readings: 0, room: 0, roomNoWord: 0, wordCut: false, spare: 28, slash: 28 };
  assert.deepEqual(F.lower((steps) => { seen.push(steps.join(' ')); return m; }), ['menu']);
  assert.deepEqual(seen, ['', 'menu'], 'each look has the steps taken before it, and menu picked again ends it');
  assert.deepEqual(F.STEPS, ['countdown', 'readings', 'word', 'menu', 'fold', 'more-up', 'more-swap', 'more-swap2', 'more-swap3', 'more-swap4', 'slash-fold', 'agents-up', 'agents', 'pills', 'icon1', 'icon2', 'icon3', 'icon4']);
  const base = { off: false, modeCut: 20, modeShown: 40, font: 13, warm: false, readings: 28, room: 0, roomNoWord: 0, wordCut: false, spare: 28, slash: 28 };
  assert.equal(F.next({ ...base, warm: true }, []), 'countdown', 'the warm minutes first');
  assert.equal(F.next({ ...base, room: 28 }, []), 'readings', 'the ring where the model\'s line has room for it');
  assert.equal(F.next({ ...base, readings: 30, room: 10, roomNoWord: 30 }, []), 'word', 'the pill\'s word where leaving it out makes that room');
  assert.equal(F.next({ ...base, readings: 10, room: 0, roomNoWord: 30, wordCut: true, spare: 0 }, []), 'readings',
    'not where the ring is narrower than what the mode lost: the ring goes up even so, the mode losing much, once nothing else has room');
  assert.equal(F.next({ ...base, readings: 10, room: 0, roomNoWord: 30, wordCut: true, spare: 0, icons: 2, ownNext: 28, more: 28 }, []), 'fold',
    'the page\'s own buttons go into the menu before that');
  assert.equal(F.next({ ...base, modeCut: 4, modeShown: 80 }, []), null, 'a mode that keeps most of its words stays as it is');
  assert.equal(F.next({ ...base, modeCut: 50, modeShown: 30, readings: 0 }, []), 'menu', 'the / button for a mode cut by more than it shows, where it has room');
  assert.equal(F.next({ ...base, modeCut: 50, modeShown: 30, readings: 0, spare: 20 }, []), null, 'and not where it has none');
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
  assert.match(block, /#tools\[data-lowered~="menu"\] #subBtn \{\n\s*order: 4;\n\s*\}/, 'the subagent filter\'s pill last, after the selection\'s pill');
  /* On a Claude Code or OpenCode page: the page's own buttons that went up one at a time go where / and its neighbours
     go, in the page's order, and the subagent filter's pill is on the model's line whatever the steps, last there. */
  assert.match(block, /body\[data-look="panel"\] #tools\[data-lowered\] > \[data-up\] \{\n\s*order: 3;\n\s*\}/);
  assert.match(block, /body\[data-look="panel"\] #tools\[data-lowered\] #subBtn \{\n\s*order: 5;\n\s*\}/);
  assert.match(CSS, /body\[data-look="panel"\] #tools #subBtn \{\n\s*order: -2;\n\s*\}/, 'before any step, on the model\'s line too');
  assert.match(SCRIPT, /if \(!shown\(e\) \|\| \(whole && e\.id === 'subBtn'\)\) continue;/, 'and not counted in that line\'s room, so that coming and going it moves nothing');
  assert.match(SCRIPT, /const OWN = Object\.freeze\(\['historyBtn', 'infoBtn', 'focusBtn', 'mapBtn', 'sound'\]\);/, 'the page\'s own buttons, in the row\'s order');
  assert.match(SCRIPT, /const whole = document\.body\.dataset\.look !== 'codex';/, 'a Codex page keeps its own footer');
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
  const PAGE = chatText.script();
  assert.match(PAGE, /selBtn\.replaceChildren\(`\$\{lineCount\} line\$\{lineCount === 1 \? '' : 's'\}`, el\('span', 'sel-word', ' selected'\)\);/);
  assert.ok(pageAt('composer-fit.js') > pageAt('chat.js') && pageAt('chat.js') > 0, 'loaded after the page script');
  assert.match(SCRIPT, /attributeFilter: \['hidden', 'class', 'data-cache-window', 'style'\]/);
  assert.match(SCRIPT, /const narrow = \(\) => getComputedStyle\(tools, '::before'\)\.content !== 'none';/, 'only where the narrow box\'s break is drawn');
  /* A wider box takes none of the steps, unless its row goes to the narrow box's lines (composer-fit-wide.test.js). */
  assert.match(SCRIPT, /stageAt\(0, \[\]\);\n\s*if \(composer\.dataset\.fit !== undefined\) delete composer\.dataset\.fit;/, 'each fit starts from stage 0 with no mark');
  assert.match(SCRIPT, /if \(narrow\(\)\) \{ held = null; set\(\[\]\); linesAt = \{ width: composer\.clientWidth, parts: partsKey\(\) \}; set\(F\.lower\(look\)\); return; \}\n\s*set\(\[\]\);/, 'a wide box has none');
});

test("the mode's words count as cut short once they overflow the select by any part of a pixel, as the page then draws its ellipsis, and the next step is taken for them", () => {
  /* As read in a window on an OpenCode page 300px wide: Ask before edits is 79.211px of words, its select drawn 79.219px
     wide while they fit and 79, 78.75 and 78.5px wide as the row lost a quarter pixel at a time, its clientWidth 79 each
     time. Against that whole-pixel width with a pixel to spare, the row took no step at those widths, and the mode showed
     "Ask before e…". */
  assert.equal(F.cutOf(79.211, 79.219), 0, 'words that fit are not cut');
  assert.equal(F.cutOf(79.211, 79.211), 0);
  for (const w of [79, 78.75, 78.5]) assert.ok(F.cutOf(79.211, w) > 0, `words 0.2 to 0.7px wider than a ${w}px select are cut`);
  const m = { off: false, modeCut: F.cutOf(79.211, 79), modeShown: 79, font: 13, warm: false, readings: 0, room: 60, roomNoWord: 60, wordCut: false, whole: true, icons: 2,
    spare: 60, ownNext: 28 };
  assert.equal(F.next(m, ['readings', 'icon1']), 'icon2', 'the next of the page\'s own buttons goes up for them');
  /* The page measures the select's drawn width (composer-fit.js look()), not its clientWidth. */
  assert.match(SCRIPT, /modeShown = select\.getBoundingClientRect\(\)\.width - px\(c\.paddingLeft\) - px\(c\.paddingRight\) - px\(c\.borderLeftWidth\) - px\(c\.borderRightWidth\);\n\s*modeCut = F\.cutOf\(need, modeShown\);/);
  assert.doesNotMatch(SCRIPT, /select\.clientWidth/);
});

test("the narrow side bar's window step names the page's own buttons, in the row's order and by their names in the … button's menu, as this script does", () => {
  /* test/vscode/chat/lib/narrow-sidebar.js checks the order of the buttons that went up and that the menu lists each
     button folded into it by its name: with a list of its own that left one out, that check fails on every page. */
  const STEP = fs.readFileSync(path.join(ROOT, '..', 'test', 'vscode', 'chat', 'lib', 'narrow-sidebar.js'), 'utf8');
  const literal = (text, re) => { const m = text.match(re); return m ? Function(`'use strict'; return (${m[1]});`)() : null; };
  const own = literal(SCRIPT, /const OWN = Object\.freeze\((\[[^\]]*\])\);/);
  const names = literal(SCRIPT, /const NAMES = Object\.freeze\((\{[^}]*\})\);/);
  assert.ok(Array.isArray(own) && own.length > 0 && names && typeof names === 'object', 'the script\'s own buttons and their menu names are found');
  assert.deepEqual(literal(STEP, /const OWN_BUTTONS = (\[[^\]]*\]);/), own, 'the step\'s own buttons are the script\'s, in its order');
  assert.deepEqual(literal(STEP, /const MENU_NAMES = (\{[^}]*\});/), names, 'the step\'s menu names are the script\'s');
});
