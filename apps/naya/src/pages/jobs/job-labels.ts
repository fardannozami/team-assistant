import type { BadgeTone } from '../../components/ny-ui/index.ts'
import { category, FORMATS, type Decision, type JobFields, type JobStatus, type Period, type ProposalStatus, type Section } from './job-model.ts'

// Job Analyzer (Fase 5C, NAYA_REDESIGN_RULES.md §5.4 + R-F5 (4)): the Indonesian words the page shows for the
// API's values. job-model.ts stays frozen, and so do the values themselves: the request bodies, the CSV and JSON
// export and the JSON import keep `APPLY`, `Draft`, `Format A - Problem-First`… exactly as before. Only what a
// person reads goes through this file.

export const DECISION_ORDER: readonly Decision[] = ['APPLY', 'CONSIDER', 'SKIP']

export const DECISION_META: Record<Decision, { label: string; tone: BadgeTone }> = {
  APPLY: { label: 'Lamar', tone: 'success' },
  CONSIDER: { label: 'Pertimbangkan', tone: 'warning' },
  SKIP: { label: 'Lewati', tone: 'danger' },
}

export const PROPOSAL_STATUS_LABEL: Record<ProposalStatus, string> = {
  Draft: 'Draf',
  Sent: 'Terkirim',
  Viewed: 'Dilihat',
  Interview: 'Wawancara',
  Hired: 'Diterima',
  'Rejected / Ghosted': 'Ditolak / Tanpa Kabar',
}

/** A status from the API (or an import) the page does not know is shown as it came. */
export const proposalStatusLabel = (status: string) => PROPOSAL_STATUS_LABEL[status as ProposalStatus] ?? status

type Format = typeof FORMATS[number]
export const FORMAT_LABEL: Record<Format, string> = {
  'Format A - Problem-First': 'Format A · Masalah dulu',
  'Format B - Portfolio-Led': 'Format B · Portofolio dulu',
  'Format C - Direct Solution': 'Format C · Solusi langsung',
}
/** The value Tracking saves for a format typed by hand when its name is left empty (as before). */
export const CUSTOM_FORMAT = 'Custom'
/** `analytics()` groups proposals without a format under this name (job-model.ts). */
const NO_FORMAT = 'Tanpa format'

/** A known format in Indonesian; a custom one ("Custom", "Loom video"…) as typed. */
export function formatLabel(format: string | null | undefined): string {
  if (!format || format === NO_FORMAT) return NO_FORMAT
  if (format === CUSTOM_FORMAT) return 'Format kustom'
  return FORMAT_LABEL[format as Format] ?? format
}
export const isKnownFormat = (format: string | null | undefined): format is Format => (FORMATS as readonly string[]).includes(format ?? '')

/** The run of an analysis (job-model.ts STATUS has "Antre"; the redesign says "Antrean", as Konten does). */
export const JOB_STATUS_META: Record<JobStatus, { label: string; tone: BadgeTone }> = {
  queued: { label: 'Antrean', tone: 'neutral' },
  running: { label: 'Dianalisis', tone: 'info' },
  done: { label: 'Selesai', tone: 'success' },
  failed: { label: 'Gagal', tone: 'danger' },
}

const BAND_TONE: Record<string, BadgeTone> = { good: 'success', unknown: 'warning', bad: 'danger' }
/** The score band (Prioritas / Layak / Investigasi / Lewati, from the API's bands) with its badge tone. */
export function scoreBand(score: number): { label: string; tone: BadgeTone } {
  const band = category(score)
  return { label: band.label, tone: BAND_TONE[band.tone] ?? 'neutral' }
}

export const UNTITLED = 'Lowongan tanpa judul'

export const PERIOD_OPTIONS: { value: Period; label: string }[] = [
  { value: 'all', label: 'Semua waktu' },
  { value: 'this-month', label: 'Bulan ini' },
  { value: 'last-3', label: '3 bulan terakhir' },
  { value: 'last-6', label: '6 bulan terakhir' },
  { value: 'last-12', label: '12 bulan terakhir' },
  { value: 'month', label: 'Pilih bulan' },
]
export const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

/** Platforms of the form; "Lainnya" asks for a name, which becomes the record's platform. */
export const FORM_PLATFORMS = ['Upwork', 'Contra', 'Lainnya'] as const
export const PLATFORM_LABEL: Record<typeof FORM_PLATFORMS[number], string> = { Upwork: 'Upwork', Contra: 'Contra', Lainnya: 'Platform lain' }

