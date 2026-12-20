// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * media/opencode-chat.js, the part of the chat page for an OpenCode page alone: where the page loads it; that
 * media/chat.js makes it on an OpenCode page, not on any other, and puts it in the list hook() asks before the panel
 * look's part; the modules it gives chat.js by name, null where a page has none; and the hooks chat.js asks for in place
 * of its branches on an OpenCode page in the items and in the drawing of a call's row (Run in background on a call's
 * card), each doing what that branch did, and chat.js keeping its shared way where hook() gives null.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const pageFiles = require('../../src/ui/page-files.js');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const SRC = chatText.script();
/* opencode-chat.js's own text, to tell what it makes from what chat.js makes: one of the files the page's script is
   cut into, each starting with its licence. */
const OWN = SRC.split(/(?=^\/\/ BSD 3-Clause License$)/m)[chatText.files('script').indexOf('opencode-chat.js')];
const P = require('../../media/chat.js');
const OC = require('../../media/opencode-chat.js');

/* The modules opencode-chat.js gives chat.js by name, each a window module on an OpenCode page. */
const MODULE_OF = { OP: 'OpenCodePlan', RM: 'RecentModels' };
const NAMES = Object.keys(MODULE_OF).sort();
const HOOKS = ['askLines', 'replyCopy'];
const PAGES = ['Claude Code', 'OpenCode', 'Codex'];
const win = {};
for (const mod of Object.values(MODULE_OF)) win[mod] = { module: mod };
const made = (over = {}) => OC.create({ AGENT: 'OpenCode', window: win, P, ...over });
const fns = (part) => Object.keys(part).filter((k) => typeof part[k] === 'function').sort();
/* The text of chat.js's section headed `head`. */
function section(head) {
  const at = SRC.indexOf(`\n  /* ---------- ${head} ---------- */\n`);
  assert.ok(at > 0, head);
  return SRC.slice(at, SRC.indexOf('\n  /* ---------- ', at + 10));
}

test('the page loads opencode-chat.js right after asks.js and before chat.js, which makes it', () => {
  const names = pageFiles.SCRIPTS.map((e) => e[1]);
  const at = names.indexOf('opencode-chat.js');
  assert.ok(at > 0, 'opencode-chat.js is in SCRIPTS');
  assert.equal(pageFiles.SCRIPTS[at][0], 'media');
  assert.equal(names[at - 1], 'asks.js');
  assert.ok(at < names.indexOf('chat.js'));
  assert.ok(pageFiles.chatParts('script').map((e) => e[1]).includes('opencode-chat.js'), 'one of the files chat.js is cut into');
});

test('chat.js makes it on an OpenCode page alone and puts it in the list hook() asks, before the panel look\'s part', () => {
  const MADE = /\n {2}const OCK = AGENT === 'OpenCode' && window\.OpenCodeChat \? window\.OpenCodeChat\.create\(\{([^}]*)\}\) : null;\n {2}if \(OCK\) PAGE_PARTS\.push\(OCK\);\n/;
  const m = MADE.exec(SRC);
  assert.ok(m, 'one line makes it, the next puts it in PAGE_PARTS');
  assert.equal(SRC.split('\n  const OCK = ').length, 2, 'made once');
  assert.ok(SRC.indexOf(m[0]) > SRC.indexOf('\n  function hook(name) {\n'), 'after PAGE_PARTS and hook()');
  assert.ok(SRC.indexOf(m[0]) < SRC.indexOf('\n  if (CLK) PAGE_PARTS.push(CLK);\n'), 'in the list before the panel look\'s part');
  const names = m[1].split(',').map((s) => s.trim()).filter(Boolean);
  assert.deepEqual(names, ['AGENT', 'window', 'P']);
  for (const agent of PAGES) {
    const seen = [];
    const part = { names: {} };
    const w = { OpenCodeChat: { create: (S) => { seen.push(S); return part; } } };
    const { OCK, PAGE_PARTS } = new Function('window', 'AGENT', 'P', `const PAGE_PARTS = [];${m[0]}return { OCK, PAGE_PARTS };`)(w, agent, P);
    if (agent !== 'OpenCode') { assert.equal(seen.length, 0, agent); assert.equal(OCK, null); assert.deepEqual(PAGE_PARTS, []); continue; }
    assert.equal(seen.length, 1);
    assert.deepEqual(seen[0], { AGENT: agent, window: w, P });
    assert.equal(OCK, part);
    assert.deepEqual(PAGE_PARTS, [part]);
  }
});

