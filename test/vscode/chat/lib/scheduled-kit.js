// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Scheduled tasks steps of test/vscode/chat/run.js share (lib/scheduled-view.js, scheduled-form.js,
 * scheduled-run.js, scheduled-host.js, scheduled-approve.js, scheduled-entry.js, scheduled-summary.js, and the steps of
 * the tasks that run a command, scheduled-command-*.js). Each step opens a
 * window of its own (run.js ownWindow) on a home of its own, whose conversation host keeps the step's tasks under
 * <home>/.agent-tower/schedules (src/schedules/store.js), with OpenCode on the run's fake backend.
 *
 *   windowFor(t, name, opts)   that window's profile: { start(), logs(), home, base, env, user, folder }; the system's
 *                              entry that would start the host with VS Code closed goes to a stand-in crontab in a file
 *                              of the run's root (src/agent-host/autostart.js TABLE_FILE), unless opts.realEntry; its
 *                              user settings have agentTower.chat.scheduledTasks on, then opts.settings over that, where
 *                              a key given as undefined is left out, as for a user who never set it
 *   kit(w, t, prof)            the helpers bound to window `w` (its handles, as start() gives them) of profile `prof`
 *                              (windowFor) and the step's context `t` with the step's `name`; below
 *   quit(w, until)             VS Code of window `w` quit as the user quits it, for a step whose conversation host is to
 *                              go on with no window: true once its process has ended; only the DevTools connection is
 *                              closed after. w.close() is not that: on Windows it ends VS Code's whole process tree
 *                              (lib/window.js stop), the host the extension started included.
 *   storeOf(base)              the files the host keeps: read them, and put a task there as a model's request would
 *                              leave it (put()), which only a model's tools make otherwise
 *   blockHost(base)            no window starts a conversation host for `base` until release(): below
 *   problems(spec)             run in a page: what looks rough in it, as lines (cut words, things that overlap or reach
 *                              past the page's edge); `spec` { cut, inside, apart }, lists of selectors
 *
 * kit(w, t, prof) gives, with `w`'s call() and page:
 *   setting(key, value), exec(command, ...args)   as lib/window.js helpers()
 *   panelTabs()        the labels of the bottom panel's tabs, with the Conversations tab in front; hasTab() whether
 *                      the Scheduled tasks tab, the container the view is alone in (CONTAINER, package.json
 *                      views.agentTowerScheduledTasks), is one: VS Code draws no header for a container's only view
 *   panes()            the titles of the views the Conversations container shows in the bottom panel, in order
 *   sidePanes()        the same for the Agent Tower - Conversations container in the side bar, the session list's
 *   toastsAway()       hides VS Code's notification toasts, kept in its list of notifications, for a picture of the
 *                      view: they show over the bottom right of the window, where the view is in the bottom panel
 *   palette(words)     the commands the command palette lists for `words`
 *   view()             shows the Scheduled tasks view (Show Scheduled Tasks) and finds its page's frame
 *   read(f)            what the view's page in frame `f` shows (readView below); until(f, test, ms) waits for a read
 *                      that passes `test`
 *   hostReady(ms)      the view's frame once it has read the list from the conversation host (no box over the list
 *                      says the host does not answer), null when that does not come: what the form offers, such as
 *                      Type, follows that list
 *   again(f)           has the view read the list again, by hiding it (the bottom panel closed) and showing it again;
 *                      its new frame
 *   act(f, id, act)    the button `act` of task `id`, the pointer over its row first, as a user reaches it
 *   tip(f, id, act)    the pointer rested on that button, greyed out too, and the hover text the page draws for it
 *                      ({ text, inside, off }: its words, whether its box is inside the view, and whether it leaves
 *                      the button uncovered), null when none shows
 *   closedToggle(f)    clicks the top row's toggle button Run While Closed
 *   panelWidth(want)   the bottom panel moved to the right of the editor and dragged by its edge to about `want` pixels
 *                      wide, for a narrow view; its width. panelBottom() puts it back at the bottom
 *   toggle(f, id)      the task's arrow
 *   conversation()     a new OpenCode conversation with a turn of its own, listed in the session list, in a tab
 *   form(title)        the frame of the form's page titled `title`; fill(f, fields), readForm(f), save(f, label), and
 *                      saveAsked(f, label), which answers the confirmation of a task whose new conversations run every
 *                      tool without asking
 *   makeTask(fields)   a task made through New Scheduled Task's form, its definition as the host wrote it
 *   notices(), allNotices(), notice(part, ms), pressNotice(part, label)   VS Code's notifications, shown or in its list
 *   dialog(), pressDialog(label)                            a modal dialog of VS Code's
 *   tabs()             the labels of the editor area's tabs
 */
