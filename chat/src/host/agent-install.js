// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether each agent's program is on this machine, and what starting a conversation of an agent whose program is not
 * says. An agent's program is there as src/host/new-engine.js programHere() reads it: a channel names one, or its
 * engine's program() finds one. It is looked for the first time the session list draws the agents' icons, by when the
 * list has read their conversations and their engines are made (lookOnce), again when a setting that names a program or
 * picks the agent changes, when the window gets the focus back, when the core asks as a list of the agents for a new
 * conversation opens (chat/index.js), and before each new conversation of that agent the user starts. Nothing watches
 * the folders in between. An engine not loaded at a look, as before the conversation host
 * has said which engines it runs, is looked for at the next change of the host's state, and so is one that could not
 * say where its program is (programHere() null), as while no conversation host answers: none could start, its
 * connection dropped, or it did not answer in time.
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
 * A new conversation of a missing agent that the user starts asks, each time, in a modal dialog: the agent is not
 * installed, the command its makers give to install it (STEPS) and buttons to look again (Installed, Check Again), to
 * copy the command and to open the install page; for OpenCode, where Agent Tower can download it here
 * (src/host/opencode-download.js), that download too. Looking again and finding the program goes on with the new
 * conversation and gives the agent its own icon back; finding none says so in the same dialog and starts nothing. The
 * dialog's words are Simplified Chinese while VS Code runs in it (src/conversations-text.js language), and English
 * otherwise.
 *
 *   createAgentInstall({ vscode, engines, stopped, download, programHere, order, platform, onAsked, log })
 *     look(ids)       Promise, never rejected: looks for the programs of the engines `ids` (all of `order` by default)
 *     lookOnce()      the first look at every agent, unless one has been started; a look at one agent before a new
 *                     conversation does not count
 *     lookAgain()     a look at every agent, once the first has been started
 *     missing(engine) whether the last look found no program for `engine`, and the host is not stopped now
 *     ready(engine)   Promise of whether a conversation of `engine` the user starts may go on: true once its program is
 *                     found, after the dialog when it was not
 *     hostChanged()   the conversation host's state may have changed: the icons follow a stop or a start, and the
 *                     engines not loaded at the last look are looked for
 *     onDidChange(fn) fn() once missing() has changed for any agent
 *   STEPS             each agent's install command for macOS and Linux (`posix`) and for Windows (`win32`), and its
 *                     install page, as its makers' install pages give them: the registry's install of each engine
 *   stepOf(engine, platform)  { command, shell, page }, or null for an agent STEPS has not
 *   wordsOf(lang)     the dialog's words in `lang`, 'en' or 'zh-cn'
 */
const brand = require('../brand');
const newEnginePick = require('./new-engine');
const engineRegistry = require('../../../src/engines/registry');
const { language } = require('../../../src/conversations-text');

/* Each engine's install steps, from its description in the registry (src/engines/registry.js install). */
const STEPS = Object.freeze(Object.fromEntries(engineRegistry.ENGINES.map((d) => [d.id, d.install])));

function stepOf(engine, platform = process.platform) {
  const s = Object.prototype.hasOwnProperty.call(STEPS, engine) ? STEPS[engine] : null;
  if (!s) return null;
  const win = platform === 'win32';
  return { command: win ? s.win32 : s.posix, shell: win && /^irm /.test(s.win32) ? 'powershell' : 'terminal', page: s.page };
}

const TEXT = {
  en: {
    missing: (label) => `${label} is not installed.`,
    still: (label) => `${label} is still not found.`,
    run: (shell) => `Run this in ${shell === 'powershell' ? 'PowerShell' : 'a terminal'} to install it, then choose Installed, Check Again:`,
    orDownload: (product, label) => `Choose Download ${label} to have ${product} download it, or run this in a terminal to install it, then choose Installed, Check Again:`,
    restart: 'If you installed it just now, VS Code may need a restart to find it.',
    check: 'Installed, Check Again',
    copy: 'Copy Install Command',
    page: 'Open Install Page',
    download: (label) => `Download ${label}`,
  },
  'zh-cn': {
    missing: (label) => `${label} 没有安装。`,
    still: (label) => `还是没找到 ${label}。`,
    run: (shell) => `在${shell === 'powershell' ? ' PowerShell ' : '终端'}里运行下面这条命令安装，装好后点「装好了，重新检测」：`,
    orDownload: (product, label) => `可以点「下载 ${label}」让 ${product} 下载，或者在终端里运行下面这条命令安装，装好后点「装好了，重新检测」：`,
    restart: '如果刚装好，可能要重启 VS Code 才能找到它。',
    check: '装好了，重新检测',
    copy: '复制安装命令',
    page: '打开安装页',
    download: (label) => `下载 ${label}`,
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
 */
function createAgentInstall({ vscode, engines = () => [], stopped = () => false, download = null, programHere = newEnginePick.programHere,
  order = newEnginePick.ORDER, platform = process.platform, onAsked = () => {}, log = () => {} } = {}) {
  /* By engine id: true when the last look found its program, false when it found none. */
  const found = new Map();
  const listeners = new Set();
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
  /* The dialog until the program is found (true) or the user gives up (false); `again` once a look has found none. */
  async function ask(engine) {
    const label = engineRegistry.labelOf(engine) || engine;
    const step = stepOf(engine, platform);
    if (!step) return false;
    const t = wordsOf(lang());
    const downloads = engine === 'opencode' && !!download && (() => { try { return download.available() === true; } catch (_) { return false; } })();
    let again = false;
    for (;;) {
      const lead = downloads && !again ? t.orDownload(brand.displayName, label) : t.run(step.shell);
      const detail = [...(again ? [t.restart] : []), lead, '', step.command].join('\n');
      const buttons = [...(downloads ? [t.download(label)] : []), t.check, t.copy, t.page];
      let pick;
      try { pick = await vscode.window.showWarningMessage(again ? t.still(label) : t.missing(label), { modal: true, detail }, ...buttons); } catch (_) { pick = undefined; }
      if (pick === t.check) {
        await look([engine]);
        if (!missing(engine)) return true;
        again = true;
        continue;
      }
      if (downloads && pick === t.download(label)) {
        let got = false;
        try { got = (await download.run()) === true; } catch (e) { log(`downloading ${label} failed: ${(e && e.message) || e}`); }
        if (!got) return false;
        await look([engine]);
        return !missing(engine);
      }
      if (pick === t.copy) {
        try { await vscode.env.clipboard.writeText(step.command); } catch (_) { /* nothing copied */ }
      } else if (pick === t.page) {
        try { await vscode.env.openExternal(vscode.Uri.parse(step.page)); } catch (_) { /* not opened */ }
      }
      return false;
    }
  }

  async function ready(engine) {
    if (!order.includes(engine)) return true;
    await look([engine]);
    if (!missing(engine)) return true;
    try { onAsked(engine); } catch (_) { /* nothing more to note */ }
    return ask(engine);
  }

  return {
    look,
    lookOnce() { if (!all) look(); },
    lookAgain() { if (started) look(); },
    missing,
    ready,
    hostChanged,
    onDidChange(fn) { listeners.add(fn); return { dispose: () => { listeners.delete(fn); } }; },
    dispose() { listeners.clear(); },
  };
}

module.exports = { createAgentInstall, STEPS, stepOf, wordsOf };
