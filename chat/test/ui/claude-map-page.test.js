// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page's side of a Claude Code conversation's agent map: the pill's words and dot (media/composer.js), the second
 * lines of the claude --bg sessions' and the scheduled prompts' cards, the sections media/chat.js draws and the switch
 * that leaves detached commands out; and the panel's side
 * (src/ui/chat-panel.js): what the map holds for a conversation with stopBackground, and Stop on its entries.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer');
const P = require('../../media/chat.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const map = (o) => ({ shown: true, me: { title: 'T', dot: 'stopped' }, background: [], detached: [], runs: [], subagents: [], ...o });
const session = (o = {}) => ({ key: 'session:0:c00adc6b', kind: 'session', id: 'c00adc6b', title: 'bg', state: 'working', needs: '', tokens: 0, startMs: 1, ended: false, ...o });

test("how a Claude Code conversation's pill counts its work", () => {
  const A = 'Claude Code';
  assert.equal(C.mapSummary(map({ background: [{}, {}, {}] }), A), '3 tasks', 'a background command is a task');
  assert.equal(C.mapSummary(map({ subagents: [{}], detached: [{}, {}], background: [{}] }), A), '1 agent · 2 detached · 1 task');
  assert.equal(C.mapSummary(map({ background: [{}], detached: [{}], scheduled: [{}] }), A), '1 detached · 1 scheduled · 1 task');
  assert.equal(C.mapSummary(map({ workers: [{}], sessions: [session(), session({ state: 'blocked' }), session({ ended: true, state: 'done' })] }), A),
    '1 claude -p · 2 claude --bg (1 waiting)', 'named as the agent map\'s sections name them (claude -p, claude --bg), the sessions that run, one waiting for an answer; an ended one is not counted while others are');
  assert.equal(C.mapSummary(map({ sessions: [session({ needs: 'approve Write: x' })] }), A), '1 claude --bg (1 waiting)', 'one that waits on a permission prompt waits too');
  assert.equal(C.mapSummary(map({ sessions: [session({ ended: true, state: 'done' }), session({ ended: true, state: 'stopped' })] }), A), '2 claude --bg done',
    'ended sessions are named when nothing else is');
  assert.equal(C.mapSummary(map({ subagents: [{ ended: true, status: 'done', summary: 'R' }, { ended: true, status: 'stopped', summary: 'S' }] }), A), 'Agents',
    "with only subagents that ended, finished or stopped, the pill says what Claude Code's own says");
  assert.equal(C.mapSummary(map({ subagents: [{ ended: true, status: 'stopped', summary: 'S' }], sessions: [session({ ended: true, state: 'done' })] }), A), '1 claude --bg done');
  assert.equal(C.mapSummary(map({ subagents: [{}], background: [{}] })), '1 subagent · 1 command', "OpenCode's words are as before");
});

test("a Codex conversation's pill counts the subagents still at work as agents, not those that stopped", () => {
  assert.equal(C.mapSummary(map({ subagents: [{ dot: 'working' }, { dot: 'stopped' }] }), 'Codex'), '1 agent');
  assert.equal(C.mapSummary(map({ subagents: [{ dot: 'stopped' }], background: [{}] }), 'Codex'), '1 terminal', "a Codex command left running is a terminal, as Codex's page counts it");
});

test('the pill\'s dot: ended work runs nothing, a scheduled prompt that will be delivered is orange', () => {
  assert.equal(C.mapDot(map({ sessions: [session()] })), 'working');
  assert.equal(C.mapDot(map({ workers: [{}] })), 'working');
  assert.equal(C.mapDot(map({ sessions: [session({ ended: true, state: 'done' })] })), 'idle');
  assert.equal(C.mapDot(map({ subagents: [{ ended: true, status: 'done' }] })), 'idle');
  assert.equal(C.mapDot(map({ subagents: [{ dot: 'stopped' }] })), 'idle', "a Codex subagent that has stopped");
  assert.equal(C.mapDot(map({ subagents: [{ dot: 'background' }] })), 'working', 'one whose own command still runs');
  assert.equal(C.mapDot(map({ scheduled: [{ armed: true }] })), 'timer');
  assert.equal(C.mapDot(map({ scheduled: [{ armed: false }] })), 'idle', 'one that will not be delivered');
});

test("the second lines of a claude --bg session's, a scheduled prompt's and a Codex subagent's card", () => {
  const ago = () => '3m';
  assert.deepEqual(C.sessionMeta(session({ tokens: 1306 }), ago), ['running', 'for 3m', '1k tokens', 'c00adc6b']);
  assert.deepEqual(C.sessionMeta(session({ tokens: 306 }), () => 'now'), ['running', 'just started', '306 tokens', 'c00adc6b']);
  assert.deepEqual(C.sessionMeta(session({ needs: 'approve Write: notes.txt' }), ago), ['waiting for you', 'for 3m', 'c00adc6b']);
  assert.deepEqual(C.sessionMeta(session({ ended: true, state: 'stopped', endMs: 5, costUsd: 0.0557 }), ago), ['stopped', '3m ago', '$0.06', 'c00adc6b']);
  assert.deepEqual(C.sessionMeta(session({ ended: true, state: 'done', endMs: 5, costUsd: null }), () => 'now'), ['done', 'just now', 'c00adc6b'], 'no cost until it is known');
  assert.deepEqual(C.sessionMeta(session({ ended: true, state: 'done', endMs: 5, costUsd: null, costPending: true }), ago), ['done', '3m ago', 'c00adc6b'],
    'no cost on the card while the engine waits for it');
  assert.deepEqual([C.spanText(26400), C.spanText(125000), C.spanText(3720000), C.spanText(-1)], ['26s', '2m05s', '1h02m', '']);
  assert.deepEqual(C.endedSubagentMeta({ status: 'done', startMs: 1000, endMs: 30000, tokens: 12100 }), ['Finished', '29s', '12.1k tokens'],
    'a subagent that ended: how, how long it ran and its tokens, as the Claude Code panel writes them');
  assert.deepEqual(C.endedSubagentMeta({ status: 'failed', startMs: 1000, endMs: 3000 }), ['Failed', '2s'], 'no tokens when the engine did not count them');
  assert.deepEqual(C.sessionMeta(session({ tokens: 306, costPending: true }), ago), ['running', 'for 3m', '306 tokens', 'c00adc6b'], 'one that runs has no cost to wait for');
  assert.deepEqual(['working', 'blocked', 'done', 'stopped', 'failed', 'died'].map((s) => C.sessionDot(session({ state: s, ended: !['working', 'blocked'].includes(s) }))),
    ['working', 'timer', 'idle', 'failed', 'failed', 'failed']);
  assert.equal(C.sessionDot(session({ needs: 'approve' })), 'timer');
  assert.deepEqual(C.scheduledMeta({ cron: '*/5 * * * *', firedMs: 9 }, ago), ['every 5 min', 'last fired 3m ago']);
  assert.deepEqual(C.scheduledMeta({ cron: '42 4 14 12 *', firedMs: 0 }, ago), ['42 4 14 12 *', 'never fired'], 'an expression it cannot read is shown as written');
  assert.deepEqual([C.scheduledMeta({ cron: '6 11 1 1 *', firedMs: 0, armed: false, durable: true }, ago), C.scheduledMeta({ cron: '6 11 1 1 *', firedMs: 0, armed: false, durable: false }, ago),
    C.scheduledMeta({ cron: '6 11 1 1 *', firedMs: 0, armed: true, durable: false }, ago)],
  [['6 11 1 1 *', 'never fired', 'will not be delivered'], ['6 11 1 1 *', 'never fired', 'paused until a turn starts'], ['6 11 1 1 *', 'never fired']],
  'one that will not be delivered says so in words beside its grey dot: a durable one that it will not be, a session-only one that it waits for a turn, as a wake-up does');
  /* One that fires once: when it fires, as the Claude Code panel's row for the CronCreate call says, not its cron
     expression: its next time written by the page's stamp, else the time its expression pins. */
  const stamp = (ms) => `t${ms}`;
  assert.deepEqual(C.scheduledMeta({ cron: '6 11 1 1 *', recurring: false, nextMs: 42, firedMs: 0, armed: false, durable: false }, ago, stamp),
    ['once at t42', 'never fired', 'paused until a turn starts'], 'a one-shot prompt says when it fires');
  assert.deepEqual([C.scheduledMeta({ cron: '6 11 1 1 *', recurring: false, nextMs: 0, firedMs: 0 }, ago, stamp), C.scheduledMeta({ cron: '6 11 1 1 *', recurring: false, nextMs: 42, firedMs: 0 }, ago)],
    [['once at 01/01 11:06', 'never fired'], ['once at 01/01 11:06', 'never fired']], 'with no next time, the month, day, hour and minute its expression pins');
  assert.deepEqual(C.scheduledMeta({ cron: '30 9 * * *', recurring: false, nextMs: 42, firedMs: 0 }, ago, stamp), ['once at t42', 'never fired'],
    'one that fires once at a daily time is not written as daily');
  assert.deepEqual([C.scheduledMeta({ cron: '30 9 * * *', recurring: false, nextMs: 0, firedMs: 0 }, ago, stamp), C.scheduledMeta({ cron: '', recurring: false, nextMs: 0, firedMs: 0 }, ago, stamp)],
    [['daily at 9:30', 'never fired'], ['one-shot', 'never fired']], 'with neither a time nor an expression that pins one, as before');
  assert.deepEqual(C.scheduledMeta({ cron: '*/20 * * * *', recurring: true, nextMs: 42, firedMs: 0 }, ago, stamp), ['every 20 min', 'never fired'], 'a recurring one keeps its schedule');
  const meta = (x) => C.scheduledMeta(x, ago, stamp).join(' · ');
  assert.ok(![{ cron: '6 11 1 1 *', recurring: false, nextMs: 42 }, { cron: '6 11 1 1 *', recurring: false, nextMs: 0 }].some((x) => meta(x).includes('6 11 1 1 *')),
    'no one-shot prompt shows the bare cron expression');
  assert.deepEqual(['*/20 * * * *', '7 * * * *', '30 9 * * *', '7,27,47 * * * *', '5,25,40 * * * *', '5,5 * * * *'].map(C.cronText),
    ['every 20 min', 'hourly at :07', 'daily at 9:30', 'every 20 min', 'hourly at :05, :25, :40', '5,5 * * * *'], 'a list of minutes is a gap only when every gap matches');
  assert.equal(C.activeText(5, () => 'now'), 'active now');
  assert.equal(C.activeText(5, () => '4m'), 'active 4m ago');
  assert.equal(C.activeText(0, () => 'now'), '');
});

test('the page draws Claude Code\'s sections in an order of their own, and Codex and OpenCode keep theirs', () => {
  const order = ["'map-agents', SUBS_LABEL", "'map-work', 'Background tasks'", "'map-detached', 'Detached commands'", "'map-scheduled', 'Scheduled prompts'",
    "'map-workers', 'sessions'", "'map-sessions', 'sessions'"];
  const at = order.map((s) => PAGE.indexOf(s));
  assert.ok(at.every((x, i) => x > 0 && (!i || x > at[i - 1])), `in order: ${order.join(', ')}`);
  assert.match(PAGE, /workers\.map\(workerItem\), 'claude -p'\)\);/);
  assert.match(PAGE, /bgs\.slice\(\)\.reverse\(\)\.map\(sessionItem\), 'claude --bg'\)\);/, 'the sessions newest first');
  assert.match(PAGE, /\} else \{\n[\s\S]{0,600}?const work = \[\.\.\.listOf\(m\.detached\), \.\.\.listOf\(m\.background\)(?:\.filter\(\(e\) => !terminals\.includes\(e\)\))?, \.\.\.listOf\(m\.runs\), \.\.\.listOf\(m\.codexExec\),\n\s*\.\.\.listOf\(m\.claudeWorkers\), \.\.\.listOf\(m\.claudeBg\)\];/,
    'the other agents keep Work left running, a Codex page with its Background processes apart');
  assert.match(PAGE, /const words = AGENT === 'Claude Code' && MX \? MX\.pillWords\(m, inTurn, failures\) : C\.mapSummary\(m, AGENT, inTurn, failures\);/);
  assert.match(PAGE, /copyButton\(`claude attach \$\{s\.id\}`\), copyButton\(`claude logs \$\{s\.id\}`\)/, 'a session\'s card gives the commands that reach it');
  assert.match(PAGE, /api\.postMessage\(\{ type: 'copy', text: copy\.dataset\.copy \|\| '' \}\);/);
  assert.match(PAGE, /if \(e\.ended && e\.summary\) out\.push\(el\('pre', 'map-full', String\(e\.summary\)\)\);/, "a subagent that ended shows its report in its details");
  assert.match(PAGE, /for \(const meta of bgList\.querySelectorAll\('\.map-meta\[data-ticked\]'\)\) if \(typeof meta\.parts === 'function'\) metaParts\(meta, meta\.parts\(\)\);/,
    'the times on a session\'s, a scheduled prompt\'s and a sub-agent\'s card are written again while the map is open');
  assert.match(PAGE, /\(\) => C\.sessionMeta\(s, ago\)/);
  assert.match(PAGE, /\(\) => C\.scheduledMeta\(x, ago, stamp\)/, "a scheduled prompt's card writes the time of one that fires once with the page's stamp");
  assert.match(CSS, /\.map-dot\.dot-failed \{\n\s+background: var\(--vscode-errorForeground\);/);
  assert.match(CSS, /\.map-cmd \{[^}]*font-family: var\(--mono\);/);
});