const fs = require('fs');
const path = require('path');
const oc = require('./opencode-turns');
const sessionList = require('./session-list');
const { helpers } = require('./window');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const VIEW = 'agentTower.scheduledTasks';
const COMMANDS = Object.freeze(['agentTower.newScheduledTask', 'agentTower.showScheduledTasks', 'agentTower.pauseAllScheduledTasks']);
const TITLES = Object.freeze(['Agent Tower: New Scheduled Task', 'Agent Tower: Show Scheduled Tasks', 'Agent Tower: Pause All Scheduled Tasks']);
const SIDEBAR = '#workbench\\.parts\\.sidebar';
const PANEL = '#workbench\\.parts\\.panel';
/* The container of the bottom panel's Scheduled tasks tab, which holds the view alone. */
const CONTAINER = 'agentTowerScheduledTasks';
const EDITOR = '#workbench\\.parts\\.editor';
const NOTICES = '.notifications-toasts';
/* The activity bar, for a picture of the count on Agent Tower's entry there. */
const ACTIVITYBAR = '#workbench\\.parts\\.activitybar';
/* The view's page and the form's, told apart from the chat pages and the session list by what only they have. */
const VIEW_PAGE = '#body > .top button[data-act="pauseAll"]';
/* What a rough look is in the view's page and in the form's (problems()). */
const VIEW_LOOK = Object.freeze({
  cut: ['#body > .top button', '.banner button', 'li.task .num', 'li.task .name', '.ghead .gname', '.decide button'],
  inside: ['#body > .top button', '.banner', 'li.task', '.next', '.freq', '.last', '.status', '.removal', '.why', '.decide button', '.runs li'],
  apart: ['#body > .top', '.l1', '.l2', '.l3', '.decide', '.group > ul', '.runs'],
});
const FORM_LOOK = Object.freeze({
  cut: ['h1', '.field > label', 'button', '.check span'],
  inside: ['h1', 'input', 'select', 'textarea', 'button', '.preview li', '.hint'],
  apart: ['.field', '.when', '.buttons', '.preview ol'],
});
/* The confirmation Create asks for a task whose new conversations run every tool without asking
   (src/scheduled-tasks/window.js confirmUnasked), as OpenCode's do while agentTower.chat.opencode.askPermissions is off,
   as it is by default: its words, as dialog() reads them, and the button that makes the task. */
const UNASKED = Object.freeze({ message: /^".+" runs its conversations without asking$/, detail: /^Its new conversations run every tool without asking: /, button: 'Create Anyway' });
/* The same for a command whose result wakes a conversation that runs every tool without asking, its button Create
   Anyway as for any task Create makes (Save Anyway is a change's). */
const WAKE_UNASKED = Object.freeze({ message: /^".+" wakes a conversation that runs without asking$/, detail: /^The conversation it wakes runs every tool without asking: /, button: 'Create Anyway' });
/* And for one whose result starts new conversations that do. */
const WAKE_NEW_UNASKED = Object.freeze({ message: /^".+" wakes new conversations that run without asking$/, detail: /^Its new conversations run every tool without asking: .*what the command prints goes to it/, button: 'Create Anyway' });

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* The profile of a step's window. Its system entry goes to a stand-in table, a file under the run's root, unless
   `realEntry`: then to this machine's own crontab, which src/agent-host/crontab.js real() writes only on a test machine
   (AGENT_TOWER_TEST_MACHINE=1) for a home that is not the account's. */
function windowFor(t, name, { realEntry = false, settings = {} } = {}) {
  const table = path.join(t.root, `crontab-${name}`);
  const own = { 'agentTower.chat.scheduledTasks': true, ...settings };
  for (const key of Object.keys(own)) if (own[key] === undefined) delete own[key];
  return Object.assign(t.ownWindow(name, { settings: own, env: { AGENT_TOWER_AUTOSTART_TABLE: realEntry ? '' : table } }), { table: realEntry ? '' : table });
}

/* VS Code's Quit command in window `w`, as the user quits it, and its process waited for (60 s); then the DevTools
   connection alone goes, as lib/host-detach.js leaves its window. */
async function quit(w, until) {
  await w.call('setTimeout(() => vscode.commands.executeCommand("workbench.action.quit"), 200); return true;').catch(() => {});
  const gone = await until(() => (w.proc.exitCode !== null || w.proc.signalCode !== null ? true : null), 60000, 500);
  try { await w.browser.close(); } catch (_) { /* gone */ }
  return !!gone;
}

