// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page's additions to its message box (media/codex-composer.js): the `$` token and the skills it lists, the
 * mentions a message carries, the "+" menu's rows, the /status rows as Codex's /status writes them, and the Share
 * feedback dialog's rule; how chat.js and the panel hand them on (media/chat.js, src/ui/chat-panel.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CX = require('../../media/codex-composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation, demoTurns } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-composer.css'), 'utf8');

const SKILLS = [
  { name: 'agent-work-plan:maintain', title: 'Agent Work Plan: Maintain', description: 'Keep the work plan', source: 'From Agent Work Plan',
    mention: { kind: 'skill', name: 'agent-work-plan:maintain', path: '/p/maintain/SKILL.md' } },
  { name: 'imagegen', title: 'Image Gen', description: 'Make images', source: 'Built-in', mention: { kind: 'skill', name: 'imagegen', path: '/s/imagegen/SKILL.md' } },
  { name: 'demo', title: 'Demo', description: 'Says hello to the plan', source: 'Local file', mention: { kind: 'skill', name: 'demo', path: '/u/demo/SKILL.md' } },
];

test('`$` opens the skill list at the start or after a space, and the words typed after it filter it', () => {
  assert.deepEqual(CX.dollarToken('$', 1), { start: 0, end: 1, query: '' });
  assert.deepEqual(CX.dollarToken('use $ima', 8), { start: 4, end: 8, query: 'ima' });
  assert.equal(CX.dollarToken('costs 5$', 8), null, 'a dollar sign inside a word is not a skill');
  assert.equal(CX.dollarToken('$imagegen now', 13), null, 'not once a space follows');
  assert.deepEqual(CX.filterSkills(SKILLS, '').map((s) => s.name), ['demo', 'agent-work-plan:maintain', 'imagegen'], 'all of them, Codex\'s own last, the shorter name first');
  assert.deepEqual(CX.filterSkills(SKILLS, 'image').map((s) => s.name), ['imagegen'], 'by its name');
  assert.deepEqual(CX.filterSkills(SKILLS, 'plan').map((s) => s.name), ['agent-work-plan:maintain'], 'not by the description, as Codex matches');
  assert.deepEqual(CX.filterSkills([{ name: 'x1', title: 'Image Tool', mention: { kind: 'skill', name: 'x1', path: '/x' } }], 'tool'), [], 'nor by the title');
  const more = [{ name: 'review-agent', mention: { kind: 'skill', name: 'review-agent', path: '/r' } }, { name: 'agent-work-plan:retitle', mention: { kind: 'skill', name: 'agent-work-plan:retitle', path: '/t' } },
    { name: 'agent', mention: { kind: 'skill', name: 'agent', path: '/a' } }];
  assert.deepEqual(CX.filterSkills(more, 'agent').map((s) => s.name), ['agent', 'agent-work-plan:retitle', 'review-agent'], 'a name that starts with it first');
  /* The six `$w` lists on Codex's page: the plugin's by the length of their names, Codex's own after them. */
  const wp = (n) => ({ name: `agent-work-plan:${n}`, source: 'From Agent Work Plan', mention: { kind: 'skill', name: `agent-work-plan:${n}`, path: `/p/${n}` } });
  const listed = [wp('maintain'), wp('messages'), wp('retitle'), { name: 'review-agent', source: 'Built-in', mention: { kind: 'skill', name: 'review-agent', path: '/b' } }, wp('skill-search'), wp('supervisor')];
  assert.deepEqual(CX.filterSkills(listed, 'w').map((s) => s.name.split(':').pop()), ['retitle', 'maintain', 'messages', 'supervisor', 'skill-search', 'review-agent']);
});

