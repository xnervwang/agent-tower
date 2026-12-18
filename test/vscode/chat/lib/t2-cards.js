// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the request card steps (lib/t2-cards-*.js) of test/vscode/chat/run.js share. open() starts a Claude Code
 * conversation in a tab of its own on the stand-in claude program (helper/claude-stand-in.js), through a channel of
 * agentTower.chat.claude.channels that names it and, when asked, a profile of stand-in-profiles/ for its control
 * requests; the folder is marked trusted as Claude Code records it, as lib/claude-bash.js does, and its close() puts the
 * channels and the tabs back. The readers say what a chat page shows of its open requests (cards()) and which of
 * Claude Code's proposed change diffs are open (diffTabs()); onDiffTab() brings one to the front by a click on its tab
 * and titleButton() clicks a button of the title bar of the editor in front.
 */
const fs = require('fs');
const path = require('path');
const { helpers } = require('./window');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const TURNS = path.join(__dirname, '..', 'helper', 'stand-in-turns');
const EDITOR = '#workbench\\.parts\\.editor';
/* What a chat page draws for a part it could not show. */
const BROKEN = /Something went wrong|Couldn't show this part|Error rendering content/;
/* Claude Code's proposed change diffs: the right side's scheme (chat/src/ui/chat-panel.js DIFF_SCHEME) and the end of
   their titles. */
const DIFF_SCHEME = 'agenttowerchat-diff';
const CLAUDE_TAB = ' · Claude Code';

/* Records, in the page, what it logs as an error and what it throws, from now on. */
function watchErrors() {
  if (window.__t2CardsErrors) return;
  const seen = [];
  window.__t2CardsErrors = seen;
  const said = (x) => (x && x.stack ? String(x.stack) : String(x));
  const error = console.error.bind(console);
  console.error = (...a) => { seen.push(a.map(said).join(' ').slice(0, 2000)); error(...a); };
  window.addEventListener('error', (e) => seen.push(`uncaught: ${said(e.error || e.message)}`.slice(0, 2000)));
  window.addEventListener('unhandledrejection', (e) => seen.push(`unhandled rejection: ${said(e.reason)}`.slice(0, 2000)));
}

/* What the page shows of each request still open, in the order of the log, and of its state: { status, cards, broken,
   errors, log }. Each card: its request id, its question (`label` and `tool`, with the font the file's name is drawn
   in: `toolFont` { mono, weight }), the subagent it comes from, the file line (`folder`, `effect`), the note of a review
   in the diff tab and the button beside it, the rows of its change ({ k: 'ctx' | 'add' | 'del' | 'gap', t, sign,
   height, cut, numbered }: the sign drawn before the line, the row's height, whether its line is cut off at its end
   with an ellipsis, whether it has a line number), whether the change is drawn without colour, its answers ({
   decision, key, text, shown, primary, bg, tip }: the colour behind it and its tooltip), whether View diff shows, and
   its place underlined in the second answer with that place's tooltip. */
