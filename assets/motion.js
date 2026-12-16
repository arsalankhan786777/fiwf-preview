/* Face It With Faith: the app + motion layer shared by Look B and Look C. Plain JS, no libraries, the browser's own
   scroll (no smooth-scroll script, so scrolling never feels heavy). It sits on fiwf.js (bag, quick add, search, film
   player, popup) and adds: one scroll frame for everything, scroll scenes (--p from 0 to 1), reveals, the silent hero
   loop, the "Added" island, the phone dock, count-ups, the curtain footer, the browser-bar colour, a cursor label and
   buttons that lean to the pointer. When less motion is asked for, every finished state shows and nothing moves. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer: fine) and (hover: hover)').matches;
  const small = matchMedia('(max-width: 899.98px)');
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const IO = 'IntersectionObserver' in window;

  /* ---------- one scroll frame for everything ---------- */
  const subs = [], measures = [];
  let lastY = -1, lastH = -1, ticking = false;
  const frame = force => {
    ticking = false;
    const y = scrollY, H = innerHeight;
    if (!force && y === lastY && H === lastH) return;
    lastY = y; lastH = H;
    for (const f of subs) f(y, H);
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(() => frame(false)); } }, { passive: true });
  let mq = 0;
  const remeasure = () => { cancelAnimationFrame(mq); mq = requestAnimationFrame(() => { measures.forEach(f => f()); frame(true); }); };
  addEventListener('resize', remeasure, { passive: true });
  addEventListener('load', remeasure);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(remeasure);

  /* ---------- arriving: a refresh starts at the top (pinned scenes never jump while pictures settle);
     Back returns to where you were. The head script switched the browser's own restore off. ---------- */
  const yKey = 'fiwf-y:' + location.pathname;
  addEventListener('pagehide', () => { try { sessionStorage.setItem(yKey, String(Math.round(scrollY))); } catch (e) { /* private mode */ } });
  const nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
  if (nav && nav.type === 'back_forward') {
    let y0 = 0; try { y0 = +sessionStorage.getItem(yKey) || 0; } catch (e) { /* private mode */ }
    if (y0 > 0) {
      let moved = false;
      ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(t => addEventListener(t, () => { moved = true; }, { once: true, passive: true }));
      scrollTo(0, y0);
      addEventListener('load', () => { if (!moved && Math.abs(scrollY - y0) > 2) scrollTo(0, y0); }, { once: true });
    }
  }

  /* ---------- in-page links glide with the browser's own smooth scroll and move the focus too ---------- */
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    const t = a && a.hash.length > 1 && document.getElementById(a.hash.slice(1));
    if (!t || e.defaultPrevented) return;
    e.preventDefault();
    if (a.matches('[data-dock-home]')) scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
    else t.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
    t.focus({ preventScroll: true });
  });

  /* ---------- reveals: blocks fade up, headline words rise out of their masks (once) ---------- */
  const foot = $('[data-foot]'), curtain = $('[data-curtain]');
  const curtained = () => !!(curtain && curtain.classList.contains('is-on'));
  const rvs = $$('.rv');
  if (calm || !IO) rvs.forEach(el => el.classList.add('is-in'));
  else {
    // a sideways row (phone product rail, film row) shows all its cards together, so a swipe never meets a blank slot
    const row = el => { const p = el.parentElement; return p && p.scrollWidth > p.clientWidth + 1 ? p : null; };
    const seen = new IntersectionObserver(es => es.forEach(en => {
      if (!en.isIntersecting) return;
      if (foot && foot.contains(en.target) && curtained()) return; // behind the page: the curtain opens it (below)
      const r = row(en.target);
      (r ? Array.from(r.children).filter(c => c.classList.contains('rv')) : [en.target])
        .forEach(el => { el.classList.add('is-in'); seen.unobserve(el); });
    }), { rootMargin: '0px 0px -8% 0px', threshold: .12 });
    rvs.forEach(el => seen.observe(el));
    if (curtain && foot) new IntersectionObserver(([en]) => {
      if (en.isIntersecting && curtained()) $$('.rv', foot).forEach(el => el.classList.add('is-in'));
    }, { threshold: .25 }).observe(curtain);
  }

  /* ---------- curtain: on desktop the page lifts off the footer when the footer fits the screen ---------- */
  if (curtain && foot) {
    measures.unshift(() => {
      const fh = foot.offsetHeight, on = !small.matches && fh < innerHeight - 40;
      curtain.classList.toggle('is-on', on); foot.classList.toggle('is-curtain', on);
      curtain.style.height = on ? fh + 'px' : '';
    });
    if ('ResizeObserver' in window) new ResizeObserver(remeasure).observe(foot);
  }
  if ('ResizeObserver' in window) {
    let bh = 0;
    new ResizeObserver(([en]) => { const h = Math.round(en.contentRect.height); if (h !== bh) { bh = h; remeasure(); } }).observe(document.body);
  }

  /* ---------- scenes: --p runs 0 to 1 while a section is pinned, passes the screen, or leaves the top ---------- */
  const scenes = calm ? [] : $$('[data-scene]').map(el => ({ el, mode: el.dataset.scene, top: 0, h: 0, p: -1, live: true }));
  // where the browser ties CSS animations to the scroll, the scenes run there (motion.css); --p is then not written,
  // and p is still worked out here for the founder words and the Courage Set price
  const sda = !!(window.CSS && CSS.supports && CSS.supports('(view-timeline: --scene block) and (animation-range: exit-crossing 0% exit-crossing 100%)'));
  // founder words light one by one: a word turns on at the middle of its old fade, so the timing is unchanged
  scenes.forEach(s => { const w = $$('.fw', s.el); if (w.length) { s.words = w; s.lit = -1; s.el.classList.add('is-fill'); } });
  const light = s => {
    const n = s.words.length, k = clamp(Math.floor(s.p * (n + 5) - .58) + 1, 0, n);
    if (k !== s.lit) { s.lit = k; s.words.forEach((el, i) => el.classList.toggle('is-lit', i < k)); }
  };
  if (scenes.length) {
    measures.push(() => scenes.forEach(s => { const r = s.el.getBoundingClientRect(); s.top = r.top + scrollY; s.h = r.height; }));
    if (IO) {
      const io = new IntersectionObserver(es => es.forEach(en => {
        const s = scenes.find(x => x.el === en.target); if (!s) return;
        s.live = en.isIntersecting; s.el.classList.toggle('is-live', s.live);
        if (s.live) frame(true); // a jump (Home, dock, anchor) must not leave a stale --p
      }), { rootMargin: '25% 0px' });
      scenes.forEach(s => io.observe(s.el));
    }
    subs.push((y, H) => {
      for (const s of scenes) {
        if (!s.live && s.p >= 0) continue;
        let p;
        if (s.mode === 'top') p = (y - s.top) / Math.max(1, s.h); // while the hero leaves the screen (CSS exit-crossing)
        else if (s.mode === 'pin' && s.h - H >= 60) p = (y - s.top) / (s.h - H);
        else if (s.mode === 'pin') p = (y + H - s.top) / (H * .95); // not pinned (phones): runs while it rises
        else p = (y + H - s.top) / (s.h + H);
        p = clamp(p);
        if (Math.abs(p - s.p) < .0004) continue;
        s.p = p;
        if (!sda) s.el.style.setProperty('--p', p.toFixed(4));
        if (s.words) light(s);
      }
    });
  }

  /* ---------- hero loop: the still first, the silent film once the page has loaded; it rests off screen, behind the
     film player and in a hidden tab. Reduced motion, data saver or a slow line keep the still. ---------- */
  const player = $('#player');
  const line = navigator.connection || {};
  const slow = !!line.saveData || /2g|3g/.test(line.effectiveType || '');
  $$('[data-loop]').forEach(box => {
    const v = $('video', box), btn = $('[data-loop-toggle]', box.closest('section'));
    if (!v || calm || slow) return;
    let want = true, seen = !IO, ready = false;
    const sync = () => {
      if (!ready) return;
      if (want && seen && !document.hidden && !(player && player.open)) { const r = v.play(); if (r && r.catch) r.catch(() => {}); } else v.pause();
    };
    const start = () => {
      v.muted = true;
      v.src = v.dataset.wide && !small.matches ? v.dataset.wide : v.dataset.tall;
      v.addEventListener('playing', () => box.classList.add('is-playing'), { once: true });
      ready = true; if (btn) btn.hidden = false; sync();
    };
    if (IO) new IntersectionObserver(([en]) => { seen = en.isIntersecting; sync(); }, { threshold: .1 }).observe(box);
    document.addEventListener('visibilitychange', sync);
    if (player) ['sheet:open', 'sheet:close'].forEach(t => player.addEventListener(t, () => requestAnimationFrame(sync)));
    if (btn) btn.addEventListener('click', () => {
      want = !want; btn.setAttribute('aria-pressed', String(!want)); btn.setAttribute('aria-label', want ? 'Pause' : 'Play'); sync();
    });
    const go = () => ('requestIdleCallback' in window ? requestIdleCallback(start, { timeout: 1200 }) : setTimeout(start, 250));
    if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true });
  });

  /* ---------- after an add: the island says what went in, carries the Courage Set nudge and opens the bag ---------- */
  const island = $('[data-island]');
  if (island) {
    let next = null, t = 0;
    const hide = () => {
      if (island.matches(':hover, :focus-within')) { t = setTimeout(hide, 1500); return; }
      island.classList.add('is-out');
      t = setTimeout(() => { island.hidden = true; island.classList.remove('is-in', 'is-out'); }, calm ? 0 : 420);
    };
    const show = d => {
      $('[data-island-img]', island).src = d.img;
      $('[data-island-msg]', island).textContent = d.msg;
      $('[data-island-name]', island).textContent = [d.name, d.meta].filter(Boolean).join(' · ');
      const h = $('[data-island-hint]', island); h.textContent = d.hint || ''; h.hidden = !d.hint;
      clearTimeout(t); island.hidden = false; island.classList.remove('is-out'); void island.offsetWidth; island.classList.add('is-in');
      t = setTimeout(hide, d.hint ? 6000 : 4200);
      if (!calm && navigator.vibrate) try { navigator.vibrate(12); } catch (e) { /* not allowed */ }
    };
    const flush = () => { if (next) { const d = next; next = null; show(d); } };
    document.addEventListener('fiwf:added', e => { if (e.detail && e.detail.island) { next = e.detail; setTimeout(flush, 1500); } });
    const quick = $('#quick'); if (quick) quick.addEventListener('sheet:close', flush);
    island.addEventListener('click', e => {
      if (!e.target.closest('[data-open]')) return;
      clearTimeout(t); island.hidden = true; island.classList.remove('is-in', 'is-out');
    });
  }

  /* ---------- phone dock: hides and returns together with the header; Home and Films light up where you are ---------- */
  const dock = $('[data-dock]'), hdr = $('.hdr');
  if (dock && hdr) {
    new MutationObserver(() => dock.classList.toggle('is-hid', hdr.classList.contains('is-hidden'))).observe(hdr, { attributes: true, attributeFilter: ['class'] });
    const home = $('[data-dock-home]', dock), films = $('[data-dock-films]', dock), sec = $('#films');
    let fTop = 0, fH = 0;
    measures.push(() => { if (sec) { const r = sec.getBoundingClientRect(); fTop = r.top + scrollY; fH = r.height; } });
    subs.push((y, H) => {
      if (!small.matches) return;
      const mid = y + H / 2, on = sec && mid > fTop && mid < fTop + fH ? films : y < H * .6 ? home : null;
      [home, films].forEach(b => b && b.classList.toggle('is-on', b === on));
    });
  }

  /* ---------- numbers: apart, the two pieces cost $116; locked together the price rolls to $99, then the struck price and
     the saving appear. In a pinned scene the roll waits for the lock (--p .5); elsewhere it starts once on screen. ---------- */
  const settle = el => { const b = el.closest('.price'); if (b) b.classList.add('is-set'); };
  const counts = $$('[data-count]');
  if (calm || !IO) counts.forEach(settle);
  else {
    const ease = x => (x === 1 ? 1 : 1 - Math.pow(2, -10 * x));
    const run = el => {
      const to = +el.dataset.count, from = +el.dataset.from || 0, t0 = performance.now();
      const tick = now => {
        const x = clamp((now - t0) / 1300);
        el.textContent = String(Math.round(from + (to - from) * ease(x)));
        if (x < 1) requestAnimationFrame(tick); else { el.textContent = el.dataset.count; settle(el); }
      };
      requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { io.unobserve(en.target); run(en.target); } }), { threshold: .6 });
    const waiting = [];
    counts.forEach(el => {
      if (el.getBoundingClientRect().top < innerHeight) { settle(el); return; } // on screen or already passed at load: the final price
      el.textContent = el.dataset.from || '0';
      const sc = scenes.find(s => s.mode === 'pin' && s.el.contains(el));
      if (sc) waiting.push({ el, sc }); else io.observe(el);
    });
    const now = el => { const i = waiting.findIndex(w => w.el === el); if (i > -1) { waiting.splice(i, 1); run(el); } };
    if (waiting.length) {
      subs.push((y, H) => {
        for (let i = waiting.length; i--;) {
          const { el, sc } = waiting[i];
          if (!sc.live) continue;
          if (sc.h - H >= 60 ? sc.p >= .5 : el.getBoundingClientRect().top < H * .86) now(el);
        }
      });
      // a shopper who stops before the pieces lock, or picks a pairing, gets the set price at once (never left on $116)
      const stay = new IntersectionObserver(es => es.forEach(en => {
        clearTimeout(en.target._t);
        if (en.isIntersecting) en.target._t = setTimeout(() => now(en.target), 1400);
      }), { threshold: 1 });
      waiting.forEach(({ el }) => {
        stay.observe(el);
        const box = el.closest('[data-courage]');
        if (box) box.addEventListener('click', e => { if (e.target.closest('.pair')) now(el); });
      });
    }
  }

  /* ---------- the phone's browser bar takes the colour of the section under it ---------- */
  const meta = $('meta[name="theme-color"]'), tcs = $$('[data-tc]');
  if (meta && tcs.length && IO) {
    const io = new IntersectionObserver(es => es.forEach(en => {
      if (en.isIntersecting && !(en.target === foot && curtained())) meta.content = en.target.dataset.tc;
    }), { rootMargin: '0px 0px -94% 0px' });
    tcs.forEach(el => io.observe(el));
  }

  /* ---------- moving rows rest while off screen ---------- */
  if (IO) {
    const rest = new IntersectionObserver(es => es.forEach(en => en.target.classList.toggle('is-off', !en.isIntersecting)));
    $$('[data-mq]').forEach(m => rest.observe(m));
  }

  /* ---------- pictures fade in as they arrive (not the stacked colour layers or the hover photos) ---------- */
  if (!calm) $$('main img[loading="lazy"]').forEach(im => {
    if (im.closest('.piece') || im.matches('.card__img--alt') || (im.complete && im.naturalWidth)) return;
    im.style.opacity = '0';
    const done = () => { im.style.opacity = ''; if (im.animate) im.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: 'cubic-bezier(.2,.7,.2,1)' }); };
    im.addEventListener('load', done, { once: true });
    im.addEventListener('error', () => { im.style.opacity = ''; }, { once: true });
  });

  /* ---------- desktop: a label follows the pointer over films; main buttons lean towards it ---------- */
  if (fine && !calm) {
    const cur = document.createElement('div');
    cur.className = 'cursor'; cur.setAttribute('aria-hidden', 'true'); document.body.appendChild(cur);
    let x = 0, y = 0, on = null, rq = 0;
    const put = () => { rq = 0; cur.style.transform = `translate3d(${x}px,${y}px,0)`; };
    addEventListener('pointermove', e => {
      x = e.clientX; y = e.clientY; if (!rq) rq = requestAnimationFrame(put);
      const t = e.target.closest ? e.target.closest('[data-cursor]') : null;
      if (t !== on) { on = t; cur.classList.toggle('is-on', !!t); if (t) cur.textContent = t.dataset.cursor; }
    }, { passive: true });
    document.addEventListener('pointerleave', () => { on = null; cur.classList.remove('is-on'); });
    addEventListener('scroll', () => { if (on) { on = null; cur.classList.remove('is-on'); } }, { passive: true });
    $$('[data-magnet]').forEach(b => {
      b.addEventListener('pointermove', e => {
        const r = b.getBoundingClientRect();
        b.style.setProperty('--mx', clamp((e.clientX - r.left - r.width / 2) * .16, -6, 6).toFixed(1) + 'px');
        b.style.setProperty('--my', clamp((e.clientY - r.top - r.height / 2) * .24, -6, 6).toFixed(1) + 'px');
      });
      b.addEventListener('pointerleave', () => { b.style.setProperty('--mx', '0px'); b.style.setProperty('--my', '0px'); });
    });
  }

  measures.forEach(f => f());
  frame(true);
  root.classList.add('is-ready');
  window.FIWFMotion = { ready: true, remeasure };
})();
