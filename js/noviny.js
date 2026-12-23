/* Návrh 02 – Noir a zlato · Noviny, které se listují (vanilla JS, bez knihoven)
 *
 * Komponenta vezme obyčejný seznam článků <article data-datum="RRRR-MM-DD"> v [data-noviny-clanky],
 * seřadí je od nejnovějšího, sama je vysází na strany podle místa (měří přetečení) a složí z nich
 * noviny: titulní strana s tiráží a nejnovější zprávou, vnitřní strany, zadní strana.
 * Listování: klik na stranu, tažení listu za roh, tlačítka, šipky ←/→, přejetí prstem.
 * Bez JavaScriptu zůstane čitelný seznam článků.
 *
 * Kořen:  <div class="noviny" data-noviny> … </div>   (inicializuje se sám, i víckrát na stránce)
 * Volby (data-atributy kořene):
 *   data-noviny-limit="3"         zobrazí jen N nejnovějších článků
 *   data-noviny-max-vyska="620"   největší výška strany v px (výchozí 900)
 *   data-noviny-rezerva="196"     px výšky okna pro hlavičku webu a ovládání (počítač), mobil: data-noviny-rezerva-mobil
 *   data-noviny-nadpisy="3"       úroveň nadpisů článků a obsahu (výchozí 2 = h2)
 *   data-noviny-obsah="ne"        bez obsahu vydání pod novinami
 *   data-noviny-seznam="ne"       bez přepínače „Číst jako seznam“
 *   data-noviny-sipky="stranka"   šipky ←/→ listují na celé stránce (jinak jen s fokusem v novinách)
 * API: element.noviny.dalsi(), .predchozi(), .naStranu(n), .prepocitat(), .stav()
 * Událost: „noviny:zmena“ na kořeni po každém otočení.
 */