test('a picked skill is written as $<name> and a plugin as @<name>, and each still in the text goes with the message', () => {
  const put = CX.insertAt('Please $ima', { start: 7, end: 11 }, '$imagegen');
  assert.deepEqual(put, { text: 'Please $imagegen ', caret: 17 });
  assert.deepEqual(CX.insertAt('Hello', { start: 5, end: 5 }, '@Work plan'), { text: 'Hello @Work plan ', caret: 17 }, 'a space before it after a word');
  const picked = [SKILLS[1].mention, { kind: 'plugin', name: 'Work plan', path: 'plugin://agent-work-plan@agent-tower' }];
  assert.deepEqual(CX.mentionsIn('Draw $imagegen with @Work plan.', picked, SKILLS), picked);
  assert.deepEqual(CX.mentionsIn('Draw it', picked, SKILLS), [], 'one taken out of the text does not go');
  assert.deepEqual(CX.mentionsIn('Run $demo, then $demo', [], SKILLS), [SKILLS[2].mention], 'a listed skill typed by hand goes too, once');
  assert.deepEqual(CX.mentionsIn('price$demo', [], SKILLS), [], 'only as a word of its own');
  assert.deepEqual(CX.marksOf(picked).map((m) => m.token), ['$imagegen', '@Work plan'], 'the marks under the text use the same tokens');
});

test('the "+" menu has Images when the conversation takes them, then its Plugins group', () => {
  const plugins = [{ name: 'Work plan', description: 'A tree of what is left', mention: { kind: 'plugin', name: 'Work plan', path: 'plugin://wp@m' } }, { name: 'No mention' }];
  assert.deepEqual(CX.plusItems({ images: true, plugins }).map((i) => [i.group, i.kind, i.name]), [['Add', 'action', 'Images'], ['Plugins', 'plugin', 'Work plan']]);
  assert.deepEqual(CX.plusItems({ images: false, plugins: [] }), []);
});

test('the "+" menu has Codex\'s Add group, Files and folders, Goal and Plan mode, then Plugins, then Files to search', () => {
  const plugins = [{ name: 'Work plan', description: 'A tree of what is left', mention: { kind: 'plugin', name: 'Work plan', path: 'plugin://wp@m' } }];
  const items = CX.plusItems({ images: true, plugins, adds: { files: true, goal: true, plan: true, planOn: false } });
  assert.deepEqual(items.map((i) => [i.group, i.name, i.description]), [['Add', 'Files and folders', ''], ['Add', 'Goal', 'Set a goal to keep pursuing'],
    ['Add', 'Plan mode', 'Turn plan mode on'], ['Plugins', 'Work plan', 'A tree of what is left'], ['Files', 'Type to search for files', '']]);
  assert.equal(CX.plusItems({ plugins, adds: { plan: true, planOn: true } }).find((i) => i.id === 'plan').description, 'Turn plan mode off');
  assert.deepEqual(CX.plusItems({ images: true, plugins: [], adds: { files: false, goal: true } }).map((i) => i.name), ['Images', 'Goal'], 'Images where it takes no files');
});

test('"@" opens the "+" menu: without words its Files group says to type; with words the matching rows, then the files found', () => {
  const plus = CX.plusItems({ plugins: [{ name: 'Work plan', mention: { kind: 'plugin', name: 'Work plan', path: 'plugin://wp@m' } }], adds: { files: true, goal: true, plan: true } });
  assert.deepEqual(CX.atItems(plus, '', [{ name: 'a.py', rel: 'a.py', path: '/w/a.py' }]).map((i) => i.name), ['Files and folders', 'Goal', 'Plan mode', 'Work plan'], 'no file without words');
  assert.equal(CX.filesHint('', false), 'Type to search for files');
  const found = CX.atItems(plus, 'pla', [{ name: 'plan.md', rel: 'docs/plan.md', path: '/w/docs/plan.md' }]);
  assert.deepEqual(found.map((i) => [i.group, i.name, !!i.file]), [['Add', 'Plan mode', false], ['Plugins', 'Work plan', false], ['Files', 'plan.md', true]]);
  assert.equal(found[2].rel, 'docs/plan.md', 'a file keeps what chat.js picks it by');
  assert.deepEqual([CX.filesHint('pla', true), CX.filesHint('pla', false)], ['Looking for files…', 'No files match']);
});

