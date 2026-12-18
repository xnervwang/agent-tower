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
  assert.deepEqual([CX.filesHint('pla', true), CX.filesHint('pla', false), CX.filesHint('pla', false, 'ripgrep died')], ['Searching files…', '', 'Unable to search files'],
    'as Codex\'s: while it searches, nothing once it found none, and that it could not search');
});

/* A small stand-in for the elements rows() makes: classes, text, children and listeners. */
function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], className: '', dataset: {}, attrs: {}, listeners: {}, title: '', type: '', _text: '',
    get textContent() { return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    append(...kids) { this.children.push(...kids); },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    click() { for (const fn of this.listeners.click || []) fn({ target: this, preventDefault() {} }); },
  };
  return e;
}
const fel = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const fpart = (more = {}) => {
  const posted = [];
  const refreshed = [];
  const part = CX.create({ api: { postMessage: (m) => posted.push(m) }, el: fel, icon: (n) => fel('i', `codicon codicon-${n}`), matchName: (lead, name) => fel('span', 'menu-name', `${lead}${name}`),
    images: () => false, input: { dispatchEvent() {} }, refresh: (k) => refreshed.push(k), ...more });
  return { part, posted, refreshed };
};
const words = (rows) => rows.map((r) => r.textContent);

test('the "@" menu\'s Files group says what Codex\'s says, and nothing once a search found none', () => {
  const { part } = fpart();
  const at = (query, more = {}) => ({ kind: 'at', items: [], index: 0, token: { start: 0, end: query.length + 1, query }, ...more });
  /* The skills are still being read here, which their own section says before Files. */
  const files = (menu) => {
    const w = words(part.rows(menu));
    if (!menu.token.query) return w;
    assert.deepEqual(w.slice(0, 2), ['Skills', 'Loading skills…']);
    return w.slice(2);
  };
  assert.deepEqual(files(at('')), ['Files', 'Type to search for files']);
  assert.deepEqual(files(at('bud', { loading: true })), ['Files', 'Searching files…']);
  assert.deepEqual(files(at('bud', { loading: false, error: 'ripgrep died' })), ['Files', 'Unable to search files']);
  assert.deepEqual(files(at('bud', { loading: false })), [], 'no Files group once the search found none');
  part.atItems('zzz', []);
  part.onMessage({ type: 'codexSkills', seq: 1, skills: [] });
  assert.deepEqual(words(part.rows(at('zzz', { loading: false }))), ['No results'], 'and with nothing at all to show, No results, as Codex\'s');
});

test('the `$` list says Loading skills and plugins…, Couldn’t load skills. with Try again, and No skills or apps found, as Codex\'s', () => {
  const { part, posted } = fpart();
  const tok = { start: 0, end: 4, query: 'zzz' };
  const first = part.skillMenu(tok);
  assert.deepEqual(words(part.rows({ kind: 'skill', index: 0, token: tok, items: first.items, loading: first.loading, error: first.error })), ['Loading skills and plugins…']);
  const asked = posted.filter((m) => m.type === 'codexSkills');
  part.onMessage({ type: 'codexSkills', seq: asked[asked.length - 1].seq, skills: [], error: 'boom' });
  const failed = part.skillMenu(tok);
  const rows = part.rows({ kind: 'skill', index: 0, token: tok, items: failed.items, loading: failed.loading, error: failed.error });
  assert.deepEqual(words(rows), ['Couldn’t load skills. Try again'], 'not the reason, which the log has');
  const again = rows[0].children.find((c) => c.textContent === 'Try again');
  const before = posted.filter((m) => m.type === 'codexSkills').length;
  again.click();
  assert.equal(posted.filter((m) => m.type === 'codexSkills').length, before + 1, 'Try again asks again');
  const seq = posted.filter((m) => m.type === 'codexSkills').pop().seq;
  part.onMessage({ type: 'codexSkills', seq, skills: SKILLS });
  const none = part.skillMenu(tok);
  assert.deepEqual(words(part.rows({ kind: 'skill', index: 0, token: tok, items: none.items, loading: none.loading, error: none.error })), ['No skills or apps found']);
});

