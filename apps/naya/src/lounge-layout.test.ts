import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const loungeStylesheet = read('./styles/office-room.css')
// The entry file plus every partial it imports.
const allStylesheets = [
  read('./styles.css'),
  ...readdirSync(new URL('./styles/', import.meta.url))
    .filter((name) => name.endsWith('.css'))
    .map((name) => read(`./styles/${name}`)),
].join('\n')

function loungeSeat(selector: string) {
  const match = loungeStylesheet.match(new RegExp(`\\.lounge \\.${selector} \\{([^}]*)\\}`))
  expect(match, `${selector} should have a Lounge placement rule`).not.toBeNull()
  return match![1]
}

describe('Lounge station layout', () => {
  it('gives each named seat one explicit, distinct horizontal placement', () => {
    const sofa = loungeSeat('lounge-seat-1')
    const leftChair = loungeSeat('lounge-seat-2')
    const rightChair = loungeSeat('lounge-seat-3')

    expect(sofa).toContain('left: 37%')
    expect(sofa).toContain('right: auto')
    expect(leftChair).toContain('left: 10%')
    expect(leftChair).toContain('right: auto')
    expect(rightChair).toContain('left: auto')
    expect(rightChair).toContain('right: 9%')
  })
})

describe('Local stylesheet assets', () => {
  it('does not import fonts or stylesheets over HTTP', () => {
    expect(allStylesheets).not.toMatch(/@import\s+(?:url\()?['"]?https?:\/\//i)
  })
})
