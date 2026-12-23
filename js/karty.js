/* Návrh 02 v2 – Noir a zlato · sběratelské karty psů
   Vějíř se sestaví z karet v HTML (jediný zdroj obsahu). Klik = karta přeletí doprostřed (FLIP),
   klik / Enter / mezerník = otočení, šipky a přejetí prstem = další karta, Esc / křížek / klik mimo = zpět do vějíře. */
(function () {
  'use strict';
  var sekce = document.querySelector('[data-karty]');
  if (!sekce) return;
  var vejir = sekce.querySelector('[data-vejir]');
  var prohl = sekce.querySelector('[data-prohlizec]');
  var karty = Array.prototype.slice.call(sekce.querySelectorAll('[data-karta]'));
  if (!vejir || !prohl || !karty.length) return;

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var jemny = window.matchMedia('(hover: hover) and (pointer: fine)');
  var N = karty.length;
  var EASE = 'cubic-bezier(.2, .8, .2, 1)';
  var sloty = [], tlacitka = [];
  var aktualni = -1, otevreno = false, zavira = false, prechod = false;

  function dvoj(n) { return (n < 10 ? '0' : '') + n; }
  /* předložka před počtem: „1 ze 7“, „1 ze 6“, ale „1 z 5“ */
  function zZe(n) { return /^(4|6|7|1[467]|[467]\d|1\d\d)$/.test(String(n)) ? 'ze' : 'z'; }
  function klidne() { return reduce.matches; }

  /* ---------- vějíř ---------- */
  karty.forEach(function (k, i) {
    var li = document.createElement('li');
    li.className = 'vejir__slot';
    li.style.setProperty('--i', i);
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'vejir__karta ' + Array.prototype.filter.call(k.classList, function (c) { return c.indexOf('p-') === 0 || c.indexOf('karta--') === 0; }).join(' ');
    b.setAttribute('aria-haspopup', 'dialog');
    b.setAttribute('aria-label', 'Karta ' + (i + 1) + ' ' + zZe(N) + ' ' + N + ': ' + k.getAttribute('data-jmeno') + '. Otevřít detail karty');
    var lic = k.querySelector('.karta__lic').cloneNode(true);
    lic.setAttribute('aria-hidden', 'true');
    lic.querySelectorAll('[id]').forEach(function (el) { el.removeAttribute('id'); });
    lic.querySelectorAll('img').forEach(function (img) { img.alt = ''; img.loading = 'eager'; });
    b.appendChild(lic);
    li.appendChild(b);
    vejir.appendChild(li);
    sloty.push(li); tlacitka.push(b);

    b.addEventListener('click', function () { otevrit(i); });
    b.addEventListener('pointerenter', function () { aktivni(i); });
    b.addEventListener('focus', function () { aktivni(i); });
    b.addEventListener('blur', function () { aktivni(-1); });
    sledujLesk(b, b, 9, 7);
  });
  vejir.addEventListener('pointerleave', function () { if (!vejir.contains(document.activeElement)) aktivni(-1); });

  /* sousední karty mírně uhnou, aby vytažená karta měla místo */
  function aktivni(h) {
    sloty.forEach(function (s, i) {
      var d = 0;
      if (h >= 0 && i !== h) d = (i < h ? -1 : 1) * Math.max(0, 3.4 - (Math.abs(i - h) - 1) * 1.3);
      s.style.setProperty('--posun', d.toFixed(2) + 'deg');
      s.classList.toggle('je-aktivni', i === h);
    });
  }

  /* rozevření z balíčku – jednou, při prvním zobrazení */
  if (!klidne() && 'IntersectionObserver' in window) {
    vejir.classList.add('is-balicek');
    var io = new IntersectionObserver(function (zaznamy) {
      zaznamy.forEach(function (z) {
        if (!z.isIntersecting) return;
        io.disconnect();
        vejir.classList.add('is-rozdavani');
        requestAnimationFrame(function () { vejir.classList.remove('is-balicek'); });
        setTimeout(function () { vejir.classList.remove('is-rozdavani'); }, 1900);
      });
    }, { threshold: 0.3 });
    io.observe(vejir);
  }

  /* lesk a náklon podle polohy myši */
  function sledujLesk(cil, prvek, maxY, maxX) {
    var raf = 0;
    cil.addEventListener('pointermove', function (e) {
      if (klidne() || !jemny.matches || e.pointerType !== 'mouse' || prechod) return;
      var r = prvek.getBoundingClientRect();
      var x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      var y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(function () {
        var tlum = prvek.classList.contains('je-otocena') ? 0.3 : 1;
        prvek.classList.add('je-sledovana');
        prvek.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
        prvek.style.setProperty('--my', (y * 100).toFixed(1) + '%');
        prvek.style.setProperty('--ry', ((x - 0.5) * maxY * 2 * tlum).toFixed(2) + 'deg');
        prvek.style.setProperty('--rx', ((0.5 - y) * maxX * 2 * tlum).toFixed(2) + 'deg');
      });
    });
    cil.addEventListener('pointerleave', function () {
      cancelAnimationFrame(raf);
      prvek.classList.remove('je-sledovana');
      ['--mx', '--my', '--rx', '--ry'].forEach(function (p) { prvek.style.removeProperty(p); });
    });
  }

  /* ---------- prohlížeč (dialog) ---------- */
  document.body.appendChild(prohl);           // dialog mimo <main>, aby zbytek stránky mohl být inert
  prohl.setAttribute('role', 'dialog');
  prohl.setAttribute('aria-modal', 'true');
  prohl.hidden = true;
  karty.forEach(function (k) { k.hidden = true; });

  var scena = prohl.querySelector('[data-scena]');
  var btnOtocit = prohl.querySelector('[data-otocit]');
  var btnZavrit = prohl.querySelector('[data-zavrit]');
  var btnPred = prohl.querySelector('[data-predchozi]');
  var btnDalsi = prohl.querySelector('[data-dalsi]');
  var hlaseni = prohl.querySelector('[data-hlaseni]');

  karty.forEach(function (k) {
    sledujLesk(k, k, 8, 6);
    var rub = k.querySelector('[data-rub]');
    if (rub) {
      rub.tabIndex = -1;
      rub.addEventListener('scroll', function () { vic(rub); }, { passive: true });
    }
  });

  function vic(rub) { rub.classList.toggle('ma-vic', rub.scrollTop + rub.clientHeight < rub.scrollHeight - 4); }

  /* geometrie karty ve vějíři: střed, viditelná šířka a úhel (z matic slotu a tlačítka) */
  function geometrie(i) {
    var s = sloty[i], b = tlacitka[i];
    var r = b.getBoundingClientRect();
    var ms = matice(s), mb = matice(b);
    return {
      cx: r.left + r.width / 2, cy: r.top + r.height / 2,
      w: b.offsetWidth * Math.hypot(mb.a, mb.b),
      uhel: (Math.atan2(ms.b, ms.a) + Math.atan2(mb.b, mb.a)) * 180 / Math.PI
    };
  }
  function matice(el) {
    var t = getComputedStyle(el).transform;
    try { return new DOMMatrixReadOnly(t && t !== 'none' ? t : undefined); } catch (e) { return { a: 1, b: 0 }; }
  }
  function transformZ(g, k) {
    var r = k.getBoundingClientRect();
    var dx = g.cx - (r.left + r.width / 2), dy = g.cy - (r.top + r.height / 2);
    return 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) rotate(' + g.uhel.toFixed(2) + 'deg) scale(' + (g.w / k.offsetWidth).toFixed(4) + ')';
  }

  function otevrit(i) {
    if (otevreno) return;
    otevreno = true; aktualni = i;
    var k = karty[i];
    var g = geometrie(i);
    nastavOtoceni(k, false, true);
    k.hidden = false;
    prohl.hidden = false;
    zamknout(true);
    sloty[i].classList.add('je-venku');
    popis();
    requestAnimationFrame(function () { prohl.classList.add('is-open'); });
    if (!klidne()) {
      prechod = true;
      var a = k.animate([{ transform: transformZ(g, k) }, { transform: 'none' }], { duration: 720, easing: EASE });
      a.onfinish = a.oncancel = function () { prechod = false; };
    } else {
      k.style.opacity = '0';
      requestAnimationFrame(function () { k.style.opacity = ''; });
    }
    btnOtocit.focus({ preventScroll: true });
    oznam('Karta ' + (i + 1) + ' ' + zZe(N) + ' ' + N + ': ' + k.getAttribute('data-jmeno') + ', líc.');
  }

  function zavrit() {
    if (!otevreno || zavira) return;
    zavira = true;
    var i = aktualni, k = karty[i];
    nastavOtoceni(k, false);
    aktivni(-1);
    prohl.classList.remove('is-open');
    function hotovo() {
      sloty[i].classList.remove('je-venku');
      prohl.hidden = true; k.hidden = true; k.style.opacity = '';
      zamknout(false);
      otevreno = false; zavira = false; prechod = false;
      tlacitka[i].focus({ preventScroll: true });
    }
    if (klidne()) { k.style.opacity = '0'; setTimeout(hotovo, 200); return; }
    prechod = true;
    var cil = transformZ(geometrie(i), k);
    var a = k.animate([{ transform: 'none' }, { transform: cil }], { duration: 640, easing: 'cubic-bezier(.55, 0, .2, 1)', fill: 'forwards' });
    a.onfinish = function () {
      sloty[i].classList.remove('je-venku');              // karta je zpět ve vějíři…
      var f = k.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }); // …a kopie se rozplyne
      f.onfinish = function () { a.cancel(); f.cancel(); hotovo(); };
    };
  }

  function prejit(smer) {
    if (!otevreno || zavira || prechod) return;
    var z = aktualni, na = (z + smer + N) % N;
    var stara = karty[z], nova = karty[na];
    nastavOtoceni(nova, false, true);
    nova.hidden = false;
    sloty[z].classList.remove('je-venku');
    sloty[na].classList.add('je-venku');
    aktualni = na;
    popis();
    oznam('Karta ' + (na + 1) + ' ' + zZe(N) + ' ' + N + ': ' + nova.getAttribute('data-jmeno') + ', líc.');
    if (klidne()) {
      stara.hidden = true; nastavOtoceni(stara, false, true);
      nova.style.opacity = '0';
      requestAnimationFrame(function () { nova.style.opacity = ''; });
      return;
    }
    prechod = true;
    var ven = stara.animate([
      { transform: 'none', opacity: 1 },
      { transform: 'translateX(' + (-smer * 62) + '%) rotate(' + (-smer * 9) + 'deg) scale(.9)', opacity: 0 }
    ], { duration: 380, easing: 'cubic-bezier(.5, 0, .7, .4)', fill: 'forwards' });
    nova.animate([
      { transform: 'translateX(' + (smer * 62) + '%) rotate(' + (smer * 9) + 'deg) scale(.9)', opacity: 0 },
      { transform: 'none', opacity: 1 }
    ], { duration: 520, delay: 80, easing: EASE, fill: 'backwards' }).onfinish = function () { prechod = false; };
    ven.onfinish = function () { stara.hidden = true; ven.cancel(); nastavOtoceni(stara, false, true); };
  }

  function nastavOtoceni(k, stav, okamzite) {
    if (okamzite) k.classList.add('bez-prechodu');
    k.classList.toggle('je-otocena', stav);
    var rub = k.querySelector('[data-rub]');
    if (rub) {
      rub.tabIndex = stav ? 0 : -1;
      if (!stav && okamzite) rub.scrollTop = 0;
      if (stav) requestAnimationFrame(function () { vic(rub); });
    }
    if (k === karty[aktualni]) btnOtocit.setAttribute('aria-pressed', String(stav));
    if (okamzite) { void k.offsetWidth; k.classList.remove('bez-prechodu'); }
  }
  function otocit() {
    if (!otevreno || zavira) return;
    var k = karty[aktualni];
    var stav = !k.classList.contains('je-otocena');
    nastavOtoceni(k, stav);
    oznam((stav ? 'Rub' : 'Líc') + ' karty ' + k.getAttribute('data-jmeno') + '.');
  }

  function popis() {
    var k = karty[aktualni];
    prohl.setAttribute('aria-labelledby', k.getAttribute('aria-labelledby'));
    prohl.removeAttribute('aria-label');
    btnOtocit.setAttribute('aria-pressed', String(k.classList.contains('je-otocena')));
  }
  function oznam(t) { hlaseni.textContent = ''; setTimeout(function () { hlaseni.textContent = t; }, 60); }

  /* zbytek stránky je při otevřeném dialogu inert a nescrolluje */
  function zamknout(ano) {
    var sw = window.innerWidth - document.documentElement.clientWidth;
    Array.prototype.forEach.call(document.body.children, function (el) {
      if (el !== prohl && el.tagName !== 'SCRIPT') el.inert = ano;
    });
    document.documentElement.style.overflow = ano ? 'hidden' : '';
    document.body.style.paddingRight = ano && sw > 0 ? sw + 'px' : '';
  }

  /* ovládání */
  btnOtocit.addEventListener('click', otocit);
  btnZavrit.addEventListener('click', zavrit);
  btnPred.addEventListener('click', function () { prejit(-1); });
  btnDalsi.addEventListener('click', function () { prejit(1); });
  prohl.addEventListener('click', function (e) {
    if (e.target === prohl || e.target.hasAttribute('data-clona') || e.target === scena) zavrit();
  });

  prohl.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { e.preventDefault(); zavrit(); return; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); prejit(-1); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); prejit(1); return; }
    if (e.key === 'Tab') {             // past na fokus
      var f = Array.prototype.filter.call(prohl.querySelectorAll('button, [tabindex="0"]'), function (el) {
        return !el.closest('[hidden]') && el.offsetParent !== null;
      });
      if (!f.length) return;
      var prvni = f[0], posledni = f[f.length - 1];
      if (e.shiftKey && document.activeElement === prvni) { e.preventDefault(); posledni.focus(); }
      else if (!e.shiftKey && document.activeElement === posledni) { e.preventDefault(); prvni.focus(); }
    }
  });

  /* klik na kartu = otočení; přejetí prstem/myší do strany = další karta */
  var start = null, tah = false;
  scena.addEventListener('pointerdown', function (e) {
    if (!otevreno || prechod || e.button > 0) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    tah = false;
  });
  scena.addEventListener('pointermove', function (e) {
    if (!start || e.pointerId !== start.id) return;
    var dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!tah && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.3) tah = true;
    if (tah && !klidne()) karty[aktualni].style.translate = (dx * 0.55).toFixed(1) + 'px 0';
  });
  function konecTahu(e) {
    if (!start || e.pointerId !== start.id) return;
    var dx = e.clientX - start.x;
    var k = karty[aktualni];
    k.style.translate = '';
    start = null;
    if (tah && Math.abs(dx) > 56) prejit(dx < 0 ? 1 : -1);
  }
  scena.addEventListener('pointerup', konecTahu);
  scena.addEventListener('pointercancel', function (e) { if (start && e.pointerId === start.id) { karty[aktualni].style.translate = ''; start = null; tah = false; } });
  scena.addEventListener('click', function (e) {
    if (tah) { tah = false; return; }
    var k = e.target.closest('[data-karta]');
    if (!k || prechod) return;
    var rub = k.querySelector('[data-rub]');
    if (k.classList.contains('je-otocena') && rub && window.getSelection && String(window.getSelection()).length) return;
    otocit();
    if (!prohl.contains(document.activeElement)) btnOtocit.focus({ preventScroll: true }); // fokus zůstává v dialogu
  });
})();
