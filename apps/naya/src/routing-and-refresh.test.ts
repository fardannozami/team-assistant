import { describe, expect, it } from 'vitest'
import { orderedStatuses } from './format.ts'
import { mergeRefresh } from './request-state.ts'
import { canOpen, cardFromHash, ideaFromHash, navigation, pageFromHash, pageSlug } from './routes.ts'

describe('hash routing', () => {
  it('round-trips every page and falls back to the Office home', () => {
    for (const page of navigation) expect(pageFromHash(`#/${pageSlug(page)}`)).toBe(page)
    expect(pageFromHash('#/task-board')).toBe('Task Board')
    expect(pageFromHash('#dashboard')).toBe('Office')
    expect(pageFromHash('')).toBe('Office')
    expect(pageFromHash('#/nope')).toBe('Office')
    expect(pageFromHash('#/usage')).toBe('Office')
    expect(pageFromHash('#/calendar')).toBe('Office')
    expect(pageFromHash('#/video')).toBe('Content')
    expect(navigation).toEqual(['Office', 'My Tasks', 'Task Board', 'Agents', 'Content', 'Jobs', 'Radar', 'Ideas', 'Brands', 'Settings'])
    expect(pageFromHash('#/brands')).toBe('Brands')
    expect(pageFromHash('#/jobs')).toBe('Jobs')
    expect(pageFromHash('#/radar')).toBe('Radar')
    expect(pageFromHash('#/ideas')).toBe('Ideas')
    expect(pageSlug('Radar')).toBe('radar')
    // Sign-in data in the address is not a page.
    expect(pageFromHash('#token=abc')).toBe('Office')
  })

  it('opens the card a WhatsApp link names', () => {
    expect(pageFromHash('#/my-tasks/default/t_9')).toBe('My Tasks')
    expect(cardFromHash('#/my-tasks/default/t_9')).toEqual({ board: 'default', id: 't_9' })
    expect(cardFromHash('#/my-tasks')).toBeNull()
    const id = '3f0c1a52-9f0e-4d0a-8a53-1f2e3d4c5b6a'
    expect(pageFromHash(`#/ideas/${id}`)).toBe('Ideas')
    expect(ideaFromHash(`#/ideas/${id}`)).toBe(id)
    expect(ideaFromHash('#/ideas')).toBeUndefined()
  })
})

describe('pages by role', () => {
  it('hides Agent, Konten, Job Analyzer, Job Radar, Cek Laku and Panduan Brand from those who may not see them', () => {
    const employee = { agents: false, videos: false, jobs: false, radar: false, ideas: false, brands: false }
    const all = { agents: true, videos: true, jobs: true, radar: true, ideas: true, brands: true }
    expect(navigation.filter((page) => canOpen(page, employee))).toEqual(['Office', 'My Tasks', 'Task Board', 'Settings'])
    expect(navigation.filter((page) => canOpen(page, { ...all, videos: false }))).toEqual(navigation.filter((page) => page !== 'Content'))
    expect(navigation.filter((page) => canOpen(page, { ...all, jobs: false }))).toEqual(navigation.filter((page) => page !== 'Jobs'))
    expect(navigation.filter((page) => canOpen(page, { ...all, radar: false }))).toEqual(navigation.filter((page) => page !== 'Radar'))
    expect(navigation.filter((page) => canOpen(page, { ...all, ideas: false }))).toEqual(navigation.filter((page) => page !== 'Ideas'))
    // An API older than the page sends no `radar`: Job Radar stays hidden.
    expect(canOpen('Radar', { agents: true, videos: true, jobs: true, brands: true })).toBe(false)
    expect(navigation.filter((page) => canOpen(page, { ...all, brands: false }))).toEqual(navigation.filter((page) => page !== 'Brands'))
    expect(navigation.filter((page) => canOpen(page, all))).toEqual(navigation)
    expect(canOpen('Agents', undefined)).toBe(false)
  })
})

describe('background refresh', () => {
  it('keeps the last good data (marked stale) when a refresh fails', () => {
    expect(mergeRefresh({ status: 'ready', data: 1 }, { status: 'failed' })).toEqual({ status: 'ready', data: 1, stale: true })
    expect(mergeRefresh<number>({ status: 'pending' }, { status: 'failed' })).toEqual({ status: 'failed' })
    expect(mergeRefresh({ status: 'ready', data: 1, stale: true }, { status: 'ready', data: 2 })).toEqual({ status: 'ready', data: 2 })
  })
})

describe('kanban column order', () => {
  it('follows the Hermes board order and appends unknown statuses', () => {
    expect(orderedStatuses(['done', 'custom', 'running', 'triage'])).toEqual(['triage', 'running', 'done', 'custom'])
    expect(orderedStatuses(['blocked'], true)).toEqual(['todo', 'ready', 'running', 'blocked', 'review', 'done'])
  })
})
