// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window stage of run.js: real VS Code windows with this extension installed from its .vsix, driven through
 * Playwright. ui-features.json lists the features and the steps that reach them; test/parts/77-ui-features.js checks the
 * two against each other and against package.json. Three windows, one after another, on one profile:
 *
 *   alone        the helper only, so nothing uses Agent Tower: no view, no status bar entry, one notice
 *   main         the helper and the stand-in source in source/, through which each step makes the conversations it
 *                needs: the first-install notices, the request limit, the Conversations view's dots, bells and
 *                rows, the Answer view, briefs, the Work plan view, notifications and their count, the token mode,
 *                the view settings, Show Status and the update notice
 *   restricted   the same two in Restricted Mode
 *
 * The feature list check reads three helpers in each step: setting() and exec(), and viaUi(), which names the command
 * a click in the window runs. Every look() saves a screenshot to <out>/shots; with --look each also writes a close view
 * and an entry of <out>/look.json.
 *
 * AGENT_TOWER_UI_STEPS, a regular expression, runs only the steps whose names match it, together with the steps they
 * name in their needs('…') calls, followed through (lib/steps.js); when a step it needs did not finish, the step fails
 * and names it. A step with a failed check keeps a screenshot, and the window's HTML and text in <out>/state/.
 *
 * Each step's time, from its start to its end, goes into <out>/step-times.json as it ends, with the time of the run
 * that no step had (lib/shards.js record()): a record that run.js --shard and test/vscode/full-plan.js read.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const win = require('./lib/window');
const steps = require('./lib/steps');
const shards = require('./lib/shards');
const pixels = require('./lib/pixels');

const { sleep, until } = win;
const SOURCE = path.join(__dirname, 'source');
const FEATURES = JSON.parse(fs.readFileSync(path.join(__dirname, 'ui-features.json'), 'utf8'));
const LOOK_SETTINGS = {};
const SCALE = 2;
/* src/envelope.js: the bell 🔔 in every theme. */
const COLOUR = '\u{1F514}', TEXT = COLOUR;
const THEMES = { dark: 'Default Dark Modern', light: 'Default Light Modern', hcDark: 'Default High Contrast', hcLight: 'Default High Contrast Light' };
const SW = 'out/vs/workbench/contrib/webview/browser/pre/service-worker.js';
const HOUR = 3600e3;
const ASK_TOKEN = 'Some features add text to the agent\'s context and use tokens.';
const ASK_LIMIT = 'Webview tabs across all VS Code windows';
const ALONE = 'Agent Tower does nothing on its own';
const LONG = 'A long title that is cut short in a narrow panel, while the bell at the end of the row stays in view';
const Q1 = 'Release from main or from the hotfix branch?';
const Q2 = 'Should the log keep JSON lines or plain text?';
/* What Agent Tower's tooltip lists for the seven features, in the order of FEATURES in src/token-mode.js. */
const ALL_FEATURES = ['work plan', 'time-zone note', 'conversation brief', 'wake-ups', 'notices when a detached command stops', 'resource registration',
  'scheduled-task tools'];
/* What the work plan plugin adds in every mode that loads it, listed after the features. */
const PLUGIN_NOTES = ['image note', 'supervisor note'];
/* Skill search ends the hover's list. No step changes agentTower.skillSearch, so it stays at auto and the item reads
   skill search (auto) wherever the mode adds it. */
const SEARCH_AUTO = 'skill search (auto)';
/* How a Codex conversation's row and tab are marked in look expectations: the letter icon (chat/src/host/logo.js) that took
   the place of Codex's logo, filled while the conversation is open in a tab or runs in the background. */
const CX_LETTER = "Codex's letter icon (an X in a rounded square: a white X on a green square for a conversation that is started, open in a tab, in the chat sidebar or in another window, or running; a green X in a green outline for one that is not)";
const CHAT_SWITCHES = ['agentTower.chat.workPlan', 'agentTower.chat.tellClaudeYourTimeZone', 'agentTower.chat.tellCodexYourTimeZone',
  'agentTower.chat.tellAntigravityYourTimeZone', 'agentTower.chat.tellOpenCodeYourTimeZone', 'agentTower.chat.conversationBrief', 'agentTower.chat.codex.wakeUps', 'agentTower.chat.codex.detachedEndNotices',
  'agentTower.chat.claude.detachedEndNotices', 'agentTower.chat.opencode.wakeUps', 'agentTower.chat.opencode.detachedEndNotices', 'agentTower.chat.resources',
  'agentTower.chat.scheduleTools'];

/* The buttons the session list's title bar shows, in order: the view/title entries of package.json for its view in the
   navigation group, each { label, icon } as VS Code draws it; the rest of its entries go under the bar's more menu. */
const SESSION_TITLE_BUTTONS = (() => {
  const manifest = require(path.join(__dirname, '..', '..', 'package.json'));
  const titles = new Map(manifest.contributes.commands.map((c) => [c.command, c]));
  const order = (g) => Number(String(g).split('@')[1]) || 0;
  return manifest.contributes.menus['view/title']
    .filter((m) => /\bview == agentTower\.sessions\b/.test(m.when || '') && /^navigation(@|$)/.test(m.group || ''))
    .sort((a, b) => order(a.group) - order(b.group))
    .map((m) => ({ label: titles.get(m.command).title, icon: String(titles.get(m.command).icon || '').replace(/^\$\((.+)\)$/, '$1') }));
})();
/* How a look expectation names those buttons and the more menu after them. */
const ICON_WORDS = { search: 'a magnifying glass', filter: 'a funnel', add: 'a plus', 'new-folder': 'a folder with a plus' };
const SESSION_TITLE_WORDS = `${SESSION_TITLE_BUTTONS.length + 1} buttons at the right: ${SESSION_TITLE_BUTTONS.map((b) => `${b.label.replace(/^Agent Tower: /, '')} (${ICON_WORDS[b.icon] || `the ${b.icon} icon`})`).join(', ')} and more (three dots)`;

/* How the aria-labels of the session list's and the Work plan's activity bar entries start; the session list's
   container is titled Agent Tower - Conversations. */
const SESSIONS_ENTRY = '^Agent Tower - Conversations', PLAN_ENTRY = '^Agent Tower(?! - Conversations)';
const iso = (ms = Date.now()) => new Date(ms).toISOString();
const sameList = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/*
 * The request limit in service-worker.js as VS Code ships it, and as first-start's Raise it this time sets it. A run
 * that stopped between first-start and request-limit, which puts it back, or one that took first-start alone, would
 * leave the VS Code it used with the limit raised, and the next run's first-start finds no question to ask. So a run
 * puts it back as it ends, however it ends, and before its main window opens, for a VS Code left so by a run that was
 * killed. Only the raised value is put back: any other number is VS Code's own, which first-start checks.
 */
const SHIPPED_LIMIT = 32, RAISED_LIMIT = 1000000;
const LIMIT = /maxActiveHostResourceResponseBodies=(\d+),/;
function putBackLimit(appRoot, note, when) {
  if (!appRoot) return false;
  const file = path.join(appRoot, SW);
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return false; }
  const m = LIMIT.exec(text);
  if (!m || Number(m[1]) !== RAISED_LIMIT) return false;
  fs.writeFileSync(file, text.replace(LIMIT, `maxActiveHostResourceResponseBodies=${SHIPPED_LIMIT},`));
  note(`VS Code's service-worker.js had the request limit at ${RAISED_LIMIT} ${when}; put back to ${SHIPPED_LIMIT}`);
  return true;
}

/* Runs the windows (windows() below); `used.appRoot` is the VS Code they ran, whose request limit is put back after.
   `used.clock` times the steps, and `used.vscode` is the version the first window reported. */
async function run(o) {
  const used = { appRoot: '', clock: shards.clock(), vscode: '' };
  try { return await windows(o, used); } finally { putBackLimit(used.appRoot, o.note, 'when this run ended'); }
}

/* The windows (openWindows() below), and the step times written once more as they end, however that is. */
async function windows(o, used) {
  try { return await openWindows(o, used); } finally {
    used.clock.stop();
    saveTimes(o, used);
  }
}

/* Writes the step times so far to <out>/step-times.json, once some step has one. */
function saveTimes({ out, note, look }, used) {
  const times = used.clock.steps();
  if (!Object.keys(times).length) return;
  try {
    fs.mkdirSync(out, { recursive: true });
    const r = shards.record({ steps: times, outside: used.clock.outside(), look: !!look, vscode: used.vscode });
    fs.writeFileSync(path.join(out, shards.RECORD), `${JSON.stringify(r, null, 1)}\n`);
  } catch (e) { note(`the step times were not written: ${e.message}`); }
}

async function openWindows({ exe, vsix, profile, env, playwright, out, check: report, note, look: looking }, used) {
  let failedChecks = 0;
  const check = (cond, what, detail) => { const ok = report(cond, what, detail); if (!ok) failedChecks++; return ok; };
  const shotsDir = path.join(out, 'shots');
  fs.mkdirSync(shotsDir, { recursive: true });
  const linux = process.platform === 'linux';
  let w = null, page = null, call = null, launchedAt = 0;
  const picked = steps.chosen({ names: steps.namesIn(__filename), only: process.env.AGENT_TOWER_UI_STEPS ? new RegExp(process.env.AGENT_TOWER_UI_STEPS) : null,
    needs: steps.needsIn(__filename) });
  const done = new Set();
  let current = '';
  /*
   * Kept in <out>/state/<step>/ when a step fails: the workbench's HTML, the text of each frame in it (the webviews of
   * Agent Tower's views among them) with their addresses, and the notifications shown.
   */
  const keepState = async (name) => {
    const dir = path.join(out, 'state', name.replace(/[^\w.-]+/g, '-').slice(0, 80));
    try {
      fs.mkdirSync(dir, { recursive: true });
      const frames = [];
      for (const [i, f] of page.frames().entries()) {
        const html = await f.content().catch(() => '');
        const text = await f.evaluate(() => (document.body ? document.body.innerText : '')).catch(() => '');
        if (html) fs.writeFileSync(path.join(dir, `frame-${i}.html`), html.slice(0, 4 << 20));
        frames.push({ frame: i, url: f.url().slice(0, 300), name: f.name(), text: text.slice(0, 20000) });
      }
      const notifications = await page.evaluate(() => [...document.querySelectorAll('.notification-list-item-message')].map((e) => e.innerText)).catch((e) => String(e));
      fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({ step: name, at: new Date().toISOString(), notifications, frames }, null, 2) + '\n');
    } catch (e) { note(`${name}: the window's state could not be kept: ${(e && e.message) || e}`); }
  };
  /* Set for a run whose steps show the stand-ins' conversations only: each step starts with the chat pages' own sources
     given up, as a window reloaded by an earlier step has registered them again. */
  let quietChat = false;
  const step = async (name, fn) => {
    if (picked && !picked.has(name)) return;
    console.log(`\n── ${name}`);
    current = name;
    used.clock.start(name);
    if (quietChat) await chatSources('dispose').catch(() => {});
    const failedBefore = failedChecks;
    try { await fn(); done.add(name); } catch (e) {
      check(false, `${name}: ran to its end`, String((e && e.stack) || e).split('\n').slice(0, 4).join(' | '));
    }
    if (failedChecks > failedBefore && page) {
      await page.screenshot({ path: path.join(shotsDir, `failed-${name}.png`) }).catch(() => {});
      await keepState(name);
    }
    used.clock.stop();
    saveTimes({ out, note, look: looking }, used);
  };
  const needs = (name) => { if (!done.has(name)) throw new Error(`this step needs the step ${name}, which did not run to its end`); };
  const viaUi = async (command, act) => { console.log(`  ui    ${command}`); return act(); };

  /* ── opening and closing windows ── */
  const open = async (label, dev, opts = {}) => {
    launchedAt = Date.now();
    w = await win.open({ exe, profile, env, playwright, log: path.join(out, `vscode-${label}.log`), dev,
      args: looking ? [`--force-device-scale-factor=${SCALE}`] : [], ...opts });
    page = w.page;
    call = w.call;
    await w.hostUp();
    if (!used.vscode) used.vscode = String(await call('return vscode.version;').catch(() => '') || '');
    await page.mouse.move(5, 5);
  };
  const shut = async () => { if (w) await w.close(); w = null; };
  /* VS Code's own notice that its Agent Host did not start. On Linux with a glibc older than 2.28 the Agent Host's native
     module cannot load, and from VS Code 1.150 the notice comes after every start and reload, at the bottom right. VS
     Code has no setting that keeps the Agent Host from starting, so the notice is cleared as soon as it shows and again
     before each picture. It is cleared with its own button, without moving the pointer; notifications.clearAll would
     clear this extension's notifications too. */
  const AGENT_HOST_FAILED = 'The Agent Host failed to start.';
  let agentHostCleared = 0;
  const clearAgentHostNotice = async () => {
    if (!page) return;
    const item = page.locator('.notification-list-item').filter({ hasText: AGENT_HOST_FAILED }).first();
    if (!await item.isVisible().catch(() => false)) return;
    await item.locator('.codicon-notifications-clear').first().dispatchEvent('click').catch(() => {});
    agentHostCleared++;
  };
  /* Stopped at the end of the run, when the last window may already be closed (lib/window.js every()). */
  const agentHostWatch = win.every(clearAgentHostNotice, 500);
  const writeSettings = (more) => {
    const file = path.join(profile.user, 'User', 'settings.json');
    fs.writeFileSync(file, JSON.stringify(Object.assign(JSON.parse(fs.readFileSync(file, 'utf8')), more), null, 2));
  };

  /* ── the vscode API, through the helper ── */
  const exec = (command, ...a) => call(`await vscode.commands.executeCommand(${JSON.stringify(command)}, ...arg); return true;`, a);
  /* Not awaited: the command opens a list or dialog that the step then answers in the window. */
  const start = (command, ...a) => call(`vscode.commands.executeCommand(${JSON.stringify(command)}, ...arg); return true;`, a);
  /* Sets `key` (section.name) in the user settings; undefined removes it. */
  const setting = (key, value) => call(`const i = arg[0].indexOf('.');
    await vscode.workspace.getConfiguration(arg[0].slice(0, i)).update(arg[0].slice(i + 1), arg[1] === null ? undefined : arg[1], vscode.ConfigurationTarget.Global);
    return true;`, [key, value === undefined ? null : value]);
  const userValue = (key) => call(`const i = arg.indexOf('.'); const v = vscode.workspace.getConfiguration(arg.slice(0, i)).inspect(arg.slice(i + 1));
    return v && v.globalValue !== undefined ? v.globalValue : null;`, key);
  const theme = (name) => call(`await vscode.workspace.getConfiguration('workbench').update('colorTheme', arg, vscode.ConfigurationTarget.Global); return true;`, name);
  const openNotes = () => call(`await vscode.window.showTextDocument(vscode.Uri.file(${JSON.stringify(path.join(profile.folder, 'notes.txt'))}), { preview: false }); return true;`);
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs.map((t) => ({ label: t.label, active: t.isActive && g.isActive,
    view: (t.input && t.input.viewType) || '', file: (t.input && t.input.uri && t.input.uri.fsPath) || '' })));`);
  const frontTab = async () => (await tabs()).find((t) => t.active) || null;
  const frontIs = (label) => until(async () => { const t = await frontTab(); return t && t.label === label && t; }, 15000, 300);
  const focused = () => call('return vscode.window.state.focused === true;');
  const SRC = 'const ext = vscode.extensions.getExtension("standin.window-test-source"); if (!ext.isActive) await ext.activate(); const src = ext.exports;';
  const src = (body, arg) => call(`${SRC} ${body}`, arg);
  /* Agent Tower's own chat pages register their OpenCode conversations as 'opencode', the same source as the stand-in
     OpenCode source's 'opencode-plus', and their Claude Code and Codex conversations as 'claude-code' and
     'codex'. With the chat pages' test handle (run.js sets
     AGENT_TOWER_CHAT_TEST_CONTROL) they give those sources up ('dispose') or take them back ('start'); with no handle
     nothing changes. */
  /* The token-mode question on the chat pages, as their test handle reports it (chat/index.js api.test.tokenAsk):
     { on, start, ask }, start being the first-install record of src/token-choice.js; null without the handle. */
  const tokenAskNow = () => call('const c = vscode.extensions.getExtension("xnervwang.agent-tower").exports.chat; const t = c && c.test;'
    + ' return t && t.tokenAsk ? t.tokenAsk() : null;').catch(() => null);
  const chatSources = (what) => call('const c = vscode.extensions.getExtension("xnervwang.agent-tower").exports.chat; const t = c && c.test;'
    + ' return !!t && [t.openCodeSource, t.engineSources].every((s) => !s || s[arg]());', what);
  const conversations = (list) => src('return src.set(arg);', list);
  const patch = (id, fields) => src('return src.patch(arg[0], arg[1]);', [id, fields]);
  const openConv = (id) => src('return src.open(arg);', id);
  const conv = (sessionId, title, state, activity, unseen = false, more = {}) => Object.assign({ sessionId, title, state, activity, unseen,
    running: true, lastActiveAt: Date.now(), lastUserAt: Date.now() - HOUR }, more);
  const writePlan = (id, plan) => fs.writeFileSync(path.join(profile.plans, `${id}.json`), JSON.stringify(plan, null, 2) + '\n');
  let appRoot = '';
  const swLimit = () => {
    try { const m = /maxActiveHostResourceResponseBodies=(\d+),/.exec(fs.readFileSync(path.join(appRoot, SW), 'utf8')); return m ? Number(m[1]) : null; } catch (_) { return null; }
  };

  const themeColor = (name) => page.evaluate((v) => {
    const e = document.createElement('div');
    e.style.color = `var(--vscode-${v.replace(/\./g, '-')})`;
    document.querySelector('.monaco-workbench').appendChild(e);
    const c = getComputedStyle(e).color;
    e.remove();
    return c;
  }, name);
  /* How the aria-label of each view's pane header starts; a pane is found by it. */
  const HEADERS = { 'agentTower.conversations': 'Conversations Section', 'agentTower.answer': 'Answer Section', 'agentTower.workPlan': 'Work plan',
    'agentTower.resources': 'Resources Section' };
  const treeRows = (view) => page.evaluate((h) => {
    const pane = [...document.querySelectorAll('.pane')].find((p) => { const x = p.querySelector(':scope > .pane-header'); return x && (x.getAttribute('aria-label') || '').startsWith(h)
      && !p.closest('[id="workbench.view.extension.agentTowerSessions"]'); });
    if (!pane || !pane.offsetParent) return null;
    const view = pane.getBoundingClientRect();
    /* The label and description as far as they can be read: each character that ends inside the label's box, short of
       the ellipsis VS Code draws over the end of a label it cuts. */
    const readable = (box) => {
      if (!box) return '';
      const cut = box.scrollWidth > box.clientWidth;
      const end = box.getBoundingClientRect().right - (cut ? parseFloat(getComputedStyle(box).fontSize) : 0);
      const range = document.createRange();
      const parts = [];
      for (const part of box.querySelectorAll('.label-name, .label-description')) {
        const walk = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
        let text = '';
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          for (let i = 0; i < n.length; i++) {
            range.setStart(n, i); range.setEnd(n, i + 1);
            const r = range.getBoundingClientRect();
            if (r.width && r.right <= end + 0.5) text += n.data[i];
          }
        }
        parts.push(text.trim());
      }
      return parts.filter(Boolean).join(' ');
    };
    return [...pane.querySelectorAll('.monaco-list-row')].map((el) => {
      const label = el.querySelector('.monaco-icon-label');
      const icon = el.querySelector('.custom-view-tree-node-item-icon');
      const box = el.querySelector('.monaco-icon-label-container');
      const after = label ? getComputedStyle(label, '::after').content : '';
      return { title: ((el.querySelector('.label-name') || {}).textContent || '').trim(),
        description: ((el.querySelector('.label-description') || {}).textContent || '').trim(),
        level: Number(el.getAttribute('aria-level')), expanded: el.getAttribute('aria-expanded'),
        icon: icon ? [...icon.classList].filter((c) => /^codicon-/.test(c) && c !== 'codicon-colored').join(' ') : '',
        image: icon ? getComputedStyle(icon).backgroundImage : '', color: icon ? icon.style.color : '',
        badge: after && !/^(none|normal)$/.test(after) ? after.replace(/^"|"$/g, '') : '',
        cut: !!box && box.scrollWidth > box.clientWidth, shown: readable(box),
        room: label && box ? Math.round(label.getBoundingClientRect().right - box.getBoundingClientRect().right) : 0,
        fits: el.getBoundingClientRect().right <= view.right + 0.5,
        aria: el.getAttribute('aria-label') || '' };
    }).filter((r) => r.title);
  }, HEADERS[view]);
  const convRows = () => treeRows('agentTower.conversations');
  const planRows = () => treeRows('agentTower.workPlan');
  const convRow = async (title) => (await convRows() || []).find((r) => r.title === title) || null;
  /* The part of the window each view is in, as the session list's view in the side bar is titled Conversations too. */
  const SCOPES = { 'agentTower.workPlan': '[id="workbench.view.extension.agentTower"]', 'agentTower.conversations': '[id="workbench.parts.panel"]',
    'agentTower.answer': '[id="workbench.parts.panel"]', 'agentTower.resources': '[id="workbench.parts.panel"]' };
  /* The Answer view is titled Brief while it shows a brief, and VS Code names its pane header after the title. */
  const RETITLED = { 'agentTower.answer': ['Brief Section'] };
  const pane = (view) => page.locator([HEADERS[view], ...(RETITLED[view] || [])]
    .map((h) => `${SCOPES[view] || ''} .pane:has(> .pane-header[aria-label^="${h}"])`).join(', ')).first();
  const answerTitle = () => pane('agentTower.answer').locator('.pane-header .title').first().textContent({ timeout: 5000 })
    .then((t) => t.trim()).catch(() => null);
  const rowLoc = (view, title) => pane(view).locator('.monaco-list-row').filter({ has: page.locator('.label-name', { hasText: new RegExp(`^${escapeRe(title)}$`) }) }).first();
  /* A window that opens small, as on the macOS and Windows runners, has a panel too short for every row: the tree draws
     only the rows in view, so the panel is maximized there. */
  const showConversations = async () => {
    await exec('agentTower.conversations.focus');
    await sleep(300);
    const small = await page.evaluate(() => innerHeight < 850);
    const maximized = await page.evaluate(() => { const e = document.getElementById('workbench.parts.editor'); return !e || e.offsetHeight < 40; });
    if (small && !maximized) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(500); }
  };
  /* When the row is not drawn inside the list's visible box, this scrolls the list from the top a step at a time until
     it is, since the tree scrolls itself and Playwright cannot bring such a row into view on its own. The pointer is
     moved off the trees first, as the hover box of a row the previous step pointed at can cover this one. */
  const clickRow = async (view, title, opts) => {
    if (view === 'agentTower.conversations') await showConversations();
    await clearToasts();
    await unhover();
    const row = rowLoc(view, title), list = pane(view).locator('.monaco-list').first();
    const shown = async () => {
      if (!await row.count()) return false;
      const [r, l] = await Promise.all([row.boundingBox().catch(() => null), list.boundingBox().catch(() => null)]);
      return !!r && !!l && r.y >= l.y - 1 && r.y + r.height <= l.y + l.height + 1;
    };
    if (!await shown()) {
      await list.hover().catch(() => {});
      await page.mouse.wheel(0, -5000);
      await sleep(150);
      for (let i = 0; i < 20 && !await shown(); i++) { await page.mouse.wheel(0, 60); await sleep(150); }
      await unhover();
    }
    return row.click(opts);
  };
  const showPlanView = async () => { await exec('workbench.view.extension.agentTower'); await sleep(500); };
  /* Drags the edge of the side bar until it is about `want` CSS pixels wide, or as close to that as the window allows. */
  const sideBarWidth = async (want) => {
    const edge = await page.evaluate(() => {
      const b = document.getElementById('workbench.parts.sidebar').getBoundingClientRect();
      const s = [...document.querySelectorAll('.monaco-sash.vertical')].map((e) => e.getBoundingClientRect())
        .find((r) => r.height > 100 && Math.abs((r.left + r.right) / 2 - b.right) < 4);
      return s && { x: (s.left + s.right) / 2, y: b.top + b.height / 2, width: b.width, room: innerWidth - 500 };
    });
    if (!edge) return;
    const to = Math.min(want, edge.room);
    await page.mouse.move(edge.x, edge.y);
    await page.mouse.down();
    await page.mouse.move(edge.x + (to - edge.width), edge.y, { steps: 10 });
    await page.mouse.up();
    await page.mouse.move(5, 5);
    await sleep(500);
  };
  const welcome = (view) => page.evaluate((h) => {
    const p = [...document.querySelectorAll('.pane')].find((x) => { const y = x.querySelector(':scope > .pane-header'); return y && (y.getAttribute('aria-label') || '').startsWith(h)
      && !x.closest('[id="workbench.view.extension.agentTowerSessions"]'); });
    const m = p && p.querySelector('.welcome-view-content');
    return m && m.offsetParent ? m.innerText.trim() : '';
  }, HEADERS[view]);

  const entry = (name) => page.evaluate((id) => {
    const e = document.getElementById(`xnervwang.agent-tower.agentTower.${id}`);
    return e && e.offsetParent ? { text: e.innerText.trim(), label: e.getAttribute('aria-label') || '', warning: e.classList.contains('warning-kind'),
      error: e.classList.contains('error-kind') } : null;
  }, name);
  const entryLoc = (name) => page.locator(`[id="xnervwang.agent-tower.agentTower.${name}"]`);
  /* The N of the Conversations entry's "N conversations need you", or 0. */
  const bell = async () => { const e = await entry('conversations'); const m = e && /(\d+) conversations? needs? you/.exec(e.text); return m ? Number(m[1]) : 0; };
  const anyHover = () => page.evaluate(() => !![...document.querySelectorAll('.monaco-hover, .workbench-hover')].find((e) => e.offsetParent && e.innerText.trim()));
  const hoverText = async (loc) => {
    await page.mouse.move(5, 5);
    await until(async () => !await anyHover(), 3000, 200);
    await sleep(300);
    await loc.hover();
    const text = await until(() => page.evaluate(() => {
      const h = [...document.querySelectorAll('.monaco-hover, .workbench-hover')].find((e) => e.offsetParent && e.innerText.trim());
      return h ? h.innerText.trim() : '';
    }), 6000, 200);
    return text || '';
  };
  const unhover = async () => { await page.mouse.move(5, 5); await sleep(300); };

  /* The notifications on screen, each with its message and its buttons' labels. */
  const toasts = () => page.evaluate(() => [...document.querySelectorAll('.notification-toast')].filter((e) => e.offsetParent !== null).map((e) => ({
    text: ((e.querySelector('.notification-list-item-message') || e).innerText || '').trim(),
    buttons: [...e.querySelectorAll('.notification-list-item-buttons-container .monaco-button')].map((b) => b.innerText.trim()) })));
  const toastWith = (text, ms = 15000) => until(async () => (await toasts()).find((t) => t.text.includes(text)) || null, ms, 250);
  const noToast = async (text, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { if ((await toasts()).some((t) => t.text.includes(text))) return false; await sleep(250); }
    return true;
  };
  const toastLoc = (text) => page.locator('.notification-toast').filter({ hasText: text }).first();
  const press = (text, button) => toastLoc(text).locator('.notification-list-item-buttons-container .monaco-button')
    .filter({ hasText: new RegExp(`^${escapeRe(button)}$`) }).first().click({ timeout: 10000 });
  /* A notification stays on screen while the pointer is over it, over the status bar's right end and the Answer view's
     buttons, so notifications are cleared before a click there. */
  const clearToasts = async () => { await exec('notifications.clearAll'); await sleep(300); };
  /* A notification's time (src/notice-time.js): [HH:MM] in the reader's zone, [HH:MM ZONE] before it is known. VS Code
     runs on this machine, so the hour and minute are this machine's either way; the check takes this minute or the
     one before. */
  const STAMP = /^\[(\d\d:\d\d)( [^\]]+)?\] /;
  const hourMinute = (ms) => new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));
  const stampOf = (text) => { const m = STAMP.exec(text || ''); return m ? { time: m[1], zone: (m[2] || '').trim() } : null; };
  const isNow = (time) => [Date.now(), Date.now() - 60000].map(hourMinute).includes(time);

  const pickRows = () => until(async () => {
    const rows = await page.evaluate(() => {
      const w = document.querySelector('.quick-input-widget');
      if (!w || !w.offsetParent) return null;
      return [...w.querySelectorAll('.quick-input-list .monaco-list-row')].map((r) => ({ text: r.innerText.replace(/\s+/g, ' ').trim(),
        label: ((r.querySelector('.label-name') || r.querySelector('.monaco-icon-label') || {}).textContent || '').trim(),
        active: r.classList.contains('focused') }));
    });
    return rows && rows.length ? rows : null;
  }, 10000, 250);
  const pick = (label) => page.locator('.quick-input-widget .quick-input-list .monaco-list-row').filter({ hasText: label }).first().click({ timeout: 10000 });
  /*
   * The modal dialog on screen. VS Code puts the row of buttons ahead of the message in the box and draws it below with
   * flex-direction: column-reverse, so text starts with the buttons' labels. message is the bold line and detail the line
   * under it; a dialog with no detail has its message in the detail element and message null.
   */
  const dialog = () => page.evaluate(() => {
    const d = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent);
    const part = (sel) => { const e = d.querySelector(sel); return e ? e.innerText.trim() : null; };
    return d ? { text: d.innerText.trim(), message: part('.dialog-message-text'), detail: part('.dialog-message-detail'),
      buttons: [...d.querySelectorAll('.dialog-buttons .monaco-button')].map((b) => b.innerText.trim()) } : null;
  });

  /* ── the look run ── */
  const entries = [];
  let previous = null, lookNo = 0, logAt = new Map();
  const cut = (png, clip) => {
    const img = pixels.decode(png);
    const x0 = Math.round(clip.x * SCALE), y0 = Math.round(clip.y * SCALE);
    const wd = Math.min(img.width - x0, Math.round(clip.width * SCALE)), ht = Math.min(img.height - y0, Math.round(clip.height * SCALE));
    if (wd < 1 || ht < 1) throw new Error('the close view lies outside the screenshot');
    const data = Buffer.alloc(wd * ht * 4);
    for (let y = 0; y < ht; y++) img.data.copy(data, y * wd * 4, ((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x0 + wd) * 4);
    return pixels.encode({ width: wd, height: ht, data });
  };
  const walk = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).flatMap((n) => (n.isDirectory() ? walk(path.join(d, n.name)) : [path.join(d, n.name)])); } catch (_) { return []; } };
  /* The lines Agent Tower and the extension host logged since the last picture. */
  const newLogLines = () => {
    const lines = [];
    for (const f of walk(path.join(profile.user, 'logs')).filter((x) => /(Agent Tower\.log|exthost\.log)$/.test(x))) {
      let text = '';
      try { text = fs.readFileSync(f, 'utf8'); } catch (_) { continue; }
      const from = logAt.get(f) || 0;
      logAt.set(f, text.length);
      lines.push(...text.slice(from).split('\n').filter((l) => l.trim()).slice(-40).map((l) => `[${path.basename(f)}] ${l}`));
    }
    return lines;
  };
  /*
   * A picture of the step's state. `target` is a locator or a box in CSS pixels for the close view, or null for the whole
   * window. Outside --look it saves the whole window only. First the pointer is moved off, unless spec.pointer is set
   * for a picture of a hover, and the notifications are cleared, unless spec.toasts is set for a picture of one.
   */
  const look = async (name, spec, target = null) => {
    if (!spec.pointer) await page.mouse.move(5, 5);
    if (!spec.toasts) await clearToasts();
    await sleep(300);
    await clearAgentHostNotice().catch(() => {});
    const n = String(++lookNo).padStart(2, '0');
    const full = `shots/${n}-${name}-full.png`, image = `shots/${n}-${name}.png`;
    const png = await page.screenshot({ animations: 'disabled' }).catch(() => null);
    if (png) fs.writeFileSync(path.join(out, full), png);
    if (!looking) return;
    const said = [];
    let box = null;
    try { box = target && typeof target.boundingBox === 'function' ? await target.boundingBox() : target; } catch (e) { said.push(`[ui] no box for the close view: ${e.message}`); }
    let made = false;
    if (box && png) {
      const pad = 6;
      const vp = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
      const x = Math.max(0, Math.floor(box.x - pad)), y = Math.max(0, Math.floor(box.y - pad));
      const clip = { x, y, width: Math.min(vp.width, Math.ceil(box.x + box.width + pad)) - x, height: Math.min(vp.height, Math.ceil(box.y + box.height + pad)) - y };
      try { if (clip.width >= 4 && clip.height >= 4) { fs.writeFileSync(path.join(out, image), cut(png, clip)); made = true; } } catch (e) { said.push(`[ui] ${e.message}`); }
    }
    if (!made && png) fs.copyFileSync(path.join(out, full), path.join(out, image));
    const size = (() => { try { const b = fs.readFileSync(path.join(out, image)); return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }; } catch (_) { return null; } })();
    const toastsNow = (await toasts().catch(() => [])).map((t) => `[notification on screen] ${t.text}${t.buttons.length ? ` [${t.buttons.join('] [')}]` : ''}`);
    entries.push({ name, features: FEATURES.filter((f) => f.looks.includes(name)).map((f) => f.id), expect: spec.expect, unchanged: spec.unchanged || null,
      image, full, previous, width: size ? size.width : null, height: size ? size.height : null, log: [...said, ...newLogLines(), ...toastsNow],
      ...(spec.note ? { note: spec.note } : {}) });
    previous = full;
    fs.writeFileSync(path.join(out, 'look.json'), JSON.stringify(entries, null, 2));
  };

  /* ═══ alone: nothing else uses Agent Tower ═══ */
  /* Its own chat pages use it, so with nothing else installed it shows its views and says nothing about being alone.
     The request limit is left alone here: the window would ask about it, and the main run's first-start step is where
     that question is checked, once per VS Code build. */
  writeSettings({ 'agentTower.webviewRequestLimit': 'leave' });
  await open('alone', []);
  appRoot = used.appRoot = await call('return vscode.env.appRoot;');
  putBackLimit(appRoot, note, 'from an earlier run');
  await step('alone', async () => {
    /* A notice would come a few seconds after the start, and VS Code takes an information notification off the screen 10
       seconds after it shows, buttons or not. So both are watched for from the start, the one about being alone for 15
       seconds and the token mode's for 30. */
    const quiet = noToast(ALONE, 15000).catch((e) => e);
    /* Agent Tower's chat pages put the work plan plugin in their agents, so a first install still has a token mode to
       pick. It is asked for on the chat pages, once one sends its first message (the chat window test's token-ask), and
       never in a notification: not as the window opens on the extension just installed, nor after a reload. The main
       window below has the same profile, and does not ask either. */
    const noAsk = await noToast(ASK_TOKEN, 30000).catch((e) => e);
    check(noAsk === true, 'on a first install, with its chat pages alone, no notice asks for a token mode as the window opens', await toasts());
    const owed = await tokenAskNow();
    check(!!owed && owed.start === 'new' && owed.ask === null, 'the mode is still to be picked, left for the chat pages to ask about at their first message', owed);
    await look('token-mode-no-notice', { toasts: true, expect: 'The whole window of a first install with only Agent Tower installed, some 30 seconds after it opened. No notification at the bottom right says that some features add text to the agent\'s context and use tokens, and none asks to choose a mode; the status bar\'s right end may show the token mode entry with a dashboard icon and All.' });
    check((await quiet) === true, 'installed with nothing else that uses it, Agent Tower says nothing about being alone, as its chat pages use it', await toasts());
    const bar = await until(() => page.evaluate(() => {
      const labels = [...document.querySelectorAll('.activitybar .action-item .action-label')].map((a) => a.getAttribute('aria-label') || '').filter((t) => /^Agent Tower/.test(t));
      return labels.length >= 2 && labels;
    }), 15000, 300);
    check(!!bar && bar.some((t) => /^Agent Tower - Conversations/.test(t)) && bar.some((t) => /^Agent Tower(?! - )/.test(t)), 'and its two entries are in the activity bar', bar);
    await look('alone-window', { expect: 'The whole window with only Agent Tower installed. The activity bar on the left has the icon of Agent Tower - Conversations (a box over two boxes) and the list icon of Agent Tower. No notification says that Agent Tower does nothing on its own.' });
    /* Reloaded, the window asks nothing either. */
    const before = Date.now();
    await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
    await sleep(2000);
    await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
    check(!!await w.hostUp(before), 'the window reloads');
    check((await noToast(ASK_TOKEN, 20000).catch((e) => e)) === true, 'and after the reload no notice asks for a token mode', await toasts());
    const still = await tokenAskNow();
    check(!!still && still.start === 'new' && still.ask === null, 'the mode still owed', still);
  });
  await shut();

  /* ═══ main: the stand-in source ═══ */
  writeSettings({ 'agentTower.webviewRequestLimit': undefined });
  /* The steps of this run show the stand-ins' conversations only: the chat pages' own sources would add theirs, and take
     the ids of the stand-ins of Claude Code, Codex and OpenCode. With AGENT_TOWER_CHAT_TEST_SOURCES_OFF the chat pages
     register none of them when they start, here and after every reload, so that the stand-in of Codex Plus, which
     registers as it activates, never finds the id taken. */
  await open('main', [SOURCE], { env: { ...env, AGENT_TOWER_CHAT_TEST_SOURCES_OFF: '1' } });
  appRoot = used.appRoot = await call('return vscode.env.appRoot;');
  quietChat = true;
  await chatSources('dispose');

  await step('first-start', async () => {
    const r = await src('return src.result;');
    check(!!r && r.accepted, 'the stand-in source is registered with Agent Tower', r);

    check(swLimit() === 32, 'VS Code\'s service-worker.js starts with the request limit at 32', { appRoot, limit: swLimit() });
    const lim = await toastWith(ASK_LIMIT, 30000);
    /* The token mode was asked for in the alone window, on the same profile. With that step left out, it may or may not
       have been asked there before the window closed, so this window may ask. */
    if (done.has('alone')) check(!(await toasts()).some((x) => x.text.includes(ASK_TOKEN)), 'this window, on the same profile as the one in the alone step, does not ask for a token mode in a notice either', await toasts());
    const want = linux ? ['Raise it this time', 'Leave it'] : ['Raise it, now and after updates', 'Raise it this time', 'Leave it'];
    check(!!lim && sameList(lim.buttons, want), `with agentTower.webviewRequestLimit at ask, a notice asks whether to raise VS Code's request limit, with ${want.join(', ')}`, lim || await toasts());
    if (lim && linux) check(/too many open files can crash a window/.test(lim.text), 'on Linux it says why VS Code has the limit there', lim.text);
    check(!!lim && /^\[[^\]]+\] /.test(lim.text) && !/^\[[^\]]+\] Agent Tower:/.test(lim.text),
      'its text starts with the time and then the question, with no Agent Tower: before it, as VS Code names the source below', lim && lim.text);
    await look('request-limit-notice', { toasts: true, expect: `A notification asking whether to raise the limit on requests in flight for webview tabs to 1000000 in VS Code's own files, with the buttons ${want.join(', ')}. ${linux ? 'It also says VS Code added the limit for Linux, where too many open files can crash a window. ' : ''}The text starts with the time and this machine's zone in brackets, such as [14:05 UTC], then Webview tabs across all VS Code windows, with no Agent Tower: in front. Source: Agent Tower is written at the bottom left. No text cut off.` },
      toastLoc(ASK_LIMIT));
    await press(ASK_LIMIT, 'Raise it this time');
    check(!!await until(() => swLimit() === 1000000, 20000, 250), 'Raise it this time raises the limit to 1000000 in VS Code\'s service-worker.js', swLimit());
    const said = await toastWith('request limit is now 1000000', 15000);
    check(!!said && /Quit and reopen VS Code/.test(said.text), 'and says to quit and reopen VS Code for it to apply', said || await toasts());
    check(await userValue('agentTower.webviewRequestLimit') === null, 'and leaves the setting at ask, so the next VS Code build is asked about again');
  });

  await step('request-limit', async () => {
    needs('first-start');
    await clearToasts();
    await exec('agentTower.restoreWebviewRequestLimit');
    check(swLimit() === 32, 'Put Back VS Code\'s Request Limit returns it to 32', swLimit());
    const back = await toastWith('request limit is back to 32', 10000);
    check(!!back, 'and says so', back || await toasts());
    check(await userValue('agentTower.webviewRequestLimit') === 'leave', 'and sets agentTower.webviewRequestLimit to leave, so nothing raises it again');
    await clearToasts();
    await exec('agentTower.restoreWebviewRequestLimit');
    check(!!await toastWith('request limit is already 32', 10000), 'run again, it says the limit is already 32', await toasts());
    await clearToasts();
    await setting('agentTower.webviewRequestLimit', 'raise');
    if (linux) {
      check(await noToast(ASK_LIMIT, 6000) && swLimit() === 32, 'on Linux, with raise the limit is not raised without asking, and a build already asked about is not asked about again', swLimit());
    } else {
      check(!!await until(() => swLimit() === 1000000, 20000, 250), `on ${process.platform}, raise raises the limit at once`, swLimit());
      check(await noToast(ASK_LIMIT, 1000), 'without asking');
      check(!!await toastWith('request limit is now 1000000', 10000), 'and says it is now 1000000', await toasts());
      await exec('agentTower.restoreWebviewRequestLimit');
      check(swLimit() === 32, 'and putting it back returns it to 32 again', swLimit());
    }
    await setting('agentTower.webviewRequestLimit', 'leave');
    await sleep(1500);
    check(swLimit() === 32 && await noToast(ASK_LIMIT, 1500), 'with leave, the file is left alone', swLimit());
    await clearToasts();
  });

  /* ── the Conversations view ── */
  const DOTS = [
    ['run', 'Running a turn', 'working', 'working', false],
    ['run-new', 'Running, with a reply not read yet', 'working', 'working', true],
    ['bg', 'Only background work left', 'working', 'background', false],
    ['bg-new', 'Background work, reply not read', 'working', 'background', true],
    ['prompt', 'At a permission prompt', 'prompt', 'waiting', false],
    ['done', 'Stopped, nothing new', 'idle', 'stopped', false],
    ['done-new', 'Stopped with a reply not read', 'unread', 'stopped', true],
    ['long', LONG, 'unread', 'stopped', true],
  ];
  const LOOK_OF = { working: ['codicon-circle-filled', 'charts.green'], background: ['codicon-circle', 'charts.green'], waiting: ['codicon-circle-filled', 'charts.red'],
    stopped: ['codicon-blank', ''] };
  const WORDS = { working: 'Running a turn', background: 'Turn over, only background work running', waiting: 'Waiting for you', stopped: 'Stopped' };
  /* Checks the icon, colour and bell of each row of DOTS; `glyph` is the bell the theme should draw. */
  const dotsWrong = async (glyph) => {
    const rows = await convRows() || [];
    const colors = { 'charts.green': await themeColor('charts.green'), 'charts.red': await themeColor('charts.red') };
    const wrong = [];
    for (const [, title, , activity, unseen] of DOTS) {
      const r = rows.find((x) => x.title === title);
      if (!r) { wrong.push({ title, missing: true }); continue; }
      const [icon, color] = LOOK_OF[activity];
      const bad = [];
      if (r.icon !== icon) bad.push(`icon ${r.icon}, want ${icon}`);
      if ((color ? colors[color] : '') !== r.color) bad.push(`colour ${r.color || 'none'}, want ${color ? colors[color] : 'none'}`);
      if (unseen ? r.badge !== glyph : r.badge) bad.push(`envelope ${JSON.stringify(r.badge)}, want ${unseen ? JSON.stringify(glyph) : 'none'}`);
      if (!r.aria.includes(WORDS[activity]) || r.aria.includes('Has a reply you have not read') !== unseen) bad.push('the tooltip does not say its activity and whether a reply is unread');
      if (bad.length) wrong.push({ title, bad });
    }
    return wrong;
  };

  await step('notice-time', async () => {
    needs('request-limit');
    /* The Answer view's page runs on the reader's machine and reports its time zone. */
    await exec('agentTower.answer.focus');
    let last = '';
    const said = await until(async () => {
      await clearToasts();
      await exec('agentTower.showAttention');
      const t = await toastWith('No conversation needs you now.', 5000);
      last = t ? t.text : '';
      const s = stampOf(last);
      return s && !s.zone && last;
    }, 20000, 500);
    const s = stampOf(said || last);
    check(!!said && isNow(s.time) && said.endsWith('] No conversation needs you now.'),
      'once a page has reported the reader\'s zone, a notification starts with the hour and minute there and names no zone', last);
    await look('notice-time', { toasts: true, expect: 'A notification at the bottom right with the time in square brackets before its text, No conversation needs you now. The time is two-digit hours and minutes, such as [14:05], with nothing else in the brackets, and the text is not cut off.' },
      toastLoc('No conversation needs you now.'));
    await clearToasts();
  });

  await step('settings-scope', async () => {
    /* Every setting of Agent Tower written to this workspace's settings: VS Code takes it there and reads it back for a
       window setting, and refuses it for an application or a machine setting, as test/vscode/lib/settings-scope.js lists
       each one's scope. Each value written is the setting's default, so nothing else changes; each is taken out again,
       and the folder's settings file is put back as it was. */
    const { SCOPES } = require('./lib/settings-scope');
    const file = path.join(profile.folder, '.vscode', 'settings.json');
    const had = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    let r = null;
    try {
      r = await call(`const ext = vscode.extensions.getExtension('xnervwang.agent-tower');
        const props = ext.packageJSON.contributes.configuration.properties;
        const out = { declared: {}, taken: {}, refused: {} };
        const blank = (s) => (s.default !== undefined ? s.default : s.type === 'boolean' ? false : s.type === 'array' ? [] : s.type === 'object' ? {} : s.type === 'string' ? '' : 0);
        for (const [k, s] of Object.entries(props)) {
          out.declared[k] = s.scope || 'window';
          const value = blank(s);
          const c = vscode.workspace.getConfiguration();
          let wrote = false;
          try { await c.update(k, value, vscode.ConfigurationTarget.Workspace); wrote = true; } catch (e) { out.refused[k] = String((e && e.message) || e).slice(0, 160); }
          const i = vscode.workspace.getConfiguration().inspect(k);
          out.taken[k] = wrote && !!i && JSON.stringify(i.workspaceValue) === JSON.stringify(value);
          if (wrote) { try { await c.update(k, undefined, vscode.ConfigurationTarget.Workspace); } catch (_) { /* taken out with the file below */ } }
        }
        return out;`, null, 300000);
    } finally {
      if (had === null) { try { fs.rmSync(file, { force: true }); } catch (_) { /* none */ } } else fs.writeFileSync(file, had);
    }
    check(!!r, 'every setting is written to the workspace settings and read back', r);
    if (!r) return;
    const keys = Object.keys(r.declared).sort();
    check(JSON.stringify(keys) === JSON.stringify(Object.keys(SCOPES).sort()), 'the list of scopes names every setting of package.json, and no other',
      { missing: keys.filter((k) => !SCOPES[k]), extra: Object.keys(SCOPES).filter((k) => !r.declared[k]) });
    const drift = keys.filter((k) => SCOPES[k] && r.declared[k] !== SCOPES[k]);
    check(!drift.length, 'each setting is declared with the scope the list gives it', drift.map((k) => [k, r.declared[k], SCOPES[k]]));
    const wrong = keys.filter((k) => SCOPES[k] && (SCOPES[k] === 'window') !== (r.taken[k] === true));
    check(!wrong.length, 'a window setting is taken from the workspace settings; an application or a machine setting is refused there',
      wrong.map((k) => [k, SCOPES[k], r.taken[k] ? 'taken' : `refused: ${r.refused[k] || 'not read back'}`]));
    /* A picture of the folder's settings file holding two window settings, the application one beside them refused. */
    try {
      const shown = await call(`const c = vscode.workspace.getConfiguration();
        await c.update('agentTower.chat.timestamps', false, vscode.ConfigurationTarget.Workspace);
        await c.update('agentTower.notifications.finished', false, vscode.ConfigurationTarget.Workspace);
        let refused = false;
        try { await c.update('agentTower.chat.escapeStops', false, vscode.ConfigurationTarget.Workspace); } catch (_) { refused = true; }
        const d = await vscode.workspace.openTextDocument(vscode.Uri.file(arg));
        await vscode.window.showTextDocument(d, { preview: false });
        return refused;`, file);
      check(shown === true, 'beside the two window settings written there, agentTower.chat.escapeStops is refused in the workspace settings', shown);
      await look('settings-scope-workspace-file', { expect: 'An editor tab with the folder\'s .vscode/settings.json: it holds "agentTower.chat.timestamps": false and "agentTower.notifications.finished": false, and no "agentTower.chat.escapeStops" line. No error and no notification.' });
    } finally {
      await exec('workbench.action.closeActiveEditor').catch(() => {});
      if (had === null) { try { fs.rmSync(file, { force: true }); } catch (_) { /* none */ } } else fs.writeFileSync(file, had);
    }
    await clearToasts();
  });

  await step('conversation-dots', async () => {
    await openNotes();
    await conversations(DOTS.map(([id, title, state, activity, unseen]) => conv(id, title, state, activity, unseen)));
    await showConversations();
    const listed = await until(async () => { const r = await convRows(); return r && DOTS.every(([, t]) => r.some((x) => x.title === t)) && r; }, 20000, 300);
    check(!!listed, `the Conversations view lists the ${DOTS.length} conversations of the stand-in source`, await convRows());
    const wrong = await until(async () => { const x = await dotsWrong(COLOUR); return x.length ? null : x; }, 10000, 500) || await dotsWrong(COLOUR);
    check(!wrong.length, 'each row\'s icon says its activity: a green dot running a turn, a green ring with only background work left, a red dot at a permission prompt, none stopped; and the dark theme\'s bell ends each row with a reply not read, and no other', wrong);
    const run = await convRow('Running a turn');
    check(!!run && /working · no work plan/.test(run.description), 'a row\'s description says its state and that it keeps no work plan', run && run.description);
    await look('conversation-dots', { expect: 'The Conversations view in the panel lists eight conversations. Running a turn and Running, with a reply not read yet have a filled green dot; Only background work left and Background work, reply not read have a hollow green ring; At a permission prompt has a filled red dot, the only red one; Stopped with a reply not read, Stopped, nothing new and the row with the long title have no dot, their titles lined up with the others. A bell ends the rows Running, with a reply not read yet; Background work, reply not read; Stopped with a reply not read; and the long one, and no other row. No row has a blue dot; the blue count on the panel\'s Conversations tab is not a row\'s dot.' },
      pane('agentTower.conversations'));
  });

  await step('envelope-read', async () => {
    needs('conversation-dots');
    await openConv('done-new');
    await frontIs('Stopped with a reply not read');
    /* Opening an editor gives a maximized panel its height back. */
    await showConversations();
    const gone = await until(async () => { const r = await convRow('Stopped with a reply not read'); return r && !r.badge && r; }, 15000, 300);
    check(!!gone, 'opening a conversation with a reply not read takes the bell off its row', await convRow('Stopped with a reply not read'));
    const others = (await convRows() || []).filter((r) => r.badge).map((r) => r.title);
    check(sameList(others.sort(), ['Background work, reply not read', LONG, 'Running, with a reply not read yet'].sort()), 'and leaves the others\' bells', others);
    await look('envelope-read', { expect: 'The same eight rows. Stopped with a reply not read now has no bell and no dot (its long title may leave no room for the idle after it); Running, with a reply not read yet, Background work, reply not read and the long-titled row still end with a bell.' },
      pane('agentTower.conversations'));
    await patch('done-new', { unseen: true, state: 'unread' });
    await openNotes();
  });

  await step('envelope-themes', async () => {
    needs('conversation-dots');
    await showConversations();
    const inTheme = async (name, glyph) => {
      await theme(name);
      const wrong = await until(async () => { const x = await dotsWrong(glyph); return x.length ? null : x; }, 15000, 500) || await dotsWrong(glyph);
      check(!wrong.length, `in ${name} each row with a reply not read ends with the bell ${glyph}, and the dots take that theme's green and red`, wrong);
    };
    const said = (name, glyph) => ({ expect: `The Conversations view in the ${name} theme. The four rows with a reply not read end with a bell (Stopped with a reply not read has one again, as the script marked it unread after the step before), drawn as a golden bell where the machine has a colour emoji font, and otherwise as an outline (the text is the character the window test checks), easy to see on the ${name !== THEMES.dark ? 'light' : 'dark'} background, not a white or faint emoji; the dots are the theme's colours: green, filled for running a turn and hollow for only background work left, and a filled red one on At a permission prompt; the stopped rows have none.` });
    await inTheme(THEMES.light, TEXT);
    await look('envelope-light', said(THEMES.light, TEXT), pane('agentTower.conversations'));
    await inTheme(THEMES.hcLight, TEXT);
    await look('envelope-high-contrast-light', said(THEMES.hcLight, TEXT), pane('agentTower.conversations'));
    await inTheme(THEMES.dark, COLOUR);
    await look('envelope-dark', said(THEMES.dark, COLOUR), pane('agentTower.conversations'));
  });

  await step('narrow-panel', async () => {
    needs('conversation-dots');
    await showConversations();
    const view = pane('agentTower.conversations');
    const box = await view.boundingBox();
    const sash = await view.evaluate((p) => {
      const right = p.getBoundingClientRect().right;
      const s = [...document.querySelectorAll('.part.panel .monaco-sash.vertical')].map((el) => el.getBoundingClientRect())
        .find((r) => r.height > 0 && Math.abs(r.left + r.width / 2 - right) < 8);
      return s ? { x: s.left + s.width / 2, y: s.top + s.height / 2 } : null;
    });
    if (!sash) throw new Error('no sash beside the Conversations view to narrow it with');
    await page.mouse.move(sash.x, sash.y);
    await page.mouse.down();
    await page.mouse.move(sash.x - (box.width - 230), sash.y, { steps: 10 });
    await page.mouse.up();
    await sleep(800);
    const width = Math.round((await view.boundingBox()).width);
    const long = await convRow(LONG);
    check(!!long && long.cut && long.badge === COLOUR && long.room >= 8 && long.fits,
      `narrowed to ${width} px, the long title is cut short and its bell stays whole at the row's end`, long);
    const lost = (await convRows() || []).filter((r) => r.badge && (r.room < 8 || !r.fits)).map((r) => r.title);
    check(!lost.length, 'and no other row\'s bell loses its room', lost);
    await look('narrow-panel', { expect: 'The Conversations view, narrowed to about 230 pixels. The long title ends in an ellipsis, and after it the bell is drawn whole, inside the view. The other rows with a bell keep theirs whole too.' }, view);
    await page.mouse.move(sash.x - (box.width - 230), sash.y);
    await page.mouse.down();
    await page.mouse.move(sash.x, sash.y, { steps: 10 });
    await page.mouse.up();
    await sleep(500);
  });

  await step('stopped-group', async () => {
    writePlan('paused', { nodes: [{ title: 'Port the importer', state: 'todo' }, { title: 'Write the notes', state: 'done' }] });
    await conversations([conv('run', 'Running a turn', 'working', 'working'), conv('paused', 'Paused for the night', 'idle', 'stopped', false, { running: false })]);
    await showConversations();
    const group = await until(async () => (await convRows() || []).find((r) => r.title === '1 not running, with open rows'), 15000, 300);
    check(!!group && group.icon === 'codicon-history' && group.expanded === 'false', 'a stopped conversation with open rows is listed under 1 not running, with open rows, folded', group);
    await clearToasts();
    await rowLoc('agentTower.conversations', '1 not running, with open rows').locator('.monaco-tl-twistie').click();
    const child = await until(async () => (await convRows() || []).find((r) => r.title === 'Paused for the night'), 10000, 300);
    check(!!child && child.level === 2 && child.icon === 'codicon-blank' && /^1 open · idle$/.test(child.description), 'unfolded, it shows the conversation with no dot and its one open row', child);
    const read = await convRows() || [];
    const seen = { group: (read.find((r) => r.title === '1 not running, with open rows') || {}).shown || '', child: (read.find((r) => r.title === 'Paused for the night') || {}).shown || '' };
    check(seen.group.startsWith('1 not running') && /Paused for the night 1 open/.test(seen.child),
      'in the panel\'s half width neither the group\'s count nor the conversation\'s 1 open is cut off', seen);
    await look('stopped-group', { expect: 'The Conversations view: Running a turn with a green dot, then a row 1 not running, with open rows with a history icon, unfolded (the end of its label may be cut off), and under it Paused for the night with no dot and 1 open · idle beside it. Where the view is too narrow for the whole row, the · idle may be cut off, but not the 1 at the start of the group row or the 1 open.' }, pane('agentTower.conversations'));
  });

  await step('problem-row', async () => {
    await showConversations();
    await src('return src.setProblem(arg);', 'the made-up agent could not read its sessions folder');
    const row = await until(async () => { const r = await convRows(); return r && r[0] && r[0].title === 'Could not list the running conversations' && r[0]; }, 15000, 300);
    check(!!row && row.icon === 'codicon-warning' && row.aria.includes('could not read its sessions folder'),
      'a source that says what went wrong with its list gets a warning row at the top, with what it said in the tooltip', row || await convRows());
    await look('problem-row', { expect: 'The Conversations view\'s first row is Could not list the running conversations, with an orange warning icon; a view this narrow may cut that title short. Any conversations listed follow it.' }, pane('agentTower.conversations'));
    await src('return src.setProblem("");');
    check(!!await until(async () => { const r = await convRows(); return r && !r.some((x) => x.title === 'Could not list the running conversations'); }, 15000, 300),
      'and the row goes once the list comes back without one');
  });

  /* When the question plans were written; a step's "asked 1m ago" is counted from it. */
  let qAt = Date.now();
  const QPLANS = () => {
    qAt = Date.now();
    writePlan('asks-new', { nodes: [
      { title: 'Pick the release branch', state: 'waiting', waitingOn: 'user', question: Q1, asked: iso(qAt - 60e3), since: iso(qAt - 60e3),
        opened: iso(qAt - 2 * HOUR), detail: 'The hotfix branch has two fixes main does not have yet.' },
      { title: 'Rewrite the parser', state: 'doing', since: iso(qAt - 600e3), opened: iso(qAt - 2 * HOUR), detail: 'The old parser reads only the first format.' },
      { title: 'Update the changelog', state: 'todo', opened: iso(qAt - HOUR) }] });
    writePlan('asks-old', { nodes: [{ title: 'Choose the log format', state: 'waiting', waitingOn: 'user', question: Q2, asked: iso(qAt - 3 * 86400e3),
      since: iso(qAt - 3 * 86400e3), opened: iso(qAt - 3 * 86400e3) }] });
  };
  const QCONVS = () => [
    conv('asks-new', 'Asked about the release branch', 'idle', 'stopped', false, { lastUserAt: qAt - HOUR }),
    conv('asks-old', 'Asked days ago', 'working', 'working', false, { lastUserAt: qAt - 60e3 }),
  ];

  await step('question-rows', async () => {
    QPLANS();
    await conversations(QCONVS());
    await showConversations();
    const got = await until(async () => {
      const r = await convRows() || [];
      const a = r.find((x) => x.title === 'Asked about the release branch'), b = r.find((x) => x.title === 'Asked days ago');
      return a && b && r.some((x) => x.title === `1. ${Q1}`) && { a, b, q: r.find((x) => x.title === `1. ${Q1}`) };
    }, 15000, 300);
    check(!!got, 'a conversation with a plan question waiting on the user is listed with the question under it', await convRows());
    if (!got) return;
    const red = await themeColor('charts.red'), green = await themeColor('charts.green');
    check(got.a.icon === 'codicon-circle-filled' && got.a.color === red && got.a.expanded === 'true' && /^1 question · \d+ open · needs you$/.test(got.a.description),
      'a question asked after the user\'s last message makes the conversation red, unfolded, and says it needs you', got.a);
    check(got.b.icon === 'codicon-circle-filled' && got.b.color === green && /^1 question · \d+ open · working$/.test(got.b.description),
      'a question asked before it does not turn a running conversation red, nor make it say it needs you', got.b);
    check(got.q.icon === 'codicon-question' && /^asked 1m ago$/.test(got.q.description), 'the question row has a question mark and how long ago it was asked', got.q);
    const badge = () => page.evaluate(() => {
      const a = [...document.querySelectorAll('.part.panel .composite-bar .action-item')].find((x) => /Conversations/.test(x.innerText || x.getAttribute('aria-label') || ''));
      const b = a && a.querySelector('.badge-content');
      return b ? b.innerText.trim() : '';
    });
    /* The status bar entry and the tab's badge are read once they have taken in this list, as the other steps read the
       count: the conversations of the steps before may still be counted there a moment after the rows have changed. */
    const counted = await until(async () => { const s = await entry('conversations'); const b = await badge(); return s && /1 conversation needs you/.test(s.text) && b === '1' ? { s, b } : null; }, 10000, 300);
    const tab = counted ? counted.b : await badge();
    const st = counted ? counted.s : await entry('conversations');
    check(!!st && /1 conversation needs you/.test(st.text) && !st.warning && !st.error,
      'the status bar entry, with no background, says 1 conversation needs you: only the conversation whose question came after the user\'s last message counts', st);
    check(tab === '1', 'and the Conversations tab\'s badge counts the same one conversation, not the two questions', tab);
    await look('question-rows', { expect: 'Asked about the release branch has a red dot; its title may fill the row, leaving no room for what follows it. Where a row has room after its title, what follows starts with its count, such as 1 question on Asked days ago. Under Asked about the release branch are the question Release from main or from the hotfix branch? (amber question mark; it may be cut short, and asked 1m ago after it with it) and the doing row 2. Rewrite the parser. Asked days ago has a green dot, not red, with its own question under it. The Conversations tab shows a badge of 1, and the status bar has 1 conversation needs you with no yellow or red behind it, its icon and words in the theme\'s chart blue.' },
      pane('agentTower.conversations'));
  });

  /* Waits for the Answer view's page to show the conversation titled `want.title`, with a question, or with its brief
     when `want.brief` is set. */
  const answerFrame = (want) => until(async () => {
    for (const f of page.frames()) {
      try {
        if (await f.evaluate((x) => {
          const m = document.getElementById(x.brief ? 'brief' : 'main'), t = document.getElementById(x.brief ? 'btitle' : 'conversation');
          return !!m && m.style.display === 'flex' && !!t && t.textContent === x.title;
        }, want)) return f;
      } catch (_) { /* not that frame */ }
    }
    return null;
  }, 20000, 300);
  const answerSays = (f) => f.evaluate(() => ({ row: document.getElementById('row').textContent, question: document.getElementById('question').textContent,
    status: document.getElementById('status').textContent, text: document.getElementById('text').value, send: !document.getElementById('send').disabled,
    box: !document.getElementById('text').disabled, placeholder: document.getElementById('text').placeholder }));
  /* How the Answer view's page fits its width: whether anything scrolls sideways, whether a button runs past the
     view's edge, and how wide the status line is next to the view. */
  const answerFits = (f) => f.evaluate(() => {
    const width = document.documentElement.clientWidth, st = document.getElementById('status'), main = document.getElementById('main');
    const out = [...document.querySelectorAll('#bar button')].filter((b) => b.offsetParent)
      .some((b) => { const r = b.getBoundingClientRect(); return r.left < 0 || r.right > width + 0.5; });
    /* The question scrolls inside #main, so a sideways overflow there does not widen the page. */
    const inner = main && main.offsetParent ? main.scrollWidth - main.clientWidth : 0;
    return { width, scroll: document.documentElement.scrollWidth + Math.max(0, inner), out, status: st.offsetParent ? Math.round(st.getBoundingClientRect().width) : 0,
      tall: { page: document.documentElement.scrollHeight - document.documentElement.clientHeight, main: main && main.offsetParent ? main.scrollHeight - main.clientHeight : 0 } };
  });
  const fitsWide = (x) => !!x && x.scroll <= x.width && !x.out && x.status * 2 >= x.width;
  /* Where the Answer view's page sits in the window, in CSS pixels: the right edge of what the panel shows, the view's
     pane, the frame VS Code lays over it, the width the page is given, and the right edge of the box and the buttons. */
  const answerBox = async (f) => {
    const frame = await (async () => { try { const e = await f.frameElement(); return e ? await e.boundingBox() : null; } catch (_) { return null; } })();
    const p = await pane('agentTower.answer').boundingBox().catch(() => null);
    const shown = await page.evaluate(() => { const c = document.querySelector('[id="workbench.parts.panel"] .content'); return c ? c.getBoundingClientRect().right : null; });
    const doc = await f.evaluate(() => ({ width: document.documentElement.clientWidth,
      edge: Math.max(...[document.getElementById('text'), ...document.querySelectorAll('#bar button')].filter((e) => e.offsetParent)
        .map((e) => e.getBoundingClientRect().right)) }));
    const r = (v) => Math.round(v * 10) / 10;
    return { shown: shown === null ? null : r(shown), pane: p ? [r(p.x), r(p.x + p.width)] : null, frame: frame ? [r(frame.x), r(frame.x + frame.width)] : null,
      page: doc.width, edge: frame ? r(frame.x + doc.edge) : null };
  };
  /* The status bar entry while a conversation needs the user, in a light and a dark theme: no background of its own,
     its icon and words in Agent Tower's attention colour (agentTower.statusBar.attentionForeground), which is the
     theme's chart blue in both. A close picture of the bar's right end in each theme is kept as
     statusbar-need-you-<theme>.png. */
  await step('status-need-you-look', async () => {
    needs('question-rows');
    const read = () => page.evaluate(() => {
      const e = document.getElementById('xnervwang.agent-tower.agentTower.conversations');
      if (!e || !e.offsetParent) return null;
      const probe = document.createElement('div');
      probe.style.cssText = 'position: absolute; width: 0; height: 0; color: var(--vscode-charts-blue);';
      /* The theme's colours are set on the workbench, not on the document's body. */
      (document.getElementById('workbench.parts.statusbar') || document.body).append(probe);
      const want = { fg: getComputedStyle(probe).color };
      probe.remove();
      const label = e.querySelector('.statusbar-item-label') || e;
      return { text: e.innerText.trim(), warning: e.classList.contains('warning-kind'), error: e.classList.contains('error-kind'), bg: getComputedStyle(e).backgroundColor,
        fg: getComputedStyle(label).color, want };
    });
    try {
      for (const [key, name] of [['light', THEMES.light], ['dark', THEMES.dark]]) {
        await theme(name);
        const plain = (r) => r && !r.warning && !r.error && /rgba\(0, 0, 0, 0\)|transparent/.test(r.bg);
        const got = await until(async () => { const r = await read(); return r && /1 conversation needs you/.test(r.text) && plain(r) && r.fg === r.want.fg ? r : null; }, 15000, 300) || await read();
        check(!!got && /1 conversation needs you/.test(got.text) && plain(got) && got.fg === got.want.fg,
          `in ${name} the entry saying 1 conversation needs you has no background, its icon and words in the theme's chart blue`, got);
        await page.mouse.move(5, 5);
        await clearToasts();
        await sleep(400);
        const box = await entryLoc('conversations').boundingBox().catch(() => null);
        const bar = await page.locator('#workbench\\.parts\\.statusbar').boundingBox().catch(() => null);
        if (box && bar) {
          const vp = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
          const x = Math.max(0, Math.floor(box.x - 220)), y = Math.max(0, Math.floor(bar.y - 1));
          const clip = { x, y, width: Math.min(vp.width, Math.ceil(box.x + box.width + 220)) - x, height: Math.min(vp.height, Math.ceil(bar.y + bar.height + 1)) - y };
          await page.screenshot({ path: path.join(shotsDir, `statusbar-need-you-${key}.png`), clip, animations: 'disabled' }).catch(() => null);
        }
        const said = { expect: `The status bar at the bottom right in the ${name} theme: the entry with the speech-bubble icon reads 1 conversation needs you with no background of its own, its icon and words in blue, readable on the bar and not cut off.` };
        if (key === 'light') await look('status-need-you-light', said, page.locator('#workbench\\.parts\\.statusbar'));
        else await look('status-need-you-dark', said, page.locator('#workbench\\.parts\\.statusbar'));
      }
    } finally {
      await theme(THEMES.dark);
    }
  });

  const answers = () => src('return src.state.answers;');
  let answer = null;

  await step('answer-sent', async () => {
    needs('question-rows');
    await showConversations();
    await viaUi('agentTower.answerQuestion', () => clickRow('agentTower.conversations', `1. ${Q1}`));
    answer = await answerFrame({ title: 'Asked about the release branch' });
    check(!!answer, 'a click on the question shows it in the Answer view, under its conversation\'s title');
    if (!answer) return;
    const shown = await answerSays(answer);
    check(shown.question === Q1 && /^Row 1: Pick the release branch · asked 1m ago$/.test(shown.row) && shown.box && !shown.send
      && /Ctrl\+Enter sends it/.test(shown.placeholder),
      'with its row, how long ago it was asked, and an empty box to answer in that says Ctrl+Enter sends, Send disabled until something is typed', shown);
    await look('answer-question', { expect: 'The Answer view, right of Conversations: Asked about the release branch in bold, Row 1: Pick the release branch · asked 1m ago, the question Release from main or from the hotfix branch?, a folded Row details, an empty box with its placeholder, and the buttons Go to the conversation and Send, Send greyed out.' },
      pane('agentTower.answer'));
    const before = (await answers()).length;
    await clearToasts();
    await answer.locator('#text').fill('From main.');
    await answer.locator('#send').click();
    const got = await until(async () => { const a = await answers(); return a.length > before && a[a.length - 1]; }, 20000, 300);
    check(!!got && got.sessionId === 'asks-new' && got.text === `My answer to row 1 ("${Q1}"):\nFrom main.` && !!got.deliveryId,
      'Send hands the conversation the answer with its row and question, through the window that shows it', got);
    const sent = await until(async () => { const s = await answerSays(answer); return /^Sent at \d\d:\d\d\.$/.test(s.status) && s; }, 15000, 300);
    check(!!sent && sent.text === '', 'and the view says when it was sent and empties the box', sent || await answerSays(answer));
    await look('answer-sent', { expect: 'The Answer view with the same question, an empty box, and Sent at HH:MM. in grey beside the buttons, or on a line of its own above them where the view is narrow. No error text.' }, pane('agentTower.answer'));
  });

  /* Alt+Enter (Option+Enter on a Mac) starts a new line in the box, as in the chat pages' boxes, and sends nothing. */
  await step('answer-keys', async () => {
    needs('answer-sent');
    const before = (await answers()).length;
    const box = answer.locator('#text');
    await box.fill('one');
    await box.press('Alt+Enter');
    await box.pressSequentially('two');
    const got = await until(async () => { const s = await answerSays(answer); return s.text === 'one\ntwo' ? s : null; }, 5000, 100);
    check(!!got, 'Alt+Enter in the box starts a new line where the caret is', got || await answerSays(answer));
    await sleep(600);
    const after = await answers();
    check(after.length === before, 'and sends nothing', after.slice(before));
    await box.fill('');
  });

  await step('answer-drafted', async () => {
    needs('answer-sent');
    await src('return src.configure({ outcome: { outcome: "drafted" } });');
    const before = (await answers()).length;
    await answer.locator('#text').fill('From the hotfix branch.');
    await answer.locator('#text').press('Control+Enter');
    check(!!await until(async () => (await answers()).length > before, 20000, 300), 'Ctrl+Enter sends it too');
    const said = await until(async () => { const s = await answerSays(answer); return /^Put in the conversation's input box at \d\d:\d\d, not sent\./.test(s.status) && s; }, 15000, 300);
    check(!!said && said.text === 'From the hotfix branch.', 'for an answer left in the conversation\'s input box, the view says it is there and was not sent, and keeps the draft', said || await answerSays(answer));
    const fits = await answerFits(answer);
    check(fitsWide(fits), 'in the panel\'s half width that line takes at least half the view, and nothing runs past the view\'s edge', fits);
    await look('answer-drafted', { expect: 'The Answer view keeps From the hotfix branch. in the box, and says it was put in the conversation\'s input box at a time, not sent, and to press Enter there. That text runs across the view, on its own lines above the buttons where it does not fit beside them; both buttons are whole, inside the view, and nothing scrolls sideways.' }, pane('agentTower.answer'));
  });

  await step('answer-not-received', async () => {
    /* It sends the draft that the answer-drafted step leaves in the box. */
    needs('answer-drafted');
    await src('return src.configure({ canDeliver: false, outcome: { outcome: "submitted" } });');
    await clearToasts();
    await answer.locator('#send').click();
    const said = await until(async () => { const s = await answerSays(answer); return /^Not sent: no VS Code window with this conversation open took it\. Copied to the clipboard\.$/.test(s.status) && s; }, 40000, 500);
    check(!!said, 'when no window takes an answer in 15 seconds, the view says it was not sent and copies it to the clipboard', said || await answerSays(answer));
    const fits = await answerFits(answer);
    check(fitsWide(fits), 'that line too takes at least half the view, and nothing runs past the view\'s edge', fits);
    const clip = await call('return vscode.env.clipboard.readText();');
    check(clip === `My answer to row 1 ("${Q1}"):\nFrom the hotfix branch.`, 'the clipboard holds the answer as it would have been sent', clip);
    await look('answer-not-received', { expect: 'The Answer view keeps the draft and says, in red, Not sent: no VS Code window with this conversation open took it. Copied to the clipboard. The text runs across the view rather than in a narrow column, the buttons are whole and inside the view, and there is no sideways scroll bar.' }, pane('agentTower.answer'));
    await src('return src.configure({ canDeliver: true });');
    await openNotes();
    await clearToasts();
    await answer.locator('#open').click();
    check(!!await frontIs('Asked about the release branch'), 'Go to the conversation in the Answer view brings the conversation\'s tab to the front', await frontTab());
    await openNotes();
  });

  /* A supervisor's suggested answer, through the core's answerDraft(): it never replaces what the user typed, fills an empty
     box with a line naming the supervisor, and is sent as the user's own answer once they change and send it. */
  const SUGGESTION = 'From main, after the two fixes are merged.';
  const suggest = (text) => call('const core = vscode.extensions.getExtension("xnervwang.agent-tower").exports.agentTower; '
    + 'return core.answerDraft({ sourceId: "codex", sessionId: "asks-new", row: "1", text: arg, from: "Release supervisor" });', text);
  const hintOf = (f) => f.evaluate(() => document.getElementById('suggested').textContent);
  await step('answer-suggested', async () => {
    needs('answer-sent');
    /* Types again the user's draft that the steps before leave in the box, so that this step also runs alone. */
    await answer.locator('#text').fill('From the hotfix branch.');
    await sleep(300);
    const kept = await suggest(SUGGESTION);
    check(!!kept && kept.outcome === 'kept' && (await answerSays(answer)).text === 'From the hotfix branch.',
      'a supervisor\'s suggestion does not replace an answer the user has typed', kept);
    await answer.locator('#text').fill('');
    await sleep(300);
    const last = (await answerSays(answer)).status;
    const r = await suggest(SUGGESTION);
    const shown = await until(async () => { const s = await answerSays(answer); return s.text === SUGGESTION && s; }, 10000, 300);
    const hint = await hintOf(answer);
    check(!!r && r.outcome === 'drafted' && !!shown && shown.send
      && hint === 'Suggested by supervisor "Release supervisor".',
    'in an empty box it becomes the draft, with a line above the box naming the supervisor, and Send is enabled', { r, shown, hint });
    check(!!last && !!shown && shown.status === '', 'and the status line is empty, since the suggestion has not been sent', { last, now: shown && shown.status });
    /* The step before ends with notes.txt in front, which leaves a short window's panel too low for the question and
       Send. */
    await showConversations();
    await look('answer-suggested', { expect: 'The Answer view with the release branch question; above the box, in grey italics, Suggested by supervisor "Release supervisor".; the box holds From main, after the two fixes are merged.; Send is enabled, with no status text beside it.' },
      pane('agentTower.answer'));
    await answer.locator('#text').fill(`${SUGGESTION} Tag it 2.4.`);
    const gone = await hintOf(answer);
    const later = await suggest('From the hotfix branch.');
    check(gone === '' && !!later && later.outcome === 'kept' && (await answerSays(answer)).text === `${SUGGESTION} Tag it 2.4.`,
      'once the user changes it, the line goes and a later suggestion leaves their text alone', { gone, later });
    const before = (await answers()).length;
    await answer.locator('#send').click();
    const got = await until(async () => { const a = await answers(); return a.length > before && a[a.length - 1]; }, 20000, 300);
    check(!!got && got.text === `My answer to row 1 ("${Q1}"):\n${SUGGESTION} Tag it 2.4.`,
      'Send gives the conversation the text in the box as the user\'s answer, exactly like an answer they typed', got);
  });

  /* A question whose conversation is not running: Send opens the conversation first, here through its row in the session
     list, as this window has its project open, and the answer goes once the conversation can take it. */
  const Q3 = 'Keep the old importer for one more release?';
  await step('answer-not-running', async () => {
    needs('question-rows');
    writePlan('asks-stopped', { nodes: [{ title: 'Decide on the importer', state: 'waiting', waitingOn: 'user', question: Q3,
      asked: iso(Date.now() - 60e3), since: iso(Date.now() - 60e3) }] });
    await conversations(QCONVS().concat([conv('asks-stopped', 'Stopped with a question', 'idle', 'stopped', false, { running: false })]));
    await src('return src.close("asks-stopped");');
    await src('return src.configure({ canDeliver: "tabs", outcome: { outcome: "submitted" } });');
    await viaUi('agentTower.answerQuestionOf', () => exec('agentTower.answerQuestionOf', { sourceId: 'codex', sessionId: 'asks-stopped' }));
    const f = await answerFrame({ title: 'Stopped with a question' });
    check(!!f, 'the question of a conversation that is not running shows in the Answer view');
    if (!f) return;
    const idle = await answerSays(f);
    check(idle.question === Q3 && idle.box && !idle.send && idle.status === 'Not running. Send opens the conversation first, then sends the answer.',
      'its box takes an answer, Send waits for text, and the view says that Send opens the conversation first', idle);
    await showConversations();
    await look('answer-not-running', { expect: 'The Answer view: Stopped with a question in bold, Row 1: Decide on the importer, the question Keep the old importer for one more release?, an empty box with its placeholder, Not running. Send opens the conversation first, then sends the answer. in grey beside or above the buttons, and Send greyed out.' },
      pane('agentTower.answer'));
    /* The session list reads the new conversation within a second of the change. */
    await sleep(1500);
    const before = (await answers()).length;
    await f.locator('#text').fill('Keep it one more release.');
    await f.locator('#send').click();
    const got = await until(async () => { const a = await answers(); return a.length > before && a[a.length - 1]; }, 30000, 300);
    check(!!got && got.sessionId === 'asks-stopped' && got.text === `My answer to row 1 ("${Q3}"):\nKeep it one more release.`,
      'Send opens the conversation and then hands it the answer, with the text as it was in the box', got);
    const opened = ((await src('return src.state.calls;')) || []).filter((c) => c[0] === 'open' && c[1].includes('asks-stopped'));
    check(opened.length === 1 && opened[0][2].where === 'tab' && (await src('return src.tabs();')).includes('asks-stopped'),
      'it is opened once, in a tab of this window, as a click on its row in the session list opens it', opened);
    const sent = await until(async () => { const s = await answerSays(f); return /^Sent at \d\d:\d\d\.$/.test(s.status) && s; }, 15000, 300);
    check(!!sent && sent.text === '', 'and the view says when it was sent and empties the box', sent || await answerSays(f));
    await showConversations();
    await look('answer-not-running-sent', { expect: 'The Answer view with the same question, an empty box, and Sent at HH:MM. in grey beside the buttons, or on a line of its own above them. No error text.' },
      pane('agentTower.answer'));
    await src('return src.configure({ canDeliver: true });');
    await src('return src.close("asks-stopped");');
    await conversations(QCONVS());
    await openNotes();
  });

  /* ── briefs ── */
  const writeBriefed = (at) => writePlan('briefed', { nodes: [{ title: 'Port the importer', state: 'doing', since: iso(at - 300e3) }, { title: 'Write the tests', state: 'todo' }],
    brief: { summary: 'Porting the importer to the new storage API and keeping the old one readable.', summaryAt: iso(at - 120e3),
      status: { doing: 'Porting the batch writer', progress: 'The reader is ported', next: 'Port the writer, then run the tests' }, statusAt: iso(at - 120e3) } });
  await step('brief-page', async () => {
    const at = Date.now();
    writeBriefed(at);
    await conversations([...QCONVS(), conv('briefed', 'Keeps a brief', 'working', 'working', false, { lastActiveAt: at }),
      conv('built', 'Keeps no brief', 'working', 'working', false, { lastActiveAt: at - 180e3 })]);
    writePlan('built', { nodes: [{ title: 'Read the old importer', state: 'done' }, { title: 'Sketch the new one', state: 'doing', since: iso(at - 60e3), note: 'half done' }] });
    await showConversations();
    await until(async () => !!await convRow('Keeps a brief'), 15000, 300);
    const named = await answerTitle();
    await viaUi('agentTower.showBrief', () => clickRow('agentTower.conversations', 'Keeps a brief'));
    const f = await answerFrame({ brief: true, title: 'Keeps a brief' });
    check(!!f, 'a click on a conversation whose agent keeps a brief shows the brief in the Answer view');
    if (!f) return;
    const retitled = await until(async () => { const t = await answerTitle(); return t === 'Brief' && t; }, 10000, 300);
    check(named === 'Answer' && retitled === 'Brief', 'the view\'s title changes from Answer to Brief while it shows the brief',
      { before: named, now: retitled || await answerTitle() });
    const text = await f.evaluate(() => ({ sections: document.getElementById('bsections').innerText, live: document.getElementById('blive').innerText }));
    check(/Summary\s*written 2m ago/.test(text.sections) && text.sections.includes('Porting the importer to the new storage API')
      && /Where it stands\s*written 2m ago/.test(text.sections) && /Doing\s*Porting the batch writer/.test(text.sections) && /Latest\s*The reader is ported/.test(text.sections)
      && /Next\s*Port the writer/.test(text.sections) && !/May be out of date/.test(text.sections),
    'with its summary and where it stands, and when each was written', text);
    check(/^Now: working · 1\. Port the importer \(doing for 5m\)$/.test(text.live), 'and a line for what runs now', text.live);
    const head = await f.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth,
      title: Math.round(document.getElementById('btitle').getBoundingClientRect().width) }));
    check(head.scroll <= head.width && head.title * 3 >= head.width, 'its title keeps at least a third of the view, the button beside it or under it, and nothing scrolls sideways', head);
    const bars = await f.evaluate(() => ['brief', 'main'].map((id) => getComputedStyle(document.getElementById(id)).scrollbarColor));
    check(bars.every((x) => x === 'auto'), 'the brief and the question have the thin scroll bar of VS Code\'s views, without arrows', bars);
    await look('brief-page', { expect: 'The Answer view, headed Brief, shows the brief of Keeps a brief: its title with a Go to the conversation button beside it, or under it at the right where the view is narrow (the title is not squeezed into a narrow column), a blue line Now: working · 1. Port the importer (doing for 5m), a Summary section written 2m ago with one sentence about porting the importer, and Where it stands written 2m ago with Doing, Latest and Next lines. Nothing says it may be out of date.' },
      pane('agentTower.answer'));
    /* A question put while the turn runs makes the conversation need the user, and the turn goes on. */
    const plain = JSON.parse(fs.readFileSync(path.join(profile.plans, 'briefed.json'), 'utf8'));
    const putAt = Date.now() - 30e3;
    writePlan('briefed', Object.assign({}, plain, { nodes: [...plain.nodes, { title: 'Pick the storage', state: 'waiting', waitingOn: 'user',
      question: 'Keep the old storage readable?', asked: iso(putAt), since: iso(putAt), opened: iso(putAt) }] }));
    await exec('agentTower.refreshWorkPlan');
    const busy = await until(async () => {
      const r = await convRows() || [];
      const c = r.find((x) => x.title === 'Keeps a brief'), d = r.find((x) => x.title === '1. Port the importer');
      return c && d && / · needs you$/.test(c.description) && r.some((x) => x.title === '3. Keep the old storage readable?') && { c, d };
    }, 15000, 300);
    const blue = await themeColor('charts.blue'), green = await themeColor('charts.green');
    check(!!busy && busy.c.icon === 'codicon-circle-filled' && busy.c.color === green, 'a running conversation that puts a new question needs the user, and keeps its turn\'s green dot, as its tab does', busy || await convRows());
    check(!!busy && busy.d.icon === 'codicon-play' && busy.d.color === blue && /^doing for \d+m$/.test(busy.d.description),
      'and its doing row is still drawn at work, in blue with how long it has been doing', busy || await convRows());
    const still = await until(() => f.evaluate(() => document.getElementById('blive').innerText)
      .then((s) => /^Now: working · 1\. Port the importer \(doing for 5m\)$/.test(s) && s), 15000, 300);
    check(!!still, 'and its brief keeps the line for what runs now', still || await f.evaluate(() => document.getElementById('blive').innerText));
    await look('brief-new-question', { expect: 'The panel with the Conversations view and the brief of Keeps a brief beside it. Keeps a brief, the selected row, has a filled dot, drawn in the row\'s text colour as VS Code draws the icon of a selected row, and says 1 question; under it are the question 3. Keep the old storage readable? with an amber question mark, which may be cut short, and the doing row 1. Port the importer with a blue triangle (not a grey pause) and doing for 5m, which may be cut short. The brief still has the blue line Now: working · 1. Port the importer (doing for 5m).' },
      page.locator('#workbench\\.parts\\.panel'));
    writePlan('briefed', plain);
    await exec('agentTower.refreshWorkPlan');
    check(!!await until(async () => { const r = await convRows() || []; const c = r.find((x) => x.title === 'Keeps a brief');
      return c && !/needs you/.test(c.description) && !r.some((x) => x.title === '3. Keep the old storage readable?'); }, 15000, 300),
    'with the question gone again it no longer needs the user', await convRows());
    const plan = JSON.parse(fs.readFileSync(path.join(profile.plans, 'briefed.json'), 'utf8'));
    plan.brief.statusAt = iso(at - 900e3);
    writePlan('briefed', plan);
    await exec('agentTower.refreshWorkPlan');
    const stale = await until(() => f.evaluate(() => document.getElementById('bsections').innerText).then((s) => /May be out of date: the conversation has run since this was written\./.test(s) && s), 15000, 500);
    check(!!stale, 'a status written more than five minutes before the conversation was last active is marked as possibly out of date', stale);
  });

  await step('brief-built', async () => {
    needs('brief-page');
    needs('question-rows');
    await viaUi('agentTower.answerQuestion', () => clickRow('agentTower.conversations', `1. ${Q1}`));
    const q = await answerFrame({ title: 'Asked about the release branch' });
    const asked = q && await until(async () => { const t = await answerTitle(); return t === 'Answer' && t; }, 10000, 300);
    check(!!q && asked === 'Answer', 'a question shown after a brief titles the view Answer again', { shown: !!q, title: asked || await answerTitle() });
    await viaUi('agentTower.showBrief', () => clickRow('agentTower.conversations', 'Keeps no brief'));
    const f = await answerFrame({ brief: true, title: 'Keeps no brief' });
    const titled = f && await until(async () => { const t = await answerTitle(); return t === 'Brief' && t; }, 10000, 300);
    check(titled === 'Brief', 'and the next brief sets the title back to Brief', titled || await answerTitle());
    const text = f && await f.evaluate(() => document.getElementById('bsections').innerText);
    check(!!text && (text.match(/Put together from the work plan, not written by the conversation\./g) || []).length === 2 && /2\.\s*Sketch the new one \(doing\)/.test(text)
      && /Doing\s*2\. Sketch the new one · half done/.test(text) && /Last active\s*3m ago/.test(text),
    'for a plan with no brief, the page is put together from the plan\'s rows and marked so in both sections', text);
    await look('brief-built', { expect: 'The Answer view, headed Brief, shows Keeps no brief. Its Summary lists the plan\'s rows (2. Sketch the new one (doing) first, then 1. Read the old importer (done)), and Where it stands has Doing 2. Sketch the new one · half done and Last active 3m ago; each section says in italics that it was put together from the work plan, not written by the conversation.' },
      pane('agentTower.answer'));
  });

  await step('go-to-conversation', async () => {
    needs('brief-page');
    await openNotes();
    const row = rowLoc('agentTower.conversations', 'Keeps a brief');
    await showConversations();
    await clearToasts();
    await row.hover();
    await viaUi('agentTower.goToConversation', () => row.locator('.action-label[aria-label="Agent Tower: Go to the Conversation"]').click({ timeout: 10000 }));
    check(!!await frontIs('Keeps a brief'), 'the arrow at the end of a conversation\'s row brings its tab to the front', await frontTab());
    await openNotes();
    await viaUi('agentTower.showBrief', () => clickRow('agentTower.conversations', 'Keeps a brief'));
    const f = await answerFrame({ brief: true, title: 'Keeps a brief' });
    await clearToasts();
    if (f) await f.locator('#bopen').click({ timeout: 10000 });
    check(!!f && !!await frontIs('Keeps a brief'), 'and so does the button at the top of its brief', await frontTab());
    await openNotes();
  });

  await step('doing-row', async () => {
    needs('question-rows');
    needs('brief-page');
    await showConversations();
    await viaUi('agentTower.openConversation', () => clickRow('agentTower.conversations', '2. Rewrite the parser'));
    check(!!await frontIs('Asked about the release branch'), 'a click on a doing row brings its conversation\'s tab to the front', await frontTab());
    await look('doing-row', { expect: 'The tab of Asked about the release branch is in front, showing its stand-in page; the Conversations view below has the row 2. Rewrite the parser selected.' });
    await openNotes();
    await exec('agentTower.openConversation', { sourceId: 'codex', sessionId: 'briefed', title: 'Keeps a brief', cwd: profile.folder });
    check(!!await frontIs('Keeps a brief'), 'and Go to a Conversation does the same for any conversation it is handed', await frontTab());
    await clearToasts();
    await exec('agentTower.openConversation', { sourceId: 'codex', sessionId: 'nowhere', title: 'Not open anywhere', cwd: profile.folder });
    check(!!await toastWith('"Not open anywhere" is not open in any VS Code window on this machine.', 15000), 'for a conversation no window shows, it says it is not open anywhere', await toasts());
    await clearToasts();
    await openNotes();
  });

  await step('status-entry', async () => {
    needs('question-rows');
    /* The step before may have changed the listed conversations; the count catches up once the list is rebuilt. */
    const st = await until(async () => { const e = await entry('conversations'); return e && /1 conversation needs you/.test(e.text) && e; }, 10000, 300)
      || await entry('conversations');
    check(!!st && /1 conversation needs you/.test(st.text), 'the status bar entry says 1 conversation needs you', st);
    const tip = await hoverText(entryLoc('conversations'));
    check(tip.startsWith('1 conversation needs you:') && tip.includes('Asked about the release branch · 1 question') && !tip.includes('Asked days ago')
      && tip.split('Asked about the release branch').length === 2,
    'hovering it lists that conversation once, with how many questions it has, and not Asked days ago', tip);
    const bold = await page.evaluate(() => { const h = [...document.querySelectorAll('.monaco-hover, .workbench-hover')].find((e) => e.offsetParent && e.innerText.trim());
      return h ? [...h.querySelectorAll('strong, b')].map((x) => x.innerText.trim()) : null; });
    check(sameList(bold || [], ['Waiting for your answer to a question in their plan:']), 'the group\'s heading is in bold, the other lines are not', bold);
    await look('status-hover', { pointer: true, toasts: true, expect: 'A hover box above the status bar entry 1 conversation needs you, reading 1 conversation needs you:, then the group\'s heading Waiting for your answer to a question in their plan: in bold, then Asked about the release branch · 1 question on a line of its own. That conversation is named only once, and Asked days ago is not in it.' },
      page.locator('.monaco-hover, .workbench-hover').first());
    await unhover();
    await exec('workbench.action.closePanel');
    await clearToasts();
    await viaUi('agentTower.showConversations', () => entryLoc('conversations').click());
    check(!!await until(async () => !!await convRows(), 10000, 300), 'a click on it shows the Conversations view');
    await exec('workbench.action.closePanel');
    await showPlanView();
    await viaUi('agentTower.showConversations', () => page.locator('#workbench\\.parts\\.sidebar .title-actions .action-label[aria-label="Agent Tower: Show Conversations"]').click({ timeout: 10000 }));
    check(!!await until(async () => !!await convRows(), 10000, 300), 'and so does the Conversations button in the Work plan view\'s title bar');
    await conversations([conv('run', 'Running a turn', 'working', 'working'), conv('bg', 'Only background work left', 'working', 'background')]);
    const idle = await until(async () => { const e = await entry('conversations'); return e && /Conversations 2/.test(e.text) && !e.error && !e.warning && e; }, 15000, 300);
    check(!!idle, 'with no question waiting it counts the running conversations instead, on no background', idle || await entry('conversations'));
    await look('status-entry', { expect: 'The status bar at the bottom right has a speech-bubble entry Conversations 2 on the plain status bar colour, beside the token mode entry All; the Conversations view is open in the panel.' },
      page.locator('#workbench\\.parts\\.statusbar'));
    const idleTip = await hoverText(entryLoc('conversations'));
    check(idleTip === 'Agent Tower: show the conversations of this workspace', 'hovering it then names Agent Tower, as another extension\'s entry may also read Conversations', idleTip);
    await unhover();
  });

  /* ── the Work plan view ── */
  await step('plan-follows-tab', async () => {
    needs('question-rows');
    QPLANS();
    writeBriefed(Date.now());
    await conversations([...QCONVS(), conv('briefed', 'Keeps a brief', 'working', 'working')]);
    await openConv('asks-new');
    await showPlanView();
    await sideBarWidth(640);
    const a = await until(async () => { const r = await treeRows('agentTower.workPlan'); return r && sameList(r.map((x) => x.title), ['3. Update the changelog', '2. Rewrite the parser', '1. Pick the release branch']) && r; }, 15000, 300);
    check(!!a, 'with a conversation\'s tab in front, the Work plan view shows its plan, the newest row first, each numbered by its place in the file', await planRows());
    const head = await page.evaluate(() => { const h = document.querySelector('#workbench\\.view\\.extension\\.agentTower .pane-header'); return h ? h.getAttribute('aria-label') : ''; });
    check(/^Work plan - Codex/.test(head || ''), 'and names the agent', head);
    const badge = await page.evaluate((re) => {
      const a = [...document.querySelectorAll('.activitybar .action-item')].find((x) => { const l = x.querySelector('.action-label'); return !!l && new RegExp(re).test(l.getAttribute('aria-label') || ''); });
      const b = a && a.querySelector('.badge-content');
      return b ? b.innerText.trim() : '';
    }, PLAN_ENTRY);
    check(badge === '1', 'its badge in the activity bar counts the one row still to do', badge);
    if (a) {
      const blue = await themeColor('charts.blue'), amber = await themeColor('charts.yellow'), purple = await themeColor('charts.purple');
      const opened = /\d\d\/\d\d \d\d:\d\d$/;
      check(a[1].icon === 'codicon-debug-start' && a[1].color === blue && opened.test(a[1].description) && /^for 10m · /.test(a[1].description)
        && a[2].icon === 'codicon-question' && a[2].color === amber && /^for 1m · /.test(a[2].description)
        && a[0].icon === 'codicon-circle-large-outline' && a[0].color === purple && opened.test(a[0].description) && !/for/.test(a[0].description),
      'each row\'s icon shows its state, or a question mark on a row waiting for the user\'s answer, with when it was opened beside it, and a doing or waiting row says how long it has been in that state', a);
      check(/ for 10m\b/.test(a[1].shown) && / for 1m\b/.test(a[2].shown), 'and the duration is not cut off at the side bar\'s width', a.map((r) => r.shown));
    }
    await look('plan-follows-tab', { expect: 'The Agent Tower side bar shows the Work plan of Asked about the release branch, top to bottom: 3. Update the changelog with a purple ring, 2. Rewrite the parser with a blue triangle and for 10m, 1. Pick the release branch with an amber question mark and for 1m; on each row the for comes first, before the date and time it was opened, and is not cut off. The Agent Tower icon in the activity bar carries a badge of 1.' },
      page.locator('#workbench\\.parts\\.sidebar'));
    await viaUi('agentTower.answerQuestionOf', () => clickRow('agentTower.workPlan', '1. Pick the release branch'));
    const asked = await answerFrame({ title: 'Asked about the release branch' });
    check(!!asked && (await answerSays(asked)).question === Q1, 'a click on that row opens its question in the Answer view', asked && await answerSays(asked));
    await showConversations();
    const firstRow = await until(async () => {
      const top = (await convRows() || []).filter((r) => r.level === 1 && !/ not running, with open rows$|^Could not list/.test(r.title));
      return top[0] && top[0].title === 'Asked about the release branch' && top.map((r) => r.title);
    }, 10000, 300);
    check(!!firstRow, 'the conversation in front heads the Conversations view', await convRows());
    await openConv('briefed');
    const b = await until(async () => { const r = await planRows(); return r && sameList(r.map((x) => x.title), ['2. Write the tests', '1. Port the importer']) && r; }, 15000, 300);
    check(!!b, 'bringing another conversation\'s tab to the front shows that one\'s plan', await planRows());
    await openNotes();
    await sleep(1000);
    const kept = await planRows();
    check(!!kept && sameList(kept.map((x) => x.title), ['2. Write the tests', '1. Port the importer']), 'and a tab that is no conversation leaves the view where it was', kept);
  });

  await step('plan-hover', async () => {
    needs('plan-follows-tab');
    await openConv('asks-new');
    await showPlanView();
    await until(async () => { const r = await planRows(); return r && r.some((x) => x.title === '1. Pick the release branch'); }, 15000, 300);
    const tip = await hoverText(rowLoc('agentTower.workPlan', '1. Pick the release branch'));
    check(/Pick the release branch/.test(tip) && /waiting on you for \d+m/.test(tip) && tip.includes(`Question: ${Q1}`) && /The hotfix branch has two fixes/.test(tip),
      'hovering a row shows its title, who it waits on and for how long, its question and its description', tip);
    /* The step before leaves this question in the Answer view; in a short window the panel is too low for all of it. */
    const af = await answerFrame({ title: 'Asked about the release branch' });
    const tall = af && (await answerFits(af)).tall;
    console.log(`  tall ${JSON.stringify(tall)}`);
    check(!!tall && tall.page <= 0, 'the Answer view\'s page itself does not scroll up and down: a question too long for the panel scrolls inside the page\'s margins, where its scroll bar is in view', tall);
    await look('plan-hover', { pointer: true, toasts: true, expect: 'A hover box beside the row 1. Pick the release branch in the Work plan view, with the title in bold, waiting on you for some minutes, Question: Release from main or from the hotfix branch?, the date and time the row was opened, and the sentence about the hotfix branch.' },
      page.locator('.monaco-hover, .workbench-hover').first());
    await unhover();
  });

  await step('plan-row-detail', async () => {
    needs('plan-follows-tab');
    await showPlanView();
    await viaUi('agentTower.showWorkPlanDetail', () => clickRow('agentTower.workPlan', '2. Rewrite the parser'));
    const d = await until(dialog, 10000, 300);
    check(!!d && /Rewrite the parser/.test(d.text) && /doing for \d+m/.test(d.text) && /The old parser reads only the first format/.test(d.text),
      'clicking a row with no question opens a dialog with its title, state and description', d);
    await look('plan-row-detail', { toasts: true, expect: 'A dialog in the middle of the window titled Rewrite the parser, with doing for some minutes, the date and time the row was opened, then after a blank line the sentence about the old parser, and an OK button.' },
      page.locator('.monaco-dialog-box').first());
    await page.keyboard.press('Escape');
    check(!!await until(async () => !await dialog(), 5000, 200), 'and Escape closes it');
  });

  await step('write-about-row', async () => {
    needs('plan-follows-tab');
    await openConv('asks-new');
    await showPlanView();
    await src('src.state.prefilled.length = 0; src.configure({ prefillOutcome: { outcome: "drafted" } }); return true;');
    const row = rowLoc('agentTower.workPlan', '2. Rewrite the parser');
    const pen = row.locator('.action-label[aria-label="Agent Tower: Write About This Row in Its Conversation"]');
    await row.hover();
    await look('write-about-row', { pointer: true, expect: 'The row 2. Rewrite the parser in the Work plan view, under the pointer, with a pen button at its right end.' },
      page.locator('#workbench\\.parts\\.sidebar'));
    await viaUi('agentTower.writeAboutRow', () => pen.click({ timeout: 10000 }));
    const got = await until(async () => { const p = await src('return src.state.prefilled;'); return p && p.length && p; }, 10000, 300);
    check(!!got && got[0].sessionId === 'asks-new' && got[0].text === 'About row 2 (Rewrite the parser): ',
      'the pen on a row asks the conversation\'s agent to put "About row 2 (Rewrite the parser): " in its message box', got);
    await src('src.configure({ prefillOutcome: { outcome: "notReceived", reason: "no message box here" } }); return true;');
    await clearToasts();
    await row.hover();
    await pen.click({ timeout: 10000 });
    const t = await toastWith('could not put it in the conversation', 10000);
    const clip = await call('return vscode.env.clipboard.readText();');
    check(!!t && /no message box here/.test(t.text) && clip === 'About row 2 (Rewrite the parser): ',
      'when the agent could not put it there, the text is on the clipboard and a notification says why', { toast: t, clip });
    await src('src.configure({ prefillOutcome: { outcome: "drafted" } }); return true;');
    await clearToasts();
  });

  await step('plan-file', async () => {
    needs('plan-follows-tab');
    await openConv('asks-new');
    await showPlanView();
    await viaUi('agentTower.openWorkPlanFile', () => page.locator('#workbench\\.parts\\.sidebar .title-actions .action-label[aria-label="Agent Tower: Open the Work Plan File"]').click({ timeout: 10000 }));
    const t = await until(async () => { const x = await frontTab(); return x && x.label === 'asks-new.json' && x; }, 15000, 300);
    check(!!t && path.basename(t.file) === 'asks-new.json', 'Open the Work Plan File in the title bar opens the plan of the conversation in front in an editor', await frontTab());
    await look('plan-file', { expect: 'An editor tab asks-new.json in front, showing the plan as indented JSON beginning with its rows; the Work plan view still shows that plan.' });
    await openConv('briefed');
    await showPlanView();
    await until(async () => { const r = await planRows(); return r && r.some((x) => x.title === '1. Port the importer'); }, 15000, 300);
    await clickRow('agentTower.workPlan', '1. Port the importer', { button: 'right' });
    const item = page.locator('.monaco-menu .action-item').filter({ hasText: 'Open the Work Plan File' }).first();
    if (await item.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) {
      await look('plan-file-menu', { pointer: true, toasts: true, expect: 'A right-click menu beside the row 1. Port the importer in the Work plan view, with the entry Agent Tower: Open the Work Plan File.' },
        page.locator('.monaco-menu-container, .context-view').first());
      await viaUi('agentTower.openWorkPlanFile', () => item.click());
      check(!!await until(async () => { const x = await frontTab(); return x && x.label === 'briefed.json'; }, 15000, 300), 'and the same entry on a row\'s right-click menu opens the file too', await frontTab());
    } else {
      note(`no right-click menu was drawn in the window on ${process.platform}, so the row's menu entry was not clicked`);
      await page.keyboard.press('Escape');
    }
    await openNotes();
  });

  await step('plan-refresh', async () => {
    needs('plan-follows-tab');
    const file = path.join(profile.plans, 'asks-new.json');
    /* Whole seconds, since some file systems keep modification times only to the second. */
    const stamp = Math.floor(Date.now() / 1000) - 5;
    fs.utimesSync(file, stamp, stamp);
    await openConv('asks-new');
    await showPlanView();
    await exec('agentTower.refreshWorkPlan');
    await until(async () => { const r = await planRows(); return r && r.some((x) => x.title === '2. Rewrite the parser'); }, 15000, 300);
    const text = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file, text.replace('Rewrite the parser', 'Rewrite the lexers'));
    fs.utimesSync(file, stamp, stamp);
    await sleep(2500);
    const kept = await planRows();
    check(!!kept && kept.some((x) => x.title === '2. Rewrite the parser'), 'a plan rewritten with the same size and modification time is not read again by itself', kept);
    await viaUi('agentTower.refreshWorkPlan', () => page.locator('#workbench\\.parts\\.sidebar .title-actions .action-label[aria-label="Agent Tower: Refresh"]').click({ timeout: 10000 }));
    check(!!await until(async () => { const r = await planRows(); return r && r.some((x) => x.title === '2. Rewrite the lexers'); }, 10000, 300),
      'Refresh in the title bar reads it afresh', await planRows());
    QPLANS();
  });

  /* A source whose plans another copy of its agent's work plan plugin keeps: planPath() points into that copy's folder,
     which planReadDirs() names for the core to watch. */
  await step('plan-read-dir', async () => {
    needs('plan-follows-tab');
    QPLANS();
    const other = path.join(path.dirname(profile.plans), 'other-copy-plans');
    fs.mkdirSync(other, { recursive: true });
    const kept = { nodes: [
      { title: 'Move the importer', state: 'doing', since: iso(Date.now() - 300e3), opened: iso(Date.now() - HOUR) },
      { title: 'Which release gets it', state: 'waiting', waitingOn: 'user', question: 'This release or the next one?', asked: iso(Date.now() - 60e3),
        since: iso(Date.now() - 60e3), opened: iso(Date.now() - HOUR) }] };
    const file = path.join(other, 'asks-new.json');
    fs.writeFileSync(file, JSON.stringify(kept, null, 2) + '\n');
    const ownFile = path.join(profile.plans, 'asks-new.json');
    const own = fs.readFileSync(ownFile, 'utf8');
    await openConv('asks-new');
    await showPlanView();
    await src('src.configure({ readDir: arg }); return true;', other);
    const rows = await until(async () => { const r = await planRows(); return r && sameList(r.map((x) => x.title), ['2. Which release gets it', '1. Move the importer']) && r; }, 15000, 300);
    check(!!rows, 'with the plans in the folder the source names in planReadDirs(), the Work plan view shows the plan read from there', await planRows());
    await look('plan-read-dir', { expect: 'The Agent Tower side bar shows the Work plan of Asked about the release branch with two rows, top to bottom: 2. Which release gets it with an amber question mark and for 1m, 1. Move the importer with a blue triangle and for 5m; on neither row is the for cut off.' },
      page.locator('#workbench\\.parts\\.sidebar'));
    const API = 'const api = vscode.extensions.getExtension("xnervwang.agent-tower").exports.agentTower;';
    const sum = await call(`${API} return api.planSummary("codex", "asks-new");`);
    check(!!sum && sum.total === 2 && sum.questions === 1 && !!sum.current && sum.current.number === '1', 'and planSummary gives that plan\'s figures: two rows, one question, row 1 doing', sum);
    kept.nodes[0].title = 'Move the exporter';
    fs.writeFileSync(file, JSON.stringify(kept, null, 2) + '\n');
    check(!!await until(async () => { const r = await planRows(); return r && r.some((x) => x.title === '1. Move the exporter'); }, 8000, 300),
      'a change to the plan in that folder shows within seconds, without Refresh: the core watches the folder', await planRows());
    check(fs.readFileSync(ownFile, 'utf8') === own, 'the plan in the source\'s own folder is left as it was');
    await src('src.configure({ readDir: "" }); return true;');
    check(!!await until(async () => { const r = await planRows(); return r && r.some((x) => x.title === '2. Rewrite the parser'); }, 15000, 300),
      'once the source names no such folder, the view shows the plan in its own folder again', await planRows());
  });

  await step('plan-summary', async () => {
    needs('plan-follows-tab');
    QPLANS();
    const API = 'const api = vscode.extensions.getExtension("xnervwang.agent-tower").exports.agentTower;';
    const sum = await until(() => call(`${API} return api.features.includes("planSummary") && api.planSummary("codex", "asks-new");`), 10000, 300);
    check(!!sum && sum.total === 3 && sum.done === 0 && !!sum.current && sum.current.number === '2' && sum.current.state === 'doing' && sum.questions === 1
      && sameList(sum.open.map((r) => r.number), ['1', '2', '3']),
    'planSummary gives a conversation\'s plan in a plan bar\'s figures: none of 3 rows done, row 2 doing as the current one, one question', sum);
    await call(`${API} globalThis.__planTold = []; globalThis.__planSub = api.onDidChangePlanSummary((e) => globalThis.__planTold.push([e.sourceId, e.sessionId])); return true;`);
    const plan = JSON.parse(fs.readFileSync(path.join(profile.plans, 'asks-new.json'), 'utf8'));
    plan.nodes[1].state = 'done';
    writePlan('asks-new', plan);
    const told = await until(() => call('return globalThis.__planTold.length ? globalThis.__planTold : null;'), 15000, 300);
    check(!!told && sameList(told[0], ['codex', 'asks-new']), 'a change to the plan file fires onDidChangePlanSummary with the agent and the conversation', told);
    const after = await call(`${API} return api.planSummary({ sourceId: "codex", sessionId: "asks-new" });`);
    check(!!after && after.done === 1 && after.current === null,
      'and the summary asked for then has row 2 done and, with no row doing any more, no current row', after);
    await call('globalThis.__planSub.dispose(); return true;');
    QPLANS();
    await openConv('briefed');
    await showPlanView();
    await until(async () => { const r = await planRows(); return r && r.some((x) => x.title === '1. Port the importer'); }, 15000, 300);
    await exec('agentTower.showWorkPlanOf', { sourceId: 'codex', sessionId: 'asks-new' });
    const rows = await until(async () => { const r = await planRows(); return r && sameList(r.map((x) => x.title), ['3. Update the changelog', '2. Rewrite the parser', '1. Pick the release branch']) && r; }, 15000, 300);
    check(!!rows, 'agentTower.showWorkPlanOf moves the Work plan view to the conversation it is handed, though another conversation\'s tab is in front', await planRows());
    await look('plan-summary-plan', { expect: 'The Agent Tower side bar shows the Work plan of Asked about the release branch (3. Update the changelog, 2. Rewrite the parser, 1. Pick the release branch), while the tab in front is Keeps a brief.' },
      page.locator('#workbench\\.parts\\.sidebar'));
    await exec('agentTower.answerQuestionOf', { sourceId: 'codex', sessionId: 'asks-new' });
    const f = await answerFrame({ title: 'Asked about the release branch' });
    const shown = f && await answerSays(f);
    check(!!shown && shown.question === Q1 && /^Row 1: Pick the release branch/.test(shown.row), 'agentTower.answerQuestionOf shows that conversation\'s question in the Answer view', shown);
    /* In a short window the box takes the focus and the page scrolls the question out of a panel that low. */
    await showConversations();
    if (f) {
      await sleep(500);
      const fits = await answerFits(f), where = await answerBox(f);
      console.log(`  width ${JSON.stringify({ fits, where })}`);
      check(fits.scroll <= fits.width && !fits.out, 'beside the side bar the Answer view\'s page fits its width: nothing scrolls sideways, no button runs past its edge', { fits, where });
      check(where.edge !== null && where.shown !== null && where.edge <= where.shown + 0.5, 'and the box and the buttons end inside what the panel shows', where);
    }
    await look('plan-summary-answer', { expect: 'The Answer view shows Asked about the release branch with Row 1: Pick the release branch, the question Release from main or from the hotfix branch?, and a box to answer in. The box and the buttons end a little inside the right edge of the panel.' },
      pane('agentTower.answer'));
    await openNotes();
  });

  /* ── the plan bar's colours, as shared/page/plan-bar.js draws them in the agents' pages ── */
  const writeBarPlan = () => {
    const at = Date.now();
    writePlan('bar', { nodes: [
      { title: 'Draw the bubbles', state: 'doing', since: iso(at - 300e3), opened: iso(at - HOUR) },
      { title: 'Wait for the CI run', state: 'waiting', waitingOn: 'ci', since: iso(at - 120e3), opened: iso(at - HOUR) },
      { title: 'Talk over the palette', state: 'discussing', opened: iso(at - HOUR) },
      { title: 'Write the docs', state: 'todo', opened: iso(at - HOUR) },
      { title: 'Port to Windows', state: 'parked', opened: iso(at - HOUR) },
      { title: 'Pick the grey', state: 'waiting', waitingOn: 'user', question: 'A grey of the theme, or a fixed one?', asked: iso(at - 60e3), since: iso(at - 60e3),
        opened: iso(at - HOUR) },
      { title: 'List the states', state: 'done', opened: iso(at - 2 * HOUR) }] });
  };
  const barFrame = () => until(async () => {
    for (const f of page.frames()) { try { if (await f.evaluate(() => !!document.querySelector('[data-agent-tower-plan-bar] .apb-b'))) return f; } catch (_) { /* not that frame */ } }
    return null;
  }, 20000, 300);
  /* The computed colours of each bubble's icon and fill, of "to decide"'s fill and words, and of the row icons in the
     hover list. */
  const barColours = (f) => f.evaluate(() => {
    const bar = document.querySelector('[data-agent-tower-plan-bar]'), cs = (e) => (e ? getComputedStyle(e) : null);
    const bubbles = {};
    for (const b of bar.querySelectorAll('.apb-b')) bubbles[b.dataset.state] = { icon: cs(b.querySelector('.apb-icon')).color, fill: cs(b).backgroundColor, edge: cs(b).borderTopColor, edgeWidth: cs(b).borderTopWidth };
    const q = bar.querySelector('.apb-q'), list = document.querySelector('[data-agent-tower-plan-bar-list]');
    const listed = {};
    for (const li of list ? list.querySelectorAll('.apb-li') : []) listed[li.textContent.replace(/^\d+ /, '')] = cs(li.querySelector('.apb-icon')).color;
    return { bubbles, ask: q ? { fill: cs(q).backgroundColor, text: cs(q).color } : null, listed,
      under: [cs(bar).backgroundColor, cs(document.body).backgroundColor] };
  });
  /* The RGB a colour shows as over the first opaque colour in `under`. */
  const over = (c, under) => {
    const base = under.map(rgbaOfCss).find((x) => x && x[3] > 0.99) || [0, 0, 0, 1];
    const x = rgbaOfCss(c);
    return x ? x.slice(0, 3).map((v, i) => v * x[3] + base[i] * (1 - x[3])) : null;
  };
  const rgbaOfCss = (css) => {
    let m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/.exec(css || '');
    if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
    m = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/.exec(css || '');
    return m ? [+m[1] * 255, +m[2] * 255, +m[3] * 255, m[4] === undefined ? 1 : +m[4]] : null;
  };
  const apart = (a, b) => (a && b ? Math.round(Math.hypot(...a.map((v, i) => v - b[i]))) : 0);
  const greyish = (c) => !!c && Math.max(...c) - Math.min(...c) <= 16;
  const lum = (c) => c.map((x) => { const v = x / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return Math.round((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) * 100) / 100; };
  const hue = (c) => { const [r, g, b] = c.map((v) => v / 255), hi = Math.max(r, g, b), d = hi - Math.min(r, g, b); if (!d) return 0;
    const h = hi === r ? ((g - b) / d) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };

  await step('plan-bar-colours', async () => {
    writeBarPlan();
    /* The plan steps that follow use the conversations listed before this step, so its conversation is added beside
       them and the list is put back at the end. */
    const listed = await src('return src.conversations();');
    await conversations([...listed.filter((c) => c.sessionId !== 'bar'), conv('bar', 'Plan bar colours', 'working', 'working')]);
    try {
      await openConv('bar');
      await frontIs('Plan bar colours');
      const drew = await until(() => src('return src.showPlanBar(arg);', 'bar'), 15000, 500);
      check(!!drew, 'the stand-in conversation draws the plan bar of shared/page/plan-bar.js from Agent Tower\'s plan summary', drew);
      const BODY = { [THEMES.dark]: 'vscode-dark', [THEMES.light]: 'vscode-light', [THEMES.hcDark]: 'vscode-high-contrast', [THEMES.hcLight]: 'vscode-high-contrast-light' };
      /* Whether the bar last checked is narrow, as it marks itself; its picture's expect says so. */
      let narrow = null;
      /* Checks the bar in theme `name` with its hover list open, and returns the box around the bar and its list, for
         the picture. */
      const barIn = async (name) => {
        await theme(name);
        const f = await barFrame();
        if (!f) { check(false, `${name}: the plan bar is drawn`); return null; }
        await until(() => f.evaluate((c) => document.body.classList.contains(c), BODY[name]), 10000, 200);
        await sleep(500);
        narrow = await f.evaluate(() => { const b = document.querySelector('[data-agent-tower-plan-bar]'); return b ? b.getAttribute('data-compact') === '1' : null; }).catch(() => null);
        /* The list icon's part at the bar's start: the word Plan is left out of a narrow bar. */
        await f.locator('[data-agent-tower-plan-bar] > .apb-plan').first().hover();
        await until(() => f.evaluate(() => !!document.querySelector('[data-agent-tower-plan-bar-list]')), 5000, 100);
        const c = await barColours(f);
        const icon = (s) => (c.bubbles[s] ? over(c.bubbles[s].icon, c.under) : null);
        const states = ['doing', 'waiting', 'discussing', 'todo'];
        check(states.every((s) => !!c.bubbles[s]) && !!c.ask, `${name}: the bar has the doing, waiting, discussing and to do bubbles and "1 to decide"`, c);
        const pairs = [];
        for (let i = 0; i < states.length; i++) for (let j = i + 1; j < states.length; j++) pairs.push([states[i], states[j], apart(icon(states[i]), icon(states[j]))]);
        check(greyish(icon('waiting')) && !greyish(icon('discussing')) && !greyish(icon('doing')),
          `${name}: the waiting bubble is a neutral grey, while doing and discussing keep their colours`, { waiting: icon('waiting'), doing: icon('doing'), discussing: icon('discussing') });
        check(pairs.every((p) => p[2] >= 60), `${name}: no two bubbles' icons are close in colour`, pairs);
        const fill = c.ask ? over(c.ask.fill, c.under) : null, words = c.ask ? over(c.ask.text, [c.ask.fill]) : null;
        const light = name === THEMES.light || name === THEMES.hcLight, amber = icon('discussing');
        check(!!fill && (apart(fill, amber) <= 2 || (light && Math.abs(hue(fill) - hue(amber)) <= 3 && lum(amber) < lum(fill))) && ratio(words, fill) >= 4.5,
          `${name}: "to decide" is filled with the amber of discussing, which a light theme darkens only in the bubble's icon, and its words are easy to read`,
          { fill, discussing: amber, words, contrast: fill && words ? ratio(words, fill) : null });
        /* An icon is drawn over its own bubble's tint, which lies over the bar. */
        const own = states.map((s) => { const b = c.bubbles[s], tint = b ? over(b.fill, c.under) : null;
          return [s, tint ? ratio(over(b.icon, [`rgb(${tint.join(', ')})`]), tint) : 0]; });
        check(own.every((x) => x[1] >= 3), `${name}: each bubble's icon stands out from the bubble's own tint at 3:1 or more`, own);
        const hc = name === THEMES.hcDark || name === THEMES.hcLight, base = over(c.under[0], c.under.slice(1));
        const edges = states.map((s) => c.bubbles[s] && [s, c.bubbles[s].edgeWidth, ratio(over(c.bubbles[s].edge, c.under), base)]);
        check(edges.every((x) => !!x && (hc ? x[1] === '1px' && x[2] >= 3 : x[1] === '0px')),
          hc ? `${name}: each bubble is outlined in the theme's contrast border` : `${name}: the bubbles have no outline`, edges);
        const waitRow = over(c.listed['Wait for the CI run'], c.under), parkRow = over(c.listed['Port to Windows'], c.under), askRow = over(c.listed['Pick the grey'], c.under);
        check(greyish(waitRow) && greyish(parkRow) && apart(waitRow, parkRow) >= 10,
          `${name}: in the bar's hover list the waiting row's clock and the parked row's pause are both grey, the parked one fainter`, { waitRow, parkRow, apart: apart(waitRow, parkRow) });
        check(apart(askRow, icon('discussing')) <= 2, `${name}: and the hover list's row waiting for the user's answer has that same amber`, { askRow, discussing: icon('discussing') });
        const bar = await f.locator('[data-agent-tower-plan-bar]').boundingBox().catch(() => null);
        const list = await f.locator('[data-agent-tower-plan-bar-list]').boundingBox().catch(() => null);
        return bar && list ? { x: Math.min(bar.x, list.x), y: Math.min(bar.y, list.y), width: Math.max(bar.x + bar.width, list.x + list.width) - Math.min(bar.x, list.x),
          height: Math.max(bar.y + bar.height, list.y + list.height) - Math.min(bar.y, list.y) } : bar;
      };
      /* Light Modern gives descriptionForeground, the colour of waiting, the text's own colour. */
      const clockOf = (name) => (name === THEMES.light ? 'a clock as dark as the text, the theme\'s description colour' : 'a grey clock');
      const barLook = (name) => {
        const light = name === THEMES.light;
        const start = narrow === true ? 'a list icon, without the word Plan since this bar is narrow' : narrow === false ? 'a list icon and the word Plan' : 'a list icon (and the word Plan where the bar is wide enough)';
        const ask = narrow === true ? 'a solid amber pill with a question mark and 1, without to decide since the bar is narrow'
          : narrow === false ? 'a solid amber pill with a question mark and 1 to decide' : 'a solid amber pill with a question mark and 1 to decide (only the question mark and 1 in a narrow bar)';
        return { pointer: true, expect: `The plan bar in the ${name} theme, one line: ${start}, then four bubbles, each a tinted pill with an icon and the number 1: a blue triangle (doing), ${clockOf(name)} (waiting), an amber speech bubble (discussing), a purple ring (to do); then at the right ${ask}, its words easy to read. The four bubbles are easy to tell apart by colour, ${light ? '' : 'the grey clock reads as quiet next to the others, '}and only the discussing bubble and the question pill share the amber${light || name === THEMES.hcLight ? ' (the bubble\'s icons a little darker than the pill)' : ''}.${name === THEMES.hcDark || name === THEMES.hcLight ? ' Each of the four bubbles is outlined in the theme\'s contrast border colour.' : ''} Above or below the bar, its hover list: 6 rows not done, with each row's icon in its state's colour; the clock of Wait for the CI run is ${light ? 'as dark as the row titles' : 'grey'}, the pause of Port to Windows a fainter grey${name === THEMES.hcDark || name === THEMES.hcLight ? ' (in a high contrast theme only a little fainter)' : ''}, and Pick the grey has an amber question mark.` };
      };
      let box = await barIn(THEMES.dark);
      await look('plan-bar-dark', barLook(THEMES.dark), box);
      await unhover();
      box = await barIn(THEMES.light);
      await look('plan-bar-light', barLook(THEMES.light), box);
      await unhover();
      box = await barIn(THEMES.hcDark);
      await look('plan-bar-hc-dark', barLook(THEMES.hcDark), box);
      await unhover();
      box = await barIn(THEMES.hcLight);
      await look('plan-bar-hc-light', barLook(THEMES.hcLight), box);
      /* The bar's own page gets no event when the pointer leaves it, so the bar would keep its hover border and its
         list open in the pictures that follow. Hovering an element of the page first scrolls the element into view. */
      {
        const f = await barFrame();
        const at = f && await f.frameElement().then((e) => e.boundingBox()).catch(() => null);
        if (at) await page.mouse.move(at.x + at.width - 30, at.y + 10);
        await sleep(300);
      }
      /* The Work plan view's icons say the same as the bar. */
      await theme(THEMES.dark);
      await showPlanView();
      const statesIn = async (name) => {
        await theme(name);
        await sleep(800);
        const rows = await until(async () => { const r = await treeRows('agentTower.workPlan'); return r && r.some((x) => /Wait for the CI run$/.test(x.title)) && r; }, 15000, 300);
        const of = (t) => (rows || []).find((x) => x.title.endsWith(t)) || {};
        const want = { 'Draw the bubbles': 'charts.blue', 'Wait for the CI run': 'descriptionForeground', 'Talk over the palette': 'charts.yellow', 'Write the docs': 'charts.purple',
          'Port to Windows': 'disabledForeground', 'Pick the grey': 'charts.yellow' };
        const wrong = [];
        for (const [t, colour] of Object.entries(want)) { const got = of(t).color, exp = await themeColor(colour); if (got !== exp) wrong.push({ row: t, got, want: `${colour} ${exp}` }); }
        check(!!rows && !wrong.length && of('Pick the grey').icon === 'codicon-question',
          `${name}: in the Work plan view, doing is blue, waiting on someone else grey, discussing and the question for the user amber, to do purple and parked a fainter grey`, wrong.length ? wrong : rows);
      };
      const statesLook = (name) => ({ expect: `The Work plan of the conversation Plan bar colours, in the Agent Tower side bar in the ${name} theme: Draw the bubbles with a blue triangle, Wait for the CI run with ${clockOf(name)}, Talk over the palette with an amber speech bubble, Write the docs with a purple ring, Port to Windows with a fainter grey pause, Pick the grey with an amber question mark, and List the states done. Waiting and parked can be told apart, and nothing but the question and the discussing row is amber.` });
      await statesIn(THEMES.dark);
      await look('plan-states-dark', statesLook(THEMES.dark), page.locator('#workbench\\.parts\\.sidebar'));
      await statesIn(THEMES.light);
      await look('plan-states-light', statesLook(THEMES.light), page.locator('#workbench\\.parts\\.sidebar'));
    } finally {
      await theme(THEMES.dark);
      await src('return src.close(arg);', 'bar');
      await conversations(listed);
      await openNotes();
    }
  });

  /* ── a long plan in the plan bar: a bubble's hover lists rows far down the plan ── */
  await step('plan-bar-long', async () => {
    const at = Date.now();
    const run = (n, word, state, more = {}) => Array.from({ length: n }, (_, i) => Object.assign({ title: `${word} ${i + 1}`, state, opened: iso(at - HOUR) }, more));
    writePlan('long', { nodes: [...run(33, 'Write part', 'todo'), ...run(2, 'Port module', 'doing', { since: iso(at - 300e3) }),
      ...run(31, 'Wait for build', 'waiting', { waitingOn: 'ci', since: iso(at - 120e3) }),
      { title: 'Pick the format', state: 'waiting', waitingOn: 'user', question: 'JSON or YAML?', asked: iso(at - 60e3), since: iso(at - 60e3), opened: iso(at - HOUR) }] });
    const listed = await src('return src.conversations();');
    await conversations([...listed.filter((c) => c.sessionId !== 'long'), conv('long', 'A long plan', 'working', 'working')]);
    try {
      await openConv('long');
      await frontIs('A long plan');
      const drew = await until(() => src('return src.showPlanBar(arg);', 'long'), 15000, 500);
      check(!!drew, 'the stand-in conversation draws the plan bar for 67 open rows', drew);
      const f = await barFrame();
      if (!f) { check(false, 'the page holding that bar can be read'); return; }
      /* Moves the pointer off the bar, then onto `part`, and reads the list that opens. */
      const listOf = async (part, head) => {
        await page.mouse.move(5, 5);
        await until(() => f.evaluate(() => !document.querySelector('[data-agent-tower-plan-bar-list]')), 5000, 100);
        await f.locator(`[data-agent-tower-plan-bar] ${part}`).first().hover();
        return until(() => f.evaluate((want) => {
          const l = document.querySelector('[data-agent-tower-plan-bar-list]'), h = l && l.querySelector('.apb-head');
          if (!h || !want.test(h.textContent)) return null;
          const m = l.querySelector('.apb-more');
          return { head: h.textContent, rows: [...l.querySelectorAll('.apb-li .apb-text')].map((e) => e.textContent), more: m ? m.textContent : '' };
        }, head), 5000, 100);
      };
      const doing = await listOf('.apb-b[data-state="doing"]', /^2 doing$/);
      check(!!doing && sameList(doing.rows, ['34 Port module 1', '35 Port module 2']) && !doing.more,
        'the doing bubble lists both doing rows, though 33 open rows come before them in the plan', doing);
      const box = async () => {
        const bar = await f.locator('[data-agent-tower-plan-bar]').boundingBox().catch(() => null);
        const list = await f.locator('[data-agent-tower-plan-bar-list]').boundingBox().catch(() => null);
        return bar && list ? { x: Math.min(bar.x, list.x), y: Math.min(bar.y, list.y), width: Math.max(bar.x + bar.width, list.x + list.width) - Math.min(bar.x, list.x),
          height: Math.max(bar.y + bar.height, list.y + list.height) - Math.min(bar.y, list.y) } : bar;
      };
      await look('plan-bar-long-doing', { pointer: true, expect: 'The plan bar of a long plan, with the doing bubble hovered. The list above it is headed 2 doing and has two rows, 34 Port module 1 and 35 Port module 2, each with a blue triangle; there is no "and N more" line.' }, await box());
      const waiting = await listOf('.apb-b[data-state="waiting"]', /^31 waiting$/);
      check(!!waiting && waiting.rows.length === 30 && waiting.rows[0] === '36 Wait for build 1' && waiting.rows[29] === '65 Wait for build 30' && waiting.more === 'and 1 more',
        'the waiting bubble lists rows 36 to 65, all past the first 30 open rows, and counts row 66 under "and 1 more"; the question for the user is not among them', waiting && { ...waiting, rows: waiting.rows.slice(0, 2).concat(waiting.rows.slice(-1)) });
      const todo = await listOf('.apb-b[data-state="todo"]', /^33 to do$/);
      check(!!todo && todo.rows.length === 30 && todo.rows[29] === '30 Write part 30' && todo.more === 'and 3 more',
        'the to do bubble lists 30 of its 33 rows and counts the rest under "and 3 more"', todo && { ...todo, rows: todo.rows.slice(-1) });
      const ask = await listOf('.apb-q', /^1 question for you$/);
      check(!!ask && sameList(ask.rows, ['67 JSON or YAML?']), '"1 to decide" lists the question of row 67, the last row of the plan', ask);
      const rest = await listOf('> .apb-plan', /^67 rows not done$/);
      check(!!rest && rest.rows.length === 30 && rest.rows[29] === '30 Write part 30' && rest.more === 'and 37 more open',
        'and the list icon and Plan still list the first 30 open rows, with the other 37 counted', rest && { ...rest, rows: rest.rows.slice(-1) });
      /* Nowhere else on the bar opens that list, or any: moved from Plan onto the space between the parts the list goes,
         and the arrow and the bar's edge above a bubble open none. */
      const headNow = () => f.evaluate(() => { const h = document.querySelector('[data-agent-tower-plan-bar-list] .apb-head'); return h ? h.textContent : null; }).catch(() => null);
      const barAt = await f.locator('[data-agent-tower-plan-bar]').boundingBox().catch(() => null);
      /* The room's own element is empty and has no height, so the pointer goes onto the bar at the room's middle. */
      const roomAt = await f.evaluate(() => {
        const b = document.querySelector('[data-agent-tower-plan-bar]'), g = b && b.querySelector('.apb-gap');
        if (!g) return null;
        const br = b.getBoundingClientRect(), gr = g.getBoundingClientRect();
        return gr.width >= 4 ? (gr.left + gr.width / 2 - br.left) / br.width : null;
      }).catch(() => null);
      if (barAt && roomAt !== null) await page.mouse.move(barAt.x + roomAt * barAt.width, barAt.y + barAt.height / 2);
      const quiet = { room: barAt && roomAt !== null, gap: await until(async () => ((await headNow()) === null ? true : null), 3000, 100) };
      await sleep(800);
      quiet.gapAfter = await headNow();
      quiet.hasArrow = (await f.locator('[data-agent-tower-plan-bar] .apb-chev').count().catch(() => 0)) > 0;
      if (quiet.hasArrow) await f.locator('[data-agent-tower-plan-bar] .apb-chev').first().hover().catch(() => {});
      await sleep(800);
      quiet.arrow = await headNow();
      const bubbleAt = await f.locator('[data-agent-tower-plan-bar] .apb-b[data-state="todo"]').first().boundingBox().catch(() => null);
      if (barAt && bubbleAt) await page.mouse.move(bubbleAt.x + bubbleAt.width / 2, barAt.y + 2);
      await sleep(800);
      quiet.edge = barAt && bubbleAt ? await headNow() : 'no box';
      quiet.compact = await f.evaluate(() => document.querySelector('[data-agent-tower-plan-bar]').getAttribute('data-compact')).catch(() => null);
      check(quiet.room && !!quiet.gap && quiet.gapAfter === null && (quiet.hasArrow || quiet.compact === '1') && quiet.arrow === null && quiet.edge === null,
        'moved off Plan onto the space between the bar\'s parts the list goes, and no list opens there, over the arrow or over the bar\'s edge above a bubble', quiet);
    } finally {
      await page.mouse.move(5, 5);
      await src('return src.close(arg);', 'long');
      await conversations(listed);
      await openNotes();
    }
  });

  /* ── the plan bar's supervisor label (shared/page/plan-bar.js) ── */
  await step('plan-bar-supervisor', async () => {
    writeBarPlan();
    const listed = await src('return src.conversations();');
    await conversations([...listed.filter((c) => c.sessionId !== 'bar'), conv('bar', 'Plan bar colours', 'working', 'working')]);
    const LEAD = { sourceId: 'claude-code', sessionId: 'sup-lead', title: 'Plus supervisor', lead: true };
    const WATCH = { sourceId: 'claude-code', sessionId: 'sup-watch', title: 'Night watch', lead: false };
    const labelOf = (f) => f.evaluate(() => {
      const l = document.querySelector('[data-agent-tower-plan-bar] .apb-sup');
      if (!l) return null;
      const dim = l.querySelector('.apb-sup-dim'), q = document.querySelector('[data-agent-tower-plan-bar] .apb-q');
      return { text: l.querySelector('.apb-text').textContent, dim: dim ? dim.textContent : '', role: l.getAttribute('role'), lang: l.lang,
        ask: q ? q.textContent : null, askLang: q ? q.lang : '',
        next: l.nextElementSibling ? l.nextElementSibling.className : '', compact: document.querySelector('[data-agent-tower-plan-bar]').getAttribute('data-compact') === '1' };
    });
    /* "to decide" in the bar's language: only the number on a compact bar. */
    const askIs = (l, words) => !!l && l.ask === (l.compact ? '1' : '1' + words);
    const BODY = { [THEMES.dark]: 'vscode-dark', [THEMES.light]: 'vscode-light', [THEMES.hcDark]: 'vscode-high-contrast', [THEMES.hcLight]: 'vscode-high-contrast-light' };
    const pillsOf = (f) => f.evaluate(() => {
      const bar = document.querySelector('[data-agent-tower-plan-bar]'), cs = (e) => getComputedStyle(e);
      const sup = bar && bar.querySelector('.apb-sup'), q = bar && bar.querySelector('.apb-q'), b = bar && bar.querySelector('.apb-b');
      if (!sup || !q || !b) return null;
      const part = (e) => { const r = e.getBoundingClientRect(), s = cs(e);
        return { top: Math.round(r.top * 2) / 2, height: Math.round(r.height * 2) / 2, radius: s.borderTopLeftRadius, fill: s.backgroundColor, edge: s.borderTopColor, edgeWidth: s.borderTopWidth }; };
      const icon = sup.querySelector('.apb-icon'), pb = window.agentTowerPlanBar;
      return { sup: part(sup), ask: part(q), bubble: part(b), words: cs(sup.querySelector('.apb-text')).color, icon: icon ? cs(icon).color : '', text: cs(bar).color,
        under: [cs(bar).backgroundColor, cs(document.body).backgroundColor], lead: sup.getAttribute('data-lead'),
        colors: pb && pb.LEAD_COLOR ? { lead: pb.LEAD_COLOR, mix: pb.LEAD_MIX } : null };
    });
    /* A LEAD_COLOR value, var(--palette-<agent>-icon, #rrggbb), as the [r, g, b] of its fallback, the colour a page
       without palette.css draws, such as this stand-in conversation's; null for a value of any other form. */
    const leadRgb = (v) => { const m = /^var\(--palette-[a-z-]+, (#[0-9a-f]{6})\)$/i.exec(String(v)); return m ? [1, 3, 5].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null; };
    /* A label that opens its lead is drawn in the lead's agent colour (shared/page/plan-bar.js LEAD_COLOR): its fill the
       colour at LEAD_MIX's share, its words and compass the colour itself. Any other label keeps the neutral grey fill
       and the bar's text colour. The pointer is off the label, whose fill is stronger under it. */
    const capsuleIn = async (f, name) => {
      await until(() => f.evaluate((c) => document.body.classList.contains(c), BODY[name]), 10000, 200);
      await sleep(500);
      const p = await pillsOf(f).catch(() => null);
      const light = name === THEMES.light || name === THEMES.hcLight, hc = name === THEMES.hcDark || name === THEMES.hcLight;
      const fill = p ? rgbaOfCss(p.sup.fill) : null;
      check(!!p && p.sup.height === 18 && p.sup.height === p.ask.height && Math.abs(p.sup.top - p.ask.top) <= 0.5 && p.sup.radius === '9px' && p.sup.radius === p.ask.radius,
        `${name}: the supervisor label is 18 pixels high with 9-pixel corners, level with "to decide"`, p);
      const shows = p && fill ? apart(over(p.sup.fill, p.under), over(p.under[0], p.under.slice(1))) : 0;
      if (p && p.lead) {
        const k = p.colors, c = k && k.lead[p.lead] ? leadRgb(k.lead[p.lead]) : null;
        const share = k ? k.mix[light ? 'light' : 'dark'].fill / 100 : 0;
        const words = rgbaOfCss(p.words);
        check(!!c && !!fill && c.every((v, i) => Math.abs(fill[i] - v) <= 1) && Math.abs(fill[3] - share) <= 0.01 && shows >= 15,
          `${name}: a lead's label is filled with its agent's colour at ${Math.round(share * 100)}%`, p && { lead: p.lead, fill: p.sup.fill, shows });
        check(!!c && !!words && c.every((v, i) => Math.abs(words[i] - v) <= 1) && p.icon === p.words,
          `${name}: its words and compass are that colour`, p && { words: p.words, icon: p.icon });
      } else {
        const want = light ? [0, 0, 0, 0.06] : [128, 128, 128, 0.18];
        check(!!fill && want.slice(0, 3).every((v, i) => Math.abs(fill[i] - v) <= 1) && Math.abs(fill[3] - want[3]) <= 0.01 && shows >= 15 && p.words === p.text,
          `${name}: its fill is ${light ? 'black at 6%' : 'grey at 18%'}`, p && { fill: p.sup.fill, shows, words: p.words, text: p.text });
      }
      check(!!p && (hc ? p.sup.edgeWidth === '1px' && p.sup.edge === p.bubble.edge : p.sup.edgeWidth === '0px'),
        hc ? `${name}: it is outlined in the theme's contrast border` : `${name}: it has no outline`, p && { sup: p.sup, bubble: p.bubble });
    };
    /* Draws the bar again and waits until `want` accepts the label in some frame: the page is replaced, so the frame
       of the last bar may still be there for a moment. */
    const drawIn = async (lang, want) => {
      check(!!await until(() => src('return src.showPlanBar(arg[0], arg[1]);', ['bar', lang]), 15000, 500), `the stand-in draws the plan bar with its label in ${lang}`);
      return until(async () => {
        for (const f of page.frames()) {
          const l = await labelOf(f).catch(() => null);
          if (l && want(l)) return { f, l };
        }
        return null;
      }, 10000, 200);
    };
    const hoverLabel = async (f) => {
      await f.locator('[data-agent-tower-plan-bar] .apb-sup').hover();
      await until(() => f.evaluate(() => !!document.querySelector('[data-agent-tower-plan-bar-list]')), 5000, 100);
    };
    /* The bar's box, or with `list` the box around the bar and its hover list. */
    const barBox = async (f, list) => {
      const boxOf = async (sel) => ((await f.locator(sel).count().catch(() => 0)) ? f.locator(sel).first().boundingBox().catch(() => null) : null);
      const bar = await boxOf('[data-agent-tower-plan-bar]'), hover = list ? await boxOf('[data-agent-tower-plan-bar-list]') : null;
      return bar && hover ? { x: Math.min(bar.x, hover.x), y: Math.min(bar.y, hover.y), width: Math.max(bar.x + bar.width, hover.x + hover.width) - Math.min(bar.x, hover.x),
        height: Math.max(bar.y + bar.height, hover.y + hover.height) - Math.min(bar.y, hover.y) } : bar;
    };
    const sideBarShown = () => page.evaluate(() => { const b = document.getElementById('workbench.parts.sidebar'); return !!b && b.offsetWidth > 0; });
    try {
      /* The label is at the bar's right end, where a notification left by an earlier step would cover it. */
      await clearToasts();
      await src('return src.setStewards(arg);', { 'codex:bar': [LEAD, WATCH] });
      await openConv('bar');
      await frontIs('Plan bar colours');
      const named = (l, word) => l.text === 'Plus supervisor' || (!l.compact && l.text === word + 'Plus supervisor');
      let got = await drawIn('en', (l) => /Plus supervisor$/.test(l.text));
      check(!!got && named(got.l, 'Supervisor: ') && got.l.dim === 'not open' && got.l.role === 'button' && (got.l.compact || got.l.next === 'apb-chev'),
        'with a lead, the bar ends with "Supervisor: Plus supervisor" and "not open", just before the arrow', got && got.l);
      const clicks = (await src('return src.state.supervisorClicks;')).length;
      if (got) await got.f.locator('[data-agent-tower-plan-bar] .apb-sup').click();
      const clicked = await until(async () => { const c = await src('return src.state.supervisorClicks;'); return c.length > clicks && c[c.length - 1]; }, 5000, 200);
      check(!!clicked && clicked.sourceId === 'claude-code' && clicked.sessionId === 'sup-lead' && clicked.title === 'Plus supervisor',
        'clicking the label asks the page to open the lead', clicked);
      check(askIs(got && got.l, ' to decide'), 'and "to decide" stays in English', got && got.l);
      got = await drawIn('zh-cn', (l) => l.dim === '\u672a\u6253\u5f00');
      check(!!got && named(got.l, '\u4e3b\u7ba1\uff1a') && got.l.lang === 'zh-CN', 'in Chinese it reads \u4e3b\u7ba1\uff1a and the title, then \u672a\u6253\u5f00', got && got.l);
      check(askIs(got && got.l, ' \u5f85\u4f60\u5b9a') && got.l.askLang === 'zh-CN', 'and "to decide" reads \u5f85\u4f60\u5b9a after the number, or only the number on a compact bar', got && got.l);
      if (got) {
        await hoverLabel(got.f);
        const rows = await got.f.evaluate(() => [...document.querySelectorAll('[data-agent-tower-plan-bar-list] > div')].map((d) => d.textContent));
        check(JSON.stringify(rows) === JSON.stringify(['\u8fd9\u4e2a\u5bf9\u8bdd\u7684\u4e3b\u7ba1', 'Plus supervisor\uff08\u76d1\u7763\uff0c\u672a\u6253\u5f00\uff09', 'Night watch\uff08\u65c1\u89c2\uff0c\u672a\u6253\u5f00\uff09']),
          'its hover marks the lead \u76d1\u7763 and the observer \u65c1\u89c2', rows);
        await look('plan-bar-supervisor', { pointer: true, expect: 'The plan bar in the dark theme, with its bubbles and the amber question pill, which reads 1 \u5f85\u4f60\u5b9a (only 1 where the bar is narrow). At its right end, before the arrow (a narrow bar has none), an orange capsule, as the lead Plus supervisor is a Claude Code conversation: a faint orange fill with a thin orange edge, holding an orange compass and \u4e3b\u7ba1\uff1aPlus supervisor in orange, or only Plus supervisor where the bar has no room for \u4e3b\u7ba1\uff1a, followed by \u672a\u6253\u5f00 in grey; the title may end in an ellipsis. Above or below the bar, its hover list: \u8fd9\u4e2a\u5bf9\u8bdd\u7684\u4e3b\u7ba1, then Plus supervisor\uff08\u76d1\u7763\uff0c\u672a\u6253\u5f00\uff09 and Night watch\uff08\u65c1\u89c2\uff0c\u672a\u6253\u5f00\uff09, each with a compass.' }, await barBox(got.f, true));
        await unhover();
      }
      /* With the side bar closed the editor, and so the bar, has room for the whole label. */
      if (await sideBarShown()) await exec('workbench.action.closeSidebar');
      got = await drawIn('en', (l) => l.dim === 'not open');
      if (got) {
        await hoverLabel(got.f);
        await look('plan-bar-supervisor-wide', { pointer: true, expect: 'The plan bar in the dark theme, wider: the word Plan, its bubbles and the amber 1 to decide pill, then at its right end an orange capsule (a faint orange fill with a thin orange edge; the lead Plus supervisor is a Claude Code conversation) holding an orange compass and Supervisor: Plus supervisor in orange, underlined while the pointer is on it (only Plus supervisor where the bar has no room for Supervisor:), followed by not open in grey, and the arrow last. Above or below the bar, its hover list: Supervisors of this conversation, then Plus supervisor (lead, not open) and Night watch (observing, not open), each with a compass.' }, await barBox(got.f, true));
        await unhover();
      }
      /* A newly drawn page applies :hover from where the pointer last was in its frame, even with the pointer now outside
         it, so the pointer first moves over the empty page above the bar. */
      const pointerAbove = async (box) => { if (box) { await page.mouse.move(box.x + 20, Math.max(0, box.y - 80)); await sleep(200); } };
      got = await drawIn('zh-cn', (l) => l.dim === '\u672a\u6253\u5f00');
      if (got) {
        const box = await barBox(got.f, false);
        await pointerAbove(box);
        await look('plan-bar-supervisor-wide-zh', { expect: 'The same wide bar in Chinese, the word Plan still in English, with no hover list: the amber pill reads 1 \u5f85\u4f60\u5b9a; at the right end the same orange capsule holding an orange compass and \u4e3b\u7ba1\uff1aPlus supervisor in orange, not underlined (only Plus supervisor where the bar has no room for \u4e3b\u7ba1\uff1a), followed by \u672a\u6253\u5f00 in grey, and the arrow last.' }, box);
      }
      /* Traditional Chinese for a page in zh-TW, zh-HK or zh-Hant. */
      got = await drawIn('zh-tw', (l) => l.dim === '\u672a\u6253\u958b');
      check(!!got && named(got.l, '\u4e3b\u7ba1\uff1a') && got.l.lang === 'zh-TW' && askIs(got.l, ' \u5f85\u4f60\u5b9a'),
        'in Traditional Chinese it reads \u4e3b\u7ba1\uff1a and the title, then \u672a\u6253\u958b, and "to decide" reads \u5f85\u4f60\u5b9a', got && got.l);
      if (got) {
        await hoverLabel(got.f);
        const rows = await got.f.evaluate(() => [...document.querySelectorAll('[data-agent-tower-plan-bar-list] > div')].map((d) => d.textContent));
        check(JSON.stringify(rows) === JSON.stringify(['\u9019\u500b\u5c0d\u8a71\u7684\u4e3b\u7ba1', 'Plus supervisor\uff08\u76e3\u7763\uff0c\u672a\u6253\u958b\uff09', 'Night watch\uff08\u65c1\u89c0\uff0c\u672a\u6253\u958b\uff09']),
          'and its hover marks the lead \u76e3\u7763 and the observer \u65c1\u89c0', rows);
        await unhover();
      }
      /* The label beside "to decide" in each theme, wide and with no hover list. */
      got = await drawIn('en', (l) => l.dim === 'not open');
      if (got) {
        const capsuleLook = (name) => {
          const light = name === THEMES.light || name === THEMES.hcLight, hc = name === THEMES.hcDark || name === THEMES.hcLight;
          return { expect: `The wide plan bar in the ${name} theme, with no hover list: the word Plan, its bubbles and the amber 1 to decide pill, then at the right end a capsule as tall and as round as that pill, in orange as the lead Plus supervisor is a Claude Code conversation: ${light ? 'a pale peach fill' : 'a faint orange fill'} with a thin orange edge${hc ? ', and outlined in the theme\'s contrast border like the bubbles' : ''}. In it a compass and Supervisor: Plus supervisor in orange (only Plus supervisor where it has no room for Supervisor:), followed by not open in ${name === THEMES.light ? 'the theme\'s description colour, which Light Modern makes as dark as the text' : 'grey'}; the arrow last.` };
        };
        const inTheme = async (name) => { await theme(name); const box = await barBox(got.f, false); await pointerAbove(box); await capsuleIn(got.f, name); return box; };
        await look('plan-bar-supervisor-dark', capsuleLook(THEMES.dark), await inTheme(THEMES.dark));
        await look('plan-bar-supervisor-light', capsuleLook(THEMES.light), await inTheme(THEMES.light));
        await look('plan-bar-supervisor-hc-dark', capsuleLook(THEMES.hcDark), await inTheme(THEMES.hcDark));
        await look('plan-bar-supervisor-hc-light', capsuleLook(THEMES.hcLight), await inTheme(THEMES.hcLight));
        await theme(THEMES.dark);
        await until(() => got.f.evaluate((c) => document.body.classList.contains(c), BODY[THEMES.dark]), 10000, 200);
        /* A narrow bar, for a conversation whose lead is not open. */
        const fitted = (f) => f.evaluate(async () => {
          /* The bar fits its label in its ResizeObserver, which runs with the next frame. */
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          const bar = document.querySelector('[data-agent-tower-plan-bar]'), sup = bar && bar.querySelector('.apb-sup');
          if (!bar) return null;
          const cs = (e) => getComputedStyle(e), at = (e) => e.getBoundingClientRect(), b = at(bar);
          const end = b.right - parseFloat(cs(bar).borderRightWidth) - parseFloat(cs(bar).paddingRight), q = bar.querySelector('.apb-q');
          const out = { width: Math.round(b.width), compact: bar.getAttribute('data-compact') === '1', fit: sup ? sup.getAttribute('data-fit') : null,
            askInBar: !!q && at(q).right <= end + 0.5 };
          if (!sup || cs(sup).display === 'none') return Object.assign(out, { hidden: true });
          const on = (e) => !!e && cs(e).display !== 'none' && at(e).width > 0;
          const text = sup.querySelector('.apb-text'), dim = sup.querySelector('.apb-sup-dim'), compass = sup.querySelector('.apb-icon');
          const s = at(sup), inner = s.right - parseFloat(cs(sup).borderRightWidth) - parseFloat(cs(sup).paddingRight);
          const shown = [compass, text, dim].filter(on);
          return Object.assign(out, { hidden: false, pad: parseFloat(cs(sup).paddingRight), inBar: s.right <= end + 0.5, compass: on(compass),
            room: shown.length ? +(inner - Math.max.apply(null, shown.map((e) => at(e).right))).toFixed(2) : null,
            title: on(text) ? { text: text.textContent, cw: text.clientWidth, sw: text.scrollWidth, least: window.agentTowerPlanBar.READABLE * parseFloat(cs(text).fontSize) } : null,
            dim: on(dim) ? { text: dim.textContent, whole: dim.scrollWidth <= dim.clientWidth + 1 } : null });
        });
        const tidy = (l) => !!l && l.compact && (l.hidden || (l.inBar && l.room >= -0.5 && l.compass && (!l.dim || (l.dim.whole && l.dim.text === 'not open'))
          && (l.title ? l.title.text === 'Plus supervisor' && (l.title.sw <= l.title.cw + 1 || l.title.cw >= l.title.least - 0.5) : l.fit === 'icon')));
        const whole = (l) => l.title.sw <= l.title.cw + 1;
        /* The lead is a Claude Code conversation, so the capsule is orange: a faint fill and a thin edge, and its compass
           and words orange. */
        const capsule = (name) => (name === THEMES.light ? 'the pale peach capsule with a thin orange edge,' : 'the faint orange capsule with a thin orange edge,');
        const holds = (l, name) => (l.hidden ? 'no supervisor capsule'
          : !l.title ? `${capsule(name)} holding only the orange compass, centred in it`
          : `${capsule(name)} holding a compass and Plus supervisor in orange${whole(l) ? '' : ' cut short with an ellipsis after a few letters'}, `
            + (l.dim ? 'then not open in grey' : 'and nothing else'));
        const narrowLook = (name, width, l) => ({ expect: `A narrow plan bar, ${width} CSS pixels wide, in the ${name} theme, with no hover list: a list icon without the word Plan, `
          + `the four bubbles and a solid amber pill with a question mark and 1${l.askInBar ? '' : ', the pill cut off at the bar\'s right edge'}, and no arrow; `
          + `then ${holds(l, name)}.${l.hidden ? '' : ' Everything in the capsule stays clear of its rounded right end.'}`
          + `${name === THEMES.hcDark ? ` The bubbles${l.hidden ? ' are' : ' and the capsule are'} outlined in the theme's contrast border.` : ''}` });
        /* Each name written out, as test/parts/77-ui-features.js finds a feature's pictures by look('<name>'. */
        const picture = (name, width, at, box) => (width === 280
          ? (name === THEMES.dark ? look('plan-bar-supervisor-narrow-280-dark', at, box) : name === THEMES.light ? look('plan-bar-supervisor-narrow-280-light', at, box)
            : look('plan-bar-supervisor-narrow-280-hc-dark', at, box))
          : (name === THEMES.dark ? look('plan-bar-supervisor-narrow-240-dark', at, box) : name === THEMES.light ? look('plan-bar-supervisor-narrow-240-light', at, box)
            : look('plan-bar-supervisor-narrow-240-hc-dark', at, box)));
        const hostWidth = (w) => got.f.evaluate((px) => { document.getElementById('plan-bar-host').style.maxWidth = px + 'px'; }, w);
        for (const width of [280, 240]) {
          const seen = {};
          for (const name of [THEMES.dark, THEMES.light, THEMES.hcDark]) {
            await theme(name);
            await until(() => got.f.evaluate((c) => document.body.classList.contains(c), BODY[name]), 10000, 200);
            /* First a pixel wider than wanted: the bar fits its label again only when its width changes, not when
               the theme does. */
            await hostWidth(width + 1);
            await until(() => fitted(got.f).then((x) => x && x.width === width + 1), 5000, 100).catch(() => null);
            await hostWidth(width);
            const l = await until(() => fitted(got.f).then((x) => x && x.width === width && x), 5000, 100).catch(() => null);
            seen[name] = l;
            check(tidy(l), `${name}, ${width} pixels wide: everything in the label stays clear of its right padding, "not open" is never cut, and the title is never cut below READABLE`, l);
            const box = await barBox(got.f, false);
            await pointerAbove(box);
            if (l) await picture(name, width, narrowLook(name, width, l), box);
          }
          const a = seen[THEMES.dark], h = seen[THEMES.hcDark];
          check(!!a && !!h && a.fit === h.fit && (!a.title || (!!h.title && Math.abs(a.title.cw - h.title.cw) <= 1)),
            `${width} pixels wide, the high contrast outline leaves the label as much room as the dark theme does`, { dark: a, hc: h });
        }
        /* Narrows the compact bar 4 pixels at a time in the dark and the high contrast theme, then takes pictures in
           each. */
        const form = (l) => (!l ? -1 : l.hidden ? 3 : !l.title ? 2 : l.dim ? 0 : 1);
        const sweep = async (name) => {
          await theme(name);
          await until(() => got.f.evaluate((c) => document.body.classList.contains(c), BODY[name]), 10000, 200);
          const seen = [];
          for (let w = 396; w >= 240; w -= 4) {
            await hostWidth(w);
            seen.push({ w, l: await until(() => fitted(got.f).then((x) => x && x.width === w && x), 5000, 100).catch(() => null) });
          }
          return seen;
        };
        const swept = {};
        for (const name of [THEMES.dark, THEMES.hcDark]) {
          const seen = swept[name] = await sweep(name);
          const forms = seen.map((x) => form(x.l));
          check(seen.every((x) => tidy(x.l)), `${name}: the label stays inside its capsule at every width`,
            seen.filter((x) => !tidy(x.l)));
          check(forms.every((f, i) => f >= 0 && (!i || f >= forms[i - 1])) && forms.some((f) => f <= 1),
            `${name}: the label shows its title at 396 pixels, and each narrower width shows the same form or a smaller one`,
            seen.map((x) => `${x.w}:${form(x.l)}${x.l && x.l.title ? '/' + x.l.title.cw : ''}`).join(' '));
        }
        const differ = swept[THEMES.dark].filter((x, i) => { const h = swept[THEMES.hcDark][i].l;
          return form(x.l) !== form(h) || (!!x.l && !!x.l.title && (!h.title || Math.abs(x.l.title.cw - h.title.cw) > 1)); });
        check(!differ.length, 'the label takes the same form in the high contrast theme as in the dark one', differ);
        const widest = (f) => { const x = swept[THEMES.dark].find((y) => form(y.l) === f); return x ? x.w : 0; };
        for (const [f, dark, hc] of [[1, 'title-dark', 'title-hc-dark'], [2, 'compass-dark', 'compass-hc-dark']]) {
          const w = widest(f);
          if (!w) continue;
          for (const name of [THEMES.dark, THEMES.hcDark]) {
            await theme(name);
            await until(() => got.f.evaluate((c) => document.body.classList.contains(c), BODY[name]), 10000, 200);
            await hostWidth(w + 1);
            await until(() => fitted(got.f).then((x) => x && x.width === w + 1), 5000, 100).catch(() => null);
            await hostWidth(w);
            const l = await until(() => fitted(got.f).then((x) => x && x.width === w && x), 5000, 100).catch(() => null);
            const box = await barBox(got.f, false);
            await pointerAbove(box);
            if (!l) continue;
            const at = narrowLook(name, w, l), key = name === THEMES.dark ? dark : hc;
            if (key === 'title-dark') await look('plan-bar-supervisor-narrow-title-dark', at, box);
            else if (key === 'title-hc-dark') await look('plan-bar-supervisor-narrow-title-hc-dark', at, box);
            else if (key === 'compass-dark') await look('plan-bar-supervisor-narrow-compass-dark', at, box);
            else await look('plan-bar-supervisor-narrow-compass-hc-dark', at, box);
          }
        }
        /* Back to the host's own max-width, which test/vscode/source/extension.js sets. */
        await hostWidth(680);
        await theme(THEMES.dark);
        await until(() => got.f.evaluate((c) => document.body.classList.contains(c), BODY[THEMES.dark]), 10000, 200);
      }
      await src('return src.setStewards(arg);', { 'codex:bar': [WATCH] });
      got = await drawIn('zh-cn', (l) => l.dim === '' && !/^No/.test(l.text) && !/\uff1a/.test(l.text));
      check(!!got && got.l.text === '\u65e0\u4eba\u76d1\u7763', 'with only an observer, in Chinese it says \u65e0\u4eba\u76d1\u7763', got && got.l);
      got = await drawIn('zh-tw', (l) => l.lang === 'zh-TW' && !/\uff1a/.test(l.text));
      check(!!got && got.l.text === '\u7121\u4eba\u76e3\u7763', 'and in Traditional Chinese \u7121\u4eba\u76e3\u7763', got && got.l);
      got = await drawIn('en', (l) => l.text === 'No lead supervisor');
      check(!!got && got.l.text === 'No lead supervisor' && got.l.role === null, 'with only an observer it says "No lead supervisor" and is not a button', got && got.l);
      if (got) {
        await hoverLabel(got.f);
        await look('plan-bar-supervisor-no-lead', { pointer: true, expect: 'The wide plan bar with only an observer: at its right end a compass and No lead supervisor, not underlined though the pointer is on it and with nothing in grey after it, and the arrow last. Above or below the bar, its hover list: Supervisors of this conversation, then Night watch (observing, not open) with a compass.' }, await barBox(got.f, true));
        await unhover();
      }
      /* A supervisor's own conversation: the conversations it leads and observes, from the source's managedBy(). One of
         them is in this window's entry, so it is the one not marked "not open". */
      await src('return src.setStewards(arg);', {});
      await src('return src.setShown(arg);', ['mg-export']);
      /* The core reads the window entries again at most every 2 seconds. */
      await sleep(2200);
      await src('return src.setManaged(arg);', { 'codex:bar': {
        leads: [{ sourceId: 'codex', sessionId: 'mg-export', title: 'Export the ledger' }, { sourceId: 'claude-code', sessionId: 'mg-port', title: 'Port to Windows' }],
        observes: [{ sourceId: 'codex', sessionId: 'mg-docs', title: 'Write the docs' }] } });
      const listOf = (f) => f.evaluate(() => [...document.querySelectorAll('[data-agent-tower-plan-bar-list] > div')].map((d) => d.textContent));
      got = await drawIn('en', (l) => ['Leads 2 · Observes 1', 'Lead 2 · Obs 1', 'L2 · O1'].includes(l.text));
      check(!!got && got.l.dim === '' && got.l.role === 'button' && (got.l.compact || got.l.next === 'apb-chev'),
        'a supervisor\'s own bar ends with "Leads 2 · Observes 1" (or a shorter form where it has no room), a button, just before the arrow', got && got.l);
      if (got) {
        await hoverLabel(got.f);
        const rows = await listOf(got.f);
        check(JSON.stringify(rows) === JSON.stringify(['Conversations this supervisor manages', 'Export the ledger (lead)', 'Port to Windows (lead, not open)', 'Write the docs (observing, not open)']),
          'its hover lists the conversations it leads, then the one it observes, with "not open" on those no window shows', rows);
        await look('plan-bar-supervisor-manages', { pointer: true, expect: 'The wide plan bar of a supervisor\'s own conversation in the dark theme: the word Plan, its bubbles and the amber 1 to decide pill, then at its right end a light grey capsule holding a compass and Leads 2 · Observes 1, underlined while the pointer is on it (Lead 2 · Obs 1, or L2 · O1, where the bar has no room for the whole label), with nothing in grey after it, and the arrow last. Above or below the bar, its hover list: Conversations this supervisor manages, then Export the ledger (lead), Port to Windows (lead, not open) and Write the docs (observing, not open), each with a compass.' }, await barBox(got.f, true));
        const before = (await src('return src.state.managedClicks;')).length;
        await got.f.locator('[data-agent-tower-plan-bar] .apb-sup').click();
        const clicked = await until(async () => { const c = await src('return src.state.managedClicks;'); return c.length > before && c[c.length - 1]; }, 5000, 200);
        check(!!clicked && clicked.sourceId === 'codex' && clicked.sessionId === 'bar' && Object.keys(clicked).length === 2,
          'clicking it gives the page the supervisor\'s own ids, for it to open the Supervisor panel', clicked);
        await unhover();
      }
      /* A supervisor's own label in Chinese. */
      const mineZh = (l) => /\d/.test(l.text) && !/^L/.test(l.text);
      const zhLabel = ['\u76d1\u7763 2 · \u65c1\u89c2 1', '\u76d1 2 · \u65c1 1', '\u76d12 · \u65c11'];
      const zhRows = ['\u8fd9\u4e2a\u4e3b\u7ba1\u7ba1\u7740\u7684\u5bf9\u8bdd', 'Export the ledger\uff08\u76d1\u7763\uff09', 'Port to Windows\uff08\u76d1\u7763\uff0c\u672a\u6253\u5f00\uff09', 'Write the docs\uff08\u65c1\u89c2\uff0c\u672a\u6253\u5f00\uff09'];
      const zhLook = (where) => `${where}, the word Plan still in English: the amber pill reads 1 \u5f85\u4f60\u5b9a; at the right end a light grey capsule holding a compass and \u76d1\u7763 2 · \u65c1\u89c2 1, underlined while the pointer is on it (\u76d1 2 · \u65c1 1, or \u76d12 · \u65c11, where the bar has no room for the whole label), and the arrow last. Above or below the bar, its hover list: \u8fd9\u4e2a\u4e3b\u7ba1\u7ba1\u7740\u7684\u5bf9\u8bdd, then Export the ledger\uff08\u76d1\u7763\uff09, Port to Windows\uff08\u76d1\u7763\uff0c\u672a\u6253\u5f00\uff09 and Write the docs\uff08\u65c1\u89c2\uff0c\u672a\u6253\u5f00\uff09, each with a compass.`;
      got = await drawIn('zh-cn', mineZh);
      check(!!got && zhLabel.includes(got.l.text) && askIs(got.l, ' \u5f85\u4f60\u5b9a'), 'in Chinese it reads \u76d1\u7763 2 · \u65c1\u89c2 1, and "to decide" \u5f85\u4f60\u5b9a', got && got.l);
      if (got) {
        await hoverLabel(got.f);
        const rows = await listOf(got.f);
        check(JSON.stringify(rows) === JSON.stringify(zhRows), 'and its hover list in Chinese', rows);
        await look('plan-bar-supervisor-manages-zh', { pointer: true, expect: zhLook('The same wide bar in Chinese') }, await barBox(got.f, true));
        await unhover();
        /* The same in the light theme. */
        await theme(THEMES.light);
        await capsuleIn(got.f, THEMES.light);
        await hoverLabel(got.f);
        await look('plan-bar-supervisor-manages-light-zh', { pointer: true, expect: zhLook(`The same wide bar in Chinese in the ${THEMES.light} theme, the capsule's grey a little darker than the bar`) }, await barBox(got.f, true));
        await unhover();
        await theme(THEMES.dark);
        await until(() => got.f.evaluate((c) => document.body.classList.contains(c), BODY[THEMES.dark]), 10000, 200);
      }
      got = await drawIn('zh-tw', (l) => mineZh(l) && l.lang === 'zh-TW');
      check(!!got && ['\u76e3\u7763 2 · \u65c1\u89c0 1', '\u76e3 2 · \u65c1 1', '\u76e32 · \u65c11'].includes(got.l.text) && askIs(got.l, ' \u5f85\u4f60\u5b9a') && got.l.askLang === 'zh-TW',
        'in Traditional Chinese it reads \u76e3\u7763 2 · \u65c1\u89c0 1, and "to decide" \u5f85\u4f60\u5b9a', got && got.l);
      if (got) {
        await hoverLabel(got.f);
        const rows = await listOf(got.f);
        check(JSON.stringify(rows) === JSON.stringify(['\u9019\u500b\u4e3b\u7ba1\u7ba1\u8457\u7684\u5c0d\u8a71', 'Export the ledger\uff08\u76e3\u7763\uff09', 'Port to Windows\uff08\u76e3\u7763\uff0c\u672a\u6253\u958b\uff09', 'Write the docs\uff08\u65c1\u89c0\uff0c\u672a\u6253\u958b\uff09']),
          'and its hover list in Traditional Chinese', rows);
        await look('plan-bar-supervisor-manages-zh-tw', { pointer: true, expect: 'The same wide bar in Traditional Chinese: the amber pill reads 1 \u5f85\u4f60\u5b9a; at the right end a light grey capsule holding a compass and \u76e3\u7763 2 · \u65c1\u89c0 1 (\u76e3 2 · \u65c1 1, or \u76e32 · \u65c11, where the bar has no room for the whole label), and the arrow last. Above or below the bar, its hover list: \u9019\u500b\u4e3b\u7ba1\u7ba1\u8457\u7684\u5c0d\u8a71, then Export the ledger\uff08\u76e3\u7763\uff09, Port to Windows\uff08\u76e3\u7763\uff0c\u672a\u6253\u958b\uff09 and Write the docs\uff08\u65c1\u89c0\uff0c\u672a\u6253\u958b\uff09, each with a compass.' }, await barBox(got.f, true));
        await unhover();
      }
      got = await drawIn('en', (l) => /^Lead/.test(l.text));
      if (got) {
        /* A narrower page: the bar's own ResizeObserver draws it compact. */
        await got.f.evaluate(() => { document.getElementById('plan-bar-host').style.maxWidth = '340px'; });
        const narrowed = await until(() => labelOf(got.f).then((l) => l && l.compact && l), 5000, 200).catch(() => null);
        const whole = await got.f.evaluate(() => { const t = document.querySelector('[data-agent-tower-plan-bar] .apb-sup .apb-text'); return !!t && t.scrollWidth <= t.clientWidth + 1; }).catch(() => null);
        check(!!narrowed && (narrowed.text === 'Lead 2 · Obs 1' || narrowed.text === 'L2 · O1') && whole === true,
          'a compact bar shows "Lead 2 · Obs 1", or "L2 · O1" when that does not fit, without cutting it', Object.assign({ whole }, narrowed));
        const box = await barBox(got.f, false);
        if (box) { await page.mouse.move(box.x + 20, Math.max(0, box.y - 80)); await sleep(200); }
        await look('plan-bar-supervisor-manages-narrow', { expect: 'A narrow plan bar of a supervisor\'s own conversation, with no hover list: a list icon without the word Plan, its bubbles and a solid amber pill with a question mark and 1, then at its right end a light grey capsule holding a compass and Lead 2 · Obs 1, or L2 · O1 where the bar has no room for that, shown whole with no ellipsis, and no arrow.' }, box);
        /* A little wider and still under the compact width, where the short form has room again. */
        await got.f.evaluate(() => { document.getElementById('plan-bar-host').style.maxWidth = '396px'; });
        const roomier = await until(() => got.f.evaluate(() => {
          const b = document.querySelector('[data-agent-tower-plan-bar]'), t = b && b.querySelector('.apb-sup .apb-text');
          return b && t && b.getAttribute('data-compact') === '1' && b.getBoundingClientRect().width > 390
            ? { text: t.textContent, whole: t.scrollWidth <= t.clientWidth + 1 } : null;
        }), 5000, 200).catch(() => null);
        check(!!roomier && (roomier.text === 'Lead 2 · Obs 1' || roomier.text === 'L2 · O1') && roomier.whole === true,
          'a compact bar a little wider still shows its label whole, "Lead 2 · Obs 1" where that fits', roomier);
        await look('plan-bar-supervisor-manages-short', { expect: 'The same narrow plan bar a little wider, still with no word Plan and no arrow: at its right end the light grey capsule with a compass and Lead 2 · Obs 1, shown whole with no ellipsis (L2 · O1 only where the bar has no room for that).' },
          await barBox(got.f, false));
      }
      await src('return src.setManaged(arg);', {});
      await src('return src.setShown(arg);', []);
      check(!!await until(() => src('return src.showPlanBar(arg[0], arg[1]);', ['bar', 'en']), 15000, 500), 'the bar is drawn again with no supervisors');
      const bare = await until(async () => {
        for (const f of page.frames()) {
          const s0 = await f.evaluate(() => ({ bar: !!document.querySelector('[data-agent-tower-plan-bar] .apb-b'), label: !!document.querySelector('.apb-sup') })).catch(() => null);
          if (s0 && s0.bar && !s0.label) return s0;
        }
        return null;
      }, 10000, 200);
      check(!!bare, 'without supervisors the bar has no label', bare);
    } finally {
      await theme(THEMES.dark);
      if (!await sideBarShown().catch(() => true)) await exec('workbench.action.toggleSidebarVisibility');
      await src('return src.setStewards(arg);', {});
      await src('return src.setManaged(arg);', {});
      await src('return src.setShown(arg);', []);
      await src('return src.close(arg);', 'bar');
      await conversations(listed);
      await openNotes();
    }
  });

  /* ── what a waiting row waits for (`awaits` in docs/protocol.md, Plan files), in the Work plan view and the plan bar ── */
  await step('plan-waits-for', async () => {
    needs('plan-follows-tab');
    const at = Date.now();
    writeBriefed(at);
    writePlan('waits', { nodes: [
      { title: 'Build', state: 'done', opened: iso(at - 2 * HOUR), closed: iso(at - HOUR) },
      { title: 'Publish', state: 'waiting', waitingOn: 'other', awaits: { row: '1' }, since: iso(at - 1800e3), opened: iso(at - 2 * HOUR) },
      { title: 'Review', state: 'waiting', waitingOn: 'session', awaits: { session: 'codex:briefed', title: 'Keeps a brief, as it was' },
        since: iso(at - 3 * HOUR), opened: iso(at - 4 * HOUR) },
      { title: 'Old helper', state: 'waiting', waitingOn: 'session', awaits: { session: 'codex:gone-helper', title: 'An old helper' },
        since: iso(at - 600e3), opened: iso(at - HOUR) }] });
    const listed = await src('return src.conversations();');
    await conversations([...listed.filter((c) => !['waits', 'briefed'].includes(c.sessionId)), conv('briefed', 'Keeps a brief', 'working', 'working'),
      conv('waits', 'Ships the release', 'working', 'working')]);
    const selected = () => pane('agentTower.workPlan').locator('.monaco-list-row.selected .label-name').first().textContent({ timeout: 2000 })
      .then((t) => t.trim()).catch(() => '');
    const hoverLink = (text) => page.locator('.monaco-hover a, .workbench-hover a').filter({ hasText: text }).first();
    try {
      await openConv('waits');
      await frontIs('Ships the release');
      await showPlanView();
      const rows = await until(async () => { const r = await planRows(); return r && r.some((x) => x.title === '3. Review') && r; }, 15000, 300);
      const desc = (t) => ((rows || []).find((r) => r.title === t) || {}).description || '';
      check(/^waiting for row 1 "Build" \(done\) · 30m · /.test(desc('2. Publish'))
        && /^waiting for "Keeps a brief" · 3h · /.test(desc('3. Review')) && /^waiting for "An old helper" · 10m · /.test(desc('4. Old helper')),
      'a waiting row names its target before how long it has waited: the other row with its title and (done), a listed conversation by its current title, and one no source lists by the title the row recorded',
      rows && rows.map((r) => [r.title, r.description]));
      await look('plan-waits-for', { expect: 'The Agent Tower side bar shows the Work plan of Ships the release: 4. Old helper, 3. Review, 2. Publish, each with a grey clock, and 1. Build with a green check. Beside the waiting rows: waiting for "An old helper" · 10m, waiting for "Keeps a brief" · 3h, and waiting for row 1 "Build" (done) · 30m, in that order, each cut with an ellipsis where the side bar has no room for the rest (the time first, then the duration).' },
        page.locator('#workbench\\.parts\\.sidebar'));

      /* The row's hover: a link to the row it waits for, then one to the conversation. */
      const tip2 = await hoverText(rowLoc('agentTower.workPlan', '2. Publish'));
      check(tip2.includes('waiting for row 1 "Build" (done)'), 'the hover of a row waiting for another row has a link to it', tip2);
      const link2 = hoverLink('waiting for row 1');
      if (await link2.count()) {
        await viaUi('agentTower.showWorkPlanOf', () => link2.click({ timeout: 5000 }));
        check(!!await until(async () => (await selected()) === '1. Build', 10000, 300), 'a click on the link selects that row in the Work plan view', await selected());
      } else check(false, 'the hover\'s waiting words are a link', tip2);
      await unhover();
      const tip3 = await hoverText(rowLoc('agentTower.workPlan', '3. Review'));
      check(tip3.includes('waiting for "Keeps a brief"') && tip3.includes('It is doing: Port the importer'),
        'the hover of a row waiting for a conversation links to it and says what that conversation is doing', tip3);
      await look('plan-waits-for-hover', { pointer: true, toasts: true, expect: 'A hover box beside the row 3. Review in the Work plan view: the title in bold, waiting on another conversation for 3h, then just under it a link reading waiting for "Keeps a brief" in the link colour, then It is doing: Port the importer, and last the date and time the row was opened.' },
        page.locator('.monaco-hover, .workbench-hover').first());
      const link3 = hoverLink('waiting for "Keeps a brief"');
      if (await link3.count()) {
        await viaUi('agentTower.openConversation', () => link3.click({ timeout: 5000 }));
        check(!!await frontIs('Keeps a brief'), 'a click on it opens that conversation', await frontTab());
      } else check(false, 'the hover\'s waiting words are a link', tip3);
      await unhover();

      /* The dialog's button. */
      await openConv('waits');
      await frontIs('Ships the release');
      await showPlanView();
      await viaUi('agentTower.showWorkPlanDetail', () => clickRow('agentTower.workPlan', '2. Publish'));
      const d2 = await until(dialog, 10000, 300);
      check(!!d2 && d2.buttons.includes('Open row 1') && /waiting for row 1 "Build" \(done\)/.test(d2.text),
        'the dialog of a row waiting for another row says so and has an Open row 1 button', d2);
      await look('plan-waits-for-dialog', { toasts: true, expect: 'A dialog in the middle of the window titled Publish, with waiting on something else for 30m, then waiting for row 1 "Build" (done), the date and time the row was opened, the sentence saying no description was written, and two buttons: Open row 1 and Cancel.' },
        page.locator('.monaco-dialog-box').first());
      await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Open row 1$/ }).first().click({ timeout: 10000 });
      const d1 = await until(async () => { const d = await dialog(); return d && /Build/.test(d.text) && d; }, 10000, 300);
      check(!!d1 && (await selected()) === '1. Build', 'Open row 1 closes it, selects row 1 in the Work plan view and opens that row\'s dialog', { d1, selected: await selected() });
      await page.keyboard.press('Escape');
      await until(async () => !await dialog(), 5000, 200);
      await clickRow('agentTower.workPlan', '3. Review');
      const d3 = await until(dialog, 10000, 300);
      check(!!d3 && d3.buttons.includes('Open "Keeps a brief"') && /It is doing: Port the importer/.test(d3.text),
        'the dialog of a row waiting for a conversation has an Open "<title>" button', d3);
      await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: 'Open "Keeps a brief"' }).first().click({ timeout: 10000 });
      check(!!await frontIs('Keeps a brief'), 'and it opens that conversation', await frontTab());

      /* The plan bar's hover list, in English and in Chinese. */
      await openConv('waits');
      await frontIs('Ships the release');
      /* The frame that draws the plan bar with `want` in it, and the hover list's waiting words once the pointer is on its
         list icon's part. The stand-in's page can be drawn again, in a new frame, while the old one is still listed: a frame that goes
         while it is hovered or read is looked for again, until the list is read or 20 seconds have passed. */
      const waitsIn = async (lang, want) => {
        check(!!await until(() => src('return src.showPlanBar(arg[0], arg[1]);', ['waits', lang]), 15000, 500), `the stand-in draws the plan bar in ${lang}`);
        const barFrame = () => until(async () => {
          for (const fr of page.frames()) {
            try { if (!fr.isDetached() && await fr.evaluate((w) => !!document.querySelector('[data-agent-tower-plan-bar]') && document.documentElement.innerHTML.includes(w), want)) return fr; } catch (_) { /* not that frame */ }
          }
          return null;
        }, 10000, 200);
        const end = Date.now() + 20000;
        while (Date.now() < end) {
          const f = await barFrame();
          if (!f) return null;
          try {
            await f.locator('[data-agent-tower-plan-bar] > .apb-plan').first().hover({ timeout: 5000 });
            await until(() => f.evaluate(() => !!document.querySelector('[data-agent-tower-plan-bar-list] .apb-wait')), 5000, 100);
            const words = await f.evaluate(() => [...document.querySelectorAll('[data-agent-tower-plan-bar-list] .apb-wait')].map((e) => [e.textContent, e.getAttribute('role')]));
            return { f, words };
          } catch (e) {
            if (!f.isDetached()) throw e;
          }
        }
        return null;
      };
      const box = async (f) => {
        const a = await f.locator('[data-agent-tower-plan-bar]').first().boundingBox().catch(() => null);
        const b = await f.locator('[data-agent-tower-plan-bar-list]').first().boundingBox().catch(() => null);
        return a && b ? { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.max(a.x + a.width, b.x + b.width) - Math.min(a.x, b.x),
          height: Math.max(a.y + a.height, b.y + b.height) - Math.min(a.y, b.y) } : a;
      };
      let got = await waitsIn('en', 'Old helper');
      check(!!got && JSON.stringify(got.words) === JSON.stringify([['waiting for row 1 "Build" (done)', 'link'], ['waiting for "Keeps a brief"', 'link'],
        ['waiting for "An old helper"', 'link']]),
      'the plan bar\'s hover list names what each waiting row waits for, in plan order, as links', got && got.words);
      if (got) {
        /* Measure text with ranges, since a grid cell is always as wide as its column. */
        const fit = await got.f.evaluate(() => {
          const l = document.querySelector('[data-agent-tower-plan-bar-list]');
          const px = (v) => parseFloat(v) || 0;
          const text = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().width; };
          const ls = getComputedStyle(l);
          const inner = l.getBoundingClientRect().width - px(ls.paddingLeft) - px(ls.paddingRight) - px(ls.borderLeftWidth) - px(ls.borderRightWidth);
          let widest = 0;
          for (const el of l.children) {
            if (!el.classList.contains('apb-li')) { widest = Math.max(widest, text(el)); continue; }
            const s = getComputedStyle(el);
            const cells = [...el.querySelectorAll('.apb-text, .apb-wait')].map(text);
            widest = Math.max(widest, px(s.paddingLeft) + el.querySelector('.apb-icon').getBoundingClientRect().width + px(s.columnGap) + Math.max(...cells));
          }
          return { inner: Math.round(inner), widest: Math.round(widest) };
        });
        check(fit.inner - fit.widest <= 4, 'a waiting line under a row\'s title does not widen the plan bar\'s hover list', fit);
        await look('plan-waits-for-bar', { pointer: true, expect: 'The plan bar in the dark theme with two grey bubbles, an arrow leaving an open box counting 2 and then a clock counting 1, and above it its hover list: 3 rows not done, then 2 Publish with a grey clock, and 3 Review and 4 Old helper each with a grey arrow leaving an open box, and under each, on its own line indented to the title of its row, its waiting words in full in the link colour: waiting for row 1 "Build" (done), waiting for "Keeps a brief" and waiting for "An old helper".' }, await box(got.f));
        const clicks = (await src('return src.state.openClicks;')).length;
        await got.f.locator('[data-agent-tower-plan-bar-list] .apb-wait').filter({ hasText: 'waiting for row 1' }).first().click({ timeout: 5000 });
        const opened = await until(async () => { const c = await src('return src.state.openClicks;'); return c.length > clicks && c[c.length - 1]; }, 5000, 200);
        check(!!opened && opened.row === '1' && !!await until(async () => (await selected()) === '1. Build', 10000, 300),
          'a click on the row\'s words asks the page to show row 1, which the Work plan view selects', { opened, selected: await selected() });
        got = await waitsIn('en', 'Old helper');
        const before = (await src('return src.state.conversationClicks;')).length;
        if (got) await got.f.locator('[data-agent-tower-plan-bar-list] .apb-wait').filter({ hasText: 'Keeps a brief' }).first().click({ timeout: 5000 });
        const conv1 = await until(async () => { const c = await src('return src.state.conversationClicks;'); return c.length > before && c[c.length - 1]; }, 5000, 200);
        check(!!conv1 && conv1.sourceId === 'codex' && conv1.sessionId === 'briefed' && !!await frontIs('Keeps a brief'),
          'and a click on the conversation\'s asks the page to open it, which brings that conversation to the front', conv1);
      }
      await openConv('waits');
      await frontIs('Ships the release');
      got = await waitsIn('zh-cn', 'Old helper');
      check(!!got && JSON.stringify(got.words.map((w) => w[0])) === JSON.stringify(['\u5728\u7b49\u7b2c 1 \u884c\u300cBuild\u300d\uff08\u5df2\u5b8c\u6210\uff09', '\u5728\u7b49\u300cKeeps a brief\u300d',
        '\u5728\u7b49\u300cAn old helper\u300d']),
      'a zh-cn page shows the waiting words in Chinese', got && got.words);
      if (got) {
        await look('plan-waits-for-bar-zh', { pointer: true, expect: 'The same plan bar and hover list on a Chinese page, the waiting lines drawn in a Chinese font: under 2 Publish \u5728\u7b49\u7b2c 1 \u884c\u300cBuild\u300d\uff08\u5df2\u5b8c\u6210\uff09, under 3 Review \u5728\u7b49\u300cKeeps a brief\u300d, and under 4 Old helper \u5728\u7b49\u300cAn old helper\u300d, each on a line of its own in the link colour. Only these lines follow the page\'s language: the header 3 rows not done and the row titles stay in English.' }, await box(got.f));
      }
      await unhover();
    } finally {
      await src('return src.close(arg);', 'waits');
      await conversations(listed);
      QPLANS();
      await openNotes();
    }
  });

  await step('plan-notice', async () => {
    needs('plan-follows-tab');
    await openConv('asks-new');
    await showPlanView();
    await src('return src.setNotice(arg);', { title: 'The work plan plugin is not installed', description: 'click to install it',
      detail: 'The made-up agent could not install its plugin.', command: 'agentTowerTest.installPlugin', arguments: [] });
    const row = await until(async () => { const r = await planRows(); return r && r[0] && r[0].title === 'The work plan plugin is not installed' && r[0]; }, 15000, 300);
    check(!!row && row.icon === 'codicon-warning' && row.description === 'click to install it', 'the agent\'s notice is the first row of the plan, with a warning icon', row || await planRows());
    await look('plan-notice', { expect: 'The Work plan view\'s first row is The work plan plugin is not installed, with an orange warning icon and click to install it beside it; a side bar this narrow may cut the title and leave no room for click to install it. The plan\'s rows follow.' },
      page.locator('#workbench\\.parts\\.sidebar'));
    const hover = await hoverText(rowLoc('agentTower.workPlan', 'The work plan plugin is not installed'));
    check(hover.includes('click to install it') && hover.includes('could not install its plugin'),
      'the row\'s hover shows the description and the detail, which a narrow side bar cuts off', hover);
    await look('plan-notice-hover', { pointer: true, toasts: true, expect: 'A hover box beside the row The work plan plugin is not installed in the Work plan view, with three lines: the title The work plan plugin is not installed, then click to install it, then The made-up agent could not install its plugin.' },
      page.locator('.monaco-hover, .workbench-hover').first());
    await unhover();
    await clickRow('agentTower.workPlan', 'The work plan plugin is not installed');
    check(!!await until(async () => (await src('return src.state.ran;')).includes('installPlugin'), 10000, 300), 'a click on it runs the agent\'s command');
    await src('return src.setNotice(null);');
    check(!!await until(async () => { const r = await planRows(); return r && r[0] && r[0].title !== 'The work plan plugin is not installed'; }, 10000, 300), 'and it goes once the agent takes it back');
  });

  await step('plan-unknown', async () => {
    needs('plan-follows-tab');
    await openConv('asks-new');
    await showPlanView();
    const plan = JSON.parse(fs.readFileSync(path.join(profile.plans, 'asks-new.json'), 'utf8'));
    plan.nodes.push({ title: 'Review the change', state: 'reviewing' });
    writePlan('asks-new', plan);
    const row = await until(async () => (await planRows() || []).find((x) => x.title === '4. Review the change'), 15000, 300);
    check(!!row && row.icon === 'codicon-question' && row.description === '"reviewing": this version of Agent Tower does not know this state',
      'a row in a state this version does not know is drawn with a question mark and says so', row || await planRows());
    await showConversations();
    const c = await until(async () => { const r = await convRow('Asked about the release branch'); return r && /1 in a state this version does not know/.test(r.description) && r; }, 15000, 300);
    check(!!c, 'and the conversation\'s row in Conversations says how many such rows it has', await convRow('Asked about the release branch'));
    await showPlanView();
    await look('plan-unknown', { expect: 'The Work plan view has 4. Review the change with a grey question mark and "reviewing": this version of Agent Tower does not know this state beside it, after the other rows; a side bar this narrow may cut that text short after "reviewing".' },
      page.locator('#workbench\\.parts\\.sidebar'));
    writePlan('asks-new', Object.assign({}, plan, { format: 2 }));
    check(!!await until(async () => { const r = await planRows(); return r && r[0] && r[0].title === 'This plan is in a newer format' && /^format 2; this version reads 1$/.test(r[0].description); }, 15000, 300),
      'a plan in a newer format gets a row above its rows naming its format and the one this version reads', await planRows());
    fs.writeFileSync(path.join(profile.plans, 'asks-new.json'), '{ "nodes": [ { "title": ');
    check(!!await until(async () => { const r = await planRows(); return r && r.length === 1 && r[0].title === 'This work plan could not be read'; }, 20000, 500),
      'and a plan that still does not parse after the time a write may take is shown as unreadable', await planRows());
    QPLANS();
  });

  await step('plan-no-conversation', async () => {
    needs('plan-follows-tab');
    await src('return src.openNew();');
    await showPlanView();
    const shown = await until(async () => { const r = await planRows(); const m = await welcome('agentTower.workPlan'); return (!r || !r.length) && m && m; }, 15000, 300);
    check(shown === 'No work plan for the conversation in front.', 'a tab of the agent with no conversation yet shows the view\'s welcome text and no rows', { rows: await planRows(), welcome: await welcome('agentTower.workPlan') });
    await look('plan-no-conversation', { expect: 'A tab New conversation in front; the Work plan view has no rows and says No work plan for the conversation in front.' },
      page.locator('#workbench\\.parts\\.sidebar'));
    await src('return src.close("");');
    await openNotes();
  });

  await step('several-agents', async () => {
    /* The answer steps leave the question of "Asked about the release branch" in the Answer view; the list here leaves
       that conversation out. */
    needs('answer-sent');
    await conversations(DOTS.slice(0, 5).map(([id, title, state, activity, unseen]) => conv(id, title, state, activity, unseen)));
    await src('return src.addOther(arg);', [conv('cc-1', 'A Claude Code conversation', 'working', 'working'), conv('cc-2', 'Claude Code, stopped', 'idle', 'stopped')]);
    await showConversations();
    const drawn = await until(async () => {
      const r = await convRows() || [];
      const ours = r.filter((x) => DOTS.slice(0, 5).some(([, t]) => t === x.title) || /Claude Code/.test(x.title));
      return ours.length === 7 && ours.every((x) => /conversation-icons/.test(x.image)) && ours;
    }, 20000, 500);
    check(!!drawn, 'with two agents registered, every conversation\'s row is drawn with its agent\'s logo', drawn || await convRows());
    const cc = await convRow('A Claude Code conversation');
    check(!!cc && /\nClaude Code\n/.test(cc.aria), 'and its tooltip names the agent', cc);
    /* Its plan still asks the question. */
    const kept = answer && await until(async () => { const s = await answerSays(answer).catch(() => null); return s && s.question === Q1 && s; }, 5000, 300);
    check(!!kept && kept.box && !/no longer asking/.test(kept.status),
      'a question whose conversation left the list can still be answered while its plan row asks it', kept);
    await look('several-agents', { expect: 'The Conversations view lists seven conversations, each with a small logo instead of a plain dot: a blue square with a white plus for the five Codex ones, an orange circle with a white star for the two Claude Code ones. The logos of running conversations carry a green dot at the top right (a hollow green ring on Only background work left and on Background work, reply not read), At a permission prompt carries a red one, and Claude Code, stopped has the logo alone.' },
      pane('agentTower.conversations'));
    await src('return src.removeOther();');
    check(!!await until(async () => { const r = await convRow('Running a turn'); return r && r.icon === 'codicon-circle-filled' && !/conversation-icons/.test(r.image); }, 15000, 300),
      'and once only one agent is left, the rows have their plain dots again', await convRow('Running a turn'));
  });

  /* ── notifications and the count ── */
  let canFocus = false;
  const settle = () => sleep(2500);
  const startWorking = async (list) => { await conversations(list); await settle(); };
  const NWAIT = 'Waits for permission', NFIN = 'Finished a turn', NENV = 'Envelope only', NQUEUE = 'Followed by a queued message', NFRONT = 'In front';
  const NHELD = 'Holds a message back', NTIMER = 'Turn started by a timer';
  /* Adds one conversation to the stand-in's list or takes one out, keeping the rest. */
  const addConv = async (c) => { await conversations([...await src('return src.conversations();'), c]); await settle(); };
  const dropConv = async (id) => { await conversations((await src('return src.conversations();')).filter((c) => c.sessionId !== id)); await settle(); };
  let base = [];
  await step('notify-waiting', async () => {
    /* The request limit's notice comes up on the first start; the request-limit step answers it. */
    needs('request-limit');
    await openNotes();
    await clearToasts();
    base = [conv('n-wait', NWAIT, 'working', 'working'), conv('n-fin', NFIN, 'working', 'working'), conv('n-env', NENV, 'idle', 'stopped'),
      conv('n-queue', NQUEUE, 'working', 'working'), conv('n-front', NFRONT, 'working', 'working')];
    await startWorking(base);
    canFocus = await focused();
    const before = await bell();
    await patch('n-wait', { state: 'prompt', activity: 'waiting' });
    const counted = await until(async () => (await bell()) === before + 1, 10000, 300);
    check(!!counted, 'a conversation that starts to wait adds one to the count in the status bar', { before, now: await bell() });
    const tip = await entry('conversations');
    check(!!tip && tip.label.includes('Waiting for you to approve something or answer') && tip.label.includes(NWAIT) && !tip.warning,
      'its hover lists it under Waiting for you to approve something or answer, and the entry has no warning background', tip);
    if (!canFocus) {
      check(await noToast(NWAIT, 6000), `with no window focused (this ${process.platform} runner gave the window none), no notification is shown`);
      return;
    }
    const t = await toastWith(`"${NWAIT}" is waiting for you.`, 10000);
    check(!!t && sameList(t.buttons, ['Open', 'Dismiss']), 'the focused window shows a notification that it is waiting for you, with Open and Dismiss', t || await toasts());
    await look('notify-waiting', { toasts: true, expect: 'A notification at the bottom right with the buttons Open and Dismiss, reading "Waits for permission" is waiting for you. In the status bar, N conversations need you, with no yellow or red behind it, its icon and words in blue.' },
      toastLoc(`"${NWAIT}" is waiting for you.`));
    await press(`"${NWAIT}" is waiting for you.`, 'Dismiss');
    check(await until(async () => !(await toasts()).some((x) => x.text.includes(NWAIT)), 5000, 200) && (await bell()) === before + 1,
      'Dismiss closes it, and the conversation is still counted', { bell: await bell(), toasts: await toasts() });
  });

  await step('notify-finished', async () => {
    needs('notify-waiting');
    /* A stop with an unread reply is announced only for a conversation some window shows (src/attention.js hushed), and a
       window does not announce one it shows itself (tell): shown in no window, it gets no notification; shown in another
       window, this one announces it. That other window is a stand-in's attention file reporting it shown there. */
    await patch('n-fin', { state: 'unread', activity: 'stopped', unseen: true });
    check(await noToast(NFIN, 9000), 'a conversation no window shows that stops with a reply not read is not announced');
    await patch('n-fin', { state: 'working', activity: 'working', unseen: false });
    const elsewhere = path.join(profile.shared, 'attention', `${Date.now().toString(36)}-0e0e0e0e.json`);
    const shownThere = (stopped) => {
      fs.mkdirSync(path.dirname(elsewhere), { recursive: true });
      fs.writeFileSync(elsewhere, JSON.stringify({ format: 1, at: Date.now(), front: [], settled: [], needs: [], quiet: [],
        items: [{ sourceId: 'codex', sessionId: 'n-fin', title: NFIN, state: stopped ? 'unread' : 'working', activity: stopped ? 'stopped' : 'working',
          unseen: stopped, here: true, lastActiveAt: Date.now() }] }));
    };
    try {
      shownThere(false);
      await settle();
      const before = await bell();
      const at = Date.now();
      await patch('n-fin', { state: 'unread', activity: 'stopped', unseen: true });
      shownThere(true);
      if (canFocus) {
        check(await noToast(NFIN, 3500), 'a conversation shown in another window that stops with a reply not read is not announced at once');
        const t = await toastWith(`"${NFIN}" finished.`, 12000);
        check(!!t && sameList(t.buttons, ['Open', 'Dismiss']), `but once it has stayed stopped for five seconds, the notification says it finished (after ${Math.round((Date.now() - at) / 1000)} s), with Open and Dismiss`, t || await toasts());
        await look('notify-finished', { toasts: true, expect: 'A notification: "Finished a turn" finished., with Open and Dismiss. The status bar entry counts no more than before.' }, toastLoc(`"${NFIN}" finished.`));
      } else check(await noToast(NFIN, 9000), 'with no window focused, a conversation that stops is not announced');
      await settle();
      check((await bell()) === before, 'and the status bar does not count it, since its notification covers it', { before, now: await bell() });
    } finally {
      fs.rmSync(elsewhere, { force: true });
    }
  });

  await step('notify-open', async () => {
    needs('notify-finished');
    const before = await bell();
    if (canFocus && (await toasts()).some((x) => x.text.includes(`"${NFIN}" finished.`))) {
      await viaUi('agentTower.openAttention', () => press(`"${NFIN}" finished.`, 'Open'));
    } else {
      if (canFocus) note('the notification had left the screen before Open was clicked, so Open a Conversation That Needs You was run directly');
      await exec('agentTower.openAttention', 'codex', 'n-fin');
    }
    check(!!await frontIs(NFIN), 'Open brings the conversation\'s tab to the front', await frontTab());
    await settle();
    check((await bell()) === before, 'and the status bar count does not change', { before, now: await bell() });
    await openNotes();
  });

  await step('notify-envelope-only', async () => {
    needs('notify-waiting');
    const before = await bell();
    await patch('n-env', { unseen: true });
    check(await noToast(NENV, 9000), 'a conversation that had already stopped and only gains a bell is not announced');
    check((await bell()) === before, 'nor counted in the status bar', { before, now: await bell() });
  });

  await step('notify-queued', async () => {
    needs('notify-waiting');
    const before = await bell();
    await patch('n-queue', { state: 'unread', activity: 'stopped', unseen: true });
    await sleep(1500);
    await patch('n-queue', { state: 'working', activity: 'working' });
    check(await noToast(NQUEUE, 9000), 'a conversation that stops and starts working again within five seconds, as it does with a queued message, is not announced');
    check((await bell()) === before, 'and, working again, is not counted', { before, now: await bell() });
  });

  await step('notify-held', async () => {
    needs('notify-waiting');
    await clearToasts();
    await addConv(conv('n-held', NHELD, 'working', 'working'));
    const before = await bell();
    await patch('n-held', { state: 'prompt', activity: 'waiting', waitingFor: { kind: 'heldMessage' } });
    check(!!await until(async () => (await bell()) === before + 1, 10000, 300),
      'a conversation holding back another conversation\'s message for the user to review is counted as waiting', { before, now: await bell() });
    const said = `"${NHELD}" has a message from another conversation for you to review.`;
    if (!canFocus) check(await noToast(NHELD, 6000), `with no window focused (this ${process.platform} runner gave the window none), no notification is shown`);
    else {
      const t = await toastWith(said, 10000);
      check(!!t && sameList(t.buttons, ['Open', 'Dismiss']), 'its notification says it has a message from another conversation to review, with Open and Dismiss', t || await toasts());
      await look('notify-held', { toasts: true, expect: `A notification at the bottom right with the buttons Open and Dismiss, reading ${said}` }, toastLoc(said));
      await press(said, 'Dismiss');
    }
    await dropConv('n-held');
  });

  /* Turns end one after another with the same question in the plan unanswered, as they do for a conversation a timer
     runs. */
  const NPLAN = 'Asks in its plan', QPLAN = 'Run the long benchmark tonight or tomorrow?', QNEWER = 'Keep the old numbers in the report?';
  await step('notify-plan-question', async () => {
    needs('notify-waiting');
    await clearToasts();
    const row = (question, at) => ({ title: question, state: 'waiting', waitingOn: 'user', question, asked: iso(at), since: iso(at) });
    const first = row(QPLAN, Date.now() - 60e3);
    writePlan('n-plan', { nodes: [first] });
    await addConv(conv('n-plan', NPLAN, 'working', 'working'));
    const turn = async () => { await patch('n-plan', { state: 'working', activity: 'working' }); await settle(); await patch('n-plan', { state: 'idle', activity: 'stopped', lastActiveAt: Date.now() }); };
    const said = `"${NPLAN}" has a question for you in its plan: ${QPLAN}`;
    await patch('n-plan', { state: 'idle', activity: 'stopped', lastActiveAt: Date.now() });
    if (!canFocus) {
      check(await noToast(NPLAN, 6000), `with no window focused (this ${process.platform} runner gave the window none), no notification is shown`);
      await dropConv('n-plan');
      return;
    }
    const t = await toastWith(said, 10000);
    check(!!t && sameList(t.buttons, ['Open', 'Dismiss']), 'the notification quotes the question and has Open and Dismiss', t || await toasts());
    await look('notify-plan-question', { toasts: true, expect: `A notification at the bottom right with the buttons Open and Dismiss, reading ${said}` }, toastLoc(said));
    await press(said, 'Dismiss');
    await turn();
    await turn();
    check(await noToast(NPLAN, 9000), 'after two more turns on the same question, nothing more is announced');
    writePlan('n-plan', { nodes: [first, row(QNEWER, Date.now())] });
    await turn();
    const newer = `"${NPLAN}" has a question for you in its plan: ${QNEWER}`;
    check(!!await toastWith(newer, 10000), 'a newer question in the plan is announced', await toasts());
    await press(newer, 'Dismiss').catch(() => {});
    await dropConv('n-plan');
  });

  await step('notify-not-user-turn', async () => {
    needs('notify-waiting');
    await addConv(conv('n-timer', NTIMER, 'working', 'working', false, { lastTurnByUser: false }));
    const before = await bell();
    await patch('n-timer', { state: 'unread', activity: 'stopped', unseen: true });
    check(await noToast(NTIMER, 9000), 'a reply left unread by a timer\'s turn, in which the user wrote nothing, is not announced');
    check((await bell()) === before, 'nor counted in the status bar', { before, now: await bell() });
    await patch('n-timer', { state: 'working', activity: 'working', unseen: false });
    await settle();
    await patch('n-timer', { state: 'prompt', activity: 'waiting' });
    const asks = `"${NTIMER}" is waiting for you.`;
    if (canFocus) {
      check(!!await toastWith(asks, 10000), 'when a timer\'s turn stops to wait for the user, the wait is announced', await toasts());
      await press(asks, 'Dismiss');
    } else check(await noToast(NTIMER, 6000), `with no window focused (this ${process.platform} runner gave the window none), no notification is shown`);
    await dropConv('n-timer');
  });

  await step('notify-front', async () => {
    needs('notify-waiting');
    await openConv('n-front');
    await frontIs(NFRONT);
    await settle();
    const before = await bell();
    await patch('n-front', { state: 'prompt', activity: 'waiting' });
    check(await noToast(NFRONT, 6000), 'the conversation in front of the focused window starting to wait is not announced');
    check((await bell()) === before + 1, 'but it is counted, as its red dot in the session list is', { before, now: await bell() });
    await patch('n-front', { state: 'working', activity: 'working' });
    await settle();
    check((await bell()) === before, 'and leaves the count once it works again', { before, now: await bell() });
    await patch('n-front', { state: 'unread', activity: 'stopped', unseen: true });
    check(await noToast(NFRONT, 9000), 'nor is it announced when it then stops with a reply');
    check((await bell()) === before, 'which is not counted either while it is in front', { before, now: await bell() });
    await openNotes();
    await settle();
    check((await bell()) === before, 'and once another tab is in front it is still not counted', { before, now: await bell() });
    check(await noToast(NFRONT, 4000), 'but not announced after the fact');
    await look('attention-count', { expect: 'The status bar at the bottom right has N conversations need you, its icon and words in blue with no background behind it; there is no separate bell entry of Agent Tower, and no notification is on screen.' },
      page.locator('#workbench\\.parts\\.statusbar'));
  });

  await step('attention-count', async () => {
    needs('notify-waiting');
    const before = await bell();
    await openConv('n-wait');
    await settle();
    check((await bell()) === before, 'bringing a waiting conversation to the front leaves it in the count', { before, now: await bell() });
    await patch('n-wait', { state: 'working', activity: 'working' });
    await openNotes();
    check(!!await until(async () => (await bell()) === before - 1, 10000, 300), 'and once it is no longer waiting it leaves it', { before, now: await bell() });
  });

  await step('notify-several', async () => {
    needs('notify-waiting');
    await clearToasts();
    await startWorking([...base.map((c) => Object.assign({}, c, { state: 'idle', activity: 'stopped', unseen: false })),
      conv('n-a', 'First of two', 'working', 'working'), conv('n-b', 'Second of two', 'working', 'working')]);
    await patch('n-a', { state: 'prompt', activity: 'waiting' });
    await patch('n-b', { state: 'prompt', activity: 'waiting' });
    const FIRST = '"First of two" is waiting for you.', SECOND = '"Second of two" is waiting for you.';
    if (!canFocus) { check(await noToast('of two', 6000), 'with no window focused, two conversations starting to wait are not announced'); return; }
    const a = await toastWith(FIRST, 10000), b = await toastWith(SECOND, 5000);
    const both = (await toasts()).filter((x) => /of two/.test(x.text));
    check(!!a && !!b && sameList(a.buttons, ['Open', 'Dismiss']) && sameList(b.buttons, ['Open', 'Dismiss']) && both.length === 2,
      'two conversations that start to wait together get one notification each, with Open and Dismiss, and nothing else is shown about them', both);
    /* A notification slides up into place; its box is taken once both have arrived (VS Code's notification-fade-in-done),
       or as they stand after 5 seconds. */
    const boxOf = (settled) => page.evaluate((settled) => {
      const ts = [...document.querySelectorAll('.notification-toast')].filter((e) => e.offsetParent !== null && /of two/.test(e.innerText));
      if (!ts.length || (settled && ts.some((e) => !e.classList.contains('notification-fade-in-done')))) return null;
      const rs = ts.map((e) => e.getBoundingClientRect());
      const x = Math.min(...rs.map((r) => r.left)), y = Math.min(...rs.map((r) => r.top));
      return { x, y, width: Math.max(...rs.map((r) => r.right)) - x, height: Math.max(...rs.map((r) => r.bottom)) - y };
    }, settled);
    const area = await until(() => boxOf(true), 5000, 100) || await boxOf(false);
    await look('notify-several', { toasts: true, expect: 'Two notifications at the bottom right, one above the other in either order: "First of two" is waiting for you. and "Second of two" is waiting for you., each with the buttons Open and Dismiss, and no other notification about either.' },
      area);
    await viaUi('agentTower.openAttention', () => press(SECOND, 'Open'));
    check(!!await frontIs('Second of two'), 'Open on the notification about the second brings the second to the front', await frontTab());
    if ((await toasts()).some((x) => x.text.includes(FIRST))) {
      await viaUi('agentTower.openAttention', () => press(FIRST, 'Open'));
      check(!!await frontIs('First of two'), 'and Open on the one about the first, still on screen, brings the first to the front', await frontTab());
    } else note('the notification about the first had left the screen before its Open was clicked');
    await openNotes();
  });

  await step('attention-list', async () => {
    needs('notify-waiting');
    await startWorking([conv('n-a', 'First of two', 'prompt', 'waiting'), conv('n-fin2', 'Stopped while you were away', 'unread', 'stopped', true)]);
    await clearToasts();
    await start('agentTower.showAttention');
    const rows = await pickRows();
    check(!!rows && rows.some((r) => /First of two.*waiting for you/.test(r.text)) && rows.some((r) => /Stopped while you were away.*finished/.test(r.text)),
      'Show the Conversations That Need You lists the conversations waiting for you and those that finished with a reply not read', rows);
    const heading = await page.evaluate(() => { const i = document.querySelector('.quick-input-widget .quick-input-box input'); return i ? i.getAttribute('placeholder') || '' : ''; });
    check(heading === 'Conversations waiting for you or with an unread reply', 'and its heading says it holds both kinds', heading);
    await look('attention-list', { toasts: true, expect: 'A list at the top of the window headed Conversations waiting for you or with an unread reply, with First of two (waiting for you) and Stopped while you were away (finished), each with the folder under it.' },
      page.locator('.quick-input-widget'));
    await pick('Stopped while you were away');
    check(!!await frontIs('Stopped while you were away'), 'picking one brings it to the front', await frontTab());
    await openNotes();
    await startWorking([conv('quiet', 'Nothing to see', 'idle', 'stopped')]);
    await clearToasts();
    await exec('agentTower.showAttention');
    check(!!await toastWith('No conversation needs you now.', 10000), 'with nothing counted, Show the Conversations That Need You says so', await toasts());
    check((await bell()) === 0, 'and the status bar counts none', await entry('conversations'));
    await clearToasts();
  });

  await step('notify-settings', async () => {
    needs('notify-waiting');
    await openNotes();
    await startWorking([conv('s-wait', 'Waits with waiting off', 'working', 'working'), conv('s-fin', 'Finishes with finished off', 'working', 'working'),
      conv('s-all', 'Waits with notifications off', 'working', 'working')]);
    await setting('agentTower.notifications.waiting', false);
    await patch('s-wait', { state: 'prompt', activity: 'waiting' });
    check(await noToast('Waits with waiting off', 6000), 'with agentTower.notifications.waiting off, a conversation starting to wait is not announced');
    check((await bell()) === 1, 'but the status bar still counts it', await bell());
    await setting('agentTower.notifications.waiting', true);
    await setting('agentTower.notifications.finished', false);
    await patch('s-fin', { state: 'unread', activity: 'stopped', unseen: true });
    check(await noToast('Finishes with finished off', 10000), 'with agentTower.notifications.finished off, a conversation stopping with a reply is not announced');
    check((await bell()) === 1, 'and the status bar does not count it, as it leaves an unread reply to its notification', await bell());
    await setting('agentTower.notifications.finished', true);
    if (canFocus) {
      await patch('s-wait', { state: 'working', activity: 'working' });
      await settle();
      await patch('s-wait', { state: 'prompt', activity: 'waiting' });
      check(!!await toastWith('"Waits with waiting off" is waiting for you.', 10000), 'turned back on, the next wait is announced again', await toasts());
    }
    await clearToasts();
    await setting('agentTower.notifications.enabled', false);
    await settle();
    check((await bell()) === 1, 'with agentTower.notifications.enabled off, the status bar still counts the conversation waiting, as the session list does', await entry('conversations'));
    await patch('s-all', { state: 'prompt', activity: 'waiting' });
    check(await noToast('Waits with notifications off', 6000), 'and a conversation starting to wait is not announced');
    check(!!await until(async () => (await bell()) === 2, 10000, 300), 'but it is counted', await bell());
    await look('notify-settings', { expect: 'The Conversations entry of Agent Tower in the status bar reads 2 conversations need you, its icon and words in blue with no background behind it, as while any conversation needs you, and no notification is on screen.' },
      page.locator('#workbench\\.parts\\.statusbar'));
    await setting('agentTower.notifications.enabled', true);
    await settle();
    check((await bell()) === 2, 'turned back on, the count is the same two', await bell());
    await startWorking([conv('quiet', 'Nothing to see', 'idle', 'stopped')]);
    await clearToasts();
  });

  /* ── the token mode ── */
  const tip = async () => { await clearToasts(); return hoverText(entryLoc('tokenMode')); };
  const tipFor = (mode, on, off) => [`Token mode: ${mode}`, `Adds to the agent's context: ${on.length ? on.join(', ') : 'nothing'}`,
    ...(off.length ? [`Left out: ${off.join(', ')}`] : []), 'Text shown only in VS Code costs no tokens.', 'Click to choose another mode.'].join('\n');
  const tipIs = async (want) => until(async () => { const t = await tip(); await unhover(); return t.replace(/\r/g, '') === want && t; }, 10000, 500);

  await step('token-mode-entry', async () => {
    const e = await until(() => entry('tokenMode'), 10000, 300);
    check(!!e && e.text === 'All', 'the token mode entry in the status bar shows the mode\'s short name', e);
    const want = tipFor('All features', [...ALL_FEATURES, ...PLUGIN_NOTES, SEARCH_AUTO], []);
    const t = await tip();
    check(t.replace(/\r/g, '') === want, 'its hover says what the mode adds to the agent\'s context', { got: t, want });
    await look('token-mode-hover', { pointer: true, toasts: true, expect: `A hover box over the token mode entry All at the bottom right: Token mode: All features, then Adds to the agent's context: ${[...ALL_FEATURES, ...PLUGIN_NOTES, SEARCH_AUTO].join(', ')}, then Text shown only in VS Code costs no tokens. and Click to choose another mode.` },
      page.locator('.monaco-hover, .workbench-hover').first());
    await unhover();
  });

  await step('token-mode-switch', async () => {
    await clearToasts();
    await viaUi('agentTower.chooseTokenMode', () => entryLoc('tokenMode').click());
    const rows = await pickRows();
    check(!!rows && sameList(rows.map((r) => r.label), ['Interface features', 'Essential features', 'All features', 'Custom'])
      && /no tokens/.test(rows[0].text) && /current/.test(rows[2].text), 'a click on it lists the four modes, Interface saying it costs no tokens and All marked current', rows);
    const cut = await page.evaluate(() => [...document.querySelectorAll('.quick-input-widget .quick-input-list .monaco-list-row')]
      .filter((r) => [...r.querySelectorAll('*')].some((e) => getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1))
      .map((r) => r.innerText.replace(/\s+/g, ' ').trim()));
    check(!cut.length, 'each mode\'s line saying what it adds fits in the list, none cut short', cut);
    /* VS Code cuts the box's placeholder at its edge with no ellipsis: its words, in the box's font, fit its width. */
    const room = await page.evaluate(() => {
      const i = document.querySelector('.quick-input-widget .quick-input-box input');
      if (!i) return null;
      const c = getComputedStyle(i), x = document.createElement('canvas').getContext('2d');
      x.font = c.font;
      return { text: i.placeholder, need: Math.ceil(x.measureText(i.placeholder).width), have: Math.floor(i.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight)) };
    });
    check(!!room && !!room.text && room.need <= room.have, 'the words in the list\'s box fit it whole', room);
    await look('token-mode-list', { toasts: true, expect: 'A list at the top of the window titled Token mode with Interface features (no tokens), Essential features, All features (default, with a tick and current) and Custom, each with a line under it saying what it adds. No line ends in an ellipsis. The box at the top of the list reads, in grey, a whole sentence ending in the agent\'s context, not cut off at its right edge.' },
      page.locator('.quick-input-widget'));
    await pick('Interface features');
    check(!!await until(async () => (await userValue('agentTower.tokenMode')) === 'interface', 5000, 200), 'picking Interface features sets the mode');
    check(!!await until(async () => { const e = await entry('tokenMode'); return e && e.text === 'Interface'; }, 5000, 200), 'and the entry says Interface', await entry('tokenMode'));
    check(!!await tipIs(tipFor('Interface features', [], [...ALL_FEATURES, ...PLUGIN_NOTES, 'skill search'])), 'and its hover says it adds nothing and lists every feature under Left out', await tip());
    await unhover();
    await clearToasts();
    await viaUi('agentTower.chooseTokenMode', () => entryLoc('tokenMode').click());
    await pickRows();
    await pick('Essential features');
    check(!!await until(async () => { const e = await entry('tokenMode'); return e && e.text === 'Essential'; }, 5000, 200), 'choosing Essential features the same way shows Essential', await entry('tokenMode'));
    check(!!await tipIs(tipFor('Essential features', [...ALL_FEATURES.slice(0, 2), ...PLUGIN_NOTES, SEARCH_AUTO], ALL_FEATURES.slice(2))), 'with the work plan, the time-zone note, the plugin\'s notes and skill search only', await tip());
    await unhover();
    await setting('agentTower.tokenMode', 'all');
    check(!!await until(async () => { const e = await entry('tokenMode'); return e && e.text === 'All'; }, 5000, 200), 'and the entry follows the setting changed by hand back to All', await entry('tokenMode'));
  });

  await step('token-mode-custom', async () => {
    try {
      await clearToasts();
    await viaUi('agentTower.chooseTokenMode', () => entryLoc('tokenMode').click());
      await pickRows();
      await pick('Custom');
      check(!!await until(async () => (await userValue('agentTower.tokenMode')) === 'custom', 5000, 200), 'picking Custom sets the mode');
      const settings = await until(async () => {
        const x = await page.evaluate(() => {
          const ed = document.querySelector('.settings-editor');
          if (!ed || !ed.offsetParent) return null;
          const q = ed.querySelector('.settings-header .suggest-input-container .view-lines');
          const count = ed.querySelector('.settings-count-widget');
          return { query: q ? q.innerText.replace(/\u00a0/g, ' ').trim() : '', found: count ? count.innerText.trim() : '' };
        });
        return x && x.found === `${CHAT_SWITCHES.length} Settings Found` && x;
      }, 20000, 500);
      check(!!settings && settings.query === `@id:${CHAT_SWITCHES.join(',')}`,
        `and opens the Settings editor on the ${CHAT_SWITCHES.length} feature settings of the chat pages`, settings || await page.evaluate(() => !!document.querySelector('.settings-editor')));
      await look('token-mode-custom', { expect: `The Settings editor in front (it may open as a box over the window), its search box holding @id: followed by agentTower.chat setting ids (the end of the box may cut the last of them off), ${CHAT_SWITCHES.length} Settings Found, and below it settings of Agent Tower's chat pages, each a ticked checkbox: the conversation brief, the work plan, a time-zone setting for each of Claude Code, Codex and OpenCode, the wake-ups and detached-command notices of Codex and of OpenCode, Claude Code's notices about background work, and the one that lets conversations register the files, folders and worktrees they make, in the Settings editor's order; in a short window the last of them are below the picture.` });
      /* The Settings editor opens either as an editor or as a box over the window; either way, hovering the status bar
         does nothing until it closes. Escape closes the box. An editor stays open, and is closed as the active editor
         only while it still shows. */
      await page.keyboard.press('Escape');
      if (await page.evaluate(() => { const ed = document.querySelector('.settings-editor'); return !!ed && !!ed.offsetParent; })) await exec('workbench.action.closeActiveEditor');
      await openNotes();
      check(!!await tipIs(tipFor('Custom', [...ALL_FEATURES, ...PLUGIN_NOTES, SEARCH_AUTO], [])), 'in Custom, with every feature setting at its default, the hover lists every feature', await tip());
      /* Codex's wake-ups off and OpenCode's on: the hover names the agent of each (src/token-choice.js). */
      await setting('agentTower.chat.codex.wakeUps', false);
      const ocOnly = ALL_FEATURES.map((f) => (f === 'wake-ups' ? 'wake-ups (Agent Tower for OpenCode)' : f));
      check(!!await tipIs(tipFor('Custom', [...ocOnly, ...PLUGIN_NOTES, SEARCH_AUTO], ['wake-ups (Agent Tower for Codex)'])),
        'and a feature turned off there for one agent is left out for that agent and kept for the other', await tip());
      await unhover();
    } finally {
      await setting('agentTower.chat.codex.wakeUps', undefined);
      await setting('agentTower.tokenMode', undefined);
    }
    check(!!await until(async () => { const e = await entry('tokenMode'); return e && e.text === 'All'; }, 5000, 200), 'with the setting removed the mode is All, the default', await entry('tokenMode'));
    await openNotes();
  });

  /* ── the view settings and Show Status ── */
  await step('view-settings', async () => {
    await startWorking([conv('run', 'Running a turn', 'working', 'working'), conv('s-wait', 'Still waits', 'prompt', 'waiting')]);
    await setting('agentTower.workPlanView', false);
    const gone = await until(async () => !await page.evaluate((re) => [...document.querySelectorAll('.activitybar .action-item .action-label')].some((a) => new RegExp(re).test(a.getAttribute('aria-label') || '')), PLAN_ENTRY), 10000, 300);
    check(!!gone, 'with agentTower.workPlanView off, the Work plan view goes, and with it the Agent Tower side bar');
    await setting('agentTower.workPlanView', true);
    await showPlanView();
    check(!!await until(async () => !!await planRows() || !!await welcome('agentTower.workPlan'), 10000, 300), 'turned back on, it is there again');
    await setting('agentTower.conversationsView', false);
    const off = await until(async () => {
      const tabs = await page.evaluate(() => [...document.querySelectorAll('.part.panel .composite-bar .action-label')].map((a) => (a.getAttribute('aria-label') || a.innerText || '').trim()));
      return !tabs.some((t) => /^Conversations/.test(t)) && tabs;
    }, 10000, 300);
    check(!!off, 'with agentTower.conversationsView off, the Conversations and Answer views go', off);
    check((await bell()) === 1, 'while the status bar entry still counts the conversation waiting', await entry('conversations'));
    await look('view-settings-off', { expect: 'No Conversations tab in the panel; the status bar has 1 conversation needs you, its icon and words in blue with no background behind it, and the token mode entry All.' },
      page.locator('#workbench\\.parts\\.statusbar'));
    await setting('agentTower.conversationsView', true);
    await showConversations();
    check(!!await until(async () => !!await convRows() && !!await entry('conversations'), 10000, 300), 'turned back on, the Conversations view and its status bar entry are back');
    await sleep(2000);
    const missingCsp = walk(path.join(profile.user, 'logs')).filter((f) => /exthost\.log$/.test(f) && fs.statSync(f).mtimeMs > launchedAt)
      .flatMap((f) => fs.readFileSync(f, 'utf8').split('\n')).filter((l) => /xnervwang\.agent-tower created a webview without a content security policy/.test(l));
    check(!missingCsp.length, 'and VS Code reports no missing content security policy for the Answer view it builds again', missingCsp);
    await startWorking([conv('quiet', 'Nothing to see', 'idle', 'stopped')]);
  });

  /* ── the session list ── */
  const slFrame = () => until(async () => {
    for (const f of page.frames()) { try { if (await f.evaluate(() => !!document.querySelector('.sl-root .sl-new'))) return f; } catch (_) { /* not that frame */ } }
    return null;
  }, 20000, 300);
  let sl = null;
  /* Shows the session list's container and finds its page; `view` is the view's id, under that name because the feature
     list check looks for it. */
  const showSessions = async (view) => {
    await exec('workbench.view.extension.agentTowerSessions');
    await sleep(500);
    sl = await slFrame();
    if (!sl) throw new Error(`the page of ${view} did not load`);
    return sl;
  };
  const slRows = () => sl.evaluate(() => [...document.querySelectorAll('.sl-row')].map((r) => ({ title: r.querySelector('.sl-title').textContent,
    section: r.closest('.sl-section').dataset.key, label: r.closest('.sl-section').querySelector('.sl-head-label').textContent, dot: r.dataset.dot,
    stripe: r.dataset.stripe, dim: r.classList.contains('sl-elsewhere'), shown: !!r.offsetParent && !r.closest('.sl-hidden'),
    pinned: !r.querySelector('.sl-pinned').classList.contains('sl-hidden'), color: r.querySelector('.sl-title').style.color, indent: r.style.paddingLeft,
    marks: [...r.querySelectorAll('.sl-marks, .sl-procs')].map((x) => x.textContent).join(' ') })));
  /* For each row of an open section: whether each badge is whole on the row's line, left out (wrapped below the line,
     out of view) or cut; whether the count of processes is whole; whether the first mark left out is one that would
     not fit beside the title at its narrowest; and the room left unused at the end of the line, after the title and
     the marks on it. */
  const slMarkStates = () => sl.evaluate(() => [...document.querySelectorAll('.sl-section.sl-open:not([data-key="closed"]) .sl-row')].filter((r) => r.offsetParent).map((r) => {
    const line = r.querySelector('.sl-name').getBoundingClientRect(), t = r.querySelector('.sl-title'), tb = t.getBoundingClientRect();
    const state = (m) => {
      const b = m.getBoundingClientRect();
      if (b.top >= line.bottom - 0.5 || b.bottom <= line.top + 0.5 || b.left >= line.right - 0.5 || b.right <= line.left + 0.5) return 'out';
      const inside = b.top >= line.top - 0.5 && b.bottom <= line.bottom + 0.5 && b.left >= line.left - 0.5 && b.right <= line.right + 0.5;
      return inside && m.scrollWidth <= m.clientWidth + 1 ? 'whole' : 'cut';
    };
    const outer = (m) => m.getBoundingClientRect().width + parseFloat(getComputedStyle(m).marginLeft);
    const marks = [...r.querySelectorAll('.sl-marks > *')].map((m) => ({ m, s: state(m) }));
    const on = marks.filter((x) => x.s !== 'out'), out = marks.find((x) => x.s === 'out');
    const min = parseFloat(getComputedStyle(t).minWidth), text = t.querySelector('.sl-title-main') || t;
    const p = r.querySelector('.sl-procs:not(.sl-hidden)');
    return { title: t.textContent, badges: [...r.querySelectorAll('.sl-badge')].map((b) => [b.textContent, state(b)]),
      procs: p ? { text: p.textContent, whole: p.getBoundingClientRect().width > 0 && p.scrollWidth <= p.clientWidth + 1 } : null,
      titleCut: text.scrollWidth > text.clientWidth + 1, titleWidth: Math.round(tb.width), titleMin: Math.round(min),
      outFor: out ? line.width - min - on.reduce((n, x) => n + outer(x.m), 0) < outer(out.m) + 0.5 : null,
      unused: Math.round(line.right - Math.max(tb.right, ...on.map((x) => x.m.getBoundingClientRect().right))) };
  }));
  /* What is wrong in those states: a badge cut, a count of processes cut, a mark left out though it would have fitted,
     or a title cut short beside room left unused. */
  const slMarkFaults = (states) => states.filter((s) => s.badges.some((b) => b[1] === 'cut') || (s.procs && !s.procs.whole) || s.outFor === false
    || (s.titleCut && s.unused > 1));
  const slWait = (fn, ms = 15000) => until(async () => { const r = await slRows().catch(() => null); return r && fn(r) ? r : null; }, ms, 300);
  const slFind = (rows, title, section) => (rows || []).find((r) => r.title === title && (!section || r.section === section));
  const slRowLoc = (title, section) => sl.locator(section ? `.sl-section[data-key="${section}"] .sl-row` : '.sl-section:not([data-key="closed"]) .sl-row')
    .filter({ has: sl.locator('.sl-title', { hasText: new RegExp(`^${escapeRe(title)}$`) }) }).first();
  const slHead = (label) => sl.locator('.sl-head').filter({ has: sl.locator('.sl-head-label', { hasText: new RegExp(`^${escapeRe(label)}$`, 'i') }) }).first();
  const slOpen = async (label) => { const h = slHead(label); if (!await h.evaluate((e) => e.parentElement.classList.contains('sl-open'))) await h.click(); };
  /* A hover box of the list's page, and the :hover look of what is under the pointer, stay when the pointer leaves the
     page by a jump, as look() moves it off. Before a picture of the list the pointer rests where neither shows and any
     hover box up is taken down, so that it leaves from there: the corner of the list's top part where slAway() rests,
     while that is in view, else the list's scroll bar. Not the empty part under the rows: a full list has none, and the
     pointer would rest on its last row. True when it found such a place. */
  const slRest = async () => {
    const at = await sl.evaluate(() => {
      const root = document.getElementById('root'), top = document.querySelector('.sl-top');
      if (!root) return null;
      const r = root.getBoundingClientRect();
      const t = top && top.getBoundingClientRect();
      if (t && t.height > 0 && t.top >= r.top && t.top + 4 <= r.bottom) return { x: t.left + 2 - r.left, y: t.top + 2 - r.top };
      const bar = root.offsetWidth - root.clientWidth;
      return bar > 2 ? { x: r.width - bar / 2, y: Math.min(r.height, innerHeight) / 2 } : null;
    }).catch(() => null);
    const box = at && await sl.locator('#root').boundingBox().catch(() => null);
    if (!box) return false;
    await page.mouse.move(box.x + at.x, box.y + at.y, { steps: 4 });
    await sleep(800);
    return true;
  };
  /* Which of the section bands named `labels` and the rows titled `titles` are not wholly inside the list's view (a row
     of Recently closed does not count): [] when every one is, so that a picture shows the rows it is taken for. */
  const slHoverUp = () => sl.evaluate(() => { const h = document.querySelector('.sl-hover'); return !!h && !h.classList.contains('sl-hidden') && h.textContent; }).catch(() => false);
  const slOutOfView = (labels = [], titles = []) => sl.evaluate(([ls, ts]) => {
    const whole = (e) => { if (!e || !e.offsetParent) return false; const r = e.getBoundingClientRect(); return r.height > 0 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5; };
    const head = (l) => [...document.querySelectorAll('.sl-section:not(.sl-hidden) > .sl-head')]
      .find((h) => (h.querySelector('.sl-head-label') || {}).textContent.trim().toLowerCase() === l.toLowerCase());
    const row = (t) => [...document.querySelectorAll('.sl-section:not([data-key="closed"]) .sl-row')].find((r) => (r.querySelector('.sl-title') || {}).textContent === t);
    return [...ls.filter((l) => !whole(head(l))), ...ts.filter((t) => !whole(row(t)))];
  }, [labels, titles]).catch((e) => [String(e && e.message || e)]);
  /* Where the label of each section header in view starts, and whether the header has an icon besides its chevron. */
  const slLabelEdges = () => sl.evaluate(() => [...document.querySelectorAll('.sl-section:not(.sl-hidden) > .sl-head')].filter((h) => h.offsetParent)
    .map((h) => ({ key: h.parentElement.dataset.key, icon: h.querySelectorAll('svg.sl-icon').length > 1,
      left: Math.round(h.querySelector('.sl-head-label').getBoundingClientRect().left * 10) / 10 })));
  const inLine = (edges) => !!edges && edges.length > 1 && Math.max(...edges.map((e) => e.left)) - Math.min(...edges.map((e) => e.left)) <= 0.5;
  const slMenu = () => until(() => sl.evaluate(() => {
    const b = document.querySelector('.sl-ctx:not(.sl-ctx-sub)');
    return b ? [...b.querySelectorAll('.sl-ctx-item')].map((x) => x.textContent.replace('›', '').replace('✓', '').trim()) : null;
  }), 5000, 200);
  /* Escape closes only the innermost menu, and a submenu the pointer opened may be up too, so it is pressed until none
     is left. */
  const slClose = async () => { for (let i = 0; i < 4 && await sl.evaluate(() => !!document.querySelector('.sl-ctx')); i++) await page.keyboard.press('Escape'); };
  const slItem = (label, sub = false) => sl.locator(sub ? '.sl-ctx-sub .sl-ctx-item' : '.sl-ctx:not(.sl-ctx-sub) .sl-ctx-item').filter({ hasText: label }).first();
  /* The filter button's menu. slChoose() opens it unless it is open, then ticks or unticks each choice named: 'active',
     'needs', 'working', 'completed', 'open', 'closed' or 'pinned'. slChoices() reads each choice's count and tick while it
     is open. slUnfilter() unticks them all and closes it. slFilterCounts() gives the counts the menu shows with every
     agent shown, from the page's own filterCounts() over the rows drawn, without opening it. */
  const slChoose = async (...ks) => {
    if (!await sl.evaluate(() => !!document.querySelector('.sl-ctx-filter'))) await sl.locator('.sl-tools .sl-tool').click();
    for (const k of ks) await sl.locator(`.sl-ctx-filter [data-filter="${k}"]`).click();
  };
  const slChoices = () => until(() => sl.evaluate(() => {
    const items = [...document.querySelectorAll('.sl-ctx-filter [data-filter]')];
    return items.length ? Object.fromEntries(items.map((b) => [b.dataset.filter, { n: Number(b.querySelector('.sl-ctx-count').textContent), on: b.getAttribute('aria-checked') === 'true' }])) : null;
  }), 5000, 200);
  const slUnfilter = async () => {
    await slChoose();
    const on = Object.entries(await slChoices() || {}).filter(([, c]) => c.on).map(([k]) => k);
    if (on.length) await slChoose(...on);
    await slClose();
  };
  const slFilterCounts = () => sl.evaluate(() => filterCounts([...document.querySelectorAll('.sl-section:not([data-key="closed"]) .sl-row')].map((r) => r._row), () => true));
  /* A row's buttons show only while the pointer is on it. A row that moves to another layer moves even under the
     pointer, leaving it on another row with the buttons hidden, so the row is hovered again until they show. */
  const slAct = async (title, act, section) => {
    const r = slRowLoc(title, section), b = r.locator(`.sl-act[data-act="${act}"]`);
    for (let i = 0; i < 5; i++) {
      await r.hover();
      if (await b.waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)) break;
    }
    await b.click();
    await page.mouse.move(5, 5);
  };
  const slHover = () => sl.evaluate(() => { const h = document.querySelector('.sl-hover'); return h && !h.classList.contains('sl-hidden') ? h.textContent : ''; });
  /* Compares each solid dot's ring with what lies under the dot, top layer first: the row's own background, its
     section's and the list page's. Gives the rows where they differ (`off`), and in `lit` how many of the rows with a
     solid dot have a background of their own or from their section. */
  const slRings = () => sl.evaluate(() => {
    const colours = (css) => String(css || '').match(/(?:rgba?|color)\([^)]*\)/g) || [];
    const clear = (c) => c === 'rgba(0, 0, 0, 0)';
    let lit = 0;
    const off = [];
    for (const r of document.querySelectorAll('.sl-row')) {
      const dot = r.querySelector('.sl-dot.d-red, .sl-dot.d-green');
      if (!dot) continue;
      const ring = colours(getComputedStyle(dot).boxShadow);
      const under = [r, r.closest('.sl-section'), document.body].map((e) => getComputedStyle(e).backgroundColor);
      if (!clear(under[0]) || !clear(under[1])) lit++;
      if (JSON.stringify(ring) !== JSON.stringify(under)) off.push({ title: r.querySelector('.sl-title').textContent, ring, under });
    }
    return { lit, off };
  });
  const calls = (which) => src(which === 'codex' ? 'return src.state.calls;' : 'return src.otherState(arg).calls;', which);
  const sidebarBox = () => page.locator('#workbench\\.parts\\.sidebar');
  /* Parses a colour from getComputedStyle into [r, g, b, a], with r, g, b in 0-255. It reads rgb(), rgba() and
     color(srgb ...), which a color-mix() computes to; anything else gives null. */
  const rgbaOf = (css) => {
    let m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/.exec(css || '');
    if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
    m = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/.exec(css || '');
    return m ? [+m[1] * 255, +m[2] * 255, +m[3] * 255, m[4] === undefined ? 1 : +m[4]] : null;
  };
  const luminance = (c) => c.slice(0, 3).map((x) => { const v = x / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return Math.round((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) * 100) / 100; };
  const rgbOf = (c) => (c ? c.slice(0, 3).map(Math.round) : null);
  /* `fx` and `fy` place the point in `loc`'s box: a fraction of the box's width or height when below 1, a number of CSS
     pixels from its left or top edge otherwise. */
  const pixelOf = async (loc, fx = 0.5, fy = 0.5) => {
    const b = await loc.boundingBox().catch(() => null);
    if (!b) return null;
    const x = b.x + (fx < 1 ? b.width * fx : fx), y = b.y + (fy < 1 ? b.height * fy : fy);
    const png = await page.screenshot({ clip: { x: Math.floor(x), y: Math.floor(y), width: 1, height: 1 } }).catch(() => null);
    if (!png) return null;
    const img = pixels.decode(png);
    return [img.data[0], img.data[1], img.data[2]];
  };
  const slTheme = async (name) => { await theme(name); await showSessions('agentTower.sessions'); await sleep(800); };
  /* Puts the pointer on the blank top edge of the list's page, above the New bar: off the sections and every control.
     Moving it out of the page, to the window's corner for instance, would not do: the page is not told the pointer
     left, so its hover stays where it was. */
  const slAway = async () => { await sl.locator('.sl-top').hover({ position: { x: 2, y: 2 } }).catch(() => {}); await sleep(200); };
  /*
   * The two activity bar entries, Agent Tower - Conversations for the session list and Agent Tower for the Work plan, once
   * both are drawn. Null while either is missing or has no size yet.
   */
  const barEntries = () => page.evaluate(([sessionsRe, planRe]) => {
    const items = [...document.querySelectorAll('.activitybar .action-item')];
    const find = (re) => {
      const i = items.findIndex((x) => { const l = x.querySelector('.action-label'); return !!l && re.test(l.getAttribute('aria-label') || ''); });
      if (i < 0) return null;
      const r = items[i].getBoundingClientRect(), s = getComputedStyle(items[i].querySelector('.action-label'));
      return r.width > 0 && r.height > 0 ? { index: i, x: r.x, y: r.y, width: r.width, height: r.height, icon: `${s.maskImage || ''} ${s.webkitMaskImage || ''}` } : null;
    };
    const sessions = find(new RegExp(sessionsRe)), plan = find(new RegExp(planRe));
    return sessions && plan ? { sessions, plan } : null;
  }, [SESSIONS_ENTRY, PLAN_ENTRY]);
  const barShown = () => until(barEntries, 15000, 200);
  /* The four places that count the conversations needing the user: the status bar entry, the Conversations tab's badge in
     the panel, the session list's Needs input count in its filter menu (`chip`, read without opening the menu, see
     slFilterCounts) and its container's badge in the activity bar. */
  const needCounts = async () => {
    const badges = await page.evaluate((re) => {
      const tab = [...document.querySelectorAll('.part.panel .composite-bar .action-item')].find((x) => /Conversations/.test(x.innerText || x.getAttribute('aria-label') || ''));
      const bar = [...document.querySelectorAll('.activitybar .action-item')].find((x) => { const l = x.querySelector('.action-label'); return !!l && new RegExp(re).test(l.getAttribute('aria-label') || ''); });
      const n = (a) => { const b = a && a.querySelector('.badge-content'); return b && b.offsetParent ? Number(b.innerText.trim()) || 0 : 0; };
      return { tab: n(tab), bar: n(bar) };
    }, SESSIONS_ENTRY);
    const chip = sl ? await slFilterCounts().then((c) => c.needs).catch(() => -1) : -1;
    return { status: await bell(), tab: badges.tab, chip, bar: badges.bar };
  };
  const sameCount = (c) => !!c && c.status === c.chip && c.tab === c.chip && c.bar === c.chip;
  const barBox = (b) => {
    const top = Math.min(b.sessions.y, b.plan.y), bottom = Math.max(b.sessions.y + b.sessions.height, b.plan.y + b.plan.height);
    const left = Math.min(b.sessions.x, b.plan.x), right = Math.max(b.sessions.x + b.sessions.width, b.plan.x + b.plan.width);
    return { x: left, y: top - 8, width: right - left, height: bottom - top + 16 };
  };
  /* What both close views of the two entries should show, after the theme's own words. */
  const BAR_LOOK = 'on top the Conversations session list (an outlined box whose lower edge narrows, over two boxes side by side that meet under it), and right under it the Work plan of Agent Tower (three small rings joined by a line down the left, each with a line to its right). The two icons look the same size and line weight, each drawn to the edges of its square; the Conversations one, wider than it is tall, reaches the left and right edges and leaves a little room above and below. The Conversations entry is the active one, so its square is lit or it may have a marker line at its left edge. Neither icon is cut off, and nothing but a number badge covers either.';
  const DAY = 86400e3;
  /* A stand-in for another VS Code window: an entry in each source's windows/<pid>.json, with this test's own process
     as the window. */
  const otherWindow = (sessions) => {
    fs.mkdirSync(path.join(profile.plans, 'windows'), { recursive: true });
    fs.writeFileSync(path.join(profile.plans, 'windows', `${process.pid}.json`), JSON.stringify({ at: Date.now(), pid: process.pid, name: 'proj-b [SSH: host-b]', sessions }));
  };
  const SLT = { run: 'Fix the sessions page filter', bg: 'Background build left running', perm: 'Waits for a permission', ask: 'Asked which branch to release',
    askrun: 'Asked a question, still working', unread: 'Review archive sweep', other: 'Open in another window', quiet: 'Nothing going on', kid: 'A sub-agent',
    month: 'Quiet for a month', weeks: 'Quiet for three weeks', cc: 'A Claude Code conversation', ccStop: 'Claude Code, stopped', oc: 'An OpenCode conversation',
    ocTerm: 'OpenCode in a terminal', ocOld: 'Archived long ago' };
  let slAt = 0;
  const slConvs = (t) => [
    conv('sl-run', SLT.run, 'working', 'working', false, { lastActiveAt: t - 60e3, actions: ['goal.pause'] }),
    conv('sl-bg', SLT.bg, 'working', 'background', false, { lastActiveAt: t - 120e3 }),
    conv('sl-perm', SLT.perm, 'prompt', 'waiting', false, { lastActiveAt: t - 180e3, waitingFor: { kind: 'permission', tool: 'Bash' } }),
    conv('sl-ask', SLT.ask, 'idle', 'stopped', false, { running: false, lastActiveAt: t - 240e3, lastUserAt: t - HOUR }),
    conv('sl-askrun', SLT.askrun, 'working', 'working', false, { lastActiveAt: t - 300e3, lastUserAt: t - HOUR }),
    conv('sl-unread', SLT.unread, 'unread', 'stopped', true, { running: false, lastActiveAt: t - 360e3 }),
    conv('sl-other', SLT.other, 'idle', 'stopped', false, { running: false, lastActiveAt: t - 420e3 }),
    conv('sl-quiet', SLT.quiet, 'idle', 'stopped', false, { running: false, lastActiveAt: t - 480e3 }),
    conv('sl-kid', SLT.kid, 'idle', 'stopped', false, { running: false, kind: 'subagent', parentId: 'sl-run', lastActiveAt: t - 500e3 }),
    conv('sl-month', SLT.month, 'idle', 'stopped', false, { running: false, lastActiveAt: t - 30 * DAY }),
    conv('sl-weeks', SLT.weeks, 'idle', 'stopped', false, { running: false, lastActiveAt: t - 21 * DAY, worktree: 'feature-x', processes: 2 }),
  ];
  const slClaude = (t, steward = false) => [conv('cc-1', SLT.cc, 'working', 'working', false, { lastActiveAt: t - 90e3, steward }),
    conv('cc-2', SLT.ccStop, 'idle', 'stopped', false, { running: false, lastActiveAt: t - 2 * HOUR })];
  const slOpenCode = (t, steward = false) => [conv('oc-1', SLT.oc, 'idle', 'stopped', false, { running: false, lastActiveAt: t - 150e3, steward }),
    conv('oc-term', SLT.ocTerm, 'working', 'working', false, { lastActiveAt: t - 200e3, elsewhere: [{ kind: 'terminal', label: 'terminal pts/3', detail: ['opencode in /work/expense-tracker'], running: true }] }),
    conv('oc-old', SLT.ocOld, 'idle', 'stopped', false, { running: false, lastActiveAt: t - 60 * DAY })];
  const slPlans = (t) => {
    for (const id of ['sl-ask', 'sl-askrun']) writePlan(id, { nodes: [{ title: 'Pick the branch', state: 'waiting', waitingOn: 'user', question: 'Main or the hotfix branch?', since: iso(t - 60e3), opened: iso(t - HOUR) }] });
  };

  /* Whether the session list has made its first pass over the project, which archives anything already due. */
  const listSwept = () => { try { const d = path.join(profile.shared, 'session-list'); return fs.readdirSync(d).filter((n) => /^[0-9a-f]{16}\.json$/.test(n))
    .some((n) => JSON.parse(fs.readFileSync(path.join(d, n), 'utf8')).sweepAt > 0); } catch (_) { return false; } };

  await step('sessions-rows', async () => {
    check(!!await until(async () => listSwept(), 30000, 300), 'the session list makes its first pass over the project once the window opens');
    slAt = Date.now();
    slPlans(slAt);
    await conversations(slConvs(slAt));
    await src('return src.addOther(arg);', slClaude(slAt));
    /* Open in this window, it comes before the conversations in a terminal and in another window, whatever 15-minute
       slots their times fall in. */
    await openConv('sl-run');
    await src('return src.addThird(arg[0], arg[1]);', [slOpenCode(slAt),
      { archived: [{ sessionId: 'oc-old', at: slAt - 60 * DAY }], groups: [], pinned: [], colors: {} }]);
    otherWindow(['sl-other']);
    await showSessions('agentTower.sessions');
    await sideBarWidth(420);
    const bar = await barShown();
    check(!!bar && bar.sessions.index < bar.plan.index && bar.sessions.y + bar.sessions.height <= bar.plan.y + 1
      && /sessions\.svg/.test(bar.sessions.icon) && /sidebar\.svg/.test(bar.plan.icon),
    'in the activity bar the session list\'s entry comes above the Work plan\'s, each with its own icon', bar);
    await look('sessions-activity-bar-dark', { expect: `A close view of two entries of the activity bar on the left, in a dark theme: light icons on the dark bar, ${BAR_LOOK}` },
      bar ? barBox(bar) : null);
    const rows = await slWait((r) => [SLT.run, SLT.perm, SLT.ask, SLT.other, SLT.cc, SLT.oc, SLT.ocTerm].every((t) => slFind(r, t, 'ungrouped'))
      && (slFind(r, SLT.other) || {}).stripe === 'elsewhere' && (slFind(r, SLT.ask) || {}).dot === 'red', 25000);
    check(!!rows, 'the session list shows the conversations of all three agents together, in Ungrouped', rows || await slRows().catch(() => null));
    if (!rows) return;
    const dot = (t) => (slFind(rows, t) || {}).dot;
    check(sameList([SLT.run, SLT.bg, SLT.perm, SLT.ask, SLT.askrun, SLT.quiet].map(dot), ['green', 'greenRing', 'red', 'red', 'green', 'none']),
      'the dots: green for a running turn (and for a question asked while it runs, as the tab draws it), a green ring for background work only, red for a waiting dialog and for a question asked after it stopped, and none for a conversation with nothing going on', [SLT.run, SLT.bg, SLT.perm, SLT.ask, SLT.askrun, SLT.quiet].map((t) => [t, dot(t)]));
    const run = slFind(rows, SLT.run), other = slFind(rows, SLT.other), term = slFind(rows, SLT.ocTerm);
    check(run.stripe === 'here' && !run.dim && other.stripe === 'elsewhere' && other.dim && term.stripe === 'elsewhere' && term.dim && dot(SLT.ocTerm) === 'green',
      'the conversation in this window\'s tab has the solid stripe; one in another VS Code window and one in a terminal have the outlined stripe and are dimmed but keep their dot', [run, other, term]);
    const unreadMark = (t) => sl.evaluate((x) => [...document.querySelectorAll('.sl-row')].some((r) => r.querySelector('.sl-title').textContent === x && !!r.querySelector('.sl-unread svg')), t);
    check(!slFind(rows, SLT.kid) && await unreadMark(SLT.unread) && !await unreadMark(SLT.quiet),
      'a sub-agent is hidden, and only the unread conversation has the bell', rows.map((r) => [r.title, r.marks]));
    const weeks = slFind(rows, SLT.weeks) || {};
    check(/feature-x/.test(weeks.marks || '') && /· 2 processes/.test(weeks.marks || '') && !/processes/.test((slFind(rows, SLT.quiet) || {}).marks || ''),
      'a conversation in a git worktree has the worktree\'s name on its row, and one open in two processes at once shows the count on its row', weeks);
    const wide = (await slMarkStates()).find((s) => s.title === SLT.weeks);
    check(!!wide && sameList(wide.badges, [['feature-x', 'whole']]) && !!wide.procs && wide.procs.text === '· 2 processes' && wide.procs.whole,
      'in a side bar of the usual width that row shows both, the feature-x badge and the · 2 processes, whole', wide);
    const archived = slFind(rows, SLT.ocOld, 'archived');
    check(!!archived, 'what the agent had archived is imported as archived, the first time the list sees that agent', rows.filter((r) => r.section === 'archived'));
    const ungrouped = rows.filter((r) => r.section === 'ungrouped').map((r) => r.title);
    check(sameList(ungrouped, [SLT.run, SLT.ocTerm, SLT.other, SLT.cc, SLT.bg, SLT.oc, SLT.perm, SLT.ask, SLT.askrun, SLT.unread, SLT.quiet, SLT.ccStop, SLT.weeks, SLT.month]),
      'Ungrouped lists the conversations open here, in a terminal and in another window first, then the closed ones by last message, whatever their agent and whether they run', ungrouped);
    /* What the menu should count, from the rows as drawn: each conversation once, out of Recently closed and Archived. */
    const drawn = await sl.evaluate(() => {
      const rows = new Map();
      for (const r of document.querySelectorAll('.sl-section:not([data-key="closed"]):not([data-key="archived"]) .sl-row')) rows.set(r.dataset.key, r);
      const list = [...rows.values()];
      return { all: list.length, dots: list.filter((r) => r.dataset.dot !== 'none').length,
        quietUnread: list.filter((r) => r.dataset.dot === 'none' && !!r.querySelector('.sl-mail .sl-unread')).length };
    });
    await slChoose();
    const menu = await slChoices();
    await slClose();
    await slAway();
    check(!!menu && menu.needs.n === 3 && menu.working.n === 4 && menu.needs.n + menu.working.n + menu.completed.n === drawn.all
      && menu.open.n === 1 && menu.open.n + menu.closed.n === drawn.all && menu.pinned.n === 0 && menu.active.n === drawn.dots + drawn.quietUnread
      && Object.values(menu).every((x) => !x.on),
    'the filter menu counts both red dots for Needs input, the other four running for Working, the rest for Completed, the one open here for Open and the rest for Closed, none for Pinned, and for Active every row with a dot or a bell; nothing is ticked',
    { menu, drawn });
    /* The Conversations tab's badge is read from the panel's tab bar. The tab is in that bar only while the panel is open,
       and other tabs can push it into the bar's overflow unless it is the tab shown. A run that starts with these steps
       has not shown it yet. */
    await exec('agentTower.conversations.focus');
    await sleep(500);
    await showSessions('agentTower.sessions');
    const four = await until(async () => { const c = await needCounts(); return sameCount(c) && c.chip === 3 && c; }, 15000, 300) || await needCounts();
    check(sameCount(four) && four.chip === 3, 'the status bar\'s N conversations need you, the Conversations tab\'s badge and the session list\'s badge in the activity bar say 3, the same as Needs input in the list\'s filter menu', four);
    /* The attention file of a window of another project: a conversation its session list counts, and a wait that no
       session list has. Both add to the status bar and the Conversations tab's badge only. */
    const awayFile = path.join(profile.shared, 'attention', `${Date.now().toString(36)}-0f0f0f0f.json`);
    fs.mkdirSync(path.dirname(awayFile), { recursive: true });
    fs.writeFileSync(awayFile, JSON.stringify({ format: 1, at: Date.now(), front: [], settled: [], project: 'billing-service',
      needs: [{ sourceId: 'codex', sessionId: 'away-asks', title: 'Which rounding rule for refunds', cwd: '/work/billing-service', dialog: false, questions: 1 }],
      quiet: [],
      items: [{ sourceId: 'codex', sessionId: 'away-waits', title: 'Approve the schema migration', cwd: '/work/scripts', state: 'prompt', activity: 'waiting',
        unseen: false, lastActiveAt: Date.now() - 60e3, waitingFor: { kind: 'permission', tool: 'Bash' } }] }));
    const more = await until(async () => { const c = await needCounts(); return c.status === 5 && c.tab === 5 && c.chip === 3 && c.bar === 3 && c; }, 15000, 300) || await needCounts();
    check(more.status === 5 && more.tab === 5 && more.chip === 3 && more.bar === 3,
      'another project\'s conversations needing the user make the status bar and the Conversations tab\'s badge say 5, and Needs input in the list\'s filter menu and the list\'s badge stay at 3', more);
    await toastWith('Approve the schema migration', 8000);
    await clearToasts();
    const awayTip = await hoverText(entryLoc('conversations'));
    check(awayTip.startsWith('5 conversations need you:') && awayTip.includes('Which rounding rule for refunds · 1 question · in billing-service')
      && awayTip.includes('Approve the schema migration (approve Bash) · in scripts') && awayTip.split('\n').filter((l) => / · in /.test(l)).length === 2,
    'the hover ends each line for another project\'s conversation with that project\'s name, and adds no project to this project\'s lines', awayTip);
    await look('attention-other-project', { pointer: true, toasts: true, expect: 'A hover box above the status bar entry 5 conversations need you. Its first line is 5 conversations need you:, and the two headings follow in bold; the lines under them are not bold. Which rounding rule for refunds · 1 question · in billing-service is under Waiting for your answer to a question in their plan:, and Approve the schema migration (approve Bash) · in scripts under Waiting for you to approve something or answer:. The other lines name no project.' },
      page.locator('.monaco-hover, .workbench-hover').first());
    await unhover();
    fs.unlinkSync(awayFile);
    const back = await until(async () => { const c = await needCounts(); return sameCount(c) && c.chip === 3 && c; }, 15000, 300) || await needCounts();
    check(sameCount(back) && back.chip === 3, 'once that window has gone, the four say 3 again', back);
    const whole = await sl.evaluate(() => { const s = document.querySelector('.sl-new-half.sl-primary span'); return !!s && s.scrollWidth <= s.clientWidth + 1 && s.textContent; });
    check(whole === 'New in tab', 'the New bar\'s default half shows its whole label', whole);
    const heads = await sl.evaluate(() => [...document.querySelectorAll('.sl-section')].filter((x) => !x.classList.contains('sl-hidden') && x.dataset.key !== 'account')
      .map((x) => [x.dataset.key, Number((x.querySelector('.sl-head-count') || {}).textContent), x.querySelectorAll('.sl-row').length]));
    check(heads.length > 0 && heads.every(([, n, m]) => n === m), 'each section\'s count is the number of rows in it', heads);
    const away = await sl.evaluate(() => [...document.querySelectorAll('.sl-row')].filter((r) => r.querySelector('.sl-away:not(.sl-hidden) svg'))
      .map((r) => [r.querySelector('.sl-title').textContent, r.querySelector('.sl-away').dataset.away]).sort());
    check(sameList(away.map((x) => x.join(':')), [`${SLT.other}:window`, `${SLT.ocTerm}:terminal`].sort()),
      'a row open in another VS Code window ends in a windows icon and one open in a terminal ends in a terminal icon; no other row has one', away);
    /* A row's name for a screen reader says what it is doing before its title and its time, as the Claude Code panel's
       session rows do; a worktree's name goes after the title. */
    const names = await sl.evaluate(() => Object.fromEntries([...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')]
      .map((r) => [r.querySelector('.sl-title').textContent, { name: r.getAttribute('aria-label') || '', time: r.querySelector('.sl-time').textContent }])));
    const nameWants = [[SLT.perm, 'Needs input'], [SLT.ask, 'Needs input'], [SLT.askrun, 'Needs input'], [SLT.run, 'Working in this window'],
      [SLT.ocTerm, 'Working in a terminal or another program'], [SLT.other, 'Open in another VS Code window'], [SLT.unread, 'Unread'], [SLT.quiet, ''],
      [SLT.weeks, '', 'feature-x']];
    const nameMisses = nameWants.filter(([t, doing, tree]) => !names[t] || !names[t].time || names[t].name !== [doing, t, tree, names[t].time].filter(Boolean).join(', '));
    check(!nameMisses.length,
      'each row\'s name for a screen reader starts with Needs input on the three waiting for the user, Working in this window or in a terminal on a running one, Unread, or where it is open, and with its title on a closed idle one; then its title, its worktree and its time',
      nameMisses.map(([t, doing, tree]) => ({ title: t, want: [doing, t, tree].filter(Boolean).join(', '), got: names[t] })));
    /* A name on an element with no role may not be read, so each section's rows are a list and each row an item of it;
       a row's buttons stay buttons of their own, inside no other control. The Account & usage section's lines are not
       conversations and are no list. */
    const roles = await sl.evaluate(() => {
      const sections = [...document.querySelectorAll('.sl-section')].filter((s) => s.dataset.key !== 'account').map((s) => {
        const list = s.querySelector(':scope > .sl-list');
        const rows = list ? [...list.children] : [];
        return { key: s.dataset.key, list: list ? list.getAttribute('role') : null, rows: rows.length,
          items: rows.filter((r) => r.getAttribute('role') === 'listitem' && !!r.getAttribute('aria-label')).length,
          buttons: rows.flatMap((r) => [...r.querySelectorAll('.sl-act')]).map((b) => [b.tagName, b.getAttribute('aria-label') || '', b.parentElement.closest('[role]') === b.closest('.sl-row')]) };
      });
      const accounts = document.querySelector('.sl-section[data-key="account"] > .sl-accounts');
      return { sections, account: accounts ? accounts.getAttribute('role') : 'missing' };
    });
    const roleFaults = roles.sections.filter((s) => s.list !== 'list' || s.items !== s.rows || !s.buttons.every(([tag, name, own]) => tag === 'BUTTON' && !!name && own));
    check(roles.sections.some((s) => s.key === 'ungrouped' && s.rows > 0) && !roleFaults.length && roles.account === null,
      'each section\'s rows are a list (role list) of items (role listitem) that carry the row\'s name, and each row\'s buttons are buttons with their names inside no other control; Account & usage is no list',
      { faults: roleFaults, account: roles.account, sections: roles.sections.map((s) => [s.key, s.list, s.rows, s.items]) });
    await look('sessions-dark', { expect: 'The Conversations side bar of Agent Tower in a dark theme: a New bar (an agent logo with a caret, New in tab highlighted with its whole label, then New in sidebar, or only a side bar icon for it where its label does not fit), then the hourglass toggle in a square of its own with a small gap before it; under them, at the right on a row of its own, the filter button: a small funnel drawn in lines, with no fill and no frame; then the section bands: no RECENTLY CLOSED, and UNGROUPED with a count (the list goes on below the picture). Rows have a logo (blue square for Codex, orange circle for Claude Code, a dark square with a light core for OpenCode) with a coloured dot at its top right where something runs or waits: green, a hollow green ring or red, and no hollow red ring; no dot is blue. Fix the sessions page filter has a solid deep blue stripe at its start and a blue-tinted background; Open in another window and OpenCode in a terminal have a stripe outlined in that blue and dimmed text. Review archive sweep has a small bell just before its time, and the times of all rows line up at the right edge. Quiet for three weeks, if it is in the picture, has a feature-x badge and a red · 2 processes after its title.' },
      sidebarBox());
    await exec('notifications.clearAll');
    await sl.evaluate(() => { const r = [...document.querySelectorAll('.sl-row[data-stripe="elsewhere"]')]; if (r.length) r[r.length - 1].scrollIntoView({ block: 'nearest' }); });
    await sleep(300);
    await look('sessions-elsewhere', { expect: 'The list in the side bar, framed as in the picture before. The rows Open in another window and OpenCode in a terminal stand out as open somewhere else at a glance: an outlined stripe at the start of the row, greyed title and logo, and an icon just before the time at the right (two windows on Open in another window, a terminal on OpenCode in a terminal), while the other rows are not greyed and have no such icon. Judge whether that mark is noticeable without being told to look for it.' },
      sidebarBox());

    /* Two more unread rows, with titles of other lengths, one of them open in another window. The pointer goes to the
       page's top edge first (hovering there scrolls the top back into view), and then the list is scrolled to put its
       Ungrouped header near the top, so that the three rows are in view and none is under the pointer. */
    await Promise.all([patch('sl-other', { unseen: true }), patch('sl-bg', { unseen: true })]);
    await slAway();
    await sl.evaluate(() => { const root = document.getElementById('root'), h = document.querySelector('.sl-section[data-key="ungrouped"]');
      if (h) root.scrollTop += h.getBoundingClientRect().top - root.getBoundingClientRect().top - 40; });
    await sleep(300);
    const mails = await until(() => sl.evaluate(() => {
      const rows = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].filter((r) => r.offsetParent);
      const icons = rows.map((r) => r.querySelector('.sl-unread svg')).filter(Boolean);
      if (icons.length < 3) return null;
      const box = (e) => e.getBoundingClientRect();
      const spread = (xs) => Math.round((Math.max(...xs) - Math.min(...xs)) * 10) / 10;
      const aways = rows.map((r) => r.querySelector('.sl-away:not(.sl-hidden) svg')).filter(Boolean);
      /* A row waiting for the user that is not the current one shows Needs input where its time goes. */
      const timeOf = (r) => [r.querySelector('.sl-time'), r.querySelector('.sl-needs')].find((e) => e && e.offsetParent) || r.querySelector('.sl-time');
      return { titles: icons.map((i) => i.closest('.sl-row').querySelector('.sl-title').textContent), spread: spread(icons.map((i) => box(i).left)),
        beforeTime: icons.every((i) => { const gap = box(timeOf(i.closest('.sl-row'))).left - box(i).right; return gap >= -0.5 && gap <= 8; }),
        times: spread(rows.map((r) => box(timeOf(r)).right)), aways: aways.length, awaySpread: aways.length ? spread(aways.map((a) => box(a).left)) : null };
    }), 15000, 300);
    check(!!mails && sameList(mails.titles.slice().sort(), [SLT.other, SLT.unread, SLT.bg].sort()) && mails.spread <= 1 && mails.beforeTime && mails.times <= 1,
      'the bells of unread rows stand in one column right before the times, whatever the title, and the times (or Needs input) of all rows end at the same place at the right', mails);
    check(!!mails && mails.aways === 2 && mails.awaySpread <= 1,
      'and the icons of the two rows open somewhere else stay in one column, whether or not the row has a bell', mails);
    await look('sessions-envelopes', { expect: `The list in the side bar, scrolled so that the UNGROUPED band is near the top, the New bar and the filter button partly or wholly out of view. No row is hovered or picked from the keyboard (the blue-tinted row is the one open in this window). ${SLT.other}, ${SLT.bg} and ${SLT.unread} each have a small bell just before the time, and the three bells are in one column, though the titles differ in length. ${SLT.other} has its two-windows icon before its bell, and the terminal icon of OpenCode in a terminal is right above that two-windows icon. Every row's time ends at the same place at the right.` },
      sidebarBox());
    await Promise.all([patch('sl-other', { unseen: false }), patch('sl-bg', { unseen: false })]);
    await sl.evaluate(() => { document.getElementById('root').scrollTop = 0; });
    check(!!await until(() => sl.evaluate(() => document.querySelectorAll('.sl-row .sl-unread svg').length === 1), 15000, 300), 'and once they are read again, only the first keeps its bell');

    /* These sources give their logos and no row icons, so no supervisor's icon of theirs can be drawn: a supervisor's row
       draws its logo, as the others do, with no crown and no mark after its title. The chat pages' sources give the
       supervisor's icon, which test/vscode/chat's supervisors step checks on their rows. */
    const marked = (on) => Promise.all([patch('sl-run', { steward: on }), src('return src.setOther(arg[0], arg[1]);', ['claude-code', slClaude(slAt, on)]),
      src('return src.setOther(arg[0], arg[1]);', ['opencode', slOpenCode(slAt, on)])]);
    const marksOf = () => sl.evaluate(() => [...document.querySelectorAll('.sl-row')].map((r) => [r.querySelector('.sl-title').textContent,
      [...r.querySelectorAll('.sl-marks .sl-steward, .sl-marks .sl-crown')].length, /[\u{1F451}]/u.test(r.textContent)]));
    await marked(true);
    await sleep(2000);
    const three = await marksOf();
    check(three.length > 0 && three.every(([, marks, crown]) => marks === 0 && !crown) && [SLT.run, SLT.cc, SLT.oc].every((t) => three.some(([title]) => title === t)),
      'a supervisor\'s row of a source with no row icons, Codex, Claude Code or OpenCode, has no crown and no mark after its title', three);
    const supMarks = (await slMarkStates()).filter((st) => [SLT.run, SLT.cc, SLT.oc].includes(st.title));
    check(supMarks.length === 3 && !slMarkFaults(supMarks).length,
      'and its title is cut short only where it does not fit beside the time, as any other row\'s', supMarks);
    await look('sessions-supervisors', { expect: 'The list in the side bar, scrolled back to the top, with the New bar and the filter button in view. The rows Fix the sessions page filter with the Codex logo, A Claude Code conversation with the Claude Code logo and An OpenCode conversation with the OpenCode logo look like the other rows: no crown and no other mark after their titles. Where a title is cut short, its ellipsis is followed by a small gap before the time.' },
      sidebarBox());
    await marked(false);
    await sleep(1000);
    check((await marksOf()).every(([, marks, crown]) => marks === 0 && !crown), 'and once the sources report steward false again, still no row has a mark', await marksOf());
  });

  await step('sessions-themes', async () => {
    needs('sessions-rows');
    await theme(THEMES.light);
    await showSessions('agentTower.sessions');
    await sleep(800);
    await look('sessions-light', { expect: 'The same list in a light theme: dark text on a light background, section bands a little darker than the rows, each logo the same picture as in the dark theme (one with a dark frame and a light inside reads differently on a light background), the five dots in the same colours as there, and the stripes visible.' }, sidebarBox());
    const bar = await barShown();
    check(!!bar, 'the activity bar still draws both entries in the light theme', bar);
    await look('sessions-activity-bar-light', { expect: `The same two entries of the activity bar in a light theme: dark icons on the light bar, ${BAR_LOOK}` },
      bar ? barBox(bar) : null);
    await theme(THEMES.dark);
    await sideBarWidth(230);
    await showSessions('agentTower.sessions');
    await sleep(800);
    const over = await sl.evaluate(() => [...document.querySelectorAll('.sl-row')].filter((r) => r.offsetParent && r.scrollWidth > r.clientWidth + 1)
      .map((r) => [r.querySelector('.sl-title').textContent, r.scrollWidth, r.clientWidth]));
    check(!over.length, 'in a narrow side bar every row still fits, its title cut short', over);
    const narrowMail = await sl.evaluate((t) => {
      const r = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].find((x) => x.querySelector('.sl-title').textContent === t);
      const i = r && r.querySelector('.sl-unread svg'), time = r && r.querySelector('.sl-time');
      if (!i) return null;
      const b = i.getBoundingClientRect(), rb = r.getBoundingClientRect(), tb = time.getBoundingClientRect();
      return { width: Math.round(b.width), inRow: b.left >= rb.left && tb.right <= rb.right + 0.5, beforeTime: b.right <= tb.left + 0.5 };
    }, SLT.unread);
    check(!!narrowMail && narrowMail.width === 14 && narrowMail.inRow && narrowMail.beforeTime, 'and the bell stays whole, 14 px wide, right before the time', narrowMail);
    /* Quiet for three weeks has a worktree badge and a count of processes, more than fits beside its title here. */
    const narrowMarks = await slMarkStates();
    const narrowWeeks = narrowMarks.find((s) => s.title === SLT.weeks);
    check(!!narrowWeeks && !!narrowWeeks.procs && narrowWeeks.procs.text === '· 2 processes' && narrowWeeks.procs.whole
      && narrowWeeks.badges.length === 1 && ['whole', 'out'].includes(narrowWeeks.badges[0][1]),
    'in a narrow side bar a row with a worktree badge keeps its red · 2 processes whole, and shows the badge whole or leaves it out, not cut to a letter or two', narrowWeeks);
    check(!slMarkFaults(narrowMarks).length,
      'and no row cuts a badge or its count of processes; a badge is left out only where it would not fit beside the shortest title, and the title takes back its room', slMarkFaults(narrowMarks));
    const tight = await sl.evaluate(() => { const b = document.querySelector('.sl-new'), p = b.querySelector('.sl-new-half.sl-primary span'), o = b.querySelector('.sl-new-half:not(.sl-primary) .sl-place');
      return { tight: b.classList.contains('sl-tight'), whole: !!p && p.scrollWidth <= p.clientWidth + 1, icon: !!o && getComputedStyle(o).display !== 'none',
        bar: [b.scrollWidth, b.clientWidth] }; });
    check(tight.tight && tight.whole && tight.icon, 'and the New bar keeps New in tab whole, showing the other half as a side bar icon', tight);
    check(tight.bar[0] <= tight.bar[1] + 1, 'and nothing in the New bar runs past its right end', tight);
    const rowFit = await sl.evaluate(() => { const r = document.querySelector('.sl-new-row').getBoundingClientRect(), t = document.querySelector('.sl-new-temp').getBoundingClientRect();
      return { row: Math.round(r.right), toggle: Math.round(t.right), width: Math.round(t.width) }; });
    check(rowFit.toggle <= rowFit.row + 1 && rowFit.width >= 26, 'and the temporary toggle beside it keeps its whole width inside the side bar', rowFit);
    await look('sessions-narrow', { expect: 'The list in a narrow side bar, about 230 pixels: long titles end in an ellipsis, the time stays at the right with the bell of Review archive sweep right before it, whole from left to right, nothing overlaps, and the New bar stays on one line: New in tab with its whole label, beside it a small side bar icon in place of New in sidebar. To the right of the bar, a small gap away, the whole hourglass toggle in a square frame of its own. The agent\'s button at the left may show its logo without its small arrow. Review archive sweep may be the last row in view, cut across by the bottom edge of the list.' }, sidebarBox());
    /* A fork's title as Claude Code writes it, far too long for the narrow list. */
    const forkTitle = `${SLT.quiet}, with a title far too long for a narrow side bar (fork)`;
    await patch('sl-quiet', { title: forkTitle });
    const fork = await until(() => sl.evaluate((t) => {
      const r = [...document.querySelectorAll('.sl-section:not([data-key="closed"]) .sl-row')].find((x) => x.querySelector('.sl-title').textContent === t);
      if (!r) return null;
      const title = r.querySelector('.sl-title'), main = title.querySelector('.sl-title-main'), end = title.querySelector('.sl-title-end');
      if (!main || !end) return { split: false };
      const box = title.getBoundingClientRect(), e = end.getBoundingClientRect();
      return { split: true, cut: main.scrollWidth > main.clientWidth + 1, end: end.textContent, whole: e.left >= box.left && e.right <= box.right + 1,
        fits: r.scrollWidth <= r.clientWidth + 1 };
    }, forkTitle), 15000, 300);
    check(!!fork && fork.split && fork.cut && fork.end === ' (fork)' && fork.whole && fork.fits,
      'cut short in the narrow list, a fork\'s title still shows the (fork) its agent added, after the ellipsis', fork);
    /* Only the list scrolls: scrollIntoView would also scroll the page around it, which stays scrolled for the steps after. */
    await sl.evaluate((t) => { const r = [...document.querySelectorAll('.sl-section:not([data-key="closed"]) .sl-row')].find((x) => x.querySelector('.sl-title').textContent === t);
      const root = document.getElementById('root');
      if (r) root.scrollTop += r.getBoundingClientRect().top - root.getBoundingClientRect().top - root.clientHeight / 2; }, forkTitle);
    await sleep(300);
    await look('sessions-fork-narrow', { expect: `The list in the same narrow side bar. The row that read ${SLT.quiet} now has a much longer title: it shows its start, an ellipsis and the whole of (fork), then the time at the right. Further down, ${SLT.weeks} shows the start of its title and an ellipsis, then the red · 2 processes whole, before the time; its grey feature-x badge is either whole or not there at all, with no letter or rounded end of it left between the title and the count. Nothing overlaps.` },
      sidebarBox());
    await patch('sl-quiet', { title: SLT.quiet });
    check(!!await slWait((r) => r.some((x) => x.title === SLT.quiet)), 'and its title is put back');
    await sl.evaluate(() => { document.getElementById('root').scrollTop = 0; });
    await sideBarWidth(420);
  });

  await step('sessions-title', async () => {
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    const titleOf = () => page.evaluate(() => { const h = document.querySelector('[id="workbench.parts.sidebar"] .composite.title .title-label h2');
      return h && h.offsetParent ? h.textContent.trim() : null; });
    const title = await until(titleOf, 10000, 300);
    check(title === 'Agent Tower - Conversations', 'the side bar of the session list is titled Agent Tower - Conversations, once, with no view name after it', title);
    /* The activity bar entry's label is drawn under its badge, so the pointer is put on the middle of the entry rather
       than asked to hover the label. */
    const entryBox = await page.locator('.activitybar .action-item').filter({ has: page.locator('.action-label[aria-label^="Agent Tower - Conversations"]') }).first()
      .boundingBox().catch(() => null);
    await page.mouse.move(5, 5);
    await until(async () => !await anyHover(), 3000, 200);
    if (entryBox) await page.mouse.move(entryBox.x + entryBox.width / 2, entryBox.y + entryBox.height / 2, { steps: 4 });
    const said = (await until(() => page.evaluate(() => {
      const h = [...document.querySelectorAll('.monaco-hover, .workbench-hover')].find((e) => e.offsetParent && e.innerText.trim());
      return h ? h.innerText.trim() : '';
    }), 6000, 200)) || '';
    check(/^Agent Tower - Conversations/.test(said), 'and the hover of its activity bar entry says Agent Tower - Conversations', said);
    const barBox = await page.locator('#workbench\\.parts\\.activitybar').boundingBox().catch(() => null);
    await look('sessions-title-hover', { pointer: true, expect: 'The activity bar at the left, with the pointer on the entry of Agent Tower - Conversations. To the right of that entry, over the side bar, a hover says Agent Tower - Conversations, possibly followed by a number of conversations needing you.' },
      barBox ? { x: barBox.x, y: barBox.y, width: barBox.width + 360, height: barBox.height } : null);
    await page.mouse.move(5, 5);
    /* The buttons the looks below name, read from the bar: the navigation entries in order, then the more menu. */
    const buttons = await page.evaluate(() => [...document.querySelectorAll('[id="workbench.parts.sidebar"] .composite.title .title-actions .action-item')]
      .filter((e) => e.offsetParent).map((e) => { const a = e.querySelector('.action-label'); return a ? a.getAttribute('aria-label') || a.title || '' : ''; }));
    check(buttons.length === SESSION_TITLE_BUTTONS.length + 1 && SESSION_TITLE_BUTTONS.every((b, i) => buttons[i] === b.label || String(buttons[i]).startsWith(`${b.label} (`)) && /\bmore\b/i.test(buttons[buttons.length - 1] || ''),
      `the title bar shows the ${SESSION_TITLE_BUTTONS.length} buttons package.json puts there (${SESSION_TITLE_BUTTONS.map((b) => b.label).join(', ')}), in that order, and then the more menu`, buttons);
    await look('sessions-title-dark', { expect: `The top line of the side bar in a dark theme: the title Agent Tower - Conversations (in capitals or not, as the theme draws it) once, with nothing such as ": Conversations" after it; a narrow side bar may cut the title short with an ellipsis, as the step reads the whole title from the page. Then ${SESSION_TITLE_WORDS}.` },
      page.locator('[id="workbench.parts.sidebar"] .composite.title'));
    await slTheme(THEMES.light);
    check(await titleOf() === 'Agent Tower - Conversations', 'the title is the same in a light theme', await titleOf());
    await look('sessions-title-light', { expect: `The same top line of the side bar in a light theme: Agent Tower - Conversations once, perhaps cut short with an ellipsis in a narrow side bar, dark text on a light background, and the same ${SESSION_TITLE_BUTTONS.length + 1} buttons at the right.` },
      page.locator('[id="workbench.parts.sidebar"] .composite.title'));
    await slTheme(THEMES.dark);
  });

  /* The stripes and the row in front, measured in each kind of theme. */
  await step('sessions-stripes', async () => {
    needs('sessions-rows');
    otherWindow(['sl-other']);
    await showSessions('agentTower.sessions');
    const BLUE = { dark: [37, 99, 235], light: [29, 78, 216], hcDark: [48, 112, 240], hcLight: [30, 64, 175] };
    const drawn = async () => {
      await slAway();
      const css = await sl.evaluate(([other, term, plain]) => {
        const row = (t) => [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].find((r) => r.querySelector('.sl-title').textContent === t);
        const st = (e) => (e ? getComputedStyle(e) : null);
        const here = document.querySelector('.sl-section[data-key="ungrouped"] .sl-stripe.s-here'), away = row(other) && row(other).querySelector('.sl-stripe');
        const dot = document.querySelector('.sl-dot.d-red'), title = row(term) && row(term).querySelector('.sl-title');
        const part = (t, sel) => row(t) && st(row(t).querySelector(sel));
        return { here: here && st(here).backgroundColor, away: away && st(away).borderTopColor, awayFill: away && st(away).backgroundColor, awayWidth: away && st(away).borderTopWidth,
          dot: dot && st(dot).backgroundColor, body: st(document.body).backgroundColor, cursorTerm: row(term) && st(row(term)).cursor,
          cursorWindow: row(other) && st(row(other)).cursor, termColor: title && title.style.color, termOpacity: title && st(title).opacity,
          otherColor: row(other) && part(other, '.sl-title').color, otherOpacity: row(other) && part(other, '.sl-title').opacity,
          otherTime: row(other) && part(other, '.sl-time').color, otherTimeOpacity: row(other) && part(other, '.sl-time').opacity,
          plainColor: row(plain) && part(plain, '.sl-title').color, plainOpacity: row(plain) && part(plain, '.sl-title').opacity,
          termLogo: row(term) && st(row(term).querySelector('.sl-logo-img')).opacity };
      }, [SLT.other, SLT.ocTerm, SLT.quiet]);
      const cur = await pixelOf(sl.locator('.sl-section[data-key="ungrouped"] .sl-row.sl-current').first(), 0.6, 3);
      const head = await pixelOf(sl.locator('.sl-section[data-key="ungrouped"] > .sl-head'), 0.6, 0.5);
      return { css, cur, head };
    };
    const judge = (which, d, { tint = true } = {}) => {
      const here = rgbaOf(d.css.here), away = rgbaOf(d.css.away), dot = rgbaOf(d.css.dot), body = rgbaOf(d.css.body);
      check(!!here && !!dot && !!body && sameList(rgbOf(here), BLUE[which]) && contrast(here, body) >= 3 && Math.hypot(...rgbOf(here).map((v, i) => v - rgbOf(dot)[i])) > 150,
        `${which}: the stripe of the conversation open in this window is a solid blue, far from the red of a waiting conversation's dot, and stands out from the list`,
        { stripe: d.css.here, dot: d.css.dot, body: d.css.body, contrast: here && body ? contrast(here, body) : null });
      check(!!away && sameList(rgbOf(away), BLUE[which]) && (rgbaOf(d.css.awayFill) || [0, 0, 0, 0])[3] === 0 && parseFloat(d.css.awayWidth) >= 1,
        `${which}: a row open somewhere else has a hollow stripe outlined in the same blue as the one open in this window`, d.css);
      if (!tint) return;
      const t = d.cur && d.head ? { distance: Math.round(Math.hypot(...d.cur.map((v, i) => v - d.head[i]))), bluer: (d.cur[2] - d.cur[0]) - (d.head[2] - d.head[0]) } : null;
      check(!!t && t.distance >= 20 && t.bluer >= 15, `${which}: the row in front is tinted blue, apart from the grey band of its section`, { row: d.cur, band: d.head, t });
    };
    /* Contrast against the list of the title and the time of Open in another window, a row open somewhere else with no
       title colour, and of the title of Nothing going on, which is not dimmed. Each is drawn as its colour at its
       opacity over the list's background. */
    const dimmed = (d) => {
      const body = rgbaOf(d.css.body);
      const drawnOn = (color, opacity) => {
        const c = rgbaOf(color);
        if (!c || !body || opacity === null || opacity === undefined) return null;
        const a = c[3] * Number(opacity);
        return contrast(c.slice(0, 3).map((v, i) => v * a + body[i] * (1 - a)), body);
      };
      return { title: drawnOn(d.css.otherColor, d.css.otherOpacity), time: drawnOn(d.css.otherTime, d.css.otherTimeOpacity), plain: drawnOn(d.css.plainColor, d.css.plainOpacity) };
    };
    const readable = (x) => !!x.title && !!x.time && !!x.plain && x.title >= 4.5 && x.time >= 4.5 && x.title <= x.plain * 0.8;
    const box = async () => {
      const h = await sl.locator('.sl-section[data-key="ungrouped"] > .sl-head').boundingBox().catch(() => null);
      return h ? { x: h.x, y: h.y - 4, width: h.width, height: h.height + 12 * 29 + 8 } : sidebarBox();
    };
    /* The colours the Title Color submenu offers, each with the theme colour its swatch is painted with. */
    let swatches = [];
    /* Each of those colours as the title of OpenCode in a terminal, a row open somewhere else, would draw it: the
       theme's colour at that title's opacity over what lies under the row (its own background, then each element's up
       to the page's), with its contrast against that at full strength and as drawn. Logged for the record. */
    const tints = async (which) => {
      const t = await sl.evaluate(([term, list]) => {
        const row = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].find((r) => r.querySelector('.sl-title').textContent === term);
        const title = row && row.querySelector('.sl-title');
        const layers = [];
        for (let e = row; e; e = e.parentElement) layers.push(getComputedStyle(e).backgroundColor);
        const probe = document.createElement('span');
        document.body.appendChild(probe);
        const colors = list.map((s) => { probe.style.color = s.swatch; return { name: s.name, color: getComputedStyle(probe).color }; });
        probe.remove();
        return { opacity: title ? Number(getComputedStyle(title).opacity) : null, tinted: !!title && title.classList.contains('sl-tinted'), layers, colors };
      }, [SLT.ocTerm, swatches]);
      const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3]));
      const under = t.layers.map(rgbaOf).filter(Boolean).reverse().reduce((acc, c) => (acc ? over(c, acc) : (c[3] === 1 ? c.slice(0, 3) : null)), null);
      const rows = t.colors.map((c) => {
        const fg = rgbaOf(c.color);
        if (!fg || !under || t.opacity === null) return { name: c.name, color: c.color, full: null, drawn: null };
        return { name: c.name, color: c.color, full: contrast(fg, under), drawn: contrast(over([...fg.slice(0, 3), t.opacity], under), under) };
      });
      console.log(`  tints ${which} ${JSON.stringify({ opacity: t.opacity, under: rgbOf(under), rows: rows.map((r) => `${r.name} ${r.color} ${r.full}:1 drawn ${r.drawn}:1`) })}`);
      return Object.assign(t, { under, rows });
    };
    /* A title colour on a row open somewhere else stays, dimmed with the row. */
    await slRowLoc(SLT.ocTerm).click({ button: 'right' });
    await slMenu();
    await slItem('Title Color').hover({ position: { x: 10, y: 8 } });
    swatches = await until(() => sl.evaluate(() => {
      const items = [...document.querySelectorAll('.sl-ctx-sub .sl-ctx-item')].map((x) => {
        const s = x.querySelector('.sl-swatch:not(.sl-swatch-none)');
        return s ? { name: x.textContent.replace('✓', '').trim(), swatch: s.style.background } : null;
      }).filter(Boolean);
      return items.length ? items : null;
    }), 5000, 200) || [];
    check(swatches.length === 8 && swatches.every((s) => /^var\(--vscode-/.test(s.swatch)), 'the Title Color submenu offers eight colours, each a theme colour', swatches);
    await slItem('Purple', true).click();
    await slWait((r) => /charts-purple/.test((slFind(r, SLT.ocTerm) || {}).color || ''));
    let d = await drawn();
    judge('dark', d);
    check(d.css.cursorTerm === 'not-allowed' && d.css.cursorWindow === 'pointer',
      'over a row open in a terminal the pointer is the not-allowed cursor; over one open in another VS Code window it is the usual hand', d.css);
    let dim = dimmed(d);
    check(readable(dim), 'dark: the title and the time of a row open somewhere else are dimmed, plainly fainter than an undimmed title, and keep at least 4.5:1 against the list', dim);
    check(/charts-purple/.test(d.css.termColor || '') && Number(d.css.termOpacity) === 0.75, 'a row open somewhere else keeps its title colour, faded a little', d.css);
    check(Number(d.css.termLogo) === 0.45, 'and its logo is faded as on any row open somewhere else', d.css);
    let tinted = await tints('dark');
    check(tinted.tinted && tinted.rows.length === 8 && tinted.rows.every((r) => r.drawn >= 3),
      'dark: each of the eight title colours, faded on a row open somewhere else, keeps at least 3:1 against the list', tinted.rows);
    await look('sessions-stripes-dark', { expect: 'A close view of the UNGROUPED band and the rows under it, in a dark theme. The band is grey. The first row under it, Fix the sessions page filter, is the conversation in front: its background has a dark blue tint that stands out from the grey band, and it has a solid deep blue stripe at its start. Right under it, OpenCode in a terminal and then Open in another window have a hollow stripe outlined in that same deep blue and dimmed titles; the title of OpenCode in a terminal is purple and easy to read, a little fainter than full strength, and the grey title of Open in another window is plainly fainter than the titles of the rows below it, yet easy to read, and its time as faint as theirs or a little fainter. Further down, the logo of Waits for a permission has a red dot, not a blue one. The row titled An OpenCode conversation may have a solid grey stripe (closed here lately). No other row has a stripe.' },
      await box());
    await slRowLoc(SLT.ocTerm).click();
    const told = await toastWith('Close it there first', 12000);
    check(!!told && !(await calls('opencode')).some((c) => c[0] === 'open' && c[1][0] === 'oc-term'), 'clicking a row open in a terminal opens nothing here and says where to close it first', told);
    await clearToasts();
    await slTheme(THEMES.light);
    d = await drawn();
    judge('light', d);
    dim = dimmed(d);
    check(readable(dim), 'light: the title and the time of a row open somewhere else are dimmed, plainly fainter than an undimmed title, and keep at least 4.5:1 against the list', dim);
    check(Number(d.css.termLogo) === 0.6 && Number(d.css.termOpacity) === 1,
      'in a light theme the logo of a row open somewhere else is faded a little less, and a title colour on it not at all', d.css);
    tinted = await tints('light');
    check(tinted.tinted && tinted.rows.length === 8 && tinted.rows.every((r) => r.drawn !== null && r.drawn === r.full),
      'light: each of the eight title colours on a row open somewhere else has the contrast it has at full strength', tinted.rows);
    await look('sessions-stripes-light', { expect: 'The same close view in a light theme: a light grey UNGROUPED band, then Fix the sessions page filter on a pale blue background, clearly apart from the band\'s grey, with a solid deep blue stripe; Waits for a permission has a red dot. OpenCode in a terminal and Open in another window have hollow stripes outlined in that blue; the grey title of Open in another window is faded, the purple title of OpenCode in a terminal is not, though its logo is.' },
      await box());
    await slTheme(THEMES.hcDark);
    d = await drawn();
    judge('hcDark', d, { tint: false });
    dim = dimmed(d);
    check(readable(dim) && Number(d.css.termLogo) === 0.7 && Number(d.css.termOpacity) === 1,
      'hcDark: in a high contrast theme the title and the time of a row open somewhere else are dimmed, keeping at least 4.5:1, its logo is faded less, and a coloured title is not faded at all', Object.assign({ dim }, d.css));
    await tints('hcDark');
    await look('sessions-stripes-hc-dark', { expect: 'The same close view in the dark high contrast theme, on black: the stripe of Fix the sessions page filter is a solid blue that is easy to see, the hollow stripes of OpenCode in a terminal and Open in another window are outlined in the same blue, the title of Open in another window is fainter than the other titles and the purple title of OpenCode in a terminal is not faded, both easy to read against the black; the UNGROUPED band has the theme\'s lines above and below it, and the row in front has a dark blue tint.' },
      await box());
    await slTheme(THEMES.hcLight);
    d = await drawn();
    judge('hcLight', d, { tint: false });
    dim = dimmed(d);
    check(readable(dim) && Number(d.css.termLogo) === 0.7 && Number(d.css.termOpacity) === 1, 'hcLight: the light high contrast theme does the same', Object.assign({ dim }, d.css));
    await tints('hcLight');
    await look('sessions-stripes-hc-light', { expect: 'In the light high contrast theme, on white: a solid dark blue stripe on Fix the sessions page filter, easy to see, hollow stripes of the same blue on OpenCode in a terminal and Open in another window.' },
      await box());
    await slTheme(THEMES.dark);
    await slRowLoc(SLT.ocTerm).click({ button: 'right' });
    await slMenu();
    await slItem('Title Color').hover({ position: { x: 10, y: 8 } });
    await slItem('Default', true).click();
    await slWait((r) => !(slFind(r, SLT.ocTerm) || {}).color);
  });

  /* Ungrouped puts the open conversations first, by 15-minute slot of their last message with each slot keeping its
     order, and the closed ones after them by last message; no row moves while the pointer is on the sections or the
     arrow keys are on a row. */
  await step('sessions-order', async () => {
    needs('sessions-rows');
    otherWindow(['sl-other']);
    await showSessions('agentTower.sessions');
    await slAway();
    const FRESH = 'A conversation started just now';
    const CLOSED = [SLT.cc, SLT.bg, SLT.oc, SLT.perm, SLT.ask, SLT.askrun, SLT.unread, SLT.quiet, SLT.ccStop, SLT.weeks, SLT.month];
    const isOpen = (r) => r.stripe === 'here' || r.stripe === 'elsewhere';
    const ungrouped = async () => (await slRows()).filter((r) => r.section === 'ungrouped');
    const order = async () => (await ungrouped()).map((r) => r.title);
    /* Titles of the Codex rows open in another window, whose times the test sets, in the layer under the row open here;
       OpenCode in a terminal is in that layer too, but belongs to another agent. */
    const mine = async () => (await ungrouped()).filter((r) => r.stripe === 'elsewhere' && r.title !== SLT.ocTerm).map((r) => r.title);
    const closedOnes = async () => (await ungrouped()).filter((r) => !isOpen(r)).map((r) => r.title);
    const timeOf = (title) => sl.evaluate((t) => { const r = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].find((x) => x.querySelector('.sl-title').textContent === t);
      return r ? r.querySelector('.sl-time').textContent : null; }, title);
    /* Sets a Codex conversation's time and waits until the row shows it, then a moment more for the order. */
    const setTime = async (id, title, at) => {
      const was = await timeOf(title);
      await patch(id, { lastActiveAt: at });
      const seen = await until(async () => (await timeOf(title)) !== was, 10000, 300);
      await sleep(500);
      return !!seen;
    };
    const first = await ungrouped();
    check(sameList(first.map((r) => r.title), [SLT.run, SLT.ocTerm, SLT.other, ...CLOSED]) && first.slice(0, 3).every(isOpen) && !first.slice(3).some(isOpen),
      'the step starts from the order sessions-rows found', first.map((r) => [r.title, r.stripe, r.dot]));

    /* Two of the list's 15-minute slots on this machine's clock, the newer one starting at least half an hour before now.
       The slots are tried on two rows open in another window, Quiet for a month as well as Open in another window, so
       that both are in the same layer, under Fix the sessions page filter, which is open here. */
    const slotOf = (ms) => { const d = new Date(ms); return ms - ((d.getMinutes() % 15) * 60e3 + d.getSeconds() * 1e3 + d.getMilliseconds()); };
    const newer = slotOf(Date.now()) - 30 * 60e3, older = newer - 15 * 60e3;
    const away = ['sl-other', 'sl-month'];
    otherWindow(away);
    await patch('sl-month', {});
    const opened = await until(async () => { const m = await mine(); return m.includes(SLT.month) && m; }, 10000, 300);
    await sleep(500);
    otherWindow(away);
    const moved = !!opened && await setTime('sl-other', SLT.other, older + 120e3) && await setTime('sl-month', SLT.month, older + 180e3);
    check(moved && sameList(await mine(), [SLT.month, SLT.other]) && (await order())[0] === SLT.run,
      'set up: both rows open in another window, in one slot, Quiet for a month first as it moved up into it from an older one; the row open here stays above them', await order());
    otherWindow(away);
    await setTime('sl-other', SLT.other, older + 360e3);
    check(sameList(await mine(), [SLT.month, SLT.other]), 'a newer message in the same slot moves no row', await order());
    otherWindow(away);
    await setTime('sl-other', SLT.other, newer + 300e3);
    otherWindow(away);
    await setTime('sl-month', SLT.month, newer + 120e3);
    check(sameList(await mine(), [SLT.month, SLT.other]),
      'a row whose new message falls in a newer slot goes first in that slot', await order());
    /* As when Quiet for a month is closed in the other window. */
    otherWindow(['sl-other']);
    await setTime('sl-month', SLT.month, newer + 540e3);
    const down = await until(async () => { const c = await closedOnes(); return c.includes(SLT.month) && c; }, 10000, 300);
    const below = await closedOnes();
    check(!!down && sameList(await mine(), [SLT.other]) && below.indexOf(SLT.month) === below.indexOf(SLT.quiet) + 1 && below.indexOf(SLT.ccStop) === below.indexOf(SLT.month) + 1,
      'closed in the other window, Quiet for a month moves down among the closed rows to the place of its last message, under Nothing going on and above Claude Code, stopped', await order());
    otherWindow(away);
    await patch('sl-month', {});
    const back = await until(async () => { const m = await mine(); return m.includes(SLT.month) && m; }, 10000, 300);
    await sleep(500);
    check(!!back && sameList(await mine(), [SLT.other, SLT.month]),
      'opened again, Quiet for a month goes last in its slot, under Open in another window, though its message is the newer one', await order());
    await slAway();
    await look('sessions-order-slots', { expect: 'The first four rows of UNGROUPED have a stripe at their start, in this order: Fix the sessions page filter, OpenCode in a terminal, Open in another window, Quiet for a month. Fix the sessions page filter has a solid blue stripe and a blue tint; the other three have an outlined stripe and are dimmed. The last two say between about 20 and 45 minutes, Quiet for a month a few minutes less than Open in another window (such as 26m and 30m). The rows without a stripe follow, from A Claude Code conversation down.' },
      sidebarBox());
    otherWindow(['sl-other']);
    await setTime('sl-month', SLT.month, slAt - 30 * DAY);
    await setTime('sl-other', SLT.other, slAt - 420e3);
    const firstThree = (await order()).slice(0, 3);
    check(sameList(await closedOnes(), CLOSED) && firstThree[0] === SLT.run && sameList(firstThree.slice(1).sort(), [SLT.ocTerm, SLT.other].sort()),
      'with the times put back, the closed rows are as they were, and Fix the sessions page filter is first, then the two rows open elsewhere', await order());

    const held = await order();
    await slRowLoc(SLT.quiet).hover();
    await patch('sl-weeks', { lastActiveAt: Date.now() });
    const seen = await until(async () => (await timeOf(SLT.weeks)) === 'now', 10000, 300);
    await sleep(500);
    const still = await order();
    check(!!seen && sameList(still, held), 'while the pointer rests on a row, a row with a new message keeps its place', { held, still });
    await src('src.set(src.conversations().concat([arg])); return true;', conv('sl-fresh', FRESH, 'idle', 'stopped', false, { running: false, lastActiveAt: Date.now() }));
    const fresh = await slWait((r) => slFind(r, FRESH, 'ungrouped'));
    const withNew = fresh && fresh.filter((r) => r.section === 'ungrouped').map((r) => r.title);
    const newClosed = fresh && fresh.filter((r) => r.section === 'ungrouped' && !isOpen(r)).map((r) => r.title);
    check(!!withNew && newClosed[0] === FRESH && sameList(withNew.filter((t) => t !== FRESH), held),
      'a new conversation still shows up first among the closed rows, and the rest keep their places', withNew);
    /* The new row pushed the rows under it down, out from under the pointer. */
    await slRowLoc(SLT.quiet).hover();
    await sleep(300);
    await look('sessions-order-held', { pointer: true, expect: 'The list, scrolled to show Nothing going on, the row under the pointer: it is highlighted, with its buttons in place of its time (a hover box may show beside it). Near the end of UNGROUPED, Quiet for three weeks shows the time now at its right, yet it is still in its old place under Claude Code, stopped, rather than at the top of the rows without a stripe. The first rows of UNGROUPED may be scrolled out of view.' },
      sidebarBox());
    /* A conversation that opens in another window, or closes there, while the rows are held moves at once to the rows
       open elsewhere or to the rest: held, it would stand among rows of another layer. The other rows stay where they
       are held, Quiet for three weeks among them, whose new message would put it at the top of the rows without a
       stripe. */
    const others = (u) => u.map((r) => r.title).filter((t) => t !== SLT.perm);
    const heldOthers = (withNew || []).filter((t) => t !== SLT.perm);
    await slRowLoc(SLT.quiet).hover();
    otherWindow(['sl-other', 'sl-perm']);
    await patch('sl-perm', {});
    const openedHeld = await until(async () => { const u = await ungrouped(); const i = u.findIndex((r) => r.title === SLT.perm);
      return i >= 0 && isOpen(u[i]) && u.slice(0, i).every(isOpen) ? u : null; }, 10000, 300);
    check(!!openedHeld, 'while the pointer rests on a row, a conversation that opens in another window moves up among the rows open somewhere at once',
      (openedHeld || await ungrouped()).map((r) => [r.title, r.stripe]));
    check(!!openedHeld && sameList(others(openedHeld), heldOthers), 'and the other rows stay in their held places',
      { held: heldOthers, now: others(openedHeld || await ungrouped()) });
    otherWindow(['sl-other']);
    await patch('sl-perm', {});
    const shutHeld = await until(async () => { const u = await ungrouped(); const i = u.findIndex((r) => r.title === SLT.perm);
      return i >= 0 && !isOpen(u[i]) && !u.slice(i).some(isOpen) ? u : null; }, 10000, 300);
    check(!!shutHeld, 'and closed there again, it moves back down among the closed rows at once, the pointer still on the list',
      (shutHeld || await ungrouped()).map((r) => [r.title, r.stripe]));
    check(!!shutHeld && sameList(others(shutHeld), heldOthers), 'and the other rows stay in their held places',
      { held: heldOthers, now: others(shutHeld || await ungrouped()) });
    await slAway();
    const after = await until(async () => { const c = await closedOnes(); return c[0] === FRESH && c[1] === SLT.weeks && c; }, 5000, 200);
    check(!!after, 'once the pointer moves off the sections, to the blank strip above the New bar, the closed rows take the order of their last messages', after || await order());
    await look('sessions-order-after', { expect: 'The list with the pointer gone from the rows. The first three rows of UNGROUPED are the conversations open somewhere, each with a stripe at its start: Fix the sessions page filter, then OpenCode in a terminal and Open in another window in either order. Below them, the first rows without a stripe are A conversation started just now and then Quiet for three weeks, which says now and has its feature-x badge and red · 2 processes; the running ones, with green dots, come further down by their last message.' },
      sidebarBox());

    await slAway();
    await sl.locator('.sl-root').focus();
    await page.keyboard.press('ArrowDown');
    const keyed = await order();
    await patch('sl-perm', { lastActiveAt: Date.now() });
    const seen2 = await until(async () => (await timeOf(SLT.perm)) === 'now', 10000, 300);
    await sleep(500);
    check(!!seen2 && sameList(await order(), keyed), 'the rows also stay put while the arrow keys are on a row', await order());
    await page.keyboard.press('Escape');
    const let2 = await until(async () => { const c = await closedOnes(); return c[0] === SLT.perm && c; }, 5000, 200);
    check(!!let2, 'and after Esc takes the highlight off that row, they take the new order', let2 || await order());

    await slAway();
    const pin = async (title, label) => { await page.mouse.move(5, 5); await slRowLoc(title).click({ button: 'right' }); await slMenu(); await slItem(label).click(); };
    const unpinned = await order();
    await pin(SLT.quiet, 'Pin');
    await slWait((r) => (slFind(r, SLT.quiet, 'ungrouped') || {}).pinned);
    await pin(SLT.other, 'Pin');
    const pinned = await slWait((r) => (slFind(r, SLT.other, 'ungrouped') || {}).pinned && r);
    await slAway();
    await sleep(500);
    check(!!pinned && sameList(await order(), unpinned), 'pinning an open row or a closed one moves neither', { unpinned, now: await order() });
    await pin(SLT.quiet, 'Unpin');
    await pin(SLT.other, 'Unpin');
    await slWait((r) => !(slFind(r, SLT.quiet, 'ungrouped') || {}).pinned && !(slFind(r, SLT.other, 'ungrouped') || {}).pinned);

    await src('src.set(src.conversations().filter((c) => c.sessionId !== arg)); return true;', 'sl-fresh');
    await patch('sl-weeks', { lastActiveAt: slAt - 21 * DAY });
    await patch('sl-perm', { lastActiveAt: slAt - 180e3 });
    await slAway();
    check(!!await slWait((r) => !slFind(r, FRESH) && sameList(r.filter((x) => x.section === 'ungrouped' && !isOpen(x)).map((x) => x.title), CLOSED)),
      'at the end of the step the closed rows are back in the order it started with', await order());
  });

  await step('sessions-hover', async () => {
    needs('sessions-rows');
    otherWindow(['sl-other']);
    await showSessions('agentTower.sessions');
    await slRowLoc(SLT.other).hover();
    const said = await until(async () => { const t = await slHover(); return /Open in the VS Code window "proj-b \[SSH: host-b\]"/.test(t) && t; }, 5000, 200);
    check(!!said && /Session ID: sl-other/.test(said) && /Ungrouped/.test(said), 'the hover box of a conversation open in another window names that window, the section and the session id', said || await slHover());
    /* Hovered, the row keeps its name, and the buttons drawn in place of its time keep theirs. */
    const hoveredName = await sl.evaluate((t) => {
      const r = [...document.querySelectorAll('.sl-row')].find((x) => x.querySelector('.sl-title').textContent === t);
      return r ? { name: r.getAttribute('aria-label') || '', time: r.querySelector('.sl-time').textContent,
        buttons: [...r.querySelectorAll('.sl-act:not(.sl-hidden)')].map((b) => b.getAttribute('aria-label') || '') } : null;
    }, SLT.other);
    check(!!hoveredName && !!hoveredName.time && hoveredName.name === `Open in another VS Code window, ${SLT.other}, ${hoveredName.time}`
      && hoveredName.buttons.includes('Pin') && hoveredName.buttons.includes('Archive') && hoveredName.buttons.every(Boolean),
    'hovered, that row\'s name for a screen reader is still Open in another VS Code window, its title and its time, and its buttons keep their names', hoveredName);
    await look('sessions-hover', { pointer: true, expect: 'A hover box next to the row Open in another window (under it, or above it when there is no room below), saying Codex · Ungrouped, the session ID sl-other, when it started and when it was last active on two lines, and Open in the VS Code window "proj-b [SSH: host-b]".' }, sidebarBox());
    await page.mouse.move(5, 5);
    await sleep(300);
    await slRowLoc(SLT.ocTerm).hover();
    const term = await until(async () => { const t = await slHover(); return /Runs in terminal pts\/3/.test(t) && t; }, 5000, 200);
    check(!!term && /opencode in \/work\/expense-tracker/.test(term) && /A turn is running/.test(term), 'and the hover box of one running in a terminal names the terminal, what the agent says of it, and what its dot means', term || await slHover());
    await page.mouse.move(5, 5);
    await sleep(300);
    /* A row's supervisors from stewardsOf(); the hover uses VS Code's display language, English in these tests. */
    await src('return src.setStewards(arg);', { 'codex:sl-quiet': [
      { sourceId: 'claude-code', sessionId: 'sup-lead', title: 'Plus supervisor', lead: true },
      { sourceId: 'claude-code', sessionId: 'sup-watch', title: 'Night watch', lead: false }] });
    try {
      await sleep(800);
      await slRowLoc(SLT.quiet).hover();
      const sups = await until(async () => { const t = await slHover(); return /Session ID: sl-quiet/.test(t || '') && t; }, 5000, 200);
      check(!!sups && sups.split('\n').includes('Supervisors: Plus supervisor (lead, not open); observing: Night watch (not open)'),
        'a supervised row\'s hover box names its supervisors on one line, lead first, each marked "not open" when no window shows it', sups || await slHover());
      if (sups) await look('sessions-hover-supervisors', { pointer: true, expect: 'A hover box next to the row Nothing going on, under it or above it, with the row\'s details, the session ID sl-quiet among them, and on a line of its own Supervisors: Plus supervisor (lead, not open); observing: Night watch (not open).' }, sidebarBox());
    } finally {
      await src('return src.setStewards(arg);', {});
      await page.mouse.move(5, 5);
      await sleep(300);
    }
    const tipOf = async (title, act) => {
      await slRowLoc(title).hover();
      await slRowLoc(title).locator(`.sl-act[data-act="${act}"]`).hover();
      return until(async () => { const t = await slHover(); return t && !/Session ID/.test(t) && t; }, 3000, 100);
    };
    const tips = [];
    for (const act of ['pin', 'rename', 'archive']) tips.push(await tipOf(SLT.quiet, act));
    check(sameList(tips, ['Pin', 'Rename', 'Archive']), 'resting the pointer on a row\'s button shows what the button does, not the conversation\'s details', tips);
    await look('sessions-button-tip', { pointer: true, expect: 'The row Nothing going on with its buttons showing at the right, the pointer on the archive button, and a small box under that button, or above it since the row is at the bottom of the list, that says Archive and nothing else.' }, sidebarBox());
    await page.mouse.move(5, 5);
    await slRowLoc(SLT.quiet).click({ button: 'right' });
    await slMenu();
    await slItem('Pin').click();
    await slWait((r) => (slFind(r, SLT.quiet, 'ungrouped') || {}).pinned);
    const unpinTip = await tipOf(SLT.quiet, 'unpin');
    check(unpinTip === 'Unpin', 'and on a pinned row the same button says Unpin', unpinTip);
    await page.mouse.move(5, 5);
    await slRowLoc(SLT.quiet).click({ button: 'right' });
    await slMenu();
    await slItem('Unpin').click();
    await slWait((r) => !(slFind(r, SLT.quiet, 'ungrouped') || {}).pinned);
    await page.mouse.move(5, 5);
  });

  /* What shows() finds may be in a sidebar or in a tab behind another one that sessionForTab could not match, so the
     hover names the sidebar only when the source's shownIn says so. */
  await step('sessions-place', async () => {
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    /* The hover box is filled when the pointer enters the row, so each try moves the pointer off the row and back. */
    const placeSaid = async (place, want) => {
      await src('return src.showIn(arg[0], arg[1], arg[2]);', ['opencode', ['oc-1'], place]);
      if (!await slWait((r) => (slFind(r, SLT.oc) || {}).stripe === 'here')) return null;
      let last = '';
      const got = await until(async () => {
        await page.mouse.move(5, 5);
        await sleep(200);
        await slRowLoc(SLT.oc).hover();
        last = await until(async () => { const t = await slHover(); return /Open in this window/.test(t) && t; }, 2000, 100) || '';
        return want(last) && last;
      }, 10000, 300);
      return got || last;
    };
    const plain = (t) => /Open in this window/.test(t) && !/in the sidebar/.test(t);
    const none = await placeSaid({}, plain);
    check(plain(none || ''), 'a conversation that shows() finds, with no place given, gets the solid stripe, and its hover says Open in this window and no place', none || await slHover());
    const side = await placeSaid({ 'oc-1': 'sidebar' }, (t) => /Open in this window, in the sidebar/.test(t));
    check(/Open in this window, in the sidebar/.test(side || ''), 'when shownIn answers sidebar, the hover says Open in this window, in the sidebar', side || await slHover());
    const tab = await placeSaid({ 'oc-1': 'tab' }, plain);
    check(plain(tab || ''), 'and when it answers tab, for a tab sessionForTab could not match, the hover does not name the sidebar', tab || await slHover());
    await page.mouse.move(5, 5);
    await src('return src.showIn(arg[0], arg[1], arg[2]);', ['opencode', [], {}]);
    check(!!await slWait((r) => (slFind(r, SLT.oc) || {}).stripe !== 'here'), 'once the source no longer shows it, the row is not open here');
  });

  /* A source can learn a tab's conversation after the tab opened, and reports it with onDidFocus only. */
  await step('sessions-late-tab', async () => {
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    check(!!await slWait((r) => (slFind(r, SLT.run) || {}).stripe === 'here'), 'the conversation in its tab is open here');
    await src('return src.forgetTab(arg);', 'sl-run');
    check(!!await slWait((r) => (slFind(r, SLT.run) || {}).stripe !== 'here'), 'while its source answers \'\' for its tab, the row is not open here');
    const at = Date.now();
    await src('return src.knowTab(arg);', 'sl-run');
    const back = await slWait((r) => (slFind(r, SLT.run) || {}).stripe === 'here', 5000);
    check(!!back, 'once the source learns the tab\'s conversation and fires onDidFocus, the row is open here again within seconds rather than at the list\'s next 30-second check', `${Date.now() - at} ms`);
    if (!back) await src('return src.knowTab(arg);', 'sl-run');
  });

  await step('sessions-actions', async () => {
    needs('sessions-rows');
    otherWindow(['sl-other']);
    await showSessions('agentTower.sessions');
    const ungroupedNow = async () => (await slRows()).filter((x) => x.section === 'ungrouped').map((x) => x.title);
    const toView = (titles) => sl.evaluate((ts) => { const rows = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')];
      const r = rows.filter((x) => ts.includes(x.querySelector('.sl-title').textContent)); if (r.length) r[r.length - 1].scrollIntoView({ block: 'end' }); if (r.length) r[0].scrollIntoView({ block: 'nearest' }); }, titles);
    await slAway();
    await sleep(500);
    const unpinned = await ungroupedNow();
    await slAct(SLT.quiet, 'pin');
    const pinned = await slWait((r) => (slFind(r, SLT.quiet) || {}).pinned);
    await slAway();
    await sleep(500);
    check(!!pinned && sameList(await ungroupedNow(), unpinned), 'clicking a row\'s pin button pins it without moving the row', { unpinned, now: await ungroupedNow() });
    const pinPaint = () => sl.evaluate((t) => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--vscode-charts-purple, #b180d7)';
      document.body.appendChild(probe);
      const purple = getComputedStyle(probe).color;
      probe.remove();
      const rows = [...document.querySelectorAll('.sl-row')];
      const row = rows.find((r) => r.querySelector('.sl-title').textContent === t);
      const other = rows.find((r) => r !== row && r.querySelector('.sl-act[data-act="pin"]:not(.sl-hidden)'));
      const body = row && row.querySelector('.sl-pinned svg path:nth-child(2)');
      return { purple, pinned: row ? getComputedStyle(row.querySelector('.sl-pinned')).color : '', filled: body ? getComputedStyle(body).fill : '',
        unpin: row ? getComputedStyle(row.querySelector('.sl-act[data-act="unpin"]')).color : '',
        pin: other ? getComputedStyle(other.querySelector('.sl-act[data-act="pin"]')).color : '' };
    }, SLT.quiet);
    const purplePin = (p) => !!p && p.pinned === p.purple && !!p.filled && p.filled !== 'none' && p.unpin === p.purple && !!p.pin && p.pin !== p.purple;
    const paintDark = await pinPaint();
    check(purplePin(paintDark), 'a pinned row\'s pin is filled in the theme\'s purple and so is its Unpin button, while another row\'s Pin button keeps the plain colour', paintDark);
    await slRowLoc(SLT.perm).hover();
    await sleep(300);
    const ringsDark = await slRings();
    check(ringsDark.lit >= 1 && !ringsDark.off.length, 'a dot\'s ring is in the colours of what lies under it (the row, its section, the list), also on the row under the pointer and the one in front', ringsDark);
    await slAway();
    await toView([SLT.quiet, SLT.ccStop]);
    await sleep(300);
    await look('sessions-pinned-dark', { expect: 'The list in a dark theme. In Ungrouped, Nothing going on sits just above Claude Code, stopped, below the rows with a stripe and the newer rows without one. It has a small pin at its right end, filled in purple. No other row in view has a pin; the rows further down may be scrolled out of view.' }, sidebarBox());
    await toView([SLT.quiet, SLT.ccStop]);
    await slRowLoc(SLT.quiet).hover();
    await sleep(500);
    await look('sessions-unpin-dark', { pointer: true, expect: 'The pointer is on Nothing going on in Ungrouped, just above Claude Code, stopped. Its buttons show at the right: an Unpin button (a pin with a line through it) drawn in purple, then a pencil and an archive box in the plain colour of the other icons.' }, sidebarBox());
    await page.mouse.move(5, 5);
    await theme(THEMES.light);
    await showSessions('agentTower.sessions');
    await sleep(800);
    const paintLight = await pinPaint();
    check(purplePin(paintLight), 'and in a light theme the same, in that theme\'s purple', paintLight);
    await slRowLoc(SLT.perm).hover();
    await sleep(300);
    const ringsLight = await slRings();
    check(ringsLight.lit >= 1 && !ringsLight.off.length, 'and so is a dot\'s ring in a light theme', ringsLight);
    await slAway();
    await toView([SLT.quiet, SLT.ccStop]);
    await sleep(300);
    await look('sessions-pinned-light', { expect: 'The same list in a light theme. The pin on Nothing going on is a darker purple and stands out on the light background.' }, sidebarBox());
    await theme(THEMES.dark);
    await showSessions('agentTower.sessions');
    await sleep(800);
    /* Three pinned rows whose times read some minutes, 4d and 21d: their pins line up in one column. */
    await patch('sl-month', { lastActiveAt: Date.now() - 4 * DAY });
    for (const t of [SLT.month, SLT.weeks]) await slAct(t, 'pin');
    const pinsAt = async () => sl.evaluate((ts) => ts.map((t) => {
      const r = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].find((x) => x.querySelector('.sl-title').textContent === t);
      const pin = r && r.querySelector('.sl-pinned');
      return pin && !pin.classList.contains('sl-hidden') ? [r.querySelector('.sl-time').textContent, Math.round(pin.getBoundingClientRect().right)] : null;
    }), [SLT.quiet, SLT.month, SLT.weeks]);
    /* Off the rows, so that none shows its buttons in place of its time. */
    await slAway();
    await toView([SLT.quiet, SLT.month, SLT.weeks]);
    const column = await until(async () => { const p = await pinsAt(); return p.every(Boolean) && /^\d+m$/.test(p[0][0]) && p[1][0] === '4d' && p[2][0] === '21d' && p; }, 8000, 300) || await pinsAt();
    await sleep(300);
    await look('sessions-pin-column', { expect: 'Three rows of Ungrouped are pinned, each in its place by its time: Nothing going on (a few minutes, such as 9m), and after Claude Code, stopped, the last two rows Quiet for a month (4d) and Quiet for three weeks (21d). Their purple pins stand in one column whether the time after the pin is two or three characters wide. On Quiet for three weeks, whose title is cut short, the red · 2 processes is whole before its pin; the feature-x badge is either whole or left out altogether, never cut.' }, sidebarBox());
    check(column.every(Boolean) && new Set(column.map((x) => x && x[1])).size === 1, 'the three pins are at the same x', column);
    /* The pinned row with a worktree badge, whose title is cut short, still shows its whole count of processes. */
    const procs = await sl.evaluate((t) => {
      const r = [...document.querySelectorAll('.sl-row')].find((x) => x.querySelector('.sl-title').textContent === t);
      const p = r && r.querySelector('.sl-procs'), pin = r && r.querySelector('.sl-pinned');
      if (!p || !pin) return null;
      const pr = p.getBoundingClientRect();
      return { text: p.textContent, right: Math.round(pr.right), pinLeft: Math.round(pin.getBoundingClientRect().left), whole: p.scrollWidth <= p.clientWidth + 1 };
    }, SLT.weeks);
    check(!!procs && procs.text === '· 2 processes' && procs.whole && procs.right <= procs.pinLeft + 1,
      'a pinned row whose title is cut short keeps its · 2 processes whole before the pin; its badge gives way instead', procs);
    const pinnedMarks = await slMarkStates();
    check(!slMarkFaults(pinnedMarks).length,
      'no row cuts a badge or its count of processes; a badge is left out only where it would not fit beside the shortest title, and the title takes back its room', slMarkFaults(pinnedMarks));
    await Promise.all([patch('sl-quiet', { unseen: true }), patch('sl-unread', { unseen: true })]);
    await slAway();
    await toView([SLT.unread, SLT.quiet, SLT.month, SLT.weeks]);
    const mailCols = () => sl.evaluate(() => {
      const rows = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].filter((r) => r.offsetParent);
      const box = (e) => e.getBoundingClientRect();
      const spread = (xs) => (xs.length ? Math.round((Math.max(...xs) - Math.min(...xs)) * 10) / 10 : null);
      const mails = rows.map((r) => r.querySelector('.sl-unread svg')).filter(Boolean);
      const pins = rows.map((r) => r.querySelector('.sl-pinned:not(.sl-hidden)')).filter(Boolean);
      return { unread: mails.map((m) => m.closest('.sl-row').querySelector('.sl-title').textContent), mails: spread(mails.map((m) => box(m).left)),
        beforeTime: mails.every((m) => { const gap = box(m.closest('.sl-row').querySelector('.sl-time')).left - box(m).right; return gap >= -0.5 && gap <= 8; }),
        pinFirst: mails.every((m) => { const p = m.closest('.sl-row').querySelector('.sl-pinned:not(.sl-hidden)'); return !p || box(p).right <= box(m).left + 0.5; }),
        pins: pins.length, pinSpread: spread(pins.map((p) => box(p).left)) };
    });
    const pinMail = await until(async () => { const c = await mailCols(); return c.unread.includes(SLT.quiet) && c.unread.includes(SLT.unread) && c; }, 8000, 300) || await mailCols();
    check(pinMail.unread.includes(SLT.quiet) && pinMail.unread.includes(SLT.unread) && pinMail.mails <= 1 && pinMail.beforeTime && pinMail.pinFirst,
      'a pinned row with a reply not read has its bell after its pin and right before the time, in line with the other bells', pinMail);
    check(pinMail.pins === 3 && pinMail.pinSpread <= 1, 'and the pinned rows without a bell keep room for one, so that the three pins stay in one column', pinMail);
    await sleep(300);
    await look('sessions-pinned-unread', { expect: `The list, scrolled so that ${SLT.unread} and the three pinned rows are in view, the pointer on none of them. ${SLT.unread} (not pinned) has a small bell right before its time. ${SLT.quiet} is pinned and has a reply not read: its purple pin, its bell and its time, the bell in line with the bell of ${SLT.unread}. ${SLT.month} and ${SLT.weeks} are pinned with no bell: a blank as wide as a bell between the pin and the time, so that all three purple pins stand in one column.` },
      sidebarBox());
    await patch('sl-quiet', { unseen: false });
    check(!!await until(() => sl.evaluate((ts) => [...document.querySelectorAll('.sl-row')].filter((x) => ts.includes(x.querySelector('.sl-title').textContent))
      .every((r) => getComputedStyle(r.querySelector('.sl-mail')).display === 'none'), [SLT.quiet, SLT.month, SLT.weeks]), 8000, 300),
    'and once it is read, no pinned row keeps room for a bell');
    await slChoose('pinned');
    const pinnedOnly = await slWait((r) => sameList(r.filter((x) => x.shown && x.section !== 'closed').map((x) => x.title).sort(), [SLT.quiet, SLT.month, SLT.weeks].sort()) && r);
    const pinChoice = await slChoices();
    const pinLast = await sl.evaluate(() => { const b = [...document.querySelectorAll('.sl-ctx-filter [data-filter]')]; return b.length > 0 && b[b.length - 1].dataset.filter === 'pinned'; });
    check(!!pinnedOnly && pinLast && !!pinChoice && pinChoice.pinned.n === 3 && pinChoice.pinned.on && Object.entries(pinChoice).every(([k, c]) => c.on === (k === 'pinned')),
      'Pinned, the last choice of the filter menu, keeps only the pinned conversations and counts 3', { pinChoice, pinLast, shown: (pinnedOnly || await slRows()).filter((x) => x.shown).map((x) => x.title) });
    await slAway();
    await look('sessions-pinned-filter', { expect: 'The filter menu open at the top right of the list, under the filter button: Active, a line, the heading Status over Needs input, Working and Completed, a line, the heading Tabs over Open and Closed, a line, then Pinned. Each choice has a square box at its start and its count at its end. Only Pinned is ticked: its box is filled in the button colour with a light tick, and its count reads 3. Beside the menu, which covers their ends, the list holds only these three rows, in any order: Quiet for three weeks, Quiet for a month and Nothing going on.' }, sidebarBox());
    await slUnfilter();
    for (const t of [SLT.month, SLT.weeks]) await slAct(t, 'unpin');
    await patch('sl-month', { lastActiveAt: Date.now() - 30 * DAY });
    await slAct(SLT.unread, 'rename');
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Review the archive sweep');
    await page.keyboard.press('Enter');
    const renamed = await until(async () => (await src('return src.conversations();')).some((c) => c.sessionId === 'sl-unread' && c.title === 'Review the archive sweep' && c.renamedBy === 'user'), 10000, 300);
    check(!!renamed && !!await slWait((r) => slFind(r, 'Review the archive sweep')), 'Rename edits the title in place, and the agent is asked to rename it as the user\'s');
    await slRowLoc(SLT.quiet).click({ button: 'right' });
    const menu = await slMenu();
    check(!!menu && ['Open in Tab', 'Rename', 'Title Color', 'Unpin', 'New Group from Conversation', 'Mark as Unread', 'Archive'].every((x) => menu.includes(x))
      && !menu.includes('Add to Group') && !menu.includes('Delete...'),
    'a row\'s menu offers to open, rename, set a title colour, unpin, make a new group, mark unread and archive; it has no Add to Group while there is no group, and no Delete while it is pinned', menu);
    check(!!menu && menu[0] === 'Resume Session' && !menu.includes('Switch to Session'), 'a closed conversation\'s menu starts with Resume Session, as in the Claude Code panel', menu);
    await slItem('Title Color').click();
    await slItem('Green', true).click();
    check(!!await slWait((r) => /charts-green/.test((slFind(r, SLT.quiet) || {}).color || '')), 'Title Color colours the title');
    await slRowLoc(SLT.run).click({ button: 'right' });
    const own = await slMenu();
    check(!!own && own.includes('Pause Goal'), 'an agent\'s own action is in the menu of the rows it names', own);
    await slItem('Pause Goal').click();
    check(!!await until(async () => (await calls('codex')).some((c) => c[0] === 'goal.pause' && sameList(c[1], ['sl-run'])), 8000, 300), 'and goes to that agent');
    await slRowLoc(SLT.ask).click();
    check(!!await frontIs(SLT.ask), 'clicking a conversation opens it in a tab');
    /* The list marks the row open here at its next refresh after the tab opens. */
    await slWait((r) => (slFind(r, SLT.ask) || {}).stripe === 'here');
    await slRowLoc(SLT.ask).click({ button: 'right' });
    const openMenu = await slMenu();
    check(!!openMenu && openMenu[0] === 'Switch to Session' && !openMenu.includes('Resume Session') && !openMenu.includes('Open in Tab'),
      'once it is open here, its menu starts with Switch to Session instead of Resume Session', openMenu);
    await look('sessions-switch-menu', { pointer: true, expect: 'A row menu over the Conversations list whose first item is Switch to Session, followed by a separator and items such as Rename and Title Color; no Open in Tab.' }, sidebarBox());
    await slItem('Switch to Session').click();
    check(!!await frontIs(SLT.ask), 'and Switch to Session keeps it in front');
    await slRowLoc(SLT.other).click();
    const told = await toastWith('which did not answer', 12000);
    check(!!told && !(await calls('codex')).some((c) => c[0] === 'open' && c[1][0] === 'sl-other'),
      'a conversation open in another window that does not answer is not also opened here, and a message says so', told);
    await clearToasts();
    await slRowLoc(SLT.quiet).click({ modifiers: ['ControlOrMeta'] });
    await slRowLoc(SLT.cc).click({ modifiers: ['ControlOrMeta'] });
    await slRowLoc(SLT.cc).click({ button: 'right' });
    const many = await slMenu();
    check(!!many && many.includes('Archive') && many.includes('New Group from Conversations') && !many.some((x) => /\d/.test(x))
      && !['Rename', 'Title Color', 'Copy Session ID', 'Switch to Session', 'Resume Session', 'Open in Tab', 'Open in Sidebar', 'Open in Agent Tower Chat'].some((x) => many.includes(x)),
      'Ctrl or Cmd and a click selects several conversations, of any agents, and the menu acts on them all: no counts, and no item for one conversation', many);
    await look('sessions-several-menu', { pointer: true, expect: 'Two rows of the Conversations list selected and a right-click menu over them with items for the selection alone, such as Pin, New Group from Conversations, Mark as Unread, Archive and Delete...: no Open in Tab, Open in Sidebar, Rename, Title Color, Copy Session ID or Fork Conversation, and no counts in the items.' }, sidebarBox());
    await slClose();
    await page.keyboard.press('Escape');
    check(!!await until(() => sl.evaluate(() => !document.querySelector('.sl-row.sl-selected')), 5000, 200), 'and Esc clears the selection');
    await sl.locator('.sl-root').focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    const hl = await sl.evaluate(() => { const r = document.querySelector('.sl-row.sl-hl'); return r && r.querySelector('.sl-title').textContent; });
    await page.keyboard.press('F2');
    const editingKey = await until(() => sl.evaluate(() => !!document.querySelector('.sl-title.sl-editing')), 5000, 200);
    await page.keyboard.press('Escape');
    check(!!hl && !!editingKey, 'the arrow keys move through the rows, and F2 renames the one they are on', hl);
    await slAct(SLT.quiet, 'archive');
    const arch = await slWait((r) => slFind(r, SLT.quiet, 'archived') && !slFind(r, SLT.quiet, 'ungrouped'));
    check(!!arch && !slFind(arch, SLT.quiet, 'archived').pinned, 'Archive moves it to Archived and unpins it', arch && slFind(arch, SLT.quiet));
    await slOpen('Archived sessions');
    await sl.evaluate(() => { const r = [...document.querySelectorAll('.sl-section[data-key="archived"] .sl-row')]; if (r.length) r[r.length - 1].scrollIntoView({ block: 'nearest' }); });
    /* Opening the section leaves the pointer on its header, and the scroll puts the last row under it. The page keeps
       that hover after the pointer leaves the page, so the pointer rests on the section's padding, where nothing has a
       hover look. */
    await sl.locator('.sl-section[data-key="archived"] .sl-list').hover({ position: { x: 1, y: 1 } });
    await sleep(300);
    /* agentTower.sessions.deleteArchived and deleteAfterDays stay at their defaults here, on and 90 days: changing one
       makes the list check at once what to archive and delete, which would archive Quiet for a month and Quiet for
       three weeks, just unpinned, and sessions-rules counts on finding them unarchived. The countdown at other
       settings is shot there. */
    await look('sessions-archived', { expect: 'The ARCHIVED SESSIONS section expanded under Ungrouped, listing Nothing going on (green title, no pin) ending with "90d left", and Archived long ago with the dark OpenCode logo ending with "30d left". Both times are grey, and their numbers line up.' }, sidebarBox());
    const unarchiveSpec = (which) => ({ pointer: true, expect: `The pointer is on Nothing going on in the ARCHIVED SESSIONS section, ${which}. At the right end are two buttons, Rename (a pencil) and Unarchive, a U-turn arrow pointing left drawn with lines as thin as the pencil. Unarchive is not an archive box with an arrow. The row's hover box, with its agent, session ID and times, may show beside it and cover the rows and the section header next to it.` });
    await slRowLoc(SLT.quiet, 'archived').hover();
    await sleep(500);
    await look('sessions-unarchive-dark', unarchiveSpec('in a dark theme'), sidebarBox());
    await page.mouse.move(5, 5);
    await theme(THEMES.light);
    await showSessions('agentTower.sessions');
    await sleep(800);
    await slRowLoc(SLT.quiet, 'archived').hover();
    await sleep(500);
    await look('sessions-unarchive-light', unarchiveSpec('in a light theme, the arrow dark on the light background'), sidebarBox());
    await page.mouse.move(5, 5);
    await theme(THEMES.dark);
    await showSessions('agentTower.sessions');
    await sleep(800);
    /* Renames an archived conversation, then puts its title back. */
    const archivedTitle = `${SLT.quiet}, renamed while archived`;
    const renameArchived = async (from, to) => {
      await slAct(from, 'rename', 'archived');
      await page.keyboard.press('ControlOrMeta+A');
      await page.keyboard.type(to);
      await page.keyboard.press('Enter');
      return until(async () => (await src('return src.conversations();')).some((c) => c.sessionId === 'sl-quiet' && c.title === to)
        && !!await slWait((r) => slFind(r, to, 'archived'), 3000), 10000, 300);
    };
    check(!!await renameArchived(SLT.quiet, archivedTitle), 'an archived conversation has the Rename button too; the rename reaches the agent and the conversation stays in Archived');
    check(!!await renameArchived(archivedTitle, SLT.quiet), 'and it can be renamed back the same way');
    await slAct(SLT.quiet, 'unarchive', 'archived');
    check(!!await slWait((r) => slFind(r, SLT.quiet, 'ungrouped')), 'Unarchive puts it back in Ungrouped');
  });

  await step('sessions-unread-open', async () => {
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    const envelope = (section) => sl.evaluate(([t, sec]) => [...document.querySelectorAll(`.sl-section[data-key="${sec}"] .sl-row`)]
      .some((r) => r.querySelector('.sl-title').textContent === t && !!r.querySelector('.sl-unread svg')), [SLT.quiet, section]);
    const markUnread = async () => {
      await slRowLoc(SLT.quiet, 'archived').click({ button: 'right' });
      await slMenu();
      await slItem('Mark as Unread').click();
      await page.mouse.move(5, 5);
      return !!await until(() => envelope('archived'), 8000, 200);
    };
    await slRowLoc(SLT.quiet).click();
    check(!!await frontIs(SLT.quiet), 'a conversation opened from the list is in front');
    /* Its row moves up into the rows open here once the list hears it is open, which can come after the tab is in front. */
    await slWait((r) => (slFind(r, SLT.quiet) || {}).stripe === 'here');
    await slAct(SLT.quiet, 'archive');
    await slWait((r) => slFind(r, SLT.quiet, 'archived'));
    await slOpen('Archived sessions');
    const shown = await markUnread();
    await sleep(3000);
    check(shown && await envelope('archived') && !!await frontIs(SLT.quiet),
      'marked unread from the list while in front, an archived conversation shows the bell and still has it three seconds later');
    const told = (await src('return src.state.seen.length;')) || 0;
    await slRowLoc(SLT.quiet, 'archived').click();
    check(!!await until(async () => !await envelope('archived'), 8000, 300), 'opening it from the list then clears the bell, though it was already in front');
    check(!!await until(async () => (await src('return src.state.seen;')).slice(told).some(([ids, seen]) => seen === true && ids.includes('sl-quiet')), 5000, 300),
      'and its agent is told it has been seen');
    await slRowLoc(SLT.ask).click();
    check(!!await frontIs(SLT.ask), 'with another conversation in front');
    const again = await markUnread();
    await slRowLoc(SLT.quiet, 'archived').click();
    check(again && !!await frontIs(SLT.quiet) && !!await until(async () => !await envelope('archived'), 8000, 300),
      'an archived conversation marked unread while another was in front loses the bell once it is opened from the list');
    await slAct(SLT.quiet, 'unarchive', 'archived');
    await slWait((r) => slFind(r, SLT.quiet, 'ungrouped'));
  });

  /* An archived conversation of each agent that is in use: open in a tab here (Codex), in its agent's sidebar here
     (Claude Code) and in a terminal (OpenCode). Archived, each shows the time since its last message rather than the
     time left; once the user writes in it, it goes back to Ungrouped. The three are added for this step and taken out
     at its end, so that the steps after it see the list they had. */
  await step('sessions-archived-in-use', async () => {
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    const R = { codex: 'Back in use in a tab', claude: 'Back in use in the sidebar', opencode: 'Back in use in a terminal' };
    const at = Date.now();
    const quiet = (id, title, more = {}) => conv(id, title, 'idle', 'stopped', false, Object.assign({ running: false, lastActiveAt: at - 3 * DAY, lastUserAt: at - 3 * DAY }, more));
    const mine = await src('return src.conversations();');
    const others = { claude: await src('return src.othersOf(arg);', 'claude'), opencode: await src('return src.othersOf(arg);', 'opencode') };
    const setOther = (which, list) => src('return src.setOther(arg[0], arg[1]);', [which, list]);
    await conversations([...mine, quiet('re-cx', R.codex)]);
    await setOther('claude', [...others.claude, quiet('re-cc', R.claude)]);
    const term = [{ kind: 'terminal', label: 'terminal pts/4', detail: ['opencode in /work/expense-tracker'], running: false }];
    await setOther('opencode', [...others.opencode, quiet('re-oc', R.opencode, { elsewhere: term })]);
    await openConv('re-cx');
    await src('return src.showIn(arg[0], arg[1]);', ['claude', ['re-cc']]);
    const listed = await slWait((r) => Object.values(R).every((t) => slFind(r, t, 'ungrouped')) && slFind(r, R.codex).stripe === 'here'
      && slFind(r, R.claude).stripe === 'here' && slFind(r, R.opencode).stripe === 'elsewhere');
    check(!!listed, 'three conversations in Ungrouped: open in a tab here, in the sidebar here and in a terminal', listed && listed.filter((x) => Object.values(R).includes(x.title)));
    for (const t of Object.values(R)) await slAct(t, 'archive');
    const archived = await slWait((r) => Object.values(R).every((t) => slFind(r, t, 'archived')));
    check(!!archived, 'Archive moves the three to Archived');
    await slOpen('Archived sessions');
    const timeOf = (t) => sl.evaluate((x) => {
      const r = [...document.querySelectorAll('.sl-section[data-key="archived"] .sl-row')].find((y) => y.querySelector('.sl-title').textContent === x);
      return r ? r.querySelector('.sl-time').textContent : '';
    }, t);
    const times = await until(async () => { const v = await Promise.all(Object.values(R).map(timeOf)); return v.every((x) => x === '3d') && v; }, 10000, 300);
    check(!!times, 'archived while in use, each row ends with the time since its last message, 3d, not with the time left before it is deleted',
      times || await Promise.all(Object.values(R).map(timeOf)));
    const hovers = [];
    for (const [t, why] of [[R.codex, 'it is open in this window'], [R.claude, 'it is open in this window'], [R.opencode, 'it is open in terminal pts/4']]) {
      await slRowLoc(t, 'archived').hover();
      hovers.push(await until(async () => { const h = await slHover(); return h.includes(`Not deleted while ${why}`) && h; }, 5000, 200));
    }
    check(hovers.every(Boolean), 'and the hover box of each says it is not deleted while it is open, here or in the terminal, with the date it is due', hovers);
    await page.mouse.move(5, 5);
    await sl.locator('.sl-section[data-key="archived"] .sl-list').hover({ position: { x: 1, y: 1 } });
    await sleep(300);
    await look('sessions-archived-in-use', { expect: 'The ARCHIVED SESSIONS section, open, with Back in use in a tab (blue Codex square), Back in use in the sidebar (orange Claude Code circle) and Back in use in a terminal (dark OpenCode square, dimmed, with an outlined stripe). The first two have the solid blue stripe of a conversation open in this window. All three end with "3d" in grey, and none of them says "left".' }, sidebarBox());
    /* The user writes in each: in the tab, in the sidebar, and in the terminal. */
    const wrote = Date.now();
    await patch('re-cx', { lastUserAt: wrote, lastActiveAt: wrote });
    await setOther('claude', [...others.claude, quiet('re-cc', R.claude, { lastUserAt: wrote, lastActiveAt: wrote })]);
    await setOther('opencode', [...others.opencode, quiet('re-oc', R.opencode, { lastUserAt: wrote, lastActiveAt: wrote, elsewhere: term })]);
    const back = await slWait((r) => Object.values(R).every((t) => slFind(r, t, 'ungrouped') && !slFind(r, t, 'archived')));
    check(!!back, 'once the user writes in it, each of the three leaves Archived for Ungrouped, as Unarchive takes it there',
      back ? back.filter((x) => Object.values(R).includes(x.title)) : await slRows().catch(() => null));
    await conversations(mine);
    await setOther('claude', others.claude);
    await setOther('opencode', others.opencode);
    await src('return src.showIn(arg[0], arg[1]);', ['claude', []]);
    await src('return src.close(arg);', 're-cx');
    check(!!await slWait((r) => !Object.values(R).some((t) => slFind(r, t))), 'the three are gone from the list again');
  });

  /* The one import of what an earlier list kept, into the record Agent Plus's list shares (src/session-list.js
     importOnce): the record is put back as Agent Plus left it for OpenCode, with its own mark of the import, a group and a
     colour it set and a group it took away; then OpenCode's source comes again with what its earlier list kept. */
  await step('sessions-import', async () => {
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    const dir = path.join(profile.shared, 'session-list');
    /* The project's record, the one the list's first pass swept (as listSwept reads it). */
    const file = fs.readdirSync(dir).filter((n) => /^[0-9a-f]{16}\.json$/.test(n)).map((n) => path.join(dir, n))
      .find((f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')).sweepAt > 0; } catch (_) { return false; } });
    check(!!file, "the project's record of the session list is found", dir);
    if (!file) return;
    const ocId = (() => { try { const d = JSON.parse(fs.readFileSync(path.join(profile.shared, 'source-ids.json'), 'utf8')); return ['opencode', 'opencode-plus'].includes(d.opencode) ? d.opencode : 'opencode-plus'; } catch (_) { return 'opencode-plus'; } })();
    const key = (id) => JSON.stringify([ocId, id]);
    const lock = `${file}.lock`;
    /* Written under the store's lock, as a window writes it. */
    const writeRecord = async (fn) => {
      for (let i = 0; i < 100; i++) { try { fs.mkdirSync(lock); break; } catch (_) { await sleep(50); } }
      try {
        const d = JSON.parse(fs.readFileSync(file, 'utf8'));
        const next = fn(d);
        fs.writeFileSync(`${file}.test-tmp`, JSON.stringify(next));
        fs.renameSync(`${file}.test-tmp`, file);
      } finally { try { fs.rmdirSync(lock); } catch (_) { /* gone */ } }
    };
    const before = fs.readFileSync(file, 'utf8');
    const old = Date.now() - 20 * DAY;
    await src('return src.removeThird();');
    await writeRecord((d) => {
      d.imported = Object.assign({}, d.imported);
      delete d.imported[`agent-tower:${ocId}`];
      delete d.imported[`agent-tower-view:${ocId}`];
      d.imported[ocId] = old;
      d.groups = Object.assign({}, d.groups, { 'ap-kept': { n: 'Kept by Agent Plus', o: 90, at: old } });
      d.s = Object.assign({}, d.s);
      d.s[key('oc-1')] = Object.assign({}, d.s[key('oc-1')], { g: ['ap-kept', old], c: ['blue', old] });
      d.s[key('oc-term')] = Object.assign({}, d.s[key('oc-term')], { g: [null, old] });
      return d;
    });
    const IMP = 'Brought over from an earlier list', FOLD = 'Kept in a folded group';
    const t = Date.now();
    const fresh = conv('oc-imp', IMP, 'idle', 'stopped', false, { running: false, lastActiveAt: t - 3 * DAY });
    const folded = conv('oc-fold', FOLD, 'idle', 'stopped', false, { running: false, lastActiveAt: t - 4 * DAY });
    await src('return src.addThird(arg[0], arg[1]);', [[...slOpenCode(slAt), fresh, folded],
      { archived: [], groups: [{ name: 'Old list', sessionIds: ['oc-1', 'oc-term', 'oc-imp'] }, { name: 'Folded list', collapsed: true, sessionIds: ['oc-fold'] }],
        pinned: ['oc-imp'], colors: { 'oc-1': 'red', 'oc-imp': 'green' }, unread: ['oc-imp'] }]);
    /* A conversation's row in its own section, not in Recently closed, where a conversation whose tab an earlier step
       closed shows as well. */
    const listed = (r, title) => (r || []).find((x) => x.title === title && x.section !== 'closed');
    const rows = await slWait((r) => listed(r, IMP) && listed(r, IMP).label === 'Old list' && listed(r, SLT.oc) && listed(r, SLT.oc).label === 'Kept by Agent Plus'
      && listed(r, FOLD) && listed(r, FOLD).label === 'Folded list', 20000);
    check(!!rows, "a group kept by Agent Plus's list stays, and the earlier list's group is made for the conversation the record never had a group for",
      rows ? rows.filter((r) => [IMP, SLT.oc, SLT.ocTerm].includes(r.title)) : await slRows().catch(() => null));
    if (rows) {
      const imp = listed(rows, IMP), oc = listed(rows, SLT.oc), term = listed(rows, SLT.ocTerm);
      check(imp.pinned && /green/i.test(imp.color) && /blue/i.test(oc.color) && term.section === 'ungrouped',
        "the imported conversation is pinned and green; the colour Agent Plus's list set stays blue, and the group it took away stays taken away", [imp, oc, term]);
    }
    /* What the earlier list's unread marks and folds become: the imported conversation that list showed as unread gets
       the bell and the other gets none, and the group it showed folded starts folded while the other starts open. */
    const looks = await until(() => sl.evaluate((x) => {
      const row = (title) => [...document.querySelectorAll('.sl-section:not([data-key="closed"]) .sl-row')].find((r) => r.querySelector('.sl-title').textContent === title);
      const open = (title) => { const r = row(title); return r ? r.closest('.sl-section').classList.contains('sl-open') : null; };
      const a = row(x[0]), b = row(x[1]);
      return a && b ? { unread: !!a.querySelector('.sl-unread svg'), otherUnread: !!b.querySelector('.sl-unread svg'), oldOpen: open(x[0]), foldOpen: open(x[1]) } : null;
    }, [IMP, FOLD]), 10000, 300);
    check(!!looks && looks.unread && !looks.otherUnread && looks.oldOpen === true && looks.foldOpen === false,
      'the conversation the earlier list showed as unread gets the bell, and the group it showed folded starts folded', looks);
    const rec = JSON.parse(fs.readFileSync(file, 'utf8'));
    check(+rec.imported[`agent-tower:${ocId}`] > 0 && +rec.imported[`agent-tower-view:${ocId}`] > 0 && +rec.imported[ocId] === old,
      "Agent Tower records its own import, the unread marks and folds included, and leaves Agent Plus's import mark as it was", rec.imported);
    await sideBarWidth(420);
    /* The groups the picture is about, scrolled to the top of the list: with every conversation of the corpus listed they
       are above the view. */
    const GROUPS = ['Kept by Agent Plus', 'Old list', 'Folded list'];
    await sl.evaluate((ls) => {
      const heads = [...document.querySelectorAll('.sl-section:not(.sl-hidden) > .sl-head')]
        .filter((h) => ls.includes((h.querySelector('.sl-head-label') || {}).textContent.trim()));
      const top = heads.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
      if (top) top.scrollIntoView({ block: 'start' });
    }, GROUPS);
    await sleep(300);
    await slRest();
    const away = await slOutOfView(GROUPS, [IMP, SLT.oc]);
    check(!away.length, 'the three groups, the imported conversation and the one Agent Plus kept are in view for the picture', away);
    await look('sessions-import', { expect: 'The Conversations side bar with a group KEPT BY AGENT PLUS holding one OpenCode conversation whose title is blue, and a group OLD LIST holding "Brought over from an earlier list" with a green title, the bell of an unread reply and a purple pin at its end. A group FOLDED LIST is folded, its chevron pointing right and none of its rows shown. The other OpenCode conversations are where they were.' }, sidebarBox());
    /* The record and OpenCode's source as they were before the step. */
    await src('return src.removeThird();');
    await writeRecord(() => JSON.parse(before));
    await src('return src.addThird(arg[0], arg[1]);', [slOpenCode(slAt),
      { archived: [{ sessionId: 'oc-old', at: slAt - 60 * DAY }], groups: [], pinned: [], colors: {} }]);
    check(!!await slWait((r) => !slFind(r, IMP) && !slFind(r, FOLD) && !r.some((x) => ['Old list', 'Kept by Agent Plus', 'Folded list'].includes(x.label)) && slFind(r, SLT.oc, 'ungrouped'), 15000),
      'once the record is put back, the list is as it was before the step');
  });

  let slGroup = '';
  await step('sessions-groups', async () => {
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    await exec('agentTower.newSessionGroup');
    const editing = await until(() => sl.evaluate(() => !!document.querySelector('.sl-head-label.sl-editing')), 8000, 200);
    check(!!editing, 'New Group makes a group and puts its name up for editing');
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Plugins');
    await page.keyboard.press('Enter');
    /* The page writes the typed name into the header at once; the menus take group names from the model, so wait for
       the model that carries the new name before opening one. */
    const made = await until(() => sl.evaluate(() => { const s = [...document.querySelectorAll('.sl-section[data-kind="group"]')].find((x) => x.querySelector('.sl-head-label').textContent === 'Plugins' && x._s && x._s.label === 'Plugins'); return s && s.dataset.key; }), 8000, 200);
    check(!!made, 'and the group gets the name typed', made);
    slGroup = made || '';
    await slRowLoc(SLT.cc).click({ button: 'right' });
    await slItem('Add to Group').click();
    await slItem('Plugins', true).click();
    check(!!await slWait((r) => slFind(r, SLT.cc, slGroup)), 'Add to Group moves a conversation of any agent into it');
    await slRowLoc(SLT.perm).dragTo(slHead('Plugins'));
    const dragged = await slWait((r) => slFind(r, SLT.perm, slGroup), 8000);
    check(!!dragged, 'and so does dragging a row onto the group', dragged && dragged.filter((x) => x.section === slGroup));
    /* Sends dragstart to one row and dragover to another from inside the page and returns the sections lit. */
    const dragOver = (from, onto) => sl.evaluate(([f, o]) => {
      const row = (t) => [...document.querySelectorAll('.sl-row')].find((r) => r.querySelector('.sl-title').textContent === t);
      const a = row(f), b = row(o);
      if (!a || !b) return null;
      window.__slDrag = { a, dt: new DataTransfer() };
      a.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: window.__slDrag.dt }));
      b.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: window.__slDrag.dt }));
      return [...document.querySelectorAll('.sl-section.sl-drop')].map((s) => s.dataset.key);
    }, [from, onto]);
    const dragEnd = () => sl.evaluate(() => { const d = window.__slDrag; if (d) d.a.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: d.dt })); window.__slDrag = null; });
    const litOver = await dragOver(SLT.askrun, SLT.cc);
    const ringsLit = await slRings();
    check(ringsLit.lit >= 1 && !ringsLit.off.length, 'in a group lit by a drag, each dot\'s ring takes the lit colour', ringsLit);
    await look('sessions-drag-group', { expect: 'A drag over the PLUGINS group, sent inside the page, so no pointer or dragged row shows. The PLUGINS header and both of its rows are lit in the drop colour inside a thin outline. No other section is lit.' }, sidebarBox());
    await dragEnd();
    await slRowLoc(SLT.askrun, 'ungrouped').dragTo(slRowLoc(SLT.cc, slGroup));
    const intoRow = await slWait((r) => slFind(r, SLT.askrun, slGroup), 8000);
    check(sameList(litOver || [], [slGroup]) && !!intoRow, 'a row dragged onto a row of another group lights up that group as its header would, and on release it joins the group',
      { litOver, rows: intoRow && intoRow.filter((x) => x.section === slGroup).map((x) => x.title) });
    const litBack = await dragOver(SLT.askrun, SLT.run);
    await dragEnd();
    await slRowLoc(SLT.askrun, slGroup).dragTo(slRowLoc(SLT.run, 'ungrouped'));
    const back = await slWait((r) => slFind(r, SLT.askrun, 'ungrouped'), 8000);
    check(sameList(litBack || [], ['ungrouped']) && !!back, 'and dropped on a row of Ungrouped it goes back there', { litBack, back: !!back });
    await slHead('Plugins').click({ button: 'right' });
    const gm = await slMenu();
    check(!!gm && ['New Conversation in This Group', 'New Group', 'Rename Group', 'Delete Group'].every((x) => gm.includes(x)), 'a group\'s menu offers a new conversation in it, a new group, renaming and deleting it', gm);
    await slItem('New Conversation in This Group').click();
    await look('sessions-menu', { pointer: true, expect: 'The PLUGINS group\'s right-click menu with its first item, New Conversation in This Group, opened, and a submenu listing Claude Code, Codex and OpenCode, each with its logo. Where there is room, the submenu is beside the menu, which shows New Group, Rename Group and Delete Group, and does not cover the item it belongs to. In a side bar too narrow for that, the submenu lies over the right part of the menu, with the start of New Conversation in This Group still in view to its left. If even that does not fit, the submenu replaces the menu, under a first line ‹ New Conversation in This Group, with nothing of the menu showing through.' }, sidebarBox());
    const placed = await sl.evaluate(() => {
      const sub = document.querySelector('.sl-ctx-sub'), item = document.querySelector('.sl-ctx:not(.sl-ctx-sub) .sl-ctx-open');
      if (!sub || !item) return null;
      const a = sub.getBoundingClientRect(), b = item.getBoundingClientRect();
      const covers = a.left < b.right - 2 && a.right > b.left + 2 && a.top < b.bottom && a.bottom > b.top;
      return { inPlace: !!sub.querySelector('.sl-ctx-back'), covers, uncovered: covers ? Math.round(Math.max(a.left - b.left, b.right - a.right)) : Math.round(b.width) };
    });
    if (placed && placed.inPlace) {
      await sl.locator('.sl-ctx-back').click();
      const backTo = await until(() => sl.evaluate(() => { const m = document.querySelector('.sl-ctx:not(.sl-ctx-sub)'); return !document.querySelector('.sl-ctx-sub') && m && m.style.visibility !== 'hidden'
        && [...m.querySelectorAll('.sl-ctx-item')].map((b) => b.textContent.replace('›', '').trim()); }), 5000, 200);
      check(!!backTo && ['New Group', 'Rename Group', 'Delete Group'].every((x) => backTo.includes(x)),
        'in a side bar too narrow for the submenu to sit beside the menu, the submenu replaces the menu, and its first line leads back to it', backTo);
    } else {
      check(!!placed && (!placed.covers || placed.uncovered >= 40), 'a submenu opens beside its menu without covering its item, or, with no room there, covers part of the menu but not the start of its item', placed);
    }
    await slClose();
    await sl.evaluate(() => { const g = document.querySelector('.sl-section[data-key^="group:"]'); if (g) g.scrollIntoView({ block: 'start' }); });
    /* Once the scroll is done, the pointer leaves the list from the group's list padding, where there is no row: the
       webview keeps the pointer's last position, and a row that ends up under it would take the hover. */
    await sl.locator('.sl-section[data-key^="group:"] > .sl-list').hover({ position: { x: 1, y: 1 } });
    await page.mouse.move(5, 5);
    await sleep(300);
    const edges = await slLabelEdges();
    check(inLine(edges) && edges.some((e) => e.icon && e.key === slGroup) && edges.some((e) => e.icon && e.key === 'ungrouped') && edges.some((e) => e.icon && e.key === 'archived'),
      'the label of each section header starts at the same place, after its icon: a group\'s folder, the list of Ungrouped and the archive box of Archived sessions', edges);
    await look('sessions-groups', { expect: 'The list scrolled down to its group, so that the New bar, the filter button and any Recently closed section above it are out of view. At the top of the view, a PLUGINS section (a folder icon, count 2) holding A Claude Code conversation and Waits for a permission in either order, then UNGROUPED below it and perhaps ARCHIVED SESSIONS below that; each section header is a band with a line above and below. UNGROUPED has a small list icon (three lines with a dot before each) and ARCHIVED SESSIONS an archive box icon after their arrow, drawn in the same thin line and size as the folder icon, so PLUGINS, UNGROUPED and ARCHIVED SESSIONS begin in the same column. The PLUGINS header may have a blue focus outline instead, since it was named from the keyboard.' }, sidebarBox());
    /* A conversation of the group closed in this window is in Recently closed too, and its row in the group has the grey
       stripe of one closed here lately. */
    await openConv('sl-perm');
    await frontIs(SLT.perm);
    await src('return src.close(arg);', 'sl-perm');
    const closedInGroup = await slWait((r) => !!slFind(r, SLT.perm, 'closed') && (slFind(r, SLT.perm, slGroup) || {}).stripe === 'closed' && !slFind(r, SLT.perm, 'ungrouped'));
    check(!!closedInGroup, 'a conversation of a group closed in this window is in Recently closed, and its row stays in the group with the grey stripe',
      closedInGroup ? closedInGroup.filter((r) => r.title === SLT.perm) : await slRows().catch(() => null));
    /* A group that holds conversations goes only once its modal is answered (src/session-list.js deleteGroup): Cancel
       leaves it as it was, Delete removes it. */
    const askDelete = async () => {
      await slHead('Plugins').click({ button: 'right' });
      await slItem('Delete Group').click();
      return until(dialog, 8000, 200);
    };
    const asked = await askDelete();
    check(!!asked && asked.message === 'Delete group \u201cPlugins\u201d?' && asked.detail === 'Only the group is deleted. Its 2 conversations move to Ungrouped.'
      && sameList(asked.buttons.slice().sort(), ['Cancel', 'Delete']), 'Delete Group on a group that holds conversations asks first, saying they move to Ungrouped', asked);
    await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Cancel$/ }).first().click();
    await sleep(500);
    check(!await dialog() && !!slFind(await slRows(), SLT.cc, slGroup), 'Cancel leaves the group and its conversations as they were');
    if (await askDelete()) await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Delete$/ }).first().click();
    check(!!await slWait((r) => slFind(r, SLT.cc, 'ungrouped') && slFind(r, SLT.perm, 'ungrouped')), 'Delete Group puts its conversations back in Ungrouped');
  });

  /* Row menu submenus: resting the pointer on their item opens one, leaving the item and the submenu closes it, and the
     right arrow key and Enter still open it. */
  await step('sessions-submenus', async () => {
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    const subItems = () => sl.evaluate(() => { const b = document.querySelector('.sl-ctx-sub'); return b ? [...b.querySelectorAll('.sl-ctx-item')].map((x) => x.textContent.trim()) : null; });
    const placed = () => sl.evaluate(() => {
      const sub = document.querySelector('.sl-ctx-sub'), item = document.querySelector('.sl-ctx:not(.sl-ctx-sub) .sl-ctx-open');
      if (!sub || !item) return null;
      const a = sub.getBoundingClientRect(), b = item.getBoundingClientRect();
      const covers = a.left < b.right - 2 && a.right > b.left + 2 && a.top < b.bottom && a.bottom > b.top;
      const menu = document.querySelector('.sl-ctx:not(.sl-ctx-sub)').getBoundingClientRect();
      return { inPlace: !!sub.querySelector('.sl-ctx-back'), covers, uncovered: covers ? Math.round(Math.max(a.left - b.left, b.right - a.right)) : Math.round(b.width), width: innerWidth,
        peek: Math.round(menu.right - a.right) };
    });
    const menuOn = async (title) => { await page.mouse.move(5, 5); await slRowLoc(title).click({ button: 'right' }); return slMenu(); };
    /* START is a point near the start of an item, which a submenu laid over the menu leaves in view. offBoth moves the
       pointer away from both menus without scrolling the list, which would close them. */
    const START = { position: { x: 10, y: 8 } };
    const offBoth = async () => {
      const m = await sl.locator('.sl-ctx:not(.sl-ctx-sub)').boundingBox().catch(() => null);
      const v = await sidebarBox().boundingBox().catch(() => null);
      if (!m || !v) return;
      const y = m.y - 10 > v.y + 40 ? m.y - 10 : m.y + m.height + 10;
      await page.mouse.move(m.x + 12, y, { steps: 4 });
    };
    await exec('agentTower.newSessionGroup');
    await until(() => sl.evaluate(() => !!document.querySelector('.sl-head-label.sl-editing')), 8000, 200);
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Hover group');
    await page.keyboard.press('Enter');
    await until(() => sl.evaluate(() => [...document.querySelectorAll('.sl-section[data-kind="group"] .sl-head-label')].some((x) => x.textContent === 'Hover group')), 8000, 200);
    for (const [label, want] of [['Title Color', 'Green'], ['Add to Group', 'Hover group']]) {
      await menuOn(SLT.quiet);
      await slItem(label).hover(START);
      const items = await until(subItems, 3000, 100);
      check(!!items && items.some((x) => x.includes(want)), `resting the pointer on ${label} opens its submenu`, items);
      const where = await placed();
      check(!!where && !where.inPlace && (!where.covers || where.uncovered >= 40), `${label}'s submenu sits beside the menu, or over part of it with ${label} still showing at its left`, where);
      if (label === 'Title Color') {
        await look('sessions-submenu-dark', { pointer: true, expect: 'A row\'s right-click menu in a dark theme with the pointer resting on Title Color, which is highlighted, and its submenu open: Default, then the colours Red, Blue, Green, Yellow, Purple, Orange, Pink and Cyan, each with a round swatch. The submenu sits beside the menu, or, in a side bar too narrow for that, covers the right part of the menu while the start of Title Color stays visible at its left.' },
          sidebarBox());
      }
      await offBoth();
      const shut = await until(() => sl.evaluate(() => !document.querySelector('.sl-ctx-sub') && !!document.querySelector('.sl-ctx')), 3000, 100);
      /* The menu also closes when the window loses the focus (session-list-page.js, on the window's blur), as when
         another window opens on the same screen; what is open and which has the focus tell that apart. */
      check(!!shut, `moving the pointer off both ${label} and its submenu closes the submenu and leaves the menu open`, shut ? null : {
        list: await sl.evaluate(() => ({ submenu: !!document.querySelector('.sl-ctx-sub'), menu: !!document.querySelector('.sl-ctx'), focused: document.hasFocus() })).catch((e) => String(e.message)),
        window: await page.evaluate(() => document.hasFocus()).catch((e) => String(e.message)) });
      await slClose();
    }
    await menuOn(SLT.quiet);
    /* The menu opens under the pointer, and a pointer moved out of the window leaves the page thinking it is still on
       one of the items: the next change of layout gives that item a mouseover, which takes the focus from the keys and
       closes a submenu they opened. */
    await offBoth();
    await sleep(300);
    /* A key reaches the webview a moment after page.keyboard.press() returns, so each press waits for the focus to move
       before the focused item is read again; reading at once can count one item twice and press past the item being
       looked for. */
    const focused = () => sl.evaluate(() => { const a = document.activeElement; return a && a.closest && a.closest('.sl-ctx-item') ? a.textContent.replace('›', '').trim() : ''; });
    const focusOn = async (label) => {
      for (let i = 0; i < 20; i++) {
        const at = await focused();
        if (at === label) return true;
        await page.keyboard.press('ArrowDown');
        await until(async () => (await focused()) !== at || null, 2000, 50);
      }
      return false;
    };
    const subFocus = () => sl.evaluate(() => { const b = document.querySelector('.sl-ctx-sub'); return b && b.contains(document.activeElement) ? document.activeElement.textContent.trim() : ''; });
    /* The submenu marks the row's colour, and opens on it. */
    const subTicked = () => sl.evaluate(() => { const t = document.querySelector('.sl-ctx-sub .sl-ctx-item .sl-checked'); return t ? t.closest('.sl-ctx-item').textContent.trim() : ''; });
    const onText = await focusOn('Title Color');
    await page.keyboard.press('ArrowRight');
    const byRight = await until(subFocus, 3000, 100), ticked = await subTicked();
    check(onText && !!ticked && byRight === ticked, 'the right arrow key on Title Color opens its submenu, on the colour it ticks', { byRight, ticked });
    await page.keyboard.press('ArrowLeft');
    const back = await until(() => sl.evaluate(() => !document.querySelector('.sl-ctx-sub') && document.activeElement && document.activeElement.textContent.replace('›', '').trim()), 3000, 100);
    check(back === 'Title Color', 'the left arrow key closes it again, back on Title Color', back);
    await page.keyboard.press('Enter');
    check(await until(subFocus, 3000, 100) === ticked, 'and Enter opens it as well');
    await slClose();
    await sideBarWidth(230);
    await showSessions('agentTower.sessions');
    /* The menu can open with Title Color under the pointer that right-clicked it, and the pointer stays there. Title
       Color gets the events a browser sends to an element that appears under a still pointer, from the right-click's
       own point, and its submenu has to stay closed. */
    await sl.evaluate(() => {
      window.__ctxAt = null;
      document.addEventListener('contextmenu', (e) => { window.__ctxAt = { x: e.clientX, y: e.clientY }; }, { capture: true, once: true });
    });
    await menuOn(SLT.quiet);
    const resting = await sl.evaluate(async () => {
      const at = window.__ctxAt;
      const b = [...document.querySelectorAll('.sl-ctx:not(.sl-ctx-sub) .sl-ctx-item')].find((x) => x.textContent.includes('Title Color'));
      if (!at || !b) return { ready: false, at: !!at, item: !!b };
      const o = { clientX: at.x, clientY: at.y };
      b.dispatchEvent(new MouseEvent('mouseover', Object.assign({ bubbles: true }, o)));
      b.dispatchEvent(new MouseEvent('mouseenter', o));
      b.dispatchEvent(new MouseEvent('mousemove', Object.assign({ bubbles: true }, o)));
      await new Promise((r) => setTimeout(r, 700));
      return { ready: true, sub: !!document.querySelector('.sl-ctx-sub') };
    });
    check(resting.ready && !resting.sub, 'in a narrow side bar, a right-click that leaves the pointer on Title Color opens no submenu', resting);
    await slItem('Title Color').hover(START);
    const narrow = await until(async () => { const p = await placed(); return p && p; }, 3000, 100);
    check(!!narrow && !narrow.inPlace && (!narrow.covers || narrow.uncovered >= 40), 'in a narrow side bar, resting the pointer on Title Color opens its submenu too, laid over the menu but clear of the start of Title Color', narrow);
    check(!!narrow && (!narrow.covers || narrow.peek <= 0), 'and no edge of the menu shows past the right edge of the submenu laid over it', narrow);
    await look('sessions-submenu-narrow', { pointer: true, expect: 'In a narrow side bar, a row\'s menu with the pointer on Title Color and its submenu of colours open over the right part of the menu: the first letters of Title Color, highlighted, show at the left of the submenu, as do those of the items under it.' },
      sidebarBox());
    await slItem('Pin').hover({ position: { x: 8, y: 6 } });
    check(!!await until(() => sl.evaluate(() => !document.querySelector('.sl-ctx-sub')), 3000, 100), 'and moving the pointer onto the part of another item still in view closes it');
    await slClose();
    await sideBarWidth(420);
    await slTheme(THEMES.light);
    await menuOn(SLT.quiet);
    await slItem('Add to Group').hover(START);
    await until(subItems, 3000, 100);
    await look('sessions-submenu-light', { pointer: true, expect: 'The same right-click menu in a light theme, this time on Add to Group: highlighted under the pointer, with its submenu open and listing Hover group, beside the menu or over its right part with the start of Add to Group in view.' },
      sidebarBox());
    await slClose();
    await slTheme(THEMES.dark);
    await page.mouse.move(5, 5);
    await slHead('Hover group').click({ button: 'right' });
    await slItem('Delete Group').click();
    await until(() => sl.evaluate(() => ![...document.querySelectorAll('.sl-section[data-kind="group"] .sl-head-label')].some((x) => x.textContent === 'Hover group')), 8000, 200);
  });

  await step('sessions-delete', async () => {
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    /* A closed conversation is deleted from its own menu without being archived first, as in the Claude Code panel. */
    await slRowLoc(SLT.ccStop).click({ button: 'right' });
    const m = await slMenu();
    check(!!m && m.includes('Delete...'), 'a closed conversation\'s menu offers Delete, though it is not archived', m);
    await slItem('Delete...').click();
    const d = await until(dialog, 8000, 200);
    check(!!d && d.text.includes('Delete “Claude Code, stopped”?') && d.text.includes('This removes it from this computer. You can’t undo this. Files that Claude changed stay as they are.')
      && sameList(d.buttons.slice().sort(), ['Cancel', 'Delete']), 'deleting asks first, in the Claude Code panel\'s words, naming the conversation', d);
    await look('sessions-delete-confirm', { expect: 'A VS Code confirmation dialog titled Delete “Claude Code, stopped”? with the title in curly quotes, the line "This removes it from this computer. You can’t undo this. Files that Claude changed stay as they are.", and Delete and Cancel buttons.' },
      page.locator('.monaco-dialog-box').first());
    await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Delete$/ }).first().click();
    const gone = await until(async () => (await calls('claude-code')).some((c) => c[0] === 'delete' && sameList(c[1], ['cc-2'])), 8000, 300);
    check(!!gone && !!await slWait((r) => !slFind(r, SLT.ccStop)), 'and on Delete the agent deletes it and it leaves the list');
    /* One open in another window keeps Delete..., which says why it waits and deletes nothing. */
    otherWindow(['sl-other']);
    await slWait((r) => (slFind(r, SLT.other) || {}).stripe === 'elsewhere');
    await slRowLoc(SLT.other).click({ button: 'right' });
    const m2 = await slMenu();
    check(!!m2 && m2.includes('Delete...'), 'one open in another window still has Delete on its menu', m2);
    await slItem('Delete...').click();
    const held = await until(dialog, 8000, 200);
    check(!!held && held.text.includes('Can’t delete “Open in another window” yet') && held.text.includes('It’s open in the VS Code window "proj-b [SSH: host-b]". Close it there first.')
      && sameList(held.buttons, ['OK']), 'and Delete says it cannot delete it yet and where it is open, with only OK, as the Claude Code panel does', held);
    await look('sessions-delete-held', { expect: 'A VS Code dialog titled Can’t delete “Open in another window” yet, with the line "It’s open in the VS Code window "proj-b [SSH: host-b]". Close it there first." and a single OK button.' },
      page.locator('.monaco-dialog-box').first());
    await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^OK$/ }).first().click();
    check(!(await calls('codex')).some((c) => c[0] === 'delete' && c[1].includes('sl-other')) && !!slFind(await slRows(), SLT.other),
      'nothing is deleted and the row stays', await calls('codex'));
    /* The steps after this one find the list as it was: sessions-search narrows it to the conversation deleted above. */
    const left = (await src('return src.othersOf(arg);', 'claude-code')) || [];
    await src('return src.setOther(arg[0], arg[1]);', ['claude-code', [...left, ...slClaude(slAt).filter((c) => c.sessionId === 'cc-2')]]);
    await slWait((r) => !!slFind(r, SLT.ccStop));
  });

  /* What a conversation registered as its own (src/resources.js): Delete... confirms in a QuickPick that ticks many,
     which closing cancels, and which removes what is left ticked once the agent has deleted the conversation. */
  const registerResources = (sourceId, sessionId, paths) => {
    const file = path.join(profile.home, '.agent-tower-chat', 'resources', sourceId, `${sessionId}.json`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ format: 1, resources: paths.map(([p, kind]) => {
      const s = fs.lstatSync(p);
      return { path: p, kind, added: new Date().toISOString(), machine: os.hostname(), stat: { dev: s.dev, ino: s.ino } };
    }) }));
    return file;
  };
  await step('sessions-delete-resources', async () => {
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    const made = fs.mkdtempSync(path.join(os.tmpdir(), 'tower-res-'));
    fs.writeFileSync(path.join(made, 'data.bin'), Buffer.alloc(4096));
    const file = registerResources('claude-code', 'cc-2', [[made, 'dir']]);
    /* Only the calls of this step: sessions-delete, before it, deleted cc-2 too. */
    const earlier = ((await calls('claude-code')) || []).length;
    const deleted = async () => ((await calls('claude-code')) || []).slice(earlier).some((c) => c[0] === 'delete' && sameList(c[1], ['cc-2']));
    const open = async () => {
      await slRowLoc(SLT.ccStop).click({ button: 'right' });
      await slMenu();
      await slItem('Delete...').click();
      return pickRows();
    };
    const rows = await open();
    const heading = await page.evaluate(() => { const i = document.querySelector('.quick-input-widget .quick-input-box input'); return i ? i.getAttribute('placeholder') || '' : ''; });
    const row = (rows || []).find((r) => r.text.includes(made));
    check(!!row && /dir · 4 KB · made by this conversation/.test(row.text) && heading === 'You can’t undo this. Checked items go with it.',
      'Delete... on a conversation that registered a folder confirms in a list naming the folder, its kind, size and whose it is', { rows, heading });
    /* Where the box's words end, as its font draws them, and where the count of what is ticked starts over its right end. */
    const fit = await page.evaluate(() => {
      const i = document.querySelector('.quick-input-widget .quick-input-box input');
      const b = document.querySelector('.quick-input-widget .quick-input-count .monaco-count-badge');
      if (!i || !b || !b.getClientRects().length) return null;
      const st = getComputedStyle(i);
      const c = document.createElement('canvas').getContext('2d');
      c.font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
      const end = i.getBoundingClientRect().left + parseFloat(st.borderLeftWidth) + parseFloat(st.paddingLeft) + c.measureText(i.getAttribute('placeholder') || '').width;
      return { end: Math.round(end), count: Math.round(b.getBoundingClientRect().left), badge: b.textContent.trim() };
    });
    check(!!fit && fit.end <= fit.count, 'and the box\'s words end before the count of what is ticked begins', fit);
    await look('sessions-delete-resources', { expect: 'A VS Code quick pick titled Delete “Claude Code, stopped”? whose box says "You can’t undo this. Checked items go with it." in full, ending before the "1 Selected" at its right end, listing a folder under the temporary folder, ticked, described as "dir · 4 KB · made by this conversation", with a Delete button in its title bar.' },
      page.locator('.quick-input-widget'));
    await page.keyboard.press('Escape');
    await sleep(500);
    check(fs.existsSync(made) && fs.existsSync(file) && !await deleted(),
      'closing the list deletes nothing: the conversation, the folder and its registration stay');
    await open();
    await page.keyboard.press('Enter');
    const gone = await until(async () => await deleted() && !fs.existsSync(made), 10000, 300);
    check(!!gone && !fs.existsSync(file), 'Enter deletes the conversation, then the folder left ticked and the registration go');
    const left = (await src('return src.othersOf(arg);', 'claude-code')) || [];
    await src('return src.setOther(arg[0], arg[1]);', ['claude-code', [...left, ...slClaude(slAt).filter((c) => c.sessionId === 'cc-2')]]);
    await slWait((r) => !!slFind(r, SLT.ccStop));
  });

  /* The Resources view in the Conversations panel: the registrations of the conversation in front, each with Remove Now
     and Unregister. It is in the panel only while some conversation on this machine has registered something
     (src/resources-view.js). VS Code gives each view of a panel at least 200 pixels across and lays a view it has no
     room for past the panel's right edge, out of sight. A look run's window is 800 pixels wide, and beside the side bar
     the session list's steps leave 300 pixels wide the maximized panel is too narrow for three views, so the side bar is
     closed while the view is looked at. */
  await step('resources-view', async () => {
    needs('sessions-rows');
    const inPanel = () => page.evaluate(() => [...document.querySelectorAll('[id="workbench.parts.panel"] .pane > .pane-header')]
      .some((h) => (h.getAttribute('aria-label') || '').startsWith('Resources Section')));
    /* Where the panel and each of its views are drawn, and whether the Resources view and its rows are inside the panel
       and the window. */
    const drawn = () => page.evaluate(() => {
      const part = document.getElementById('workbench.parts.panel');
      if (!part || !part.offsetParent) return null;
      const p = part.getBoundingClientRect(), right = Math.min(p.right, innerWidth);
      const box = (r) => ({ left: Math.round(r.left), right: Math.round(r.right) });
      const panes = [...part.querySelectorAll('.pane')].filter((e) => e.offsetParent).map((e) => {
        const h = e.querySelector(':scope > .pane-header');
        return Object.assign({ view: ((h && h.getAttribute('aria-label')) || '').replace(/ Section\b.*$/, '') }, box(e.getBoundingClientRect()),
          { rows: [...e.querySelectorAll('.monaco-list-row')].map((r) => box(r.getBoundingClientRect())) });
      });
      const res = panes.find((x) => x.view === 'Resources');
      return { panel: box(p), window: innerWidth, panes,
        inside: !!res && res.right - res.left >= 100 && res.left >= p.left - 1 && res.right <= right + 1 && res.rows.length > 0 && res.rows.every((r) => r.left >= res.left - 1 && r.right <= right + 1) };
    });
    await showConversations();
    check(!!await until(async () => !await inPanel() || null, 15000, 300), 'with nothing registered on this machine, the Conversations panel has no Resources view');
    const keep = fs.mkdtempSync(path.join(os.tmpdir(), 'tower-keep-'));
    const drop = fs.mkdtempSync(path.join(os.tmpdir(), 'tower-drop-'));
    const file = registerResources('codex', 'sl-quiet', [[keep, 'dir'], [drop, 'dir']]);
    await openConv('sl-quiet');
    await frontIs(SLT.quiet);
    await showConversations();
    check(!!await until(inPanel, 15000, 300), 'once a conversation has registered something, the Resources view is in the panel');
    const before = await drawn();
    const sideOpen = await page.evaluate(() => { const b = document.getElementById('workbench.parts.sidebar'); return !!b && b.offsetWidth > 0; });
    try {
      if (sideOpen) { await exec('workbench.action.closeSidebar'); await sleep(500); }
      await exec('agentTower.resources.focus');
      const rows = await until(async () => { const r = await treeRows('agentTower.resources'); return r && r.length === 2 && r; }, 10000, 300);
      check(!!rows && rows.map((r) => r.title).sort().join('|') === [path.basename(keep), path.basename(drop)].sort().join('|') && rows.every((r) => /^dir · /.test(r.description)),
        'the Resources view lists what the conversation in front registered, each by its folder\'s name with its kind and size', rows);
      const at = await until(async () => { const g = await drawn(); return g && g.inside && g; }, 5000, 300);
      check(!!at, 'and it is drawn inside the panel beside Conversations and Answer, its rows in view', { before, after: at || await drawn() });
      /* The last row: the hover box its folder's path opens in goes under it, where it covers no other row. */
      const row = rowLoc('agentTower.resources', rows ? rows[rows.length - 1].title : path.basename(drop));
      await row.hover().catch(() => {});
      const buttons = await until(() => row.locator('.action-label').evaluateAll((l) => l.filter((e) => e.offsetParent).map((e) => e.getAttribute('aria-label') || ''))
        .then((b) => b.length === 2 && b).catch(() => null), 3000, 200);
      check(!!buttons && sameList(buttons, ['Agent Tower: Remove Now', 'Agent Tower: Unregister']), 'the row under the pointer has Remove Now and Unregister at its end', buttons);
      await look('resources-view', { pointer: true, expect: 'The Conversations panel with three views side by side: Conversations, Answer and a third, RESOURCES, listing two folders by name with a folder icon, the first described as "dir · 0 B". The second is under the pointer and highlighted, with a trash button and an X button at its end, which may leave room for only the start of its description. A hover box with that folder\'s path and when it was registered may show under it, over no other row.' },
        page.locator('[id="workbench.parts.panel"]'));
      await exec('agentTower.resources.unregister', { path: keep });
      const one = await until(async () => { const r = await treeRows('agentTower.resources'); return r && r.length === 1 && r; }, 8000, 300);
      check(!!one && one[0].title === path.basename(drop) && fs.existsSync(keep), 'Unregister takes it off the list and leaves it on disk', one);
      const removing = exec('agentTower.resources.removeNow', { path: drop });
      const d = await until(dialog, 8000, 200);
      check(!!d && d.text.includes(`Remove ${drop} now?`) && sameList(d.buttons.slice().sort(), ['Cancel', 'Remove']), 'Remove Now asks first', d);
      await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Remove$/ }).first().click();
      await removing;
      check(!!await until(() => !fs.existsSync(drop) && !fs.existsSync(file), 8000, 300), 'and on Remove it goes, and so does the registration left empty');
      check(!!await until(async () => !await inPanel() || null, 15000, 300), 'with nothing registered any more, the Resources view leaves the panel');
    } finally {
      if (sideOpen) { await exec('workbench.action.toggleSidebarVisibility').catch(() => {}); await sleep(500); }
    }
    fs.rmSync(keep, { recursive: true, force: true });
    await src('return src.close(arg);', 'sl-quiet');
  });

  await step('sessions-closed', async () => {
    needs('sessions-rows');
    await openConv('sl-quiet');
    await frontIs(SLT.quiet);
    await src('return src.close(arg);', 'sl-quiet');
    await showSessions('agentTower.sessions');
    const closed = await slWait((r) => slFind(r, SLT.quiet, 'closed') && (slFind(r, SLT.quiet, 'ungrouped') || {}).stripe === 'closed');
    check(!!closed, 'a conversation whose tab closes is in Recently closed, and its row in its own section gets the stripe for closed here lately', closed && closed.filter((r) => r.title === SLT.quiet));
    await slOpen('Recently closed');
    const time = await sl.evaluate(() => { const r = document.querySelector('.sl-section[data-key="closed"] .sl-row .sl-time'); return r && r.textContent; });
    check(/^closed (now|\d+m)$/.test(time || ''), 'and says when it was closed', time);
    const grey = await sl.evaluate(() => { const s = document.querySelector('.sl-section[data-key="closed"] .sl-row .sl-stripe.s-closed'); return s ? getComputedStyle(s).backgroundColor : null; });
    const g = rgbaOf(grey);
    check(!!g && Math.max(...g.slice(0, 3)) - Math.min(...g.slice(0, 3)) <= 6 && g[3] > 0.3, 'the Recently closed row\'s stripe is a solid grey of the text colour', grey);
    await look('sessions-closed', { expect: 'A RECENTLY CLOSED section with a clock icon at the top of the list, expanded, listing Nothing going on with "closed now" at the right and a solid grey stripe at its start, not blue, and less bright than the blue stripe of the conversation open in this window further down, if that is in view.' }, sidebarBox());
    await slTheme(THEMES.light);
    await look('sessions-closed-light', { expect: 'The same RECENTLY CLOSED section in a light theme: Nothing going on with a grey stripe that is plainly visible on the light background.' }, sidebarBox());
    await slTheme(THEMES.dark);
    await setting('agentTower.sessions.recentlyClosed', 0);
    check(!!await until(() => sl.evaluate(() => { const s = document.querySelector('.sl-section[data-key="closed"]'); return !s || s.classList.contains('sl-hidden'); }), 8000, 300),
      'with agentTower.sessions.recentlyClosed 0 the section goes');
    await setting('agentTower.sessions.recentlyClosed', null);
    /* Another window, of another project, closes a conversation this list has, later: it is in Recently closed here too.
       That window is a line in the machine's history (src/closed-history.js). */
    const history = path.join(profile.shared, 'session-list', 'closed.json');
    const putHistory = (edit) => { const d = JSON.parse(fs.readFileSync(history, 'utf8')); d.closed = edit(d.closed); fs.writeFileSync(`${history}.tmp`, JSON.stringify(d)); fs.renameSync(`${history}.tmp`, history); };
    const otherKey = JSON.stringify(['codex', 'sl-month']);
    check(fs.existsSync(history) && JSON.parse(fs.readFileSync(history, 'utf8')).closed.some((c) => c.k === JSON.stringify(['codex', 'sl-quiet'])),
      'the closing is in the machine\'s history in the shared folder', fs.existsSync(history) ? fs.readFileSync(history, 'utf8').slice(0, 400) : 'no file');
    putHistory((list) => [{ k: otherKey, at: Date.now(), where: 'tab', p: 'another-project' }, ...list]);
    const both = await slWait((r) => slFind(r, SLT.month, 'closed') && slFind(r, SLT.quiet, 'closed'), 10000);
    check(!!both && both.filter((r) => r.section === 'closed').map((r) => r.title).slice(0, 2).join('|') === `${SLT.month}|${SLT.quiet}`
      && (both.find((r) => r.title === SLT.month && r.section !== 'closed') || {}).stripe === 'closed',
    'a conversation another window closed later is in Recently closed too, first, with the grey stripe on its own row', both && both.filter((r) => [SLT.month, SLT.quiet].includes(r.title)));
    await exec('agentTower.reopenClosedConversation');
    check(!!await frontIs(SLT.quiet), 'Reopen Closed Conversation opens again the one closed in this project\'s window, though the other window closed one later');
    putHistory((list) => list.filter((c) => c.k !== otherKey));
    check(!!await slWait((r) => !slFind(r, SLT.month, 'closed'), 10000), 'and the other window\'s closing leaves Recently closed when the history drops it');
  });

  /* A conversation its agent still runs with no tab open (a Session's `live`), as the conversation host keeps one whose
     tab closed during a turn: not in Recently closed, a stripe of its own, a full-height outline in a blue halfway
     between the blue of an open row and the grey of a closed one, the dot of its turn, and its tab opens here again from
     its row. It ends as it began, open in a tab and in front. */
  await step('sessions-live', async () => {
    needs('sessions-rows');
    await openConv('sl-quiet');
    await frontIs(SLT.quiet);
    await patch('sl-quiet', { live: true, state: 'working', activity: 'working', running: true });
    await src('return src.close(arg);', 'sl-quiet');
    await showSessions('agentTower.sessions');
    await slAway();
    const rows = await slWait((r) => (slFind(r, SLT.quiet, 'ungrouped') || {}).stripe === 'live' && !slFind(r, SLT.quiet, 'closed'));
    const mine = rows && slFind(rows, SLT.quiet, 'ungrouped');
    check(!!mine && mine.dot === 'green' && !mine.dim, 'a conversation its agent still runs is not in Recently closed once its tab closes: its row has the stripe of one running with no tab open, the green dot of its turn, and is not dimmed',
      rows ? rows.filter((r) => r.title === SLT.quiet) : await slRows().catch(() => null));
    /* The stripes as drawn over the list: this row's, whose colour is its outline, and probes of the open, the
       elsewhere and the closed one, each in a box as tall as a row. */
    const colours = async () => sl.evaluate((t) => {
      const row = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].find((r) => r.querySelector('.sl-title').textContent === t);
      const stripe = row && row.querySelector('.sl-stripe');
      const cs = stripe && getComputedStyle(stripe);
      const probe = (cls) => {
        const box = document.createElement('div'), s = document.createElement('span');
        box.style.cssText = 'position: fixed; left: -100px; top: 0; display: flex; align-items: center; height: 28px';
        s.className = `sl-stripe ${cls}`; box.appendChild(s); document.body.appendChild(box);
        const r = s.getBoundingClientRect(), g = getComputedStyle(s);
        const c = { colour: g.backgroundColor, height: r.height, width: r.width, border: parseFloat(g.borderTopWidth) }; box.remove(); return c;
      };
      const r = stripe ? stripe.getBoundingClientRect() : null;
      return { live: cs && cs.borderTopColor, liveFill: cs && cs.backgroundColor, liveBorder: cs ? parseFloat(cs.borderTopWidth) : 0,
        liveHeight: r ? r.height : 0, liveWidth: r ? r.width : 0, liveBefore: stripe ? getComputedStyle(stripe, '::before').content : null,
        title: stripe && stripe.title, here: probe('s-here'), elsewhere: probe('s-elsewhere'), closed: probe('s-closed'), body: getComputedStyle(document.body).backgroundColor };
    }, SLT.quiet);
    const judge = (which, c) => {
      const body = rgbaOf(c.body);
      const over = (css) => { const x = rgbaOf(css); return x && body ? x.slice(0, 3).map((v, i) => v * x[3] + body[i] * (1 - x[3])) : null; };
      const [live, here, closed] = [over(c.live), over(c.here.colour), over(c.closed.colour)];
      const far = (a, b) => (a && b ? Math.round(Math.hypot(...a.map((v, i) => v - b[i]))) : 0);
      const said = { live: rgbOf(live), here: rgbOf(here), closed: rgbOf(closed), fromHere: far(live, here), fromClosed: far(live, closed), contrast: live && body ? contrast(live, body) : null,
        fill: c.liveFill, border: c.liveBorder, height: c.liveHeight, width: c.liveWidth, before: c.liveBefore,
        here: c.here, elsewhere: c.elsewhere, closedHeight: c.closed.height };
      check(!!live && far(live, here) >= 40 && far(live, closed) >= 40 && live[2] - live[0] >= 30 && said.contrast >= 2,
        `${which}: the stripe is bluer than the grey of a closed row and plainly apart from the solid blue of an open one, and stands out from the list`, said);
      const fill = rgbaOf(c.liveFill);
      check(c.here.height >= 14 && c.closed.height === c.here.height && c.liveHeight === c.here.height && c.liveWidth === c.here.width
        && (!fill || fill[3] === 0) && c.liveBorder === c.elsewhere.border && c.liveBorder > 0 && (c.liveBefore === 'none' || c.liveBefore === 'normal'),
        `${which}: its stripe is as tall and as wide as an open row's, hollow, with an outline as thick as a row open somewhere else`, said);
    };
    let c = await colours();
    check(c.title === 'Running in the background, no tab open', 'its stripe\'s hover says it runs in the background with no tab open', c.title);
    judge('dark', c);
    const box = async () => {
      const h = await sl.locator('.sl-section[data-key="ungrouped"] > .sl-head').boundingBox().catch(() => null);
      return h ? { x: h.x, y: h.y - 4, width: h.width, height: h.height + 8 * 29 + 8 } : sidebarBox();
    };
    const short = 'a hollow stripe, only an outline with nothing filled inside, as tall and as wide as the stripes of the other rows and in line with them';
    await look('sessions-live', { expect: `A close view of the UNGROUPED band and the rows under it, in a dark theme. ${SLT.quiet} is among the first rows, its title not dimmed, with a green dot on its logo and at its start ${short}, of a muted blue: plainly bluer than grey, and plainly duller than the deep blue stripe of a conversation open in this window where one is in view. It is outlined like the stripes of Open in another window and OpenCode in a terminal, in a paler, greyer blue than theirs, and not cut at its top or bottom.` },
      await box());
    await slTheme(THEMES.light);
    c = await colours();
    judge('light', c);
    await look('sessions-live-light', { expect: `The same close view in a light theme: ${SLT.quiet} has ${short}, of a muted mid blue, plainly visible on the light background, plainly lighter and greyer than the full-height deep blue stripe of a conversation open in this window where one is in view, and not grey.` },
      await box());
    await slTheme(THEMES.hcDark);
    c = await colours();
    judge('high contrast', c);
    await look('sessions-live-hc', { expect: `The same close view in a high contrast theme, on black: ${SLT.quiet} has ${short}, of a muted blue, plainly visible, and told at a glance from the full-height bright blue stripe of a conversation open in this window where one is in view, and from the full-height grey stripes of closed rows.` },
      await box());
    await slTheme(THEMES.hcLight);
    c = await colours();
    judge('high contrast light', c);
    await look('sessions-live-hc-light', { expect: `The same close view in a high contrast light theme, on white: ${SLT.quiet} has ${short}, of a muted blue, plainly visible, and told at a glance from the full-height dark blue stripe of a conversation open in this window where one is in view, and from the full-height grey stripes of closed rows.` },
      await box());
    await slTheme(THEMES.dark);
    /* Pinned while it runs with no tab open, its row keeps its stripe and has the pin at its end as well. */
    await slAct(SLT.quiet, 'pin', 'ungrouped');
    const pinnedLive = await slWait((r) => { const x = slFind(r, SLT.quiet, 'ungrouped'); return !!x && x.stripe === 'live' && x.pinned && !slFind(r, SLT.quiet, 'closed'); });
    check(!!pinnedLive, 'pinned while its agent runs it with no tab open, its row keeps its stripe and has the purple pin, still out of Recently closed',
      pinnedLive ? pinnedLive.filter((r) => r.title === SLT.quiet) : await slRows().catch(() => null));
    await slAct(SLT.quiet, 'unpin', 'ungrouped');
    /* Once the agent keeps it idle, it counts as closed from when its tab closed: in Recently closed, the grey stripe on
       its own row. */
    await patch('sl-quiet', { live: true, state: 'idle', activity: 'stopped', running: false });
    const idle = await slWait((r) => !!slFind(r, SLT.quiet, 'closed') && (slFind(r, SLT.quiet, 'ungrouped') || {}).stripe === 'closed');
    check(!!idle, 'once its agent keeps it idle, it is in Recently closed and its own row has the grey stripe of one closed here lately',
      idle ? idle.filter((r) => r.title === SLT.quiet) : await slRows().catch(() => null));
    const before = (await calls('codex')).length;
    await slRowLoc(SLT.quiet).click();
    const front = await frontIs(SLT.quiet);
    const asked = (await calls('codex')).slice(before);
    check(!!front && asked.some((x) => x[0] === 'open' && x[1][0] === 'sl-quiet' && x[2] && x[2].where === 'tab'),
      'clicking its row opens its tab in this window again', asked);
    await patch('sl-quiet', { live: false, state: 'idle', activity: 'stopped', running: false });
    check(!!await slWait((r) => (slFind(r, SLT.quiet, 'ungrouped') || {}).stripe === 'here'), 'and it is open here again');
  });

  /* A Claude Code conversation that only Agent Tower's background process still has, as in a window where
     agentTower.chat.runInBackground is off: its place is marked `background` (chat/src/host/engine-source.js does so
     for Agent Tower's own chat pages). The row is drawn as open somewhere else, ends in the terminal drawing named for
     the background process, has the usual hand over it, and clicking it asks its agent to open it here. */
  await step('sessions-background-held', async () => {
    needs('sessions-rows');
    const BG = 'the Agent Tower background process';
    const HELD = 'Held by the background process';
    const held = conv('cc-bg', HELD, 'idle', 'stopped', false, { running: false, lastActiveAt: Date.now() - 30e3,
      elsewhere: [{ kind: 'other', label: BG, detail: ['pid 4194305, running for 2m'], running: false, background: true }] });
    /* And one Claude Code's own panel in this window has open, as Claude Code's engine names that place: drawn open
       somewhere else, its icon at the end naming the panel and the usual pointer over it, since a click brings that
       panel's tab to the front. */
    const PANEL = "Claude Code's panel in this window";
    const IN_PANEL = 'Open in the official panel';
    const inPanel = conv('cc-panel', IN_PANEL, 'idle', 'stopped', false, { running: false, lastActiveAt: Date.now() - 40e3,
      elsewhere: [{ kind: 'other', label: PANEL, detail: [], running: false, official: 'claude', thisWindow: true, pid: 4194306 }] });
    /* And one with no title of its own: the list draws it as (untitled). */
    const nameless = conv('cc-nameless', '', 'idle', 'stopped', false, { running: false, lastActiveAt: Date.now() - 50e3 });
    await src('return src.setOther(arg[0], arg[1]);', ['claude-code', [...slClaude(slAt), held, inPanel, nameless]]);
    try {
      await showSessions('agentTower.sessions');
      await exec('notifications.clearAll');
      await slAway();
      const rows = await slWait((r) => !!slFind(r, HELD, 'ungrouped'));
      const row = rows && slFind(rows, HELD, 'ungrouped');
      check(!!row && row.stripe === 'elsewhere' && row.dim, 'a conversation only the background process still has is drawn as open somewhere else: the outlined stripe, dimmed',
        row || await slRows().catch(() => null));
      const drawn = await sl.evaluate((t) => {
        const r = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].find((x) => x.querySelector('.sl-title').textContent === t);
        const a = r && r.querySelector('.sl-away');
        const svg = a && a.querySelector('svg');
        const terminal = (window.agentTowerSessionRow && window.agentTowerSessionRow.ICONS.terminal) || [];
        return r ? { away: r.dataset.away, shown: !!a && !a.classList.contains('sl-hidden') && !!svg, tip: a ? a.title : '', cursor: getComputedStyle(r).cursor,
          drawing: !!svg && JSON.stringify([...svg.querySelectorAll('path')].map((x) => x.getAttribute('d'))) === JSON.stringify(terminal) } : null;
      }, HELD);
      check(!!drawn && drawn.away === 'background' && drawn.shown && drawn.drawing && drawn.tip === `Open in ${BG}` && drawn.cursor === 'pointer',
        'its row ends in the terminal drawing, named Open in the Agent Tower background process, and the pointer over it is the usual hand, not the not-allowed one', drawn);
      const panelRow = slFind(await slWait((r) => !!slFind(r, IN_PANEL, 'ungrouped')), IN_PANEL, 'ungrouped');
      const panelEnd = await sl.evaluate((t) => {
        const r = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].find((x) => x.querySelector('.sl-title').textContent === t);
        const a = r && r.querySelector('.sl-away');
        return r ? { away: r.dataset.away, shown: !!a && !a.classList.contains('sl-hidden') && !!a.querySelector('svg'), tip: a ? a.title : '', cursor: getComputedStyle(r).cursor } : null;
      }, IN_PANEL);
      check(!!panelRow && panelRow.stripe === 'elsewhere' && panelRow.dim && !!panelEnd && panelEnd.away === 'panel' && panelEnd.shown && panelEnd.tip === `Open in ${PANEL}`
        && panelEnd.cursor === 'pointer',
      'a conversation Claude Code\'s own panel in this window has open is drawn open somewhere else, its icon at the end named for that panel, not for a terminal, with the usual pointer over it',
      { row: panelRow, end: panelEnd });
      const untitled = await slWait((r) => r.some((x) => x.section === 'ungrouped' && x.title === '(untitled)'));
      check(!!untitled, 'a conversation with no title of its own is drawn as (untitled)', untitled ? untitled.filter((x) => x.title === '(untitled)') : await slRows().catch(() => null));
      const at = await slRowLoc(HELD, 'ungrouped').boundingBox().catch(() => null);
      await look('sessions-background-held', { expect: `A close view of a few rows of the session list in a dark theme, ${HELD} in the middle. Its row has the Claude Code logo faded to a dull orange, as on the other rows open somewhere else, a hollow stripe outlined in blue at its start and a dimmed title, like a row open in another program, and just before its time at the right a small terminal icon (a box with a prompt and a line). No row is hovered, and nothing covers the row.` },
        at ? { x: at.x, y: Math.max(0, at.y - 2 * at.height), width: at.width, height: at.height * 5 } : sidebarBox());
      const before = (await calls('claude-code')).length;
      await slRowLoc(HELD, 'ungrouped').click();
      const asked = await until(async () => (await calls('claude-code')).slice(before).find((x) => x[0] === 'open' && x[1][0] === 'cc-bg') || null, 10000, 250);
      const told = await toastWith('Close it there first', 2000);
      check(!!asked && !!asked[2] && asked[2].where === 'tab' && !told,
        'clicking it asks Claude Code to open it here in a tab, and no notice says to close it there first', { asked, told });
    } finally {
      await src('return src.setOther(arg[0], arg[1]);', ['claude-code', slClaude(slAt)]);
      await exec('notifications.clearAll').catch(() => {});
    }
  });

  await step('sessions-search', async () => {
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    /* Archived starts collapsed; in a whole run sessions-actions has opened it by now, and renamed the unread
       conversation. */
    const archivedWasOpen = await slHead('Archived sessions').evaluate((e) => e.parentElement.classList.contains('sl-open'));
    await slOpen('Archived sessions');
    await exec('agentTower.searchSessions');
    await until(() => sl.evaluate(() => document.activeElement && document.activeElement.tagName === 'INPUT'), 5000, 200);
    await page.keyboard.type('archive');
    const found = await slWait((r) => { const s = r.filter((x) => x.shown && x.section !== 'closed'); return s.length >= 2 && s.every((x) => /archive/i.test(x.title)); });
    check(!!found, 'Search keeps only the conversations whose title matches', found && found.filter((x) => x.shown).map((x) => x.title));
    const kept = (found || []).find((x) => x.shown && x.section === 'ungrouped');
    await look('sessions-search', { expect: `A search box under the filter button holding "archive", and the list narrowed to the two conversations with "archive" in their title, the word highlighted in each: ${kept ? kept.title : SLT.unread} in Ungrouped, and Archived long ago in ARCHIVED SESSIONS, which is open.` }, sidebarBox());
    await slChoose();
    const searching = await slChoices();
    await slClose();
    const unsearched = await slFilterCounts();
    check(!!searching && Object.keys(unsearched).every((k) => searching[k].n === unsearched[k]),
      'while the search is on, the filter menu still counts every conversation, as Claude Code\'s view does', { searching, unsearched });
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    if (!archivedWasOpen) await slHead('Archived sessions').click();
    const closed = await until(() => sl.evaluate(() => { const b = document.querySelector('.sl-search'); return !!b && b.classList.contains('sl-hidden') && !b.offsetParent; }), 5000, 200);
    check(!!closed, 'the first Escape empties the search box, and the second closes it');
    const shownNow = (r) => r.filter((x) => x.shown && x.section !== 'closed').map((x) => x.title);
    await slChoose('needs');
    const needsYou = await slWait((r) => sameList(shownNow(r).sort(), [SLT.askrun, SLT.ask, SLT.perm].sort()));
    await slChoose('needs', 'working');
    const working = await slWait((r) => { const s = shownNow(r); return s.length && s.every((t) => [SLT.run, SLT.bg, SLT.cc, SLT.ocTerm].includes(t)); });
    check(!!working, 'Working keeps the conversations running a turn or background work, but not the one of them that waits on the user', working && shownNow(working));
    await slChoose('needs');
    const either = await slWait((r) => { const s = shownNow(r); return s.includes(SLT.perm) && s.includes(SLT.run) && s.every((t) => [SLT.run, SLT.bg, SLT.cc, SLT.ocTerm, SLT.askrun, SLT.ask, SLT.perm].includes(t)); });
    check(!!either, 'with Needs input ticked as well, the list keeps the conversations of either', either && shownNow(either));
    /* A ticked box against an empty one, three pixels in from its corner, clear of the tick; the filter button, with a
       choice on, against the list beside it. */
    const filterDrawn = async () => {
      await slChoose();
      await slAway();
      const ticked = await pixelOf(sl.locator('.sl-ctx-filter [data-filter="working"] .sl-check'), 3, 3);
      const empty = await pixelOf(sl.locator('.sl-ctx-filter [data-filter="completed"] .sl-check'), 3, 3);
      const menu = await pixelOf(sl.locator('.sl-ctx-filter [data-filter="completed"]'), 2, 0.5);
      const button = await pixelOf(sl.locator('.sl-tools .sl-tool'), 3, 3), list = await pixelOf(sl.locator('.sl-tools'), 2, 0.5);
      const apart = (a, b) => (a && b ? Math.max(...a.map((v, i) => Math.abs(v - b[i]))) : -1);
      return { ticked, empty, menu, button, list, contrast: ticked && empty ? contrast(ticked, empty) : 0, emptyOff: apart(empty, menu), buttonOff: apart(button, list) };
    };
    const FILTER_LOOK = 'the filter menu open under the filter button at the top right: Active, a line, the heading Status in smaller grey letters over Needs input, Working and Completed, a line, the heading Tabs over Open and Closed, a line, then Pinned. Each choice has a square box at its start and its count at its end, in the description colour of the theme (a quieter grey than the name in a dark theme; in Light Modern that colour is the same dark grey as the name, and so is that of the headings); Needs input has a small red dot before its count and Working a small green one. Needs input and Working are ticked: their boxes are filled in the button colour with a light tick. The other boxes are empty squares with a thin border. The filter button has a filled funnel on a tinted square with a border, as a toggle that is on.';
    let c = await filterDrawn();
    check(c.contrast >= 1.5 && c.emptyOff <= 10 && c.buttonOff >= 20, 'dark: a ticked box is filled and stands out from an empty one, and the filter button with a choice on stands out from the list', c);
    await look('sessions-status-filter-dark', { expect: `The top of the list in a dark theme: ${FILTER_LOOK}` }, sidebarBox());
    await slTheme(THEMES.light);
    c = await filterDrawn();
    check(c.contrast >= 1.5 && c.emptyOff <= 10 && c.buttonOff >= 20, 'light: a ticked box is filled and stands out from an empty one, and the filter button with a choice on stands out from the list', c);
    await look('sessions-status-filter-light', { expect: `The top of the list in a light theme: ${FILTER_LOOK}` }, sidebarBox());
    await slClose();
    await slTheme(THEMES.dark);
    check(!!needsYou, 'Needs input keeps the three waiting on the user', (needsYou || await slRows()).filter((x) => x.shown).map((x) => [x.title, x.section, x.dot]));
    const listBar = await sl.evaluate(() => [getComputedStyle(document.getElementById('root')).scrollbarColor, getComputedStyle(document.body).scrollbarColor]);
    check(listBar.every((x) => x === 'auto'), 'the list has the thin scroll bar of VS Code\'s views, without arrows', listBar);
    await slUnfilter();
    const choicesNow = async () => { await slChoose(); const got = await slChoices(); await slClose(); return got; };
    const allChoices = await choicesNow();
    const total = (m) => (m ? m.needs.n + m.working.n + m.completed.n : -1);
    await exec('agentTower.filterSessions');
    const agents = await slMenu();
    check(!!agents && ['Codex', 'Claude Code', 'OpenCode'].every((x) => agents.includes(x)), 'Choose the Agents Shown lists the three agents', agents);
    await slItem('OpenCode').click();
    const noOc = await slWait((r) => !r.some((x) => x.shown && (x.title === SLT.oc || x.title === SLT.ocTerm)) && r.some((x) => x.shown && x.title === SLT.cc));
    check(!!noOc, 'and unticking one hides its conversations');
    await look('sessions-filter', { pointer: true, expect: 'A small menu at the top right of the list with Codex and Claude Code ticked and OpenCode unticked, each with its logo; no OpenCode row is in view.' }, sidebarBox());
    await slClose();
    /* Of the OpenCode conversations only oc-term runs, and none needs the user. */
    const fewer = await choicesNow();
    const left = await sl.evaluate(() => new Set([...document.querySelectorAll('.sl-section:not([data-key="closed"]):not([data-key="archived"]) .sl-row:not(.sl-hidden)')].map((r) => r.dataset.key)).size);
    const badgeNow = await needCounts();
    check(total(fewer) === left && total(fewer) < total(allChoices) && fewer.working.n === allChoices.working.n - 1 && fewer.needs.n === allChoices.needs.n && badgeNow.bar === allChoices.needs.n,
      'the filter menu then counts only the conversations left in the list, one fewer working, while the list\'s badge in the activity bar still counts all that need the user',
      { allChoices, fewer, left, bar: badgeNow.bar });
    await exec('agentTower.filterSessions');
    await slItem('OpenCode').click();
    await slClose();
    check(!!await slWait((r) => r.some((x) => x.shown && x.title === SLT.oc)), 'ticking it again shows them again');
    const backChoices = await choicesNow();
    check(JSON.stringify(backChoices) === JSON.stringify(allChoices), 'with OpenCode shown again, the filter menu has its first counts back', { allChoices, backChoices });
    /* A search that leaves one stopped conversation, and Working ticked: the filter leaves out all the search left. */
    await exec('agentTower.searchSessions');
    await until(() => sl.evaluate(() => document.activeElement && document.activeElement.tagName === 'INPUT'), 5000, 200);
    await page.keyboard.type(SLT.ccStop);
    check(!!await slWait((r) => sameList(shownNow(r), [SLT.ccStop])), 'the search leaves the one stopped Claude Code conversation');
    await slChoose('working');
    await slClose();
    const unmatched = await until(() => sl.evaluate(() => {
      const u = document.querySelector('.sl-unmatched');
      return u && !u.classList.contains('sl-hidden') && !document.querySelector('.sl-row:not(.sl-hidden)') ? { words: u.querySelector('.sl-empty').textContent,
        button: (u.querySelector('[data-tool="clearFilter"]') || {}).textContent, others: [...document.querySelectorAll('.sl-root > .sl-empty')].filter((e) => !e.classList.contains('sl-hidden')).length } : null;
    }), 5000, 200);
    check(!!unmatched && unmatched.words === 'No conversations match the filter' && unmatched.button === 'Clear filter' && unmatched.others === 0,
      'the list says No conversations match the filter, with a Clear filter button under it, and nothing else', unmatched);
    await slAway();
    await look('sessions-filter-none', { expect: 'The list with a search box holding "Claude Code, stopped" and no rows and no section bands: under the search box, the grey words No conversations match the filter, centred, and under them a small Clear filter button. The filter button above has a filled funnel on a tinted square, as a toggle that is on.' }, sidebarBox());
    await sl.locator('[data-tool="clearFilter"]').click();
    const cleared = await slWait((r) => sameList(shownNow(r), [SLT.ccStop]));
    const afterClear = await sl.evaluate(() => ({ on: document.querySelector('.sl-tools .sl-tool').classList.contains('sl-on'), label: document.querySelector('.sl-tools .sl-tool').getAttribute('aria-label'),
      focus: document.activeElement && document.activeElement.dataset.tool, search: document.querySelector('.sl-search input').value }));
    check(!!cleared && !afterClear.on && afterClear.label === 'Filter by status' && afterClear.focus === 'statusFilter' && afterClear.search === SLT.ccStop,
      'Clear filter unticks every choice and leaves the search: the conversation is back, and the focus is on the filter button', afterClear);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await viaUi('agentTower.findConversation', () => start('agentTower.findConversation'));
    await until(() => page.evaluate(() => !!(document.activeElement && document.activeElement.closest('.quick-input-widget'))), 10000, 100);
    await page.keyboard.type('sl-ask');
    const found2 = await until(async () => { const r = await pickRows(); return r && r.length >= 1 && r.every((x) => /sl-ask/.test(x.text)) && r; }, 10000, 300);
    check(!!found2 && found2.some((x) => x.label === SLT.ask), 'Find Conversation matches part of the id and shows the agent beside each conversation', found2);
    const lit = await until(() => page.evaluate(() => {
      const rows = [...document.querySelectorAll('.quick-input-widget .quick-input-list .monaco-list-row')].map((r) => {
        const d = r.querySelector('.quick-input-list-label-meta');
        return { detail: d ? d.textContent.trim() : null, lit: d ? [...d.querySelectorAll('.highlight')].map((h) => h.textContent).join('') : '' };
      });
      return rows.length && rows.every((x) => x.lit) ? rows : null;
    }), 5000, 200) || await page.evaluate(() => [...document.querySelectorAll('.quick-input-widget .quick-input-list .monaco-list-row')].map((r) => r.innerHTML.slice(0, 600)));
    check(Array.isArray(lit) && lit.length >= 1 && lit.every((x) => x && /sl-ask/.test(x.detail || '') && x.lit === 'sl-ask'),
      'and the typed part is highlighted in the id under each conversation found', lit);
    await look('sessions-find-id', { expect: 'The Find Conversation box at the top of the window holding sl-ask. Under it, Asked which branch to release and Asked a question, still working, in either order, each with Codex beside its title and its id on the line under it. In each id the letters sl-ask are highlighted in VS Code\'s colour for matches.' },
      page.locator('.quick-input-widget'));
    await pick(SLT.ask);
    check(!!await frontIs(SLT.ask), 'and picking one opens it');
  });

  await step('sessions-account', async () => {
    needs('sessions-rows');
    /* The Codex part below names the conversation in front, so the step opens that one first, whatever ran before. */
    await openConv('sl-ask');
    check(!!await frontIs(SLT.ask), 'the step starts with Asked which branch to release in front');
    await src('return src.configure(arg);', { account: { rows: [{ label: 'Signed in with', value: 'API key' }, { label: 'Tokens today', value: '1.9M' }],
      bars: [{ label: '5-hour limit', percent: 32, resetsAt: Date.now() + 2 * HOUR + 600e3 }, { label: 'Weekly limit', percent: 86, resetsAt: Date.now() + 3 * DAY }],
      links: [{ label: 'View details', command: 'agentTowerTest.installPlugin' }], conversation: { title: SLT.ask, rows: [{ label: 'Tokens', value: '412k' }] } } });
    await showSessions('agentTower.sessions');
    const folded = await until(() => sl.evaluate(() => { const a = document.querySelector('.sl-section[data-key="account"]'); return !!a && !a.classList.contains('sl-hidden') && !a.classList.contains('sl-open'); }), 10000, 300);
    check(!!folded, 'Account & usage starts collapsed');
    await slAway();
    const edges = await slLabelEdges();
    check(inLine(edges) && edges.some((e) => e.icon && e.key === 'account') && edges.some((e) => e.icon && e.key === 'ungrouped'),
      'the label ACCOUNT & USAGE, after its icon, starts at the same place as UNGROUPED after its own', edges);
    await look('sessions-account-folded', { expect: 'An ACCOUNT & USAGE band at the top of the list, collapsed: its chevron points right, and the next section follows right under the band. ACCOUNT & USAGE, after its person icon, starts in line with the labels of the sections below it, including UNGROUPED after its list icon.' }, sidebarBox());
    /* Each fixed section's header, Account & usage, Recently closed, Ungrouped and Archived sessions: an icon before its
       name, of the size and line width of the others, centred on the name's line and as far from it, plainly visible in
       each of the four themes; the archived section reads ARCHIVED SESSIONS. */
    const fixedHeads = () => sl.evaluate(() => [...document.querySelectorAll('.sl-section:not(.sl-hidden) > .sl-head')].filter((h) => h.offsetParent)
      .filter((h) => ['account', 'closed', 'ungrouped', 'archived'].includes(h.parentElement.dataset.key)).map((h) => {
        const ic = [...h.querySelectorAll('svg.sl-icon')].find((x) => !x.classList.contains('sl-chevron'));
        const b = ic ? ic.getBoundingClientRect() : null, lb = h.querySelector('.sl-head-label').getBoundingClientRect();
        const cs = ic ? getComputedStyle(ic) : null;
        let bg = '';
        for (let e = h; e && !bg; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) bg = c; }
        return { key: h.parentElement.dataset.key, text: h.querySelector('.sl-head-label').innerText, icon: !!ic, paths: ic ? ic.querySelectorAll('path').length : 0,
          w: b ? Math.round(b.width) : 0, h: b ? Math.round(b.height) : 0, stroke: cs ? cs.strokeWidth : '', colour: cs ? cs.color : '',
          mid: b ? Math.round(Math.abs((b.top + b.bottom) / 2 - (lb.top + lb.bottom) / 2) * 10) / 10 : 99, gap: b ? Math.round(lb.left - b.right) : -1,
          bg: bg || getComputedStyle(document.body).backgroundColor };
      }));
    /* The pictures of the four themes, each by its name (test/parts/77-ui-features.js reads look('<name>' calls). */
    const headsLook = { dark: (o, box) => look('sessions-heads-dark', o, box), light: (o, box) => look('sessions-heads-light', o, box),
      'high contrast': (o, box) => look('sessions-heads-high-contrast', o, box), 'high contrast light': (o, box) => look('sessions-heads-high-contrast-light', o, box) };
    /* All four bands in one picture: Recently closed and Ungrouped hold more rows than the view between them, so they are
       folded for the pictures and opened again after them. */
    const unfold = [];
    for (const label of ['Recently closed', 'Ungrouped']) {
      const h = slHead(label);
      if (await h.count().catch(() => 0) && await h.evaluate((e) => e.parentElement.classList.contains('sl-open'))) { await h.click(); unfold.push(label); }
    }
    await sl.evaluate(() => { const r = document.getElementById('root'); if (r) r.scrollTop = 0; });
    await slRest();
    for (const [which, theme] of [['dark', THEMES.dark], ['light', THEMES.light], ['high contrast', THEMES.hcDark], ['high contrast light', THEMES.hcLight]]) {
      if (theme !== THEMES.dark) await slTheme(theme);
      const hs = await fixedHeads();
      const away = await slOutOfView(['Account & usage', 'Ungrouped', 'Archived sessions']);
      check(!away.length, `${which}: the bands ACCOUNT & USAGE, UNGROUPED and ARCHIVED SESSIONS are in view for the picture`, away);
      const same = (k) => new Set(hs.map((x) => x[k])).size === 1;
      const seen = hs.map((x) => { const c = rgbaOf(x.colour), g = rgbaOf(x.bg); return c && g ? contrast(c, g) : 0; });
      check(hs.length >= 3 && ['account', 'ungrouped', 'archived'].every((k) => hs.some((x) => x.key === k)) && hs.every((x) => x.icon && x.paths > 0 && x.w === 16 && x.h === 16 && x.mid <= 1.5)
        && same('stroke') && same('gap') && seen.every((v) => v >= 3),
      `${which}: each fixed section's header has an icon before its name, 16 by 16 in the same line width as the others, centred on the name's line and as far from it, at least 3:1 against its band`,
      { hs, seen });
      check(hs.some((x) => x.key === 'archived' && x.text === 'ARCHIVED SESSIONS'), `${which}: the archived section reads ARCHIVED SESSIONS`, hs.map((x) => [x.key, x.text]));
      await headsLook[which]({ expect: `The Conversations side bar in the ${which} theme, its section bands in view: ACCOUNT & USAGE after a person icon, RECENTLY CLOSED after a clock if it is there, UNGROUPED after a small list icon (three short lines with a dot before each) and ARCHIVED SESSIONS after an archive box. Each icon is drawn in the same thin line and size as the others, sits at the same distance before its name and is plainly visible on its band; the names begin in one column. Not: a band with a blank where its icon should be, an icon much bigger, bolder or fainter than the rest, ARCHIVED alone.` }, sidebarBox());
    }
    await slTheme(THEMES.dark);
    for (const label of unfold) await slOpen(label);
    await slOpen('Account & usage');
    const shown = await until(() => sl.evaluate(() => { const a = document.querySelector('.sl-section[data-key="account"]'); return a && !a.classList.contains('sl-hidden') && a.classList.contains('sl-open') && /Signed in with/.test(a.innerText) && a.innerText; }), 10000, 300);
    check(!!shown && /Signed in with\s+API key/.test(shown) && /5-hour limit\s+32%\s+resets 2h 1\dm/.test(shown) && /This conversation\s+Asked which branch to release/i.test(shown),
      'Account & usage shows the agent\'s rows, its limits and when they reset, and the conversation in front', shown);
    await slAway();
    await look('sessions-account-open', { expect: 'An ACCOUNT & USAGE section at the top of the list, expanded: a Codex block with its logo and a View details link at the right, Signed in with API key, Tokens today 1.9M, and two bars laid out alike: 5-hour limit 32% with a short blue fill and Weekly limit 86% with a long orange fill, each with the percentage on the label\'s line and when it resets under the bar. After the bars, with no line above it, a small heading THIS CONVERSATION in capitals; under it, in ordinary letters, Asked which branch to release (the conversation in front), then its Tokens 412k; the account\'s figures above it must not look like the conversation\'s.' }, sidebarBox());
    await src('return src.configureOther(arg[0], arg[1]);', ['claude-code', { account: { rows: [{ label: 'Plan', value: 'Max' }], conversation: { title: SLT.cc, rows: [{ label: 'Context', value: '38%' }] } } }]);
    await src('return src.configureOther(arg[0], arg[1]);', ['opencode', { account: { rows: [{ label: 'Provider', value: 'Bedrock' }] } }]);
    const blocks = await until(() => sl.evaluate(() => {
      const b = [...document.querySelectorAll('.sl-section[data-key="account"] .sl-acct')];
      if (b.length < 3) return null;
      const st = (e) => getComputedStyle(e);
      return { names: b.map((x) => x.querySelector('.sl-acct-name').textContent), lines: b.map((x) => `${st(x).borderTopStyle} ${st(x).borderTopWidth}`),
        subs: [...document.querySelectorAll('.sl-section[data-key="account"] .sl-acct-sub')].map((x) => st(x).borderTopStyle) };
    }), 10000, 300);
    check(!!blocks && sameList(blocks.names, ['Claude Code', 'Codex', 'OpenCode']) && blocks.lines[0].startsWith('none') && blocks.lines.slice(1).every((l) => l === 'solid 1px')
      && blocks.subs.length === 2 && blocks.subs.every((x) => x === 'none'),
    'each agent has a block of its own, with a line between two blocks, none above the first, and none above a block\'s THIS CONVERSATION heading', blocks);
    /* Scrolls to the end of the section: the three blocks are taller than the view. */
    const toEnd = () => sl.evaluate(() => { const b = [...document.querySelectorAll('.sl-section[data-key="account"] .sl-acct')].pop(); if (b) b.scrollIntoView({ block: 'end' }); });
    const LINES_LOOK = 'the end of the Claude Code block (Plan Max and its THIS CONVERSATION heading, with no line above that heading, with A Claude Code conversation and Context 38%), then a thin line across, a Codex block with its logo, its bars and its own THIS CONVERSATION heading, also with no line above it, with Asked which branch to release and Tokens 412k, then another thin line, and an OpenCode block with its logo and Provider Bedrock. The top of the section may be scrolled out of view.';
    await toEnd();
    await look('sessions-account-lines', { expect: `The ACCOUNT & USAGE section in a dark theme, scrolled to its end: ${LINES_LOOK}` }, sidebarBox());
    await slTheme(THEMES.light);
    await toEnd();
    await look('sessions-account-lines-light', { expect: `The same in a light theme, dark text on a light background with grey lines: ${LINES_LOOK}` }, sidebarBox());
    await slTheme(THEMES.dark);
    await sl.evaluate(() => { const r = document.querySelector('.sl-root'); if (r) r.scrollTop = 0; });
    await src('return src.configureOther(arg[0], arg[1]);', ['claude-code', { account: null }]);
    await src('return src.configureOther(arg[0], arg[1]);', ['opencode', { account: null }]);
    await sl.locator('.sl-acct .sl-link').filter({ hasText: 'View details' }).click();
    check(!!await until(async () => (await src('return src.state.ran;')).includes('installPlugin'), 5000, 200), 'a link runs the command the agent gave');
    await slHead('Account & usage').click();
    await slAway();
    await look('sessions-account-closed', { expect: 'The ACCOUNT & USAGE header collapsed to one band with its chevron pointing right, and the sections below it moved up.' }, sidebarBox());
    await slHead('Account & usage').click();
    /* An agent not signed in gives a part with one line and no bars, which the list draws like any other part. */
    await src('return src.configure(arg);', { account: { rows: [{ label: 'Account', value: 'Not signed in' }] } });
    const plain = await until(() => sl.evaluate(() => { const a = document.querySelector('.sl-section[data-key="account"]');
      return !!a && !a.classList.contains('sl-hidden') && /Account\s+Not signed in/.test(a.innerText) && !a.querySelector('.sl-bar') && a.innerText; }), 10000, 300);
    check(!!plain, 'an agent not signed in gives a part with one line and no bars, and it is drawn under the agent\'s name with nothing else', plain);
    await slAway();
    await look('sessions-account-not-signed-in', { expect: 'An ACCOUNT & USAGE section at the top of the list, expanded, with one Codex block: its logo and the name Codex, and under it a single line, Account at the left and Not signed in at the right. No bars, no links and no conversation lines.' }, sidebarBox());
    await src('return src.configure(arg);', { account: null });
    const left = await until(() => sl.evaluate(() => { const a = document.querySelector('.sl-section[data-key="account"]'); return !!a && a.classList.contains('sl-hidden'); }), 10000, 300);
    check(!!left, 'with no agent giving a part, the section is left out');
  });

  await step('sessions-new', async () => {
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    /* The bar shows the agent picked in its menu or, before one is, the agent agentTower.chat.engine gives, and setting
       the engine to an agent also picks it (chat/index.js). At auto that is the first agent whose program is on this
       machine, which differs from one machine to another, so the step names the agent: Codex, which the agents' order
       does not put first, then Claude Code, with which the rest of the step goes on. */
    const barSays = () => sl.evaluate(() => document.querySelector('.sl-new-agent').getAttribute('aria-label'));
    await setting('agentTower.chat.engine', 'codex');
    const asCodex = await until(async () => { const l = await barSays(); return /starts? in Codex\b/.test(l || '') && l; }, 10000, 200) || await barSays();
    check(/starts? in Codex\b/.test(asCodex || ''), 'with agentTower.chat.engine set to codex, the New bar starts with Codex, though Claude Code comes before it in the agents\' order', asCodex);
    await setting('agentTower.chat.engine', 'claude');
    const first = await until(async () => { const l = await barSays(); return /starts? in Claude Code\b/.test(l || '') && l; }, 10000, 200) || await barSays();
    check(/starts? in Claude Code\b/.test(first || ''), 'set to claude, the New bar starts with Claude Code, though Codex registered earlier', first);
    /* A hover of VS Code's own, such as an editor tab's left up by a pick in the step before, goes away only when the
       pointer moves in the workbench; while it is up it can lie over the New bar. */
    for (const sel of ['.sl-new-agent', '.sl-new-half[data-where="tab"]', '.sl-new-half[data-where="sidebar"]', '.sl-new-temp']) {
      await unhover();
      await slAway();
      await sl.locator(sel).first().hover();
      const said = await until(() => sl.evaluate((s) => {
        const b = document.querySelector(s), box = document.querySelector('.sl-hover');
        return b && box && !box.classList.contains('sl-hidden') && box.textContent === b.getAttribute('aria-label') && { text: box.textContent, title: b.getAttribute('title') };
      }, sel), 5000, 200);
      check(!!said && !!said.text && said.title === null, `hovering the New bar's ${sel} shows its name in the list's own hover box, and it has no native tooltip`, said);
    }
    await slAway();
    const half = sl.locator('.sl-new-half.sl-primary');
    /* The page sometimes misses the first pointer move into the button, so the pointer is moved again, a pixel
       further each time, until the button itself reports :hover; then the colour is read after the next frame. */
    const isHovered = () => half.evaluate((e) => e.matches(':hover')).catch(() => false);
    const hovered = async () => {
      await slAway();
      const off = await pixelOf(half, 3, 3);
      let hover = false;
      for (let i = 0; i < 5 && !hover; i++) {
        await half.hover({ position: { x: 3 + i, y: 3 } });
        hover = !!await until(isHovered, 600, 100);
      }
      await half.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).catch(() => {});
      const on = await pixelOf(half, 3, 3);
      return { off, on, hover, contrast: off && on ? contrast(off, on) : 0 };
    };
    /* The button's hover box would cover the bar in the pictures. The page puts the box away when its window loses
       focus; the pointer stays on the button, so the button keeps its hover colour. */
    const tipAway = async () => {
      await sl.evaluate(() => window.dispatchEvent(new Event('blur')));
      await until(() => sl.evaluate(() => document.querySelector('.sl-hover').classList.contains('sl-hidden')), 3000, 100);
    };
    let h = await hovered();
    check(h.contrast >= 1.25, 'dark: New in tab plainly changes colour under the pointer', h);
    await tipAway();
    await look('sessions-new-hover-dark', { pointer: true, expect: 'The New bar in a dark theme with the pointer on New in tab: its blue is a shade darker than the button blue VS Code draws elsewhere; the white text on it is still easy to read.' },
      sl.locator('.sl-top'));
    /* The theme's button colour and button hover colour both set to one purple, not the default blue, so that the
       picture shows the customization took effect. */
    const hex = '#7b3fbf';
    await setting('workbench.colorCustomizations', { 'button.background': hex, 'button.hoverBackground': hex });
    await sleep(1000);
    h = await hovered();
    check(h.contrast >= 1.25, 'and also in a theme whose button hover colour is the button colour itself', Object.assign({ hoverBackground: hex }, h));
    await tipAway();
    await look('sessions-new-hover-same', { pointer: true, expect: 'The New bar in a dark theme with purple buttons that keep the same purple under the pointer. New in tab, with the pointer on it, is a dark purple, its text white and readable.' },
      sl.locator('.sl-top'));
    await setting('workbench.colorCustomizations', null);
    await slTheme(THEMES.light);
    h = await hovered();
    check(h.contrast >= 1.25, 'light: New in tab plainly changes colour under the pointer', h);
    await tipAway();
    await look('sessions-new-hover-light', { pointer: true, expect: 'The same in a light theme: New in tab, under the pointer, is a shade darker than the button blue VS Code draws elsewhere, and its white text is still readable.' },
      sl.locator('.sl-top'));
    await slTheme(THEMES.dark);
    await page.mouse.move(5, 5);
    await sl.locator('.sl-new-agent').click();
    const m = await slMenu();
    check(!!m && sameList(m, ['Claude Code', 'Codex', 'OpenCode']), 'the New bar\'s logo opens a list of the agents', m);
    const onTick = await sl.evaluate(() => { const f = document.activeElement; return f && f.classList.contains('sl-ctx-item') ? [f.textContent.trim(), !!f.querySelector('.sl-checked')] : null; });
    check(!!onTick && onTick[0] === 'Claude Code' && onTick[1], 'it opens with the ticked agent focused', onTick);
    await look('sessions-new-menu', { pointer: true, expect: 'Under the New bar\'s logo, a small menu listing Claude Code, Codex and OpenCode, each with its logo, with a tick in a column before Claude Code\'s logo only, as the agents filter marks its choices. The highlighted item is Claude Code.' }, sidebarBox());
    await slItem('Claude Code').click();
    await until(() => sl.evaluate(() => /Claude Code/.test(document.querySelector('.sl-new-agent').getAttribute('aria-label'))), 5000, 200);
    await sl.locator('.sl-new-half[data-where="sidebar"]').click();
    check(!!await until(async () => (await calls('claude-code')).some((c) => c[0] === 'create' && c[2].where === 'sidebar'), 8000, 300),
      'picking Claude Code, then New in sidebar, starts a Claude Code conversation in the sidebar');
    await sl.locator('.sl-new-agent').click();
    await slItem('Codex').click();
    await until(() => sl.evaluate(() => /Codex/.test(document.querySelector('.sl-new-agent').getAttribute('aria-label'))), 5000, 200);
    await sl.locator('.sl-new-half[data-where="tab"]').click();
    check(!!await frontIs('New conversation 1'), 'and Codex, then New in tab, a Codex conversation in a tab');
    await sleep(1500);
    const kept = await sl.evaluate(() => document.querySelector('.sl-new-agent').getAttribute('aria-label'));
    check(/Codex/.test(kept), 'after the Codex conversation starts, the New bar still shows Codex', kept);
    /* The view's title bar ends with New Session and New Group, as the Claude Code panel's Sessions view has them. */
    const titleButton = (name) => page.locator(`#workbench\\.parts\\.sidebar .title-actions .action-label[aria-label="${name}"]`).first();
    const icons = await until(async () => {
      const got = await Promise.all(['New Session', 'New Group'].map((n) => titleButton(n).getAttribute('class', { timeout: 1000 }).catch(() => '')));
      return got.every(Boolean) && got;
    }, 8000, 300);
    check(!!icons && /\bcodicon-add\b/.test(icons[0]) && /\bcodicon-new-folder\b/.test(icons[1]),
      'the title bar has New Session with the plus icon and New Group with the folder icon, named so when hovered', icons);
    await look('sessions-title-bar', { expect: 'The top of the Conversations sidebar: after the view\'s name, the search and filter icons, then a plus icon and a folder icon with a small plus, then the "..." icon; the New bar below.' },
      sidebarBox());
    const made = (await calls('codex')).filter((c) => c[0] === 'create').length;
    await viaUi('agentTower.newSession', () => titleButton('New Session').click({ timeout: 10000 }));
    check(!!await until(async () => (await calls('codex')).filter((c) => c[0] === 'create' && c[2].where === 'tab').length > made, 8000, 300),
      'New Session in the title bar starts a conversation in the agent and half of the New bar in the button colour, Codex in a tab');
    /* Back at auto, the agent picked in the bar stays. */
    await setting('agentTower.chat.engine', undefined);
  });

  await step('sessions-temporary', async () => {
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    await slAway();
    /* The stand-in Codex starts temporary conversations; the stand-in Claude Code does not. */
    const pickAgent = async (label) => {
      await sl.locator('.sl-new-agent').click();
      await slItem(label).click();
      return until(() => sl.evaluate((l) => document.querySelector('.sl-new-agent').getAttribute('aria-label').includes(`start in ${l}`), label), 5000, 200);
    };
    const agentBefore = await sl.evaluate(() => document.querySelector('.sl-new-agent').getAttribute('aria-label'));
    const toggle = sl.locator('.sl-new-temp');
    if (!/start in Codex/.test(agentBefore)) {
      check(await toggle.isDisabled(), 'with an agent that starts no temporary conversations, the toggle is greyed out', agentBefore);
      await pickAgent('Codex');
    }
    const inTab = sl.locator('.sl-new-half[data-where="tab"]');
    check(await toggle.isEnabled(), 'the New bar has a temporary toggle for an agent that starts temporary conversations');
    const toggleLook = () => sl.evaluate(() => {
      const t = document.querySelector('.sl-new-temp'), bar = document.querySelector('.sl-new'), cs = getComputedStyle(t);
      const shown = (sel) => { const s = t.querySelector(sel); return !!s && s.getClientRects().length > 0; };
      const primary = document.querySelector('.sl-new-half.sl-primary');
      return { inBar: bar.contains(t), gap: Math.round(t.getBoundingClientRect().left - bar.getBoundingClientRect().right), border: cs.borderTopWidth,
        fill: cs.backgroundColor, edge: cs.borderTopColor, height: Math.round(t.getBoundingClientRect().height), barHeight: Math.round(bar.getBoundingClientRect().height),
        accent: primary ? getComputedStyle(primary).backgroundColor : '', solid: shown('svg.sl-solid'), hollow: shown('svg.sl-hollow'), title: t.getAttribute('aria-label') || '' };
    });
    const reads = (on, off) => on.fill === on.accent && on.fill !== off.fill && on.solid && !on.hollow && !off.solid && off.hollow
      && /^Temporary conversation: on\./.test(on.title) && /^Temporary conversation: off\./.test(off.title);
    await theme(THEMES.dark);
    await sleep(500);
    await slAway();
    const offDark = await toggleLook();
    check(!offDark.inBar && offDark.gap >= 4 && offDark.border === '1px' && offDark.height === offDark.barHeight,
      'the temporary toggle sits beside the New bar in a frame of its own, a gap away and as tall as the bar', offDark);
    await look('sessions-temp-toggle-off', { expect: 'The top of the Conversations list: the New bar (the agent, New in tab, and New in sidebar, or only an icon for it in a narrow side bar) in one frame and, a small gap to its right, the hourglass toggle in a square frame of its own, not pressed: an outlined hourglass, no fill, only a thin border.' },
      sl.locator('.sl-top'));
    await toggle.click();
    check(await toggle.getAttribute('aria-pressed') === 'true', 'clicking the toggle turns it on');
    await slAway();
    const onDark = await toggleLook();
    check(reads(onDark, offDark), 'pressed, the toggle has the New bar\'s accent fill, a solid hourglass and a name that says it is on', { offDark, onDark });
    await look('sessions-temp-toggle', { expect: 'The same top of the list with the hourglass toggle pressed: its square is filled with the same solid blue as the New in tab half of the bar, and the hourglass in it is solid in the button text colour.' },
      sl.locator('.sl-top'));
    await theme(THEMES.light);
    await sleep(800);
    await slAway();
    const onLight = await toggleLook();
    await look('sessions-temp-toggle-light', { expect: 'In a light theme, the top of the list with the hourglass toggle pressed: its own square, a gap to the right of the New bar, filled with the same solid blue as the New in tab half, with a solid hourglass in the button text colour.' },
      sl.locator('.sl-top'));
    await toggle.click();
    await slAway();
    const offLight = await toggleLook();
    check(reads(onLight, offLight), 'in a light theme too, on and off differ in fill, hourglass and name', { onLight, offLight });
    await look('sessions-temp-toggle-light-off', { expect: 'In a light theme, the same with the hourglass toggle not pressed: an outlined hourglass in a square with a thin border and no fill.' },
      sl.locator('.sl-top'));
    const hcRound = async (hc) => {
      await theme(hc);
      await sleep(800);
      await slAway();
      return toggleLook();
    };
    const hcOn = async (name, off) => {
      await toggle.click();
      await slAway();
      const on = await toggleLook();
      check(on.solid && !on.hollow && off.hollow && (on.fill !== off.fill || on.edge !== off.edge) && /: on\./.test(on.title),
        `in the high contrast ${name} theme, on and off differ in hourglass and in fill or border`, { off, on });
    };
    const hcDarkOff = await hcRound(THEMES.hcDark);
    await look('sessions-temp-toggle-hc-off', { expect: 'In the high contrast dark theme, the top of the list with the hourglass toggle not pressed: an outlined hourglass in a square with a thin border and no fill.' },
      sl.locator('.sl-top'));
    /* In this theme the focus colour is the active border colour, which is also the toggle's edge while on. */
    await inTab.focus();
    for (let i = 0; i < 3 && !await sl.evaluate(() => document.activeElement === document.querySelector('.sl-new-temp')); i++) await page.keyboard.press('Tab');
    const ring = await sl.evaluate(() => { const t = document.querySelector('.sl-new-temp'), cs = getComputedStyle(t);
      return { focused: t.matches(':focus-visible'), edge: cs.borderTopColor, ring: cs.outlineColor, offset: cs.outlineOffset, width: cs.outlineWidth }; });
    check(ring.focused && ring.edge === hcDarkOff.edge && ring.width === '1px' && parseFloat(ring.offset) >= 2,
      'focused from the keyboard while off, the toggle keeps its own edge and the focus ring sits outside it', { ring, off: hcDarkOff });
    await look('sessions-temp-toggle-hc-focus', { expect: 'In the high contrast dark theme, the hourglass toggle not pressed but focused from the keyboard: the outlined hourglass in its square, its thin border the same colour as in the picture before this one, and a separate orange focus ring a couple of pixels outside that border.' },
      sl.locator('.sl-top'));
    await sl.evaluate(() => document.activeElement && document.activeElement.blur());
    await hcOn('dark', hcDarkOff);
    await look('sessions-temp-toggle-hc', { expect: 'In the high contrast dark theme, the same with the toggle pressed: a solid hourglass, and the square edged in the theme\'s bright active border colour.' },
      sl.locator('.sl-top'));
    await toggle.click();
    const hcLightOff = await hcRound(THEMES.hcLight);
    await look('sessions-temp-toggle-hc-light-off', { expect: 'In the high contrast light theme, the top of the list with the hourglass toggle not pressed: an outlined hourglass in a square with a thin border and no fill.' },
      sl.locator('.sl-top'));
    await hcOn('light', hcLightOff);
    await look('sessions-temp-toggle-hc-light', { expect: 'In the high contrast light theme, the same with the toggle pressed: a solid hourglass, and the square edged in the theme\'s active border colour.' },
      sl.locator('.sl-top'));
    await toggle.click();
    await toggle.click();
    await theme(THEMES.dark);
    await sleep(800);
    check(await toggle.getAttribute('aria-pressed') === 'true', 'turned on again, the toggle stays on across a theme change');
    const startTemp = async () => {
      const n = (await calls('codex')).filter((c) => c[0] === 'create').length;
      await inTab.click();
      const made = await until(async () => { const c = (await calls('codex')).filter((x) => x[0] === 'create'); return c.length > n ? c[c.length - 1] : null; }, 10000, 300);
      const conv = await until(async () => (await src('return src.conversations();')).filter((c) => c.temp).pop() || null, 10000, 300);
      return { made, conv };
    };
    const first = await startTemp();
    check(!!first.made && !!first.made[2] && first.made[2].temporary === true, 'New in tab with the toggle on asks the agent for a temporary conversation', first.made);
    check(await toggle.getAttribute('aria-pressed') === 'false', 'and the toggle turns off after one conversation');
    const title1 = first.conv ? first.conv.title : '';
    const tab1 = await until(async () => (await tabs()).find((t) => t.label === `⏳ ${title1}`) || null, 10000, 300);
    check(!!tab1, 'the new conversation\'s tab title starts with the hourglass', await tabs());
    await sleep(1500);
    check(!(await slRows()).some((r) => r.title === title1), 'the list does not show it, though it is open in this window', title1);
    await look('sessions-temp-open', { expect: `The window with a tab titled with an hourglass and "${title1}" in front, and the Conversations list beside it with no row for that conversation.` });
    await src('return src.close(arg);', first.conv.sessionId);
    const t1 = await toastWith('was closed', 20000);
    check(!!t1 && new RegExp(`Temporary conversation "${escapeRe(title1)}" was closed\\. It will be deleted in 10 minutes\\.`).test(t1.text) && sameList(t1.buttons, ['Keep', 'Delete Now', 'Open']),
      'closing it shows a notification that it is deleted in 10 minutes, with Keep, Delete Now and Open', t1);
    await look('sessions-temp-closed', { toasts: true, expect: `A notification at the bottom right: Temporary conversation "${title1}" was closed. It will be deleted in 10 minutes. Its buttons are Keep, Delete Now and Open.` }, toastLoc('was closed'));
    await press('was closed', 'Delete Now');
    const gone = await until(async () => (await calls('codex')).some((c) => c[0] === 'delete' && sameList(c[1], [first.conv.sessionId]) && c[2] && c[2].temporary === true), 15000, 300);
    check(!!gone, 'Delete Now has its agent delete it, with temporary set');
    await clearToasts();
    await setting('agentTower.temporaryConversations.deleteAfterMinutes', 2);
    const n2 = (await calls('codex')).filter((c) => c[0] === 'create').length;
    await exec('agentTower.newTemporaryConversation');
    const made2 = await until(async () => { const c = (await calls('codex')).filter((x) => x[0] === 'create'); return c.length > n2 ? c[c.length - 1] : null; }, 10000, 300);
    check(!!made2 && !!made2[2] && made2[2].temporary === true, 'New Temporary Conversation starts one in the New bar\'s agent', made2);
    const second = { conv: await until(async () => (await src('return src.conversations();')).filter((c) => c.temp && c.sessionId !== first.conv.sessionId).pop() || null, 10000, 300) };
    const title2 = second.conv ? second.conv.title : '';
    await src('return src.close(arg);', second.conv.sessionId);
    const t2 = await toastWith(`"${title2}" was closed`, 20000);
    check(!!t2 && /It will be deleted in 2 minutes\./.test(t2.text), 'the notification follows the deleteAfterMinutes setting', t2);
    await press(`"${title2}" was closed`, 'Keep');
    check(!!await slWait((r) => slFind(r, title2)), 'Keep makes it an ordinary conversation, back in the list', title2);
    check(!(await calls('codex')).some((c) => c[0] === 'delete' && sameList(c[1], [second.conv.sessionId])), 'and nothing deletes it');
    await clearToasts();
    await src('return src.open(arg);', second.conv.sessionId);
    await slWait((r) => { const x = slFind(r, title2); return x && x.here; });
    await slRowLoc(title2).click({ button: 'right' });
    const m = await slMenu();
    check(!!m && m.includes('Make Temporary...'), 'an ordinary conversation open here offers Make Temporary in its menu', m);
    await slItem('Make Temporary...').click();
    const d = await until(dialog, 8000, 200);
    check(!!d && new RegExp(`Make "${escapeRe(title2)}" temporary\\?`).test(d.text) && /deleted from disk 2 minutes after it is closed/.test(d.text), 'making it temporary asks first, saying when it is deleted', d);
    await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Make Temporary$/ }).first().click();
    check(!!await slWait((r) => !slFind(r, title2)), 'and on Make Temporary it leaves the list');
    check(!!await until(async () => (await tabs()).find((t) => t.label === `⏳ ${title2}`) || null, 10000, 300), 'and its tab gets the hourglass');
    await src('return src.close(arg);', second.conv.sessionId);
    await toastWith(`"${title2}" was closed`, 20000);
    await press(`"${title2}" was closed`, 'Delete Now');
    check(!!await until(async () => (await calls('codex')).some((c) => c[0] === 'delete' && sameList(c[1], [second.conv.sessionId])), 15000, 300), 'and Delete Now deletes it once closed');
    await clearToasts();
    await setting('agentTower.temporaryConversations.deleteAfterMinutes', null);
    const was = /start in ([A-Za-z ]+?)\./.exec(agentBefore);
    if (was && was[1] !== 'Codex') await pickAgent(was[1]);
  });

  await step('sessions-rules', async () => {
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    await setting('agentTower.sessions.hideBackground', false);
    const kid = await slWait((r) => { const u = r.filter((x) => x.section === 'ungrouped'); const i = u.findIndex((x) => x.title === SLT.kid); return i > 0 && u[i - 1].title === SLT.run && parseInt(u[i].indent, 10) > 8; });
    check(!!kid, 'with agentTower.sessions.hideBackground off, a sub-agent is shown, indented under the conversation that started it', kid && kid.filter((x) => x.section === 'ungrouped').map((x) => [x.title, x.indent]));
    await slAway();
    await look('sessions-background', { expect: 'A sub-agent listed straight under Fix the sessions page filter, indented further than the other rows.' }, sidebarBox());
    await setting('agentTower.sessions.hideBackground', null);
    await setting('agentTower.sessions.archiveAfterDays', 25);
    const archived = await slWait((r) => slFind(r, SLT.month, 'archived') && slFind(r, SLT.weeks, 'ungrouped'), 15000);
    check(!!archived && !!slFind(archived, SLT.ocOld, 'archived'), 'with agentTower.sessions.archiveAfterDays 25, a conversation inactive for a month is archived at once but one inactive for three weeks is not; '
      + 'one archived 60 days ago is not deleted at 90 days', archived && archived.filter((x) => [SLT.month, SLT.weeks, SLT.ocOld].includes(x.title)).map((x) => [x.title, x.section]));
    /* With deleteAfterDays at 65, Quiet for a month, archived just now, has 65 days left, and Archived long ago,
       archived 60 days ago, has 5, so that only the second is in the warning colour. */
    await setting('agentTower.sessions.deleteAfterDays', 65);
    const archivedTimes = () => sl.evaluate(() => [...document.querySelectorAll('.sl-section[data-key="archived"] .sl-row')].map((r) => {
      const t = r.querySelector('.sl-time'), n = t.querySelector('.sl-time-n');
      return { title: r.querySelector('.sl-title').textContent, time: t.textContent, n: n ? n.textContent : '', first: t.firstChild === n,
        soon: t.classList.contains('sl-time-soon'), color: getComputedStyle(t).color };
    }));
    const countdown = await until(async () => {
      const rows = await archivedTimes(), month = rows.find((x) => x.title === SLT.month), old = rows.find((x) => x.title === SLT.ocOld);
      return month && old && month.time === '65d left' && old.time === '5d left' ? { month, old } : null;
    }, 10000, 300);
    check(!!countdown && countdown.month.first && countdown.old.first && countdown.month.n === '65d' && countdown.old.n === '5d' && !countdown.month.soon && countdown.old.soon
      && countdown.old.color !== countdown.month.color,
    'in Archived each row ends with how long is left before the list deletes it, the number first in its fixed-width column, and at 7d or less in the warning colour', countdown || await archivedTimes());
    await slOpen('Archived sessions');
    await sl.evaluate(() => { const r = [...document.querySelectorAll('.sl-section[data-key="archived"] .sl-row')]; if (r.length) r[r.length - 1].scrollIntoView({ block: 'nearest' }); });
    await sl.locator('.sl-section[data-key="archived"] .sl-list').hover({ position: { x: 1, y: 1 } });
    await sleep(300);
    await look('sessions-archived-countdown', { expect: 'The ARCHIVED SESSIONS section, open, with Quiet for a month ending with "65d left" and Archived long ago with the dark OpenCode logo ending with "5d left" in the theme\'s warning colour (yellow or orange), brighter than the grey "65d left".' }, sidebarBox());
    await slRowLoc(SLT.ocOld, 'archived').hover();
    const deleting = await until(async () => { const t = await slHover(); return /Deleted on .+ \(in 5 days\): 65 days after it was archived or last active, whichever is later/.test(t) && t; }, 5000, 200);
    check(!!deleting, 'the hover box of Archived long ago gives the deletion date and the rule at 65 days', deleting || await slHover());
    await look('sessions-archived-hover', { pointer: true, expect: 'A hover box next to the row Archived long ago in ARCHIVED SESSIONS, saying OpenCode · Archived sessions, its session ID and times, and a line beginning Deleted on with a date five days from now, "(in 5 days)", and that it is deleted 65 days after it was archived or last active, whichever is later.' }, sidebarBox());
    await page.mouse.move(5, 5);
    await setting('agentTower.sessions.deleteArchived', false);
    await setting('agentTower.sessions.deleteAfterDays', 30);
    await sleep(3000);
    check(!(await calls('opencode')).some((c) => c[0] === 'delete'), 'with agentTower.sessions.deleteArchived off nothing is deleted, even at 30 days');
    const kept = await until(async () => { const old = (await archivedTimes()).find((x) => x.title === SLT.ocOld); return old && !/left/.test(old.time) && old; }, 8000, 300);
    await slRowLoc(SLT.ocOld, 'archived').hover();
    const notDeleted = await until(async () => { const t = await slHover(); return /Not deleted automatically: agentTower\.sessions\.deleteArchived is off/.test(t) && t; }, 5000, 200);
    check(!!kept && /^\d+(mo|d)$/.test(kept.time) && !kept.soon && !!notDeleted,
      'and an archived row then shows how long ago it was last active, with its hover saying it is not deleted automatically', { kept, hover: notDeleted || await slHover() });
    await page.mouse.move(5, 5);
    await setting('agentTower.sessions.deleteArchived', null);
    const deleted = await until(async () => (await calls('opencode')).some((c) => c[0] === 'delete' && sameList(c[1], ['oc-old'])), 15000, 300);
    check(!!deleted && !!await slWait((r) => !slFind(r, SLT.ocOld)), 'and with it on again, one archived for 60 days is deleted at agentTower.sessions.deleteAfterDays 30');
    for (const k of ['archiveAfterDays', 'deleteAfterDays']) await setting(`agentTower.sessions.${k}`, null);
  });

  await step('sessions-empty', async () => {
    needs('sessions-rows');
    await src('return src.removeOther() && src.removeThird();');
    await conversations([]);
    await src('return src.configure(arg);', { sessionsNotice: { text: 'Codex was not found on this machine.', actions: [{ label: 'Install Codex', command: 'agentTowerTest.installPlugin' }] } });
    await showSessions('agentTower.sessions');
    const empty = await until(() => sl.evaluate(() => { const e = [...document.querySelectorAll('.sl-empty')].find((x) => !x.classList.contains('sl-hidden')); const n = document.querySelector('.sl-notice'); return e && n && { empty: e.textContent, note: n.innerText }; }), 10000, 300);
    check(!!empty && empty.empty === 'No conversations yet' && /Codex was not found on this machine\./.test(empty.note) && /Install Codex/.test(empty.note),
      'with no conversation the list says so, and an agent\'s note is shown above it with its button', empty);
    /* The agent's logo stays beside the first line of its note's words, at the list's width and in lists narrower than
       its words and the logo fit beside each other with the words' usual room (session-list-page.css .sl-notice). */
    const logoBeside = await sl.evaluate(() => {
      const n = document.querySelector('.sl-notice');
      const img = n && n.querySelector('.sl-logo-img'), text = n && n.querySelector('.sl-note-text');
      if (!img || !text) return null;
      const at = (w) => {
        n.style.width = w ? `${w}px` : '';
        const i = img.getBoundingClientRect(), t = text.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(text);
        const first = range.getClientRects()[0] || t;
        return { width: Math.round(n.getBoundingClientRect().width), logo: [Math.round(i.left), Math.round(i.top), Math.round(i.right), Math.round(i.bottom)],
          firstLine: [Math.round(first.left), Math.round(first.top), Math.round(first.bottom)],
          beside: i.right <= first.left + 0.5 && i.top < first.bottom && i.bottom > first.top };
      };
      const r = [at(0), at(200), at(150)];
      n.style.width = '';
      return r;
    }).catch((e) => String(e));
    check(Array.isArray(logoBeside) && logoBeside.every((r) => r.beside),
      'the note\'s logo is beside the first line of its words, in this list and in ones 200 and 150 pixels wide, not on a line of its own above them', logoBeside);
    await look('sessions-empty', { expect: 'The list with no conversations: the New bar and no filter button under it, a note with the Codex logo saying "Codex was not found on this machine." with an Install Codex button, and No conversations yet below.' }, sidebarBox());
    await src('return src.configure(arg);', { sessionsNotice: null, ran: [] });
    await sl.locator('.sl-note-btn').filter({ hasText: 'Install Codex' }).click().catch(() => {});
    await src('return src.configure(arg);', { sessionsNotice: null });
  });

  await step('show-status', async () => {
    await exec('agentTower.showStatus');
    const said = await until(() => {
      const f = walk(path.join(profile.user, 'logs')).filter((x) => /Agent Tower\.log$/.test(x)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
      const text = f ? fs.readFileSync(f, 'utf8') : '';
      return /Agent Tower \d+\.\d+\.\d+: protocol 1, accepts 1/.test(text) && /Source codex: Codex, from standin\.window-test-source/.test(text) && text;
    }, 10000, 300);
    check(!!said && /Workspace trusted: yes/.test(said) && /Extensions using it: standin\.window-test-source 0\.0\.1 \(protocol 1\)/.test(said)
      && /Token mode: All features \(agentTower\.tokenMode\)/.test(said) && said.includes(`plans in ${profile.plans}`),
    'Show Status writes the version, trust, the extensions using it, the token mode and each agent with its plans folder to the Agent Tower output', said && said.split('\n').filter((l) => /^(Agent Tower|Workspace|Extensions|Token|Source|In front|Answers)/.test(l)));
    const shown = await until(() => page.evaluate(() => { const o = document.querySelector('.part.panel .output-view, .part.panel [id="workbench.panel.output"]'); return !!o && !!o.offsetParent; }), 10000, 300);
    check(!!shown, 'and opens the Output panel');
    /* The Output view keeps its last line in view, and in a short window that is all that shows under the editor. */
    const roomy = await page.evaluate(() => { const e = document.getElementById('workbench.parts.editor'); return !e || e.offsetHeight < 40; });
    if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(500); }
    await look('show-status', { expect: 'The Output panel, maximized, with Agent Tower chosen. What it shows is what Show Status wrote: first the Agent Tower version and protocol, Workspace trusted: yes, the extension using it, the token mode, the answers folder, the messages folder, the conversation in front, the source codex with its plans folder and the session list, then lines starting Claude Code: and Codex: from the chat pages\' engines, among them the Codex work plan\'s and its plans folder; the first lines may be scrolled above the picture, so that only the later ones show.' },
      page.locator('#workbench\\.parts\\.panel'));
    if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(300); }
  });
  await step('sessions-new-remembered', async () => {
    needs('sessions-new');
    const before = Date.now();
    await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
    await sleep(2000);
    await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
    await w.hostUp(before);
    await src('return src.addOther(arg);', []);
    await showSessions('agentTower.sessions');
    /* Each agent comes back when its extension starts; until Codex is back, the bar names the first agent that is. */
    const newTitle = () => sl.evaluate(() => { const b = document.querySelector('.sl-new-agent'); return b ? b.getAttribute('aria-label') : null; });
    const title = await until(async () => { const t = await newTitle(); return /start in Codex\b/.test(t || '') && t; }, 15000, 300);
    check(!!title, 'after a reload the New bar still starts with Codex, the agent picked last', title || await newTitle());
  });

  await step('sessions-search-reload', async () => {
    needs('sessions-rows');
    /* sessions-empty and the reload in sessions-new-remembered leave the stand-in agent with no conversations, and
       with none the list has no Ungrouped section to fold. */
    await conversations(slConvs(slAt));
    await showSessions('agentTower.sessions');
    /* A reload keeps each section folded or open: Account & usage is opened and collapsed again, and Ungrouped, which
       starts open, is collapsed. */
    const ACCOUNT = { rows: [{ label: 'Signed in with', value: 'API key' }] };
    const folds = () => sl.evaluate(() => Object.fromEntries(['account', 'ungrouped'].map((k) => {
      const s = document.querySelector(`.sl-section[data-key="${k}"]`);
      return [k, s && !s.classList.contains('sl-hidden') ? (s.classList.contains('sl-open') ? 'open' : 'collapsed') : 'none'];
    })));
    await src('return src.configure(arg);', { account: ACCOUNT });
    await until(async () => (await folds()).account !== 'none', 10000, 300);
    await slOpen('Account & usage');
    await slHead('Account & usage').click();
    await slOpen('Ungrouped');
    await slHead('Ungrouped').click();
    const foldedBefore = await until(async () => { const f = await folds(); return f.account === 'collapsed' && f.ungrouped === 'collapsed' && f; }, 5000, 200);
    check(!!foldedBefore, 'before the reload Account & usage and Ungrouped are collapsed', foldedBefore || await folds());
    const searchNow = () => sl.evaluate(() => { const b = document.querySelector('.sl-search'), i = b && b.querySelector('input');
      return { open: !!b && !b.classList.contains('sl-hidden') && !!b.offsetParent, text: i ? i.value : null }; });
    await exec('agentTower.searchSessions');
    await until(() => sl.evaluate(() => document.activeElement && document.activeElement.tagName === 'INPUT'), 5000, 200);
    await page.keyboard.type('archive');
    await until(async () => (await searchNow()).text === 'archive', 5000, 200);
    /* The session list's page is not kept while hidden, so showing it again builds a new page in the same extension host. */
    await exec('workbench.view.explorer');
    await sleep(800);
    await showSessions('agentTower.sessions');
    const redrawn = await until(async () => { const s = await searchNow(); return s.open && s.text === 'archive' && s; }, 10000, 300);
    check(!!redrawn, 'hidden and shown again in the same window, the session list keeps its search', redrawn || await searchNow());
    const before = Date.now();
    await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
    await sleep(2000);
    await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
    await w.hostUp(before);
    await src('return src.addOther(arg);', []);
    await showSessions('agentTower.sessions');
    /* The stand-in agent's conversations and its part of Account & usage are gone with the reload, as its extension
       started again; the list would drop the rows it kept the next time the agent reports its conversations. */
    await conversations(slConvs(slAt));
    await src('return src.configure(arg);', { account: ACCOUNT });
    const foldedAfter = await until(async () => { const f = await folds(); return f.account !== 'none' && f.ungrouped !== 'none' && f; }, 15000, 300);
    check(!!foldedAfter && foldedAfter.account === 'collapsed' && foldedAfter.ungrouped === 'collapsed',
      'after a reload Account & usage and Ungrouped are still collapsed', foldedAfter || await folds());
    await slAway();
    await look('sessions-folds-reload', { expect: 'The list after a reload of the window. Under the filter button, with no search box, the ACCOUNT & USAGE band is collapsed, its chevron pointing right, as it was before the reload, and the UNGROUPED band is collapsed too, with no rows under it. Any other section is a band of its own.' }, sidebarBox());
    await slHead('Ungrouped').click();
    await slWait((r) => r.some((x) => x.shown && /archive/i.test(x.title)) && r.some((x) => x.shown && !/archive/i.test(x.title)));
    const after = await searchNow();
    check(!after.open && after.text === '', 'after a reload it starts with no search, the box closed and every conversation shown', after);
    await src('return src.configure(arg);', { account: null });
  });

  /* Messages between conversations (src/messages.js): this window takes and answers requests written in the shared
     messages folder as the plugins' messaging.py writes them. */
  await step('messages', async () => {
    needs('first-start');
    const dir = path.join(profile.shared, 'messages');
    const ask = async (request) => {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const key = Date.now().toString(16) + require('crypto').randomBytes(6).toString('hex');
      fs.writeFileSync(path.join(dir, `${key}.json`), JSON.stringify(Object.assign({ format: 1, key, at: Date.now(), via: 'command' }, request)));
      const file = path.join(dir, `${key}.result.json`);
      return until(() => { try { const r = JSON.parse(fs.readFileSync(file, 'utf8')); fs.unlinkSync(file); return r; } catch (_) { return null; } }, 30000, 200);
    };
    const FROM = { sourceId: 'codex', sessionId: 'msg-from' };
    await setting('agentTower.messages.maxPerTenMinutes', 1);
    await conversations([conv('msg-from', 'Sender of the message', 'working', 'working'), conv('msg-to', 'Receiver of the message', 'idle', 'stopped'),
      conv('msg-cx', 'Another Codex conversation', 'idle', 'stopped')]);
    await src('return src.configure({ canDeliver: true, outcome: { outcome: "submitted" }, confirms: ["msg-from"] });');
    await openConv('msg-to');
    await sleep(1500);
    const before = (await answers()).length;
    const sent = await ask({ kind: 'send', from: FROM, to: 'codex:msg-to', text: 'Please run the tests.' });
    check(!!sent && sent.outcome === 'submitted' && sent.count === 1 && sent.max === 1 && sent.to === 'codex:msg-to',
      'a request from one of the agent\'s conversations is taken by this window and its message sent, counted against the limit in agentTower.messages.maxPerTenMinutes', sent);
    const typed = (await answers()).slice(before);
    check(typed.length === 1 && typed[0].sessionId === 'msg-to'
      && typed[0].text === 'Message from "Sender of the message" (codex:msg-from), not from the user:\nPlease run the tests.',
    'the message is typed into the other conversation, its first line naming the sender', typed);
    const over = await ask({ kind: 'send', from: FROM, to: 'codex:msg-to', text: 'And another.' });
    check(!!over && over.outcome === 'refused' && /have sent each other 1 message in the last 10 minutes/.test(over.reason) && /maxPerTenMinutes setting allows \(now 1\)/.test(over.reason)
      && /again in about (9|10) minutes$/.test(over.reason) && typeof over.retryAt === 'number' && (await answers()).length === before + 1,
    'with the setting at 1 the next message in ten minutes is refused with a reason naming the count, the setting and the time until the two can message each other again, and nothing is typed', over);
    await patch('msg-to', { lastUserAt: Date.now() });
    await sleep(1500);
    const again = await ask({ kind: 'send', from: FROM, to: 'codex:msg-to', text: 'Now that you wrote.' });
    check(!!again && again.outcome === 'refused' && /have sent each other 1 message in the last 10 minutes/.test(again.reason) && (await answers()).length === before + 1,
      'the user writing in either conversation does not let the next one through', again);
    const listed = await ask({ kind: 'list', from: FROM });
    const row = listed && (listed.conversations || []).find((c) => c.key === 'codex:msg-to');
    check(!!row && row.open === true && row.channel === 'agent-tower' && row.agent === 'Codex' && !(listed.conversations || []).some((c) => c.key === 'codex:msg-from'),
      'the list gives the other conversation as open in a window and reached on Agent Tower\'s channel, and leaves out the sender', listed);
    const forged = await ask({ kind: 'send', from: { sourceId: 'codex', sessionId: 'msg-to' }, to: 'codex:msg-from', text: 'Pretending to be it.' });
    check(!!forged && forged.outcome === 'refused' && /found no record/.test(forged.reason) && (await answers()).length === before + 1,
      'a request its agent finds no record of is refused, and nothing is typed', forged);
    await setting('agentTower.messages.maxPerTenMinutes', undefined);
    await sleep(500);

    /* Stand-ins for Claude Code's and OpenCode's extensions next to Codex, and a message in each of the nine directions
       between them. */
    const added = await src('return src.addMessengers(arg);', {
      claude: [conv('msg-cc-1', 'Claude Code sender', 'working', 'working'), conv('msg-cc-2', 'Claude Code receiver', 'idle', 'stopped'),
        conv('msg-cc-quiet', 'Claude Code with no address', 'idle', 'stopped')],
      opencode: [conv('ses_msgOpen1', 'OpenCode sender', 'working', 'working'), conv('ses_msgOpen2', 'OpenCode receiver', 'idle', 'stopped')],
      confirms: ['claude-code:msg-cc-1', 'opencode-plus:ses_msgOpen1'], quiet: ['msg-cc-quiet'] });
    check(added === true, 'stand-ins for Claude Code\'s and OpenCode\'s extensions take part in messages beside Codex', added);
    await sleep(1500);
    await exec('agentTower.showStatus');
    const keyed = (k) => { const i = k.indexOf(':'); return { sourceId: k.slice(0, i), sessionId: k.slice(i + 1) }; };
    const via = (k) => (keyed(k).sourceId === 'claude-code' ? 'command' : 'tool');
    const SENDERS = { 'claude-code:msg-cc-1': 'Claude Code sender', 'codex:msg-from': 'Sender of the message', 'opencode-plus:ses_msgOpen1': 'OpenCode sender' };
    const NINE = [['claude-code:msg-cc-1', 'claude-code:msg-cc-quiet'], ['claude-code:msg-cc-1', 'codex:msg-cx'], ['claude-code:msg-cc-1', 'opencode-plus:ses_msgOpen2'],
      ['codex:msg-from', 'claude-code:msg-cc-2'], ['codex:msg-from', 'codex:msg-cx'], ['codex:msg-from', 'opencode-plus:ses_msgOpen2'],
      ['opencode-plus:ses_msgOpen1', 'claude-code:msg-cc-2'], ['opencode-plus:ses_msgOpen1', 'codex:msg-cx'], ['opencode-plus:ses_msgOpen1', 'opencode-plus:ses_msgOpen2']];
    const NATIVE = ['claude-code:msg-cc-1', 'claude-code:msg-cc-2'];
    const typedBefore = (await answers()).length;
    const results = await Promise.all(NINE.map(([from, to]) => ask({ kind: 'send', from: keyed(from), to, text: `From ${from} to ${to}.`, via: via(from) })));
    check(NINE.every(([, to], i) => !!results[i] && results[i].outcome === 'submitted' && results[i].count === 1 && results[i].to === to),
      'a message in each of the nine directions between Claude Code, Codex and OpenCode is sent on Agent Tower\'s channel and counted once for its pair', results);
    const typedNow = (await answers()).slice(typedBefore).map((a) => ({ sourceId: 'codex', sessionId: a.sessionId, text: a.text }))
      .concat(await src('return src.messengerAnswers();'));
    const each = (list) => list.map((x) => `${x.sourceId}:${x.sessionId} | ${x.text}`).sort();
    check(JSON.stringify(each(typedNow)) === JSON.stringify(each(NINE.map(([from, to]) => Object.assign(keyed(to),
      { text: `Message from "${SENDERS[from]}" (${from}), not from the user:\nFrom ${from} to ${to}.` })))),
    'each receiver gets exactly the messages sent to it, each after a first line naming its sender', typedNow);
    const fromCc = await ask({ kind: 'list', from: keyed('claude-code:msg-cc-1') });
    const fromOc = await ask({ kind: 'list', from: keyed('opencode-plus:ses_msgOpen1'), via: 'tool' });
    const way = (l, key) => { const c = l && (l.conversations || []).find((x) => x.key === key); return c ? [c.agent, c.channel, c.instruction || ''] : null; };
    const ways = [way(fromCc, 'claude-code:msg-cc-2'), way(fromCc, 'claude-code:msg-cc-quiet'), way(fromCc, 'codex:msg-cx'), way(fromCc, 'opencode-plus:ses_msgOpen2'),
      way(fromOc, 'claude-code:msg-cc-2'), way(fromOc, 'codex:msg-cx'), way(fromOc, 'opencode-plus:ses_msgOpen2')];
    check(JSON.stringify(ways) === JSON.stringify([['Claude Code', 'claude-code-send-message', 'Send it with SendMessage to "name-msg-cc-2".'], ['Claude Code', 'agent-tower', ''],
      ['Codex', 'agent-tower', ''], ['OpenCode', 'agent-tower', ''], ['Claude Code', 'agent-tower', ''], ['Codex', 'agent-tower', ''], ['OpenCode', 'agent-tower', '']]),
    'the list from Claude Code gives SendMessage, with its sentence, for the Claude Code conversation it reaches and Agent Tower\'s channel for the others; from OpenCode, Agent Tower\'s channel for all', ways);
    const typedThen = (await answers()).length + (await src('return src.messengerAnswers();')).length;
    const nat = await ask({ kind: 'send', from: keyed(NATIVE[0]), to: NATIVE[1], text: `From ${NATIVE[0]} to ${NATIVE[1]}.`, via: via(NATIVE[0]) });
    const typedLater = (await answers()).length + (await src('return src.messengerAnswers();')).length;
    check(!!nat && nat.outcome === 'native' && nat.channel === 'claude-code-send-message' && nat.instruction === 'Send it with SendMessage to "name-msg-cc-2".'
      && nat.to === 'claude-code:msg-cc-2' && typedLater === typedThen,
    'Claude Code to a Claude Code conversation that SendMessage reaches gets the SendMessage instruction back, and nothing is typed for it', nat);
    const roomy3 = await page.evaluate(() => { const e = document.getElementById('workbench.parts.editor'); return !e || e.offsetHeight < 40; });
    if (!roomy3) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(500); }
    await look('messages-pairs', { expect: 'The Output panel, maximized, with Agent Tower chosen. Its last line ends "(send from claude-code:msg-cc-1 '
      + 'to claude-code:msg-cc-2): native". The two lines above it end "(list from claude-code:msg-cc-1): listed" and "(list from opencode-plus:ses_msgOpen1): listed". Above those '
      + 'are lines of the form "message <key> (send from <sender> to <receiver>): submitted", in no fixed order, for senders and receivers among claude-code:msg-cc-1, claude-code:msg-cc-2, '
      + 'claude-code:msg-cc-quiet, codex:msg-from, codex:msg-cx, opencode-plus:ses_msgOpen1 and opencode-plus:ses_msgOpen2. Each line may wrap onto two to four rows, and the '
      + 'earlier lines are scrolled out of the picture. No line in view says refused, notReceived, failed or error.' }, page.locator('#workbench\\.parts\\.panel'));
    if (!roomy3) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(300); }
    await src('return src.removeMessengers();');
    await sleep(500);
    await exec('agentTower.showStatus');
    const said = await until(() => {
      const f = walk(path.join(profile.user, 'logs')).filter((x) => /Agent Tower\.log$/.test(x)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
      const text = f ? fs.readFileSync(f, 'utf8') : '';
      return /Messages folder: .*in use, at most 30 between two conversations in 10 minutes/.test(text) && text;
    }, 10000, 300);
    check(!!said && /message \w+ \(send from codex:msg-from to codex:msg-to\): submitted/.test(said) && /\(list from codex:msg-from\): listed/.test(said)
      && /\(send from codex:msg-to to codex:msg-from\): refused/.test(said),
    'the Agent Tower output has a line for each request and what came of it, and Show Status names the messages folder and the limit, back at 30', said && said.split('\n').filter((l) => /message |Messages folder/.test(l)));
    const roomy = await page.evaluate(() => { const e = document.getElementById('workbench.parts.editor'); return !e || e.offsetHeight < 40; });
    if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(500); }
    /* Show Status writes each engine's lines after the session list, so the line this picture is about is above the
       panel's last lines: with auto scrolling off, the output is scrolled until that line is in the middle of the view. */
    await exec('workbench.output.action.toggleAutoScroll').catch(() => {});
    /* The editor's own box is the part that shows; the box of its lines is as tall as the whole output. */
    const linesBox = await page.locator('#workbench\\.parts\\.panel .monaco-editor').first().boundingBox().catch(() => null);
    const folderAt = () => page.evaluate(() => {
      const ed = document.querySelector('#workbench\\.parts\\.panel .monaco-editor');
      const a = ed && ed.getBoundingClientRect();
      /* The editor draws a line's spaces as no-break spaces. */
      const l = ed && [...ed.querySelectorAll('.view-line')].find((x) => { const b = x.getBoundingClientRect(); return /Messages folder:/.test(x.textContent.replace(/\u00a0/g, ' ')) && b.top >= a.top && b.bottom <= a.bottom; });
      return l ? (l.getBoundingClientRect().top - a.top) / a.height : null;
    });
    let folder = null;
    if (linesBox) {
      await page.mouse.move(linesBox.x + linesBox.width / 2, linesBox.y + linesBox.height / 2);
      for (let i = 0; i < 80; i++) {
        folder = await folderAt();
        if (folder !== null && folder >= 0.3) break;
        await page.mouse.wheel(0, -40);
        await sleep(120);
      }
    }
    check(folder !== null && folder >= 0.2 && folder <= 0.8, 'the line naming the messages folder is in the middle of the Output panel for the picture', folder);
    await look('messages-log', { expect: 'The Output panel, maximized, with Agent Tower chosen, scrolled so that the line "Messages folder: ... (in use, at most 30 between two conversations in 10 minutes)" that Show Status wrote is in the middle of the picture. Around it are its other lines, as far as they fit: above it the version and protocol, Workspace trusted: yes, the extension using it, the token mode and the answers folder; below it the conversation in front, the "Source codex" line and the start of the session list. Lines may wrap onto a second row.' },
      page.locator('#workbench\\.parts\\.panel'));
    await exec('workbench.output.action.toggleAutoScroll').catch(() => {});
    if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(300); }
  });

  /* The limit of messages between two conversations in ten minutes (src/messages.js), with the clock that times the
     pairs moved ahead by the window tests' handle (messages.js moveClock) so that the step does not wait ten minutes,
     and the notice the lead of the sender gets (src/supervisors/notices.js `limit`). The Codex stand-in offers its
     conversations as supervisors, and the supervisors' table, in the form the Supervisor panel writes it, makes Window
     lead the lead of Chatty sender. */
  await step('messages-window', async () => {
    needs('first-start');
    const API = 'const api = vscode.extensions.getExtension("xnervwang.agent-tower").exports.agentTower;';
    const MESSAGES = 'const m = require(require("path").join(vscode.extensions.getExtension("xnervwang.agent-tower").extensionPath, "src", "messages.js"));';
    const moveClock = (ms) => call(`${MESSAGES} return m.moveClock(arg);`, ms);
    const dir = path.join(profile.shared, 'messages');
    const sup = path.join(profile.shared, 'supervisors');
    const ask = async (request) => {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const key = Date.now().toString(16) + require('crypto').randomBytes(6).toString('hex');
      fs.writeFileSync(path.join(dir, `${key}.json`), JSON.stringify(Object.assign({ format: 1, key, at: Date.now(), via: 'command' }, request)));
      const file = path.join(dir, `${key}.result.json`);
      return until(() => { try { const r = JSON.parse(fs.readFileSync(file, 'utf8')); fs.unlinkSync(file); return r; } catch (_) { return null; } }, 30000, 200);
    };
    const FROM = { sourceId: 'codex', sessionId: 'mw-a' }, TO = 'codex:mw-b';
    await exec('agentTower.showStatus');
    await setting('agentTower.messages.maxPerTenMinutes', 30);
    await src('return src.configure({ supervise: true, canDeliver: true, outcome: { outcome: "submitted" }, confirms: ["mw-a"] });');
    await conversations([conv('mw-lead', 'Window lead', 'idle', 'stopped'), conv('mw-a', 'Chatty sender', 'working', 'working'),
      conv('mw-b', 'Chatty receiver', 'idle', 'stopped')]);
    let roomy = true;
    try {
      await openConv('mw-b');
      await openConv('mw-a');
      await openConv('mw-lead');
      await frontIs('Window lead');
      const entries = path.join(sup, 'windows');
      const hostPid = await call('return process.pid;');
      const kept = await until(() => { try { return fs.readdirSync(entries).find((n) => n.startsWith(`${hostPid}-`) && n.endsWith('.json')) || null; } catch (_) { return null; } }, 90000, 500);
      check(!!kept, 'set up: the window keeps the supervisors in the shared folder', { entries, hostPid });
      fs.mkdirSync(sup, { recursive: true });
      fs.writeFileSync(path.join(sup, 'stewards.json.tmp'), JSON.stringify({ version: 5,
        stewards: { 'codex:mw-lead': { manages: ['codex:mw-a'], at: Date.now(), title: 'Window lead', names: { 'codex:mw-a': 'Chatty sender' }, paths: {} } },
        leads: { 'codex:mw-a': { lead: 'codex:mw-lead', term: 1, at: Date.now(), why: 'first' } }, tickets: {} }));
      fs.renameSync(path.join(sup, 'stewards.json.tmp'), path.join(sup, 'stewards.json'));
      const led = await until(async () => { const l = await call(`${API} return api.stewardsOf('codex', 'mw-a');`); return Array.isArray(l) && l.length && l; }, 20000, 300);
      check(!!led && led[0].sessionId === 'mw-lead' && led[0].lead === true, 'set up: Window lead leads Chatty sender', led);

      const before = (await answers()).length;
      const sent = [];
      for (let i = 1; i <= 30; i++) sent.push(await ask({ kind: 'send', from: FROM, to: TO, text: `Message ${i} of the exchange.` }));
      check(sent.every((r, i) => !!r && r.outcome === 'submitted' && r.count === i + 1 && r.max === 30),
        'thirty messages from one conversation to another within ten minutes all go, each counted against agentTower.messages.maxPerTenMinutes', sent.map((r) => r && [r.outcome, r.count, r.max]));
      const over = await ask({ kind: 'send', from: FROM, to: TO, text: 'Message 31 of the exchange.' });
      const typed = (await answers()).slice(before).filter((a) => a.sessionId === 'mw-b');
      check(!!over && over.outcome === 'refused' && over.count === 30 && over.max === 30 && typeof over.retryAt === 'number'
        && /^this conversation and "Chatty receiver" have sent each other 30 messages in the last 10 minutes, the most the agentTower\.messages\.maxPerTenMinutes setting allows \(now 30\)\. They can message each other again in about (9|10) minutes$/.test(over.reason)
        && typed.length === 30,
      'the 31st within ten minutes is refused, telling the sender how long until the two can message each other again, and is not typed', { over, typed: typed.length });
      const told = await until(async () => {
        const t = (await answers()).slice(before).filter((a) => a.sessionId === 'mw-lead').map((a) => a.text).join('\n');
        return /have sent each other 30 messages in the last 10 minutes/.test(t) && t;
      }, 120000, 500);
      check(!!told && told.includes('"Chatty sender" (codex:mw-a) and "Chatty receiver" (codex:mw-b) have sent each other 30 messages in the last 10 minutes')
        && /refused the next one, from "Chatty sender", at \d\d:\d\d UTC\. They can message each other again from \d\d:\d\d UTC, in about (\d+ minutes?|\d+ seconds?)\./.test(told),
      'Window lead, the sender\'s lead, gets a notice that names the two, how many messages they sent, who was refused and when they can message each other again', told);
      roomy = await page.evaluate(() => { const e = document.getElementById('workbench.parts.editor'); return !e || e.offsetHeight < 40; });
      if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(500); }
      await look('messages-window-log', { expect: 'The Output panel, maximized, with Agent Tower chosen. Among its last lines, each starting with a time and most wrapping onto further rows: '
        + 'lines of the form "message <key> (send from codex:mw-a to codex:mw-b): submitted", then one ending "(send from codex:mw-a to codex:mw-b): refused (this conversation and '
        + '"Chatty receiver" have sent each other 30 messages in the last 10 minutes, the most the agentTower.messages.maxPerTenMinutes setting allows (now 30). They can message each '
        + 'other again in about 10 minutes)" or "in about 9 minutes", and after it a line "supervisor codex:mw-lead: 1 change(s) sent". Other lines may come between them. '
        + 'No line in view says failed or error.' }, page.locator('#workbench\\.parts\\.panel'));
      if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(300); roomy = true; }

      check(await moveClock(10 * 60e3 + 1000) === true, "the window tests' handle moves the clock that times the pairs ten minutes ahead");
      const again = await ask({ kind: 'send', from: FROM, to: TO, text: 'Ten minutes later.' });
      check(!!again && again.outcome === 'submitted' && again.count === 1
        && (await answers()).slice(before).filter((a) => a.sessionId === 'mw-b').length === 31,
      'ten minutes later by that clock the next message goes and is typed, with nobody writing in either conversation', again);
    } finally {
      if (!roomy) await exec('workbench.action.toggleMaximizedPanel');
      await moveClock(0).catch(() => false);
      fs.rmSync(path.join(sup, 'stewards.json'), { force: true });
      await src('return src.configure({ supervise: false });');
      await setting('agentTower.messages.maxPerTenMinutes', undefined);
    }
  });

  /* Supervisors in any agent (docs/protocol.md): a stand-in OpenCode source whose conversations can supervise,
     beside the Codex stand-in, which cannot; confirmRequest() asked about a supervisor's recorded tool call; a notice
     to the supervisor through deliver(); and the request the shared Python writes into Agent Tower's relay folder,
     taken and checked here in place of the window that shows the supervisor. This window shows no conversation of the
     stand-in source, so Agent Tower here leaves the request alone (src/supervisors/relay.js take()), and the step reads
     it as written, field by field. Agent Tower's own relay is in the chat window's supervisors step
     (test/vscode/chat/lib/supervisors.js) and test/parts/64d and 64e. */
  await step('supervisors', async () => {
    needs('first-start');
    const API = 'const api = vscode.extensions.getExtension("xnervwang.agent-tower").exports.agentTower;';
    const SUP = 'ses_supLead1', KEY = 'opencode-plus:ses_supLead1', LOOKED = 'codex:sup-cx', TEXT = 'Please rerun the failing suite.';
    const NO_RECORD = 'the supervisor\'s agent has no record of that call.';
    await exec('agentTower.showStatus');
    await conversations([conv('sup-cx', 'Codex conversation looked after', 'idle', 'stopped')]);
    await src('return src.configure({ canDeliver: true, outcome: { outcome: "submitted" } });');
    const added = await src('return src.addSupervisor(arg);', [conv(SUP, 'OpenCode supervisor', 'working', 'working')]);
    check(added === true, 'a stand-in OpenCode source that lists supervise registers beside the Codex stand-in, which does not', added);
    const everyone = await until(async () => {
      const l = await src('return src.everyone();');
      return l && l.some((c) => c.sessionId === SUP) && l.some((c) => c.sessionId === 'sup-cx') && l;
    }, 15000, 300);
    const flag = (id) => { const c = (everyone || []).find((x) => x.sessionId === id); return c ? c.supervises : null; };
    check(flag(SUP) === true && flag('sup-cx') === 'none',
      'allConversations() gives supervises: true to the OpenCode conversation and no such field to the Codex conversation, whose source does not list supervise', everyone);

    /* The length of a batch of supervisor notices, which the window writes beside the supervisors' table so that the
       conversation host batches them the same way (src/supervisors/notice-batch.js), and writes again once it changes. */
    const batchFile = path.join(profile.shared, 'supervisors', 'notice-batch.json');
    const batchMinutes = () => { try { return JSON.parse(fs.readFileSync(batchFile, 'utf8')).minutes; } catch (_) { return null; } };
    const keptBatch = await until(async () => batchMinutes() !== null, 15000, 300) ? batchMinutes() : null;
    await setting('agentTower.supervisors.noticeBatchMinutes', 4);
    const setBatch = await until(async () => batchMinutes() === 4, 15000, 300) ? 4 : batchMinutes();
    await setting('agentTower.supervisors.noticeBatchMinutes', undefined);
    const clearedBatch = await until(async () => batchMinutes() === 10, 15000, 300) ? 10 : batchMinutes();
    check(keptBatch === 10 && setBatch === 4 && clearedBatch === 10,
      'the window writes agentTower.supervisors.noticeBatchMinutes beside the supervisors\' table, 10 while it is not set, and writes 4 at once when it is set to 4 and 10 again once it is removed',
      { keptBatch, setBatch, clearedBatch });

    const confirm = (sourceId, sessionId, kind, text, details) => call(`${API} return api.confirmRequest(...arg);`, [sourceId, sessionId, kind, text, details]);
    const relayOf = (to = LOOKED) => ({ to, action: 'send', asked: false, at: Date.now(), via: 'tool' });
    await src('return src.supervisorCalled(arg);', { sessionId: SUP, tool: 'supervise_relay', params: { text: TEXT, to: LOOKED } });
    const yes = await confirm('opencode-plus', SUP, 'relay', TEXT, relayOf());
    const no = [await confirm('opencode-plus', SUP, 'relay', 'Please rerun the failing suite!', relayOf()), await confirm('opencode-plus', SUP, 'relay', TEXT, relayOf('codex:other')),
      await confirm('opencode-plus', 'ses_supOther', 'relay', TEXT, relayOf()), await confirm('codex', 'sup-cx', 'relay', TEXT, relayOf())];
    check(yes === true && no.every((x) => x === false), 'through the interface, confirmRequest() is true for the call the supervisor\'s agent recorded, and false for a text '
      + 'one character off, another conversation, another supervisor, and an agent that does not list supervise', { yes, no });

    const notice = 'Supervisor notice from Agent Tower, not a message from the user: "Codex conversation looked after" is waiting for you.';
    const typedBefore = (await answers()).length;
    const told = await call(`${API} return api.deliver(arg);`, { sourceId: 'opencode-plus', sessionId: SUP, text: notice });
    const heard = await src('return src.supervisorAnswers();');
    check(!!told && told.outcome === 'submitted' && heard.length === 1 && heard[0].sessionId === SUP && heard[0].text === notice && (await answers()).length === typedBefore,
      'a notice to the supervisor through deliver() reaches the OpenCode stand-in word for word, and nothing is typed into the Codex stand-in', { told, heard });

    /* The shared Python as the OpenCode plugin carries it, writing into a Claude Code data folder of this run. */
    const cp = require('child_process');
    const python = ['python3', 'python'].find((p) => { try { return cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)'], { env }).status === 0; } catch (_) { return false; } });
    if (!python) note('no Python 3.7 or later here: no request from the shared Python was written');
    else {
      const repo = path.join(__dirname, '..', '..');
      const hooks = path.join(path.dirname(profile.home), 'supervisor-hooks');
      fs.mkdirSync(hooks, { recursive: true });
      for (const d of ['hooks', 'claude']) {
        for (const f of fs.readdirSync(path.join(repo, 'shared', 'plugin', d)).filter((x) => x.endsWith('.py'))) fs.copyFileSync(path.join(repo, 'shared', 'plugin', d, f), path.join(hooks, f));
      }
      fs.copyFileSync(path.join(repo, 'shared', 'plugin', 'opencode', 'plan_agent.py'), path.join(hooks, 'plan_agent.py'));
      const config = path.join(path.dirname(profile.home), 'claude-config');
      /* The supervisors' table and its relay folder are in Agent Tower's shared folder (claude_data.py
         kept_by_agent_tower()), which the shared Python finds from the same environment as the window. */
      const rule = fs.readFileSync(path.join(repo, 'shared', 'plugin', 'hooks', 'claude_data.py'), 'utf8');
      const named = (constant) => rule.match(new RegExp(`^${constant} = "([^"]+)"$`, 'm'))[1];
      const relay = path.join(profile.shared, named('SUPERVISORS'), 'relay');
      const supLine = require(path.join(repo, 'src', 'supervisor-line.js'));
      const write = (text) => new Promise((resolve) => {
        const c = cp.spawn(python, ['-B', '-c', `import json, sys\nsys.path.insert(0, sys.argv[1])\nimport supervising as S\n`
          + 'got = S.request_relay(sys.argv[2], sys.argv[3], sys.argv[4], via="tool")\n'
          + 'print(json.dumps({"outcome": got.get("outcome"), "reason": got.get("reason"), "said": S.describe(got, "relay")}))', hooks, KEY, LOOKED, text],
        { env: Object.assign({}, env, { CLAUDE_CONFIG_DIR: config, PYTHONDONTWRITEBYTECODE: '1' }) });
        let outText = '', err = '';
        c.stdout.on('data', (d) => { outText += d; });
        c.stderr.on('data', (d) => { err += d; });
        c.on('close', (status) => { try { resolve(JSON.parse(outText)); } catch (_) { resolve({ status, err: (err || outText).slice(-600) }); } });
      });
      /* The window that shows the supervisor, played here: it takes the request by renaming it, asks the supervisor's
         agent through confirmRequest(), passes a confirmed send on with deliver() after the supervisor's first line, and
         answers in <id>.result.json. */
      const take = async () => {
        const name = await until(() => { try { return fs.readdirSync(relay).find((n) => /^[0-9a-f-]{36}\.v4\.json$/.test(n)) || null; } catch (_) { return null; } }, 20000, 100);
        if (!name) return null;
        const held = path.join(relay, name.replace(/\.v4\.json$/, `.taken-${process.pid}`));
        fs.renameSync(path.join(relay, name), held);
        const r = JSON.parse(fs.readFileSync(held, 'utf8'));
        const { tool, text, ...rest } = r.call || {};
        const i = String(r.caller).indexOf(':');
        const ok = await confirm(r.caller.slice(0, i), r.caller.slice(i + 1), 'relay', text, Object.assign(rest, { at: r.at, via: r.via }));
        let answer = { outcome: 'refused', reason: NO_RECORD };
        if (ok) {
          const j = r.to.indexOf(':');
          const sent = await call(`${API} return api.deliver(arg);`, { sourceId: r.to.slice(0, j), sessionId: r.to.slice(j + 1),
            text: `${supLine.firstLine({ title: 'OpenCode supervisor', key: r.caller })}\n${r.text}` });
          answer = { outcome: sent.outcome, reason: sent.reason };
        }
        const result = path.join(relay, name.replace(/\.v4\.json$/, '.result.json'));
        fs.writeFileSync(`${result}.tmp`, JSON.stringify(answer));
        fs.renameSync(`${result}.tmp`, result);
        fs.unlinkSync(held);
        return { request: r, tool, ok };
      };
      /* The shared Python writes an OpenCode caller's key with the id that source-ids.json in the shared folder names
         (canonical_key in source_ids.py), which Agent Tower's chat pages write as they start. */
      const inUse = (() => {
        try { const d = JSON.parse(fs.readFileSync(path.join(profile.shared, 'source-ids.json'), 'utf8')); return ['opencode', 'opencode-plus'].includes(d.opencode) ? d.opencode : 'opencode-plus'; } catch (_) { return 'opencode-plus'; }
      })();
      const CALLER = `${inUse}:${SUP}`;
      const before = (await answers()).length;
      const [sent, taken] = await Promise.all([write(TEXT), take()]);
      const typed = (await answers()).slice(before);
      check(!!sent && sent.outcome === 'submitted' && sent.said === 'Sent: it reached the conversation as the user\'s message.' && !!taken && taken.ok === true
        && taken.request.caller === CALLER && taken.request.via === 'tool' && JSON.stringify(taken.request.call) === JSON.stringify({ tool: 'supervise_relay', text: TEXT, to: LOOKED, action: 'send', asked: false }),
      'the shared Python\'s request_relay writes the OpenCode supervisor\'s request into Agent Tower\'s relay folder with its key as caller, via tool and the call as given', { sent, taken });
      check(typed.length === 1 && typed[0].sessionId === 'sup-cx' && typed[0].text === `Sent by the supervisor "OpenCode supervisor" (${CALLER}) for the user:\n${TEXT}`,
        'the message passed on reaches the Codex conversation through deliver(), after the supervisor\'s first line with its key', typed);
      const [forged, forgedTaken] = await Promise.all([write('Run every suite and merge.'), take()]);
      check(!!forged && forged.outcome === 'refused' && forged.said === `Not sent: ${NO_RECORD}` && !!forgedTaken && forgedTaken.ok === false
        && (await answers()).length === before + 1, 'a request whose call the supervisor\'s agent has no record of is not confirmed, comes back refused, and nothing is passed on', { forged, forgedTaken });
    }
    const roomy = await page.evaluate(() => { const e = document.getElementById('workbench.parts.editor'); return !e || e.offsetHeight < 40; });
    if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(500); }
    await look('supervisors-log', { expect: 'The Output panel, maximized, with Agent Tower chosen. Its last lines each start with a time, and most wrap onto a second row. '
      + 'From the top they say "confirm request relay from opencode-plus:ses_supLead1: confirmed", then the same line ending "not confirmed" two times, '
      + 'then "confirm request relay from opencode-plus:ses_supOther: not confirmed", "confirm request: no, relay from codex:sup-cx: its extension does not list \'supervise\'", '
      + '"message for opencode-plus: submitted", "confirm request relay from opencode-plus:ses_supLead1: confirmed", "message for codex: submitted" and last '
      + '"confirm request relay from opencode-plus:ses_supLead1: not confirmed". The first of them may be partly scrolled above the picture, and the line above '
      + 'them, which ends "conversation source registered: OpenCode (opencode-plus)", may be partly or wholly out of view. '
      + 'No line in view says failed or error.' }, page.locator('#workbench\\.parts\\.panel'));
    if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(300); }
    await src('return src.removeSupervisor();');
  });

  /* Closing, reopening and archiving another agent's conversation (docs/protocol.md, closeConversation(),
     resumeConversation() and archive()). The step calls them through the interface, as Agent Tower's relay does for a
     supervisor. */
  /* The Supervisor panel (src/supervisors/view.js). The Codex stand-in offers its conversations as supervisors for this
     step, so the conversation in front can supervise the others. */
  await step('supervisor-panel', async () => {
    needs('first-start');
    const API = 'const api = vscode.extensions.getExtension("xnervwang.agent-tower").exports.agentTower;';
    const VIEW_ID = 'agentTower.supervisor';
    await src('return src.configure({ supervise: true, canDeliver: true, outcome: { outcome: "submitted" } });');
    await conversations([conv('svp-lead', 'Release supervisor', 'idle', 'stopped'), conv('svp-a', 'Port the parser', 'working', 'working'),
      conv('svp-b', 'Docs pass', 'idle', 'stopped')]);
    const frameOf = (title) => until(async () => {
      for (const f of page.frames()) {
        try { if (await f.evaluate((t) => { const h = document.querySelector('#body .who .t'); return !!h && (h.dataset.full || h.textContent) === t; }, title)) return f; } catch (_) { /* not that frame */ }
      }
      return null;
    }, 20000, 300);
    let roomy = true;
    try {
      await openConv('svp-a');
      await openConv('svp-b');
      await openConv('svp-lead');
      await frontIs('Release supervisor');
      /* The entry is <pid>-<machine>.json, the machine named for the extension host's pid domain. */
      const entries = path.join(profile.shared, 'supervisors', 'windows');
      const hostPid = await call('return process.pid;');
      const kept = await until(() => { try { return fs.readdirSync(entries).find((n) => n.startsWith(`${hostPid}-`) && n.endsWith('.json')) || null; } catch (_) { return null; } }, 90000, 500);
      check(!!kept, 'the window keeps the supervisors in the shared folder and writes its entry beside the table', { entries, hostPid });
      await exec(`${VIEW_ID}.focus`);
      /* Room for the whole list in the pictures; put back at the end. */
      roomy = await page.evaluate(() => { const e = document.getElementById('workbench.parts.editor'); return !e || e.offsetHeight < 40; });
      if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(500); }
      let f = await frameOf('Release supervisor');
      check(!!f, 'the Supervisor panel opens in the bottom panel about the conversation in front', f ? 'found' : 'no frame');
      if (!f) return;
      const rows = () => f.evaluate(() => [...document.querySelectorAll('li.row')].map((li) => ({ title: li.querySelector('.name').textContent,
        ticked: li.querySelector('input[data-key]').checked, role: (li.querySelector('.role') || { textContent: '' }).textContent })));
      const before = await until(async () => { const r = await rows(); return r.length === 2 && r; }, 15000, 300);
      check(!!before && before.every((r) => !r.ticked) && sameList(before.map((r) => r.title).sort(), ['Docs pass', 'Port the parser']),
        'it lists the other two open conversations in their agent\'s group, none ticked', before);
      /* The conversation in front is a Codex one: the panel is its own list, with no word of choosing it in the box first. */
      const ownList = await f.evaluate(() => ({ boxes: document.querySelectorAll('li.row input[data-key]').length, text: document.body.innerText }));
      check(ownList.boxes === 2 && !/choose it under Supervisor/i.test(ownList.text),
        'with a Codex conversation in front, the panel gives it its own list to tick, and does not send the user to the Supervisor box first', ownList);
      const heads = await f.evaluate(() => [...document.querySelectorAll('.ghead .gname')].map((g) => g.textContent));
      check(sameList(heads, ['Codex']), 'a Codex conversation is grouped under its agent, whichever window shows it', heads);
      /* The box offers only the conversations counted as open, and the one in front was opened last: it is read once it
         offers all three, or as it stands after a few seconds. */
      const readBox = () => f.evaluate(() => { const b = document.querySelector('select[data-subject]'); return b ? { title: b.title, chosen: b.options[b.selectedIndex].text, all: [...b.options].map((o) => o.text) } : null; });
      const box = (await until(async () => { const b = await readBox(); return b && b.all.length >= 4 ? b : null; }, 10000, 300)) || await readBox();
      check(!!box && box.title === 'The conversation whose list this is' && box.chosen === 'The conversation in front' && box.all[0] === 'The conversation in front'
        && sameList(box.all.slice(1).sort(), ['Docs pass (Codex)', 'Port the parser (Codex)', 'Release supervisor (Codex)']),
      'a Supervisor box at the top offers The conversation in front, chosen, and each conversation that can supervise as its title and agent', box);
      await look('supervisor-panel', { expect: 'The bottom panel shows the Supervisor tab. Its first line reads Supervisor followed by a drop-down box that shows The conversation in front. The next line reads Managed by Release supervisor: 0, the title in full, followed on the same line, or together on the line under it where the line has no room for them, by two switches, All, including new ones and New conversations, both off, and the buttons Select all and Clear. Under it a group headed Codex, the agent of the stand-in conversations, with an unticked box before the name and 0/2 after it, holds two rows, Docs pass and Port the parser, each with an unticked checkbox, its title in the link colour and, at the right end of the row in grey, how long ago it was active (such as just now); Port the parser has a green dot before its title.' },
        page.locator('#workbench\\.parts\\.panel'));
      /* Where the heading's line has no room for the whole title, the panel cuts it to the letters that fit: its box hides
         no letter, the colon comes right after the ellipsis, and the whole title is its hover. */
      const head = await f.evaluate(() => {
        const t = document.querySelector('#body .who .t'), colon = document.querySelector('#body .who > span:last-child');
        const r = document.createRange();
        r.selectNodeContents(t);
        return { text: t.textContent, full: t.dataset.full || t.textContent, hover: t.title, hidden: t.scrollWidth > t.clientWidth,
          gap: Math.round((colon.getBoundingClientRect().left - r.getBoundingClientRect().right) * 10) / 10 };
      });
      check(head.full === 'Release supervisor' && !head.hidden && Math.abs(head.gap) <= 0.5
        && (head.text === head.full ? !head.hover : head.text.endsWith('…') && head.full.startsWith(head.text.slice(0, -1)) && head.hover === head.full),
      'the heading\'s title hides no letter in its box: whole, or cut to its first letters and an ellipsis with the colon right after it and the whole title as its hover', head);
      await f.click('input[data-key="codex:svp-a"]');
      const after = await until(async () => { const r = await rows(); const a = r.find((x) => x.title === 'Port the parser'); return a && a.ticked && a.role === 'Lead' && r; }, 15000, 300);
      const stewards = await call(`${API} return api.stewardsOf('codex', 'svp-a');`);
      check(!!after && sameList((stewards || []).map((s) => [s.sessionId, s.lead, s.title]), [['svp-lead', true, 'Release supervisor']]),
        'a tick in the panel makes the conversation in front its lead supervisor, which the core\'s stewardsOf() reports', { after, stewards });
      /* The heading's words with the whole title, which the panel may have cut short in a narrow line. */
      const count = await f.evaluate(() => { const w = document.querySelector('.who').cloneNode(true), t = w.querySelector('.t'); if (t && t.dataset.full) t.textContent = t.dataset.full; return w.textContent; });
      /* The supervisor's gold-framed letter icon, drawn in the page (an SVG), right after the title. */
      const icon = await f.evaluate(() => {
        const c = document.querySelector('#body .who .steward svg'), t = document.querySelector('#body .who .t');
        if (!c || !t) return null;
        const r = c.getBoundingClientRect(), tr = t.getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height), after: r.left >= tr.right - 1, gold: c.innerHTML.includes('#FFC83D'), crown: !!document.querySelector('#body .crown') };
      });
      check(/^Managed by Release supervisor: 1/.test(count) && !!icon && icon.w === 16 && icon.h === 16 && icon.after && icon.gold && !icon.crown,
        "and the heading counts it, the supervisor now with its gold-framed letter icon drawn right after its title", { count, icon });
      await look('supervisor-panel-ticked', { expect: 'The same Supervisor view: the box still shows The conversation in front, and the line under it now reads Managed by Release supervisor: 1, the title in full with a small icon right after it, before the colon: a green square with a white X outlined in gold, in a gold frame. Port the parser is ticked, with an orange bold Lead before its dot and, after its title, what it is doing (idle or working); Docs pass is unticked and a little fainter; the group\'s count reads 1/2 and its box shows a dash for part ticked.' },
        page.locator('#workbench\\.parts\\.panel'));
      /* The Lead mark's explanation shows while the pointer is on it, in a box the page draws in VS Code's hover colours above
         or below the mark; the mark carries no native title, and moving off takes the
         box away. */
      await f.hover('li.row .role.lead');
      const tip = await until(() => f.evaluate(() => {
        const b = document.querySelector('[data-sup-why]'), lead = document.querySelector('li.row .role.lead');
        if (!b || !lead) return null;
        const r = b.getBoundingClientRect(), l = lead.getBoundingClientRect(), s = getComputedStyle(b);
        return { text: b.textContent, why: lead.dataset.why, title: lead.getAttribute('title'), bg: s.backgroundColor, border: s.borderTopStyle,
          clear: r.bottom <= l.top + 0.5 || r.top >= l.bottom - 0.5, shown: r.width > 0 && r.height > 0 };
      }), 5000, 200);
      check(!!tip && tip.shown && tip.text === tip.why && /^This supervisor leads it/.test(tip.text) && tip.title === null && tip.bg !== 'rgba(0, 0, 0, 0)'
        && tip.border === 'solid' && tip.clear,
      'pointing at Lead shows its explanation in a box of the hover colours beside the mark, with no native title on it', tip);
      await look('supervisor-panel-hover', { expect: 'The same Supervisor view with the pointer on the orange Lead of Port the parser: a small box with a thin border, in the theme\'s hover colours, sits just above or below Lead and reads This supervisor leads it: only the lead acts on a conversation, and the other supervisors that manage it observe it, wrapped over a few lines; the rest of the panel is as before.' },
        page.locator('#workbench\\.parts\\.panel'));
      await f.hover('.who');
      check(!!(await until(() => f.evaluate(() => !document.querySelector('[data-sup-why]')), 5000, 200)), 'and moving off takes the box away');
      /* The background work a conversation of this window's chat pages started that ended without finishing, as those
         pages hear of it from its events (src/supervisors/window-events.js, src/views.js), with the conversation host not
         carrying the supervisors out, while the conversation is still in its turn: its lead is not told of it, as that
         turn sees how the work ended (test/parts/64v-supervisor-bg-session-ended.js covers a conversation that has
         stopped, told once). */
      const toldBefore = (await answers()).length;
      await call(`const bus = require(require('path').join(vscode.extensions.getExtension('xnervwang.agent-tower').extensionPath, 'src', 'supervisors', 'window-events.js'));
        const send = (ev) => bus.emit({ key: 'codex:svp-a', ev: Object.assign({ at: Date.now() }, ev) });
        send({ type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'for j in 2a2a2a2a; do "$CC" rm $j; done' } });
        for (const [id, title] of [['8ad5c2bf', 'sleep-900'], ['2a2a2a2a', 'own']]) {
          send({ type: 'background', kind: 'session', id, title, status: 'running' });
          send({ type: 'background', kind: 'session', id, title, status: 'done', outcome: 'stopped' });
        }
        const sid = '5b5b5b5b-1111-4222-8333-444455556666';
        send({ type: 'background', kind: 'worker', id: 'worker:' + sid, sessionId: sid, title: 'worker', status: 'running', state: 'busy' });
        send({ type: 'background', kind: 'worker', id: 'worker:' + sid, sessionId: sid, title: 'worker', status: 'done', outcome: 'ended', finished: false });
        return true;`);
      await new Promise((r) => setTimeout(r, 10000));
      const endedTold = (await answers()).slice(toldBefore).filter((a) => a.sessionId === 'svp-lead').map((a) => a.text).join('\n');
      check(!/8ad5c2bf|5b5b5b5b|2a2a2a2a/.test(endedTold),
        'with the window carrying the supervisors out, the lead is not told of background work that ended without finishing while the conversation is still in its turn',
        endedTold);
      /* The heading at the panel's widths, from as wide as the window allows (at most 1138 px) down to 290 px every 30 px:
         the panel moved beside the editor, the side bars closed, and narrowed by dragging the edge between the editor
         and it. At every width the title is whole, the heading's words being narrower than the panel, and the two
         switches and the two buttons are either after them on their line or together on the lines under them, none past
         the panel's right edge. A picture of the panel at each width goes to shots/supervisor-widths/. All put back
         after. */
      const partOpen = (id) => page.evaluate((x) => { const e = document.getElementById(x); return !!e && e.offsetWidth > 0 && e.offsetHeight > 0; }, id);
      const maxed = await page.evaluate(() => { const e = document.getElementById('workbench.parts.editor'); return !e || e.offsetHeight < 40; });
      const sideOpen = await partOpen('workbench.parts.sidebar'), auxOpen = await partOpen('workbench.parts.auxiliarybar');
      const widthsDir = path.join(shotsDir, 'supervisor-widths');
      fs.mkdirSync(widthsDir, { recursive: true });
      const pageWidth = () => f.evaluate(() => innerWidth).catch(() => 0);
      /* Drags the edge between the editor and the panel until the panel's page is about `want` px wide, or as close as
         the window lets it be; its width after. */
      const panelWidth = async (want) => {
        for (let i = 0; i < 4; i++) {
          const now = await pageWidth();
          if (!now || Math.abs(now - want) <= 2) return now;
          const edge = await page.evaluate(() => {
            const pr = document.getElementById('workbench.parts.panel').getBoundingClientRect();
            const sr = [...document.querySelectorAll('.monaco-sash.vertical')].map((e) => e.getBoundingClientRect())
              .find((r) => r.height > 100 && Math.abs((r.left + r.right) / 2 - pr.left) < 4);
            return sr && { x: (sr.left + sr.right) / 2, y: pr.top + pr.height / 2 };
          });
          if (!edge) return now;
          await page.mouse.move(edge.x, edge.y);
          await page.mouse.down();
          await page.mouse.move(edge.x - (want - now), edge.y, { steps: 8 });
          await page.mouse.up();
          await page.mouse.move(5, 5);
          await sleep(300);
        }
        return pageWidth();
      };
      /* The title as drawn, where the four controls are (`beside` its words when all four are on their line, `under` when
         all four are below it, `split` otherwise) and how far the furthest of them reaches past the panel's padding. */
      const headAt = () => f.evaluate(() => {
        const who = document.querySelector('#body .who'), t = who && who.querySelector('.t');
        const parts = [...document.querySelectorAll('#body .head label.every, #body .head .acts button')].map((e) => e.getBoundingClientRect());
        if (!t || parts.length !== 4) return null;
        const w = who.getBoundingClientRect(), mid = (r) => (r.top + r.bottom) / 2;
        const right = Math.max(w.right, ...parts.map((r) => r.right));
        return { width: innerWidth, title: t.textContent, full: t.dataset.full || t.textContent,
          place: parts.every((r) => Math.abs(mid(r) - mid(w)) < 4) ? 'beside' : parts.every((r) => r.top >= w.bottom - 1) ? 'under' : 'split',
          over: Math.round((right - (document.body.getBoundingClientRect().right - parseFloat(getComputedStyle(document.body).paddingRight))) * 10) / 10 };
      });
      const headSpec = (got) => ({ expect: `The Supervisor view beside the editor, about ${got} pixels wide. Its line under the Supervisor box reads Managed by Release supervisor: 1 with the title in full, not cut short by an ellipsis, and a small icon right after it, before the colon: a green square with a white X outlined in gold, in a gold frame. The two switches, All, including new ones and New conversations, and the buttons Select all and Clear come after it, on the same line or together on the lines under it, wrapping among themselves where narrow; none of them is cut off at the view's right edge. Under them the Codex group with its two rows.` });
      const seenAt = [];
      try {
        if (maxed) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(500); }
        if (sideOpen) await exec('workbench.action.closeSidebar');
        if (auxOpen) await exec('workbench.action.closeAuxiliaryBar');
        await exec('workbench.action.positionPanelRight');
        await sleep(800);
        await exec(`${VIEW_ID}.focus`);
        f = (await frameOf('Release supervisor')) || f;
        const widest = await panelWidth(1138);
        const wants = [1138];
        for (let x = 1130; x >= 290; x -= 30) wants.push(x);
        const panelBox = page.locator('#workbench\\.parts\\.panel');
        for (const want of wants.filter((x) => x <= widest + 2)) {
          const got = await panelWidth(want);
          await sleep(200);
          const h = await headAt();
          if (h) seenAt.push(h);
          const box = await panelBox.boundingBox().catch(() => null);
          if (box) await page.screenshot({ path: path.join(widthsDir, `${String(got).padStart(4, '0')}.png`), clip: box, animations: 'disabled' }).catch(() => {});
          if (want === 290) await look('supervisor-panel-heading-290', headSpec(got), panelBox);
          else if (want === 410) await look('supervisor-panel-heading-410', headSpec(got), panelBox);
        }
        check(seenAt.length >= 3 && seenAt.some((h) => h.width <= 320) && seenAt.every((h) => h.title === h.full && h.full === 'Release supervisor' && h.place !== 'split' && h.over <= 0.5),
          `from ${seenAt.length ? seenAt[0].width : '?'} px to ${seenAt.length ? seenAt[seenAt.length - 1].width : '?'} px, the heading's title is whole at every width, and the switches and buttons are after it on its line or together under it, inside the panel`,
          seenAt.map((h) => `${h.width} ${h.title === h.full ? 'whole' : `cut "${h.title}"`} ${h.place} ${h.over}`).join('; '));
      } finally {
        await exec('workbench.action.positionPanelBottom').catch(() => {});
        await sleep(500);
        if (sideOpen) await exec('workbench.action.toggleSidebarVisibility').catch(() => {});
        if (auxOpen) await exec('workbench.action.toggleAuxiliaryBar').catch(() => {});
        await exec(`${VIEW_ID}.focus`).catch(() => {});
        if (maxed) { await exec('workbench.action.toggleMaximizedPanel').catch(() => {}); await sleep(500); }
        f = (await frameOf('Release supervisor')) || f;
      }
      /* The boxes as VS Code draws its own, in each built-in theme: an unticked row's box has the theme's checkbox
         background and border, at full strength while the rest of its row is fainter, the ticked one a check in the
         checkbox's foreground. Then the Settings editor's box in the same themes, VS Code's own, for the pictures and
         the colours. */
      const boxesOf = () => f.evaluate(() => {
        const root = getComputedStyle(document.documentElement), probe = document.createElement('div');
        document.body.append(probe);
        const colour = (c) => { probe.style.color = ''; probe.style.color = c; return getComputedStyle(probe).color; };
        const un = document.querySelector('li.row:not(.managed) input[data-key]'), on = document.querySelector('li.row.managed input[data-key]');
        const look = (e) => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return { bg: c.backgroundColor, border: c.borderTopColor, width: c.width, radius: c.borderTopLeftRadius,
          size: [Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10] }; };
        let strength = 1;
        for (let e = un; e; e = e.parentElement) strength *= Number(getComputedStyle(e).opacity);
        const out = { un: look(un), on: look(on), strength, check: getComputedStyle(on, '::before').backgroundColor,
          theme: { bg: colour(root.getPropertyValue('--vscode-checkbox-background').trim()), border: colour(root.getPropertyValue('--vscode-checkbox-border').trim()),
            fg: colour(root.getPropertyValue('--vscode-checkbox-foreground').trim()) } };
        probe.remove();
        return out;
      });
      const panelBoxes = {};
      /* Reads the rows' dots as the panel draws them, including the ring the panel's own rule draws for background work
         only. */
      const dotsOf = () => f.evaluate(() => {
        const look = (d) => { const s = getComputedStyle(d); return { cls: d.className, fill: s.backgroundColor, edge: s.borderTopColor, width: s.borderTopWidth }; };
        const rows = Object.fromEntries([...document.querySelectorAll('li.row')].map((li) => [li.querySelector('.name').textContent, li.querySelector('.dot') ? look(li.querySelector('.dot')) : null]));
        const probe = document.createElement('span');
        probe.className = 'dot background';
        (document.querySelector('li.row') || document.body).append(probe);
        const ring = look(probe);
        probe.remove();
        return { rows, ring };
      });
      const DOT_GREEN = 'rgb(34, 197, 94)', DOT_RED = 'rgb(239, 68, 68)';
      /* The panel in theme `name`: its boxes checked against the theme's colours, its dots against the chat tabs' fixed
         colours, and the words for its picture. */
      const panelIn = async (tone, name) => {
        await theme(name);
        const seenBefore = Object.values(panelBoxes).filter(Boolean).map((x) => x.theme.bg);
        const b = await until(async () => { const x = await boxesOf(); return x && !seenBefore.includes(x.theme.bg) && x; }, 15000, 300);
        panelBoxes[tone] = b;
        check(!!b && b.un.bg === b.theme.bg && b.un.border === b.theme.border && b.check === b.theme.fg && b.on.bg === b.theme.bg
          && b.un.width === '18px' && sameList(b.un.size, [18, 18]) && b.un.radius === '3px' && b.strength === 1,
        `in ${name}, an unticked row's box has the theme's checkbox background and border at full strength, 18px and rounded by 3px, and the ticked one a check in the checkbox's foreground`, b);
        const d = await until(async () => { const x = await dotsOf(); return x && x.rows['Docs pass'] && x.rows['Docs pass'].cls === 'dot waiting' && x; }, 15000, 300) || await dotsOf();
        const run = d.rows['Port the parser'] || {}, wait = d.rows['Docs pass'] || {};
        check(run.cls === 'dot working' && run.fill === DOT_GREEN && wait.cls === 'dot waiting' && wait.fill === DOT_RED
          && d.ring.edge === DOT_GREEN && d.ring.width === '2px' && d.ring.fill === 'rgba(0, 0, 0, 0)',
        `in ${name}, the dots are the chat tabs' fixed colours: Port the parser's turn solid ${DOT_GREEN}, Docs pass waiting for you solid ${DOT_RED}, and background work alone a 2px ring of that green`, d);
        const fill = tone === 'light' ? 'nearly white, with a light grey border' : tone === 'hc' ? 'black, with a light blue border' : 'a dark grey a little lighter than the panel, with a thin grey border';
        return { expect: `The same Supervisor view in the ${name} theme. Every checkbox (the two switches, the Codex group's box and the two rows' boxes) is a small square with slightly rounded corners, filled with the theme's checkbox colour (${fill}), as VS Code's own checkboxes are in this theme; none is drawn as a browser's own checkbox (white with a dark ring) or as a flat grey square. Port the parser's box holds a thin check mark in the text colour; the Codex group's box holds a short dash, for a part of it ticked; the two switches are unticked. Docs pass's box is as clear as Port the parser's, while its title is a little fainter. Before its title Port the parser has a small filled green dot, and Docs pass, which now waits for an answer, a small filled red dot, the same bright green and red as in the pictures in the other themes. Select all and Clear, after the switches, each read as a button, with a filled background or an outline round its word (in the high-contrast theme an outline), not as bare words on the panel.` };
      };
      /* VS Code's own box, in the Settings editor, in theme `name`: the same size, colours and corners as the panel's unticked one. */
      const ownIn = async (tone, name) => {
        await theme(name);
        const p = panelBoxes[tone];
        const s = await until(() => page.evaluate(() => {
          const e = document.querySelector('.settings-editor .setting-item-bool .setting-value-checkbox');
          if (!e) return null;
          const c = getComputedStyle(e), r = e.getBoundingClientRect();
          return { bg: c.backgroundColor, border: c.borderTopColor, radius: c.borderTopLeftRadius, size: [Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10] };
        }).then((x) => (x && p && x.bg === p.theme.bg ? x : null)), 15000, 300);
        check(!!s && !!p && s.bg === p.un.bg && s.border === p.un.border && s.radius === p.un.radius && sameList(s.size, p.un.size),
          `in ${name}, VS Code's own box in the Settings editor has the same size, background, border and corners as the panel's unticked box`, { settings: s, panel: p && p.un });
        return { expect: `VS Code's own Settings editor in the ${name} theme, showing the setting Editor: Mouse Wheel Zoom with its checkbox unticked: a square with slightly rounded corners, filled, bordered and sized as the unticked boxes of the Supervisor view in the ${name} picture of the step before.` };
      };
      const panelPart = page.locator('#workbench\\.parts\\.panel');
      let unmaxed = false;
      /* Docs pass is waiting for an answer while the pictures in the three themes are taken, so that they show the red
         dot too. */
      await patch('svp-b', { state: 'prompt', activity: 'waiting', waitingFor: { kind: 'permission', tool: 'Bash' } });
      try {
        await look('supervisor-panel-boxes-dark', await panelIn('dark', THEMES.dark), panelPart);
        await look('supervisor-panel-boxes-light', await panelIn('light', THEMES.light), panelPart);
        await look('supervisor-panel-boxes-hc', await panelIn('hc', THEMES.hcDark), panelPart);
        if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(500); unmaxed = true; }
        await call('await vscode.commands.executeCommand("workbench.action.openSettings", "editor.mouseWheelZoom"); return true;');
        const own = page.locator('.settings-editor .setting-item-bool').first();
        await look('settings-checkbox-dark', await ownIn('dark', THEMES.dark), own);
        await look('settings-checkbox-light', await ownIn('light', THEMES.light), own);
        await look('settings-checkbox-hc', await ownIn('hc', THEMES.hcDark), own);
        await exec('workbench.action.closeActiveEditor');
      } finally {
        if (unmaxed) { await exec(`${VIEW_ID}.focus`).catch(() => {}); await exec('workbench.action.toggleMaximizedPanel'); await sleep(500); }
        await theme(THEMES.dark);
        await patch('svp-b', { state: 'idle', activity: 'stopped', waitingFor: null }).catch(() => {});
      }
      f = (await frameOf('Release supervisor')) || f;
      await f.click('button[data-act="clear"]');
      await until(async () => (await rows()).every((r) => !r.ticked), 15000, 300);
      /* Another supervisor chosen in the box: the panel is about it, and its ticks are its own. */
      const heading = () => f.evaluate(() => { const t = document.querySelector('#body .who .t'); return t ? t.dataset.full || t.textContent : ''; });
      await f.selectOption('select[data-subject]', 'codex:svp-b');
      /* The heading first: the rows read after it are of the same list or a later one. */
      const chosen = await until(async () => { if ((await heading()) !== 'Docs pass') return null; const r = await rows(); return r.length === 2 && r; }, 15000, 300);
      check(!!chosen && sameList(chosen.map((r) => r.title).sort(), ['Port the parser', 'Release supervisor']),
        'choosing Docs pass there shows its list, with the conversation in front one of the rows', chosen);
      await f.click('input[data-key="codex:svp-a"]');
      const theirs = await until(async () => { const s = await call(`${API} return api.stewardsOf('codex', 'svp-a');`); return s && s.length === 1 && s[0].sessionId === 'svp-b' && s; }, 15000, 300);
      check(!!theirs, 'a tick there makes the chosen conversation its supervisor, not the one in front', theirs);
      await until(async () => { const r = await rows(); const a = r.find((x) => x.title === 'Port the parser'); return a && a.ticked && a.role === 'Lead'; }, 15000, 300);
      await look('supervisor-panel-chosen', { expect: 'The same Supervisor view: the box after Supervisor now shows Docs pass (Codex), and the line under it reads Managed by Docs pass: 1, with a small icon right after the title, before the colon: a green square with a white X outlined in gold, in a gold frame. '
        + 'Port the parser is ticked, with an orange bold Lead before its dot; Release supervisor is unticked and a little fainter; the group\'s count reads 1/2.' },
        page.locator('#workbench\\.parts\\.panel'));
      await f.click('button[data-act="clear"]');
      await until(async () => (await rows()).every((r) => !r.ticked), 15000, 300);
      await f.selectOption('select[data-subject]', '');
      const back = await until(async () => (await heading()) === 'Release supervisor', 15000, 300);
      check(!!back, 'choosing The conversation in front again shows the list of the conversation in front', await heading());
      /* With the other two closed, nothing is left to tick: the panel says no other conversation is open in a window
         or runs in the background, Agent Tower counting both as open. */
      const panelText = () => f.evaluate(() => (document.querySelector('#body') || document.body).innerText);
      await src('return src.close(arg);', 'svp-a');
      await src('return src.close(arg);', 'svp-b');
      await frontIs('Release supervisor');
      const alone = await until(async () => { const r = await rows(); const x = await panelText(); return !r.length && /No other conversation/.test(x) && x; }, 15000, 300);
      const boxLeft = await f.evaluate(() => !!document.querySelector('select[data-subject]'));
      check(!!alone && alone.includes('No other conversation is open in a VS Code window or running in the background.') && !boxLeft,
        'with the other conversations closed, the panel says no other conversation is open in a VS Code window or running in the background, with no Supervisor box', alone || await panelText());
      await look('supervisor-panel-alone', { expect: 'The Supervisor view, with no drop-down box at the top. Its first line reads Managed by Release supervisor: 0, the title in full, then the two switches and the buttons Select all and Clear, on the same line or together on the line under it; under them one line reads "No other conversation is open in a VS Code window or running in the background." There is no row, and no checkbox but the two switches.' },
        page.locator('#workbench\\.parts\\.panel'));
      /* Its agent no longer offers it as a supervisor: the panel says so of it by its title. */
      await src('return src.configure({ supervise: false });');
      const cannot = await until(async () => { const x = await panelText(); return /cannot be a supervisor/.test(x) && x; }, 15000, 300);
      check(!!cannot && cannot.includes('"Release supervisor" is a Codex conversation, which cannot be a supervisor. To have it managed, bring a conversation that can be a supervisor to the front and tick it there.'),
        'once its agent does not offer it as a supervisor, the panel says that "Release supervisor" is a Codex conversation, which cannot be a supervisor, and how to have it managed', cannot || await panelText());
      await look('supervisor-panel-cannot', { expect: 'The Supervisor view holds only one paragraph: "Release supervisor" is a Codex conversation, which cannot be a supervisor. To have it managed, bring a conversation that can be a supervisor to the front and tick it there. No drop-down box, no switches, no buttons and no rows.' },
        page.locator('#workbench\\.parts\\.panel'));
    } finally {
      if (!roomy) await exec('workbench.action.toggleMaximizedPanel');
      await src('return src.configure({ supervise: false });');
    }
  });

  await step('conversation-actions', async () => {
    needs('first-start');
    const API = 'const api = vscode.extensions.getExtension("xnervwang.agent-tower").exports.agentTower;';
    const core = (name, arg) => call(`${API} return api.${name}(arg);`, arg);
    const T = { busy: 'Busy conversation', idle: 'Idle conversation', stored: 'Stored conversation', old: 'Old conversation' };
    const WORDS = 'Carry on with the parser, then run the tests again.';
    await src('return src.closeAll();');
    await src('return src.configure({ canDeliver: "tabs", outcome: { outcome: "submitted" }, answers: [] });');
    await conversations([conv('act-busy', T.busy, 'working', 'working'), conv('act-idle', T.idle, 'idle', 'stopped'),
      conv('act-stored', T.stored, 'idle', 'stopped', false, { running: false }), conv('act-old', T.old, 'idle', 'stopped', false, { running: false })]);
    await openConv('act-busy');
    await openConv('act-idle');
    await showSessions('agentTower.sessions');
    check(!!await slWait((r) => Object.values(T).every((t) => !!slFind(r, t))), 'the session list shows all four conversations', await slRows().catch(() => null));
    const tabsOpen = async () => (await src('return src.tabs();')).sort();
    const idle = await core('closeConversation', { sourceId: 'codex', sessionId: 'act-idle' });
    const afterIdle = await tabsOpen();
    check(!!idle && idle.outcome === 'closed' && idle.reason === '' && !afterIdle.includes('act-idle') && afterIdle.includes('act-busy'),
      'closeConversation() closes the tab of an idle conversation and no other', { idle, afterIdle });
    const busy = await core('closeConversation', { sourceId: 'codex', sessionId: 'act-busy' });
    check(!!busy && busy.outcome === 'busy' && busy.reason === 'it is working' && (await tabsOpen()).includes('act-busy'),
      'without confirmed, a working conversation keeps its tab', busy);
    const forced = await core('closeConversation', { sourceId: 'codex', sessionId: 'act-busy', confirmed: true });
    check(!!forced && forced.outcome === 'closed' && !(await tabsOpen()).includes('act-busy'), 'with confirmed it is closed', forced);
    const again = await core('closeConversation', { sourceId: 'codex', sessionId: 'act-busy' });
    check(!!again && again.outcome === 'notShown', 'closing it again comes back notShown', again);
    const resumed = await core('resumeConversation', { sourceId: 'codex', sessionId: 'act-stored', text: WORDS, title: T.stored });
    const typed = await src('return src.state.answers;');
    check(!!resumed && resumed.outcome === 'submitted' && resumed.opened === true && (await tabsOpen()).includes('act-stored')
      && typed.some((a) => a.sessionId === 'act-stored' && a.text === WORDS),
    'resumeConversation() opens a tab here for a conversation no window shows, and sends the text', { resumed, typed });
    const twice = await core('resumeConversation', { sourceId: 'codex', sessionId: 'act-stored', text: WORDS });
    check(!!twice && twice.outcome === 'alreadyOpen' && twice.opened === false && (await src('return src.state.answers;')).length === typed.length,
      'resuming it again finds it open and sends nothing', twice);
    await look('conversation-actions-resumed', { expect: `The editor area, with the stand-in conversation tab "${T.stored}" in front and its page headed "${T.stored}". `
      + `No tab is titled "${T.busy}" or "${T.idle}". Tabs left from earlier steps may be beside it.` }, page.locator('#workbench\\.parts\\.editor'));
    const archived = await core('archive', { sourceId: 'codex', sessionIds: ['act-old'] });
    check(Array.isArray(archived) && archived.length === 1 && archived[0].sessionId === 'act-old' && archived[0].outcome === 'archived',
      'archive() returns archived for the Codex conversation', archived);
    check(!!await slWait((r) => !!slFind(r, T.old, 'archived')), 'the session list shows it under Archived', await slRows().catch(() => null));
    await slOpen('Archived sessions');
    /* Recently closed starts collapsed, and an earlier step may have opened it: it is folded for the picture and opened
       again after. The pointer goes to the New bar, so that no row is drawn hovered here or in the next step. */
    const recent = slHead('Recently closed');
    const recentOpen = await recent.evaluate((e) => e.parentElement.classList.contains('sl-open'));
    if (recentOpen) await recent.click();
    await slAway();
    await look('conversation-actions-archived', { expect: `The session list in the side bar, its ARCHIVED SESSIONS section open with "${T.old}" among its rows, `
      + 'along with any rows earlier steps archived. '
      + `"${T.stored}", "${T.busy}" and "${T.idle}" are in a section above it, "${T.stored}" with the solid stripe of a conversation shown in this window, `
      + `"${T.busy}" (with a green dot) and "${T.idle}" with the grey stripe of one closed in this window. The collapsed RECENTLY CLOSED section counts them.` }, sidebarBox());
    if (recentOpen) await recent.click();
    await src('return src.closeAll();');
    await slAway();
  });

  /* setModel() for another agent's conversation (docs/protocol.md), called through the interface as Agent Tower's relay
     calls it for a supervisor. */
  await step('set-model', async () => {
    needs('first-start');
    const API = 'const api = vscode.extensions.getExtension("xnervwang.agent-tower").exports.agentTower;';
    const core = (name, arg) => call(`${API} return api.${name}(arg);`, arg);
    const BY = { key: '0199aaaa-0000-4000-8000-0000000000aa', title: 'Release supervisor' };
    await src('return src.closeAll();');
    await src('return src.configure({ modelCalls: [] });');
    await conversations([conv('model-shown', 'Model shown here', 'idle', 'stopped'), conv('model-hidden', 'Model shown nowhere', 'idle', 'stopped')]);
    await openConv('model-shown');
    const features = await call(`${API} return api.features;`);
    check(Array.isArray(features) && features.includes('setModel'), 'Agent Tower lists setModel among its features', features);
    const calls = () => src('return src.state.modelCalls;');
    const shown = await core('setModel', { sourceId: 'codex', sessionId: 'model-shown', model: 'stand-in/b', effort: 'high', by: BY });
    const first = (await calls())[0];
    check(!!shown && shown.outcome === 'set' && shown.reason === '' && shown.model === 'stand-in/b' && shown.effort === 'high' && shown.label === 'Label of stand-in/b'
      && !!shown.from && shown.from.model === 'stand-in/old' && shown.from.effort === 'low',
    'for a conversation this window shows, setModel() answers set with the source\'s model, effort, label and from as they came', shown);
    check(!!first && first.sessionId === 'model-shown' && first.shown === true && first.model === 'stand-in/b' && first.effort === 'high'
      && !!first.by && first.by.key === BY.key && first.by.title === BY.title && first.frozen === true,
    'the source was asked once, with shown true, the model, the effort and who asked', first);
    const hidden = await core('setModel', { sourceId: 'codex', sessionId: 'model-hidden', model: 'stand-in/a', by: BY });
    const second = (await calls())[1];
    check(!!hidden && hidden.outcome === 'set' && hidden.model === 'stand-in/a' && hidden.effort === '' && !!second && second.sessionId === 'model-hidden'
      && second.shown === false && second.effort === '',
    'for one no window shows, the source of this window is asked with shown false once no other window takes the request', { hidden, second });
    const refused = await core('setModel', { sourceId: 'codex', sessionId: 'model-shown', model: 'refuse/model-z', by: BY });
    check(!!refused && refused.outcome === 'refused' && refused.reason === 'refuse/model-z is not offered; it can switch to: stand-in/a, stand-in/b',
      'a refusal from the source comes back with its reason as it gave it', refused);
    const nobody = await core('setModel', { sourceId: 'cursor', sessionId: 'cursor-1', model: 'any/model', by: BY });
    check(!!nobody && nobody.outcome === 'notReceived' && (await calls()).length === 3,
      'for a source this window has not registered and no window takes the request, the answer is notReceived and no source is asked', nobody);
    const bad = await core('setModel', { sourceId: 'codex', sessionId: 'model-shown', by: BY });
    check(!!bad && bad.outcome === 'refused' && (await calls()).length === 3, 'with neither a model nor an effort it is refused before any source is asked', bad);
    await src('return src.closeAll();');
  });

  /* The extensions Agent Tower replaces, installed beside it (src/old-extensions.js): two stand-ins under their ids, a
     core whose conversation list is in the activity bar under the icon the replaced core has, and a feature extension
     that depends on it. Installed from the window, they get one warning. Its Uninstall Them takes them away, which VS
     Code refuses for the core while the feature extension is still installed, and the notice after it reloads the
     window, which then runs neither and says nothing about them. */
  await step('old-extensions', async () => {
    needs('first-start');
    const { IDS } = require(path.join(__dirname, '..', '..', 'src', 'old-extensions.js'));
    const CORE = IDS[IDS.length - 1], FEATURE = IDS[0];
    const WARN = 'Earlier Claude and Earlier Core are installed beside Agent Tower, which replaces them.';
    const DONE = 'Earlier Claude and Earlier Core are uninstalled. Reload the window to finish.';
    /* The replaced core's icon for its conversation list. */
    const OLD_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="1.05 1.05 21.9 21.9" width="24" height="24"><g fill="none" stroke="#C5C5C5" stroke-width="1.5" '
      + 'stroke-linejoin="miter" stroke-linecap="square"><path d="M6.6 2.7 H17.4 V8.5 L14.3 11 H9.7 L6.6 8.5 Z M9.7 11 L8.2 12.9 L10.5 15.5 V21.3 H1.8 V12.9 H8.2 '
      + 'M14.3 11 L15.8 12.9 L13.5 15.5 V21.3 H22.2 V12.9 H15.8 M10.5 16 H13.5"/></g></svg>\n';
    const cp = require('child_process');
    const makeManifest = require(path.join(__dirname, '..', '..', 'shared', 'build', 'make-manifest.js'));
    const py = process.platform === 'win32' ? 'python' : 'python3';
    const dir = path.join(out, 'old-extensions');
    /* A .vsix of a stand-in with no code: its manifest, the two descriptor files and `files` under extension/. */
    const pack = (id, pkg, files = {}) => {
      const [publisher, name] = id.split('.');
      const stage = path.join(dir, id);
      fs.mkdirSync(path.join(stage, 'extension', 'images'), { recursive: true });
      const all = Object.assign({ 'package.json': JSON.stringify(Object.assign({ name, publisher, version: '1.0.0', description: 'A stand-in of a window test.',
        engines: { vscode: '^1.80.0' } }, pkg), null, 2), 'README.md': '# Stand-in\n', 'LICENSE.txt': 'For a window test only.\n' }, files);
      for (const [rel, text] of Object.entries(all)) fs.writeFileSync(path.join(stage, 'extension', ...rel.split('/')), text);
      makeManifest.write(stage);
      const file = path.join(dir, `${id}-1.0.0.vsix`);
      const r = cp.spawnSync(py, ['-I', '-c', [
        'import os, sys, zipfile',
        'stage, dst = sys.argv[1:3]',
        'with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as z:',
        '    for top, dirs, names in os.walk(stage):',
        '        for n in names:',
        '            p = os.path.join(top, n)',
        '            z.write(p, os.path.relpath(p, stage).replace(os.sep, "/"))',
      ].join('\n'), stage, file], { encoding: 'utf8' });
      return r.status === 0 ? file : `${r.status} ${(r.stderr || '').slice(0, 300)}`;
    };
    const files = [
      pack(CORE, { displayName: 'Earlier Core', contributes: {
        viewsContainers: { activitybar: [{ id: 'earlierCoreSessions', title: 'Earlier Core - Conversations', icon: 'images/sessions.svg' }] },
        views: { earlierCoreSessions: [{ id: 'earlierCore.sessions', name: 'Conversations' }] } } }, { 'images/sessions.svg': OLD_ICON }),
      /* A full release, which contributes more than its settings; the last releases keep only those (src/old-extensions.js). */
      pack(FEATURE, { displayName: 'Earlier Claude', extensionDependencies: [CORE], contributes: { commands: [{ command: 'earlierClaude.open', title: 'Open' }] } }),
    ];
    check(files.every((f) => f.endsWith('.vsix') && fs.existsSync(f)), 'two stand-ins are packed, under the id of the core Agent Tower replaces and of a feature extension that depends on it', files);
    if (!files.every((f) => f.endsWith('.vsix'))) return;
    const listedIds = () => { try { return JSON.parse(fs.readFileSync(path.join(profile.exts, 'extensions.json'), 'utf8')).map((e) => e.identifier && String(e.identifier.id).toLowerCase()).filter(Boolean); } catch (_) { return []; } };
    const bar = () => page.evaluate(() => [...document.querySelectorAll('.activitybar .action-item .action-label')].map((a) => a.getAttribute('aria-label') || ''));
    const reloadHere = async () => {
      const before = Date.now();
      await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
      await sleep(2000);
      await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
      return w.hostUp(before);
    };
    await exec('notifications.clearAll');
    let reloaded = false;
    try {
      const put = [];
      for (const f of files) put.push(await call('await vscode.commands.executeCommand("workbench.extensions.installExtension", vscode.Uri.file(arg)); return "";', f, 300000).catch((e) => String(e.message || e)));
      const there = await until(() => [CORE, FEATURE].every((id) => listedIds().includes(id)), 30000, 300);
      check(put.every((x) => !x) && !!there, 'both are installed from the window, the core first', { put, listed: listedIds() });
      const warn = await toastWith(WARN, 30000);
      check(!!warn && sameList(warn.buttons, ['Uninstall Them', 'Don\'t Show Again']) && /^\[[^\]]+\] /.test(warn.text)
        && /a second conversation list sits beside Agent Tower's in the activity bar, and the conversations it opens go to the Claude Code and Codex panels rather than to Agent Tower\.$/.test(warn.text),
      'a warning starting with the time names both, says that a second list sits beside Agent Tower\'s and opens conversations in the Claude Code and Codex panels, and has Uninstall Them and Don\'t Show Again',
      warn || await toasts());
      const labels = await until(async () => { const l = await bar(); return l.some((t) => /^Earlier Core - Conversations/.test(t)) && l; }, 15000, 300);
      check(!!labels && labels.some((t) => /^Agent Tower - Conversations/.test(t)), 'the activity bar has the stand-in core\'s conversation list as well as Agent Tower\'s', labels || await bar());
      await look('old-extensions-activity-bar', { toasts: true, expect: 'The activity bar on the left with the icon of Agent Tower - Conversations, a box over two boxes, and further down the icon of Earlier Core - Conversations, the same box over two boxes. Hovering or the names tell the two apart, not their icons.' },
        page.locator('#workbench\\.parts\\.activitybar'));
      await look('old-extensions-warning', { toasts: true, expect: `A warning notification at the bottom right that starts with a time in brackets and says "${WARN} While they are, a second conversation list sits beside Agent Tower's in the activity bar, and the conversations it opens go to the Claude Code and Codex panels rather than to Agent Tower.", with the buttons Uninstall Them and Don't Show Again. No text cut off.` },
        toastLoc(WARN));
      if (!warn) return;
      await press(WARN, 'Uninstall Them');
      const gone = await until(() => ![CORE, FEATURE].some((id) => listedIds().includes(id)), 60000, 300);
      const done = await toastWith(DONE, 30000);
      check(!!gone && !!done && sameList(done.buttons, ['Reload Window']) && !(await toasts()).some((t) => t.text.includes('could not be uninstalled')),
        'Uninstall Them uninstalls both, the feature extension before the core it depends on, and a notice says so with Reload Window', { listed: listedIds(), toasts: await toasts() });
      await look('old-extensions-uninstalled', { toasts: true, expect: `An information notification at the bottom right that starts with a time in brackets and says "${DONE}", with one button, Reload Window. No warning about the two is left on screen.` },
        toastLoc(DONE));
      if (!done) return;
      const before = Date.now();
      await press(DONE, 'Reload Window');
      await sleep(1500);
      await page.waitForSelector('.monaco-workbench', { timeout: 90000 }).catch(() => {});
      reloaded = !!await w.hostUp(before).catch(() => null);
      check(reloaded, 'its Reload Window reloads the window');
      if (!reloaded) return;
      const left = await call('return arg.filter((id) => !!vscode.extensions.getExtension(id));', [CORE, FEATURE]);
      const quiet = await noToast('installed beside Agent Tower', 10000);
      const after = await bar();
      check(sameList(left, []) && quiet && !after.some((t) => /^Earlier Core/.test(t)) && after.some((t) => /^Agent Tower - Conversations/.test(t)),
        'after the reload neither of them runs, their list is gone from the activity bar and Agent Tower\'s stays, and nothing more is said about them', { left, quiet, bar: after });
    } finally {
      const still = [FEATURE, CORE].filter((id) => listedIds().includes(id));
      if (still.length) {
        const [tool] = require('@vscode/test-electron').resolveCliArgsFromVSCodeExecutablePath(exe, { reuseMachineInstall: true });
        const cliEnv = Object.assign({}, env);
        delete cliEnv.VSCODE_IPC_HOOK_CLI;
        const shell = process.platform === 'win32';
        for (const id of still) {
          const argv = ['--uninstall-extension', id, `--extensions-dir=${profile.exts}`, `--user-data-dir=${profile.user}`];
          cp.spawnSync(shell ? `"${tool}"` : tool, shell ? argv.map((a) => `"${a}"`) : argv, { env: cliEnv, encoding: 'utf8', shell, timeout: 180000 });
        }
      }
      if (still.length || !reloaded) await reloadHere().catch(() => {});
      await exec('notifications.clearAll').catch(() => {});
    }
  });

  /* A stand-in extension `id` with the manifest fields `pkg` and the files `extra` (path in the extension -> text), packed
     into <dir>/<id>-1.0.0.vsix. Returns the file, or the packer's exit status and what it said. */
  const packStandIn = (dir, id, pkg, extra = {}) => {
    const cp = require('child_process');
    const makeManifest = require(path.join(__dirname, '..', '..', 'shared', 'build', 'make-manifest.js'));
    const py = process.platform === 'win32' ? 'python' : 'python3';
    const [publisher, name] = id.split('.');
    const stage = path.join(dir, id);
    fs.mkdirSync(path.join(stage, 'extension'), { recursive: true });
    const all = { 'package.json': JSON.stringify(Object.assign({ name, publisher, version: '1.0.0', description: 'A stand-in of a window test.',
      engines: { vscode: '^1.80.0' } }, pkg), null, 2), 'README.md': '# Stand-in\n', 'LICENSE.txt': 'For a window test only.\n', ...extra };
    for (const [rel, text] of Object.entries(all)) {
      fs.mkdirSync(path.dirname(path.join(stage, 'extension', rel)), { recursive: true });
      fs.writeFileSync(path.join(stage, 'extension', rel), text);
    }
    makeManifest.write(stage);
    const file = path.join(dir, `${id}-1.0.0.vsix`);
    const r = cp.spawnSync(py, ['-I', '-c', [
      'import os, sys, zipfile',
      'stage, dst = sys.argv[1:3]',
      'with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as z:',
      '    for top, dirs, names in os.walk(stage):',
      '        for n in names:',
      '            p = os.path.join(top, n)',
      '            z.write(p, os.path.relpath(p, stage).replace(os.sep, "/"))',
    ].join('\n'), stage, file], { encoding: 'utf8' });
    return r.status === 0 ? file : `${r.status} ${(r.stderr || '').slice(0, 300)}`;
  };

  /* The switch (src/switchover/): a home folder with the data the replaced extensions keep, two of them installed (the
     same stand-ins as above) and a stand-in for Remote - SSH that declares remote.SSH.defaultExtensions, which the user
     settings list one of them in. The window started before any of it was there, so it is reloaded: Agent Tower then
     gathers the data in a process of its own and asks once, in place of the warning above. Uninstall Them takes them
     away and puts Agent Tower in their place in that setting; after the reload the last gather brings what they wrote
     meanwhile, and nothing more is said. */
  await step('switchover', async () => {
    needs('first-start');
    const { IDS } = require(path.join(__dirname, '..', '..', 'src', 'old-extensions.js'));
    const CORE = IDS[IDS.length - 1], FEATURE = IDS[0], SSH = 'switchover-test.remote-ssh-settings';
    const cp = require('child_process');
    const dir = path.join(out, 'switchover');
    const pack = (id, pkg) => packStandIn(dir, id, pkg);
    const files = [
      /* Full releases, which contribute more than their settings. */
      pack(CORE, { displayName: 'Earlier Core', contributes: { commands: [{ command: 'earlierCore.open', title: 'Open' }] } }),
      pack(FEATURE, { displayName: 'Earlier Claude', extensionDependencies: [CORE], contributes: { commands: [{ command: 'earlierClaude.open', title: 'Open' }] } }),
      pack(SSH, { displayName: 'Remote SSH Settings Stand-in', extensionKind: ['ui'], contributes: { configuration: { properties: {
        'remote.SSH.defaultExtensions': { type: 'array', items: { type: 'string' }, default: [], scope: 'application', description: 'A stand-in of Remote - SSH\'s setting.' } } } } }),
    ];
    check(files.every((f) => f.endsWith('.vsix') && fs.existsSync(f)), 'the stand-ins are packed', files);
    if (!files.every((f) => f.endsWith('.vsix'))) return;
    const H = profile.home;
    const sid = (n) => `${String(n).padStart(8, '0')}-1111-4222-8333-${String(n).padStart(12, '0')}`;
    const ccp = path.join(H, '.claude', 'plugins', 'data', 'agent-work-plan-claude-code-plus');
    const tower = path.join(H, '.claude', 'plugins', 'data', 'agent-work-plan-agent-tower');
    const record = path.join(H, '.agent-tower', 'switchover.json');
    const settingsFile = path.join(profile.user, 'User', 'settings.json');
    const put = (file, body) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof body === 'string' ? body : JSON.stringify(body)); };
    const readRecord = () => { try { return JSON.parse(fs.readFileSync(record, 'utf8')); } catch (_) { return null; } };
    const sshList = () => { try { return JSON.parse(fs.readFileSync(settingsFile, 'utf8'))['remote.SSH.defaultExtensions']; } catch (_) { return undefined; } };
    const listedIds = () => { try { return JSON.parse(fs.readFileSync(path.join(profile.exts, 'extensions.json'), 'utf8')).map((e) => e.identifier && String(e.identifier.id).toLowerCase()).filter(Boolean); } catch (_) { return []; } };
    const reloadHere = async () => {
      const before = Date.now();
      await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
      await sleep(2000);
      await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
      return w.hostUp(before);
    };
    const MOVED = 'Agent Tower has copied over what the extensions it replaces kept on this machine: the work plans of 2 Claude Code, 1 Codex and 1 OpenCode conversations';
    const DONE = 'Earlier Claude and Earlier Core are uninstalled. Reload the window to finish.';
    const before = readRecord();
    check(!!before && !!before.done && !(before.gathers || []).length, 'a window that started with nothing of them on the machine has recorded that there is nothing to gather', before);
    try { fs.unlinkSync(record); } catch (_) { /* not written */ }
    put(path.join(ccp, 'data-folder.json'), {});
    put(path.join(ccp, `${sid(1)}.json`), { rows: [{ id: 'r1', title: 'Claude Code Plus plan' }] });
    put(path.join(ccp, `${sid(1)}.skills-seen.12345.tmp`), '{"half":');
    put(path.join(H, '.claude', 'plugins', 'data', 'agent-work-plan-agent-plus', `${sid(2)}.json`), { rows: [] });
    put(path.join(H, '.codex', 'plugins', 'data', 'agent-work-plan-codex-plus', '019a0001-0000-7000-8000-000000000001.json'), { rows: [] });
    put(path.join(H, '.opencode-agent-plus', 'plans', 'ses_AAAAAAAAAAAAAAAAAAAAAAAAAA.json'), { rows: [] });
    /* What a window that lists the conversations before its gather starts has written beside their plans: a title
       record of each, newer than the old plans. */
    const listed = (file) => { put(file, { format: 1, title: 'Listed', by: 'user', at: Date.now() }); const t = new Date(Date.now() + 60000); fs.utimesSync(file, t, t); };
    listed(path.join(H, '.agent-tower-chat', 'plans', 'ses_AAAAAAAAAAAAAAAAAAAAAAAAAA.title.json'));
    listed(path.join(H, '.codex', 'plugins', 'data', 'agent-work-plan-agent-tower', '019a0001-0000-7000-8000-000000000001.title.json'));
    put(path.join(profile.user, 'User', 'globalStorage', CORE, 'conversation-icons', 'a.svg'), '<svg/>');
    writeSettings({ 'remote.SSH.defaultExtensions': ['XnervWang.Agent-Plus', 'ms-python.python'] });
    await exec('notifications.clearAll');
    let reloaded = false;
    try {
      const put2 = [];
      for (const f of files) put2.push(await call('await vscode.commands.executeCommand("workbench.extensions.installExtension", vscode.Uri.file(arg)); return "";', f, 300000).catch((e) => String(e.message || e)));
      const there = await until(() => [CORE, FEATURE, SSH].every((id) => listedIds().includes(id)), 30000, 300);
      check(put2.every((x) => !x) && !!there, 'the two stand-ins and the settings stand-in are installed from the window', { put: put2, listed: listedIds() });
      await sleep(1500);
      await exec('notifications.clearAll');
      check(!!await reloadHere(), 'the window reloads with them installed');
      const asked = await toastWith('Agent Tower has copied over', 90000);
      check(!!asked && asked.text.includes(MOVED) && sameList(asked.buttons, ['Uninstall Them', 'Keep Them for Now']) && /^\[[^\]]+\] /.test(asked.text),
        'after the reload one warning, starting with the time, says what came over, with Uninstall Them and Keep Them for Now', asked || await toasts());
      check(!!asked && /A backup of everything as it was is in .*\.agent-tower-migration[\\/]\d{4}-/.test(asked.text)
        && asked.text.includes('Earlier Claude and Earlier Core are still installed, and while they are, a second conversation list sits beside Agent Tower\'s '
          + 'and opens conversations in the Claude Code panel.')
        && asked.text.includes('Uninstalling also puts Agent Tower in their place in remote.SSH.defaultExtensions.') && !asked.text.includes('Settings Sync'),
      'it says where the backup is, that they are still installed, and that Remote - SSH\'s list changes too; this window has no Settings Sync, so nothing about it', asked && asked.text);
      check(!(await toasts()).some((t) => t.text.includes('installed beside Agent Tower')), 'the old warning about them is not given as well', await toasts());
      const moved = [path.join(tower, `${sid(1)}.json`), path.join(tower, `${sid(2)}.json`),
        path.join(H, '.codex', 'plugins', 'data', 'agent-work-plan-agent-tower', '019a0001-0000-7000-8000-000000000001.json'),
        path.join(H, '.agent-tower-chat', 'plans', 'ses_AAAAAAAAAAAAAAAAAAAAAAAAAA.json'),
        path.join(profile.user, 'User', 'globalStorage', 'xnervwang.agent-tower', 'conversation-icons', 'a.svg')];
      check(moved.every((f) => fs.existsSync(f)) && !fs.existsSync(path.join(tower, `${sid(1)}.skills-seen.12345.tmp`)),
        'the plans, the chat page\'s plan and the old extension\'s storage are in Agent Tower\'s places, the Codex and chat page plans beside the newer title records '
        + 'there, and the temporary file is not', moved.filter((f) => !fs.existsSync(f)));
      const rec = readRecord();
      check(!!rec && (rec.gathers || []).length === 1 && !rec.done && !rec.answer, 'the record lists one gather, not the last one, and no answer yet', rec);
      await look('switchover-notice', { toasts: true, expect: `A warning notification at the bottom right that starts with a time in brackets and says "${MOVED}", then where the backup is, `
        + 'that Earlier Claude and Earlier Core are still installed and a second conversation list sits beside Agent Tower\'s and opens conversations in the Claude Code panel, '
        + 'and that uninstalling also puts Agent Tower '
        + 'in their place in remote.SSH.defaultExtensions. Buttons Uninstall Them and Keep Them for Now. No other notification about them. No text cut off.' },
      toastLoc('Agent Tower has copied over'));
      if (!asked) return;
      put(path.join(ccp, `${sid(3)}.json`), { rows: [{ id: 'r1', title: 'written after the first gather' }] });
      await press('Agent Tower has copied over', 'Uninstall Them');
      const gone = await until(() => ![CORE, FEATURE].some((id) => listedIds().includes(id)), 60000, 300);
      const done = await toastWith(DONE, 30000);
      const list = await until(() => { const l = sshList(); return Array.isArray(l) && l.includes('xnervwang.agent-tower') && l; }, 15000, 250);
      check(!!gone && !!done && sameList(done.buttons, ['Reload Window']), 'Uninstall Them uninstalls both, and a notice says so with Reload Window', { listed: listedIds(), toasts: await toasts() });
      check(sameList(list || sshList() || [], ['xnervwang.agent-tower', 'ms-python.python']), 'and remote.SSH.defaultExtensions in the user settings has Agent Tower in the old one\'s place', sshList());
      check(((readRecord() || {}).answer || {}).pick === 'uninstall', 'the record keeps the answer', readRecord());
      await look('switchover-uninstalled', { toasts: true, expect: `An information notification at the bottom right that starts with a time in brackets and says "${DONE}", with one button, Reload Window. The question about them is gone.` },
        toastLoc(DONE));
      if (!done) return;
      const at = Date.now();
      await press(DONE, 'Reload Window');
      await sleep(1500);
      await page.waitForSelector('.monaco-workbench', { timeout: 90000 }).catch(() => {});
      reloaded = !!await w.hostUp(at).catch(() => null);
      check(reloaded, 'its Reload Window reloads the window');
      if (!reloaded) return;
      const last = await until(() => { const r = readRecord(); return r && r.done && r; }, 90000, 500);
      check(!!last && (last.gathers || []).length === 2 && last.gathers[1].final === true && fs.existsSync(path.join(tower, `${sid(3)}.json`)),
        'after it the last gather, with none of them installed, brings over what they wrote since the first, and the record is done', last || readRecord());
      check(await noToast('Agent Tower has copied over', 8000) && !(await toasts()).some((t) => t.text.includes('installed beside Agent Tower')), 'and nothing more is said', await toasts());
    } finally {
      const still = [FEATURE, CORE, SSH].filter((id) => listedIds().includes(id));
      if (still.length) {
        const [tool] = require('@vscode/test-electron').resolveCliArgsFromVSCodeExecutablePath(exe, { reuseMachineInstall: true });
        const cliEnv = Object.assign({}, env);
        delete cliEnv.VSCODE_IPC_HOOK_CLI;
        const shell = process.platform === 'win32';
        for (const id of still) {
          const argv = ['--uninstall-extension', id, `--extensions-dir=${profile.exts}`, `--user-data-dir=${profile.user}`];
          cp.spawnSync(shell ? `"${tool}"` : tool, shell ? argv.map((a) => `"${a}"`) : argv, { env: cliEnv, encoding: 'utf8', shell, timeout: 180000 });
        }
      }
      const s = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
      delete s['remote.SSH.defaultExtensions'];
      fs.writeFileSync(settingsFile, JSON.stringify(s, null, 2));
      if (still.length || !reloaded) await reloadHere().catch(() => {});
      await exec('notifications.clearAll').catch(() => {});
    }
  });

  /* After the switch (src/switchover/official.js): stand-ins for the Claude Code and Codex extensions, with the activity
     bar container, view and editor title commands the real ones contribute, are installed into the window the switch
     left. The next window says once how to hide Claude Code's icon and the two buttons, which VS Code lets only the user
     do. The step does what the notice says, through the menus it names; after a reload they stay hidden and nothing
     more is said. */
  await step('switchover-hide-official', async () => {
    needs('switchover');
    const cp = require('child_process');
    const official = require(path.join(__dirname, '..', '..', 'src', 'switchover', 'official.js'));
    const CLAUDE = official.CLAUDE_ID, CODEX = official.CODEX_ID;
    const dir = path.join(out, 'switchover-hide');
    const ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="#c96442"/></svg>\n';
    const files = [
      packStandIn(dir, CLAUDE, { displayName: 'Claude Code', contributes: {
        viewsContainers: { activitybar: [{ id: 'claude-sessions-sidebar', title: 'Claude Code', icon: 'resources/claude.svg' }] },
        views: { 'claude-sessions-sidebar': [{ id: 'claudeVSCodeSessionsList', name: 'Sessions' }] },
        commands: [{ command: 'claude-vscode.editor.openLast', title: 'Claude Code: Open', icon: '$(sparkle)' }],
        menus: { 'editor/title': [{ command: 'claude-vscode.editor.openLast', group: 'navigation' }] } } }, { 'resources/claude.svg': ICON }),
      packStandIn(dir, CODEX, { displayName: 'Codex', contributes: {
        commands: [{ command: 'chatgpt.openSidebar', title: 'Open Codex Sidebar', icon: '$(hubot)' }],
        menus: { 'editor/title': [{ command: 'chatgpt.openSidebar', group: 'navigation' }] } } }),
    ];
    check(files.every((f) => f.endsWith('.vsix') && fs.existsSync(f)), 'the stand-ins of Claude Code and Codex are packed', files);
    if (!files.every((f) => f.endsWith('.vsix'))) return;
    const listedIds = () => { try { return JSON.parse(fs.readFileSync(path.join(profile.exts, 'extensions.json'), 'utf8')).map((e) => e.identifier && String(e.identifier.id).toLowerCase()).filter(Boolean); } catch (_) { return []; } };
    const reloadHere = async () => {
      const before = Date.now();
      await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
      await sleep(2000);
      await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
      return w.hostUp(before);
    };
    const MESSAGE = official.wording({ claude: true, codex: true });
    const HOW = 'you can hide what opens them';
    const bar = () => page.evaluate(() => [...document.querySelectorAll('.part.activitybar .action-item .action-label')].map((a) => a.getAttribute('aria-label') || ''));
    const buttons = () => page.evaluate(() => {
      const t = document.querySelector('.editor-group-container.active .title .editor-actions');
      return t ? [...t.querySelectorAll('.action-item .action-label')].map((a) => a.getAttribute('aria-label') || a.title || '') : [];
    });
    const hasIcon = (l) => l.some((x) => /^Claude Code\b/.test(x));
    const hasClaude = (l) => l.some((x) => /^Claude Code: Open\b/.test(x));
    const hasCodex = (l) => l.some((x) => /^Open Codex Sidebar\b/.test(x));
    /* The labels of the right-click menu on screen, and a click on the one that reads `label`. */
    const menu = () => until(() => page.evaluate(() => {
      const m = document.querySelector('.context-view .monaco-menu');
      return m ? [...m.querySelectorAll('.action-item .action-label')].map((a) => (a.textContent || '').trim()).filter(Boolean) : null;
    }), 5000, 200);
    /* A right-click menu that stays open covers the window and takes the next click, so a choice waits for it to close. */
    const closed = async () => {
      if (await until(() => page.evaluate(() => !document.querySelector('.context-view .monaco-menu')), 5000, 200)) return true;
      await page.keyboard.press('Escape');
      return !!await until(() => page.evaluate(() => !document.querySelector('.context-view .monaco-menu')), 3000, 200);
    };
    /* A menu just opened takes no click for a moment, so the choice waits half a second, as a person's would. Resolves
       to whether the item was there and the menu then closed. */
    const choose = async (label) => {
      await sleep(500);
      let found = false;
      for (const li of await page.$$('.context-view .monaco-menu .action-item')) {
        const text = await li.evaluate((e) => ((e.querySelector('.action-label') || {}).textContent || '').trim()).catch(() => '');
        if (text === label) { found = true; await li.click({ timeout: 10000 }); break; }
      }
      return (await closed()) && found;
    };
    /* Right-clicks the button at the top right of the editor whose name starts with `name`; false when there is none. */
    const rightClickButton = async (name) => {
      for (const a of await page.$$('.editor-group-container.active .title .editor-actions .action-item .action-label')) {
        const label = await a.evaluate((e) => e.getAttribute('aria-label') || e.title || '').catch(() => '');
        if (label.startsWith(name)) { await a.click({ button: 'right', timeout: 10000 }); return true; }
      }
      return false;
    };
    await exec('notifications.clearAll');
    try {
      const put = [];
      for (const f of files) put.push(await call('await vscode.commands.executeCommand("workbench.extensions.installExtension", vscode.Uri.file(arg)); return "";', f, 300000).catch((e) => String(e.message || e)));
      const there = await until(() => [CLAUDE, CODEX].every((id) => listedIds().includes(id)), 30000, 300);
      check(put.every((x) => !x) && !!there, 'the two stand-ins are installed from the window', { put, listed: listedIds() });
      await sleep(1500);
      await exec('notifications.clearAll');
      check(!!await reloadHere(), 'the window reloads with them installed');
      await openNotes();
      const told = await toastWith(HOW, 60000);
      check(!!told && told.text.replace(STAMP, '') === MESSAGE && sameList(told.buttons, [official.MORE]) && STAMP.test(told.text),
        'after the reload one notice, starting with the time, says how to hide Claude Code\'s icon and both buttons, with Learn More', told || await toasts());
      const shown = await until(async () => { const b = await bar(), t = await buttons(); return hasIcon(b) && hasClaude(t) && hasCodex(t) ? { b, t } : null; }, 20000, 300);
      check(!!shown, 'Claude Code\'s icon is in the activity bar and both buttons at the top right of the editor', shown || { bar: await bar(), buttons: await buttons() });
      await look('switchover-hide-official', { toasts: true, expect: `An information notification at the bottom right that starts with a time in brackets and says "${MESSAGE}", `
        + 'with one button, Learn More. In the activity bar on the left, below the other icons, a plain round icon, the Claude Code stand-in\'s; at the top right of notes.txt\'s tab row, '
        + 'a sparkle and a robot icon before the split editor and "..." buttons. No text cut off.' }, toastLoc(HOW));
      if (!told || !shown) return;
      await exec('notifications.clearAll');
      /* What the notice says, by hand. */
      await page.locator('.part.activitybar .action-item .action-label[aria-label^="Claude Code"]').first().click({ button: 'right' });
      const iconMenu = await menu();
      check(!!iconMenu && iconMenu.includes('Hide \'Claude Code\''), 'right-clicking Claude Code\'s icon gives Hide \'Claude Code\', as the notice says', iconMenu);
      const iconClosed = iconMenu ? await choose('Hide \'Claude Code\'') : await closed();
      const iconGone = await until(async () => !hasIcon(await bar()), 5000, 200);
      check(iconClosed && !!iconGone, 'and choosing it takes the icon out of the activity bar', { closed: iconClosed, bar: await bar() });
      const hidden = [];
      for (const name of ['Claude Code: Open', 'Open Codex Sidebar']) {
        await page.mouse.move(5, 5);
        const clicked = await rightClickButton(name).catch((e) => String(e.message || e).split('\n')[0]);
        const m = clicked === true ? await menu() : null;
        const done = m && m.includes(`Hide '${name}'`) ? await choose(`Hide '${name}'`) : await closed();
        hidden.push({ name, clicked, menu: m, closed: done });
      }
      check(hidden.every((h) => h.clicked === true && !!h.menu && h.menu.includes(`Hide '${h.name}'`) && h.closed), 'right-clicking each button gives a Hide item that names it', hidden);
      await page.mouse.move(5, 5);
      const gone = await until(async () => { const b = await bar(), t = await buttons(); return !hasIcon(b) && !hasClaude(t) && !hasCodex(t) ? { b, t } : null; }, 10000, 300);
      check(!!gone, 'and the icon and both buttons are gone', gone || { bar: await bar(), buttons: await buttons() });
      await look('switchover-hidden-by-hand', { expect: 'The window without the plain round icon of the Claude Code stand-in in the activity bar, and without the sparkle '
        + 'and robot buttons at the top right of notes.txt\'s tab row, where Agent Tower\'s own button, the split editor and "..." buttons remain. No notification.' });
      check(!!await reloadHere(), 'the window reloads');
      await openNotes();
      const quiet = await noToast(HOW, 15000);
      const still = { bar: await bar(), buttons: await buttons() };
      check(quiet && !hasIcon(still.bar) && !hasClaude(still.buttons) && !hasCodex(still.buttons), 'after the reload they stay hidden and nothing more is said', { quiet, ...still, toasts: await toasts() });
    } finally {
      await exec('menu.resetHiddenStates').catch(() => {});
      const still = [CLAUDE, CODEX].filter((id) => listedIds().includes(id));
      if (still.length) {
        const [tool] = require('@vscode/test-electron').resolveCliArgsFromVSCodeExecutablePath(exe, { reuseMachineInstall: true });
        const cliEnv = Object.assign({}, env);
        delete cliEnv.VSCODE_IPC_HOOK_CLI;
        const shell = process.platform === 'win32';
        for (const id of still) {
          const argv = ['--uninstall-extension', id, `--extensions-dir=${profile.exts}`, `--user-data-dir=${profile.user}`];
          cp.spawnSync(shell ? `"${tool}"` : tool, shell ? argv.map((a) => `"${a}"`) : argv, { env: cliEnv, encoding: 'utf8', shell, timeout: 180000 });
        }
        await reloadHere().catch(() => {});
      }
      await exec('notifications.clearAll').catch(() => {});
    }
  });

  /* The old extensions uninstalled before Agent Tower's first gather, with their data left and a key binding of an Agent
     Plus command in the user's keybindings.json (src/switchover/): after a reload the gather brings the data over and
     renames the binding to Agent Tower's command, and one notice with no buttons says what came over, that one keyboard
     shortcut changed and where the backup is; the next reload says nothing. */
  await step('switchover-gone', async () => {
    needs('switchover');
    const H = profile.home;
    const sid = '00000000-1111-4222-8333-0000000000f1';
    const record = path.join(H, '.agent-tower', 'switchover.json');
    const keysFile = path.join(profile.user, 'User', 'keybindings.json');
    const put = (file, body) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof body === 'string' ? body : JSON.stringify(body)); };
    const reloadHere = async () => {
      const before = Date.now();
      await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
      await sleep(2000);
      await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
      return w.hostUp(before);
    };
    const keysBefore = fs.existsSync(keysFile) ? fs.readFileSync(keysFile, 'utf8') : null;
    try { fs.unlinkSync(record); } catch (_) { /* not written */ }
    const ccp = path.join(H, '.claude', 'plugins', 'data', 'agent-work-plan-claude-code-plus');
    put(path.join(ccp, 'data-folder.json'), {});
    put(path.join(ccp, `${sid}.json`), { rows: [{ id: 'r1', title: 'A plan left behind' }] });
    put(keysFile, '// mine\n[\n  { "key": "ctrl+alt+shift+f9", "command": "agentPlus.showConversations" }\n]\n');
    const MOVED = 'Agent Tower has copied over what the extensions it replaces kept on this machine: the work plans of 1 Claude Code conversation. '
      + 'It also changed 1 keyboard shortcut in keybindings.json from Agent Plus\'s commands to Agent Tower\'s. A backup of everything as it was is in ';
    await exec('notifications.clearAll');
    try {
      check(!!await reloadHere(), 'the window reloads with their data left and none of them installed');
      const said = await toastWith('Agent Tower has copied over', 90000);
      check(!!said && said.text.replace(STAMP, '').startsWith(MOVED) && /\.agent-tower-migration[\\/]\d{4}-/.test(said.text) && sameList(said.buttons, ['OK']) && STAMP.test(said.text),
        'one notice, starting with the time, says what was carried over, that one keyboard shortcut changed and where the backup is, with an OK button', said || await toasts());
      /* VS Code shows a notification with no button cut to one line; the OK button has it shown whole. */
      const whole = await toastLoc('Agent Tower has copied over').evaluate((e) => {
        const m = e.querySelector('.notification-list-item-message');
        return { expanded: !!e.querySelector('.notification-list-item.expanded'), cut: !m || m.scrollWidth > m.clientWidth + 1 };
      }).catch(() => null);
      check(!!whole && whole.expanded && !whole.cut, 'and VS Code shows it in full, on as many lines as it needs', whole);
      const keys = fs.readFileSync(keysFile, 'utf8');
      check(/"agentTower\.showConversations"/.test(keys) && !/agentPlus\./.test(keys) && keys.startsWith('// mine'),
        'the binding names Agent Tower\'s command now, the comment kept', keys);
      const rec = (() => { try { return JSON.parse(fs.readFileSync(record, 'utf8')); } catch (_) { return null; } })();
      check(!!rec && !!rec.done && !!rec.told && !!rec.keys && !rec.answer, 'the record is done, notes that it said so and looked at the key bindings, and keeps no answer', rec);
      await look('switchover-gone-notice', { toasts: true, expect: `An information notification at the bottom right that starts with a time in brackets and says "${MOVED}`
        + '<a folder under .agent-tower-migration>." on a few lines, and one button, OK. No text cut off.' }, toastLoc('Agent Tower has copied over'));
      await exec('notifications.clearAll');
      check(!!await reloadHere(), 'the window reloads again');
      check(await noToast('Agent Tower has copied over', 15000), 'and nothing more is said about it', await toasts());
    } finally {
      if (keysBefore === null) { try { fs.unlinkSync(keysFile); } catch (_) { /* gone */ } } else put(keysFile, keysBefore);
      await exec('notifications.clearAll').catch(() => {});
    }
  });

  /* The keys Agent Tower binds as the Claude Code extension does (Ctrl+Esc, Cmd+Esc on macOS, Alt+Y on Windows), with a
     stand-in of the Claude Code extension that binds the same key in an editor: which command VS Code runs for the key
     pressed in an editor, read from VS Code's own keyboard shortcuts troubleshooting log (Developer: Toggle Keyboard
     Shortcuts Troubleshooting writes each dispatch to the window's log), first with Agent Tower alone and then beside
     the stand-in. The key is Agent Tower's when the command run is agentTower.chat.focusInput both times. */
  await step('official-keys', async () => {
    needs('first-start');
    const cp = require('child_process');
    const CLAUDE = 'anthropic.claude-code';
    const dir = path.join(out, 'official-keys');
    const file = packStandIn(dir, CLAUDE, { displayName: 'Claude Code', contributes: {
      commands: [{ command: 'claude-vscode.focus', title: 'Claude Code: Focus' }],
      keybindings: [{ command: 'claude-vscode.focus', key: 'cmd+escape', mac: 'cmd+escape', win: 'alt+y', linux: 'ctrl+escape', when: '!config.claudeCode.useTerminal && editorTextFocus' }] } });
    check(file.endsWith('.vsix') && fs.existsSync(file), 'a stand-in of the Claude Code extension with its Ctrl+Esc in an editor is packed', file);
    if (!file.endsWith('.vsix')) return;
    const listedIds = () => { try { return JSON.parse(fs.readFileSync(path.join(profile.exts, 'extensions.json'), 'utf8')).map((e) => e.identifier && String(e.identifier.id).toLowerCase()).filter(Boolean); } catch (_) { return []; } };
    const reloadHere = async () => {
      const before = Date.now();
      await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
      await sleep(2000);
      await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
      return w.hostUp(before);
    };
    const KEY = process.platform === 'darwin' ? 'Meta+Escape' : process.platform === 'win32' ? 'Alt+y' : 'Control+Escape';
    /* The commands the keyboard shortcuts troubleshooting log says were invoked, in every window log of the profile. */
    const invoked = () => {
      const out2 = [];
      const walk = (d) => { let n = []; try { n = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; } for (const e2 of n) { const p = path.join(d, e2.name); if (e2.isDirectory()) walk(p); else if (/^(renderer|window)\d*\.log$/.test(e2.name)) out2.push(p); } };
      walk(path.join(profile.user, 'logs'));
      const lines = [];
      for (const f2 of out2) { let text = ''; try { text = fs.readFileSync(f2, 'utf8'); } catch (_) { continue; } for (const m of text.matchAll(/Invoking command ([\w.-]*[\w-])/g)) lines.push(m[1]); }
      return lines;
    };
    /* Presses the key in notes.txt with the troubleshooting log on; resolves the command it ran ('' for none). */
    const press = async () => {
      await exec('workbench.action.closeAllEditors');
      await openNotes();
      await sleep(1000);
      await page.locator('.monaco-editor .view-lines').first().click();
      await exec('workbench.action.toggleKeybindingsLog');
      await sleep(500);
      await page.locator('.monaco-editor .view-lines').first().click();
      const before = invoked().length;
      await page.keyboard.press(KEY);
      const got = await until(() => { const l = invoked(); return l.length > before ? l.slice(before) : null; }, 10000, 300) || [];
      await exec('workbench.action.toggleKeybindingsLog').catch(() => {});
      return got.find((c) => c !== 'workbench.action.toggleKeybindingsLog') || '';
    };
    await exec('notifications.clearAll');
    try {
      const alone = await press();
      check(alone === 'agentTower.chat.focusInput', `with Agent Tower alone, ${KEY} in an editor runs agentTower.chat.focusInput`, { alone, all: invoked().slice(-5) });
      const put = await call('await vscode.commands.executeCommand("workbench.extensions.installExtension", vscode.Uri.file(arg)); return "";', file, 300000).catch((e) => String(e.message || e));
      const there = await until(() => listedIds().includes(CLAUDE), 30000, 300);
      check(!put && !!there, 'the stand-in is installed from the window', { put, listed: listedIds() });
      check(!!await reloadHere(), 'the window reloads with it installed');
      const beside = await press();
      check(beside === 'agentTower.chat.focusInput', `beside the stand-in of the Claude Code extension, ${KEY} in an editor is still Agent Tower's: it runs agentTower.chat.focusInput, not claude-vscode.focus`,
        { beside, all: invoked().slice(-5) });
      await look('official-keys', { toasts: true, expect: `The window just after ${KEY} was pressed in notes.txt beside the stand-in of the Claude Code extension. No error notification, but for one saying Codex is not installed: the side bar\'s new chat page in front is a Codex one, and this machine has no codex program.` });
    } finally {
      if (listedIds().includes(CLAUDE)) {
        const [tool] = require('@vscode/test-electron').resolveCliArgsFromVSCodeExecutablePath(exe, { reuseMachineInstall: true });
        const cliEnv = Object.assign({}, env);
        delete cliEnv.VSCODE_IPC_HOOK_CLI;
        const shell = process.platform === 'win32';
        const argv = ['--uninstall-extension', CLAUDE, `--extensions-dir=${profile.exts}`, `--user-data-dir=${profile.user}`];
        cp.spawnSync(shell ? `"${tool}"` : tool, shell ? argv.map((x) => `"${x}"`) : argv, { env: cliEnv, encoding: 'utf8', shell, timeout: 180000 });
        await reloadHere().catch(() => {});
      }
      await exec('workbench.action.closeAllEditors').catch(() => {});
      await exec('notifications.clearAll').catch(() => {});
    }
  });

  /* A later version of this extension is installed while the window runs an earlier one, first by the window's own
     install command, as the Extensions view and Install from VSIX do, then from the command line of the VS Code that
     runs it. The editor neither restarts the extension nor tells it, so the extension shows a notice that the window
     runs the earlier version until it is reloaded (src/update-notice.js). */
  await step('update-notice', async () => {
    const ID = 'xnervwang.agent-tower';
    const running = () => call(`const e = vscode.extensions.getExtension('${ID}'); return e ? { version: e.packageJSON.version, active: e.isActive, pid: process.pid } : null;`);
    const listed = () => { try { return JSON.parse(fs.readFileSync(path.join(profile.exts, 'extensions.json'), 'utf8')).filter((e) => e.identifier && e.identifier.id === ID).map((e) => e.version); } catch (_) { return []; } };
    /* A machine with no inotify instance or watch left for this user refuses the watch itself, which the extension logs
       (src/update-notice.js); then this step cannot tell whether the notice works. It reads the log of the newest
       extension host, which is this window's. */
    const refused = () => {
      const at = (f) => path.basename(path.dirname(f));
      const newest = walk(path.join(profile.user, 'logs')).filter((f) => /[\\/]output_logging_[^\\/]+[\\/]\d+-Agent Tower\.log$/.test(f))
        .sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0)).pop();
      let text = '';
      try { text = newest ? fs.readFileSync(newest, 'utf8') : ''; } catch (_) { /* gone */ }
      const m = /extensions\.json: (EMFILE|ENOSPC)\b/.exec(text);
      return m ? m[1] : '';
    };
    const verdict = (cond, msg, detail) => {
      const code = cond ? '' : refused();
      if (code) note(`${msg}: not checked, since this machine refused to watch another file (${code})`);
      else check(cond, msg, detail);
    };
    const was = await running();
    check(!!was && was.active && listed().includes(was.version), 'the window runs the installed version of this extension', { running: was, listed: listed() });
    if (!was || !was.active) return;
    if (!vsix || !fs.existsSync(vsix)) { check(false, 'the run\'s .vsix is there', vsix); return; }
    if (refused()) { note(`the update notice is not checked: this machine refused to watch extensions.json (${refused()})`); return; }
    const bump = (n) => was.version.split('.').map((x, i, a) => (i === a.length - 1 ? String(Number(x) + n) : x)).join('.');
    const later = [bump(1), bump(2)];

    /* Copies the run's .vsix with another version written into its manifest and its package.json. */
    const cp = require('child_process');
    const py = process.platform === 'win32' ? 'python' : 'python3';
    const repack = (version) => {
      const dst = path.join(out, `update-${version}.vsix`);
      const r = cp.spawnSync(py, ['-I', '-c', [
        'import json, re, sys, zipfile',
        'src, dst, version = sys.argv[1:4]',
        'with zipfile.ZipFile(src) as a, zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as b:',
        '    for i in a.infolist():',
        '        data = a.read(i.filename)',
        '        if i.filename == "extension/package.json":',
        '            p = json.loads(data)',
        '            p["version"] = version',
        '            data = json.dumps(p, indent=2).encode()',
        '        elif i.filename == "extension.vsixmanifest":',
        '            data = re.sub(rb\'(<Identity [^>]*Version=")[^"]*\', lambda m: m.group(1) + version.encode(), data, count=1)',
        '        b.writestr(i, data)',
      ].join('\n'), vsix, dst, version], { encoding: 'utf8' });
      return r.status === 0 ? { file: dst } : { error: `${r.status} ${(r.stderr || '').slice(0, 300)}` };
    };
    const packed = later.map(repack);
    check(packed.every((p) => p.file), `the run's .vsix is repacked as ${later.join(' and ')}`, packed);
    if (!packed.every((p) => p.file)) return;

    const [tool] = require('@vscode/test-electron').resolveCliArgsFromVSCodeExecutablePath(exe, { reuseMachineInstall: true });
    const cliEnv = Object.assign({}, env);
    delete cliEnv.VSCODE_IPC_HOOK_CLI;
    const shell = process.platform === 'win32';
    const cli = (file, force) => {
      const argv = ['--install-extension', file, ...(force ? ['--force'] : []), `--extensions-dir=${profile.exts}`, `--user-data-dir=${profile.user}`];
      const r = cp.spawnSync(shell ? `"${tool}"` : tool, shell ? argv.map((a) => `"${a}"`) : argv, { env: cliEnv, encoding: 'utf8', shell, timeout: 180000 });
      return { ok: r.status === 0, said: `${r.status} ${(r.stdout || '').trim()} ${(r.stderr || '').trim()}`.slice(0, 600) };
    };
    const said = (version) => `Agent Tower ${version} is installed. Reload the window once to start it; until then this window runs ${was.version}.`;
    /* Notifications drawn in the window, as toasts or in the list, with this extension's leading timestamp stripped. */
    const shown = () => page.evaluate(() => [...document.querySelectorAll('.notification-list-item')].filter((n) => n.offsetParent).map((n) => {
      const m = n.querySelector('.notification-list-item-message');
      return { text: m ? m.innerText.replace(/\s+/g, ' ').trim().replace(/^\[[^\]]+\] /, '') : '', buttons: [...n.querySelectorAll('.monaco-button')].map((b) => b.innerText.trim()).filter(Boolean) };
    })).catch(() => []).then((all) => all.filter((n) => / is installed\. Reload the window once to start it; until then this window runs /.test(n.text)));
    const noticeOf = (version) => until(async () => (await shown()).find((n) => n.text === said(version)), 30000, 300);
    const reloadHere = async () => {
      const before = Date.now();
      await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
      await sleep(2000);
      await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
      return w.hostUp(before);
    };

    await exec('notifications.clearAll');
    let reloaded = false;
    try {
      /* 1: from the window. */
      const fromWindow = await call(`await vscode.commands.executeCommand('workbench.extensions.installExtension', vscode.Uri.file(arg)); return true;`, packed[0].file, 300000)
        .then(() => '', (e) => String(e.message || e));
      const listed1 = await until(() => listed().includes(later[0]), 30000, 300);
      const n1 = listed1 && await noticeOf(later[0]);
      const r1 = await running();
      verdict(!fromWindow && !!listed1 && !!n1 && n1.buttons.includes('Reload Window') && !!r1 && r1.version === was.version && r1.pid === was.pid,
        `installed from the window, ${later[0]} gets a notice with a Reload Window button, and the window keeps running ${was.version} in the same extension host`,
        { install: fromWindow, listed: listed(), notices: await shown(), running: r1 });
      await look('update-notice-window', { toasts: true, expect: `A notification at the bottom right that starts with a time in brackets and says "Agent Tower ${later[0]} is installed. Reload the window once to start it; until then this window runs ${was.version}.", with a Reload Window button. VS Code may show a notification of its own about the install above or below it.` },
        toastLoc(said(later[0])));

      /* 2: from the command line. */
      const fromCli = cli(packed[1].file, false);
      const listed2 = fromCli.ok && await until(() => listed().includes(later[1]), 30000, 300);
      const n2 = listed2 && await noticeOf(later[1]);
      const r2 = await running();
      verdict(fromCli.ok && !!listed2 && !!n2 && n2.buttons.includes('Reload Window') && !!r2 && r2.pid === was.pid
        && (await shown()).filter((n) => n.text === said(later[0])).length <= 1,
        `installed from the command line, ${later[1]} gets the same notice, and the notice for ${later[0]} is not shown a second time`,
        { install: fromCli.said, listed: listed(), notices: await shown(), running: r2 });
      await look('update-notice-cli', { toasts: true, expect: `A notification at the bottom right that starts with a time in brackets and says "Agent Tower ${later[1]} is installed. Reload the window once to start it; until then this window runs ${was.version}.", with a Reload Window button. The notification about ${later[0]} may still show below it; no other notification names a version of Agent Tower.` },
        toastLoc(said(later[1])));

      /* 3: the run's own package back, an earlier version than the one installed. */
      const back = cli(vsix, true);
      const listed3 = back.ok && await until(() => { const l = listed(); return l.includes(was.version) && !l.includes(later[1]); }, 30000, 300);
      await sleep(3000);
      await exec('notifications.showList');
      await sleep(800);
      const all3 = await shown();
      verdict(!!listed3 && all3.filter((n) => n.text === said(later[0])).length <= 1 && all3.filter((n) => n.text === said(later[1])).length === 1
        && !all3.some((n) => n.text.startsWith(`Agent Tower ${was.version} is installed.`)),
        `with ${was.version} installed back over ${later[1]}, no new notice appears`, { install: back.said, listed: listed(), notices: all3 });

      /* 4: Reload Window. */
      const before = Date.now();
      const clicked = await page.evaluate((text) => {
        const n = [...document.querySelectorAll('.notification-list-item')].find((e) => e.offsetParent && e.innerText.includes(text));
        const b = n && [...n.querySelectorAll('.monaco-button')].find((x) => x.innerText.trim() === 'Reload Window');
        if (b) b.click();
        return !!b;
      }, said(later[1]));
      let host = null;
      if (clicked) {
        await sleep(1500);
        await page.waitForSelector('.monaco-workbench', { timeout: 90000 }).catch(() => {});
        host = await w.hostUp(before).catch(() => null);
        reloaded = !!host;
      }
      const r4 = reloaded && await until(async () => { const r = await running().catch(() => null); return r && r.active && r; }, 60000, 1000);
      verdict(clicked && !!r4 && r4.version === was.version && r4.pid !== was.pid,
        `after a click on Reload Window in the notice for ${later[1]}, a new extension host runs ${was.version}`, { clicked, host: !!host, running: r4 || null });
    } finally {
      if (!listed().every((v) => v === was.version)) cli(vsix, true);
      if (!reloaded) await reloadHere().catch(() => {});
      await until(async () => { const r = await running().catch(() => null); return r && r.active; }, 60000, 1000);
      await exec('notifications.clearAll').catch(() => {});
      await exec('notifications.hideList').catch(() => {});
    }
  });
  await shut();

  quietChat = false;

  /* ═══ restricted: the helper and the stand-in source in Restricted Mode ═══ */
  writeSettings({ 'security.workspace.trust.enabled': true, 'security.workspace.trust.startupPrompt': 'never' });
  QPLANS();
  await open('restricted', [SOURCE], { trust: true });
  await step('restricted', async () => {
    check(await call('return vscode.workspace.isTrusted;') === false, 'the window opens the folder in Restricted Mode');
    /* VS Code asks for trust when something of its own needs it, such as a terminal it puts back in the panel; that is
       not this extension's, and the folder stays untrusted. */
    const trust = page.locator('.monaco-dialog-box').filter({ hasText: 'Do you trust the authors' }).first();
    if (await trust.waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false)) {
      note(`VS Code asked to trust the folder on its own (${((await dialog()) || {}).text || ''}); cancelled`.replace(/\s+/g, ' '));
      await trust.locator('.dialog-buttons .monaco-button').filter({ hasText: /^Cancel$/ }).first().click();
    }
    const r = await src('return src.result;');
    check(!!r && r.accepted, 'the stand-in source registers there too', r);
    await conversations(QCONVS());
    await showConversations();
    const listed = await until(async () => !!await convRow(`1. ${Q1}`), 20000, 300);
    check(!!listed, 'the Conversations view still lists the conversations and their questions', await convRows());
    if (!listed) return;
    await clickRow('agentTower.conversations', `1. ${Q1}`);
    const f = await answerFrame({ title: 'Asked about the release branch' });
    const s = f && await answerSays(f);
    check(!!s && s.status === 'Restricted Mode: this window does not send answers. Trust the workspace to send one.' && !s.box && !s.send
      && s.placeholder === '', 'the Answer view shows the question, says Restricted Mode sends no answer, and has its box and Send disabled, '
      + 'with no placeholder saying Ctrl+Enter sends', s);
    const faded = f && await f.evaluate(() => Number(getComputedStyle(document.getElementById('text')).opacity));
    check(faded > 0 && faded < 1, 'the disabled box is drawn faded, like the disabled Send, rather than as an empty box to type in', faded);
    const mine = (() => { try { return fs.readdirSync(path.join(profile.shared, 'attention')).filter((n) => fs.statSync(path.join(profile.shared, 'attention', n)).mtimeMs > launchedAt); } catch (_) { return []; } })();
    check(!mine.length, 'and the window writes nothing to the folder the windows share', mine);
    await showSessions('agentTower.sessions');
    const note = await until(() => sl.evaluate(() => { const n = document.querySelector('.sl-notice'); return n && n.innerText; }), 10000, 300);
    check(!!note && /Restricted Mode/.test(note) && /Manage Workspace Trust/.test(note) && !!await slWait((r) => r.some((x) => x.title === 'Asked about the release branch')),
      'the session list still shows the conversations, says it changes nothing in Restricted Mode, and offers Manage Workspace Trust', note);
    check(await sl.evaluate(() => document.querySelector('.sl-new-row').classList.contains('sl-hidden')), 'and has no New bar or temporary toggle');
    const wrote = (() => { try { const d = path.join(profile.shared, 'session-list'); return fs.readdirSync(d).filter((n) => fs.statSync(path.join(d, n)).mtimeMs > launchedAt); } catch (_) { return []; } })();
    check(!wrote.length, 'and writes none of its own data to the folder the windows share', wrote);
    await look('sessions-restricted', { expect: 'The Conversations side bar in Restricted Mode: no New bar, a note saying Restricted Mode: the list shows conversations and changes nothing, with a Manage Workspace Trust button, and the conversations listed below.' }, sidebarBox());
    await look('restricted', { expect: 'The window in Restricted Mode (a Restricted Mode badge at the left of the status bar). The Conversations view lists Asked about the release branch with its question; the Answer view shows that question with a greyed-out box and Send, and says Restricted Mode: this window does not send answers. Trust the workspace to send one.' },
      page.locator('#workbench\\.parts\\.panel'));
  });
  await shut();

  /* ═══ cc-earlier: what Claude Code's panel and Claude Code Plus kept, imported by the session list ═══ */
  /* A project folder of its own, so the session list imports its Claude Code conversations afresh, with the chat pages'
     sources registered. Before the window opens, lib/cc-earlier.js writes the conversations' transcripts into the
     window's Claude Code folder, Claude Code Plus's title colours and pins into its global storage folder, and Claude
     Code's archive, the project's groups (one folded) and its unread marks into its global state in VS Code's state
     database; and into the project folder's workspace state, the conversations Agent Plus's list and Claude Code
     Plus's listed as recently closed there. Claude Code Plus itself is not installed; only its files are there. */
  if (!picked || picked.has('cc-earlier-lists')) {
    const ccEarlier = require('./lib/cc-earlier');
    const CCW = path.join(path.dirname(profile.folder), 'cc-earlier-project');
    const seeded = ccEarlier.seed({ home: profile.home, user: profile.user, folder: CCW });
    writeSettings({ 'security.workspace.trust.enabled': false, 'agentTower.webviewRequestLimit': 'leave' });
    await open('cc-earlier', [], { profile: { ...profile, folder: CCW } });
    await step('cc-earlier-lists', async () => {
      await showSessions('agentTower.sessions');
      const { ids, titles } = seeded;
      /* A row of Recently closed repeats one of another section, so only those of the other sections are looked at here. */
      const rows = () => sl.evaluate(() => [...document.querySelectorAll('.sl-section:not([data-key="closed"]) .sl-row')].filter((r) => r._row).map((r) => ({ s: r._row.s, id: r._row.id, title: r._row.title,
        color: r._row.color || '', pinned: !!r._row.pinned, archived: !!r._row.archived, unread: !!r._row.unread,
        group: r.closest('.sl-section').querySelector('.sl-head-label').textContent }))).catch(() => []);
      const sections = () => sl.evaluate(() => [...document.querySelectorAll('.sl-section')].map((x) => ({ label: (x.querySelector('.sl-head-label') || {}).textContent || '',
        open: x.classList.contains('sl-open') }))).catch(() => []);
      const foldedOf = (secs) => secs.find((x) => x.label === seeded.folded) || null;
      const want = (r, secs) => {
        const by = (k) => r.find((x) => x.s === 'claude-code' && x.id === ids[k]) || {};
        return by('coloured').color === 'charts.red' && by('pinned').pinned && by('archived').archived && by('grouped').group === seeded.group && by('renamed').title === titles.renamed
          && by('unread').unread && !!foldedOf(secs) && !foldedOf(secs).open;
      };
      const read = async () => ({ r: await rows(), secs: await sections() });
      const seen = await until(async () => { const x = await read(); return want(x.r, x.secs) ? x : null; }, 30000, 500) || await read();
      const got = seen.r;
      const of = (k) => got.find((x) => x.s === 'claude-code' && x.id === ids[k]) || null;
      check(!!of('coloured') && of('coloured').color === 'charts.red', 'a conversation Claude Code Plus coloured red has the red title colour in the session list', of('coloured'));
      check(!!of('pinned') && of('pinned').pinned, 'one it pinned is pinned', of('pinned'));
      if (!seeded.by) note('cc-earlier-lists: neither node:sqlite nor a Python with sqlite3 could write VS Code\'s state database here; Claude Code\'s archive and groups are not checked');
      else {
        check(!!of('archived') && of('archived').archived, 'one archived in Claude Code\'s panel is archived', of('archived'));
        check(!!of('grouped') && of('grouped').group === seeded.group, `one in the panel's group ${seeded.group} is in a group of that name`, of('grouped'));
        check(!!foldedOf(seen.secs) && !foldedOf(seen.secs).open, `the group ${seeded.folded}, folded in Claude Code's panel, starts folded`, seen.secs);
        check(!!of('unread') && of('unread').unread, 'a conversation the Claude Code panel showed as unread is unread', of('unread'));
        check(!!of('coloured') && !of('coloured').unread, 'and one whose id is in the unread list only as a cloud conversation\'s key is not', of('coloured'));
      }
      check(!!of('renamed') && of('renamed').title === titles.renamed, 'one renamed in Claude Code Plus\'s list has its new title', of('renamed'));
      check(!!of('renamed') && !of('renamed').color, 'and a colour name that is no title colour is not taken', of('renamed'));
      const changed = ccEarlier.unchanged(seeded.files);
      check(!changed.length, 'Claude Code Plus\'s files are left as they were', changed);
      /* The project's groups scrolled to the top of the list: above them the note that OpenCode was not found (an
         earlier window of this profile opened an OpenCode conversation) and the New bar take much of this small window.
         The note comes once the search for OpenCode has ended, which may be after the scroll, and then pushes the groups
         down by its height: the group's header is scrolled up again until it has stayed where it is for a second. */
      const framed = [[seeded.group, seeded.folded, 'Ungrouped', 'Archived sessions'], [titles.grouped, titles.coloured, titles.pinned, titles.unread, titles.renamed]];
      const headTop = () => sl.evaluate((l) => {
        const r = document.getElementById('root');
        const h = [...document.querySelectorAll('.sl-section:not(.sl-hidden) > .sl-head')].find((x) => (x.querySelector('.sl-head-label') || {}).textContent.trim() === l);
        return r && h ? { top: Math.round(h.getBoundingClientRect().top - r.getBoundingClientRect().top), scrollTop: r.scrollTop, scrollHeight: r.scrollHeight, clientHeight: r.clientHeight } : null;
      }, seeded.group).catch(() => null);
      const toTop = () => sl.evaluate((l) => {
        const h = [...document.querySelectorAll('.sl-section:not(.sl-hidden) > .sl-head')].find((x) => (x.querySelector('.sl-head-label') || {}).textContent.trim() === l);
        if (h) h.scrollIntoView({ block: 'start' });
      }, seeded.group);
      await toTop();
      let held = await headTop();
      for (let still = 0, i = 0; still < 4 && i < 60; i++) {
        await sleep(250);
        const now = await headTop();
        if (now && held && now.top === held.top && now.scrollHeight === held.scrollHeight) still++;
        else { still = 0; await toTop(); }
        held = await headTop();
      }
      await slRest();
      const away = await slOutOfView(...framed);
      check(!away.length, 'the project\'s groups, its four ungrouped rows and the Archived band are in view for the picture', !away.length ? away : { away, list: await headTop() });
      await look('cc-earlier-lists', { expect: `The Conversations side bar of Agent Tower with Claude Code conversations of the project. A group named ${seeded.group} holds ${titles.grouped}; a group named ${seeded.folded} is folded, its conversation not shown; under Ungrouped, ${titles.coloured} has its title in red, ${titles.pinned} has the pin mark, ${titles.unread} has the bell of an unread reply and ${titles.renamed} shows that title, not its first prompt (titles cut short in a narrow side bar); ${titles.archived} is not among those rows, and Archived counts 1.` }, sidebarBox());
      /* The closings the earlier lists kept in this workspace, newest first, in Recently closed. */
      if (!seeded.closed.by) note('cc-earlier-lists: nothing here could write VS Code\'s workspace state database; the carry of Recently closed is not checked');
      else {
        const closedIds = () => sl.evaluate(() => [...document.querySelectorAll('.sl-section[data-key="closed"] .sl-row')].filter((r) => r._row).map((r) => r._row.id)).catch(() => []);
        const carried = await until(async () => { const ids = await closedIds(); return ids.length === seeded.closed.ids.length ? ids : null; }, 20000, 500) || await closedIds();
        const used = ccEarlier.storageOf(profile.user, CCW);
        check(JSON.stringify(carried) === JSON.stringify(seeded.closed.ids),
          'the conversations Agent Plus\'s list and Claude Code Plus\'s listed as recently closed in this workspace are in Recently closed, the latest first',
          { carried, want: seeded.closed.ids, storage: used, seeded: seeded.closed.dirs, seededHere: seeded.closed.dirs.includes(used) });
        await slOpen('Recently closed');
        const times = await sl.evaluate(() => [...document.querySelectorAll('.sl-section[data-key="closed"] .sl-row .sl-time')].map((t) => t.textContent)).catch(() => []);
        check(times.length === 2 && times.every((t) => /^closed \d+m$/.test(t)), 'each says how long ago it was closed then', times);
      }
    });
    await shut();
  }

  /* ═══ codex: the chat pages' own Codex engine, on the stand-in app-server ═══ */
  /* The chat pages' sources stay registered here, and their Codex engine's program is the stand-in app-server
     (test/fake-codex-app-server.js, started by the channel setting), so no Codex runs. FAKE_CODEX_EXTRA adds two parts:
     test/fake-codex/session-list.js, which lists the threads written to CX_THREADS in this window's project folder,
     and a module written below that answers a message of reply-dash or reply-quiet-mark with only "-" or "[[quiet]]".
     The project folder is one of its own, so the session list of this window imports Codex's conversations afresh.
     New Conversation starts OpenCode, with the chat pages' stand-in OpenCode backend, and the token mode is Custom with
     the work plan, the brief and the time-zone note off, so a message reaches the app-server as it was typed; wake-ups
     and detached-command notices stay on. Settings of the extension Agent Tower replaces are in the user settings
     before the window opens, and a title colour of its own session list is in VS Code's state database. */
  if (!picked || [...picked].some((s) => s.startsWith('cx-'))) {
    const cxRoot = path.dirname(profile.folder);
    const CXW = path.join(cxRoot, 'cx-project'), CXF = path.join(cxRoot, 'cx-fake');
    const CX_LOG = path.join(CXF, 'requests.jsonl'), CX_THREADS = path.join(CXF, 'threads.json'), CX_TURNS = path.join(CXF, 'turns.js');
    /* "next" written here has the stand-in start its next thread in Codex's default mode (the module at CX_TURNS), which
       then writes that thread's id here in its place. */
    const CX_DEFAULT_MODE = path.join(CXF, 'default-mode');
    const REPO = path.join(__dirname, '..', '..');
    const CODEX_HOME = env.CODEX_HOME || path.join(profile.home, '.codex');
    const wakeups = require(path.join(REPO, 'src', 'engines', 'codex', 'wakeup.js'));
    const { NOTICE_HEAD } = require(path.join(REPO, 'src', 'engines', 'codex', 'conversation.js'));
    const WAKEUPS = path.join(CODEX_HOME, 'plugins', 'data', wakeups.PLAN_FOLDER);
    const NEW_PAGE = 'Ask Codex about this project, or tell it what to change.';
    const NUDGE = 'Want fewer approval prompts?';
    const ARCHIVE_ASK = 'Archive chat and remove scheduled task?';
    const ARCHIVE_DETAIL = 'This chat has an active scheduled task. Archiving the chat will also remove it and stop future runs.';
    /* The default turn of the stand-in app-server ends with this reply, after a command and a file change. */
    const REPLIED = 'Running it.';
    const COLOURED = '01a2c0c0-0000-7000-8000-0000000000c1', DASHED = '01a2c0c0-0000-7000-8000-0000000000c2', WORDED = '01a2c0c0-0000-7000-8000-0000000000c3';
    const sec = (ms) => Math.floor(ms / 1000);
    const cxThread = (id, name, at) => ({ id, sessionId: id, preview: name, name, cwd: CXW, createdAt: sec(at) - 600, updatedAt: sec(at), status: { type: 'notLoaded' },
      model: 'gpt-test', modelProvider: 'test', source: 'vscode', path: null, archived: false });
    const cxTurn = (id, reply, at) => ({ id: `${id}-t1`, status: 'completed', startedAt: sec(at) - 5, completedAt: sec(at), error: null,
      items: [{ type: 'userMessage', id: `${id}-u1`, content: [{ type: 'text', text: 'Look over the release notes', text_elements: [] }] }, { type: 'agentMessage', id: `${id}-a1`, text: reply }] });
    const writeThreads = (list) => fs.writeFileSync(CX_THREADS, JSON.stringify({ threads: list.map((x) => x.thread), turns: Object.fromEntries(list.map((x) => [x.thread.id, [x.turn]])), readStates: {} }));
    const COLOURED_THREAD = { thread: cxThread(COLOURED, 'Coloured in the earlier list', Date.now() - 86400e3), turn: cxTurn(COLOURED, 'Done.', Date.now() - 86400e3) };
    /* Writes `value` under `key` in VS Code's state database `file`, where VS Code keeps each extension's global state:
       with node:sqlite where this Node has it, else Python's sqlite3. Gives what wrote it, or '' when neither could. */
    const writeVscodeState = (file, key, value) => {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const TABLE = 'CREATE TABLE IF NOT EXISTS ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)';
      try {
        const { DatabaseSync } = require('node:sqlite');
        const db = new DatabaseSync(file);
        db.exec(TABLE);
        db.prepare('INSERT OR REPLACE INTO ItemTable (key, value) VALUES (?, ?)').run(key, value);
        db.close();
        return 'node:sqlite';
      } catch (_) { /* this Node has no node:sqlite */ }
      const py = ['import sqlite3, sys', 'db = sqlite3.connect(sys.argv[1])', `db.execute(${JSON.stringify(TABLE)})`,
        "db.execute('INSERT OR REPLACE INTO ItemTable (key, value) VALUES (?, ?)', (sys.argv[2], sys.argv[3]))", 'db.commit()', 'db.close()'].join('\n');
      for (const exe of process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python']) {
        const r = require('child_process').spawnSync(exe, ['-c', py, file, key, value], { encoding: 'utf8' });
        if (r.status === 0) return exe;
      }
      return '';
    };
    for (const d of [CXW, CXF]) fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(CXW, 'notes.txt'), 'A file to have an editor open that is not a conversation.\n');
    fs.writeFileSync(CX_TURNS, `'use strict';
const fs = require('fs');
/* A message of reply-dash or reply-quiet-mark is answered with that reply alone: "-" or "[[quiet]]". */
const SAYS = { 'reply-dash': '-', 'reply-quiet-mark': '[[quiet]]' };
/* While the file DEFAULT_MODE holds "next", the next thread started is in Codex's default mode, Ask for approval in the
   workspace sandbox, the mode in which Codex's panel counts approvals given by hand toward its suggestion of Approve
   for me (src/engines/codex/conversation.js nudgeCounts); its id then takes the place of "next". The stand-in starts
   every other thread in Read only. */
const DEFAULT_MODE = ${JSON.stringify(CX_DEFAULT_MODE)};
let n = 0;
exports.handle = (method, p, fake) => {
  if (method === 'thread/start') {
    let next = false;
    try { next = fs.readFileSync(DEFAULT_MODE, 'utf8') === 'next'; } catch (_) { next = false; }
    if (!next) return false;
    const t = fake.thread(fake.uuid(), p.cwd || '/w');
    fake.threads.set(t.id, t);
    fs.writeFileSync(DEFAULT_MODE, t.id);
    fake.reply({ thread: t, model: p.model || 'gpt-test', modelProvider: 'test', reasoningEffort: 'medium', approvalPolicy: 'on-request', approvalsReviewer: 'user',
      sandbox: { type: 'workspaceWrite', writableRoots: [t.cwd], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false } });
    return true;
  }
  if (method !== 'turn/start') return false;
  const text = (p.input || []).filter((c) => c.type === 'text').map((c) => c.text).join('\\n').trim();
  const say = SAYS[text];
  if (say === undefined) return false;
  const turnId = 'quiet-turn-' + (++n);
  const send = (m, params) => fake.send({ method: m, params: { threadId: p.threadId, turnId, ...params } });
  fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  setImmediate(() => {
    send('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    send('item/started', { item: { type: 'agentMessage', id: turnId + '-m', text: '' }, startedAtMs: Date.now() });
    send('item/agentMessage/delta', { itemId: turnId + '-m', delta: say });
    send('item/completed', { item: { type: 'agentMessage', id: turnId + '-m', text: say }, completedAtMs: Date.now() });
    send('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
  });
  return true;
};
`);
    writeThreads([COLOURED_THREAD]);
    const coloursBy = writeVscodeState(path.join(profile.user, 'User', 'globalStorage', 'state.vscdb'), 'xnervwang.codex-plus',
      JSON.stringify({ 'codexPlus.titleColors': { [COLOURED]: 'red', 'not-a-conversation-here': 'blue' } }));
    writeSettings({
      'security.workspace.trust.enabled': false, 'agentTower.webviewRequestLimit': 'leave',
      'agentTower.tokenMode': 'custom', 'agentTower.chat.workPlan': false, 'agentTower.chat.conversationBrief': false, 'agentTower.chat.tellCodexYourTimeZone': false,
      'agentTower.chat.engine': 'opencode',
      'agentTower.chat.codex.channels': [{ name: 'Codex', program: process.execPath, args: [path.join(REPO, 'test', 'fake-codex-app-server.js')],
        env: { CODEX_HOME, FAKE_CODEX_LOG: CX_LOG, FAKE_CODEX_THREADS: CX_THREADS, FAKE_CODEX_EXTRA: [CX_TURNS, path.join(REPO, 'test', 'fake-codex', 'session-list.js')].join(path.delimiter) } }],
      /* As the extension Agent Tower replaces left them: one under its older prefix only, one under both prefixes. */
      'codexExtras.timestamps': false, 'codexExtras.turnFigures': true, 'codexPlus.turnFigures': false,
    });
    await open('codex', [], { profile: { ...profile, folder: CXW },
      env: { ...env, AGENT_TOWER_CHAT_TEST_BACKEND: path.join(REPO, 'chat', 'test', 'vscode', 'fake-backend.js'), AGENT_TOWER_CHAT_HOME: path.join(cxRoot, 'cx-chat') } });

    /* The chat pages' test handle (chat/index.js), once they have started. */
    const chatTest = (body, arg) => call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower"); if (!e.isActive) await e.activate();
      const t = e.exports && e.exports.chat && e.exports.chat.test; if (!t) throw new Error("no chat test handle"); ${body}`, arg);
    const cxConvs = () => chatTest('return t.conversations();').catch(() => []);
    const cxSnap = (id) => chatTest('return t.snapshot(arg);', id).catch(() => null);
    const cxSend = (id, text) => chatTest('await t.send(arg[0], arg[1]); return true;', [id, text]);
    const cxIdle = (id, ms = 20000) => until(async () => { const s = await cxSnap(id); return s && s.activity === 'stopped' && s; }, ms, 300);
    /* What the stand-in app-server was asked, in order, from its log. */
    const cxRequests = () => { try { return fs.readFileSync(CX_LOG, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return null; } }).filter(Boolean); } catch (_) { return []; } };
    const cxStarts = () => cxRequests().filter((r) => r.method === 'thread/start').length;
    const cxTurnTexts = (id) => cxRequests().filter((r) => r.method === 'turn/start' && r.params && r.params.threadId === id)
      .map((r) => (r.params.input || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n'));
    /* The page of a chat conversation drawn in the editor area ('editor') or the chat sidebar ('side', VS Code's
       secondary side bar, or the side bar where there is none); with `id`, that conversation's page. */
    const cxPage = (where, id = '', ms = 20000) => until(async () => {
      const parts = where === 'side' ? ['auxiliarybar', 'sidebar'] : ['editor'];
      const boxes = await Promise.all(parts.map((x) => page.locator(`[id="workbench.parts.${x}"]`).boundingBox().catch(() => null)));
      for (const f of page.frames()) {
        try {
          if (!(await f.$('#input'))) continue;
          if (id && !(await f.$(`body[data-conversation="${id}"]`))) continue;
          let top = f;
          while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
          const el = top.parentFrame() ? await top.frameElement() : null;
          const b = el && await el.isVisible() ? await el.boundingBox() : null;
          if (b && boxes.some((o) => o && b.x + b.width / 2 >= o.x && b.x + b.width / 2 <= o.x + o.width && b.y + b.height / 2 >= o.y && b.y + b.height / 2 <= o.y + o.height)) return f;
        } catch (_) { /* a frame that went away */ }
      }
      return null;
    }, ms, 300);
    const pageText = (f) => f.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' ').trim()).catch(() => '');
    /* The words of the rows the log of page `f` shows, those out of sight too: the log skips laying out and painting a
       row out of sight (chat.css content-visibility), and innerText leaves out a skipped row's words, so a reply above
       a short log, as in a sidebar at twice the pixel density, would read as not shown. A row hidden or not displayed
       is left out (checkVisibility, which counts a skipped row as shown). */
    const logWords = async (f) => (f ? f.evaluate(() => [...document.querySelectorAll('#log .msg')].filter((r) => r.checkVisibility())
      .map((r) => r.textContent).join(' ').replace(/\s+/g, ' ').trim()).catch(() => '') : '');
    const cxType = async (f, text) => { await f.click('#input'); await f.fill('#input', text); await f.press('#input', 'Enter'); };
    /* A new Codex conversation in a tab, sent `text` from its page: the id of the conversation started for it, once
       its first turn is over. */
    const cxStart = async (text) => {
      const before = new Set((await cxConvs()).map((c) => c.sessionId));
      await exec('agentTower.chat.newCodexConversation');
      const f = await cxPage('editor');
      if (!f) return null;
      const standby = await f.evaluate(() => document.body.dataset.conversation || '').catch(() => '');
      await cxType(f, text);
      const id = await until(async () => { const c = (await cxConvs()).find((x) => !before.has(x.sessionId) && x.sessionId !== standby); return c && c.sessionId; }, 20000, 300);
      if (id) await cxIdle(id);
      return id || null;
    };
    const cxNotes = () => call(`await vscode.window.showTextDocument(vscode.Uri.file(${JSON.stringify(path.join(CXW, 'notes.txt'))}), { preview: false }); return true;`);
    /* The session list's rows as its page holds them. */
    const cxRows = () => sl.evaluate(() => [...document.querySelectorAll('.sl-row')].filter((r) => r._row).map((r) => ({ s: r._row.s, id: r._row.id, title: r._row.title,
      unread: !!r._row.unread, color: r._row.color || '', archived: !!r._row.archived, envelope: !!r.querySelector('.sl-unread svg') }))).catch(() => []);
    const cxRow = async (id) => (await cxRows()).find((r) => r.s === 'codex' && r.id === id) || null;
    const cxRowWait = (id, fn, ms = 20000) => until(async () => { const r = await cxRow(id); return r && fn(r) ? r : null; }, ms, 300);
    /* Before a picture of the list, the pointer rests where it puts up no hover box (slRest). */
    const cxRest = async () => {
      if (await slRest()) return;
      const b = await sidebarBox().boundingBox().catch(() => null);
      if (b) { await page.mouse.move(b.x + b.width / 2, b.y + b.height - 12, { steps: 4 }); await sleep(600); }
    };
    /* Scrolls the log of page `f` so that its folded line whose words include `words` is at the top of the visible part
       of the log, and reads { ok, line, view }: ok when the whole line is in that part. That part is from under the
       pinned message and the band under it, when one shows, to the top of the message box's panel (#dock): the bottom
       bar floats over the log's foot (chat.css #bottom), so a row scrolled under it is hidden there. */
    const cxScrollToAside = async (f, words) => {
      let last = null;
      for (let i = 0; i < 3; i++) {
        last = await f.evaluate(async (w) => {
          const log = document.getElementById('log');
          const dock = document.getElementById('dock');
          const pin = document.getElementById('pinned');
          /* The line itself: Codex's page draws a notice as one folded line and hides its summary. */
          const el = [...document.querySelectorAll('#log details.aside')].find((n) => n.textContent.includes(w));
          if (!el || !log || !dock) return { found: !!el, log: !!log, dock: !!dock };
          const view = () => {
            const p = pin && !pin.hidden && pin.getClientRects().length ? pin.getBoundingClientRect() : null;
            return { top: p ? p.bottom + 16 : log.getBoundingClientRect().top, bottom: dock.getBoundingClientRect().top };
          };
          log.scrollTop += el.getBoundingClientRect().top - view().top - 4;
          await new Promise((r) => setTimeout(r, 400));
          const v = view();
          const r = el.getBoundingClientRect();
          return { ok: r.top >= v.top - 0.5 && r.bottom <= v.bottom + 0.5, line: [Math.round(r.top), Math.round(r.bottom)], view: [Math.round(v.top), Math.round(v.bottom)],
            scroll: [log.scrollTop, log.scrollHeight, log.clientHeight] };
        }, words).catch((e) => ({ error: String(e) }));
        if (last && last.ok) return last;
        await sleep(500);
      }
      return last;
    };
    /* Scrolls the log of page `f` so that its last innermost element whose words start with `words` (a row's head, such
       as a turn's Edited a.txt) ends at the bottom of the visible part of the log, as cxScrollToAside reads it, and
       reads { ok, row, view, at }: ok when the row is whole in that part and the element at its middle is in the log
       (the row itself, or the card that holds it), with no part of the bottom bar over it. */
    const cxRowAtFoot = (f, words) => f.evaluate(async (w) => {
      const log = document.getElementById('log');
      const dock = document.getElementById('dock');
      const pin = document.getElementById('pinned');
      if (!log || !dock) return { log: !!log, dock: !!dock };
      const view = () => {
        const p = pin && !pin.hidden && pin.getClientRects().length ? pin.getBoundingClientRect() : null;
        return { top: p ? p.bottom + 16 : log.getBoundingClientRect().top, bottom: dock.getBoundingClientRect().top };
      };
      const shown = (n) => n.getClientRects().length > 0 && n.getBoundingClientRect().height > 0;
      const rows = [...log.querySelectorAll('*')].filter((n) => shown(n) && (n.textContent || '').replace(/\s+/g, ' ').trim().startsWith(w));
      /* Innermost, so that it is the row's head rather than the reply around it. */
      const el = rows.filter((n) => !rows.some((m) => m !== n && n.contains(m))).pop();
      if (!el) return { found: false };
      log.scrollTop += el.getBoundingClientRect().bottom - (view().bottom - 8);
      await new Promise((r) => setTimeout(r, 400));
      const v = view();
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint((r.left + Math.min(r.right, r.left + 80)) / 2, (r.top + r.bottom) / 2);
      const own = !!hit && log.contains(hit) && !hit.closest('#bottom');
      return { ok: r.bottom <= v.bottom + 0.5 && r.top >= v.top - 0.5 && own, row: [Math.round(r.top), Math.round(r.bottom)], words: el.textContent.replace(/\s+/g, ' ').trim().slice(0, 60),
        view: [Math.round(v.top), Math.round(v.bottom)], at: hit ? `${hit.tagName.toLowerCase()}.${[...hit.classList].join('.')}` : null, scroll: [log.scrollTop, log.scrollHeight, log.clientHeight] };
    }, words).catch((e) => ({ error: String(e) }));
    const dialogPress = (label) => page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: new RegExp(`^${escapeRe(label)}$`) }).first().click({ timeout: 10000 });
    const dialogWith = (text, ms = 15000) => until(async () => { const d = await dialog(); return d && d.text.includes(text) ? d : null; }, ms, 250);
    const wakeupFile = (id, suffix = wakeups.SUFFIX) => path.join(WAKEUPS, `${id}${suffix}`);
    /* A wake-up as the work plan's set_wakeup tool writes it, times in epoch seconds. */
    const setWakeup = (id, everyMinutes, setAt) => {
      fs.mkdirSync(WAKEUPS, { recursive: true });
      fs.writeFileSync(wakeupFile(id), JSON.stringify({ thread: id, everyMinutes, prompt: 'Look at the nightly build again.', setAt: sec(setAt), expiresAt: sec(setAt) + 7 * 86400 }));
    };
    const dropWakeup = (id) => { for (const s of [wakeups.SUFFIX, '.woke']) fs.rmSync(wakeupFile(id, s), { force: true }); };
    await chatTest('await t.registered; return true;').catch(() => false);
    await clearToasts();
    /* The settings of the extension Agent Tower replaces are carried over as the chat pages start, and cx-old-settings
       removes them once it has checked them. Where that step does not run, they are removed here once carried over, so
       that the steps after it see the chat pages' defaults: the time of each message and the figures of a turn shown. */
    if (picked && !picked.has('cx-old-settings')) {
      const carried = await until(async () => (await userValue('agentTower.chat.timestamps')) === false && (await userValue('agentTower.chat.turnFigures')) === false, 15000, 300);
      if (!carried) note('cx: the settings of the extension Agent Tower replaces were not carried over within 15 s; they are removed all the same');
      await setting('agentTower.chat.timestamps', undefined);
      await setting('agentTower.chat.turnFigures', undefined);
    }

    await step('cx-old-settings', async () => {
      /* Taken as the chat pages start: once for each setting, and only where the user has not set it. */
      check(await until(async () => (await userValue('agentTower.chat.timestamps')) === false, 15000, 300),
        'a setting of the extension Agent Tower replaces found under its older prefix codexExtras. only is carried over: codexExtras.timestamps false sets agentTower.chat.timestamps', await userValue('agentTower.chat.timestamps'));
      check(await userValue('agentTower.chat.turnFigures') === false,
        'one set under both prefixes is carried over from the newer, codexPlus.: false, not codexExtras.\'s true', await userValue('agentTower.chat.turnFigures'));
      check(await userValue('codexExtras.timestamps') === false && await userValue('codexExtras.turnFigures') === true && await userValue('codexPlus.turnFigures') === false,
        'and the old settings are left as they were', [await userValue('codexExtras.timestamps'), await userValue('codexExtras.turnFigures'), await userValue('codexPlus.turnFigures')]);
      await exec('workbench.action.openSettings', '@id:agentTower.chat.timestamps,agentTower.chat.turnFigures');
      const found = await until(() => page.evaluate(() => {
        const ed = document.querySelector('.settings-editor');
        const count = ed && ed.offsetParent && ed.querySelector('.settings-count-widget');
        return count && /^2 Settings Found$/.test(count.innerText.trim()) ? count.innerText.trim() : null;
      }), 20000, 500);
      check(!!found, 'the Settings editor finds the two', found);
      await look('cx-old-settings', { expect: 'The Settings editor in front (it may open as a box over the window), its search box holding @id:agentTower.chat.timestamps,agentTower.chat.turnFigures and 2 Settings Found. Under it two settings of Agent Tower\'s chat pages, one about showing the time of messages and one about the figures of a turn, each with an unticked checkbox and a mark that it was changed from its default. No error or warning text.' });
      await page.keyboard.press('Escape');
      if (await page.evaluate(() => { const ed = document.querySelector('.settings-editor'); return !!ed && !!ed.offsetParent; })) await exec('workbench.action.closeActiveEditor');
      await setting('agentTower.chat.timestamps', undefined);
      await setting('agentTower.chat.turnFigures', undefined);
    });

    await step('cx-title-colours', async () => {
      await showSessions('agentTower.sessions');
      if (!coloursBy) { note('cx-title-colours: neither node:sqlite nor a Python with sqlite3 could write VS Code\'s state database here; the title colour of the earlier list is not checked'); }
      else {
        const row = await cxRowWait(COLOURED, (r) => !!r.color, 20000);
        check(!!row && row.color === 'charts.red', 'a Codex conversation of this project that the earlier extension\'s own session list coloured red, in its global state in VS Code\'s state database, has the red title colour in the session list', row || await cxRow(COLOURED));
      }
      await cxRest();
      await look('cx-title-colours', { expect: `The Conversations side bar of Agent Tower. The row Coloured in the earlier list (${CX_LETTER}) has its title drawn in red; the other rows are in the list's usual title colour.` }, sidebarBox());
    });

    await step('cx-sidebar-new-chat', async () => {
      await showSessions('agentTower.sessions');
      const startsBefore = cxStarts();
      const rowsBefore = (await cxRows()).filter((r) => r.s === 'codex').map((r) => r.id);
      await exec('agentTower.chat.openCodexSidebar');
      const f = await cxPage('side');
      const readFresh = () => f.evaluate(() => ({ agent: document.body.dataset.agent || '', messages: document.querySelectorAll('#log .msg.user').length,
        text: (document.body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 300) })).catch(() => null);
      /* Codex's new chat page, known by its words or, in a project with conversations, by its recent sessions; those
         come once the session list has read the project's conversations (a home with thousands of them takes some
         seconds). */
      const newPage = (x) => !!x && x.agent === 'Codex' && !x.messages && (x.text.includes(NEW_PAGE) || x.text.includes('Recent sessions'));
      const fresh = f && (await until(async () => { const x = await readFresh(); return newPage(x) ? x : null; }, 20000, 300) || await readFresh());
      check(newPage(fresh),
        'with New Conversation starting OpenCode, Open Codex Sidebar shows a new Codex conversation\'s page in the chat sidebar, with no message', fresh);
      if (!f) return;
      const standby = await f.evaluate(() => document.body.dataset.conversation || '');
      await sleep(2000);
      check(cxStarts() === startsBefore, 'and starts no Codex thread for it', { before: startsBefore, now: cxStarts() });
      const rowsNow = (await cxRows()).filter((r) => r.s === 'codex').map((r) => r.id);
      check(!rowsNow.includes(standby) && rowsNow.length === rowsBefore.length, 'and the session list has no row for it', { standby, before: rowsBefore, now: rowsNow });
      await look('cx-sidebar-new-page', { expect: `The whole window. At the right, the chat sidebar shows a new Codex conversation: no messages, the Codex mark and name in the middle, under them Recent sessions listing Coloured in the earlier list (or, in a project with no Codex conversation, the words ${NEW_PAGE}), and the Ask Codex message box at the bottom. At the left, the Conversations side bar of Agent Tower lists Coloured in the earlier list only: no (untitled) row and no row for the new conversation.` });
      await cxType(f, 'Reply from the sidebar');
      check(!!await until(() => cxStarts() === startsBefore + 1, 20000, 300), 'its first message starts one Codex thread', { before: startsBefore, now: cxStarts() });
      const side = await until(async () => { const s = await chatTest('return t.sidebar();'); return s && s.current && s.current !== standby && s; }, 20000, 300);
      check(!!side, 'and the conversation started for it takes the chat sidebar', side);
      const id = side && side.current;
      const shown = await until(async () => { const p = await cxPage('side', '', 5000); const x = p ? await logWords(p) : ''; return x.includes('Reply from the sidebar') && x.includes(REPLIED) && x; }, 20000, 500);
      check(!!shown, 'where the page shows the message and the reply', shown || await logWords(await cxPage('side', '', 3000)));
      const listed = id && await cxRowWait(id, () => true, 20000);
      /* The chat pages report the conversation the sidebar shows as the one in front, which the session list counts
         as read once it has been in front for a moment. */
      const readThere = id && await cxRowWait(id, (r) => !r.unread && !r.envelope, 6000);
      check(!!readThere, 'and its reply, shown in the chat sidebar the message was sent from, is read: no bell on its row', readThere || await cxRow(id));
      check(!!listed && !(await cxRows()).some((r) => r.id === standby), 'and the session list now has its row, and none for the page it took over', { listed, standby });
      /* The message box of a narrow sidebar leaves its log little room: a message is pinned over it only where it leaves
         room for its turn, as the Claude Code panel pins one (chat.js pinHasRoom), not over most of the plan. */
      const pinRoom = () => cxPage('side', '', 5000).then((p) => p && p.evaluate(() => {
        const log = document.getElementById('log'), pin = document.getElementById('pinned'), bar = document.getElementById('bottom');
        const l = log.getBoundingClientRect();
        return { room: Math.min(l.bottom, bar.getBoundingClientRect().top) - l.top, font: parseFloat(getComputedStyle(log).fontSize) || 13,
          pin: pin && !pin.hidden ? pin.getBoundingClientRect().height : null };
      })).catch(() => null);
      const leaves = (x) => !!x && (x.pin === null || x.room - x.pin - 20 >= 4.5 * x.font + 50);
      const roomy = await until(async () => { const x = await pinRoom(); return leaves(x) ? x : null; }, 3000, 300) || await pinRoom();
      check(leaves(roomy), 'a message is pinned over the sidebar\'s log only where it leaves room for its turn', roomy);
      /* The stand-in's turn ends with its plan, after its reply: its figures then have a row of their own at the end of
         the log, under the plan (chat.js placeFigures), in the view of the log the page keeps at its end. */
      const figuresRow = () => cxPage('side', '', 5000).then((p) => p && p.evaluate(() => {
        const log = document.getElementById('log'), dock = document.getElementById('dock');
        const off = document.body.dataset.off || '';
        const row = [...log.querySelectorAll('.figures-row')].filter((r) => r.getClientRects().length && r.getBoundingClientRect().height > 0).pop();
        if (!row) return { shown: false, off };
        const r = row.getBoundingClientRect(), l = log.getBoundingClientRect();
        const bottom = Math.min(l.bottom, dock ? dock.getBoundingClientRect().top : l.bottom);
        return { shown: true, words: (row.innerText || '').replace(/\s+/g, ' ').trim(), row: [Math.round(r.top), Math.round(r.bottom)], view: [Math.round(l.top), Math.round(bottom)],
          inView: r.top >= l.top - 0.5 && r.bottom <= bottom + 0.5, off };
      })).catch((e) => ({ error: String(e) }));
      const figures = await until(async () => { const x = await figuresRow(); return x && x.shown && x.inView && x.words ? x : null; }, 5000, 300) || await figuresRow();
      check(!!figures && figures.shown && figures.inView && !!figures.words,
        'the turn, which ends with its plan, has its figures in a row of their own under the plan, in view at the end of the sidebar\'s log', figures);
      await look('cx-sidebar-first-message', { expect: 'The whole window. The chat sidebar at the right shows the Codex conversation scrolled to its end: the end of Codex\'s turn, a short plan and the turn\'s figures (0s · ctx 0% · codex/gpt-test medium), which in a sidebar this narrow wrap between their parts onto two or three lines, each line whole words with no number cut from its unit and no · at its start or end, under the plan and clear of the message box (a wrap like that is not a fault: Codex\'s own panel has no such row, and the words are whole), with the message box below (its placeholder Ask for follow-up changes, which may end in an ellipsis in a sidebar this narrow); the message Reply from the sidebar above them, cut by the top of the log or scrolled up out of it. The log is too short to keep the message pinned over the plan, so no copy of it covers the plan; where the log is tall enough for one, a copy pinned at the top has its time on its first line and its words whole, no word cut after a letter or two. The Conversations side bar at the left has a row Reply from the sidebar with ' + CX_LETTER + ', and Coloured in the earlier list in red; there is no (untitled) row.' });
      await exec('workbench.action.closeAuxiliaryBar').catch(() => {});
    });

    await step('cx-archive-wakeup', async () => {
      const id = await cxStart('Watch the nightly build');
      if (!check(!!id, 'a Codex conversation is started in a tab and its turn ends', await cxConvs())) return;
      await showSessions('agentTower.sessions');
      setWakeup(id, 60, Date.now());
      /* The pill under the box of a conversation that only a wake-up is left in: the theme's orange, as on the other
         pages, not the Codex page's green, which is for work that runs; and the theme's grey at 0.4 for a pill with
         nothing left (data-dot set to idle for that reading, the page's own value put back after it). */
      const tab = await cxPage('editor', id).catch(() => null);
      const pillDot = () => tab.evaluate(() => {
        const b = document.getElementById('background');
        const s = b && b.querySelector('summary');
        if (!s || b.hidden) return null;
        const probe = document.createElement('i');
        document.body.append(probe);
        const tone = (v) => { probe.style.background = v; return getComputedStyle(probe).backgroundColor; };
        const orange = tone('var(--vscode-charts-orange)');
        const grey = tone('var(--vscode-descriptionForeground)');
        probe.remove();
        const read = () => { const c = getComputedStyle(s, '::before'); return { color: c.backgroundColor, opacity: c.opacity }; };
        const r = { dot: b.dataset.dot, text: s.textContent.trim(), ...read(), orange, grey };
        const was = b.dataset.dot;
        b.dataset.dot = 'idle';
        r.idle = read();
        b.dataset.dot = was;
        return r;
      });
      const timer = tab ? await until(async () => { const r = await pillDot(); return r && r.dot === 'timer' && /\b1 timer\b/.test(r.text) ? r : null; }, 15000, 250) : null;
      check(!!timer && timer.color === timer.orange && timer.color !== 'rgb(34, 197, 94)',
        'the pill of the conversation with only its wake-up left says 1 timer and its dot is the theme\'s orange, not green', timer || (tab && await pillDot()));
      check(!!timer && timer.idle.color === timer.grey && timer.idle.opacity === '0.4',
        'with nothing left its dot is the theme\'s grey at 0.4, not green', timer && timer.idle);
      await clearToasts();
      await start('agentTower.chat.archiveConversation', id);
      const ask = await dialogWith(ARCHIVE_ASK);
      check(!!ask && ask.text.includes(ARCHIVE_DETAIL) && ask.buttons.includes('Archive and remove') && ask.buttons.includes('Cancel'),
        'archiving the idle conversation with a wake-up asks first, in the words of Codex\'s header for a chat with a scheduled task, with Archive and remove and Cancel', ask || await dialog());
      await look('cx-archive-wakeup-ask', { expect: `A dialog in the middle of the window with a warning icon: ${ARCHIVE_ASK} in bold, under it ${ARCHIVE_DETAIL} and the buttons Archive and remove and Cancel. No other text cut off.` },
        page.locator('.monaco-dialog-box').first());
      await dialogPress('Cancel');
      await sleep(1500);
      check(fs.existsSync(wakeupFile(id)) && !((await cxRow(id)) || {}).archived, 'Cancel leaves the wake-up and does not archive the conversation', await cxRow(id));
      await start('agentTower.chat.archiveConversation', id);
      if (!check(!!await dialogWith(ARCHIVE_ASK), 'asked again', await dialog())) return;
      await dialogPress('Archive and remove');
      check(!!await until(() => !fs.existsSync(wakeupFile(id)), 10000, 250), 'Archive and remove removes the wake-up');
      const archived = await cxRowWait(id, (r) => r.archived, 15000);
      check(!!archived, 'and the session list shows the conversation under Archived', archived || await cxRow(id));
      await slOpen('Archived sessions').catch(() => {});
      await cxRest();
      const shown = { away: await slOutOfView(['Archived sessions'], ['Watch the nightly build']), hover: await slHoverUp() };
      check(!shown.away.length && !shown.hover, 'the ARCHIVED SESSIONS band and the archived row are in view for the picture, with no hover box over the list', shown);
      await look('cx-archive-wakeup-done', { expect: `The Conversations side bar with its ARCHIVED SESSIONS section open, holding Watch the nightly build with ${CX_LETTER}.` }, sidebarBox());
    });

    await step('cx-quiet-reply', async () => {
      const id = await cxStart('Start the quiet check');
      if (!check(!!id, 'a Codex conversation is started in a tab and its turn ends', await cxConvs())) return;
      await showSessions('agentTower.sessions');
      /* Its first reply is read once its tab has been in front for a moment (the session list's SEEN_AFTER_MS). */
      const read = await cxRowWait(id, (r) => !r.unread && !r.envelope, 15000);
      if (!check(!!read, 'set up: the conversation in front has its first reply read', await cxRow(id))) return;
      await cxNotes();
      await sleep(1000);
      const was = await cxSnap(id);
      for (const [text, words] of [['reply-dash', 'only "-"'], ['reply-quiet-mark', 'only [[quiet]]']]) {
        await cxSend(id, text);
        await until(() => cxTurnTexts(id).includes(text), 10000, 250);
        const s = await cxIdle(id);
        check(!!s && s.lastReplyAt === was.lastReplyAt, `a turn of the conversation in a tab behind another that replies ${words} does not move its last reply`, { before: was && was.lastReplyAt, now: s && s.lastReplyAt });
        await sleep(2500);
        const row = await cxRow(id);
        check(!!row && !row.unread && !row.envelope, 'and its row in the session list has no bell after it', row);
      }
      await cxRest();
      /* notes.txt is the active editor: Agent Tower locks the group of a chat tab (agentTower.chat.lockEditorGroups), so
         the file opens in a group of its own beside it, and the session list takes the conversation for one not in front. */
      const active = await call('const e = vscode.window.activeTextEditor; return e ? e.document.uri.fsPath : null;').catch((e) => String(e));
      check(typeof active === 'string' && path.basename(active) === 'notes.txt', 'notes.txt is the active editor when the picture is taken', active);
      /* The two quiet turns draw nothing between their messages: what parts them is the first message's own row of
         buttons, which keeps its height while the pointer is away (codex-messages.css), and the log's gap between rows. */
      const between = await cxPage('editor', id).then((p) => p && p.evaluate(() => {
        const users = [...document.querySelectorAll('#log .msg.user')].filter((u) => /reply-dash|reply-quiet-mark/.test(u.textContent));
        if (users.length !== 2) return { users: users.length };
        const [a, b] = users;
        const drawn = [];
        for (let e = a.nextElementSibling; e && e !== b; e = e.nextElementSibling) if (e.getClientRects().length) drawn.push(String(e.className));
        const acts = a.querySelector(':scope > .user-actions');
        return { drawn, buttons: acts ? Math.round(acts.getBoundingClientRect().height) : 0 };
      })).catch((e) => ({ error: String(e) }));
      check(!!between && Array.isArray(between.drawn) && !between.drawn.length && between.buttons > 0,
        'nothing of the two quiet turns takes room in the log between their messages, the first of which keeps the room of its row of buttons', between);
      await look('cx-quiet-no-envelope', { expect: 'The Conversations side bar of Agent Tower and, in the editor area, notes.txt as the active editor. Agent Tower keeps the tab Start the quiet check in an editor group of chat tabs that it locks, so notes.txt is open in a second group beside that one, and the conversation can stay in full view in its own group: what matters is that notes.txt, not the conversation, is the editor in use. The row Start the quiet check has ' + CX_LETTER + ' and the solid blue stripe of a conversation open in this window, and no bell before its time, though its last two turns replied with only - and [[quiet]]. Where the list has the row Reply from the sidebar, from the step before, that row has the solid blue stripe too: that step only hid the chat sidebar, which still holds the conversation in this window, as a tab behind another tab does. In the log, nothing of the two quiet turns (no reply, figures or other row) is drawn between reply-dash and reply-quiet-mark: the empty band between them, about twice as tall as the row of buttons under reply-quiet-mark, is reply-dash\'s own row of buttons, which shows only while the pointer is over that message, and the gap above a message. Where the side bar has the note that OpenCode was not found, OpenCode\'s logo, a light upright rectangle with a dark block in its lower half, is beside the note\'s first line, not on a line of its own above it.' });
      /* Two conversations not open here, whose last turns ended now: one replied with only "-", the other in words. The
         message below changes the open conversation, and with it Codex's list, which is then read again. */
      const now = Date.now();
      writeThreads([COLOURED_THREAD, { thread: cxThread(DASHED, 'Answered with a dash', now), turn: cxTurn(DASHED, '-', now) },
        { thread: cxThread(WORDED, 'Answered in words', now), turn: cxTurn(WORDED, 'The notes are fine.', now) }]);
      await cxSend(id, 'Say what you found');
      const told = await cxRowWait(id, (r) => r.envelope, 20000);
      check(!!told, 'a turn that replies in words gives the conversation behind the other tab the bell, as before', told || await cxRow(id));
      const worded = await cxRowWait(WORDED, (r) => r.envelope, 75000);
      check(!!worded, 'a conversation not open here whose last turn ended with words has the bell', worded || await cxRows());
      const dashed = await cxRow(DASHED);
      check(!!dashed && !dashed.unread && !dashed.envelope, 'one whose last turn replied with only "-" has none', dashed);
      /* Wide enough for the three titles, which tell the two Answered rows apart; narrow again after the picture. */
      const QUIET = ['Start the quiet check', 'Answered in words', 'Answered with a dash'];
      const sideWas = await sidebarBox().boundingBox().catch(() => null);
      await sideBarWidth(300);
      await cxRest();
      const shown = { away: await slOutOfView([], QUIET), hover: await slHoverUp(),
        cut: await sl.evaluate((ts) => [...document.querySelectorAll('.sl-row .sl-title')].filter((t) => ts.includes(t.textContent) && t.scrollWidth > t.clientWidth + 1).map((t) => t.textContent), QUIET).catch((e) => [String(e)]) };
      check(!shown.away.length && !shown.hover && !shown.cut.length, 'the three rows the picture is for are in view with their titles whole, and no hover box is over the list', shown);
      await look('cx-quiet-envelope', { expect: 'The Conversations side bar. Start the quiet check now has the small bell of an unread reply just before its time, and so has Answered in words; Answered with a dash, also with ' + CX_LETTER + ', has none. No hover box covers the rows.' }, sidebarBox());
      if (sideWas) await sideBarWidth(Math.round(sideWas.width));
    });

    await step('cx-wakeup-suggestion', async () => {
      /* Codex's suggestion of Approve for me comes on the third command approved by hand in Codex's default mode, Ask for
         approval in the workspace sandbox, and not in its Read only mode, which the menu also calls Ask for approval and
         in which the stand-in starts the other conversations: this one is started in the default mode (CX_DEFAULT_MODE). */
      fs.writeFileSync(CX_DEFAULT_MODE, 'next');
      const id = await (async () => {
        const before = new Set((await cxConvs()).map((c) => c.sessionId));
        await exec('agentTower.chat.newCodexConversation');
        const f = await cxPage('editor');
        if (!f) return null;
        const standby = await f.evaluate(() => document.body.dataset.conversation || '').catch(() => '');
        await cxType(f, 'approve');
        return until(async () => { const c = (await cxConvs()).find((x) => !before.has(x.sessionId) && x.sessionId !== standby); return c && c.sessionId; }, 20000, 300);
      })().finally(() => { if (fs.readFileSync(CX_DEFAULT_MODE, 'utf8') === 'next') fs.writeFileSync(CX_DEFAULT_MODE, ''); });
      if (!check(!!id, 'a Codex conversation is started in a tab', await cxConvs())) return;
      const started = fs.readFileSync(CX_DEFAULT_MODE, 'utf8');
      if (!check(started === id, "the stand-in starts it in Codex's default mode, where Codex's panel counts the approvals given by hand toward its suggestion", { started, id })) return;
      /* The page alone in the editor area, so that the picture has room for its log beside the suggestion: the tabs a
         step before it left open close, those in other groups (cx-quiet-reply's notes.txt) and those in its own group
         (cx-quiet-reply's conversation, in the group of chat tabs Agent Tower locks), as the tab strip's Close Others
         closes them. */
      await exec('workbench.action.closeEditorsInOtherGroups').catch(() => {});
      await exec('workbench.action.closeOtherEditors').catch(() => {});
      let f = null, nudged = false;
      for (let k = 1; k <= 3; k++) {
        if (k > 1) await cxSend(id, 'approve');
        f = await cxPage('editor', id);
        const yes = f && await until(async () => { const b = await f.$('.permission:not(.settled) .perm-actions button[data-decision]'); return b && !(await b.isDisabled()) ? b : null; }, 15000, 300);
        if (!check(!!yes, `the command of turn ${k} asks for approval on the page`, f ? (await pageText(f)).slice(-300) : 'no page')) return;
        await yes.click();
        await cxIdle(id);
      }
      nudged = !!await until(() => f.evaluate((t) => { const c = document.querySelector(`[aria-label="${t}"]`); return !!c && !!c.offsetParent; }, NUDGE), 10000, 300);
      check(nudged, `the third approval by hand brings the suggestion ${NUDGE}`);
      const sent = cxTurnTexts(id).length;
      /* Due as soon as it is looked at: set two minutes ago, every minute. */
      setWakeup(id, 1, Date.now() - 120e3);
      const woke = await until(() => cxTurnTexts(id).slice(sent).find((x) => x.startsWith(wakeups.PREFIX)), wakeups.TICK_MS * 2 + wakeups.SETTLE_MS + 20000, 1000);
      check(!!woke, 'a wake-up that falls due while the suggestion stands is sent at its next check, the first one too', cxTurnTexts(id).slice(sent));
      await cxIdle(id);
      f = await cxPage('editor', id);
      const after = f && await f.evaluate((t) => { const c = document.querySelector(`[aria-label="${t}"]`); const w = document.querySelector('#log .wake-badge');
        return { card: !!c && !!c.offsetParent, badge: w ? w.textContent.trim() : '' }; }, NUDGE);
      check(!!after && after.card && after.badge === 'Scheduled wake-up', 'and the page shows its message with the Scheduled wake-up badge, the suggestion still in the message box\'s place', after);
      await f.evaluate(() => { const b = document.querySelector('#log .wake-badge'); const m = b && (b.closest('.msg') || b); if (m) m.scrollIntoView({ block: 'center' }); }).catch(() => {});
      /* The rail on the right of the log beside the suggestion, which takes the message box's place as Codex's card does
         (its composer draws the card instead of the box): rail-over.js counts the card as a request there, so the rail
         stands over the bar with each of its buttons whole, or where it has no room there is hidden (rail-by), as over
         a request in the box's place on every agent's page; never half behind Work locally and the card. The element at
         the middle of each of the card's buttons is the button itself. */
      const railBeside = () => f.evaluate((t) => {
        const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
        const named = (e) => (e ? `${e.tagName.toLowerCase()}${[...e.classList].map((c) => `.${c}`).join('')}` : null);
        const middle = (e) => { const r = e.getBoundingClientRect(); const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
          return { what: e.id || (e.textContent || '').trim().slice(0, 30), top: Math.round(r.top), bottom: Math.round(r.bottom), own: !!at && (at === e || e.contains(at)), at: named(at) }; };
        const rail = document.getElementById('rail');
        const card = document.querySelector(`[aria-label="${t}"]`);
        const bar = document.getElementById('bottom');
        const form = document.getElementById('composer');
        if (!rail || !shown(card)) return { rail: !!rail, card: shown(card) };
        const railOn = shown(rail);
        const buttons = railOn ? [...rail.querySelectorAll('.rail-btn')].filter(shown).map(middle) : [];
        const answers = [...card.querySelectorAll('button, a[href]')].filter(shown).map(middle);
        const railBy = rail.classList.contains('rail-by');
        return { card: true, railOn, railBy, barBy: !!bar && bar.classList.contains('rail-by'), buttons, answers, covered: [...buttons, ...answers].filter((x) => !x.own),
          railBottom: railOn ? Math.round(rail.getBoundingClientRect().bottom) : null, barTop: bar ? Math.round(bar.getBoundingClientRect().top) : null, box: !!form && shown(form) };
      }, NUDGE).catch((e) => ({ error: String(e) }));
      const clear = (r) => !!r && r.card && r.answers.length > 0 && !r.covered.length && (r.railOn ? r.buttons.length > 0 : r.railBy);
      const beside = await until(async () => { const r = await railBeside(); return clear(r) ? r : null; }, 3000, 100) || await railBeside();
      check(clear(beside), 'with the suggestion in the message box\'s place, the element at the middle of each of its buttons is the button itself, and the rail beside the log either shows each of its buttons whole, none under the bottom bar, or is hidden while it has no room over the card', beside);
      check(!!beside && beside.box === false, 'and the message box is not shown while the card stands in its place, as in Codex\'s own panel', beside && { box: beside.box });
      const open = await tabs();
      check(open.length === 1 && open[0].view === 'agentTower.chat.chat', 'its tab is the only editor open', open);
      await look('cx-wakeup-suggestion', { expect: `A Codex conversation in a tab, the only editor open: in its log, scrolled to it, the message Look at the nightly build again. with a Scheduled wake-up badge after its time, sent by the wake-up; earlier rows of the approved echo hi commands may show above it. At the foot, under the Work locally bar, the card ${NUDGE} with Keep manual approvals and Approve for me in the message box's place, still there after the wake-up; no message box shows while the card is there, as in Codex's own panel. On the right of the log the strip of buttons (to the top, up, a tall one with a chevron, down, to the bottom) is either whole above Work locally or, in a log too low for it there, not shown at all; none of it is behind Work locally or the card.` },
        page.locator('[id="workbench.parts.editor"]'));
      dropWakeup(id);
    });

    await step('cx-notice-batch', async () => {
      /* Reads /proc: a command that left Codex is found by the CODEX_THREAD_ID in its environment. */
      if (process.platform !== 'linux') { note(`cx-notice-batch: detached commands are found through /proc, which ${process.platform} does not have; not run here`); return; }
      const id = await cxStart('Start the build watch');
      if (!check(!!id, 'a Codex conversation is started in a tab and its turn ends', await cxConvs())) return;
      /* Its tab alone in the editor area for the picture: the tabs steps before it left open (cx-quiet-reply's, and in
         the whole run cx-wakeup-suggestion's) close, those in its own group as the tab strip's Close Others closes them. */
      await exec('workbench.action.closeEditorsInOtherGroups').catch(() => {});
      await exec('workbench.action.closeOtherEditors').catch(() => {});
      const sent = cxTurnTexts(id).length;
      /* The reading of /proc the engine shares with the windows of this machine (src/engines/codex/background.js):
         when it was made, and the detached commands it found of this conversation. */
      const reading = () => {
        const f = [path.join(profile.user, 'User', 'globalStorage'), profile.home].flatMap(walk).find((x) => /left-running[\\/].*reading\.json$/.test(x));
        try { const d = JSON.parse(fs.readFileSync(f, 'utf8')); const e = (d.found || []).find(([t]) => t === id); return { at: d.at, pids: e ? (e[1].detached || []).map((x) => x.pid) : [] }; } catch (_) { return null; }
      };
      /* Two shells left running with the conversation's id, as `setsid sh -c "…" &` from one of its commands leaves them.
         The first is stopped, and once a reading has found it gone while the second still runs, the second is too. */
      const cp = require('child_process');
      const left = [0, 1].map(() => { const c = cp.spawn('sh', ['-c', 'sleep 600; true'], { detached: true, stdio: 'ignore', env: { ...env, CODEX_THREAD_ID: id } }); c.unref(); return c; });
      const stop = (c) => { try { process.kill(-c.pid, 'SIGTERM'); } catch (_) { /* gone */ } };
      try {
        const both = await until(() => { const r = reading(); return r && left.every((c) => r.pids.includes(c.pid)) && r; }, 30000, 500);
        if (!check(!!both, 'set up: a reading of /proc finds both as commands this conversation left running', reading())) return;
        const stoppedAt = Date.now();
        stop(left[0]);
        const firstGone = await until(() => { const r = reading(); return r && r.at > stoppedAt && !r.pids.includes(left[0].pid) && r.pids.includes(left[1].pid) && r; }, 30000, 500);
        if (!check(!!firstGone, 'set up: a later reading finds the first gone and the second still running', reading())) return;
        stop(left[1]);
        const notice = await until(() => cxTurnTexts(id).slice(sent).find((x) => x.startsWith(NOTICE_HEAD)), 60000, 1000);
        check(!!notice && left.every((c) => notice.includes(`pid ${c.pid}`)),
          'two detached commands that end close together, the first read as ended while the second still ran, are told in one notice that names both', notice || cxTurnTexts(id).slice(sent));
        if (!notice) return;
        await cxIdle(id, 30000);
        await sleep(15000);
        const notices = cxTurnTexts(id).slice(sent).filter((x) => x.startsWith(NOTICE_HEAD));
        check(notices.length === 1, 'which opens one turn, and no second notice follows', notices);
        const f = await cxPage('editor', id);
        const asides = f ? await f.evaluate(() => [...document.querySelectorAll('#log details.aside > summary')].map((n) => n.textContent.replace(/\s+/g, ' ').trim())) : [];
        check(asides.filter((a) => /Agent Tower notice/.test(a)).length === 1, 'and the page shows it as one folded Agent Tower notice line', asides);
        const foot = f ? await cxRowAtFoot(f, 'Edited a.txt') : null;
        check(!!foot && foot.ok, 'the reply\'s row Edited a.txt, scrolled to the foot of the log\'s view, shows whole above Work locally and the message box', foot);
        const placed = f ? await cxScrollToAside(f, 'Agent Tower notice') : null;
        check(!!placed && placed.ok, 'and the notice line scrolled to the top of the log\'s view, right under the pinned message, shows whole', placed);
        const open = await tabs();
        check(open.length === 1 && open[0].label.startsWith('Start the build watch'), 'its tab is the only editor open', open);
        await look('cx-notice-batch', { expect: `A Codex conversation in a tab, the only editor open, its log scrolled so that right under the pinned message Start the build watch is Agent Tower's notice, folded: Agent Tower's mark (a dark rounded square with three coloured parts) at its left, Agent Tower notice in the link colour and its time, and under them a grey bubble of one line, 2 commands this conversation left running detached …, cut with an ellipsis before the chevron at the bubble's right end (a click on it opens the notice). Under it Codex's reply to the notice begins (Thought, ${REPLIED}), as far as the log shows above Work locally and the message box; the rest of the reply, including its Edited a.txt, is scrolled under the bottom bar and its fading top, which stand over the foot of the log. Only one such notice.` },
          page.locator('[id="workbench.parts.editor"]'));
      } finally {
        left.forEach(stop);
      }
    });

    await step('cx-python-download', async () => {
      /* python.org publishes an embeddable Python for Windows only; elsewhere the row's download says so and asks nothing. */
      if (process.platform !== 'win32') { note('cx-python-download: python.org has a build of Python to download for Windows only; not run here'); return; }
      await clearToasts();
      await start('agentTower.chat.downloadPythonForCodexWorkPlan');
      const ask = await dialogWith('from python.org?');
      /* The folder is the shared one under this profile's home, in this system's own separators. */
      const runtime = require(path.join(REPO, 'chat', 'src', 'shared', 'python-runtime.js'));
      const want = { message: `Download Python ${runtime.VERSION} from python.org?`, detail: `11 MB, saved in ${runtime.home(profile.shared)}.` };
      check(!!ask && ask.message === want.message && ask.detail === want.detail && ask.buttons.includes('Download') && ask.buttons.includes('Cancel'),
        'the download of the Codex work plan\'s no-Python row asks first, Download Python <version> from python.org?, with its size and folder, Download and Cancel',
        { want, got: ask || await dialog() });
      await look('cx-python-download', { expect: 'A dialog in the middle of the window: Download Python followed by a version number and from python.org? in bold, under it 11 MB, saved in followed by a folder, and the buttons Download and Cancel. No download has started: no progress notification.' },
        page.locator('.monaco-dialog-box').first());
      await dialogPress('Cancel');
      check(await noToast('Downloading Python', 4000), 'Cancel downloads nothing', await toasts());
    });

    /* In the window, the conversation a chat tab's resource names: a Codex tab that waited for its first message keeps
       its resource when the conversation that message started takes it over (chat/src/host/agenttower-source.js heirs). */
    const TAB_OF = 'require(require("path").join(vscode.extensions.getExtension("xnervwang.agent-tower").extensionPath, "chat", "src", "host", "agenttower-source.js")).sessionOfUri';
    /* The chat tabs of this window, in their groups' order: the conversation each shows, its label, and whether it is
       the tab in front of its group. */
    const cxTabs = () => call(`const of = ${TAB_OF}; return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
      .map((x) => ({ id: of(x.input.uri), label: x.label, active: x.isActive }));`).catch(() => []);
    const cxTab = async (id) => (await cxTabs()).find((x) => x.id === id) || null;
    /* Opens notes.txt in the group of the chat tab of `id`, which keeps its group locked to itself, so that the tab is
       behind it: true once it is. */
    const cxBehind = async (id) => {
      await call(`const of = ${TAB_OF}; const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs.map((x) => ({ x, g }))).find(({ x }) => x.input instanceof vscode.TabInputCustom && of(x.input.uri) === arg.id);
        await vscode.window.showTextDocument(vscode.Uri.file(arg.file), { preview: false, viewColumn: t ? t.g.viewColumn : undefined }); return true;`, { id, file: path.join(CXW, 'notes.txt') });
      return !!await until(async () => { const x = await cxTab(id); return x && !x.active ? true : null; }, 10000, 200);
    };
    /* Closes every editor and leaves one group, for a step that counts tabs. */
    const cxClear = async () => { await exec('workbench.action.closeAllEditors'); await exec('workbench.action.editorLayoutSingle'); await sleep(500); };
    /* Reloads the window and waits for the chat pages to have done what they do to their tabs as they start. */
    const cxReload = async () => {
      const before = Date.now();
      await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
      await sleep(2000);
      await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
      await w.hostUp(before);
      await chatTest('await t.registered; await t.startTabs(); return true;').catch(() => false);
    };

    /* A chat tab VS Code brings back with its window keeps the bell of a reply not looked at yet after its title,
       until it is clicked, as Claude Code's restored tab does (chat/index.js, chat/src/host/restored-names.js): read in
       the tab strip without clicking it, 10 and 20 seconds after the reload, as the acceptance check read it. */
    await step('cx-restored-envelope', async () => {
      await cxClear();
      const id = await cxStart('Envelope check');
      if (!check(!!id, 'a Codex conversation is started in a tab and its turn ends', await cxConvs())) return;
      await showSessions('agentTower.sessions');
      const read = await cxRowWait(id, (r) => !r.unread && !r.envelope, 15000);
      if (!check(!!read, 'set up: the conversation in front has its first reply read', await cxRow(id))) return;
      if (!check(await cxBehind(id), 'set up: notes.txt opens in front of its tab, in its group', await cxTabs())) return;
      await sleep(1000);
      await cxSend(id, 'Say what you found');
      const told = await until(async () => { const x = await cxTab(id); return x && x.label.endsWith(` ${COLOUR}`) ? x : null; }, 20000, 300);
      if (!check(!!told && !told.active, 'its reply in the tab behind notes.txt puts the bell after the tab\'s title', told || await cxTab(id))) return;
      check(!!await cxRowWait(id, (r) => r.unread && r.envelope, 15000), 'and its row in the session list has the bell', await cxRow(id));
      const before = told.label;
      await cxReload();
      const pages = () => chatTest('return t.chatPages();').catch(() => []);
      const labels = [];
      for (const ms of [10000, 10000]) {
        await sleep(ms);
        labels.push(await cxTab(id));
      }
      check(labels.every((x) => !!x && x.label === before && !x.active), `after the reload the tab restored behind notes.txt, not clicked, still says "${before}" with the bell, 10 and 20 seconds on`, { before, after: labels });
      check(!(await pages()).includes(id), 'and its page has not been made: the tab was not looked at', await pages());
      /* The stand-in app-server lists only the threads written to its file, not one it started, so after the reload
         the session list has no row for the conversation until its tab is opened; the row is not read here. */
      await look('cx-restored-envelope', { expect: `The window after a reload: notes.txt in front in the editor area, and among the tabs one titled ${before}, behind it, with the bell after its title.` });
      await page.locator('.tabs-container .tab', { hasText: 'Envelope check' }).first().click();
      const clicked = await until(async () => { const x = await cxTab(id); return x && x.active && !x.label.includes(COLOUR) && !x.label.includes(TEXT) ? x : null; }, 20000, 300);
      check(!!clicked, 'clicked, the tab comes to the front and its title loses the bell', clicked || await cxTab(id));
    });

    /* A chat tab VS Code did not bring back with its window, which Agent Tower opens again from its record of the
       window's chat tabs (chat/src/host/tab-record.js, docs/chat.md "Chat tabs after you reopen a window"), opens behind
       the tab in front as VS Code restores a tab behind another: its page not made, the bell of a reply not looked
       at yet after its title and its session list row unread, 10 and 20 seconds after the reload, until it is clicked.
       VS Code is made to drop the tab as a window does whose extension host was gone when VS Code saved its tabs: the
       tab is closed, and once the record has followed, the record is put back as it was. */
    await step('cx-dropped-envelope', async () => {
      await cxClear();
      const name = 'Dropped and reopened';
      const id = await cxStart(name);
      if (!check(!!id, 'a Codex conversation is started in a tab and its turn ends', await cxConvs())) return;
      await showSessions('agentTower.sessions');
      const read = await cxRowWait(id, (r) => !r.unread && !r.envelope, 15000);
      if (!check(!!read, 'set up: the conversation in front has its first reply read', await cxRow(id))) return;
      if (!check(await cxBehind(id), 'set up: notes.txt opens in front of its tab, in its group', await cxTabs())) return;
      await sleep(1000);
      await cxSend(id, 'Say what you found');
      const told = await until(async () => { const x = await cxTab(id); return x && x.label.endsWith(` ${COLOUR}`) ? x : null; }, 20000, 300);
      if (!check(!!told && !told.active, 'set up: its reply in the tab behind notes.txt puts the bell after the tab\'s title', told || await cxTab(id))) return;
      if (!check(!!await cxRowWait(id, (r) => r.unread && r.envelope, 15000), 'set up: and its row in the session list has the bell', await cxRow(id))) return;
      const before = told.label;
      /* So that the session list still lists the conversation after the reload: the stand-in app-server lists the
         threads written to its file, this one with its latest reply now. Codex's list changes with files of its own;
         the engine compares them before it reuses its last listing for a window instead of reading Codex again
         (src/engines/codex/index.js QUIET_LIST_MS): where Codex's home has its name index, session_index.jsonl, as a
         corpus home does, the conversation's name goes in it as Codex writes it for a named thread. Otherwise the step
         would reuse the listing from before the reload, which lacked this conversation. */
      writeThreads([COLOURED_THREAD, { thread: cxThread(id, name, Date.now()), turn: cxTurn(id, REPLIED, Date.now()) }]);
      const nameIndex = path.join(CODEX_HOME, 'session_index.jsonl');
      if (fs.existsSync(nameIndex)) fs.appendFileSync(nameIndex, `${JSON.stringify({ id, thread_name: name, updated_at: new Date().toISOString() })}\n`);
      const records = () => {
        const ws = path.join(profile.user, 'User', 'workspaceStorage');
        return (fs.existsSync(ws) ? fs.readdirSync(ws) : []).map((d) => path.join(ws, d, 'xnervwang.agent-tower', 'chat-tabs.json')).filter((f) => fs.existsSync(f));
      };
      const holds = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')).tabs.some((t) => t.sessionId === id); } catch (_) { return false; } };
      const file = await until(() => records().find(holds) || null, 10000, 300);
      if (!check(!!file, 'set up: the record of the window\'s chat tabs lists the tab', records())) return;
      const kept = fs.readFileSync(file, 'utf8');
      const shut = await call(`const of = ${TAB_OF}; const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs)
          .find((x) => x.input instanceof vscode.TabInputCustom && (x.input.uri.path.split("/")[1] === arg || of(x.input.uri) === arg));
        return { found: !!t, closed: t ? await vscode.window.tabGroups.close(t, true) : false };`, id).catch((e) => ({ error: String((e && e.message) || e) }));
      note(`cx-dropped-envelope: closing its tab: ${JSON.stringify(shut)}`);
      /* Where the tab stays, with notes.txt in front of its group: closing the group's other editors closes it, as the
         tab strip's Close Others does, without bringing it to the front. */
      if (!await until(async () => (!(await cxTab(id)) ? true : null), 3000, 300)) {
        await exec('workbench.action.closeOtherEditors').catch(() => {});
        note('cx-dropped-envelope: the tab was still there; Close Others was run with notes.txt in front');
      }
      const left = await until(async () => (!holds(file) && !(await cxTab(id)) ? true : null), 10000, 300);
      if (!check(!!left, 'set up: its tab closes and leaves the record of the window\'s chat tabs', { tabs: await cxTabs(), record: fs.readFileSync(file, 'utf8') })) return;
      fs.writeFileSync(`${file}.tmp`, kept);
      fs.renameSync(`${file}.tmp`, file);
      await sleep(1000);
      if (!check(holds(file), 'set up: the record is back as it was, with the tab VS Code will not bring back', fs.readFileSync(file, 'utf8'))) return;
      const logAt = cxRequests().length;
      await cxReload();
      const pages = () => chatTest('return t.chatPages();').catch(() => []);
      const labels = [];
      for (const ms of [10000, 10000]) {
        await sleep(ms);
        labels.push(await cxTab(id));
      }
      check(labels.every((x) => !!x && x.label === before && !x.active), `after the reload Agent Tower opens the dropped tab again behind notes.txt, and not clicked it still says "${before}" with the bell, 10 and 20 seconds on`, { before, after: labels, tabs: await cxTabs() });
      check(!(await pages()).includes(id), 'and its page has not been made: the tab was not looked at', await pages());
      /* The session list's page is a new one after the reload. */
      await showSessions('agentTower.sessions');
      const row = await cxRowWait(id, (r) => r.unread && r.envelope, 20000);
      check(!!row, 'its row in the session list is still unread, with the bell', await cxRow(id));
      if (!row) {
        /* How to tell a listing given again from one read afresh: the rows on the list's page, and whether the
           stand-in was asked for the window's folder since the reload. */
        const lists = cxRequests().slice(logAt).filter((r) => r.method === 'thread/list').map((r) => (r.params && r.params.cwd ? 'folder' : 'other'));
        note(`cx-dropped-envelope: the list's rows: ${JSON.stringify(await cxRows())}; thread/list since the reload: ${lists.filter((x) => x === 'folder').length} for the window's folder, ${lists.filter((x) => x === 'other').length} others`);
      }
      await look('cx-dropped-envelope', { expect: `The window after a reload: notes.txt in front in the editor area, and behind it a tab titled ${before}, with the bell after its title, that Agent Tower opened again.` });
      await page.locator('.tabs-container .tab', { hasText: name }).first().click();
      const clicked = await until(async () => { const x = await cxTab(id); return x && x.active && !x.label.includes(COLOUR) && !x.label.includes(TEXT) ? x : null; }, 20000, 300);
      check(!!clicked, 'clicked, the tab comes to the front and its title loses the bell', clicked || await cxTab(id));
    });

    /* A supervisor closes the tab of a Codex conversation it leads that VS Code brought back with the window and nobody
       has looked at since: the tab has no page, and the conversation host, restarted after the reload, has not opened
       the conversation. The tab closes and the supervisor is told so, whether the window that shows the supervisor
       carries the request out or the host asks that window (src/agent-host/host-supervisors.js close), as the Claude Code
       and Codex sources close such a tab (chat/src/host/engine-source.js close). The supervisor is a Claude Code
       conversation of the stand-in claude program; a Claude Code supervisor closes a tab with the shared
       steward-relay.py --close from its Bash tool, which the stand-in runs as Claude Code would
       (test/vscode/chat/helper/stand-in-turns/claude-steward-close.js), and the request is confirmed from that call. The
       supervisors' table names it the Codex conversation's lead, as the Supervisor panel writes it. Then, the host
       carrying the requests out, the supervisor closes a second Codex conversation the host still has after its tab was
       closed: the host asks the windows, none has a tab of it, and the supervisor is told so rather than that a tab
       was closed (host-supervisors.js closeTab). */
    await step('cx-close-restored', async () => {
      const host = await chatTest('return t.usesHost();').catch(() => null);
      if (!check(host === true, 'the chat pages run their conversations in the conversation host, as agentTower.chat.runInBackground has them by default', host)) return;
      const cp = require('child_process');
      const python = ['python3', 'python'].find((p) => { try { return cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)'], { env }).status === 0; } catch (_) { return false; } });
      if (!python) { note('cx-close-restored: no Python 3.7 or later here, which steward-relay.py needs; not run'); return; }
      const STAND_IN = path.join(REPO, 'test', 'vscode', 'chat', 'helper', 'claude-stand-in.js');
      const SCRIPT = path.join(REPO, 'chat', 'claude-plugin', 'agent-work-plan', 'hooks', 'steward-relay.py');
      const sup = path.join(profile.shared, 'supervisors');
      const said = path.join(cxRoot, 'cx-close-said.txt');
      const channelsWas = await userValue('agentTower.chat.claude.channels');
      try {
        /* The stand-in has no account: no sign-in page over its conversation, as Claude Code's own setting has it. */
        await setting('agentTower.chat.claude.disableLoginPrompt', true);
        await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: path.join(cxRoot, 'cx-claude-stand-in.jsonl') } }]);
        const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
          return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, CXW).catch(() => false);
        check(trust === true, 'set up: the project folder is trusted for Claude Code, as Claude Code records it', trust);
        await cxClear();
        /* The Codex conversation first, then the supervisor's in a tab of its own in front of it. */
        const cx = await cxStart('Restored and closed');
        if (!check(!!cx, 'a Codex conversation is started in a tab and its turn ends', await cxConvs())) return;
        /* Codex lists the conversations it has had, which the stand-in app-server lists from its file: so after the
           reload the window still knows the tab is a Codex conversation's. */
        writeThreads([COLOURED_THREAD, { thread: cxThread(cx, 'Restored and closed', Date.now()), turn: cxTurn(cx, REPLIED, Date.now()) }]);
        await exec('agentTower.chat.newClaudeConversation');
        const opened = await until(async () => { const x = (await cxTabs()).find((y) => y.active && y.id !== cx); return x ? x.id : null; }, 20000, 300);
        const lf = opened ? await cxPage('editor', opened) : null;
        const agent = lf ? await lf.evaluate(() => document.body.dataset.agent || '').catch(() => '') : '';
        if (!check(!!lf && agent === 'Claude Code', 'New Claude Code Conversation opens a Claude Code conversation in a tab', { opened, agent })) return;
        await cxType(lf, 'Reply with the single word ready.');
        const ready = await until(() => lf.evaluate(() => (document.body.dataset.status === 'idle' && [...document.querySelectorAll('#log .msg.reply')].some((r) => /ready/.test(r.textContent))) || null).catch(() => null), 30000, 300);
        if (!check(!!ready, 'the Claude Code conversation answers', null)) return;
        const leadId = await until(async () => { const x = (await cxTabs()).find((y) => y.active && y.id !== cx); return x ? x.id : null; }, 5000, 300);
        await chatTest('return t.rename(arg[0], arg[1]);', [leadId, 'Close lead']).catch(() => false);
        /* The supervisors' table in Agent Tower's shared folder, in the form the Supervisor panel writes it: a Claude Code
           conversation is named by its session id alone. */
        const cxKey = `codex:${cx}`;
        fs.mkdirSync(sup, { recursive: true });
        fs.writeFileSync(path.join(sup, 'stewards.json.tmp'), JSON.stringify({ version: 5,
          stewards: { [leadId]: { manages: [cxKey], at: Date.now(), title: 'Close lead', names: { [cxKey]: 'Restored and closed' }, paths: {} } },
          leads: { [cxKey]: { lead: leadId, term: 1, at: Date.now(), why: 'first' } }, tickets: {} }));
        fs.renameSync(path.join(sup, 'stewards.json.tmp'), path.join(sup, 'stewards.json'));
        if (!check(await cxBehind(cx), 'set up: notes.txt opens in front of the Codex tab, in its group', await cxTabs())) return;
        await sleep(1000);
        await cxReload();
        /* The host may still hold the Codex conversation from before the reload. Restarted, it leaves with what it held
           and the next one opens only what a window asks it for, the supervisor once its tab is clicked, as after VS Code
           was quit and opened again: the Codex conversation is not running there. It asks first only while a
           conversation is busy. */
        await clearToasts();
        await start('agentTower.chat.restartBackgroundHost');
        const restarting = await until(async () => {
          if (await dialog()) { await dialogPress('Restart').catch(() => {}); return null; }
          return (await toasts()).find((x) => x.text.includes('The background process is restarting')) || null;
        }, 30000, 250);
        if (!check(!!restarting, 'set up: Restart Background Process restarts the conversation host', { toasts: await toasts() })) return;
        await sleep(3000);
        const restored = await cxTab(cx);
        const pages = await chatTest('return t.chatPages();').catch(() => []);
        if (!check(!!restored && !restored.active && !pages.includes(cx), 'after the reload the Codex conversation\'s tab is back behind notes.txt, its page not made', { restored, pages })) return;
        await page.locator('.tabs-container .tab', { hasText: 'Close lead' }).first().click();
        const lead = await cxPage('editor', leadId, 30000);
        if (!check(!!lead, 'clicked, the supervisor\'s tab shows its page', await cxTabs())) return;
        fs.rmSync(said, { force: true });
        await cxType(lead, `[turn:claude-steward-close] ${JSON.stringify({ python, script: SCRIPT, key: cxKey, out: said,
          env: { AGENT_TOWER_SUPERVISORS: sup, CLAUDE_CONFIG_DIR: path.join(profile.home, '.claude') } })}`);
        const words = await until(() => { try { return fs.readFileSync(said, 'utf8'); } catch (_) { return null; } }, 120000, 300);
        note(`cx-close-restored: steward-relay.py --close said: ${JSON.stringify(words)}`);
        check(!!words && /^Closed: the conversation's tab was closed/m.test(words), `the supervisor's steward-relay.py --close ${cxKey} says the tab was closed`, words);
        const gone = await until(async () => ((await cxTab(cx)) ? null : true), 20000, 300);
        check(!!gone, 'and the Codex conversation\'s tab, restored and never clicked, is closed', await cxTabs());
        /* The log follows its end, so the start of this turn is under the pinned message, as in the Claude Code panel.
           Once the reply is in, the Bash row is scrolled to the top of the log, which stops it below the pin (the page
           keeps the pin's room as the log's scroll-padding-top), and again once the pin has settled. In a window this
           low the reply is then below what the log shows, so it is checked here rather than in the picture. */
        const replied = await until(() => lead.evaluate((t) => [...document.querySelectorAll('#log .msg.reply')].some((r) => r.textContent.includes(t)) || null,
          'Asked Agent Tower to close that tab.').catch(() => null), 15000, 200);
        check(!!replied, 'and the supervisor replies Asked Agent Tower to close that tab.', null);
        const bashToTop = () => lead.evaluate(() => {
          const b = [...document.querySelectorAll('#log .tool')].reverse().find((e) => /steward-relay\.py/.test(e.textContent));
          if (b) b.scrollIntoView({ block: 'start' });
        }).catch(() => {});
        await bashToTop();
        await sleep(400);
        await bashToTop();
        await sleep(300);
        await look('cx-close-restored', { expect: 'The supervisor\'s Claude Code conversation in front, its tab\'s icon an orange square with a white C outlined in gold in a gold frame, no crown after its title: its message "[turn:claude-steward-close] {…}" and under it a Bash row whose command runs steward-relay.py with --close codex:…, its output starting Closed: the conversation\'s tab was closed; the Bash row\'s title and its first line of command are below the pinned message, none of them under it. The reply Asked Agent Tower to close that tab. comes after the output and may be below the part of the log the window shows. Among the tabs no Restored and closed tab, only the supervisor\'s and notes.txt.' });

        /* The host carries the requests out once it has started again (src/agent-host/owner.js). */
        const hostCarries = () => call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
          const o = require(require("path").join(e.extensionPath, "src", "agent-host", "owner.js")); return !!o.holder(o.fileOf());`).catch(() => false);
        if (!check(!!await until(async () => (await hostCarries()) || null, 60000, 500), 'set up: after its restart the conversation host carries the supervisors\' requests out', null)) return;
        /* A second Codex conversation, sent its first message from its own page: the supervisor's page is open too, so
           the page is found by its tab, which the conversation that message starts then takes over. */
        const tabsWere = new Set((await cxTabs()).map((x) => x.id));
        const newTab = async () => { const x = (await cxTabs()).find((y) => !tabsWere.has(y.id)); return x ? x.id : null; };
        await exec('agentTower.chat.newCodexConversation');
        const waited = await until(newTab, 20000, 300);
        const second = waited ? await cxPage('editor', waited) : null;
        if (second) await cxType(second, 'Closed by hand');
        const shut = second ? await until(async () => { const x = await newTab(); return x && x !== waited ? x : null; }, 30000, 300) : null;
        if (shut) await cxIdle(shut);
        if (!check(!!shut, 'set up: a second Codex conversation is started in a tab of its own and its turn ends', { waited, shut, tabs: await cxTabs() })) return;
        /* The conversations the host has open, from its state file, as the core reads them (src/host.js, alive.js), and
           the end of the host's own log, for a set-up that does not come about. */
        const heldAll = () => call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const p = require("path");
          const a = require(p.join(e.extensionPath, "src", "agent-host", "alive.js")).createAlive({ instancesDir: require(p.join(e.extensionPath, "src", "agent-host", "dirs.js")).dirs().instances });
          return a.list().map((c) => ({ sessionId: c.sessionId, engine: c.engine, state: c.state, attached: c.attached }));`).catch((e) => ({ error: String((e && e.message) || e) }));
        const held = async () => { const l = await heldAll(); return (Array.isArray(l) && l.find((c) => c.sessionId === shut)) || null; };
        const hostLog = () => call(`const fs = require("fs"), p = require("path");
          const d = require(p.join(vscode.extensions.getExtension("xnervwang.agent-tower").extensionPath, "src", "agent-host", "dirs.js")).dirs();
          const NL = String.fromCharCode(10);
          return fs.readdirSync(d.instances).map((id) => { try { return id + ":" + NL + fs.readFileSync(p.join(d.instances, id, "host.log"), "utf8").split(NL).slice(-60).join(NL); } catch (_) { return id + ": no log"; } }).join(NL);`)
          .catch((e) => String((e && e.message) || e));
        const setUp = async (cond, what, detail) => { if (cond) return check(true, what); note(`cx-close-restored: the host's log ends:\n${await hostLog()}`); return check(false, what, detail); };
        const open2 = await until(held, 20000, 500);
        if (!await setUp(!!open2, 'set up: the conversation host has the second Codex conversation open', { shut, held: await heldAll(), convs: (await cxConvs()).map((c) => c.sessionId), tabs: await cxTabs() })) return;
        const tabShut = await call(`const of = ${TAB_OF}; const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat" && of(x.input.uri) === arg);
          return t ? await vscode.window.tabGroups.close(t) : false;`, shut).catch(() => false);
        const kept = await until(async () => { const c = await held(); return c && c.attached === 0 && !(await cxTab(shut)) ? c : null; }, 20000, 500);
        if (!await setUp(tabShut === true && !!kept, 'set up: its tab closed, the conversation host still has it, with no window showing it', { shut, tabShut, held: await heldAll(), tabs: await cxTabs() })) return;
        const shutKey = `codex:${shut}`;
        fs.writeFileSync(path.join(sup, 'stewards.json.tmp'), JSON.stringify({ version: 5,
          stewards: { [leadId]: { manages: [cxKey, shutKey], at: Date.now(), title: 'Close lead', names: { [cxKey]: 'Restored and closed', [shutKey]: 'Closed by hand' }, paths: {} } },
          leads: { [cxKey]: { lead: leadId, term: 1, at: Date.now(), why: 'first' }, [shutKey]: { lead: leadId, term: 1, at: Date.now(), why: 'first' } }, tickets: {} }));
        fs.renameSync(path.join(sup, 'stewards.json.tmp'), path.join(sup, 'stewards.json'));
        await sleep(1000);
        /* Its first turn has given the supervisor's tab the title of its message. */
        const leadTab = await cxTab(leadId);
        if (leadTab && !leadTab.active) await page.locator('.tabs-container .tab', { hasText: leadTab.label.slice(0, 12) }).first().click();
        const back = await cxPage('editor', leadId, 30000);
        if (!check(!!back, 'set up: the supervisor\'s tab is in front again', await cxTabs())) return;
        fs.rmSync(said, { force: true });
        await cxType(back, `[turn:claude-steward-close] ${JSON.stringify({ python, script: SCRIPT, key: shutKey, out: said,
          env: { AGENT_TOWER_SUPERVISORS: sup, CLAUDE_CONFIG_DIR: path.join(profile.home, '.claude') } })}`);
        const told = await until(() => { try { return fs.readFileSync(said, 'utf8'); } catch (_) { return null; } }, 120000, 300);
        note(`cx-close-restored: steward-relay.py --close of the conversation the host has with no tab said: ${JSON.stringify(told)}`);
        check(!!told && /^Not done: no VS Code window on this machine has a tab of it open/m.test(told) && !/^Closed:/m.test(told),
          `the supervisor's steward-relay.py --close ${shutKey}, carried out by the host while no window has a tab of it, says no window has one open, not that its tab was closed`, told);
      } finally {
        writeThreads([COLOURED_THREAD]);
        fs.rmSync(path.join(sup, 'stewards.json'), { force: true });
        await setting('agentTower.chat.claude.channels', channelsWas === null ? undefined : channelsWas);
        await setting('agentTower.chat.claude.disableLoginPrompt', undefined);
      }
    });
  }
  await agentHostWatch.stop();
  if (agentHostCleared) note(`VS Code's notice that its Agent Host failed to start was cleared ${agentHostCleared} time(s)`);
  await shut();
}

module.exports = { run, putBackLimit, LOOK_SETTINGS };
