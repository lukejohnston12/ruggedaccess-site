/* Rugged Access Project — site-wide behavior. No dependencies. */
(function () {
  'use strict';

  var track = function (name, params) {
    if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
  };

  /* ── Header: shadow on scroll + mobile menu ─────────────────────────── */
  var header = document.querySelector('[data-header]');
  if (header) {
    var onScroll = function () { header.classList.toggle('is-scrolled', window.scrollY > 8); };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  var toggle = document.querySelector('[data-menu-toggle]');
  var nav = document.querySelector('[data-nav]');
  if (toggle && nav) {
    var setMenu = function (open) {
      toggle.setAttribute('aria-expanded', String(open));
      nav.classList.toggle('is-open', open);
    };
    toggle.addEventListener('click', function () {
      setMenu(toggle.getAttribute('aria-expanded') !== 'true');
    });
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('is-open')) { setMenu(false); toggle.focus(); }
    });
  }

  /* ── "Our story" video dialog ───────────────────────────────────────── */
  var dialog = document.querySelector('[data-story-modal]');
  if (dialog && typeof dialog.showModal === 'function') {
    var frameWrap = dialog.querySelector('[data-story-frame]');
    var opener = null;

    var openStory = function (trigger) {
      opener = trigger;
      var id = dialog.getAttribute('data-vimeo-id');
      frameWrap.innerHTML = '<iframe src="https://player.vimeo.com/video/' + id +
        '?autoplay=1&badge=0&autopause=0&dnt=1" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" ' +
        'referrerpolicy="strict-origin-when-cross-origin" title="Introducing Rugged Access Project"></iframe>';
      dialog.showModal();
      track('video_open', { video: 'our_story' });
    };

    document.addEventListener('click', function (e) {
      var t = e.target.closest('[data-story-open]');
      if (!t) return;
      e.preventDefault();
      openStory(t);
    });
    dialog.querySelector('[data-story-close]').addEventListener('click', function () { dialog.close(); });
    // Click on the backdrop closes
    dialog.addEventListener('click', function (e) { if (e.target === dialog) dialog.close(); });
    // Removing the iframe stops playback
    dialog.addEventListener('close', function () {
      frameWrap.innerHTML = '';
      if (opener) opener.focus();
    });
  }

  /* ── Stripe donation Buy Button (loaded on intent) ──────────────────── */
  var mount = document.querySelector('[data-stripe-mount]');
  var STRIPE_SRC = 'https://js.stripe.com/v3/buy-button.js';
  var stripePromise = null;

  var loadStripe = function () {
    if (!mount || mount.getAttribute('data-mounted') === 'true') return;
    if (!stripePromise) {
      stripePromise = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = STRIPE_SRC;
        s.async = true;
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
      });
    }
    stripePromise.then(function () {
      if (mount.getAttribute('data-mounted') === 'true') return;
      mount.setAttribute('data-mounted', 'true');
      mount.innerHTML = '';
      var el = document.createElement('stripe-buy-button');
      el.setAttribute('buy-button-id', mount.getAttribute('data-buy-button-id'));
      el.setAttribute('publishable-key', mount.getAttribute('data-publishable-key'));
      mount.appendChild(el);
    }).catch(function () {
      stripePromise = null;
      mount.innerHTML = '<p>Secure checkout didn’t load. Please refresh and try again.</p>';
    });
  };

  if (mount) {
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-give]')) { loadStripe(); track('donate_intent'); }
    });
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        if (entries.some(function (en) { return en.isIntersecting; })) { loadStripe(); io.disconnect(); }
      }, { rootMargin: '200px 0px' });
      io.observe(mount);
    } else {
      loadStripe();
    }
    if (location.hash === '#donate') loadStripe();
  }

  /* ── Weather in the conditions bar (Open-Meteo, cached 30 min) ──────── */
  var wx = document.querySelector('[data-weather]');
  if (wx) {
    var KEY = 'rap_weather_v3';
    var TTL = 30 * 60 * 1000;
    var describe = function (code) {
      if (code === 0) return 'Clear';
      if (code <= 2) return 'Partly cloudy';
      if (code === 3) return 'Overcast';
      if (code === 45 || code === 48) return 'Fog';
      if (code >= 51 && code <= 67) return 'Rain';
      if (code >= 71 && code <= 77) return 'Snow';
      if (code >= 80 && code <= 82) return 'Showers';
      if (code >= 85 && code <= 86) return 'Snow showers';
      if (code >= 95) return 'Storms';
      return 'Mountain weather';
    };
    var show = function (text) { wx.textContent = text; };
    var cached = null;
    try { cached = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
    if (cached && Date.now() - cached.ts < TTL) {
      show(cached.text);
    } else {
      fetch('https://api.open-meteo.com/v1/forecast?latitude=39.6403&longitude=-106.3742&current=temperature_2m,weather_code&temperature_unit=fahrenheit&timezone=America%2FDenver')
        .then(function (r) { return r.json(); })
        .then(function (d) {
          var cur = d && d.current;
          if (!cur) throw new Error('no data');
          var text = 'Vail ' + Math.round(cur.temperature_2m) + '°F · ' + describe(cur.weather_code);
          show(text);
          try { localStorage.setItem(KEY, JSON.stringify({ ts: Date.now(), text: text })); } catch (e) {}
        })
        .catch(function () { show('Vail Valley conditions unavailable'); });
    }
  }

  /* ── Scroll reveal ──────────────────────────────────────────────────── */
  var reveals = document.querySelectorAll('.reveal');
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!('IntersectionObserver' in window) || reduced) {
    reveals.forEach(function (el) { el.classList.add('is-visible'); });
  } else {
    var rio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-visible'); rio.unobserve(en.target); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    reveals.forEach(function (el) { rio.observe(el); });
  }

  /* ── Equipment Drive meter: count up and fill when seen ─────────────── */
  var meters = Array.prototype.slice.call(document.querySelectorAll('[data-meter]'));
  var money = function (n) { return '$' + Math.round(n).toLocaleString('en-US'); };
  var whole = function (n) { return String(Math.round(n)); };
  var countUp = function (el, from, to, fmt, ms) {
    var start = null;
    var step = function (t) {
      if (start === null) start = t;
      var p = Math.min(1, (t - start) / ms);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(from + (to - from) * eased);
      if (p < 1) window.requestAnimationFrame(step);
    };
    window.requestAnimationFrame(step);
  };
  var animated = meters.length && !reduced && 'IntersectionObserver' in window && window.requestAnimationFrame;
  if (animated) {
    var mio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var m = en.target;
        mio.unobserve(m);
        // Let the browser paint the empty bar first so the width transition runs.
        window.requestAnimationFrame(function () {
          m.classList.add('is-live');
          var count = m.querySelector('[data-meter-count]');
          var pct = m.querySelector('[data-meter-pct]');
          if (count) countUp(count, 0, Number(count.getAttribute('data-meter-count')) || 0, money, 1800);
          if (pct) countUp(pct, 0, Number(pct.getAttribute('data-meter-pct')) || 0, whole, 1800);
        });
      });
    }, { threshold: 0.35 });
    meters.forEach(function (m) {
      m.classList.add('is-armed');
      var count = m.querySelector('[data-meter-count]');
      var pct = m.querySelector('[data-meter-pct]');
      if (count) count.textContent = '$0';
      if (pct) pct.textContent = '0';
      mio.observe(m);
    });
  }

  /* Live total: the bookkeeping run's QuickBooks total plus online gifts since.
     The page keeps the number it was built with if the API can't be reached. */
  var parseList = function (raw) { try { var v = JSON.parse(raw || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  var setNumber = function (m, el, attr, value, fmt) {
    if (!el) return;
    var old = Number(el.getAttribute(attr)) || 0;
    el.setAttribute(attr, value);
    if (!animated) el.textContent = fmt(value);
    else if (m.classList.contains('is-live')) countUp(el, old, value, fmt, 1200);
    // Otherwise the count-up reads the new attribute when the meter scrolls into view.
  };
  var redrawMeter = function (m, raised, updated) {
    var goal = Number(m.getAttribute('data-meter-goal')) || 0;
    var names = parseList(m.getAttribute('data-meter-names'));
    var costs = parseList(m.getAttribute('data-meter-costs')).map(Number);
    if (!goal || !costs.length) return null;
    var width = Math.min(100, raised * 100 / goal);
    var pct = Math.floor(width);

    setNumber(m, m.querySelector('[data-meter-count]'), 'data-meter-count', raised, money);
    setNumber(m, m.querySelector('[data-meter-pct]'), 'data-meter-pct', pct, whole);

    var track = m.querySelector('.meter__track');
    if (track) {
      track.style.setProperty('--meter-value', width.toFixed(2) + '%');
      track.setAttribute('aria-valuenow', raised);
      track.setAttribute('aria-valuetext', money(raised) + ' raised of ' + money(goal) + ', ' + pct + ' percent');
    }

    // Walk the gear in funding order: each piece's state, and what's next up.
    var states = [];
    var prev = 0;
    var nextName = '';
    var nextToGo = 0;
    costs.forEach(function (cost, i) {
      var cum = prev + cost;
      if (raised >= cum) states.push({ state: 'funded', pct: 100 });
      else if (raised > prev) states.push({ state: 'active', pct: Math.floor((raised - prev) * 100 / cost), togo: cum - raised });
      else states.push({ state: 'locked', pct: 0 });
      if (!nextName && raised < cum) { nextName = names[i] || ''; nextToGo = cum - raised; }
      prev = cum;
    });
    if (!nextName && raised < goal) { nextName = 'Contingency & upkeep'; nextToGo = goal - raised; }

    var cum = 0;
    Array.prototype.forEach.call(m.querySelectorAll('.meter__tick'), function (tick, i) {
      cum += costs[i] || 0;
      tick.classList.toggle('is-passed', raised >= cum);
    });

    var next = m.querySelector('.meter__next');
    if (next && nextName) {
      var nameEl = next.querySelector('.meter__next-name');
      var togoEl = next.querySelector('.meter__next-togo');
      if (nameEl && togoEl) {
        nameEl.textContent = nextName;
        togoEl.textContent = money(nextToGo) + ' to go';
      }
    }

    var steps = m.querySelectorAll('.meter__step');
    Array.prototype.forEach.call(steps, function (step, i) {
      var extra = step.classList.contains('meter__step--extra');
      var s = extra
        ? { state: raised >= goal ? 'funded' : raised > prev ? 'active' : 'locked', pct: 0 }
        : states[i];
      if (!s) return;
      step.classList.remove('is-funded', 'is-active', 'is-locked');
      step.classList.add('is-' + s.state);
      if (!extra) step.style.setProperty('--step', s.pct + '%');
      var status = step.querySelector('.meter__step-status');
      if (status) {
        status.textContent = s.state === 'funded' ? 'Funded'
          : s.state === 'active' ? (extra ? 'In progress' : s.pct + '% · ' + money(s.togo) + ' to go') : 'Queued';
      }
    });

    var asof = m.querySelector('.meter__asof');
    if (asof && updated) {
      var day = new Date(updated * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Denver' });
      asof.textContent = 'Updated ' + day + ' · gifts by card, check and cash';
    }
    return states;
  };
  var redrawCards = function (states) {
    var cards = document.querySelectorAll('#equipment-drive .campaign__items .equipment-card');
    Array.prototype.forEach.call(cards, function (card, i) {
      var s = states[i];
      var head = card.querySelector('.equipment-card__head');
      if (!s || !head) return;
      var badge = head.querySelector('.equipment-card__status');
      if (s.state === 'locked') { if (badge) badge.remove(); return; }
      if (!badge) {
        badge = document.createElement('span');
        head.appendChild(badge);
      }
      badge.className = 'equipment-card__status is-' + s.state;
      if (s.state === 'active') { badge.style.setProperty('--step', s.pct + '%'); badge.textContent = s.pct + '% funded'; }
      else { badge.style.removeProperty('--step'); badge.textContent = 'Funded'; }
    });
  };
  var api = window.RAP_SHOP && window.RAP_SHOP.api;
  if (meters.length && api && window.fetch) {
    fetch(api + '/campaign', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        var raised = data && Math.round(Number(data.raised));
        if (!raised || raised <= 0) return;
        var states = null;
        meters.forEach(function (m) { states = redrawMeter(m, raised, Number(data.updated) || 0) || states; });
        if (states) redrawCards(states);
      })
      .catch(function () { /* keep the built number */ });
  }
})();
