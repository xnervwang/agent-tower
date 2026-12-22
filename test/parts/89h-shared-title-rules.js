// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rules for a new title in the shared plan_common.js (check_title and what it reads), and retitle.js --asked and
 * --suggest, run from a copy of the Claude Code plugin (which node build/copies.js makes from shared/plugin/). A title
 * record beside the plan says who set the current title; a stand-in host on a thread of the same Node process claims
 * and answers retitle requests, as docs/protocol.md "Retitle requests" says a window does.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const SID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
/* Each is refused: these go stale and cannot be part of the work's name. */
const STALE = ['Release 2026-11-30', '修复构建 2026/1/5', '修复2026-11-30', '11月30日发布', '2026年11月计划', 'Notes for Nov 30', 'Plan 3rd March',
  'Parser rewrite 50%', 'Indexer ９０％', 'WIP parser', 'Parser (done)', '【进行中】修复构建', '修复构建（已完成）', 'Fix the build - done',
  'Done: fix build', 'Fix build — finished', '修复构建：已完成', 'Parser rewrite | in progress', '[completed] Parser', 'Parser (3/5)',
  'Step 2 of 5: parser', '✅ Parser', '百分之五十的测试'];
/* Kept: here the same words name the work. */
const KEPT = ['Show done rows', '隐藏已完成', '已完成的行归档', 'Rows in progress get a timer', 'Get it done', 'Make it work in May',
  'Parser v2.1.3', 'PG 18-19 upgrade', 'JetBrains 2024.1 plugin', 'Mark as done/undone', 'Follow-up done right', 'Sign-off flow',
  'Complete rewrite of the parser', 'Done button styling', 'Q4 roadmap', '进行中的行显示计时', 'Fix 3/4 layout', 'Top 10 tasks',
  'May 2x speed', 'TODO: cache', 'Unblocked queue', 'Pending requests', 'Fix build — blocked', 'may 5 retries', 'Plan for 2026-11',
  'Parser 3/5 split'];
const YEARS = [['Release 2099-12-31', true], ['Backfill from 1900-1-1', true], ['Excel epoch 1899-12-30', false],
  ['Sentinel 2100-01-01 rows', false], ['Ticket 12026-11-30', false], ['Ver 2024.1.2 bump', false]];