test('a pick from the "@" menu: a file goes in as @<path> and is picked by chat.js, an action takes the @ and its words out', () => {
  const files = [], did = [];
  const cx = CX.create({ api: { postMessage() {} }, el: () => ({}), icon: () => ({}), images: () => true, pickFile: (f) => files.push(f), setGoal: () => did.push('goal'),
    togglePlan: () => did.push('plan'), pickFiles: () => did.push('files'), input: { dispatchEvent() {} } });
  const at = { kind: 'at', token: { start: 4, end: 7, query: 'pl' } };
  assert.deepEqual(cx.accept(at, { file: true, name: 'plan.md', rel: 'docs/plan.md', path: '/w/docs/plan.md' }, 'Fix @pl'), { text: 'Fix @docs/plan.md ', caret: 18 });
  assert.deepEqual(files, [{ path: '/w/docs/plan.md', rel: 'docs/plan.md', name: 'plan.md' }]);
  assert.deepEqual(cx.accept(at, { kind: 'action', id: 'goal' }, 'Fix @pl now'), { text: 'Fix now', caret: 4 });
  assert.deepEqual(cx.accept({ kind: 'plus', token: { start: 3, end: 3, query: '' } }, { kind: 'action', id: 'plan' }, 'Fix'), null, 'from "+" the box is left as it is');
  cx.accept({ kind: 'plus', token: { start: 3, end: 3, query: '' } }, { kind: 'action', id: 'files' }, 'Fix');
  assert.deepEqual(did, ['goal', 'plan', 'files']);
  assert.deepEqual(cx.accept({ kind: 'plus', token: { start: 3, end: 3, query: '' } }, { kind: 'action', id: 'search' }, 'Fix'), { text: 'Fix @', caret: 5 }, 'Files starts an @ search at the caret');
});

test('/status writes Session/Chat, Context and each window with what is left and when it resets, as Codex does', () => {
  const now = new Date(2026, 11, 13, 9, 0).getTime();
  const rows = CX.statusRows({
    sessionId: 'thread-1', threadIds: [], context: { used: 15660, window: 258000, percentLeft: 94 },
    limits: [
      { section: '', label: '5 hour limit', usedPercent: 42, remainingPercent: 58, resetsAt: new Date(2026, 11, 13, 14, 30).getTime() },
      { section: '', label: 'Weekly limit', usedPercent: 7, remainingPercent: 93, resetsAt: new Date(2026, 11, 19, 8, 5).getTime() },
      { section: 'gpt-spark limit:', label: '2 days usage limit', usedPercent: 3, remainingPercent: 97, resetsAt: 0 },
    ],
  }, now);
  assert.deepEqual(rows.map((r) => [r.kind, r.label, r.value || '', (r.detail || '').replace(/\s/g, ' ')]), [
    ['text', 'Session/Chat:', 'thread-1', ''],
    ['text', 'Context:', '94% left', '(15,660 used / 258K)'],
    ['bar', '5 hour limit:', '58% left', 'resets 2:30 PM'],
    ['bar', 'Weekly limit:', '93% left', 'resets Dec 19'],
    ['section', 'gpt-spark limit:', '', ''],
    ['bar', '2 days usage limit:', '97% left', 'reset time unavailable'],
  ]);
  const none = CX.statusRows({ sessionId: 's', threadIds: ['a', 'b', 'c', 'd'], context: null, limits: [], why: 'Codex reads rate limits only for a ChatGPT sign-in' }, now);
  assert.deepEqual(none.map((r) => [r.label, r.value || r.ids, r.title || '']), [['Session:', 's', ''], ['Chats:', ['a', 'b', 'c', 'd'], ''],
    ['Rate limit:', 'Unavailable', 'Codex reads rate limits only for a ChatGPT sign-in']], 'Session and Chats apart with subagents; no limits says why on hover');
  assert.equal(CX.kfmt(1050000), '1,050K');
});

