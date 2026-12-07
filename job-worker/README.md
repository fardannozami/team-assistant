# job-worker

Claude Code sebagai mesin **Job Analyzer** di Naya. PM, Owner, atau Admin memasukkan lowongan
freelance (Upwork, Contra, dan lainnya) di halaman *Job Analyzer*: link, teks halaman yang ditempel,
hingga empat screenshot (judul & deskripsi, info lowongan, info klien, kompetisi), dan/atau field yang
diisi manual. Lowongan masuk antrean (`naya_job_analyses`). Skrip ini (cron tiap menit, dengan lock)
mengambil job dari API daily, lalu:

1. bila ada link dan teks halaman tidak ditempel, mengambil teks halamannya lewat layanan reader
   (default [Jina Reader](https://r.jina.ai/), karena Upwork tidak melayani skrip biasa),
2. menjalankan Claude Code dengan teks, field, dan screenshot. Claude:
   - membaca field lowongan (budget, klien, kompetisi) dari halaman dan screenshot,
   - memberi skor 100 poin (Skill 25, Portfolio 20, Budget 15, Clarity 15, Client 15, Long-term 10),
   - memutuskan APPLY, CONSIDER, atau SKIP, dengan red flags dan pertanyaan untuk klien,
   - menulis analisis (Markdown) dan, bila diminta, draf proposal mengikuti profil dan standar
     proposal di Pengaturan Job Analyzer,
3. mengirim hasilnya ke API sebagai JSON terstruktur, atau menandai gagal beserta alasannya.

Satu analisis biasanya 1–3 menit (ditambah tunggu cron, maksimal 1 menit). Batas waktunya 10 menit
(`JOB_WORKER_TIMEOUT`, dalam detik). Job yang masih `running` lebih dari 30 menit (worker mati saat
deploy atau crash) ditandai gagal oleh API pada klaim berikutnya dan bisa dianalisis ulang dari Naya.
Maksimal 10 analisis antre per workspace.

## Keamanan

Claude dijalankan **tanpa tool sama sekali** (`--tools ""`), sama seperti `claude-worker`. Screenshot
dikirim di dalam pesan itu sendiri (`--input-format stream-json`), jadi Claude tidak perlu membaca
file. Isi lowongan hanyalah data: tidak ada akses file, shell, maupun internet, dan token internal
tidak diwariskan ke proses Claude.

Link tidak dibuka langsung dari server: worker hanya memanggil `JOB_WORKER_READER_URL` + link
(http/https saja), jadi alamat internal tidak bisa dijangkau lewat link. Artinya URL lowongan dikirim
ke layanan reader itu. Kosongkan `JOB_WORKER_READER_URL` untuk mematikan pembacaan link; PM tetap bisa
menempel teks halaman atau memakai screenshot.

## Pasang di VPS

Prasyarat: Claude Code terpasang dan sudah login untuk user cron (`/root/.local/bin/claude`), sama
seperti claude-worker dan video-worker. Salin folder ini ke server, mis. `/root/team-assistant/job-worker/`.

Crontab:

```cron
* * * * * cd /root/team-assistant/job-worker && PATH=/root/.local/bin:/usr/local/bin:/usr/bin:/bin NAYA_API_URL=http://localhost:4000 INTERNAL_API_TOKEN=… NAYA_WORKSPACE_ID=… /usr/bin/python3 worker.py >> worker.log 2>&1
```

- `NAYA_API_URL`: API daily dilihat dari host (default `http://localhost:4000`).
- `INTERNAL_API_TOKEN`: sama dengan yang dipakai API.
- `NAYA_WORKSPACE_ID`: id workspace Naya.
- `JOB_WORKER_MODEL` (opsional): model Claude, mis. `sonnet`; kosong memakai default Claude Code.
- `JOB_WORKER_TIMEOUT` (opsional): batas waktu satu analisis dalam detik (default 600).
- `JOB_WORKER_READER_URL` (opsional): prefix reader untuk link (default `https://r.jina.ai/`).

Saat antrean kosong, satu run hanya memanggil `POST /naya/jobs/claim` sekali.

File yang dibuat saat berjalan (tidak masuk git): `worker.log`, `.lock`, dan `work/` (direktori kerja
Claude yang sengaja kosong).

## Siapa yang bisa masuk

Job Analyzer ada di menu Naya untuk Owner, Admin, dan PM. PM bisa masuk dengan dua cara:

- **Email:** admin mengundang email Google PM dengan role PM (Pengaturan › Users), lalu PM masuk ke
  Naya dengan Google. Bila PM itu juga anggota tim (punya nomor WhatsApp), pilih anggotanya di kolom
  *Nomor WhatsApp (anggota)* pada daftar Pengguna. Link WhatsApp lalu masuk ke akun Google yang sama.
- **WhatsApp:** admin mengatur *Posisi* anggota menjadi **PM & Sales** di halaman Anggota. PM mengetik
  **JOB** (langsung ke Job Analyzer) atau **NAYA** ke bot dan mendapat link masuk sekali pakai
  (10 menit). Akun dari WhatsApp otomatis berperan PM, tanpa perlu menghubungkan akun manual.
