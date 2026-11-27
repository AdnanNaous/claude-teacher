import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { RecentLesson } from '../types'

const PANE = 'teacher'
const TITLE = 'Teacher'

// The last few lessons, kept for the session (survives reloads).
const recent = atom({ plugin: 'teacher', key: 'recent' } as const, [], {
  shape: 'recent-1',
})

// Monochrome glass: translucent grays read on both light and dark surfaces.
const GLASS = '#8080800f'
const GLASS_STRONG = '#8080801c'
const EDGE = '#80808040'
const EDGE_STRONG = '#80808073'

type Lesson = {
  label: string
  icon: string
  ask: (topic: string | undefined) => string
}
type Section = { code: string; title: string; lessons: Lesson[] }

const about = (topic: string | undefined) =>
  topic ? `"${topic}"` : 'the topic we have been studying in this conversation'

// Shared standard for every request: university-level, dense, no filler.
const RIGOR =
  'Teach at university level. Be rigorous and dense: no filler, no motivational talk, no emojis. Use precise definitions, correct terminology and formal notation where the field uses it. Prefer structure (numbered points, short sections) over prose. If something is uncertain or contested, say so.'

const SECTIONS: Section[] = [
  {
    code: '01',
    title: 'Learn',
    lessons: [
      {
        label: 'Core concept',
        icon: '◆',
        ask: t => `${RIGOR}\n\nTeach ${about(t)}: (1) a one-sentence definition, (2) the intuition in two or three lines, (3) the formal statement or model, (4) the key assumptions and where it breaks down. End with one probing question for me.`,
      },
      {
        label: 'Derive / prove',
        icon: '∴',
        ask: t => `${RIGOR}\n\nDerive or prove the central result of ${about(t)} from first principles. Number each step and justify it. Flag the step most students get wrong.`,
      },
      {
        label: 'Worked problems',
        icon: '∑',
        ask: t => `${RIGOR}\n\nSolve 3 problems on ${about(t)}, increasing from standard to exam-hard. For each: the problem, the approach in one line, the full solution, and the general technique it teaches.`,
      },
    ],
  },
  {
    code: '02',
    title: 'Practice',
    lessons: [
      {
        label: 'Exam mode',
        icon: '◉',
        ask: t => `${RIGOR}\n\nExamine me on ${about(t)} like a university exam. Ask ONE question at a time, mixing conceptual, computational and proof-style questions. Wait for my answer, grade it out of 10 with a model answer and the exact gap in mine, then ask the next. Stop after 5 with a total score and a ranked list of weak areas.`,
      },
      {
        label: 'Active recall',
        icon: '⟲',
        ask: t => `${RIGOR}\n\nMake 10 active-recall cards for ${about(t)} as a table: Prompt | Answer. Prompts must force retrieval (why, derive, compare, predict), not recognition. Order them for spaced repetition, foundations first.`,
      },
      {
        label: 'Feynman check',
        icon: '⌘',
        ask: t => `${RIGOR}\n\nAsk me to explain ${about(t)} as if teaching it. After I answer, audit it: what is correct, what is imprecise, what is missing, and the corrected version in at most 5 lines.`,
      },
    ],
  },
  {
    code: '03',
    title: 'Review',
    lessons: [
      {
        label: 'Misconceptions',
        icon: '≠',
        ask: t => `${RIGOR}\n\nList the most common misconceptions about ${about(t)} at university level. For each: the wrong belief, why it is tempting, and the precise correction.`,
      },
      {
        label: 'One-page brief',
        icon: '▤',
        ask: t => `${RIGOR}\n\nWrite a one-page exam brief for ${about(t)}: core definitions, key results and formulas, standard techniques, typical exam traps. Maximum density.`,
      },
      {
        label: 'Roadmap',
        icon: '→',
        ask: t => `${RIGOR}\n\nGiven ${about(t)}, lay out what to master next: prerequisites I should verify, the next 3 topics in order, and one canonical textbook or paper for each. Then start the first one briefly.`,
      },
    ],
  },
]

