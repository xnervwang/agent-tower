// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A probe of what a chat page does with a drag of files, for test/vscode/chat/run.js on the stand-ins: it judges
 * nothing, and writes what each page did to <out>/dragdrop-probe.json, for whoever compares the pages with the official
 * panels. The step runs only when AGENT_TOWER_CHAT_UI_STEPS names it.
 *
 * Each page gets the drags of CASES, made of made-up drag events dispatched in the page at a third of its height:
 *   leave-files   a file from the system enters without Shift and the drag leaves the page 40 ms later, as when VS Code
 *                 takes a drag over a page that does not hold Shift
 *   leave-uris    the same with a file dragged from VS Code's Explorer (its URI list)
 *   drop-uri      a workspace file dropped with Shift held, as VS Code gives one from its Explorer (its URI list, the
 *                 standard URI list of the first file and the list of resource URLs)
 *   drop-remote   the same file named by a vscode-remote: URI, as a window of Remote - SSH gives it
 *   drop-folder   a workspace folder
 *   drop-missing  a file: URI of a path that is not on this machine, as an editor of a file of another machine names it
 *   drop-mixed    a workspace file and a path not on this machine, in one URI list
 *   drop-files    a text file and an image from the system, as files with their bytes and no path
 *   drop-odd      a file from the system whose bytes do not read as text, of no type an agent takes
 *   drop-both     a URI list of a path not on this machine together with a file with its bytes
 * and, for each, what followed: the messages the page sent its extension (on a conversation's page, whose API object
 * the page shares through window.ChatVsCodeApi), the drop cover, the message box's words, the cards over the box, the
 * banner or note that says what was left out, the words given to a screen reader, and the window's notifications.
 *
 * The pages: a new conversation of each agent in an editor tab (Claude Code on the stand-in claude program, Codex on
 * the stand-in app server, Antigravity on the stand-in agy, OpenCode on the fake backend), a conversation's page in
 * the side bar, and the side bar's empty view, both while New Conversation starts OpenCode (its home page) and while it
 * starts Claude Code (a new conversation's page made for the view). The settings, the side bar's conversation and the
 * tabs are put back as they were.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { kit } = require('./t1-menu');

const REPO = path.join(__dirname, '..', '..', '..', '..');
const CODEX_STAND_IN = path.join(REPO, 'test', 'fake-codex-app-server.js');
const AGY_STAND_IN = path.join(REPO, 'test', 'fake-agy.js');
const VIEW = 'agentTower.chat.chat';
const EDITOR = '#workbench\\.parts\\.editor';
const SIDE_PARTS = { 'agentTower.chat.sidebar': '#workbench\\.parts\\.sidebar', 'agentTower.chat.sidebarSecondary': '#workbench\\.parts\\.auxiliarybar' };
const AGENTS = ['claude', 'codex', 'antigravity', 'opencode'];
const NAMES = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode', antigravity: 'Antigravity' };
const NEW = {
  claude: 'agentTower.chat.newClaudeConversation',
  codex: 'agentTower.chat.newCodexConversation',
  antigravity: 'agentTower.chat.newAntigravityConversation',
  opencode: 'agentTower.chat.newOpenCodeConversation',
};
/* A path no test machine has. */
const MISSING = process.platform === 'win32' ? 'C:\\Users\\drag-probe-nobody\\Desktop\\report.txt' : '/Users/drag-probe-nobody/Desktop/report.txt';
/* A 1-pixel PNG. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==';
const b64 = (s) => Buffer.from(s).toString('base64');
/* Bytes that do not read as text: NULs and bytes past ASCII. */
const ODD = Buffer.from([0, 159, 146, 150, 0, 1, 2, 255, 254, 0, 7, 8]).toString('base64');

/* The drags, from the files of the window's folder `folder`: each { name, events, uris, files, resources }. */
function casesFor(folder) {
  const notes = path.join(folder, 'notes.txt');
  const src = path.join(folder, 'src');
  const fileUri = (p) => pathToFileURL(p).href;
  const remote = (p) => `vscode-remote://ssh-remote%2Bdrag-probe-host${pathToFileURL(p).pathname}`;
  const missing = fileUri(MISSING);
  const shiftDrop = [{ type: 'dragenter', shift: true }, { type: 'dragover', shift: true }, { type: 'drop', shift: true }];
  const leave = [{ type: 'dragenter', shift: false }, { type: 'dragover', shift: false }, { type: 'dragleave', shift: false, wait: 40 }];
  const text = { name: 'report.txt', type: 'text/plain', b64: b64('Quarterly numbers\nRow 1, 2, 3\n') };
  const image = { name: 'dot.png', type: 'image/png', b64: PNG };
  return [
    { name: 'leave-files', events: leave, files: [text] },
    { name: 'leave-uris', events: leave, uris: [fileUri(notes)], resources: true },
    { name: 'drop-uri', events: shiftDrop, uris: [fileUri(notes)], resources: true },
    { name: 'drop-remote', events: shiftDrop, uris: [remote(notes)], resources: true },
    { name: 'drop-folder', events: shiftDrop, uris: [fileUri(src)] },
    { name: 'drop-missing', events: shiftDrop, uris: [missing], resources: true },
    { name: 'drop-mixed', events: shiftDrop, uris: [fileUri(notes), missing], resources: true },
    { name: 'drop-files', events: shiftDrop, files: [text, image] },
    { name: 'drop-odd', events: shiftDrop, files: [{ name: 'blob.bin', type: '', b64: ODD }] },
    { name: 'drop-both', events: shiftDrop, uris: [missing], files: [text], resources: true },
  ];
}

/* In a page: dispatches the events of drag `c` at a third of the page's height (with c.at 'box', in the middle of the
   message box), each with a data transfer of its own that carries the case's files and URI lists, and resolves what
   each event did (defaultPrevented). The events stop at the document, after the page's own listeners: VS Code's page
   around the webview, which listens on the window, would otherwise keep the pointer from the webview until a real
   drag ends. */
async function dragIn(c) {
  let x = Math.round(innerWidth / 2), y = Math.round(innerHeight / 3);
  if (c.at === 'box') {
    const box = document.getElementById('input') || document.getElementById('homeInput')
      || document.querySelector('[role="textbox"][contenteditable], .ProseMirror[contenteditable="true"], [contenteditable="true"]');
    const r = box && box.getBoundingClientRect();
    if (r && r.width && r.height) { x = Math.round(r.left + r.width / 2); y = Math.round(r.top + r.height / 2); }
  }
  const make = () => {
    const dt = new DataTransfer();
    for (const f of c.files || []) dt.items.add(new File([Uint8Array.from(atob(f.b64), (ch) => ch.charCodeAt(0))], f.name, { type: f.type }));
    if (c.uris && c.uris.length) {
      dt.setData('application/vnd.code.uri-list', c.uris.join('\r\n'));
      dt.setData('text/uri-list', c.uris[0]);
      if (c.resources) dt.setData('ResourceURLs', JSON.stringify(c.uris));
    }
    return dt;
  };
  const stop = (e) => e.stopPropagation();
  const out = [];
  for (const ev of c.events) {
    if (ev.wait) await new Promise((r) => setTimeout(r, ev.wait));
    const at = document.elementFromPoint(x, y) || document.body;
    const e = new DragEvent(ev.type, { dataTransfer: make(), clientX: x, clientY: y, shiftKey: !!ev.shift, bubbles: true, cancelable: true });
    document.addEventListener(ev.type, stop);
    at.dispatchEvent(e);
    document.removeEventListener(ev.type, stop);
    out.push({ type: ev.type, shift: !!ev.shift, prevented: e.defaultPrevented, target: at.id || String(at.className || at.tagName).slice(0, 60) });
  }
  return out;
}

/* In a page: starts noting what the page sends its extension and what the extension sends back that concerns a drop.
   A page whose API object cannot be wrapped (the side bar's home page holds VS Code's own) notes nothing sent. */
function spy() {
  window.__ddSent = [];
  window.__ddGot = [];
  if (!window.__ddSpied) {
    window.__ddSpied = true;
    const api = typeof window.ChatVsCodeApi === 'function' ? window.ChatVsCodeApi() : null;
    if (api && !Object.isFrozen(api) && typeof api.postMessage === 'function') {
      const send = api.postMessage;
      api.postMessage = function (m, transfer) {
        try { if (m && typeof m === 'object') window.__ddSent.push({ type: m.type, ...(Array.isArray(m.paths) ? { paths: m.paths } : {}) }); } catch (_) { /* noted as far as it went */ }
        return transfer === undefined ? send.call(this, m) : send.call(this, m, transfer);
      };
      window.__ddWraps = true;
    } else window.__ddWraps = false;
    window.addEventListener('message', (e) => {
      const m = e.data;
      if (!m || typeof m !== 'object' || !['compose', 'note', 'homePicked', 'homeAttachPicked', 'sameFile'].includes(m.type)) return;
      window.__ddGot.push({ type: m.type, ...(m.text ? { text: String(m.text).slice(0, 300) } : {}),
        ...(Array.isArray(m.refs) ? { refs: m.refs.map((r) => r && (r.token || r.path)) } : {}),
        ...(m.refused ? { refused: m.refused } : {}), ...(Array.isArray(m.items) ? { items: m.items.map((i) => i && i.name) } : {}),
        ...(Array.isArray(m.images) ? { images: m.images.length } : {}) });
    });
  }
  return window.__ddWraps;
}

/* In a page, Agent Tower's or an official panel's: what a drop left. */
function readDrop() {
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden';
  const words = (e) => (e ? String(e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 300) : '');
  const towerBox = document.getElementById('input') || document.getElementById('homeInput');
  const officialBox = towerBox ? null : document.querySelector('[role="textbox"][contenteditable], .ProseMirror[contenteditable="true"], [contenteditable="true"]');
  const cover = document.getElementById('dropCover') || [...document.querySelectorAll('[class*="dropInfoOverlay"]')][0] || null;
  const row = document.getElementById('attachments') || document.getElementById('homeImages');
  const chips = row ? [...row.children].filter(shown).map((c) => words(c) || c.title || String(c.className).slice(0, 40)) : [];
  const homeChips = document.getElementById('homeChips');
  const banner = [...document.querySelectorAll('.att-banner, #homeNote')].find(shown) || null;
  const note = document.getElementById('note');
  const toasts = [...document.querySelectorAll('.cx-toasts .cx-toast')].filter(shown).map(words);
  const live = [...document.querySelectorAll('.live-say, [aria-live="polite"], [aria-live="assertive"]')].map(words).filter(Boolean);
  /* An official panel's own toasts and alerts, drawn in its page. */
  const alerts = towerBox ? [] : [...document.querySelectorAll('[role="alert"], [role="status"], [data-sonner-toast]')].filter(shown).map(words).filter(Boolean);
  const form = (officialBox && officialBox.closest('form')) || null;
  return {
    agent: document.body.dataset.agent || '', look: document.body.dataset.look || '',
    box: towerBox ? towerBox.value : officialBox ? words(officialBox) : null,
    cover: { shown: shown(cover), label: words(cover) },
    chips: [...chips, ...(homeChips && shown(homeChips) ? [...homeChips.children].filter(shown).map(words) : [])],
    banner: words(banner), note: shown(note) ? words(note) : '', toasts, live, alerts,
    composer: form ? words(form) : '',
    sent: window.__ddSent || [], got: window.__ddGot || [],
  };
}

/* In a page: empties the message box and takes off what a case left over it. */
function clearBox() {
  const box = document.getElementById('input') || document.getElementById('homeInput');
  if (box) { box.value = ''; box.dispatchEvent(new Event('input', { bubbles: true })); }
  for (const b of [...document.querySelectorAll('#attachments button[data-remove], #homeImages button[data-remove], #homeChips button')]) b.click();
  for (const b of [...document.querySelectorAll('.att-banner:not([hidden]) .att-banner-close, #homeNote:not([hidden]) .home-note-x, .cx-toasts .cx-toast-x')]) b.click();
  const note = document.getElementById('note');
  if (note) note.hidden = true;
  return true;
}

/* The window's notifications, their words. */
const notices = (page) => page.evaluate(() => [...document.querySelectorAll('.notifications-toasts .notification-toast, .notification-list-item')]
  .filter((n) => n.getClientRects().length).map((n) => String(n.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 200))).catch(() => []);

/* Runs every case on page `f` and returns { wraps, cases: { <name>: { events, after, notices } } }. `pause` is the wait
   after a case before what it left is read. */
async function probePage(t, f, folder, { pause = 1500 } = {}) {
  const { page, call, sleep } = t;
  const out = { wraps: await f.evaluate(spy).catch(() => null), cases: {} };
  for (const c of casesFor(folder)) {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    await f.evaluate(clearBox).catch(() => {});
    await f.evaluate(spy).catch(() => {});
    await sleep(300);
    const events = await f.evaluate(dragIn, c).catch((e) => ({ error: e.message }));
    await sleep(pause);
    out.cases[c.name] = { events, after: await f.evaluate(readDrop).catch((e) => ({ error: e.message })), notices: await notices(page) };
  }
  return out;
}

/* The frame of a page whose `selector` is drawn inside the window part `part`, or null. */
async function frameIn(page, part, selector, until, ms = 30000) {
  return until(async () => {
    const area = await page.locator(part).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$(selector))) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width
          && b.y + b.height / 2 >= area.y && b.y + b.height / 2 <= area.y + area.height) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
}

