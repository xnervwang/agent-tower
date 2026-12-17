// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The card for a long paste, and the × on each card, on a Codex page (media/codex-messages.js, media/codex-messages.css), as
 * Codex's own panel draws them:
 *
 *   - the card over the message box has Codex's pasted-text mark (four corners round two lines), drawn over its
 *     codicon at 24px in its 40px square. Once its file is written, the card turns a shade lighter under the pointer,
 *     as Codex's card does under the button that opens it;
 *   - a message sent with a long paste shows the paste the way Codex's panel shows a pasted file on a message in a
 *     local conversation: as an attached file named by the paste's first words, with no card of its own. It is the
 *     page's usual file chip, and none of the message box's card rules apply to it;
 *   - the × on each card (a paste, a file range or a whole file) lets the pointer through until it shows, as Codex's
 *     does (its remove button ignores the pointer until the card is hovered or focused; on a device that cannot hover
 *     it takes the pointer all the time).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const M = require('../../media/codex-messages');
const ICONS = require(path.join(__dirname, '..', '..', '..', 'test', 'vscode', 'chat', 'lib', 'cx-icons.js'));

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-messages.css'), 'utf8');

/* Every rule of the style sheet, comments left out: { media, selectors, decls }, `media` the condition of the @media
   block it is in ('' for none), `decls` its declarations by property. */