// Black glass banner: a slow light sweep over a dark pane, thin tracked type.
const BANNER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 72" preserveAspectRatio="xMidYMid meet">
<style>
.sweep { animation: sweep 7s ease-in-out infinite; }
.pulse { animation: pulse 3.5s ease-in-out infinite; }
@keyframes sweep { 0% { transform: translateX(-200px); } 60%, 100% { transform: translateX(420px); } }
@keyframes pulse { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }
</style>
<defs>
<linearGradient id="pane" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#1c1c1e"/>
<stop offset="1" stop-color="#0b0b0c"/>
</linearGradient>
<linearGradient id="shine" x1="0" y1="0" x2="1" y2="0">
<stop offset="0" stop-color="#ffffff" stop-opacity="0"/>
<stop offset="0.5" stop-color="#ffffff" stop-opacity="0.14"/>
<stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
</linearGradient>
<linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#ffffff" stop-opacity="0.55"/>
<stop offset="0.5" stop-color="#ffffff" stop-opacity="0.08"/>
<stop offset="1" stop-color="#ffffff" stop-opacity="0.3"/>
</linearGradient>
<clipPath id="clip"><rect x="1" y="1" width="318" height="70" rx="14"/></clipPath>
</defs>
<rect x="1" y="1" width="318" height="70" rx="14" fill="url(#pane)"/>
<g clip-path="url(#clip)">
<rect x="1" y="1" width="318" height="30" fill="#ffffff" opacity="0.04"/>
<rect class="sweep" x="0" y="-20" width="120" height="120" fill="url(#shine)" transform="skewX(-20)"/>
</g>
<rect x="1.5" y="1.5" width="317" height="69" rx="13.5" fill="none" stroke="url(#rim)" stroke-width="1"/>
<circle class="pulse" cx="24" cy="36" r="3" fill="#ffffff"/>
<text x="38" y="41" font-family="Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="15" font-weight="600" letter-spacing="6" fill="#f5f5f7">TEACHER</text>
<text x="200" y="33" font-family="Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="8" letter-spacing="2" fill="#a1a1a6">RIGOROUS</text>
<text x="200" y="45" font-family="Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="8" letter-spacing="2" fill="#6e6e73">UNIVERSITY LEVEL</text>
<line x1="186" y1="24" x2="186" y2="48" stroke="#ffffff" stroke-opacity="0.18"/>
</svg>`

const openPane = async ($: EngineInterface) => {
  const opened = await $.ui.open({ id: PANE, title: TITLE })
  if (!opened.isPlaced) {
    $.ui.log(`teacher: panel waiting: ${opened.reason}`)
  }
  return opened
}

// Use whatever is typed in the message box as the topic, then clear it and
// send the lesson request.
const teachWith = async ($: EngineInterface, lesson: Lesson) => {
  const { text } = await $.prompt.read()
  const topic = text.trim() || undefined
  if (topic) {
    await $.prompt.fill({ text: '', mode: 'replace' })
  }
  await update($, recent, list =>
    [{ label: lesson.label, icon: lesson.icon, topic: topic ?? null }, ...list].slice(0, 4),
  )
  await $.prompt.submit({ text: lesson.ask(topic), asUser: true })
}

const find = (label: string) =>
  SECTIONS.flatMap(s => s.lessons).find(l => l.label === label)!

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'teacher',
      description: 'Open the Teacher study panel',
    })
    void openPane($)

    return next(e)
  })

  // A surface (like the desktop app) attaching later: try to show the panel.
  on('session.attach', async ($, e, next) => {
    const result = await next(e)
    void openPane($)
    return result
  })

  on('command.run', { command: 'teacher' }, async $ => {
    const opened = await openPane($)

    return {
      text: opened.isPlaced
        ? 'Teacher panel opened.'
        : `Teacher panel is waiting to be placed: ${opened.reason}`,
    }
  })

  // Compact row above the message box.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }
    const { Box, Button } = $.ui.resolve(e)
    const quick = [find('Core concept'), find('Exam mode'), find('One-page brief')]

    return (
      <Box flexDirection="row" gap={1}>
        <Button key="open" variant="primary" onPress={() => openPane($)}>
          ◆ Teacher
        </Button>
        {quick.map(lesson => (
          <Button key={lesson.label} dimColor onPress={() => teachWith($, lesson)}>
            {lesson.icon} {lesson.label}
          </Button>
        ))}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const elements = $.ui.resolve(e)
    const { Box, Text, Button } = elements
    // Only some surfaces (desktop, mobile) can draw an SVG.
    const Svg = 'Svg' in elements ? elements.Svg : undefined
    const history = await read($, recent)
    const teach = (lesson: Lesson) => teachWith($, lesson)

    // Minimized form: three essentials.
    if (e.props.placement === 'widget') {
      return (
        <Box flexDirection="column" gap={1}>
          <Text weight="semibold">◆ TEACHER</Text>
          {[find('Core concept'), find('Exam mode'), find('One-page brief')].map(lesson => (
            <Button key={lesson.label} onPress={() => teach(lesson)}>
              {lesson.icon} {lesson.label}
            </Button>
          ))}
        </Box>
      )
    }

    return (
      <Box flexDirection="column" gap={1}>
        {Svg ? (
          <Svg source={BANNER} alt="Teacher: rigorous, university level" />
        ) : (
          <Text weight="semibold">◆ T E A C H E R</Text>
        )}

        <Text dimColor size="caption">
          TOPIC = text in the message box · empty = current subject
        </Text>

        {SECTIONS.map(section => (
          <Box
            key={section.title}
            flexDirection="column"
            borderStyle="round"
            borderColor={EDGE}
            backgroundColor={GLASS}
            paddingX={1}
            paddingY={1}
            gap={1}
          >
            <Text size="caption" weight="semibold" dimColor>
              {section.code} — {section.title.toUpperCase()}
            </Text>
            <Box flexDirection="row" flexWrap="wrap" gap={1}>
              {section.lessons.map((lesson, i) => (
                <Button
                  key={lesson.label}
                  variant={section.code === '01' && i === 0 ? 'primary' : 'secondary'}
                  onPress={() => teach(lesson)}
                >
                  {lesson.icon} {lesson.label}
                </Button>
              ))}
            </Box>
          </Box>
        ))}

        <Box
          flexDirection="column"
          borderStyle="round"
          borderColor={EDGE_STRONG}
          backgroundColor={GLASS_STRONG}
          paddingX={1}
        >
          <Text size="caption" weight="semibold" dimColor>
            LOG
          </Text>
          {history.length === 0 ? (
            <Text dimColor size="footnote">—</Text>
          ) : (
            history.map((item: RecentLesson, i: number) => (
              <Text key={String(i)} size="footnote" wrap="truncate-end">
                {item.icon} {item.label}
                <Text dimColor>{item.topic ? `  ${item.topic}` : '  current subject'}</Text>
              </Text>
            ))
          )}
        </Box>
      </Box>
    )
  })
}
