import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionMessage } from 'claude-code'

import type { Offer, Said } from '../types'

const LONG = 150_000
const COLD_MIN = 100_000
const STEP = 100_000
// How much of the newest conversation stays word for word: about 15k tokens.
const KEEP = 60_000
const RUN = 'f="$HOME/.model-pilot/pilot.js"; [ -f "$f" ] || f="$HOME/.claude/skills/model-pilot-button/pilot.js"; exec /usr/bin/osascript -l JavaScript "$f" "$@"'

// Auto-pick: one short rule in the system prompt, so Claude judges each helper itself. The same text every time, to
// keep the cache. tests/test_engine.js holds the ids to models.json.
const PICK = `# Model Pilot: model and effort for helpers and new sessions
The user installed Model Pilot and asks you to set both \`model\` and \`effort\` whenever you were already going to launch a subagent or start a session. It is never a reason to launch one. Pick the cheapest that should pass first time:
- Lookup, search, listing, rename, reformat: haiku (claude-haiku-5-5), medium
- Clear goal and known method, such as writing, summaries, ordinary fixes and features: sonnet (claude-sonnet-5-6), medium
- Unknown cause, many connected parts, real judgement, or a costly mistake (money, legal, health, security, data loss, release): opus (claude-opus-5-6), medium
- Both demanding and costly: opus, high
Torn between two: the cheaper one only if the result is easy to check. If a helper fails, go up one level instead of repeating it. Stay at or below this session's own model and effort; if the work needs more, say so in one line.
A model or effort named by the user, their instructions, a skill or the agent type always wins. Forks take neither. A session started from an offer begins with this session's settings, so lower them afterwards if your pick is cheaper.`
const STARTS = ['Agent', 'mcp__ccd_session__start_session']

const offer = atom({ plugin: 'model-pilot-button', key: 'offer' } as const, null as Offer | null)
const quietUntil = atom({ plugin: 'model-pilot-button', key: 'quietUntil' } as const, 0)
const said = atom({ plugin: 'model-pilot-button', key: 'said' } as const, null as Said | null)

// Set just before this mod runs /compact, so one the person types and the app's own are left alone.
let isOurs = false
// What our compaction came to: null until it ran, '' when it worked, else why not.
let problem: string | null = null

function size(message: SessionMessage): number {
  return message.text.length + JSON.stringify(message.toolUses).length + JSON.stringify(message.toolResults ?? []).length
}

// Our earlier note and the rows /fresh and /compact leave behind: carried again, they would pile up press after press.
const CLUTTER = /^\s*(# Continue: [^\n]*\n\nCopied by a script from the saved chat|<local-command-|<command-name>\/(fresh|compact)<)/

function isClutter(one: SessionMessage): boolean {
  return one.role === 'user' && (one.toolResults ?? []).length === 0 && CLUTTER.test(one.text)
}

// The newest whole exchanges that fit, starting at something the person said, so no tool call loses its result.
function newest(all: readonly SessionMessage[]): { kept: SessionMessage[]; turns: number } {
  const messages = all.filter(one => !isClutter(one))
  let from = messages.length
  let turns = 0
  let total = 0

  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const one = messages[i]!
    total += size(one)

    if (total > KEEP) {
      break
    }

    if (one.role === 'user' && one.text.trim() !== '' && (one.toolResults ?? []).length === 0) {
      from = i
      turns += 1
    }
  }

  return { kept: messages.slice(from), turns }
}

// Copies text out of the saved chat with a local script. No model call, so no usage.
async function script($: EngineInterface, args: string[]): Promise<string> {
  const run = await $.process.run(['/bin/sh', '-c', RUN, 'sh', ...args], { timeoutMs: 20_000 })

  if (run.exitCode !== 0) {
    throw new Error(run.stderr.trim().split('\n').pop()?.slice(0, 160) || 'the script did not run')
  }

  return run.stdout
}

// Runs /compact with our free note in place of the model's summary. The app raises it, so our own hook hears it.
async function slim($: EngineInterface, isAuto: boolean): Promise<void> {
  isOurs = true
  problem = null

  try {
    await $.command.run({ command: 'compact' })
  } catch (error) {
    problem = error instanceof Error ? error.message : 'try again when Claude is idle'
  }

  isOurs = false
  const isDone = problem === ''
  await update($, said, () => ({
    text: isDone
      ? 'Fresh start done. Just carry on: your place is kept, and the full chat is still saved.'
      : `Nothing changed: ${problem ?? 'try again when Claude is idle'}`,
    isError: !isDone,
    isAuto,
  }))

  if (isDone) {
    await update($, offer, () => null)
  }
}

