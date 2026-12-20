// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The box for other words on Claude Code's request card as the Claude Code panel's new look treats it once it has the
 * focus or holds words (media/claude-request-card.js, media/chat.js, media/claude-look.css):
 *   - lit as the card's fourth answer while the focus is in it, none of the three answers lit then; still lit once the
 *     focus leaves it holding words, or for elsewhere on the card; an empty box left for outside the card gives the
 *     light back to the first answer, so that the focus comes back there rather than to the answer lit before
 *   - while it is lit, Enter from the empty message box denies with its words, and the focus comes back to the box
 *   - with words in it and the focus in it, "Enter" at its right, "Enter to send" on a page wider than 35em, its words
 *     kept clear of it; No's "Esc" says "Esc to cancel" while the focus is in it, and Esc there declines the request as
 *     No does with the box empty, which ends the turn, and leaves its words to the message box
 * The page's own code is run on stand-in elements.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const C = require('../../media/composer.js');
const { fakeEl } = require('./codex-fake-page');
const { topLevel } = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const BASE = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(a > 0 && b > a, `the page has ${from.trim().slice(0, 60)}`);
  return PAGE.slice(a, b);
}

/* Every rule of a sheet, including those inside @media and @container blocks, as { selector, decl, at, within } for
   each selector: `at` is the head of the innermost block ('' at the top level) and `within` lists the heads of all
   enclosing blocks, outermost first. */
function everyRule(css) {
  const out = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const blocks = [];
  let depth = 0;
  for (const m of text.matchAll(/([^{}]*)([{}])/g)) {
    const head = m[1].trim();
    if (m[2] === '}') { depth--; if (blocks.length && blocks[blocks.length - 1].depth === depth) blocks.pop(); continue; }
    if (head.startsWith('@')) { blocks.push({ head, depth }); depth++; continue; }
    depth++;
    const within = blocks.map((b) => b.head);
    const at = within.length ? within[within.length - 1] : '';
    const end = text.indexOf('}', m.index + m[0].length);
    const decl = {};
    for (const part of text.slice(m.index + m[0].length, end).split(';')) {
      const i = part.indexOf(':');
      if (i > 0) decl[part.slice(0, i).trim()] = part.slice(i + 1).trim().replace(/\s+/g, ' ');
    }
    for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ selector, decl, at, within });
  }
  return out;
}
const LOOK_RULES = everyRule(LOOK);

test('the helpers: the box lit lights none of the three, keeps its light as the panel keeps it, and Enter and Esc from it', () => {
  const b = (decision, extra = {}) => ({ dataset: { decision }, hidden: false, disabled: false, ...extra });
  const [yes, save, no] = [b('allowOnce'), b('allowSession'), b('deny')];
  assert.equal(RC.REASON, 'reason');
  assert.equal(RC.litAnswer([yes, save, no], RC.REASON), null, 'the box lit: none of the three answers');
  assert.equal(RC.litAnswer([b('allowOnce', { hidden: true }), b('allowSession', { hidden: true }), no], RC.REASON, true), null, 'not No either once all of a change was rejected');
  assert.equal(RC.litAnswer([yes, save, no], 'allowSession'), save, 'an answer lit as before');

  assert.equal(RC.litOnLeaving(RC.REASON, '', false), '', 'an empty box left for outside the card: the first answer again');
  assert.equal(RC.litOnLeaving(RC.REASON, '   ', false), '', 'spaces are no words');
  assert.equal(RC.litOnLeaving(RC.REASON, 'use another folder', false), RC.REASON, 'with words it stays lit');
  assert.equal(RC.litOnLeaving(RC.REASON, '', true), RC.REASON, 'left for elsewhere on the card it stays lit');
  assert.equal(RC.litOnLeaving('allowSession', '', false), 'allowSession', 'an answer lit is not the box');

  const cls = (on) => ({ contains: (c) => on && c === 'primary' });
  const lit = [b('allowOnce', { classList: cls(false) }), b('allowSession', { classList: cls(true) }), b('deny', { classList: cls(false) })];
  assert.equal(RC.enterDecision(lit, RC.REASON, true), 'deny', 'Enter with the box lit denies, with its words');
  assert.equal(RC.enterDecision(lit, RC.REASON, false), '', 'nothing while the box is not open');
  assert.equal(RC.enterDecision(lit, 'allowSession', true), 'allowSession', 'otherwise the highlighted answer');
  assert.equal(RC.enterDecision([], '', true), '');

  assert.equal(RC.escapeWords('', 'use t4'), 'use t4', 'alone in an empty message box');
  assert.equal(RC.escapeWords('draft words', '  use t4 '), 'draft words\nuse t4', 'on a line of their own after a draft');
  assert.equal(RC.escapeWords('draft words', ''), 'draft words', 'no words: the box as it was');
  assert.equal(RC.escapeWords('  ', 'use t4'), 'use t4');
});