/* t: { page, call, ext, check, shot, until, sleep, folder, root, out } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, folder, root, out } = t;
  const k = kit(t);
  fs.writeFileSync(path.join(folder, 'notes.txt'), 'Notes for the drag probe.\n');
  fs.mkdirSync(path.join(folder, 'src'), { recursive: true });
  const read = (key) => call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', key);
  const was = {
    claude: await k.channels(),
    codex: await read('agentTower.chat.codex.channels'),
    agy: await read('agentTower.chat.antigravity.channels'),
    engine: await read('agentTower.chat.engine'),
  };
  const standDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dragdrop-probe-'));
  const codexHome = path.join(standDir, 'codex-home');
  fs.mkdirSync(codexHome);
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "${VIEW}")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const made = [];
  const result = { platform: process.platform, vscode: await page.evaluate(() => (/Code\/([\d.]+)/.exec(navigator.userAgent) || [])[1] || '').catch(() => ''), missing: MISSING, pages: {} };
  const save = () => fs.writeFileSync(path.join(out, 'dragdrop-probe.json'), JSON.stringify(result, null, 1));
  const SHOTS = {
    claude: (o) => shot('dragdrop-probe-01-claude', o),
    codex: (o) => shot('dragdrop-probe-02-codex', o),
    antigravity: (o) => shot('dragdrop-probe-03-antigravity', o),
    opencode: (o) => shot('dragdrop-probe-04-opencode', o),
  };
  try {
    await k.standIn('Stand-in drag probe', '', path.join(root, 'dragdrop-probe-claude.jsonl'));
    await k.setting('agentTower.chat.codex.channels',
      [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN], env: { FAKE_CODEX_LOG: path.join(standDir, 'codex.jsonl'), CODEX_HOME: codexHome } }]);
    await k.setting('agentTower.chat.antigravity.channels', [{ name: 'Stand-in', program: process.execPath, args: [AGY_STAND_IN], env: { FAKE_AGY_LOG: path.join(standDir, 'agy.jsonl') } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, "drag probe: Claude Code's record marks the workspace folder as trusted", trust);

    // DD1. A new conversation of each agent in an editor tab.
    for (const agent of AGENTS) {
      const known = ((await tabs()) || []).map((x) => x.id);
      await call(`return vscode.commands.executeCommand("${NEW[agent]}");`).catch(() => {});
      const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      if (!check(!!id, `drag probe: New ${NAMES[agent]} Conversation opens a page`, await tabs())) continue;
      made.push(id);
      const f = await until(() => k.pageOf(id), 30000);
      if (!check(!!f, `drag probe: the ${NAMES[agent]} page loads`, id)) continue;
      await sleep(1500);
      result.pages[`tab ${agent}`] = await probePage(t, f, folder);
      save();
      /* The last look at the cases the page took: the files from the system dropped again. */
      await f.evaluate(clearBox).catch(() => {});
      await f.evaluate(dragIn, casesFor(folder).find((c) => c.name === 'drop-files')).catch(() => {});
      await sleep(1500);
      await SHOTS[agent]({ part: EDITOR, features: ['drop-probe'],
        expect: `A new ${NAMES[agent]} conversation in an editor tab with a text file report.txt and a picture dot.png just dropped on it: whatever the page made of them over or in its message box (cards, a picture's thumbnail, or a note that names what it left out).` });
    }

    // DD2. The side bar: a conversation's page, then its empty view while New Conversation starts OpenCode (the home
    // page) and while it starts Claude Code (a new conversation's page made for the view).
    const where = await ext('return api.test.sidebar();').catch(() => null);
    const part = where && SIDE_PARTS[where.viewId];
    if (check(!!part, 'drag probe: the chat pages have a sidebar view', where)) {
      await k.setting('agentTower.chat.engine', 'opencode');
      await call('return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");').catch(() => {});
      const conv = await until(async () => ((await ext('return api.test.sidebar();').catch(() => null)) || {}).current || null, 20000);
      const f = conv ? await frameIn(page, part, '#input', until) : null;
      if (check(!!f, 'drag probe: the side bar shows a conversation\'s page', conv)) {
        await sleep(1500);
        result.pages['side conversation'] = await probePage(t, f, folder);
        save();
        await f.evaluate(clearBox).catch(() => {});
        await f.evaluate(dragIn, casesFor(folder).find((c) => c.name === 'drop-uri')).catch(() => {});
        await sleep(1500);
        await shot('dragdrop-probe-05-side-conversation', { part, features: ['drop-probe'],
          expect: 'An OpenCode conversation in the side bar with notes.txt just dropped on it from the Explorer: what the page made of it in its message box.' });
      }
      await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
      const home = await frameIn(page, part, '#homeInput', until, 20000);
      if (check(!!home, 'drag probe: the side bar\'s empty view is its home page while New Conversation starts OpenCode')) {
        result.pages['side home'] = await probePage(t, home, folder);
        save();
        await home.evaluate(clearBox).catch(() => {});
        await home.evaluate(dragIn, casesFor(folder).find((c) => c.name === 'drop-uri')).catch(() => {});
        await sleep(1500);
        await shot('dragdrop-probe-06-side-home', { part, features: ['drop-probe'],
          expect: 'The side bar\'s home page with notes.txt just dropped on it from the Explorer: what the page made of it over its message box (a note that names what it left out, or a card).' });
      }
      await k.setting('agentTower.chat.engine', 'claude');
      const standby = await frameIn(page, part, '#input', until, 30000);
      if (check(!!standby, 'drag probe: while New Conversation starts Claude Code the side bar\'s empty view is a new conversation\'s page')) {
        await sleep(1500);
        result.pages['side standby claude'] = await probePage(t, standby, folder);
        save();
      }
    }
  } finally {
    save();
    for (const id of made) await k.close(id);
    await k.setting('agentTower.chat.engine', was.engine).catch(() => {});
    await k.putBack(was.claude).catch(() => {});
    await k.setting('agentTower.chat.codex.channels', was.codex).catch(() => {});
    await k.setting('agentTower.chat.antigravity.channels', was.agy).catch(() => {});
    try { fs.rmSync(standDir, { recursive: true, force: true }); } catch (_) { /* left for the system */ }
  }
}

module.exports = { run, casesFor, dragIn, spy, readDrop, clearBox, notices, probePage, MISSING };
