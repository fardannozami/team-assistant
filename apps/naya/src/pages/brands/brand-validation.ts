import { ADDRESSES, type BrandInput } from './brand-model.ts'
import { LANGUAGE_OPTIONS } from './brand-labels.ts'

// Client checks of a Panduan Brand draft (Fase 6A, R-F6 #7): the same limits as nayaBrandSchema in
// @repo/shared, written out here so the production bundle does not pull zod in (src/ imports only the zod-free
// subpaths of @repo/shared). brand-validation.test.ts keeps the two in step by running both on the same drafts.
// Pure functions; paths follow zod's issue paths ("claims.0.claim"), so an API error and a client error name
// the same field.

export const BRAND_LIMITS = {
  name: 80,
  legalName: 160,
  tagline: 200,
  positioning: 1000,
  sampleWriting: 4000,
  fonts: 200,
  logoUrl: 1000,
  visualNotes: 2000,
  /** Layanan and Industri: up to 40 entries of up to 80 characters. */
  servicesCount: 40,
  serviceLength: 80,
  /** Kata wajib and Kata dilarang: up to 30 entries of up to 200 characters. */
  wordsCount: 30,
  wordLength: 200,
  claimsCount: 40,
  claimLength: 300,
  sourceLength: 300,
  colorsCount: 12,
  documentsCount: 30,
  documentLabel: 120,
  documentUrl: 1000,
  /** Brands per workspace (the API answers 409 past this). */
  brands: 50,
} as const

export type TagField = 'services' | 'industries' | 'requiredWords' | 'bannedWords'

/** How many entries a tag list takes, and how long each may be. */
export const TAG_LIMITS: Record<TagField, { count: number; length: number }> = {
  services: { count: BRAND_LIMITS.servicesCount, length: BRAND_LIMITS.serviceLength },
  industries: { count: BRAND_LIMITS.servicesCount, length: BRAND_LIMITS.serviceLength },
  requiredWords: { count: BRAND_LIMITS.wordsCount, length: BRAND_LIMITS.wordLength },
  bannedWords: { count: BRAND_LIMITS.wordsCount, length: BRAND_LIMITS.wordLength },
}

const HEX = /^#[0-9a-fA-F]{6}$/
const URL_OR_EMPTY = /^(https?:\/\/\S+)?$/i
const URL = /^https?:\/\/\S+$/i

export const isHex = (value: string) => HEX.test(value.trim())

/**
 * `required`: an empty field that must be filled (shown once the person tries to save);
 * `format` / `limit`: a value that is there but wrong (shown as they type).
 */
export interface FieldError { path: string; message: string; kind: 'required' | 'format' | 'limit' }

const FIELD_LABEL: Record<string, string> = {
  name: 'Nama merek', legalName: 'Nama legal', tagline: 'Tagline', positioning: 'Positioning',
  toneFormal: 'Skala Formal–Santai', toneTechnical: 'Skala Teknis–Awam', toneWarm: 'Skala Hangat–Lugas',
  language: 'Bahasa utama', address: 'Sapaan ke klien', sampleWriting: 'Contoh tulisan',
  services: 'Layanan', industries: 'Industri', requiredWords: 'Kata wajib', bannedWords: 'Kata dilarang',
  claims: 'Klaim', colors: 'Warna', fonts: 'Font', logoUrl: 'Link logo', visualNotes: 'Catatan visual',
  documents: 'Dokumen', isDefault: 'Brand utama',
}
const ITEM_LABEL: Record<string, string> = {
  'claims.claim': 'Klaim', 'claims.source': 'Sumber bukti klaim', 'claims.status': 'Status klaim',
  'documents.label': 'Nama dokumen', 'documents.url': 'Link dokumen',
  services: 'Layanan', industries: 'Industri', requiredWords: 'Kata wajib', bannedWords: 'Kata dilarang', colors: 'Warna',
}

