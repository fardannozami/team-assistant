import { useEffect } from 'react'
import { ArrowUpRight, CircleAlert, LoaderCircle, LogIn, ShieldCheck, Smartphone } from 'lucide-react'
import { AUTH_ERRORS } from './access.ts'
import { googleLoginUrl } from './api.ts'
import nayaLogo from './assets/NAYA-logo.webp'
import { BrandMark } from './components/ny-ui/brand.tsx'
import { CARD_ICON, CONTROL_ICON } from './components/ny-ui/icon.ts'

/**
 * Shown instead of the app until the person signs in with their daily account. Light only: the page is
 * wrapped in .ny-theme-light (ny-tokens.css), which pins the light tokens on this subtree, so the logo
 * (dark green "NAYA") stays legible when the browser last used dark. The stored theme is not touched.
 * The sign-in flow is unchanged: "Masuk dengan Google" goes to googleLoginUrl(); `error` is the
 * #auth_error= code consumeAuthRedirect() read from the address.
 */
export function LoginScreen({ error }: { error?: string }) {
  useEffect(() => { document.title = 'Masuk · Naya' }, [])
  const message = error ? AUTH_ERRORS[error] ?? 'Masuk gagal. Coba lagi.' : undefined
  return <main className="ny-login ny-theme-light">
    <div className="ny-login-stack">
      <section className="ny-login-card" aria-labelledby="login-title">
        <img className="ny-login-logo" src={nayaLogo} alt="Naya · Digdaya AI Studio" width={160} height={160} decoding="async"/>
        <div className="ny-login-head">
          <h1 id="login-title" className="ny-login-title">Masuk ke Naya</h1>
          <p className="ny-login-lead">Kantor tim AI Digdaya. Gunakan akun daily Anda; peran Anda di daily menentukan akses di sini.</p>
        </div>
        {message && <p className="ny-login-error" role="alert"><CircleAlert {...CONTROL_ICON}/><span>{message}</span></p>}
        <a className="ny-btn ny-btn--primary ny-login-cta" href={googleLoginUrl()}><LogIn {...CONTROL_ICON}/>Masuk dengan Google</a>
        <div className="ny-login-alt">
          <p className="ny-login-alt-title">Cara lain</p>
          <ul className="ny-login-alt-list">
            <li><ArrowUpRight {...CARD_ICON}/><span>Sudah masuk di daily? Klik <b>Naya</b> di sana.</span></li>
            <li><Smartphone {...CARD_ICON}/><span>Di HP, kirim <kbd className="ny-kbd">NAYA</kbd> ke bot WhatsApp daily untuk mendapat link masuk.</span></li>
          </ul>
        </div>
      </section>
      <p className="ny-login-foot"><ShieldCheck {...CARD_ICON}/><span>Khusus tim internal PT Digdaya Inovasi Gemilang.</span></p>
    </div>
  </main>
}

/** While the session is being checked (App: `me === undefined`). Follows the stored theme, like the shell. */
export function SessionCheck() {
  return <main className="ny-boot" aria-busy="true">
    <div className="ny-boot-inner" role="status">
      <BrandMark size={28}/>
      <span className="ny-boot-text"><LoaderCircle {...CONTROL_ICON} className="ny-spin"/>Memeriksa sesi…</span>
    </div>
  </main>
}