module.exports = async ({ eq, note, tmp, root }) => {
  const plugin = tmp('title-rules-plugin');
  fs.cpSync(path.join(root, 'chat', 'claude-plugin', 'agent-work-plan'), plugin, { recursive: true });
  const hooks = path.join(plugin, 'hooks');
  const base = tmp('title-rules-data');
  /* The stand-in host: claims the first request that shows up, writes `answer` for it and posts the request it read. */
  const HOST = `
const { parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const path = require('path');
const C = require(path.join(workerData.hooks, 'plan_common.js'));
const P = require(path.join(workerData.hooks, 'pycompat.js'));
const { folder, answer } = workerData;
const pause = new Int32Array(new SharedArrayBuffer(4));
const end = Date.now() + 20000;
let seen = null;
while (Date.now() < end) {
  let names = [];
  try { if (fs.statSync(folder).isDirectory()) names = fs.readdirSync(folder); } catch (_) { /* not there yet */ }
  const req = names.filter((n) => n.endsWith('.json') && !n.endsWith('.result.json') && P.match(C.RETITLE_KEY, n.slice(0, -5)));
  if (req.length) {
    const key = req[0].slice(0, -5);
    const claimed = path.join(folder, key + '.claimed');
    fs.renameSync(path.join(folder, req[0]), claimed);
    seen = JSON.parse(fs.readFileSync(claimed, 'utf8'));
    C.write_atomic(path.join(folder, key + '.result.json'), JSON.stringify({ ...answer, format: 1, key, at: 1 }));
    fs.unlinkSync(claimed);
    break;
  }
  Atomics.wait(pause, 0, 0, 50);
}
parentPort.postMessage(seen);
`;
  const script = `
const { Worker } = require('worker_threads');
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const [hooks, base, sid, staleJson, keptJson, HOST] = process.argv.slice(1);
const stale = JSON.parse(staleJson);
const kept = JSON.parse(keptJson);
const C = require(path.join(hooks, 'plan_common.js'));
const compiled_at_load = C.STALE !== null;
const plan = path.join(base, sid + '.json');
const folder = path.join(base, C.RETITLE_DIR);
const now = 1764500000000;
const DAY = C.TITLE_EVERY * 1000;
const titlePath = plan.slice(0, -5) + '.title.json';

function record(by, at, title = 'Fix the build', more = {}) {
  if (by === null) {
    if (fs.existsSync(titlePath)) fs.unlinkSync(titlePath);
    return;
  }
  fs.writeFileSync(titlePath, JSON.stringify({ format: 1, title, by, at, steward: '', ...more }), 'utf8');
}

const check = (title, asked = false) => C.check_title(sid, title, base, asked, now);

const out = {};
out.stale = stale.filter((t) => !C.stale_in(t) || !check(t));
out.compiled = [compiled_at_load, C.STALE !== null];
out.kept = kept.filter((t) => C.stale_in(t) || check(t)).map((t) => [t, C.stale_in(t)]);
out.staleAsked = stale.filter((t) => C.title_fault(t, true));
out.staleSays = check('Release 2026-11-30');
out.percentSays = [check('Parser rewrite 50%'), check('Indexer 12.5% faster')];
out.width = [check('x'.repeat(32)), check('x'.repeat(33)), check('\\u4e2d'.repeat(16)), check('\\u4e2d'.repeat(17), true),
  check('  Fix   the   build  ')];
record('user', now - 5 * DAY);
out.user = [check('Port the parser'), check('Port the parser', true)];
record('self', now - 3600 * 1000);
out.self = [check('Port the parser'), check('Port the parser', true), C.utc_minute(now - 3600 * 1000), C.utc_minute(now - 3600 * 1000 + DAY)];
record('supervisor', now - DAY + 60000, 'Fix the build', { steward: 'bbbbbbbb-cccc-dddd-eeee-ffffffffffff' });
out.supervisor = check('Port the parser');
record('self', now - DAY);
out.dayOld = check('Port the parser');
record('extension', now - 60000);
out.extension = check('Port the parser');
record('someone', now - 60000);
out.unknownBy = [C.read_title(plan).by, !!check('Port the parser')];
fs.writeFileSync(titlePath, '{"format": 1, "title": "half');
out.unreadable = [C.read_title(plan), check('Port the parser')];
record(null, 0);
out.none = check('Port the parser');

/* retitle.js with args and the data folder, text on standard input; with an answer, the host on a thread takes the
   request first. Resolves to [exit status, what it printed, the request the host read]. */
async function retitle(args, text, answer = null) {
  let pending = null;
  if (answer) {
    const w = new Worker(HOST, { eval: true, workerData: { hooks, folder, answer } });
    let seen = null;
    w.on('message', (m) => { seen = m; });
    pending = new Promise((resolve) => w.on('exit', () => resolve(seen)));
    await new Promise((resolve) => w.once('online', resolve));
  }
  const env = { ...process.env, CLAUDE_CODE_SESSION_ID: sid };
  const r = cp.spawnSync(process.execPath, [path.join(hooks, 'retitle.js'), ...args, base],
    { input: Buffer.from(text, 'utf8'), env, timeout: 60000 });
  const seen = pending ? await pending : null;
  return [r.status, r.stdout.toString('utf8').trim(), seen];
}

(async () => {
  record('user', Date.now() - 5 * DAY);
  out.cmdUser = await retitle([], 'Port the parser');
  const done = { outcome: 'done', reason: '', title: 'Port the parser' };
  const got = await retitle(['--asked'], 'Port the parser', done);
  out.cmdAsked = [got[0], got[2] && got[2].asked];
  out.cmdBoth = (await retitle(['--asked', '--suggest'], 'x')).slice(0, 2);
  const titling = plan.slice(0, -5) + '.titling.json';
  out.cmdSuggest = (await retitle(['--suggest'], 'Port the parser\\nThe work moved from the build to the parser.')).slice(0, 2);
  out.titling = JSON.parse(fs.readFileSync(titling, 'utf8'));
  out.cmdAgain = (await retitle(['--suggest'], '  Port   the parser \\nSame title, another reason.')).slice(0, 2);
  out.cmdNoWhy = (await retitle(['--suggest'], 'Something else')).slice(0, 2);
  out.cmdStale = (await retitle(['--suggest'], 'Parser 50%\\nHalf done.')).slice(0, 2);
  out.cmdSame = (await retitle(['--suggest'], 'Fix the build\\nIt already says it.')).slice(0, 2);
  out.titlingAfter = JSON.parse(fs.readFileSync(titling, 'utf8')).suggested.length;

  const other = path.join(base, 'cccccccc-0000-4000-8000-cccccccccccc.json');
  out.noteFirst = C.note_suggestion(other, 'k1', 'Old', 'New', 'why', now);
  out.noteSame = C.note_suggestion(other, 'k1', 'Old', ' New ', 'other why', now + 1);
  out.noteOtherKey = C.note_suggestion(other, 'k2', 'Old', 'New', 'why', now + 2);
  C.note_renamed(other, 'k3', now + 3);
  out.noted = C.read_titling(other);
  out.recent = [C.recent_titling(other, now + 3 + 12 * 60000), C.recent_titling(other, now + 3 + 30 * 60000)];
  out.years = ${JSON.stringify(YEARS.map(([t]) => t))}.map((t) => [t, C.stale_in(t) !== null]);
  process.stdout.write(JSON.stringify(out));
})();
`;
  const r = cp.spawnSync(process.execPath, ['-e', script, hooks, base, SID, JSON.stringify(STALE), JSON.stringify(KEPT), HOST],
    { encoding: 'utf8', env: { ...process.env } });
  let got = {};
  try { got = JSON.parse(r.stdout); } catch (_) { got = { status: r.status, err: (r.stderr || '').slice(-800) }; }
  const WIDE = (w) => `the title is ${w} wide, over the limit of 32; shorten it. A CJK or full-width character or an emoji counts 2, any other character 1`;

  eq(got.compiled, [false, true], 'the stale-title patterns are compiled by the first stale_in call, not when plan_common.js is loaded');
  eq(got.stale, [], 'a date, a percentage, or a word about progress in brackets or set off by a colon, a dash or a bar is refused');
  eq(got.kept, [], 'titles that use these words in other places are kept: inside the title, after a space, or in a version or a range');
  eq(got.years, YEARS, 'a numeric date is refused only when its year is from 1900 to 2099 and its parts are not joined by dots');
  eq(got.staleAsked, [], 'the word list does not apply to a rename the user asked for');
  eq(got.staleSays, 'the title has "2026-11-30", a date, which goes stale; name the work instead', 'a stale part is named in the refusal');
  eq(got.percentSays, ['the title has "50%", a percentage, which goes stale; name the work instead',
    'the title has "12.5%", a percentage, which goes stale; name the work instead'], 'the refusal quotes the whole percentage, decimals included');
  eq(got.width, [null, WIDE(33), null, WIDE(34), null],
    'a title wider than 32 is refused with its width, also when the user asked; a CJK character counts 2 and a run of white space 1');
  eq(got.user, ['the user named this conversation, so it keeps that title until they ask for another; suggest the new title in your reply instead', null],
    'while the user\'s title stands, a rename is refused and the refusal says to suggest a title instead; one the user asked for goes ahead');
  eq(got.self && got.self.slice(0, 2), [`it renamed itself at ${got.self && got.self[2]}; unless the user asks for a new title, it can be renamed again after ${got.self && got.self[3]}`, null],
    'within a day of the conversation\'s own rename another is refused, with the earliest time for the next one, unless the user asked');
  eq([/^a supervisor renamed it at .*; unless the user asks for a new title, it can be renamed again after /.test(got.supervisor || ''), got.dayOld, got.extension], [true, null, null],
    'a supervisor\'s rename holds for a day as well; after a full day, or after a title the agent or extension set, a rename goes ahead');
  eq([got.unknownBy, got.unreadable, got.none], [['user', true], [null, null], null],
    'a record with an unknown "by" reads as the user\'s; a record that does not parse, or no record, refuses nothing');

  eq(got.cmdUser && [got.cmdUser[0], got.cmdUser[2]], [1, null], 'retitle.js writes no request while the user\'s title stands');
  eq(got.cmdUser && /retitle\.js --suggest/.test(got.cmdUser[1]), true, 'and says to note a suggestion with --suggest');
  eq(got.cmdAsked, [0, true], 'retitle.js --asked sends a request with "asked": true');
  eq(got.cmdBoth, [2, 'Not renamed: --asked and --suggest cannot be used together.'],
    '--asked and --suggest together are refused');
  eq(got.cmdSuggest && got.cmdSuggest[0], 0, 'retitle.js --suggest records a suggestion');
  eq(got.cmdSuggest && got.cmdSuggest[1], 'Not renamed: "Port the parser" is kept as a suggestion. Put it to the user in your reply with the reason. '
    + 'If they agree, run retitle.js --asked with it.', 'and says to suggest it in the reply, and to rename with --asked only if the user agrees');
  const s = (got.titling && got.titling.suggested) || [];
  eq([got.titling && got.titling.format, got.titling && got.titling.last, s.length, s[0] && s[0].key, s[0] && s[0].from, s[0] && s[0].to,
    s[0] && s[0].why, s[0] && typeof s[0].at], [1, null, 1, SID, 'Fix the build', 'Port the parser', 'The work moved from the build to the parser.', 'number'],
  'the suggestion goes into the conversation\'s titling record, keyed by itself, with no "last"');
  eq([got.cmdAgain && got.cmdAgain[0], /^Not noted: "Port the parser" was already suggested at \d{4}-\d\d-\d\d \d\d:\d\d UTC; do not bring it up again\.$/.test(got.cmdAgain && got.cmdAgain[1]),
    got.cmdNoWhy, got.cmdStale && got.cmdStale[0], got.cmdSame, got.titlingAfter],
    [1, true, [1, 'Not noted: give the reason on the lines after the title.'], 1, [1, 'Not noted: "Fix the build" is the title already.'], 1],
    'a title is noted once, and noting it again gives the time of the first; a suggestion needs a reason, passes the word list and differs from the current title');
  eq([got.noteFirst, got.noteSame && got.noteSame.why, got.noteOtherKey, (got.noted && got.noted.suggested || []).length, got.noted && got.noted.last],
    [null, 'why', null, 2, { at: 1764500000003, kind: 'rename', key: 'k3' }],
    'note_suggestion keeps one entry per conversation and title; note_renamed sets "last"');
  eq(got.recent, [12, null], 'recent_titling gives the minutes since the last rename or suggestion within 30 minutes, and nothing after');
  if (got.err) note(got.err);
};
