// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A `node --test` reporter that gives each test file a time limit of its own (test/lib/file-limits.js says how it is
 * set and how a run loads this). It prints nothing for a file that ends in time. For a file that does not, once its
 * limit is up it ends the file's process and every process under it, and the file then fails as one whose process
 * was killed; before that it prints, each line a TAP comment:
 *
 *   # file limits: <file> did not end within its limit of <n> s (how the limit was set) ...
 *   #   tests started and not finished: the tests of the file it had heard start and not end
 *   #   its last output: the last lines the file printed
 *   #   what kept its event loop going: from the file's process (test/lib/file-limits-preload.js), or that it did not
 *   #     answer, which a main thread stuck in a synchronous call does not
 *   #   its main thread: the system call it is in and where the kernel has it waiting (Linux)
 *   #   the processes it started: those ended with it
 *
 * What a file's tests do reaches the reporter only as `node --test` hands it on: in the order the files were given,
 * each file's once the files before it have ended, and none at all from a main thread stuck in a synchronous call,
 * which does not send even the tests it finished. So the line of the tests started says when the file's reports were
 * still held behind a file before it, and "none" there says only that the reporter heard of none. At the end of the
 * run it adds the time of each file that passed to this machine's record, and takes out the record of each file that
 * ran out of its limit.
 */
const fs = require('fs');
const path = require('path');
const limits = require('./file-limits');

const OUTPUT_LINES = 8;
const OUTPUT_LINE_CHARS = 300;
const POLL_MS = 200;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readText = (f) => { try { return fs.readFileSync(f, 'utf8').trim(); } catch (_) { return ''; } };

/* The tests of a file still running, as they read: a chain when each runs inside the one before it. `ahead` is a file
   before it that had not ended, behind which its reports were held. */
function runningOf(running, finished, ahead) {
  const held = ahead ? `; its reports were still held behind ${ahead}, which had not ended` : '';
  if (!running.length && finished) return `none: the ${finished === 1 ? 'test' : `${finished} tests`} it started had ended, and what kept it going was left after them`;
  if (!running.length) return `none the reporter heard of${held}`;
  const chain = running.every((r, i) => r.nesting === running[0].nesting + i);
  return `${running.map((r) => JSON.stringify(r.name)).join(chain ? ' > ' : ', ')}${held}`;
}

/* What keeps a file's event loop going, from its report, or why there is none. */
function keptBy(report, pid) {
  if (!pid) return 'not asked: its process did not say its pid';
  if (!report) return `no report within ${limits.secs(limits.REPORT_WAIT_MS)} of the limit: its main thread ran no timer, so it is stuck in a synchronous call or had not started`;
  const kinds = report.resources.map(([k, n]) => (n > 1 ? `${n} ${k}` : k));
  const parts = [kinds.length ? kinds.join(', ') : 'nothing process.getActiveResourcesInfo() lists'];
  if (report.handles.length) parts.push(`handles: ${report.handles.join(', ')}`);
  return parts.join('; ');
}

/* Ends the file of `st` once its limit is up, and returns the lines that say what it was doing. `ahead` as above. */
async function endFile(st, ahead) {
  const slot = limits.slotOf(limits.meetingDir(process.pid), st.key);
  const said = Number(readText(`${slot}.pid`));
  const pid = said > 0 ? said : limits.childFor(st.file);
  let report = null;
  for (const until = Date.now() + limits.REPORT_WAIT_MS; pid && Date.now() < until; await sleep(POLL_MS)) {
    const text = readText(`${slot}.report.json`);
    if (text) { try { report = JSON.parse(text); } catch (_) { report = null; } break; }
  }
  const thread = pid ? limits.mainThread(pid) : '';
  const under = pid ? limits.descendants(pid) : [];
  if (pid) limits.endTree(pid, under);
  const lines = [
    `file limits: ${st.key} did not end within its limit of ${limits.secs(st.limit.ms)} (${st.limit.why})`
      + `${pid ? `; its process ${pid} and the processes under it were ended` : '; its process could not be found: test/lib/file-limits-preload.js was not loaded with --require, or the process never ran JavaScript'}`,
    `  tests started and not finished: ${runningOf(st.running, st.finished, ahead)}`,
    `  its last output: ${st.output.length ? st.output.join(' / ') : 'none'}`,
    `  what kept its event loop going: ${keptBy(report, pid)}`,
  ];
  if (thread) lines.push(`  its main thread: ${thread}`);
  if (under.length) lines.push(`  the processes it started: ${under.map((p) => `${p.pid} ${p.command}`).join(', ')}`);
  return lines.map((l) => `# ${l}\n`).join('');
}

