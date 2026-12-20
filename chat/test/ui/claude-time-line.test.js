// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Four things of a Claude Code page's rows:
 *   - the time line of a reply's row and of a call's: its parts in one inline box (media/chat.js metaRow, .stamp), in the
 *     stamp's type and 1.5 of it per line, on the baseline of a line of the row's words, 0.7 of its type clear of the
 *     words after it, a reply's first on its first line in any width (media/claude-time-line.css);
 *   - the reply's hover naming the model as its line does (media/chat.js, the figures' title);
 *   - the "plan" of a row of Claude's plan file: a link of its own in the tab order, dotted at rest, its tip on the keys
 *     (media/claude-plan-link.js, media/claude-plan-link.css).
 * The Codex and OpenCode pages keep what they had.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const PL = require('../../media/claude-plan-link.js');
const { at } = require('./page-order');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (name) => fs.readFileSync(path.join(MEDIA, name), 'utf8');
const PAGE = chatText.script();
const LINE = read('claude-time-line.css');
const LINK = read('claude-plan-link.css');

function rules(css) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let m;
  while ((m = re.exec(text))) out.push([m[1].trim(), m[2]]);
  return out;
}
function value(css, sel, prop) {
  const r = rules(css).find(([s]) => s === sel);
  const m = r && new RegExp(`(?:^|;|\\n)\\s*${prop}: ([^;]+);`).exec(r[1]);
  return m ? m[1].trim() : null;
}
const body = (name) => { const from = PAGE.indexOf(`  function ${name}(`); return PAGE.slice(from, PAGE.indexOf('\n  }\n', from)); };

test('metaRow puts the time in a stamp of its own only when asked to on a Claude Code page', () => {
  const src = body('metaRow');
  assert.match(src, /const stampIt = stamped \? hook\('stampedMeta'\) : null;\n\s*if \(stampIt\) return stampIt\(meta, time\);/);
  assert.equal(pageHook({ AGENT: 'OpenCode' })('stampedMeta'), null, 'a Claude Code page alone');
  assert.match(body('stampedMeta'), /const stamp = el\('span', 'stamp'\);\s*stamp\.appendChild\(time\);\s*meta\.appendChild\(stamp\);\s*return \{ meta, time, stamp \};/);
  assert.match(src, /meta\.appendChild\(time\);\s*return \{ meta, time \};/, 'else as before');
  /* A reply's row, a narration's and the calls' rows ask for it; your messages, requests, questions and errors do not. */
  assert.equal((PAGE.match(/metaRow\('', true\)/g) || []).length, 5, 'a reply, a narration, a call, another call and the problems row');
  assert.match(PAGE, /entry\.el = el\('div', 'msg reply tl narration'\);\s*const \{ meta, time, stamp \} = metaRow\('', true\);[\s\S]{0,120}entry\.stamp = stamp \|\| null;/);
  assert.match(PAGE, /entry\.el = el\('div', 'msg reply tl'\);\s*const \{ meta, time, stamp \} = metaRow\('', true\);[\s\S]{0,120}entry\.stamp = stamp \|\| null;/);
  assert.match(PAGE, /entry\.el = el\('div', 'tool tl'\);\s*const \{ meta, time \} = metaRow\('', true\);/);
  assert.match(PAGE, /entry\.el = el\('div', 'tool other tl'\);\s*const \{ meta, time \} = metaRow\('', true\);/);
  assert.match(PAGE, /entry\.el = el\('div', 'tool other tl other-bare ide-problems'\);\s*const \{ meta, time \} = metaRow\('', true\);/);
  /* The turn's figures go in the reply's stamp where it has one. */
  const place = body('placeFigures');
  assert.match(place, /const line = host\.stamp \|\| host\.meta;\s*if \(entry\.el\.parentElement !== line\) line\.appendChild\(entry\.el\);/);
});

