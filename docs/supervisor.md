# Supervisor panel

In the **Supervisor** panel, you can choose which conversations a supervisor manages and see which supervisor leads each one. A Claude Code, Codex, Antigravity or OpenCode conversation can supervise conversations from all four agents; it can read their work plans and latest replies, pass your words on to them and receive notices from Agent Tower when one needs you.

## Find the panel

Open **Supervisor** in VS Code's bottom panel, beside tabs such as **Problems**, **Output** and **Terminal**. It has its own tab with one view, also named **Supervisor**. The view appears only in a trusted workspace. In Restricted Mode, Agent Tower doesn't start its supervisors in that window.

The panel shows the list for the conversation in front, the one you see in Agent Tower's **Work plan** view. To see another conversation's list, choose it in the **Supervisor** box at the top of the panel.

With no conversation in front and none picked, you'll see `Open a conversation. The conversations ticked here are the ones it manages.`

### Look at another conversation's list

The box appears when there's a conversation to pick besides the one in front. Its first choice is **The conversation in front**. It offers up to 50 conversations, listing supervisors first, open or not, followed by open conversations that can be supervisors. In each part, the most recently active conversation comes first.

A conversation that another supervisor manages can't be a supervisor, so it doesn't appear among the choices. Each conversation's title is followed by its agent in parentheses, such as `Docs pass (Codex)`. Hover over the box to see `The conversation whose list this is`.

Once you pick another conversation, the heading shows its title and the boxes you tick change its list. The conversation in front appears as a row, and you can tick it while it's open.

Your choice stays in place when you switch tabs. Choose **The conversation in front** to follow the front tab again. If the conversation you picked drops out of the box, the panel goes back to the one in front.

## Read the panel

![The Supervisor panel with the conversations a supervisor manages ticked, grouped by window and agent](../images/shots/supervisor.png)

The heading reads `<title> manages N conversations`, with the title of the conversation whose list you're viewing, or `This new conversation` if it doesn't have a title yet. If the heading won't fit on one line, the text after the title starts on the next. If the title itself won't fit on one line, hover over the shortened title ending in `…` to read it in full.

