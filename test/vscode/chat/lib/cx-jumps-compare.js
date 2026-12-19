// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * cx-jumps-compare, for test/vscode/chat/run.js: the jumps of Codex's own page beside those of Agent Tower's Codex
 * page, in the same cases. In the window lib/cx-compare.js prepares (Codex's own extension beside Agent Tower, both on
 * the codex program that extension carries and on one CODEX_HOME, a stand-in for the model), each conversation of
 * test/vscode/chat/compare/jumps.js is opened in each page, and lib/jump-watch.js reads the page from its first frames.
 * In the long conversation (see open, below) each page then goes through what the user does:
 *
 *   open       the first frames of the page, from the first one VS Code shows (a short, a long and a compacted one)
 *   turn       a message sent and the model's turn after it: thinking in two parts, a few words, a command that
 *              runs two seconds, four quick ones, then a long reply streamed in
 *   typing     six lines typed into the box one at a time (Shift+Enter between them), then all taken out at once
 *   width      the page laid out to 541, 393 and 262 pixels and back to the editor area's width
 *   theme      a light theme and back
 *   tab        a tab of another file shown over the conversation, then the conversation again
 *   queue      a message sent while the model holds back its answer to a turn, then the model released
 *   stop       Esc pressed while a turn waits for the model, and again
 *   approval   a turn whose command asks for approval to run outside the sandbox, allowed from its card
 *   model      the model button clicked to open its popup, then Esc to close it
 *   attach     an image pasted into the box
 *   tabback    the short conversation opened in a tab of the same group; then, SWITCHES times, the short one is
 *              shown and then the long one again, with the window's frames during each switch read for any that show
 *              the editor area empty
 *              (lib/flicker-watch.js inks(), blanks())
 *   newtab     a new conversation's page in an editor tab (Codex's own: its route /extension/panel/new; Agent Tower's:
 *              New Codex Conversation): the time from the command until the page shows the message box and its row of
 *              buttons, and on Agent Tower's page, from the watch's frames, when the opening block goes and when the
 *              row appears; then its first message, read with lib/flicker-watch.js for layout shifts and what moved
 *   newside    the same in the side bar (Codex's own: Open Codex Sidebar and New Chat; Agent Tower's: New Codex
 *              Conversation in Sidebar); the side bar is left as it was found
 *
 * For the long conversation's open case and for the turn and tab cases, lib/flicker-watch.js also reads the page,
 * with the window's screencast; the record is kept in <out>/cx-jumps-compare/flicker/<side>-<case>/ and summed up in
 * the notes.
 * Each page's readings are kept as <out>/cx-jumps-compare/<side>-<case>.json and its jumps logged as notes, up to 40 a
 * case; at the end one note, kept as tally.json too, says how many of each kind each page had in each case. The checks
 * are that both pages opened and were read, that the file the tab case opened is closed again with the page as wide as
 * before it, that each message is typed into the page's box with the keyboard's focus there, and that the step leaves
 * no file with unsaved changes, and that every chat tab the step opened has been closed (lib/own-tabs.js). cx-jumps
 * checks which jumps Agent Tower's page must not have, on the
 * stand-in app-server; this step tells which of them Codex's own page has too. AGENT_TOWER_CX_JUMPS, a regular
 * expression of case names, runs only those.
 */
const fs = require('fs');
const path = require('path');
const JW = require('./jump-watch');
const FW = require('./flicker-watch');
const compare = require('./cx-compare');
const { sideLeftAsFound } = require('./editor-room');
const { ownTabsClosed } = require('./own-tabs');

const STEP = 'cx-jumps-compare';
/* The number of round trips tabback makes between the two tabs. */
const SWITCHES = 4;
const SIDE_PART = '#workbench\\.parts\\.auxiliarybar';
const PRIMARY_PART = '#workbench\\.parts\\.sidebar';
/* A message box: Codex's own is contenteditable, Agent Tower's a textarea. */
const BOX_ANY = '[contenteditable]:not([contenteditable="false"]), textarea';
const EDITOR = '#workbench\\.parts\\.editor';
const SIDES = Object.freeze({ official: 'official', tower: 'tower' });
const END = 'done-final.';
const WORDS = ['parser', 'totals', 'rounding', 'month', 'ledger', 'report', 'column', 'offset', 'value', 'rows', 'check', 'branch', 'cache', 'index', 'range'];

const wanted = (picked) => !!picked && picked.has(STEP);

/* ---- the model's turn ---- */

/* Picks the tool the request offers for running a command and builds its arguments for `line`: Codex's unified exec,
   its shell command, or its older shell. */