test('claude-time-line.css lays the stamp out, after chat.css, on a Claude Code page', () => {
  assert.ok(at('claude-time-line.css') > at('chat.css'), 'after chat.css');
  const CC = 'body[data-agent="Claude Code"]';
  const text = LINE.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/\.msg\.reply\.tl > \.meta \{/.test(text) && !/--meta-drop|--meta-line/.test(text),
    'a reply\'s time line sits under its words, laid out by chat.css and claude-reply-room.css, not floated before them');
  assert.equal(value(LINE, `${CC} .tool.tl > .meta`, 'line-height'), '1.5', 'a call\'s line');
  const remark = `${CC} .msg.reply.tl.remark > .meta`;
  assert.equal(value(LINE, remark, 'float'), 'left', 'a remark\'s first on its first line, in a narrow log too');
  assert.equal(value(LINE, remark, 'height'), 'auto', 'as high as its line, more where it wraps');
  const stamp = `${CC} :is(.reply.remark, .tool.tl).tl > .meta > .stamp`;
  assert.equal(value(LINE, stamp, 'display'), 'inline-block');
  assert.equal(value(LINE, stamp, 'vertical-align'), 'baseline');
  assert.equal(value(LINE, stamp, 'margin-inline-end'), '0.7em', 'the words after it 0.7 of its type away');
  assert.equal(value(LINE, stamp, 'font-size'), 'var(--at-stamp-size)');
  assert.equal(value(LINE, stamp, 'line-height'), '1.5', '1.5 of its own type per line, 15.6px at 10.4px');
  assert.equal(value(LINE, stamp, 'white-space'), 'normal');
  assert.equal(value(LINE, `${CC} .msg.reply.tl > .meta > .stamp > :is(.time, .elapsed, .call-figures, .figures)`, 'color'), 'var(--at-ink-read)',
    'in the reply\'s reading ink, as chat.css gives them as the line\'s children');
  assert.equal(value(LINE, `${CC} .msg.reply.tl > .meta.with-figures > .stamp > .call-figures`, 'display'), 'none', 'the turn\'s figures in place of the row\'s model');
  for (const [sel] of rules(LINE)) for (const one of sel.split(/,\n/)) assert.ok(one.trim().startsWith(CC), `${one.trim()}: a Claude Code page's`);
});

