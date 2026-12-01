// ==UserScript==
// @name         Timely Mobile
// @namespace    iad.timely.mobile
// @version      4.0.1
// @description  Loader for Timely Mobile. Downloads the latest features from GitHub and updates inside Timely.
// @match        https://app.timelyapp.com/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addElement
// @connect      raw.githubusercontent.com
// @connect      api.github.com
// @updateURL    https://raw.githubusercontent.com/iadpools/timely-mobile/main/timely-mobile.user.js
// @downloadURL  https://raw.githubusercontent.com/iadpools/timely-mobile/main/timely-mobile.user.js
// ==/UserScript==
(function () {
  var CORE_URL = 'https://raw.githubusercontent.com/iadpools/timely-mobile/main/timely-mobile.core.js';
  var CORE_AT = 'https://raw.githubusercontent.com/iadpools/timely-mobile/{sha}/timely-mobile.core.js';
  var API_URL = 'https://api.github.com/repos/iadpools/timely-mobile/commits/main';

  // Force the desktop layout width so Timely shows the timeline, not its phone list.
  function vp() {
    var m = document.querySelector('meta[name=viewport]');
    if (!m) { if (!document.head) return; m = document.createElement('meta'); m.name = 'viewport'; document.head.appendChild(m); }
    if (!/^width=1280/.test(m.content || '')) m.content = 'width=1280';
  }
  var mo = new MutationObserver(vp); mo.observe(document, { childList: true, subtree: true });
  setTimeout(function () { mo.disconnect(); }, 20000);
  vp();

  function verOf(t) { var m = (t || '').match(/TMM-VERSION\s+([\d.]+)/); return m ? m[1] : null; }
  // Ask GitHub for the newest commit first, then download that exact copy, so a cached old file is never served.
  function gmGet(url, headers, onProgress) {
    return new Promise(function (ok, bad) {
      GM_xmlhttpRequest({
        method: 'GET', url: url, headers: headers || {}, nocache: true, timeout: 20000,
        onprogress: function (e) { if (onProgress && e.total) onProgress(e.loaded / e.total); },
        onload: function (r) { if (r.status === 200) ok(r.responseText); else bad(new Error('HTTP ' + r.status)); },
        onerror: bad, ontimeout: bad
      });
    });
  }
  function latestUrl() {
    return gmGet(API_URL + '?t=' + Date.now(), { Accept: 'application/vnd.github.sha' })
      .then(function (sha) { sha = (sha || '').trim(); return /^[0-9a-f]{40}$/.test(sha) ? CORE_AT.replace('{sha}', sha) : CORE_URL + '?t=' + Date.now(); })
      .catch(function () { return CORE_URL + '?t=' + Date.now(); });
  }
  function download(onProgress) {
    return latestUrl().then(function (url) { return gmGet(url, null, onProgress); }).then(function (t) {
      var v = verOf(t);
      if (!v) throw new Error('Bad download');
      return { code: t, ver: v };
    });
  }

  function run(code) {
    try { if (typeof GM_addElement === 'function') GM_addElement(document.head || document.documentElement, 'script', { textContent: code }); } catch (e) {}
    setTimeout(function () {
      if (!document.getElementById('tmm-css')) { try { (new Function(code))(); } catch (e) { panel('Timely Mobile could not start: ' + e.message, null, 8000); } }
    }, 1200);
  }

  // ---------- small status panel with progress bar ----------
  var pnl;
  function panel(msg, progress, hideAfter, onTap) {
    if (!pnl) {
      pnl = document.createElement('div');
      pnl.id = 'tmm-upd-panel';
      pnl.style.cssText = 'position:fixed;left:6vmin;right:6vmin;top:6vmin;z-index:2147483647;padding:4vmin;border-radius:3vmin;background:#1f2329;color:#fff;font:600 4vmin/1.3 system-ui,sans-serif;box-shadow:0 1vmin 5vmin rgba(0,0,0,.6);text-align:center';
      pnl.innerHTML = '<div class="m"></div><div class="t" style="height:1.6vmin;margin-top:3vmin;border-radius:1vmin;background:#3a404a;overflow:hidden"><div class="b" style="height:100%;width:0;background:#2e7d5b;transition:width .3s"></div></div>';
      document.body.appendChild(pnl);
    }
    pnl.style.display = 'block';
    pnl.querySelector('.m').textContent = msg;
    var track = pnl.querySelector('.t'), bar = pnl.querySelector('.b');
    track.style.display = progress == null ? 'none' : 'block';
    if (progress != null) bar.style.width = Math.round(progress * 100) + '%';
    pnl.onclick = onTap || null;
    pnl.style.cursor = onTap ? 'pointer' : '';
    clearTimeout(pnl._h);
    if (hideAfter) pnl._h = setTimeout(function () { pnl.style.display = 'none'; }, hideAfter);
  }

  function saveAndReload(d) {
    GM_setValue('core', d.code); GM_setValue('coreVer', d.ver); GM_setValue('justUpdated', d.ver);
    panel('Updated to ' + d.ver + '. Reloading...', 1);
    setTimeout(function () { location.reload(); }, 900);
  }

  function manualCheck() {
    var cur = GM_getValue('coreVer', '');
    panel('Checking for updates...', 0.15);
    var t0 = Date.now();
    download(function (p) { panel('Downloading update...', Math.max(0.15, p)); }).then(function (d) {
      setTimeout(function () {
        if (d.ver === cur) { panel('You have the latest version (' + cur + ').', 1, 2500); return; }
        saveAndReload(d);
      }, Math.max(0, 600 - (Date.now() - t0)));
    }).catch(function () { panel('Could not reach GitHub. Try again in a minute.', null, 4000); });
  }

  function backgroundCheck() {
    var cur = GM_getValue('coreVer', '');
    download().then(function (d) {
      if (d.ver === cur) return;
      GM_setValue('core', d.code); GM_setValue('coreVer', d.ver);
      panel('Timely Mobile ' + d.ver + ' downloaded. Tap to apply.', null, 15000, function () { GM_setValue('justUpdated', d.ver); location.reload(); });
    }).catch(function () {});
  }

  function start() {
    document.addEventListener('tmm-update-request', manualCheck);
    var code = GM_getValue('core', '');
    var done = GM_getValue('justUpdated', '');
    if (done) { GM_setValue('justUpdated', ''); setTimeout(function () { panel('Timely Mobile updated to ' + done + '.', 1, 3000); }, 800); }
    if (code) { run(code); setTimeout(backgroundCheck, 5000); }
    else {
      panel('Setting up Timely Mobile...', 0.15);
      download(function (p) { panel('Setting up Timely Mobile...', Math.max(0.15, p)); }).then(function (d) {
        GM_setValue('core', d.code); GM_setValue('coreVer', d.ver);
        panel('Timely Mobile ' + d.ver + ' is ready.', 1, 2500);
        run(d.code);
      }).catch(function () { panel('Could not download Timely Mobile. Check your connection and reload.', null, 8000); });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