test('it gives chat.js the modules chat.js reads by these names, null without them and on any other page', () => {
  for (const n of NAMES) {
    assert.equal(OWN.split(`\n  const ${n} = AGENT === 'OpenCode' && window.${MODULE_OF[n]} ? window.${MODULE_OF[n]} : null;\n`).length, 2, `${n} made in opencode-chat.js`);
    assert.equal(SRC.split(`\n  const ${n} = `).length, 2, `${n} made nowhere else`);
  }
  const m = /\n {2}const \{\n((?: {4}\w+ = null,\n)+) {2}\} = OCK \? OCK\.names : \{\};\n/.exec(SRC);
  assert.ok(m, 'chat.js takes them from the part, each null when it has none');
  const taken = m[1].trim().split('\n').map((l) => l.trim().replace(/ = null,$/, ''));
  assert.deepEqual(taken, NAMES, 'one a line, sorted, every name the part gives');
  assert.ok(SRC.indexOf(m[0]) > SRC.indexOf('\n  if (OCK) PAGE_PARTS.push(OCK);\n'), 'right after the part is made');
  assert.ok(SRC.indexOf(m[0]) < SRC.indexOf('\n  const CLK = '), 'before the panel look\'s part');
  const { names } = made();
  assert.deepEqual(Object.keys(names).sort(), NAMES);
  for (const n of NAMES) assert.equal(names[n], win[MODULE_OF[n]], n);
  for (const [n, v] of Object.entries(made({ window: {} }).names)) assert.equal(v, null, `${n} without its module`);
  const run = new Function('OCK', `${m[0]}return { ${NAMES.join(', ')} };`);
  for (const [n, v] of Object.entries(run(null))) assert.equal(v, null, `another page's ${n}`);
});

test('its hooks are an OpenCode page\'s alone, and on an OpenCode page hook() gives them', () => {
  assert.deepEqual(fns(made()), HOOKS);
  const CC = require('../../media/claude-chat.js');
  const CX = require('../../media/codex-chat.js');
  const look = fns(CC.create({ AGENT: 'OpenCode', LOOK: 'panel', window: {}, P }));
  const claude = fns(CC.create({ AGENT: 'Claude Code', LOOK: 'panel', window: {}, P }));
  const codex = fns(CX.create({ AGENT: 'Codex', LOOK: 'codex', P }));
  for (const n of HOOKS) assert.ok(!codex.includes(n), `a Codex page has no ${n}`);
  assert.ok(!look.includes('replyCopy'), "the panel look's part has no replyCopy of its own on an OpenCode page");
  assert.ok(look.includes('askLines'), "the panel look's part has an askLines, which this part's comes before on an OpenCode page");
  assert.ok(!claude.includes('replyCopy') && claude.includes('askLines'), 'a Claude Code page asks with its own askLines');
  const hook = pageHook({ AGENT: 'OpenCode' });
  assert.equal(hook('replyCopy')(), 'Copy the reply');
  const lines = { label: 'Allow', tool: 'write', what: 'a.txt' };
  hook('askLines')(lines, { kind: 'write', tool: 'write', path: '/w/a.txt' });
  assert.deepEqual([lines.label, lines.tool, lines.file], ['Allow write to', 'a.txt?', 'a.txt'], "the OpenCode page part's");
  assert.equal(pageHook({ AGENT: 'Claude Code' })('replyCopy'), null);
  assert.equal(pageHook({ AGENT: 'Codex' })('replyCopy'), null);
  assert.equal(pageHook({ AGENT: 'Codex' })('askLines'), null, "a Codex page asks in Codex's words (requestWords)");
});

test('an OpenCode request asks in the Claude Code panel\'s words, and keeps its own words for any other', () => {
  const { askLines } = made();
  const ask = (req, over = {}) => { const lines = { label: 'Allow', tool: req.tool, what: 'x', ...over }; return [askLines(lines, req), lines]; };
  assert.deepEqual(ask({ kind: 'edit', tool: 'edit', path: '/w/src/b.js' }), [{ searchAsk: null, mcpAsk: null },
    { label: 'Make this edit to', tool: 'b.js?', file: 'b.js', what: 'x' }]);
  assert.deepEqual(ask({ kind: 'write', tool: 'write' })[1], { label: 'Allow', tool: 'write', what: 'x' }, 'a write with no path');
  assert.deepEqual(ask({ kind: 'command', tool: 'bash', command: 'ls' })[1], { label: 'Allow this bash command?', tool: '', what: 'x' });
  assert.deepEqual(ask({ kind: 'command', tool: 'shell', command: 'dir' })[1], { label: 'Allow this shell command?', tool: '', what: 'x' });
  assert.deepEqual(ask({ kind: 'command', tool: 'webfetch' })[1], { label: 'Allow', tool: 'webfetch', what: 'x' }, 'not a shell');
  assert.equal(made().replyCopy(), 'Copy the reply');
});

test('in the items and in a call\'s row chat.js asks for each hook where it branched on an OpenCode page, and branches there no more', () => {
  const both = section('items') + section("Run in background on a call's card");
  for (const n of HOOKS) assert.ok(both.includes(`hook('${n}')`), `chat.js asks for ${n}`);
  const left = both.split('\n').filter((l) => /AGENT [!=]== 'OpenCode'/.test(l));
  assert.deepEqual(left, [], 'no branch on an OpenCode page is left there');
  /* The words of the Copy button under a reply, the panel's where hook() gives null. */
  const words = new Function('hook', `${/\n {2}const replyCopy = hook\('replyCopy'\);\n {2}const REPLY_COPY = [^\n]*\n/.exec(SRC)[0]}return [REPLY_COPY, REPLY_COPY_NAME];`);
  for (const agent of PAGES) {
    assert.deepEqual(words(pageHook({ AGENT: agent })), agent === 'OpenCode' ? ['Copy the reply', 'Copy the reply'] : ['Copy response', 'Copy response to clipboard'], agent);
  }
});