test('with agentTower.chat.detachedCommands or backgroundSessions off the page leaves those out, and draws the map again when a setting changes', () => {
  assert.match(PAGE, /off\.includes\('detachedCommands'\) \? \['detached'\] : \[\]\), \.\.\.\(off\.includes\('backgroundSessions'\) \? \['sessions', 'workers'\] : \[\]\)/);
  assert.match(PAGE, /const shown = shownMap\(agentMap\);\n\s*const m = C\.pillMap\(shown, inTurn, head\);/);
  assert.match(PAGE, /document\.body\.dataset\.off = [^\n]+\n[^\n]*\n\s+if \(agentMap\) drawMap\(\);/);
});

/* The panel with a Claude Code conversation: it stops its own work (stopBackground). */
function claudePanel(snapshot) {
  const stopped = [];
  const conv = {
    id: '3f2b6c1e-0000-4000-8000-00000000000a', engine: 'claude', on() { return () => {}; }, send() {}, abort() {}, setModel: async () => {}, options: () => [],
    attachments: () => ({ images: true, files: false, selection: false }), dispose() {},
    stopBackground: async (id) => { stopped.push(id); return { ok: true, said: '' }; },
  };
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {}, snapshot: () => snapshot,
    stop: (work) => conv.stopBackground(work.id), signals: true });
  return { panel, chat, stopped };
}
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));

