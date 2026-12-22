# Model Pilot

**Which Claude or ChatGPT model should I use?** Model Pilot picks the cheapest model and reasoning effort that should still do your task properly, so your usage limit lasts longer.

**[Try it in your browser](https://sarrywehbe1.github.io/model-pilot/)**. Free, no sign-up, and your text stays on your device.

## What you get

| | Works in | What it does |
|---|---|---|
| **Web page** | Any browser | Type a task, see which model and effort to choose |
| **Skill** | Claude, ChatGPT, Claude Code, Codex | `/model-pilot` or `@model pilot`, then your task |
| **Auto-pick** | Claude Code on a Mac | Claude chooses the cheapest suitable model and effort for its helpers and new sessions, without being asked |
| **Fresh start** | Claude Code and Codex on a Mac | Makes a long chat light again and keeps your place, without using a model |

## Install

**Normal Claude or ChatGPT chats, any computer.** Download [model-pilot-skill.zip](https://github.com/sarrywehbe1/model-pilot/releases/latest/download/model-pilot-skill.zip) and upload it:
- ChatGPT: [chatgpt.com/skills](https://chatgpt.com/skills), Add, Upload from your computer
- Claude: [claude.ai/customize/skills](https://claude.ai/customize/skills), +, Create skill, Upload a skill

**Claude Code and Codex on a Mac.** Paste this into Terminal, or ask Claude Code to run it:

```bash
cd ~/Downloads && curl -fLO https://github.com/sarrywehbe1/model-pilot/releases/latest/download/model-pilot-mac.zip && unzip -oq model-pilot-mac.zip && bash "Model Pilot/install.sh"
```

It copies files into your home folder and adds one line to Codex's hooks file, after making a backup. Codex asks you to press **Trust** once, under Settings, Hooks. To undo everything: `bash "Model Pilot/install.sh" --remove`.

## Using it

- **Not sure which model to pick?** `/model-pilot` in Claude, `@model pilot` in ChatGPT or Codex, then your task.
- **Long chat in Claude Code?** Press **Fresh start, keep my place** when it appears (at about 150k tokens), or type `/fresh`. Press **Always** and it happens by itself.
- **Long chat in Codex?** Send the word `fresh`. A new chat opens with your place kept.

**Auto-pick needs nothing from you.** When Claude Code starts a helper (a subagent) or a new session, it picks the model by the same rules and shows it on the helper's row. A model you name always wins, and it never goes above the model your chat is on. It does not change the model of the chat you are in. It adds about 300 tokens to each chat. `/auto-pick off` stops it from your next chat.

A fresh start keeps your requests, the latest messages, the plan and the list of changed files. It drops pictures and files that were already read. The full chat stays saved. In a made-up test chat it went from 180,147 tokens to 603.

## Why it works

1. Every step re-reads the whole chat, so a long chat can cost more than a bigger model.
2. Starting on the right model saves more than switching later. The same small coding task in Codex, one run each, official credit rates:

| Setup | Credits | Checks passed |
|---|---:|---:|
| Astra, high | 5.24 | 9/9 |
| Sol, high | 1.42 | 9/9 |
| Sol, medium | 1.23 | 9/9 |
| Luna, medium | 0.06 | 9/9 |

That is one easy task, so treat it as an example. Harder work still needs the bigger models.

## Good to know

- **Dates:** models and rates were last checked on the date in [models.json](models.json). The page warns you when that is more than 60 days ago.
- **Estimates:** ChatGPT rates are official plan rates. Claude does not publish plan rates, so those come from its API prices.
- **Privacy:** nothing is sent anywhere by Model Pilot. Fresh start notes are saved in `~/.model-pilot/handoffs` on your own Mac, with common key and password patterns removed.
- **Auto-pick is new.** Tests show that Claude Code receives the rule and that a pick is obeyed. How much usage it saves has not been measured yet. `python3 tools/helper_models.py` shows what your own helpers ran on.
- **Links that fill in text:** claude.ai shows a caution above any text filled in by a link. That is normal. Check that it is your own text, then send it.
- **Tested with** Claude Code 2.1.354 on macOS. The button needs a version that supports mods.
- Independent project, not affiliated with or endorsed by Anthropic or OpenAI.

Something wrong or out of date? [Open an issue](https://github.com/sarrywehbe1/model-pilot/issues).

## For developers

- `skill/` the shared skill · `picker/` the page · `models.json` models, rates and the date checked
- `button/` the Claude Code mod · `core/` the free note, the Mac runner and the Codex hook line · `package/` the installer
- `python3 build.py` makes `docs/` (the public page), `core/pilot.js`, and `dist/` (the release files)
- Tests: `node tests/test_engine.js`, `node tests/test_core.js`, `bash tests/test_install.sh`, `claude plugin test button`, `python3 tests/live_fresh.py` and `python3 tests/live_autopick.py` (the real engine, no model call)
- Off switch for the Codex note: `touch ~/.model-pilot/off`. `MODEL_PILOT_NO_OPEN=1` stops the installer from opening pages.
- New models: edit `models.json`, the table and date in `SKILL.md`, the `PICK` rule in `button/hooks/register.tsx`, and the date in `package/START HERE.txt`, then rebuild, commit `docs/` and publish a release.

MIT license.
