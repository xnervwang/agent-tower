// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step install-agent of test/vscode/chat/run.js: an agent that is not installed, installed from Agent Tower's dialog
 * (chat/src/host/agent-install.js), in a window of its own (run.js ownWindow) whose PATH starts with a folder of
 * stand-ins for the tools the makers' install commands start, so that none of their commands downloads anything:
 *   - on Linux and macOS a stand-in curl, which for the address of OpenAI's install script prints a script that puts a
 *     stand-in codex in ~/.local/bin, where that script puts codex (a launcher of test/fake-codex-app-server.js that
 *     logs what it is asked), and for Antigravity's a script that fails with exit code 3;
 *   - on Windows a stand-in powershell.cmd, which Codex's install command starts, that fails with exit code 3: OpenAI's
 *     own script there installs a codex.exe, which no stand-in here is.
 *
 * IA1 (not on Windows). New Codex Conversation in a Tab, with no codex where Agent Tower looks: the dialog says Codex is
 *   not installed and offers Install Codex first; Install Codex runs the command in the Install Codex terminal, and once
 *   the command ends the codex it put in ~/.local/bin is found, without a restart, and the new conversation opens on it.
 * IA4 (not on Windows), after IA1. The conversation's first message starts its thread on the installed stand-in; then
 *   the codex in ~/.local/bin goes and its app-server is ended, so the next message's turn cannot start codex: its error
 *   says Codex is not installed, with Install Codex under it. That Install runs the install command again, and once codex
 *   is found the message is sent again, once, and the page says "Installed. Sent your last message again."
 * IA2. Agent Tower: Install an Agent: the four agents, each saying whether it is installed; Antigravity not.
 * IA3. Install for an agent whose command fails (Antigravity on Linux and macOS, Codex on Windows): the dialog says the
 *   install command did not finish, with its exit code, the terminal its output is in and the steps by hand. On
 *   Windows the Codex channel then names the stand-in app-server, and Installed, Check Again goes on with the new
 *   conversation. A shell that reports no shell integration never says how a command ended: then the dialog after the
 *   terminal is closed says the agent is still not found, which is said in a note.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { helpers } = require('./window');

const NAME = 'install-agent';
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const WIN = process.platform === 'win32';
const EDITOR = '#workbench\\.parts\\.editor';

/* The stand-ins in folder `dir`; `log` is where the stand-in codex logs what it is asked. */
function standIns(dir, log) {
  fs.mkdirSync(dir, { recursive: true });
  if (WIN) {
    fs.writeFileSync(path.join(dir, 'powershell.cmd'), '@echo off\r\necho stand-in: the download failed 1>&2\r\nexit /b 3\r\n');
    return;
  }
  const codexScript = path.join(dir, 'codex-install.sh');
  fs.writeFileSync(codexScript, [
    'set -e',
    'mkdir -p "$HOME/.local/bin"',
    `printf '#!/bin/sh\\nFAKE_CODEX_LOG=%s exec %s %s "$@"\\n' '${log}' '${process.execPath}' '${FAKE_CODEX}' > "$HOME/.local/bin/codex"`,
    'chmod +x "$HOME/.local/bin/codex"',
    'echo "stand-in: codex is in $HOME/.local/bin"',
    '',
  ].join('\n'));
  const curl = path.join(dir, 'curl');
  fs.writeFileSync(curl, [
    '#!/bin/sh',
    'url=""',
    'for a in "$@"; do case "$a" in http*) url="$a";; esac; done',
    'case "$url" in',
    `  https://chatgpt.com/codex/install.sh) cat '${codexScript}' ;;`,
    "  https://antigravity.google/cli/install.sh) printf 'echo \"stand-in: the download failed\" >&2\\nexit 3\\n' ;;",
    '  *) echo "stand-in curl: nothing for $url" >&2; exit 22 ;;',
    'esac',
    '',
  ].join('\n'));
  fs.chmodSync(curl, 0o755);
}

/* On macOS a terminal's shell is a login shell, and /etc/zprofile (/etc/profile for bash) runs path_helper, which puts
   the folders of /etc/paths ahead of the PATH it was given: the system's curl then comes before the stand-in. The
   window's own `home` gets a .zprofile and a .bash_profile, read after those, that put folder `dir` first again; with
   no ZDOTDIR in `env`, zsh reads its .zprofile from that home. */
