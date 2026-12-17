// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page's request card and shell call row, drawn the way the other pages draw them with the Claude Code
 * panel's new look:
 *
 *   - The request card's frame, title and fold button (claude-look.css, the request card), the card's spacing and its
 *     command box's heights (claude-command-cap.css) apply on every page, and the card on a Codex page gets the
 *     tokens they are computed from. codex-timeline.css does not place the fold button in the title on a Codex page.
 *   - A shell call's exit code pill, its failed box's edge in a high contrast theme and the arrows on the rows a
 *     wrapped command runs onto (claude-call-marks.css) apply to a Codex page's shell call, whose row gets the error
 *     inks those rules use (claude-error-ink.css, claude-edit-failure.css). chat.js marks a command without a line
 *     break on every page.
 *   - A character that changes the text's direction in a shell call's command is boxed on a Codex page too
 *     (claude-call-parts.css), with the edge that command-odd.css gives that row.
 *
 * On Claude Code and OpenCode pages each rule keeps its specificity: `[data-agent]` weighs the same as
 * `:not([data-agent="Codex"])`, and each part for a Codex page is an extra entry in a selector list.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (name) => fs.readFileSync(path.join(MEDIA, name), 'utf8');
const NOT_CODEX = ':not([data-agent="Codex"])';

/* Every style rule in a sheet, including those inside @media, as its selectors and its declarations. */
function rules(css) {
  const out = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const walk = (s) => {
    let i = 0;
    while (i < s.length) {
      const open = s.indexOf('{', i);
      if (open < 0) break;
      const head = s.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < s.length && depth) { if (s[j] === '{') depth++; else if (s[j] === '}') depth--; j++; }
      const body = s.slice(open + 1, j - 1);
      if (head.startsWith('@')) walk(body);
      else out.push({ sels: head.split(/,\s*(?![^()]*\))/).map((x) => x.trim()), body });
      i = j;
    }
  };
  walk(text);
  return out;
}

/* A rule that sets custom properties alone. */
const onlyTokens = (body) => body.split(';').map((x) => x.trim()).filter(Boolean).every((x) => x.startsWith('--'));

const decl = (body, prop) => {
  const m = new RegExp('(?:^|;)\\s*' + prop.replace(/[-]/g, '\\-') + '\\s*:\\s*([^;]+)').exec(body);
  return m ? m[1].trim() : null;
};

test('the request card\'s frame, title and fold button apply on a Codex page', () => {
  const all = rules(read('claude-look.css'));
  const card = all.filter((r) => r.sels.some((s) => /\.permission(\.folded)?:not\(\.settled\)( \.perm-(title|fold)\b|:focus-within|$)/.test(s)) && !onlyTokens(r.body));
  const frame = card.find((r) => decl(r.body, 'border-radius') === '12px' && decl(r.body, 'box-shadow') === 'var(--cc-card-shadow)');
  assert.ok(frame, 'the card\'s frame rule');
  const fold = card.find((r) => r.sels.some((s) => /\.permission:not\(\.settled\) \.perm-fold$/.test(s)));
  assert.ok(fold, 'the fold button rule');
  assert.equal(decl(fold.body, 'right'), '8px');
  assert.equal(decl(fold.body, 'width'), '24px');
  for (const r of card) for (const s of r.sels) {
    assert.ok(!s.includes(NOT_CODEX), s + ' leaves a Codex page out');
    assert.match(s, /^body\S*\[data-agent\]/, s);
  }
});

test('a Codex page\'s request card gets the tokens of the card\'s look', () => {
  const all = rules(read('claude-look.css'));
  const tokens = all.filter((r) => onlyTokens(r.body) && r.sels.some((s) => /\[data-agent="Codex"\] \.tool\.cc-shell$/.test(s)));
  assert.ok(tokens.length >= 9, 'token rules with a Codex shell row: ' + tokens.length);
  for (const r of tokens) {
    const shell = r.sels.find((s) => /\[data-agent="Codex"\] \.tool\.cc-shell$/.test(s));
    assert.ok(r.sels.includes(shell.replace(/\.tool\.cc-shell$/, '.permission')), r.sels.join(', '));
  }
  const base = tokens.find((r) => r.sels.includes('body:not([data-agent="Codex"])'));
  assert.ok(base && r0(base, '--cc-card-shadow') && r0(base, '--cc-quiet'), 'the base token rule gives the card shadow and quiet ink');
  function r0(r, p) { return decl(r.body, p) !== null; }
});

test('codex-timeline.css does not place the fold button in the title of a Codex page\'s card', () => {
  const all = rules(read('codex-timeline.css'));
  for (const r of all) for (const s of r.sels) {
    assert.ok(!/\.perm-fold/.test(s), s + ' draws the fold button its own way');
    if (/\[data-agent="Codex"\] \.permission:not\(\.settled\) \.perm-title$/.test(s)) {
      assert.equal(decl(r.body, 'padding-right'), null, s);
      assert.equal(decl(r.body, 'position'), null, s);
    }
  }
});