function callFor(body, line) {
  let tools = [];
  try { tools = (JSON.parse(body).tools || []).map((t) => t && (t.name || t.type)).filter(Boolean); } catch (_) { tools = []; }
  if (tools.includes('exec_command')) return { name: 'exec_command', arguments: JSON.stringify({ cmd: line, yield_time_ms: 10000 }) };
  if (tools.includes('shell_command')) return { name: 'shell_command', arguments: JSON.stringify({ command: line }) };
  return { name: 'shell', arguments: JSON.stringify({ command: ['bash', '-lc', line] }) };
}
/* `call` with arguments that ask Codex to run the command outside the sandbox. */
function escalated(call) {
  const args = JSON.parse(call.arguments);
  return { ...call, arguments: JSON.stringify({ ...args, sandbox_permissions: 'require_escalated', justification: 'It writes the report outside the workspace.' }) };
}
/* How many call outputs the request carries after the user's last message. */
function outputsIn(body) {
  try {
    const input = JSON.parse(body).input || [];
    let n = 0;
    for (const it of input) {
      if (it && it.type === 'message' && it.role === 'user') n = 0;
      else if (it && /_call_output$/.test(it.type || '')) n++;
    }
    return n;
  } catch (_) { return 0; }
}
/*
 * The model's answer to each request of one turn, as Codex's Responses stream. The first answer has thinking in two
 * parts, a few words and a command that runs two seconds; each of the next four is a quick command; the last is a long
 * reply, streamed in sixty pieces 40ms apart and ending in END. Each piece is its own event.
 */
function turnReply({ ask = false } = {}) {
  return {
    write(res, sse, { id, body }) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      /* A turn that asks for approval runs only the command that asks and then gives its long reply. */
      const step = ask && outputsIn(body) > 0 ? 5 : outputsIn(body);
      const events = [];
      const at = (ms, type, payload) => events.push([ms, type, payload]);
      let t = 0;
      let index = 0;
      at(t, 'response.created', { response: { id } });
      if (step === 0) {
        const rs = `rs_${id}`;
        const parts = ['Reading how the totals are rounded', 'Checking the month boundaries'];
        at(t += 20, 'response.output_item.added', { output_index: index, item: { type: 'reasoning', id: rs, summary: [] } });
        parts.forEach((p, i) => {
          at(t += 200, 'response.reasoning_summary_part.added', { item_id: rs, output_index: index, summary_index: i, part: { type: 'summary_text', text: '' } });
          at(t += 20, 'response.reasoning_summary_text.delta', { item_id: rs, output_index: index, summary_index: i, delta: p });
          at(t += 20, 'response.reasoning_summary_text.done', { item_id: rs, output_index: index, summary_index: i, text: p });
        });
        at(t += 300, 'response.output_item.done', { output_index: index, item: { type: 'reasoning', id: rs, summary: parts.map((p) => ({ type: 'summary_text', text: p })) } });
        index++;
      }
      const words = step === 0 ? ['Let ', 'me ', 'run ', 'the ', 'tests ', 'first.'] : step >= 5 ? Array.from({ length: 60 }, (_, i) => (i === 59 ? END : `${WORDS[i % WORDS.length]}${i % 11 === 10 ? '\n\n' : ' '}`)) : [];
      if (words.length) {
        const msg = `msg_${id}`;
        at(t += 20, 'response.output_item.added', { output_index: index, item: { type: 'message', id: msg, role: 'assistant', status: 'in_progress', content: [] } });
        for (const w of words) at(t += 40, 'response.output_text.delta', { output_index: index, content_index: 0, item_id: msg, delta: w });
        at(t += 20, 'response.output_item.done', { output_index: index, item: { type: 'message', id: msg, role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: words.join(''), annotations: [] }] } });
        index++;
      }
      if (step < 5) {
        const plain = callFor(body, ask ? 'touch /tmp/cx-jumps-report' : step === 0 ? 'sleep 2' : `echo quick ${step}`);
        const call = ask ? escalated(plain) : plain;
        at(t += 20, 'response.output_item.done', { output_index: index, item: { type: 'function_call', id: `fc_${id}`, call_id: `call_${id}`, ...call } });
      }
      at(t += 20, 'response.completed', { response: { id, usage: { input_tokens: 30000 + step * 500, input_tokens_details: { cached_tokens: 0 }, output_tokens: 200,
        output_tokens_details: { reasoning_tokens: 50 }, total_tokens: 30200 + step * 500 } } });
      let k = 0;
      const next = () => {
        if (k >= events.length) { res.end(); return; }
        const [ms, type, payload] = events[k];
        const wait = Math.max(0, ms - (k ? events[k - 1][0] : 0));
        setTimeout(() => { sse(type, payload); k++; next(); }, wait);
      };
      next();
    },
  };
}

/* ---- tabback, newtab and newside ---- */

/* The frame of a `side` page that shows a message box: Codex's own (the outer frame of openai.chatgpt) or Agent Tower's
   Codex page. With `part` (a selector), the frame must sit in that part of the window; frames in `known` are
   skipped. */
