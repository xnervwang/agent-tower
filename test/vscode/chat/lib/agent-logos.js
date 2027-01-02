// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agents' logos outside the chat tabs, for test/vscode/chat/run.js on the fake backend, in a window of its own on a
 * home of its own with Agent Tower alone: a Claude Code conversation runs on the stand-in claude program
 * (helper/claude-stand-in.js) and a Codex one on the stand-in app-server (test/fake-codex-app-server.js), each its
 * agent's only channel, beside an OpenCode conversation on the fake backend. In a light and a dark theme: the session
 * list's rows and its New bar's agent menu, the Conversations view's rows, the history list of a chat page, the empty
 * pages of a new Claude Code and a new Codex conversation with the folder's latest conversations under the wordmark,
 * and the editor title bar's buttons while the Agent Tower button opens a tab and while it opens the sidebar. Every one
 * of them draws the agents' official logos packed with Agent Tower (chat/src/host/logo.js logoFiles), except the session
 * list's rows, its New bar's agent button and that button's menu, the title bar filter's menu, the heads of Account &
 * usage, the Conversations view's rows and the rows of a Claude Code page's latest conversations, which draw the
 * agent's letter icon (logo.js tabDrawings), the last framed as the session list's row of a conversation with no tab: a row of a
 * conversation open in a tab and stopped, the white letter, C, X or O, on a square of the agent's colour with no dot (a
 * row of the Conversations view, the framed one once the conversation has stopped running); the button, the menus and
 * Account & usage, which name no conversation, the letter in a rounded frame, both in the agent's colour; with the
 * system's colours forced, each mark of the Claude Code page, those rows' letter icons among them, still shows
 * (lib/forced-sweep.js). An agent whose program is not installed has its letter white on a grey square there instead
 * (logo.js MISSING), but the New bar's agent menu leaves it out: Antigravity in this window, whose channel names no
 * program and whose home has no agy. A Claude Code
 * page shows Claude Code's official wordmark, packed with them; the title bar's Codex button draws Codex's logo in one
 * colour, and the Agent Tower button draws Agent Tower's own icon. The agents go Claude Code, Codex, OpenCode wherever
 * they are named side by side: the New bar's agent menu, the title bar filter's menu, Account & usage, Choose Model for
 * New Conversations, agentTower.chat.engine's values in the Settings editor, and Show Status's sources and token mode
 * line. Last, each agent's empty page in the eight themes the Claude Code panel was measured in, at the same width as
 * the panel: the wordmark's name and Recent sessions in the inks, sizes and box the panel's new look gives its own,
 * worked out here from the theme's colours and the colour shown under the page as the panel works them out, the same on
 * the three agents' pages, and the wordmark at the same height as the panel's, even with a taller message box. On
 * shorter pages the words give way as the panel's do: Recent sessions is cut away whole once there is no room for it,
 * and the message box with sixteen lines grows no taller than the panel's own box can. On every agent's page, in the
 * two high contrast themes, the send button has a dashed edge while there is nothing to send, as on the panel. Then the
 * same page with its first message answered, in dark, light and high contrast themes: its rows, its header's title and
 * its message box 16px from the page's sides, as the panel keeps its chat at that width.
 * Last, once the three agents' checks are done, an Antigravity conversation on the stand-in agy (test/fake-agy.js),
 * agentTower.chat.antigravity.channels set for it then: in a light and a dark theme its session list row starts with
 * Antigravity's white A on its magenta square, the New bar's agent menu has Antigravity with the A in a magenta frame,
 * and its row in the Conversations view draws Antigravity's letter icon too, the A on magenta with no dot.
 */
const fs = require('fs');
const path = require('path');
const url = require('url');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CHAT_ROOT = path.join(ROOT, 'chat');
const { logoFiles, tabDrawings, missingDrawing } = require(path.join(CHAT_ROOT, 'src', 'host', 'logo.js'));
const FS = require('./forced-sweep');
const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const CODEX_STAND_IN = path.join(ROOT, 'test', 'fake-codex-app-server.js');
/* What the stand-in app-server adds for this step: the folder's threads in its list, and their names. */
const CODEX_LIST = path.join(__dirname, '..', 'helper', 'codex-folder-list.js');
const VIEW = 'agentTower.chat.chat';
const SIDEBAR = '#workbench\\.parts\\.sidebar';
const PANEL = '#workbench\\.parts\\.panel';
const EDITOR = '#workbench\\.parts\\.editor';
/* The tab row of the editor group in front, with that group's title bar buttons at its right end. */
const TAB_ROW = '#workbench\\.parts\\.editor .editor-group-container.active .tabs-and-actions-container';
const THEMES = { light: 'Default Light Modern', dark: 'Default Dark Modern', hc: 'Default High Contrast' };
/* The class the workbench and a page's body have in each theme. */
const WORKBENCH = { light: 'vs', dark: 'vs-dark', hc: 'hc-black' };
const BODY = { light: 'vscode-light', dark: 'vscode-dark', hc: 'vscode-high-contrast' };
/* The themes the Claude Code panel's empty page was measured in: each one's name in the settings, which of the
   panel's ways of working out its inks it takes (a dark, a light or a high contrast theme's), the class a page's body
   has in it, and the class the workbench has once it is in effect (its extension's and file's, as VS Code names it). */
const LOOK_THEMES = [
  { name: 'Dark 2026', kind: 'dark', body: 'vscode-dark', cls: 'vscode-theme-defaults-themes-2026-dark-json' },
  { name: 'Light 2026', kind: 'light', body: 'vscode-light', cls: 'vscode-theme-defaults-themes-2026-light-json' },
  { name: 'Default High Contrast', kind: 'hc', body: 'vscode-high-contrast', cls: 'vscode-theme-defaults-themes-hc_black-json' },
  { name: 'Default High Contrast Light', kind: 'hc', body: 'vscode-high-contrast-light', cls: 'vscode-theme-defaults-themes-hc_light-json' },
  { name: 'Monokai', kind: 'dark', body: 'vscode-dark', cls: 'vscode-theme-monokai-themes-monokai-color-theme-json' },
  { name: 'Solarized Light', kind: 'light', body: 'vscode-light', cls: 'vscode-theme-solarized-light-themes-solarized-light-color-theme-json' },
  { name: 'Dark Modern', kind: 'dark', body: 'vscode-dark', cls: 'vscode-theme-defaults-themes-dark_modern-json' },
  { name: 'Solarized Dark', kind: 'dark', body: 'vscode-dark', cls: 'vscode-theme-solarized-dark-themes-solarized-dark-color-theme-json' },
];
/* The width of the Claude Code panel's page its empty page was measured at, and how far off this one's may land. */
const LOOK_WIDTH = 393;
const LOOK_SLACK = 4;
/* The media query under which claude-row-look.css keeps no room for the rail beside a Claude Code or OpenCode page's
   log (400px wide or narrower, chat/media/rail-peek.js RAIL_NARROW); a page LOOK_WIDTH pixels wide matches it. */
const { RAIL_NARROW } = require(path.join(CHAT_ROOT, 'media', 'rail-peek.js'));
const AGENTS = ['claude', 'codex', 'opencode'];
/* The agents a window lists, in the order every list of them gives (src/engines/registry.js: the engines package.json
   declares, in listing order). The lists the order checks read hold each of these; the conversations this step opens
   are AGENTS', the agents it has stand-ins for. */
const REG = require(path.join(ROOT, 'src', 'engines', 'registry.js'));
const LISTED = REG.ids((d) => d.settingsDeclared);
const LISTED_NAMES = LISTED.map((a) => REG.labelOf(a));
/* Antigravity's letter icon: a magenta A, its colour being one no block of Agent Tower's icon has. */
const ANTIGRAVITY_ICON = Object.freeze({ colour: '#E25FCF', letter: 'A' });
const { LETTERS } = require(path.join(CHAT_ROOT, 'src', 'host', 'logo.js'));
const NAMES = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode' };
const TITLES = { claude: 'Claude Code chat', codex: 'Codex chat', opencode: 'OpenCode chat' };
/* Each conversation's first message; the stand-ins answer any message. */
const ASKS = { claude: 'Look around the project.', codex: 'Say hello.', opencode: 'Say: Ready.' };
/* The sources' ids in the session list: the chat's own source is 'opencode' or, before Agent Tower reads that id,
   'opencode-plus' (chat/src/host/source-id.js). */
const SOURCE = { claude: ['claude-code'], codex: ['codex'], opencode: ['opencode', 'opencode-plus'] };
/* A drawing's path data, by which a picture of it is told. */
const CLAUDE_PATH = /<path d="([^"]+)"/.exec(fs.readFileSync(path.join(CHAT_ROOT, 'images', 'logos', 'claude.svg'), 'utf8'))[1];
const CODEX_PATH = /<path\s+d="([^"]+)"/.exec(fs.readFileSync(path.join(CHAT_ROOT, 'images', 'logos', 'codex.svg'), 'utf8'))[1];
/* The starburst of Claude Code's official wordmark (chat/images/claude-code-wordmark.svg). */
const WORDMARK_STAR = /<path d="([^"]+)" fill="#D97757"\/>/.exec(fs.readFileSync(path.join(CHAT_ROOT, 'images', 'claude-code-wordmark.svg'), 'utf8'))[1];

/* The data: URI the session list and the history list draw a packed logo file with (src/session-list-view.js logoUri). */
const uriOf = (file) => `data:image/svg+xml;base64,${Buffer.from(fs.readFileSync(file, 'utf8').replace(/<script\b[\s\S]*?<\/script>/gi, ''), 'utf8').toString('base64')}`;
/* Each agent's logo as those lists draw it, by theme. */
const WANT = Object.fromEntries(AGENTS.map((a) => { const f = logoFiles(CHAT_ROOT, a); return [a, { light: uriOf(f.light), dark: uriOf(f.dark) }]; }));
/* Each agent's stopped chat tab icon as the session list's rows, New bar's agent button and its menu draw it, by theme. */
const svgUri = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
const WANT_TAB = Object.fromEntries(AGENTS.map((a) => { const d = tabDrawings(CHAT_ROOT, a).stopped; return [a, { light: svgUri(d.light), dark: svgUri(d.dark) }]; }));
/* And the framed icon of a conversation not started, as the New bar's agent button and its menu draw it. */
const WANT_FRAME = Object.fromEntries(AGENTS.map((a) => { const d = tabDrawings(CHAT_ROOT, a).closed; return [a, { light: svgUri(d.light), dark: svgUri(d.dark) }]; }));
const agentOf = (source) => AGENTS.find((a) => SOURCE[a].includes(source)) || '';
/* The listed agent a source id is of: the registry's engine of that source. */
const listedOf = (source) => (LISTED.includes(REG.engineOfSource(source)) ? REG.engineOfSource(source) : '');
/* Antigravity's framed letter icon, as the New bar's agent menu draws it, by theme. */
const ANTIGRAVITY_FRAME = (() => { const d = tabDrawings(CHAT_ROOT, 'antigravity').closed; return { light: svgUri(d.light), dark: svgUri(d.dark) }; })();
/* Whether the data: URI `src` draws a letter icon in `colour` holding `letter` (LETTERS' path data). */
const drawsLetter = (src, { colour, letter }) => {
  const m = /^data:image\/svg\+xml;base64,(.+)$/.exec(String(src || ''));
  const svg = m ? Buffer.from(m[1], 'base64').toString('utf8') : '';
  return svg.toLowerCase().includes(colour.toLowerCase()) && svg.includes(LETTERS[letter]);
};
/* Antigravity's stand-in, its stopped tab icon as the lists draw it, and its packed logo's mark (chat/images/logos/antigravity.svg). */
const AGY_STAND_IN = path.join(ROOT, 'test', 'fake-agy.js');
const AGY_TAB = (() => { const d = tabDrawings(CHAT_ROOT, 'antigravity'); return { light: svgUri(d.stopped.light), dark: svgUri(d.stopped.dark) }; })();
const AGY_PATH = /<path[^>]*\sd="([^"]+)"/.exec(fs.readFileSync(path.join(CHAT_ROOT, 'images', 'logos', 'antigravity.svg'), 'utf8'))[1];
const AGY_TITLE = 'text Antigravity logos';
/* Antigravity's icon while its program is not found, as the New bar's menu draws it, by theme; and whether an agy is on
   this machine's PATH, which the window's home leaves it (chat/src/antigravity/program.js looks there first). */
const WANT_AGY_MISSING = Object.fromEntries(['light', 'dark'].map((t) => [t, svgUri(missingDrawing('antigravity')[t])]));
const agyOnPath = () => String(process.env.PATH || '').split(path.delimiter).filter(Boolean)
  .some((d) => ['agy', 'agy.exe', 'agy.cmd'].some((n) => { try { return fs.statSync(path.join(d, n)).isFile(); } catch (_) { return false; } }));
/* The listed agents the New bar's agent menu offers before the Antigravity conversation: all but Antigravity unless an
   agy is on this machine's PATH, as the menu leaves out an agent whose program is not installed. */
const OFFERED = () => LISTED.filter((a) => a !== 'antigravity' || agyOnPath());

/* What the window's settings file holds for this step: the stand-ins as the agents' channels, and no Learn Claude Code
   on a Claude Code page's empty page, which would take the place of the latest conversations there. The Claude Code
   stand-in writes its transcripts, from which the engine lists a Claude Code conversation whose program has stopped,
   as it lists Claude Code's own: the empty pages of AL7 come after AL6 closed every tab, and there the Claude Code
   conversation of AL1 is one of the latest conversations they list, whichever of the others are listed by then.
   `root` is the run's folder, for the stand-ins' logs. */
function settings(root) {
  return {
    'agentTower.chat.claude.channels': [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: path.join(root, 'logos-claude.jsonl'), CLAUDE_STAND_IN_TRANSCRIPT: '1' } }],
    'agentTower.chat.codex.channels': [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN], env: { FAKE_CODEX_LOG: path.join(root, 'logos-codex.jsonl'), FAKE_CODEX_EXTRA: CODEX_LIST } }],
    'agentTower.chat.hideOnboarding': true,
  };
}

