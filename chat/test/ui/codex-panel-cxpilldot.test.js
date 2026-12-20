// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colour of the background pill's dot (media/chat.css) for each value of #background's data-dot, on each agent's
 * page: which of the page's rules for the dot wins the cascade, and the colour it gives. A Codex page draws its own green
 * only while work runs and its own red while a sub-agent waits; a wake-up alone is orange and nothing left is grey, as on
 * the other pages.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/* The selectors that style the pill's dot, as [agent or '', dot or ''], with the rule's declarations and order; a rule
   on the Codex look is a Codex page's. */
const DOT_SEL = /^(?:body\[data-(?:agent="([^"]+)"|look="(codex)")\]\s+)?#background(?:\[data-dot="([^"]+)"\])?\s*>\s*summary::before$/;
const rules = [];
let order = 0;
for (const m of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const decl = {};
  for (const d of m[2].split(';')) {
    const at = d.indexOf(':');
    if (at > 0) decl[d.slice(0, at).trim()] = d.slice(at + 1).trim();
  }
  for (const raw of m[1].split(',')) {
    const sel = raw.trim();
    if (!/#background\b/.test(sel) || !/summary::before$/.test(sel)) continue;
    const s = DOT_SEL.exec(sel);
    assert.ok(s, `a selector of the pill's dot this check knows how to match: ${sel}`);
    const agent = s[1] || (s[2] ? 'Codex' : '');
    rules.push({ sel, agent, dot: s[3] || '', decl, order: order++,
      spec: [1, (agent ? 1 : 0) + (s[3] ? 1 : 0), 2 + (agent ? 1 : 0)] });
  }
}

/* The winning value of `prop` for the dot of a page of `agent` whose pill has data-dot `dot`, and the rule it comes from. */
function computed(agent, dot, prop) {
  const hits = rules.filter((r) => r.decl[prop] !== undefined && (!r.agent || r.agent === agent) && (!r.dot || r.dot === dot));
  hits.sort((a, b) => a.spec[0] - b.spec[0] || a.spec[1] - b.spec[1] || a.spec[2] - b.spec[2] || a.order - b.order);
  const win = hits[hits.length - 1];
  return win ? { value: win.decl[prop], sel: win.sel } : { value: undefined, sel: '' };
}

const ORANGE = 'var(--vscode-charts-orange)';
const GREY = 'var(--vscode-descriptionForeground)';
const RED = 'var(--vscode-charts-red, #ef4444)';

test('a Codex page\'s pill: its own green while work runs, its own red while a sub-agent waits', () => {
  assert.deepEqual(computed('Codex', 'working', 'background'),
    { value: 'var(--cx-green)', sel: 'body[data-look="codex"] #background[data-dot="working"] > summary::before' });
  assert.deepEqual(computed('Codex', 'waiting', 'background'),
    { value: '#ef4444', sel: 'body[data-look="codex"] #background[data-dot="waiting"] > summary::before' });
});

test('a Codex page\'s pill with only a wake-up left is the shared orange, not green', () => {
  assert.deepEqual(computed('Codex', 'timer', 'background'), { value: ORANGE, sel: '#background[data-dot="timer"] > summary::before' });
});

test('a Codex page\'s pill with nothing left is the shared grey at 0.4, not green', () => {
  assert.deepEqual(computed('Codex', 'idle', 'background'), { value: GREY, sel: '#background[data-dot="idle"] > summary::before' });
  assert.equal(computed('Codex', 'idle', 'opacity').value, '0.4');
  for (const dot of ['working', 'waiting', 'timer']) assert.equal(computed('Codex', dot, 'opacity').value, undefined, dot);
});

test('Claude Code and OpenCode pages keep the shared colours for every dot', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    const want = { working: 'var(--ok)', waiting: RED, failed: 'var(--vscode-errorForeground)', timer: ORANGE, idle: GREY };
    for (const [dot, value] of Object.entries(want)) {
      /* A Claude Code page draws its running pill's dot as the Claude Code panel's new look does (chat.css), green of its
         own, and its waiting dot in the fixed red of the tab marks (claude-map-states.css). */
      if (agent === 'Claude Code' && (dot === 'working' || dot === 'waiting')) continue;
      const got = computed(agent, dot, 'background');
      assert.equal(got.value, value, `${agent} ${dot}`);
      assert.ok(!/data-agent/.test(got.sel), `${agent} ${dot} comes from a shared rule: ${got.sel}`);
    }
    assert.equal(computed(agent, 'idle', 'opacity').value, '0.4');
  }
});