test('the card\'s spacing and its command box\'s heights apply on a Codex page', () => {
  const all = rules(read('claude-command-cap.css'));
  const room = all.filter((r) => /max-height|--room|--rows|--around|--command-height|--command-share|flex-shrink|flex/.test(r.body) && !r.sels.some((s) => /scrollbar|perm-row|cap-row/.test(s)));
  const card = room.find((r) => decl(r.body, '--room'));
  assert.ok(card, 'the card\'s room rule');
  assert.ok(card.sels.every((s) => s.startsWith('body[data-agent] ')), card.sels.join(', '));
  const box = room.find((r) => r.sels.some((s) => /> \.perm-what\.mono$/.test(s)) && decl(r.body, '--spare'));
  assert.ok(box, 'the command box\'s heights rule');
  assert.ok(box.sels.every((s) => s.startsWith('body[data-agent] ')), box.sels.join(', '));
  const takes = room.filter((r) => r.sels.some((s) => /data-command-takes|data-full|:has\(> \.perm-what\.mono/.test(s)));
  assert.ok(takes.length >= 5, 'takes rules: ' + takes.length);
  for (const r of takes) for (const s of r.sels) assert.ok(!s.includes(NOT_CODEX), s);
});

test('a Codex page\'s shell call has the exit code pill, the failed edge and the wrapped command\'s arrows', () => {
  const all = rules(read('claude-call-marks.css'));
  const pill = all.filter((r) => r.sels.some((s) => /\.tool-head > \.exit-code$/.test(s)));
  assert.equal(pill.length, 3);
  for (const r of pill) {
    const theirs = r.sels.find((s) => s.includes(NOT_CODEX));
    assert.ok(theirs, 'the Claude Code and OpenCode pages keep their selector');
    assert.ok(r.sels.includes(theirs.replace(NOT_CODEX + ' .tool-head', '[data-agent="Codex"] .tool.cc-shell > .tool-head')), r.sels.join(', '));
  }
  assert.equal(decl(pill[0].body, 'border-radius'), '1em');
  const edge = all.find((r) => r.sels.some((s) => /\.tool\.cc-shell\.state-error(:not\(:has\(> \.tool-head > \.tool-state\.declined\)\))?$/.test(s)));
  assert.deepEqual(edge.sels, ['body.vscode-high-contrast[data-agent] .tool.cc-shell.state-error:not(:has(> .tool-head > .tool-state.declined))']);
  const wrap = all.filter((r) => r.sels.some((s) => /\.tool-in(\.one-line|:not\(\.cmd-lines\)) pre(::after)?$/.test(s)));
  assert.equal(wrap.length, 2);
  for (const r of wrap) assert.ok(r.sels.every((s) => s.startsWith('body[data-agent] .tool.cc-shell ')), r.sels.join(', '));
});

test('a Codex page\'s shell call row gets the error inks its exit code pill uses', () => {
  for (const [name, props] of [['claude-error-ink.css', ['--cc-error', '--cc-error-text']], ['claude-edit-failure.css', ['--ef-error-mark', '--ef-error-label']]]) {
    const all = rules(read(name)).filter((r) => onlyTokens(r.body) && props.some((p) => decl(r.body, p)));
    assert.ok(all.length >= 3, name + ': ' + all.length);
    for (const r of all) for (const s of r.sels.filter((x) => x.includes(NOT_CODEX))) {
      assert.ok(r.sels.includes(s.replace(NOT_CODEX, '[data-agent="Codex"]') + ' .tool.cc-shell'), name + ': ' + r.sels.join(', '));
    }
  }
});

test('the odd characters in a Codex page\'s shell command are boxed with the edge that command-odd.css gives its row', () => {
  const odd = rules(read('command-odd.css')).find((r) => decl(r.body, '--cc-odd-character-border'));
  assert.ok(odd.sels.includes('body[data-agent="Codex"] .tool.cc-shell'), odd.sels.join(', '));
  assert.ok(odd.sels.includes('body:not([data-agent="Codex"])'));
  const box = rules(read('claude-call-parts.css')).find((r) => r.sels.some((s) => /\.tool-in pre \[data-odd\]$/.test(s)));
  assert.deepEqual(box.sels, ['body:is([data-agent="Claude Code"], [data-agent="Codex"]) .tool .tool-in pre [data-odd]']);
  assert.equal(decl(box.body, 'outline'), '1px solid var(--cc-odd-character-border)');
});

test('chat.js marks a shell command without a line break on every page', () => {
  const src = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
  const line = src.split('\n').find((l) => /classList\.toggle\('one-line', ccShell/.test(l));
  assert.ok(line, 'the one-line toggle');
  assert.doesNotMatch(line, /AGENT/);
});
