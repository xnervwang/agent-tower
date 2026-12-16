# Token costs

You can choose a token mode to control which features of Agent Tower's work plan plugin add text to the agent's context. That text costs tokens. What Agent Tower shows in VS Code costs no tokens.

Agent Tower's chat pages set up the plugin in Claude Code, Codex and OpenCode conversations. Claude Code and Codex keep the plugin in their own configuration, so a `claude` or `codex` session you start in a terminal with the same configuration loads it too.

Agent Tower sends notices and handoffs to a [supervisor](supervisor.md) conversation in every mode, and an idle supervisor then starts a turn. Depending on your mode, Agent Tower sends a Codex conversation the wake-up prompt it set when the wake-up is due. The mode also controls whether Agent Tower tells a Codex or Claude Code conversation when a command it left running detached, or a background session it started, stops.

Compacting a conversation starts a model call. In Claude Code or OpenCode, click the context ring under the message box, then choose **Compact** in the **Context usage** dialog. In Codex, clicking the ring while no turn is running compacts the conversation at once. Choosing **Resume Goal** on a paused Codex goal also starts model calls because the goal starts turns. See [Chat pages](chat.md).

## Choose a token mode

Click the token mode entry on the right of the status bar, next to **Conversations**. It shows a dashboard icon and the short name of your current mode: `Interface`, `Essential`, `All` or `Custom`. You can also open the list with **Agent Tower: Choose the Token Mode** in the Command Palette.

The list is titled `Token mode`, and its box reads `What Agent Tower may add to the agent's context`. A line under each mode's name says what it adds. **Interface features** is marked `no tokens`, **All features** is marked `default`, and your current mode has a check mark and the label `current`.

Choosing **Custom** opens the **Settings** editor at Agent Tower's eight per-feature settings. Your choice of mode applies in every workspace because `agentTower.tokenMode` is a user setting. Its default is `all` (**All features**).

![The list of token modes, with All features current](../images/shots/token-mode.png)

Hover over the status bar entry to see what your current mode adds. The hover starts with `Token mode: <mode>`, followed by `Adds to the agent's context: <features>`. When the mode adds nothing, the second line reads `Adds to the agent's context: nothing`.

The hover lists the work plan, the time-zone note, the conversation brief, wake-ups, notices when a detached command stops, the image note, the supervisor note and skill search. It shows `skill search (auto)` when `agentTower.skillSearch` is `auto`. Any features that are off appear on a `Left out: <features>` line.

The last two lines read `What the extensions show in VS Code costs no tokens.` and `Click to choose another mode.`

![The token mode entry's hover, listing what the mode adds to the agent's context](../images/shots/token-mode-hover.png)

In every mode except **Interface features**, skill search follows `agentTower.skillSearch` and the image note follows `agentTower.chat.replyImages`. The default for `agentTower.skillSearch` is `auto`.

| Mode | What it turns on |
| --- | --- |
| Interface features | Nothing: it adds nothing to the agent's context. Claude Code and Codex stop loading the work plan plugin in conversations started after the switch; in OpenCode the plugin stays loaded but gives the model no tools |
| Essential features | The work plan, the time-zone note, the image note, the supervisor note and the note on a message from another conversation |
| All features (default) | Essential features, plus the conversation brief, wake-ups and detached-command notices |
| Custom | Each feature with a setting follows it, and all are on until you turn one off. The supervisor note and the note on a message from another conversation have no setting and stay on. The conversation brief comes with the work plan, so it needs the work plan on too |

## The first time

The first time you start Agent Tower in a trusted window, a notice appears after about 4 seconds. It reads `Some features add text to the agent's context and use tokens. Choose which Agent Tower features run. You can change this later from the token mode entry in the status bar.`

- **Choose a Mode...**: Opens the list of modes. Choosing **Custom** also opens the per-feature settings.
- **Learn More**: Opens this chapter on GitHub in your browser.

Closing the notice or leaving the list without choosing a mode keeps **All features** selected. The notice appears only once, in just one window if several start together.

## Custom: each feature's own setting

Choose **Custom** to use your per-feature settings. They have no effect outside **Custom**. Switching modes leaves those settings as you set them for the next time you choose **Custom**.

