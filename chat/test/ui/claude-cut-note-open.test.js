// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open in editor in the note over a Claude Code request card's cut lines (media/claude-box-cap.js proposedText and
 * paintNote, wired in media/chat.js; src/ui/chat-panel.js openProposedChange, src/host/open-content.js): as the Claude
 * Code panel's new look does in VS Code, the note always offers it, also on the open card that has no View diff line,
 * and a press of it opens the call's own change as text, an edit's old text each line after "- " over its new text
 * each line after "+ ", a write's text, in a read-only editor beside the conversation titled Proposed change.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const B = require('../../media/claude-box-cap.js');
const { openContent } = require('../../src/host/open-content.js');

const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const HOST = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'chat-panel.js'), 'utf8');
const CALL = 'window.ClaudeBoxCap.lines(entry.el, file ? shown : null, { doc: document, open: ';

test('the button says Open in editor, and the text it opens is the panel\'s', () => {
  assert.equal(B.OPEN_WORDS, 'Open in editor');
  assert.equal(B.PROPOSED, 'Proposed change');
  assert.equal(B.proposedText({ file_path: '/p/a.js', old_string: '  a = 1;\n  b = 2;', new_string: '  a = 3;' }), '-   a = 1;\n-   b = 2;\n+   a = 3;',
    'an edit\'s old text over its new text, each line after its sign and a space');
  assert.equal(B.proposedText(JSON.stringify({ file_path: '/p/a.js', old_string: 'x', new_string: '' })), '- x\n+ ', 'its input given as JSON too');
  assert.equal(B.proposedText({ file_path: '/p/b.js', content: 'one\ntwo\n' }), 'one\ntwo\n', 'a write\'s text as it is');
  for (const none of [null, undefined, '', 'not json', {}, { command: 'ls' }]) assert.equal(B.proposedText(none), '', JSON.stringify(none));
});

/* The page's `open` for the card's lines, as a function of the request `req`, the entry of the call it asks for
   `call` and the page's `api`. */
function opener() {
  const at = SRC.indexOf(CALL);
  assert.ok(at > 0, 'the page lays out the card\'s lines with an opener');
  const expr = SRC.slice(at + CALL.length, SRC.indexOf(' });\n', at));
  const window = { ClaudeBoxCap: B };
  // eslint-disable-next-line no-new-func
  return (req, call, api) => new Function('req', 'call', 'api', 'window', `return (${expr})();`)(req, call, api, window);
}

test('the note\'s button posts the change\'s text to open, also while View diff is hidden', () => {
  const open = opener();
  const sent = [];
  const api = { postMessage: (m) => sent.push(m) };
  const input = (o) => ({ item: { kind: 'tool', input: JSON.stringify(o, null, 2) } });
  const run = open({ hasDiff: true }, input({ file_path: '/p/a.js', old_string: 'a', new_string: 'b' }), api);
  assert.equal(typeof run, 'function');
  run();
  assert.deepEqual(sent, [{ type: 'openProposedChange', text: '- a\n+ b' }]);
  assert.equal(open({ hasDiff: false }, input({ file_path: '/p/b.js', content: 'new file' }), api) !== null, true, 'whether or not the request brings a diff');
  assert.equal(open({ hasDiff: true }, input({ command: 'ls' }), api), null, 'none for a call with no change of its own');
  assert.equal(open({ hasDiff: true }, null, api), null, 'none while the call is not on the page');
  const at = SRC.indexOf(CALL);
  assert.ok(!SRC.slice(at, SRC.indexOf(' });\n', at)).includes('diffBtn'), 'it does not follow View diff, which the new look\'s open card hides');
  assert.ok(SRC.includes("entry.diffBtn.hidden = !req.hasDiff || (!decided && NEW_LOOK && AGENT === 'Claude Code');"));
});

test('the host opens it read-only, titled Proposed change, in the group beside the conversation that shows a request diff, otherwise beside the conversation', async () => {
  const at = HOST.indexOf("case 'openProposedChange': {");
  assert.ok(at > 0);
  assert.match(HOST.slice(at, HOST.indexOf('break;', at)), /this\.openProposedChange\(text\)/);
  const m = HOST.indexOf('  async openProposedChange(text) {');
  assert.ok(m > 0);
  const body = HOST.slice(m, HOST.indexOf('\n  }\n', m));
  assert.match(body, /groups\.find\(\(g\) => g\.viewColumn !== chat\.viewColumn && isOurDiffTab\(this\.vscode, g\.activeTab, \{ request: true \}\)\)/,
    'a group other than the conversation\'s, its front tab a request diff');
  assert.match(body, /openContent\(this\.vscode, \{ title: 'Proposed change', text, named: this\.state\.engine === 'claude', column: withDiff \? withDiff\.viewColumn : beside \}\)/,
    'into that group, otherwise beside the conversation');
  const shown = [];
  const docs = new Map();
  const vscode = {
    ViewColumn: { Beside: -2 },
    Uri: { from: (u) => ({ ...u, toString: () => `${u.scheme}:${u.path}?${u.query}` }) },
    workspace: {
      registerTextDocumentContentProvider: (scheme, p) => { docs.set(scheme, p); return { dispose() {} }; },
      openTextDocument: async (uri) => ({ uri, languageId: 'plaintext', getText: () => docs.get(uri.scheme).provideTextDocumentContent(uri) }),
      textDocuments: [],
    },
    window: { showTextDocument: async (doc, o) => { shown.push({ text: doc.getText(), o, path: doc.uri.path }); }, tabGroups: { all: [] } },
  };
  assert.equal(await openContent(vscode, { title: 'Proposed change', text: '- a\n+ b', named: true, column: -2 }), true);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].text, '- a\n+ b');
  assert.deepEqual(shown[0].o, { preview: true, viewColumn: -2 });
  assert.match(shown[0].path, /\/Proposed change $/, 'its tab labelled Proposed change alone');
  await openContent(vscode, { title: 'x', text: 'y' });
  assert.deepEqual(shown[1].o, { preview: true }, 'no group asked for: where the editor puts it, as before');
});
