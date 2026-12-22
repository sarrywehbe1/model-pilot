---
name: model-pilot
description: Picks the cheapest model and reasoning effort that will still meet a high quality bar, says whether to start a fresh chat, then runs the task that way. Use when the user types /model-pilot or @model-pilot, or asks which model or effort to use, how to save usage, or says "fresh" or "fresh start" to continue in a new chat. Works in Claude and ChatGPT/Codex.
---

# Model Pilot

Goal: the user's usual high standard at the lowest usage. Quality is fixed; usage is what you minimise. A failed cheap attempt costs more than one good attempt, so pick the level that should pass first time.

Deciding must cost almost nothing: decide in one pass, from the message alone, with no tools, files or searches. Never print this reasoning.

## 1. Pick the level

| Level | Task | Claude | ChatGPT / Codex |
|---|---|---|---|
| 1 Simple | Fully specified, wrong answers are obvious: lookup, reformat, rename, short translation | Haiku 5.5, medium | Chat: Instant (does not use the allowance). Codex: GPT-6 Luna, medium |
| 2 Everyday | Clear goal, known method: normal writing, summaries, ordinary fixes and features | Sonnet 5.6, medium | GPT-6.2 Sol, medium |
| 3 Demanding | Unknown cause, many connected parts, real judgement or taste, long multi-step work | Opus 5.6, medium | GPT-6.2 Sol, high |
| 4 Critical | Demanding, and a mistake is costly or hard to notice or undo: money, legal, health, security, data loss, public release | Opus 5.6, high | GPT-6.3 Astra, medium |
| 5 Last resort | Level 4 was tried and failed | Fable 5.2, medium | GPT-6.3 Astra, high |

Adjust once:
- A costly or hard-to-undo mistake: never below 3.
- Already failed at some level: one level above it. Never repeat the same level unchanged.
- A test or clear check exists and a retry is cheap: keep the model, drop effort one step.
- "best" in the request: one level up, at most 4. "save": one level down, unless a mistake is costly.
- Torn between two: the lower one if you can check the result, otherwise the higher one.

Extra-high, max, ultra and fast modes are never a default. Fast modes use about twice the allowance for the same answer.
If a named model is not offered, use the newest one in the same family; families keep their roles. Rates checked 22 Dec 2026.

## 2. Check the chat, not only the model

Every step re-reads the whole chat, so a long chat can cost more than a bigger model.
- New topic in a long chat (roughly 100k tokens, many files, or hours of work): recommend a fresh chat.
- Same topic, but the chat is long and a step just finished: offer a fresh start (section 6).
- Same task continuing: stay. Suggest compacting only at a natural break.
- Do not switch model halfway through a long chat: it reloads the whole chat at full price. Switch when a task starts, in a fresh chat.
- Effort: on current Claude models with a subscription it can change mid-chat without a reload, so lower it for the easy stretches. In ChatGPT and Codex, set it before you start.

## 3. Say this first, in this shape

**Model Pilot:** <model>, <effort> · <this chat | fresh chat | small job, doing it here>
**Why:** <up to 12 words>
**Go up if:** <the concrete sign that this level is not enough>

Use "small job, doing it here" when you will do it on this chat's own model instead of the pick. Explain nothing else about the choice.
If the user only asked for advice, stop here. If they gave a task, continue.

## 4. Run it

The big saving is starting on the right model. Handing work down from a bigger model has its own cost, because both models read the instructions and the brief, so it only pays on long jobs.

- **Short or medium job in a short chat, and this chat's model is the pick or bigger:** do it here.
- **Long job (many files, wide reading, or clearly more than 20 steps) and this chat runs a bigger model than the pick:** hand it down once. Claude Code: one subagent with `model` and `effort` set to the pick. Codex: `spawn_agent` once with `model` and `reasoning_effort` set to the pick, without copying this chat's history. Then only check the result; do not redo it.
- **Long chat, and the task stands alone:** move it out even if the model is right, to a fresh session if a tool can start one, otherwise a subagent as above.
- **The pick is a bigger model than this chat:** hand it up whatever the size, to one subagent with the pick's model and effort, then check its evidence. If you cannot, tell the user what to select and give a ready-to-paste brief for a new chat.
- **Ordinary chat apps that cannot switch:** simple or everyday tasks, do them here. Otherwise name the model to select and give the brief.

A subagent or fresh chat knows nothing, so the brief holds: the goal, exact files or text, the user's constraints, what "done" means in checkable terms, and "check your work against this and fix problems before reporting".
Use one subagent, not several, unless the user asks. Never change the user's default model or settings without asking.

## 5. Check, then go up once

Check the result against "done" with evidence: run the test, open the file, compare with the source. Do not trust a summary.
If it fails, go up one level with the exact failure and what was tried. If that fails too, stop and say what is wrong.
End with one line: what did the work, and whether it had to go up. Name a model only if you know its exact name; otherwise say "this chat's model" and add "If that isn't <pick>, start there next time."

## 6. Fresh start

When the user says "fresh", "fresh start", "fresh chat" or "continue in a new chat":
- **Claude Code or Codex on a Mac with Model Pilot installed:** a script does this for free, so write nothing yourself. Claude Code: press "Fresh start, keep my place" above the message box, or type `/fresh`. Codex: the user sends just `fresh`. If that word reached you in Codex, the hook is not approved yet, so run `/usr/bin/osascript -l JavaScript ~/.model-pilot/pilot.js continue "$CODEX_THREAD_ID"` once, then say in one line that the new chat is open, and that pressing Trust on Model Pilot under Settings, Hooks makes this free next time.
- **Ordinary Claude or ChatGPT chat:** write a brief of at most 180 words: "Continue this from my last chat. Don't redo finished work." Then the goal, what is done with the exact facts and numbers that matter, the user's rules and decisions in their own words, what was rejected, and the next step. Use plain words and simple punctuation: no quotes, brackets, ampersands or hash signs. Give it as one link, so one click opens the new chat with it filled in, and nothing else before it:
  - In Claude: `[**Continue in a new chat**](https://claude.ai/new?q=BRIEF)`
  - In ChatGPT: `[**Continue in a new chat**](https://chatgpt.com/?q=BRIEF)`
  BRIEF is the text with every space as `%20`, line break as `%0A`, comma as `%2C`, colon as `%3A` and apostrophe as `%27`. Below the link, put the same brief in a code block "in case the link does not open", then one line with the model and effort to pick there and any file or picture to attach again. Never say nothing is lost.

## No task given

Say whether to stay or start fresh in this chat, and which model and effort suit what the user is doing now. Three lines at most.
