// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's slash menu laid out as the command menu of Claude Code's panel in its new look: the
 * page's commands that are actions of that panel by their names without a slash, under its sections (Context, Session,
 * Model, Customize, Settings, Support), searched with the slash commands, and a line that says when nothing matches;
 * Ultracode under Model and Slash commands and Output styles under Customize, as there; the Slash commands dialog that
 * /help and Customize's Slash commands open (media/claude-slash-dialog.js), /workflows opening the agent map, and
 * /feedback and /bug listed while reports are turned off, saying so when picked (src/host/claude-extras.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const SD = require('../../media/claude-slash-dialog.js');
const HX = require('../../src/host/claude-extras');
const { createFakeVscode } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');

const PAGE_JS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const how = { agentName: 'Claude Code' };
const AGENT = [{ name: 'compact', description: 'Clear conversation history but keep a summary in context' },
  { name: 'config', description: 'Set a setting by key' }, { name: 'update-config', description: 'Change settings: hooks, permissions' },
  { name: 'hooks', description: 'Manage hook configurations' }, { name: 'status', description: 'Show Claude Code status' }];
const PAGE = [{ name: 'new', description: 'Start a new Claude Code conversation' }, { name: 'history', description: 'Open another conversation of this folder' },
  { name: 'fork', description: 'Continue this session in a copy of it' }, { name: 'archive', description: 'Archive this conversation' },
  { name: 'hooks', description: 'View and edit hooks', over: true }, { name: 'status', description: 'Show version, account, model', over: true },
  { name: 'extension-settings', description: 'Open extension settings' }, { name: 'docs', description: "Open Agent Tower's help" },
  { name: 'export', description: 'Save this conversation as Markdown', over: true }, { name: 'model', description: 'Choose the model', section: 'Model', trail: 'Opus 5.5' },
  { name: 'thinking', label: 'Thinking', toggle: true, section: 'Model', description: 'Think before replying' },
  { name: 'attach', description: 'Attach files or images' }, { name: 'focus', label: 'Focus view', toggle: false, description: 'Show only your messages' }];
const shown = (q) => C.slashItems(AGENT, PAGE, q, how).map((c) => `${c.section}:${c.action ? c.label : `/${c.name}`}`);

test("with no words the panel's actions come under its sections, then the slash commands by name; New and Resume session wait for words", () => {
  assert.deepEqual(shown(''), ['Context:Attach file', 'Session:Export session', 'Model:Switch model', 'Model:Thinking', 'Customize:Hooks',
    'Settings:Extension settings', 'Settings:Focus view', 'Slash Commands:/archive', 'Slash Commands:/compact', 'Slash Commands:/config',
    'Slash Commands:/fork', 'Slash Commands:/hooks', 'Slash Commands:/status', 'Slash Commands:/update-config', 'Support:Status', 'Support:View help docs'],
    "the program's /hooks and /status under Slash Commands beside the actions that stand in for them, as the panel lists every command of the program's");
  assert.deepEqual(shown('new'), ['Session:New session']);
  assert.deepEqual(shown('resume'), ['Session:Resume session']);
});

test('the words find the actions by their names and descriptions with the slash commands, each section where its best match is', () => {
  assert.deepEqual(shown('conf'), ['Slash Commands:/config', 'Slash Commands:/update-config', 'Slash Commands:/hooks', 'Settings:Extension settings', 'Customize:Hooks'],
    'as Claude Code\'s panel lists /conf');
  assert.deepEqual(shown('cmpct'), [], 'nothing near enough: the menu says so');
  const items = C.slashItems(AGENT, PAGE, 'general', how);
  assert.deepEqual(items.map((c) => [c.label, c.action, c.page]), [['Extension settings', 'general-config', true]], 'by the name the panel registers it by');
  const ext = C.slashItems(AGENT, PAGE, 'extension', how)[0];
  assert.deepEqual([ext.label, ext.note, ext.action], ['Extension settings', undefined, 'general-config'], 'by the name it shows, with nothing beside it');
  const exp = C.slashItems(AGENT, PAGE, 'export', how)[0];
  assert.deepEqual([exp.label, exp.note, exp.panel, exp.name], ['Export session', 'Copy or save as text', true, 'export'], 'the words beside it, and the page command it runs');
});

test("the page draws the panel's rows: section names with a line between, no icons, the model at the right, and No matching commands", () => {
  assert.match(PAGE_JS, /if \(it\.panel\) \{ rows\.push\(\.\.\.panelRow\(it, i\)\); return; \}/);
  assert.match(PAGE_JS, /if \(!prev \|\| prev\.section !== it\.section\) out\.push\(el\('div', `model-group-label panel-section\$\{prev \? ' after' : ''\}`, sectionWords\(it\.section\)\)\);/);
  assert.match(PAGE_JS, /function sectionWords\(section\) \{\n\s*return section === 'Slash Commands' \? 'Slash commands' : section;\n\s*\}/,
    "every agent's page heads its slash commands' section in sentence case, as Claude Code's panel does");
  assert.match(PAGE_JS, /row\.append\(matchName\('', it\.label, q\), it\.trail \? el\('span', 'menu-trail', it\.trail\) : matchDesc\(it\.label, it\.note \|\| '', q\)\);/);
  assert.match(PAGE_JS, /With nothing matching, the menu stays to say so \(renderMenu\)/, 'the / menu stays open with nothing matching');
  assert.match(PAGE_JS, /if \(!rows\.length && menu\.kind === 'slash' && NEW_LOOK\) rows\.push\(el\('div', 'menu-empty', menu\.token\.query \? 'No matching commands' : 'No slash commands available'\)\);/);
  assert.match(PAGE_JS, /if \(model\) model\.trail = MN \? switchModelTrail\(\) : \(modelSel\.textContent \|\| ''\)\.trim\(\);/,
    "Switch model shows the name the panel's menu gives the model on a Claude Code page, and the model button's text on an OpenCode page");
  assert.match(PAGE_JS, /if \(focus\) Object\.assign\(focus, \{ toggle: !!view\.focus, label: 'Focus view' \}\);/);
});

test("an OpenCode conversation's menu is laid out as a Claude Code one's, in its own words for its AGENTS.md; a Codex one has Codex's own under Codex", () => {
  const oc = C.slashItems(AGENT, PAGE, '', { agentName: 'OpenCode' });
  assert.ok(oc.length && oc.every((c) => c.panel), 'the panel layout');
  const sections = (list) => list.map((c) => c.section).filter((s, i, a) => a.indexOf(s) === i);
  assert.deepEqual(sections(oc), sections(C.slashItems(AGENT, PAGE, '', how)), 'the same sections in the same order');
  const page = PAGE.concat([{ name: 'instructions', description: "Open this folder's AGENTS.md, made empty if there is none" }]);
  const note = (agentName) => C.slashItems(AGENT, page, 'instructions', { agentName }).map((c) => [c.section, c.label, c.note]);
  assert.deepEqual(note('OpenCode'), [['Customize', 'Instructions', 'AGENTS.md files']]);
  assert.deepEqual(note('Claude Code'), [['Customize', 'Instructions', 'CLAUDE.md files']]);
  assert.deepEqual(C.slashItems(AGENT, page, 'agents.md', { agentName: 'OpenCode' }).map((c) => c.label), ['Instructions'], 'found by the words of its own');
  const oc1 = (q) => C.slashItems(AGENT, PAGE, q, { agentName: 'OpenCode' });
  assert.equal(oc1('history')[0].label, 'Resume session', "an OpenCode page's action is found by its command's name too, as its own menu found it");
  assert.deepEqual(C.slashEnter({ items: oc1('history'), index: -1, query: 'history', fills: true }), { pick: 0 }, 'so /history and Enter opens the list');
  const cx = C.slashItems(AGENT, PAGE, '', { agentName: 'Codex' });
  assert.ok(cx.filter((c) => c.section === 'Codex').length && cx.filter((c) => c.section === 'Codex').every((c) => !c.panel), "a Codex page's own commands under Codex, as Codex draws them");
  assert.ok(cx.filter((c) => c.section !== 'Codex').every((c) => c.panel), "the panel's actions it shares as the panel's rows (codex-shared-menus.test.js)");
  assert.match(PAGE_JS, /\/\* As Claude Code's panel lists them, on an OpenCode page too: [^*]*\*\/\n\s*if \(AGENT !== 'Codex'\) \{\n\s*const model = list\.find/,
    'Switch model with the model at its right and Focus view as a switch on an OpenCode page too');
});

test("Mention file from this project comes under Context after Attach file, as on Claude Code's panel, and puts an @ at the start of the box", () => {
  const page = PAGE.concat([{ name: 'mention', description: 'Add a file from this project to your message' }]);
  const listed = C.slashItems(AGENT, page, '', how).filter((c) => c.section === 'Context').map((c) => [c.label, c.action]);
  assert.deepEqual(listed, [['Attach file', 'attach-file'], ['Mention file from this project', 'mention-file']]);
  assert.deepEqual(C.slashItems(AGENT, page, 'mention', how).map((c) => c.label), ['Mention file from this project'], 'found by its name');
  assert.match(PAGE_JS, /if \(AGENT === 'Claude Code' && caps\.files\) \{\n\s*list\.push\(\{ name: 'mention', description: 'Add a file from this project to your message', icon: 'mention',\n\s*run: \(\) => \{ input\.value = `@\$\{input\.value\}`; input\.setSelectionRange\(1, 1\); input\.focus\(\); updateMenu\(\); \} \}\);/);
});

/* ---------- Ultracode, Slash commands and Output styles in the panel's sections ---------- */

const ULTRACODE = { name: 'ultracode', label: 'Ultracode', description: 'Run dynamic workflows on every task (this session only)', toggle: false, section: 'Model', run() {} };

test("Ultracode is a switch of the Model section after Switch model, with Run workflows beside it, and no slash command", () => {
  const page = PAGE.concat([ULTRACODE]);
  const all = C.slashItems(AGENT, page, '', how);
  const model = all.filter((c) => c.section === 'Model');
  assert.deepEqual(model.map((c) => c.label), ['Switch model', 'Ultracode', 'Thinking'], "in the place of Claude Code's panel: after the model and its efforts, before Thinking");
  assert.deepEqual([model[1].action, model[1].note, model[1].toggle, model[1].name], ['ultracode', 'Run workflows', false, 'ultracode'], 'a switch, with the words beside it, that runs the page command');
  assert.equal(all.some((c) => c.section === 'Slash Commands' && c.name === 'ultracode'), false, 'not a row of its own at the end of the slash commands');
  assert.deepEqual(C.slashItems(AGENT, page, 'ultra', how).map((c) => [c.section, c.label]), [['Model', 'Ultracode']], 'found by its name');
  assert.match(PAGE_JS, /row\.append\(matchName\('', it\.label \|\| it\.name, q\), \.\.\.\(it\.note \? \[matchDesc\(it\.label \|\| it\.name, it\.note, q\)\] : \[\]\), track\);/,
    "a switch's row has the words beside it between its name and its switch");
});

test("Customize has Slash commands after Plugins and Output styles, with Response format beside it, after Memory, as Claude Code's panel has them", () => {
  const page = PAGE.concat([{ name: 'plugin', description: 'List installed plugins and marketplaces', over: true }, { name: 'memory', description: 'View and manage what Claude remembers', over: true },
    { name: 'permissions', description: 'View and edit permission rules', over: true }, { name: 'output-style', description: 'Change response formatting style', over: true, bare: true },
    { name: 'browse-slash-commands', description: 'Browse slash commands' }]);
  const agent = AGENT.concat([{ name: 'output-style', description: "The program's own" }]);
  const all = C.slashItems(agent, page, '', how);
  assert.deepEqual(all.filter((c) => c.section === 'Customize').map((c) => [c.label, c.note || '']), [['Plugins', ''], ['Slash commands', ''], ['Hooks', ''],
    ['Memory', 'What Claude remembers'], ['Output styles', 'Response format'], ['Permissions', '']]);
  assert.equal(all.some((c) => c.section === 'Slash Commands' && c.name === 'output-style' && !c.page), true, "the program's /output-style is listed under Slash Commands beside Customize's Output styles, as the panel lists it");
  const typed = C.slashItems(agent, page, 'output-style', how);
  assert.deepEqual([typed[0].section, typed[0].name, typed[0].page], ['Slash Commands', 'output-style', false], "the program's, typed in full, first");
  const styles = typed.find((c) => c.label === 'Output styles');
  assert.deepEqual([styles.section, styles.label, styles.name, styles.page], ['Customize', 'Output styles', 'output-style', true], 'found by its command and opening the dialog the page opens for it');
  assert.equal(C.slashItems(agent, page, 'slash', how)[0].label, 'Slash commands', 'found by its name');
});

/* ---------- the Slash commands dialog ---------- */

const SKILLS = [
  { name: 'agent-work-plan:maintain', displayName: 'agent-work-plan:maintain', description: 'Keep the plan up to date', source: 'plugin', tokens: 196, state: 'on', lockedBy: 'plugin', advertised: true },
  { name: 'review', displayName: 'review', description: 'Review the diff', source: 'project', tokens: 812, state: 'name-only', advertised: true },
  { name: 'notes', displayName: 'notes', description: 'Write notes', source: 'user', tokens: 12, state: 'off', advertised: false },
  { name: 'draft-writer', displayName: 'draft', description: 'Draft a text', source: 'user', tokens: 40, state: 'on', advertised: true },
];
const COMMANDS = [{ name: 'review', description: 'Review the current diff' }, { name: 'compact', description: 'Free up context by summarizing the conversation' },
  { name: 'agent-work-plan:maintain', description: '(agent-work-plan) Keep the plan up to date' }, { name: 'draft', description: 'Draft a text' }];

test('a command stands for the skill of its plugin-prefixed name, else of its name, else the one shown by its name, as the panel pairs them', () => {
  assert.equal(SD.skillOf({ name: 'review' }, SKILLS).name, 'review');
  assert.equal(SD.skillOf({ name: 'maintain', aliases: ['agent-work-plan:maintain'] }, SKILLS).name, 'agent-work-plan:maintain', 'by a name with its plugin');
  assert.equal(SD.skillOf({ name: 'draft' }, SKILLS).name, 'draft-writer', 'by the name it is shown by');
  assert.equal(SD.skillOf({ name: 'notes' }, SKILLS), null, 'only a skill listed for Claude');
  const twins = [{ name: 'a', displayName: 'same', advertised: true }, { name: 'b', displayName: 'same', advertised: true }];
  assert.equal(SD.skillOf({ name: 'same' }, twins), null, 'none where two answer');
  assert.equal(SD.skillOf({ name: 'compact' }, SKILLS), null);
});

test('the rows go by name: the commands with their skills, and the skills no command stands for; the words typed narrow them', () => {
  const rows = SD.dialogRows(COMMANDS, SKILLS, '');
  assert.deepEqual(rows.map((r) => [r.kind, r.kind === 'command' ? r.command.name : r.name, r.skill ? r.skill.name : null]), [
    ['command', 'agent-work-plan:maintain', 'agent-work-plan:maintain'], ['command', 'compact', null], ['command', 'draft', 'draft-writer'],
    ['skill', '/notes', 'notes'], ['command', 'review', 'review']]);
  const names = (q, skills = SKILLS) => SD.dialogRows(COMMANDS, skills, q).map((r) => (r.kind === 'command' ? `/${r.command.name}` : r.name));
  assert.deepEqual(names('REV'), ['/review'], 'case aside');
  assert.deepEqual(names('/rev'), ['/review'], 'a slash typed first is left out');
  assert.deepEqual(names('summarizing'), ['/compact'], 'by the description');
  assert.deepEqual(names('user'), ['/notes'], "a skill of its own by its source; a command's skill does not make the command found by it");
  assert.deepEqual(names('zzz'), []);
  assert.deepEqual(names('', null), ['/agent-work-plan:maintain', '/compact', '/draft', '/review'], 'the commands alone while the skills are not read');
  const twins = [{ name: 'x:same', displayName: 'same', advertised: false }, { name: 'y:same', displayName: 'same', advertised: false }];
  assert.deepEqual(SD.dialogRows([], twins, '').map((r) => r.name), ['/x:same', '/y:same'], 'two shown by one name, each by its own');
  assert.deepEqual(SD.stateChoices(), [{ state: 'on', label: 'On', note: 'Listed for Claude, and yours to invoke' },
    { state: 'name-only', label: 'Name only', note: 'Listed for Claude by name only, without its description' },
    { state: 'user-invocable-only', label: 'User only', note: 'Yours to invoke; Claude does not see it' },
    { state: 'off', label: 'Off', note: 'Hidden from Claude and from the command list' }], "the Skills dialog's states and words");
});

/* A document just large enough for the dialog, as claude-dialogs-fx.test.js makes one. */
function makeDocument() {
  const docListeners = { capture: {}, bubble: {} };
  class Node {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.childNodes = [];
      this.parentNode = null;
      this.attrs = {};
      this.listeners = {};
      this.className = '';
      this.title = '';
      this.disabled = false;
      this.value = '';
      this.style = {};
      this.scrollTop = 0;
      this._text = '';
      const self = this;
      this.classList = {
        contains: (c) => self.className.split(/\s+/).includes(c),
        add: (c) => { if (!self.classList.contains(c)) self.className = `${self.className} ${c}`.trim(); },
      };
    }
    get textContent() { return this.tagName === '#TEXT' ? this._text : this._text + this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this._text = String(v); }
    append(...nodes) { for (const n of nodes) { const c = typeof n === 'string' ? doc.createTextNode(n) : n; if (c.parentNode) c.remove(); c.parentNode = this; this.childNodes.push(c); } }
    remove() { if (!this.parentNode) return; const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    insertBefore(n, ref) { if (n.parentNode) n.remove(); const i = this.childNodes.indexOf(ref); n.parentNode = this; this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, n); return n; }
    replaceChildren(...nodes) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = ''; this.append(...nodes); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    focus() { doc.activeElement = this; }
    contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
    closest(sel) { for (let x = this; x; x = x.parentNode) if (x.classList && x.classList.contains(sel.slice(1))) return x; return null; }
    all(test, out = []) { for (const c of this.childNodes) { if (test(c)) out.push(c); c.all(test, out); } return out; }
    querySelectorAll(sel) { return this.all((n) => n.classList && n.classList.contains(sel.slice(1))); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    fire(type, extra = {}) {
      const ev = Object.assign({ type, target: this, stopped: false, defaultPrevented: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.defaultPrevented = true; } }, extra);
      for (const fn of docListeners.capture[type] || []) fn(ev);
      for (let n = this; n && !ev.stopped; n = n.parentNode) for (const fn of n.listeners[type] || []) fn(ev);
      if (!ev.stopped) for (const fn of docListeners.bubble[type] || []) fn(ev);
      return ev;
    }
  }
  const doc = {
    createElement: (t) => new Node(t),
    createElementNS: (ns, t) => new Node(t),
    createTextNode: (t) => { const n = new Node('#text'); n._text = String(t); return n; },
    addEventListener: (k, fn, capture) => { const m = capture ? docListeners.capture : docListeners.bubble; (m[k] = m[k] || []).push(fn); },
    removeEventListener: (k, fn, capture) => { const m = capture ? docListeners.capture : docListeners.bubble; m[k] = (m[k] || []).filter((x) => x !== fn); },
    activeElement: null,
  };
  doc.body = new Node('body');
  return doc;
}
function dialog() {
  const doc = makeDocument();
  global.document = doc;
  const heard = [];
  global.window = { addEventListener: (k, fn) => { if (k === 'message') heard.push(fn); }, innerWidth: 800, innerHeight: 600 };
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const posted = [];
  const picked = [];
  const calls = [];
  const typedAsked = [];
  const d = SD.create({ el, icon, post: (m) => posted.push(m), commands: (typed) => { typedAsked.push(typed); return COMMANDS; }, pick: (c) => picked.push(c.name),
    before: () => calls.push('before'), after: () => calls.push('after') });
  const say = (m) => { for (const fn of heard) fn({ data: m }); };
  const box = () => doc.body.querySelector('.cl-dialog-box');
  const texts = (cls) => (box() ? box().querySelectorAll(`.${cls}`).map((n) => n.textContent) : []);
  return { doc, d, posted, picked, calls, typedAsked, say, box, texts };
}

test('the dialog lists the commands while it reads the skills, then each skill command with its source, size and state', () => {
  const t = dialog();
  t.d.open();
  assert.deepEqual(t.calls, ['before'], "the page's other boxes close first");
  assert.equal(t.box().getAttribute('aria-label'), 'Slash commands');
  assert.equal(t.box().querySelector('.cl-dialog-title').textContent, 'Slash commands');
  const filter = t.box().querySelector('.cl-search');
  assert.deepEqual([filter.placeholder, t.doc.activeElement === filter], ['Filter commands…', true]);
  const ask = t.posted.find((m) => m.type === 'claudeDialog');
  assert.deepEqual([ask.kind, ask.seq >= SD.SEQ_FROM], ['skills', true], "the skills, under a seq of the dialog's own");
  assert.deepEqual(t.texts('cl-skill-name'), ['/agent-work-plan:maintain', '/compact', '/draft', '/review'], 'the commands at once');
  assert.deepEqual(t.texts('cl-help'), ['Loading skills…']);
  t.say({ type: 'claudeDialog', kind: 'skills', seq: 1, state: 'ready', data: { skills: [] } });
  assert.deepEqual(t.texts('cl-help'), ['Loading skills…'], "an answer to the Skills dialog's own seq is not this dialog's");
  t.say({ type: 'claudeDialog', kind: 'skills', seq: ask.seq, state: 'ready', data: { skills: SKILLS } });
  assert.deepEqual(t.texts('cl-help'), []);
  assert.deepEqual(t.texts('cl-skill-name'), ['/agent-work-plan:maintain', '/compact', '/draft', '/notes', '/review']);
  assert.deepEqual(t.texts('cl-skill-source'), ['plugin · ~200 tokens', 'user · ~40 tokens', 'user · < 20 tokens', 'project · ~810 tokens']);
  assert.deepEqual(t.texts('cl-skill-state'), ['On · locked', 'On', 'Off', 'Name only'], 'a skill its plugin manages is locked, as Claude Code words it');
  const locked = t.box().querySelector('.cl-skill-state');
  assert.equal(locked.title, 'On, locked. Managed with its plugin', 'and why');
});

test("a skill's state is changed from its menu, as in the Skills dialog, and what the host reads back is shown", () => {
  const t = dialog();
  t.d.open();
  const seq = t.posted[0].seq;
  t.say({ type: 'claudeDialog', kind: 'skills', seq, state: 'ready', data: { skills: SKILLS } });
  const row = (name) => t.box().querySelectorAll('.cl-skill').find((n) => n.querySelector('.cl-skill-name').textContent === name);
  row('/review').querySelector('.cl-skill-state').fire('click');
  const items = t.box().querySelectorAll('.cl-menu-item');
  assert.deepEqual(items.map((n) => n.querySelector('.cl-menu-label').textContent), ['On', 'Name only', 'User only', 'Off']);
  assert.deepEqual(items.map((n) => n.getAttribute('aria-checked')), ['false', 'true', 'false', 'false']);
  items[0].fire('click');
  const op = t.posted.find((m) => m.type === 'claudeOp');
  assert.deepEqual([op.kind, op.name, op.state, op.seq > seq], ['skill', 'review', 'on', true]);
  assert.ok(t.texts('cl-skill-state').includes('Saving…'));
  t.say({ type: 'claudeOpDone', seq: 3, kind: 'skill', ok: true, data: { skills: [] } });
  assert.ok(t.texts('cl-skill-state').includes('Saving…'), "another part's answer leaves it saving");
  t.say({ type: 'claudeOpDone', seq: op.seq, kind: 'skill', ok: true, data: { skills: SKILLS.map((s) => (s.name === 'review' ? { ...s, state: 'on' } : s)) } });
  assert.deepEqual(t.texts('cl-skill-state'), ['On · locked', 'On', 'Off', 'On']);
  assert.deepEqual(t.texts('cl-done'), ['/review: On']);
  row('/review').querySelector('.cl-skill-state').fire('click');
  t.box().querySelectorAll('.cl-menu-item')[3].fire('click');
  const again = t.posted.filter((m) => m.type === 'claudeOp').pop();
  t.say({ type: 'claudeOpDone', seq: again.seq, kind: 'skill', ok: false, error: { message: 'Claude Code refused the edit\nmore' } });
  assert.deepEqual(t.texts('cl-done'), ['The change may not be saved: Claude Code refused the edit'], 'a change that failed says why');
  assert.deepEqual(t.posted.pop(), { type: 'claudeDialog', kind: 'skills', seq, again: true, start: false }, 'and the skills are read again, from a program that runs');
});

test('the words typed narrow the list, and say when nothing matches; a failed read says why, and no skills here lists the commands alone', () => {
  const t = dialog();
  t.d.open();
  const seq = t.posted[0].seq;
  const filter = t.box().querySelector('.cl-search');
  filter.value = 'comp';
  filter.fire('input');
  assert.deepEqual(t.texts('cl-skill-name'), ['/compact']);
  assert.equal(t.typedAsked.pop(), true, 'with words typed the page gives the commands shown only for words too');
  filter.value = 'nothing like it';
  filter.fire('input');
  assert.deepEqual(t.texts('cl-dialog-message'), ['No matching commands']);
  t.say({ type: 'claudeDialog', kind: 'skills', seq, state: 'ready', data: { error: 'Claude Code is not running.' }, error: 'Claude Code is not running.' });
  const failed = t.box().querySelector('.cl-done');
  assert.deepEqual([failed.textContent, failed.getAttribute('role')], ['Claude Code is not running.', 'alert']);
  const u = dialog();
  u.d.open();
  u.say({ type: 'claudeDialog', kind: 'skills', seq: u.posted[0].seq, state: 'ready', data: null, error: 'Claude Code does not give this here.' });
  assert.deepEqual([u.texts('cl-done'), u.texts('cl-help'), u.texts('cl-skill-name').length], [[], [], 4], 'where the program gives no skills, the commands show alone, with no error');
});

test('picking a command closes the dialog and takes it as the menu does; Esc and a click beside the box close it', () => {
  const t = dialog();
  t.d.open();
  t.box().querySelectorAll('.cl-skill-words').find((n) => n.textContent.startsWith('/compact')).fire('click');
  assert.deepEqual([t.picked, t.calls, t.d.isOpen(), t.box()], [['compact'], ['before', 'after'], false, null]);
  t.d.open();
  const esc = t.box().fire('keydown', { key: 'Escape' });
  assert.deepEqual([esc.defaultPrevented, esc.stopped, t.d.isOpen()], [true, true, false], 'Esc closes it before the page would stop the turn with it');
  t.d.open();
  const cover = t.doc.body.querySelector('.cl-cover');
  cover.fire('mousedown');
  assert.equal(t.d.isOpen(), false);
  assert.equal(t.picked.length, 1, 'only the pick picks');
});

test("/help and Customize's Slash commands open the dialog, which lists the Slash Commands section; a command picked is taken as the menu takes it", () => {
  assert.match(PAGE_JS, /const SD = AGENT === 'Claude Code' && window\.ClaudeSlashDialog \? window\.ClaudeSlashDialog\.create\(\{ el, icon, post: \(m\) => api\.postMessage\(m\),\n\s*commands: \(typed\) => slashSection\(typed\), pick: \(it\) => setTimeout\(\(\) => pickSlash\(it\), 0\), after: \(\) => input\.focus\(\),\n\s*before: \(\) => \{ closeMenu\(\); if \(CL && CL\.dialogOpen\(\)\) CL\.closeDialog\(\); \} \}\) : null;/);
  assert.match(PAGE_JS, /list\.push\(\{ name: 'help', description: '', menuDescription: 'Browse slash commands', menuId: 'help-alias', sortPriority: 0, icon: 'question', filterOnly: true, over: true,\n\s*run: \(\) => \{ if \(SD\) \{ SD\.open\(\); return; \} input\.value = '\/';/);
  assert.match(PAGE_JS, /if \(SD\) list\.push\(\{ name: 'browse-slash-commands', description: 'Browse slash commands', icon: 'list-flat', run: \(\) => SD\.open\(\) \}\);/);
  assert.match(PAGE_JS, /const slashSection = \(typed\) => C\.slashItems\(commands, pageCommands\(\)\.map\(\(c\) => \(typed && c\.filterOnly \? \{ \.\.\.c, filterOnly: false \} : c\)\), '', \{ agentName: AGENT \}\)\n\s*\.filter\(\(c\) => c\.section === 'Slash Commands' && !\(c\.page && c\.name === 'help'\)\);/);
  assert.match(PAGE_JS, /function pickSlash\(it\) \{\n\s*if \(!it \|\| typeof it\.name !== 'string'\) return;\n\s*if \(it\.page && typeof it\.run === 'function' && \(typeof it\.toggle === 'boolean' \|\| !X\.takesWords\(it\.name, hostCommands\)\)\) \{ it\.run\(\); return; \}\n\s*const lead = `\/\$\{it\.name\} `;/);
  assert.ok(pageAt('claude-extras.js') > 0 && pageAt('claude-slash-dialog.js') > pageAt('claude-extras.js') && pageAt('chat.js') > pageAt('claude-slash-dialog.js'),
    'the page loads the dialog after the words it borrows (claude-extras.js) and before chat.js');
  /* What slashSection gives, from the menu's own layout. */
  const page = [{ name: 'help', description: 'Browse slash commands', filterOnly: true, over: true }, { name: 'workflows', description: 'View running workflows', filterOnly: true, over: true },
    { name: 'fork', description: 'Continue this session in a copy of it' }, ULTRACODE, { name: 'browse-slash-commands', description: 'Browse slash commands' }];
  const section = (typed) => C.slashItems(AGENT, page.map((c) => (typed && c.filterOnly ? { ...c, filterOnly: false } : c)), '', how)
    .filter((c) => c.section === 'Slash Commands' && !(c.page && c.name === 'help')).map((c) => c.name);
  assert.deepEqual(section(false), ['compact', 'config', 'fork', 'hooks', 'status', 'update-config']);
  assert.deepEqual(section(true), ['compact', 'config', 'fork', 'hooks', 'status', 'update-config', 'workflows'], '/workflows once words are typed, never /help, nor the switches and actions');
});

test('/workflows opens the agent map as /tasks does, in place of the program\'s, also when nothing runs', () => {
  assert.match(PAGE_JS, /list\.push\(\{ name: 'workflows', description: 'View running workflows', icon: 'run-all', filterOnly: true, over: true,\n\s*run: \(\) => openAfterPick\(openMap\) \}\);/);
  assert.match(PAGE_JS, /openTasks: \(\) => openAfterPick\(openMap\),/, 'the same as /tasks');
  const page = [{ name: 'workflows', description: 'View running workflows', filterOnly: true, over: true, run() {} }];
  const shown = C.slashItems([{ name: 'workflows', description: "The program's" }], page, 'workflows', how);
  assert.deepEqual(shown.map((c) => [c.name, c.page]), [['workflows', true]], "the page's, not sent to the program");
  assert.deepEqual(C.slashEnter({ items: shown, index: -1, query: 'workflows', fills: true }), { pick: 0 }, '/workflows and Enter runs it here');
});

test("Bookmarks under Session, MCP servers under Customize and the Account section's Account and usage, in their places and words, as on Claude Code's panel", () => {
  const page = PAGE.concat([{ name: 'rewind', description: 'Go back to before one of your messages', over: true }, { name: 'bookmarks', description: 'Show your bookmarked responses beside the session', over: true },
    { name: 'mcp', description: 'Configure Model Context Protocol servers', over: true }, { name: 'plugin', description: 'List installed plugins and marketplaces', over: true },
    { name: 'usage', description: 'View account info and usage', over: true, bare: true }]);
  const agent = AGENT.concat([{ name: 'mcp', description: "The program's" }, { name: 'usage', description: "The program's" }]);
  const all = C.slashItems(agent, page, '', how);
  const of = (section) => all.filter((c) => c.section === section).map((c) => [c.label, c.note || '']);
  assert.deepEqual(of('Session'), [['Rewind', 'Code and conversation'], ['Bookmarks', 'Saved responses'], ['Export session', 'Copy or save as text']]);
  assert.deepEqual(of('Customize').slice(0, 2), [['MCP servers', 'Connected tools'], ['Plugins', '']]);
  assert.deepEqual(of('Account'), [['Account and usage', '']]);
  assert.deepEqual(all.map((c) => c.section).filter((s, i, a) => a.indexOf(s) === i), ['Context', 'Session', 'Model', 'Customize', 'Settings', 'Account', 'Slash Commands', 'Support'],
    'Account between Settings and the slash commands');
  assert.deepEqual(all.filter((c) => c.section === 'Slash Commands' && ['mcp', 'usage', 'bookmarks'].includes(c.name)).map((c) => [c.name, c.page]), [['mcp', false], ['usage', false]],
    "the program's /mcp and /usage under Slash Commands beside the actions, as the panel lists them; no /bookmarks, which the program does not list");
  assert.match(PAGE_JS, /own\(\{ name: 'bookmarks', description: 'Show your bookmarked responses beside the session', icon: 'bookmark', over: true,\n\s*run: \(\) => openAfterPick\(\(\) => \{ if \(!outlineOpen\) toggleOutline\(\); \}\) \}\);/,
    'Bookmarks opens the list of your messages and bookmarks, as the header\'s Bookmarks does');
  assert.match(PAGE_JS, /if \(hostCommands\.some\(\(c\) => c\.name === 'status'\)\) \{\n\s*own\(\{ name: 'mcp', description: 'Configure Model Context Protocol servers', icon: 'server', over: true, run: \(\) => \{ if \(CL\) CL\.openMcp\(\); \} \}\);/,
    'MCP servers opens the MCP servers dialog, a page of the Status dialog, while the host offers it');
  /* On an OpenCode page /mcp, /permissions and /instructions become the MCP servers, Permissions and Instructions rows
     under Customize, described in OpenCode's words (src/host/opencode-store.js); /skills stays a slash command, as on a
     Claude Code page. */
  const ocPage = [{ name: 'mcp', description: 'List and add MCP servers' }, { name: 'permissions', description: 'View and remove saved permission rules' },
    { name: 'instructions', description: 'Edit AGENTS.md files' }, { name: 'skills', description: 'List available skills' }];
  const oc = C.slashItems([], ocPage, '', { agentName: 'OpenCode' });
  assert.deepEqual(oc.map((c) => [c.section, c.name, c.action ? c.label : '', c.note || '']), [['Customize', 'mcp', 'MCP servers', 'Configured servers'], ['Customize', 'instructions', 'Instructions', 'AGENTS.md files'],
    ['Customize', 'permissions', 'Permissions', ''], ['Slash Commands', 'skills', '', '']], 'the three rows sit under Customize, MCP servers with a note on what it lists, and /skills under Slash Commands');
  assert.deepEqual(C.slashItems([], ocPage, 'mcp', { agentName: 'OpenCode' }).map((c) => c.label), ['MCP servers'], '/mcp finds it');
  assert.deepEqual(C.slashItems([], ocPage, 'saved permission', { agentName: 'OpenCode' }).map((c) => c.label), ['Permissions'], 'found by the words of its own');
});

test('/resume and /continue find Resume session and open it when typed in full, as on Claude Code\'s panel; so do the other names of the page\'s commands', () => {
  const resume = { name: 'history', description: 'Open another conversation of this folder', aliases: ['resume', 'continue'], run() {} };
  const rewind = { name: 'rewind', description: 'Go back to before one of your messages', aliases: ['checkpoint', 'undo'], over: true, run() {} };
  const page = PAGE.filter((c) => c.name !== 'history').concat([resume, rewind]);
  for (const q of ['resume', 'continue', 'CONTINUE']) {
    const items = C.slashItems(AGENT, page, q, how);
    const at = items.findIndex((c) => c.label === 'Resume session');
    assert.ok(at >= 0, `/${q} lists Resume session`);
    assert.deepEqual(C.slashEnter({ items, index: -1, query: q, fills: true }), { pick: at }, `/${q} and Enter opens it`);
  }
  /* The command's own other names are for typing in full: the menu does not find Rewind by them, as the panel's action
     has none, and /undo sent opens it (chat.js bareOver). */
  const undo = C.slashItems(AGENT, page, 'undo', how);
  assert.equal(undo.some((c) => c.name === 'rewind'), false, "Rewind is not found by the command's other names");
  assert.deepEqual(C.slashEnter({ items: undo, index: -1, query: 'undo', fills: true }), { send: true });
  assert.match(PAGE_JS, /list\.find\(\(c\) => c && Array\.isArray\(c\.aliases\) && c\.aliases\.includes\(m\[1\]\)\)/, '/undo sent opens Rewind');
  const contin = C.slashItems(AGENT, page, 'contin', how);
  assert.equal(C.slashLit(contin, 'contin', how), true, 'part of a name lights the first row, a good match');
  assert.deepEqual(C.slashEnter({ items: contin, index: 0, query: 'contin', fills: true }), { pick: 0 }, 'and Enter takes it, as on the panel');
  assert.deepEqual(C.slashEnter({ items: C.filterCommands([{ name: 'compact', aliases: ['squash'] }], 'squash'), index: 0, query: 'squash', fills: true }), { send: true },
    "an agent's command goes as typed");
  assert.match(PAGE_JS, /const resume = list\.find\(\(c\) => c\.name === 'history'\);\n\s*if \(resume && !resume\.aliases\) resume\.aliases = \['resume', 'continue'\];/, "a Claude Code page's Resume session has them");
});

test("Open Claude in Terminal is Customize's last row, found by /terminal, once the host offers the page's terminal command; none before", () => {
  const sandbox = { name: 'sandbox', description: "Show the sandbox's mode", over: true };
  const terminal = { name: 'terminal', description: 'Open a new Claude instance in the Terminal', over: true };
  const custom = (page) => C.slashItems(AGENT, PAGE.concat(page), '', how).filter((c) => c.section === 'Customize').map((c) => c.label);
  assert.deepEqual(custom([sandbox]), ['Hooks', 'Sandbox'], 'no row while nothing runs it');
  assert.deepEqual(custom([sandbox, terminal]), ['Hooks', 'Sandbox', 'Open Claude in Terminal']);
  assert.deepEqual(C.slashItems(AGENT, PAGE.concat([terminal]), 'terminal', how).map((c) => [c.section, c.label, c.name]), [['Customize', 'Open Claude in Terminal', 'terminal']]);
});

test('a box that closes on a click elsewhere opens after the click that ends a pick with the mouse, and at once for the keyboard', () => {
  assert.match(PAGE_JS, /e\.preventDefault\(\);\n\s*awaitClick\(\);\n\s*accept\(Number\(row\.dataset\.index\)\);/);
  const src = PAGE_JS.match(/\n {2}(let clickToCome = null;\n[\s\S]*?function openAfterPick\(open\) \{\n[\s\S]*?\n {2}\})/)[1];
  const run = (byMouse) => {
    const listeners = [];
    const timers = [];
    const opened = [];
    const fake = { addEventListener: (type, fn, o) => listeners.push({ type, fn, o }) };
    // eslint-disable-next-line no-new-func
    const f = new Function('document', 'setTimeout', `${src}\nreturn { awaitClick, openAfterPick };`)(fake, (fn, ms) => timers.push({ fn, ms }));
    if (byMouse) f.awaitClick();
    f.openAfterPick(() => opened.push('open'));
    return { listeners, timers, opened };
  };
  assert.deepEqual(run(false).opened, ['open'], 'the keyboard opens it at once');
  const m = run(true);
  assert.deepEqual([m.opened, m.listeners.map((l) => [l.type, l.o])], [[], [['click', { capture: true, once: true }]]], 'the mouse waits for the click');
  m.listeners[0].fn();
  const after = m.timers.find((t) => t.ms === 0);
  after.fn();
  m.timers.find((t) => t.ms === 1000).fn();
  assert.deepEqual(m.opened, ['open'], 'once, after the click has gone through the page; at the latest a second on, when no click comes');
});

/* ---------- /feedback and /bug while reports are turned off ---------- */

function extras(conv) {
  const vscode = createFakeVscode();
  const c = createFakeConversation();
  Object.assign(c, { engine: 'claude', id: 'conv-1', cwd: '/w', readSessionChanges: async () => ({ files: [] }), options: () => [{ id: 'mode', value: 'default' }] }, conv);
  const posted = [];
  const x = HX.createClaudeExtras({ vscode, conversation: c, engine: () => null, post: (m) => posted.push(m), passesWords: true });
  return { vscode, x, of: (type) => posted.filter((m) => m.type === type) };
}

test("with reports turned off, /feedback and /bug stay in the menu and picking one shows a notification, also where the organization refuses feedback", async () => {
  const OFF = "Feedback is turned off by your organization's policy or this environment's settings.";
  const off = extras({ feedback: () => ({ offered: false, turnedOff: true, offNotice: OFF, savesLocally: true }), submitFeedback: async () => ({}) });
  assert.deepEqual(off.x.pageCommands().find((c) => c.name === 'feedback'),
    { name: 'feedback', description: 'Send feedback to Anthropic or report a bug', icon: 'feedback', over: true, args: true });
  assert.equal(off.x.pageCommands().filter((c) => c.name === 'bug').length, 1, '/bug a row of its own');
  assert.equal(off.x.runs('bug'), true);
  assert.equal(off.x.run('bug', 'the diff is empty'), true);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual([off.vscode.rec.infos, off.of('claudeOpenDialog')], [[OFF], []], 'the notice, and no feedback box');
  const box = { offered: true, savesLocally: true, title: 'Feedback', button: 'Save report' };
  const on = extras({ feedback: () => box, submitFeedback: async () => ({}) });
  on.x.run('feedback', '');
  assert.deepEqual([on.of('claudeOpenDialog').pop(), on.vscode.rec.infos], [{ type: 'claudeOpenDialog', kind: 'feedback', report: '', feedback: box }, []], 'while reports are taken the box opens as before');
  const older = extras({ feedback: () => ({ offered: false, offNotice: OFF }), submitFeedback: async () => ({}) });
  assert.equal(older.x.runs('feedback'), true, 'listed for a program that says nothing of reports (one older than feedback_mode) too');
  older.x.run('feedback', '');
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual([older.vscode.rec.infos, older.of('claudeOpenDialog')], [[OFF], []], 'which says so when picked');
  const early = extras({ feedback: () => null, submitFeedback: async () => ({}) });
  early.x.run('feedback', 'words');
  assert.deepEqual(early.of('claudeOpenDialog').pop(), { type: 'claudeOpenDialog', kind: 'feedback', report: 'words', feedback: null },
    'before the program has answered, the box opens, as the panel opens its dialog then');
  const org = extras({ feedback: () => ({ offered: false, turnedOff: true, productDisabled: true, offNotice: OFF }), submitFeedback: async () => ({}) });
  assert.deepEqual(org.x.pageCommands().filter((c) => c.name === 'feedback' || c.name === 'bug').map((c) => [c.name, c.slashOnly === true, c.filterOnly === true]),
    [['feedback', true, false], ['bug', false, true]],
    'once a turn said the organization refuses feedback, /feedback is listed as a slash command alone (the panel takes Report a problem out) and /bug as before');
  org.x.run('feedback', '');
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual([org.vscode.rec.infos, org.of('claudeOpenDialog')], [[OFF], []], 'picking /feedback shows the turned-off notice and opens no dialog');
});
