import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { RecentLesson } from '../types'

const PANE = 'teacher'
const TITLE = 'Teacher'

// The last few lessons, kept for the session (survives reloads).
const recent = atom({ plugin: 'teacher', key: 'recent' } as const, [], {
  shape: 'recent-1',
})

type Lesson = {
  label: string
  icon: string
  ask: (topic: string | undefined) => string
}
type Section = { title: string; icon: string; color: string; tint: string; lessons: Lesson[] }

const about = (topic: string | undefined) =>
  topic ? `"${topic}"` : 'the topic we have been studying in this conversation'

const SECTIONS: Section[] = [
  {
    title: 'Learn',
    icon: '📘',
    color: '#4f8df7',
    tint: '#4f8df722',
    lessons: [
      {
        label: 'Explain simply',
        icon: '💡',
        ask: t => `Act as my teacher. Explain ${about(t)} in simple words, as if I'm new to it. Use a short analogy, then end with one quick question to check I understood.`,
      },
      {
        label: 'Step by step',
        icon: '🪜',
        ask: t => `Act as my teacher. Teach me ${about(t)} step by step. Give one small step at a time and wait for me to say "next" before continuing.`,
      },
      {
        label: 'Give examples',
        icon: '🧩',
        ask: t => `Act as my teacher. Give me 3 clear, concrete examples of ${about(t)}, from easy to harder, with a one-line explanation for each.`,
      },
    ],
  },
  {
    title: 'Practice',
    icon: '🧠',
    color: '#a66cf2',
    tint: '#a66cf222',
    lessons: [
      {
        label: 'Quiz me',
        icon: '🎯',
        ask: t => `Act as my teacher. Quiz me on ${about(t)}. Ask ONE question at a time (mix multiple choice and short answer), wait for my answer, tell me if I'm right and why, then ask the next. Keep score and stop after 5 questions with a summary of what to review.`,
      },
      {
        label: 'Flashcards',
        icon: '🃏',
        ask: t => `Act as my teacher. Make 8 flashcards for ${about(t)} as a table with columns Front and Back. Keep each card short and focused on one fact or idea.`,
      },
      {
        label: 'Check my understanding',
        icon: '✅',
        ask: t => `Act as my teacher. Ask me to explain ${about(t)} in my own words. After I answer, point out what I got right, what is missing or wrong, and how to fix it.`,
      },
    ],
  },
  {
    title: 'Review',
    icon: '📝',
    color: '#2fb383',
    tint: '#2fb38322',
    lessons: [
      {
        label: 'Common mistakes',
        icon: '⚠️',
        ask: t => `Act as my teacher. What are the most common mistakes and misconceptions students have about ${about(t)}? For each, show the wrong idea and the correct one.`,
      },
      {
        label: 'Summarize',
        icon: '📄',
        ask: t => `Act as my teacher. Summarize ${about(t)} as a short cheat sheet: the key ideas, important terms and anything worth memorizing.`,
      },
      {
        label: 'Next lesson',
        icon: '🚀',
        ask: t => `Act as my teacher. Based on ${about(t)}, what should I learn next? Suggest the next lesson and start teaching it briefly.`,
      },
    ],
  },
]

