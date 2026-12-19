// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The command menu the / button opens on a Claude Code or OpenCode page (media/claude-command-filter.js), as the Claude
 * Code panel's new look opens it from its button: a Filter commands… field at the top of the menu that takes the
 * keyboard and filters the list, the box left as it was; with nothing typed no Slash commands section and no row lit,
 * a slash typed first brings that section, words light the first row; Up and Down move the light, Enter and Tab take
 * the lit row, Esc closes the menu. The page's wiring (chat.js) and the look (claude-command-filter.css) are read from
 * their files.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const CF = require('../../media/claude-command-filter.js');
const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(MEDIA, 'claude-command-filter.css'), 'utf8');
const { at } = require('./page-order');

/* A few elements, as much of the DOM as create() uses. */
function fakeDoc() {
  const doc = { activeElement: null, created: [] };
  const make = (tag) => {
    const attrs = new Map();
    const listeners = {};
    const el = {
      tagName: tag.toUpperCase(), children: [], parentNode: null, dataset: {}, id: '', value: '', className: '',
      classList: { contains: (c) => String(el.className).split(/\s+/).includes(c) },
      setAttribute: (k, v) => attrs.set(k, String(v)), getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
      removeAttribute: (k) => attrs.delete(k), hasAttribute: (k) => attrs.has(k),
      addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
      fire: (type, e = {}) => { for (const fn of listeners[type] || []) fn({ target: el, preventDefault() { this.prevented = true; }, ...e }); },
      replaceChildren: (...kids) => { for (const k of el.children) k.parentNode = null; el.children = kids; for (const k of kids) { if (k.parentNode && k.parentNode !== el) k.parentNode.children = k.parentNode.children.filter((x) => x !== k); k.parentNode = el; } },
      contains: (x) => x === el || el.children.some((k) => k.contains && k.contains(x)),
      querySelector: (sel) => {
        const want = sel.split('.').filter(Boolean);
        const walk = (n) => { for (const k of n.children) { if (want.every((c) => k.classList.contains(c))) return k; const d = k.children ? walk(k) : null; if (d) return d; } return null; };
        return walk(el);
      },
      focus: () => { doc.activeElement = el; },
    };
    doc.created.push(el);
    return el;
  };
  doc.createElement = make;
  return doc;
}
const row = (doc, cls) => { const r = doc.createElement('div'); r.className = cls; return r; };

test('the words of the field: the slash typed first and the spaces round them are left out of the query', () => {
  assert.deepEqual(CF.typed(''), { query: '', slash: false });
  assert.deepEqual(CF.typed('co'), { query: 'co', slash: false });
  assert.deepEqual(CF.typed('/co'), { query: 'co', slash: true });
  assert.deepEqual(CF.typed('/'), { query: '', slash: true });
  assert.deepEqual(CF.typed('  co  '), { query: 'co', slash: false });
  assert.deepEqual(CF.typed(null), { query: '', slash: false });
});

test('with nothing typed the field keeps every section but Slash commands; a slash typed first brings it', () => {
  const items = [{ name: 'attach', section: 'Context', page: true }, { name: 'compact', section: 'Slash Commands' },
    { name: 'help', section: 'Slash Commands', page: true }, { name: 'status', section: 'Support', page: true }];
  assert.deepEqual(CF.listed(items, CF.typed('')).map((x) => x.name), ['attach', 'status']);
  assert.deepEqual(CF.listed(items, CF.typed('/')).map((x) => x.name), ['attach', 'compact', 'help', 'status']);
  /* Words without a slash in front keep the Slash commands section's matches but not the page's /help. */
  assert.deepEqual(CF.listed(items, CF.typed('co')).map((x) => x.name), ['attach', 'compact', 'status']);
  assert.deepEqual(CF.listed(items, CF.typed('/he')).map((x) => x.name), ['attach', 'compact', 'help', 'status']);
  assert.deepEqual(CF.listed(null, CF.typed('')), []);
});

test('no row is lit until a word is typed; then the first is', () => {
  assert.equal(CF.firstLit(CF.typed('')), -1);
  assert.equal(CF.firstLit(CF.typed('/')), -1);
  assert.equal(CF.firstLit(CF.typed('co')), 0);
  assert.equal(CF.firstLit(CF.typed('/co')), 0);
});

