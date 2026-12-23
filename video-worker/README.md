# video-worker

Claude Code sebagai pembuat **Konten** di Naya: artikel blog, post media sosial, dan Video Reels
(dengan [HyperFrames](https://hyperframes.dev)). Owner/Admin menulis topik di halaman *Konten* dan
memilih jenisnya; topik masuk antrean (`naya_videos`, kolom `kind`). Skrip ini (cron tiap menit,
dengan lock) mengambil satu job dari API daily.

**Blog** dan **Post sosmed**: Claude Code menulis artikel Markdown (blog, 600–1200 kata, plus
ringkasan) atau caption dan hashtag (post), lalu mendesain gambarnya sebagai satu file HTML dan
merendernya dengan Chromium headless ke `final.png`: 1200×630 untuk sampul blog, 1080×1350 (4:5)
untuk post. Worker memeriksa ukurannya dengan `ffprobe`, mengubahnya ke JPEG dengan `ffmpeg`
(Instagram hanya menerima JPEG), lalu mengunggahnya. Batas waktunya 20 menit.

**Reels**: Claude Code:

1. menulis naskah berbahasa Indonesia dengan hook, satu ide per adegan, dan CTA,
2. membuat voiceover TTS bahasa Indonesia dan caption tersinkron, atau teks kinetik saja untuk
   video tanpa suara. Penyedia suara dipilih per workspace di Naya:
   - **Edge TTS**: default, gratis, tanpa key.
   - **Gemini TTS**: lebih natural, memakai key Gemini dari Pengaturan › AI dashboard, lewat `tts.py`.
   - **Google Cloud TTS** atau **ElevenLabs**: lewat `tts.py`.
   - **HeyGen**: lewat skill `media-use` dan CLI `heygen`.
3. menganimasikan komposisi HyperFrames 1080×1920 (9:16), lalu merender `final.mp4`,
4. menulis judul dan caption Reels beserta hashtag.

MP4 diunggah ke API (`PUT /naya/videos/:id/file`, disimpan di volume data API) dan job ditandai
selesai, atau gagal beserta alasannya. Bila workspace menyalakan *Posting otomatis* Instagram atau Facebook,
API langsung memposting video yang selesai ke sana; worker tidak ikut campur (lihat `docs/naya.md`,
*Posting to Instagram and Facebook*). Satu video biasanya 5–20 menit. Batas waktunya 45 menit
(`VIDEO_WORKER_TIMEOUT`, dalam detik; harus di bawah 90 menit, worker memberi peringatan di log bila
tidak). Saat waktu habis, seluruh proses render (Claude, Chromium, ffmpeg, npx) dihentikan dan
`claude.log` tetap ditulis. Maksimal 5 video antre per workspace.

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
2. **Node.js 22+**, **ffmpeg/ffprobe**, dan **Chromium** untuk render. Gambar blog dan post dirender
   dengan perintah `chromium`, `chromium-browser`, atau `google-chrome` (salah satu harus ada di `PATH`,
   atau Claude memakai Chrome yang dipasang HyperFrames lewat `node`):
   ```sh
   apt install -y ffmpeg
   npx hyperframes doctor      # memeriksa Node, ffmpeg dan browser; ikuti sarannya bila ada yang kurang
   ```
3. **Skill HyperFrames** untuk Claude Code user itu:
   ```sh
   npx hyperframes skills      # memasang skill hyperframes, media-use, dst. ke ~/.claude/skills
   ```
4. **TTS** (Reels saja). Penyedia suara dipilih Owner/Admin di Naya › Konten › Reels › Suara, beserta suara
   perempuan atau laki-laki.
   - **Edge TTS** (default, gratis, tanpa key) butuh paket Python `edge-tts`, dan **Gemini TTS** butuh
     `faster-whisper` (lihat di bawah). Ubuntu tidak
     mengizinkan `pip` global, jadi pasang di venv di folder ini. `tts.py` otomatis memakainya:
     ```sh
     apt install -y python3-venv
     python3 -m venv .venv && .venv/bin/pip install edge-tts faster-whisper
     .venv/bin/python -c 'from faster_whisper import WhisperModel; WhisperModel("small", device="cpu", compute_type="int8")'  # unduh model sekali, ±500 MB
     ```
   - **Gemini TTS** memakai API key Gemini workspace dari Pengaturan › AI di dashboard (penyedia AI harus
     Gemini). Tidak ada key baru, tetapi kuota gratisnya dipakai bersama fitur AI lain. Gemini tidak
     memberi waktu tiap kata, jadi `tts.py` mendengarkan hasil suaranya dengan Whisper (lokal, gratis) lalu
     mencocokkannya dengan naskah. Tanpa `faster-whisper` atau bila naskahnya tidak dikenali, job gagal
     dengan alasannya, bukan menghasilkan video yang tidak sinkron. Model Whisper bisa diganti dengan
     `NAYA_WHISPER_MODEL` (default `small`). Model Gemini-nya
     bisa diganti dengan `NAYA_GEMINI_TTS_MODEL` (default `gemini-3.8-flash-tts`).
   - **Google Cloud TTS** dan **ElevenLabs** hanya butuh API key, yang diisi di Naya. Untuk Google,
     aktifkan *Cloud Text-to-Speech API* di project-nya.
   - **HeyGen** butuh CLI `heygen` (v0.3.0+, lihat https://developers.heygen.com/cli):
     ```sh
     curl -fsSL https://static.heygen.ai/cli/install.sh | bash   # ke ~/.local/bin
     ```

   Key Google, ElevenLabs, dan HeyGen dibawa sendiri oleh tiap workspace (*bring your own key*). Key
   disimpan terenkripsi (`naya_video_settings`) dan dikirim ke worker saat klaim:
   - Untuk Edge, Gemini, Google, dan ElevenLabs, Claude menjalankan `python3 tts.py narration.txt`
     (`NAYA_TTS_PROVIDER`, `NAYA_TTS_VOICE`, `NAYA_TTS_KEY`). Hasilnya `voice.mp3`, `words.json`
     (waktu tiap kata untuk caption), dan `sentences.json` (waktu tiap kalimat untuk adegan).
   - Untuk HeyGen, key diberikan sebagai `HEYGEN_API_KEY`.

   Bila penyedia yang dipilih belum punya key, form hanya bisa membuat video **tanpa suara**, dan
   API menolak permintaan video bersuara. Sebelum menandai selesai, worker sendiri memeriksa
   `final.mp4` dengan `ffprobe`: harus 1080×1920, durasinya sesuai, dan ada audio bila diminta
   voiceover.
5. Salin folder ini ke server, mis. `/root/team-assistant/video-worker/`.

Crontab:

```cron
* * * * * cd /root/team-assistant/video-worker && PATH=/root/.local/bin:/usr/local/bin:/usr/bin:/bin NAYA_API_URL=http://localhost:4000 INTERNAL_API_TOKEN=… NAYA_WORKSPACE_ID=… /usr/bin/python3 worker.py >> worker.log 2>&1
```

- `NAYA_API_URL`: API daily dilihat dari host (default `http://localhost:4000`).
- `INTERNAL_API_TOKEN`: sama dengan yang dipakai API.
- `NAYA_WORKSPACE_ID`: id workspace Naya.

Saat antrean kosong, satu run hanya memanggil `POST /naya/videos/claim` sekali.

File yang dibuat saat berjalan (tidak masuk git): `worker.log`, `.lock`, `.venv/`, dan `work/`. Folder job
yang berhasil langsung dihapus. Folder job yang gagal disimpan 3 hari (berisi komposisi dan
`claude.log`) untuk dicek. Job yang masih `running` lebih dari 90 menit (worker mati saat deploy
atau crash) ditandai gagal oleh API pada klaim berikutnya.
