// 小高学三副 · 离线刷题引擎 v3
(()=>{
'use strict';

const META = window.QB_META || {subjects:[], total:0};
const DKEY = 'tm3';
const ARR = ['A','B','C','D'];
const $ = id => document.getElementById(id);

/* ================= 状态 ================= */
const S = {
  subj: (META.subjects[0]||{}).key || 'management',
  data: {},            // key -> 题目数组
  idx: {},             // key -> Map(id -> q)
  user: {},            // key -> {answers:{},wrong:{},fav:[],notes:{}}
  settings: {dark:false, eye:false, autoNext:true, examAutoNext:true, shuffleOpt:false, autoRemove:true, hideWrong:false, crossWrong:false, autoTts:false, fs:15, rate:1, voice:'phone', dailyGoal:500, examDays:0, examBase:''},
  searchScope:'cur',
  practice:null,
  exam:null,
  examCfg:{count:160, min:150, scope:'cur'},
  wrongFilter:'all',
  ovFilter:'all',
  lastPractice:null,
  lastBySubj:{}   /* 科目 -> 上次答题位置 {key,mode,items,index} */,
  log:{},        // 'YYYY-MM-DD' -> 当日答题数
  history:[],    // 考试历史
  blocked:{},    // 科目 -> 被屏蔽章节索引数组（章节练习/考试抽题都跳过）
  sets:[]        // 自选题库 [{id,name,items:[{k,i}],t}]
};

const subjMeta = k => META.subjects.find(s=>s.key===k);
const subjName = k => (subjMeta(k)||{}).name || k;

let ttsMode = null;      // 朗读中：'q' 读题 | 'a' 读解析 | null
let ttsSeq = 0;          // 朗读序号，切题时作废旧朗读

function userOf(k){
  if(!S.user[k]) S.user[k] = {answers:{}, wrong:{}, fav:[], notes:{}};
  const u = S.user[k];
  if(!u.answers) u.answers = {};
  if(!u.wrong) u.wrong = {};
  if(!Array.isArray(u.fav)) u.fav = [];
  if(!u.notes) u.notes = {};
  return u;
}

/* ================= 存取 ================= */
let saveTimer = null;
/* ================= 考试续存（重启/退出后能继续） ================= */
const EXKEY = 'sfx_local_v1';
const XRKEY = 'sfx_real_v1';

function _lsGet(k){ try{ return localStorage.getItem(k); }catch(_){ return null; } }
function _lsSet(k,v){ try{ localStorage.setItem(k,v); return true; }catch(_){ return false; } }
function _lsDel(k){ try{ localStorage.removeItem(k); }catch(_){} }

function saveExamState(){
  const e = S.exam;
  if(!e || !e.running || !e.items || !e.items.length){ _lsDel(EXKEY); return; }
  _lsSet(EXKEY, JSON.stringify({
    items: e.items, index: e.index, answers: e.answers || {},
    left: e.left, elapsed: e.elapsed, countUp: !!e.countUp,
    unitTotal: e.unitTotal || e.items.length, scope: e.scope || 'cur',
    startAt: e.startAt || Date.now()
  }));
}
function clearExamState(){ _lsDel(EXKEY); }

function showResumeBox(title, sub, onGo, onDrop){
  if(document.getElementById('resume-mask')) return;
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
  b1.onclick = ()=>{ m.remove(); try{ onGo && onGo(); }catch(err){ console.warn(err); } };
  b2.onclick = ()=>{ m.remove(); try{ onDrop && onDrop(); }catch(err){ console.warn(err); } };
  row.appendChild(b1); row.appendChild(b2);
  c.appendChild(t); c.appendChild(s); c.appendChild(row);
  m.appendChild(c);
  document.body.appendChild(m);
}

async function resumeLocalExam(d){
  if(!d || !d.items || !d.items.length){ clearExamState(); return; }
  try{ if(window.__AUTOBAK) window.__AUTOBAK.snapshot('resumeExam'); }catch(_){}
  const ks = Array.from(new Set(d.items.map(x=>x.k)));
  for(const k of ks){ try{ await loadSubject(k); }catch(_){} }
  S.exam = {
    items: d.items, unitTotal: d.unitTotal || d.items.length, index: d.index || 0,
    answers: d.answers || {}, running: true, done: false,
    left: d.left, countUp: !!d.countUp, elapsed: d.elapsed || 0,
    timer: null, score: 0, scope: d.scope || 'cur', startAt: d.startAt || Date.now()
  };
  $('exam-setup').classList.add('hide');
  $('exam-doing').classList.remove('hide');
  $('exam-result').classList.add('hide');
  clearInterval(S.exam.timer);
  S.exam.timer = setInterval(tickExam, 1000);
  showView('exam');
  renderExam();
  window.scrollTo(0,0);
  saveExamState();
}

function tryResumeLocal(){
  const raw = _lsGet(EXKEY);
  if(!raw) return false;
  let d = null;
  try{ d = JSON.parse(raw); }catch(_){ clearExamState(); return false; }
  if(!d || !d.items || !d.items.length){ clearExamState(); return false; }
  const answered = Object.keys(d.answers || {}).length;
  const total = d.unitTotal || d.items.length;
  const show = d.countUp ? fmtTime(d.elapsed || 0) : fmtTime(d.left || 0);
  showResumeBox('继续上次的模拟考试',
    '上次未交卷 · 还剩 ' + show + ' · 已答 ' + answered + ' / ' + total + ' 题',
    ()=>{ resumeLocalExam(d); },
    ()=>{ clearExamState(); toast('已放弃上次考试'); });
  return true;
}

/* 把全局 lastPractice 收进「按科目」表：所有写 lastPractice 的地方都自动被收录 */
function syncLastBySubj(){
  const lp = S.lastPractice;
  if(!lp || !lp.key || !Array.isArray(lp.items) || !lp.items.length) return;
  if(!S.lastBySubj) S.lastBySubj = {};
  S.lastBySubj[lp.key] = {key:lp.key, mode:lp.mode, items:lp.items, index:lp.index||0, chap:lp.chap||''};
}
function save(){
  clearTimeout(saveTimer);
  saveTimer = setTimeout(()=>{
    try{
      syncLastBySubj();
      localStorage.setItem(DKEY, JSON.stringify({
        v: 4, subj: S.subj, user: S.user, settings: S.settings,
        lastPractice: S.lastPractice, lastBySubj: S.lastBySubj,
        log: S.log, history: S.history, blocked: S.blocked,
        sets: S.sets
      }));
    }catch(e){ console.warn('save fail', e); }
  }, 220);
}
function loadStore(){
  try{
    const raw = localStorage.getItem(DKEY);
    if(!raw) return;
    const d = JSON.parse(raw);
    if(d.subj && subjMeta(d.subj)) S.subj = d.subj;
    if(d.user && typeof d.user === 'object') S.user = d.user;
    if(d.settings){
      Object.assign(S.settings, d.settings);
      if(!d.settings._goal10){
        if(typeof S.settings.dailyGoal==='number') S.settings.dailyGoal *= 10;
        S.settings._goal10 = true;
      }
    }
    if(d.lastPractice && d.lastPractice.items && d.lastPractice.items.length) S.lastPractice = d.lastPractice;
    if(d.lastBySubj && typeof d.lastBySubj==='object') S.lastBySubj = d.lastBySubj;
    if(!S.lastBySubj) S.lastBySubj = {};
    if(d.lastPractice && d.lastPractice.key && Array.isArray(d.lastPractice.items)
       && d.lastPractice.items.length && !S.lastBySubj[d.lastPractice.key]){
      S.lastBySubj[d.lastPractice.key] = {key:d.lastPractice.key, mode:d.lastPractice.mode,
        items:d.lastPractice.items, index:d.lastPractice.index||0};
    }
    if(d.log && typeof d.log === 'object') S.log = d.log;
    if(Array.isArray(d.history)) S.history = d.history;
    if(d.blocked && typeof d.blocked==='object') S.blocked = d.blocked;
    if(Array.isArray(d.sets)) S.sets = d.sets.filter(x=>x && Array.isArray(x.items));
  }catch(e){ console.warn('load fail', e); }
}

/* ================= 数据加载 ================= */
const pending = {};
function loadSubject(key){
  if(S.data[key]){
    if(!S.idx[key]) buildIdx(key);
    return Promise.resolve(S.data[key]);
  }
  if(pending[key]) return pending[key];
  const meta = subjMeta(key);
  if(!meta) return Promise.reject(new Error('科目不存在'));
  pending[key] = new Promise((res, rej)=>{
    const sc = document.createElement('script');
    sc.src = meta.file;
    sc.onload = ()=>{
      const arr = window.QB && window.QB[key];
      if(!arr || !arr.length){ rej(new Error('题库为空: '+key)); return; }
      S.data[key] = arr;
      buildIdx(key);
      res(arr);
    };
    sc.onerror = ()=>rej(new Error('加载失败: '+meta.file));
    document.head.appendChild(sc);
  });
  return pending[key];
}
function buildIdx(key){
  const m = new Map();
  (S.data[key]||[]).forEach(q=>m.set(q.i, q));
  S.idx[key] = m;
}
function getQ(key, id){
  return (S.idx[key] && S.idx[key].get(id)) || null;
}
function book(key){ return S.data[key] || []; }
let CAT = null;
function loadCatalog(){
  return new Promise((res)=>{
    if(window.QB_DIR){ CAT = window.QB_DIR || {}; res(CAT); return; }
    const sc = document.createElement('script');
    sc.src = 'data/catalog.js';
    sc.onload = ()=>{ CAT = window.QB_DIR || {}; res(CAT); };
    sc.onerror = ()=>{ CAT = {}; res(CAT); };
    document.head.appendChild(sc);
  });
}
function catalogOf(key){ return (CAT && CAT[key]) || []; }

// 章节屏蔽：S.blocked[key] 存被屏蔽章节索引数组
function blockedOf(key){ return S.blocked[key] || []; }
function isBlockedChapter(key, chapIdx){ return blockedOf(key).indexOf(chapIdx) >= 0; }
// 题号 n 落在哪个章节（返回章节索引），未命中返回 -1
function chapterIndexOf(key, n){
  const dirs = catalogOf(key);
  for(let i=0;i<dirs.length;i++){
    const ds = dirs[i].sections||[];
    for(const s of ds){ if(n>=s.from && n<=s.to) return i; }
  }
  return -1;
}
// 某题是否被屏蔽
function isQuestionBlocked(key, n){
  const ci = chapterIndexOf(key, n);
  return ci>=0 && isBlockedChapter(key, ci);
}

/* ================= 工具 ================= */
function esc(s){
  if(s===null||s===undefined) return '';
  return String(s).replace(/[&<>"']/g, m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'"',"'":'&#39;'}[m]));
}
function rich(t){
  if(!t) return '';
  // 兼容两种图片标记：[[IMG:name]]（新题库）与 [img:name]（旧题库）
  return esc(t)
    .replace(/\[\[IMG:([^\]]+)\]\]/g, (m,p)=>
      '<img src="images/'+p.replace(/\s/g,'%20')+'" loading="lazy" decoding="async" alt="">')
    .replace(/\[img:([^\]]+)\]/g, (m,p)=>
      '<img src="images/'+p.replace(/\s/g,'%20')+'" loading="lazy" decoding="async" alt="">');
}
function plain(t){
  return String(t||'').replace(/\[\[IMG:[^\]]+\]\]/g,'[图]').replace(/\[img:[^\]]+\]/g,'[图]');
}
function pct(a,b){ return b ? Math.round(a/b*100) : 0; }
function shuffle(a){
  const x = a.slice();
  for(let i=x.length-1;i>0;i--){ const j = Math.floor(Math.random()*(i+1)); [x[i],x[j]]=[x[j],x[i]]; }
  return x;
}
function todayStart(){
  const d = new Date(); d.setHours(0,0,0,0); return d.getTime();
}
function dayKey(d){
  d = d || new Date();
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
function logDay(n){
  const k = dayKey();
  S.log[k] = (S.log[k]||0) + (n||1);
}
let toastTimer = null;
function toast(msg){
  const el = $('toast');
  el.textContent = msg; el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>el.classList.remove('on'), 1800);
}
function fmtTime(sec){
  sec = Math.max(0, Math.round(sec));
  const m = Math.floor(sec/60), s = sec%60;
  return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');
}

/* ================= 视图 ================= */
const VIEW_TITLE = {
  home:()=>subjName(S.subj), practice:()=>'练习', overview:()=>'题目总览',
  wrong:()=>'错题本', exam:()=>'模拟考试', mine:()=>'我的'
};

function closeMasks(){
  document.querySelectorAll('.mask').forEach(m=>m.remove());
}
function showView(name){
  // 离开刷题页 → 立即自动备份（不等 pagehide）
  try{
    var _pv = document.querySelector('.view.active');
    if(_pv && _pv.id === 'view-practice' && name !== 'practice' && window.__AUTOBAK){
      window.__AUTOBAK.now('leavePractice');
    }
  }catch(e){}
  // 真实考场若开着，切走前先收掉（防止两层页面叠加）
  try{
    const _xh = document.getElementById('xt-real');
    if(_xh && _xh.classList.contains('on')){
      const _xr = window.__XT && window.__XT.real && window.__XT.real();
      if(_xr && _xr.running) return;      // 考试进行中，不切走
      if(_xr && _xr.timer) clearInterval(_xr.timer);
      if(window.__XT && window.__XT.state) window.__XT.state.real = null;
      _xh.classList.remove('on');
    }
    document.body.classList.remove('xt-lock');
  }catch(e){}
  closeMasks();
  if(name!=='practice') stopSpeak();
  document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active', v.id==='view-'+name));
  document.querySelectorAll('#tabbar .tab-item').forEach(t=>t.classList.toggle('active', t.dataset.view===name));
  $('page-title').textContent = (VIEW_TITLE[name]||(()=>'小高学三副'))();
  $('btn-back').classList.toggle('on', name==='practice');
  document.body.classList.toggle('prac-on', name==='practice');
  if(name !== 'wrong'){ try{ killSelBar(); }catch(e){} }
  // 换科目：首页有科目条，练习页靠返回；其余页面才显示顶栏入口
  const actPages = ['overview','wrong','exam','mine'];
  $('btn-action').classList.toggle('off', !actPages.includes(name));

  if(name==='home') renderHome();
  if(name==='practice') renderPractice();
  if(name==='overview') renderOverview();
  if(name==='wrong') renderWrong();
  if(name==='exam') renderExam();
  if(name==='mine') renderMine();
  window.scrollTo(0,0);
}

/* ================= 首页 ================= */
async function switchSubject(key){
  if(!key || key === S.subj) return;
  if(S.exam && S.exam.running){ toast('考试进行中，先交卷'); return; }
  S.subj = key; save();
  try{ await loadSubject(key); }
  catch(e){ toast(e.message); return; }
  /* 切科只回首页：首页「继续上次」卡片会自动换成该科的记录 */
  showView('home');
}
/* 取某科的续答位置：优先用该科的练习序列，没有就按已答题重建一条 */
function getResumeFor(key){
  const lp = (S.lastBySubj || {})[key];
  if(lp && Array.isArray(lp.items) && lp.items.length && (lp.index||0) < lp.items.length) return lp;
  /* 兜底：该科有答题记录但没练习序列（搜索/错题散做进去的）→ 按已答题重建 */
  const u = userOf(key);
  const done = Object.keys(u.answers || {}).map(x=>+x).filter(x=>Number.isFinite(x)).sort((a,b)=>a-b);
  if(!done.length) return null;
  const items = done.map(i=>({k:key, i}));
  if(!S.lastBySubj) S.lastBySubj = {};
  S.lastBySubj[key] = {key, mode:'sequence', items, index:items.length-1, rebuilt:true};
  return S.lastBySubj[key];
}
function renderSubjectStrip(){
  const box = $('subj-strip'); box.replaceChildren();
  META.subjects.forEach(m=>{
    const u = userOf(m.key);
    const done = Object.keys(u.answers).length;
    const b = document.createElement('button');
    b.className = 'subj-chip' + (m.key===S.subj?' active':'');
    b.innerHTML = '<b>'+esc(m.name)+'</b><small>'+done+' / '+m.count+'</small>';
    b.onclick = ()=>switchSubject(m.key);
    box.appendChild(b);
  });
}

/* [防误触] 首页「继续」卡片 ✕ 的连点计数 */
let _rxN = 0, _rxT = null;
function _rxReset(){
  _rxN = 0; clearTimeout(_rxT); _rxT = null;
  try{
    const b = $('resume-x'); if(b){ b.textContent = '✕'; b.style.color = ''; }
    const m = document.getElementById('rx-mask'); if(m) m.remove();
  }catch(_){}
}
/* 主题化「再点 N 次」浮条：沿用 --card/--brand/--bad 变量，pointer-events:none 不挡点击 */
function _rxBox(n){
  const left = 3 - n;
  let m = document.getElementById('rx-mask');
  if(!m){
    m = document.createElement('div');
    m.id = 'rx-mask';
    /* 不拦截点击，否则第三次点不到 ✕ */
    m.style.cssText = 'position:fixed;left:50%;bottom:120px;transform:translateX(-50%);z-index:1001;'
      + 'pointer-events:none;width:calc(100% - 56px);max-width:320px;'
      + 'background:var(--card,#f3f8f5);color:var(--text,#1f2b23);'
      + 'border:1px solid var(--line,#c7d5cd);border-radius:14px;'
      + 'padding:13px 15px 12px;box-shadow:0 10px 30px rgba(10,17,29,.22);'
      + 'animation:fade .16s';
    const t = document.createElement('div');
    t.id = 'rx-t';
    t.style.cssText = 'font-size:14.5px;font-weight:700;margin-bottom:5px;color:var(--bad,#b0432f);text-align:center';
    const s = document.createElement('div');
    s.id = 'rx-s';
    s.style.cssText = 'font-size:12px;line-height:1.6;color:var(--sub,#50655c);margin-bottom:9px;text-align:center';
    const bar = document.createElement('div');
    bar.style.cssText = 'height:5px;border-radius:5px;background:var(--soft,#d2e3da);overflow:hidden';
    const fill = document.createElement('div');
    fill.id = 'rx-fill';
    fill.style.cssText = 'height:100%;width:0;border-radius:5px;background:var(--bad,#b0432f);transition:width .18s ease';
    bar.appendChild(fill);
    m.appendChild(t); m.appendChild(s); m.appendChild(bar);
    document.body.appendChild(m);
  }
  const t = document.getElementById('rx-t');
  const s = document.getElementById('rx-s');
  const f = document.getElementById('rx-fill');
  if(t) t.textContent = left === 1 ? '再点 1 次就清除' : '再点 ' + left + ' 次才清除';
  if(s) s.textContent = '防误触 · 连点 3 次才清掉「继续答题」的记录';
  if(f) f.style.width = (n / 3 * 100) + '%';
}
function renderHome(){
  renderSubjectStrip();
  const u = userOf(S.subj);
  const total = (subjMeta(S.subj)||{}).count || 0;
  const doneIds = Object.keys(u.answers);
  const done = doneIds.length;
  let right = 0;
  doneIds.forEach(id=>{ if(u.answers[id] && u.answers[id].ok) right++; });
  const wrongN = Object.keys(u.wrong).length;
  const favN = u.fav.length;

  $('home-count').textContent = total + ' 题';
  const progPct = Math.min(pct(done,total), 100);   // 封顶 100%，防止记录残留导致超 100
  $('st-prog').textContent = progPct+'%';
  $('st-bar').style.width = progPct+'%';
  $('st-acc').textContent = Math.min(pct(right,done),100)+'%';
  $('st-done').textContent = done+' / '+total;
  $('st-wf').textContent = wrongN+' / '+favN;

  // 今日速览
  if($('td-done')){
    const todayK = dayKey(), ts = todayStart();
    let todayDone = S.log[todayK]||0, todayRight = 0, todayCnt = 0;
    META.subjects.forEach(m=>{
      const uu = S.user[m.key]; if(!uu || !uu.answers) return;
      Object.keys(uu.answers).forEach(id=>{
        const a = uu.answers[id];
        if(a && a.t && a.t >= ts){ todayCnt++; if(a.ok) todayRight++; }
      });
    });
    if(todayCnt > todayDone) todayDone = todayCnt;
    $('today-date').textContent = todayK.slice(5);
    $('td-done').textContent = todayDone;
    $('td-acc').textContent = Math.min(pct(todayRight, todayCnt),100)+'%';
    $('td-streak').textContent = streakDays();

    const goal = S.settings.dailyGoal||500;
    const gpRaw = pct(todayDone, goal);          // 真实完成度，可能超 100
    const gp = Math.min(gpRaw, 100);             // 圆环与文字都封顶 100%
    $('td-goal').textContent = '目标 '+goal+' 题/天 · 已完成 '+todayDone+' 题'
      + (gpRaw > 100 ? '（超额 ' + (todayDone - goal) + ' 题）' : '');
    if($('tc-ring-pct')){
      $('tc-ring-pct').textContent = gp+'%';
      const C = 2*Math.PI*42;
      $('tc-ring-fg').style.strokeDasharray = C.toFixed(1);
      $('tc-ring-fg').style.strokeDashoffset = (C*(1-gp/100)).toFixed(1);
      $('tc-ring-fg').style.stroke = gpRaw>=100 ? 'var(--ok)' : 'var(--brand)';
    }
    const goalSet = $('td-goal-set');
    if(goalSet) goalSet.onclick = ()=>{
      sheet('每日目标',(card, mask)=>{
        [200,300,500,1000,2000].forEach(n=>{
          const b = document.createElement('button');
          b.className = 'subj-row' + (n===goal?' on':'');
          b.innerHTML = '<span>'+n+' 题 / 天</span><span class="ar">'+(n===goal?'✓':'›')+'</span>';
          b.onclick = ()=>{ S.settings.dailyGoal = n; save(); mask.remove(); renderHome(); toast('目标已设为 '+n+' 题/天'); };
          card.appendChild(b);
        });
      });
    };

    let weak = null;
    META.subjects.forEach(m=>{
      const uu = S.user[m.key]; if(!uu || !uu.answers) return;
      const ids = Object.keys(uu.answers);
      if(ids.length < 5) return;
      let r = 0; ids.forEach(id=>{ if(uu.answers[id] && uu.answers[id].ok) r++; });
      const rate = pct(r, ids.length);
      if(!weak || rate < weak.rate) weak = {name:m.name, key:m.key, rate, n:ids.length};
    });
    const weakEl = $('td-weak');
    if(weak && weak.rate < 80){
      weakEl.innerHTML = '最薄弱：<b>'+esc(weak.name)+'</b> 正确率 '+weak.rate+'%（已做 '+weak.n+' 题）<span class="weak-go">去攻克 ›</span>';
      weakEl.classList.add('tappable');
      weakEl.onclick = ()=>switchSubject(weak.key);
    }else if(weak){
      weakEl.innerHTML = '各科正确率都不错，继续保持！目前最低：<b>'+esc(weak.name)+'</b> '+weak.rate+'%';
      weakEl.classList.remove('tappable'); weakEl.onclick = null;
    }else{
      weakEl.innerHTML = '每个科目做满 5 题后，这里会提示你的薄弱科目';
      weakEl.classList.remove('tappable'); weakEl.onclick = null;
    }
  }

  // 继续上次
  const lp = getResumeFor(S.subj);
  const card = $('resume-card');
  try{ _rxReset(); }catch(_){}   /* 每次重渲染复位 ✕ 连点计数 */
  if(lp && lp.items && lp.items.length && (lp.index||0) < lp.items.length){
    card.style.display = 'flex';
    $('resume-t1').textContent = '继续「'+(lp.mode==='chapter' && lp.chap ? '章节练习 · '+lp.chap : MODE_NAME(lp.mode))+'」';
    $('resume-t2').textContent = subjName(lp.key)+' · 第 '+(lp.index+1)+' / '+lp.items.length+' 题';
    $('resume-go').onclick = ()=>resumePractice(lp);
    /* [防误触] ✕ 触控区放大到 40px：26px 在 560dpi 上约 1.3mm，手指点不中 */
    try{
      const xb = $('resume-x');
      if(xb){
        xb.style.width = '40px'; xb.style.height = '40px';
        xb.style.fontSize = '17px'; xb.style.marginLeft = '2px';
        xb.style.display = 'flex'; xb.style.alignItems = 'center'; xb.style.justifyContent = 'center';
      }
    }catch(_){}
    /* [防误触] 连点 3 次才清除；前两次出主题化浮条，2.5 秒不点自动收起 */
    $('resume-x').onclick = ()=>{
      _rxN++;
      clearTimeout(_rxT);
      if(_rxN < 3){
        _rxBox(_rxN);
        _rxT = setTimeout(_rxReset, 2500);
        return;
      }
      _rxReset();
      if(S.lastBySubj) delete S.lastBySubj[S.subj];
      S.lastPractice = null; save();
      card.style.display = 'none';
      toast('已清除本科目续答记录');
    };
  }else{
    card.style.display = 'none';
  }
}