function readCards() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  /* The sign before a row's line: its own element's text, or the content its style puts there. */
  const signOf = (r) => {
    const s = r.querySelector('.diff-sign');
    if (s && s.textContent.trim()) return s.textContent.trim();
    for (const n of [s, r.querySelector('.diff-text'), r].filter(Boolean)) {
      const c = getComputedStyle(n, '::before').content;
      if (c && c !== 'none' && c !== 'normal') return c.replace(/^"|"$/g, '');
    }
    return '';
  };
  /* Whether row `r` keeps its line on one row and cuts it off with an ellipsis: some part of it ends in one and is
     narrower than its text. */
  const cutOf = (r) => [r, ...r.querySelectorAll('*')].some((n) => { const s = getComputedStyle(n); return s.textOverflow === 'ellipsis' && /nowrap|pre$/.test(s.whiteSpace) && n.scrollWidth > n.clientWidth + 1; });
  const cards = [...document.querySelectorAll('#log .permission:not(.settled)')].filter(shown).map((c) => {
    const yes = c.querySelector('button[data-decision="allowOnce"]');
    const note = c.querySelector('.cc-file-note');
    const version = c.querySelector('.cc-file-version');
    const diff = c.querySelector('.perm-diff');
    const view = c.querySelector('button.diff');
    const tool = c.querySelector('.perm-title .tool-name');
    /* The file's name has a part of its own (the question mark after it is the title's), else the tool name is it. */
    const named = c.querySelector('.perm-title .perm-file') || tool;
    const ts = named ? getComputedStyle(named) : null;
    const place = c.querySelector('.perm-place');
    return {
      request: yes ? yes.dataset.request || '' : '',
      label: text(c.querySelector('.perm-title .perm-label')), tool: text(tool), sub: text(c.querySelector('.perm-title .from-sub')),
      toolFont: ts ? { mono: /mono|courier|consol|menlo/i.test(ts.fontFamily), weight: Number(ts.fontWeight) || 400, family: ts.fontFamily } : null,
      folder: shown(c.querySelector('.cc-file-line')) ? text(c.querySelector('.cc-file-dir')) : '',
      effect: shown(c.querySelector('.cc-file-effect')) ? text(c.querySelector('.cc-file-effect')) : '',
      note: shown(note) ? text(note.querySelector('span')) : '', version: shown(version) ? text(version) : '',
      rows: shown(diff) ? [...diff.querySelectorAll('.diff-row')].map((r) => ({ k: r.classList.contains('d-add') ? 'add' : r.classList.contains('d-del') ? 'del' : r.classList.contains('d-gap') ? 'gap' : 'ctx',
        t: r.classList.contains('d-gap') ? text(r) : text(r.querySelector('.diff-text')), sign: signOf(r), height: Math.round(r.getBoundingClientRect().height), cut: cutOf(r),
        numbered: [...r.querySelectorAll('.diff-n')].some((n) => n.textContent.trim()) })) : [],
      plain: !!diff && diff.classList.contains('not-applied'),
      answers: [...c.querySelectorAll('.perm-actions button[data-decision]')].map((b) => ({ decision: b.dataset.decision, key: b.dataset.key || '', text: text(b), shown: shown(b),
        primary: b.classList.contains('primary'), bg: getComputedStyle(b).backgroundColor, tip: b.getAttribute('title') || '' })),
      viewDiff: shown(view),
      place: text(place), placeTip: place ? place.getAttribute('title') || '' : '',
    };
  });
  return { status: document.body.dataset.status || '', cards, broken: [...document.querySelectorAll('.part-broken')].map(text),
    errors: (window.__t2CardsErrors || []).slice(), log: text(document.getElementById('log')) };
}

/* t: { page, call, check, until, sleep, frameWith, root }; `channel` names the channel, `profile` the stand-in's
   profile (none when ''), `env` more of the stand-in's environment. Resolves to { id, f, log, close } or null when the
   conversation did not open. */
