// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Opening a long Claude Code conversation, for test/vscode/chat/run.js on the fake backend: a made-up transcript of
 * TURNS turns of work in the window's folder (lib/cc-compare-data.js long()), with the stand-in claude program
 * (helper/claude-stand-in.js) as the conversation's program, opened in a tab of its own with
 * agentTower.chat.openConversation. Claude Code's panel shows such a conversation about a second after it is asked for;
 * the step passes when the extension's page shows the conversation's last reply within OPEN_MS of the command (2 s, on
 * Windows 2.5 s). Three separate conversations are opened one after another, each for the first time, and the quickest
 * is the one checked: the first conversation the window opens in a step pays for the window's one-time work (loading
 * the engine's code, the run's first chat page), more or less of it depending on what the steps before it already did,
 * and that made a single open take from 1.7 to 3.1 s on the same Windows test machine. Each time, the limit and the
 * transcripts' size are written to <out>/claude-long-open.json.
 */
const fs = require('fs');
const path = require('path');
const data = require('./cc-compare-data');
const kit = require('./t7-bg-kit');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
/* The three conversations, opened in this order. */
const IDS = Object.freeze(['4d1c7a2e-5b3f-4c6d-8e9a-0b1c2d3e4f5a', '4d1c7a2e-5b3f-4c6d-8e9a-0b1c2d3e4f5b', '4d1c7a2e-5b3f-4c6d-8e9a-0b1c2d3e4f5c']);
const TURNS = 300;
/* How long the page may take to show the conversation's last reply after the command, by the system it runs on. The
   quickest of the three opens took 1.2 s on the Linux test machine (c7a.2xlarge) and 1.4 s on the Windows one (Windows
   Server 2025 on an m7a.2xlarge), where one open alone had taken up to 1.8 and 3.1 s; each limit is under twice its
   machine's quickest, so that a page that opens a long conversation twice as slowly fails on either. An arm64 Linux
   machine (r7g.2xlarge) is slower still: its quickest took 1.95 s. Claude Code's panel, which shows such a conversation
   in about a second, is not timed beside it: a window has Claude Code's extension only in a run of the cc-compare steps
   (run.js), and this step never runs in the same batch as those. */
const OPEN_MS_ON = Object.freeze({ win32: 2500 });
const openMs = (platform = process.platform) => OPEN_MS_ON[platform] || 2000;
const OPEN_MS = openMs();
/* The words of the conversation's last reply, as long() writes it. */
const LAST = `Step ${TURNS} done`;

/* In the page: whether it shows conversation `id` and its log holds the words `last`. */
function showing({ id, last }) {
  const log = document.getElementById('log');
  return document.body.dataset.conversation === id && !!log && log.innerText.includes(last);
}

async function run(t) {
  const { page, call, check, shot, until, folder, home, out } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const closeAll = () => call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => false);
  const seen = (id) => async () => {
    for (const fr of page.frames()) {
      try { if (await fr.evaluate(showing, { id, last: LAST })) return fr; } catch (_) { /* not a page, or not loaded */ }
    }
    return null;
  };
  const files = IDS.map((id) => data.write(home, folder, id, data.long(id, folder, Date.now() - 2 * 3600e3, TURNS)));
  const observed = { turns: TURNS, bytes: fs.statSync(files[0]).size, records: fs.readFileSync(files[0], 'utf8').split('\n').filter(Boolean).length, ms: [], best: -1, limit: OPEN_MS, platform: process.platform };
  try {
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: {} }]);
    const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
      return { trusted: t.trusted };`, folder);
    if (!check(!!trust && trust.trusted, 'long-open: the workspace folder is trusted for Claude Code, as Claude Code records it', trust)) return;
    let frame = null;
    for (const id of IDS) {
      await closeAll();
      const t0 = Date.now();
      await call('await vscode.commands.executeCommand("agentTower.chat.openConversation", { id: arg }); return true;', id).catch(() => false);
      frame = await until(seen(id), 60000, 100);
      observed.ms.push(frame ? Date.now() - t0 : -1);
      if (!frame) break;
    }
    const shown = observed.ms.filter((ms) => ms >= 0);
    observed.best = shown.length === IDS.length ? Math.min(...shown) : -1;
    fs.writeFileSync(path.join(out, 'claude-long-open.json'), `${JSON.stringify(observed, null, 2)}\n`);
    console.log(`  note  claude-long-open: ${TURNS} turns (${observed.records} records, ${observed.bytes} bytes) shown ${observed.ms.join(', ')} ms after the command, ${IDS.length} conversations each opened for the first time`);
    check(observed.best >= 0 && observed.best <= OPEN_MS, `long-open: a Claude Code conversation of ${TURNS} turns shows its last reply within ${OPEN_MS / 1000} s of being opened, the quickest of ${IDS.length} such conversations each opened for the first time`, observed);
    if (frame) {
      await shot('claude-long-open-01-shown', { features: ['claude-long-open'], part: kit.EDITOR,
        expect: `A Claude Code chat tab of a long conversation, scrolled to its end: the last turn's prompt "Step ${TURNS}: tidy module${TURNS}.js and run its tests.", its Read, Edit and Bash rows, and the reply "${LAST}:" with its list and code block as the last row. Not: an empty page, or a page still loading.` });
    }
  } finally {
    await closeAll();
    await setting('agentTower.chat.claude.channels', was === undefined ? null : was).catch(() => {});
  }
}

module.exports = { run, TURNS, OPEN_MS, openMs, IDS };
