export type RecentLesson = { label: string; icon: string; topic: string | null }

declare module 'claude-code' {
  interface PluginState {
    teacher: { recent: Shaped<RecentLesson[]> }
  }
}