function loginFirst(home, dir, env) {
  delete env.ZDOTDIR;
  fs.mkdirSync(home, { recursive: true });
  const line = `export PATH='${dir}':"$PATH"\n`;
  for (const f of ['.zprofile', '.bash_profile']) fs.writeFileSync(path.join(home, f), line);
}

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root, OUT }) */
async function run(t) {
  const { check, shot, until, sleep, ownWindow, root } = t;
  const tools = path.join(root, `${NAME}-tools`);
  const log = path.join(root, `${NAME}-codex.jsonl`);
  standIns(tools, log);
  const prof = ownWindow(NAME, {});
  const key = Object.keys(prof.env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  prof.env[key] = `${tools}${path.delimiter}${prof.env[key] || ''}`;
  if (process.platform === 'darwin') loginFirst(prof.env.HOME || prof.home, tools, prof.env);
  let w = null;
  try {
    w = await prof.start();
    const { exec, setting } = helpers(w.call);
    /* The dialog in front, its words and buttons; a click on one of its buttons. */
    const dialog = () => w.page.evaluate(() => {
      const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent);
      return b ? { text: b.innerText, buttons: [...b.querySelectorAll('.monaco-button')].map((x) => x.textContent.trim()).filter(Boolean) } : null;
    }).catch(() => null);
    const press = (label) => w.page.locator('.monaco-dialog-box .monaco-button', { hasText: label }).first().click().catch(() => {});
    /* Whether dialog `d` has each of `labels` among its buttons: VS Code orders them by the system, the first given last
       on Linux, and adds Cancel. */
    const offers = (d, labels) => !!d && labels.every((l) => d.buttons.includes(l));
    const dialogSaying = (re, ms = 30000) => until(async () => { const d = await dialog(); return d && re.test(d.text) ? d : null; }, ms, 250);
    const chatTabs = () => w.call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat").map((x) => x.input.uri.path.split("/")[1]);').catch(() => []);
    const terminals = () => w.call('return vscode.window.terminals.map((x) => x.name);').catch(() => []);
    const installed = path.join(prof.home, '.local', 'bin', 'codex');
    /* The Codex page in front, and the lines of the stand-in's log. */
    const codexPage = () => until(async () => {
      for (const f of w.page.frames()) {
        try { if (await f.evaluate(() => document.body.dataset.agent === 'Codex' && !!document.getElementById('input') && document.visibilityState === 'visible')) return f; } catch (_) { /* not ready */ }
      }
      return null;
    }, 30000, 300);
    const logged = () => { try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return null; } }).filter(Boolean); } catch (_) { return []; } };
    const turnsWith = (words) => logged().filter((m) => m.method === 'turn/start' && JSON.stringify(m.params || {}).includes(words)).length;
    const typeInto = async (f, words) => { await f.fill('#input', words); await f.press('#input', 'Enter'); };
    /* IA4: a turn whose codex went, installed again from Install under its error, and its message sent again. */
    async function turnResend() {
      const FIRST = 'Say hello.', AGAIN = 'Say hello again.';
      let f = await codexPage();
      if (!check(!!f, `${NAME}: the new Codex conversation's page is in front`, null)) return;
      await typeInto(f, FIRST);
      const began = await until(() => (turnsWith(FIRST) ? true : null), 60000, 500);
      if (!check(!!began, `${NAME}: its first message starts a turn on the installed codex`, logged().map((m) => m.method).slice(-10))) return;
      await sleep(3000);
      fs.renameSync(installed, path.join(tools, 'codex-gone'));
      const fakes = cp.spawnSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8' }).stdout.split('\n')
        .filter((l) => l.includes(FAKE_CODEX)).map((l) => Number(l.trim().split(/\s+/)[0])).filter((n) => n > 0 && n !== process.pid);
      for (const pid of fakes) { try { process.kill(pid, 'SIGKILL'); } catch (_) { /* gone */ } }
      console.log(`  note  ${NAME}: codex removed from ~/.local/bin and ${fakes.length} stand-in app-server process(es) ended`);
      await sleep(3000);
      f = await codexPage();
      await typeInto(f, AGAIN);
      const button = await until(async () => {
        for (const x of w.page.frames()) {
          try { const b = await x.evaluate(() => { const e = [...document.querySelectorAll('.error-install')].find((n) => n.offsetParent); return e ? e.textContent : ''; }); if (b) return { f: x, text: b }; } catch (_) { /* not ready */ }
        }
        return null;
      }, 60000, 500);
      if (!check(!!button && button.text === 'Install Codex', `${NAME}: the turn that cannot start codex ends with its error and Install Codex under it`, button && button.text)) return;
      check(turnsWith(AGAIN) === 0, `${NAME}: that message did not reach the model`, turnsWith(AGAIN));
      await shot('install-agent-06-turn-error', { on: w.page, part: EDITOR, features: ['install-agent'],
        expect: 'A Codex conversation in front: the reply to "Say hello.", then the message "Say hello again." and under it the error "Codex is not installed: no codex program on PATH, '
          + `in Codex's VS Code extension${process.platform === 'darwin' ? ', where its installers put it or in the ChatGPT desktop app' : ' or where its installers put it'}. …", with an Install Codex button. No dialog.` });
      await button.f.click('.error-install').catch(() => {});
      const asked = await dialogSaying(/Codex is not installed\./);
      check(!!asked && offers(asked, ['Install Codex']), `${NAME}: Install under the error brings up the dialog`, asked);
      await press('Install Codex');
      const resent = await until(() => (turnsWith(AGAIN) ? true : null), 90000, 500);
      check(!!resent && fs.existsSync(installed), `${NAME}: once codex is installed again the message is sent again by itself`, { turns: turnsWith(AGAIN), installed: fs.existsSync(installed) });
      const said = await until(async () => {
        for (const x of w.page.frames()) {
          try { if (await x.evaluate(() => document.body.innerText.includes('Installed. Sent your last message again.'))) return true; } catch (_) { /* not ready */ }
        }
        return null;
      }, 15000, 250);
      check(!!said, `${NAME}: the page says "Installed. Sent your last message again."`, null);
      await sleep(3000);
      check(turnsWith(AGAIN) === 1, `${NAME}: the message is sent again once`, turnsWith(AGAIN));
      await shot('install-agent-07-resent', { on: w.page, part: EDITOR, features: ['install-agent'],
        expect: 'The same Codex conversation: after the error with Install Codex, the message "Say hello again." once more and the stand-in\'s reply to it, and the line "Installed. Sent your last message again." over the message box. No dialog.' });
    }

    // IA1. Codex, not installed, installed from the dialog of a new Codex conversation.
    if (!WIN) {
      const before = await chatTabs();
      await w.call('vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;');
      const asked = await dialogSaying(/Codex is not installed\./);
      if (!asked && (await chatTabs()).length > before.length) {
        console.log(`  note  ${NAME}: a codex is on this machine where Agent Tower looks, so the install from the dialog is not shown`);
      } else {
        check(!!asked && asked.text.includes('curl -fsSL https://chatgpt.com/codex/install.sh | sh')
          && offers(asked, ['Install Codex', 'Installed, Check Again', 'Copy Install Command', 'How to Install']),
        `${NAME}: a new Codex conversation with no codex says in a dialog that Codex is not installed, with OpenAI's install command, Install Codex, Installed, Check Again, Copy Install Command and How to Install`, asked);
        if (asked) await shot('install-agent-01-dialog', { on: w.page, features: ['install-agent'],
          expect: 'A modal dialog over the window: "Codex is not installed." Under it "Choose "Install Codex" to run this command in a terminal here:", the command curl -fsSL https://chatgpt.com/codex/install.sh | sh, and "Or run it yourself, then choose "Installed, Check Again".". Buttons Install Codex, Installed, Check Again, Copy Install Command, How to Install and Cancel. No error.' });
        await press('Install Codex');
        const ran = await until(async () => ((await terminals()).includes('Install Codex') ? true : null), 30000, 250);
        check(!!ran, `${NAME}: Install Codex opens the Install Codex terminal`, await terminals());
        const opened = await until(async () => { const now = await chatTabs(); return now.length > before.length ? now : null; }, 90000, 500);
        check(fs.existsSync(installed), `${NAME}: the command ran in that terminal, and the stand-in install script put codex in ~/.local/bin`, installed);
        check(!!opened, `${NAME}: once the command ended the codex in ~/.local/bin is found without a restart, and the new Codex conversation opens`, { before, now: await chatTabs() });
        const asked2 = await until(() => { try { return fs.readFileSync(log, 'utf8').includes('"initialize"') || null; } catch (_) { return null; } }, 60000, 500);
        check(!!asked2, `${NAME}: the conversation runs the codex installed there`, log);
        const left = await dialog();
        check(!left, `${NAME}: no dialog is left`, left);
        await sleep(500);
        await shot('install-agent-02-installed', { on: w.page, features: ['install-agent'],
          expect: 'A new Codex conversation in front in an editor tab, with the Install Codex terminal in the panel below, its last line "stand-in: codex is in" and a home folder\'s .local/bin. No dialog, no error notice.' });
        if (opened) await turnResend();
      }
    }

    // IA2. Install an Agent lists the agents and whether each is installed.
    const picking = exec('agentTower.installAgent').catch(() => null);
    const rows = await until(async () => {
      const r = await w.page.evaluate(() => {
        const q = [...document.querySelectorAll('.quick-input-widget')].find((e) => e.offsetParent);
        return q ? [...q.querySelectorAll('.monaco-list-row')].map((x) => x.innerText.replace(/\s+/g, ' ').trim()) : null;
      }).catch(() => null);
      return r && r.length === 4 && !r.some((x) => /can't tell/.test(x)) ? r : null;
    }, 30000, 250);
    /* A row's words are its label, then its description: Installed or Not installed. */
    const says = (row, label) => new RegExp(`^${label}\\s*(Installed|Not installed)$`).exec(String(row || ''));
    const states = rows ? rows.map((r, i) => (says(r, ['Claude Code', 'Codex', 'Antigravity', 'OpenCode'][i]) || [])[1] || '') : [];
    check(states.length === 4 && states.every(Boolean) && states[2] === 'Not installed' && (WIN || states[1] === 'Installed'),
      `${NAME}: Install an Agent lists the four agents in order, each saying whether it is installed${WIN ? '' : ', Codex installed now'} and Antigravity not`, rows);
    if (rows) await shot('install-agent-03-pick', { on: w.page, features: ['install-agent'],
      expect: `The Command Palette's pick titled Install an Agent, with four rows: Claude Code, Codex, Antigravity and OpenCode, each followed by Installed or Not installed; ${WIN ? '' : 'Codex says Installed, '}Antigravity says Not installed, with a download button at the right end of its row. No error.` });
    await w.page.keyboard.press('Escape').catch(() => {});
    await picking;

    // IA3. An install command that fails.
    const failing = WIN ? 'codex' : 'antigravity';
    const name = WIN ? 'Codex' : 'Antigravity CLI';
    await w.call('vscode.commands.executeCommand("agentTower.installAgent", arg); return true;', failing);
    const first = await dialogSaying(new RegExp(`${WIN ? 'Codex' : 'Antigravity'} is not installed\\.`));
    check(offers(first, [`Install ${name}`, 'Installed, Check Again', 'Copy Install Command', 'How to Install']), `${NAME}: Install an Agent for ${failing} brings up its dialog, with Install ${name}`, first);
    await press(`Install ${name}`);
    let failed = await dialogSaying(/The install command did not finish \(exit code \d+\)\./, 60000);
    if (!failed) {
      /* No shell integration: the end is not known until the terminal closes. */
      const integrated = await w.call('const x = vscode.window.terminals.find((t) => t.name === arg); return !!(x && x.shellIntegration);', `Install ${name}`).catch(() => false);
      console.log(`  note  ${NAME}: the Install ${name} terminal ${integrated ? 'has' : 'has no'} shell integration; it is closed to end the wait`);
      await w.call('const x = vscode.window.terminals.find((t) => t.name === arg); if (x) x.dispose(); return true;', `Install ${name}`).catch(() => {});
      failed = await dialogSaying(/is still not found\./, 30000);
      check(!!failed && /VS Code may need a restart to find it/.test(failed.text), `${NAME}: a terminal closed before its command was known to end says the agent is still not found, and that VS Code may need a restart`, failed);
    } else {
      check(/Its output is in the Install .+ terminal\./.test(failed.text) && /Run this command in .+ to install it:/.test(failed.text) && /Then choose "Installed, Check Again"\./.test(failed.text)
        && offers(failed, ['Installed, Check Again', 'Copy Install Command', 'How to Install']) && !failed.buttons.includes(`Install ${name}`),
      `${NAME}: a command that fails says so with its exit code, the terminal its output is in and the steps by hand`, failed);
      await shot('install-agent-04-failed', { on: w.page, features: ['install-agent'],
        expect: `A modal dialog: "The install command did not finish (exit code N).", N a number other than 0 (3 where the stand-in's exit code comes through; PowerShell may report 1). Under it "Its output is in the Install ${name} terminal.", then "Run this command in a terminal to install it:", the install command and "Then choose "Installed, Check Again"."${WIN ? ', then a line about the Codex extension' : ''}. Buttons Installed, Check Again, Copy Install Command, How to Install and Cancel. Behind it the Install ${name} terminal ends with "stand-in: the download failed". No error notice.` });
    }
    if (WIN && failed) {
      /* Installed by hand, as the channel's program: Installed, Check Again finds it and starts the conversation. */
      const before = await chatTabs();
      await setting('agentTower.chat.codex.channels', [{ name: 'Stand-in', program: process.execPath, args: [FAKE_CODEX], env: { FAKE_CODEX_LOG: log } }]);
      await press('Installed, Check Again');
      const opened = await until(async () => { const now = await chatTabs(); return now.length > before.length ? now : null; }, 60000, 500);
      check(!!opened, `${NAME}: Installed, Check Again, once a channel names the program, finds it and opens the new Codex conversation`, await chatTabs());
      await shot('install-agent-05-checked', { on: w.page, part: EDITOR, features: ['install-agent'],
        expect: 'A new Codex conversation in front in an editor tab. No dialog, no error notice.' });
    } else if (failed) {
      await press('Cancel');
    }
    void sleep;
  } finally {
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
