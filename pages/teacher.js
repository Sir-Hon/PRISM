/** Page script for teacher.html — keep HTML in the .html file. */
/* ═══════════════════════════ DATA & STORAGE ═══════════════════════════ */

var TEACHER_ID = ''; // set after auth resolves
const CLASS_COLORS = ['#7c3aed','#0d9488','#d97706','#2563eb','#be123c','#15803d','#0284c7','#9333ea','#dc2626','#d97706'];

// ── API-backed data helpers ──
var CLASSES = [];
var _postsCache = [];
var _materialsCache = {};
var _assignmentsCache = {};

function teacherQuizBelongsToClass(q, classId) {
  return String(q.classId || q.class_id || '') === String(classId);
}
/** Same shape as quizmaker / student cache (incl. target_section). */
function mapApiQuizRowToLocalTeacher(q, classId) {
  let qs = q.questions;
  if (typeof qs === 'string') { try { qs = JSON.parse(qs || '[]'); } catch (e) { qs = []; } }
  const ts = q.target_section != null ? String(q.target_section).trim() : '';
  return {
    id: q.id,
    classId: q.class_id || classId,
    teacherId: q.teacher_id,
    title: q.title,
    type: q.type || 'quiz',
    published: !!+q.published,
    due: q.due_date || q.due || '',
    due_time: q.due_time || '',
    time: parseInt(q.time_limit, 10) || 0,
    attempts: parseInt(q.attempts, 10) || 1,
    totalPoints: parseInt(q.total_points, 10) || 0,
    questions: qs || [],
    target_section: ts,
    allowSkip: !!(+q.allow_skip || q.allowSkip),
  };
}
/** Merge API quizzes into localStorage; keep unpublished local-only drafts; drop published rows deleted on server. */
async function syncTeacherQuizzesFromApiForClass(classId) {
  if (!classId || !TEACHER_ID) return;
  try {
    const list = await PrismQuizzes.get(classId);
    const apiIds = new Set((list || []).map(r => String(r.id)));
    const mapped = (list || []).map(q => mapApiQuizRowToLocalTeacher(q, classId));
    const all = getQuizzes();
    const otherClasses = all.filter(q => !teacherQuizBelongsToClass(q, classId));
    const localSame = all.filter(q => teacherQuizBelongsToClass(q, classId));
    const keepLocal = localSame.filter(q => {
      if (apiIds.has(String(q.id))) return false;
      if (!q.published) return true;
      return false;
    });
    saveQuizzes(otherClasses.concat(mapped).concat(keepLocal));
  } catch (e) {
    console.warn('syncTeacherQuizzesFromApiForClass', e);
  }
}

function slimStoredMaterial(m) {
  if (!m || typeof m !== 'object' || !m.file_data) return m;
  var copy = Object.assign({}, m);
  if (!copy.file_path) copy.has_file = 1;
  delete copy.file_data;
  return copy;
}

async function refreshClassData(classId) {
  try {
    const [posts, mats, asgns, students] = await Promise.all([
      PrismPosts.get(classId),
      PrismMaterials.get(classId),
      PrismAssignments.get(classId),
      PrismClasses.getStudents(classId),
    ]);
    _postsCache        = _postsCache.filter(p=>p.class_id!==classId && p.classId!==classId).concat(posts);
    _materialsCache[classId]   = (mats || []).map(slimStoredMaterial);
    _assignmentsCache[classId] = asgns;
    try {
      const allA = JSON.parse(localStorage.getItem('prism_teacher_assignments') || '{}');
      allA[classId] = asgns;
      localStorage.setItem('prism_teacher_assignments', JSON.stringify(allA));
      const allM = JSON.parse(localStorage.getItem('prism_teacher_materials') || '{}');
      allM[classId] = _materialsCache[classId];
      localStorage.setItem('prism_teacher_materials', JSON.stringify(allM));
    } catch (e) { /* ignore */ }
    try {
      const allPosts = JSON.parse(localStorage.getItem('prism_teacher_posts') || '[]');
      const others = allPosts.filter(p => String(p.class_id) !== String(classId) && String(p.classId) !== String(classId));
      const merged = (posts || []).map(p => {
        const copy = Object.assign({}, p);
        copy.classId = p.class_id || p.classId;
        copy.quizId = p.quiz_id || p.quizId;
        copy.teacherId = p.teacher_id || p.teacherId;
        copy.date = p.created_at || p.date || new Date().toISOString();
        return copy;
      });
      localStorage.setItem('prism_teacher_posts', JSON.stringify(others.concat(merged)));
    } catch (e) { /* ignore */ }
    // Keep students in localStorage for records.html compatibility
    localStorage.setItem('prism_students_'+classId, JSON.stringify(
      students.map(s => typeof prismMapStudentRow === 'function' ? prismMapStudentRow(s) : { id:s.id, name:s.name, section:s.section||'', avatar:s.avatar||'' })
    ));
  } catch(e) { console.error('refreshClassData:', e); }
}