test('the Share feedback dialog can be sent once a kind is picked and its details are given', () => {
  assert.equal(CX.feedbackReady('', 'it broke'), false);
  assert.equal(CX.feedbackReady('bug', '  '), false);
  assert.equal(CX.feedbackReady('bug', 'it broke'), true);
});

test('chat.js makes the part on a Codex page only and draws its rows in the / and @ list', () => {
  assert.match(PAGE, /const CX = AGENT === 'Codex' && window\.CodexComposer \? window\.CodexComposer\.create\(/);
  assert.match(PAGE, /if \(CX && CX\.owns\(menu\.kind\)\) rows\.push\(\.\.\.CX\.rows\(menu\)\);/);
  assert.deepEqual(['skill', 'plus', 'approve', 'slash', 'at'].map((k) => CX.create({ api: { postMessage() {} }, el: () => ({}), icon: () => ({}) }).owns(k)), [true, true, true, false, true],
    'the @ list too, which on a Codex page is the "+" menu');
  assert.match(PAGE, /const dollar = CX \? CX\.dollarToken\(text, caret\) : null;/);
  assert.match(PAGE, /const mentions = CX \? CX\.take\(text\) : \[\];\n {4}if \(mentions\.length\) msg\.mentions = mentions;/, 'the mentions go with the message');
  assert.match(PAGE, /if \(CX && CX\.handles\(m\.type\)\) \{ CX\.onMessage\(m\); return; \}/);
  assert.match(PAGE, /if \(!CX\) \{ attachFile\.click\(\); return; \}/, 'without it "+" still adds images at once');
  assert.match(CSS, /\.cx-status \{[\s\S]*?border-radius: 8px;/);
  assert.doesNotMatch(CSS, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'only theme colours');
});

function panelWith(composer) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: demoTurns() });
  conversation.engine = 'codex';
  const sent = [];
  const send = conversation.send.bind(conversation);
  conversation.send = (text, extra) => { sent.push(extra === undefined ? [text] : [text, extra]); return send(text, extra); };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {}, codexComposer: composer });
  return { panel, chat, sent };
}

test('the panel loads the part, hands it the page\'s codex messages, and sends the mentions with the message', async () => {
  const heard = [];
  const { panel, chat, sent } = panelWith({ onMessage: (m) => { heard.push(m.type); return true; } });
  assert.match(panel.webview.html, /codex-composer\.js/);
  assert.match(panel.webview.html, /codex-composer\.css/);
  chat.onMessage({ type: 'codexSkills', seq: 1 });
  chat.onMessage({ type: 'codexFeedback', action: 'send' });
  assert.deepEqual(heard, ['codexSkills', 'codexFeedback']);
  chat.onMessage({ type: 'send', text: 'Draw $imagegen', mentions: [SKILLS[1].mention, { kind: 'plugin', name: 'x', path: '/not/a/plugin' }, { kind: 'file', name: 'f', path: '/f' }] });
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(sent.pop(), ['Draw $imagegen', { mentions: [SKILLS[1].mention] }], 'only a skill, and a plugin by its plugin:// path');
});

test('a page without the part sends no mentions', async () => {
  const { chat, sent } = panelWith(undefined);
  chat.onMessage({ type: 'send', text: 'Draw $imagegen', mentions: [SKILLS[1].mention] });
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(sent.pop(), ['Draw $imagegen']);
});

