// Dummy data for Naya's mock mode (see mock/README.md). Every name, email, company and link here is
// made up. Times are relative to when the page loads, so "today", "2 jam lalu" and overdue cards
// always look current.

import { nayaBrandMarker } from '@repo/shared'
import type { Brand } from '../src/pages/brands/brand-model.ts'
import type { IdeaCheck } from '../src/pages/ideas/idea-model.ts'
import type { Job, JobSettings } from '../src/pages/jobs/job-model.ts'
import type { Video, VideoSettings } from '../src/pages/videos/video-model.ts'
import type { Attachment } from '../src/pages/taskboard/task-labels.ts'
import type { ChecklistItem, NayaPool, OfficeStation, ScheduledJob, Session, TeamComment, TeamPresence, TeamTask } from '../src/types.ts'

/* ---------- Time ---------- */

export const NOW = Date.now()
const pad = (value: number) => String(value).padStart(2, '0')
export const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString()
export const hoursAgo = (hours: number) => minutesAgo(hours * 60)
export const daysAgo = (days: number) => minutesAgo(days * 1440)
/** yyyy-mm-dd in the browser's time zone, `offset` days from today. */
export function localDay(offset = 0): string {
  const date = new Date(NOW + offset * 86_400_000)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
/** A Hermes host timestamp (wall clock, as the cron calendar reads it). */
export const wallClock = (offset: number, time: string) => `${localDay(offset)}T${time}:00+07:00`
/** Fixed UUIDs, so links and markers stay stable between reloads. */
export const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

/* ---------- Who signs in (switch with the MOCK panel at the top of the screen) ---------- */

export type PersonaKey = 'owner' | 'admin' | 'pm' | 'designer' | 'developer'
export interface Persona { id: string; name: string; email: string; role: string; employeeId: string; lead: 'design' | 'development' | null; label: string }
export const PERSONAS: Record<PersonaKey, Persona> = {
  owner: { id: 'u-owner', name: 'Raka Pratama', email: 'raka@digdaya.test', role: 'Owner', employeeId: 'e-raka', lead: null, label: 'Owner' },
  admin: { id: 'u-admin', name: 'Sinta Maharani', email: 'sinta@digdaya.test', role: 'Admin', employeeId: 'e-sinta', lead: null, label: 'Admin' },
  pm: { id: 'u-pm', name: 'Dimas Saputra', email: 'dimas@digdaya.test', role: 'PM', employeeId: 'e-dimas', lead: null, label: 'PM' },
  designer: { id: 'u-designer', name: 'Ayu Lestari', email: 'ayu@digdaya.test', role: 'Employee', employeeId: 'e-ayu', lead: 'design', label: 'Employee · Lead Design' },
  developer: { id: 'u-developer', name: 'Rizky Firmansyah', email: 'rizky@digdaya.test', role: 'Employee', employeeId: 'e-rizky', lead: null, label: 'Employee · Developer' },
}

/* ---------- The human team (employees) and today's standup ---------- */

export interface Person {
  id: string
  name: string
  team: string | null
  lead: string | null
  pool: NayaPool | null
  presence: TeamPresence
  offShift?: boolean
  shift: 'day' | 'night'
  userId: string | null
  tasks: TeamTask[]
}

export const PEOPLE: Person[] = [
  { id: 'e-raka', name: 'Raka Pratama', team: 'Sales & PM', lead: 'pm_sales', pool: 'review', presence: 'working', shift: 'day', userId: 'u-owner', tasks: [
    { title: 'Follow up proposal Klinik Sehat Bersama', status: 'doing' },
    { title: 'Review PRD aplikasi kasir Toko Maju', status: 'doing' },
    { title: 'Call kickoff dengan Kopi Nusantara', status: 'done' },
  ] },
  { id: 'e-sinta', name: 'Sinta Maharani', team: 'Operasional', lead: null, pool: null, presence: 'working', shift: 'day', userId: 'u-admin', tasks: [
    { title: 'Rekap invoice proyek bulan ini', status: 'doing' },
    { title: 'Perpanjang lisensi Figma tim', status: 'done' },
  ] },
  { id: 'e-dimas', name: 'Dimas Saputra', team: 'Sales & PM', lead: 'pm_sales', pool: 'review', presence: 'working', shift: 'day', userId: 'u-pm', tasks: [
    { title: 'Review proposal & pitch deck Toko Maju Jaya', status: 'doing' },
    { title: 'Susun timeline sprint 1 Toko Maju', status: 'doing' },
    { title: 'Kirim 5 proposal Upwork', status: 'done' },
    { title: 'Menunggu brief konten dari Kopi Nusantara', status: 'blocked' },
  ] },
  { id: 'e-nadia', name: 'Nadia Putri', team: 'Sales & PM', lead: 'pm_sales', pool: 'review', presence: 'standby', shift: 'day', userId: null, tasks: [
    { title: 'Standby: eksplorasi prospek dari LinkedIn', status: 'doing' },
  ] },
  { id: 'e-ayu', name: 'Ayu Lestari', team: 'Design', lead: 'design', pool: 'design', presence: 'working', shift: 'day', userId: 'u-designer', tasks: [
    { title: 'Wireframe landing page Kopi Nusantara', status: 'doing' },
    { title: 'Design system Toko Maju: tombol & form', status: 'doing' },
    { title: 'Revisi logo Klinik Sehat Bersama', status: 'done' },
  ] },
  { id: 'e-fajar', name: 'Fajar Hidayat', team: 'Design', lead: 'designer', pool: 'design', presence: 'standby', shift: 'day', userId: null, tasks: [
    { title: 'Eksplorasi ilustrasi untuk post Instagram', status: 'doing' },
  ] },
  { id: 'e-citra', name: 'Citra Anggraini', team: 'Design', lead: 'designer', pool: 'design', presence: 'absent', shift: 'day', userId: null, tasks: [] },
  { id: 'e-bagas', name: 'Bagas Nugroho', team: 'Development', lead: 'development', pool: 'development', presence: 'working', shift: 'day', userId: null, tasks: [
    { title: 'Setup repo & CI Toko Maju POS', status: 'doing' },
    { title: 'Code review PR #42 klinik-sehat-app', status: 'done' },
    { title: 'Akses server staging klien belum diberikan', status: 'blocked' },
  ] },
  { id: 'e-rizky', name: 'Rizky Firmansyah', team: 'Development', lead: 'developer', pool: 'development', presence: 'working', shift: 'day', userId: 'u-developer', tasks: [
    { title: 'Endpoint katalog produk & stok', status: 'doing' },
    { title: 'Login Google di dashboard admin', status: 'done' },
  ] },
  { id: 'e-putri', name: 'Putri Ramadhani', team: 'Development', lead: 'developer', pool: 'development', presence: 'resting', offShift: true, shift: 'night', userId: null, tasks: [
    { title: 'Monitoring deploy malam & backup database', status: 'done' },
  ] },
  { id: 'e-yoga', name: 'Yoga Prasetyo', team: 'Development', lead: 'developer', pool: 'development', presence: 'resting', shift: 'day', userId: null, tasks: [
    { title: 'Fix bug sinkronisasi offline aplikasi kasir', status: 'done' },
    { title: 'Unit test modul transaksi', status: 'done' },
    { title: 'Menunggu data sample dari klien', status: 'blocked' },
  ] },
]

/* ---------- The AI team (Hermes profiles, Claude Code, OpenCode) ---------- */

export const NAYA_AGENTS = [
  { profile: 'naya', displayName: 'Naya', description: 'Lead tim AI: memecah instruksi dan membagi ke agent spesialis.', chatRoles: ['Owner', 'Admin', 'PM'], isLead: true, hasKey: true },
  { profile: 'default', displayName: 'Asisten Umum', description: 'Orkestrator utama: memahami permintaan, mendelegasikan, merangkum hasil.', chatRoles: ['Owner', 'Admin', 'PM', 'Employee'], isLead: false, hasKey: true },
  { profile: 'ceo', displayName: 'CEO', description: 'Strategi dan koordinasi: prioritas bisnis dan eskalasi risiko.', chatRoles: ['Owner', 'Admin'], isLead: false, hasKey: true },
  { profile: 'pm', displayName: 'PM', description: 'Spesifikasi, user story, acceptance criteria, dan rencana tugas.', chatRoles: ['Owner', 'Admin', 'PM'], isLead: false, hasKey: false },
]

export const PROFILES = [
  { name: 'naya', model: 'gemini-3.5-flash', gateway: 'Running' as const },
  { name: 'default', model: 'gemini-3.5-flash-lite', gateway: 'Running' as const },
  { name: 'ceo', model: 'gemini-3.5-flash-lite', gateway: 'Stopped' as const },
  { name: 'pm', model: 'gemini-3.5-flash-lite', gateway: 'Running' as const },
]

const live = (detail: string) => `${detail}; Kanban: available fresh; activity: available fresh`
export function agentStations(): OfficeStation[] {
  const fresh = `Runtime ${new Date().toISOString()}; Kanban ${new Date().toISOString()}`
  return [
    { id: 'naya', name: 'Naya', role: 'Profil Hermes · lead', room: 'Workspace', roomPosition: 'assigned-desk', state: 'Working', seat: 1, currentTask: 'Riset 20 prospek FMCG Jakarta untuk outreach Q1', recentActivity: 'Sesi Kanban aktif (log terakhir 1 menit lalu)', activity: 'Kanban: Riset 20 prospek FMCG Jakarta', provenance: live('Gateway Running (hermes profile list)'), freshness: fresh },
    { id: 'default', name: 'Asisten Umum', role: 'Profil Hermes', room: 'Workspace', roomPosition: 'meeting-area', state: 'Collaborating', seat: 2, currentTask: 'Kalender konten Instagram Januari', recentActivity: 'Chat WhatsApp dengan Dimas (2 menit lalu)', activity: 'Membahas kalender konten dengan Dimas', provenance: live('Gateway Running (hermes profile list)'), freshness: fresh },
    { id: 'ceo', name: 'CEO', role: 'Profil Hermes', room: 'Lounge', roomPosition: 'lounge-seat-3', state: 'Idle', seat: 3, privacy: 'locked', currentTask: 'Tidak ada tugas', recentActivity: 'Tidak ada aktivitas 3 menit terakhir', activity: 'Istirahat · gateway berhenti', provenance: live('Gateway Stopped (hermes profile list)') + '; Naya managed-idle placement policy', freshness: fresh },
    { id: 'pm', name: 'PM', role: 'Profil Hermes', room: 'Workspace', roomPosition: 'review-desk', state: 'Reviewing', seat: 4, currentTask: 'PRD aplikasi kasir Toko Maju Jaya dari transkrip meeting', recentActivity: 'Mereview hasil subtugas (5 menit lalu)', activity: 'Mereview: PRD aplikasi kasir Toko Maju', provenance: live('Gateway Running (hermes profile list)'), freshness: fresh },
    { id: 'claude-code', name: 'Claude Code', role: 'Claude Code', room: 'Workspace', roomPosition: 'assigned-desk', state: 'Working', seat: 5, currentTask: 'Konten: Reels "3 cara UMKM memakai AI"', recentActivity: 'File sesi berubah 1 menit lalu', activity: 'Merender Reels: 3 cara UMKM memakai AI', provenance: '2.1.12 (Claude Code); session files changed in the last 3 minutes (metadata only)', freshness: fresh },
    { id: 'opencode', name: 'OpenCode', role: 'OpenCode', room: 'Workspace', roomPosition: 'offline-station', state: 'Offline', seat: 6, currentTask: 'Tidak ada tugas', recentActivity: 'Tidak ada sesi 3 menit terakhir', activity: '', provenance: 'OpenCode; session messages in the last 3 minutes (opencode.db, metadata only)', freshness: fresh },
  ]
}

export const SESSIONS: Session[] = [
  { id: 's-901', title: 'Riset prospek FMCG Jakarta', preview: 'Menemukan 14 dari 20 perusahaan yang cocok…', lastActive: '1 menit lalu', source: 'kanban', actor: 'naya', active: true },
  { id: 's-900', title: 'WhatsApp · Dimas Saputra', preview: 'Tolong susun kalender konten Januari…', lastActive: '2 menit lalu', source: 'whatsapp', actor: 'default', active: true },
  { id: 's-899', title: 'Review PRD Toko Maju', preview: 'Acceptance criteria modul transaksi perlu…', lastActive: '5 menit lalu', source: 'kanban', actor: 'pm', active: true },
  { id: 's-898', title: 'Cron: ringkasan prospek harian', preview: 'Ringkasan 6 prospek baru terkirim ke PM.', lastActive: '1 jam lalu', source: 'cron', actor: 'naya' },
  { id: 's-897', title: 'Chat dashboard · Raka Pratama', preview: 'Bandingkan dua opsi payment gateway…', lastActive: '3 jam lalu', source: 'api', actor: 'ceo' },
  { id: 's-896', title: 'Laporan kesehatan proyek', preview: 'Semua proyek on track kecuali Klinik Sehat.', lastActive: 'kemarin', source: 'kanban', actor: 'pm' },
]

export const CHANNELS = [
  { name: 'WhatsApp', status: 'Connected' as const },
  { name: 'Telegram', status: 'Configured' as const },
  { name: 'Email', status: 'Configured' as const },
]

export const SKILL_CATEGORIES = { research: 6, writing: 5, design: 3, engineering: 4, ops: 2 }

export const CRON_JOBS: ScheduledJob[] = [
  { id: 'cron-1', name: 'Ringkasan prospek harian', schedule: '0 8 * * 1-5', agent: 'naya', status: 'active', repeat: 'forever', lastRun: wallClock(0, '08:00'), lastRunOk: true, nextRun: wallClock(1, '08:00') },
  { id: 'cron-2', name: 'Pengingat follow-up proposal', schedule: '0 14 * * 1-5', agent: 'naya', status: 'active', repeat: 'forever', lastRun: wallClock(-1, '14:00'), lastRunOk: true, nextRun: wallClock(0, '14:00') },
  { id: 'cron-3', name: 'Cek inbox WhatsApp', schedule: '*/30 * * * *', agent: 'default', status: 'active', repeat: 'forever', lastRun: wallClock(0, '09:30'), lastRunOk: true, nextRun: wallClock(0, '10:00') },
  { id: 'cron-4', name: 'Backup memori agent', schedule: '0 2 * * *', agent: 'default', status: 'active', repeat: 'forever', lastRun: wallClock(0, '02:00'), lastRunOk: false, nextRun: wallClock(1, '02:00') },
  { id: 'cron-5', name: 'Laporan kesehatan proyek', schedule: '0 16 * * 5', agent: 'pm', status: 'active', repeat: 'forever', lastRun: wallClock(-7, '16:00'), lastRunOk: true, nextRun: wallClock(3, '16:00') },
  { id: 'cron-6', name: 'Sinkron kalender konten', schedule: '30 10 * * 2,4', agent: 'pm', status: 'active', repeat: 'forever', overdue: true, lastRun: wallClock(-5, '10:30'), lastRunOk: true, nextRun: wallClock(-1, '10:30') },
  { id: 'cron-7', name: 'Scan tren desain', schedule: 'every 2d', agent: 'naya', status: 'active', repeat: 'forever', lastRun: wallClock(-1, '07:00'), lastRunOk: true, nextRun: wallClock(1, '07:00') },
  { id: 'cron-8', name: 'Rapat strategi mingguan', schedule: '0 9 * * 1', agent: 'ceo', status: 'paused', repeat: 'forever', lastRun: wallClock(-6, '09:00'), lastRunOk: true },
]

export const REPOS = [{ fullName: 'digdaya/toko-maju-pos' }, { fullName: 'digdaya/kopi-nusantara-web' }, { fullName: 'digdaya/klinik-sehat-app' }]

/* ---------- Brand Bible ---------- */

export const BRAND_IDS = { digdaya: '6f1c2a10-4b7e-4c1a-9d2e-1a2b3c4d5e01', kopi: '6f1c2a10-4b7e-4c1a-9d2e-1a2b3c4d5e02', klinik: '6f1c2a10-4b7e-4c1a-9d2e-1a2b3c4d5e03' }

type BrandRecord = Omit<Brand, 'completeness' | 'gaps'>
export const BRANDS: BrandRecord[] = [
  {
    id: BRAND_IDS.digdaya, name: 'Digdaya', isDefault: true, updatedAt: daysAgo(4), updatedBy: 'Raka Pratama',
    legalName: 'PT Digdaya Inovasi Gemilang', tagline: 'Teknologi yang bekerja untuk bisnis Anda',
    positioning: 'Studio produk digital untuk UMKM dan perusahaan menengah: dari riset, desain UI/UX, sampai aplikasi yang siap dipakai tim operasional.',
    toneFormal: 4, toneTechnical: 6, toneWarm: 4, language: 'id', address: 'Bapak / Ibu',
    sampleWriting: 'Kami mulai dari masalah yang paling terasa di lapangan, bukan dari fitur. Setiap sprint selesai dengan sesuatu yang bisa langsung dicoba tim Bapak/Ibu.',
    services: ['Pengembangan aplikasi web', 'Aplikasi mobile', 'Desain UI/UX', 'Otomasi AI'],
    industries: ['Retail & UMKM', 'Kesehatan', 'F&B', 'Logistik'],
    requiredWords: ['solusi yang terukur', 'tim Bapak/Ibu'],
    bannedWords: ['termurah', 'pasti untung', 'revolusioner'],
    claims: [
      { claim: 'Lebih dari 40 proyek selesai sejak 2021', source: 'Rekap proyek internal 2025', status: 'allowed' },
      { claim: 'Rata-rata rating klien 4.9/5 di Upwork', source: 'Profil Upwork agency', status: 'allowed' },
      { claim: 'Menghemat 30% waktu operasional klien', source: '', status: 'needs_proof' },
      { claim: 'Dipercaya Klinik Sehat Bersama', source: 'Kontrak 2025', status: 'per_client' },
    ],
    colors: ['#1F6FEB', '#0B1F3A', '#F5B700', '#F4F6FA'], fonts: 'Plus Jakarta Sans (judul), Inter (teks)', logoUrl: 'https://digdaya.test/brand/logo.svg',
    visualNotes: 'Banyak ruang putih, ilustrasi isometrik sederhana, foto tim asli (bukan stok).',
    documents: [{ label: 'Company profile 2026', url: 'https://digdaya.test/docs/company-profile.pdf' }, { label: 'Studi kasus Toko Maju POS', url: 'https://digdaya.test/case/toko-maju' }],
  },
  {
    id: BRAND_IDS.kopi, name: 'Kopi Nusantara', isDefault: false, updatedAt: daysAgo(1), updatedBy: 'Dimas Saputra',
    legalName: '', tagline: 'Seduhan asli dari kebun nusantara',
    positioning: 'Kedai kopi spesialti dengan biji dari petani lokal, untuk anak muda kota yang peduli asal-usul kopinya.',
    toneFormal: 8, toneTechnical: 7, toneWarm: 2, language: 'id', address: 'Nama depan', sampleWriting: '',
    services: ['Kopi spesialti', 'Kelas barista', 'Biji kopi kemasan'], industries: ['F&B'],
    requiredWords: [], bannedWords: ['murahan'],
    claims: [{ claim: 'Biji kopi dari 12 daerah di Indonesia', source: '', status: 'needs_proof' }],
    colors: ['#6B3E26', '#E8D5B7'], fonts: '', logoUrl: '', visualNotes: 'Tekstur kertas daur ulang, foto close-up biji kopi.', documents: [],
  },
  {
    id: BRAND_IDS.klinik, name: 'Klinik Sehat Bersama', isDefault: false, updatedAt: daysAgo(12), updatedBy: 'Sinta Maharani',
    legalName: '', tagline: 'Sehat lebih dekat', positioning: '',
    toneFormal: 2, toneTechnical: 5, toneWarm: 3, language: 'id', address: 'Bapak / Ibu', sampleWriting: '',
    services: ['Klinik umum', 'Telekonsultasi'], industries: [], requiredWords: [], bannedWords: [], claims: [],
    colors: [], fonts: '', logoUrl: '', visualNotes: '', documents: [],
  },
]

/**
 * Scenario "Ramai": twelve more brands (fifteen in all) for the rail and the phone picker, from nearly empty to
 * complete, with an 80-character name (the API's maximum) and a 50-character name without a space.
 */
export function crowdBrands(): BrandRecord[] {
  const base = { legalName: '', tagline: '', positioning: '', toneFormal: 5, toneTechnical: 5, toneWarm: 5, language: 'id' as const, address: 'Anda' as const, sampleWriting: '',
    services: [], industries: [], requiredWords: [], bannedWords: [], claims: [], colors: [], fonts: '', logoUrl: '', visualNotes: '', documents: [], isDefault: false, updatedBy: 'Dimas Saputra' }
  const names = [
    'PT Sinar Harapan Nusantara Logistik & Distribusi Terpadu Wilayah Indonesia Timur',
    'KlinikGigiSehatSentosaMandiriBersamaSejahteraAbadi',
    'Toko Maju POS', 'Batik Sekar Jagad', 'Rumah Makan Padang Sederhana', 'Akademi Coding Remaja',
    'Wisata Lombok Lestari', 'Koperasi Tani Makmur', 'Studio Foto Cahaya', 'Laundry Kilat 24 Jam',
    'Bengkel Motor Jaya Abadi', 'Properti Griya Asri',
  ]
  return names.map((name, index) => ({
    ...base,
    id: `6f1c2a10-4b7e-4c1a-9d2e-1a2b3c4d5f${String(index + 10).padStart(2, '0')}`,
    name,
    updatedAt: daysAgo(index + 2),
    // Some are filled in so the completeness spreads across the list.
    ...(index % 3 === 0 ? { tagline: `${name}: dekat dengan pelanggan`, positioning: 'Usaha lokal yang tumbuh bersama komunitasnya.', services: ['Layanan utama'], industries: ['UMKM'] } : {}),
    ...(index % 4 === 0 ? { colors: ['#0F766E', '#F59E0B'], fonts: 'Inter', logoUrl: 'https://digdaya.test/brand/placeholder.svg', bannedWords: ['termurah'] } : {}),
    ...(index === 2 ? { claims: [{ claim: 'Dipakai 120 toko', source: 'Dasbor penjualan 2026', status: 'allowed' as const }], documents: [{ label: 'Profil usaha', url: 'https://digdaya.test/docs/toko-maju.pdf' }], sampleWriting: 'Halo Kak, terima kasih sudah mampir.', legalName: 'CV Toko Maju' } : {}),
  }))
}

/* ---------- Kanban cards (Hermes side) and their human half (daily side) ---------- */

export interface TaskRecord {
  id: string
  board: string
  title: string
  status: string
  assignee?: string
  priority?: number
  /** Hermes' private flag; the list (`GET tasks`) passes it on as Task.private. */
  private?: boolean
  body: string
  result?: string
  lastError?: string
  createdAt: string
  createdBy: string
  startedAt?: string
  completedAt?: string
  model?: string
  skills: string[]
  parents: string[]
  children: string[]
  comments: { author: string; body: string; createdAt?: string }[]
  pic: string | null
  picPool: NayaPool | null
  picGroup: 'design' | 'development' | null
  nextStep: 'design' | 'development' | 'none' | null
  nextPic: string | null
  continuesFrom: string | null
  continuedTo: string | null
  continuedStep: 'design' | 'development' | null
  items: ChecklistItem[]
  teamComments: TeamComment[]
  attachments: (Attachment & { content: string })[]
  exportInfo?: { tables: number; slides: number }
  /** Arsip, as daily keeps it (naya_cards): when, who (by name) and the status the card had then. */
  archivedAt?: string
  archivedBy?: string
  archivedFrom?: string
}

const kopi = nayaBrandMarker({ id: BRAND_IDS.kopi, name: 'Kopi Nusantara' })
const digdaya = nayaBrandMarker({ id: BRAND_IDS.digdaya, name: 'Digdaya' })
export const SAMPLE_IMAGE = `${uid(7001).replace(/^0{8}/, '7a1b2c3d')}.png`

export function item(id: string, title: string, agent: string | null, pic: string | null, status: ChecklistItem['status'], extra: Partial<ChecklistItem> = {}): ChecklistItem {
  const handedAt = extra.handedAt ?? hoursAgo(5)
  return { id, title, agent, sourceTaskId: null, picEmployeeId: pic, status, note: null, version: 1, decidedAt: status === 'in_progress' ? null : hoursAgo(2), handedAt, updatedAt: hoursAgo(2), ...extra }
}

export function task(fields: Partial<TaskRecord> & Pick<TaskRecord, 'id' | 'title' | 'status' | 'body'>): TaskRecord {
  return {
    board: 'default', createdAt: daysAgo(1), createdBy: 'Dimas Saputra', model: 'gemini-3.5-flash', skills: [], parents: [], children: [], comments: [],
    pic: null, picPool: 'review', picGroup: null, nextStep: null, nextPic: null, continuesFrom: null, continuedTo: null, continuedStep: null,
    items: [], teamComments: [], attachments: [],
    ...fields,
  }
}

const PROPOSAL_RESULT = `## Ringkasan
Toko Maju Jaya (6 cabang, Surabaya) butuh aplikasi kasir yang tetap jalan saat internet putus dan stok yang sinkron antarcabang.

## Ruang lingkup
1. Aplikasi kasir (Android tablet) dengan mode offline
2. Dashboard admin web: produk, stok, laporan penjualan
3. Integrasi QRIS dan printer struk Bluetooth

## Estimasi biaya
| Modul | Durasi | Biaya (Rp) |
|---|---|---|
| Aplikasi kasir offline-first | 6 minggu | 96.000.000 |
| Dashboard admin & laporan | 4 minggu | 64.000.000 |
| Integrasi QRIS & printer | 2 minggu | 28.000.000 |
| **Total** | **12 minggu** | **188.000.000** |

## Timeline
| Fase | Minggu |
|---|---|
| Discovery & desain | 1–3 |
| Sprint pengembangan | 4–10 |
| UAT & go-live | 11–12 |

Pitch deck 10 slide terlampir (unduh sebagai PowerPoint).`

const PRD_RESULT = `## Tujuan produk
Kasir di 6 cabang bisa bertransaksi tanpa internet; pemilik melihat omzet semua cabang sore harinya.

## User stories (MVP)
- Sebagai **kasir**, saya bisa mencatat transaksi saat offline agar antrean tidak berhenti.
- Sebagai **kepala toko**, saya bisa melihat stok menipis agar bisa memesan ulang.
- Sebagai **pemilik**, saya bisa melihat omzet per cabang per hari.

## Acceptance criteria: transaksi offline
| # | Kriteria |
|---|---|
| 1 | Transaksi tersimpan lokal dan tersinkron ≤ 1 menit setelah online |
| 2 | Tidak ada transaksi ganda saat sinkron ulang |
| 3 | Struk tetap tercetak saat offline |

## Backlog prioritas
1. Transaksi & pembayaran tunai/QRIS
2. Sinkronisasi offline
3. Manajemen produk & stok
4. Laporan harian`

const LANDING_RESULT = `## Struktur halaman
1. **Hero**: foto close-up seduhan V60, headline "Seduhan asli dari kebun nusantara", CTA "Pesan biji kopi".
2. **Asal-usul**: peta 12 daerah asal biji (klaim butuh bukti, ditandai).
3. **Menu & kelas barista**
4. **Testimoni** (menunggu izin pelanggan)
5. **Lokasi & jam buka**

## Design token
| Token | Nilai |
|---|---|
| color.primary | #6B3E26 |
| color.surface | #E8D5B7 |
| font.heading | Fraunces 600 |
| radius.card | 16px |`

const RESEARCH_RESULT = `## Kompetitor aplikasi kasir UMKM
| Aplikasi | Harga/bulan | Offline | Multi-cabang | Catatan |
|---|---|---|---|---|
| Kasir A | Rp99.000 | Ya | Paket Pro | Laporan terbatas |
| Kasir B | Rp149.000 | Tidak | Ya | UI rumit menurut ulasan |
| Kasir C | Gratis + add-on | Ya | Tidak | Iklan di struk |

## Peluang
- Belum ada yang kuat di **sinkron stok antarcabang** untuk toko 3–10 cabang.
- Ulasan pengguna paling banyak mengeluhkan **printer struk** yang sering putus.`

const REPORT_RESULT = `## Status proyek minggu ini
| Proyek | Status | Progres | Catatan |
|---|---|---|---|
| Toko Maju POS | 🟢 On track | 35% | Sprint 1 selesai |
| Kopi Nusantara Web | 🟢 On track | 20% | Wireframe direview |
| Klinik Sehat App | 🟡 Risiko | 70% | Menunggu akses server staging |

## Risiko
- Akses staging Klinik Sehat belum diberikan (3 hari). Eskalasi ke klien hari Senin.`

const SCRIPT_RESULT = `## Reels 1 · "Chat pelanggan jam 2 pagi"
**Hook (0–3 dtk):** "Pelanggan chat jam 2 pagi, siapa yang jawab?"
**Isi:** AI membalas pertanyaan stok dan harga, lalu meneruskan ke admin di pagi hari.
**CTA:** "Coba gratis 14 hari."

## Reels 2 · "Balas 100 chat dalam 1 menit"
## Reels 3 · "Template balasan yang tetap terasa manusiawi"`

export function initialTasks(): TaskRecord[] {
  return [
    task({ id: 't_101', title: 'Riset 20 prospek FMCG Jakarta untuk outreach Q1', status: 'running', assignee: 'naya-1a', priority: 3, startedAt: minutesAgo(18), createdAt: hoursAgo(1), pic: 'e-dimas', nextStep: 'none', children: ['t_106'],
      body: `Cari 20 perusahaan FMCG skala menengah di Jabodetabek yang belum punya aplikasi distribusi sendiri.\n\n- Kolom: nama, website, ukuran, alasan cocok, kontak publik\n- Prioritaskan yang aktif rekrut tim IT\n\n${digdaya}`,
      comments: [{ author: 'naya-1a', body: 'Mulai riset. 14 dari 20 perusahaan sudah terverifikasi websitenya.', createdAt: minutesAgo(9) }] }),
    task({ id: 't_102', title: 'Proposal & pitch deck aplikasi kasir Toko Maju Jaya', status: 'review', assignee: 'naya-2a', priority: 3, createdAt: daysAgo(2), startedAt: daysAgo(2), pic: 'e-dimas', nextStep: 'development', body: `Susun proposal dan pitch deck 10 slide untuk Toko Maju Jaya dari catatan meeting discovery.\n\n${digdaya}`, result: PROPOSAL_RESULT, exportInfo: { tables: 2, slides: 10 },
      items: [
        item('ci-1021', 'Struktur proposal & ruang lingkup', 'naya-2a', 'e-dimas', 'done'),
        item('ci-1022', 'Estimasi biaya & timeline', 'naya-2a', 'e-dimas', 'in_progress'),
        item('ci-1023', 'Pitch deck 10 slide', 'naya-2a', 'e-raka', 'in_progress'),
      ],
      comments: [{ author: 'naya-2a', body: 'Draf proposal dan deck siap. Estimasi biaya memakai rate standar 2026.', createdAt: hoursAgo(5) }],
      teamComments: [
        { id: 'tc-1', author: 'Raka Pratama', body: 'Harga modul QRIS kayaknya bisa ditekan, kita punya modul dari proyek Klinik Sehat.', createdAt: hoursAgo(4) },
        { id: 'tc-2', author: 'Dimas Saputra', body: 'Setuju, saya minta revisi di item estimasi. @Bagas tolong cek estimasi sprint-nya.', createdAt: hoursAgo(3) },
      ],
      attachments: [
        { id: 1, filename: 'proposal-toko-maju.md', size: 2840, contentType: 'text/markdown', uploadedBy: 'naya-2a', createdAt: hoursAgo(5), content: PROPOSAL_RESULT },
        { id: 2, filename: 'estimasi-biaya.csv', size: 312, contentType: 'text/csv', uploadedBy: 'naya-2a', createdAt: hoursAgo(5), content: 'modul,durasi_minggu,biaya_rp\nAplikasi kasir offline-first,6,96000000\nDashboard admin & laporan,4,64000000\nIntegrasi QRIS & printer,2,28000000\n' },
      ] }),
    task({ id: 't_103', title: 'PRD aplikasi kasir Toko Maju Jaya dari transkrip meeting', status: 'review', assignee: 'naya-2b', priority: 2, createdAt: daysAgo(4), startedAt: daysAgo(4), createdBy: 'Raka Pratama', pic: 'e-raka', nextStep: 'development', nextPic: 'e-bagas', body: 'Ubah transkrip meeting discovery (terlampir di komentar) menjadi PRD: user stories, acceptance criteria, dan backlog MVP.', result: PRD_RESULT, exportInfo: { tables: 1, slides: 0 },
      items: [
        item('ci-1031', 'User stories & acceptance criteria', 'naya-2b', 'e-raka', 'in_progress', { version: 2, handedAt: daysAgo(3), note: `Tambahkan skenario retur barang dan diskon member.\n\nGambar terlampir: [gambar:${SAMPLE_IMAGE}]` }),
        item('ci-1032', 'Backlog prioritas MVP', 'naya-2b', 'e-rizky', 'in_progress', { handedAt: daysAgo(3) }),
      ],
      comments: [
        { author: 'naya-2b', body: 'PRD v1 selesai dari transkrip 47 menit.', createdAt: daysAgo(3.5) },
        { author: 'naya-2b', body: 'PRD v2: skenario retur dan diskon member ditambahkan sesuai feedback.', createdAt: daysAgo(3) },
      ] }),
    task({ id: 't_104', title: 'Desain ulang landing page Kopi Nusantara', status: 'review', assignee: 'naya-3a', priority: 2, createdAt: daysAgo(1), startedAt: hoursAgo(20), picGroup: 'design', picPool: 'design', nextStep: 'design', body: `Landing page baru untuk kampanye biji kopi kemasan. Fokus mobile.\n\n${kopi}`, result: LANDING_RESULT, exportInfo: { tables: 1, slides: 0 },
      items: [
        item('ci-1041', 'Wireframe hero & struktur halaman', 'naya-3a', null, 'in_progress', { handedAt: hoursAgo(6) }),
        item('ci-1042', 'Design token warna & tipografi', 'naya-3b', 'e-ayu', 'done', { handedAt: hoursAgo(6) }),
      ],
      teamComments: [{ id: 'tc-3', author: 'Ayu Lestari', body: 'Token warnanya oke, tapi font heading mau saya coba alternatif yang lebih tebal.', createdAt: hoursAgo(2) }] }),
    task({ id: 't_105', title: 'Laporan kesehatan proyek mingguan', status: 'done', assignee: 'naya-2c', priority: 1, createdAt: daysAgo(2), startedAt: daysAgo(2), completedAt: daysAgo(1), createdBy: 'Raka Pratama', pic: 'e-raka', nextStep: 'none', body: 'Rangkum status semua proyek aktif minggu ini dari Kanban dan standup.', result: REPORT_RESULT, exportInfo: { tables: 1, slides: 0 },
      items: [item('ci-1051', 'Laporan status & risiko', 'naya-2c', 'e-raka', 'done', { handedAt: daysAgo(1.5), decidedAt: daysAgo(1) })] }),
    task({ id: 't_106', title: 'Hook email cold outreach untuk 20 prospek FMCG', status: 'todo', assignee: 'naya-1c', priority: 2, createdAt: hoursAgo(1), parents: ['t_101'], body: 'Tulis 3 variasi hook email per segmen dari hasil riset prospek.', nextStep: 'none' }),
    task({ id: 't_107', title: 'Spesifikasi teknis integrasi pembayaran QRIS', status: 'blocked', assignee: 'naya-3a', priority: 3, createdAt: daysAgo(1), startedAt: hoursAgo(22), nextStep: 'development',
      lastError: 'Agent butuh dokumentasi API payment gateway yang dipakai klien (Midtrans atau Xendit?) sebelum menulis spesifikasi webhook.',
      body: 'Spesifikasi teknis integrasi QRIS untuk aplikasi kasir Toko Maju: alur pembayaran, webhook, rekonsiliasi.',
      comments: [{ author: 'naya-3a', body: 'BLOCKED: Payment gateway klien belum diketahui. Mohon jawab: Midtrans atau Xendit?', createdAt: hoursAgo(21) }] }),
    task({ id: 't_108', title: 'Studi kasus proyek Klinik Sehat Bersama untuk website', status: 'blocked', assignee: 'naya-5a', priority: 1, createdAt: daysAgo(3), startedAt: daysAgo(3), createdBy: 'Raka Pratama', pic: 'e-raka', nextStep: 'none',
      body: 'Tulis studi kasus 600 kata untuk halaman portofolio.', result: '## Studi kasus: Klinik Sehat Bersama\nDraf awal dengan angka penurunan antrean 40%…',
      items: [item('ci-1081', 'Draf studi kasus', 'naya-5a', 'e-raka', 'rejected', { note: 'Data klien belum boleh dipublikasikan sebelum ada izin tertulis.', handedAt: daysAgo(2) })],
      comments: [
        { author: 'naya-5a', body: 'Draf studi kasus selesai.', createdAt: daysAgo(2) },
        { author: 'naya', body: 'BLOCKED: [Ditolak oleh Raka Pratama] Data klien belum boleh dipublikasikan sebelum ada izin tertulis.', createdAt: daysAgo(1.8) },
      ] }),
    task({ id: 't_109', title: 'Requirement desain dashboard admin Toko Maju', status: 'triage', priority: 2, createdAt: hoursAgo(3), continuesFrom: 't_110', picPool: 'design', nextStep: 'design', body: 'Lanjutan dari riset kompetitor: susun design requirement dashboard admin (laporan penjualan, stok, multi-cabang).' }),
    task({ id: 't_110', title: 'Riset kompetitor aplikasi kasir UMKM', status: 'done', assignee: 'naya-4b', priority: 2, createdAt: daysAgo(3), startedAt: daysAgo(3), completedAt: hoursAgo(4), pic: 'e-dimas', nextStep: 'design', continuedTo: 't_109', continuedStep: 'design', body: 'Bandingkan 3 aplikasi kasir populer untuk UMKM: harga, fitur offline, multi-cabang.', result: RESEARCH_RESULT, exportInfo: { tables: 1, slides: 0 },
      items: [item('ci-1101', 'Tabel perbandingan & peluang', 'naya-4b', 'e-dimas', 'done', { handedAt: hoursAgo(8), decidedAt: hoursAgo(4) })] }),
    task({ id: 't_111', title: 'Boilerplate backend API Toko Maju (Hono + Postgres)', status: 'ready', assignee: 'claude', priority: 1, createdAt: hoursAgo(6), pic: 'e-rizky', picPool: 'development', nextStep: 'none', body: 'Siapkan boilerplate: auth, struktur modul, migrasi awal, CI.' }),
    task({ id: 't_112', title: 'Riset harga kompetitor 2025', status: 'archived', assignee: 'naya-1a', priority: 0, createdAt: daysAgo(40), completedAt: daysAgo(38), nextStep: 'none', body: 'Arsip riset lama.', archivedAt: daysAgo(36), archivedBy: 'Raka Pratama', archivedFrom: 'done' }),
    task({ id: 't_113', title: 'Tren desain UI dashboard SaaS 2027', status: 'scheduled', assignee: 'naya-4a', priority: 1, createdAt: hoursAgo(2), picPool: 'design', nextStep: 'none', body: 'Kumpulkan 10 referensi tren dashboard SaaS terbaru untuk tim desain.' }),
    ...reviewCases(),
    ...archivedCases(),
    task({ id: 't_201', board: 'marketing', title: 'Kalender konten Instagram Januari', status: 'running', assignee: 'naya-5d', priority: 2, createdAt: hoursAgo(5), startedAt: hoursAgo(1), pic: 'e-nadia', nextStep: 'design', body: `30 ide konten Instagram Januari, campuran edukasi dan promo.\n\n${digdaya}` }),
    task({ id: 't_202', board: 'marketing', title: 'Artikel SEO: cara UMKM memilih aplikasi kasir', status: 'review', assignee: 'naya-5b', priority: 2, createdAt: daysAgo(1), startedAt: daysAgo(1), pic: 'e-nadia', nextStep: 'none', body: `Artikel 1.000 kata, keyword utama "aplikasi kasir UMKM".\n\n${digdaya}`, result: '## Cara UMKM Memilih Aplikasi Kasir\n\nMemilih aplikasi kasir bukan soal fitur terbanyak, tapi soal yang paling sering dipakai kasir Anda setiap hari…', exportInfo: { tables: 0, slides: 0 },
      items: [
        item('ci-2021', 'Draf artikel 1.000 kata', 'naya-5b', 'e-nadia', 'in_progress', { handedAt: hoursAgo(3) }),
        item('ci-2022', 'Meta description & keyword', 'naya-5b', 'e-nadia', 'feedback', { note: 'Keyword turunan kurang: tambahkan "aplikasi kasir offline".', handedAt: hoursAgo(3) }),
      ] }),
    task({ id: 't_203', board: 'marketing', title: 'Naskah 3 video Reels: AI untuk balas chat pelanggan', status: 'done', assignee: 'naya-5c', priority: 1, createdAt: daysAgo(3), startedAt: daysAgo(3), completedAt: daysAgo(2), pic: 'e-nadia', nextStep: 'none', body: 'Tiga naskah Reels 30 detik.', result: SCRIPT_RESULT, exportInfo: { tables: 0, slides: 0 },
      items: [item('ci-2031', 'Tiga naskah Reels', 'naya-5c', 'e-nadia', 'done', { handedAt: daysAgo(2.5), decidedAt: daysAgo(2) })] }),
    task({ id: 't_204', board: 'marketing', title: 'Paket visual post promo akhir tahun', status: 'triage', priority: 1, createdAt: minutesAgo(25), body: 'Lima visual feed untuk promo diskon 20% paket website.' }),
  ]
}

/* ---------- Arsip ---------- */

/**
 * The Arsip column's cards besides t_112: a finished design card of Ayu's (the Employee sees it read only), a split
 * card archived with its unfinished part (Pulihkan brings both back), and a Marketing card archived from review.
 */
function archivedCases(): TaskRecord[] {
  const split = daysAgo(2)
  return [
    task({ id: 't_130', title: 'Moodboard kemasan Kopi Nusantara (versi pertama)', status: 'archived', assignee: 'naya-3a', priority: 1, createdAt: daysAgo(12), startedAt: daysAgo(12), completedAt: daysAgo(10), pic: 'e-ayu', picPool: 'design', nextStep: 'none', archivedAt: daysAgo(6), archivedBy: 'Dimas Saputra', archivedFrom: 'done',
      body: `Moodboard awal kemasan; diganti arah visual baru setelah rapat klien.\n\n${kopi}`, result: '## Moodboard\nTiga arah visual: tradisional, modern minimal, dan retro.', exportInfo: { tables: 0, slides: 0 },
      items: [item('ci-1301', 'Tiga arah moodboard', 'naya-3a', 'e-ayu', 'done', { handedAt: daysAgo(10.5), decidedAt: daysAgo(10) })] }),
    task({ id: 't_131', title: 'Riset pasar kopi kemasan Jawa Timur', status: 'archived', priority: 1, createdAt: daysAgo(4), parents: ['t_132'], pic: 'e-dimas', nextStep: 'none', archivedAt: split, archivedBy: 'Dimas Saputra', archivedFrom: 'todo',
      body: 'Dipecah jadi survei harga dan wawancara toko; ditunda sampai klien memastikan wilayah.',
      comments: [{ author: 'Dimas Saputra (PM)', body: '[Diarsipkan oleh Dimas Saputra (PM)] Ikut diarsipkan: #t_132', createdAt: split }] }),
    task({ id: 't_132', title: 'Survei harga kopi kemasan di 20 toko', status: 'archived', assignee: 'naya-1a', priority: 1, createdAt: daysAgo(4), children: ['t_131'], nextStep: 'none', archivedAt: split, archivedBy: 'Dimas Saputra', archivedFrom: 'ready',
      body: 'Bagian dari riset pasar kopi kemasan Jawa Timur.' }),
    task({ id: 't_205', board: 'marketing', title: 'Draf newsletter promo Desember', status: 'archived', assignee: 'naya-5b', priority: 0, createdAt: daysAgo(9), startedAt: daysAgo(9), pic: 'e-nadia', nextStep: 'none', archivedAt: daysAgo(3), archivedBy: 'Sinta Maharani', archivedFrom: 'review',
      body: `Newsletter promo akhir tahun; promonya dibatalkan.\n\n${digdaya}`, result: '## Newsletter Desember\nSubjek: Tutup tahun dengan website baru.', exportInfo: { tables: 0, slides: 0 },
      items: [item('ci-2051', 'Draf newsletter', 'naya-5b', 'e-nadia', 'in_progress', { handedAt: daysAgo(8) })] }),
  ]
}

/* ---------- Review cases for the redesign (NAYA_REDESIGN_RULES.md §3.6) ---------- */

const AUDIT_SCREENS = ['login', 'kasir', 'pembayaran', 'struk', 'stok', 'laporan', 'pelanggan', 'pengaturan']
const DS_COMPONENTS = ['tombol', 'input', 'kartu produk', 'badge', 'navigasi', 'modal', 'toast', 'tabel']

const AUDIT_RESULT = `## Ringkasan audit
23 temuan di 8 layar; 5 kritis menghambat transaksi.

| Layar | Temuan | Kritis |
|---|---|---|
| Kasir | 5 | 2 |
| Pembayaran | 4 | 2 |
| Stok | 3 | 1 |`

const DS_RESULT = `## Komponen dasar
Delapan komponen dengan varian, state, dan token warna kemasan baru.

| Komponen | Varian | State |
|---|---|---|
| Tombol | 3 | 5 |
| Kartu produk | 2 | 3 |`

/**
 * Cards the redesign must be reviewable against: a checklist at 0/8 and at 8/8, the blocked kinds
 * (agent failed = lastError; held with a question; rejected is t_108), a private card and a very long
 * title. Ayu (design) and Rizky (development) each see a review card with their own items and a
 * blocked card.
 */
function reviewCases(): TaskRecord[] {
  return [
    task({ id: 't_120', title: 'Audit UX 8 layar utama aplikasi kasir Toko Maju', status: 'review', assignee: 'naya-3a', priority: 3, createdAt: daysAgo(1), startedAt: hoursAgo(20), pic: 'e-ayu', picPool: 'design', nextStep: 'development',
      body: 'Audit heuristik 8 layar utama aplikasi kasir. Untuk tiap layar: temuan, tingkat keparahan, dan usulan perbaikan.', result: AUDIT_RESULT, exportInfo: { tables: 1, slides: 0 },
      items: AUDIT_SCREENS.map((screen, index) => item(`ci-120${index + 1}`, `Layar ${screen}`, 'naya-3a', index < 5 ? 'e-ayu' : 'e-fajar', 'in_progress', { handedAt: hoursAgo(3) })),
      comments: [{ author: 'naya-3a', body: 'Audit 8 layar selesai: 23 temuan, 5 di antaranya kritis.', createdAt: hoursAgo(3) }] }),
    task({ id: 't_121', title: 'Moodboard kampanye Ramadan Kopi Nusantara', status: 'blocked', assignee: 'naya-3a', priority: 2, createdAt: daysAgo(1), startedAt: hoursAgo(9), pic: 'e-ayu', picPool: 'design', nextStep: 'design',
      body: `Moodboard 12 referensi visual untuk kampanye Ramadan: warna, tipografi, gaya foto produk.\n\n${kopi}`,
      comments: [
        { author: 'naya-3a', body: 'Mulai mengumpulkan referensi.', createdAt: hoursAgo(9) },
        { author: 'naya-3a', body: 'BLOCKED: Perlu keputusan sebelum lanjut: palet mengikuti kemasan lama (cokelat-krem) atau kemasan baru (hijau zaitun)?', createdAt: hoursAgo(8) },
      ] }),
    task({ id: 't_122', title: 'Migrasi skema database stok multi-cabang Toko Maju', status: 'blocked', assignee: 'claude', priority: 3, createdAt: hoursAgo(7), startedAt: hoursAgo(6), pic: 'e-rizky', picPool: 'development', nextStep: 'none',
      lastError: 'Run gagal setelah 3 percobaan: `bun run db:migrate` keluar dengan kode 1 — relation "branches" does not exist (migrasi 0007_stock_per_branch.sql).',
      body: 'Tambahkan tabel stok per cabang, pindahkan stok lama ke cabang utama, lalu perbarui query laporan stok.',
      comments: [{ author: 'claude', body: 'Mulai mengerjakan.', createdAt: hoursAgo(6) }] }),
    task({ id: 't_123', title: 'Design system komponen dasar Kopi Nusantara', status: 'done', assignee: 'naya-3b', priority: 2, createdAt: daysAgo(3), startedAt: daysAgo(3), completedAt: hoursAgo(5), pic: 'e-ayu', picPool: 'design', nextStep: 'development',
      body: `Komponen dasar untuk website baru: ${DS_COMPONENTS.join(', ')}.\n\n${kopi}`, result: DS_RESULT, exportInfo: { tables: 1, slides: 0 },
      items: DS_COMPONENTS.map((name, index) => item(`ci-123${index + 1}`, `Komponen ${name}`, 'naya-3b', 'e-ayu', 'done', { handedAt: daysAgo(1), decidedAt: hoursAgo(5) })) }),
    task({ id: 't_124', title: 'Negosiasi kontrak retainer Klinik Sehat Bersama 2027', status: 'running', assignee: 'naya-2a', priority: 3, private: true, createdAt: hoursAgo(2), startedAt: minutesAgo(40), createdBy: 'Raka Pratama', pic: 'e-raka', nextStep: 'none',
      body: 'Siapkan tiga opsi paket retainer (harga, SLA, ruang lingkup) dan argumen negosiasinya. Rahasia manajemen.' }),
    task({ id: 't_125', title: 'Analisis funnel akuisisi pelanggan B2B dari LinkedIn, webinar, dan referral partner Q1 2027 plus rekomendasi anggaran per kanal — sumber laporan_funnel_akuisisi_b2b_q1_2027_final_revisi_v3.xlsx', status: 'todo', assignee: 'naya-1a', priority: 1, createdAt: hoursAgo(4), pic: 'e-dimas', nextStep: 'none',
      body: 'Baca laporan funnel terlampir, hitung konversi per kanal, dan usulkan alokasi anggaran Q2.' }),
  ]
}

/* ---------- Scenario "Ramai": many cards in every column (mock/scenario.ts) ---------- */

const CROWD_TOPICS = ['Riset kompetitor', 'Draf proposal', 'Wireframe', 'Naskah video', 'Artikel SEO', 'Laporan mingguan', 'Spesifikasi API', 'Copy landing page', 'Analisis penjualan', 'Kalender konten']
const CROWD_CLIENTS = ['Toko Maju Jaya', 'Kopi Nusantara', 'Klinik Sehat Bersama', 'Batik Lestari', 'Logistik Cepat', 'Sekolah Pelita']
const CROWD_STATUS = ['triage', 'todo', 'scheduled', 'ready', 'running', 'running', 'blocked', 'review', 'review', 'review', 'done', 'done']
const CROWD_AGENTS = ['naya-1a', 'naya-2a', 'naya-3a', 'naya-5c', 'naya-5b', 'naya-2c', 'naya-2b', 'naya-3b', 'naya-4b', 'naya-5d']
const CROWD_PICS: (string | null)[] = ['e-dimas', 'e-raka', 'e-nadia', 'e-ayu', 'e-rizky', 'e-bagas', 'e-fajar', null]

/** 36 deterministic cards (t_901…t_936): every status, both boards, blocked of each kind, some private. */
export function crowdTasks(): TaskRecord[] {
  return Array.from({ length: 36 }, (_, index) => {
    const status = CROWD_STATUS[index % CROWD_STATUS.length]!
    const topic = CROWD_TOPICS[index % CROWD_TOPICS.length]!
    const client = CROWD_CLIENTS[index % CROWD_CLIENTS.length]!
    const agent = CROWD_AGENTS[index % CROWD_AGENTS.length]!
    const id = `t_${901 + index}`
    const group = index % 11 === 10 ? 'development' as const : null
    const pic = group ? null : (CROWD_PICS[index % CROWD_PICS.length] ?? null)
    const decided = status === 'review' || status === 'done'
    const items = decided
      ? Array.from({ length: 1 + (index % 4) }, (_, n) => item(`ci-${901 + index}-${n + 1}`, `Bagian ${n + 1}: ${topic}`, agent, pic, status === 'done' || (n === 0 && index % 3 === 0) ? 'done' : 'in_progress', { handedAt: hoursAgo(2 + n + (index % 5) * 12) }))
      : []
    // Blocked cards are #7, #19 and #31: one agent failure, one rejection, one question.
    const blockedKind = Math.floor(index / CROWD_STATUS.length) % 3
    const comments = status !== 'blocked' ? [] : [{
      author: blockedKind === 1 ? 'naya' : agent, createdAt: hoursAgo(3),
      body: blockedKind === 1 ? `BLOCKED: [Ditolak oleh Dimas Saputra] Data ${client} belum boleh dipakai.` : `BLOCKED: Perlu jawaban: target audiens ${client} B2B atau B2C?`,
    }]
    return task({
      id, board: index % 5 === 4 ? 'marketing' : 'default', title: `${topic} ${client} (${index + 1})`, status, priority: index % 4,
      ...(status === 'triage' ? {} : { assignee: agent }),
      ...(index % 9 === 0 ? { private: true } : {}),
      ...(status === 'blocked' && blockedKind === 0 ? { lastError: `Run gagal: batas waktu 15 menit terlampaui saat memanggil tool web_fetch (${client}).` } : {}),
      createdAt: hoursAgo(1 + index), ...(['triage', 'todo', 'scheduled', 'ready'].includes(status) ? {} : { startedAt: hoursAgo(index % 7 + 1) }),
      ...(status === 'done' ? { completedAt: hoursAgo(index % 6 + 1) } : {}),
      pic, picGroup: group, picPool: group ?? 'review', nextStep: 'none',
      body: `Kartu contoh skenario "Ramai": ${topic.toLowerCase()} untuk ${client}.`, items, comments,
      ...(decided ? { result: `## ${topic}\nHasil contoh untuk ${client}.`, exportInfo: { tables: 0, slides: 0 } } : {}),
    })
  })
}

/** "Ramai" in Arsip: fourteen archived cards on both boards, from every status a card can be archived from. */
const CROWD_ARCHIVED_FROM = ['done', 'done', 'done', 'review', 'blocked', 'todo', 'ready', 'triage']
const CROWD_ARCHIVERS = ['Raka Pratama', 'Dimas Saputra', 'Sinta Maharani']
export function crowdArchived(): TaskRecord[] {
  return Array.from({ length: 14 }, (_, index) => {
    const from = CROWD_ARCHIVED_FROM[index % CROWD_ARCHIVED_FROM.length]!
    const topic = CROWD_TOPICS[(index + 3) % CROWD_TOPICS.length]!
    const client = CROWD_CLIENTS[(index + 1) % CROWD_CLIENTS.length]!
    const agent = CROWD_AGENTS[(index + 2) % CROWD_AGENTS.length]!
    const started = from !== 'triage' && from !== 'todo' && from !== 'ready'
    return task({
      id: `t_${951 + index}`, board: index % 4 === 3 ? 'marketing' : 'default', title: `${topic} ${client} (arsip ${index + 1})`, status: 'archived', priority: index % 4,
      ...(from === 'triage' ? {} : { assignee: agent }), createdAt: daysAgo(4 + index * 2), ...(started ? { startedAt: daysAgo(3 + index * 2) } : {}),
      ...(from === 'done' ? { completedAt: daysAgo(2 + index * 2) } : {}),
      pic: CROWD_PICS[index % CROWD_PICS.length] ?? null, nextStep: 'none',
      archivedAt: hoursAgo(5 + index * 19), archivedBy: CROWD_ARCHIVERS[index % CROWD_ARCHIVERS.length]!, archivedFrom: from,
      body: `Kartu arsip contoh skenario "Ramai": ${topic.toLowerCase()} untuk ${client}.`,
    })
  })
}

/* ---------- Konten (blog, post, reels) ---------- */

const NO_POSTS = { instagramStatus: null, instagramPermalink: null, instagramError: null, instagramPostedAt: null, facebookStatus: null, facebookPermalink: null, facebookError: null, facebookPostedAt: null, wordpressStatus: null, wordpressPermalink: null, wordpressError: null, wordpressPostedAt: null }
export function video(fields: Partial<Video> & Pick<Video, 'id' | 'kind' | 'topic' | 'status'>): Video {
  return { durationSec: 0, notes: null, voiceover: true, title: null, caption: null, body: null, hashtags: null, error: null, fileBytes: null, createdAt: hoursAgo(3), startedAt: null, finishedAt: null, createdBy: 'Raka Pratama', ...NO_POSTS, ...fields }
}

export const BLOG_BODY = `Memilih aplikasi kasir bukan soal fitur terbanyak. Yang penting adalah fitur yang dipakai kasir Anda **setiap hari**.

## 1. Pastikan bisa jalan tanpa internet
Koneksi di toko tidak selalu stabil. Aplikasi kasir yang baik tetap mencatat transaksi saat offline lalu menyinkronkannya otomatis.

## 2. Cek dukungan printer dan QRIS
- Printer struk Bluetooth yang umum dipakai
- Pembayaran QRIS tanpa pindah aplikasi

## 3. Laporan yang langsung bisa dibaca
Pemilik toko butuh omzet harian dan stok menipis, bukan 40 jenis grafik.

| Kebutuhan | Toko 1 cabang | Toko 3+ cabang |
|---|---|---|
| Mode offline | Penting | Wajib |
| Sinkron stok antarcabang | Opsional | Wajib |
| Laporan per kasir | Opsional | Penting |

## Kesimpulan
Mulai dari masalah terbesar di toko Anda hari ini, lalu pilih aplikasi yang menyelesaikannya dengan paling sederhana.`

export function initialVideos(): Video[] {
  return [
    video({ id: uid(301), kind: 'reel', topic: '3 cara UMKM memakai AI untuk balas chat pelanggan', status: 'running', durationSec: 30, createdAt: minutesAgo(9), startedAt: minutesAgo(6), notes: 'Nada santai, target pemilik toko online' }),
    video({ id: uid(302), kind: 'blog', topic: 'Checklist sebelum membuat website toko online', status: 'queued', createdAt: minutesAgo(3), createdBy: 'Sinta Maharani' }),
    video({ id: uid(303), kind: 'blog', topic: 'Cara UMKM memilih aplikasi kasir yang tepat', status: 'done', createdAt: daysAgo(1), startedAt: daysAgo(1), finishedAt: hoursAgo(23), title: 'Cara UMKM Memilih Aplikasi Kasir yang Tepat', caption: 'Tiga hal yang perlu dicek UMKM sebelum memilih aplikasi kasir: mode offline, printer & QRIS, dan laporan yang mudah dibaca.', body: BLOG_BODY, fileBytes: 184_320, wordpressStatus: 'published', wordpressPermalink: 'https://blog.digdaya.test/cara-umkm-memilih-aplikasi-kasir', wordpressPostedAt: hoursAgo(20) }),
    video({ id: uid(304), kind: 'post', topic: 'Promo akhir tahun: diskon 20% paket website', status: 'done', createdAt: hoursAgo(30), startedAt: hoursAgo(30), finishedAt: hoursAgo(29), title: 'Diskon 20% Paket Website', caption: 'Tutup tahun dengan website baru! Diskon 20% untuk semua paket website sampai 31 Desember. Konsultasi gratis, DM kami sekarang.', hashtags: '#umkm #websitebisnis #promoakhirtahun #digdaya', fileBytes: 241_664, instagramStatus: 'published', instagramPermalink: 'https://www.instagram.com/p/DEMO123/', instagramPostedAt: hoursAgo(28), facebookStatus: 'failed', facebookError: 'Token akses Halaman kedaluwarsa. Hubungkan ulang Halaman Facebook-nya.' }),
    video({ id: uid(305), kind: 'reel', topic: 'Behind the scenes: sprint desain aplikasi kasir', status: 'done', durationSec: 30, createdAt: daysAgo(2), startedAt: daysAgo(2), finishedAt: daysAgo(2), title: 'Satu Minggu Mendesain Aplikasi Kasir', caption: 'Dari sketsa di kertas sampai prototipe yang dicoba kasir sungguhan. Begini sprint desain kami minggu lalu. #uiux #behindthescenes #umkm', fileBytes: 6_815_744, instagramStatus: 'publishing' }),
    video({ id: uid(306), kind: 'reel', topic: 'Tips foto produk pakai HP untuk jualan online', status: 'failed', durationSec: 60, createdAt: daysAgo(3), startedAt: daysAgo(3), error: 'Render HyperFrames gagal: font "Inter" tidak ditemukan di server. Coba lagi setelah font dipasang.' }),
    video({ id: uid(307), kind: 'post', topic: 'Kenalan dengan tim: Ayu, Lead Designer', status: 'done', createdAt: daysAgo(4), startedAt: daysAgo(4), finishedAt: daysAgo(4), title: 'Kenalan dengan Ayu', caption: 'Ayu sudah 6 tahun mendesain aplikasi untuk UMKM. Favoritnya? Melihat kasir yang langsung paham tanpa pelatihan.', hashtags: '#meettheteam #uiuxdesigner #digdaya', fileBytes: 198_400, createdBy: 'Sinta Maharani' }),
    video({ id: uid(308), kind: 'reel', topic: '5 detik: kenapa toko butuh mode offline', status: 'done', durationSec: 15, voiceover: false, createdAt: daysAgo(6), startedAt: daysAgo(6), finishedAt: daysAgo(6), title: 'Internet Putus, Kasir Tetap Jalan', caption: 'Internet putus? Kasir tetap jalan. #kasiroffline #umkm', fileBytes: 2_621_440, instagramStatus: 'published', instagramPermalink: 'https://www.instagram.com/reel/DEMO456/', instagramPostedAt: daysAgo(5), facebookStatus: 'published', facebookPermalink: 'https://www.facebook.com/reel/1234567890', facebookPostedAt: daysAgo(5) }),
    video({ id: uid(309), kind: 'blog', topic: 'Kapan bisnis Anda butuh aplikasi sendiri?', status: 'done', createdAt: daysAgo(8), startedAt: daysAgo(8), finishedAt: daysAgo(8), title: 'Kapan Bisnis Anda Butuh Aplikasi Sendiri?', caption: 'Tanda-tanda bisnis sudah waktunya punya aplikasi sendiri, dan kapan cukup memakai aplikasi siap pakai.', body: '## Tanda pertama: spreadsheet mulai berantakan\nSaat tiga orang mengedit file yang sama setiap hari…\n\n## Tanda kedua: proses yang sama diulang manual\nJika tim Anda menyalin data dari WhatsApp ke spreadsheet setiap sore…', fileBytes: 176_128 }),
    // Review cases (Fase 5B): a post still being made, and a finished blog that WordPress refused (repost confirm).
    video({ id: uid(310), kind: 'post', topic: 'Testimoni pelanggan: Toko Maju Jaya pakai kasir offline', status: 'running', createdAt: minutesAgo(5), startedAt: minutesAgo(2), notes: 'Pakai kutipan pemilik toko, nada hangat', createdBy: 'Sinta Maharani' }),
    video({ id: uid(311), kind: 'blog', topic: 'Panduan QRIS untuk warung: biaya, cara daftar, dan tips aman', status: 'done', createdAt: hoursAgo(6), startedAt: hoursAgo(6), finishedAt: hoursAgo(5), title: 'Panduan QRIS untuk Warung: Biaya, Cara Daftar, dan Tips Aman Menerima Pembayaran Digital Tanpa Ribet di Toko Kecil', caption: 'Biaya MDR, syarat daftar, dan kebiasaan aman saat menerima QRIS di warung.', body: '## Berapa biayanya?\nUntuk usaha mikro, biaya MDR QRIS sangat kecil per transaksi…\n\n## Cara daftar\n1. Siapkan KTP dan foto usaha\n2. Daftar lewat bank atau penyedia pembayaran\n\n## Tips aman\n- Cek notifikasi masuk sebelum barang diserahkan\n- Jangan menerima bukti transfer berupa tangkapan layar saja', fileBytes: 191_488, wordpressStatus: 'failed', wordpressError: 'Situs menolak permintaan (401): Application Password tidak valid atau sudah dicabut.' }),
  ]
}

export const VIDEO_SETTINGS: VideoSettings = {
  voiceProvider: 'elevenlabs',
  voiceGender: 'female',
  keys: { gemini: { configured: true, hint: 'x9Qa' }, google: { configured: false, hint: null }, elevenlabs: { configured: true, hint: '7f3c' }, heygen: { configured: false, hint: null } },
  instagram: { connected: true, account: 'digdaya.studio', hint: 'Zx81', autoPost: false, available: true },
  facebook: { connected: true, account: 'Digdaya Studio', hint: 'Lm42', autoPost: true, available: true },
  wordpress: { connected: true, account: 'Blog Digdaya', hint: 'q8Rt', autoPost: false, available: true, url: 'https://blog.digdaya.test', username: 'naya-bot', postStatus: 'draft' },
  updatedAt: daysAgo(2),
  updatedBy: 'Raka Pratama',
}

/* ---------- Cek Laku ---------- */

export const IDEA_RESULT = {
  score: 58,
  criteria: [
    { name: 'Permintaan pasar', score: 22, max: 30, reason: 'Klinik sudah membayar aplikasi yang memuat pengingat.', fatal: false },
    { name: 'Pembeda dari pesaing', score: 7, max: 20, reason: 'Pengingat sudah menjadi fitur bawaan pesaing.', fatal: false },
    { name: 'Kemampuan bayar', score: 11, max: 15, reason: 'Harganya setara langganan yang sudah biasa dibayar.', fatal: false },
    { name: 'Untung per penjualan', score: 9, max: 20, reason: 'Biaya pesan belum diketahui.', fatal: false },
    { name: 'Kemudahan menjangkau pembeli', score: 9, max: 15, reason: 'Pemilik klinik mudah ditemukan, tetapi sering ditawari.', fatal: false },
  ],
  summary: 'Masalahnya nyata dan target mudah dijangkau, tetapi alternatif gratis sudah banyak. Risiko terbesar: calon pembeli belum terbukti mau membayar bulanan.',
  advisors: ['April Dunford', 'Alex Hormozi', 'Byron Sharp'],
  report: `> Sidang simulasi: setiap pendapat disusun dari kerangka yang dipublikasikan penasihat, bukan ulasan asli mereka.

## Pertanyaan untuk dewan
Apakah ide ini akan laku di target market tersebut?

### April Dunford — posisi terhadap alternatif
Pembanding sebenarnya adalah spreadsheet dan admin yang sudah ada, bukan aplikasi lain.

**Intinya:** menangkan satu alasan pindah yang jelas.

## Di mana dewan berbeda pendapat
1. **Fokus atau jangkauan** — Dunford memilih segmen sempit; Sharp memilih jangkauan luas.

## Kesimpulan ketua
- **Lakukan:** tawarkan ke 10 calon pembeli; lanjut bila 3 orang membayar di muka.
- **Tanda bahaya:** semua orang memuji, tidak ada yang membayar.`,
}
const ideaSeed = (n: number, idea: string, target: string, hours: number, over: Partial<IdeaCheck> = {}): IdeaCheck => ({
  id: uid(n), idea, target, status: 'done', error: null, ...IDEA_RESULT, createdAt: hoursAgo(hours), startedAt: hoursAgo(hours), finishedAt: hoursAgo(hours - 0.1), createdBy: 'Raka Pratama', ...over,
})
export const initialIdeas = (): IdeaCheck[] => [
  ideaSeed(501, 'Aplikasi pengingat jadwal kontrol pasien lewat WhatsApp, Rp299 ribu per bulan', 'Pemilik klinik gigi 1–3 cabang di kota besar', 5),
  ideaSeed(502, 'Paket desain landing page 3 hari dengan harga tetap', 'Startup SaaS tahap awal di Asia Tenggara', 30, { score: 78, criteria: [] }),
  ideaSeed(503, 'Kursus Figma premium Rp5 juta', 'Pelajar SMA', 52, { score: 24, criteria: [] }),
  ideaSeed(504, 'Langganan maintenance website bulanan', 'UMKM kuliner', 70, { status: 'failed', error: 'Waktu habis: lebih dari 15 menit.', score: null, criteria: [], summary: null, advisors: [], report: null }),
]

/* ---------- Job Analyzer ---------- */

export const DEFAULT_PROPOSAL_RULES = `- 120–180 kata, bahasa Inggris profesional dan natural.
- Opening spesifik terhadap kebutuhan klien, bukan sapaan generik.
- Tunjukkan pemahaman masalah, jangan mengulang job description.
- Jelaskan pendekatan solusi secara objektif.
- Hubungkan pengalaman dengan kebutuhan proyek.
- Sertakan 2–3 link portfolio paling relevan saja.
- Akhiri dengan CTA yang natural, misalnya satu pertanyaan tentang proyek.
- Gunakan "I", bukan "We". Jangan gunakan em dash.
- Hindari filler, klaim berlebihan, dan kalimat khas proposal AI.
- Tawarkan desain sampel atau ide awal jika relevan, tapi jangan menulis desain lengkap.
- Jika ada screening questions, jawab masing-masing secara terpisah setelah proposal.`

export const JOB_SETTINGS: JobSettings = {
  profile: 'Senior UI/UX Designer 7+ tahun, Upwork Top Rated Plus, JSS 98%, rate $35/jam.\nKeahlian: SaaS dashboard, landing page, design system, prototyping di Figma.\nPortfolio:\n- Dashboard logistik: https://digdaya.test/case/logistik\n- Aplikasi kasir: https://digdaya.test/case/toko-maju\n- Design system: https://digdaya.test/case/design-system',
  proposalRules: '',
  defaultProposalRules: DEFAULT_PROPOSAL_RULES,
  updatedAt: daysAgo(9),
  updatedBy: 'Dimas Saputra',
}

const CRITERIA = (scores: [number, number, number, number, number, number]) => [
  { name: 'Kecocokan skill', score: scores[0], max: 25, reason: 'Butuh SaaS dashboard dan design system di Figma: sama persis dengan portfolio utama.' },
  { name: 'Kualitas klien', score: scores[1], max: 20, reason: 'Payment verified, total spent $40K+, rating 4.9 dari 23 ulasan.' },
  { name: 'Budget vs scope', score: scores[2], max: 20, reason: 'Rate $30–45/jam sesuai, scope 3 bulan cukup jelas.' },
  { name: 'Kompetisi', score: scores[3], max: 15, reason: '10–15 proposal, 2 sedang interview.' },
  { name: 'Kejelasan brief', score: scores[4], max: 10, reason: 'Deliverable dan alur kerja dijelaskan, tapi tidak ada contoh brand.' },
  { name: 'Potensi jangka panjang', score: scores[5], max: 10, reason: 'Menyebut kemungkinan kontrak lanjutan untuk aplikasi mobile.' },
]

const ANALYSIS = (title: string, decision: string) => `## Ringkasan
**${title}**: klien SaaS yang sudah punya produk berjalan dan butuh redesign untuk pelanggan enterprise.

## Kenapa ${decision}
- Kebutuhan inti (dashboard data padat, design system) adalah kekuatan utama portfolio.
- Klien aktif membalas: terakhir dilihat 1 jam lalu.

## Yang perlu dicek
- Siapa yang memegang keputusan desain di tim klien?
- Apakah ada developer front-end yang mengimplementasikan?`

const PROPOSAL = `Hi Maria, your dispatchers are juggling three tabs to answer one customer call, and that is what I would fix first.

I recently redesigned a logistics dashboard where we merged shipment status, driver location and exceptions into one screen. Support time dropped noticeably within the first month. Here is the case: https://digdaya.test/case/logistik

For your platform I would start with a short audit of the dispatcher flow, then build the design system alongside the new screens so your developers can reuse every component.

Which part of the current dashboard do your dispatchers complain about the most?`

interface JobSeed { n: number; title: string; platform?: string; status?: Job['status']; score?: number; decision?: Job['decision']; winChance?: string | null; goal?: number; proposalStatus?: Job['proposalStatus']; format?: string | null; sentDaysAgo?: number | null; createdDaysAgo: number; tag?: string | null; by?: string; error?: string; sections?: Job['imageSections']; budget?: string; budgetType?: '' | 'Hourly' | 'Fixed price' }
const JOB_SEEDS: JobSeed[] = [
  { n: 401, title: 'SaaS Dashboard Redesign for Logistics Platform', score: 86, decision: 'APPLY', winChance: 'tinggi', goal: 3, proposalStatus: 'Interview', format: 'Format B - Portfolio-Led', sentDaysAgo: 6, createdDaysAgo: 6, tag: 'invite', sections: ['job', 'client', 'competition'], budget: '$30–45/hr', budgetType: 'Hourly' },
  { n: 402, title: 'Landing Page Design for AI Startup (Figma)', score: 78, decision: 'APPLY', winChance: 'sedang', proposalStatus: 'Viewed', format: 'Format A - Problem-First', sentDaysAgo: 3, createdDaysAgo: 3, budget: '$1,200', budgetType: 'Fixed price' },
  { n: 403, title: 'Mobile App UI/UX for Fitness Tracking', score: 72, decision: 'CONSIDER', winChance: 'sedang', proposalStatus: 'Sent', format: 'Format C - Direct Solution', sentDaysAgo: 10, createdDaysAgo: 11, tag: 'boosted', by: 'Nadia Putri', budget: '$2,500', budgetType: 'Fixed price' },
  { n: 404, title: 'Shopify Store Redesign + Custom Theme', score: 58, decision: 'CONSIDER', winChance: 'rendah', proposalStatus: 'Rejected / Ghosted', format: 'Format A - Problem-First', sentDaysAgo: 35, createdDaysAgo: 36, budget: '$800', budgetType: 'Fixed price' },
  { n: 405, title: 'Senior Product Designer for Fintech MVP', score: 91, decision: 'APPLY', winChance: 'tinggi', goal: 3, proposalStatus: 'Hired', format: 'Format B - Portfolio-Led', sentDaysAgo: 50, createdDaysAgo: 51, tag: 'invite', by: 'Raka Pratama', budget: '$45–60/hr', budgetType: 'Hourly' },
  { n: 406, title: 'Logo + Brand Identity for Coffee Shop', score: 44, decision: 'SKIP', goal: 1, proposalStatus: 'Draft', format: null, createdDaysAgo: 2, budget: '$150', budgetType: 'Fixed price' },
  { n: 407, title: 'Webflow Developer for Marketing Site', score: 67, decision: 'APPLY', winChance: 'sedang', proposalStatus: 'Sent', format: 'Format C - Direct Solution', sentDaysAgo: 70, createdDaysAgo: 70, budget: '$25–35/hr', budgetType: 'Hourly' },
  { n: 408, title: 'Design System in Figma for B2B SaaS', score: 83, decision: 'APPLY', winChance: 'tinggi', proposalStatus: 'Interview', format: 'Format B - Portfolio-Led', sentDaysAgo: 95, createdDaysAgo: 96, by: 'Nadia Putri', budget: '$4,000', budgetType: 'Fixed price' },
  { n: 409, title: 'UX Audit for E-commerce Checkout', score: 74, decision: 'APPLY', winChance: 'sedang', proposalStatus: 'Rejected / Ghosted', format: 'Format A - Problem-First', sentDaysAgo: 120, createdDaysAgo: 121, budget: '$600', budgetType: 'Fixed price' },
  { n: 410, title: 'Wireframes for Property Listing App', score: 69, decision: 'CONSIDER', winChance: 'sedang', proposalStatus: 'Draft', format: 'Custom: Loom video', createdDaysAgo: 1, budget: '$20–30/hr', budgetType: 'Hourly' },
  { n: 411, title: 'Dashboard UI for Healthcare Analytics', status: 'running', createdDaysAgo: 0.003, budget: '$35/hr', budgetType: 'Hourly' },
  { n: 412, title: 'Framer Website for Architecture Studio', platform: 'Contra', status: 'queued', createdDaysAgo: 0.001, budget: '$2,000', budgetType: 'Fixed price' },
  { n: 413, title: 'Shopify Expert for Store Migration', status: 'failed', createdDaysAgo: 0.3, error: 'Halaman Upwork meminta login, jadi isi lowongan tidak bisa dibaca. Tempel teks halamannya atau screenshot-nya.' },
]

export function jobFromSeed(seed: JobSeed): Job {
  const status = seed.status ?? 'done'
  const done = status === 'done'
  const created = daysAgo(seed.createdDaysAgo)
  const score = seed.score ?? null
  const spread = score === null ? null : CRITERIA([
    Math.round(score * 0.26), Math.round(score * 0.2), Math.round(score * 0.19), Math.round(score * 0.14), Math.round(score * 0.1), Math.max(0, score - Math.round(score * 0.26) - Math.round(score * 0.2) - Math.round(score * 0.19) - Math.round(score * 0.14) - Math.round(score * 0.1)),
  ])
  const writesProposal = done && seed.decision !== 'SKIP' && (seed.goal ?? 2) >= 2
  return {
    id: uid(seed.n), platform: seed.platform ?? 'Upwork', jobUrl: `https://www.upwork.com/jobs/~0${seed.n}demo`, status, error: seed.error ?? null,
    title: seed.title, score, decision: seed.decision ?? null, winChance: seed.winChance ?? null, goal: seed.goal ?? 2,
    proposalStatus: seed.proposalStatus ?? 'Draft', proposalFormat: seed.format ?? null,
    sentDate: seed.sentDaysAgo != null ? localDay(-seed.sentDaysAgo) : null, tag: seed.tag ?? null,
    createdAt: created, startedAt: status === 'queued' ? null : created, finishedAt: done || status === 'failed' ? created : null, createdBy: seed.by ?? 'Dimas Saputra',
    pageText: null,
    fields: { title: seed.title, desc: 'We are looking for an experienced designer to help us redesign our core product. You will work closely with our PM and two front-end developers.', budgetType: seed.budgetType ?? '', budget: seed.budget ?? '', duration: '1 to 3 months', level: 'Expert · 16 connects', payVerified: 'Ya', spent: '$40K+', hireRate: '72%', rating: '4.9', posted: '31', location: 'United States', proposals: '10 to 15', interviewing: '2', invites: '5', lastViewed: '1 hour ago', postedAgo: '3 hours ago' },
    extra: seed.n === 401 ? 'Klien pernah bekerja dengan kami lewat referral.' : null,
    imageSections: seed.sections ?? [],
    result: done && spread ? { criteria: spread, redFlags: score! < 60 ? ['Budget terlalu kecil untuk scope yang diminta', 'Klien belum pernah merekrut desainer'] : score! < 80 ? ['Deadline ketat: 2 minggu untuk 12 layar'] : [], questions: ['Siapa pengambil keputusan desain di tim Anda?', 'Apakah sudah ada brand guideline?'], ...(seed.n === 402 ? { sourceNote: 'Link tidak bisa dibaca tanpa login; analisis memakai teks dan screenshot yang ditempel.' } : {}) } : null,
    analysis: done ? ANALYSIS(seed.title, seed.decision ?? 'CONSIDER') : null,
    proposalText: writesProposal ? PROPOSAL : null,
    externalId: null,
  }
}

export const initialJobs = () => JOB_SEEDS.map(jobFromSeed)

/* ---------- Job Radar (#/radar): remote openings from free public job feeds ---------- */

// As the API's sources (apps/api/src/modules/naya/radar-sources.ts), in the same order. No Upwork:
// the radar never reads it, as a source or as a link.
export const RADAR_SOURCES = [
  { id: 'greenhouse', label: 'Greenhouse', homepage: 'https://www.greenhouse.com' },
  { id: 'ashby', label: 'Ashby', homepage: 'https://www.ashbyhq.com' },
  { id: 'himalayas', label: 'Himalayas', homepage: 'https://himalayas.app' },
  { id: 'weworkremotely', label: 'We Work Remotely', homepage: 'https://weworkremotely.com' },
  { id: 'jobicy', label: 'Jobicy', homepage: 'https://jobicy.com' },
  { id: 'dribbble', label: 'Dribbble', homepage: 'https://dribbble.com/jobs' },
  { id: 'remoteok', label: 'Remote OK', homepage: 'https://remoteok.com' },
  { id: 'remotive', label: 'Remotive', homepage: 'https://remotive.com' },
] as const
export type RadarSourceId = (typeof RADAR_SOURCES)[number]['id']

export interface RadarFixture {
  id: string
  source: RadarSourceId
  category: 'uiux' | 'developer'
  title: string
  company: string
  location: string | null
  salary: string | null
  jobType: string | null
  tags: string[]
  url: string
  summary: string | null
  postedAt: string | null
  fetchedAt: string
  isActive: boolean
}
/** The workspace's marks on an opening (the API keeps one row per workspace and opening). */
export interface RadarMarkFixture { saved: boolean; applied: boolean; note: string | null; markedBy: string; markedAt: string }

const RADAR_HOST: Record<RadarSourceId, string> = {
  greenhouse: 'https://job-boards.greenhouse.io/demo',
  ashby: 'https://jobs.ashbyhq.com/demo',
  himalayas: 'https://himalayas.app/companies/demo/jobs',
  weworkremotely: 'https://weworkremotely.com/remote-jobs/demo',
  jobicy: 'https://jobicy.com/jobs/demo',
  dribbble: 'https://dribbble.com/jobs/demo',
  remoteok: 'https://remoteok.com/remote-jobs/demo',
  remotive: 'https://remotive.com/remote-jobs/demo',
}

interface RadarSeed {
  n: number
  source: RadarSourceId
  category: RadarFixture['category']
  title: string
  company: string
  location?: string | null
  salary?: string | null
  jobType?: string | null
  tags?: string[]
  summary?: string | null
  /** Hours since the source posted it; null: the source gave no date. */
  postedHours: number | null
  isActive?: boolean
}

const RADAR_SEEDS: RadarSeed[] = [
  { n: 901, source: 'greenhouse', category: 'uiux', title: 'Senior Product Designer, Design System', company: 'Lumenfield', location: 'Remote · Asia Pasifik', salary: 'USD 95.000–125.000 per tahun', jobType: 'full-time', tags: ['Figma', 'Design system', 'B2B SaaS', 'Accessibility'], postedHours: 3,
    summary: 'Lumenfield membangun platform analitik untuk tim operasional. Kamu akan memimpin evolusi design system lintas web dan mobile, bekerja dengan dua tim front-end.\n• 5+ tahun desain produk\n• Portofolio design system\n• Nyaman presentasi ke stakeholder' },
  { n: 902, source: 'himalayas', category: 'uiux', title: 'UX Researcher (Contract, 6 bulan)', company: 'Northpine Health', location: 'Remote · GMT+7 ± 3 jam', salary: null, jobType: 'contract', tags: ['User research', 'Usability testing', 'Healthcare'], postedHours: 9,
    summary: 'Riset kualitatif untuk aplikasi telemedisin: wawancara pasien dan dokter, sintesis temuan, dan rekomendasi untuk tim produk.' },
  { n: 903, source: 'weworkremotely', category: 'uiux', title: 'UI/UX Designer for Fintech Mobile App', company: 'Kasa Ledger', location: 'Anywhere in the World', salary: 'USD 4.000–6.000 per bulan', jobType: 'full-time', tags: ['Mobile', 'Fintech', 'Prototyping'], postedHours: 20,
    summary: 'Mendesain alur onboarding dan pembayaran untuk aplikasi dompet digital, dari wireframe sampai prototipe interaktif.' },
  { n: 904, source: 'jobicy', category: 'uiux', title: 'Product Designer (Growth)', company: 'Orbitly', location: 'Remote · Eropa & Asia', salary: 'EUR 60.000–75.000 per tahun', jobType: 'full-time', tags: ['Growth', 'Experimentation', 'Figma'], postedHours: 30, summary: null },
  { n: 905, source: 'remoteok', category: 'uiux', title: 'Interaction Designer', company: 'Tidewave Studio', location: 'Worldwide', salary: null, jobType: null, tags: ['Interaction design', 'Motion', 'Web'], postedHours: 52,
    summary: 'Studio kecil yang mengerjakan produk web untuk klien pendidikan. Fokus pada interaksi mikro dan prototipe yang bisa diuji.' },
  { n: 906, source: 'greenhouse', category: 'uiux', title: 'Staff UX Designer, Enterprise Workflows and Administration Console Experience', company: 'Granite & Vale Software Collective International', location: 'Remote · Amerika Utara atau Asia Tenggara', salary: 'USD 140.000–170.000 per tahun', jobType: 'full-time', tags: ['Enterprise', 'Workflow', 'Research', 'Design system', 'Leadership'], postedHours: 75,
    summary: 'Peran senior untuk konsol admin produk enterprise. Mendefinisikan arah UX lintas tim dan membimbing desainer lain.' },
  { n: 907, source: 'himalayas', category: 'uiux', title: 'Junior UI Designer', company: 'Paperkite', location: 'Remote', salary: 'USD 2.000–2.800 per bulan', jobType: 'part-time', tags: ['UI', 'Web', 'Landing page'], postedHours: 110, summary: null },
  { n: 908, source: 'remotive', category: 'uiux', title: 'Design Lead, Mobile', company: 'Brightquay', location: 'Remote · Indonesia', salary: null, jobType: 'full-time', tags: ['Leadership', 'Mobile', 'iOS', 'Android'], postedHours: 160,
    summary: 'Memimpin tiga desainer untuk aplikasi logistik. Bertanggung jawab atas kualitas desain dan ritme rilis.' },
  { n: 909, source: 'ashby', category: 'uiux', title: 'Product Designer, Billing', company: 'Ledgerline', location: 'Remote · Americas, Europe', salary: 'USD 150.000–190.000 per tahun', jobType: 'full-time', tags: ['Product', 'Design'], postedHours: 12,
    summary: 'Mendesain alur penagihan dan langganan untuk produk B2B, dari riset pengguna sampai spesifikasi siap dibangun.' },
  { n: 910, source: 'dribbble', category: 'uiux', title: 'UX UI Design Lead', company: 'Petalpost', location: 'Remote', salary: null, jobType: null, tags: [], postedHours: 36, summary: null },
  { n: 911, source: 'dribbble', category: 'uiux', title: 'Senior Product Designer, Remote EU', company: 'Outfold Studio', location: 'Eropa', salary: null, jobType: null, tags: [], postedHours: 90, summary: null },
  { n: 921, source: 'greenhouse', category: 'developer', title: 'Senior Frontend Engineer (React)', company: 'Lumenfield', location: 'Remote · Asia Pasifik', salary: 'USD 110.000–140.000 per tahun', jobType: 'full-time', tags: ['React', 'TypeScript', 'Vite', 'Testing'], postedHours: 2,
    summary: 'Membangun dashboard analitik real-time dengan React dan TypeScript. Bekerja dekat dengan tim design system.\n• 5+ tahun front-end\n• Pengalaman performa dan aksesibilitas' },
  { n: 922, source: 'weworkremotely', category: 'developer', title: 'Full-Stack Developer (Node.js + Postgres)', company: 'Kasa Ledger', location: 'Anywhere in the World', salary: 'USD 5.000–7.500 per bulan', jobType: 'full-time', tags: ['Node.js', 'PostgreSQL', 'TypeScript'], postedHours: 6,
    summary: 'Mengembangkan API pembayaran dan rekonsiliasi. Stack: Node.js, Postgres, Redis, dan antrean pekerjaan.' },
  { n: 923, source: 'himalayas', category: 'developer', title: 'Backend Engineer, Go', company: 'Northpine Health', location: 'Remote · GMT+7 ± 3 jam', salary: null, jobType: 'full-time', tags: ['Go', 'gRPC', 'Kubernetes'], postedHours: 14, summary: null },
  { n: 924, source: 'jobicy', category: 'developer', title: 'Mobile Developer (Flutter)', company: 'Orbitly', location: 'Remote · Eropa & Asia', salary: 'EUR 55.000–70.000 per tahun', jobType: 'contract', tags: ['Flutter', 'Dart', 'Firebase'], postedHours: 26,
    summary: 'Membangun ulang aplikasi pelanggan dengan Flutter, termasuk mode offline dan notifikasi.' },
  { n: 925, source: 'remoteok', category: 'developer', title: 'DevOps Engineer', company: 'Saltmarsh Cloud', location: 'Worldwide', salary: 'USD 90.000–120.000 per tahun', jobType: 'full-time', tags: ['AWS', 'Terraform', 'CI/CD'], postedHours: 40, summary: null },
  { n: 926, source: 'greenhouse', category: 'developer', title: 'Software Engineer, Platform', company: 'Granite & Vale Software Collective International', location: 'Remote · Amerika Utara atau Asia Tenggara', salary: null, jobType: 'full-time', tags: ['Rust', 'Distributed systems'], postedHours: 58,
    summary: 'Tim platform yang mengurus infrastruktur data internal: antrean, penyimpanan, dan observabilitas.' },
  { n: 927, source: 'remotive', category: 'developer', title: 'WordPress Developer', company: 'Paperkite', location: 'Remote', salary: 'USD 25–40 per jam', jobType: 'freelance', tags: ['WordPress', 'PHP', 'WooCommerce'], postedHours: 80, summary: null },
  { n: 928, source: 'himalayas', category: 'developer', title: 'Data Engineer', company: 'Tidewave Studio', location: 'Remote', salary: null, jobType: 'full-time', tags: ['Python', 'dbt', 'Airflow'], postedHours: 96, summary: null },
  { n: 929, source: 'weworkremotely', category: 'developer', title: 'Senior iOS Engineer', company: 'Brightquay', location: 'Anywhere in the World', salary: 'USD 120.000–150.000 per tahun', jobType: 'full-time', tags: ['Swift', 'SwiftUI'], postedHours: 130,
    summary: 'Membangun fitur pelacakan pengiriman di aplikasi iOS dengan SwiftUI.' },
  { n: 930, source: 'jobicy', category: 'developer', title: 'QA Automation Engineer', company: 'Saltmarsh Cloud', location: 'Remote · Asia', salary: null, jobType: 'full-time', tags: ['Playwright', 'TypeScript'], postedHours: null, summary: null },
  { n: 933, source: 'ashby', category: 'developer', title: 'Senior Fullstack Engineer', company: 'Ledgerline', location: 'Remote · Europe', salary: null, jobType: 'full-time', tags: ['Engineering'], postedHours: 18,
    summary: 'Membangun fitur sinkronisasi real-time dengan TypeScript dan Postgres, dari API sampai UI.' },
  { n: 934, source: 'ashby', category: 'developer', title: 'Staff Backend Engineer, Sync', company: 'Quillmark', location: 'Remote - North America', salary: 'USD 190.000–240.000 per tahun', jobType: 'full-time', tags: ['Engineering', 'Infrastructure'], postedHours: 70, summary: null },
  // Gone from its source, but the team applied to it: it stays under Ditandai / Dilamar, never in Semua.
  { n: 931, source: 'remoteok', category: 'developer', title: 'Laravel Developer (Contract)', company: 'Marrow & Finch', location: 'Worldwide', salary: 'USD 3.500 per bulan', jobType: 'contract', tags: ['Laravel', 'PHP', 'Vue'], postedHours: 400, isActive: false,
    summary: 'Kontrak tiga bulan untuk memigrasikan panel admin ke Laravel 11.' },
  // Gone and never marked: the API purges such rows after 30 days; until then no list shows it.
  { n: 932, source: 'himalayas', category: 'uiux', title: 'Visual Designer (Retired listing)', company: 'Quietloom', location: 'Remote', postedHours: 500, isActive: false, summary: null },
]

const radarFixture = (seed: RadarSeed): RadarFixture => ({
  id: uid(seed.n),
  source: seed.source,
  category: seed.category,
  title: seed.title,
  company: seed.company,
  location: seed.location ?? null,
  salary: seed.salary ?? null,
  jobType: seed.jobType ?? null,
  tags: seed.tags ?? [],
  url: `${RADAR_HOST[seed.source]}-${seed.n}`,
  summary: seed.summary ?? null,
  postedAt: seed.postedHours === null ? null : hoursAgo(seed.postedHours),
  fetchedAt: hoursAgo(Math.min(1, seed.postedHours ?? 1)),
  isActive: seed.isActive ?? true,
})

export const initialRadarJobs = () => RADAR_SEEDS.map(radarFixture)

/** "Ramai": forty more openings, so the list pages ("Muat lebih banyak"). */
export function crowdRadarJobs(): RadarFixture[] {
  const roles: [RadarFixture['category'], string, string[]][] = [
    ['developer', 'Backend Engineer', ['Node.js', 'PostgreSQL']],
    ['developer', 'Frontend Developer', ['React', 'CSS']],
    ['uiux', 'Product Designer', ['Figma', 'Prototyping']],
    ['developer', 'Python Developer', ['Python', 'Django']],
    ['uiux', 'UX Designer', ['Research', 'Wireframing']],
  ]
  const companies = ['Corvid Labs', 'Halyard', 'Mintgrove', 'Pellucid', 'Stonebay', 'Wrenford', 'Yarrow Works', 'Zephyrine']
  return Array.from({ length: 40 }, (_, index) => {
    const [category, title, tags] = roles[index % roles.length]!
    const source = RADAR_SOURCES[index % RADAR_SOURCES.length]!.id
    return radarFixture({ n: 1000 + index, source, category, title: `${title} ${index + 1}`, company: companies[index % companies.length]!, location: 'Remote', tags, postedHours: 170 + index * 5 })
  })
}

/** Marks the workspace already has: saved, applied with a note, and one on an opening gone from its source. */
export const initialRadarMarks = (): [string, RadarMarkFixture][] => [
  [uid(901), { saved: true, applied: false, note: null, markedBy: 'Sinta Maharani', markedAt: hoursAgo(2) }],
  [uid(923), { saved: true, applied: false, note: 'Cocok untuk Rizky, cek dulu zona waktunya.', markedBy: 'Dimas Saputra', markedAt: hoursAgo(10) }],
  [uid(922), { saved: true, applied: true, note: 'Sudah dilamar lewat form perusahaan, CV versi Desember. Follow up Jumat.', markedBy: 'Dimas Saputra', markedAt: hoursAgo(4) }],
  [uid(931), { saved: false, applied: true, note: 'Dilamar 2 minggu lalu; lowongan sudah ditutup di sumber, tunggu kabar.', markedBy: 'Raka Pratama', markedAt: daysAgo(12) }],
]
