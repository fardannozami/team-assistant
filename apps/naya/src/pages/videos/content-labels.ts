import { FileText, Film, Image as ImageIcon, type LucideIcon } from 'lucide-react'
import type { BadgeTone } from '../../components/ny-ui/index.ts'
import type { ContentKind, Platform, Video, VoiceProvider } from './video-model.ts'

// Konten (Fase 5B, NAYA_REDESIGN_RULES.md §5.3 + R-F5): the page's display labels in Indonesian, with
// lucide icons instead of the emoji tabs of video-model.ts. video-model.ts stays frozen (types, PLATFORMS
// docs links, PLATFORMS_OF, postOf, send); every word the redesigned page shows comes from here (G-20).

type VideoStatus = Video['status']
type PostStatus = NonNullable<Video['instagramStatus']>

/** What each kind makes, how it is asked for, and what the finished file is. */
export const KIND_META: Record<ContentKind, { label: string; icon: LucideIcon; about: string; placeholder: string; file: { ext: string; label: string }; running: string }> = {
  blog: {
    label: 'Blog',
    icon: FileText,
    about: 'Artikel bahasa Indonesia 600–1200 kata dalam Markdown, dengan gambar sampul 1200 x 630 piksel.',
    placeholder: 'mis. Cara UMKM memilih aplikasi kasir yang tepat',
    file: { ext: 'jpg', label: 'gambar sampul' },
    running: 'Claude Code sedang menulis artikel dan mendesain gambar sampul',
  },
  post: {
    label: 'Post sosmed',
    icon: ImageIcon,
    about: 'Gambar feed 1080 x 1350 piksel (4:5) dengan caption dan hashtag, siap diposting ke Instagram dan Facebook.',
    placeholder: 'mis. Promo akhir tahun: diskon 20% paket website',
    file: { ext: 'jpg', label: 'gambar' },
    running: 'Claude Code sedang menulis caption dan mendesain gambar',
  },
  reel: {
    label: 'Reels',
    icon: Film,
    about: 'Video 9:16 dengan naskah, voiceover bahasa Indonesia (atau teks kinetik tanpa suara), dan caption.',
    placeholder: 'mis. 3 cara UMKM memakai AI untuk balas chat pelanggan',
    file: { ext: 'mp4', label: 'video' },
    running: 'Claude Code sedang menulis naskah dan merender',
  },
}

export const KIND_ORDER: ContentKind[] = ['blog', 'post', 'reel']

export const STATUS_META: Record<VideoStatus, { label: string; tone: BadgeTone }> = {
  queued: { label: 'Antrean', tone: 'neutral' },
  running: { label: 'Diproses', tone: 'info' },
  done: { label: 'Selesai', tone: 'success' },
  failed: { label: 'Gagal', tone: 'danger' },
}
export const STATUS_ORDER: VideoStatus[] = ['queued', 'running', 'done', 'failed']

export const PLATFORM_ORDER: Platform[] = ['wordpress', 'instagram', 'facebook']

/** What each platform needs, in Indonesian (the docs links stay those of video-model.ts PLATFORMS). */
export const PLATFORM_COPY: Record<Platform, { name: string; tokenLabel: string; about: string; wait: string; action: string; done: string }> = {
  instagram: {
    name: 'Instagram',
    tokenLabel: 'Token akses Instagram',
    about: 'Butuh akun Instagram profesional (Bisnis atau Kreator) dan token akses jangka panjang dari aplikasi Meta dengan izin instagram_business_content_publish. Token diperpanjang otomatis setiap kali memposting.',
    wait: 'Instagram sedang mengambil dan memproses konten. Biasanya 1–5 menit.',
    action: 'Posting',
    done: 'Diposting',
  },
  facebook: {
    name: 'Facebook',
    tokenLabel: 'Token akses Halaman',
    about: 'Post dan Reels diposting ke Halaman Facebook. Butuh token akses Halaman (bukan token akun pribadi) dari aplikasi Meta dengan izin pages_show_list, pages_read_engagement, dan pages_manage_posts. Token Halaman dari token pengguna jangka panjang tidak kedaluwarsa.',
    wait: 'Konten sedang diunggah dan diproses Facebook. Biasanya 1–5 menit.',
    action: 'Posting',
    done: 'Diposting',
  },
  wordpress: {
    name: 'WordPress',
    tokenLabel: 'Application Password',
    about: 'Artikel blog dikirim ke situs WordPress lewat REST API: gambar sampul menjadi gambar unggulan, ringkasan menjadi kutipan. Butuh akun Author, Editor, atau Administrator beserta Application Password-nya (Pengguna › Profil › Application Passwords), bukan kata sandi login. Situs harus HTTPS.',
    wait: 'Gambar sampul dan artikel sedang dikirim ke WordPress. Biasanya kurang dari 1 menit.',
    action: 'Kirim',
    done: 'Dikirim',
  },
}

/** A platform badge on a content card: "Memposting ke Instagram", "Di WordPress", "Gagal ke Facebook". */
export function postBadge(platform: Platform, status: PostStatus): { label: string; tone: BadgeTone } {
  const { name } = PLATFORM_COPY[platform]
  if (status === 'publishing') return { label: `${platform === 'wordpress' ? 'Mengirim' : 'Memposting'} ke ${name}`, tone: 'info' }
  if (status === 'published') return { label: `Di ${name}`, tone: 'success' }
  return { label: `Gagal ke ${name}`, tone: 'danger' }
}

/** Voice providers in Indonesian ("API key" menjadi "kunci API", G-20). */
export const PROVIDER_COPY: Record<VoiceProvider, { name: string; about: string }> = {
  edge: { name: 'Edge TTS (gratis)', about: 'Suara neural Microsoft Edge (Gadis / Ardi). Gratis dan tanpa kunci API, tetapi layanannya tidak resmi: bisa berubah sewaktu-waktu.' },
  gemini: { name: 'Gemini TTS', about: 'Suara Gemini (Kore / Puck), lebih natural dari Edge. Memakai kunci API Gemini di Pengaturan › AI dashboard, jadi tidak perlu kunci baru; kuota gratisnya dipakai bersama fitur AI lain, dan di paket gratis datanya dipakai Google.' },
  google: { name: 'Google Cloud TTS', about: 'Suara WaveNet bahasa Indonesia. Ada kuota gratis tiap bulan, cukup untuk ratusan Reels; akun Google Cloud perlu penagihan aktif. Aktifkan Cloud Text-to-Speech API, lalu buat kunci API.' },
  elevenlabs: { name: 'ElevenLabs', about: 'Kualitas suara terbaik (model multibahasa). Paket gratis tidak boleh untuk konten komersial; pakai paket Starter ke atas untuk konten bisnis.' },
  heygen: { name: 'HeyGen', about: 'TTS HeyGen lewat skill media-use. Biayanya memakai kredit API akun HeyGen Anda.' },
}
export const PROVIDER_ORDER: VoiceProvider[] = ['edge', 'gemini', 'google', 'elevenlabs', 'heygen']

export const GENDER_LABEL = { female: 'Perempuan', male: 'Laki-laki' } as const
