// The client checks of Panduan Brand against the API's own schema. nayaBrandSchema (and zod with it) is imported
// HERE ONLY: the page itself uses brand-validation.ts, so the production bundle stays free of zod (R-F6 #7).
import { nayaBrandSchema } from '@repo/shared'
import { describe, expect, it } from 'vitest'
import { EMPTY_BRAND, type Brand, type BrandInput } from './brand-model.ts'
import { DEFAULT_LABEL, toneValueText } from './brand-labels.ts'
import { brandOptionLabel, currentBrand, mergeBrands, NEW, remember } from './brand-page-model.ts'
import { BRAND_LIMITS, brandErrorText, errorsByPath, fieldLabel, sameInput, validateBrand } from './brand-validation.ts'

const draft = (over: Partial<BrandInput> = {}): BrandInput => ({ ...EMPTY_BRAND, name: 'Digdaya', ...over })
const long = (length: number) => 'a'.repeat(length)

/** Every case the client and the schema must judge the same way. */
const CASES: [string, BrandInput][] = [
  ['minimal brand', draft()],
  ['complete brand', draft({ legalName: 'PT Digdaya', tagline: 'Teknologi', positioning: 'Studio produk.', sampleWriting: 'Halo.', services: ['Web'], industries: ['F&B'],
    requiredWords: ['tim Bapak/Ibu'], bannedWords: ['termurah'], claims: [{ claim: '40 proyek', source: 'Rekap', status: 'allowed' }], colors: ['#1F6FEB', '#0b1f3a'],
    fonts: 'Inter', logoUrl: 'https://digdaya.test/logo.svg', visualNotes: 'Ruang putih.', documents: [{ label: 'Profil', url: 'https://digdaya.test/p.pdf' }], isDefault: true })],
  ['empty name', draft({ name: '' })],
  ['name of spaces only', draft({ name: '   ' })],
  ['name of 80 characters', draft({ name: long(80) })],
  ['name of 81 characters', draft({ name: long(81) })],
  ['name of 80 characters inside spaces (trimmed first)', draft({ name: `  ${long(80)}  ` })],
  ['legal name too long', draft({ legalName: long(161) })],
  ['tagline too long', draft({ tagline: long(201) })],
  ['positioning too long', draft({ positioning: long(1001) })],
  ['sample writing too long', draft({ sampleWriting: long(4001) })],
  ['service of 81 characters', draft({ services: [long(81)] })],
  ['41 services', draft({ services: Array.from({ length: 41 }, (_, i) => `Layanan ${i}`) })],
  ['31 banned words', draft({ bannedWords: Array.from({ length: 31 }, (_, i) => `kata ${i}`) })],
  ['banned word of 200 characters', draft({ bannedWords: [long(200)] })],
  ['required word of 201 characters', draft({ requiredWords: [long(201)] })],
  ['empty claim row', draft({ claims: [{ claim: '', source: '', status: 'needs_proof' }] })],
  ['claim of spaces only', draft({ claims: [{ claim: '  ', source: 'x', status: 'allowed' }] })],
  ['claim source too long', draft({ claims: [{ claim: 'Klaim', source: long(301), status: 'allowed' }] })],
  ['41 claims', draft({ claims: Array.from({ length: 41 }, () => ({ claim: 'Klaim', source: '', status: 'allowed' as const })) })],
  ['colour without #', draft({ colors: ['1F6FEB'] })],
  ['colour of 3 digits', draft({ colors: ['#FFF'] })],
  ['lowercase colour', draft({ colors: ['#abcdef'] })],
  ['13 colours', draft({ colors: Array.from({ length: 13 }, () => '#1F6FEB') })],
  ['logo without http', draft({ logoUrl: 'digdaya.test/logo.svg' })],
  ['logo with a space', draft({ logoUrl: 'https://digdaya.test/my logo.svg' })],
  ['empty document row', draft({ documents: [{ label: '', url: '' }] })],
  ['document without a link', draft({ documents: [{ label: 'Profil', url: '' }] })],
  ['document link without http', draft({ documents: [{ label: 'Profil', url: 'drive.google.com/x' }] })],
  ['document name too long', draft({ documents: [{ label: long(121), url: 'https://x.test' }] })],
  ['31 documents', draft({ documents: Array.from({ length: 31 }, () => ({ label: 'Dok', url: 'https://x.test' })) })],
  ['fonts too long', draft({ fonts: long(201) })],
  ['visual notes too long', draft({ visualNotes: long(2001) })],
  ['tone out of range', draft({ toneWarm: 11 })],
  ['tone not whole', draft({ toneFormal: 2.5 })],
]

