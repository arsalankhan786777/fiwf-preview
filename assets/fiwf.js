/* Face It With Faith — homepage behaviour. Plain JS web components, no libraries.
   The same file runs in the preview (data-preview on <html>: local bag + local search) and in the theme
   (Shopify AJAX cart + predictive search). Every visible word comes from the #fiwf-data strings. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const root = document.documentElement;
  const DATA = JSON.parse((document.getElementById('fiwf-data') || {}).textContent || '{}');
  const T = DATA.strings || {};
  const P = DATA.products || {};
  const PREVIEW = root.hasAttribute('data-preview');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  const ROUTE = (window.Shopify && Shopify.routes && Shopify.routes.root) || '/';
  const fill = (s, o) => String(s || '').replace(/\{(\w+)\}/g, (_, k) => (o[k] != null ? o[k] : ''));
  const money = c => { const v = c / 100; return '$' + (v % 1 ? v.toFixed(2) : String(v)); };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
  };
  const icon = n => `<svg class="ico" aria-hidden="true"><use href="#i-${n}"/></svg>`;

  /* ---------- Images: local keys (preview) or Shopify CDN urls (theme) ---------- */
  const IMG = DATA.img || {}, BASE = DATA.imgBase || '';
  const isUrl = k => /^(https?:)?\/\//.test(k);
  const CDN_W = [180, 360, 540, 720, 1000];
  const cdn = (u, w) => u + (u.indexOf('?') > -1 ? '&' : '?') + 'width=' + w;
  const srcset = k => isUrl(k) ? CDN_W.map(w => `${cdn(k, w)} ${w}w`).join(', ') : (IMG[k] || []).map(w => `${BASE}${k}-${w}.webp ${w}w`).join(', ');
  const src = (k, want = 540) => {
    if (isUrl(k)) return cdn(k, want);
    const ws = IMG[k] || []; const w = ws.find(x => x >= want) || ws[ws.length - 1];
    return `${BASE}${k}-${w}.webp`;
  };
  const imgTag = (k, sizes, alt = '') => k ? `<img src="${src(k, 360)}" srcset="${srcset(k)}" sizes="${sizes}" alt="${esc(alt)}" loading="lazy" decoding="async" width="1000" height="1000">` : '';

  /* ---------- Toast (preview notes only) ---------- */
  const toast = (() => {
    let el, t;
    return msg => {
      if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); el.setAttribute('data-preview-ui', ''); }
      ($$('dialog[open]').pop() || document.body).append(el);
      el.textContent = msg;
      requestAnimationFrame(() => el.classList.add('is-on'));
      clearTimeout(t); t = setTimeout(() => el.classList.remove('is-on'), 2600);
    };
  })();

  /* ---------- Sheets: native <dialog> (focus trap, Esc, top layer) + spring slide + drag to close ---------- */
  const Sheet = {
    open(d, opener) {
      if (!d) return;
      // Opened again while it is still sliding shut (e.g. "+" in the bag right after a swap): drop that close and
      // re-show it, so it lands on top of whatever opened meanwhile instead of the tap being lost.
      if (d.open && d._closing) { d._cycle = (d._cycle || 0) + 1; d._closing = false; d.close(); }
      if (d.open) return;
      d._opener = opener || document.activeElement;
      try { d.showModal(); } catch (e) { d.setAttribute('open', ''); }
      root.classList.add('is-locked');
      requestAnimationFrame(() => requestAnimationFrame(() => d.classList.add('is-open')));
      d.dispatchEvent(new Event('sheet:open'));
    },
    close(d) {
      if (!d || !d.open || d._closing) return;
      d._closing = true;
      const cycle = d._cycle = (d._cycle || 0) + 1;
      d.classList.remove('is-open');
      const panel = d.querySelector('.sheet__panel, .player__frame') || d;
      let done = false;
      const finish = () => {
        if (done || d._cycle !== cycle) return; done = true; d._closing = false;
        d.close();
        if (!$$('dialog[open]').length) root.classList.remove('is-locked');
        const o = d._opener; d._opener = null;
        if (o && o.isConnected && o.focus) o.focus({ preventScroll: true });
        d.dispatchEvent(new Event('sheet:close'));
      };
      if (RM.matches) return finish();
      panel.addEventListener('transitionend', function h(e) {
        if (e.target !== panel || e.propertyName !== 'transform') return;
        panel.removeEventListener('transitionend', h); finish();
      });
      setTimeout(finish, 700);
    },
    swap(from, to, opener) { Sheet.close(from); setTimeout(() => Sheet.open(to, opener), RM.matches ? 0 : 240); }
  };

  function dragToClose(d) {
    const panel = d.querySelector('.sheet__panel'); if (!panel) return;
    const side = ['left', 'right', 'bottom', 'top'].find(s => d.classList.contains('sheet--' + s));
    if (!side) return;
    const horiz = side === 'left' || side === 'right';
    let on = false, locked = false, sx = 0, sy = 0, t0 = 0, delta = 0;
    panel.addEventListener('pointerdown', e => {
      if (side === 'bottom' && matchMedia('(min-width:768px)').matches) return;
      if (horiz ? (e.pointerType === 'mouse') : !e.target.closest('.sheet__grab, .qa__media, .pop__top')) return;
      if (e.target.closest('input, label, .opt__row, .chips, .qty, .results')) return;
      on = true; locked = false; sx = e.clientX; sy = e.clientY; t0 = performance.now(); delta = 0;
    });
    panel.addEventListener('pointermove', e => {
      if (!on) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!locked) {
        if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
        if ((Math.abs(dx) > Math.abs(dy)) !== horiz) { on = false; return; }
        locked = true; d.classList.add('is-dragging');
        try { panel.setPointerCapture(e.pointerId); } catch (err) { /* synthetic or ended pointer */ }
      }
      delta = side === 'left' ? Math.min(0, dx) : side === 'right' ? Math.max(0, dx) : side === 'bottom' ? Math.max(0, dy) : Math.min(0, dy);
      panel.style.transform = horiz ? `translateX(${delta}px)` : `translateY(${delta}px)`;
    });
    const end = () => {
      if (!on) return; on = false;
      if (!locked) return;
      d.classList.remove('is-dragging');
      const v = Math.abs(delta) / Math.max(1, performance.now() - t0);
      panel.style.transform = '';
      if (Math.abs(delta) > 90 || v > 0.6) Sheet.close(d);
    };
    panel.addEventListener('pointerup', end);
    panel.addEventListener('pointercancel', end);
  }

  $$('dialog.sheet, dialog.player').forEach(d => {
    d.addEventListener('cancel', e => { e.preventDefault(); Sheet.close(d); });
    d.addEventListener('click', e => { if (e.target === d || e.target.matches('.sheet__scrim, .player__scrim')) Sheet.close(d); });
    dragToClose(d);
  });

  /* ---------- Header: hide on scroll down, show on scroll up; Shop mega menu ---------- */
  class FiwfHeader extends HTMLElement {
    connectedCallback() {
      let last = scrollY, raf = 0, annH = 0;
      const annEl = $('.ann'), measure = () => { annH = annEl ? annEl.offsetHeight : 0; };
      measure(); addEventListener('resize', measure, { passive: true });
      const mega = $('#mega', this), btn = $('[aria-controls="mega"]', this);
      const kbd = () => { try { return !!this.querySelector(':focus-visible'); } catch (e) { return this.contains(document.activeElement); } };
      const tick = () => {
        raf = 0;
        const y = scrollY, ann = annH;
        this.classList.toggle('is-stuck', y > ann + 1);
        const open = mega && mega.classList.contains('is-open');
        if (y > last + 4 && y > ann + 360 && !open && !kbd()) this.classList.add('is-hidden');
        else if (y < last - 4 || y <= ann + 360) this.classList.remove('is-hidden');
        last = y;
      };
      addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(tick); }, { passive: true });
      tick();
      if (!mega || !btn) return;
      let t;
      const show = () => { clearTimeout(t); mega.classList.add('is-open'); btn.setAttribute('aria-expanded', 'true'); };
      const hide = () => { clearTimeout(t); mega.classList.remove('is-open'); btn.setAttribute('aria-expanded', 'false'); };
      btn.addEventListener('click', () => (btn.getAttribute('aria-expanded') === 'true' ? hide() : show()));
      if (matchMedia('(hover: hover)').matches) {
        [btn, mega].forEach(el => {
          el.addEventListener('pointerenter', () => { clearTimeout(t); t = setTimeout(show, 90); });
          el.addEventListener('pointerleave', () => { clearTimeout(t); t = setTimeout(hide, 220); });
        });
      }
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && mega.classList.contains('is-open')) { hide(); btn.focus(); } });
      document.addEventListener('click', e => { if (!btn.contains(e.target) && !mega.contains(e.target)) hide(); });
      mega.addEventListener('focusout', e => { if (!mega.contains(e.relatedTarget) && e.relatedTarget !== btn) hide(); });
    }
  }
  customElements.define('fiwf-header', FiwfHeader);

  /* ---------- Rail: native scroll-snap + arrow buttons ---------- */
  class FiwfRail extends HTMLElement {
    connectedCallback() {
      this.track = $('.rail__track', this);
      const sec = this.closest('section');
      this.prev = sec && $('[data-prev]', sec); this.next = sec && $('[data-next]', sec);
      if (this.prev) this.prev.addEventListener('click', () => this.go(-1));
      if (this.next) this.next.addEventListener('click', () => this.go(1));
      let raf = 0;
      this.track.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; this.update(); }); }, { passive: true });
      if ('ResizeObserver' in window) new ResizeObserver(() => this.update()).observe(this.track);
      this.update();
    }
    go(dir) {
      const item = $('.rail__item', this.track); if (!item) return;
      const gap = parseFloat(getComputedStyle(this.track).columnGap) || 0;
      const step = item.getBoundingClientRect().width + gap;
      const per = Math.max(1, Math.floor((this.track.clientWidth - 2 * parseFloat(getComputedStyle(this.track).paddingLeft) + gap) / step));
      this.track.scrollBy({ left: dir * step * per, behavior: RM.matches ? 'auto' : 'smooth' });
    }
    update() {
      const t = this.track, max = t.scrollWidth - t.clientWidth - 4;
      if (this.prev) this.prev.disabled = t.scrollLeft <= 4;
      if (this.next) this.next.disabled = t.scrollLeft >= max;
      const arrows = this.prev && this.prev.closest('.arrows'); if (arrows) arrows.hidden = max <= 0; // nothing to scroll: no arrows
    }
  }
  customElements.define('fiwf-rail', FiwfRail);

  /* ---------- Product card swatches: switch the lead photo + links to that colour ---------- */
  function cardColor(card, color) {
    const p = P[card.dataset.product]; if (!p) return;
    const c = p.colors.find(x => x.name === color); if (!c) return;
    card.dataset.color = color;
    $$('.sw', card).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.color === color)));
    const lead = $('.card__img:not(.card__img--alt)', card);
    if (c.img && lead) { lead.srcset = srcset(c.img); lead.src = src(c.img); }
    card.classList.toggle('no-alt', !(p.alt && p.alt[color]));
    const v = p.variants.find(x => x.color === color && x.available) || p.variants.find(x => x.color === color);
    if (v) $$('a[href]', card).forEach(a => a.setAttribute('href', a.getAttribute('href').split('?')[0] + '?variant=' + v.id));
    const q = $('[data-quick]', card); if (q) q.dataset.color = color;
  }

  /* ---------- Courage Set pairings (radiogroup with arrow keys) ---------- */
  function pairPick(btn, focus) {
    const box = btn.closest('[data-courage]'); if (!box) return;
    $$('.pair', box).forEach(b => { const on = b === btn; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
    $$('[data-piece="hoodie"] img', box).forEach(i => i.classList.toggle('is-on', i.dataset.color === btn.dataset.hoodie));
    $$('[data-piece="tee"] img', box).forEach(i => i.classList.toggle('is-on', i.dataset.color === btn.dataset.tee));
    if (focus) btn.focus();
  }
  document.addEventListener('keydown', e => {
    const b = e.target.closest && e.target.closest('.pair'); if (!b) return;
    const all = $$('.pair', b.closest('.pairs')), i = all.indexOf(b);
    const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!k) return;
    e.preventDefault(); pairPick(all[(i + k + all.length) % all.length], true);
  });

  /* ---------- Bag: preview adapter (localStorage) and Shopify adapter (AJAX API) ---------- */
  const VAR = {};
  Object.keys(P).forEach(k => P[k].variants.forEach(v => { VAR[v.id] = { p: P[k], v }; }));
  const C = DATA.courage || {};
  const courageKind = handle => (C.tees || []).indexOf(handle) > -1 ? 'tee' : (C.hoodies || []).indexOf(handle) > -1 ? 'hoodie' : null;

  function compute(items) {
    const lines = items.filter(i => VAR[i.id]).map(i => {
      const { p, v } = VAR[i.id];
      const c = p.colors.find(x => x.name === v.color);
      return { key: String(v.id), id: v.id, qty: i.qty, name: p.name, meta: [v.color, v.size].filter(Boolean).join(' / '), url: p.url + '?variant=' + v.id,
        img: (c && c.img) || p.thumb, line: v.price * i.qty, final: v.price * i.qty, disc: [], kind: courageKind(p.handle) };
    });
    // Mirrors the store's automatic discount: buy a tee, get a hoodie C.discount off (one hoodie per tee).
    let tees = lines.filter(l => l.kind === 'tee').reduce((n, l) => n + l.qty, 0);
    lines.filter(l => l.kind === 'hoodie').forEach(l => {
      const k = Math.min(l.qty, tees); if (k < 1) return;
      tees -= k; l.final -= k * C.discount; l.disc.push({ label: T.courage_line, amount: k * C.discount });
    });
    const subtotal = lines.reduce((s, l) => s + l.line, 0), total = lines.reduce((s, l) => s + l.final, 0);
    return { lines, count: lines.reduce((n, l) => n + l.qty, 0), subtotal, discount: subtotal - total, total };
  }
  const PreviewBag = {
    key: 'fiwf-preview-bag',
    read() { try { return JSON.parse(store.get(this.key)) || []; } catch (e) { return []; } },
    write(items) { store.set(this.key, JSON.stringify(items)); },
    async get() { return compute(this.read()); },
    async add(list) {
      const items = this.read();
      list.forEach(({ id, quantity }) => { const it = items.find(i => i.id === id); if (it) it.qty += quantity; else items.push({ id, qty: quantity }); });
      this.write(items); return compute(items);
    },
    async change(key, qty) {
      let items = this.read(); const it = items.find(i => String(i.id) === String(key));
      if (it) it.qty = qty; items = items.filter(i => i.qty > 0);
      this.write(items); return compute(items);
    }
  };
  const ShopifyBag = {
    async req(path, body) {
      const r = await fetch(ROUTE + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) } : { headers: { Accept: 'application/json' } });
      const j = await r.json(); if (!r.ok) throw new Error(j.description || j.message || r.statusText); return j;
    },
    norm(c) {
      const lines = c.items.map(i => ({ key: i.key, id: i.variant_id, qty: i.quantity, name: i.product_title,
        meta: i.variant_title && i.variant_title !== 'Default Title' ? i.variant_title : '', url: i.url, img: i.image || '',
        line: i.original_line_price, final: i.final_line_price, kind: courageKind(i.handle),
        disc: (i.line_level_discount_allocations || []).map(a => ({ label: a.discount_application.title, amount: a.amount })) }));
      return { lines, count: c.item_count, subtotal: c.original_total_price, discount: c.total_discount, total: c.total_price };
    },
    async get() { return this.norm(await this.req('cart.js')); },
    async add(items) { await this.req('cart/add.js', { items }); return this.get(); },
    async change(key, quantity) { return this.norm(await this.req('cart/change.js', { id: key, quantity })); }
  };

  const mini = (key, color, dark) => {
    const p = P[key]; if (!p) return '';
    const c = p.colors.find(x => x.name === color) || p.colors[0] || {};
    const v = p.variants.find(x => x.color === c.name) || p.variants[0];
    const url = p.url + (v ? '?variant=' + v.id : '');
    return `<div class="mini"><a class="mini__img" href="${esc(url)}" tabindex="-1" aria-hidden="true">${imgTag(c.img || p.thumb, '44px')}</a>` +
      `<a class="mini__txt" href="${esc(url)}">${esc(p.name)}<span>${esc([c.name, p.priceLabel].filter(Boolean).join(' · '))}</span></a>` +
      `<button class="mini__add" type="button" data-quick="${esc(key)}" data-color="${esc(c.name || '')}" aria-label="${esc(fill(T.choose_options, { name: p.name }))}">${icon('plus')}</button></div>`;
  };

  const Bag = {
    api: PREVIEW ? PreviewBag : ShopifyBag,
    async init() {
      this.d = $('#cart');
      if (this.d) this.d.addEventListener('click', e => {
        const b = e.target.closest('[data-qty]'); if (!b) return;
        this.change(b.dataset.key, Math.max(0, parseInt(b.dataset.qty, 10) || 0));
      });
      try { this.render(await this.api.get()); } catch (e) { /* offline: keep the static bag */ }
    },
    async add(items) { const c = await this.api.add(items); this.render(c, true); return c; },
    async change(key, qty) {
      const row = this.d && this.d.querySelector(`[data-line="${CSS.escape(key)}"]`); if (row) row.style.opacity = '.5';
      try { this.render(await this.api.change(key, qty)); } catch (e) { if (row) row.style.opacity = ''; toast(e.message); }
    },
    render(c, bump) {
      this.c = c;
      $$('[data-bag-count]').forEach(el => {
        el.textContent = c.count; el.hidden = !c.count;
        if (bump) { el.classList.remove('is-bump'); void el.offsetWidth; el.classList.add('is-bump'); }
      });
      $$('[data-bag-label]').forEach(el => el.setAttribute('aria-label', c.count ? fill(T.bag_count, { n: c.count }) : T.bag));
      if (!this.d) return;
      const body = $('[data-bag-body]', this.d), foot = $('[data-bag-foot]', this.d), ship = $('[data-ship]', this.d);
      $('[data-bag-n]', this.d).textContent = c.count ? `(${c.count})` : '';
      const live = $('[data-bag-live]', this.d); if (live) live.textContent = fill(T.bag_count, { n: c.count });
      if (!c.count) {
        body.innerHTML = $('#bag-empty').innerHTML; foot.hidden = true; ship.hidden = true; return;
      }
      foot.hidden = false; ship.hidden = false;
      const left = Math.max(0, C.threshold - c.total);
      ship.classList.toggle('is-done', !left);
      $('.ship__msg', ship).innerHTML = left ? fill(esc(T.ship_more), { amount: `<b>${money(left)}</b>` }) : esc(T.ship_done);
      $('.ship__bar i', ship).style.setProperty('--p', Math.min(1, c.total / C.threshold).toFixed(3));
      body.innerHTML = `<ul class="lines" role="list">${c.lines.map(l => `<li class="line" data-line="${esc(l.key)}">
        <a class="line__img" href="${esc(l.url)}" tabindex="-1" aria-hidden="true">${imgTag(l.img, '84px')}</a>
        <div><a class="line__title" href="${esc(l.url)}">${esc(l.name)}</a>${l.meta ? `<p class="line__meta">${esc(l.meta)}</p>` : ''}
        ${l.disc.map(x => `<p class="line__disc">${esc(x.label)} −${money(x.amount)}</p>`).join('')}
        <div class="line__row"><div class="qty" role="group" aria-label="${esc(T.qty)}">
        <button type="button" data-qty="${l.qty - 1}" data-key="${esc(l.key)}" aria-label="${esc(fill(T.dec, { name: l.name }))}">${icon('minus')}</button>
        <output>${l.qty}</output>
        <button type="button" data-qty="${l.qty + 1}" data-key="${esc(l.key)}" aria-label="${esc(fill(T.inc, { name: l.name }))}">${icon('plus')}</button></div>
        <button type="button" class="line__rm" data-qty="0" data-key="${esc(l.key)}" aria-label="${esc(fill(T.remove_label, { name: l.name }))}">${esc(T.remove)}</button></div></div>
        <p class="line__price">${l.final < l.line ? `<s>${money(l.line)}</s>` : ''}${money(l.final)}</p></li>`).join('')}</ul>${this.nudge(c)}`;
      const setSave = c.lines.reduce((s, l) => s + (l.kind === 'hoodie' ? l.disc.reduce((a, x) => a + x.amount, 0) : 0), 0);
      const note = $('[data-set-note]', this.d);
      if (note) { note.hidden = !setSave; note.textContent = setSave ? fill(T.set_note, { amount: money(setSave) }) : ''; }
      $('[data-sum]', this.d).innerHTML = `<div><dt>${esc(T.subtotal)}</dt><dd>${money(c.subtotal)}</dd></div>` +
        (c.discount ? `<div class="sum__save"><dt>${esc(T.savings)}</dt><dd>−${money(c.discount)}</dd></div>` : '') +
        `<div class="sum__total"><dt>${esc(T.total)}</dt><dd>${money(c.total)}</dd></div>`;
    },
    nudge(c) {
      const n = k => c.lines.filter(l => l.kind === k).reduce((s, l) => s + l.qty, 0);
      const tee = n('tee'), hood = n('hoodie');
      if (tee !== hood) {
        const [key, color] = tee > hood ? C.suggestHoodie : C.suggestTee;
        return `<div class="nudge"><p class="nudge__k">${esc(T.nudge_k)}</p><p class="nudge__p">${esc(fill(tee > hood ? T.nudge_tee : T.nudge_hoodie, { save: money(C.discount) }))}</p>${mini(key, color)}</div>`;
      }
      const names = new Set(c.lines.map(l => l.name));
      const rec = (C.recommend || []).find(([k]) => P[k] && !names.has(P[k].name));
      return rec ? `<div class="nudge"><p class="nudge__k">${esc(T.also)}</p>${mini(rec[0], rec[1])}</div>` : '';
    }
  };

  /* ---------- Quick add (bottom sheet on phones, dialog on desktop) ---------- */
  const Quick = {
    init() {
      this.d = $('#quick'); if (!this.d) return;
      this.form = $('form', this.d);
      this.d.addEventListener('change', e => {
        if (e.target.name === 'color') { this.color = e.target.value; this.paint(); }
        if (e.target.name === 'size') { this.size = e.target.value; this.paint(true); }
      });
      this.form.addEventListener('submit', e => { e.preventDefault(); this.add(); });
    },
    open(key, color, opener) {
      const p = P[key]; if (!p || !this.d) return;
      if (Player.d && Player.d.open) Player.v.pause();
      this.p = p; this.key = key;
      this.color = p.colors.some(c => c.name === color) ? color : (p.lead || (p.colors[0] && p.colors[0].name) || null);
      this.size = p.sizes.length === 1 ? p.sizes[0] : null;
      $('.qa__title', this.d).textContent = p.name;
      const cs = $('[data-colors]', this.d);
      cs.hidden = !p.colors.length;
      $('.opt__row', cs).innerHTML = p.colors.map((c, i) => `<input type="radio" name="color" id="qc${i}" value="${esc(c.name)}"${c.name === this.color ? ' checked' : ''}><label class="csw" for="qc${i}" style="--sw:${c.hex}" title="${esc(c.name)}"><span class="vh">${esc(c.name)}</span></label>`).join('');
      $('[data-sizes]', this.d).hidden = p.sizes.length < 2;
      const hint = $('.qa__hint', this.d), kind = courageKind(p.handle);
      hint.hidden = !kind;
      if (kind) $('[data-hint]', hint).textContent = fill(kind === 'tee' ? T.hint_tee : T.hint_hoodie, { save: money(C.discount) });
      this.paint();
      Sheet.open(this.d, opener);
    },
    variant() { return this.p.variants.find(v => (v.color || null) === (this.color || null) && (v.size || null) === (this.size || null)); },
    paint(sizeOnly) {
      const p = this.p, d = this.d;
      if (!sizeOnly) {
        const c = p.colors.find(x => x.name === this.color);
        const img = $('.qa__media img', d), k = (c && c.img) || p.thumb;
        img.srcset = srcset(k); img.src = src(k, 720); img.alt = p.name + (c ? ' — ' + c.name : '');
        $('[data-colors] legend span', d).textContent = this.color || '';
        const sz = $('[data-sizes] .opt__row', d);
        sz.innerHTML = p.sizes.map((s, i) => {
          const v = p.variants.find(x => (x.color || null) === (this.color || null) && x.size === s);
          const off = !v || !v.available;
          if (off && this.size === s) this.size = null;
          const why = !v ? T.unavailable : !v.available ? T.sold_out : '';
          return `<input type="radio" name="size" id="qs${i}" value="${esc(s)}"${off ? ' disabled' : ''}${this.size === s ? ' checked' : ''}><label class="size" for="qs${i}"${why ? ` title="${esc(why)}"` : ''}>${esc(s)}${why ? `<span class="vh">, ${esc(why)}</span>` : ''}</label>`;
        }).join('');
      }
      $('[data-sizes] legend span', d).textContent = this.size || (p.sizes.length > 1 ? T.choose_size : '');
      const v = this.variant();
      $('.qa__price', d).textContent = v ? money(v.price) : p.priceLabel;
      const btn = $('.qa__add', d);
      btn.disabled = !!(v && !v.available);
      const one = v ? v.price : (new Set(p.variants.map(x => x.price)).size === 1 ? p.price : 0);
      $('.lbl-add', btn).textContent = v && !v.available ? T.sold_out_msg : one ? fill(T.add_price, { price: money(one) }) : T.add;
      $('.qa__more', d).setAttribute('href', p.url + (v ? '?variant=' + v.id : ''));
    },
    async add() {
      const v = this.variant();
      if (!v) {
        const f = $('[data-sizes]', this.d);
        f.classList.remove('is-shake'); void f.offsetWidth; f.classList.add('is-shake');
        const first = $('input:not(:disabled)', f); if (first) first.focus();
        return;
      }
      const btn = $('.qa__add', this.d);
      btn.setAttribute('aria-busy', 'true');
      try {
        const c = await Bag.add([{ id: v.id, quantity: 1 }]);
        btn.classList.add('is-added');
        const live = $('[data-bag-live]'); if (live) live.textContent = T.added;
        // Looks that show an "Added" island (html[data-added="island"]) keep the shopper on the page instead of
        // opening the bag; the island carries the Courage Set nudge so the set offer is not lost.
        const island = root.dataset.added === 'island';
        const n = k => c.lines.filter(l => l.kind === k).reduce((s, l) => s + l.qty, 0), tee = n('tee'), hood = n('hoodie');
        const col = this.p.colors.find(x => x.name === this.color);
        document.dispatchEvent(new CustomEvent('fiwf:added', { detail: {
          name: this.p.name, meta: [v.color, v.size].filter(Boolean).join(' / '), img: src((col && col.img) || this.p.thumb, 180),
          msg: T.added, hint: tee === hood ? '' : fill(tee > hood ? T.nudge_tee : T.nudge_hoodie, { save: money(C.discount) }), island } }));
        setTimeout(() => {
          btn.classList.remove('is-added'); btn.removeAttribute('aria-busy');
          const cart = $('#cart');
          if (island || (cart && cart.open)) Sheet.close(this.d); else Sheet.swap(this.d, cart);
        }, 650);
      } catch (e) { btn.removeAttribute('aria-busy'); toast(e.message); }
    }
  };

  /* ---------- Search (local index in the preview, Shopify predictive search in the theme) ---------- */
  const Search = {
    init() {
      this.d = $('#search'); if (!this.d) return;
      this.input = $('input[type=search]', this.d); this.out = $('[data-results]', this.d); this.idle = $('[data-search-idle]', this.d);
      let t;
      this.input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => this.run(this.input.value.trim()), 120); });
      this.d.addEventListener('sheet:open', () => setTimeout(() => this.input.focus(), 30));
    },
    async run(q) {
      this.q = q;
      if (!q) { this.out.innerHTML = ''; this.idle.hidden = false; return; }
      let items = [];
      try { items = PREVIEW ? this.local(q) : await this.remote(q); } catch (e) { items = []; }
      if (q !== this.q) return;
      this.idle.hidden = true;
      const all = `<a class="link-arrow search__all" href="${ROUTE}search?q=${encodeURIComponent(q)}">${esc(fill(T.search_for, { q }))} ${icon('arrow')}</a>`;
      this.out.innerHTML = items.length
        ? `<ul class="results" role="list">${items.map(i => `<li><a class="result" href="${esc(i.url)}"><span class="result__img">${imgTag(i.img, '64px')}</span><span><b>${esc(i.name)}</b><span>${esc(i.price)}</span></span></a></li>`).join('')}</ul>${all}`
        : `<p class="search__none">${esc(fill(T.search_none, { q }))}</p>${all}`;
    },
    local(q) {
      const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
      return Object.keys(P).map(k => P[k]).filter(p => terms.every(t => p.find.indexOf(t) > -1)).slice(0, 6)
        .map(p => ({ name: p.name, url: p.url, price: p.priceLabel, img: p.thumb }));
    },
    async remote(q) {
      const r = await fetch(`${ROUTE}search/suggest.json?q=${encodeURIComponent(q)}&resources[type]=product&resources[limit]=6`);
      const j = await r.json();
      return ((j.resources && j.resources.results && j.resources.results.products) || [])
        .map(p => ({ name: p.title, url: p.url, price: money(Math.round(parseFloat(p.price) * 100)), img: p.image }));
    }
  };

  /* ---------- Film player: full screen, swipe between films, drag down to close, end card ---------- */
  const Player = {
    init() {
      this.d = $('#player'); if (!this.d) return;
      this.v = $('video', this.d); this.frame = $('.player__frame', this.d); this.end = $('.player__end', this.d);
      this.films = DATA.films || [];
      this.bars = $('.player__bar', this.d);
      this.bars.innerHTML = this.films.map(() => '<span><i></i></span>').join('');
      this.v.addEventListener('timeupdate', () => this.progress());
      this.v.addEventListener('ended', () => { this.end.hidden = false; this.progress(); });
      this.v.addEventListener('play', () => this.d.classList.remove('is-paused'));
      this.v.addEventListener('pause', () => { if (!this.v.ended) this.d.classList.add('is-paused'); });
      $('[data-sound]', this.d).addEventListener('click', () => { this.v.muted = !this.v.muted; this.sound(); });
      $('[data-prev]', this.d).addEventListener('click', () => this.go(-1));
      $('[data-next]', this.d).addEventListener('click', () => this.go(1));
      $('[data-replay]', this.d).addEventListener('click', () => { this.end.hidden = true; this.v.currentTime = 0; this.play(); });
      this.d.addEventListener('sheet:close', () => { this.v.pause(); this.v.removeAttribute('src'); this.v.load(); });
      this.d.addEventListener('keydown', e => {
        if (e.target.closest('a, button, input') && (e.key === ' ' || e.key === 'Enter')) return;
        if (e.key === 'ArrowRight') this.go(1);
        else if (e.key === 'ArrowLeft') this.go(-1);
        else if (e.key === ' ' || e.key === 'k') { e.preventDefault(); this.toggle(); }
        else if (e.key === 'm') { this.v.muted = !this.v.muted; this.sound(); }
      });
      this.gestures();
    },
    open(i, opener) { if (!this.d || !this.films.length) return; this.load(i); Sheet.open(this.d, opener); this.play(); },
    load(i) {
      const n = this.films.length; this.i = ((i % n) + n) % n;
      const f = this.films[this.i];
      this.v.poster = src(f.poster, 720); this.v.src = f.src; this.end.hidden = true;
      $('[data-title]', this.d).textContent = f.title; $('[data-tag]', this.d).textContent = f.theme;
      $('[data-end-shop]', this.d).setAttribute('href', f.shop); $('[data-end-follow]', this.d).setAttribute('href', f.home);
      this.v.muted = f.audio === false || this.v.muted; $('[data-sound]', this.d).hidden = f.audio === false;
      const look = f.look.map(([k, c]) => mini(k, c)).join('');
      $('[data-look]', this.d).innerHTML = look; $('[data-end-look]', this.d).innerHTML = look;
      this.progress();
    },
    play() {
      const p = this.v.play();
      if (p && p.catch) p.catch(() => { this.v.muted = true; this.sound(); this.v.play().catch(() => this.d.classList.add('is-paused')); });
      this.sound();
    },
    toggle() { if (!this.end.hidden) return; if (this.v.paused) this.play(); else this.v.pause(); },
    go(dir) { this.load(this.i + dir); this.play(); },
    sound() { const b = $('[data-sound]', this.d); b.setAttribute('aria-pressed', String(!this.v.muted)); $('use', b).setAttribute('href', this.v.muted ? '#i-muted' : '#i-sound'); },
    progress() {
      const p = this.v.duration ? this.v.currentTime / this.v.duration : 0;
      $$('i', this.bars).forEach((el, j) => el.style.setProperty('--p', j < this.i ? 1 : j > this.i ? 0 : (this.v.ended ? 1 : p).toFixed(4)));
    },
    gestures() {
      let on = false, axis = null, sx = 0, sy = 0, dx = 0, dy = 0, t0 = 0;
      const f = this.frame;
      f.addEventListener('pointerdown', e => {
        if (e.target.closest('button, a') || e.target.closest('.player__end')) return;
        on = true; axis = null; sx = e.clientX; sy = e.clientY; dx = dy = 0; t0 = performance.now();
      });
      f.addEventListener('pointermove', e => {
        if (!on) return;
        dx = e.clientX - sx; dy = e.clientY - sy;
        if (!axis && Math.hypot(dx, dy) > 9) {
          axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
          try { f.setPointerCapture(e.pointerId); } catch (err) { /* synthetic or ended pointer */ }
          if (axis === 'y') this.d.classList.add('is-dragging');
        }
        if (axis === 'y') f.style.transform = `translateY(${Math.max(0, dy)}px) scale(${1 - Math.min(Math.max(0, dy), 400) / 3000})`;
      });
      const up = () => {
        if (!on) return; on = false;
        if (!axis) { if (performance.now() - t0 < 450) this.toggle(); return; }
        this.d.classList.remove('is-dragging'); f.style.transform = '';
        if (axis === 'y' && dy > 110) Sheet.close(this.d);
        else if (axis === 'x' && Math.abs(dx) > 60) this.go(dx < 0 ? 1 : -1);
      };
      f.addEventListener('pointerup', up);
      f.addEventListener('pointercancel', () => { on = false; this.d.classList.remove('is-dragging'); f.style.transform = ''; });
    }
  };

  /* ---------- Email: popup (after ~20 s or real engagement) + Faith List form ---------- */
  const Pop = {
    init() {
      this.d = $('#pop'); if (!this.d) return;
      const q = new URLSearchParams(location.search).get('popup');
      $('[data-pop-no]', this.d).addEventListener('click', () => Sheet.close(this.d));
      this.d.addEventListener('sheet:close', () => { if (!store.get('fiwf-sub')) store.set('fiwf-pop-no', String(Date.now())); });
      if (q === 'now') { setTimeout(() => this.show(), 400); return; }
      if (q === 'off' || store.get('fiwf-sub') || Date.now() - (+store.get('fiwf-pop-no') || 0) < 7 * 864e5) return;
      if (/customer_posted=true/.test(location.search)) { store.set('fiwf-sub', '1'); return; }
      this.t = setTimeout(() => this.show(), 20000);
      const onScroll = () => {
        if (performance.now() < 8000 || scrollY + innerHeight < document.documentElement.scrollHeight * 0.5) return;
        removeEventListener('scroll', onScroll); this.show();
      };
      addEventListener('scroll', onScroll, { passive: true });
    },
    show() {
      if (this.shown) return;
      if ($$('dialog[open]').length) { clearTimeout(this.t); this.t = setTimeout(() => this.show(), 5000); return; }
      this.shown = true; clearTimeout(this.t); Sheet.open(this.d);
    }
  };
  document.addEventListener('submit', e => {
    if (PREVIEW && e.target.matches('form[role=search]')) {
      e.preventDefault(); const q = new FormData(e.target).get('q') || '';
      toast('Theme link: /search?q=' + q); return;
    }
    const f = e.target.closest('form[data-news]'); if (!f) return;
    store.set('fiwf-sub', '1');
    if (!PREVIEW) return; // theme: Shopify's customer form posts natively
    e.preventDefault();
    const ok = document.createElement('p'); ok.className = 'news-ok'; ok.setAttribute('role', 'status');
    ok.innerHTML = icon('check') + esc(T.news_ok);
    f.replaceWith(ok);
    const d = ok.closest('dialog'); if (d) setTimeout(() => Sheet.close(d), 3000);
  });

  /* ---------- One click handler for the whole page ---------- */
  document.addEventListener('click', e => {
    const t = e.target;
    if (!t.closest) return;
    const op = t.closest('[data-open]');
    if (op) {
      e.preventDefault();
      const d = document.getElementById(op.dataset.open), cur = op.closest('dialog');
      if (cur && cur !== d) Sheet.swap(cur, d, op); else Sheet.open(d, op);
      return;
    }
    const q = t.closest('[data-quick]');
    if (q) { e.preventDefault(); Quick.open(q.dataset.quick, q.dataset.color, q); return; }
    const f = t.closest('[data-film-open]');
    if (f) { e.preventDefault(); Player.open(parseInt(f.dataset.filmOpen, 10) || 0, f); return; }
    const c = t.closest('[data-close]');
    if (c) { Sheet.close(c.closest('dialog')); return; }
    const sw = t.closest('.card .sw');
    if (sw) { cardColor(sw.closest('.card'), sw.dataset.color); return; }
    const pr = t.closest('.pair');
    if (pr) { pairPick(pr); return; }
    if (PREVIEW) {
      const a = t.closest('a[href]'); if (!a || e.defaultPrevented) return;
      const h = a.getAttribute('href');
      if (h.charAt(0) === '/') { e.preventDefault(); toast('Theme link: ' + decodeURI(h)); }
      else if (/^https?:/.test(h)) { a.target = '_blank'; a.rel = 'noopener'; }
    }
  });

  /* ---------- Preview only: type option A/B ---------- */
  if (PREVIEW) {
    $$('[data-type-set]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.typeSet === root.dataset.type));
      b.addEventListener('click', () => {
        root.dataset.type = b.dataset.typeSet; store.set('fiwf-type', b.dataset.typeSet);
        $$('[data-type-set]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      });
    });
  }

  Quick.init(); Search.init(); Player.init(); Pop.init(); Bag.init();
})();