const MODE_NAME = m=>({
  chapter:'章节练习', sequence:'顺序答题', random:'随机答题', memorize:'背题模式', todo:'只做未做',
  wrong:'只做错题', favorite:'收藏夹', review:'逐题回顾', exam:'错题重刷'
}[m]||'练习');

function resumePractice(arg){
  const lp = arg || S.lastPractice;
  if(!lp) return;
  Promise.resolve(loadSubject(lp.key)).then(()=>{
    const items = lp.items.map(x=>{
      const q = getQ(x.k, x.i);
      return q ? {k:x.k, q} : null;
    }).filter(Boolean);
    if(!items.length){ toast('上次的题目找不到了'); return; }
    S.practice = {key:lp.key, mode:lp.mode, items, index:Math.min(lp.index, items.length-1), reveal:{}, order:{}};
    showView('practice');
  }).catch(e=>toast(e.message));
}

/* ================= 搜索 ================= */
let searchTimer = null;
async function runSearch(){
  const kw = $('inp-search').value.trim();
  $('btn-clear').classList.toggle('on', !!kw);
  const box = $('search-results');
  const homeMain = $('home-main');
  if(!kw){ box.replaceChildren(); homeMain.classList.remove('hide'); S._searching = false; return; }

  homeMain.classList.add('hide');
  box.replaceChildren();
  const tip = document.createElement('div');
  tip.className = 'search-summary';
  tip.textContent = '搜索中…';
  box.appendChild(tip);

  const keys = S.searchScope==='all' ? META.subjects.map(m=>m.key) : [S.subj];
  try{
    for(const k of keys){ await loadSubject(k); }
  }catch(e){ tip.textContent = e.message; return; }

  const words = kw.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = [];
  keys.forEach(k=>{
    book(k).forEach(q=>{
      const hay = (q.q+' '+q.o.join(' ')+' '+q.e).replace(/\[img:[^\]]+\]/g,' ').toLowerCase();
      if(words.every(w=>hay.includes(w))) hits.push({k,q});
    });
  });

  box.replaceChildren();
  const sum = document.createElement('div');
  sum.className = 'search-summary';
  sum.textContent = hits.length
    ? ('找到 '+hits.length+' 题' + (S.searchScope==='all'?'（四科）':'（'+subjName(S.subj)+'）'))
    : '没有匹配的题目，换个关键词试试';
  box.appendChild(sum);

  let last = '', shown = 0;
  hits.forEach(({k,q})=>{
    if(shown>=80) return;
    if(k!==last){
      last = k;
      const g = document.createElement('div');
      g.className = 'search-group';
      g.textContent = subjName(k)+' · '+hits.filter(h=>h.k===k).length+' 题';
      box.appendChild(g);
    }
    const btn = document.createElement('button');
    btn.className = 'search-result';
    btn.innerHTML = highlight(plain(q.q), words) +
      '<div class="meta">第 '+q.n+' 题 · 答案 '+esc(q.a)+'</div>';
    btn.onclick = ()=>{
      const ids = hits.filter(h=>h.k===k).map(h=>h.q.i);
      openPractice(k, 'sequence', ids, ids.indexOf(q.i));
    };
    box.appendChild(btn); shown++;
  });
  if(hits.length>shown){
    const more = document.createElement('div');
    more.className = 'search-summary';
    more.textContent = '仅显示前 80 条，再加关键词缩小范围';
    box.appendChild(more);
  }
}
function highlight(text, words){
  let out = esc(text);
  words.forEach(w=>{
    if(!w) return;
    const re = new RegExp('('+w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+')','gi');
    out = out.replace(re, '<span class="kw">$1</span>');
  });
  return out;
}

/* ================= 练习 ================= */
async function openPractice(key, mode, ids, index, chapTitle){
  if(S.exam && S.exam.running){ toast('考试进行中，先交卷'); return; }
  try{ if(window.__AUTOBAK) window.__AUTOBAK.snapshot('openPractice:'+mode); }catch(_){}
  try{ await loadSubject(key); }catch(e){ toast(e.message); return; }
  const items = ids.map(id=>{
    const q = getQ(key, id);
    return q ? {k:key, q} : null;
  }).filter(Boolean);
  if(!items.length){ toast('没有可练的题目'); return; }
  S.practice = {key, mode, items, index: Math.max(0, Math.min(index||0, items.length-1)), reveal:{}, order:{}, chap: chapTitle || ''};
  S.lastPractice = {key, mode, items: items.map(x=>({k:x.k,i:x.q.i})), index: S.practice.index, chap: chapTitle || ''};
  save();
  showView('practice');
}

function openChapterSheet(key){
  const dirs = catalogOf(key);
  const list = book(key);
  if(!dirs || !dirs.length){ toast('这科没有章节目录'); return; }
  const u = userOf(key);
  sheet('章节练习 · '+subjName(key), (card, mask)=>{
    dirs.forEach((d,di)=>{
      const ids=[];
      (d.sections||[]).forEach(s=>{
        for(let n=s.from;n<=s.to;n++){ const q=list[n-1]; if(q) ids.push(q.i); }
      });
      if(!ids.length) return;
      const row=document.createElement('div');
      row.className='chap-row';
      const b=document.createElement('button');
      b.className='subj-row';
      const blk=document.createElement('button');
      blk.className='chap-block';
      const redo=document.createElement('button');
      redo.className='chap-redo';
      redo.textContent='↻';
      redo.title='重做本节';

      // 就地刷新本行：不重开弹层，避免整页跳变；屏蔽状态靠文字/图标标识，按钮点下给瞬时颜色反馈
      function refreshRow(){
        let done=0, right=0;
        ids.forEach(id=>{
          const a=u.answers[id];
          if(a && a.p){ done++; if(a.ok) right++; }
        });
        const blocked = isBlockedChapter(key, di);
        const rate = done ? Math.round(right/done*100) : 0;
        row.classList.toggle('blocked', blocked);
        b.innerHTML='<span>'+(blocked?'🚫 ':'')+esc(d.title)+'<span class="sub">'+ids.length+' 题 · 已做 '+done+' · 正确率 '+rate+'%'+(blocked?' · 已屏蔽':'')+'</span></span>'+
          '<span class="ar">'+(blocked?'已屏蔽':(done?rate+'%':'未做'))+' ›</span>';
        blk.classList.toggle('on', blocked);
        blk.textContent = blocked?'✔':'🚫';
        blk.title = blocked?'取消屏蔽':'屏蔽本章';
      }
      function tap(el){ el.classList.remove('tap'); void el.offsetWidth; el.classList.add('tap'); setTimeout(()=>el.classList.remove('tap'), 260); }

      b.onclick=()=>{ if(isBlockedChapter(key, di)){ toast('本章已屏蔽，先取消屏蔽再练'); return; } mask.remove(); openPractice(key,'chapter',ids,0,d.title); };
      blk.onclick=()=>{
        const arr = S.blocked[key] || (S.blocked[key]=[]);
        const at = arr.indexOf(di);
        const nowBlocked = at<0;
        if(at>=0) arr.splice(at,1); else arr.push(di);
        save();
        refreshRow(); tap(blk);
        toast(nowBlocked?('已屏蔽「'+d.title+'」，考试不再抽本章'):'已取消屏蔽');
      };
      redo.onclick=()=>{
        let cleared=0;
        ids.forEach(id=>{ if(u.answers[id]||u.wrong[id]) cleared++; delete u.answers[id]; delete u.wrong[id]; });
        save();
        refreshRow(); tap(redo);
        toast(cleared?('已重置 '+cleared+' 题'):'本节本来就没做过');
      };

      refreshRow();
      row.appendChild(b); row.appendChild(blk); row.appendChild(redo);
      card.appendChild(row);
    });
  });
}

async function startMode(mode){
  const key = S.subj;
  try{ await loadSubject(key); }catch(e){ toast(e.message); return; }
  const all = book(key);
  const u = userOf(key);
  let ids;
  if(mode==='sequence' || mode==='memorize') ids = all.map(q=>q.i);
  else if(mode==='random') ids = shuffle(all.map(q=>q.i));
  else if(mode==='chapter'){ openChapterSheet(key); return; }
  else if(mode==='todo') ids = all.filter(q=>!u.answers[q.i]).map(q=>q.i);
  else if(mode==='wrong') ids = Object.keys(u.wrong).filter(id=>getQ(key,id))
      .sort((a,b)=>((u.wrong[b].c||0)-(u.wrong[a].c||0)));   // 错得多的优先练
  else if(mode==='favorite') ids = u.fav.filter(id=>getQ(key,id));
  else ids = all.map(q=>q.i);

  if(!ids.length){
    toast(mode==='todo'?'这科已经全做完了！':(mode==='wrong'?'还没有错题':(mode==='favorite'?'还没有收藏':'题库为空')));
    return;
  }
  openPractice(key, mode, ids, 0);
}

function curItem(){
  const p = S.practice;
  return p ? p.items[p.index] : null;
}
function pickedOf(item){
  const p = S.practice;
  if(!p) return '';
  if(p.mode==='review') return (p.review[item.k+'|'+item.q.i]) || '';
  return (userOf(item.k).answers[item.q.i]||{}).p || '';
}
function optionOrder(item){
  const p = S.practice;
  const id = item.q.i;
  if(!S.settings.shuffleOpt) return ARR.slice();
  if(!p.order[id]) p.order[id] = shuffle(ARR);
  return p.order[id];
}


/* ================= 关联题（一组图 + 多个小题） ================= */
let GROUPS = {};

function buildGroups(key){
  const map = {};
  book(key).forEach(q=>{
    if(!q.g) return;
    (map[q.g] = map[q.g] || []).push(q);
  });
  const out = {};
  Object.keys(map).forEach(gid=>{
    const arr = map[gid].slice().sort((a,b)=>(a.gi||0)-(b.gi||0));
    if(arr.length < 2) return;
    const imgs = [];
    const stem = arr[0].q || '';
    const re = /\[\[IMG:([^\]]+)\]\]/g; let m;
    while((m = re.exec(stem))) if(imgs.indexOf(m[1]) < 0) imgs.push(m[1]);
    const ids = arr.map(x=>x.i);
    const firstN = Math.min.apply(null, arr.map(x=>x.n||999999));
    arr.forEach((q,i)=>{
      out[q.i] = {gid:gid, idx:i+1, total:arr.length, ids:ids, imgs:imgs, firstN:firstN};
    });
  });
  GROUPS[key] = out;
  return out;
}

function groupOf(key, qi){
  if(!GROUPS[key]) buildGroups(key);
  return GROUPS[key][qi] || null;
}
function richWithFig(t, imgs){
  if(!t) return '';
  return esc(t).replace(/\[img:([^\]]+)\]/g, (m, name)=>{
    const i = imgs ? imgs.indexOf(name) : -1;
    if(i < 0) return '';
    return '<span class="figref">图' + (i+1) + '</span>';
  });
}
function renderGroupUI(item, q, grp){
  const fig = $('p-fig');
  if(fig){
    fig.replaceChildren();
    if(grp && grp.imgs && grp.imgs.length){
      grp.imgs.forEach((name, i)=>{
        const f = document.createElement('figure');
        const im = document.createElement('img');
        im.src = 'images/' + name;
        im.alt = ''; im.loading = 'lazy'; im.style.cursor = 'zoom-in';
        // 放大由全局 click 监听处理，无需单独绑定
        const tg = document.createElement('span');
        tg.className = 'tag'; tg.textContent = '图' + (i+1);
        f.appendChild(im); f.appendChild(tg);
        fig.appendChild(f);
      });
    }
  }
  const dots = $('p-dots');
  if(dots){
    dots.replaceChildren();
    if(grp){
      const u = userOf(item.k);
      grp.ids.forEach((id, i)=>{
        const b = document.createElement('button');
        const a = u.answers[id];
        let cls = '';
        if(a) cls += a.ok ? ' ok' : ' bad';
        if((i+1) === grp.idx) cls += ' cur';
        b.className = cls.trim();
        b.textContent = i + 1;
        b.onclick = ()=>{
          const p2 = S.practice; if(!p2) return;
          const pos = p2.items.findIndex(x=>x.q.i === id);
          if(pos < 0){ toast('这组小题不在本次练习里'); return; }
          p2.index = pos; save(); renderPractice(); window.scrollTo(0,0);
        };
        dots.appendChild(b);
      });
    }
  }
}

function renderPractice(){
  const p = S.practice;
  if(!p){ showView('home'); return; }
  const item = curItem();
  if(!item){ showView('home'); return; }
  const q = item.q, u = userOf(item.k);

  $('prac-progress').textContent = (p.index+1)+' / '+p.items.length;
  $('prac-subject').textContent = subjName(item.k);
  $('mode-toggle').textContent = p.mode==='memorize' ? '背题' : (p.mode==='review' ? '回顾' : '答题');
  $('mode-toggle').classList.toggle('mem', p.mode==='memorize');
  const _fill = $('p-fill');
  if(_fill) _fill.style.width = (p.items.length? ((p.index+1)/p.items.length*100):0).toFixed(1)+'%';
  let _rc = 0, _bc = 0;
  p.items.forEach(it=>{ const a = userOf(it.k).answers[it.q.i]; if(a){ a.ok ? _rc++ : _bc++; } });
  const _right = $('p-right');
  if(_right) _right.textContent = '答对 '+_rc+' · 答错 '+_bc;

  const grp = groupOf(item.k, q.i);
  $('q-no').textContent = grp ? ('关联题 '+grp.idx+'/'+grp.total) : ('第 '+q.n+' 题');
  renderGroupUI(item, q, grp);
  const badges = [];
  if(u.notes[q.i]) badges.push('<span class="badge">已有笔记</span>');
  if(u.fav.includes(q.i)) badges.push('<span class="badge">⭐ 收藏</span>');
  const wc = (u.wrong[q.i]||{}).c || 0;
  if(wc>1) badges.push('<span class="badge bad">错 '+wc+' 次</span>');
  $('q-badges').innerHTML = badges.join('');

  if(grp && q.sm){
    // 关联题：组图已在图区显示，题干只放小题问句
    const stemTxt = (q.q||'').replace(/\[\[IMG:[^\]]+\]\]/g,'').trim();
    $('prac-question').innerHTML =
      (stemTxt ? '<span class="gstem">'+esc(stemTxt)+'</span>' : '') +
      '<b>第 '+grp.idx+' 小题：</b>' + rich(q.sm);
  } else {
    $('prac-question').innerHTML = grp ? richWithFig(q.q, grp.imgs) : rich(q.q);
  }

  const picked = pickedOf(item);
  const memorize = p.mode==='memorize';
  const review = p.mode==='review';
  const answered = !!picked;
  const isRight = answered && picked===q.a;
  const order = optionOrder(item);

  const box = $('prac-options'); box.replaceChildren();
  order.forEach(letter=>{
    const idx = ARR.indexOf(letter);
    const btn = document.createElement('button');
    btn.className = 'option';
    let cls = '';
    if(memorize){
      if(letter===q.a) cls = ' correct';
    }else if(answered){
      if(letter===q.a) cls = ' correct';
      else if(letter===picked) cls = ' wrong';
      else cls = ' dim';
    }
    btn.className = 'option'+cls;
    btn.innerHTML = '<span class="letter">'+letter+'</span><span class="content">'+
      (rich(q.o[idx]||'') || '<span style="opacity:.5">—</span>')+'</span>';
    if(!answered && !memorize && !review){
      btn.onclick = ()=>choose(letter);
    }
    box.appendChild(btn);
  });

  // 反馈区
  const fb = $('prac-feedback');
  const showE = memorize || review || p.reveal[q.i] || (answered && !isRight);
  fb.className = 'answer-feedback';
  let head = '';
  if(memorize){
    head = '<div style="color:var(--brand)">正确答案 '+q.a+'（背题模式，不看选项直接记）</div>';
  }else if(review){
    head = '<div class="'+(isRight?'ok':'bad')+'">'+(answered?(isRight?'✔ 你答对了':'✘ 你选了 '+picked+'，正确答案 '+q.a):'— 未作答，正确答案 '+q.a)+'</div>';
  }else if(answered){
    const _wc = (u.wrong[q.i]||{}).c||0;
    head = '<div class="'+(isRight?'ok':'bad')+'">'+(isRight?'✔ 回答正确':'✘ 回答错误，正确答案是 '+q.a+'（你选了 '+picked+'）'+(_wc>1?' · 这题已错 '+_wc+' 次':''))+'</div>';
  }
  fb.innerHTML = head + (showE
    ? '<div class="e">'+(q.e ? rich(q.e) : '<span style="color:var(--text2)">这道题原题库为「视频讲解题」，没有文字解析。</span>')+

      '</div>'
    : '');
  fb.classList.toggle('ok', !!head && isRight && !memorize);
  fb.classList.toggle('bad', !!head && answered && !isRight && !memorize);

  $('btn-prev').disabled = p.index===0;
  const last = p.index===p.items.length-1;
  $('btn-next').textContent = last ? '完成本轮' : '下一题';
  $('btn-analysis').classList.toggle('on', !!p.reveal[q.i]);
  const _isFav = u.fav.includes(q.i);
  $('btn-fav').classList.toggle('on', _isFav);
  const _favSpan = $('btn-fav').querySelector('span');
  if(_favSpan) _favSpan.textContent = _isFav ? '已藏' : '收藏';
  const canRedo = !memorize && !review && answered;
  $('btn-redo').style.opacity = canRedo ? '1' : '.4';
  $('btn-redo').style.pointerEvents = canRedo ? 'auto' : 'none';
  $('btn-speak').classList.toggle('on', ttsMode==='q');
  $('btn-speak-a').classList.toggle('on', ttsMode==='a');
}

function choose(letter){
  const p = S.practice; if(!p) return;
  const item = curItem(); if(!item) return;
  if(p.mode==='memorize' || p.mode==='review') return;
  const q = item.q, k = item.k, u = userOf(k);
  if(u.answers[q.i] && u.answers[q.i].p) return;  // 已答过，等重做

  const ok = letter===q.a;
  u.answers[q.i] = {p:letter, ok, t:Date.now(), ch:q.ch||'', sec:q.sec||''};
  logDay(1);
  if(!ok){
    const w = u.wrong[q.i] || {c:0,t:0};
    w.c = (w.c||0)+1; w.t = Date.now();
    u.wrong[q.i] = w;
  }else if(S.settings.autoRemove && !p.redoWrong){
    delete u.wrong[q.i];
  }
  save();
  renderPractice();
  if(ok && S.settings.autoNext && p.mode!=='memorize'){
    const snapIndex = p.index, snapId = q.i;
    // 立刻跳，不等待（速度优先）
    if(!S.practice || S.practice.index!==snapIndex) return;
    const cur = S.practice.items[snapIndex];
    if(!cur || cur.q.i!==snapId) return;
    nextQuestion();
  }
  // 答完自动念解析（题目没被切走才念）
  if(S.settings.autoTts){
    const myId = q.i;
    setTimeout(()=>{
      if(!ttsSupported()) return;
      if(!$('view-practice').classList.contains('active')) return;
      const it = curItem();
      if(!it || it.q.i !== myId) return;
      if(ttsMode) return;
      speakAnalysis();
    }, 420);
  }
}

