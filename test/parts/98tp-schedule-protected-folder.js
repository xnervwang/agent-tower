// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A scheduled task whose folder is one macOS asks the user about before a program may use it: Documents, Desktop,
 * Downloads, iCloud Drive (src/schedules/protected-folder.js). From a conversation host the LaunchAgent started, macOS
 * asks as the agent's program starts there, and with nobody at the screen the agent's own wait for its program runs
 * out. One case for each rule:
 *   - the form's Run while VS Code is closed box and the reason under it, for a folder anywhere;
 *   - a run whose agent's program did not start ends failed, turn-failed, with what the agent said;
 *   - which folders are those: the four places and what is under them, on macOS only, compared without regard to case
 *     or to how an accented letter is composed, and no other;
 *   - what the form says for such a folder (words.js protectedText), and what the reason protected-folder says;
 *   - the form says it under the box while the box is on, for a conversation or a new conversation's folder there, on
 *     macOS, and not for an agent whose tasks run only while VS Code is open; the page follows the box and the choice;
 *   - a run on macOS with no window, in such a folder, whose agent's program did not start after a long wait, or that
 *     macOS refused the folder at once (EPERM), is failed, protected-folder, its real path counting too; a program not
 *     there, a window open, another system, another folder or another kind of error stay turn-failed.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const form = require(path.join(root, 'src', 'scheduled-tasks', 'form.js'));
  const dispatchOf = require(path.join(root, 'src', 'agent-host', 'schedule-dispatch.js'));
  const ID = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const HOME = '/Users/someone';

  /* ── The form ── */
  const choice = (cwd) => ({ key: `claude\n${ID}`, sourceId: 'claude', sessionId: ID, engine: 'claude', title: 'Triage', cwd, agent: 'Claude Code', here: true });
  const page = (cwd, more = {}) => {
    const start = form.startOf(null, { readerZone: 'UTC', front: `claude\n${ID}`, now: Date.parse('2026-12-01T00:00:00Z') });
    return form.formHtml({ title: 'New Scheduled Task', editing: false, start, choices: [choice(cwd)], missing: null, zones: ['UTC'], preview: null, error: '', newOn: false, folders: [], ...more });
  };
  {
    const html = page(`${HOME}/work/project`);
    eq([html.includes('<input type="checkbox" name="whenClosed" checked>'), html.includes('The background process runs the task also while no VS Code window is open.'),
      /<p class="hint why" id="closed-why" hidden><\/p>/.test(html)], [true, true, true],
    'the form: Run while VS Code is closed is on, with what it does under it, and no reason it cannot be');
  }

  /* ── A run whose agent's program did not start ── */
  /* The module API of a host with `windows` windows; its deliver() is answered by a turn that ends as `end` says, after
     the clock moved on `tookMs`. */
  function fakeApi({ windows = 0, cwd = `${HOME}/work/project`, end, tookMs = 0, clock }) {
    const key = `claude:${ID}`;
    const listeners = new Set();
    let open = false;
    const emit = (ev) => { for (const fn of [...listeners]) fn({ key, ev }); };
    return {
      key,
      api: {
        windows: () => windows,
        record: (k) => (open && k === key ? { key, id: ID, engine: 'claude', cwd, status: 'idle', permission: null } : null),
        open: async () => { open = true; },
        onEvent: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
        deliver: async () => {
          setImmediate(() => { clock.t += tookMs; emit({ type: 'turnStart' }); emit(Object.assign({ type: 'turnEnd' }, end)); });
          return { outcome: 'submitted' };
        },
      },
    };
  }
  const taskOf = (cwd) => ({ id: 'aaaaaaaaaaa1', name: 'Morning triage', revision: 1, target: { kind: 'conversation', key: `claude:${ID}`, engine: 'claude', sessionId: ID, cwd },
    permission: { recorded: '' }, trust: null });
  const runIn = async (cwd, { end, tookMs = 61000, windows = 0, opts = {} }) => {
    const clock = { t: Date.parse('2026-12-01T09:00:00Z') };
    const f = fakeApi({ windows, cwd, end, tookMs, clock });
    const dispatch = dispatchOf.create({ api: f.api, settleMs: 0, pollMs: 10, now: () => clock.t, trustOf: () => ({ state: 'trusted' }), archived: () => false,
      closedTemporary: () => false, realpath: (p) => p, ...opts });
    return dispatch(taskOf(cwd), { prompt: 'Look at the queue.' });
  };
  const TIMED_OUT = { reason: 'error', error: { kind: 'notStarted', message: 'Claude Code did not answer the initialize request in time.' } };
  {
    const r = await runIn(`${HOME}/work/project`, { end: TIMED_OUT });
    eq([r.outcome, r.reason], ['failed', 'turn-failed: Claude Code did not answer the initialize request in time.'],
      'a run whose agent\'s program did not answer in time ends failed, turn-failed, with what the agent said');
  }

  /* ── Which folders macOS asks about ── */
  const { placeOf } = require(path.join(root, 'src', 'schedules', 'protected-folder.js'));
  const mac = { platform: 'darwin', home: HOME };
  eq([`${HOME}/Documents`, `${HOME}/Documents/work/project`, `${HOME}/Desktop/notes`, `${HOME}/Downloads/x`, `${HOME}/Library/Mobile Documents/com~apple~CloudDocs/plans`]
    .map((f) => (placeOf(f, mac) || {}).where),
  ['your Documents folder', 'your Documents folder', 'your Desktop folder', 'your Downloads folder', 'iCloud Drive'],
  'on macOS: Documents, Desktop and Downloads in the home folder and iCloud Drive (~/Library/Mobile Documents), and every folder under one');
  eq([placeOf(`${HOME}/documents/project`, mac), placeOf(`${HOME}/DOWNLOADS`, mac), placeOf(`/Users/Ren\u0065\u0301/Documents/p`, { platform: 'darwin', home: '/Users/Ren\u00e9' })].map((p) => (p || {}).id),
    ['documents', 'downloads', 'documents'], 'compared as macOS compares names by default: without regard to case, or to how an accented letter is composed');
  eq([placeOf(`${HOME}/work/Documents`, mac), placeOf(`${HOME}/DocumentsOld/p`, mac), placeOf(`${HOME}/Library/Mobile`, mac), placeOf('Documents/p', mac), placeOf(`${HOME}/Documents/p`, { platform: 'linux', home: HOME }),
    placeOf(`${HOME}/Documents/p`, { platform: 'win32', home: HOME }), placeOf(`${HOME}/Documents/p`, { platform: 'darwin', home: '' })],
  [null, null, null, null, null, null, null], 'not a folder of that name elsewhere, nor one whose name only begins so, nor a relative one, nor any on Linux or Windows, nor with no home known');

  /* ── What the form and the reasons say ── */
  const words = require(path.join(root, 'src', 'scheduled-tasks', 'words.js'));
  const SAYS = 'When this task runs while VS Code is closed, macOS can ask whether the program the background process runs with, such as node, may access files in your Documents folder. '
    + 'Choose Allow then, or that run fails.';
  eq([words.protectedText(`${HOME}/Documents/work/project`, mac), words.protectedText(`${HOME}/work/project`, mac), words.protectedText(`${HOME}/Documents/p`, { platform: 'linux', home: HOME })],
    [SAYS, '', ''], 'the form\'s sentence for such a folder names the place and the program, and says the run needs Allow; none for another folder, or on another system');
  eq(words.reasonText('protected-folder: /Users/someone/Documents/p is in your Documents folder; Claude Code did not answer the initialize request in time.'),
    'macOS may be waiting for you to allow access to its folder, or access to it was not allowed (/Users/someone/Documents/p is in your Documents folder; Claude Code did not answer the initialize request in time.)',
    'the reason protected-folder says macOS may be waiting for an Allow, or was told no, with where the folder is and what the agent said');

  {
    const fencedP = (html) => { const m = /<p class="hint why" id="protected-why"( hidden)?>([^<]*)<\/p>/.exec(html); return m ? [!m[1], m[2]] : null; };
    const said = SAYS.replace(/'/g, '&#39;');
    const doc = page(`${HOME}/Documents/work/project`, mac);
    eq([fencedP(doc), doc.includes(`data-protected-why="${said}"`)], [[true, said], true],
      'on macOS, the box on, a conversation in Documents: the form says under the box that macOS can ask and that the run needs Allow, and the conversation\'s option carries it');
    eq([fencedP(page(`${HOME}/work/project`, mac)), fencedP(page(`${HOME}/Documents/work/project`, { platform: 'linux', home: HOME })),
      page(`${HOME}/Documents/work/project`, { platform: 'linux', home: HOME }).includes('data-protected-why')],
    [[false, ''], [false, ''], false], 'nothing for a folder elsewhere, nor on another system');
    const off = form.formHtml({ title: 'Edit', editing: true, start: Object.assign(form.startOf({ whenClosed: false, target: { sourceId: 'claude', sessionId: ID } }, { readerZone: 'UTC' }), { target: `claude\n${ID}` }),
      choices: [choice(`${HOME}/Documents/p`)], missing: null, zones: ['UTC'], preview: null, error: '', newOn: false, folders: [], ...mac });
    eq(fencedP(off), [false, ''], 'nor with the box off: the task does not run while VS Code is closed');
    const agy = form.formHtml({ title: 'New', editing: false, start: Object.assign(form.startOf(null, { readerZone: 'UTC' }), { target: `antigravity\n${ID}` }),
      choices: [Object.assign(choice(`${HOME}/Documents/p`), { key: `antigravity\n${ID}`, engine: 'antigravity' })], missing: null, zones: ['UTC'], preview: null, error: '', newOn: false, folders: [], ...mac });
    eq(fencedP(agy), [false, ''], 'nor for an agent whose tasks run only while VS Code is open');
    const fresh = form.formHtml({ title: 'New', editing: false, start: Object.assign(form.startOf(null, { readerZone: 'UTC', folder: `${HOME}/Desktop/site` }), { target: form.NEW }),
      choices: [], missing: null, zones: ['UTC'], preview: null, error: '', newOn: true, folders: [{ path: `${HOME}/Desktop/site`, here: true }, { path: `${HOME}/work/other`, here: false }], ...mac });
    eq([fencedP(fresh), (fresh.match(/data-protected-why=/g) || []).length],
      [[true, SAYS.replace('your Documents folder', 'your Desktop folder').replace(/'/g, '&#39;')], 1],
      'a task that starts a new conversation in a folder on the Desktop says so too, and only that folder\'s option carries it');
  }

  {
    /* The page: the sentence follows the box and the choice. */
    const script = form.formShell('<form id="form"></form>', 'n0nce', 'x').match(/<script nonce="n0nce">([\s\S]*?)<\/script>/)[1];
    const on = {};
    const options = [{ value: `claude\n${ID}`, dataset: {} }, { value: `claude\nother`, dataset: { protectedWhy: SAYS } }, { value: 'new', dataset: {} }];
    const target = { name: 'target', type: 'select-one', value: options[0].value, options, selectedIndex: 0, addEventListener: (k, fn) => { on[`t:${k}`] = fn; } };
    const folderOptions = [{ value: `${HOME}/work`, dataset: {} }, { value: `${HOME}/Downloads/x`, dataset: { protectedWhy: 'downloads' } }];
    const folder = { name: 'folder', type: 'select-one', value: folderOptions[0].value, options: folderOptions, selectedIndex: 0 };
    const closed = { name: 'whenClosed', type: 'checkbox', value: 'on', checked: true, disabled: false };
    const elements = [target, folder, closed, { name: 'preset', type: 'select-one', value: 'daily' }];
    Object.assign(elements, { target, folder, whenClosed: closed, preset: elements[3] });
    const theForm = { elements, dataset: {}, addEventListener: (k, fn) => { on[`f:${k}`] = fn; } };
    const why = { textContent: '', hidden: true };
    const nodes = { form: theForm, save: {}, cancel: { addEventListener() {} }, reopen: { addEventListener() {} }, preview: {}, error: {}, 'closed-why': { textContent: '', hidden: true }, 'protected-why': why };
    new Function('acquireVsCodeApi', 'document', 'window', 'Intl', script)(() => ({ postMessage() {} }), { getElementById: (id) => nodes[id] }, { addEventListener: (k, fn) => { on[`w:${k}`] = fn; } },
      { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: 'UTC' }) }) });
    const step = () => { if (on['t:change']) on['t:change'](); on['f:change'](); return [why.hidden, why.textContent]; };
    const seen = [];
    target.selectedIndex = 1; target.value = options[1].value; seen.push(step());
    closed.checked = false; seen.push(step());
    closed.checked = true; target.selectedIndex = 2; target.value = 'new'; seen.push(step());
    folder.selectedIndex = 1; folder.value = folderOptions[1].value; seen.push(step());
    target.selectedIndex = 0; target.value = options[0].value; seen.push(step());
    eq(seen, [[false, SAYS], [true, ''], [true, ''], [false, 'downloads'], [true, '']],
      'the page shows the sentence for the conversation chosen while the box is on, hides it with the box off, and for a new conversation follows the folder chosen');
  }

  /* ── The run ── */
  const DOC = `${HOME}/Documents/work/project`;
  const darwin = { platform: 'darwin', home: HOME };
  {
    const r = await runIn(DOC, { end: TIMED_OUT, opts: darwin });
    eq([r.outcome, r.reason], ['failed', `protected-folder: ${DOC} is in your Documents folder; Claude Code did not answer the initialize request in time.`],
      'on macOS, with no window, a task in Documents whose agent\'s program did not start for a minute is failed, protected-folder, saying where the folder is and what the agent said');
  }
  {
    const refused = { reason: 'error', error: { kind: 'notStarted', message: 'Claude Code could not be started: spawn /bin/sh EPERM' } };
    const r = await runIn(DOC, { end: refused, tookMs: 200, opts: darwin });
    eq(String(r.reason).split(':')[0], 'protected-folder', 'and so is one whose program macOS refused the folder at once (EPERM), as after Don\'t Allow');
    /* The end of a program's crash, as a program refused its folder at start prints it: no sentence a reader can follow. */
    const tail = { reason: 'error', error: { kind: 'notStarted', message: "code: 'EPERM',\n  syscall: 'uv_cwd'\n}\n\nNode.js v22.24.0" } };
    const t = await runIn(DOC, { end: tail, tookMs: 21000, opts: darwin });
    eq(t.reason, `protected-folder: ${DOC} is in your Documents folder; macOS did not let the agent's program use the folder (EPERM)`,
      'refused, the reason says so in a sentence of its own rather than quoting the end of what the program printed');
  }
  {
    const missing = { reason: 'error', error: { kind: 'notStarted', message: 'Claude Code could not be started: spawn claude ENOENT' } };
    const r = await runIn(DOC, { end: missing, tookMs: 200, opts: darwin });
    eq(String(r.reason).split(':')[0], 'turn-failed', 'a program that failed to start at once for another reason (not there) is turn-failed: nothing waited for a prompt');
  }
  {
    const r = await runIn(DOC, { end: TIMED_OUT, windows: 1, opts: darwin });
    eq(String(r.reason).split(':')[0], 'turn-failed', 'with a VS Code window open it is turn-failed: the user is there to see what macOS asks');
  }
  {
    const r = await runIn(DOC, { end: TIMED_OUT, opts: { platform: 'linux', home: HOME } });
    eq(String(r.reason).split(':')[0], 'turn-failed', 'on another system it is turn-failed');
  }
  {
    const r = await runIn(`${HOME}/work/project`, { end: TIMED_OUT, opts: darwin });
    eq(String(r.reason).split(':')[0], 'turn-failed', 'for a folder macOS does not ask about it is turn-failed');
  }
  {
    const auth = { reason: 'error', error: { kind: 'auth', message: 'Not logged in.' } };
    const r = await runIn(DOC, { end: auth, opts: darwin });
    eq(String(r.reason).split(':')[0], 'turn-failed', 'a turn that ended in another kind of error, its program having started, is turn-failed');
  }
  {
    const link = `${HOME}/work/linked`;
    const r = await runIn(link, { end: TIMED_OUT, opts: Object.assign({}, darwin, { realpath: (p) => (p === link ? `${HOME}/Desktop/real` : p) }) });
    eq(r.reason, `protected-folder: ${link} is in your Desktop folder; Claude Code did not answer the initialize request in time.`,
      'a folder whose real path is on the Desktop, as through a link, is taken by its real path');
  }
};
