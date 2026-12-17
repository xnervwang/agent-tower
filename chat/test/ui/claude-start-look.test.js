// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Three parts of a Claude Code page before anything is sent, as the Claude Code panel's new look draws its own: the
 * line under the empty page's wordmark in the quiet ink (media/claude-empty-page.css), the two lines of the box over the
 * context ring wrapped as the panel's box wraps its words, the second .03 lighter in a dark theme
 * (media/claude-composer-footer.css), and the sign-in page's heading drawn as Claude Code's wordmark
 * (media/claude-signin.js, media/claude-signin.css). An OpenCode page shares the first two; a Codex page keeps its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Claude = require('../../media/claude-signin.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const EMPTY = read('media', 'claude-empty-page.css');
const CHAT = read('media', 'chat.css');
const LOOK = read('media', 'claude-look.css');
const FOOTER = read('media', 'claude-composer-footer.css');
const SIGNIN = read('media', 'claude-signin.css');
const SIGNIN_JS = read('media', 'claude-signin.js');

const quote = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of the rules whose selector is exactly `sel` in `css`, outside any @media, comments taken out, as a
   map of property to value. */
function decls(css, sel) {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '');
  const found = [...bare.matchAll(new RegExp(`(?:^|\\n|\\})\\s*${quote(sel)}\\s*\\{([^}]*)\\}`, 'g'))].map((m) => m[1]);
  assert.ok(found.length, `a rule for ${sel}`);
  const out = {};
  for (const body of found) {
    for (const part of body.split(';')) {
      const m = /^\s*([-\w]+)\s*:\s*([\s\S]+?)\s*$/.exec(part);
      if (m) out[m[1]] = m[2].replace(/\s+/g, ' ');
    }
  }
  return out;
}
const NOT_CODEX = 'body:not([data-agent="Codex"])';

test("the line under the empty page's wordmark is in the empty page's quiet ink, on a Claude Code and an OpenCode page", () => {
  assert.equal(decls(EMPTY, `${NOT_CODEX} #welcome .welcome-words > p`).color, 'var(--welcome-quiet)');
  /* The ink the panel works out for its tip: the primary ink a fifth of the way into the page, held to a lightness of
     at most .72, a third of the way into the faint light over a middling dark page; near .5 in a light theme; the
     description colour in a high contrast theme. */
  const dark = decls(CHAT, '#welcome');
  assert.equal(dark['--welcome-ink'], 'oklab(from var(--vscode-foreground) max(l, clamp(0, (l - .45) * 1000, .79)) a b)');
  assert.equal(dark['--welcome-faded'], 'color-mix(in oklab, var(--welcome-ink) 80%, var(--page-bg))');
  assert.equal(dark['--welcome-lift'], 'oklch(from var(--page-bg) 1 0 0 / calc(clamp(0, (l - .245) * 8, .3) * clamp(0, (.6 - l) * 20, 1)))');
  assert.equal(dark['--welcome-quiet'], 'rgb(from color-mix(in srgb, oklab(from var(--welcome-faded) min(l, .72) a b / 1) 67%, var(--welcome-lift)) r g b / 1)');
  const light = decls(CHAT, 'body.vscode-light #welcome');
  assert.equal(light['--welcome-ink'], 'oklab(from var(--vscode-foreground) min(l, max(.5, (l - .73) * 1000)) a b)');
  assert.equal(light['--welcome-quiet'], 'oklab(from var(--welcome-faded) clamp(.49, l, .51) a b / 1)');
  assert.equal(decls(CHAT, 'body.vscode-high-contrast #welcome, body.vscode-high-contrast-light #welcome')['--welcome-quiet'], 'var(--vscode-descriptionForeground)');
  /* Before, the line took #welcome's muted colour, which a Codex page still gives its own line. */
  assert.equal(decls(CHAT, '#welcome').color, 'var(--muted)');
  const inked = [...EMPTY.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /color: var\(--welcome-quiet\)/.test(m[2])).map((m) => m[1].trim());
  assert.deepEqual(inked, [`${NOT_CODEX} #welcome .welcome-words > p`], 'the one rule that gives the line its ink leaves a Codex page out');
});

test("the box over the context ring wraps its lines as the panel's box does, before \"auto-compact.\" rather than at its hyphen", () => {
  assert.equal(decls(FOOTER, `${NOT_CODEX} #ctxBox > .ctx-remaining`)['text-wrap-style'], 'pretty');
  /* Both lines of the box are .ctx-remaining, the first and the one under it; the box is still the panel's 286px with
     5px by 10px around the words, the first line at 12/13 of the chat's size with a line 1.4 times it. */
  assert.equal(decls(FOOTER, `${NOT_CODEX} #ctxBox.ctx-brief`).width, 'min(286px, 100%)');
  assert.equal(decls(FOOTER, `${NOT_CODEX} #ctxBox`).padding, '5px 10px');
  assert.equal(decls(FOOTER, `${NOT_CODEX} #ctxBox > .ctx-remaining:first-child`)['font-size'], 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)');
  assert.equal(decls(FOOTER, `${NOT_CODEX} #ctxBox > .ctx-remaining:first-child`)['line-height'], '1.4');
});