describe('Panduan Brand client validation (Fase 6A, R-F6 #7)', () => {
  it.each(CASES)('agrees with nayaBrandSchema on: %s', (_, input) => {
    const schema = nayaBrandSchema.safeParse(input)
    const client = validateBrand(input)
    expect(client.length === 0).toBe(schema.success)
    const schemaPaths = schema.success ? [] : [...new Set(schema.error.issues.map((issue) => issue.path.join('.')))].sort()
    expect([...new Set(client.map((error) => error.path))].sort()).toEqual(schemaPaths)
  })

  it('mirrors the schema limits', () => {
    expect(nayaBrandSchema.safeParse(draft({ name: long(BRAND_LIMITS.name) })).success).toBe(true)
    expect(nayaBrandSchema.safeParse(draft({ services: Array.from({ length: BRAND_LIMITS.servicesCount }, (_, i) => long(BRAND_LIMITS.serviceLength - 2) + i) })).success).toBe(true)
    expect(nayaBrandSchema.safeParse(draft({ colors: Array.from({ length: BRAND_LIMITS.colorsCount }, () => '#000000') })).success).toBe(true)
  })

  it('blocks empty claim and document rows with a message naming the row (not dropped silently)', () => {
    const errors = validateBrand(draft({ claims: [{ claim: 'Ada', source: '', status: 'allowed' }, { claim: '', source: '', status: 'needs_proof' }], documents: [{ label: '', url: '' }] }))
    expect(errors.map((error) => [error.path, error.kind, error.message])).toEqual([
      ['claims.1.claim', 'required', 'Klaim ke-2 wajib diisi, atau hapus barisnya.'],
      ['documents.0.label', 'required', 'Nama dokumen ke-1 wajib diisi, atau hapus barisnya.'],
      ['documents.0.url', 'required', 'Link dokumen ke-1 wajib diisi, atau hapus barisnya.'],
    ])
  })

  it('shows format errors as the person types, empty required ones only after a save attempt', () => {
    const errors = validateBrand(draft({ name: '', colors: ['#12'], logoUrl: 'logo.svg' }))
    expect(errorsByPath(errors, false)).toEqual({ 'colors.0': 'Warna ke-1 harus kode hex 6 digit, mis. #1F6FEB.', logoUrl: 'Link logo harus diawali http:// atau https://.' })
    expect(errorsByPath(errors, true).name).toBe('Nama merek wajib diisi.')
  })

  it('names fields in Indonesian', () => {
    expect(fieldLabel('claims.0.claim')).toBe('Klaim ke-1')
    expect(fieldLabel('claims.2.source')).toBe('Sumber bukti klaim ke-3')
    expect(fieldLabel('documents.1.url')).toBe('Link dokumen ke-2')
    expect(fieldLabel('colors.4')).toBe('Warna ke-5')
    expect(fieldLabel('services.0')).toBe('Layanan ke-1')
    expect(fieldLabel('logoUrl')).toBe('Link logo')
  })

  it('rewords the API 400 (zod, English) in Indonesian, field by field', () => {
    const real = nayaBrandSchema.safeParse(draft({ name: '', claims: [{ claim: '', source: '', status: 'allowed' }], services: Array.from({ length: 41 }, (_, i) => `s${i}`), documents: [{ label: 'x', url: 'ftp://x' }], tagline: long(201) }))
    expect(real.success).toBe(false)
    // As apps/api parseWith writes it, and as send() hands it on.
    const message = `${real.error!.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')} (HTTP 400)`
    expect(message).toMatch(/Too small: expected string/)
    const text = brandErrorText(message)
    expect(text).toBe('Belum tersimpan. Nama merek wajib diisi. Tagline terlalu panjang (maksimal 200 karakter). Layanan maksimal 40 item. Klaim ke-1 wajib diisi. Link dokumen ke-1 harus diawali http:// atau https://.')
    expect(text).not.toMatch(/string|array|expected|HTTP \d/i)
  })

  it('rewords a tone out of range, not whole or not a number', () => {
    for (const input of [draft({ toneWarm: 11 }), draft({ toneWarm: -1 }), draft({ toneWarm: 2.5 }), { ...draft(), toneWarm: 'x' }]) {
      const issues = nayaBrandSchema.safeParse(input).error!.issues
      expect(brandErrorText(`${issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')} (HTTP 400)`)).toBe(`Belum tersimpan. ${fieldLabel('toneWarm')} harus bilangan bulat 0–10.`)
    }
  })

  it('leaves other API messages as they came', () => {
    expect(brandErrorText('Maksimal 50 brand per workspace. (HTTP 409)')).toBe('Maksimal 50 brand per workspace. (HTTP 409)')
    expect(brandErrorText('API daily tidak bisa dihubungi. Coba lagi sebentar lagi.')).toBe('API daily tidak bisa dihubungi. Coba lagi sebentar lagi.')
    expect(brandErrorText('Peran Anda hanya bisa membaca Brand Bible.')).toBe('Peran Anda hanya bisa membaca Brand Bible.')
  })

  it('compares drafts for "Belum disimpan"', () => {
    expect(sameInput(draft(), draft())).toBe(true)
    expect(sameInput(draft(), draft({ toneWarm: 6 }))).toBe(false)
    expect(sameInput(draft({ services: ['a'] }), draft({ services: ['a', 'b'] }))).toBe(false)
  })

  it('says a tone value in words', () => {
    expect(toneValueText(3, 'Formal', 'Santai')).toBe('3 dari 10, condong Formal')
    expect(toneValueText(5, 'Formal', 'Santai')).toBe('5 dari 10, seimbang')
    expect(toneValueText(9, 'Teknis', 'Awam')).toBe('9 dari 10, condong Awam')
  })
})