test('the keys of the field', () => {
  const k = (key, more = {}) => ({ key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...more });
  const s = { count: 5, index: -1, empty: true };
  assert.equal(CF.keyAction(k('ArrowDown'), s), 'down');
  assert.equal(CF.keyAction(k('ArrowUp'), s), 'up');
  assert.equal(CF.keyAction(k('ArrowDown'), { ...s, count: 0 }), '', 'with no rows the caret keeps the key');
  assert.equal(CF.keyAction(k('Enter'), s), 'stay', 'Enter with no row lit does nothing');
  assert.equal(CF.keyAction(k('Tab'), s), 'stay', 'Tab with no row lit keeps the focus in the field');
  assert.equal(CF.keyAction(k('Enter'), { ...s, index: 2 }), 'pick');
  assert.equal(CF.keyAction(k('Tab'), { ...s, index: 0 }), 'tab');
  assert.equal(CF.keyAction(k('Tab', { shiftKey: true }), { ...s, index: 0 }), '', 'Shift+Tab moves the focus on');
  assert.equal(CF.keyAction(k('Enter', { ctrlKey: true }), { ...s, index: 0 }), '');
  assert.equal(CF.keyAction(k('Escape'), s), 'close');
  assert.equal(CF.keyAction(k('ArrowLeft'), s), 'effort', 'with the field empty Left and Right go to the Effort row');
  assert.equal(CF.keyAction(k('ArrowRight'), { ...s, empty: false }), '', 'with words typed they move the caret');
  assert.equal(CF.keyAction(k('a'), s), '');
  assert.equal(CF.keyAction(k('Enter', { isComposing: true }), { ...s, index: 0 }), '', 'a key that ends a composition is the input method\'s');
});

test('the field and the list in the menu: open, drawn, closed', () => {
  const doc = fakeDoc();
  const menu = doc.createElement('div');
  menu.setAttribute('role', 'listbox');
  const button = doc.createElement('button');
  const box = doc.createElement('textarea');
  let words = 0, left = 0;
  const keys = [];
  const queued = [];
  const flush = () => { while (queued.length) queued.shift()(); };
  const f = CF.create({ doc, menu, button, box, later: (fn) => queued.push(fn), words: () => { words += 1; }, keys: (e) => keys.push(e.key), leave: () => { left += 1; } });
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  assert.equal(f.field.placeholder, 'Filter commands…');
  assert.equal(f.field.getAttribute('role'), 'combobox');
  assert.equal(f.field.getAttribute('aria-autocomplete'), 'list');
  assert.equal(f.field.getAttribute('aria-controls'), f.list.id);
  assert.equal(f.list.getAttribute('role'), 'listbox');

  f.open();
  assert.ok(f.isOpen());
  assert.deepEqual(menu.children, [f.field, f.list], 'the field over the list');
  assert.ok('filter' in menu.dataset);
  assert.equal(menu.getAttribute('role'), null, 'the list is the listbox, not the menu round the field');
  assert.equal(button.getAttribute('aria-expanded'), 'true');
  assert.equal(f.field.value, '');

  f.focus();
  assert.equal(doc.activeElement, f.field);
  f.field.value = 'co';
  f.field.fire('input');
  f.field.fire('keydown', { key: 'ArrowDown' });
  assert.equal(words, 1);
  assert.deepEqual(keys, ['ArrowDown']);

  /* The lit row is the field's active descendant; with nothing matching, the line that says so, which is no option. */
  const a = row(doc, 'menu-item'), b = row(doc, 'menu-item active'), head = row(doc, 'model-group-label');
  f.fill([head, a, b]);
  assert.deepEqual(f.list.children, [head, a, b]);
  assert.equal(f.field.getAttribute('aria-activedescendant'), b.id);
  assert.match(b.id, /-option-1$/);
  assert.equal(head.id, '');
  const none = row(doc, 'menu-empty');
  f.fill([none]);
  assert.equal(f.field.getAttribute('aria-activedescendant'), none.id, 'words that match nothing: the line that says so');
  assert.doesNotMatch(none.id, /-option-/);
  f.fill([row(doc, 'menu-item')]);
  assert.equal(f.field.getAttribute('aria-activedescendant'), null);
  assert.equal(f.field.parentNode, menu, 'the field is not moved when the rows are drawn again, so it keeps the focus');

  /* A press in the menu but on the field leaves the keyboard in the field. */
  let pressed = false;
  menu.fire('mousedown', { target: a, preventDefault: () => { pressed = true; } });
  assert.ok(pressed);
  pressed = false;
  menu.fire('mousedown', { target: f.field, preventDefault: () => { pressed = true; } });
  assert.ok(!pressed);

  /* The focus gone from the field closes the menu once it has gone, not while the field still has it. */
  f.field.fire('blur');
  flush();
  assert.equal(left, 0, 'the field still has the focus');
  doc.activeElement = null;
  f.field.fire('blur');
  flush();
  assert.equal(left, 1);

  /* Closed with the keyboard in the field, the keyboard goes back to the box; closed from elsewhere, it stays there. */
  f.focus();
  f.closed();
  assert.equal(doc.activeElement, box, 'the keyboard goes back to the box');
  f.open();
  doc.activeElement = button;
  f.closed();
  assert.equal(doc.activeElement, button, 'the focus already elsewhere stays there');
  assert.ok(!f.isOpen());
  assert.ok(!('filter' in menu.dataset));
  assert.equal(menu.getAttribute('role'), 'listbox');
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  assert.equal(f.field.value, '');
  f.field.fire('input');
  assert.equal(words, 1, 'a closed field says nothing');
  doc.activeElement = null;
  f.field.fire('blur');
  flush();
  assert.equal(left, 1, 'nor does its blur once the menu is closed');
});

