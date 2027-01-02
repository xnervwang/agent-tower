// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row a request you denied leaves in the log on a Codex, an OpenCode or an Antigravity page ("Permission … ·
 * Denied", chat.js fill: `permission settled tl decision-deny`), worked out as the browser cascades the page's style
 * sheets (css-cascade.js): your no, not a failure, so its dot is the hollow quiet ring of a declined call and its
 * Denied is in the quiet ink, not in the error colours of a failed row; and the strip the row cuts away left of its
 * text, which hides the "·" of an answer that starts a line, starts right of the dot, so that none of the dot is cut.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');
const { rulesOf, el, pseudo, cascade } = require('./css-cascade');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const RULES = pageFiles.STYLES.filter((s) => s[0] === 'media')
  .flatMap(([, file]) => rulesOf(fs.readFileSync(path.join(MEDIA, file), 'utf8'), file));
/* VS Code sets its theme's colours on the page's root: each stands for itself here. */
const outside = (name) => (name.startsWith('--vscode-') ? `{${name}}` : undefined);
const { computed } = cascade(RULES, { outside });

/* A page of `agent` in `look`, in a dark theme, with a denied request's row and a failed call's row in its log. */
function page(agent, look) {
  const result = el('span', { classes: ['perm-result', 'decision-deny'], text: 'Denied' });
  const denied = el('div', { classes: ['permission', 'settled', 'tl', 'decision-deny'] }, [el('span', { classes: ['perm-text'], text: 'Permission bash' }), result]);
  const failed = el('div', { classes: ['tool', 'tl', 'state-error'] });
  el('body', { classes: ['vscode-dark'], attrs: { 'data-agent': agent, 'data-look': look } }, [el('main', { id: 'log' }, [denied, failed])]);
  return { denied, result, failed };
}
const PAGES = [['Codex', 'codex'], ['OpenCode', 'panel'], ['Antigravity', 'panel']];
/* The pixels of a length such as 11px or calc(20px - 12px). */
const px = (v) => {
  const s = String(v || '').replace(/^calc\((.*)\)$/, '$1').trim();
  const m = /^(-?[\d.]+)px(?:\s*([+-])\s*(-?[\d.]+)px)?$/.exec(s);
  if (!m) return NaN;
  return Number(m[1]) + (m[2] ? (m[2] === '+' ? 1 : -1) * Number(m[3]) : 0);
};

test("a denied request's row has the quiet ring of a declined call for its dot and its Denied in the quiet ink, not a failure's red", () => {
  for (const [agent, look] of PAGES) {
    const { denied, result, failed } = page(agent, look);
    const dot = pseudo(denied, 'before');
    const red = computed(pseudo(failed, 'before'), 'background');
    assert.equal(computed(dot, 'background'), 'transparent', `${agent}: the dot is hollow`);
    assert.notEqual(computed(dot, 'background'), red, `${agent}: not the failed row's red`);
    assert.match(String(computed(dot, 'border')), /^1\.5px solid /, `${agent}: a ring 1.5px wide`);
    assert.ok(computed(result, 'color') && !/errorForeground/.test(computed(result, 'color')), `${agent}: Denied is not in the error colour: ${computed(result, 'color')}`);
  }
});

test("the strip a denied request's row cuts away left of its text starts right of its dot", () => {
  for (const [agent, look] of PAGES) {
    const { denied } = page(agent, look);
    const dot = pseudo(denied, 'before');
    const right = px(computed(dot, 'left')) + px(computed(dot, 'width'));
    const clip = String(computed(denied, 'clip-path'));
    const cut = px((/^polygon\(-50px -50px, (.+?) -50px,/.exec(clip) || [])[1]);
    assert.ok(Number.isFinite(right) && Number.isFinite(cut), `${agent}: ${clip}`);
    assert.ok(cut >= right, `${agent}: the cut starts at ${cut}px, the dot ends at ${right}px`);
  }
});