test('Persistent is named as Codex names it, and a retiring model\'s banner says when', () => {
  const opts = CX.namedOptions([{ id: 'effort', value: 'persistent', values: [{ value: 'low', name: 'low' }, { value: 'persistent', name: 'persistent' }] }, { id: 'mode', values: [] }]);
  assert.deepEqual(opts[0].values.map((v) => v.name), ['low', 'Persistent']);
  assert.deepEqual(opts[1], { id: 'mode', values: [] });
  const now = new Date(2026, 11, 13).getTime();
  const u = { modelName: 'GPT Test', retirementAt: null, hasRetired: false };
  assert.equal(CX.upgradeTitle(u, now), 'GPT Test is retiring');
  assert.equal(CX.upgradeTitle({ ...u, retirementAt: new Date(2027, 0, 12).getTime() }, now), 'GPT Test retires on January 12');
  assert.equal(CX.upgradeTitle({ ...u, retirementAt: now - 1 }, now), 'GPT Test was retired');
  assert.equal(CX.upgradeTitle({ ...u, hasRetired: true }, now), 'GPT Test was retired');
});

test('a suggestion card is titled by the tool, says Connect or Enable, then Continue as Codex\'s does', () => {
  assert.deepEqual(CX.suggestionWords({ kind: 'connector', action: 'install', name: 'Linear' }),
    { open: 'Connect', after: "Click Continue when you're done connecting Linear", title: 'Linear' });
  assert.deepEqual(CX.suggestionWords({ kind: 'plugin', action: 'install', name: 'Figma' }),
    { open: 'Connect', after: "Click Continue when you're done installing the Figma plugin", title: 'Figma' }, 'a plugin to install says Connect too');
  assert.deepEqual(CX.suggestionWords({ kind: 'plugin', action: 'enable', name: 'Figma' }), { open: 'Enable', after: '', title: 'Figma' });
});

test('chat.js gives the part the Speed rows, the effort names and the suggestion card', () => {
  assert.match(PAGE, /applyOptions\(CX \? CX\.namedOptions\(m\.options\) : m\.options\);/);
  assert.match(PAGE, /if \(CX\) actions\.push\(\.\.\.CX\.speedRows\(modelRow\)\);/);
  assert.match(PAGE, /\} else if \(row\.dataset\.action === 'speed'\) \{\n\s*api\.postMessage\(\{ type: 'codexSpeed', tier: row\.dataset\.tier \|\| '' \}\);/);
  assert.match(PAGE, /if \(CX && item\.suggestion\) \{ CX\.createSuggestion\(entry, item\); break; \}/);
  assert.match(PAGE, /if \(entry\.suggestionCard\) \{ CX\.fillSuggestion\(entry, item\); break; \}/);
});

test('a question\'s suggestion stays on its row, its fields checked', () => {
  const vm = require('../../src/ui/view-model');
  let s = vm.initialState();
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1 });
  s = vm.reduce(s, { type: 'question', requestId: 'q1', message: 'Connect Linear?', schema: { type: 'object', properties: {} },
    suggestion: { kind: 'connector', action: 'install', id: 'linear', name: 'Linear', reason: 'To read the issue', installUrl: 'https://chatgpt.com/apps/linear' } });
  s = vm.reduce(s, { type: 'question', requestId: 'q2', message: 'Install?', schema: { type: 'object', properties: {} },
    suggestion: { kind: 'tool', action: 'install', name: 'X', installUrl: 'javascript:alert(1)' } });
  const qs = s.items.filter((it) => it.kind === 'question');
  assert.deepEqual(qs[0].suggestion, { kind: 'connector', action: 'install', id: 'linear', name: 'Linear', reason: 'To read the issue', installUrl: 'https://chatgpt.com/apps/linear' });
  assert.equal(qs[1].suggestion, undefined, 'one of a kind Codex does not suggest stays an ordinary question');
});

test('the conversation wrapper passes Persistent mode through', async () => {
  const { withModelChoice } = require('../../src/host/model-choice');
  const inner = { on: () => () => {}, setModel: async () => {}, usePersistent: async (m) => `on ${m || 'its own'}` };
  const conv = withModelChoice(inner, { needsChoice: false, choose: async () => null, tell: () => {} });
  assert.equal(await conv.usePersistent('gpt-next'), 'on gpt-next');
});