function getClasses()      { return CLASSES; }
function saveClasses()     { /* handled by API */ }
function getStudents(cid)  { return JSON.parse(localStorage.getItem('prism_students_'+cid)||'[]'); }
function saveStudents()    { /* handled by API */ }
function getPosts()        { return _postsCache; }
function savePosts()       { /* handled by API */ }
function getQuizzes()      { return JSON.parse(localStorage.getItem('prism_teacher_quizzes')||'[]'); }
function saveQuizzes(q)    { localStorage.setItem('prism_teacher_quizzes', JSON.stringify(q)); }
function getMaterials()    { return _materialsCache; }
function saveMaterials()   { /* handled by API */ }
function getAssignments()  { return _assignmentsCache; }
function saveAssignments() { /* handled by API */ }

/* ── Join-code index: code → {classId, teacherId} ── */
function getCodeIndex()   { return JSON.parse(localStorage.getItem('prism_join_codes')||'{}'); }
function saveCodeIndex(v) { localStorage.setItem('prism_join_codes', JSON.stringify(v)); }

/** Sync class list to localStorage so profile sidebar, quizmaker, and records see the same data as the API. */
function persistTeacherClassesLocal() {
  if (!TEACHER_ID) return;
  const slim = CLASSES.map(c => {
    var flagged = c.has_cover == 1 || c.has_cover === true || c.has_cover === '1';
    var cover = (c.cover && String(c.cover).indexOf('data:image/') === 0) ? c.cover : '';
    if (!cover && flagged && typeof prismCoverRecall === 'function') cover = prismCoverRecall(c.id);
    if (cover && typeof prismCoverRemember === 'function') prismCoverRemember(c.id, cover);
    return {
      id: c.id,
      subject: c.subject,
      color: c.color || '#7c3aed',
      code: c.code,
      course_code: c.course_code || '',
      teacher_id: c.teacher_id || TEACHER_ID,
      student_count: parseInt(c.student_count, 10) || 0,
      has_cover: !!cover || flagged,
    };
  });
  localStorage.setItem('prism_classes_' + TEACHER_ID, JSON.stringify(slim));
}

function genJoinCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c='';
  for(let i=0;i<6;i++) c+=chars[Math.floor(Math.random()*chars.length)];
  return c;
}

/* ── State ── */
let activeClassId  = null;
/** Announcements: __all__ = whole class; else section label */
let activeStreamSection = '__all__';

