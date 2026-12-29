# Naya: mode mock (data contoh, tanpa API)

Menjalankan Naya dengan data dummy di browser, untuk melihat dan mendesain ulang semua tampilan.
Tidak perlu API daily, database, Docker, atau Hermes.

```sh
cd apps/naya
bun run dev:mock        # http://localhost:3001
```

## Cara kerja

- `vite.mock.config.ts` memasang `VITE_API_URL=/__mock` dan memuat `mock/install.ts` sebelum aplikasi.
- `install.ts` menjawab semua request ke `/__mock/*` di browser (patch `window.fetch`). Kode Naya di `src/` tidak diubah.
- `router.ts` meniru endpoint `/naya/*` dari `apps/api`, termasuk batasan per peran (403/404 yang sama).
- `world.ts` menyimpan state di memori. Pekerjaan berjalan sendiri: instruksi baru masuk Antre, lalu Dikerjakan AI, lalu Review (±20 detik); konten dan analisis job juga selesai sendiri.
- `fixtures.ts` berisi data contoh (tim, agent, kartu Kanban, cron, konten, job, brand). Waktu relatif terhadap saat halaman dibuka.
- `media.ts` menggambar sampul, post, dan screenshot sebagai SVG; Reels direkam dari canvas (WebM) di browser.

Muat ulang halaman = data kembali ke awal.

## Panel kontrol review

Klik pil kuning **MOCK** (tengah atas; di layar < 768px pindah ke kiri bawah). Isinya:

| Kontrol | Efek |
|---|---|
| Masuk sebagai | Ganti persona atau Keluar (muat ulang). |
| Tema | Terang / Gelap. Memakai tombol tema aplikasi bila ada, jadi tanpa muat ulang. |
| Skenario data | Lihat tabel di bawah (muat ulang; disimpan di `localStorage['naya_mock_scenario']`). |
| Bekukan waktu | Pekerjaan yang dijadwalkan (kartu pindah kolom, konten/job selesai) ditahan selama dicentang (`naya_mock_freeze`). |
| Reset data contoh | Muat ulang; data kembali ke awal. |

| Skenario | Yang terjadi |
|---|---|
| Normal | Data contoh lengkap. |
| Memuat terus | Semua GET (kecuali `me`) tidak pernah dijawab: tampilan memuat. |
| Data basi | Tiap endpoint menjawab di 5 detik pertama, lalu 503: data lama tetap tampil (stale). |
| Gagal total | Semua request (kecuali `me`) gagal seperti API mati (fetch ditolak). |
| Sebagian gagal | `GET tasks` tanpa board Marketing dan dengan `failedBoards: ["marketing"]`. Konten: `GET videos/settings` dijawab 503 selama 8 detik sejak dibaca pertama (panel pengaturan error + `Coba lagi`; coba lagi sesudahnya berhasil), dan Instagram `available: false` (server tanpa `API_PUBLIC_URL`: peringatan di panel Instagram, tombol posting Instagram tidak ada). |
| Kosong | Tanpa kartu, konten, job, dan brand. |
| Ramai (30+ kartu) | Ditambah 36 kartu (`t_901`–`t_936`) di semua kolom, kedua board, 14 kartu arsip (`t_951`–`t_964`), dan 12 brand (15 total; nama 80 karakter dan nama 50 karakter tanpa spasi). |

Kartu khusus untuk review redesign (selalu ada di skenario Normal dan Ramai):

| Kartu | Kasus |
|---|---|
| `t_120` | Review, checklist 0/8 (5 item milik Ayu) |
| `t_123` | Selesai, checklist 8/8, lanjut ke Developer |
| `t_107`, `t_122` | Blocked dengan `lastError` (agent gagal); `t_122` milik Rizky |
| `t_108` | Blocked karena ditolak (komentar `BLOCKED: [Ditolak oleh …]`) |
| `t_121` | Blocked menunggu jawaban (tanpa `lastError`), milik Ayu |
| `t_124` | Kartu privat (`private: true`) |
| `t_125` | Judul 193 karakter dengan token tanpa spasi 56 karakter |

Kolom Arsip (terlipat sampai dibuka; Arsipkan/Pulihkan untuk Owner/Admin/PM, Hapus hanya Owner/Admin):

| Kartu | Kasus |
|---|---|
| `t_112` | Diarsipkan dari Selesai (36 hari lalu) |
| `t_130` | Diarsipkan dari Selesai, milik Ayu (Employee melihatnya tanpa tombol) |
| `t_131`, `t_132` | Kartu pecahan diarsipkan bersama subtugasnya; Pulihkan `t_131` mengembalikan keduanya, Pulihkan `t_132` sendiri ditolak (409) |
| `t_205` | Board Marketing, diarsipkan dari Review |
| `t_101` | Sedang dikerjakan agent: Arsipkan ditolak (409) |

Hapus langsung dari Selesai (tombol di header drawer, hanya Owner/Admin; kartu tidak masuk Arsip):