/* Something listeners are added to and that fires them, as a document or a window is. */
function target(extra = {}) {
  return {
    listeners: {},
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    fire(type, ev = {}) { for (const fn of (this.listeners[type] || []).slice()) fn({ type, ...ev }); },
    ...extra,
  };
}

/*
 * A Claude Code page with a request card waiting, its own code run on stand-in elements: the card wired as the page
 * wires it (the answer lit following the focus, paintLit) and the page's handling of the focus coming back
 * (focusBack). The card holds a command, the three answers (the first lit), the row of the box for other words and
 * View diff; the page a message box. Focus moves fire focusout and focusin, which bubble to the document.
 */
function page() {
  const doc = target({ activeElement: null, focused: true });
  const view = target();
  const node = (tag, cls = '', parent = null) => {
    const e = fakeEl(tag);
    e.className = cls;
    if (parent) parent.append(e);
    e.toggleAttribute = (k, on) => { if (on) e.attrs[k] = ''; else delete e.attrs[k]; return !!on; };
    e.hasAttribute = (k) => Object.prototype.hasOwnProperty.call(e.attrs, k);
    e.getClientRects = () => (e.isConnected && !e.hidden ? [{}] : []);
    e.focus = () => { if (e.getClientRects().length && !e.disabled) move(e); };
    e.blur = () => { if (doc.activeElement === e) move(null); };
    return e;
  };
  const bubble = (t, type, extra) => {
    const ev = { type, target: t, ...extra };
    for (let x = t; x; x = x.parent) for (const fn of (x.listeners[type] || []).slice()) fn(ev);
    doc.fire(type, ev);
  };
  const move = (to) => {
    const from = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : null;
    if (from === to) return;
    doc.activeElement = to || doc.body;
    if (from) bubble(from, 'focusout', { relatedTarget: to || null });
    if (to) bubble(to, 'focusin', { relatedTarget: from });
  };
  doc.body = node('body');
  doc.body.root = true;
  doc.documentElement = node('html');
  doc.hasFocus = () => doc.focused;
  doc.querySelectorAll = () => [];
  const input = node('textarea', '', doc.body);
  const header = node('button', 'icon-btn', doc.body);
  const entry = { el: node('div', 'permission', doc.body), item: { kind: 'permission', decision: null, requestId: 'req-a1' }, sent: false, choiceKey: '' };
  entry.command = node('div', 'perm-detail', entry.el);
  entry.actions = node('div', 'perm-actions', entry.el);
  entry.decide = ['allowOnce', 'allowSession', 'deny'].map((d, i) => {
    const b = node('button', i === 0 ? 'primary' : '', entry.actions);
    b.dataset.decision = d;
    b.closest = (sel) => (sel === 'button[data-decision]' ? b : null);
    return b;
  });
  entry.denyRow = node('label', 'perm-deny-row', entry.actions);
  entry.denyBox = node('input', 'perm-deny', entry.denyRow);
  entry.denyBox.closest = () => null;
  entry.diffBtn = node('button', 'diff', entry.actions);
  const paintLit = new Function('RC', `${slice('  function paintLit(entry) {', '\n  function setOpen(')}\nreturn paintLit;`)(RC);
  new Function('entry', 'RC', 'NEW_LOOK', 'paintLit', slice("        if (RC && NEW_LOOK) {\n          entry.actions.dataset.lit = '';", "        entry.hint = el('div', 'prompt-hint'"))(entry, RC, true, paintLit);
  paintLit(entry);
  const nodes = new Map([['req-a1', entry]]);
  let now = 1000;
  const back = new Function('document', 'window', 'performance', 'setTimeout', 'input', 'nodes', 'AGENT', 'RC', 'NEW_LOOK',
    `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${slice("  const lastFocus = { place: '', el: null };", "  /* The user's message before (`dir` -1) or after (1)")}\nreturn { focusBack, lastFocus };`)(
    doc, view, { now: () => now }, (fn) => fn(), input, nodes, 'Claude Code', RC, true);
  /* VS Code's focus going to another part of the window, the page's focused element losing it, then the page given it
     back with nothing focused. */
  const away = () => { now += 10; move(null); doc.focused = false; view.fire('blur'); now += 10; doc.focused = true; view.fire('focus', { target: view }); return doc.activeElement; };
  const lit = () => [...entry.decide.filter((b) => b.classList.contains('primary')).map((b) => b.dataset.decision), ...(entry.denyRow.hasAttribute('data-lit') ? ['box'] : [])];
  return { doc, input, header, entry, back, away, lit, paintLit };
}