async function boxFrame(page, side, { part = '', known = [] } = {}) {
  const r = part ? await page.locator(part).first().boundingBox().catch(() => null) : null;
  if (part && !r) return null;
  for (const f of page.frames()) {
    try {
      if (known.includes(f)) continue;
      const outer = f.parentFrame();
      if (!outer) continue;
      if (side === 'official' ? !/[?&]extensionId=openai\.chatgpt(&|$)/.test(outer.url()) : !(await f.$('body[data-agent="Codex"] #input'))) continue;
      if (side === 'official' && !(await f.evaluate((sel) => [...document.querySelectorAll(sel)].some((e) => e.getClientRects().length), BOX_ANY))) continue;
      let top = f;
      while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
      const el = top.parentFrame() ? await top.frameElement() : null;
      const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
      if (!b || b.width < 50) continue;
      if (r && !(b.x + b.width / 2 >= r.x && b.x + b.width / 2 <= r.x + r.width)) continue;
      return f;
    } catch (_) { /* a frame going away */ }
  }
  return null;
}
/* In a page: whether its message box and row of buttons show. On Agent Tower's page that is #tools in sight; on Codex's
   own, a button naming a model's effort beside the box. */
const ROW_IN = (tower) => {
  if (tower) { const t = document.getElementById('tools'); return !!t && t.getClientRects().length > 0 && getComputedStyle(t).visibility !== 'hidden' && !document.getElementById('atSplash'); }
  return [...document.querySelectorAll('button')].some((b) => b.getClientRects().length && /\b(Low|Medium|High|Extra high|Minimal)\b/.test(b.innerText));
};

/* Case tabback, on page `f` of `side` showing the long conversation: `short` opened in a tab of the same group, then it
   and `f`'s tab shown in turn SWITCHES times, with the window's frames read during each switch. */
async function tabBack(t, side, f, short, keep) {
  const { page, call, check, until, sleep } = t;
  if (!short) return;
  /* Codex's own conversation editor locks its group, where VS Code would open the next one in a group beside it: the
     group is unlocked first and the conversation opened in it by its column. */
  const open = side === 'official'
    ? () => call('await vscode.commands.executeCommand("workbench.action.unlockEditorGroup"); const uri = vscode.Uri.from({ scheme: "openai-codex", authority: "route", path: "/local/" + arg }); await vscode.commands.executeCommand("vscode.openWith", uri, "chatgpt.conversationEditor", vscode.ViewColumn.One); return true;', short.officialId).catch(() => false)
    : () => call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', short.towerId).catch(() => false);
  await open();
  const groupTabs = () => call('const g = vscode.window.tabGroups.activeTabGroup; return { tabs: g.tabs.length, active: g.tabs.findIndex((x) => x.isActive), groups: vscode.window.tabGroups.all.length };').catch(() => null);
  const two = await until(async () => { const g = await groupTabs(); return g && g.tabs === 2 && g.active === 1 ? g : null; }, 30000, 300);
  if (!check(!!two, `${STEP}: ${side}: tabback opens the short conversation as a second tab in the same group`, await groupTabs())) return;
  await sleep(2000);
  const rec = await FW.screencast(page).catch(() => null);
  const from = Date.now();
  const at = [];
  for (let i = 0; i < SWITCHES; i++) {
    for (const [cmd, name] of [['workbench.action.openEditorAtIndex2', 'away'], ['workbench.action.openEditorAtIndex1', 'back']]) {
      at.push({ name, t0: Date.now() });
      await call(`await vscode.commands.executeCommand(${JSON.stringify(cmd)}); return true;`).catch(() => {});
      await sleep(900);
    }
  }
  const to = Date.now();
  const seen = rec ? await FW.inks(page, rec.frames, from - 200, to + 200) : [];
  if (rec) await rec.stop();
  const out = at.map((a, i) => ({ n: i + 1, to: a.name, ...FW.blanks(seen.filter((x) => x.at < (i + 1 < at.length ? at[i + 1].t0 : to)), a.t0) }));
  fs.writeFileSync(path.join(keep, `${side}-tabback.json`), JSON.stringify({ from, to, switches: out, inks: seen.map((x) => ({ at: x.at - from, ink: x.ink })) }, null, 1));
  console.log(`  note  ${STEP} ${side} tabback: empty editor-area frames on each switch back to the long conversation ${JSON.stringify(out.filter((x) => x.to === 'back').map((x) => x.blank))}, away ${JSON.stringify(out.filter((x) => x.to === 'away').map((x) => x.blank))}; frames read ${seen.length}`);
  for (const x of out) console.log(`  note  ${STEP} ${side} tabback ${x.n} ${x.to}: ${JSON.stringify(x)}`);
  check(seen.some((x) => x.ink >= FW.BLANK_INK), `${STEP}: ${side}: tabback reads the window's frames during the switches`, { frames: seen.length });
  await call('await vscode.commands.executeCommand("workbench.action.openEditorAtIndex2"); await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); await vscode.commands.executeCommand("workbench.action.openEditorAtIndex1"); return true;').catch(() => {});
}

