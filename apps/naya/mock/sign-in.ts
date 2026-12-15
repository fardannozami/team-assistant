// Mock mode's stand-in for Google sign-in: choose a person, land back in Naya signed in as them
// (the same `#token=` hand-off the real API uses).

import { PERSONAS, type PersonaKey } from './fixtures.ts'

const page = document.getElementById('root')!
document.body.style.cssText = 'margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1220;color:#e6edf7;font:14px/1.5 Inter,system-ui,sans-serif'
page.style.cssText = 'width:min(420px,92vw);padding:28px;border-radius:16px;background:#121a2b;box-shadow:0 10px 40px rgba(0,0,0,.4)'

const title = document.createElement('h1')
title.textContent = 'Masuk ke Naya'
title.style.cssText = 'margin:0 0 4px;font-size:20px'
const note = document.createElement('p')
note.textContent = 'Mode mock: pilih akun contoh. Tiap peran melihat halaman dan tombol yang berbeda.'
note.style.cssText = 'margin:0 0 18px;color:#9fb0c8'
page.append(title, note)

const button = (label: string, detail: string, href: string) => {
  const link = document.createElement('a')
  link.href = href
  link.style.cssText = 'display:block;margin:0 0 8px;padding:10px 14px;border-radius:10px;background:#1b2640;color:inherit;text-decoration:none;border:1px solid #26324d'
  const name = document.createElement('b')
  name.textContent = label
  const small = document.createElement('div')
  small.textContent = detail
  small.style.cssText = 'color:#9fb0c8;font-size:12px'
  link.append(name, small)
  return link
}

for (const [key, persona] of Object.entries(PERSONAS) as [PersonaKey, (typeof PERSONAS)[PersonaKey]][]) {
  page.append(button(persona.name, `${persona.label} · ${persona.email}`, `/#token=mock-${key}`))
}
page.append(button('Batal', 'Kembali ke layar masuk dengan pesan "Masuk dibatalkan."', '/#auth_error=cancelled'))
