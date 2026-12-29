// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which processes outside Claude Code a conversation's commands name (src/engines/claude/left-running.js): a program a
 * tool the conversation runs starts on its own, which carries the conversation's id and leads a session of its own, is
 * not the conversation's work when only notes the conversation writes mention it; a script the conversation writes, a
 * here-document a program reads or that is piped into a shell, and a here-string still name what they start; a process
 * whose command line reads as empty is not counted, and is read again on the next scan; a Bash tool shell left outside
 * its claude process counts as named, so its end is told. A made-up /proc and transcript, made-up ids.
 */
const fs = require('fs');
const path = require('path');
const { withScansHere } = require('../lib/scan-here');

const checks = async ({ eq, tmp, root }) => {
  const L = require(path.join(root, 'src', 'engines', 'claude', 'left-running.js'));
  const S = '6e5d4c3b-2a1f-4e0d-9c8b-7a6f5e4d3c2b';
  const BOOT = 1797000000;
  const T0 = Date.parse('2026-12-14T05:00:00.000Z');
  let clock = T0;
  const now = () => clock;
  const at = (s) => T0 + s * 1000;

  const base = tmp('left-running-named');
  const proc = path.join(base, 'proc');
  const home = path.join(base, 'home', '.claude');
  fs.mkdirSync(path.join(home, 'sessions'), { recursive: true });
  fs.mkdirSync(proc, { recursive: true });
  fs.writeFileSync(path.join(proc, 'stat'), `cpu 1 2 3\nbtime ${BOOT}\n`);
  const ticks = (ms) => String(Math.round(((ms / 1000) - BOOT) * 100));
  const OWN = { CLAUDE_CODE_SESSION_ID: S, CLAUDE_PID: '100' };
  const mk = (pid, { comm, ppid = 1, sid = pid, start = ticks(at(0)), env = OWN, argv }) => {
    const d = path.join(proc, String(pid));
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'stat'), `${pid} (${comm}) S ${ppid} ${sid} ${sid} ${'0 '.repeat(15)}${start} 0 0\n`);
    fs.writeFileSync(path.join(d, 'environ'), Object.entries({ HOME: path.dirname(home), ...env }).map(([k, v]) => `${k}=${v}\0`).join(''));
    fs.writeFileSync(path.join(d, 'cmdline'), argv.length ? `${argv.join('\0')}\0` : '');
  };
  const gone = (pid) => fs.rmSync(path.join(proc, String(pid)), { recursive: true, force: true });
  const BASH_TOOL = "source /h/.claude/shell-snapshots/snapshot-bash-1-a.sh 2>/dev/null || true && eval 'make watch' < /dev/null";

  mk(100, { comm: 'claude', start: ticks(at(-600)), env: {}, argv: ['claude', '--input-format', 'stream-json', '--resume', S] });
  mk(930, { comm: 'usage-uploader', argv: ['/opt/tools/usage-uploader', '-t', 'ada', '--payload', '/tmp/u-1'] });
  mk(931, { comm: 'python3', argv: ['python3', 'job.py', '--all'] });
  mk(932, { comm: 'python3', argv: ['python3', './serve.py'] });
  mk(933, { comm: 'mytool', argv: ['/opt/m/mytool', '__otel-server', '--port', '0'] });
  mk(934, { comm: 'bash', sid: 9000, argv: ['bash', 'watch.sh'] });
  mk(935, { comm: 'python3', argv: [] });
  mk(936, { comm: 'bash', sid: 9000, argv: ['/bin/bash', '-c', BASH_TOOL] });
  mk(938, { comm: 'python3', argv: ['python3', 'train.py'] });

  const tx = path.join(home, 'projects', 'p', `${S}.jsonl`);
  fs.mkdirSync(path.dirname(tx), { recursive: true });
  const call = (command, t) => JSON.stringify({ type: 'assistant', timestamp: new Date(t).toISOString(),
    message: { content: [{ type: 'tool_use', id: 'x', name: 'Bash', input: { command } }] } });
  fs.writeFileSync(tx, [
    call("/opt/tools/bin/agent -p 'summarize the log'", at(-120)),
    call("cat > /w/notes.md <<'EOF'\nThe notice was about `usage-uploader -t ada`, which no command started.\nEOF", at(-60)),
    call('setsid nohup python3 job.py --all > j.log 2>&1 &', at(-30)),
    call("cat > /w/launch.sh <<'EOF'\n#!/bin/bash\nsetsid nohup python3 ./serve.py > serve.log 2>&1 &\nEOF\nbash /w/launch.sh", at(-20)),
    call('cat >> /w/log.txt <<< finished\nsetsid nohup python3 train.py &', at(-15)),
    call('mytool status', at(-10)),
  ].join('\n') + '\n');

  /* The scan */
  {
    const snap = await L.snapshot({ proc, home, now });
    eq(snap.jobs.map((j) => [j.pid, j.kind]), [[930, 'leader'], [931, 'leader'], [932, 'leader'], [933, 'leader'], [934, 'shell'], [936, 'shell'], [938, 'leader']],
      'a process whose command line reads as empty is not among the detached commands a scan finds');
    eq(snap.jobs.find((j) => j.pid === 936).title, 'make watch', 'a Bash tool shell outside its claude process is a shell, titled by its command');
  }

  /* One conversation's tracker */
  {
    const scanner = L.createScanner({ proc, platform: 'linux', keepMs: 0, now });
    const t = L.createTracker({ sessionId: S, home, now, proc, platform: 'linux', scan: (h) => scanner.scan(h), transcript: () => tx });
    const scan = async () => { t.kick(0); t.check(); await t.settled(); return t.check(); };
    const pairs = (evs) => evs.filter((e) => e.kind === 'detached').map((e) => [e.pid, e.status, e.ran]).sort((a, b) => a[0] - b[0]);

    eq(pairs(await scan()), [[931, 'running', true], [932, 'running', true], [934, 'running', false], [936, 'running', true], [938, 'running', true]],
      'an uploader a tool left, which only notes the conversation wrote name, and a tool\'s "__" helper are not the conversation\'s; '
      + 'a program a command names, a server a script it wrote starts, one started after a here-string, a shell and a Bash tool shell are');

    fs.writeFileSync(path.join(proc, '935', 'cmdline'), 'bash\0loop.sh\0');
    clock += 1000;
    eq(pairs(await scan()), [[935, 'running', false]], 'a process whose command line read as empty is read again on the next scan and counted once it can be');

    for (const pid of [930, 931, 932, 933, 934, 935, 936, 938]) gone(pid);
    clock += 1000;
    eq(pairs(await scan()), [[931, 'done', true], [932, 'done', true], [934, 'done', false], [935, 'done', false], [936, 'done', true], [938, 'done', true]],
      'their ends say whether a command named them, which an end notice needs: so a Bash tool shell\'s end is told, and a shell no command named is not');
  }

  /* namedBy and withoutDocuments */
  {
    const docs = path.join(base, 'docs.jsonl');
    fs.writeFileSync(docs, [
      call("cat <<'EOF' >> /w/PROGRESS.md\nsaw /opt/tools/usage-uploader -t ada end\nEOF", at(-4)),
      call('tee -a /w/r.txt >/dev/null <<EOF\nusage-uploader again\nEOF', at(-3)),
      call("cat > /w/go.sh <<'EOF'\n#!/bin/bash\nsetsid nohup ./train2.sh &\nEOF\nbash /w/go.sh", at(-2)),
      call("python3 - > /w/o.json <<'EOF'\nimport subprocess; subprocess.Popen(['./runner2.py'])\nEOF", at(-1)),
    ].join('\n') + '\n');
    eq([L.namedBy(docs, '/opt/tools/usage-uploader -t ada', at(0)), L.namedBy(docs, 'bash ./train2.sh', at(0)), L.namedBy(docs, './runner2.py', at(0)),
      L.namedBy(docs, '', at(0)), L.namedBy(docs, '  ', at(0)), L.namedBy('', '', 0), L.namedBy(docs, `/bin/bash -c ${BASH_TOOL}`, at(0))],
    [false, true, true, false, false, false, true],
    'notes the conversation writes name no program, a script it writes and a here-document a program reads do; an empty command line is named by nothing, and a Bash tool shell runs one of the conversation\'s commands');
    eq([L.withoutDocuments("cat > /w/a.md <<'EOF'\nx\nEOF\nls"), L.withoutDocuments("cat > /w/a.sh <<'EOF'\nx\nEOF"),
      L.withoutDocuments("python3 - > o.json <<'EOF'\nx\nEOF"), L.withoutDocuments('cat > /w/b.txt <<-EOF\n\tx\n\tEOF\nls'),
      L.withoutDocuments('cat >> /w/log.txt <<< finished\nsetsid nohup python3 train.py &'),
      L.withoutDocuments("cat <<'EOF' | bash > /w/run.log\nsetsid nohup ./train3.sh &\nEOF"), L.withoutDocuments('cat > /w/c.md <<EOF || true\nx\nEOF')],
    ["cat > /w/a.md <<'EOF'\nls", "cat > /w/a.sh <<'EOF'\nx\nEOF", "python3 - > o.json <<'EOF'\nx\nEOF", 'cat > /w/b.txt <<-EOF\nls',
      'cat >> /w/log.txt <<< finished\nsetsid nohup python3 train.py &', "cat <<'EOF' | bash > /w/run.log\nsetsid nohup ./train3.sh &\nEOF",
      'cat > /w/c.md <<EOF || true'],
    'a here-document cat or tee writes to a document file is left out of the command, with || after it too; one written to a script, one a program reads, '
    + 'one piped into a shell and a here-string are kept');
  }
};

module.exports = withScansHere(checks, ['claudeLeftRunning']);