test('the / button opens the filtered menu on a Claude Code or OpenCode page and leaves the box as it is', () => {
  assert.match(PAGE, /CF = AGENT !== 'Codex' && NEW_LOOK && window\.ClaudeCommandFilter \? window\.ClaudeCommandFilter\.create\(/);
  const click = PAGE.slice(PAGE.indexOf("slashBtn.addEventListener('click'"), PAGE.indexOf("slashBtn.addEventListener('click'") + 900);
  assert.match(click, /if \(menu && menu\.filter\) \{ closeMenu\(\); return; \}/, 'pressed again it closes the menu');
  assert.match(click, /if \(CF && !input\.value\.startsWith\('\/'\)\) \{\s*CF\.open\(\);\s*filterMenu\(\);\s*CF\.focus\(\);\s*return;\s*\}/,
    'it opens the menu with the field without typing a slash into the box');
  assert.ok(click.indexOf('CF.open()') < click.indexOf("input.value = '/'"), 'the box gets a slash only on a page without the field');
});

test('the filtered menu takes its rows from the field, not the box, and draws them in the list under the field', () => {
  const fm = PAGE.slice(PAGE.indexOf('  function filterMenu() {'), PAGE.indexOf('  function filterKeys(e) {'));
  assert.match(fm, /ClaudeCommandFilter\.typed\(CF\.value\(\)\)/);
  assert.match(fm, /ClaudeCommandFilter\.listed\(slashCommands\(t\.query, input\.value, t\.slash === true\), t\)/);
  assert.match(fm, /token: \{ start: 0, end: 0, query: t\.query \}, filter: CF \}/, 'a row taken goes in front of the box\'s words');
  assert.match(PAGE, /function updateMenu\(\) \{\n {4}\/\*[^*]*\*\/\n {4}if \(menu && menu\.filter\) \{ filterMenu\(\); return; \}/);
  assert.match(PAGE, /const pane = menu\.filter \? menu\.filter\.list : menuEl;\n {4}if \(pane === menuEl\) menuEl\.replaceChildren\(\.\.\.rows\);\n {4}else menu\.filter\.fill\(rows\);/);
  assert.match(PAGE, /if \(!menu\.filter && 'filter' in menuEl\.dataset && CF\) CF\.closed\(\);/, 'another list drawn in its place puts the field away');
  assert.match(PAGE, /if \(top < pane\.scrollTop\) pane\.scrollTop = Math\.max\(0, top\);/, 'the list scrolls the lit row into view, not the menu round it');
  assert.match(PAGE, /const was = menu;\n {4}menu = null;\n(?: {4}slashAsked = false;\n)? {4}clearTimeout\(fileTimer\);\n {4}\/\*[^*]*\*\/\n {4}if \(was && was\.filter\) was\.filter\.closed\(\);\n {4}\/\*[^*]*\*\/\n {4}if \(!menuEl\.hidden\) menuEl\.hidden = true;\n {4}menuEl\.replaceChildren\(\);/,
    'closing the menu gives the keyboard back to the box before the field is taken away');
  assert.match(PAGE, /input\.addEventListener\('blur', \(\) => \{ if \(!\(menu && menu\.filter\)\) closeMenu\(\); \}\);/, 'the box losing the focus to the field leaves the menu open');
  assert.match(PAGE, /if \(document\.activeElement === input \|\| \(menu && menu\.filter\)\) updateMenu\(\);/, 'the commands said again redraw the filtered menu too');
});

test('the keys of the field move the light, take the lit row and close the menu, the keyboard going back to the box', () => {
  const fk = PAGE.slice(PAGE.indexOf('  function filterKeys(e) {'), PAGE.indexOf("  slashBtn.addEventListener('click'"));
  assert.match(fk, /if \(act === 'close'\) \{ closeMenu\(\); return; \}/);
  assert.match(fk, /e\.preventDefault\(\);\n {4}e\.stopPropagation\(\);/, 'Esc closes the menu without stopping the turn');
  assert.match(fk, /menu\.index = menu\.index < 0 \? \(act === 'down' \? 0 : n - 1\)/, 'with no row lit Down lights the first and Up the last');
  assert.match(fk, /pickByTab = act === 'tab';\n {4}accept\(menu\.index\);\n {2}\}/);
  assert.match(fk, /stepEffortByKey\(e, takeEffort\)/, 'Left and Right move the Effort row\'s level while the field is empty');
  assert.match(PAGE, /box: input,\n/, 'the field gives the keyboard back to the message box');
});

