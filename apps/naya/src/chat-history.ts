export interface Message { role: 'user' | 'assistant'; content: string }

/** What one request carries: the API takes at most 40 messages of 8000 characters and reads the last 20. */
const MAX_SENT = 20
const MAX_CHARS = 8000

/** The latest turns, each cut to the API's limit, starting with one of the user's. */
export function recentTurns(history: Message[]): Message[] {
  const recent = history.slice(-MAX_SENT).map((message) => ({ ...message, content: message.content.slice(0, MAX_CHARS) }))
  return recent[0]?.role === 'assistant' ? recent.slice(1) : recent
}