test('a Claude Code reply\'s hover names the model as its line does; other pages keep the engine\'s name', () => {
  assert.match(PAGE, /const modelOf = hook\('figuresModel'\);\n\s*const named = modelOf \? modelOf\(item\) : item\.modelId;\s*if \(named\) parts\.push\(`Model: \$\{named\}`\);/);
  assert.match(PAGE, /function figuresModel\(item\) \{\n\s*return item\.model \|\| item\.modelId;/);
  assert.doesNotMatch(PAGE, /parts\.push\(`Model: \$\{item\.modelId\}`\)/);
});

/* A stand-in for a name element of the page. */
function nameEl(classes) {
  const attrs = new Map();
  const cls = new Set(classes);
  return {
    classList: { contains: (c) => cls.has(c) },
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    setAttribute: (k, v) => { attrs.set(k, String(v)); },
    hasAttribute: (k) => attrs.has(k),
    removeAttribute: (k) => { attrs.delete(k); },
    attrs,
  };
}

test('ClaudePlanLink makes a plan file\'s "plan" a link of its own on a Claude Code page only, and takes it back', () => {
  const s = nameEl(['tool-summary', 'file-link']);
  PL.paint({ summary: s, planFile: true }, 'Claude Code');
  assert.equal(s.getAttribute('role'), 'link');
  assert.equal(s.getAttribute('tabindex'), '0');
  assert.ok(s.hasAttribute(PL.PLAN));
  PL.paint({ summary: s, planFile: false }, 'Claude Code');
  assert.equal(s.attrs.size, 0, 'no longer a plan file\'s row: what it gave goes');
  for (const agent of ['OpenCode', 'Codex']) {
    const o = nameEl(['tool-summary', 'file-link']);
    PL.paint({ summary: o, planFile: true }, agent);
    assert.equal(o.attrs.size, 0, `${agent}: untouched`);
  }
  const unlinked = nameEl(['tool-summary']);
  PL.paint({ summary: unlinked, planFile: true }, 'Claude Code');
  assert.equal(unlinked.attrs.size, 0, 'not a link yet: untouched');
  const other = nameEl(['tool-summary', 'file-link']);
  other.setAttribute('role', 'link');
  PL.paint({ summary: other, planFile: false }, 'Claude Code');
  assert.equal(other.getAttribute('role'), 'link', 'a name it never marked keeps what it has');
});

test('on such a name Enter opens it as a click does and no key reaches its row\'s head', () => {
  const s = nameEl(['tool-summary', 'file-link']);
  PL.paint({ summary: s, planFile: true }, 'Claude Code');
  let clicks = 0;
  s.click = () => { clicks++; };
  let prevented = 0;
  const key = (k) => ({ key: k, target: s, preventDefault: () => { prevented++; } });
  assert.equal(PL.linkKey(key('Enter')), true);
  assert.equal(clicks, 1);
  assert.equal(prevented, 1);
  assert.equal(PL.linkKey(key(' ')), true, 'Space is its own too, not the row\'s');
  assert.equal(clicks, 1, 'and opens nothing');
  assert.equal(PL.linkKey({ key: 'Enter', target: nameEl(['tool-summary']) }), false, 'any other element is the page\'s');
});

test('its tip goes 6px under it, or over it without room under it, centred on it and 8px inside the page', () => {
  const view = { width: 400, height: 300 };
  const tip = { width: 120, height: 40 };
  assert.deepEqual(PL.tipSpot({ left: 100, right: 140, top: 50, bottom: 65 }, tip, view), { left: 60, top: 71 });
  assert.deepEqual(PL.tipSpot({ left: 100, right: 140, top: 250, bottom: 265 }, tip, view), { left: 60, top: 204 }, 'over it');
  assert.equal(PL.tipSpot({ left: 0, right: 20, top: 50, bottom: 65 }, tip, view).left, 8, 'kept off the left edge');
  assert.equal(PL.tipSpot({ left: 380, right: 400, top: 50, bottom: 65 }, tip, view).left, 272, 'and off the right');
  assert.equal(PL.TIP_WAIT, 500, 'half a second, as the panel waits');
  assert.equal(PL.TIP_KEPT, 10000);
});

test('the page wires the plan link in on a Claude Code page, and its sheet dots it at rest', () => {
  assert.match(PAGE, /const PL = AGENT === 'Claude Code' && window\.ClaudePlanLink \? window\.ClaudePlanLink : null;/);
  assert.match(body('paintToolFile'), /if \(PL\) PL\.paint\(entry, AGENT\);/);
  assert.match(PAGE, /if \(RR && RR\.linkKey\(e\)\) return;\s*if \(PL && PL\.linkKey\(e\)\) return;/, 'before the row\'s head takes a key');
  assert.match(PAGE, /if \(PL\) PL\.keyTips\(\{ doc: document, el, root: log \}\);/);
  assert.ok(at('claude-plan-link.js') >= 0 && at('claude-plan-link.js') < at('chat.js'), 'loaded before chat.js');
  assert.ok(at('claude-plan-link.css') > at('chat.css'));
  const sel = 'body[data-agent="Claude Code"] .tool-head .tool-summary.file-link[data-plan-link]';
  assert.equal(value(LINK, `${sel}:not(:is(:hover, :focus-visible))`, 'text-decoration'), 'underline dotted');
  assert.equal(value(LINK, `${sel}:not(:is(:hover, :focus-visible))`, 'text-underline-offset'), '3px');
  assert.equal(value(LINK, `${sel}:focus-visible`, 'outline'), 'var(--at-focus-outline)');
  assert.equal(value(LINK, `${sel}:focus-visible`, 'text-decoration'), 'underline');
});