function nextQuestion(force){
  const p = S.practice; if(!p) return;
  const item = curItem(); if(!item) return;
  const answered = p.mode==='memorize' || p.mode==='review' || !!pickedOf(item);
  if(!answered && !force){ toast('先选一个答案嘛'); return; }
  stopSpeak();
  if(p.index < p.items.length-1){
    p.index++;
    S.lastPractice = {key:p.key, mode:p.mode, items:p.items.map(x=>({k:x.k,i:x.q.i})), index:p.index, chap:p.chap||''};
    save();
    renderPractice(); window.scrollTo(0,0);
  }else{
    let wcnt = 0;
    p.items.forEach(it=>{
      const a = userOf(it.k).answers[it.q.i];
      if(a && !a.ok) wcnt++;
    });
    toast(wcnt ? ('本轮 '+p.items.length+' 题，错了 '+wcnt+' 题，记得复习错题') : ('本轮 '+p.items.length+' 题全对！厉害'));
    S.lastPractice = null; save();
    showView('home');
  }
}
function prevQuestion(){
  const p = S.practice; if(!p) return;
  if(p.index>0){
    stopSpeak();
    p.index--;
    S.lastPractice = {key:p.key, mode:p.mode, items:p.items.map(x=>({k:x.k,i:x.q.i})), index:p.index, chap:p.chap||''};
    save(); renderPractice(); window.scrollTo(0,0);
  }
}
function stopSpeak(){
  if(typeof ttsNativeReset==='function') ttsNativeReset();
  if(ttsAudio){ try{ ttsAudio.onended=ttsAudio.onerror=null; ttsAudio.pause(); }catch(e){} ttsAudio=null; }
  if(hasNativeTTS()){ try{ window.AndroidTTS.stop(); }catch(e){} }
  if(!ttsMode) return;
  ttsMode = null; ttsSeq++;
  if(ttsSupported()) window.speechSynthesis.cancel();
}

/* ================= 弹层 ================= */
function sheet(title, build){
  const mask = document.createElement('div');
  mask.className = 'mask';
  const card = document.createElement('div');
  card.className = 'sheet';
  const head = document.createElement('div');
  head.className = 'sheet-title';
  head.innerHTML = '<span>'+esc(title)+'</span>';
  const x = document.createElement('button');
  x.className = 'x'; x.textContent = '✕';
  x.onclick = ()=>mask.remove();
  head.appendChild(x);
  card.appendChild(head);
  build(card, mask);
  mask.appendChild(card);
  mask.onclick = e=>{ if(e.target===mask) mask.remove(); };
  document.body.appendChild(mask);
  return mask;
}

function openBoard(){
  const p = S.practice; if(!p) return;
  sheet('题板 · '+(p.index+1)+' / '+p.items.length,(card, mask)=>{
    const grid = document.createElement('div');
    grid.className = 'card-grid';
    p.items.forEach((it, idx)=>{
      const b = document.createElement('button');
      const a = userOf(it.k).answers[it.q.i];
      let cls = a ? (a.ok ? 'right' : 'wrong') : '';
      if(idx===p.index) cls += ' cur';
      b.className = cls.trim();
      b.textContent = idx+1;
      b.onclick = ()=>{ mask.remove(); p.index = idx; save(); renderPractice(); window.scrollTo(0,0); };
      grid.appendChild(b);
    });
    card.appendChild(grid);
    const tip = document.createElement('div');
    tip.style.cssText = 'font-size:12px;color:var(--sub);margin-top:12px';
    tip.textContent = '绿色=答对，红色=答错，灰=未做，描边=当前题。点题号直接跳。';
    card.appendChild(tip);
  });
}

function openSetting(){
  sheet('设置',(card, mask)=>{
    const mk = (label, node)=>{
      const row = document.createElement('div'); row.className = 'set-row';
      const sp = document.createElement('span'); sp.textContent = label;
      row.appendChild(sp); row.appendChild(node); card.appendChild(row);
    };
    const seg = document.createElement('div'); seg.className = 'set-seg';
    [['小',13],['中',15],['大',18]].forEach(([t,v])=>{
      const b = document.createElement('button'); b.textContent = t;
      if(Math.abs((S.settings.fs||15)-v)<2) b.classList.add('on');
      b.onclick = ()=>{ S.settings.fs = v; save(); applySettings(); seg.querySelectorAll('button').forEach(x=>x.classList.remove('on')); b.classList.add('on'); };
      seg.appendChild(b);
    });
    mk('字号', seg);
    const sw = (label, key, cb)=>{
      const t = document.createElement('div'); t.className = 'tg'+(S.settings[key]?' on':'');
      t.onclick = ()=>{ S.settings[key] = !S.settings[key]; t.classList.toggle('on', S.settings[key]); save(); if(cb) cb(); };
      mk(label, t);
    };
    sw('随机选项','shuffleOpt',renderPractice);
    sw('答对自动下一题','autoNext');
    sw('答对移出错题','autoRemove');
    const tip = document.createElement('div');
    tip.style.cssText = 'font-size:12px;color:var(--sub);margin-top:12px';
    tip.textContent = '设置自动保存，下次打开依旧生效。';
    card.appendChild(tip);
  });
}

function openAnalysis(){
  const item = curItem(); if(!item) return;
  const p = S.practice, q = item.q;
  p.reveal[q.i] = !p.reveal[q.i];
  renderPractice();
  if(p.reveal[q.i]) toast('解析已展开');
}

function openAIChat(){
  sheet('🤖 AI 学习顾问',(card, mask)=>{
    const log = document.createElement('div');
    log.className = 'ai-chat-log';
    log.innerHTML = '<div class="ai-msg ai">你好！我是你的航海考试学习顾问。想问考点、要记忆口诀、还是制定复习计划？随便问～</div>';
    const form = document.createElement('div');
    form.className = 'ai-chat-form';
    const inp = document.createElement('input');
    inp.type='text'; inp.placeholder='问 AI 任何学习问题…'; inp.autocomplete='off';
    const send = document.createElement('button');
    send.className='btn btn-primary'; send.textContent='发送';
    form.appendChild(inp); form.appendChild(send);
    card.appendChild(log); card.appendChild(form);

    let busy = false;
    async function doSend(){
      const q = inp.value.trim(); if(!q || busy) return;
      busy = true; send.disabled=true; inp.value='';
      log.innerHTML += '<div class="ai-msg me">'+esc(q)+'</div>';
      const typing = document.createElement('div');
      typing.className='ai-msg ai'; typing.innerHTML='<span class="ai-spin"></span> 思考中…';
      log.appendChild(typing); log.scrollTop = log.scrollHeight;

      const u = userOf(S.subj);
      const doneN = Object.keys(u.answers||{}).length;
      const wrongN = Object.keys(u.wrong||{}).length;
      const ctx = '你是航海船员适任考试（三副/二副，沿海航区）的辅导老师。学生当前科目：'+(subjName?subjName(S.subj):S.subj)+
        '，已做 '+doneN+' 题，错题 '+wrongN+' 道。请用中文、条理清晰、尽量详尽地回答：可分点、可举例、可给记忆口诀、可补规则条文与数值，不要只说结论，不要写客套话。\n';
      try{
        const t = await aiFetch(ctx+q);
        typing.innerHTML = esc(t).replace(/\n/g,'<br>');
      }catch(e){
        typing.innerHTML = '连接失败：'+esc(e.message)+'<br><small>检查网络再试一次</small>';
      }finally{ busy=false; send.disabled=false; log.scrollTop=log.scrollHeight; }
    }
    send.onclick = doSend;
    inp.onkeydown = e=>{ if(e.key==='Enter'){ e.preventDefault(); doSend(); } };
    setTimeout(()=>inp.focus(),100);
  });
}

/* ================= AI 学习助手（免费 pollinations） ================= */
/* 讲解缓存：原来只存内存，退出 App 就没了 → 每次重进同一题都重新请求，白白烧掉 45 秒额度 */
const AI_CACHE_KEY = '__aiCacheV6';
const AI_CACHE = (function(){
  try{ return JSON.parse(localStorage.getItem(AI_CACHE_KEY) || '{}') || {}; }catch(e){ return {}; }
})();
let _aiCacheDirty = false;
let _aiCacheTimer = null;
function aiCacheSet(k, v){
  if(!k || !v) return;
  AI_CACHE[k] = v;
  _aiCacheDirty = true;
  clearTimeout(_aiCacheTimer);
  _aiCacheTimer = setTimeout(aiCacheFlush, 800);
}
function aiCacheFlush(){
  if(!_aiCacheDirty) return;
  _aiCacheDirty = false;
  try{
    var keys = Object.keys(AI_CACHE);
    if(keys.length > 150){                       // 只留最近 150 条，避免撑爆 localStorage
      keys.slice(0, keys.length - 150).forEach(function(k){ delete AI_CACHE[k]; });
    }
    localStorage.setItem(AI_CACHE_KEY, JSON.stringify(AI_CACHE));
  }catch(e){}
}
/* ---- 长讲解样式与渲染 ---- */
function aiStyle(){
  if(document.getElementById('__ai_long_style')) return;
  var st = document.createElement('style');
  st.id = '__ai_long_style';
  st.textContent =
    '.ai-text{font-size:14px;line-height:1.8;word-break:break-word}' +
    '.ai-body .ai-text>div{white-space:normal}' +
    '.ai-sec{font-weight:750;color:var(--brand);margin:13px 0 5px;font-size:13.5px;' +
    'border-left:3px solid var(--brand);padding-left:7px}' +
    '.ai-follow{display:flex;flex-direction:column;align-items:stretch;gap:10px;' +
    'margin:14px 0 0;padding:13px 0 0;border-top:1px solid var(--line);box-sizing:border-box}' +
    '.ai-input{display:block;width:auto;min-width:0;box-sizing:border-box;min-height:76px;max-height:140px;' +
    'resize:vertical;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--text);' +
    'padding:10px 12px;font-size:13.5px;line-height:1.6;font-family:inherit;outline:none}' +
    '.ai-input:focus{border-color:var(--brand)}' +
    '.ai-send{display:flex;align-items:center;justify-content:center;width:100%;min-width:0;' +
    'flex:0 0 auto;margin:0;height:54px;border-radius:13px;' +
    'font-size:16px;font-weight:750;letter-spacing:2px;box-sizing:border-box}' +
    '.ai-foot-row{display:flex;flex-direction:row;align-items:stretch;gap:9px;' +
    'margin:10px 0 0;padding:0;box-sizing:border-box;width:100%}' +
    '.ai-foot-row .btn{flex:1 1 0;width:0;min-width:0;height:50px;border-radius:13px;' +
    'font-size:15.5px;font-weight:700;letter-spacing:.5px;box-sizing:border-box}' +
    '.ai-foot{font-size:10.5px;color:var(--sub);margin-top:14px;padding-top:10px;border-top:1px dashed var(--line)}';
  document.head.appendChild(st);
}
/* 模型爱往回复里塞 markdown 和 LaTeX（**粗体**、\boxed{..}、$..$），在 WebView 里全变成了乱码符号。
   渲染前统一洗成纯文字，公式改成人类写法。 */