/* What a chat page shows of its empty view: its agent, the wordmark's mark (on a Claude Code page, the whole official
   wordmark drawing), and the rows under it with their marks. */
function readEmpty() {
  const art = document.querySelector('#welcome .wordmark-graphic');
  const mark = art || document.querySelector('#welcome .wordmark-mark');
  const shown = (e) => !!e && getComputedStyle(e).display !== 'none';
  const drawn = (svg) => (svg ? [...svg.querySelectorAll(':scope > svg')].filter(shown).map((s) => s.innerHTML) : []);
  return { agent: document.body.dataset.agent || '', light: document.body.classList.contains('vscode-light'),
    art: !!art, mark: mark ? mark.innerHTML : '', markShown: art ? (shown(art) ? [art.innerHTML] : []) : drawn(mark),
    rows: [...document.querySelectorAll('#recent .recent-row')].map((r) => { const m = r.querySelector('.recent-mark');
      return { agent: m ? m.getAttribute('data-agent') : '', title: (r.querySelector('.recent-title') || {}).textContent || '', drawn: drawn(m) }; }) };
}

/* What a chat page's empty view looks like: the theme's colours, the page's own under the empty view, the wordmark's
   name, Recent sessions' heading and rows, each colour as the 8-bit sRGB a canvas paints it in. */
function readLook() {
  const paint4 = (c) => { const cv = document.createElement('canvas'); cv.width = cv.height = 1; const x = cv.getContext('2d');
    x.fillStyle = '#000'; x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
  const paint = (c) => paint4(c).slice(0, 3);
  /* The first background under the empty view that is painted, else the editor's. */
  const under = (e) => { for (; e; e = e.parentElement) { const c = paint4(getComputedStyle(e).backgroundColor); if (c[3] === 255) return c.slice(0, 3); }
    return paint(getComputedStyle(document.documentElement).getPropertyValue('--vscode-editor-background').trim()); };
  const r1 = (n) => Math.round(n * 10) / 10;
  const box = (e) => { const b = e.getBoundingClientRect(); return { x: r1(b.x), y: r1(b.y), w: r1(b.width), h: r1(b.height) }; };
  const textX = (e) => { const g = document.createRange(); g.selectNodeContents(e); return r1(g.getBoundingClientRect().x); };
  const root = getComputedStyle(document.documentElement);
  const welcome = document.getElementById('welcome'), recent = document.getElementById('recent');
  const name = document.querySelector('#welcome .wordmark-name, #welcome .wordmark-graphic'), head = document.querySelector('#recent .recent-head');
  const mark = document.querySelector('#welcome .wordmark'), pageHead = document.getElementById('pageHead'), form = document.getElementById('composer');
  const px = (e, k) => (e ? parseFloat(getComputedStyle(e).getPropertyValue(k)) || 0 : 0);
  const rows = [...document.querySelectorAll('#recent .recent-row')];
  const row = rows[0];
  const title = row && row.querySelector('.recent-title'), meta = row && row.querySelector('.recent-meta');
  const cs = (e) => getComputedStyle(e);
  return { agent: document.body.dataset.agent || '', body: document.body.className, vw: document.documentElement.clientWidth,
    fg: paint(root.getPropertyValue('--vscode-foreground').trim()), desc: paint(root.getPropertyValue('--vscode-descriptionForeground').trim()),
    bg: under(welcome), chatFs: parseFloat(root.getPropertyValue('--vscode-chat-font-size')) || 13,
    vh: window.innerHeight, headBottom: pageHead ? r1(pageHead.getBoundingClientRect().bottom) : 0, wordmark: mark ? box(mark) : null,
    parts: mark ? [...mark.children].map((e) => ({ cls: e.getAttribute('class'), box: box(e) })) : [],
    above: px(welcome, '--above-start'), late: px(welcome, '--late-offer'), formTop: form ? r1(form.getBoundingClientRect().top) : 0,
    welcome: welcome ? box(welcome) : null, listFs: recent ? parseFloat(cs(recent).fontSize) : 0, list: recent && !recent.hidden ? box(recent) : null,
    name: name ? paint(cs(name).color) : null,
    head: head ? { color: paint(cs(head).color), fs: parseFloat(cs(head).fontSize), x: textX(head), box: box(head) } : null,
    rows: rows.map(box), titles: rows.map((r) => (r.querySelector('.recent-title') || {}).textContent || ''),
    row: row ? { pad: cs(row).padding, radius: cs(row).borderRadius, fs: parseFloat(cs(row).fontSize), title: title ? paint(cs(title).color) : null,
      mark: !!row.querySelector('.recent-mark'),
      titleX: title ? textX(title) : 0, meta: meta ? { color: paint(cs(meta).color), fs: parseFloat(cs(meta).fontSize) } : null } : null };
}

/* How far a chat page keeps its parts from its sides: the page's width, the log's left padding, the right edge of the
   log's column and the scrollbar's width, the edges of your message's row and of the reply's, where the header's
   title starts its words (inside the title button's padding on a page with the panel's header, inside the header's
   padding where the title is not shown), the message box's two edges, and whether the page matches the media query
   `narrow`. `vw` is the page's width as clientWidth rounds it and `width` as it is
   laid out: in a window zoomed out, as on a macOS runner, a page is a whole number of device pixels wide, which is a
   fraction of a CSS pixel more or less than clientWidth says; `dpr` the size of a device pixel in CSS pixels' terms. */
function readSides(narrow) {
  const r1 = (n) => Math.round(n * 10) / 10;
  const box = (e) => { if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return { left: r1(b.left), right: r1(b.right) }; };
  const log = document.getElementById('log'), head = document.getElementById('pageHead');
  const logRight = log ? r1(log.getBoundingClientRect().left + log.clientWidth - (parseFloat(getComputedStyle(log).paddingRight) || 0)) : 0;
  return { body: document.body.className, vw: document.documentElement.clientWidth, width: document.documentElement.getBoundingClientRect().width,
    dpr: window.devicePixelRatio || 1, logPad: log ? getComputedStyle(log).paddingLeft : '',
    logRight, sb: log ? log.offsetWidth - log.clientWidth : 0, narrow: !!narrow && matchMedia(narrow).matches,
    user: box(document.querySelector('#log .msg.user')), reply: box(document.querySelector('#log .msg.reply')),
    headWords: headWords(head), composer: box(document.getElementById('composer')) };
  function headWords(h) {
    if (!h || !h.getClientRects().length) return null;
    const inside = (e) => { const c = getComputedStyle(e); return r1(e.getBoundingClientRect().left + (parseFloat(c.borderLeftWidth) || 0) + (parseFloat(c.paddingLeft) || 0)); };
    /* Take the first title that is shown. A Codex page's header has a sub-agent's title before the title button,
       hidden on a conversation's own page (codex-chrome.js childTitleEl). */
    const title = [...h.querySelectorAll('.title-text, .page-title')].find((e) => e.getClientRects().length);
    return title ? inside(title) : inside(h);
  }
}

/* Your message's words, its time, the page's strong ink and the theme's foreground, as a canvas paints them. */
function readOwnInk() {
  const paint = (c) => { const cv = document.createElement('canvas'); cv.width = cv.height = 1; const x = cv.getContext('2d');
    x.fillStyle = '#000'; x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const probe = (v) => { const e = document.createElement('span'); e.style.color = v; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; };
  const words = document.querySelector('#log > .msg.user:not(.peer) .bubble'), time = document.querySelector('#log > .msg.user:not(.peer) .meta .time');
  return { words: words ? paint(getComputedStyle(words).color) : null, time: time ? paint(getComputedStyle(time).color) : null,
    strong: paint(probe('var(--at-ink-strong)')), fg: paint(probe('var(--vscode-foreground)')) };
}

/* An empty page's context ring, its share's dash and whether it is drawn, and while the Focus view button shows, the
   opacity of the button itself, of the glyph shown in it, and the opacity the button is drawn at (its own times its
   ancestors', which its focus ring is drawn at too) beside the same of the About button next to it. */
function readFoot() {
  const fill = document.querySelector('#ring .fill'), focus = document.getElementById('focusBtn'), info = document.getElementById('infoBtn');
  const drawnAt = (n) => { let o = 1; for (let x = n; x && x.nodeType === 1; x = x.parentElement) o *= Number(getComputedStyle(x).opacity); return Math.round(o * 1000) / 1000; };
  const glyph = focus ? [...focus.children].find((g) => g.getClientRects().length > 0) : null;
  return { dash: fill ? fill.getAttribute('stroke-dasharray') : null, drawn: !!fill && getComputedStyle(fill).visibility === 'visible',
    focus: focus && !focus.hidden && focus.getClientRects().length ? { opacity: getComputedStyle(focus).opacity, glyph: glyph ? getComputedStyle(glyph).opacity : null,
      drawnAt: drawnAt(focus), infoAt: info && info.getClientRects().length ? drawnAt(info) : null, pressed: focus.getAttribute('aria-pressed') } : null };
}

/* 8-bit sRGB to Oklab and back (Bjorn Ottosson's matrices). */
const toLinear = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const toByte = (v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055)));
function oklab(rgb) {
  const [r, g, b] = rgb.map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
function srgb([L, A, B]) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s].map(toByte);
}
/* The inks the Claude Code panel's new look works out of a theme's foreground, page and description colours: the
   wordmark's strong ink, the reading ink of a recent session's title, and the quiet ink of the list's heading and
   times. */
function panelInks({ fg, bg, desc }, which) {
  if (which === 'hc') return { strong: fg, read: fg, quiet: desc };
  const clamp = (lo, v, hi) => Math.min(hi, Math.max(lo, v));
  const F = oklab(fg), G = oklab(bg);
  const light = which === 'light';
  const P = [light ? Math.min(F[0], Math.max(0.5, (F[0] - 0.73) * 1000)) : Math.max(F[0], clamp(0, (F[0] - 0.45) * 1000, 0.79)), F[1], F[2]];
  const strong = light ? Math.min(P[0], Math.max(P[0] - 0.08, 0.17)) : Math.max(P[0], Math.min(P[0] + 0.13, 0.95));
  const read = light ? Math.min(P[0], Math.max(P[0] - 0.04, 0.24)) : Math.max(P[0], Math.min(P[0] + 0.07, 0.9));
  const faded = P.map((v, i) => 0.8 * v + 0.2 * G[i]);
  let quiet;
  if (light) quiet = srgb([clamp(0.49, faded[0], 0.51), faded[1], faded[2]]);
  else {
    /* Two thirds of it and a third of white at the lift's alpha, mixed in sRGB with the alphas, then opaque. */
    const x = srgb([Math.min(faded[0], 0.72), faded[1], faded[2]]);
    const lift = clamp(0, (G[0] - 0.245) * 8, 0.3) * clamp(0, (0.6 - G[0]) * 20, 1);
    quiet = x.map((v) => Math.round((0.67 * v + 0.33 * lift * 255) / (0.67 + 0.33 * lift)));
  }
  return { strong: srgb([strong, P[1], P[2]]), read: srgb([read, P[1], P[2]]), quiet };
}
/* Where the Claude Code panel's new look puts the top of its empty page's wordmark in a page `vh` high under a header
   ending at `headBottom`: 8px into its column, after room of 45% of the page's height less 7.5 times the text size, at
   least 1.5 times it, less what sits between the header and the column and an offer that came in late. */
const panelWordmarkTop = ({ vh, headBottom, chatFs, above, late }) => headBottom + above + 8 + Math.max(1.5 * chatFs, 0.45 * vh - 7.5 * chatFs - above - late);
/* How a look's place on the page differs from the Claude Code panel's, as lines; none when it does not. */
function placeOff(v) {
  if (!v || !v.wordmark || !v.welcome) return ['no wordmark'];
  const off = [];
  const want = panelWordmarkTop(v);
  if (Math.abs(v.wordmark.y - want) > 0.6) off.push(`the wordmark's top at ${v.wordmark.y}, the panel's ${Math.round(want * 100) / 100}`);
  if (Math.abs(v.welcome.y - v.headBottom - v.above) > 0.6) off.push(`${v.above}px between the header and the log, but the log at ${v.welcome.y} under a header ending at ${v.headBottom}`);
  return off;
}
/* What a short empty page shows: its size, the log's part from the header to the message box, the wordmark, the list
   (its box, and whether it is drawn: it is not once it is pushed past the side of the words' block, or of the empty
   page where there is no such block), the figure's cell, the box's words, and the send button with nothing to send. */
function readShort() {
  const r1 = (n) => Math.round(n * 10) / 10;
  const box = (e) => { if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return { x: r1(b.x), y: r1(b.y), w: r1(b.width), h: r1(b.height), bottom: r1(b.bottom), right: r1(b.right) }; };
  const welcome = document.getElementById('welcome'), words = welcome && welcome.querySelector('.welcome-words');
  const recent = document.getElementById('recent'), input = document.getElementById('input'), send = document.getElementById('send');
  const root = getComputedStyle(document.documentElement);
  const px = (e, k) => (e ? parseFloat(getComputedStyle(e).getPropertyValue(k)) || 0 : 0);
  const list = recent && !recent.hidden ? box(recent) : null;
  const sc = send ? getComputedStyle(send) : null;
  const probe = document.createElement('span');
  document.body.appendChild(probe);
  probe.style.color = 'var(--vscode-contrastBorder)';
  /* What a 1px line computes to on this page: zoomed out, as on a macOS runner, a border is drawn in whole device
     pixels, 1px at level -2 coming to 1.44px. */
  probe.style.borderTop = '1px dashed';
  const contrast = getComputedStyle(probe).color, hair = getComputedStyle(probe).borderTopWidth;
  probe.remove();
  return { agent: document.body.dataset.agent || '', body: document.body.className, vw: document.documentElement.clientWidth, vh: window.innerHeight,
    chatFs: parseFloat(root.getPropertyValue('--vscode-chat-font-size')) || 13, cell: px(welcome, '--cell'), above: px(welcome, '--above-start'), late: px(welcome, '--late-offer'),
    welcome: box(welcome), words: box(words), wordmark: box(welcome && welcome.querySelector('.wordmark')), list,
    listShown: !!list && list.x < (box(words) || box(welcome)).right, formTop: r1(document.getElementById('composer').getBoundingClientRect().top),
    input: input ? { h: r1(input.getBoundingClientRect().height), scroll: input.scrollHeight, lh: parseFloat(getComputedStyle(input).lineHeight) || 0, pad: parseFloat(getComputedStyle(input).paddingTop) + parseFloat(getComputedStyle(input).paddingBottom) } : null,
    send: sc ? { empty: send.classList.contains('empty'), style: sc.borderTopStyle, edge: sc.borderTopColor, width: sc.borderTopWidth, fill: sc.backgroundColor, opacity: sc.opacity } : null, contrast, hair };
}

