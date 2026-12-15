// Mock mode's entry (vite.mock.config.ts loads it before the app): answers every request to
// /__mock/* in the browser, signs the first visit in as Owner, and adds the MOCK review panel
// (role, theme, data scenario, frozen time).

import { PERSONAS, type PersonaKey } from './fixtures.ts'
import { handle } from './router.ts'
import { frozen, SCENARIO, SCENARIOS, setFrozen, setScenario, type Scenario } from './scenario.ts'

const TOKEN_KEY = 'naya_token'
const SEEN_KEY = 'naya_mock_seen'
const PREFIX = '/__mock/'

const realFetch = window.fetch.bind(window)
window.fetch = async (input: RequestInfo | URL, init: RequestInit = {}) => {
  const request = input instanceof Request ? input : null
  const url = new URL(request ? request.url : String(input), window.location.href)
  if (url.origin !== window.location.origin || !url.pathname.startsWith(PREFIX)) return realFetch(input, init)
  const signal = init.signal ?? request?.signal ?? null
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  const body = typeof init.body === 'string' ? init.body : request ? await request.clone().text() : null
  return handle({ method: (init.method ?? request?.method ?? 'GET').toUpperCase(), url, headers: new Headers(init.headers ?? request?.headers), body, signal })
}

const storage = {
  get: (key: string) => { try { return window.localStorage.getItem(key) } catch { return null } },
  set: (key: string, value: string | null) => {
    try { if (value === null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, value) } catch { /* private mode */ }
  },
}