function fmtDashEvTime(t) {
  if (!t) return '';
  const p = String(t).split(':');
  const hr = parseInt(p[0], 10) || 0;
  const m = p[1] != null ? p[1] : '00';
  return ((hr % 12) || 12) + ':' + m + (hr >= 12 ? ' PM' : ' AM');
}
function escDash(s) {
  return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
async function renderTeacherPortalAnnouncements() {
  var feed = document.getElementById('teacher-portal-ann-feed');
  if (!feed) return;
  var anns = [];
  try {
    if (typeof PrismAdmin !== 'undefined' && PrismAdmin.getAnnouncements) {
      anns = await PrismAdmin.getAnnouncements();
    }
  } catch (e) { console.warn('Portal announcements:', e); }
  if (!anns.length) {
    feed.innerHTML = '<div style="text-align:center;padding:1rem 0;color:#9ca3af;font-size:.9rem;">No portal announcements yet.</div>';
    return;
  }
  var typeCls = { portal:'background:#d1fae5;color:#065f46;', alert:'background:#fee2e2;color:#991b1b;', info:'background:#dbeafe;color:#1d4ed8;' };
  var typeIco = { portal:'General', alert:'Alert', info:'Info' };
  feed.innerHTML = anns.slice(0, 5).map(function(a) {
    var rawDate = a.created_at || a.date;
    var dl = rawDate ? new Date(rawDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
    var t = a.type || 'portal';
    var pill = '<span style="font-size:.68rem;font-weight:700;padding:2px 8px;border-radius:20px;margin-left:.4rem;' + (typeCls[t] || typeCls.portal) + '">' + (typeIco[t] || '') + '</span>';
    var who = a.audience && a.audience !== 'everyone' ? (' · ' + String(a.audience_label || '').replace(/</g, '')) : '';
    var text = String(a.text == null ? '' : a.text).replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return '<div style="display:flex;gap:.8rem;padding:.75rem 0;border-bottom:1px solid #ecfdf5;">'
      + '<div style="width:34px;height:34px;border-radius:50%;background:linear-gradient(135deg,#f59e0b,#d97706);color:white;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:.85rem;flex-shrink:0;">' + prismEscHtml(String(a.author || 'A').charAt(0)) + '</div>'
      + '<div style="min-width:0;flex:1;"><div style="font-size:.88rem;font-weight:700;color:#16132b;">' + String(a.author || 'Admin').replace(/</g, '&lt;') + pill + ' <span style="font-size:.74rem;color:#9ca3af;">' + dl + who.replace(/</g, '&lt;') + '</span></div>'
      + '<div style="font-size:.88rem;color:#374151;line-height:1.65;margin-top:.25rem;">' + text + '</div></div></div>';
  }).join('');
}

function renderDashboardIncomingEvents() {
  const el = document.getElementById('dash-events-list');
  if (!el) return;
  let raw = [];
  try { raw = (typeof prismLoadScopedList === 'function') ? prismLoadScopedList('prism_events') : []; } catch (e) { raw = []; }
  const todayStr = typeof prismLocalDateStr === 'function' ? prismLocalDateStr() : '';
  const upcoming = raw.filter(e => e.date >= todayStr)
    .sort((a, b) => {
      const c = a.date.localeCompare(b.date);
      return c !== 0 ? c : String(a.time || '').localeCompare(String(b.time || ''));
    })
    .slice(0, 8);
  if (!upcoming.length) {
    el.innerHTML = '<div style="text-align:center;padding:1rem 0;color:#9ca3af;font-size:.9rem;">No upcoming events. Add events on the calendar.</div>';
    return;
  }
  el.innerHTML = upcoming.map(ev => {
    const dl = new Date(ev.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    const bar = ev.color || '#6d28d9';
    return '<div class="dash-ev-row"><div class="dash-ev-bar" style="background:' + bar + '"></div><div><div class="dash-ev-title">' + escDash(ev.title || 'Event') + '</div><div class="dash-ev-meta">' + escDash(dl) + (ev.time ? ' · ' + fmtDashEvTime(ev.time) : '') + '</div></div></div>';
  }).join('');
}

/* ═══════════════════════════ INIT ═══════════════════════════ */
function compactStoredMaterials() {
  try {
    var raw = localStorage.getItem('prism_teacher_materials');
    if (!raw || raw.indexOf('file_data') === -1) return;
    var all = JSON.parse(raw);
    Object.keys(all).forEach(function (id) {
      if (Array.isArray(all[id])) all[id] = all[id].map(slimStoredMaterial);
    });
    localStorage.setItem('prism_teacher_materials', JSON.stringify(all));
  } catch (e) {}
}

window.addEventListener('DOMContentLoaded', async () => {
  compactStoredMaterials();
  const user = await prismAuthGuard(['teacher']);
  if (!user) return;
  TEACHER_ID = user.id; // set AFTER auth resolves
  if(typeof initSidebar==='function') initSidebar('home');
  const hour = new Date().getHours();
  const g = hour<12?'Good morning':hour<18?'Good afternoon':'Good evening';
  document.getElementById('teacher-greeting').textContent = `${g}, ${user.name}`;
  if (typeof prismBannerMount === 'function') prismBannerMount(document.querySelector('.teacher-hero'), 'greet');
  await loadClasses();
});

var classPaintGen = 0;

function teacherCardCover(cls) {
  if (cls && cls.cover && String(cls.cover).indexOf('data:image/') === 0) return cls.cover;
  return typeof prismCoverRecall === 'function' ? prismCoverRecall(cls && cls.id) : '';
}

function paintTeacherClassesFromCache() {
  if (CLASSES.length) return false;
  try {
    const cached = JSON.parse(localStorage.getItem('prism_classes_' + TEACHER_ID) || '[]');
    if (!cached.length) return false;
    CLASSES = cached.slice();
    const savedTab = sessionStorage.getItem('prism_teacher_active_class_id');
    if (savedTab && CLASSES.find(c => c.id === savedTab)) activeClassId = savedTab;
    else activeClassId = CLASSES[0].id;
    const gen = ++classPaintGen;
    const paint = function () {
      if (gen !== classPaintGen) return;
      renderClassGrid();
      if (typeof initSidebar === 'function') initSidebar('home');
    };
    paint();
    if (typeof prismLoadClassCovers === 'function') prismLoadClassCovers(CLASSES, applyTeacherCardCover);
    return true;
  } catch (e) {
    return false;
  }
}

async function loadClasses() {
  var painted = paintTeacherClassesFromCache();
  var grid = document.getElementById('classes-grid');
  if (!painted && typeof prismShowWait === 'function') prismShowWait(grid);
  try {
    CLASSES = await PrismClasses.getMyClasses();
    const idx = {};
    CLASSES.forEach(cls => { if(cls.code) idx[cls.code] = { classId:cls.id, teacherId:cls.teacher_id||TEACHER_ID, subject:cls.subject }; });
    saveCodeIndex(idx);
    persistTeacherClassesLocal();
    classPaintGen++;
    renderClassGrid();
    if (typeof prismLoadClassCovers === 'function') prismLoadClassCovers(CLASSES, applyTeacherCardCover);
  } catch(e) {
    console.error('loadClasses:', e);
    if (!CLASSES.length) paintTeacherClassesFromCache();
    if (!CLASSES.length) CLASSES = [];
  }

  if (!CLASSES.length) {
    if (TEACHER_ID) localStorage.setItem('prism_classes_' + TEACHER_ID, '[]');
    showEmptyState(); return;
  }
  const params = new URLSearchParams(window.location.search);
  const urlClass = params.get('class');
  if (urlClass && CLASSES.find(c=>c.id===urlClass)) activeClassId = urlClass;
  else {
    const savedTab = sessionStorage.getItem('prism_teacher_active_class_id');
    if (savedTab && CLASSES.find(c=>c.id===savedTab)) activeClassId = savedTab;
    else if (!activeClassId || !CLASSES.find(c=>c.id===activeClassId)) activeClassId = CLASSES[0].id;
  }
  try { sessionStorage.setItem('prism_teacher_active_class_id', activeClassId); } catch (e) {}
  if (typeof initSidebar === 'function') initSidebar('home');
  if (typeof markSidebarClassActive === 'function') markSidebarClassActive(activeClassId);
}

async function onTeacherClassChange(id) {
  if (!id || !CLASSES.find(c => c.id === id)) return;
  activeClassId = id;
  try { sessionStorage.setItem('prism_teacher_active_class_id', id); } catch (e) {}
  if (typeof markSidebarClassActive === 'function') markSidebarClassActive(id);
  loadStreamSectionForClass(id);
  await refreshClassData(id);
  renderAll();
  renderStats();
}

function buildClassSelect() {
  const sel = document.getElementById('teacher-class-select');
  if (!sel) return;
  sel.innerHTML = '';
  if (!CLASSES.length) {
    sel.innerHTML = '<option value="">No subjects yet</option>';
    sel.disabled = true;
    return;
  }
  sel.disabled = false;
  CLASSES.forEach(cls => {
    const opt = document.createElement('option');
    opt.value = cls.id;
    opt.textContent = typeof prismTeacherClassLabel === 'function' ? prismTeacherClassLabel(cls) : (cls.subject || 'Class');
    if (cls.id === activeClassId) opt.selected = true;
    sel.appendChild(opt);
  });
  if (activeClassId && CLASSES.find(c => c.id === activeClassId)) sel.value = activeClassId;
  else if (CLASSES[0]) {
    activeClassId = CLASSES[0].id;
    sel.value = activeClassId;
    try { sessionStorage.setItem('prism_teacher_active_class_id', activeClassId); } catch (e) {}
  }
}

/** Re-injected after empty state reset */
const TEACHER_CLASS_CONTENT_HTML = `
      <div class="t-card" style="margin-bottom:1.2rem;">
        <div class="t-card-title"> Announcements</div>
        <textarea class="composer" id="stream-text" placeholder="Write an announcement for your class…"></textarea>
        <div class="composer-row" style="justify-content:flex-end;margin-top:.75rem;">
          <button class="t-btn" onclick="postStream()">Post announcement →</button>
        </div>
      </div>
      <div id="stream-feed"></div>`;

function ensureTeacherClassPanel() {
  if (document.getElementById('stream-feed')) return;
  const wrap = document.getElementById('class-content');
  if (!wrap) return;
  wrap.innerHTML = TEACHER_CLASS_CONTENT_HTML;
}

function showEmptyState() {
  renderClassGrid();
}

function saveSubjectCard(cls, next) {
  var color = (next && /^#[0-9a-fA-F]{6}$/.test(next.color || '')) ? next.color : (cls.color || '#7c3aed');
  var cover = (next && next.image) || '';
  return PrismClasses.style(cls.id, { color: color, cover: cover }).then(function (data) {
    cls.color = (data && data.color) || color;
    cls.cover = cover;
    persistTeacherClassesLocal();
    renderClassGrid();
    if (typeof initSidebar === 'function') initSidebar('home');
  });
}

function renderClassGrid() {
  const grid = document.getElementById('classes-grid');
  if (!grid) return;
  grid.innerHTML = '';
  if (!CLASSES.length) {
    const empty = document.createElement('div');
    empty.className = 'gc-empty';
    empty.textContent = 'No subjects yet. Use the plus button to create one.';
    grid.appendChild(empty);
    return;
  }
  CLASSES.forEach(function (cls) {
    const color = /^#[0-9a-fA-F]{3,8}$/.test(String(cls.color || '')) ? cls.color : '#0d9488';
    const n = parseInt(cls.student_count, 10);
    const count = isFinite(n) ? n : 0;
    const card = document.createElement('div');
    card.className = 'gc-card gc-card-edit';
    card.setAttribute('data-class-id', String(cls.id || '').replace(/[^A-Za-z0-9_-]/g, ''));
    card.innerHTML = '<div class="gc-card-top"><div class="gc-card-title"></div></div>'
      + '<div class="gc-card-body"><div class="gc-meta"></div><button type="button" class="gc-edit">Edit</button><button type="button" class="gc-del">Delete</button></div>';
    var top = card.querySelector('.gc-card-top');
    card.querySelector('.gc-card-title').textContent = cls.subject || 'Subject';
    top.style.background = typeof prismPatternFill === 'function' ? prismPatternFill(color, cls.id) : color;
    if (typeof prismBannerMount === 'function') {
      prismBannerMount(top, 'card-' + cls.id, {
        onSave: function (next) { return saveSubjectCard(cls, next); }
      });
      var custom = top.querySelector('.banner-custom');
      if (custom) card.appendChild(custom);
    }
    var bits = [];
    if (cls.course_code) bits.push(cls.course_code);
    if (cls.code) bits.push(cls.code);
    bits.push(count + ' student' + (count === 1 ? '' : 's'));
    card.querySelector('.gc-meta').textContent = bits.join(' · ');
    card.addEventListener('click', function () {
      window.location.href = 'teacher-class.html?class=' + encodeURIComponent(cls.id);
    });
    card.querySelector('.gc-edit').addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      if (typeof prismOpenSubjectEditor !== 'function') return;
      prismOpenSubjectEditor(cls, function (next) {
        var previous = cls.code;
        Object.assign(cls, next);
        if (previous && previous !== cls.code) {
          var idx = getCodeIndex();
          delete idx[previous];
          if (cls.code) idx[cls.code] = { classId: cls.id, teacherId: TEACHER_ID, subject: cls.subject };
          saveCodeIndex(idx);
        }
        persistTeacherClassesLocal();
        renderClassGrid();
        if (typeof initSidebar === 'function') initSidebar('home');
      });
    });
    card.querySelector('.gc-del').addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      activeClassId = cls.id;
      deleteCurrentClass(ev.currentTarget);
    });
    grid.appendChild(card);
  });
  var shown = CLASSES.slice();
  requestAnimationFrame(function () {
    shown.forEach(function (cls) {
      var cover = teacherCardCover(cls);
      if (cover) applyTeacherCardCover(cls, cover);
    });
  });
}

