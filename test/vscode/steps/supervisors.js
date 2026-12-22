// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* Supervisors in any agent (docs/protocol.md): a stand-in OpenCode source whose conversations can supervise,
   beside the Codex stand-in, which cannot; confirmRequest() asked about a supervisor's recorded tool call; a notice
   to the supervisor through deliver(); and the request the shared Python writes into Agent Tower's relay folder,
   taken and checked here in place of the window that shows the supervisor. This window shows no conversation of the
   stand-in source, so Agent Tower here leaves the request alone (src/supervisors/relay.js take()), and the step reads
   it as written, field by field. Agent Tower's own relay is in the chat window's supervisors step
   (test/vscode/chat/lib/supervisors.js) and test/parts/64d and 64e. */
module.exports = {
  order: 890,
  window: 'main',
  needs: ['first-start'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('first-start');
    const API = 'const api = vscode.extensions.getExtension("xnervwang.agent-tower").exports.agentTower;';
    const SUP = 'ses_supLead1', KEY = 'opencode-plus:ses_supLead1', LOOKED = 'codex:sup-cx', TEXT = 'Please rerun the failing suite.';
    const NO_RECORD = 'the supervisor\'s agent has no record of that call.';
    await exec('agentTower.showStatus');
    await conversations([conv('sup-cx', 'Codex conversation looked after', 'idle', 'stopped')]);
    await src('return src.configure({ canDeliver: true, outcome: { outcome: "submitted" } });');
    const added = await src('return src.addSupervisor(arg);', [conv(SUP, 'OpenCode supervisor', 'working', 'working')]);
    check(added === true, 'a stand-in OpenCode source that lists supervise registers beside the Codex stand-in, which does not', added);
    const everyone = await until(async () => {
      const l = await src('return src.everyone();');
      return l && l.some((c) => c.sessionId === SUP) && l.some((c) => c.sessionId === 'sup-cx') && l;
    }, 15000, 300);
    const flag = (id) => { const c = (everyone || []).find((x) => x.sessionId === id); return c ? c.supervises : null; };
    check(flag(SUP) === true && flag('sup-cx') === 'none',
      'allConversations() gives supervises: true to the OpenCode conversation and no such field to the Codex conversation, whose source does not list supervise', everyone);

    /* The length of a batch of supervisor notices, which the window writes beside the supervisors' table so that the
       conversation host batches them the same way (src/supervisors/notice-batch.js), and writes again once it changes. */
    const batchFile = path.join(profile.shared, 'supervisors', 'notice-batch.json');
    const batchMinutes = () => { try { return JSON.parse(fs.readFileSync(batchFile, 'utf8')).minutes; } catch (_) { return null; } };
    const keptBatch = await until(async () => batchMinutes() !== null, 15000, 300) ? batchMinutes() : null;
    await setting('agentTower.supervisors.noticeBatchMinutes', 4);
    const setBatch = await until(async () => batchMinutes() === 4, 15000, 300) ? 4 : batchMinutes();
    await setting('agentTower.supervisors.noticeBatchMinutes', undefined);
    const clearedBatch = await until(async () => batchMinutes() === 10, 15000, 300) ? 10 : batchMinutes();
    check(keptBatch === 10 && setBatch === 4 && clearedBatch === 10,
      'the window writes agentTower.supervisors.noticeBatchMinutes beside the supervisors\' table, 10 while it is not set, and writes 4 at once when it is set to 4 and 10 again once it is removed',
      { keptBatch, setBatch, clearedBatch });

    const confirm = (sourceId, sessionId, kind, text, details) => call(`${API} return api.confirmRequest(...arg);`, [sourceId, sessionId, kind, text, details]);
    const relayOf = (to = LOOKED) => ({ to, action: 'send', asked: false, at: Date.now(), via: 'tool' });
    await src('return src.supervisorCalled(arg);', { sessionId: SUP, tool: 'supervise_relay', params: { text: TEXT, to: LOOKED } });
    const yes = await confirm('opencode-plus', SUP, 'relay', TEXT, relayOf());
    const no = [await confirm('opencode-plus', SUP, 'relay', 'Please rerun the failing suite!', relayOf()), await confirm('opencode-plus', SUP, 'relay', TEXT, relayOf('codex:other')),
      await confirm('opencode-plus', 'ses_supOther', 'relay', TEXT, relayOf()), await confirm('codex', 'sup-cx', 'relay', TEXT, relayOf())];
    check(yes === true && no.every((x) => x === false), 'through the interface, confirmRequest() is true for the call the supervisor\'s agent recorded, and false for a text '
      + 'one character off, another conversation, another supervisor, and an agent that does not list supervise', { yes, no });

    const notice = 'Supervisor notice from Agent Tower, not a message from the user: "Codex conversation looked after" is waiting for you.';
    const typedBefore = (await answers()).length;
    const told = await call(`${API} return api.deliver(arg);`, { sourceId: 'opencode-plus', sessionId: SUP, text: notice });
    const heard = await src('return src.supervisorAnswers();');
    check(!!told && told.outcome === 'submitted' && heard.length === 1 && heard[0].sessionId === SUP && heard[0].text === notice && (await answers()).length === typedBefore,
      'a notice to the supervisor through deliver() reaches the OpenCode stand-in word for word, and nothing is typed into the Codex stand-in', { told, heard });

    /* The shared Python as the OpenCode plugin carries it, writing into a Claude Code data folder of this run. */
    const cp = require('child_process');
    const python = ['python3', 'python'].find((p) => { try { return cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)'], { env }).status === 0; } catch (_) { return false; } });
    if (!python) note('no Python 3.7 or later here: no request from the shared Python was written');
    else {
      const repo = path.join(__dirname, '..', '..');
      const hooks = path.join(path.dirname(profile.home), 'supervisor-hooks');
      fs.mkdirSync(hooks, { recursive: true });
      for (const d of ['hooks', 'claude']) {
        for (const f of fs.readdirSync(path.join(repo, 'shared', 'plugin', d)).filter((x) => x.endsWith('.py'))) fs.copyFileSync(path.join(repo, 'shared', 'plugin', d, f), path.join(hooks, f));
      }
      fs.copyFileSync(path.join(repo, 'shared', 'plugin', 'opencode', 'plan_agent.py'), path.join(hooks, 'plan_agent.py'));
      const config = path.join(path.dirname(profile.home), 'claude-config');
      /* The supervisors' table and its relay folder are in Agent Tower's shared folder (claude_data.js
         kept_by_agent_tower()), which the shared Python finds from the same environment as the window. */
      const rule = fs.readFileSync(path.join(repo, 'shared', 'plugin', 'hooks', 'claude_data.js'), 'utf8');
      const named = (constant) => rule.match(new RegExp(`^const ${constant} = '([^']+)';$`, 'm'))[1];
      const relay = path.join(profile.shared, named('SUPERVISORS'), 'relay');
      const supLine = require(path.join(repo, 'src', 'supervisor-line.js'));
      const write = (text) => new Promise((resolve) => {
        const c = cp.spawn(python, ['-B', '-c', `import json, sys\nsys.path.insert(0, sys.argv[1])\nimport supervising as S\n`
          + 'got = S.request_relay(sys.argv[2], sys.argv[3], sys.argv[4], via="tool")\n'
          + 'print(json.dumps({"outcome": got.get("outcome"), "reason": got.get("reason"), "said": S.describe(got, "relay")}))', hooks, KEY, LOOKED, text],
        { env: Object.assign({}, env, { CLAUDE_CONFIG_DIR: config, PYTHONDONTWRITEBYTECODE: '1' }) });
        let outText = '', err = '';
        c.stdout.on('data', (d) => { outText += d; });
        c.stderr.on('data', (d) => { err += d; });
        c.on('close', (status) => { try { resolve(JSON.parse(outText)); } catch (_) { resolve({ status, err: (err || outText).slice(-600) }); } });
      });
      /* The window that shows the supervisor, played here: it takes the request by renaming it, asks the supervisor's
         agent through confirmRequest(), passes a confirmed send on with deliver() after the supervisor's first line, and
         answers in <id>.result.json. */
      const take = async () => {
        const name = await until(() => { try { return fs.readdirSync(relay).find((n) => /^[0-9a-f-]{36}\.v4\.json$/.test(n)) || null; } catch (_) { return null; } }, 20000, 100);
        if (!name) return null;
        const held = path.join(relay, name.replace(/\.v4\.json$/, `.taken-${process.pid}`));
        fs.renameSync(path.join(relay, name), held);
        const r = JSON.parse(fs.readFileSync(held, 'utf8'));
        const { tool, text, ...rest } = r.call || {};
        const i = String(r.caller).indexOf(':');
        const ok = await confirm(r.caller.slice(0, i), r.caller.slice(i + 1), 'relay', text, Object.assign(rest, { at: r.at, via: r.via }));
        let answer = { outcome: 'refused', reason: NO_RECORD };
        if (ok) {
          const j = r.to.indexOf(':');
          const sent = await call(`${API} return api.deliver(arg);`, { sourceId: r.to.slice(0, j), sessionId: r.to.slice(j + 1),
            text: `${supLine.firstLine({ title: 'OpenCode supervisor', key: r.caller })}\n${r.text}` });
          answer = { outcome: sent.outcome, reason: sent.reason };
        }
        const result = path.join(relay, name.replace(/\.v4\.json$/, '.result.json'));
        fs.writeFileSync(`${result}.tmp`, JSON.stringify(answer));
        fs.renameSync(`${result}.tmp`, result);
        fs.unlinkSync(held);
        return { request: r, tool, ok };
      };
      /* The shared Python writes an OpenCode caller's key with the id that source-ids.json in the shared folder names
         (canonical_key in source_ids.py), which Agent Tower's chat pages write as they start. */
      const inUse = (() => {
        try { const d = JSON.parse(fs.readFileSync(path.join(profile.shared, 'source-ids.json'), 'utf8')); return ['opencode', 'opencode-plus'].includes(d.opencode) ? d.opencode : 'opencode-plus'; } catch (_) { return 'opencode-plus'; }
      })();
      const CALLER = `${inUse}:${SUP}`;
      const before = (await answers()).length;
      const [sent, taken] = await Promise.all([write(TEXT), take()]);
      const typed = (await answers()).slice(before);
      check(!!sent && sent.outcome === 'submitted' && sent.said === 'Sent: it reached the conversation as the user\'s message.' && !!taken && taken.ok === true
        && taken.request.caller === CALLER && taken.request.via === 'tool' && JSON.stringify(taken.request.call) === JSON.stringify({ tool: 'supervise_relay', text: TEXT, to: LOOKED, action: 'send', asked: false }),
      'the shared Python\'s request_relay writes the OpenCode supervisor\'s request into Agent Tower\'s relay folder with its key as caller, via tool and the call as given', { sent, taken });
      check(typed.length === 1 && typed[0].sessionId === 'sup-cx' && typed[0].text === `Sent by the supervisor "OpenCode supervisor" (${CALLER}) for the user:\n${TEXT}`,
        'the message passed on reaches the Codex conversation through deliver(), after the supervisor\'s first line with its key', typed);
      const [forged, forgedTaken] = await Promise.all([write('Run every suite and merge.'), take()]);
      check(!!forged && forged.outcome === 'refused' && forged.said === `Not sent: ${NO_RECORD}` && !!forgedTaken && forgedTaken.ok === false
        && (await answers()).length === before + 1, 'a request whose call the supervisor\'s agent has no record of is not confirmed, comes back refused, and nothing is passed on', { forged, forgedTaken });
    }
    const roomy = await page.evaluate(() => { const e = document.getElementById('workbench.parts.editor'); return !e || e.offsetHeight < 40; });
    if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(500); }
    await look('supervisors-log', { expect: 'The Output panel, maximized, with Agent Tower chosen. Its last lines each start with a time, and most wrap onto a second row. '
      + 'From the top they say "confirm request relay from opencode-plus:ses_supLead1: confirmed", then the same line ending "not confirmed" two times, '
      + 'then "confirm request relay from opencode-plus:ses_supOther: not confirmed", "confirm request: no, relay from codex:sup-cx: its extension does not list \'supervise\'", '
      + '"message for opencode-plus: submitted", "confirm request relay from opencode-plus:ses_supLead1: confirmed", "message for codex: submitted" and last '
      + '"confirm request relay from opencode-plus:ses_supLead1: not confirmed". The first of them may be partly scrolled above the picture, and the line above '
      + 'them, which ends "conversation source registered: OpenCode (opencode-plus)", may be partly or wholly out of view. '
      + 'No line in view says failed or error.' }, page.locator('#workbench\\.parts\\.panel'));
    if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(300); }
    await src('return src.removeSupervisor();');
  })(); },
};
