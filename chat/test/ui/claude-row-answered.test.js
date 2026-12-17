// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of a call that changes a file once its own permission request is answered and before the call's result
 * comes, on a Claude Code or OpenCode page, as the Claude Code panel's new look draws it (media/claude-row-waits.js
 * answered, wired in media/chat.js): a row whose card was drawn shows its change at once, as a freed row does, whatever
 * the answer; a row whose card the page never drew, a change the user cut down in the diff before allowing it
 * (view-model `reviewed`), and a call that has its result are as before. The rows come from the view model as the
 * engine's events make them (src/ui/view-model.js). Ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const HR = require('../../media/claude-row-waits.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

const FILE = '/w/proj/levels.py';
const EDIT = { file_path: FILE, old_string: 'LEVEL = 3', new_string: 'LEVEL = 4', replace_all: false };
const WRITE = { file_path: '/w/proj/levels2.py', content: 'LEVEL_A = 1\nLEVEL_B = 2\n' };

/* The view model of an `engine` page through a call of `tool` with `input` that asks for permission (with `request`'s
   fields), then `after` (engine events): the state after each. */
function steps(engine, tool, input, after = [], request = {}) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  s = vm.reduce(s, { type: 'turnStart', turnId: 't-583' }, 1);
  const out = [];
  s = vm.reduce(s, { type: 'toolCall', id: 'c-583', name: tool, input }, 2);
  out.push(s);
  const asked = tool === 'Bash' ? { kind: 'command', tool, command: input.command } : { kind: 'edit', tool, path: input.file_path || FILE, ...request };
  s = vm.reduce(s, { type: 'permission', requestId: 'p-583', toolId: 'c-583', request: asked }, 3);
  out.push(s);
  for (const [i, ev] of after.entries()) { s = vm.reduce(s, ev, 4 + i); out.push(s); }
  return out;
}
const callOf = (s) => s.items.find((it) => it.kind === 'tool');
/* The page's entries by item id, each holding its item, as chat.js keeps them once drawn. */
const nodesOf = (s) => new Map(s.items.map((it) => [it.id, { item: it }]));
const SETTLED = (decision) => ({ type: 'permissionSettled', requestId: 'p-583', decision });
const RESULT = { type: 'toolResult', id: 'c-583', content: 'The file has been updated.', isError: false };

/* Row `entry` drawn as chat.js fills it in each state of `states`: answered, given the card cardOf reads then. */
const drawn = (entry, states, folded = []) => states.map((s) => HR.answered(callOf(s), entry, HR.cardOf(callOf(s), nodesOf(s), folded)));

test('a change whose card was drawn shows at once once its request is answered, until its result comes', () => {
  for (const [tool, input] of [['Edit', EDIT], ['Write', WRITE]]) {
    for (const decision of ['allowOnce', 'allowSession', 'deny']) {
      const end = decision === 'deny' ? { ...RESULT, content: 'The user declined this.', isError: true } : RESULT;
      const [made, asked, settled, done] = steps('claude', tool, input, [SETTLED(decision), end]);
      const entry = {};
      assert.deepEqual(drawn(entry, [made, asked, settled, done]), [false, false, true, false],
        `${tool}, ${decision}: not before the request, nor while it waits, then at once, and no longer once run`);
      assert.equal(entry.cardDrawn, true, `${tool}: the row noted its card`);
      assert.ok(callOf(settled).state === 'running' && !callOf(settled).permissionItem, `${tool}: answered, the call runs on without its request`);
      assert.equal(HR.freed(callOf(settled), HR.cardOf(callOf(settled), nodesOf(settled), [])), false, `${tool}: freed alone says nothing of an answered request`);
      assert.equal(HR.holds(callOf(settled), null), false, `${tool}: nor holds it`);
    }
    const [, asked, settled] = steps('claude', tool, input, [SETTLED('allowOnce')]);
    const folded = {};
    assert.deepEqual(drawn(folded, [asked, settled], ['p-583']), [false, true], `${tool}: so does one whose card was folded`);
    assert.equal(HR.freed(callOf(asked), HR.cardOf(callOf(asked), nodesOf(asked), ['p-583'])), true, `${tool}: which was freed before`);
  }
});