function applyTeacherCardCover(cls, cover) {
  if (!cls) return;
  var id = String(cls.id || '').replace(/[^A-Za-z0-9_-]/g, '');
  if (!id) return;
  var top = document.querySelector('#classes-grid .gc-card[data-class-id="' + id + '"] .gc-card-top');
  if (!top) return;
  var color = /^#[0-9a-fA-F]{3,8}$/.test(String(cls.color || '')) ? cls.color : '#0d9488';
  var image = cover || teacherCardCover(cls);
  if (!image || typeof prismBannerApply !== 'function') return;
  prismBannerApply(top, { color: color, image: image });
}

function toggleCreateSubject() {
  const panel = document.getElementById('create-subject-panel');
  const plus = document.getElementById('create-subject-toggle');
  if (!panel) return;
  const open = !panel.classList.contains('open');
  panel.classList.toggle('open', open);
  if (plus) {
    plus.setAttribute('aria-expanded', open ? 'true' : 'false');
    plus.textContent = open ? '×' : '+';
  }
  if (open) {
    const sub = document.getElementById('cc-subject');
    const code = document.getElementById('cc-code');
    const msg = document.getElementById('cc-msg');
    if (sub) sub.value = '';
    if (code) code.value = '';
    if (msg) { msg.textContent = ''; msg.className = 'form-msg'; }
    setTimeout(function () { if (sub) sub.focus(); }, 40);
  }
}