test('a plugin\'s row of the "+" and "@" menus has its own icon where it has one, else Codex\'s mark', () => {
  const plugins = [{ name: 'Work plan', icon: 'data:image/png;base64,AAAA', mention: { kind: 'plugin', name: 'Work plan', path: 'plugin://wp@m' } },
    { name: 'Plain', mention: { kind: 'plugin', name: 'Plain', path: 'plugin://plain@m' } }, { name: 'Odd', icon: 'https://x/y.png', mention: { kind: 'plugin', name: 'Odd', path: 'plugin://odd@m' } }];
  const items = CX.plusItems({ plugins });
  assert.deepEqual(items.map((i) => [i.name, i.iconImage || '', i.icon]), [['Work plan', 'data:image/png;base64,AAAA', 'extensions'], ['Plain', '', 'extensions'], ['Odd', '', 'extensions']],
    'only a data: image, which the page may show');
  const { part } = fpart();
  const rows = part.rows({ kind: 'plus', index: 0, token: { start: 0, end: 0, query: '' }, items });
  const drawn = rows.filter((r) => r.className.includes('menu-item')).map((r) => r.children[0]);
  assert.deepEqual(drawn.map((m) => [m.tagName, m.getAttribute('src') || m.className]), [['IMG', 'data:image/png;base64,AAAA'], ['I', 'codicon codicon-extensions'], ['I', 'codicon codicon-extensions']]);
});

test('with words after the @, the plugins are ranked as Codex ranks them: a name that starts with them first, then by keywords', () => {
  const p = (name, extra = {}) => ({ name, mention: { kind: 'plugin', name, path: `plugin://${name.toLowerCase().replace(/\s+/g, '-')}@m` }, ...extra });
  const plus = CX.plusItems({ plugins: [p('Daily budget'), p('Budget tools'), p('Notes', { keywords: ['budget'] }), p('Other')] });
  assert.deepEqual(CX.atItems(plus, 'bud', []).map((i) => i.name), ['Budget tools', 'Daily budget', 'Notes'], 'the start of a name, a word in it, then a keyword; none that does not answer');
  assert.deepEqual(CX.atItems(plus, '', []).map((i) => i.name), ['Daily budget', 'Budget tools', 'Notes', 'Other'], 'in Codex\'s order without words');
});

test('with words after the @ the menu has a Skills section, without where each comes from; a pick goes in as $<name>', () => {
  const skills = [{ name: 'work-plan', title: 'Work Plan', description: 'Keep the plan', source: 'Local file', mention: { kind: 'skill', name: 'work-plan', path: '/s/wp/SKILL.md' } }, ...SKILLS];
  assert.deepEqual(CX.atItems(CX.plusItems({ adds: { files: true } }), 'wor', [], { skills }).map((i) => [i.group, i.name]), [['Skills', 'work-plan'], ['Skills', 'agent-work-plan:maintain']],
    'those whose name answers the words, the best first');
  assert.deepEqual(CX.atItems(CX.plusItems({}), '', [], { skills }).filter((i) => i.group === 'Skills'), [], 'none without words');
  const { part, posted } = fpart();
  assert.deepEqual(part.atItems('wor', []), [], 'nothing yet while the skills are read');
  part.onMessage({ type: 'codexSkills', seq: posted.filter((m) => m.type === 'codexSkills').pop().seq, skills });
  const items = part.atItems('wor', []);
  const rows = part.rows({ kind: 'at', index: 0, token: { start: 0, end: 4, query: 'wor' }, items });
  assert.deepEqual(rows.map((r) => r.textContent), ['Skills', 'Work PlanKeep the plan', 'Agent Work Plan: MaintainKeep the work plan'], 'named and described, no source');
  const put = part.accept({ kind: 'at', token: { start: 0, end: 4, query: 'wor' } }, items[0], '@wor');
  assert.deepEqual(put, { text: '$work-plan ', caret: 11 });
  assert.deepEqual(part.take('$work-plan please'), [{ kind: 'skill', name: 'work-plan', path: '/s/wp/SKILL.md' }]);
});