test('the panel sends the map with the sections and the Stop of each entry, and Stop on a session or a worker goes to the engine by its id', async () => {
  const { panel, chat, stopped } = claudePanel({ sessionId: 's', title: 'Build', activity: 'background', background: [
    { kind: 'session', id: 'c00adc6b', title: 'bg', pid: 0, since: 10, state: 'working', tokens: 5 },
    { kind: 'worker', id: 'worker:5a0b', title: 'nightly', pid: 92038, since: 9, command: 'claude -p go', sessionId: '5a0b', state: 'busy' },
    { kind: 'detached', id: 'detached:777:1', title: 'sleep 75', pid: 777, since: 8, command: 'sleep 75' },
  ], ended: [{ kind: 'session', id: 'aa11bb22', title: 'done one', pid: 0, since: 1, state: 'done', result: 'OK', endedAt: 5 }],
  scheduled: [{ id: '401c2133', prompt: 'Say hi', cron: '*/5 * * * *', armed: true }] });
  panel.fromPage({ type: 'ready' });
  await settle();
  const m = panel.posted.filter((x) => x.type === 'agentMap').pop();
  assert.deepEqual([m.sessions.map((s) => [s.id, s.stop]), m.workers.map((w) => w.stop), m.detached.map((d) => d.stop), m.scheduled.map((x) => x.key)],
    [[['aa11bb22', ''], ['c00adc6b', 'engine']], ['engine'], ['engine'], ['scheduled:401c2133']]);
  for (const key of ['session:0:c00adc6b', 'worker:92038:worker:5a0b', 'detached:777:detached:777:1', 'session:0:aa11bb22']) panel.fromPage({ type: 'stopWork', key });
  await settle();
  assert.deepEqual(stopped, ['c00adc6b', 'worker:5a0b', 'detached:777:1'], 'an ended session has nothing to stop');
  chat.dispose();
});

