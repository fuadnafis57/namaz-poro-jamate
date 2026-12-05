import { createClient } from '@supabase/supabase-js';
import './style.css';

const env = import.meta.env;
const SUPABASE_URL = env.VITE_SUPABASE_URL;
const SUPABASE_KEY = env.VITE_SUPABASE_ANON_KEY;
const app = document.querySelector('#app');
const prayers = [
  { key: 'fajr', name: 'ফজর', en: 'FAJR', icon: '☀' },
  { key: 'dhuhr', name: 'যোহর', en: 'DHUHR', icon: '◉' },
  { key: 'asr', name: 'আসর', en: 'ASR', icon: '◷' },
  { key: 'maghrib', name: 'মাগরিব', en: 'MAGHRIB', icon: '☾' },
  { key: 'isha', name: 'ইশা', en: 'ISHA', icon: '✦' }
];
let supabase, user, profile, todayLogs = [], leaderboard = [], busy = false;

const dateKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};
const esc = (s='') => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const initials = name => (name || 'U').trim().slice(0,2).toUpperCase();
const notify = msg => { const el=document.querySelector('#toast'); if(el){el.textContent=msg;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),3200);} };
const scoreOf = logs => logs.reduce((n,x)=>n+Number(x.points||0),0);

function renderSetup() {
  app.innerHTML = `<main class="setup-wrap"><section class="setup-card">
    <div class="brand-mark">ن</div><p class="eyebrow">NAMAZ PORO JAMATE</p>
    <h1>ইবাদতের পথে<br><span>প্রতিদিন এক ধাপ</span></h1>
    <p class="muted">আপনার ডিভাইসের জন্য একটি ব্যক্তিগত প্রোফাইল তৈরি হবে। আলাদা পাসওয়ার্ড লাগবে না।</p>
    <div class="notice">এই ব্রাউজারের ডেটা মুছে ফেললে বা অন্য ডিভাইসে গেলে আপনার পরিচয় হারাতে পারে। ডিভাইস বদলানোর জন্য এখনো account recovery নেই।</div>
    <button id="start" class="primary wide">শুরু করুন <span>→</span></button>
    <p class="tiny">চালিয়ে গেলে আপনি বুঝছেন যে এটি একটি ব্যক্তিগত অভ্যাস-ট্র্যাকার; স্কোর ইবাদতের প্রকৃত মূল্য বা আল্লাহর কাছে কবুল হওয়ার মাপকাঠি নয়।</p>
  </section></main>`;
  document.querySelector('#start').onclick = start;
}

async function start() {
  const b=document.querySelector('#start'); b.disabled=true; b.textContent='প্রোফাইল তৈরি হচ্ছে…';
  try {
    const {data,error}=await supabase.auth.signInAnonymously();
    if(error) throw error;
    user=data.user;
    await loadAll();
  } catch(e) { notify(friendlyError(e)); b.disabled=false; b.textContent='আবার চেষ্টা করুন'; }
}

function friendlyError(e) {
  const m=e?.message||'অজানা সমস্যা';
  if(m.toLowerCase().includes('anonymous')) return 'Supabase-এ Anonymous Sign-ins চালু করুন।';
  if(m.toLowerCase().includes('fetch')) return 'ইন্টারনেট বা Supabase URL/Key পরীক্ষা করুন।';
  return m;
}

async function loadAll() {
  const {data: p,error: pe}=await supabase.from('profiles').select('id,display_name,username_changed_at,created_at').eq('id',user.id).single();
  if(pe) throw pe;
  profile=p;
  const [logsRes, rankRes] = await Promise.all([
    supabase.from('prayer_logs').select('prayer, status, mosque, points, photo_path').eq('user_id',user.id).eq('prayer_date',dateKey()),
    supabase.rpc('get_weekly_leaderboard')
  ]);
  if(logsRes.error) throw logsRes.error;
  if(rankRes.error) throw rankRes.error;
  todayLogs=logsRes.data||[]; leaderboard=rankRes.data||[];
  render();
}

