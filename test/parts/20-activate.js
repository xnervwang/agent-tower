// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Starting up: activate() returns the interface at once and never throws; whether anything uses this extension is read
 * from the installed manifests before any source registers; registration results say what happened; installed alone it
 * shows nothing, writes nothing and says so once.
 */
const fs = require('fs');
const path = require('path');
const fake = require('../fake-vscode');
const { boot, CODEX, CLAUDE } = require('../boot');

const source = (over = {}) => Object.assign({ protocol: 1, id: 'codex', label: 'Codex', extensionId: 'standin.codex-source' }, over);

module.exports = async ({ ok, bad, eq, note, tmp, root, wait }) => {
  /* extension.js itself, with a host that throws. */
  {
    const { vscode } = fake.create();
    const undo = fake.install(vscode);
    fake.fresh(root);
    const hostPath = require.resolve(path.join(root, 'src', 'host.js'));
    const real = require(hostPath);
    require.cache[hostPath].exports = Object.assign({}, real, { start: () => { throw new Error('boom'); } });
    const ext = require(path.join(root, 'extension.js'));
    let r, threw = '';
    try { r = ext.activate({ subscriptions: [], globalState: fake.memento() }); } catch (e) { threw = e.message; }
    const refused = r && r.agentTower && r.agentTower.registerSource(source());
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    eq([threw, typeof (r && r.then), refused && refused.accepted, refused && refused.code, /boom/.test(refused && refused.reason)],
      ['', 'undefined', false, 'failed', true], 'activate() returns synchronously and, when start() throws, an interface that refuses with the reason');
    /* A dependent reads these to work out what to tell the reader, so the refusing interface carries all of them. */
    const started = require(path.join(root, 'src', 'host.js'));
    eq(Object.keys(ext.refusing(new Error('x'))).sort(), Object.keys(started.unavailable(new Error('x'))).sort(),
      'the interface returned when nothing could start has the same members as the one the host returns');
    eq(ext.refusing(new Error('x')).version, pkg.version, 'including the version');
    delete require.cache[hostPath];
    undo();
  }

  /* The chat pages' handle for the window tests goes out with the interface, and nothing does when they give none. */
  {
    const { vscode } = fake.create();
    const undo = fake.install(vscode);
    fake.fresh(root);
    const hostPath = require.resolve(path.join(root, 'src', 'host.js'));
    const chatPath = require.resolve(path.join(root, 'chat', 'index.js'));
    const real = require(hostPath);
    const core = Object.freeze({ family: 'agent-tower' });
    require.cache[hostPath].exports = Object.assign({}, real, { start: () => core });
    let handle;
    require.cache[chatPath] = { id: chatPath, filename: chatPath, loaded: true, exports: { activate: () => handle, deactivate() {} } };
    const ext = require(path.join(root, 'extension.js'));
    const context = () => ({ subscriptions: [], globalState: fake.memento(), extensionPath: root, extensionUri: vscode.Uri.file(root) });
    const plain = ext.activate(context());
    handle = { test: { restricted: () => false } };
    const tested = ext.activate(context());
    eq([Object.keys(plain), plain.agentTower === core, Object.keys(tested), tested.chat === handle], [['agentTower'], true, ['agentTower', 'chat'], true],
      "activate() returns { agentTower }, with `chat` beside it only when the chat pages give a test handle");
    delete require.cache[hostPath];
    delete require.cache[chatPath];
    undo();
  }

  /* deactivate() closes the chat pages and hands the extension's folder to the uninstall hook's check, which starts the
     hook at once when the editor is taking this copy away (test/parts/73b-uninstall-hook.js). */
  {
    const { vscode } = fake.create();
    const undo = fake.install(vscode);
    fake.fresh(root);
    const hostPath = require.resolve(path.join(root, 'src', 'host.js'));
    const chatPath = require.resolve(path.join(root, 'chat', 'index.js'));
    const hookPath = require.resolve(path.join(root, 'src', 'uninstall.js'));
    const real = require(hostPath);
    require.cache[hostPath].exports = Object.assign({}, real, { start: () => Object.freeze({ family: 'agent-tower' }) });
    const calls = [];
    require.cache[chatPath] = { id: chatPath, filename: chatPath, loaded: true, exports: { activate: () => undefined, deactivate() { calls.push('chat'); return 'closed'; } } };
    require.cache[hookPath] = { id: hookPath, filename: hookPath, loaded: true, exports: { startIfUninstalling: (p) => { calls.push(['hook', p]); return false; } } };
    const ext = require(path.join(root, 'extension.js'));
    const where = path.join(tmp('deactivate'), 'xnervwang.agent-tower-1.0.0');
    ext.activate({ subscriptions: [], globalState: fake.memento(), extensionPath: where, extensionUri: vscode.Uri.file(where) });
    eq([ext.deactivate(), calls], ['closed', ['chat', ['hook', where]]],
      'deactivate() closes the chat pages, then gives the uninstall hook\'s check the folder this copy runs from');
    delete require.cache[hostPath];
    delete require.cache[chatPath];
    delete require.cache[hookPath];
    undo();
  }

  /* With an extension that uses it installed. */
  {
    const b = boot(root, tmp, { views: false });
    const api = b.api;
    eq([api.family, api.protocol, api.accepts, api.features, api.version, Object.isFrozen(api)],
      ['agent-tower', 1, [1], ['allConversations', 'waitingFor', 'planSummary', 'deliver', 'planPathOf', 'stewards', 'stewardList', 'stewardLead', 'prefill', 'heldMessage', 'messages', 'supervise', 'confirmRequest', 'stewardManaged', 'sessionList', 'archive', 'rename', 'temporary', 'answerDraft', 'closeConversation', 'resumeConversation', 'setModel'], require(path.join(root, 'package.json')).version, true], 'the interface: family, protocol 1, accepted majors, features, version');
    const noViews = await api.deliver({ sourceId: 'codex', sessionId: 'S', text: 'hi' });
    eq([typeof api.deliver, typeof api.planPathOf, noViews.outcome, Object.isFrozen(noViews)], ['function', 'function', 'notReceived', true],
      'deliver() and planPathOf() are on it; with no views built, deliver() resolves to a frozen notReceived');
    const noDraft = await api.answerDraft({ sourceId: 'codex', sessionId: 'S', row: '1', text: 'yes' });
    eq([typeof api.answerDraft, noDraft.outcome, Object.isFrozen(noDraft)], ['function', 'notReceived', true],
      'answerDraft() is on it too, and with no views built it resolves to a frozen notReceived');
    eq(b.control.state.context['agentTower.alone'], false, 'a dependent in the installed manifests leaves the views showing');
    const r = api.registerSource(source());
    eq([r.accepted, r.code, r.reason, typeof (r.registration && r.registration.dispose), Object.isFrozen(r)], [true, '', '', 'function', true],
      'an accepted registration says so and carries a Disposable');
    const dup = api.registerSource(source());
    eq([dup.accepted, dup.code, dup.registration], [false, 'duplicate', null], 'a second source with the same id is refused, with no Disposable');
    const bad1 = api.registerSource(source({ id: 'x', protocol: 'one' }));
    const bad2 = api.registerSource(null);
    const bad3 = api.registerSource({ protocol: 1, get id() { throw new Error('getter'); } });
    eq([bad1.code, bad2.code, bad3.code], ['shape', 'shape', 'id'], 'malformed sources are refused with a code, never thrown at');
    r.registration.dispose(); r.registration.dispose();
    const again = api.registerSource(source());
    eq(again.accepted, true, 'after disposing, the same id can register again');
    eq(b.control.state.said.length, 0, 'nothing is said when everything fits');
    b.close();
    const late = api.registerSource(source({ id: 'late' }));
    eq([late.accepted, late.code], [false, 'closing'], 'after the window closes, registrations are refused');
  }

  /* Installed alone, never used. */
  {
    const memento = fake.memento();
    const b = boot(root, tmp, { extensions: [], views: false, memento });
    eq(b.control.state.context['agentTower.alone'], true, 'alone, the one key the views are hidden by is set');
    await wait(20);
    eq([b.control.state.said, fs.readdirSync(b.storage).concat(fs.existsSync(b.home) ? fs.readdirSync(b.home) : [])], [[], []],
      'alone since it was installed, it says nothing and writes nothing');
    b.close();
    const again = boot(root, tmp, { extensions: [], views: false, memento });
    await wait(20);
    eq(again.control.state.said.length, 0, 'and neither does the next window');
    /* An extension that uses it is installed while the window is open. */
    again.control.state.extensions.push(CODEX());
    again.control.fireExtensions();
    eq(again.control.state.context['agentTower.alone'], false, 'installing an extension that uses it brings the views back');
    again.close();
    /* Then it is gone again. */
    const left = boot(root, tmp, { extensions: [], views: false, memento });
    await wait(20);
    const told = left.control.state.said.map((s) => [/uninstall it in the Extensions view/.test(s.message), s.buttons]);
    eq(told, [[true, []]], 'left alone by the extensions that used it, it says it can be uninstalled, with no uninstall button');
    left.close();
    const later = boot(root, tmp, { extensions: [], views: false, memento });
    await wait(20);
    eq(later.control.state.said.length, 0, 'once');
    later.close();
  }

  /* A remote installs extensions one at a time, and this one can arrive seconds before whatever pulled it in. */
  {
    const memento = fake.memento();
    await memento.update('agentTower.hadDependents', true);
    const b = boot(root, tmp, { extensions: [], views: false, memento, noticeDelayMs: 60 });
    await wait(20);
    b.control.state.extensions.push(CODEX());
    b.control.fireExtensions();
    await wait(120);
    const said = b.control.state.said.map((s) => s.message);
    eq([said, b.control.state.context['agentTower.alone']], [[], false],
      'the extension that uses it arriving before the notice is due keeps the notice from being said at all');
    b.close();
  }

  /*
   * Restricted Mode: VS Code disables an extension whose own dependency is disabled, so an untrusted window cannot see
   * the extension that uses this one even when it is installed. The views are hidden all the same, since they would be
   * empty either way, but nothing is said and nothing is written down: a notice is said once for good, and a dependent
   * that is only disabled would make it wrong.
   */
  {
    const memento = fake.memento();
    await memento.update('agentTower.hadDependents', true);
    const b = boot(root, tmp, { extensions: [], trusted: false, views: false, memento, noticeDelayMs: 0 });
    await wait(20);
    const untrusted = [b.control.state.context['agentTower.alone'], b.control.state.said.length,
      memento.get('agentTower.toldAlone', null)];
    b.control.grantTrust();
    await wait(20);
    eq([untrusted, b.control.state.said.some((s) => /no extension that uses it is installed here any more/.test(s.message))],
      [[true, 0, null], true],
      'in Restricted Mode the views are hidden but nothing is said or written down, and trusting the workspace says it');
    b.close();
    /* A dependent an untrusted window can see is a dependent: the views show. */
    const c = boot(root, tmp, { extensions: [CODEX()], trusted: false, views: false, noticeDelayMs: 0 });
    await wait(20);
    eq([c.control.state.context['agentTower.alone'], c.control.state.said.length], [false, 0],
      'an untrusted window that can see a dependent shows the views, and still says nothing');
    c.close();
    /* Its own chat pages use it, though in Restricted Mode they register nothing until the workspace is trusted. */
    const d = boot(root, tmp, { extensions: [], trusted: false, views: false, noticeDelayMs: 0, chat: true });
    await wait(20);
    eq([d.control.state.context['agentTower.alone'], d.control.state.said.length], [false, 0],
      'with the chat pages and nothing else installed, an untrusted window shows the views and says nothing');
    d.close();
  }

  /* A dependent speaking a newer protocol than this build. */
  {
    const fetched = [];
    /* The gallery's release is newer than this build, whatever version the build has. */
    const own = require(path.join(root, 'package.json')).version.split('.').map(Number);
    const gallery = { version: `${own[0] + 1}.0.0`, protocol: 2, accepts: [2, 1] };
    const fetchFn = async (url, init) => {
      fetched.push(url);
      if (/extensionquery/.test(url)) {
        return { ok: true, json: async () => ({ results: [{ extensions: [{ versions: [{ version: gallery.version,
          properties: [{ key: 'Microsoft.VisualStudio.Code.Engine', value: '^1.96.0' }],
          files: [{ assetType: 'Microsoft.VisualStudio.Code.Manifest', source: 'https://gallery/manifest' }] }] }] }] }) };
      }
      return { ok: true, json: async () => ({ agentTower: { protocol: gallery.protocol, accepts: gallery.accepts } }) };
    };
    const memento = fake.memento();
    const b = boot(root, tmp, { extensions: [CODEX({ version: '0.2.0', agentTower: { protocol: 2 } })], views: false, fetch: fetchFn, memento });
    b.control.answer('needs a newer Agent Tower', 'Update Agent Tower');
    await wait(30);
    const said = b.control.state.said.map((s) => s.message);
    const r = b.api.registerSource(source({ protocol: 2 }));
    await wait(30);
    const installs = b.control.state.commands.filter((c) => c[0] === 'workbench.extensions.installExtension');
    if (said.length >= 1 && /Codex Plus needs a newer Agent Tower: it uses protocol 2/.test(said[0])
      && r.code === 'core-too-old' && JSON.stringify(installs) === JSON.stringify([['workbench.extensions.installExtension', 'xnervwang.agent-tower', { enable: true }]])
      && b.control.state.said.filter((s) => /needs a newer/.test(s.message)).length === 1 && fetched.length === 2) {
      ok('a newer dependent is told about once, and the button installs the gallery\'s Agent Tower when that accepts it');
    } else bad(`core too old: ${JSON.stringify([said, r, installs, fetched])}`);
    b.close();
    /* The gallery has nothing newer. */
    const installed = require(path.join(root, 'package.json')).version;
    gallery.version = installed; gallery.protocol = 1; gallery.accepts = [1];
    const c = boot(root, tmp, { extensions: [CODEX({ version: '0.3.0', agentTower: { protocol: 2 } })], views: false, fetch: fetchFn, memento });
    c.control.answer('needs a newer Agent Tower', 'Update Agent Tower');
    await wait(30);
    const opened = c.control.state.commands.filter((x) => x[0] === 'extension.open' || x[0] === 'workbench.extensions.installExtension');
    const why = c.control.state.said.map((s) => s.message).find((m) => /cannot be updated from here/.test(m)) || '';
    eq([opened, why.includes(`the newest release, ${installed}, is the one installed`)], [[['extension.open', 'xnervwang.agent-tower']], true],
      'when the gallery has no fix, the button opens the extension\'s page and says why');
    c.close();
  }

  /*
   * The host's update notice (src/update-notice.js). Each write puts a new extensions.json, the list of installed
   * extensions, in place of the old one, as the editor does.
   */
  {
    const pkg = require(path.join(root, 'package.json'));
    const here = pkg.version, id = `${pkg.publisher}.${pkg.name}`;
    const bump = (n) => here.split('.').map((x, i, a) => (i === a.length - 1 ? String(Number(x) + n) : x)).join('.');
    const said = (v) => `Agent Tower ${v} is installed. Reload the window once to start it; until then this window runs ${here}.`;
    const exts = tmp('update-exts'), list = path.join(exts, 'extensions.json'), self = path.join(exts, `${id}-${here}`);
    fs.mkdirSync(self, { recursive: true });
    const put = (v) => {
      fs.writeFileSync(`${list}.vsctmp`, JSON.stringify([{ identifier: { id }, version: v, relativeLocation: `${id}-${v}` }]));
      fs.renameSync(`${list}.vsctmp`, list);
    };
    const installedSaid = (b) => b.control.state.said.filter((m) => / is installed\. Reload the window/.test(m.message)).map((m) => [m.message, ...m.buttons]);
    const reloads = (b) => b.control.state.commands.filter((c) => c[0] === 'workbench.action.reloadWindow').length;
    const refusedIn = (b) => b.control.state.log.join('\n').match(/watching .*extensions\.json: (EMFILE|ENOSPC)\b/);

    put(here);
    const b = boot(root, tmp, { views: false, extensionPath: self });
    b.control.answer('is installed. Reload the window once to start it', 'Reload Window');
    /* fs.watch on macOS starts watching when the event loop next polls, so a change made before then is not seen. */
    await wait(200);
    put(bump(1));
    await wait(1500);
    const later = [installedSaid(b), reloads(b)];
    put(here);
    await wait(1500);
    const same = [installedSaid(b).length, reloads(b)];
    const refused = refusedIn(b);
    b.close();

    put(bump(2));
    const r = boot(root, tmp, { views: false, extensionPath: self, trusted: false });
    await wait(700);
    const untrusted = installedSaid(r).length;
    r.control.grantTrust();
    await wait(100);
    const trusted = installedSaid(r).map((m) => m[0]);
    r.close();
    if (refused) note(`the host's update notice was not checked: this machine refused to watch extensions.json (${refused[1]})`);
    else {
      eq([later, same], [[[[said(bump(1)), 'Reload Window']], 1], [1, 1]],
        `with ${bump(1)} written into the list while ${here} runs, the window says so once and its Reload Window button runs workbench.action.reloadWindow; with ${here} written again it says nothing`);
      eq([untrusted, trusted], [0, [said(bump(2))]],
        'in Restricted Mode the list is not watched; once the workspace is trusted, the window reads it and says which later version is installed');
    }

    /* The update button of a dependent that speaks a newer protocol. */
    const fetchFn = async (url) => (/extensionquery/.test(url)
      ? { ok: true, json: async () => ({ results: [{ extensions: [{ versions: [{ version: bump(3),
        properties: [{ key: 'Microsoft.VisualStudio.Code.Engine', value: '^1.96.0' }],
        files: [{ assetType: 'Microsoft.VisualStudio.Code.Manifest', source: 'https://gallery/manifest' }] }] }] }] }) }
      : { ok: true, json: async () => ({ agentTower: { protocol: 2, accepts: [2, 1] } }) });
    const updated = async (extensionPath) => {
      put(here);
      const u = boot(root, tmp, { extensions: [CODEX({ version: '0.2.0', agentTower: { protocol: 2 } })], views: false, fetch: fetchFn, extensionPath });
      u.control.answer('needs a newer Agent Tower', 'Update Agent Tower');
      u.control.state.onCommand = (cmd) => { if (cmd === 'workbench.extensions.installExtension') put(bump(3)); };
      await wait(1500);
      const out = installedSaid(u).map((m) => m[0]);
      u.close();
      return out;
    };
    const watched = await updated(self);
    const unwatched = await updated(root);
    if (!refused) {
      eq([watched, unwatched], [[said(bump(3))], [`Agent Tower ${bump(3)} is installed. Reload the window to use it.`]],
        'when the update button installs a later Agent Tower, the watch on the list says so once and the button stays quiet; in a window that does not watch the list, the button says so');
    }
  }

  /* A dependent this build has left behind, and the gallery is unreachable. */
  {
    const b = boot(root, tmp, { extensions: [CLAUDE({ version: '1.0.30', agentTower: { protocol: 0 } })], views: false,
      fetch: async () => { throw new Error('offline'); } });
    b.control.answer('is too old for Agent Tower', (m, buttons) => buttons[0]);
    const r = b.api.registerSource(source({ id: 'claude-code', protocol: 0, extensionId: 'standin.claude-source' }));
    eq(r.code, 'shape', 'protocol 0 is not a protocol');
    b.close();
    const accepts = require(path.join(root, 'src', 'sources.js')).ACCEPTS;
    const compat = require(path.join(root, 'src', 'compat.js'));
    eq([compat.behind(1, accepts), compat.behind(2, [2]), compat.behind(1, [3, 2]), compat.behind(0, [1])], ['', '', 'source', ''],
      'behind() names the side to update');
    const { vscode, control } = fake.create();
    control.answer('is too old for Agent Tower', (m, buttons) => buttons[0]);
    const out = await compat.offer({ vscode, memento: fake.memento(), who: 'source',
      ext: { id: 'standin.claude-source', name: 'Claude Code Plus', version: '1.0.30', protocol: 1 },
      core: { version: '2.0.0', accepts: [2] }, fetch: async () => { throw new Error('offline'); } });
    const msgs = control.state.said.map((s) => s.message);
    if (out === 'page' && /Claude Code Plus 1\.0\.30 is too old for Agent Tower 2\.0\.0/.test(msgs[0]) && /Update Claude Code Plus/.test(JSON.stringify(control.state.said[0].buttons))
      && /could not be reached \(offline\)/.test(msgs[1])
      && JSON.stringify(control.state.commands) === JSON.stringify([['extension.open', 'standin.claude-source']])) {
      ok('a dependent left behind is told to update itself; with the gallery unreachable its page opens with the reason');
    } else bad(`source too old: ${JSON.stringify([out, msgs, control.state.commands])}`);
  }

  /* engines.vscode */
  const gallery = require(path.join(root, 'src', 'gallery.js'));
  eq([gallery.engineAllows('^1.96.0', '1.145.2'), gallery.engineAllows('^1.150.0', '1.145.2'), gallery.engineAllows('>=1.90.0', '1.96.0'),
    gallery.engineAllows('^2.0.0', '1.145.2'), gallery.engineAllows('*', '1.0.0'), gallery.engineAllows('weird', '1.0.0')],
  [true, false, true, false, true, true], 'engineAllows() reads the ranges extensions use');
  eq([gallery.galleryOf('vscode'), gallery.galleryOf('vscode-insiders'), gallery.galleryOf('cursor'), gallery.galleryOf('kiro')],
    ['marketplace', 'marketplace', 'open-vsx', 'open-vsx'], 'editors other than VS Code look in Open VSX');
};