test('the field and its list are drawn as the panel\'s new look draws them', () => {
  const rule = (sel) => {
    const i = CSS.indexOf(`${sel} {`);
    assert.ok(i >= 0, `a rule for ${sel}`);
    return CSS.slice(i, CSS.indexOf('}', i));
  };
  const field = rule('body:not([data-agent="Codex"]) #menu[data-filter] > .menu-filter');
  for (const d of ['padding: 8px var(--keyline, 12px);', 'border-bottom: 1px solid var(--at-hairline);', 'background: transparent;', 'color: var(--cc-menu-strong);',
    'font: inherit;', 'line-height: calc(1em + 5px);', 'border-radius: 0;', 'margin: 0;']) assert.ok(field.includes(d), d);
  assert.ok(rule('body:not([data-agent="Codex"]) #menu[data-filter] > .menu-filter:is(:focus, :focus-visible)').includes('border-bottom-color: var(--cc-control-border);'));
  assert.ok(rule('body:not([data-agent="Codex"]) #menu[data-filter] > .menu-filter::placeholder').includes('color: var(--cc-menu-quiet);'));
  const hc = rule('body.vscode-high-contrast:not([data-agent="Codex"]) #menu[data-filter] > .menu-filter');
  for (const d of ['margin: var(--inset, 5px) var(--inset, 5px) 4px;', 'padding: 4px 6px;', 'border: 1px solid var(--at-hairline-strong);', 'border-radius: 6px;']) assert.ok(hc.includes(d), d);
  assert.ok(rule('body.vscode-high-contrast:not([data-agent="Codex"]) #menu[data-filter] > .menu-filter:focus:not([aria-activedescendant*="-option-"])').includes('border-color: var(--at-accent);'));
  const list = rule('body:not([data-agent="Codex"]) #menu[data-kind="slash"][data-filter] > .menu-list');
  assert.ok(list.includes('overflow-y: auto;') && list.includes('padding: 4px 0 var(--inset, 5px);'));
  assert.ok(list.includes('background: inherit;'), 'the list has the menu\'s background, the colour its end fades are drawn in');
  /* The fades at the ends of the list (claude-menu-look.css) are on the list under the field, which is what scrolls.
     On the menu, its column would shrink them and pull the field up past its top. */
  const look = fs.readFileSync(path.join(MEDIA, 'claude-menu-look.css'), 'utf8');
  const fades = look.split('}').filter((r) => /position: sticky;/.test(r) && /animation-timeline: scroll\(nearest\);/.test(r));
  assert.equal(fades.length, 1, 'one rule draws the fades');
  const sels = fades[0].slice(0, fades[0].indexOf('{')).split(',').map((s) => s.trim().replace(/^[^#]*/, ''));
  for (const end of ['::before', '::after']) {
    assert.ok(sels.includes(`#menu[data-kind="slash"]:not([data-filter])${end}`), `the / list's own ${end} fade, only while the menu has no field`);
    assert.ok(sels.includes(`#menu[data-kind="slash"][data-filter] > .menu-list${end}`), `the ${end} fade on the list under the field`);
    assert.equal(sels.includes(`#menu[data-kind="slash"]${end}`), false, `no ${end} fade on the menu itself while it holds the field`);
  }
  const box = rule('body:not([data-agent="Codex"]) #menu[data-kind="slash"][data-filter]');
  assert.ok(box.includes('overflow: hidden;') && box.includes('padding: 0;') && box.includes('flex-direction: column;'));
  const pressed = rule('body:not([data-agent="Codex"]) #tools #slashBtn[aria-expanded="true"]');
  assert.ok(pressed.includes('background: var(--cc-ghost-hover);') && pressed.includes('box-shadow: inset 0 0 0 1px var(--cc-fill-border);'));
  assert.doesNotMatch(CSS, /body\[data-agent="Codex"\]/, 'a Codex page keeps its own');
});

test('the page loads the field before chat.js and its look after the sheets whose rules it replaces', () => {
  assert.ok(at('claude-command-filter.js') >= 0 && at('claude-command-filter.js') < at('chat.js'));
  for (const before of ['chat.css', 'claude-command-rows.css', 'claude-command-sections.css', 'claude-composer-footer.css', 'claude-menu-look.css']) {
    assert.ok(at(before) >= 0 && at(before) < at('claude-command-filter.css'), `${before} before claude-command-filter.css`);
  }
});