(function () {
  'use strict';

  /* předložka před počtem: „1 ze 7“, „1 ze 6“, ale „1 z 5“ */
  function zZe(n) { return /^(4|6|7|1[467]|[467]\d|1\d\d)$/.test(String(n)) ? 'ze' : 'z'; }
  var MESICE = ['ledna', 'února', 'března', 'dubna', 'května', 'června', 'července', 'srpna', 'září', 'října', 'listopadu', 'prosince'];
  var DNY = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'];
  var NB = '\u00a0';
  var mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var pocitadlo = 0;

  function h(tag, cls, attrs) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    return e;
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function parseDatum(s) {
    var m = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?/.exec(s || '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : null;
  }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function datumKratke(d) { return d ? d.getDate() + '.' + NB + (d.getMonth() + 1) + '.' + NB + d.getFullYear() : ''; }
  function datumDlouhe(d) { return d ? DNY[d.getDay()] + ' ' + d.getDate() + '.' + NB + MESICE[d.getMonth()] + ' ' + d.getFullYear() : ''; }
  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function bezId(n) {
    if (n.nodeType !== 1) return n;
    n.removeAttribute('id');
    n.querySelectorAll('[id]').forEach(function (x) { x.removeAttribute('id'); });
    return n;
  }
  // česká typografie pro texty z administrace: jednopísmenné předložky a spojky nesmí zůstat na konci řádku
  var VLNA = null;
  try { VLNA = new RegExp('(?<=^|[\\s(„\u201c])([KkSsVvZzOoUuAaIi]) +(?=\\S)', 'g'); } catch (_) { VLNA = null; }
  function vlna(koren) {
    if (!VLNA || !koren) return;
    var w = document.createTreeWalker(koren, NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) {
      if (n.parentNode.closest('script, style, code, pre')) continue;
      var t = n.nodeValue.replace(VLNA, '$1\u00a0');
      if (t !== n.nodeValue) n.nodeValue = t;
    }
  }
  function jeObr(b) { return b.matches('figure') || (b.children.length === 1 && b.children[0].matches('img') && !b.textContent.trim()); }

  function Noviny(root) {
    this.root = root;
    this.src = root.querySelector('[data-noviny-clanky]');
    if (!this.src || root.noviny) return;
    root.noviny = this;
    this.uid = 'nv' + (++pocitadlo);
    var d = root.dataset;
    this.opt = {
      limit: parseInt(d.novinyLimit, 10) || 0,
      maxH: parseInt(d.novinyMaxVyska, 10) || 900,
      rezerva: parseInt(d.novinyRezerva, 10) || 196,
      rezervaMobil: parseInt(d.novinyRezervaMobil, 10) || 172,
      h: clamp(parseInt(d.novinyNadpisy, 10) || 2, 1, 5),
      obsah: d.novinyObsah !== 'ne',
      seznam: d.novinySeznam !== 'ne',
      sipky: d.novinySipky || 'fokus',
      pomer: parseFloat(d.novinyPomer) || 1.32,
      zlom: parseInt(d.novinyZlom, 10) || 860
    };
    this.tiraz = root.querySelector('[data-noviny-tiraz]');
    this.zadni = root.querySelector('[data-noviny-zadni]');
    this.reduce = mqReduce.matches;
    this.cur = 0; this.cil = 0; this.busy = false; this.fronta = null;
    this.size = null; this.ready = false; this.pages = []; this.leaves = []; this.letici = [];
    this.kostra();
    this.udalosti();
    var self = this;
    this.cekejNaPisma().then(function () {
      self.nactiClanky();
      self.sazej(true);
      self.stavEl.setAttribute('aria-live', 'polite');
      self.stavEl.setAttribute('aria-atomic', 'true');
      self.ready = true;
      root.classList.add('nv-ready');
    });
  }

  Noviny.prototype = {
    /* ---------- příprava ---------- */
    cekejNaPisma: function () {
      if (!document.fonts || !document.fonts.load) return Promise.resolve();
      var t = 'AaČčŘřŽžĚěŠšŮůÚúÝýÁáÍíÉé0123';
      var loads = ['400 16px "Bodoni Moda"', 'italic 400 16px "Bodoni Moda"', 'italic 500 16px "Bodoni Moda"', '700 16px "Bodoni Moda"', '800 16px "Bodoni Moda"',
        '500 12px Manrope', '600 12px Manrope', '700 12px Manrope'].map(function (f) { return document.fonts.load(f, t).catch(function () { return null; }); });
      return Promise.race([Promise.all(loads), new Promise(function (r) { setTimeout(r, 2500); })]);
    },

    kostra: function () {
      var r = this.root, id = this.uid;
      r.classList.add('nv-js');
      this.stage = h('div', 'nv-stage', { id: id + '-noviny', tabindex: '0', role: 'region', 'aria-roledescription': 'noviny', 'aria-label': 'Zpravodaj – listování stran' });
      this.book = h('div', 'nv-book');
      this.stage.appendChild(this.book);
      this.ctl = h('div', 'nv-ovladani');
      this.ctl.innerHTML =
        '<button type="button" class="nv-odkaz nv-ovladani__titulni" data-nv-akce="titulni" aria-controls="' + id + '-noviny">Na titulní stranu</button>' +
        '<div class="nv-ovladani__hlavni">' +
        '<button type="button" class="nv-tl nv-tl--pred" data-nv-akce="pred" aria-controls="' + id + '-noviny"><span class="nv-tl__sip" aria-hidden="true">←</span><span>Předchozí<span class="nv-uzke-skryt"> strana</span></span></button>' +
        '<p class="nv-stav"></p>' +
        '<button type="button" class="nv-tl nv-tl--dalsi" data-nv-akce="dalsi" aria-controls="' + id + '-noviny"><span>Další<span class="nv-uzke-skryt"> strana</span></span><span class="nv-tl__sip" aria-hidden="true">→</span></button>' +
        '</div>' +
        (this.opt.seznam ? '<button type="button" class="nv-odkaz nv-ovladani__seznam" data-nv-akce="seznam" aria-pressed="false">Číst jako seznam</button>' : '<span class="nv-ovladani__seznam"></span>');
      this.ctl2 = h('p', 'nv-napoveda');
      this.ctl2.innerHTML = '<span class="nv-napoveda__mys">Listujte kliknutím na stranu, tažením za roh listu nebo šipkami ←&nbsp;→.</span><span class="nv-napoveda__dotyk">Listujte tlačítky nebo přejetím prstem doleva a&nbsp;doprava.</span>';
      this.toc = this.opt.obsah ? h('nav', 'nv-obsah', { 'aria-label': 'Obsah vydání' }) : null;
      this.sazba = h('div', 'nv-sazba', { 'aria-hidden': 'true', inert: '' });
      r.appendChild(this.stage);
      r.appendChild(this.ctl);
      r.appendChild(this.ctl2);
      if (this.toc) r.appendChild(this.toc);
      r.appendChild(this.sazba);
      this.stavEl = this.ctl.querySelector('.nv-stav');
      this.btnPred = this.ctl.querySelector('.nv-tl--pred');
      this.btnDalsi = this.ctl.querySelector('.nv-tl--dalsi');
      this.btnSeznam = this.ctl.querySelector('[data-nv-akce="seznam"]');
    },

    udalosti: function () {
      var self = this, r = this.root, s = this.stage;
      r.addEventListener('click', function (e) {
        var go = e.target.closest('[data-nv-strana]');
        if (go && r.contains(go)) {
          e.preventDefault();
          var zObsahu = self.toc && self.toc.contains(go);
          self.naStranu(+go.getAttribute('data-nv-strana'));
          if (zObsahu) {
            s.scrollIntoView({ block: 'center', behavior: self.reduce ? 'auto' : 'smooth' });
            s.focus({ preventScroll: true });
          }
          return;
        }
        var a = e.target.closest('[data-nv-akce]');
        if (!a || !r.contains(a)) return;
        var akce = a.getAttribute('data-nv-akce');
        if (akce === 'pred') self.predchozi();
        else if (akce === 'dalsi') self.dalsi();
        else if (akce === 'titulni') self.naStranu(1);
        else if (akce === 'seznam') self.prepniSeznam();
      });

      var klavesa = function (e) {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !self.ready || r.classList.contains('nv-seznam')) return;
        var t = e.target;
        if (t && t.closest && t.closest('input, textarea, select, [contenteditable="true"]')) return;
        var naStage = t === s;
        switch (e.key) {
          case 'ArrowRight': self.dalsi(); break;
          case 'ArrowLeft': self.predchozi(); break;
          case 'PageDown': if (!naStage) return; self.dalsi(); break;
          case 'PageUp': if (!naStage) return; self.predchozi(); break;
          case 'Home': if (!naStage) return; self.naStranu(1); break;
          case 'End': if (!naStage) return; self.naStranu(self.pages.length); break;
          default: return;
        }
        e.preventDefault();
      };
      r.addEventListener('keydown', klavesa);
      if (this.opt.sipky === 'stranka') {
        document.addEventListener('keydown', function (e) {
          var a = document.activeElement;
          if (!a || a === document.body || a === document.documentElement) klavesa(e);
        });
      }

      s.addEventListener('pointerdown', function (e) { self.dolu(e); });
      s.addEventListener('pointermove', function (e) { self.pohyb(e); });
      s.addEventListener('pointerup', function (e) { self.nahoru(e); });
      s.addEventListener('pointercancel', function (e) { self.zrus(e); });
      // dotyk má implicitní zachycení na prvku pod prstem; jeho ztrátu (při převzetí stagem) ignorovat
      s.addEventListener('lostpointercapture', function (e) { if (e.target === s && self.tah && self.tah.aktivni && e.pointerId === self.tah.id) self.zrus(e); });
      s.addEventListener('dragstart', function (e) { e.preventDefault(); });

      var tm = 0;
      var plan = function () { clearTimeout(tm); tm = setTimeout(function () { if (self.ready) self.sazej(false); }, 180); };
      window.addEventListener('resize', plan);
      if ('ResizeObserver' in window) {
        var w0 = 0;
        new ResizeObserver(function (en) {
          var w = Math.round(en[0].contentRect.width);
          if (w !== w0) { w0 = w; plan(); }
        }).observe(r);
      }
      var zmenaPohybu = function (e) { self.reduce = e.matches; };
      if (mqReduce.addEventListener) mqReduce.addEventListener('change', zmenaPohybu); else if (mqReduce.addListener) mqReduce.addListener(zmenaPohybu);
      if (document.fonts && document.fonts.addEventListener) {
        document.fonts.addEventListener('loadingdone', function () { if (self.ready) { clearTimeout(self._tf); self._tf = setTimeout(function () { self.sazej(true); }, 120); } });
      }
    },

    /* ---------- zdroj: seznam článků ---------- */
    nactiClanky: function () {
      var self = this;
      vlna(this.src); vlna(this.zadni);
      var arts = Array.prototype.slice.call(this.src.querySelectorAll('article'));
      var items = arts.map(function (a, i) {
        var t = a.querySelector('time[datetime]');
        var date = parseDatum(a.getAttribute('data-datum') || (t ? t.getAttribute('datetime') : ''));
        var titulEl = a.querySelector('.zprava__title') || a.querySelector('h1, h2, h3, h4, h5, h6');
        var bloky = [];
        Array.prototype.forEach.call(a.children, function (ch) {
          if (titulEl && (ch === titulEl || ch.contains(titulEl))) return;
          if (ch.matches('header, .zprava__meta, time, script, style')) return;
          if (ch.matches('.zprava__body, div')) Array.prototype.push.apply(bloky, ch.children);
          else bloky.push(ch);
        });
        var maText = bloky.some(function (b) { return !jeObr(b); });
        a.classList.toggle('zprava--bezfoto', !a.querySelector('figure'));
        a.classList.toggle('zprava--kratce', !maText);
        return {
          i: i, el: a, date: date, cas: date ? date.getTime() : -Infinity,
          titul: titulEl ? titulEl.innerHTML.trim() : '',
          titulText: titulEl ? titulEl.textContent.replace(/\s+/g, ' ').trim() : '',
          bloky: bloky, kratka: bloky.length === 0, id: self.uid + '-c' + i, strana: 0
        };
      });
      items.sort(function (x, y) { return (y.cas - x.cas) || (x.i - y.i); });
      // seznam (bez JS / „Číst jako seznam“) přerovnat také od nejnovějšího
      items.forEach(function (it, k) {
        self.src.appendChild(it.el);
        it.el.hidden = !!(self.opt.limit && k >= self.opt.limit);
      });
      this.items = this.opt.limit ? items.slice(0, this.opt.limit) : items;
      this.nejnovejsi = this.items.length ? this.items[0].date : null;
      var vyd = this.textVydani();
      if (this.tiraz) this.tiraz.querySelectorAll('[data-noviny-vydani]').forEach(function (x) { x.textContent = vyd; });
      var horni = this.tiraz ? this.tiraz.querySelector('.masthead__top') : null;
      var titul = this.tiraz ? this.tiraz.querySelector('.masthead__title, h1, h2, h3') : null;
      this.nazev = (titul ? titul.textContent.trim() : 'Zpravodaj');
      this.stanice = horni && horni.children[0] ? horni.children[0].textContent.trim() : '';
      this.tirazRadek = [this.nazev].concat(horni ? Array.prototype.map.call(horni.children, function (x) { return x.textContent.trim(); }) : []).join(' · ');
    },

    textVydani: function () {
      var t = datumDlouhe(this.nejnovejsi);
      return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
    },

    /* ---------- rozměr strany ---------- */
    spocitejRozmer: function () {
      var o = this.opt;
      var cw = Math.floor(this.root.clientWidth);
      var vh = window.innerHeight || document.documentElement.clientHeight;
      var pw, ph;
      if (cw >= o.zlom) {
        ph = clamp(vh - o.rezerva, 480, o.maxH);
        pw = Math.round(ph / o.pomer);
        var maxPw = Math.floor((cw - 16) / 2);
        if (pw > maxPw) { pw = maxPw; ph = Math.round(pw * o.pomer); }
        return { mode: 'dvoj', pw: pw, ph: ph, sloupce: pw >= 420 ? 2 : 1 };
      }
      pw = cw;
      ph = clamp(vh - o.rezervaMobil, 440, Math.min(o.maxH, Math.round(pw * 1.9)));
      return { mode: 'jedna', pw: pw, ph: ph, sloupce: pw >= 560 ? 2 : 1 };
    },

    /* ---------- sazba ---------- */
    sazej: function (vynutit) {
      var self = this;
      if (this.root.classList.contains('nv-seznam') && !vynutit) return;
      if (this.busy) { clearTimeout(this._tb); this._tb = setTimeout(function () { self.sazej(vynutit); }, 300); return; }
      var s = this.spocitejRozmer(), o = this.size;
      if (!vynutit && o && o.mode === s.mode && o.pw === s.pw &&
        (o.ph === s.ph || (s.mode === 'jedna' && Math.abs(o.ph - s.ph) < 110))) return;
      var kotva = null;
      if (o && this.pages.length) {
        var v = this.viditelne();
        if (v[0] === this.pages.length && v.length === 1) kotva = 'konec';
        else {
          var pg = this.pages[v[0] - 1];
          kotva = pg && pg._clanky.length ? pg._clanky[0] : null;
        }
      }
      this.size = s;
      var r = this.root;
      r.style.setProperty('--nv-pw', s.pw + 'px');
      r.style.setProperty('--nv-ph', s.ph + 'px');
      r.style.setProperty('--nv-obr', Math.round(s.ph * (s.mode === 'dvoj' ? 0.28 : 0.32)) + 'px');
      r.style.setProperty('--nv-obr-hl', Math.round(s.ph * (s.mode === 'dvoj' ? 0.36 : 0.3)) + 'px');
      r.classList.toggle('nv-r-dvoj', s.mode === 'dvoj');
      r.classList.toggle('nv-r-jedna', s.mode !== 'dvoj');
      r.classList.toggle('nv-sl-2', s.sloupce === 2);
      r.classList.toggle('nv-sl-1', s.sloupce !== 2);
      this.zdvih = s.mode === 'dvoj' ? 22 : 10;

      this.sazbaVydani();
      this.postavKnihu();

      var cur = 0;
      if (kotva === 'konec') cur = this.maxCur;
      else if (kotva) {
        for (var k = 0; k < this.pages.length; k++) if (this.pages[k]._clanky.indexOf(kotva) >= 0) { cur = this.curProStranu(k + 1); break; }
      }
      this.cur = this.cil = clamp(cur, 0, this.maxCur);
      this.usadit();
      this.posun(this.cur, false);
      this.obsahPod();
      this.poZmene();
    },

    radkyUvnitr: function (K) { return (this.size.mode === 'dvoj' && this.size.sloupce === 2) ? Math.ceil(K / 2) : K; },

    sazbaVydani: function () {
      var max = this.size.mode === 'dvoj' ? 4 : 3;
      var K = Math.min(max, Math.max(0, this.items.length - 1));
      for (var pokus = 0; pokus < 4; pokus++) {
        this.vysazet(K);
        var vnitrni = this.items.filter(function (it) { return it.strana > 1; }).length;
        var K2 = Math.min(max, vnitrni);
        var stejne = this.radkyUvnitr(K2) === this.radkyUvnitr(K);
        K = K2;
        if (stejne) break;
      }
      this.vyplnUvnitr(max);
      if (this.size.mode === 'dvoj' && (this.pages.length + 1) % 2 === 1) this.stranaObsahu();
      else this.obsahNaKonec();
      this.zadniStrana();
      var N = this.pages.length;
      this.pages.forEach(function (pg, k) {
        var n = k + 1;
        pg.setAttribute('aria-label', 'Strana ' + n + ' ' + zZe(N) + ' ' + N + (n === 1 ? ' – titulní' : n === N ? ' – zadní' : ''));
      });
    },

    vysazet: function (K) {
      this.sazba.textContent = '';
      this.pages = [];
      this.items.forEach(function (it) { it.strana = 0; });
      var p1 = this.novaStrana('titulni');
      if (K > 0) this.pridejUvnitr(p1, K);
      var self = this;
      this.items.forEach(function (it, k) { self.umisti(it, k === 0 ? 'hlavni' : 'bezny'); });
    },

    idStrany: function (n) { return this.uid + '-s' + n; },

    novaStrana: function (druh) {
      var n = this.pages.length + 1;
      var pg = h('div', 'nv-page nv-page--' + druh + ' ' + (n % 2 ? 'nv-page--licha' : 'nv-page--suda'), { role: 'group', id: this.idStrany(n) });
      var vnitr = h('div', 'nv-page__in');
      pg.appendChild(vnitr);
      vnitr.appendChild(druh === 'titulni' ? this.tirazStrany() : this.folio(n));
      var telo = h('div', 'nv-page__telo');
      vnitr.appendChild(telo);
      pg._telo = telo; pg._in = vnitr; pg._n = n; pg._clanky = [];
      this.sazba.appendChild(pg);
      this.pages.push(pg);
      this.strana = pg;
      return pg;
    },

    vejdeSe: function (pg) { var t = pg._telo; return t.scrollHeight <= t.clientHeight + 1; },

    tirazStrany: function () {
      var t = h('header', 'nv-tiraz');
      if (this.tiraz) {
        var c = bezId(this.tiraz.cloneNode(true));
        c.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach(function (x) {
          var p = h('p', x.className); p.innerHTML = x.innerHTML; x.parentNode.replaceChild(p, x);
        });
        var vyd = this.textVydani();
        c.querySelectorAll('[data-noviny-vydani]').forEach(function (x) { x.textContent = vyd; });
        while (c.firstChild) t.appendChild(c.firstChild);
      }
      return t;
    },

    folio: function (n) {
      var f = h('header', 'nv-folio');
      f.innerHTML = '<span class="nv-folio__n">' + n + '</span><span class="nv-folio__t">' + esc(this.nazev + (this.stanice ? ' · ' + this.stanice : '')) +
        '</span><span class="nv-folio__d">' + esc(this.textVydani()) + '</span>';
      return f;
    },

    pridejUvnitr: function (pg, K) {
      var box = h('nav', 'nv-uvnitr', { 'aria-label': 'Uvnitř vydání' });
      var html = '<p class="nv-uvnitr__nadpis">Uvnitř</p><ol class="nv-uvnitr__seznam">';
      for (var k = 0; k < K; k++) html += '<li><a><span class="nv-uvnitr__t">&nbsp;</span><span class="nv-uvnitr__s">0</span></a></li>';
      box.innerHTML = html + '</ol>';
      pg._in.appendChild(box);
      pg._uvnitr = box;
    },

    vyplnUvnitr: function (max) {
      var pg = this.pages[0], box = pg && pg._uvnitr, self = this;
      if (!box) return;
      var vnitrni = this.items.filter(function (it) { return it.strana > 1; });
      if (!vnitrni.length) { box.parentNode.removeChild(box); pg._uvnitr = null; return; }
      var z = vnitrni.slice(0, max).map(function (it) { return { t: it.titulText, n: it.strana }; });
      if (vnitrni.length > max) {
        z = vnitrni.slice(0, max - 1).map(function (it) { return { t: it.titulText, n: it.strana }; });
        z.push({ t: 'Starší zprávy', n: vnitrni[max - 1].strana });
      }
      var ol = box.querySelector('ol');
      ol.innerHTML = z.map(function (x) {
        return '<li><a href="#' + self.idStrany(x.n) + '" data-nv-strana="' + x.n + '"><span class="nv-uvnitr__t">' + esc(x.t) +
          '</span><span class="nv-uvnitr__s"><span class="nv-skryt">strana </span>' + x.n + '</span></a></li>';
      }).join('');
      while (!this.vejdeSe(pg) && ol.children.length > 1) ol.removeChild(ol.lastElementChild);
    },

    klon: function (b) {
      var c = bezId(b.cloneNode(true)), self = this;
      var figs = c.matches('figure') ? [c] : Array.prototype.slice.call(c.querySelectorAll('figure'));
      figs.forEach(function (f) { self.pripravObr(f); });
      c.querySelectorAll('img').forEach(function (img) { img.setAttribute('draggable', 'false'); });
      if (c.matches('img')) c.setAttribute('draggable', 'false');
      return c;
    },

    pripravObr: function (f) {
      f.classList.add('nv-fig');
      var img = f.querySelector('img');
      if (!img) return;
      var w = +img.getAttribute('width') || img.naturalWidth, hh = +img.getAttribute('height') || img.naturalHeight;
      if (!w || !hh) return;
      var ar = w / hh;
      if (ar >= 1.2) f.classList.add('nv-fig--siroka');
      if (ar < 0.8 && !f.hasAttribute('data-neorezavat') && !img.hasAttribute('data-neorezavat')) { f.classList.add('nv-fig--orez'); ar = 0.8; }
      f.style.setProperty('--ar', ar.toFixed(4));
    },

    sekce: function (it, druh, pokr, zeStr) {
      var s = h(pokr ? 'div' : 'article', 'nv-cl nv-cl--' + druh + (it.kratka ? ' nv-cl--kratka' : '') + (pokr ? ' nv-cl--pokr' : ''));
      var hl = h('header', 'nv-cl__hlava');
      var nad = h('p', 'nv-cl__nad');
      if (pokr) nad.textContent = 'Pokračování ze str.' + NB + zeStr;
      else nad.innerHTML = (it.kratka ? '<span class="nv-cl__kratce">Krátce</span>' : '') +
        (it.date ? '<time datetime="' + iso(it.date) + '">' + datumKratke(it.date) + '</time>' : '');
      var t = h(pokr ? 'p' : 'h' + this.opt.h, 'nv-cl__titul');
      t.innerHTML = it.titul;
      hl.appendChild(nad); hl.appendChild(t);
      s.appendChild(hl);
      var text = h('div', 'nv-cl__text');
      s.appendChild(text);
      s._text = text;
      return s;
    },

    zapis: function (it, pg) {
      if (!it.strana) it.strana = pg._n;
      if (pg._clanky.indexOf(it.id) < 0) pg._clanky.push(it.id);
    },

    /* umístí článek od aktuální strany dál; co se nevejde, pokračuje na další straně */
    umisti: function (it, druh) {
      var self = this;
      var bloky = it.bloky.map(function (b) { return self.klon(b); });
      var pokr = false, zeStr = 0;
      for (var poj = 0; poj < 80; poj++) {
        var pg = this.strana;
        var meloObsah = pg._telo.childElementCount > 0;
        var sek = this.sekce(it, druh, pokr, zeStr);
        pg._telo.appendChild(sek);
        if (!bloky.length) {
          sek.removeChild(sek._text);
          if (this.vejdeSe(pg) || !meloObsah) { this.zapis(it, pg); return; }
          pg._telo.removeChild(sek); this.novaStrana('vnitrni'); continue;
        }
        var zaloha = bloky.slice();
        var r = this.vypln(sek, bloky, pg);
        if (!bloky.length) { this.zapis(it, pg); return; }
        var zbylyJenFotky = !bloky.some(function (x) { return !jeObr(x); });
        if (zbylyJenFotky && r.textu >= 2) {
          // zbyla jen fotka: vzít s ní na další stranu i poslední odstavec, ať pokračování není jen obrázek
          var txt = Array.prototype.filter.call(sek._text.children, function (x) { return x !== sek._pozn && !jeObr(x); });
          var posl = txt[txt.length - 1];
          sek._text.removeChild(posl);
          bloky.push(posl);
          bloky.sort(function (x, y) { return zaloha.indexOf(x) - zaloha.indexOf(y); });
          zbylyJenFotky = false;
        }
        if (meloObsah && (r.textu === 0 || zbylyJenFotky)) { pg._telo.removeChild(sek); bloky = zaloha; zaloha.forEach(function (x) { if (x.style) x.style.removeProperty('--sk'); }); this.novaStrana('vnitrni'); continue; }
        if (r.umisteno === 0) { // prázdná strana a nic se nevejde – vložit aspoň první blok (ořízne se)
          sek._text.insertBefore(bloky.shift(), sek._pozn);
          if (!bloky.length) { sek._text.removeChild(sek._pozn); this.zapis(it, pg); return; }
        }
        this.zapis(it, pg);
        pokr = true; zeStr = pg._n;
        this.novaStrana('vnitrni');
      }
    },

    vypln: function (sek, bloky, pg) {
      var text = sek._text, dalsi = pg._n + 1;
      var pozn = h('p', 'nv-pokracovani');
      pozn.innerHTML = '<a href="#' + this.idStrany(dalsi) + '" data-nv-strana="' + dalsi + '">Pokračování na str.' + NB + dalsi + '&nbsp;→</a>';
      text.appendChild(pozn);
      sek._pozn = pozn;
      var umisteno = 0, textu = 0, odlozene = [];
      while (bloky.length) {
        var b = bloky[0];
        text.insertBefore(b, pozn);
        if (this.vejdeSe(pg)) { bloky.shift(); umisteno++; if (!jeObr(b)) textu++; continue; }
        text.removeChild(b);
        if (jeObr(b)) {
          // fotka se nevejde: zmenšit ji (až na polovinu), jinak dosázet text a fotku dát na další stranu
          if (this.zmensi(b, text, pozn, pg)) { bloky.shift(); umisteno++; continue; }
          if (bloky.slice(1).some(function (x) { return !jeObr(x); })) { odlozene.push(bloky.shift()); continue; }
          break;
        }
        var dily = this.rozdel(b, text, pozn, pg);
        var pred = pozn.previousElementSibling;
        if (!dily && textu === 0 && pred && jeObr(pred)) {
          // za úvodní fotku se nevejde ani pár řádků: fotku zmenšit, ať článek nezačíná jen obrázkem
          var sk0 = pred.style.getPropertyValue('--sk'), sk = (parseFloat(sk0) || 1) - 0.1;
          for (; sk >= 0.45 && !dily; sk -= 0.1) { pred.style.setProperty('--sk', sk.toFixed(2)); dily = this.rozdel(b, text, pozn, pg); }
          if (!dily) {
            // ani zmenšená nepomohla: fotku přesunout za text (na další stranu), text začne hned pod titulkem
            pred.style.removeProperty('--sk');
            text.removeChild(pred);
            dily = this.rozdel(b, text, pozn, pg);
            if (dily) { odlozene.push(pred); umisteno--; }
            else { if (sk0) pred.style.setProperty('--sk', sk0); text.insertBefore(pred, pozn); }
          }
        }
        if (dily) { text.insertBefore(dily[0], pozn); bloky[0] = dily[1]; umisteno++; textu++; }
        break;
      }
      // všechen text se vešel: odložené fotky zkusit vložit až za něj
      if (odlozene.length && !bloky.length) {
        text.removeChild(pozn);
        while (odlozene.length && this.zmensi(odlozene[0], text, null, pg)) { odlozene.shift(); umisteno++; }
        text.appendChild(pozn);
      }
      if (odlozene.length) Array.prototype.unshift.apply(bloky, odlozene);
      if (!bloky.length) text.removeChild(pozn);
      return { umisteno: umisteno, textu: textu };
    },

    zmensi: function (f, text, pozn, pg) {
      var lo = 0.5, hi = 0.98, best = 0;
      text.insertBefore(f, pozn);
      for (var k = 0; k < 6; k++) {
        var mid = (lo + hi) / 2;
        f.style.setProperty('--sk', mid.toFixed(3));
        if (this.vejdeSe(pg)) { best = mid; lo = mid; } else hi = mid;
      }
      f.style.setProperty('--sk', lo.toFixed(3));
      if (best && this.vejdeSe(pg)) return true;
      f.style.removeProperty('--sk');
      text.removeChild(f);
      return false;
    },

    /* rozdělí odstavec po slovech tak, aby první část vyplnila zbytek strany */
    rozdel: function (p, text, pozn, pg) {
      if (!p.matches('p')) return null;
      var tw = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), n, body = [];
      while ((n = tw.nextNode())) {
        for (var i = 0; i < n.data.length; i++) { var ch = n.data.charAt(i); if (ch === ' ' || ch === '\n' || ch === '\t') body.push([n, i]); }
      }
      var MIN_A = 4, MIN_B = 3;
      if (body.length < MIN_A + MIN_B + 1) return null;
      var udelej = function (k) {
        var rg = document.createRange(); rg.setStart(p, 0); rg.setEnd(body[k][0], body[k][1]);
        var a = p.cloneNode(false); a.appendChild(rg.cloneContents()); a.classList.add('nv-p--a'); return a;
      };
      var lo = MIN_A, hi = body.length - MIN_B, best = -1;
      while (lo <= hi) {
        var mid = (lo + hi) >> 1, a = udelej(mid);
        text.insertBefore(a, pozn);
        var ok = this.vejdeSe(pg);
        text.removeChild(a);
        if (ok) { best = mid; lo = mid + 1; } else hi = mid - 1;
      }
      if (best < 0) return null;
      var rg2 = document.createRange();
      rg2.setStart(body[best][0], body[best][1] + 1); rg2.setEnd(p, p.childNodes.length);
      var b = p.cloneNode(false); b.appendChild(rg2.cloneContents()); b.classList.remove('nv-p--a'); b.classList.add('nv-p--b');
      return [udelej(best), b];
    },

    obsahBox: function (velky, nZadni) {
      var self = this;
      var box = h('section', 'nv-vobsahu' + (velky ? ' nv-vobsahu--velky' : ''), { 'aria-label': 'V tomto vydání' });
      var html = '<p class="nv-vobsahu__nadpis">V&nbsp;tomto vydání</p><ol class="nv-vobsahu__seznam">';
      this.items.forEach(function (it) {
        html += '<li><a href="#' + self.idStrany(it.strana) + '" data-nv-strana="' + it.strana + '"><span class="nv-vobsahu__d">' + datumKratke(it.date) +
          '</span><span class="nv-vobsahu__t">' + esc(it.titulText) + '</span><span class="nv-vobsahu__s"><span class="nv-skryt">strana </span>' + it.strana + '</span></a></li>';
      });
      if (this.zadni && nZadni) {
        html += '<li><a href="#' + self.idStrany(nZadni) + '" data-nv-strana="' + nZadni + '"><span class="nv-vobsahu__d">Zadní strana</span><span class="nv-vobsahu__t">' +
          esc(this.zadniNazev()) + '</span><span class="nv-vobsahu__s"><span class="nv-skryt">strana </span>' + nZadni + '</span></a></li>';
      }
      box.innerHTML = html + '</ol>';
      return box;
    },

    zadniNazev: function () { return this.zadni ? (this.zadni.getAttribute('aria-label') || 'Kontakt') : ''; },

    stranaObsahu: function () {
      var pg = this.novaStrana('obsah');
      pg._telo.appendChild(this.obsahBox(true, pg._n + 1));
    },

    obsahNaKonec: function () {
      var pg = this.strana;
      if (pg._n === 1) return;
      var box = this.obsahBox(false, pg._n + 1);
      pg._telo.appendChild(box);
      if (!this.vejdeSe(pg)) pg._telo.removeChild(box);
    },

    zadniStrana: function () {
      var pg = this.novaStrana('zadni');
      var box = h('div', 'nv-zadni');
      if (this.zadni) {
        var c = bezId(this.zadni.cloneNode(true));
        c.removeAttribute('data-noviny-zadni'); c.removeAttribute('aria-labelledby');
        c.className = 'nv-zadni__inzerat';
        box.appendChild(c);
      }
      var tir = h('p', 'nv-zadni__tiraz');
      tir.textContent = this.tirazRadek;
      box.appendChild(tir);
      pg._telo.appendChild(box);
      if (!this.vejdeSe(pg)) pg.classList.add('nv-page--mala');
      if (!this.vejdeSe(pg)) pg.classList.add('nv-page--mini');
    },

    /* ---------- kniha ---------- */
    postavKnihu: function () {
      var dvoj = this.size.mode === 'dvoj', P = this.pages, self = this;
      this.book.textContent = '';
      this.book.className = 'nv-book ' + (dvoj ? 'nv-book--dvoj' : 'nv-book--jedna');
      this.leaves = [];
      var L = dvoj ? P.length / 2 : P.length;
      for (var i = 0; i < L; i++) {
        var list = h('div', 'nv-list');
        var lic = h('div', 'nv-strana nv-strana--lic'), rub = h('div', 'nv-strana nv-strana--rub');
        lic.appendChild(dvoj ? P[2 * i] : P[i]);
        rub.appendChild(dvoj ? P[2 * i + 1] : h('div', 'nv-page nv-page--prazdna', { 'aria-hidden': 'true' }));
        lic.appendChild(h('div', 'nv-svetlo', { 'aria-hidden': 'true' }));
        rub.appendChild(h('div', 'nv-svetlo', { 'aria-hidden': 'true' }));
        list.appendChild(lic); list.appendChild(rub);
        list._i = i; list._p = 0;
        this.book.appendChild(list);
        this.leaves.push(list);
      }
      this.vrhL = h('div', 'nv-vrh nv-vrh--l', { 'aria-hidden': 'true' });
      this.vrhP = h('div', 'nv-vrh nv-vrh--p', { 'aria-hidden': 'true' });
      this.rohL = h('div', 'nv-roh nv-roh--l', { 'aria-hidden': 'true' });
      this.rohP = h('div', 'nv-roh nv-roh--p', { 'aria-hidden': 'true' });
      [this.vrhL, this.vrhP].forEach(function (v) { v.style.zIndex = 2 * L + 1; self.book.appendChild(v); });
      [this.rohL, this.rohP].forEach(function (v) { v.style.zIndex = 5 * L + 10; self.book.appendChild(v); });
      this.L = L;
      this.maxCur = dvoj ? L : L - 1;
      this.sazba.textContent = '';
    },

    nastavP: function (l, p) {
      l._p = p;
      if (p <= 0) l.style.transform = '';
      else {
        var s = Math.sin(Math.PI * p);
        l.style.transform = 'translateZ(' + (s * this.zdvih).toFixed(1) + 'px) rotateY(' + (-180 * p).toFixed(2) + 'deg)';
      }
      l.style.setProperty('--p', p.toFixed(3));
    },

    usadit: function () {
      var L = this.L, cur = this.cur, dvoj = this.size.mode === 'dvoj', self = this;
      this.leaves.forEach(function (l, i) {
        var otoceny = i < cur;
        self.nastavP(l, otoceny ? 1 : 0);
        l.style.zIndex = otoceny ? i + 1 : L - i;
        l.classList.remove('is-leti');
        var blizko = dvoj ? (i >= cur - 2 && i <= cur + 1) : (i === cur || i === cur + 1);
        l.style.visibility = blizko ? '' : 'hidden';
      });
      this.letici = [];
      this.vrhP.style.opacity = '0'; this.vrhL.style.opacity = '0';
      this.book.classList.remove('is-anim');
      this.book.classList.toggle('nv-muze-dal', cur < this.maxCur);
      this.book.classList.toggle('nv-muze-zpet', cur > 0);
    },

    posun: function (cur, animovat) {
      var x = 0;
      if (this.size.mode === 'dvoj') {
        if (cur === 0) x = -this.size.pw / 2;
        else if (cur === this.L) x = this.size.pw / 2;
      }
      this.book.style.transition = animovat && !this.reduce ? '' : 'none';
      this.book.style.transform = x ? 'translateX(' + x + 'px)' : '';
      if (!animovat) void this.book.offsetWidth;
    },

    zIndexLetu: function (listy) {
      var L = this.L;
      listy.forEach(function (l) { l.style.zIndex = l._p < 0.5 ? 3 * L - l._i : 3 * L + l._i; });
    },

    /* stín, který zvednutý list vrhá na stranu pod sebou */
    vrhy: function () {
      var l = null;
      this.letici.forEach(function (x) { if (!l || Math.abs(x._p - 0.5) < Math.abs(l._p - 0.5)) l = x; });
      if (!l || this.reduce) { this.vrhP.style.opacity = '0'; this.vrhL.style.opacity = '0'; return; }
      var pw = this.size.pw, th = Math.PI * l._p, s = Math.sin(th), c = Math.cos(th);
      var a = (0.5 * s).toFixed(3), sir = 24 + 110 * s, blizko = (0.28 * s).toFixed(3), sb = Math.round(60 * s);
      var g = function (smer, od, al, do_) { return 'linear-gradient(' + smer + ', rgba(0,0,0,0) ' + od + 'px, rgba(0,0,0,' + al + ') ' + od + 'px, rgba(0,0,0,0) ' + do_ + 'px)'; };
      var u = function (smer) { return 'linear-gradient(' + smer + ', rgba(0,0,0,' + blizko + ') 0px, rgba(0,0,0,0) ' + sb + 'px)'; };
      if (c >= 0) {
        var xe = pw * c;
        this.vrhP.style.background = g('90deg', xe.toFixed(1), a, (xe + sir).toFixed(1));
        this.vrhL.style.background = u('270deg');
      } else {
        var xl = -pw * c;
        this.vrhL.style.background = g('270deg', xl.toFixed(1), a, (xl + sir).toFixed(1));
        this.vrhP.style.background = u('90deg');
      }
      this.vrhP.style.opacity = '1';
      this.vrhL.style.opacity = this.size.mode === 'dvoj' ? '1' : '0';
    },

    animuj: function (listy, od, k, dur, rozestup, ease) {
      var self = this;
      ease = ease || easeInOut;
      return new Promise(function (res) {
        var t0 = performance.now();
        listy.forEach(function (l) { l.classList.add('is-leti'); l.style.visibility = ''; });
        self.book.classList.add('is-anim');
        self.letici = listy;
        var krok = function (t) {
          var hotovo = true;
          listy.forEach(function (l, j) {
            var u = clamp((t - t0 - j * rozestup) / dur, 0, 1);
            if (u < 1) hotovo = false;
            self.nastavP(l, od + (k - od) * ease(u));
          });
          self.zIndexLetu(listy);
          self.vrhy();
          if (!hotovo) requestAnimationFrame(krok); else res();
        };
        requestAnimationFrame(krok);
      });
    },

    prelistuj: function (cil, animovat) {
      if (!this.ready || !this.leaves.length) return;
      cil = clamp(cil, 0, this.maxCur);
      if (this.busy) { this.fronta = cil; return; }
      if (cil === this.cur) return;
      var self = this;
      if (animovat === false || this.reduce) {
        this.cur = this.cil = cil;
        this.usadit(); this.posun(cil, false);
        if (animovat !== false) this.prolnout();
        this.poZmene();
        return;
      }
      this.busy = true; this.cil = cil;
      var smer = cil > this.cur ? 1 : -1, idx = [], i;
      if (smer > 0) for (i = this.cur; i < cil; i++) idx.push(i); else for (i = this.cur - 1; i >= cil; i--) idx.push(i);
      var jedna = this.size.mode !== 'dvoj', konec = jedna ? 0.5 : 1;
      var listy = idx.map(function (j) { return self.leaves[j]; });
      var lo = Math.min.apply(null, idx) - 2, hi = Math.max.apply(null, idx) + 2;
      this.leaves.forEach(function (l, j) { if (j >= lo && j <= hi && !(jedna && j < Math.min(self.cur, cil) - 1)) l.style.visibility = ''; });
      if (jedna && smer < 0) listy.forEach(function (l) { self.nastavP(l, konec); });
      this.posun(cil, true);
      var dur = jedna ? 620 : 980, mnoho = listy.length > 1;
      var rozestup = mnoho ? Math.min(150, 640 / listy.length) : 0;
      this.animuj(listy, smer > 0 ? 0 : konec, smer > 0 ? konec : 0, mnoho ? 640 : dur, rozestup).then(function () { self.dokonci(cil, true); });
    },

    dokonci: function (cil, zmena) {
      this.cur = this.cil = cil;
      this.busy = false;
      this.usadit();
      if (zmena) this.poZmene();
      if (this.fronta != null) { var f = this.fronta; this.fronta = null; this.prelistuj(f); }
    },

    prolnout: function () {
      var b = this.book;
      b.classList.remove('nv-prolnuti'); void b.offsetWidth; b.classList.add('nv-prolnuti');
      clearTimeout(this._tp);
      this._tp = setTimeout(function () { b.classList.remove('nv-prolnuti'); }, 280);
    },

    viditelne: function () {
      if (this.size.mode === 'dvoj') {
        if (this.cur === 0) return [1];
        if (this.cur === this.L) return [this.pages.length];
        return [2 * this.cur, 2 * this.cur + 1];
      }
      return [this.cur + 1];
    },

    curProStranu: function (n) {
      n = clamp(n, 1, this.pages.length);
      return this.size.mode === 'dvoj' ? Math.floor(n / 2) : n - 1;
    },

    poZmene: function () {
      var vid = this.viditelne(), N = this.pages.length;
      this.pages.forEach(function (pg, k) {
        var on = vid.indexOf(k + 1) >= 0;
        pg.inert = !on;
        if (on) { pg.removeAttribute('aria-hidden'); pg.removeAttribute('inert'); }
        else { pg.setAttribute('aria-hidden', 'true'); pg.setAttribute('inert', ''); }
      });
      var t = vid.length === 2 ? 'Strana ' + vid[0] + '–' + vid[1] + ' ' + zZe(N) + ' ' + N
        : 'Strana ' + vid[0] + ' ' + zZe(N) + ' ' + N + (vid[0] === 1 ? '<span class="nv-uzke-skryt"> · titulní</span>' : vid[0] === N ? '<span class="nv-uzke-skryt"> · zadní</span>' : '');
      if (this.stavEl.innerHTML !== t) this.stavEl.innerHTML = t;
      this.btnPred.setAttribute('aria-disabled', String(this.cur <= 0));
      this.btnDalsi.setAttribute('aria-disabled', String(this.cur >= this.maxCur));
      var a = document.activeElement;
      if (a && this.book.contains(a) && a.closest('[inert]')) this.stage.focus({ preventScroll: true });
      var ev;
      try { ev = new CustomEvent('noviny:zmena', { detail: this.stav() }); } catch (_) { ev = null; }
      if (ev) this.root.dispatchEvent(ev);
    },

    obsahPod: function () {
      if (!this.toc) return;
      var H = 'h' + this.opt.h, self = this, N = this.pages.length;
      var html = '<' + H + ' class="nv-obsah__nadpis">V&nbsp;tomto vydání</' + H + '><ol class="nv-obsah__seznam">';
      this.items.forEach(function (it) {
        html += '<li><a href="#' + self.idStrany(it.strana) + '" data-nv-strana="' + it.strana + '"><span class="nv-obsah__d">' + datumKratke(it.date) +
          '</span><span class="nv-obsah__t">' + esc(it.titulText) + '</span><span class="nv-obsah__s">str.' + NB + it.strana + '</span></a></li>';
      });
      if (this.zadni) {
        html += '<li><a href="#' + self.idStrany(N) + '" data-nv-strana="' + N + '"><span class="nv-obsah__d">Zadní strana</span><span class="nv-obsah__t">' +
          esc(this.zadniNazev()) + '</span><span class="nv-obsah__s">str.' + NB + N + '</span></a></li>';
      }
      this.toc.innerHTML = html + '</ol>';
    },

    prepniSeznam: function () {
      var on = !this.root.classList.contains('nv-seznam');
      this.root.classList.toggle('nv-seznam', on);
      if (this.btnSeznam) this.btnSeznam.setAttribute('aria-pressed', String(on));
      if (!on) this.sazej(false);
    },

    /* ---------- tažení a přejetí ---------- */
    dolu: function (e) {
      if (!this.ready || this.busy || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (e.target.closest('a, button, input, select, textarea, label')) return;
      this.tah = { id: e.pointerId, x0: e.clientX, y0: e.clientY, rect: this.book.getBoundingClientRect(), aktivni: false, pohnul: false, vz: [[e.clientX, performance.now()]] };
    },

    pTahu: function (d, dx) {
      var pw = this.size.pw;
      if (this.size.mode === 'dvoj') {
        var e = (d.smer > 0 ? pw : -pw) + dx;
        return Math.acos(clamp(e / pw, -1, 1)) / Math.PI;
      }
      return d.smer > 0 ? clamp(-dx / pw, 0, 1) * 0.5 : 0.5 - clamp(dx / pw, 0, 1) * 0.5;
    },

    pohyb: function (e) {
      var d = this.tah;
      if (!d || e.pointerId !== d.id) return;
      var dx = e.clientX - d.x0, dy = e.clientY - d.y0;
      if (!d.aktivni) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        d.pohnul = true;
        if (Math.abs(dx) < Math.abs(dy) * 1.1) { this.tah = null; return; }
        var dvoj = this.size.mode === 'dvoj';
        var smer = dvoj ? (d.x0 >= d.rect.left + d.rect.width / 2 ? 1 : -1) : (dx < 0 ? 1 : -1);
        if ((smer > 0 && this.cur >= this.maxCur) || (smer < 0 && this.cur <= 0)) { this.tah = null; return; }
        d.aktivni = true; d.smer = smer; d.list = this.leaves[smer > 0 ? this.cur : this.cur - 1];
        try { this.stage.setPointerCapture(e.pointerId); } catch (_) { /* nic */ }
        if (this.reduce) { d.svih = true; return; }
        this.busy = true;
        d.list.style.visibility = '';
        d.list.classList.add('is-leti');
        this.letici = [d.list];
        this.book.classList.add('is-anim', 'is-tah');
        if (!dvoj && smer < 0) this.nastavP(d.list, 0.5);
      }
      if (d.svih) return;
      e.preventDefault();
      d.vz.push([e.clientX, performance.now()]);
      if (d.vz.length > 6) d.vz.shift();
      d.p = this.pTahu(d, dx);
      this.nastavP(d.list, d.p);
      this.zIndexLetu([d.list]);
      this.vrhy();
    },

    nahoru: function (e) {
      var d = this.tah;
      if (!d || e.pointerId !== d.id) return;
      this.tah = null;
      if (!d.aktivni) {
        if (d.pohnul) return;
        var rel = (e.clientX - d.rect.left) / d.rect.width;
        if (this.size.mode === 'dvoj') { if (rel >= 0.5) this.dalsi(); else this.predchozi(); }
        else if (rel > 0.62) this.dalsi();
        else if (rel < 0.38) this.predchozi();
        return;
      }
      if (d.svih) { if (d.smer > 0) this.dalsi(); else this.predchozi(); return; }
      var v0 = d.vz[0], v1 = d.vz[d.vz.length - 1];
      var v = v1[1] > v0[1] ? (v1[0] - v0[0]) / (v1[1] - v0[1]) : 0;
      this.dokoncitTah(d, v, true);
    },

    zrus: function (e) {
      var d = this.tah;
      if (!d || e.pointerId !== d.id) return;
      this.tah = null;
      if (d.aktivni && !d.svih) this.dokoncitTah(d, 0, false);
    },

    dokoncitTah: function (d, v, smiDokoncit) {
      var self = this, jedna = this.size.mode !== 'dvoj', konec = jedna ? 0.5 : 1;
      var p = d.p == null ? (d.smer > 0 ? 0 : konec) : d.p;
      var ano;
      if (jedna) ano = d.smer > 0 ? (p > 0.12 || v < -0.35) : (p < 0.38 || v > 0.35);
      else ano = d.smer > 0 ? (p > 0.42 || v < -0.45) : (p < 0.58 || v > 0.45);
      if (!smiDokoncit) ano = false;
      var cil = ano ? this.cur + d.smer : this.cur;
      var k = d.smer > 0 ? (ano ? konec : 0) : (ano ? 0 : konec);
      var dur = Math.max(180, Math.abs(k - p) / konec * (jedna ? 520 : 780));
      this.book.classList.remove('is-tah');
      if (ano) { this.cil = cil; this.posun(cil, true); }
      this.animuj([d.list], p, k, dur, 0, easeOut).then(function () { self.dokonci(cil, ano); });
    },

    /* ---------- veřejné API ---------- */
    dalsi: function () { this.prelistuj((this.fronta != null ? this.fronta : (this.busy ? this.cil : this.cur)) + 1); },
    predchozi: function () { this.prelistuj((this.fronta != null ? this.fronta : (this.busy ? this.cil : this.cur)) - 1); },
    naStranu: function (n, animovat) { if (this.ready) this.prelistuj(this.curProStranu(n), animovat); },
    prepocitat: function () { this.nactiClanky(); this.sazej(true); },
    stav: function () {
      return { strany: this.viditelne(), pocet: this.pages.length, rezim: this.size ? this.size.mode : null, sirka: this.size ? this.size.pw : 0, vyska: this.size ? this.size.ph : 0 };
    }
  };

  window.Noviny = Noviny;
  function start() { document.querySelectorAll('[data-noviny]').forEach(function (el) { new Noviny(el); }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
