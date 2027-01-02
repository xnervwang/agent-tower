// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The day's Agent Tower tip (media/tower-tips.js): one line about a feature that is easy to miss and a link to the
 * heading in the handbook that explains it, drawn under the wordmark of every agent's empty page and over the chat
 * sidebar's home page's message box. The tips come in turn by the local date, the same one on every page on a day,
 * leaving out those whose feature is off; the host (chat/src/host/tower-tip.js) says whether the tip is on, the
 * language, the handbook's address for the installed version, the tips to leave out and whether a message has been
 * sent. The page keeps its own line until a message has been sent, and while Recent sessions is listed the tip stays
 * over it (media/tower-tips.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const TT = require('../../media/tower-tips.js');
const tipHost = require('../../src/host/tower-tip.js');
const { STYLES, SCRIPTS } = require('../../src/ui/page-files.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const DOCS = path.join(ROOT, '..', 'docs');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const BASE = 'https://github.com/xnervwang/agent-tower/blob/v2.0.0/docs/';
const FIRST = 'What to do first? Ask about this codebase or we can start writing code.';

/* Elements enough for draw(), paint() and clear(). */
class Node {
  constructor(tag, text) { this.tagName = tag; this.children = []; this.text = text || ''; this.className = ''; this.dataset = {}; this.cls = new Set(); this.on = {}; }
  get classList() { const c = this.cls; return { add: (x) => c.add(x), remove: (x) => c.delete(x), contains: (x) => c.has(x) }; }
  append(...n) { this.children.push(...n); }
  addEventListener(type, fn) { this.on[type] = fn; }
  set textContent(v) { this.children = []; this.text = String(v); }
  get textContent() { return this.tagName === '#text' ? this.text : this.text + this.children.map((c) => c.textContent).join(''); }
}
const doc = { createTextNode: (t) => new Node('#text', t), createElement: (tag) => new Node(tag.toUpperCase()) };
const plain = (t, lang, mac = false) => TT.partsOf(t, lang, mac).map((p) => (typeof p === 'string' ? p : `[${p.keys.join('+')}]`)).join('');
/* Width as the line takes it: a CJK character or a full-width mark counts as two. */
const width = (s) => [...s].reduce((n, c) => n + (/[\u2e80-\u9fff\uff00-\uffef\u3000-\u303f]/.test(c) ? 2 : 1), 0);

/* The anchors GitHub gives the headings of a markdown file: lower case, punctuation but - and _ dropped, spaces to -,
   a repeated heading numbered. */
function anchorsOf(file) {
  const seen = new Map();
  const out = new Set();
  let fence = false;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (/^```/.test(line)) fence = !fence;
    const m = !fence && /^(#{1,6})\s+(.*)$/.exec(line);
    if (!m) continue;
    let a = m[2].replace(/`/g, '').trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
    const n = seen.get(a) || 0;
    seen.set(a, n + 1);
    if (n) a = `${a}-${n}`;
    out.add(a);
  }
  return out;
}

test('every tip has its words in English, Simplified and Traditional Chinese, each one line of at most about 70 characters', () => {
  assert.equal(TT.TIPS.length, 79);
  assert.equal(new Set(TT.TIPS.map((t) => t.id)).size, TT.TIPS.length, 'ids are unique');
  const button = TT.TIPS.find((t) => t.id === 'temporary-button');
  assert.deepEqual(button && [button.doc, button.needs], ['temporary-conversations.md#from-the-editor-title-bar', ['tabBarButton']],
    "the editor title bar's hourglass button has a tip, left out while agentTower.chat.tabBarButton hides the button");
  for (const t of TT.TIPS) {
    for (const lang of TT.LANGS) {
      const words = plain(t, lang);
      assert.ok(words.trim(), `${t.id} has ${lang} words`);
      assert.doesNotMatch(words, /\n/, `${t.id} ${lang} is one sentence on one line`);
      assert.ok(width(words) <= 72, `${t.id} ${lang} is ${width(words)} wide: "${words}"`);
    }
    assert.doesNotMatch(plain(t, 'en'), /[\u2018\u2019\u201c\u201d]/, `${t.id}: straight quotes in English`);
    assert.match(plain(t, 'zh'), /[\u4e00-\u9fff]/, `${t.id}: Simplified Chinese words`);
    assert.match(plain(t, 'zh-tw'), /[\u4e00-\u9fff]/, `${t.id}: Traditional Chinese words`);
    const keys = (lang) => TT.partsOf(t, lang, false).filter((p) => p.keys).map((p) => p.keys.join('+'));
    assert.deepEqual(keys('zh'), keys('en'), `${t.id}: the same keys in Simplified Chinese`);
    assert.deepEqual(keys('zh-tw'), keys('en'), `${t.id}: the same keys in Traditional Chinese`);
  }
  assert.deepEqual(TT.LINK, { en: 'Learn more', zh: '了解更多', 'zh-tw': '了解更多' });
});

/* The chat sidebar's home page draws the tip in VS Code's UI font at 13px, which on Linux is DejaVu Sans (system-ui with
   no Ubuntu font), with Chinese in a CJK font at 1em a character; the window step of the day's tip wants two lines at
   most where that line is 260px wide or more (test/vscode/chat/lib/tower-tips.js WIDE). DejaVu Sans's advance widths
   in its 2048 units per em, for the characters the tips use. */
const SIDE_WIDTH = 260;
const SIDE_PX = 13;
const DEJAVU = ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~\u2026';
const DEJAVU_ADV = [651, 821, 942, 1716, 1303, 1946, 1597, 563, 799, 799, 1024, 1716, 651, 739, 651, 690, 1303, 1303, 1303, 1303,
  1303, 1303, 1303, 1303, 1303, 1303, 690, 690, 1716, 1716, 1716, 1087, 2048, 1401, 1405, 1430, 1577, 1294, 1178, 1587, 1540,
  604, 604, 1343, 1141, 1767, 1532, 1612, 1235, 1612, 1423, 1300, 1251, 1499, 1401, 2025, 1403, 1251, 1403, 799, 690, 799, 1716,
  1024, 1024, 1255, 1300, 1126, 1300, 1260, 721, 1300, 1298, 569, 569, 1186, 569, 1995, 1298, 1253, 1300, 1300, 842, 1067, 803,
  1298, 1212, 1675, 1212, 1212, 1075, 1303, 690, 1303, 1716, 2048];
const WIDE_CHAR = /[\u2e80-\u9fff\uff00-\uffef\u3000-\u303f]/;
const pxOf = (s, px = SIDE_PX) => [...s].reduce((n, c) => {
  if (WIDE_CHAR.test(c)) return n + px;
  const i = DEJAVU.indexOf(c);
  assert.ok(i >= 0, `no DejaVu Sans width here for ${JSON.stringify(c)}: add it to DEJAVU`);
  return n + DEJAVU_ADV[i] / 2048 * px;
}, 0);
/* A key cap (tower-tips.css): its key at 2px under the text size, 4px at each side, 16px at least; caps 6px apart. */
const capsPx = (keys) => keys.reduce((n, k) => n + Math.max(16, pxOf(k, SIDE_PX - 2) + 8), 0) + 6 * (keys.length - 1);
/* What may not start or end a line in Chinese text. */
const NO_START = /[，。、；：！？」』）…,.;:!?)]/;
const NO_END = /[「『（(]/;
/* The pieces a line may break between, in order: { px } for a piece, { space: true } for a space a line may break at. A
   line may also break between two Chinese characters, and between one and a Latin word, but not before a mark that may
   not start a line or after one that may not end it. A row of key caps and the link (white-space: nowrap) are whole. */
function piecesOf(t, lang, mac) {
  const out = [];
  let word = '';
  const end = () => { if (word) out.push({ px: pxOf(word), text: word }); word = ''; };
  for (const part of TT.partsOf(t, lang, mac)) {
    if (typeof part !== 'string') { end(); out.push({ px: capsPx(part.keys), text: `[${part.keys.join('+')}]` }); continue; }
    for (const c of part) {
      if (c === ' ') { end(); out.push({ space: true }); continue; }
      const last = [...word].pop();
      const wide = WIDE_CHAR.test(c), lastWide = last !== undefined && WIDE_CHAR.test(last);
      if (last !== undefined && (wide || lastWide) && !NO_START.test(c) && !NO_END.test(last)) end();
      word += c;
    }
  }
  end();
  out.push({ space: true }, { px: pxOf(TT.LINK[lang]), text: TT.LINK[lang] });
  return out;
}
/* The lines the tip and its link take in a line `width` px wide, filled one piece at a time, as the browser fills them
   before text-wrap: balance evens them out without changing how many there are. */
function sideLines(t, lang, mac, width = SIDE_WIDTH) {
  const lines = [''];
  let at = 0, gap = 0;
  for (const p of piecesOf(t, lang, mac)) {
    if (p.space) { gap = pxOf(' '); continue; }
    if (at && at + gap + p.px > width) { lines.push(p.text); at = p.px; } else { lines[lines.length - 1] += (at && gap ? ' ' : '') + p.text; at += (at ? gap : 0) + p.px; }
    gap = 0;
  }
  return lines;
}

test('every tip and its link take two lines at most in the chat sidebar home page\'s 260px line, in its Linux font', () => {
  const long = [];
  for (const t of TT.TIPS) {
    for (const lang of TT.LANGS) {
      for (const mac of TT.partsOf(t, lang, false).some((x) => x.keys) ? [false, true] : [false]) {
        const lines = sideLines(t, lang, mac);
        if (lines.length > 2) long.push(`${t.id} ${lang}${mac ? ' (macOS keys)' : ''}: ${lines.length} lines: ${lines.join(' | ')}`);
      }
    }
  }
  assert.deepEqual(long, []);
  /* The way the lines are counted, on the line the window step read: 265px wide, three lines. */
  const before = { ...TT.TIPS[0], words: { ...TT.TIPS[0].words, en: ['The Conversations sidebar\'s dependencies button maps who waits on whom.'] } };
  assert.deepEqual(sideLines(before, 'en', false, 265), ['The Conversations sidebar\'s', 'dependencies button maps who waits', 'on whom. Learn more']);
  assert.equal(sideLines(TT.TIPS.find((t) => t.id === 'find'), 'en', false, 1000)[0], 'Press [Ctrl+F] in a chat tab to find words in the conversation. Learn more');
});

test('each tip links to a heading that is in the handbook', () => {
  for (const t of TT.TIPS) {
    const [file, anchor] = t.doc.split('#');
    assert.match(file, /^[a-z-]+\.md$/, t.id);
    assert.ok(fs.existsSync(path.join(DOCS, file)), `${t.id}: docs/${file}`);
    assert.ok(anchor && anchorsOf(path.join(DOCS, file)).has(anchor), `${t.id}: docs/${file} has a heading for #${anchor}`);
  }
});

/* The titles of the Conversations sidebar's row and group menus (src/session-list.js menuItems) that no menu of VS Code
   has (package.json's contributes.menus, the command palette left out): a tip that names one has to say where it is. */
function sidebarOnlyItems() {
  const src = fs.readFileSync(path.join(ROOT, '..', 'src', 'session-list.js'), 'utf8');
  const at = src.indexOf('function menuItems()');
  assert.ok(at >= 0, 'session-list.js has menuItems()');
  const body = src.slice(at, src.indexOf('\n  }\n', at));
  const titles = [...body.matchAll(/\btitle: '([^']+)'/g)].map((m) => m[1]);
  assert.ok(titles.includes('Stop...'), 'the row menu has Stop...');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
  const nls = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.nls.json'), 'utf8'));
  const titleOf = new Map(pkg.contributes.commands.map((c) => [c.command, String(c.title || '').replace(/^%(.+)%$/, (_, k) => nls[k] || '')]));
  const inMenus = new Set(Object.entries(pkg.contributes.menus).filter(([m]) => m !== 'commandPalette')
    .flatMap(([, items]) => items.map((i) => titleOf.get(i.command)).filter(Boolean)));
  return titles.filter((x) => !inMenus.has(x));
}

test('a tip that names an item only the Conversations sidebar\'s menus have says it is in the Conversations sidebar', () => {
  const only = sidebarOnlyItems();
  assert.ok(only.includes('Stop...'), 'Stop... is in no menu of VS Code');
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const named = [];
  for (const t of TT.TIPS) {
    for (const lang of TT.LANGS) {
      const words = plain(t, lang);
      const item = only.find((x) => new RegExp(`(^|[^A-Za-z])${esc(x)}(?![A-Za-z])`).test(words));
      if (!item) continue;
      named.push(`${t.id} ${lang}`);
      assert.match(words, /\bConversations\b/, `${t.id} ${lang} names ${item} but not the Conversations sidebar it is in: "${words}"`);
    }
  }
  assert.ok(named.includes('stop en') && named.includes('stop zh') && named.includes('stop zh-tw'), `the stop tip names Stop... in each language: ${named.join(', ')}`);
});

test('a tip\'s features are those the host knows how to check', () => {
  const known = new Set(Object.keys(tipHost.NEEDS));
  for (const t of TT.TIPS) for (const n of t.needs) assert.ok(known.has(n), `${t.id} needs ${n}`);
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
  const props = Object.assign({}, ...[].concat(pkg.contributes.configuration).map((c) => c.properties || {}));
  for (const k of tipHost.KEYS) assert.ok(props[k], `${k} is a setting of package.json`);
  assert.deepEqual({ type: props[tipHost.SETTING].type, default: props[tipHost.SETTING].default }, { type: 'boolean', default: true });
});

test('the keys are the platform\'s: Cmd with a letter on a Mac, Ctrl elsewhere', () => {
  const find = TT.TIPS.find((t) => t.id === 'find');
  assert.equal(plain(find, 'en', false), 'Press [Ctrl+F] in a chat tab to find words in the conversation.');
  assert.equal(plain(find, 'en', true), 'Press [Cmd+F] in a chat tab to find words in the conversation.');
  const reopen = TT.TIPS.find((t) => t.id === 'reopen');
  assert.equal(plain(reopen, 'zh-tw', true), '按 [Cmd+Shift+T] 重新開啟剛關閉的對話分頁。');
  assert.deepEqual(TT.partsOf(null, 'en', false), []);
});

test('VS Code\'s display language picks the words: Traditional for Taiwan, Hong Kong, Macau and Hant, Simplified for other Chinese', () => {
  for (const [ui, want] of [['zh-cn', 'zh'], ['zh-CN', 'zh'], ['zh', 'zh'], ['zh-hans', 'zh'], ['zh-sg', 'zh'], ['zh-tw', 'zh-tw'], ['zh-TW', 'zh-tw'],
    ['zh-hk', 'zh-tw'], ['zh-mo', 'zh-tw'], ['zh-hant', 'zh-tw'], ['zh_TW', 'zh-tw'], ['en', 'en'], ['ja', 'en'], ['', 'en'], [undefined, 'en'], ['zhx', 'en']]) {
    assert.equal(TT.langOf(ui), want, String(ui));
  }
});

test('the day decides the tip: the same all day by the local calendar, the next one the next day, from the start again after the last', () => {
  const morning = new Date(2026, 11, 20, 0, 5);
  const night = new Date(2026, 11, 20, 23, 55);
  assert.equal(TT.dayOf(morning), TT.dayOf(night));
  assert.equal(TT.dayOf(new Date(2026, 11, 21, 0, 0)), TT.dayOf(morning) + 1);
  assert.equal(TT.dayOf(new Date(2027, 0, 1, 12)), TT.dayOf(morning) + 12);
  const day = TT.dayOf(morning);
  const seen = [];
  for (let i = 0; i < TT.TIPS.length; i++) seen.push(TT.pick(day + i).id);
  assert.equal(new Set(seen).size, TT.TIPS.length, 'every tip comes once in as many days as there are tips');
  assert.equal(TT.pick(day + TT.TIPS.length).id, seen[0], 'then the turn starts again');
  assert.equal(TT.pick(-1).id, TT.TIPS[TT.TIPS.length - 1].id, 'a day before 1970 still names a tip');
  assert.equal(TT.pick(NaN).id, TT.TIPS[0].id);
});

test('tips whose feature is off are left out of the turn, and none is left when all are', () => {
  const skip = ['scheduled', 'find', 'nothing-of-the-kind'];
  const ids = [];
  for (let i = 0; i < TT.TIPS.length - 2; i++) ids.push(TT.pick(100 + i, skip).id);
  assert.ok(!ids.includes('scheduled') && !ids.includes('find'));
  assert.equal(new Set(ids).size, TT.TIPS.length - 2, 'each of the others once in turn');
  assert.equal(TT.pick(5, TT.TIPS.map((t) => t.id)), null);
});

test('what the host says is checked: anything else is a tip turned off, and only the repository\'s handbook is linked', () => {
  const off = { on: false, lang: 'en', docs: '', skip: [], sent: false };
  assert.deepEqual(TT.infoOf(undefined), off);
  assert.deepEqual(TT.infoOf('not json'), off);
  assert.deepEqual(TT.infoOf(JSON.stringify({ on: true, lang: 'zh-tw', docs: BASE, skip: ['pin', 'x'], sent: true })),
    { on: true, lang: 'zh-tw', docs: BASE, skip: ['pin'], sent: true });
  assert.equal(TT.infoOf({ on: true, lang: 'fr' }).lang, 'en');
  assert.equal(TT.infoOf({ on: true, docs: 'https://example.com/docs/' }).docs, '');
  assert.equal(TT.infoOf({ on: true, docs: 'https://github.com/xnervwang/agent-tower/blob/main/docs/' }).docs, 'https://github.com/xnervwang/agent-tower/blob/main/docs/');
  assert.equal(TT.infoOf({ on: 'yes' }).on, false);
});

test('paint draws the day\'s tip with its key caps and its link, and gives the line back once the tip is off', () => {
  const p = new Node('P', FIRST);
  const opened = [];
  const info = { on: true, lang: 'en', docs: BASE, skip: [], sent: true };
  const day = (id) => { const d = new Date(2026, 0, 1); const want = TT.TIPS.findIndex((t) => t.id === id); const n = TT.TIPS.length; d.setDate(d.getDate() + ((want - TT.dayOf(d)) % n + n) % n); return d; };
  assert.equal(TT.paint({ p, doc, info: { ...info, sent: false }, now: day('find') }), false, 'before a message has been sent the page keeps its line');
  assert.equal(p.textContent, FIRST);
  assert.equal(TT.paint({ p, doc, info: { ...info, on: false }, now: day('find') }), false, 'the setting off');
  assert.equal(TT.paint({ p, doc, info, now: day('find'), open: (href) => opened.push(href) }), true);
  assert.ok(p.classList.contains('tower-tip'));
  assert.equal(p.dataset.towerTipId, 'find');
  assert.equal(p.dataset.tip, undefined, 'no data-tip, which is a tooltip\'s words on the page (claude-page-tip.js)');
  assert.equal(p.textContent, 'Press CtrlF in a chat tab to find words in the conversation. Learn more');
  const row = p.children[1];
  assert.equal(row.className, 'tower-tip-keys');
  assert.deepEqual(row.children.map((c) => [c.className, c.textContent]), [['tower-tip-key', 'Ctrl'], ['tower-tip-key', 'F']]);
  const a = p.children[p.children.length - 1];
  assert.equal(a.tagName, 'A');
  assert.equal(a.className, 'tower-tip-link');
  assert.equal(a.href, `${BASE}chat.md#finding-your-way-in-a-conversation`);
  let stopped = false;
  a.on.click({ preventDefault: () => { stopped = true; } });
  assert.ok(stopped, 'the page does not follow the link itself');
  assert.deepEqual(opened, [`${BASE}chat.md#finding-your-way-in-a-conversation`]);
  TT.paint({ p, doc, info: { ...info, lang: 'zh' }, now: day('pin') });
  assert.equal(p.textContent, `${plain(TT.TIPS.find((t) => t.id === 'pin'), 'zh')} 了解更多`);
  assert.match(p.textContent, /[\u4e00-\u9fff]/, 'the Simplified Chinese words');
  TT.paint({ p, doc, info: { ...info, docs: '' }, now: day('pin') });
  assert.equal(p.children.filter((c) => c.tagName === 'A').length, 0, 'no link without the handbook\'s address');
  assert.equal(TT.paint({ p, doc, info: { ...info, on: false }, now: day('pin') }), false);
  assert.equal(p.textContent, FIRST, 'the line it had');
  assert.ok(!p.classList.contains('tower-tip'));
  assert.equal(p.dataset.towerTipId, undefined);
});

test('a tip takes the place of the Claude Code panel\'s tip, which comes back when the setting is off', () => {
  const CT = require('../../media/claude-empty-tips.js');
  const p = new Node('P', FIRST);
  const store = { getItem: () => 'true', setItem() {} };
  const d = { ...doc, querySelector: () => p };
  assert.equal(CT.paint({ doc: d, store, agent: 'Claude Code', random: () => 0 }), true);
  assert.ok(p.classList.contains('empty-tip'));
  assert.equal(TT.paint({ p, doc, info: { on: true, lang: 'en', docs: BASE, skip: [], sent: true }, now: new Date(2026, 5, 1) }), true);
  assert.ok(!p.classList.contains('empty-tip') && p.classList.contains('tower-tip'));
  TT.clear(p);
  assert.equal(p.textContent, FIRST);
  assert.equal(CT.paint({ doc: d, store, agent: 'Claude Code', random: () => 0 }), true);
  assert.equal(p.textContent, '// TODO: Everything. Let’s start.');
});

test('every agent\'s page loads the tip before chat.js, which draws it on start, again with the box\'s settings and once Recent sessions is listed', () => {
  const files = SCRIPTS.map((f) => f[1]);
  assert.ok(files.includes('tower-tips.js'));
  assert.ok(files.indexOf('tower-tips.js') < files.indexOf('chat.js'));
  const sheets = STYLES.map((f) => f[1]);
  assert.ok(sheets.indexOf('tower-tips.css') > sheets.indexOf('claude-empty-page.css'));
  assert.ok(sheets.indexOf('tower-tips.css') > sheets.indexOf('chat-log.css'));
  const js = chatText.script();
  assert.match(js, /const TOWER = window\.TowerTips \|\| null;/);
  assert.match(js, /let towerTip = TOWER \? TOWER\.infoOf\(document\.body\.dataset\.towerTip\) : null;/);
  assert.match(js, /const sent = towerTip\.sent \|\| recentListed \|\| \(TIPS \? TIPS\.hasSent\(tipStore\) : false\);/);
  assert.match(js, /open: \(href\) => api\.postMessage\(\{ type: 'openLink', href \}\)/);
  assert.match(js, /if \(TOWER && m\.tip\) \{ const next = TOWER\.infoOf\(m\.tip\); const changed = JSON\.stringify\(next\) !== JSON\.stringify\(towerTip\); towerTip = next; if \(changed\) paintTip\(\); \}/,
    'drawn again only when what the host says changed, so that the panel\'s own tip is not picked again for nothing');
  assert.match(js, /if \(rows\.length && !recentListed\) \{ recentListed = true; if \(towerTip && towerTip\.on\) paintTip\(\); \}/);
});

test('the tip stays over Recent sessions, 16px over the list, and its keys and link have their look', () => {
  const css = read('media', 'tower-tips.css');
  const rule = (sel) => { const i = css.indexOf(`\n${sel} {`); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)); };
  assert.match(rule('#welcome .welcome-words.has-recent > p.tower-tip'), /display: block;/);
  assert.match(rule('#welcome .welcome-words.has-recent > p.tower-tip + #recent'), /margin-top: 16px;/);
  assert.match(rule('body[data-look] #welcome .welcome-words > p.tower-tip'), /max-width: min\(28em, calc\(100% - 16px\)\);/, 'two lines at most in a side bar');
  const cap = rule('.tower-tip .tower-tip-key');
  assert.match(cap, /min-width: 16px;/);
  assert.match(cap, /font-size: calc\(var\(--vscode-chat-font-size, 13px\) - 2px\);/);
  assert.match(rule('.tower-tip .tower-tip-key::before'), /border-bottom-width: 2px;/);
  const link = rule('.tower-tip .tower-tip-link');
  assert.match(link, /color: var\(--vscode-textLink-foreground\);/);
  assert.match(link, /white-space: nowrap;/);
  /* Learn Claude Code keeps the place of the line and the list: its rule outweighs the tip's. */
  assert.match(read('media', 'chat-log.css'), /\n#welcome:has\(> #learn:not\(\[hidden\]\)\) \.welcome-words > :is\(p, #recent\) \{\n\s*display: none;/);
});
