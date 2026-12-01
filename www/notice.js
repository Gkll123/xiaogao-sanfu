/* ============================================================
 * notice.js  v2.0  ——  Gitee 远程公告 + 离线卡密授权
 * 设计目标：
 *   1) 公告可远端改，不用重新打包 APK
 *   2) 卡密纯离线可验：HMAC-SHA256(secret, 设备指纹) 派生，绑机器
 *   3) 远端可吊销：notice.json 里给 revoked 列表，命中即掉授权
 *   4) 断网不崩：缓存上次公告，宽限期到期才降级
 *   5) file:// 下 crypto.subtle 不可用 → SHA256/HMAC/base32 全部手写纯 JS
 *
 * 仓库结构（Gitee）：
 *   notice.json          ← 运行时数据源
 *   web/notice.js        ← 本文件，打包进 APK assets/
 *   tools/keygen.py      ← 发卡
 *   tools/upload_gitee.py← 改完一键推
 * ============================================================ */
(function () {
  'use strict';

  /* ==========================================================
   * 0. 常量
   * ========================================================== */
  var REPO   = 'towering-giants/xiaogao-learning-library';        // ← 改成你的 Gitee 仓库
  var BRANCH = 'master';
  var PATH   = 'notice.json';

  /* 卡密主密钥 —— 必须与 tools/keygen.py 里的 SECRET 完全一致。
     一旦发过卡就别改，改了所有已发卡密全废。 */
  var SECRET = 'SFE2026::v2::k9Qm4XzT7Lp2Rw8Vb3Nj6Yd1Hs5Ca0Gu';

  var LS_URL  = '__notice_url';   // 手动覆盖公告源
  var LS_CFG  = '__notice_cfg';   // 公告已读/时间戳
  var LS_LIC  = '__lic';          // 授权状态
  var LS_DEV  = '__devid';        // 设备指纹
  var LS_FIRST= '__firstrun';     // 首启时间（试用期起算）

  var POLL = 6 * 3600 * 1000;     // 6 小时拉一次公告
  var NET_TIMEOUT = 8000;

  /* ==========================================================
   * 1. 纯 JS SHA-256 / HMAC-SHA256 / Base32
   *    （WebView file:// 没有 crypto.subtle，必须自带）
   * ========================================================== */
  var K256 = [
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
  ];

  function utf8Bytes(str) {
    var out = [], i, c, c2;
    for (i = 0; i < str.length; i++) {
      c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) { out.push(0xc0 | (c >> 6), 0x80 | (c & 63)); }
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        c2 = str.charCodeAt(i + 1);
        if (c2 >= 0xdc00 && c2 <= 0xdfff) {
          i++;
          c = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
          out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        } else { out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
      } else { out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
    }
    return out;
  }

  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

  function sha256(bytes) {
    var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    var l = bytes.length;
    var withPad = bytes.slice(0);
    withPad.push(0x80);
    while (withPad.length % 64 !== 56) withPad.push(0);
    var bitLen = l * 8;
    var hi = Math.floor(bitLen / 0x100000000), lo = bitLen >>> 0;
    withPad.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255);
    withPad.push((lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);

    var w = new Array(64);
    for (var off = 0; off < withPad.length; off += 64) {
      for (var t = 0; t < 16; t++) {
        w[t] = (withPad[off + t * 4] << 24) | (withPad[off + t * 4 + 1] << 16) |
               (withPad[off + t * 4 + 2] << 8) | withPad[off + t * 4 + 3];
      }
      for (t = 16; t < 64; t++) {
        var s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        var s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K256[t] + w[t]) | 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var mj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + mj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0;
        d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var out = [];
    for (var i = 0; i < 8; i++) {
      out.push((H[i] >>> 24) & 255, (H[i] >>> 16) & 255, (H[i] >>> 8) & 255, H[i] & 255);
    }
    return out;
  }

  function hmacSha256(keyBytes, msgBytes) {
    var BLOCK = 64;
    var k = keyBytes.slice(0);
    if (k.length > BLOCK) k = sha256(k);
    while (k.length < BLOCK) k.push(0);
    var ipad = [], opad = [];
    for (var i = 0; i < BLOCK; i++) {
      ipad.push(k[i] ^ 0x36);
      opad.push(k[i] ^ 0x5c);
    }
    return sha256(opad.concat(sha256(ipad.concat(msgBytes))));
  }

  /* Crockford 风格字母表：去掉 I / L / O / U，数字全保留 */
  var B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

  function toBase32(bytes, want) {
    var bits = 0, acc = 0, out = '';
    for (var i = 0; i < bytes.length; i++) {
      acc = (acc << 8) | bytes[i];   /* bits<5 时 acc<2^13，不会溢出 */
      bits += 8;
      while (bits >= 5) {
        bits -= 5;
        out += B32[(acc >>> bits) & 31];
        acc &= (1 << bits) - 1;      /* 清掉已消费的高位，保持 acc 小 */
        if (want && out.length >= want) return out;
      }
    }
    if (!want && bits > 0) out += B32[(acc << (5 - bits)) & 31];
    return out;
  }

  /* ==========================================================
   * 2. 设备指纹
   * ========================================================== */
  function ls(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(k);
      if (v === null) { localStorage.removeItem(k); return null; }
      localStorage.setItem(k, v); return v;
    } catch (e) { return null; }
  }

  function newDevId() {
    /* 指纹优先级（从稳到不稳）：
       ① 原生桥 AndroidLan.devId()  —— 已改成 ANDROID_ID 前 12 位，重装不变
       ② UA + 屏幕 + 时区 + 语言 + 线程数 的 sha256 —— 去掉时间戳后重装也不变
       ③ 注意：不用首启时间戳！旧版把它算进种子，导致每次重装换指纹，
          试用期重置、卖出去的卡全废。*/
    var id = null;
    try { if (window.AndroidLan && AndroidLan.devId) id = String(AndroidLan.devId()); } catch (e) {}
    if (id && id.length >= 8) { ls(LS_DEV, id); return id; }

    /* 已经算过一次就用存的，别重算 */
    id = ls(LS_DEV);
    if (id) return id;

    /* 只用硬件/系统固有属性，不含任何时间量 */
    var seedStr = [
      navigator.userAgent || '',
      screen.width || 0, screen.height || 0,
      screen.colorDepth || 0,
      screen.pixelDepth || 0,
      (new Date()).getTimezoneOffset(),
      navigator.language || '',
      navigator.hardwareConcurrency || 0,
      navigator.platform || ''
    ].join('|');
    id = 'D' + toBase32(sha256(utf8Bytes(seedStr)), 15);
    ls(LS_DEV, id);
    return id;
  }

  var DEVID = newDevId();

  /* ==========================================================
   * 3. 卡密：派生 / 归一 / 校验
   *    格式  SFE-XXXXX-XXXXX-XXXXX-XXXXX   （20 位有效载荷）
   * ========================================================== */
  /* ==========================================================
   * 3. 卡密：库存卡 + 首次激活绑机
   *
   *    格式  SFE-DSSSS-SSSSS-SSSSS-CC   共 19 位
   *          D      时长码（首字符，进签名）
   *          S      序列号（13 位随机 Base32，每张卡唯一）
   *          C      签名（5 位，HMAC 取前 25 bit）
   *
   *    为什么这么改：
   *      旧版把设备指纹算进卡里，卖卡前必须问到指纹，没法提前备货。
   *      新版卡不带指纹，提前批量生成一堆，谁买发一张；
   *      客户输入后第一次激活时才把「序列号 ↔ 本机指纹」写进本地。
   *
   *    时长码  3=7天   1=30天   9=90天   0=永久   5=15天   6=180天
   * ========================================================== */
  var DAYS_CODE = { '3': 7, '1': 30, '9': 90, '0': 0, '5': 15, '6': 180 };
  var CODE_OF = { 7: '3', 30: '1', 90: '9', 0: '0', 15: '5', 180: '6' };
  var SEQ_LEN = 13;        /* 序列号位数 */
  var SIG_LEN = 5;         /* 签名字位数 */
  var BODY_LEN = SEQ_LEN + SIG_LEN;   /* 18，加时长码共 19 */

  function daysOfCode(code) {
    return DAYS_CODE.hasOwnProperty(code) ? DAYS_CODE[code] : null;
  }
  function codeOfDays(days) {
    return CODE_OF.hasOwnProperty(days) ? CODE_OF[days] : null;
  }

  /* 归一化：去前缀、去分隔符、纠正易混字符 */
  function normalizeKey(raw) {
    var s0 = String(raw || '').toUpperCase();
    if (/^SFE[\s\-_]/.test(s0)) {
      s0 = s0.slice(4);
    } else {
      var bare = s0.replace(/[^0-9A-Z]/g, '');
      /* 不带分隔符时，只有剥完正好 19 位才剥前缀，避免误切 */
      if (bare.indexOf('SFE') === 0 && bare.length === BODY_LEN + 3) s0 = bare.slice(3);
    }
    var s = s0.replace(/[^0-9A-Z]/g, '');
    /* 字母表里没有 I/L/O/U，误输入直接纠回 */
    return s.replace(/O/g, '0').replace(/I/g, '1').replace(/L/g, '1').replace(/U/g, 'V');
  }

  /* 签名：只签「时长码 + 序列号」，与设备无关 */
  function sigOf(code, seq) {
    var mac = hmacSha256(utf8Bytes(SECRET), utf8Bytes(String(code) + String(seq)));
    return toBase32(mac, SIG_LEN);
  }

  /* 展示形态：SFE-3ABC5-1W9K7-Q2P8M-X4T7D */
  function prettyKey(body) {
    if (body.length !== BODY_LEN + 1) return body;
    return 'SFE-' + body.slice(0, 5) + '-' + body.slice(5, 10) + '-' +
      body.slice(10, 15) + '-' + body.slice(15, 19);
  }

  /* 授权状态：localStorage + 外部文件，两边同步
     外部为准（用户清数据后卡不该丢） */
  function licState() {
    var local = {};
    try { local = JSON.parse(ls(LS_LIC) || '{}') || {}; } catch (e) { local = {}; }

    var ext = {};
    try {
      var o = extLoad();
      if (o && o.lic && typeof o.lic === 'object') ext = o.lic;
    } catch (e) { ext = {}; }

    /* 外部有卡、本地没卡 → 把外部搬回本地 */
    if (ext.k && !local.k) {
      ls(LS_LIC, JSON.stringify(ext));
      return ext;
    }
    /* 两边都有 → 取到期时间较晚的，避免用户清数据把剩余天数冲掉 */
    if (ext.k && local.k) {
      var eExp = Number(ext.exp || 0), lExp = Number(local.exp || 0);
      if (ext.seq === local.seq) {
        if (eExp === 0 || lExp === 0) return eExp === 0 ? ext : local;
        return eExp >= lExp ? ext : local;
      }
      return local;   /* 不同卡以本地为准，激活流程会处理冲突 */
    }
    return local;
  }

  function setLic(o) {
    var v = o || {};
    ls(LS_LIC, JSON.stringify(v));
    /* 同步到外部：清空时也要清，否则解绑后重装又回来 */
    try {
      var e = extLoad();
      if (v.k) { e.lic = v; } else { delete e.lic; }
      extSave();
    } catch (err) {}
  }
  /* ----------------------------------------------------------
   * 1.5 外部持久化（跨卸载重装）
   *
   * 为什么需要：localStorage 在 /data/data/<pkg>/ 里，卸载重装必清。
   * 试用期若只存这儿，用户卸载重装一次就白拿 7 天，可以无限循环。
   *
   * 解法：原生桥 LanBridge 提供了 regRead() / regWrite(str)，
   * 落到 /sdcard/.sfreg/reg.json（点开头隐藏目录，卸载不动）。
   * 桥不存在时静默降级成 localStorage，逻辑照跑，只是防不住重装。
   * -------------------------------------------------------- */
  var EXT = null;          /* 解析出来的外部状态对象 */
  var EXT_FILE = 'sfe_state.json';   /* 存在 Download 下的文件名 */

  /* 两套桥：
       ① window.AndroidFile  —— 项目自带，走 MediaStore，分区存储下也能写
       ② window.AndroidLan.regRead/regWrite —— 我加的备用通道
     优先用 ①，因为它已经被项目本身的备份功能验证过。 */
  function extWriteBridge() {
    try { return !!(window.AndroidFile && AndroidFile.saveTextOverwrite); } catch (e) {}
    try { return !!(window.AndroidLan && AndroidLan.regWrite); } catch (e) {}
    return false;
  }

  function extReadBridge() {
    try { return !!(window.AndroidFile && AndroidFile.readText); } catch (e) {}
    try { return !!(window.AndroidLan && AndroidLan.regRead); } catch (e) {}
    return false;
  }

  function extAvailable() {
    return extWriteBridge() && extReadBridge();
  }

  function extLoad() {
    if (EXT) return EXT;
    EXT = {};
    if (!extAvailable()) return EXT;

    var raw = '';
    try {
      if (window.AndroidFile && AndroidFile.readText) {
        /* readText 内部是 new FileInputStream(path)，裸文件名会当相对路径解→空。
           必须传绝对路径；两条路都试，哪个能读用哪个。 */
        var P1 = '/storage/emulated/0/Download/' + EXT_FILE;
        var P2 = '/sdcard/Download/' + EXT_FILE;
        raw = String(AndroidFile.readText(P1) || '');
        if (!raw || raw.length < 2) raw = String(AndroidFile.readText(P2) || '');
      }
    } catch (e) { raw = ''; }

    /* ① 没读到 → 试 ② 的通道 */
    if ((!raw || raw.length < 2) && window.AndroidLan && AndroidLan.regRead) {
      try { raw = String(AndroidLan.regRead() || ''); } catch (e) { raw = ''; }
    }

    if (raw && raw.length > 1) {
      try {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') EXT = o;
      } catch (e) { EXT = {}; }
    }
    return EXT;
  }

  function extSave() {
    if (!extAvailable()) return false;
    var body = '';
    try { body = JSON.stringify(EXT || {}); } catch (e) { return false; }

    /* ① 主通道 */
    var ok = false;
    try {
      if (window.AndroidFile && AndroidFile.saveTextOverwrite) {
        ok = !!AndroidFile.saveTextOverwrite(EXT_FILE, body);
      }
    } catch (e) { ok = false; }

    /* ② 备用通道，两边都写一份，读取时谁会谁上 */
    try {
      if (window.AndroidLan && AndroidLan.regWrite) AndroidLan.regWrite(body);
    } catch (e) {}

    return ok;
  }

  /* ----------------------------------------------------------
   * 首启时间：localStorage 与外部文件取「较早」那个
   *
   * 为什么要取较早：外部文件是权威记录。用户清数据后 localStorage 没了，
   * 外部还在，取较早的就能接着算，不会被重置。
   * 反过来，外部文件被删了但 localStorage 还在，也取较早的，同样不被重置。
   * -------------------------------------------------------- */
  function firstRunAt() {
    var local = parseInt(ls(LS_FIRST) || '0', 10);
    if (!local || local < 1e12) local = 0;

    var ext = 0;
    try {
      var o = extLoad();
      ext = parseInt(o.first || '0', 10);
      if (!ext || ext < 1e12) ext = 0;
    } catch (e) { ext = 0; }

    /* 两边都没有 → 现在就是首启 */
    if (!local && !ext) {
      var now = Date.now();
      ls(LS_FIRST, String(now));
      var e2 = extLoad();
      e2.first = now;
      extSave();
      return now;
    }

    /* 有一边缺失 → 补齐另一边 */
    if (!local && ext) { ls(LS_FIRST, String(ext)); return ext; }
    if (local && !ext) {
      var e3 = extLoad();
      e3.first = local;
      extSave();
      return local;
    }

    /* 两边都有 → 取较早，并把较早的写回晚的那边 */
    var min = Math.min(local, ext);
    if (min !== local) ls(LS_FIRST, String(min));
    if (min !== ext) {
      var e4 = extLoad();
      e4.first = min;
      extSave();
    }
    return min;
  }

  /* ----------------------------------------------------------
   * 校验卡密本体（不含绑机判断）
   * 返回 {ok, code, days, seq, sig, plain}
   *   plain = 无横杠 19 位，用于比对与存档
   * -------------------------------------------------------- */
  function verifyKey(rawKey) {
    var got = normalizeKey(rawKey);
    if (got.length !== BODY_LEN + 1) {
      return { ok: false, reason: '卡密长度不对（应为 19 位，实际 ' + got.length + ' 位）' };
    }
    var code = got.charAt(0);
    var days = daysOfCode(code);
    if (days === null) return { ok: false, reason: '卡密类型码无效' };

    var seq = got.slice(1, 1 + SEQ_LEN);
    var sig = got.slice(1 + SEQ_LEN);

    var want = sigOf(code, seq);
    var diff = 0;
    for (var i = 0; i < SIG_LEN; i++) diff |= (want.charCodeAt(i) ^ sig.charCodeAt(i));
    if (diff !== 0) return { ok: false, reason: '卡密无效（签名不匹配）' };

    return { ok: true, code: code, days: days, seq: seq, sig: sig,
             plain: got, pretty: prettyKey(got) };
  }

  /* ----------------------------------------------------------
   * 激活：卡密有效 + 本机还没绑过别的卡 → 绑机
   *
   * 绑机规则：
   *   已绑过同一张卡      → 续期重算 exp（客户重装同一张卡还能用）
   *   已绑过另一张卡      → 拒绝，必须先解绑
   *   从未绑过            → 写入 seq 与本机指纹
   *
   * 为什么允许同卡重绑：客户清数据后重新输同一张卡，
   * 应该继续用剩下的天数，不该被判无效。
   * -------------------------------------------------------- */
  function activate(rawKey) {
    var r = verifyKey(rawKey);
    if (!r.ok) return r;

    /* 远端拉黑的序列号不许再激活 */
    try {
      var rc = LICCFG.revoked || [];
      if (rc.indexOf(String(r.seq)) >= 0) {
        return { ok: false, reason: '这张卡已被停用，请联系作者' };
      }
    } catch (e) {}

    var st = licState();

    /* 已绑过别的卡 → 不让换，防一卡多卖重复激活 */
    if (st.seq && st.seq !== r.seq && st.dev === DEVID) {
      return { ok: false, reason: '本机已绑定另一张卡，请先在「我的」里解绑' };
    }

    var now = Date.now();

    /* 同一张卡二次激活：保留原有 exp，不重新计时 */
    if (st.seq === r.seq && st.dev === DEVID && st.exp) {
      var oldExp = Number(st.exp) || 0;
      var freshExp = r.days === 0 ? 0 : now + r.days * 86400000;
      /* 取较晚的，防止清数据后重输把剩余天数冲掉 */
      var exp = (oldExp === 0 || r.days === 0) ? 0 : Math.max(oldExp, freshExp);
      setLic({ k: r.pretty, dev: DEVID, at: st.at || now, exp: exp,
               days: r.days, seq: r.seq });
      return { ok: true, key: r.pretty, code: r.code, days: r.days,
               seq: r.seq, exp: exp, renewed: true };
    }

    var exp = r.days === 0 ? 0 : now + r.days * 86400000;
    setLic({ k: r.pretty, dev: DEVID, at: now, exp: exp,
             days: r.days, seq: r.seq });
    return { ok: true, key: r.pretty, code: r.code, days: r.days,
             seq: r.seq, exp: exp, renewed: false };
  }

  /* 解绑：清掉本地授权，卡本身还能在别的机器上用一次 */
  function deactivate() {
    var st = licState();
    setLic({});
    return { ok: true, was: st };
  }

  /* ==========================================================
   * 4.5 远端数据归一化
   *     兼容两种写法：
   *       扁平 {title,content,once,lock,license}   ← 老格式
   *       分组 {notice:{...}, license:{...}, lock:{...}}  ← 推荐
   * ========================================================== */
  function normalizeRemote(d) {
    if (!d || typeof d !== 'object') return null;
    var n = d.notice && typeof d.notice === 'object' ? d.notice : d;
    return {
      v: d.v || 2,
      title: n.title || '',
      content: n.content || '',
      once: n.once !== false,
      until: n.until || '',
      license: d.license || n.license || null,
      lock: d.lock || n.lock || null
    };
  }

  /* ==========================================================
   * 4. 远端公告拉取（多源 + 缓存）
   * ========================================================== */
  function urls() {
    var out = [];
    var manual = ls(LS_URL);
    if (manual) out.push(manual);
    out.push('https://gitee.com/' + REPO + '/raw/' + BRANCH + '/' + PATH);
    return out;
  }

  /* ==========================================================
   * 4.2 数据获取：script 注入优先，XHR 兜底
   *
   * 真机约束：页面跑在 file:///android_asset/index.html，这个 APK 的 WebView
   * 没有开 setAllowUniversalAccessFromFileURLs，XHR 跨域必被同源策略拦；
   * 而 Gitee raw 响应不带 Access-Control-Allow-Origin，服务端也不解。
   *
   * 但 <script src="https://..."> 不受 CORS 限制（JSONP 原理）。
   * 所以把数据准备成 window.__NOTICE_DATA = {...} 的 JS 文件，直接执行。
   * XHR 那条路保留，用于 WebView 开了跨域、或以后接自有域名的情况。
   * ========================================================== */
  var DATAJS = 'notice-data.js';

  /* ==========================================================
   * 4.2 数据获取：Gitee API contents 接口（唯一能走通的路）
   *
   * 实测三条路的结果（真机 + curl 双验证）：
   *
   *  ① XHR → /raw/master/notice.json
   *     FAIL。响应无 Access-Control-Allow-Origin，file:// 下被同源策略拦。
   *
   *  ② <script src="/raw/master/notice-data.js">
   *     script onload 成功，但代码不执行。根因：
   *     Content-Type: text/plain + X-Content-Type-Options: nosniff，
   *     浏览器拒绝把 text/plain 当 JS 跑。Gitee raw 固定这么返回，绕不了。
   *
   *  ③ GET https://gitee.com/api/v5/repos/{repo}/contents/notice.json?ref=master
   *     OK。响应头带 Access-Control-Allow-Origin: *，Content-Type: application/json。
   *     数据在 body.content 里，base64 编码。这是唯一同时满足
   *     「跨域放行」+「类型正确」的入口。
   *
   * 所以主通道走 API，script/raw 那条保留为兜底（自有域名或开了跨域的 WebView 可用）。
   * ========================================================== */
  var DATAJS = 'notice-data.js';

  function apiURL() {
    return 'https://gitee.com/api/v5/repos/' + REPO + '/contents/' + PATH +
      '?ref=' + BRANCH + '&_t=' + Date.now();
  }

  function b64decode(b64) {
    /* content 里带换行，先清干净 */
    var s = String(b64 || '').replace(/[\r\n\s]/g, '');
    try {
      var bin = atob(s);
      /* atob 出来是 latin1，中文要转回 UTF-8 */
      var bytes = [];
      for (var i = 0; i < bin.length; i++) bytes.push(bin.charCodeAt(i));
      var out = '', chunk = 8192;
      for (var k = 0; k < bytes.length; k += chunk) {
        out += String.fromCharCode.apply(null, bytes.slice(k, k + chunk));
      }
      try {
        return decodeURIComponent(escape(out));
      } catch (e2) {
        return out;
      }
    } catch (e) {
      return null;
    }
  }

  function loadViaApi(cb) {
    var t0 = Date.now();
    var xhr;
    try { xhr = new XMLHttpRequest(); } catch (e) {
      probe('api', 'FAIL:no-xhr', {});
      cb(null); return;
    }
    try {
      xhr.open('GET', apiURL(), true);
      xhr.timeout = NET_TIMEOUT;
      xhr.onload = function () {
        var ms = Date.now() - t0;
        if (xhr.status !== 200) {
          probe('api', 'FAIL:http' + xhr.status, { ms: ms });
          cb(null); return;
        }
        try {
          var wrap = JSON.parse(xhr.responseText);
          var txt = b64decode(wrap.content);
          if (!txt) { probe('api', 'FAIL:b64', { ms: ms }); cb(null); return; }
          var obj = JSON.parse(txt);
          probe('api', 'OK', { ms: ms, size: wrap.size });
          cb(obj);
        } catch (e) {
          probe('api', 'FAIL:parse', { ms: ms, err: String(e.message).slice(0, 50) });
          cb(null);
        }
      };
      xhr.onerror = xhr.ontimeout = function () {
        probe('api', 'FAIL:net', { ms: Date.now() - t0 });
        cb(null);
      };
      xhr.send();
    } catch (e) {
      probe('api', 'FAIL:throw', { err: String(e.message).slice(0, 50) });
      cb(null);
    }
  }

  function loadViaScript(cb) {
    var done = false;
    var el = document.createElement('script');
    var t0 = Date.now();
    var finish = function (ok, why) {
      if (done) return;
      done = true;
      try { el.remove(); } catch (e) {}
      probe('script', ok ? ('OK' + (window.__NOTICE_DATA ? ':data' : ':nodata')) : ('FAIL:' + why),
        { ms: Date.now() - t0 });
      if (ok && window.__NOTICE_DATA) cb(window.__NOTICE_DATA);
      else cb(null);
    };

    el.onload = function () { finish(true, ''); };
    el.onerror = function () { finish(false, 'onerror'); };
    setTimeout(function () {
      finish(!!window.__NOTICE_DATA, window.__NOTICE_DATA ? '' : 'timeout');
    }, NET_TIMEOUT);

    el.src = 'https://gitee.com/' + REPO + '/raw/' + BRANCH + '/' + DATAJS +
      '?_t=' + Date.now();
    try { document.head.appendChild(el); } catch (e) { finish(false, 'append:' + e.message); }
  }

  /* ==========================================================
   * 4.3 自检探针
   * 真机 logcat 看不到 WebView console，所以把结果落到本地文件：
   *   /sdcard/Download/sanfu_notice_probe.txt
   * 只看最后一次运行的结果，不累积。
   * ========================================================== */
  var probeLines = [];
  function probe(tag, result, extra) {
    var line = new Date().toISOString().slice(11, 19) + ' [' + tag + '] ' + result +
      (extra ? ' ' + JSON.stringify(extra) : '');
    probeLines.push(line);
    try {
      if (window.AndroidFile && AndroidFile.saveTextOverwrite) {
        AndroidFile.saveTextOverwrite('sanfu_notice_probe.txt', probeLines.join('\n') + '\n');
      }
    } catch (e) {}
  }

  function getJSON(url, cb) {
    var xhr;
    try { xhr = new XMLHttpRequest(); } catch (e) { cb(null); return; }
    try {
      xhr.open('GET', url + (url.indexOf('?') < 0 ? '?' : '&') + '_t=' + Date.now(), true);
      xhr.timeout = NET_TIMEOUT;
      xhr.onload = function () {
        if (xhr.status !== 200 && xhr.status !== 0) { cb(null); return; }
        try { cb(JSON.parse(xhr.responseText)); } catch (e) { cb(null); }
      };
      xhr.onerror = xhr.ontimeout = function () { probe('xhr', 'FAIL', { url: url.slice(0, 60) }); cb(null); };
      xhr.send();
    } catch (e) { cb(null); }
  }

  function fetchNotice(cb) {
    /* 第一优先：Gitee API（唯一带 CORS 的入口，见 4.2 注释） */
    loadViaApi(function (d0) {
      if (d0) { if (cb) cb(normalizeRemote(d0)); return; }

      /* 第二优先：script 注入（自有域名 / 开了跨域的 WebView） */
      loadViaScript(function (d1) {
        if (d1) { if (cb) cb(normalizeRemote(d1)); return; }

        /* 第三优先：裸 XHR 打 raw（几乎不会成，留着记录探针） */
        var list = urls(), idx = 0, done = false;
        (function next() {
          if (done || idx >= list.length) { if (!done) { done = true; if (cb) cb(null); } return; }
          var u = list[idx++];
          getJSON(u, function (d) {
            if (done) return;
            if (d && typeof d === 'object') {
              done = true;
              if (cb) cb(normalizeRemote(d));
              return;
            }
            next();
          });
        })();
      });
    });
  }

  /* ==========================================================
   * 5. 授权裁决
   *    优先级：远端吊销 > 已激活卡密 > 试用期 > 锁定
   * ========================================================== */
  var LICCFG = {
    enforce: false,     // 远端可开
    trial: 7,           // 试用天数
    revoked: [],        // 设备指纹黑名单
    msgTrial: '试用期已结束，请输入卡密继续使用。',
    msgLock: '本设备授权已失效，请联系作者。'
  };

function judge(remote) {
    var cfg = { enforce: true, trial: 7, revoked: [], msgTrial: '', msgLock: '' };
    if (remote && remote.license) {
      for (var k in remote.license) if (remote.license.hasOwnProperty(k)) cfg[k] = remote.license[k];
    }
    var st = licState();

    /* ① 远端吊销最优先
          revoked 里可以放两种东西：
            设备指纹   —— 拉黑这台机器
            卡序列号   —— 拉黑这张卡（倒卖时用这个） */
    var rev = cfg.revoked || [];
    if (rev.indexOf(DEVID) >= 0) {
      return { ok: false, mode: 'revoked', msg: cfg.msgLock || '本设备授权已失效，请联系作者。' };
    }
    if (st.seq && rev.indexOf(String(st.seq)) >= 0) {
      return { ok: false, mode: 'revoked',
               msg: '这张卡已被停用，请联系作者。' };
    }

    /* ② 已激活：不仅验卡，还要验「这张卡绑的是不是本机」 */
    if (st.k && st.dev === DEVID) {
      var v = verifyKey(st.k);
      /* 卡有效 + 绑定的序列号就是存档里那个 → 才认 */
      if (v.ok && st.seq === v.seq) {
        var exp = Number(st.exp || 0);
        if (exp === 0) {
          return { ok: true, mode: 'key', key: st.k, days: v.days, left: -1 };  /* 永久 */
        }
        var msLeft = exp - Date.now();
        if (msLeft > 0) {
          return {
            ok: true, mode: 'key', key: st.k, days: v.days,
            left: Math.ceil(msLeft / 86400000), exp: exp
          };
        }
        /* 卡过期 → 掉回过期，不再给试用 */
        return { ok: false, mode: 'expired', msg: 3, key: st.k, exp: exp };
      }
      /* 卡本身无效（旧格式卡 / 被改过）或序列号对不上 → 当成没激活 */
    }

    /* ③ 试用期 */
    if (!cfg.enforce) return { ok: true, mode: 'free' };
    var days = Math.floor((Date.now() - firstRunAt()) / 86400000);
    var trial = Number(cfg.trial || 0);
    if (days < trial) {
      return { ok: true, mode: 'trial', left: trial - days };
    }
    return { ok: false, mode: 'expired', msg: 1, msgText: cfg.msgTrial || '试用期已结束，请输入卡密继续使用。' };
  }
  /* ==========================================================
   * 6. 公告弹窗
   * ========================================================== */
  function cfg() { try { return JSON.parse(ls(LS_CFG) || '{}') || {}; } catch (e) { return {}; } }
  function setCfg(o) { ls(LS_CFG, JSON.stringify(o || {})); }
  function $(id) { return document.getElementById(id); }
  function toast(m) {
    try {
      if (window.__APP && __APP.toast) { __APP.toast(m); return; }
      if (window.toast) { window.toast(m); return; }
    } catch (e) {}
  }

  function showNotice(d, onClose) {
    var mask = document.createElement('div');
    mask.className = 'n-mask';
    var card = document.createElement('div');
    card.className = 'n-card';
    card.innerHTML =
      '<div class="n-title">' + (d.title || '公告') + '</div>' +
      '<div class="n-body">' + (d.content || '') + '</div>' +
      '<button class="n-ok">知道了</button>';
    mask.appendChild(card);
    document.body.appendChild(mask);
    function close() { try { mask.remove(); } catch (e) {} if (onClose) onClose(); }
    var okBtn = card.querySelector('.n-ok');
    if (okBtn) okBtn.onclick = close;
    else card.onclick = close;          /* 按钮没渲染出来也不能卡死弹窗 */
    mask.onclick = function (e) { if (e.target === mask) close(); };
  }

  function noticeIfNeeded(d, onDone) {
    if (!d) { if (onDone) onDone(); return; }
    if (d.until && new Date(d.until) < new Date()) { if (onDone) onDone(); return; }
    var c = cfg();
    if (d.once) {
      var sig = (d.title || '') + '|' + (d.content || '').length;
      if (c.shown === sig) { if (onDone) onDone(); return; }
      c.shown = sig; setCfg(c);
    }
    setTimeout(function () { showNotice(d, onDone); }, 900);
  }

  /* ==========================================================
   * 7. lock（远端功能锁）—— 保留原有能力
   * ========================================================== */
  function applyLock(lock) {
    if (!lock || !lock.enabled) { try { document.body.classList.remove('n-lock'); } catch (e) {} return; }
    try { document.body.classList.add('n-lock'); } catch (e) {}
    var hide = lock.hide || [];
    hide.forEach(function (v) {
      var el = document.querySelector('[data-view="' + v + '"]');
      if (el) el.style.display = 'none';
    });
    if (lock.msg) toast(lock.msg);
  }

  /* ==========================================================
   * 8. 授权面板 UI（插到「我的」里）
   * ========================================================== */
  function panelHTML(st) {
    var badge = st.ok
      ? (st.mode === 'key' ? '<span style="color:var(--ok)">● 已激活</span>'
        : st.mode === 'trial' ? '<span style="color:var(--warn,#e0a028)">● 试用中 · 剩 ' + st.left + ' 天</span>'
        : '<span style="color:var(--sub)">● 免授权</span>')
      : '<span style="color:var(--bad)">○ ' + (st.mode === 'revoked' ? '已吊销' : '未激活') + '</span>';

    return '' +
      '<div id="lic-wrap" style="padding:10px 0 4px">' +
      '<div class="lic-h" style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">' +
      '<span style="font-size:12px;color:var(--sub);letter-spacing:.3px">设备授权</span>' + badge + '</div>' +
      '<div class="lic-dev" style="font-family:ui-monospace,monospace;font-size:11.5px;color:var(--sub);' +
      'word-break:break-all;margin-bottom:8px">指纹 ' + DEVID + '</div>' +
      (st.mode === 'key'
        ? '<div class="lic-k" style="font-family:ui-monospace,monospace;font-size:12px;color:var(--brand);' +
          'word-break:break-all;margin-bottom:6px">' + (st.key || '') + '</div>' +
          '<button id="lic-off" style="height:38px;width:100%;background:var(--card);border:1px solid var(--line);' +
          'border-radius:10px;color:var(--bad);font-size:13px">解绑本机</button>'
        : '<div style="display:flex;gap:8px">' +
          '<input id="lic-in" placeholder="SFE-XXXXX-XXXXX-XXXXX-XXXX" autocomplete="off" ' +
          'style="flex:1;min-width:0;height:40px;background:var(--card);border:1px solid var(--line);' +
          'border-radius:10px;padding:0 11px;color:var(--text);font-size:12px;font-family:ui-monospace,monospace">' +
          '<button id="lic-ok" style="height:40px;padding:0 16px;background:var(--brand);color:var(--bg);' +
          'border:none;border-radius:10px;font-size:13px;font-weight:600">激活</button>' +
          '</div>' +
          '<div style="font-size:11px;color:var(--sub);line-height:1.6;margin-top:7px">' +
          '卡密在首次激活时绑定本机，换机需重新购买。' +
          (st.mode === 'expired' ? '<br><span style="color:var(--bad)">' + (st.msgText || '请输入有效卡密') + '</span>' : '') +
          '</div>') +
      '</div>';
  }

  var mountTries = 0;

  function mountPanel() {
    /* 用 lic-host 判断是否已挂载；lic-wrap 是 innerHTML 里的子节点，
       remountPanel 删掉宿主后它仍可能被查到，用它判断会误判。 */
    if ($('lic-host')) return;
    var anchor = $('m-clear');
    if (!anchor || !anchor.parentNode) {
      if (++mountTries < 60) setTimeout(mountPanel, 700);
      return;
    }

    var box = document.createElement('div');
    box.className = 'mi';
    box.id = 'lic-host';
    box.style.cssText = 'display:block;padding:0';
    box.innerHTML = panelHTML(judge(window.__REMOTE));
    anchor.parentNode.insertBefore(box, anchor);

    var okBtn = $('lic-ok');
    if (okBtn) okBtn.onclick = function () {
      var val = ($('lic-in') || {}).value || '';
      var r = activate(val);
      if (r.ok) { toast('激活成功'); setTimeout(function () { location.reload(); }, 400); }
      else toast(r.reason || '卡密无效');
    };
    var offBtn = $('lic-off');
    if (offBtn) offBtn.onclick = function () {
      setLic({}); toast('已解绑'); setTimeout(function () { location.reload(); }, 400);
    };
  }

  /* 远端数据回来后重画授权面板：整块拆掉重建，避免脏状态 */
  function remountPanel() {
    var host = $('lic-host');
    if (host) {
      /* 整块拆掉重建。浏览器里 innerHTML 造出来的子节点会随宿主一起失效，
         不需要额外清理——真实 DOM 里 getElementById 不会返回已脱离文档的节点。
         唯一的坑是 panelHTML 生成时用 SET 引用链，所以先清 setTimeout 链。 */
      if (host.parentNode) host.parentNode.removeChild(host);
    }
    mountTries = 0;
    mountPanel();
  }

  /* ==========================================================
   * 9. 样式（跟随主题变量）
   * ========================================================== */
  var css = document.createElement('style');
  css.textContent = [
    '.n-mask{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.55);display:flex;' +
      'align-items:center;justify-content:center;padding:24px;animation:nfade .2s}',
    '.n-card{width:100%;max-width:340px;background:var(--card);color:var(--text);border-radius:18px;' +
      'padding:20px 18px 16px;box-shadow:0 16px 48px rgba(0,0,0,.5);border:1px solid var(--line)}',
    '.n-title{font-size:17px;font-weight:700;margin-bottom:10px;color:var(--text)}',
    '.n-body{font-size:14px;line-height:1.75;color:var(--text2);max-height:52vh;overflow:auto;' +
      'margin-bottom:14px;word-break:break-word}',
    '.n-body a{color:var(--brand)}',
    '.n-body img{max-width:100%;border-radius:8px}',
    '.n-ok{width:100%;height:44px;background:var(--brand);color:var(--bg);border:none;' +
      'border-radius:12px;font-size:15px;font-weight:600}',
    '.n-ok:active{opacity:.85}',
    'body.n-lock .view{opacity:.4;pointer-events:none}',
    '@keyframes nfade{from{opacity:0}to{opacity:1}}'
  ].join('');
  try { document.head.appendChild(css); } catch (e) {}

  /* ==========================================================
   * 10. 启动
   * ========================================================== */
  function boot() {
    probe('boot', 'start', { dev: DEVID, ua: (navigator.userAgent||'').slice(0,40) });

    /* 探针：只读不写。写会覆盖真实存档，之前踩过这个坑。 */
    var fileBridge = false, lanBridge = false;
    try { fileBridge = !!(window.AndroidFile && AndroidFile.readText); } catch (e) {}
    try { lanBridge = !!(window.AndroidLan && AndroidLan.regRead); } catch (e) {}
    var rawRead = '';
    try { rawRead = String(AndroidFile.readText('/storage/emulated/0/Download/sfe_state.json') || ''); } catch (e) { rawRead = 'ERR:' + e; }
    probe('bridge', fileBridge ? 'FILE' : (lanBridge ? 'LAN' : 'NONE'),
      { file: fileBridge, lan: lanBridge, read: rawRead.slice(0, 60) });

    firstRunAt();
    mountPanel();

    fetchNotice(function (d) {
      probe('fetch', d ? 'OK' : 'NULL', d ? { title: d.title, hasLock: !!d.lock } : {});
      window.__REMOTE = d || null;
      try { setCfg(Object.assign(cfg() || {}, { lastAt: Date.now() })); } catch (e) {}
      if (d && d.lock) applyLock(d.lock);

      remountPanel();
      runGate(d);
    });

    setInterval(function () { fetchNotice(function (d) { if (d) window.__REMOTE = d; }); }, POLL);

    /* 每分钟复查一次：跨过 0 点自动锁，或者卡刚好到期 */
    setInterval(function () { runGate(window.__REMOTE); }, 60000);
  }

  /* ==========================================================
   * 9. 启动授权门 —— 开机第一屏
   *
   * 规则：
   *   试用中    每次开机弹一次「试用剩 N 天」，点「先试用」继续
   *   已激活    每次开机弹一次「剩余 N 天」，点「继续」进
   *   已过期    全屏锁，只能输卡密，没有关闭按钮
   *   已吊销    全屏锁，提示联系作者
   *
   * 断网容错：远端拉不到时按本地状态判，不会误锁在线用户。
   * ========================================================== */
  var gateOpen = false;

  function clearGate() {
    var old = $('lic-gate');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    gateOpen = false;
  }

  function runGate(remote) {
    var st = judge(remote);
    if (st.ok) {
      /* 有授权 → 弹一次开机提示，点掉就进 */
      clearGate();
      showBootTip(st, remote);
      return;
    }
    /* 无授权 → 全屏锁 */
    showLockScreen(st, remote);
  }

  function fmtLeft(st) {
    if (st.mode === 'key') {
      if (st.left === -1) return '永久有效';
      return '剩余 ' + st.left + ' 天';
    }
    if (st.mode === 'trial') return '试用剩 ' + st.left + ' 天';
    return '';
  }

  var bootTipShown = false;
  function showBootTip(st, remote) {
    if (bootTipShown) return;
    bootTipShown = true;

    var tip = fmtLeft(st);
    var hasNotice = remote && (remote.title || remote.content);

    /* 有远端公告 → 走公告弹窗，标题后面挂剩余天数 */
    if (hasNotice) {
      var t = remote.title || '公告';
      showNotice({
        title: t + (tip ? '　·　' + tip : ''),
        content: (remote.content || '') +
          '<p style="margin-top:12px;font-size:12px;color:var(--sub)">' +
          (st.mode === 'key' ? ('授权 ' + (st.key || '') + '　' + tip) : tip) + '</p>'
      });
      return;
    }

    /* 没公告 → 只弹授权状态小卡，别打扰 */
    if (!tip) return;
    var mask = document.createElement('div');
    mask.className = 'n-mask';
    var card = document.createElement('div');
    card.className = 'n-card';
    card.innerHTML =
      '<div class="n-title">小高学三副</div>' +
      '<div class="n-body"><p style="font-size:15px;margin:6px 0">' + tip + '</p>' +
      (st.mode === 'key' && st.key
        ? '<p style="font-family:monospace;font-size:12px;color:var(--sub);word-break:break-all">' +
          st.key + '</p>' : '') +
      '</div><button class="n-ok">继续</button>';
    mask.appendChild(card);
    document.body.appendChild(mask);
    var b = card.querySelector('.n-ok');
    if (b) b.onclick = function () { try { mask.remove(); } catch (e) {} };
    else card.onclick = function () { try { mask.remove(); } catch (e) {} };
  }

  function showLockScreen(st, remote) {
    if ($('lic-gate')) return;          /* 已经锁着，别重复建 */
    gateOpen = true;

    var revoked = st.mode === 'revoked';
    var title = revoked ? '授权已失效' : '需要激活';
    var hint = revoked
      ? (st.msg || '本设备授权已失效，请联系作者。')
      : (st.msgText || '试用期已结束，请输入卡密继续使用。');

    var mask = document.createElement('div');
    mask.id = 'lic-gate';
    mask.style.cssText =
      'position:fixed;inset:0;z-index:99999;background:var(--bg,#0d1117);' +
      'display:flex;align-items:center;justify-content:center;padding:24px;';

    mask.innerHTML =
      '<div style="width:100%;max-width:400px;background:var(--card,#161b22);' +
      'border:1px solid var(--line,#2a313c);border-radius:16px;padding:24px 20px;text-align:center">' +
      '<div style="font-size:19px;font-weight:700;color:var(--text,#e6edf3);margin-bottom:10px">' +
      title + '</div>' +
      '<div style="font-size:13.5px;color:var(--sub,#8b949e);line-height:1.7;margin-bottom:18px">' +
      hint + '</div>' +
      '<div style="font-family:ui-monospace,monospace;font-size:11px;color:var(--sub,#8b949e);' +
      'word-break:break-all;margin-bottom:14px">设备指纹 ' + DEVID + '</div>' +
      (revoked ? '' :
        '<input id="gate-in" placeholder="SFE-XXXXX-XXXXX-XXXXX-XXXX" autocomplete="off" ' +
        'style="width:100%;height:44px;background:var(--bg,#0d1117);border:1px solid var(--line,#2a313c);' +
        'border-radius:10px;padding:0 12px;color:var(--text,#e6edf3);font-size:13px;' +
        'font-family:ui-monospace,monospace;box-sizing:border-box;margin-bottom:12px">' +
        '<button id="gate-ok" style="width:100%;height:44px;background:var(--brand,#3b82f6);' +
        'color:#fff;border:none;border-radius:10px;font-size:15px;font-weight:600;margin-bottom:10px">激活</button>') +
      '<div id="gate-msg" style="font-size:12.5px;color:var(--bad,#f85149);min-height:18px"></div>' +
      '<div style="font-size:11px;color:var(--sub,#8b949e);margin-top:14px;line-height:1.7">' +
      '7 天 / 30 天 / 90 天卡密，联系作者购买。<br>卡密与设备指纹绑定，换机需重新购买。</div>' +
      '</div>';

    document.body.appendChild(mask);

    var btn = $('gate-ok');
    if (btn) btn.onclick = function () {
      var val = ($('gate-in') || {}).value || '';
      var r = activate(val);
      var m = $('gate-msg');
      if (r.ok) {
        if (m) { m.style.color = 'var(--ok,#3fb950)'; m.textContent = '激活成功，正在进入…'; }
        setTimeout(function () { location.reload(); }, 600);
      } else {
        if (m) { m.style.color = 'var(--bad,#f85149)'; m.textContent = r.reason || '卡密无效'; }
      }
    };
    var inp = $('gate-in');
    if (inp) inp.onkeydown = function (e) { if (e.key === 'Enter' && btn) btn.click(); };
  }

  /* ==========================================================
   * 10. 对外接口
   *     window.__NOTICE.show() 等可用于真机调试
   * ========================================================== */
  window.__NOTICE = {
    fetch: fetchNotice,
    applyLock: applyLock,
    show: noticeIfNeeded,
    devId: function () { return DEVID; },
    verifyKey: verifyKey,          /* 只验卡本体，不绑机 */
    activate: activate,
    deactivate: deactivate,
    lic: function () { return licState(); },
    judge: function () { return judge(window.__REMOTE); },
    gate: function () { runGate(window.__REMOTE); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