test('a Claude Code background command\'s card says how long it has run, ticking each second while the map is open; a subagent that ended says how and for how long', () => {
  assert.match(PAGE, /const ran = AGENT === 'Claude Code' && e\.kind === 'command' && e\.startMs > 0;\n\s*const meta = ran \? tickedMeta\(\(\) => \[\.\.\.lead, C\.spanText\(Math\.max\(0, hostNow\(\) - e\.startMs\)\)\]\) : timedMeta\(lead, e\.startMs\);/,
    "other agents' commands keep the time they started");
  assert.match(PAGE, /const MAP_TICK_MS = 1000;/);
  assert.match(PAGE, /const meta = e\.ended \? tickedMeta\(\(\) => C\.endedSubagentMeta\(e\)\) : tickedMeta\(\(\) => \{\n\s*const parts = C\.runningSubagentMeta\(e, subStep\(e\), hostNow\(\), subWaiting\(e\)\);/);
});

test("the pill's hover says what runs", () => {
  assert.match(PAGE, /working: 'Background work is running · Click to open the agent map',\n\s*timer: 'A scheduled prompt is waiting for its time · Click to open the agent map', idle: 'Click to open the agent map' \};/);
});

/* The part of subItem() that draws a Claude Code or OpenCode conversation's cards, and the part that draws a Codex one's. */
const SUB_ITEM = PAGE.slice(PAGE.indexOf('  function subItem(e) {'), PAGE.indexOf('  const subDot = '));
const OWN_CARD = SUB_ITEM.slice(SUB_ITEM.indexOf("if (LOOK === 'panel') {"), SUB_ITEM.indexOf("const row = e.source ? '' : rowOf(e);"));

test("a Claude Code or OpenCode conversation's own card says Main agent and the model's name, as the Claude Code panel's does", () => {
  assert.match(PAGE, /metaParts\(meta, \[\.\.\.\(LOOK === 'panel' \? \['Main agent'\] : \[\]\), \.\.\.\(bits\.length \? bits : \[ME_STATE\[me\.dot\] \|\| ''\]\)\]\);/);
  assert.match(PAGE, /const model = LOOK === 'panel' \? mapModelName\(\) : head && head\.model \? head\.model\.short/, "a Codex conversation's card names the model as its header does");
  assert.match(PAGE, /function mapModelName\(\) \{\n\s+const id = \(head && head\.model && head\.model\.id\) \|\| modelSel\.dataset\.current \|\| '';[\s\S]{0,400}if \(MN\) return MN\.cardName\(known \|\| MN\.defaultFor\(models\.list, id\), models\.list, servedNow\(\), id\);\n\s+return \(known && listedName\(known\)\) \|\| \(AGENT === 'OpenCode' \? id : P\.modelLabel\(id\)\);/,
    "the card uses the panel's name for the model on a Claude Code page, and the model button's name elsewhere (claude-map-model-name.test.js)");
  assert.equal(P.modelLabel('global.anthropic.claude-opus-5-5'), 'Opus 5.5', 'not the raw id');
});

test("a Claude Code or OpenCode conversation's subagent card opens its details, where its Stop agent is, as on the Claude Code panel", () => {
  assert.match(PAGE, /const SUBS_LABEL = LOOK === 'codex' \? 'Sub-agents' : 'Subagents';/, 'the section is still Subagents');
  assert.match(OWN_CARD, /c\.dataset\.detail = e\.key;\n\s+return c;/);
  assert.doesNotMatch(OWN_CARD, /withStop|stopButton/, 'no Stop on the card');
  assert.match(PAGE, /if \(card && card\.dataset\.detail\) \{ showDetail\(card\.dataset\.detail\); return; \}/);
  assert.match(PAGE, /const shown = mapDetail \? subs\.find\(\(s\) => s\.key === mapDetail\) : null;\n\s+if \(shown\) \{/, 'the details take the list\'s place');
  assert.match(PAGE, /if \(!e\.ended\) acts\.append\(stopButton\(e, 'Stop agent'\)\);/, 'Stop agent while it runs');
  assert.match(PAGE, /if \(label !== 'Stop'\) b\.dataset\.busy = 'Stopping…';/);
  assert.match(PAGE, /if \(stop\.dataset\.busy\) stop\.textContent = stop\.dataset\.busy;\n\s+api\.postMessage\(\{ type: 'stopWork', key \}\);/, 'it says Stopping… and stops only that one, as Stop did');
  assert.match(PAGE, /const word = \(\) => \(e\.ended \? SUB_STATE\[e\.status\] \|\| 'Finished' : subWaiting\(e\) \? 'Needs input' : ML && MX && e\.parked === true \? MX\.PARKED : 'Working'\);/);
  assert.match(PAGE, /subFold\(`\$\{e\.key\}:prompt`, 'Prompt', \[el\('pre', 'map-full', prompt\)\], !ML\)/, 'the prompt stays collapsed until opened, as in the Claude Code panel\'s new look');
  assert.match(PAGE, /subFold\(`\$\{e\.key\}:tools`, `Tool calls \(\$\{tools\.length\}\)`, \[list\], true\)/);
  assert.match(PAGE, /const show = el\('button', 'map-act map-show', 'Show in conversation'\);/, 'the one way from the map to its call');
  assert.match(PAGE, /const row = e\.target\.closest\('\.map-card, \.map-show'\);/, 'which shows its call in the conversation, as a click on the card did');
});

test('in a subagent\'s details Esc and the back button go back to the list, and the map opens again on its list', () => {
  assert.match(PAGE, /if \(act === 'closeBox' && bgEl\.open && mapDetail && !paneOpen\(\)\) \{ e\.preventDefault\(\); showDetail\(''\); \}\n\s+else if \(act === 'closeBox'\) \{/,
    'beside the map view (paneOpen()) Esc closes the details instead');
  assert.match(PAGE, /if \(e\.target\.closest\('\.map-back'\)\) \{ if \(paneOpen\(\)\) bgEl\.open = false; else showDetail\(''\); return; \}/);
  assert.match(PAGE, /back\.append\(icon\('chevron-left'\)\);/);
  assert.match(PAGE, /if \(mapDetail\) \{ mapDetail = ''; drawMap\(\); \}/);
  assert.match(PAGE, /if \(mapDetail && !\(m && \(\(LOOK === 'panel' && mapDetail === ME_KEY\) \|\| listOf\(m\.subagents\)\.some\(\(s\) => s\.key === mapDetail\) \|\| detailTask\(m\)\)\)\) mapDetail = '';/,
    'a subagent or a background task no longer listed gives way to the list; the details of a Claude Code or OpenCode conversation itself stay while the map does (claude-map-layout.test.js)');
  assert.match(CSS, /\.map-close, \.map-back \{/, 'the back button looks like the close button');
  assert.match(PAGE, /if \(bgEl\.open && !bgEl\.contains\(e\.target\) && !e\.composedPath\(\)\.includes\(bgEl\)\) bgEl\.open = false;/,
    'a click that redraws the map (a card that opens its details, the back button) does not count as a click outside it, which closes it');
});

test("the prompt and kind of a subagent's call are read from its input, also when the view model cut it short", () => {
  const input = JSON.stringify({ description: 'Look', prompt: 'Find the "tests"\nand list them', subagent_type: 'Explore', run_in_background: true }, null, 2);
  assert.deepEqual(['prompt', 'subagent_type', 'run_in_background', 'model'].map((k) => P.inputField(input, k)), ['Find the "tests"\nand list them', 'Explore', true, '']);
  const cut = `${input.slice(0, input.indexOf('and list'))}\n… (900 more characters)`;
  assert.equal(P.inputField(cut, 'prompt'), 'Find the "tests"\n', 'what is left of a prompt cut short');
  assert.deepEqual([P.inputField('', 'prompt'), P.inputField(null, 'prompt'), P.inputField('{"prompt": 5}', 'prompt')], ['', '', '']);
});
