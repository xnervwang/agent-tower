// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model button of a Codex conversation's page and of the sidebar's home page while Codex lists its models, and the
 * speed control's face, as Codex's composer has them:
 *   the asks        an answer without the models is asked again 1s, 2s and 4s after each failure, the button loading
 *                   meanwhile; the fourth failure in a row draws Retry loading models, whose click asks the four again
 *   a narrow row    while they load the button is Codex's 144px bar alone, giving up room as the row has less; once
 *                   they could not be listed, its words, the home page's with Codex's arrows where it shows its icon
 *   the pill        Fast's bolt or Ultrafast's double bolt before the model's name while that is the speed in use
 *   the speeds      the bolt hollow at standard speed, filled at Fast, Codex's double bolt at Ultrafast
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
/* codex-chrome.css and the model popup's sheet after it, as a conversation's page loads them. */
const CSS = read('media', 'codex-chrome.css') + read('media', 'codex-model-popup.css');
/* The text of the media block opened by `head` and of the rule `sel` in it. */
function inMedia(head, sel) {
  let at = 0;
  for (;;) {
    const i = CSS.indexOf(head, at);
    if (i < 0) return '';
    let depth = 0;
    let end = i;
    for (let j = CSS.indexOf('{', i); j < CSS.length; j++) {
      if (CSS[j] === '{') depth++;
      else if (CSS[j] === '}' && --depth === 0) { end = j; break; }
    }
    const block = CSS.slice(i, end);
    const r = block.indexOf(`${sel} {`);
    if (r >= 0) return block.slice(r, block.indexOf('}', r) + 1);
    at = end;
  }
}

/* A clock for the timers: advance(ms) runs those due, in order. */
function clock() {
  let now = 0;
  let seq = 0;
  const timers = new Map();
  return {
    now: () => now,
    setTimeout(fn, ms) { timers.set(++seq, { fn, at: now + (ms || 0) }); return seq; },
    clearTimeout(id) { timers.delete(id); },
    pending: () => timers.size,
    advance(ms) {
      const until = now + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].fn();
      }
      now = until;
    },
  };
}
/* Elements enough for the button and the speed control: classes, attributes, data, children, a selector by class. */
function element(tag) {
  const e = {
    tagName: tag.toUpperCase(), children: [], parentNode: null, attrs: {}, dataset: {}, className: '', text: '', html: '', listeners: {},
    ownerDocument: null,
    get textContent() { return this.text + this.children.map((c) => c.textContent).join(''); },
    set textContent(t) { this.text = String(t); this.children = []; },
    set innerHTML(h) { this.html = String(h); this.children = []; },
    get innerHTML() { return this.html; },
    append(...xs) { for (const x of xs) { x.parentNode = this; this.children.push(x); } },
    replaceChildren(...xs) { this.children = []; this.append(...xs); },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    all() { return this.children.flatMap((c) => [c, ...c.all()]); },
    querySelector(sel) { return this.all().find((x) => x.className.split(/\s+/).includes(sel.slice(1))) || null; },
  };
  e.classList = { add: (c) => { e.className = `${e.className} ${c}`.trim(); }, contains: (c) => e.className.split(/\s+/).includes(c) };
  return e;
}
function page() {
  const doc = { createElement: (t) => { const e = element(t); e.ownerDocument = doc; return e; } };
  return doc;
}

test('an answer without the models is asked again after 1s, 2s and 4s, loading meanwhile; the fourth failure draws Retry', () => {
  assert.deepEqual(CH.MODEL_RETRY_MS, [1000, 2000, 4000]);
  const time = clock();
  const asks = [];
  const r = CH.modelRetries({ ask: () => asks.push(time.now()), win: time });
  assert.equal(r.failed(), 'loading', 'the first failure');
  assert.equal(r.failed(), 'loading', 'an answer heard while an ask waits counts for nothing');
  assert.equal(time.pending(), 1);
  time.advance(999);
  assert.deepEqual(asks, []);
  time.advance(1);
  assert.deepEqual(asks, [1000], 'asked 1s after the first failure');
  assert.equal(r.failed(), 'loading');
  time.advance(2000);
  assert.deepEqual(asks, [1000, 3000], '2s after the second');
  assert.equal(r.failed(), 'loading');
  time.advance(4000);
  assert.deepEqual(asks, [1000, 3000, 7000], '4s after the third');
  assert.equal(r.failed(), 'failed', 'the fourth failure in a row is one');
  assert.equal(r.failed(), 'failed', 'and stays one');
  assert.equal(time.pending(), 0);
  /* Retry asks at once and the four again. */
  r.again();
  assert.deepEqual(asks, [1000, 3000, 7000, 7000]);
  assert.equal(r.failed(), 'loading');
  time.advance(1000);
  assert.equal(asks.length, 5);
  /* The models listed: no ask left waiting, and the next failure starts the four again. */
  assert.equal(r.failed(), 'loading');
  r.listed();
  assert.equal(time.pending(), 0);
  time.advance(10000);
  assert.equal(asks.length, 5);
  assert.equal(r.failed(), 'loading');
  time.advance(1000);
  assert.equal(asks.length, 6);
});

