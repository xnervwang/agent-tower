// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notice that a command an OpenCode conversation left running detached is no longer running, for
 * test/vscode/chat/run.js on the run's fake backend, on Linux, the one system where Agent Tower lists such commands.
 * A turn of the conversation makes a shell call that names a script; the step then starts that script and another one
 * no call names, each in a session of its own and carrying the conversation's OPENCODE_SESSION_ID, as `setsid nohup`
 * from OpenCode's shell leaves a command, and has the window read /proc again at once (api.test.rescanDetached(): a
 * reading serves for two seconds, and the turns here end sooner than that after one another). The Agent map's tables,
 * which its pill and Table switch show, list both under Background tasks. Both are killed: once the
 * window looks again (every 30 seconds while the conversation has such commands), the conversation gets one notice in a
 * turn of its own, drawn folded as Agent Tower's card (named Agent Tower notice, its text without the opening line the
 * model reads, chat/media/chat.js CARD_HEAD), naming the script its call started and not the other, and it answers.
 */
const MAP_DIALOG = require('./map-dialog');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const oc = require('./opencode-turns');

/* The name Agent Tower's card of a notice has, in English. */
const CARD_NAME = 'Agent Tower notice';

/* In the page: the detached commands in the map's Background tasks table, Agent Tower's notices and the log's words. */
function read() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const tables = document.querySelector('#mapView .mv-tables');
  /* The table's rows of detached commands, by the key of their Stop, as lib/gap-host.js reads them. */
  const cards = tables && !tables.hidden ? [...tables.querySelectorAll('section[data-table="work"] tr.mv-row')]
    .filter((tr) => { const s = tr.querySelector('.map-stop'); return !!s && /^detached:/.test(s.dataset.key || ''); }).map(text) : [];
  const pill = document.querySelector('#background > summary');
  const notices = [...document.querySelectorAll('#log details.aside')].filter((d) => d.offsetParent !== null).map((d) => ({
    words: text(d), tower: d.matches('.tower-notice'), name: text(d.querySelector('.tn-name')), raw: (d.querySelector('.aside-text') || {}).textContent || '', line: text(d.querySelector('.tn-words')) }));
  return { status: document.body.dataset.status || '', open: !!tables && !tables.hidden, detached: cards.join('\n'), pill: pill ? text(pill) : '', notices, log: text(document.getElementById('log')) };
}

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/* t: { page, call, ext, check, shot, until, sleep } */
async function run(t) {
  const { ext, check, shot, until, sleep } = t;
  if (process.platform !== 'linux') { console.log('  note  opencode-detached-ends runs on Linux: detached commands are read from /proc'); return; }
  const c = await oc.open(t);
  if (!c) return;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-detached-'));
  const tag = Math.random().toString(36).slice(2, 8);
  const own = path.join(dir, `watch-build-${tag}.sh`);
  const other = path.join(dir, `helper-${tag}.sh`);
  for (const f of [own, other]) fs.writeFileSync(f, '#!/bin/sh\nsleep 600\n', { mode: 0o755 });
  const now = () => c.f.evaluate(read);
  const when = (ok, ms = 30000) => until(async () => { const r = await now().catch(() => null); return r && ok(r) ? r : null; }, ms, 300);
  const kids = [];
  try {
    // D1. A turn whose shell call names the script it leaves running.
    const call = { type: 'toolCall', id: `dt-${tag}`, name: 'bash', input: { command: `setsid nohup ${own} > /dev/null 2>&1 &`, description: 'Watch the build' } };
    await c.play([call, { type: 'toolResult', id: `dt-${tag}`, content: '', isError: false }], 'Watching the build.', 'Watch the build in the background.');
    check(!!await c.ended('Watching the build.'), 'the turn that starts the watcher ends', await c.state().catch(() => null));

    // D2. Both scripts start detached with the conversation's id; the map lists both.
    for (const f of [own, other]) {
      const k = cp.spawn('/bin/sh', [f], { detached: true, stdio: 'ignore', env: { ...process.env, OPENCODE_SESSION_ID: c.id } });
      k.unref();
      kids.push(k.pid);
    }
    await c.play([], 'Both are running.', 'Check on them.');
    await c.ended('Both are running.');
    await ext('return api.test.rescanDetached();');
    await until(() => c.f.evaluate(() => { const b = document.getElementById('background'); return b && !b.hidden ? true : null; }), 15000, 200);
    await MAP_DIALOG.table(c.f);
    const listed = await when((r) => r.open && r.detached.includes(path.basename(own)) && r.detached.includes(path.basename(other)), 20000);
    check(!!listed && /2 detached/.test(listed.pill), "the background pill counts both, and the Agent map's Background tasks table lists both", listed || await now());
    await MAP_DIALOG.leave(c.f);

    // D3. Both are killed; one notice comes, naming the watcher alone, and the conversation answers it.
    for (const pid of kids) { try { process.kill(-pid, 'SIGTERM'); } catch (_) { try { process.kill(pid, 'SIGTERM'); } catch (e) { /* gone */ } } }
    await until(() => (kids.every((p) => !alive(p)) ? true : null), 10000, 200);
    const told = await when((r) => r.notices.length >= 1 && r.status === 'idle' && r.log.includes('Noted.'), 120000);
    const n = told && told.notices[0];
    check(!!n && n.tower && n.name === CARD_NAME && n.raw.includes(path.basename(own)) && !n.raw.includes(path.basename(other)),
      "once the window looks again, the conversation gets one notice of Agent Tower's naming the command its call started, and not the helper no call named",
      told || await now());
    check(!!n && n.line.startsWith('No longer running: ') && !n.line.includes('left running detached') && n.line.includes(path.basename(own)) && !n.line.includes(path.basename(other)),
      'and its folded line says it is no longer running and then names that command, with nothing between', told || await now());
    await shot('opencode-detached-ends-00-told', { features: ['opencode-detached-ends'], part: oc.EDITOR,
      expect: "An OpenCode chat tab: after the reply \"Both are running.\", a folded line from Agent Tower that reads \"No longer running:\" followed by that command, then the reply \"Noted.\". No error is shown." });
    await sleep(20000);
    const after = await now();
    check(after.notices.length === 1, 'and only one notice comes', after);
  } finally {
    for (const pid of kids) { try { process.kill(-pid, 'SIGKILL'); } catch (_) { /* gone */ } }
    await c.close();
  }
}

module.exports = { run, read };