function sanitizeAIText(src) {
  var t = String(src == null ? '' : src);

  // 1) 代码围栏
  t = t.split('```').join('');

  // 2) LaTeX 结构与符号（BS 代表一个反斜杠）
  var BS = '\\';
  var T = { boxed: 1, text: 1, mathrm: 1, mathbf: 1, mathit: 1, mathsf: 1, operatorname: 1, displaystyle: 1 };

  // 2.1 \cmd{内容} → 内容
  Object.keys(T).forEach(function (cmd) {
    var re = new RegExp(BS + BS + cmd + '\\s*\\{([^{}]*)\\}', 'g');
    t = t.replace(re, '$1');
  });

  // 2.2 \frac{a}{b} → a/b
  t = t.replace(new RegExp(BS + BS + 'frac\\s*\\{([^{}]*)\\}\\s*\\{([^{}]*)\\}', 'g'), '$1/$2');

  // 2.3 \sqrt{x} → √(x)
  t = t.replace(new RegExp(BS + BS + 'sqrt\\s*\\{([^{}]*)\\}', 'g'), '√($1)');

  // 2.35 上标：30^\circ → 30°，x^2 → x²
  t = t.split('^' + BS + 'circ').join('°');
  t = t.split('^' + BS + 'degree').join('°');
  t = t.split('^' + BS + 'prime').join('′');
  var SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
  t = t.replace(/\^\{?([0-9])\}?/g, function (m, d) { return SUP[d] || d; });
  t = t.split('^').join('');

  // 2.4 常用符号
  var SYM = {
    times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓',
    leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠',
    approx: '≈', equiv: '≡', infty: '∞',
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ',
    theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', rho: 'ρ',
    sigma: 'σ', omega: 'ω', Omega: 'Ω', varphi: 'φ', phi: 'φ',
    circ: '°', degree: '°', prime: '′', ldots: '…', cdots: '…',
    rightarrow: '→', to: '→', leftarrow: '←', leftrightarrow: '↔',
    sum: 'Σ', int: '∫', partial: '∂', nabla: '∇',
    quad: ' ', qquad: ' '
  };
  Object.keys(SYM).forEach(function (cmd) {
    t = t.split(BS + cmd).join(SYM[cmd]);
  });

  // 2.5 \left \right \! \, \; \: 一律去掉
  ['left', 'right', 'big', 'Big', 'bigg', 'Bigg', '!', ',', ';', ':', ' '].forEach(function (cmd) {
    t = t.split(BS + cmd).join('');
  });

  // 3) 剩下的 \word 清掉，再清掉孤立反斜杠
  t = t.replace(new RegExp(BS + BS + '[a-zA-Z]+', 'g'), '');
  t = t.split(BS).join('');

  // 4) 数学定界符
  t = t.split('$$').join('').split('$').join('');

  // 5) markdown 强调
  t = t.replace(/[*][*]([^*\n]+)[*][*]/g, '$1');   // **粗体**
  t = t.replace(/[_][_]([^_\n]+)[_][_]/g, '$1');   // __粗体__
  t = t.replace(/~~([^~\n]+)~~/g, '$1');           // ~~删除~~
  t = t.replace(/`([^`\n]+)`/g, '$1');             // `代码`

  // 6) 行首标记
  t = t.split('\n').map(function (ln) {
    var x = ln.replace(/^\s{0,3}#{1,6}\s*/, '');
    x = x.replace(/^\s{0,3}>\s?/, '');
    x = x.replace(/^\s{0,3}[-*+]\s+/, '· ');
    x = x.replace(/^\s*\|\s*/, '').replace(/\s*\|\s*$/, '');
    x = x.replace(/\s*\|\s*/g, ' · ');
    return x;
  }).join('\n');

  // 7) 收尾
  t = t.replace(/[*]{2,}/g, '');
  t = t.replace(/[ \t]{2,}/g, ' ');
  t = t.replace(/\n{3,}/g, '\n\n');
  return t.trim();
}

function aiMarkup(txt){
  var out = [];
  String(sanitizeAIText(txt) || '').split(/\r?\n/).forEach(function(ln){
    var t = ln.trim();
    if(!t){ out.push('<div style="height:7px"></div>'); return; }
    var m = t.match(/^(?:#{1,4}\s*)?[【\[]([^】\]]{2,16})[】\]]\s*([\s\S]*)$/);
    if(m){
      out.push('<div class="ai-sec">' + esc(m[1]) + '</div>');
      if(m[2]) out.push('<div>' + esc(m[2]) + '</div>');
    } else {
      out.push('<div>' + esc(t) + '</div>');
    }
  });
  return out.join('');
}
/* ---- 题目上下文的统一拼装 ---- */
function aiQuestionFacts(q, picked){
  var opts = (q.o || []).map(function(o, i){ return ARR[i] + '. ' + plain(o); }).join('\n');
  var pickIdx = picked ? ARR.indexOf(picked) : -1;
  var pickTxt = plain((q.o || [])[pickIdx] || '');
  var pickedLine;
  if(!picked) pickedLine = '学生还没作答，请像上课一样完整讲透。';
  else if(picked === q.a) pickedLine = '学生选了 ' + picked + '（' + pickTxt + '），选项正确：请确认他的判断思路对在哪，再指出这题最容易错成什么样。';
  else pickedLine = '学生选了 ' + picked + '（' + pickTxt + '），这是错误选项：请专门讲清他这一步理解偏在哪。';
  var imgs = ((String(q.q || '') + ' ' + String(q.e || '')).match(/\[\[?IMG:/g) || []).length;
  var head = '';
  if(q.g && q.gt){
    head += '本题是气象传真图/海图关联组题的第 ' + q.gi + '/' + q.gt + ' 小题，' +
      q.gt + ' 个小题共用同一批附图。\n';
    var gstem = plain(String(q.q || '').replace(/\[\[?IMG:[^\]]+\]\]?/g, '')).trim();
    if(gstem) head += '组题说明：' + gstem + '\n';
  }
  if(imgs) head += '本题带 ' + imgs + ' 张图（文字里不可见，请按该类图的标准判读规范讲）。\n';
  head += '小题问句：' + plain(q.sm ? q.sm : q.q) + '\n';
  head += '选项：\n' + opts + '\n';
  head += '正确答案：' + q.a + '（' + plain((q.o || [])[ARR.indexOf(q.a)] || '') + '）\n';
  head += pickedLine + '\n';
  head += '原题库解析（供参考，可改写，不要照抄）：' + plain(q.e || '无') + '\n';
  return head;
}
function aiPrompt(q, picked, extra, mode){
  var p;
  if(mode === 'long'){
    p = '你是一位带过十几年航海船员适任考试的辅导老师（三副/二副，沿海航区题库，按现行《海船船员适任考试大纲》讲课）。讲课要求：专业、具体、有数字有规则，不写客套话。\n\n';
    p += '把下面这道真题讲透，输出 700~1000 字，必须按以下小标题逐段写全：\n';
    p += '【考点定位】属于教材哪一章、考哪个能力点、真题里出现频率\n';
    p += '【题干拆解】逐句解释题干给的条件和限制，点明命题人埋的坑\n';
    p += '【逐项排除】A、B、C、D 每一项都要讲清为什么对、为什么错，不许跳过任何一项\n';
    p += '【正确答案】' + q.a + ' 成立的完整依据：定义、公式、规则条文、数值来源\n';
    p += '【图判读】本题带图时写：图上该看哪里（气压系统与等压线走向、锋面性质与移动、大风警报区〔GW〕范围、海图图式、方位距离量取、潮汐与水深标注等），并给出这类图的标准判读步骤；无图就写「本题无图」\n';
    p += '【记忆口诀】一句好记的口诀，或一张对比小表\n';
    p += '【易混延伸】最易混的另一个考点、这道题常见的变体问法\n\n';
    p += '硬要求：不复述题干原文、不写「简洁」「仅供参考」、不省略选项、不中途收尾。\n\n';
  } else {
    p = '你是一位航海船员适任考试的辅导老师（三副/二副，沿海航区，按现行适任考试大纲）。学生要简短好记，不要长篇。\n\n';
    p += '严格按下面四段输出，每段独占一行，行首必须带【】标题，不要开场白、不要复述题干、不要额外总结：\n';
    p += '【考点】核心知识点，一句话点破（15~30 字）\n';
    p += '【答案&辨析】正确答案是 ' + q.a + '，一句话说清依据；然后把错的选项逐个点一句错在哪（每个错项一句话，标明高频陷阱）\n';
    p += '【避雷】最容易记混、最容易踩坑的地方（1~2 句，直接说哪些选项/数字/条件会搞反）\n';
    p += '【速记】一句口诀，8~16 字，短、压韵、好背\n\n';
    p += '硬要求：全文 250 字以内；四段标题原样照写（考点 / 答案&辨析 / 避雷 / 速记）；不写「仅供参考」「希望对你有帮助」之类的废话；不复述题干原文。\n\n';
  }
  p += aiQuestionFacts(q, picked);
  p += '\n输出格式禁令（必须遵守）：不要用 markdown；不要用 ** 加粗、# 标题、- 列表、| 表格；'
     + '不要写 LaTeX（禁止 \\boxed、\\text、\\frac、\\sqrt 与 $ 符号）；公式直接用普通文字写，如 KM = KB + BM；'
     + '不要写 \\circ，角度直接写 °。\n';
  if(extra) p += '\n额外要求：' + extra;
  return p;
}
function aiFollowPrompt(q, picked, hist, ask){
  var p = '你是航海船员适任考试辅导老师，正在给一名学生讲解一道选择题。学生已经听过一遍讲解，现在追问。请用中文、条理清晰、尽量详尽：可分点、可举例、可给口诀、可补规则条文，不要客套。\n\n';
  p += aiQuestionFacts(q, picked);
  if(hist) p += '\n此前讲解要点（供你接着讲，不要重复）：' + String(hist).slice(-800) + '\n';
  p += '\n学生追问：' + ask + '\n';
  p += '\n输出格式禁令：不要 markdown、不要 ** 加粗、不要 # 标题、不要 LaTeX（\\boxed/\\frac/\\sqrt/$ 全禁），'
     + '公式与角度用普通文字和符号写（如 KM = KB + BM、30°）。\n';
  return p;
}

const AI_MODELS = ['openai','mistral','openai-fast'];
let _aiQueue = Promise.resolve();
/* 免费通道的 45 秒额度是按 IP 算的，且重启后仍有效 → 把上次请求时间写进 localStorage，别靠内存 */
const AI_GAP_KEY = '__aiLastAsk';
const AI_MIN_GAP = 55000;
function aiLastAskGet(){ try{ return parseInt(localStorage.getItem(AI_GAP_KEY)||'0',10)||0; }catch(e){ return 0; } }
function aiLastAskSet(t){ try{ localStorage.setItem(AI_GAP_KEY, String(t)); }catch(e){} }
function aiConf(){
  try{ return JSON.parse(localStorage.getItem('__aiConf') || '{}') || {}; }catch(e){ return {}; }
}
function aiSaveConf(o){
  try{ localStorage.setItem('__aiConf', JSON.stringify(o || {})); return true; }catch(e){ return false; }
}
function aiWaitSecs(body){
  var m = String(body || '').match(/wait\s+(\d+)\s*second/i);
  if(!m) m = String(body || '').match(/(\d+)\s*seconds?/i);
  return m ? Math.min(90, parseInt(m[1], 10) + 2) : 20;
}
function aiTimeoutSignal(ms){
  try{
    if(typeof AbortSignal !== 'undefined' && AbortSignal.timeout) return AbortSignal.timeout(ms);
  }catch(e){}
  var ctl = new AbortController();
  setTimeout(function(){ ctl.abort(); }, ms);
  return ctl.signal;
}
async function aiZhipu(prompt, conf){
  var url = conf.url || 'https://open.bigmodel.cn/api/paas/v4/chat/completions';
  var r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + conf.key },
    body: JSON.stringify({
      model: conf.model || 'glm-4.7-flash',
      temperature: 0.6,
      max_tokens: 2048,
      messages: [{ role: 'user', content: prompt }]
    }),
    signal: aiTimeoutSignal(90000)
  });
  if(!r.ok){
    var eb = await r.text().catch(function(){ return ''; });
    throw new Error('模型接口 ' + r.status + ' ' + String(eb).slice(0, 90));
  }
  var j = await r.json();
  var t = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
  if(!String(t).trim()) throw new Error('模型返回为空');
  return String(t).trim();
}
async function aiPollinations(prompt){
  var lastErr = null;
  for(var attempt = 0; attempt < 3; attempt++){
    try{
      var r = await fetch('https://text.pollinations.ai/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: prompt }], model: AI_MODELS[attempt % AI_MODELS.length] }),
        signal: aiTimeoutSignal(60000)
      });
      if(r.status === 402 || r.status === 429 || r.status === 503 || r.status === 502){
        var body = await r.text().catch(function(){ return ''; });
        lastErr = 'RATE_LIMIT';
        var w = aiWaitSecs(body);
        // 免费额度是按 IP 算的，换 model 没用；只按服务器给的具体秒数精确等一次
        if(attempt === 0){
          try{ if(window.__aiWaitNotify) window.__aiWaitNotify(w); }catch(_){}
          await new Promise(function(res){ setTimeout(res, (w + 3) * 1000); });
          continue;
        }
        break;
      }
      if(!r.ok) throw new Error('HTTP ' + r.status);
      var t = await r.text();
      if(!t || !String(t).trim()) throw new Error('空回复');
      return String(t).trim();
    }catch(e){
      lastErr = (e && e.name === 'AbortError') ? '请求超时' : ((e && e.message) || '连接失败');
      if(attempt < 2) await new Promise(function(res){ setTimeout(res, 1200 * (attempt + 1)); });
    }
  }
  if(lastErr === 'RATE_LIMIT') throw new Error('免费 AI 限流中（免费额度约 45 秒一次），稍等一下再点，或长按「AI」填入自己的模型 Key');
  throw new Error(lastErr || '连接失败');
}
async function aiFetch(prompt){
  var conf = aiConf();
  var run = async function(){
    if(conf.key){
      try{ return await aiZhipu(prompt, conf); }
      catch(e){ try{ console.warn('[ai] 自建通道失败，回退免费通道：', e.message); }catch(e2){} }
    }
    var wait = Math.max(0, AI_MIN_GAP - (Date.now() - aiLastAskGet()));
    if(wait > 0){
      try{ if(window.__aiWaitNotify) window.__aiWaitNotify(Math.ceil(wait / 1000)); }catch(_){}
      await new Promise(function(res){ setTimeout(res, wait); });
    }
    aiLastAskSet(Date.now());
    return aiPollinations(prompt);
  };
  var result = _aiQueue.then(run, run);
  _aiQueue = result.catch(function(){});
  return result;
}
function aiConfigSheet(){
  aiStyle();
  var conf = aiConf();
  sheet('⚙️ AI 模型设置',(card, mask)=>{
    var tip = document.createElement('div');
    tip.style.cssText = 'font-size:12px;line-height:1.7;color:var(--sub);margin-bottom:12px';
    tip.innerHTML = '留空则用内置免费通道（限速约 45 秒一次，讲 300 字左右）。<br>' +
      '填自己的 Key 可走不排队的长讲解：智谱开放平台 glm-4.7-flash / glm-4.6-flash 等免费模型，' +
      'Key 从 open.bigmodel.cn 控制台获取，只存在本机。';
    var iKey = document.createElement('input');
    iKey.type = 'text'; iKey.placeholder = '模型 Key（如 32 位智谱 Key，留空=用免费通道）';
    iKey.value = conf.key || '';
    iKey.style.cssText = 'width:100%;height:44px;border-radius:11px;border:1px solid var(--line);background:var(--bg);color:var(--text);padding:0 11px;font-size:13px;margin-bottom:9px';
    var iModel = document.createElement('input');
    iModel.type = 'text'; iModel.placeholder = '模型名（默认 glm-4.7-flash）';
    iModel.value = conf.model || '';
    iModel.style.cssText = iKey.style.cssText;
    var iUrl = document.createElement('input');
    iUrl.type = 'text'; iUrl.placeholder = '接口地址（默认 https://open.bigmodel.cn/api/paas/v4/chat/completions）';
    iUrl.value = conf.url || '';
    iUrl.style.cssText = iKey.style.cssText;
    var row = document.createElement('div');
    row.className = 'pfoot'; row.style.marginTop = '12px';
    var ok = document.createElement('button'); ok.className = 'btn btn-primary'; ok.textContent = '保存';
    var test = document.createElement('button'); test.className = 'btn btn-default'; test.textContent = '测一下';
    var cancel = document.createElement('button'); cancel.className = 'btn btn-default'; cancel.textContent = '取消';
    cancel.onclick = ()=>mask.remove();
    ok.onclick = ()=>{
      aiSaveConf({ key: iKey.value.trim(), model: iModel.value.trim(), url: iUrl.value.trim() });
      toast(iKey.value.trim() ? '已保存，讲解将走自己的模型' : '已切回内置免费通道');
      mask.remove();
    };
    test.onclick = async ()=>{
      var k = iKey.value.trim();
      if(!k){ toast('先填 Key 再测'); return; }
      aiSaveConf({ key: k, model: iModel.value.trim(), url: iUrl.value.trim() });
      test.disabled = true; test.textContent = '测试中…';
      try{
        var t = await aiZhipu('用一句话说明你是哪个模型。', { key: k, model: iModel.value.trim(), url: iUrl.value.trim() });
        toast('通了：' + String(t).slice(0, 30));
      }catch(e){ toast('没通：' + e.message); }
      finally{ test.disabled = false; test.textContent = '测一下'; }
    };
    row.appendChild(test); row.appendChild(cancel); row.appendChild(ok);
    card.appendChild(tip); card.appendChild(iKey); card.appendChild(iModel); card.appendChild(iUrl); card.appendChild(row);
  });
}
function askAITeach(opts){
  const longMode = !!(opts && opts.long);
  const item = curItem(); if(!item) return;
  const q = item.q, picked = pickedOf(item);
  const key = item.k + '|' + q.i + '|' + (longMode ? 'long' : 'short4');
  aiStyle();
  sheet('🤖 AI 老师讲解',(card, mask)=>{
    const body = document.createElement('div'); body.className = 'ai-body';
    const box = document.createElement('div'); box.className = 'ai-text';

    /* 追问区：多行输入框占满宽度，下面一行追问按钮，再下一行朗读/知道了 */
    const follow = document.createElement('div'); follow.className = 'ai-follow';
    const fin = document.createElement('textarea');
    fin.rows = 3;
    fin.autocomplete = 'off';
    fin.placeholder = '听不懂就追问，例如「A 为什么不对」「KM 和 GM 什么区别」';
    fin.className = 'ai-input';

    const fbtn = document.createElement('button');
    fbtn.className = 'btn btn-primary ai-send';
    fbtn.textContent = '追问';
    const row = document.createElement('div'); row.className = 'ai-foot-row';
    const spk = document.createElement('button'); spk.className = 'btn btn-default'; spk.textContent = '朗读';
    const close = document.createElement('button'); close.className = 'btn btn-default'; close.textContent = '知道了';
    close.onclick = ()=>mask.remove();
    row.appendChild(spk); row.appendChild(close);
    follow.appendChild(fin); follow.appendChild(fbtn);

    body.appendChild(box); body.appendChild(follow);
    card.appendChild(body); card.appendChild(row);

    let full = '', busy = false;
    /* 免费通道每分钟只给一次，排队时把剩余秒数写在面板上，而不是让人以为网络坏了 */
    let _waitLeft = 0, _waitTimer = null;
    window.__aiWaitNotify = function(sec){
      if(!sec || sec <= 0) return;
      _waitLeft = sec;
      clearInterval(_waitTimer);
      const draw = function(){
        if(_waitLeft <= 0){ clearInterval(_waitTimer); return; }
        if(busy && !full){
          box.innerHTML = '<div class="ai-loading"><span class="ai-spin"></span>免费通道排队中…<small>还差 ' 
            + _waitLeft + ' 秒（免费额度约 45 秒/次，按 IP 算，与型号无关）<br>不想等：长按左上角「AI」填自己的模型 Key</small></div>';
        }
        _waitLeft--;
      };
      draw();
      _waitTimer = setInterval(draw, 1000);
    };
    function paint(){
      box.innerHTML = aiMarkup(full) + '<div class="ai-foot">AI 讲解 · 以教材与真题为准，可继续追问</div>';
      box.setAttribute('data-aitxt', full);
      spk.classList.toggle('on', ttsMode === 'ai');
    }
    function push(txt){
      full += (full ? '\n\n' : '') + txt;
      paint();
    }
    spk.onclick = ()=>{
      if(ttsMode === 'ai'){ stopSpeak(); setTimeout(()=>spk.classList.remove('on'), 200); return; }
      if(!full){ toast('还没有可朗读的内容'); return; }
      if(!ttsSupported() && !hasNativeTTS()){ toast('这台设备没有可用的 TTS 引擎'); return; }
      ttsSay(full, 'ai');
      setTimeout(()=>spk.classList.toggle('on', ttsMode === 'ai'), 300);
    };
    function lock(on){
      fbtn.disabled = !!on;
    }
    async function run(extra, quiet, mode){
      if(busy) return; busy = true; lock(true);
      if(!quiet) box.innerHTML = '<div class="ai-loading"><span class="ai-spin"></span>AI 老师正在逐条拆解…<small>长讲解约 10~30 秒，别关页面</small></div>';
      try{
        const t = await aiFetch(aiPrompt(q, picked, extra || '', mode || (longMode ? 'long' : 'short')));
        if(t) push(t);
      }catch(e){
        const msg = String(e && e.message || '');
        const isQuota = msg.indexOf('限流') >= 0 || msg.indexOf('RATE') >= 0 || msg.indexOf('429') >= 0 || msg.indexOf('402') >= 0;
        if(!full){
          box.innerHTML = isQuota
            ? '<div class="ai-err">免费通道额度用完了<small>这是免费公共接口的硬限制（IP 每分钟一次），不是你的网络问题。<br>两条路：① 等 45 秒关掉重开；② 去「我的 → ⚙️ AI 模型设置」填自己的 Key（智谱免费 Key 即可，填完不再排队）。</small></div>'
            : '<div class="ai-err">AI 请求失败：' + esc(msg) + '<small>关掉重开可重试；反复失败就去「我的 → ⚙️ AI 模型设置」填自有 Key</small></div>';
        } else toast(isQuota ? '免费额度用完了，等一下再追问' : ('AI 没连上：' + msg));
      }finally{ busy = false; lock(false); }
    }
    async function doFollow(){
      const ask = fin.value.trim();
      if(!ask || busy) return;
      fin.value = ''; try{ fin.blur(); }catch(_){}
      busy = true; lock(true);
      full += '\n\n【追问】' + ask;
      paint();
      try{
        const t = await aiFetch(aiFollowPrompt(q, picked, full, ask));
        if(t) push(t);
      }catch(e){
        push('（这次没连上 AI：' + e.message + '，稍后再试）');
      }finally{ busy = false; lock(false); }
    }
    fbtn.onclick = doFollow;
    fin.onkeydown = e=>{
      if(e.key === 'Enter' && (e.ctrlKey || e.metaKey)){ e.preventDefault(); doFollow(); }
    };

    if(AI_CACHE[key]){ full = AI_CACHE[key]; paint(); }
    else run('', false, longMode ? 'long' : 'short');
    const _save = ()=>{ if(full) aiCacheSet(key, full); };
    card.addEventListener('click', _save, { once: true });
    const _origClose = close.onclick;
    close.onclick = ()=>{ _save(); clearInterval(_waitTimer); window.__aiWaitNotify = null; _origClose(); };
    const _origMask = mask;
    mask.addEventListener('click', (e)=>{ if(e.target === _origMask) _save(); }, { once: true });
  });
}
function openNote(){
  const item = curItem(); if(!item) return;
  const u = userOf(item.k);
  sheet('笔记 · 第 '+item.q.n+' 题',(card, mask)=>{
    const ta = document.createElement('textarea');
    ta.className = 'note-in';
    ta.placeholder = '记下自己的理解、易错点、口诀…';
    ta.value = u.notes[item.q.i] || '';
    const row = document.createElement('div');
    row.className = 'pfoot';
    row.style.marginTop = '12px';
    const del = document.createElement('button');
    del.className = 'btn btn-default'; del.textContent = '删除';
    const ok = document.createElement('button');
    ok.className = 'btn btn-primary'; ok.textContent = '保存';
    del.onclick = ()=>{ delete u.notes[item.q.i]; save(); mask.remove(); renderPractice(); toast('笔记已删除'); };
    ok.onclick = ()=>{
      const v = ta.value.trim();
      if(v) u.notes[item.q.i] = v; else delete u.notes[item.q.i];
      save(); mask.remove(); renderPractice(); toast(v?'笔记已保存':'笔记已清空');
    };
    row.appendChild(del); row.appendChild(ok);
    card.appendChild(ta); card.appendChild(row);
  });
}

function toggleFav(){
  const item = curItem(); if(!item) return;
  const u = userOf(item.k);
  const i = u.fav.indexOf(item.q.i);
  if(i>-1){ u.fav.splice(i,1); toast('已取消收藏'); }
  else { u.fav.push(item.q.i); toast('已收藏 ⭐'); }
  save(); renderPractice();
}

/* ---- 朗读 ---- */
function stripForTTS(t){
  return plain(t||'')
    .replace(/\[图\]/g,' ')
    .replace(/^\s*\d+\s*[、.．]\s*/,'')   // 去掉题干开头的题号
    .replace(/[A-D][、.．]/g,' ')
    .replace(/[（(]\s*[)）]/g,' ')
    .replace(/_{2,}/g,'填空')
    .replace(/\s+/g,' ')
    .trim();
}
/* ---- 朗读：调用系统 TTS 引擎 ---- */
let ttsVoice = null;
function ttsSupported(){
  return ('speechSynthesis' in window) && (typeof window.SpeechSynthesisUtterance === 'function');
}
function pickZhVoice(){
  if(ttsVoice) return ttsVoice;
  if(!ttsSupported()) return null;
  const vs = window.speechSynthesis.getVoices() || [];
  if(!vs.length) return null;      // 还没加载好，先用系统默认
  ttsVoice = vs.find(v=>/^zh[-_]?(CN|Hans)/i.test(v.lang))
          || vs.find(v=>/^zh/i.test(v.lang))
          || null;
  return ttsVoice;
}
// 长解析必须切段，否则部分安卓 WebView 只念第一句
function ttsChunks(text, max){
  const src = String(text||'').replace(/\s+/g,' ').trim();
  if(!src) return [];
  const parts = src.replace(/([。！？；!?;])/g,'$1\u0001').split('\u0001').filter(Boolean);
  const out = []; let buf = '';
  parts.forEach(p=>{
    if(buf && (buf+p).length > max){ out.push(buf); buf = p; }
    else buf += p;
  });
  if(buf) out.push(buf);
  const fin = [];
  out.forEach(s=>{
    if(s.length <= max*2){ fin.push(s); return; }
    for(let i=0;i<s.length;i+=max) fin.push(s.slice(i, i+max));
  });
  return fin;
}
/* ---- 朗读：优先 ZipVoice 清纯女声（本地服务），失败回退系统 TTS ---- */
 const TTS_SERVER = 'http://127.0.0.1:8849';
 let ttsAudio = null;          // 当前播放的 Audio
 let ttsEngine = 'zipvoice';   // native | zipvoice | system
function hasNativeTTS(){ return !!(window.AndroidTTS && window.AndroidTTS.available && window.AndroidTTS.available()); }
  // ---- 原生 TTS 分段队列 ----
  // Talkify 这类联网引擎对单次长文本会合成到中途断掉且不回回调，
  // 所以必须切段、逐段喂，上一段 onDone 后再发下一段。
  let ttsQueue = [], ttsQI = 0, ttsQRate = 1, ttsQTimer = null, ttsQDead = 0;
  function ttsNativeReset(){
    ttsQueue = []; ttsQI = 0; ttsQDead = 0;
    if(ttsQTimer){ clearTimeout(ttsQTimer); ttsQTimer = null; }
  }
  function ttsNativeFinish(){
    ttsNativeReset();
    if(ttsMode){ ttsMode = null; if($('view-practice').classList.contains('active')) renderPractice(); }
  }
  function ttsNativeNext(){
    if(ttsQTimer){ clearTimeout(ttsQTimer); ttsQTimer = null; }
    if(ttsQI >= ttsQueue.length){ ttsNativeFinish(); return; }
    const seg = ttsQueue[ttsQI++];
    if(!seg){ ttsNativeNext(); return; }
    try{ window.AndroidTTS.speak(seg, ttsQRate); }
    catch(e){ ttsNativeNext(); return; }
    // 看门狗：引擎完全不回回调时兜底推进
    const est = Math.max(6000, Math.round(seg.length * 400 / Math.max(0.5, ttsQRate)) + 5000);
    ttsQTimer = setTimeout(()=>{
      ttsQTimer = null;
      if(ttsQI >= ttsQueue.length){ ttsNativeFinish(); return; }
      ttsQDead++;
      if(ttsQDead >= 3){ ttsNativeFinish(); toast('朗读引擎没响应，已停在这儿'); return; }
      ttsNativeNext();
    }, est);
  }
  // APK 原生 TTS 播完回调（由 MainActivity 注入）
  window.__ttsEnded = function(){
    if(!ttsQueue.length){ if(ttsMode){ ttsMode = null; if($('view-practice').classList.contains('active')) renderPractice(); } return; }
    ttsQDead = 0;
    if(ttsQI < ttsQueue.length){ ttsNativeNext(); return; }
    ttsNativeFinish();
  };

 // 用 APK 原生 TextToSpeech 朗读（分段队列）
 function ttsNative(text, mode){
   ttsNativeReset();
   const chunks = ttsChunks(text, 90);
   if(!chunks.length){ ttsMode = null; renderPractice(); return; }
   ttsMode = mode; ttsEngine = 'native';
   ttsQueue = chunks; ttsQI = 0;
   renderPractice();
   ttsNativeNext();
 }

 // 探测 ZipVoice 服务是否就绪（带超时）
// 系统 TTS（原逻辑，保留作回退）
function ttsSaySystem(text, mode){
  if(!ttsSupported()){ ttsFallback(text); ttsMode=null; return; }
  const syn = window.speechSynthesis;
  const chunks = ttsChunks(text, 120);
  if(!chunks.length) return;
  syn.cancel();
  const seq = ++ttsSeq;
  ttsMode = mode; ttsEngine = 'system';
  const voice = pickZhVoice();
  const rate = +S.settings.rate || 1;
  chunks.forEach((c, i)=>{
    const u = new SpeechSynthesisUtterance(c);
    u.lang = 'zh-CN';
    if(voice) u.voice = voice;
    u.rate = rate; u.pitch = 1; u.volume = 1;
    if(i === chunks.length-1){
      u.onend = u.onerror = ()=>{
        if(seq !== ttsSeq) return;
        ttsMode = null;
        if($('view-practice').classList.contains('active')) renderPractice();
      };
    }
    syn.speak(u);
  });
  renderPractice();
}

// 统一入口：按用户选择的语音引擎分流
//   voice='qingchun' → APK 内置 ZipVoice 清纯女声（失败回退手机语音）
//   voice='phone'    → 手机自带 TextToSpeech
async function ttsSay(text, mode){
  stopSpeak();
  const seq = ++ttsSeq;
  ttsMode = mode;
  renderPractice();
  if(hasNativeTTS()){
    if(seq !== ttsSeq) return;
    ttsNative(text, mode);
    return;
  }
  if(seq !== ttsSeq) return;
  ttsSaySystem(text, mode);
}
function ttsFallback(text){
  const t = String(text||'');
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(t)
      .then(()=>toast('这个浏览器没有 TTS，文字已复制，可用系统朗读'))
      .catch(()=>toast('这个浏览器不支持朗读，换 Chrome 试试'));
  }else{
    toast('这个浏览器不支持朗读，换 Chrome 试试');
  }
}
async function speak(){
  const item = curItem(); if(!item) return;
  if(ttsMode === 'q'){ stopSpeak(); renderPractice(); return; }
  const q = item.q;
  const picked = pickedOf(item);
  let text = '第 '+q.n+' 题。'+stripForTTS(q.q);
  // 朗读顺序必须跟屏幕一致（打乱选项后按 optionOrder 的实际顺序读）
  const speakOrder = optionOrder(item);
  speakOrder.forEach(letter=>{
    const idx = ARR.indexOf(letter);
    if(idx>=0 && q.o[idx]) text += '。'+letter+'，'+stripForTTS(q.o[idx]);
  });
  if(picked || (S.practice && S.practice.mode==='memorize')) text += '。正确答案 '+q.a;
  if(!ttsSupported() && !hasNativeTTS()){ ttsFallback(text); return; }
  ttsSay(text, 'q');
}
async function speakAnalysis(){
  const item = curItem(); if(!item) return;
  if(ttsMode === 'a'){ stopSpeak(); renderPractice(); return; }
  const q = item.q;
  const ai = ARR.indexOf(q.a);
  const rightTxt = ai >= 0 && q.o[ai] ? stripForTTS(q.o[ai]) : '';
  let text = '正确答案 '+q.a+(rightTxt ? '，'+rightTxt : '')+'。解析。';
  text += q.e ? stripForTTS(q.e) : '这道题暂无解析。';
  if(!ttsSupported() && !hasNativeTTS()){ ttsFallback(text); return; }
  ttsSay(text, 'a');
}
/* ---- 重做本题 ---- */
function redoQuestion(){
  const p = S.practice; if(!p) return;
  if(p.mode==='memorize' || p.mode==='review'){ toast('背题/回顾模式不用重做'); return; }
  const item = curItem(); if(!item) return;
  const u = userOf(item.k);
  if(!u.answers[item.q.i]){ toast('这题还没答呢'); return; }
  if(!confirm('清掉这题的作答记录，重新做一次？\n（错题本里的记录也会一起清掉）')) return;
  delete u.answers[item.q.i];
  delete u.wrong[item.q.i];
  delete p.reveal[item.q.i];
  save(); renderPractice();
  toast('已重置，重新选吧');
}

/* ================= 题目总览 ================= */
function qStatus(k, q){
  const u = userOf(k);
  const a = u.answers[q.i];
  if(!a || !a.p) return 'todo';
  return a.ok ? 'right' : 'wrong';
}
function renderCatalog(key, list){
  const box = $('ov-catalog'); if(!box) return;
  box.replaceChildren();
  const dirs = catalogOf(key);
  console.log('[CAT] key='+key+' dirs='+(dirs?dirs.length:0)+' list='+list.length);
  if(!dirs.length){ box.style.display='none'; return; }
  box.style.display='block';

  const byId = {};
  list.forEach(q=>{ byId[q.i] = q; });

  const t = document.createElement('div');
  t.className = 'sec-title';
  t.textContent = '📚 教材目录 · '+subjName(key)+'（'+dirs.length+' 节）';
  box.appendChild(t);

  dirs.forEach(d=>{
    const recs = [];
    (d.sections||[]).forEach(s=>{
      for(let n=s.from; n<=s.to; n++){
        const q = list[n-1];
        if(q) recs.push(q);
      }
    });
    if(!recs.length) return;

    const ch = document.createElement('div');
    ch.className = 'cat-ch';
    const chh = document.createElement('div');
    chh.className = 'cat-ch-h';
    chh.innerHTML = '<span class="cat-caret">▾</span><b>'+esc(d.title)+'</b><small>'+recs.length+' 题</small>';
    chh.onclick = ()=>ch.classList.toggle('closed');
    ch.appendChild(chh);

    const cb = document.createElement('div');
    cb.className = 'cat-ch-b';
    const r = document.createElement('button');
    r.className = 'cat-sec';
    r.innerHTML = '<span>开始练习本节</span><small>'+recs.length+' 题</small>';
    r.onclick = ()=>{ openPractice(key, 'sequence', recs.map(x=>x.i), 0); };
    cb.appendChild(r);
    ch.appendChild(cb);
    box.appendChild(ch);
  });
}
function renderOverview(){
  const key = S.subj;
  if(!S.data[key]){
    loadSubject(key).then(renderOverview).catch(e=>toast(e.message));
    return;
  }
  const list = book(key);
  // 教材目录移到「章节练习」里展示；总览只显示一道一道题
  const ovc = $('ov-catalog'); if(ovc) ovc.style.display='none';
  const u = userOf(key);
  const R = {};
  list.forEach(q=>{ const s=qStatus(key,q); R[s]=(R[s]||0)+1; });
  const counts = {
    all: list.length,
    todo: R.todo||0,
    right: R.right||0,
    wrong: R.wrong||0,
    fav: u.fav.length
  };
  const label = {all:'全部', todo:'未做', right:'答对', wrong:'答错', fav:'收藏'};

  const fbox = $('ov-filters'); fbox.replaceChildren();
  Object.keys(counts).forEach(k=>{
    const b = document.createElement('button');
    b.textContent = label[k]+' '+counts[k];
    b.className = S.ovFilter===k ? 'active' : '';
    b.onclick = ()=>{ S.ovFilter = k; renderOverview(); };
    fbox.appendChild(b);
  });

  const grid = $('ov-grid'); grid.replaceChildren();
  const shown = list.filter(q=>{
    const s = qStatus(key,q);
    if(S.ovFilter==='all') return true;
    if(S.ovFilter==='todo') return s==='todo';
    if(S.ovFilter==='fav') return u.fav.includes(q.i);
    return s===S.ovFilter;
  });
  $('ov-empty').classList.toggle('hide', shown.length>0);

  shown.forEach(q=>{
    const s = qStatus(key,q);
    const b = document.createElement('button');
    b.className = (s==='right'?'right':(s==='wrong'?'wrong':'')) + (u.fav.includes(q.i)?' fav':'');
    b.innerHTML = esc(q.n)+'<small>'+(s==='right'?'对':(s==='wrong'?'错':'未'))+'</small>';
    b.onclick = ()=>{
      const ids = list.map(x=>x.i);
      openPractice(key, 'sequence', ids, ids.indexOf(q.i));
    };
    grid.appendChild(b);
  });
}

/* 批量清空作答记录（保留错题本记录和错误次数），用于整批重做 */
function resetAnswersOf(items){
  let n = 0;
  const byK = {};
  items.forEach(x=>{ (byK[x.k] || (byK[x.k]=[])).push(x.q.i); });
  Object.keys(byK).forEach(k=>{
    const uu = userOf(k);
    byK[k].forEach(i=>{ if(uu.answers[i]){ delete uu.answers[i]; n++; } });
  });
  if(n) save();
  return n;
}

/* ================= 错题本 ================= */
/* ================= 错题勾选 + 自选题库 ================= */
let wrongSelecting = false;      // 勾选模式开没开
let wrongSel = new Set();        // 已勾： '科目key|题id'
let wrongListCache = [];         // 当前过滤后的错题清单
function setKeyOf(x){ return x.k + '|' + x.q.i; }
function ensureSets(){ if(!Array.isArray(S.sets)) S.sets = []; return S.sets; }
function setById(id){ return ensureSets().filter(s=>s.id===id)[0] || null; }
function newSetId(){ return 'set' + Date.now().toString(36) + Math.random().toString(36).slice(2,6); }
function killSelBar(){
  const b = document.getElementById('wrong-selbar'); if(b) b.remove();
  const v = document.getElementById('view-wrong'); if(v) v.style.paddingBottom = '';
}
function selectedWrongItems(){
  const out = [];
  (wrongListCache||[]).forEach(x=>{ if(wrongSel.has(setKeyOf(x))) out.push({k:x.k, i:x.q.i}); });
  return out;
}
function renderSelBar(){
  killSelBar();
  if(!wrongSelecting) return;
  const bar = document.createElement('div');
  bar.id = 'wrong-selbar';
  bar.className = 'sel-bar';
  const n = document.createElement('span');
  n.className = 'n';
  n.textContent = '已选 ' + wrongSel.size + ' 题';
  const allOn = wrongListCache.length > 0 && wrongListCache.every(x=>wrongSel.has(setKeyOf(x)));
  const allBtn = document.createElement('button');
  allBtn.textContent = allOn ? '全不选' : '全选';
  allBtn.onclick = ()=>{
    if(allOn) wrongSel.clear();
    else wrongListCache.forEach(x=>wrongSel.add(setKeyOf(x)));
    const box = document.getElementById('wrong-list');
    if(box) box.querySelectorAll('.wrong-row').forEach(r=>{
      const pk = r.querySelector('.wrong-pick');
      const on = pk && pk.dataset.k && wrongSel.has(pk.dataset.k);
      if(pk){ pk.classList.toggle('on', !!on); pk.textContent = on ? '✓' : ''; }
      r.classList.toggle('picked', !!on);
    });
    renderSelBar();
  };
  const addBtn = document.createElement('button');
  addBtn.className = 'primary';
  addBtn.textContent = '加入题库';
  addBtn.disabled = wrongSel.size === 0;
  addBtn.onclick = ()=>{
    if(!wrongSel.size){ toast('先勾选题目'); return; }
    openSetsSheet(selectedWrongItems());
  };
  const quit = document.createElement('button');
  quit.textContent = '退出';
  quit.onclick = ()=>{ wrongSelecting = false; wrongSel.clear(); renderWrong(); };
  bar.appendChild(n); bar.appendChild(allBtn); bar.appendChild(addBtn); bar.appendChild(quit);
  document.body.appendChild(bar);
  const v = document.getElementById('view-wrong');
  if(v) v.style.paddingBottom = '124px';
}
function toggleWrongPick(x, row, pk){
  const kk = setKeyOf(x);
  if(wrongSel.has(kk)) wrongSel.delete(kk); else wrongSel.add(kk);
  const on = wrongSel.has(kk);
  if(pk){ pk.classList.toggle('on', on); pk.textContent = on ? '✓' : ''; pk.dataset.k = kk; }
  if(row) row.classList.toggle('picked', on);
  renderSelBar();
}
/* 错题页顶部两个入口 */
function buildWrongTools(){
  const wrap = document.createElement('div');
  wrap.className = 'wact';
  const selBtn = document.createElement('button');
  selBtn.className = 'btn btn-default';
  selBtn.textContent = wrongSelecting ? '退出勾选' : '☑ 勾选选题';
  selBtn.onclick = ()=>{ wrongSelecting = !wrongSelecting; wrongSel.clear(); renderWrong(); };
  const setBtn = document.createElement('button');
  setBtn.className = 'btn btn-default';
  setBtn.textContent = '📚 自选题库 ' + ensureSets().length;
  setBtn.onclick = ()=>openSetsSheet(wrongSelecting ? selectedWrongItems() : []);
  wrap.appendChild(selBtn); wrap.appendChild(setBtn);
  return wrap;
}
/* 弹层里输入名字 */
function askName(title, defVal, cb){
  sheet(title, (card, mask)=>{
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.value = defVal || '';
    inp.placeholder = '给这个题库起个名字';
    inp.style.cssText = 'width:100%;box-sizing:border-box;border:1px solid var(--line);border-radius:10px;padding:11px;font-size:15px;background:var(--bg);color:var(--text)';
    const ok = document.createElement('button');
    ok.className = 'btn btn-primary';
    ok.textContent = '确定';
    ok.onclick = ()=>{
      const v = (inp.value || '').trim();
      if(!v){ toast('名字不能空'); return; }
      mask.remove();
      cb(v);
    };
    card.appendChild(inp); card.appendChild(ok);
    setTimeout(()=>{ inp.focus(); inp.select(); }, 130);
  });
}
/* 自选题库管理：新建 / 加入 / 改名 / 删除 / 练习 */
function openSetsSheet(items){
  const sel = items || [];
  sheet('自选题库', (card, mask)=>{
    const sets = ensureSets();
    if(!sets.length){
      const e = document.createElement('div');
      e.style.cssText = 'font-size:12.5px;color:var(--sub);line-height:1.75;padding:2px 2px 12px';
      e.textContent = '还没有自选题库。在错题页点「勾选选题」，勾好再把题存进来，就能攒成自己的题库。';
      card.appendChild(e);
    }
    sets.forEach(st=>{
      const row = document.createElement('div');
      row.className = 'set-row';
      const nm = document.createElement('button');
      nm.className = 'nm';
      nm.innerHTML = esc(st.name) + '<span class="sub">' + st.items.length + ' 题</span>';
      nm.onclick = ()=>{ mask.remove(); practiceSet(st.id); };
      row.appendChild(nm);

      if(sel.length){
        const add = document.createElement('button');
        add.className = 'op';
        add.textContent = '＋加入';
        add.onclick = ()=>{
          const has = {};
          st.items.forEach(x=>{ has[x.k + '|' + x.i] = 1; });
          let n = 0;
          sel.forEach(x=>{
            const kk = x.k + '|' + x.i;
            if(!has[kk]){ st.items.push({k:x.k, i:x.i}); has[kk] = 1; n++; }
          });
          st.t = Date.now();
          save();
          mask.remove();
          toast(n ? ('已加入 ' + n + ' 题到「' + st.name + '」') : '这些题已经在里面了');
          wrongSel.clear(); wrongSelecting = false; renderWrong();
          openSetsSheet();
        };
        row.appendChild(add);
      }

      const rn = document.createElement('button');
      rn.className = 'op';
      rn.textContent = '改名';
      rn.onclick = ()=>{
        mask.remove();
        askName('重命名题库', st.name, (v)=>{
          st.name = v; st.t = Date.now(); save();
          toast('已改名：' + v);
          openSetsSheet(sel);
        });
      };
      row.appendChild(rn);

      const del = document.createElement('button');
      del.className = 'op del';
      del.textContent = '删除';
      del.onclick = ()=>{
        const arr = ensureSets();
        const i = arr.indexOf(st);
        if(i >= 0) arr.splice(i, 1);
        save();
        mask.remove();
        toast('已删除「' + st.name + '」');
        openSetsSheet(sel);
      };
      row.appendChild(del);

      card.appendChild(row);
    });

    const addBtn = document.createElement('button');
    addBtn.className = 'btn btn-primary';
    addBtn.textContent = sel.length ? ('＋ 新建并加入 ' + sel.length + ' 题') : '＋ 新建空题库';
    addBtn.onclick = ()=>{
      mask.remove();
      askName('新建自选题库', '我的错题集 ' + (ensureSets().length + 1), (v)=>{
        const st = {id:newSetId(), name:v, items:sel.map(x=>({k:x.k, i:x.i})), t:Date.now()};
        ensureSets().push(st);
        save();
        toast('已新建「' + v + '」' + (st.items.length ? ('，' + st.items.length + ' 题') : ''));
        wrongSel.clear(); wrongSelecting = false; renderWrong();
        openSetsSheet();
      });
    };
    card.appendChild(addBtn);
  });
}
/* 练一个自选题库 */
async function practiceSet(id){
  const st = setById(id);
  if(!st || !st.items.length){ toast('这个题库还没有题'); return; }
  const need = [];
  st.items.forEach(x=>{ if(!S.data[x.k] && need.indexOf(x.k) < 0) need.push(x.k); });
  if(need.length){
    toast('正在加载题库…');
    try{ await Promise.all(need.map(k=>loadSubject(k).catch(()=>{}))); }catch(e){}
  }
  const items = st.items.map(x=>{
    const q = getQ(x.k, x.i);
    return q ? {k:x.k, q} : null;
  }).filter(Boolean);
  if(!items.length){ toast('题目标不到了，题库可能更新过'); return; }
  S.practice = {key:items[0].k, mode:'wrong', items, index:0, reveal:{}, order:{}, redoWrong:true};
  S.lastPractice = {key:items[0].k, mode:'wrong', items:items.map(x=>({k:x.k, i:x.q.i})), index:0};
  save();
  showView('practice');
  toast('开始练「' + st.name + '」' + items.length + ' 题');
}
function renderWrong(){
  const key = S.subj;
  if(!S.data[key]){
    loadSubject(key).then(renderWrong).catch(e=>toast(e.message));
    return;
  }
  const u = userOf(key);
  $('sw-auto').classList.toggle('on', S.settings.autoRemove);
  $('sw-hide').classList.toggle('on', S.settings.hideWrong);
  $('sw-cross').classList.toggle('on', S.settings.crossWrong);
  document.querySelectorAll('#wrong-seg button').forEach(b=>b.classList.toggle('active', b.dataset.f===S.wrongFilter));

  // 跨科：把其它科目也拉进来
  if(S.settings.crossWrong){
    const others = META.subjects.map(m=>m.key).filter(k=>k!==key && !S.data[k]);
    if(others.length){
      Promise.all(others.map(k=>loadSubject(k))).then(renderWrong).catch(()=>{});
    }
  }

  const t0 = todayStart();
  const keys = S.settings.crossWrong ? META.subjects.map(m=>m.key).filter(k=>S.data[k]) : [key];
  let list = [];
  keys.forEach(k=>{
    const uu = userOf(k);
    book(k).forEach(q=>{
      if(uu.wrong[q.i]) list.push({k, q});
    });
  });
  if(S.wrongFilter==='high') list = list.filter(x=>(userOf(x.k).wrong[x.q.i]||{}).c>=3);
  if(S.wrongFilter==='today') list = list.filter(x=>((userOf(x.k).wrong[x.q.i]||{}).t||0)>=t0);
  if(S.settings.hideWrong) list = list.filter(x=>!((userOf(x.k).answers[x.q.i]||{}).ok));
  list.sort((a,b)=>((userOf(b.k).wrong[b.q.i]||{}).c||0)-((userOf(a.k).wrong[a.q.i]||{}).c||0) || a.q.n-b.q.n);

  // 按错误次数分堆：错1次一堆、错2次一堆、错3次一堆……每堆单独可反复练
  const grouped = [];
  const cntMap = {};
  list.forEach(x=>{
    const c = (userOf(x.k).wrong[x.q.i]||{}).c||1;
    (cntMap[c] || (cntMap[c]=[])).push(x);
  });
  Object.keys(cntMap).map(Number).sort((a,b)=>b-a).forEach(c=>{
    grouped.push({title:'错 '+c+' 次', count:c, items:cntMap[c]});
  });

  wrongListCache = list;
  renderSelBar();
  const box = $('wrong-list'); box.replaceChildren();
  $('wrong-empty').classList.toggle('hide', list.length>0);
  const act = $('wrong-actions'); act.replaceChildren();

  if(list.length){
    const btn = document.createElement('button');
    btn.className = 'btn btn-primary';
    btn.style.marginBottom = '10px';
    btn.textContent = '一键重做全部错题（'+list.length+' 题）';
    btn.onclick = ()=>{
      const cnt = resetAnswersOf(list);
      renderWrong();
      const mixed = S.settings.crossWrong;
      if(mixed){
        const items = list.map(x=>{
          const q = getQ(x.k, x.q.i);
          return q ? {k:x.k, q} : null;
        }).filter(Boolean);
        S.practice = {key:S.subj, mode:'wrong', items, index:0, reveal:{}, order:{}, redoWrong:true};
        S.lastPractice = {key:S.subj, mode:'wrong', items:items.map(x=>({k:x.k,i:x.q.i})), index:0};
        save(); showView('practice');
      }else{
        openPractice(key, 'wrong', list.map(x=>x.q.i), 0);
        if(S.practice) S.practice.redoWrong = true;
      }
      toast('已重置 '+cnt+' 题的作答记录，从头重做「'+list.length+' 题」');
    };
    act.appendChild(btn);
    act.appendChild(buildWrongTools());
  }

  function renderWrongItem(x, realIdx){
    const q = x.q;
    const uu = userOf(x.k);
    const w = uu.wrong[q.i] || {};
    const a = uu.answers[q.i] || {};
    const row = document.createElement('div');
    row.className = 'wrong-row';
    let pk = null;
    const b = document.createElement('button');
    b.className = 'wrong-item';
    b.innerHTML = '<div class="q">'+esc(plain(q.q).slice(0,120))+'</div>'+
      '<div class="m"><span>'+esc(subjName(x.k))+' 第 '+q.n+' 题</span><span>错 <b>'+(w.c||1)+'</b> 次 · 答案 '+esc(q.a)+(a.p?' · 你选 '+esc(a.p):'')+'</span></div>';
    b.onclick = ()=>{
      if(wrongSelecting){ toggleWrongPick(x, row, pk); return; }
      if(S.settings.crossWrong){
        const items = list.map(y=>{
          const qq = getQ(y.k, y.q.i);
          return qq ? {k:y.k, q:qq} : null;
        }).filter(Boolean);
        S.practice = {key:S.subj, mode:'wrong', items, index:realIdx, reveal:{}, order:{}, redoWrong:true};
        showView('practice');
      }else{
        openPractice(key, 'wrong', list.map(y=>y.q.i), realIdx);
        if(S.practice) S.practice.redoWrong = true;
      }
    };
    row.appendChild(b);
    // 勾选模式：右侧出现选择块，点题目本体或点块都算勾
    if(wrongSelecting){
      const kk = setKeyOf(x);
      pk = document.createElement('button');
      pk.className = 'wrong-pick' + (wrongSel.has(kk) ? ' on' : '');
      pk.textContent = wrongSel.has(kk) ? '✓' : '';
      pk.dataset.k = kk;
      pk.onclick = (e)=>{ e.stopPropagation(); toggleWrongPick(x, row, pk); };
      row.appendChild(pk);
      row.classList.toggle('picked', wrongSel.has(kk));
    }
    return row;
  }
  grouped.forEach(g=>{
    const h=document.createElement('div');
    h.className='wrong-chap-h';
    h.innerHTML='<b>📕 '+esc(g.title)+'</b><span>'+g.items.length+' 题</span>';
    const pr = document.createElement('button');
    pr.className = 'wrong-grp-practice';
    pr.textContent = '练这堆';
    pr.onclick = ()=>{
      const items = g.items.map(y=>{
        const qq = getQ(y.k, y.q.i);
        return qq ? {k:y.k, q:qq} : null;
      }).filter(Boolean);
      if(!items.length){ toast('这堆没题'); return; }
      resetAnswersOf(items);
      S.practice = {key:S.subj, mode:'wrong', items, index:0, reveal:{}, order:{}, redoWrong:true};
      S.lastPractice = {key:S.subj, mode:'wrong', items:items.map(x=>({k:x.k,i:x.q.i})), index:0};
      save(); showView('practice');
      toast('「'+g.title+'」共 '+items.length+' 题，已全部重置从头做');
    };
    h.insertBefore(pr, h.querySelector('span'));
    box.appendChild(h);
    g.items.forEach(x=>box.appendChild(renderWrongItem(x, list.indexOf(x))));
  });
  box.appendChild(document.createElement('div'));
}

function exportWrongTxt(list){
  if(!list.length){ toast('没有错题可导'); return; }
  const lines = ['小高学三副 · 错题本', '导出时间：'+new Date().toLocaleString(), '共 '+list.length+' 题', ''];
  list.forEach((x, i)=>{
    const q = x.q;
    const uu = userOf(x.k);
    const w = uu.wrong[q.i] || {};
    const a = uu.answers[q.i] || {};
    lines.push('【'+(i+1)+'】'+subjName(x.k)+' 第 '+q.n+' 题（错 '+(w.c||1)+' 次）');
    lines.push(plain(q.q));
    ARR.forEach((L, k)=>{
      if(q.o[k]) lines.push('  '+L+'. '+plain(q.o[k]));
    });
    lines.push('  正确答案：'+q.a+(a.p?('   你的答案：'+a.p):''));
    if(q.e) lines.push('  解析：'+plain(q.e));
    lines.push('');
  });
  const blob = new Blob([lines.join('\n')], {type:'text/plain;charset=utf-8'});
  const el = document.createElement('a');
  el.href = URL.createObjectURL(blob);
  el.download = '错题本_'+new Date().toISOString().slice(0,10)+'.txt';
  document.body.appendChild(el); el.click(); el.remove();
  setTimeout(()=>URL.revokeObjectURL(el.href), 4000);
  toast('已导出 '+list.length+' 道错题');
}

/* ================= 模拟考试 ================= */
function bindChips(){
  $('chip-count').querySelectorAll('button').forEach(b=>{
    b.onclick = ()=>{
      $('chip-count').querySelectorAll('button').forEach(x=>x.classList.remove('active'));
      b.classList.add('active'); S.examCfg.count = +b.dataset.v;
    };
  });
  $('chip-time').querySelectorAll('button').forEach(b=>{
    b.onclick = ()=>{
      $('chip-time').querySelectorAll('button').forEach(x=>x.classList.remove('active'));
      b.classList.add('active'); S.examCfg.min = +b.dataset.v;
    };
  });
  $('chip-scope').querySelectorAll('button').forEach(b=>{
    b.onclick = ()=>{
      $('chip-scope').querySelectorAll('button').forEach(x=>x.classList.remove('active'));
      b.classList.add('active'); S.examCfg.scope = b.dataset.v;
      updateExamTip();
    };
  });
}
function updateExamTip(){
  const sc = S.examCfg.scope;
  const u = userOf(S.subj);
  let n = 0, label = '';
  if(sc==='cur'||sc==='all'){
    n = sc==='cur' ? ((subjMeta(S.subj)||{}).count||0) : META.total;
    label = sc==='cur' ? subjName(S.subj) : '四科混合';
  }else if(sc==='wrong'){ n = Object.keys(u.wrong).length; label = '本错题'; }
  else { n = u.fav.length; label = '收藏题'; }
  const c = S.examCfg.count===0 ? n : Math.min(S.examCfg.count, n);
  $('exam-tip').textContent = label+'可用 '+n+' 题，本次出 '+c+' 题，'+
    (S.examCfg.min?('限时 '+S.examCfg.min+' 分钟'):'不限时');
}

async function startExam(){
  if(S.exam && S.exam.running){ toast('考试进行中'); return; }
  try{ if(window.__AUTOBAK) window.__AUTOBAK.snapshot('startExam'); }catch(_){}
  const cfg = S.examCfg;
  let units = [];   // 抽题单元：单题=1单元；关联组(同 q.g)=整组1单元
  try{
    await loadCatalog();   // 确保章节目录就绪，屏蔽过滤才准确
    const collectUnits = (k)=>{
      const arr = book(k);
      const local = [], mapG = {};
      arr.forEach(q=>{
        if(q.g){
          let u = mapG[q.g];
          if(!u){ u = {k:k, g:q.g, ids:[]}; mapG[q.g] = u; local.push(u); }
          u.ids.push({i:q.i, gi:q.gi||0, n:q.n||0});
        }else{
          local.push({k:k, g:null, ids:[{i:q.i, gi:0, n:q.n||0}]});
        }
      });
      local.forEach(u=>{ if(u.ids.length>1) u.ids.sort((a,b)=>a.gi-b.gi); });
      local.forEach(u=>units.push(u));
    };
    if(cfg.scope==='cur'){
      await loadSubject(S.subj);
      collectUnits(S.subj);
    }else if(cfg.scope==='all'){
      for(const m of META.subjects) await loadSubject(m.key);
      META.subjects.forEach(m=>collectUnits(m.key));
    }else if(cfg.scope==='wrong'){
      await loadSubject(S.subj);
      const u = userOf(S.subj);
      Object.keys(u.wrong).filter(id=>getQ(S.subj,id)).forEach(id=>{
        units.push({k:S.subj, g:null, ids:[{i:id, gi:0, n:(getQ(S.subj,id)||{}).n||0}]});
      });
    }else{
      await loadSubject(S.subj);
      const u = userOf(S.subj);
      u.fav.filter(id=>getQ(S.subj,id)).forEach(id=>{
        units.push({k:S.subj, g:null, ids:[{i:id, gi:0, n:(getQ(S.subj,id)||{}).n||0}]});
      });
    }
  }catch(e){ toast(e.message); return; }

  // 屏蔽章节：整单元过滤（组内任一题被屏蔽 → 整组不进池，保证组完整）
  const unitBefore = units.length;
  units = units.filter(u=>u.ids.every(x=>{
    const q = getQ(u.k, x.i);
    return q && !isQuestionBlocked(u.k, q.n);
  }));
  const blockedCnt = unitBefore - units.length;
  if(!units.length){ toast('这个范围没有题（可能被章节屏蔽全滤掉了）'); return; }
  const picked = shuffle(units);
  const n = cfg.count===0 ? picked.length : Math.min(cfg.count, picked.length);
  const drawnUnits = picked.slice(0,n);
  // 展开为小题序列；每项记录所属单元序号 u（组内题 u 相同）
  const items = [];
  drawnUnits.forEach((u, ui)=>{
    u.ids.forEach(x=>{ items.push({k:u.k, i:x.i, u:ui}); });
  });
  if(blockedCnt) toast('已按章节屏蔽排除 '+blockedCnt+' 题');
  S.exam = {
    items, unitTotal: drawnUnits.length, index:0, answers:{}, running:true, done:false,
    left: cfg.min? cfg.min*60 : 0, countUp: !cfg.min,
    elapsed:0, timer:null, score:0, scope:cfg.scope
  };
  $('exam-setup').classList.remove('hide');
  $('exam-setup').classList.add('hide');
  $('exam-doing').classList.remove('hide');
  $('exam-result').classList.add('hide');

  clearInterval(S.exam.timer);
  S.exam.timer = setInterval(tickExam, 1000);
  renderExam();
  saveExamState();
}

function tickExam(){
  const e = S.exam; if(!e || !e.running) return;
  e.elapsed++;
  if(e.countUp){ e.left = e.elapsed; }
  else{
    e.left--;
    if(e.left<=0){ e.left = 0; finishExam(true); return; }
  }
  const t = $('exam-timer');
  if(t) t.textContent = fmtTime(e.left);
}

let examNextTimer = null;
function examAutoAdvance(){
  const e = S.exam;
  if(!e || !e.running || !S.settings.examAutoNext) return;
  clearTimeout(examNextTimer);
  // 立刻跳，不等待（速度优先）
  if(e.index < e.items.length - 1) examNext();
}
function examNext(){
  const e = S.exam;
  if(!e || !e.running) return;
  if(e.index >= e.items.length-1){ toast('已经是最后一题，交卷吧'); return; }
  e.index++;
  renderExam(); window.scrollTo(0,0);
}
function examKey(it){ return it.k+'|'+it.i; }
function examCur(){ const e=S.exam; return e? e.items[e.index] : null; }

/* ===== 倒计时：可自改 + 自动重算 ===== */
function todayStr(){
  const d=new Date();
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
function examTargetDate(){
  // 优先用考试日期锚点；没有则按今天+examDays 推算
  if(S.settings.examBase && /^\d{4}-\d{2}-\d{2}$/.test(S.settings.examBase)){
    const p=S.settings.examBase.split('-').map(Number);
    return new Date(p[0],p[1]-1,p[2]);
  }
  const d=new Date(); d.setHours(0,0,0,0);
  d.setDate(d.getDate() + (Number(S.settings.examDays)||0));
  return d;
}
function daysUntilExam(){
  const t=examTargetDate();
  const n=new Date(); n.setHours(0,0,0,0);
  return Math.ceil((t-n)/86400000);
}
function updateCountdown(){
  const row=$('ec-days-row'), de=$('ec-days');
  if(!de && !row) return;
  const base = String(S.settings.examBase||'');
  const set = /^\d{4}-\d{2}-\d{2}$/.test(base);
  // 没设日期就不编数字：直接显示待设置，不再凭空跳个 130
  if(!set){
    if(row) row.innerHTML = '还没设置考试日期，点这里设置 ›';
    return;
  }
  const n=daysUntilExam();
  let tail = ' 天 ›';
  if(n===0) tail = ' 天（就是今天）›';
  else if(n<0) tail = ' 天（已过）›';
  if(row) row.innerHTML = '距离考试还有 <b id="ec-days">'+(n>0?n:0)+'</b>'+tail;
  else de.textContent = String(n>=0? n : 0);
}
function openExamDaySetting(){
  const t=examTargetDate();
  sheet('设置考试倒计时',(card,mask)=>{
    const wrap=document.createElement('div');
    wrap.style.cssText='display:flex;flex-direction:column;gap:14px';
    // 方式一：直接填天数
    const row1=document.createElement('div');
    row1.innerHTML='<div style="font-size:12.5px;color:var(--sub);margin-bottom:6px">距考试天数（从今天起算）</div>'
      +'<input id="ecd-days" type="number" min="0" value="'+(Number(S.settings.examDays)||'')+'" '
      +'style="width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--text);font-size:15px">';
    // 方式二：直接填考试日期
    const row2=document.createElement('div');
    row2.innerHTML='<div style="font-size:12.5px;color:var(--sub);margin-bottom:6px">或直接选考试日期</div>'
      +'<input id="ecd-date" type="date" value="'+todayStr()+'" '
      +'style="width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--text);font-size:15px">';
    const tip=document.createElement('div');
    tip.style.cssText='font-size:11px;color:var(--sub);line-height:1.6';
    tip.textContent='小提示：填天数后会自动按今天重新计时；若填了考试日期，则以日期为准，每天自动递减。';
    const btn=document.createElement('button');
    btn.className='btn btn-primary';
    btn.style.cssText='width:100%;margin-top:4px';
    btn.textContent='保存并重新计时';
    btn.onclick=()=>{
      const dayVal=$('ecd-days').value.trim();
      const dateVal=$('ecd-date').value.trim();
      if(dateVal && /^\d{4}-\d{2}-\d{2}$/.test(dateVal)){
        S.settings.examBase=dateVal;
        const dd=new Date(dateVal+'T00:00:00');
        if(!isNaN(dd.getTime())){
          const n=new Date(); n.setHours(0,0,0,0);
          S.settings.examDays=Math.max(0,Math.round((dd-n)/86400000));
        }
      } else if(dayVal!==''){
        const n=Math.max(0,parseInt(dayVal,10)||0);
        S.settings.examDays=n;
        // 锚定为目标日期，之后逐日递减，才是真正的“重新计时”
        const d=new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate()+n);
        S.settings.examBase = d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
      }
      save(); updateCountdown(); mask.remove();
      toast('倒计时已设为 '+daysUntilExam()+' 天');
    };
    wrap.appendChild(row1); wrap.appendChild(row2); wrap.appendChild(tip); wrap.appendChild(btn);
    card.appendChild(wrap);
  });
}
function updateExamHero(){
  const hs = S.history.slice().reverse();
  const recent = hs.slice(0,5);
  const avg = recent.length ? Math.round(recent.reduce((s,h)=>s+(h.total? h.right/h.total*100:0),0)/recent.length*10)/10 : 0;
  const se = $('ec-score'); if(se) se.textContent = avg ? avg.toFixed(1) : '—';
  const pl = (typeof passLineOf === 'function') ? passLineOf(S.subj) : 90;
  const pass = hs.filter(h=>h.total && (h.right/h.total*100) >= pl).length;
  const pe = $('ec-pass'); if(pe) pe.textContent = pass;
  const u = userOf(S.subj);
  const we = $('ec-wrong'); if(we) we.textContent = Object.keys(u.wrong).length;
  // 距考试天数：examBase(考试日期) + examDays，改后自动重算
  updateCountdown();
}
function renderExam(){
  const e = S.exam;
  if(!e || e.done){
    $('exam-setup').classList.toggle('hide', !!(e&&e.done));
    $('exam-doing').classList.add('hide');
    $('exam-result').classList.toggle('hide', !(e&&e.done));
    if(e && e.done) renderExamResult();
    else { updateExamTip(); updateExamHero(); }
    return;
  }
  if(!e.running){ $('exam-setup').classList.remove('hide'); $('exam-doing').classList.add('hide'); $('exam-result').classList.add('hide'); updateExamTip(); updateExamHero(); return; }

  $('exam-setup').classList.add('hide');
  $('exam-doing').classList.remove('hide');
  $('exam-result').classList.add('hide');

  const it = examCur(); if(!it) return;
  const q = getQ(it.k, it.i); if(!q) return;
  const grp = groupOf(it.k, q.i);
  $('exam-prog').textContent = '第 '+((it.u||0)+1)+' / '+(e.unitTotal||e.items.length)+' 题';
  $('exam-timer').textContent = fmtTime(e.left);
  $('exam-no').textContent = (grp? '关联题 '+grp.idx+'/'+grp.total : '第 '+q.n+' 题')+' · '+subjName(it.k);
  $('exam-badges').innerHTML = '';
  if(grp && q.sm){
    const st=(q.q||'').replace(/\[\[IMG:[^\]]+\]\]/g,'').trim();
    $('exam-question').innerHTML=(st?'<span class="gstem">'+esc(st)+'</span>':'')+'<b>第 '+grp.idx+' 小题：</b>'+rich(q.sm);
  } else {
    $('exam-question').innerHTML = rich(q.q);
  }

  // 关联题组图（第16章传真图）：考试页也显示
  let efig = $('exam-fig');
  if(!efig){
    efig = document.createElement('div');
    efig.id = 'exam-fig'; efig.className = 'gfig';
    $('exam-question').parentNode.insertBefore(efig, $('exam-question'));
  }
  efig.replaceChildren();
  if(grp && grp.imgs && grp.imgs.length){
    grp.imgs.forEach((name, i)=>{
      const f = document.createElement('figure');
      const im = document.createElement('img');
      im.src = 'images/' + name; im.alt=''; im.loading='lazy'; im.style.cursor='zoom-in';
      const tg = document.createElement('span'); tg.className='tag'; tg.textContent='图'+(i+1);
      f.appendChild(im); f.appendChild(tg); efig.appendChild(f);
    });
  }

  // 关联题 1~10 小题切换（本地模拟，仅气象传真图组）
  let edots = $('exam-dots');
  if(!edots){
    edots = document.createElement('div');
    edots.id = 'exam-dots'; edots.className = 'gdots';
    $('exam-options').parentNode.insertBefore(edots, $('exam-options'));
  }
  edots.replaceChildren();
  if(grp){
    grp.ids.forEach((gid, gi)=>{
      const pos = e.items.findIndex(x=>x.i===gid);
      if(pos < 0) return;
      const b = document.createElement('button');
      const answered = !!e.answers[examKey(e.items[pos])];
      if((gi+1)===grp.idx) b.className = 'cur';
      else if(answered) b.className = 'ans';
      b.textContent = gi+1;
      b.onclick = ()=>{ e.index = pos; renderExam(); window.scrollTo(0,0); };
      edots.appendChild(b);
    });
  }
  const picked = e.answers[examKey(it)];
  const box = $('exam-options'); box.replaceChildren();
  ARR.forEach((letter,idx)=>{
    const b = document.createElement('button');
    b.className = 'option'+(picked===letter?' picked':'');
    b.innerHTML = '<span class="letter">'+letter+'</span><span class="content">'+
      (rich(q.o[idx]||'')||'<span style="opacity:.5">—</span>')+'</span>';
    b.onclick = ()=>{
      if(!S.exam || !S.exam.running) return;
      const kk = examKey(it);
      if(e.answers[kk]===letter) delete e.answers[kk];
      else e.answers[kk] = letter;
      renderExam();
      examAutoAdvance();
    };
    box.appendChild(b);
  });
  $('exam-prev').disabled = e.index===0;
  $('exam-next').textContent = e.index===e.items.length-1 ? '最后一题' : '下一题';
}

function openAnswerCard(){
  const e = S.exam; if(!e) return;
  // 按“题位(单元)”聚合：关联组10小题=1格
  const umap = {};
  e.items.forEach((it, idx)=>{
    const ui = it.u||0;
    if(!umap[ui]) umap[ui] = {first:idx, idxList:[]};
    umap[ui].idxList.push(idx);
  });
  const ukeys = Object.keys(umap).map(Number).sort((a,b)=>a-b);
  const totalUnits = ukeys.length;
  let answeredUnits = 0;
  ukeys.forEach(ui=>{
    if(umap[ui].idxList.some(idx=>e.answers[examKey(e.items[idx])])) answeredUnits++;
  });
  sheet('答题卡 · 已答 '+answeredUnits+' / '+totalUnits,(card, mask)=>{
    const grid = document.createElement('div');
    grid.className = 'card-grid';
    ukeys.forEach((ui, order)=>{
      const u = umap[ui];
      const last = u.idxList[u.idxList.length-1];
      const isCur = (e.index>=u.first && e.index<=last);
      const anyAns = u.idxList.some(idx=>e.answers[examKey(e.items[idx])]);
      const b = document.createElement('button');
      b.className = (anyAns?'ans':'') + (isCur?' cur':'');
      b.textContent = order+1;
      b.onclick = ()=>{ e.index = u.first; mask.remove(); renderExam(); window.scrollTo(0,0); };
      grid.appendChild(b);
    });
    card.appendChild(grid);
    const tip = document.createElement('div');
    tip.style.cssText = 'font-size:12px;color:var(--sub);margin-top:12px';
    tip.textContent = '蓝色=已作答，描边=当前题。点题号直接跳（含多小问的题算一格）。';
    card.appendChild(tip);
  });
}

function finishExam(auto){
  const e = S.exam; if(!e || !e.running) return;
  clearInterval(e.timer);
  clearExamState();
  e.running = false; e.done = true;

  let right = 0, wrong = 0, blank = 0;
  const ustat = {};   // 单元 -> {total, correct, answered}
  e.items.forEach(it=>{
    const q = getQ(it.k, it.i); if(!q) return;
    const ui = it.u||0;
    if(!ustat[ui]) ustat[ui] = {total:0, correct:0, answered:0};
    ustat[ui].total++;
    const kk = examKey(it);
    const p = e.answers[kk];
    const u = userOf(it.k);
    if(p){
      ustat[ui].answered++;
      const ok = p===q.a;
      u.answers[q.i] = {p, ok, t:Date.now(), ch:q.ch||'', sec:q.sec||''};
      if(ok){ ustat[ui].correct++; if(S.settings.autoRemove) delete u.wrong[q.i]; }
      else{
        const w = u.wrong[q.i] || {c:0,t:0};
        w.c=(w.c||0)+1; w.t=Date.now(); u.wrong[q.i]=w;
      }
    }
  });
  // 一个关联组=1题：组内全对→该题对；全未答→该题空；否则→该题错
  Object.keys(ustat).forEach(ui=>{
    const s = ustat[ui];
    if(s.answered===0){ blank++; }
    else if(s.correct===s.total){ right++; }
    else { wrong++; }
  });
  const _unitTotal = Object.keys(ustat).length;
  e.score = right; e.stat = {right, wrong, blank, total:_unitTotal};
  S.lastPractice = null;

  // 记录考试历史 + 当日刷题量
  logDay(right + wrong);
  S.history.push({
    t: Date.now(),
    scope: e.scope,
    name: (e.scope==='all' ? '四科混合' : subjName(S.subj)),
    right, total: (e.stat? e.stat.total : e.items.length),
    used: e.elapsed
  });
  if(S.history.length > 2000) S.history = S.history.slice(-2000);   // 只为防爆，2000 场以内全留

  save();
  toast(auto?'时间到，已自动交卷':'已交卷');
  renderExam();
}

function examPerScore(total){
  // 每题分值：满分 100 均摊到题数（160 题 = 0.625 分/题）
  const n = total || 1;
  return 100 / n;
}
function examScoreOf(right, total){
  // 得分 = 答对数 × 每题分值，保留一位小数
  return Math.round(right * examPerScore(total) * 10) / 10;
}
function examPerStr(total){
  const per = examPerScore(total);
  return String(Math.round(per * 1000) / 1000);
}
function renderExamResult(){
  const e = S.exam;
  const st = e.stat || {right:e.score||0, wrong:0, blank:0, total:e.items.length};
  const total = st.total || 1;
  const score = examScoreOf(st.right, total);
  const passLine = (typeof passLineOf === 'function') ? passLineOf(S.subj) : 90;
  $('exam-score').textContent = score + ' 分';
  $('exam-rate').textContent = st.right + ' / ' + total + ' 题答对 · 每题 ' + examPerStr(total) + ' 分 · 满分 100'
    + (score >= passLine
        ? ' · 已达合格线 ' + passLine + ' 分 🎉'
        : ' · 距合格线 ' + passLine + ' 分还差 ' + (Math.round((passLine - score) * 10) / 10) + ' 分');
  $('r-total').textContent = st.total;
  $('r-right').textContent = st.right;
  $('r-wrong').textContent = st.wrong;
  $('r-blank').textContent = st.blank;
  $('r-time').textContent = fmtTime(e.elapsed);
  $('r-acc').textContent = Math.min(pct(st.right, st.total),100)+'%';
}

function reviewExam(){
  const e = S.exam; if(!e) return;
  const items = e.items.map(it=>{
    const q = getQ(it.k, it.i);
    return q ? {k:it.k, q} : null;
  }).filter(Boolean);
  S.practice = {key:S.subj, mode:'review', items, index:0, reveal:{}, order:{}, review:e.answers};
  showView('practice');
}

/* ================= 我的 ================= */
function streakDays(){
  let n = 0;
  const d = new Date();
  // 今天没做题就从昨天算起，避免早晚差一天
  if(!S.log[dayKey(d)]) d.setDate(d.getDate()-1);
  while(true){
    if(S.log[dayKey(d)]){ n++; d.setDate(d.getDate()-1); }
    else break;
  }
  return n;
}
function dayCountMap(){
  const m = {};
  Object.keys(S.user).forEach(k=>{
    const a = (S.user[k]||{}).answers || {};
    Object.keys(a).forEach(id=>{
      const t = (a[id]||{}).t; if(!t) return;
      const kk = dayKey(new Date(t));
      m[kk] = (m[kk]||0) + 1;
    });
  });
  Object.keys(S.log||{}).forEach(k=>{ m[k] = Math.max(m[k]||0, S.log[k]||0); });
  return m;
}
function renderHeat(){
  const box = $('heat'); if(!box) return;
  box.replaceChildren();
  const today = new Date(); today.setHours(0,0,0,0);
  // 最后一格固定为本周日，往前 6 周 = 42 格，行行齐整
  const end = new Date(today);
  end.setDate(end.getDate() + (6 - ((today.getDay()+6)%7)));
  const start = new Date(end);
  start.setDate(start.getDate() - 41);
  const counts = dayCountMap();
  const todayK = dayKey();
  const vals = [];
  for(let i=0;i<42;i++){
    const d = new Date(start);
    d.setDate(start.getDate()+i);
    const k = dayKey(d);
    vals.push({d, k, n: counts[k]||0, future: d>today});
  }
  const max = Math.max(1, ...vals.map(v=>v.n));
  vals.forEach(v=>{
    const i = document.createElement('i');
    if(v.future){
      i.className = 'fu';
    }else{
      const lv = v.n===0 ? 0 : Math.min(4, 1 + Math.floor((v.n/max)*3.99));
      if(lv) i.className = 'h'+lv;
    }
    if(v.k===todayK) i.classList.add('today');
    i.title = v.k+' · '+(v.future ? '还没到' : v.n+' 题');
    box.appendChild(i);
  });
  const st = streakDays();
  const todayN = counts[todayK]||0;
  $('streak-txt').textContent = '连续 '+st+' 天 · 今日 '+todayN+' 题';
}
function renderHistory(){
  const box = $('hist-list'); if(!box) return;
  box.replaceChildren();
  const h = S.history.slice().reverse();
  $('hist-count').textContent = h.length ? '（'+h.length+' 场）' : '';
  if(!h.length){
    const e = document.createElement('div');
    e.className = 'hist-item';
    e.style.color = 'var(--sub)';
    e.textContent = '还没考过试，去「考试」那边来一场吧。';
    box.appendChild(e);
    return;
  }
  h.forEach(x=>{
    const d = new Date(x.t);
    const p = pct(x.right, x.total);
    const row = document.createElement('div');
    row.className = 'hist-item';
    row.innerHTML = '<div class="l"><div>'+esc(x.name||'模拟考试')+' · '+x.total+' 题</div>'+
      '<div class="t">'+d.toLocaleString()+' · 用时 '+fmtTime(x.used||0)+' · 得分 '+(Math.round(p*10)/10)+' 分（正确率 '+p+'%）</div></div>'+
      '<div class="s">'+x.right+'/'+x.total+'</div>';
    box.appendChild(row);
  });
}

function renderMine(){
  const key = S.subj;
  const u = userOf(key);
  const doneIds = Object.keys(u.answers);
  let right = 0;
  doneIds.forEach(id=>{ if((u.answers[id]||{}).ok) right++; });
  const t0 = todayStart();
  const today = doneIds.filter(id=>((u.answers[id]||{}).t||0)>=t0).length;

  $('m-done').textContent = doneIds.length;
  $('m-acc').textContent = Math.min(pct(right, doneIds.length),100)+'%';
  $('m-today').textContent = today;
  let wrongAll = 0;
  Object.keys(S.user).forEach(k=>{ wrongAll += Object.keys(S.user[k].wrong||{}).length; });
  $('m-wrong').textContent = wrongAll;

  $('sw-autonext').classList.toggle('on', S.settings.autoNext);
  $('sw-examauto').classList.toggle('on', S.settings.examAutoNext);
  $('sw-shuffleopt').classList.toggle('on', S.settings.shuffleOpt);
  $('sw-autotts').classList.toggle('on', S.settings.autoTts);
  $('fs-row').querySelectorAll('button').forEach(b=>b.classList.toggle('active', +b.dataset.fs===S.settings.fs));
  $('rate-row').querySelectorAll('button').forEach(b=>b.classList.toggle('active', +b.dataset.rate===+S.settings.rate));
  if($('voice-row')) $('voice-row').querySelectorAll('button').forEach(b=>b.classList.toggle('active', b.dataset.voice===(S.settings.voice||'phone')));

  renderThemePicker();
  renderHeat();
  renderHistory();

  // 笔记
  const box = $('notes-list'); box.replaceChildren();
  const all = [];
  Object.keys(S.user).forEach(k=>{
    const uu = S.user[k];
    Object.keys(uu.notes||{}).forEach(id=>{
      const q = getQ(k,id);
      all.push({k, id, q, text:uu.notes[id]});
    });
  });
  all.sort((a,b)=>(a.k===key?0:1)-(b.k===key?0:1));
  $('note-count').textContent = all.length ? '（'+all.length+' 条）' : '';
  if(!all.length){
    const e = document.createElement('div');
    e.className = 'note-item';
    e.style.color = 'var(--sub)';
    e.textContent = '还没有笔记，做题时点「📝 笔记」就能记。';
    box.appendChild(e);
    return;
  }
  all.forEach(n=>{
    const b = document.createElement('button');
    b.className = 'note-item';
    b.innerHTML = '<div class="t">'+esc(subjName(n.k))+' · '+(n.q?('第 '+n.q.n+' 题'):esc(n.id))+'</div>'+esc(n.text);
    b.onclick = ()=>{
      if(!n.q){ toast('这条笔记对应的题目已不在题库'); return; }
      openPractice(n.k, 'sequence', book(n.k).map(x=>x.i), n.q.n-1);
    };
    box.appendChild(b);
  });
}

/* ================= 备份 ================= */
/* 原生文件桥：AndroidFile.saveText / listBackups / readText，走 MediaStore 落盘到 Download，免权限弹窗 */
function hasFileBridge(){
  try{ return !!(window.AndroidFile && AndroidFile.saveText); }catch(e){ return false; }
}
/* 本地导入兜底：没有原生桥时，用 textarea 粘贴 JSON */
function importByPaste(){
  sheet('粘贴备份内容', (card, mask)=>{
    const tip = document.createElement('div');
    tip.style.cssText = 'font-size:12px;color:var(--sub);line-height:1.6;margin-bottom:8px';
    tip.textContent = '把导出的 json 全文粘到下面，点「导入」即可。设备文件选择器不可用时用这条路。';
    const ta = document.createElement('textarea');
    ta.placeholder = '粘贴 { "app":"小高学三副", ... } 全文';
    ta.style.cssText = 'width:100%;height:180px;box-sizing:border-box;border:1px solid var(--line);border-radius:10px;padding:9px;font-size:12px;background:var(--bg);color:var(--text);font-family:monospace';
    const ok = document.createElement('button');
    ok.className = 'btn btn-primary';
    ok.style.marginTop = '10px';
    ok.textContent = '导入';
    ok.onclick = ()=>{
      const txt = ta.value.trim();
      if(!txt){ toast('内容为空'); return; }
      try{
        applyBackup(txt);
        mask.remove();
      }catch(err){ toast('格式不对：'+err.message); }
    };
    card.appendChild(tip); card.appendChild(ta); card.appendChild(ok);
    setTimeout(()=>ta.focus(), 120);
  });
}
/* 统一的备份应用逻辑 */
function applyBackup(text){
  const d = JSON.parse(text);
  if(!d || typeof d.user!=='object' || !d.user) throw new Error('格式不对');
  // 所有科目的答题记录 / 错题 / 笔记
  S.user = d.user;
  if(d.settings){
    Object.assign(S.settings, d.settings);
    if(!d.settings._goal10){ if(typeof S.settings.dailyGoal==='number') S.settings.dailyGoal *= 10; S.settings._goal10 = true; }
  }
  if(d.log && typeof d.log==='object') S.log = d.log;
  // 所有考试记录，不截断
  if(Array.isArray(d.history)) S.history = d.history;
  if(d.blocked && typeof d.blocked==='object') S.blocked = d.blocked;
  if(d.lastPractice && typeof d.lastPractice==='object') S.lastPractice = d.lastPractice;
  if(d.lastBySubj && typeof d.lastBySubj==='object') S.lastBySubj = d.lastBySubj;
  if(!S.lastBySubj) S.lastBySubj = {};
  if(d.lastPractice && d.lastPractice.key && Array.isArray(d.lastPractice.items)
     && d.lastPractice.items.length){
    S.lastBySubj[d.lastPractice.key] = {key:d.lastPractice.key, mode:d.lastPractice.mode,
      items:d.lastPractice.items, index:d.lastPractice.index||0};
  }
  if(Array.isArray(d.sets)) S.sets = d.sets.filter(x=>x && Array.isArray(x.items));
  applySettings();
  if(d.subj && subjMeta(d.subj)) S.subj = d.subj;
  save();
  const st = backupStats();
  toast('导入成功：' + backupSummary(st));
  try{ renderMine(); }catch(e){}
  try{ renderHistory(); }catch(e){}
  try{ updateExamHero(); }catch(e){}
  showView('home');
}
/* 备份内容统计：用于核对导出的到底有多少东西 */
function backupStats(){
  const per = {}; let ans = 0, wrong = 0, notes = 0;
  Object.keys(S.user||{}).forEach(k=>{
    const u = S.user[k] || {};
    const a = Object.keys(u.answers||{}).length;
    const w = Object.keys(u.wrong||{}).length;
    const n = Object.keys(u.notes||{}).length;
    ans += a; wrong += w; notes += n;
    if(a || w || n) per[k] = {answers:a, wrong:w, notes:n};
  });
  return {
    subjects: Object.keys(per).length,
    answers: ans, wrong: wrong, notes: notes,
    exams: (S.history||[]).length,
    per: per
  };
}
function backupSummary(st){
  return st.subjects + ' 科 · 答题 ' + st.answers + ' 条 · 错题 ' + st.wrong
    + ' 条 · 笔记 ' + st.notes + ' 条 · 考试 ' + st.exams + ' 场'
    + (st.chapters ? ' · 章节 ' + st.chapters + ' 章' : '');
}
/* 每科每章：题量 / 已做 / 答对 / 答错 / 正确率 */
function chapterStatsOf(key){
  const u = S.user[key] || {};
  const ans = u.answers || {};
  const map = {};
  const cell = (ch)=>{
    if(!map[ch]) map[ch] = {ch:ch, total:0, answered:0, right:0, wrong:0, rate:0};
    return map[ch];
  };
  // ① 答题记录聚合（优先用记录里固化的章，老数据回查题库）
  Object.keys(ans).forEach(id=>{
    const a = ans[id] || {};
    let ch = a.ch;
    if(!ch){ const q = getQ(key, id); ch = (q && q.ch) || '未分章'; }
    const m = cell(ch);
    if(a.p){ m.answered++; if(a.ok) m.right++; else m.wrong++; }
  });
  // ② 题库已加载时补全每章题量
  try{
    if(S.idx[key]){
      book(key).forEach(q=>{ cell((q && q.ch) || '未分章').total++; });
    }
  }catch(e){}
  const arr = Object.keys(map).map(k=>{
    const m = map[k];
    m.rate = m.answered ? Math.round(m.right / m.answered * 1000) / 10 : 0;
    return m;
  });
  arr.sort((a,b)=>String(a.ch).localeCompare(String(b.ch), 'zh'));
  return arr;
}
/* 全科目章节统计（备份用） */
function allChapterStats(){
  const out = {};
  let chapters = 0;
  (META.subjects||[]).forEach(m=>{
    const arr = chapterStatsOf(m.key);
    if(!arr.length) return;
    out[m.key] = {name: m.name, chapters: arr};
    chapters += arr.length;
  });
  return {map: out, count: chapters};
}
/* ================= 备份内容组装 ================= */
function buildBackupPayload(){
  const st = backupStats();
  let cs = {map:{}, count:0};
  try{ cs = allChapterStats(); }catch(e){}
  st.chapters = cs.count;
  return {
    app:'小高学三副', v:5, at:new Date().toISOString(),
    subj:S.subj, user:S.user, history:S.history,
    log:S.log, settings:S.settings, lastPractice:S.lastPractice, blocked:S.blocked, sets:S.sets,
    chapters: cs.map, stats: st
  };
}
/* ================= 自动备份：退出程序 / 退出刷题都落盘 ================= */
var AUTObakName = '小高学三副.json';
var _autoBakAt = 0, _autoBakTimer = null;

function autoBackupNow(reason){
  /* [BAK2] 写盘交给 __AUTOBAK.autosave：weight 守卫 + 轮转槽 + 不降级 */
  try{ if(window.__AUTOBAK && window.__AUTOBAK.autosave) return window.__AUTOBAK.autosave(reason); }catch(_e){}
  try{
    if(!hasFileBridge()) return false;
    var json = JSON.stringify(buildBackupPayload(), null, 0);
    var ok = false;
    if(typeof AndroidFile.saveTextOverwrite === 'function'){
      ok = AndroidFile.saveTextOverwrite(AUTObakName, json);
    }else{
      ok = AndroidFile.saveText(AUTObakName, json);
    }
    if(ok){
      _autoBakAt = Date.now();
      try{ localStorage.setItem('__autoBakAt', String(_autoBakAt)); }catch(e){}
    }
    return !!ok;
  }catch(e){ return false; }
}

window.__AUTOBAK = {
  snapshot: function(reason){
    var now = Date.now();
    if(now - _autoBakAt < 30000) return false;   // 30 秒内不重复写
    clearTimeout(_autoBakTimer);
    _autoBakTimer = setTimeout(function(){ autoBackupNow(reason||''); }, 500);
    return true;
  },
  now: autoBackupNow
};

/* 三路兜底：切后台 / 页面隐藏 / 进程退出 */
document.addEventListener('visibilitychange', function(){
  if(document.visibilityState === 'hidden') autoBackupNow('hidden');
});
window.addEventListener('pagehide', function(){ autoBackupNow('pagehide'); });
window.addEventListener('beforeunload', function(){ autoBackupNow('beforeunload'); });

async function exportData(){
  // 先把各科题库拉起来，否则没加载过的科目算不出章节名和每章题量
  try{
    const need = (META.subjects || []).filter(m => !S.idx[m.key]);
    if(need.length){
      toast('正在整理各科章节…');
      await Promise.all(need.map(m => loadSubject(m.key).catch(()=>{})));
    }
  }catch(e){}
  const payloadObj = buildBackupPayload();
  const json = JSON.stringify(payloadObj, null, 0);
  const st = payloadObj.stats || backupStats();
  const d = new Date();
  const _d2 = new Date();
  const _p2 = n => String(n).padStart(2, '0');
  const name = '小高学三副_导出_' + _d2.getFullYear() + _p2(_d2.getMonth() + 1) + _p2(_d2.getDate())
             + '-' + _p2(_d2.getHours()) + _p2(_d2.getMinutes()) + _p2(_d2.getSeconds()) + '.json';

  // 主路：原生桥写盘到 Download
  if(hasFileBridge()){
    try{
      // 固定名导出走覆盖写，否则 FileBridge.saveText 会自动加时间戳 / (1) 副本
      const ok = (typeof AndroidFile.saveTextOverwrite === 'function')
        ? AndroidFile.saveTextOverwrite(name, json)
        : AndroidFile.saveText(name, json);
      if(ok){ toast('已导出：'+name); return; }
    }catch(e){}
  }
  // 次路：a[download]（部分 WebView 支持）
  try{
    const blob = new Blob([json],{type:'application/json'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href), 4000);
    toast('已导出：'+backupSummary(st));
    return;
  }catch(e){}
  // 兜底：直接显示内容让用户复制
  sheet('备份内容（长按全选复制）', (card, mask)=>{
    const ta = document.createElement('textarea');
    ta.value = json;
    ta.style.cssText = 'width:100%;height:220px;box-sizing:border-box;border:1px solid var(--line);border-radius:10px;padding:9px;font-size:11px;background:var(--bg);color:var(--text);font-family:monospace';
    const cp = document.createElement('button');
    cp.className = 'btn btn-primary';
    cp.style.marginTop = '10px';
    cp.textContent = '全选复制';
    cp.onclick = ()=>{ ta.select(); ta.setSelectionRange(0, 999999); try{ document.execCommand('copy'); toast('已复制'); }catch(e){ toast('请长按手动复制'); } };
    card.appendChild(ta); card.appendChild(cp);
    setTimeout(()=>{ ta.focus(); ta.setSelectionRange(0,0); }, 120);
  });
}
/* 从固定名的自动备份文件恢复 */
function restoreAutoBackup(){
  if(!hasFileBridge()){ toast('这台设备没有文件桥，用“导入备份”手动选文件'); return; }
  var arr = [];
  try{ arr = JSON.parse(AndroidFile.listBackups()||'[]'); }catch(e){ arr = []; }
  var hit = arr.filter(function(f){
    var n = String((f && f.name) || '');
    return n === AUTObakName || n.indexOf('自动备份') >= 0 || n.indexOf('小高学三副') >= 0;
  });
  hit.sort(function(a,b){ return (b.time||0)-(a.time||0); });
  if(!hit.length){ toast('还没有自动备份（退出一次就会生成）'); return; }
  var f = hit[0];
  var dt = new Date(f.time||Date.now());
  sheet('恢复自动备份', function(card, mask){
    var tip = document.createElement('div');
    tip.style.cssText = 'font-size:12.5px;color:var(--sub);margin-bottom:12px;line-height:1.7';
    tip.textContent = '文件：' + f.name + '\n时间：' + dt.toLocaleString() + '\n大小：' + (f.size/1024).toFixed(1) + ' KB';
    card.appendChild(tip);
    var ok = document.createElement('button');
    ok.className = 'btn btn-primary'; ok.textContent = '用这份覆盖当前进度';
    ok.onclick = function(){
      try{
        var t = AndroidFile.readText(f.path);
        if(!t){ toast('读不到文件'); return; }
        applyBackup(t); mask.remove();
      }catch(err){ toast('恢复失败：'+err.message); }
    };
    card.appendChild(ok);
  });
}
function importData(){
  // 主路：原生桥列 Download 里的备份文件
  if(hasFileBridge()){
    let arr = [];
    try{ arr = JSON.parse(AndroidFile.listBackups()||'[]'); }catch(e){ arr = []; }
    sheet('导入备份', (card, mask)=>{
      if(arr.length){
        const tip = document.createElement('div');
        tip.style.cssText = 'font-size:12px;color:var(--sub);margin-bottom:8px';
        tip.textContent = 'Download 里找到 '+arr.length+' 个备份，点一个导入：';
        card.appendChild(tip);
        arr.sort((a,b)=>b.time-a.time).forEach(f=>{
          const b = document.createElement('button');
          b.className = 'menu-item';
          const dt = new Date(f.time);
          b.innerHTML = '<span class="ico">📄</span>'+esc(f.name)+'<span class="sub">'+(f.size/1024).toFixed(1)+' KB · '+dt.toLocaleDateString()+'</span>';
          b.onclick = ()=>{
            try{
              const t = AndroidFile.readText(f.path);
              if(!t){ toast('读不到文件'); return; }
              applyBackup(t);
              mask.remove();
            }catch(err){ toast('导入失败：'+err.message); }
          };
          card.appendChild(b);
        });
      }else{
        const tip = document.createElement('div');
        tip.style.cssText = 'font-size:12px;color:var(--sub);margin-bottom:10px';
        tip.textContent = 'Download 里没找到备份文件。可以粘贴导入。';
        card.appendChild(tip);
      }
      const pb = document.createElement('button');
      pb.className = 'btn btn-default';
      pb.style.marginTop = '8px';
      pb.textContent = '粘贴 JSON 导入';
      pb.onclick = ()=>{ mask.remove(); importByPaste(); };
      card.appendChild(pb);
    });
    return;
  }
  // 次路：input[type=file]
  try{
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = e=>{
      const f = e.target.files && e.target.files[0];
      if(!f) return;
      const rd = new FileReader();
      rd.onload = ev=>{ try{ applyBackup(ev.target.result); }catch(err){ toast('文件格式不正确：'+err.message); } };
      rd.readAsText(f);
    };
    inp.click();
  }catch(e){ importByPaste(); }
}
function clearData(){
  sheet('清除全部数据',(card, mask)=>{
    const p = document.createElement('div');
    p.style.cssText = 'font-size:13.5px;color:var(--text2);line-height:1.8;margin-bottom:16px';
    p.textContent = '会清掉全部答题记录、错题、收藏、笔记和「继续上次」的进度，无法恢复。题库本身不受影响。';
    const row = document.createElement('div');
    row.className = 'pfoot';
    const no = document.createElement('button');
    no.className = 'btn btn-default'; no.textContent = '算了';
    no.onclick = ()=>mask.remove();
    const yes = document.createElement('button');
    yes.className = 'btn btn-primary'; yes.textContent = '确认清除';
    yes.style.background = 'var(--bad)'; yes.style.boxShadow='none';
    yes.onclick = ()=>{
      /* [BAK2] 清空前先把满数据落一份，否则清完备份也被权重守卫拒写，
       * 用户就真的回不来了。这里强制写主文件（跳守卫）。 */
      try{
        if(window.__AUTOBAK && window.__AUTOBAK.forceSave) window.__AUTOBAK.forceSave('beforeClear');
      }catch(_e){}
      S.user = {}; userOf(S.subj);
      S.lastPractice = null; S.exam = null;
      S.log = {}; S.history = [];
      save(); mask.remove(); toast('已清除'); showView('mine');
    };
    row.appendChild(no); row.appendChild(yes);
    card.appendChild(p); card.appendChild(row);
  });
}

/* ================= 设置 ================= */
/* 六套主题：light 白 / sepia 米黄 / dark 深蓝 / ink 墨夜 / oled 纯黑 / warm 暖灰 */
const THEMES = [
  {id:'green', name:'青瓷', bg:'#dae4de', card:'#f3f8f5', brand:'#2a6350', fill:'#2a6350', text:'#1f2b23', dark:false},
  {id:'paper', name:'米白', bg:'#e8e0d0', card:'#f8f3e8', brand:'#7f5620', fill:'#7f5620', text:'#2c261d', dark:false},
  {id:'dark',  name:'深空蓝', bg:'#12161c', card:'#1a2027', brand:'#6ea8e0', fill:'#3f6ea8', text:'#e3e7ec', dark:true},
  {id:'jade',  name:'墨玉', bg:'#0e1913', card:'#16241e', brand:'#7ec9ac', fill:'#2b6350', text:'#e3ebe5', dark:true}
];
function themeMeta(id){
  return THEMES.find(t=>t.id===id) || THEMES[0];
}
/* 旧数据迁移：dark/eye 两开关 -> 单值 theme */
function migrateTheme(){
  // 旧主题 id 全部收敛到三套：绿 / 米黄 / 夜间
  const MAP = {green:'green', paper:'paper', dark:'dark', jade:'jade',
               light:'green', sepia:'paper', eye:'green',
               ink:'dark', oled:'dark', warm:'dark'};
  const cur = S.settings.theme;
  if(cur && MAP[cur]) S.settings.theme = MAP[cur];
  else if(!cur) S.settings.theme = S.settings.dark ? 'dark' : 'green';
  else S.settings.theme = 'green';
  // 合法主题直通（新增套不会被打回绿）
  if(cur && THEMES.some(t=>t.id===cur)) S.settings.theme = cur;
  // 主题自带配色，旧「护眼叠加」开关不再参与，避免两套颜色打架
  S.settings.eye = false;
}
function applySettings(){
  migrateTheme();
  const t = themeMeta(S.settings.theme);
  document.documentElement.dataset.theme = t.id;
  document.documentElement.dataset.eye = S.settings.eye ? '1' : '0';
  document.documentElement.style.setProperty('--fs', S.settings.fs+'px');
  document.documentElement.style.setProperty('--fsq', (S.settings.fs+1)+'px');
  const mt = document.querySelector('meta[name=theme-color]');
  // 状态栏颜色 = 顶栏背景色(--card)，做到完全一体
  let sbColor = t.card;
  let sbLight = !t.dark;
  if(S.settings.eye && !t.dark){ sbColor = '#f4f9f1'; sbLight = true; }
  if(mt) mt.setAttribute('content', sbColor);
  try{
    if(window.AndroidTTS && typeof window.AndroidTTS.setStatusBar==='function'){
      let ci = parseInt('ff'+sbColor.slice(1),16);
      if(ci > 0x7fffffff) ci -= 0x100000000;   // 转有符号int，避免桥接传参溢出
      window.AndroidTTS.setStatusBar(ci, sbLight);
    }
  }catch(e){}
}
/* 渲染主题色卡 */
function renderThemePicker(){
  const box = $('theme-picker');
  if(!box) return;
  box.replaceChildren();
  THEMES.forEach(t=>{
    const b = document.createElement('button');
    b.className = 'theme-card' + (S.settings.theme===t.id ? ' on' : '');
    b.innerHTML = '<div class="swatch" style="background:'+t.card+'">'
      + '<span class="dot a" style="background:'+(t.fill||t.brand)+'"></span>'
      + '<span class="dot b" style="background:'+t.bg+';box-shadow:0 0 0 1px '+t.brand+'66"></span>'
      + '</div><div class="nm">'+t.name+'</div><span class="tick">✓</span>';
    b.onclick = ()=>{
      S.settings.theme = t.id;
      // 切到深色系顺手关掉旧护眼叠加，避免两套逻辑打架
      if(t.dark) S.settings.eye = false;
      S.settings.dark = !!t.dark;
      applySettings(); save(); renderThemePicker();
      toast('已切换到「'+t.name+'」');
    };
    box.appendChild(b);
  });
}

/* ================= 事件 ================= */
function bindAll(){
  $('btn-back').onclick = ()=>showView('home');
  $('btn-action').onclick = ()=>openSubjectSheet();

  document.querySelectorAll('.menu-item').forEach(b=>{
    b.onclick = ()=>startMode(b.dataset.mode);
  });
  document.querySelectorAll('#tabbar .tab-item').forEach(t=>{
    t.onclick = ()=>{
      const v = t.dataset.view;
      if(v==='exam' && S.exam && S.exam.running){ showView('exam'); return; }
      if(v==='practice'){ return; }
      showView(v);
    };
  });

  $('btn-clear').onclick = ()=>{ $('inp-search').value=''; runSearch(); };
  $('inp-search').oninput = ()=>{
    clearTimeout(searchTimer);
    searchTimer = setTimeout(runSearch, 200);
  };
  $('inp-search').onkeydown = e=>{
    if(e.key==='Enter'){ clearTimeout(searchTimer); runSearch(); e.target.blur(); }
  };
  $('btn-scope').onclick = ()=>{
    S.searchScope = S.searchScope==='cur' ? 'all' : 'cur';
    $('btn-scope').textContent = S.searchScope==='cur' ? '本科' : '四科';
    if($('inp-search').value.trim()) runSearch();
  };

  $('prac-progress').onclick = ()=>{ showView('overview'); };
  const _pb = $('p-back'); if(_pb) _pb.onclick = ()=>showView('home');
  const _ps = $('p-set'); if(_ps) _ps.onclick = openSetting;
  const _bb = $('btn-board'); if(_bb) _bb.onclick = openBoard;
  $('mode-toggle').onclick = ()=>{
    const p = S.practice; if(!p) return;
    if(p.mode==='review'){ toast('回顾模式只看看'); return; }
    p.mode = p.mode==='memorize' ? 'sequence' : 'memorize';
    renderPractice();
  };
  $('btn-prev').onclick = prevQuestion;
  $('btn-next').onclick = nextQuestion;
$('btn-analysis').onclick = openAnalysis;
   $('btn-ai').onclick = askAITeach;
   $('btn-fav').onclick = toggleFav;
  $('btn-note').onclick = openNote;
  $('btn-redo').onclick = redoQuestion;
  $('btn-speak').onclick = speak;
  $('btn-speak-a').onclick = speakAnalysis;

  $('wrong-seg').querySelectorAll('button').forEach(b=>{
    b.onclick = ()=>{ S.wrongFilter = b.dataset.f; renderWrong(); };
  });
  $('sw-auto').onclick = ()=>{ S.settings.autoRemove = !S.settings.autoRemove; save(); renderWrong(); };
  $('sw-hide').onclick = ()=>{ S.settings.hideWrong = !S.settings.hideWrong; save(); renderWrong(); };
  $('sw-cross').onclick = ()=>{ S.settings.crossWrong = !S.settings.crossWrong; save(); renderWrong(); };

  $('btn-start-exam').onclick = startExam;
  // 易考通风格：点"成绩单"跳到历史；点本地模拟考试卡片展开/收起配置
  if($('ec-grade-btn')) $('ec-grade-btn').onclick = ()=>{ showView('mine'); setTimeout(()=>{ const h=$('hist-list'); if(h) h.scrollIntoView({behavior:'smooth'}); },120); };
  ['exam-card-pred','exam-card-local'].forEach(id=>{
    const c=$(id); if(!c) return;
    c.style.cursor='pointer';
  });
  if($('exam-card-local')) $('exam-card-local').onclick = (e)=>{
    if(e.target.id==='btn-start-exam') return;
    const p=$('exam-config-panel'); if(p) p.classList.toggle('hide');
  };
  $('exam-prev').onclick = ()=>{ if(S.exam && S.exam.index>0){ S.exam.index--; renderExam(); window.scrollTo(0,0); } };
    $('exam-next').onclick = examNext;
  $('exam-card-btn').onclick = openAnswerCard;
  $('exam-finish').onclick = ()=>{
    const e = S.exam; if(!e) return;
    closeMasks();
    const blank = e.items.filter(it=>!e.answers[examKey(it)]).length;
    if(blank){
      sheet('还有 '+blank+' 题没答',(card, mask)=>{
        const p = document.createElement('div');
        p.style.cssText='font-size:13.5px;color:var(--text2);margin-bottom:16px';
        p.textContent = '未作答的题会按 0 分算。确定现在交卷？';
        const row = document.createElement('div');
        row.className = 'pfoot';
        const no = document.createElement('button');
        no.className='btn btn-default'; no.textContent='继续答题';
        no.onclick=()=>mask.remove();
        const yes = document.createElement('button');
        yes.className='btn btn-primary'; yes.textContent='交卷';
        yes.onclick=()=>{ mask.remove(); finishExam(false); };
        row.appendChild(no); row.appendChild(yes);
        card.appendChild(p); card.appendChild(row);
      });
    }else finishExam(false);
  };
  $('exam-review').onclick = reviewExam;
  $('exam-again').onclick = ()=>{
    S.exam = null;
    $('exam-result').classList.add('hide');
    $('exam-setup').classList.remove('hide');
    updateExamTip();
  };
  $('exam-back').onclick = ()=>{ S.exam = null; showView('home'); };

  $('sw-autonext').onclick = ()=>{ S.settings.autoNext = !S.settings.autoNext; save(); renderMine(); };
  $('sw-shuffleopt').onclick = ()=>{ S.settings.shuffleOpt = !S.settings.shuffleOpt; save(); renderMine(); };
  $('sw-autotts').onclick = ()=>{
    S.settings.autoTts = !S.settings.autoTts;
    if(S.settings.autoTts && !ttsSupported()) toast('这台设备没有可用的 TTS 引擎');
    save(); renderMine();
  };
  $('fs-row').querySelectorAll('button').forEach(b=>{
    b.onclick = ()=>{ S.settings.fs = +b.dataset.fs; applySettings(); save(); renderMine(); };
  });
  $('rate-row').querySelectorAll('button').forEach(b=>{
    b.onclick = ()=>{
      S.settings.rate = +b.dataset.rate;
      save(); renderMine();
      if(ttsMode){ stopSpeak(); renderPractice(); }   // 改语速时停掉正在念的
      toast('语速 '+(+b.dataset.rate).toFixed(1)+'×');
    };
  });
  if($('voice-row')) $('voice-row').querySelectorAll('button').forEach(b=>{
    b.onclick = ()=>{
      S.settings.voice = b.dataset.voice;
      if(ttsMode){ stopSpeak(); renderPractice(); }
      save(); renderMine();
      toast(b.dataset.voice==='qingchun' ? '已切换：清纯女声' : '已切换：手机语音');
    };
  });
$('m-ai-chat').onclick = openAIChat;
try{ var _mac=document.getElementById('m-ai-cfg'); if(_mac) _mac.onclick = aiConfigSheet; }catch(_){}
  try{ $('m-autobak').onclick = restoreAutoBackup; }catch(e){}
  $('m-export').onclick = exportData;
  $('m-import').onclick = importData;
  $('m-clear').onclick = clearData;

  // 键盘快捷键（电脑上也顺手）
  document.addEventListener('keydown', e=>{
    const tag = (e.target.tagName||'').toLowerCase();
    if(tag==='input' || tag==='textarea') return;
    const k = e.key.toLowerCase();
    const inPrac = $('view-practice').classList.contains('active');
    const inExam = $('view-exam').classList.contains('active') && S.exam && S.exam.running;

    if(inPrac){
      if(['a','b','c','d','1','2','3','4'].includes(k)){
        const idx = ['a','b','c','d'].includes(k) ? ['a','b','c','d'].indexOf(k) : (+k-1);
        const opts = [...document.querySelectorAll('#prac-options .option')];
        const letter = ARR[idx];
        const target = opts.find(o=>o.querySelector('.letter')?.textContent===letter);
        if(target && target.onclick){ e.preventDefault(); target.onclick(); }
      }else if(k==='arrowright'){ e.preventDefault(); nextQuestion(); }
      else if(k==='arrowleft'){ e.preventDefault(); prevQuestion(); }
      else if(k===' '){ e.preventDefault(); nextQuestion(); }
      else if(k==='enter'){ e.preventDefault(); openAnalysis(); }
      else if(k==='r'){ e.preventDefault(); speak(); }
      else if(k==='t'){ e.preventDefault(); speakAnalysis(); }
    }
    if(inExam){
      if(['a','b','c','d','1','2','3','4'].includes(k)){
        const idx = ['a','b','c','d'].includes(k) ? ['a','b','c','d'].indexOf(k) : (+k-1);
        const opts = [...document.querySelectorAll('#exam-options .option')];
        if(opts[idx] && opts[idx].onclick){ e.preventDefault(); opts[idx].click(); }
      }else if(k==='arrowright'){ e.preventDefault(); $('exam-next').click(); }
      else if(k==='arrowleft'){ e.preventDefault(); $('exam-prev').click(); }
    }
  });

  // 左右滑动切题
  let touchX = 0, touchY = 0, touchT = 0;
  const pracView = $('view-practice');
  pracView.addEventListener('touchstart', e=>{
    const t = e.changedTouches[0];
    touchX = t.clientX; touchY = t.clientY; touchT = Date.now();
  }, {passive:true});
  pracView.addEventListener('touchend', e=>{
    const t = e.changedTouches[0];
    const dx = t.clientX - touchX, dy = t.clientY - touchY;
    if(Date.now()-touchT > 600) return;      // 长按不算
    if(Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx)*0.8) return;  // 不够横
    const p = S.practice; if(!p) return;
    if(dx < 0) nextQuestion(true);             // 左滑下一题（免答题）
    else prevQuestion();                       // 右滑上一题
  }, {passive:true});

  // 考试页滑动：滑图区=跳过整道题(整组10小题)；滑答题区=组内切小题(划10次算切一题)
  const examDoing = $('exam-doing');
  if(examDoing){
    let ex0 = 0, ey0 = 0, et0 = 0, onFig = false;
    examDoing.addEventListener('touchstart', e=>{
      const t = e.changedTouches[0];
      ex0 = t.clientX; ey0 = t.clientY; et0 = Date.now();
      const fig = $('exam-fig');
      onFig = !!(fig && (e.target === fig || fig.contains(e.target)));
    }, {passive:true});
    examDoing.addEventListener('touchend', e=>{
      const t = e.changedTouches[0];
      const dx = t.clientX - ex0, dy = t.clientY - ey0;
      if(Date.now()-et0 > 600) return;
      if(Math.abs(dx) < 55 || Math.abs(dy) > Math.abs(dx)*0.9) return;
      const ex = S.exam; if(!ex || !ex.running) return;
      const dir = dx < 0 ? 1 : -1;
      if(onFig){
        // 跳过整道题（到相邻题位首小题）
        const cur = ex.items[ex.index]; if(!cur) return;
        const cu = cur.u || 0; let target = -1;
        if(dir > 0){ for(let i=ex.index+1;i<ex.items.length;i++){ if((ex.items[i].u||0)>cu){ target=i; break; } } }
        else { for(let i=ex.index-1;i>=0;i--){ if((ex.items[i].u||0)<cu){ let tu=ex.items[i].u||0; let j=i; while(j>0 && (ex.items[j-1].u||0)===tu) j--; target=j; break; } } }
        if(target>=0){ ex.index = target; renderExam(); window.scrollTo(0,0); }
      } else {
        if(dir > 0){ if(ex.index < ex.items.length-1) ex.index++; else return; }
        else { if(ex.index > 0) ex.index--; else return; }
        renderExam(); window.scrollTo(0,0);
      }
    }, {passive:true});
  }

  // 图片放大已迁移到独立补丁 patch.js（本段旧实现与新查看器冲突，移除）
}

function openSubjectSheet(){
  sheet('选择科目',(card, mask)=>{
    META.subjects.forEach(m=>{
      const u = userOf(m.key);
      const done = Object.keys(u.answers).length;
      const b = document.createElement('button');
      b.className = 'subj-row';
      if(m.key===S.subj) b.classList.add('on');
      b.innerHTML = '<span>'+esc(m.name)+'<span class="sub">'+m.count+' 题</span></span>'+
        '<span class="ar">'+done+' / '+m.count+' ›</span>';
      b.onclick = ()=>{ mask.remove(); switchSubject(m.key); };
      card.appendChild(b);
    });
  });
}

/* ================= 对外接口（扩展层用，不影响原有逻辑） ================= */
window.__APP = {
  S, ARR, $, esc, rich, plain, pct, shuffle, toast, sheet, showView,
  /* [BAK2] 备份自动恢复所需 */
  applyBackup, backupStats, backupSummary, applySettings, renderMine, renderHome, renderHistory,
  subjMeta, subjName, userOf, loadSubject, book, getQ, save, fmtTime,
  examKey, renderExam, startExam, finishExam, renderPractice, openPractice, examScoreOf, examPerScore,
  loadCatalog, catalogOf, META, todayStart, dayKey, logDay, streakDays,
  ttsSupported, ttsSay, stopSpeak, hasNativeTTS
};

/* ================= 启动 ================= */
function boot(){
  loadStore();
  try{ syncLastBySubj(); }catch(_){}   /* 旧存档补一次分科目表 */
  applySettings();
  bindAll();
  bindChips();
  userOf(S.subj);
  loadCatalog().then(()=>loadSubject(S.subj)).then(()=>{
    showView('home');
    try{ if(!tryResumeLocal()){ if(typeof tryResumeReal === 'function') tryResumeReal(); } }catch(err){ console.warn(err); }
  }).catch(e=>{
    toast(e.message);
    showView('home');
  });

  // 考试续存心跳：每3秒落一次，切后台/关闭时立刻落
  try{
    setInterval(()=>{ saveExamState(); if(typeof saveRealState === 'function') saveRealState(); }, 3000);
    document.addEventListener('visibilitychange', ()=>{
      if(document.hidden){ saveExamState(); if(typeof saveRealState === 'function') saveRealState(); }
    });
    window.addEventListener('pagehide', ()=>{
      saveExamState(); if(typeof saveRealState === 'function') saveRealState();
    });
  }catch(err){ console.warn('resume timer fail', err); }
  // 全局刷新统计
  window.addEventListener('pageshow', ()=>{ if(S.practice) renderPractice(); });
  // 系统 TTS：语音列表常常异步就绪
  if(ttsSupported()){
    try{
      window.speechSynthesis.onvoiceschanged = ()=>{ ttsVoice = null; pickZhVoice(); };
      pickZhVoice();
    }catch(e){}
  }
}

if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', boot);
else boot();


/* ===== 倒计时点击绑定 ===== */
// 用捕获阶段监听：先于卡片自身的 onclick(展开配置面板) 拿到事件
document.addEventListener('click', function(ev){
  const row = $('ec-days-row');
  if(!row) return;
  const t = ev.target;
  if(t===row || (t.closest && t.closest('.ec-days'))){
    ev.stopPropagation();   // 阻止冒泡到 .exam-card-local，避免同时展开配置面板
    ev.preventDefault();
    openExamDaySetting();
  }
}, true);   // true = 捕获阶段

})();


/* ================= 长按 AI 按钮 → 模型设置（修复：长按不再弹系统复制菜单） ================= */
(function(){
  var holdTimer = null, fired = false, sx = 0, sy = 0;

  function openCfg(){
    if(fired) return;
    fired = true;
    clearTimeout(holdTimer);
    try{ if(navigator.vibrate) navigator.vibrate(18); }catch(e){}
    try{ aiConfigSheet(); }catch(e){ try{ toast('打不开设置：'+e.message); }catch(e2){} }
    setTimeout(function(){ fired = false; }, 900);
  }

  function bind(){
    var b = document.getElementById('btn-ai');
    if(!b || b.__aiCfgBound2) return;
    b.__aiCfgBound2 = true;

    // ① 上下文菜单（部分 WebView 长按直接给菜单）
    b.addEventListener('contextmenu', function(e){ e.preventDefault(); e.stopPropagation(); openCfg(); }, false);

    // ② 触摸：按下计时 600ms，手指移动超 12px 取消
    b.addEventListener('touchstart', function(e){
      fired = false;
      var t0 = e.touches && e.touches[0];
      sx = t0 ? t0.clientX : 0; sy = t0 ? t0.clientY : 0;
      clearTimeout(holdTimer);
      holdTimer = setTimeout(openCfg, 600);
    }, {passive:true});

    b.addEventListener('touchmove', function(e){
      var t0 = e.touches && e.touches[0];
      if(!t0) return;
      if(Math.abs(t0.clientX - sx) > 12 || Math.abs(t0.clientY - sy) > 12){
        clearTimeout(holdTimer);
      }
    }, {passive:true});

    b.addEventListener('touchend', function(e){
      clearTimeout(holdTimer);
      if(fired){ e.preventDefault && e.preventDefault(); }
    });
    b.addEventListener('touchcancel', function(){ clearTimeout(holdTimer); });

    // ③ 鼠标长按（模拟器/电脑）
    b.addEventListener('mousedown', function(){ clearTimeout(holdTimer); holdTimer = setTimeout(openCfg, 600); });
    b.addEventListener('mouseup', function(){ clearTimeout(holdTimer); });
    b.addEventListener('mouseleave', function(){ clearTimeout(holdTimer); });
  }

  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
  setInterval(bind, 1500);
})();
