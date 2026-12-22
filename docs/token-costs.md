# Token costs

You can choose a token mode to control which features of Agent Tower's work plan plugin add text to the agent's context. That text costs tokens. What Agent Tower shows in VS Code costs no tokens.

Agent Tower's chat pages set up the plugin in Claude Code, Codex, Antigravity and OpenCode conversations. Claude Code, Codex and Antigravity keep the plugin in their own configuration, so a `claude`, `codex` or `agy` session you start in a terminal with the same configuration loads it too.

## Choose a token mode

Click the token mode entry on the right of the status bar, next to **Conversations**. It shows a dashboard icon and the short name of your current mode: `Interface`, `Essential`, `All` or `Custom`. You can also open the list with **Agent Tower: Choose the Token Mode** in the Command Palette.

A line under each mode's name says what it adds. Look for a check mark and `current` beside your current mode. You'll see `no tokens` beside **Interface features** and `default` beside **All features**.

Choosing **Custom** opens the **Settings** editor at Agent Tower's thirteen per-feature settings. Your choice of mode applies in every workspace because `agentTower.tokenMode` is a user setting. Its default is `all` (**All features**).

![The list of token modes, with All features current](../images/shots/token-mode.png)

Hover over the status bar entry to see what your current mode adds. The hover starts with `Token mode: <mode>`, followed by `Adds to the agent's context: <features>`, or `nothing` when the mode adds nothing.

The hover lists the work plan, the time-zone note, the conversation brief, wake-ups, notices when a detached command stops, resource registration, the scheduled-task tools, the image note, the supervisor note and skill search. It shows `skill search (auto)` when `agentTower.skillSearch` is `auto`. Any features that are off appear on a `Left out: <features>` line.

![The token mode entry's hover, listing what the mode adds to the agent's context](../images/shots/token-mode-hover.png)

In every mode except **Interface features**, skill search follows `agentTower.skillSearch` (default `auto`) and the image note follows `agentTower.chat.replyImages`.

| Mode | What it turns on |
| --- | --- |
| Interface features | Nothing. Claude Code and Codex stop loading the work plan plugin in conversations started after the switch; in OpenCode the plugin stays loaded but gives the model no tools |
| Essential features | The work plan, the time-zone note, the image note, the supervisor note and the note on a message from another conversation |
| All features (default) | Essential features, plus the conversation brief, wake-ups, detached-command notices, resource registration and, while scheduled tasks are on, as they are by default, the scheduled-task tools |
| Custom | Each feature with a setting follows it, and all are on until you turn one off. The supervisor note and the note on a message from another conversation have no setting and stay on. The conversation brief comes with the work plan, so it needs the work plan on too |

## The first time

The first time you send a message from an Agent Tower chat page, a card asking which features to run appears above the message box on every open chat page in that window. Chat pages include Claude Code, Codex, Antigravity and OpenCode conversations in editor tabs or in the side bar. The side bar's start page also counts as a chat page. Agent Tower sends your message right away without waiting for you to answer the card.

The card also appears on chat pages you open in that window until you answer it. Its title is `Choose which Agent Tower features run`, and its text reads `Some features add text to the agent's context and use tokens. You can change this later from the token mode entry in the status bar.`

- **Learn More**: The link at the end of the card's text opens this chapter on GitHub in your browser. The card stays open.
- **Not now**: Closes the card and keeps **All features** selected.
- **Choose a Mode...**: Shows the list of modes. Picking **Custom** also opens the per-feature settings. Closing the list without picking a mode leaves the card open.

When you pick a mode or choose **Not now**, the card closes on every chat page in that window and does not appear again. In other windows that show the card, it closes when you switch to them. Picking a mode from the status bar or setting `agentTower.tokenMode` in your user settings has the same effect. If your user settings already contain `agentTower.tokenMode`, for example because Agent Tower copied `agentPlus.tokenMode` from Agent Plus, the card never appears.

The card stays hidden on a chat page while you have a command or file change to approve, a question from the agent to answer, or a plan to accept. On a Codex page, this includes the `Implement this plan?` prompt above the message box. Other chat pages in the window keep showing the card, and the unanswered card returns to the same place once no request is waiting on that page.

## Custom: each feature's own setting

Your per-feature settings apply only in **Custom**. They keep their values while you use another mode.

If you change one of them in another mode, you see a notice such as `The token mode is All features, so agentTower.chat.codex.wakeUps has no effect until the mode is Custom.` Choose **Switch to Custom** in the notice to apply the setting.

