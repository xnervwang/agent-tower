// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* The one import of what an earlier list kept, into the record Agent Plus's list shares (src/session-list.js
   importOnce): the record is put back as Agent Plus left it for OpenCode, with its own mark of the import, a group and a
   colour it set and a group it took away; then OpenCode's source comes again with what its earlier list kept. */
module.exports = {
  order: 690,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    const dir = path.join(profile.shared, 'session-list');
    /* The project's record, the one the list's first pass swept (as listSwept reads it). */
    const file = fs.readdirSync(dir).filter((n) => /^[0-9a-f]{16}\.json$/.test(n)).map((n) => path.join(dir, n))
      .find((f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')).sweepAt > 0; } catch (_) { return false; } });
    check(!!file, "the project's record of the session list is found", dir);
    if (!file) return;
    const ocId = (() => { try { const d = JSON.parse(fs.readFileSync(path.join(profile.shared, 'source-ids.json'), 'utf8')); return ['opencode', 'opencode-plus'].includes(d.opencode) ? d.opencode : 'opencode-plus'; } catch (_) { return 'opencode-plus'; } })();
    const key = (id) => JSON.stringify([ocId, id]);
    const lock = `${file}.lock`;
    /* Written under the store's lock, as a window writes it. */
    const writeRecord = async (fn) => {
      for (let i = 0; i < 100; i++) { try { fs.mkdirSync(lock); break; } catch (_) { await sleep(50); } }
      try {
        const d = JSON.parse(fs.readFileSync(file, 'utf8'));
        const next = fn(d);
        fs.writeFileSync(`${file}.test-tmp`, JSON.stringify(next));
        fs.renameSync(`${file}.test-tmp`, file);
      } finally { try { fs.rmdirSync(lock); } catch (_) { /* gone */ } }
    };
    const before = fs.readFileSync(file, 'utf8');
    const old = Date.now() - 20 * DAY;
    await src('return src.removeThird();');
    await writeRecord((d) => {
      d.imported = Object.assign({}, d.imported);
      delete d.imported[`agent-tower:${ocId}`];
      delete d.imported[`agent-tower-view:${ocId}`];
      d.imported[ocId] = old;
      d.groups = Object.assign({}, d.groups, { 'ap-kept': { n: 'Kept by Agent Plus', o: 90, at: old } });
      d.s = Object.assign({}, d.s);
      d.s[key('oc-1')] = Object.assign({}, d.s[key('oc-1')], { g: ['ap-kept', old], c: ['blue', old] });
      d.s[key('oc-term')] = Object.assign({}, d.s[key('oc-term')], { g: [null, old] });
      return d;
    });
    const IMP = 'Brought over from an earlier list', FOLD = 'Kept in a folded group';
    const t = Date.now();
    const fresh = conv('oc-imp', IMP, 'idle', 'stopped', false, { running: false, lastActiveAt: t - 3 * DAY });
    const folded = conv('oc-fold', FOLD, 'idle', 'stopped', false, { running: false, lastActiveAt: t - 4 * DAY });
    await src('return src.addThird(arg[0], arg[1]);', [[...slOpenCode(slAt), fresh, folded],
      { archived: [], groups: [{ name: 'Old list', sessionIds: ['oc-1', 'oc-term', 'oc-imp'] }, { name: 'Folded list', collapsed: true, sessionIds: ['oc-fold'] }],
        pinned: ['oc-imp'], colors: { 'oc-1': 'red', 'oc-imp': 'green' }, unread: ['oc-imp'] }]);
    /* A conversation's row in its own section, not in Recently closed, where a conversation whose tab an earlier step
       closed shows as well. */
    const listed = (r, title) => (r || []).find((x) => x.title === title && x.section !== 'closed');
    const rows = await slWait((r) => listed(r, IMP) && listed(r, IMP).label === 'Old list' && listed(r, SLT.oc) && listed(r, SLT.oc).label === 'Kept by Agent Plus'
      && listed(r, FOLD) && listed(r, FOLD).label === 'Folded list', 20000);
    check(!!rows, "a group kept by Agent Plus's list stays, and the earlier list's group is made for the conversation the record never had a group for",
      rows ? rows.filter((r) => [IMP, SLT.oc, SLT.ocTerm].includes(r.title)) : await slRows().catch(() => null));
    if (rows) {
      const imp = listed(rows, IMP), oc = listed(rows, SLT.oc), term = listed(rows, SLT.ocTerm);
      check(imp.pinned && /green/i.test(imp.color) && /blue/i.test(oc.color) && term.section === 'ungrouped',
        "the imported conversation is pinned and green; the colour Agent Plus's list set stays blue, and the group it took away stays taken away", [imp, oc, term]);
    }
    /* What the earlier list's unread marks and folds become: the imported conversation that list showed as unread gets
       the bell and the other gets none, and the group it showed folded starts folded while the other starts open. */
    const looks = await until(() => sl.evaluate((x) => {
      const row = (title) => [...document.querySelectorAll('.sl-section:not([data-key="closed"]) .sl-row')].find((r) => r.querySelector('.sl-title').textContent === title);
      const open = (title) => { const r = row(title); return r ? r.closest('.sl-section').classList.contains('sl-open') : null; };
      const a = row(x[0]), b = row(x[1]);
      return a && b ? { unread: !!a.querySelector('.sl-unread svg'), otherUnread: !!b.querySelector('.sl-unread svg'), oldOpen: open(x[0]), foldOpen: open(x[1]) } : null;
    }, [IMP, FOLD]), 10000, 300);
    check(!!looks && looks.unread && !looks.otherUnread && looks.oldOpen === true && looks.foldOpen === false,
      'the conversation the earlier list showed as unread gets the bell, and the group it showed folded starts folded', looks);
    const rec = JSON.parse(fs.readFileSync(file, 'utf8'));
    check(+rec.imported[`agent-tower:${ocId}`] > 0 && +rec.imported[`agent-tower-view:${ocId}`] > 0 && +rec.imported[ocId] === old,
      "Agent Tower records its own import, the unread marks and folds included, and leaves Agent Plus's import mark as it was", rec.imported);
    await sideBarWidth(420);
    /* The groups the picture is about, scrolled to the top of the list: with every conversation of the corpus listed they
       are above the view. */
    const GROUPS = ['Kept by Agent Plus', 'Old list', 'Folded list'];
    await sl.evaluate((ls) => {
      const heads = [...document.querySelectorAll('.sl-section:not(.sl-hidden) > .sl-head')]
        .filter((h) => ls.includes((h.querySelector('.sl-head-label') || {}).textContent.trim()));
      const top = heads.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
      if (top) top.scrollIntoView({ block: 'start' });
    }, GROUPS);
    await sleep(300);
    await slRest();
    const away = await slOutOfView(GROUPS, [IMP, SLT.oc]);
    check(!away.length, 'the three groups, the imported conversation and the one Agent Plus kept are in view for the picture', away);
    await look('sessions-import', { expect: 'The Conversations side bar with a group KEPT BY AGENT PLUS holding one OpenCode conversation whose title is blue, and a group OLD LIST holding "Brought over from an earlier list" with a green title, the bell of an unread reply and a purple pin at its end. A group FOLDED LIST is folded, its chevron pointing right and none of its rows shown. The other OpenCode conversations are where they were.' }, sidebarBox());
    /* The record and OpenCode's source as they were before the step. */
    await src('return src.removeThird();');
    await writeRecord(() => JSON.parse(before));
    await src('return src.addThird(arg[0], arg[1]);', [slOpenCode(slAt),
      { archived: [{ sessionId: 'oc-old', at: slAt - 60 * DAY }], groups: [], pinned: [], colors: {} }]);
    check(!!await slWait((r) => !slFind(r, IMP) && !slFind(r, FOLD) && !r.some((x) => ['Old list', 'Kept by Agent Plus', 'Folded list'].includes(x.label)) && slFind(r, SLT.oc, 'ungrouped'), 15000),
      'once the record is put back, the list is as it was before the step');
  })(); },
};