test('the line under it is the quiet ink .03 lighter in a dark theme, the quiet ink in a light one and the text colour in a high contrast one', () => {
  const click = `${NOT_CODEX} #ctxBox > .ctx-remaining.ctx-click`;
  assert.equal(decls(FOOTER, click).color, 'var(--cc-quiet, var(--muted))');
  assert.equal(decls(FOOTER, `body.vscode-dark:not([data-agent="Codex"]) #ctxBox > .ctx-remaining.ctx-click`).color, 'oklab(from var(--cc-quiet, var(--muted)) calc(l + 0.03) a b)');
  assert.equal(decls(FOOTER, `body.vscode-high-contrast:not([data-agent="Codex"]) #ctxBox > .ctx-remaining.ctx-click`).color, 'var(--vscode-foreground)');
  assert.doesNotMatch(FOOTER, /body\.vscode-light[^{]*\.ctx-click/, 'a light theme keeps the quiet ink');
  /* The quiet ink is the panel's on a Claude Code and an OpenCode page alike. */
  assert.equal(decls(LOOK, NOT_CODEX)['--cc-quiet'], 'rgb(from color-mix(in srgb, oklab(from var(--cc-faded) min(l, .72) a b / 1) 67%, var(--cc-lift)) r g b / 1)');
  /* A high contrast body has no vscode-dark class, so the dark rule leaves it to its own; both weigh the same and the
     dark one comes after the line's own colour. */
  const at = (s) => FOOTER.indexOf(s);
  assert.ok(at('body.vscode-dark:not([data-agent="Codex"]) #ctxBox > .ctx-remaining.ctx-click {') > at(`${click} {`));
});

/* ---- the sign-in page's heading, on a stand-in DOM ---- */
class El {
  constructor(doc, tag, text) {
    this.doc = doc; this.tagName = String(tag).toUpperCase(); this.children = []; this.parentNode = null;
    this.dataset = {}; this.hidden = false; this.inert = false; this.id = ''; this.attrs = {}; this.listeners = {};
    this.ownText = text == null ? '' : String(text); this.tabIndex = 0; this.type = ''; this.href = ''; this.title = '';
    this.classes = new Set();
    const self = this;
    this.classList = { add: (...c) => c.forEach((x) => self.classes.add(x)), contains: (c) => self.classes.has(c), remove: (c) => self.classes.delete(c) };
  }
  get className() { return [...this.classes].join(' '); }
  set className(v) { this.classes = new Set(String(v).split(/\s+/).filter(Boolean)); }
  set textContent(t) { this.children = []; this.ownText = String(t); }
  get textContent() { return this.ownText + this.children.map((c) => c.textContent).join(''); }
  get childNodes() { return this.children; }
  append(...n) { for (const x of n) { const c = typeof x === 'string' ? new El(this.doc, '#text', x) : x; c.remove(); c.parentNode = this; this.children.push(c); } }
  replaceChildren(...n) { for (const c of [...this.children]) c.remove(); this.append(...n); }
  remove() {
    if (!this.parentNode) return;
    if (this.doc.activeElement && this.contains(this.doc.activeElement)) this.doc.activeElement = this.doc.body;
    this.parentNode.children = this.parentNode.children.filter((x) => x !== this);
    this.parentNode = null;
  }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  setAttribute(k, v) { if (k === 'class') this.className = v; else this.attrs[k] = String(v); }
  getAttribute(k) { return k === 'class' ? this.className : (k in this.attrs ? this.attrs[k] : null); }
  removeAttribute(k) { delete this.attrs[k]; }
  cloneNode(deep) {
    const c = new El(this.doc, this.tagName, this.ownText);
    c.attrs = { ...this.attrs }; c.className = this.className;
    if (deep) for (const k of this.children) c.append(k.cloneNode(true));
    return c;
  }
  focus() { this.doc.activeElement = this; }
  click() { for (const fn of this.listeners.click || []) fn({ preventDefault() {}, stopPropagation() {}, target: this }); }
  all(t, out = []) { if (t(this)) out.push(this); for (const c of this.children) c.all(t, out); return out; }
  find(t) { return this.all(t)[0] || null; }
}
/* A page whose empty page holds the wordmark the host draws (chat-panel.js wordmarkOf), unless `bare`. */
function page({ bare = false } = {}) {
  const doc = { activeElement: null };
  doc.createElement = (tag) => new El(doc, tag);
  doc.createTextNode = (t) => new El(doc, '#text', t);
  doc.body = new El(doc, 'body');
  doc.activeElement = doc.body;
  const welcome = new El(doc, 'div');
  welcome.id = 'welcome';
  const art = new El(doc, 'svg');
  art.className = 'wordmark-graphic';
  art.setAttribute('role', 'img');
  art.setAttribute('aria-label', 'Claude Code');
  art.setAttribute('viewBox', '0 0 172 24');
  const star = new El(doc, 'path');
  star.setAttribute('fill', '#D97757');
  art.append(star, new El(doc, 'path'));
  if (!bare) welcome.append(art);
  doc.body.append(welcome);
  doc.querySelector = (sel) => (sel === '#welcome .wordmark-graphic' ? doc.body.find((n) => n.classList.contains('wordmark-graphic') && welcome.contains(n)) : null);
  const part = Claude.create({ api: { postMessage() {} }, doc });
  const box = doc.body.find((n) => n.id === 'clSignIn');
  const logo = () => box.find((n) => n.classList.contains('signin-logo'));
  return { doc, part, box, logo, art };
}

test("the sign-in page's heading is Claude Code's drawn wordmark, copied from the empty page, hidden from a screen reader, which reads the heading's label", () => {
  const p = page();
  p.part.onMessage({ type: 'claudeSignIn', needed: true });
  const logo = p.logo();
  assert.equal(logo.getAttribute('role'), 'heading');
  assert.equal(logo.getAttribute('aria-level'), '2');
  assert.equal(logo.getAttribute('aria-label'), 'Sign in to Claude Code', 'a screen reader reads the heading as the panel\'s');
  assert.ok(logo.classList.contains('has-wordmark'));
  assert.equal(logo.ownText, '', 'no name in words beside the drawing');
  assert.equal(logo.children.length, 1);
  const mark = logo.children[0];
  assert.equal(mark.className, 'signin-wordmark');
  assert.notEqual(mark, p.art, 'a copy: the empty page keeps its own');
  assert.ok(p.art.parentNode && p.art.parentNode.id === 'welcome');
  assert.equal(mark.getAttribute('aria-hidden'), 'true', 'hidden from a screen reader, which reads the heading\'s label');
  assert.equal(mark.getAttribute('role'), 'img', 'the drawing keeps its own name, as the panel\'s does');
  assert.equal(mark.getAttribute('aria-label'), 'Claude Code');
  assert.equal(mark.getAttribute('viewBox'), '0 0 172 24');
  assert.equal(mark.children.length, 2, 'every path of the drawing');
  assert.equal(mark.children[0].getAttribute('fill'), '#D97757', 'the star in Claude orange');
  /* Drawn again on each step, the heading keeps its one copy and the focus. */
  p.part.onMessage({ type: 'claudeSignInState', state: 'pending' });
  p.part.onMessage({ type: 'claudeSignInState', state: 'idle' });
  assert.equal(p.logo(), logo);
  assert.equal(logo.children.length, 1);
  assert.equal(p.doc.activeElement, logo);
});

test('a page with no wordmark to copy keeps the name in words for a heading; wordmarkInto copies once', () => {
  const p = page({ bare: true });
  p.part.onMessage({ type: 'claudeSignIn', needed: true });
  assert.equal(p.logo().textContent, 'Claude Code');
  assert.ok(!p.logo().classList.contains('has-wordmark'));
  const q = page();
  const h = q.doc.createElement('div');
  h.className = 'signin-logo';
  assert.equal(Claude.wordmarkInto(h, q.doc), true);
  assert.equal(Claude.wordmarkInto(h, q.doc), false);
  assert.equal(h.children.length, 1);
  assert.equal(Claude.wordmarkInto(h, null), false);
  assert.equal(Claude.wordmarkInto(null, q.doc), false);
  assert.match(SIGNIN_JS, /function paint\(\) \{\n {6}wordmarkInto\(logo, doc\);/, 'each paint takes the wordmark if the heading has none yet');
});

test("the heading's wordmark is as the panel's: at the page's text size, 1.5 times it high, at most 11vw, 14px over the step, its letters in the strong ink", () => {
  assert.deepEqual(decls(SIGNIN, '.cl-signin .signin-logo.has-wordmark'), { margin: '0', 'font-size': 'inherit', 'line-height': 'normal' });
  assert.deepEqual(decls(SIGNIN, '.cl-signin .signin-logo > .signin-wordmark'), { display: 'block', width: 'auto', height: 'min(1.5em, 11vw)', 'margin-bottom': '14px' });
  const SHARED = read('media', 'signin-page.css');
  assert.equal(decls(SHARED, '.signin-logo').color, 'var(--signin-ink-strong)', 'the drawing\'s letters are in currentColor');
  assert.match(read('images', 'claude-code-wordmark.svg'), /fill="currentColor"/);
});

test("a Claude Code page's empty page holds the wordmark before the page's scripts run", () => {
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const uri = (p) => ({ fsPath: p });
  const html = ChatPanel.prototype.html.call({ vscode: { Uri: { joinPath: (b, ...q) => uri(path.join(b.fsPath, ...q)) } }, extensionUri: uri(ROOT),
    conversation: { engine: 'claude', cwd: '' } }, { asWebviewUri: (u) => `x://${u.fsPath}`, cspSource: 'x:' }, uri('/none'), uri('/none'), uri('/none'));
  const at = html.indexOf('<svg class="wordmark-graphic"');
  assert.ok(at > html.indexOf('<div id="welcome">') && at >= 0);
  const script = html.search(/<script[^>]*src=/);
  assert.ok(script < 0 || at < script, 'the empty page is in the body ahead of the scripts that build the sign-in page');
});