test('both pages draw Retry only after those asks, and Retry asks the four again', () => {
  const own = read('media', 'codex-chrome.js');
  assert.match(own, /const retries = modelRetries\(\{ ask: \(\) => api\.postMessage\(\{ type: 'reloadModels' \}\), win: window \}\);/, 'the conversation\'s page asks the host again');
  assert.match(own, /if \(m\.error\) modelsState = retries\.failed\(\); else \{ retries\.listed\(\); modelsState = 'ready'; \}/);
  assert.match(own, /modelsState = 'loading';\n\s+modelPillState\(\$\('model'\), 'loading'\);\n\s+retries\.again\(\);/, 'its Retry');
  const home = read('media', 'codex-home.js');
  assert.match(home, /const homeRetries = CH\.modelRetries\(\{ ask: \(\) => api\.postMessage\(\{ type: 'homeRetryModels' \}\), win: window \}\);/, 'the home page has the host tell it again');
  assert.match(home, /if \(H\.codex && H\.codex\.model\) homeRetries\.listed\(\);\n\s+else if \(H\.codex && H\.codex\.modelState === 'failed'\) H\.codex\.modelState = homeRetries\.failed\(\);/);
  assert.match(home, /if \(modelState\(\) === 'failed'\) \{ H\.codex\.modelState = 'loading'; paint\(\); homeRetries\.again\(\); return; \}/, 'its Retry');
});

