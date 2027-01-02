// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The title bar of a Codex request's diff answers in the words of the request's card, as an OpenCode or Antigravity
 * request's does: Allow Once, Allow All Edits and Deny. Codex's second answer to a file change is its panel's Allow all
 * edits, which lets this and later edits of the conversation go without asking (src/engines/codex/native.js
 * fileChoicesOf); Allow in This Project, the words of an OpenCode card's answer that OpenCode keeps for the project,
 * would name a grant Codex does not make. Both send the card's second answer, allowSession.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const scheme = 'resourceScheme =~ /^agenttowerchat-diff$/i';
const titleOf = Object.fromEntries(pkg.contributes.commands.map((c) => [c.command, c]));
const whenOf = (list, id) => list.filter((m) => m.command === id).map((m) => m.when);

test("a Codex request's diff has Allow All Edits, the card's second answer, in its title bar in place of Allow in This Project", () => {
  const { fileChoicesOf } = require('../../../src/engines/codex/native.js');
  const second = fileChoicesOf()[1];
  assert.deepEqual([second.label, second.decision], ['Allow all edits', 'allowSession'], "the card's second answer to a Codex file change");
  const id = 'agentTower.chat.diffAllowAllEdits';
  assert.deepEqual(titleOf[id] && [titleOf[id].title, titleOf[id].category, titleOf[id].icon], ['Allow All Edits', 'Agent Tower', '$(check-all)']);
  const title = pkg.contributes.menus['editor/title'];
  assert.deepEqual(whenOf(title, id), [`${scheme} && resourcePath in agentTower.chat.codexGrantDiffs`]);
  assert.deepEqual(title.filter((m) => m.command === id).map((m) => m.group), ['navigation@-19'], 'where Allow in This Project stands on the other diffs');
  assert.deepEqual(whenOf(pkg.contributes.menus.commandPalette, id), ['false'], "left out of the Command Palette: the diff's title bar runs it");
  assert.deepEqual(whenOf(title, 'agentTower.chat.diffAllowInProject'), [`${scheme} && resourcePath in agentTower.chat.grantDiffs`], 'Allow in This Project stays on the others');
  assert.match(INDEX, /registerCommand\(`\$\{brand\.prefix\}\.diffAllowAllEdits`, \(arg\) => answerDiff\(arg, 'allowSession'\)\)/);
});

test("the panel lists a Codex request's open diff with the diffs that show Allow All Edits, an OpenCode one's with those that show Allow in This Project", async () => {
  const P = require('../../src/ui/chat-panel');
  const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
  const { createFakeConversation, demoTurns } = require('./fake-conversation');
  const settle = (ms) => new Promise((r) => setTimeout(r, ms));
  for (const engine of ['codex', 'opencode']) {
    const vscode = createFakeVscode();
    const panel = createFakePanel();
    const conversation = createFakeConversation({ turns: demoTurns() });
    conversation.engine = engine;
    const chat = new P.ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [],
      respond: (rid, decision) => conversation.respond(rid, decision) });
    const last = (key) => { const set = vscode.rec.commands.filter((c) => c[0] === 'setContext' && c[1] === key).pop(); return set ? set[2] : null; };
    try {
      panel.fromPage({ type: 'ready' });
      panel.fromPage({ type: 'send', text: 'go' });
      await settle(80);
      panel.fromPage({ type: 'viewDiff', requestId: 'perm-1' });
      await settle(5);
      const right = vscode.rec.commands.find((c) => c[0] === 'vscode.diff');
      assert.ok(right, `the ${engine} request's diff opened`);
      const at = right[2].path;
      const codex = engine === 'codex';
      assert.deepEqual([last('agentTower.chat.openDiffs'), last('agentTower.chat.codexGrantDiffs'), last('agentTower.chat.grantDiffs'), last(P.PROPOSED_DIFFS_KEY)],
        [[at], codex ? [at] : [], codex ? [] : [at], []], engine);
      P.answerFromDiff(right[2], 'allowSession');
      await settle(5);
      assert.deepEqual(conversation.decisions.slice(-1), [{ requestId: 'perm-1', decision: 'allowSession' }], `${engine}: the card's second answer`);
      assert.deepEqual([last('agentTower.chat.openDiffs'), last('agentTower.chat.codexGrantDiffs')], [[], []], `${engine}: no longer listed`);
    } finally { chat.dispose(); }
  }
});
