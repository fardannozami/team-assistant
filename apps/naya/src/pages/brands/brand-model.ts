import { usePolling } from '../../polling.ts'

// Brand Bible: shapes from the API (/naya/brands). A brand is what the AI team writes and designs
// for; an instruction or a piece of content can name one.

export type ClaimStatus = 'allowed' | 'needs_proof' | 'per_client'
export interface Claim { claim: string; source: string; status: ClaimStatus }
export interface BrandDocument { label: string; url: string }

export interface BrandInput {
  name: string
  legalName: string
  tagline: string
  positioning: string
  toneFormal: number
  toneTechnical: number
  toneWarm: number
  language: 'id' | 'en'
  address: 'Bapak / Ibu' | 'Anda' | 'Nama depan'
  sampleWriting: string
  services: string[]
  industries: string[]
  requiredWords: string[]
  bannedWords: string[]
  claims: Claim[]
  colors: string[]
  fonts: string
  logoUrl: string
  visualNotes: string
  documents: BrandDocument[]
  isDefault: boolean
}

export interface Brand extends BrandInput {
  id: string
  completeness: number
  gaps: string[]
  updatedAt: string | null
  updatedBy: string | null
}

export const EMPTY_BRAND: BrandInput = {
  name: '', legalName: '', tagline: '', positioning: '',
  toneFormal: 3, toneTechnical: 5, toneWarm: 5, language: 'id', address: 'Bapak / Ibu', sampleWriting: '',
  services: [], industries: [], requiredWords: [], bannedWords: [], claims: [],
  colors: [], fonts: '', logoUrl: '', visualNotes: '', documents: [], isDefault: false,
}

export const CLAIM_STATUS: Record<ClaimStatus, { label: string; tone: string }> = {
  allowed: { label: 'Boleh dipakai', tone: 'good' },
  needs_proof: { label: 'Butuh bukti', tone: 'unknown' },
  per_client: { label: 'Per klien (izin tertulis)', tone: 'info' },
}

export const ADDRESSES = ['Bapak / Ibu', 'Anda', 'Nama depan'] as const

/** The editable part of a brand, as the API takes it back. */
export function inputOf(brand: Brand | BrandInput): BrandInput {
  const { name, legalName, tagline, positioning, toneFormal, toneTechnical, toneWarm, language, address, sampleWriting, services, industries, requiredWords, bannedWords, claims, colors, fonts, logoUrl, visualNotes, documents, isDefault } = brand
  return { name, legalName, tagline, positioning, toneFormal, toneTechnical, toneWarm, language, address, sampleWriting, services, industries, requiredWords, bannedWords, claims, colors, fonts, logoUrl, visualNotes, documents, isDefault }
}

export function useBrands(intervalMs = 0) {
  return usePolling<{ brands: Brand[]; canEdit: boolean }>('/api/brands', intervalMs)
}
