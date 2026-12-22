// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { URL } from 'node:url'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUTH_ERRORS } from './access.ts'
import { googleLoginUrl } from './api.ts'
import { App } from './App.tsx'
import { LoginScreen, SessionCheck } from './LockScreen.tsx'

const testEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
testEnvironment.IS_REACT_ACT_ENVIRONMENT = true

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

let root: Root | undefined
let host: HTMLElement
beforeEach(() => {
  window.localStorage.clear()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  if (root) act(() => root!.unmount())
  root = undefined
  vi.unstubAllGlobals()
  document.body.replaceChildren()
  window.location.hash = ''
  delete document.documentElement.dataset.theme
})

describe('LoginScreen', () => {
  it('shows the NAYA logo at the top of the card', () => {
    const markup = renderToStaticMarkup(<LoginScreen/>)
    expect(markup).toMatch(/<img class="ny-login-logo" src="[^"]*NAYA-logo[^"]*\.webp" alt="Naya · Digdaya AI Studio" width="160" height="160" decoding="async"\/>/)
    expect(markup.indexOf('ny-login-logo')).toBeLessThan(markup.indexOf('<h1'))
    expect(markup).toContain('<h1 id="login-title" class="ny-login-title">Masuk ke Naya</h1>')
    expect(markup).not.toContain('digdaya-logo')
  })

  it('keeps "Masuk dengan Google" pointing at the same OAuth address, as the primary button', () => {
    const markup = renderToStaticMarkup(<LoginScreen/>)
    expect(markup).toContain(`<a class="ny-btn ny-btn--primary ny-login-cta" href="${googleLoginUrl()}"><svg`)
    expect(markup).toMatch(/<\/svg>Masuk dengan Google<\/a>/)
    expect(googleLoginUrl()).toMatch(/\/auth\/google\?app=naya$/)
  })

  it('still names the other ways in: the Naya link on daily and the WhatsApp bot', () => {
    const markup = renderToStaticMarkup(<LoginScreen/>)
    expect(markup).toContain('Klik <b>Naya</b> di sana')
    expect(markup).toContain('<kbd class="ny-kbd">NAYA</kbd> ke bot WhatsApp daily')
  })

  it('explains a sign-in error from the address as an alert, with an icon', () => {
    const markup = renderToStaticMarkup(<LoginScreen error="not_registered"/>)
    expect(markup).toMatch(/<p class="ny-login-error" role="alert"><svg[^>]*>.*<\/svg><span>/)
    expect(markup).toContain(escapeHtml(AUTH_ERRORS.not_registered!))
    expect(renderToStaticMarkup(<LoginScreen error="something_new"/>)).toContain('Masuk gagal. Coba lagi.')
    expect(renderToStaticMarkup(<LoginScreen/>)).not.toContain('role="alert"')
  })

  it('uses lucide icons, not Unicode glyphs', () => {
    const markup = renderToStaticMarkup(<LoginScreen error="cancelled"/>)
    expect(markup).not.toMatch(/[↗☀☾✓✕⚠●]/u)
    expect(markup.match(/<svg/g)?.length).toBe(5) // error, Google, daily, WhatsApp, footer
  })

  it('is light only: it pins the light tokens on its own root and leaves the stored theme alone', async () => {
    window.localStorage.setItem('naya.theme', 'dark')
    document.documentElement.dataset.theme = 'dark'
    const before = JSON.stringify({ ...window.localStorage })
    await act(async () => { root!.render(<LoginScreen/>) })
    const page = host.querySelector('main')!
    expect(page.classList.contains('ny-login')).toBe(true)
    expect(page.classList.contains('ny-theme-light')).toBe(true)
    // No theme toggle, and nothing written to <html> or to storage.
    expect(host.querySelector('[data-ny-theme-toggle]')).toBeNull()
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(window.localStorage.getItem('naya.theme')).toBe('dark')
    expect(JSON.stringify({ ...window.localStorage })).toBe(before)
    expect(document.title).toBe('Masuk · Naya')
  })
})

describe('light scope in CSS', () => {
  const tokens = read('./styles/ny-tokens.css')
  const darkAt = tokens.indexOf(':root[data-theme="dark"]')
  const light = tokens.slice(0, darkAt)
  const dark = tokens.slice(darkAt, tokens.indexOf('}', darkAt))
  const names = (block: string) => new Set([...block.matchAll(/(--ny-[\w-]+)\s*:/g)].map((match) => match[1]!))

  it('declares the light tokens on .ny-theme-light as well as :root', () => {
    expect(light).toMatch(/:root,\s*\.ny-theme-light\s*\{/)
    expect(dark).not.toContain('.ny-theme-light')
  })

  it('has a light value for every token the dark theme changes, so nothing dark leaks into the scope', () => {
    const lightNames = names(light)
    expect(names(dark).size).toBeGreaterThan(30)
    expect([...names(dark)].filter((name) => !lightNames.has(name))).toEqual([])
  })

  it('styles the sign-in page with tokens only, in the light colour scheme', () => {
    const css = read('./styles/ny-login.css')
    expect(css).toMatch(/\.ny-login \{[^}]*color-scheme: light;/)
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    expect(css).not.toMatch(/\brgba?\(\s*\d/)
  })
})

describe('SessionCheck', () => {
  it('shows the NAYA icon and a busy status, following the stored theme', () => {
    const markup = renderToStaticMarkup(<SessionCheck/>)
    expect(markup).toContain('<main class="ny-boot" aria-busy="true">')
    expect(markup).toContain('role="status"')
    expect(markup).toMatch(/src="[^"]*NAYA-icon[^"]*\.webp" alt="Naya"/)
    expect(markup).toContain('Memeriksa sesi…')
    expect(markup).not.toContain('ny-theme-light')
  })
})

describe('sign-in flow in App', () => {
  it('checks the session, then shows the sign-in page with the error from the address', async () => {
    window.localStorage.setItem('naya.theme', 'dark')
    document.documentElement.dataset.theme = 'dark'
    window.location.hash = '#auth_error=not_registered'
    let answer: (response: Response) => void = () => {}
    const fetch = vi.fn((url: string) => new Promise<Response>((resolve) => { if (/\/naya\/me$/.test(url)) answer = resolve }))
    vi.stubGlobal('fetch', fetch)

    await act(async () => { root!.render(<App/>) })
    expect(host.querySelector('main.ny-boot[aria-busy="true"]')).not.toBeNull()
    expect(host.querySelector('.ny-login')).toBeNull()

    await act(async () => { answer(new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 })) })
    const page = host.querySelector('main.ny-login.ny-theme-light')
    expect(page).not.toBeNull()
    expect(page!.querySelector('[role="alert"]')?.textContent).toBe(AUTH_ERRORS.not_registered)
    expect(page!.querySelector('a.ny-login-cta')?.getAttribute('href')).toBe(googleLoginUrl())
    expect(window.location.hash).toBe('')
    // The person's dark choice is still there for after sign-in.
    expect(window.localStorage.getItem('naya.theme')).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
  })
})
