// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode page's /help opens the Slash commands dialog a Claude Code page's /help opens
 * (media/claude-slash-dialog.js), made by chat.js with the same parts and `skills: false`: it lists the commands of
 * the menu's Slash Commands section, OpenCode's own among them, asks the host for no skills and says nothing of
 * loading them. The page's own code is run here: the statement that makes the dialog (SD), the one that gives it its
 * commands (slashSection) and the page's /help, each as chat.js has it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const DIALOG = require('../../media/claude-slash-dialog.js');
const chatText = require('./page-text');

const PAGE = chatText.script();
/* The text of chat.js from `from` up to the end of the first `to` after it, or '' where `from` is not in it. */
function slice(from, to) {
  const i = PAGE.indexOf(from);
  if (i < 0) return '';
  const j = PAGE.indexOf(to, i);
  return j < 0 ? '' : PAGE.slice(i, j + to.length);
}
const SD_SOURCE = slice('const SD = ', ': null;');
const SECTION_SOURCE = slice('const slashSection = ', '));\n');
/* The block of the page's OpenCode commands (pageCommands), and its /help in it. */
const BLOCK = (() => {
  const i = PAGE.indexOf("    if (CAPS.has('acpCommands')) {\n      if (!modelSel.hidden && !modelSel.disabled && effortNow()) {");
  return i < 0 ? '' : PAGE.slice(i, PAGE.indexOf('\n    }\n', i));
})();
const HELP_SOURCE = (() => {
  const i = BLOCK.indexOf("own({ name: 'help'");
  const j = i < 0 ? -1 : BLOCK.indexOf('} });', i);
  return j < 0 ? '' : BLOCK.slice(i, j + '} });'.length);
})();

/* OpenCode's own commands, and the page's commands on an OpenCode page as pageCommands gives them. */
const OPENCODE = Object.freeze([{ name: 'compact', description: 'Compact the session' }, { name: 'init', description: 'Write AGENTS.md' },
  { name: 'review', description: 'Review changes' }]);
const OWN = Object.freeze([
  { name: 'effort', description: 'Set how hard the model tries', icon: 'dashboard' },
  { name: 'bookmarks', description: 'Show your bookmarked responses beside the session', icon: 'bookmark' },
  { name: 'mention', description: 'Add a file from this project to your message', icon: 'mention' },
  { name: 'help', description: 'Browse slash commands', icon: 'question', filterOnly: true },
  { name: 'rewind', description: 'Go back to before one of your messages', icon: 'discard', aliases: ['checkpoint', 'undo'] },
]);

/* A document just large enough for the dialog, as claude-command-menu.test.js makes one. */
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

/* The page of agent `agent`, as far as the dialog goes: its dialog made by chat.js's own statement, the commands it
   lists by chat.js's slashSection, and an OpenCode page's /help as chat.js defines it. */
function page(agent) {
  const doc = makeDocument();
  global.document = doc;
  const heard = [];
  const win = { ClaudeSlashDialog: DIALOG, addEventListener: (k, fn) => { if (k === 'message') heard.push(fn); }, innerWidth: 800, innerHeight: 600 };
  global.window = win;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const posted = [];
  const calls = [];
  const picked = [];
  const input = { value: '', focus: () => calls.push('focus'), setSelectionRange: () => {} };
  /* The page's look and the abilities its host gives it: an OpenCode or Antigravity page's are those of an ACP program. */
  const LOOK = agent === 'Codex' ? 'codex' : 'panel';
  const CAPS = new Set(agent === 'OpenCode' || agent === 'Antigravity' ? ['acpRequests', 'acpCommands'] : []);
  const slashSection = new Function('C', 'commands', 'pageCommands', 'AGENT', 'LOOK', `${SECTION_SOURCE}\nreturn slashSection;`)(C, OPENCODE, () => OWN, agent, LOOK);
  const SD = new Function('AGENT', 'CAPS', 'window', 'el', 'icon', 'api', 'slashSection', 'pickSlash', 'input', 'closeMenu', 'CL', `${SD_SOURCE}\nreturn SD;`)(
    agent, CAPS, win, el, icon, { postMessage: (m) => posted.push(m) }, slashSection, (it) => picked.push(it.name), input, () => calls.push('closeMenu'), null);
  let help = null;
  if (HELP_SOURCE) new Function('own', 'SD', 'input', 'updateMenu', HELP_SOURCE)((c) => { help = c; }, SD, input, () => calls.push('updateMenu'));
  const say = (m) => { for (const fn of heard) fn({ data: m }); };
  const box = () => doc.body.querySelector('.cl-slash-box');
  const texts = (cls) => (box() ? box().querySelectorAll(`.${cls}`).map((n) => n.textContent) : []);
  return { doc, SD, help, input, posted, calls, picked, say, box, texts };
}

