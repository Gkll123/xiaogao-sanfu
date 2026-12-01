/* ============================================================
 * patch.js —— 三项改进独立补丁（与 app.js 的 bindAll 完全隔离）
 * 1) 删除首页重复的「题库分类」卡
 * 2) 做题图片点开 + 缩放/拖动/双击复位
 * 3) 答题记录 + 实时正确率
 * 只依赖 window.__APP 对外接口；即便 app.js 某处抛错也能工作。
 * ============================================================ */
(function () {
  'use strict';

  // 等 __APP 就绪
  function withApp(fn, tries) {
    if (window.__APP) return fn(window.__APP);
    if ((tries || 0) > 200) return;
    setTimeout(function () { withApp(fn, (tries || 0) + 1); }, 50);
  }

  withApp(function (A) {
    var $ = function (id) { return document.getElementById(id); };
    var S = A.S, esc = A.esc, plain = A.plain, sheet = A.sheet;
    var subjName = A.subjName, userOf = A.userOf, save = A.save;

    /* ---------- 1) 删除重复的题库分类卡 ---------- */
    function killDupCard() {
      var home = $('xt-home');
      if (home) { home.style.display = 'none'; home.replaceChildren(); }
      document.querySelectorAll('#home-main .xt-card').forEach(function (c) {
        if ((c.textContent || '').indexOf('题库分类') >= 0) c.style.display = 'none';
      });
    }
    killDupCard();
    // xt.js 会在切科目/回首页时重建，用定时器兜底
    setInterval(killDupCard, 700);

    /* ---------- 2) 图片查看器 ---------- */
    function ensureLightbox() {
      var box = $('lightbox');
      if (!box) {
        box = document.createElement('div');
        box.id = 'lightbox';
        document.body.appendChild(box);
      }
      // 若底包残留旧结构（lightbox-img 等），整体清空重建
      var hasStage = $('lb-stage');
      if (box && !hasStage) {
        box.replaceChildren();
        box.setAttribute('style', '');
      }
      if (!$('__lb_style')) {
        var st = document.createElement('style');
        st.id = '__lb_style';
        st.textContent =
          '#lightbox{position:fixed;inset:0;background:rgba(6,10,16,.975);z-index:3000;display:none;flex-direction:column;align-items:stretch;justify-content:flex-start;touch-action:none;overscroll-behavior:contain}' +
          '#lightbox.on{display:flex}' +
          '#lightbox #lb-stage{position:relative;flex:1;overflow:hidden;display:flex;align-items:center;justify-content:center;touch-action:none;width:100%}' +
          '#lightbox #lb-img{max-width:100%!important;max-height:100%!important;width:auto;height:auto;object-fit:contain;border-radius:6px;transform-origin:center center;will-change:transform;user-select:none;-webkit-user-select:none;-webkit-user-drag:none;touch-action:none}' +
          '#lightbox #lb-bar{flex-shrink:0;height:56px;display:flex;align-items:center;gap:8px;padding:0 10px calc(2px + env(safe-area-inset-bottom));background:rgba(255,255,255,.07);border-top:1px solid rgba(255,255,255,.12);width:100%}' +
          '#lb-tip{flex:1;min-width:0;font-size:11px;line-height:1.3;color:rgba(255,255,255,.6);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
          '#lb-bar button{height:36px;min-width:46px;padding:0 11px;border-radius:9px;background:rgba(255,255,255,.15);color:#fff;font-size:13px;font-weight:650;flex-shrink:0}' +
          '#lb-bar button:active{background:rgba(255,255,255,.35)}' +
          '#lb-close{background:rgba(229,72,77,.92)!important}' +
          '#lb-pct{flex-shrink:0;width:46px;text-align:center;font-size:12px;color:#fff;font-variant-numeric:tabular-nums}' +
          '.pstat-rec{flex-shrink:0;margin-left:6px;height:22px;padding:0 9px;border-radius:7px;background:var(--soft);border:1px solid var(--softline);color:var(--brand);font-size:11px;font-weight:650}' +
          '.rec-sum{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-bottom:12px}' +
          '.rec-sum div{background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:8px 2px;text-align:center}' +
          '.rec-sum b{display:block;font-size:16px;font-weight:750;font-variant-numeric:tabular-nums}' +
          '.rec-sum span{display:block;font-size:10.5px;color:var(--sub);margin-top:1px}' +
          '.rec-list{max-height:52vh;overflow-y:auto;-webkit-overflow-scrolling:touch}' +
          '.rec-item{display:flex;align-items:center;gap:9px;width:100%;text-align:left;padding:9px 8px;border-bottom:1px solid var(--line);background:none}' +
          '.rec-item.cur{background:var(--soft);border-radius:9px}' +
          '.rec-item .no{flex-shrink:0;width:26px;height:26px;border-radius:8px;background:var(--bg);border:1px solid var(--line);display:flex;align-items:center;justify-content:center;font-size:11.5px;font-weight:700}' +
          '.rec-item .tx{flex:1;min-width:0}' +
          '.rec-item .tx b{display:block;font-size:12.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
          '.rec-item .tx small{display:block;font-size:11px;color:var(--sub);margin-top:1px}' +
          '.rec-item .st{flex-shrink:0;font-style:normal;font-size:11.5px;font-weight:700;padding:2px 7px;border-radius:7px}' +
          '.rec-item .st.ok{color:var(--ok);background:var(--okbg)}' +
          '.rec-item .st.bad{color:var(--bad);background:var(--badbg)}' +
          '.rec-item .st.blank{color:var(--sub);background:var(--bg)}';
        document.head.appendChild(st);
      }
      if (!$('lb-stage')) {
        var stage = document.createElement('div');
        stage.id = 'lb-stage';
        var im = document.createElement('img');
        im.id = 'lb-img'; im.alt = '';
        stage.appendChild(im);
        box.appendChild(stage);
      }
      if (!$('lb-bar')) {
        var bar = document.createElement('div');
        bar.id = 'lb-bar';
        bar.innerHTML =
          '<span id="lb-tip">双指缩放 · 拖动 · 双击复位</span>' +
          '<button id="lb-out">−</button><span id="lb-pct">100%</span>' +
          '<button id="lb-in">＋</button><button id="lb-reset">复位</button>' +
          '<button id="lb-close">关闭</button>';
        box.appendChild(bar);
      }
      return box;
    }
    ensureLightbox();

    var box = $('lightbox'), img = $('lb-img'), stage = $('lb-stage'), pct = $('lb-pct');
    var scale = 1, tx = 0, ty = 0;
    var dragging = false, sx = 0, sy = 0, bx = 0, by = 0;
    var pinch0 = 0, scale0 = 1, lastTap = 0;

    function apply() {
      scale = Math.max(0.5, Math.min(8, scale));
      img.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
      if (pct) pct.textContent = Math.round(scale * 100) + '%';
    }
    function clampPan() {
      var r = stage.getBoundingClientRect();
      var baseW = img.clientWidth || r.width, baseH = img.clientHeight || r.height;
      var dw = baseW * scale, dh = baseH * scale;
      var mx = Math.max(0, (dw - r.width) / 2 + 24), my = Math.max(0, (dh - r.height) / 2 + 24);
      tx = Math.max(-mx, Math.min(mx, tx));
      ty = Math.max(-my, Math.min(my, ty));
    }
    function resetView() { scale = 1; tx = 0; ty = 0; apply(); }
    function closeView() { box.classList.remove('on'); img.removeAttribute('src'); resetView(); }
    function dist(a, b) { return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); }

    img.addEventListener('touchstart', function (e) {
      if (e.touches.length === 1) {
        dragging = true; sx = e.touches[0].clientX; sy = e.touches[0].clientY; bx = tx; by = ty;
      } else if (e.touches.length === 2) {
        dragging = false; pinch0 = dist(e.touches[0], e.touches[1]); scale0 = scale;
      }
    }, { passive: false });
    img.addEventListener('touchmove', function (e) {
      e.preventDefault();
      if (e.touches.length === 1 && dragging) {
        tx = bx + (e.touches[0].clientX - sx);
        ty = by + (e.touches[0].clientY - sy);
        clampPan(); apply();
      } else if (e.touches.length === 2) {
        var d = dist(e.touches[0], e.touches[1]);
        if (pinch0 > 0) scale = scale0 * d / pinch0;
        clampPan(); apply();
      }
    }, { passive: false });
    ['touchend', 'touchcancel'].forEach(function (ev) {
      img.addEventListener(ev, function () { dragging = false; pinch0 = 0; });
    });
    stage.addEventListener('click', function (e) {
      if (e.target === img) {
        var now = Date.now();
        if (now - lastTap < 320) { resetView(); lastTap = 0; }
        else lastTap = now;
      } else if (e.target === stage) closeView();
    });

    function bind(id, fn) {
      var el = $(id);
      if (el) el.onclick = function (e) { e.stopPropagation(); fn(); };
    }
    bind('lb-out', function () { scale /= 1.35; clampPan(); apply(); });
    bind('lb-in', function () { scale *= 1.35; clampPan(); apply(); });
    bind('lb-reset', resetView);
    bind('lb-close', closeView);
    box.addEventListener('click', function (e) { if (e.target === box) closeView(); });

    // 全局图片点击 → 打开查看器（捕获阶段，防止被业务代码拦截）
    document.addEventListener('click', function (e) {
      var el = e.target;
      var im = (el && el.closest) ? el.closest('img') : null;
      if (!im || im.id === 'lb-img') return;
      if (im.closest && im.closest('#lightbox')) return;
      if (!im.getAttribute('src')) return;
      // 捕获阶段拦截：点图就是看图，不让父级按钮（选项等）误触发答题
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      e.stopPropagation();
      resetView();
      img.src = im.src;
      box.classList.add('on');
    }, true);

    /* ---------- 3) 答题记录 + 实时正确率 ---------- */
    function statsOf() {
      var out = { right: 0, wrong: 0, blank: 0, total: 0 };
      var p = S.practice;
      if (!p || !p.items) return out;
      out.total = p.items.length;
      p.items.forEach(function (it) {
        var u = userOf(it.k);
        var a = u.answers && u.answers[it.q.i];
        if (!a || !a.p) out.blank++;
        else if (a.ok) out.right++;
        else out.wrong++;
      });
      return out;
    }

    // 正确率：监听 p-right 文本变化，自动补上「正确率 X%」
    function ensureRecordBtn() {
      var b = $('p-record');
      if (!b) {
        var pr = $('p-right');
        b = document.createElement('button');
        b.className = 'pstat-rec'; b.id = 'p-record'; b.textContent = '记录';
        if (pr && pr.parentNode) pr.parentNode.appendChild(b);
      }
      return b;
    }
    function installAcc() {
      var pr = $('p-right');
      if (!pr || pr.__accHooked) return;
      pr.__accHooked = true;
      var obs = new MutationObserver(function () {
        var t = pr.textContent || '';
        if (t.indexOf('正确率') >= 0) return;         // 已加过，避免自触发死循环
        var m = t.match(/答对\s*(\d+)\s*·\s*答错\s*(\d+)/);
        if (!m) return;
        var r = +m[1], w = +m[2], d = r + w;
        var acc = d ? Math.round(r / d * 100) : 0;
        pr.textContent = '答对 ' + r + ' · 答错 ' + w + ' · 正确率 ' + acc + '%';
      });
      obs.observe(pr, { childList: true, characterData: true, subtree: true });
      // 立刻刷新一次
      var t = pr.textContent || '';
      var m = t.match(/答对\s*(\d+)\s*·\s*答错\s*(\d+)/);
      if (m && t.indexOf('正确率') < 0) {
        var r = +m[1], w = +m[2], d = r + w;
        pr.textContent = '答对 ' + r + ' · 答错 ' + w + ' · 正确率 ' + (d ? Math.round(r / d * 100) : 0) + '%';
      }
    }
    installAcc();
    setInterval(installAcc, 500);   // 兜底

    var recBtn = ensureRecordBtn();
    recBtn.onclick = function () {
      var p = S.practice;
      if (!p || !p.items) { A.toast('先进入答题模式再看记录'); return; }
      var st = statsOf();
      sheet('答题记录 · ' + (subjName ? subjName(p.key) : p.key), function (card, mask) {
        var sum = document.createElement('div');
        sum.className = 'rec-sum';
        var acc = (st.right + st.wrong) ? Math.round(st.right / (st.right + st.wrong) * 100) : 0;
        sum.innerHTML =
          '<div><b>' + st.total + '</b><span>本轮题数</span></div>' +
          '<div><b style="color:var(--ok)">' + st.right + '</b><span>答对</span></div>' +
          '<div><b style="color:var(--bad)">' + st.wrong + '</b><span>答错</span></div>' +
          '<div><b>' + st.blank + '</b><span>未答</span></div>' +
          '<div><b>' + acc + '%</b><span>正确率</span></div>';
        card.appendChild(sum);
        var list = document.createElement('div');
        list.className = 'rec-list';
        p.items.forEach(function (it, idx) {
          var u = userOf(it.k);
          var a = u.answers && u.answers[it.q.i];
          var ans = a && a.p;
          var stem = (plain ? plain(it.q.q || '') : (it.q.q || '')).trim().slice(0, 26) ||
                     ('第 ' + (it.q.n || idx + 1) + ' 题');
          var stTxt = ans ? (a.ok ? '✔ 正确' : '✘ 答错') : '— 未答';
          var stCls = ans ? (a.ok ? 'ok' : 'bad') : 'blank';
          var tm = a && a.t ? new Date(a.t).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : '';
          var sub = ans ? ('你选 ' + esc(ans) + ' · 正确 ' + esc(it.q.a || '')) : '尚未作答';
          var b = document.createElement('button');
          b.className = 'rec-item' + (idx === p.index ? ' cur' : '');
          b.innerHTML =
            '<span class="no">' + (idx + 1) + '</span>' +
            '<span class="tx"><b>' + esc(stem) + '</b><small>' + sub + (tm ? (' · ' + tm) : '') + '</small></span>' +
            '<em class="st ' + stCls + '">' + stTxt + '</em>';
          b.onclick = function () {
            mask.remove(); p.index = idx; save(); A.renderPractice(); window.scrollTo(0, 0);
          };
          list.appendChild(b);
        });
        card.appendChild(list);
      });
    };
    setInterval(function () { var b = $('p-record'); if (b && b.onclick !== recBtn.onclick) b.onclick = recBtn.onclick; }, 500);

    /* ---------- 4) 教材目录：每节加「重做本节」按钮 ---------- */
    function chapterRedo() {
      var key = S.subj;
      var dirs = A.catalogOf ? (A.catalogOf(key) || []) : [];
      var list = A.book ? (A.book(key) || []) : [];
      var chs = document.querySelectorAll('#ov-catalog .cat-ch');
      chs.forEach(function (ch, i) {
        var cb = ch.querySelector('.cat-ch-b');
        if (!cb || cb.querySelector('[data-chredo]')) return;
        // 按章节标题匹配，避免目录里有的节被跳过导致索引错位
        var titleEl = ch.querySelector('.cat-ch-h b');
        var title = titleEl ? titleEl.textContent : '';
        var d = null;
        for (var di = 0; di < dirs.length; di++) {
          if (dirs[di].title === title) { d = dirs[di]; break; }
        }
        if (!d) return;
        var ids = [];
        (d.sections || []).forEach(function (s) {
          for (var n = s.from; n <= s.to; n++) {
            var q = list[n - 1];
            if (q) ids.push(q.i);
          }
        });
        var b = document.createElement('button');
        b.className = 'cat-sec';
        b.setAttribute('data-chredo', '1');
        b.style.color = 'var(--bad)';
        b.innerHTML = '<span>↻ 重做本节</span><small>' + ids.length + ' 题</small>';
        b.onclick = function () {
          if (!ids.length) { A.toast('本节没有题目'); return; }
          // 不用 confirm：未设 WebChromeClient 的 WebView 里 confirm 恒为 false，会导致点击无效
          var u = A.userOf(key);
          var cleared = 0;
          ids.forEach(function (id) {
            if (u.answers[id] || u.wrong[id]) cleared++;
            delete u.answers[id];
            delete u.wrong[id];
          });
          A.save();
          A.toast(cleared ? ('本节已重置 ' + cleared + ' 题') : ('本节本来就没做过'));
          // 刷新总览：点一下筛选按钮即触发 renderOverview 重渲染
          var fb = document.querySelector('#ov-filters button');
          if (fb && fb.click) fb.click();
        };
        cb.appendChild(b);
      });
    }
    var ovBox = $('ov-catalog');
    if (ovBox && window.MutationObserver) {
      new MutationObserver(chapterRedo).observe(ovBox, { childList: true, subtree: true });
    }
    setInterval(chapterRedo, 800);
    chapterRedo();
  });
})();
