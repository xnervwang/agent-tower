// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The parts of the chat page the user can turn off: the host's settings (src/host/page-parts.js), what the page makes
 * of them (media/page-parts.js), the styles that leave the parts out (media/chat.css), and the panel that loads the
 * script and posts the parts (src/ui/chat-panel.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const parts = require('../../media/page-parts.js');
const host = require('../../src/host/page-parts');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CSS = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');
const PANEL = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'chat-panel.js'), 'utf8');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');

const config = (values) => ({ workspace: { getConfiguration: (section) => ({ get: (name, d) => (Object.prototype.hasOwnProperty.call(values, `${section}.${name}`) ? values[`${section}.${name}`] : d) }) } });

test('every part is on unless its setting is false, and the chimes take the button with them', () => {
  assert.deepEqual(host.parts(config({})), Object.fromEntries(host.PARTS.map((p) => [p, true])));
  const off = host.parts(config({ 'agentTower.chat.timestamps': false, 'agentTower.chat.contextMeter': false, 'agentTower.chat.infoButton': 'no' }));
  assert.deepEqual([off.timestamps, off.contextMeter, off.infoButton, off.turnFigures], [false, false, true, true], 'only false turns a part off');
  assert.deepEqual(host.chimes(config({})), { sound: true, button: true });
  assert.deepEqual(host.chimes(config({ 'agentTower.chat.chimeButton': false })), { sound: true, button: false }, 'the button alone goes');
  assert.deepEqual(host.chimes(config({ 'agentTower.chat.chime': false })), { sound: false, button: false }, 'with no chimes there is no button to mute them');
  const e = (key) => ({ affectsConfiguration: (k) => k === key });
  assert.deepEqual([host.affectsParts(e('agentTower.chat.userMessageEdge')), host.affectsParts(e('agentTower.chat.chime')), host.affectsChimes(e('agentTower.chat.chimeButton'))],
    [true, false, true]);
});

test('a part that is off puts its class on the body, and each class has a style that leaves the part out', () => {
  assert.deepEqual(parts.bodyClasses({}).filter(([, on]) => on), [], 'nothing is hidden by default');
  const on = parts.bodyClasses({ timestamps: false, conversationNavigation: false, userMessageEdge: true, infoButton: false, contextMeter: false, lowContextOutline: false })
    .filter(([, v]) => v).map(([c]) => c);
  assert.deepEqual(on, ['hide-times', 'hide-nav', 'hide-info', 'hide-meter', 'hide-low-outline']);
  for (const cls of Object.values(parts.HIDE)) assert.ok(CSS.includes(`body.${cls} `), `chat.css has a rule under body.${cls}`);
  assert.equal(Object.keys(parts.HIDE).every((k) => host.PARTS.includes(k)), true, 'each class is a part the host sends');
});

test('a turn\'s figures lose the duration with replyDuration off and the rest with turnFigures off', () => {
  const item = { text: '9s · ctx 12% · cost $0.04 · gpt-5.5 high', durationMs: 9000 };
  assert.equal(parts.figuresText(item, {}), '9s · ctx 12% · cost $0.04 · gpt-5.5 high');
  assert.equal(parts.figuresText(item, { replyDuration: false }), 'ctx 12% · cost $0.04 · gpt-5.5 high');
  assert.equal(parts.figuresText(item, { turnFigures: false }), '9s');
  assert.equal(parts.figuresText(item, { replyDuration: false, turnFigures: false }), '');
  const quick = { text: 'ctx 12% · gpt-5.5', durationMs: 400 };
  assert.equal(parts.figuresText(quick, { replyDuration: false }), 'ctx 12% · gpt-5.5', 'a turn under a second has no duration to take out');
  assert.equal(parts.figuresText(quick, { turnFigures: false }), '');
  assert.equal(parts.figuresText({}, {}), '');
});

test('the panel loads page-parts.js before chat.js and posts the parts, and the page takes them', () => {
  const at = PANEL.indexOf("<script src=\"${media('page-parts.js')}\"></script>");
  assert.ok(at > 0 && at < PANEL.indexOf("<script src=\"${media('chat.js')}\"></script>"));
  assert.match(PANEL, /this\.post\(\{ type: 'show', parts:/);
  assert.match(PAGE, /m\.type === 'show'/);
  assert.match(PAGE, /window\.ChatParts/);
});

test('the panel posts the parts with the view and the mute button only when the sound says it is shown', async () => {
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
  const { createFakeConversation } = require('./fake-conversation');
  const ROOT = path.join(__dirname, '..', '..');
  const posted = (view, sound) => {
    const panel = createFakePanel();
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }),
      listModels: async () => [], respond: () => {}, view, sound });
    try {
      panel.fromPage({ type: 'ready' });
      chat.postView();
      return { show: panel.posted.filter((m) => m.type === 'show').map((m) => m.parts), sound: panel.posted.filter((m) => m.type === 'sound').map(({ shown, on }) => ({ shown, on })) };
    } finally { panel.dispose(); }
  };
  const base = { focus: () => false, pin: () => true };
  const a = posted({ ...base, parts: () => ({ timestamps: false, infoButton: true, nonsense: 'x' }) }, { on: () => true, set() {} });
  assert.deepEqual(a.show.at(-1), { timestamps: false, infoButton: true }, 'only the parts given as true or false');
  assert.deepEqual(a.sound.at(-1), { shown: true, on: true }, 'a sound without shown() has its button');
  const b = posted(base, { on: () => false, shown: () => false, set() {} });
  assert.deepEqual([b.show.at(-1), b.sound.at(-1)], [{}, { shown: false, on: false }], 'without parts() nothing is off; shown() false hides the button');
});
