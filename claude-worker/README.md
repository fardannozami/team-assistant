# claude-worker

Claude Code sebagai orkestrator dan pekerja untuk papan Kanban Hermes. Hermes hanya
menyimpan papan dan kantor Naya (`kanban.dispatch_in_gateway: false`,
`kanban.auto_decompose: false`, lihat [`hermes/`](../hermes/README.md)); skrip ini
yang berpikir.

Setiap kali jalan (tiap menit, dengan lock agar tidak tumpang tindih), papan dikerjakan
sampai habis, maksimal 30 aksi, dengan hingga 3 Claude berjalan bersamaan (`CLAUDE_WORKER_PARALLEL`):

1. Ada tugas di `triage` → Claude memutuskan dikerjakan langsung atau dipecah menjadi
   2–5 subtugas berurutan.
2. Jika tidak, satu tugas `ready` (prioritas tertinggi dulu) → Claude mengerjakannya,
   menulis hasil sebagai komentar, lalu `complete`, `request-review` (jika instruksi
   meminta review manusia), atau `block` (butuh masukan).

Tugas yang gagal dikembalikan ke antrean dan baru dicoba lagi pada run berikutnya.
Begitu sebuah kartu masuk review, worker langsung meminta API daily mengirim WhatsApp
serah terima ke PIC (lihat env di bawah). Tanpa env itu, WhatsApp tetap terkirim lewat
pengecekan 10 menit di worker daily.

## Saat Claude logout atau kena limit

Kalau Claude Code di host logout atau akunnya kena batas pemakaian, tidak ada tugas yang bisa
berhasil. Worker lalu menjeda antrean 10 menit, mencoba lagi, dan seterusnya sampai Claude menjawab.
Owner dan Admin mendapat satu WhatsApp per kejadian lewat `POST /naya/worker-alert` (butuh
`INTERNAL_API_TOKEN` dan `NAYA_WORKSPACE_ID`); yang gagal terkirim dicoba lagi pada percobaan berikutnya.
Alasannya tercatat di `worker.log` (`PAUSED …`) dan `.pause.json`.

- Logout: jalankan `claude auth login` di host sebagai user cron.
- Limit: tunggu sampai reset.

Hapus `.pause.json` untuk mencoba lagi pada menit berikutnya tanpa menunggu jeda habis.

Tes: `python3 -m unittest discover -s claude-worker`.

## Subtugas paralel

Saat memecah, Naya Core menentukan untuk tiap subtugas subtugas sebelumnya mana yang hasilnya
benar-benar dibutuhkan (`after`). Subtugas tanpa ketergantungan langsung `ready` dan dikerjakan
bersamaan. Yang bergantung menunggu sampai hasil yang dibutuhkannya selesai, lalu menerima hasil
itu secara lengkap. Kartu induk menunggu semua subtugas, lalu menyusun hasil akhir. Komentar
pembagian di kartu mencatat urutannya, misalnya "t_c → 3A UX Architect (setelah t_a)".

Batas paralel diatur dengan `CLAUDE_WORKER_PARALLEL` (default 3). Semua run Claude memakai akun
yang sama, jadi turunkan angkanya jika sering terkena batas pemakaian.

## Roster agent

Setiap bagian kartu dikerjakan oleh satu agent dari roster Naya (blueprint v3), yaitu
[`packages/shared/src/naya-roster.json`](../packages/shared/src/naya-roster.json). Saat memecah,
Claude bertindak sebagai Naya Core: ia memilih agent untuk tiap subtugas dan untuk penyusun hasil
akhir, berdasarkan input dan output di kontraknya. Kode agent menjadi assignee task di Hermes.
Saat mengerjakan task, kontrak agent itu (peran, input, output, siapa yang mereview, dan
instruksinya) masuk ke system prompt. Agent bertanda `available: false` (butuh GitHub, penyedia
data kontak, dan sebagainya) tidak pernah dipilih. Agent riset bertanda `web: true` (1A Market &
Account Researcher, 4A Design Trend Scout, 4B Product Opportunity Researcher) dijalankan dengan
tool bawaan Claude Code `WebSearch` dan `WebFetch` saja: tetap tanpa shell, file, atau kode, dan
tanpa `INTERNAL_API_TOKEN` di environment-nya. Gambar yang dilampirkan di kartu, feedback, atau
jawaban (`[gambar:<id>]`) diambil dari API dan ikut diberikan ke Claude. Assignee yang tidak dikenal, misalnya profil Hermes lama,
dikerjakan oleh Generalis.

Di server, salin roster ke sebelah skrip dengan nama `roster.json`. Tanpa file itu, semua task
dikerjakan Generalis seperti sebelumnya:

```sh
scp -P <port> packages/shared/src/naya-roster.json root@<host>:/root/team-assistant/claude-worker/roster.json
```

Claude dijalankan tanpa tool (`--tools ""`): teks tugas hanyalah data, dan tidak ada
akses kode, shell, maupun internet.

## Pasang di VPS

Setiap deploy (`.github/workflows/deploy.yml`) menyalin `worker.py`, `discuss.py`, `skills/`, dan roster
(`roster.json`) ke folder ini, begitu juga file `job-worker/` dan `video-worker/`, lalu me-restart
`naya-discuss` bila terpasang. Crontab, unit systemd, dan login Claude Code tetap dipasang sekali
dengan tangan seperti di bawah.

Prasyarat: Claude Code terpasang dan sudah login untuk `root` (`/root/.local/bin/claude`),
dan folder ini berada di sebelah `docker-compose.prod.yml` (mis.
`/root/team-assistant/claude-worker/`).

Crontab `root`:

```cron
* * * * * cd /root/team-assistant/claude-worker && PATH=/root/.local/bin:/usr/local/bin:/usr/bin:/bin NAYA_NOTIFY_URL=http://localhost:4000/naya/notify INTERNAL_API_TOKEN=… NAYA_WORKSPACE_ID=… /usr/bin/python3 worker.py >> worker.log 2>&1
```

Saat antrean kosong, satu run hanya menjalankan satu `kanban list`. Tiga env terakhir
opsional, tetapi `INTERNAL_API_TOKEN` dan `NAYA_WORKSPACE_ID` wajib untuk **Panduan Brand**: tugas
yang menyebut brand (baris `Brand: … [brand:<id>]`) mengambil Panduan Brand-nya dari API daily
(`NAYA_API_URL`, default host dari `NAYA_NOTIFY_URL`) dan memasukkannya ke system prompt. Tanpa
env itu, tugas tetap dikerjakan tanpa Panduan Brand.

- `NAYA_NOTIFY_URL`: endpoint `/naya/notify` API daily, dilihat dari host.
- `INTERNAL_API_TOKEN`: sama dengan yang dipakai API.
- `NAYA_WORKSPACE_ID`: id workspace Naya.

File yang dibuat saat berjalan (tidak masuk git): `worker.log`, `.lock`, `.pause.json`, dan `work/`
(direktori kerja Claude yang sengaja kosong). Tugas yang masih `running` saat run baru
mulai adalah klaim dari run yang mati (deploy, crash) dan dikembalikan ke antrean;
`hermes kanban` dicoba ulang beberapa kali saat container Hermes sedang di-restart.

## Diskusi lewat WhatsApp (`discuss.py`)

Semua anggota bisa mengetik `DISKUSI [topik]` untuk mengobrol dengan Naya (tanya jawab, brainstorming,
merapikan tulisan) sampai `STOP`. Owner, Admin, dan PM bisa membalas `KIRIM` di tengah diskusi; Naya
lalu menyusun draft brief dari obrolan itu, dan alurnya lanjut seperti `TUGAS` di bawah.

`TUGAS <judul>` di WhatsApp tidak langsung jadi kartu. Naya (Claude Code di host) mendiskusikannya
dulu: menangkap maksudnya, bertanya paling banyak 3 hal, dan menyusun draft brief. Balasan `KIRIM`
mengirim brief itu ke Kanban, `BATAL` membatalkannya, dan `TUGAS LANGSUNG <judul>` melewati diskusi.

`discuss.py` berjalan terus (systemd, bukan cron). Ia long-poll `GET /naya/discussions/next` dengan
token internal, jadi balasan mulai dikerjakan begitu orangnya menulis, tanpa menunggu menit
berikutnya. System prompt, percakapan, dan skema JSON datang dari API; jawabannya dikirim balik ke
`POST /naya/discussions/<id>/answer`, lalu API meneruskannya ke WhatsApp. Claude jalan tanpa tool.

`/etc/systemd/system/naya-discuss.service`:

```ini
[Unit]
Description=Naya TUGAS discussions (Claude Code)
After=network-online.target docker.service

[Service]
WorkingDirectory=/root/team-assistant/claude-worker
Environment=PATH=/root/.local/bin:/usr/local/bin:/usr/bin:/bin
Environment=NAYA_API_URL=http://localhost:4000
Environment=INTERNAL_API_TOKEN=…
Environment=NAYA_WORKSPACE_ID=…
ExecStart=/usr/bin/python3 discuss.py
Restart=always
RestartSec=5
StandardOutput=append:/root/team-assistant/claude-worker/discuss.log
StandardError=append:/root/team-assistant/claude-worker/discuss.log

[Install]
WantedBy=multi-user.target
```

