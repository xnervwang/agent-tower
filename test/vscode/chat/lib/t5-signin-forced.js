// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A sign-in way the managed settings force, for test/vscode/chat/run.js on the fake backend (step claude-signin-forced):
 * while forceLoginMethod is "console", a Claude Code conversation with no sign-in found is the sign-in page with
 * "Sign-in method pre-selected: API usage billing (Anthropic Console)" in place of the question, Anthropic Console as
 * its main way in, then Bedrock, Foundry, or Vertex and Cancel, and no Claude.ai subscription; Anthropic Console signs
 * in with the program's Console sign-in. With "claudeai" the next conversation's page is the same with "Sign-in method
 * pre-selected: Claude subscription (claude.ai account)" and Claude.ai subscription alone.
 *
 * The managed settings file is the machine's, which only an administrator can write (Claude Code's path, the engine's
 * MANAGED of src/engines/claude/account.js). The step writes the file in the run's temporary folder instead, and while
 * it runs the extension host reads that file wherever it reads the machine's: its synchronous stat, read and exists
 * calls of Node's fs are given the stand-in's path for that one path, and put back as they were at the end. The
 * conversation's channel is the launcher named claude of lib/t5-signin.js, so it runs on Linux and macOS only.
 */
const fs = require('fs');
const path = require('path');
const s = require('./t5-signin');