/* Cases newtab and newside on `side`, with `where` 'tab' or 'side': opens a new conversation's page, times how soon its
   box has its row of buttons, then reads its first message with lib/flicker-watch.js. */
async function newPage(t, side, where, keep) {
  const { page, call, check, until, sleep } = t;
  const name = where === 'tab' ? 'newtab' : 'newside';
  await compare.close(t);
  if (where === 'side' && side === 'tower') await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
  const known = page.frames().slice();
  await FW.install(page, { log: 'auto' }).catch(() => {});
  const rec = await FW.screencast(page).catch(() => null);
  const t0 = Date.now();
  if (side === 'official') {
    if (where === 'tab') await call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse(arg), "chatgpt.conversationEditor", vscode.ViewColumn.One); return true;', 'openai-codex://route/extension/panel/new').catch(() => false);
    else await call('await vscode.commands.executeCommand("chatgpt.openSidebar"); await vscode.commands.executeCommand("chatgpt.newChat"); return true;').catch(() => false);
  } else await call(`await vscode.commands.executeCommand(${JSON.stringify(where === 'tab' ? 'agentTower.chat.newCodexConversation' : 'agentTower.chat.newCodexConversationInSidebar')}); return true;`).catch(() => false);
  const partNow = async () => {
    if (where === 'tab') return EDITOR;
    for (const sel of [SIDE_PART, PRIMARY_PART]) if (await boxFrame(page, side, { part: sel, known })) return sel;
    return '';
  };
  let part = '';
  const f = await until(async () => { part = await partNow(); return part ? boxFrame(page, side, { part, known }) : null; }, 60000, 50);
  const found = Date.now();
  if (!check(!!f, `${STEP}: ${side}: ${name} opens a new conversation with a message box`)) { if (rec) await rec.stop(); return; }
  const row = await until(() => f.evaluate(ROW_IN, side === 'tower').then((x) => (x ? Date.now() : null)).catch(() => null), 10000, 20);
  const timing = { boxShownAfter: found - t0, rowAfter: row ? row - t0 : null, part };
  if (side === 'tower') {
    /* A few frames on, so that the watch has seen the opening block go. */
    await sleep(600);
    const got = await f.evaluate(FW.take, t0 - 2000).catch(() => null);
    const origin = await f.evaluate(() => Math.round(performance.timeOrigin)).catch(() => 0);
    const seen = got ? got.seen : [];
    const uncovered = seen.find((x) => !x.cover);
    const rowIn = seen.find((x) => !x.cover && !x.bare && !x.hid);
    const drawn = seen.find((x) => x.s);
    Object.assign(timing, { pageStartAfter: origin ? origin - t0 : null, firstStateAfter: drawn ? Math.round(drawn.t - t0) : null,
      openingGoneAfter: uncovered ? Math.round(uncovered.t - t0) : null, rowShownAfter: rowIn ? Math.round(rowIn.t - t0) : null,
      heldForRow: drawn && rowIn ? Math.round(rowIn.t - drawn.t) : null, seen: seen.slice(0, 10).map((x) => ({ ...x, t: Math.round(x.t - t0) })),
      msgs: got ? got.msgs.map((m) => `${Math.round(m.t - t0)}:${m.type}`).slice(0, 40) : [], watchFrom: got ? Math.round(got.from - t0) : null });
  }
  console.log(`  note  ${STEP} ${side} ${name}: ${JSON.stringify(timing)}`);
  if (rec) {
    try { FW.keep(path.join(keep, 'flicker', `${side}-${name}-open`), rec.frames, t0, Date.now(), null, { read: false }); } catch (e) { console.log(`  note  ${STEP} ${side} ${name}: frames not kept: ${e.message}`); }
    await rec.stop();
  }
  /* The first message, with the reading started just before it is sent. */
  await sleep(1500);
  await FW.begin(f, { log: 'auto', mark: 'first' }).catch(() => {});
  const rec2 = await FW.screencast(page).catch(() => null);
  const s0 = Date.now();
  await f.click(BOX_ANY, { timeout: 10000 }).catch(() => {});
  await page.keyboard.type('Flicker compare, the first message', { delay: 2 });
  await page.keyboard.press('Enter');
  await sleep(3000);
  const s1 = Date.now();
  const got = await f.evaluate(FW.take, s0 - 500).catch(() => null);
  const j = FW.judge(got, s0, s1);
  let kept = { frames: 0, fps: 0 };
  if (rec2) {
    try { kept = FW.keep(path.join(keep, 'flicker', `${side}-${name}-first`), rec2.frames, s0, s1, got, j); } catch (e) { console.log(`  note  ${STEP} ${side} ${name}: frames not kept: ${e.message}`); }
    await rec2.stop();
  }
  console.log(`  note  ${STEP} ${side} ${name} first message: ${JSON.stringify(j.read ? { cls: j.cls, shifts: j.top.map((x) => ({ at: Math.round(x.t - s0), v: x.v, src: x.src })), frames: kept.frames } : { read: false })}`);
  check(!!j.read, `${STEP}: ${side}: ${name}'s first message is read`);
  if (where === 'side' && side === 'tower') await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
  /* Codex's own view in the primary side bar hands the side bar back to the Explorer, where the other steps expect
     it. */
  if (where === 'side' && part === PRIMARY_PART) await call('await vscode.commands.executeCommand("workbench.view.explorer"); return true;').catch(() => {});
  await compare.close(t);
}