/** "Klaim ke-2", "Link dokumen ke-1", "Warna ke-3", "Nama merek": the field a path names, in words. */
export function fieldLabel(path: string): string {
  const [root = '', index, key] = path.split('.')
  if (index !== undefined && /^\d+$/.test(index)) {
    const item = ITEM_LABEL[key ? `${root}.${key}` : root] ?? FIELD_LABEL[root] ?? root
    return `${item} ke-${Number(index) + 1}`
  }
  return FIELD_LABEL[root] ?? path
}

const tooLong = (path: string, max: number): FieldError => ({ path, kind: 'limit', message: `${fieldLabel(path)} terlalu panjang (maksimal ${max.toLocaleString('id-ID')} karakter).` })
const tooMany = (path: string, max: number): FieldError => ({ path, kind: 'limit', message: `${fieldLabel(path)} maksimal ${max} item.` })

function text(errors: FieldError[], path: string, value: string, max: number) {
  if (value.trim().length > max) errors.push(tooLong(path, max))
}

function list(errors: FieldError[], path: TagField, values: string[]) {
  const { count, length } = TAG_LIMITS[path]
  if (values.length > count) errors.push(tooMany(path, count))
  values.forEach((value, index) => {
    const at = `${path}.${index}`
    if (!value.trim()) errors.push({ path: at, kind: 'required', message: `${fieldLabel(at)} kosong.` })
    else text(errors, at, value, length)
  })
}

/** Everything nayaBrandSchema would refuse in this draft, in the order the page shows the fields. */
export function validateBrand(draft: BrandInput): FieldError[] {
  const errors: FieldError[] = []
  if (!draft.name.trim()) errors.push({ path: 'name', kind: 'required', message: 'Nama merek wajib diisi.' })
  else text(errors, 'name', draft.name, BRAND_LIMITS.name)
  text(errors, 'legalName', draft.legalName, BRAND_LIMITS.legalName)
  text(errors, 'tagline', draft.tagline, BRAND_LIMITS.tagline)
  text(errors, 'positioning', draft.positioning, BRAND_LIMITS.positioning)
  for (const key of ['toneFormal', 'toneTechnical', 'toneWarm'] as const) {
    const value = draft[key]
    if (!Number.isInteger(value) || value < 0 || value > 10) errors.push({ path: key, kind: 'format', message: `${fieldLabel(key)} harus bilangan bulat 0–10.` })
  }
  if (!LANGUAGE_OPTIONS.some((option) => option.value === draft.language)) errors.push({ path: 'language', kind: 'format', message: 'Bahasa utama tidak dikenal.' })
  if (!(ADDRESSES as readonly string[]).includes(draft.address)) errors.push({ path: 'address', kind: 'format', message: 'Sapaan ke klien tidak dikenal.' })
  text(errors, 'sampleWriting', draft.sampleWriting, BRAND_LIMITS.sampleWriting)
  list(errors, 'services', draft.services)
  list(errors, 'industries', draft.industries)
  list(errors, 'requiredWords', draft.requiredWords)
  list(errors, 'bannedWords', draft.bannedWords)
  draft.claims.forEach((claim, index) => {
    const at = `claims.${index}.claim`
    if (!claim.claim.trim()) errors.push({ path: at, kind: 'required', message: `${fieldLabel(at)} wajib diisi, atau hapus barisnya.` })
    else text(errors, at, claim.claim, BRAND_LIMITS.claimLength)
    text(errors, `claims.${index}.source`, claim.source, BRAND_LIMITS.sourceLength)
  })
  if (draft.claims.length > BRAND_LIMITS.claimsCount) errors.push(tooMany('claims', BRAND_LIMITS.claimsCount))
  draft.colors.forEach((color, index) => {
    if (!isHex(color)) errors.push({ path: `colors.${index}`, kind: 'format', message: `${fieldLabel(`colors.${index}`)} harus kode hex 6 digit, mis. #1F6FEB.` })
  })
  if (draft.colors.length > BRAND_LIMITS.colorsCount) errors.push(tooMany('colors', BRAND_LIMITS.colorsCount))
  text(errors, 'fonts', draft.fonts, BRAND_LIMITS.fonts)
  if (draft.logoUrl.trim().length > BRAND_LIMITS.logoUrl) errors.push(tooLong('logoUrl', BRAND_LIMITS.logoUrl))
  else if (!URL_OR_EMPTY.test(draft.logoUrl.trim())) errors.push({ path: 'logoUrl', kind: 'format', message: 'Link logo harus diawali http:// atau https://.' })
  text(errors, 'visualNotes', draft.visualNotes, BRAND_LIMITS.visualNotes)
  draft.documents.forEach((doc, index) => {
    const label = `documents.${index}.label`
    const url = `documents.${index}.url`
    if (!doc.label.trim()) errors.push({ path: label, kind: 'required', message: `${fieldLabel(label)} wajib diisi, atau hapus barisnya.` })
    else text(errors, label, doc.label, BRAND_LIMITS.documentLabel)
    if (!doc.url.trim()) errors.push({ path: url, kind: 'required', message: `${fieldLabel(url)} wajib diisi, atau hapus barisnya.` })
    else if (doc.url.trim().length > BRAND_LIMITS.documentUrl) errors.push(tooLong(url, BRAND_LIMITS.documentUrl))
    else if (!URL.test(doc.url.trim())) errors.push({ path: url, kind: 'format', message: `${fieldLabel(url)} harus diawali http:// atau https://.` })
  })
  if (draft.documents.length > BRAND_LIMITS.documentsCount) errors.push(tooMany('documents', BRAND_LIMITS.documentsCount))
  return errors
}

