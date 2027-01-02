// New Home Drafting — site interactions
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  // Year
  $('#year').textContent = new Date().getFullYear();

  // Header style on scroll
  const header = $('.site-header');
  const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 40);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  // Mobile nav
  const toggle = $('.nav-toggle');
  const nav = $('#nav');
  const setMenu = (open) => {
    nav.classList.toggle('open', open);
    header.classList.toggle('menu-open', open);
    toggle.setAttribute('aria-expanded', open);
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };
  toggle.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
  $$('#nav a').forEach(a => a.addEventListener('click', () => setMenu(false)));

  // Hero video: show only once it can play; otherwise the animated fallback stays visible.
  const video = $('.hero-video');
  const vToggle = $('.video-toggle');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  video.style.opacity = '0';
  video.style.transition = 'opacity 1s';
  video.addEventListener('canplay', () => {
    video.style.opacity = '1';
    vToggle.hidden = false;
    if (reduceMotion) { video.pause(); vToggle.classList.add('paused'); }
  });
  vToggle.addEventListener('click', () => {
    if (video.paused) { video.play(); vToggle.classList.remove('paused'); vToggle.setAttribute('aria-label', 'Pause background video'); }
    else { video.pause(); vToggle.classList.add('paused'); vToggle.setAttribute('aria-label', 'Play background video'); }
  });

  // Reveal on scroll + stat counters
  const io = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      io.unobserve(e.target);
    });
  }, { threshold: 0.15 });
  $$('.reveal').forEach(el => io.observe(el));

  const countIO = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      const el = e.target, target = +el.dataset.count, dur = 1400, t0 = performance.now();
      const tick = (t) => {
        const p = Math.min((t - t0) / dur, 1);
        el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3)));
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      countIO.unobserve(el);
    });
  }, { threshold: 0.5 });
  $$('[data-count]').forEach(el => countIO.observe(el));

  // Portfolio filter
  const projects = $$('.project');
  $$('.filter').forEach(btn => btn.addEventListener('click', () => {
    $$('.filter').forEach(b => { b.classList.toggle('is-active', b === btn); b.setAttribute('aria-selected', b === btn); });
    const f = btn.dataset.filter;
    projects.forEach(p => p.classList.toggle('is-hidden', f !== 'all' && p.dataset.category !== f));
  }));

  // Lightbox
  const lb = $('.lightbox');
  const lbImg = $('img', lb);
  const lbCap = $('figcaption', lb);
  let current = 0;
  const visible = () => projects.filter(p => !p.classList.contains('is-hidden'));
  const show = (i) => {
    const list = visible();
    current = (i + list.length) % list.length;
    const p = list[current], img = $('img', p);
    lbImg.src = img.src; lbImg.alt = img.alt;
    lbCap.textContent = `${$('h3', p).textContent} — ${$('figcaption p', p).textContent}`;
  };
  let lastFocus;
  const open = (p) => { lastFocus = document.activeElement; show(visible().indexOf(p)); lb.hidden = false; document.body.style.overflow = 'hidden'; $('.lightbox-close').focus(); };
  const close = () => { lb.hidden = true; document.body.style.overflow = ''; lastFocus && lastFocus.focus(); };
  projects.forEach(p => $('.project-btn', p).addEventListener('click', () => open(p)));
  $('.lightbox-close').addEventListener('click', close);
  $('.prev', lb).addEventListener('click', () => show(current - 1));
  $('.next', lb).addEventListener('click', () => show(current + 1));
  lb.addEventListener('click', e => { if (e.target === lb) close(); });
  document.addEventListener('keydown', e => {
    if (lb.hidden) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowLeft') show(current - 1);
    if (e.key === 'ArrowRight') show(current + 1);
  });

  // Fee estimator (pricing lives in js/estimator.js)
  const estForm = $('.estimator-form');
  if (estForm && window.NHDEstimator) {
    const { estimateFee, formatMoney, summarizeEstimate } = window.NHDEstimator;
    const range = $('#est-sqft-range'), num = $('#est-sqft-num');
    const card = $('.estimate-card'), err = $('.est-error', estForm);
    let latest = null;

    const read = () => ({
      projectType: $('input[name="est_type"]:checked', estForm).value,
      sqft: num.value,
      stories: +$('input[name="est_stories"]:checked', estForm).value,
      extras: $$('input[name="est_extra"]:checked', estForm).filter(i => !i.disabled).map(i => i.value),
      rush: $('input[name="est_rush"]', estForm).checked,
    });

    const render = () => {
      const type = $('input[name="est_type"]:checked', estForm).value;
      $$('[data-only]', estForm).forEach(l => {
        const on = l.dataset.only.split(' ').includes(type);
        l.hidden = !on;
        $('input', l).disabled = !on;
      });
      latest = estimateFee(read());
      num.classList.toggle('invalid', !latest.ok);
      err.textContent = latest.ok ? '' : latest.error;
      card.classList.toggle('is-empty', !latest.ok);
      if (!latest.ok) {
        $('.estimate-range', card).textContent = '—';
        $('.estimate-weeks', card).textContent = '';
        $('.estimate-lines', card).replaceChildren();
        return;
      }
      $('.estimate-range', card).textContent = `${formatMoney(latest.low)} – ${formatMoney(latest.high)}`;
      const [w1, w2] = latest.weeks;
      $('.estimate-weeks', card).textContent = `Typical turnaround: ${w1 === w2 ? w1 : `${w1}–${w2}`} weeks`;
      $('.estimate-lines', card).replaceChildren(...latest.lines.map(l => {
        const li = document.createElement('li');
        const a = document.createElement('span'), b = document.createElement('span');
        a.textContent = l.label; b.textContent = formatMoney(l.amount);
        li.append(a, b);
        return li;
      }));
    };

    range.addEventListener('input', () => { num.value = range.value; render(); });
    num.addEventListener('input', () => {
      const v = +num.value;
      if (v >= +range.min && v <= +range.max) range.value = v;
      render();
    });
    estForm.addEventListener('change', render);
    estForm.addEventListener('submit', e => e.preventDefault());
    render();

    // Hand the estimate to the quote form
    const typeOption = { custom: 'Custom Home', casita: 'Casita / ADU', addition: 'Addition', remodel: 'Remodel' };
    $('.estimate-cta', card).addEventListener('click', () => {
      if (!latest || !latest.ok) { num.focus(); return; }
      const cf = $('.contact-form');
      const summary = summarizeEstimate(latest);
      cf.elements.project_type.value = typeOption[latest.projectType];
      cf.elements.sqft.value = latest.sqft.toLocaleString('en-US');
      cf.elements.estimate.value = summary;
      const msg = cf.elements.message;
      const rest = msg.value.replace(/^Online estimate:.*\n*/, '');
      msg.value = `${summary}\n\n${rest}`;
      $('#contact').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
      setTimeout(() => { msg.focus(); msg.setSelectionRange(msg.value.length, msg.value.length); }, reduceMotion ? 0 : 600);
    });
  }

  // Contact form (front-end validation; connect `action` to a form service to receive emails)
  const form = $('.contact-form');
  const status = $('.form-status');
  form.addEventListener('reset', () => { if (form.elements.estimate) form.elements.estimate.value = ''; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    let ok = true;
    $$('[required]', form).forEach(f => {
      const bad = !f.value.trim() || (f.type === 'email' && !/^\S+@\S+\.\S+$/.test(f.value));
      f.classList.toggle('invalid', bad);
      if (bad) ok = false;
    });
    if (!ok) { status.className = 'form-status err'; status.textContent = 'Please fill in your name, a valid email, and a short message.'; return; }

    const action = form.getAttribute('action');
    if (!action || action === '#') {
      status.className = 'form-status ok';
      status.textContent = 'Thanks! (Demo mode — connect the form to a service to receive messages.)';
      form.reset();
      return;
    }
    try {
      const local = location.protocol === 'file:';
      if (local) throw new Error('local');
      const res = await fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(new FormData(form)).toString() });
      if (!res.ok) throw new Error();
      status.className = 'form-status ok';
      status.textContent = 'Thanks! We’ll be in touch within one business day.';
      form.reset();
    } catch {
      status.className = 'form-status err';
      status.textContent = 'Something went wrong. Please call or email us directly.';
    }
  });
})();
