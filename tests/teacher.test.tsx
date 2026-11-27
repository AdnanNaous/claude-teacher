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

test('desktop draws five pixel panels, each under the size limit', async ($, on) => {
  on('command.register', () => ({ value: { command: 'teacher' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const svgs = await ui.findAll({ type: 'Svg' })
  expect(svgs.length).toBe(5)
  for (const svg of svgs) {
    expect(String((svg.props as { source: string }).source).length).toBeLessThan(131072)
  }
  await ui.unmount()
})

test('the terminal and editor get a text version', async ($, on) => {
  on('command.register', () => ({ value: { command: 'teacher' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const surface of ['terminal', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /QUESTS/ }))?.text).toBe('QUESTS')
    await ui.unmount()
  }
})
