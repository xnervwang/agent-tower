// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* The limit of messages between two conversations in ten minutes (src/messages.js), with the clock that times the
   pairs moved ahead by the window tests' handle (messages.js moveClock) so that the step does not wait ten minutes,
   and the notice the lead of the sender gets (src/supervisors/notices.js `limit`). The Codex stand-in offers its
   conversations as supervisors, and the supervisors' table, in the form the Supervisor panel writes it, makes Window
   lead the lead of Chatty sender. */
module.exports = {
  order: 880,
  window: 'main',
  needs: ['first-start'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('first-start');
    const API = 'const api = vscode.extensions.getExtension("xnervwang.agent-tower").exports.agentTower;';
    /* The copy of src/messages.js Agent Tower itself loaded, found from its main module in Node's module cache with
       the file compared without case (as lib/temp-close.js does): on Windows a path made from extensionPath can write
       the drive letter otherwise than the extension's own requires did, and requiring it loads another copy, whose
       clock the extension never reads. Only when no such copy is found is the module required at that path. */
    const MESSAGES = 'const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const p = require("path");'
      + ' const low = (f) => String(f || "").toLowerCase();'
      + ' const names = (rel) => { const j = p.join(e.extensionPath, ...rel); let r = j; try { r = require("fs").realpathSync(j); } catch (_) {} return [low(j), low(r)]; };'
      + ' const mainRel = String(e.packageJSON.main || "extension.js").replace(/\\.js$/, "") + ".js";'
      + ' const root = Object.values(require.cache).find((x) => x && names([mainRel]).includes(low(x.filename)));'
      + ' const want = names(["src", "messages.js"]); let m = null; const seen = new Set(), todo = root ? [root] : [];'
      + ' while (todo.length && !m) { const x = todo.shift(); if (!x || seen.has(x)) continue; seen.add(x);'
      + ' if (want.includes(low(x.filename))) m = x.exports; else todo.push(...(x.children || [])); }'
      + ' if (!m) m = require(p.join(e.extensionPath, "src", "messages.js"));';
    const moveClock = (ms) => call(`${MESSAGES} return m.moveClock(arg);`, ms);
    const dir = path.join(profile.shared, 'messages');
    const sup = path.join(profile.shared, 'supervisors');
    const ask = async (request) => {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const key = Date.now().toString(16) + require('crypto').randomBytes(6).toString('hex');
      fs.writeFileSync(path.join(dir, `${key}.json`), JSON.stringify(Object.assign({ format: 1, key, at: Date.now(), via: 'command' }, request)));
      const file = path.join(dir, `${key}.result.json`);
      return until(() => { try { const r = JSON.parse(fs.readFileSync(file, 'utf8')); fs.unlinkSync(file); return r; } catch (_) { return null; } }, 30000, 200);
    };
    const FROM = { sourceId: 'codex', sessionId: 'mw-a' }, TO = 'codex:mw-b';
    await exec('agentTower.showStatus');
    await setting('agentTower.messages.maxPerTenMinutes', 30);
    await src('return src.configure({ supervise: true, canDeliver: true, outcome: { outcome: "submitted" }, confirms: ["mw-a"] });');
    await conversations([conv('mw-lead', 'Window lead', 'idle', 'stopped'), conv('mw-a', 'Chatty sender', 'working', 'working'),
      conv('mw-b', 'Chatty receiver', 'idle', 'stopped')]);
    let roomy = true;
    try {
      await openConv('mw-b');
      await openConv('mw-a');
      await openConv('mw-lead');
      await frontIs('Window lead');
      const entries = path.join(sup, 'windows');
      const hostPid = await call('return process.pid;');
      const kept = await until(() => { try { return fs.readdirSync(entries).find((n) => n.startsWith(`${hostPid}-`) && n.endsWith('.json')) || null; } catch (_) { return null; } }, 90000, 500);
      check(!!kept, 'set up: the window keeps the supervisors in the shared folder', { entries, hostPid });
      fs.mkdirSync(sup, { recursive: true });
      fs.writeFileSync(path.join(sup, 'stewards.json.tmp'), JSON.stringify({ version: 5,
        stewards: { 'codex:mw-lead': { manages: ['codex:mw-a'], at: Date.now(), title: 'Window lead', names: { 'codex:mw-a': 'Chatty sender' }, paths: {} } },
        leads: { 'codex:mw-a': { lead: 'codex:mw-lead', term: 1, at: Date.now(), why: 'first' } }, tickets: {} }));
      fs.renameSync(path.join(sup, 'stewards.json.tmp'), path.join(sup, 'stewards.json'));
      const led = await until(async () => { const l = await call(`${API} return api.stewardsOf('codex', 'mw-a');`); return Array.isArray(l) && l.length && l; }, 20000, 300);
      check(!!led && led[0].sessionId === 'mw-lead' && led[0].lead === true, 'set up: Window lead leads Chatty sender', led);

      const before = (await answers()).length;
      const sent = [];
      for (let i = 1; i <= 30; i++) sent.push(await ask({ kind: 'send', from: FROM, to: TO, text: `Message ${i} of the exchange.` }));
      check(sent.every((r, i) => !!r && r.outcome === 'submitted' && r.count === i + 1 && r.max === 30),
        'thirty messages from one conversation to another within ten minutes all go, each counted against agentTower.messages.maxPerTenMinutes', sent.map((r) => r && [r.outcome, r.count, r.max]));
      const over = await ask({ kind: 'send', from: FROM, to: TO, text: 'Message 31 of the exchange.' });
      const typed = (await answers()).slice(before).filter((a) => a.sessionId === 'mw-b');
      check(!!over && over.outcome === 'refused' && over.count === 30 && over.max === 30 && typeof over.retryAt === 'number'
        && /^this conversation and "Chatty receiver" have sent each other 30 messages in the last 10 minutes, the most the agentTower\.messages\.maxPerTenMinutes setting allows \(now 30\)\. They can message each other again in about (9|10) minutes$/.test(over.reason)
        && typed.length === 30,
      'the 31st within ten minutes is refused, telling the sender how long until the two can message each other again, and is not typed', { over, typed: typed.length });
      const told = await until(async () => {
        const t = (await answers()).slice(before).filter((a) => a.sessionId === 'mw-lead').map((a) => a.text).join('\n');
        return /have sent each other 30 messages in the last 10 minutes/.test(t) && t;
      }, 120000, 500);
      check(!!told && told.includes('"Chatty sender" (codex:mw-a) and "Chatty receiver" (codex:mw-b) have sent each other 30 messages in the last 10 minutes')
        && /refused the next one, from "Chatty sender", at \d\d:\d\d UTC\. They can message each other again from \d\d:\d\d UTC, in about (\d+ minutes?|\d+ seconds?)\./.test(told),
      'Window lead, the sender\'s lead, gets a notice that names the two, how many messages they sent, who was refused and when they can message each other again', told);
      roomy = await page.evaluate(() => { const e = document.getElementById('workbench.parts.editor'); return !e || e.offsetHeight < 40; });
      if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(500); }
      await look('messages-window-log', { expect: 'The Output panel, maximized, with Agent Tower chosen. Among its last lines, each starting with a time and most wrapping onto further rows: '
        + 'lines of the form "message <key> (send from codex:mw-a to codex:mw-b): submitted", then one ending "(send from codex:mw-a to codex:mw-b): refused (this conversation and '
        + '"Chatty receiver" have sent each other 30 messages in the last 10 minutes, the most the agentTower.messages.maxPerTenMinutes setting allows (now 30). They can message each '
        + 'other again in about 10 minutes)" or "in about 9 minutes", and after it a line "supervisor codex:mw-lead: 1 change(s) sent". Other lines may come between them. '
        + 'No line in view says failed or error.' }, page.locator('#workbench\\.parts\\.panel'));
      if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(300); roomy = true; }

      check(await moveClock(10 * 60e3 + 1000) === true, "the window tests' handle moves the clock that times the pairs ten minutes ahead");
      const again = await ask({ kind: 'send', from: FROM, to: TO, text: 'Ten minutes later.' });
      check(!!again && again.outcome === 'submitted' && again.count === 1
        && (await answers()).slice(before).filter((a) => a.sessionId === 'mw-b').length === 31,
      'ten minutes later by that clock the next message goes and is typed, with nobody writing in either conversation', again);
    } finally {
      if (!roomy) await exec('workbench.action.toggleMaximizedPanel');
      await moveClock(0).catch(() => false);
      fs.rmSync(path.join(sup, 'stewards.json'), { force: true });
      await src('return src.configure({ supervise: false });');
      await setting('agentTower.messages.maxPerTenMinutes', undefined);
    }
  })(); },
};
