// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn's change card on a Codex page (media/codex-timeline.css over media/chat.css), drawn as Codex's page draws it in
 * every theme: the page's own ground in a faint 1px edge rounded 10px, a 64px head, the icon on no block of its own, the
 * title 13px and medium, the counts 12px on one line, and Undo and View changes 28px high, rounded 10px, in 12px words,
 * View changes a quiet button (a 2.5% fill in an 8% edge of the words' colour) rather than one drawn in the theme's
 * accent. Where the card is narrow the title and the counts give up their room and are cut at its edge rather than
 * folded onto two lines. The window step cx-tl-cards measures the same card.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const TL = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');

/* The declarations of every top-level rule of `css` whose selector list has `sel` in it, in source order, merged. */
function decls(css, sel) {
  const out = {};
  const body = String(css).replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '{') {
      if (depth === 0) {
        const head = body.slice(start, i).trim();
        const end = body.indexOf('}', i);
        const inner = body.slice(i + 1, end);
        if (!head.startsWith('@') && head.split(',').map((s) => s.trim()).includes(sel)) {
          for (const d of inner.split(';')) {
            const m = /^\s*([-\w]+)\s*:\s*([\s\S]+?)\s*$/.exec(d);
            if (m) out[m[1]] = m[2];
          }
        }
        if (!head.startsWith('@')) { i = end; start = end + 1; continue; }
      }
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) start = i + 1;
    }
  }
  return out;
}

const CARD = 'body.cx-tl #log .changes-card';
const EDGE = 'color-mix(in srgb, var(--vscode-foreground) 8%, transparent)';

test('the card is on the input boxes\' colour at half strength in a 1px edge of the words\' colour at 8%, rounded 10px', () => {
  const box = decls(TL, `${CARD} .changes-box`);
  assert.equal(box.border, `1px solid ${EDGE}`);
  assert.equal(box['border-radius'], '10px');
  assert.match(box.background || '', /var\(--vscode-input-background, var\(--vscode-editor-background\)\) 50%, transparent/);
  /* The hit area over the head is rounded as the card is. */
  assert.equal(decls(TL, '.cx-changes-hit')['border-radius'], '10px');
});

test('its head is 64px high, 12px in at either side', () => {
  const head = decls(TL, `${CARD} .changes-head`);
  assert.equal(head['min-height'], '64px');
  assert.equal(head.padding, '0 12px');
  assert.equal(head.gap, '10px');
});

test('its icon is 24px on a 40px block rounded 10px', () => {
  const icon = decls(TL, `${CARD} .changes-icon`);
  assert.match(icon.background || '', /var\(--vscode-sideBar-background, var\(--vscode-editor-background\)\) 92%, transparent/);
  assert.equal(icon.height, '40px');
  assert.equal(icon['border-radius'], '10px');
  assert.equal(icon.width, '40px');
  assert.equal(decls(TL, `${CARD} .changes-icon .codicon`)['font-size'], '24px');
});

test('the title is 13px and medium, the counts 12px on one line, cut with an ellipsis', () => {
  const title = decls(TL, `${CARD} .changes-title`);
  assert.equal(title['font-size'], '13px');
  assert.equal(title['font-weight'], '500');
  const counts = decls(TL, `${CARD} .changes-counts`);
  assert.equal(counts['font-size'], '12px');
  assert.equal(counts['white-space'], 'nowrap');
  assert.equal(counts.display, 'block');
  assert.equal(counts['text-overflow'], 'ellipsis');
  assert.equal(decls(TL, `${CARD} .changes-counts > :not(:first-child)`)['margin-left'], '4px');
  /* The words' column cuts them at its edge where the card is narrow, rather than folding them. */
  assert.equal(decls(TL, `${CARD} .changes-words`).overflow, 'hidden');
});

test('Undo is 28px high, rounded 10px, in 12px words with a 14px arrow', () => {
  const undo = decls(TL, `${CARD} .changes-undo`);
  assert.equal(undo.height, '28px');
  assert.equal(undo['font-size'], '12px');
  assert.equal(undo.padding, '0 8px');
  assert.equal(undo['border-radius'], '10px');
  assert.equal(decls(TL, `${CARD} .changes-undo .codicon`)['font-size'], '14px');
  assert.equal(decls(TL, `${CARD} .changes-undo[hidden]`).display, 'none');
});

test('View changes is a quiet button in every theme: 28px high, rounded 10px, a 2.5% fill in an 8% edge', () => {
  const view = decls(TL, `${CARD} .changes-view`);
  assert.equal(view.height, '28px');
  assert.equal(view['font-size'], '12px');
  assert.equal(view['border-radius'], '10px');
  assert.equal(view.border, `1px solid ${EDGE}`);
  assert.equal(view.background, 'color-mix(in srgb, var(--vscode-foreground) 2.5%, transparent)');
  assert.equal(view.color, 'var(--vscode-foreground)');
  assert.equal(decls(TL, `${CARD} .changes-view[hidden]`).display, 'none');
  /* No theme's rule draws the card or its button in another colour. */
  assert.doesNotMatch(TL, /high-contrast[^{]*\.changes-(box|view|card)/);
});