/*
 * Where the Claude Code panel's new look puts its empty page's wordmark, and whether its list shows, on a page `vh`
 * high and `vw` wide whose log's part starts at `top` and whose message box starts at `boxTop`, as measured on the
 * panel: its column ends at the box's top, or 8px over it once the box has `moved` 8px lower, as it does on a page at
 * most 350px high (a Codex page's does not), and is 8px in at each end; in it the room over the words (panelWordmarkTop's) gives way first, then the words, then
 * the room at the foot for its pixel figure, 8 cells of `cell` less 4px on a page narrower than 52 times the text size.
 * The words are the wordmark, 1.6 times the text size high (at most 11% of the page's width) with 14px under it, the
 * list `list` px high 10px under that, and a 1px end: a list with no room left goes, and the wordmark then stands in the
 * middle of what is left; with no room for the wordmark's row either, it goes too. Returns the wordmark's top and
 * whether it and the list show.
 */
function panelShortLayout({ top, boxTop, vh, vw, chatFs, above, late, cell = 3, list, moved = vh <= 350 }) {
  const content = boxTop - (moved ? 8 : 0) - top - 16;
  const basis = Math.max(1.5 * chatFs, 0.45 * vh - 7.5 * chatFs - above - late);
  const mark = Math.min(1.6 * chatFs, 0.11 * vw) + 14;
  const words = mark + (list ? 10 + list : 0) + 1;
  const room = vw < 52 * chatFs ? 8 * cell - 4 : 0;
  if (basis + words + room <= content) return { top: top + 8 + basis, list: !!list, mark: true };
  if (words + room <= content) return { top: top + 8 + content - words - room, list: !!list, mark: true };
  const h = Math.max(0, content - room);
  if (list && h >= words - 1) return { top: top + 8 + (h - (words - 1)) / 2, list: true, mark: true };
  return { top: top + 8 + (h - mark) / 2, list: false, mark: h + 0.01 >= mark };
}
/* How a short empty page's wordmark and list differ from the panel's, as lines; none when they do not. */
function shortOff(v) {
  if (!v || !v.wordmark || !v.welcome) return ['no wordmark'];
  const want = panelShortLayout({ top: v.welcome.y, boxTop: v.formTop, vh: v.vh, vw: v.vw, chatFs: v.chatFs, above: v.above, late: v.late, cell: v.cell || 3,
    list: v.list ? v.list.h : 0, moved: v.vh <= 350 && v.agent !== 'Codex' });
  const off = [];
  const markShown = v.wordmark.x >= 0 && v.wordmark.right <= v.vw;
  if (markShown !== want.mark) off.push(`the wordmark at ${v.wordmark.x} to ${v.wordmark.right}, ${markShown ? 'on' : 'off'} the page; the panel's ${want.mark ? 'on' : 'off'} it`);
  else if (want.mark && Math.abs(v.wordmark.y - want.top) > 0.6) off.push(`the wordmark's top at ${v.wordmark.y}, the panel's ${Math.round(want.top * 100) / 100}`);
  if (v.listShown !== want.list) off.push(`Recent sessions ${v.listShown ? 'drawn' : 'not drawn'}, the panel's ${want.list ? 'drawn' : 'not drawn'}`);
  if (v.listShown && v.list.bottom > v.formTop) off.push(`Recent sessions ends at ${v.list.bottom}, under the message box at ${v.formTop}`);
  return off;
}

/*
 * The share of the left column of editor groups for the chat's group, to make its page `want` pixels high, after the
 * share `part` made it `page` high, the groups then at `groups` ([x, y, width, height] each, left to right then top to
 * bottom, the chat's first). The page is its group less the header over it, so the group is given the pixels the page
 * lacks, out of the column's height. Scaling the share by `want` over `page` would scale that header too, and with the
 * column cut into whole pixels it can send the page back and forth past `want` without ever coming within a pixel.
 */
function groupShare(part, want, page, groups) {
  const column = Array.isArray(groups) && groups.length ? groups.filter((b) => Math.abs(b[0] - groups[0][0]) < 1) : [];
  const high = column.reduce((s, b) => s + b[3], 0);
  const next = high > 0 ? (column[0][3] + want - page) / high : part * want / page;
  return Math.min(0.98, Math.max(0.05, next));
}

/* How a look's colours, sizes and boxes differ from the Claude Code panel's, as lines; none when they do not. */
function lookOff(v, which) {
  if (!v || !v.name || !v.head || !v.row || !v.row.title || !v.row.meta || !v.list || !v.welcome || v.rows.length < 2) return ['no wordmark, or no Recent sessions with two rows'];
  const want = panelInks(v, which);
  const off = [];
  const near = (a, b) => a.every((c, i) => Math.abs(c - b[i]) <= 2);
  const color = (what, got, exp) => { if (!near(got, exp)) off.push(`${what} rgb(${got}), the panel's rgb(${exp})`); };
  const size = (what, got, exp, slack = 0.6) => { if (Math.abs(got - exp) > slack) off.push(`${what} ${got}, the panel's ${Math.round(exp * 100) / 100}`); };
  color('the wordmark\'s name', v.name, want.strong);
  /* Where the wordmark's parts go, in units of the official wordmark's 24-unit height: Claude Code's official drawing
     is 172 units wide; another agent's logo sits where the official one has its starburst, and its name's capitals run
     from the top of the official name's capitals down to the official name's baseline. */
  const h = v.wordmark.h, u = (n) => h * n / 24;
  const part = (cls) => (v.parts.find((x) => x.cls === cls) || {}).box;
  if (v.agent === 'Claude Code') {
    const art = part('wordmark-graphic');
    if (!art || v.parts.length !== 1) off.push(`the wordmark's parts ${v.parts.map((x) => x.cls).join(', ')}, the panel's its own drawing alone`);
    else { size('the wordmark\'s height', art.h, h); size('the wordmark\'s width', art.w, u(172)); }
  } else {
    const mark = part('wordmark-mark'), name = part('wordmark-name');
    if (!mark || !name) off.push(`the wordmark's parts ${v.parts.map((x) => x.cls).join(', ')}, a mark and a name`);
    else {
      size('the mark\'s width', mark.w, u(23.06));
      size('the mark\'s top under the wordmark\'s', mark.y - v.wordmark.y, u(0.93));
      size('the name\'s left after the mark', name.x - mark.x - mark.w, u(3.94));
      size('the top of the name\'s capitals under the wordmark\'s', name.y - v.wordmark.y, u(3.69));
      size('the name\'s capitals\' height', name.h, u(18));
    }
  }
  color('the heading', v.head.color, want.quiet);
  color('a title', v.row.title, want.read);
  color('a time', v.row.meta.color, want.quiet);
  const small = v.chatFs * 12 / 13;
  size('the heading\'s font size', v.head.fs, small, 0.05);
  size('a time\'s font size', v.row.meta.fs, small, 0.05);
  const width = Math.min(26 * v.listFs, v.welcome.w - 32);
  size('the list\'s width', v.list.w, width, 1);
  size('the list\'s left', v.list.x, v.welcome.x + (v.welcome.w - width) / 2, 1);
  if (v.row.pad !== '4px 8px') off.push(`a row's padding ${v.row.pad}, the panel's 4px 8px`);
  if (v.row.radius !== '6px') off.push(`a row's corners ${v.row.radius}, the panel's 6px`);
  size('a row\'s height', v.rows[0].h, 1.6 * v.row.fs + 8);
  size('the second row\'s top', v.rows[1].y, v.rows[0].y + v.rows[0].h);
  size('the heading\'s letters\' left', v.head.x, v.list.x + 8, 1);
  if (v.row.mark) size('a title\'s left, the mark\'s 14px and 8px after the row\'s 8px', v.row.titleX, v.list.x + 8 + 14 + 8, 1);
  else size('a title\'s left, the row\'s 8px in', v.row.titleX, v.list.x + 8, 1);
  return off;
}

/*
 * t: { check, shot, until, sleep, window, folder }: `window` is this step's own window ({ page, call, ext, close }), on
 * `folder`.
 */
