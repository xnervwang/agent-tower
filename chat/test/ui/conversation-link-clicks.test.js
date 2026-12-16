// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A link to a conversation in a page (src/conversation-uri.js), under Agent Tower's id or under Claude Code Plus's,
 * which its supervisors wrote and older replies and plans still hold, opens that conversation through the extension
 * wherever it is clicked: in the log, outside it (a side question's answer, the Bookmarks panel) and in the plan's tab.
 * Left to VS Code, a link under Claude Code Plus's id asks to install Claude Code Plus.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { FROM_PAGE } = require('../../src/host/plan-preview');
const { targetOfHref } = require('../../../src/conversation-uri');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PLAN_TAB = fs.readFileSync(path.join(ROOT, 'media', 'plan-preview.js'), 'utf8');
const CL = '40b00000-0000-4000-8000-0000000000a1';
const OLD = `vscode://xnervwang.claude-code-plus/open?session=${CL}`;

test('the page takes as a conversation link every address the extension opens as one, and no other', () => {
  const taken = [
    `vscode://xnervwang.agent-tower/open?session=${CL}`,
    OLD,
    `vscode://xnervwang.claude-code-plus/open?source=codex&session=${CL}`,
    'vscode://xnervwang.claude-code-plus/open?source=opencode-plus&session=ses_1',
    `vscode-insiders://xnervwang.claude-code-plus/open?session=${CL}`,
    `VSCODE://XnervWang.Claude-Code-Plus/open?session=${CL}`,
    `vscode://xnervwang.agent-tower/open?session=${CL}#top`,
  ];
  const left = [
    `vscode://someone.else/open?session=${CL}`,
    `vscode://xnervwang.agent-plus/open?session=${CL}`,
    `vscode://xnervwang.claude-code-plus/other?session=${CL}`,
    `vscode://xnervwang.claude-code-plus/open/more?session=${CL}`,
    `vscode://file/w/app/report.py`,
    `https://example.com/open?session=${CL}`,
    '#',
    '',
  ];
  for (const href of taken) {
    assert.equal(P.conversationHref(href), true, href);
    assert.ok(targetOfHref(href), `the extension opens it too: ${href}`);
  }
  for (const href of left) {
    assert.equal(P.conversationHref(href), false, href);
    assert.equal(targetOfHref(href), null, `nor does the extension: ${href}`);
  }
  assert.equal(P.conversationHref(null), false);
});

/* A document whose click listeners run in the order they were added, the event's defaultPrevented following
   preventDefault(), and whether the event went on to the window, where VS Code's webview opens a link itself. */
function stand() {
  const heard = [];
  const doc = { addEventListener: (type, fn) => heard.push({ type, fn }) };
  const click = (target) => {
    const e = { target, defaultPrevented: false, stopped: false,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } };
    for (const l of heard) if (l.type === 'click' && !e.stopped) l.fn(e);
    return { e, toWindow: !e.stopped };
  };
  return { doc, heard, click };
}
const linkTo = (href) => { const a = { getAttribute: (k) => (k === 'href' ? href : null), closest: (sel) => (sel === 'a[href]' ? a : null) }; return a; };

test('a click on a conversation link nothing else took goes to the extension, and VS Code does not open it too', () => {
  const s = stand();
  const opened = [];
  P.takeConversationLinks(s.doc, (href) => opened.push(href));
  P.keepTakenLinks(s.doc);
  assert.deepEqual(s.heard.map((l) => l.type), ['click', 'click']);

  const old = s.click(linkTo(OLD));
  assert.deepEqual(opened, [OLD], 'an old link opens through the extension');
  assert.equal(old.e.defaultPrevented, true);
  assert.equal(old.toWindow, false, 'and stops at the document');

  opened.length = 0;
  const web = s.click(linkTo('https://example.com/'));
  assert.deepEqual(opened, [], 'a web link is left as it was');
  assert.equal(web.toWindow, true, "VS Code's to open");

  const text = s.click({ closest: () => null });
  assert.equal(text.toWindow, true, 'a click on no link goes on');

  /* The log's own handler took it first and posted it itself. */
  const taken = linkTo(OLD);
  const e = { target: taken, defaultPrevented: true, stopped: false, preventDefault() {}, stopPropagation() { this.stopped = true; } };
  s.heard[0].fn(e);
  assert.deepEqual(opened, [], 'a link the page already took is not posted twice');
});

test('the chat page puts the taker on its document before keepTakenLinks, posting openLink, so the side question and the Bookmarks panel open old links too', () => {
  assert.match(PAGE, /\n\s*P\.takeConversationLinks\(document, \(href\) => api\.postMessage\(\{ type: 'openLink', href \}\)\);\n\s*P\.keepTakenLinks\(document\);\n/);
});

test("the plan's tab opens a conversation link as the chat page does, through openLink, which reaches the chat page's handler", () => {
  assert.match(PLAN_TAB, /else if \(\/\^https\?:\\\/\\\/\/i\.test\(href\) \|\| P\.conversationHref\(href\)\) api\.postMessage\(\{ type: 'openLink', href \}\);/);
  assert.ok(FROM_PAGE.includes('openLink'));
});

test("the chat page's handler opens an old link's conversation through Agent Tower, under the source it names", async () => {
  const ran = [], external = [];
  const tab = Object.create(ChatPanel.prototype);
  Object.assign(tab, { vscode: { commands: { executeCommand: async (...a) => { ran.push(a); } }, env: { openExternal: async (u) => { external.push(String(u)); } }, Uri: { parse: (s) => s } } });
  tab.onMessage({ type: 'openLink', href: OLD });
  tab.onMessage({ type: 'openLink', href: `vscode://xnervwang.claude-code-plus/open?source=codex&session=${CL}` });
  tab.onMessage({ type: 'openLink', href: 'vscode-insiders://xnervwang.claude-code-plus/open?source=opencode-plus&session=ses_1' });
  tab.onMessage({ type: 'openLink', href: `vscode://someone.else/open?session=${CL}` });
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(ran, [
    ['agentTower.openConversation', { sourceId: 'claude-code', sessionId: CL }],
    ['agentTower.openConversation', { sourceId: 'codex', sessionId: CL }],
    ['agentTower.openConversation', { sourceId: 'opencode-plus', sessionId: 'ses_1' }],
  ]);
  assert.deepEqual(external, [], 'none of them goes to VS Code');
});
