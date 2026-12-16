# Token costs

Agent Tower's chat pages set up the [work plan](work-plan.md) plugin for OpenCode, Claude Code and Codex conversations. Some features use tokens because the plugin adds text to your agent's context. You choose which Agent Tower features run with the token mode setting.

What Agent Tower displays in VS Code uses no tokens, but some actions send text to a conversation or start the agent's own model calls. Agent Tower sends supervisor notices and handoffs to a [supervisor](supervisor.md) conversation; an idle supervisor then starts a turn. Depending on the token mode (see the table below), Agent Tower sends a wake-up prompt when it's due in Codex and notifies a Codex or Claude Code conversation when a command it left running detached or a background session it left running stops. Compacting a conversation starts a model call. In Claude Code and OpenCode, click the context ring under the message box, then choose **Compact** in the **Context usage** dialog. In Codex, clicking the ring starts compaction directly. Another way to start model calls in Codex is to choose **Resume Goal** on a conversation with a paused goal, which lets the goal start turns.

![The list of token modes, with All features current](../images/shots/token-mode.png)

## Choose a token mode

The token mode entry in the status bar shows your current mode. Hover over it to see what that mode adds, or click it to choose another.

It appears next to the **Conversations** entry. Look for a dashboard icon beside the short name of your current mode, such as `All`.

Hover over the token mode entry to see which of Agent Tower's features add to the agent's context: the work plan, the time-zone note, the conversation brief, wake-ups, notices when a detached command stops, the image note, the supervisor note and skill search. The `Left out: <features>` line appears whenever a feature is off, including in **All features** when `agentTower.skillSearch` is set to `off`.

- `Token mode: <mode>`
- `Adds to the agent's context: <features>`
- `Left out: <features>`
- `What the extensions show in VS Code costs no tokens.`
- `Click to choose another mode.`

You can also open the list of modes with **Agent Tower: Choose the Token Mode**. Choosing **Custom** opens the **Settings** editor at Agent Tower's per-feature settings. Your choice applies across workspaces: `agentTower.tokenMode` is a user setting and defaults to `all`.