test('while the models load the button is Codex\'s bar alone, giving up room as the row has less; Retry its words, the home page\'s with an icon', () => {
  const doc = page();
  const b = doc.createElement('button');
  const ico = doc.createElement('span');
  ico.className = 'cx-model-retry-ico';
  assert.equal(CH.modelPillState(b, 'loading', { icon: ico }), true);
  assert.deepEqual(b.children.map((c) => c.className), ['cx-model-shimmer'], 'no icon at any width, as Codex\'s');
  assert.equal(CH.modelPillState(b, 'failed'), true);
  assert.deepEqual(b.children.map((c) => c.className), ['cx-model-retry'], 'a conversation\'s page: the words alone at any width');
  assert.equal(CH.modelPillState(b, 'failed', { icon: ico }), true);
  assert.deepEqual(b.children.map((c) => c.className), ['cx-model-retry-ico', 'cx-model-retry']);
  assert.equal(b.textContent, 'Retry loading models');
  const own = read('media', 'codex-chrome.js');
  assert.match(own, /if \(modelPillState\(btn, modelsState\)\) return;/, 'the conversation\'s page keeps no icon');
  /* A conversation's page: the button a row of its own that the bar shrinks in, the pill giving up room (chat.css). */
  assert.match(CSS, /body\.cx-chrome #model\[data-cx-model-state="loading"\] \{\n\s+display: inline-flex;\n\s+align-items: center;\n\}/);
  assert.match(CSS, /body\.cx-chrome #model \.cx-model-shimmer, \.home-tool \.cx-model-shimmer \{\n\s+flex: 0 1 auto;\n\s+min-width: 0;\n\}/, 'from its 144px down to none');
  assert.match(CSS, /\.cx-model-shimmer \{\n\s+position: relative;\n\s+display: inline-block;\n\s+flex: none;\n\s+width: 144px;/);
  /* The home page: its box takes the 144px and gives it up with the row, never turning to the icon while loading. */
  const side = read('src', 'host', 'chat-sidebar.js');
  assert.match(side, /\.home-fit\.home-fit-loading \.home-fit-size \{ width: 144px; box-sizing: content-box; \}\n\.home-fit\.home-fit-loading \.home-fit-slot \{ min-width: 1px; \}\n\.home-fit\.home-fit-loading \.home-fit-in > \* \{ flex-shrink: 1; min-width: 0; \}/);
  assert.doesNotMatch(side, /\.home-fit\.home-fit-loading \{ flex: none; \}/);
  /* Its Retry, which shows its icon alone where the row has no room, has Codex's arrows in the lesser icons' colour. */
  assert.match(CH.RETRY_MARK, /^<svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><path d="M17\.53125 10\.26563/);
  assert.match(read('media', 'codex-home.js'), /const ico = node\('span', 'home-glyph home-ico cx-model-retry-ico'\);\n\s+ico\.innerHTML = CH\.RETRY_MARK;\n\s+CH\.modelPillState\(modelBtn, state, \{ icon: ico, words: 'home-words' \}\);/);
  assert.match(CSS, /#homeModel \.cx-model-retry-ico \{\n\s+color: var\(--vscode-descriptionForeground\);/);
});

test('the speed control\'s face: hollow at standard speed, filled at Fast, Codex\'s double bolt at Ultrafast, lit at both', () => {
  const doc = page();
  const tiers = [{ id: 'priority', name: 'Fast', description: '1.5x speed, more usage' }, { id: 'ultrafast', name: 'Ultrafast', description: '2x speed, most usage' }];
  const face = (selected) => {
    const b = CH.speedControl(doc, { speeds: { tiers, selected }, win: {} });
    return [b.getAttribute('aria-label'), b.dataset.on, b.querySelector('.cx-mp-speed-in').innerHTML];
  };
  assert.deepEqual(face(null), ['Speed Standard', 'false', CH.BOLT_MARK]);
  assert.deepEqual(face('priority'), ['Speed Fast', 'true', CH.BOLT_FILLED]);
  assert.deepEqual(face('ultrafast'), ['Speed Ultrafast', 'true', CH.ULTRA_MARK]);
  assert.match(CH.ULTRA_MARK, /^<svg width="16" height="16" viewBox="-1 -1 22 22" aria-hidden="true"><path d="M12\.496 1\.55042C/, 'Codex\'s own, in its own box');
  /* By the tier's name too, as Codex tells the kinds. */
  const named = CH.speedControl(doc, { speeds: { tiers: [{ id: 'priority', name: 'Fast' }, { id: 'u2', name: 'Ultrafast' }], selected: 'u2' }, win: {} });
  assert.equal(named.querySelector('.cx-mp-speed-in').innerHTML, CH.ULTRA_MARK);
  /* One fast speed stays a switch with the two bolts. */
  const sw = CH.speedControl(doc, { speeds: { tiers: [{ id: 'priority', name: 'Fast' }], selected: 'priority' }, win: {} });
  assert.equal(sw.querySelector('.cx-mp-speed-in').innerHTML, CH.BOLT_FILLED);
});

test('the model button has Fast\'s bolt or Ultrafast\'s double bolt before the name while that is the speed in use, as Codex\'s', () => {
  assert.equal(CH.tierMark('fast'), CH.FAST_PILL_MARK);
  assert.equal(CH.tierMark('ultrafast'), CH.ULTRA_MARK);
  assert.equal(CH.tierMark(''), '', 'none at standard speed, nor for a speed of another kind');
  assert.match(CH.FAST_PILL_MARK, /^<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M11\.9125 21\.4125C/, 'Codex\'s pill bolt, not the speed control\'s');
  const own = read('media', 'codex-chrome.js');
  const paint = own.slice(own.indexOf('function paintModel(btn,'), own.indexOf('/* The model pill\'s hover'));
  assert.match(paint, /const inUse = speedsNow && speedsNow\.selected \? speedsNow\.tiers\.find\(\(t\) => t\.id === speedsNow\.selected\) : null;\n\s+const mark = inUse \? tierMark\(speedKind\(inUse\)\) : '';/);
  assert.match(paint, /if \(!tier\) \{ tier = el\('span', 'cx-model-tier'\); if \(name && name\.parentNode === btn\) btn\.insertBefore\(tier, name\); else btn\.prepend\(tier\); \}/, 'before the name');
  assert.ok(own.indexOf('let speedsNow = null;') < own.indexOf('function paintModel(btn,'), 'known before the pill is drawn');
  assert.match(own, /speedsNow = tiers\.length \? \{ tiers, selected: [^\n]+\n\s+repaint\(\);/, 'drawn again as the speed changes');
  assert.match(own, /const repaint = \(\) => \{ if \(typeof deps\.repaintModel === 'function'\) deps\.repaintModel\(\); \};/);
  const rule = CSS.slice(CSS.indexOf('body.cx-chrome #model .cx-model-tier {'));
  assert.match(rule, /^body\.cx-chrome #model \.cx-model-tier \{\n\s+display: inline-flex;\n\s+flex: none;\n\s+align-items: center;\n\s+width: 14px;\n\s+height: 14px;\n\s+margin-right: 4px;\n\s+color: var\(--vscode-foreground\);/);
  assert.doesNotMatch(CSS, /@media \(max-width: 302px\) \{\n\s*body\.cx-chrome #model \.cx-model-tier \{/, 'it stays with the name, which a narrow page keeps');
});