function rules() {
  const body = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const take = (text, media) => {
    const re = /([^{}]+)\{([^{}]*)\}/g;
    let m;
    while ((m = re.exec(text))) {
      const decls = {};
      for (const d of m[2].split(';')) {
        const i = d.indexOf(':');
        if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim();
      }
      out.push({ media, selectors: m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')), decls });
    }
  };
  let rest = body;
  for (const m of body.matchAll(/@media([^{]*)\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/g)) {
    take(m[2], m[1].trim());
    rest = rest.replace(m[0], '');
  }
  take(rest, '');
  return out;
}
/* The declarations of the rules whose selector list holds `sel`, merged in order, in @media `media` ('' for none). */
function decls(sel, media = '') {
  const out = {};
  for (const r of rules()) if (r.media === media && r.selectors.includes(sel)) Object.assign(out, r.decls);
  return out;
}

class FakeEl {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attrs = {};
    this.listeners = {};
    this._cls = [];
    this._text = '';
    this.title = '';
  }
  get className() { return this._cls.join(' '); }
  set className(v) { this._cls = String(v).split(/\s+/).filter(Boolean); }
  get classList() {
    const self = this;
    return { add: (...c) => { for (const x of c) if (!self._cls.includes(x)) self._cls.push(x); }, contains: (c) => self._cls.includes(c),
      remove: (c) => { self._cls = self._cls.filter((x) => x !== c); } };
  }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this._text = String(v); this.children = []; }
  append(...xs) { for (const x of xs) this.children.push(x); }
  replaceChildren(...xs) { this.children = xs; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  all() { return [this, ...this.children.flatMap((c) => c.all())]; }
}
const el = (tag, cls, text) => { const e = new FakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (n) => el('i', `codicon codicon-${n}`);

const CARD = 'body[data-agent="Codex"] #attachments .att-card.att-paste';

test('the paste card over the message box carries Codex\'s pasted-text mark at 24px in its square', () => {
  const posted = [];
  const cm = M.create({ el, icon, api: { postMessage: (m) => posted.push(m) }, input: null, render() {} });
  assert.equal(cm.onPaste({ clipboardData: { getData: () => 'row 1: totals '.repeat(500) }, preventDefault() {} }), true);
  const card = cm.pasteChips()[0];
  assert.equal(card.children[0].className, 'codicon codicon-note', 'the card\'s first child is the codicon the mark is drawn over');
  const mark = decls(`${CARD} > .codicon-note::before`);
  assert.equal(mark.content, "''", 'the codicon\'s own glyph is gone');
  assert.equal(mark.display, 'block');
  assert.equal(mark.width, '24px');
  assert.equal(mark.height, '24px');
  assert.equal(mark['background-color'], 'currentColor', 'in the square\'s grey');
  for (const prop of ['mask', '-webkit-mask']) {
    const got = ICONS.against(ICONS.maskSvg(mark[prop]), 'pastedText');
    assert.ok(got.same, `${prop} is Codex's pasted-text mark: ${JSON.stringify(got)}`);
    assert.match(mark[prop], /\) center \/ 24px 24px no-repeat$/, `${prop} fills the 24px box`);
  }
});

test('once its file is written, the card under the pointer gets a hover shade over its own fill', () => {
  const hover = decls(`${CARD}.opens:hover`);
  assert.match(hover.background || '', /^linear-gradient\(color-mix\(in oklab, var\(--vscode-list-hoverBackground\) 30%, transparent\), color-mix\(in oklab, var\(--vscode-list-hoverBackground\) 30%, transparent\)\),\s+color-mix\(in oklab, var\(--vscode-foreground\) 6%, transparent\)$/,
    'Codex\'s hover shade, 30% of the list\'s hover colour, over the card\'s 6% fill');
  assert.equal(decls(CARD).background, 'color-mix(in oklab, var(--vscode-foreground) 6%, transparent)', 'the shade lies over the card\'s own 6% fill');
});

test('a message sent with a long paste shows the paste as an attached file named by its first words', () => {
  const cm = M.create({ el, icon, api: { postMessage() {} } });
  const asked = [];
  const card = (a) => { asked.push(a); const c = el('span', `att-card att-${a.kind}`); c.append(icon('file'), el('span', 'att-name', a.name)); return c; };
  const att = el('div', 'user-att');
  cm.userAttachments({ att }, [{ kind: 'file', name: 'budgets.py', path: '/w/budgets.py' },
    { kind: 'paste', name: 'row 1: totals row 2: refunds…', path: '/h/scratch/w/t/attachments/u/Pasted text.txt' }, { kind: 'paste', name: '  ', path: '/h/p/Pasted text.txt' }], card);
  assert.deepEqual(asked, [{ kind: 'file', name: 'budgets.py', path: '/w/budgets.py' },
    { kind: 'file', name: 'row 1: totals row 2: refunds…', path: '/h/scratch/w/t/attachments/u/Pasted text.txt' }, { kind: 'file', name: 'Pasted text', path: '/h/p/Pasted text.txt' }],
  'each paste is drawn as the page\'s file chip, named by its first words, or "Pasted text" when it has none');
  const [file, paste, blank] = att.children;
  assert.equal(file.className, 'att-card att-file');
  assert.equal(paste.className, 'att-card att-file cx-sent-paste', 'a file\'s chip, marked as a paste');
  assert.equal(paste.textContent, 'row 1: totals row 2: refunds…', 'its first words alone: no "Pasted text" under them');
  assert.ok(!paste.all().some((e) => e.classList.contains('cx-paste-sub') || e.classList.contains('cx-paste-words')), 'none of the message box card\'s parts');
  assert.equal(blank.textContent, 'Pasted text');
});

test('no rule of the message box\'s paste card reaches the chip of a paste on a message', () => {
  for (const r of rules()) {
    for (const s of r.selectors) {
      assert.ok(!/cx-sent-paste/.test(s), `no rule of its own: ${s}`);
      assert.ok(!(/\.msg\b/.test(s) && /att-paste/.test(s)), `no paste card's rule on a message: ${s}`);
      if (/\.att-card\.att-paste\b/.test(s)) assert.match(s, /#attachments\b/, `a paste card's rule stays in the message box: ${s}`);
    }
  }
});

test('the × on each card lets the pointer through until it shows, and takes the pointer once it shows', () => {
  const cases = [
    { name: 'a paste\'s', base: 'body[data-agent="Codex"] #attachments .att-paste .att-remove',
      shown: [`${CARD}:hover .att-remove`, `${CARD}:focus-within .att-remove`] },
    { name: 'a file range\'s and a whole file\'s', base: 'body[data-agent="Codex"] #attachments .cx-res-remove',
      shown: ['body[data-agent="Codex"] #attachments .att-card.cx-res:hover .cx-res-remove', 'body[data-agent="Codex"] #attachments .cx-res-remove:focus-visible',
        'body[data-agent="Codex"] #attachments .att-card.cx-file-tile:hover .cx-res-remove'] },
  ];
  for (const c of cases) {
    const base = decls(c.base);
    assert.equal(base.opacity, '0', `${c.name} × is hidden`);
    assert.equal(base['pointer-events'], 'none', `${c.name} × lets the pointer through while hidden`);
    for (const s of c.shown) {
      const d = decls(s);
      assert.equal(d.opacity, '1', `${c.name} × shows: ${s}`);
      assert.equal(d['pointer-events'], 'auto', `${c.name} × takes the pointer once it shows: ${s}`);
    }
    const touch = decls(c.base, '(hover: none)');
    assert.equal(touch.opacity, '1', `${c.name} × always shows on a device that cannot hover`);
    assert.equal(touch['pointer-events'], 'auto', `${c.name} × always takes the pointer on a device that cannot hover`);
  }
});