/* The files of the conversation host's scheduled tasks under `base`. */
function storeOf(base) {
  const root = path.join(base, 'schedules');
  const tasks = path.join(root, 'tasks');
  const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
  const ids = () => { try { return fs.readdirSync(tasks).filter((n) => /^[0-9a-f]{12}\.json$/.test(n)).map((n) => n.slice(0, -5)); } catch (_) { return []; } };
  const s = {
    root,
    enabled: () => read(path.join(root, 'enabled.json')),
    ids,
    task: (id) => read(path.join(tasks, `${id}.json`)),
    state: (id) => read(path.join(tasks, `${id}.state.json`)),
    tasks: () => ids().map((id) => s.task(id)).filter(Boolean),
    named: (name) => s.tasks().find((x) => x.name === name) || null,
    /* The run records of task `id`, oldest first. */
    runs: (id) => {
      let names = [];
      try { names = fs.readdirSync(path.join(tasks, `${id}.runs`)); } catch (_) { return []; }
      return names.map((n) => /^(\d+)-(\d+)\.json$/.exec(n)).filter(Boolean).sort((a, b) => a[1] - b[1] || a[2] - b[2])
        .map((m) => read(path.join(tasks, `${id}.runs`, m[0]))).filter(Boolean);
    },
    /* Puts `task` there with its format and writer, and `state` beside it when given, as the host writes them (0700
       folders, 0600 files); for a task that only a model's request would make. */
    put(task, state) {
      const { formatOf, writerStamp } = require(path.join(ROOT, 'src', 'schedules', 'format.js'));
      for (const d of [base, root, tasks]) { fs.mkdirSync(d, { recursive: true, mode: 0o700 }); }
      /* In the format the host writes such a task's files in: 1 for one that sends a prompt, 2 for one that runs a command. */
      const write = (f, doc) => fs.writeFileSync(f, `${JSON.stringify({ ...doc, format: formatOf(task), writer: writerStamp() }, null, 1)}\n`, { mode: 0o600 });
      write(path.join(tasks, `${task.id}.json`), task);
      if (state) write(path.join(tasks, `${task.id}.state.json`), state);
    },
    /* Takes task `id`'s files away, for a step's end. */
    drop(id) {
      for (const f of [`${id}.json`, `${id}.state.json`]) { try { fs.rmSync(path.join(tasks, f), { force: true }); } catch (_) { /* not there */ } }
      for (const d of [`${id}.runs`, `${id}.running`]) { try { fs.rmSync(path.join(tasks, d), { recursive: true, force: true }); } catch (_) { /* not there */ } }
    },
  };
  return s;
}

/* Keeps any window from starting a conversation host for `base` (a step window's <home>/.agent-tower): a file where
   the folder of the host's copies goes (src/agent-host/dirs.js host), which install.js makes before it copies the
   host's scripts into it, so that each start of a host fails there and none runs. A window starts a host as soon as its
   session list first lists the conversations, which it does as the extension activates, so without this a step never
   sees a window with no host; the user's Stop Background Conversations is another state (stopped.js), with words of its
   own. Call it before the window starts. Gives { at, ok, why, release() }: `ok` false, with `why`, when something is at
   `at` already; release() takes the file away, so that the next request that needs a host starts one, and says whether
   nothing is left there. */
function blockHost(base) {
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const at = dirs(base).host;
  let ok = false, why = '';
  try {
    fs.mkdirSync(path.dirname(at), { recursive: true, mode: 0o700 });
    fs.writeFileSync(at, '', { flag: 'wx', mode: 0o600 });
    ok = true;
  } catch (e) { why = e.message; }
  const release = () => {
    if (ok) { try { if (fs.lstatSync(at).isFile()) fs.rmSync(at); } catch (_) { /* gone */ } }
    return !fs.existsSync(at);
  };
  return { at, ok, why, release };
}

