// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the row under a message box wider than the narrow box's 400px on a Claude Code or OpenCode page
 * (media/composer-fit.js wide(), media/claude-composer-footer.css, chat.css), fitted as the Claude Code panel's new look
 * picks its footer's fit stage: as it is where its parts fit on its line; else squeezed onto it, the selection's pill
 * saying "3 lines" without its mark, cut short down to 52px, and the warm cache's watch giving up its mark and then its
 * minutes where that is still not enough, the pill cut short down to 52px again before each; else the narrow box's two
 * lines. The stages are checked on a model of the row with the widths of a Claude Code page with an editor beside it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('../../media/composer-fit');
const css = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const SCRIPT = read('media', 'composer-fit.js');
const CHAT_CSS = read('media', 'chat.css');
const CSS = read('media', 'claude-composer-footer.css');
const RULES = css.rulesOf(CSS);
const of = (selector) => css.of(RULES, selector);
const P = 'body:not([data-agent="Codex"])';
const FIT = `${P} #tools[data-fit="1"]`;

/*
 * A Claude Code page's row `room` pixels wide inside: +, /, the ring, the model's name, the pill (`pill` wide as it is,
 * `squeezed` once it says "3 lines" with no mark, 52px at least), the spacer, the warm cache's watch (`clock` wide,
 * `bare` without its mark), the information, Focus view and sound buttons, the mode and the send button. Its parts fit
 * as composer-fit.js counts them: their widths and 2px gaps, no gaps once squeezed with the pill at its 52px, as the
 * panel counts its chip at its least width at fit stage 1.
 */
function rowOf({ room, pill = 132, squeezed = 61, clock = 44, bare = 26, model = 110, mode = 86 }) {
  const fits = (stage, squeeze) => {
    const watch = !clock ? 0 : squeeze.includes('countdown') ? null : squeeze.includes('clock') ? bare : clock;
    const parts = [26, 26, 26, model, pill ? (stage === 1 ? 52 : pill) : null, 0, watch, 26, 26, 26, mode].filter((w) => w != null);
    const gaps = stage === 1 ? 0 : 2 * (parts.length - 1);
    return parts.reduce((a, b) => a + b, 0) + gaps <= room + 1 && (stage !== 1 || !pill || squeezed >= 52);
  };
  return { fits, has: (s) => s !== 'agents' && !!clock };
}
const at = (room, more = {}) => { const r = rowOf({ room, ...more }); return F.wide(r.fits, r.has); };

test('a row whose parts fit on its line stays as it is', () => {
  assert.deepEqual(at(765), { stage: 0, squeeze: [] }, 'an 800px chat');
  assert.deepEqual(at(600), { stage: 0, squeeze: [] }, "the row's 565px is enough with 2px gaps");
});

test("a row with no room for its parts as they are is squeezed, the warm cache's watch giving up its mark and then its minutes only where that is still not enough", () => {
  /* Squeezed with the pill at its 52px, the row takes 448px with the watch, 430 without the watch's mark, 404 without
     the watch. */
  assert.deepEqual(at(506), { stage: 1, squeeze: [] }, 'a 541px chat beside an editor');
  assert.deepEqual(at(460), { stage: 1, squeeze: [] });
  assert.deepEqual(at(456), { stage: 1, squeeze: [] }, 'the pill with its 61px beside the whole watch');
  assert.deepEqual(at(440), { stage: 1, squeeze: ['clock'] });
  assert.deepEqual(at(420), { stage: 1, squeeze: ['clock', 'countdown'] });
  assert.deepEqual(at(410, { clock: 0 }), { stage: 1, squeeze: [] }, 'with no watch there is nothing to give up');
  assert.deepEqual(at(400, { clock: 0 }), { stage: 2, squeeze: [] });
});

