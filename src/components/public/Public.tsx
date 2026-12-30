import React, { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigationType } from 'react-router-dom';
import { MotionConfig, motion, useScroll, useSpring } from 'framer-motion';
import { ArrowRight, ChevronDown, LogIn, Menu, UserPlus, X } from 'lucide-react';
import { EASE, Reveal } from './motion';
import { FOOTER, MENUS } from './site';
import '../../pages/Landing.css';
import '../../styles/public.css';

/* ------------------------------------------------------------------- page */

/** How far down the reader was, for each step in the browser's history. */
const PLACES = 'onboad-places';
const readPlaces = (): Array<[string, number]> => {
  // A fresh visit starts at the top. Only a reload or the Back button brings a place with it.
  const visit = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (!visit || visit.type === 'navigate') return [];
  try {
    return JSON.parse(sessionStorage.getItem(PLACES) ?? '[]');
  } catch {
    return [];
  }
};
const places = new Map(readPlaces());

/** The title in the tab, the text search engines show, and where the page starts. */
export const usePublicPage = (title: string, description: string) => {
  const { hash, key } = useLocation();
  const type = useNavigationType();
  const before = useRef<number>();
  useLayoutEffect(() => {
    before.current = places.get(key);
    const note = () => places.set(key, window.scrollY);
    window.addEventListener('scroll', note, { passive: true });
    return () => window.removeEventListener('scroll', note);
  }, [key]);
  useEffect(() => {
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', description);
  }, [title, description]);
  useEffect(() => {
    // Going back returns to the same place. The browser alone would go to the last "#" link instead.
    if (type === 'POP' && before.current !== undefined) {
      window.scrollTo({ top: before.current, behavior: 'instant' as ScrollBehavior });
      return;
    }
    if (!hash) {
      if (type !== 'POP') window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      return;
    }
    const id = decodeURIComponent(hash.slice(1));
    // "#show-finance" opens one part of the product tour on the landing page.
    document.getElementById(id.startsWith('show-') ? 'showcase' : id)?.scrollIntoView({ block: 'start' });
  }, [hash, key, type]);
};

/** The thin line under the bar: how far down the page you are. */
const Progress: React.FC = () => {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 140, damping: 28, restDelta: 0.001 });
  return <motion.span className="lp-progress" style={{ scaleX }} aria-hidden />;
};

/* -------------------------------------------------------------------- bar */

/* Rendered inline (not in a portal) so the glass styles and CSS variables
   apply. Opens on hover for pointer users and on click for keyboard and touch,
   with a small grace period so the pointer can travel down into the panel. */