/** The first error per path; `all` false keeps only those shown before a save attempt (format / limit). */
export function errorsByPath(errors: FieldError[], all: boolean): Record<string, string> {
  const shown: Record<string, string> = {}
  for (const error of errors) if ((all || error.kind !== 'required') && !(error.path in shown)) shown[error.path] = error.message
  return shown
}

/** Whether two drafts would save the same brand (the editor's "Belum disimpan"). */
export function sameInput(a: BrandInput, b: BrandInput): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * An API refusal in Indonesian. The API (parseWith) answers a zod failure as "path: message; path: message",
 * where zod's own messages are English ("String must contain at least 1 character(s)"); send() appends
 * " (HTTP 400)". Each issue becomes one sentence naming the field. Anything else is returned as it came.
 */
export function brandErrorText(message: string): string {
  const body = message.replace(/\s*\(HTTP \d{3}\)\s*$/, '')
  const issues = body.split('; ').map((part) => /^([A-Za-z]+(?:\.[\w]+)*): (.+)$/.exec(part))
  if (!issues.length || issues.some((match) => !match || !(match[1]!.split('.')[0]! in FIELD_LABEL))) return message
  const sentences = issues.map((match) => {
    const [, path, reason] = match!
    const label = fieldLabel(path!)
    const max = /at most (\d+)/i.exec(reason!)?.[1]
    if (/^Array must contain at most/i.test(reason!)) return `${label} maksimal ${max} item.`
    if (/at least 1 character|^Required$/i.test(reason!) || /wajib/i.test(reason!)) return `${label} wajib diisi.`
    if (/^String must contain at most/i.test(reason!)) return `${label} terlalu panjang (maksimal ${Number(max).toLocaleString('id-ID')} karakter).`
    if (path!.startsWith('colors')) return `${label} harus kode hex 6 digit, mis. #1F6FEB.`
    if (/url$|logoUrl/i.test(path!)) return `${label} harus diawali http:// atau https://.`
    if (/less than or equal|greater than or equal|integer/i.test(reason!)) return `${label} harus bilangan bulat 0–10.`
    return `${label} tidak valid.`
  })
  return `Belum tersimpan. ${[...new Set(sentences)].join(' ')}`
}