/* What the page says in place of the question for each way the managed settings force. */
const PRESELECTED = Object.freeze({
  console: 'Sign-in method pre-selected: API usage billing (Anthropic Console)',
  claudeai: 'Sign-in method pre-selected: Claude subscription (claude.ai account)',
});
const CLOUD = s.WAYS[2];

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until, sleep, root } = t;
  if (process.platform === 'win32') {
    console.log('  note  claude-signin-forced runs on Linux and macOS: its channel needs a program named claude, which on Windows would be a .cmd launcher');
    return;
  }
  const k = s.kit(t);
  const was = await k.channelsNow();
  const log = path.join(root, 'claude-forced-stand-in.jsonl');
  const authLog = path.join(root, 'claude-forced-auth.log');
  const program = s.launcher(path.join(root, 'claude-forced-bin'), authLog);
  const standIn = path.join(root, 'claude-forced-managed', 'managed-settings.json');
  fs.mkdirSync(path.dirname(standIn), { recursive: true });
  const force = (how) => fs.writeFileSync(standIn, `${JSON.stringify({ forceLoginMethod: how })}\n`);
  const terminals = () => call('return vscode.window.terminals.filter((x) => x.name === arg).map((x) => (x.creationOptions || {}).shellArgs || []);', s.TERMINAL);
  const closeTerminals = () => call('const ts = vscode.window.terminals.filter((x) => x.name === arg); for (const x of ts) x.dispose(); return ts.length;', s.TERMINAL).catch(() => 0);
  const putBack = () => call('const fs = require("fs"); if (fs.__managedStandIn) fs.__managedStandIn.undo(); return true;').catch(() => false);
  let ids = [];
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: s.CHANNEL, program, args: [], env: { ...s.NO_SIGN_IN, CLAUDE_STAND_IN_LOG: log } }]);
    if (!await k.trust()) return;
    force('console');
    const managed = await call(`const fs = require("fs");
      const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      const managed = require(require("path").join(e.extensionPath, "src", "engines", "claude", "account.js")).MANAGED[process.platform];
      if (fs.__managedStandIn) fs.__managedStandIn.undo();
      const orig = { statSync: fs.statSync, lstatSync: fs.lstatSync, readFileSync: fs.readFileSync, existsSync: fs.existsSync };
      const swap = (p) => (p === managed ? arg : p);
      fs.statSync = function (p, ...r) { return orig.statSync.call(fs, swap(p), ...r); };
      fs.lstatSync = function (p, ...r) { return orig.lstatSync.call(fs, swap(p), ...r); };
      fs.readFileSync = function (p, ...r) { return orig.readFileSync.call(fs, swap(p), ...r); };
      fs.existsSync = function (p) { return orig.existsSync.call(fs, swap(p)); };
      fs.__managedStandIn = { undo() { Object.assign(fs, orig); delete fs.__managedStandIn; } };
      return { managed, read: fs.readFileSync(managed, "utf8") };`, standIn);
    if (!check(!!managed && /"console"/.test(managed.read), "the extension host reads the run's managed settings file where it reads the machine's", managed)) return;

    // CF1. forceLoginMethod "console": the pre-selected line, Anthropic Console alone of the first two, as the main way.
    const pageFor = async (how) => {
      const o = await k.open();
      if (!o || !o.f) return null;
      ids.push(o.id);
      const shown = await until(async () => { const r = await o.f.evaluate(s.readSignIn); return r.shown && r.ways.length ? r : null; }, 30000);
      const r = shown || await o.f.evaluate(s.readSignIn);
      const first = s.WAYS.find((w) => w.label === (how === 'console' ? 'Anthropic Console' : 'Claude.ai subscription'));
      check(!!shown && r.title === 'Claude Code' && r.preselected === PRESELECTED[how] && !r.question,
        `with forceLoginMethod "${how}" the sign-in page says "${PRESELECTED[how]}" in place of "How do you want to sign in?"`, r);
      check(JSON.stringify(r.ways) === JSON.stringify([{ ...first, main: true }, CLOUD]) && JSON.stringify(r.buttons) === JSON.stringify(['Cancel']),
        `its ways in are ${first.label} alone of the first two, as the main one, then Bedrock, Foundry, or Vertex, and Cancel`, r);
      return { ...o, first };
    };
    const consolePage = await pageFor('console');
    if (!consolePage) return;
    await k.still(consolePage.f);
    await shot('claude-signin-forced-01-console', { features: ['claude-signin-forced'], part: s.EDITOR,
      expect: `A Claude Code chat tab whose whole page is the sign-in page: the Claude Code panel\'s welcome art (a pixel-art night scene: an orange figure standing on a dotted ground line, grey clouds, a white crescent moon and small stars), under it the heading, Claude Code\'s official wordmark (its orange starburst and "Claude Code" in its own serif lettering), under it, in bold and in the text colour, "${PRESELECTED.console}", and no "How do you want to sign in?". Then two cards: "Anthropic Console" with "Pay for API usage. Creates an API key in your organization’s Claude Code workspace." on a filled card in the button colour, and under it, in a box with a thin border, "Bedrock, Foundry, or Vertex" with "Setup guide" and an arrow-out-of-a-box icon at its right end; then the outlined "Cancel" button. No "Claude.ai subscription" card, no red text and no message box.` });
    await k.viaUi('agentTower.chat.signIn', () => consolePage.f.locator('#clSignIn .signin-way', { hasText: 'Anthropic Console' }).first().click());
    const opened = await until(async () => { const x = await terminals(); return x && x.length === 1 ? x[0] : null; }, 15000);
    check(!!opened && JSON.stringify(opened) === JSON.stringify(['auth', 'login', '--console']), 'its Anthropic Console runs the program\'s Console sign-in in the terminal', await terminals());
    await closeTerminals();
    check(!!await until(async () => ((await terminals()) || []).length === 0 || null, 10000), 'and the terminal closes', await terminals());
    await k.closeTab(consolePage.id);

    // CF2. forceLoginMethod "claudeai": the next conversation's page has Claude.ai subscription alone.
    force('claudeai');
    const claudePage = await pageFor('claudeai');
    if (!claudePage) return;
    await k.still(claudePage.f);
    await shot('claude-signin-forced-02-claudeai', { features: ['claude-signin-forced'], part: s.EDITOR,
      expect: `The same sign-in page for a new Claude Code conversation: under "Claude Code", in bold, "${PRESELECTED.claudeai}"; then "Claude.ai subscription" with "Individual, Team, or Enterprise" on the filled card, "Bedrock, Foundry, or Vertex" in the bordered box under it, and "Cancel". No "Anthropic Console" card and no "How do you want to sign in?".` });
  } finally {
    await putBack();
    await closeTerminals();
    for (const id of ids) await k.closeTab(id);
    await k.setting('agentTower.chat.claude.channels', was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, PRESELECTED };
