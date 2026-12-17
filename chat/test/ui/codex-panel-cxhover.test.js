// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Under the pointer on a Codex conversation's page (media/codex-timeline.js, media/codex-timeline.css), as Codex's own
 * page draws it: Hook feedback under a hook's feedback is a link whose dim words light up to the page's colour, and
 * a change card's View changes has no tip of its own, a fill of 8% white and the same 8% edge it has at rest.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');
const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');

/* The declarations of the first rule whose selector list holds `selector`. */
function rule(selector) {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(CSS))) {
    const sels = m[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((s) => s.trim());
    if (sels.includes(selector)) return m[2];
  }
  return null;
}

test("Hook feedback's words light up to the page's own colour under the pointer", () => {
  const hover = rule('.cx-hook-link:hover');
  assert.ok(hover, 'a hover rule for the Hook feedback block');
  assert.match(hover, /color:\s*var\(--vscode-foreground\)/);
  assert.match(rule('.cx-hook-label'), /color:\s*var\(--muted\)/, 'dim at rest');
});

test('View changes has no tip of its own', () => {
  assert.doesNotMatch(SRC, /Open the changes in a diff tab/);
  const mount = SRC.slice(SRC.indexOf('function mountChanges('), SRC.indexOf('function paintChanges('));
  assert.match(mount, /tip\(entry\.viewBtn, ''\);/, 'its title and tip are taken off');
});

test('View changes under the pointer: 8% white, its 8% edge kept', () => {
  const hover = rule('body.cx-tl #log .changes-card .changes-view:hover');
  assert.ok(hover, 'a hover rule');
  assert.match(hover, /background:\s*rgb\(255 255 255 \/ 8%\)/);
  assert.match(hover, /border-color:\s*color-mix\(in srgb, var\(--vscode-foreground\) 8%, transparent\)/);
  assert.doesNotMatch(hover, /toolbar-hoverBackground/);
  const light = rule('body.vscode-light.cx-tl #log .changes-card .changes-view:hover');
  assert.match(light, /background:\s*rgb\(0 0 0 \/ 8%\)/, 'black on a light theme');
});
