// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Deleting conversations that registered resources (src/session-list.js with src/resources.js). Delete... confirms in a
 * QuickPick that ticks many, with the scratch folder the source names and the registered items; cancelling it changes
 * nothing, a conversation its source does not delete keeps its resources and its registration, and only the items left
 * ticked of one deleted go, its registration with them. With nothing to remove the modal dialog stays. A temporary
 * conversation and an archived one deleted on its own lose only the items ticked by default, with no question. The
 * source is sent keepScratch only when it named the scratch folders.
 */
const fs = require('fs');
const path = require('path');

const DAY = 24 * 3600e3;
const MIN = 60e3;
const A = '5e000000-0000-0000-0000-0000000000d1';
const B = '5e000000-0000-0000-0000-0000000000d2';
const C = '5e000000-0000-0000-0000-0000000000d3';

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const R = require(path.join(root, 'src', 'resources.js'));
  const now0 = 400 * DAY;
  let clock = now0;
  const now = () => clock;
  const ME = 'this-machine';

  function world() {
    const base = fs.realpathSync(tmp('del-res'));
    const temp = path.join(base, 'temp'), home = path.join(base, 'chat-home'), other = path.join(base, 'other');
    for (const d of [temp, home, other]) fs.mkdirSync(d, { recursive: true });
    const resources = R.createResources({ home: () => home, hostname: () => ME, tmpdirs: () => [temp], uid: () => 'u' });
    const reg = (sessionId, list) => {
      const f = path.join(home, 'resources', 'codex', `${sessionId}.json`);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, JSON.stringify({ format: 1, resources: list.map(([p, kind, more]) => {
        const s = fs.lstatSync(p);
        return Object.assign({ path: p, kind, added: '2026-12-20T02:10:00+00:00', machine: ME, stat: { dev: s.dev, ino: s.ino } }, more || {});
      }) }));
      return f;
    };
    const dir = (p) => { fs.mkdirSync(p, { recursive: true }); return p; };
    return { base, temp, home, other, resources, reg, dir };
  }

  function setup(w, { describe = true, sessions = [A, B, C] } = {}) {
    clock = now0;
    const { vscode, control } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws')) }];
    const s = { protocol: 1, id: 'codex', label: 'Codex', features: ['sessions', 'temporary'], calls: [], refuse: [], made: '',
      sessions: sessions.map((id, i) => ({ sessionId: id, title: `Conv ${'ABC'[i]}`, cwd: '/w', running: false, activity: 'stopped',
        createdAt: now0 - 30 * DAY, lastActiveAt: now0 - DAY, lastReplyAt: now0 - DAY })),
      listSessions: async () => ({ sessions: s.sessions.slice(), cursor: null }), onDidChangeSessions: new fake.EventEmitter().event,
      sessionActions: { open: ['tab'], create: ['tab'], rename: false, delete: true, own: [] },
      sessionForTab: (t) => (t && t.input && t.input.source === 'codex' ? t.input.sid : null),
      runSessionAction: async (action, ids, args) => {
        s.calls.push([action, ids, args]);
        if (action === 'create') return { results: [{ sessionId: s.made, outcome: 'done' }] };
        const results = ids.map((x) => (s.refuse.includes(x) ? { sessionId: x, outcome: 'refused', reason: 'Not deleted: it is open in codex exec. Close it there first.' } : { sessionId: x, outcome: 'done' }));
        if (action === 'delete') s.sessions = s.sessions.filter((x) => !results.some((r) => r.sessionId === x.sessionId && r.outcome === 'done'));
        return { results };
      } };
    if (describe) s.describeDeletion = async (ids) => ids.map((id) => ({ sessionId: id, what: 'the rollout (1 KB)', scratch: [path.join(w.base, 'scratch', id)].filter((p) => fs.existsSync(p)) }));
    const entries = [{ id: 'codex', source: s }];
    const said = [];
    const list = L.createSessionList({ vscode, registry: { entries, get: () => s }, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
      shared: (n) => path.join(w.base, 'shared', n), asksOf: () => 0, open: async () => 'nowhere', settings: () => ({ tempMinutes: 10 }), say: (l) => said.push(l),
      resources: w.resources }, { now, since: now0 - 300 * DAY });
    return { vscode, control, s, list, said };
  }
  const deletes = (s) => s.calls.filter((c) => c[0] === 'delete').map((c) => [c[1], c[2]]);

  /* ── the confirmation, and cancelling it ── */
  {
    const w = world();
    const scratch = w.dir(path.join(w.base, 'scratch', A));
    const data = w.dir(path.join(w.temp, 'data'));
    fs.writeFileSync(path.join(data, 'x.bin'), Buffer.alloc(2048));
    const notes = w.dir(path.join(w.other, 'notes'));
    const shared = w.dir(path.join(w.temp, 'shared'));
    const theirs = w.dir(path.join(w.temp, 'theirs'));
    const fileA = w.reg(A, [[data, 'dir'], [notes, 'dir'], [shared, 'dir'], [theirs, 'dir', { machine: 'another-machine' }]]);
    w.reg(B, [[shared, 'dir']]);
    const t = setup(w);
    let qp = null;
    t.control.state.onQuickPick = (q) => { qp = q; q.hide(); };
    await t.list.refresh();
    const before = fs.readFileSync(fileA, 'utf8');
    eq(await t.list.act('delete', [JSON.stringify(['codex', A])]), 'cancelled', 'closing the box cancels');
    eq([deletes(t.s), fs.existsSync(scratch), fs.existsSync(data), fs.readFileSync(fileA, 'utf8') === before], [[], true, true, true],
      'and nothing is deleted: not the conversation, not its resources, not its registration');
    const items = qp.items.filter((i) => i.kind !== -1);
    eq([qp.canSelectMany, qp.title, qp.placeholder, qp.buttons.map((b) => b.tooltip), qp.items[0].kind, qp.items[0].label],
      [true, 'Delete “Conv A”?', 'Checked items are removed with it. You can’t undo deleting the conversation.', ['Delete'], -1, 'Codex: the rollout (1 KB)'],
      'it is a QuickPick that ticks many, titled as the dialog was, under a line saying what the agent deletes, with a Delete button');
    eq(items.map((i) => [i.label, i.description, i.picked, i.locked]), [
      [scratch, 'scratch folder · 0 B · made by this conversation', true, false],
      [data, 'dir · 2 KB · made by this conversation', true, false],
      [notes, 'dir · 0 B · made by this conversation · outside the temporary folder', false, false],
      [shared, 'dir · 0 B · kept: “Conv B” also holds it', false, true],
      [theirs, 'dir · kept: made on another-machine', false, true],
    ].map(([p, d, picked, locked]) => [p, locked && p === theirs ? 'dir · 0 B · kept: made on another-machine' : d, picked, locked]),
    'each item is labelled with its path and says its kind, size and whose it is; one another conversation also holds names that conversation and cannot be ticked');
    eq(qp.selectedItems.map((i) => i.label), [scratch, data], 'the scratch folder and what is in the temporary folder start ticked');
    t.list.dispose();
  }

  /* ── confirmed: only what is ticked goes, and only once the conversation is deleted ── */
  {
    const w = world();
    const scratch = w.dir(path.join(w.base, 'scratch', A));
    const data = w.dir(path.join(w.temp, 'data'));
    const out = path.join(w.temp, 'out.txt');
    fs.writeFileSync(out, 'o');
    const notes = w.dir(path.join(w.other, 'notes'));
    const theirs = w.dir(path.join(w.temp, 'theirs'));
    const fileA = w.reg(A, [[data, 'dir'], [out, 'file'], [notes, 'dir'], [theirs, 'dir', { machine: 'another-machine' }]]);
    const t = setup(w);
    t.control.state.onQuickPick = (q) => {
      const byPath = (p) => q.items.find((i) => i.label === p);
      q.select([byPath(scratch), byPath(data), byPath(theirs)]);
      q.press(q.buttons[0]);
    };
    await t.list.refresh();
    eq(await t.list.act('delete', [JSON.stringify(['codex', A])]), 'done', 'Delete deletes the conversation');
    eq(deletes(t.s), [[[A], { keepScratch: true }]], 'and its source is asked with keepScratch, as it named its scratch folder');
    eq([fs.existsSync(scratch), fs.existsSync(data), fs.existsSync(out), fs.existsSync(notes), fs.existsSync(theirs), fs.existsSync(fileA)],
      [false, false, true, true, true, false],
      'the items left ticked are removed; one unticked stays, and one another machine made stays though the user tried to tick it; the registration goes');
    t.list.dispose();
  }

  /* ── a conversation its source does not delete keeps everything ── */
  {
    const w = world();
    const sa = w.dir(path.join(w.base, 'scratch', A));
    const sb = w.dir(path.join(w.base, 'scratch', B));
    const da = w.dir(path.join(w.temp, 'da'));
    const db = w.dir(path.join(w.temp, 'db'));
    const fa = w.reg(A, [[da, 'dir']]);
    const fb = w.reg(B, [[db, 'dir']]);
    const t = setup(w);
    t.s.refuse = [A];
    t.control.state.onQuickPick = (q) => q.confirm();
    await t.list.refresh();
    await t.list.act('delete', [JSON.stringify(['codex', A]), JSON.stringify(['codex', B])]);
    eq([deletes(t.s), fs.existsSync(sa), fs.existsSync(da), fs.existsSync(fa), fs.existsSync(sb), fs.existsSync(db), fs.existsSync(fb)],
      [[[[A, B], { keepScratch: true }]], true, true, true, false, false, false],
      'the one its source refused keeps its scratch folder, its resources and its registration; the one deleted loses what was ticked');
    const qp = t.control.state.quickPicks[0];
    eq([qp.title, qp.items.filter((i) => i.kind === -1).map((i) => i.label)], ['Delete 2 conversations?', ['“Conv A” (Codex): the rollout (1 KB)', '“Conv B” (Codex): the rollout (1 KB)']],
      'several conversations are grouped in the one box under a line for each');
    t.list.dispose();
  }

  /* ── nothing to remove: the dialog as before; a source that names no scratch folder gets no keepScratch ── */
  {
    const w = world();
    const t = setup(w);
    t.control.answer('Delete', 'Delete');
    await t.list.refresh();
    await t.list.act('delete', [JSON.stringify(['codex', C])]);
    eq([t.control.state.quickPicks.length, t.control.state.said.some((x) => x.message === 'Delete “Conv C”?'), deletes(t.s)], [0, true, [[[C], { keepScratch: true }]]],
      'with no scratch folder and nothing registered, the modal dialog confirms');
    t.list.dispose();
    const w2 = world();
    const scratch = w2.dir(path.join(w2.base, 'scratch', A));
    const t2 = setup(w2, { describe: false });
    t2.control.answer('Delete', 'Delete');
    await t2.list.refresh();
    await t2.list.act('delete', [JSON.stringify(['codex', A])]);
    eq([deletes(t2.s), fs.existsSync(scratch)], [[[[A], {}]], true], 'a source that does not say what deleting removes is sent no keepScratch, and Agent Tower removes no folder of its own');
    t2.list.dispose();
  }

  /* ── a temporary conversation loses what is ticked by default, with no question ── */
  {
    const w = world();
    const scratch = w.dir(path.join(w.base, 'scratch', A));
    const data = w.dir(path.join(w.temp, 'data'));
    const notes = w.dir(path.join(w.other, 'notes'));
    w.reg(A, [[data, 'dir'], [notes, 'dir']]);
    const t = setup(w, { sessions: [] });
    t.s.made = A;
    await t.list.refresh();
    await t.list.create('codex', 'tab', '', { temporary: true });
    t.s.sessions.push({ sessionId: A, title: 'Scratch', cwd: '/w', activity: 'stopped', createdAt: now0, lastActiveAt: now0, lastUserAt: now0, lastReplyAt: now0 });
    t.control.setTabs([{ label: A, input: { source: 'codex', sid: A } }], 0);
    await t.list.refresh({ relist: true });
    t.control.answer('Temporary conversation "Scratch" was closed', undefined);
    t.control.setTabs([], 0);
    clock = now0 + MIN;
    await t.list.refresh();
    clock = now0 + 12 * MIN;
    await t.list.refresh();
    await t.list.deleteDueTemps();
    eq([deletes(t.s), t.control.state.quickPicks.length, fs.existsSync(scratch), fs.existsSync(data), fs.existsSync(notes)],
      [[[[A], { temporary: true, keepScratch: true }]], 0, false, false, true],
      'its source is asked with temporary and keepScratch; the scratch folder and what is in the temporary folder go, the rest stays');
    t.list.dispose();
  }

  /* ── an archived conversation deleted on its own: the same ── */
  {
    const w = world();
    const scratch = w.dir(path.join(w.base, 'scratch', B));
    const data = w.dir(path.join(w.temp, 'data'));
    const notes = w.dir(path.join(w.other, 'notes'));
    const fb = w.reg(B, [[data, 'dir'], [notes, 'dir']]);
    const t = setup(w);
    const st = t.list.store();
    st.archive([['codex', B]], true, { since: now0 - 100 * DAY });
    st.swept();
    st.flush();
    await t.list.refresh();
    clock = now0 + 120 * DAY;
    const r = await t.list.sweep({ now: true });
    eq([r.deleted, deletes(t.s), t.control.state.quickPicks.length, fs.existsSync(scratch), fs.existsSync(data), fs.existsSync(notes), fs.existsSync(fb)],
      [1, [[[B], { keepScratch: true }]], 0, false, false, true, false],
      'deleted on its own, it loses only what is ticked by default, with no question, and its registration goes');
    t.list.dispose();
  }
};
