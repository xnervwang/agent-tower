// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window stage of run.js: real VS Code windows with this extension installed from its .vsix, driven through
 * Playwright. features/ lists the features, a file for each (lib/features.js), and the steps that reach them;
 * test/parts/77-ui-features.js checks the two against each other and against package.json. Three windows, one after
 * another, on one profile:
 *
 *   alone        the helper only, so nothing uses Agent Tower: no view, no status bar entry, one notice
 *   main         the helper and the stand-in source in source/, through which each step makes the conversations it
 *                needs: the first-install notices, the request limit, the Conversations view's dots, bells and
 *                rows, the Answer view, briefs, the Work plan view, notifications and their count, the token mode,
 *                the view settings, Show Status and the update notice
 *   restricted   the same two in Restricted Mode
 *
 * Each step is a file of its own in steps/ (lib/steps.js), which runs in its window where stepFiles.window() is,
 * given the names of this file it uses through stepContext; convert-steps.js moves a step written here the older way
 * into its file.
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
 *
 * A window that has not closed CLOSE_MS after it was asked to is ended, with every process under it and, on Linux, the
 * processes with the run's temporary folder `root` in their environment (chat/lib/run-deadline.js closeOrStop), and
 * the run goes on with a note saying so. `live.window` is the window open now, for run.js to end when its time is up.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const win = require('./lib/window');
const steps = require('./lib/steps');
const shards = require('./lib/shards');
const pixels = require('./lib/pixels');
const deadline = require('./chat/lib/run-deadline');
const stepReset = require('./chat/lib/step-reset');

const { sleep, until } = win;
const SOURCE = path.join(__dirname, 'source');
const FEATURES = require('./lib/features').load();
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
const ICON_WORDS = { search: 'a magnifying glass', filter: 'a funnel', add: 'a plus', 'new-folder': 'a folder with a plus',
  'type-hierarchy': 'three small circles joined by lines' };
const SESSION_TITLE_WORDS = `${SESSION_TITLE_BUTTONS.length + 1} buttons at the right: ${SESSION_TITLE_BUTTONS.map((b) => `${b.label.replace(/^Agent Tower: /, '')} (${ICON_WORDS[b.icon] || `the ${b.icon} icon`})`).join(', ')} and more (three dots)`;

/* How the aria-labels of the session list's and the Work plan's activity bar entries start; the session list's
   container is titled Agent Tower - Conversations, and the Work plan's Agent Tower, which holds the Agent Files view
   too. VS Code puts " - " and what a badge counts after an entry's title, as "Agent Tower - 1 still open in this
   conversation". */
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