test("a row that does not fit even squeezed takes the narrow box's lines, as the panel does at fit stage 2", () => {
  assert.deepEqual(at(366), { stage: 2, squeeze: [] }, 'a 401px chat with lines selected');
  assert.deepEqual(at(366, { clock: 0 }), { stage: 2, squeeze: [] });
  assert.deepEqual(at(366, { pill: 0 }), { stage: 1, squeeze: ['clock', 'countdown'] }, 'with nothing selected the same chat keeps one line');
});

test('each squeeze is taken once, in the panel\'s order, and only one the row has; the stages are asked in turn', () => {
  assert.deepEqual(F.SQUEEZES, ['clock', 'agents', 'countdown']);
  const asked = [];
  const got = F.wide((stage, squeeze) => { asked.push(`${stage}:${squeeze.join(' ')}`); return false; }, (s) => s === 'countdown');
  assert.deepEqual(got, { stage: 2, squeeze: [] });
  assert.deepEqual(asked, ['0:', '1:', '1:countdown']);
  assert.deepEqual(F.wide(() => true, () => true), { stage: 0, squeeze: [] });
  assert.deepEqual(F.wide((stage) => stage === 1, () => true), { stage: 1, squeeze: [] });
});

test("squeezed, the pill is cut short down to its 52px before the warm cache's watch gives up its mark, and again before it gives up its minutes, as the panel counts its chip at its least width at fit stage 1", () => {
  /* The panel in a side bar, its cache warm and lines selected, its footer squeezed: 396 to 390px wide the chip cut
     short beside the whole watch, its × out of sight; 388px the watch without its mark and the chip whole again; 378 to
     372px the chip cut short again; 370px the watch gone, the chip whole; 354 to 348px the chip cut short once more;
     346px the footer's lines. */
  assert.deepEqual(at(450), { stage: 1, squeeze: [] }, 'the pill cut to 54px beside the whole watch, not the watch without its mark');
  assert.deepEqual(at(447), { stage: 1, squeeze: [] }, 'the pill at its 52px beside the whole watch');
  assert.deepEqual(at(446), { stage: 1, squeeze: ['clock'] }, 'the watch gives up its mark only where the pill has no more to give');
  assert.deepEqual(at(436), { stage: 1, squeeze: ['clock'] }, 'the pill cut to 58px beside the watch without its mark, not the watch gone');
  assert.deepEqual(at(429), { stage: 1, squeeze: ['clock'] }, 'the pill at its 52px beside the watch without its mark');
  assert.deepEqual(at(428), { stage: 1, squeeze: ['clock', 'countdown'] }, 'the watch gives up its minutes only where the pill has no more to give');
  assert.deepEqual(at(403), { stage: 1, squeeze: ['clock', 'countdown'] }, 'the pill at its 52px with the watch gone');
  assert.deepEqual(at(402), { stage: 2, squeeze: [] });
});

