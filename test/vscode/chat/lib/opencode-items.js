// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How an OpenCode page draws each kind of item of a conversation, for test/vscode/chat/run.js, on the run's fake
 * backend (lib/opencode-turns.js), in turns made of engine events that this step plays itself. A conversation opened
 * again here is drawn from the events the fake backend kept, not from OpenCode's own history: how OpenCode's history
 * becomes events (chat/src/opencode/mapper.js replay, times.js) is held by chat/test/opencode/*.test.js. Three
 * conversations:
 *   your messages  a picture sent with a message is drawn as its thumbnail card, a selection as its file and lines, a
 *                  slash command the page knows starts with its name in the command font and one it does not know does
 *                  not; words a plugin gave only to the model (a <system-update> note, text for the assistant only)
 *                  draw nothing; what OpenCode gives back for a /review (the command's prompt) is a plain message, and
 *                  for a /compact only the compaction's line; a turn that failed is its error row; a call still running
 *                  when you stop the turn says Stopped and the turn ends with Interrupted; a command left in the
 *                  background keeps its ring; updates the engine does not map (a plan, a mode change, a patch, a step)
 *                  draw nothing, nor is there a line for OpenCode's own turn in a reply given back as part of the turn
 *                  before it; when a webview reload draws the page again, the slash command keeps its font, and when
 *                  the conversation is opened again, each of these is drawn as it was;
 *   calls          a call of a tool that has no row of its own on the page (list, webfetch, websearch, skill, todoread,
 *                  an MCP tool named server_tool, a tool it never heard of) is a row of the tool's name and what its
 *                  input is about, opening to its input and output, a long output opening in an editor; a finished call
 *                  says no count of its lines, only the summary its result carries; a result whose call never came is a
 *                  row named tool; a command that printed nothing shows No output and no box; a failed edit or write
 *                  shows Failed with its error over its change; a search names its pattern in the editor's font; a
 *                  subagent's call keeps running past its parent's turn while a call of the turn's own is Stopped; a
 *                  subagent of more than 60 steps says older steps are not shown, and one no call started is a card of
 *                  its own;
 *   requests       a request to read outside the folder or to use another tool asks "Allow <tool>?" with what it is
 *                  about; one still unanswered when the turn ended says so if it has no call of its own, and leaves its
 *                  call's row Stopped if it has one; a question you cancel says Dismissed; a message OpenCode never
 *                  accepted is taken out of the log and put back in the message box, its error unlabelled and with Show
 *                  logs under it, which opens the chat pages' log; the words of a turn the extension ended for OpenCode
 *                  are unlabelled too, with no Show logs; an error that comes with no turn is a plain
 *                  notice; a quiet reply hides with its calls and figures, and so do the figures of a turn that only
 *                  compacted; a compaction that failed or was cancelled says so; a model picked from the list draws no
 *                  line in the log; its name shows in the next turn's figures, which give a Bedrock model's name
 *                  without its region or claude- prefix and keep its whole id in their hover.
 * Each conversation's tab is closed at its end.
 */
const oc = require('./opencode-turns');
const { pickModel } = require('./window');

/* A 32 by 32 blue PNG, as OpenCode 2.4.1 gives one back (chat/test/opencode/fixtures/v2-attach-load.jsonl). */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAKklEQVR4nGOQC3hGU8QwasGoBaMWjFowasGoBaMWjFowasGoBaMWDBULAM8dUEyZyFCeAAAAAElFTkSuQmCC';
/* The first lines of the prompt OpenCode 2.4.1 runs for /review (packages/core/src/plugin/command/review.txt), which its
   history gives back as the message in place of the command. */
const REVIEW_PROMPT = 'You are a code reviewer. Your job is to review code changes and provide actionable feedback.\n\n---\n\nInput: the working tree';
const NOT_STARTED = 'OpenCode did not start: spawn opencode ENOENT';
const STUCK = 'OpenCode did not stop the turn within 10 seconds, so it was ended here. OpenCode restarts, and the conversation carries on with the next message.';
const OWN_LINE = 'started this turn on its own';
const SONNET = 'amazon-bedrock/us.anthropic.claude-sonnet-4-5';
const LONG = Array.from({ length: 100 }, (_, i) => `line ${i + 1} of the frobnicated notes`).join('\n');
const TWELVE = Array.from({ length: 12 }, (_, i) => `file-${i + 1}.js`).join('\n');
/* A subagent's steps, more than the page keeps (view-model.js CHILD_ENTRIES, 60). */
const STEPS = 62;

const user = (text, extra = {}) => ({ type: 'userMessage', text, ...extra });
const say = (delta, extra = {}) => ({ type: 'text', delta, ...extra });
const call = (id, name, input, extra = {}) => ({ type: 'toolCall', id, name, input, ...extra });
const result = (id, content, extra = {}) => ({ type: 'toolResult', id, content, isError: false, ...extra });
const failed = (id, content) => ({ type: 'toolResult', id, content, isError: true });

/* In the page: your messages, each with its words, whether it shows, the cards that went with it and the command its
   words start with, in the font the page draws it in beside the editor's font. */
function readUsers() {
  const shown = (e) => !!e && !e.closest('[hidden]') && e.getClientRects().length > 0;
  const words = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
  const probe = document.createElement('span');
  probe.style.fontFamily = 'var(--vscode-editor-font-family, monospace)';
  document.body.append(probe);
  const editorFont = getComputedStyle(probe).fontFamily;
  probe.remove();
  return [...document.querySelectorAll('#log .msg.user')].map((m) => {
    const cmd = m.querySelector('.bubble .sent-cmd');
    return {
      text: words(m.querySelector('.bubble')), shown: shown(m),
      cards: [...m.querySelectorAll('.att-card')].map((c) => {
        const img = c.querySelector('img.att-img');
        return { kind: [...c.classList].find((k) => k.startsWith('att-') && k !== 'att-card') || '', name: words(c.querySelector('.att-name')),
          type: words(c.querySelector('.att-type')), src: img ? String(img.getAttribute('src') || '') : '', zoomable: c.classList.contains('zoomable'),
          opens: c.classList.contains('opens'), path: c.dataset.path || '', line: c.dataset.line || '' };
      }),
      cmd: cmd ? { text: cmd.textContent, name: cmd.dataset.commandName || '', weight: getComputedStyle(cmd).fontWeight, font: getComputedStyle(cmd).fontFamily, editorFont } : null,
    };
  });
}