/* In the view's page: what it shows. */
function readView() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const tone = (n) => (n ? ['ok', 'busy', 'warn', 'bad', 'none'].find((c) => n.classList.contains(c)) || '' : '');
  /* An element's hover text, which the page moves from its title to data-tip as it draws a body. */
  const tip = (n) => (n ? n.getAttribute('data-tip') || n.getAttribute('title') || '' : '');
  const buttons = (root, sel) => [...root.querySelectorAll(sel)].map((b) => ({ act: b.dataset.act || '', text: text(b), disabled: b.disabled, title: tip(b) }));
  const groups = [...document.querySelectorAll('#body .group')].map((g) => ({
    name: text(g.querySelector('.gname')), here: !!g.querySelector('.here'), count: text(g.querySelector('.count')), folder: tip(g.querySelector('.ghead')),
    rows: [...g.querySelectorAll('li.task')].map((r) => {
      const next = r.querySelector('.next'), last = r.querySelector('.last'), acts = r.querySelector('.acts');
      return {
        id: r.dataset.task || '', number: text(r.querySelector('.num')), numberFirst: !!r.querySelector('.l1 .num + .name'), name: text(r.querySelector('.name')), unseen: text(r.querySelector('.new')), attention: r.classList.contains('attention'),
        target: text(r.querySelector('.l2 .target')), link: !!r.querySelector('.l2 a.target'), next: text(next), nextTitle: tip(next),
        cmd: text(r.querySelector('.l2 .cmd .line')), cmdTitle: tip(r.querySelector('.l2 .cmd')), took: text(r.querySelector('.l3 .last + .sep + .took')),
        wakes: text(r.querySelector('.l2 .wakes')), wakeRow: text(r.querySelector('.wake-row')), wakeTone: tone(r.querySelector('.wake-row')),
        freq: text(r.querySelector('.freq')), freqTitle: tip(r.querySelector('.freq')),
        removal: text(r.querySelector('.removal')), removalTitle: tip(r.querySelector('.removal')),
        status: text(r.querySelector('.status')), statusTone: tone(r.querySelector('.status')), last: text(last), lastTone: tone(last),
        why: text(r.querySelector('.l3 .why')), ro: text(r.querySelector('.ro')), decide: buttons(r, '.decide button'), acts: buttons(r, '.acts button'),
        actsShown: !!acts && getComputedStyle(acts).visibility === 'visible', open: !!r.querySelector('.twist.open'),
        runs: [...r.querySelectorAll('.runs li.run')].map((x) => ({ what: text(x.querySelector('.what')), why: text(x.querySelector('.why')),
          summary: text(x.querySelector('.summary')), unseen: x.classList.contains('unseen'), took: text(x.querySelector('.took')), log: (x.querySelector('a.open-log') || {}).dataset ? x.querySelector('a.open-log').dataset.log : '',
          logGone: !!x.querySelector('.gone') && /The log was deleted/.test(text(x)), notes: [...x.querySelectorAll('.note')].map(text), mono: !!x.querySelector('.summary.mono'),
          wake: text(x.querySelector('.wake')), wakeTone: tone(x.querySelector('.wake')) })),
        noRuns: !!r.querySelector('.runs.none'),
      };
    }),
  }));
  /* The toggle button Run While Closed: whether it is pressed, which of its words, its icon and its check mark show, the
     icon (its codicon's name), whether the codicon font it is drawn in has loaded, whether it is on the line of the
     button before it, and how many lines the top row takes. */
  const tg = document.querySelector('#body > .top button.toggle');
  const showing = (n) => !!n && getComputedStyle(n).display !== 'none' && n.getClientRects().length > 0;
  const before = tg && tg.previousElementSibling;
  const lines = new Set([...document.querySelectorAll('#body > .top button')].map((x) => Math.round(x.getBoundingClientRect().top))).size;
  const toggle = tg ? { act: tg.dataset.act || '', pressed: tg.getAttribute('aria-pressed'), label: tg.getAttribute('aria-label') || '', title: tip(tg), disabled: tg.disabled,
    words: showing(tg.querySelector('.label')), icon: showing(tg.querySelector('.ico')), mark: showing(tg.querySelector('.mark')),
    iconName: ((tg.querySelector('.ico') || { className: '' }).className.match(/codicon-[a-z-]+/) || [''])[0],
    glyphs: [...document.fonts].some((x) => x.family.replace(/["']/g, '') === 'codicon' && x.status === 'loaded'),
    sameLine: !!before && Math.abs(tg.getBoundingClientRect().top - before.getBoundingClientRect().top) < 2, lines,
    width: Math.round(tg.getBoundingClientRect().width), view: document.documentElement.clientWidth } : null;
  return {
    banners: [...document.querySelectorAll('#body .banner')].map((b) => ({ tone: tone(b), text: text(b), buttons: buttons(b, 'button') })),
    /* The line right under the top row: a banner, or none. */
    under: (() => { const n = document.querySelector('#body > .top'); const x = n && n.nextElementSibling; return x && x.classList.contains('banner') ? text(x) : ''; })(),
    top: buttons(document, '#body > .top button'), toggle, groups, rows: groups.flatMap((g) => g.rows), empty: text(document.querySelector('#body .empty')),
    light: document.body.classList.contains('vscode-light'),
  };
}

/* In a page: what looks rough, one line each. `cut`: elements whose words do not fit their box; `inside`: elements that
   reach past the page's left or right edge; `apart`: containers two of whose shown children overlap. Hidden elements
   (no box, or visibility hidden) are left out. */
function problems(spec) {
  const out = [];
  const width = document.documentElement.clientWidth;
  const shown = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const said = (e) => `"${(e.textContent || e.value || e.tagName).replace(/\s+/g, ' ').trim().slice(0, 40)}"`;
  if (document.documentElement.scrollWidth > width + 1) out.push(`the page is ${document.documentElement.scrollWidth}px wide in a view ${width}px wide`);
  for (const sel of spec.cut || []) {
    for (const e of document.querySelectorAll(sel)) if (shown(e) && e.scrollWidth > e.clientWidth + 1) out.push(`${sel} ${said(e)} is cut: ${e.scrollWidth}px of words in ${e.clientWidth}px`);
  }
  for (const sel of spec.inside || []) {
    for (const e of document.querySelectorAll(sel)) {
      if (!shown(e)) continue;
      const b = e.getBoundingClientRect();
      if (b.left < -1 || b.right > width + 1) out.push(`${sel} ${said(e)} reaches past the page's edge (${Math.round(b.left)} to ${Math.round(b.right)} of ${width})`);
    }
  }
  for (const sel of spec.apart || []) {
    for (const box of document.querySelectorAll(sel)) {
      const kids = [...box.children].filter(shown).map((k) => [k, k.getBoundingClientRect()]).filter(([, b]) => b.width > 0 && b.height > 0);
      for (let i = 0; i < kids.length; i++) {
        for (let j = i + 1; j < kids.length; j++) {
          const [a, x] = kids[i], [c, y] = kids[j];
          const w = Math.min(x.right, y.right) - Math.max(x.left, y.left), h = Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top);
          if (w > 1 && h > 1) out.push(`in ${sel}, ${said(a)} and ${said(c)} overlap by ${Math.round(w)} by ${Math.round(h)}px`);
        }
      }
    }
  }
  return out;
}

function kit(w, t, prof) {
  const { page, call } = w;
  const { until, sleep, check } = t;
  const { setting, exec } = helpers(call);
  const k = { setting, exec, page, call };

  /* Each container is shown by its first view's focus command, which only ever shows it: the container's own command
     (workbench.view.extension.<id>) hides a panel container already in front, so a second read in a row saw nothing. */
  const headers = async (focus, part) => {
    await exec(focus);
    await sleep(400);
    return page.evaluate((s) => [...document.querySelectorAll(`${s} .pane-header`)].filter((h) => h.offsetParent)
      .map((h) => (h.querySelector('.title') || h).textContent.replace(/\s+/g, ' ').trim()), part).catch(() => []);
  };
  k.panes = () => headers('agentTower.conversations.focus', PANEL);
  k.sidePanes = () => headers('agentTower.sessions.focus', SIDEBAR);
  /* As test/vscode/ui.js reads them: a tab's label, or its aria-label, which can add a key or a badge after it. */
  k.panelTabs = async () => {
    await exec('agentTower.conversations.focus');
    await sleep(400);
    return page.evaluate(() => [...document.querySelectorAll('.part.panel .composite-bar .action-label')]
      .map((a) => (a.getAttribute('aria-label') || a.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean)).catch(() => []);
  };
  k.hasTab = async () => (await k.panelTabs()).some((x) => /^scheduled tasks\b/i.test(x));
  k.toastsAway = async () => { await exec('notifications.hideToasts').catch(() => {}); await sleep(300); };

  /* The command palette's rows for `words`, then closed. */
  k.palette = async (words) => {
    await exec('workbench.action.showCommands');
    if (!await page.waitForSelector('.quick-input-widget input', { state: 'visible', timeout: 10000 }).then(() => true, () => false)) return null;
    await page.fill('.quick-input-widget input', `>${words}`);
    let last = null, same = 0;
    const rows = await until(async () => {
      const now = await page.evaluate(() => [...document.querySelectorAll('.quick-input-widget .quick-input-list .monaco-list-row')]
        .map((r) => ((r.querySelector('.label-name') || r).textContent || '').replace(/\s+/g, ' ').trim())).catch(() => null);
      if (!now) return null;
      same = JSON.stringify(now) === JSON.stringify(last) ? same + 1 : 0;
      last = now;
      return same >= 2 ? now : null;
    }, 8000, 300);
    await page.keyboard.press('Escape');
    return rows || last || [];
  };
  k.listed = (rows) => TITLES.filter((x) => (rows || []).some((r) => r === x || r.startsWith(`${x} `) || r.includes(x)));

  /* The view's page: its frame, found on screen. */
  k.frame = (ms = 30000) => until(async () => {
    for (const f of page.frames()) {
      try { if (await f.$(VIEW_PAGE)) return f; } catch (_) { /* detached */ }
    }
    return null;
  }, ms, 250);
  k.view = async () => {
    await exec('agentTower.showScheduledTasks');
    await sleep(300);
    return k.frame();
  };
  k.read = (f) => f.evaluate(readView).catch(() => null);
  k.hostReady = async (ms = 60000) => {
    const f = await k.view();
    return f && await k.until(f, (r) => !r.banners.length && (r.rows.length > 0 || /^No scheduled tasks yet\./.test(r.empty)), ms) ? f : null;
  };
  k.until = (f, test, ms = 30000) => until(async () => { const r = await k.read(f); return r && test(r) ? r : null; }, ms, 300);
  k.row = (r, id) => (r ? r.rows.find((x) => x.id === id) : null) || null;
  /* The view is hidden with the bottom panel it is in. */
  k.again = async () => {
    await exec('workbench.action.closePanel');
    await sleep(500);
    return k.view();
  };
  k.look = (f, spec = VIEW_LOOK) => f.evaluate(problems, spec).catch((e) => [`the page could not be read: ${e.message}`]);
  k.act = async (f, id, act) => {
    const row = f.locator(`li.task[data-task="${id}"]`).first();
    await row.hover({ timeout: 5000 }).catch(() => {});
    const b = row.locator(`button[data-act="${act}"]`).first();
    const ok = await b.click({ timeout: 5000 }).then(() => true, () => false);
    if (!ok) await f.evaluate(([i, a]) => { const x = document.querySelector(`li.task[data-task="${i}"] button[data-act="${a}"]`); if (x) x.click(); }, [id, act]).catch(() => {});
  };
  k.closedToggle = async (f) => {
    const ok = await f.locator('#body > .top button.toggle').first().click({ timeout: 5000 }).then(() => true, () => false);
    if (!ok) await f.evaluate(() => { const x = document.querySelector('#body > .top button.toggle'); if (x) x.click(); }).catch(() => {});
  };
  k.panelWidth = async (want) => {
    await exec('workbench.action.positionPanelRight');
    await sleep(800);
    const edge = await page.evaluate(() => {
      const p = document.getElementById('workbench.parts.panel').getBoundingClientRect();
      const s = [...document.querySelectorAll('.monaco-sash.vertical')].map((e) => e.getBoundingClientRect())
        .find((r) => r.height > 100 && Math.abs((r.left + r.right) / 2 - p.left) < 4);
      return s && { x: (s.left + s.right) / 2, y: p.top + p.height / 2, width: p.width };
    }).catch(() => null);
    if (!edge) return 0;
    await page.mouse.move(edge.x, edge.y);
    await page.mouse.down();
    await page.mouse.move(edge.x + (edge.width - want), edge.y, { steps: 10 });
    await page.mouse.up();
    await sleep(600);
    return page.evaluate(() => Math.round(document.getElementById('workbench.parts.panel').getBoundingClientRect().width)).catch(() => 0);
  };
  k.panelBottom = async () => { await exec('workbench.action.positionPanelBottom'); await sleep(800); };
  k.hovered = async (f, id) => {
    await f.locator(`li.task[data-task="${id}"] .name`).first().hover({ timeout: 5000 }).catch(() => {});
    await sleep(200);
    return k.row(await k.read(f), id);
  };
  k.toggle = (f, id) => f.locator(`button.twist[data-toggle="${id}"]`).first().click({ timeout: 5000 }).catch(() => f.evaluate((i) => {
    const x = document.querySelector(`button.twist[data-toggle="${i}"]`); if (x) x.click();
  }, id));
  /* The pointer is moved onto the button by its box: a greyed-out button takes no pointer events, which a hover of
     Playwright's waits for. */
  k.tip = async (f, id, act) => {
    await k.hovered(f, id);
    const box = await f.locator(`li.task[data-task="${id}"] button[data-act="${act}"]`).first().boundingBox().catch(() => null);
    if (!box) return null;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 }).catch(() => {});
    return until(() => f.evaluate(([i, a]) => {
      const tip = document.querySelector('[data-st-tip]'), b = document.querySelector(`li.task[data-task="${i}"] button[data-act="${a}"]`);
      if (!tip || !b) return null;
      const r = tip.getBoundingClientRect(), s = b.getBoundingClientRect();
      return { text: tip.textContent, inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, off: r.bottom <= s.top || r.top >= s.bottom };
    }, [id, act]).catch(() => null), 5000, 100);
  };
  /* Takes the pointer off the view, so that no row keeps its hover for a picture. */
  k.away = async () => { await page.mouse.move(5, 5).catch(() => {}); await sleep(200); };

  /* A new OpenCode conversation in a tab, with one turn, which the session list lists, so that the form offers it. */
  k.conversation = async (words = 'Ready.') => {
    const c = await oc.open({ page, call, check, until });
    if (!c) return null;
    await c.play([], words, 'Get ready for a scheduled task.');
    if (!check(!!await c.ended(words), `${t.name}: the conversation has a turn of its own, in the conversation host`)) return null;
    const h = sessionList.create({ page, call, until, sleep });
    const listed = (await h.show()) ? await h.wait((rows) => rows.some((r) => r.id === c.id), 30000) : null;
    check(!!listed, `${t.name}: the session list lists the conversation`, listed);
    return c;
  };

  k.tabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => x.label);').catch(() => []);
  k.form = (title, ms = 20000) => until(async () => {
    for (const f of page.frames()) {
      try { if (await f.evaluate((x) => { const h = document.querySelector('form#form > h1'); return !!h && h.textContent === x; }, title)) return f; } catch (_) { /* detached */ }
    }
    return null;
  }, ms, 250);
  k.fill = async (f, d) => {
    if (d.name !== undefined) await f.fill('#name', d.name);
    if (d.target) {
      const picked = await f.evaluate((id) => {
        const s = document.getElementById('target');
        const o = [...s.options].find((x) => x.value.endsWith(`\n${id}`));
        if (!o) return false;
        s.value = o.value;
        s.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }, d.target);
      check(picked, `${t.name}: the form offers the conversation`, d.target);
    }
    /* A task that runs a command: Type, then its command, folder and time limit. */
    if (d.kind) await f.check(`input[name=kind][value=${d.kind}]`);
    if (d.line !== undefined) await f.fill('#line', d.line);
    if (d.cwd !== undefined) await f.fill('#cwd', d.cwd);
    if (d.timeout !== undefined) await f.fill('#timeout', String(d.timeout));
    /* Whom its result wakes: the conversation of session id `wake`, or a new one each time ('new', 'new-temp') of agent
       `engine`, when, and the message before the result. */
    if (d.wake === 'new' || d.wake === 'new-temp') {
      await f.selectOption('#wake', d.wake);
      if (d.engine) await f.selectOption('#engine', d.engine).catch(() => {});
    } else if (d.wake) {
      const woke = await f.evaluate((id) => {
        const s = document.getElementById('wake');
        const o = [...s.options].find((x) => x.value.endsWith(`\n${id}`));
        if (!o) return false;
        s.value = o.value;
        s.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }, d.wake);
      check(woke, `${t.name}: Wake offers the conversation`, d.wake);
    }
    if (d.wakeWhen) await f.selectOption('#wakeWhen', d.wakeWhen);
    if (d.note !== undefined) await f.fill('#note', d.note);
    if (d.prompt !== undefined) await f.fill('#prompt', d.prompt);
    if (d.preset) await f.selectOption('#preset', d.preset);
    if (d.weekday !== undefined) await f.selectOption('select[name=weekday]', String(d.weekday));
    if (d.time) await f.fill('input[name=time]', d.time);
    if (d.minute !== undefined) await f.fill('input[name=minute]', String(d.minute));
    if (d.at) await f.fill('input[name=at]', d.at);
    if (d.cron) await f.fill('input[name=cron]', d.cron);
    if (d.tz) await f.fill('#tz', d.tz);
    if (d.catchUp !== undefined) await f.setChecked('input[name=catchUp]', d.catchUp);
    if (d.whenClosed !== undefined) await f.setChecked('input[name=whenClosed]', d.whenClosed);
    await sleep(500);
  };
  k.readForm = (f) => f.evaluate(() => {
    const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
    const p = document.getElementById('preview');
    const v = (id) => (document.getElementById(id) || {}).value;
    return {
      title: text(document.querySelector('form#form > h1')), labels: [...p.querySelectorAll('.label')].map(text),
      lists: [...p.querySelectorAll('ol')].map((o) => [...o.querySelectorAll('li')].map(text)), none: text(p.querySelector('.none')),
      error: text(document.getElementById('error')), name: v('name'), prompt: v('prompt'), preset: v('preset'), tz: v('tz'), target: v('target'),
      kind: (document.getElementById('form') || { dataset: {} }).dataset.kind || '', kinds: [...document.querySelectorAll('input[name=kind]')].map((x) => ({ value: x.value, checked: x.checked, disabled: x.disabled, title: (x.closest('label') || {}).title || '' })),
      line: v('line'), cwd: v('cwd'), timeout: v('timeout'), wake: [...document.querySelectorAll('#wake option')].map(text), wakeValue: v('wake'), wakeWhen: v('wakeWhen'), note: v('note'),
      wakeWhy: (() => { const x = document.getElementById('wake-why'); return x && !x.hidden ? text(x) : ''; })(),
      hints: [...document.querySelectorAll('.field.p-command .hint')].filter((x) => x.getClientRects().length).map(text),
      shown: [...document.querySelectorAll('.field')].filter((x) => x.getClientRects().length).map((x) => text(x.querySelector('label, .label'))),
      whenClosed: document.querySelector('input[name=whenClosed]').checked, catchUp: document.querySelector('input[name=catchUp]').checked,
      groups: [...document.querySelectorAll('#target optgroup')].map((g) => ({ label: g.label, options: [...g.querySelectorAll('option')].map((o) => text(o)) })),
      save: text(document.getElementById('save')),
    };
  }).catch(() => null);
  /* Presses Create or Save; true once the form's tab, `label`, has closed. */
  k.save = async (f, label) => {
    await f.click('#save');
    return !!await until(async () => (!(await k.tabs()).includes(label) ? true : null), 20000, 250);
  };
  /* Presses Create, and answers Create Anyway when VS Code asks to confirm that the task's new conversations run every
     tool without asking (UNASKED): { asked, closed }, `asked` that dialog as dialog() read it, null when none came, and
     `closed` whether the form's tab, `label`, closed. */
  k.saveAsked = async (f, label) => {
    await f.click('#save');
    let asked = null;
    const closed = !!await until(async () => {
      if (!(await k.tabs()).includes(label)) return true;
      const d = asked ? null : await k.dialog();
      if (d && d.buttons.includes(UNASKED.button)) { asked = d; await k.pressDialog(UNASKED.button); }
      return null;
    }, 30000, 250);
    return { asked, closed };
  };
  /* Presses Create, and answers Create Anyway when VS Code asks to confirm that the conversation a command wakes runs
     every tool without asking (WAKE_UNASKED, or WAKE_NEW_UNASKED for new ones): { asked, closed } as saveAsked() gives
     them. */
  k.saveWake = async (f, label) => {
    await f.click('#save');
    let asked = null;
    const closed = !!await until(async () => {
      if (!(await k.tabs()).includes(label)) return true;
      const d = asked ? null : await k.dialog();
      if (d && d.buttons.includes(WAKE_UNASKED.button)) { asked = d; await k.pressDialog(WAKE_UNASKED.button); }
      return null;
    }, 30000, 250);
    return { asked, closed };
  };
  k.makeTask = async (d) => {
    await exec('agentTower.newScheduledTask');
    const f = await k.form('New Scheduled Task');
    if (!check(!!f, `${t.name}: New Scheduled Task opens its form`, await k.tabs())) return null;
    await k.fill(f, d);
    const closed = await k.save(f, 'New Scheduled Task');
    const made = closed ? await until(() => storeOf(prof.base).named(d.name), 15000) : null;
    check(!!made, `${t.name}: Create makes the task "${d.name}" in the host's files`, closed ? null : await k.readForm(f));
    return made;
  };

  k.notices = () => page.evaluate(() => {
    const items = [...document.querySelectorAll('.notifications-toasts .notification-toast, .notifications-center .notification-list-item')].filter((e) => e.getClientRects().length);
    return items.map((e) => ({ text: ((e.querySelector('.notification-list-item-message') || e).textContent || '').replace(/\s+/g, ' ').trim(),
      buttons: [...e.querySelectorAll('.monaco-button')].map((b) => b.textContent.trim()).filter(Boolean), toast: !!e.closest('.notifications-toasts') }));
  }).catch(() => []);
  /* Every notification, the list of them opened for the read and closed again: a toast that went is still there. */
  k.allNotices = async () => {
    await exec('notifications.showList');
    await sleep(400);
    const all = await k.notices();
    await exec('notifications.hideList').catch(() => {});
    return all;
  };
  /* The notification whose words have `part`: on its toast, or, once its toast may have gone (VS Code hides one after a
     while), in the list. */
  k.notice = (part, ms = 30000) => {
    const from = Date.now();
    let looked = 0;
    return until(async () => {
      const shown = (await k.notices()).find((n) => n.text.includes(part));
      if (shown || Date.now() - from < 3000 || Date.now() - looked < 4000) return shown || null;
      looked = Date.now();
      return (await k.allNotices()).find((n) => n.text.includes(part)) || null;
    }, ms, 300);
  };
  /* Presses button `label` of the notification whose words have `part`: on its toast, or in the list of notifications
     when its toast went. */
  k.pressNotice = async (part, label) => {
    const re = new RegExp(`^${esc(label)}$`);
    const toast = page.locator('.notifications-toasts .notification-toast', { hasText: part }).locator('.monaco-button', { hasText: re }).first();
    if (await toast.isVisible().catch(() => false)) return toast.click({ timeout: 5000 }).then(() => true, () => false);
    await exec('notifications.showList');
    await sleep(500);
    const listed = page.locator('.notifications-center .notification-list-item', { hasText: part }).locator('.monaco-button', { hasText: re }).first();
    const ok = await listed.click({ timeout: 5000 }).then(() => true, () => false);
    await exec('notifications.hideList').catch(() => {});
    return ok;
  };
  k.dialog = () => page.evaluate(() => {
    const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent);
    if (!b) return null;
    const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
    return { message: text(b.querySelector('.dialog-message-text')), detail: (b.querySelector('.dialog-message-detail') || {}).innerText || '',
      buttons: [...b.querySelectorAll('.dialog-buttons .monaco-button')].map(text) };
  }).catch(() => null);
  k.pressDialog = (label) => page.locator('.monaco-dialog-box .dialog-buttons .monaco-button', { hasText: new RegExp(`^${esc(label)}$`) }).first().click({ timeout: 5000 }).then(() => true, () => false);
  return k;
}

module.exports = { windowFor, storeOf, blockHost, kit, quit, readView, problems, VIEW, COMMANDS, TITLES, SIDEBAR, PANEL, CONTAINER, EDITOR, NOTICES, ACTIVITYBAR, VIEW_PAGE, VIEW_LOOK, FORM_LOOK, UNASKED, WAKE_UNASKED, WAKE_NEW_UNASKED, ROOT };
