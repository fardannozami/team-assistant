import { describe, expect, it } from 'vitest'
import { connectionOf, contentChips, EMPTY_FILTERS, filterCount, filterVideos, isFiltering, matchesQuery, postable } from './content-model.ts'
import type { Video, VideoSettings } from './video-model.ts'

const NO_POSTS = { instagramStatus: null, instagramPermalink: null, instagramError: null, instagramPostedAt: null, facebookStatus: null, facebookPermalink: null, facebookError: null, facebookPostedAt: null, wordpressStatus: null, wordpressPermalink: null, wordpressError: null, wordpressPostedAt: null }
const video = (fields: Partial<Video> & Pick<Video, 'id' | 'kind' | 'status'>): Video => ({ topic: 'Topik', durationSec: 0, notes: null, voiceover: true, title: null, caption: null, body: null, hashtags: null, error: null, fileBytes: null, createdAt: '', startedAt: null, finishedAt: null, createdBy: null, ...NO_POSTS, ...fields })
const account = { connected: true, account: 'x', hint: '1234', autoPost: false, available: true }
const SETTINGS: VideoSettings = {
  voiceProvider: 'edge', voiceGender: 'female',
  keys: { gemini: { configured: false, hint: null }, google: { configured: false, hint: null }, elevenlabs: { configured: false, hint: null }, heygen: { configured: false, hint: null } },
  instagram: { ...account, available: false }, facebook: { ...account, connected: false }, wordpress: { ...account, url: null, username: null, postStatus: 'draft' },
  updatedAt: null, updatedBy: null,
}

describe('content-model', () => {
  const blog = video({ id: 'a', kind: 'blog', status: 'done', title: 'Panduan QRIS', wordpressStatus: 'failed' })
  const post = video({ id: 'b', kind: 'post', status: 'running', caption: 'Diskon akhir TAHUN' })
  const reel = video({ id: 'c', kind: 'reel', status: 'failed', topic: 'Foto produk', instagramStatus: 'published' })

  it('searches topic, title and caption, case-insensitively', () => {
    expect(matchesQuery(blog, 'qris')).toBe(true)
    expect(matchesQuery(post, 'akhir tahun')).toBe(true)
    expect(matchesQuery(reel, 'FOTO')).toBe(true)
    expect(matchesQuery(reel, 'qris')).toBe(false)
    expect(matchesQuery(reel, '   ')).toBe(true)
  })

  it('ANDs dimensions and ORs values; platform means a post status exists there', () => {
    const all = [blog, post, reel]
    expect(filterVideos(all, { ...EMPTY_FILTERS, kinds: ['blog', 'reel'] }).map((item) => item.id)).toEqual(['a', 'c'])
    expect(filterVideos(all, { ...EMPTY_FILTERS, statuses: ['running'] }).map((item) => item.id)).toEqual(['b'])
    expect(filterVideos(all, { ...EMPTY_FILTERS, platforms: ['wordpress', 'instagram'] }).map((item) => item.id)).toEqual(['a', 'c'])
    expect(filterVideos(all, { ...EMPTY_FILTERS, platforms: ['facebook'] })).toEqual([])
    expect(filterVideos(all, { ...EMPTY_FILTERS, kinds: ['blog'], statuses: ['failed'] })).toEqual([])
  })

  it('counts filters and names one chip per value in Indonesian', () => {
    const filters = { query: ' qris ', kinds: ['post' as const], statuses: ['queued' as const, 'running' as const], platforms: ['facebook' as const] }
    expect(filterCount(filters)).toBe(4)
    expect(isFiltering({ ...EMPTY_FILTERS, query: 'x' })).toBe(true)
    expect(isFiltering(EMPTY_FILTERS)).toBe(false)
    const chips = contentChips(filters)
    expect(chips.map((chip) => chip.label)).toEqual(['Kata kunci "qris"', 'Jenis Post sosmed', 'Status Antrean', 'Status Diproses', 'Platform Facebook'])
    expect(chips[2]!.next.statuses).toEqual(['running'])
  })

  it('offers posting only where an account is connected (and Instagram can be reached)', () => {
    expect(postable(undefined)).toEqual({ instagram: false, facebook: false, wordpress: false })
    expect(postable(SETTINGS)).toEqual({ instagram: false, facebook: false, wordpress: true })
    expect(connectionOf(SETTINGS, 'instagram')).toEqual({ label: 'Terhubung · terbatas', tone: 'warning' })
    expect(connectionOf(SETTINGS, 'facebook')).toEqual({ label: 'Belum terhubung', tone: 'neutral' })
    expect(connectionOf(SETTINGS, 'wordpress')).toEqual({ label: 'Terhubung', tone: 'success' })
  })
})
