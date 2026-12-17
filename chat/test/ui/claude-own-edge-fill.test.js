// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Your message's box on a Claude Code or OpenCode page, drawn as Claude Code Plus draws it over the Claude Code panel
 * (media/claude-own-message.css): the box filled with the fill alone and the bar's blue laid over it as an inner
 * shadow, 18% of it (12% in a light theme, none with agentTower.chat.userMessageEdge off), so that the 1px edge round
 * the box and the bar over it keep the fill alone under them; not in a high contrast theme, and not on another
 * conversation's message, which keeps its own fill.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'claude-own-message.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
function rule(selector) {
  for (const m of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1].trim().replace(/\s+/g, ' ') !== selector) continue;
    const out = {};
    for (const d of m[2].split(';')) { const i = d.indexOf(':'); if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim().replace(/\s+/g, ' '); }
    return out;
  }
  return null;
}

test('the box has the fill alone and the blue laid over it inside its edge, 18% of it', () => {
  assert.deepEqual(rule('body:not(.vscode-high-contrast):not([data-agent="Codex"]) .msg.user:not(.peer) .user-box'), {
    '--own-tint': '18%',
    background: 'var(--own-fill)',
    'box-shadow': 'inset 0 0 0 100vmax color-mix(in srgb, var(--own) var(--own-tint), transparent)',
  });
});

test('12% of it in a light theme, none with the message edge off except on a supervisor\'s message', () => {
  assert.deepEqual(rule('body.vscode-light:not(.vscode-high-contrast):not([data-agent="Codex"]) .msg.user:not(.peer) .user-box'), { '--own-tint': '12%' });
  assert.deepEqual(rule('body:not(.vscode-high-contrast)[data-off~="userMessageEdge"]:not([data-agent="Codex"]) .msg.user:not(.supervisor):not(.peer) .user-box'), { '--own-tint': '0%' });
});

test('the tint is the same blue the fill had: the share --own-bg mixed in, over the same fill', () => {
  const dark = rule('body:not([data-agent="Codex"]) .msg.user, body:not([data-agent="Codex"]) #pinned');
  const light = rule('body.vscode-light:not([data-agent="Codex"]) .msg.user, body.vscode-light:not([data-agent="Codex"]) #pinned');
  assert.equal(dark['--own-bg'], 'color-mix(in srgb, var(--own) 18%, var(--own-fill))');
  assert.equal(light['--own-bg'], 'color-mix(in srgb, var(--own) 12%, var(--own-fill))');
});
