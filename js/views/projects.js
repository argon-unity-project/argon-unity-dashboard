// ============================================================
// VIEW: Projects — catalog with status, working days, CRUD (role-gated)
// ============================================================
window.Views = window.Views || {};

// "12 days" (done) · "8 days" + live dot (still running) · "—" (no start date)
function daysChip(p){
  const pd = projectDays(p);
  if(!pd) return '<span class="days-chip none">—</span>';
  if(pd.upcoming) return '<span class="days-chip upcoming" title="Starts in the future">Upcoming</span>';
  const note = OFF_DAYS_NOTE + dayLogNote(p);
  if(pd.running && !['in_progress','testing'].includes(p.status))
    return `<span class="days-chip paused" title="Not active · working days since start (${note})">${daysLabel(pd.days)}</span>`;
  return pd.running
    ? `<span class="days-chip running" title="Working days so far (${note})"><span class="live-dot"></span>${daysLabel(pd.days)}</span>`
    : `<span class="days-chip done" title="Working days taken (${note})">${daysLabel(pd.days)}</span>`;
}

// ---------- work days: one small button per date ----------
// The colour says how much of the day was off: none = plain, half = orange, whole = red.
// Each click moves on: working day → half leave → full leave → back to normal;
// an off day (Sunday…) → half worked → worked → off again.
function dayLabel(date, worked){
  const text = isOffDay(date)
    ? { 0: 'Off day', 0.5: 'Worked half day', 1: 'Worked' }[worked]
    : { 0: 'Leave', 0.5: 'Half leave', 1: 'Worked' }[worked];
  return `${DOW_SHORT[date.getDay()]}, ${date.getDate()} ${MONTH_SHORT[date.getMonth()]} · ${text}`;
}
// full month name, then its dates across the whole width (two weeks per line)
function dayGridHtml(startIso, endIso, dayLog, editable){
  const months = [];
  eachDay(startIso, endIso).forEach(d => {
    const key = isoOfDate(d).slice(0, 7);
    if(!months.length || months[months.length - 1].key !== key) months.push({ key, name: MONTH_FULL[d.getMonth()], days: '' });
    const worked = dayWorked(d, dayLog), label = dayLabel(d, worked);
    const attrs = `class="day-btn${isOffDay(d) ? ' weekly-off' : ''}" data-day="${isoOfDate(d)}" data-worked="${worked}" title="${label}" aria-label="${label}"`;
    const text = `<small>${DOW_SHORT[d.getDay()]}</small><span>${d.getDate()}</span>`;
    months[months.length - 1].days += editable ? `<button type="button" ${attrs}>${text}</button>` : `<span ${attrs}>${text}</span>`;
  });
  return months.map(m => `<div class="day-month">${m.name}</div><div class="day-dates">${m.days}</div>`).join('');
}

