/* ============================================================
 * lan.js —— 局域网刷题记录共享（原生 AndroidLan 桥 + 本地面板）
 * 依赖：window.AndroidLan（由 LanBridge 注入）
 *       window.__APP（app.js 对外接口：S / toast / sheet / applyBackup / save）
 * 模型：每台设备把自己的一份 payload（user/history/log/settings…）推给局域网内
 *       同分组的设备；对方落盘到 /sdcard/lan_share/share.json。
 *       本机可以「拉取并合并」他人记录，走 applyBackup 写回本机。
 * ============================================================ */
(function () {
  'use strict';

  var CFG = '__lan_cfg';
  var B = null;

  function bridge() {
    if (B) return B;
    try { B = window.AndroidLan || null; } catch (e) { B = null; }
    return B;
  }
  function hasNative() { return !!bridge(); }

  function cfg() { try { return JSON.parse(localStorage.getItem(CFG) || '{}') || {}; } catch (e) { return {}; } }
  function setCfg(o) { try { localStorage.setItem(CFG, JSON.stringify(o || {})); } catch (e) {} }

  function app() { try { return window.__APP || null; } catch (e) { return null; } }
  function toast(m) { var A = app(); try { if (A && A.toast) A.toast(m); } catch (e) {} }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '"');
  }
  function $(id) { return document.getElementById(id); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function fmtTime(t) {
    if (!t) return '-';
    var d = new Date(t);
    return (d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  /* ================= 记录组装 / 合并 ================= */
  function payloadOf() {
    var A = app();
    if (!A || !A.S) return null;
    var S = A.S;
    var ans = 0, wr = 0, nt = 0, fv = 0;
    Object.keys(S.user || {}).forEach(function (k) {
      var u = S.user[k] || {};
      ans += Object.keys(u.answers || {}).length;
      wr += Object.keys(u.wrong || {}).length;
      nt += Object.keys(u.notes || {}).length;
      fv += (u.fav || []).length;
    });
    return {
      app: '小高学三副', v: 7, at: new Date().toISOString(),
      subj: S.subj, user: S.user, history: S.history, log: S.log,
      settings: S.settings, lastPractice: S.lastPractice,
      blocked: S.blocked, sets: S.sets,
      stats: { answers: ans, wrong: wr, notes: nt, fav: fv, exams: (S.history || []).length }
    };
  }

  function weightOf(user) {
    var ans = 0, wr = 0;
    Object.keys(user || {}).forEach(function (k) {
      var u = user[k] || {};
      ans += Object.keys(u.answers || {}).length;
      wr += Object.keys(u.wrong || {}).length;
    });
    return ans + wr;
  }

  function hkey(h) {
    try { return JSON.stringify([h && h.k, h && h.i, h && h.at, h && h.score]); }
    catch (e) { return 'r' + Math.random(); }
  }

  /* 把 d 合进 base（同 autobak.js 的语义，答案以并入方为准，history 去重并集） */
  function mergeInto(base, d) {
    if (!base) base = { app: '小高学三副', v: 7, user: {}, history: [], log: {}, settings: {}, blocked: {}, sets: [] };
    if (!d) return base;

    base.user = base.user || {};
    Object.keys(d.user || {}).forEach(function (k) {
      var nu = d.user[k] || {};
      var u = base.user[k] || (base.user[k] = { answers: {}, wrong: {}, fav: [], notes: {} });
      u.answers = Object.assign({}, u.answers || {}, nu.answers || {});
      u.wrong = Object.assign({}, u.wrong || {}, nu.wrong || {});
      u.notes = Object.assign({}, u.notes || {}, nu.notes || {});
      var fav = (u.fav || []).slice();
      (nu.fav || []).forEach(function (id) { if (fav.indexOf(id) < 0) fav.push(id); });
      u.fav = fav;
    });

    var seen = {}, hh = [];
    (base.history || []).forEach(function (h) { var k = hkey(h); if (!seen[k]) { seen[k] = 1; hh.push(h); } });
    (d.history || []).forEach(function (h) { var k = hkey(h); if (!seen[k]) { seen[k] = 1; hh.push(h); } });
    hh.sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
    base.history = hh;

    base.log = base.log || {};
    Object.keys(d.log || {}).forEach(function (k) {
      var v = d.log[k], o = base.log[k];
      if (typeof v === 'number') base.log[k] = Math.max(typeof o === 'number' ? o : 0, v);
      else if (o == null) base.log[k] = v;
    });

    base.settings = Object.assign({}, base.settings || {}, d.settings || {});
    base.blocked = Object.assign({}, base.blocked || {}, d.blocked || {});

    var ss = (base.sets || []).slice(), sn = {};
    ss.forEach(function (x) { if (x && x.name) sn[x.name] = 1; });
    (d.sets || []).forEach(function (x) {
      if (x && Array.isArray(x.items) && !sn[x.name]) { sn[x.name] = 1; ss.push(x); }
    });
    base.sets = ss;

    if (d.subj) base.subj = d.subj;
    if (d.lastPractice && (!base.lastPractice || (d.lastPractice.at || 0) > (base.lastPractice.at || 0)))
      base.lastPractice = d.lastPractice;
    return base;
  }

  /* ================= 面板 ================= */
  var busy = false;

  function openPanel() {
    var A = app();
    if (!A || !A.sheet) { toast('界面未就绪'); return; }
    A.sheet('局域网共享刷题记录', function (card, mask) {
      card.innerHTML = '';
      card.appendChild(renderPanel(mask));
    });
  }

  function renderPanel(mask) {
    var wrap = document.createElement('div');
    wrap.id = 'lan-panel';

    if (!hasNative()) {
      wrap.innerHTML = '<div class="lan-warn">当前 APK 未注入 AndroidLan 原生桥。<br>' +
        '（需使用带局域网功能的安装包）</div>';
      return wrap;
    }

    var info = {};
    try { info = JSON.parse(bridge().info() || '{}'); } catch (e) { info = {}; }
    var c = cfg();

    wrap.innerHTML =
      '<style>' +
      '#lan-panel{font-size:13.5px}' +
      '#lan-panel .lan-box{background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:12px;margin-bottom:11px}' +
      '#lan-panel .lan-h{font-size:12px;color:var(--sub);margin-bottom:7px;letter-spacing:.3px}' +
      '#lan-panel .lan-row{display:flex;align-items:center;gap:9px;margin-bottom:8px}' +
      '#lan-panel .lan-row:last-child{margin-bottom:0}' +
      '#lan-panel .lan-k{flex-shrink:0;width:64px;color:var(--sub);font-size:12.5px}' +
      '#lan-panel input{flex:1;min-width:0;height:38px;background:var(--card);border:1px solid var(--line);' +
      'border-radius:9px;padding:0 11px;color:var(--text);font-size:13.5px}' +
      '#lan-panel .lan-btn{height:42px;border-radius:10px;border:1px solid var(--line);background:var(--card);' +
      'color:var(--text);font-size:13.5px;font-weight:600;padding:0 14px;display:flex;align-items:center;justify-content:center;gap:6px}' +
      '#lan-panel .lan-btn.pri{background:var(--brand);color:var(--bg);border-color:transparent;flex:1}' +
      '#lan-panel .lan-btn.dan{color:var(--bad)}' +
      '#lan-panel .lan-btn:active{opacity:.82}' +
      '#lan-panel .lan-btn[disabled]{opacity:.45}' +
      '#lan-panel .lan-btns{display:flex;gap:9px;margin-top:10px}' +
      '#lan-panel .lan-url{font-family:ui-monospace,monospace;font-size:12.5px;color:var(--brand);word-break:break-all}' +
      '#lan-panel .lan-on{color:var(--ok)}' +
      '#lan-panel .lan-off{color:var(--sub)}' +
      '#lan-panel .lan-list{max-height:34vh;overflow-y:auto;-webkit-overflow-scrolling:touch}' +
      '#lan-panel .lan-item{display:flex;align-items:center;gap:9px;padding:9px 2px;border-bottom:1px solid var(--line)}' +
      '#lan-panel .lan-item:last-child{border-bottom:none}' +
      '#lan-panel .lan-item .nm{flex:1;min-width:0}' +
      '#lan-panel .lan-item .nm b{display:block;font-size:13px;font-weight:600;overflow:hidden;' +
      'text-overflow:ellipsis;white-space:nowrap}' +
      '#lan-panel .lan-item .nm small{display:block;font-size:11px;color:var(--sub);margin-top:1px}' +
      '#lan-panel .lan-item .go{flex-shrink:0;height:30px;padding:0 11px;border-radius:8px;' +
      'background:var(--soft);border:1px solid var(--softline);color:var(--brand);font-size:12px;font-weight:650}' +
      '#lan-panel .lan-empty{color:var(--sub);font-size:12.5px;padding:10px 2px;text-align:center}' +
      '#lan-panel .lan-warn{background:rgba(229,72,77,.12);border:1px solid rgba(229,72,77,.35);' +
      'color:#ff9a9d;border-radius:11px;padding:14px;font-size:13px;line-height:1.7}' +
      '#lan-panel .lan-tip{font-size:11.5px;color:var(--sub);line-height:1.6;margin-top:8px}' +
      '</style>' +

      '<div class="lan-box">' +
      '<div class="lan-h">共享服务</div>' +
      '<div class="lan-row"><span class="lan-k">状态</span><span id="lan-st" class="' +
      (info.running ? 'lan-on' : 'lan-off') + '">' + (info.running ? '● 已开启' : '○ 未开启') + '</span></div>' +
      '<div class="lan-row"><span class="lan-k">地址</span><span class="lan-url" id="lan-url">' +
      (info.running ? ('http://' + esc(info.ip) + ':' + info.port + '/') : '—') + '</span></div>' +
      '<div class="lan-row"><span class="lan-k">设备</span><span id="lan-me" style="flex:1;min-width:0">' +
      esc(info.name || '') + ' <small style="color:var(--sub)">' + esc(info.devId || '') + '</small></span></div>' +
      '<div class="lan-row"><span class="lan-k">分组</span><input id="lan-group" value="' + esc(info.group || 'default') + '" placeholder="同组才能互相看见"></div>' +
      '<div class="lan-row"><span class="lan-k">设备名</span><input id="lan-name" value="' + esc(info.name || '') + '" placeholder="给这台机起个名"></div>' +
      '<div class="lan-btns">' +
      '<button class="lan-btn pri" id="lan-toggle">' + (info.running ? '停止共享' : '开启共享') + '</button>' +
      '</div>' +
      '<div class="lan-tip">同一 Wi-Fi 下、同一分组的设备可互相看见。开启后其它设备用浏览器打开上面地址即可查看本机记录。</div>' +
      '</div>' +

      '<div class="lan-box">' +
      '<div class="lan-h">发现设备</div>' +
      '<div class="lan-list" id="lan-peers"><div class="lan-empty">还没扫描</div></div>' +
      '<div class="lan-row" style="margin-top:9px">' +
      '<input id="lan-ip" placeholder="192.168.1.20" style="flex:2">' +
      '<input id="lan-port" placeholder="38080" style="flex:1;max-width:88px">' +
      '<button class="lan-btn" id="lan-add" style="height:38px;padding:0 11px">加</button>' +
      '</div>' +
      '<div class="lan-btns">' +
      '<button class="lan-btn" id="lan-scan" style="flex:1">扫描局域网</button>' +
      '<button class="lan-btn dan" id="lan-clearpeer" style="padding:0 12px">清空</button>' +
      '</div>' +
      '</div>' +

      '<div class="lan-box">' +
      '<div class="lan-h">同步</div>' +
      '<div class="lan-btns" style="margin-top:0">' +
      '<button class="lan-btn pri" id="lan-push">推送我的记录</button>' +
      '<button class="lan-btn pri" id="lan-pull">拉取并合并</button>' +
      '</div>' +
      '<div class="lan-tip">推送=把我的答题/错题/考试记录发给同组设备；拉取=把别人的记录并进本机（同题取并集，不覆盖更全的进度）。</div>' +
      '</div>' +

      '<div class="lan-box">' +
      '<div class="lan-h">已收录记录 <span id="lan-cnt" style="color:var(--sub)"></span></div>' +
      '<div class="lan-list" id="lan-entries"><div class="lan-empty">—</div></div>' +
      '</div>';

    setTimeout(function () { bindPanel(wrap, mask); refreshEntries(wrap, mask); }, 0);
    return wrap;
  }

  function bindPanel(wrap, mask) {
    var g = function (id) { return wrap.querySelector('#' + id); };

    var tg = g('lan-toggle');
    if (tg) tg.onclick = function () {
      if (busy) return;
      var info = {};
      try { info = JSON.parse(bridge().info() || '{}'); } catch (e) {}
      busy = true; tg.disabled = true;
      setTimeout(function () {
        try {
          if (info.running) { bridge().stop(); toast('已停止共享'); }
          else {
            var r = JSON.parse(bridge().start() || '{}');
            if (r.ok) toast('已开启：http://' + r.ip + ':' + r.port + '/');
            else toast('开启失败：' + (r.error || '未知'));
          }
        } catch (e) { toast('操作异常：' + e.message); }
        busy = false;
        if (mask && mask.remove) mask.remove();
        openPanel();
      }, 30);
    };

    var grp = g('lan-group'), nm = g('lan-name');
    function saveMeta() {
      try {
        if (grp && grp.value.trim()) bridge().setGroup(grp.value.trim());
        if (nm && nm.value.trim()) bridge().setDevName(nm.value.trim());
      } catch (e) {}
    }
    if (grp) grp.onchange = function () { saveMeta(); toast('分组：' + grp.value.trim()); };
    if (nm) nm.onchange = function () { saveMeta(); toast('设备名已改'); };

    var sc = g('lan-scan');
    if (sc) sc.onclick = function () {
      if (busy) return;
      busy = true; sc.disabled = true; sc.textContent = '扫描中…';
      setTimeout(function () {
        var arr = [];
        try { arr = JSON.parse(bridge().scan(1800) || '[]'); } catch (e) {}
        busy = false; sc.disabled = false; sc.textContent = '扫描局域网';
        renderPeers(wrap, mask, arr);
        if (!arr.length) toast('没发现设备（同组+同 Wi-Fi 才行）');
        else toast('发现 ' + arr.length + ' 台');
      }, 30);
    };

    var cl = g('lan-clearpeer');
    if (cl) cl.onclick = function () {
      try { bridge().dropPeers(); } catch (e) {}
      renderPeers(wrap, mask, []);
    };

    var ad = g('lan-add');
    if (ad) ad.onclick = function () {
      var ip = (g('lan-ip').value || '').trim();
      var pt = parseInt((g('lan-port').value || '38080').trim(), 10);
      if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) { toast('IP 格式不对'); return; }
      if (!(pt > 0 && pt < 65536)) pt = 38080;
      try { bridge().addPeer(ip, pt, ip); } catch (e) {}
      toast('已加入：' + ip + ':' + pt);
      node_scanRefresh(wrap, mask);
    };

    var pu = g('lan-push');
    if (pu) pu.onclick = function () {
      if (busy) return;
      var p = payloadOf();
      if (!p) { toast('本体数据未就绪'); return; }
      if (weightOf(p.user) === 0) { toast('本机还没有答题记录'); }
      busy = true; pu.disabled = true;
      setTimeout(function () {
        var r = {};
        try { r = JSON.parse(bridge().publish(JSON.stringify(p)) || '{}'); } catch (e) { r = { ok: false, error: e.message }; }
        busy = false; pu.disabled = false;
        if (r.ok) toast('已推送：成功 ' + (r.sent || 0) + ' 台 / 失败 ' + (r.failed || 0) + ' / 回流 ' + (r.merged || 0));
        else toast('推送失败：' + (r.error || '未知'));
        refreshEntries(wrap, mask);
      }, 30);
    };

    var pl = g('lan-pull');
    if (pl) pl.onclick = function () {
      if (busy) return;
      busy = true; pl.disabled = true;
      setTimeout(function () {
        var r = {};
        try { r = JSON.parse(bridge().collect() || '{}'); } catch (e) { r = { ok: false, error: e.message }; }
        busy = false; pl.disabled = false;
        if (r.ok) toast('已拉取：新 ' + (r.got || 0) + ' 份 / 失败 ' + (r.failed || 0));
        else toast('拉取失败：' + (r.error || '未知'));
        refreshEntries(wrap, mask);
      }, 30);
    };
  }

  function node_scanRefresh(wrap, mask) {
    var arr = [];
    try { arr = JSON.parse(bridge().peers() || '[]'); } catch (e) {}
    renderPeers(wrap, mask, arr);
  }

  function renderPeers(wrap, mask, arr) {
    var box = wrap.querySelector('#lan-peers');
    if (!box) return;
    if (!arr || !arr.length) { box.innerHTML = '<div class="lan-empty">未发现设备</div>'; return; }
    box.innerHTML = '';
    arr.forEach(function (p) {
      var row = document.createElement('div');
      row.className = 'lan-item';
      row.innerHTML = '<div class="nm"><b>' + esc(p.name || p.ip) + '</b><small>' +
        esc(p.ip) + ':' + p.port + '</small></div>' +
        '<button class="go">拉取</button>';
      row.querySelector('.go').onclick = function () { pullOne(p, mask); };
      box.appendChild(row);
    });
  }

  /* 只从一台设备拉 */
  function pullOne(peer, mask) {
    if (busy) return;
    busy = true;
    toast('正在从 ' + (peer.name || peer.ip) + ' 拉取…');
    setTimeout(function () {
      try {
        var r = JSON.parse(bridge().collect() || '{}');
        if (r.ok) {
          var es = r.entries || [];
          var mine = 0, other = 0;
          es.forEach(function (e) {
            var id = e && e.devId;
            if (!id) return;
            if (id === bridge().devId()) mine++; else other++;
          });
          toast('拉取完成：收录 ' + other + ' 台 / 新 ' + (r.got || 0) + ' 份');
        } else toast('拉取失败：' + (r.error || '未知'));
      } catch (e) { toast('拉取异常：' + e.message); }
      busy = false;
      var wrap = document.getElementById('lan-panel');
      if (wrap) refreshEntries(wrap, mask);
    }, 30);
  }

  function refreshEntries(wrap, mask) {
    var box = wrap.querySelector('#lan-entries');
    var cnt = wrap.querySelector('#lan-cnt');
    if (!box) return;
    var arr = [];
    try { arr = JSON.parse(bridge().entries() || '[]'); } catch (e) {}
    var myId = '';
    try { myId = bridge().devId(); } catch (e) {}

    if (cnt) cnt.textContent = arr.length ? ('共 ' + arr.length + ' 台') : '';
    if (!arr.length) { box.innerHTML = '<div class="lan-empty">还没有记录</div>'; return; }

    box.innerHTML = '';
    arr.forEach(function (e) {
      var pay = e.payload || {};
      var st = pay.stats || {};
      var ansN = st.answers;
      if (typeof ansN !== 'number') {
        ansN = 0;
        Object.keys(pay.user || {}).forEach(function (k) {
          ansN += Object.keys((pay.user[k] || {}).answers || {}).length;
        });
      }
      var isMe = e.devId === myId;
      var row = document.createElement('div');
      row.className = 'lan-item';
      row.innerHTML = '<div class="nm"><b>' + esc(e.name || '设备') +
        (isMe ? ' <span style="color:var(--brand);font-size:11px">本机</span>' : '') +
        '</b><small>' + fmtTime(e.at) + ' · ' + ansN + ' 题</small></div>' +
        (isMe ? '' : '<button class="go">合并</button>');
      if (!isMe) {
        row.querySelector('.go').onclick = function () { mergeOne(e, mask); };
      }
      box.appendChild(row);
    });
  }

  function mergeOne(entry, mask) {
    var A = app();
    if (!A || !A.applyBackup) { toast('本体接口缺失'); return; }
    var pay = entry.payload;
    if (!pay || !pay.user) { toast('这份记录不完整'); return; }

    var local = payloadOf();
    if (!local) { toast('本机数据未就绪'); return; }

    // 以本机为底，把对方并进来
    var merged = mergeInto(JSON.parse(JSON.stringify(local)), pay);
    try {
      A.applyBackup(JSON.stringify(merged));
      toast('已合并：' + (entry.name || '设备') + ' 的记录');
      if (mask && mask.remove) mask.remove();
    } catch (e) {
      toast('合并失败：' + e.message);
    }
  }

  /* ================= 入口绑定 ================= */
  function bindEntry() {
    var btn = document.getElementById('m-lan');
    if (btn) btn.onclick = openPanel;
    var badge = document.getElementById('lan-badge');
    if (badge) {
      try {
        if (bridge()) {
          var info = JSON.parse(bridge().info() || '{}');
          badge.textContent = info.running ? ('● ' + info.port) : '›';
          badge.style.color = info.running ? 'var(--ok)' : '';
        }
      } catch (e) {}
    }
  }

  function boot() {
    // 等 __APP 就绪再绑
    var tries = 0;
    (function wait() {
      if (window.__APP) { bindEntry(); return; }
      if (++tries > 200) { bindEntry(); return; }
      setTimeout(wait, 50);
    })();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.__LAN = {
    open: openPanel,
    payload: payloadOf,
    merge: mergeInto,
    available: hasNative
  };
})();