function uniqueSectionsFromStudents(classId) {
  const studs = getStudents(classId) || [];
  const set = {};
  studs.forEach(s => {
    const sec = (s.section || '').trim();
    if (sec) set[sec] = true;
  });
  return Object.keys(set).sort();
}
function loadStreamSectionForClass(classId) {
  try {
    let v = sessionStorage.getItem('prism_teacher_stream_section_' + classId);
    if (v == null || v === '') {
      v = sessionStorage.getItem('prism_teacher_target_section_' + classId);
      if (v != null && v !== '') sessionStorage.setItem('prism_teacher_stream_section_' + classId, v);
    }
    const secs = uniqueSectionsFromStudents(classId);
    if (v == null || v === '' || v === '__all__') {
      activeStreamSection = '__all__';
      return;
    }
    if (secs.indexOf(v) >= 0) {
      activeStreamSection = v;
      return;
    }
  } catch (e) { /* ignore */ }
  activeStreamSection = '__all__';
}
function itemMatchesStreamSectionFilter(item) {
  const t = (item && item.target_section != null) ? String(item.target_section).trim() : '';
  if (activeStreamSection === '__all__') return true;
  if (!t) return true;
  return t === activeStreamSection;
}
function getStreamTargetSectionForApi() {
  if (activeStreamSection === '__all__') return null;
  return activeStreamSection;
}
function renderTeacherSectionPills() {
  const wrap = document.getElementById('teacher-section-pills-wrap');
  if (!wrap) return;
  const cls = CLASSES.find(c => c.id === activeClassId);
  if (!cls) { wrap.style.display = 'none'; wrap.innerHTML = ''; return; }
  let sections = uniqueSectionsFromStudents(activeClassId);
  if (activeStreamSection !== '__all__' && sections.indexOf(activeStreamSection) < 0) {
    sections = [...sections, activeStreamSection].sort();
  }
  wrap.style.display = 'block';
  let html = '<div style="font-size:.72rem;font-weight:700;color:#9ca3af;text-transform:uppercase;letter-spacing:.06em;margin-bottom:.45rem;">Announcements — filter by section</div>'
    + '<div class="section-pills">';
  html += '<button type="button" class="section-pill' + (activeStreamSection === '__all__' ? ' active' : '') + '" data-sec="__all__">All Sections</button>';
  sections.forEach(sec => {
    const esc = String(sec).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
    html += '<button type="button" class="section-pill' + (activeStreamSection === sec ? ' active' : '') + '" data-sec="' + esc + '">' + esc + '</button>';
  });
  html += '</div><p style="font-size:.74rem;color:#6b7280;margin:.5rem 0 0;line-height:1.45;">Applies to <strong>announcements</strong> only. Materials and assignments use the <a href="teacher-class.html?class=' + encodeURIComponent(activeClassId) + '" style="color:#059669;font-weight:700;">subject workspace</a>.</p>';
  wrap.innerHTML = html;
  wrap.querySelectorAll('.section-pill').forEach(btn => {
    btn.onclick = function() {
      activeStreamSection = btn.getAttribute('data-sec') || '__all__';
      try { sessionStorage.setItem('prism_teacher_stream_section_' + activeClassId, activeStreamSection); } catch (e) {}
      renderTeacherSectionPills();
      renderStream();
    };
  });
}

