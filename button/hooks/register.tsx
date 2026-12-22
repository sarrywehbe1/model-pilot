import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionMessage } from 'claude-code'

import type { Offer, Said } from '../types'

const LONG = 150_000
const COLD_MIN = 100_000
const STEP = 100_000
// How much of the newest conversation stays word for word: about 15k tokens.
const KEEP = 60_000
const RUN = 'f="$HOME/.model-pilot/pilot.js"; [ -f "$f" ] || f="$HOME/.claude/skills/model-pilot-button/pilot.js"; exec /usr/bin/osascript -l JavaScript "$f" "$@"'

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
    await measure($)

    return started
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