test('the `$` list has the apps Codex can use after the skills, each with its developer, and a picked one goes with the message', () => {
  const { part, posted } = fpart();
  part.skillMenu({ start: 0, end: 1, query: '' });
  const seq = posted.filter((m) => m.type === 'codexSkills').pop().seq;
  const apps = [{ name: 'Linear', description: 'Issues', developer: 'Linear Inc.', mention: { kind: 'app', name: 'Linear', path: 'app://linear' } }];
  part.onMessage({ type: 'codexSkills', seq, skills: SKILLS.slice(0, 1), apps });
  const got = part.skillMenu({ start: 0, end: 4, query: 'lin' });
  assert.deepEqual(got.items.map((i) => [i.kind, i.name, i.source]), [['app', 'Linear', 'Linear Inc.']]);
  const put = part.accept({ kind: 'skill', token: { start: 0, end: 4, query: 'lin' } }, got.items[0], '$lin');
  assert.deepEqual(put, { text: '$Linear ', caret: 8 });
  assert.deepEqual(part.take('$Linear please'), [{ kind: 'app', name: 'Linear', path: 'app://linear' }]);
  const { mentionsOf, appsForPage } = require('../../src/host/codex-composer');
  assert.deepEqual(mentionsOf([{ kind: 'app', name: 'Linear', path: 'app://linear' }, { kind: 'app', name: 'X', path: 'file:///x' }]), [{ kind: 'app', name: 'Linear', path: 'app://linear' }],
    'an app by its app:// path');
  assert.deepEqual(appsForPage([{ name: 'Linear', description: 'Issues', developer: 'Linear Inc.', mention: { kind: 'app', name: 'Linear', path: 'app://linear' } }, { name: 'Bad', mention: { path: 'x' } }]),
    [{ name: 'Linear', description: 'Issues', developer: 'Linear Inc.', mention: { kind: 'app', name: 'Linear', path: 'app://linear' } }]);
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
  assert.match(PAGE, /if \(!CX\) \{\n\s*if \(menu && menu\.kind === 'add'\) closeMenu\(\); else openAdd\(\);\n\s*return;\n\s*\}/, 'without it "+" opens the menu of the other pages');
  assert.match(CSS, /\.cx-status-track \{[\s\S]*?border-radius: 6px;/);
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

test('chat.js gives the part the effort names and the suggestion card, and the model list no Speed rows of its', () => {
  assert.match(PAGE, /applyOptions\(CX \? CX\.namedOptions\(m\.options\)\n\s*: MPK \? MPK\.keptPick\(m\.options, [^\n]*\) : m\.options\);/);
  assert.match(PAGE, /const MPK = AGENT === 'Claude Code' && /, "the kept pick is a Claude Code page's alone");
  assert.doesNotMatch(PAGE, /CX\.speedRows|row\.dataset\.action === 'speed'/, "the speeds are Codex's control in the popup (codex-chrome.js speedRow)");
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'media', 'codex-composer.js'), 'utf8'), /function speedRows|m\.type === 'codexSpeeds'/);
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

test('the host gives a plugin its own icon as a data: URL from the file the engine names, none for a missing or too large one', () => {
  const os = require('os');
  const { pluginsForPage, MAX_ICON_BYTES } = require('../../src/host/codex-composer');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-icon-'));
  const png = path.join(dir, 'icon.png');
  fs.writeFileSync(png, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const big = path.join(dir, 'big.png');
  fs.writeFileSync(big, Buffer.alloc(MAX_ICON_BYTES + 1));
  const p = (id, icon) => ({ id, description: '', icon, mention: { kind: 'plugin', name: id, path: `plugin://${id}@m` } });
  const got = pluginsForPage([p('a', { path: png, url: null }), p('b', { path: path.join(dir, 'none.png') }), p('c', { path: big }), p('d', null), p('e', { path: path.join(dir, 'x.exe') })]);
  assert.deepEqual(got.map((x) => [x.name, x.icon || '']), [['a', 'data:image/png;base64,iVBORw=='], ['b', ''], ['c', ''], ['d', ''], ['e', '']]);
});

test('the host answers the `$` list with Codex\'s skills and the apps it can use', async () => {
  const { createCodexComposer } = require('../../src/host/codex-composer');
  const said = [];
  const engine = {
    skillList: async () => ({ skills: [{ name: 'demo', description: 'Hi', source: { label: 'Local file' }, mention: { kind: 'skill', name: 'demo', path: '/u/demo/SKILL.md' } }] }),
    appList: async (o) => ({ apps: [{ name: 'Linear', description: 'Issues', developer: 'Linear Inc.', mention: { kind: 'app', name: 'Linear', path: 'app://linear' } }], asked: o }),
  };
  const part = createCodexComposer({ conversation: { id: 'c1', cwd: '/w', on: () => () => {} }, engine: () => engine, post: (m) => said.push(m), vscode: { env: {}, window: {} } });
  part.onMessage({ type: 'codexSkills', seq: 7 });
  await new Promise((r) => setTimeout(r, 20));
  const answer = said.find((m) => m.type === 'codexSkills');
  assert.deepEqual([answer.seq, answer.skills.map((s) => s.name), answer.apps], [7, ['demo'], [{ name: 'Linear', description: 'Issues', developer: 'Linear Inc.', mention: { kind: 'app', name: 'Linear', path: 'app://linear' } }]]);
  delete engine.appList;
  said.length = 0;
  part.onMessage({ type: 'codexSkills', seq: 8 });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(said.find((m) => m.type === 'codexSkills').apps, [], 'none from an engine that lists no apps');
  part.dispose();
});