In **Custom**, the work plan plugin stays loaded even with all thirteen settings off. The supervisor note has no setting and stays on. In OpenCode, the line of that note naming the conversation's lead supervisor comes with the work plan, so turning off `agentTower.chat.workPlan` drops it.

**Interface features** turns off everything the plugin adds, including the image note and the supervisor note.

In **Interface features**, Codex stops loading the work plan plugin; any other mode has it loaded again. Your VS Code windows that use the same Codex home share one setting for loading the plugin, but `agentTower.tokenMode` is a user setting, so their modes can differ if you connect to the same remote machine from two computers or if a window still uses the settings it had when its computer went to sleep. For each editor, Agent Tower records which mode you last picked in a window and when. Opening a window in a mode that differs from its editor's recorded mode also counts as a new choice. The most recent choice determines whether Codex loads the plugin. If the choice recorded for a window's editor is older, the window keeps the shared setting as it is until you pick a mode there. If a newer build of Agent Tower recorded the last choice, you can't change the shared setting by picking a mode in a window running an older build.

## How additions stay in the context

When you send a message, any text the plugin adds to it goes back to the model with each later request until compaction replaces it with a summary. Each later request also includes end-of-turn reminders. Even after you switch modes, text added to earlier messages stays in the context until the next compaction.

The agent also sends each tool's description with every request to the model, including each step of a turn that calls tools.

With the work plan on, each message gets the same line of about 350 characters while the plan is unchanged. After 100 such messages, the context carries about 35k characters of plan text, close to 9k tokens. On OpenCode 1, the plugin adds nothing.

### What else starts a model call

Agent Tower sends notices and handoffs to a [supervisor](supervisor.md) conversation in every mode, and an idle supervisor then starts a turn. If your token mode allows wake-ups, Agent Tower sends each scheduled prompt to the Codex or OpenCode conversation whose model scheduled it. Depending on your token mode, Agent Tower can notify a conversation when a command stops (Claude Code, Codex and OpenCode) or when a background session ends (Claude Code and Codex). These notices go to the conversation that left the command running detached or started the session.

Compacting a conversation starts a model call. In Claude Code or OpenCode, click the context ring under the message box, then choose **Compact** in the **Context usage** dialog. In Codex, clicking the ring while no turn is running compacts the conversation at once. Choosing **Resume Goal** on a paused Codex goal also starts model calls. See [Chat pages](chat.md).

## What each feature adds

Sizes are in characters of English text, measured from the plugin code with a small plan. A token is roughly four characters.