async function open(t, { channel, profile = '', env = {} }) {
  const { page, call, check, until, frameWith, root } = t;
  const { setting } = helpers(call);
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const log = path.join(root, `t2-cards-${channel.replace(/\W+/g, '-').toLowerCase()}.jsonl`);
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  let id = '';
  const close = async () => {
    await call(`const all = vscode.window.tabGroups.all.flatMap((g) => g.tabs);
      await vscode.window.tabGroups.close(all.filter((x) => (x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)
        || (x.input instanceof vscode.TabInputTextDiff && x.input.modified.scheme === ${JSON.stringify(DIFF_SCHEME)})));
      return true;`, id).catch(() => false);
    await setting('agentTower.chat.claude.channels', was === undefined ? null : was).catch(() => {});
  };
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  await setting('agentTower.chat.claude.channels', [{ name: channel, program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: log, ...(profile ? { CLAUDE_STAND_IN_PROFILE: profile } : {}), ...env } }]);
  const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
    return { trusted: t.trusted };`, t.folder);
  check(!!trust && trust.trusted, `the workspace folder is trusted for Claude Code before the ${channel} conversation`, trust);
  const known = ((await tabs()) || []).map((x) => x.id);
  await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
  id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
  const f = id ? await frameWith(page, '#input', 30000, id) : null;
  const agent = f ? await f.evaluate(() => document.body.dataset.agent || '') : '';
  if (!check(!!f && agent === 'Claude Code', `New Claude Code Conversation opens a Claude Code chat tab on the ${channel} channel`, { id, agent })) { await close(); return null; }
  await f.evaluate(watchErrors);
  return { id, f, log, close };
}

/* Clicks `sel` in frame `f`, or presses `key` on it; false, rather than a throw, when it is not there to take it within
   `ms`, so that the step goes on and its checks say what is missing. */
async function tap(f, sel, ms = 5000) {
  try { await f.click(sel, { timeout: ms }); return true; } catch (_) { return false; }
}
async function key(f, sel, k, ms = 5000) {
  try { await f.press(sel, k, { timeout: ms }); return true; } catch (_) { return false; }
}
/* Types `words` into the message box of page `f` and sends them. */
async function send(f, words) {
  try { await f.fill('#input', words, { timeout: 10000 }); } catch (_) { return false; }
  return key(f, '#input', 'Enter');
}

/* Claude Code's proposed change diffs open in the window: [{ label, request, active, column }], `request` the id of
   the request it shows. */
function diffTabs(call) {
  return call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs.map((x) => ({ x, g })))
    .filter(({ x }) => x.input instanceof vscode.TabInputTextDiff && x.input.modified.scheme === ${JSON.stringify(DIFF_SCHEME)})
    .map(({ x, g }) => ({ label: x.label, request: x.input.modified.path.split("/")[1], active: x.isActive && g.isActive, column: g.viewColumn }));`);
}
/* The labels of those diffs, sorted. */
const diffLabels = async (call) => ((await diffTabs(call)) || []).map((x) => x.label).sort();

/* Brings the diff tab `label` to the front with a click on its tab, which makes its group the active one, the one VS
   Code draws editor title bar buttons for. True once it is in front. */
async function onDiffTab(t, label) {
  const { page, call, until } = t;
  const marked = await page.evaluate((l) => {
    let hit = false;
    for (const tab of document.querySelectorAll('.tabs-container .tab')) {
      const name = tab.querySelector('.label-name');
      const is = !!name && name.textContent.trim() === l;
      tab.toggleAttribute('data-t2-cards-tab', is && !hit);
      hit = hit || is;
    }
    return hit;
  }, label);
  if (!marked) return false;
  await page.click('.tabs-container .tab[data-t2-cards-tab]');
  /* Away from the tab, whose hover would cover the title bar in the pictures. */
  await page.mouse.move(5, 5);
  return !!await until(async () => (((await diffTabs(call)) || []).some((x) => x.label === label && x.active) ? true : null), 10000);
}

/* Clicks the button `label` of the title bar of the editor in front; false when it does not show. */
async function titleButton(page, label) {
  const sel = `${EDITOR} .editor-group-container.active .editor-actions [aria-label="${label}"]`;
  const b = await page.waitForSelector(sel, { state: 'visible', timeout: 10000 }).catch(() => null);
  if (!b) return false;
  await b.click();
  /* Off the title bar: once the tab closes, the tabs move under the mouse and one would show its hover. */
  await page.mouse.move(5, 5);
  return true;
}
/* The labels of the title bar buttons of the editor in front. */
function titleButtons(page) {
  return page.evaluate((sel) => [...document.querySelectorAll(sel)].map((b) => b.getAttribute('aria-label') || '').filter(Boolean), `${EDITOR} .editor-group-container.active .editor-actions .action-label`);
}

/* What the right side of the diff in front shows of the changes accepted in it: { borders, icons, words, lines }.
   `borders` are the tops of the lines drawn with a green border 2px wide down their left, the width read off a 2px
   border drawn beside them: zoomed out, as the macOS runs are (run.js fitZoom), a border is drawn in whole device pixels,
   2px at level -2 coming to 1.44px; `icons` the image marks in the line number gutter ({ top, left, width, height });
   `words` the texts after a line that begin "Accepted"; `lines` the right side's lines by their top, to tell which line
   a mark is on. */