async function openWindows({ exe, vsix, profile, env, playwright, out, check: report, note, look: looking, root = '', live = {} }, used) {
  let failedChecks = 0;
  const check = (cond, what, detail) => { const ok = report(cond, what, detail); if (!ok) failedChecks++; return ok; };
  const shotsDir = path.join(out, 'shots');
  fs.mkdirSync(shotsDir, { recursive: true });
  const linux = process.platform === 'linux';
  let w = null, page = null, call = null, launchedAt = 0;
  const picked = steps.chosen({ names: steps.table().names, only: process.env.AGENT_TOWER_UI_STEPS ? new RegExp(process.env.AGENT_TOWER_UI_STEPS) : null,
    needs: steps.table().needs });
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
  /* What a step changes in the user's settings and leaves open over the window is put back as it ends
     (chat/lib/step-reset.js), unless a step of this run needs it; with no window open, the settings file alone. */
  const keepLeft = new Set();
  for (const [x, ns] of Object.entries(steps.table().needs)) if (!picked || picked.has(x)) for (const y of ns) keepLeft.add(y);
  const reset = stepReset.createStepReset({ page: () => (w ? page : null), call: () => (w ? call : null), until,
    files: stepReset.settingsFiles({ user: profile.user, folder: profile.folder }), keep: keepLeft, say: (line) => console.log(`  note  ${line}`) });
  const step = async (name, fn) => {
    if (picked && !picked.has(name)) return;
    console.log(`\n── ${name}`);
    current = name;
    used.clock.start(name);
    if (quietChat) await chatSources('dispose').catch(() => {});
    await reset.begin(name);
    const failedBefore = failedChecks;
    try { await fn(); done.add(name); } catch (e) {
      check(false, `${name}: ran to its end`, String((e && e.stack) || e).split('\n').slice(0, 4).join(' | '));
    }
    if (failedChecks > failedBefore && page) {
      await page.screenshot({ path: path.join(shotsDir, `failed-${name}.png`) }).catch(() => {});
      await keepState(name);
    }
    await reset.end().catch((e) => console.log(`  note  what ${name} left was not put back: ${(e && e.message) || e}`));
    used.clock.stop();
    saveTimes({ out, note, look: looking }, used);
  };
  const needs = (name) => { if (!done.has(name)) throw new Error(`this step needs the step ${name}, which did not run to its end`); };
  const viaUi = async (command, act) => { console.log(`  ui    ${command}`); return act(); };

  /* The steps' files (lib/steps.js): stepFiles.window() runs the steps of a window, each through step() above, and
     gives each stepContext, a getter for each name of this file the steps use and a setter for each such name declared
     with let, so that a step reads and sets them as it did when it was written here. convert-steps.js writes it. */
  const stepFiles = steps.runner({ step, picked });
  const stepContext = { get require() { return require; }, get __dirname() { return __dirname; },
    get fs() { return fs; }, get os() { return os; }, get path() { return path; }, get sleep() { return sleep; },
    get until() { return until; }, get COLOUR() { return COLOUR; }, get TEXT() { return TEXT; },
    get THEMES() { return THEMES; }, get HOUR() { return HOUR; }, get ASK_TOKEN() { return ASK_TOKEN; },
    get ASK_LIMIT() { return ASK_LIMIT; }, get ALONE() { return ALONE; }, get LONG() { return LONG; },
    get Q1() { return Q1; }, get ALL_FEATURES() { return ALL_FEATURES; }, get PLUGIN_NOTES() { return PLUGIN_NOTES; },
    get SEARCH_AUTO() { return SEARCH_AUTO; }, get CX_LETTER() { return CX_LETTER; },
    get CHAT_SWITCHES() { return CHAT_SWITCHES; }, get SESSION_TITLE_BUTTONS() { return SESSION_TITLE_BUTTONS; },
    get SESSION_TITLE_WORDS() { return SESSION_TITLE_WORDS; }, get PLAN_ENTRY() { return PLAN_ENTRY; },
    get iso() { return iso; }, get sameList() { return sameList; }, get escapeRe() { return escapeRe; },
    get env() { return env; }, get exe() { return exe; }, get note() { return note; }, get out() { return out; },
    get profile() { return profile; }, get vsix() { return vsix; }, get check() { return check; },
    get shotsDir() { return shotsDir; }, get linux() { return linux; }, get call() { return call; },
    set call(to) { call = to; }, get launchedAt() { return launchedAt; }, set launchedAt(to) { launchedAt = to; },
    get page() { return page; }, set page(to) { page = to; }, get w() { return w; }, set w(to) { w = to; },
    get done() { return done; }, get needs() { return needs; }, get viaUi() { return viaUi; },
    get writeSettings() { return writeSettings; }, get exec() { return exec; }, get start() { return start; },
    get setting() { return setting; }, get userValue() { return userValue; }, get theme() { return theme; },
    get openNotes() { return openNotes; }, get tabs() { return tabs; }, get frontTab() { return frontTab; },
    get frontIs() { return frontIs; }, get focused() { return focused; }, get src() { return src; },
    get tokenAskNow() { return tokenAskNow; }, get conversations() { return conversations; },
    get patch() { return patch; }, get openConv() { return openConv; }, get conv() { return conv; },
    get writePlan() { return writePlan; }, get appRoot() { return appRoot; }, set appRoot(to) { appRoot = to; },
    get swLimit() { return swLimit; }, get themeColor() { return themeColor; }, get treeRows() { return treeRows; },
    get convRows() { return convRows; }, get planRows() { return planRows; }, get convRow() { return convRow; },
    get pane() { return pane; }, get answerTitle() { return answerTitle; }, get rowLoc() { return rowLoc; },
    get showConversations() { return showConversations; }, get clickRow() { return clickRow; },
    get showPlanView() { return showPlanView; }, get planButtonSel() { return planButtonSel; },
    get planButton() { return planButton; }, get sideBarWidth() { return sideBarWidth; },
    get welcome() { return welcome; }, get entry() { return entry; }, get entryLoc() { return entryLoc; },
    get bell() { return bell; }, get anyHover() { return anyHover; }, get hoverText() { return hoverText; },
    get unhover() { return unhover; }, get toasts() { return toasts; }, get toastWith() { return toastWith; },
    get noToast() { return noToast; }, get toastLoc() { return toastLoc; }, get press() { return press; },
    get clearToasts() { return clearToasts; }, get STAMP() { return STAMP; }, get stampOf() { return stampOf; },
    get isNow() { return isNow; }, get pickRows() { return pickRows; }, get pick() { return pick; },
    get dialog() { return dialog; }, get walk() { return walk; }, get look() { return look; },
    get DOTS() { return DOTS; }, get dotsWrong() { return dotsWrong; }, get QPLANS() { return QPLANS; },
    get QCONVS() { return QCONVS; }, get answerFrame() { return answerFrame; },
    get answerSays() { return answerSays; }, get answerFits() { return answerFits; },
    get fitsWide() { return fitsWide; }, get answerLog() { return answerLog; }, get answerBox() { return answerBox; },
    get answers() { return answers; }, get answer() { return answer; }, set answer(to) { answer = to; },
    get SUGGESTION() { return SUGGESTION; }, get suggest() { return suggest; }, get hintOf() { return hintOf; },
    get Q3() { return Q3; }, get writeBriefed() { return writeBriefed; }, get writeBarPlan() { return writeBarPlan; },
    get barFrame() { return barFrame; }, get barColours() { return barColours; }, get over() { return over; },
    get rgbaOfCss() { return rgbaOfCss; }, get apart() { return apart; }, get greyish() { return greyish; },
    get lum() { return lum; }, get ratio() { return ratio; }, get hue() { return hue; },
    get canFocus() { return canFocus; }, set canFocus(to) { canFocus = to; }, get settle() { return settle; },
    get startWorking() { return startWorking; }, get NENV() { return NENV; }, get NFIN() { return NFIN; },
    get NFRONT() { return NFRONT; }, get NQUEUE() { return NQUEUE; }, get NWAIT() { return NWAIT; },
    get NHELD() { return NHELD; }, get NTIMER() { return NTIMER; }, get addConv() { return addConv; },
    get dropConv() { return dropConv; }, get base() { return base; }, set base(to) { base = to; },
    get NPLAN() { return NPLAN; }, get QNEWER() { return QNEWER; }, get QPLAN() { return QPLAN; },
    get tip() { return tip; }, get tipFor() { return tipFor; }, get tipIs() { return tipIs; },
    get sl() { return sl; }, set sl(to) { sl = to; }, get showSessions() { return showSessions; },
    get slRows() { return slRows; }, get slMarkStates() { return slMarkStates; },
    get slMarkFaults() { return slMarkFaults; }, get slWait() { return slWait; }, get slFind() { return slFind; },
    get slRowLoc() { return slRowLoc; }, get slHead() { return slHead; }, get slOpen() { return slOpen; },
    get slRest() { return slRest; }, get slHoverUp() { return slHoverUp; }, get slOutOfView() { return slOutOfView; },
    get slLabelEdges() { return slLabelEdges; }, get inLine() { return inLine; }, get slMenu() { return slMenu; },
    get slClose() { return slClose; }, get slItem() { return slItem; }, get slChoose() { return slChoose; },
    get slChoices() { return slChoices; }, get slUnfilter() { return slUnfilter; },
    get slFilterCounts() { return slFilterCounts; }, get slAct() { return slAct; }, get slHover() { return slHover; },
    get slRings() { return slRings; }, get calls() { return calls; }, get sidebarBox() { return sidebarBox; },
    get rgbaOf() { return rgbaOf; }, get contrast() { return contrast; }, get rgbOf() { return rgbOf; },
    get pixelOf() { return pixelOf; }, get slTheme() { return slTheme; }, get slAway() { return slAway; },
    get DG_TAB() { return DG_TAB; }, get dgFrame() { return dgFrame; }, get dgState() { return dgState; },
    get dgProblems() { return dgProblems; }, get dgClean() { return dgClean; }, get dgPoint() { return dgPoint; },
    get dgDrag() { return dgDrag; }, get barShown() { return barShown; }, get needCounts() { return needCounts; },
    get sameCount() { return sameCount; }, get barBox() { return barBox; }, get BAR_LOOK() { return BAR_LOOK; },
    get DAY() { return DAY; }, get otherWindow() { return otherWindow; }, get SLT() { return SLT; },
    get slAt() { return slAt; }, set slAt(to) { slAt = to; }, get slConvs() { return slConvs; },
    get slClaude() { return slClaude; }, get slOpenCode() { return slOpenCode; }, get slPlans() { return slPlans; },
    get listSwept() { return listSwept; }, get slGroup() { return slGroup; }, set slGroup(to) { slGroup = to; },
    get registerResources() { return registerResources; }, get packStandIn() { return packStandIn; } };

  /* ── opening and closing windows ── */
  const open = async (label, dev, opts = {}) => {
    launchedAt = Date.now();
    w = await win.open({ exe, profile, env, playwright, log: path.join(out, `vscode-${label}.log`), dev,
      args: looking ? [`--force-device-scale-factor=${SCALE}`] : [], ...opts });
    live.window = w;
    page = w.page;
    call = w.call;
    await w.hostUp();
    if (!used.vscode) used.vscode = String(await call('return vscode.version;').catch(() => '') || '');
    await page.mouse.move(5, 5);
  };
  const shut = async () => {
    if (!w) return;
    const closing = w;
    await deadline.closeOrStop({ closing: closing.close(), window: closing, root, ended: 'VS Code was ended with every process under it',
      say: (line) => note(line.replace(/^\s*note\s+/, '')) });
    w = null;
    live.window = null;
  };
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
        fits: el.getBoundingClientRect().right <= view.right + 0.5, selected: el.classList.contains('selected'), focused: el.classList.contains('focused'),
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
  /* A button of the Work plan view's title bar, by its aria-label. The view shares the Agent Tower side bar with the
     Agent Files view, so VS Code puts its buttons on the header of its own section and shows them while the pointer is
     over the section; they are in the side bar's title only while the section is the one the side bar shows.
     planButtonSel is where it is, drawn or not; planButton puts the pointer on the section's header first. */
  const planButtonSel = (label) => ['.title-actions', '.pane-header .actions'].map((at) => `#workbench\\.parts\\.sidebar ${at} .action-label[aria-label="${label}"]`).join(', ');
  const planButton = async (label) => {
    await pane('agentTower.workPlan').locator('.pane-header').first().hover({ timeout: 5000 }).catch(() => {});
    return page.locator(planButtonSel(label)).first();
  };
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
  await stepFiles.window('alone', stepContext);
  await shut();

  /* ═══ main: the stand-in source ═══ */
  writeSettings({ 'agentTower.webviewRequestLimit': undefined });
  /* The steps of this run show the stand-ins' conversations only: the chat pages' own sources would add theirs, and take
     the ids of the stand-ins of Claude Code, Codex and OpenCode. With AGENT_TOWER_CHAT_TEST_SOURCES_OFF the chat pages
     register none of them when they start, here and after every reload, so that the stand-in of Codex Plus, which
     registers as it activates, never finds the id taken. With AGENT_TOWER_TEST_FOCUS a step can have the window report
     no focus, or the focus, whatever the display gives it (src/views.js windowFocused); until one does, it reports
     what VS Code says. */
  await open('main', [SOURCE], { env: { ...env, AGENT_TOWER_CHAT_TEST_SOURCES_OFF: '1', AGENT_TOWER_TEST_FOCUS: '1' } });
  appRoot = used.appRoot = await call('return vscode.env.appRoot;');
  quietChat = true;
  await chatSources('dispose');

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
    gone: (document.getElementById('gone') || { textContent: '' }).textContent,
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
  /* The list of answers sent to the question in the Answer view's page: whether it shows, its heading and the line
     above it, each answer's line of when and what became of it with its text, how far its items scroll (their height,
     the height shown and one line's height, in CSS pixels), where the box's top is, and whether the list lies between
     the question and the box. */
  const answerLog = (f) => f.evaluate(() => {
    const log = document.getElementById('log'), items = document.getElementById('logitems'), box = document.getElementById('text');
    const q = document.getElementById('question');
    const rect = (e) => e.getBoundingClientRect();
    return { shown: !!log && log.offsetParent !== null, head: document.getElementById('loghead').textContent, gone: document.getElementById('loggone').textContent,
      goneAbove: document.getElementById('gone').offsetParent !== null,
      items: [...items.querySelectorAll('.sent')].map((s) => ({ when: s.querySelector('.sentwhen').textContent, text: s.querySelector('.senttext').textContent,
        failed: s.querySelector('.sentwhen').classList.contains('failed') })),
      scroll: { height: items.scrollHeight, shown: items.clientHeight, line: parseFloat(getComputedStyle(items).lineHeight) || 0, view: window.innerHeight,
        edged: items.classList.contains('scrolls') && getComputedStyle(items).borderTopStyle !== 'none' },
      goneFirst: document.getElementById('loggone').offsetParent !== null && rect(document.getElementById('loggone')).bottom <= rect(document.getElementById('loghead')).top + 0.5,
      boxTop: Math.round(rect(box).top), between: log.offsetParent !== null && rect(q).bottom <= rect(log).top + 0.5 && rect(log).bottom <= rect(box).top + 0.5 };
  });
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

  const answers = () => src('return src.state.answers;');
  let answer = null;

  /* A supervisor's suggested answer, through the core's answerDraft(): it never replaces what the user typed, fills an empty
     box with a line naming the supervisor, and is sent as the user's own answer once they change and send it. */
  const SUGGESTION = 'From main, after the two fixes are merged.';
  const suggest = (text) => call('const core = vscode.extensions.getExtension("xnervwang.agent-tower").exports.agentTower; '
    + 'return core.answerDraft({ sourceId: "codex", sessionId: "asks-new", row: "1", text: arg, from: "Release supervisor" });', text);
  const hintOf = (f) => f.evaluate(() => document.getElementById('suggested').textContent);

  /* A question whose conversation is not running: Send opens the conversation first, here through its row in the session
     list, as this window has its project open, and the answer goes once the conversation can take it. */
  const Q3 = 'Keep the old importer for one more release?';

  /* ── briefs ── */
  const writeBriefed = (at) => writePlan('briefed', { nodes: [{ title: 'Port the importer', state: 'doing', since: iso(at - 300e3) }, { title: 'Write the tests', state: 'todo' }],
    brief: { summary: 'Porting the importer to the new storage API and keeping the old one readable.', summaryAt: iso(at - 120e3),
      status: { doing: 'Porting the batch writer', progress: 'The reader is ported', next: 'Port the writer, then run the tests' }, statusAt: iso(at - 120e3) } });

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

  /* Turns end one after another with the same question in the plan unanswered, as they do for a conversation a timer
     runs. */
  const NPLAN = 'Asks in its plan', QPLAN = 'Run the long benchmark tonight or tomorrow?', QNEWER = 'Keep the old numbers in the report?';

  /* ── the token mode ── */
  const tip = async () => { await clearToasts(); return hoverText(entryLoc('tokenMode')); };
  const tipFor = (mode, on, off) => [`Token mode: ${mode}`, `Adds to the agent's context: ${on.length ? on.join(', ') : 'nothing'}`,
    ...(off.length ? [`Left out: ${off.join(', ')}`] : []), 'Text shown only in VS Code costs no tokens.', 'Click to choose another mode.'].join('\n');
  const tipIs = async (want) => until(async () => { const t = await tip(); await unhover(); return t.replace(/\r/g, '') === want && t; }, 10000, 500);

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
     not fit beside the room the title keeps, about six of its letters or its whole width when shorter; and the room
     left unused at the end of the line, after the title and the marks on it. */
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
    const text = t.querySelector('.sl-title-main') || t, end = t.querySelector('.sl-title-end');
    const words = text === t ? t.scrollWidth : text.scrollWidth + (end ? end.getBoundingClientRect().width : 0);
    const min = Math.max(parseFloat(getComputedStyle(t).minWidth) || 0, Math.min(6 * parseFloat(getComputedStyle(t).fontSize), words));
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
     'needs', 'working', 'completed', 'open', 'closed', 'pinned' or 'scheduled'. slChoices() reads each choice's count and tick while it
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

  /* ── the conversation dependency graph tab ── */
  const DG_TAB = 'Conversation dependencies';
  /* The graph tab's page, once it has drawn a card. */
  const dgFrame = () => until(async () => {
    for (const f of page.frames()) {
      try { if (await f.evaluate(() => !!document.querySelector('#graph .gc-card') && !!document.getElementById('reset'))) return f; } catch (_) { /* not that frame */ }
    }
    return null;
  }, 20000, 300);
  /*
   * What the graph tab draws, in its page's pixels, and what is wrong in it: `cards` each card by key with its title, box
   * and place (here, window, background, none; the box of more conversations, folded, under the key 'others'); `edges` how many lines of each kind; `overlap`
   * pairs of cards that overlap; `textOut` words that run out of their card; `under` lines that pass under a card they do
   * not end at; `countsOn` counts on a line drawn over a card; `fill` the share of the view's width and height the cards
   * take, and whether they all lie in it; `k` how far the graph is zoomed (Fit stops at 1.6); `pop` the open popover's
   * box, its buttons, the cards it covers and whether the view had room for it to cover none; `legendCut`
   * a legend wider than its bar.
   */
  const dgState = (f) => f.evaluate(() => {
    const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
    const meets = (a, b, pad = 0) => a.x < b.x + b.w - pad && b.x < a.x + a.w - pad && a.y < b.y + b.h - pad && b.y < a.y + a.h - pad;
    const inside = (a, b, pad = 1) => a.x >= b.x - pad && a.y >= b.y - pad && a.x + a.w <= b.x + b.w + pad && a.y + a.h <= b.y + b.h + pad;
    const stage = box(document.getElementById('stage'));
    const cards = [...document.querySelectorAll('#graph .gc-card, #graph .gc-chip')].map((g) => {
      const frame = g.querySelector('rect') || g;
      const t = g.querySelector('.gc-title') || g.querySelector('text');
      const at = [...g.classList].find((c) => c.startsWith('gc-at-'));
      return { key: g.dataset.key || 'others', title: t ? t.textContent : '', box: box(frame), place: at ? at.slice(6) : '', g };
    });
    const overlap = [];
    for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) if (meets(cards[i].box, cards[j].box, 1)) overlap.push([cards[i].title, cards[j].title]);
    const textOut = [];
    for (const c of cards) for (const t of c.g.querySelectorAll('text')) if (t.textContent && !inside(box(t), c.box)) textOut.push([c.title, t.textContent]);
    const under = [];
    const lines = [...document.querySelectorAll('#graph g.edges path.gc-edge')];
    for (const p of lines) {
      const m = p.getScreenCTM(), len = p.getTotalLength();
      const hit = new Set();
      for (let i = 3; i < 58; i++) {
        const q = p.getPointAtLength((len * i) / 60), x = m.a * q.x + m.c * q.y + m.e, y = m.b * q.x + m.d * q.y + m.f;
        for (const c of cards) {
          if (c.key === p.dataset.from || c.key === p.dataset.to) continue;
          if (x > c.box.x + 3 && x < c.box.x + c.box.w - 3 && y > c.box.y + 3 && y < c.box.y + c.box.h - 3) hit.add(c.title);
        }
      }
      if (hit.size) under.push([p.dataset.from, p.dataset.to, [...hit]]);
    }
    const countsOn = [];
    for (const l of document.querySelectorAll('#graph g.labels .gc-count')) { const b = box(l); for (const c of cards) if (meets(b, c.box, 1)) countsOn.push([l.textContent, c.title]); }
    const all = cards.map((c) => c.box);
    const u = all.length ? { x: Math.min(...all.map((b) => b.x)), y: Math.min(...all.map((b) => b.y)), r: Math.max(...all.map((b) => b.x + b.w)), b: Math.max(...all.map((b) => b.y + b.h)) } : null;
    const fill = u ? { w: Math.round(((u.r - u.x) / stage.w) * 100) / 100, h: Math.round(((u.b - u.y) / stage.h) * 100) / 100,
      inView: u.x >= stage.x - 1 && u.y >= stage.y - 1 && u.r <= stage.x + stage.w + 1 && u.b <= stage.y + stage.h + 1 } : null;
    const popEl = document.getElementById('pop');
    let pop = null;
    if (popEl && !popEl.hidden) {
      const b = box(popEl), sel = document.querySelector('#graph .gc-card.gc-selected');
      pop = { box: b, title: (popEl.querySelector('.pop-title') || {}).textContent || '', buttons: [...popEl.querySelectorAll('button')].map((x) => x.textContent),
        covers: cards.filter((c) => c.g !== sel && meets(b, c.box, 1)).map((c) => c.title), inView: inside(b, stage, 1),
        /* Whether the view has a place of the popover's size that covers no card at all. */
        room: (() => { for (let y = stage.y + 6; y + b.h <= stage.y + stage.h - 6; y += 12) for (let x = stage.x + 6; x + b.w <= stage.x + stage.w - 6; x += 12) {
          const r = { x, y, w: b.w, h: b.h }; if (!cards.some((c) => meets(r, c.box, 0))) return true; } return false; })(),
        cut: [...popEl.querySelectorAll('.pop-text, .pop-title, button')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent) };
    }
    const kinds = {};
    for (const p of lines) { const k = [...p.classList].find((c) => c !== 'gc-edge' && c.startsWith('gc-')); kinds[k] = (kinds[k] || 0) + 1; }
    const legend = document.getElementById('legend');
    const zoom = /scale\(([\d.]+)\)/.exec((document.getElementById('world') || { getAttribute: () => '' }).getAttribute('transform') || '');
    return { cards: Object.fromEntries(cards.map((c) => [c.key, { title: c.title, box: c.box, place: c.place }])), edges: kinds, overlap, textOut, under, countsOn, fill, pop, k: zoom ? +zoom[1] : 0,
      legendCut: !!legend && legend.scrollWidth > legend.clientWidth + 1, all: document.getElementById('all').checked, manage: document.getElementById('manage').checked };
  });
  /* The problems in a dgState: what a picture of the graph must not show. */
  const dgProblems = (s) => (s ? { overlap: s.overlap, textOut: s.textOut, under: s.under, countsOn: s.countsOn, legendCut: s.legendCut } : { state: 'none' });
  const dgClean = (s) => !!s && !s.overlap.length && !s.textOut.length && !s.under.length && !s.countsOn.length && !s.legendCut;
  /* The centre of a card of the graph in the window's pixels, for the pointer. */
  const dgPoint = async (f, key) => {
    const b = await f.locator(`#graph .gc-card[data-key="${key}"] rect.gc-frame`).first().boundingBox().catch(() => null);
    return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null;
  };
  /* Drags card `key` of the graph by (dx, dy) window pixels with the left button, in `n` moves. */
  const dgDrag = async (f, key, dx, dy, n = 12) => {
    const p = await dgPoint(f, key);
    if (!p) return false;
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + dx, p.y + dy, { steps: n });
    await page.mouse.up();
    await sleep(300);
    return true;
  };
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
    ocTerm: 'OpenCode in a terminal', ocOld: 'Archived long ago', hostq: 'Waits on a question, no tab open' };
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

  let slGroup = '';

  /* What a conversation registered as its own (src/resources.js): Delete... confirms in a QuickPick that ticks many,
     which closing cancels, and which removes what is left ticked once the agent has deleted the conversation. Each of
     `paths` is [path, kind, more], `more` the entry's other fields (a worktree's `repo`). */
  const registerResources = (sourceId, sessionId, paths) => {
    const file = path.join(profile.home, '.agent-tower-chat', 'resources', sourceId, `${sessionId}.json`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ format: 1, resources: paths.map(([p, kind, more]) => {
      const s = fs.lstatSync(p);
      return Object.assign({ path: p, kind, added: new Date().toISOString(), machine: os.hostname(), stat: { dev: s.dev, ino: s.ino } }, more || {});
    }) }));
    return file;
  };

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

  await stepFiles.window('main', stepContext);
  await shut();

  quietChat = false;

  /* ═══ restricted: the helper and the stand-in source in Restricted Mode ═══ */
  writeSettings({ 'security.workspace.trust.enabled': true, 'security.workspace.trust.startupPrompt': 'never' });
  QPLANS();
  await open('restricted', [SOURCE], { trust: true });
  await stepFiles.window('restricted', stepContext);
  await shut();

  /* ═══ cc-earlier: what Claude Code's panel and Claude Code Plus kept, imported by the session list ═══ */
  /* A project folder of its own, so the session list imports its Claude Code conversations afresh, with the chat pages'
     sources registered. Before the window opens, lib/cc-earlier.js writes the conversations' transcripts into the
     window's Claude Code folder, Claude Code Plus's title colours and pins into its global storage folder, and Claude
     Code's archive, the project's groups (one folded) and its unread marks into its global state in VS Code's state
     database; and into the project folder's workspace state, the conversations Agent Plus's list and Claude Code
     Plus's listed as recently closed there. Claude Code Plus itself is not installed; only its files are there. */
  if (stepFiles.wanted('cc-earlier')) {
    const ccEarlier = require('./lib/cc-earlier');
    const CCW = path.join(path.dirname(profile.folder), 'cc-earlier-project');
    const seeded = ccEarlier.seed({ home: profile.home, user: profile.user, folder: CCW });
    writeSettings({ 'security.workspace.trust.enabled': false, 'agentTower.webviewRequestLimit': 'leave' });
    await open('cc-earlier', [], { profile: { ...profile, folder: CCW } });
    /* The names of this block the steps of the window cc-earlier use, over stepContext. */
    const blockContext = { __proto__: stepContext, get ccEarlier() { return ccEarlier; }, get CCW() { return CCW; },
      get seeded() { return seeded; } };
    await stepFiles.window('cc-earlier', blockContext);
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
  if (stepFiles.wanted('codex')) {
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

    /* In the window, the conversation a chat tab's resource names: a Codex tab that waited for its first message keeps
       its resource when the conversation that message started takes it over (chat/src/host/agenttower-source.js heirs).
       The window's own reading is asked for, through the chat pages' test handle (tabConversations: one id for each
       chat tab, in the groups' order, as agenttower-source.js sessionOfUri gives it), rather than read from a copy of
       agenttower-source.js required here: the map of tabs handed over lives in the module the extension loaded, and
       Node keeps a module for each way its path is written. On Windows extensionPath has the drive letter in upper case
       (C:\…) while the extension's own modules were loaded by paths with it in lower case (c:\…), so a require of the
       file by a path built from extensionPath loads a second copy, whose map nothing fills. The expression gives a
       function of a tab's resource; a tab the handle does not name gives the session id its resource names. */
    const TAB_OF = `(() => { const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const h = e && e.exports && e.exports.chat && e.exports.chat.test;
      const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && String(x.input.viewType).endsWith("agentTower.chat.chat"));
      const named = h && typeof h.tabConversations === "function" ? h.tabConversations() : [];
      const by = new Map(named.length === tabs.length ? tabs.map((x, i) => [x.input.uri.toString(), named[i]]) : []);
      return (uri) => by.get(uri.toString()) || String(uri.path || "").replace(/^\\/+/, "").split("/")[0]; })()`;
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

    /* The names of this block the steps of the window codex use, over stepContext. */
    const blockContext = { __proto__: stepContext, get cxRoot() { return cxRoot; }, get CXW() { return CXW; },
      get CX_DEFAULT_MODE() { return CX_DEFAULT_MODE; }, get REPO() { return REPO; },
      get CODEX_HOME() { return CODEX_HOME; }, get wakeups() { return wakeups; },
      get NOTICE_HEAD() { return NOTICE_HEAD; }, get NEW_PAGE() { return NEW_PAGE; }, get NUDGE() { return NUDGE; },
      get REPLIED() { return REPLIED; }, get COLOURED() { return COLOURED; }, get DASHED() { return DASHED; },
      get WORDED() { return WORDED; }, get cxThread() { return cxThread; }, get cxTurn() { return cxTurn; },
      get writeThreads() { return writeThreads; }, get COLOURED_THREAD() { return COLOURED_THREAD; },
      get coloursBy() { return coloursBy; }, get chatTest() { return chatTest; }, get cxConvs() { return cxConvs; },
      get cxSnap() { return cxSnap; }, get cxSend() { return cxSend; }, get cxIdle() { return cxIdle; },
      get cxRequests() { return cxRequests; }, get cxStarts() { return cxStarts; },
      get cxTurnTexts() { return cxTurnTexts; }, get cxPage() { return cxPage; }, get pageText() { return pageText; },
      get logWords() { return logWords; }, get cxType() { return cxType; }, get cxStart() { return cxStart; },
      get cxNotes() { return cxNotes; }, get cxRows() { return cxRows; }, get cxRow() { return cxRow; },
      get cxRowWait() { return cxRowWait; }, get cxRest() { return cxRest; },
      get cxScrollToAside() { return cxScrollToAside; }, get cxRowAtFoot() { return cxRowAtFoot; },
      get dialogPress() { return dialogPress; }, get wakeupFile() { return wakeupFile; },
      get setWakeup() { return setWakeup; }, get dropWakeup() { return dropWakeup; }, get TAB_OF() { return TAB_OF; },
      get cxTabs() { return cxTabs; }, get cxTab() { return cxTab; }, get cxBehind() { return cxBehind; },
      get cxClear() { return cxClear; }, get cxReload() { return cxReload; } };
    await stepFiles.window('codex', blockContext);
  }
  await agentHostWatch.stop();
  if (agentHostCleared) note(`VS Code's notice that its Agent Host failed to start was cleared ${agentHostCleared} time(s)`);
  await shut();
}

module.exports = { run, putBackLimit, LOOK_SETTINGS };
