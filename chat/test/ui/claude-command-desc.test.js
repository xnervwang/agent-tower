// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line under a command on a Claude Code or OpenCode request card that says what the command does
 * (media/claude-look.css). The Claude Code panel sets what a request says under its question at the chat's size on
 * lines 1.45 high, and keeps the one under a command at least 1.5em high, so that one line of it is 19.5px high at the
 * usual 13px though its words take 18.85px. Any other line a card says under its question (a plan's) has no such floor.
 * A Codex page keeps its own card.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');
const P = require('../../media/chat.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const MEDIA = path.join(ROOT, 'media');
const PAGE = chatText.script();
const EVERY_PAGE = 'body[data-agent]';
const CARD = `${EVERY_PAGE} .permission:not(.settled)`;
/* The open card's rules shared by every page: its frame, title, fold button and spacing. */
const OPEN = 'body[data-agent] .permission:not(.settled)';
const DESC = `${CARD} .perm-desc`;
const UNDER_COMMAND = `${CARD} .perm-what.mono ~ .perm-desc`;
/* The chat's usual text size, and what the panel's line under a command measures at it. */
const TEXT = 13;
const PANEL_LINE = 18.85;
const PANEL_FLOOR = 19.5;

/* The parts of selector list `head` between its commas outside brackets. */
function topLevel(head) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of head) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  return cur.trim() ? [...out, cur] : out;
}
/* The rules of style sheet `css` in order, { at, selector, decl } for each selector of each rule: `at` the conditions
   of the @media, @container or @supports blocks it is in, `decl` its declarations by property. @keyframes and
   @font-face are left out. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const read = (body, at) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (/^@(media|container|supports)\b/.test(head)) read(inner, [...at, head]);
      else if (!head.startsWith('@')) {
        const decl = {};
        for (const part of inner.split(';')) {
          const colon = part.indexOf(':');
          if (colon > 0) decl[part.slice(0, colon).trim()] = part.slice(colon + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ at, selector, decl });
      }
      i = j;
    }
  };
  read(text, []);
  return out;
}

/* Every sheet the page loads from media/, in its order, with its rules. */
const SHEETS = pageFiles.STYLES.filter((s) => s[0] === 'media').map(([, file]) => ({ file, rules: rulesOf(fs.readFileSync(path.join(MEDIA, file), 'utf8')) }));
const LOOK = SHEETS.find((s) => s.file === 'claude-look.css');
/* The declarations of claude-look.css's top-level rules for `selector`, merged in order. */
const declOf = (selector) => Object.assign({}, ...LOOK.rules.filter((r) => r.selector === selector && !r.at.length).map((r) => r.decl));
/* Whether `selector` reaches a Codex page only. */
const codexOnly = (selector) => /\[data-look="(?:codex|panel)"\]/.test(selector.split(EVERY_PAGE).join(''));
/* The rules of every sheet whose selector ends at a card's description itself (not at a pseudo-element or a part in it). */
const descRules = () => SHEETS.flatMap((s) => s.rules.filter((r) => /\.perm-desc(:[a-z-]+(\([^)]*\))?)*$/.test(r.selector) && !/::/.test(r.selector)).map((r) => ({ file: s.file, ...r })));

test('what a request says under its question is at the chat\'s size on lines 1.45 high, in the quiet ink, 4px over what follows', () => {
  const d = declOf(DESC);
  assert.equal(d['font-size'], 'var(--vscode-chat-font-size, 13px)', 'the chat\'s size, as the panel\'s description');
  assert.equal(d['line-height'], '1.45', 'a number, so that the lines follow the chat\'s size');
  assert.equal(d.margin, '0 0 4px');
  assert.equal(d.color, 'var(--cc-quiet)');
  assert.equal(Math.round(TEXT * Number(d['line-height']) * 100) / 100, PANEL_LINE, 'its lines 18.85px high at the usual size, as the panel\'s');
  assert.equal(d['min-height'], undefined, 'no floor for every line a card says under its question: a plan\'s has none on the panel');
});

test('under a command it is at least 1.5em high, so that one line of it is 19.5px high at the usual size, as on the Claude Code panel', () => {
  const rules = LOOK.rules.filter((r) => r.selector === UNDER_COMMAND);
  assert.equal(rules.length, 1, 'one rule, outside any @media block');
  assert.deepEqual(rules[0].at, []);
  assert.deepEqual(rules[0].decl, { 'min-height': '1.5em' }, 'the floor in the description\'s own size, not in pixels');
  assert.equal(TEXT * parseFloat(rules[0].decl['min-height']), PANEL_FLOOR);
  assert.ok(PANEL_FLOOR > PANEL_LINE, 'one line of it is taller than its words');
});

