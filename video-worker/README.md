# video-worker

Claude Code + [HyperFrames](https://hyperframes.dev) sebagai pembuat **Video Reels** di Naya.
Owner/Admin menulis topik di halaman *Video Reels*; topik masuk antrean (`naya_videos`). Skrip ini
(cron tiap menit, dengan lock) mengambil satu job dari API daily, lalu Claude Code:

1. menulis naskah berbahasa Indonesia dengan hook, satu ide per adegan, dan CTA,
2. membuat voiceover TTS bahasa Indonesia (skill `media-use`, lewat CLI `heygen`) dan caption tersinkron,
   atau, untuk video tanpa suara, teks kinetik saja,
3. menganimasikan komposisi HyperFrames 1080×1920 (9:16), lalu merender `final.mp4`,
4. menulis judul dan caption Reels beserta hashtag.

MP4 diunggah ke API (`PUT /naya/videos/:id/file`, disimpan di volume data API) dan job ditandai
selesai, atau gagal beserta alasannya. Satu video biasanya 5–20 menit. Batas waktunya 45 menit
(`VIDEO_WORKER_TIMEOUT`, dalam detik). Maksimal 5 video antre per workspace.

## Keamanan

Berbeda dengan `claude-worker` (tanpa tool), Claude di sini **butuh tool**: menulis file,
`npx hyperframes`, `ffmpeg`, dan `heygen`. Claude berjalan dengan `--permission-mode dontAsk` dan
daftar izin (`VIDEO_WORKER_ALLOWED_TOOLS`), tanpa WebFetch/WebSearch/subagent maupun server MCP, di
folder kerja kosong `work/<job id>`. Daftar izin itu tetap memuat `node`, `npx`, dan `python3`,
jadi anggap Claude punya akses shell sebagai user yang menjalankan cron. Karena itu:

- hanya Owner dan Admin yang bisa mengantrekan topik (diperiksa di API),
- topik diperlakukan sebagai isi video, bukan instruksi,
- sebaiknya jalankan sebagai user khusus tanpa akses ke `/root/team-assistant/.env` dan
  sesi Claude lain, jika memungkinkan.

## Pasang di VPS

Prasyarat di host (bukan di container):

1. **Claude Code** sudah login untuk user cron (`/root/.local/bin/claude`), sama seperti claude-worker.
2. **Node.js 22+**, **ffmpeg/ffprobe**, dan **Chromium** untuk render:
   ```sh
   apt install -y ffmpeg
   npx hyperframes doctor      # memeriksa Node, ffmpeg dan browser; ikuti sarannya bila ada yang kurang
   ```
3. **Skill HyperFrames** untuk Claude Code user itu:
   ```sh
   npx hyperframes skills      # memasang skill hyperframes, media-use, dst. ke ~/.claude/skills
   ```
4. **TTS (HeyGen)**: pasang CLI `heygen` (v0.3.0+, lihat https://developers.heygen.com/cli):
   ```sh
   curl -fsSL https://static.heygen.ai/cli/install.sh | bash   # ke ~/.local/bin
   ```
   API key-nya dibawa sendiri oleh tiap workspace (*bring your own key*): Owner/Admin mengisinya di
   Naya › Video Reels › Pengaturan HeyGen. Key disimpan terenkripsi (`naya_video_settings`), dikirim
   ke worker saat klaim, lalu diberikan ke Claude sebagai `HEYGEN_API_KEY`, yang didahulukan CLI
   `heygen` di atas login yang tersimpan. Tanpa key di Naya, worker memakai login host
   (`heygen auth login`) bila ada.

   Tanpa key di Naya, form hanya bisa membuat video **tanpa suara** (teks kinetik), dan API menolak
   permintaan video bersuara. Sebelum menandai selesai, worker sendiri memeriksa `final.mp4` dengan
   `ffprobe`: harus 1080×1920, durasinya sesuai, dan ada audio bila diminta voiceover.
5. Salin folder ini ke server, mis. `/root/team-assistant/video-worker/`.

Crontab:

```cron
* * * * * cd /root/team-assistant/video-worker && PATH=/root/.local/bin:/usr/local/bin:/usr/bin:/bin NAYA_API_URL=http://localhost:4000 INTERNAL_API_TOKEN=… NAYA_WORKSPACE_ID=… /usr/bin/python3 worker.py >> worker.log 2>&1
```

- `NAYA_API_URL`: API daily dilihat dari host (default `http://localhost:4000`).
- `INTERNAL_API_TOKEN`: sama dengan yang dipakai API.
- `NAYA_WORKSPACE_ID`: id workspace Naya.

Saat antrean kosong, satu run hanya memanggil `POST /naya/videos/claim` sekali.

File yang dibuat saat berjalan (tidak masuk git): `worker.log`, `.lock`, dan `work/`. Folder job
yang berhasil langsung dihapus. Folder job yang gagal disimpan 3 hari (berisi komposisi dan
`claude.log`) untuk dicek. Job yang masih `running` lebih dari 90 menit (worker mati saat deploy
atau crash) ditandai gagal oleh API pada klaim berikutnya.
