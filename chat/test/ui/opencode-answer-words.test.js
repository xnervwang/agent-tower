// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words of an OpenCode request's answers, as OpenCode Agent Plus words them, and what each answer sends back to
 * OpenCode. On the card: Allow once for OpenCode's once, Allow in this project
 * for its always (which OpenCode keeps for the project), and Deny, with Esc at its right, for its reject; then the box
 * "Tell OpenCode what to do instead", whose words deny the request and go to OpenCode as the next message. In the
 * title bar of the request's diff: Allow Once, Allow in This Project and Deny, as on a Codex request's diff. A Claude
 * Code card keeps the Claude Code panel's Yes, "Yes, and don't ask again" and No.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const CLAUDE_ALWAYS = "Yes, and don't ask again";
const OPENCODE_WORDS = ['Allow once', 'Allow in this project', 'Deny'];

/* The card's three answers on `agent`'s page, read from the page's own expressions: [[words, decision] x 3], the
   second answer's words each time the request is painted again, and its words on the first paint. */
function cardAnswers(agent) {
  const words = /const ccWords = ([^;\n]+);/.exec(PAGE);
  assert.ok(words, 'the page picks the words for its answers by agent');
  const cc = new Function('AGENT', `return ${words[1]};`)(agent);
  const at = PAGE.indexOf('const ccWords = ');
  const buttons = [...PAGE.slice(at, at + 600).matchAll(/button\('(allowOnce|allowSession|deny)', ccWords \? ([^:]+) : ('[^']+'), '(?:primary)?'\)/g)];
  assert.equal(buttons.length, 3, 'three answers');
  const value = (expr) => new Function('CLAUDE_ALWAYS', `return ${expr};`)(CLAUDE_ALWAYS);
  const first = buttons.map((b) => [value(cc ? b[2] : b[3]), b[1]]);
  const later = /const words = grant \? grant\.text : ([^;\n]+);/.exec(PAGE);
  assert.ok(later, 'the second answer gets its words again each time the request is drawn');
  const second = new Function('AGENT', 'CLAUDE_ALWAYS', 'alwaysOf', `return ${later[1]};`)(agent, CLAUDE_ALWAYS, pageHook({ AGENT: agent, CLAUDE_ALWAYS })('alwaysWords'));
  return { answers: [first[0], [second, first[1][1]], first[2]], secondFirst: first[1][0] };
}

test('an OpenCode card answers Allow once, Allow in this project and Deny, as OpenCode Agent Plus does', () => {
  const oc = cardAnswers('OpenCode');
  assert.deepEqual(oc.answers, [['Allow once', 'allowOnce'], ['Allow in this project', 'allowSession'], ['Deny', 'deny']],
    "OpenCode's once, always and reject");
  assert.equal(oc.secondFirst, 'Allow in this project', 'and the second answer has those words from its first paint');
  assert.deepEqual(cardAnswers('Codex').answers.map((a) => a[0]), OPENCODE_WORDS, 'as a Codex card');
  assert.deepEqual(cardAnswers('Claude Code').answers.map((a) => a[0]), ['Yes', CLAUDE_ALWAYS, 'No'], "a Claude Code card in the Claude Code panel's words");
  for (const words of ['Yes', CLAUDE_ALWAYS, 'No']) assert.ok(!oc.answers.some((a) => a[0] === words), `no "${words}" on an OpenCode card`);
});

test('the box under Deny is the fourth answer on an OpenCode card: "Tell OpenCode what to do instead"', () => {
  const told = /const told = ([^;\n]+);/.exec(PAGE.slice(PAGE.indexOf('entry.denyBox.maxLength = ')));
  assert.ok(told);
  assert.equal(new Function('AGENT', `return ${told[1]};`)('OpenCode'), 'OpenCode');
  assert.match(PAGE, /entry\.denyBox\.placeholder = `Tell \$\{told\} what to do instead`;/);
  /* The box gets the number after the three answers on every page except Codex's old look (NEW_LOOK), an OpenCode
     page included. */
  assert.match(PAGE, /if \(NEW_LOOK \|\| LOOK === 'codex'\) \{\n\s*entry\.denyRow = el\('label', 'perm-deny-row'\);\n\s*entry\.denyRow\.append\(el\('span', 'perm-key', String\(entry\.decide\.length \+ 1\)\), entry\.denyBox\);/);
  assert.match(PAGE, /const NEW_LOOK = !CH;/);
  assert.match(PAGE, /const CH = LOOK === 'codex' && /);
});

test('Deny shows Esc on its right on an OpenCode page, as No does on a Claude Code page', () => {
  const fn = /function paintDeny\(entry\) \{[\s\S]*?\n {2}\}/.exec(PAGE);
  assert.ok(fn);
  assert.match(fn[0], /if \(no && \(NEW_LOOK \|\| LOOK === 'codex'\)\) no\.dataset\.esc = 'Esc';/);
});

/* ---------- what each answer gives OpenCode ---------- */

const { createOpenCode } = require('../../src/opencode');
const { fakeStarter } = require('../opencode/fake-agent');
const VERSIONS = [[{ major: 1, minor: 19, patch: 6, text: '1.19.6' }, 'v1-run.jsonl'], [{ major: 2, minor: 4, patch: 1, text: '2.4.1' }, 'v2-run.jsonl']];

/* Answers the first request of a recorded OpenCode turn with `decision`, as the card's answer would, and gives back
   whether it asked and the answer OpenCode was sent. */
async function answerWith(t, version, script, decision) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-ocwords-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const starter = fakeStarter(script, []);
  const oc = createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version }), startAcp: starter.start, idleStopMs: 0 });
  t.after(() => oc.dispose());
  const s = await oc.createSession('/work/project', version.major >= 2 ? { model: 'amazon-bedrock/us.xai.grok-4.7' } : {});
  let asked = null;
  s.on((ev) => { if (ev.type === 'permission' && !asked) { asked = ev; setImmediate(() => s.respondPermission(ev.requestId, decision)); } });
  await s.send('Run the shell command `ls -la` in the working directory and tell me how many entries it printed.');
  const agent = starter.agents[0];
  const answer = agent.received.find((m) => !m.method && m.result && m.result.outcome);
  return { asked: !!asked, answer: answer && answer.result.outcome };
}

