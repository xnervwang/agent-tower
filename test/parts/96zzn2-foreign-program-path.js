// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A channel's program that does not exist, when its path is plainly one on another machine (src/engines/foreign-path.js):
 * the error the Claude Code, Codex and Antigravity engines give adds that the path looks like another machine's and the
 * setting may have come with Settings Sync. Only a path that shows it: a POSIX absolute path on Windows, a Windows
 * absolute path elsewhere, or one in a home folder that is neither this machine's nor here at all. A path on this
 * machine whose program is only missing, and a program that is a folder or not executable, get the error as before.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root, wait }) => {
  const F = require(path.join(root, 'src', 'engines', 'foreign-path.js'));
  const NOTE = F.NOTE;

  /* The rule, with this machine's home and which folders exist given. */
  const none = () => false;
  const all = () => true;
  const cases = [
    ['win32', '/home/sam/.toolbox/bin/claude-wrapper', 'C:\\Users\\me', all, true, 'a POSIX absolute path on Windows'],
    ['win32', '/usr/local/bin/claude', 'C:\\Users\\me', all, true, 'a POSIX absolute path on Windows, in no home folder'],
    ['win32', '//server/share/claude.exe', 'C:\\Users\\me', none, false, 'a share written with / on Windows'],
    ['linux', 'C:\\Users\\sam\\bin\\claude.exe', '/home/me', all, true, 'a drive-letter path on Linux'],
    ['darwin', 'D:/tools/codex.exe', '/Users/me', all, true, 'a drive-letter path with / on macOS'],
    ['linux', '\\\\server\\share\\agy.exe', '/home/me', all, true, 'a share path on Linux'],
    ['darwin', '/home/sam/.toolbox/bin/claude-wrapper', '/Users/me', none, true, 'a Linux home folder that is not on this Mac'],
    ['linux', '/Users/sam/.local/bin/claude', '/home/me', none, true, 'a macOS home folder that is not on this Linux machine'],
    ['win32', 'C:\\Users\\sam\\AppData\\Local\\agy\\bin\\agy.exe', 'C:\\Users\\me', none, true, 'another Windows home folder that is not here'],
    ['linux', '/home/me/.local/bin/claude', '/home/me', none, false, 'this machine\'s own home folder'],
    ['linux', '/home/me/.local/bin/claude', '/home/me/', none, false, 'this machine\'s own home folder, given with a trailing /'],
    ['win32', 'c:/users/ME/bin/codex.exe', 'C:\\Users\\me', none, false, 'this Windows machine\'s home folder in another case and with /'],
    ['linux', '/home/sam/bin/claude', '/home/me', all, false, 'another home folder that is on this machine'],
    ['linux', '/opt/claude/bin/claude', '/home/me', none, false, 'a path in no home folder'],
    ['linux', '/home/sam', '/home/me', none, false, 'a home folder itself, with nothing in it named'],
    ['linux', 'bin/claude', '/home/me', none, false, 'a relative path'],
    ['linux', '', '/home/me', none, false, 'no path'],
  ];
  eq(cases.map(([platform, p, home, exists]) => F.foreignPath(p, { platform, home, exists })), cases.map((c) => c[4]),
    `which paths count as another machine's: ${cases.map((c) => c[5]).join('; ')}`);
  const asked = [];
  F.foreignPath('/home/sam/bin/claude', { platform: 'linux', home: '/home/me', exists: (d) => { asked.push(d); return false; } });
  eq(asked, ['/home/sam'], 'whether a home folder is here is asked of the home folder itself');
  eq([F.foreignNote('/home/sam/x', { platform: 'linux', home: '/home/me', exists: none }), F.foreignNote('/opt/x', { platform: 'linux', home: '/home/me', exists: none })],
    [NOTE, ''], 'the note is said only of a path that is another machine\'s');

  /* A path that is another machine's here, and one on this machine, for the engines. */
  const win = process.platform === 'win32';
  const foreign = win ? '/home/at-nobody-7c41/.toolbox/bin/claude-wrapper' : 'C:\\Users\\at-nobody-7c41\\bin\\claude.exe';
  const local = path.join(tmp('foreign-path-local'), 'nowhere', 'claude');
  if (!F.foreignPath(foreign)) { note(`${foreign} does not count as another machine's here`); return; }
  const homeForeign = win ? null : '/home/at-nobody-7c41/.toolbox/bin/claude-wrapper';
  const homeCounts = homeForeign && !fs.existsSync('/home/at-nobody-7c41') && F.foreignPath(homeForeign);
  eq(F.foreignPath(local), false, 'a path in this run\'s scratch folder is this machine\'s');

  /* Codex: the check and the error it gives. */
  const C = require(path.join(root, 'src', 'engines', 'codex', 'program-check.js'));
  eq([C.unusable('C:\\Users\\sam\\codex.exe', { platform: 'linux' }), C.unusable('\\\\server\\share\\codex.exe', { platform: 'darwin' })],
    ['does not exist', 'does not exist'], 'Codex: a Windows absolute path off Windows does not exist there');
  const codexSaid = (p, why) => `Codex could not be started: ${p} ${why}. Set "program" in the Gone channel of the ${C.SETTING} setting to the path of the codex program, or remove it to use the one Agent Tower finds.`;
  const ch = { name: 'Gone', program: foreign };
  eq([C.notStarted(ch, foreign, 'does not exist').message, C.notStarted({ name: 'Gone', program: local }, local, 'does not exist').message,
    C.notStarted(ch, foreign, 'is not executable').message, C.notStarted({ name: 'Gone', program: '' }, foreign, 'does not exist').message.includes(NOTE)],
    [`${codexSaid(foreign, 'does not exist')} ${NOTE}`, codexSaid(local, 'does not exist'), codexSaid(foreign, 'is not executable'), false],
    'Codex: the note follows a channel\'s program that does not exist and is another machine\'s, and nothing else');
  eq(C.notStarted(ch, '/home/sam/bin/codex', 'does not exist', { platform: 'win32' }).message.endsWith(NOTE), true, 'Codex: the platform the engine runs for is the one asked');
  {
    const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
    const engine = createEngine({ channels: () => [{ name: 'Gone', program: foreign, args: [], env: {} }], env: { PATH: '' }, home: tmp('foreign-path-codex-home'), storageDir: tmp('foreign-path-codex-store'), log: () => {} });
    let got = null;
    try { const c = await engine.createSession(tmp('foreign-path-codex-cwd'), {}); c.dispose(); } catch (e) { got = { code: e && e.code, message: String((e && e.message) || e) }; } finally { await engine.dispose(); }
    eq(got, { code: 'notFound', message: `${codexSaid(foreign, 'does not exist')} ${NOTE}` }, 'Codex: a session on such a channel is refused with the note');
  }

  /* Antigravity. */
  {
    const { findAgy, SETTING } = require(path.join(root, 'chat', 'src', 'antigravity', 'program.js'));
    const agySaid = (p, why) => `Antigravity could not be started: ${p} ${why}. Set "program" in the Work channel of the ${SETTING} setting to the path of the agy program, or remove it to use the one Agent Tower finds.`;
    const thrown = (opts) => { try { findAgy({ channel: 'Work', env: { PATH: '' }, readVersion: () => null, ...opts }); return null; } catch (e) { return e.message; } };
    const plat = process.platform;
    const agyLocal = path.join(tmp('foreign-path-agy'), 'nowhere', 'agy');
    const folder = tmp('foreign-path-agy-folder');
    eq([thrown({ configured: foreign, platform: plat }), thrown({ configured: agyLocal, platform: plat }), thrown({ configured: folder, platform: plat })],
      [`${agySaid(foreign, 'does not exist')} ${NOTE}`, agySaid(agyLocal, 'does not exist'), agySaid(folder, 'is a folder')],
      'Antigravity: the note follows a program that does not exist and is another machine\'s, not one on this machine or a folder');
    if (homeCounts) {
      eq(thrown({ configured: homeForeign, platform: plat, home: tmp('foreign-path-agy-home') }), `${agySaid(homeForeign, 'does not exist')} ${NOTE}`,
        'Antigravity: a program in a home folder that is not here gets the note');
    } else note('Antigravity: the home-folder case is checked off Windows, with no such home folder here');
  }

  /* Claude Code. */
  {
    const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
    const cwd = tmp('foreign-path-claude-cwd');
    const claudeSaid = (p) => `Claude Code could not be started: ${p} does not exist. Set "program" in the Missing channel of the agentTower.chat.claude.channels setting to the path of the claude program, or remove it to use the one Agent Tower finds.`;
    const endOf = async (program) => {
      const e = createEngine({ env: { ...process.env }, storageDir: tmp('foreign-path-claude-store'), channels: () => [{ name: 'Missing', program, args: [], env: {} }], log: () => {} });
      try {
        const d = await e.createSession(cwd, {});
        const end = await Promise.race([d.send('hi'), wait(10000).then(() => null)]);
        return end && end.error ? end.error.message : end;
      } finally { await e.dispose(); }
    };
    const paths = [foreign, local, ...(homeCounts ? [homeForeign] : [])];
    eq(await Promise.all(paths.map(endOf)), paths.map((p) => (p === local ? claudeSaid(p) : `${claudeSaid(p)} ${NOTE}`)),
      'Claude Code: the turn ends saying the program does not exist, with the note only for another machine\'s path');
  }
};