function render() {
  const done=todayLogs.filter(x=>x.status==='completed').length;
  const total=scoreOf(todayLogs);
  const myRank=leaderboard.findIndex(x=>x.user_id===user.id)+1;
  app.innerHTML = `<div class="shell">
    <aside class="sidebar">
      <div class="brand"><div class="brand-mark small">ن</div><div><b>Namaz Poro</b><span>JAMATE</span></div></div>
      <nav><a class="active">◈ <span>ড্যাশবোর্ড</span></a><a href="#prayers">☾ <span>আজকের নামাজ</span></a><a href="#leaderboard">♛ <span>লিডারবোর্ড</span></a><a href="#profile">◎ <span>প্রোফাইল</span></a></nav>
      <div class="side-bottom"><div class="mini-avatar">${esc(initials(profile.display_name))}</div><div class="side-user"><b>${esc(profile.display_name)}</b><span>ডিভাইস প্রোফাইল</span></div></div>
    </aside>
    <main class="main">
      <header class="topbar"><div><p class="eyebrow">YOUR DAILY IBADAT</p><h2>আসসালামু আলাইকুম, ${esc(profile.display_name)} <span>✦</span></h2><p class="muted">${new Date().toLocaleDateString('bn-BD',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</p></div><button id="refresh" class="icon-btn" aria-label="Refresh">↻</button></header>
      <section class="hero">
        <div><p class="eyebrow light">আজকের অগ্রগতি</p><h1>${done}<small> / ৫</small></h1><p>আজকের নামাজ সম্পন্ন</p><div class="progress"><i style="width:${done*20}%"></i></div></div>
        <div class="hero-score"><span>আজকের স্কোর</span><b>${total>0?'+':''}${total}</b><small>পয়েন্ট</small></div>
        <div class="hero-art">☾</div>
      </section>
      <section class="stats">
        <article class="stat"><span class="stat-icon">✦</span><div><small>সাপ্তাহিক র‍্যাঙ্ক</small><b>${myRank?`#${myRank}`:'—'}</b></div></article>
        <article class="stat"><span class="stat-icon">◷</span><div><small>আজ সম্পন্ন</small><b>${done} / ৫</b></div></article>
        <article class="stat"><span class="stat-icon">♛</span><div><small>জুমার নামাজ</small><b>+৫০ পয়েন্ট</b></div></article>
      </section>
      <section id="prayers" class="section">
        <div class="section-head"><div><p class="eyebrow">DAILY CHECKLIST</p><h3>আজকের পাঁচ ওয়াক্ত</h3></div><span class="pill">${done===5?'সব সম্পন্ন':'চলমান'}</span></div>
        <div class="prayer-grid">${prayers.map(p=>prayerCard(p)).join('')}</div>
      </section>
      <section class="two-col">
        <article class="panel jummah"><div class="panel-icon">☾</div><div><p class="eyebrow">FRIDAY SPECIAL</p><h3>জুমার নামাজ</h3><p class="muted">শুক্রবারে আদায় করলে +৫০ পয়েন্ট।</p><button id="jummah" class="secondary" ${new Date().getDay()!==5?'disabled':''}>জুমা সম্পন্ন করেছি</button></div></article>
        <article id="profile" class="panel profile-panel"><p class="eyebrow">YOUR PROFILE</p><h3>${esc(profile.display_name)}</h3><p class="muted">আপনার ডিভাইস আইডি</p><code>${user.id.slice(0,8)}…${user.id.slice(-6)}</code><button id="edit-name" class="text-btn">নাম পরিবর্তন</button></article>
      </section>
      <section id="leaderboard" class="section">
        <div class="section-head"><div><p class="eyebrow">COMMUNITY</p><h3>সাপ্তাহিক Top 20</h3></div><span class="pill">এই সপ্তাহ</span></div>
        <div class="panel table-panel"><div class="table-head"><span>র‍্যাঙ্ক / নাম</span><span>স্কোর</span></div>
        ${leaderboard.length?leaderboard.map((x,i)=>`<div class="rank-row ${x.user_id===user.id?'me':''}"><div class="rank-name"><b class="rank-num">${i+1}</b><span class="avatar">${esc(initials(x.display_name))}</span><span>${esc(x.display_name)} ${x.user_id===user.id?'<small>(আপনি)</small>':''}</span></div><b>${Number(x.points)>0?'+':''}${x.points}</b></div>`).join(''):'<p class="empty">এখনো কোনো স্কোর নেই। প্রথম নামাজটি সম্পন্ন করে শুরু করুন।</p>'}
        </div>
      </section>
      <footer>নামাজ পড়ো জামাতে <span>•</span> স্কোর কেবল অভ্যাস ধরে রাখার সহায়ক</footer>
    </main>
  </div><div id="toast" class="toast"></div>`;
  document.querySelector('#refresh').onclick=()=>loadAll().catch(e=>notify(friendlyError(e)));
  document.querySelectorAll('[data-prayer]').forEach(el=>el.onclick=()=>openPrayer(el.dataset.prayer));
  document.querySelector('#jummah').onclick=submitJummah;
  document.querySelector('#edit-name').onclick=editName;
}

function prayerCard(p) {
  const log=todayLogs.find(x=>x.prayer===p.key);
  const status=log?.status;
  const label=status==='completed'?'সম্পন্ন':status==='missed'?'মিস হয়েছে':'এখনো যোগ হয়নি';
  return `<article class="prayer-card ${status||''}"><div class="prayer-symbol">${p.icon}</div><div class="prayer-info"><small>${p.en}</small><h4>${p.name}</h4><span>${label}</span></div><div class="prayer-points">${log?`${log.points>0?'+':''}${log.points}`:'১০'}<small>পয়েন্ট</small></div><button class="card-action" data-prayer="${p.key}" ${status?'disabled':''}>${status?'✓':'+'}</button></article>`;
}

function openPrayer(key) {
  const p=prayers.find(x=>x.key===key);
  const shade=document.createElement('div'); shade.className='modal-backdrop';
  shade.innerHTML=`<section class="modal"><button class="close" id="close">×</button><p class="eyebrow">PRAYER CHECK-IN</p><h2>${p.name} নামাজ</h2><p class="muted">নামাজ শেষ হলে সম্পন্ন হিসেবে নিশ্চিত করুন।</p>
  <label class="check-row"><input type="checkbox" id="mosque"> মসজিদে জামাতে আদায় করেছি (+৫ বোনাস)</label>
  <label class="upload-label">মসজিদের ছবি (জামাত বোনাসের জন্য প্রয়োজন)<input type="file" id="photo" accept="image/*" capture="environment"></label>
  <p class="tiny">ছবি ঐচ্ছিক, তবে মসজিদ বোনাস দাবি করলে প্রয়োজন। ছবিটি private storage-এ থাকবে।</p>
  <button id="confirm" class="primary wide">নামাজ সম্পন্ন নিশ্চিত করুন</button>
  <button id="missed" class="miss-btn wide">এই ওয়াক্ত মিস হয়েছে (−১০)</button></section>`;
  document.body.append(shade);
  shade.querySelector('#close').onclick=()=>shade.remove();
  shade.onclick=e=>{if(e.target===shade)shade.remove()};
  shade.querySelector('#missed').onclick=async()=>{
    if(!confirm('এই ওয়াক্ত মিস হয়েছে হিসেবে জমা দেবেন? ১০ পয়েন্ট কাটা হবে।')) return;
    const mb=shade.querySelector('#missed'); mb.disabled=true; mb.textContent='জমা হচ্ছে…';
    try {
      const {error}=await supabase.rpc('miss_prayer',{p_prayer:key});
      if(error)throw error;
      shade.remove();notify('মিসড এন্ট্রি যোগ হয়েছে।');await loadAll();
    } catch(e){notify(friendlyError(e));mb.disabled=false;mb.textContent='আবার চেষ্টা করুন';}
  };
  shade.querySelector('#confirm').onclick=async()=>{
    const mosque=shade.querySelector('#mosque').checked, file=shade.querySelector('#photo').files[0];
    if(mosque&&!file){notify('মসজিদ বোনাসের জন্য ছবি নির্বাচন করুন।');return;}
    const btn=shade.querySelector('#confirm');btn.disabled=true;btn.textContent='জমা হচ্ছে…';
    try {
      let path=null;
      if(file){
        if(file.size>6*1024*1024) throw new Error('ছবির সাইজ ৬ MB-এর কম হতে হবে।');
        if(!file.type.startsWith('image/')) throw new Error('শুধু ছবি আপলোড করা যাবে।');
        path=`${user.id}/${dateKey()}/${key}-${crypto.randomUUID()}.${file.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg'}`;
        const {error:upErr}=await supabase.storage.from('mosque-evidence').upload(path,file,{contentType:file.type,upsert:false});
        if(upErr)throw upErr;
      }
      const {error}=await supabase.rpc('complete_prayer',{p_prayer:key,p_mosque:mosque,p_photo_path:path});
      if(error)throw error;
      shade.remove();notify('নামাজের তথ্য যোগ হয়েছে।');await loadAll();
    } catch(e){notify(friendlyError(e));btn.disabled=false;btn.textContent='আবার চেষ্টা করুন';}
  };
}