test('the floor reaches the line under a command only: a command\'s box comes before it and is the only box drawn in monospace', () => {
  assert.match(PAGE, /entry\.el\.append\(meta, entry\.heading, entry\.what, entry\.boxes, entry\.desc,/, 'the request\'s call comes before what it says under it');
  assert.match(PAGE, /entry\.what\.classList\.toggle\('mono', lines\.mono\);/, 'the call is in monospace as its lines say');
  const command = P.requestLines({ tool: 'Bash', command: 'ls -la', description: 'List the files' }, false);
  assert.deepEqual([command.mono, command.what, command.desc], [true, 'ls -la', 'List the files'], 'a command in monospace, what it does under it');
  const plan = P.requestLines({ tool: 'ExitPlanMode', plan: 'Step one' }, false);
  assert.deepEqual([plan.mono, plan.what, plan.desc], [false, '', 'Select text in the plan to add comments'], 'a plan\'s line has no command before it');
  const edit = P.requestLines({ tool: 'Edit', path: '/work/notes.txt', summary: 'Edit notes.txt' }, false);
  assert.equal(edit.mono, false, 'an edit names its file in the title, not in a command\'s box');
  const tool = P.requestLines({ tool: 'mcp__docs__search', summary: 'search', detail: 'Search the docs' }, false);
  assert.deepEqual([tool.mono, tool.desc], [false, ''], 'any other tool has no line under a command');
});

test('no rule changes the line\'s size, its lines or its height after these, and the card\'s cap never shrinks it', () => {
  const later = descRules().filter((r) => !(r.file === 'claude-look.css' && [DESC, UNDER_COMMAND].includes(r.selector)) && r.file !== 'chat.css'
    && r.selector.startsWith(EVERY_PAGE)
    && ['font-size', 'font', 'line-height', 'min-height', 'height', 'max-height', 'overflow', 'overflow-y', 'flex', 'flex-shrink'].some((k) => k in r.decl));
  assert.deepEqual(later.map((r) => `${r.file}: ${r.selector}`), []);
  const base = descRules().filter((r) => r.file === 'chat.css' && !codexOnly(r.selector) && ['line-height', 'min-height', 'height', 'max-height'].some((k) => k in r.decl));
  assert.deepEqual(base.map((r) => r.selector), [], 'chat.css sets none of these for the line either');
  /* The card is a column of its parts as high as they are: a cap that let them give way could push the line under a
     command down to its 1.5em floor and its words run over what follows. The one cap is the room every open card has,
     as on the panel, and on a card with a command all but the command's box keep their height under it, the card
     scrolling instead. */
  const capped = SHEETS.flatMap((s) => s.rules.filter((r) => /\.permission(:not\(\.settled\))?$/.test(r.selector) && !codexOnly(r.selector)
    && ['max-height', 'height'].some((k) => k in r.decl)).map((r) => `${s.file}: ${r.selector}`));
  assert.deepEqual(capped, [`claude-command-cap.css: ${OPEN}`], 'only the room of every open card');
  const room = SHEETS.find((s) => s.file === 'claude-command-cap.css').rules;
  assert.equal(Object.assign({}, ...room.filter((r) => r.selector === OPEN).map((r) => r.decl))['overflow-y'], 'auto', 'a card over its room scrolls');
  const keep = room.filter((r) => r.selector === `body[data-agent] .permission:not(.settled):has(> .perm-what.mono:not([hidden])) > :not(.perm-what.mono)`);
  assert.equal(Object.assign({}, ...keep.map((r) => r.decl))['flex-shrink'], '0', 'what is under a command does not give way to the room');
});

test('the rules reach every page but a Codex one, after the page\'s own sheet', () => {
  assert.ok(DESC.startsWith(`${EVERY_PAGE} `) && UNDER_COMMAND.startsWith(`${EVERY_PAGE} `), 'an OpenCode page has the same line as a Claude Code page');
  const styles = pageFiles.STYLES.map((s) => s[1]);
  assert.ok(styles.indexOf('chat.css') < styles.indexOf('claude-look.css'), 'claude-look.css comes after chat.css');
  const floors = descRules().filter((r) => 'min-height' in r.decl).map((r) => `${r.file}: ${r.selector}`);
  assert.deepEqual(floors, [`claude-look.css: ${UNDER_COMMAND}`], 'the one floor, which a Codex page does not get');
});