test('the box lit while the focus is in it, empty or holding words, none of the three answers lit', () => {
  const p = page();
  const { entry } = p;
  assert.deepEqual(p.lit(), ['allowOnce'], 'before the focus has been on the card: Yes');
  entry.decide[1].focus();
  assert.deepEqual(p.lit(), ['allowSession'], 'the second answer with the focus');
  entry.denyBox.focus();
  assert.deepEqual([entry.lit, p.lit()], [RC.REASON, ['box']], 'the focus in the empty box: the box, no answer');
  entry.denyBox.value = 'use another dir';
  entry.decide[2].focus();
  assert.deepEqual(p.lit(), ['deny'], 'from the box to No: No');
  entry.denyBox.focus();
  assert.deepEqual(p.lit(), ['box'], 'back in the box holding words: the box');
  p.input.focus();
  assert.deepEqual(p.lit(), ['box'], 'left holding words for the message box: still the box, as the panel keeps it');
  entry.denyBox.value = '';
  entry.denyBox.focus();
  entry.command.focus();
  assert.deepEqual(p.lit(), ['box'], 'an empty box left for the command on the card: still the box');
  entry.denyBox.focus();
  p.header.focus();
  assert.deepEqual([entry.lit, p.lit()], ['', ['allowOnce']], 'an empty box left for outside the card: Yes again, not the answer lit before');
  entry.item.decision = 'deny';
  entry.denyBox.focus();
  assert.deepEqual(p.lit(), ['allowOnce'], 'an answered request lights nothing new');
});

test('the focus back: Yes once an empty box was left, the box while it holds words or is still lit', () => {
  const p = page();
  const { entry } = p;
  entry.decide[1].focus();
  entry.denyBox.focus();
  assert.equal(p.away(), entry.decide[0], 'the second answer, then the empty box, then away and back: Yes, as on the panel');
  assert.deepEqual(p.lit(), ['allowOnce'], 'Yes was lit from the moment the focus left');

  entry.decide[1].focus();
  assert.equal(p.away(), entry.decide[1], 'from the second answer itself: the second answer, as before');

  entry.denyBox.focus();
  entry.denyBox.value = 'use another dir';
  assert.equal(p.away(), entry.denyBox, 'the box holding words: the box');
  assert.deepEqual(p.lit(), ['box']);

  entry.denyBox.value = '';
  entry.denyBox.focus();
  entry.command.focus();
  assert.equal(p.away(), entry.denyBox, 'the box lit, the focus last on the command: the box, the answer the card has lit');

  p.input.focus();
  assert.equal(p.away(), p.input, 'from the message box: the message box, as before');
});