async function run(t) {
  const { check, shot, until, sleep, window: w, folder } = t;
  const { page, call, ext } = w;
  /* For each chat tab, the id of its conversation, its label and whether it is its group's active tab. A Codex tab
     that waited for its first message is taken over by the thread that message starts but keeps its resource
     (chat/index.js handTabOver), so the id comes from the window's own map of tabs to conversations
     (api.test.tabConversations); where that id differs from the one in the resource, `resource` holds the latter. */
  const tabs = async () => {
    const list = await call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "${VIEW}")
      .map((x) => ({ id: x.input.uri.path.split("/")[1], label: x.label, active: x.isActive }));`);
    const named = await ext('return api.test.tabConversations ? api.test.tabConversations() : null;').catch(() => null);
    if (!Array.isArray(list) || !Array.isArray(named) || named.length !== list.length) return list;
    return list.map((x, i) => (named[i] && named[i] !== x.id ? { ...x, id: named[i], resource: x.id } : x));
  };
  const theme = async (which) => {
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', THEMES[which]);
    await until(() => page.evaluate((c) => { const wb = document.querySelector('.monaco-workbench'); return !!wb && wb.classList.contains(c); }, WORKBENCH[which]), 10000);
    await sleep(600);
  };
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const snapshot = (id) => ext('return api.test.snapshot(arg);', id).catch(() => null);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  /* The frame, of whichever webview, for which `test(arg)` holds. */
  const frameWith = (test, arg, ms = 30000) => until(async () => {
    for (const f of page.frames()) { try { if (await f.evaluate(test, arg)) return f; } catch (_) { /* not ready */ } }
    return null;
  }, ms);
  /* The chat page of conversation `id`. */
  const pageOf = (id) => frameWith((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id);
  const ids = {};
  const made = [];
  try {
    const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
      return { trusted: t.trusted };`, folder);
    check(!!trust && trust.trusted, 'logos: the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const officials = await call('return ["anthropic.claude-code", "openai.chatgpt"].filter((id) => !!vscode.extensions.getExtension(id));');
    check(Array.isArray(officials) && !officials.length, 'logos: neither Claude Code\'s nor Codex\'s official extension is installed in this window', officials);
    await clear();

    // AL1. A conversation of each agent, each with its first message answered, renamed after its agent.
    for (const [agent, command] of [['opencode', 'newOpenCodeConversation'], ['claude', 'newClaudeConversation'], ['codex', 'newCodexConversation']]) {
      const known = ((await tabs()) || []).map((x) => x.id);
      await call(`return vscode.commands.executeCommand("agentTower.chat.${command}");`);
      const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      if (!check(!!id, `logos: New ${NAMES[agent]} Conversation opens a tab of its own`, await tabs())) return;
      ids[agent] = id;
      made.push(id);
      const f = await pageOf(id);
      const said = f ? await f.evaluate(() => document.body.dataset.agent || '') : '';
      check(said === NAMES[agent], `logos: the chat page shows a ${NAMES[agent]} conversation`, said);
      /* Type the message in the page's box and send it with Enter, as a user does. A new Codex conversation's tab is
         taken over by the thread Codex starts for its first message, so tabs() is read again to find the tab in
         front. */
      if (f) { await f.fill('#input', ASKS[agent]); await f.press('#input', 'Enter'); }
      const answered = await until(async () => {
        const x = ((await tabs()) || []).find((y) => y.active);
        const s = x ? await snapshot(x.id) : null;
        return s && s.activity === 'stopped' && Number(s.lastReplyAt) > 0 ? { id: x.id, s } : null;
      }, 60000, 500);
      check(!!answered, `logos: the ${NAMES[agent]} conversation's first message is answered`, { tabs: await tabs(), snapshot: await snapshot(id) });
      if (answered && answered.id !== id) { ids[agent] = answered.id; made.push(answered.id); }
      await ext('return api.test.rename(arg.id, arg.title);', { id: ids[agent], title: TITLES[agent] }).catch(() => false);
    }
    await clear();

    // AL2. The session list: each agent's row of a stopped conversation starts with its stopped chat tab's icon, and so
    // do the New bar's agent button, for the agent new conversations start with, and each agent of its menu.
    await call('await vscode.commands.executeCommand("workbench.view.extension.agentTowerSessions"); return true;');
    const sl = await frameWith(() => !!document.querySelector('.sl-root .sl-new'));
    if (!check(!!sl, 'logos: the session list shows')) return;
    const readRows = () => sl.evaluate(() => [...document.querySelectorAll('.sl-section:not([data-key="closed"]) .sl-row')].map((r) => {
      let key = [];
      try { key = JSON.parse(r.dataset.key || '[]'); } catch (_) { /* none */ }
      const img = r.querySelector('img.sl-logo-img');
      return { source: key[0] || '', id: key[1] || '', title: (r.querySelector('.sl-title') || {}).textContent || '', src: img ? img.getAttribute('src') || '' : '' };
    }));
    const away = async () => { await page.mouse.move(5, 5); await sleep(300); };
    for (const which of ['light', 'dark']) {
      await theme(which);
      await until(() => sl.evaluate((l) => document.body.classList.contains(l ? 'vscode-light' : 'vscode-dark'), which === 'light'), 15000);
      const rows = await until(async () => {
        const r = await readRows().catch(() => null);
        return r && AGENTS.every((a) => r.some((x) => x.id === ids[a] && x.src === WANT_TAB[a][which])) ? r : null;
      }, 30000);
      const seen = rows || await readRows().catch(() => []);
      check(!!rows, `logos, ${which} theme: the session list's row of each agent's stopped conversation starts with that agent's stopped chat tab icon`,
        seen.map((x) => ({ agent: agentOf(x.source), title: x.title, logo: AGENTS.find((a) => WANT_TAB[a][which] === x.src) || (AGENTS.find((a) => WANT[a][which] === x.src) ? 'an official logo' : x.src ? 'another image' : 'none') })));
      const button = await sl.evaluate(() => { const b = document.querySelector('.sl-new-agent'); const img = b && b.querySelector('img.sl-logo-img');
        return b ? { label: b.getAttribute('aria-label') || b.title || '', src: img ? img.getAttribute('src') || '' : '' } : null; }).catch(() => null);
      const buttonAgent = button ? AGENTS.find((a) => button.label.includes(`start in ${NAMES[a]}`)) || (/start in (OpenCode|Agent Tower)/.test(button.label) ? 'opencode' : '') : '';
      check(!!buttonAgent && button.src === WANT_FRAME[buttonAgent][which], `logos, ${which} theme: the New bar's agent button draws the framed letter icon of the agent new conversations start with`,
        button && { label: button.label, logo: AGENTS.find((a) => WANT_FRAME[a][which] === button.src) || (button.src ? 'another image' : 'none') });
      const titles = AGENTS.map((a) => (seen.find((x) => x.id === ids[a]) || {}).title || TITLES[a]);
      await away();
      await clear();
      if (which === 'light') {
        await shot('agent-logos-01-list-light', { on: page, part: SIDEBAR, features: ['agent logos'],
          expect: `Agent Tower's session list in the side bar, in a light theme, with the conversations "${titles.join('", "')}" among its rows, each a Claude Code, Codex and OpenCode conversation in that order of the titles. The three conversations are open in tabs and stopped: the Claude Code row starts with a small rounded square filled orange holding a bold white C, the Codex row with a green one holding a white X and the OpenCode row with a blue one holding a white O; each letter can be read, and no icon has a dot. No row of the three starts with an orange starburst, a knot of interlaced loops, OpenCode's tall frame with its lower part filled, a rounded box holding ">_" or a letter in a circle. The New bar at the top starts with the agent's letter in a rounded frame, both in the colour of the agent a new conversation starts with, clear inside.` });
      } else {
        await shot('agent-logos-02-list-dark', { on: page, part: SIDEBAR, features: ['agent logos'],
          expect: `The same session list in a dark theme: the Claude Code row "${titles[0]}" starts with the orange square holding a white C, the Codex row "${titles[1]}" with the green one holding a white X and the OpenCode row "${titles[2]}" with the blue one holding a white O, each clear on the dark background, with no dot. No row starts with an official logo.` });
      }
      await sl.locator('.sl-new-agent').click();
      const menu = await until(() => sl.evaluate(() => {
        const b = document.querySelector('.sl-ctx:not(.sl-ctx-sub)');
        return b ? [...b.querySelectorAll('.sl-ctx-item')].map((x) => { const img = x.querySelector('img.sl-logo-img'); return { label: x.textContent.trim(), src: img ? img.getAttribute('src') || '' : '' }; }) : null;
      }), 5000);
      const byAgent = (a) => (menu || []).find((x) => x.label.startsWith(REG.labelOf(a)) || (a === 'opencode' && /OpenCode|Agent Tower/.test(x.label)));
      check(!!menu && AGENTS.every((a) => { const x = byAgent(a); return x && x.src === WANT_TAB[a][which]; }),
        `logos, ${which} theme: the New bar's agent menu lists Claude Code, Codex and OpenCode each with its filled letter icon, not the framed one of its button`,
        (menu || []).map((x) => ({ label: x.label, logo: AGENTS.find((a) => WANT_TAB[a][which] === x.src) || (AGENTS.find((a) => WANT_FRAME[a][which] === x.src) ? 'a framed icon' : x.src ? 'another image' : 'none') })));
      if (LISTED.includes('antigravity')) {
        const ag = byAgent('antigravity');
        /* Antigravity is listed with no program named for it yet: unless an agy is on this machine's PATH, it is the agent
           not installed, which the menu leaves out. */
        if (agyOnPath()) {
          console.log(`  note  logos, ${which} theme: an agy is on this machine's PATH, so Antigravity is installed here and the menu is not looked at for leaving it out`);
          check(!!ag && ag.src === AGY_TAB[which] && drawsLetter(ag.src, ANTIGRAVITY_ICON),
            `logos, ${which} theme: the New bar's agent menu lists Antigravity with its filled letter icon, a white A on magenta`,
            ag ? { label: ag.label, drawn: ag.src === AGY_TAB[which] ? 'its filled icon' : ag.src ? 'another image' : 'none', magentaA: drawsLetter(ag.src, ANTIGRAVITY_ICON) } : menu);
        } else {
          check(!!menu && !ag, `logos, ${which} theme: the New bar's agent menu leaves out Antigravity, whose program is not installed here`,
            (menu || []).map((x) => x.label));
        }
      }
      const offered = OFFERED();
      const offeredNames = offered.map((a) => REG.labelOf(a));
      if (which === 'light') {
        await shot('agent-logos-03-new-menu-light', { on: page, part: SIDEBAR, features: ['agent logos'],
          expect: `The session list in a light theme with the New bar's agent menu open under its agent button: one item for each agent, ${offeredNames.join(', ')} from the top, each name after its filled letter icon: a white C on a square filled orange for Claude Code, a white X on green for Codex${offered.includes('antigravity') ? ', a white A on magenta for Antigravity' : ''} and a white O on blue for OpenCode (it may be named after Agent Tower), all the same size, none an outline only.${LISTED.includes('antigravity') && !offered.includes('antigravity') ? ' Antigravity, not installed here, is not in the menu.' : ''} The agent button itself starts with the letter frame of the agent it names, an outline, not filled.` });
      } else {
        await shot('agent-logos-04-new-menu-dark', { on: page, part: SIDEBAR, features: ['agent logos'],
          expect: offered.includes('antigravity') ? 'The same menu in a dark theme: a white C, X, A and O on squares filled orange, green, magenta and blue, each clear on the dark menu.'
            : 'The same menu in a dark theme: a white C, X and O on squares filled orange, green and blue, each clear on the dark menu, and no Antigravity item.' });
      }
      for (let i = 0; i < 3 && await sl.evaluate(() => !!document.querySelector('.sl-ctx')); i++) await page.keyboard.press('Escape');
      await away();
    }

    // AL2b. The agents a window lists (LISTED), in the registry's listing order, in every list that names them: the
    // New bar's agent menu, the title bar filter's menu, Account & usage, Choose Model for New Conversations,
    // agentTower.chat.engine's values in the Settings editor, and Show Status's sources and its token mode line,
    // whatever order the agents registered in (the chat pages register OpenCode first).
    {
      const ORDER = LISTED.join();
      /* The listed agent a label names: by its display name, OpenCode also by Agent Tower's (the chat's own source). */
      const kindOf = (label) => LISTED.find((a) => label.startsWith(REG.labelOf(a))) || (/^Agent Tower/.test(label) ? 'opencode' : label);
      const menuLabels = () => until(() => sl.evaluate(() => {
        const b = document.querySelector('.sl-ctx:not(.sl-ctx-sub)');
        return b ? [...b.querySelectorAll('.sl-ctx-item')].map((x) => x.textContent.trim()) : null;
      }), 5000);
      const closeMenu = async () => { for (let i = 0; i < 3 && await sl.evaluate(() => !!document.querySelector('.sl-ctx')); i++) await page.keyboard.press('Escape'); };
      await theme('light');
      await sl.locator('.sl-new-agent').click();
      const newMenu = await menuLabels();
      /* That menu leaves out an agent not installed here; the others keep the listing order. */
      const offered = OFFERED();
      check(!!newMenu && newMenu.map(kindOf).join() === offered.join(), `order: the New bar's agent menu lists ${offered.map((a) => REG.labelOf(a)).join(', ')}, top to bottom`, newMenu);
      await away();
      await shot('agent-order-01-new-menu', { on: page, part: SIDEBAR, features: ['agent order'],
        expect: `The session list with the New bar's agent menu open under its agent button, with ${offered.length} rows from top to bottom: ${offered.map((a) => REG.labelOf(a)).join(', ')}, each after its filled letter icon (${offered.map((a) => ({ claude: 'a white C on orange', codex: 'a white X on green', antigravity: 'a white A on magenta', opencode: 'a white O on blue' })[a] || 'its letter').join(', ')}).` });
      await closeMenu();
      await call('await vscode.commands.executeCommand("agentTower.filterSessions"); return true;');
      const filterMenu = await menuLabels();
      check(!!filterMenu && filterMenu.map(kindOf).join() === ORDER, `order: the title bar filter's menu lists ${LISTED_NAMES.join(', ')}, top to bottom`, filterMenu);
      /* Each image the open menu, or Account & usage's heads, draw: { label, src }. */
      const imagesOf = (sel, name) => sl.evaluate(([s, n]) => [...document.querySelectorAll(s)].map((x) => { const img = x.querySelector('img.sl-logo-img');
        return { label: ((n ? x.querySelector(n) : x) || {}).textContent.trim(), src: img ? img.getAttribute('src') || '' : '' }; }), [sel, name]).catch(() => []);
      const drawnAs = (x) => (AGENTS.find((a) => WANT_FRAME[a].light === x.src) ? 'its framed letter icon' : AGENTS.find((a) => WANT[a].light === x.src) ? 'an official logo' : x.src ? 'another image' : 'none');
      const framedAll = (list) => AGENTS.every((a) => { const x = list.find((y) => kindOf(y.label) === a); return !!x && x.src === WANT_FRAME[a].light; });
      const filterIcons = await imagesOf('.sl-ctx:not(.sl-ctx-sub) .sl-ctx-item', '');
      check(framedAll(filterIcons), "letter icons: the title bar filter's menu draws Claude Code, Codex and OpenCode each with its framed letter icon, as the New bar's agent button does",
        filterIcons.map((x) => ({ label: x.label, drawn: drawnAs(x) })));
      /* That menu lists every agent, one not installed here too, which it draws grey. */
      if (LISTED.includes('antigravity') && !agyOnPath()) {
        const ag = filterIcons.find((x) => kindOf(x.label) === 'antigravity');
        check(!!ag && ag.src === WANT_AGY_MISSING.light, "letter icons: the title bar filter's menu draws Antigravity, whose program is not installed here, with its letter white on a grey square",
          ag && { label: ag.label, logo: ag.src === WANT_AGY_MISSING.light ? 'grey' : ag.src ? 'another image' : 'none' });
      }
      await away();
      await shot('agent-order-02-filter-menu', { on: page, part: SIDEBAR, features: ['agent order'],
        expect: `The session list with the title bar filter's menu open at its top right: ${LISTED_NAMES.join(', ')}, each with a tick and its letter in a rounded frame of its colour (an orange C, a green X and a blue O; an agent not installed here a white letter on a grey square), outlines like the New bar's agent button, in that order from the top. No item has an orange starburst or a knot of interlaced loops.` });
      await closeMenu();
      const accountNames = () => sl.evaluate(() => [...document.querySelectorAll('.sl-accounts .sl-acct-name')].map((x) => x.textContent.trim()));
      if (await sl.evaluate(() => { const a = document.querySelector('.sl-section[data-key="account"]'); return !!a && !a.classList.contains('sl-open'); })) {
        await sl.locator('.sl-section[data-key="account"] .sl-head').first().click().catch(() => {});
      }
      const accounts = await until(async () => { const n = await accountNames().catch(() => []); return n.length >= 2 ? n : null; }, 15000) || await accountNames().catch(() => []);
      const kinds = accounts.map(kindOf);
      check(kinds.length >= 2 && kinds.every((k) => LISTED.includes(k)) && kinds.join() === LISTED.filter((a) => kinds.includes(a)).join(),
        `order: Account & usage has a block for two or more agents, in the order ${LISTED_NAMES.join(', ')}`, accounts);
      const heads = (await imagesOf('.sl-accounts .sl-acct-head', '.sl-acct-name')).filter((x) => AGENTS.includes(kindOf(x.label)));
      check(heads.length >= 2 && heads.every((x) => x.src === WANT_FRAME[kindOf(x.label)].light),
        "letter icons: each Account & usage block of Claude Code, Codex or OpenCode is headed by its agent's framed letter icon, as on the New bar",
        heads.map((x) => ({ label: x.label, drawn: drawnAs(x) })));
      await away();
      await shot('agent-order-03-account', { on: page, part: SIDEBAR, features: ['agent order'],
        expect: `The session list with ACCOUNT & USAGE open at its top: a block for each of ${accounts.join(', ')}, in that order from the top, each headed by its name after its agent's letter in a rounded frame of the agent's colour, as on the New bar above it (an orange C for Claude Code, a green X for Codex, a blue O for OpenCode). No head starts with an orange starburst, a knot of interlaced loops or OpenCode's tall frame.` });
      if (await sl.evaluate(() => { const a = document.querySelector('.sl-section[data-key="account"]'); return !!a && a.classList.contains('sl-open'); })) {
        await sl.locator('.sl-section[data-key="account"] .sl-head').first().click().catch(() => {});
      }
      await call('void vscode.commands.executeCommand("agentTower.chat.chooseModel"); return true;');
      const picked = await until(() => page.evaluate(() => {
        const w = document.querySelector('.quick-input-widget');
        if (!w || w.style.display === 'none') return null;
        const rows = [...w.querySelectorAll('.monaco-list-row')].map((r) => ({ label: ((r.querySelector('.label-name') || {}).textContent || '').trim(),
          description: ((r.querySelector('.label-description') || {}).textContent || '').trim(), separator: ((r.querySelector('.quick-input-list-separator') || {}).textContent || '').trim() }));
        return rows.some((r) => r.description) ? rows : null;
      }), 15000);
      const engines = (picked || []).filter((r) => r.description).map((r) => REG.ofModel(r.description));
      const seenEngines = [...new Set(engines)];
      check(seenEngines.length >= 2 && engines.every((e, i) => i === 0 || LISTED.indexOf(e) >= LISTED.indexOf(engines[i - 1])),
        `order: Choose Model for New Conversations lists each agent's models together, in the order ${LISTED_NAMES.join(', ')}`, picked);
      /* Each heading names the agent whose setting a pick under it changes, OpenCode's with the provider after it. */
      const modelHeads = (picked || []).filter((r) => r.separator && r.description).map((r) => ({ head: r.separator, agent: REG.ofModel(r.description) }));
      check(modelHeads.length >= 2 && modelHeads.every((h) => h.head === REG.labelOf(h.agent) || (h.agent === 'opencode' && h.head.startsWith(`${REG.labelOf('opencode')} · `))),
        'Choose Model for New Conversations heads each agent\'s models with the agent\'s name, OpenCode\'s with the provider after it', modelHeads);
      await shot('agent-order-04-models', { on: page, features: ['agent order'],
        expect: "The model picker at the top of the window, titled Choose a model, its box reading in grey that picking a model also selects its agent on the New bar: Claude Code's models (claude/...) first, under the heading Claude Code, then Codex's (codex/...) under Codex, then OpenCode's under headings that start with OpenCode and name the provider, as far as the list shows." });
      await page.keyboard.press('Escape');
      await call('await vscode.commands.executeCommand("workbench.action.openSettings", "@id:agentTower.chat.engine"); return true;');
      const values = await until(() => page.evaluate(() => {
        const o = [...document.querySelectorAll('.settings-editor .setting-item select option')].map((x) => x.textContent.trim());
        return o.length ? o : null;
      }), 15000);
      check(JSON.stringify(values) === JSON.stringify(['auto', ...LISTED]), `order: the Settings editor offers agentTower.chat.engine as auto, ${LISTED.join(', ')}`, values);
      await call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => {});
      await setting('agentTower.tokenMode', 'custom');
      await setting('agentTower.chat.tellClaudeYourTimeZone', false);
      const lines = await call('return await vscode.commands.executeCommand("agentTower.showStatus");', null, 90000).catch(() => null);
      const sourceKinds = (Array.isArray(lines) ? lines : []).filter((l) => /^Source /.test(l)).map((l) => listedOf(l.split(/[ :]/)[1]) || l);
      check(sourceKinds.join() === ORDER, `order: Show Status names the sources ${LISTED_NAMES.join(', ')}`, lines);
      const tokenLine = (Array.isArray(lines) ? lines : []).find((l) => /^Token mode/.test(l)) || '';
      /* Every listed agent has a time-zone setting; with Claude Code's off the note names the others, in listing order. */
      const zoned = LISTED.filter((a) => a !== 'claude').map((a) => `Agent Tower for ${REG.labelOf(a)}`).join(', ');
      check(tokenLine.includes(`time-zone note (${zoned})`),
        `order: in Custom with Claude Code's time-zone setting off, the token mode line of Show Status names the agents of the time-zone note: ${LISTED.filter((a) => a !== 'claude').map((a) => REG.labelOf(a)).join(', then ')}`, tokenLine);
      await setting('agentTower.chat.tellClaudeYourTimeZone', undefined);
      await setting('agentTower.tokenMode', undefined);
      await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});
      await away();
    }

    // AL3. The Conversations view: each conversation's row has its agent's letter icon, as its chat tab and its session
    // list row have it, with the dot of its activity (none once stopped): filled while the conversation runs, framed once
    // it has stopped running (src/conversations-view.js rowIcon).
    await call('await vscode.commands.executeCommand("agentTower.conversations.focus"); return true;').catch(() => {});
    const treeIcons = () => page.evaluate(() => [...document.querySelectorAll('#workbench\\.parts\\.panel .monaco-list-row')].map((r) => {
      const i = r.querySelector('.custom-view-tree-node-item-icon');
      return { label: ((r.querySelector('.label-name') || {}).textContent || '').trim(), image: i ? getComputedStyle(i).backgroundImage : '' };
    }));
    /* The file a tree icon's background-image names, read: its drawing. The URL's path is a file URL's, which on
       Windows starts with a slash before the drive ("/c:/Users/..."), so it is read back as a path of this system. */
    const drawingOf = (image) => {
      const m = /url\("?vscode-file:\/\/vscode-app([^")]+)"?\)/.exec(image || '') || /url\("?file:\/\/([^")]+)"?\)/.exec(image || '');
      if (!m) return '';
      try { return fs.readFileSync(url.fileURLToPath(`file://${m[1].split('?')[0]}`), 'utf8'); } catch (_) { return ''; }
    };
    /* The agent of `agents` whose letter icon with no dot, filled or framed, drawing `drawn` is in theme `which`, or ''. */
    const letterOf = (drawn, which, agents = AGENTS) => agents.find((a) => { const d = tabDrawings(CHAT_ROOT, a); return !!drawn && (drawn === d.stopped[which] || drawn === d.closed[which]); }) || '';
    const officialOf = (drawn) => !!drawn && (drawn.includes(CLAUDE_PATH) || drawn.includes(`d="${CODEX_PATH}"`) || drawn.includes(AGY_PATH));
    for (const which of ['light', 'dark']) {
      await theme(which);
      const icons = await until(async () => {
        const r = await treeIcons().catch(() => null);
        if (!r) return null;
        const drawn = r.map((x) => letterOf(drawingOf(x.image), which));
        return AGENTS.every((a) => drawn.includes(a)) ? r : null;
      }, 20000);
      const seen = icons || await treeIcons().catch(() => []);
      check(!!icons && !seen.some((x) => officialOf(drawingOf(x.image))),
        `letter icons, ${which} theme: the Conversations view's rows of Claude Code, Codex and OpenCode draw their agents' letter icons with no dot, and no row draws an official logo`,
        seen.map((x) => ({ label: x.label, icon: letterOf(drawingOf(x.image), which) || (officialOf(drawingOf(x.image)) ? 'an official logo' : String(x.image).slice(-80)) })));
      await away();
      await clear();
      if (which === 'light') {
        await shot('agent-logos-05-conversations-light', { on: page, part: PANEL, features: ['agent logos'],
          expect: `Agent Tower's Conversations view in the panel at the bottom, in a light theme: among its rows the conversations "${TITLES.claude}", "${TITLES.codex}" and "${TITLES.opencode}" (the titles may be cut short or be the first messages), each row starting with its agent's letter icon, as in the session list: a C on orange for Claude Code, an X on green for Codex and an O on blue for OpenCode, the square filled with a white letter, or a rounded frame with the letter in the agent's colour for a conversation that has stopped running. None has an activity dot, as all three have stopped. No row starts with an orange starburst, a knot of interlaced loops, a rounded box holding ">_" or curly braces round a dot.` });
      } else {
        await shot('agent-logos-06-conversations-dark', { on: page, part: PANEL, features: ['agent logos'],
          expect: 'The same Conversations view in a dark theme: the orange C, the green X and the blue O letter icons, each clear on the dark panel, with no activity dot and no official logo.' });
      }
    }
    await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});

    // AL4. The history list, in the chat sidebar's page as Session History opens it: each row starts with its agent's
    // packed logo.
    const side = await ext('return api.test.sidebar();').catch(() => null);
    const sidePart = side && side.viewId === 'agentTower.chat.sidebarSecondary' ? '#workbench\\.parts\\.auxiliarybar' : SIDEBAR;
    const listOpen = () => { const b = document.querySelector('.hl-root'); return !!b && !b.hidden; };
    const readHistory = (f) => f.evaluate(() => {
      const box = document.querySelector('.hl-root');
      if (!box || box.hidden) return null;
      return [...box.querySelectorAll('.sl-row')].map((r) => { const img = r.querySelector('img.sl-logo-img');
        return { title: (r.querySelector('.sl-title') || {}).textContent || '', src: img ? img.getAttribute('src') || '' : '' }; });
    });
    for (const which of ['light', 'dark']) {
      await theme(which);
      await call('return vscode.commands.executeCommand("agentTower.chat.showHistory");').catch(() => {});
      const hf = await frameWith(listOpen, undefined, 15000);
      const hist = hf ? await until(async () => {
        const r = await readHistory(hf).catch(() => null);
        return r && AGENTS.every((a) => r.some((x) => x.src === WANT[a][which])) ? r : null;
      }, 20000) : null;
      check(!!hist, `logos, ${which} theme: the history list draws each agent's conversation with its packed logo`,
        (hist || (hf ? await readHistory(hf).catch(() => null) : null) || []).map((x) => ({ title: x.title, logo: AGENTS.find((a) => WANT[a][which] === x.src) || (x.src ? 'another image' : 'none') })));
      await page.mouse.move(5, 5);
      await clear();
      if (which === 'light') {
        await shot('agent-logos-07-history-light', { on: page, part: sidePart, features: ['agent logos'],
          expect: 'The chat sidebar in a light theme with its history list open at its top: a search field reading "Search conversations", a line counting what runs, and rows for the conversations of the folder, one of Claude Code, one of Codex and one of OpenCode among them (titled after their agents or with their first messages). The Claude Code row starts with the orange starburst, the Codex row with the knot of interlaced loops in black, the OpenCode row with the upright frame, near black. No row starts with ">_" in a rounded box or with curly braces round a dot.' });
      } else {
        await shot('agent-logos-08-history-dark', { on: page, part: sidePart, features: ['agent logos'],
          expect: 'The same history list in a dark theme: the orange starburst, Codex\'s knot now in white and OpenCode\'s frame near white, each clear on the dark list.' });
      }
      await call('return vscode.commands.executeCommand("agentTower.chat.hideHistory");').catch(() => {});
      if (hf) await until(async () => !(await hf.evaluate(listOpen).catch(() => false)) || null, 5000);
    }
    await call('await vscode.commands.executeCommand("workbench.action.closeSidebar"); await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});

    // AL5. A new Claude Code and a new Codex conversation's empty pages: the wordmark's mark is the agent's packed logo;
    // each of the latest conversations under it starts, on the Claude Code page, with its agent's letter icon as the
    // session list draws it beside a conversation with no tab (framed, in the agent's colour), and on the Codex page
    // with its agent's packed logo.
    const wantMark = { claude: CLAUDE_PATH, codex: `d="${CODEX_PATH}"`, opencode: 'M180 60H60V240H180V60ZM240 300H0V0H240V300Z' };
    /* A Claude Code page's wordmark is the official one, with the starburst first. */
    const ownMark = (a, e, ok) => (a === 'claude' ? e.art && e.markShown.length === 1 && e.markShown[0].startsWith(`<path d="${WORDMARK_STAR}" fill="#D97757">`) : !e.art && ok(a, e.markShown));
    const AGENT_OF = { 'Claude Code': 'claude', Codex: 'codex', OpenCode: 'opencode' };
    for (const [agent, command] of [['claude', 'newClaudeConversation'], ['codex', 'newCodexConversation']]) {
      const known = ((await tabs()) || []).map((x) => x.id);
      await call(`return vscode.commands.executeCommand("agentTower.chat.${command}");`);
      const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      if (!check(!!id, `logos: another New ${NAMES[agent]} Conversation opens an empty page`)) continue;
      made.push(id);
      const f = await pageOf(id);
      if (!check(!!f, `logos: the new ${NAMES[agent]} conversation's page is drawn`)) continue;
      for (const which of ['light', 'dark']) {
        await theme(which);
        const empty = await until(async () => {
          const e = await f.evaluate(readEmpty).catch(() => null);
          const fill = which === 'light' ? 'fill="black"' : 'fill="white"';
          const ok = (a, drawn) => drawn.length === 1 && drawn[0].includes(wantMark[a]) && (a !== 'codex' || drawn[0].includes(fill));
          /* The session list's framed letter icon of agent `a` in this theme: its frame's colour and its letter. */
          const framed = (a, drawn) => {
            const d = tabDrawings(CHAT_ROOT, a).closed[which];
            const colour = (/stroke="(#[0-9a-f]{6})"/i.exec(d) || [])[1] || '';
            const letter = (/<path d="([^"]+)"/.exec(d) || [])[1] || '';
            return drawn.length === 1 && !!colour && !!letter && drawn[0].toLowerCase().includes(`stroke="${colour.toLowerCase()}"`) && drawn[0].includes(`d="${letter}"`);
          };
          const rowOk = agent === 'codex' ? ok : framed;
          return e && e.light === (which === 'light') && ownMark(agent, e, ok) && e.rows.length >= 3
            && e.rows.every((r) => rowOk(AGENT_OF[r.agent], r.drawn)) && new Set(e.rows.map((r) => r.agent)).size >= 3 ? e : null;
        }, 20000);
        const seen = empty || await f.evaluate(readEmpty).catch(() => null);
        check(!!empty, `logos, ${which} theme: a new ${NAMES[agent]} conversation's wordmark is ${agent === 'claude' ? 'Claude Code\'s official one' : 'its packed logo and its name'}, and each of the latest conversations under it starts with ${agent === 'codex' ? `its agent's logo, ${which === 'light' ? 'Codex\'s in black' : 'Codex\'s in white'}` : 'its agent\'s framed letter icon, as the session list draws it'}`,
          seen && { agent: seen.agent, mark: seen.markShown.map((d) => d.slice(0, 60)), rows: seen.rows.map((r) => ({ agent: r.agent, title: r.title, drawn: r.drawn.map((d) => d.slice(0, 60)) })) });
        const rows = seen ? seen.rows.map((r) => `"${r.title}" (${r.agent})`).join(', ') : '';
        const logo = agent === 'claude' ? 'Claude Code\'s official wordmark: its orange starburst followed by "Claude Code" in its own serif lettering'
          : `the knot of six interlaced loops of Codex's logo, in ${which === 'light' ? 'black' : 'white'}, followed by "Codex" in large serif letters`;
        await page.mouse.move(5, 5);
        await clear();
        const expect = `A new ${NAMES[agent]} conversation's chat tab in a ${which} theme, empty: in the middle the wordmark, ${logo}; under it the folder's latest conversations, ${rows}, each row starting with ${agent === 'codex' ? `its agent's logo (Claude Code's orange starburst, Codex's knot in ${which === 'light' ? 'black' : 'white'}, OpenCode's upright frame ${which === 'light' ? 'near black' : 'near white'})`
          : "its agent's letter icon as the session list draws it, a letter in a thin rounded frame both in the agent's colour (Claude Code's orange C, Codex's green X, OpenCode's blue O)"} and ending with how long ago. Nowhere a rounded box holding ">_" or curly braces round a dot. The message box is at the bottom.`;
        if (agent === 'claude' && which === 'light') await shot('agent-logos-09-claude-empty-light', { on: page, part: EDITOR, features: ['agent logos'], expect });
        else if (agent === 'claude') await shot('agent-logos-10-claude-empty-dark', { on: page, part: EDITOR, features: ['agent logos'], expect });
        else if (which === 'light') await shot('agent-logos-11-codex-empty-light', { on: page, part: EDITOR, features: ['agent logos'], expect });
        else await shot('agent-logos-12-codex-empty-dark', { on: page, part: EDITOR, features: ['agent logos'], expect });
      }
      /* The Claude Code page with the system's colours forced: each of its marks still shows, the letter icons of the
         other agents' rows among them, which keep their own colours unless a rule gives them one (lib/forced-sweep.js). */
      if (agent === 'claude') {
        const inSight = await f.evaluate(() => [...document.querySelectorAll('#recent .recent-row .recent-mark')]
          .filter((m) => { const b = m.getBoundingClientRect(); return m.getClientRects().length > 0 && b.bottom > 0 && b.top < innerHeight; })
          .map((m) => m.getAttribute('data-agent'))).catch(() => []);
        if (check(inSight.some((a) => a && a !== NAMES.claude), 'logos: on the new Claude Code conversation\'s empty page another agent\'s row and its letter icon are in sight', inSight)) {
          try { await FS.sweep({ page, check }, f, 'a new Claude Code conversation\'s empty page, its latest conversations those of three agents'); }
          finally { await page.emulateMedia({ forcedColors: 'none' }).catch(() => {}); }
        }
      }
      await closeTab(id);
    }

    // AL6. The editor title bar of a text file: the Agent Tower button and the Codex button with Codex's logo in one
    // colour, while the Agent Tower button opens a tab, as Agent Tower: Open drawn as the figure of Agent Tower's
    // Marketplace icon, and while it opens the sidebar, as Open the Chat Sidebar drawn as the views' icon.
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    await call('const d = await vscode.workspace.openTextDocument({ content: "A text file whose title bar has the buttons.\\n" }); await vscode.window.showTextDocument(d, { preview: false }); return true;');
    const iconOf = (label) => page.evaluate((l) => {
      const a = document.querySelector(`.editor-group-container.active .editor-actions .action-label[aria-label^="${l}"]`);
      return a ? getComputedStyle(a).backgroundImage || '' : null;
    }, label);
    const bars = [
      ['tab', 'Agent Tower: Open', 'New Codex Conversation in a Tab', 'open',
        "the figure of Agent Tower's Marketplace icon in outline, a panel on top with its lower corners cut off and two panels below it, left and right, with their inner upper corners cut off, the three joined by short lines"],
      ['sidebar', 'Open the Chat Sidebar', 'Agent Tower: Open Codex Sidebar', 'editor-title',
        "the icon of Agent Tower's views, three small circles one above another on the left joined by short lines, each with a long line to its right, like a list"],
    ];
    for (const [where, ours, codex, file, looks] of bars) {
      await setting('agentTower.chat.tabBarButton', where === 'tab' ? undefined : where);
      for (const which of ['light', 'dark']) {
        await theme(which);
        const icons = await until(async () => {
          const o = await iconOf(ours).catch(() => null), c = await iconOf(codex).catch(() => null);
          return o && c && o.includes(`/${file}-${which}.svg`) && c.includes(`/editor-title-codex-${where === 'tab' ? 'new-' : ''}${which}.svg`) ? { ours: o, codex: c } : null;
        }, 20000);
        check(!!icons, `logos, ${which} theme, the Agent Tower button opening ${where === 'tab' ? 'a tab' : 'the sidebar'}: ${ours} draws ${where === 'tab' ? "the figure of Agent Tower's Marketplace icon" : "the views' icon"} and ${codex} Codex's logo${where === 'tab' ? ' with a plus' : ''}, the files of the ${which} theme`,
          icons || { ours: await iconOf(ours).catch(() => null), codex: await iconOf(codex).catch(() => null) });
        await page.mouse.move(5, 5);
        await clear();
        const expect = `The tab row of a text file in a ${which} theme. At its right end, among the editor's own buttons (split editor, "..."), are two buttons this extension adds: "${ours}", drawn as ${looks}; and "${codex}", drawn as Codex's logo, a knot of six interlaced loops, filled in one colour${where === 'tab' ? ', with a small plus in a round gap cut into its lower right corner' : ''}. Both are ${which === 'light' ? 'dark grey' : 'light grey'} like the buttons beside them, about their size, and neither is an upright rectangular frame or curly braces round a dot.${where === 'tab' ? '' : ' The Codex button is the plain logo here, with no plus, under another command; the Agent Tower button does not: opening a tab it is drawn as three panels, opening the sidebar as this list. Which command a button runs shows only in its hover, which is not open here.'}`;
        if (where === 'tab' && which === 'light') await shot('agent-logos-13-title-tab-light', { on: page, part: TAB_ROW, features: ['agent logos'], expect });
        else if (where === 'tab') await shot('agent-logos-14-title-tab-dark', { on: page, part: TAB_ROW, features: ['agent logos'], expect });
        else if (which === 'light') await shot('agent-logos-15-title-sidebar-light', { on: page, part: TAB_ROW, features: ['agent logos'], expect });
        else await shot('agent-logos-16-title-sidebar-dark', { on: page, part: TAB_ROW, features: ['agent logos'], expect });
      }
    }
    await setting('agentTower.chat.tabBarButton', undefined).catch(() => {});

    // AL7. Each agent's empty page at the width the Claude Code panel's was measured at, beside an empty editor group: the
    // wordmark's name in the strong ink, and Recent sessions at most 26em wide and centred, its heading and times at 12/13
    // of the chat's text in the quiet ink worked out from the colour shown under the page, its titles in the reading ink,
    // its rows of 4px 8px with 6px corners one under another at a line height of 1.6, in the eight themes the panel was
    // measured in, each ink the same on the three agents' pages; the wordmark's top where the panel puts its own, and
    // still there once the message box is taller.
    /* The text file of AL6 has unsaved words: put back and closed, so that closing the editors asks nothing. */
    await call(`for (const d of vscode.workspace.textDocuments.filter((x) => x.isUntitled && x.isDirty)) {
        await vscode.window.showTextDocument(d, { preview: false }); await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor"); }
      await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;`).catch(() => {});
    /* A second OpenCode conversation with its first message answered, so that each empty page below has two rows under
       Recent sessions whichever of AL1's other conversations the folder's list still holds once their tabs are closed:
       a stand-in lists only the conversations its own program started while it runs, the fake backend keeps OpenCode's. */
    {
      const known = ((await tabs()) || []).map((x) => x.id);
      await call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");');
      const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      const f = id ? await pageOf(id) : null;
      if (f) { made.push(id); await f.fill('#input', ASKS.opencode); await f.press('#input', 'Enter'); }
      const answered = f ? await until(async () => { const v = await snapshot(id); return v && v.activity === 'stopped' && Number(v.lastReplyAt) > 0 ? v : null; }, 60000, 500) : null;
      check(!!answered, 'empty look: a second OpenCode conversation\'s first message is answered, for two rows under each empty page\'s Recent sessions', { id, snapshot: id ? await snapshot(id) : null });
      if (id) { await ext('return api.test.rename(arg.id, arg.title);', { id, title: 'Second OpenCode chat' }).catch(() => false); await closeTab(id); }
    }
    const share = (px) => page.evaluate((w) => { const e = document.querySelector('#workbench\\.parts\\.editor'); const all = e ? e.getBoundingClientRect().width : 0;
      return all > 0 ? Math.min(0.8, Math.max(0.1, w / all)) : 0.25; }, px);
    const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
    /* The leftmost editor group, the chat's, marked for its pictures. */
    const markGroup = () => page.evaluate(() => {
      const groups = [...document.querySelectorAll('#workbench\\.parts\\.editor .editor-group-container')];
      for (const g of groups) g.removeAttribute('data-test-look');
      const left = groups.sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x)[0];
      if (left) left.setAttribute('data-test-look', '');
      return !!left;
    });
    /* The pictures: each agent's page in Dark 2026, Claude Code's in Light 2026 and Default High Contrast, and Codex's
       in Monokai, whose side bar's colour is not its editor's. */
    const PICTURED = ['claude Dark 2026', 'codex Dark 2026', 'opencode Dark 2026', 'claude Light 2026', 'claude Default High Contrast', 'codex Monokai'];
    const picture = (key, opts) => {
      if (key === 'claude Dark 2026') return shot('agent-logos-17-empty-look-claude-dark', opts);
      if (key === 'codex Dark 2026') return shot('agent-logos-18-empty-look-codex-dark', opts);
      if (key === 'opencode Dark 2026') return shot('agent-logos-19-empty-look-opencode-dark', opts);
      if (key === 'claude Light 2026') return shot('agent-logos-20-empty-look-claude-light', opts);
      if (key === 'claude Default High Contrast') return shot('agent-logos-21-empty-look-claude-hc', opts);
      return shot('agent-logos-22-empty-look-codex-monokai', opts);
    };
    /* A theme of LOOK_THEMES, once the workbench has it. */
    const lookTheme = async (th) => {
      await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', th.name);
      await until(() => page.evaluate((c) => { const wb = document.querySelector('.monaco-workbench'); return !!wb && wb.classList.contains(c); }, th.cls), 10000);
      await sleep(600);
    };
    /* Each theme's inks on each agent's page, to hold the three pages' against each other. */
    const inksOf = {};
    /* One editor group, so that the new conversation opens in the one the layout below puts at the left. */
    const oneGroup = () => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{}] }); return true;').catch(() => {});
    for (const [agent, command] of [['claude', 'newClaudeConversation'], ['codex', 'newCodexConversation'], ['opencode', 'newOpenCodeConversation']]) {
      await oneGroup();
      const known = ((await tabs()) || []).map((x) => x.id);
      await call(`return vscode.commands.executeCommand("agentTower.chat.${command}");`);
      const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      if (!check(!!id, `empty look: another New ${NAMES[agent]} Conversation opens an empty page`)) continue;
      made.push(id);
      /* The chat's group LOOK_WIDTH wide: the share of the editor area for it, set again from the width it took. */
      let f = null, vw = 0;
      for (let tries = 0, left = await share(LOOK_WIDTH); tries < 3; tries++) {
        await layout(left);
        f = await pageOf(id);
        vw = f ? await until(() => f.evaluate(() => document.documentElement.clientWidth).catch(() => 0), 5000) || 0 : 0;
        if (!vw || Math.abs(vw - LOOK_WIDTH) <= LOOK_SLACK) break;
        left = Math.min(0.8, Math.max(0.1, left * LOOK_WIDTH / vw));
      }
      if (!check(!!f && Math.abs(vw - LOOK_WIDTH) <= LOOK_SLACK, `empty look: the new ${NAMES[agent]} conversation's page is about ${LOOK_WIDTH} pixels wide`, { vw })) { await closeTab(id); continue; }
      for (const th of LOOK_THEMES) {
        const which = th.kind;
        await lookTheme(th);
        const ready = await until(async () => {
          const v = await f.evaluate(readLook).catch(() => null);
          return v && v.body.split(' ').includes(th.body) && !lookOff(v, which).length && !placeOff(v).length ? v : null;
        }, 15000);
        const seen = ready || await f.evaluate(readLook).catch(() => null);
        const off = lookOff(seen, which);
        if (seen && seen.head && seen.row && seen.row.meta && seen.list) {
          console.log(`  note  empty look, ${agent} ${th.name}, ${seen.vw}x${seen.vh}px: name rgb(${seen.name}); heading ${seen.head.fs}px rgb(${seen.head.color}) at ${seen.head.x}; `
            + `list at ${seen.list.x}, ${seen.list.w} wide; rows ${seen.rows.map((r) => `${r.y}+${r.h}`).join(' ')}, padding ${seen.row.pad}, corners ${seen.row.radius}; `
            + `title rgb(${seen.row.title}) at ${seen.row.titleX}; time ${seen.row.meta.fs}px rgb(${seen.row.meta.color}); theme fg rgb(${seen.fg}) page rgb(${seen.bg}) description rgb(${seen.desc}); `
            + `wordmark at ${seen.wordmark && seen.wordmark.y} under a header ending at ${seen.headBottom}, the panel's ${Math.round(panelWordmarkTop(seen) * 100) / 100}`);
          (inksOf[th.name] = inksOf[th.name] || {})[agent] = { name: seen.name, head: seen.head.color, title: seen.row.title, time: seen.row.meta.color };
        }
        check(!off.length, `empty look, ${th.name}, a ${NAMES[agent]} page ${seen ? seen.vw : '?'} pixels wide: the wordmark's name in the Claude Code panel's strong ink and Recent sessions in its list's inks, sizes and box, on the colour shown under the page`,
          { off, seen: seen && { fg: seen.fg, bg: seen.bg, desc: seen.desc, name: seen.name, head: seen.head, row: seen.row, list: seen.list, rows: seen.rows } });
        const place = placeOff(seen);
        check(!place.length, `empty look, ${th.name}, a ${NAMES[agent]} page ${seen ? seen.vh : '?'} pixels high: the wordmark's top where the Claude Code panel puts its own`,
          { place, seen: seen && { vh: seen.vh, headBottom: seen.headBottom, above: seen.above, late: seen.late, welcome: seen.welcome, wordmark: seen.wordmark, chatFs: seen.chatFs } });
        if (th === LOOK_THEMES[0]) {
          /* The ring of a conversation with nothing used yet: 6% of it drawn at its top on a Claude Code or OpenCode
             page, as the Claude Code panel draws a new conversation's ring, and none on a Codex page. Focus view, when
             off, has its glyph at 0.6 opacity on those two pages and the button itself, with its focus ring, at
             full opacity like the About button beside it. */
          const foot = await f.evaluate(readFoot).catch(() => null);
          if (agent === 'codex') check(!!foot && !foot.drawn, 'empty look: a new Codex conversation\'s context ring shows no usage', foot);
          else {
            check(!!foot && foot.drawn && foot.dash === '6 100', `empty look: a new ${NAMES[agent]} conversation's ring draws its least share, 6 of its hundredths, before anything is used, as the Claude Code panel's`, foot);
            check(!!foot && (!foot.focus || (foot.focus.pressed !== 'true' && foot.focus.glyph === '0.6' && foot.focus.opacity === '1'
              && (foot.focus.infoAt == null || foot.focus.drawnAt === foot.focus.infoAt))),
              `empty look: a new ${NAMES[agent]} conversation's Focus view button is off, its glyph at 0.6 opacity and the button itself at full opacity, so that its focus ring is as strong as the About button's beside it`, foot);
          }
        }
        if (!PICTURED.includes(`${agent} ${th.name}`)) continue;
        await page.mouse.move(5, 5);
        await clear();
        await markGroup();
        const ink = which === 'light' ? 'a near black a little darker than the titles' : which === 'hc' ? 'white, as the titles are' : 'a near white a little brighter than the titles';
        const logo = agent === 'claude' ? 'Claude Code\'s official wordmark, its orange starburst followed by "Claude Code" in its own serif lettering'
          : `${agent === 'codex' ? `Codex's knot of six interlaced loops in ${which === 'light' ? 'black' : 'white'}` : 'OpenCode\'s upright frame'} followed by "${NAMES[agent]}" in large serif letters laid out as the Claude Code wordmark's are, the capitals a little shorter than the logo and standing a little above its bottom`;
        await picture(`${agent} ${th.name}`, { on: page, part: '[data-test-look]', features: ['empty page look'],
          expect: `A new ${NAMES[agent]} conversation's chat tab in the ${th.name} theme, a little under 400 pixels wide, empty. Centred across the page and a little above its middle, the wordmark: ${logo}, the name in ${ink}. Under it "Recent sessions" in small ${which === 'hc' ? 'light' : 'grey'} letters, then the folder's latest conversations${seen && seen.titles ? `, ${seen.titles.map((x) => `"${x}"`).join(', ')},` : ''} one row right under another with no space between them, ${seen && seen.row && !seen.row.mark ? 'each' : 'each starting with an agent\'s small logo, then'} its title${which === 'hc' ? '' : ` in a stronger colour than the heading (${which === 'light' ? 'darker' : 'lighter'})`} and at its right end how long ago, in small letters like the heading's. The heading's letters line up with the rows' ${seen && seen.row && !seen.row.mark ? 'titles' : 'logos'}, both about 35 pixels from the page's left side, and the times end about 35 pixels from its right side; no row is framed or filled, and no title is cut short at this width but the longest. The message box is at the bottom, and no dialog covers or dims the page.` });
      }
      /* A message box four lines high: the wordmark stays where it was. */
      const before = await f.evaluate(readLook).catch(() => null);
      await f.fill('#input', 'One\nTwo\nThree\nFour').catch(() => {});
      const grown = await until(async () => { const v = await f.evaluate(readLook).catch(() => null); return v && before && v.formTop < before.formTop - 20 ? v : null; }, 5000);
      const tall = grown || await f.evaluate(readLook).catch(() => null);
      check(!!grown && !!before && !!before.wordmark && !!tall.wordmark && Math.abs(tall.wordmark.y - before.wordmark.y) <= 0.5,
        `empty look: a ${NAMES[agent]} page's wordmark stays where it is while the message box grows by three lines`,
        { box: before && tall && [before.formTop, tall.formTop], wordmark: before && tall && [before.wordmark, tall.wordmark] });
      await f.fill('#input', '').catch(() => {});
      /* AL7c. A Claude Code page's wordmark as high as the panel's at two widths, a row of Recent sessions under the
         pointer as the panel lights it, and the rows' times moving on (lib/claude-empty-page.js). */
      if (agent === 'claude') {
        await require('./claude-empty-page').run({ page, id, check, shot, until, lookTheme, themes: LOOK_THEMES, share, layout, pageOf, clear, markGroup, width: LOOK_WIDTH, slack: LOOK_SLACK });
      }

      // AL7b. The same page in Dark 2026 on shorter pages, its group split under it: the words give way as the Claude
      // Code panel's do, Recent sessions cut away whole once it has no room (shortOff); with sixteen lines the box
      // grows as far as the panel lets its own (Codex's on a Codex page), its words then scrolling, and the words over
      // it give way as the panel's do. In the two high contrast themes, the send button with nothing to send has a
      // dashed edge in the theme's contrast border and no fill on every agent's page, as on the panel.
      await lookTheme(LOOK_THEMES[0]);
      const split = (left, part) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg[0], groups: [{ size: arg[1] }, { size: 1 - arg[1] }] }, { size: 1 - arg[0] }] }); return true;', [left, part]);
      /* The editor groups' boxes in the workbench, left to right then top to bottom. */
      const groupBoxes = () => page.evaluate(() => [...document.querySelectorAll('#workbench\\.parts\\.editor .editor-group-container')]
        .map((g) => g.getBoundingClientRect()).sort((a, b) => a.x - b.x || a.y - b.y).map((r) => [r.x, r.y, r.width, r.height])).catch(() => null);
      /* The chat's group `wantW` by `wantH` pixels of page, the share of the editor area for each set again from what it
         took, its height's from the groups' pixels (groupShare). `tried` gets each try's shares, the page's width and
         height and the groups' boxes, for the check to show when no try comes close enough. */
      const fit = async (wantW, wantH, tried) => {
        let left = await share(wantW), part = Math.min(0.95, wantH / 900);
        for (let tries = 0; tries < 10; tries++) {
          await split(left, part);
          const g = await pageOf(id);
          const d = g ? await until(() => g.evaluate(() => [document.documentElement.clientWidth, window.innerHeight]).catch(() => null), 5000) : null;
          const groups = await groupBoxes();
          tried.push({ left: Math.round(left * 1e4) / 1e4, part: Math.round(part * 1e4) / 1e4, page: d, groups });
          if (!d) return null;
          if (Math.abs(d[0] - wantW) <= LOOK_SLACK && Math.abs(d[1] - wantH) <= 1) return g;
          left = Math.min(0.8, Math.max(0.1, left * wantW / d[0]));
          part = groupShare(part, wantH, d[1], groups);
        }
        return null;
      };
      /* The top left editor group, the chat's, marked for its pictures. */
      const markTopLeft = () => page.evaluate(() => {
        const groups = [...document.querySelectorAll('#workbench\\.parts\\.editor .editor-group-container')];
        for (const g of groups) g.removeAttribute('data-test-look');
        const at = (g) => g.getBoundingClientRect();
        const first = groups.sort((a, b) => at(a).x - at(b).x || at(a).y - at(b).y)[0];
        if (first) first.setAttribute('data-test-look', '');
        return !!first;
      });
      const shortSay = (v) => v && `${v.vw}x${v.vh}px: log ${v.welcome && v.welcome.y} to ${v.welcome && v.welcome.bottom}, box at ${v.formTop}; wordmark at ${v.wordmark && v.wordmark.y}; `
        + `Recent sessions ${v.list ? `${v.list.h} high at ${v.list.x},${v.list.y}` : 'none'}, ${v.listShown ? 'drawn' : 'not drawn'}; words ${v.words && v.words.h} high; cell ${v.cell}px`;
      for (const [w0, h0] of [[LOOK_WIDTH, 425], [LOOK_WIDTH, 384], [LOOK_WIDTH, 300], [LOOK_WIDTH, 217], [541, 384]]) {
        const tried = [];
        const g = await fit(w0, h0, tried);
        if (!check(!!g, `short empty page: the ${NAMES[agent]} page about ${w0} by ${h0} pixels`, { tried })) continue;
        const ready = await until(async () => { const v = await g.evaluate(readShort).catch(() => null); return v && !shortOff(v).length ? v : null; }, 8000);
        const seen = ready || await g.evaluate(readShort).catch(() => null);
        const off = shortOff(seen);
        if (seen) console.log(`  note  short empty page, ${agent} ${shortSay(seen)}`);
        check(!off.length, `short empty page, a ${NAMES[agent]} page ${seen ? `${seen.vw} by ${seen.vh}` : '?'} pixels: the words give way as the Claude Code panel's do, the wordmark where the panel's goes and Recent sessions ${seen && !seen.listShown ? 'cut away whole' : 'whole over the message box'}`,
          { off, seen });
        if (agent !== 'claude' || w0 !== LOOK_WIDTH || h0 === 384) continue;
        await page.mouse.move(5, 5);
        await clear();
        await markTopLeft();
        const opts = { on: page, part: '[data-test-look]', features: ['short empty page'] };
        if (h0 === 425) {
          await shot('agent-logos-31-short-claude-425', { ...opts, expect: 'A new Claude Code conversation\'s chat tab in the Dark 2026 theme, a little under 400 pixels wide and a little over 400 high, empty. The wordmark, Claude Code\'s official one with its orange starburst and "Claude Code" in its own serif lettering, centred across the page well above its middle; under it "Recent sessions" and three rows of the latest conversations, the last row ending a little under 30 pixels over the message box, which is at the bottom; no row is behind the box.' });
        } else if (h0 === 300) {
          await shot('agent-logos-32-short-claude-300', { ...opts, expect: 'The same chat tab 300 pixels high, with a lower header: only the wordmark, centred across the page in the room between the header and the message box, a little over it; no "Recent sessions" and no rows anywhere, none behind the box.' });
        } else {
          await shot('agent-logos-33-short-claude-217', { ...opts, expect: 'The same chat tab about 217 pixels high: the header, the wordmark right under it, centred across the page, and the message box at the bottom with its words a single short line; nothing else, and nothing behind the box.' });
        }
      }
      {
        await layout(await share(LOOK_WIDTH));
        const g = (await pageOf(id)) || f;
        await g.fill('#input', Array.from({ length: 16 }, (_, i) => `line ${i + 1}`).join('\n')).catch(() => {});
        const grown = await until(async () => { const v = await g.evaluate(readShort).catch(() => null); return v && v.input && v.input.scroll > v.input.h + 10 && !shortOff(v).length ? v : null; }, 6000);
        const v = grown || await g.evaluate(readShort).catch(() => null);
        const most = v && v.input ? (agent === 'codex' ? Math.min(0.25 * v.vh, Math.max(v.input.lh, Math.floor(0.25 * v.vh / v.input.lh) * v.input.lh)) : 0.36 * v.vh) + v.input.pad : 0;
        if (v && v.input) console.log(`  note  sixteen lines, ${agent} ${v.vw}x${v.vh}px: the box's words ${v.input.h} high of ${v.input.scroll}, at most ${Math.round(most * 10) / 10}; ${shortSay(v)}`);
        check(!!v && !!v.input && v.input.scroll > most && Math.abs(v.input.h - most) <= 0.6,
          `sixteen lines: a ${NAMES[agent]} page's message box grows to ${agent === 'codex' ? 'a quarter of the page\'s height in whole lines, as Codex\'s' : '36% of the page\'s height, as the Claude Code panel\'s'}, and its words scroll past that`, v && { input: v.input, vh: v.vh, most });
        const off = shortOff(v);
        check(!off.length, `sixteen lines: the words over a ${NAMES[agent]} page's taller message box give way as the Claude Code panel's do`, { off, seen: v });
        if (agent === 'claude') {
          await page.mouse.move(5, 5);
          await clear();
          await markGroup();
          await shot('agent-logos-34-tall-box-claude', { on: page, part: '[data-test-look]', features: ['message box height'],
            expect: 'A new Claude Code conversation\'s chat tab in the Dark 2026 theme, a little under 400 pixels wide, with sixteen lines "line 1" to "line 16" typed in the message box. The box\'s words take a little over a third of the page\'s height and show a scroll bar at their right, the last lines in view; over the box the wordmark and Recent sessions, moved up from where they stand over an empty box, the last row a little under 30 pixels over the box.' });
        }
        await g.fill('#input', '').catch(() => {});
        for (const th of LOOK_THEMES.filter((x) => x.kind === 'hc')) {
          await lookTheme(th);
          const ready = await until(async () => { const x = await g.evaluate(readShort).catch(() => null); return x && x.body.split(' ').includes(th.body) && x.send && x.send.empty ? x : null; }, 10000);
          const x = ready || await g.evaluate(readShort).catch(() => null);
          const s = x && x.send;
          if (s) console.log(`  note  send button, ${agent} ${th.name}: ${s.width} ${s.style} rgb ${s.edge} (contrast border ${x.contrast}, a 1px line ${x.hair}), fill ${s.fill}, opacity ${s.opacity}`);
          /* This holds on a Codex page too, where codex-101-all draws the empty send button as the other pages do
             (chat.css). */
          check(!!s && s.empty && s.style === 'dashed' && s.width === x.hair && s.edge === x.contrast && /^(transparent|rgba\(0, 0, 0, 0\))$/.test(s.fill) && s.opacity === '1',
            `send button, ${th.name}: a ${NAMES[agent]} page's send button with nothing to send has a 1px dashed edge in the theme's contrast border and no fill, as the Claude Code panel's`, x && { send: s, contrast: x.contrast, hair: x.hair });
          if (agent !== 'claude') continue;
          await page.mouse.move(5, 5);
          await clear();
          await markGroup();
          const light = th.body === 'vscode-high-contrast-light';
          const ring = light ? 'dark blue' : 'light blue';
          const pic = { on: page, part: '[data-test-look]', features: ['send button high contrast'],
            expect: `A new Claude Code conversation's chat tab in the ${th.name} theme, empty, the message box at the bottom with nothing typed. At the right end of its row of buttons the send button: a small square with rounded corners, its edge a ${ring} dashed line, nothing filling it, its upward arrow a dim grey; it is not a solid square or a filled block.` };
          if (light) await shot('agent-logos-36-send-hc-light-claude', pic);
          else await shot('agent-logos-35-send-hc-claude', pic);
        }
      }

      // AL8. The same page with its first message answered: the log's rows, the header's title and the message box
      // 16px from the page's sides, as the Claude Code panel's new look keeps its chat (16px, or the column centred in a
      // page wider than it), in dark, light and high contrast themes. A new Codex conversation's tab is taken over by
      // the thread Codex starts for its first message, so tabs() is read again to find the tab in front.
      await theme('dark');
      await f.fill('#input', ASKS[agent]).catch(() => {});
      await f.press('#input', 'Enter').catch(() => {});
      const answered = await until(async () => {
        const x = ((await tabs()) || []).find((y) => y.active);
        const s = x ? await snapshot(x.id) : null;
        return s && s.activity === 'stopped' && Number(s.lastReplyAt) > 0 ? x.id : null;
      }, 60000, 500);
      if (answered && answered !== id) made.push(answered);
      const g = answered ? (await pageOf(answered)) || f : f;
      if (check(!!answered, `page sides: the ${NAMES[agent]} conversation's first message is answered`, { tabs: await tabs() })) {
        for (const which of ['dark', 'light', 'hc']) {
          await theme(which);
          const sides = await until(async () => {
            const v = await g.evaluate(readSides, RAIL_NARROW).catch(() => null);
            return v && v.body.split(' ').includes(BODY[which]) && v.user && v.composer ? v : null;
          }, 15000);
          const v = sides || await g.evaluate(readSides, RAIL_NARROW).catch(() => null);
          /* Each edge is laid out to a whole device pixel, so it may be as much as half of one from where it is meant
             to be: half a CSS pixel, and more in a window zoomed out. A padding is laid out in 64ths of a device pixel
             and reads back that close to what it is set to (15.9975px for 16px at level -2). */
          const vw = v ? v.width : 0;
          const side = v ? Math.max(16, (vw - 1280) / 2) : 16;
          const near = v ? Math.max(0.5, 0.5 / v.dpr) : 0.5;
          const at = (x, want) => typeof x === 'number' && Math.abs(x - want) <= near;
          const pad = (x) => typeof x === 'string' && Math.abs(parseFloat(x) - side) < 0.05;
          if (v && v.composer) console.log(`  note  page sides, ${agent} ${which}, ${v.vw}px: log padding ${v.logPad}; your message at ${v.user && v.user.left}, the reply at ${v.reply && v.reply.left}; the header's title at ${v.headWords}; message box ${v.composer.left} to ${v.composer.right} (${Math.round((v.vw - v.composer.right) * 10) / 10} from the right)`);
          check(!!v && !!v.user && !!v.composer && pad(v.logPad) && at(v.user.left, side) && (!v.reply || at(v.reply.left, side)) && (v.headWords === null || at(v.headWords, side))
            && at(v.composer.left, side) && at(vw - v.composer.right, side),
          `page sides, ${which === 'hc' ? 'high contrast' : which} theme, ${agent === 'opencode' ? 'an' : 'a'} ${NAMES[agent]} page ${v ? v.vw : '?'} pixels wide: the log's rows and the header's title start ${side}px from the page's left side and the message box keeps ${side}px from both sides, as the Claude Code panel's new look keeps its chat`, v);
          /* Where the rows end on the right. A Claude Code or OpenCode page this narrow keeps no room for the rail
             (RAIL_NARROW): the rows end at the 16px margin the Claude Code panel's column has there, the scrollbar
             inside it, and the rail stands over their right end while it is in use. On a wider page they end 35px
             plus the scrollbar's width from the right, the rail's room. A Codex page's log keeps 44px for its rail
             beside the scrollbar (codex-chrome.css --cx-rail-room). */
          const roomless = agent !== 'codex' && !!v && v.narrow;
          const right = agent === 'codex' ? 44 + (v ? v.sb : 0) : roomless ? side : Math.max(side, 35 + (v ? v.sb : 0));
          if (agent !== 'codex') {
            /* Your message's words in the strong ink, as its time is, as the Claude Code panel's new look writes a
               message; in a dark or a light theme that is not the theme's foreground. */
            const ink = await g.evaluate(readOwnInk).catch(() => null);
            const eq = (a, b) => !!a && !!b && a.every((x, i) => Math.abs(x - b[i]) <= 1);
            check(!!ink && eq(ink.words, ink.strong) && eq(ink.words, ink.time) && (which === 'hc' || !eq(ink.words, ink.fg)),
              `page sides, ${which === 'hc' ? 'high contrast' : which} theme, ${agent === 'opencode' ? 'an' : 'a'} ${NAMES[agent]} page: your message's words in the strong ink, as its time${which === 'hc' ? '' : ', brighter or darker than the theme\'s foreground'}`, ink);
          }
          check(!!v && !!v.user && at(v.logRight, vw - right) && at(v.user.right, vw - right) && (!v.reply || at(v.reply.right, vw - right)),
            `page sides, ${which === 'hc' ? 'high contrast' : which} theme, ${agent === 'opencode' ? 'an' : 'a'} ${NAMES[agent]} page ${v ? v.vw : '?'} pixels wide: your message and the reply end ${right}px from the page's right side, ${agent === 'codex' ? 'the log\'s right padding and its scrollbar' : roomless ? 'level with the message box, the scrollbar counted in that margin, as the Claude Code panel\'s column there; a page this narrow keeps no room for the rail' : 'the rail\'s room, as the Claude Code panel\'s margin there is narrower'}`, v);
          await page.mouse.move(5, 5);
          await clear();
          await markGroup();
          const opts = { on: page, part: '[data-test-look]', features: ['page sides'],
            expect: `${agent === 'opencode' ? 'An' : 'A'} ${NAMES[agent]} conversation's chat tab in a ${which === 'hc' ? 'high contrast' : which} theme, a little under 400 pixels wide, with the message "${ASKS[agent]}" and the agent's answer under it. Your message and the answer start about 16 pixels from the page's left side, as the title in the header over them does, and the message box at the bottom keeps the same 16 pixels from both sides of the page; ${roomless ? 'your message\'s box ends, and the answer\'s lines wrap, about 16 pixels from the page\'s right side, level with the message box\'s right edge, the scrollbar inside that margin, and no buttons of the rail stand over them while the pointer is away. Not: a strip of about 45 pixels left empty at the right of the rows.' : 'to the right of the rows is the room the page keeps for the rail\'s buttons at its right edge and for the scrollbar.'} Nothing in the log is cut at the left.` };
          if (agent === 'claude' && which === 'dark') await shot('agent-logos-22-sides-claude-dark', opts);
          else if (agent === 'claude' && which === 'light') await shot('agent-logos-23-sides-claude-light', opts);
          else if (agent === 'claude') await shot('agent-logos-24-sides-claude-hc', opts);
          else if (agent === 'codex' && which === 'dark') await shot('agent-logos-25-sides-codex-dark', opts);
          else if (agent === 'codex' && which === 'light') await shot('agent-logos-26-sides-codex-light', opts);
          else if (agent === 'codex') await shot('agent-logos-27-sides-codex-hc', opts);
          else if (which === 'dark') await shot('agent-logos-28-sides-opencode-dark', opts);
          else if (which === 'light') await shot('agent-logos-29-sides-opencode-light', opts);
          else await shot('agent-logos-30-sides-opencode-hc', opts);
        }
      }
      if (answered && answered !== id) await closeTab(answered);
      await closeTab(id);
    }
    /* Each ink the same on the three agents' pages in each theme, as each is worked out from the same colours. */
    const near = (a, b) => !!a && !!b && a.every((c, i) => Math.abs(c - b[i]) <= 1);
    for (const th of LOOK_THEMES) {
      const by = inksOf[th.name] || {};
      const differ = ['codex', 'opencode'].flatMap((a) => ['name', 'head', 'title', 'time'].filter((k) => !by[a] || !by.claude || !near(by[a][k], by.claude[k])).map((k) => `${a} ${k}`));
      check(!differ.length, `empty look, ${th.name}: the wordmark's name, Recent sessions' heading, titles and times are in the same inks on the Claude Code, Codex and OpenCode pages`, { differ, inks: by });
    }
    await oneGroup();

    // AL9. Antigravity's logos, on the stand-in agy as its channel.
    {
      const agyWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.antigravity.channels").globalValue;');
      try {
        await call('await vscode.workspace.getConfiguration().update("agentTower.chat.antigravity.channels", arg, vscode.ConfigurationTarget.Global); return true;',
          [{ name: 'Stand-in', program: process.execPath, args: [AGY_STAND_IN], env: { FAKE_AGY_FIRST: String((Math.floor(Date.now() / 100) % 1e8) * 1000 + 1) } }]);
        const known = ((await tabs()) || []).map((x) => x.id);
        await call('return vscode.commands.executeCommand("agentTower.chat.newAntigravityConversation");');
        const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
        if (check(!!id, 'logos: New Antigravity Conversation opens a tab of its own', await tabs())) {
          made.push(id);
          const f = await pageOf(id);
          if (f) { await f.fill('#input', AGY_TITLE); await f.press('#input', 'Enter'); }
          const answered = await until(async () => { const s = await snapshot(id); return s && s.activity === 'stopped' && Number(s.lastReplyAt) > 0 ? s : null; }, 60000, 500);
          check(!!answered, 'logos: the Antigravity conversation\'s first message is answered', await snapshot(id));
          await call('await vscode.commands.executeCommand("workbench.view.extension.agentTowerSessions"); return true;');
          const list = await frameWith(() => !!document.querySelector('.sl-root .sl-new'));
          const rowSrc = () => list.evaluate((x) => { const r = document.querySelector(`.sl-section:not([data-key="closed"]) .sl-row[data-key='${JSON.stringify(['antigravity', x])}']`);
            const img = r && r.querySelector('img.sl-logo-img'); return r ? (img ? img.getAttribute('src') || '' : 'no image') : null; }, id).catch(() => null);
          for (const which of ['light', 'dark']) {
            await theme(which);
            if (!list) break;
            await until(() => list.evaluate((l) => document.body.classList.contains(l ? 'vscode-light' : 'vscode-dark'), which === 'light'), 15000);
            const row = await until(async () => ((await rowSrc()) === AGY_TAB[which] ? true : null), 20000, 300);
            check(!!row, `logos, ${which} theme: the session list's row of the Antigravity conversation starts with Antigravity's stopped icon, its white A on magenta`,
              { src: String(await rowSrc()).slice(0, 80), want: AGY_TAB[which].slice(0, 80) });
            await list.locator('.sl-new-agent').click();
            const menu = await until(() => list.evaluate(() => {
              const b = document.querySelector('.sl-ctx:not(.sl-ctx-sub)');
              return b ? [...b.querySelectorAll('.sl-ctx-item')].map((x) => { const img = x.querySelector('img.sl-logo-img'); return { label: x.textContent.trim(), src: img ? img.getAttribute('src') || '' : '' }; }) : null;
            }), 5000);
            const item = (menu || []).find((x) => x.label.startsWith('Antigravity'));
            check(!!item && item.src === AGY_TAB[which], `logos, ${which} theme: the New bar's agent menu has Antigravity with its white A on a filled magenta square`,
              (menu || []).map((x) => ({ label: x.label, filledA: x.src === AGY_TAB[which], framedA: x.src === ANTIGRAVITY_FRAME[which] })));
            await away();
            await clear();
            if (which === 'light') {
              await shot('agent-logos-37-antigravity-new-menu-light', { on: page, part: SIDEBAR, features: ['agent logos'],
                expect: `The session list in a light theme with the New bar's agent menu open: an Antigravity item whose icon is a white A on a filled magenta square, beside the white C, X and O on orange, green and blue squares of the other agents. Among the rows, "${AGY_TITLE}" (or its first words) starts with a filled magenta square holding a white A. Not: a grey circle with a letter.` });
            } else {
              await shot('agent-logos-38-antigravity-list-dark', { on: page, part: SIDEBAR, features: ['agent logos'],
                expect: `The same menu and list in a dark theme: Antigravity's white A on its filled magenta square in the menu, and the "${AGY_TITLE}" row's filled magenta square with a white A, each clear on the dark background. Not: a grey circle with a letter.` });
            }
            for (let i = 0; i < 3 && await list.evaluate(() => !!document.querySelector('.sl-ctx')); i++) await page.keyboard.press('Escape');
          }
          await call('await vscode.commands.executeCommand("agentTower.conversations.focus"); return true;').catch(() => {});
          for (const which of ['light', 'dark']) {
            await theme(which);
            const icons = await until(async () => { const r = await treeIcons().catch(() => null); return r && r.some((x) => letterOf(drawingOf(x.image), which, ['antigravity'])) ? r : null; }, 20000);
            const seenAgy = icons || await treeIcons().catch(() => []);
            check(!!icons && !seenAgy.some((x) => officialOf(drawingOf(x.image))), `letter icons, ${which} theme: the Conversations view's row of the Antigravity conversation draws Antigravity's letter icon, and no row an official logo`,
              seenAgy.map((x) => ({ label: x.label, icon: letterOf(drawingOf(x.image), which, [...AGENTS, 'antigravity']) || (officialOf(drawingOf(x.image)) ? 'an official logo' : String(x.image).slice(-80)) })));
            if (which === 'dark') {
              await away();
              await clear();
              await shot('agent-logos-39-antigravity-conversations-dark', { on: page, part: PANEL, features: ['agent logos'],
                expect: `Agent Tower's Conversations view in the panel at the bottom, in a dark theme: among its rows "${AGY_TITLE}" (or its first words), starting with Antigravity's letter icon, as in the session list: an A on magenta, the square filled with a white A, or a magenta frame with a magenta A once the conversation has stopped running, clear on the dark panel, with no activity dot. Not: a grey circle with a letter, or Antigravity's official mark.` });
            }
          }
          await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});
        }
      } finally {
        await call('await vscode.workspace.getConfiguration().update("agentTower.chat.antigravity.channels", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', agyWas === undefined ? null : agyWas).catch(() => {});
      }
    }
  } finally {
    for (const id of made) await closeTab(id);
    await w.close().catch(() => {});
  }
}

module.exports = { run, settings, WANT, panelInks, panelShortLayout, groupShare };