const NavMenu: React.FC<{ menu: (typeof MENUS)[number] }> = ({ menu }) => {
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const pointer = useRef('');

  const cancelClose = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };
  const openNow = () => {
    cancelClose();
    setOpen(true);
  };
  const closeSoon = () => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => setOpen(false), 160);
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onOutside = (event: Event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('focusin', onOutside);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('focusin', onOutside);
    };
  }, [open]);

  useEffect(() => cancelClose, []);

  return (
    <div
      className="nav-menu"
      ref={wrapRef}
      onPointerEnter={(e) => e.pointerType === 'mouse' && openNow()}
      onPointerLeave={(e) => e.pointerType === 'mouse' && closeSoon()}
    >
      <button
        type="button"
        className="nav-pill"
        aria-expanded={open}
        /* A mouse already opened the panel on hover, so its click must not shut
           it again. Touch and keyboard switch it on and off. */
        onPointerDown={(event) => { pointer.current = event.pointerType; }}
        onClick={() => {
          if (pointer.current === 'mouse') openNow();
          else setOpen(!open);
          pointer.current = '';
        }}
      >
        {menu.label}
        <ChevronDown size={15} className="nav-pill-caret" aria-hidden />
      </button>
      {open && (
        <div className="nav-dropdown">
          {menu.items.map((item) => (
            <Link key={item.label} to={item.to} className="nav-dropdown-link" onClick={() => setOpen(false)}>
              <span className="nav-dropdown-label">{item.label}</span>
              <span className="nav-dropdown-desc">{item.note}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};

const PHONE_LINKS = [
  { label: 'See the product', to: '/#showcase' },
  { label: 'How it works', to: '/#how-it-works' },
  { label: 'Use cases', to: '/use-cases' },
  { label: 'Help centre', to: '/help' },
  { label: 'Template library', to: '/templates' },
  { label: 'Contact', to: '/contact' },
];

export const PublicNav: React.FC = () => {
  const [open, setOpen] = useState(false);
  const { key } = useLocation();
  useEffect(() => setOpen(false), [key]);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <nav className="lp-nav" aria-label="Main">
      <div className="lp-nav-inner">
        <Link to="/" className="lp-logo">
          <img src="/logo.jpg" alt="" className="lp-logo-image" />
          <span>Onboad</span>
        </Link>

        <div className="lp-nav-center">
          {MENUS.map((menu) => <NavMenu key={menu.label} menu={menu} />)}
          <Link to="/#how-it-works" className="nav-pill nav-pill-extra">How it works</Link>
        </div>

        <div className="lp-nav-right">
          <Link to="/sign-in" className="nav-signin">Sign in</Link>
          <Link to="/sign-up" className="nav-cta">
            Start free
            <ArrowRight size={16} aria-hidden />
          </Link>
        </div>

        <div className="lp-mobile-menu">
          <button type="button" className="mobile-menu-btn-glass" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
          {open && (
            <>
              <div className="mobile-menu-backdrop" onClick={() => setOpen(false)} aria-hidden />
              <div className="mobile-glass-panel">
                <div className="mobile-panel-clean">
                  {PHONE_LINKS.map((link) => <Link key={link.to} to={link.to} className="mobile-clean-link" onClick={() => setOpen(false)}>{link.label}</Link>)}
                </div>
                <div className="mobile-menu-cta">
                  <Link to="/sign-up" className="mobile-btn-primary"><UserPlus size={16} aria-hidden />Start free</Link>
                  <Link to="/sign-in" className="mobile-btn-second"><LogIn size={16} aria-hidden />Sign in</Link>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      <Progress />
    </nav>
  );
};

/* ----------------------------------------------------------------- footer */

const PublicFooter: React.FC = () => {
  const { pathname } = useLocation();
  return (
    <footer className="lp-footer">
      <div className="lp-footer-inner">
        <Link to="/" className="lp-footer-logo">
          <img src="/logo.jpg" alt="" className="lp-logo-image" />
          <span>Onboad</span>
        </Link>
        <div className="lp-footer-columns">
          {FOOTER.map((column) => (
            <div key={column.title} className="lp-footer-column">
              <h2>{column.title}</h2>
              {column.links.map((link) => <Link key={link.to} to={link.to} aria-current={pathname === link.to ? 'page' : undefined}>{link.label}</Link>)}
            </div>
          ))}
        </div>
      </div>
      <div className="lp-footer-bottom">
        <p>© 2026 Onboad. All rights reserved.</p>
      </div>
    </footer>
  );
};

/* ------------------------------------------------------------------ shell */

/** The bar, the soft background and the footer. They stay while the pages between them change. */
export const PublicLayout: React.FC = () => {
  // These pages remember the reader's place themselves (see usePublicPage), also through a reload.
  useEffect(() => {
    const keep = () => sessionStorage.setItem(PLACES, JSON.stringify([...places]));
    window.history.scrollRestoration = 'manual';
    window.addEventListener('pagehide', keep);
    return () => {
      window.history.scrollRestoration = 'auto';
      window.removeEventListener('pagehide', keep);
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="landing-page">
        <a href="#content" className="lp-skip">Skip to the page</a>
        <div className="lp-backdrop" aria-hidden>
          <div className="lp-blob lp-blob-a" />
          <div className="lp-blob lp-blob-b" />
          <div className="lp-blob lp-blob-c" />
          <div className="lp-grid" />
        </div>
        <PublicNav />
        <main id="content"><Suspense fallback={<div className="lp-wait" />}><Outlet /></Suspense></main>
        <PublicFooter />
      </div>
    </MotionConfig>
  );
};

export const CursorTag: React.FC<{ name: string; className: string }> = ({ name, className }) => (
  <div className={`cursor-tag ${className}`}>
    <svg viewBox="0 0 16 16" className="cursor-arrow" aria-hidden>
      <path d="M2 1l12 6.5-5.4 1.4L6.6 14 2 1z" fill="currentColor" />
    </svg>
    <span>{name}</span>
  </div>
);

/** The top of every page behind the footer links. */
export const PageHero: React.FC<{
  eyebrow: string;
  title: React.ReactNode;
  lead: React.ReactNode;
  /** Something small that moves, beside the words. */
  art?: React.ReactNode;
  children?: React.ReactNode;
}> = ({ eyebrow, title, lead, art, children }) => (
  <header className={`pg-hero ${art ? 'has-art' : ''}`}>
    <motion.div className="pg-hero-words" initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.09 } } }}>
      {[
        <p key="e" className="section-eyebrow">{eyebrow}</p>,
        <h1 key="t">{title}</h1>,
        <p key="l" className="pg-lead">{lead}</p>,
        children && <div key="c" className="pg-hero-extra">{children}</div>,
      ].map((part, i) => part && (
        <motion.div key={i} variants={{ hidden: { y: 28 }, show: { y: 0, transition: { duration: 0.6, ease: EASE } } }}>{part}</motion.div>
      ))}
    </motion.div>
    {art && <motion.div className="pg-hero-art" aria-hidden initial={{ x: 40, rotate: 1.5 }} animate={{ opacity: 1, x: 0, rotate: 0 }} transition={{ duration: 0.8, delay: 0.15, ease: EASE }}>{art}</motion.div>}
  </header>
);

/** The dark panel that ends every page. */
export const CtaPanel: React.FC<{ title: string; text: string; tag?: string; second?: { label: string; to: string } }> = ({ title, text, tag, second = { label: 'Ask us a question', to: '/contact' } }) => (
  <section className="cta-section">
    <Reveal from="scale" className="cta-panel">
      <span className="cta-glow" aria-hidden />
      {tag && <CursorTag name={tag} className="tag-cta" />}
      <h2>{title}</h2>
      <p>{text}</p>
      <div className="cta-actions">
        <Link to="/sign-up" className="btn-white">Start free<ArrowRight size={18} aria-hidden /></Link>
        <Link to={second.to} className="btn-outline-light">{second.label}</Link>
      </div>
      <span className="cta-note">Free for 14 days. No card needed.</span>
    </Reveal>
  </section>
);