/* In the page: the call rows, each with its tool, its name, summary and state words as shown, whether it shows and is
   open, its input and output boxes, its change's box and which comes first, a search's pattern and folder in their
   fonts and marks, and its subagent's box. */
function readTools() {
  const shown = (e) => !!e && !e.closest('[hidden]') && e.getClientRects().length > 0;
  const words = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
  const probe = document.createElement('span');
  probe.style.fontFamily = 'var(--mono)';
  document.body.append(probe);
  const mono = getComputedStyle(probe).fontFamily;
  probe.remove();
  /* The text of `e`'s ::before or ::after content, with the CSS string decoded. */
  const mark = (e, where) => {
    const v = e ? getComputedStyle(e, where).content : '';
    if (!v || v === 'none' || v === 'normal') return '';
    try { return JSON.parse(v); } catch (_) { return v.replace(/^"|"$/g, ''); }
  };
  return [...document.querySelectorAll('#log .tool')].map((r) => {
    const body = r.querySelector(':scope > .tool-body');
    const inBox = r.querySelector('.tool-body .tool-in'), outBox = r.querySelector('.tool-body .tool-out'), diff = r.querySelector('.tool-body .tool-diff');
    const at = (n) => (n && body ? [...body.querySelectorAll('*')].indexOf(n) : -1);
    const pattern = r.querySelector('.tool-summary > .tool-pattern'), folder = r.querySelector('.tool-summary > .tool-folder');
    const child = r.querySelector('.child');
    return {
      cls: [...r.classList], tool: r.dataset.tool || '', name: words(r.querySelector(':scope > .tool-head .tool-name')),
      summary: words(r.querySelector(':scope > .tool-head .tool-summary')), state: words(r.querySelector(':scope > .tool-head .tool-state')),
      shown: shown(r), open: r.classList.contains('open'), webLink: !!r.querySelector('.tool-summary .web-link'),
      in: shown(inBox) ? words(inBox.querySelector('pre')).slice(0, 200) : null, out: shown(outBox) ? words(outBox.querySelector('pre')).slice(0, 200) : null,
      outOpenButton: shown(r.querySelector('.out-open')), diff: shown(diff) ? diff.querySelectorAll('.diff-line, tr, .cd-line, [data-k]').length || 1 : 0,
      outBeforeDiff: !!outBox && !!diff && at(outBox) >= 0 && at(outBox) < at(diff),
      pattern: pattern ? { text: pattern.textContent, font: getComputedStyle(pattern).fontFamily, mono, weight: getComputedStyle(pattern).fontWeight,
        before: mark(pattern, '::before'), after: mark(pattern, '::after'), folder: folder ? folder.textContent : '',
        folderBefore: mark(folder, '::before'), folderAfter: mark(folder, '::after') } : null,
      child: child ? { title: words(child.querySelector('.child-title')), endTitle: (child.querySelector('.child-end') || {}).title || '',
        state: words(child.querySelector('.child-state')), end: words(child.querySelector('.child-end-state')),
        label: words(child.querySelector('.child-label')), steps: words(child.querySelector('.child-steps > summary')),
        more: shown(child.querySelector('.child-list .child-more')) ? words(child.querySelector('.child-list .child-more')) : '',
        listed: child.querySelectorAll('.child-list > :not(.child-more)').length } : null,
    };
  });
}

/* In the page: the rows that are not messages or calls, as they show: notices (an error's head and rest apart), the
   Interrupted rows, compactions, requests and questions, the figures and the words of the log. */
function readRest() {
  const shown = (e) => !!e && !e.closest('[hidden]') && e.getClientRects().length > 0;
  const words = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
  const log = document.getElementById('log');
  return {
    notices: [...document.querySelectorAll('#log .notice')].map((n) => ({ cls: [...n.classList], text: words(n), shown: shown(n),
      head: words(n.querySelector('.error-head')), rest: words(n.querySelector('.error-rest')),
      ways: [...n.querySelectorAll('.error-ways > .error-way')].filter(shown).map(words) })),
    interrupted: [...document.querySelectorAll('#log .interrupted-row')].filter(shown).length,
    compactions: [...document.querySelectorAll('#log .compaction')].map((c) => ({ label: words(c.querySelector('.compaction-label')), shown: shown(c), cls: c.className })),
    requests: [...document.querySelectorAll('#log .permission')].map((p) => ({ cls: [...p.classList], shown: shown(p), label: words(p.querySelector('.perm-title .perm-label')),
      tool: words(p.querySelector('.perm-title .tool-name')), what: words(p.querySelector('.perm-what')), detail: shown(p.querySelector('.perm-detail')) ? words(p.querySelector('.perm-detail')) : '',
      result: words(p.querySelector('.perm-result')) })),
    questions: [...document.querySelectorAll('#log .question')].map((q) => ({ cls: [...q.classList], shown: shown(q), result: words(q.querySelector('.perm-result')) })),
    figures: [...document.querySelectorAll('#log .figures')].map((f) => ({ text: words(f), title: f.title || '', shown: shown(f),
      quietRow: !!f.closest('.figures-row.quiet') })),
    replies: [...document.querySelectorAll('#log .msg.reply')].map((r) => ({ text: words(r.querySelector(':scope > .md') || r), shown: shown(r), quiet: r.classList.contains('quiet') })),
    asides: [...document.querySelectorAll('#log .aside')].filter(shown).length,
    log: log ? log.textContent.replace(/\s+/g, ' ') : '',
    input: (document.getElementById('input') || {}).value || '',
    note: shown(document.getElementById('note')) ? document.getElementById('note').textContent : '',
    model: (document.getElementById('model') || { dataset: {} }).dataset.current || '',
    modelName: words(document.getElementById('model')),
    status: document.body.dataset.status || '',
  };
}