test('a row whose card the page never drew, or whose call has no change, is as before', () => {
  const [, asked, settled] = steps('claude', 'Edit', EDIT, [SETTLED('allowOnce')]);
  const undrawn = {};
  assert.equal(HR.answered(callOf(asked), undrawn, null), false, 'the card not drawn yet');
  assert.equal(HR.answered(callOf(settled), undrawn, null), false, 'answered, its card never drawn: the row waits for the result');
  assert.equal(undrawn.cardDrawn, undefined, 'nothing noted');
  const [, shAsked, shSettled] = steps('claude', 'Bash', { command: 'ls' }, [SETTLED('allowOnce')]);
  assert.deepEqual(drawn({}, [shAsked, shSettled]), [false, false], 'a command has no change');
  assert.equal(HR.answered({ kind: 'text', state: 'running', change: {} }, { cardDrawn: true }, null), false, 'only a call');
  assert.equal(HR.answered(callOf(settled), null, null), false, 'no row, nothing');
});

test("OpenCode's edit, on the page it shares, is the same", () => {
  const [, asked, settled, done] = steps('opencode', 'edit', { filePath: FILE, oldString: 'A', newString: 'B' }, [SETTLED('allowOnce'), RESULT]);
  assert.deepEqual(drawn({}, [asked, settled, done]), [false, true, false]);
});

test('a change the user cut down in the diff before allowing it waits for its result, as the panel keeps an edited request', () => {
  const diff = { path: FILE, before: 'LEVEL = 3\nLIMIT = 100\n', after: 'LEVEL = 4\nLIMIT = 200\n' };
  const [, asked, reviewed, settled, done] = steps('claude', 'Edit', EDIT, [
    { type: 'ui.reviewed', requestId: 'p-583', after: 'LEVEL = 4\nLIMIT = 100\n' }, SETTLED('allowOnce'), RESULT,
  ], { diff });
  assert.equal(callOf(asked).reviewed, undefined, 'a call is not marked before');
  assert.equal(callOf(reviewed).reviewed, true, 'ui.reviewed marks the call');
  assert.ok(callOf(reviewed).change && callOf(reviewed).change.rows.some((r) => r.k === '+' && /LEVEL = 4/.test(r.t || r.text || JSON.stringify(r))), 'with the change the diff kept');
  assert.deepEqual(drawn({}, [asked, reviewed, settled, done]), [false, false, false, false], 'not shown before its result');
  const request = reviewed.items.find((it) => it.kind === 'permission');
  assert.equal(request.reviewed, undefined, 'the request item is as it was');
});

test('the page widens freed with it where it reads the card, once, so the count, the opening once and the caret follow', () => {
  const caseAt = PAGE.indexOf("case 'tool': {");
  const cardAt = PAGE.indexOf('const card = HR ? HR.cardOf(item, nodes, foldedAsks) : null;', caseAt);
  const freedAt = PAGE.indexOf('const freed = !!HR && (HR.freed(item, card) || HR.answered(item, entry, card));', caseAt);
  assert.ok(caseAt > 0 && cardAt > caseAt && freedAt > cardAt, "in a call's part of fill, after the card is read");
  assert.equal(PAGE.split('HR.answered(').length - 1, 1, 'read in one place');
  const next = PAGE.indexOf("case 'subagent':", freedAt);
  const uses = ['else if ((freed || unasked) && change) changeLabel(entry.state, change);',
    'if (freed && change && !entry.shownOnce) { entry.shownOnce = true; if (!(own && own.planFile)) setOpen(entry, true); }',
    "lines: !!lines, freed: freed || unasked, change }), entry.open);"];
  for (const u of uses) {
    const at = PAGE.indexOf(u, freedAt);
    assert.ok(at > freedAt && (next < 0 || at < next), `freed is used as before: ${u.slice(0, 40)}`);
  }
  const resultOpen = PAGE.indexOf("if (change && !entry.shownOnce && item.state !== 'running') { entry.shownOnce = true; if (!(own && own.planFile)) setOpen(entry, true); }", freedAt);
  assert.ok(resultOpen > freedAt, 'a row the user shut while freed stays shut once its result comes: both open it once only');
});
