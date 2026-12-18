// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's Windows sandbox setup in the Codex engine (src/engines/codex/windows-sandbox.js), as a replay of what Codex's
 * app-server answers: windowsSandbox/readiness's ready, notConfigured and updateRequired, a readiness that cannot be
 * read, an app-server with no such request, the administrator's allowedWindowsSandboxImplementations, and setups that
 * windowsSandbox/setupStart starts and windowsSandbox/setupCompleted ends, well or not. Each case checks the requests
 * the engine makes with their parameters, what the page is told, and which of a conversation's calls that start a turn
 * are kept back, as Codex's own page keeps its submit back, and which conversations are told to run read only meanwhile,
 * as Codex's composer runs them. On any system but Windows nothing is asked or kept back. Then the same through the
 * engine itself, against the stand-in app-server, with the system taken to be Windows: a conversation in any mode runs
 * its turns read only until the sandbox is set up, unless the requirements leave Read only out or make its model run
 * with automatic review.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  let SB = null;
  const sb = () => {
    if (!SB) SB = require(path.join(dir, 'windows-sandbox.js'));
    return SB;
  };
  const REQUIRED = 'Set up Agent sandbox to continue';
  const UPDATE = 'Update Agent sandbox to continue';
  const CHECK = 'Couldn\'t check Agent sandbox status';
  const ASK = { approvalPolicy: 'on-request', approvalsReviewer: 'user',
    sandbox: { type: 'workspaceWrite', writableRoots: ['C:\\proj'], networkAccess: false, excludeSlashTmp: false, excludeTmpdirEnvVar: false } };
  const READ_ONLY = { approvalPolicy: 'on-request', approvalsReviewer: 'user', sandbox: { type: 'readOnly', networkAccess: false } };

  /* A stand-in app-server: what it answers, and each request it got. */
  const stub = (o = {}) => {
    const h = { sent: [], readiness: 'notConfigured', readinessError: null, requirements: null, started: true, startError: null, writeError: null, ...o };
    h.request = async (method, params) => {
      h.sent.push([method, params]);
      if (method === 'windowsSandbox/readiness') { if (h.readinessError) throw h.readinessError; return { status: h.readiness }; }
      if (method === 'configRequirements/read') return { supportsIndependentSpeedModes: null, requirements: h.requirements };
      if (method === 'windowsSandbox/setupStart') { if (h.startError) throw new Error(h.startError); return { started: h.started }; }
      if (method === 'config/batchWrite') { if (h.writeError) throw new Error(h.writeError); return { status: 'ok', version: 'v', filePath: 'C:\\codex\\config.toml', overriddenMetadata: null }; }
      throw new Error(`no ${method}`);
    };
    h.methods = () => h.sent.map((x) => x[0]);
    h.of = (m) => h.sent.filter((x) => x[0] === m).map((x) => x[1]);
    return h;
  };
  /* An open conversation whose calls that start a turn say they ran. */
  const convWith = (policy) => {
    const calls = [];
    const c = { id: 'cv', _channel: 'Codex', cwd: 'C:\\proj', mode: policy, policy: () => c.mode };
    const ran = (name) => async (...args) => { calls.push(name); return { type: 'turnEnd', reason: 'completed', ran: name, args }; };
    for (const name of ['send', 'sendNotice', 'editMessage', 'resumeTurn', 'resumeInterrupted', 'retrySafetyBuffered']) c[name] = ran(name);
    return { c, calls };
  };
  /* One that runs read only while it is told its channel's sandbox is to be set up, as conversation.js does: `told`
     holds what it was told, each time. */
  const convReadOnly = (policy) => {
    const o = convWith(policy);
    o.told = [];
    o.c._sandboxReadOnly = (on) => { o.told.push(on); o.c.mode = on ? READ_ONLY : policy; };
    return o;
  };
  const partOf = (h, c, { platform = 'win32', ...ctx } = {}) => {
    const p = sb().create({ ctx: { platform, ...ctx }, log: () => {}, server: async () => h, open: new Map([[c.id, c]]), pick: () => ({ name: 'Codex' }) });
    p.conversation(c);
    const view = () => p.engine.windowsSandbox({ sessionId: 'cv' });
    /* Resolves with the view once it is in phase `phase` (told by onDidChangeWindowsSandbox). */
    const once = (pred) => new Promise((resolve) => {
      const sub = p.engine.onDidChangeWindowsSandbox(async () => {
        const v = await view();
        if (pred(v)) { sub.dispose(); resolve(v); }
      });
    });
    return { p, view, once };
  };
  const pick = (v, keys) => Object.fromEntries(keys.map((k) => [k, v[k]]));
  const SHOWN = ['show', 'requirement', 'readinessError', 'requirementsError', 'updateUnavailable', 'pending', 'phase', 'errorCode', 'retry', 'backup', 'success', 'block'];
  const refusalOf = (r) => (r ? { type: r.type, turnId: r.turnId, reason: r.reason, error: r.error } : r);

  await section('on another system', async () => {
    const h = stub();
    const { c, calls } = convWith(ASK);
    const { p, view } = partOf(h, c, { platform: 'linux' });
    eq(pick(await view(), ['show', 'block']), { show: false, block: '' }, 'off Windows there is no banner and nothing is kept back');
    await c.send('hi');
    await p.engine.windowsSandboxSetup({ sessionId: 'cv' });
    eq([h.sent, calls], [[], ['send']], 'and Codex is asked nothing: neither its readiness nor a setup, and the message goes');
  });

  await section('on another system, nothing is told to run read only', async () => {
    const h = stub();
    const o = convReadOnly(ASK);
    const { view } = partOf(h, o.c, { platform: 'linux' });
    await view();
    await o.c.send('hi');
    eq([o.told, o.calls], [[], ['send']], 'the conversation is told nothing and keeps its mode');
  });

  await section('not set up, a conversation that runs read only meanwhile', async () => {
    const h = stub();
    const o = convReadOnly(ASK);
    const { p, view, once } = partOf(h, o.c);
    const v = await view();
    eq(pick(v, ['show', 'requirement', 'block']), { show: true, requirement: 'setup', block: '' },
      'Codex\'s banner asks for setup, and nothing is kept back: Codex\'s page runs the conversation read only meanwhile');
    eq(o.told[o.told.length - 1], true, 'the conversation is told its channel\'s sandbox is to be set up');
    await o.c.send('make a file');
    eq(o.calls, ['send'], 'and the message goes');
    const waiting = once((x) => x.phase === 'waitingElevated');
    const run = p.engine.windowsSandboxSetup({ sessionId: 'cv' });
    eq((await waiting).block, REQUIRED, 'while the setup runs every message is kept back, as on Codex\'s page');
    p.onNotification('windowsSandbox/setupCompleted', { mode: 'elevated', success: true, error: null }, 'Codex');
    eq(pick(await run, ['requirement', 'success', 'block']), { requirement: null, success: true, block: '' }, 'once it is set up');
    eq(o.told[o.told.length - 1], false, 'the conversation is told it is over');

    const u = convReadOnly(ASK);
    eq(pick(await partOf(stub({ readiness: 'updateRequired' }), u.c).view(), ['requirement', 'block']), { requirement: 'update', block: '' }, 'an update to make is the same');
    eq(u.told[u.told.length - 1], true, 'its conversation runs read only too');

    const e = convReadOnly(ASK);
    eq(pick(await partOf(stub({ readinessError: new Error('boom') }), e.c).view(), ['readinessError', 'block']), { readinessError: true, block: CHECK },
      'a readiness that cannot be read is no setup to make: the conversation keeps its mode, and its message is kept back');
    eq(e.told.includes(true), false, 'it is not told to run read only');
  });

  await section('not set up, a conversation that keeps its mode', async () => {
    const h = stub();
    const { c, calls } = convWith(ASK);
    const { view } = partOf(h, c);
    const v = await view();
    eq(pick(v, SHOWN), { show: true, requirement: 'setup', readinessError: false, requirementsError: false, updateUnavailable: false, pending: false, phase: 'idle',
      errorCode: null, retry: false, backup: false, success: false, block: REQUIRED },
    'one that does not run read only (the requirements leave Read only out, or make its model run with automatic review): Codex\'s banner asks for setup, and a message is kept back with Codex\'s words');
    eq(h.sent, [['windowsSandbox/readiness', undefined], ['configRequirements/read', undefined]], 'from windowsSandbox/readiness and the administrator\'s requirements, each with no params, as Codex\'s page asks');
    eq(refusalOf(await c.send('make a file')), { type: 'turnEnd', turnId: '', reason: 'error', error: { kind: 'unavailable', message: REQUIRED, windowsSandbox: true } },
      'send() is refused with a turnEnd the page says in its dialog');
    eq([await c.sendNotice('notice'), await c.resumeTurn(), await c.resumeInterrupted()], [null, null, null], 'a notice and the resumes send nothing');
    const rejects = async (fn) => { try { await fn(); return ''; } catch (e) { return e.message; } };
    eq([await rejects(() => c.editMessage('m1', 'again')), await rejects(() => c.retrySafetyBuffered({ turnId: 't', model: 'm' }))], [REQUIRED, REQUIRED], 'editing a message and a retry are refused');
    eq(calls, [], 'none of them reaches Codex');
    const blocked = require(path.join(root, 'chat', 'src', 'host', 'send-blocked.js'));
    eq(blocked.refusedOf({ type: 'turnEnd', turnId: '', reason: 'error', error: { kind: 'unavailable', message: REQUIRED, windowsSandbox: true } }),
      { title: 'Unable to send message', message: REQUIRED }, 'the page\'s dialog says why, the words going back to the box');
    eq(h.methods().filter((m) => m === 'windowsSandbox/readiness').length, 1, 'the readiness is read once and kept');
  });

  await section('not set up, Read only', async () => {
    const h = stub();
    const { c, calls } = convWith(READ_ONLY);
    const { view } = partOf(h, c);
    eq(pick(await view(), ['show', 'requirement', 'block']), { show: true, requirement: 'setup', block: '' }, 'the banner still asks for setup, but Read only keeps nothing back');
    await c.send('explain this');
    eq(calls, ['send'], 'the message goes, as Codex\'s page lets a read-only chat go on');
  });

  await section('a setup that works', async () => {
    const h = stub();
    const { c, calls } = convWith(ASK);
    const { p, view, once } = partOf(h, c);
    await view();
    const waiting = once((v) => v.phase === 'waitingElevated');
    const run = p.engine.windowsSandboxSetup({ sessionId: 'cv' });
    const w = await waiting;
    eq(h.of('windowsSandbox/setupStart'), [{ mode: 'elevated', cwd: 'C:\\proj' }], 'Continue starts the elevated setup in the conversation\'s folder, both kinds being allowed');
    eq(pick(w, ['show', 'pending', 'phase', 'block']), { show: true, pending: true, phase: 'waitingElevated', block: REQUIRED }, 'while it runs the banner waits');
    c.mode = READ_ONLY;
    eq((await view()).block, REQUIRED, 'and every message is kept back, read only or not');
    c.mode = ASK;
    p.onNotification('windowsSandbox/setupCompleted', { mode: 'unelevated', success: true, error: null }, 'Codex');
    eq((await view()).phase, 'waitingElevated', 'the end of a setup of the other kind is not this one\'s');
    p.onNotification('windowsSandbox/setupCompleted', { mode: 'elevated', success: true, error: null }, 'Codex');
    const done = await run;
    eq(h.of('config/batchWrite'), [{ edits: [{ keyPath: 'windows.sandbox', value: 'elevated', mergeStrategy: 'upsert' }], filePath: null, expectedVersion: null, reloadUserConfig: true }],
      'the kind set up is written to config.toml, which the app-server reads again');
    eq(pick(done, ['show', 'requirement', 'pending', 'success', 'block']), { show: true, requirement: null, pending: false, success: true, block: '' }, 'the banner says it is set up');
    await c.send('now make it');
    eq(calls, ['send'], 'and messages go again');
    eq(pick(p.engine.windowsSandboxDismiss({ sessionId: 'cv' }), ['show', 'success']), { show: false, success: false }, 'its × puts the banner away');
  });

  await section('the banner of a finished setup goes by itself', async () => {
    const h = stub({ requirements: { allowedWindowsSandboxImplementations: ['elevated'] } });
    const { c } = convWith(ASK);
    const { p, view, once } = partOf(h, c, { windowsSandboxSuccessMs: 0 });
    await view();
    const waiting = once((v) => v.phase === 'waitingElevated');
    const run = p.engine.windowsSandboxSetup({ sessionId: 'cv' });
    await waiting;
    const gone = once((v) => !v.show);
    p.onNotification('windowsSandbox/setupCompleted', { mode: 'elevated', success: true, error: null }, 'Codex');
    eq((await run).success, true, 'it says so first');
    eq(pick(await gone, ['show', 'success', 'block']), { show: false, success: false, block: '' }, 'then it goes, after a while');
  });

  await section('the elevated setup fails, the unelevated one is offered', async () => {
    const h = stub();
    const { c } = convWith(ASK);
    const { p, view, once } = partOf(h, c);
    await view();
    let waiting = once((v) => v.phase === 'waitingElevated');
    let run = p.engine.windowsSandboxSetup({ sessionId: 'cv' });
    await waiting;
    p.onNotification('windowsSandbox/setupCompleted', { mode: 'elevated', success: false, error: 'orchestrator_helper_launch_canceled: The operation was canceled by the user.' }, 'Codex');
    eq(pick(await run, ['phase', 'errorCode', 'retry', 'backup', 'pending', 'block']), { phase: 'retryUnelevated', errorCode: 'uac_canceled', retry: true, backup: true, pending: false, block: REQUIRED },
      'Codex\'s page says the approval was canceled and offers to go on without administrator access');
    waiting = once((v) => v.phase === 'waitingUnelevated');
    run = p.engine.windowsSandboxSetup({ sessionId: 'cv' });
    await waiting;
    eq(h.of('windowsSandbox/setupStart').map((x) => x.mode), ['elevated', 'unelevated'], 'the next one is the unelevated setup');
    p.onNotification('windowsSandbox/setupCompleted', { mode: 'unelevated', success: true, error: null }, 'Codex');
    eq([(await run).success, h.of('config/batchWrite').map((x) => x.edits[0].value)], [true, ['unelevated']], 'which is written once it worked');
  });

  await section('the administrator allows one kind', async () => {
    const h = stub({ requirements: { allowedWindowsSandboxImplementations: ['unelevated'] } });
    const { c } = convWith(ASK);
    const { p, view, once } = partOf(h, c);
    await view();
    const waiting = once((v) => v.phase === 'waitingUnelevated');
    const run = p.engine.windowsSandboxSetup({ sessionId: 'cv' });
    await waiting;
    eq(h.of('windowsSandbox/setupStart').map((x) => x.mode), ['unelevated'], 'only the unelevated one is set up');
    p.onNotification('windowsSandbox/setupCompleted', { mode: 'unelevated', success: false, error: 'helper_firewall_rule_failed: access denied' }, 'Codex');
    eq(pick(await run, ['phase', 'errorCode', 'retry', 'backup']), { phase: 'failed', errorCode: 'helper_failed', retry: true, backup: false }, 'its failure offers Retry setup');

    const none = stub({ requirements: { allowedWindowsSandboxImplementations: ['mxc'] } });
    const other = convWith(ASK);
    const q = partOf(none, other.c);
    eq(pick(await q.view(), ['show', 'requirementsError', 'block']), { show: true, requirementsError: true, block: REQUIRED }, 'none of the two allowed: the banner says the check failed');
    await q.p.engine.windowsSandboxSetup({ sessionId: 'cv' });
    eq(none.of('windowsSandbox/setupStart'), [], 'and no setup is started');
  });

  await section('a setup that does not start', async () => {
    const h = stub({ started: false });
    const { c } = convWith(ASK);
    const { p, view } = partOf(h, c);
    await view();
    eq(pick(await p.engine.windowsSandboxSetup({ sessionId: 'cv' }), ['phase', 'errorCode', 'retry']), { phase: 'retryUnelevated', errorCode: 'setup_failed:not_started', retry: true },
      'Codex not starting it is a failure the banner says');
    const t = stub({ startError: 'connection reset' });
    const other = convWith(ASK);
    const q = partOf(t, other.c, {});
    await q.view();
    eq((await q.p.engine.windowsSandboxSetup({ sessionId: 'cv' })).errorCode, 'setup_failed:start', 'as is a setupStart that fails');
  });

  await section('a setup that does not end in time', async () => {
    const h = stub({ requirements: { allowedWindowsSandboxImplementations: ['elevated'] } });
    const { c } = convWith(ASK);
    const { p, view } = partOf(h, c, { windowsSandboxSetupMs: 0 });
    await view();
    eq(pick(await p.engine.windowsSandboxSetup({ sessionId: 'cv' }), ['phase', 'errorCode']), { phase: 'failed', errorCode: 'setup_timeout' }, 'is said to have timed out');
    eq(pick(await p.engine.windowsSandboxSetup({ sessionId: 'cv' }), ['phase', 'errorCode']), { phase: 'failed', errorCode: 'setup_failed:start' },
      'and the same kind is not tried again at once');
    eq(h.of('windowsSandbox/setupStart').length, 1, 'Codex is not asked a second time');
  });

  await section('an update', async () => {
    const h = stub({ readiness: 'updateRequired' });
    const { c } = convWith(ASK);
    const { p, view, once } = partOf(h, c);
    eq(pick(await view(), ['show', 'requirement', 'updateUnavailable', 'block']), { show: true, requirement: 'update', updateUnavailable: false, block: UPDATE },
      'an older sandbox asks for an update, and a message is kept back in Codex\'s words for it');
    const waiting = once((v) => v.phase === 'waitingElevated');
    const run = p.engine.windowsSandboxSetup({ sessionId: 'cv' });
    await waiting;
    p.onNotification('windowsSandbox/setupCompleted', { mode: 'elevated', success: true, error: null }, 'Codex');
    eq([(await run).success, h.of('config/batchWrite')], [true, []], 'the update is the elevated setup, and writes nothing');

    const ro = stub({ readiness: 'updateRequired', requirements: { allowedWindowsSandboxImplementations: ['unelevated'] } });
    const other = convWith(ASK);
    eq(pick(await partOf(ro, other.c).view(), ['updateUnavailable', 'block']), { updateUnavailable: true, block: UPDATE }, 'without the elevated kind the update is unavailable');
  });

  await section('a readiness that cannot be read', async () => {
    const h = stub({ readinessError: new Error('boom') });
    const { c, calls } = convWith(ASK);
    const { p, view } = partOf(h, c);
    eq(pick(await view(), ['show', 'readinessError', 'block']), { show: true, readinessError: true, block: CHECK }, 'the banner says the check failed, and a message is kept back');
    c.mode = READ_ONLY;
    eq((await view()).block, '', 'Read only keeps nothing back');
    c.mode = ASK;
    h.readinessError = null;
    eq(pick(await p.engine.windowsSandboxRetry({ sessionId: 'cv' }), ['readinessError', 'requirement', 'block']), { readinessError: false, requirement: 'setup', block: REQUIRED },
      'Try again reads it again');
    eq(calls, [], 'nothing went meanwhile');
  });

  await section('a Codex with no Windows sandbox requests', async () => {
    const h = stub({ readinessError: Object.assign(new Error('Invalid request: unknown variant `windowsSandbox/readiness`'), { code: -32600 }) });
    const { c, calls } = convWith(ASK);
    const { view } = partOf(h, c);
    eq(pick(await view(), ['show', 'block']), { show: false, block: '' }, 'has no banner and keeps nothing back');
    await c.send('hi');
    eq(calls, ['send'], 'its messages go');
  });

  await section('a channel whose Codex does not start', async () => {
    const h = stub();
    let up = false;
    const { c, calls } = convWith(ASK);
    const p = sb().create({ ctx: { platform: 'win32' }, log: () => {}, open: new Map([['cv', c]]), pick: () => ({ name: 'Codex' }),
      server: async () => { if (!up) throw new Error('Codex is not installed'); return h; } });
    p.conversation(c);
    eq(pick(await p.engine.windowsSandbox({ sessionId: 'cv' }), ['show', 'readinessError', 'block']), { show: false, readinessError: false, block: '' },
      'has no banner and keeps nothing back: its messages fail on their own');
    await c.send('hi');
    eq(calls, ['send'], 'the message is left to fail as it would');
    up = true;
    eq(pick(await p.engine.windowsSandbox({ sessionId: 'cv' }), ['show', 'block']), { show: true, block: REQUIRED }, 'once Codex starts its readiness is read');
  });

  await section('writing the kind fails', async () => {
    const h = stub({ writeError: 'failed to persist windows sandbox mode: access denied' });
    const { c } = convWith(ASK);
    const { p, view, once } = partOf(h, c);
    await view();
    const waiting = once((v) => v.phase === 'waitingElevated');
    const run = p.engine.windowsSandboxSetup({ sessionId: 'cv' });
    await waiting;
    p.onNotification('windowsSandbox/setupCompleted', { mode: 'elevated', success: true, error: null }, 'Codex');
    eq(pick(await run, ['phase', 'errorCode', 'requirement', 'block']), { phase: 'failed', errorCode: 'config_write', requirement: 'setup', block: REQUIRED }, 'the banner says the config could not be written');
  });

  await section('error codes', async () => {
    const { codeOf } = sb();
    eq([codeOf('orchestrator_elevation_required: x', 'f'), codeOf('helper_users_create_failed: x', 'f'), codeOf('orchestrator_helper_exit_nonzero: 3', 'f'),
      codeOf('Windows sandbox setup timed out', 'f'), codeOf('something else', 'setup_failed:native_completion'), codeOf(null, 'setup_failed:not_started')],
    ['helper_launch', 'helper_failed', 'helper_failed', 'setup_timeout', 'setup_failed:native_completion', 'setup_failed:not_started'], 'Codex\'s errors are named as Codex\'s page names them');
  });

  await section('a part of the engine', async () => {
    const account = require(path.join(dir, 'account.js'));
    const features = require(path.join(dir, 'features.js'));
    const p = account.create({ ctx: { platform: 'linux' }, log: () => {}, server: async () => { throw new Error('none'); }, open: new Map(), pick: () => ({ name: 'Codex' }), ownServers: () => [] });
    eq([features.includes(account), ['windowsSandbox', 'windowsSandboxSetup', 'windowsSandboxRetry', 'windowsSandboxDismiss', 'onDidChangeWindowsSandbox'].every((k) => typeof p.engine[k] === 'function'),
      typeof p.conversation], [true, true, 'function'], 'the account part carries it into the engine');
    const known = require(path.join(dir, 'protocol-known.js'));
    eq(known.NOTIFICATIONS['windowsSandbox/setupCompleted'].in, 'windows-sandbox.js', 'and windowsSandbox/setupCompleted is handled there');
  });

  /* ── through the engine, against the stand-in app-server ── */
  /* The approval settings a turn/start carried, and Codex's Read only's, as its composer sends them. */
  const settingsOf = (params) => (params ? { permissions: params.permissions, approvalPolicy: params.approvalPolicy, approvalsReviewer: params.approvalsReviewer } : null);
  const READ_ONLY_SENT = { permissions: ':read-only', approvalPolicy: 'on-request', approvalsReviewer: 'user' };
  /* The mode the conversation's button names, and its option. */
  const modeOption = (conv) => conv.options().find((o) => o && o.id === 'mode') || null;
  const modeOf = (conv) => (modeOption(conv) || {}).value;
  /* Resolves with what `fn` gives once it is truthy, or with null after `ms`. */
  const until = async (fn, ms = 5000) => {
    const end = Date.now() + ms;
    for (;;) {
      const v = await fn();
      if (v || Date.now() > end) return v || null;
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  await section('the engine', async () => {
    const { createEngine } = require(path.join(dir, 'index.js'));
    const fake = path.join(root, 'test', 'fake-codex-app-server.js');
    const work = tmp('winsandbox-engine');
    const log = path.join(work, 'log.jsonl');
    const extra = path.join(work, 'winsandbox-extra.js');
    fs.writeFileSync(extra, `'use strict';
module.exports = { handle(method, params, fake) {
  if (method === 'windowsSandbox/readiness') { fake.reply({ status: 'notConfigured' }); return true; }
  if (method === 'configRequirements/read') { fake.reply({ supportsIndependentSpeedModes: null, requirements: null }); return true; }
  if (method === 'windowsSandbox/setupStart') {
    fake.reply({ started: true });
    setTimeout(() => fake.send({ method: 'windowsSandbox/setupCompleted', params: { mode: params.mode, success: true, error: null } }), 0);
    return true;
  }
  if (method === 'config/batchWrite') { fake.reply({ status: 'ok', version: 'v', filePath: '/nowhere/config.toml', overriddenMetadata: null }); return true; }
  return false;
} };
`);
    const requests = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
    const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);
    const engine = createEngine({ platform: 'win32', channels: () => [{ name: 'A', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extra } }],
      env: process.env, storageDir: tmp('winsandbox-engine-store') });
    const turnEnds = (conv) => new Promise((resolve) => {
      const sub = conv.on((ev) => { if (ev && ev.type === 'turnEnd') { if (sub && sub.dispose) sub.dispose(); resolve(true); } });
      setTimeout(() => resolve(false), 5000);
    });
    try {
      eq((engine.remoteCalls || []).filter((k) => /^windowsSandbox/.test(k)).sort(), ['windowsSandbox', 'windowsSandboxDismiss', 'windowsSandboxRetry', 'windowsSandboxSetup'],
        'a window reaches it through the conversation host');
      const conv = await engine.createSession('/w', { channel: 'A' });
      let ended = turnEnds(conv);
      await conv.send('read only first');
      eq([await ended, sent('turn/start').length, settingsOf(sent('turn/start')[0])], [true, 1, READ_ONLY_SENT],
        'a conversation Codex started read only takes its message, which goes read only');
      await conv.setOption('mode', 'full-access');
      eq(modeOf(conv), 'ask', 'in Full access, picked while the sandbox is not set up, the button still names Read only Ask for approval, as Codex\'s composer');
      ended = turnEnds(conv);
      await conv.send('now write');
      eq([await ended, sent('turn/start').length, settingsOf(sent('turn/start')[1])], [true, 2, READ_ONLY_SENT],
        'and its next message goes too, read only: Codex\'s page keeps back none of a conversation it runs read only');
      eq(sent('windowsSandbox/readiness').length, 1, 'the readiness was read from Codex');
      const v = await engine.windowsSandboxSetup({ sessionId: conv.id });
      eq([v.success, sent('windowsSandbox/setupStart'), sent('config/batchWrite').map((x) => x.edits)], [true, [{ mode: 'elevated', cwd: '/w' }],
        [[{ keyPath: 'windows.sandbox', value: 'elevated', mergeStrategy: 'upsert' }]]], 'Continue sets it up and writes the kind');
      eq(modeOf(conv), 'full-access', 'once it is set up, the button names Full access, the mode picked last');
      ended = turnEnds(conv);
      await conv.send('now write');
      eq([await ended, sent('turn/start').length, settingsOf(sent('turn/start')[2])], [true, 3, { permissions: ':danger-full-access', approvalPolicy: 'never', approvalsReviewer: 'user' }],
        'and the next message goes in it');
      conv.dispose();
    } finally {
      await engine.dispose();
    }
  });

  /* Codex's permission menu: Ask for approval is a workspace sandbox, as Codex starts a conversation in it, and the
     requirements are each channel's own. */
  await section('the engine, with Codex\'s permission menu', async () => {
    const { createEngine } = require(path.join(dir, 'index.js'));
    const fake = path.join(root, 'test', 'fake-codex-app-server.js');
    const work = tmp('winsandbox-menu');
    const extra = path.join(work, 'winsandbox-menu-extra.js');
    fs.writeFileSync(extra, `'use strict';
const requirements = JSON.parse(process.env.FAKE_WIN_REQUIREMENTS || 'null');
module.exports = { handle(method, params, fake) {
  if (method === 'windowsSandbox/readiness') { fake.reply({ status: 'notConfigured' }); return true; }
  if (method === 'configRequirements/read') { fake.reply({ supportsIndependentSpeedModes: null, requirements }); return true; }
  if (method === 'permissionProfile/list') {
    fake.reply({ data: [':read-only', ':workspace', ':danger-full-access'].map((id) => ({ id, description: null, allowed: true })), nextCursor: null });
    return true;
  }
  if (method === 'thread/start') {
    const t = fake.thread(fake.uuid(), params.cwd || '/w');
    fake.threads.set(t.id, t);
    fake.reply({ thread: t, model: params.model || 'gpt-test', modelProvider: 'test', reasoningEffort: 'medium', approvalPolicy: 'on-request', approvalsReviewer: 'user',
      sandbox: { type: 'workspaceWrite', writableRoots: [t.cwd], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false },
      activePermissionProfile: { id: ':workspace', extends: null } });
    return true;
  }
  if (method === 'thread/settings/update') { fake.reply({}); return true; }
  if (method === 'windowsSandbox/setupStart') {
    fake.reply({ started: true });
    setTimeout(() => fake.send({ method: 'windowsSandbox/setupCompleted', params: { mode: params.mode, success: true, error: null } }), 0);
    return true;
  }
  if (method === 'config/batchWrite') { fake.reply({ status: 'ok', version: 'v', filePath: '/nowhere/config.toml', overriddenMetadata: null }); return true; }
  return false;
} };
`);
    const logOf = (name) => path.join(work, `${name}.jsonl`);
    const sentOn = (name, method) => (fs.existsSync(logOf(name)) ? fs.readFileSync(logOf(name), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
      .filter((r) => r.method === method).map((r) => r.params);
    const channel = (name, requirements) => ({ name, program: process.execPath, args: [fake],
      env: { FAKE_CODEX_LOG: logOf(name), FAKE_CODEX_EXTRA: extra, ...(requirements ? { FAKE_WIN_REQUIREMENTS: JSON.stringify(requirements) } : {}) } });
    const engine = createEngine({ platform: 'win32', env: process.env, storageDir: tmp('winsandbox-menu-store'), channels: () => [
      channel('Plain'),
      channel('Reviewed', { autoReview: { requiredOnModels: ['gpt-test'] } }),
      channel('No read only', { allowedSandboxModes: ['workspace-write'], allowedApprovalPolicies: ['on-request'] }),
    ] });
    const turnEnds = (conv) => new Promise((resolve) => {
      const sub = conv.on((ev) => { if (ev && ev.type === 'turnEnd') { if (sub && sub.dispose) sub.dispose(); resolve(true); } });
      setTimeout(() => resolve(false), 5000);
    });
    try {
      const conv = await engine.createSession('/w', { channel: 'Plain' });
      const ask = await until(() => sentOn('Plain', 'config/read').length && modeOf(conv) === 'ask');
      eq([!!ask, conv.policy() && conv.policy().sandbox && conv.policy().sandbox.type], [true, 'workspaceWrite'], 'a new conversation in Ask for approval runs in a workspace sandbox');
      const v = await engine.windowsSandbox({ sessionId: conv.id });
      eq(pick(v, ['show', 'requirement', 'block']), { show: true, requirement: 'setup', block: '' },
        'with the sandbox not set up, the banner asks for setup and nothing is kept back');
      eq([modeOf(conv), conv.policy()], ['ask', { approvalPolicy: 'on-request', sandbox: { type: 'readOnly', networkAccess: false }, approvalsReviewer: 'user', profile: ':read-only' }],
        'the button names Ask for approval, which its next turn runs in read only, as Codex\'s composer runs it');
      let ended = turnEnds(conv);
      const r = await conv.send('look around');
      eq([await ended, r && r.error ? r.error.message : '', settingsOf(sentOn('Plain', 'turn/start')[0])], [true, '', READ_ONLY_SENT], 'the message goes, with Read only\'s settings');
      const done = await engine.windowsSandboxSetup({ sessionId: conv.id });
      eq([done.success, modeOf(conv), conv.policy() && conv.policy().sandbox && conv.policy().sandbox.type], [true, 'ask', 'readOnly'],
        'once it is set up, with no mode picked on this machine, it goes on in Read only, which Codex keeps for it, as Codex\'s composer leaves a thread in its own mode');
      ended = turnEnds(conv);
      await conv.send('now look again');
      eq([await ended, settingsOf(sentOn('Plain', 'turn/start')[1])], [true, { permissions: undefined, approvalPolicy: undefined, approvalsReviewer: undefined }],
        'so its next turn carries no settings of its own');
      await conv.setOption('mode', 'ask');
      ended = turnEnds(conv);
      await conv.send('now change it');
      eq([await ended, settingsOf(sentOn('Plain', 'thread/settings/update').pop()), sentOn('Plain', 'turn/start').length], [true, { permissions: ':workspace', approvalPolicy: 'on-request', approvalsReviewer: 'user' }, 3],
        'Ask for approval picked puts it in the workspace sandbox again');
      conv.dispose();

      const reviewed = await engine.createSession('/w', { channel: 'Reviewed' });
      const moved = await until(() => modeOf(reviewed) === 'auto-review');
      eq(!!moved, true, 'where the requirements make the model run with automatic review, the conversation is in Approve for me');
      eq(pick(await engine.windowsSandbox({ sessionId: reviewed.id }), ['requirement', 'block']), { requirement: 'setup', block: REQUIRED },
        'and with the sandbox not set up its message is kept back, as Codex\'s page keeps it');
      const kept = await reviewed.send('look around');
      eq([kept && kept.error && kept.error.message, sentOn('Reviewed', 'turn/start').length, modeOf(reviewed)], [REQUIRED, 0, 'auto-review'], 'no turn starts, and the button still names Approve for me');
      reviewed.dispose();

      const none = await engine.createSession('/w', { channel: 'No read only' });
      const listed = await until(() => { const o = modeOption(none); const f = o && o.values.find((x) => x.value === 'full-access'); return f && f.disabledBy === 'requirements'; });
      eq(!!listed, true, 'where the requirements leave Read only out, the menu is read');
      eq(pick(await engine.windowsSandbox({ sessionId: none.id }), ['requirement', 'block']), { requirement: 'setup', block: REQUIRED }, 'and its message is kept back');
      const left = await none.send('look around');
      eq([left && left.error && left.error.message, sentOn('No read only', 'turn/start').length, modeOf(none)], [REQUIRED, 0, 'ask'], 'no turn starts, and it keeps Ask for approval');
      none.dispose();
    } finally {
      await engine.dispose();
    }
  });
};
