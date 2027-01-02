// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation whose agent goes on in the conversation host (agentTower.chat.runInBackground) after its tab closed
 * counts as open, on the fake backend. Two conversations, "Alive lead" and "Alive docs"; a turn runs in Alive docs when
 * its tab closes. Agent Tower's openConversation, which a conversation link, the arrow on a Conversations row and a
 * notice's Open run, opens its tab again in this window at once, asking no other window first, and the page has the
 * reply that came meanwhile. With its tab closed again, a message through Agent Tower's deliver() reaches it and starts
 * a turn without its tab coming back, and a supervisor's model change applies to it at once. With Alive lead in front
 * the Supervisor panel lists it while a turn runs in it, and ticking it there makes Alive lead its lead; once the host
 * just keeps it idle, the panel leaves it out and counts it as ticked but not open, and supervise_relay still passes it
 * a message, which a window then shows. With New conversations turned on there for Alive lead, a conversation opened
 * after that is ticked for Alive lead, since it started after the setting was turned on. Once Stop Background
 * Conversations has stopped the host, openConversation opens the conversation in this window without asking the
 * others, since no window's entry shows it. The setting goes back off.
 *
 * Each turn that keeps Alive docs busy waits on the fake backend's release file (chat/test/vscode/fake-backend.js
 * AGENT_TOWER_CHAT_FAKE_RELEASE): the step ends it once it has done what needs the turn running, and its seconds remain
 * the longest it waits. The variable goes into OpenCode's environment once the window runs its conversations in the
 * host, so that the change restarts the host's OpenCode with it, whether the host started now or an earlier step left it
 * running.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CORE = 'const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ap = (e.isActive ? e.exports : await e.activate()).agentTower;';
const SCHEME = 'agenttowerchat-session:/';
const EDITOR = '#workbench\\.parts\\.editor';