The features are described in [What each feature adds](#what-each-feature-adds).

| Mode | What it turns on |
| --- | --- |
| Interface features | Nothing: it adds nothing to the agent's context. Claude Code and Codex stop loading the work plan plugin in conversations started after the switch; in OpenCode the plugin stays loaded but gives the model no tools |
| Essential features | The work plan, the time-zone note, the image note, the supervisor note and the note on a message from another conversation |
| All features (default) | Essential features, plus the conversation brief, wake-ups and detached-command notices |
| Custom | Each feature with a setting follows it. All are on until you turn one off, except skill search, whose default `auto` turns it on only where the agent's list leaves skills out or cuts descriptions short; the supervisor note and the note on a message from another conversation, which have no setting, stay on. The conversation brief comes with the work plan, so it needs the work plan on too |

![The token mode entry's hover, listing what the mode adds to the agent's context](../images/shots/token-mode-hover.png)

## The first time

The first time Agent Tower starts in a trusted window, this notice appears a few seconds after the window opens:

`Some features add text to the agent's context and use tokens. Choose which <extensions> features run. You can change this later from the token mode entry in the status bar.`

The notice shows `Agent Tower` in place of `<extensions>`. If you have an extension installed that depends on Agent Tower, its name appears before `Agent Tower`.

**Choose a Mode...** opens the list of modes, and **Learn More** opens this chapter. If you close the notice, **All features** stays selected and the notice does not appear again.

After an upgrade from a version without token modes, Agent Tower selects **Custom** if you had changed a per-feature setting from its default, so that setting still applies.

## Custom: each feature's own setting

In other modes, per-feature settings have no effect. Switching modes keeps your values for the next time you choose **Custom**.

If you change a per-feature setting outside **Custom**, Agent Tower shows a notice such as `The token mode is All features, so agentTower.chat.codex.wakeUps has no effect until the mode is Custom.` Select **Switch to Custom** to make the setting apply.

In **Custom**, the work plan plugin stays loaded even with every per-feature setting off, and the supervisor note, which has no setting, stays on. In OpenCode conversations, the work plan tells a supervised conversation which conversation leads it, so turning off `agentTower.chat.workPlan` in **Custom** leaves out that part of the supervisor note. **Interface features** turns the plugin off, as in the table above, and the image and supervisor notes with it.

## How additions stay in the context

The agent sends a tool's description with each request to the model, including each step of a turn that calls tools. Text added to a message stays with that message. The agent sends it again with each later request until compaction replaces the message with a summary. End-of-turn reminders stay in the context the same way.

With the work plan on and the plan unchanged, the plugin adds the same line of plan text (about 350 characters) to each message. After 100 such messages, the context carries about 35,000 characters of plan text, close to 9,000 tokens.

On OpenCode 1, the plugin adds nothing.

## What each feature adds

Sizes are in characters of English text, measured from the plugin code with a small plan. A token is roughly four characters.

| Feature | What it adds to the agent's context | About how much | Interface features | Essential features | All features | Custom |
| --- | --- | --- | --- | --- | --- | --- |
| Work plan | The plan's open rows (those not done or dropped) with each message: in full on the first message and after the context is compacted, shorter when rows changed, one line when nothing changed. Reminders to keep the plan up to date during and at the end of a turn, a note after compaction, one offer of a plan in a conversation with none, after your third message and a turn of at least 25 tool calls, and the plan tools and skills | In full 2,100 to 3,200 characters, shorter 900 to 1,200, unchanged 350, at most 6,000 for the plan text; 300 to 1,000 for each reminder | Off, with no plan tools | On | On | `agentTower.chat.workPlan` |
| Time-zone note | Your time zone, when it differs from the machine the agent runs on: on the first message, after compaction, when the offset or a date changes, and every 100,000 tokens of context. In Codex, only where no chat page has sent your zone in the conversation, as in `codex exec`, the terminal client and sub-agents | 300 | Off | On | On | `agentTower.chat.tellOpenCodeYourTimeZone`, `agentTower.chat.tellClaudeYourTimeZone`, `agentTower.chat.tellCodexYourTimeZone` |
| Conversation brief | A request to keep the conversation's summary and status up to date, and the brief itself, with the plan | 80 to 500 with each message, plus up to 640 for the brief; 400 to 700 at the end of a turn when an update of the brief is due | Off | Off | On | `agentTower.chat.conversationBrief` |
| Wake-ups (Codex conversations) | A prompt the model scheduled, sent to its conversation when it is due, while a VS Code window shows the conversation | The prompt | Off | Off | On | `agentTower.chat.codex.wakeUps` |
| Detached-command notices (Codex conversations) | A notice to the conversation that left a command running detached, once the command is no longer running, and when a `claude --bg` session it started ends or waits for an answer | One short notice | Off | Off | On | `agentTower.chat.codex.detachedEndNotices` |
| Background-work notices (Claude Code conversations) | A notice to the conversation that left a command running detached or started a `claude -p` worker, once it is no longer running, and when a `claude --bg` session it started ends or waits for an answer | One short notice | Off | Off | On | `agentTower.chat.claude.detachedEndNotices` |
| Image note | Where to save an image so that the chat page shows it in a reply: once in a conversation and after compaction, while `agentTower.chat.replyImages` is on | 440 | Off | `agentTower.chat.replyImages` | `agentTower.chat.replyImages` | `agentTower.chat.replyImages` |
| Supervisor note | In a supervisor, the conversations it looks after and what changed; in a supervised conversation, which conversation leads it. Only while supervisors are in use | 300, plus 160 for each conversation managed; 1,200 the first time in a supervised conversation, then 320 | Off | On | On | No setting: on |
| Note on a message from another conversation | Who sent the message, and that it is not your request; only on a turn that brings one | 450 | Off | On | On | No setting: on |
| [Skill search](skill-search.md) | A note with the command that searches the skills Agent Tower lists for the conversation: once in a conversation, after compaction, and when search turns on. The `skill-search` skill's entry in the agent's list of skills: in Claude Code and Codex whenever the plugin is loaded (by default Codex lists it without its description), in OpenCode only while search is on. The results of each search the model runs | 420 for the note; 235 for the skill's description; 1,000 to 2,000 for each search | Off | `agentTower.skillSearch` | `agentTower.skillSearch` | `agentTower.skillSearch` |

## Tool descriptions, guides and notices

Besides the features above, these go to the model too. Sizes are in characters, measured the same way.

| Addition | When it goes | About how much | How to leave it out |
| --- | --- | --- | --- |
| Tool descriptions (OpenCode conversations) | With every request: `set_title`; the plan tools `add_row` and `set_row`; the brief tools `set_summary` and `set_status` while the brief is on; `steward_handoff` while a conversation in the window has a lead; `list_conversations` and `message_conversation` while Agent Tower takes messages on the machine; the seven `supervise_*` tools while a conversation in the window supervises. OpenCode's own `todowrite` comes with OpenCode's todo list | `set_title` 4,700; plan tools 3,000; brief tools 1,400; `steward_handoff` 860; message tools 6,300; supervisor tools 4,300 | **Interface features**; in **Custom**, turning off the work plan leaves out the plan, brief and `steward_handoff` tools. See [Turn additions off](#turn-additions-off) for the todo list |
| Tool descriptions (Codex conversations) | With every request while Codex loads the plugin: the plan, brief and wake-up tools, `set_title`, `list_conversations` and `message_conversation`, and the seven `supervise_*` tools | 19,700 in all: plan tools 3,800, brief tools 2,400, wake-up tools 2,400, `set_title` 1,700, message tools 1,700, supervisor tools 7,800 | **Interface features**, in which Codex stops loading the plugin |
| Supervisor guide (OpenCode conversations) | The supervisor skill's text, in a conversation that supervises: on its first turn as a supervisor, after each compaction, and when the guide changes | 45,200 | **Interface features** |
| Plan in the compaction request (OpenCode conversations) | The plan file, in the request that writes the compaction's summary | Up to 6,000 | **Interface features**, or the work plan off in **Custom** |
| Supervisor notice | Sent by Agent Tower to a supervisor when a conversation it manages changes, such as when it starts waiting for you or finishes a turn. An idle supervisor starts a turn. The token mode does not change it | About 260, plus about 100 for each conversation it names, more for one that waits for you or asks a question | Untick the conversations it manages in the [Supervisor panel](supervisor.md) |
| Skill entries (Claude Code and Codex conversations) | In the agent's list of skills, in every conversation that loads the plugin: the names and descriptions of the plugin's five skills. Codex lists only their names and paths by default | About 2,100 in Claude Code, the `skill-search` entry included | **Interface features**, in which Claude Code and Codex stop loading the plugin |
| Handoff | Sent by Agent Tower to the lead supervisor when a conversation passes on a message that belongs elsewhere. The token mode does not change it | About 390 with a 40-character conversation title, plus the text it passes on | Untick that conversation in the [Supervisor panel](supervisor.md) |

If the machine where you run OpenCode has no Python, the work plan scripts add nothing to an OpenCode conversation's requests: no plan and no notes at the end of a turn. The plugin still adds the tool descriptions and, when they apply, the note about the conversation's lead supervisor and the supervisor guide.

## Turn additions off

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

The chat page, the [plan bar](plan-bar.md), conversation links and chimes send nothing to the model, so you can use them in every mode.

## When a change applies

In a running conversation, the plan rows, reminders, time-zone note, conversation brief, wake-ups and detached-command notices follow your new mode from your next message, and in OpenCode so do the plugin's tools.

Claude Code and Codex load or unload the work plan plugin only in conversations you start after you switch modes. The plugin brings hooks (commands the agent runs on conversation events) and skills to both, and tools to Codex as well.

Interface features turns off everything the work plan plugin adds to a conversation, and Codex stops loading the plugin in conversations you start after the switch. In Codex conversations you already had open, the plugin's hooks keep running but add nothing from your next message. Agent Tower rewrites the plugin's settings file as soon as you switch modes, and the hooks read it on every message, so when you switch to another mode, those hooks add that mode's text again from your next message.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.tokenMode` | `all` | Which features may add to the agent's context: `interface`, `essential`, `all` or `custom`; a user setting |
| `agentTower.skillSearch` | `auto` | Where skill search is on: `auto` (where the agent's list leaves skills out or cuts descriptions short), `on` or `off`; applies in every mode but **Interface features**, which turns search off; a user setting ([Skill search](skill-search.md)) |

## See also

- [Work plan](work-plan.md#steer-the-plan)
- [Conversations panel](conversations-panel.md#see-where-a-conversation-stands)
- [Settings and commands](settings.md)
