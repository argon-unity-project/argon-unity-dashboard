// ============================================================
// ARGON DASHBOARD — shared utilities
// ============================================================

function escapeHtml(str){
  return String(str ?? '').replace(/[&<>"']/g, s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
}

function debounce(fn, ms){
  let t;
  return (...args)=>{ clearTimeout(t); t = setTimeout(()=>fn(...args), ms); };
}

function initialsOf(name){
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if(!parts.length) return '?';
  return parts.slice(0, 2).map(w => w[0].toUpperCase()).join('');
}

// ---------- dates & working-day calculation ----------

// Off days: every Sunday, plus the 1st and 3rd Saturday of each month.
// Leave, half days and work on an off day are marked per project (see dayLog).
function isOffDay(date){
  const dow = date.getDay();
  if(dow === 0) return true;
  const nth = Math.ceil(date.getDate() / 7); // which one of the month: 1st, 2nd, 3rd…
  return dow === 6 && (nth === 1 || nth === 3);
}
const OFF_DAYS_NOTE = 'Excl. Sun, 1st &amp; 3rd Sat';
function parseDateOnly(str){
  if(!str) return null;
  const d = new Date(String(str).slice(0,10) + 'T00:00:00');
  return isNaN(d.getTime()) ? null : d;
}
function todayIso(){
  const d = new Date();
  return isoOf(d.getFullYear(), d.getMonth(), d.getDate());
}
function isoOf(y, m, d){
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
function isoOfDate(d){
  return isoOf(d.getFullYear(), d.getMonth(), d.getDate());
}
function addDaysIso(iso, n){
  const d = parseDateOnly(iso);
  d.setDate(d.getDate() + n);
  return isoOfDate(d);
}
// dayLog: only the dates that differ from the calendar → part of the day worked.
//   { '2026-12-17': 0.5 (half day), '2026-12-23': 0 (leave), '2026-12-27': 1 (worked on an off day) }
function cleanDayLog(raw){
  const log = {};
  if(raw && typeof raw === 'object') Object.keys(raw).forEach(k => {
    if(/^\d{4}-\d{2}-\d{2}$/.test(k) && [0, 0.5, 1].includes(raw[k])) log[k] = raw[k];
  });
  return log;
}
function dayWorked(date, dayLog){
  const iso = isoOfDate(date);
  if(dayLog && iso in dayLog) return dayLog[iso];
  return isOffDay(date) ? 0 : 1;
}
function eachDay(startStr, endStr){
  const days = [], end = parseDateOnly(endStr);
  for(const d = parseDateOnly(startStr); d && end && d <= end; d.setDate(d.getDate() + 1)) days.push(new Date(d));
  return days;
}
// Working days between two dates (inclusive), with leave / half / extra days applied.
// Can end in .5. null if the range is invalid.
function calculateWorkingDays(startStr, endStr, dayLog){
  const start = parseDateOnly(startStr);
  const end = parseDateOnly(endStr);
  if(!start || !end || end < start) return null;
  return eachDay(startStr, endStr).reduce((sum, d) => sum + dayWorked(d, dayLog), 0);
}
// " · 1.5 leave" for a project, or ''
function dayLogNote(p){
  const leave = eachDay(p.startDate, p.endDate || todayIso())
    .reduce((sum, d) => sum + (isOffDay(d) ? 0 : 1 - dayWorked(d, p.dayLog)), 0);
  return leave ? ` · ${leave} leave` : '';
}
// Working days a project took (has an end date) or has run so far (no end date → counted to today).
// → { days, running } or null when there's no start date.
function projectDays(p){
  if(!p || !p.startDate) return null;
  const running = !p.endDate;
  const end = p.endDate || todayIso();
  if(running && end < String(p.startDate).slice(0,10)) return { days: 0, running, upcoming: true };
  const days = calculateWorkingDays(p.startDate, end, p.dayLog);
  return days === null ? null : { days, running };
}
function daysLabel(n){ return `${n} day${n===1?'':'s'}`; }
const MONTH_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONTH_FULL = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DOW_SHORT = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
function formatDateShort(str){
  const d = parseDateOnly(str);
  if(!d) return '—';
  return `${String(d.getDate()).padStart(2,'0')} ${MONTH_SHORT[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
}
function formatDateLong(str){
  const d = parseDateOnly(str);
  if(!d) return '—';
  return `${String(d.getDate()).padStart(2,'0')} ${MONTH_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}
function formatDateFriendly(str){
  const iso = String(str).slice(0,10);
  if(iso === todayIso()) return 'Today';
  if(iso === addDaysIso(todayIso(), -1)) return 'Yesterday';
  const d = parseDateOnly(iso);
  return d ? `${DOW_SHORT[d.getDay()]}, ${formatDateLong(iso)}` : '—';
}
function formatHours(h){
  const n = Number(h) || 0;
  return (Math.round(n * 10) / 10).toString().replace(/\.0$/, '');
}

// ---------- validators ----------
function isValidEmail(v){
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
}
function isValidDiscord(v){
  return /^(?!.*\.\.)[a-z0-9._]{2,32}$/.test(String(v).toLowerCase());
}
function isValidContact(v){
  if(/\d/.test(v)){
    const digits = v.replace(/\D/g, '');
    return digits.length >= 7 && digits.length <= 15;
  }
  return v.length >= 3;
}
function isValidHours(v){
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n <= 24;
}

// ---------- field error helper ----------
function setFieldError(fieldId, msg){
  const f = document.getElementById(fieldId);
  if(!f) return;
  const et = f.querySelector('.error-text');
  if(msg){
    f.classList.add('has-error');
    if(et) et.innerHTML = `${ICONS.warn}<span>${escapeHtml(msg)}</span>`;
  } else {
    f.classList.remove('has-error');
  }
}

// ---------- playful icons: per-game + per-person ----------
const GAME_EMOJI_RULES = [
  [/sheep/i,'🐑'],[/cat|meow|kitt/i,'🐱'],[/word|letter/i,'🔤'],[/block|cube|brick/i,'🧊'],
  [/paint|art\b|colou?r/i,'🎨'],[/picture|photo|image|gallery/i,'🖼️'],[/puzzle|jig/i,'🧩'],
  [/soccer|football|kick/i,'⚽'],[/bowl/i,'🎳'],[/arrow|archer|bow\b/i,'🏹'],[/car\b|drive|wash/i,'🚗'],
  [/snake/i,'🐍'],[/bubble/i,'🫧'],[/candy|sweet/i,'🍬'],[/dice/i,'🎲'],[/card|solit/i,'🃏'],
  [/tower/i,'🗼'],[/knife/i,'🔪'],[/egg/i,'🥚'],[/santa|christmas/i,'🎅'],[/ninja/i,'🥷'],
  [/king|royal|crown/i,'👑'],[/smash|hammer|strike|crush/i,'🔨'],[/fish/i,'🐟'],[/bird|fluffy/i,'🐦'],
  [/water|aqua/i,'💧'],[/fire/i,'🔥'],[/star/i,'⭐'],[/love|heart/i,'💘'],[/jump/i,'🦘'],
  [/run|dash/i,'🏃'],[/space|galaxy|rocket/i,'🚀'],[/zoo|animal|pet/i,'🦁'],[/maze/i,'🌀'],
  [/pool|billiard/i,'🎱'],[/tennis|tenis/i,'🎾'],[/dunk|hoop|basket/i,'🏀'],[/pop\b/i,'🎈'],
  [/merge|link|connect/i,'🔗'],[/match/i,'🍭'],[/wheel/i,'🎡'],[/draw|line|sketch/i,'✏️'],
  [/tile/i,'🀄'],[/wood/i,'🪵'],[/marble/i,'🔮'],[/glass/i,'🥛'],[/pixel/i,'👾'],[/hero/i,'🦸'],
  [/prank|trick/i,'🤡'],[/doll/i,'🎎'],[/cactus/i,'🌵'],[/morris|chess/i,'♟️'],[/swipe|swap/i,'🔀'],
  [/sort/i,'🗂️'],[/bounce|bouncy/i,'🏐'],[/pinata/i,'🪅'],[/pirate/i,'🏴‍☠️'],[/tap/i,'👆']
];
const GAME_EMOJI_FALLBACK = ['🎮','🕹️','👾','🎯','🎪','🎠','🧸','🪁','🎊','🏆'];
function strHash(s){
  let h = 0;
  for(const c of String(s)) h = ((h * 31) + c.charCodeAt(0)) >>> 0;
  return h;
}
function gameEmoji(name){
  for(const [re, e] of GAME_EMOJI_RULES) if(re.test(String(name || ''))) return e;
  return GAME_EMOJI_FALLBACK[strHash(name) % GAME_EMOJI_FALLBACK.length];
}
const PERSON_EMOJI = ['🦊','🐱','🐼','🦁','🐸','🐵','🐯','🐨','🦄','🐷','🐰','🐙','🦉','🐢','🐺','🦖','🐳','🦜'];
function personEmoji(name){
  return PERSON_EMOJI[strHash(name) % PERSON_EMOJI.length];
}
// each person/project gets a stable accent color for their avatar chip
function avClass(name){
  return 'av-' + (strHash(name) % 5);
}

// ---------- work description rendering ----------
// Descriptions are stored as one task per line; render multi-line ones as bullets.
function descLines(desc){
  return String(desc || '').split('\n')
    .map(s => s.replace(/^\s*[•\-\*]\s*/, '').trim())
    .filter(Boolean);
}
function descriptionHtml(desc){
  const lines = descLines(desc);
  if(!lines.length) return '';
  if(lines.length === 1) return escapeHtml(lines[0]);
  return '<ul class="desc-list">' + lines.map(l => '<li>' + escapeHtml(l) + '</li>').join('') + '</ul>';
}

// ---------- CSV export ----------
function downloadCsv(filename, rows){
  const csv = rows.map(r => r.map(cell => {
    const s = String(cell ?? '');
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(',')).join('\r\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); }, 100);
}

// ---------- labels ----------
const ROLE_LABELS = { admin: 'Admin', leader: 'Team Leader', developer: 'Developer' };
const PROJECT_STATUSES = [
  ['planned', 'Planned'],
  ['in_progress', 'In Progress'],
  ['testing', 'Testing'],
  ['completed', 'Completed'],
  ['on_hold', 'On Hold']
];
function statusLabel(s){
  const f = PROJECT_STATUSES.find(x=>x[0]===s);
  return f ? f[1] : s;
}
function statusChip(s){
  return `<span class="proj-status ${escapeHtml(s)}"><span class="dot"></span>${escapeHtml(statusLabel(s))}</span>`;
}
// Not a real status: shown instead of one until an admin approves the project.
const PENDING_FILTER = 'pending_approval';
function approvalChip(){
  return '<span class="proj-status pending-approval" title="Waiting for an admin to approve"><span class="dot"></span>Approval required</span>';
}
function projectChip(p){ return p.approved ? statusChip(p.status) : approvalChip(); }
function roleBadge(role){
  const icon = role === 'admin' ? ICONS.shield : role === 'leader' ? ICONS.star : ICONS.user;
  return `<span class="role-badge ${escapeHtml(role)}">${icon}${escapeHtml(ROLE_LABELS[role] || role)}</span>`;
}
