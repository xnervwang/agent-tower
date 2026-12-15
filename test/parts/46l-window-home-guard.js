// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window tests refuse to start VS Code on the real home folder (test/lib/real-home.js assertIsolated(), called by
 * open() in test/vscode/lib/window.js and test/vscode/chat/lib/window.js): HOME, Claude Code's folder and Codex's
 * folder each refused where it lands in the account's own, the three in temporary folders let through. A made-up
 * account home folder stands in for the real one, so nothing here reads the real one's folders.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

module.exports = async ({ ok, bad, note, eq, tmp, root }) => {
  const { assertIsolated } = require(path.join(root, 'test', 'lib', 'real-home.js'));
  const account = tmp('account-home');
  for (const d of ['.claude', '.codex']) fs.mkdirSync(path.join(account, d));
  const mine = tmp('test-home');
  const claude = path.join(tmp('claude-config'), 'config');
  const codex = tmp('codex-home');
  /* The message assertIsolated() throws for `env`, '' when it lets it through. */
  const refusal = (env, platform = 'linux') => {
    try { assertIsolated(env, { home: account, platform }); return ''; } catch (e) { return e.message; }
  };
  const isolated = { HOME: mine, CLAUDE_CONFIG_DIR: claude, CODEX_HOME: codex };
  const without = (env, name) => { const e = { ...env }; delete e[name]; return e; };
  const refuses = (env, names, what, platform) => {
    const m = refusal(env, platform);
    const missing = names.filter((n) => !m.includes(n));
    if (!m) bad(`${what}: let through`);
    else if (missing.length) bad(`${what}: the refusal does not name ${missing.join(', ')}: ${m}`);
    else ok(what);
  };

  /* Both runners' cleanEnv() drops the work plan's variables of the shell they run in. */
  const drops = (file) => { const m = /function cleanEnv\([^)]*\) \{[\s\S]*?\n\}/.exec(fs.readFileSync(path.join(root, 'test', 'vscode', ...file), 'utf8')); return !!m && /AGENT_WORK_PLAN_\)/.test(m[0]); };
  eq([drops(['run.js']), drops(['chat', 'run.js'])], [true, true], 'both window test runners leave the AGENT_WORK_PLAN_ variables of the shell they run in out of the window\'s environment');
  eq(refusal(isolated), '', 'HOME, CLAUDE_CONFIG_DIR and CODEX_HOME in temporary folders: let through');
  eq(refusal({ HOME: mine }), '', 'HOME in a temporary folder with the other two unset, so they follow it: let through');

  refuses({ ...isolated, HOME: account }, ['HOME', account], 'HOME at the account\'s home folder: refused, naming HOME and where it points');
  refuses(without(isolated, 'HOME'), ['HOME is not set'], 'HOME unset: refused');
  refuses({ ...isolated, HOME: '' }, ['HOME is not set'], 'HOME empty: refused');
  const m = refusal({ ...isolated, HOME: account });
  if (/test\/vscode\/run\.js/.test(m) && /test\/vscode\/chat\/run\.js/.test(m) && /temporary folder/.test(m)) ok('the refusal says to use run.js or chat/run.js, or temporary folders');
  else bad(`the refusal does not say what to do instead: ${m}`);

  refuses({ ...isolated, CLAUDE_CONFIG_DIR: path.join(account, '.claude') }, ['CLAUDE_CONFIG_DIR', path.join(account, '.claude')],
    'CLAUDE_CONFIG_DIR at the account\'s ~/.claude: refused');
  refuses({ ...isolated, CLAUDE_CONFIG_DIR: path.join(account, '.claude', 'nested', 'deeper') }, ['CLAUDE_CONFIG_DIR'],
    'CLAUDE_CONFIG_DIR under the account\'s ~/.claude, in a folder not made yet: refused');
  refuses({ ...without(isolated, 'CLAUDE_CONFIG_DIR'), HOME: path.join(account, '.claude', 'a-home') }, ['CLAUDE_CONFIG_DIR is not set', path.join(account, '.claude', 'a-home', '.claude')],
    'CLAUDE_CONFIG_DIR unset with HOME inside the account\'s ~/.claude, so it defaults there: refused');
  eq(refusal({ ...isolated, CLAUDE_CONFIG_DIR: path.join(account, '.claude-other') }), '', 'a folder beside ~/.claude whose name starts the same: let through');

  refuses({ ...isolated, CODEX_HOME: path.join(account, '.codex') }, ['CODEX_HOME', path.join(account, '.codex')], 'CODEX_HOME at the account\'s ~/.codex: refused');
  refuses({ ...isolated, CODEX_HOME: path.join(account, '.codex', 'sessions') }, ['CODEX_HOME'], 'CODEX_HOME under the account\'s ~/.codex: refused');
  refuses({ ...without(isolated, 'CODEX_HOME'), HOME: path.join(account, '.codex', 'a-home') }, ['CODEX_HOME is not set'],
    'CODEX_HOME unset with HOME inside the account\'s ~/.codex, so it defaults there: refused');

  refuses({ HOME: account }, ['HOME', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME'], 'HOME at the account\'s home folder and nothing else set: all three named');

  /* A link to the account's home folder, as a home folder reached through a link on some machines is. */
  const links = tmp('links');
  const link = path.join(links, 'home');
  let linked = false;
  try { fs.symlinkSync(account, link, 'junction'); linked = true; } catch (e) { note(`no link could be made here (${e.code}): the linked cases did not run`); }
  if (linked) {
    refuses({ ...isolated, HOME: link }, ['HOME', link], 'HOME a link to the account\'s home folder: refused');
    refuses({ ...isolated, CLAUDE_CONFIG_DIR: path.join(link, '.claude') }, ['CLAUDE_CONFIG_DIR'], 'CLAUDE_CONFIG_DIR at ~/.claude through that link: refused');
    refuses({ ...isolated, CODEX_HOME: path.join(link, '.codex', 'not-made-yet') }, ['CODEX_HOME'],
      'CODEX_HOME at a folder not made yet under ~/.codex through that link: refused');
  }

  /* Windows: USERPROFILE is the home folder Node's programs take, names are matched without case, and Codex takes the
     profile folder whatever USERPROFILE says, so CODEX_HOME has to be set. */
  const winIsolated = { ...isolated, USERPROFILE: mine };
  eq(refusal(winIsolated, 'win32'), '', 'on Windows, HOME, USERPROFILE, CLAUDE_CONFIG_DIR and CODEX_HOME in temporary folders: let through');
  refuses({ ...winIsolated, USERPROFILE: account }, ['USERPROFILE', account], 'on Windows, USERPROFILE at the account\'s home folder: refused', 'win32');
  refuses(without(winIsolated, 'USERPROFILE'), ['USERPROFILE is not set'], 'on Windows, USERPROFILE unset: refused', 'win32');
  refuses({ ...winIsolated, HOME: account.toUpperCase() }, ['HOME'], 'on Windows, HOME at the account\'s home folder in other case: refused', 'win32');
  refuses({ ...winIsolated, CLAUDE_CONFIG_DIR: path.join(account, '.CLAUDE') }, ['CLAUDE_CONFIG_DIR'], 'on Windows, CLAUDE_CONFIG_DIR at ~/.claude in other case: refused', 'win32');
  refuses({ ...without(winIsolated, 'USERPROFILE'), UserProfile: account }, ['USERPROFILE'], 'on Windows, a USERPROFILE named in other case is read: refused', 'win32');
  refuses(without(winIsolated, 'CODEX_HOME'),['CODEX_HOME is not set', path.join(account, '.codex')], 'on Windows, CODEX_HOME unset: refused, since Codex then uses the profile folder', 'win32');

  /* Without a stand-in, the account's home folder is the one os.userInfo() names. */
  let own = '';
  try { own = os.userInfo().homedir; } catch (_) { /* an account with no home folder */ }
  if (!own) note('the account running this has no home folder: the check against it did not run');
  else {
    let msg = '';
    try { assertIsolated({ ...isolated, HOME: own }); } catch (e) { msg = e.message; }
    if (msg.includes('HOME') && msg.includes(own)) ok('by default the home folder refused is the account\'s own, whatever HOME this process has');
    else bad(`HOME at os.userInfo().homedir was not refused: ${msg || 'let through'}`);
  }

  /* open() in each window module refuses before it starts anything or makes the profile's folders, and with no env
     given it checks this process's environment. */
  for (const rel of [['test', 'vscode', 'lib', 'window.js'], ['test', 'vscode', 'chat', 'lib', 'window.js']]) {
    const name = rel.slice(2).join('/');
    const { open } = require(path.join(root, ...rel));
    const d = tmp('profile');
    const profile = { exts: path.join(d, 'exts'), user: path.join(d, 'user'), folder: path.join(d, 'ws'), control: path.join(d, 'ctl') };
    const tried = async (env) => {
      try { await open({ exe: path.join(d, 'no-such-code'), profile, env, playwright: null, log: path.join(d, 'log') }); return ''; } catch (e) { return e.message; }
    };
    const given = await tried({ ...isolated, HOME: undefined });
    if (/HOME is not set/.test(given) && !fs.existsSync(profile.control) && !fs.existsSync(path.join(d, 'log'))) ok(`${name} open() refuses an env without HOME before it starts anything`);
    else bad(`${name} open() with an env without HOME: ${given || 'went on'}; control folder made: ${fs.existsSync(profile.control)}`);
    const saved = process.env.HOME;
    delete process.env.HOME;
    const pending = tried(undefined);
    process.env.HOME = saved;
    const fromProcess = await pending;
    if (/HOME is not set/.test(fromProcess)) ok(`${name} open() with no env checks this process's environment`);
    else bad(`${name} open() with no env and no HOME in this process: ${fromProcess || 'went on'}`);
  }
};