function readAccepted(sel) {
  const ed = document.querySelector(sel);
  if (!ed) return null;
  const green = (c) => { const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c || ''); return !!m && Number(m[2]) > Number(m[1]) + 40 && Number(m[2]) > Number(m[3]) + 20; };
  const top = (n) => Math.round(n.getBoundingClientRect().top);
  const probe = document.createElement('div');
  probe.style.cssText = 'position: absolute; visibility: hidden; border-left: 2px solid';
  ed.appendChild(probe);
  const two = getComputedStyle(probe).borderLeftWidth;
  probe.remove();
  const borders = [...ed.querySelectorAll('.view-overlays *')].filter((n) => { const s = getComputedStyle(n); return s.borderLeftWidth === two && s.borderLeftStyle === 'solid' && green(s.borderLeftColor); }).map(top);
  const icons = [...ed.querySelectorAll('.margin-view-overlays *, .glyph-margin-widgets *')].filter((n) => /url\(/.test(getComputedStyle(n).backgroundImage)).map((n) => {
    const r = n.getBoundingClientRect();
    return { top: Math.round(r.top), left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height) };
  });
  const words = [...ed.querySelectorAll('.view-lines *')].flatMap((n) => ['::after', '::before'].map((p) => getComputedStyle(n, p).content).concat(n.children.length ? [] : [n.textContent]))
    .map((c) => String(c || '').replace(/^"|"$/g, '')).filter((c) => c.startsWith('Accepted'));
  const lines = [...ed.querySelectorAll('.view-lines .view-line')].map((n) => ({ top: top(n), text: n.textContent.replace(/\u00a0/g, ' ') })).sort((a, b) => a.top - b.top);
  return { borders: [...new Set(borders)].sort((a, b) => a - b), icons, words: [...new Set(words)], lines };
}
/* The right side's editor of the diff in front. */
const MODIFIED = `${EDITOR} .editor-group-container.active .monaco-diff-editor .editor.modified`;
/* The text of the hover the mouse brings over the words of the line `text` in the editor `sel`, '' for none or for no
   such line. VS Code shows a mark's hover there: the hover a decoration is given is the one of the text it decorates,
   a whole line for a mark of a whole line, and not the one of its icon in the gutter. */
async function lineHoverOf(page, sel, text) {
  const at = await page.evaluate(({ sel, text }) => {
    const ed = document.querySelector(sel);
    const line = ed && [...ed.querySelectorAll('.view-lines .view-line')].find((n) => n.textContent.replace(/\u00a0/g, ' ') === text);
    const words = line && [...line.querySelectorAll('span')].find((s) => !s.children.length && s.textContent.trim());
    if (!words) return null;
    const r = words.getBoundingClientRect();
    return { x: r.left + Math.min(r.width / 2, 12), y: r.top + r.height / 2 };
  }, { sel, text });
  if (!at) return '';
  await page.mouse.move(at.x, at.y);
  const hover = await page.waitForSelector('.monaco-hover:not(.hidden) .hover-contents', { state: 'visible', timeout: 5000 }).catch(() => null);
  const said = hover ? (await hover.textContent()).trim() : '';
  await page.mouse.move(5, 5);
  return said;
}

/* The text of file `rel` in `folder`, or null. */
function fileText(folder, rel) {
  try { return fs.readFileSync(path.join(folder, rel), 'utf8'); } catch (_) { return null; }
}
/* Writes `files` ({ rel: text }) into `folder`. */
function putFiles(folder, files) {
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(folder, rel)), { recursive: true });
    fs.writeFileSync(path.join(folder, rel), text);
  }
}
/* The constants of the stand-in's turn `name` (helper/stand-in-turns/<name>.js). */
const turnOf = (name) => require(path.join(TURNS, `${name}.js`));
/* The messages the stand-in's log `log` says it read, in order. */
function received(log) {
  try {
    return fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => { try { return JSON.parse(l); } catch (_) { return {}; } })
      .filter((l) => typeof l.received === 'string').map((l) => l.received);
  } catch (_) { return []; }
}

module.exports = { STAND_IN, EDITOR, MODIFIED, BROKEN, CLAUDE_TAB, open, send, tap, key, readCards, readAccepted, lineHoverOf, diffTabs, diffLabels, onDiffTab, titleButton, titleButtons,
  fileText, putFiles, turnOf, received };
