// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether each agent's program is on this machine, and installing one that is not. An agent's program is there as
 * src/host/new-engine.js programHere() reads it: a channel names one, or its engine's program() finds one. It is looked
 * for the first time the session list draws the agents' icons, by when the list has read their conversations and their
 * engines are made (lookOnce), again when a setting that names a program or picks the agent changes, when the window
 * gets the focus back, when the core asks as a list of the agents for a new conversation opens (chat/index.js), and
 * before each new conversation of that agent the user starts. Nothing watches the folders in between. An engine not
 * loaded at a look, as before the conversation host has said which engines it runs, is looked for at the next change of
 * the host's state, and so is one that could not say where its program is (programHere() null), as while no
 * conversation host answers: none could start, its connection dropped, or it did not answer in time.
 *
 * An agent is missing once a look found no program for it, and the New bar's agent button draws its grey icon
 * (src/host/logo.js MISSING) while it is; the lists of agents for a new conversation leave it out then
 * (src/session-list.js newListOf). Not while the user has the conversation host stopped: the engines are
 * there, and until a host runs none can say where its program is, so a look then finds nothing for every agent. A look
 * then changes nothing, and the next change of the host's state looks again. An engine that did not load is not missing
 * either: nothing is known of its program. A look at an engine that could not say changes nothing for it: what the last
 * look that had an answer found stays, and a new conversation of an agent no answer has said is missing goes on, to say
 * what keeps the conversation host from starting it rather than that the agent is not installed.
 *
 * offer(engine, { then }) is what every place that finds an agent not installed does (a new conversation of it, a tab
 * that could not open its conversation, a turn that could not start its program, the list's row over its
 * conversations, a notice, Install an Agent): it asks, each time, in a modal dialog: the agent is not installed, the
 * command its makers give to install it (STEPS), and buttons to install it (Install <name>), to look again (Installed,
 * Check Again), to copy the command and to open the section of Agent Tower's guide that says how to install it by hand
 * (How to Install, docs/install-agents.md). For OpenCode, where Agent Tower downloads the build it was tested with
 * (src/host/opencode-download.js), the first button is that download, and none where no build is published for the
 * machine. Install <name> runs the command in a terminal of this window (src/host/install-terminal.js), and once it ends
 * the program is looked for again: found, the agent goes on; an install command that ended with an exit code other than
 * 0 is said, with its exit code, the terminal its output is in and the steps to install it by hand; one that ended well
 * or whose end is not known, with the program still not found, says so, that VS Code may need a restart to find a
 * program just installed, and How to Install opens the guide's section on what to do when Agent Tower still cannot find
 * it. The dialog's words are Simplified or Traditional Chinese while VS Code runs in one of them
 * (src/conversations-text.js language), and English otherwise.
 *
 * Once the program is found, what was asked for goes on (`then`: the new conversation, the tabs opened again), or, when
 * nothing was, a new conversation of the agent opens (deps.openNew); and what the agent still needs before it works is
 * started (the registry's install.setup): Antigravity signs in first, its conversations starting only signed in
 * (deps.setup, which resolves once the sign-in is over); OpenCode connects a model provider afterwards where it has
 * none; Claude Code and Codex sign in on their conversation's own page.
 *
 *   createAgentInstall({ vscode, engines, stopped, download, programHere, order, platform, onAsked, runInstall, setup,
 *     openNew, log })
 *     look(ids)       Promise, never rejected: looks for the programs of the engines `ids` (all of `order` by default)
 *     lookOnce()      the first look at every agent, unless one has been started; a look at one agent before a new
 *                     conversation does not count
 *     lookAgain()     a look at every agent, once the first has been started
 *     missing(engine) whether the last look found no program for `engine`, and the host is not stopped now
 *     known(engine)   'found', 'missing' or 'unknown' (not looked for, not loaded, could not say, the host stopped)
 *     offer(engine, { then })  Promise of whether the agent's program is there once the dialog is done: true at once
 *                     when it is found (after `then`), false when the user gave up
 *     ready(engine)   Promise of whether a conversation of `engine` the user starts may go on: offer() with nothing
 *                     to do after but what the caller does
 *     choose()        Install an Agent: a pick of the agents, each saying whether it is installed, a missing one with
 *                     an Install button, which offer()s it
 *     tell(engine, text, { then })  an error notification `text` with Install <name>, which offer()s it, with `then`
 *     hostChanged()   the conversation host's state may have changed: the icons follow a stop or a start, and the
 *                     engines not loaded at the last look are looked for
 *     onDidChange(fn) fn() once missing() has changed for any agent
 *     onDidInstall(fn) fn(engine) once offer() found the program of an agent that was missing
 *   STEPS             each agent's install steps, the registry's install of each engine
 *   stepOf(engine, platform)  { command, shell, page, name, doc, setup }, or null for an agent STEPS has not
 *   docOf(engine)     the address of the guide's section on installing `engine`; STILL_DOC the one on a program not found
 *   wordsOf(lang)     the dialog's words in `lang`, 'en', 'zh-cn' or 'zh-tw'
 */
const brand = require('../brand');
const newEnginePick = require('./new-engine');
const engineRegistry = require('../../../src/engines/registry');
const { language } = require('../../../src/conversations-text');
const { createInstallTerminal } = require('./install-terminal');
const noticeTime = require('../../../src/notice-time');

/* Each engine's install steps, from its description in the registry (src/engines/registry.js install). */
const STEPS = Object.freeze(Object.fromEntries(engineRegistry.ENGINES.map((d) => [d.id, d.install])));
/* Agent Tower's guide to installing the agents by hand, a section for each, and its section for a program installed
   but not found. */
const GUIDE = 'https://github.com/xnervwang/agent-tower/blob/main/docs/install-agents.md';
const STILL_DOC = `${GUIDE}#if-agent-tower-still-cant-find-it`;
const SIGN_IN = 'agentTower.chat.signIn';
const CONNECT = 'agentTower.chat.connectProvider';

function stepOf(engine, platform = process.platform) {
  const s = Object.prototype.hasOwnProperty.call(STEPS, engine) ? STEPS[engine] : null;
  if (!s) return null;
  const win = platform === 'win32';
  return { command: win ? s.win32 : s.posix, shell: win && /^irm /.test(s.win32) ? 'powershell' : 'terminal', page: s.page, name: s.name, doc: s.doc, setup: s.setup };
}
const docOf = (engine) => (Object.prototype.hasOwnProperty.call(STEPS, engine) ? `${GUIDE}#${STEPS[engine].doc}` : GUIDE);

const TEXT = {
  en: {
    missing: (label) => `${label} is not installed.`,
    still: (label) => `${label} is still not found.`,
    failed: (code) => `The install command did not finish (exit code ${code}).`,
    output: (name) => `Its output is in the Install ${name} terminal.`,
    /* What to do, the command under it, then how to go on: the buttons are named in quotes, as one has a comma in it. */
    runHere: (name, shell) => `Choose "Install ${name}" to run this command in ${shell === 'powershell' ? 'PowerShell' : 'a terminal'} here:`,
    hereThen: 'Or run it yourself, then choose "Installed, Check Again".',
    run: (shell) => `Run this command in ${shell === 'powershell' ? 'PowerShell' : 'a terminal'} to install it:`,
    orDownload: (product, label) => `Choose "Download ${label}" to have ${product} download it, or run this command in a terminal to install it:`,
    then: 'Then choose "Installed, Check Again".',
    extension: (label, id) => `Or install its VS Code extension (${id}), which comes with ${label}.`,
    restart: 'If you installed it just now, VS Code may need a restart to find it.',
    install: (name) => `Install ${name}`,
    check: 'Installed, Check Again',
    copy: 'Copy Install Command',
    how: 'How to Install',
    download: (label) => `Download ${label}`,
    installed: (label) => `${label} is installed.`,
    installing: (name) => `Installing ${name} in the Install ${name} terminal…`,
    pickTitle: 'Install an Agent',
    pickHint: 'Choose an agent to install',
    found: 'Installed',
    absent: 'Not installed',
    unknown: "Agent Tower can't tell now",
  },
  'zh-cn': {
    missing: (label) => `${label} 没有安装。`,
    still: (label) => `还是没找到 ${label}。`,
    failed: (code) => `安装命令没有完成（退出码 ${code}）。`,
    output: (name) => `输出在「Install ${name}」终端里。`,
    runHere: (name, shell) => `点「安装 ${name}」在这里的${shell === 'powershell' ? ' PowerShell ' : '终端'}里运行下面这条命令：`,
    hereThen: '或者自己运行，装好后点「装好了，重新检测」。',
    run: (shell) => `在${shell === 'powershell' ? ' PowerShell ' : '终端'}里运行下面这条命令安装：`,
    orDownload: (product, label) => `可以点「下载 ${label}」让 ${product} 下载，或者在终端里运行下面这条命令安装：`,
    then: '装好后点「装好了，重新检测」。',
    extension: (label, id) => `也可以装它的 VS Code 扩展（${id}），扩展自带 ${label}。`,
    restart: '如果刚装好，可能要重启 VS Code 才能找到它。',
    install: (name) => `安装 ${name}`,
    check: '装好了，重新检测',
    copy: '复制安装命令',
    how: '怎么安装',
    download: (label) => `下载 ${label}`,
    installed: (label) => `${label} 已经装好了。`,
    installing: (name) => `正在「Install ${name}」终端里安装 ${name}…`,
    pickTitle: '安装 Agent',
    pickHint: '选择要安装的 agent',
    found: '已安装',
    absent: '没有安装',
    unknown: '现在无法判断',
  },
  'zh-tw': {
    missing: (label) => `${label} 沒有安裝。`,
    still: (label) => `還是沒找到 ${label}。`,
    failed: (code) => `安裝命令沒有完成（結束代碼 ${code}）。`,
    output: (name) => `輸出在「Install ${name}」終端機裡。`,
    runHere: (name, shell) => `點「安裝 ${name}」在這裡的${shell === 'powershell' ? ' PowerShell ' : '終端機'}裡執行下面這條命令：`,
    hereThen: '或者自己執行，裝好後點「裝好了，重新偵測」。',
    run: (shell) => `在${shell === 'powershell' ? ' PowerShell ' : '終端機'}裡執行下面這條命令安裝：`,
    orDownload: (product, label) => `可以點「下載 ${label}」讓 ${product} 下載，或者在終端機裡執行下面這條命令安裝：`,
    then: '裝好後點「裝好了，重新偵測」。',
    extension: (label, id) => `也可以裝它的 VS Code 擴充功能（${id}），擴充功能內建 ${label}。`,
    restart: '如果剛裝好，可能要重新啟動 VS Code 才能找到它。',
    install: (name) => `安裝 ${name}`,
    check: '裝好了，重新偵測',
    copy: '複製安裝命令',
    how: '怎麼安裝',
    download: (label) => `下載 ${label}`,
    installed: (label) => `${label} 已經裝好了。`,
    installing: (name) => `正在「Install ${name}」終端機裡安裝 ${name}…`,
    pickTitle: '安裝 Agent',
    pickHint: '選擇要安裝的 agent',
    found: '已安裝',
    absent: '沒有安裝',
    unknown: '現在無法判斷',
  },
};
const wordsOf = (lang) => TEXT[lang] || TEXT.en;

/*
 * deps:
 *   vscode
 *   engines()       the loaded engines, as backend.engines() gives them
 *   stopped()       whether the user has the conversation host stopped
 *   download        optional, for OpenCode: { available(), run() }, src/host/opencode-download.js's; run() resolves to
 *                   whether it was downloaded
 *   onAsked(engine) optional: a conversation of `engine` was asked for while it is missing
 *   runInstall({ engine, name, command, shell, found, title })  optional: runs the install command, resolving { how, code }
 *                   as src/host/install-terminal.js run() does; that module's terminal by default
 *   setup(engine, command)  optional: runs install.setup's command for `engine` (Sign In to an Agent, Connect a Model
 *                   Provider), resolving once it is over; the command itself by default
 *   openNew(engine) optional: a new conversation of `engine`, for an install nothing else was asked for with
 */
function createAgentInstall({ vscode, engines = () => [], stopped = () => false, download = null, programHere = newEnginePick.programHere,
  order = newEnginePick.ORDER, platform = process.platform, onAsked = () => {}, runInstall = null, setup = null, openNew = null, log = () => {} } = {}) {
  /* By engine id: true when the last look found its program, false when it found none. */
  const found = new Map();
  const listeners = new Set();
  /* The agents a dialog is open for, and who hears that one of them was installed (onDidInstall). */
  const installed = new Set();
  const installListeners = new Set();
  /* Whether a look was left undone because the host was stopped, and whether it was stopped at the last change; the
     engines whose last look learnt nothing of their program, as they had not loaded or could not say; whether any look
     has started, and one at every agent. */
  let skipped = false;
  const unloaded = new Set();
  let started = false;
  let all = false;
  const isStopped = () => { try { return stopped() === true; } catch (_) { return false; } };
  let wasStopped = isStopped();
  /* Each look reads the channels and asks for the program anew, and does not wait on one already under way: that one
     may have read the channels before a setting named a program, or asked before the program was installed, and in
     the conversation host its answer waits for a host that is still starting. What decides is the newest look started
     that has answered (`kept`, by engine id, holds the number of the one `found` has), so an earlier look that
     answers later changes nothing. */
  let looks = 0;
  const kept = new Map();

  const missing = (engine) => found.get(engine) === false && !isStopped();
  const known = (engine) => (isStopped() || !found.has(engine) ? 'unknown' : found.get(engine) ? 'found' : 'missing');
  const shown = () => order.filter(missing).join(',');
  let seen = shown();
  const changed = () => {
    const now = shown();
    if (now === seen) return;
    seen = now;
    for (const fn of [...listeners]) { try { fn(); } catch (_) { /* the other listeners still run */ } }
  };

  const lookOne = async (id) => {
    const n = ++looks;
    const newest = () => (kept.get(id) || 0) < n;
    let list = [];
    try { list = engines() || []; } catch (_) { list = []; }
    const engine = (Array.isArray(list) ? list : []).find((e) => e && e.id === id);
    if (!engine) { kept.set(id, n); found.delete(id); unloaded.add(id); return; }
    unloaded.delete(id);
    let here = null;
    try { const r = await programHere(engine); here = r === true || r === false ? r : null; } catch (_) { here = null; }
    /* The host was stopped while it looked: what it found says nothing. */
    if (isStopped()) { skipped = true; return; }
    if (!newest()) return;
    /* The engine could not say: what an earlier answer found stays. */
    if (here === null) { unloaded.add(id); return; }
    kept.set(id, n);
    found.set(id, here);
  };

  async function look(ids = order) {
    started = true;
    if (order.every((id) => (Array.isArray(ids) ? ids : [ids]).includes(id))) all = true;
    if (isStopped()) { skipped = true; changed(); return; }
    skipped = false;
    try { await Promise.all((Array.isArray(ids) ? ids : [ids]).filter((id) => order.includes(id)).map(lookOne)); } catch (e) { log(`looking for the agents' programs failed: ${(e && e.message) || e}`); }
    changed();
  }

  function hostChanged() {
    const now = isStopped();
    if (now !== wasStopped) { wasStopped = now; changed(); }
    if (now || !started) return;
    if (skipped) look();
    else if (unloaded.size) look([...unloaded]);
  }

  const lang = () => language(vscode.env && vscode.env.language);
  const terminal = runInstall ? null : createInstallTerminal({ vscode, platform, log });
  const install = (o) => {
    try { return Promise.resolve(runInstall ? runInstall(o) : terminal.run(o)).catch((e) => { log(`installing ${o.name} failed: ${(e && e.message) || e}`); return { how: 'closed', code: null }; }); } catch (e) { return Promise.resolve({ how: 'closed', code: null }); }
  };
  const openUrl = async (url) => { try { await vscode.env.openExternal(vscode.Uri.parse(url)); } catch (_) { /* not opened */ } };
  const runSetup = async (engine, command) => {
    try {
      if (setup) await setup(engine, command);
      else await vscode.commands.executeCommand(command, engine);
    } catch (e) { log(`after installing ${engineRegistry.labelOf(engine) || engine}: ${command}: ${(e && e.message) || e}`); }
  };

  /* What follows a program found by the dialog: install.setup's sign-in, what was asked for or a new conversation,
     then install.setup's provider. */
  async function goOn(engine, then) {
    if (installed.has(engine)) {
      installed.delete(engine);
      for (const fn of [...installListeners]) { try { fn(engine); } catch (_) { /* the other listeners still run */ } }
    }
    const s = STEPS[engine] ? STEPS[engine].setup : 'page';
    if (s === SIGN_IN) await runSetup(engine, s);
    try {
      if (typeof then === 'function') await then();
      else if (openNew) await openNew(engine);
    } catch (e) { log(`after installing ${engineRegistry.labelOf(engine) || engine}: ${(e && e.message) || e}`); }
    if (s === CONNECT) await runSetup(engine, s);
    return true;
  }

  /* The dialog until the program is found (true) or the user gives up (false). `after` is what the dialog follows:
     '' a look that found none, 'check' Installed, Check Again that found none, 'ran' the install command, which ended
     with exit code `code`. */
  async function ask(engine, then) {
    const label = engineRegistry.labelOf(engine) || engine;
    const step = stepOf(engine, platform);
    if (!step) return false;
    const t = wordsOf(lang());
    const downloads = engine === 'opencode' && !!download && (() => { try { return download.available() === true; } catch (_) { return false; } })();
    /* OpenCode installs with Agent Tower's download alone: its install script is only shown. */
    const installs = engine !== 'opencode';
    const extensionId = (engineRegistry.byId(engine) || {}).officialExtension || '';
    const byHand = [t.run(step.shell), '', step.command, '', t.then, ...(extensionId ? ['', t.extension(label, extensionId)] : [])];
    let after = '';
    let code = null;
    for (;;) {
      const failed = after === 'ran' && Number.isInteger(code) && code !== 0;
      const still = after === 'check' || (after === 'ran' && !failed);
      const offers = after !== 'ran';
      let title, detail;
      if (failed) {
        title = t.failed(code);
        detail = [t.output(step.name), '', ...byHand].join('\n');
      } else if (still) {
        title = t.still(label);
        detail = [t.restart, ...(after === 'ran' ? byHand : [t.run(step.shell), '', step.command, '', t.then])].join('\n');
      } else {
        title = t.missing(label);
        const lead = downloads ? t.orDownload(brand.displayName, label) : installs ? t.runHere(step.name, step.shell) : t.run(step.shell);
        detail = [lead, '', step.command, '', installs && !downloads ? t.hereThen : t.then].join('\n');
      }
      const first = offers && downloads ? [t.download(label)] : offers && installs ? [t.install(step.name)] : [];
      const buttons = [...first, t.check, t.copy, t.how];
      let pick;
      try { pick = await vscode.window.showWarningMessage(title, { modal: true, detail }, ...buttons); } catch (_) { pick = undefined; }
      if (pick === t.check) {
        await look([engine]);
        if (!missing(engine)) return goOn(engine, then);
        after = 'check';
        continue;
      }
      if (offers && installs && pick === t.install(step.name)) {
        const r = await install({ engine, name: step.name, command: step.command, shell: step.shell, title: t.installing(step.name),
          found: async () => { await look([engine]); return found.get(engine) === true; } });
        if (r && r.how === 'stopped') return false;
        await look([engine]);
        if (!missing(engine)) return goOn(engine, then);
        after = 'ran';
        code = r && r.how === 'ended' && Number.isInteger(r.code) ? r.code : null;
        continue;
      }
      if (offers && downloads && pick === t.download(label)) {
        let got = false;
        try { got = (await download.run()) === true; } catch (e) { log(`downloading ${label} failed: ${(e && e.message) || e}`); }
        if (!got) return false;
        await look([engine]);
        if (!missing(engine)) return goOn(engine, then);
        after = 'check';
        continue;
      }
      if (pick === t.copy) {
        try { await vscode.env.clipboard.writeText(step.command); } catch (_) { /* nothing copied */ }
      } else if (pick === t.how) {
        await openUrl(still ? STILL_DOC : docOf(engine));
      }
      return false;
    }
  }

  async function offer(engine, { then } = {}) {
    if (!order.includes(engine)) return true;
    await look([engine]);
    if (!missing(engine)) {
      if (typeof then === 'function') await then();
      return true;
    }
    try { onAsked(engine); } catch (_) { /* nothing more to note */ }
    installed.add(engine);
    const ok = await ask(engine, then);
    if (!ok) installed.delete(engine);
    return ok;
  }

  const ready = (engine) => offer(engine, { then: () => {} });

  /* Install an Agent: each agent with whether it is installed, looked for as the pick opens. */
  async function choose() {
    const t = wordsOf(lang());
    const itemOf = (id) => {
      const step = stepOf(id, platform);
      const state = known(id);
      const button = state === 'missing' && vscode.ThemeIcon ? [{ iconPath: new vscode.ThemeIcon('desktop-download'), tooltip: t.install(step.name) }] : [];
      return { label: engineRegistry.labelOf(id), description: state === 'found' ? t.found : state === 'missing' ? t.absent : t.unknown, engine: id, buttons: button };
    };
    const pickOne = async (id) => {
      if (known(id) === 'found') { Promise.resolve(noticeTime.info(vscode, t.installed(engineRegistry.labelOf(id)))).catch(() => {}); return true; }
      return offer(id);
    };
    if (typeof vscode.window.createQuickPick !== 'function') {
      await look();
      const p = await vscode.window.showQuickPick(order.map(itemOf), { title: t.pickTitle, placeHolder: t.pickHint });
      return p ? pickOne(p.engine) : false;
    }
    const qp = vscode.window.createQuickPick();
    qp.title = t.pickTitle;
    qp.placeholder = t.pickHint;
    qp.items = order.map(itemOf);
    qp.busy = true;
    const chosen = new Promise((resolve) => {
      const take = (item) => { if (!item) return; resolve(item.engine); qp.hide(); };
      qp.onDidAccept(() => take(qp.selectedItems[0] || qp.activeItems[0]));
      if (typeof qp.onDidTriggerItemButton === 'function') qp.onDidTriggerItemButton((e) => take(e && e.item));
      qp.onDidHide(() => resolve(''));
    });
    qp.show();
    look().then(() => { qp.items = order.map(itemOf); qp.busy = false; }, () => { qp.busy = false; });
    const id = await chosen;
    try { qp.dispose(); } catch (_) { /* gone */ }
    return id ? pickOne(id) : false;
  }

  function tell(engine, text, { then } = {}) {
    const step = stepOf(engine, platform);
    if (!step || !order.includes(engine)) return Promise.resolve(false);
    const t = wordsOf(lang());
    return Promise.resolve(noticeTime.error(vscode, String(text), t.install(step.name)))
      .then((pick) => (pick === t.install(step.name) ? offer(engine, typeof then === 'function' ? { then } : {}) : false), () => false);
  }

  return {
    look,
    lookOnce() { if (!all) look(); },
    lookAgain() { if (started) look(); },
    missing,
    known,
    offer,
    ready,
    choose,
    tell,
    hostChanged,
    onDidChange(fn) { listeners.add(fn); return { dispose: () => { listeners.delete(fn); } }; },
    onDidInstall(fn) { installListeners.add(fn); return { dispose: () => { installListeners.delete(fn); } }; },
    dispose() { listeners.clear(); installListeners.clear(); },
  };
}

module.exports = { createAgentInstall, STEPS, stepOf, docOf, wordsOf, GUIDE, STILL_DOC };