test("the page lays a squeezed row out as the panel's footer at fit stage 1, and gives a row that does not fit the narrow box's lines", () => {
  assert.deepEqual(of(FIT), { 'column-gap': '0' });
  /* The mode and the send button are parts of the panel's footer, so no gap is left between them either: the send
     button's own 2px margin is all, as in the panel's squeezed footer. */
  assert.deepEqual(of(`${FIT} .send-group`), { 'column-gap': '0' });
  assert.match(read('media', 'chat.css'), /\n\.send-btn \{[^}]*margin-left: 2px;/, "the send button's 2px stays");
  assert.ok(css.compare(css.specificity(`${FIT} .send-group`), css.specificity('#tools .send-group')) > 0, "over chat.css's gap in the group");
  assert.deepEqual(of(`${FIT} > :not(#ctxPill, .spacer)`), { 'flex-shrink': '0' }, 'only the pill gives way on the line');
  assert.deepEqual(of(`${FIT} #ctxPill`), { flex: '0 1 auto', 'justify-content': 'center', 'min-width': '52px', margin: '0', padding: '0 6px' });
  assert.deepEqual(of(`${FIT} #ctxPill #addSelection`), { flex: '1 1 6em', 'max-width': 'max-content', 'padding-right': '0' });
  assert.deepEqual(of(`${FIT} #ctxPill #addSelection::before`), { display: 'none' }, 'no mark');
  assert.deepEqual(of(`${FIT} #addSelection .sel-word`), { display: 'none' }, '"3 lines"');
  const x = of(`${FIT} #ctxPill .ctx-drop`);
  assert.deepEqual([x.position, x.bottom, x.width, x['margin-inline-start'], x['margin-inline-end'], x['padding-inline']], ['sticky', 'var(--x-place, auto)', '18px', 'auto', '-5px', '0']);
  assert.equal(x['background-image'], 'linear-gradient(var(--at-fill-control) 0 0), linear-gradient(var(--box-raised) 0 0)', 'over the words on their fill');
  assert.deepEqual(of(`${FIT} #ctxPill:is(:hover, :focus-within)`), { '--x-place': '1px' }, 'in sight with the pointer or the focus on the pill');
  assert.match(CSS, /@media \(hover: hover\) \{\n\s*body:not\(\[data-agent="Codex"\]\) #tools\[data-fit="1"\] #ctxPill \{\n\s*flex-wrap: wrap;\n\s*overflow: hidden;/, 'a × with no room goes out of sight');
  assert.deepEqual(of(`${FIT}[data-squeeze~="clock"] .cl-cache[data-cache-window="warm"] > .codicon`), { display: 'none' });
  assert.deepEqual(of(`${FIT}[data-squeeze~="countdown"] .cl-cache[data-cache-window="warm"]`), { display: 'none' });
  /* Over chat.css's wide pill, which takes the room left over. */
  assert.ok(css.compare(css.specificity(`${FIT} #ctxPill`), css.specificity('#tools .ctx-pill')) > 0);
  /* Both of chat.css's sets of rules for the narrow box answer to the box's mark, through --fit-lines. */
  assert.equal(CHAT_CSS.split('@container composer (max-width: 400px) or style(--fit-lines: 1) {').length - 1, 2);
  assert.match(CHAT_CSS, /body:not\(\[data-agent="Codex"\]\) #composer\[data-fit="lines"\] \{\n\s*--fit-lines: 1;/);
});

test('the script fits a wider box\'s row from stage 0 each time, but on a Codex page, and marks the box only for the narrow box\'s lines', () => {
  assert.match(SCRIPT, /const squeezes = document\.body\.dataset\.agent !== 'Codex';/);
  assert.match(SCRIPT, /stageAt\(0, \[\]\);\n\s*if \(composer\.dataset\.fit !== undefined\) delete composer\.dataset\.fit;\n(\s*\/\*[^\n]*\*\/\n)?\s*if \(narrow\(\)\) \{ held = null; set\(\[\]\); linesAt = \{ width: composer\.clientWidth, parts: partsKey\(\) \}; set\(F\.lower\(look\)\); return; \}\n\s*set\(\[\]\);\n\s*if \(!squeezes\) return;/);
  assert.match(SCRIPT, /let got = F\.wide\(\(stage, squeeze\) => \{ stageAt\(stage, squeeze\); return lineFits\(stage\); \}, hasSqueeze\);\n\s*const key = rowKey\(\);\n\s*if \(held && held\.key === key && F\.tighter\(held\.got, got\)\) got = held\.got;\n\s*held = \{ key, got \};\n\s*const parts = partsKey\(\);\n\s*if \(got\.stage === 2\) linesAt = \{ width: composer\.clientWidth, parts \};\n\s*else if \(F\.stays\(linesAt, composer\.clientWidth, parts\)\) got = \{ stage: 2, squeeze: \[\] \};\n\s*else linesAt = null;\n\s*stageAt\(got\.stage, got\.squeeze\);\n\s*if \(got\.stage === 2\) \{\n\s*composer\.dataset\.fit = 'lines';\n\s*set\(F\.lower\(look\)\);/);
  /* The parts as they are laid out: the pill at stage 1 cut short down to its 52px whatever squeeze is left, the others
     not cut; the last ends inside the row's padding, to the fraction of a pixel. */
  assert.match(SCRIPT, /if \(!\(stage === 1 && e === pill\) && cutBy\(e\) > 0\) return false;/, 'a part cut short does not fit');
  assert.match(SCRIPT, /function lineFits\(stage\) \{/, 'one stage asked, not whether a squeeze is left');
  const body = SCRIPT.slice(SCRIPT.indexOf('function lineFits(stage) {'), SCRIPT.indexOf('const warmClock'));
  assert.deepEqual(body.match(/e === pill/g), ['e === pill'], 'nothing but the cut holds the squeezed pill: no squeeze is taken while it can still give way');
  assert.match(SCRIPT, /return end <= edge \+ GRAIN \/ \(window\.devicePixelRatio \|\| 1\);/);
  assert.match(SCRIPT, /attributeFilter: \['hidden', 'class', 'data-cache-window', 'style'\]/, 'data-fit and data-squeeze are not watched: setting them starts no new fitting');
});

test('for the same width and parts the tighter of two fits is kept, so that text changing back does not move the row', () => {
  /* Tighter, in order: stage 2 (the narrow box's lines) over any squeezing, more squeezed parts over fewer, stage 1 over 0. */
  assert.equal(F.tighter({ stage: 2, squeeze: [] }, { stage: 1, squeeze: ['clock', 'agents'] }), true);
  assert.equal(F.tighter({ stage: 1, squeeze: ['clock'] }, { stage: 1, squeeze: [] }), true);
  assert.equal(F.tighter({ stage: 1, squeeze: [] }, { stage: 0, squeeze: [] }), true);
  assert.equal(F.tighter({ stage: 0, squeeze: [] }, { stage: 1, squeeze: [] }), false, 'a looser fit is not kept');
  assert.equal(F.tighter({ stage: 1, squeeze: ['clock'] }, { stage: 1, squeeze: ['clock'] }), false, 'nor an equal fit');
  assert.equal(F.tighter(null, { stage: 0, squeeze: [] }), false, 'nor a missing fit');
  /* The fit is cached by the box's width, the parts the row shows and the cache's state; the narrow box clears it. */
  assert.match(SCRIPT, /const parts = \[\.\.\.tools\.children\]\.filter\(shown\)\.map\(\(e\) => e\.id \|\| e\.classList\[0\] \|\| e\.tagName\);/);
  assert.match(SCRIPT, /return `\$\{parts\.join\(','\)\}\|\$\{cache \? cache\.dataset\.cacheWindow \|\| '' : ''\}`;/);
  assert.match(SCRIPT, /const rowKey = \(\) => `\$\{composer\.clientWidth\}\|\$\{partsKey\(\)\}`;/);
});

test("a box up to 15 pixels wider than where its row last needed the narrow box's lines keeps those lines while the parts are the same: dragged back and forth across the one-line width, it changes once each way", () => {
  assert.equal(F.LINES_SLACK, 16);
  const last = { width: 400, parts: 'attach,slashBtn,ring,model|cold' };
  assert.equal(F.stays(null, 401, last.parts), false, 'never in the lines, nothing to keep');
  assert.equal(F.stays(last, 401, last.parts), true, 'just over the width, the lines kept');
  assert.equal(F.stays(last, 415, last.parts), true, 'up to 15 pixels wider');
  assert.equal(F.stays(last, 416, last.parts), false, '16 pixels wider: one line');
  assert.equal(F.stays(last, 405, 'attach,slashBtn,ring,model,subBtn|cold'), false, 'with other parts the row is fitted afresh');
  assert.equal(F.stays(last, 400, last.parts), false, 'at the width where it last needed the lines, a row that fits on one line takes one line');
  assert.equal(F.stays(last, 380, last.parts), false, 'and so does a narrower one: a row that needed the lines wider than it fits now');
  /* Dragged wider from the narrow box, back a little, and wider again: the lines go once, at 416 pixels, and come back
     only where the row does not fit on one line. */
  const fitsAt = (w) => w > 404;
  let held = null;
  const shapes = [];
  for (const w of [390, 398, 400, 402, 406, 410, 404, 408, 412, 416, 420, 412, 405, 404, 403, 402]) {
    let lines;
    if (w <= 400) { held = { width: w, parts: last.parts }; lines = true; }
    else if (!fitsAt(w)) { held = { width: w, parts: last.parts }; lines = true; }
    else if (F.stays(held, w, last.parts)) lines = true;
    else { held = null; lines = false; }
    shapes.push(lines ? 2 : 1);
  }
  assert.deepEqual(shapes, [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 2, 2, 2], 'two lines to 420 pixels, one line back down to 405, two again at 404');
  const changes = shapes.filter((s, i) => i && s !== shapes[i - 1]).length;
  assert.equal(changes, 2, 'once each way');
});

test("a file's pill keeps its name whole: a squeezed row does not cut it short, and in the narrow box it moves to a line of its own before it is cut", () => {
  /* At stage 1 only a selection's pill may be cut short; a row that would cut a file's name goes on to the next
     squeeze and then to the narrow box's lines. */
  assert.match(SCRIPT, /const chip = document\.getElementById\('ctxPill'\);\n\s*const pill = chip && !chip\.classList\.contains\('ctx-file'\) \? chip : null;/);
  /* On the narrow box's lines the pill, a file's or a selection's, is laid out at its whole width: it moves to a line
     of its own when the line it would share has no room for it, and is cut short only when even a line of its own is
     too narrow. */
  const at = CHAT_CSS.lastIndexOf('@container composer (max-width: 400px) or style(--fit-lines: 1) {');
  const narrow = CHAT_CSS.slice(at, CHAT_CSS.indexOf('\n}\n', at) + 2);
  const RULE = `${P} #tools .ctx-pill:is(.ctx-file, .ctx-selection)`;
  assert.match(narrow, /\n\s*body:not\(\[data-agent="Codex"\]\) #tools \.ctx-pill:is\(\.ctx-file, \.ctx-selection\) \{\n\s*flex: 0 1 auto;\n\s*\}/);
  assert.ok(css.compare(css.specificity(RULE), css.specificity('body[data-agent] #tools .ctx-pill')) > 0, "the pill's rule outranks the narrow box's pill rule");
  assert.ok(css.compare(css.specificity(`${FIT} #ctxPill`), css.specificity(RULE)) > 0, 'the squeezed row\'s own rule still wins');
});

test("in the narrow box a selection's pill on a line of its own gives up its last word where that brings it back after the model's name", () => {
  /* Read where look() reads the model's line: the pill off that line, its width without its last word, its margins
     and the row's gap, within what the line has left past its last part. */
  assert.match(SCRIPT, /if \(whole && shown\(model\) && shown\(pill\) && shown\(word\)\) \{\n\s*const mb = model\.getBoundingClientRect\(\), pb = pill\.getBoundingClientRect\(\);\n\s*if \(!\(pb\.top < mb\.bottom && pb\.bottom > mb\.top\)\) \{/);
  assert.match(SCRIPT, /wordUp = pb\.width - word\.getBoundingClientRect\(\)\.width \+ px\(c\.marginLeft\) \+ px\(c\.marginRight\) \+ gap <= free;/);
  assert.match(SCRIPT, /wordCut: shown\(word\) && \(overflow\(label\) > 0 \|\| wordUp\)/);
  /* Given that reading, F.next takes the word step once no earlier step is left. */
  const m = { off: false, modeCut: 0, modeShown: 60, font: 13, warm: false, readings: 0, room: 40, roomNoWord: 40, wordCut: true, whole: true, icons: 0 };
  assert.equal(F.next(m, ['readings']), 'word');
  assert.equal(F.next(m, ['readings', 'word']), null);
});