// A small animated chalkboard banner. Pure vector, slow motion.
const BANNER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 96" preserveAspectRatio="xMidYMid meet">
<style>
.chalk { stroke-dasharray: 220; stroke-dashoffset: 220; animation: draw 3s ease-out forwards; }
.star { animation: twinkle 3.2s ease-in-out infinite; transform-origin: center; transform-box: fill-box; }
.s2 { animation-delay: 1.1s; }
.s3 { animation-delay: 2.2s; }
.cap { animation: bob 4s ease-in-out infinite; transform-box: fill-box; }
@keyframes draw { to { stroke-dashoffset: 0; } }
@keyframes twinkle { 0%, 100% { opacity: 0.35; transform: scale(0.8); } 50% { opacity: 1; transform: scale(1.15); } }
@keyframes bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }
</style>
<defs>
<linearGradient id="board" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#1f4d3f"/>
<stop offset="1" stop-color="#173a30"/>
</linearGradient>
</defs>
<rect x="2" y="2" width="316" height="92" rx="12" fill="#8a5a33"/>
<rect x="8" y="8" width="304" height="80" rx="8" fill="url(#board)"/>
<g class="cap">
<path d="M40 40 L62 30 L84 40 L62 50 Z" fill="#f4f1e8"/>
<path d="M50 44 L50 54 Q62 61 74 54 L74 44 L62 50 Z" fill="#e3ddcc"/>
<path d="M84 40 L84 54" stroke="#f2c14e" stroke-width="2" stroke-linecap="round"/>
<circle cx="84" cy="56" r="2.6" fill="#f2c14e"/>
</g>
<text x="104" y="50" font-family="Comic Sans MS, Segoe Print, cursive" font-size="26" fill="#f4f1e8">Teacher</text>
<path class="chalk" d="M106 60 Q160 68 222 58" fill="none" stroke="#f2c14e" stroke-width="2.5" stroke-linecap="round"/>
<text x="106" y="76" font-family="Segoe UI, sans-serif" font-size="10" fill="#cfe3da">learn, practice, review</text>
<path class="star" d="M262 26 l3 7 7 1 -5 5 1 7 -6 -3 -6 3 1 -7 -5 -5 7 -1 z" fill="#f2c14e"/>
<path class="star s2" d="M290 50 l2 4 4 1 -3 3 1 4 -4 -2 -4 2 1 -4 -3 -3 4 -1 z" fill="#f4f1e8"/>
<path class="star s3" d="M250 64 l2 4 4 1 -3 3 1 4 -4 -2 -4 2 1 -4 -3 -3 4 -1 z" fill="#9fd8c3"/>
<rect x="232" y="82" width="26" height="4" rx="2" fill="#f4f1e8" opacity="0.8"/>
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

  // Always-visible row above the message box: open the panel, or a quick lesson.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }
    const { Box, Button } = $.ui.resolve(e)
    const quick = [SECTIONS[0]!.lessons[0]!, SECTIONS[1]!.lessons[0]!, SECTIONS[2]!.lessons[1]!]

    return (
      <Box flexDirection="row" gap={1}>
        <Button key="open" variant="primary" onPress={() => openPane($)}>
          🎓 Teacher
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
    const isWidget = e.props.placement === 'widget'

    const teach = (lesson: Lesson) => teachWith($, lesson)

    // Small minimized form: just the three most-used buttons.
    if (isWidget) {
      const quick = [SECTIONS[0]!.lessons[0]!, SECTIONS[1]!.lessons[0]!, SECTIONS[2]!.lessons[1]!]
      return (
        <Box flexDirection="column" gap={1}>
          <Text weight="bold">🎓 Teacher</Text>
          {quick.map(lesson => (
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
          <Svg source={BANNER} alt="Teacher: a chalkboard with a graduation cap and twinkling stars" />
        ) : (
          <Text weight="bold" size="title">🎓 Teacher</Text>
        )}

        <Box borderStyle="round" borderColor="#f2c14e" paddingX={1} backgroundColor="#f2c14e1a">
          <Text size="footnote">
            ✏️ Type a topic in the message box (optional), then tap a card. Nothing typed? I'll use what you're studying now.
          </Text>
        </Box>

        {SECTIONS.map(section => (
          <Box
            key={section.title}
            flexDirection="column"
            borderStyle="round"
            borderColor={section.color}
            backgroundColor={section.tint}
            paddingX={1}
            paddingY={1}
            gap={1}
          >
            <Text weight="bold" color={section.color}>
              {section.icon} {section.title.toUpperCase()}
            </Text>
            <Box flexDirection="row" flexWrap="wrap" gap={1}>
              {section.lessons.map((lesson, i) => (
                <Button
                  key={lesson.label}
                  variant={section.title === 'Learn' && i === 0 ? 'primary' : 'secondary'}
                  onPress={() => teach(lesson)}
                >
                  {lesson.icon} {lesson.label}
                </Button>
              ))}
            </Box>
          </Box>
        ))}

        <Box flexDirection="column" borderStyle="round" borderColor="#8a8f98" paddingX={1}>
          <Text weight="semibold">🕘 Recent</Text>
          {history.length === 0 ? (
            <Text dimColor size="footnote">No lessons yet. Pick a card above to start!</Text>
          ) : (
            history.map((item: RecentLesson, i: number) => (
              <Text key={String(i)} size="footnote" wrap="truncate-end">
                {item.icon} {item.label}
                <Text dimColor>{item.topic ? ` · ${item.topic}` : ' · current topic'}</Text>
              </Text>
            ))
          )}
        </Box>
      </Box>
    )
  })
}