Views.projects = {
  search: '',
  statusFilter: '',
  sort: 'id-desc',

  // Developers only see the projects assigned to them; admins & leaders see everything.
  visible(){
    return App.canReview ? App.projects : App.projects.filter(p => p.developerId === App.me.id);
  },

  async render(main){
    const vis = this.visible().filter(p => p.approved); // requests are not in the catalog yet
    main.innerHTML = `
      <div class="fill-page">
      <div class="main-head">
        <div><h1>${App.canReview ? 'Projects' : 'My Projects'}</h1><p class="sub">${App.canReview
          ? `${vis.length} game${vis.length===1?'':'s'} in the catalog`
          : `${vis.length} project${vis.length===1?'':'s'} assigned to you`}</p></div>
        <div class="head-actions">
          <button class="btn btn-primary" id="pj-add">${ICONS.plus}${App.isAdmin ? 'Add Project' : 'Request Project'}</button>
        </div>
      </div>
      <div class="toolbar">
        <div class="toolbar-field toolbar-search">
          <label class="toolbar-label" for="pj-search">Search</label>
          <div class="search-wrap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.3-4.3"/></svg>
            <input type="search" id="pj-search" placeholder="ID, game name, developer…" value="${escapeHtml(this.search)}" />
          </div>
        </div>
        <div class="toolbar-field">
          <label class="toolbar-label" for="pj-status">Status</label>
          <select id="pj-status" class="filter-select">
            <option value="">All statuses</option>
            <option value="${PENDING_FILTER}" ${this.statusFilter===PENDING_FILTER?'selected':''}>Approval required</option>
            ${PROJECT_STATUSES.map(([k,l])=>`<option value="${k}" ${this.statusFilter===k?'selected':''}>${l}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="table-card" id="pj-table"></div>
      </div>
    `;
    document.getElementById('pj-add').addEventListener('click', ()=>App.isAdmin ? this.openModal(null) : this.openRequest());
    document.getElementById('pj-search').addEventListener('input', debounce(e=>{ this.search = e.target.value; this.renderTable(); }, 150));
    document.getElementById('pj-status').addEventListener('change', e=>{ this.statusFilter = e.target.value; this.renderTable(); });
    this.renderTable();
  },

  filtered(){
    let list = [...this.visible()];
    const q = this.search.trim().toLowerCase();
    if(q){
      list = list.filter(p => {
        const dev = getDeveloper(p.developerId);
        return (p.approved && p.id.toLowerCase().includes(q)) || p.name.toLowerCase().includes(q)
          || (dev && dev.name.toLowerCase().includes(q));
      });
    }
    if(this.statusFilter === PENDING_FILTER) list = list.filter(p => !p.approved);
    else if(this.statusFilter) list = list.filter(p => p.approved && p.status === this.statusFilter);
    const dir = this.sort.endsWith('desc') ? -1 : 1;
    const key = this.sort.split('-')[0];
    const daysOf = p => { const d = projectDays(p); return d ? d.days : -1; };
    list.sort((a,b)=>{
      // requests have no ID yet: treat them as the newest
      if(key==='id' && a.approved !== b.approved) return (a.approved ? -1 : 1) * dir;
      if(key==='id' && !a.approved) return String(a.createdAt).localeCompare(String(b.createdAt)) * dir;
      if(key==='id') return a.id.localeCompare(b.id, undefined, {numeric:true}) * dir;
      if(key==='name') return a.name.localeCompare(b.name) * dir;
      if(key==='days') return (daysOf(a) - daysOf(b)) * dir;
      return 0;
    });
    return list;
  },

  arrow(col){
    const [k, d] = this.sort.split('-');
    return k === col ? `<span class="arrow">${d==='asc'?'▲':'▼'}</span>` : '';
  },

  renderTable(){
    const card = document.getElementById('pj-table');
    const list = this.filtered();
    if(!list.length){
      card.innerHTML = `<div class="empty-state">${ICONS.empty}<p>${App.canReview ? 'No projects match.' : (this.search || this.statusFilter ? 'No projects match.' : 'No projects assigned to you yet.')}</p></div>`;
      return;
    }
    // (a request is rejected from its details, so its row has no delete button)
    const showDevCol = App.canReview; // a developer's list is all their own — the column is noise
    card.innerHTML = `
      <div class="table-scroll"><table>
        <thead><tr>
          <th class="sortable" data-sort="id" style="width:126px;">ID${this.arrow('id')}</th>
          <th class="sortable" data-sort="name">Game${this.arrow('name')}</th>
          <th style="width:${list.some(p=>!p.approved) ? 172 : 128}px;">Status</th>
          ${showDevCol ? '<th style="width:140px;">Developer</th>' : ''}
          <th style="width:92px;">Start</th>
          <th style="width:92px;">End</th>
          <th class="sortable" data-sort="days" style="width:100px;">Days${this.arrow('days')}</th>
          <th style="width:110px;"></th>
        </tr></thead>
        <tbody>
          ${list.map(p=>{
            const dev = getDeveloper(p.developerId);
            return `<tr data-id="${p.id}">
              <td>${p.approved ? `<span class="id-badge">${p.id}</span>` : '<span class="muted" title="The ID is created on approval">—</span>'}</td>
              <td><span class="game-name" title="${escapeHtml(p.name)}">${escapeHtml(p.name)}</span></td>
              <td>${projectChip(p)}</td>
              ${showDevCol ? `<td class="dev-cell ${dev?'':'unassigned'}">${dev ? `<span class="dev-name-wrap">${devAvatar(dev)}<span class="truncate">${escapeHtml(dev.name)}</span></span>` : 'Unassigned'}</td>` : ''}
              <td class="date-cell">${p.startDate ? formatDateShort(p.startDate) : '—'}</td>
              <td class="date-cell">${p.endDate ? formatDateShort(p.endDate) : '—'}</td>
              <td>${daysChip(p)}</td>
              <td><div class="actions-cell">
                ${App.isAdmin && !p.approved ? `<button class="icon-btn success" data-action="approve" title="Approve">${ICONS.check}</button>` : ''}
                <button class="icon-btn accent" data-action="view" title="View details">${ICONS.view}</button>
                ${canEditProject(p) ? `<button class="icon-btn" data-action="edit" title="Edit">${ICONS.edit}</button>` : ''}
                ${App.isAdmin && p.approved ? `<button class="icon-btn danger" data-action="del" title="Delete">${ICONS.trash}</button>` : ''}
              </div></td>
            </tr>`;
          }).join('')}
        </tbody>
      </table></div>`;
    card.querySelectorAll('th.sortable').forEach(th=>th.addEventListener('click', ()=>{
      const col = th.dataset.sort;
      const [k, d] = this.sort.split('-');
      this.sort = k === col ? `${col}-${d==='asc'?'desc':'asc'}` : `${col}-asc`;
      this.renderTable();
    }));
    card.querySelectorAll('tbody tr').forEach(tr=>{
      const id = tr.dataset.id;
      tr.addEventListener('dblclick', ()=>this.openDetail(id));
      tr.querySelectorAll('[data-action]').forEach(btn=>btn.addEventListener('click', (e)=>{
        e.stopPropagation();
        const a = btn.dataset.action;
        if(a==='approve') this.approve(id, btn);
        if(a==='view') this.openDetail(id);
        if(a==='edit') this.openModal(id);
        if(a==='del') this.confirmDelete(id);
      }));
    });
  },

  async openDetail(id){
    const p = getProject(id);
    if(!p) return;
    const dev = getDeveloper(p.developerId);
    const lead = getDeveloper(p.leadId);
    const adder = getDeveloper(p.createdBy);
    const pd = projectDays(p);
    const daysSub = pd ? (!pd.upcoming && dayLogNote(p).slice(3)) || OFF_DAYS_NOTE : '';
    const html = `
      <div class="modal-header">
        <div class="detail-hero">
          <span class="detail-avatar ${avClass(p.name)}">${escapeHtml(initialsOf(p.name))}</span>
          <div class="detail-hero-text">
            <h2>${escapeHtml(p.name)}</h2>
            <div class="hero-sub">
              ${p.approved ? `<span class="id-copy-wrap">
                <span class="id-badge">${p.id}</span>
                <button type="button" class="copy-btn" data-copy="${p.id}" title="Copy Project ID">${ICONS.copy}</button>
              </span>` : ''}
              ${projectChip(p)}
              ${daysChip(p)}
            </div>
          </div>
        </div>
        <button class="modal-close" aria-label="Close">${ICONS.x}</button>
      </div>
      <div class="modal-body">
        ${p.approved ? '' : `<div class="inline-note warn" style="margin-bottom:14px;">${ICONS.clock}<span>${adder ? `Requested by <b>${escapeHtml(adder.name)}</b>. ` : ''}${App.isAdmin
          ? 'Its project ID is created when you approve.' : 'Waiting for an admin to approve it. The project ID is created then.'}</span></div>`}
        <div class="detail-grid">
          ${detailCard({ icon: ICONS.user, label: 'Developer', value: dev ? dev.name : '', emptyText: 'Unassigned' })}
          ${detailCard({ icon: ICONS.star, label: 'Team Leader', tone: 'amber', value: lead ? lead.name : '', emptyText: 'Not set' })}
          <div class="detail-row-3">
            ${detailCard({ icon: ICONS.cal, label: 'Start Date', value: p.startDate ? formatDateLong(p.startDate) : '', tone: 'teal' })}
            ${detailCard({ icon: ICONS.flag, label: 'End Date', value: p.endDate ? formatDateLong(p.endDate) : '', tone: 'teal' })}
            ${detailCard({ icon: ICONS.clock, label: pd && pd.running ? 'Days so far' : 'Total Days', tone: 'amber',
              value: pd ? `${pd.days} working day${pd.days===1?'':'s'}` : '',
              emptyText: 'Set a start date', sub: daysSub })}
          </div>
          ${pd && !pd.upcoming ? `<div class="field span-2 day-field"><label>Work Days</label>
            <div class="day-grid">${dayGridHtml(p.startDate, p.endDate || todayIso(), p.dayLog, false)}</div></div>` : ''}
          ${detailCard({ span2: true, icon: ICONS.note, label: 'Remarks',
            html: p.remarks ? escapeHtml(p.remarks).replace(/\n/g,'<br>') : '', value: p.remarks || '', emptyText: 'No remarks' })}
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" id="detail-close">Close</button>
        ${App.isAdmin && !p.approved ? '<button class="btn btn-danger" id="detail-reject">Reject</button>' : ''}
        ${canEditProject(p) ? `<button class="btn ${App.isAdmin && !p.approved ? 'btn-secondary' : 'btn-primary'}" id="detail-edit">${ICONS.edit}Edit Project</button>` : ''}
        ${App.isAdmin && !p.approved ? `<button class="btn btn-primary" id="detail-approve">${ICONS.check}Approve</button>` : ''}
      </div>
    `;
    openModalShell(html, { wide: true });
    document.getElementById('detail-close').addEventListener('click', closeModal);
    const editBtn = document.getElementById('detail-edit');
    if(editBtn) editBtn.addEventListener('click', ()=>{ closeModal(); this.openModal(p.id); });
    const okBtn = document.getElementById('detail-approve');
    if(okBtn) okBtn.addEventListener('click', ()=>this.approve(p.id, okBtn));
    const noBtn = document.getElementById('detail-reject');
    if(noBtn) noBtn.addEventListener('click', ()=>{ closeModal(); this.confirmDelete(p.id); });
  },

  openModal(projectId){
    const editing = projectId ? getProject(projectId) : null;
    if(editing && !canEditProject(editing)) return;
    // Admins manage — they are not developers, so they can't be assigned work.
    let assignableDevs = App.developers.filter(d=>d.active !== false && d.role !== 'admin');
    // keep the current assignee visible even if inactive/admin, so editing doesn't silently unassign
    if(editing && editing.developerId && !assignableDevs.some(d=>d.id===editing.developerId)){
      const cur = getDeveloper(editing.developerId);
      if(cur) assignableDevs = assignableDevs.concat([cur]);
    }
    assignableDevs.sort((a,b)=>a.name.localeCompare(b.name));
    const leaders = App.developers.filter(d=>d.active !== false && d.role === 'leader').sort((a,b)=>a.name.localeCompare(b.name));
    const devOptions = assignableDevs.map(d=>`<option value="${d.id}" ${editing && editing.developerId===d.id?'selected':''}>${escapeHtml(d.name)}${d.active===false?' (Inactive)':''}${d.role==='admin'?' (Admin)':''}</option>`).join('');
    const leadOptions = leaders.map(d=>`<option value="${d.id}" ${editing && editing.leadId===d.id?'selected':''}>${escapeHtml(d.name)}</option>`).join('');
    // Project IDs follow the studio format: ARGN00231, ARGN00232, …
    const nextId = this.nextId();

    const html = `
      <div class="modal-header">
        <div>
          <h2>${editing ? 'Edit Project' : 'Add Project'}</h2>
          <p>${editing ? 'Update details, status, or assignments.' : 'New games get the next catalog ID automatically.'}</p>
        </div>
        <button class="modal-close" aria-label="Close">${ICONS.x}</button>
      </div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="field"><label>Project ID</label><div class="readonly-id">${!editing ? nextId + '  (assigned on save)' : editing.approved ? editing.id : 'Created on approval'}</div></div>
          <div class="field" id="field-name">
            <label for="pf-name">Game Name <span class="req-star">*</span></label>
            <div class="input-ico-wrap">${ICONS.gamepad}<input type="text" id="pf-name" value="${editing ? escapeHtml(editing.name) : ''}" placeholder="e.g. Bubble Shooter" maxlength="80" autocomplete="off" /></div>
            <p class="error-text"></p>
          </div>
          <div class="field">
            <label for="pf-status">Status</label>
            <select id="pf-status">${PROJECT_STATUSES.map(([k,l])=>`<option value="${k}" ${(editing?editing.status:'in_progress')===k?'selected':''}>${l}</option>`).join('')}</select>
          </div>
          <div class="field">
            <label for="pf-lead">Team Leader ${App.isAdmin ? '' : '<span class="opt-tag">Admin only</span>'}</label>
            <select id="pf-lead" ${App.isAdmin ? '' : 'disabled'}>
              <option value="">No leader</option>
              ${leadOptions}
            </select>
          </div>
          <div class="field" id="field-dev">
            <label for="pf-dev">Developer</label>
            <select id="pf-dev">
              <option value="">Unassigned</option>
              ${devOptions}
            </select>
          </div>
          <div class="field-pair">
            <div class="field" id="field-start">
              <label>Start Date <span class="opt-tag">Optional</span></label>
              ${dpField('dpw-start', 'pf-start', editing ? editing.startDate : '', ICONS.cal)}
              <p class="error-text"></p>
            </div>
            <div class="field" id="field-end">
              <label>End Date <span class="opt-tag">Optional</span></label>
              ${dpField('dpw-end', 'pf-end', editing ? editing.endDate : '', ICONS.flag)}
              <p class="error-text"></p>
            </div>
          </div>
          <div class="field span-2 day-field">
            <label>Work Days <span class="opt-tag">Click a date to mark leave</span></label>
            <div class="day-grid" id="pf-days"></div>
          </div>
          <div class="field span-2">
            <label for="pf-remarks">Remarks <span class="opt-tag">Optional</span></label>
            <textarea id="pf-remarks" rows="2" placeholder="Optional notes…" maxlength="500">${editing ? escapeHtml(editing.remarks||'') : ''}</textarea>
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" id="pf-cancel">Cancel</button>
        <button class="btn btn-primary" id="pf-save">${editing ? 'Save Changes' : 'Add Project'}</button>
      </div>
    `;
    openModalShell(html, { form: true });
    document.getElementById('pf-cancel').addEventListener('click', closeModal);
    document.getElementById('pf-save').addEventListener('click', ()=>this.save(projectId, nextId));

    const rangeCfg = {
      getRangeStart: ()=>document.getElementById('pf-start').value,
      getRangeEnd: ()=>document.getElementById('pf-end').value
    };
    DP.attach('dpw-start', Object.assign({ hiddenId:'pf-start', placeholder:'Select date' }, rangeCfg));
    DP.attach('dpw-end', Object.assign({ hiddenId:'pf-end', placeholder:'Select date', getMin: ()=>document.getElementById('pf-start').value }, rangeCfg));

    // work on a copy: nothing is stored until Save
    this.draftDayLog = Object.assign({}, editing ? editing.dayLog : {});
    const grid = document.getElementById('pf-days');
    const drawDays = ()=>{
      const s = document.getElementById('pf-start').value;
      const e2 = document.getElementById('pf-end').value || todayIso(); // still running: up to today
      grid.innerHTML = !s ? '<span class="dp-summary-note">Set a start date to see the days.</span>'
        : e2 < s ? '<span class="dp-summary-note">Starts in the future.</span>'
        : dayGridHtml(s, e2, this.draftDayLog, true);
      grid.scrollTop = grid.scrollHeight; // long projects: latest days first in view
    };
    grid.addEventListener('click', e => {
      const btn = e.target.closest('[data-day]');
      if(!btn) return;
      const iso = btn.dataset.day, date = parseDateOnly(iso), normal = isOffDay(date) ? 0 : 1;
      const now = dayWorked(date, this.draftDayLog);
      const next = now === 0.5 ? 1 - normal : now === normal ? 0.5 : normal;
      if(next === normal) delete this.draftDayLog[iso];
      else this.draftDayLog[iso] = next;
      // change the same button in place so the fill animates
      btn.dataset.worked = next;
      btn.title = dayLabel(date, next);
      btn.setAttribute('aria-label', btn.title);
    });
    document.getElementById('pf-start').addEventListener('change', ()=>{
      const s = document.getElementById('pf-start').value;
      const endHidden = document.getElementById('pf-end');
      if(s && endHidden.value && endHidden.value < s){
        endHidden.value = '';
        DP.refreshTrigger(document.querySelector('#dpw-end .dp-input'), '', 'Select date');
      }
      setFieldError('field-start',''); setFieldError('field-end','');
      drawDays();
    });
    document.getElementById('pf-end').addEventListener('change', ()=>{ setFieldError('field-start',''); setFieldError('field-end',''); drawDays(); });
    drawDays();
    document.getElementById('pf-name').addEventListener('input', ()=>{
      if(document.getElementById('pf-name').value.trim()) setFieldError('field-name','');
    });
    setTimeout(()=>{ const el = document.getElementById('pf-name'); if(el) el.focus(); }, 30);
  },

  // Leaders & developers: name + start date only. Always for themselves, approved by an admin.
  openRequest(){
    openModalShell(`
      <div class="modal-header">
        <div><h2>Request Project</h2><p>An admin approves it. The project ID is created then.</p></div>
        <button class="modal-close" aria-label="Close">${ICONS.x}</button>
      </div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="field span-2" id="field-name">
            <label for="rq-name">Game Name <span class="req-star">*</span></label>
            <div class="input-ico-wrap">${ICONS.gamepad}<input type="text" id="rq-name" placeholder="e.g. Bubble Shooter" maxlength="80" autocomplete="off" /></div>
            <p class="error-text"></p>
          </div>
          <div class="field" id="field-start">
            <label>Start Date <span class="req-star">*</span></label>
            ${dpField('dpw-start', 'rq-start', '', ICONS.cal)}
            <p class="error-text"></p>
          </div>
          <div class="field"><label>Developer</label><div class="readonly-id">${escapeHtml(App.me.name)}</div></div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" id="rq-cancel">Cancel</button>
        <button class="btn btn-primary" id="rq-send">Send Request</button>
      </div>`, { form: true });
    DP.attach('dpw-start', { hiddenId: 'rq-start', placeholder: 'Select date' });
    const nameEl = document.getElementById('rq-name'), startEl = document.getElementById('rq-start'), btn = document.getElementById('rq-send');
    document.getElementById('rq-cancel').addEventListener('click', closeModal);
    nameEl.addEventListener('input', ()=>setFieldError('field-name', ''));
    startEl.addEventListener('change', ()=>setFieldError('field-start', ''));
    btn.addEventListener('click', async ()=>{
      const name = nameEl.value.trim(), startDate = startEl.value;
      setFieldError('field-name', name.length < 2 ? 'Enter a game name (at least 2 characters).' : '');
      setFieldError('field-start', startDate ? '' : 'Select the start date.');
      if(name.length < 2 || !startDate) return;
      btn.disabled = true;
      try{
        App.projects.push(await apiRequestProject({ name, startDate }));
        closeModal();
        this.refreshScreen();
        toast('success', ICONS.check, `Request sent for “${name}”.`);
      }catch(err){
        btn.disabled = false;
        toast('danger', ICONS.warn, `Couldn't send — ${err.message || 'try again.'}`);
      }
    });
    setTimeout(()=>nameEl.focus(), 30);
  },

  async save(projectId, nextId){
    const name = document.getElementById('pf-name').value.trim();
    const status = document.getElementById('pf-status').value;
    const leadSel = document.getElementById('pf-lead');
    const developerId = document.getElementById('pf-dev').value || null;
    const startDate = document.getElementById('pf-start').value || null;
    const endDate = document.getElementById('pf-end').value || null;
    const remarks = document.getElementById('pf-remarks').value.trim();
    // keep only marks inside the project's dates
    const dayLog = {};
    Object.keys(this.draftDayLog).forEach(k => {
      if(startDate && k >= startDate && k <= (endDate || todayIso())) dayLog[k] = this.draftDayLog[k];
    });
    let valid = true;
    if(!name){ setFieldError('field-name', 'Enter a game name.'); valid = false; }
    else if(name.length < 2){ setFieldError('field-name', 'Game name must be at least 2 characters.'); valid = false; }
    else setFieldError('field-name', '');
    if(startDate && endDate && endDate < startDate){
      setFieldError('field-end', 'Must be on or after the start date.'); valid = false;
    } else { setFieldError('field-end', ''); }
    if(!valid) return;

    const btn = document.getElementById('pf-save');
    btn.disabled = true;
    try{
      const fields = { name, status, developerId, startDate, endDate, remarks, dayLog };
      if(App.isAdmin) fields.leadId = leadSel.value || null;
      if(projectId){
        await apiUpdateProject(projectId, fields);
        Object.assign(getProject(projectId), fields);
        toast('success', ICONS.check, `Saved “${name}”.`);
      } else {
        const p = await this.insertWithFreeId(nextId, fields);
        App.projects.push(p);
        toast('success', ICONS.check, `Added ${p.id} — “${name}”.`);
      }
      closeModal();
      this.refreshScreen();
    }catch(err){
      toast('danger', ICONS.warn, `Couldn't save — ${err.message || 'try again.'}`);
    }finally{
      btn.disabled = false;
    }
  },

  nextId(){
    return 'ARGN' + String(Math.max(0, ...App.projects.filter(p=>p.approved).map(p=>parseInt(String(p.id).replace(/\D/g,''),10)||0)) + 1).padStart(5,'0');
  },

  // Several people can add at once: if someone took this ID meanwhile, reload and use the next one.
  async insertWithFreeId(id, fields){
    for(let tries = 0; ; tries++){
      try{
        return await apiInsertProject(Object.assign({ id, createdAt: new Date().toISOString() }, fields));
      }catch(err){
        if(!isDuplicateKeyError(err) || tries >= 3) throw err;
        await refreshProjects();
        id = this.nextId();
      }
    }
  },

  // redraw whichever section the dialog was opened from, plus the nav badge
  refreshScreen(){
    renderNav();
    const view = Views[App.section];
    if(!view) return;
    const box = document.querySelector('#pj-table .table-scroll');
    const top = box ? box.scrollTop : 0;
    view.render(document.getElementById('main')).then(()=>{
      const again = document.querySelector('#pj-table .table-scroll');
      if(again) again.scrollTop = top;
    });
  },

  async approve(id, btn){
    const p = getProject(id);
    if(!p || !App.isAdmin) return;
    if(btn) btn.disabled = true;
    try{
      Object.assign(p, await apiUpdateProject(id, { approved: true })); // now has its real ID
      closeModal();
      this.refreshScreen();
      toast('success', ICONS.check, `Approved “${p.name}” as ${p.id}.`);
    }catch(err){
      if(btn) btn.disabled = false;
      toast('danger', ICONS.warn, `Couldn't approve — ${err.message || 'try again.'}`);
    }
  },

  confirmDelete(id){
    const p = getProject(id);
    if(!p) return;
    confirmModal({
      title: p.approved ? 'Delete Project?' : 'Reject Project?', danger: true, confirmLabel: p.approved ? 'Delete Project' : 'Reject & Remove',
      message: `“${escapeHtml(p.name)}”${p.approved ? ` (${p.id})` : ''} will be permanently removed. This can't be undone.`,
      onConfirm: async ()=>{
        try{
          await apiDeleteProject(id);
          App.projects = App.projects.filter(x=>x.id!==id);
          closeModal();
          this.refreshScreen();
          toast('success', ICONS.check, p.approved ? `Deleted ${p.id}.` : `Rejected “${p.name}”.`);
        }catch(err){
          toast('danger', ICONS.warn, `Couldn't delete — ${err.message || 'try again.'}`);
        }
      }
    });
  }
};
