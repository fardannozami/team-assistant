import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { BrandMark } from './brand.tsx'

describe('BrandMark', () => {
  it('shows the NAYA icon (24px by default) with "Naya" as its name, decoded off the main thread', () => {
    const markup = renderToStaticMarkup(<BrandMark/>)
    expect(markup).toMatch(/<img class="ny-logo-icon" src="[^"]*NAYA-icon[^"]*\.webp" alt="Naya" width="24" height="24" decoding="async"\/>/)
    expect(markup).toContain('data-size="24"')
    expect(markup).not.toContain('digdaya-logo')
  })

  it('repeats the name as the word "NAYA", hidden from screen readers so it is not read twice', () => {
    const markup = renderToStaticMarkup(<BrandMark/>)
    expect(markup).toContain('<span class="ny-logo-word" aria-hidden="true">NAYA</span>')
    expect(markup).not.toContain('ny-logo-sub')
  })

  it('takes the 28px size and an optional second line', () => {
    const markup = renderToStaticMarkup(<BrandMark size={28} sub="DIGDAYA AI STUDIO"/>)
    expect(markup).toContain('width="28" height="28"')
    expect(markup).toContain('data-size="28"')
    expect(markup).toContain('<span class="ny-logo-sub">DIGDAYA AI STUDIO</span>')
  })
})
