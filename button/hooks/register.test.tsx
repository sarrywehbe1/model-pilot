import { expect, test } from 'claude-code/testing'

const BAND = { plugin: 'model-pilot-button', component: 'AbovePrompt', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10 } } as const

type Setup = { tokens: number; isWarm?: boolean; exitCode?: number; always?: boolean; messages?: any[] }
const text = (role: string, words: string, more = {}) => ({ role, text: words, toolUses: [], ...more })
const LONG_WORK = [text('user', 'old request'), text('assistant', 'x'.repeat(70000)), text('user', 'latest request'), text('assistant', 'latest reply')]

function engine(app: any, on: any, { tokens, isWarm = true, exitCode = 0, always = false, messages = LONG_WORK }: Setup) {
  const seen = { argv: [] as string[], runs: 0, handed: '', always, core: 0, noPick: false }
  on('command.register', () => ({ value: { command: 'fresh' } }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'abc-123' }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { tokens, window: 400000 }, rateLimits: [], promptCache: { isWarm, ttl: '1h' } } }))
  on('store.get', (_: any, e: any) => ({ value: e.key === 'noAutoPick' ? seen.noPick : seen.always }))
  on('store.set', (_: any, e: any) => { if (e.key === 'noAutoPick') seen.noPick = e.value; else if (e.key === 'handed') seen.handed = e.value; else seen.always = e.value; return { value: { isSet: true } } })
  on('process.run', (_: any, e: any) => { seen.argv = e.argv; seen.runs += 1; return { value: { exitCode, stdout: JSON.stringify({ text: 'NOTE' }), stderr: exitCode ? 'x\nchat log not found' : '' } } })
  on('session.compact', (_: any, e: any) => { seen.core += 1; return { messages: e.messages } })
  // Stands for the app: /compact raises the compaction itself.
  on('command.run', async (_: any, e: any) => {
    const done = await app.session.compact({ trigger: 'manual', messages })
    seen.handed = done.messages ? done.messages.map((m: any) => m.text.slice(0, 20)).join('|') : done.skip
    return { text: e.command }
  })
  on('ui.render', ($: any, e: any) => { const { Text } = $.ui.resolve(e); return <Text>engine</Text> })

  return seen
}
const start = ($: any) => $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
const band = ($: any, props = {}, surface = 'desktop') => $.ui.mount({ ...BAND, props: { ...BAND.props, ...props }, surface } as any)

test('a short chat shows nothing', async ($, on) => {
  engine($, on, { tokens: 60000 })
  await start($)
  const ui = await band($)
  expect(await ui.find({ type: 'Button' })).toBeFalsy()
  await ui.unmount()
})

test('a long chat offers the button on every surface', async ($, on) => {
  engine($, on, { tokens: 210000 })
  await start($)
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile']) {
    const ui = await band($, {}, surface)
    expect((await ui.find({ type: 'Text', text: /210k/ }))?.text).toBe('Long chat: 210k tokens re-read at every step')
    await ui.unmount()
  }
})

test('it stays out of the way while Claude is working', async ($, on) => {
  engine($, on, { tokens: 210000 })
  await start($)
  const ui = await band($, { isWorking: true })
  expect(await ui.find({ type: 'Button' })).toBeFalsy()
  await ui.unmount()
})

test('one press runs the script once, never the model, and says so', async ($, on) => {
  const seen = engine($, on, { tokens: 210000 })
  await start($)
  const ui = await band($)
  await ui.press({ key: 'fresh' } as any)
  expect(seen.runs).toBe(1)
  expect(seen.core).toBe(0)
  expect(seen.handed).toBe('NOTE|latest request|latest reply')
  expect(seen.argv.slice(-3, -1).join('|')).toBe('note|abc-123')
  expect((await ui.find({ type: 'Text', text: /Fresh start done/ }))?.text).toMatch(/your place is kept/)
  await ui.unmount()
})

test('a failure changes nothing and is said plainly', async ($, on) => {
  engine($, on, { tokens: 210000, exitCode: 1 })
  await start($)
  const ui = await band($)
  await ui.press({ key: 'fresh' } as any)
  expect((await ui.find({ type: 'Text', text: /Nothing changed/ }))?.text).toMatch(/chat log not found/)
  await ui.unmount()
})