function renderStats() {
  if (!document.getElementById('stat-classes')) return;
  const totalStudents = CLASSES.reduce((a,cls)=>a+(parseInt(cls.student_count,10)||getStudents(cls.id).length),0);
  document.getElementById('stat-classes').textContent    = CLASSES.length;
  document.getElementById('stat-students').textContent   = totalStudents;
  document.getElementById('stat-quizzes').textContent    = getQuizzes().filter(q=>q.teacherId===TEACHER_ID).length;
  const mats=getMaterials(); let mc=0; Object.values(mats).forEach(a=>mc+=a.length);
  document.getElementById('stat-materials').textContent  = mc;
  const asgns=getAssignments(); let ac=0; Object.values(asgns).forEach(a=>ac+=a.length);
  document.getElementById('stat-assignments').textContent= ac;
}

function renderAll() {
  const cls = CLASSES.find(c=>c.id===activeClassId);
  if (!cls) return;
  renderStream();
  const scopeEl = document.getElementById('teacher-class-scope-banner');
  if (scopeEl) {
    const subj = typeof prismTeacherClassLabel === 'function' ? prismTeacherClassLabel(cls) : (cls.subject || 'This class');
    const safe = String(subj).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
    scopeEl.style.display = 'block';
    scopeEl.innerHTML = '<strong style="font-family:DM Sans,sans-serif;font-size:.92rem;">Announcements for: ' + safe + '</strong>'
      + '<span style="display:block;margin-top:.4rem;opacity:.95;font-weight:500;">Students in this class see these posts in their feed. Switch class above or use the sidebar to change subject.</span>';
  }
  loadStreamSectionForClass(activeClassId);
  renderTeacherSectionPills();
  const ow = document.getElementById('teacher-open-workspace');
  if (ow) {
    ow.style.display = 'inline-flex';
    ow.href = 'teacher-class.html?class=' + encodeURIComponent(activeClassId);
  }
}

/* ═══════════════════════════ CREATE / DELETE CLASS ═══════════════════════════ */
function openCreateClass() {
  const panel = document.getElementById('create-subject-panel');
  if (panel && !panel.classList.contains('open')) toggleCreateSubject();
}
function closeCreateClass() {
  const panel = document.getElementById('create-subject-panel');
  if (panel && panel.classList.contains('open')) toggleCreateSubject();
}

