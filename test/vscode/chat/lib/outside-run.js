// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An `opencode run --session <id>` from a terminal continuing a conversation that runs in the conversation host
 * (agentTower.chat.runInBackground), on the fake backend: a process named opencode with that command line stands in for
 * the run, which marks a turn begun in the fake backend's record as it starts and adds that turn before it ends. While
 * it runs, the conversation's open tab shows its history under the banner of a page another program holds, with the
 * message box out of use, and its row in the session list has the green dot of a turn, not a detached command's ring.
 * Once it ends, the banner goes and the tab shows the turn it added, and within moments its row no longer runs there
 * nor counts the run as a second process. Run again with the tab closed, its row runs there
 * and a click on it says where it runs and opens nothing; once that run ends, the row opens the conversation with that
 * run's turn too. The setting goes back off.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const FIRST = 'Say: before the run';
/* The run's folder is in its place's label where another program's folder can be read: on Linux and macOS, not on
   Windows, where the run is named alone (chat/src/opencode/elsewhere.js windowsProcesses). */
const NAMED = process.platform !== 'win32';
const PLACE = NAMED ? 'opencode run in <a folder>' : 'opencode run';
const BANNER = NAMED ? /^Open in opencode run in .+\. This tab opens it here once it is closed there\.$/
  : /^Open in opencode run\. This tab opens it here once it is closed there\.$/;
const RUNS_IN = NAMED ? /^Runs in opencode run in / : /^Runs in opencode run$/;
const REFUSED = NAMED ? /is open in opencode run in .+\. Close it there first, so that two programs do not write the same conversation\./
  : /is open in opencode run\. Close it there first, so that two programs do not write the same conversation\./;

/* The fake backend's record of the last turn of `id` in `file` once more, as the run would have added it: the user's
   words `said`, the reply `reply`, ending at `at`. */
function addTurn(file, id, said, reply, at) {
  const db = JSON.parse(fs.readFileSync(file, 'utf8'));
  const s = db.sessions[id];
  let from = s.events.length - 1;
  while (from > 0 && s.events[from].type !== 'turnStart') from--;
  const turn = s.events.slice(from);
  const user = turn.find((e) => e.type === 'userMessage');
  let text = JSON.stringify(turn).split(JSON.stringify(user.text).slice(1, -1)).join(said);
  for (const [, v] of text.matchAll(/"(?:turnId|messageId|id)":"([^"]+)"/g)) text = text.split(`"${v}"`).join(`"${v}-${at}"`);
  const added = JSON.parse(text).map((e) => ({ ...e, ...(e.at ? { at } : {}) }));
  for (const e of added) {
    if (typeof e.delta === 'string') e.delta = reply;
    if (typeof e.text === 'string' && e.type !== 'userMessage') e.text = reply;
  }
  s.events.push(...added);
  s.lastUserAt = at - 100;
  s.lastReplyAt = at;
  s.lastActiveAt = at;
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(db));
  fs.renameSync(`${file}.tmp`, file);
}