test('your own /compact is left to Claude', async ($, on) => {
  const seen = engine($, on, { tokens: 210000 })
  await start($)
  await ($ as any).command.run({ command: 'compact', args: '' })
  expect(seen.runs).toBe(0)
  expect(seen.core).toBe(1)
})

test('always is remembered and can be stopped', async ($, on) => {
  const seen = engine($, on, { tokens: 210000 })
  await start($)
  const ui = await band($)
  await ui.press({ key: 'always' } as any)
  expect(seen.always).toBe(true)
  expect(seen.runs).toBe(1)
  await ui.press({ key: 'stop' } as any)
  expect(seen.always).toBe(false)
  await ui.unmount()
})

test('not now goes quiet', async ($, on) => {
  engine($, on, { tokens: 210000 })
  await start($)
  const ui = await band($)
  await ui.press({ key: 'later' } as any)
  expect(await ui.find({ type: 'Button' })).toBeFalsy()
  await ui.unmount()
})

test('an idle chat is offered earlier', async ($, on) => {
  engine($, on, { tokens: 120000, isWarm: false })
  await start($)
  const ui = await band($)
  expect((await ui.find({ type: 'Text', text: /120k/ }))?.text).toBe('Carrying on reloads 120k tokens')
  await ui.unmount()
})

test('a last exchange too big to keep is carried by the note alone', async ($, on) => {
  const seen = engine($, on, { tokens: 210000, messages: [text('user', 'do it'), text('assistant', 'y'.repeat(90000))] })
  await start($)
  const ui = await band($)
  await ui.press({ key: 'fresh' } as any)
  expect(seen.handed).toBe('NOTE')
  expect(seen.argv[seen.argv.length - 1]).toBe('0')
  await ui.unmount()
})

const ENGINE = { sections: [{ id: 'intro', text: 'engine', scope: 'shared' }] }
const compose = async ($: any, tools: string[]) => (await $.prompt.compose({ model: 'claude-opus-5-6', promptModel: 'claude-opus-5-6', surfaces: ['desktop'], tools, outputStyle: null, traits: [] })).sections.map((one: any) => one.id).join('|')

test('the pick rule is there only when helpers or sessions can be started', async ($, on) => {
  engine($, on, { tokens: 1000 })
  on('prompt.compose', () => ENGINE)
  expect(await compose($, ['Read', 'Agent'])).toBe('intro|model-pilot-button:auto-pick')
  expect(await compose($, ['mcp__ccd_session__start_session'])).toBe('intro|model-pilot-button:auto-pick')
  expect(await compose($, ['Read', 'Edit'])).toBe('intro')
})

test('auto-pick can be turned off and on', async ($, on) => {
  engine($, on, { tokens: 1000 })
  on('prompt.compose', () => ENGINE)
  const say = async (args: string) => (await ($ as any).command.run({ command: 'auto-pick', args })).text
  expect(await say('off')).toBe('Auto-pick is off. This counts from your next new chat.')
  expect(await compose($, ['Agent'])).toBe('intro')
  expect(await say('')).toBe('Auto-pick is off. Type "/auto-pick on" to change it.')
  expect(await say('on')).toMatch(/is on/)
  expect(await compose($, ['Agent'])).toBe('intro|model-pilot-button:auto-pick')
})

test('a helper on another model says so on its row, and is never changed', async ($, on) => {
  engine($, on, { tokens: 1000 })
  const notes: string[] = []
  const models: any[] = []
  on('ui.notice', (_: any, e: any) => { notes.push(e.text); return { value: undefined } })
  on('agent.spawn', (_: any, e: any) => { models.push(e.model); return { model: e.model ?? e.parentModel, agentId: 'a1' } })
  const spawn = (model?: string, fork = false) => ($ as any).agent.spawn({ tool_use_id: 't1', prompt: 'x', description: 'x', subagentType: 'general-purpose', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-6', background: false, fork, ...(model ? { model } : {}) })
  await spawn('haiku')
  await spawn('opus')
  await spawn()
  await spawn('haiku', true)
  expect(notes.join('|')).toBe('Runs on haiku. This chat runs on claude-opus-5-6.')
  expect(models.join('|')).toBe('haiku|opus||haiku')
})
