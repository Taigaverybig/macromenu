/**
 * Shared date-separator logic for chat threads (GroupChat, MessageThread) —
 * WhatsApp-style: a centered "Today" / "Yesterday" / full-date pill inserted
 * whenever consecutive messages cross a local calendar-day boundary.
 */
function dayKey(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

export function isSameLocalDay(a: string, b: string): boolean {
  return dayKey(a) === dayKey(b)
}

export function formatDateSeparator(iso: string): string {
  const d = new Date(iso)
  const date = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const diffDays = Math.round((today.getTime() - date.getTime()) / 86_400_000)

  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  return d.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })
}
