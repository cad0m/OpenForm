import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Navigate } from '@tanstack/react-router'
import { motion, MotionConfig } from 'motion/react'
import { api } from '../api'
import { GoogleMark } from './common'
import { EASE } from './landing-motion'
import './signin.css'

const STEPS: [string, string][] = [
  ['Give', 'Answer a classmate’s form, or check if two questions match.'],
  ['Grow', 'Share the data of a survey you ran. It joins the library.'],
  ['Get', 'Spend credits on full datasets and on people to answer yours.'],
]
const rise = (delay: number) => ({ initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, ease: EASE, delay } })

// One card: why on the dark side (the credits you start with, the welcome badge), how on the light side (one button).
// Signed in, this page is the profile. An error on `me` still shows the button: signing in is the way out.
export function SignInPage() {
  const me = useQuery({ queryKey: ['me'], queryFn: () => api.me() })
  const [leaving, setLeaving] = useState(false)
  if (me.isPending) return <div className="loading" aria-label="Loading"><span /><span /><span /></div>
  if (me.data?.signedIn) return <Navigate to="/profile" replace />
  return (
    <MotionConfig reducedMotion="user">
      <div className="pg-signin">
        <motion.div className="si-card" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }}>
          <section className="si-why" aria-labelledby="si-why-title">
            <span className="si-eyebrow">Free to join</span>
            <h2 id="si-why-title">Start with <em>20 free credits.</em></h2>
            <div className="si-medal" aria-hidden>
              <motion.img src="/badges/welcome.webp" alt="" width={150} height={150} draggable={false}
                initial={{ scale: 0.5, rotate: -25, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 200, damping: 14, delay: 0.3 }} />
              <motion.span className="si-chip" initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 420, damping: 16, delay: 0.85 }}>+20</motion.span>
            </div>
            <p className="si-medal-note">Your <b>Welcome</b> badge, the moment you sign in.</p>
            <ol className="si-steps">
              {STEPS.map(([k, v], i) => (
                <motion.li key={k} {...rise(0.5 + i * 0.1)}><b>{k}</b><span>{v}</span></motion.li>
              ))}
            </ol>
          </section>

          <section className="si-how" aria-labelledby="si-title">
            <motion.span className="eyebrow" {...rise(0.15)}>Sign in</motion.span>
            <motion.h1 id="si-title" {...rise(0.2)}>Welcome to <em>OpenForm</em></motion.h1>
            <motion.p className="si-lede" {...rise(0.25)}>A shared library of real survey questions, built by students for students.</motion.p>
            <motion.button className="si-google" disabled={leaving} aria-busy={leaving} {...rise(0.3)} whileTap={{ scale: 0.98 }}
              onClick={() => { setLeaving(true); api.signIn('/profile') }}>
              <span className="si-g"><GoogleMark /></span>
              <span>{leaving ? 'Opening Google…' : 'Continue with Google'}</span>
              {leaving && <span className="si-spin" aria-hidden />}
            </motion.button>
            <motion.p className="si-free" {...rise(0.35)}>No password to create · nothing to pay</motion.p>

            <motion.div className="si-asks" {...rise(0.45)}>
              <h2 className="eyebrow">What we ask Google for</h2>
              <ul>
                <li><span><b>Your name</b>, shown on your profile.</span></li>
                <li><span><b>Your email address</b>, so the answers you give on our Google Forms earn credits for you.</span></li>
              </ul>
              <p className="si-promise">We never see your password, and we can’t read your Gmail, Drive or contacts.</p>
            </motion.div>
          </section>
        </motion.div>
      </div>
    </MotionConfig>
  )
}