async function handleCreateClass() {
    const subject = document.getElementById('cc-subject').value.trim();
  const course = (document.getElementById('cc-code').value || '').trim();
  const msgEl = document.getElementById('cc-msg');
  if (!subject) { msgEl.textContent='Subject name is required.'; msgEl.className='form-msg err'; return; }
  var createBtn = document.querySelector('#create-subject-panel .m-btn.primary');
  if (typeof prismSetBusy === 'function') prismSetBusy(createBtn, true, 'Creating…');
  try {
    const colorIdx = CLASSES.length % CLASS_COLORS.length;
    const data = await PrismClasses.create(subject, CLASS_COLORS[colorIdx], course);
    const code = (data.code || '').toUpperCase();
    // Sync join code to localStorage
    const idx = getCodeIndex();
    if (code) idx[code] = { classId:data.id, teacherId:TEACHER_ID, subject: data.subject || subject };
    saveCodeIndex(idx);
    CLASSES.push({
      id: data.id,
      subject: data.subject || subject,
      code: code,
      course_code: data.course_code || course,
      color: data.color || CLASS_COLORS[colorIdx],
      teacher_id: TEACHER_ID,
    });
    await refreshClassData(data.id);
    persistTeacherClassesLocal();
    activeClassId = data.id;
    msgEl.textContent = 'Class created. Students join with ' + code + '.';
    msgEl.className = 'form-msg ok';
    renderClassGrid();
    if (typeof initSidebar === 'function') initSidebar('home');
    setTimeout(() => {
      closeCreateClass();
      msgEl.textContent = '';
      msgEl.className = 'form-msg';
    }, 2800);
  } catch(e) {
    msgEl.textContent = e.message || 'Failed to create class.';
    msgEl.className = 'form-msg err';
  } finally {
    if (typeof prismSetBusy === 'function') prismSetBusy(createBtn, false);
  }
}

async function deleteCurrentClass(btn) {
  const cls = CLASSES.find(c=>c.id===activeClassId);
  if (!cls) return;
  if (!confirm(`Delete "${cls.subject}"? All posts, quizzes, and records for this class will be removed.`)) return;
  if (typeof prismSetBusy === 'function') prismSetBusy(btn, true, 'Deleting…');
  try {
    await PrismClasses.delete(activeClassId);
    // Clean up localStorage join code
    const idx = getCodeIndex();
    delete idx[cls.code];
    saveCodeIndex(idx);
    activeClassId = null;
    await loadClasses();
    renderStats();
  } catch(e) { alert(e.message || 'Failed to delete class.'); }
  finally { if (typeof prismSetBusy === 'function') prismSetBusy(btn, false); }
}

/* ═══════════════════════════ STREAM ═══════════════════════════ */
async function postStream() {
  const text = document.getElementById('stream-text').value.trim();
  if (!text) return;
  var postBtn = document.querySelector('button[onclick="postStream()"]');
  if (typeof prismSetBusy === 'function') prismSetBusy(postBtn, true, 'Posting…');
  try {
    await PrismPosts.add({
      class_id: activeClassId, teacherId: TEACHER_ID,
      type: 'announcement',
      body: text,
      attachment: null,
      author: sessionStorage.getItem('prism_user_name')||'Teacher',
      target_section: getStreamTargetSectionForApi(),
    });
    document.getElementById('stream-text').value='';
    await refreshClassData(activeClassId);
    renderStream();
  } catch(e) { alert(e.message||'Failed to post.'); }
  finally { if (typeof prismSetBusy === 'function') prismSetBusy(postBtn, false); }
}

function resolveStreamMaterial(p) {
  if (p.type !== 'material') return null;
  const items = getMaterials()[activeClassId] || [];
  const tm = p.body && p.body.match(/New material: "([^"]+)"/);
  if (tm) {
    const found = items.find(it => it.title === tm[1]);
    if (found) return found;
  }
  const att = p.attachment || '';
  return items.find(it => it.url === att || it.file_name === att || (it.file_path && it.file_path === att)) || null;
}