async function measure($: EngineInterface): Promise<boolean> {
  const usage = await $.session.usage()
  const tokens = usage.context.tokens ?? 0
  const isCold = tokens >= COLD_MIN && usage.promptCache !== undefined && !usage.promptCache.isWarm
  const isDue = (tokens >= LONG || isCold) && tokens >= (await read($, quietUntil))
  await update($, offer, () => (isDue ? { tokens, isCold } : null))

  return isDue
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'fresh', description: 'Make a long chat light again and keep your place. Uses no tokens. "/fresh new" opens a separate chat, "/fresh off" stops doing it automatically' })
    await $.command.register({ name: 'auto-pick', description: 'Let Claude choose the cheapest suitable model for its helpers and new sessions. "/auto-pick off" stops it, "/auto-pick on" brings it back' })
    await measure($)

    return started
  })

  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)

    if (!STARTS.some(name => e.tools.includes(name)) || (await $.store.get('noAutoPick')) === true) {
      return composed
    }

    return { sections: [...composed.sections, { id: 'model-pilot-button:auto-pick', text: PICK, scope: 'session' }] }
  })

  // Shows the pick on the helper's own row. Only looks: the model is never changed here.
  on('agent.spawn', async ($, e, next) => {
    if (!e.fork && e.model !== undefined && !e.parentModel.includes(e.model) && !e.model.includes(e.parentModel)) {
      $.ui.notice(e.tool_use_id, `Runs on ${e.model}. This chat runs on ${e.parentModel}.`)
    }

    return next(e)
  })

  on('command.run', { command: 'auto-pick' }, async ($, e) => {
    const word = e.args.trim().toLowerCase()

    if (word === 'on' || word === 'off') {
      await $.store.set('noAutoPick', word === 'off')
    }

    const isOff = (await $.store.get('noAutoPick')) === true

    return { text: `Auto-pick is ${isOff ? 'off' : 'on'}.${word === 'on' || word === 'off' ? ' This counts from your next new chat.' : ` Type "/auto-pick ${isOff ? 'on' : 'off'}" to change it.`}` }
  })

  on('command.run', { command: 'fresh' }, async ($, e) => {
    const word = e.args.trim().toLowerCase()

    if (word === 'off') {
      await $.store.set('always', false)

      return { text: 'Automatic fresh starts are off. The button still appears when a chat gets long.' }
    }

    if (word === 'new') {
      try {
        await script($, ['continue', await $.session.id()])

        return { text: 'Your new chat is ready. Press Return there to carry on. This one stays as it is.' }
      } catch (error) {
        return { text: `Could not open a new chat: ${error instanceof Error ? error.message : 'unknown reason'}` }
      }
    }

    // The app runs it once this command has finished.
    $.clock.after(50, () => slim($, false))

    return { text: 'Making this chat light again…' }
  })

  on('session.compact', async ($, e, next) => {
    if (!isOurs || e.agentId !== undefined || e.trigger !== 'manual') {
      return next(e)
    }

    const { kept, turns } = newest(e.messages)

    try {
      const { text } = JSON.parse(await script($, ['note', await $.session.id(), String(turns)])) as { text: string }
      problem = ''

      return { messages: [{ role: 'user', text, toolUses: [] }, ...kept] }
    } catch (error) {
      problem = `the saved chat could not be read (${error instanceof Error ? error.message : 'unknown reason'})`

      return { skip: problem }
    }
  })

  on('turn.start', async ($, e, next) => {
    await update($, said, () => null)

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)

    if ((await measure($)) && (await $.store.get('always')) === true) {
      $.clock.after(1500, () => slim($, true))
    }

    return done
  })

  on('session.measure', async ($, e, next) => {
    const measured = await next(e)
    await measure($)

    return measured
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const due = await read($, offer)
    const last = await read($, said)

    if (e.props.hasSurvey || e.props.isWorking || (due === null && last === null)) {
      return next(e)
    }

    const { Box, Button, Text } = $.ui.resolve(e)

    if (last !== null) {
      return (
        <Box gap="sm" alignItems="center" justifyContent="space-between">
          <Text color={last.isError ? 'error' : 'success'}>{last.text}</Text>
          {last.isAuto && <Button key="stop" label="Stop doing this" dimColor onPress={async () => {
            await $.store.set('always', false)
            await update($, said, () => null)
          }} />}
        </Box>
      )
    }

    const tokens = `${Math.round(due!.tokens / 1000)}k tokens`

    return (
      <Box gap="sm" alignItems="center" justifyContent="space-between">
        <Text color="warning">{due!.isCold ? `Carrying on reloads ${tokens}` : `Long chat: ${tokens} re-read at every step`}</Text>
        <Box gap="sm">
          <Button key="later" label="Not now" dimColor onPress={async () => {
            await update($, quietUntil, () => due!.tokens + STEP)
            await update($, offer, () => null)
          }} />
          <Button key="always" label="Always" dimColor onPress={async () => {
            await $.store.set('always', true)
            await slim($, true)
          }} />
          <Button key="fresh" label="Fresh start, keep my place" onPress={async () => { await slim($, false) }} />
        </Box>
      </Box>
    )
  })
}