test("each answer of an OpenCode card sends OpenCode the matching reply: once, always or reject", async (t) => {
  const { answers } = cardAnswers('OpenCode');
  /* The answers OpenCode 1.19.6 and 2.4.1 offer, the same on every request (fixtures/v1-run.jsonl, v2-run.jsonl):
     OpenCode takes the optionId as its reply, and anything other than once or always as reject. */
  const OFFERED = [{ optionId: 'once', kind: 'allow_once' }, { optionId: 'always', kind: 'allow_always' }, { optionId: 'reject', kind: 'reject_once' }];
  for (const [version, script] of VERSIONS) {
    const offered = require('../opencode/fake-agent').loadScript(script)
      .flatMap((e) => (e.send || []).filter((m) => m.request === 'session/request_permission'))
      .map((m) => m.params.options.map((o) => ({ optionId: o.optionId, kind: o.kind })));
    assert.ok(offered.length > 0, `${version.text}: the recording has a request`);
    for (const o of offered) assert.deepEqual(o, OFFERED, `${version.text}: OpenCode offers once, always and reject`);
    const replied = {};
    for (const [words, decision] of answers) {
      const r = await answerWith(t, version, script, decision);
      assert.ok(r.asked, `${version.text}: the turn asks`);
      replied[words] = r.answer;
    }
    assert.deepEqual(replied, {
      'Allow once': { outcome: 'selected', optionId: 'once' },
      'Allow in this project': { outcome: 'selected', optionId: 'always' },
      Deny: { outcome: 'selected', optionId: 'reject' },
    }, `${version.text}: Allow once gives once, Allow in this project always, Deny reject`);
  }
});

test('words in the box deny an OpenCode request and then go to OpenCode as the next message', async () => {
  const P = require('../../src/ui/chat-panel');
  const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
  const { createFakeConversation, demoTurns } = require('./fake-conversation');
  const settle = (ms) => new Promise((r) => setTimeout(r, ms));
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: demoTurns() });
  conversation.engine = 'opencode';
  const chat = new P.ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [],
    respond: (id, decision, more) => { conversation.answered = { id, decision, more }; return conversation.respond(id, decision); } });
  try {
    panel.fromPage({ type: 'ready' });
    panel.fromPage({ type: 'send', text: 'go' });
    await settle(80);
    panel.fromPage({ type: 'permission', requestId: 'perm-1', decision: 'deny', message: '  Edit the other file instead.  ' });
    await settle(80);
    assert.deepEqual(conversation.answered, { id: 'perm-1', decision: 'deny', more: undefined }, 'the request is denied, with no words in the answer');
    assert.deepEqual(conversation.sent, ['go', 'Edit the other file instead.'], 'and the words follow as the next message');
  } finally { chat.dispose(); }
});

/* ---------- the diff's title bar ---------- */

const scheme = 'resourceScheme =~ /^agenttowerchat-diff$/i';
const titleOf = Object.fromEntries(pkg.contributes.commands.map((c) => [c.command, c]));
const whenOf = (list, id) => list.filter((m) => m.command === id).map((m) => m.when);