Changing a per-feature setting in another mode shows a notice such as `The token mode is All features, so agentTower.chat.codex.wakeUps has no effect until the mode is Custom.` Choose **Switch to Custom** in the notice to apply the setting.

In **Custom**, the work plan plugin stays loaded even with all eight settings off. The supervisor note has no setting, so it stays on. In OpenCode, the work plan carries the part of the note that names the conversation's lead supervisor, so turning off `agentTower.chat.workPlan` leaves that part out.

Choose **Interface features** to turn off the plugin and, with it, the image note and the supervisor note.

## How additions stay in the context

When you send a message, any text the plugin adds to it goes back to the model with each later request until compaction replaces it with a summary. End-of-turn reminders stay in the context the same way. Switching modes leaves text from earlier messages in place until the next compaction.

The agent also sends each tool's description with every request to the model, including each step of a turn that calls tools.

With the work plan on, each message gets the same line of about 350 characters as long as the plan stays the same. After 100 such messages, the context carries about 35k characters of plan text, close to 9k tokens. On OpenCode 1, the plugin adds nothing.

## What each feature adds

Sizes are in characters of English text, measured from the plugin code with a small plan. A token is roughly four characters.

| Feature | What it adds to the agent's context | About how much | Interface features | Essential features | All features | Custom |
| --- | --- | --- | --- | --- | --- | --- |
| Work plan | The plan's open rows (those not done or dropped) with each message: in full on the first message and after the context is compacted, shorter when rows changed, one line when nothing changed. Reminders to keep the plan up to date during and at the end of a turn, a note after compaction, one offer of a plan in a conversation with none, and the plan tools and skills | In full 2,100 to 3,200 characters, shorter 900 to 1,200, unchanged 350, at most 6,000 for the plan text; 300 to 1,000 for each reminder | Off, with no plan tools | On | On | `agentTower.chat.workPlan` |
| Time-zone note | Your time zone, when it differs from the machine the agent runs on: on the first message, after compaction, when the offset or a date changes, and every 100,000 tokens of context. In Codex, only where no chat page has sent your zone in the conversation, as in `codex exec`, the terminal client and sub-agents | 300 | Off | On | On | `agentTower.chat.tellOpenCodeYourTimeZone`, `agentTower.chat.tellClaudeYourTimeZone`, `agentTower.chat.tellCodexYourTimeZone` |
| Conversation brief | A request to keep the conversation's summary and status up to date, and the brief itself, with the plan | 80 to 500 with each message, plus up to 640 for the brief; 400 to 700 at the end of a turn when an update of the brief is due | Off | Off | On | `agentTower.chat.conversationBrief` |
| Wake-ups (Codex conversations) | A prompt the model scheduled, sent to its conversation when it is due, while a VS Code window shows the conversation | The prompt, up to 4,000 | Off | Off | On | `agentTower.chat.codex.wakeUps` |
| Detached-command notices (Codex conversations) | A notice to the conversation that left a command running detached, once the command is no longer running, and when a `claude --bg` session it started ends or waits for an answer | One short notice | Off | Off | On | `agentTower.chat.codex.detachedEndNotices` |
| Background-work notices (Claude Code conversations) | A notice to the conversation that left a command running detached or started a `claude -p` worker, once it is no longer running, and when a `claude --bg` session it started ends or waits for an answer | One short notice | Off | Off | On | `agentTower.chat.claude.detachedEndNotices` |
| Image note | Where to save an image so that the chat page shows it in a reply: once in a conversation and after compaction, in conversations a chat page shows | 440 | Off | `agentTower.chat.replyImages` | `agentTower.chat.replyImages` | `agentTower.chat.replyImages` |
| Supervisor note | In a supervisor, the conversations it looks after and what changed; in a supervised conversation, which conversation leads it. Only while supervisors are in use | 300, plus 160 for each conversation managed; 1,200 the first time in a supervised conversation, then 320 | Off | On | On | No setting: on |
| Note on a message from another conversation | Who sent the message, and that it is not your request; only on a turn that brings one | 450 | Off | On | On | No setting: on |
| [Skill search](skill-search.md) | A note with the command that searches the skills Agent Tower lists for the conversation: once in a conversation, after compaction, and when search turns on. The `skill-search` skill's entry in the agent's list of skills: in Claude Code and Codex whenever the plugin is loaded (by default Codex lists it without its description), in OpenCode only while search is on. The results of each search the model runs | 420 for the note; 235 for the skill's description; 1,000 to 2,000 for each search | Off | `agentTower.skillSearch` | `agentTower.skillSearch` | `agentTower.skillSearch` |