/* t: { page, call, ext, check, shot, until, sleep, frameWith, reload, home, chatHome, chatUris, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, reload, home, chatHome, chatUris, root } = t;
  const { setting } = require('./window').helpers(call);
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const d = dirs(path.join(home, '.agent-tower'));
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const inFront = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";');
  const held = async (id) => ((await askHost('conversations', { d }).catch(() => null)) || []).filter((c) => c.id === id);
  const shownHere = async (id) => ((await chatUris()) || []).some((u) => u.startsWith(`${SCHEME}${id}`));
  const closeTab = async (id) => {
    await call('const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.uri.path.split("/")[1] === arg); await vscode.window.tabGroups.close(tabs); return true;', id).catch(() => {});
    return until(async () => { const h = await held(id); return !(await shownHere(id)) && h.length === 1 && h[0].attached === 0 ? h : null; }, 20000);
  };
  /* What the fake backend recorded of conversation `id` (chat/test/vscode/fake-backend.js). */
  const said = (id) => {
    try { return JSON.stringify((((JSON.parse(fs.readFileSync(path.join(chatHome, 'fake-backend.json'), 'utf8')).sessions || {})[id] || {}).events) || []); } catch (_) { return ''; }
  };
  /* The requests this window wrote to the other windows to open a conversation (src/window-open.js). */
  const shared = await call('const p = require("path"), os = require("os"); return process.env.AGENT_WORK_PLAN_HOME || p.join(os.homedir(), ".agent-work-plan");');
  const openRequests = () => { try { return fs.readdirSync(path.join(shared, 'open')).filter((n) => /\.(json|gone|taken|done)$/.test(n)); } catch (_) { return []; } };
  const notOpenToasts = () => page.evaluate(() => [...document.querySelectorAll('.notification-toast')].map((e) => e.textContent).filter((x) => /is not open in any VS Code window/.test(x)));
  /* Ends the "Wait <n> seconds" turn under way: each call writes the release file something it did not say before. */
  const releaseFile = path.join(root, 'alive-release');
  let releases = 0;
  const release = () => { try { fs.writeFileSync(releaseFile, String(++releases)); } catch (_) { /* the turn waits all its seconds */ } };
  /* The environment goes once the window runs its conversations here again, so that its change restarts only this
     window's OpenCode. */
  const done = async () => { await setting('agentTower.chat.runInBackground', false); await reloaded(); await setting('agentTower.chat.opencode.environment', undefined); };

  // A1. The setting on, after a reload.
  await setting('agentTower.chat.runInBackground', true);
  await reloaded();
  check(await ext('return api.test.usesHost();') === true, 'with agentTower.chat.runInBackground on, the chat pages use the conversation host');
  await setting('agentTower.chat.opencode.environment', { AGENT_TOWER_CHAT_FAKE_RELEASE: releaseFile });

  // A2. Two conversations, named.
  const say = async (f, text) => { await f.fill('#input', text); await f.press('#input', 'Enter'); };
  const idle = (f) => until(() => f.evaluate(() => document.body.dataset.status === 'idle' || null), 30000);
  const fresh = async (title) => {
    const known = (await chatUris()) || [];
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const id = await until(async () => { const x = await inFront(); return x && !known.some((u) => u.startsWith(`${SCHEME}${x}`)) ? x : null; }, 15000) || '';
    const f = id ? await frameWith(page, '#input', 30000, id) : null;
    if (!f) return { id, f };
    await say(f, 'Reply with only the word ready.');
    await idle(f);
    await ext('return api.test.rename(arg.id, arg.title);', { id, title });
    return { id, f };
  };
  const lead = await fresh('Alive lead');
  const docs = await fresh('Alive docs');
  check(!!lead.f && !!docs.f && lead.id !== docs.id, 'two conversations open in the host, Alive lead and Alive docs', { lead: lead.id, docs: docs.id });
  if (!lead.f || !docs.f) { await done(); return; }
  const OC = (await ext('return api.test.source.id;')) || 'opencode';
  const D = docs.id, L = lead.id;

  // A3. A turn runs in Alive docs, and its tab closes: the host goes on with it, no window on it.
  await say(docs.f, 'Wait 15 seconds, then reply with only the word survived.');
  await until(async () => { const h = await held(D); return h.length === 1 && h[0].state === 'working' ? h : null; }, 15000);
  const away = await closeTab(D);
  check(!!away && away[0].state === 'working', 'with its tab closed the host goes on with its turn, and no window shows it', away || await held(D));
  /* The turn has run on with its tab closed; its reply now comes while the tab is still closed. */
  release();

  // A4. openConversation opens its tab again here at once, asking no other window, and its page has the reply.
  const asked = openRequests().length;
  const at = Date.now();
  call(`return vscode.commands.executeCommand("agentTower.openConversation", { sourceId: ${JSON.stringify(OC)}, sessionId: arg, title: "Alive docs" });`, D).catch(() => {});
  const back = await until(() => shownHere(D), 10000);
  const took = Date.now() - at;
  console.log(`  note  the link took ${took} ms to open its tab again here`);
  check(!!back && took < 4000 && openRequests().length === asked && !(await notOpenToasts()).length,
    'a link to it opens its tab again in this window at once, asking no other window and saying nothing about it not being open', { back, took, requests: openRequests().length - asked });
  const g = back ? await frameWith(page, '#input', 30000, D) : null;
  const reply = g ? await until(() => g.evaluate(() => [...document.querySelectorAll('#log .msg.reply')].some((r) => /survived/.test(r.textContent)) || null), 40000) : null;
  check(!!reply, 'and its page has the reply of the turn that went on while its tab was closed');
  await page.mouse.move(2, 450);
  await shot('ha1-reopened', { part: EDITOR, features: ['host-alive'],
    expect: 'The "Alive docs" chat tab in front, opened again from a link after its tab was closed during a turn. Its page shows "Reply with only the word ready." with the reply "ready", then "Wait 15 seconds, then reply with only the word survived." with the reply "survived". No notice saying the conversation is not open, and no error.' });

  // A5. Its tab closed again: a message through deliver() reaches it and starts a turn; its tab does not come back.
  await closeTab(D);
  const sent = await call(`${CORE} return ap.deliver({ sourceId: ${JSON.stringify(OC)}, sessionId: arg, text: "Reply with only the word delivered." });`, D, 60000).catch((e) => ({ outcome: 'threw', reason: String(e) }));
  const replied = await until(() => (/delivered/.test(said(D)) ? true : null), 30000);
  check(!!sent && sent.outcome === 'submitted' && !!replied && !(await shownHere(D)),
    'a message delivered to it with its tab closed is submitted, it replies, and its tab stays closed', { sent, replied, shown: await shownHere(D) });

  // A6. A supervisor's model change applies to it now.
  await until(async () => { const h = await held(D); return h.length === 1 && h[0].state === 'stopped' && h[0].attached === 0 ? h : null; }, 30000);
  const mAt = Date.now();
  const changed = await call(`${CORE} return ap.setModel({ sourceId: ${JSON.stringify(OC)}, sessionId: arg.id, model: "fake/fake-large", effort: "", by: { key: arg.by, title: "Alive lead" } });`, { id: D, by: `${OC}:${L}` }, 60000).catch((e) => ({ outcome: 'threw', reason: String(e) }));
  const mTook = Date.now() - mAt;
  console.log(`  note  the model change took ${mTook} ms`);
  check(!!changed && changed.outcome === 'set' && !/when it opens/.test(changed.reason || '') && mTook < 4000 && !(await shownHere(D)),
    'a supervisor\'s model change to it applies now, asking no other window, and its tab stays closed', { changed, took: mTook });

  // A7. With Alive lead in front, the Supervisor panel lists Alive docs while a turn runs in it in the host with no
  //     window showing it, and ticking it there makes Alive lead its lead. Once that turn ends the host just keeps it
  //     idle, and the panel leaves it out, counting it as ticked but not open (src/supervisors/window.js onPanel);
  //     supervise_relay still passes it a message, and a window then shows it.
  const data = path.join(shared, 'supervisors');
  const tableFile = path.join(data, 'stewards.json');
  const writeTable = (x) => { fs.mkdirSync(data, { recursive: true }); fs.writeFileSync(`${tableFile}.tmp`, JSON.stringify(x)); fs.renameSync(`${tableFile}.tmp`, tableFile); };
  const docsKey = `${OC}:${D}`;
  const row = `input[data-key$=${JSON.stringify(`:${D}`)}]`;
  const NEW_SWITCH = 'input[data-switch="new"]';
  /* The Supervisor panel's text, as evidence for a check: a page with no text of its own is the webview's outer frame. */
  const panelText = async () => {
    const f = await frameWith(page, NEW_SWITCH, 5000);
    return f ? String(await f.evaluate(() => document.body.innerText).catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 600) : '';
  };
  const long = await call(`${CORE} return ap.deliver({ sourceId: ${JSON.stringify(OC)}, sessionId: arg, text: "Wait 60 seconds, then reply with only the word unhurried." });`, D, 60000).catch((e) => ({ outcome: 'threw', reason: String(e) }));
  const working = await until(async () => { const h = await held(D); return h.length === 1 && h[0].state === 'working' && h[0].attached === 0 ? h : null; }, 15000);
  await call(`return vscode.commands.executeCommand("agentTower.openConversation", { sourceId: ${JSON.stringify(OC)}, sessionId: arg, title: "Alive lead" });`, L).catch(() => {});
  const lf = await frameWith(page, '#input', 30000, L);
  const pAt = Date.now();
  await call('await vscode.commands.executeCommand("agentTower.supervisor.focus"); return true;').catch(() => {});
  const panel = await frameWith(page, row, 30000);
  console.log(`  note  the Supervisor panel listed Alive docs ${Date.now() - pAt} ms after it was focused`);
  check(!!long && long.outcome === 'submitted' && !!working && !!panel && !(await shownHere(D)),
    'with Alive lead in front, the Supervisor panel lists Alive docs while a turn runs in it in the host, though no window shows it',
    { sent: long, working: !!working, panel: !!panel, shown: await shownHere(D), text: panel ? '' : await panelText() });
  if (panel) await panel.click(row).catch(() => {});
  const ticked = panel ? await until(async () => {
    const got = await call(`${CORE} return ap.stewardsOf(${JSON.stringify(OC)}, arg);`, D).catch(() => null);
    return Array.isArray(got) && got.some((x) => x.sessionId === L && x.lead === true) ? got : null;
  }, 20000) : null;
  check(!!ticked, 'ticking it there makes Alive lead its lead supervisor', ticked);
  /* The panel listed it and took the tick while its turn ran; what follows needs that turn over. */
  release();
  const quiet = working ? await until(async () => { const h = await held(D); return h.length === 1 && h[0].state === 'stopped' && h[0].attached === 0 ? h : null; }, 90000) : null;
  const off = quiet ? await until(async () => {
    const f = await frameWith(page, NEW_SWITCH, 5000);
    return f ? f.evaluate((s) => (!document.querySelector(s) && /ticked conversations? (is|are) not open/.test(document.body.innerText)) || null, row).catch(() => null) : null;
  }, 20000) : null;
  check(!!quiet && !!off && !(await shownHere(D)),
    'once that turn ends and the host just keeps it idle, the panel leaves it out and counts it as ticked but not open',
    { quiet: !!quiet, off: !!off, text: off ? '' : await panelText() });
  if (lf) {
    await lf.fill('#input', `Use the supervise_relay tool to pass ${docsKey} this message: Reply with only the word relayed.`);
    await lf.press('#input', 'Enter');
  }
  /* What the host's conversation recorded: the message as it came, signed with its supervisor's line, and the reply to it. */
  const RELAYED = 'Reply with only the word relayed.';
  const heard = () => {
    let evs = [];
    try { evs = (((JSON.parse(fs.readFileSync(path.join(chatHome, 'fake-backend.json'), 'utf8')).sessions || {})[D] || {}).events) || []; } catch (_) { evs = []; }
    const at = evs.findIndex((e) => e && e.type === 'userMessage' && String(e.text).endsWith(RELAYED));
    if (at < 0) return null;
    const reply = evs.slice(at + 1).filter((e) => e && e.type === 'text').map((e) => e.delta).join('');
    return { first: String(evs[at].text).split('\n')[0], reply };
  };
  const relayed = await until(() => { const h = heard(); return h && /relayed/.test(h.reply) ? h : null; }, 60000);
  /* A tab the relay would open comes within a second or two of the message; this waits longer than that. */
  await sleep(5000);
  const tabless = !(await shownHere(D)) && !(await held(D)).some((h) => h.attached > 0);
  check(!!relayed && /^Sent by the supervisor .*Alive lead/.test(relayed.first) && tabless,
    'supervise_relay passes it the message in the host, signed with its supervisor\'s line; it answers, and no tab of it opens', { relayed, tabless, held: await held(D) });
  /* Opened afterwards, its page draws the message as its supervisor's, as one a page took while it was open. */
  await call(`return vscode.commands.executeCommand("agentTower.openConversation", { sourceId: ${JSON.stringify(OC)}, sessionId: arg, title: "Alive docs" });`, D).catch(() => {});
  const rf = (await until(() => shownHere(D), 15000)) ? await frameWith(page, '#input', 30000, D) : null;
  const drawn = rf ? await until(() => rf.evaluate((words) => {
    const m = [...document.querySelectorAll('#log .msg.user:not(.queued-msg)')].find((x) => ((x.querySelector('.bubble') || {}).textContent || '') === words);
    if (!m) return null;
    const by = m.querySelector('.relay-by');
    return { relayed: m.classList.contains('supervisor'), by: by ? by.textContent.replace(/\s+/g, ' ').trim() : '' };
  }, RELAYED).catch(() => null), 20000) : null;
  check(!!drawn && drawn.relayed && drawn.by === 'Sent by Alive lead',
    'opened afterwards, its page draws the message as one its supervisor passed on, "Sent by Alive lead" under it, as a page open at the time draws it', drawn);
  await page.mouse.move(2, 450);
  await shot('ha3-relayed-unshown', { part: EDITOR, features: ['host-alive', 'message from another conversation'],
    expect: 'The "Alive docs" chat tab, opened after its supervisor Alive lead passed it a message while its tab was closed. Near the bottom, "Reply with only the word relayed." in a box like the user\'s own but with a purple bar down its left edge, small grey "Sent by Alive lead" under it with the name in the link colour, then the reply "relayed". Above it the earlier messages with blue bars. No error.' });

  // A7b. With New conversations turned on for Alive lead in the Supervisor panel, a conversation opened after it is
  //      ticked for Alive lead: the host's supervisors take a conversation in as new by when it started, which the
  //      OpenCode list rows in the host give.
  await call(`return vscode.commands.executeCommand("agentTower.openConversation", { sourceId: ${JSON.stringify(OC)}, sessionId: arg, title: "Alive lead" });`, L).catch(() => {});
  await until(async () => ((await inFront()) === L ? true : null), 10000);
  await call('await vscode.commands.executeCommand("agentTower.supervisor.focus"); return true;').catch(() => {});
  const switches = await frameWith(page, NEW_SWITCH, 30000);
  if (switches && !await switches.evaluate((s) => document.querySelector(s).checked, NEW_SWITCH).catch(() => false)) await switches.click(NEW_SWITCH).catch(() => {});
  const newOn = await until(async () => {
    try { const x = JSON.parse(fs.readFileSync(tableFile, 'utf8')); const s = (x.stewards || {})[`${OC}:${L}`]; return s && s.newSince ? s.newSince : null; } catch (_) { return null; }
  }, 15000);
  check(!!newOn, "New conversations in the Supervisor panel turns on for Alive lead, with Alive lead in front", { panel: !!switches, newOn });
  const later = await fresh('Alive new');
  const N = later.id;
  const takenIn = N ? await until(async () => {
    const got = await call(`${CORE} return ap.stewardsOf(${JSON.stringify(OC)}, arg);`, N).catch(() => null);
    return Array.isArray(got) && got.some((x) => x.sessionId === L) ? got : null;
  }, 40000) : null;
  check(!!N && !!takenIn, 'a conversation opened in the host after that is ticked for Alive lead by New conversations', { id: N, stewards: takenIn });
  if (N) {
    await call(`return vscode.commands.executeCommand("agentTower.openConversation", { sourceId: ${JSON.stringify(OC)}, sessionId: arg, title: "Alive lead" });`, L).catch(() => {});
    await until(async () => ((await inFront()) === L ? true : null), 10000);
    await call('await vscode.commands.executeCommand("agentTower.supervisor.focus"); return true;').catch(() => {});
    const newRow = `input[data-key$=${JSON.stringify(`:${N}`)}]`;
    const panel2 = await frameWith(page, newRow, 30000);
    const boxed = panel2 ? await until(() => panel2.evaluate((s) => { const b = document.querySelector(s); return !!b && b.checked || null; }, newRow).catch(() => null), 15000) : null;
    check(!!boxed, "with Alive lead in front, the Supervisor panel has Alive new ticked and New conversations on");
    await page.mouse.move(2, 300);
    await shot('ha2-new-conversation-ticked', { part: '#workbench\\.parts\\.panel', features: ['host-alive', 'New conversations'],
      expect: 'The Supervisor panel at the bottom of the window, about the conversation "Alive lead": the line "Alive lead" with a small icon, a blue square with a bright gold crown on it, after it, and the words "manages 1 conversation", then the switches "All, including new ones" unticked and "New conversations" ticked. Under them the OpenCode group lists the open conversations, among them "Alive docs" and "Alive new", both ticked. No error.' });
    await closeTab(N).catch(() => null);
  }
  writeTable({ version: 5, stewards: {}, leads: {}, tickets: {} });
  await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});

  // A8. Once the host is stopped, a link to it opens it here (src/views.js openAnywhere).
  const dialog = () => page.evaluate(() => { const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); return b ? b.innerText : ''; });
  call('return vscode.commands.executeCommand("agentTower.chat.stopBackgroundConversations");', undefined, 60000).catch(() => {});
  if (await until(async () => (/background/.test(await dialog()) ? true : null), 15000)) {
    await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button', { hasText: /^Stop$/ }).first().click().catch(() => {});
  }
  const stopped = await until(async () => (await askHost('conversations', { d }).catch(() => null)) === null || null, 30000);
  check(!!stopped, 'Stop Background Conversations stops the host');
  await closeTab(D).catch(() => null);
  await call('const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.uri.path.split("/")[1] === arg); await vscode.window.tabGroups.close(tabs); return true;', D).catch(() => {});
  const before = openRequests().length;
  call(`return vscode.commands.executeCommand("agentTower.openConversation", { sourceId: ${JSON.stringify(OC)}, sessionId: arg, title: "Alive docs" });`, D).catch(() => {});
  const again = await until(() => shownHere(D), 30000);
  const wrote = openRequests().length > before;
  check(!wrote && !!again, 'with the host stopped, a link to it opens it here without writing a request for the other windows, none of which shows it', { wrote, again });

  await done();
}

module.exports = { run };