test('Enter: from the empty message box, with the box lit, a denial with its words; on the card, nothing', () => {
  /* The page takes Enter in the capture phase before the message box: RC.enterDecision. */
  assert.match(PAGE, /const decision = RC\.enterDecision\(entry\.decide, entry\.lit, !entry\.denyBox\.hidden && !entry\.denyBox\.disabled\);\n\s*if \(!decision\) return;\n\s*e\.preventDefault\(\);\n\s*e\.stopPropagation\(\);\n\s*answer\(entry, decision\);\n\s*\}, true\);/);
  const answered = [];
  const answerFirst = new Function('RC', 'NEW_LOOK', 'answer', `${slice('  function answerFirst(entry) {', '\n  function setFolded(')}\nreturn answerFirst;`)(RC, true, (e, d) => answered.push(d));
  const cls = (on) => ({ contains: (c) => on && c === 'primary' });
  const b = (decision, on) => ({ dataset: { decision }, hidden: false, disabled: false, classList: cls(on) });
  const entry = { decide: [b('allowOnce', false), b('allowSession', true), b('deny', false)], lit: RC.REASON };
  assert.equal(answerFirst(entry), false, 'Enter on the card with the box lit gives nothing, as the panel\'s card has no answer there');
  entry.lit = 'allowSession';
  assert.equal(answerFirst(entry), true);
  assert.deepEqual(answered, ['allowSession'], 'otherwise the answer lit');
  /* A denial carries the box's words (answer), unless it is one by Esc. */
  assert.match(PAGE, /const words = opts && opts\.withoutWords \? '' : entry\.denyBox\.value;\n\s*const denies = decision === 'deny' \|\| \(AGENT === 'Codex' && CODEX_DENIALS\.has\(decision\)\);\n\s*const message = denies && !entry\.denyBox\.hidden \? P\.planFeedback\(words, notes\) : '';/);
});

test('Esc in the box on a Claude Code page declines the request as No does with the box empty and leaves its words to the message box', () => {
  const fn = slice('  function escapeFromDeny(entry) {', "\n  /* As in Claude Code's panel, the message box takes the focus back 100 ms");
  const run = (o = {}) => {
    const calls = [];
    const input = { value: o.draft || '', focused: false, sel: null, events: [],
      dispatchEvent(ev) { this.events.push(ev.type); }, focus() { this.focused = true; }, setSelectionRange(a, z) { this.sel = [a, z]; } };
    const no = { dataset: { decision: 'deny', esc: o.esc === undefined ? 'Esc' : o.esc } };
    const entry = { decide: [{ dataset: { decision: 'allowOnce' } }, { dataset: { decision: 'allowSession' } }, no], denyBox: { value: o.words || '' }, item: { decision: o.decided || null }, sent: false };
    global.Event = global.Event || class { constructor(type) { this.type = type; } };
    const escapeFromDeny = new Function('CESC', 'NEW_LOOK', 'C', 'head', 'composerSet', 'input', 'stopTurn', 'answer', `${fn}\nreturn escapeFromDeny;`)(
      o.rc === undefined ? RC : o.rc, true, C, { status: o.status || 'waiting' }, { escapeStops: o.stops === undefined ? true : o.stops }, input,
      () => calls.push('stop'), (e, d, op) => calls.push(`answer ${d}${op && op.withoutWords ? ' without words' : ''}`));
    const took = escapeFromDeny(entry);
    return { took, calls, input, box: entry.denyBox.value };
  };
  const typed = run({ words: 'use t4', draft: 'draft words' });
  assert.deepEqual([typed.took, typed.calls], [true, ['answer deny without words']], 'the request is declined without the words, which ends the turn, rather than the turn stopped');
  assert.deepEqual([typed.input.value, typed.box, typed.input.focused, typed.input.sel, typed.input.events],
    ['draft words\nuse t4', 'use t4', true, [18, 18], ['input']], 'the words go to the message box after its draft, with the focus at their end, the box left as it was');
  const empty = run({});
  assert.deepEqual([empty.took, empty.calls, empty.input.value, empty.input.focused], [true, ['answer deny without words'], '', true], 'an empty box: declined all the same');
  assert.deepEqual(run({ words: 'x', stops: false }).calls, ['answer deny without words'], 'where Esc does not stop the turn, the same');
  for (const [o, why] of [[{ esc: '' }, 'No says nothing of Esc'], [{ rc: null }, 'a Codex page'], [{ decided: 'allowOnce' }, 'an answered request']]) {
    const r = run({ ...o, words: 'kept' });
    assert.deepEqual([r.took, r.calls, r.box], [false, [], 'kept'], `${why}: Esc only leaves the box`);
  }
  assert.match(PAGE, /if \(act === 'leave'\) \{ if \(!escapeFromDeny\(entry\)\) \{ if \(LOOK === 'codex'\) entry\.el\.focus\(\{ preventScroll: true \}\); else input\.focus\(\); \} \}/, 'the box\'s Esc');
  assert.match(PAGE, /if \(no && \(NEW_LOOK \|\| LOOK === 'codex'\)\) no\.dataset\.esc = 'Esc';/,
    "with the new look, a Claude Code card's No and an OpenCode card's Deny say Esc");
});

