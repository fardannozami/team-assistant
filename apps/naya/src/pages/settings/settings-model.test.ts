import { describe, expect, it } from 'vitest'
import type { Me, NayaAgent, Permissions } from '../../access.ts'
import { ACTIONS, agentBadges, allowedText, capabilities, chatAgents, leadLabel, roleBadge, THEME_OPTIONS, VIEWS } from './settings-model.ts'

// The access matrix of mock/world.ts (§3.5): staff = Owner/Admin/PM, admin = Owner/Admin.
const perms = (role: 'Owner' | 'Admin' | 'PM' | 'Employee', chat: string[] = []): Permissions => {
  const staff = role !== 'Employee'
  const admin = role === 'Owner' || role === 'Admin'
  return { instruct: staff, review: staff, comment: true, manageAgents: admin, chat, see: { allTasks: staff, agents: staff, calendar: staff, usage: staff, videos: admin, jobs: staff, ideas: staff, brands: staff } }
}
const agent = (profile: string, displayName: string, over: Partial<NayaAgent> = {}): NayaAgent => ({ profile, displayName, description: null, chatRoles: [], isLead: false, hasKey: true, ...over })

describe('capabilities', () => {
  it('splits into Aksi (with manageAgents) and Akses Halaman', () => {
    expect(ACTIONS.map(([key]) => key)).toEqual(['instruct', 'review', 'comment', 'manageAgents'])
    expect(VIEWS.map(([key]) => key)).toEqual(['allTasks', 'agents', 'calendar', 'usage', 'videos', 'jobs', 'ideas', 'brands'])
    expect(ACTIONS.find(([key]) => key === 'manageAgents')?.[1]).toBe('Mengelola agent AI di daily')
  })

  it('names Kalender and Pemakaian as part of Kantor, not pages (G-19)', () => {
    const labels = VIEWS.map(([, label]) => label)
    expect(labels).toContain('Melihat Kalender di Kantor')
    expect(labels).toContain('Melihat Pemakaian di Kantor')
    expect(labels.join(' ')).not.toMatch(/Membuka (Kalender|Pemakaian)/)
  })

  it.each([
    ['Owner', 4, 8],
    ['Admin', 4, 8],
    ['PM', 3, 7],
    ['Employee', 1, 0],
  ] as const)('%s: %i actions and %i pages allowed', (role, actions, views) => {
    const result = capabilities(perms(role))
    expect(result.actions.filter((item) => item.allowed)).toHaveLength(actions)
    expect(result.views.filter((item) => item.allowed)).toHaveLength(views)
    expect(result.actions).toHaveLength(4)
    expect(result.views).toHaveLength(8)
  })

  it('PM may not manage agents nor make content; Employee may only comment', () => {
    const pm = capabilities(perms('PM'))
    expect(pm.actions.find((item) => item.key === 'manageAgents')?.allowed).toBe(false)
    expect(pm.views.find((item) => item.key === 'videos')?.allowed).toBe(false)
    const employee = capabilities(perms('Employee'))
    expect(employee.actions.filter((item) => item.allowed).map((item) => item.key)).toEqual(['comment'])
  })

  it('reads allowed and not allowed as text, not colour alone', () => {
    expect(allowedText(true)).toBe('Diizinkan')
    expect(allowedText(false)).toBe('Tidak diizinkan')
  })
})

describe('roleBadge and leadLabel', () => {
  it('gives each daily role its own tone and falls back to Tanpa peran', () => {
    expect(roleBadge('Owner')).toEqual({ label: 'Owner', tone: 'success' })
    expect(roleBadge('Admin')).toEqual({ label: 'Admin', tone: 'info' })
    expect(roleBadge('PM')).toEqual({ label: 'PM', tone: 'warning' })
    expect(roleBadge('Employee')).toEqual({ label: 'Employee', tone: 'neutral' })
    expect(roleBadge('Auditor')).toEqual({ label: 'Auditor', tone: 'neutral' })
    expect(roleBadge(null)).toEqual({ label: 'Tanpa peran', tone: 'neutral' })
    expect(roleBadge('  ')).toEqual({ label: 'Tanpa peran', tone: 'neutral' })
  })

  it('labels the team a person leads', () => {
    expect(leadLabel('design')).toBe('Lead desain')
    expect(leadLabel('development')).toBe('Lead pengembangan')
    expect(leadLabel(null)).toBeNull()
    expect(leadLabel(undefined)).toBeNull()
  })
})

describe('chatAgents', () => {
  const agents = [agent('naya', 'Naya'), agent('default', 'Asisten Umum'), agent('blank', '  ')]
  it('maps profile ids to display names, keeping the order of me.can.chat', () => {
    const me = { can: perms('Owner', ['default', 'naya']), agents } satisfies Pick<Me, 'can' | 'agents'>
    expect(chatAgents(me)).toEqual([{ profile: 'default', name: 'Asisten Umum' }, { profile: 'naya', name: 'Naya' }])
  })
  it('falls back to the profile id when the agent is unknown or has no name', () => {
    expect(chatAgents({ can: perms('Owner', ['ghost', 'blank']), agents }).map((item) => item.name)).toEqual(['ghost', 'blank'])
  })
  it('is empty when there is no one to chat with', () => {
    expect(chatAgents({ can: perms('Employee'), agents: [] })).toEqual([])
  })
})

describe('agentBadges and theme options', () => {
  it('marks the lead and a missing key (kunci API, not API key)', () => {
    expect(agentBadges({ isLead: true, hasKey: true })).toEqual([{ label: 'Lead', tone: 'info' }])
    expect(agentBadges({ isLead: false, hasKey: false })).toEqual([{ label: 'Kunci API belum diisi', tone: 'warning' }])
    expect(agentBadges({ isLead: true, hasKey: false }).map((badge) => badge.label)).toEqual(['Lead', 'Kunci API belum diisi'])
    expect(agentBadges({ isLead: false, hasKey: true })).toEqual([])
  })
  it('offers only Terang and Gelap (no "follow the system", G-15)', () => {
    expect(THEME_OPTIONS).toEqual([{ value: 'light', label: 'Terang' }, { value: 'dark', label: 'Gelap' }])
  })
})
