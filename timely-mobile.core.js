// TMM-VERSION 5.4
(function () {
  if (window.__tmm) { window.__tmm.toggle(); return; }
  if (document.getElementById('tmm-css')) return;

  var LS = 'tmm_w';
  var D = document, H = D.documentElement;
  var st = { noPin: false, on: false, wait: null, timer: null, W: +localStorage.getItem(LS) || 620, tl: null, ts: null, mode: null, cur: null, busy: false };
  var MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  var DATE_RE = /^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day,/;
  var MONTH_RE = new RegExp('^(' + MONTHS.join('|') + ')\\s+\\d{4}$');

  // ---------- finding things on Timely's page ----------
  function findText(re) {
    var w = D.createTreeWalker(D.body, NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) {
      if (re.test(n.nodeValue.trim())) {
        var el = n.parentElement;
        if (el && !el.closest('#tmm-bar,#tmm-toast,#tmm-fab,script,style')) {
          var r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) return el;
        }
      }
    }
    return null;
  }
  function btn(el) { return el ? (el.closest('button,[role=button],a') || el) : null; }
  function climb(el, excl) {
    var best = el;
    for (var x = el.parentElement; x && x !== D.body; x = x.parentElement) {
      if (excl.some(function (e) { return e && x.contains(e); })) break;
      best = x;
    }
    return best;
  }
  function anchors() {
    return {
      lanes: findText(/^Lanes$/) || findText(/^Memory$/),
      week: findText(/^(Sun|Sunday|SUN|Sat|Saturday|SAT)$/),
      sheet: findText(/^Timesheet$/),
      today: findText(/^Today$/),
      day: findText(/^Day$/),
      month: findText(/^Month$/),
      date: findText(DATE_RE) || findText(MONTH_RE),
      total: findText(/^\d+h\s*\d+m/)
    };
  }
  function dateText() { var a = findText(DATE_RE) || findText(MONTH_RE); return a ? (btn(a).textContent || '').trim() : ''; }
  function bgOf(el) {
    for (var x = el; x; x = x.parentElement) {
      var c = getComputedStyle(x).backgroundColor;
      if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c;
    }
    return '#16181c';
  }
  function navButtons() {
    var d = btn(findText(DATE_RE) || findText(MONTH_RE));
    if (!d) return {};
    var r = d.getBoundingClientRect(), mid = r.top + r.height / 2;
    var cands = [].slice.call(D.querySelectorAll('button,[role=button]')).filter(function (b) {
      if (b === d || b.closest('#tmm-bar') || b.contains(d)) return false;
      var q = b.getBoundingClientRect();
      return q.width > 0 && Math.abs(q.top + q.height / 2 - mid) < r.height && q.right <= r.left + 4 && r.left - q.right < 140;
    }).sort(function (x, y) { return y.getBoundingClientRect().right - x.getBoundingClientRect().right; });
    return { next: cands[0], prev: cands[1] };
  }

  // ---------- dates ----------
  function midnight(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function days(a, b) { return Math.round((midnight(b) - midnight(a)) / 864e5); }
  function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function parseShown() {
    var t = dateText();
    var m = t.match(new RegExp('(' + MONTHS.join('|') + ')\\s+(\\d{1,2})(?:,?\\s*(\\d{4}))?'));
    if (!m || !DATE_RE.test(t)) return null;
    var mo = MONTHS.indexOf(m[1]), dd = +m[2];
    if (st.cur && st.cur.getMonth() === mo && st.cur.getDate() === dd) return st.cur;
    if (m[3]) return new Date(+m[3], mo, dd);
    var now = new Date(), best = null;
    [-1, 0, 1].forEach(function (k) {
      var c = new Date(now.getFullYear() + k, mo, dd);
      if (!best || Math.abs(c - now) < Math.abs(best - now)) best = c;
    });
    return best;
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  async function waitFor(fn, ms) {
    var t = Date.now();
    while (Date.now() - t < ms) { var v = fn(); if (v) return v; await sleep(40); }
    return null;
  }

  // ---------- UI ----------
  function toast(msg, ms) {
    var t = D.getElementById('tmm-toast');
    if (!t) { t = D.createElement('div'); t.id = 'tmm-toast'; D.body.appendChild(t); }
    t.textContent = msg; t.style.display = msg ? 'block' : 'none';
    clearTimeout(t._h); if (msg) t._h = setTimeout(function () { t.style.display = 'none'; }, ms || 12000);
  }

  var css = D.createElement('style');
  css.id = 'tmm-css';
  css.textContent = [
    'html.tmm-on,html.tmm-on body{overflow:hidden!important;overscroll-behavior:none!important}',
    'html.tmm-on [data-tmm-hide]{visibility:hidden!important}',
    'html.tmm-on [data-tmm]{position:fixed!important;left:0!important;top:0!important;right:auto!important;bottom:auto!important;margin:0!important;max-width:none!important;max-height:none!important;min-width:0!important;min-height:0!important;transform-origin:0 0!important;visibility:visible!important;flex:none!important}',
    'html.tmm-on [data-tmm=tl]{width:var(--tmm-w)!important;height:var(--tmm-h)!important;transform:scale(var(--tmm-s))!important;z-index:2147482000!important;background:var(--tmm-bg)!important;overflow:auto!important}',
    'html.tmm-on [data-tmm=ts]{width:var(--tmm-tw)!important;height:var(--tmm-th)!important;transform:scale(var(--tmm-ts))!important;z-index:2147482500!important;background:var(--tmm-bg)!important;overflow:auto!important;box-shadow:0 0 40px rgba(0,0,0,.6)}',
    'html.tmm-on:not(.tmm-drawer) [data-tmm=ts]{visibility:hidden!important;pointer-events:none!important}',
    '#tmm-bar{position:fixed;left:0;right:0;bottom:0;z-index:2147483600;display:none;flex-direction:column;gap:1.2vmin;padding:1.2vmin;box-sizing:border-box;background:#0d0f12;border-top:.3vmin solid #2b2f36;font:600 3.8vmin/1.1 system-ui,sans-serif;color:#e8eaed}',
    'html.tmm-on #tmm-bar{display:flex}',
    '#tmm-bar .row{display:flex;gap:1.2vmin;height:12vmin}',
    '#tmm-bar button{flex:none;min-width:11vmin;border:0;border-radius:2vmin;background:#22262c;color:#e8eaed;font:inherit;font-size:4.4vmin;padding:0 2vmin}',
    '#tmm-bar button:active{background:#3a404a}',
    '#tmm-bar .seg{display:flex;flex:1;background:#22262c;border-radius:2vmin;padding:.8vmin;gap:.8vmin}',
    '#tmm-bar .seg button{flex:1;background:transparent;font-size:3.8vmin}',
    '#tmm-bar .seg button.act{background:#2e7d5b;color:#fff}',
    '#tmm-bar .tmm-date{position:relative;flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;align-items:center;background:#22262c;border-radius:2vmin;font-size:3.9vmin;text-align:center;overflow:hidden}',
    '#tmm-bar .tmm-date small{font-size:3vmin;font-weight:500;color:#9aa0a6;margin-top:.6vmin}',
    '#tmm-bar .tmm-date span:after{content:" \\25BE";color:#9aa0a6}',
    '#tmm-pick{position:absolute;inset:0;width:100%;height:100%;opacity:0;border:0;padding:0;margin:0;font-size:16px}',
    'html.tmm-drawer #tmm-sheet{background:#2e7d5b}',
    '#tmm-labels{position:fixed;inset:0;pointer-events:none;z-index:2147482100}',
    'html:not(.tmm-on) #tmm-labels{display:none}',
    '.tmm-lbl{position:fixed;box-sizing:border-box;color:#fff;font-weight:700;line-height:1.12;font-family:system-ui,sans-serif;overflow:hidden;overflow-wrap:break-word;hyphens:auto;display:-webkit-box;-webkit-box-orient:vertical;text-shadow:0 0 .3vmin rgba(0,0,0,.6)}',
    '.tmm-lbl.tmm-dk{color:#1a1a1a;text-shadow:none}',
    'html.tmm-on [data-tmm-lane]{width:var(--tmm-lane)!important;min-width:var(--tmm-lane)!important;max-width:none!important;flex:0 0 var(--tmm-lane)!important}',
    'html.tmm-on [data-tmm-row]{width:var(--tmm-roww)!important;min-width:var(--tmm-roww)!important;max-width:none!important}',
    'html.tmm-on [data-tmm-pin]{position:sticky!important;left:var(--tmm-left)!important;z-index:4!important;background:var(--tmm-bg)!important}',
    'html.tmm-on [data-tmm-col]{min-width:340px!important;flex-shrink:0!important}',
    'html.tmm-on [data-tmm-sx]{overflow-x:auto!important}',
    'html.tmm-on [data-tmm-hpin]{position:relative;z-index:2;background:var(--tmm-bg)}',
    'html.tmm-on [data-tmm-hsync]{display:none!important}',
    'html.tmm-on [data-tmm-blk]{width:auto!important;right:3px!important}',
    '.tmm-lbl.tmm-unk{color:#fff;background:rgba(170,0,0,.75);border-radius:.6vmin;height:auto!important;padding:0 .6vmin}',
    '@keyframes tmmflash{0%,100%{outline-color:#fff}50%{outline-color:transparent}}',
    'html.tmm-on [data-tmm-hit]{outline:6px solid #fff!important;outline-offset:3px;animation:tmmflash .6s 4}',
    'html.tmm-on [data-tmm=tl] [class*="_deleteButton_"]{transform:scale(1.75)!important;z-index:30!important;overflow:visible!important}',
    'html.tmm-on [data-tmm=tl] [class*="_deleteButton_"]::after{content:"";position:absolute;inset:-8px;border-radius:50%}',
    'html.tmm-on [data-tmm-grab]{visibility:hidden!important;pointer-events:none!important}',
    'html.tmm-on [data-tmm-pop]{visibility:visible!important;z-index:2147483100!important}',
    'html.tmm-on [data-tmm-pop]>*{zoom:var(--tmm-pz,1)}',
    '#tmm-fab{position:fixed;right:4vmin;bottom:5vmin;z-index:2147483600;width:15vmin;height:15vmin;border-radius:50%;border:0;background:#2e7d5b;color:#fff;font:700 3.4vmin system-ui,sans-serif;box-shadow:0 1vmin 4vmin rgba(0,0,0,.5)}',
    'html.tmm-on #tmm-fab{display:none}',
    '@media (orientation:landscape){#tmm-bar{flex-direction:row;padding:1vmin;gap:1vmin}#tmm-bar .row{display:contents}#tmm-bar>.row>*{height:11vmin;align-self:center}#tmm-bar .seg{flex:0 0 auto}#tmm-bar .seg button{min-width:13vmin}#tmm-bar .tmm-date{flex:1}}',
    '#tmm-toast{position:fixed;left:5vmin;right:5vmin;bottom:32vmin;z-index:2147483647;display:none;padding:3vmin;border-radius:2vmin;background:#333;color:#fff;font:500 3.8vmin/1.3 system-ui,sans-serif;text-align:center}'
  ].join('\n');
  D.head.appendChild(css);
  H.style.setProperty('--tmm-lane', '150px');

  var bar = D.createElement('div');
  bar.id = 'tmm-bar';
  bar.innerHTML =
    '<div class="row">' +
      '<div class="seg"><button id="tmm-vday">Day</button><button id="tmm-vmonth">Month</button></div>' +
      '<button id="tmm-today">Today</button>' +
      '<button id="tmm-minus">A&minus;</button>' +
      '<button id="tmm-plus">A+</button>' +
      '<button id="tmm-x">&#10005;</button>' +
      '<button id="tmm-upd" title="Check for update">&#8635;</button>' +
    '</div>' +
    '<div class="row">' +
      '<button id="tmm-sheet" title="Timesheet">&#9776;</button>' +
      '<button id="tmm-prev">&#9664;</button>' +
      '<div class="tmm-date" id="tmm-date"><span id="tmm-dl">&nbsp;</span><small id="tmm-tot"></small>' +
        '<input type="date" id="tmm-pick" aria-label="Pick a date"></div>' +
      '<button id="tmm-next">&#9654;</button>' +
    '</div>';
  D.body.appendChild(bar);

  var fab = D.createElement('button');
  fab.id = 'tmm-fab'; fab.textContent = 'Mobile';
  fab.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); on(); }, true);
  D.body.appendChild(fab);

  // ---------- layout ----------
  function currentAnchor(a) {
    if (a.lanes) return { el: a.lanes, mode: 'day' };
    if (a.week) return { el: a.week, mode: 'month' };
    return null;
  }

  function mark() {
    var a = anchors(), c = currentAnchor(a);
    if (!c) return false;
    var tl = climb(c.el, [a.sheet, a.today, a.date]);
    var ts = a.sheet ? climb(a.sheet, [c.el, a.today, a.date]) : null;
    D.querySelectorAll('[data-tmm]').forEach(function (e) { if (e !== tl && e !== ts) e.removeAttribute('data-tmm'); });
    if (ts && ts !== st.ts) {
      ts.removeAttribute('data-tmm');
      var was = H.classList.contains('tmm-on');
      H.classList.remove('tmm-on');
      st.tsW = ts.getBoundingClientRect().width || 380;
      if (was) H.classList.add('tmm-on');
    }
    st.tl = tl; st.ts = ts; st.mode = c.mode;
    H.style.setProperty('--tmm-bg', bgOf(tl));
    tl.setAttribute('data-tmm', 'tl');
    if (ts) ts.setAttribute('data-tmm', 'ts');
    if (c.mode !== 'day') H.classList.remove('tmm-drawer');
    hideOthers([tl, ts].filter(Boolean));
    size();
    return true;
  }

  function hideOthers(keep) {
    D.querySelectorAll('[data-tmm-hide]').forEach(function (e) { e.removeAttribute('data-tmm-hide'); });
    keep.forEach(function (k) {
      for (var x = k; x && x !== D.documentElement; x = x.parentElement) {
        var p = x.parentElement; if (!p) break;
        [].forEach.call(p.children, function (c) {
          if (/^tmm-/.test(c.id) || c.tagName === 'STYLE' || c.tagName === 'SCRIPT') return;
          if (p === D.body && (c.getAttribute('role') === 'dialog' || c.hasAttribute('data-tmm-pop') || c.querySelector('[data-tmm-pop]'))) return;
          if (p === D.body) { var cr = c.getBoundingClientRect(); if (cr.width * cr.height < 4) return; }
          if (keep.some(function (q) { return c === q || c.contains(q); })) return;
          c.setAttribute('data-tmm-hide', '');
        });
        if (p === D.body) break;
      }
    });
  }

  function size() {
    var vw = H.clientWidth || innerWidth, vh = innerHeight, md = Math.min(vw, vh);
    var barH = bar.getBoundingClientRect().height || md * 0.27;
    var W = st.mode === 'month' ? Math.max(st.W, 700) : st.W;
    var s = md / W;
    H.style.setProperty('--tmm-s', s);
    H.style.setProperty('--tmm-w', (vw / s) + 'px');
    H.style.setProperty('--tmm-h', ((vh - barH) / s) + 'px');
    var tw = st.tsW || 380, s2 = Math.min(vw * 0.88, vh * 1.1) / tw;
    H.style.setProperty('--tmm-ts', s2);
    H.style.setProperty('--tmm-tw', tw + 'px');
    H.style.setProperty('--tmm-th', ((vh - barH) / s2) + 'px');
  }


  // Day total from Timely's own header ("5h 15m - $210"), not a single entry's length.
  function loggedTotal() {
    var re = /^(\d+h\s*\d+m)\s*[-–]\s*\$[\d,.]+$/, hit = null;
    texts(D.body, /^\d+h\s*\d+m/).some(function (t) {
      if (t.closest('#tmm-bar')) return false;
      for (var x = t, i = 0; x && i < 3; x = x.parentElement, i++) {
        var m = (x.textContent || '').replace(/\s+/g, ' ').trim().match(re);
        if (m) { if (!hit || (st.ts && st.ts.contains(x))) hit = m[1]; return st.ts && st.ts.contains(x); }
      }
      return false;
    });
    if (hit) return hit;
    var sum = 0, any = false;
    cards().forEach(function (c) {
      if (c.dur == null || /gradient/.test(getComputedStyle(c.el).backgroundImage || '')) return;
      sum += c.dur; any = true;
    });
    return any ? Math.floor(sum / 60) + 'h ' + ('0' + sum % 60).slice(-2) + 'm' : '';
  }

  function label() {
    var a = anchors();
    var d = dateText().replace(/,\s*\d{4}$/, '');
    D.getElementById('tmm-dl').textContent = d || 'Pick a date';
    var tl2 = st.tl && st.mode === 'day' ? texts(st.tl, /^\d+h\s*\d+min$/)[0] : null;
    var tr = tl2 ? tl2.textContent.trim() : '';
    var lg = st.mode === 'day' ? loggedTotal() : (a.total ? a.total.textContent.trim() : '');
    D.getElementById('tmm-tot').textContent = (lg ? lg + ' logged' : '') + (tr ? '  \u00b7  ' + tr.replace('min', 'm') + ' recorded' : '');
    D.getElementById('tmm-vday').className = st.mode === 'day' ? 'act' : '';
    D.getElementById('tmm-vmonth').className = st.mode === 'month' ? 'act' : '';
    var shown = parseShown();
    if (shown) st.cur = shown;
    var p = D.getElementById('tmm-pick');
    if (D.activeElement !== p) p.value = iso(st.cur || new Date());
  }

  function tick() {
    popScale();
    if (!st.on || st.busy) { if (st.on) label(); return; }
    var a = anchors(), c = currentAnchor(a);
    if (c && (!st.tl || !st.tl.isConnected || !st.tl.contains(c.el) || c.mode !== st.mode || (a.sheet && st.ts && !st.ts.contains(a.sheet)))) mark();
    label();
    refreshLabels();
    hideGrabBars();
  }

  function on() {
    var tries = 0, clickedDay = false;
    clearInterval(st.wait);
    st.wait = setInterval(function () {
      tries++;
      var a = anchors();
      if (!a.lanes && !a.week && !clickedDay && a.day) { btn(a.day).click(); clickedDay = true; return; }
      if (currentAnchor(a)) {
        clearInterval(st.wait);
        H.classList.add('tmm-on');
        if (!mark()) { H.classList.remove('tmm-on'); return; }
        st.on = true; label(); refreshLabels(); popScale(); lockZoom(true);
        clearInterval(st.timer);
        st.timer = setInterval(tick, 700);
        setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 50);
      } else if (tries > 40) {
        clearInterval(st.wait);
        var f = function (x) { return x ? 'yes' : 'NO'; };
        toast('Timely Mobile could not find the timeline. Lanes: ' + f(a.lanes) + ', Timesheet: ' + f(a.sheet) + ', Today: ' + f(a.today) + ', Date: ' + f(a.date) + ', width ' + innerWidth + '. Open the Day view, then tap Mobile.');
      }
    }, 500);
  }

  function off() {
    clearInterval(st.wait); clearInterval(st.timer);
    st.on = false; lockZoom(false);
    H.classList.remove('tmm-on', 'tmm-drawer');
    D.querySelectorAll('[data-tmm-hide]').forEach(function (e) { e.removeAttribute('data-tmm-hide'); });
    D.querySelectorAll('[data-tmm]').forEach(function (e) { e.removeAttribute('data-tmm'); });
    unpin();
    D.querySelectorAll('[data-tmm-lane],[data-tmm-blk]').forEach(function (e) { e.removeAttribute('data-tmm-lane'); e.removeAttribute('data-tmm-blk'); });
    st.tl = st.ts = null; st.matches = []; layer.innerHTML = '';
    window.dispatchEvent(new Event('resize'));
  }

  // ---------- navigation ----------
  function settle() { setTimeout(tick, 250); setTimeout(tick, 800); }

  async function setView(v) {
    var a = anchors(), b = v === 'month' ? a.month : a.day;
    if (!b) { toast((v === 'month' ? 'Month' : 'Day') + ' button not found'); return false; }
    btn(b).click();
    var ok = await waitFor(function () { var c = currentAnchor(anchors()); return c && c.mode === v; }, 6000);
    if (ok) mark();
    return !!ok;
  }

  async function step(dir) {
    var before = dateText(), nb = navButtons(), b = dir > 0 ? nb.next : nb.prev;
    if (!b) { toast('Day arrows not found'); return false; }
    b.click();
    return !!(await waitFor(function () { return dateText() !== before; }, 2500));
  }

  async function goDate(target) {
    if (st.busy) return;
    st.busy = true;
    try {
      if (st.mode !== 'day' && !(await setView('day'))) return;
      var now = new Date(), cur = parseShown();
      if (!cur || Math.abs(days(now, target)) < Math.abs(days(cur, target))) {
        if (days(cur || new Date(0), now) !== 0) {
          var before = dateText(), a = anchors();
          if (!a.today) { toast('Today button not found'); return; }
          btn(a.today).click();
          await waitFor(function () { return dateText() !== before; }, 2500);
        }
        cur = midnight(now);
      }
      var n = days(cur, target), total = Math.abs(n), dir = n > 0 ? 1 : -1;
      for (var i = 0; i < total; i++) {
        if (total > 5 && i % 5 === 0) toast('Going to ' + MONTHS[target.getMonth()] + ' ' + target.getDate() + '... ' + (total - i) + ' days to go', 3000);
        if (!(await step(dir))) { toast('Could not reach that date. Stopped partway.'); return; }
        st.cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + dir * (i + 1));
      }
      st.cur = midnight(target);
      toast('');
    } finally {
      st.busy = false; settle();
    }
  }

  async function arrow(dir) {
    if (st.busy) return;
    st.busy = true;
    try {
      var c = st.mode === 'day' ? parseShown() : null;
      if (await step(dir)) {
        if (c) st.cur = new Date(c.getFullYear(), c.getMonth(), c.getDate() + dir);
      }
    } finally { st.busy = false; settle(); }
  }

  function goToday() {
    var a = anchors();
    if (!a.today) { toast('Today button not found'); return; }
    btn(a.today).click();
    st.cur = midnight(new Date());
    settle();
  }

  function setW(dw) {
    st.W = Math.max(320, Math.min(1600, st.W + dw));
    localStorage.setItem(LS, st.W);
    size(); window.dispatchEvent(new Event('resize'));
  }

  D.getElementById('tmm-pick').addEventListener('change', function (e) {
    var v = e.target.value; if (!v) return;
    var p = v.split('-');
    goDate(new Date(+p[0], +p[1] - 1, +p[2]));
  });

  bar.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    switch (b.id) {
      case 'tmm-prev': arrow(-1); break;
      case 'tmm-next': arrow(1); break;
      case 'tmm-today': goToday(); break;
      case 'tmm-vday': if (st.mode !== 'day') setView('day'); break;
      case 'tmm-vmonth': if (st.mode !== 'month') setView('month'); break;
      case 'tmm-plus': setW(-60); break;
      case 'tmm-minus': setW(60); break;
      case 'tmm-sheet': if (H.classList.contains('tmm-drawer')) { H.classList.remove('tmm-drawer'); popScale(); drawLabels(); } else openSheet(null); break;
      case 'tmm-x': off(); break;
      case 'tmm-upd': D.dispatchEvent(new CustomEvent('tmm-update-request')); break;
    }
  }, true);




  // ---------- stop the browser zooming in when a text box gets focus ----------
  function lockZoom(on) {
    var m = D.querySelector('meta[name=viewport]');
    if (!m) { m = D.createElement('meta'); m.name = 'viewport'; D.head.appendChild(m); }
    var w = /width=(\d+)/.test(m.content || '') ? +RegExp.$1 : 0;
    var base = w ? 'width=' + w : 'width=device-width';
    if (on) {
      var sc = w ? Math.round((screen.width || 400) / w * 1.03 * 1000) / 1000 : 1;
      m.content = base + ', maximum-scale=' + sc + ', user-scalable=no';
    } else m.content = base;
  }

  // ---------- dropdowns and pop-ups Timely draws outside the app ----------
  function appRoot() {
    var x = st.tl; while (x && x.parentElement && x.parentElement !== D.body) x = x.parentElement;
    return x;
  }
  function liftPopup(n) {
    if (!n || n.nodeType !== 1 || /^tmm-/.test(n.id) || n.tagName === 'STYLE' || n.tagName === 'SCRIPT') return;
    if ((st.tl && st.tl.contains(n)) || (st.ts && st.ts.contains(n))) return;
    var pos = getComputedStyle(n).position;
    if (pos === 'static' || pos === 'relative') { [].forEach.call(n.children, liftPopup); }
    else n.setAttribute('data-tmm-pop', '');
    for (var x = n; x && x !== D.body; x = x.parentElement) x.removeAttribute('data-tmm-hide');
  }
  var popObs = new MutationObserver(function (muts) {
    if (!st.on) return;
    var root = appRoot();
    muts.forEach(function (m) {
      var p = m.target;
      if (p !== D.body && (p.parentElement !== D.body || p === root)) return;
      [].forEach.call(m.addedNodes, function (n) { if (n !== root) liftPopup(n); });
    });
  });
  popObs.observe(D.body, { childList: true, subtree: true });
  function popScale() {
    H.style.setProperty('--tmm-pz', H.classList.contains('tmm-drawer') ? H.style.getPropertyValue('--tmm-ts') : H.style.getPropertyValue('--tmm-s'));
  }

  // ---------- project labels on logged blocks ----------
  var layer = D.createElement('div');
  layer.id = 'tmm-labels';
  D.body.appendChild(layer);

  function rgb(c) {
    var m = c && c.match(/rgba?\(([^)]+)\)/); if (!m) return null;
    var p = m[1].split(',').map(parseFloat);
    if (p.length > 3 && p[3] < 0.3) return null;
    return p.slice(0, 3);
  }
  function sat(p) { return p && (Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2])) > 40; }
  function colorOf(el) {
    var cs = getComputedStyle(el), p = rgb(cs.backgroundColor);
    if (!sat(p)) { var g = (cs.backgroundImage || '').match(/rgba?\([^)]+\)/); p = g ? rgb(g[0]) : null; }
    return sat(p) ? p : null;
  }
  function cdist(a, b) { return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]); }
  function coloredUp(el, stop, n) {
    for (var x = el, i = 0; x && x !== stop && i < n; x = x.parentElement, i++) {
      var c = colorOf(x); if (c) return { el: x, c: c };
    }
    return null;
  }
  function texts(root, re) {
    var out = [], w = D.createTreeWalker(root, NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) if (re.test(n.nodeValue.trim())) out.push(n.parentElement);
    return out;
  }
  function parseDur(t) {
    var m = t.match(/^(?:(\d+)h)?\s*(?:(\d+)m)?$/);
    if (!m || (!m[1] && !m[2])) return null;
    return (+m[1] || 0) * 60 + (+m[2] || 0);
  }

  function cards() {
    if (!st.ts) return [];
    var seen = [], out = [];
    texts(st.ts, /^(\d+h\s*)?\d+m$|^\d+h$/).forEach(function (t) {
      var c = coloredUp(t, st.ts, 8);
      if (!c || seen.indexOf(c.el) >= 0) return;
      seen.push(c.el);
      var name = '', w = D.createTreeWalker(c.el, NodeFilter.SHOW_TEXT), n;
      while ((n = w.nextNode())) {
        var v = n.nodeValue.trim();
        if (v && !/^[$+]|%$|^[\d.,\s]+$|^\d{1,2}:\d{2}/.test(v) && parseDur(v) == null) { name = v; break; }
      }
      out.push({ el: c.el, c: memoColor(c.el, c.c), dur: parseDur(t.textContent.trim()), name: name });
    });
    return out;
  }

  var colorMemo = new WeakMap();
  function memoColor(el, c) { var m = colorMemo.get(el); if (m) return m; if (c) colorMemo.set(el, c); return c; }
  function blocks() {
    var out = [], seen = [], tw = st.tl.getBoundingClientRect().width;
    function add(el, c) {
      if (seen.indexOf(el) >= 0) return;
      c = memoColor(el, c); if (!c) return;
      var r = el.getBoundingClientRect();
      if (r.width > tw * 0.4 || r.height < 2) return;
      seen.push(el); out.push({ el: el, c: c, r: r });
    }
    (st.matches || []).forEach(function (b) { if (b.el.isConnected && st.tl.contains(b.el)) add(b.el, null); });
    texts(st.tl, /^\d{1,2}:\d{2}$/).forEach(function (t) {
      var c = coloredUp(t, st.tl, 6); if (c) add(c.el, c.c);
    });
    out.slice().forEach(function (b) {
      var p = b.el.parentElement; if (!p) return;
      [].forEach.call(p.children, function (k) {
        if (k === b.el) return;
        var c = colorOf(k); if (!c) return;
        var r = k.getBoundingClientRect();
        if (Math.abs(r.left - b.r.left) < 4 && Math.abs(r.width - b.r.width) < 4) add(k, c);
      });
    });
    out.sort(function (a, b) { return a.r.top - b.r.top; });
    var axis = texts(st.tl, /^\d{1,2}:00$/).filter(function (t) { return !coloredUp(t, st.tl, 6); })
      .map(function (t) { return t.getBoundingClientRect().top; }).sort(function (a, b) { return a - b; });
    var gaps = [];
    for (var i = 1; i < axis.length; i++) if (axis[i] - axis[i - 1] > 5) gaps.push(axis[i] - axis[i - 1]);
    gaps.sort(function (a, b) { return a - b; });
    var pph = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0;
    out.forEach(function (b) { b.dur = pph ? Math.round(b.r.height / pph * 60 / 5) * 5 : null; });
    return out;
  }

  function matchUp() {
    var bs = blocks(), cs = cards(), used = [];
    var sig = bs.map(function (b) { return b.el.offsetTop + ':' + b.el.offsetHeight; }).join(',') + '|' +
              cs.map(function (c) { return c.name + ':' + c.dur; }).join(',');
    if (sig === st.matchSig && st.assign && st.assign.length === bs.length) {
      bs.forEach(function (b, i) { b.card = st.assign[i] >= 0 ? cs[st.assign[i]] : null; });
      st.matches = bs;
      return;
    }
    // Match the two lists in order (Timely lists entries in time order), scoring color and length.
    var n = bs.length, m = cs.length, NEG = -1e9;
    function score(b, c) {
      if (cdist(c.c, b.c) >= 40) return NEG;
      return 2 + (b.dur != null && c.dur != null && Math.abs(c.dur - b.dur) <= 5 ? 1 : 0);
    }
    var dp = [], how = [];
    for (var i = 0; i <= n; i++) { dp.push([]); how.push([]); for (var j = 0; j <= m; j++) { dp[i].push(0); how[i].push(0); } }
    for (i = 0; i <= n; i++) for (j = 0; j <= m; j++) {
      if (!i && !j) continue;
      var best = NEG, mv = 0;
      if (j > 0 && dp[i][j - 1] > best) { best = dp[i][j - 1]; mv = 1; }            // entry with no block
      if (i > 0 && dp[i - 1][j] - 0.5 > best) { best = dp[i - 1][j] - 0.5; mv = 2; } // block with no entry
      if (i > 0 && j > 0) { var sc = score(bs[i - 1], cs[j - 1]); if (sc > NEG && dp[i - 1][j - 1] + sc > best) { best = dp[i - 1][j - 1] + sc; mv = 3; } }
      dp[i][j] = best; how[i][j] = mv;
    }
    bs.forEach(function (b) { b.card = null; });
    for (i = n, j = m; i > 0 || j > 0;) {
      var h = how[i][j];
      if (h === 3) { bs[i - 1].card = cs[j - 1]; i--; j--; }
      else if (h === 2) i--;
      else j--;
    }
    // Blocks the in-order pass could not place: best unused entry by color + length, then color alone.
    var usedC = bs.map(function (b) { return b.card; }).filter(Boolean);
    function pickLeft(b, needDur) {
      for (var k = 0; k < cs.length; k++) {
        var c = cs[k];
        if (usedC.indexOf(c) >= 0 || cdist(c.c, b.c) >= 40) continue;
        if (needDur && !(b.dur != null && c.dur != null && Math.abs(c.dur - b.dur) <= 5)) continue;
        usedC.push(c); return c;
      }
      return null;
    }
    bs.forEach(function (b) { if (!b.card) b.card = pickLeft(b, true); });
    bs.forEach(function (b) { if (!b.card) b.card = pickLeft(b, false); });
    st.matchSig = sig;
    st.assign = bs.map(function (b) { return b.card ? cs.indexOf(b.card) : -1; });
    st.matches = bs;
  }

  function scroller(el) {
    for (var x = el; x && x !== st.tl.parentElement; x = x.parentElement) {
      var o = getComputedStyle(x).overflowY;
      if ((o === 'auto' || o === 'scroll') && x.scrollHeight > x.clientHeight + 2) return x;
    }
    return st.tl;
  }

  function lum(c) { return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]; }

  function widenLane(bs) {
    if (!bs.length || !st.tl) return;
    var l = bs[0].el.parentElement;
    bs.forEach(function (b) { while (l && !l.contains(b.el)) l = l.parentElement; });
    if (!l || l === st.tl || l.hasAttribute('data-tmm-lane')) return;
    var tw = st.tl.getBoundingClientRect().width, base = l.getBoundingClientRect().width;
    if (!base || base > tw * 0.25) return;
    D.querySelectorAll('[data-tmm-lane]').forEach(function (e) { e.removeAttribute('data-tmm-lane'); });
    var chain = [l];
    for (var x = l.parentElement; x && x !== st.tl; x = x.parentElement) {
      if (x.getBoundingClientRect().width > base + 16) break;
      chain.push(x);
    }
    var before = bs.map(function (b) { return b.el.getBoundingClientRect().width; });
    chain.forEach(function (e) { e.setAttribute('data-tmm-lane', ''); });
    unpin();
    requestAnimationFrame(function () {
      bs.forEach(function (b, i) {
        if (b.el.isConnected && b.el.getBoundingClientRect().width < before[i] * 1.3) b.el.setAttribute('data-tmm-blk', '');
      });
      refreshLabels();
    });
  }

  var fitCache = {};
  function drawLabels() {
    if (!st.on || st.mode !== 'day' || H.classList.contains('tmm-drawer') || !st.matches || !st.matches.length) { layer.innerHTML = ''; return; }
    var sr = scroller(st.matches[0].el).getBoundingClientRect(), frag = D.createDocumentFragment();
    var barTop = bar.getBoundingClientRect().top, vw = Math.min(H.clientWidth || innerWidth, innerHeight) / 100;
    var fMax = 2.4 * vw, fMin = 1.7 * vw, pad = 0.5 * vw;
    var items = [];
    st.matches.forEach(function (b) {
      if (!b.el.isConnected) return;
      var r = b.el.getBoundingClientRect();
      var y0 = r.top + pad * 0.6, y1 = r.bottom - pad * 0.6;
      var tr = texts(b.el, /^\d{1,2}:\d{2}$/).map(function (t) { return t.getBoundingClientRect(); });
      var s = tr.filter(function (q) { return q.top - r.top < q.height; })[0];
      var e = tr.filter(function (q) { return r.bottom - q.bottom < q.height && q !== s; })[0];
      var a0 = s ? s.bottom + 1 : y0, a1 = e ? e.top - 1 : y1;
      if (a1 - a0 < fMin * 1.2) { a0 = y0; a1 = y1; }
      var top = Math.max(a0, sr.top), bot = Math.min(a1, sr.bottom, barTop);
      if (bot - top < fMin) return;
      var d = D.createElement('div');
      var dark = !b.card || lum(b.c) > 150;
      d.className = 'tmm-lbl' + (b.card ? '' : ' tmm-unk') + (dark && b.card ? ' tmm-dk' : '');
      d.textContent = b.card ? (b.card.name || 'Untitled') : '?';
      d.style.left = (r.left + pad) + 'px';
      d.style.top = top + 'px';
      d.style.width = Math.max(r.width - pad * 2, 20) + 'px';
      d.style.height = (bot - top) + 'px';
      items.push({ d: d, key: d.textContent + '|' + Math.round(r.width) + '|' + Math.round((bot - top) / 4) });
      frag.appendChild(d);
    });
    layer.innerHTML = '';
    layer.appendChild(frag);
    items.forEach(function (it) {
      var d = it.d, f = fitCache[it.key];
      if (f == null) {
        f = fMax;
        d.style.fontSize = f + 'px';
        while (f > fMin && (d.scrollHeight > d.clientHeight + 1 || d.scrollWidth > d.clientWidth + 1)) {
          f -= 0.1 * vw; d.style.fontSize = f + 'px';
        }
        fitCache[it.key] = f;
      }
      d.style.fontSize = f + 'px';
      var lines = Math.max(1, Math.floor(d.clientHeight / (f * 1.12)));
      d.style.webkitLineClamp = lines;
    });
  }


  // ---------- pin axis + logged column, swipe the rest sideways ----------
  var PIN_ATTRS = ['data-tmm-row', 'data-tmm-pin', 'data-tmm-col', 'data-tmm-sx', 'data-tmm-hsync', 'data-tmm-hpin'];
  function unpin() {
    PIN_ATTRS.forEach(function (a) {
      D.querySelectorAll('[' + a + ']').forEach(function (e) {
        e.removeAttribute(a);
        ['--tmm-left', '--tmm-roww', 'transform', 'clip-path'].forEach(function (p) { e.style.removeProperty(p); });
      });
    });
    st.pinR = st.pinS = null; st.hs = [];
  }
  function pinLayout() {
    if (!st.tl || st.mode !== 'day' || st.noPin) return;
    var lanes = st.tl.querySelectorAll('[data-tmm-lane]');
    if (!lanes.length) return;
    var top = lanes[0], R = top.parentElement;
    if (!R || R === st.tl) return;
    if (st.pinR === R && R.hasAttribute('data-tmm-row') && st.pinS && st.pinS.isConnected) return;
    unpin();
    var kids = [].slice.call(R.children), idx = kids.indexOf(top);
    if (idx < 0) return;
    var rr = R.getBoundingClientRect(), sc = rr.width / (R.offsetWidth || 1) || 1;
    var info = kids.map(function (k) {
      var p = getComputedStyle(k).position;
      return { k: k, w: k.offsetWidth, x: (k.getBoundingClientRect().left - rr.left) / sc, flow: p !== 'absolute' && p !== 'fixed' && k.offsetWidth > 0 };
    });
    var flowKids = info.filter(function (i) { return i.flow; });
    if (!info[idx].flow || flowKids.some(function (i) { return i.w > R.offsetWidth * 0.9; })) return;
    var laneX = info[idx].x, total = 0, pinned = [], cols = [];
    flowKids.forEach(function (i) {
      if (i.x <= laneX + 1) {
        if (i.w > R.offsetWidth * 0.35) return;
        pinned.push(i); total += i.w;
      } else if (i.w > 100) { cols.push(i); total += Math.max(i.w, 340); }
      else total += i.w;
    });
    if (!cols.length) return;
    pinned.forEach(function (i) { i.k.setAttribute('data-tmm-pin', ''); i.k.style.setProperty('--tmm-left', i.x + 'px'); });
    cols.forEach(function (i) { i.k.setAttribute('data-tmm-col', ''); });
    R.style.setProperty('--tmm-roww', total + 'px');
    R.setAttribute('data-tmm-row', '');
    var S = scroller(top);
    S.setAttribute('data-tmm-sx', '');
    st.pinR = R; st.pinS = S;
    syncHeaderSetup(top);
    setTimeout(function () { checkPin(cols.map(function (i) { return i.k; })); }, 300);
  }
  function syncHeaderSetup(top) {
    var sum = findText(/^Summary$/);
    if (!sum || st.pinS.contains(sum) || !st.tl.contains(sum)) return;
    var lanesTxt = findText(/^Lanes$/);
    var hr = climb(sum, [st.pinS, lanesTxt]);
    if (hr && hr !== st.tl) hr.setAttribute('data-tmm-hsync', '');
  }
  function syncHeader() {}
  function checkPin(cols) {
    if (!st.pinS) return;
    var sr = st.pinS.getBoundingClientRect(), bad = false, checked = 0;
    cols.forEach(function (c) {
      if (checked > 3) return;
      var w = D.createTreeWalker(c, NodeFilter.SHOW_TEXT), n;
      while ((n = w.nextNode()) && checked <= 3) {
        if (!n.nodeValue.trim()) continue;
        var r = n.parentElement.getBoundingClientRect();
        var cx = r.left + Math.min(r.width, 20) / 2, cy = r.top + r.height / 2;
        if (r.width < 2 || cx < sr.left || cx > sr.right || cy < sr.top || cy > sr.bottom || cx > innerWidth || cy > innerHeight) continue;
        checked++;
        var hit = D.elementFromPoint(cx, cy);
        if (hit && !c.contains(hit) && !n.parentElement.contains(hit)) bad = true;
      }
    });
    var edge = Math.min(innerWidth, sr.right) - 10;
    if (cols.length && cols.every(function (c) { return c.getBoundingClientRect().left >= edge; })) bad = true;
    if (bad) {
      unpin(); st.noPin = true;
      toast('Pinned column turned off: it was covering the other columns on this page.');
    }
  }

  var rafPending = false;
  function schedule() {
    if (rafPending || !st.on) return;
    rafPending = true;
    requestAnimationFrame(function () { rafPending = false; syncHeader(); drawLabels(); });
  }
  function refreshLabels() {
    if (!st.on || st.mode !== 'day' || !st.tl) { st.matches = []; drawLabels(); return; }
    try { matchUp(); widenLane(st.matches); } catch (e) { st.matches = []; }
    drawLabels();
  }
  D.addEventListener('scroll', schedule, true);

  function openSheet(card) {
    if (!st.ts) { toast('No timesheet list in this view'); return; }
    H.classList.add('tmm-drawer'); popScale();
    drawLabels();
    D.querySelectorAll('[data-tmm-hit]').forEach(function (e) { e.removeAttribute('data-tmm-hit'); });
    if (card && card.el.isConnected) {
      card.el.setAttribute('data-tmm-hit', '');
      setTimeout(function () { card.el.scrollIntoView({ block: 'center' }); }, 30);
      setTimeout(function () { card.el.removeAttribute('data-tmm-hit'); }, 4000);
    }
  }

  D.addEventListener('click', function (e) {
    if (!st.on || st.mode !== 'day') return;
    var t = e.target;
    if (!t.closest || t.closest('#tmm-bar,#tmm-fab,#tmm-toast')) return;
    if (H.classList.contains('tmm-drawer')) {
      if (st.ts && !st.ts.contains(t) && st.tl && st.tl.contains(t)) { e.preventDefault(); e.stopPropagation(); H.classList.remove('tmm-drawer'); drawLabels(); }
      return;
    }
  }, true);



  // ---------- sidebar: hide the grab bars between entries ----------
  function hideGrabBars() {
    if (!st.ts) return;
    var tw = st.ts.offsetWidth || 1;
    st.ts.querySelectorAll('div,span').forEach(function (e) {
      if (e.hasAttribute('data-tmm-grab') || e.children.length || (e.textContent || '').trim()) return;
      var w = e.offsetWidth, h = e.offsetHeight;
      if (h < 2 || h > 12 || w < tw * 0.12 || w > tw * 0.6) return;
      var cs = getComputedStyle(e), p = rgb(cs.backgroundColor);
      if (!p || sat(p) || parseFloat(cs.borderRadius) < 1) return;
      e.setAttribute('data-tmm-grab', '');
    });
  }

  // ---------- keyboard: only when you tap a field yourself ----------
  var lastTap = { t: 0, el: null };
  D.addEventListener('pointerdown', function (e) { lastTap = { t: Date.now(), el: e.target }; }, true);
  // The tap counts only if it landed on the field itself or in the small control that holds it.
  function related(tap, field) {
    if (!tap || !field) return false;
    if (field.contains(tap) || tap.contains(field)) return true;
    for (var x = field.parentElement, i = 0; x && i < 6 && x.offsetHeight < 160; x = x.parentElement, i++) if (x.contains(tap)) return true;
    return false;
  }
  D.addEventListener('focusin', function (e) {
    var el = e.target;
    if (!st.on || !el || !el.matches || !el.matches('input:not([type=checkbox]):not([type=radio]):not([type=date]),textarea,[contenteditable=""],[contenteditable=true]')) return;
    if (el.id === 'tmm-pick') return;
    var recent = Date.now() - lastTap.t < 1200;
    var ok = recent && (related(lastTap.el, el) || el.closest('[data-tmm-pop]') || (lastTap.el && lastTap.el.closest && lastTap.el.closest('[data-tmm-pop]')));
    if (!ok) el.blur();
  }, true);


  // ---------- tap empty timeline space to leave the selected entry ----------
  // The selected entry, only if it is an existing logged entry (not a new one being created).
  function selectedBlock() {
    var del = [].slice.call(st.tl.querySelectorAll('[class*="_deleteButton_"]')).filter(function (b) { return b.getBoundingClientRect().width > 0; })[0];
    if (!del) return null;
    var m = (st.matches || []).filter(function (b) { return b.el.isConnected && (b.el.contains(del) || del.closest('[class*="_adjustContainer_"]') === b.el || (del.parentElement && b.el.contains(del.parentElement))); })[0];
    return { del: del, block: m || null, rect: (m ? m.el : del.parentElement).getBoundingClientRect() };
  }
  function selectedOpen() { return !!selectedBlock(); }
  function isBlank(t) {
    var sc = t; while (sc && sc !== st.tl && !(sc.scrollHeight > sc.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
    var limit = Math.max(st.tl.offsetHeight, sc ? sc.scrollHeight : 0) * 0.5;
    for (var x = t; x && x !== st.tl; x = x.parentElement) {
      if (x.matches && x.matches('button,[role=button],a,input,textarea,select,[class*="_deleteButton_"],[class*="_adjustContainer_"]')) return false;
      var bg = getComputedStyle(x).backgroundColor;
      if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg) && x.offsetHeight < limit) return false;
    }
    return true;
  }
  function visibleButton(re) {
    return [].slice.call(D.querySelectorAll('button,[role=button]')).filter(function (b) {
      return re.test((b.textContent || '').trim()) && !b.disabled && b.getBoundingClientRect().width > 0 && !b.closest('#tmm-bar');
    })[0] || null;
  }
  var blankDown = null;
  D.addEventListener('pointerdown', function (e) { blankDown = { x: e.clientX, y: e.clientY }; }, true);
  D.addEventListener('click', function (e) {
    if (!st.on || st.mode !== 'day' || !st.tl || H.classList.contains('tmm-drawer')) return;
    var t = e.target;
    if (!t || !st.tl.contains(t) || !blankDown) return;
    if (Math.abs(e.clientX - blankDown.x) + Math.abs(e.clientY - blankDown.y) > 8) return;
    var sel = selectedBlock();
    if (!sel || !sel.block || !sel.block.card || !isBlank(t)) return;
    var r = sel.rect, pad = 24;
    if (e.clientX >= r.left - pad && e.clientX <= r.right + pad && e.clientY >= r.top - pad && e.clientY <= r.bottom + pad) return;
    var selEl = sel.block.el;
    // Let Timely close it normally; step in only if unsaved changes keep the same logged entry open.
    setTimeout(function () {
      var now = selectedBlock();
      if (!now || !now.block || now.block.el !== selEl || !now.block.card || st.savePending) return;
      var save = visibleButton(/^save$/i);
      if (save) { save.click(); toast('Saved', 1500); setTimeout(refreshLabels, 400); return; }
      var cancel = visibleButton(/^cancel$/i);
      if (cancel) cancel.click();
    }, 900);
  }, true);

  // ---------- auto-save after resizing or moving an existing entry ----------
  var drag = null;
  function geo() {
    return (st.matches || []).filter(function (b) { return b.el.isConnected; })
      .map(function (b) { return { el: b.el, t: b.el.offsetTop, h: b.el.offsetHeight }; });
  }
  function findSave() {
    var roots = [st.ts, D.body].filter(Boolean);
    for (var i = 0; i < roots.length; i++) {
      var bs = roots[i].querySelectorAll('button,[role=button]');
      for (var j = 0; j < bs.length; j++) {
        var b = bs[j];
        if (/^save$/i.test((b.textContent || '').trim()) && !b.disabled && b.getBoundingClientRect().width > 0 && !b.closest('#tmm-bar')) return b;
      }
    }
    return null;
  }
  var dragGen = 0;
  D.addEventListener('pointerdown', function (e) {
    drag = null; dragGen++;
    if (!st.on || st.mode !== 'day' || !st.tl || !st.tl.contains(e.target) || H.classList.contains('tmm-drawer')) return;
    var y = e.clientY, x = e.clientX, pad = 14;
    var onBlock = (st.matches || []).some(function (b) {
      var r = b.el.getBoundingClientRect();
      return x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
    });
    if (onBlock) drag = { x: x, y: y, before: geo() };
  }, true);
  function formOf(btn) {
    var best = btn.parentElement;
    for (var x = btn.parentElement, i = 0; x && i < 10 && x !== D.body; x = x.parentElement, i++) {
      if (x.querySelector('input') || /\d{1,2}:\d{2}/.test(x.textContent || '')) best = x;
      if (st.ts && x === st.ts) break;
    }
    return best;
  }
  function formText(f) {
    var t = f.textContent || '';
    f.querySelectorAll('input').forEach(function (i) { t += ' ' + (i.value || ''); });
    return t;
  }
  function timeForms(t) {
    var m = t.match(/^(\d{1,2}):(\d{2})$/); if (!m) return [t];
    var h = +m[1], h12 = (h % 12) || 12;
    return [t, h + ':' + m[2], h12 + ':' + m[2], ('0' + h12).slice(-2) + ':' + m[2]];
  }
  function endDrag(e) {
    var d = drag; drag = null;
    if (!d || !st.on) return;
    var pt = e.changedTouches ? e.changedTouches[0] : e;
    if (pt && Math.abs(pt.clientY - d.y) + Math.abs(pt.clientX - d.x) < 8) return;
    var tries = 0, lastKey = null, gen = dragGen;
    st.savePending = true;
    (function check() {
      if (gen !== dragGen) { st.savePending = false; return; }
      tries++;
      var now = geo(), moved = null;
      if (d.before.length === now.length) d.before.forEach(function (g) {
        var n = now.filter(function (m) { return m.el === g.el; })[0];
        if (n && (Math.abs(n.t - g.t) > 1 || Math.abs(n.h - g.h) > 1)) moved = n;
      });
      var save = moved && findSave();
      if (save) {
        var times = texts(moved.el, /^\d{1,2}:\d{2}$/).map(function (t) { return t.textContent.trim(); });
        var ft = formText(formOf(save));
        var inForm = times.length > 0 && times.every(function (t) { return timeForms(t).some(function (v) { return ft.indexOf(v) >= 0; }); });
        var key = times.join('-') + '|' + moved.t + ':' + moved.h;
        if (inForm && key === lastKey) {
          st.savePending = false; save.click(); toast('Saved ' + times.join(' to '), 2000); setTimeout(refreshLabels, 400); return;
        }
        lastKey = inForm ? key : null;
      }
      if (tries < 24) { setTimeout(check, 250); return; }
      st.savePending = false;
      if (moved) toast('Not auto-saved. Tap \u2630 to save when you are done.', 2500);
    })();
  }
  D.addEventListener('pointerup', endDrag, true);
  D.addEventListener('touchend', function (e) { if (drag) endDrag(e); }, true);

  window.addEventListener('resize', function () { if (st.on) { size(); schedule(); } });
  window.addEventListener('orientationchange', function () { if (st.on) setTimeout(function () { lockZoom(true); }, 300); });

  window.__tmm = { toggle: function () { st.on ? off() : on(); } };
  on();
})();
