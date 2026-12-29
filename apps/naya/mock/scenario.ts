// Review controls for mock mode (the MOCK panel in install.ts): which data scenario to show and
// whether time stands still. Kept in localStorage so they survive the reload that applies them.
// Mock-only keys; the app itself never reads them.

export type Scenario = 'normal' | 'memuat' | 'basi' | 'gagal' | 'sebagian' | 'kosong' | 'ramai'

export const SCENARIOS: { key: Scenario; label: string; hint: string }[] = [
  { key: 'normal', label: 'Normal', hint: 'Data contoh lengkap.' },
  { key: 'memuat', label: 'Memuat terus', hint: 'Data tidak pernah datang: tampilan memuat (skeleton).' },
  { key: 'basi', label: 'Data basi', hint: 'Termuat sekali, lalu setiap penyegaran gagal: data lama tetap tampil.' },
  { key: 'gagal', label: 'Gagal total', hint: 'API tidak bisa dihubungi sejak awal (akun tetap masuk).' },
  { key: 'sebagian', label: 'Sebagian gagal', hint: 'Board Marketing tidak terbaca; pengaturan Konten gagal 8 detik pertama; Instagram tidak bisa memposting; Radar: Remote OK gagal dibaca.' },
  { key: 'kosong', label: 'Kosong', hint: 'Tanpa kartu, konten, job, lowongan Radar, dan brand.' },
  { key: 'ramai', label: 'Ramai (30+ kartu)', hint: 'Ditambah 36 kartu contoh di semua kolom dan kedua board, 12 brand (15 total, termasuk nama panjang), dan 40 lowongan Radar tambahan.' },
]

const SCENARIO_KEY = 'naya_mock_scenario'
const FREEZE_KEY = 'naya_mock_freeze'

function read(key: string): string | null {
  try { return window.localStorage.getItem(key) } catch { return null }
}
function write(key: string, value: string | null) {
  try { if (value === null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, value) } catch { /* private mode */ }
}

const isScenario = (value: string | null): value is Scenario => SCENARIOS.some((item) => item.key === value)

/** The scenario this page load runs (changing it reloads the page). */
export const SCENARIO: Scenario = (() => {
  const stored = read(SCENARIO_KEY)
  return isScenario(stored) ? stored : 'normal'
})()

export function setScenario(next: Scenario) {
  write(SCENARIO_KEY, next === 'normal' ? null : next)
}

/** While frozen, queued work (cards moving on, content and jobs finishing) waits. Read on every request. */
export function frozen(): boolean {
  return read(FREEZE_KEY) === '1'
}

export function setFrozen(on: boolean) {
  write(FREEZE_KEY, on ? '1' : null)
}