module.exports = async function* fileLimits(source) {
  const dir = limits.meetingDir(process.pid);
  try { fs.mkdirSync(dir, { recursive: true }); } catch (_) { /* the files' processes then say nothing */ }
  const record = limits.readRecord();
  const files = new Map();
  const passed = {};
  const over = [];
  const queue = [];
  let wake = null;
  let ending = 0;
  const push = (item) => { queue.push(item); if (wake) { const w = wake; wake = null; w(); } };
  (async () => {
    try { for await (const e of source) push({ e }); } catch (err) { push({ text: `# file limits: the reporter stopped reading the run: ${err && err.message}\n` }); }
    push({ end: true });
  })();

  /* The files in the order they started, each in `files` until its own test ends, then in `ended`: a file's reports
     held behind another come after its own end, and are not a file starting. */
  const started = [];
  const ended = new Set();
  const stateOf = (d) => files.get(path.resolve(d.file || ''));
  function take(e) {
    const d = e.data || {};
    if (e.type === 'test:dequeue') {
      const file = path.resolve(d.file || '');
      if (ended.has(file)) return;
      const st = files.get(file);
      if (st) { st.running.push({ name: d.name, nesting: d.nesting }); return; }
      /* The first a run hears of a file is the test that stands for the whole file. */
      const key = limits.keyOf(file);
      const fresh = { file, key, name: d.name, running: [], finished: 0, output: [], over: false, limit: limits.limitOf(limits.usualOf(record, key)) };
      fresh.timer = setTimeout(() => {
        fresh.over = true;
        over.push(key);
        ending++;
        const ahead = started.slice(0, started.indexOf(file)).find((f) => !ended.has(f));
        endFile(fresh, ahead && limits.keyOf(ahead)).then((text) => push({ text }), (err) => push({ text: `# file limits: ${key} ran out of its limit, and ending it failed: ${err && err.message}\n` }))
          .finally(() => { ending--; push({}); });
      }, fresh.limit.ms);
      fresh.timer.unref();
      files.set(file, fresh);
      started.push(file);
    } else if (e.type === 'test:complete') {
      const st = stateOf(d);
      if (!st) return;
      if (d.nesting === 0 && d.name === st.name) {
        clearTimeout(st.timer);
        files.delete(st.file);
        ended.add(st.file);
        if (!st.over && d.details && d.details.passed && typeof d.details.duration_ms === 'number') passed[st.key] = d.details.duration_ms;
        return;
      }
      st.finished++;
      for (let i = st.running.length - 1; i >= 0; i--) if (st.running[i].name === d.name && st.running[i].nesting === d.nesting) { st.running.splice(i, 1); break; }
    } else if (e.type === 'test:stdout' || e.type === 'test:stderr') {
      const st = stateOf(d);
      if (!st || typeof d.message !== 'string') return;
      for (const line of d.message.split(/\r?\n/)) if (line.trim()) st.output.push(line.slice(0, OUTPUT_LINE_CHARS));
      st.output.splice(0, Math.max(0, st.output.length - OUTPUT_LINES));
    }
  }

  let sourceDone = false;
  for (;;) {
    while (!queue.length) await new Promise((r) => { wake = r; });
    const item = queue.shift();
    if (item.e) { try { take(item.e); } catch (err) { yield `# file limits: an event it could not read: ${err && err.message}\n`; } }
    if (item.text) yield item.text;
    if (item.end) sourceDone = true;
    if (sourceDone && !ending && !queue.length) break;
  }
  for (const st of files.values()) clearTimeout(st.timer);
  const failed = limits.writeRecord(passed, over);
  if (failed) yield `# file limits: the time of the files was not recorded in ${limits.recordFile()}: ${failed}\n`;
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { /* left for the OS */ }
};