function streamMaterialActionsHtml(p) {
  if (p.type !== 'material') return '';
  const att = (p.attachment || '').trim();
  const mat = resolveStreamMaterial(p);
  const btn = 'display:inline-flex;align-items:center;gap:.35rem;padding:.45rem .95rem;border-radius:10px;font-size:.82rem;font-weight:700;font-family:\'DM Sans\',sans-serif;text-decoration:none;cursor:pointer;border:none;';
  if (mat && mat.file_path) return streamFileDownload(mat.file_path, mat.file_name || mat.title || 'file', btn);
  if (mat && mat.file_data) {
    return `<div style="margin-top:.75rem;"><button type="button" onclick="downloadMaterial('${mat.id}')" style="${btn}background:linear-gradient(135deg,#10b981,#059669);color:#fff;">Download</button></div>`;
  }
  if (mat && mat.url && (mat.url.startsWith('http') || mat.url.startsWith('/'))) {
    if (mat.type === 'file') return streamFileDownload(mat.url, mat.file_name || mat.title || 'file', btn);
    return `<div style="margin-top:.75rem;"><a href="${mat.url}" target="_blank" rel="noopener" style="${btn}background:linear-gradient(135deg,#6366f1,#4f46e5);color:#fff;">Open</a></div>`;
  }
  if (att.startsWith('http') || att.startsWith('/')) return streamFileDownload(att, 'file', btn);
  return '';
}

function postsNewestFirst(arr) {
  return [...arr].sort((a, b) => {
    const ta = new Date(a.created_at || a.date || 0).getTime();
    const tb = new Date(b.created_at || b.date || 0).getTime();
    return tb - ta;
  });
}

function renderStream() {
  const posts = postsNewestFirst(getPosts().filter(p=>(p.class_id===activeClassId||p.classId===activeClassId) && itemMatchesStreamSectionFilter(p)));
  const feed  = document.getElementById('stream-feed');
  if (!feed) return;
  if (!posts.length) { feed.innerHTML='<div style="text-align:center;padding:2.5rem;color:#9ca3af;font-size:.95rem;">No posts yet. Be the first to post!</div>'; return; }
  feed.innerHTML='';
  posts.forEach(p=>{
    const dl=new Date(p.created_at||p.date).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
    const div=document.createElement('div'); div.className='stream-post';
    const qid = p.quiz_id || p.quizId || '';
    const quizRow = (p.type === 'quiz' && qid)
      ? `<div style="margin-top:.75rem;"><a href="quizmaker.html" style="display:inline-flex;align-items:center;gap:.35rem;padding:.45rem .95rem;background:linear-gradient(135deg,#10b981,#059669);color:#fff;text-decoration:none;border-radius:10px;font-size:.82rem;font-weight:700;font-family:'DM Sans',sans-serif;"> Open in Quiz Maker</a></div>`
      : '';
    const matRow = streamMaterialActionsHtml(p);
    const attachLine = (p.attachment && p.type !== 'announcement') ? `<div class="post-attach"> ${prismEscHtml(p.attachment)}</div>` : '';
    div.innerHTML=`
      <div class="post-header">
        <div class="post-avatar">${prismEscHtml((p.author||'T').charAt(0))}</div>
        <div class="post-meta"><div class="post-author">${prismEscHtml(p.author||'Teacher')}</div><div class="post-date">${dl}</div></div>
        <span class="post-badge ${prismEscHtml(p.type)}">${prismEscHtml(p.type)}</span>
        <button class="post-del" onclick="deletePost('${p.id}')">Remove</button>
      </div>
      <div class="post-body">${typeof prismLinkifyHtml==='function'?prismLinkifyHtml(p.body||''):prismEscHtml(p.body||'')}</div>
      ${attachLine}
      ${matRow}
      ${quizRow}`;
    feed.appendChild(div);
  });
}

async function deletePost(id) {
  try {
    await PrismPosts.delete(id);
    await refreshClassData(activeClassId);
    renderStream();
  } catch(e) { alert(e.message||'Failed to delete post.'); }
}

function streamAttr(value) {
  return String(value || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function streamFileDownload(url, name, btn) {
  const src = String(url || '');
  const file = String(name || 'file');
  const same = src.indexOf('data:') === 0 || src.charAt(0) === '/' || src.indexOf(location.origin) === 0;
  if (same && typeof prismDownloadNamed === 'function') {
    return `<div style="margin-top:.75rem;"><button type="button" data-src="${streamAttr(src)}" data-name="${streamAttr(file)}" onclick="prismDownloadNamed(this.dataset.src, this.dataset.name)" style="${btn}background:linear-gradient(135deg,#10b981,#059669);color:#fff;">Download</button></div>`;
  }
  return `<div style="margin-top:.75rem;"><a href="${streamAttr(src)}" target="_blank" rel="noopener" style="${btn}background:linear-gradient(135deg,#10b981,#059669);color:#fff;">Download</a></div>`;
}

/** Save a material file. Same-origin and stored files download; an outside link opens in a new tab. */
function downloadMaterial(id) {
  const items = getMaterials()[activeClassId] || [];
  const it = items.find(x => x.id === id);
  if (!it) return;
  const src = it.file_path || it.file_data || '';
  const name = it.file_name || it.title || 'file';
  if (!src) return;
  if (typeof prismDownloadNamed === 'function') {
    prismDownloadNamed(src, name);
    return;
  }
  const a = document.createElement('a');
  a.href = src;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
