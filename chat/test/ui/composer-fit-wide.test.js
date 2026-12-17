// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the row under a message box wider than the narrow box's 400px on a Claude Code or OpenCode page
 * (media/composer-fit.js wide(), media/claude-composer-footer.css, chat.css), fitted as the Claude Code panel's new look
 * picks its footer's fit stage: as it is where its parts fit on its line; else squeezed onto it, the selection's pill
 * saying "3 lines" without its mark, cut short down to 52px, and the warm cache's watch giving up its mark and then its
 * minutes where that is still not enough; else the narrow box's two lines. The stages are checked on a model of the
 * row with the widths of a Claude Code page with an editor beside it.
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
 * as composer-fit.js counts them: their widths and 2px gaps, a pixel of slack, no gaps once squeezed; squeezed, the
 * pill not short of its `squeezed` width while a squeeze is left, for any part of a pixel short its × goes off its
 * words' line, and at its 52px once no squeeze is left (`last`).
 */
function rowOf({ room, pill = 132, squeezed = 61, clock = 44, bare = 26, model = 110, mode = 86 }) {
  const fits = (stage, squeeze, last) => {
    const watch = !clock ? 0 : squeeze.includes('countdown') ? null : squeeze.includes('clock') ? bare : clock;
    const parts = [26, 26, 26, model, pill ? (stage === 1 ? (last ? 52 : squeezed) : pill) : null, 0, watch, 26, 26, 26, mode].filter((w) => w != null);
    const gaps = stage === 1 ? 0 : 2 * (parts.length - 1);
    const slack = stage === 1 && pill && !last ? 0 : 1;
    return parts.reduce((a, b) => a + b, 0) + gaps <= room + slack && (stage !== 1 || !pill || squeezed >= 52);
  };
  return { fits, has: () => !!clock };
}
const at = (room, more = {}) => { const r = rowOf({ room, ...more }); return F.wide(r.fits, r.has); };

test('a row whose parts fit on its line stays as it is', () => {
  assert.deepEqual(at(765), { stage: 0, squeeze: [] }, 'an 800px chat');
  assert.deepEqual(at(600), { stage: 0, squeeze: [] }, "the row's 565px is enough with 2px gaps");
});

test("a row with no room for its parts as they are is squeezed, the warm cache's watch giving up its mark and then its minutes only where that is still not enough", () => {
  /* Squeezed, the row takes 457px with the watch and the pill's 61px, 439 without the watch's mark, 404 without the
     watch and with the pill at its 52px. */
  assert.deepEqual(at(506), { stage: 1, squeeze: [] }, 'a 541px chat beside an editor');
  assert.deepEqual(at(460), { stage: 1, squeeze: [] });
  assert.deepEqual(at(457), { stage: 1, squeeze: [] }, 'the pill as wide as its words and its ×');
  assert.deepEqual(at(456), { stage: 1, squeeze: ['clock'] }, 'not the pill a pixel short of its words and its ×, its × off their line');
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
  assert.deepEqual(F.SQUEEZES, ['clock', 'countdown']);
  const asked = [];
  const got = F.wide((stage, squeeze) => { asked.push(`${stage}:${squeeze.join(' ')}`); return false; }, (s) => s === 'countdown');
  assert.deepEqual(got, { stage: 2, squeeze: [] });
  assert.deepEqual(asked, ['0:', '1:', '1:countdown']);
  assert.deepEqual(F.wide(() => true, () => true), { stage: 0, squeeze: [] });
  assert.deepEqual(F.wide((stage) => stage === 1, () => true), { stage: 1, squeeze: [] });
  /* Each ask says whether a squeeze is left after it: only the last of stage 1's is asked with none. */
  const lasts = [];
  F.wide((stage, squeeze, last) => { lasts.push(`${stage}:${squeeze.join(' ')}:${last}`); return false; }, () => true);
  assert.deepEqual(lasts, ['0::false', '1::false', '1:clock:false', '1:clock countdown:true']);
});

test('squeezed, the warm cache\'s watch gives up its mark and then its minutes before the pill is cut short, as the panel gives up its watch before its chip', () => {
  /* The panel beside an editor, its cache warm and lines selected: 499px wide the chip whole with its × and the watch
     whole; 489px the watch without its mark and the chip still whole, where cutting the chip by 9px would have kept the
     watch's mark; 469px the watch gone, the chip whole. With the pill's 52px all those rows would keep the watch. */
  assert.deepEqual(at(450), { stage: 1, squeeze: ['clock'] }, 'not the pill cut to 54px beside the whole watch');
  assert.deepEqual(at(436), { stage: 1, squeeze: ['clock', 'countdown'] }, 'not the pill cut to 58px beside the watch without its mark');
  /* With no squeeze left the pill is cut short down to its 52px, as the panel cuts its chip once its watch is gone. */
  assert.deepEqual(at(405), { stage: 1, squeeze: ['clock', 'countdown'] });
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
  assert.match(SCRIPT, /stageAt\(0, \[\]\);\n\s*if \(composer\.dataset\.fit !== undefined\) delete composer\.dataset\.fit;\n\s*if \(narrow\(\)\) \{ set\(F\.lower\(look\)\); return; \}\n\s*set\(\[\]\);\n\s*if \(!squeezes\) return;/);
  assert.match(SCRIPT, /const got = F\.wide\(\(stage, squeeze, last\) => \{ stageAt\(stage, squeeze\); return lineFits\(stage, last\); \}, warmClock\);\n\s*stageAt\(got\.stage, got\.squeeze\);\n\s*if \(got\.stage === 2\) \{\n\s*composer\.dataset\.fit = 'lines';\n\s*set\(F\.lower\(look\)\);/);
  /* The parts as they are laid out: the pill at stage 1 a pixel short of its words at most with its × on their line,
     and cut short down to its 52px once no squeeze is left, the others not cut; the last ends inside the row's padding,
     to the fraction of a pixel. */
  assert.match(SCRIPT, /if \(!\(stage === 1 && e === pill\) && cutBy\(e\) > 0\) return false;/, 'a part cut short does not fit');
  assert.match(SCRIPT, /if \(stage === 1 && e === pill && !last && \(pillShort\(pill\) > 1 \|\| dropOff\(pill\)\)\) return false;/, 'the pill short of its words, or its × off their line, while a squeeze is left');
  /* The × off the words' line: its box under theirs or over it, as claude-composer-footer.css wraps it in the pill. */
  assert.match(SCRIPT, /function dropOff\(pill\) \{\n\s*const x = pill\.querySelector\('\.ctx-drop'\), words = document\.getElementById\('addSelection'\);\n\s*if \(!shown\(x\) \|\| !shown\(words\) \|\| !pill\.contains\(words\)\) return false;\n\s*const xb = x\.getBoundingClientRect\(\), wb = words\.getBoundingClientRect\(\);\n\s*return xb\.top >= wb\.bottom - 1 \|\| xb\.bottom <= wb\.top \+ 1;/);
  assert.match(SCRIPT, /return end <= edge \+ GRAIN \/ \(window\.devicePixelRatio \|\| 1\);/);
  assert.match(SCRIPT, /attributeFilter: \['hidden', 'class', 'data-cache-window', 'style'\]/, 'data-fit and data-squeeze are not watched: setting them starts no new fitting');
});