test("an OpenCode request's diff has the card's three answers in its title bar: Allow Once, Allow in This Project and Deny", () => {
  const ids = ['agentTower.chat.diffAllowOnce', 'agentTower.chat.diffAllowInProject', 'agentTower.chat.diffDeny'];
  assert.deepEqual(ids.map((id) => titleOf[id] && [titleOf[id].title, titleOf[id].category, titleOf[id].icon]),
    [['Allow Once', 'Agent Tower', '$(check)'], ['Allow in This Project', 'Agent Tower', '$(check-all)'], ['Deny', 'Agent Tower', '$(close)']]);
  const title = pkg.contributes.menus['editor/title'];
  /* On every diff a request opens but a Claude Code request's, which has Accept and Reject Proposed Changes. */
  for (const id of ['agentTower.chat.diffAllowOnce', 'agentTower.chat.diffDeny']) {
    assert.deepEqual(whenOf(title, id), [`${scheme} && resourcePath in agentTower.chat.openDiffs && resourcePath not in agentTower.chat.proposedDiffs`]);
    assert.deepEqual(whenOf(pkg.contributes.menus.commandPalette, id), ['false'], 'left out of the Command Palette: the diff\'s title bar runs it');
  }
  assert.deepEqual(whenOf(title, 'agentTower.chat.diffAllowInProject'), [`${scheme} && resourcePath in agentTower.chat.grantDiffs`]);
  assert.deepEqual(ids.map((id) => title.filter((m) => m.command === id).map((m) => m.group)), [['navigation@-20'], ['navigation@-19'], ['navigation@-18']],
    'first in the title bar (title-order.test.js)');
  /* The fourth is a Codex request's Allow All Edits, in place of Allow in This Project (codex-diff-answer-words.test.js). */
  assert.deepEqual(title.filter((m) => /^agentTower\.chat\.diff/.test(m.command)).map((m) => m.command),
    [...ids.slice(0, 2), 'agentTower.chat.diffAllowAllEdits', ids[2]], 'and no other set of answers');
  assert.ok(!pkg.contributes.commands.some((c) => /^agentTower\.chat\.diff(Yes|YesAlways|No)$/.test(c.command)), 'no Yes, Yes always or No of its own');
  assert.doesNotMatch(INDEX, /\.diff(Yes|YesAlways|No)`/);
  /* They give the same decisions as the card's three answers. */
  for (const [id, decision] of [['diffAllowOnce', 'allowOnce'], ['diffAllowInProject', 'allowSession'], ['diffDeny', 'deny']]) {
    assert.match(INDEX, new RegExp(`registerCommand\\(\`\\$\\{brand\\.prefix\\}\\.${id}\`, \\(arg\\) => answerDiff\\(arg, '${decision}'\\)\\)`));
  }
});

test("the panel lists an OpenCode request's open diff with the diffs that show Allow in This Project, not with those of a Claude Code request", async () => {
  const P = require('../../src/ui/chat-panel');
  const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
  const { createFakeConversation, demoTurns } = require('./fake-conversation');
  const settle = (ms) => new Promise((r) => setTimeout(r, ms));
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: demoTurns() });
  conversation.engine = 'opencode';
  const chat = new P.ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [],
    respond: (id, decision) => conversation.respond(id, decision) });
  const last = (key) => { const set = vscode.rec.commands.filter((c) => c[0] === 'setContext' && c[1] === key).pop(); return set ? set[2] : null; };
  try {
    panel.fromPage({ type: 'ready' });
    panel.fromPage({ type: 'send', text: 'go' });
    await settle(80);
    panel.fromPage({ type: 'viewDiff', requestId: 'perm-1' });
    await settle(5);
    const right = vscode.rec.commands.find((c) => c[0] === 'vscode.diff');
    assert.ok(right, 'the request\'s diff opened');
    const at = right[2].path;
    assert.deepEqual([last('agentTower.chat.openDiffs'), last('agentTower.chat.grantDiffs'), last(P.PROPOSED_DIFFS_KEY)], [[at], [at], []],
      'listed among the open diffs and those with Allow in This Project, not among those with Accept and Reject Proposed Changes');
    assert.equal(P.OPENCODE_DIFFS_KEY, undefined, 'no list of its own');
    P.answerFromDiff(right[2], 'allowSession');
    await settle(5);
    assert.deepEqual(conversation.decisions.slice(-1), [{ requestId: 'perm-1', decision: 'allowSession' }], 'Allow in This Project answers it as the card\'s second answer does');
    assert.deepEqual(last('agentTower.chat.openDiffs'), [], 'and its diff is no longer listed');
  } finally { chat.dispose(); }
});