| Kartu | Kasus |
|---|---|
| `t_105`, `t_123`, `t_203` | Kartu Selesai biasa: Hapus berhasil, papan menampilkan pemberitahuan 8 detik (`t_203` di board Marketing) |
| `t_110` | Sudah dilanjutkan ke `t_109` (masih Triase): Hapus ditolak (409) dengan nama dan nomor `t_109` di dialog |

Konten contoh untuk review halaman Konten (Owner/Admin; skenario Normal):

| Konten | Kasus |
|---|---|
| Reels "3 cara UMKM…" | `running` (selesai sendiri ±3 menit) |
| Post "Testimoni pelanggan…" | `running` (selesai sendiri ±4 menit) |
| Blog "Checklist sebelum membuat website…" | `queued`, lalu diproses |
| Post "Promo akhir tahun…" | Instagram terposting, Facebook gagal (konfirmasi posting ulang) |
| Blog "Panduan QRIS untuk warung…" | Selesai, kirim ke WordPress gagal (konfirmasi kirim ulang); judul panjang (2 baris + tooltip) |
| Reels "Behind the scenes…" | Instagram sedang memposting |
| Reels "Tips foto produk…" | Gagal dibuat (pesan error) |

Panduan Brand (Owner/Admin/PM; skenario Normal: Digdaya lengkap & utama, Kopi Nusantara sebagian, Klinik Sehat Bersama minim):

| Cara | Kasus |
|---|---|
| Ubah field apa saja | Badge `Belum disimpan`, save bar menempel di bawah; pindah brand / `Brand baru` → `Buang perubahan?`; tutup tab → dialog browser |
| `Tambah klaim` / `Tambah dokumen` lalu simpan tanpa diisi | Pesan inline + `aria-invalid`, tidak terkirim |
| Simpan isian yang lolos klien tapi ditolak skema | Mock memvalidasi dengan `nayaBrandSchema` yang sama dengan API (pesan zod berbahasa Inggris), halaman menampilkannya dalam Bahasa Indonesia |
| Skenario Data basi: buat brand baru setelah 5 detik | Simpan berhasil, penyegaran gagal: brand baru tetap tampil (data lama ditandai) |
| Lebih dari 50 brand | `POST brands` 409 `Maksimal 50 brand per workspace.` |

Mode baca saja (`canEdit: false`) tidak terjangkau persona mock (yang bisa membuka Panduan Brand semuanya editor, sama dengan API); dicakup test `brands-page.test.tsx`.

Job Radar (Owner/Admin/PM, Employee 403 seperti Job Analyzer; skenario Normal: 20 lowongan contoh dari 6 sumber gratis, tanpa Upwork):

| Cara | Kasus |
|---|---|
| Tab `Ditandai` | "Senior Product Designer, Design System" (ditandai Sinta), "Backend Engineer, Go" (dengan catatan), "Full-Stack Developer" (juga dilamar) |
| Tab `Dilamar` | "Full-Stack Developer" dengan catatan, "Laravel Developer" dengan badge `Tidak aktif di sumber` (hanya muncul di tab penanda, tidak di `Semua`) |
| `Segarkan` pertama | Berhasil (sinkron terakhir 35 menit lalu), menambah 2 lowongan baru |
| `Segarkan` lagi dalam 5 menit | `POST radar/refresh` 429 `Radar baru saja disinkronkan. Coba lagi dalam N menit.` |
| Catatan > 1000 karakter lewat API | 400 dari `nayaRadarMarkSchema` yang sama dengan API |
| Skenario Ramai | 40 lowongan tambahan: `Muat lebih banyak` muncul |
| Skenario Sebagian gagal | Remote OK gagal di sinkron terakhir; `Segarkan` melaporkan 1 sumber gagal |

## Ganti peran

Lewat **Masuk sebagai** di panel MOCK:

| Akun | Peran | Yang terlihat |
|---|---|---|
| Raka Pratama | Owner | Semua halaman |
| Sinta Maharani | Admin | Semua halaman (Tugas Saya kosong) |
| Dimas Saputra | PM | Semua kecuali Konten |
| Ayu Lestari | Employee, lead desain | Kartu miliknya/timnya; tanpa Agent, Konten, Job, Brand |
| Rizky Firmansyah | Employee, developer | Kartu miliknya saja |

Pilih **Keluar** untuk melihat layar masuk; tombol "Masuk dengan Google" membuka halaman pilih akun.
Kunjungan pertama otomatis masuk sebagai Owner.

## Cek tipe

`bun run check-types` hanya memeriksa `src/`. Untuk `mock/` (tanpa ikut ke build produksi):

```sh
cd apps/naya
bunx tsc -p mock/tsconfig.json
```

## Batasan

- Unduhan .docx, .xlsx, dan .pptx hanya dibuat API asli; di mock tersedia .doc, .xls, dan CSV.
- Jawaban chat agent adalah teks contoh.