/* What a run writes as it starts on a turn of `id`: OpenCode's record of it says a turn began. */
function begin(file, id) {
  const db = JSON.parse(fs.readFileSync(file, 'utf8'));
  db.sessions[id].lastUserAt = Date.now();
  db.sessions[id].lastActiveAt = Date.now();
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(db));
  fs.renameSync(`${file}.tmp`, file);
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith, reload, chatHome, chatUris, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, reload, chatHome, chatUris, root } = t;
  const { setting } = require('./window').helpers(call);
  const db = path.join(chatHome, 'fake-backend.json');
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  /* node, under the name opencode, runs the script named run in its folder: `opencode run --session <id> go on`. On
     Windows a program is started by its .exe, and a process is named by the file it was started from, so there node
     is linked as opencode.exe rather than through a symbolic link, which would name the process node.exe. */
  const bin = path.join(root, 'outside-run-bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'run'), 'setTimeout(() => {}, 600000);\n');
  const program = path.join(bin, process.platform === 'win32' ? 'opencode.exe' : 'opencode');
  if (!fs.existsSync(program)) {
    if (process.platform !== 'win32') fs.symlinkSync(process.execPath, program);
    else { try { fs.linkSync(process.execPath, program); } catch (_) { fs.copyFileSync(process.execPath, program); } }
  }
  const runs = [];
  const startRun = (id) => {
    const p = cp.spawn(program, ['run', '--session', id, 'go on'], { cwd: bin, stdio: 'ignore' });
    runs.push(p);
    begin(db, id);
    return p;
  };
  const stopRun = (p) => { try { p.kill('SIGKILL'); } catch (_) { /* gone */ } };
  const list = require('./session-list').create({ page, call, until, sleep });
  const toast = (re) => page.evaluate((src) => [...document.querySelectorAll('.notification-toast')].map((e) => e.textContent).find((x) => new RegExp(src).test(x)) || null, re.source);
  /* The hover's lines for the run: its folder once, in the place's own line, and its start on the line of its process,
     not on a line of its own that reads as the conversation's. */
  const placeSaid = (tip) => {
    const lines = tip.split('\n').map((l) => l.trim());
    const at = lines.findIndex((l) => RUNS_IN.test(l));
    const dir = at >= 0 ? lines[at].replace(RUNS_IN, '') : '';
    return at >= 0 && /^Process \d+(?: on \S+)?, started \d{4}-\d\d-\d\d \d\d:\d\d$/.test(lines[at + 1] || '')
      && !lines.some((l) => /^Folder: /.test(l)) && lines.filter((l) => /^Started /.test(l)).length <= 1 && (!NAMED || tip.split(dir).length === 2);
  };
  const pageOf = (f) => f.evaluate(() => {
    const b = document.querySelector('#heldBar .held-text');
    return { banner: b && b.offsetParent ? b.textContent : '', inert: document.getElementById('composer').inert === true, log: document.getElementById('log').textContent, idle: document.body.dataset.status === 'idle' };
  });
  try {
    // R1. The setting on, after a reload: the conversation runs in the host.
    await setting('agentTower.chat.runInBackground', true);
    await reloaded();
    check(await ext('return api.test.usesHost();') === true, 'with agentTower.chat.runInBackground on, the chat pages use the conversation host');

    // R2. A conversation with one turn.
    const before = (await chatUris()) || [];
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const uri = await until(async () => ((await chatUris()) || []).find((u) => !before.includes(u)) || null, 15000);
    const id = uri ? uri.slice('agenttowerchat-session:/'.length) : '';
    let f = id ? await frameWith(page, '#input', 30000, id) : null;
    if (f) { await f.fill('#input', FIRST); await f.press('#input', 'Enter'); }
    const said = f ? await until(async () => { const s = await pageOf(f); return (s.idle && s.log.includes('before the run')) || null; }, 30000) : null;
    check(!!said, 'a conversation in the host has a turn', id);
    if (!said) return;

    // R3. The run starts while the tab is open: within the time OpenCode's database takes to change and the page to look, the tab is held.
    const first = startRun(id);
    const held = await until(async () => { const s = await pageOf(f); return s.banner ? s : null; }, 30000);
    check(!!held && BANNER.test(held.banner) && held.inert, 'the open tab shows the history under a banner that says where the conversation runs, and its message box is out of use', held && { banner: held.banner, inert: held.inert });
    await page.mouse.move(2, 450);
    await shot('or1-held-tab', { part: '#workbench\\.parts\\.editor', features: ['outside-run'],
      expect: `The chat tab of "${FIRST.slice(5)}" in front: above the log a yellow-edged banner with a lock, "Open in ${PLACE}. This tab opens it here once it is closed there." and a Try again button; the log shows the message "${FIRST}" and its reply; the message box below is dimmed and takes no input.` });

    // R4. Its row runs: the green dot of a turn, not the green ring of a detached command. Shown in this window, it has
    // the solid stripe of a row open here, which the list draws in place of the one of a row open elsewhere.
    await list.show();
    const rows = await list.wait((r) => { const x = list.find(r, id); return x && x.dot === 'green'; }, 40000);
    check(!!rows, 'its row in the session list has the green dot of a turn running, not the ring of a detached command', list.find(rows || await list.rows(), id));
    await list.row(id).hover();
    const openTip = await until(async () => { const x = await list.hover(); return /Runs in opencode run/.test(x) ? x : null; }, 10000);
    check(!!openTip && placeSaid(openTip), NAMED ? 'its hover, the tab open, names the run\'s folder once, in "Runs in opencode run in …", and the run\'s start on the line of its process'
      : 'its hover, the tab open, says it runs in "opencode run", and the run\'s start on the line of its process', openTip || await list.hover());
    await shot('or5-row-hover-tab-open', { part: '#workbench\\.parts\\.sidebar', features: ['outside-run'],
      expect: `The session list in the side bar with the row of "${FIRST.slice(5)}" and its hover box open under it: "Open in this window", then "Runs in ${PLACE}" and under it one indented line "Process <number>, started <date and time>"; no line "Folder:" and no second line beginning "Started" after it.` });
    await list.away();

    // R5. The run ends: the banner goes, the message box is in use again, and the tab shows the turn the run added.
    addTurn(db, id, 'go on', 'OCRUN-DONE', Date.now());
    stopRun(first);
    const freed = await until(async () => { const s = await pageOf(f); return !s.banner && !s.inert && s.log.includes('OCRUN-DONE') ? s : null; }, 30000);
    check(!!freed, 'once the run has ended, the banner goes, the message box is in use again and the tab shows the turn the run added', await pageOf(f));
    await page.mouse.move(2, 450);
    await shot('or3-after-run', { part: '#workbench\\.parts\\.editor', features: ['outside-run'],
      expect: `The chat tab of "${FIRST.slice(5)}" with no banner: the log shows "${FIRST}" and its reply, then "go on" and the reply "OCRUN-DONE", the turn the run added; the message box below is in use again.` });
    /* Its row, as the banner goes: not the 10 to 30 seconds after which the list would read the processes again by itself. */
    const gone = Date.now();
    await list.show();
    const rowFree = await list.wait((r) => { const x = list.find(r, id); return x && x.dot !== 'green' && !/processes/.test(x.marks); }, 3000);
    const took = Date.now() - gone;
    console.log(`  note  the row stopped running there ${took} ms after the banner went`);
    check(!!rowFree, 'and within three seconds of the banner going, its session list row no longer runs there nor counts the run as a second process', list.find(rowFree || await list.rows(), id));
    await page.mouse.move(2, 450);
    await shot('or3b-row-after-run', { part: '#workbench\\.parts\\.sidebar', features: ['outside-run'],
      expect: `The session list in the side bar with the row of "${FIRST.slice(5)}" in the conversations open here (a solid stripe at its start): no green dot before its title and no red "· 2 processes" after it. Rows an earlier step left may be there too. No error.` });
    await list.away();

    // R6. Run again with the tab closed: a click on its row says where it runs and opens nothing.
    await call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;');
    await until(async () => !((await chatUris()) || []).includes(uri) || null, 10000);
    const second = startRun(id);
    await list.show();
    const there = await list.wait((r) => { const x = list.find(r, id); return x && x.dot === 'green' && x.dim; }, 40000);
    check(!!there, 'with its tab closed and the run going again, its row runs there: the green dot, dimmed as one open in another program', list.find(there || await list.rows(), id));
    await list.row(id).hover();
    const tip = await until(async () => { const x = await list.hover(); return /Runs in opencode run/.test(x) ? x : null; }, 10000);
    check(!!tip && !/detached/i.test(tip) && placeSaid(tip), 'its hover says it runs in that opencode run, in the same words as with the tab open, and names no detached command', tip || await list.hover());
    await shot('or2-row-runs-there', { part: '#workbench\\.parts\\.sidebar', features: ['outside-run'],
      expect: `The session list in the side bar with the row of "${FIRST.slice(5)}" dimmed, a green dot before its title and, as the pointer rests on it, the row's buttons (a pin, a pencil, an archive box) at its end in place of its marks, and its hover box open under it: "Runs in ${PLACE}" and under it one indented line "Process <number>, started <date and time>"; no line "Folder:", no second "Started" line after it, and no line about detached commands.` });
    await list.away();
    await list.row(id).click();
    const told = await until(() => toast(REFUSED), 10000);
    await sleep(500);
    check(!!told && !((await chatUris()) || []).includes(uri), 'a click on the row says where it runs and opens no tab', { told, tabs: await chatUris() });
    await shot('or4-row-click-refused', { features: ['outside-run'],
      expect: `The session list in the side bar with the dimmed row of "${FIRST.slice(5)}" and its green dot; no chat tab of it is open (the editor area may show another conversation's tab, such as an empty "New conversation"), and a notification at the bottom right reads ""${FIRST.slice(5)}" is open in ${PLACE}. Close it there first, so that two programs do not write the same conversation."` });

    // R7. That run ends too: the row opens the conversation, which shows the turn it added while no tab was open.
    /* Its end is later than what the page last showed by more than the slack between the two clocks (outside.js). */
    addTurn(db, id, 'once more', 'UNSEEN-DONE', Date.now() + 8000);
    stopRun(second);
    const free = await list.wait((r) => { const x = list.find(r, id); return x && !x.dim; }, 40000);
    check(!!free, 'once the run has ended, its row is no longer held elsewhere', free ? undefined : {
      row: list.find(await list.rows().catch(() => []), id) || null, hover: await list.hoverOf(id),
      backend: ((await ext('return api.test.sessions();').catch(() => null)) || []).filter((r) => r.id === id)
        .map((r) => ({ status: r.status, open: r.open, live: r.live, elsewhere: r.elsewhere })) });
    await list.row(id).click();
    f = await frameWith(page, '#input', 30000, id);
    const shown = f ? await until(async () => { const s = await pageOf(f); return s.log.includes('UNSEEN-DONE') && !s.banner ? s : null; }, 30000) : null;
    check(!!shown, 'the row opens it again with the turn that run added, though no tab saw it', f && await pageOf(f));
    await list.away();
  } finally {
    for (const p of runs) stopRun(p);
    await setting('agentTower.chat.runInBackground', false);
    await reloaded();
  }
  check(await ext('return api.test.usesHost();') === false, 'with the setting back off, the chat pages run their engines in the window again');
}

module.exports = { run };
