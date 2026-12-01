/* ============================================================
 * 易考通能力扩展层 v1
 * 加载于 app.js 之后，只做「新增」，不改原有函数。
 * 1) 题库分类体系（分组/适用对象/题库，对齐 product/bank）
 * 2) 真实考场 8 步流程（login→face→rule→wait→confirm→exam→handing→result）
 * 3) 做题方式三层（exercise/study/exam）+ paperLookBackType
 * 4) 考试规则 examRule（totalTime/passScore/totalScore/ruleitemList）
 * 5) 答题卡、断点续考、防重复交卷
 * ============================================================ */
(() => {
'use strict';

const A = window.__APP;
if (!A) { console.warn('扩展层：__APP 未就绪'); return; }

const { S, ARR, $, esc, pct, shuffle, toast, sheet, showView, subjName,
        userOf, loadSubject, book, getQ, save, fmtTime, META } = A;

const BANKS = window.QB_BANKS || { groups: [], objects: [], banks: [], rules: [] };

/* ============================================================
 * [PATCH] app.js 的 _lsGet/_lsSet/_lsDel/XRKEY/showResumeBox 都在
 * 它自己的 IIFE 里，未挂到 window，xt.js 直接引用会抛 ReferenceError：
 *   - 点「开始考试」时 saveRealState() 先抛错 → 计时器不启动、页面不切换
 *   - 点「交卷」时 clearRealState() 先抛错 → 卡死，永远出不了成绩单
 * 这里自带一份同名实现，作用域闭合，不再依赖 app.js 私有变量。
 * ============================================================ */
const XRKEY = 'sfx_real_v1';
function _lsGet(k){ try { return localStorage.getItem(k); } catch (_) { return null; } }
function _lsSet(k, v){ try { localStorage.setItem(k, v); return true; } catch (_) { return false; } }
function _lsDel(k){ try { localStorage.removeItem(k); } catch (_) {} }
function showResumeBox(title, sub, onGo, onDrop){
  if (document.getElementById('resume-mask')) return;
  const m = document.createElement('div');
  m.id = 'resume-mask';
  m.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:24px';
  const c = document.createElement('div');
  c.style.cssText = 'width:100%;max-width:340px;border-radius:18px;padding:22px 20px 16px;box-shadow:0 12px 40px rgba(0,0,0,.35);'
    + 'background:var(--card,#fff);color:var(--text,#1a1a1a);border:1px solid var(--line,rgba(0,0,0,.08));';
  const t = document.createElement('div');
  t.style.cssText = 'font-size:17px;font-weight:700;margin-bottom:10px;color:var(--text,#1a1a1a)';
  t.textContent = title;
  const s = document.createElement('div');
  s.style.cssText = 'font-size:13px;line-height:1.7;margin-bottom:18px;color:var(--sub,#666)';
  s.textContent = sub;
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:10px';
  const b1 = document.createElement('button');
  b1.textContent = '继续';
  b1.style.cssText = 'flex:1;padding:12px;border:none;border-radius:12px;font-size:15px;font-weight:600;background:var(--brand,#2f6fed);color:#fff';
  const b2 = document.createElement('button');
  b2.textContent = '放弃';
  b2.style.cssText = 'flex:1;padding:12px;border-radius:12px;font-size:15px;font-weight:600;background:transparent;border:1px solid var(--line,rgba(0,0,0,.12));color:var(--text,#1a1a1a)';
  b1.onclick = () => { m.remove(); try { onGo && onGo(); } catch (e) { console.warn(e); } };
  b2.onclick = () => { m.remove(); try { onDrop && onDrop(); } catch (e) { console.warn(e); } };
  row.appendChild(b1); row.appendChild(b2);
  c.appendChild(t); c.appendChild(s); c.appendChild(row);
  m.appendChild(c);
  document.body.appendChild(m);
}
/* 函数声明会被提升，这里直接把它们挂到 window：
 * app.js 的 boot() 里 `typeof tryResumeReal === 'function'` 和定时器里的
 * `saveRealState()` 都是裸标识符，只有挂到 window 才解析得到。
 * 否则真实考场的「断点续考」永远不生效（异常被 try/catch 静默吞掉）。 */
window.saveRealState = saveRealState;
window.tryResumeReal = tryResumeReal;
window.clearRealState = clearRealState;

/* ---------------- 状态 ---------------- */
S.settings.xt = S.settings.xt || {
  bankId: null,
  objectId: 'O_500',
  ruleId: 'R_STD',
  studyMode: 'exercise'
};
S.xt = {
  get bankId() { return S.settings.xt.bankId; },
  set bankId(v) { S.settings.xt.bankId = v; },
  get objectId() { return S.settings.xt.objectId; },
  set objectId(v) { S.settings.xt.objectId = v; },
  get ruleId() { return S.settings.xt.ruleId; },
  set ruleId(v) { S.settings.xt.ruleId = v; },
  get studyMode() { return S.settings.xt.studyMode; },
  set studyMode(v) { S.settings.xt.studyMode = v; },
  paperLookBackType: null,
  real: null
};

/* ---------------- 题库分类 ---------------- */
function banksOfGroup(groupId) {
  return BANKS.banks.filter(b => b.groupId === groupId);
}
function bankOfSubject(key, groupId = 'all') {
  return BANKS.banks.find(b => b.subjectKey === key && b.groupId === groupId)
      || BANKS.banks.find(b => b.subjectKey === key) || null;
}
function groupTotal(groupId) {
  return banksOfGroup(groupId).reduce((s, b) => s + (b.count || 0), 0);
}
function ruleOf(ruleId) {
  return BANKS.rules.find(r => r.ruleId === ruleId) || BANKS.rules[0] || null;
}
/* 及格线：避碰 90，其余 80（满分统一 100） */
function passLineOf(subjectKey) {
  const m = (BANKS.passLine) || {};
  return m[subjectKey] || 80;
}

/* ---------------- 题库选择页（对齐 product/bank 三级） ---------------- */
function openBankPicker() {
  sheet('选择题库', (card, mask) => {
    // 适用对象
    const objWrap = document.createElement('div');
    objWrap.className = 'xt-row';
    BANKS.objects.forEach(o => {
      const b = document.createElement('button');
      b.className = 'xt-chip' + (o.objectId === S.xt.objectId ? ' active' : '');
      b.textContent = o.objectName;
      b.onclick = () => { S.xt.objectId = o.objectId; save(); mask.remove(); openBankPicker(); };
      objWrap.appendChild(b);
    });
    card.appendChild(sectionTitle('适用对象'));
    card.appendChild(objWrap);

    // 分组 + 题量
    BANKS.groups.forEach(g => {
      const list = banksOfGroup(g.groupId);
      const head = document.createElement('button');
      head.className = 'xt-bank-group';
      const total = g.groupId === 'all' ? META.total : list.reduce((s, b) => s + b.count, 0);
      head.innerHTML = '<span>' + esc(g.groupName) + '</span>' +
        '<span class="xt-num">总题量 ' + total + ' 题</span>';
      card.appendChild(head);

      const body = document.createElement('div');
      body.className = 'xt-bank-body';
      list.forEach(b => {
        const row = document.createElement('button');
        row.className = 'subj-row' + (b.bankId === S.xt.bankId ? ' on' : '');
        row.innerHTML = '<span>' + esc(b.bankName) +
          '<span class="sub">v' + b.versionCode + '</span></span>' +
          '<span class="ar">' + b.count + ' 题 ›</span>';
        row.onclick = () => {
          S.xt.bankId = b.bankId;
          S.subj = b.subjectKey; save();
          mask.remove();
          loadSubject(b.subjectKey).then(() => {
            toast('已选：' + b.bankName);
            renderXtHome();
          }).catch(e => toast(e.message));
        };
        body.appendChild(row);
      });
      if (!list.length) {
        const e = document.createElement('div');
        e.className = 'xt-empty';
        e.textContent = '该分组暂无题库';
        body.appendChild(e);
      }
      card.appendChild(body);
    });
  });
}
function sectionTitle(t) {
  const d = document.createElement('div');
  d.className = 'xt-sec';
  d.textContent = t;
  return d;
}

/* ---------------- 首页扩展卡（题库分类 + 做题方式） ---------------- */
function renderXtHome() {
  const host = $('home-main');
  if (!host) return;
  let box = $('xt-home');
  if (!box) {
    box = document.createElement('div');
    box.id = 'xt-home';
    const gridTitle = host.querySelector('.grid-title');
    if (gridTitle) host.insertBefore(box, gridTitle);
    else host.appendChild(box);
  }
  box.replaceChildren();

  // ── 题库分类卡：只显示当前科目，一科归一科 ──
  const card = document.createElement('div');
  card.className = 'xt-card';
  const banks = BANKS.banks.filter(b => b.subjectKey === S.subj);
  const curBank = BANKS.banks.find(b => b.bankId === S.xt.bankId)
              || bankOfSubject(S.subj, 'all');
  const localCount = book(S.subj).length || subjMetaCount(S.subj);
  card.innerHTML =
    '<div class="xt-card-h"><span>🗂 ' + esc(subjName(S.subj)) + ' · 题库分类</span>' +
    '<span class="xt-more" id="xt-pick">全部题库 ›</span></div>' +
    '<div class="xt-obj">' + esc((BANKS.objects.find(o=>o.objectId===S.xt.objectId)||{}).objectName || '全部适用对象') + '</div>' +
    '<div class="xt-groups">' +
    BANKS.groups.map(g => {
      const n = g.groupId === 'all'
        ? localCount
        : (banks.filter(b => b.groupId === g.groupId)[0] || {}).count || 0;
      return '<div class="xt-g"><b>' + esc(g.groupName) + '</b><small>' + n + ' 题</small></div>';
    }).join('') +
    '</div>';
  box.appendChild(card);

  const pick = $('xt-pick');
  if (pick) pick.onclick = openBankPicker;
}
function subjMetaCount(key) {
  const m = META.subjects.find(x => x.key === key);
  return m ? m.count : 0;
}

/* ============================================================
 * 真实考场（对齐 realExam 流程）
 * login → face → rule → wait → confirm → exam → handing → result
 * ============================================================ */
const REAL_STEPS = ['login', 'face', 'rule', 'wait', 'confirm', 'exam', 'handing', 'result'];

function openRealExam() {
  S.xt.real = {
    step: 'login',
    idCard: '',
    objectId: S.xt.objectId,
    ruleId: (BANKS.objects.find(o => o.objectId === S.xt.objectId) || {}).ruleId || 'R_STD',
    items: [], answers: {}, index: 0,
    left: 0, elapsed: 0, timer: null,
    running: false, done: false, submitTimes: 0,
    stat: null, score: 0
  };
  // 切到真实考场视图：隐藏所有普通视图，只显示考场
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.body.classList.add('xt-lock');
  const t = $('page-title'); if (t) t.textContent = '真实考场';
  const bk = $('btn-back'); if (bk) bk.classList.remove('on');
  const ba = $('btn-action'); if (ba) ba.classList.add('off');
  renderReal();
  const host = $('xt-real');
  if (host) { host.classList.add('on'); window.scrollTo(0, 0); }
}

function real() { return S.xt.real; }
function realRule() { return ruleOf(real() ? real().ruleId : S.xt.ruleId); }

function renderReal() {
  const r = real();
  if (!r) return;
  let host = $('xt-real');
  if (!host) {
    host = document.createElement('div');
    host.id = 'xt-real';
    host.className = 'xt-view';
    const main = document.querySelector('main');
    (main || document.body).appendChild(host);
  }
  host.replaceChildren();

  const card = document.createElement('div');
  card.className = 'xt-panel';
  host.appendChild(card);

  const close = () => {
    if (r.timer) clearInterval(r.timer);
    S.xt.real = null;
    host.classList.remove('on');
    document.body.classList.remove('xt-lock');
  };

  const head = document.createElement('div');
  head.className = 'xt-panel-h';
  head.innerHTML = '<b>🏛 本地真实考场</b>';
  const x = document.createElement('button');
  x.className = 'xt-close'; x.textContent = '✕';
  x.onclick = () => {
    if (r.running) {
      sheet('正在考试', (c2, m2) => {
        const p = document.createElement('div');
        p.style.cssText = 'font-size:13.5px;color:var(--text2);margin-bottom:16px';
        p.textContent = '退出后本次考试作废，且不计入成绩。确定退出？';
        const row = document.createElement('div');
        row.className = 'pfoot';
        const no = document.createElement('button');
        no.className = 'btn btn-default'; no.textContent = '继续考';
        no.onclick = () => m2.remove();
        const yes = document.createElement('button');
        yes.className = 'btn btn-primary'; yes.textContent = '退出';
        yes.style.background = 'var(--bad)';
        yes.onclick = () => { m2.remove(); close(); showView('exam'); };
        row.appendChild(no); row.appendChild(yes);
        c2.appendChild(p); c2.appendChild(row);
      });
    } else { close(); showView('exam'); }
  };
  head.appendChild(x);
  card.appendChild(head);

  // 进度条
  const idx = REAL_STEPS.indexOf(r.step);
  const bar = document.createElement('div');
  bar.className = 'xt-steps';
  REAL_STEPS.forEach((s, i) => {
    const dot = document.createElement('i');
    dot.className = (i < idx ? 'done' : i === idx ? 'cur' : '');
    dot.title = s;
    bar.appendChild(dot);
  });
  card.appendChild(bar);

  const body = document.createElement('div');
  body.className = 'xt-real-body';
  card.appendChild(body);

  const STEP = {
    login: renderStepLogin,
    face: renderStepFace,
    rule: renderStepRule,
    wait: renderStepWait,
    confirm: renderStepConfirm,
    exam: renderStepExam,
    handing: renderStepHanding,
    result: renderStepResult
  };
  (STEP[r.step] || renderStepLogin)(body, card, r, close);
}

function stepBtn(card, text, fn, cls) {
  const row = document.createElement('div');
  row.className = 'pfoot';
  row.style.marginTop = '14px';
  const b = document.createElement('button');
  b.className = 'btn ' + (cls || 'btn-primary');
  b.textContent = text;
  b.onclick = fn;
  row.appendChild(b);
  card.appendChild(row);
  return b;
}

function renderStepLogin(body, card, r, close) {
  body.innerHTML =
    '<div class="xt-step-t">① 身份验证</div>' +
    '<div class="xt-step-s">输入身份证号进入考场（本地模拟，不校验真实性）</div>' +
    '<input id="xt-idcard" class="xt-input" type="tel" inputmode="numeric" pattern="[0-9]*" ' +
      'autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" ' +
      'maxlength="18" placeholder="请输入身份证号（可点下方键盘）" value="' + esc(r.idCard || '') + '">' +
    '<div class="xt-keypad" id="xt-kp"></div>';

  const inp = $('xt-idcard');
  const kp = $('xt-kp');
  // 备用数字键盘：不依赖系统输入法，点一下就能输
  const keys = ['1','2','3','4','5','6','7','8','9','清除','0','⌫'];
  keys.forEach(k => {
    const b = document.createElement('button');
    b.textContent = k;
    if (k === '清除' || k === '⌫') b.className = 'k-fn';
    b.onclick = () => {
      if (k === '清除') inp.value = '';
      else if (k === '⌫') inp.value = inp.value.slice(0, -1);
      else if (inp.value.length < 18) inp.value += k;
      r.idCard = inp.value;
    };
    kp.appendChild(b);
  });
  // 允许系统键盘输入
  inp.addEventListener('input', () => {
    inp.value = inp.value.replace(/[^0-9Xx]/g, '').slice(0, 18);
    r.idCard = inp.value;
  });
  // 点击输入框主动唤起输入法
  inp.addEventListener('focus', () => {
    try { inp.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {}
  });

  stepBtn(card, '下一步 · 人脸核验', () => {
    const v = (inp.value || '').trim();
    if (v.length < 6) { toast('身份证号至少 6 位'); return; }
    r.idCard = v;
    r.step = 'face';
    renderReal();
  });
}

function renderStepFace(body, card, r, close) {
  body.innerHTML =
    '<div class="xt-step-t">② 人脸核验</div>' +
    '<div class="xt-face"><div class="xt-face-ring"></div><span>请正对屏幕</span></div>' +
    '<div class="xt-step-s" style="text-align:center">本地模拟核验，无需真实摄像头</div>';
  const b = stepBtn(card, '开始核验', () => {
    let n = 0;
    b.disabled = true;
    b.textContent = '核验中…';
    const t = setInterval(() => {
      n += 20;
      if (n >= 100) {
        clearInterval(t);
        b.textContent = '核验通过 ✓';
        setTimeout(() => { r.step = 'rule'; renderReal(); }, 400);
      } else b.textContent = '核验中 ' + n + '%';
    }, 180);
  });
}

function renderStepRule(body, card, r, close) {
  const rule = realRule();
  body.innerHTML =
    '<div class="xt-step-t">③ 考场规则</div>' +
    '<div class="xt-rule">' +
      '<div><span>考试科目</span><b>' + esc(subjName(S.subj)) + '</b></div>' +
      '<div><span>规则名称</span><b>' + esc(rule.ruleName) + '</b></div>' +
      '<div><span>总题量</span><b>' + (rule.allQuestionNum || '按范围') + ' 题</b></div>' +
      '<div><span>考试时长</span><b>' + (rule.totalTime ? rule.totalTime + ' 分钟' : '不限时') + '</b></div>' +
      '<div><span>满分 / 及格</span><b>' + rule.totalScore + ' / ' + passLineOf(S.subj) + '</b></div>' +
    '</div>' +
    '<div class="xt-step-s">只从「' + esc(subjName(S.subj)) + '」这一科抽题，不跨科。考试期间请勿退出。</div>' +
    '<label class="xt-agree"><input type="checkbox" id="xt-agree"> 我已阅读并同意遵守考场纪律</label>';
  stepBtn(card, '进入等待区', () => {
    if (!$('xt-agree').checked) { toast('请先勾选同意考场纪律'); return; }
    r.step = 'wait';
    renderReal();
  });
}

function renderStepWait(body, card, r, close) {
  body.innerHTML =
    '<div class="xt-step-t">④ 等待开始</div>' +
    '<div class="xt-rule">' +
      '<div><span>抽题方式</span><b>按章节 · 知识点比例</b></div>' +
      '<div><span>优先未抽</span><b>已抽 ' + drawnCount(S.subj) + ' / ' + book(S.subj).length + ' 题</b></div>' +
      '<div><span>当前轮次</span><b>第 ' + drawnRound(S.subj) + ' 轮</b></div>' +
    '</div>' +
    '<div class="xt-step-s">每个章节、每个知识点按题量比例抽；没抽过的优先，全库抽完一轮自动进入下一轮。</div>';
  stepBtn(card, '开始抽题', async () => {
    try {
      const rule = realRule();
      const want = rule.allQuestionNum || book(S.subj).length;
      const pool = await pickByChapter(S.subj, want);   // 按章节/知识点比例分层抽
      if (!pool.length) { toast('题库为空，无法抽题'); return; }
      // 兜底去重
      const seen = new Set(); const uniq = [];
      pool.forEach(it => {
        const kk = it.k + '|' + it.i;
        if (seen.has(kk)) return;
        seen.add(kk); uniq.push(it);
      });
      r.items = buildExamItems(uniq);
      r.unitTotal = r.items.length ? (r.items[r.items.length-1].u + 1) : 0;
      r.answers = {}; r.index = 0;
      r.left = rule.totalTime ? rule.totalTime * 60 : 0;
      r.countUp = !rule.totalTime;
      r.elapsed = 0;
      r.step = 'confirm';
      renderReal();
    } catch (e) { toast(e.message); }
  });
}

/* ============================================================
 * 分层抽题：按章节 / 知识点（小节）题量比例抽
 * 规则：
 *   1. 每个章节按其题量占比分配名额（最大余额法，保证总数精确）
 *   2. 章节内按小节题量占比再分配名额
 *   3. 每组内优先抽「从没抽到过的」，抽完一轮再进入下一轮
 *      —— 记录在 S.settings.xt.drawn[subjectKey] = {qid: 轮次}
 * ============================================================ */
function drawnMap(key) {
  const xt = S.settings.xt || (S.settings.xt = {});
  if (!xt.drawn) xt.drawn = {};
  if (!xt.drawn[key]) xt.drawn[key] = {};
  return xt.drawn[key];
}
function drawnRound(key) {
  const xt = S.settings.xt || {};
  return (xt.round && xt.round[key]) || 1;
}
function bumpRound(key) {
  const xt = S.settings.xt || (S.settings.xt = {});
  if (!xt.round) xt.round = {};
  xt.round[key] = (xt.round[key] || 1) + 1;
  return xt.round[key];
}
/* 已抽过多少题 */
function drawnCount(key) {
  const dm = drawnMap(key);
  return Object.keys(dm).length;
}

/* 最大余额法分配名额 */
function allocate(groups, total) {
  // groups: [{key, items:[]}] → 返回 Map(key -> n)
  const sum = groups.reduce((s, g) => s + g.items.length, 0);
  const out = new Map();
  if (!sum) return out;
  const raw = groups.map(g => ({ key: g.key, v: g.items.length / sum * total }));
  let used = 0;
  raw.forEach(r => { const n = Math.floor(r.v); out.set(r.key, n); used += n; });
  const rest = total - used;
  if (rest > 0) {
    raw.slice()
      .sort((a, b) => (b.v - Math.floor(b.v)) - (a.v - Math.floor(a.v)))
      .slice(0, rest)
      .forEach(r => out.set(r.key, (out.get(r.key) || 0) + 1));
  }
  return out;
}

/* 从一组题里按「未抽过优先 + 轮次」取 n 道 */
function pickFromGroup(items, n, dm, round) {
  if (n <= 0 || !items.length) return [];
  const never = [], older = [];
  items.forEach(it => {
    const r = dm[it.i];
    if (r === undefined) never.push(it);
    else if (r < round) older.push(it);
  });
  // 优先从没抽过的
  const a = shuffle(never);
  const b = shuffle(older);
  // 都不够就用剩下的（当前轮的）
  const c = shuffle(items.filter(it => dm[it.i] === round));
  return a.concat(b, c).slice(0, n);
}

/* 分层抽题主函数 */
async function pickByChapter(key, want) {
  await loadSubject(key);
  const all = book(key);
  if (!all.length) return [];
  const dm = drawnMap(key);
  let round = drawnRound(key);

  // ① 按章节分组
  const chMap = new Map();
  all.forEach(q => {
    if (!q || !q.i) return;
    const c = q.ch || '未分章';
    if (!chMap.has(c)) chMap.set(c, []);
    chMap.get(c).push(q);
  });
  const chGroups = [...chMap.entries()].map(([c, items]) => ({ key: c, items }));

  // ② 章节名额分配
  const quota = allocate(chGroups, Math.min(want, all.length));

  // ③ 章节内按小节分
  const picked = [];
  chGroups.forEach(cg => {
    const n = quota.get(cg.key) || 0;
    if (!n) return;
    const secMap = new Map();
    cg.items.forEach(q => {
      const s = q.sec || '未分节';
      if (!secMap.has(s)) secMap.set(s, []);
      secMap.get(s).push(q);
    });
    const secGroups = [...secMap.entries()].map(([s, items]) => ({ key: s, items }));
    const sq = allocate(secGroups, n);
    secGroups.forEach(sg => {
      const sn = sq.get(sg.key) || 0;
      const got = pickFromGroup(sg.items, sn, dm, round);
      got.forEach(q => picked.push({ k: key, i: q.i }));
    });
  });

  // ④ 名额没凑够（某些小节题少）就从全库补，仍优先未抽
  if (picked.length < want) {
    const used = new Set(picked.map(p => p.i));
    const rest = all.filter(q => q && q.i && !used.has(q.i));
    const extra = pickFromGroup(rest, want - picked.length, dm, round);
    extra.forEach(q => picked.push({ k: key, i: q.i }));
  }

  // ⑤ 标记为已抽（本轮）
  picked.forEach(p => { dm[p.i] = round; });

  // ⑥ 全场都抽过了 → 进位到下一轮
  const covered = all.every(q => q && dm[q.i] !== undefined);
  if (covered) bumpRound(key);

  save();
  return picked;
}

async function buildPool(objectId, bankKey, preferUnseen) {
  // 兼容旧调用：返回分好层的池（不标记轮次）
  const key = bankKey || S.subj;
  await loadSubject(key);
  const u = userOf(key);
  const seen = new Set();
  const fresh = [];
  const done = [];
  book(key).forEach(q => {
    if (!q || !q.i || seen.has(q.i)) return;
    seen.add(q.i);
    const it = { k: key, i: q.i };
    if (u.answers && u.answers[q.i]) done.push(it);
    else fresh.push(it);
  });
  if (preferUnseen) return fresh.concat(shuffle(done));
  return fresh.concat(done);
}

function renderStepConfirm(body, card, r, close) {
  const rule = realRule();
  body.innerHTML =
    '<div class="xt-step-t">⑤ 确认进入考场</div>' +
    '<div class="xt-rule">' +
      '<div><span>考试科目</span><b>' + esc(subjName(S.subj)) + '</b></div>' +
      '<div><span>已抽题量</span><b>' + r.items.length + ' 题</b></div>' +
      '<div><span>限时</span><b>' + (rule.totalTime ? rule.totalTime + ' 分钟' : '不限时（计时）') + '</b></div>' +
    '</div>' +
    '<div class="xt-step-s">点击开始后立即计时，中途退出成绩作废。</div>';
  stepBtn(card, '开始考试', () => {
    r.running = true;
    r.step = 'exam';
    saveRealState();
    r.startAt = Date.now();
    if (r.timer) clearInterval(r.timer);
    r.timer = setInterval(() => {
      if (!r.running) return;
      r.elapsed++;
      if (r.countUp) r.left = r.elapsed;
      else {
        r.left--;
        if (r.left <= 0) { r.left = 0; submitReal(true); return; }
      }
      const t = $('xt-timer');
      if (t) t.textContent = fmtTime(r.left);
    }, 1000);
    renderReal();
  });
}

/* ===== 关联题(气象传真图)：组信息缓存 + 抽题单元化 ===== */
function xtGroupOf(key, qi){
  if(!xtGroupOf._c || xtGroupOf._k !== key){
    const all = book(key);
    const gmap = {};
    all.forEach(q=>{ if(q && q.g){ (gmap[q.g] = gmap[q.g] || []).push(q); } });
    const idx = {};
    Object.keys(gmap).forEach(g=>{
      const arr = gmap[g].slice().sort((a,b)=>(a.gi||0)-(b.gi||0));
      const imgs = [];
      const re = /\[\[IMG:([^\]]+)\]\]/g; let m, stem = (arr[0] && arr[0].q) || '';
      while((m = re.exec(stem))) if(imgs.indexOf(m[1]) < 0) imgs.push(m[1]);
      arr.forEach((q,i)=>{ idx[q.i] = {gid:g, idx:i+1, total:arr.length, ids:arr.map(x=>x.i), imgs:imgs}; });
    });
    xtGroupOf._c = idx; xtGroupOf._k = key;
  }
  return xtGroupOf._c[qi] || null;
}
/* 抽到的小题单元化：同 q.g 归一组(占1题位，补齐整组)；单题各自成组
   返回展开后小题序列，每项带 u=单元序号（组内连续、u 相同） */
function buildExamItems(list){
  const byG = {};
  book(S.subj).forEach(q=>{ if(q && q.g){ (byG[q.g] = byG[q.g] || []).push(q); } });
  const seenG = {}, seenI = {}, units = [];
  list.forEach(it=>{
    const q = getQ(it.k, it.i); if(!q) return;
    if(q.g){
      if(seenG[q.g]) return; seenG[q.g] = 1;
      const arr = (byG[q.g] || [q]).slice().sort((a,b)=>(a.gi||0)-(b.gi||0));
      units.push({ k: it.k, qs: arr });
    } else {
      if(seenI[q.i]) return; seenI[q.i] = 1;
      units.push({ k: it.k, qs: [q] });
    }
  });
  const items = [];
  units.forEach((u, ui)=> u.qs.forEach(q=> items.push({ k: u.k, i: q.i, u: ui })));
  return items;
}
function renderStepExam(body, card, r, close) {
  const it = r.items[r.index];
  if (!it) { r.step = 'handing'; renderReal(); return; }
  const q = getQ(it.k, it.i);
  if (!q) { r.index++; renderReal(); return; }
  const kk = it.k + '|' + it.i;
  const picked = r.answers[kk];
  const grp = xtGroupOf(it.k, q.i);
  const unitTotal = r.unitTotal || r.items.length;
  const unitNo = (it.u || 0) + 1;

  body.innerHTML =
    '<div class="xt-exam-head">' +
      '<span>第 ' + unitNo + ' / ' + unitTotal + ' 题</span>' +
      '<span class="xt-timer-o" id="xt-timer">' + fmtTime(r.left) + '</span>' +
    '</div>' +
    '<div class="gfig" id="xt-fig"></div>' +
    '<div class="qcard"><div class="qmeta"><span class="qno">' +
      (grp ? ('关联题 ' + grp.idx + '/' + grp.total) : (q.n ? '第 ' + q.n + ' 题' : '')) + ' · ' + esc(subjName(it.k)) +
    '</span></div><div class="rich" id="xt-q"></div></div>' +
    '<div class="gdots" id="xt-dots"></div>' +
    '<div class="options" id="xt-opts"></div>';

  // 顶部组图（sticky）
  const figBox = A.$('xt-fig');
  if (figBox) {
    if (grp && grp.imgs && grp.imgs.length) {
      grp.imgs.forEach((name, i) => {
        const f = document.createElement('figure');
        const im = document.createElement('img');
        im.src = 'images/' + name; im.alt = ''; im.loading = 'lazy'; im.style.cursor = 'zoom-in';
        const tg = document.createElement('span'); tg.className = 'tag'; tg.textContent = '图' + (i + 1);
        f.appendChild(im); f.appendChild(tg); figBox.appendChild(f);
      });
    }
  }
  // 题干：关联题显示小题问句
  if (grp && q.sm) {
    const st = (q.q || '').replace(/\[\[IMG:[^\]]+\]\]/g, '').trim();
    A.$('xt-q').innerHTML =
      (st ? '<span class="gstem">' + esc(st) + '</span>' : '') +
      '<b>第 ' + grp.idx + ' 小题：</b>' + A.rich(q.sm);
  } else {
    A.$('xt-q').innerHTML = A.rich(q.q);
  }
  // 下方 1~10 小题切换
  const dotsBox = A.$('xt-dots');
  if (dotsBox && grp) {
    grp.ids.forEach((gid, gi) => {
      const pos = r.items.findIndex(x => x.i === gid);
      if (pos < 0) return;
      const b = document.createElement('button');
      const answered = !!r.answers[r.items[pos].k + '|' + r.items[pos].i];
      if ((gi + 1) === grp.idx) b.className = 'cur';
      else if (answered) b.className = 'ans';
      b.textContent = gi + 1;
      b.onclick = () => { r.index = pos; renderReal(); window.scrollTo(0, 0); };
      dotsBox.appendChild(b);
    });
  }
  // 滑动手势：滑图区=跳过整道题(整组)；滑题干/小题条=组内切小题
  let _sx = 0, _sy = 0, _st = 0;
  const _start = (e) => { const t = e.changedTouches[0]; _sx = t.clientX; _sy = t.clientY; _st = Date.now(); };
  const _getdx = (e) => {
    const t = e.changedTouches[0];
    const dx = t.clientX - _sx, dy = t.clientY - _sy;
    if (Date.now() - _st > 600) return null;
    if (Math.abs(dx) < 55 || Math.abs(dy) > Math.abs(dx) * 0.9) return null;
    return dx;
  };
  const _step = (dir) => {
    if (dir > 0) { if (r.index < r.items.length - 1) { r.index++; renderReal(); window.scrollTo(0, 0); } }
    else { if (r.index > 0) { r.index--; renderReal(); window.scrollTo(0, 0); } }
  };
  const _jumpUnit = (dir) => {
    const cur = r.items[r.index]; if (!cur) return;
    const cu = cur.u || 0; let target = -1;
    if (dir > 0) { for (let i = r.index + 1; i < r.items.length; i++) { if ((r.items[i].u || 0) > cu) { target = i; break; } } }
    else { for (let i = r.index - 1; i >= 0; i--) { if ((r.items[i].u || 0) < cu) { let tu = r.items[i].u || 0; let j = i; while (j > 0 && (r.items[j-1].u || 0) === tu) j--; target = j; break; } } }
    if (target >= 0) { r.index = target; renderReal(); window.scrollTo(0, 0); }
  };
  const _figEl = A.$('xt-fig');
  if (_figEl) {
    _figEl.addEventListener('touchstart', _start, { passive: true });
    _figEl.addEventListener('touchend', (e) => { const dx = _getdx(e); if (dx === null) return; _jumpUnit(dx < 0 ? 1 : -1); }, { passive: true });
  }
  [A.$('xt-q'), A.$('xt-dots')].forEach(el => {
    if (el) {
      el.addEventListener('touchstart', _start, { passive: true });
      el.addEventListener('touchend', (e) => { const dx = _getdx(e); if (dx === null) return; _step(dx < 0 ? 1 : -1); }, { passive: true });
    }
  });
  const box = $('xt-opts');
  ARR.forEach((L, i) => {
    const b = document.createElement('button');
    b.className = 'option' + (picked === L ? ' picked' : '');
    b.innerHTML = '<span class="letter">' + L + '</span><span class="content">' +
      (A.rich(q.o[i] || '') || '<span style="opacity:.5">—</span>') + '</span>';
    b.onclick = () => {
      if (!r.running) return;
      if (r.answers[kk] === L) delete r.answers[kk];
      else r.answers[kk] = L;
      // 答完立刻跳下一题（不等待，速度优先）
      if (r.answers[kk]) {
        const snapIndex = r.index, snapTotal = r.items.length;
        if (snapIndex < snapTotal - 1) {
          r.index++;
          renderReal();
          window.scrollTo(0, 0);
          return;
        }
      }
      renderReal();
    };
    box.appendChild(b);
  });

  const foot = document.createElement('div');
  foot.className = 'pfoot';
  foot.style.marginTop = '14px';
  const prev = document.createElement('button');
  prev.className = 'btn btn-default'; prev.textContent = '上一题';
  prev.disabled = r.index === 0;
  prev.onclick = () => { if (r.index > 0) { r.index--; renderReal(); } };
  const cardB = document.createElement('button');
  cardB.className = 'btn btn-default'; cardB.textContent = '答题卡';
  cardB.onclick = openRealCard;
  const next = document.createElement('button');
  next.className = 'btn btn-default';
  next.textContent = r.index === r.items.length - 1 ? '最后一题' : '下一题';
  next.onclick = () => {
    if (r.index < r.items.length - 1) { r.index++; renderReal(); }
    else toast('已经是最后一题');
  };
  const fin = document.createElement('button');
  fin.className = 'btn btn-primary'; fin.textContent = '交卷';
  fin.style.flex = '.8';
  fin.onclick = () => confirmSubmitReal();
  foot.appendChild(prev); foot.appendChild(cardB); foot.appendChild(next); foot.appendChild(fin);
  card.appendChild(foot);
}

function openRealCard() {
  const r = real(); if (!r) return;
  const umap = {};
  r.items.forEach((it, i) => {
    const ui = it.u || 0;
    if (!umap[ui]) umap[ui] = { first: i, idxList: [] };
    umap[ui].idxList.push(i);
  });
  const ukeys = Object.keys(umap).map(Number).sort((a, b) => a - b);
  const totalUnits = ukeys.length;
  let answeredUnits = 0;
  ukeys.forEach(ui => {
    if (umap[ui].idxList.some(i => r.answers[r.items[i].k + '|' + r.items[i].i])) answeredUnits++;
  });
  A.sheet('答题卡 · 已答 ' + answeredUnits + ' / ' + totalUnits, (c, m) => {
    const grid = document.createElement('div');
    grid.className = 'card-grid';
    ukeys.forEach((ui, order) => {
      const u = umap[ui];
      const last = u.idxList[u.idxList.length - 1];
      const isCur = (r.index >= u.first && r.index <= last);
      const anyAns = u.idxList.some(i => r.answers[r.items[i].k + '|' + r.items[i].i]);
      const b = document.createElement('button');
      b.className = (anyAns ? 'ans' : '') + (isCur ? ' cur' : '');
      b.textContent = order + 1;
      b.onclick = () => { r.index = u.first; m.remove(); renderReal(); };
      grid.appendChild(b);
    });
    c.appendChild(grid);
  });
}

function confirmSubmitReal() {
  const r = real(); if (!r) return;
  const blank = r.items.filter(it => !r.answers[it.k + '|' + it.i]).length;
  if (blank) {
    A.sheet('还有 ' + blank + ' 题没答', (c, m) => {
      const p = document.createElement('div');
      p.style.cssText = 'font-size:13.5px;color:var(--text2);margin-bottom:16px';
      p.textContent = '未作答按 0 分算。确定现在交卷？';
      const row = document.createElement('div');
      row.className = 'pfoot';
      const no = document.createElement('button');
      no.className = 'btn btn-default'; no.textContent = '继续答题';
      no.onclick = () => m.remove();
      const yes = document.createElement('button');
      yes.className = 'btn btn-primary'; yes.textContent = '交卷';
      yes.onclick = () => { m.remove(); submitReal(false); };
      row.appendChild(no); row.appendChild(yes);
      c.appendChild(p); c.appendChild(row);
    });
  } else submitReal(false);
}

/* ================= 真实考场续存 ================= */
function saveRealState(){
  const r = (typeof real === 'function') ? real() : null;
  if(!r || r.step !== 'exam' || !r.running || !r.items || !r.items.length){ _lsDel(XRKEY); return; }
  _lsSet(XRKEY, JSON.stringify({
    objectId: r.objectId, ruleId: r.ruleId, items: r.items, index: r.index,
    answers: r.answers || {}, left: r.left, elapsed: r.elapsed, countUp: !!r.countUp,
    startAt: r.startAt || Date.now()
  }));
}
function clearRealState(){ _lsDel(XRKEY); }

async function resumeRealExam(d){
  if(!d || !d.items || !d.items.length){ clearRealState(); return; }
  const ks = Array.from(new Set((d.items || []).map(x=>x.k)));
  for(const k of ks){ try{ await loadSubject(k); }catch(_){} }
  S.xt.real = {
    step: 'exam', idCard: '', objectId: d.objectId || S.xt.objectId,
    ruleId: d.ruleId || S.xt.ruleId, items: d.items, answers: d.answers || {},
    index: d.index || 0, left: d.left, elapsed: d.elapsed || 0, countUp: !!d.countUp,
    startAt: d.startAt || Date.now(), running: true, done: false, submitTimes: 0,
    stat: null, score: 0, timer: null
  };
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.body.classList.add('xt-lock');
  const t = A.$('page-title'); if (t) t.textContent = '真实考场';
  const bk = A.$('btn-back'); if (bk) bk.classList.remove('on');
  const ba = A.$('btn-action'); if (ba) ba.classList.add('off');
  const r = S.xt.real;
  r.timer = setInterval(() => {
    if (!r.running) return;
    r.elapsed++;
    if (r.countUp) r.left = r.elapsed;
    else { r.left--; if (r.left <= 0) { r.left = 0; submitReal(true); return; } }
    const el = A.$('xt-timer');
    if (el) el.textContent = fmtTime(r.left);
  }, 1000);
  renderReal();
  const host = A.$('xt-real');
  if (host) { host.classList.add('on'); window.scrollTo(0, 0); }
  saveRealState();
}

function tryResumeReal(){
  const raw = _lsGet(XRKEY);
  if(!raw) return false;
  let d = null;
  try{ d = JSON.parse(raw); }catch(_){ clearRealState(); return false; }
  if(!d || !d.items || !d.items.length){ clearRealState(); return false; }
  const answered = Object.keys(d.answers || {}).length;
  const total = d.items.length;
  const show = d.countUp ? fmtTime(d.elapsed || 0) : fmtTime(d.left || 0);
  showResumeBox('继续上次的真实考场',
    '上次未交卷 · 还剩 ' + show + ' · 已答 ' + answered + ' / ' + total + ' 题',
    ()=>{ resumeRealExam(d); },
    ()=>{ clearRealState(); toast('已放弃上次考试'); });
  return true;
}

function submitReal(auto) {
  const r = real(); if (!r || !r.running) return;
  if (r.submitTimes > 0) return;      // 防重复交卷
  r.submitTimes++;
  clearRealState();
  r.running = false;
  if (r.timer) { clearInterval(r.timer); r.timer = null; }
  r.step = 'handing';
  renderReal();
  setTimeout(() => doScoreReal(auto), 600);
}

function doScoreReal(auto) {
  const r = real(); if (!r) return;
  let right = 0, wrong = 0, blank = 0;
  const ustat = {};
  r.items.forEach(it => {
    const q = getQ(it.k, it.i); if (!q) return;
    const kk = it.k + '|' + it.i;
    const p = r.answers[kk];
    const ui = it.u || 0;
    if (!ustat[ui]) ustat[ui] = { total: 0, correct: 0, answered: 0 };
    ustat[ui].total++;
    const u = userOf(it.k);
    if (p) {
      ustat[ui].answered++;
      const ok = p === q.a;
      u.answers[q.i] = { p, ok, t: Date.now() };
      if (ok) { ustat[ui].correct++; if (S.settings.autoRemove) delete u.wrong[q.i]; }
      else {
        const w = u.wrong[q.i] || { c: 0, t: 0 };
        w.c = (w.c || 0) + 1; w.t = Date.now();
        u.wrong[q.i] = w;
      }
    }
  });
  Object.keys(ustat).forEach(ui => {
    const s = ustat[ui];
    if (s.answered === 0) blank++;
    else if (s.correct === s.total) right++;
    else wrong++;
  });
  const rule = realRule();
  const total = Object.keys(ustat).length;
  const rate = total ? right / total : 0;
  // 按规则折算百分制（满分 100）
  const score = Math.round(rate * rule.totalScore * 10) / 10;
  // 及格线按科目：避碰 90，其余 80
  const pass = passLineOf(S.subj);
  r.stat = { right, wrong, blank, total };
  r.score = score;
  r.pass = score >= pass;
  r.passLine = pass;
  r.done = true;
  r.step = 'result';

  A.logDay(right + wrong);
  S.history.push({
    t: Date.now(),
    scope: 'real',
    name: '真实考场 · ' + ((BANKS.objects.find(o => o.objectId === r.objectId) || {}).objectName || ''),
    right, total, used: r.elapsed,
    score, pass: r.pass, ruleId: r.ruleId
  });
  if (S.history.length > 30) S.history = S.history.slice(-30);
  save();
  toast(auto ? '时间到，已自动交卷' : '已交卷');
  renderReal();
}

function renderStepHanding(body, card, r, close) {
  body.innerHTML =
    '<div class="xt-step-t">⑦ 交卷中</div>' +
    '<div class="xt-wait"><span class="ai-spin"></span> 正在判分…</div>';
}

function renderStepResult(body, card, r, close) {
  const st = r.stat || { right: 0, wrong: 0, blank: 0, total: r.items.length };
  const rule = realRule();
  const pass = r.passLine || passLineOf(S.subj);
  body.innerHTML =
    '<div class="xt-step-t">⑧ 成绩单 · ' + esc(subjName(S.subj)) + '</div>' +
    '<div class="xt-score ' + (r.pass ? 'ok' : 'bad') + '">' + r.score + '<small>分</small></div>' +
    '<div class="xt-pass">' + (r.pass ? '✓ 合格（及格线 ' + pass + ' 分）' : '✗ 未合格（及格线 ' + pass + ' 分）') + '</div>' +
    '<div class="result-grid">' +
      '<div><div class="k">总题数</div><div class="v">' + st.total + '</div></div>' +
      '<div><div class="k">答对</div><div class="v">' + st.right + '</div></div>' +
      '<div><div class="k">答错</div><div class="v">' + st.wrong + '</div></div>' +
      '<div><div class="k">未答</div><div class="v">' + st.blank + '</div></div>' +
      '<div><div class="k">用时</div><div class="v">' + fmtTime(r.elapsed) + '</div></div>' +
      '<div><div class="k">正确率</div><div class="v">' + Math.min(pct(st.right, st.total), 100) + '%</div></div>' +
    '</div>';

  const row = document.createElement('div');
  row.className = 'pfoot';
  row.style.marginTop = '14px';
  const rev = document.createElement('button');
  rev.className = 'btn btn-default'; rev.textContent = '逐题回顾';
  rev.onclick = () => {
    const items = r.items.map(it => {
      const q = getQ(it.k, it.i);
      return q ? { k: it.k, q } : null;
    }).filter(Boolean);
    const reviewMap = {};
    r.items.forEach(it => { reviewMap[it.k + '|' + it.i] = r.answers[it.k + '|' + it.i] || ''; });
    S.practice = { key: S.subj, mode: 'review', items, index: 0, reveal: {}, order: {}, review: reviewMap };
    close();
    showView('practice');
  };
  const again = document.createElement('button');
  again.className = 'btn btn-primary'; again.textContent = '再来一次';
  again.onclick = () => { close(); openRealExam(); };
  row.appendChild(rev); row.appendChild(again);
  card.appendChild(row);
}

/* ============================================================
 * 试卷回看模式（paperLookBackType：0 查看试卷 / 1 查看未做 / 2 只看错题）
 * ============================================================ */
const LOOKBACK_NAME = { 0: '查看试卷', 1: '查看未做', 2: '只看错题' };

function openLookBack(items, answers) {
  A.sheet('试卷回看', (c, m) => {
    [0, 1, 2].forEach(t => {
      const b = document.createElement('button');
      b.className = 'subj-row';
      b.innerHTML = '<span>' + LOOKBACK_NAME[t] + '</span><span class="ar">›</span>';
      b.onclick = () => { m.remove(); startLookBack(items, answers, t); };
      c.appendChild(b);
    });
  });
}

function startLookBack(items, answers, type) {
  let list = items.slice();
  if (type === 1) {
    list = list.filter(it => !answers[it.k + '|' + it.i]);
  } else if (type === 2) {
    list = list.filter(it => {
      const q = getQ(it.k, it.i);
      const p = answers[it.k + '|' + it.i];
      return q && p && p !== q.a;
    });
  }
  if (!list.length) { toast('该分类下没有题目'); return; }
  const ps = list.map(it => {
    const q = getQ(it.k, it.i);
    return q ? { k: it.k, q } : null;
  }).filter(Boolean);
  const rv = {};
  list.forEach(it => { rv[it.k + '|' + it.i] = answers[it.k + '|' + it.i] || ''; });
  S.practice = {
    key: S.subj, mode: 'review', items: ps, index: 0,
    reveal: {}, order: {}, review: rv
  };
  showView('practice');
}

/* ============================================================
 * 挂载
 * ============================================================ */
function mount() {
  // 拦截 showView：任何普通视图切换都先关掉真实考场，避免两层叠加
  if (!window.__xtShowPatched) {
    window.__xtShowPatched = true;
    const host0 = () => $('xt-real');
    const origShow = A.showView;
    // 包一层：先收掉真实考场，再走原逻辑
    window.__xtShowWrap = function (name) {
      const h = host0();
      if (h && h.classList.contains('on')) {
        const r = real();
        if (r && r.running) { toast('考试进行中，请先交卷或退出'); return; }
        if (r && r.timer) clearInterval(r.timer);
        S.xt.real = null;
        h.classList.remove('on');
      }
      document.body.classList.remove('xt-lock');
      origShow(name);
    };
  }

  // 物理返回键：真实考场开着时先关它
  if (!window.__xtBackHooked) {
    window.__xtBackHooked = true;
    document.addEventListener('backbutton', (e) => {
      const host = $('xt-real');
      if (host && host.classList.contains('on')) {
        e.preventDefault();
        const r = real();
        if (r && r.running) { toast('考试进行中，请用右上角交卷或退出'); return; }
        if (r) { if (r.timer) clearInterval(r.timer); S.xt.real = null; }
        host.classList.remove('on');
        document.body.classList.remove('xt-lock');
        showView('exam');
      }
    }, false);
  }
  // 考试页新增「真实考场」入口
  const setup = $('exam-setup');
  if (setup && !$('xt-real-entry')) {
    const box = document.createElement('div');
    box.id = 'xt-real-entry';
    box.className = 'xt-card';
    box.style.marginTop = '14px';
    box.innerHTML =
      '<div class="xt-card-h"><span>🏛 本地真实考场</span><span class="xt-more">完整流程 ›</span></div>' +
      '<div class="xt-step-s">身份证验证 · 人脸核验 · 考场纪律 · 规则抽题 · 断点续考</div>';
    const btn = document.createElement('button');
    btn.className = 'btn btn-primary';
    btn.style.width = '100%';
    btn.style.marginTop = '10px';
    btn.textContent = '进入真实考场';
    btn.onclick = openRealExam;
    box.appendChild(btn);
    const cfg = $('exam-config-panel');
    if (cfg && cfg.parentNode === setup) setup.insertBefore(box, cfg);
    else setup.appendChild(box);
  }

  // 首屏扩展卡
  renderXtHome();

  // 每次切回首页/考试页时刷新
  const origShow = window.__xtOrigShow;
  if (!origShow) {
    window.__xtOrigShow = true;
    const view = $('view-home');
    if (view) {
      const ob = new MutationObserver(() => {
        if (view.classList.contains('active')) renderXtHome();
      });
      ob.observe(view, { attributes: true, attributeFilter: ['class'] });
    }
    const ev = $('view-exam');
    if (ev) {
      const ob2 = new MutationObserver(() => {
        if (ev.classList.contains('active')) mount();
      });
      ob2.observe(ev, { attributes: true, attributeFilter: ['class'] });
    }
  }
}

window.__XT = {
  openBankPicker, openRealExam, openLookBack, startLookBack,
  renderXtHome, BANKS, banksOfGroup, ruleOf, real, REAL_STEPS,
  state: S.xt,
  close: function () {
    const h = $('xt-real');
    const r = real();
    if (r && r.timer) clearInterval(r.timer);
    S.xt.real = null;
    if (h) h.classList.remove('on');
    document.body.classList.remove('xt-lock');
  }
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(mount, 80));
} else setTimeout(mount, 80);

})();