// A sign-in hand-off (`#token=mock-pm`, from the sign-in page): the app stores it too; doing it
// here first lets the badge show the right person from the start.
const handed = /[#&]token=(mock-[a-z]+)/.exec(window.location.hash)?.[1]
if (handed) storage.set(TOKEN_KEY, handed)

// First visit: straight in as Owner. After "Keluar" the sign-in screen stays, as in the real app.
if (!storage.get(SEEN_KEY)) {
  storage.set(SEEN_KEY, '1')
  if (!storage.get(TOKEN_KEY) && !/[#&](token|login|auth_error)=/.test(window.location.hash)) storage.set(TOKEN_KEY, 'mock-owner')
}

function signInAs(key: PersonaKey | null) {
  storage.set(TOKEN_KEY, key ? `mock-${key}` : null)
  window.location.reload()
}

const signedIn = () => {
  const key = storage.get(TOKEN_KEY)?.replace(/^mock-/, '') ?? ''
  return key in PERSONAS ? { key: key as PersonaKey, persona: PERSONAS[key as PersonaKey] } : null
}

/* ---------- Review panel: role, theme, data scenario, frozen time ---------- */

type Theme = 'light' | 'dark'
const THEME_KEY = 'naya.theme'
const currentTheme = (): Theme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')

/** Uses the app's own toggle when it is on screen (keeps its state in step); otherwise sets it directly. */
function applyTheme(next: Theme) {
  if (currentTheme() === next) return
  const toggle = document.querySelector<HTMLButtonElement>('[data-ny-theme-toggle]')
  if (toggle) { toggle.click(); return }
  storage.set(THEME_KEY, next)
  document.documentElement.dataset.theme = next
}

// Mock-only styling (not part of the app's design tokens). Top centre in the bar's empty middle on
// wide screens; bottom-left on phones so it never covers the bar's buttons.
const PANEL_CSS = `
#naya-mock { position: fixed; top: 10px; left: 50%; transform: translateX(-50%); z-index: 2147483000; font: 500 12px/1.35 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #1b1b1b; }
#naya-mock .nm-pill { background: #f5b700; border: 0; border-radius: 999px; box-shadow: 0 2px 8px rgb(0 0 0 / .3); color: #1b1b1b; cursor: pointer; font-family: inherit; font-size: 11px; font-weight: 700; line-height: 1.2; padding: 6px 12px; white-space: nowrap; }
#naya-mock .nm-pill:focus-visible, #naya-mock .nm-panel :focus-visible { outline: 2px solid #0c66e4; outline-offset: 2px; }
#naya-mock .nm-panel { background: #fffdf5; border: 1px solid #d9b44a; border-radius: 12px; box-shadow: 0 12px 32px rgb(0 0 0 / .28); display: grid; gap: 10px; left: 50%; margin-top: 8px; padding: 12px; position: absolute; top: 100%; transform: translateX(-50%); width: min(300px, calc(100vw - 24px)); }
#naya-mock .nm-panel[hidden] { display: none; }
#naya-mock .nm-title { font-weight: 700; margin: 0; }
#naya-mock label, #naya-mock fieldset { display: grid; gap: 4px; }
#naya-mock fieldset { border: 0; margin: 0; padding: 0; }
#naya-mock legend { padding: 0; margin-bottom: 4px; }
#naya-mock select { border: 1px solid #8a7a4a; border-radius: 6px; font: inherit; padding: 6px; background: #fff; color: #1b1b1b; }
#naya-mock .nm-row { display: flex; gap: 6px; }
#naya-mock .nm-row button, #naya-mock .nm-reset { background: #fff; border: 1px solid #8a7a4a; border-radius: 6px; color: #1b1b1b; cursor: pointer; flex: 1; font: inherit; padding: 6px 8px; }
#naya-mock .nm-row button[aria-pressed="true"] { background: #1b1b1b; border-color: #1b1b1b; color: #fff; }
#naya-mock .nm-check { align-items: center; display: flex; gap: 8px; }
#naya-mock .nm-hint { color: #5a5030; font-size: 11px; margin: 0; }
@media (max-width: 767px) {
  #naya-mock { bottom: 12px; left: 12px; top: auto; transform: none; }
  #naya-mock .nm-panel { bottom: 100%; left: 0; margin: 0 0 8px; top: auto; transform: none; }
}`

function element<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}

function reviewPanel() {
  const style = element('style', { textContent: PANEL_CSS })
  const root = element('div', { id: 'naya-mock' })
  const pill = element('button', { type: 'button', className: 'nm-pill', title: 'Mode mock: data contoh di browser, tanpa API. Klik untuk kontrol review.' })
  const panel = element('div', { id: 'naya-mock-panel', className: 'nm-panel', hidden: true })
  panel.setAttribute('role', 'region')
  panel.setAttribute('aria-label', 'Kontrol review mode mock')
  pill.setAttribute('aria-controls', panel.id)
  pill.setAttribute('aria-expanded', 'false')

  // Who is signed in (or the sign-in screen).
  const persona = element('select')
  for (const [key, item] of Object.entries(PERSONAS) as [PersonaKey, (typeof PERSONAS)[PersonaKey]][]) persona.append(new Option(`${item.name} · ${item.label}`, key))
  persona.append(new Option('Keluar (layar masuk)', ''))
  persona.addEventListener('change', () => signInAs((persona.value || null) as PersonaKey | null))

  // Light / dark.
  const themeButtons = (['light', 'dark'] as const).map((theme) => {
    const button = element('button', { type: 'button', textContent: theme === 'light' ? '☀ Terang' : '☾ Gelap' })
    button.addEventListener('click', () => applyTheme(theme))
    return { theme, button }
  })

  // Data scenario (reloads: the data starts over).
  const scenario = element('select')
  for (const item of SCENARIOS) scenario.append(new Option(item.label, item.key))
  scenario.value = SCENARIO
  const hint = element('p', { className: 'nm-hint', textContent: SCENARIOS.find((item) => item.key === SCENARIO)?.hint ?? '' })
  scenario.addEventListener('change', () => {
    setScenario(scenario.value as Scenario)
    window.location.reload()
  })

  // Frozen time: cards stay where they are while you look at them.
  const freeze = element('input', { type: 'checkbox', checked: frozen() })
  freeze.addEventListener('change', () => { setFrozen(freeze.checked); show() })

  const reset = element('button', { type: 'button', className: 'nm-reset', textContent: 'Reset data contoh (muat ulang)' })
  reset.addEventListener('click', () => window.location.reload())

  panel.append(
    element('p', { className: 'nm-title', textContent: 'Kontrol review (mode mock)' }),
    element('label', {}, 'Masuk sebagai', persona),
    element('fieldset', {}, element('legend', { textContent: 'Tema' }), element('div', { className: 'nm-row' }, ...themeButtons.map((item) => item.button))),
    element('label', {}, 'Skenario data', scenario),
    hint,
    element('label', { className: 'nm-check' }, freeze, 'Bekukan waktu (kartu tidak berpindah sendiri)'),
    reset,
    element('p', { className: 'nm-hint', textContent: 'Ganti peran atau skenario memuat ulang halaman; data contoh kembali ke awal.' }),
  )

  const setOpen = (open: boolean, refocus = false) => {
    panel.hidden = !open
    pill.setAttribute('aria-expanded', String(open))
    if (!open && refocus) pill.focus()
  }
  pill.addEventListener('click', () => setOpen(panel.hidden))
  // Escape closes the panel only (not the app's drawer or dialogs underneath).
  root.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !panel.hidden) { event.stopPropagation(); setOpen(false, true) } })
  document.addEventListener('pointerdown', (event) => { if (!panel.hidden && !root.contains(event.target as Node)) setOpen(false) })

  // The app signs in and out (sign-in link, "Keluar") and switches theme by itself too: keep up.
  function show() {
    const current = signedIn()
    const label = SCENARIOS.find((item) => item.key === SCENARIO)?.label ?? SCENARIO
    pill.textContent = `MOCK · ${current ? `${current.persona.name.split(' ')[0]} (${current.persona.role})` : 'belum masuk'} · ${label}${freeze.checked ? ' · ⏸' : ''} ▾`
    persona.value = current?.key ?? ''
    for (const item of themeButtons) item.button.setAttribute('aria-pressed', String(currentTheme() === item.theme))
  }
  show()
  setInterval(show, 1_500)
  new MutationObserver(show).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

  root.append(pill, panel)
  document.head.append(style)
  document.body.append(root)
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', reviewPanel, { once: true })
else reviewPanel()