| Feature | What it adds to the agent's context | About how much | Interface features | Essential features | All features | Custom |
| --- | --- | --- | --- | --- | --- | --- |
| Work plan | The plan's open rows (those not done or dropped) with each message: in full on the first message and after the context is compacted, shorter when rows changed, one line when nothing changed. Reminders to keep the plan up to date during and at the end of a turn, a note after compaction, one offer of a plan in a conversation with none, and the plan tools and skills | In full 2,100 to 3,200 characters, shorter 900 to 1,200, unchanged 350, at most 6,000 for the plan text; 300 to 1,000 for each reminder | Off, with no plan tools | On | On | `agentTower.chat.workPlan` |
| Time-zone note | Your time zone, when it differs from the machine the agent runs on: on the first message, after compaction, when the offset or a date changes, and every 100,000 tokens of context. In Codex, only where no chat page has sent your zone in the conversation, as in `codex exec`, the terminal client and sub-agents | 300 | Off | On | On | `agentTower.chat.tellClaudeYourTimeZone`, `agentTower.chat.tellCodexYourTimeZone`, `agentTower.chat.tellAntigravityYourTimeZone`, `agentTower.chat.tellOpenCodeYourTimeZone` |
| Conversation brief | A request to keep the conversation's summary and status up to date, and the brief itself, with the plan | 80 to 500 with each message, plus up to 640 for the brief; 600 to 1,200 at the end of a turn when an update of the brief is due | Off | Off | On | `agentTower.chat.conversationBrief` |
| Wake-ups (Codex conversations) | A prompt the model scheduled, sent to its conversation when it is due, while a VS Code window shows the conversation | The prompt, up to 4,000 | Off | Off | On | `agentTower.chat.codex.wakeUps` |
| Detached-command notices (Codex conversations) | A notice to the conversation that left a command running detached, once the command is no longer running, and when a `claude --bg` session it started ends or waits for an answer | One short notice | Off | Off | On | `agentTower.chat.codex.detachedEndNotices` |
| Background-work notices (Claude Code conversations) | A notice to the conversation that left a command running detached or started a `claude -p` worker, once it is no longer running, and when a `claude --bg` session it started ends or waits for an answer | One short notice | Off | Off | On | `agentTower.chat.claude.detachedEndNotices` |
| Wake-ups (OpenCode conversations) | The model gets the `set_wakeup` and `clear_wakeup` tools. While a VS Code window shows the conversation, Agent Tower sends each prompt the model scheduled to that conversation when the prompt is due | The prompt, up to 4,000; the two tools' descriptions 1,600 with every request | Off | Off | On | `agentTower.chat.opencode.wakeUps` |
| Detached-command notices (OpenCode conversations, Linux only) | A notice to the conversation that left a command running detached, once the command is no longer running | One short notice | Off | Off | On | `agentTower.chat.opencode.detachedEndNotices` |
| Resource registration | The `resources` tool registers the files, folders and git worktrees a conversation made, so that deleting the conversation offers to remove them ([Resources](resources.md)). In OpenCode, its description goes with every request while this is on. Claude Code and Codex conversations started while this is on get the `resources` skill's entry, and Codex conversations also get the `resources` tool. Each registration gets an answer | 1,500 for the OpenCode tool with every request; the skill entry and the Codex tool are under [Tool descriptions, guides and notices](#tool-descriptions-guides-and-notices); about 60 for each answer | Off | Off | On | `agentTower.chat.resources` |
| Scheduled-task tools | The tools that ask Agent Tower for a [scheduled task](scheduled-tasks-models.md), a prompt it sends to the conversation later, are offered only while scheduled tasks are on, as they are by default. In OpenCode, the four `schedule_*` tools' descriptions go with every request. Codex conversations started while this is on get the same four tools, and Claude Code conversations started while this is on get the `schedules` skill's entry. Each call gets an answer | 3,800 for the OpenCode tools with every request; the skill entry and the Codex tools are under [Tool descriptions, guides and notices](#tool-descriptions-guides-and-notices); about 250 for each answer, and about 300 for each task a list gives, plus up to 300 of its prompt | Off | Off | On | `agentTower.chat.scheduleTools` |
| Image note | Where to save an image so that the chat page shows it in a reply: once in a conversation and after compaction | 440 | Off | `agentTower.chat.replyImages` | `agentTower.chat.replyImages` | `agentTower.chat.replyImages` |
| Supervisor note | In a supervisor, the conversations it looks after and what changed; in a supervised conversation, which conversation leads it. Only while supervisors are in use | Not measured; one line for each active conversation managed, at most 30, and one sentence counting the rest | Off | On | On | No setting: on |
| Note on a message from another conversation | Who sent the message, and that it is not your request; only on a turn that brings one | 450 | Off | On | On | No setting: on |
| [Skill search](skill-search.md) | A note with the command that searches the skills Agent Tower lists for the conversation: once in a conversation, after compaction, and when search turns on. The `skill-search` skill's entry in the agent's list of skills: in Claude Code and Codex whenever the plugin is loaded (by default Codex lists it without its description), in OpenCode only while search is on. The results of each search the model runs. Antigravity conversations get none of these | 420 for the note; 235 for the skill's description; for each search, up to five matches with up to 300 characters of description each | Off | `agentTower.skillSearch` | `agentTower.skillSearch` | `agentTower.skillSearch` |

If your conversation has no plan, you get one offer once you've sent three messages and a turn makes at least 25 tool calls. `agentTower.chat.workPlanOfferMinTurns` and `agentTower.chat.workPlanOfferMinToolCalls` change those two numbers.

Only conversations shown on a chat page get the image note. It doesn't go to `claude -p`, `codex exec` or a terminal. After you turn off `agentTower.chat.replyImages`, your next message in a conversation that had the note carries one sentence: `Images in replies are no longer shown; give the file's path instead.`

Agent Tower finds detached commands, and the `claude --bg` sessions of Codex conversations, only on Linux. On macOS and Windows an OpenCode conversation gets no detached-command notice, whatever the setting says.

## Tool descriptions, guides and notices

The model also gets the following, with sizes in characters as above.

| Addition | When it goes | About how much | How to leave it out |
| --- | --- | --- | --- |
| Tool descriptions (OpenCode conversations) | With every request: `set_title`; the plan tools `add_row` and `set_row`; `set_summary` and `set_status` while the brief is on; `set_wakeup` and `clear_wakeup` while wake-ups are on; `resources` while resource registration is on; `schedule_create`, `schedule_list`, `schedule_update` and `schedule_delete` while the scheduled-task tools are on; `steward_handoff` while one of OpenCode's conversations has a lead supervisor; `list_conversations` and `message_conversation` while Agent Tower takes messages on the machine; the seven `supervise_*` tools while one of OpenCode's conversations supervises. OpenCode's own `todowrite` comes with OpenCode's todo list | `set_title` 4,700; plan tools 3,000; brief tools 1,400; wake-up tools 1,600; `resources` 1,500; schedule tools 3,800; `steward_handoff` 860; message tools 6,300; supervisor tools 4,300 | **Interface features**; in **Custom**, turning off the work plan leaves out the plan, brief and `steward_handoff` tools, turning off `agentTower.chat.opencode.wakeUps` the wake-up tools, turning off `agentTower.chat.resources` the `resources` tool, and turning off `agentTower.chat.scheduleTools` the schedule tools. See [Turn additions off](#turn-additions-off) for the todo list |
| Tool descriptions (Codex conversations) | With every request while Codex loads the plugin: the plan, brief and wake-up tools, `set_title`, `list_conversations` and `message_conversation`, and the seven `supervise_*` tools; `resources` in conversations started while resource registration is on; the four `schedule_*` tools in conversations started while the scheduled-task tools are on | 26,700 in all; 21,400 without the schedule tools, 19,700 without them and `resources`: plan tools 3,800, brief tools 2,400, wake-up tools 2,400, `set_title` 1,700, message tools 1,700, supervisor tools 7,800, `resources` 1,700, schedule tools 5,300 | **Interface features**, in which Codex stops loading the plugin; `resources` alone: resource registration off (**Essential features**, or `agentTower.chat.resources` off in **Custom**); the schedule tools alone: scheduled tasks off, **Essential features**, or `agentTower.chat.scheduleTools` off in **Custom** |
| Supervisor guide (OpenCode conversations) | The supervisor skill's text, in a conversation that supervises: on its first turn as a supervisor, after each compaction, and when the guide changes | 47,600 | **Interface features** |
| Plan in the compaction request (OpenCode conversations) | The plan file, in the request that writes the compaction's summary | Up to 6,000 | **Interface features**, or the work plan off in **Custom** |
| Supervisor notice | Sent by Agent Tower to a supervisor when a conversation it manages changes, such as when it starts waiting for you or finishes a turn. An idle supervisor starts a turn. The token mode does not change it | About 260, plus about 100 for each conversation it names, more for one that waits for you or asks a question | Untick the conversations it manages in the [Supervisor panel](supervisor.md) |
| Skill entries (Claude Code and Codex conversations) | In the agent's list of skills, in every conversation that loads the plugin: the names and descriptions of the plugin's skills, six in a conversation started while resource registration is on and five without `resources`, and in Claude Code one more, `schedules`, in a conversation started while the scheduled-task tools are on. Codex lists only their names and paths by default | About 2,300 in Claude Code, 2,100 without the `resources` entry, 160 more with the `schedules` entry; the `skill-search` entry included. The `schedules` skill itself, about 3,100, comes only when the model loads it | **Interface features**, in which Claude Code and Codex stop loading the plugin; the `resources` entry alone: resource registration off (**Essential features**, or `agentTower.chat.resources` off in **Custom**); the `schedules` entry alone: scheduled tasks off, **Essential features**, or `agentTower.chat.scheduleTools` off in **Custom** |
| Handoff | Sent by Agent Tower to the lead supervisor when a conversation passes on a message that belongs elsewhere. The token mode does not change it | About 390 with a 40-character conversation title, plus the text it passes on | Untick that conversation in the [Supervisor panel](supervisor.md) |

In Claude Code, the plugin loads hooks and skills but no tools; in Codex it loads tools too.

Without Python on the machine where you run OpenCode, the work plan scripts add no plan and no notes to requests. The plugin still adds its tool descriptions, and also the note naming the conversation's lead supervisor and the supervisor guide when they apply.

## Turn additions off

**Agent Tower: Stop Loading the Work Plan Plugin in Claude Code** keeps the plugin out of new Claude Code conversations. It asks `Stop Claude Code loading the work plan plugin? This edits Claude Code's own settings, and saves the skill descriptions it loads in every conversation. Your plans are left as they are.` Choose **Stop loading it** to confirm.

For Codex, run **Agent Tower: Stop Loading the Work Plan Plugin in Codex**. It leaves the plugin installed, with its hooks still trusted.

Switching token modes won't start a plugin you've stopped with either command. To put it back, run **Agent Tower: Install the Work Plan Plugin into Claude Code** or **Agent Tower: Install the Work Plan Plugin into Codex**.

In OpenCode, `agentTower.chat.todoList` turns its own todo list tool on or off. Changing the setting restarts OpenCode as soon as no conversation is in the middle of a turn.

| What | How |
| --- | --- |
| Everything the work plan plugin adds | Choose **Interface features** |
| Work plan | Choose **Custom** and turn off `agentTower.chat.workPlan`; the conversation brief goes with it |
| Conversation brief | Choose **Custom** and turn off `agentTower.chat.conversationBrief` |
| Resource registration | Choose **Custom** and turn off `agentTower.chat.resources` |
| Scheduled-task tools | Choose **Custom** and turn off `agentTower.chat.scheduleTools`, or turn off `agentTower.chat.scheduledTasks` |
| Time-zone note | Choose **Custom** and turn off `agentTower.chat.tellClaudeYourTimeZone`, `agentTower.chat.tellCodexYourTimeZone`, `agentTower.chat.tellAntigravityYourTimeZone` or `agentTower.chat.tellOpenCodeYourTimeZone` |
| Wake-ups | Choose **Custom** and turn off `agentTower.chat.codex.wakeUps` or `agentTower.chat.opencode.wakeUps` |
| Detached-command and background-work notices | Choose **Custom** and turn off `agentTower.chat.codex.detachedEndNotices`, `agentTower.chat.claude.detachedEndNotices` or `agentTower.chat.opencode.detachedEndNotices` |
| Skill search | Set `agentTower.skillSearch` to `off`, or choose **Interface features** |
| Image note | Turn off `agentTower.chat.replyImages`, which also stops the chat pages from showing a reply's images, or choose **Interface features** |
| `set_title`, the message tools, the supervisor note and the note on a message from another conversation | Choose **Interface features**; they have no switch of their own |
| The work plan plugin in Claude Code or Codex, in any token mode | Run **Agent Tower: Stop Loading the Work Plan Plugin in Claude Code** or **Agent Tower: Stop Loading the Work Plan Plugin in Codex**; **Agent Tower: Install the Work Plan Plugin into Claude Code** or **into Codex** puts it back |
| OpenCode's todo list tool | Turn off `agentTower.chat.todoList`, in any token mode |
| Sending the open file and the selected lines | Turn off `agentTower.chat.attachOpenFile` and `agentTower.chat.attachSelection` |
| Supervisor notices and handoffs | Untick the conversations a supervisor manages in the [Supervisor panel](supervisor.md) |

The chat page, the [plan bar](plan-bar.md), conversation links and chimes work in every mode and send nothing to the model.

## When a change applies

In a running conversation, your new mode applies to plan rows, reminders, the time-zone note, the conversation brief and the skill-search note starting with your next message. OpenCode's plugin tools follow the new mode from that message too. Wake-ups and detached-command notices follow the new mode from the next one due.

Claude Code and Codex load or unload the work plan plugin only in conversations you start after switching modes. In both agents the plugin brings skills and hooks (commands the agent runs on conversation events), and in Codex tools as well.

Resource registration is on in **All features** and off in **Essential features** and **Interface features**. In **Custom**, `agentTower.chat.resources` controls registration. Agent Tower applies the change as soon as you switch modes or change the setting. Claude Code and Codex conversations you start after the change list the work plan plugin's `resources` skill, and in Codex its `resources` tool, only if registration is on.

An open Codex conversation keeps the tool list it started with. If a conversation still has the skill or the tool while registration is off, using either to register a resource adds nothing and returns a message saying registration is switched off. After you turn registration on, start a new conversation to have the agent register resources.

Interface features leaves the plugin's hooks running in Codex conversations that are already open, but they add nothing from your next message. Agent Tower rewrites the plugin's settings file as soon as you switch modes, and the hooks read it on every message. Switch from **Interface features** to another mode and those conversations get that mode's text again from your next message.

In Claude Code conversations already open when you switch to **Interface features**, the additions listed at the start of this section stop with your next message.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.tokenMode` | `all` | Which features may add to the agent's context: `interface`, `essential`, `all` or `custom`; a user setting |
| `agentTower.skillSearch` | `auto` | Where skill search is on: `auto` (where the agent's list leaves skills out or cuts descriptions short), `on` or `off`; applies in every mode but **Interface features**, which turns search off; a user setting ([Skill search](skill-search.md)) |

## See also

- [Work plan](work-plan.md#steer-the-plan)
- [Conversations panel](conversations-panel.md#see-where-a-conversation-stands)
- [Settings and commands](settings.md)