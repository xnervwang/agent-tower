// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words of an OpenCode request's answers, which are the Claude Code panel's, as on a Claude Code page. On the card:
 * Yes for OpenCode's once, "Yes, and don't ask again" for its always, and No, with Esc at its right, for its reject. In
 * the title bar of the request's diff: Yes, "Yes, and Don't Ask Again" and No. A Codex request keeps its own words,
 * Allow Once, Allow in This Project and Deny, in its diff's title bar.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const CLAUDE_ALWAYS = "Yes, and don't ask again";

/* The card's three answers on `agent`'s page, read from the page's own expressions. */
function cardWords(agent) {
  const words = /const ccWords = ([^;\n]+);/.exec(PAGE);
  assert.ok(words, 'the page picks the words for its answers by agent');
  const cc = new Function('AGENT', `return ${words[1]};`)(agent);
  const at = PAGE.indexOf('const ccWords = ');
  const buttons = [...PAGE.slice(at, at + 600).matchAll(/button\('(allowOnce|allowSession|deny)', ccWords \? ([^:]+) : ('[^']+'), ''|button\('(allowOnce|allowSession|deny)', ccWords \? ([^:]+) : ('[^']+'), 'primary'/g)];
  assert.equal(buttons.length, 3, 'three answers');
  const value = (expr) => new Function('CLAUDE_ALWAYS', `return ${expr};`)(CLAUDE_ALWAYS);
  const first = buttons.map((b) => value(cc ? (b[2] || b[5]) : (b[3] || b[6])));
  const later = /const words = grant \? grant\.text : ([^;\n]+);/.exec(PAGE);
  assert.ok(later, 'the second answer gets its words again each time the request is drawn');
  const second = new Function('AGENT', 'CLAUDE_ALWAYS', `return ${later[1]};`)(agent, CLAUDE_ALWAYS);
  return [first[0], second, first[2], first[1]];
}

test('an OpenCode card answers Yes, "Yes, and don\'t ask again" and No, as a Claude Code card does', () => {
  const [yes, always, no, alwaysFirst] = cardWords('OpenCode');
  assert.deepEqual([yes, always, no], ['Yes', CLAUDE_ALWAYS, 'No'], 'once, always and reject in the Claude Code panel\'s words');
  assert.equal(alwaysFirst, CLAUDE_ALWAYS, 'and the second answer has those words from its first paint');
  assert.deepEqual(cardWords('Claude Code').slice(0, 3), ['Yes', CLAUDE_ALWAYS, 'No'], 'a Claude Code card as before');
  assert.match(PAGE, /const CLAUDE_ALWAYS = "Yes, and don't ask again";/);
  /* The card's three answers stand for OpenCode's three (src/opencode/index.js respondPermission). */
  const oc = fs.readFileSync(path.join(ROOT, 'src', 'opencode', 'index.js'), 'utf8');
  assert.match(oc, /const kinds = decision === 'allowSession' \? \['allow_always', 'allow_once'\]\n\s+: decision === 'allowOnce' \? \['allow_once'\] : \['reject_once', 'reject_always'\];/);
});

test('No shows Esc on its right on an OpenCode page, as on a Claude Code page', () => {
  const fn = /function paintDeny\(entry\) \{[\s\S]*?\n {2}\}/.exec(PAGE);
  assert.ok(fn);
  assert.match(fn[0], /if \(no && \(NEW_LOOK \|\| AGENT === 'Codex'\)\) no\.dataset\.esc = 'Esc';/);
  assert.match(PAGE, /const NEW_LOOK = !CH;/);
  assert.match(PAGE, /const CH = AGENT === 'Codex' && /, 'every page but Codex\'s uses the new look');
});

const scheme = 'resourceScheme =~ /^agenttowerchat-diff$/i';
const OC = 'agentTower.chat.openCodeDiffs';
const titleOf = Object.fromEntries(pkg.contributes.commands.map((c) => [c.command, c]));
const whenOf = (list, id) => list.filter((m) => m.command === id).map((m) => m.when);

test("an OpenCode request's diff has \"Yes\", \"Yes, and Don't Ask Again\" and \"No\" in its title bar; a Codex request's diff keeps Codex's words", () => {
  const ids = ['agentTower.chat.diffYes', 'agentTower.chat.diffYesAlways', 'agentTower.chat.diffNo'];
  assert.deepEqual(ids.map((id) => titleOf[id] && [titleOf[id].title, titleOf[id].category, titleOf[id].icon]),
    [['Yes', 'Agent Tower', '$(check)'], ["Yes, and Don't Ask Again", 'Agent Tower', '$(check-all)'], ['No', 'Agent Tower', '$(close)']]);
  const title = pkg.contributes.menus['editor/title'];
  assert.deepEqual(ids.map((id) => whenOf(title, id)), ids.map(() => [`${scheme} && resourcePath in ${OC}`]), 'on an OpenCode request\'s diff only');
  assert.deepEqual(ids.map((id) => title.filter((m) => m.command === id).map((m) => m.group)), [['navigation@1'], ['navigation@2'], ['navigation@3']]);
  const palette = pkg.contributes.menus.commandPalette;
  assert.deepEqual(ids.map((id) => whenOf(palette, id)), [[`${scheme} && resourcePath in ${OC} && isWorkspaceTrusted`], ['false'], [`${scheme} && resourcePath in ${OC} && isWorkspaceTrusted`]]);
  /* Codex's three, on the diffs that are not OpenCode's. */
  assert.deepEqual(['agentTower.chat.diffAllowOnce', 'agentTower.chat.diffAllowInProject', 'agentTower.chat.diffDeny'].map((id) => titleOf[id].title),
    ['Allow Once', 'Allow in This Project', 'Deny']);
  for (const id of ['agentTower.chat.diffAllowOnce', 'agentTower.chat.diffDeny']) {
    assert.deepEqual(whenOf(title, id), [`${scheme} && resourcePath in agentTower.chat.openDiffs && resourcePath not in agentTower.chat.proposedDiffs && resourcePath not in ${OC}`]);
    assert.deepEqual(whenOf(palette, id), [`${scheme} && resourcePath in agentTower.chat.openDiffs && resourcePath not in agentTower.chat.proposedDiffs && resourcePath not in ${OC} && isWorkspaceTrusted`]);
  }
  assert.deepEqual(whenOf(title, 'agentTower.chat.diffAllowInProject'), [`${scheme} && resourcePath in agentTower.chat.grantDiffs && resourcePath not in ${OC}`]);
  /* The diff's Yes, Yes always and No give the same decisions as the card's three answers. */
  for (const [id, decision] of [['diffYes', 'allowOnce'], ['diffYesAlways', 'allowSession'], ['diffNo', 'deny']]) {
    assert.match(INDEX, new RegExp(`registerCommand\\(\`\\$\\{brand\\.prefix\\}\\.${id}\`, \\(arg\\) => answerDiff\\(arg, '${decision}'\\)\\)`));
  }
});

test('the panel lists the open diffs of OpenCode requests under agentTower.chat.openCodeDiffs, not those of Codex', async () => {
  const P = require('../../src/ui/chat-panel');
  assert.equal(P.OPENCODE_DIFFS_KEY, OC);
  const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
  const { createFakeConversation, demoTurns } = require('./fake-conversation');
  const settle = (ms) => new Promise((r) => setTimeout(r, ms));
  const keys = {};
  for (const engine of ['opencode', 'codex']) {
    const vscode = createFakeVscode();
    const panel = createFakePanel();
    const conversation = createFakeConversation({ turns: demoTurns() });
    conversation.engine = engine;
    const chat = new P.ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [],
      respond: (id, decision) => conversation.respond(id, decision) });
    try {
      panel.fromPage({ type: 'ready' });
      panel.fromPage({ type: 'send', text: 'go' });
      await settle(80);
      panel.fromPage({ type: 'viewDiff', requestId: 'perm-1' });
      await settle(5);
      const right = vscode.rec.commands.find((c) => c[0] === 'vscode.diff');
      const set = vscode.rec.commands.filter((c) => c[0] === 'setContext' && c[1] === OC).pop();
      keys[engine] = { right: right && right[2].path, listed: set ? set[2] : null };
      if (right) P.answerFromDiff(right[2], 'deny');
      await settle(5);
      const after = vscode.rec.commands.filter((c) => c[0] === 'setContext' && c[1] === OC).pop();
      keys[engine].after = after ? after[2] : null;
    } finally { chat.dispose(); }
  }
  assert.ok(keys.opencode.right, 'the OpenCode request\'s diff opened');
  assert.deepEqual([keys.opencode.listed, keys.opencode.after], [[keys.opencode.right], []], "an OpenCode request's diff is listed while it is open");
  assert.ok(keys.codex.right, 'the Codex request\'s diff opened');
  assert.deepEqual(keys.codex.listed, [], "a Codex request's is not");
});

/* The window-test steps that describe an OpenCode card or diff name its answers in the words above. */
test('the window-test steps use the page\'s words for an OpenCode card and diff', () => {
  const lib = path.join(ROOT, '..', 'test', 'vscode', 'chat');
  const read = (f) => fs.readFileSync(path.join(lib, f), 'utf8');
  for (const f of ['lib/opencode-request-escape.js', 'lib/diff-answers.js']) {
    assert.doesNotMatch(read(f), /Allow once|Allow in this project|Allow in This Project|Allow Once/, `${f}: no Allow once or Allow in this project`);
  }
  assert.doesNotMatch(read('run.js'), /aria-label=\\?"Allow Once"|diffAllowOnce/, "run.js: the fake OpenCode's diff is answered with Yes");
});