If your conversation has no plan, you get one offer after your third message and a turn with at least 25 tool calls. You can change the message threshold with `agentTower.chat.workPlanOfferMinTurns` and the tool-call threshold with `agentTower.chat.workPlanOfferMinToolCalls`.

Only conversations shown on a chat page get the image note. It doesn't go to `claude -p`, `codex exec` or a terminal. After you turn off `agentTower.chat.replyImages`, a conversation that had the note gets one sentence with your next message: `Images in replies are no longer shown; give the file's path instead.`

Agent Tower finds detached commands only on Linux. For Codex conversations, it also finds `claude --bg` sessions only on Linux.

## Tool descriptions, guides and notices

Tool descriptions, guides and notices also go to the model. Their sizes use the same character count.

| Addition | When it goes | About how much | How to leave it out |
| --- | --- | --- | --- |
| Tool descriptions (OpenCode conversations) | With every request: `set_title`; the plan tools `add_row` and `set_row`; the brief tools `set_summary` and `set_status` while the brief is on; `steward_handoff` while one of OpenCode's conversations has a lead supervisor; `list_conversations` and `message_conversation` while Agent Tower takes messages on the machine; the seven `supervise_*` tools while one of OpenCode's conversations supervises. OpenCode's own `todowrite` comes with OpenCode's todo list | `set_title` 4,700; plan tools 3,000; brief tools 1,400; `steward_handoff` 860; message tools 6,300; supervisor tools 4,300 | **Interface features**; in **Custom**, turning off the work plan leaves out the plan, brief and `steward_handoff` tools. See [Turn additions off](#turn-additions-off) for the todo list |
| Tool descriptions (Codex conversations) | With every request while Codex loads the plugin: the plan, brief and wake-up tools, `set_title`, `list_conversations` and `message_conversation`, and the seven `supervise_*` tools | 19,700 in all: plan tools 3,800, brief tools 2,400, wake-up tools 2,400, `set_title` 1,700, message tools 1,700, supervisor tools 7,800 | **Interface features**, in which Codex stops loading the plugin |
| Supervisor guide (OpenCode conversations) | The supervisor skill's text, in a conversation that supervises: on its first turn as a supervisor, after each compaction, and when the guide changes | 45,600 | **Interface features** |
| Plan in the compaction request (OpenCode conversations) | The plan file, in the request that writes the compaction's summary | Up to 6,000 | **Interface features**, or the work plan off in **Custom** |
| Supervisor notice | Sent by Agent Tower to a supervisor when a conversation it manages changes, such as when it starts waiting for you or finishes a turn. An idle supervisor starts a turn. The token mode does not change it | About 260, plus about 100 for each conversation it names, more for one that waits for you or asks a question | Untick the conversations it manages in the [Supervisor panel](supervisor.md) |
| Skill entries (Claude Code and Codex conversations) | In the agent's list of skills, in every conversation that loads the plugin: the names and descriptions of the plugin's five skills. Codex lists only their names and paths by default | About 2,100 in Claude Code, the `skill-search` entry included | **Interface features**, in which Claude Code and Codex stop loading the plugin |
| Handoff | Sent by Agent Tower to the lead supervisor when a conversation passes on a message that belongs elsewhere. The token mode does not change it | About 390 with a 40-character conversation title, plus the text it passes on | Untick that conversation in the [Supervisor panel](supervisor.md) |

In Claude Code, the plugin loads hooks and its five skills but no tools. In Codex, it loads tools as well as hooks and skills.

Without Python on the machine where you run OpenCode, the work plan scripts add nothing to requests: no plan and no notes. The plugin still adds its tool descriptions and, when they apply, the note naming the conversation's lead supervisor and the supervisor guide.

## Turn additions off

To stop Claude Code from loading the plugin in new conversations, run **Agent Tower: Stop Loading the Work Plan Plugin in Claude Code**. It asks `Stop Claude Code loading the work plan plugin? This edits Claude Code's own settings, and saves the skill descriptions it loads in every conversation. Your plans are left as they are.` Choose **Stop loading it** to confirm.

