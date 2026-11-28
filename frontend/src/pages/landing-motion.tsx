import { useId, useRef, useState, type ReactNode } from 'react'
import {
  AnimatePresence, motion, useAnimationFrame, useInView, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform, useVelocity, wrap,
} from 'motion/react'

// Motion pieces for the landing page. Each one has a job (guide the eye, show progress, answer a hover);
// none loops for attention, and all of them stand still when the visitor asks for reduced motion.
export const EASE = [0.2, 0.8, 0.2, 1] as const

// A headline line whose words rise one by one from behind a mask.
export function Words({ text, delay = 0 }: { text: string; delay?: number }) {
  // real spaces between the masks, so the line still reads as words (screen readers, copy-paste)
  return text.split(' ').map((w, i, all) => (
    <span key={i}>
      <span className="lp-word">
        <motion.span initial={{ y: '105%' }} animate={{ y: 0 }} transition={{ duration: 0.9, delay: delay + i * 0.06, ease: EASE }}>{w}</motion.span>
      </span>
      {i < all.length - 1 && ' '}
    </span>
  ))
}

// Leans a few pixels toward the cursor, springs back on leave, presses in on click.
export function Magnetic({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion()
  const x = useSpring(0, { stiffness: 220, damping: 18 })
  const y = useSpring(0, { stiffness: 220, damping: 18 })
  return (
    <motion.span className="lp-magnet" style={{ x, y }} whileTap={{ scale: 0.97 }}
      onPointerMove={e => {
        if (reduce) return
        const r = e.currentTarget.getBoundingClientRect()
        x.set((e.clientX - r.left - r.width / 2) * 0.18)
        y.set((e.clientY - r.top - r.height / 2) * 0.3)
      }}
      onPointerLeave={() => { x.set(0); y.set(0) }}>
      {children}
    </motion.span>
  )
}

// Thin line at the top of the page: how far the visitor has read.
export function ReadingProgress() {
  const { scrollYProgress } = useScroll()
  const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 30 })
  return <motion.div className="lp-progress" style={{ scaleX }} aria-hidden />
}

// An endless row that drifts slowly and speeds up a little while the page is scrolled.
// Stops on hover, on the visitor's pause button, and while off screen (no work nobody sees).
export function Marquee({ children, direction = 1, speed = 1.6, paused = false }: { children: ReactNode; direction?: 1 | -1; speed?: number; paused?: boolean }) {
  const reduce = useReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  const visible = useInView(ref)
  const [hover, setHover] = useState(false)
  const x = useMotionValue(0)
  const { scrollY } = useScroll()
  const boost = useTransform(useSpring(useVelocity(scrollY), { damping: 50, stiffness: 400 }), [-1500, 0, 1500], [3, 0, 3], { clamp: false })
  useAnimationFrame((_, delta) => {
    if (reduce || paused || hover || !visible) return
    x.set(x.get() + direction * speed * (1 + Math.min(Math.abs(boost.get()), 4)) * (delta / 1000) * -1)
  })
  // the track holds the row twice, so wrapping at -50% has no seam
  const translate = useTransform(x, v => `${wrap(-50, 0, v)}%`)
  return (
    <div className="lp-marquee" ref={ref} onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}>
      <motion.div className="lp-track" style={{ x: translate }}>{children}</motion.div>
    </div>
  )
}

// A question that opens to its answer with a smooth height change.
export function Faq({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div className={`lp-qa${open ? ' open' : ''}`}>
      <h3>
        <button aria-expanded={open} aria-controls={id} onClick={() => setOpen(o => !o)}>
          {q}<motion.i aria-hidden animate={{ rotate: open ? 45 : 0 }} transition={{ duration: 0.25, ease: EASE }}>+</motion.i>
        </button>
      </h3>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div id={id} className="lp-qa-body" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease: EASE }}>
            <p>{a}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// The vertical line of "How it works" fills with colour as the steps scroll past.
export function useTimeline() {
  const ref = useRef<HTMLOListElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 50%', 'end 50%'] })
  return { ref, fill: useSpring(scrollYProgress, { stiffness: 120, damping: 30 }) }
}