const brand = (over: Partial<Brand> & Pick<Brand, 'id'>): Brand => ({ ...EMPTY_BRAND, name: over.id, completeness: 50, gaps: [], updatedAt: '2026-12-10T00:00:00.000Z', updatedBy: null, ...over })

describe('Panduan Brand list model (R-F6 #12)', () => {
  const list = [brand({ id: 'a', isDefault: true }), brand({ id: 'b' }), brand({ id: 'c' })]

  it('keeps a newly saved brand when the refresh after the save failed (stale list)', () => {
    const created = brand({ id: 'new', updatedAt: '2026-12-17T00:00:00.000Z' })
    expect(mergeBrands(list, [created]).map((item) => item.id)).toEqual(['a', 'b', 'c', 'new'])
  })

  it('shows the newer saved copy over an older listed one, and the listed one once the list catches up', () => {
    const edited = brand({ id: 'b', name: 'B baru', updatedAt: '2026-12-17T00:00:00.000Z' })
    expect(mergeBrands(list, [edited]).find((item) => item.id === 'b')?.name).toBe('B baru')
    const caught = brand({ id: 'b', name: 'B server', updatedAt: '2026-12-17T00:00:00.000Z' })
    expect(mergeBrands([list[0]!, caught, list[2]!], [edited]).find((item) => item.id === 'b')?.name).toBe('B server')
  })

  it('moves the Utama flag to a saved default and puts it first', () => {
    const made = brand({ id: 'c', isDefault: true, updatedAt: '2026-12-17T00:00:00.000Z' })
    const merged = mergeBrands(list, [made])
    expect(merged.map((item) => [item.id, item.isDefault])).toEqual([['c', true], ['a', false], ['b', false]])
  })

  it('keeps a deleted brand out while the list is stale', () => {
    expect(mergeBrands(list, [], ['b']).map((item) => item.id)).toEqual(['a', 'c'])
    expect(mergeBrands(list, [brand({ id: 'b', updatedAt: '2026-12-18T00:00:00.000Z' })], ['b']).map((item) => item.id)).toEqual(['a', 'c'])
  })

  it('remembers the newest copy of each saved brand', () => {
    const first = brand({ id: 'x', name: 'v1' })
    const second = brand({ id: 'x', name: 'v2' })
    expect(remember(remember([], first), second)).toEqual([second])
  })

  it('opens the chosen brand, else the first; nothing while a new one is written', () => {
    expect(currentBrand(list, 'b')?.id).toBe('b')
    expect(currentBrand(list, 'gone')?.id).toBe('a')
    expect(currentBrand(list, undefined)?.id).toBe('a')
    expect(currentBrand(list, NEW)).toBeNull()
    expect(currentBrand([], undefined)).toBeNull()
  })

  it('labels the default brand "Utama" in pickers', () => {
    expect(DEFAULT_LABEL).toBe('Utama')
    expect(brandOptionLabel({ name: 'Digdaya', isDefault: true })).toBe('Digdaya (Utama)')
    expect(brandOptionLabel({ name: 'Kopi', isDefault: false })).toBe('Kopi')
  })
})
