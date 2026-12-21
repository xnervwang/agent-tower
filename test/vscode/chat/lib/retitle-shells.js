// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation that renames itself by running the work plan plugin's retitle.py from a shell, the window reading the
 * command as that shell reads it, with no such shell on the machine needed; in a window of its own with
 * agentTower.chat.runInBackground on, as by default, for Claude Code (the stand-in claude program) and Codex (the
 * stand-in app-server):
 *
 *   Claude Code, PowerShell   from its PowerShell tool, in the form the plugin's retitle skill teaches for it
 *                             (helper/stand-in-turns/retitle-powershell.js)
 *   Codex, PowerShell         from a command as Codex reports one on Windows: the line of Windows PowerShell's words,
 *                             -Command and the script (test/fake-codex/retitle-lines.js)
 *   Codex, bash               from one as Codex reports it on Linux and macOS: /bin/bash -lc and the script
 *
 * Each runs in a conversation of its own, started in a tab from the New bar of the Conversations list with the
 * hourglass off, since one that renamed itself takes no other rename of its own for a day. Codex's own New Conversation
 * command would open a page whose thread its first message starts, which a message the step sends cannot reach. Once the window has read the command and taken the request, the
 * conversation's tab reads the new title; a picture shows the three tabs, which are then closed. The stand-ins run
 * retitle.py themselves, so on a machine with no Python (python on Windows, python3 elsewhere) each rename is left out,
 * said in a note.
 */
const cp = require('child_process');
const sessionList = require('./session-list');

const CORE_ID = 'xnervwang.agent-tower';
/* Whether this machine has the Python the stand-ins run retitle.py with. */
function havePython() {
  try {
    const r = cp.spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
    return r.status === 0 && /Python 3/.test(`${r.stdout || ''}${r.stderr || ''}`);
  } catch (_) { return false; }
}

const CASES = [
  { label: 'Claude Code', title: 'claude powershell title', how: 'from its PowerShell tool', say: (title) => `[turn:retitle-powershell] ${title}` },
  { label: 'Codex', title: 'codex powershell title', how: 'in Windows PowerShell, as Codex reports it on Windows', say: (title) => `retitle-line powershell ${title}` },
  { label: 'Codex', title: 'codex bash title', how: 'in /bin/bash -lc, as Codex reports it on Linux and macOS', say: (title) => `retitle-line bash ${title}` },
];

/* t: { check, shot, until, sleep, open } */
async function run(t) {
  const { check, shot, until, sleep } = t;
  let w = null;
  try {
    w = await t.open();
    const { page, call, ext } = w;
    await call(`const e = vscode.extensions.getExtension(${JSON.stringify(CORE_ID)}); const f = (vscode.workspace.workspaceFolders || [])[0];
      require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(f.uri.fsPath); return true;`).catch(() => false);
    await page.bringToFront().catch(() => {});
    const h = sessionList.create({ page, call, until, sleep });
    const tabIds = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom).map((x) => x.input.uri.path.split("/")[1]);').catch(() => []);
    const labelOf = (id) => call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg); return t ? t.label : null;', id).catch(() => null);
    const snap = (id) => ext('const s = api.test.snapshot(arg); return s ? { activity: s.activity, lastReplyAt: s.lastReplyAt || 0, title: s.title || "" } : null;', id).catch(() => null);
    /* The New bar's agent and hourglass, as lib/temp-mark.js reads and sets them. */
    const agentNow = () => h.sl.evaluate(() => {
      const b = document.querySelector('.sl-new-agent');
      const m = /start in (.+?)\. Click/.exec((b && (b.getAttribute('aria-label') || b.title)) || '');
      return m ? m[1] : '';
    }).catch(() => '');
    const pickAgent = async (label) => {
      if ((await agentNow()) === label) return true;
      await h.sl.locator('.sl-new-agent').click();
      const agents = await h.menu();
      if (!agents || !agents.includes(label)) { await page.keyboard.press('Escape'); return false; }
      await h.item(label).click();
      return !!await until(async () => ((await agentNow()) === label ? true : null), 5000);
    };
    const glassOff = async () => {
      const pressed = () => h.sl.evaluate(() => { const b = document.querySelector('.sl-new-temp'); return b && !b.disabled ? b.getAttribute('aria-pressed') : null; }).catch(() => null);
      const was = await until(pressed, 15000);
      if (was === 'true') await h.sl.locator('.sl-new-temp').click();
      return !!await until(async () => ((await pressed()) === 'false' ? true : null), 5000);
    };
    /* A conversation of agent `label` started in a new tab from the New bar, in front once its page has loaded, or
       ''. */
    async function fromBar(label) {
      if (!await h.show() || !await pickAgent(label) || !await glassOff()) return '';
      const before = await tabIds();
      const was = await h.frontId().catch(() => '');
      await h.sl.locator('.sl-new-half[data-where="tab"]').click();
      const id = await until(async () => { const f = await h.frontId().catch(() => ''); return f && f !== was && !before.includes(f) ? f : null; }, 30000);
      if (id) await h.loaded(id).catch(() => null);
      return id || '';
    }
    const sendWait = async (id, text, ms) => {
      await ext('return api.test.send(arg[0], arg[1]);', [id, text]).catch(() => null);
      return until(async () => { const s = await snap(id); return s && s.activity === 'stopped' && s.lastReplyAt > 0 ? s : null; }, ms, 200);
    };
    const python = havePython();
    const opened = [];
    for (const C of CASES) {
      const id = await fromBar(C.label);
      check(!!id, `${C.label}: the New bar starts a conversation in a tab`, { id });
      if (!id) continue;
      if (!python) {
        console.log(`  note  retitle-shells: ${C.label}: this machine has no Python to run retitle.py with, so the conversation does not rename itself ${C.how} here`);
      } else {
        const replied = await sendWait(id, C.say(C.title), 40000);
        const label = await until(async () => { const l = await labelOf(id); return typeof l === 'string' && l.includes(C.title) ? l : null; }, 20000, 200) || await labelOf(id);
        const s = await snap(id);
        console.log(`  note  retitle-shells: ${C.label} ${C.how}: ${JSON.stringify({ label, title: s && s.title, replied: !!replied })}`);
        check(typeof label === 'string' && label.includes(C.title),
          `${C.label}: a conversation that runs retitle.py ${C.how} is renamed: its tab reads the new title`, { label, snap: s });
      }
      opened.push(id);
    }
    await h.away();
    await shot('rs1-renamed-tabs', { features: ['retitle-shells'], part: '#workbench\\.parts\\.editor',
      expect: 'The editor area\'s tab bar holds three chat tabs titled "claude powershell title", "codex powershell title" and "codex bash title" (each may be cut short with an ellipsis), the last one in front showing its chat page, whose reply is what retitle.py printed: that the conversation was renamed. On a machine with no Python the tabs keep the titles they were opened with instead.' });
    for (const id of opened) await h.close(id);
  } catch (e) {
    check(false, `the retitle-shells step ran to its end: ${String((e && e.stack) || e).slice(0, 600)}`);
  } finally {
    if (w) await w.close().catch(() => {});
  }
}

module.exports = { run };