test('the box\'s rules: "Enter" or "Enter to send" while it has the focus and words, the room they take, its light, and "Esc to cancel"', () => {
  const ROW = 'body:not([data-agent="Codex"]) .permission:not(.settled) .perm-deny-row';
  const one = (selector, at = '') => {
    const r = LOOK_RULES.filter((x) => x.selector === selector && x.at === at);
    assert.equal(r.length, 1, `claude-look.css has one rule for ${selector}${at ? ` in ${at}` : ''}`);
    return r[0].decl;
  };
  assert.equal(Object.assign({}, ...LOOK_RULES.filter((x) => x.selector === ROW && x.at === '').map((x) => x.decl)).position, 'relative', 'the row places the key it writes');
  assert.deepEqual(one(`${ROW} .perm-deny:not(:placeholder-shown)`), { 'padding-right': 'var(--cc-send-room, 3.2em)' }, 'words keep clear of the key, focus or not');
  assert.deepEqual(one(`${ROW}:focus-within:has(> .perm-deny:not(:placeholder-shown))::after`), {
    content: 'var(--cc-send, "Enter") / "Enter to send"', position: 'absolute', right: '7px', bottom: '4px',
    'font-size': 'calc(var(--vscode-chat-font-size, 13px) * .85)', 'line-height': 'calc(var(--vscode-chat-font-size, 13px) + 5px)',
    color: 'var(--cc-quiet)', 'pointer-events': 'none',
  }, 'only with the focus in it and words in it, read by a screen reader as "Enter to send"');
  /* "Enter to send" shows on a page wider than 35em, measured on the box's own width: 35em minus the room between the
     box's text and the page edges. That room is the column's edge on each side (the card is as wide as the message
     box), the card's 1px border, the card's padding (narrower on a page under 400px), and the box's own padding and 1px
     border. */
  assert.equal(Object.assign({}, ...LOOK_RULES.filter((x) => x.selector === ROW && x.at === '').map((x) => x.decl)).container, 'cc-deny / inline-size', 'the box is the size container for its text and its Enter to send hint');
  const merged = (rules, selector, at = '') => Object.assign({}, ...rules.filter((x) => x.selector === selector && x.at === at).map((x) => x.decl));
  const edge = Number(/--chat-edge: (\d+)px;/.exec(fs.readFileSync(path.join(ROOT, 'media', 'claude-row-look.css'), 'utf8'))[1]);
  const cardEdge = parseFloat(merged(everyRule(BASE), '.permission:not(.settled)').border);
  const CARD = 'body[data-agent] .permission:not(.settled)';
  const cardSide = { narrow: parseFloat(merged(LOOK_RULES, CARD).padding.split(' ')[1]), wide: parseFloat(merged(LOOK_RULES, CARD, '@media (min-width: 400px)')['padding-inline']) };
  const row = merged(LOOK_RULES, ROW);
  const rowSides = row.padding.split(' ').map(parseFloat);
  const rowLess = rowSides[1] + rowSides[3] + 2 * parseFloat(row.border);
  assert.deepEqual([edge, cardEdge, cardSide.narrow, cardSide.wide, rowLess], [16, 1, 8, 12, 17], 'the widths between the box\'s text and the page edges');
  for (const [media, side] of [['@media (width < 400px)', cardSide.narrow], ['@media (min-width: 400px)', cardSide.wide]]) {
    const query = `@container cc-deny (width > calc(35em - ${2 * edge + 2 * cardEdge + 2 * side + rowLess}px))`;
    for (const selector of [`${ROW} .perm-deny`, `${ROW}::after`]) {
      const r = LOOK_RULES.filter((x) => x.selector === selector && x.within.join(' / ') === `${media} / ${query}`);
      assert.equal(r.length, 1, `claude-look.css has one rule for ${selector} in ${media} ${query}`);
      assert.deepEqual(r[0].decl, { '--cc-send': '"Enter to send"', '--cc-send-room': '6.5em' }, `${media}: on a page wider than 35em`);
    }
  }
  /* Nothing measures a size container around the log: with one, every change in the space below the log's last row lays
     out every row again. */
  const subject = (sel) => { let x = sel; for (let y = ''; y !== x;) { y = x; x = x.replace(/\([^()]*\)/g, ''); } return /#middle[^\s>+~]*$/.test(x); };
  for (const f of fs.readdirSync(path.join(ROOT, 'media')).filter((n) => n.endsWith('.css'))) {
    const css = fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
    assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /@container middle\b/, `${f} has no @container query on #middle`);
    for (const r of everyRule(css).filter((x) => subject(x.selector))) {
      assert.ok(!['container', 'container-type', 'container-name'].some((k) => k in r.decl), `${f}: ${r.selector} does not make #middle a container`);
    }
  }
  assert.deepEqual(one('body.vscode-high-contrast:not([data-agent="Codex"]) .permission:not(.settled) .perm-deny-row:focus-within:has(> .perm-deny:not(:placeholder-shown))::after'), { color: 'var(--cc-primary)', opacity: '.7' },
    "in a high contrast theme the theme's text colour at .7, its selector as heavy as the one it overrides");
  assert.deepEqual(one('body:not(.vscode-high-contrast):not([data-agent="Codex"]) .permission:not(.settled) .perm-deny-row[data-lit]:not(:focus-within)'), { 'border-color': 'var(--cc-control-border)' }, 'lit, its edge in the control border');
  assert.deepEqual(one('body.vscode-high-contrast:not([data-agent="Codex"]) .permission:not(.settled) .perm-deny-row[data-lit]:not(:focus-within)'), { 'border-color': 'var(--vscode-focusBorder)' }, 'in the focus colour in a high contrast theme');
  assert.deepEqual(one('body:not([data-agent="Codex"]) .permission:not(.settled) .perm-actions:has(> .perm-deny-row:focus-within) > button[data-esc="Esc"]::after'), { content: '"Esc to cancel"' },
    'on a Claude Code or OpenCode page, where the card has the box and Esc in it cancels');
  for (const r of LOOK_RULES.filter((x) => /perm-deny-row/.test(x.selector))) assert.ok(!/^body(?:\.[\w-]+)*(?:\[data-agent="Codex"\]|:not\(\[data-agent="Claude Code"\]\))/.test(r.selector) && r.selector.includes(':not([data-agent="Codex"])'), `${r.selector} leaves a Codex page out`);
});
