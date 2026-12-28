// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* Messages between conversations (src/messages.js): this window takes and answers requests written in the shared
   messages folder as the plugins' messaging.py writes them. */
module.exports = {
  order: 870,
  window: 'main',
  needs: ['first-start'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('first-start');
    const dir = path.join(profile.shared, 'messages');
    const ask = async (request) => {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const key = Date.now().toString(16) + require('crypto').randomBytes(6).toString('hex');
      fs.writeFileSync(path.join(dir, `${key}.json`), JSON.stringify(Object.assign({ format: 1, key, at: Date.now(), via: 'command' }, request)));
      const file = path.join(dir, `${key}.result.json`);
      return until(() => { try { const r = JSON.parse(fs.readFileSync(file, 'utf8')); fs.unlinkSync(file); return r; } catch (_) { return null; } }, 30000, 200);
    };
    const FROM = { sourceId: 'codex', sessionId: 'msg-from' };
    await setting('agentTower.messages.maxPerTenMinutes', 1);
    await conversations([conv('msg-from', 'Sender of the message', 'working', 'working'), conv('msg-to', 'Receiver of the message', 'idle', 'stopped'),
      conv('msg-cx', 'Another Codex conversation', 'idle', 'stopped')]);
    await src('return src.configure({ canDeliver: true, outcome: { outcome: "submitted" }, confirms: ["msg-from"] });');
    await openConv('msg-to');
    await sleep(1500);
    const before = (await answers()).length;
    const sent = await ask({ kind: 'send', from: FROM, to: 'codex:msg-to', text: 'Please run the tests.' });
    check(!!sent && sent.outcome === 'submitted' && sent.count === 1 && sent.max === 1 && sent.to === 'codex:msg-to',
      'a request from one of the agent\'s conversations is taken by this window and its message sent, counted against the limit in agentTower.messages.maxPerTenMinutes', sent);
    const typed = (await answers()).slice(before);
    check(typed.length === 1 && typed[0].sessionId === 'msg-to'
      && typed[0].text === 'Message from "Sender of the message" (codex:msg-from), not from the user:\nPlease run the tests.',
    'the message is typed into the other conversation, its first line naming the sender', typed);
    const over = await ask({ kind: 'send', from: FROM, to: 'codex:msg-to', text: 'And another.' });
    check(!!over && over.outcome === 'refused' && /have sent each other 1 message in the last 10 minutes/.test(over.reason) && /maxPerTenMinutes setting allows \(now 1\)/.test(over.reason)
      && /again in about (9|10) minutes$/.test(over.reason) && typeof over.retryAt === 'number' && (await answers()).length === before + 1,
    'with the setting at 1 the next message in ten minutes is refused with a reason naming the count, the setting and the time until the two can message each other again, and nothing is typed', over);
    await patch('msg-to', { lastUserAt: Date.now() });
    await sleep(1500);
    const again = await ask({ kind: 'send', from: FROM, to: 'codex:msg-to', text: 'Now that you wrote.' });
    check(!!again && again.outcome === 'refused' && /have sent each other 1 message in the last 10 minutes/.test(again.reason) && (await answers()).length === before + 1,
      'the user writing in either conversation does not let the next one through', again);
    const listed = await ask({ kind: 'list', from: FROM });
    const row = listed && (listed.conversations || []).find((c) => c.key === 'codex:msg-to');
    check(!!row && row.open === true && row.channel === 'agent-tower' && row.agent === 'Codex' && !(listed.conversations || []).some((c) => c.key === 'codex:msg-from'),
      'the list gives the other conversation as open in a window and reached on Agent Tower\'s channel, and leaves out the sender', listed);
    const forged = await ask({ kind: 'send', from: { sourceId: 'codex', sessionId: 'msg-to' }, to: 'codex:msg-from', text: 'Pretending to be it.' });
    check(!!forged && forged.outcome === 'refused' && /found no record/.test(forged.reason) && (await answers()).length === before + 1,
      'a request its agent finds no record of is refused, and nothing is typed', forged);
    await setting('agentTower.messages.maxPerTenMinutes', undefined);
    await sleep(500);

    /* Stand-ins for Claude Code's and OpenCode's extensions next to Codex, and a message in each of the nine directions
       between them. */
    const added = await src('return src.addMessengers(arg);', {
      claude: [conv('msg-cc-1', 'Claude Code sender', 'working', 'working'), conv('msg-cc-2', 'Claude Code receiver', 'idle', 'stopped'),
        conv('msg-cc-quiet', 'Claude Code with no address', 'idle', 'stopped')],
      opencode: [conv('ses_msgOpen1', 'OpenCode sender', 'working', 'working'), conv('ses_msgOpen2', 'OpenCode receiver', 'idle', 'stopped')],
      confirms: ['claude-code:msg-cc-1', 'opencode-plus:ses_msgOpen1'], quiet: ['msg-cc-quiet'] });
    check(added === true, 'stand-ins for Claude Code\'s and OpenCode\'s extensions take part in messages beside Codex', added);
    await sleep(1500);
    await exec('agentTower.showStatus');
    const keyed = (k) => { const i = k.indexOf(':'); return { sourceId: k.slice(0, i), sessionId: k.slice(i + 1) }; };
    const via = (k) => (keyed(k).sourceId === 'claude-code' ? 'command' : 'tool');
    const SENDERS = { 'claude-code:msg-cc-1': 'Claude Code sender', 'codex:msg-from': 'Sender of the message', 'opencode-plus:ses_msgOpen1': 'OpenCode sender' };
    const NINE = [['claude-code:msg-cc-1', 'claude-code:msg-cc-quiet'], ['claude-code:msg-cc-1', 'codex:msg-cx'], ['claude-code:msg-cc-1', 'opencode-plus:ses_msgOpen2'],
      ['codex:msg-from', 'claude-code:msg-cc-2'], ['codex:msg-from', 'codex:msg-cx'], ['codex:msg-from', 'opencode-plus:ses_msgOpen2'],
      ['opencode-plus:ses_msgOpen1', 'claude-code:msg-cc-2'], ['opencode-plus:ses_msgOpen1', 'codex:msg-cx'], ['opencode-plus:ses_msgOpen1', 'opencode-plus:ses_msgOpen2']];
    const NATIVE = ['claude-code:msg-cc-1', 'claude-code:msg-cc-2'];
    const typedBefore = (await answers()).length;
    const results = await Promise.all(NINE.map(([from, to]) => ask({ kind: 'send', from: keyed(from), to, text: `From ${from} to ${to}.`, via: via(from) })));
    check(NINE.every(([, to], i) => !!results[i] && results[i].outcome === 'submitted' && results[i].count === 1 && results[i].to === to),
      'a message in each of the nine directions between Claude Code, Codex and OpenCode is sent on Agent Tower\'s channel and counted once for its pair', results);
    const typedNow = (await answers()).slice(typedBefore).map((a) => ({ sourceId: 'codex', sessionId: a.sessionId, text: a.text }))
      .concat(await src('return src.messengerAnswers();'));
    const each = (list) => list.map((x) => `${x.sourceId}:${x.sessionId} | ${x.text}`).sort();
    check(JSON.stringify(each(typedNow)) === JSON.stringify(each(NINE.map(([from, to]) => Object.assign(keyed(to),
      { text: `Message from "${SENDERS[from]}" (${from}), not from the user:\nFrom ${from} to ${to}.` })))),
    'each receiver gets exactly the messages sent to it, each after a first line naming its sender', typedNow);
    const fromCc = await ask({ kind: 'list', from: keyed('claude-code:msg-cc-1') });
    const fromOc = await ask({ kind: 'list', from: keyed('opencode-plus:ses_msgOpen1'), via: 'tool' });
    const way = (l, key) => { const c = l && (l.conversations || []).find((x) => x.key === key); return c ? [c.agent, c.channel, c.instruction || ''] : null; };
    const ways = [way(fromCc, 'claude-code:msg-cc-2'), way(fromCc, 'claude-code:msg-cc-quiet'), way(fromCc, 'codex:msg-cx'), way(fromCc, 'opencode-plus:ses_msgOpen2'),
      way(fromOc, 'claude-code:msg-cc-2'), way(fromOc, 'codex:msg-cx'), way(fromOc, 'opencode-plus:ses_msgOpen2')];
    check(JSON.stringify(ways) === JSON.stringify([['Claude Code', 'claude-code-send-message', 'Send it with SendMessage to "name-msg-cc-2".'], ['Claude Code', 'agent-tower', ''],
      ['Codex', 'agent-tower', ''], ['OpenCode', 'agent-tower', ''], ['Claude Code', 'agent-tower', ''], ['Codex', 'agent-tower', ''], ['OpenCode', 'agent-tower', '']]),
    'the list from Claude Code gives SendMessage, with its sentence, for the Claude Code conversation it reaches and Agent Tower\'s channel for the others; from OpenCode, Agent Tower\'s channel for all', ways);
    const typedThen = (await answers()).length + (await src('return src.messengerAnswers();')).length;
    const nat = await ask({ kind: 'send', from: keyed(NATIVE[0]), to: NATIVE[1], text: `From ${NATIVE[0]} to ${NATIVE[1]}.`, via: via(NATIVE[0]) });
    const typedLater = (await answers()).length + (await src('return src.messengerAnswers();')).length;
    check(!!nat && nat.outcome === 'native' && nat.channel === 'claude-code-send-message' && nat.instruction === 'Send it with SendMessage to "name-msg-cc-2".'
      && nat.to === 'claude-code:msg-cc-2' && typedLater === typedThen,
    'Claude Code to a Claude Code conversation that SendMessage reaches gets the SendMessage instruction back, and nothing is typed for it', nat);
    const roomy3 = await page.evaluate(() => { const e = document.getElementById('workbench.parts.editor'); return !e || e.offsetHeight < 40; });
    if (!roomy3) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(500); }
    await look('messages-pairs', { expect: 'The Output panel, maximized, with Agent Tower chosen. Its last line ends "(send from claude-code:msg-cc-1 '
      + 'to claude-code:msg-cc-2): native". The two lines above it end "(list from claude-code:msg-cc-1): listed" and "(list from opencode-plus:ses_msgOpen1): listed". Above those '
      + 'are lines of the form "message <key> (send from <sender> to <receiver>): submitted", in no fixed order, for senders and receivers among claude-code:msg-cc-1, claude-code:msg-cc-2, '
      + 'claude-code:msg-cc-quiet, codex:msg-from, codex:msg-cx, opencode-plus:ses_msgOpen1 and opencode-plus:ses_msgOpen2. Each line may wrap onto two to four rows, and the '
      + 'earlier lines are scrolled out of the picture. No line in view says refused, notReceived, failed or error.' }, page.locator('#workbench\\.parts\\.panel'));
    if (!roomy3) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(300); }
    await src('return src.removeMessengers();');
    await sleep(500);
    await exec('agentTower.showStatus');
    const said = await until(() => {
      const f = walk(path.join(profile.user, 'logs')).filter((x) => /Agent Tower\.log$/.test(x)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
      const text = f ? fs.readFileSync(f, 'utf8') : '';
      return /Messages folder: .*in use, at most 30 between two conversations in 10 minutes/.test(text) && text;
    }, 10000, 300);
    check(!!said && /message \w+ \(send from codex:msg-from to codex:msg-to\): submitted/.test(said) && /\(list from codex:msg-from\): listed/.test(said)
      && /\(send from codex:msg-to to codex:msg-from\): refused/.test(said),
    'the Agent Tower output has a line for each request and what came of it, and Show Status names the messages folder and the limit, back at 30', said && said.split('\n').filter((l) => /message |Messages folder/.test(l)));
    const roomy = await page.evaluate(() => { const e = document.getElementById('workbench.parts.editor'); return !e || e.offsetHeight < 40; });
    if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(500); }
    /* Show Status writes each engine's lines after the session list, so the line this picture is about is above the
       panel's last lines: with auto scrolling off, the output is scrolled until that line is in the middle of the view. */
    await exec('workbench.output.action.toggleAutoScroll').catch(() => {});
    /* The editor's own box is the part that shows; the box of its lines is as tall as the whole output. */
    const linesBox = await page.locator('#workbench\\.parts\\.panel .monaco-editor').first().boundingBox().catch(() => null);
    const folderAt = () => page.evaluate(() => {
      const ed = document.querySelector('#workbench\\.parts\\.panel .monaco-editor');
      const a = ed && ed.getBoundingClientRect();
      /* The editor draws a line's spaces as no-break spaces. */
      const l = ed && [...ed.querySelectorAll('.view-line')].find((x) => { const b = x.getBoundingClientRect(); return /Messages folder:/.test(x.textContent.replace(/\u00a0/g, ' ')) && b.top >= a.top && b.bottom <= a.bottom; });
      return l ? (l.getBoundingClientRect().top - a.top) / a.height : null;
    });
    let folder = null;
    if (linesBox) {
      await page.mouse.move(linesBox.x + linesBox.width / 2, linesBox.y + linesBox.height / 2);
      for (let i = 0; i < 80; i++) {
        folder = await folderAt();
        if (folder !== null && folder >= 0.3) break;
        await page.mouse.wheel(0, -40);
        await sleep(120);
      }
    }
    check(folder !== null && folder >= 0.2 && folder <= 0.8, 'the line naming the messages folder is in the middle of the Output panel for the picture', folder);
    await look('messages-log', { expect: 'The Output panel, maximized, with Agent Tower chosen, scrolled so that the line "Messages folder: ... (in use, at most 30 between two conversations in 10 minutes)" that Show Status wrote is in the middle of the picture. Around it are its other lines, as far as they fit: above it the version and protocol, Workspace trusted: yes, the extension using it, the token mode and the answers folder; below it the conversation in front, the "Source codex" line and the start of the session list. Lines may wrap onto a second row.' },
      page.locator('#workbench\\.parts\\.panel'));
    await exec('workbench.output.action.toggleAutoScroll').catch(() => {});
    if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(300); }
  })(); },
};