test("chat.js's statements for the dialog, its commands and an OpenCode page's /help are where this check reads them", () => {
  assert.ok(SD_SOURCE, 'const SD');
  assert.ok(SECTION_SOURCE, 'const slashSection');
  assert.ok(HELP_SOURCE, "the OpenCode page's /help");
});

test("an OpenCode page's /help opens the Slash commands dialog with the commands of the menu's Slash Commands section, OpenCode's among them", () => {
  const t = page('OpenCode');
  assert.ok(t.SD, 'an OpenCode page makes the dialog');
  t.help.run();
  assert.ok(t.SD.isOpen(), '/help opens it');
  assert.deepEqual([t.input.value, t.calls], ['', ['closeMenu']], "in place of the / menu, which the page's other boxes close for");
  assert.deepEqual([t.box().getAttribute('aria-label'), t.box().querySelector('.cl-dialog-title').textContent], ['Slash commands', 'Slash commands']);
  assert.equal(t.doc.activeElement, t.box().querySelector('.cl-search'), 'the focus in its filter box');
  assert.deepEqual(t.texts('cl-skill-name'), ['/compact', '/effort', '/init', '/review'],
    "OpenCode's commands and the page's that the menu lists under Slash Commands; not /help, nor the menu's actions (Bookmarks, Mention, Rewind)");
  const filter = t.box().querySelector('.cl-search');
  filter.value = 'help';
  filter.fire('input');
  assert.deepEqual(t.texts('cl-dialog-message'), ['No matching commands'], 'never /help itself, words typed or not');
});

test("on an OpenCode page the dialog asks the host for no skills, says nothing of loading them and leaves their answers alone", () => {
  const t = page('OpenCode');
  t.help.run();
  assert.ok(t.SD && t.SD.isOpen(), 'the dialog is open');
  assert.deepEqual(t.posted, [], 'nothing asked of the host');
  assert.deepEqual(t.texts('cl-help'), [], 'no Loading skills…');
  t.say({ type: 'claudeDialog', kind: 'skills', seq: DIALOG.SEQ_FROM + 1, state: 'ready', data: { skills: [{ name: 'review', source: 'user', state: 'on' }, { name: 'notes', source: 'user', state: 'on' }] } });
  assert.deepEqual([t.texts('cl-skill-name'), t.texts('cl-skill-state'), t.texts('cl-skill-source')], [['/compact', '/effort', '/init', '/review'], [], []],
    'a skills answer that reaches the page lists no skill and no state');
});

test('a command picked there is taken as the menu takes it, once the dialog has closed and the focus is back in the box', async () => {
  const t = page('OpenCode');
  t.help.run();
  t.box().querySelectorAll('.cl-skill-words').find((n) => n.textContent.startsWith('/compact')).fire('click');
  assert.deepEqual([t.SD.isOpen(), t.box(), t.calls], [false, null, ['closeMenu', 'focus']]);
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(t.picked, ['compact']);
});

test("an OpenCode page's dialog is made of the same parts as a Claude Code page's, with no skills; a Claude Code page's still asks for them and a Codex page has none", () => {
  /* The fields of the dialog made where `cond` holds. */
  const branch = (cond) => {
    const at = SD_SOURCE.indexOf(`${cond} && window.ClaudeSlashDialog ? window.ClaudeSlashDialog.create({`);
    const m = at < 0 ? null : /\{([\s\S]*?)\}\)\s*(?:\/\*[\s\S]*?\*\/\s*)?:/.exec(SD_SOURCE.slice(SD_SOURCE.indexOf('create({', at) + 'create('.length));
    return m ? m[1].replace(/\s+/g, ' ').trim() : '';
  };
  assert.ok(branch("AGENT === 'Claude Code'"), "a Claude Code page's");
  assert.equal(branch("CAPS.has('acpCommands')"), `${branch("AGENT === 'Claude Code'")}, skills: false`, "an ACP program's page's, an OpenCode one's");
  const claude = page('Claude Code');
  claude.SD.open();
  assert.deepEqual(claude.posted.map((m) => [m.type, m.kind, m.start]), [['claudeDialog', 'skills', false]]);
  assert.deepEqual(claude.texts('cl-help'), ['Loading skills…']);
  assert.equal(page('Codex').SD, null);
});

test("an Antigravity page's /help opens the same dialog, asking the host for no skills", () => {
  const t = page('Antigravity');
  assert.ok(t.SD, 'an Antigravity page makes the dialog');
  t.help.run();
  assert.ok(t.SD.isOpen(), '/help opens it');
  assert.deepEqual(t.posted, [], 'nothing asked of the host');
  assert.deepEqual(t.texts('cl-skill-name'), ['/compact', '/effort', '/init', '/review'], "the agent's commands and the page's that the menu lists under Slash Commands");
});