/* t: { page, call, check, shot, until, sleep } */
async function run(t) {
  const { check, until, sleep } = t;
  const shot = async (name, opts) => { await t.page.mouse.move(2, 450); await t.shot(name, opts); };
  const parts = [];
  const part = async (what, body) => {
    try { await body(); } catch (e) { check(false, `${what} ran to its end`, (e && e.stack) || String(e)); }
    parts.push(what);
  };
  /* The conversation open now, with what it reads and how it plays a turn. */
  const kit = (c) => {
    const figures = () => c.f.evaluate(() => document.querySelectorAll('#log .figures').length).catch(() => -1);
    const k = {
      users: () => c.f.evaluate(readUsers), tools: () => c.f.evaluate(readTools), rest: () => c.f.evaluate(readRest),
      userOf: async (words) => (await k.users()).filter((u) => u.text.includes(words)).pop() || null,
      /* Your last message whose words start with `words`. */
      userStarting: async (words) => (await k.users()).filter((u) => u.text.startsWith(words)).pop() || null,
      /* The last call row whose shown name or tool is `name` and whose summary contains `words`. */
      toolOf: async (name, words = '') => (await k.tools()).filter((x) => (x.name === name || x.tool === name) && x.summary.includes(words)).pop() || null,
      /* Sends the message that has the fake backend play `steps`, and gives the count of the figures before it. */
      send: async (steps) => { const before = await figures(); await c.send(`Play: ${JSON.stringify(steps)}`); return before; },
      /* Waits until `before` + `turns` turns have ended and the page is idle. Resolves true, or null after `ms`. */
      done: (before, turns = 1, ms = 30000) => until(async () => {
        const r = await c.f.evaluate(() => ({ status: document.body.dataset.status, n: document.querySelectorAll('#log .figures').length })).catch(() => null);
        return r && r.status === 'idle' && r.n >= before + turns ? true : null;
      }, ms, 200),
      /* Plays `steps` as a turn and waits for it to end. */
      turn: async (steps, turns = 1, ms) => k.done(await k.send(steps), turns, ms),
      /* Stops the running turn as the Stop button would. */
      stop: () => c.f.click('#stop'),
      /* Opens the conversation again in a tab of its own, from the history the backend kept: the page drawn after the
         one closed. */
      reopen: async () => {
        await c.mark();
        await c.close();
        await t.call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', c.id);
        return c.again(30000, { fresh: true });
      },
    };
    return k;
  };

  // OI1. Your messages, what a plugin tells the model, and the turns redrawn as they were when a conversation is opened
  // again.
  await part('the message checks', async () => {
    const c = await oc.open(t);
    if (!c) return;
    const k = kit(c);
    try {
      const sent = [];
      sent.push(await k.turn([user('What colour is this picture?', { attachments: [{ kind: 'image', name: 'image', mediaType: 'image/png', data: PNG }] }), say('It is blue.')]));
      sent.push(await k.turn([user('What colour of the day does the attached selection name?', { attachments: [{ kind: 'selection', name: 'colors.js:2', path: '/work/project/colors.js' }] }),
        say('Magenta.')]));
      sent.push(await k.turn([user('Explain these lines.', { attachments: [{ kind: 'selection', name: 'sum.js:2-4', path: '/work/project/src/sum.js' }] }), say('They add two numbers.')]));
      sent.push(await k.turn([user('/review the working tree'), say('Nothing to review.')]));
      sent.push(await k.turn([user('/nosuch is not one of the commands'), say('There is no such command.')]));
      const picture = await k.userOf('What colour is this picture?');
      const card = picture && picture.cards[0];
      check(sent.every(Boolean) && !!picture && picture.cards.length === 1 && card.kind === 'att-image' && card.name === 'Image' && card.src.startsWith('data:image/png;base64,iVBOR') && card.zoomable,
        'a picture sent with a message shows as a thumbnail above its words, drawn from the engine\'s data, and opens larger on a click', { sent, picture });
      const one = await k.userOf('What colour of the day'), many = await k.userOf('Explain these lines.');
      const sel = (u) => (u && u.cards.length === 1 ? u.cards[0] : null);
      check(!!sel(one) && sel(one).kind === 'att-selection' && sel(one).name === 'colors.js' && sel(one).type === '2' && sel(one).path === '/work/project/colors.js' && sel(one).line === '2' && sel(one).opens
        && !!sel(many) && sel(many).name === 'sum.js' && sel(many).type === '2-4' && sel(many).line === '2',
      "a selection sent with a message shows as a card with the file's name and line range, which opens the file at its first line", { one, many });
      const review = await k.userStarting('/review'), none = await k.userOf('is not one of the commands');
      check(!!review && !!review.cmd && review.cmd.text === '/review' && review.cmd.name === 'review' && review.cmd.weight === '600' && review.cmd.font === review.cmd.editorFont
        && !!none && !none.cmd,
      "a slash command the page knows starts your message with its name in the editor's font, in bold, as the Claude Code panel draws it; an unknown one is plain text", { review, none });
      await shot('oi01-your-messages', { features: ['message attachments', 'sent slash command'], part: oc.EDITOR,
        expect: 'An OpenCode conversation: your message "What colour is this picture?" with a small square card above its words holding a blue picture and the word Image; "What colour of the day does the attached selection name?" with a card "colors.js" and "2"; "Explain these lines." with a card "sum.js" and "2-4"; "/review the working tree" whose "/review" is in a bold monospaced font; "/nosuch is not one of the commands" all in the message\'s own font. Each message has its short reply under it.' });

      // Words a plugin gives only to the model draw nothing; then what OpenCode gives back for /review and /compact.
      const before = (await k.users()).length;
      const asidesBefore = (await k.rest()).asides;
      sent.push(await k.turn([user('Mark row 2 of the plan done.'), user('<system-update>\nRow 2 of the plan is done.\n</system-update>', { synthetic: true }),
        user('Only the model reads this line.', { synthetic: true }), say('Marked.')]));
      const quiet = await k.rest();
      check((await k.users()).length === before + 1 && !/Row 2 of the plan is done|Only the model reads this line/.test(quiet.log) && quiet.asides === asidesBefore,
        'words a plugin gave only to the model (a <system-update> note, or text for the assistant only) draw nothing in the log', { users: (await k.users()).length - before, asides: quiet.asides - asidesBefore });
      sent.push(await k.turn([user(REVIEW_PROMPT), say('The working tree has no changes.')]));
      const prompt = await k.userOf('You are a code reviewer.');
      sent.push(await k.turn([user('Remember the word OSPREY.'), say('ok'), { type: 'turnEnd', reason: 'endTurn' },
        { type: 'compaction', status: 'completed', summary: 'The user asked to remember the word OSPREY.' }]));
      const compacted = await until(async () => { const r = await k.rest(); return r.compactions.length ? r : null; }, 10000) || await k.rest();
      check(!!prompt && !prompt.cmd && prompt.text.startsWith('You are a code reviewer.') && !(await k.users()).some((u) => u.text.startsWith('/compact'))
        && compacted.compactions.some((x) => x.shown && x.label.startsWith('Conversation compacted')),
      'what OpenCode returns for a /review (the prompt it ran) is a plain message, and a /compact that returns only its compaction is the compaction\'s line with no message', { prompt, compactions: compacted.compactions });

      // A turn that failed, one you stopped, a command left in the background, and what the engine does not map.
      const ERROR = 'prompt is too long: 210000 tokens > 200000 maximum';
      sent.push(await k.turn([user('Summarize the whole repository.'), { type: 'turnEnd', reason: 'error', error: { kind: 'contextTooLong', message: ERROR } }]));
      const errorRow = () => k.rest().then((r) => r.notices.filter((n) => n.cls.includes('turn-error') && n.text.includes(ERROR)).pop() || null);
      const failedLive = await errorRow();
      const stopFrom = await k.send([user('Build the project.'), call('oi-build', 'bash', { command: 'npm run build', description: 'Build the project' }), { wait: 60000 }]);
      const running = await until(async () => { const r = await k.toolOf('bash', 'Build the project'); return r && r.cls.includes('state-running') ? r : null; }, 20000);
      await k.stop();
      sent.push(await k.done(stopFrom));
      const stopped = await k.toolOf('bash', 'Build the project');
      const stoppedRest = await k.rest();
      sent.push(await k.turn([user('Start the watcher and build the docs.'),
        call('oi-watch', 'bash', { command: 'npm run watch', description: 'Start the watcher' }), result('oi-watch', 'Started in the background (process 4242).'),
        { type: 'background', id: 'oi-watch', kind: 'shell', title: 'npm run watch', status: 'running', pid: 4242 },
        call('oi-docs', 'bash', { command: 'make docs', description: 'Build the docs' }), result('oi-docs', 'Started in the background (process 4243).'),
        { type: 'background', id: 'oi-docs', kind: 'shell', title: 'make docs', status: 'running', pid: 4243 },
        { type: 'background', id: 'oi-docs', kind: 'shell', title: 'make docs', status: 'done', outcome: 'completed' },
        say('The watcher runs on; the docs are built.')]));
      const bg = async () => ({ watch: await k.toolOf('bash', 'Start the watcher'), docs: await k.toolOf('bash', 'Build the docs') });
      const bgLive = await bg();
      check(!!failedLive && failedLive.head === 'Conversation too long for this model' && failedLive.rest === `: ${ERROR}`,
        "a failed turn ends with an error row: the error's kind, then OpenCode's message", failedLive);
      check(!!running && !!stopped && stopped.cls.includes('state-aborted') && stopped.state === 'Stopped' && stoppedRest.interrupted >= 1,
        'stopping the turn while a call runs leaves that call\'s row reading Stopped, and the turn ends with its Interrupted row', { running: !!running, stopped, interrupted: stoppedRest.interrupted });
      check(!!bgLive.watch && bgLive.watch.cls.includes('bg-runs') && !!bgLive.docs && !bgLive.docs.cls.includes('bg-runs') && bgLive.docs.cls.includes('state-done'),
        'a command left running in the background starts its row with a ring, and one that ended has the dot of a finished call', bgLive);
      const rowsBefore = (await k.tools()).length, noticesBefore = (await k.rest()).notices.length;
      sent.push(await k.turn([user('Plan the change, then make it.'),
        { type: 'plan', entries: [{ content: 'Read the exporter', priority: 'high', status: 'pending' }] }, { type: 'current_mode_update', currentModeId: 'plan' },
        { type: 'step-start' }, { type: 'patch', hash: 'a1b2c3', files: ['src/export.js'] }, { type: 'snapshot', snapshot: 'a1b2c3' }, { type: 'agent', name: 'build' },
        say('Planned and made.', { replyId: 'msg_oi_plan' }), { wait: 200 }, say('A helper has finished too.', { replyId: 'msg_oi_later' })]));
      const unmapped = await k.rest();
      check((await k.tools()).length === rowsBefore && unmapped.notices.length === noticesBefore && !/Read the exporter|a1b2c3|src\/export\.js/.test(unmapped.log)
        && !unmapped.log.includes(OWN_LINE) && unmapped.replies.some((r) => r.text === 'A helper has finished too.'),
      "updates the engine does not map (a plan, a mode change, a step, a patch, a snapshot, an agent) draw nothing; and when OpenCode returns a turn of its own together with the turn before it, the extra reply has no line saying OpenCode started a turn", { rows: (await k.tools()).length - rowsBefore, notices: unmapped.notices.length - noticesBefore });

      // The page is drawn again while the conversation stays open, as a reload of its webview draws it from the
      // events: the page read is the one drawn after the reload; the one from before it stays among the window's
      // webview frames for a while.
      await c.mark();
      await t.call('await vscode.commands.executeCommand("workbench.action.webview.reloadWebviewAction"); return true;');
      const reloaded = await c.again(30000, { fresh: true });
      const reviewReloaded = reloaded ? await until(async () => { const u = await k.users().catch(() => []); return u.some((x) => x.text.includes('Plan the change')) ? k.userStarting('/review') : null; }, 30000) : null;
      check(!!reviewReloaded && !!reviewReloaded.cmd && reviewReloaded.cmd.text === '/review' && reviewReloaded.cmd.font === reviewReloaded.cmd.editorFont,
        'after a webview reload redraws the page, the slash command still starts the message in its font', { reloaded: !!reloaded, reviewReloaded });

      // Opened again: the same cards, command, error row, stopped call, Interrupted row and background rows.
      const back = await k.reopen();
      const drawn = back ? await until(async () => { const u = await k.users().catch(() => []); return u.some((x) => x.text.includes('Plan the change')) ? u : null; }, 30000) : null;
      const pictureBack = await k.userOf('What colour is this picture?');
      check(!!drawn && !!pictureBack && pictureBack.cards.length === 1 && pictureBack.cards[0].kind === 'att-image' && pictureBack.cards[0].src === card.src && pictureBack.cards[0].zoomable,
        'opened again, the message has the same thumbnail card of its picture', { back: !!back, pictureBack });
      const oneBack = await k.userOf('What colour of the day'), manyBack = await k.userOf('Explain these lines.');
      check(JSON.stringify([sel(oneBack), sel(manyBack)]) === JSON.stringify([sel(one), sel(many)]), 'opened again, the messages with selections have the same selection cards', { oneBack, manyBack });
      const reviewBack = await k.userStarting('/review');
      check(!!reviewBack && !!reviewBack.cmd && reviewBack.cmd.text === '/review' && reviewBack.cmd.font === reviewBack.cmd.editorFont, 'and the command in the editor font', reviewBack);
      const failedBack = await errorRow();
      check(!!failedBack && failedBack.head === failedLive.head && failedBack.rest === failedLive.rest, 'and the failed turn ends with the same error row', failedBack);
      const stoppedBack = await k.toolOf('bash', 'Build the project');
      check(!!stoppedBack && stoppedBack.state === 'Stopped' && (await k.rest()).interrupted === stoppedRest.interrupted, 'and the stopped call says Stopped, the turn ending with Interrupted', { stoppedBack });
      const bgBack = await bg();
      check(!!bgBack.watch && bgBack.watch.cls.includes('bg-runs') && !!bgBack.docs && !bgBack.docs.cls.includes('bg-runs'),
        'the command still in the background keeps its ring, and the one that ended keeps its dot', bgBack);
      check(sent.every(Boolean), 'the turns used by the message checks all ended', sent);
    } finally {
      await c.close();
    }
  });

  // OI2. Call rows.
  await part('the call row checks', async () => {
    const c = await oc.open(t);
    if (!c) return;
    const k = kit(c);
    try {
      const sent = [];
      sent.push(await k.turn([user('Look around the project.'),
        call('oi-list', 'list', { path: 'src' }), result('oi-list', TWELVE),
        call('oi-fetch', 'webfetch', { url: 'https://example.com/guide', format: 'markdown' }), result('oi-fetch', '# Guide\n\nRead me first.'),
        call('oi-search', 'websearch', { query: 'opencode acp' }), result('oi-search', '1. The ACP guide'),
        call('oi-skill', 'skill', { name: 'release-notes' }), result('oi-skill', 'Loaded the skill release-notes.'),
        call('oi-todos', 'todoread', {}), result('oi-todos', '[]'),
        call('oi-mcp', 'github_search_issues', { query: 'is:open label:bug', repo: 'octo/demo' }), result('oi-mcp', '[]'),
        call('oi-frob', 'frobnicate', { target: 'notes.txt', depth: 2 }), result('oi-frob', LONG),
        call('oi-code', 'codesearch', { query: 'retry delay' }), result('oi-code', 'a.js\nb.js\nc.js', { display: { summary: '3 matches' } }),
        result('oi-lost', 'A result whose call never came.'),
        say('Looked around.')]));
      const rows = await k.tools();
      const of = (name) => rows.filter((r) => r.name === name || r.tool === name).pop() || null;
      const generic = { list: 'src', webfetch: 'https://example.com/guide', websearch: 'opencode acp', skill: 'release-notes', todoread: '' };
      const plain = Object.entries(generic).map(([name, summary]) => ({ name, summary, row: of(name) }));
      check(plain.every((p) => !!p.row && p.row.summary === p.summary && p.row.cls.includes('state-done') && !p.row.webLink && !p.row.cls.includes('tool-line') && !p.row.cls.includes('mcp-row')),
        "OpenCode's list, webfetch, websearch, skill and todoread calls are rows of the tool's own name and what the input is about, with none of the Claude Code page's own rows for them", plain);
      const mcp = of('github_search_issues');
      check(!!mcp && mcp.summary === 'is:open label:bug' && !mcp.cls.includes('mcp-row') && !mcp.cls.includes('mcp-call'),
        "an MCP tool's call, which OpenCode names server_tool, is the same row under that name", mcp);
      await c.f.evaluate(() => { const r = [...document.querySelectorAll('#log .tool')].find((x) => (x.querySelector('.tool-name') || {}).textContent === 'frobnicate'); if (r && !r.classList.contains('open')) r.querySelector('.tool-head').click(); });
      const frob = await until(async () => { const r = await k.toolOf('frobnicate'); return r && r.open && r.out !== null ? r : null; }, 5000);
      const opens = await c.f.evaluate(() => {
        const r = [...document.querySelectorAll('#log .tool')].find((x) => (x.querySelector('.tool-name') || {}).textContent === 'frobnicate');
        const out = r && r.querySelector('.tool-body .tool-out');
        if (!out) return null;
        out.dispatchEvent(new MouseEvent('mouseenter'));
        return { opens: out.classList.contains('opens'), title: out.title };
      });
      check(!!frob && frob.summary === 'notes.txt' && /target: notes\.txt depth: 2/.test(frob.in || '') && /^line 1 of the frobnicated notes/.test(frob.out || '') && !!opens && opens.opens && opens.title === 'Open in an editor',
        "a call of an unknown tool is a row with the tool's name and a summary of its input; it opens to its input, one field per line, and its output, and a long output cut short in its box opens in an editor on a click", { frob, opens });
      const list = of('list'), code = of('codesearch');
      check(!!list && list.state === '' && !/lines?\b/.test(list.state) && !!code && code.state === '3 matches',
        'a finished call says no count of its output\'s lines at its end, only the summary its result carries', { list: list && list.state, code: code && code.state });
      const lost = of('tool');
      check(!!lost && lost.cls.includes('state-done'), 'a result whose call never came is a row named tool', lost);

      sent.push(await k.turn([user('Run true, then fix sum.js and write out.txt.'),
        call('oi-true', 'bash', { command: 'true', description: 'Run true' }), result('oi-true', '(no output)'),
        call('oi-edit', 'edit', { filePath: '/work/project/src/sum.js', oldString: 'a - b', newString: 'a + b' }),
        failed('oi-edit', 'Error: Could not find oldString in the file. It must match exactly, including whitespace, indentation, and line endings.'),
        call('oi-write', 'write', { filePath: '/work/project/src/out.txt', content: 'one\ntwo\n' }), failed('oi-write', "Error: EACCES: permission denied, open '/work/project/src/out.txt'"),
        call('oi-grep', 'grep', { pattern: 'TODO', path: 'src', include: '*.js' }), result('oi-grep', 'Found 2 matches\nsrc/a.js:\n  Line 3: // TODO'),
        call('oi-glob', 'glob', { pattern: '**/*.md', path: 'docs' }), result('oi-glob', 'docs/guide.md'),
        say('Ran, fixed and searched.')]));
      const silent = await k.toolOf('bash', 'Run true');
      check(!!silent && silent.state === 'No output' && silent.out === null, 'a command that printed nothing, which OpenCode words "(no output)", says No output at its end with no output box', silent);
      const edit = await k.toolOf('edit'), write = await k.toolOf('write');
      check(!!edit && edit.state === 'Failed' && edit.cls.includes('ef-failed') && edit.open && /^Error: Could not find oldString/.test(edit.out || '') && edit.diff > 0 && edit.outBeforeDiff
        && !!write && write.state === 'Failed' && /EACCES/.test(write.out || ''),
      'a failed edit or write says Failed at its end, with the error text above the change', { edit, write });
      const grep = await k.toolOf('grep'), glob = await k.toolOf('glob');
      const searched = (r, pattern, where) => !!r && !!r.pattern && r.pattern.text === pattern && r.pattern.font === r.pattern.mono && r.pattern.weight === '500'
        && r.pattern.before === '"' && r.pattern.after === '"' && r.pattern.folder === `in ${where}` && r.pattern.folderBefore === '(' && r.pattern.folderAfter === ')';
      check(searched(grep, 'TODO', 'src') && searched(glob, '**/*.md', 'docs'),
        "a grep's or a glob's row names its pattern in the editor's font, in quotes, and the folder searched in brackets", { grep, glob });
      await shot('oi02-call-rows', { features: ['call rows'], part: oc.EDITOR,
        expect: 'An OpenCode conversation: a bash row "Run true" open on "$ true" with "No output" at its right and no output box; an edit row for sum.js with a red "Failed" at its right, the error "Error: Could not find oldString in the file…" in a box joined to the change under it (a red "a - b" line and a green "a + b" line); a write row for out.txt with "Failed" and its EACCES error; a grep row "\\"TODO\\" (in src)" and a glob row "\\"**/*.md\\" (in docs)", each pattern in a monospaced font; then the reply "Ran, fixed and searched."' });

      // Subagents.
      const SUB = { childId: 'ses_oi_items40', title: 'Count the notes' };
      const subFrom = await k.send([user('Have a helper count the notes.'),
        call('oi-task', 'task', { description: SUB.title, prompt: 'Count the lines of notes.txt.', subagent_type: 'general' }),
        { type: 'subagent', ...SUB, status: 'running', toolId: 'oi-task' }, result('oi-task', `Started the subagent ${SUB.childId} in the background.`),
        call(`${SUB.childId}:oi-wc`, 'bash', { command: 'wc -l notes.txt', description: 'Count the lines' }, { subagent: SUB }),
        { type: 'permission', requestId: 'oi-p40', toolId: `${SUB.childId}:oi-wc`, subagent: SUB, request: { kind: 'command', tool: 'bash', summary: 'Run wc -l notes.txt', command: 'wc -l notes.txt' } },
        call('oi-sleep', 'bash', { command: 'sleep 30', description: 'Wait a while' }),
        say('The helper runs on in the background.')]);
      const asked = await until(() => c.f.evaluate(() => { const b = document.querySelector('#log .permission:not(.settled) button[data-decision="allowOnce"]'); if (!b) return null; b.click(); return true; }), 20000);
      sent.push(!!asked && await k.done(subFrom));
      const subCall = await k.toolOf('bash', 'Count the lines'), own = await k.toolOf('bash', 'Wait a while');
      check(!!subCall && subCall.cls.includes('state-running') && subCall.state === '' && !!own && own.state === 'Stopped',
        "a subagent's call, which OpenCode runs in the background, keeps running after its parent's turn ends, while the turn's own call that was still running shows Stopped", { subCall, own });
      const many = Array.from({ length: STEPS }, (_, i) => ({ type: 'subagent', childId: 'ses_oi_items61', status: 'running', event: call(`oi-s${i}`, 'read', { filePath: `notes-${i + 1}.txt` }) }));
      sent.push(await k.turn([user('Is the helper done, and can another read every note?'),
        { type: 'subagent', childId: SUB.childId, status: 'done' },
        call('oi-task61', 'task', { description: 'Read every note', prompt: 'Read each notes file.', subagent_type: 'general' }),
        { type: 'subagent', childId: 'ses_oi_items61', title: 'Read every note', status: 'running', toolId: 'oi-task61' }, ...many,
        { type: 'subagent', childId: 'ses_oi_items61', status: 'done' }, result('oi-task61', 'Read the 62 notes files.'),
        { type: 'subagent', childId: 'ses_oi_lone63', title: 'Check the links', status: 'running', event: call('oi-l1', 'read', { filePath: 'README.md' }) },
        say('Both helpers have reported, and a third checks the links.')], 1, 60000));
      const subDone = await k.toolOf('bash', 'Count the lines');
      check(!!subDone && subDone.cls.includes('state-done'), 'once the subagent ends, its call has ended too', subDone);
      /* Once the subagent has ended, its box shows its times and a closing line with its steps; that line's hover shows
         its title. */
      await c.f.evaluate(() => { const r = [...document.querySelectorAll('#log .tool')].find((x) => (x.querySelector('.tool-summary') || {}).textContent === 'Read every note'); const d = r && r.querySelector('.child-steps'); if (d && !d.open) d.open = true; });
      const sixty = await until(async () => { const r = (await k.tools()).find((x) => x.name === 'task' && x.summary === 'Read every note' && x.child); return r && r.child.more ? r : null; }, 5000);
      check(!!sixty && sixty.child.more === 'Older steps are not shown' && sixty.child.listed === 60 && sixty.child.steps === `Its steps (${STEPS})`,
        'a subagent with more steps than the page keeps lists only its last 60 under "Older steps are not shown", with no count, as the Claude Code panel words it', sixty && sixty.child);
      const lone = (await k.tools()).filter((x) => x.cls.includes('subagent') && x.child && x.child.title === 'Check the links').pop() || null;
      check(!!lone && lone.shown && lone.child.label === 'Subagent' && lone.child.state === 'Running…',
        'a subagent that no call in the conversation started is a card of its own, showing its title and state', lone);
      sent.push(await k.turn([user('And the link check?'), { type: 'subagent', childId: 'ses_oi_lone63', status: 'done' }, say('The link check is done.')]));
      const loneDone = (await k.tools()).filter((x) => x.cls.includes('subagent') && x.child && (x.child.title === 'Check the links' || x.child.endTitle === 'Subagent: Check the links')).pop() || null;
      check(!!loneDone && loneDone.cls.includes('state-done') && /Finished/.test(`${loneDone.child.state} ${loneDone.child.end}`), 'and says Finished once it has ended', loneDone);
      check(sent.every(Boolean), 'the turns used by the call row checks all ended', sent);
    } finally {
      await c.close();
    }
  });

  // OI3. Requests, questions, errors, quiet turns, compactions and the model in the figures.
  await part('the request and error checks', async () => {
    const c = await oc.open(t);
    if (!c) return;
    const k = kit(c);
    try {
      const sent = [];
      const card = async (ok) => until(async () => { const r = (await k.rest()).requests.filter((p) => !p.cls.includes('settled')).pop(); return r && (!ok || ok(r)) ? r : null; }, 20000);
      let from = await k.send([user('Read the hosts file.'), { type: 'permission', requestId: 'oi-p68', request: { kind: 'read-outside', tool: 'read', summary: 'Read /etc/hosts', path: '/etc/hosts' } }]);
      const outside = await card();
      await k.stop();
      sent.push(await k.done(from));
      const unanswered = (await k.rest()).requests.filter((p) => p.cls.includes('decision-cancelled')).pop() || null;
      from = await k.send([user('Fetch the guide.'), call('oi-fetch73', 'webfetch', { url: 'https://example.com/guide', format: 'markdown' }),
        { type: 'permission', requestId: 'oi-p73', toolId: 'oi-fetch73', request: { kind: 'other', tool: 'webfetch', summary: 'https://example.com/guide', detail: '{"url":"https://example.com/guide","format":"markdown"}' } }]);
      const other = await card((r) => r.tool === 'webfetch?');
      await shot('oi03-other-request', { features: ['other permission request'], part: oc.EDITOR,
        expect: 'An OpenCode conversation: under "Read the hosts file." a settled line "Permission read Read /etc/hosts · The turn ended before an answer" and an Interrupted row; under "Fetch the guide." a webfetch row waiting; over the message box a request card headed "Allow webfetch?", "https://example.com/guide" under it and the input {"url":"https://example.com/guide","format":"markdown"} in a box, then the answers 1 Yes (lit), 2 Yes, and don\'t ask again, 3 No with Esc at its right, and a box 4 "Tell OpenCode what to do instead".' });
      await k.stop();
      sent.push(await k.done(from));
      const fetchRow = await k.toolOf('webfetch');
      const hidden = (await k.rest()).requests.filter((p) => p.cls.includes('decision-cancelled'));
      check(!!outside && outside.label === 'Allow' && outside.tool === 'read?' && outside.what === 'Read /etc/hosts'
        && !!other && other.label === 'Allow' && other.what === 'https://example.com/guide' && other.detail === '{"url":"https://example.com/guide","format":"markdown"}',
      'a request to read outside the folder, or to use a tool with no card of its own, asks "Allow <tool>?", with a summary below it and the input below that', { outside, other });
      check(!!unanswered && unanswered.shown && unanswered.result === 'The turn ended before an answer'
        && hidden.length === 2 && !hidden[1].shown && !!fetchRow && fetchRow.state === 'Stopped',
      'a request still unanswered when the turn ended says so if it has no call of its own; otherwise it goes away and its call\'s row shows Stopped', { unanswered, hidden, fetchRow });

      from = await k.send([user('Which config should I change?'), call('oi-q79', 'question', { questions: [{ question: 'Which config?', header: 'Config', options: [{ label: 'Staging' }, { label: 'Production' }] }] }),
        { type: 'question', requestId: 'oi-r79', toolId: 'oi-q79', message: 'Questions', schema: { type: 'object', required: [], properties: {
          q0: { type: 'string', title: 'Config', description: 'Which config?', oneOf: [{ const: 'Staging', title: 'Staging' }, { const: 'Production', title: 'Production' }] },
          q0_custom: { type: 'string', title: 'Config (other)', description: 'Type your own answer' } } } },
        failed('oi-q79', 'The user dismissed this question'), say('You did not pick a config.')]);
      const cancelled = await until(() => c.f.evaluate(() => { const b = document.querySelector('#log .question:not(.settled) .q-cancel'); if (!b) return null; b.click(); return true; }), 20000);
      sent.push(!!cancelled && await k.done(from));
      const dismissed = (await k.rest()).questions.pop() || null;
      check(!!dismissed && dismissed.cls.includes('decision-dismissed') && dismissed.shown && dismissed.result === 'Dismissed', 'a question you cancel says Dismissed', dismissed);

      // A message OpenCode never accepted, a turn the extension ended for OpenCode, and an error with no turn.
      const UNSENT = 'Is OpenCode up?';
      sent.push(await k.turn([user(UNSENT, { messageId: 'sent:oi:unsent', ownId: true }), { type: 'turnEnd', reason: 'error', error: { kind: 'notStarted', message: NOT_STARTED } },
        { type: 'userMessageWithdrawn', messageId: 'sent:oi:unsent', reason: 'unsent' }]));
      const back = await until(async () => { const r = await k.rest(); return r.input === UNSENT ? r : null; }, 10000);
      const withdrawn = await k.userOf(UNSENT);
      const notStarted = back ? back.notices.filter((n) => n.cls.includes('turn-error') && n.text.includes(NOT_STARTED)).pop() : null;
      check(!!back && !!withdrawn && !withdrawn.shown && /^Your message wasn’t sent\. It’s back in the message box\.$/.test(back.note),
        'a message OpenCode never took (as when OpenCode did not start) leaves the log and goes back into the message box, with a note saying so', { withdrawn, input: back && back.input, note: back && back.note });
      check(!!notStarted && notStarted.shown && `${notStarted.head}${notStarted.rest}` === NOT_STARTED,
        "the turn's error says only that OpenCode did not start and why, without a model-error label", notStarted);
      await shot('oi04-not-sent', { features: ['message not sent'], part: oc.EDITOR,
        expect: 'The end of an OpenCode conversation: a row with a red dot, starting with "OpenCode did not start" in red and followed by ": spawn opencode ENOENT", under it the copy and bookmark icons and a small "Show logs" button, and no message "Is OpenCode up?" above it; the message box holds "Is OpenCode up?", and over it a note says "Your message wasn’t sent. It’s back in the message box."' });
      /* Under it Show logs, as the Claude Code panel's banner for a session whose program did not start offers it: a
         click shows the chat pages' log in the Output panel. */
      check(!!notStarted && JSON.stringify(notStarted.ways) === JSON.stringify(['Show logs']), 'the row of a turn whose program did not start offers Show logs, and no Try again or Switch model', notStarted);
      await t.call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});
      const chatLogOpen = () => t.call('return vscode.workspace.textDocuments.some((d) => d.uri.scheme === "output" && /Agent Tower Chat/.test(decodeURIComponent(d.uri.toString()))) || null;');
      const clickedLogs = await c.f.locator('#log .notice.turn-error', { hasText: NOT_STARTED }).locator('.error-logs').click({ timeout: 5000 }).then(() => true, () => false);
      check(clickedLogs && !!await until(chatLogOpen, 10000), 'Show logs there opens the Agent Tower Chat log in the Output panel', { clickedLogs });
      await t.call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});
      await c.f.fill('#input', '');
      sent.push(await k.turn([user('Stop if you can.'), { type: 'turnEnd', reason: 'error', error: { kind: 'stuck', message: STUCK } }]));
      const stuck = (await k.rest()).notices.filter((n) => n.cls.includes('turn-error') && n.text.includes('did not stop the turn')).pop() || null;
      check(!!stuck && `${stuck.head}${stuck.rest}` === STUCK, 'a turn the extension ended because OpenCode did not stop it shows the reason as given, with no label', stuck);
      check(!!stuck && !stuck.ways.includes('Show logs'), 'and offers no Show logs: OpenCode started, and the row says what happens next', stuck);
      const OUTSIDE = 'OpenCode lost the session.';
      sent.push(await k.turn([user('Say done.'), say('Done.'), { type: 'turnEnd', reason: 'endTurn' }, { type: 'turnEnd', reason: 'error', error: { kind: 'unavailable', message: OUTSIDE } }]));
      const lone = await until(async () => (await k.rest()).notices.filter((n) => n.text.includes(OUTSIDE)).pop() || null, 10000);
      check(!!lone && lone.shown && lone.cls.includes('level-error') && !lone.cls.includes('turn-error') && lone.text === `Model unavailable: ${OUTSIDE}`,
        'an error that comes with no turn running is a plain error notice, labelled by its kind', lone);

      // Quiet replies, a turn that only compacted, and a compaction that failed or was cancelled.
      const figuresBefore = (await k.rest()).figures.length;
      sent.push(await k.turn([user('Read the notes, then say nothing.'), call('oi-qread', 'read', { filePath: '/work/project/notes.txt' }), result('oi-qread', '1\tSome notes.'), say('[[quiet]]')]));
      sent.push(await k.turn([user('Say nothing at all.'), say('-')]));
      const hush = await k.rest();
      const quietRead = await k.toolOf('read');
      const quietFigures = hush.figures.slice(figuresBefore);
      const quietReplies = hush.replies.filter((r) => r.text === '[[quiet]]' || r.text === '-');
      const asked = await k.userOf('Say nothing at all.');
      check(!!quietRead && !quietRead.shown && quietReplies.length === 2 && quietReplies.every((r) => !r.shown && r.quiet)
        && quietFigures.length === 2 && quietFigures.every((f) => !f.shown && f.quietRow) && !!asked && asked.shown,
      'a reply that is only [[quiet]] or a dash hides, with the calls of its turn and the turn\'s figures; your message stays', { read: quietRead, replies: hush.replies.slice(-3), figures: quietFigures });
      const compactAt = (await k.rest()).figures.length;
      sent.push(await k.turn([user('/compact'), { type: 'compaction', status: 'running' }, { wait: 300 }, { type: 'compaction', status: 'completed', summary: 'The user asked about the notes.' }]));
      sent.push(await k.turn([user('/compact'), { type: 'compaction', status: 'running' }, { wait: 300 }, { type: 'compaction', status: 'failed', error: 'The model returned no summary.' }]));
      sent.push(await k.turn([user('/compact'), { type: 'compaction', status: 'running' }, { wait: 300 }, { type: 'compaction', status: 'cancelled' }]));
      const comp = await k.rest();
      const lines = comp.compactions.slice(-3);
      check(lines.length === 3 && lines.every((x) => x.shown) && lines[0].label.startsWith('Conversation compacted') && lines[1].label === 'Compacting failed: The model returned no summary.'
        && lines[2].label === 'Compacting was cancelled', 'a failed compaction shows its reason, and a cancelled one says Compacting was cancelled', lines);
      check(comp.figures.slice(compactAt).length === 3 && comp.figures.slice(compactAt).every((f) => !f.shown),
        'a turn that only compacted the conversation has no figures', comp.figures.slice(compactAt));

      // A model picked from the list, and a Bedrock model's name in the figures.
      await pickModel(c.f, 'fake/fake-large');
      const picked = await until(async () => { const r = await k.rest(); return r.model === 'fake/fake-large' ? r : null; }, 15000);
      sent.push(await k.turn([user('Which model answers now?'), say('Fake Large answers.')]));
      const large = await k.rest();
      /* The figures name the model and after it the effort in use, which the model button names too unless it is the
         model's default: an effort an earlier step picked for Fake Large is kept for it (chat/src/host/recent-models.js). */
      const effort = large.modelName.replace(/^\s*Fake Large\s*/, '').trim().toLowerCase();
      const lastFigures = (large.figures[large.figures.length - 1] || {}).text || '';
      const named = `fake-large${effort && effort !== 'default' ? ` ${effort}` : ''}`;
      check(!!picked && !/Switched to/.test(large.log) && /^\s*Fake Large\b/.test(large.modelName) && lastFigures.endsWith(named),
        'a model picked from the list draws no line in the log: the model button and the next turn\'s figures name it, with the effort the button names',
        { model: large.model, button: large.modelName, figures: lastFigures, named });
      sent.push(await k.turn([{ type: 'turnStart', modelId: SONNET }, user('And on Bedrock?'), say('Sonnet answers.')]));
      const sonnet = (await k.rest()).figures.pop() || null;
      check(!!sonnet && /(?:^|· )sonnet-4-5$/.test(sonnet.text) && !/\(US\)|claude-/.test(sonnet.text) && sonnet.title.includes(`Model: ${SONNET}`),
        "a turn's figures name a Bedrock model as the Claude Code panel does, without the region or the claude- prefix, and their hover shows the full model id", sonnet);
      check(sent.every(Boolean), 'the turns used by the request and error checks all ended', sent);
    } finally {
      await c.close();
    }
  });

  return parts;
}

module.exports = { run };