export const BUDGET_TYPE_LABEL: Record<'Hourly' | 'Fixed price', string> = { Hourly: 'Per jam', 'Fixed price': 'Harga tetap' }

/**
 * Every field of JobFields, in Indonesian, by group (the form's manual section and the detail's job data). `max` is
 * the API's limit per text field (nayaJobFieldsSchema: 300, 20,000, 1,000, else 100 or 50); job-input.test.ts checks it.
 */
export const FIELD_GROUPS: { id: 'job' | 'client' | 'competition'; title: string; fields: { key: keyof JobFields; label: string; placeholder?: string; max?: number }[] }[] = [
  { id: 'job', title: 'Lowongan', fields: [
    { key: 'title', label: 'Judul lowongan', max: 300 },
    { key: 'desc', label: 'Deskripsi lowongan', placeholder: 'Termasuk pertanyaan penyaringan bila ada', max: 20000 },
    { key: 'budgetType', label: 'Tipe anggaran' },
    { key: 'budget', label: 'Anggaran / tarif', placeholder: 'mis. $25–40/jam atau $1,500', max: 100 },
    { key: 'duration', label: 'Durasi', placeholder: 'mis. 1 to 3 months', max: 100 },
    { key: 'level', label: 'Tingkat pengalaman / connects', placeholder: 'mis. Expert · 16 connects', max: 100 },
  ] },
  { id: 'client', title: 'Klien', fields: [
    { key: 'payVerified', label: 'Pembayaran terverifikasi' },
    { key: 'spent', label: 'Total belanja klien', placeholder: 'mis. $40K', max: 100 },
    { key: 'hireRate', label: 'Tingkat perekrutan', placeholder: 'mis. 72%', max: 50 },
    { key: 'rating', label: 'Rating klien', placeholder: 'mis. 4.9', max: 50 },
    { key: 'posted', label: 'Lowongan diposting', placeholder: 'mis. 18', max: 50 },
    { key: 'location', label: 'Lokasi', max: 100 },
    { key: 'clientNote', label: 'Catatan klien lain', max: 1000 },
  ] },
  { id: 'competition', title: 'Kompetisi', fields: [
    { key: 'proposals', label: 'Jumlah proposal', placeholder: 'mis. 10 to 15', max: 50 },
    { key: 'interviewing', label: 'Sedang wawancara', max: 50 },
    { key: 'invites', label: 'Undangan', max: 50 },
    { key: 'lastViewed', label: 'Terakhir dilihat', max: 100 },
    { key: 'postedAgo', label: 'Diposting', placeholder: 'mis. 2 hours ago', max: 100 },
  ] },
]

export const FIELD_LABEL = Object.fromEntries(FIELD_GROUPS.flatMap((group) => group.fields.map((field) => [field.key, field.label]))) as Record<keyof JobFields, string>

/** How a stored field value reads (the budget type is an API value). */
export function fieldValue(key: keyof JobFields, value: string | undefined): string | undefined {
  if (!value) return undefined
  if (key === 'budgetType') return BUDGET_TYPE_LABEL[value as keyof typeof BUDGET_TYPE_LABEL] ?? value
  return value
}

/** The four screenshot slots (ids and order from job-model.ts SECTIONS; its English-mixed hints are not shown). */
export const SECTION_COPY: Record<Section, { title: string; hint: string }> = {
  job: { title: 'Judul & deskripsi', hint: 'Potong hanya area judul dan deskripsi lowongan' },
  jobInfo: { title: 'Info lowongan', hint: 'Anggaran, durasi, tingkat pengalaman, connects' },
  client: { title: 'Info klien', hint: 'Pembayaran, total belanja, rating, lokasi, lowongan diposting' },
  competition: { title: 'Kompetisi', hint: 'Jumlah proposal, wawancara, undangan, waktu posting' },
}

/** The three goals (values from job-model.ts GOALS). */
export const GOAL_COPY: Record<1 | 2 | 3, { label: string; hint: string }> = {
  1: { label: 'Analisis lowongan saja', hint: 'Untuk memutuskan apakah layak dilamar' },
  2: { label: 'Analisis + proposal', hint: 'Proposal hanya ditulis bila keputusannya Lamar atau Pertimbangkan' },
  3: { label: 'Analisis + proposal + peluang menang', hint: 'Termasuk faktor yang menaikkan dan menurunkan peluang' },
}
