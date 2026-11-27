import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'teacher',
  component: 'Pane',
  requestId: 'teacher',
  props: {
    title: 'Teacher',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

test('the panel draws the HUD, skills, quests and achievements on every surface', async ($, on) => {
  on('command.register', () => ({ value: { command: 'teacher' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /ACHIEVEMENTS/ }))?.text).toBe('ACHIEVEMENTS · 0/8')
    expect((await ui.find({ type: 'Text', text: /Use a skill/ }))?.text).toBe('Use a skill to earn your first XP.')
    await ui.unmount()
  }
})

test('the pixel drawings stay well under the size limit', async ($, on) => {
  on('command.register', () => ({ value: { command: 'teacher' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const svgs = await ui.findAll({ type: 'Svg' })
  expect(svgs.length).toBe(2)
  for (const svg of svgs) {
    const source = String((svg.props as { source: string }).source)
    expect(source.length).toBeLessThan(131072)
  }
  await ui.unmount()
})
