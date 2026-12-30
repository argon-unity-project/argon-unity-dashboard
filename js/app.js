// ============================================================
// ARGON DASHBOARD — app shell: session guard, nav, routing
// ============================================================

const App = {
  me: null,          // signed-in user's roster row
  developers: [],
  projects: [],
  loadedAt: 0,       // when projects were last fetched
  section: null,
  get isAdmin(){ return this.me && this.me.role === 'admin'; },
  get isLeader(){ return this.me && this.me.role === 'leader'; },
  // admins & leaders see every project and the team
  get canReview(){ return this.isAdmin || this.isLeader; },
  get pendingProjects(){ return this.projects.filter(p => !p.approved); }
};

function getDeveloper(id){ return App.developers.find(d => d.id === id) || null; }
function getProject(id){ return App.projects.find(p => p.id === id) || null; }
function projectCountFor(devId){ return App.projects.filter(p => p.developerId === devId).length; }
// requests can only be changed by an admin
function canEditProject(p){
  return App.isAdmin || (App.isLeader && p.approved && p.leadId === App.me.id);
}
function devAvatar(dev, cls){
  const inactive = dev && dev.active === false;
  return `<span class="${cls || 'avatar-sm'} ${avClass(dev ? dev.name : '?')}${inactive ? ' inactive' : ''}">${escapeHtml(initialsOf(dev ? dev.name : '?'))}</span>`;
}

// ---------- navigation ----------
const SECTIONS = [
  { key: 'overview', label: 'Overview', icon: 'home',      show: () => true },
  { key: 'projects', label: 'Projects', icon: 'layers',    show: () => true },
  { key: 'team',     label: 'Team',     icon: 'users',     show: () => App.canReview },
  { key: 'theme',   label: 'Theme',    icon: 'star',      show: () => App.isAdmin }
];

function renderNav(){
  const nav = document.getElementById('nav');
  const waiting = App.isAdmin ? App.pendingProjects.length : 0;
  nav.innerHTML = SECTIONS.filter(s => s.show()).map(s => `
    <button class="nav-item${App.section === s.key ? ' active' : ''}" data-section="${s.key}">
      ${ICONS[s.icon]}<span class="nav-label">${s.label}</span>
      ${s.key === 'projects' && waiting ? `<span class="nav-flag" title="${waiting} waiting for your approval">${waiting}</span>` : ''}
    </button>`).join('')
    + `<button class="nav-item" id="nav-logout">${ICONS.logout}<span class="nav-label">Sign Out</span></button>`;
  nav.querySelectorAll('[data-section]').forEach(b => b.addEventListener('click', () => go(b.dataset.section)));
  document.getElementById('nav-logout').addEventListener('click', async ()=>{
    await apiSignOut();
    window.location.href = 'index.html';
  });
}

function renderSidebarUser(){
  const el = document.getElementById('sidebar-user');
  const me = App.me;
  el.classList.add('clickable');
  el.title = 'Edit my profile';
  el.innerHTML = `
    <span class="u-avatar ${avClass(me.name)}">${escapeHtml(initialsOf(me.name))}</span>
    <div class="u-info">
      <div class="u-name">${escapeHtml(me.name)}</div>
      <div class="u-role">${escapeHtml(ROLE_LABELS[me.role] || me.role)}</div>
    </div>`;
  el.onclick = ()=>Views.team.openModal(me.id);
}

function go(section){
  App.section = section;
  try{ localStorage.setItem('argon:section', section); }catch(e){}
  renderNav();
  const main = document.getElementById('main');
  main.innerHTML = '<div class="loading-wrap"><div class="spinner"></div></div>';
  DP.close();
  const view = Views[section];
  if(!view) return;
  // others add and approve projects too, so pick up their changes on the way in
  const stale = (section === 'overview' || section === 'projects') && Date.now() - App.loadedAt > 5000;
  const ready = stale ? refreshProjects().catch(()=>{ /* offline: show what we have */ }) : Promise.resolve();
  ready.then(()=>{
    if(App.section !== section) return; // moved on while loading
    if(stale) renderNav();
    return view.render(main);
  }).catch(err => {
    main.innerHTML = `<div class="panel"><div class="panel-body"><div class="inline-note danger">${ICONS.warn}<span>${escapeHtml(err.message || 'Something went wrong.')}</span></div></div></div>`;
  });
}

async function refreshProjects(){
  App.projects = await apiLoadProjects();
  App.loadedAt = Date.now();
}
async function refreshCore(){
  const [devs] = await Promise.all([apiLoadDevelopers(), refreshProjects()]);
  App.developers = devs;
}

// ---------- boot ----------
(async function boot(){
  initTheme();
  const bootEl = document.getElementById('boot-loading');
  if(!SUPABASE_CONFIGURED || !window.supabase){
    bootEl.innerHTML = '<div class="inline-note danger" style="max-width:420px;">' + ICONS.warn + '<span>Supabase is not configured. Open js/config.js.</span></div>';
    return;
  }
  try{
    const session = await apiGetSession();
    if(!session){ window.location.href = 'index.html'; return; }
    const me = await apiMyProfile();
    if(!me || me.mustChangePassword || me.active === false){
      window.location.href = 'index.html';
      return;
    }
    App.me = me;
    await refreshCore();
    bootEl.style.display = 'none';
    document.getElementById('shell').style.display = '';
    renderSidebarUser();
    // date-picker popups are fixed-position: close them when the content scrolls
    document.getElementById('main').addEventListener('scroll', ()=>{ DP.close(); CS.close(); });
    CS.init();
    let start = 'overview';
    try{
      const stored = localStorage.getItem('argon:section');
      if(stored && SECTIONS.some(s => s.key === stored && s.show())) start = stored;
    }catch(e){}
    go(start);
  }catch(err){
    bootEl.innerHTML = '<div class="inline-note danger" style="max-width:460px;">' + ICONS.warn + '<span>' + escapeHtml(err.message || 'Could not load the dashboard.') + '</span></div>';
  }
})();
