// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The crontab lines that start the conversation host with no window (src/agent-host/crontab.js): what they say and how
 * cron and sh read them; only the lines of one folder are added and removed, every other byte of the table staying as
 * it was; a table with no newline at its end, an empty one, one with part of the lines; what the crontab program's
 * failures say; and the refusal that keeps a test, or any run whose HOME or folder is not the account's, off the
 * user's real crontab, before the program is run at all. No check here runs the real crontab program.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root }) => {
  const C = require(path.join(root, 'src', 'agent-host', 'crontab.js'));
  const ID = '0123456789abcdef';
  const OTHER = 'fedcba9876543210';
  const LAUNCHER = '/home/someone/.agent-tower/bin/start-host';
  const lines = C.linesFor({ launcher: LAUNCHER, id: ID });
  const otherLines = C.linesFor({ launcher: '/srv/elsewhere/.agent-tower/bin/start-host', id: OTHER });

  eq(lines, [
    "@reboot /bin/sh '/home/someone/.agent-tower/bin/start-host' boot 0123456789abcdef # agent-tower autostart 0123456789abcdef",
    "* * * * * /bin/sh '/home/someone/.agent-tower/bin/start-host' minute 0123456789abcdef # agent-tower autostart 0123456789abcdef",
  ], 'the two lines: one at boot, one every minute, each running the launcher through /bin/sh with the id that ends it as a comment');

  const entry = (text, more = {}) => {
    const table = C.memory({ text, ...more });
    return { table, e: C.entry({ table, launcher: LAUNCHER, id: ID }) };
  };
  const both = `${lines[0]}\n${lines[1]}\n`;

  {
    const { table, e } = entry(null);
    const first = await e.install();
    const state = await e.state();
    const again = await e.install();
    eq([first, state, again, table.text, table.writes.length], [{ ok: true, changed: true }, { ok: true, state: 'installed' }, { ok: true, changed: false }, both, 1],
      'with no table (crontab -l: no crontab for the user) the two lines make it, and installing again writes nothing and adds no line');
    const gone = await e.remove();
    eq([gone, table.text, table.writes[1], await e.state()], [{ ok: true, changed: true }, null, null, { ok: true, state: 'absent' }],
      'removing them from a table that held only them removes the table (crontab -r), as there was none before');
    eq([await e.remove(), table.writes.length], [{ ok: true, changed: false }, 2], 'removing them again writes nothing');
  }

  {
    /* Bytes that are not UTF-8 (0xE9 alone), a CRLF line, odd spacing, a % cron reads, blank lines, a comment, and the
       lines of another folder of Agent Tower's files. */
    const user = `MAILTO=someone@example.com\n# my jobs\n\n0 3 * * *   /usr/bin/backup  --all   # nightly\n*/5 * * * * echo "50\\% caf\xe9" >> /tmp/x\r\n${otherLines[0]}\n${otherLines[1]}\n`;
    const { table, e } = entry(user);
    await e.install();
    const installed = table.text;
    await e.install();
    await e.remove();
    eq([installed, table.writes.length, table.text], [user + both, 2, user],
      'the lines go after the user\'s own, which stay byte for byte, as do another folder\'s lines; removing them gives back the table as it was');
  }

  {
    const user = '0 3 * * * /usr/bin/backup';
    const { table, e } = entry(user);
    await e.install();
    const installed = table.text;
    eq([installed, await e.state()], [`${user}\n${lines[0]} +newline\n${lines[1]}\n`, { ok: true, state: 'installed' }],
      'a table whose last line has no newline gets one before the lines, so that the user\'s last line keeps to itself, and the first line says so');
    await e.remove();
    eq(table.text, user, 'removing the lines takes that newline away again: the table is the bytes it was before');

    const later = entry(`${installed}1 1 * * * /usr/bin/later\n`);
    await later.e.remove();
    eq(later.table.text, `${user}\n1 1 * * * /usr/bin/later\n`, 'a line the user added after them keeps the newline that now ends the line before it');
  }

  {
    const { table, e } = entry(`5 5 * * * x\n${lines[1]}\n`);
    const partial = await e.state();
    await e.install();
    const own = table.text.split('\n').filter((l) => l.includes(`# agent-tower autostart ${ID}`));
    eq([partial, own, table.text.startsWith('5 5 * * * x\n')], [{ ok: true, state: 'partial' }, lines, true],
      'a table with one of the lines is partial; installing leaves each line once, after the user\'s');

    const old = C.linesFor({ launcher: '/old/place/.agent-tower/bin/start-host', id: ID });
    const moved = entry(`${old[0]}\n${old[1]}\n`);
    eq(await moved.e.state(), { ok: true, state: 'partial' }, 'lines of this id that run another launcher are not the entry');
    await moved.e.install();
    eq(moved.table.text, both, 'installing puts the lines in their place');

    const twice = entry(`${lines[0]}\n${lines[1]}\n${lines[1]}\n`);
    eq(await twice.e.state(), { ok: true, state: 'partial' }, 'a line twice is not the entry either');
  }

  {
    const odd = '/tmp/a b/it\'s 100%/.agent-tower/bin/start-host';
    const [, minute] = C.linesFor({ launcher: odd, id: ID });
    eq(minute, `* * * * * /bin/sh '/tmp/a b/it'\\''s 100\\%/.agent-tower/bin/start-host' minute ${ID} # agent-tower autostart ${ID}`,
      'a path with a space, a quote and a % is quoted for sh, and its % escaped for cron');
    const made = C.linesFor({ launcher: '/home/zo\u00e9/.agent-tower/bin/start-host', id: ID });
    eq(Buffer.from(made[0], 'latin1').toString('utf8').includes('/home/zo\u00e9/'), true, 'a path that is not ASCII is written as its UTF-8 bytes');
    if (process.platform === 'win32') note('how sh reads a crontab line is checked where there is a sh');
    else {
      /* What cron hands sh: the command, its \% back to %; the launcher here only says how it was called. */
      const top = tmp('crontab-quoting');
      const launcher = path.join(top, 'a b', 'it\'s 100%', '.agent-tower', 'bin', 'start-host');
      fs.mkdirSync(path.dirname(launcher), { recursive: true });
      const said = path.join(top, 'said');
      fs.writeFileSync(launcher, `printf '%s|%s|%s\\n' "$0" "$1" "$2" > ${JSON.stringify(said)}\n`);
      const line = C.linesFor({ launcher, id: ID })[1];
      const command = Buffer.from(line, 'latin1').toString('utf8').replace(/^\* \* \* \* \* /, '').replace(/\\%/g, '%');
      const r = cp.spawnSync('/bin/sh', ['-c', command], { encoding: 'utf8' });
      eq([r.status, fs.readFileSync(said, 'utf8')], [0, `${launcher}|minute|${ID}\n`], 'sh, given the line\'s command as cron gives it, runs the launcher at that path with its two arguments');
    }
    const relative = C.entry({ table: C.memory(), launcher: 'bin/start-host', id: ID });
    const newline = C.entry({ table: C.memory(), launcher: '/a\nb/start-host', id: ID });
    const r1 = await relative.install();
    const r2 = await newline.state();
    eq([r1.ok, /^path: /.test(r1.reason), r2.ok, /^path: /.test(r2.reason)], [false, true, false, true], 'a relative path, or one with a newline, cannot be named: the reason starts with "path"');
  }

  {
    /* The real table, its program a stand-in that answers what crontab answers. HOME and the folder are the account's,
       here an invented one, so that it runs. */
    const HOME = '/home/someone';
    const own = { base: `${HOME}/.agent-tower`, env: { HOME }, home: HOME };
    const answering = (answers) => {
      const calls = [];
      return { calls, run: async (command, args, input) => { calls.push([command, args, input]); return answers.shift(); } };
    };
    const reading = async (answer) => C.real({ ...own, run: answering([answer]).run }).read();
    eq(await reading({ code: 1, stdout: '', stderr: 'no crontab for someone\n' }), { ok: true, text: null }, 'crontab -l saying "no crontab for" with exit 1 is no table');
    eq(await reading({ code: 0, stdout: 'x\n', stderr: '' }), { ok: true, text: 'x\n' }, 'crontab -l\'s output is the table');
    eq(await reading({ code: null, stdout: '', stderr: '', error: Object.assign(new Error('spawn crontab ENOENT'), { code: 'ENOENT' }) }),
      { ok: false, reason: 'crontab-missing: there is no crontab program on PATH' }, 'no crontab program: the reason says so');
    eq(await reading({ code: 1, stdout: '', stderr: 'You (someone) are not allowed to use this program (crontab)\nSee crontab(1) for more information\n' }),
      { ok: false, reason: 'denied: You (someone) are not allowed to use this program (crontab)' }, 'a user cron.deny lists (or cron.allow leaves out) is denied, with what crontab said');
    eq(await reading({ code: 1, stdout: '', stderr: 'You (someone) are not allowed to access to (crontab) because of pam configuration.\n' }).then((r) => r.reason.split(':')[0]),
      'denied', 'one PAM keeps out is denied too');
    eq(await reading({ code: 2, stdout: '', stderr: 'crontab: something else\n' }), { ok: false, reason: 'crontab-failed: crontab -l: crontab: something else' },
      'another non-zero exit is crontab-failed, with its first line');
    eq(await reading({ code: null, stdout: '', stderr: '', error: Object.assign(new Error('crontab -l took longer than 15000 ms'), { code: 'ETIMEDOUT' }) }),
      { ok: false, reason: 'timeout: crontab -l took longer than 15000 ms' }, 'a crontab that does not answer is a timeout');

    const a = answering([{ code: 0, stdout: '', stderr: '' }, { code: 1, stdout: '', stderr: "new crontab file is missing newline before EOF, can't install.\n" },
      { code: 1, stdout: '', stderr: 'no crontab for someone\n' }]);
    const t = C.real({ ...own, run: a.run });
    const w = [await t.write('a\n'), await t.write('b'), await t.write(null)];
    eq([w, a.calls], [[{ ok: true }, { ok: false, reason: "crontab-failed: crontab -: new crontab file is missing newline before EOF, can't install." }, { ok: true }],
      [['crontab', ['-'], 'a\n'], ['crontab', ['-'], 'b'], ['crontab', ['-r'], null]]],
    'a table goes to crontab - on its standard input, a refusal is said, and removing a table there is none of is no failure');

    const flow = answering([{ code: 1, stdout: '', stderr: 'no crontab for someone\n' }, { code: 0, stdout: '', stderr: '' }]);
    const real = C.entry({ table: C.real({ ...own, run: flow.run }), launcher: LAUNCHER, id: ID });
    eq([await real.install(), flow.calls], [{ ok: true, changed: true }, [['crontab', ['-l'], null], ['crontab', ['-'], both]]],
      'installing reads the table, then writes it whole with the lines added');

    /* The program run for real, a missing one and a stand-in for one that cron.deny refuses. */
    const missing = await C.real({ ...own, command: path.join(tmp('crontab-missing'), 'crontab') }).read();
    eq([missing.ok, missing.reason.split(':')[0]], [false, 'crontab-missing'], 'a crontab program that is not there, run for real, is crontab-missing');
    if (process.platform === 'win32') note('a crontab that refuses is checked where a shell script can stand in for it');
    else {
      const bin = tmp('crontab-deny');
      const stand = path.join(bin, 'crontab');
      fs.writeFileSync(stand, '#!/bin/sh\necho "You (someone) are not allowed to use this program (crontab)" >&2\necho "See crontab(1) for more information" >&2\nexit 1\n', { mode: 0o755 });
      const denied = await C.real({ ...own, command: stand }).read();
      eq(denied, { ok: false, reason: 'denied: You (someone) are not allowed to use this program (crontab)' }, 'and a crontab that cron.deny refuses, run for real, is denied');
      const echo = await C.runCommand(process.execPath, ['-e', 'process.stdin.pipe(process.stdout)'], 'caf\xe9\n');
      eq([echo.code, echo.stdout], [0, 'caf\xe9\n'], 'what goes to crontab and comes back from it keeps its bytes');
    }
  }

  {
    /* The refusal: a spy for the program, which must never be run where it is refused. */
    const HOME = '/home/someone';
    const spyOn = () => { const calls = []; return { calls, run: async (...a) => { calls.push(a); return { code: 0, stdout: '', stderr: '' }; } }; };
    const tryWith = async (o) => {
      const s = spyOn();
      const t = C.real({ base: `${HOME}/.agent-tower`, home: HOME, ...o, run: s.run });
      const r = await t.read();
      const w = await t.write('x\n');
      return [r.ok, w.ok, (r.reason || '').split(':')[0], s.calls.length];
    };
    eq(await tryWith({ env: { HOME } }), [true, true, '', 2], 'with the account\'s HOME and its ~/.agent-tower, the real crontab is run');
    eq(await tryWith({ env: { HOME, NODE_TEST_CONTEXT: 'child-v8' } }), [false, false, 'guarded', 0], 'in a process a test runner started it is not run at all');
    eq(await tryWith({ env: { HOME, NODE_TEST_CONTEXT: 'child-v8', [C.TEST_MACHINE]: '1' } }), [false, false, 'guarded', 0], 'not even with the test machine flag');
    eq(await tryWith({ env: { HOME: '/tmp/a-test-home' } }), [false, false, 'guarded', 0], 'with another HOME, as a test sets, it is not run: moving HOME does not move the crontab');
    eq(await tryWith({ env: {} }), [false, false, 'guarded', 0], 'with no HOME it is not run');
    eq(await tryWith({ env: { HOME }, base: '/tmp/a-test-base' }), [false, false, 'guarded', 0], 'for a folder other than ~/.agent-tower it is not run');
    eq(await tryWith({ env: { HOME }, home: '' }), [false, false, 'guarded', 0], 'when the account\'s home folder is not known it is not run');
    eq(await tryWith({ env: { HOME: '/tmp/a-test-home', [C.TEST_MACHINE]: '1' }, base: '/tmp/a-test-base' }), [true, true, '', 2],
      'on a test machine AGENT_TOWER_TEST_MACHINE=1 lets another HOME and folder through');
    eq(await tryWith({ env: { HOME, [C.TEST_MACHINE]: 'yes' }, base: '/tmp/a-test-base' }), [false, false, 'guarded', 0], 'the flag is 1, nothing else');
    {
      /* The same judgement on Windows, which keeps a test off the user's scheduled tasks (schtasks.js). */
      const WIN = 'C:\\Users\\Someone';
      const win = (o) => C.refusal({ base: `${WIN}\\.agent-tower`, home: WIN, platform: 'win32', what: 'the task list', ...o }).split(':')[0];
      eq([win({ env: { USERPROFILE: WIN } }), win({ env: { USERPROFILE: 'c:\\users\\someone\\' }, base: 'C:\\USERS\\SOMEONE\\.Agent-Tower' }),
        win({ env: { HOME: WIN } }), win({ env: { USERPROFILE: 'C:\\Temp\\test-home' } }), win({ env: { USERPROFILE: WIN }, base: 'C:\\Temp\\base' }),
        win({ env: { USERPROFILE: 'C:\\Temp\\test-home', [C.TEST_MACHINE]: '1' }, base: 'C:\\Temp\\base' }), win({ env: { USERPROFILE: WIN, NODE_TEST_CONTEXT: 'child-v8', [C.TEST_MACHINE]: '1' } })],
      ['', '', 'guarded', 'guarded', 'guarded', '', 'guarded'],
      'on Windows the home folder is USERPROFILE\'s, told apart without regard to case or a trailing separator; HOME does not stand for it, and the rest is as elsewhere');
      eq(C.refusal({ base: `${WIN}\\.agent-tower`, home: WIN, platform: 'win32', what: 'the task list', env: { USERPROFILE: 'C:\\Temp\\x' } }),
        'guarded: USERPROFILE is not the account\'s home folder; AGENT_TOWER_TEST_MACHINE=1 lets a test machine through', 'and says so');
    }
    {
      const top = tmp('crontab-linked-home');
      const real = path.join(top, 'real-home');
      fs.mkdirSync(path.join(real, '.agent-tower'), { recursive: true });
      fs.symlinkSync(real, path.join(top, 'link'));
      const s = spyOn();
      const r = await C.real({ base: path.join(top, 'link', '.agent-tower'), env: { HOME: path.join(top, 'link') }, home: real, run: s.run }).read();
      eq([r.ok, s.calls.length], [true, 1], 'a HOME that is a link to the account\'s home folder is that folder');
    }
    {
      /* This suite's own process: the harness moved HOME into a temporary folder, as every test does. */
      const s = spyOn();
      const r = await C.real({ base: path.join(tmp('crontab-suite'), '.agent-tower'), run: s.run }).read();
      eq([r.ok, (r.reason || '').split(':')[0], s.calls.length], [false, 'guarded', 0], 'in this suite\'s own environment the real crontab is refused before it is run');
    }
  }

  {
    const dir = tmp('crontab-file');
    const f = C.file(path.join(dir, 'crontab'));
    const before = await f.read();
    await f.write('caf\xe9\n');
    const bytes = fs.readFileSync(path.join(dir, 'crontab'));
    const after = await f.read();
    await f.write(null);
    eq([before, [...bytes], after, fs.existsSync(path.join(dir, 'crontab')), await f.write(null)],
      [{ ok: true, text: null }, [0x63, 0x61, 0x66, 0xe9, 0x0a], { ok: true, text: 'caf\xe9\n' }, false, { ok: true }],
      'the file table: no file is no table, its bytes are the table\'s, and removing it twice is no failure');
    const failing = C.memory({ text: 'x\n', fail: { write: 'denied: no' } });
    const e = C.entry({ table: failing, launcher: LAUNCHER, id: ID });
    eq([await e.install(), failing.text], [{ ok: false, reason: 'denied: no' }, 'x\n'], 'a table that refuses the write keeps what it had, and the reason is given back');
    const throwing = C.entry({ table: { read: async () => { throw new Error('broken'); }, write: async () => ({ ok: true }) }, launcher: LAUNCHER, id: ID });
    eq(await throwing.state(), { ok: false, reason: 'crontab-failed: broken' }, 'a table that throws is a reason, not a throw');
  }
};