When the supervisor manages at least one other conversation, you see the crown icon after the title in the heading. You'll also see it when **All, including new ones** or **New conversations** is on, even if the list is empty (see [Choose which conversations to manage](#choose-which-conversations-to-manage)). As in the supervisor's [chat tab icon](chat.md#a-chat-tabs-icon), the agent's square has a gold crown in place of its letter, but the heading icon has no status dot. The square is filled while the supervisor's agent is running and becomes an outline when it stops.

The heading shows the list size as `manages <N> conversations` or, for an empty list, `manages no conversations`. Other counts can follow it:

- `, <A> active` appears while some conversations on the list aren't active and counts the [active conversations](#conversation-limits). Hover over `<A> active` to see `<A> of the <N> conversations on this list are active: open, at work, waiting for you, asking you a question in its plan, running background work it started, put on the list in the last hour, or active in the last hour. Once the list has 100 active conversations, no conversation can join it; one already on it stays when it becomes active again, so this count can exceed 100 for a while. The others don't count toward the limit.`
- `, <M> not open` appears if some conversations aren't [open](#groups-of-rows). Hover over it to see `<M> of the <N> conversations on this list are not open and not listed below. One that isn't open counts toward the list's limit of 100 active conversations only while it is active otherwise.`
- `: leads <L>, observes <K>` follows the other counts when this supervisor leads at least one conversation on its list and observes another. `<L>` and `<K>` count the conversations marked **Lead** and **Observer** respectively (see [See who leads a conversation](#see-who-leads-a-conversation)). The heading omits `leads` when the supervisor only observes.

You may also see `<N> ticked conversations are not open, so they are not listed below.` Choose **Untick them** to remove those conversations from the list.

### Groups of rows

Only open conversations appear as rows. A conversation is open while a VS Code window shows it, or while its agent runs a turn, waits for you or runs background work in Agent Tower's background process without a page open. Once you close a conversation's tab and it goes idle, it no longer appears, even though the background process keeps it for a while; if it's on the list, it counts toward `M not open`. With no other conversation open, you'll see `No other conversation is open in a VS Code window or running in the background.`

Claude Code conversations in VS Code windows on this machine are grouped by window, starting with the window that shows the panel's conversation. Each of these groups shows the window's name followed by `VS Code window, Claude Code only` in grey. After the window groups, **Claude Code** lists Claude Code conversations that no window shows; **Codex**, **OpenCode** and **Antigravity** follow, each with all open conversations for that agent across windows.

Within each group, ticked rows come before the fainter unticked ones, and each set starts with the most recently active conversation.

#### Conversations with no messages yet

Before you send the first message, a conversation appears only while a VS Code window shows it. For example, if you start one with **New Conversation** and close its tab without sending a message, it no longer appears. While a window shows it, the row title is **New conversation**, and the **Supervisor** box lists it as `New conversation (<agent>)`. The new conversation that the chat sidebar keeps ready while it has nothing else to show doesn't appear until you send it a message, just as the **Conversations** sidebar leaves it out.

A Claude Code conversation with no messages appears in the group for the window that shows it; until that window reports that it's showing the conversation, the row appears in the group for the window whose first workspace folder matches the conversation's folder.

#### Tick a whole group

Use the box beside a group name to tick or untick every conversation in that group that isn't a supervisor. A count such as `1/2` means one of the group's two rows is ticked.

The group box shows a dash when only some rows are ticked. When every row is a supervisor, the box is greyed out.

### What a row shows

A dot before each title shows what the conversation is doing. Hover over the dot to see its status: a filled green dot means `working`, a green ring means `turn ended; background work still running`, and a red dot means `waiting for you`.

Click a title to open the conversation. A title that doesn't fit on one line ends with `…`; hover over it to see the full title. A supervisor's title isn't shortened, so its crown icon stays after the last word. A bell after the title means you have an unread reply or you've marked the conversation with **Mark as Unread**, the same conversations that have a bell in the **Conversations** sidebar.

When more than one process has a Claude Code or Codex conversation open, `N processes` appears in red after its title, and its hover lists each process's ID, when it started and where it runs.

At the right of the row, you'll see how long it's been since the conversation was active: `just now`, then minutes (`5m ago`), hours up to 48 (`3h ago`), and then days (`2d ago`).

### Ticked rows

A ticked row shows the titles of up to two [plan rows](work-plan.md#rows-and-states) in progress, joined with ` · `. With no plan row in progress, it shows `working`, `running background work`, `waiting for you`, `finished, not read yet` or `idle`. A ticked row also shows `N questions for you` when the plan is waiting on answers from you.

On each ticked row, **Lead** or **Observer** shows the current supervisor's role for that conversation. An eye after the time means other supervisors also manage the conversation, and the number beside it says how many.

Hover over or focus the eye to see `Also managed by N other supervisors` and their names. The lead appears first, marked `lead`, with the others under `also observing`. Click a name in that list, or the name of a supervisor above the list, to open its conversation.

When the panel is 420 pixels wide or narrower, a ticked row's plan titles, state and question count go on a line of their own under its title. So do [**Lead it from here**](#take-the-lead) and the [`a supervisor`](#make-a-conversation-a-supervisor) label. At about 390 pixels or narrower, the question count, **Lead it from here** and **Stop the old process** move down one more line, under the state or the `N processes` count. In a wider panel, if a supervisor's row runs low on space, its `a supervisor` label shortens first so the title and its crown icon stay on one line.

## Make a conversation a supervisor

The heading names the conversation; tick the rows you want it to manage. The first tick makes it a supervisor. With the list empty and **All, including new ones** and **New conversations** both off, a prompt appears under the heading if there's a conversation you can tick: `Tick a conversation below to make "<title>" its supervisor.` Hover over a row's box to see `Managed by this conversation`.

A supervisor's own row reads `a supervisor` after its title. Its box is greyed out; hovering over it shows `This conversation is a supervisor, and a supervisor is not managed by another`.

For Claude Code, Codex, OpenCode or Antigravity, choose a [token mode](token-costs.md#choose-a-token-mode) other than **Interface features**. Otherwise, the Supervisor panel replaces the list of conversations to tick with the message in [When the conversation in front can't be one](#when-the-conversation-in-front-cant-be-one) when one of their conversations is in front and isn't a supervisor yet.

For Codex, you also need a trusted workspace with the work plan on. Codex must have loaded Agent Tower's own copy of the work plan plugin; check that there's no warning row above the plan and that this is the only copy keeping the conversation's plans. See [Codex conversations](codex.md).

For Antigravity, you also need a trusted workspace with the work plan on. Agent Tower installs its own copy of the work plan plugin in Antigravity's plugins folder, where Antigravity finds plugins automatically. An Antigravity conversation can be a supervisor only while that copy is in the folder and Antigravity has it loaded. Turning off the plugin in Antigravity's own settings prevents it from loading. If the folder already contains another plugin with the same name, Agent Tower skips installing its own copy.

### When the conversation in front can't be one

You'll see a message such as `"Plain Codex" is a Codex conversation, which cannot be a supervisor. To have it managed, bring a conversation that can be a supervisor to the front and tick it there.` If the conversation in front is from Antigravity and `agy` hasn't loaded the [work plan plugin](antigravity-work-plan.md#review-the-work-plan-plugin), the same message says `an Antigravity conversation` in place of `a Codex conversation`.

If other supervisors manage the conversation in front, a line names them: `Led by <lead>; observed by <names>`, or `No supervisor leads it now`. Its list stays visible under this message: `This conversation is managed by <names>, so it cannot be a supervisor and the boxes here are greyed out. To make it one, untick it in the Supervisor panel of that supervisor, or ask a supervisor, in its own conversation, to move conversations to it.`

Each greyed-out control explains why when you hover over it: `Another supervisor manages this conversation, so it cannot be a supervisor until it leaves that supervisor's list`.

## Choose which conversations to manage

Turn on **All, including new ones** to tick the listed conversations and any you open later, except supervisors. While it's on, the row boxes, group boxes, **Select all** and **Clear** are greyed out.

With **All, including new ones** on, Agent Tower removes a conversation from the list once it has gone 10 minutes with no VS Code window showing it and its agent not running in Agent Tower's background process. This includes conversations you ticked before turning on the switch.

**New conversations** keeps your current ticks and adds conversations that start from now on, except supervisors. The agent's start time determines whether a conversation is new, so opening an older conversation doesn't add it.

You can untick a row while **New conversations** is on, and it stays unticked. Turning the switch off keeps the conversations it added.

When you turn on **New conversations**, Agent Tower records which conversations you already have open and doesn't tick their rows. An existing conversation with no messages yet appears as **New conversation**. Its row stays unticked after you send the first message. To add it to the supervisor's list, tick it yourself.

### Select all and Clear

Use **Select all** to tick the listed conversations that aren't supervisors. It ticks as many as fit under the limit of 100 [active conversations](#conversation-limits) and shows `<N> not ticked: <reason>.` for the rest.

Use **Clear** to untick every conversation on the list. With both switches off, clearing the list or unticking its last row makes the conversation in the heading stop being a supervisor.

**Select all** is greyed out when every listed row is ticked already or is a supervisor, and **Clear** when the list is empty. Hover over either to see why.

### Archive closed rows

Click **Archive closed plan rows** in the Supervisor panel heading, after **Select all** and **Clear**, to run [**Agent Tower: Archive Closed Rows**](work-plan.md#archive-closed-rows) for all ticked conversations at once, including conversations that aren't open. With **All, including new ones** on, this includes the listed conversations that switch ticks. Before any rows move, one modal dialog asks you to confirm for the whole list, for example `Archive 6 closed rows of 2 conversations?`. It lists only conversations with rows it can archive, with a count for each, such as `"<title>": 3 closed rows`; it names up to 20 and shows `and N more conversations` for the rest. One notification reports how many rows moved and from how many conversations, for example `Moved 6 closed rows of 2 conversations out of their plans into the archives beside them. The Work plan view still lists them.` After `Not archived:`, the notification names up to three conversations it could not archive, gives the reason for each, and ends with `and N more` if it skipped more than three.

Archiving changes only the plans, so you can use the button even when the panel can't save the list. When the list is empty, the button is greyed out. Hover over it to see `No conversation is on this list, so there is no plan to archive closed rows of`.

### Conversation limits

Once a supervisor's list has 100 active conversations, no other conversation can join it. A conversation is active while it's open, at work, waiting for you, asking you a question in its plan or running background work it started. It also counts as active for an hour after it joins the list and for an hour after its last activity.

A conversation is open if a VS Code window shows it or its agent keeps running in Agent Tower's background process. The same active conditions apply to Claude Code, Codex, Antigravity and OpenCode. When you run Codex or OpenCode outside Agent Tower, in its own VS Code extension or on the command line, Agent Tower sees only changes to the conversation's record. It counts the conversation as active for an hour after its last activity.

#### When a list reaches a limit

The limit covers ticking a row, using **Select all** and moving conversations to the list. It also applies to conversations started with **New conversations** on and to conversations a supervisor takes or starts. If you tick a row, it stays unticked and you see `Not ticked: <reason>.` A conversation already on the list stays there when it becomes active again, so the active count can exceed 100 for a while.

At 100 active conversations, a line under the heading reads `This list has 100 active conversations, the most it can have; untick one, or wait until one is no longer active.` Hover over the line to see `Active: open, at work, waiting for you, asking you a question in its plan, running background work it started, put on the list in the last hour, or active in the last hour. A conversation that is none of these doesn't count toward the limit, whichever agent it is.`

A list holds up to 1000 conversations in all. When a conversation joins a list of 1000, the panel makes room by unticking the inactive conversation that has been idle longest.

## See who leads a conversation

Each managed conversation has at most one lead, and only the lead acts on it. Any other supervisor that manages it is an observer.

When a supervisor starts or resumes a conversation that has no lead, that supervisor becomes its lead. A conversation left without a lead at any other time goes to whichever supervisor has been managing it the longest. [A handover you confirmed with **Take over**](#take-the-lead) takes priority over both if the old lead gave up the conversation before the handover finished. The supervisor you chose becomes the lead as long as it still manages the conversation.

A conversation that's been left without a lead stays that way until a supervisor that manages it is open. When you tick that conversation in an open supervisor, that supervisor becomes its lead at once, even if a supervisor that isn't open started managing it earlier. A supervisor that already manages the conversation becomes its lead when it opens again if the conversation still has no lead. If several open supervisors manage it, the rule in the previous paragraph picks the lead from among them.

Hover over **Lead** to see `This supervisor leads it: only the lead acts on a conversation, and the other supervisors that manage it observe it`. Hover over **Observer** to see `Led by "<lead>"; this supervisor only observes it and does not act on it` or `No supervisor leads it now; this supervisor only observes it`.

## Take the lead

To give the lead to the supervisor you're viewing, choose **Lead it from here** on a ticked row marked **Observer**. Hover over the command to see `Makes this supervisor its lead once you confirm; "<lead>" then observes it`.

Agent Tower asks `Have "<supervisor>" lead "<conversation>"? It is led by "<lead>" now; that one becomes an observer.` If the conversation has no lead, the question ends with `No supervisor leads it now.` instead. Choose **Take over** to confirm.

An open lead gets a request to hand the conversation over with a short note. You'll see `"<lead>" hands "<title>" over first; the lead changes once its note is sent, or in 10 minutes.` During the handover, **Lead it from here** is greyed out. If the current lead isn't open when you confirm, the supervisor you're viewing becomes the lead at once.

A lead is open while a VS Code window shows it or its agent continues running in Agent Tower's background process. A lead that hasn't been open for 10 minutes gives up its conversations. Each passes to another supervisor that manages it, or is left without a lead. This applies whether VS Code windows or the background process handle supervisor requests.

The new lead gets a notice saying which conversation it now leads and why, and asking it to message the conversation before continuing. Its first message starts with a line that explains the change, such as `From your new lead supervisor "<new>": "<old>" is no longer open.`

## Move conversations to another supervisor

To move conversations, type your request in the supervisor's own conversation and name a conversation of any agent to receive them. A supervisor of any agent can make the move, and only for a request you typed there in the last 30 minutes. One request moves up to 100 conversations: the ones the supervisor leads, plus any on its list without a lead. If the receiving conversation can't be a supervisor for a reason in [Make a conversation a supervisor](#make-a-conversation-a-supervisor), Agent Tower refuses the move and says why.

The receiving conversation becomes a supervisor if it isn't one already, then leaves every list it was on. The receiving supervisor leads the conversations moved to its list. Agent Tower sends it one notice listing those conversations. If the receiving list holds 1000 conversations, Agent Tower makes room by unticking the [inactive conversations](#conversation-limits) that have been idle longest and tells the receiving supervisor which conversations it removed from the list.

Agent Tower gives a reason for each conversation it doesn't move:

- The conversation is itself a supervisor.
- It's the conversation receiving the others.
- It isn't on the list of the supervisor you asked.
- Another supervisor leads it.
- It's being handed over to another supervisor.
- The receiving list has reached the limit of 100 [active conversations](#conversation-limits), or it holds 1000 conversations and none is inactive.

Without your request, a supervisor can move a conversation brought to it by **New conversations**, one at a time. This works only if the receiving conversation is already a supervisor and the supervisor making the move gives its reason. Moving that conversation requires your request once you tick or untick it or choose its lead, and also once it has moved to another supervisor.

## Stop the old process

On a Claude Code row showing `N processes`, you can choose **Stop the old process**. When several processes have the same conversation open, anything sent to the conversation can reach any of them. A Codex row can show `N processes` too, without this button. OpenCode doesn't list its processes, so its rows never show this.

Hover over **Stop the old process** to see `Stops pid <pid>, started <YYYY-MM-DD HH:MM>, in <where>; the conversation itself does not stop`.

When the processes run the conversation from different folders, Claude Code keeps a separate copy of the transcript for each folder. Each process continues from its folder's copy. Agent Tower compares the newest entry in each copy at the time the later process started. If one entry is at least 10 minutes older than the other, the button stops the process using the older copy, regardless of which process started first. If neither copy is 10 minutes behind, the row still shows `N processes` but has no **Stop the old process** button.

When all the processes run from the same folder, the button stops the process in an extension host whose window is gone; if there is none, it stops the process that started first. Only that process ends; the conversation stays.

If the stop fails, you'll see `The old process of "<title>" was not stopped: <reason>.`

### When Agent Tower stops a process itself

Agent Tower can also stop a process without asking you. If another process has a window open for the same conversation, Agent Tower stops the process whose extension host lost its window once the conversation has been idle there for two minutes.

After either kind of stop, the lead gets a notice naming the process and saying why it stopped. If the process was running background work, the conversation gets a message that lists that work, says it stopped with the old process, and asks it to restart whatever it still needs.

When the process left running is not one Agent Tower runs, such as `claude` in a terminal, the message goes to that process's inbox socket, the `messagingSocketPath` in its session record. If the message reaches neither, as on Windows, where Agent Tower does not post to an inbox, the lead is told that it did not reach the conversation, with the list of that work.

## Ask a supervisor to act

Ask a supervisor in its own conversation by typing your request in plain language; the supervisor calls the script or tools. In the table, Any means every supervisor, of any agent, that has its supervisor tools; a Claude Code or Antigravity supervisor uses `steward-relay.js`, a Codex or OpenCode one its `supervise_*` tools:

| Request | Supervisors that can do it |
| --- | --- |
| Pass a message to a conversation it leads | Any |
| Rename a conversation | Any |
| Change a conversation's model or effort | Any |
| Take over or hand over the lead | Any |
| Change its own list | Any |
| Start a new conversation of any agent, optionally with a model and effort and in a new git worktree | Any |
| Open a conversation that no window shows | Any |
| Close a conversation's tab | Any |
| Archive conversations | Any |
| Move conversations to another supervisor | Any |
| Suggest an answer in the [Answer view](conversations-panel.md#answer-a-question) | Any |
| Record a title to suggest to you | Claude Code, Antigravity |

A new conversation uses your supervisor's agent unless you ask for another: Claude Code, Codex, Antigravity or OpenCode. You can name a starting model and, with a model, a thinking effort. A model or effort you don't name comes from the settings of that agent's new conversations, as for one you start yourself: [Model and effort of new conversations](chat.md#model-and-effort-of-new-conversations). Before anything starts, Agent Tower checks what the agent lists where the conversation will start: it refuses an unlisted model or effort and shows the choices after `Not done:`, but if the model lists no efforts, it passes the effort to the agent to use if the model accepts it. You can ask any supervisor for a [temporary](temporary-conversations.md) Antigravity conversation, and it starts if the window or background process opening it uses [`agy` 1.5.19 or later](antigravity.md#delete-an-antigravity-conversation). With an older `agy`, or one whose version Agent Tower can't read, nothing starts: the supervisor gets `Not done:` with the reason, tells you why and opens an ordinary conversation only if you want one. The supervisor chooses a temporary or ordinary conversation based on the task. It can start a temporary conversation without asking you. When it proposes an ordinary conversation, it names the folder, agent, starting model and thinking effort. It asks whether to start the conversation and whether to open its tab. If you agree, the supervisor starts that conversation without a tab unless you ask for one.

If another conversation is already changing files in the repository, ask the supervisor to give the new conversation its own worktree. Each conversation has its own folder and branch to keep edits and commits separate. Skip this if you want the conversation to use your current checkout or branch. The supervisor names the worktree when it proposes the conversation. Agent Tower creates `.claude/worktrees/<name>` in the main work tree on a new branch named `<name>`, then starts the conversation there. If nothing in the repository ignores `.claude/worktrees/` yet, Agent Tower adds the line `**/.claude/worktrees/` to the repository's `.git/info/exclude`. Claude Code uses the same rule for its own worktrees. In the main work tree, `git status` leaves these worktrees out. Agent Tower registers the worktree as the conversation's own. When you delete the conversation, the deletion list offers to remove the worktree. See [Resources](resources.md#worktrees-agent-tower-registers).

A message the supervisor passes on arrives as a message from you. It starts with `Sent by the supervisor "<title>" (<key>) for the user:`.

The supervisor puts a label at the end of each sentence it adds. It uses `(the supervisor's arrangement)` (`（主管的安排）` in Chinese) for a task or condition and `(what the supervisor found)` (`（主管查到的）`) for a fact it looked up. The conversation page gives these sentences a purple background and shows `Added by the supervisor itself, not your words` or `Found by the supervisor itself, not your words` when you hover over one.

A supervisor can send a message of its own to any conversation on its list. Both the lead and any observers send these messages through the same channel as other conversations (see [Messages between conversations](messages.md)). On the receiving conversation's page, the message appears as one from another conversation. The line above the text shows the supervisor's title followed by `supervisor · not from you`. Hover over those words to see `Message from supervisor <title> · not from you`. A message the supervisor passes on for you appears as one of your messages, with `Sent by <supervisor>` under it. The `agentTower.chat.supervisorBadgeLanguage` setting controls the language of both `Sent by` and the words after the supervisor's title. In Simplified Chinese, `supervisor · not from you` reads `主管 · 不是你的话`.

Only the lead can send a conversation messages for you, rename it, close or resume it, change its model, or suggest an answer for it. Agent Tower refuses these requests from an observer and tells it to ask you whether it should take over. To take over from another lead, the supervisor asks you in its own conversation and takes over only after you answer there within 30 minutes of the question.

### How Agent Tower checks a request

Before acting on a request, Agent Tower checks the supervisor conversation's own events for the call that made the request. It refuses the request if it finds no such call in the last 5 minutes. A Claude Code or Antigravity supervisor's call is read from the command it ran, so the command has to name `steward-relay.js` by its path rather than through a variable. Before the Node or Python program that runs the script, the command may set variables and use `env`, `exec`, `command`, `nice` and `timeout` with their options, and nothing else.

You must have typed in the supervisor's conversation in the last 30 minutes for it to change its own list, move conversations, change a model, archive conversations or rename a conversation at your request. The latest message typed there must be yours. Agent Tower refuses the request if it typed that message on someone else's behalf within the last day, for example an answer from the **Answer** view, a message passed on from another conversation or supervisor, or your words that a conversation sent to its lead because they belong elsewhere.

When you ask to archive conversations, a conversation that's already in **Archived sessions** stays there, and the supervisor is told it's archived already.

The supervisor may suggest archiving conversations it leads once their work is done. It gives you a reason for each and archives only the ones you agree to archive when you reply in the supervisor's conversation.

### Model and effort changes

When you ask a supervisor to change a Claude Code conversation's model, the change applies only to that conversation and leaves Claude Code's user settings and the starting model for new conversations unchanged. When you ask a supervisor to change a Claude Code conversation's effort, only that conversation uses the new effort; Claude Code keeps its default effort for new conversations. The conversation keeps the supervisor's model and effort when it opens again.

When a supervisor changes the model of a conversation shown in a window, the model picker shows the new model and effort. The window says `Supervisor "<supervisor>" changed the model of "<conversation>" to <model>, effort <effort>, as you asked.` If no window shows the conversation, the change applies from its next message, and the next window to show it tells you.

When the conversation's agent does not offer the model, the supervisor's `Not done:` reply names the first 40 models it can switch to. For an OpenCode or Claude Code conversation, it also says how many more there are.

## Supervisors in the background

`agentTower.chat.runInBackground` is on by default. It runs the Claude Code, Codex, Antigravity and OpenCode conversations you open in Agent Tower's own chat pages in its background process. See [Conversations in the background](background.md).

With `agentTower.chat.runInBackground` on, the background process takes over supervisor requests, notices and messages between conversations only if all the conversations Agent Tower lists on this machine are in Agent Tower's own chat pages. The background process and the VS Code windows never handle them at the same time.

Each VS Code window checks whether to ask the background process to take over every 30 seconds and one second after its conversation list changes. The window asks for control back when you turn the setting off or a conversation from another extension appears.

Once the background process takes over, it keeps handling requests, notices and messages after you close the last window. If the process stops, the windows take over again.

You can still use the **Supervisor** panel while the background process handles requests. The windows pass on to the process what you tick and switch in the panel. It acts for every supervisor it runs, so a timer can wake a supervisor with all windows closed and the supervisor can still send messages to conversations it leads.

### What needs an open window

By default, the supervisor can start a conversation in any folder on this machine without an open VS Code window. The conversation runs in Agent Tower's background process with no tab. The supervisor can also ask Agent Tower to create a worktree and start the conversation there. If the supervisor requests a tab, it opens in a VS Code window whose first folder is the requested folder (see [Tabs a supervisor opens](#tabs-a-supervisor-opens)). For a new worktree, the window's first folder can be any working tree of the same git repository. Without a matching window, a request for a tab starts nothing. If the agent is not installed and no window has the requested folder as its first folder, install the agent or open the folder in VS Code to get the installation prompt. With `agentTower.chat.runInBackground` off, the window that shows the supervisor handles the request and can start a conversation only in its own first folder. A conversation is temporary only on request. The background process deletes a temporary conversation the supervisor opens once its last turn has ended, no tab shows it and the grace period has passed (`agentTower.temporaryConversations.deleteAfterMinutes`, 10 minutes by default). Until then, the conversation can still receive messages. A new message or turn cancels the countdown, which starts again when that turn ends. If you open its tab, the conversation becomes yours. When you close the tab, Agent Tower asks whether to keep the conversation, delete it now or open it again. With `agentTower.chat.runInBackground` off, Agent Tower deletes a temporary conversation after the grace period following tab closure.

Closing a tab, putting a suggested answer on a plan row and archiving a conversation also need an open VS Code window; without one, the background process skips the request and tells the supervisor why.

A supervisor can send a message to a conversation after you close its tab, while its agent goes on in the background process. The conversation gets the message as if you had sent it, and no tab opens for it: you closed the tab because you didn't want to watch it. When you open the conversation, the message is drawn as one the supervisor passed on: your message's box with a purple bar, and `Sent by <supervisor>` under it.

### Tabs a supervisor opens

A conversation a supervisor starts with `--open` or `supervise_open`, resumes with `--resume` or `supervise_resume`, or passes a message to gets no tab by default. It runs in the background process, or without a page in the VS Code window whose first folder is the conversation's folder. It takes the message as yours, and the supervisor can read its latest reply and gets its notices as for any other conversation. Without a tab, it is still told when work it left running ends, as in a tab: a command it left detached, or a `claude --bg` session or `claude -p` worker it started. It then starts a turn of its own to look at the result. An OpenCode conversation that runs in a window rather than the background process is told of a detached command's end only while a page shows it. You see it once you open it, from the session list or a link.

This holds for a conversation that wasn't running at all, too: `--resume` starts it again in the background process (or with no page in the window that lists it, while the background process is off), it runs its turn on the message, and the tab you open later takes up that same conversation, without starting its program a second time. A conversation in [**Archived sessions**](archive-and-delete.md) stays there when a supervisor resumes it; only **Unarchive** takes it out. The background process stops a conversation's program after 30 minutes, or 5 minutes for Claude Code, with nothing pending and no VS Code window showing it. While the background process is running, a plain message from the conversation's lead supervisor restarts the program in the background without opening a tab, then reaches the conversation. If the conversation is temporary and its tab has closed, or if another program has it open, the send does not restart it and the reply explains why. Your supervisor decides whether to reopen a conversation it leads without asking you. It reopens a conversation outside its list only if you name it and ask the supervisor to open it or pass something to it.

The supervisor opens a tab only when it adds one of two options to `--open` or `--resume`, or sets the tool's `tab` or `show` to true:

- `--tab` opens a background tab in the window whose workspace folders hold the conversation's folder most closely, as when you open a conversation from a notification: a workspace of several folders that holds it counts, and so does one that holds a folder above it. For a conversation in a new worktree, the tab opens in the window it belongs to. The tab in front of that editor group stays in front, and your keyboard focus and the window in front do not change. A notification in the window you're in, the one with the system's focus, says which conversation the supervisor opened and in which window. Its **Show** button switches to it. When no VS Code window has the focus, the window that opened the tab shows the notification.
- `--show` opens the tab in front and brings its window to the front. A supervisor uses it only when you said you want to go and look at that conversation.

If no VS Code window opens the tab, for example because no window's workspace holds the conversation's folder, a resumed conversation goes on in the background process as it would without either option, and the reply tells the supervisor that no tab opened and why. A new conversation isn't started at all when no window's workspace holds its folder; if that window doesn't open the tab once the conversation has started, the reply says so in the same way.

If a window already shows the conversation, the reply to a resume request names that window and refuses the request because a plain message reaches the conversation there. While the conversation waits for your approval or answer, messages from the supervisor aren't delivered, and the supervisor is told why.

## See when a conversation needs attention

An open supervisor gets notices from a window that shows it or from the background process, whichever is handling its requests. Each notice begins `Supervisor notice from Agent Tower, not a message from the user. Conversations you manage changed:`.

While a supervisor manages a conversation, VS Code doesn't show you the `"<title>" finished.` notification when the conversation ends a turn with a reply, but you still get a notification when the conversation waits for you (see [When you get no notification for a reply](notifications.md#when-you-get-no-notification-for-a-reply)).

When a conversation starts waiting for your permission, your answer or your approval of its plan, its lead gets a notice at once. The lead also gets an immediate notice when Claude Code holds a message from another session for you to review, on a card over the message box that asks you to deliver or deny it (see [Claude Code's dialogs, cards and commands](claude.md#claude-codes-dialogs-cards-and-commands)).

A new question for you in the plan also triggers an immediate notice. Each supervisor gets at most one notice per minute, whatever it's about. Changes that come during the minute after a notice wait until the minute is up. If a conversation starts waiting for you and a new question appears in the plan during that minute, both arrive in one notice with any other changes waiting to be grouped, as the next paragraph describes.

Agent Tower groups other changes that call for a notice. If the supervisor received a notice in the past `agentTower.supervisors.noticeBatchMinutes` minutes, 10 by default, Agent Tower waits for the rest of that interval before sending the grouped changes. Otherwise, it sends them at once.

### Notices on the supervisor's page

On its page, you see each notice as a single line under Agent Tower's icon and name. Click it to open the whole notice in its place, and click the arrow in the notice's top right corner to fold it again. A long notice about other conversations opens with one line for each of them; click **Show all** below those lines to see the rest of the notice, and **Show less** to hide it again.

When a supervisor answers Agent Tower's notices with only a dash or `[[quiet]]`, turn after turn, its page folds those turns into one line: Agent Tower's mark and "N updates", where N is the number of turns. The line sits where the first of those notices was, so the conversation stays readable when many notices needed nothing from you. Click the line to open it in place: each notice is shown as it would be on its own, and the quiet replies stay hidden. Click it again to fold the notices back.

You see a single quiet turn on its own. A notice the supervisor answered in words also appears as usual, as does any message in between. Grouping starts over in each case.

### What the lead is told

If a notice's delivery is uncertain, for example because the supervisor moved between a window and the background process while it was sent, Agent Tower counts it as sent and doesn't send it again. A window and the background process share a record of what each supervisor was told, so neither repeats a notice when it takes over from the other.

When a conversation starts waiting for you, only its lead gets a notice saying what it needs.

For a Claude Code permission request, the notice names the tool and quotes its command, file or address. Questions from Claude Code also appear as quotes, but notices for a plan waiting for approval or a dialog that asks you to choose have no quote. Line breaks in a quote become spaces. If a quote is longer than 200 characters, the notice shows its first 199 characters followed by `…`.

For Codex, Antigravity or OpenCode, the notice says only you can answer in the conversation's window and a supervisor's message won't reach it while it waits.

Only the lead gets notices about questions for you in the conversation's plan. Agent Tower notifies the lead of each plan question it hasn't reported to that lead yet and sends another notice when a question it reported leaves the plan. A question sent to one supervisor isn't sent to another while the first supervisor leads the conversation. A notice sent to an observer for another reason also lists what Agent Tower has already reported to the lead: plan questions for you, and waits for your approval or answer.

### When a turn ends

After sending a message to a conversation, the supervisor gets one notice at the end of the first turn that follows the message. Later turns, such as one the conversation starts when its background work ends, don't bring another notice; the supervisor's next message does. If you type in the conversation after that message, the turn no longer counts as the supervisor's, and no notice is sent. No notice is sent if a supervisor's own work plan waits on or names the conversation.

If the conversation wrote a brief status during the turn, the end-of-turn notice shows it. Otherwise, the notice shows the first lines of the conversation's output from that turn.

When a conversation has done what its lead asked, it sends the lead one message between conversations describing its work and the result, and that message hands the work back. The conversation sends its lead no other progress messages, apart from reports on the code reviews, pull requests, issues and tickets it opens; questions for you go in its plan.

Background work can keep running after a turn. When that work ends and the conversation doesn't start a turn of its own within 5 minutes, its lead gets a notice that the conversation hasn't looked at the result. If a `claude --bg` session or `claude -p` worker started by the conversation stops before its task is done, the same notice names it. When the conversation uses its own shell tool to stop a `claude --bg` session with `claude stop <id>` or remove it with `claude rm <id>`, the session stops counting as background work at once, and the lead gets no notice about it. A session that fails on its own or is stopped from the [Agent map](chat.md#agent-map) or by another conversation still triggers the lead's notice, which names the session. The conversation usually starts a turn to check the result before the 5 minutes are up because Agent Tower tells the running conversation when the work ends, whether or not it has a tab open. Its lead gets a notice only if the conversation doesn't check the result in time, for example because your [token mode](token-costs.md) skips notices to the conversation when background work ends.

### When a conversation stops

The lead gets one notice each time a conversation stays stopped for 20 minutes with plan rows still in progress. Agent Tower skips the notice if the conversation has a question for you or if its own scheduled prompt or alarm will wake it. A scheduled task that runs a command blocks the notice only if it is set to wake the conversation on every run. A wakeup that depends on the command failing or printing something may never happen.

On the first window reload or VS Code restart after an Agent Tower update, the new background process stops conversations the old one was running. Your supervisor's next list starts with a line naming both versions and saying which listed conversations the update stopped and when. After a machine restart, a line reports the restart and its time. A Windows shutdown with Fast Startup on does not count. Each line appears once, never on a supervisor's first turn. If either event stopped your Claude Code supervisor, it is also told so when its session starts again. With `agentTower.chat.resumeInterruptedTurns` on, Agent Tower tries to resume interrupted conversations (see [Resume stopped turns](background.md#resume-stopped-turns)). Agent Tower sends one supervisor notice for that update or restart to each supervisor that leads one or more of the conversations it tried to resume. A supervisor does not get the notice for a conversation it only observes. The notice names the conversations Agent Tower resumed and asks your supervisor to resume any it could not, with a reason for each. It leaves out conversations Agent Tower skipped. Your supervisor can see the line in its list before the notice arrives. Agent Tower opens your supervisor in the background if needed, and the notice starts a turn. With the setting off, Agent Tower sends neither notice and your supervisor resumes interrupted conversations from its list without waiting for you.

When a conversation's turn ends with an error, for example a timed-out or refused model request, expired credentials or an agent program that exited, and the conversation has plan rows in progress, the lead gets a notice if no new turn starts within 2 minutes. The notice quotes the first line of the error and lists the rows in progress. A question for you, background work or an alarm doesn't hold it back. The lead gets one notice per failed turn, grouped with other changes. If a new turn starts before the notice goes out, Agent Tower drops it. When the failed turn is the one a supervisor's message started, the end-of-turn notice quotes the error instead, and no second notice follows.

Agent Tower also notifies the lead when it stops one of the conversation's processes. See [Stop the old process](#stop-the-old-process).

Agent Tower notifies the lead when it cannot deliver a scheduled command's result because the conversation is gone. You see the same warning in VS Code only if no lead accepts it (see [When the conversation cannot take the result](scheduled-tasks-commands.md#when-the-conversation-cannot-take-the-result)).

### When plan rows close

When a turn ends, whoever started it, Agent Tower checks which plan rows the conversation marked done or dropped. It reports each closed row to the lead once, leaving out rows nested under another one.

If the lead has received no notice in the past `agentTower.supervisors.noticeBatchMinutes` minutes, Agent Tower sends a separate notice for the closed rows at once. Otherwise, it waits until the interval ends and includes the rows with the other changes since the last notice. If a plan question no longer needs your answer, Agent Tower includes that change only in the next notice the lead gets for another reason.

### When a row waits on something outside the conversation

A conversation's plan row can wait on a build, another person or something else outside the conversation. After 30 minutes idle, the lead gets a notice if the conversation has nothing of its own running or set to wake it. The notice repeats 1, 2 and 4 hours after the first notice, then stops.

The notice suggests starting one background command that exits when the wait is over, so its exit wakes the conversation. If no command can tell when the wait is over, it suggests checking now. For a row waiting on a person, it says to leave the row alone.

For a conversation that isn't on any chat page, Agent Tower sends the idle notice only when the agent's program reports the conversation's background work.

### When a turn keeps working without a change to the plan

The lead gets a notice when a conversation works for 30 minutes in one turn without a change to its plan. The plan is unchanged if it has the same rows in the same states and the status text in the conversation's [brief](conversations-panel.md#what-the-brief-shows) stays the same. Saving the plan again with the same content does not count as a change. A conversation without a plan gets no such notice.

The notice names the conversation, gives the time the turn started working and the time its plan last changed, and suggests reading the conversation's latest reply to see whether it is stuck. Agent Tower groups the notice with other changes. If the turn ends before the notice goes out, Agent Tower drops it.

While the same turn keeps working with the same plan, the lead gets reminders 1, 2 and 4 hours after the first notice. The fourth notice says it is the last.

A plan change starts a new 30-minute wait, followed by a first notice and up to three reminders. If the conversation waits for your permission, answer or approval, Agent Tower stops that schedule. When the conversation goes back to work, the schedule starts over with the 30-minute wait. The notices stop when the turn ends.

### When two conversations message each other too often

Two conversations can send each other at most `agentTower.messages.maxPerTenMinutes` messages in any 10 minutes. When Agent Tower refuses the next message between two conversations that have reached the limit, it notifies their leads. The notice names both conversations and gives their message count. It identifies the refused message and says when they can message each other again. If one supervisor leads both conversations, the notice takes up one line. Each lead gets at most one notice about the pair in 10 minutes. See [Limit messages between two conversations](messages.md#limit-messages-between-two-conversations).

### When two conversations' changes can collide

Agent Tower notifies the leads of two conversations in the same git repository if both change files in one working tree or change the same files in different worktrees. The notice does not block or delay edits. At the end of each turn, Agent Tower compares the conversation with every other conversation active in the past hour in any worktree of the same repository. A conversation outside a git repository gets no such notice.

If you run two conversations in the same working tree, even in different subfolders, each conversation's lead gets a notice when both have changed files there in the past hour. The notice names the shared top-level folder and lists the files each conversation changed. Their edits mix in that folder, so either conversation can commit the other's changes. At the end of each turn, Agent Tower reads the working tree for all conversations that share it. It checks files whose modification times fall within a conversation's turn. A file makes the list only if its contents differ from what Agent Tower last read before that turn began; the reload and limit rules below give the exceptions. In a folder git does not track at all, Agent Tower checks individual files and skips files git ignores. The list shows each new file's path unless Agent Tower takes the folder as one entry (see the limits below). A deleted file goes on the list of the next conversation to finish a turn; that includes files git did not track, but not files created and deleted within that turn.

In different worktrees, the notice names both conversations, their branches and their folders. It lists files with changes in both worktrees, including uncommitted changes and untracked files, and says, "These files will meet when the two branches are merged." If both branches started from the same branch other than the default branch, only changes since the two branches split from each other count.

After a window reload, Agent Tower can still compare a conversation's branch before its next turn. In a shared working tree, it needs a turn after the reload to tell which files that conversation changed. A reload or a restart of Agent Tower's background process can happen in the middle of a turn. It then lists each file whose modification time falls within that turn, since it has no earlier contents to compare.

Agent Tower runs git in the conversation's folder only at the end of a turn, without taking the index lock that the conversation's own git commands may need. By default, Agent Tower counts a conversation's changes from where its branch left the default branch through the files now on disk, including uncommitted changes and untracked files. For the default branch, it uses the branch `origin/HEAD` points to, or the first available of `origin/main`, `origin/master`, `main` and `master`. Without any of these, only changes since the last commit count. Agent Tower compares at most 3,000 changed files per conversation, so an overlap beyond that limit can go unreported. In a shared working tree, it checks each file git lists. It uses modification time alone for files larger than 8 MB and for any files left to check once it has read 32 MB of file content at the end of a turn. Before running git in an untracked folder, it counts the files there. If it finds more than 1,000 files in that folder or more than 2,000 across all such folders, it stops counting. It then treats that folder as one entry and uses the folder's own modification time without reading or listing its contents. The same rule applies when the folder is over 16 MB or when reading the required content would put the turn's total over 32 MB. Creating and deleting a file there within one turn counts as a change to the folder.

If one supervisor leads both conversations, the notice covers the pair in one line. Otherwise, each lead gets a notice for its own conversation. It names the other conversation's lead or says it has none. Agent Tower sends a notice on a conversation's behalf only to its lead. The lead gets this notice with other changes at the interval set by `agentTower.supervisors.noticeBatchMinutes`.

A lead gets another notice about the same pair only when Agent Tower has more files to report to it, and that notice lists just those files. If Agent Tower sees no overlap between the two conversations for a day, it clears each lead's list of files already reported for that pair. The next notice lists all files in the new overlap. A window and the background process share the record of what was reported. Neither repeats a notice when it takes over from the other or after a restart. The checks run only while a window or the background process handles notices for a supervisor with conversations on its list.

In the Supervisor panel, if a conversation's changes overlap those of other conversations, its row shows two stacked sheets beside the eye and a count of those conversations. Point at the sheets to see each conversation, its working tree or branch, and the files. The mark shows all current overlaps, including those a notice already reported to the supervisor.

## Limits

An OpenCode supervisor needs OpenCode 2. Without it, you can still make an OpenCode conversation a supervisor in the **Supervisor** panel, but it gets no supervisor tools.

When VS Code windows handle requests, each window acts only for the supervisors it shows. When no window shows a supervisor, it gets no notices and nothing handles its requests. In this mode, a supervisor can start a conversation only in the window that shows the supervisor, in that window's first folder.

With all VS Code windows closed, a supervisor's list still shows what a Claude Code conversation is doing while its `claude` process runs. You can see activity for Codex, Antigravity and OpenCode conversations on the list only if Agent Tower's background process has them open. Other Codex, Antigravity and OpenCode conversations appear idle.

With all windows closed, a conversation can't rename itself. Its rename tool replies `Not renamed: <reason>. The title changes only through a VS Code window that shows <agent> conversations.`

A supervisor can still rename it then. Once a window shows the conversation, it can ask to rename itself again.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.supervisors.noticeBatchMinutes` | `10` | Minutes, 0 to 60, after a notice during which Agent Tower groups other changes for the supervisor; `0` sends each change without waiting |

## See also

- [Work plan](work-plan.md)
- [Messages between conversations](messages.md)
- [The protocol](protocol.md#who-keeps-the-supervisors)