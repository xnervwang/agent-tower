# Install the agents

Agent Tower does not include the agents. It starts each agent's program on the machine where Agent Tower runs. In a Remote-SSH window, that's the remote machine. You can [let Agent Tower install it](#let-agent-tower-install-it) or follow the agent's section to install it yourself. If an install command fails, check the maker's install page linked in that section for the current command.

After installation, start a conversation from the **New** bar in the **Conversations** sidebar ([Start a conversation](chat.md#start-a-conversation)). For Claude Code and Codex, you can sign in during your first conversation. Agent Tower checks for the program before each new conversation, so you don't need to reload the window, unless the program is in a folder that its installer has only just added to `PATH` (see [If Agent Tower still can't find it](#if-agent-tower-still-cant-find-it)).

## Let Agent Tower install it

Run **Agent Tower: Install an Agent…** in the **Command Palette** to see the four agents and which ones are installed. Choose the agent you want to install. The **New** bar's agent menu lists only installed agents.

Before you install any of the four agents, the **New** bar shows one of them with a grey icon. If you try to start a conversation with it, you'll see a dialog that says `<Agent> is not installed.` **Install \<Agent>** (**Install Antigravity CLI** for Antigravity, **Download OpenCode** for OpenCode) starts the same install as **Agent Tower: Install an Agent…**. On Linux and macOS, VS Code puts that button at the right end.

| Button | What it does |
| --- | --- |
| **Install Claude Code**, **Install Codex**, **Install Antigravity CLI** | Runs the maker's install command for your system in a VS Code terminal named `Install <Agent>`. You can see what the command installs there. |
| **Download OpenCode** | Downloads OpenCode from GitHub. |
| **How to Install** | Opens the agent's section of this page, to install the agent yourself. |
| **Copy Install Command** | Copies the command. |
| **Installed, Check Again** | After you install the agent yourself, has Agent Tower look for the program again. |

You can also use the install button in a tab that can't open its conversation, in a conversation that stops because Agent Tower can't find the program, in a notice above the conversation list, or in a [supervisor](supervisor.md)'s notice about a conversation it opened.

When the install command ends, Agent Tower checks again for the program. If it finds it, Agent Tower picks up where you left off, such as starting the conversation or reopening the tab. A Claude Code or Codex conversation opens its sign-in page if you need to sign in. Agent Tower runs **Sign In to an Agent** for Antigravity. If you haven't [connected a model provider](#connect-opencode-to-a-model-provider) for OpenCode, Agent Tower runs **Connect a Model Provider**.

If the command fails, the dialog says `The install command did not finish (exit code N). Its output is in the Install <Agent> terminal.` It links to this page so you can install the agent yourself.

If the dialog says `<Agent> is still not found.` after installation, [check where Agent Tower looks for the program](#if-agent-tower-still-cant-find-it).

## Claude Code

### Install Claude Code

**Install Claude Code** in the [install dialog](#let-agent-tower-install-it) runs Anthropic's install script for your system in a VS Code terminal. To install Claude Code yourself, use a terminal on the machine where Agent Tower runs (the remote machine in a Remote-SSH window). Choose one command for your system:

| System | Way | Command |
| --- | --- | --- |
| macOS, Linux, Windows Subsystem for Linux (WSL) | Install script | `curl -fsSL https://claude.ai/install.sh \| bash` |
| macOS, Linux | Homebrew | `brew install --cask claude-code` |
| Windows | PowerShell | `irm https://claude.ai/install.ps1 \| iex` |
| Windows | Command Prompt (CMD) | `curl -fsSL https://claude.ai/install.cmd -o install.cmd && install.cmd && del install.cmd` |
| Windows | WinGet | `winget install Anthropic.ClaudeCode` |

After the command finishes, open a new terminal and run `claude --version`. If it prints a version number, the install worked. [The claude program](claude.md#the-claude-program) lists the places Agent Tower looks for `claude`.

You can install the Claude Code extension for VS Code instead, from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=anthropic.claude-code) or [Open VSX](https://open-vsx.org/extension/Anthropic/claude-code). Agent Tower uses the copy of Claude Code that comes with the extension.

Claude Code needs 4 GB of RAM and an x64 or ARM64 processor running one of these supported systems:

| System | Minimum version |
| --- | --- |
| macOS | 13 |
| Windows | Windows 10 version 1809, or Windows Server 2019 |
| Ubuntu | 20.04 |
| Debian | 10 |
| Alpine Linux | 3.19 |

On Windows, Git for Windows is optional. Claude Code runs shell commands in Git Bash if you have Git for Windows and in PowerShell otherwise.

Anthropic's install instructions (read on 2026-12-21): [Set up Claude Code](https://code.claude.com/docs/en/setup) and [Use Claude Code in VS Code](https://code.claude.com/docs/en/vs-code).

### Sign in to Claude Code

If you already signed in to Claude Code in a terminal or in its own VS Code panel, Agent Tower uses that sign-in.

Otherwise, start a conversation from the **New** bar in the **Conversations** sidebar. Claude Code's sign-in page opens if Agent Tower can't tell which sign-in method you use.

- **Claude.ai subscription**: Use a paid Claude plan (Pro, Max, Ultra, Team or Enterprise). The free `claude.ai` plan does not include Claude Code.
- **Anthropic Console**: Choose this if you pay for API usage through a Console account.
- **Bedrock, Foundry, or Vertex**: Opens Claude Code's setup guide for Amazon Bedrock, Microsoft Foundry or Google Vertex AI. To set up a provider for Agent Tower, see [Choose how claude starts](claude.md#choose-how-claude-starts).

You can also run **Agent Tower: Sign In to an Agent** in the **Command Palette** and choose **Claude Code**. This runs `claude auth login` in a VS Code terminal.

For other ways to sign in, see [Sign in](claude.md#sign-in). A new conversation uses Claude Code's default model unless you choose another with the model button under the message box. See [Model and effort](claude.md#model-and-effort).

## Codex

### Install Codex

**Install Codex** in the [install dialog](#let-agent-tower-install-it) runs OpenAI's install script for your system in a VS Code terminal. At the end, the script asks `Start Codex now? [y/N]`: press Enter in that terminal to answer No, and Agent Tower goes on with what you started. To install Codex yourself, use a terminal on the machine where Agent Tower runs (the remote machine in a Remote-SSH window). Choose one command for your system:

| System | Way | Command |
| --- | --- | --- |
| macOS, Linux | Install script | `curl -fsSL https://chatgpt.com/codex/install.sh \| sh` |
| macOS, Linux | Homebrew | `brew install --cask codex` |
| Windows | Install script (PowerShell) | `powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 \| iex"` |
| macOS, Linux, Windows | npm | `npm install -g @openai/codex` |

You can install the Codex extension for VS Code instead, from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=openai.chatgpt) or [Open VSX](https://open-vsx.org/extension/openai/chatgpt). The extension includes its own `codex` program, and Agent Tower uses that copy.

The install scripts put `codex` in `~/.local/bin` (`~` is your home folder) on macOS and Linux or `%LOCALAPPDATA%\Programs\OpenAI\Codex\bin` on Windows. They add that folder to your `PATH`, the list of folders your system searches for programs. Agent Tower also checks these install folders, so you don't need to restart VS Code after you run an install script. [The Codex program](codex.md#the-codex-program) explains how Agent Tower finds `codex`.

OpenAI documents the install options in the [Codex README](https://github.com/openai/codex), [Codex CLI](https://learn.chatgpt.com/docs/codex/cli) and [Codex IDE extension](https://learn.chatgpt.com/docs/codex/ide) guides (read on 2026-12-21).

### Sign in to Codex

You can use a ChatGPT Plus, Pro, Business, Edu or Enterprise plan, or an OpenAI API key.

Start a Codex conversation from the **New** bar in the **Conversations** sidebar. If Codex has no credentials, the conversation opens to the Codex sign-in page. Choose **Sign in with ChatGPT**, **Use API Key** or **Use device code** (sign in with ChatGPT by entering a code in a browser, for a remote machine).

You can also choose **Codex** in **Agent Tower: Sign In to an Agent** in the **Command Palette** to run `codex login` in a VS Code terminal. For details on each sign-in choice, see [Sign in](codex.md#sign-in). You can start a conversation without [choosing a model](codex.md#choose-a-model-and-effort).

## OpenCode

### Install OpenCode

Agent Tower needs OpenCode 1.19.6 or later. Install it on the machine where Agent Tower runs. In a Remote-SSH window, that's the remote machine. Choose one command for your system:

| System | Way | Command |
| --- | --- | --- |
| macOS, Linux | Install script | `curl -fsSL https://opencode.ai/v2/install \| bash` |
| macOS, Linux | Homebrew | `brew install anomalyco/tap/opencode-v2` |
| macOS, Linux, Windows | npm | `npm install -g @opencode/cli` |

On Windows, you can use npm or download the standalone Windows program from [OpenCode Intro](https://opencode.ai/docs/). If you download the standalone program, put it in a folder on your `PATH` (the list of folders your system searches for programs) or set the `agentTower.chat.opencode.path` setting to the program's full path.

When Agent Tower can't find OpenCode, a notification, the `OpenCode is not installed.` dialog and a message above the **Conversations** list each have a **Download OpenCode** button. It downloads OpenCode 2.4.1 from GitHub.

OpenCode Intro (read on 2026-12-21) lists the install options and processor requirements. It also has commands for Bun, pnpm, Yarn, Vite+, the Arch User Repository (AUR, with `paru`) and mise.

On x64 (64-bit Intel and AMD), OpenCode needs a processor with the SSE4.2 and POPCNT instructions: Intel Nehalem (the first Core i3, i5 and i7) or newer, or AMD Bulldozer or newer. On older processors, the install script and the npm package stop with an error.

See [Install OpenCode](opencode.md#install-opencode) for details on **Download OpenCode** and where Agent Tower looks for `opencode`.

### Connect OpenCode to a model provider

Click the agent logo in the **New** bar and choose **OpenCode** from the menu of installed agents. Start a conversation with **New in tab** or **New in sidebar**.

Open the model list with the model button under the message box, then select **Connect a provider…**. Agent Tower runs `opencode auth login` in a VS Code terminal. Choose a provider there and enter its credentials.

If `agentTower.chat.openCodeNewConversationModel` is empty, a new OpenCode conversation uses the model you last picked for OpenCode in Agent Tower. The chat page asks you to choose a model when you send your first message only if OpenCode lists neither that setting's model nor your last pick.

[Connect OpenCode to a model provider](opencode.md#connect-opencode-to-a-model-provider) includes instructions for Amazon Bedrock.

## Antigravity

### Install Antigravity CLI

Antigravity CLI is Google's command-line program, `agy`. Install it where Agent Tower runs: on the remote machine if you're using a Remote-SSH window.

**Install Antigravity CLI** in the [install dialog](#let-agent-tower-install-it) runs Google's install command for your system in a VS Code terminal. To install it yourself, run one of these commands:

| System | Way | Command | Where `agy` goes |
| --- | --- | --- | --- |
| macOS, Linux | Install script | `curl -fsSL https://antigravity.google/cli/install.sh \| bash` | `~/.local/bin/agy` |
| Windows | PowerShell | `irm https://antigravity.google/cli/install.ps1 \| iex` | `C:\Users\<username>\AppData\Local\agy\bin` |
| Windows | Command Prompt (CMD) | `curl -fsSL https://antigravity.google/cli/install.cmd -o install.cmd && install.cmd && del install.cmd` | `C:\Users\<username>\AppData\Local\agy\bin` |

Google's [Get started with Antigravity](https://antigravity.google/docs/getting-started?tab=cli) (read on 2026-12-21) covers the installer commands and the **Google Antigravity** extension for VS Code.

After the installer finishes, open a new terminal and run `agy --version` to check the installation.

You can also install the **Google Antigravity** extension for VS Code from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=Google.google-antigravity) or [Open VSX](https://open-vsx.org/extension/google/google-antigravity). Agent Tower uses the copy of `agy` that the extension downloads to `~/.gemini/bin/agy`. See [Where Agent Tower looks for agy](antigravity-setup.md#where-agent-tower-looks-for-agy).

### Sign in to Antigravity

| Account | What to do |
| --- | --- |
| Personal Google account | Run **Agent Tower: Sign In to an Agent** in the **Command Palette** and choose Antigravity. If `agy` is already signed in, no terminal opens and a notification tells you so and offers **Sign In Again**. Otherwise, the command runs `agy acp --login` in a terminal; open the address it prints, sign in, and paste the code from your browser into the terminal. |
| Google Workspace, Gemini Enterprise or Google Cloud account | Run `agy` in a terminal once and sign in there. Agent Tower uses the saved sign-in. |
| Gemini API key, or Google Cloud credentials set up with `gcloud` | Follow [Sign in](antigravity-setup.md#sign-in) in Set up Antigravity. |

To start a conversation, click the agent logo in the **New** bar at the top of the **Conversations** sidebar and choose **Antigravity** from its menu. Click **New in tab** or **New in sidebar**. The model button under the message box shows the model you're using and lets you choose another. See [Models, effort and mode](antigravity.md#models-effort-and-mode).

## If Agent Tower still can't find it

Check that you installed the agent on the machine specified at [the top of this page](#install-the-agents).

For each agent, Agent Tower checks `PATH` and the folders that agent's installers use. For Codex on macOS and Windows, it also checks the ChatGPT desktop app. If an installer added a folder to `PATH`, restart VS Code so it picks up the change. In a Remote-SSH window, run **Remote-SSH: Kill VS Code Server on Host...** in the **Command Palette** and connect again.

Instead of restarting, you can enter the program's full path in your agent's setting.

| Agent | Where Agent Tower looks | Setting that names the program | Check what it found |
| --- | --- | --- | --- |
| Claude Code | [The claude program](claude.md#the-claude-program) | `program` in a [channel](claude.md#choose-how-claude-starts) of `agentTower.chat.claude.channels` | **Agent Tower: Show Status** |
| Codex | [The Codex program](codex.md#the-codex-program) | `program` in a [channel](codex.md#channels) of `agentTower.chat.codex.channels` | **Agent Tower: Show Status** |
| OpenCode | [Install OpenCode](opencode.md#install-opencode) | `agentTower.chat.opencode.path` | **Agent Tower: Test OpenCode Connection** |
| Antigravity | [Where Agent Tower looks for agy](antigravity-setup.md#where-agent-tower-looks-for-agy) | `program` in a [channel](antigravity-setup.md#choose-how-agy-starts) of `agentTower.chat.antigravity.channels` | **Agent Tower: Show Status** |

**Agent Tower: Show Status** lists the `claude`, `codex` and `agy` programs it found in the **Agent Tower** channel of the **Output** panel.
