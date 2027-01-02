// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What only a Codex conversation's log has, as Codex's own page draws it, over the rows chat.js draws as the Claude
 * Code panel's new look draws every agent's: on a call's row, a command without the shell's wrapper round it, Copy
 * output, the unknown end of a command whose turn was stopped and why a file change shows no lines; the images a turn
 * looked at as one gallery ("Viewed 3 images"), an MCP call's result by its parts, the everyday detail mode, the
 * requests in the message box's place, Codex's own rows and lines (compactions, reconnects, reviews, notices), the safer
 * suggestions after a request Codex refused for a safety reason, and the time under a turn's reply.
 *
 * The first part is logic only, no DOM: the tests require it. The page loads the file as window.CodexTimeline before
 * chat.js, which creates the page part (create) for a Codex page only and calls it as it draws: paintTool after each
 * call's row, paintOther after an other row, paintTimeline after the log's rows change, tick each second; and it
 * measures the part's rail (rail, a RailOver) once it has drawn a whole view.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./rail-over.js') : root.RailOver, node ? () => require('./codex-chrome.js') : () => root.CodexChrome,
    node ? () => require('./agent-own.js') : () => root.ChatOwn);
  if (node) module.exports = api;
  else root.CodexTimeline = api;
}(typeof self !== 'undefined' ? self : this, (RailOver, chromeOf, ownOf) => {
  /* codex-chrome.js holdDialog. Returns the function to run as it closes. */
  const holdDialog = (...a) => { const CH = chromeOf(); return CH && typeof CH.holdDialog === 'function' ? CH.holdDialog(...a) : () => {}; };

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /* The time of day as Codex's page writes it: "1:59 AM", "10:10 PM". */
  function timeOfDay(ms) {
    const d = new Date(ms);
    const h = d.getHours();
    return `${h % 12 === 0 ? 12 : h % 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  }
  /* Whole calendar days from `at` to `now`, in local time. */
  function daysBetween(at, now) {
    const a = new Date(at);
    const b = new Date(now);
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
  }
  /* The time under a turn's reply, as Codex's page writes it: "5:08 AM" today, "Nov 19, 6:03 PM" before, and the year
     after a year. */
  function replyTime(at, now) {
    const n = daysBetween(at, now);
    const d = new Date(at);
    if (n === 0) return timeOfDay(at);
    return `${MONTHS[d.getMonth()]} ${d.getDate()}${n > 365 ? `, ${d.getFullYear()}` : ''}, ${timeOfDay(at)}`;
  }

  /* ---------- a call's command ---------- */

  const SHELLS = /^(bash|shell|exec_command|local_shell|run_terminal_cmd|terminal|command|exec)$/i;
  const isShell = (name) => SHELLS.test(String(name || ''));
  const inputOf = (raw) => {
    if (raw && typeof raw === 'object') return raw;
    try { const v = JSON.parse(String(raw || '')); return v && typeof v === 'object' ? v : {}; } catch (_) { return {}; }
  };
  /*
   * The script out of a command line, as the conversation host reads it (chat/src/host/shell-calls.js lineScript(), with
   * posixWords() and programDialect()). The page cannot load that file, so this is a copy of that reading: a change to
   * one is to be made in the other, and chat/test/ui/codex-shell-line.test.js holds the two to the same script for each
   * line it tries. Codex reports a command as the words it started the command's shell with, joined by shlex into one
   * line quoted for a POSIX shell, a word in several quoted chunks where it needs them. The line is split into words as a
   * POSIX shell splits it (posixWords: null for a line it would read as more than words); a list that starts PowerShell
   * (powershell or pwsh, with or without a folder and .exe) with only -NoLogo and -NoProfile before -Command or -c and the
   * script as its last word runs that script, and so does one that starts bash, zsh or sh with -c or -lc and the script
   * as its only other word (wordsScript; null for any other list).
   *
   * A command given as its list of words is read by the same rule, which is narrower than the host's listScript(): that
   * takes the third word of any list whose second is -c or -lc, whatever its program and however many words follow, as
   * the host only looks into what a list runs for the scripts it acts on. A command shown here keeps its program and its
   * later words, so ['python3', '-c', 'print(1)'] and ['bash', '-lc', 'x', 'y'] are shown whole.
   */
  const POSIX_SPECIAL = '|&;<>()$`*?[{}';
  function posixWords(text) {
    const s = String(text);
    const words = [];
    let word = null;
    const add = (t) => { word = (word === null ? '' : word) + t; };
    for (let i = 0; i < s.length;) {
      const c = s[i];
      if (c === ' ' || c === '\t' || c === '\n') { if (word !== null) words.push(word); word = null; i++; continue; }
      if (c === "'") {
        const j = s.indexOf("'", i + 1);
        if (j < 0) return null;
        add(s.slice(i + 1, j));
        i = j + 1;
        continue;
      }
      if (c === '"') {
        let j = i + 1, t = '';
        for (;;) {
          if (j >= s.length || s[j] === '$' || s[j] === '`') return null;
          if (s[j] === '"') break;
          if (s[j] === '\\' && '"\\$`\n'.includes(s[j + 1] || 'x')) { if (s[j + 1] !== '\n') t += s[j + 1]; j += 2; continue; }
          t += s[j++];
        }
        add(t);
        i = j + 1;
        continue;
      }
      if (c === '\\') {
        if (i + 1 >= s.length) return null;
        if (s[i + 1] !== '\n') add(s[i + 1]);
        i += 2;
        continue;
      }
      if (POSIX_SPECIAL.includes(c) || ((c === '#' || c === '~') && word === null)) return null;
      add(c);
      i++;
    }
    if (word !== null) words.push(word);
    return words;
  }
  function programDialect(word) {
    const base = String(word || '').split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, '');
    if (base === 'pwsh' || base === 'powershell') return 'powershell';
    return base === 'bash' || base === 'zsh' || base === 'sh' ? 'posix' : '';
  }
  const PS_OPTIONS = ['-nologo', '-noprofile'];
  function wordsScript(words) {
    const w = words.map(String);
    const shell = w.length ? programDialect(w[0]) : '';
    if (shell === 'powershell') {
      let i = 1;
      while (i < w.length && PS_OPTIONS.includes(w[i].toLowerCase())) i++;
      return /^-(command|c)$/i.test(w[i] || '') && i + 2 === w.length ? w[i + 1] : null;
    }
    return shell === 'posix' && w.length === 3 && /^-l?c$/.test(w[1]) ? w[2] : null;
  }
  /* A command line without the shell it was handed to: `/bin/bash -lc 'ls -la'` is `ls -la`, and the line Codex reports
     on Windows, `"C:\\…\\powershell.exe" -Command '…'`, the PowerShell script; any other line is left as it is. Codex's
     own parse (commandActions) is used before this. */
  function unwrapShell(command) {
    const s = String(command || '');
    const w = posixWords(s);
    const script = w ? wordsScript(w) : null;
    return script === null ? s.trim() : script;
  }
  /* How the shell a command's line names reads the script unwrapShell() shows of it, 'powershell' or 'posix', as
     lineScript() gives it with the script; '' for a line that names no such shell. A list of words is read as those
     words. */
  function commandDialect(raw) {
    const input = inputOf(raw);
    const w = typeof input.command === 'string' ? posixWords(input.command) : Array.isArray(input.command) ? input.command.map(String) : null;
    return w && wordsScript(w) !== null ? programDialect(w[0]) : '';
  }
  /* The command a call ran as Codex's page names it: the commands Codex read out of the line (its input's
     commandActions), joined as Codex's page joins them, else the line without its shell. Each of those commands goes
     without a shell too: as Codex starts a command its automatic review looks at, it gives the whole line, shell and
     all, as the one command it read out of it, and its call's input is the one it started with. A command given as its
     list of words is read as those words, and shown joined when they start no such shell. */
  function commandLine(input) {
    if (typeof input.command === 'string') return unwrapShell(input.command);
    if (!Array.isArray(input.command)) return '';
    const script = wordsScript(input.command);
    return script === null ? input.command.join(' ') : script;
  }
  function shellCommand(raw) {
    const input = inputOf(raw);
    const acts = Array.isArray(input.commandActions) ? input.commandActions.map((a) => (a && typeof a.command === 'string' ? unwrapShell(a.command) : '')).filter(Boolean) : [];
    if (acts.length) return acts.join(' && ');
    return commandLine(input);
  }
  /* A command as the page shows it, its hidden characters written as «U+XXXX» (command-odd.js visible), whichever of the
     two files the page loads first. */
  function commandShown(text) {
    const odd = typeof module === 'object' && module.exports ? require('./command-odd.js') : (typeof self !== 'undefined' && self.CommandOdd) || null;
    return odd ? odd.visible(text) : String(text == null ? '' : text);
  }
  /* The line a command was handed to its shell as, as Codex gives it (`/bin/bash -lc 'touch a'`). */
  const rawCommand = (input) => (typeof input.command === 'string' ? input.command.trim() : Array.isArray(input.command) ? input.command.join(' ') : '');
  /* Whether a command was declined: the engine ends its output with these words (src/engines/codex/mapper.js). Codex's
     page names such a command by that line as it is, whatever Codex read it as. */
  const DECLINED_NOTE = 'The command was declined.';
  function declinedCommand(it) {
    if (!it || it.state !== 'error' || !isShell(it.name)) return false;
    const lines = String(it.result || '').split('\n').map((l) => l.trim()).filter(Boolean);
    return lines[lines.length - 1] === DECLINED_NOTE;
  }
  /* What a command printed: its result without the line the engine adds after the output, its exit code or that it was
     declined (src/engines/codex/mapper.js). */
  function commandOutput(it) {
    const lines = String((it && it.result) || '').split('\n');
    const last = String(lines[lines.length - 1] || '').trim();
    if (/^Exit code -?\d+$/.test(last) || last === DECLINED_NOTE) lines.pop();
    return lines.join('\n');
  }
  const baseName = (p) => String(p).replace(/[\\/]+$/, '').split(/[\\/]/).pop() || String(p);

  /* The codicon a request of an MCP server's tool is headed with: its generic grid. */
  /* What Codex's page writes under the card of a command still running once its turn was stopped, until Codex says the
     command ended: Stopped, the words it ends an interrupted command's card with. */
  const STOPPED_END = 'Stopped';
  /* What the Claude Code panel's new look writes under the card of a command that runs on in the background, and at the
     end of its row, while it runs: a command Codex runs on once its turn has ended. Show output, at the right of the
     words, shows what it printed so far (Hide output folds it away again). */
  const LEFT_END = 'Started in the background';
  const LEFT_STATE = 'Running';
  const LEFT_SHOW = 'Show output';
  const LEFT_HIDE = 'Hide output';

  /*
   * How much of a turn's detail the log shows, as Codex's page has it by its conversation detail mode (its setting
   * conversationDetailMode; agentTower.chat.codex.conversationDetailMode here): STEPS_COMMANDS, the default, opens a
   * command's card and a file change's diff; STEPS_PROSE, the "everyday" one, opens neither, nor draws a turn's change
   * card. STEPS_EXECUTION is drawn as STEPS_COMMANDS, as Codex's page reads it; any other value is the default.
   */
  const DETAIL_MODES = Object.freeze(['STEPS_PROSE', 'STEPS_COMMANDS', 'STEPS_EXECUTION']);
  const PROSE = 'STEPS_PROSE';
  const detailLevel = (v) => (v === PROSE ? PROSE : 'STEPS_COMMANDS');
  /* The name the working line gives a call still running out of view: Shell for a command, the name its row has
     (codex-chat.js CODEX_CALL_NAMES). */
  const clockName = (name) => (isShell(name) ? 'Shell' : String(name || 'tool'));
  /* A wait of Codex's clock.sleep tool (Codex's sleep item), which Codex's page leaves out of the log altogether. */
  const isSleep = (it) => !!it && it.kind === 'tool' && it.name === 'sleep';
  const REVIEW_KIND = /^item\/autoApprovalReview\//;
  /* The row the engine titles for a command or a file change automatic review denied (approvals.js declinedTitle). */
  const DECLINED_ROW = /^(?:Command|File change) declined by auto-review:\s*/;
  /* The ids of the calls the log has rows of (`toolId`), as a review names the call it reviewed. */
  const callIds = (items) => new Set((Array.isArray(items) ? items : []).filter((it) => it && it.kind === 'tool' && it.toolId != null).map((it) => String(it.toolId)));
  /* The call an automatic review's row reviewed (its record's targetItemId), or ''. */
  function reviewTarget(it) {
    let record = it && it.detail;
    try { record = typeof record === 'string' && record.trim() ? JSON.parse(record) : record; } catch (_) { record = null; }
    return record && typeof record === 'object' && record.targetItemId != null ? String(record.targetItemId) : '';
  }
  /*
   * Whether `it` is an automatic review's row the page leaves out, as Codex's page and the Claude Code panel both draw
   * no row of a review of their own: one that allowed its action or is still deciding, and one that denied a command or
   * a file change whose call has its row in the log (`calls`, callIds), which says itself that it was declined. A
   * review that denied any other action, which has no row of its own, or that ended without a decision keeps its row;
   * every review stays in its turn's Auto-review stats, and a denied one in /approve.
   */
  function quietReview(it, calls) {
    if (!it || it.kind !== 'other' || !REVIEW_KIND.test(String(it.otherKind || ''))) return false;
    if (it.state !== 'error') return true;
    const target = DECLINED_ROW.test(String(it.title || '').trim()) ? reviewTarget(it) : '';
    return !!target && !!calls && calls.has(target);
  }
  /*
   * A command automatic review declined, as Codex's page draws it, whose review has no row of its own (quietReview):
   * one row, a shield, "Command declined by auto-review: " and the line the command was handed to its shell as, folded,
   * opening on that line and, under "Why it was denied", the reviewer's rationale ("No denial reason was provided" for
   * none). { command, why } of the declined command `it` whose review is among `items` (its record's targetItemId the
   * call's toolId), or null: for any other call, and for a command the user declined, which no review names.
   */
  const AUTO_DECLINED = 'Command declined by auto-review: ';
  const WHY_DENIED = 'Why it was denied';
  const NO_RATIONALE = 'No denial reason was provided';
  const COMMAND_DECLINED_ROW = /^Command declined by auto-review:/;
  function autoDeclined(it, items) {
    if (!declinedCommand(it) || it.toolId == null) return null;
    const id = String(it.toolId);
    const reviews = (Array.isArray(items) ? items : []).filter((r) => r && r.kind === 'other' && REVIEW_KIND.test(String(r.otherKind || ''))
      && r.state === 'error' && COMMAND_DECLINED_ROW.test(String(r.title || '').trim()) && reviewTarget(r) === id);
    const review = reviews[reviews.length - 1];
    if (!review) return null;
    const lines = String(review.text || '').split('\n');
    const why = (lines[0] && lines[0].trim() === WHY_DENIED ? lines.slice(1) : lines).join('\n').trim();
    return { command: rawCommand(inputOf(it.input)), why: why || NO_RATIONALE };
  }
  /*
   * Whether the page draws no row for `it`: a sleep, which Codex's page leaves out of the log whatever its settings, and
   * an automatic review's row that Codex's page draws no row of (quietReview; `calls` the calls the log has rows of). A
   * plan update is a row with its list, as the Claude Code panel's new look draws a list of todos, and a reasoning
   * summary a thinking row (chat.js paintThought).
   */
  function unshown(it, calls) {
    return isSleep(it) || quietReview(it, calls) || reviewElsewhere(it);
  }
  /* A review started in a conversation of its own (reviewDelivery 'detached'): Codex's page adds nothing to the
     conversation it was asked from. Its row is not drawn; it still opens the review's conversation (paintReviewChat). */
  function reviewElsewhere(it) {
    return !!it && it.kind === 'other' && it.otherKind === 'review' && typeof it.reviewChat === 'string' && !!it.reviewChat;
  }
  /* The turns the user stopped: their figures say so. */
  function stoppedTurns(items) {
    return new Set((Array.isArray(items) ? items : []).filter((it) => it && it.kind === 'figures' && it.turn != null && it.reason === 'aborted').map((it) => it.turn));
  }
  /* Whether `it` is what this page writes under a turn the user stopped and Codex's page does not: the note that it
     stopped, and the turn's figures (time, context, model), which Codex's page writes over a reply only. `stopped` are
     stoppedTurns'. */
  const STOPPED_NOTE = 'Stopped.';
  function stopNote(it, stopped) {
    if (!it || !stopped || !stopped.has(it.turn)) return false;
    return (it.kind === 'notice' && String(it.text || '').trim() === STOPPED_NOTE) || it.kind === 'figures';
  }
  /* ---------- the safer suggestions after a refusal ---------- */

  /* The row of Codex's safer suggestions for a turn it refused for a safety reason (src/engines/codex/approvals.js
     recourseRow), and Codex's page's words around them. */
  const RECOURSE_KIND = 'safetyRecourse';
  const RECOURSE_WORDS = Object.freeze({
    loading: 'I can’t help with this request. Preparing alternative suggestions…',
    intro: 'Here are a few ways I can help. Choose an option to start a new chat with your earlier context.',
  });
  /* Where "apply for Daybreak" goes, as the stop banner's same words go (codex-composer.js STOP_BANNERS). */
  const DAYBREAK_PAGE = 'https://chatgpt.com/cyber';
  /* Each topic as Codex's page words it: what the refusal was about, and what Codex can give an overview of instead.
     A topic not listed is worded as the domain's last one. */
  const RECOURSE_TOPICS = Object.freeze({
    bio: Object.freeze({
      biological_agent_access_and_safeguards: ['access to biological materials and related safety controls', 'access processes and safeguards'],
      biological_agent_growth_or_production: ['growing or producing biological agents', 'the science and safety considerations'],
      risky_biological_experimentation_or_modification: ['biological experimentation or modification that could pose safety risks', 'the research goals and safety considerations'],
      harmful_biological_exposure_or_release: ['biological exposure or release that could cause harm', 'the risks, prevention, and response'],
      risky_biological_activities: ['biological activities that could pose safety risks', 'biological research and safety considerations'],
    }),
    cyber: Object.freeze({
      unauthorized_account_or_system_access: ['access to accounts or systems beyond permitted scope', 'account security and recovery'],
      high_risk_cybersecurity_tools: ['system disruption or the development of high-risk cyber tools', 'system protection and incident recovery'],
      sensitive_data_or_private_communications: ['sensitive data collection or private communications monitoring', 'data protection and privacy safeguards'],
      software_vulnerabilities_or_security_weaknesses: ['capability or technique development for bypassing security controls', 'safe assessment and remediation'],
      risky_cybersecurity_activities: ['cyber activities that pose security or safety risks', 'cybersecurity fundamentals and defensive best practices'],
    }),
  });
  /* How each source begins the explanation, and what it offers before the overview, by domain. */
  const RECOURSE_OPENINGS = Object.freeze({
    bio: Object.freeze({
      user_request: 'We take extra caution with requests involving', assistant_response: 'We take extra caution when a response would provide information about',
      file_content: 'We take extra caution when content from a file involves', web_search_result: 'We take extra caution when a web search result contains information about',
      other_tool: 'We take extra caution when content involves',
    }),
    cyber: Object.freeze({ user_request: 'We take extra caution with requests that could enable', assistant_response: 'We take extra caution when a response could enable' }),
  });
  const CYBER_OTHER_OPENING = 'We take extra caution when content could enable';
  const BIO_OFFERS = Object.freeze({ file_content: 'You can continue without this file or ask', web_search_result: 'You can retry without web search or ask' });
  /*
   * The suggestions' row read: { turnId, status, domain, topic, source, suggestions: [{ label, promptText }] }, status
   * 'loading' while Codex makes them, 'result' once they are there, and 'fallback' for a row that was still 'loading'
   * when its turn ended, which Codex's page then draws no more of; null for any other row.
   */
  function recourseOf(it) {
    if (!it || it.kind !== 'other' || it.otherKind !== RECOURSE_KIND) return null;
    let d = it.detail;
    try { d = typeof d === 'string' && d.trim() ? JSON.parse(d) : d; } catch (_) { d = null; }
    const r = d && typeof d === 'object' && d.recourse && typeof d.recourse === 'object' ? d.recourse : null;
    if (!r || !RECOURSE_TOPICS[r.domain]) return null;
    const turnId = String(d.turnId || '');
    if (r.status === 'loading') return { turnId, status: it.state === 'running' ? 'loading' : 'fallback', domain: r.domain };
    if (r.status !== 'result' || !Array.isArray(r.suggestions)) return null;
    return { turnId, status: 'result', domain: r.domain, topic: String(r.topic || ''), source: String(r.source || ''),
      suggestions: r.suggestions.filter((s) => s && typeof s.label === 'string' && typeof s.promptText === 'string').map((s) => ({ label: s.label, promptText: s.promptText })) };
  }
  /*
   * The explanation of a refusal, as Codex's page words it for Codex by its domain, topic and source, with Daybreak's
   * application as Codex's page offers it there (every request may apply): [parts], each a string or { link, href }. For
   * biology Codex's page names Trusted Access without a link while it has no address to apply at, as it has none here.
   */
  function recourseText(domain, topic, source) {
    const topics = RECOURSE_TOPICS[domain] || RECOURSE_TOPICS.bio;
    const words = topics[topic] || Object.values(topics)[Object.keys(topics).length - 1];
    if (domain === 'cyber') {
      const opening = RECOURSE_OPENINGS.cyber[source] || CYBER_OTHER_OPENING;
      return [`${opening} ${words[0]}. You can ask Codex for an overview of ${words[1]} instead. If you’re doing authorized security work, `,
        { link: 'apply for Daybreak', href: DAYBREAK_PAGE }, ' to get broader access.'];
    }
    const opening = RECOURSE_OPENINGS.bio[source] || RECOURSE_OPENINGS.bio.other_tool;
    const offer = BIO_OFFERS[source] || 'You can ask';
    return [`${opening} ${words[0]}. ${offer} Codex for an overview of ${words[1]} instead. Eligible researchers can apply for Trusted Access.`];
  }
  /* A suggestion's label as Codex's page draws it: its bold and italics as such, anything else as written: [{ text,
     strong?, em? }]. */
  function recourseLabel(label) {
    const out = [];
    const re = /\*\*([^*\n]+)\*\*|__([^_\n]+)__|\*([^*\n]+)\*|_([^_\n]+)_/g;
    const text = String(label || '');
    let at = 0;
    let m;
    while ((m = re.exec(text))) {
      if (m.index > at) out.push({ text: text.slice(at, m.index) });
      if (m[1] != null || m[2] != null) out.push({ text: m[1] != null ? m[1] : m[2], strong: true });
      else out.push({ text: m[3] != null ? m[3] : m[4], em: true });
      at = m.index + m[0].length;
    }
    if (at < text.length) out.push({ text: text.slice(at) });
    return out;
  }
  /*
   * What the log shows of the suggestions, as Codex's page shows them for the conversation's latest turn only: { shown,
   * blocked }, `shown` the ids of the rows of suggestions drawn (one being made or there, of a turn nothing came after:
   * no message of yours and no row of another turn) and `blocked` their turns, of which the log then draws your message
   * and the suggestions alone, as Codex's page draws a turn it refused.
   */
  function recourseShown(items) {
    const list = Array.isArray(items) ? items : [];
    const shown = new Set();
    const blocked = new Set();
    list.forEach((it, i) => {
      const r = recourseOf(it);
      if (!r || r.status === 'fallback') return;
      const later = list.slice(i + 1).some((x) => x && (x.kind === 'user' || (x.turn != null && x.turn !== it.turn)));
      if (later) return;
      shown.add(it.id);
      if (it.turn != null) blocked.add(it.turn);
    });
    return { shown, blocked };
  }
  /* Whether the log leaves `it` out for the suggestions (`state`, recourseShown's): a row of suggestions it does not
     show, and in a turn it shows suggestions of, any row but your message and those suggestions. */
  function recourseOut(it, state) {
    if (!it || !state) return false;
    if (it.kind === 'other' && it.otherKind === RECOURSE_KIND) return !state.shown.has(it.id);
    return it.turn != null && state.blocked.has(it.turn) && it.kind !== 'user';
  }

  /*
   * The images a turn looked at, as Codex's page shows them: one gallery of all the images the turn looked at since
   * your message, where the first of them was looked at: [{ key, ids }], `ids` the rows of the images in order. A
   * look at an image that shows nothing (a hidden row) is not one of them.
   */
  function imageGalleries(items) {
    const out = [];
    let gallery = null;
    for (const it of Array.isArray(items) ? items : []) {
      if (!it || !it.id) continue;
      if (it.kind === 'user' || (gallery && it.turn !== gallery.turn)) gallery = null;
      if (!(it.kind === 'tool' && it.name === 'read' && it.hidden !== true)) continue;
      if (gallery) { gallery.ids.push(it.id); continue; }
      gallery = { key: `i:${it.id}`, turn: it.turn, ids: [it.id] };
      out.push(gallery);
    }
    return out.map((g) => ({ key: g.key, ids: g.ids }));
  }
  /* The words of a gallery's row: Viewed an image, Viewed N images. */
  const galleryWords = (n) => (n === 1 ? 'Viewed an image' : `Viewed ${n} images`);
  /* A value as JSON laid out with two spaces, as Codex's page shows a tool's structured result. */
  const prettyJson = (v) => { try { return JSON.stringify(v, null, 2) || 'null'; } catch (_) { return ''; } };
  /* A content block's annotations as Codex's page lists them under it: "Annotations: audience=user; priority=0.5". */
  function annotationsLine(a) {
    if (!a || typeof a !== 'object') return '';
    const parts = [];
    if (Array.isArray(a.audience) && a.audience.length) parts.push(`audience=${a.audience.join(', ')}`);
    if (a.priority != null) parts.push(`priority=${String(a.priority)}`);
    if (a.lastModified != null) parts.push(`lastModified=${a.lastModified}`);
    return parts.length ? `Annotations: ${parts.join('; ')}` : '';
  }
  /*
   * An MCP call's result as Codex's page shows it under the call (its content blocks, display.mcp, from the engine):
   * { error } for one that failed, its error's words; else { blocks, json, empty }: `blocks` each a block of its own
   * kind ({ kind: 'text', text } with its annotations' line after the words; 'image' with its picture's data address;
   * 'audio', which this page cannot play; 'link', "Read <its name>"; 'resource', its URI, MIME type and content;
   * 'other', the block as JSON), `json` the structured result laid out, or the one text block when it is JSON (which
   * then stands for it), `empty` when there is neither: "Tool returned no content". Null for a call whose blocks the
   * engine did not give, whose output chat.js shows as it is.
   */
  const NO_CONTENT = 'Tool returned no content';
  const IMAGE_ALT = 'Image returned by tool';
  const AUDIO_UNAVAILABLE = 'Audio unavailable';
  function mcpResult(item) {
    const it = item && typeof item === 'object' ? item : {};
    if (!it.mcp || it.state === 'running') return null;
    if (it.state === 'error') return { error: String(it.result || '') };
    const d = it.display && it.display.mcp && typeof it.display.mcp === 'object' ? it.display.mcp : null;
    if (!d) return null;
    const content = (Array.isArray(d.content) ? d.content : []).filter((b) => b && typeof b === 'object');
    const structured = d.structuredContent != null ? prettyJson(d.structuredContent) : null;
    let single = null;
    if (content.length === 1 && content[0].type === 'text' && content[0].annotations == null) {
      const t = String(content[0].text || '').trim();
      if (t[0] === '{' || t[0] === '[') { try { single = prettyJson(JSON.parse(t)); } catch (_) { single = null; } }
    }
    const json = structured != null ? structured : single;
    const shown = single != null && single === json ? [] : content;
    const blocks = shown.map((b) => {
      const ann = annotationsLine(b.type === 'resource' ? b.resource && b.resource.annotations : b.annotations);
      switch (b.type) {
        case 'text': return { kind: 'text', text: ann ? `${String(b.text || '')}\n${ann}` : String(b.text || '') };
        case 'image': return { kind: 'image', src: typeof b.data === 'string' && b.data ? `data:${b.mimeType || 'image/png'};base64,${b.data}` : '', alt: IMAGE_ALT, note: ann };
        case 'audio': return { kind: 'audio', text: AUDIO_UNAVAILABLE, note: ann };
        case 'resource_link': return { kind: 'link', text: `Read ${b.title || b.name || b.uri || ''}`.trim(), note: ann };
        case 'resource': {
          const r = b.resource && typeof b.resource === 'object' ? b.resource : {};
          return { kind: 'resource', uri: String(r.uri || ''), mimeType: r.mimeType ? String(r.mimeType) : '', content: r.text != null ? String(r.text) : r.blob != null ? String(r.blob) : '', note: ann };
        }
        default: return { kind: 'other', text: prettyJson(b) };
      }
    });
    return { blocks, json, empty: !blocks.length && json == null };
  }
  /* The raw output of an MCP call, as Codex's page opens it from the button at its result's foot: its heading, "Raw
     <server>.<tool> tool call output", and the call's id, invocation, time and result as JSON. */
  function rawOutput(item) {
    const it = item && typeof item === 'object' ? item : {};
    const m = it.mcp || {};
    const d = it.display && it.display.mcp && typeof it.display.mcp === 'object' ? it.display.mcp : null;
    const args = inputOf(it.input);
    const result = it.state === 'error' ? { type: 'error', error: String(it.result || '') }
      : { type: 'success', content: d && Array.isArray(d.content) ? d.content : [{ type: 'text', text: String(it.result || '') }], ...(d && d.structuredContent != null ? { structuredContent: d.structuredContent } : {}) };
    const durationMs = Number(it.doneAt) > 0 && Number(it.at) > 0 ? Math.max(0, Number(it.doneAt) - Number(it.at)) : null;
    return { heading: `Raw ${m.server || ''}.${m.tool || ''} tool call output`,
      json: prettyJson({ callId: it.toolId || it.id || '', invocation: { server: m.server || '', tool: m.tool || '', arguments: args }, durationMs, result }) };
  }

  /* A compaction's line in Codex's words: Compacting context while it runs, Context automatically compacted or Context
     compacted once done, Compaction interrupted when it did not finish. In the everyday detail mode (`prose`) Codex's
     page speaks of optimizing the conversation: Optimizing the conversation, Optimized the conversation, Optimization
     interrupted; one asked for is Context compacted in both. One that has run LONG_COMPACTION ms (from the item's time,
     when it started, to `now`) says so after its words, " · This can take a few minutes", as Codex's page reassures
     the user then. */
  const LONG_COMPACTION = 10000;
  const LONG_WORDS = ' \u00b7 This can take a few minutes';
  const longCompaction = (it, now) => it.status === 'running' && Number(it.at) > 0 && Number(now) - Number(it.at) >= LONG_COMPACTION;
  function compactionWords(item, { prose = false, now = Date.now() } = {}) {
    const it = item && typeof item === 'object' ? item : {};
    if (it.status === 'running') return `${prose ? 'Optimizing the conversation' : 'Compacting context'}${longCompaction(it, now) ? LONG_WORDS : ''}`;
    if (it.status === 'completed') return it.trigger === 'manual' ? 'Context compacted' : prose ? 'Optimized the conversation' : 'Context automatically compacted';
    return prose ? 'Optimization interrupted' : 'Compaction interrupted';
  }
  /* A sub-agent's line, as Codex's page writes what it did: "Verify totals finished", "… started working", "… failed",
     "… stopped"; `child` is the view model's subagent ({ title, status, said }). Its words follow `said`: a sub-agent
     stopped once its parent's turn was over has no line of its own on Codex's page, so its line keeps what it said. */
  /* Interrupted and unavailable (one Codex could not find) are words of their own, as Codex's page has them; a message
     a sub-agent sent (`said` 'message') is a line of its own: Sent message to <its name>, Sent message to parent for
     one without a name. */
  const CHILD_WORDS = Object.freeze({ running: 'started working', done: 'finished', failed: 'failed', stopped: 'stopped', interrupted: 'interrupted',
    unavailable: 'unavailable', updated: 'updated' });
  function childLine(child) {
    const c = child && typeof child === 'object' ? child : {};
    const title = String(c.title || '').trim();
    if (c.said === 'message') return title ? `Sent message to ${title}` : 'Sent message to parent';
    return `${title || 'Agent'} ${CHILD_WORDS[c.said || c.status] || 'updated'}`;
  }

  /* Whether an other row's detail is shown: automatic review's is the review's own record, which Codex's page does not
     show. */
  const otherDetailShown = (item) => !(item && REVIEW_KIND.test(String(item.otherKind || '')));
  /*
   * An automatic review's row as Codex's page draws it: { action, sub, warn, running, explain, command, denied }. The
   * row says the action reviewed (`action`); under it the review's verdict (`sub`, "Auto-review approved"), which
   * opens on what explains it (`explain`, the reviewer's rationale, else the outcome's sentence), its words in the
   * warning's colour for a high risk denied (`warn`) and shimmering while it runs; for a command or a file change the
   * review denied (the engine titles it "Command declined by auto-review: …"), "Requires explicit authorization", with
   * "because this action is considered high risk" for a high risk one, which opens on why it was denied; and for a
   * command, the command in a box (`command`). The engine gives the action as the first line of the row's words and
   * the explanation after it; the review's record (detail) says its risk and the command.
   */
  const AUTHORIZATION = 'Requires explicit authorization';
  const AUTHORIZATION_HIGH = 'Requires explicit authorization because this action is considered high risk';
  function reviewView(item) {
    const it = item && typeof item === 'object' ? item : {};
    if (!REVIEW_KIND.test(String(it.otherKind || ''))) return null;
    let record = null;
    try { record = typeof it.detail === 'string' && it.detail.trim() ? JSON.parse(it.detail) : it.detail && typeof it.detail === 'object' ? it.detail : null; } catch (_) { record = null; }
    const action = record && record.action && typeof record.action === 'object' ? record.action : {};
    const review = record && record.review && typeof record.review === 'object' ? record.review : {};
    const title = String(it.title || '').trim();
    const lines = String(it.text || '').split('\n');
    const high = String(review.riskLevel || '').toLowerCase() === 'high';
    const command = action.type === 'command' ? String(action.command || '') : action.type === 'execve'
      ? [action.program, ...(Array.isArray(action.argv) ? action.argv.slice(1) : [])].filter(Boolean).join(' ') : '';
    if (DECLINED_ROW.test(title)) {
      return { action: title.replace(DECLINED_ROW, '') || title, sub: high ? AUTHORIZATION_HIGH : AUTHORIZATION, warn: false, running: false,
        explain: lines.join('\n').trim(), command, denied: true };
    }
    const first = lines[0] && lines[0].trim() ? lines[0].trim() : title;
    return { action: first, sub: title, warn: high && (review.status === 'denied' || /^Auto-review denied/.test(title)), running: it.state === 'running',
      explain: lines.slice(1).join('\n').trim(), command, denied: false };
  }

  /* The rows Codex's page draws as a line across the log with its words in the middle and an ⓘ, whose tip says more: a
     model changed between turns, and a request routed to another model (with Codex's warning when it says why). */
  const MODEL_CHANGE_TIP = 'Switching models mid-chat may affect response quality and compact context';
  function dividerOf(item) {
    const it = item && typeof item === 'object' ? item : {};
    const title = String(it.title || '').trim();
    if (it.otherKind === 'modelChanged') return { text: title, tip: MODEL_CHANGE_TIP };
    if (it.otherKind === 'model/rerouted') return { text: title, tip: String(it.text || '').trim() };
    return null;
  }
  /* A request routed to another model to reduce the risk of cyber abuse ends its line with a button, whose tip says so
     and where to ask for a review, the address a link, as Codex's page has it: { label, lines: [[text | { link, href }]] },
     `label` the button's name (the tip's first line), or null for a line without that warning. */
  const REVIEW_LINK = 'chatgpt.com/cyber';
  function reroutedWarning(item) {
    const it = item && typeof item === 'object' ? item : {};
    const text = it.otherKind === 'model/rerouted' ? String(it.text || '').trim() : '';
    if (!text) return null;
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    return {
      label: lines[0],
      lines: lines.map((l) => {
        const at = l.indexOf(REVIEW_LINK);
        return at < 0 ? [l] : [l.slice(0, at), { link: REVIEW_LINK, href: `https://${REVIEW_LINK}` }, l.slice(at + REVIEW_LINK.length)].filter((p) => p !== '');
      }),
    };
  }

  /* The line a turn draws while Codex reconnects to the model, as Codex's page draws it in the log: Reconnecting 2/5,
     Server is busy, reconnecting 2/5 when the server is overloaded, else Codex's message as it is; the next reconnect
     of the turn takes the same line. `retry` is the head's (the view model's retry: attempt, error, and, when the engine
     gives them, maxAttempts, serverBusy, details, message). { text, details } or null. Without maxAttempts the count is
     read from Codex's message, as Codex's page reads it. */
  const RECONNECT = /Reconnecting(?:\.\.\.)?\s+(\d+)\/(\d+)/;
  function reconnectWords(retry) {
    const r = retry && typeof retry === 'object' ? retry : null;
    if (!r || !(Number(r.attempt) > 0)) return null;
    const said = String(r.message || '').trim();
    const error = String(r.error || '').trim();
    const read = RECONNECT.exec(said || error);
    const n = Number(r.maxAttempts) > 0 ? Number(r.attempt) : read ? Number(read[1]) : null;
    const m = Number(r.maxAttempts) > 0 ? Number(r.maxAttempts) : read ? Number(read[2]) : null;
    const progress = n != null && m != null ? `${n}/${m}` : '';
    const text = r.serverBusy === true ? `Server is busy, reconnecting${progress ? ` ${progress}` : ''}`
      : progress ? `Reconnecting ${progress}` : said || error.split('\n')[0];
    const details = typeof r.details === 'string' ? r.details.trim() : '';
    return text ? { text, details } : null;
  }
  /* Whether a notice is the error a turn ended with because the server was busy (the view model's errorKind
     serverBusy), under which Codex's page offers to retry the turn while it is the conversation's last. */
  const busyNotice = (item) => !!item && item.kind === 'notice' && item.errorKind === 'serverBusy';
  /* The error a turn ended with because Codex is not signed in (the view model's errorKind auth). */
  const authNotice = (item) => !!item && item.kind === 'notice' && item.errorKind === 'auth';
  const AUTH_WORDS = 'Codex is not signed in.';
  /* Whether the host's reading of how Codex is signed in ('cxChromeAuth', chat/src/host/codex-chrome.js authForPage)
     says it is: read, and either Codex takes no OpenAI sign-in or it has one, as the header's Settings menu offers no
     Sign in with ChatGPT then (codex-chrome.js settingsRows). */
  const OPENAI_SIGN_INS = Object.freeze(['chatgpt', 'apiKey', 'personalAccessToken']);
  const signedInReading = (m) => !!m && typeof m === 'object' && m.read === true
    && !(m.required === true && m.openAIAuth !== true && !OPENAI_SIGN_INS.includes(m.kind));

  /*
   * What a folded aside says on its one line, as Codex Plus folded a hook's feedback and a notice: a notice shows its
   * sender ("Agent Tower notice: ", "Codex Plus notice: " for one Codex Plus left in the conversation) and its lines, a
   * hook's feedback only its lines. The lines are joined by " · ", without list marks, empty lines or the sessions'
   * keys in brackets. Every label of NOTICE_LABELS folds this way, so different kinds of notice look alike on one
   * page. null for an aside folded otherwise, and for Agent Tower's own notices, to a supervisor and to any
   * conversation (towerNotice), which every agent's page draws as Agent Tower's card.
   */
  const NOTICE_LABEL = 'Agent Tower notice';
  const NOTICE_LABELS = /^(?:Agent Tower notice|Codex Plus notice|(?:Supervisor|Steward) notice from .+)$/;
  const SESSION_KEY = /\s\((?:codex:|opencode(?:-plus)?:|claude:|antigravity:)?(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|ses_[0-9A-Za-z]+)\)/g;
  /* Whether chat.js draws `item` as Agent Tower's card (its fillAside, which matches ChatPage.TOWER_CARD): a line
     from the program with such a label. The tests require chat.js; the page loads it after this file, so it is read
     when an aside is drawn. */
  function towerNotice(item) {
    const P = typeof module === 'object' && module.exports ? require('./chat.js')
      : typeof self !== 'undefined' && self.ChatPage ? self.ChatPage : null;
    return !!item && item.system === true && !!P && P.TOWER_CARD instanceof RegExp && P.TOWER_CARD.test(String(item.label || ''));
  }
  function asideFold(item) {
    const label = String((item && item.label) || '');
    if (towerNotice(item)) return null;
    const notice = NOTICE_LABELS.test(label);
    if (label !== 'Hook feedback' && !notice) return null;
    const kept = String((item && item.text) || '').replace(SESSION_KEY, '').split(/\r?\n/).map((l) => l.trim().replace(/^[-*]\s+/, '')).filter(Boolean);
    return `${notice ? `${label}: ` : ''}${kept.join(' · ')}`;
  }

  /* A time in full, as Codex's page writes it in the tip of the time under a reply: "Tuesday, November 10, 2026 at
     2:05:33 AM UTC". */
  function fullTime(ms) {
    const t = Number(ms);
    if (!Number.isFinite(t) || t <= 0) return '';
    try { return new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeStyle: 'long' }).format(new Date(t)); } catch (_) { return new Date(t).toString(); }
  }

  /* ---------- requests, in the place of the message box ---------- */

  /* What the everyday detail mode (`prose`) changes in a request, as Codex's page draws it there: { command, reason,
     edit }. `command` for a command's (headed Terminal by the engine), which offers no rule for similar commands;
     `reason` when its question is a reason Codex gave, not the engine's own question; `edit` for a file change's,
     which shows no diff. */
  const OWN_QUESTION = /^(?:Allow Codex to run this command\?|Do you want .+ to run this command\?)$/;
  function everydayRequest(req, prose) {
    const r = req && typeof req === 'object' ? req : {};
    const heading = String(r.heading || '').trim();
    const title = String(r.title || '').trim();
    const command = !!prose && heading === 'Terminal';
    return { command, reason: command && !!title && !OWN_QUESTION.test(title), edit: !!prose && heading === 'Edit files' };
  }
  /*
   * A Codex request's question as the Claude Code panel's new look asks it (chat.js puts these over its own request
   * lines): { label, tool, desc } for a command's, "Allow this command?" with the reason Codex gave under the command
   * (none for the engine's own question); { label, tool } for a file change's, "Make this edit to <file>?" for one file
   * and "Make these edits?" for several; for Codex asking for permissions (request_permissions), its question, with
   * nothing under it that says the question again (what) and the reason Codex gave on the grey line under it (desc), as
   * Codex's page asks it, not in a box (detail); { label, tool } for any other headed by Codex's question, that
   * question itself. Null for a request with neither a command nor a question.
   * A subagent's request (`from`, { title }) uses Codex's wording, which names the subagent, and is marked
   * `actor`: "Do you want <it> to run this command?", "Allow <it> to edit <file>?" ("the following files" for several).
   */
  function askWords(req, from) {
    const r = req && typeof req === 'object' ? req : {};
    const heading = String(r.heading || '').trim();
    const title = String(r.title || '').trim();
    const actor = from && typeof from === 'object' ? String(from.title || '').trim() : '';
    if (String(r.command || '').trim()) {
      const desc = title && !OWN_QUESTION.test(title) ? title : '';
      return actor ? { label: `Do you want ${actor} to run this command?`, tool: '', desc, actor: true } : { label: 'Allow this command?', tool: '', desc };
    }
    /* Codex's own question for a subagent's request names it already ("Allow <it> to connect to …?"). */
    const names = !!actor && title.includes(actor);
    if (asksPermissions(r) && title) return { label: title, tool: '', what: '', mono: false, desc: String(r.detail || '').trim(), detail: '', ...(names ? { actor: true } : {}) };
    if (heading === 'Edit files' || r.kind === 'edit') {
      const files = Array.isArray(r.files) ? r.files.filter((f) => f && typeof f.path === 'string' && f.path) : [];
      const many = files.length > 1 || /\bthe following files\?$/.test(title);
      const path = typeof r.path === 'string' && r.path ? r.path : files.length ? files[0].path : '';
      if (actor) return !many && path ? { label: `Allow ${actor} to edit`, tool: `${baseName(path)}?`, actor: true } : { label: `Allow ${actor} to edit the following files?`, tool: '', actor: true };
      if (!many && path) return { label: 'Make this edit to', tool: `${baseName(path)}?` };
      return { label: 'Make these edits?', tool: '' };
    }
    if (title) return { label: title, tool: '', ...(names ? { actor: true } : {}) };
    return null;
  }
  /* The signal before a line of reconnects, as Codex's page draws it, which this page draws itself (no codicon is one):
     a dot under three arcs widening upwards, in lines, on a 16px grid. */
  const SIGNAL = 'cx-signal';
  /* The icon Codex's page puts before the words of a row of images looked at, one or several alike: a photo, with a sun
     and a hill in it, over a card tilted the other way, in a 16px frame drawn at 14px as the codicons beside it are. */
  const PHOTOS_SVG = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round">'
    + '<path transform="translate(10.75 6.45) rotate(8)" d="M-4.1-1.06V-2A2.1 2.1 0 0 1-2-4.1H2A2.1 2.1 0 0 1 4.1-2V2A2.1 2.1 0 0 1 2 4.1H1.25"/>'
    + '<g transform="translate(6.2 10.05) rotate(-8)"><rect x="-4.1" y="-4.1" width="8.2" height="8.2" rx="2.1"/><path d="M-4.1 1.9-2.6 0.25A1.4 1.4 0 0 1-0.6 0.15L3.35 3.61"/>'
    + '<circle cx="1.35" cy="-2" r="1.1" fill="currentColor" stroke="none"/></g></g></svg>';
  const SIGNAL_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.05" stroke-linecap="round">'
    + '<path d="M6.16 11.66A2.6 2.6 0 0 1 9.84 11.66M4.32 9.82A5.2 5.2 0 0 1 11.68 9.82M2.48 7.98A7.8 7.8 0 0 1 13.52 7.98"/>'
    + '<circle cx="8" cy="13.5" r="0.9" fill="currentColor" stroke="none"/></g></svg>';
  /* Codex's hook icon before the Hook feedback link under a hook's feedback (paintAside): a filled hook with its eye at
     the top and its two barbs curving up from the bend, in Codex's 16px frame. */
  /* The Hook feedback row's copy button uses Codex's Copy message icon, two squares one over the other (its 21px frame
     drawn at 16px). */
  const COPY_SVG = '<svg width="16" height="16" viewBox="0 0 21 21" fill="none" aria-hidden="true" focusable="false"><path d="M13.468 11.1216C13.468 10.4107 13.468 9.91717 13.4367 9.53369C13.4137 9.25191 13.3758 9.0622 13.3244 8.91846L13.2687 8.78858C13.1148 8.48652 12.8803 8.23344 12.593 8.05713L12.466 7.98584C12.308 7.90546 12.0963 7.84854 11.7209 7.81787C11.3374 7.78656 10.8439 7.78662 10.133 7.78662H7.29999C6.58895 7.78662 6.09562 7.78654 5.7121 7.81787C5.43015 7.84091 5.24064 7.87872 5.09686 7.93018L4.96698 7.98584C4.66487 8.13977 4.41184 8.37419 4.23554 8.66162L4.16522 8.78858C4.08477 8.94657 4.02794 9.15811 3.99725 9.53369C3.96594 9.91718 3.96503 10.4107 3.96503 11.1216V13.9546C3.96503 14.6656 3.96592 15.159 3.99725 15.5425C4.02796 15.9182 4.08471 16.1296 4.16522 16.2876L4.23554 16.4136C4.41185 16.7012 4.66472 16.9353 4.96698 17.0894L5.09686 17.146C5.24061 17.1974 5.43024 17.2343 5.7121 17.2573C6.09562 17.2887 6.58895 17.2896 7.29999 17.2896H10.133C10.8439 17.2896 11.3374 17.2886 11.7209 17.2573C12.0965 17.2266 12.308 17.1698 12.466 17.0894L12.593 17.019C12.8804 16.8427 13.1148 16.5897 13.2687 16.2876L13.3244 16.1577C13.3759 16.0139 13.4137 15.8244 13.4367 15.5425C13.468 15.159 13.468 14.6656 13.468 13.9546V11.1216ZM14.798 13.1196C15.2528 13.118 15.6011 13.1147 15.8879 13.0913C16.2634 13.0606 16.475 13.0038 16.633 12.9233L16.759 12.8521C17.0466 12.6757 17.2808 12.4228 17.4348 12.1206L17.4914 11.9907C17.5428 11.847 17.5797 11.6572 17.6027 11.3755C17.634 10.992 17.6349 10.4985 17.6349 9.7876V6.95459C17.6349 6.24355 17.6341 5.75022 17.6027 5.3667C17.5797 5.08484 17.5428 4.89522 17.4914 4.75147L17.4348 4.62158C17.2807 4.31933 17.0466 4.06645 16.759 3.89014L16.633 3.81982C16.475 3.73932 16.2636 3.68256 15.8879 3.65186C15.5044 3.62052 15.011 3.61963 14.3 3.61963H11.467C10.7561 3.61963 10.2626 3.62054 9.87909 3.65186C9.59738 3.67487 9.40759 3.71179 9.26386 3.76318L9.13397 3.81982C8.83175 3.97382 8.57885 4.20802 8.40253 4.49561L8.33124 4.62158C8.25079 4.77957 8.19396 4.99114 8.16327 5.3667C8.13984 5.65352 8.13561 6.00178 8.13397 6.45654H10.133C10.822 6.45654 11.3791 6.4559 11.8293 6.49268C12.2873 6.5301 12.6937 6.6093 13.0705 6.80127L13.2883 6.92334C13.7839 7.22739 14.1878 7.66313 14.4533 8.18408L14.5197 8.32666C14.6642 8.66318 14.7291 9.02433 14.7619 9.42529C14.7987 9.8755 14.798 10.4326 14.798 11.1216V13.1196ZM18.965 9.7876C18.965 10.4766 18.9657 11.0337 18.9289 11.4839C18.8961 11.8848 18.8311 12.246 18.6867 12.5825L18.6203 12.7251C18.3548 13.246 17.9509 13.6818 17.4553 13.9858L17.2365 14.1079C16.8599 14.2998 16.4541 14.3791 15.9963 14.4165C15.6592 14.444 15.2624 14.4481 14.7951 14.4497C14.7935 14.917 14.7894 15.3138 14.7619 15.6509C14.7292 16.0516 14.664 16.4122 14.5197 16.7485L14.4533 16.8911C14.1878 17.4122 13.7841 17.8487 13.2883 18.1528L13.0705 18.2749C12.6937 18.4669 12.2873 18.5461 11.8293 18.5835C11.3791 18.6203 10.822 18.6196 10.133 18.6196H7.29999C6.6109 18.6196 6.05394 18.6203 5.6037 18.5835C5.20305 18.5508 4.84233 18.4855 4.50604 18.3413L4.36347 18.2749C3.84243 18.0094 3.40584 17.6056 3.10175 17.1099L2.97968 16.8911C2.78787 16.5145 2.70849 16.1087 2.67108 15.6509C2.6343 15.2006 2.63495 14.6437 2.63495 13.9546V11.1216C2.63495 10.4326 2.63431 9.8755 2.67108 9.42529C2.7085 8.96729 2.78771 8.56084 2.97968 8.18408L3.10175 7.96631C3.40585 7.47049 3.84235 7.06679 4.36347 6.80127L4.50604 6.73486C4.84236 6.59059 5.20302 6.52542 5.6037 6.49268C5.9405 6.46516 6.33707 6.4601 6.80389 6.4585C6.8055 5.99167 6.81056 5.5951 6.83807 5.2583C6.87549 4.80047 6.95482 4.39471 7.14667 4.01807L7.26874 3.79932C7.5728 3.30371 8.00855 2.89973 8.52948 2.63428L8.67206 2.56787C9.00854 2.42345 9.36978 2.35844 9.77069 2.32568C10.2209 2.28891 10.778 2.28955 11.467 2.28955H14.3C14.9891 2.28955 15.546 2.2889 15.9963 2.32568C16.4541 2.3631 16.8599 2.44247 17.2365 2.63428L17.4553 2.75635C17.951 3.06044 18.3548 3.49703 18.6203 4.01807L18.6867 4.16065C18.8309 4.49694 18.8962 4.85765 18.9289 5.2583C18.9657 5.70854 18.965 6.2655 18.965 6.95459V9.7876Z" fill="currentColor"/></svg>';
  const ANCHOR_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M8 1.6c1.4 0 2.525 1.125 2.525 2.525 0 1.2125-0.8625 2.225-2 2.4625v4.45c0 1.175 0.95 2.1375 2.1375 2.1375 1.1875 0 2.15-0.95 2.15-2.1375v-1.0875l-1 0.725c-0.2375 0.175-0.5625 0.125-0.7375-0.1125-0.175-0.2375-0.1125-0.5625 0.1125-0.7375l1.55-1.1125c0.4625-0.35 1.125-0.0125 1.125 0.575v1.75c0 1.7625-1.4375 3.2-3.2125 3.1875-1.1125 0-2.0875-0.575-2.65-1.45-0.575 0.8625-1.55 1.4375-2.6625 1.4375-1.7625 0-3.2-1.425-3.2-3.1875v-1.7375c0-0.5875 0.6625-0.925 1.125-0.575l1.55 1.1125c0.225 0.175 0.2875 0.5 0.1125 0.7375-0.175 0.2375-0.5 0.2875-0.7375 0.1125l-1-0.725v1.075c0 1.175 0.9625 2.1375 2.15 2.1375 1.175 0 2.1375-0.9625 2.1375-2.1375v-4.4375c-1.1375-0.2375-2-1.25-2-2.4625 0-1.4 1.125-2.525 2.525-2.525zM8 2.65c-0.8125 0-1.475 0.6625-1.475 1.475 0 0.8125 0.6625 1.475 1.475 1.475 0.8125 0 1.475-0.6625 1.475-1.475 0-0.8125-0.6625-1.475-1.475-1.475z" fill="currentColor"/></svg>';
  /* Codex's marks for a blocked turn's suggestions (paintRecourse): its hand before the status line while the
     suggestions are made, and its arrow before each suggestion. */
  const RECOURSE_HAND_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M7.8 0.875c0.525 0 1 0.2625 1.2875 0.65 0.2625-0.175 0.575-0.275 0.9125-0.275 0.9 0 1.625 0.725 1.625 1.625v0.3125c0.175-0.075 0.375-0.1125 0.575-0.1125 0.9 0 1.625 0.7375 1.625 1.625v4.7625c0 1.525-0.475 2.9375-1.4375 3.9875-0.975 1.05-2.4 1.675-4.225 1.675-1.2 0-2.125-0.3-2.9375-0.875-0.8-0.5625-1.4625-1.375-2.175-2.35 0-0.0125-0.0125-0.025-0.025-0.0375-0.275-0.4375-0.7375-1.175-1.1375-1.8-0.2-0.3-0.3875-0.5875-0.5125-0.7875-0.075-0.1125-0.125-0.1875-0.1625-0.25l-0.05-0.075c0-0.0125-0.0125-0.0125-0.0125-0.0125l0 0c0 0 0-0.0125-0.0125-0.025-0.275-0.475-0.3625-0.975-0.2375-1.4125 0.1125-0.4375 0.4-0.775 0.7625-0.9625 0.7-0.3875 1.7-0.25 2.2375 0.6375l0.075 0.1125v-3.6875c0-0.8875 0.7375-1.625 1.625-1.625 0.225 0 0.4375 0.05 0.625 0.125 0.1875-0.7 0.8125-1.225 1.575-1.225zM7.8 1.9375c-0.3125 0-0.575 0.25-0.575 0.5625v4.3375c0 0.2875-0.2375 0.525-0.525 0.525-0.2875 0-0.525-0.2375-0.525-0.525v-3.2375c0-0.3125-0.2625-0.575-0.575-0.575-0.3125 0-0.575 0.2625-0.575 0.575v5.3875c0 0.225-0.15 0.4375-0.3625 0.5-0.225 0.075-0.4625-0.0125-0.5875-0.2l-1.05-1.525c0-0.0125-0.0125-0.025-0.0125-0.0375-0.225-0.375-0.5875-0.4125-0.85-0.275-0.125 0.075-0.2125 0.1875-0.25 0.3125-0.0375 0.125-0.025 0.3375 0.1375 0.625 0 0 0 0 0 0 0.0125 0.0125 0.025 0.0375 0.0375 0.075 0.0375 0.05 0.1 0.1375 0.1625 0.2375 0.1375 0.2 0.3125 0.4875 0.5125 0.8 0.4 0.6125 0.8625 1.3375 1.15 1.7875 0.7 0.9625 1.275 1.65 1.9125 2.1125 0.625 0.4375 1.325 0.675 2.3375 0.675 1.5625 0 2.7-0.5375 3.45-1.3375 0.75-0.8125 1.1625-1.9625 1.1625-3.275v-4.7625c0-0.3125-0.2625-0.575-0.575-0.575-0.3125 0-0.575 0.25-0.575 0.5625v2.575c0 0.3-0.2375 0.525-0.525 0.525-0.2875 0-0.525-0.225-0.525-0.525v-4.3875c0-0.325-0.2625-0.575-0.575-0.575-0.3125 0-0.575 0.25-0.575 0.575v3.3c0 0 0 0 0 0v0.6625c0 0.2875-0.2375 0.525-0.525 0.525-0.2875 0-0.525-0.2375-0.525-0.525v-4.3375c0-0.3125-0.2625-0.5625-0.575-0.5625z" fill-rule="evenodd" clip-rule="evenodd" fill="currentColor"/></svg>';
  /* The arrow Codex's card draws at the end of the picked answer, pointing up, and turned round for down: Codex's own
     12px icon (arrow-up-lg-light-12), its path copied unchanged. */
  const ANSWER_ARROW_SVG = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M5.64375 1.809375c0.215625-0.140625 0.496875-0.140625 0.7125 0l0.103125 0.084375 3.328125 3.31875c0.15 0.159375 0.15 0.4125 0 0.571875-0.159375 0.15-0.4125 0.15-0.571875 0l-2.8125-2.821875v7.040625c0 0.215625-0.178125 0.39375-0.403125 0.39375-0.225 0-0.403125-0.178125-0.403125-0.39375v-7.040625l-2.8125 2.821875c-0.159375 0.15-0.4125 0.15-0.571875 0-0.15-0.159375-0.15-0.4125 0-0.571875l3.328125-3.31875 0.103125-0.084375z" fill="currentColor"/></svg>';
  const RECOURSE_ARROW_SVG = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M3 4c0.42188 0 0.75 0.32813 0.75 0.75v3.5c0 1.25 1 2.25 2.25 2.25h9.1875l-2.71875-2.71875c-0.29687-0.29687-0.29687-0.76562 0-1.0625 0.29688-0.29687 0.76563-0.29687 1.0625 0l3.92188 3.92188c0.34375 0.34375 0.34375 0.875 0 1.20312l-3.92188 3.9375c-0.29687 0.29688-0.76562 0.29688-1.0625 0-0.29687-0.29687-0.29687-0.76562 0-1.0625l2.71875-2.71875h-9.1875c-2.07812 0-3.75-1.67187-3.75-3.75v-3.5c0-0.42187 0.32813-0.75 0.75-0.75z" fill="currentColor"/></svg>';
  /* Whether a notice is the line Codex's page draws across the log when the account's usage limit stops a turn (the view
     model gives it errorKind usageLimit): centred words after an ⓘ, a rule on either side. */
  const usageLimitNotice = (item) => !!item && item.kind === 'notice' && item.errorKind === 'usageLimit';
  /* Whether a request is Codex asking for permissions to reach the network or write outside its sandbox (its
     request_permissions tool), which Codex's page leaves nothing of in the log once answered. */
  const asksPermissions = (req) => !!req && req.tool === 'request_permissions';
  /* Whether a request is Codex asking to approve an MCP tool's call (src/engines/codex/approvals.js names its tool as
     Codex's hooks do, mcp__<server>__<tool>). */
  const mcpApproval = (req) => !!req && /^mcp__/.test(String(req.tool || ''));
  /* Whether an MCP tool's approval is one Codex rates of elevated risk, which Codex's page heads Elevated Risk. */
  const highRisk = (req) => mcpApproval(req) && String((req && req.riskLevel) || '').toLowerCase() === 'high';
  /*
   * An MCP tool's parameters as Codex's page lists them on its approval (`params`, [{ name, label, value }]): [{ label,
   * kind, text, more, items }]. `kind` is 'list' for a list of words, each a line of its own (`items`, four shown
   * folded); 'json' for an object or a list of anything else, written as JSON on one line, cut at 47 characters while
   * folded (`text`) and laid out in full once open (`more`); 'text' for any other value, four lines shown folded.
   * `long` says it folds: a list of more than four, JSON longer than 48 characters, words of more than four lines.
   */
  const TEXT_LINES = 4;
  function paramList(req) {
    const list = req && Array.isArray(req.params) ? req.params : [];
    return list.filter((p) => p && (p.name != null || p.label != null)).map((p) => {
      const label = String(p.label != null && String(p.label).trim() ? p.label : p.name);
      const v = p.value;
      if (Array.isArray(v) && v.length && v.every((x) => typeof x === 'string' && x.length && x.trim() === x && !/\p{Cc}/u.test(x))) {
        return { label, kind: 'list', items: v.slice(), long: v.length > 4 };
      }
      if (v != null && typeof v === 'object') {
        let one = '';
        let all = '';
        try { one = JSON.stringify(v); all = JSON.stringify(v, null, 2); } catch (_) { one = String(v); all = one; }
        const long = one.length > 48;
        return { label, kind: 'json', text: long ? `${one.slice(0, 47)}…` : one, more: long ? all : one, long };
      }
      const text = String(v == null ? '' : v);
      return { label, kind: 'text', text, long: text.split('\n').length > TEXT_LINES };
    });
  }
  /* How an MCP tool's approval was answered, as Codex's page says it under its Requested permission row: Accepted,
     Declined, Cancelled (the turn ended before an answer, or one that stops the turn), else Completed. */
  function permissionAnswer(item) {
    const d = item && item.decision;
    if (d === 'allowOnce' || d === 'allowSession') return 'Accepted';
    if (d === 'cancelled' || (item && item.choice === 'cancel')) return 'Cancelled';
    if (d === 'deny') return 'Declined';
    return 'Completed';
  }
  const REQUESTED_PERMISSION = 'Requested permission';
  /*
   * An MCP server's request to open a link (src/engines/codex/approvals.js urlRequestOf), in the pieces the Claude Code
   * panel shows it in: { title, scheme, host, rest, imitates, message, url, opens }. `scheme` is the address's scheme and
   * its slashes, `host` its host, which the page writes in strong type, and `rest` the rest of it; `imitates` for a host
   * with an internationalised name, which may imitate another site's; `opens` whether the address is one the host opens
   * in the browser (https). Null for any other request.
   */
  function linkRequest(req) {
    const r = req && typeof req === 'object' ? req : {};
    const url = typeof r.url === 'string' ? r.url.trim() : '';
    if (!url || String(r.tool || '')) return null;
    const m = /^([a-z][a-z0-9+.-]*:)\/\/([^/?#]*)([\s\S]*)$/i.exec(url);
    const host = m ? m[2] : '';
    return { title: String(r.title || ''), scheme: m ? `${m[1]}//` : '', host, rest: m ? m[3] || '/' : url, imitates: host.toLowerCase().includes('xn--'),
      message: String(r.message || ''), url, opens: /^https:\/\/\S+$/i.test(url) && url.length <= 4096 };
  }

  /*
   * A form an MCP server asks the user to fill in (a question whose `server` names the server), as Codex's page lays it
   * out: { server, name, message, cancel }, or null for any other question. `name` is the server's own title
   * (`serverTitle`, which Codex lists as its serverInfo), else its name, as Codex's page names it. `message` is the
   * server's words without its name in front; they head the form, with a × that cancels it. A form without words has
   * Cancel in its row of buttons instead (`cancel`). The buttons are Cancel, Deny and Accept: Accept, which Enter
   * presses, sends the form's answers, Deny declines the form, and Cancel, the × or Esc cancel it; none of them stops
   * the turn. All of a form's fields are on one page: Codex's page pages through a form only for OpenAI's own forms,
   * whose groups come in their metadata.
   */
  function mcpForm(item) {
    if (!item || item.kind !== 'question' || item.approval || item.suggestion || typeof item.server !== 'string' || !item.server.trim()) return null;
    const server = item.server.trim();
    const name = typeof item.serverTitle === 'string' && item.serverTitle.trim() ? item.serverTitle.trim() : server;
    const raw = String(item.message || '').trim();
    const message = raw.startsWith(`${server}:`) ? raw.slice(server.length + 1).trim() : raw === server ? '' : raw;
    return { server, name, message, cancel: !message };
  }
  /*
   * Codex's suggestion of settings for the task (its codex_settings server's form, as Codex's page knows it), or null:
   * the form's words "Update my settings?", then a blank line and a line for each setting it would change, "<setting> ·
   * <what it is now> → <what to change it to>"; its fields where to keep them (`scope`: now, or save as well, or no),
   * the reasoning effort and the number of sub-agents that may run at once, each a setting of those lines. { canSave,
   * effort: { previous, options } | null, limit: { previous, minimum, maximum } | null, legacySummary, values }, where
   * `legacySummary` stands for a suggestion of where to keep the settings alone (its second paragraph) and `values` are
   * the fields' answers to start from.
   */
  const SETTINGS_KEYS = ['scope', 'reasoning_effort', 'max_concurrent_subagents'];
  function settingsRequest(item) {
    if (!item || item.kind !== 'question' || item.server !== 'codex_settings') return null;
    /* Its words as Codex gives them, without the server's name the engine may put in front of a form's. */
    const said = String(item.message || '');
    const [head, summary, rest] = (said.startsWith('codex_settings: ') ? said.slice('codex_settings: '.length) : said).split('\n\n');
    const fields = Array.isArray(item.fields) ? item.fields : [];
    const by = new Map(fields.map((f) => [f.key, f]));
    if (head !== 'Update my settings?' || !summary || rest !== undefined || !fields.length || fields.some((f) => !SETTINGS_KEYS.includes(f.key) || !f.required)) return null;
    const scope = by.get('scope');
    const scopes = scope && scope.type === 'choice' ? scope.options.map((o) => o.value) : null;
    if (!scopes) return null;
    const canSave = scopes.includes('save');
    const want = canSave ? ['now', 'save', 'no'] : ['now', 'no'];
    if (scopes.length !== want.length || !want.every((v) => scopes.includes(v))) return null;
    const effort = by.get('reasoning_effort');
    const limit = by.get('max_concurrent_subagents');
    const values = { scope: canSave && scope.default === 'save' ? 'save' : 'now' };
    if (!effort && !limit) return { canSave, effort: null, limit: null, legacySummary: summary, values };
    const lines = summary.split('\n');
    const previous = (title, to) => {
      const line = lines.shift();
      const lead = `${title} · `;
      const tail = ` → ${to}`;
      return line && line.startsWith(lead) && line.endsWith(tail) ? line.slice(lead.length, -tail.length) : null;
    };
    const out = { canSave, effort: null, limit: null, legacySummary: null, values };
    if (effort) {
      if (effort.type !== 'choice' || effort.default == null || !effort.options.some((o) => o.value === String(effort.default))) return null;
      const was = previous(effort.title, effort.default);
      if (!was) return null;
      out.effort = { previous: was, options: effort.options.map((o) => ({ value: o.value, label: o.label })) };
      values.reasoning_effort = String(effort.default);
    }
    if (limit) {
      if (limit.type !== 'integer' || limit.default == null) return null;
      const was = previous(limit.title, limit.default);
      if (!was) return null;
      out.limit = { previous: was, minimum: typeof limit.minimum === 'number' ? limit.minimum : null, maximum: typeof limit.maximum === 'number' ? limit.maximum : null };
      values.max_concurrent_subagents = limit.default;
    }
    return lines.length === 0 ? out : null;
  }
  /* Whether the number of sub-agents asked for is below those already loaded or starting (the field's minimum, above
     one), which Codex's page says under its box and does not send. */
  function settingsTooLow(s, value) {
    const min = s && s.limit && typeof s.limit.minimum === 'number' ? s.limit.minimum : 1;
    const n = Number(value);
    return min > 1 && String(value == null ? '' : value) !== '' && Number.isInteger(n) && n < min;
  }
  /* ---------- a file change's card ---------- */

  /*
   * A patch's rows (the view model's change rows: 'f' a file, '@' a hunk, '+', '-', ' ', '~' a folded run) by file, as
   * Codex's page draws a change: [{ path, name, kind, added, removed, rows: [{ k, t, n }] }], `kind` what the patch does
   * to the file ('add', 'update' or 'delete'), each row with the line number
   * it has, the new file's for an added or kept line and the old file's for a removed one, counted from each hunk's
   * start. A change that names no file is one file at `path`.
   */
  /*
   * A change's rows without the lines git writes between a file's `diff --git` line and its name (new file mode, index,
   * rename from and the like), which the view model keeps as kept lines before the file's row: the file's row then says
   * what was done to it ("Add budget.py" after new file mode, "Delete" after deleted file mode), as a patch's row does.
   * Left in, they would start a file of their own before the first file's row, or end the file before it.
   */
  const GIT_HEAD = /^(?:(?:new|deleted) file mode \d+|(?:old|new) mode \d+|index [0-9a-f]+\.\.[0-9a-f]+(?: \d+)?|(?:dis)?similarity index \d+%|(?:rename|copy) (?:from|to) .+)$/;
  function ownRows(change) {
    const rows = change && Array.isArray(change.rows) ? change.rows : [];
    const head = (r) => !!r && r.k === ' ' && GIT_HEAD.test(String(r.t || ''));
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      let j = i;
      while (head(rows[j])) j++;
      const file = rows[j];
      if (j > i && file && file.k === 'f' && !/^(?:Add|Update|Delete|Move to) /.test(String(file.t || ''))) {
        const said = rows.slice(i, j).map((r) => String(r.t));
        const verb = said.some((t) => /^new file mode /.test(t)) ? 'Add' : said.some((t) => /^deleted file mode /.test(t)) ? 'Delete' : '';
        out.push(verb ? { ...file, t: `${verb} ${file.t}` } : file);
        i = j;
        continue;
      }
      out.push(rows[i]);
    }
    return out;
  }
  function diffFiles(change) {
    const rows = ownRows(change);
    const out = [];
    let cur = null;
    let o = 1;
    let n = 1;
    const start = (p, kind = 'update') => { cur = { path: p, name: String(p).replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p, kind, added: 0, removed: 0, rows: [] }; out.push(cur); o = 1; n = 1; };
    for (const r of rows) {
      if (!r) continue;
      if (r.k === 'f') {
        const m = /^(Add|Update|Delete) (.+)$/.exec(String(r.t || ''));
        if (/^Move to /.test(String(r.t || ''))) { if (cur) cur.movedTo = String(r.t).slice(8); continue; }
        start(m ? m[2] : String(r.t || ''), m ? m[1].toLowerCase() === 'add' ? 'add' : m[1].toLowerCase() === 'delete' ? 'delete' : 'update' : 'update');
        continue;
      }
      if (!cur) start((change && change.path) || 'file');
      if (r.k === '@') {
        const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(String(r.t || ''));
        if (m) { o = Number(m[1]) || 1; n = Number(m[2]) || 1; }
        cur.rows.push({ k: '@', t: '' });
        continue;
      }
      if (r.k === '~') { cur.rows.push({ k: '~', count: r.count }); n += Number(r.count) || 0; o += Number(r.count) || 0; continue; }
      if (r.k === '+') { cur.rows.push({ k: '+', t: r.t, n: r.n || n }); n += 1; cur.added += 1; continue; }
      if (r.k === '-') { cur.rows.push({ k: '-', t: r.t, n: r.o || o }); o += 1; cur.removed += 1; continue; }
      cur.rows.push({ k: ' ', t: r.t, n: r.n || n });
      n += 1;
      o += 1;
    }
    for (const f of out) while (f.rows.length && f.rows[0].k === '@') f.rows.shift();
    return out;
  }
  /*
   * The part of a change (the view model's, with its rows) that is of one file, `file` ({ path }, a part's cxFile) the
   * `n`-th the change names: its rows from the row that names it to the next file's, as Codex's page draws each file of a
   * change under its own row. The whole change when it names no file so; null for a file the change's rows were cut
   * before, which has none.
   */
  function fileChange(change, file, n) {
    const rows = ownRows(change);
    const heads = [];
    rows.forEach((r, i) => { if (r && r.k === 'f' && !/^Move to /.test(String(r.t || ''))) heads.push(i); });
    if (!heads.length) return change;
    /* A row names its file after what was done to it (a patch's, "Update a.txt"), or as its path alone (a turn's diff). */
    const named = heads.findIndex((i) => { const t = String(rows[i].t || ''); const m = /^(?:Add|Update|Delete) (.+)$/.exec(t); return !!file && (m ? m[1] : t).trim() === String(file.path).trim(); });
    const at = named >= 0 ? named : Number.isInteger(n) && n >= 0 && n < heads.length ? n : -1;
    /* A file the change's rows were cut before has no diff to show (its rows are past those kept). */
    if (at < 0) return file && change && change.more > 0 ? null : change;
    const last = at === heads.length - 1;
    return { ...change, rows: rows.slice(heads[at], last ? rows.length : heads[at + 1]), more: last ? change.more : 0 };
  }
  /* The lines a change added to and removed from one of its files (fileChange), as the file's row counts them. */
  function fileCounts(change, file, n) {
    const files = diffFiles(fileChange(change, file, n));
    return files.reduce((t, f) => ({ added: t.added + f.added, removed: t.removed + f.removed }), { added: 0, removed: 0 });
  }
  /* What a file change's card says in place of a diff, as Codex's page writes it: for a change with no diff to show,
     for a file it deleted with no lines, and for one with none otherwise. */
  const DIFF_EMPTY = Object.freeze({ tooLarge: 'Diff too large to preview', deleted: 'Contents deleted', none: 'No changes' });
  /* The language highlight.js knows a file by, from its name; '' for one it is not told. */
  const LANGS = Object.freeze({ py: 'python', js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
    json: 'json', md: 'markdown', sh: 'bash', bash: 'bash', zsh: 'bash', css: 'css', scss: 'scss', html: 'xml', xml: 'xml', svg: 'xml', go: 'go', rs: 'rust',
    java: 'java', kt: 'kotlin', c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', hpp: 'cpp', cs: 'csharp', rb: 'ruby', php: 'php', swift: 'swift', yml: 'yaml',
    yaml: 'yaml', toml: 'ini', ini: 'ini', sql: 'sql', lua: 'lua', pl: 'perl', r: 'r', dockerfile: 'dockerfile', makefile: 'makefile' });
  function langOf(file) {
    const name = String(file || '').split(/[\\/]/).pop().toLowerCase();
    if (LANGS[name]) return LANGS[name];
    const ext = name.includes('.') ? name.split('.').pop() : '';
    return LANGS[ext] || '';
  }

  /* The words of Implement this plan?, as Codex's page writes them. */
  const IMPLEMENT_WORDS = Object.freeze({ question: 'Implement this plan?', yes: 'Yes, implement this plan', no: 'No, and tell Codex what to do differently', skip: 'Skip' });

  /* ---------- Focus view's rows, as Codex's panel groups a turn's work ---------- */

  /*
   * Codex's panel puts the steps of a turn between two of its messages (commands, file changes, web searches, MCP
   * calls) in one row, folded until clicked, open or not while it runs; each of its messages, a narration between calls
   * as much as the answer, is a row of its own, which parts the steps; and it draws no thought at all, so a thought never
   * parts a group. Focus view (chat.js focusHidden, focusLines, media/focus-view.js rows()) folds each run of hidden
   * rows between two rows it keeps into one line: on a Codex page it keeps the narrations in view and folds every
   * thought, so that the steps between two of Codex's messages are one line (focusFold), and that line says what
   * Codex's row says (focusWords).
   */
  /* Changes `hidden`, the ids Focus view hides (chat.js focusHidden), as Codex's panel groups a turn's work: takes the
     narrations (texts of phase 'commentary') out of it, so that each stays in view and ends a run, and puts every thought
     in it, those of a run with no call too, which then has no line (chat.js focusLines). A run is as focusLines takes
     one: rows of one turn with no row it keeps between them, a row the page never shows neither ending nor joining it,
     nor the turn's change card, which the page puts after the turn's last reply. Returns `hidden`. */
  function focusFold(items, hidden) {
    if (!(hidden instanceof Set)) return hidden;
    focusTitles.clear();
    for (const it of Array.isArray(items) ? items : []) if (it && it.kind === 'text' && it.phase === 'commentary') hidden.delete(it.id);
    let run = null;
    const end = () => {
      if (run && run.call) {
        const title = run.last ? thoughtTitle(run.last.text) : '';
        if (title) focusTitles.set(run.key, title);
      }
      if (run) for (const id of run.thoughts) hidden.add(id);
      run = null;
    };
    for (const it of Array.isArray(items) ? items : []) {
      if (!it || it.hidden === true || it.quiet === true || it.quietTurn === true || it.kind === 'figures') continue;
      if (it.kind === 'other' && it.otherKind === 'turn/diff/updated' && Array.isArray(it.files) && it.files.length && !hidden.has(it.id)) continue;
      const thought = it.kind === 'reasoning' && !hidden.has(it.id);
      if (!thought && !hidden.has(it.id)) { end(); continue; }
      if (it.turn == null) { if (thought) hidden.add(it.id); continue; }
      if (!run || run.turn !== it.turn) { end(); run = { turn: it.turn, key: it.id, thoughts: [], call: false, last: null }; }
      if (thought) { run.thoughts.push(it.id); run.last = it; }
      else if (it.kind === 'tool' && !it.subagent) run.call = true;
    }
    end();
    return hidden;
  }

  /* The title of each run's last thought, by the run's key (the id of its first row, as chat.js focusLines keys it), as
     focusFold last worked them out: what the row says while the model thinks between two calls. */
  const focusTitles = new Map();
  /* A thought's title as Codex's panel takes it for that row: the last markdown heading of its words, or a line that is
     bold and nothing else; '' for none, or for one that says Thinking. */
  function thoughtTitle(text) {
    let title = '';
    for (const line of String(text || '').split('\n')) {
      const h = /^ {0,3}#{1,6}[ \t]+(.+?)[ \t#]*$/.exec(line);
      const b = /^ {0,3}\*\*([^`*_~<>[\]\\&]+)\*\*[ \t]*$/.exec(line);
      if (h || b) title = (h ? h[1] : b[1]).trim();
    }
    return /^thinking$/i.test(title) ? '' : title;
  }
  /* What a call of a turn is in Codex's row of them: a command Codex read as reading, searching or listing files is
     an exploration ('read', 'search', 'list'), any other command a 'command', a file change an 'edit', a web search
     'web', a todo list's update nothing (Codex's panel has it outside the row), and any other call a 'tool'. */
  const FOCUS_TODOS = /^todo_?write$/i;
  function focusKind(it) {
    const name = String((it && it.name) || '');
    if (FOCUS_TODOS.test(name)) return '';
    if (isShell(name)) {
      const acts = Array.isArray(it.actions) ? it.actions : [];
      if (acts.length && acts.every((a) => a && ['read', 'search', 'listFiles'].includes(a.type))) return 'explore';
      return 'command';
    }
    if (/^apply_patch$/i.test(name)) return 'edit';
    if (/^web_?search$/i.test(name)) return 'web';
    return 'tool';
  }
  /* The parts of a done row's words, in the order Codex's panel writes them (localConversation.agentActivity.summary):
     [kind, count, the words after the first part, the first part's own]. */
  const FOCUS_PARTS = Object.freeze([
    ['tools', (n) => (n === 1 ? ['called a tool', 'Called a tool'] : [`made ${n} tool calls`, `Made ${n} tool calls`])],
    ['edited', (n) => [`edited ${n === 1 ? 'a file' : `${n} files`}`, `Edited ${n === 1 ? 'a file' : `${n} files`}`]],
    ['read', (n) => [`read ${n === 1 ? 'a file' : `${n} files`}`, `Read ${n === 1 ? 'a file' : `${n} files`}`]],
    ['searched', (n) => [`searched files${n === 1 ? '' : ` ${n} times`}`, `Searched files${n === 1 ? '' : ` ${n} times`}`]],
    ['listed', (n) => [`listed files${n === 1 ? '' : ` ${n} times`}`, `Listed files${n === 1 ? '' : ` ${n} times`}`]],
    ['commands', (n) => [`ran ${n === 1 ? 'a command' : `${n} commands`}`, `Ran ${n === 1 ? 'a command' : `${n} commands`}`]],
    ['web', (n) => [`searched the web${n === 1 ? '' : ` ${n} times`}`, `Searched the web${n === 1 ? '' : ` ${n} times`}`]],
  ]);
  const focusBase = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || '';
  /* What the steps `calls` did, counted as Codex's panel counts them: the files changed and read, each once however
     many calls worked on it; the searches, listings, commands, web searches and other calls, each call once. */
  function focusCounts(calls) {
    const edited = new Set();
    const read = new Set();
    const n = { tools: 0, searched: 0, listed: 0, commands: 0, web: 0 };
    for (const it of calls) {
      const kind = focusKind(it);
      if (kind === 'explore') {
        it.actions.forEach((a, i) => {
          if (a.type === 'read') read.add(String(a.path || a.name || `${it.id}:${i}`));
          else if (a.type === 'search') n.searched += 1;
          else n.listed += 1;
        });
      } else if (kind === 'edit') {
        /* A patch of several files counts each of them (view-model.js patchFiles). */
        const files = Array.isArray(it.patchFiles) && it.patchFiles.length ? it.patchFiles : [(it.change && it.change.path) || (it.file && it.file.path) || it.id];
        for (const f of files) edited.add(String(f));
      }
      else if (kind) n[kind === 'command' ? 'commands' : kind === 'web' ? 'web' : 'tools'] += 1;
    }
    return { ...n, edited: edited.size, read: read.size };
  }
  /* The words of read action `a` of call `it` when it reads a skill's SKILL.md, as Codex's panel words it
     (agent-own.js codexSkillRead: "Reading Deploy to Staging skill" while it runs, "Read Deploy to Staging skill"
     once done), or null; the path of a read is taken from the folder the command ran in. */
  function skillRead(a, it) {
    const O = ownOf();
    return O && typeof O.codexSkillRead === 'function' ? O.codexSkillRead(a, String(inputOf(it && it.input).cwd || '')) : null;
  }
  /* The words of Codex's row while its last step runs (localConversation.toolActivity.active, agentActivity): a
     reading, searching or listing command says what it reads (a skill's SKILL.md by the skill, skillRead) or where it
     searches, any other command how many
     commands the row has ("Running command", "Running 3 commands"), a file change "Editing files", a web search
     "Searching the web", an MCP call its own words for it, anything else "Working". */
  function focusLive(now, counts) {
    const kind = focusKind(now);
    if (kind === 'explore') {
      const a = now.actions[now.actions.length - 1];
      const skill = skillRead(a, now);
      if (skill) return skill.live;
      if (a.type === 'read') return `Reading ${a.name || focusBase(a.path) || 'files'}`;
      if (a.type === 'search') return a.query ? `Searching for ${a.query}` : a.path ? `Searching files in ${focusBase(a.path)} folder` : 'Searching files';
      return a.path ? `Listing files in ${focusBase(a.path)} folder` : 'Listing files';
    }
    if (kind === 'command') return counts.commands === 1 ? 'Running command' : `Running ${counts.commands} commands`;
    if (kind === 'edit') return 'Editing files';
    if (kind === 'web') return 'Searching the web';
    const mcp = now && now.mcp;
    if (mcp && typeof mcp.invoking === 'string' && mcp.invoking.trim()) return mcp.invoking.trim();
    return 'Working';
  }
  /* How long a command ran, as Codex's panel writes it after the command (its duration's format, whole seconds): "5s",
     "1m 15s", "2m 0s", "3h 0m 5s", "1d 0h 0m 2s"; '' under a second, when it writes none. */
  function focusElapsed(ms) {
    const a = Math.floor(Math.max(Number(ms) || 0, 0) / 1000);
    if (a < 1) return '';
    if (a < 60) return `${a}s`;
    const d = Math.floor(a / 86400);
    const h = Math.floor(a / 3600) % 24;
    const m = Math.floor((a % 3600) / 60);
    const sec = a % 60;
    if (d > 0 || h > 0) return [...(d > 0 ? [`${d}d`] : []), `${h}h`, `${m}m`, `${sec}s`].join(' ');
    return `${m}m ${sec}s`;
  }
  /* How long call `it` ran: as Codex measured it (its result's durationMs), else from its start to its end; null when
     neither is known. */
  function focusRan(it) {
    const d = it && it.display && typeof it.display === 'object' ? it.display.durationMs : null;
    if (typeof d === 'number' && Number.isFinite(d) && d >= 0) return d;
    return Number(it.doneAt) > 0 && Number(it.at) > 0 && it.doneAt >= it.at ? it.doneAt - it.at : null;
  }
  /* The words of Codex's row for a step that is its row's only one, once done, as Codex's panel then draws the step
     itself (toolSummaryForCmd, codex.unifiedDiff, codex.webSearch): "Ran npm test in 3s", "Read src/a.js" (a skill's
     SKILL.md by the skill, "Read Release Notes skill"), "Searched for total in src", "Listed files in src", "Edited a.js", "Searched the web for …"; '' for a step it draws otherwise
     (an MCP or other call, a command that failed). */
  function focusStep(it) {
    if (!it || it.state !== 'done') return '';
    const kind = focusKind(it);
    if (kind === 'explore' && it.actions.length === 1) {
      const a = it.actions[0];
      const skill = skillRead(a, it);
      if (skill) return skill.done;
      if (a.type === 'read') return a.path || a.name ? `Read ${a.path || a.name}` : '';
      if (a.type === 'search') return a.query ? `Searched for ${a.query}${a.path ? ` in ${a.path}` : ''}` : 'Searched for files';
      return a.path ? `Listed files in ${a.path}` : 'Listed files';
    }
    if (kind === 'command') {
      const c = shellCommand(it.input);
      const ran = focusElapsed(focusRan(it));
      return `Ran ${c || 'command'}${ran ? ` in ${ran}` : ''}`;
    }
    /* One of several files says how many it edited instead (focusCounts). */
    if (kind === 'edit') { const f = Array.isArray(it.patchFiles) && it.patchFiles.length > 1 ? '' : focusBase((it.change && it.change.path) || (it.file && it.file.path)); return f ? `Edited ${f}` : ''; }
    if (kind === 'web') { const q = String(inputOf(it.input).query || '').trim(); return q ? `Searched the web for ${q}` : 'Searched the web'; }
    return '';
  }
  /*
   * A Focus view line's words on a Codex page, in the shape media/focus-view.js lineWords gives (rows() `wordsOf` takes
   * them in its place), as Codex's panel words its row of a turn's steps: while one of them runs, what it does (focusLive);
   * while the model thinks between two of them, the title of the run's last thought, or "Working" without one (`key`,
   * the run's key, as media/focus-view.js rows() `wordsOf` gives it, finds the title focusFold kept); once they are done, what they did, the first part
   * capitalised and the rest after commas in Codex's order ("Edited 2 files, read 5 files, ran 3 commands"), or
   * "Worked" when they did nothing it names; a run of one step, the step's own words (focusStep), as Codex's panel
   * draws a row left with one step as that step, and "Started background terminal with <command>" for a command that
   * runs on in the background. No count of calls nor of failures follows, as none follows on Codex's
   * row. null for a call that waits for your answer, which keeps lineWords' words. `opts.goOn` the ids of the commands
   * still running in the background, for the row's ring.
   */
  function focusWords(key, calls, opts = {}) {
    const list = (Array.isArray(calls) ? calls : []).filter(Boolean);
    if (list.some((it) => it.state === 'running' && it.permissionItem)) return null;
    /* A command still running in the background (`opts.goOn`) is no step at work on Codex's row: it is one it started. */
    const goOn = opts.goOn instanceof Set ? opts.goOn : null;
    const inBackground = (it) => !!goOn && focusKind(it) === 'command' && goOn.has(String(it.id));
    const running = list.filter((it) => it.state === 'running' && !inBackground(it));
    const counts = focusCounts(list);
    const n = list.length;
    const count = `${n} tool call${n === 1 ? '' : 's'}`;
    const base = { rest: '', lines: null, states: [], count, waiting: false };
    if (running.length) {
      const now = running.reduce((a, b) => (Number(b.at) >= Number(a.at) ? b : a));
      const live = focusLive(now, counts);
      return { ...base, live, words: null, state: 'running', goesOn: false, collapse: `Collapse ${live}`, text: live };
    }
    if (opts.thinking === true && n) {
      const live = focusTitles.get(key) || 'Working';
      return { ...base, live, words: null, state: 'running', goesOn: false, collapse: `Collapse ${live}`, text: live };
    }
    const parts = FOCUS_PARTS.filter(([k]) => counts[k] > 0).map(([k, say], i) => say(counts[k])[i === 0 ? 1 : 0]);
    const started = (it) => { const c = shellCommand(it.input); return c ? `Started background terminal with ${c}` : 'Started background terminal'; };
    const step = n === 1 ? (inBackground(list[0]) ? started(list[0]) : focusStep(list[0])) : '';
    const words = step ? [step] : parts.length ? parts : ['Worked'];
    const failed = list.some((it) => it.state === 'error');
    const goesOn = list.some(inBackground);
    const text = words.join(', ');
    return { ...base, live: '', words, state: failed ? 'error' : 'done', goesOn, collapse: `Collapse ${text.toLowerCase()}`, text };
  }

  /* ---------- the page part ---------- */

  /*
   * deps: { el(tag, cls, text), icon(name), entries() (the log's entries in order, each { item, el, ... }), head()
   * (the conversation's head, with `status` and `background`), now() (the host's time), clock() (the time animations go
   * by, the page's own when not given) }.
   */
  function create(deps) {
    const { el } = deps;
    /* A codicon by its name (deps.icon), and SIGNAL as this page draws it. */
    const icon = (name) => {
      if (name !== SIGNAL) return deps.icon(name);
      const s = el('span', name);
      s.setAttribute('aria-hidden', 'true');
      s.innerHTML = SIGNAL_SVG;
      return s;
    };
    const now = () => (typeof deps.now === 'function' ? deps.now() : Date.now());
    const head = () => (typeof deps.head === 'function' ? deps.head() : null);
    if (typeof document !== 'undefined' && document.body) document.body.classList.add('cx-tl');
    /* The turns the user stopped, as the last drawing of the log found them (stoppedTurns); the turns that have ended;
       and those that ended in error. */
    let stoppedNow = new Set();
    let endedNow = new Set();
    let failedNow = new Set();
    /* How many images the gallery a row of an image heads holds, as the last drawing of the log found them. */
    let galleryCounts = new Map();
    /* The conversation detail mode the log is drawn in (DETAIL_MODES), which the host sends ('cxTimelineDetail',
       chat/src/host/codex-timeline.js) once this page says it is there ('cxTimelineReady') and whenever the setting
       changes; the default until then. A change draws the log again, its rows drawn so far as well, as Codex's page
       draws its conversations anew in the mode chosen. The page is marked cx-prose in the everyday mode. */
    let detail = 'STEPS_COMMANDS';
    const prose = () => detail === PROSE;
    function setDetail(mode) {
      const next = detailLevel(mode);
      if (next === detail) return false;
      detail = next;
      if (typeof document !== 'undefined' && document.body) document.body.classList.toggle('cx-prose', prose());
      const entries = typeof deps.entries === 'function' ? deps.entries() : [];
      for (const e of entries) {
        if (!e || !e.item || !e.el) continue;
        if (e.item.kind === 'tool' && e.head) paintTool(e, e.item);
        else if (e.item.kind === 'compaction') paintCompaction(e, e.item);
        else if (e.item.kind === 'permission') paintRequest(e, e.item);
      }
      repaint();
      return true;
    }
    /* How Codex is signed in, as the conversation's host last said ('cxChromeAuth', sent once the page has loaded and
       again whenever it changes, chat/src/host/codex-chrome.js), and how many times it has changed since to a reading
       that says Codex is signed in: a sign-in that ends after a turn failed for want of one takes that turn's Sign in
       away (paintSignIn). The first reading the page hears is where it starts, not a change. */
    let authKey = null;
    let signIns = 0;
    function setAuth(m) {
      if (!m || typeof m !== 'object' || m.type !== 'cxChromeAuth') return false;
      const key = JSON.stringify([m.read === true, m.kind || '', m.openAIAuth === true, m.required === true, m.email || null, m.userId || null, m.plan || null, m.workspace || null]);
      const was = authKey;
      authKey = key;
      if (was === null || was === key || !signedInReading(m)) return false;
      signIns += 1;
      repaint();
      return true;
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('message', (ev) => {
        const m = ev && ev.data;
        if (m && m.type === 'cxTimelineDetail') setDetail(m.mode);
        else if (m && m.type === 'cxChromeAuth') setAuth(m);
      });
    }
    if (deps.api && typeof deps.api.postMessage === 'function') deps.api.postMessage({ type: 'cxTimelineReady' });

    /* ---- a call's row ---- */

    const put = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };
    /* A class the drawing of the log gives a row (in a group, folded away, not drawn), kept on the row as well: chat.js
       writes a row's classes anew whenever it draws the row, as on a click that opens or folds it, and paintTool puts
       these back then, before the log is drawn again. */
    function mark(node, cls, on) {
      node.classList.toggle(cls, !!on);
      (node.cxMarks || (node.cxMarks = {}))[cls] = !!on;
    }
    const marksBack = (node) => { for (const [cls, on] of Object.entries(node.cxMarks || {})) node.classList.toggle(cls, on); };
    /* The width of the scroll bar of a command's output box `pre` while its lines scroll in it: 0 while they do not, or
       where the box is not laid out. */
    function barOf(pre) {
      const win = pre && pre.ownerDocument && pre.ownerDocument.defaultView;
      if (!win || typeof win.getComputedStyle !== 'function' || !(pre.offsetWidth > 0)) return 0;
      const cs = win.getComputedStyle(pre);
      return Math.max(0, pre.offsetWidth - pre.clientWidth - (parseFloat(cs.borderLeftWidth) || 0) - (parseFloat(cs.borderRightWidth) || 0));
    }
    /* Copy output kept clear of the scroll bar of the box under it (`entry.outPre`), which shows once the whole output
       scrolls in the box: moved left by the bar's width (--cx-out-bar), measured once the box is laid out and again
       whenever it changes size, not as each row is drawn. One observer for the page. */
    const barButtons = new WeakMap();
    let barWatch = null;
    function offBar(pre, b) {
      if (!b.style || typeof b.style.setProperty !== 'function') return;
      const w = barOf(pre);
      const v = w > 0 ? `${w}px` : '';
      if (b.style.getPropertyValue('--cx-out-bar') === v) return;
      if (v) b.style.setProperty('--cx-out-bar', v);
      else b.style.removeProperty('--cx-out-bar');
    }
    function watchBar(entry) {
      const pre = entry.outPre;
      const win = pre && pre.ownerDocument && pre.ownerDocument.defaultView;
      if (!win || typeof win.ResizeObserver !== 'function' || barButtons.get(pre) === entry.cxCopyOut) return;
      if (!barWatch) barWatch = new win.ResizeObserver((list) => { for (const r of list) { const b = barButtons.get(r.target); if (b) offBar(r.target, b); keepLast(r.target); } });
      barButtons.set(pre, entry.cxCopyOut);
      barWatch.observe(pre);
    }
    /* The box of a command's output that keeps to its last line (paintLiveOutput) is brought there again whenever its
       size changes, the first time it is laid out among them: a log drawn at once lays out its rows a frame after they
       are written (chat-log.css, data-drawn), so the box has no height to scroll yet when it is painted. Its entry by
       its <pre>, while the box is in that look. */
    const livePres = new WeakMap();
    function keepLast(pre) {
      const entry = livePres.get(pre);
      if (!entry || !entry.cxLive || !entry.cxPinned) return;
      pre.scrollTop = scrollEnd(pre);
      liveFade(entry);
    }
    /* The Copy output button over a command's output (`entry.outBox`), shown while the pointer is over the output or the
       button has the focus, which copies what the command printed, without the line the engine adds after it (its exit
       code, or that it was declined), as Codex's Shell card copies its output. It keeps clear of the box's scroll bar
       (watchBar). */
    function copyOutput(entry, item) {
      if (!entry.cxCopyOut) {
        const b = el('button', 'cx-copy-out');
        b.type = 'button';
        b.setAttribute('aria-label', 'Copy output');
        tip(b, 'Copy output');
        b.append(icon('copy'));
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          if (deps.api) deps.api.postMessage({ type: 'copy', text: commandOutput(entry.item || item) });
          b.replaceChildren(icon('check'));
          setTimeout(() => b.replaceChildren(icon('copy')), 1500);
        });
        entry.cxCopyOut = b;
      }
      if (entry.cxCopyOut.parentNode !== entry.outBox) entry.outBox.append(entry.cxCopyOut);
      entry.cxCopyOut.hidden = declinedCommand(item);
      if (entry.outPre) watchBar(entry);
    }
    /* A file change whose lines Codex does not give says why under its row, as Codex's page writes it (DIFF_EMPTY): Diff
       too large to preview for a change that went through with no diff to show, Contents deleted for a file it deleted
       and No changes for one it left as it was. Not in the everyday detail mode, whose rows do not open. */
    function paintEmptyDiff(entry, item) {
      const box = entry.diffBox;
      if (!box) return;
      const change = item.change || null;
      let words = '';
      if (item.state === 'done' && !prose()) {
        if (!change) words = DIFF_EMPTY.tooLarge;
        else {
          const files = diffFiles(change);
          if (files.length && files.every((f) => !f.rows.some((r) => r.k === '+' || r.k === '-' || r.k === ' '))) words = files.every((f) => f.kind === 'delete') ? DIFF_EMPTY.deleted : DIFF_EMPTY.none;
        }
      }
      if (!entry.cxEmptyDiff) entry.cxEmptyDiff = el('div', 'cx-diff-empty');
      const note = entry.cxEmptyDiff;
      if (!words) { if (note.parentNode) note.remove(); return; }
      put(note, words);
      if (box.children[box.children.length - 1] !== note) box.append(note);
      box.hidden = false;
    }
    /*
     * The output of a command still running, as Codex's page shows it while the command runs, and after its turn was
     * stopped while Codex runs it on: what it printed so far (the view model's result: its end, after a first line
     * saying its start was cut once it is longer than a result), in a box at most 9rem high (cx-live) that keeps to its
     * last line as the output grows, unless the user scrolled up in it, and whose edges fade where lines run on past
     * them (cx-fade-top, cx-fade-bottom), as Codex's page fades them. chat.js writes it whole while the command runs;
     * once it has ended, a long output as its first lines and a count of the rest, which is how the card ends, and a
     * shorter one whole, which stays in this box at its last line (`whole` below). Only an open card
     * is written to: a folded one is a line, as on Codex's page. What is written here is kept as chat.js's record of
     * the text in the box (entry.outShown), so the same text is not written twice. chat.js writing the box brings it to
     * its top, so where the user left it is kept from its scroll events (cxTop, cxPinned).
     */
    const LIVE_END_SLACK = 4;
    const LIVE_CLASSES = ['cx-live', 'cx-fade-top', 'cx-fade-bottom'];
    const scrollEnd = (pre) => Math.max(0, (Number(pre.scrollHeight) || 0) - (Number(pre.clientHeight) || 0));
    function liveFade(entry) {
      const top = Number(entry.outPre.scrollTop) || 0;
      entry.outBox.classList.toggle('cx-fade-top', top > 0);
      entry.outBox.classList.toggle('cx-fade-bottom', scrollEnd(entry.outPre) - top > LIVE_END_SLACK);
    }
    function paintLiveOutput(entry, item) {
      const box = entry.outBox;
      const pre = entry.outPre;
      const text = String(item.result || '');
      const running = item.state === 'running';
      /* Once the command has ended, an output chat.js shows whole (no count of the rest under it, which the user has
         not pressed) stays in the same box at its last line, as Codex's page keeps a command's output once it ends, so
         the errors a failed command ends with are in sight. chat.js has written it, a failed command's a line at a
         time, so nothing is written here. */
      const whole = !running && !!entry.outMore && entry.outMore.hidden && !entry.outAll;
      if (!((running || whole) && entry.open && !box.hidden && text)) {
        if (entry.cxLive) {
          entry.cxLive = false;
          for (const c of LIVE_CLASSES) box.classList.remove(c);
        }
        return;
      }
      if (!entry.cxLiveScroll) {
        entry.cxLiveScroll = true;
        pre.addEventListener('scroll', () => {
          if (!entry.cxLive) return;
          entry.cxTop = Number(pre.scrollTop) || 0;
          entry.cxPinned = scrollEnd(pre) - entry.cxTop <= LIVE_END_SLACK;
          liveFade(entry);
        });
      }
      /* A box first drawn running, or opened again, starts at its last line. */
      if (!entry.cxLive) entry.cxPinned = true;
      entry.cxLive = true;
      livePres.set(pre, entry);
      box.classList.add('cx-live');
      if (running) {
        if (entry.outMore) entry.outMore.hidden = true;
        if (entry.outOpen) entry.outOpen.hidden = true;
        if (entry.outShown !== text) { entry.outShown = text; pre.textContent = text; }
      }
      pre.scrollTop = entry.cxPinned ? scrollEnd(pre) : Math.min(entry.cxTop || 0, scrollEnd(pre));
      liveFade(entry);
    }
    /* A command Codex runs on once its turn has ended (`left`), as the Claude Code panel's new look draws a background
       command: Started in the background under its command, Show output at the right of those words, which shows what it
       printed so far and then reads Hide output, its output put away until then, and Running at the end of its row
       (chat.js writes no word there for a call that runs). Once it ends the card is chat.js's again. */
    function paintLeft(entry, item, left) {
      entry.endLine.classList.toggle('cx-left', left);
      if (!left) {
        if (entry.cxLeftShow) entry.cxLeftShow.hidden = true;
        /* An output box put away here while the command ran on shows again where chat.js has not drawn the row anew. */
        if (entry.cxLeftHid) {
          entry.cxLeftHid = false;
          if (item.state === 'running' && entry.outBox) entry.outBox.hidden = !String(item.result || '');
        }
        return;
      }
      put(entry.endWords, LEFT_END);
      if (entry.state) put(entry.state, LEFT_STATE);
      if (!entry.cxLeftShow) {
        const b = el('button', 'cx-left-show');
        b.type = 'button';
        b.addEventListener('click', (e) => { e.stopPropagation(); entry.cxLeftOpen = !entry.cxLeftOpen; paintTool(entry, entry.item || item); });
        entry.cxLeftShow = b;
      }
      if (entry.cxLeftShow.parentNode !== entry.endLine) entry.endLine.append(entry.cxLeftShow);
      /* Nothing to show while it has printed nothing yet. */
      const printed = !!String(item.result || '');
      const open = !!entry.cxLeftOpen && printed;
      entry.cxLeftShow.hidden = !printed;
      put(entry.cxLeftShow, open ? LEFT_HIDE : LEFT_SHOW);
      entry.cxLeftShow.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (entry.outBox) { entry.outBox.hidden = !open; entry.cxLeftHid = !open; }
    }
    /* What only Codex's page has on a call's row chat.js has just drawn from `item` as the Claude Code panel's new look
       draws a call: in the everyday detail mode a command's card and a file change's diff do not open; an MCP call's
       result in the parts Codex gives it, with its raw output; why a file change shows no lines (paintEmptyDiff); the images a turn looked at as one gallery; a command
       whose turn was stopped before its end was known ending "Stopped", and one that runs on once its turn ended saying
       it was started in the background (paintLeft); Copy output over a command's output; what a
       command still running has printed so far (paintLiveOutput); and the command it ran without the shell's wrapper
       round it, on its card and its row. */
    function paintTool(entry, item) {
      if (!entry || !entry.head || !item) return;
      const mcp = item.mcp && typeof item.mcp === 'object' && item.mcp.serverTitle;
      entry.el.classList.add('cx-call');
      marksBack(entry.el);
      /* chat.js says anew whether the row is open: a gallery's row says whether its images are (galleryRow). */
      if (entry.el.classList.contains('cx-gallery')) entry.head.setAttribute('aria-expanded', entry.el.classList.contains('cx-gallery-open') ? 'true' : 'false');
      const shell = isShell(item.name);
      const shut = () => { entry.open = false; entry.el.classList.remove('open'); entry.head.setAttribute('aria-expanded', 'false'); };
      /* In the everyday detail mode neither a command's card nor a file change's diff opens, as Codex's page draws
         those rows there: a single line (cx-noopen). */
      const noOpen = prose() && (shell || item.name === 'apply_patch');
      entry.el.classList.toggle('cx-noopen', noOpen);
      if (noOpen && entry.open) { entry.cxProseShut = true; shut(); }
      if (!noOpen && entry.cxProseShut) {
        entry.cxProseShut = false;
        entry.open = true;
        entry.el.classList.add('open');
        entry.head.setAttribute('aria-expanded', 'true');
      }
      if (noOpen && !entry.cxNoOpen) {
        entry.cxNoOpen = true;
        const keep = (e) => {
          if (entry.el.classList.contains('cx-noopen') && (e.type === 'click' || e.key === 'Enter' || e.key === ' ')) { e.stopPropagation(); if (e.type === 'keydown') e.preventDefault(); }
        };
        entry.head.addEventListener('click', keep, true);
        entry.head.addEventListener('keydown', keep, true);
      }
      if (mcp) paintMcpResult(entry, item);
      if (item.mcp || entry.cxProgress) paintMcpProgress(entry, item);
      if (item.name === 'apply_patch') paintEmptyDiff(entry, item);
      /* A gallery's row says how many images it holds and nothing after that: not the file's name, nor its folder. Its
         words come after Codex's icon of a photo over a tilted card (PHOTOS_SVG), the gallery being Codex's own. */
      if (item.name === 'read' && entry.madeBox && !entry.madeBox.hidden) {
        paintCount(entry, galleryCounts.get(item.id) || 1);
        put(entry.summary, '');
        if (entry.dir) { put(entry.dir, ''); entry.dir.hidden = true; }
        if (!entry.cxPhotos) {
          entry.cxPhotos = el('span', 'cx-photos');
          entry.cxPhotos.setAttribute('aria-hidden', 'true');
          entry.cxPhotos.innerHTML = PHOTOS_SVG;
        }
        if (entry.name && entry.cxPhotos.nextElementSibling !== entry.name) entry.name.before(entry.cxPhotos);
      } else if (entry.cxPhotos && entry.cxPhotos.parentNode) entry.cxPhotos.remove();
      /* A command still running once the user stopped its turn ends its card with Stopped, as Codex's page ends the
         card of a command it interrupted. Its output box shows what it printed so far (paintLiveOutput), and none
         while it has printed nothing yet: it may still print, so the card does not say No output. Once Codex says it
         ended, the card ends as chat.js ends it. */
      if (shell && entry.endLine && entry.endWords) {
        const stopped = item.state === 'running' && stoppedNow.has(item.turn);
        /* One still running once its turn ended otherwise runs on in the background, which its card and its row say
           as the Claude Code panel's new look says it of a background command (paintLeft). */
        const left = item.state === 'running' && !stopped && endedNow.has(item.turn);
        entry.endLine.classList.toggle('cx-stopped', stopped);
        entry.endLine.hidden = !stopped && !left;
        if (stopped) put(entry.endWords, STOPPED_END);
        paintLeft(entry, item, left);
      }
      /* Copy output over a command's output while the pointer is over it, as Codex's Shell card has it. */
      if (shell && entry.outBox) copyOutput(entry, item);
      /* What a command still running has printed so far, in a box that keeps to its last line. */
      if (shell && entry.outBox && entry.outPre) paintLiveOutput(entry, item);
      /* The command it ran, without the shell's wrapper round it (`bash -lc '…'`), after the card's `$ `. chat.js keeps
         the text it shows for the call's input by the input it came from, so the line goes there, and an open card
         shows it now, written as every page writes a shell call's command, its programs marked (claude-shell-words.js). */
      /* A command automatic review declined is one row of its own words (autoDeclined). */
      const auto = shell && declinedCommand(item) ? autoDeclined(item, entriesNow().map((e) => e && e.item)) : null;
      if (shell && entry.inPre) {
        /* A command the user declined (`outcome`) gets the same name as any other command; the Claude Code panel does
           the same for calls it marks Declined. */
        const ran = declinedCommand(item) && item.outcome !== 'declined' ? rawCommand(inputOf(item.input)) : shellCommand(item.input);
        /* Its hidden characters written as «U+XXXX», as its request's card writes them (command-odd.js visible). */
        const line = commandShown(ran);
        entry.inputRaw = item.input;
        entry.inputText = line;
        if (entry.open && entry.inShown !== line) {
          entry.inShown = line;
          const words = typeof window !== 'undefined' ? window.ClaudeShellWords : null;
          /* Its programs are marked only where a POSIX shell reads it: not in the script of the PowerShell program's
             words, nor in a line a review declined, which is shown whole, as a POSIX shell reads it. */
          if (words) words.paint(entry.inPre, line, ran === shellCommand(item.input) ? commandDialect(item.input) !== 'powershell' : true);
          else entry.inPre.textContent = line;
        }
        /* So does the row's own line, where no read, search or listing names the row. */
        if (entry.name.textContent === 'Shell' && entry.summary.textContent !== line) { entry.summary.textContent = line; entry.summary.title = line; }
      }
      /* A command automatic review declined then takes its own words in their place. */
      paintAutoDeclined(entry, auto, shut);
      plainHead(entry, noOpen);
    }
    /* A row that does not open (`plain`) gets a plain head; chat.js makes every call's head a button. */
    function plainHead(entry, plain) {
      const h = entry.head;
      if (plain) {
        if (!entry.cxPlainHead) entry.cxPlainHead = { title: h.title || '' };
        else if (h.title) entry.cxPlainHead.title = h.title;
        h.removeAttribute('role');
        h.removeAttribute('tabindex');
        h.removeAttribute('aria-expanded');
        h.title = '';
        return;
      }
      if (!entry.cxPlainHead) return;
      h.setAttribute('role', 'button');
      h.tabIndex = 0;
      h.setAttribute('aria-expanded', entry.open ? 'true' : 'false');
      if (!h.title) h.title = entry.cxPlainHead.title;
      entry.cxPlainHead = null;
    }
    function entriesNow() { return typeof deps.entries === 'function' ? deps.entries() : []; }
    /* A command automatic review declined (`auto`, autoDeclined), as Codex's page draws it: a shield where the row's dot
       stands, then "Command declined by auto-review: " and the line; folded the first time it is drawn so (`shut` folds
       it), and opening on the line and on why it was denied, in place of the sentence that it was declined. */
    function paintAutoDeclined(entry, auto, shut) {
      if (!entry.el) return;
      entry.el.classList.toggle('cx-autodeclined', !!auto);
      if (!auto) {
        if (entry.cxShield) entry.cxShield.hidden = true;
        if (entry.cxWhy) entry.cxWhy.hidden = true;
        return;
      }
      if (!entry.cxShield) {
        entry.cxShield = el('span', 'cx-row-icon cx-declined-icon');
        entry.cxShield.append(icon('shield'));
      }
      if (entry.head.children[0] !== entry.cxShield) entry.head.prepend(entry.cxShield);
      entry.cxShield.hidden = false;
      put(entry.name, '');
      /* The command written as its request's card writes it (commandShown). */
      const words = AUTO_DECLINED + commandShown(auto.command);
      put(entry.summary, words);
      if (entry.summary.title !== words) entry.summary.title = words;
      if (!entry.cxDeclinedShut) { entry.cxDeclinedShut = true; if (entry.open) shut(); }
      if (!entry.cxWhy) {
        entry.cxWhy = el('div', 'cx-why');
        entry.cxWhy.append(el('p', 'cx-why-head', WHY_DENIED), el('p', 'cx-why-text'));
      }
      const host = entry.outBox || entry.inBox;
      if (host && entry.cxWhy.previousElementSibling !== host) host.after(entry.cxWhy);
      put(entry.cxWhy.children[1], auto.why);
      entry.cxWhy.hidden = false;
      if (entry.outBox) entry.outBox.hidden = true;
    }
    /*
     * The words of a gallery's row (`entry`, the first image's) for `n` images, as Codex's page writes them: "Viewed an
     * image" for one, else "Viewed " and the count in a box of its own (cx-num, its digits of even width, the box
     * read out as the count), then the rest. While the gallery's turn runs (`entry.cxGalleryLive`) its count rolls as it
     * grows, as Codex's page rolls it: each digit stands in a place of its own (cx-place), and one that changes comes in
     * from below while the one it replaces (its data-from, drawn by its ::before) leaves upwards, blurring as they
     * cross; the first count takes the place of "an" (data-word), which narrows to a digit's width as it leaves. A row
     * that first said "Viewed an image" keeps the words it said, " image", and gains the plural's ending (cx-ending),
     * which grows from nothing and fades in (codex-timeline.css). A digit that stays in its place does not move. Where
     * motion is reduced or the page reads from right to left the words simply change, as on Codex's page.
     *
     * chat.js writes the row's name again whenever it draws the row, and calls paintTool just after: the words are
     * then put back as they stood, with nothing moving unless the count changed.
     */
    const rightToLeft = (node) => typeof document !== 'undefined' && ((document.documentElement && document.documentElement.dir === 'rtl')
      || (typeof getComputedStyle === 'function' && !!node.isConnected && getComputedStyle(node).direction === 'rtl'));
    const DIGIT = /\p{Nd}/u;
    /* Makes `kids` the children of `parent`, in order, leaving in place those already there: a part taken out and put
       back would start its animation again. */
    function arrange(parent, kids) {
      for (const c of [...parent.children]) if (!kids.includes(c)) c.remove();
      kids.forEach((k, i) => {
        const at = parent.children[i];
        if (at === k) return;
        if (at) at.before(k); else parent.append(k);
      });
    }
    function paintCount(entry, n) {
      const node = entry.name;
      const label = galleryWords(n);
      const r = entry.cxCount || (entry.cxCount = { first: n === 1 ? label : null, n: null, kids: [], text: null, places: new Map(), ending: null });
      const plain = () => { node.textContent = label; r.kids = []; r.text = label; r.places = new Map(); r.ending = null; r.n = n; };
      /* Drawn as plain words, the row starts over as Codex's page draws it anew: for one image or for several. */
      if (reducedMotion() || rightToLeft(node)) { if (node.textContent !== label || node.children.length) plain(); r.n = n; r.first = n === 1 ? label : null; return; }
      const kids = [...node.children];
      const intact = r.text === node.textContent && kids.length === r.kids.length && kids.every((k, i) => k === r.kids[i]);
      if (intact && r.n === n) return;
      const live = intact && !!entry.cxGalleryLive && r.n != null;
      const count = String(n);
      const parts = label.split(count);
      /* One image, or words in which the count cannot be told apart: the words as they are. */
      if (parts.length !== 2) { plain(); return; }
      const [lead, tail] = parts;
      /* What the row said for one image stays: its word where the count now stands ("an"), and the rest of its words. */
      const once = r.first && r.first.startsWith(lead) ? /^(\S+)(\s.+)$/u.exec(r.first.slice(lead.length)) : null;
      const rest = once && tail.startsWith(once[2]) ? once[2] : tail;
      /* The digits the count rolls from: the last count's, or, the first time the count shows, the word it replaces. */
      const before = r.n != null && r.places.size ? [...String(r.n)].filter((c) => DIGIT.test(c)) : (once && rest !== tail ? [once[1]] : null);
      const roll = live ? before : null;
      const digits = [...count];
      let left = digits.filter((c) => DIGIT.test(c)).length;
      const places = new Map();
      const num = intact && r.kids[1] && /\bcx-num\b/.test(r.kids[1].className) ? r.kids[1] : el('span', 'cx-num');
      const inNum = digits.map((c) => {
        if (!DIGIT.test(c)) { const s = el('span', '', c); s.setAttribute('aria-hidden', 'true'); return s; }
        const key = `${left}-${c}`;
        const from = roll ? (roll[roll.length - left] != null ? roll[roll.length - left] : '') : c;
        left -= 1;
        const kept = r.places.get(key);
        if (kept && intact) { places.set(key, kept); return kept; }
        const place = el('span', 'cx-place');
        place.setAttribute('aria-hidden', 'true');
        if (from !== c) {
          place.setAttribute('data-from', from);
          if (from !== '' && !DIGIT.test(from)) place.setAttribute('data-word', 'true');
        }
        place.append(el('span', 'cx-digit', c));
        places.set(key, place);
        return place;
      });
      num.setAttribute('aria-label', count);
      arrange(num, inNum);
      const leadEl = intact && r.kids[0] ? r.kids[0] : el('span', 'cx-count-lead');
      const restEl = intact && r.kids[2] ? r.kids[2] : el('span', 'cx-count-rest');
      put(leadEl, lead);
      put(restEl, rest);
      const kids2 = [leadEl, num, restEl];
      if (rest !== tail) {
        /* The ending grows in when it first comes while the turn runs; drawn again, it simply stands. */
        if (!(intact && r.ending)) { r.ending = el('span', live ? 'cx-ending cx-arrive' : 'cx-ending'); }
        put(r.ending, tail.slice(rest.length));
        kids2.push(r.ending);
      } else r.ending = null;
      if (!intact || !r.kids.length) { node.textContent = ''; node.append(...kids2); }
      else arrange(node, kids2);
      r.kids = kids2;
      r.places = places;
      r.text = node.textContent;
      r.n = n;
    }
    /* A file change's card, as Codex's page draws it: each file's name with the lines it added and removed and a copy
       button, then its lines, numbered and highlighted, the added ones green and the removed ones red; for a file with
       no lines, Contents deleted for one deleted and No changes for any other; for a change with no diff to show (none,
       or one cut before its file), Diff too large to preview (DIFF_EMPTY). */
    function drawDiff(box, change) {
      const hl = typeof window !== 'undefined' && window.hljs && typeof window.hljs.highlight === 'function' ? window.hljs : null;
      box.classList.add('cx-diff');
      if (!change) { box.replaceChildren(el('div', 'cx-diff-empty', DIFF_EMPTY.tooLarge)); return; }
      const files = diffFiles(change);
      const lineOf = (text, lang) => {
        const span = el('span', 'cx-diff-t');
        const t = String(text == null ? '' : text);
        if (hl && lang && typeof hl.getLanguage === 'function' && hl.getLanguage(lang) && t.length <= 2000) {
          try { span.innerHTML = hl.highlight(t, { language: lang, ignoreIllegals: true }).value; return span; } catch (_) { /* plain */ }
        }
        span.textContent = t;
        return span;
      };
      const parts = files.map((f) => {
        const sec = el('div', 'cx-diff-file');
        const head = el('div', 'cx-diff-head');
        const counts = el('span', 'cx-diff-counts');
        counts.append(el('span', 'n-add', `+${f.added}`), document.createTextNode(' '), el('span', 'n-del', `-${f.removed}`));
        const copy = el('button', 'cx-diff-copy');
        copy.type = 'button';
        copy.setAttribute('aria-label', 'Copy');
        copy.append(icon('copy'));
        tip(copy, 'Copy');
        const text = f.rows.filter((r) => r.k === '+' || r.k === '-' || r.k === ' ').map((r) => `${r.k === ' ' ? ' ' : r.k}${r.t}`).join('\n');
        copy.addEventListener('click', (e) => {
          e.stopPropagation();
          if (deps.api) deps.api.postMessage({ type: 'copy', text });
          copy.replaceChildren(icon('check'));
          setTimeout(() => copy.replaceChildren(icon('copy')), 1500);
        });
        /* The file's name heads its diff as a link to it, as on Codex's page: its path in the tip, a click opening it at the
           first line the change added or removed. */
        const name = el('span', 'cx-diff-name', f.movedTo ? `${f.name} \u2192 ${f.movedTo}` : f.name);
        name.dataset.tipMono = 'true';
        tip(name, f.path);
        const at = f.rows.find((r) => r.k === '+') || f.rows.find((r) => r.k === '-');
        if (f.path && f.rows.length) {
          name.setAttribute('role', 'link');
          name.tabIndex = 0;
          const open = (e) => {
            e.stopPropagation();
            if (typeof e.preventDefault === 'function') e.preventDefault();
            if (deps.api) deps.api.postMessage({ type: 'openFile', path: f.movedTo || f.path, line: (at && at.n) || 1, col: 0 });
          };
          name.addEventListener('click', open);
          name.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') open(e); });
        }
        head.append(name, counts, copy);
        const lang = langOf(f.movedTo || f.path);
        const list = el('div', 'cx-diff-rows');
        if (!f.rows.some((r) => r.k !== '@')) list.append(el('div', 'cx-diff-empty', f.kind === 'delete' ? DIFF_EMPTY.deleted : DIFF_EMPTY.none));
        for (const r of f.rows) {
          if (r.k === '@') { list.append(el('div', 'cx-diff-row cx-diff-gap', '\u22ef')); continue; }
          if (r.k === '~') { list.append(el('div', 'cx-diff-row cx-diff-gap', `${r.count} unmodified line${r.count === 1 ? '' : 's'}`)); continue; }
          const row = el('div', `cx-diff-row ${r.k === '+' ? 'cx-diff-add' : r.k === '-' ? 'cx-diff-del' : 'cx-diff-ctx'}`);
          row.append(el('span', 'cx-diff-n', String(r.n || '')), lineOf(r.t, lang));
          list.append(row);
        }
        sec.append(head, list);
        return sec;
      });
      box.replaceChildren(...parts);
      if (change && change.more) box.append(el('div', 'diff-more', `${change.more} more line${change.more === 1 ? '' : 's'} not shown`));
      box.classList.add('cx-diff');
    }
    /*
     * A file's diff in a box over the page once the pointer has stayed on `node` PREVIEW_MS, as Codex's page previews a
     * file of a change from its row (and from a change card of one file, from the whole card): drawn as the change's
     * card is (drawDiff), above the row and 64px narrower than it, or under it where there is no room above; gone once
     * the pointer leaves the row without going into the box, or leaves the box. `changeOf()` gives the change to show,
     * null for none, when the box opens.
     */
    const PREVIEW_MS = 800;
    let previewBox = null;
    let previewTimer = null;
    function hidePreview() {
      clearTimeout(previewTimer);
      previewTimer = null;
      if (previewBox) previewBox.hidden = true;
    }
    function showPreview(node) {
      const change = typeof node.cxPreview === 'function' ? node.cxPreview() : null;
      const host = typeof document !== 'undefined' && document.body ? document.body : null;
      if (!change || !host || !node.isConnected) return;
      if (!previewBox) {
        previewBox = el('div', 'cx-diff-preview');
        previewBox.setAttribute('role', 'dialog');
        previewBox.addEventListener('mouseleave', hidePreview);
        host.append(previewBox);
      }
      drawDiff(previewBox, change);
      previewBox.setAttribute('aria-label', (diffFiles(change)[0] || {}).path || '');
      previewBox.hidden = false;
      previewBox.cxFor = node;
      if (typeof node.getBoundingClientRect !== 'function' || !previewBox.style) return;
      /* A change card's box extends past its row (codex-timeline.css), so the preview is made 64px narrower than the
         box to stay over the row. */
      const box = typeof node.querySelector === 'function' ? node.querySelector('.changes-box') : null;
      const at = node.getBoundingClientRect();
      const wide = box && typeof box.getBoundingClientRect === 'function' ? box.getBoundingClientRect() : at;
      const width = Math.max(200, wide.width - 64);
      previewBox.style.width = `${width}px`;
      previewBox.style.left = `${Math.max(6, wide.left + (wide.width - width) / 2)}px`;
      const h = previewBox.offsetHeight || 0;
      previewBox.style.top = `${at.top - h >= 6 ? at.top - h : at.bottom}px`;
    }
    function previewOn(node, changeOf) {
      if (!node) return;
      node.cxPreview = changeOf;
      if (node.cxPreviewOn) return;
      node.cxPreviewOn = true;
      node.addEventListener('mouseenter', () => {
        clearTimeout(previewTimer);
        previewTimer = later(() => { previewTimer = null; showPreview(node); }, PREVIEW_MS);
      });
      node.addEventListener('mouseleave', (e) => {
        const to = e && e.relatedTarget;
        if (previewBox && to && typeof previewBox.contains === 'function' && previewBox.contains(to)) return;
        hidePreview();
      });
    }

    /*
     * An MCP call's result under its row, as Codex's page shows it (mcpResult): each content block of its own kind (the
     * words in a box headed plaintext, an image, Audio unavailable, Read <its name>, a resource's URI, MIME type and
     * content), the structured result as JSON, or Tool returned no content; for a call that failed, its error in a red
     * box; and at its foot a button that shows the call's raw output (rawOutput). It stands in the place of chat.js's
     * input and output, which Codex's page does not show; a call whose blocks the engine did not give keeps them.
     */
    function paintMcpResult(entry, item) {
      const view = mcpResult(item);
      if (!view) { if (entry.cxMcp) entry.cxMcp.hidden = true; if (entry.cxMcpHid) { entry.cxMcpHid = false; } return; }
      for (const box of [entry.inBox, entry.outBox]) if (box) box.hidden = true;
      entry.cxMcpHid = true;
      if (!entry.cxMcp) {
        entry.cxMcp = el('div', 'cx-mcp-out');
        (entry.bodyBox || entry.el).append(entry.cxMcp);
      }
      entry.cxMcp.hidden = false;
      const key = JSON.stringify([view, item.result]);
      if (entry.cxMcpKey === key) return;
      entry.cxMcpKey = key;
      const kids = [];
      const note = (words) => (words ? [el('p', 'cx-mcp-note', words)] : []);
      if (view.error != null) kids.push(el('div', 'cx-mcp-error', view.error));
      for (const b of view.blocks || []) {
        if (b.kind === 'text') {
          const box = el('div', 'cx-mcp-code');
          box.append(el('div', 'cx-mcp-code-head', 'plaintext'), el('pre', 'cx-mcp-pre', b.text));
          kids.push(box);
        } else if (b.kind === 'image') {
          if (b.src) { const img = el('img', 'cx-mcp-img'); img.setAttribute('alt', b.alt); img.setAttribute('src', b.src); kids.push(img); }
          kids.push(...note(b.note));
        } else if (b.kind === 'audio' || b.kind === 'link') {
          kids.push(el('div', `cx-mcp-${b.kind}`, b.text), ...note(b.note));
        } else if (b.kind === 'resource') {
          const dl = el('dl', 'cx-mcp-res');
          dl.append(el('dt', null, 'URI'), el('dd', null, b.uri));
          if (b.mimeType) dl.append(el('dt', null, 'MIME type'), el('dd', null, b.mimeType));
          kids.push(dl, ...note(b.note));
          if (b.content) { const box = el('div', 'cx-mcp-code'); box.append(el('div', 'cx-mcp-code-head', 'Content'), el('pre', 'cx-mcp-pre', b.content)); kids.push(box); }
        } else kids.push(el('pre', 'cx-mcp-pre cx-mcp-json', b.text));
      }
      if (view.json != null) kids.push(el('pre', 'cx-mcp-pre cx-mcp-json', view.json));
      if (view.empty) kids.push(el('p', 'cx-mcp-empty', NO_CONTENT));
      const raw = el('button', 'cx-mcp-raw');
      raw.type = 'button';
      raw.setAttribute('aria-label', 'Show raw tool call output');
      tip(raw, 'Show raw tool call output');
      raw.append(icon('json'));
      raw.addEventListener('click', (e) => { e.stopPropagation(); showRaw(entry.item || item, raw); });
      kids.push(raw);
      entry.cxMcp.replaceChildren(...kids);
    }
    /* What an MCP call's server last said of the task it runs (the item's `progress`: Codex's item/mcpToolCall/progress,
       from Codex 0.180.0), while the call runs, on its row after the call's words and before its state, as Codex's
       terminal writes it after the call's name ("Calling warehouse.query · Scanning 12 of 30 partitions"); Codex's own
       panel draws none. It is the row's, not the card's, so it is in sight with the card folded: one line, cut short
       where the row has no room, the whole of it the line's hover. A newer one takes its place, and the row has none
       once the call's result comes or its turn ends (view-model.js). */
    function paintMcpProgress(entry, item) {
      const words = item.state === 'running' && typeof item.progress === 'string' ? item.progress : '';
      if (!words && !entry.cxProgress) return;
      if (!entry.cxProgress) entry.cxProgress = el('span', 'cx-mcp-progress');
      const line = entry.cxProgress;
      put(line, words);
      line.title = words;
      line.hidden = !words;
      if (!words) return;
      const before = entry.state && entry.state.parentNode === entry.head ? entry.state : null;
      if (line.parentNode !== entry.head || (before && line.nextElementSibling !== before)) {
        if (before) before.before(line); else entry.head.append(line);
      }
    }
    /* The raw output of an MCP call in a box over the page, as Codex's page opens it: its heading and the JSON, closed by
       its × , Esc or a click outside it. */
    let rawBox = null;
    let rawRelease = null;
    let rawFrom = null;
    function hideRaw() {
      if (!rawBox || rawBox.hidden) return;
      if (rawRelease) rawRelease();
      rawRelease = null;
      rawBox.hidden = true;
      const b = rawFrom;
      rawFrom = null;
      if (b && b.isConnected !== false && typeof b.focus === 'function') b.focus();
    }
    function showRaw(item, from) {
      const host = typeof document !== 'undefined' && document.body ? document.body : null;
      if (!host) return;
      const r = rawOutput(item);
      if (!rawBox) {
        rawBox = el('div', 'cx-raw');
        rawBox.setAttribute('role', 'dialog');
        rawBox.setAttribute('aria-modal', 'true');
        rawBox.addEventListener('click', (e) => { if (e.target === rawBox) hideRaw(); });
        host.append(rawBox);
      }
      const panel = el('div', 'cx-raw-panel');
      const head = el('div', 'cx-raw-head');
      const close = el('button', 'cx-raw-close');
      close.type = 'button';
      close.setAttribute('aria-label', 'Close');
      close.append(icon('close'));
      close.addEventListener('click', hideRaw);
      head.append(el('span', 'cx-raw-title', r.heading), close);
      panel.append(head, el('pre', 'cx-raw-json', r.json));
      rawBox.replaceChildren(panel);
      rawBox.setAttribute('aria-label', r.heading);
      rawBox.hidden = false;
      rawFrom = from || null;
      if (typeof close.focus === 'function') close.focus();
      if (rawRelease) rawRelease();
      rawRelease = holdDialog(document, rawBox, { dismiss: hideRaw });
    }

    /* An automatic review's row, as Codex's page draws it (reviewView): the action reviewed in its words, and under it
       the verdict, or why it needs the user, a line that opens on what explains it; a command in its box. chat.js's own
       words of the review are put away under the row (codex-timeline.css). */
    function paintAutoReview(entry, item) {
      const v = reviewView(item);
      entry.el.classList.toggle('cx-review', !!v);
      if (!v) { if (entry.cxRev) entry.cxRev.hidden = true; return; }
      if (entry.name) put(entry.name, v.action);
      if (entry.summary) put(entry.summary, '');
      if (!entry.cxRev) {
        const r = { box: el('div', 'cx-review-box') };
        entry.cxRev = r.box;
        entry.cxRevParts = r;
        r.sub = el('div', 'cx-review-sub');
        r.sub.setAttribute('role', 'button');
        r.sub.tabIndex = 0;
        r.words = el('span', 'cx-review-words');
        r.sub.append(r.words, el('span', 'chev'));
        r.explain = el('p', 'cx-review-explain');
        r.cmd = el('div', 'cx-review-cmd');
        const toggle = () => { entry.cxRevOpen = !entry.cxRevOpen; paintAutoReview(entry, entry.item || item); };
        r.sub.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
        r.sub.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggle(); } });
        r.box.append(r.sub, r.explain, r.cmd);
        (entry.head || entry.el).after(r.box);
      }
      const r = entry.cxRevParts;
      r.box.hidden = false;
      put(r.words, v.sub);
      r.words.classList.toggle('cx-review-warn', v.warn);
      shine(r.words, v.running);
      const canOpen = !!v.explain;
      r.sub.classList.toggle('cx-review-opens', canOpen);
      r.sub.classList.toggle('open', canOpen && !!entry.cxRevOpen);
      r.sub.setAttribute('aria-expanded', canOpen && entry.cxRevOpen ? 'true' : 'false');
      put(r.explain, v.explain);
      r.explain.hidden = !canOpen || !entry.cxRevOpen;
      put(r.cmd, v.command);
      r.cmd.hidden = !v.command;
    }
    /* ---- the safer suggestions after a refusal ---- */

    /* As Codex's page draws them in the turn it refused: while they are made, a line saying so; then the explanation,
       Codex's words before the choices, and the three choices, each a link-like line with an arrow before its label. A
       choice asks the host for a new chat with the earlier context ('cxRecourse' { turnId, prompt }); until the host
       says it is done ('cxRecourseDone'), every choice is held and the chosen one shimmers. `recourseNow` is what the
       last drawing of the log showed of them (recourseShown). */
    let recoursePending = null;
    let recourseNow = { shown: new Set(), blocked: new Set() };
    const readRecourse = () => recourseShown((typeof deps.entries === 'function' ? deps.entries() : []).map((e) => e && e.item).filter(Boolean));
    function chooseRecourse(r, s) {
      if (recoursePending || !r.turnId) return;
      recoursePending = { turnId: r.turnId, prompt: s.promptText };
      if (deps.api) deps.api.postMessage({ type: 'cxRecourse', turnId: r.turnId, prompt: s.promptText });
      repaintRecourse();
    }
    function repaintRecourse() {
      for (const e of typeof deps.entries === 'function' ? deps.entries() : []) if (e && e.el && e.item && e.item.otherKind === RECOURSE_KIND) paintRecourse(e, e.item);
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('message', (ev) => {
        const m = ev && ev.data;
        if (!m || m.type !== 'cxRecourseDone' || !recoursePending || String(m.turnId || '') !== recoursePending.turnId) return;
        recoursePending = null;
        repaintRecourse();
      });
    }
    function recourseChoice(r, s) {
      const pending = recoursePending && recoursePending.turnId === r.turnId ? recoursePending : null;
      const held = !!recoursePending;
      const b = el('span', 'cx-recourse-choice');
      b.setAttribute('role', 'button');
      b.tabIndex = held ? -1 : 0;
      if (held) b.setAttribute('aria-disabled', 'true');
      const arrow = el('span', 'cx-recourse-arrow');
      arrow.setAttribute('aria-hidden', 'true');
      arrow.innerHTML = RECOURSE_ARROW_SVG;
      const label = el('span', 'cx-recourse-label');
      for (const part of recourseLabel(s.label)) label.append(part.strong ? el('strong', null, part.text) : part.em ? el('em', null, part.text) : el('span', null, part.text));
      shine(label, !!pending && pending.prompt === s.promptText);
      b.append(arrow, label);
      const go = () => chooseRecourse(r, s);
      b.addEventListener('click', (e) => { if (e && e.stopPropagation) e.stopPropagation(); go(); });
      b.addEventListener('keydown', (e) => { if (e && (e.key === 'Enter' || e.key === ' ')) { if (e.preventDefault) e.preventDefault(); go(); } });
      return b;
    }
    function paintRecourse(entry, item) {
      const r = recourseOf(item);
      entry.el.classList.toggle('cx-recourse', !!r);
      if (!r) { if (entry.cxRecourse) entry.cxRecourse.hidden = true; return; }
      if (!entry.cxRecourse) {
        entry.cxRecourse = el('div', 'cx-recourse-box');
        entry.el.append(entry.cxRecourse);
      }
      const box = entry.cxRecourse;
      box.hidden = r.status === 'fallback';
      const key = JSON.stringify([r, recoursePending]);
      if (entry.cxRecourseKey === key) return;
      entry.cxRecourseKey = key;
      if (r.status === 'loading') {
        const line = el('span', 'cx-recourse-loading');
        line.setAttribute('role', 'status');
        line.setAttribute('aria-live', 'polite');
        const hand = el('span', 'cx-recourse-mark');
        hand.setAttribute('aria-hidden', 'true');
        hand.innerHTML = RECOURSE_HAND_SVG;
        line.append(hand, el('span', 'cx-recourse-loading-words', RECOURSE_WORDS.loading));
        box.replaceChildren(line);
        return;
      }
      if (r.status !== 'result') { box.replaceChildren(); return; }
      const text = el('p', 'cx-recourse-text');
      for (const part of recourseText(r.domain, r.topic, r.source)) {
        if (typeof part === 'string') { text.append(el('span', null, part)); continue; }
        const a = el('a', 'cx-link', part.link);
        a.setAttribute('href', part.href);
        a.addEventListener('click', (e) => { if (e && e.preventDefault) e.preventDefault(); if (deps.api) deps.api.postMessage({ type: 'openLink', href: part.href }); });
        text.append(a);
      }
      const more = el('div', 'cx-recourse-more');
      const list = el('div', 'cx-recourse-list');
      for (const s of r.suggestions) list.append(recourseChoice(r, s));
      more.append(el('div', 'cx-recourse-intro', RECOURSE_WORDS.intro), list);
      box.replaceChildren(text, more);
    }

    /* A review started in a conversation of its own (reviewDelivery 'detached'; item.reviewChat, its session id): its
       row opens that conversation in its tab, or brings its tab to the front, as the line a forked conversation starts
       with opens the conversation it names (openSibling), and the row does so by itself when it appears, as Codex's
       page goes to the review's conversation once it has started. A row drawn again from the log, after a reload,
       opens nothing by itself. */
    const REVIEW_CHAT_FRESH_MS = 10000;
    const reviewChatsSeen = new Set();
    const openReviewChat = (id) => { if (id && deps.api) deps.api.postMessage({ type: 'openSibling', sessionId: id }); };
    function paintReviewChat(entry, item) {
      const id = item.otherKind === 'review' && typeof item.reviewChat === 'string' ? item.reviewChat : '';
      entry.el.classList.toggle('cx-review-chat', !!id);
      if (entry.cxReviewOpen) entry.cxReviewOpen.hidden = !id;
      entry.cxReviewChat = id;
      if (!id || !entry.head) return;
      if (!entry.cxReviewOpen) {
        const go = el('span', 'tool-act cx-review-chat-open');
        go.setAttribute('aria-hidden', 'true');
        go.append(icon('link-external'));
        entry.cxReviewOpen = go;
        entry.head.addEventListener('click', () => openReviewChat(entry.cxReviewChat));
      }
      if (entry.cxReviewOpen.parentNode !== entry.head) entry.head.append(entry.cxReviewOpen);
      entry.head.setAttribute('aria-label', 'Open the review chat');
      entry.head.title = 'Open the review chat in a tab';
      if (reviewChatsSeen.has(id)) return;
      reviewChatsSeen.add(id);
      if (Number(item.at) > 0 && Math.abs(now() - Number(item.at)) < REVIEW_CHAT_FRESH_MS) openReviewChat(id);
    }
    /* An other row's detail, which chat.js shows as it is: none for automatic review. A model change or a rerouted
       request is a line across the log with an ⓘ. */
    function paintOther(entry, item) {
      if (!entry || !entry.el) return;
      /* chat.js wrote the row's classes anew: the marks the log's drawing gave it go back, and whether it is drawn is
         judged again at once, as paintTimeline judges it, since a row that changes (a review that reaches its verdict)
         is drawn again without the log being drawn again. */
      marksBack(entry.el);
      const calls = quietReview(item) || !REVIEW_KIND.test(String(item.otherKind || '')) ? null
        : callIds((typeof deps.entries === 'function' ? deps.entries() : []).map((e) => e && e.item));
      /* The suggestions' own row is judged at once too; any other is judged by the last drawing of the log. */
      if (item.otherKind === RECOURSE_KIND) recourseNow = readRecourse();
      mark(entry.el, 'cx-unshown', unshown(item, calls) || stopNote(item, stoppedNow) || item.quietTurn === true || recourseOut(item, recourseNow));
      paintRecourse(entry, item);
      if (entry.detailBox && !otherDetailShown(item)) entry.detailBox.hidden = true;
      paintAutoReview(entry, item);
      paintReviewChat(entry, item);
      if (entry.head) tip(entry.head, entry.head.getAttribute('title') || entry.head.dataset.tip || '');
      if (entry.summary) tip(entry.summary, entry.summary.getAttribute('title') || entry.summary.dataset.tip || '');
      const d = dividerOf(item);
      entry.el.classList.toggle('cx-divider', !!d);
      if (!d) { if (entry.cxDivider) entry.cxDivider.hidden = true; return; }
      if (entry.head) tip(entry.head, '');
      if (!entry.cxDivider) {
        entry.cxDivider = el('div', 'cx-divider-line');
        /* A model change has an icon before its words, as on Codex's page. */
        entry.cxDividerMark = el('span', 'cx-divider-mark');
        entry.cxDividerMark.setAttribute('aria-hidden', 'true');
        entry.cxDividerMark.append(icon('arrow-swap'));
        entry.cxDividerText = el('span', 'cx-divider-text');
        /* The ⓘ is a picture with a name a screen reader says, which takes the focus and shows its tip then, as Codex's
           page has it beside a model change. */
        entry.cxDividerInfo = el('span', 'cx-divider-info');
        entry.cxDividerInfo.append(icon('info'));
        entry.cxDivider.append(entry.cxDividerMark, entry.cxDividerText, entry.cxDividerInfo);
        entry.el.append(entry.cxDivider);
      }
      entry.cxDivider.hidden = false;
      const changed = item.otherKind === 'modelChanged';
      entry.cxDividerMark.hidden = !changed;
      put(entry.cxDividerText, d.text);
      const warn = reroutedWarning(item);
      entry.cxDividerInfo.hidden = !d.tip || !!warn;
      tip(entry.cxDividerInfo, warn ? '' : d.tip);
      if (changed) {
        entry.cxDividerInfo.setAttribute('role', 'img');
        entry.cxDividerInfo.setAttribute('aria-label', 'Model change warning');
        entry.cxDividerInfo.tabIndex = 0;
        entry.cxDividerInfo.dataset.tipFocus = 'true';
      }
      paintReroute(entry, warn);
    }
    /* A request rerouted to reduce the risk of cyber abuse ends its line with a button, whose tip holds the warning and
       stays while the pointer moves into it, so that its link can be clicked: chatgpt.com/cyber, which opens in the
       browser (reroutedWarning). The tip shows whenever the pointer or the focus is in the box that holds both
       (codex-timeline.css), so the button refers to it all along, and it goes with the box. */
    let rerouteSeq = 0;
    function paintReroute(entry, warn) {
      if (!warn) { if (entry.cxReroute) entry.cxReroute.hidden = true; return; }
      if (!entry.cxReroute) {
        const box = el('span', 'cx-reroute');
        const btn = el('button', 'cx-reroute-btn');
        btn.type = 'button';
        btn.append(icon('info'));
        const pop = el('span', 'cx-reroute-tip');
        pop.setAttribute('role', 'tooltip');
        pop.id = `cx-reroute-tip-${++rerouteSeq}`;
        btn.setAttribute('aria-describedby', pop.id);
        box.append(btn, pop);
        entry.cxDivider.append(box);
        entry.cxReroute = box;
        entry.cxRerouteBtn = btn;
        entry.cxRerouteTip = pop;
      }
      entry.cxReroute.hidden = false;
      entry.cxRerouteBtn.setAttribute('aria-label', warn.label);
      const key = JSON.stringify(warn.lines);
      if (entry.cxRerouteKey === key) return;
      entry.cxRerouteKey = key;
      entry.cxRerouteTip.replaceChildren(...warn.lines.map((parts) => {
        const line = el('span', 'cx-reroute-line');
        for (const p of parts) {
          if (typeof p === 'string') { line.append(el('span', null, p)); continue; }
          const a = el('a', 'cx-reroute-link', p.link);
          a.setAttribute('href', p.href);
          a.addEventListener('click', (e) => {
            e.stopPropagation();
            if (typeof e.preventDefault === 'function') e.preventDefault();
            if (deps.api) deps.api.postMessage({ type: 'openLink', href: p.href });
          });
          line.append(a);
        }
        return line;
      }));
    }

    /* ---- requests, in the place of the message box ---- */

    /* The first element under `node` whose classes hold `cls`. */
    function childOf(node, cls) {
      if (!node) return null;
      const q = typeof node.querySelector === 'function' ? node.querySelector(`.${cls}`) : null;
      if (q) return q;
      for (const c of node.children || []) {
        if (c && c.classList && c.classList.contains(cls)) return c;
        const f = childOf(c, cls);
        if (f) return f;
      }
      return null;
    }
    /* An MCP tool's parameters on its approval, in one box as the Claude Code panel's new look lists a tool's details,
       each one's name and its value on a line (codex-timeline.css), as Codex's page shapes them (paramList): the first
       four shown and Show N more items under them (Show fewer items once open), a long value folded with Expand under
       it (Collapse once open), a list of words a bulleted list. They stand in the place of the lines chat.js writes
       from the request's detail. */
    function paintParams(entry, req, open) {
      const list = open ? paramList(req) : [];
      if (entry.detail) {
        if (list.length) { if (!entry.detail.hidden) { entry.detail.hidden = true; entry.cxDetailHid = true; } }
        else if (entry.cxDetailHid) { entry.cxDetailHid = false; if (String(entry.detail.textContent || '').trim()) entry.detail.hidden = false; }
      }
      if (!list.length) { if (entry.cxParams) entry.cxParams.hidden = true; return; }
      if (!entry.cxParams) {
        entry.cxParams = el('div', 'cx-params');
        entry.cxParamOpen = new Set();
        (entry.detail || entry.heading).after(entry.cxParams);
      }
      entry.cxParams.hidden = false;
      const toggle = (words, on, fn) => {
        const t = el('button', `cx-param-toggle${on ? ' open' : ''}`);
        t.type = 'button';
        t.setAttribute('aria-expanded', on ? 'true' : 'false');
        t.append(el('span', null, words), icon('chevron-down'));
        t.addEventListener('click', (e) => { e.stopPropagation(); fn(); paintParams(entry, entry.item ? entry.item.request || req : req, true); });
        return t;
      };
      const all = !!entry.cxParamsAll;
      const rows = (all ? list : list.slice(0, 4)).map((p, n) => {
        const row = el('div', 'cx-param');
        row.append(el('div', 'cx-param-label', p.label));
        const on = entry.cxParamOpen.has(n);
        const value = el('div', `cx-param-value cx-param-${p.kind}${p.long && !on ? ' cx-param-folded' : ''}`);
        if (p.kind === 'list') {
          const ul = el('ul', p.items.length > 1 ? 'cx-param-bullets' : '');
          for (const x of (on ? p.items : p.items.slice(0, 4))) ul.append(el('li', null, x));
          value.append(ul);
        } else value.textContent = p.kind === 'json' && on ? p.more : p.text;
        row.append(value);
        if (p.long) {
          const t = toggle(on ? 'Collapse' : 'Expand', on, () => { if (entry.cxParamOpen.has(n)) entry.cxParamOpen.delete(n); else entry.cxParamOpen.add(n); });
          t.setAttribute('aria-label', `${on ? 'Collapse' : 'Expand'} ${p.label}`);
          t.classList.add('cx-param-more');
          row.append(t);
        }
        return row;
      });
      if (list.length > 4) rows.push(toggle(all ? 'Show fewer items' : `Show ${list.length - 4} more items`, all, () => { entry.cxParamsAll = !entry.cxParamsAll; }));
      entry.cxParams.replaceChildren(...rows);
    }
    /* An MCP tool's approval once answered, as Codex's page leaves it in the log: one folded row, Requested permission;
       opened, its question in grey and how it was answered (permissionAnswer). chat.js's card is put away under it, and
       the row stays whether the call was allowed or not. A request for permissions leaves none. */
    function paintAnswered(entry, item, req) {
      /* A request for permissions leaves no row once answered, as on Codex's page, whatever the answer. */
      if (item.decision && asksPermissions(req)) entry.el.hidden = true;
      const done = !!item.decision && mcpApproval(req);
      entry.el.classList.toggle('cx-perm-done', done);
      if (!done) { if (entry.cxPermRow) { entry.cxPermRow.hidden = true; entry.cxPermQa.hidden = true; } return; }
      entry.el.hidden = false;
      if (!entry.cxPermRow) {
        entry.cxPermRow = el('div', 'cx-form-row cx-perm-row');
        entry.cxPermRow.setAttribute('role', 'button');
        entry.cxPermRow.tabIndex = 0;
        const mark = el('span', 'cx-row-icon');
        mark.append(icon('extensions'));
        entry.cxPermLabel = el('span', 'cx-line-label', REQUESTED_PERMISSION);
        entry.cxPermRow.append(mark, entry.cxPermLabel, el('span', 'chev'));
        entry.cxPermQa = el('div', 'cx-form-qa cx-perm-qa');
        entry.cxPermAsked = el('span', 'cx-form-asked');
        entry.cxPermAnswer = el('span', 'cx-form-answer');
        entry.cxPermQa.append(entry.cxPermAsked, entry.cxPermAnswer);
        const toggle = () => { entry.cxPermOpen = !entry.cxPermOpen; paintAnswered(entry, entry.item || item, (entry.item || item).request || req); };
        entry.cxPermRow.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
        entry.cxPermRow.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggle(); } });
        entry.el.prepend(entry.cxPermRow, entry.cxPermQa);
      }
      entry.cxPermRow.hidden = false;
      entry.cxPermRow.classList.toggle('open', !!entry.cxPermOpen);
      entry.cxPermRow.setAttribute('aria-expanded', entry.cxPermOpen ? 'true' : 'false');
      entry.cxPermQa.hidden = !entry.cxPermOpen;
      put(entry.cxPermAsked, String(req.title || ''));
      entry.cxPermAsked.hidden = !String(req.title || '').trim();
      put(entry.cxPermAnswer, permissionAnswer(item));
    }
    /* What Codex adds to a permission request that chat.js draws as the other agents' pages do, in the Claude Code
       panel's new look (its question, the command or the change, Codex's answers numbered): an MCP tool's call Codex
       rates of elevated risk is headed Elevated Risk after a warning, in the warning's colour; an MCP tool's approval
       has its own words under its question (its _meta subtitle) and its parameters; and once answered it leaves its
       Requested permission row. In the everyday detail mode a command's request offers no rule for similar commands
       and a file change's shows no diff (everydayRequest). An open request is marked cx-asking, for its keys. */
    function paintPermission(entry, item) {
      const open = !item.decision && !entry.sent;
      const req = item.request || {};
      entry.el.classList.toggle('cx-asking', open);
      const link = linkRequest(req);
      entry.el.classList.toggle('cx-link', !!link);
      if (link) { paintLink(entry, item, link, open); return; }
      const asks = everydayRequest(req, prose());
      for (const b of entry.decide || []) if (b && b.dataset && b.dataset.decision === 'acceptWithExecpolicyAmendment' && asks.command) b.hidden = true;
      if (entry.cardDiff && asks.edit) {
        entry.cardDiff.hidden = true;
        /* chat.js capped the card's diff box before this (claude-box-cap.js); painting the cap again now that the box
           is hidden releases the box and the row under it. */
        const cap = typeof window !== 'undefined' ? window.ClaudeBoxCap : null;
        if (cap && entry.el.ownerDocument) cap.paint(entry.el, entry.el.ownerDocument);
      }
      const kind = childOf(entry.heading, 'perm-label');
      const risk = open && highRisk(req);
      if (kind) {
        kind.classList.toggle('cx-risk', risk);
        const mark = childOf(kind, 'cx-risk-mark');
        if (risk && !mark) {
          const m = el('span', 'cx-risk-mark');
          m.append(icon('warning'), el('span', null, 'Elevated Risk'));
          kind.prepend(m);
        } else if (!risk && mark) mark.remove();
      }
      const sub = open ? String(req.subtitle || '').trim() : '';
      if (sub && !entry.cxSub && entry.heading) { entry.cxSub = el('div', 'perm-desc cx-req-sub'); entry.heading.after(entry.cxSub); }
      if (entry.cxSub) { entry.cxSub.hidden = !sub; put(entry.cxSub, sub); }
      paintParams(entry, req, open);
      paintAnswered(entry, item, req);
    }
    /* An MCP server's request to open a link, as the Claude Code panel draws it (linkRequest): its title alone; a
       warning in strong type for a host that may imitate another site's; the address, its host in strong type; the
       server's words; and Open in browser, I'm done, continue and Decline side by side, not numbered. Open in browser
       opens the page each time it is pressed and answers nothing (an address that is not https is not opened, and its
       button says so); the other two answer through chat.js. Once answered the request leaves no row of its own, as
       that panel leaves none: the call that asked shows what the server was given. */
    const LINK_WORDS = Object.freeze({ imitates: 'This site’s name may imitate another site.', notHttps: 'Only an https address is opened in the browser' });
    function paintLink(entry, item, link, open) {
      if (entry.heading) entry.heading.replaceChildren(el('span', 'perm-label perm-heading', link.title));
      for (const part of [entry.what, entry.desc, entry.reason, entry.detail, entry.path, entry.fold, entry.hint]) if (part) part.hidden = true;
      if (entry.cxLinkFor !== link.url) {
        entry.cxLinkFor = link.url;
        if (entry.cxLink) entry.cxLink.remove();
        const box = el('div', 'cx-link-body');
        if (link.imitates) {
          const warn = el('p', 'perm-desc cx-link-imitates');
          warn.append(el('strong', null, LINK_WORDS.imitates));
          box.append(warn);
        }
        const addr = el('p', 'perm-desc cx-link-address');
        addr.append(el('span', null, link.scheme), el('strong', null, link.host), el('span', 'cx-link-capped', link.rest));
        const words = el('p', 'perm-desc cx-link-message', link.message);
        words.hidden = !link.message;
        box.append(addr, words);
        entry.cxLink = box;
        if (entry.heading) entry.heading.after(box);
        else entry.el.prepend(box);
      }
      const buttons = entry.decide || [];
      if (!entry.cxLinkOpen || !buttons.includes(entry.cxLinkOpen)) {
        const b = buttons.find((x) => x.dataset && x.dataset.decision === 'open');
        if (b) {
          delete b.dataset.decision;
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            const now = linkRequest(((entry.item || item).request) || {});
            if (now && now.opens && deps.api) deps.api.postMessage({ type: 'codexOpenUrl', url: now.url });
          });
        }
        entry.cxLinkOpen = b || null;
      }
      for (const b of buttons) {
        if (!b || !b.dataset) continue;
        delete b.dataset.key;
        if (b.dataset.decision === 'decline') b.dataset.esc = '';
      }
      if (entry.cxLinkOpen) {
        entry.cxLinkOpen.disabled = !open || !link.opens;
        entry.cxLinkOpen.title = link.opens ? '' : LINK_WORDS.notHttps;
      }
      if (item.decision) entry.el.hidden = true;
    }
    /* A question Codex asks is drawn by chat.js as the Claude Code panel's new look asks one (its card over the message
       box, the answers numbered, Other, Submit answer, Esc to cancel; once answered its Question row), and a line that
       counts down to the answer Codex gives by itself for one that does not wait for the user. Codex's suggestion of
       settings is a card of its own while it waits (settingsRequest), and an MCP server's form is drawn as that
       panel draws one (paintForm). An open question is marked cx-asking, for its keys. */
    function paintQuestion(entry, item) {
      const open = !item.decision && !entry.sent;
      entry.el.classList.toggle('cx-asking', open);
      if (!entry.cancel || !entry.actions) return;
      const settings = open ? settingsRequest(item) : null;
      if (settings) { paintSettings(entry, item, settings); return; }
      if (entry.cxSettings) { entry.cxSettings.hidden = true; entry.el.classList.remove('cx-settings'); undockSettings(entry); }
      const form = mcpForm(item);
      if (form) { paintForm(entry, item, form, open); return; }
      entry.cxAsk = true;
      /* The card is in the Tab order and keeps the focus when clicked away from its controls, like a question's card on
         Codex's page, where the number keys answer only while the focus is in the card (chat.js numberInCard). */
      entry.el.tabIndex = 0;
    }
    /* What the log says for an MCP server's form, worded as on Codex's page (Codex's settings suggestion,
       settingsRequest, included): `line` is "<name> requests information" while it waits and "<name> requested
       information" once answered. `result` is Accepted, Declined or Cancelled, from the answer's action (`action`, from
       the view model, else what this page sent). `decision` is the view model's. */
    const FORM_ANSWERS = Object.freeze({ accept: 'Accepted', decline: 'Declined', cancel: 'Cancelled' });
    function formWords(form, { decision = null, action = '' } = {}) {
      if (!decision) return { line: `${form.name} requests information`, result: '' };
      const result = FORM_ANSWERS[action] || (decision === 'answered' ? FORM_ANSWERS.accept : 'Completed');
      return { line: `${form.name} requested information`, result };
    }
    /* Draws the log's line for an MCP server's form, or for Codex's settings suggestion, as Codex's page draws one for
       each. While the form waits over the message box, or is queued behind another request there, the line is a grey
       "<name> requests information" where the form was asked (its place in the log kept by chat.js's askSlot or
       settleForms' cxSlot); while the form itself is in the log, the line sits over it. Once answered, the form is one
       folded row of its own, "<name> requested information", which opens to the form's text in grey and how it was
       answered. */
    function paintFormLine(entry, item, form) {
      if (!form) return;
      const words = formWords(form, { decision: item.decision, action: item.action || entry.cxAction || '' });
      const done = !!item.decision;
      if (!entry.cxFormWait) {
        entry.cxFormWait = el('div', 'cx-form-wait');
        entry.cxFormWaitLabel = el('span', 'cx-line-label');
        entry.cxFormWait.append(entry.cxFormWaitLabel);
      }
      put(entry.cxFormWaitLabel, words.line);
      const slot = entry.askSlot && entry.askSlot.parentNode ? entry.askSlot : entry.cxSlot;
      const away = !!(entry.el.parentNode && (entry.el.parentNode.id === 'dock' || entry.el.classList.contains('cx-form-queued')) && slot && slot.parentNode);
      if (!done && away) {
        if (entry.cxFormWait.parentNode !== slot) slot.replaceChildren(entry.cxFormWait);
        slot.hidden = false;
        slot.classList.add('cx-form-slot');
      } else {
        if (slot && entry.cxFormWait.parentNode === slot) { entry.cxFormWait.remove(); slot.hidden = true; slot.classList.remove('cx-form-slot'); }
        if (!done && !away && entry.cxFormWait.parentNode !== entry.el) entry.el.prepend(entry.cxFormWait);
        if (done && entry.cxFormWait.parentNode === entry.el) entry.cxFormWait.remove();
      }
      if (!entry.cxFormRow) {
        entry.cxFormRow = el('div', 'cx-form-row cx-form-line');
        entry.cxFormRow.setAttribute('role', 'button');
        entry.cxFormRow.tabIndex = 0;
        entry.cxFormRowLabel = el('span', 'cx-line-label');
        entry.cxFormRow.append(entry.cxFormRowLabel, el('span', 'chev'));
        entry.cxFormQa = el('div', 'cx-form-qa cx-form-line-qa');
        entry.cxFormAsked = el('span', 'cx-form-asked');
        entry.cxFormAnswer = el('span', 'cx-form-answer');
        entry.cxFormQa.append(entry.cxFormAsked, entry.cxFormAnswer);
        const toggle = () => {
          entry.cxFormOpen = !entry.cxFormOpen;
          const now = entry.item || item;
          paintFormLine(entry, now, mcpForm(now) || form);
        };
        entry.cxFormRow.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
        entry.cxFormRow.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggle(); } });
        entry.el.prepend(entry.cxFormRow, entry.cxFormQa);
      }
      entry.el.classList.toggle('cx-form-done', done);
      if (done) entry.el.hidden = false;
      entry.cxFormRow.hidden = !done;
      put(entry.cxFormRowLabel, words.line);
      entry.cxFormRow.classList.toggle('open', !!entry.cxFormOpen);
      entry.cxFormRow.setAttribute('aria-expanded', entry.cxFormOpen ? 'true' : 'false');
      entry.cxFormQa.hidden = !done || !entry.cxFormOpen;
      put(entry.cxFormAsked, form.message);
      entry.cxFormAsked.hidden = !form.message;
      put(entry.cxFormAnswer, words.result);
    }
    /* Codex's suggestion of settings for the task (settingsRequest), as Codex's page draws it in the message box's
       place: its title and the line under it (SETTINGS_WORDS), a × that
       cancels it; each setting's name, what it is now, an arrow and what to change it to (a menu of the reasoning
       efforts, a box for the number of sub-agents, which says so when it is below those already loaded or starting);
       Make this my default where the settings can be kept; Cancel, and Update for this session, Update my defaults
       once that is ticked. */
    const SETTINGS_WORDS = Object.freeze({ title: 'Update settings for better results?', subtitle: 'ChatGPT suggested these changes based on your request.',
      effort: 'Reasoning effort', limit: 'Subagent limit', save: 'Make this my default', cancel: 'Cancel', session: 'Update for this session', defaults: 'Update my defaults' });
    function paintSettings(entry, item, s) {
      entry.el.classList.add('cx-settings');
      if (!entry.cxSettings) {
        const c = { box: el('div', 'cx-settings-card') };
        entry.cxSettings = c.box;
        entry.cxSet = c;
        c.values = { ...s.values };
        const head = el('div', 'cx-settings-head');
        const words = el('div', 'cx-settings-words');
        words.append(el('div', 'cx-settings-title', SETTINGS_WORDS.title), el('div', 'cx-settings-sub', SETTINGS_WORDS.subtitle));
        c.close = el('button', 'cx-q-close');
        c.close.type = 'button';
        c.close.setAttribute('aria-label', 'Dismiss');
        c.close.append(icon('close'));
        c.close.addEventListener('click', (e) => { e.stopPropagation(); answerSettings(entry, false); });
        head.append(words, c.close);
        c.body = el('div', 'cx-settings-body');
        if (s.legacySummary) c.body.append(el('div', 'cx-settings-summary', s.legacySummary));
        const row = (label, previous, control) => {
          const r = el('div', 'cx-settings-row');
          r.append(el('span', 'cx-settings-name', label), el('span', 'cx-settings-was', previous), icon('arrow-right'), control);
          return r;
        };
        if (s.effort) {
          c.effort = el('select', 'cx-settings-effort');
          c.effort.setAttribute('aria-label', SETTINGS_WORDS.effort);
          for (const o of s.effort.options) { const opt = el('option', null, o.label); opt.value = o.value; c.effort.append(opt); }
          c.effort.value = c.values.reasoning_effort;
          c.effort.addEventListener('change', () => { c.values.reasoning_effort = c.effort.value; });
          c.body.append(row(SETTINGS_WORDS.effort, s.effort.previous, c.effort));
        }
        if (s.limit) {
          c.limit = el('input', 'cx-settings-limit');
          c.limit.type = 'number';
          c.limit.setAttribute('aria-label', SETTINGS_WORDS.limit);
          if (s.limit.minimum != null) c.limit.min = String(s.limit.minimum);
          if (s.limit.maximum != null) c.limit.max = String(s.limit.maximum);
          c.limit.step = '1';
          c.limit.value = String(c.values.max_concurrent_subagents == null ? '' : c.values.max_concurrent_subagents);
          c.limitError = el('div', 'cx-settings-error');
          c.limitError.setAttribute('role', 'alert');
          c.limit.addEventListener('input', () => { c.values.max_concurrent_subagents = c.limit.value; paintSettings(entry, entry.item || item, s); });
          c.body.append(row(SETTINGS_WORDS.limit, s.limit.previous, c.limit), c.limitError);
        }
        const foot = el('div', 'cx-settings-foot');
        if (s.canSave) {
          c.saveBox = el('input', 'cx-settings-save');
          c.saveBox.type = 'checkbox';
          c.saveBox.addEventListener('change', () => { c.values.scope = c.saveBox.checked ? 'save' : 'now'; paintSettings(entry, entry.item || item, s); });
          const label = el('label', 'cx-settings-default');
          label.append(c.saveBox, el('span', null, SETTINGS_WORDS.save));
          foot.append(label);
        }
        const buttons = el('span', 'cx-settings-buttons');
        c.cancel = el('button', 'cx-settings-cancel secondary', SETTINGS_WORDS.cancel);
        c.cancel.type = 'button';
        c.cancel.addEventListener('click', (e) => { e.stopPropagation(); answerSettings(entry, false); });
        c.update = el('button', 'cx-settings-update primary');
        c.update.type = 'button';
        c.update.addEventListener('click', (e) => { e.stopPropagation(); answerSettings(entry, true); });
        buttons.append(c.cancel, c.update);
        foot.append(buttons);
        c.box.append(head, c.body, foot);
        entry.el.append(c.box);
      }
      const c = entry.cxSet;
      c.spec = s;
      c.box.hidden = false;
      put(c.update, c.values.scope === 'save' ? SETTINGS_WORDS.defaults : SETTINGS_WORDS.session);
      if (c.saveBox) c.saveBox.checked = c.values.scope === 'save';
      const low = settingsTooLow(s, c.values.max_concurrent_subagents);
      if (c.limitError) { c.limitError.hidden = !low; put(c.limitError, low ? `Enter ${s.limit.minimum} or more to cover the subagents already loaded or starting.` : ''); }
      for (const b of [c.cancel, c.update, c.close]) b.disabled = !!entry.sent;
      if (c.update) c.update.disabled = !!entry.sent || low;
      /* Waits in the message box's place, like an MCP server's form (settleForms). */
      entry.cxDockable = true;
      dockables.add(entry);
      paintFormLine(entry, item, mcpForm(item));
    }
    /* The page's dock, where the message box is (deps.dock for a test), or null. */
    const dockEl = () => (typeof deps.dock === 'function' ? deps.dock() : typeof document !== 'undefined' && typeof document.getElementById === 'function' ? document.getElementById('dock') : null);
    /* Codex's page shows one request at a time, in the message box's place: a question of Codex's own (chat.js's ccAsk
       card) first, then an approval, then an MCP server's form (or the settings suggestion), the latest of each in the
       current turn, since the view model ends a turn's requests when the next turn starts. A request answered on this
       page stays until the view model records the answer. The exception is an approval whose call has a row of its
       own: chat.js puts it away as soon as it is answered, and the next request takes its place at once. The requests
       not shown are kept out of the page until their turn: an approval is hidden while its call's row stays in the log; a question is hidden while
       its Question row stays in the log; a form keeps its line in the log (cx-form-queued). chat.js leaves a form's
       card in the log, so this page moves the one shown into the dock itself, under Work locally and right over the
       box, which codex-timeline.css hides except for its line of buttons. The form's place in the log is kept (cxSlot)
       for its line, and the card goes back there once it stops waiting (undockSettings). Cards this page docks get
       the same docked mark as chat.js's own, so that redrawing the log takes them out of the dock. */
    const dockables = new Set();
    /* Approvals and Codex's own questions that are waiting (paintRequest), kept for settleForms. */
    const asking = new Set();
    const isApproval = (e) => e.item.kind === 'permission' || !!e.approvalCard;
    const isAsk = (e) => !!e.ccAsk && !e.approvalCard && e.item.kind === 'question';
    function settleForms() {
      if (!dockables.size && !asking.size) return;
      const entries = entriesNow().filter((e) => e && e.el && e.item);
      const forms = entries.filter((e) => e.cxDockable && e.item.kind === 'question');
      const asks = entries.filter((e) => !e.cxDockable && (isApproval(e) || isAsk(e)) && (!e.item.decision || e.cxQueued));
      dockables.clear();
      for (const e of forms) dockables.add(e);
      asking.clear();
      for (const e of asks) if (!e.item.decision) asking.add(e);
      if (!forms.length && !asks.length) return;
      const inDock = forms.find((e) => e.el.parentNode && e.el.parentNode.id === 'dock');
      const dock = dockEl() || (inDock ? inDock.el.parentNode : null);
      const box = dock ? [...dock.children].find((c) => c.id === 'composer') : null;
      const waits = (e) => !e.item.decision && !!e.el.parentNode;
      /* An approval or question still waits while chat.js shows it or this page holds it back; chat.js hides it once it
         is answered. */
      const waitsAsk = (e) => waits(e) && (!e.el.hidden || !!e.cxQueued);
      const open = entries.filter((e) => (e.cxDockable ? !!box && forms.includes(e) && waits(e) : asking.has(e) && waitsAsk(e)));
      const held = open.find((e) => e.sent && (e.cxDockable ? e.el.parentNode === dock : !e.cxQueued));
      const free = open.filter((e) => !e.sent);
      const latest = (f) => { for (let i = free.length - 1; i >= 0; i--) if (f(free[i])) return free[i]; return null; };
      const pick = held || latest((e) => !e.cxDockable && isAsk(e)) || latest((e) => !e.cxDockable && isApproval(e)) || latest((e) => !!e.cxDockable);
      for (const e of asks) {
        if (e === pick || e.item.decision) showAsk(e, dock);
        else if (waitsAsk(e)) holdAsk(e);
      }
      if (!forms.length || !box) return;
      for (const e of forms) {
        if (e === pick) {
          if (e.el.parentNode !== dock) {
            if (!e.cxSlot) { e.cxSlot = el('div', 'q-slot cx-card-slot'); e.cxSlot.hidden = true; }
            e.el.before(e.cxSlot);
          }
          e.el.classList.remove('cx-form-queued');
          e.el.classList.add('docked');
          if (e.el.nextElementSibling !== box) dock.insertBefore(e.el, box);
        } else {
          undockSettings(e);
          const queued = waits(e) && !e.sent;
          if (queued && e.el.parentNode && (!e.cxSlot || !e.cxSlot.parentNode)) {
            if (!e.cxSlot) { e.cxSlot = el('div', 'q-slot cx-card-slot'); e.cxSlot.hidden = true; }
            e.el.before(e.cxSlot);
          }
          e.el.classList.toggle('cx-form-queued', queued);
        }
        paintFormLine(e, e.item, mcpForm(e.item));
      }
    }
    function undockSettings(entry) {
      const slot = entry.cxSlot;
      if (!slot || !slot.parentNode) return;
      if (entry.el.parentNode && entry.el.parentNode.id === 'dock') {
        slot.before(entry.el);
        entry.el.classList.remove('docked');
      } else if (entry.el.classList.contains('cx-form-queued') && entry.item && !entry.item.decision) return;
      if (entry.cxFormWait && entry.cxFormWait.parentNode === slot) entry.cxFormWait.remove();
      slot.remove();
      entry.el.classList.remove('cx-form-queued');
    }
    /* Holds back an approval or a Codex question while another request is shown (settleForms). Hiding it keeps the
       keyboard handlers of chat.js and of this page (openRequest) from answering it instead of the shown request; a
       question's card also goes back to its place in the log, out of the dock where chat.js puts it, since chat.js
       answers the question it finds there. */
    function holdAsk(e) {
      e.cxQueued = true;
      e.el.hidden = true;
      if (isAsk(e) && e.el.parentNode && e.el.parentNode.id === 'dock' && e.askSlot && e.askSlot.parentNode) {
        e.askSlot.before(e.el);
        e.el.classList.remove('docked');
      }
    }
    /* Shows a held-back request again when its turn comes, or when it is answered while waiting, in the place chat.js
       gives it: a question's card over the box under Work locally while it waits, as chat.js docks it, and its place in
       the log once answered. */
    function showAsk(e, dock) {
      if (!e.cxQueued) return;
      e.cxQueued = false;
      if (!isAsk(e)) { if (!e.item.decision) e.el.hidden = false; return; }
      e.el.hidden = false;
      if (e.item.decision) { if (e.askSlot && e.askSlot.parentNode && e.el.parentNode && e.el.parentNode.id !== 'dock') e.askSlot.remove(); return; }
      if (!dock || (e.el.parentNode && e.el.parentNode === dock)) return;
      const over = [...dock.children].find((c) => c.classList && c.classList.contains('cx-where')) || [...dock.children].find((c) => c.id === 'composer');
      if (!over) return;
      dock.insertBefore(e.el, over);
      e.el.classList.add('docked');
    }
    /* Answers the suggestion: Update with the settings chosen; Cancel, and the ×, with no change: a decline, or for
       the suggestion of where to keep them alone, its own answer "no", as Codex's page answers. */
    function answerSettings(entry, update) {
      const item = entry.item;
      const c = entry.cxSet;
      if (!item || item.decision || entry.sent || !deps.api || !c) return;
      if (update && settingsTooLow(c.spec, c.values.max_concurrent_subagents)) return;
      entry.sent = true;
      const values = {};
      if (update) {
        values.scope = c.values.scope === 'save' && c.spec.canSave ? 'save' : 'now';
        if (c.spec.effort) values.reasoning_effort = c.values.reasoning_effort;
        if (c.spec.limit) values.max_concurrent_subagents = String(c.values.max_concurrent_subagents);
      } else if (c.spec.legacySummary != null) values.scope = 'no';
      const action = update || c.spec.legacySummary != null ? 'accept' : 'decline';
      entry.cxAction = action;
      paintSettings(entry, item, c.spec);
      deps.api.postMessage({ type: 'question', requestId: item.requestId, action, values });
    }
    /* Draws an MCP server's form (mcpForm) as the Claude Code panel draws one: MCP server "<name>" asks for your input,
       the server's words under it, the fields (chat.js questionForm, drawn as that panel's form), and Send and Decline.
       Send is chat.js's own Submit, which sends the answers; Decline declines the form; Esc cancels it (answerForm). Once
       answered the form is its row alone (paintFormLine), as on Codex's page. */
    function paintForm(entry, item, form, open) {
      entry.cxForm = form;
      entry.el.classList.add('cx-form');
      if (!entry.cxFormBuilt) {
        entry.cxFormBuilt = true;
        entry.cxFormDecline = el('button', 'cx-form-decline', 'Decline');
        entry.cxFormDecline.type = 'button';
        entry.cxFormDecline.addEventListener('click', (e) => { e.stopPropagation(); answerForm(entry, 'decline'); });
        /* chat.js answers its Submit from its click on the log; this notes that it was. */
        entry.submit.addEventListener('click', () => { if (!entry.sent) entry.cxAction = 'accept'; });
        put(entry.submit, 'Send');
        entry.cancel.hidden = true;
        entry.actions.replaceChildren(entry.submit, entry.cxFormDecline, entry.cancel);
        entry.cxFormWords = el('div', 'perm-desc cx-form-message');
        if (entry.form) entry.form.before(entry.cxFormWords);
        if (entry.hint) entry.hint.hidden = true;
      }
      /* The title uses the server's name. */
      if (entry.heading) entry.heading.replaceChildren(el('span', 'perm-label perm-heading', `MCP server \u201c${form.server}\u201d asks for your input`));
      put(entry.cxFormWords, form.message);
      entry.cxFormWords.hidden = !form.message;
      entry.cxFormDecline.disabled = !open;
      if (item.decision) entry.el.hidden = true;
      /* Waits in the message box's place (settleForms) and goes back to the log once answered. */
      entry.cxDockable = true;
      dockables.add(entry);
      if (item.decision) undockSettings(entry);
      paintFormLine(entry, item, form);
    }
    /* Answers form `entry` with `action`: 'accept' through chat.js's Submit, which sends its answers; 'decline' and
       'cancel' with nothing. */
    function answerForm(entry, action) {
      if (!entry || !entry.item || entry.item.decision || entry.sent) return;
      if (action === 'accept') { if (!entry.submit.disabled) entry.submit.click(); return; }
      if (action === 'cancel' && !entry.cancel.hidden) { entry.cancel.click(); return; }
      if (!deps.api) return;
      entry.sent = true;
      entry.cxAction = action;
      entry.submit.disabled = true;
      entry.cancel.disabled = true;
      if (entry.cxFormDecline) entry.cxFormDecline.disabled = true;
      deps.api.postMessage({ type: 'question', requestId: entry.item.requestId, action, values: {} });
    }
    function paintRequest(entry, item) {
      if (!entry || !entry.el || !item) return;
      /* A request's time shows when it was asked and, once answered, when it was answered (chat.js); the seconds after
         your message that chat.js writes after a time would read as how long it waited (codex-timeline.css). */
      entry.el.classList.toggle('cx-ranged', !!(item.decision && item.doneAt));
      /* A request's card is in the Tab order, like a question's card on Codex's page (chat.js gives it -1). */
      if ((item.kind === 'permission' || entry.approvalCard) && entry.decide) entry.el.tabIndex = 0;
      if ((item.kind === 'permission' || entry.approvalCard) && entry.decide) paintPermission(entry, item);
      else if (item.kind === 'question') paintQuestion(entry, item);
      if (!item.decision && !entry.cxDockable && (item.kind === 'permission' || entry.approvalCard || (entry.ccAsk && item.kind === 'question'))) asking.add(entry);
      /* Which waiting request stands over the message box, now that this one has changed. */
      settleForms();
    }
    /* A compaction is a row of the turn in Codex's words, not a line across the log. One still running shimmers, and
       says it can take a few minutes once it has run LONG_COMPACTION ms (by the host's time), drawn again then (and each
       second while the turn runs, tick). */
    function paintCompaction(entry, item) {
      entry.el.classList.add('cx-compaction');
      if (entry.label) put(entry.label, compactionWords(item, { prose: prose(), now: now() }));
      if (!entry.cxIcon) { entry.cxIcon = el('span', 'cx-row-icon'); entry.cxIcon.append(icon('fold')); if (entry.label) entry.label.before(entry.cxIcon); }
      /* Its words shimmer while it runs, as Codex's page has the line of a compaction under way. */
      if (entry.label) shine(entry.label, item.status === 'running');
      clearTimeout(entry.cxLongTimer);
      const left = item.status === 'running' && Number(item.at) > 0 ? Number(item.at) + LONG_COMPACTION - now() : 0;
      if (left > 0) entry.cxLongTimer = later(() => { const it = entry.item || item; if (it.kind === 'compaction') paintCompaction(entry, it); }, left + 20);
    }
    /* The line Codex's page draws across the log when the account's usage limit stopped a turn (usageLimitNotice): its
       words in the middle after an ⓘ, a rule on either side, which go, with the ⓘ, where the log is narrow
       (codex-timeline.css). chat.js writes the notice's words again as it draws it; they stay the line's words. */
    function paintNotice(entry, item) {
      const limit = usageLimitNotice(item);
      entry.el.classList.toggle('cx-limit', limit);
      const words = String(item.text || '');
      /* The error a turn failed with is the page's own row, as the Claude Code panel's new look draws a failed reply
         (chat.js fillTurnError). */
      if (!limit) {
        if (entry.cxLimit) { entry.cxLimit = null; entry.el.textContent = words; }
        return;
      }
      if (entry.cxLimit && entry.cxLimit.text.parentNode && entry.cxLimit.words === words && entry.el.textContent === words) return;
      const rule = () => { const r = el('span', 'cx-limit-rule'); r.setAttribute('aria-hidden', 'true'); return r; };
      const mark = el('span', 'cx-limit-icon');
      mark.append(icon('info'));
      const text = el('span', 'cx-limit-text', words);
      const label = el('span', 'cx-limit-label');
      label.append(mark, text);
      entry.el.textContent = '';
      entry.el.append(rule(), label, rule());
      entry.el.setAttribute('role', 'note');
      entry.cxLimit = { text, words };
    }
    /* Retry under the error a turn ended with because the server was busy (busyNotice), while that turn is the
       conversation's last and nothing runs, as Codex's page offers it; with this Codex it neither counts down nor
       retries by itself (Codex retries a busy server itself, its capacityErrorRetries). A click asks the host to start
       the turn again ('cxRetryCapacity'), once. */
    function paintRetry(entry, on) {
      if (!on) { if (entry.cxRetry) entry.cxRetry.hidden = true; return; }
      if (!entry.cxRetry) {
        const b = el('button', 'cx-retry', 'Retry');
        b.type = 'button';
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          if (b.disabled) return;
          b.disabled = true;
          if (deps.api) deps.api.postMessage({ type: 'cxRetryCapacity' });
        });
        entry.cxRetry = b;
      }
      if (entry.cxRetry.parentNode !== entry.el) entry.el.append(entry.cxRetry);
      entry.cxRetry.hidden = false;
    }
    /* Under the error a turn ended with because Codex is not signed in (authNotice), while that turn is the
       conversation's last and Codex has not been signed in since it first showed (setAuth): a line that says so and
       Sign in, which asks the host to sign in to Codex ('cxSignIn'). */
    function paintSignIn(entry, on) {
      if (on && entry.cxAuthAt == null) entry.cxAuthAt = signIns;
      if (!on || entry.cxAuthAt !== signIns) { if (entry.cxAuth) entry.cxAuth.hidden = true; return; }
      if (!entry.cxAuth) {
        const box = el('div', 'cx-auth-note');
        const b = el('button', 'cx-retry cx-auth-signin', 'Sign in');
        b.type = 'button';
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          if (deps.api) deps.api.postMessage({ type: 'cxSignIn' });
        });
        box.append(el('span', 'cx-auth-words', AUTH_WORDS), b);
        entry.cxAuth = box;
      }
      if (entry.cxAuth.parentNode !== entry.el) entry.el.append(entry.cxAuth);
      entry.cxAuth.hidden = false;
    }
    /*
     * A turn draws these lines (reconnectWords) while Codex reconnects to the model, from the head's retry, after the
     * signal Codex's page puts before them. Each run of reconnects has one line, and each further reconnect updates it
     * while nothing has come after it. The line sits after the row that was last when its run began. Once something of
     * the turn comes after it, the line goes, as Codex's page drops the retry with the next words of the reply. If
     * nothing of the turn came between them, the error the turn failed with replaces its last line, with its details
     * open if it has any; Codex's page puts the error there too.
     */
    let reconnects = [];
    let lastRetryAt = null;
    /* The head's retry the log was last drawn for (paintTimeline), which tick compares with the head's. */
    let paintedRetryAt = null;
    function reconnectRow() {
      const r = { el: el('div', 'cx-reconnect') };
      r.head = el('div', 'cx-reconnect-head');
      r.mark = el('span', 'cx-row-icon');
      r.mark.append(icon(SIGNAL));
      r.words = el('span', 'cx-reconnect-words');
      r.chev = el('span', 'chev');
      r.head.append(r.mark, r.words, r.chev);
      r.details = el('div', 'cx-reconnect-details');
      r.el.append(r.head, r.details);
      const toggle = () => { if (!r.details.textContent) return; r.open = !r.open; r.el.classList.toggle('open', r.open); r.head.setAttribute('aria-expanded', r.open ? 'true' : 'false'); };
      r.head.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
      r.head.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { if (typeof e.preventDefault === 'function') e.preventDefault(); toggle(); } });
      return r;
    }
    /* `items` are the log's items in order. */
    function paintReconnects(entries, byId, retry, turn, { items = [] } = {}) {
      const words = reconnectWords(retry);
      const lastEntry = [...entries].reverse().find((e) => e.el && e.el.parentNode) || null;
      if (words && retry.at !== lastRetryAt) {
        lastRetryAt = retry.at;
        const prev = reconnects[reconnects.length - 1];
        const r = prev && prev.turn === turn && lastEntry && prev.anchor === lastEntry.item.id ? prev : null;
        if (r) r.words = words;
        else if (lastEntry) reconnects.push({ turn, anchor: lastEntry.item.id, words, row: reconnectRow() });
      }
      reconnects = reconnects.filter((x) => { const a = byId.get(x.anchor); if (a && a.el.parentNode) return true; x.row.el.remove(); return false; });
      const order = new Map(items.map((it, i) => [it.id, i]));
      const lastOf = new Map(reconnects.map((x) => [x.turn, x]));
      /* Whether the error of the turn `x` belongs to took its line's place: the turn failed, this is its last line, and
         nothing but the turn's error and its end came after the row it follows. */
      const after = (x) => items.slice((order.has(x.anchor) ? order.get(x.anchor) : items.length) + 1).filter((it) => it.turn === x.turn);
      const replaced = (x) => x.turn != null && failedNow.has(x.turn) && lastOf.get(x.turn) === x
        && !after(x).some((it) => it.kind !== 'notice' && it.kind !== 'figures');
      /* Agent Tower's notices answered quietly (view-model foldNotices `foldIn`) fold into one line, so they do not
         count as the turn moving on. */
      const wentOn = (x) => x.turn != null && after(x).some((it) => it.kind !== 'notice' && typeof it.foldIn !== 'string');
      for (const x of reconnects) {
        const r = x.row;
        if (replaced(x) || wentOn(x)) { r.el.remove(); continue; }
        put(r.words, x.words.text);
        put(r.details, x.words.details);
        const more = !!x.words.details;
        r.chev.hidden = !more;
        r.el.classList.toggle('cx-reconnect-more', more);
        if (more) { r.head.setAttribute('role', 'button'); r.head.tabIndex = 0; r.head.setAttribute('aria-expanded', r.open ? 'true' : 'false'); } else { r.head.removeAttribute('role'); r.head.removeAttribute('aria-expanded'); }
        const a = byId.get(x.anchor).el;
        if (a.nextElementSibling !== r.el) a.after(r.el);
      }
    }
    /* A sub-agent's row is the Claude Code panel's new look's Agent row with its box (chat.js fillChild); what only
       Codex has is the sub-agent's own conversation, which a button at the right of the row opens in a tab of its own,
       the sub-agent's dot on it (media/codex-dots.js), and a message sent to or from one, which says so in the box. */
    /* A sub-agent the log knows no spawning call for (Codex reports some only by their activity) is the same Agent row
       as one under its call: the time line over it, Agent and its name, its state at the end; clicking the row opens
       its box, which for one that ended says its start and end times and how it ended, with Its steps when it has
       any. */
    function agentRow(entry, c) {
      const box = entry.childC;
      let r = entry.cxAgent;
      if (!r) {
        r = { meta: el('div', 'meta'), time: el('span', 'time'), head: el('div', 'tool-head'), name: el('span', 'tool-name', 'Agent'),
          summary: el('span', 'tool-summary'), state: el('span', 'tool-state'), open: false };
        r.meta.append(r.time);
        r.head.setAttribute('role', 'button');
        r.head.tabIndex = 0;
        r.head.append(r.name, r.summary, r.state, el('span', 'chev'));
        const toggle = () => { r.open = !r.open; shown(); };
        r.head.addEventListener('click', toggle);
        r.head.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
        entry.cxAgent = r;
      }
      const shown = () => {
        box.box.hidden = !r.open;
        r.head.setAttribute('aria-expanded', r.open ? 'true' : 'false');
        entry.el.classList.toggle('open', r.open);
      };
      if (r.head.parentNode !== entry.el) { box.box.before(r.meta); box.box.before(r.head); }
      entry.el.classList.add('cx-agent-row');
      put(r.time, box.time ? box.time.textContent : '');
      r.meta.hidden = !r.time.textContent;
      put(r.summary, String(c.title || '').trim());
      put(r.state, box.state ? box.state.textContent : '');
      const ended = !!c.status && c.status !== 'running';
      if (box.time && box.end && box.details) {
        const want = ended ? [box.time, box.end, box.last, box.list] : [box.head, box.last, box.details, box.list];
        if (ended && box.details.parentNode !== box.end) box.end.append(box.details);
        const now = box.box.children;
        if (now.length !== want.length || want.some((n, i) => now[i] !== n)) box.box.replaceChildren(...want);
        box.box.classList.toggle('ended', ended);
      }
      shown();
      return r.head;
    }
    function paintChild(entry, child, ownCard) {
      const c = child && typeof child === 'object' ? child : {};
      const message = c.said === 'message';
      const canOpen = !!c.childId && !message;
      const own = !!ownCard && !entry.head && !message && !!entry.childC;
      const host = own ? agentRow(entry, c) : entry.head || (entry.childC && entry.childC.head);
      if (!host) return;
      entry.el.classList.add('cx-child');
      if (!entry.cxChildOpen) {
        const b = el('button', 'tool-act cx-child-open');
        b.type = 'button';
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = entry.cxChildId;
          if (id && deps.api) deps.api.postMessage({ type: 'openConversation', sourceId: 'codex', sessionId: id });
        });
        entry.cxChildOpen = b;
      }
      const b = entry.cxChildOpen;
      if (b.parentNode !== host) host.append(b);
      if (entry.cxChildDot !== (c.childId || '')) {
        entry.cxChildDot = c.childId || '';
        const D = typeof self !== 'undefined' ? self.CodexDots : null;
        b.replaceChildren(D && c.childId ? D.dotEl(document, c.childId, 12) : icon('link-external'));
      }
      entry.cxChildId = c.childId || '';
      b.hidden = !canOpen;
      const name = String(c.title || '').trim() || 'Agent';
      b.setAttribute('aria-label', `Open ${name} subagent`);
      b.title = `Open ${name} in a tab`;
      if (message && entry.childC) put(entry.childC.state, childLine(c));
    }
    /* What only Codex has on a row other than a call's, after chat.js has filled it. */
    function paintItem(entry, item) {
      if (!entry || !entry.el || !item) return;
      if (item.kind === 'permission' || item.kind === 'question') { paintRequest(entry, item); railOverAsk(entry); }
      else if (item.kind === 'compaction') paintCompaction(entry, item);
      else if (item.kind === 'notice') paintNotice(entry, item);
      else if (item.kind === 'subagent') paintChild(entry, item, true);
      else if (item.kind === 'tool' && item.child && entry.childC) paintChild(entry, item.child);
      else if (item.kind === 'other' && entry.forked) paintForked(entry);
    }
    /* The rail (chat.css #rail) stays on the log's part of the page over an open request, as the rail beside Codex's own
       page stays over its message box with the approval in the box's place, and is hidden when there is no room for it,
       the request keeping its width; that part is the same on every agent's page (rail-over.js,
       claude-row-look.css). It is also the page's rail (`rail`, below), which chat.js measures once it has drawn a
       whole view (reset-dock.js after): the first view, the one a reset sends after another conversation is shown, a
       reload's; so that with no request yet the rail is kept off the message box in a window too short for it. */
    const railOver = RailOver ? RailOver.create() : null;
    function railOverAsk(entry) {
      if (railOver) railOver.request(entry);
    }
    /* The line a forked conversation starts with (chat.js createForked), as Codex's page draws it: a branch icon before
       Continued from chat, the two together between the line's rules. */
    function paintForked(entry) {
      if (entry.cxForkLabel || !entry.link || !entry.link.parentNode) return;
      const wrap = el('span', 'cx-fork-label');
      const mark = el('span', 'cx-fork-mark');
      mark.setAttribute('aria-hidden', 'true');
      mark.append(icon('repo-forked'));
      const first = entry.label && entry.label.parentNode === entry.link.parentNode ? entry.label : entry.link;
      first.before(wrap);
      wrap.append(mark, ...(first === entry.label ? [entry.label] : []), entry.link);
      entry.cxForkLabel = wrap;
      entry.el.classList.add('cx-forked');
    }
    /* A sub-agent's tab heads its log with a back arrow and the sub-agent's own name, as Codex's page does: the name
       from its agent path (`parent.agentName`, from the page's parent message), else its title. The arrow opens the
       conversation that started it, which its tip names. */
    let parentOwn = '';
    function paintParent(bar, parent) {
      if (parent && typeof parent === 'object') parentOwn = typeof parent.agentName === 'string' ? parent.agentName.trim() : '';
      const node = bar || (typeof document !== 'undefined' ? document.getElementById('parentBar') : null);
      if (!node || node.hidden) return;
      const h = head();
      const own = parentOwn || (h && typeof h.title === 'string' ? h.title.trim() : '');
      const label = node.querySelector('.parent-label');
      const title = node.querySelector('.parent-title');
      const back = node.querySelector('.parent-back');
      if (!own || !title) return;
      if (label) label.hidden = true;
      if (title.textContent !== own) { node.dataset.parentTitle = title.textContent; title.textContent = own; }
      if (back) tip(back, back.getAttribute('title') || back.dataset.tip || '');
    }
    /* The agent map's pill says its words, and what a click does in a tip drawn over the page. */
    function pillTip(node, words) { tip(node, words || ''); }
    /* The request waiting for an answer, the latest one shown: not one waiting its turn (settleForms). */
    function openRequest() {
      const entries = typeof deps.entries === 'function' ? deps.entries() : [];
      for (let i = entries.length - 1; i >= 0; i--) {
        const e = entries[i];
        if (e && e.el && e.el.classList.contains('cx-asking') && e.el.isConnected && !e.el.hidden && !e.el.classList.contains('cx-form-queued')) return e;
      }
      return null;
    }
    /* The keys Codex gives a request of its own beyond those chat.js gives every agent's (its numbers, and Enter on an
       answer picked of a question); none while a list is open over the message box. Esc declines a permission request,
       as Codex's own does, rather than stopping the turn (in the deny message box it only leaves the box); it cancels
       an MCP server's form and dismisses a question, and Enter, not in a box of several lines or on a button, sends a
       form. On Codex's suggestion of settings Esc cancels it. */
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', (e) => {
        if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key !== 'Escape' && e.key !== 'Enter') return;
        if (typeof deps.menuOpen === 'function' && deps.menuOpen()) return;
        /* Esc closes an open Find in session bar first (media/claude-find.js). */
        const bar = e.key === 'Escape' && typeof document !== 'undefined' ? document.getElementById('claudeFind') : null;
        if (bar && !bar.hidden) return;
        const entry = openRequest();
        if (!entry) return;
        if (entry.el && entry.el.classList.contains('cx-settings')) { if (e.key === 'Escape') { e.preventDefault(); answerSettings(entry, false); } return; }
        if (entry.cxForm) {
          if (e.key === 'Enter' && (e.shiftKey || (e.target && e.target.closest && e.target.closest('textarea, select, button, a[href], [role="button"], [contenteditable="true"]')))) return;
          e.preventDefault();
          answerForm(entry, e.key === 'Escape' ? 'cancel' : 'accept');
          return;
        }
        if (e.key !== 'Escape') return;
        if (entry.cxAsk) {
          /* As on Codex's card, the card handles Esc pressed anywhere inside it. Outside the card it handles Esc only
             where it takes the page's keys (deps.pageCardKey), never in a text field, so Esc in the message box still
             does what the box does with it. While something is open over the page (deps.covered) it does not handle
             Esc at all. */
          if (typeof deps.covered === 'function' && deps.covered(entry.el)) return;
          const inCard = !!e.target && typeof entry.el.contains === 'function' && entry.el.contains(e.target);
          if (!inCard && typeof deps.pageCardKey === 'function' && !deps.pageCardKey(e)) return;
          const close = childOf(entry.el, 'q-card-close');
          if (close && !close.disabled) { e.preventDefault(); close.click(); }
          return;
        }
        /* chat.js takes Esc in the deny message box: it moves the focus back to the card. */
        if (entry.denyBox && e.target === entry.denyBox) return;
        const no = (entry.decide || []).find((b) => b && b.dataset && b.dataset.decision === 'decline' && !b.hidden && !b.disabled);
        if (no) { e.preventDefault(); no.click(); }
      }, true);
    }
    /* ---- a proposed plan's card and Implement this plan? ---- */

    /* Implement this plan?, drawn the way the Claude Code panel's new look asks about a plan: the question in bold
       with a close button, then numbered answers. The first, Yes, implement this plan, is picked the way an answer is
       on Codex's card: while it is picked, its number is green and its row is lit. The second is a box to tell Codex
       what to do instead; its words go as the next message.
       Like the card of a question on Codex's page, the card takes the focus when it appears (focusImplement, called
       from chat.js), is in the Tab order, and keeps the focus when clicked away from its controls. With the focus in
       the card but not in a text field or on the question, 1 picks Yes and 2 moves to the box. Enter on the card sends
       the picked answer: Yes, or the words typed in the box. Down moves to the box, and Up in the box moves back to
       the card and picks Yes. As on Codex's page, the arrows, Enter and Esc act on the card from anywhere on the page
       while it shows, except from a text field (and Enter except from a control). None of them reach the card while
       something is open over the page.
       Enter in the empty box, or on the card after the box's words were deleted, dismisses the question and stays in
       plan mode. The × and Esc (anywhere on the card) dismiss it and leave plan mode, as Codex's page sets the next
       turn's mode back to the default. All of these answer through the question's own Yes and No; plan mode goes off
       through the page's own plan switch. */
    const IMPLEMENT_YES = IMPLEMENT_WORDS.yes;
    const IMPLEMENT_NO = IMPLEMENT_WORDS.no;
    /* How many frames focusImplement waits for the card to show before it stops trying to focus it. */
    const IMPLEMENT_FOCUS_FRAMES = 10;
    let implementCard = null;
    /* Resets the pick when a plan's question comes in: Yes, or the box's words if some are left in it. */
    let implementPick = () => {};
    function buildImplement() {
      const box = typeof document !== 'undefined' ? document.getElementById('implementAsk') : null;
      if (!box || box.querySelector('.cx-impl')) return;
      const yesOld = box.querySelector('.implement-yes');
      const noOld = box.querySelector('.implement-no');
      if (!yesOld || !noOld) return;
      const wrap = el('div', 'cx-impl');
      wrap.tabIndex = 0;
      implementCard = wrap;
      const head = el('div', 'cx-impl-head');
      const close = el('button', 'cx-impl-close');
      close.type = 'button';
      close.setAttribute('aria-label', 'Dismiss');
      close.title = 'Dismiss';
      close.append(icon('close'));
      head.append(el('span', 'cx-impl-q', IMPLEMENT_WORDS.question), close);
      const acts = el('div', 'cx-impl-acts');
      const yes = el('button', 'cx-impl-yes');
      yes.type = 'button';
      yes.dataset.key = '1';
      /* Up and Down arrows at the end of the row while Yes is picked, as Codex's card shows the keys that move away
         from the picked answer. Yes is both the first and the last answer, so both are drawn faint (.cx-impl-end). */
      const arrows = el('span', 'cx-impl-arrows');
      for (const way of ['up', 'down']) {
        const a = el('span', `cx-impl-arrow cx-impl-${way} cx-impl-end`);
        a.innerHTML = ANSWER_ARROW_SVG;
        arrows.append(a);
      }
      yes.append(el('span', 'cx-impl-label', IMPLEMENT_YES), arrows);
      const no = el('label', 'perm-deny-row cx-impl-no');
      const words = el('input', 'perm-deny cx-impl-words');
      words.type = 'text';
      words.placeholder = IMPLEMENT_NO;
      words.setAttribute('aria-label', `${IMPLEMENT_NO}. Enter sends these words, or with none dismisses the question.`);
      no.append(el('span', 'perm-key', '2'), words);
      acts.append(yes, no);
      wrap.append(head, acts);
      box.append(wrap);
      yes.addEventListener('click', () => yesOld.click());
      const dismiss = () => { words.value = ''; noOld.click(); };
      /* Leaves plan mode: the page's plan switch, pressed while it is on. */
      const leavePlan = () => {
        const plan = document.getElementById('planToggle');
        if (plan && !plan.hidden && plan.classList.contains('on')) plan.click();
      };
      const close_ = () => { leavePlan(); dismiss(); };
      const send = () => {
        const text = words.value.trim();
        if (!text) { dismiss(); return; }
        words.value = '';
        noOld.click();
        const input = document.getElementById('input');
        const form = document.getElementById('composer');
        if (!input || !form) return;
        input.value = text;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        if (typeof form.requestSubmit === 'function') form.requestSubmit(); else form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      };
      close.addEventListener('click', close_);
      /* Whether Yes is picked. As on Codex's card, the only answer starts out picked and marked; typing in the box
         picks the typed words instead, and Up picks Yes again. */
      let yesPicked = true;
      const pickYes = (on) => {
        yesPicked = on;
        yes.classList.toggle('picked', on);
        yes.setAttribute('aria-pressed', on ? 'true' : 'false');
        arrows.setAttribute('aria-hidden', on ? 'false' : 'true');
      };
      pickYes(true);
      implementPick = () => pickYes(!words.value.trim());
      yes.addEventListener('click', () => pickYes(true));
      words.addEventListener('input', () => pickYes(false));
      /* Enter on the card or from the page sends Yes while it is picked, and otherwise the box's words, as Codex's card
         sends a typed answer. With the box empty, send() dismisses the question and stays in plan mode. */
      const enter = () => { if (yesPicked) yes.click(); else send(); };
      /* While something is open over the page (deps.covered), the card handles no key, like Codex's card. */
      const covered = () => typeof deps.covered === 'function' && deps.covered(wrap);
      /* Up and Down work as on Codex's card for a question with one answer and a box for your own: Down moves to the
         box, Up in the box picks Yes and moves the focus to the card, and Up anywhere else picks Yes. Left and Right are
         left alone, as on a card with one question. Outside the box, the arrows do nothing in a text field or on the
         question. */
      const arrow = (e) => {
        if (box.hidden || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        const t = e.target;
        if (t === words && e.key === 'ArrowUp') { e.preventDefault(); pickYes(true); wrap.focus({ preventScroll: true }); return; }
        if (t && t.closest && t.closest('input, textarea, select, [contenteditable="true"], .cx-impl-q')) return;
        e.preventDefault();
        if (e.key === 'ArrowDown') words.focus();
        else pickYes(true);
      };
      words.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
        e.preventDefault();
        send();
      });
      wrap.addEventListener('keydown', (e) => {
        if (e.isComposing || box.hidden || covered()) return;
        if (e.key === 'Enter' && e.target === wrap && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); enter(); return; }
        arrow(e);
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        close_();
      });
      /* The arrows, Enter and Esc pressed outside the card. Codex's page handles them page-wide while its card shows;
         here they act on the card when they come from neither a text field nor a control, no request is waiting and
         nothing is open over the page (deps.pageKey). Esc dismisses the question and leaves plan mode, as on the card. */
      document.addEventListener('keydown', (e) => {
        if (box.hidden || !e.target || wrap.contains(e.target) || !/^(Arrow(Up|Down|Left|Right)|Enter|Escape)$/.test(String(e.key))) return;
        if (typeof deps.pageKey !== 'function' || !deps.pageKey(e, wrap)) return;
        if (e.key === 'Enter') { e.preventDefault(); enter(); return; }
        if (e.key === 'Escape') { e.preventDefault(); close_(); return; }
        arrow(e);
      });
      /* 1 and 2 work only while the focus is in the card, and not in its text fields or on its question. */
      document.addEventListener('keydown', (e) => {
        if (box.hidden || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || (e.key !== '1' && e.key !== '2')) return;
        const t = e.target;
        if (!t || !wrap.contains(t)) return;
        if (t.closest && t.closest('input, textarea, select, [contenteditable="true"], .cx-impl-q')) return;
        if ((typeof deps.menuOpen === 'function' && deps.menuOpen()) || covered()) return;
        e.preventDefault();
        if (e.key === '1') yes.click(); else words.focus();
      });
    }
    buildImplement();
    /* Called when a plan's question comes in: it starts with Yes picked, as Codex's card starts on its only answer, or
       with the words left in its box picked. */
    function implementComing() { implementPick(); }
    /* Focuses the Implement this plan? card once the card shows; returns true when the card has the focus. */
    function focusImplement(tries = 0) {
      const card = implementCard;
      if (!card || typeof document === 'undefined') return false;
      const box = document.getElementById('implementAsk');
      if (!box || box.hidden) return false;
      if (typeof card.getClientRects !== 'function' || card.getClientRects().length) card.focus({ preventScroll: true });
      if (document.activeElement === card) return true;
      if (tries < IMPLEMENT_FOCUS_FRAMES && typeof requestAnimationFrame === 'function') requestAnimationFrame(() => focusImplement(tries + 1));
      return false;
    }

    /* ---- a turn's change card ---- */

    /*
     * A turn's change card, as Codex's page draws it. View changes opens the turn's files in the editor's diff of several
     * files, titled as Codex's page heads its own, rather than the diff under the card; so does a click anywhere on the
     * card's head (a button over the whole of it, View changed files), and while the pointer is on the head or the focus
     * in it, its counts give way to View changes with an arrow out (codex-timeline.css). Each file's row, and the card
     * of a change to one file as a whole, shows its diff in a box over the page once the pointer has stayed on it
     * (previewOn).
     */
    function mountChanges(entry) {
      entry.cxView = true;
      entry.viewBtn.addEventListener('click', (e) => {
        e.stopImmediatePropagation();
        e.stopPropagation();
        if (deps.api && entry.item) deps.api.postMessage({ type: 'openChanges', itemId: entry.item.id });
      }, true);
      /* No tip over it, as on Codex's page: its words name it to a screen reader. */
      tip(entry.viewBtn, '');
      const head = entry.viewBtn.parentNode;
      if (head) {
        entry.cxHit = el('button', 'cx-changes-hit');
        entry.cxHit.type = 'button';
        entry.cxHit.setAttribute('aria-label', 'View changed files');
        entry.cxHit.addEventListener('click', (e) => { e.stopPropagation(); if (deps.api && entry.item) deps.api.postMessage({ type: 'openChanges', itemId: entry.item.id }); });
        head.classList.add('cx-changes-head');
        head.prepend(entry.cxHit);
      }
      if (entry.counts) {
        entry.cxHover = el('span', 'cx-changes-hover');
        entry.cxHover.setAttribute('aria-hidden', 'true');
        entry.cxHover.append(el('span', null, 'View changes'), icon('link-external'));
        entry.counts.after(entry.cxHover);
      }
      /* chat.js lists the files again on Show N more files and Collapse files, after which their rows are painted again. */
      if (entry.moreBtn) entry.moreBtn.addEventListener('click', () => paintChanges(entry));
    }
    function paintChanges(entry) {
      if (!entry.viewBtn) return;
      if (!entry.cxView) mountChanges(entry);
      const change = () => (entry.item && entry.item.change) || null;
      const ofFile = (p) => {
        const c = change();
        const part = c ? fileChange(c, { path: p }, -1) : null;
        return part && part !== c ? part : diffFiles(c).length === 1 ? c : null;
      };
      const rows = entry.files && !entry.files.hidden ? [...(entry.files.children || [])] : [];
      /* A file's row has no tip of its own, as on Codex's page, where a click on it opens the turn's changes and
         Ctrl or Cmd and a click the file itself: chat.js's "Open <file>" names only the second. */
      for (const row of rows) if (row && row.dataset && row.dataset.path) { row.removeAttribute('title'); previewOn(row, () => ofFile(row.dataset.path)); }
      previewOn(entry.el, () => (rows.length || diffFiles(change()).length !== 1 ? null : change()));
    }

    /* ---- a code review's prompt and a hook's feedback ---- */

    /* A review's prompt, which Codex's page shows as the message of yours the review answers: once the review has one,
       its line across the log gives way to the prompt drawn as your message is (chat.js's user row: its box, its time on
       the first line, then its words), so that it takes that row's look. */
    const KIT = typeof self !== 'undefined' && self.agentTowerKit ? self.agentTowerKit : null;
    const p2 = (n) => String(n).padStart(2, '0');
    const stampOf = (ms) => {
      if (!ms) return '';
      if (KIT && typeof KIT.stamp === 'function') return KIT.stamp(ms);
      const d = new Date(ms);
      return `${p2(d.getMonth() + 1)}/${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
    };
    function paintReview(entry) {
      const item = entry.item || {};
      const prompt = String(item.text || '').trim();
      entry.el.classList.toggle('cx-review-bubble', !!prompt);
      if (!prompt) {
        if (entry.cxPrompt) { entry.cxPrompt.el.remove(); entry.cxPrompt = null; }
        return;
      }
      if (!entry.cxPrompt) {
        const p = { el: el('div', 'msg user cx-review-msg') };
        const box = el('div', 'user-box');
        const fold = el('div', 'fold');
        const clip = el('div', 'fold-clip');
        const meta = el('div', 'meta');
        p.time = el('span', 'time');
        p.body = el('div', 'bubble');
        meta.append(p.time);
        clip.append(meta, p.body);
        fold.append(clip);
        box.append(fold);
        p.el.append(box);
        entry.cxPrompt = p;
      }
      if (entry.cxPrompt.el.parentNode !== entry.el) entry.el.append(entry.cxPrompt.el);
      put(entry.cxPrompt.time, stampOf(item.at));
      put(entry.cxPrompt.body, prompt);
    }
    /* The review's own work folded into one line under its prompt, Worked, as Codex's page draws it, in the look of a
       turn's Worked for (codex-composer.js foldRow): the rows after the prompt up to the review's reply (the last reply
       before your next message) show only while it is open. It is open while the review runs and folded once it is
       over, until a click opens or folds it. */
    const reviewOpen = new Map();
    const reviewLines = new Map();
    function reviewLine(id) {
      const r = { el: el('div', 'cx-worked tl cx-review-worked') };
      r.el.setAttribute('role', 'button');
      r.el.tabIndex = 0;
      r.label = el('span', 'cx-worked-label');
      r.el.append(r.label, el('span', 'chev'));
      const toggle = () => { reviewOpen.set(id, !r.open); repaint(); };
      r.el.addEventListener('click', toggle);
      r.el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
      return r;
    }
    function reviewWork(entries) {
      const out = new Set();
      const kept = new Set();
      entries.forEach((e, i) => {
        if (!e.review || !String(e.item.text || '').trim()) return;
        const id = e.item.id;
        let end = entries.findIndex((x, j) => j > i && x.item.kind === 'user');
        if (end < 0) end = entries.length;
        let reply = -1;
        for (let j = i + 1; j < end; j += 1) if (entries[j].item.kind === 'text') reply = j;
        const running = e.item.state === 'running';
        if (reply < 0 || running) reply = end;
        let r = reviewLines.get(id);
        if (!r) { r = reviewLine(id); reviewLines.set(id, r); }
        kept.add(id);
        r.open = reviewOpen.has(id) ? reviewOpen.get(id) : running;
        const cls = `cx-worked tl cx-review-worked${r.open ? ' open' : ''}${running ? ' running' : ''}`;
        if (r.el.className !== cls) r.el.className = cls;
        put(r.label, running ? 'Working' : 'Worked');
        r.el.title = r.open ? 'Fold the review’s work away' : 'Show what the review did';
        r.el.setAttribute('aria-expanded', r.open ? 'true' : 'false');
        if (e.el.nextElementSibling !== r.el) e.el.after(r.el);
        if (!r.open) for (let j = i + 1; j < reply; j += 1) out.add(entries[j]);
      });
      for (const [id, r] of reviewLines) if (!kept.has(id)) { r.el.remove(); reviewLines.delete(id); }
      for (const e of entries) if (out.has(e) || (e.el.cxMarks && e.el.cxMarks['cx-review-work-out'])) mark(e.el, 'cx-review-work-out', out.has(e));
    }
    /* The configuration sources of the hooks behind a hook's feedback (`entry`), found as Codex's page finds them for
       its Hook feedback link: the Stop hook runs whose feedback text equals this feedback's, taken from the runs its
       turn ended with (hookRuns in the turn's figures), or for feedback between turns from the runs of the turn before.
       [] when none is known, such as while its turn is still running. */
    function hookSources(entry) {
      const item = (entry && entry.item) || {};
      const words = String(item.text || '').trim();
      const list = typeof deps.entries === 'function' ? deps.entries() || [] : [];
      const figuresOf = (e) => (e && e.item && e.item.kind === 'figures' ? e.item : null);
      let fig = item.turn != null ? list.map(figuresOf).find((f) => f && f.turn === item.turn) : null;
      if (!fig) {
        const at = list.indexOf(entry);
        for (let i = (at < 0 ? list.length : at) - 1; i >= 0 && !fig; i--) fig = figuresOf(list[i]);
      }
      const out = [];
      for (const r of fig && Array.isArray(fig.hookRuns) ? fig.hookRuns : []) {
        if (!r || r.eventName !== 'stop' || !words) continue;
        const said = (Array.isArray(r.entries) ? r.entries : []).some((x) => x && x.kind === 'feedback' && String(x.text || '').trim() === words);
        if (said && r.source && !out.includes(r.source)) out.push(String(r.source));
      }
      return out;
    }
    /* A hook's feedback, which made the turn go on, and a notice Agent Tower sent the agent: their words on the right, as
       Codex's page draws a message from the user's side, folded to one dim line (asideFold) that a click opens on all of
       them and folds again, a click that selects words aside. A hook's feedback has its time on a line over its words,
       as the official panel shows a user message's time, and under them Hook feedback with its hook icon, a small link
       to the hooks' settings, and a Copy message button beside it while the feedback is hovered, as Codex's page draws
       it. */
    function paintAside(entry) {
      const item = entry.item || {};
      const line = asideFold(item);
      const hook = String(item.label || '') === 'Hook feedback';
      entry.el.classList.toggle('cx-hook', line != null);
      entry.el.classList.toggle('cx-notice', line != null && !hook);
      if (line == null) return;
      entry.el.open = true;
      if (!entry.cxFoldLine) {
        entry.cxFoldLine = el('div', 'cx-fold-line');
        if (entry.body && entry.body.parentNode === entry.el) entry.body.before(entry.cxFoldLine); else entry.el.append(entry.cxFoldLine);
        entry.cxFolded = true;
        entry.el.addEventListener('click', (e) => {
          if (e.target && typeof e.target.closest === 'function' && e.target.closest('summary')) return;
          try { const sel = typeof getSelection === 'function' ? getSelection() : null; if (sel && !sel.isCollapsed) return; } catch (_) { /* none */ }
          entry.cxFolded = !entry.cxFolded;
          entry.el.classList.toggle('cx-folded', entry.cxFolded);
        });
      }
      put(entry.cxFoldLine, line);
      entry.el.classList.toggle('cx-folded', entry.cxFolded !== false);
      if (hook && !entry.cxHookTime) {
        entry.cxHookTime = el('div', 'time cx-hook-time');
        entry.cxFoldLine.before(entry.cxHookTime);
      }
      if (entry.cxHookTime) {
        entry.cxHookTime.hidden = !hook;
        put(entry.cxHookTime, hook && entry.time ? entry.time.textContent : '');
      }
      if (hook && !entry.cxHookLabel) {
        entry.cxHookLabel = el('div', 'cx-hook-label');
        const copy = el('button', 'cx-hook-copy');
        copy.type = 'button';
        copy.setAttribute('aria-label', 'Copy message');
        copy.innerHTML = COPY_SVG;
        tip(copy, 'Copy message');
        copy.addEventListener('click', (e) => {
          if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
          if (deps.api) deps.api.postMessage({ type: 'copy', text: String((entry.item && entry.item.text) || '') });
          copy.replaceChildren(icon('check'));
          setTimeout(() => { copy.innerHTML = COPY_SVG; }, 1500);
        });
        const anchor = el('span', 'cx-hook-anchor');
        anchor.setAttribute('aria-hidden', 'true');
        anchor.innerHTML = ANCHOR_SVG;
        /* Opens Codex Settings at Hooks, at the layer of the hooks that gave this feedback (hookSources) when they all
           come from one. */
        const link = el('a', 'cx-hook-link');
        link.setAttribute('href', '#');
        link.append(anchor, el('span', null, 'Hook feedback'));
        link.addEventListener('click', (e) => {
          if (e && typeof e.preventDefault === 'function') e.preventDefault();
          if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
          const sources = hookSources(entry);
          if (deps.api) deps.api.postMessage({ type: 'codexHooksSettings', ...(sources.length ? { sources } : {}) });
        });
        entry.cxHookLabel.append(copy, link);
        entry.el.append(entry.cxHookLabel);
      }
      if (entry.cxHookLabel) entry.cxHookLabel.hidden = !hook;
    }

    /* ---- tips drawn over the page, in place of the browser's own ---- */

    let tipBox = null;
    let tipSeq = 0;
    let tipWatch = null;
    function tip(node, text) {
      if (!node) return;
      node.removeAttribute('title');
      if (text) node.dataset.tip = text; else delete node.dataset.tip;
    }
    /* Puts the tip's id in `node`'s aria-describedby (`on`), or takes it out, keeping the ids already there, as the
       hover boxes of codex-chrome.js do (describedBy there). */
    function describedBy(node, id, on) {
      const ids = String(node.getAttribute('aria-describedby') || '').split(/\s+/).filter((x) => x && x !== id);
      if (on) ids.push(id);
      if (ids.length) node.setAttribute('aria-describedby', ids.join(' '));
      else node.removeAttribute('aria-describedby');
    }
    /* While a tip shows, a change to the page that removes its control, or hides it with the hidden attribute, takes
       the tip away: a control taken out as the log is redrawn fires no event that would, the pointer's next mouseover
       aside, and one showing its tip for the focus (data-tip-focus) has no focusout. The check reads no layout, so a
       page that keeps changing while a tip shows (a reply streaming under the pointer) is not laid out for it. */
    function watchTip() {
      if (tipWatch || typeof MutationObserver !== 'function' || !document.body) return;
      tipWatch = new MutationObserver(() => {
        const node = tipBox && tipBox.cxFor;
        if (node && (!node.isConnected || (typeof node.closest === 'function' && node.closest('[hidden]')))) hideTip();
      });
      tipWatch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
    }
    /* A file's path (data-tip-mono, linkEl) is written in the editor's font, centred over the link as Codex's page
       puts the tip of a file's link, under it where there is no room above. The tip describes its control while it
       shows, as Codex's tooltips do. */
    function showTip(node) {
      if (tipBox && tipBox.cxFor !== node) hideTip();
      if (!tipBox) { tipBox = el('div', 'cx-tip'); tipBox.setAttribute('role', 'tooltip'); tipBox.id = `cx-tl-tip-${++tipSeq}`; document.body.append(tipBox); }
      const mono = node.dataset.tipMono === 'true';
      tipBox.classList.toggle('cx-tip-mono', mono);
      tipBox.textContent = node.dataset.tip;
      tipBox.cxFor = node;
      describedBy(node, tipBox.id, true);
      watchTip();
      tipBox.hidden = false;
      const at = node.getBoundingClientRect();
      const w = tipBox.offsetWidth;
      const h = tipBox.offsetHeight;
      const left = mono ? at.left + at.width / 2 - w / 2 : at.left;
      tipBox.style.left = `${Math.max(6, Math.min(left, window.innerWidth - w - 6))}px`;
      const gap = mono ? 4 : 6;
      const above = Math.max(6, at.top - h - gap);
      const below = at.bottom + gap;
      tipBox.style.top = `${mono ? (at.top - h - gap >= 6 ? above : below) : below + h > window.innerHeight - 6 ? above : below}px`;
    }
    /* A tip that goes takes its box out of the page, so that the page keeps no hidden box beside the one its own controls'
       hovers use (codex-chrome.js). */
    const hideTip = () => {
      if (tipWatch) { tipWatch.disconnect(); tipWatch = null; }
      if (!tipBox) return;
      if (tipBox.cxFor) describedBy(tipBox.cxFor, tipBox.id, false);
      tipBox.remove();
      tipBox = null;
    };
    /* A control the rest of the page names only with a title (a button, or a label standing for one, such as Send, Stop,
       a reply's Copy or a banner's Dismiss) lends it as its tip while the pointer is on it, as the browser does not show
       a webview's title in every VS Code; the title goes back when the pointer leaves, a new one the page set meanwhile
       kept. One inside an editor keeps the browser's, and the goal bar's buttons are left to the hover box codex-chrome.js
       gives them as the pointer first comes onto them, which takes their titles. A button whose menu is open
       (aria-expanded) shows none, and a press or a key takes the tip away, as the hover boxes of codex-chrome.js go:
       the tip of the header's Settings would otherwise stay over its menu's first row. */
    const LENDS = 'button[title], [role="button"][title], label[title]';
    let lent = null;
    const giveBack = () => {
      if (!lent) return;
      if (lent.getAttribute('title') === null && lent.dataset.tip) lent.setAttribute('title', lent.dataset.tip);
      delete lent.dataset.tip;
      lent = null;
    };
    const lend = (node) => {
      if (node === lent) { if (node.getAttribute('title')) { node.dataset.tip = node.getAttribute('title'); node.removeAttribute('title'); } return; }
      giveBack();
      if (node.closest('.monaco-editor, .goal-bar')) return;
      node.dataset.tip = node.getAttribute('title');
      node.removeAttribute('title');
      lent = node;
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('mouseover', (e) => {
        let node = e.target && e.target.closest ? e.target.closest(`[data-tip], ${LENDS}`) : null;
        if (node && node !== lent && node.getAttribute('title') !== null && node.dataset.tip === undefined) {
          if (node.getAttribute('title')) lend(node); else node = null;
        }
        if (node && node === lent && node.getAttribute('title')) lend(node);
        if (!node || node !== lent) giveBack();
        if (node && node.dataset.tip && node.getAttribute('aria-expanded') !== 'true') showTip(node); else hideTip();
      });
      document.addEventListener('mousedown', hideTip, true);
      document.addEventListener('keydown', hideTip, true);
      document.addEventListener('mouseleave', hideTip);
      document.addEventListener('scroll', hideTip, true);
      /* One that takes the focus to show its tip (data-tip-focus) shows it with the focus, as Codex's page does. */
      document.addEventListener('focusin', (e) => {
        const node = e.target && e.target.closest ? e.target.closest('[data-tip-focus][data-tip]') : null;
        if (node) showTip(node);
      });
      document.addEventListener('focusout', (e) => { if (e.target && e.target.dataset && e.target.dataset.tipFocus) hideTip(); });
    }
    /*
     * The shimmer over the words of what runs, as Codex's page has it (codex-timeline.css .cx-shimmer): a light band
     * passes over them at once, then every 3 s. Each time they come into sight again (scrolled back to, or the page
     * shown again) the band passes at once, as Codex's page starts its sweep when the words are seen.
     */
    const shining = new Set();
    let sight = null;
    /* The time the page's animations go by (deps.clock, else the page's own). */
    const clock = () => (typeof deps.clock === 'function' ? deps.clock() : typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());
    /* The band's own animation on `node`. */
    const sweeps = (node) => (typeof node.getAnimations === 'function' ? node.getAnimations().filter((a) => !a.animationName || a.animationName === 'cx-sweep') : []);
    const restart = (node) => { node.cxShineAt = clock(); for (const a of sweeps(node)) a.currentTime = 0; };
    function shine(node, on) {
      if (!node || !node.classList || node.classList.contains('cx-shimmer') === !!on) return;
      node.classList.toggle('cx-shimmer', !!on);
      if (on) node.cxShineAt = clock();
      if (!sight && typeof IntersectionObserver === 'function') {
        sight = new IntersectionObserver((seen) => { for (const s of seen) if (s.isIntersecting && shining.has(s.target)) restart(s.target); });
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden) for (const n of shining) restart(n); });
      }
      if (on) { shining.add(node); if (sight) sight.observe(node); } else { shining.delete(node); if (sight) sight.unobserve(node); }
    }
    const later = (fn, ms) => { const t = setTimeout(fn, ms); if (t && typeof t.unref === 'function') t.unref(); return t; };
    const timeOf = new WeakMap();
    /* The row of buttons of your message (chat.js's .user-actions). */
    const userActs = (e) => {
      if (e.cxUserActs && e.cxUserActs.parentNode === e.el) return e.cxUserActs;
      const kids = e.el && e.el.children ? [...e.el.children] : [];
      e.cxUserActs = kids.find((k) => /\buser-actions\b/.test(String(k.className || ''))) || null;
      return e.cxUserActs;
    };
    const reducedMotion = () => typeof window !== 'undefined' && (!!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      || !!(document.body && document.body.classList.contains('vscode-reduce-motion')));
    /*
     * A gallery's row (`first`, the first image's) as Codex's page draws it: under its words, a strip of the images of
     * `rows` side by side under a line down their left, each row's image moved into it; open until a click on the row
     * folds it (a click that does not reach chat.js, which would open the row's input and result instead). The strip
     * folds and unfolds in 0.2 s (codex-timeline.css), hidden at once as it folds, as Codex's page has it: its box
     * (cx-gallery-disc) keeps it, `aria-hidden` while folded.
     *
     * An image shows once it has loaded (settleImage). While the gallery's turn runs (`live`) and the gallery is open,
     * each new image comes in from its top left over 0.58 s and the line grows down with the first, and the
     * strip keeps its latest image in view until the user scrolls it, touches it or moves into it, as Codex's page
     * follows a gallery that grows. A gallery drawn once its turn is over (one reopened) shows its images at once.
     */
    const galleryOpen = new Map();
    function galleryRow(first, key, rows, live) {
      if (!first.cxStrip) {
        first.cxDisc = el('div', 'cx-gallery-disc');
        const clip = el('div', 'cx-gallery-clip');
        first.cxLine = el('div', 'cx-gallery-line');
        first.cxStrip = el('div', 'cx-gallery-strip');
        first.cxLine.append(first.cxStrip);
        clip.append(first.cxLine);
        first.cxDisc.append(clip);
        first.el.append(first.cxDisc);
        first.cxFollow = true;
        const stay = () => { first.cxFollow = false; };
        first.cxStrip.addEventListener('pointerdown', stay);
        first.cxStrip.addEventListener('focusin', stay);
        first.cxStrip.addEventListener('wheel', (ev) => { if (ev.deltaX || ev.shiftKey) stay(); });
      }
      first.cxGallery = key;
      if (first.head && !first.cxGalleryClick) {
        first.cxGalleryClick = true;
        first.head.addEventListener('click', (ev) => {
          if (!first.el.classList.contains('cx-gallery')) return;
          ev.stopPropagation();
          galleryOpen.set(first.cxGallery, !(galleryOpen.has(first.cxGallery) ? galleryOpen.get(first.cxGallery) : true));
          repaint();
        }, true);
      }
      const strip = first.cxStrip;
      const open = galleryOpen.has(key) ? galleryOpen.get(key) : true;
      const disc = first.cxDisc;
      disc.hidden = false;
      disc.setAttribute('aria-hidden', open ? 'false' : 'true');
      if (open) disc.removeAttribute('inert'); else disc.setAttribute('inert', '');
      /* Images come in so only while the gallery runs and is open; one drawn otherwise shows at once. */
      if (live && open && !first.cxShown) disc.classList.add('cx-reveal');
      let at = null;
      let added = false;
      for (const r of rows) {
        if (!r.madeBox) continue;
        if (at ? at.nextElementSibling !== r.madeBox : strip.children[0] !== r.madeBox) { if (at) at.after(r.madeBox); else strip.prepend(r.madeBox); }
        at = r.madeBox;
        added = settleImage(first, r.madeBox) || added;
      }
      first.cxShown = true;
      if (added && live && first.cxFollow && typeof strip.scrollTo === 'function') strip.scrollTo({ left: strip.scrollWidth, behavior: reducedMotion() ? 'auto' : 'smooth' });
      mark(first.el, 'cx-gallery-open', open);
      if (first.head) first.head.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    /* Marks `box`, an image in `first`'s gallery, ready once it shows and its picture has loaded (cx-ready), which
       gives it its room and the gallery its own once it is the first (codex-timeline.css), and starts it coming in
       where the gallery reveals its images (cx-reveal), the gallery's line with the first; true when it starts waiting
       for that now. One that could not load stays out of the way (chat.js puts a blank in its place, or the picture
       fails), as Codex's page keeps an image it could not load out of its gallery; a box with words in place of its
       picture (images turned off) shows them. chat.js may draw the picture again: it is waited for again. */
    function settleImage(first, box) {
      if (box.hidden || box.classList.contains('cx-ready')) return false;
      const img = typeof box.querySelector === 'function' ? box.querySelector('img') : null;
      const blank = typeof box.querySelector === 'function' ? box.querySelector('.image-blank') : null;
      if (box.cxSettled && box.cxSettled === (img || blank || true)) return false;
      box.cxSettled = img || blank || true;
      const ready = () => {
        if (box.cxSettled !== img) return;
        if (typeof box.getBoundingClientRect === 'function') box.getBoundingClientRect();
        box.classList.add('cx-ready');
        first.cxDisc.classList.add('cx-ready');
      };
      if (img && img.complete && img.naturalWidth > 0) ready();
      else if (img) img.addEventListener('load', ready, { once: true });
      else if (!blank) { box.classList.add('cx-ready'); first.cxDisc.classList.add('cx-ready'); }
      return true;
    }

    /* Draws what only a Codex page has over the rows chat.js draws: the galleries of the images a turn looked at, the
       reconnects to the model, Retry under a turn the busy server failed, the cards a turn proposes or changes, the
       lines of forms that wait, and the time under each turn's reply; hides the rows Codex's page does not draw. */
    /* A repaint of its own (the detail mode, a click, the seconds), after which the page draws its line again over the rows put away. */
    function repaint() {
      paintTimeline();
      if (typeof deps.lines === 'function') deps.lines();
    }
    function paintTimeline() {
      const entries = (typeof deps.entries === 'function' ? deps.entries() : []).filter((e) => e && e.item && e.el);
      const items = entries.map((e) => e.item);
      const byId = new Map(entries.map((e) => [e.item.id, e]));
      const stoppedBefore = stoppedNow;
      stoppedNow = stoppedTurns(items);
      failedNow = new Set(items.filter((it) => it.kind === 'figures' && it.turn != null && it.reason === 'error').map((it) => it.turn));
      const endedTurns = new Set(items.filter((it) => it.kind === 'figures' && it.turn != null).map((it) => it.turn));
      const endedBefore = endedNow;
      endedNow = endedTurns;
      /* The turn still running: its rows after your last message. */
      const h = head();
      let lastUser = -1;
      items.forEach((it, i) => { if (it.kind === 'user') lastUser = i; });
      const tail = items.slice(lastUser + 1);
      const working = !!h && h.status === 'working' && !tail.some((it) => it.kind === 'figures');
      const liveTurn = working ? ([...tail].reverse().find((it) => it.turn != null) || {}).turn : null;
      /* A call still running whose turn the user has just stopped, or whose turn has just ended, is drawn again at once,
         to end its card or to say it runs on in the background (paintTool). */
      for (const e of entries) {
        const it = e.item;
        if (it.kind === 'tool' && it.state === 'running' && (stoppedNow.has(it.turn) !== stoppedBefore.has(it.turn) || endedNow.has(it.turn) !== endedBefore.has(it.turn))) paintTool(e, it);
        /* So is a declined command whose review came after it, to draw it as automatic review's (autoDeclined). */
        else if (it.kind === 'tool' && e.head && declinedCommand(it) && !!autoDeclined(it, items) !== e.el.classList.contains('cx-autodeclined')) paintTool(e, it);
      }
      /* The images a turn looked at are one gallery where the first of them is (imageGalleries), as on Codex's page:
         the first image's row says how many there are, and under it, open until a click on it folds it, the images side
         by side; the other images' rows are put away after it, their images moved into it (galleryRow). */
      const counts = new Map();
      const inGallery = new Set();
      for (const gal of imageGalleries(items)) {
        const shown = gal.ids.map((id) => byId.get(id)).filter((e) => e && e.el.parentNode);
        if (!shown.length) continue;
        let at = null;
        /* Kept on the rows (mark): chat.js draws a row again over its own classes whenever its item changes, as a
           look's does once the usage of the call that made it comes, with nothing new in the log to draw the
           galleries again. */
        shown.forEach((e, n) => {
          mark(e.el, 'cx-gallery-more', n > 0);
          mark(e.el, 'cx-gallery', n === 0);
          if (at && at.nextElementSibling !== e.el) at.after(e.el);
          at = e.el;
          inGallery.add(e);
        });
        /* Its images come in as they come while its turn runs. */
        const galTurn = shown[0].item.turn;
        const galLive = working && galTurn != null && galTurn === liveTurn && !endedTurns.has(galTurn);
        galleryRow(shown[0], gal.key, shown, galLive);
        /* Its count rolls as it grows while its turn runs (paintCount). */
        shown[0].cxGalleryLive = galLive;
        counts.set(shown[0].item.id, shown.length);
      }
      for (const e of entries) {
        if (inGallery.has(e) || !e.madeBox) continue;
        for (const cls of ['cx-gallery', 'cx-gallery-more', 'cx-gallery-open']) mark(e.el, cls, false);
        if (e.madeBox.parentNode !== e.el && e.head) e.head.after(e.madeBox);
        if (e.cxDisc) e.cxDisc.hidden = true;
      }
      const recount = [...counts].filter(([id, n]) => (galleryCounts.get(id) || 1) !== n).map(([id]) => id);
      galleryCounts = counts;
      for (const id of recount) { const e = byId.get(id); if (e && e.head) paintTool(e, e.item); }
      /* A reconnect that comes before anything else of its turn belongs to the turn of your message it came after. */
      const retryTurn = liveTurn != null ? liveTurn : lastUser >= 0 ? items[lastUser].turn : null;
      paintReconnects(entries, byId, h && h.retry, retryTurn, { items });
      paintedRetryAt = h && h.retry ? h.retry.at : null;
      /* Retry stands under the busy server's error of the conversation's last turn, while nothing runs. */
      const lastTurn = ([...items].reverse().find((it) => it.turn != null) || {}).turn;
      const idle = !h || h.status === 'idle';
      for (const e of entries) if (busyNotice(e.item) || e.cxRetry) paintRetry(e, busyNotice(e.item) && idle && e.item.turn === lastTurn && !items.slice(items.indexOf(e.item) + 1).some((it) => it.kind === 'user'));
      for (const e of entries) if (authNotice(e.item) || e.cxAuth) paintSignIn(e, authNotice(e.item) && e.item.turn === lastTurn && !items.slice(items.indexOf(e.item) + 1).some((it) => it.kind === 'user'));
      const stopped = stoppedNow;
      const calls = callIds(items);
      /* A turn Codex refused and has safer suggestions for shows your message and the suggestions alone. */
      recourseNow = recourseShown(items);
      for (const e of entries) {
        /* A stopped turn's figures go only where no reply carries them (a row of their own). */
        const quiet = stopNote(e.item, stopped);
        const out = recourseOut(e.item, recourseNow);
        if (e.item.kind === 'figures') {
          /* Nor does a turn that failed write them: Codex's page shows the error alone. Nor one with nothing else in the
             log, such as a turn whose prompt a UserPromptSubmit hook blocked, which Codex keeps no message of: Codex's page
             draws nothing for it. */
          const alone = e.item.turn != null && !items.some((it) => it !== e.item && it.turn === e.item.turn && it.kind !== 'figures');
          if (e.row) e.row.classList.toggle('cx-unshown', quiet || failedNow.has(e.item.turn) || out || alone);
          mark(e.el, 'cx-unshown', unshown(e.item) || alone);
          if (out) mark(e.el, 'cx-unshown', true);
        }
        /* A call of a turn that ended with a quiet reply is hidden with it (view-model hushTurn). */
        else mark(e.el, 'cx-unshown', unshown(e.item, calls) || quiet || e.item.quietTurn === true || out);
      }

      for (const e of entries) {
        if (e.review) paintReview(e);
        else if (e.item.kind === 'aside') paintAside(e);
        else if (e.changes) paintChanges(e);
        /* A turn's change card is not drawn in the everyday detail mode, as on Codex's page. */
        if (e.changes) e.el.classList.toggle('cx-prose-out', prose());
      }
      reviewWork(entries);

      paintParent(null);
      /* While a request waits in its place, the message box is put away, as on Codex's page. */
      if (typeof document !== 'undefined' && document.body) document.body.classList.toggle('cx-request-open', !!openRequest());

      /* A reply with buttons gets its time at the end of its row of buttons; where the page's own times are turned
         off (agentTower.chat.timestamps), your message gets its time among its buttons. Both show while the
         pointer is over the message, with the full time in their tip, as on Codex's page (codex-timeline.css). */
      for (const e of entries) {
        if (!e.item) continue;
        const user = e.item.kind === 'user';
        const host = user ? userActs(e) : e.item.kind === 'text' && e.acts ? e.meta || e.acts : null;
        if (!host) continue;
        let t = timeOf.get(e);
        if (!t) { t = el('span', user ? 'cx-user-time' : 'cx-reply-time'); timeOf.set(e, t); }
        put(t, e.item.at ? replyTime(e.item.at, now()) : '');
        const full = e.item.at ? fullTime(e.item.at) : '';
        if (t.getAttribute('title') !== full) { if (full) t.setAttribute('title', full); else t.removeAttribute('title'); }
        if (t.parentNode !== host || (!user && t !== host.lastElementChild)) host.append(t);
      }
    }

    /* Each second: the words of a compaction that runs, and the seconds left on a question Codex answers by itself. */
    function tick() {
      /* A reconnect changes the head alone, which draws no row of the log: the log is drawn again for its line, each
         reconnect as it comes, as Codex's page counts them. */
      const h = head();
      const retry = h && h.retry && typeof h.retry === 'object' ? h.retry : null;
      if (retry && retry.at !== paintedRetryAt) repaint();
      const entries = typeof deps.entries === 'function' ? deps.entries() : [];
      for (const e of entries) if (e && e.item && e.item.kind === 'compaction' && e.item.status === 'running' && e.el) paintCompaction(e, e.item);
      /* The seconds left on a question Codex answers by itself. */
      for (const e of entries) if (e && e.cxAsk && e.item && e.item.kind === 'question' && !e.item.decision && e.item.blocking === false && e.el) paintQuestion(e, e.item);
    }

    return { paintTool, paintOther, paintRequest, paintItem, pillTip, paintParent, paintTimeline, tick, clockName, setDetail, detail: () => detail, setAuth, focusImplement, implementComing,
      rail: railOver };
  }

  /* A long conversation's older turns on a Codex page, as Codex's own page loads them: the reader within OLDER_EDGE px of
     the log's top, or rows that do not reach that far past the log's height, ask for the next page by themselves; while
     they are read, and after none came or the read failed, the top of the log shows nothing. A failure is tried again
     once the reader scrolls up at the top (`wheel`), not by itself. `s` is chat.js's { offered, busy, none, error,
     staged, held, top, height, view, wheel }; olderView answers as chat.js's earlierView does. */
  const OLDER_EDGE = 64;
  function olderDue(s) {
    const v = s && typeof s === 'object' ? s : {};
    if (!v.offered || v.busy || v.none || v.staged || v.held || (v.error && !v.wheel)) return false;
    return Number(v.top) <= OLDER_EDGE || Number(v.height) - Number(v.view) <= OLDER_EDGE;
  }
  function olderView() {
    return { line: '', quiet: true, button: '', reason: '' };
  }

  return { timeOfDay, replyTime, unwrapShell, shellCommand, commandDialect, declinedCommand, STOPPED_END, LEFT_END, clockName, DETAIL_MODES, OLDER_EDGE, olderDue, olderView,
    detailLevel, everydayRequest, unshown, stoppedTurns, stopNote, imageGalleries, otherDetailShown, dividerOf,
    MODEL_CHANGE_TIP, mcpForm, IMPLEMENT_WORDS, compactionWords, LONG_COMPACTION, childLine, diffFiles,
    fileChange, fileCounts, langOf, usageLimitNotice, commandOutput, reroutedWarning, reconnectWords, busyNotice, signedInReading,
    asideFold, fullTime, reviewView, DIFF_EMPTY, mcpResult, rawOutput, NO_CONTENT, settingsRequest, settingsTooLow,
    mcpApproval, highRisk, paramList, permissionAnswer, REQUESTED_PERMISSION, create, askWords, linkRequest, quietReview, callIds, autoDeclined,
    RECOURSE_KIND, RECOURSE_WORDS, recourseOf, recourseText, recourseLabel, recourseShown, recourseOut, focusFold, focusWords };
}));
