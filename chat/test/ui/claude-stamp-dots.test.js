// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A call's time line on a Claude Code page, whose parts are in one inline box (media/claude-time-line.css, .stamp),
 * wraps as Claude Code Plus wraps it: between the parts, each part whole, every "·" kept at the end of the line before,
 * so that no wrapped line begins with one. The only breaks are the ones that show nothing after each "·" and inside a
 * part too long for a line; the spaces around each "·" hold. The rules of chat.css for a time line that is not in such
 * a box do not reach the box, so it has its own, after chat.css.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const LINE = fs.readFileSync(path.join(MEDIA, 'claude-time-line.css'), 'utf8');
const ROW = 'body[data-agent="Claude Code"] :is(.reply.remark, .tool.tl).tl > .meta > .stamp';

function rules(css) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let m;
  while ((m = re.exec(text))) out.push([m[1].trim().replace(/\s*\n\s*/g, ' '), m[2]]);
  return out;
}
/* The declarations of the rule whose selector list is `sel`, as { property: value }. */
function decls(sel) {
  const r = rules(LINE).find(([s]) => s === sel);
  assert.ok(r, `a rule for ${sel}`);
  return Object.fromEntries(r[1].split(';').map((d) => d.trim()).filter(Boolean).map((d) => { const i = d.indexOf(':'); return [d.slice(0, i).trim(), d.slice(i + 1).trim()]; }));
}

test('the figures of a time line in its box do not break at their spaces', () => {
  const d = decls(`${ROW} > .call-figures`);
  assert.equal(d['white-space'], 'nowrap');
  assert.equal(d['overflow-wrap'], 'anywhere', 'a part longer than a line still breaks');
});

test('each part, and the words before the figures, may wrap inside themselves', () => {
  const d = decls(`${ROW} > .call-figures::before, ${ROW} > .call-figures > :is(.fig, .dur)`);
  assert.equal(d['white-space'], 'normal');
});

test('a break that shows nothing comes after each "·" between the parts, and only there', () => {
  const d = decls(`${ROW} > .call-figures > :is(.fig-sep, .dur-sep)::after`);
  assert.equal(d.content, "'\\200b'");
  assert.equal(d['white-space'], 'normal');
});

test('the "·" after the delay keeps to the delay, its spaces holding, the break after it', () => {
  const sel = `body[data-agent="Claude Code"]:not([data-off~="timestamps"]) :is(.msg.reply, .tool).tl > .meta > .stamp > .elapsed + .call-figures::before`;
  assert.equal(decls(sel).content, "'\\00a0\\00b7\\00a0\\200b'");
});

test('no rule of the box lets its figures wrap at their spaces again', () => {
  for (const [sel, body] of rules(LINE)) {
    if (!/\.stamp > \.call-figures$/.test(sel)) continue;
    assert.doesNotMatch(body, /white-space:\s*normal/, sel);
  }
});

test('the parts keep their own box, each whole, no wider than the line', () => {
  const d = decls(`${ROW} > .call-figures > :is(.fig, .dur)`);
  assert.equal(d.display, 'inline-block');
  assert.equal(d['max-width'], '100%');
});
