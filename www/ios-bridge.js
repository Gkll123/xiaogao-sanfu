/* iOS / iPad bridge shim (auto-generated) */
(function () {
  var ua = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIOS) return;
  window.__IOS__ = true;
  window.__IPAD__ = /iPad/.test(ua) || navigator.platform === 'MacIntel';

  /* 1) font +2px on top of the app setting */
  var lastSet = null;
  function wantFs() {
    try { var d = JSON.parse(localStorage.getItem('tm3') || '{}'); var f = (d && d.settings && d.settings.fs) || 15; return Math.min(f + 2, 26); } catch (e) { return 17; }
  }
  function bump() {
    try {
      var st = document.documentElement.style;
      var w = wantFs();
      if (parseInt(st.getPropertyValue('--fs'), 10) !== w) {
        st.setProperty('--fs', w + 'px');
        st.setProperty('--fsq', (w + 1) + 'px');
      }
    } catch (e) {}
  }
  try { new MutationObserver(bump).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] }); } catch (e) {}
  document.addEventListener('DOMContentLoaded', bump);
  setTimeout(bump, 400);
  setTimeout(bump, 1500);

  /* 2) backup slots in localStorage + share sheet export */
  var PRE = '__xgbak__';
  var SLOT = String.fromCharCode(0x5b58, 0x6863);
  function saveSlot(name, text) {
    try { localStorage.setItem(PRE + name, text); return true; } catch (e) { return false; }
  }
  function shareText(name, text) {
    try {
      var f = new File([text], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        navigator.share({ files: [f], title: name }).catch(function () {});
        return true;
      }
    } catch (e) {}
    return false;
  }
  window.AndroidFile = {
    saveText: function (n, t) { if (String(n).indexOf(SLOT) >= 0) return saveSlot(n, t); if (shareText(n, t)) return true; return saveSlot(n, t); },
    saveTextOverwrite: function (n, t) { if (String(n).indexOf(SLOT) >= 0) return saveSlot(n, t); if (shareText(n, t)) return true; return saveSlot(n, t); },
    readText: function (p) { try { return localStorage.getItem(PRE + p); } catch (e) { return null; } },
    listBackups: function () {
      var arr = [];
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (!k || k.indexOf(PRE) !== 0) continue;
          var nm = k.slice(PRE.length);
          var v = localStorage.getItem(k) || '';
          arr.push({ name: nm, path: nm, size: v.length, time: Date.now() });
        }
      } catch (e) {}
      arr.sort(function (a, b) { return b.time - a.time; });
      return JSON.stringify(arr);
    },
    openDir: function () { return false; },
    exists: function (p) { try { return !!localStorage.getItem(PRE + p); } catch (e) { return false; } }
  };

  /* 3) import via Files app picker instead of paste-only */
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    var el = (t && t.closest) ? t.closest('#m-import') : null;
    if (!el) return;
    if (!window.__APP || typeof window.__APP.applyBackup !== 'function') return;
    ev.preventDefault();
    ev.stopPropagation();
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json,application/json,text/plain';
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.onchange = function () {
      var f = inp.files && inp.files[0];
      if (!f) { inp.remove(); return; }
      var r = new FileReader();
      r.onload = function () { try { window.__APP.applyBackup(String(r.result)); } catch (e) {} inp.remove(); };
      r.readAsText(f, 'utf-8');
    };
    inp.click();
  }, true);
})();