async function submitJummah(){
  if(new Date().getDay()!==5){notify('জুমার এন্ট্রি শুক্রবারে করা যাবে।');return;}
  try{const {error}=await supabase.rpc('complete_jummah');if(error)throw error;notify('জুমার তথ্য যোগ হয়েছে।');await loadAll();}
  catch(e){notify(friendlyError(e));}
}
async function editName(){
  const current=profile.display_name||'';
  const next=prompt('নতুন নাম লিখুন (সপ্তাহে একবার পরিবর্তন করা যাবে):',current);
  if(!next||!next.trim())return;
  try{const {error}=await supabase.rpc('change_display_name',{p_name:next.trim()});if(error)throw error;notify('নাম পরিবর্তন হয়েছে।');await loadAll();}
  catch(e){notify(friendlyError(e));}
}

async function init(){
  if(!SUPABASE_URL||!SUPABASE_KEY){renderConfig();return;}
  supabase=createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  const {data:{session}}=await supabase.auth.getSession();
  if(session){user=session.user;try{await loadAll();}catch(e){notify(friendlyError(e));renderSetup();}}
  else renderSetup();
}
function renderConfig(){
  app.innerHTML=`<main class="setup-wrap"><section class="setup-card"><div class="brand-mark">ن</div><p class="eyebrow">SETUP REQUIRED</p><h1>প্রথমে Supabase<br><span>সংযোগ করুন</span></h1><p class="muted">Project folder-এর <code>.env</code> ফাইলে Supabase URL এবং anon key বসিয়ে আবার deploy করুন।</p><div class="notice">ধাপগুলো README.md ফাইলে দেওয়া আছে। Database schema চালানো এবং Anonymous Sign-ins চালু করা আবশ্যক।</div></section></main>`;
}
init().catch(e=>{console.error(e);renderSetup();notify(friendlyError(e));});