```sh
systemctl daemon-reload && systemctl enable --now naya-discuss
```

Model per jenis percakapan:

- `NAYA_CHAT_MODEL` untuk `DISKUSI`, default `haiku`: murah dan cepat, cukup untuk obrolan.
- `NAYA_DISCUSS_MODEL` untuk brief `TUGAS`, default `sonnet`: brief menentukan hasil kerja agent.

Isi dengan alias (`haiku`, `sonnet`, `opus`) atau nama model lengkap. `NAYA_DISCUSS_PARALLEL` mengatur
berapa orang dijawab bersamaan (default 2). Kalau layanan ini mati, pesan diskusi tidak dibalas; setelah 2 menit
bot memberi tahu orangnya dan menyarankan `TUGAS LANGSUNG`.

### Cadangan asisten AI

Daemon yang sama juga menjadi cadangan asisten AI WhatsApp (workspace operator saja). Kalau penyedia AI
workspace (mis. Gemini) gagal, API mencobanya lagi dua kali (jeda 1 dan 3 detik, `AI_RETRY_DELAYS_MS`
di API). Kalau masih gagal, giliran itu diserahkan ke `discuss.py` lewat `GET /ai/fallback/next`: Claude
menerima percakapan dan daftar tool, lalu menjawab dengan balasan atau satu panggilan tool, yang
dijalankan API seperti biasa (perubahan data tetap dikonfirmasi YA/TIDAK). Selama 3 menit setelah
penyedia gagal, giliran berikutnya langsung ke Claude.

- `NAYA_AI_FALLBACK_MODEL`, default `sonnet`: memilih tool untuk admin, jadi pakai model yang kuat.
- `NAYA_AI_FALLBACK_PARALLEL`, default 2.

Cadangan hanya aktif selama daemon ini polling (API menganggapnya ada bila ada poll dalam 30 detik
terakhir). Tanpa daemon, orangnya mendapat pesan bahwa asisten sedang sibuk.

### Cek Laku

Daemon yang sama mengerjakan halaman **Cek Laku** di Naya (Owner, Admin, PM). Orang mengisi ide dan
target market; `discuss.py` mengambilnya lewat `GET /naya/ideas/next`, lalu Claude menggelar sidang
dewan marketing dengan skill `marketing-council` dan mengirim skor, ringkasan, dan laporan lengkap ke
`POST /naya/ideas/<id>/answer`. Batas waktunya 15 menit. Bila API sedang mati (mis. saat deploy), hasilnya
dikirim ulang sampai 4 kali; bila API menolaknya, cek ditandai gagal.

Claude menilai lima aspek secara terpisah (permintaan pasar 30, pembeda 20, kemampuan bayar 15, untung
per penjualan 20, kemudahan menjangkau pembeli 15); `discuss.py` yang menjumlahkannya menjadi skor.
Bila satu aspek jatuh di pita terendah (mis. tiap penjualan rugi), totalnya dibatasi 44 (*Sulit laku*).
Bobotnya ada di `IDEA_CRITERIA`, patokan nilainya di `IDEA_SYSTEM`.

Sebelum sidang, Claude menyusun peta pesaing (langsung, tidak langsung, pengganti) dan hitungan per
penjualan (harga, biaya, sisa, titik impas; angka perkiraan ditandai). Keduanya tampil di awal laporan dan
menjadi dasar skor. Idenya diadaptasi dari `founder-competitors` dan `founder-cfo` di
[Jakeschincariol/founder-skill](https://github.com/Jakeschincariol/founder-skill) (lisensi MIT); skill-nya
sendiri tidak dipasang karena butuh shell, file, dan sub-agent.

Ide juga bisa datang dari WhatsApp: `CEK LAKU [ide]` (Owner, Admin, PM), dengan teks, foto, PDF, atau Word (.docx). Naya merangkum
ide dan target marketnya lewat jalur diskusi yang sama dengan `TUGAS` (model `NAYA_DISCUSS_MODEL`), dan `KIRIM`
memasukkannya ke antrean ini.

- `NAYA_IDEA_MODEL`, default `sonnet`.
- `NAYA_IDEA_PARALLEL`, default 1.

Skill ada di `skills/marketing-council/`, salinan dari
[coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills) commit `52e78c7`
(v1.0.3, lisensi MIT), tanpa folder `evals/`. Untuk memperbarui, timpa isinya lalu deploy. Claude di sini hanya
punya `WebSearch` dan `WebFetch`, tanpa akses file atau shell, jadi isi skill dan semua profil penasihat
dimasukkan ke system prompt.