For Codex, run **Agent Tower: Stop Loading the Work Plan Plugin in Codex**. The plugin stays installed, and Codex still trusts its hooks.

Switching token modes won't start a plugin you've stopped with either command. To put it back, run **Agent Tower: Install the Work Plan Plugin into Claude Code** or **Agent Tower: Install the Work Plan Plugin into Codex**.

In OpenCode, use `agentTower.chat.todoList` to turn on OpenCode's own todo list tool. Changing the setting restarts OpenCode once no conversation is running a turn.

| What | How |
| --- | --- |
| Everything the work plan plugin adds | Choose **Interface features** |
| Work plan | Choose **Custom** and turn off `agentTower.chat.workPlan`; the conversation brief goes with it |
| Conversation brief | Choose **Custom** and turn off `agentTower.chat.conversationBrief` |
| Time-zone note | Choose **Custom** and turn off `agentTower.chat.tellOpenCodeYourTimeZone`, `agentTower.chat.tellClaudeYourTimeZone` or `agentTower.chat.tellCodexYourTimeZone` |
| Wake-ups (Codex conversations) | Choose **Custom** and turn off `agentTower.chat.codex.wakeUps` |
| Detached-command and background-work notices | Choose **Custom** and turn off `agentTower.chat.codex.detachedEndNotices` or `agentTower.chat.claude.detachedEndNotices` |
| Skill search | Set `agentTower.skillSearch` to `off`, or choose **Interface features** |
| Image note | Turn off `agentTower.chat.replyImages`, which also stops the chat pages from showing a reply's images, or choose **Interface features** |
| `set_title`, the message tools, the supervisor note and the note on a message from another conversation | Choose **Interface features**; they have no switch of their own |
| The work plan plugin in Claude Code or Codex, in any token mode | Run **Agent Tower: Stop Loading the Work Plan Plugin in Claude Code** or **Agent Tower: Stop Loading the Work Plan Plugin in Codex**; **Agent Tower: Install the Work Plan Plugin into Claude Code** or **into Codex** puts it back |
| OpenCode's todo list tool | Turn off `agentTower.chat.todoList`, in any token mode |
| Sending the open file and the selected lines | Turn off `agentTower.chat.attachOpenFile` and `agentTower.chat.attachSelection` |
| Supervisor notices and handoffs | Untick the conversations a supervisor manages in the [Supervisor panel](supervisor.md) |

You can use the chat page, the [plan bar](plan-bar.md), conversation links and chimes in every mode. They send nothing to the model.

## When a change applies

In a running conversation, your new mode applies to plan rows, reminders, the time-zone note, the conversation brief and the skill-search note starting with your next message. OpenCode's plugin tools follow the new mode from that message too. Wake-ups and detached-command notices follow the new mode at once, starting with the next one due.

Claude Code and Codex load or unload the work plan plugin only in conversations you start after switching modes. In both agents, the plugin brings skills and hooks (commands the agent runs on conversation events). In Codex, it also brings tools.

Interface features leaves the plugin's hooks running in Codex conversations that are already open, but they add nothing from your next message. Agent Tower rewrites the plugin's settings file as soon as you switch modes, and the hooks read it on every message. Switch from **Interface features** to another mode and those conversations get that mode's text again from your next message.

In Claude Code conversations already open when you switch to **Interface features**, the plan, reminders, time-zone note, conversation brief and skill-search note stop from your next message.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.tokenMode` | `all` | Which features may add to the agent's context: `interface`, `essential`, `all` or `custom`; a user setting |
| `agentTower.skillSearch` | `auto` | Where skill search is on: `auto` (where the agent's list leaves skills out or cuts descriptions short), `on` or `off`; applies in every mode but **Interface features**, which turns search off; a user setting ([Skill search](skill-search.md)) |

## See also

- [Work plan](work-plan.md#steer-the-plan)
- [Conversations panel](conversations-panel.md#see-where-a-conversation-stands)
- [Settings and commands](settings.md)