import { describe, expect, it } from 'vitest'
import { recentTurns } from './chat-history.ts'

const turns = (count: number) => Array.from({ length: count }, (_, i) => ({ role: i % 2 ? 'assistant' as const : 'user' as const, content: `pesan ${i}` }))

describe('chat history sent to the API', () => {
  it('keeps a long conversation within the API limit, starting with the user', () => {
    const sent = recentTurns([...turns(40), { role: 'user', content: 'pesan baru' }])
    expect(sent.length).toBeLessThanOrEqual(20)
    expect(sent[0]?.role).toBe('user')
    expect(sent.at(-1)).toEqual({ role: 'user', content: 'pesan baru' })
  })

  it('cuts a very long reply to 8000 characters', () => {
    const sent = recentTurns([{ role: 'user', content: 'tulis panjang' }, { role: 'assistant', content: 'x'.repeat(9000) }, { role: 'user', content: 'lagi' }])
    expect(sent[1]?.content).toHaveLength(8000)
  })

  it('sends a short conversation unchanged', () => {
    expect(recentTurns(turns(3))).toEqual(turns(3))
  })
})