/* ---- the step ---- */

/* t: { page, call, check, shot, until, sleep, out, prepared } */
async function run(t) {
  const { page, call, check, shot, until, sleep, out, prepared } = t;
  if (!prepared) {
    console.log(`  note  ${STEP} is taken only when AGENT_TOWER_CHAT_UI_STEPS names it, since it installs ${compare.official()} from the marketplace`);
    return;
  }
  const want = process.env.AGENT_TOWER_CX_JUMPS ? new RegExp(process.env.AGENT_TOWER_CX_JUMPS) : null;
  const doing = (name) => !want || want.test(name);
  const keep = path.join(out, STEP);
  fs.mkdirSync(keep, { recursive: true });
  const cases = prepared.cases.filter((c) => c.module === 'jumps');
  if (!check(cases.length === 3, `${STEP}: the three conversations of compare/jumps.js are written for both pages`, cases.map((c) => c.key))) return;
  const installed = await call('const e = vscode.extensions.getExtension("openai.chatgpt"); return e ? e.packageJSON.version : "";').catch(() => '');
  if (!check(!!installed, `${STEP}: Codex's own extension is installed beside Agent Tower (${compare.official()})`, installed)) return;
  console.log(`  note  ${STEP}: Codex's own extension ${installed}`);
  const setTheme = (name) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const themeWas = await call('const i = vscode.workspace.getConfiguration("workbench").inspect("colorTheme"); return i ? i.globalValue : undefined;').catch(() => undefined);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const tally = [];
  const keepIt = (side, name, got) => { if (got) fs.writeFileSync(path.join(keep, `${side}-${name}.json`), JSON.stringify(got)); };
  /* Logs up to 40 of the jumps in `got` as notes and adds a line to the tally. */
  const report = (side, name, got) => {
    keepIt(side, name, got);
    if (!got) { tally.push({ side, name, read: false }); return; }
    const marks = [...new Set(got.marks.map((m) => m.name))].filter((m) => !['typing', 'unseen'].includes(m));
    const js = JW.jumps(got, { marks });
    for (const j of js.slice(0, 40)) console.log(`  note  ${STEP} ${side} ${name}: ${j.kind} ${JW.say(j)}`);
    const by = {};
    for (const j of js) by[j.kind] = (by[j.kind] || 0) + 1;
    tally.push({ side, name, read: true, frames: got.frames.length, ...by });
  };
  const frames = (f) => f.evaluate(JW.frames).catch(() => -1);
  const framesMore = async (f, n) => {
    const at = await frames(f);
    if (at < 0) return false;
    return !!(await until(() => frames(f).then((c) => (c >= at + n ? c : null)), Math.max(5000, n * 200), 100));
  };
  /* lib/flicker-watch.js's record of a case, with the window's screencast: started before the case, judged after it
     (for a page that opens, from the first frame in which it shows rows), and kept in flicker/<side>-<case>/. */
  const fwStart = async (f, name) => {
    if (f) await FW.begin(f, { log: 'auto', mark: name }).catch(() => {});
    return { rec: await FW.screencast(page).catch(() => null), from: Date.now() };
  };
  const fwEnd = async (f, side, name, s, opening = false) => {
    const to = Date.now();
    const got = f ? await f.evaluate(FW.take, s.from - 1000).catch(() => null) : null;
    let from = s.from;
    if (opening && got) { const x = got.seen.find((y) => y.t >= s.from && y.vis > 0 && !y.hid); if (x) from = x.t; }
    const j = FW.judge(got, from, to);
    if (s.rec) await s.rec.stop();
    let kept = { frames: 0, fps: 0 };
    try { kept = FW.keep(path.join(keep, 'flicker', `${side}-${name}`), s.rec ? s.rec.frames : [], s.from, to, got, j); } catch (e) { console.log(`  note  ${STEP} ${side} ${name}: frames not kept: ${e.message}`); }
    console.log(`  note  ${STEP} ${side} ${name} flicker: ${JSON.stringify(j.read ? { cls: j.cls, maxShift: j.maxShift, rebuilt: j.rebuilt.length, redrawn: j.redrawnAll, back: j.back.length,
      behind: j.behind.length, shrunk: j.shrunk.length, blank: j.blank.length, end: j.end, frames: kept.frames, fps: kept.fps } : { read: false })}`);
  };
  const opener = { official: (c) => compare.openOfficial(t, c.officialId, c.ready), tower: (c) => compare.openTower(t, c.towerId, c.ready) };
  const box = { official: '[data-jw-part="text"]', tower: '#input' };
  const pageWidth = async (f, w) => {
    const all = await page.evaluate((sel) => { const e = document.querySelector(sel); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    if (!w) { await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {}); return until(() => f.evaluate((a) => (innerWidth >= a - 40 ? innerWidth : null), all).catch(() => null), 8000); }
    let share = all > 0 ? Math.min(0.85, Math.max(0.1, w / all)) : 0.45, got = 0;
    for (let i = 0; i < 5; i++) {
      await layout(share);
      got = await until(() => f.evaluate(() => (innerWidth > 0 ? innerWidth : null)).catch(() => null), 5000);
      if (got && Math.abs(got - w) <= 2) break;
      if (got) share = Math.min(0.85, Math.max(0.05, share * w / got));
    }
    return got;
  };
  try {
    for (const side of Object.keys(SIDES)) {
      const layoutName = side === 'official' ? 'official' : 'tower';
      /* The first frames of each conversation as it opens. */
      if (doing('open')) {
        for (const c of cases) {
          await compare.close(t);
          await JW.install(page, 1200000, 30000);
          await FW.install(page, { log: 'auto' }).catch(() => {});
          const fs0 = c.name === 'long' ? await fwStart(null, 'open') : null;
          const f = await opener[side](c);
          if (!check(!!f, `${STEP}: ${side}: the ${c.name} conversation opens`)) continue;
          await f.evaluate(JW.mark, 'shown').catch(() => {});
          await framesMore(f, 60);
          const raw = await f.evaluate(JW.stop).catch(() => null);
          const seen = f.parentFrame() ? await f.parentFrame().evaluate(JW.framesSeen).catch(() => []) : [];
          const from = raw ? JW.seenFrom(raw, seen) : 1;
          console.log(`  note  ${STEP} ${side} open ${c.name}: shown from the watch's frame ${from} of ${raw ? raw.frames.length : 0}`);
          check(!!raw && raw.frames.length > 0, `${STEP}: ${side}: the watch reads the ${c.name} conversation's page from its first frames`);
          report(side, `open-${c.name}`, raw ? JW.unseenBefore(raw, from) : null);
          if (fs0) await fwEnd(f, side, `open-${c.name}`, fs0, true);
          if (side === 'official' && c.name === 'long') await shot('cxjc1-official-long', { features: ['codex-jumps-compare'], part: EDITOR,
            expect: `Codex's own page in an editor tab as wide as the editor area, the long made-up conversation open at its end: the last reply's paragraphs, list and code block, and the message box at the bottom with its row of buttons (+, the approval mode, the model and its effort, IDE context, the send button).` });
        }
      }
      const long = cases.find((c) => c.name === 'long');
      await compare.close(t);
      const f = await opener[side](long);
      if (!check(!!f, `${STEP}: ${side}: the long conversation opens for the cases after open`)) continue;
      const begin = async (first) => { await f.evaluate(JW.stop).catch(() => {}); await JW.begin(f, layoutName, first); return framesMore(f, 20); };
      if (doing('turn')) {
        await begin('idle');
        const replyWas = prepared.model.state.reply;
        prepared.model.state.reply = () => turnReply();
        await f.evaluate(JW.mark, 'typing');
        const fsTurn = await fwStart(f, 'turn');
        await f.click(box[side], { timeout: 10000 }).catch(() => {});
        await page.keyboard.type('Jump watch, a turn of every kind', { delay: 5 });
        await page.keyboard.press('Enter');
        await f.evaluate(JW.mark, 'turn');
        /* Where Codex asks before it runs a command (on Windows, until its sandbox is set up), each is allowed once, so
           that the turn finishes on both pages. */
        const done = await until(() => f.evaluate((w) => {
          if (document.body.innerText.includes(w)) return true;
          /* Codex's own button has its keyboard shortcut after the words, so only the start is matched. */
          const allow = [...document.querySelectorAll('button')].find((b) => b.getClientRects().length && /^Allow once\b/.test(b.innerText.trim()));
          if (allow) allow.click();
          return null;
        }, END).catch(() => null), 90000, 300);
        check(!!done, `${STEP}: ${side}: the page shows the last words of the model's turn`);
        await f.evaluate(JW.mark, 'after');
        await framesMore(f, 120);
        report(side, 'turn', await f.evaluate(JW.stop).catch(() => null));
        await fwEnd(f, side, 'turn', fsTurn);
        prepared.model.state.reply = replyWas;
      }
      if (doing('typing')) {
        await begin('idle');
        await f.click(box[side], { timeout: 10000 }).catch(() => {});
        const lines = ['Fix the monthly totals', 'and check the rounding of each row', 'then run the tests', 'and the linter', 'and say what changed', 'with the numbers'];
        for (let i = 0; i < lines.length; i++) {
          await f.evaluate(JW.mark, `line ${i + 1}`);
          if (i) await page.keyboard.press('Shift+Enter');
          await page.keyboard.type(lines[i], { delay: 2 });
          await framesMore(f, 12);
        }
        await f.evaluate(JW.mark, 'cleared');
        await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
        await page.keyboard.press('Backspace');
        await framesMore(f, 40);
        const got = await f.evaluate(JW.stop).catch(() => null);
        report(side, 'typing', got);
        if (got) {
          const turned = [...new Set(got.marks.map((m) => m.name))].flatMap((m) => JW.turned(got, [m], ['box.top', 'text.height', 'row.top']).map((x) => ({ mark: m, ...x })));
          console.log(`  note  ${STEP} ${side} typing: parts that went back and forth within a line typed ${JSON.stringify(turned)}`);
        }
      }
      if (doing('width')) {
        await begin('full');
        for (const w of [541, 393, 262, 0]) {
          await f.evaluate(JW.mark, `to ${w || 'the editor area'}`).catch(() => {});
          await pageWidth(f, w);
          await framesMore(f, 40);
        }
        report(side, 'width', await f.evaluate(JW.stop).catch(() => null));
      }
      if (doing('theme')) {
        await begin('dark');
        for (const [name, kind] of [['Light 2026', 'vscode-light'], ['Dark 2026', 'vscode-dark']]) {
          await f.evaluate(JW.mark, `to ${name}`).catch(() => {});
          await setTheme(name);
          await until(() => f.evaluate((c) => (document.body.classList.contains(c) ? true : null), kind).catch(() => null), 10000);
          await framesMore(f, 60);
        }
        report(side, 'theme', await f.evaluate(JW.stop).catch(() => null));
      }
      if (doing('tab')) {
        await begin('before');
        const fsTab = await fwStart(f, 'tab');
        await f.evaluate(JW.mark, 'away');
        const other = await call('await vscode.commands.executeCommand("workbench.action.files.newUntitledFile"); const e = vscode.window.activeTextEditor; return e ? e.document.uri.toString() : "";').catch(() => '');
        await sleep(1500);
        await call('await vscode.commands.executeCommand("workbench.action.previousEditor"); return true;').catch(() => {});
        await f.evaluate(JW.mark, 'back').catch(() => {});
        await framesMore(f, 120);
        report(side, 'tab', await f.evaluate(JW.stop).catch(() => null));
        await fwEnd(f, side, 'tab', fsTab, true);
        /* That file closed again, unsaved, and the editor area one group again: the conversation's group is locked, so
           the file opened in a group beside it, and the cases after this one would have the page at half its width, with
           that file's editor where the keyboard's typing goes. */
        const left = await call(`const d = vscode.workspace.textDocuments.find((x) => x.uri.toString() === arg);
          if (d) { await vscode.window.showTextDocument(d); await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor"); }
          return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input && x.input.uri && x.input.uri.toString() === arg).length;`, other).catch(() => -1);
        const whole = await pageWidth(f, 0);
        check(!!other && left === 0 && !!whole, `${STEP}: ${side}: the file the tab case opened is closed again, and the page is as wide as before it`, { file: other, tabsLeft: left, width: whole });
      }
      /* Type into the page's box only after clicking it, or the keys could land in another editor's file. */
      const send = async (words) => {
        await f.click(box[side], { timeout: 10000 }).catch(() => {});
        const focused = await until(() => f.evaluate((sel) => { const b = document.querySelector(sel); const a = document.activeElement;
          return document.hasFocus() && !!b && !!a && (a === b || b.contains(a)) ? true : null; }, box[side]).catch(() => null), 3000, 100);
        if (!check(!!focused, `${STEP}: ${side}: a click on the message box gives it the keyboard's focus, for "${words}"`)) return false;
        await page.keyboard.type(words, { delay: 2 });
        await page.keyboard.press('Enter');
        return true;
      };
      const shows = (w, ms = 30000) => until(() => f.evaluate((x) => (document.body.innerText.includes(x) ? true : null), w).catch(() => null), ms, 200);
      const replyWas = prepared.model.state.reply;
      if (doing('queue')) {
        await begin('idle');
        prepared.model.state.reply = () => 'Queued turn done.';
        prepared.model.hold();
        await f.evaluate(JW.mark, 'typing');
        await send('Jump watch, the first of two');
        await f.evaluate(JW.mark, 'held');
        await framesMore(f, 60);
        await f.evaluate(JW.mark, 'typing');
        await send('Jump watch, the second, sent while the first runs');
        await f.evaluate(JW.mark, 'sent while running');
        await framesMore(f, 90);
        await f.evaluate(JW.mark, 'released');
        prepared.model.release();
        await shows('Queued turn done.');
        await framesMore(f, 120);
        report(side, 'queue', await f.evaluate(JW.stop).catch(() => null));
        prepared.model.state.reply = replyWas;
      }
      if (doing('stop')) {
        await begin('idle');
        prepared.model.hold();
        await f.evaluate(JW.mark, 'typing');
        await send('Jump watch, to be stopped');
        await f.evaluate(JW.mark, 'held');
        await framesMore(f, 60);
        await f.evaluate(JW.mark, 'esc once');
        await page.keyboard.press('Escape');
        await framesMore(f, 60);
        await f.evaluate(JW.mark, 'esc again');
        await page.keyboard.press('Escape');
        await framesMore(f, 90);
        prepared.model.release();
        await f.evaluate(JW.mark, 'after');
        await framesMore(f, 60);
        report(side, 'stop', await f.evaluate(JW.stop).catch(() => null));
      }
      if (doing('approval')) {
        await begin('idle');
        prepared.model.state.reply = () => turnReply({ ask: true });
        await f.evaluate(JW.mark, 'typing');
        await send('Jump watch, a command that asks first');
        await f.evaluate(JW.mark, 'asking');
        const allow = /^(Allow once|Yes|Approve|Allow|Run)\b/;
        const asked = await until(() => f.evaluate((re) => [...document.querySelectorAll('button')].some((b) => b.getClientRects().length && new RegExp(re).test(b.innerText.trim())) || null, allow.source).catch(() => null), 30000, 200);
        check(!!asked, `${STEP}: ${side}: a command that asks to run outside the sandbox shows the buttons to approve it`);
        await framesMore(f, 60);
        await f.evaluate(JW.mark, 'allowed');
        await f.evaluate((re) => { const b = [...document.querySelectorAll('button')].find((x) => x.getClientRects().length && new RegExp(re).test(x.innerText.trim())); if (b) b.click(); return !!b; }, allow.source).catch(() => false);
        await shows(END, 30000);
        await f.evaluate(JW.mark, 'after');
        await framesMore(f, 90);
        report(side, 'approval', await f.evaluate(JW.stop).catch(() => null));
        prepared.model.state.reply = replyWas;
      }
      if (doing('model')) {
        await begin('idle');
        await f.evaluate(JW.mark, 'model popup');
        const opened = await f.evaluate((tower) => {
          const b = tower ? document.getElementById('model')
            : [...document.querySelectorAll('[data-jw-part="row"] button')].find((x) => /\b(Low|Medium|High|Extra high)\b/.test(x.innerText));
          if (!b) return false;
          b.click();
          return true;
        }, side === 'tower').catch(() => false);
        check(opened, `${STEP}: ${side}: the model button opens its popup`);
        await framesMore(f, 60);
        await f.evaluate(JW.mark, 'popup closed');
        await page.keyboard.press('Escape');
        await framesMore(f, 60);
        report(side, 'model', await f.evaluate(JW.stop).catch(() => null));
      }
      if (doing('attach')) {
        await begin('idle');
        await f.evaluate(JW.mark, 'image pasted');
        await f.evaluate((sel) => {
          const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
          const dt = new DataTransfer();
          dt.items.add(new File([bytes], 'shot.png', { type: 'image/png' }));
          const box = document.querySelector(sel);
          if (!box) return false;
          box.focus();
          box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
          return true;
        }, box[side]).catch(() => false);
        await framesMore(f, 90);
        report(side, 'attach', await f.evaluate(JW.stop).catch(() => null));
      }
      if (doing('tabback')) await tabBack(t, side, f, cases.find((c) => c.name === 'short'), keep);
      prepared.model.release();
      prepared.model.state.reply = replyWas;
      await f.evaluate(JW.stop).catch(() => {});
      if (doing('newtab')) await newPage(t, side, 'tab', keep);
      if (doing('newside')) await sideLeftAsFound((x) => newPage(x, side, 'side', keep))(t);
    }
    console.log(`  note  ${STEP}: jumps by page and case ${JSON.stringify(tally)}`);
    fs.writeFileSync(path.join(keep, 'tally.json'), JSON.stringify(tally, null, 2));
  } finally {
    await setTheme(themeWas).catch(() => {});
    const unsaved = await call('return vscode.workspace.textDocuments.filter((d) => d.isDirty).map((d) => d.uri.toString());').catch(() => null);
    check(Array.isArray(unsaved) && !unsaved.length, `${STEP}: the step leaves no file with unsaved changes, so no save prompt comes when the editors are closed after it`, unsaved);
    await compare.close(t);
  }
}

module.exports = { run: ownTabsClosed(run, compare.closeOfficial), wanted, turnReply, callFor, outputsIn, escalated, STEP };
