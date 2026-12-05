/** Page script for teacher-class.html — keep HTML in the .html file. */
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
    closed: q.closed,
    reopen_json: q.reopen_json || null,
  };
}
/** Merge API quizzes into localStorage; keep unpublished local-only drafts; drop published rows deleted on server. */
async function syncTeacherQuizzesFromApiForClass(classId) {
  if (!classId || !TEACHER_ID) return;
  try {
    const list = await PrismQuizzes.get(classId, { brief: true });
    const apiIds = new Set((list || []).map(r => String(r.id)));
    const all = getQuizzes();
    const prev = {};
    all.forEach(function (q) { prev[String(q.id)] = q; });
    const mapped = (list || []).map(q => {
      const row = mapApiQuizRowToLocalTeacher(q, classId);
      const old = prev[String(row.id)];
      if (!(row.questions || []).length && old && (old.questions || []).length) row.questions = old.questions;
      return row;
    });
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
function seedClassCaches(classId) {
  try {
    var mats = JSON.parse(localStorage.getItem('prism_teacher_materials') || '{}');
    if (Array.isArray(mats[classId])) _materialsCache[classId] = mats[classId].map(slimStoredMaterial);
    var asgn = JSON.parse(localStorage.getItem('prism_teacher_assignments') || '{}');
    if (Array.isArray(asgn[classId])) _assignmentsCache[classId] = asgn[classId];
    var posts = JSON.parse(localStorage.getItem('prism_teacher_posts') || '[]');
    var mine = posts.filter(function (p) {
      return String(p.class_id || p.classId) === String(classId);
    });
    _postsCache = mine;
  } catch (e) {}
}
function storeClassWork(classId, mats, asgns) {
  _materialsCache[classId] = (mats || []).map(slimStoredMaterial);
  _assignmentsCache[classId] = asgns || [];
    try {
      const allA = JSON.parse(localStorage.getItem('prism_teacher_assignments') || '{}');
    allA[classId] = _assignmentsCache[classId];
      localStorage.setItem('prism_teacher_assignments', JSON.stringify(allA));
      const allM = JSON.parse(localStorage.getItem('prism_teacher_materials') || '{}');
    allM[classId] = _materialsCache[classId];
      localStorage.setItem('prism_teacher_materials', JSON.stringify(allM));
    } catch (e) { /* ignore */ }
}

var __classDataToken = 0;

async function refreshClassData(classId) {
  var token = ++__classDataToken;
  const workReady = Promise.all([
    PrismMaterials.get(classId),
    PrismAssignments.get(classId),
  ]).then(function (pair) {
    if (token !== __classDataToken) return;
    storeClassWork(classId, pair[0], pair[1]);
    if (String(activeClassId) === String(classId) && typeof renderClasswork === 'function') renderClasswork();
  }).catch(function (e) { console.error('refreshClassData classwork:', e); });
  const restReady = Promise.all([
    PrismPosts.get(classId),
    PrismClasses.getStudents(classId),
  ]).then(function (pair) {
    if (token !== __classDataToken) return;
    var posts = pair[0] || [];
    var students = pair[1] || [];
    if (String(activeClassId) === String(classId)) {
      _postsCache = posts.map(function (p) {
        var copy = Object.assign({}, p);
        copy.classId = p.class_id || p.classId;
        copy.quizId = p.quiz_id || p.quizId;
        copy.teacherId = p.teacher_id || p.teacherId;
        copy.date = p.created_at || p.date || new Date().toISOString();
        return copy;
      });
    }
    try {
      const allPosts = JSON.parse(localStorage.getItem('prism_teacher_posts') || '[]');
      const others = allPosts.filter(function (p) { return String(p.class_id) !== String(classId) && String(p.classId) !== String(classId); });
      const merged = posts.map(function (p) {
        const copy = Object.assign({}, p);
        copy.classId = p.class_id || p.classId;
        copy.quizId = p.quiz_id || p.quizId;
        copy.teacherId = p.teacher_id || p.teacherId;
        copy.date = p.created_at || p.date || new Date().toISOString();
        return copy;
      });
      localStorage.setItem('prism_teacher_posts', JSON.stringify(others.concat(merged)));
    } catch (e) { /* ignore */ }
    localStorage.setItem('prism_students_' + classId, JSON.stringify(
      students.map(function (s) { return typeof prismMapStudentRow === 'function' ? prismMapStudentRow(s) : { id: s.id, name: s.name, section: s.section || '', avatar: s.avatar || '' }; })
    ));
  }).catch(function (e) { console.error('refreshClassData:', e); });
  await Promise.all([workReady, restReady]);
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
var activeClassId  = null;
var activeView = 'attendance';
/** Workspace (materials & assignments): __all__ = whole class; else section label */
let activeWorkspaceSection = '__all__';
/** __all__ = list every assignment; else one assignment id (teacher assignments tab) */
let teacherAssignmentViewFilter = '__all__';
/** __all__ = list every material; else one material id (teacher materials tab) */
let teacherMaterialViewFilter = '__all__';
let activeSub      = 'classwork';

/* ═══════════════════════════ INIT ═══════════════════════════ */
window.addEventListener('DOMContentLoaded', async () => {
  const user = await prismAuthGuard(['teacher']);
  if (!user) return;
  TEACHER_ID = user.id;
  if (typeof initSidebar === 'function') initSidebar('home');
  try {
    const cached = JSON.parse(localStorage.getItem('prism_classes_' + TEACHER_ID) || '[]');
    if (cached.length) CLASSES = cached;
  } catch (e) {}
  await initTeacherClassPage();
});

function classById(classId) {
  var id = String(classId || '');
  if (!id) return null;
  var cls = CLASSES.find(function (c) { return String(c.id) === id; });
  if (cls) return cls;
  if (!TEACHER_ID) return null;
  try {
    var cached = JSON.parse(localStorage.getItem('prism_classes_' + TEACHER_ID) || '[]');
    cls = cached.filter(function (c) { return String(c.id) === id; })[0] || null;
    if (cls) CLASSES.push(cls);
  } catch (e) { cls = null; }
  return cls;
}

function switchTeacherClass(classId, fromPop, colorHint) {
  classId = String(classId || '');
  if (!classId) return;
  if (String(activeClassId) === classId) {
    if (typeof markSidebarClassActive === 'function') markSidebarClassActive(classId);
    applyClassAccent(classById(classId) || { color: colorHint });
    return;
  }
  if (activeSub === 'records' && typeof flushSave === 'function') flushSave();
  activeClassId = classId;
  try { sessionStorage.setItem('prism_teacher_active_class_id', classId); } catch (e) {}
  if (!fromPop) {
    try {
      history.pushState({ prismTeacherClass: classId }, '', 'teacher-class.html?class=' + encodeURIComponent(classId));
    } catch (e2) { /* the class still changes */ }
  }
  workspaceBrowseSection = null;
  recordsBrowseSection = null;
  sheetStudentId = '';
  if (typeof closeGradesForFilter === 'function') closeGradesForFilter();
  seedClassCaches(classId);
  var cls = classById(classId) || { id: classId, subject: 'Class', color: '#7c3aed', code: '' };
  var hint = String(colorHint || '').trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(hint)) cls.color = hint;
  var frame = document.getElementById('class-quiz-frame');
  if (frame) {
    frame.dataset.src = '';
    frame.dataset.quizSync = '';
  }
  paintTeacherClassShell(cls);
  if (typeof markSidebarClassActive === 'function') markSidebarClassActive(classId);
  refreshClassData(classId).then(function () {
    if (String(activeClassId) !== classId) return;
    renderWorkspacePage();
    if (activeSub === 'records') renderRecordsBrowse();
    if (activeSub === 'grades' && typeof QG_renderBrowse === 'function') QG_renderBrowse();
  });
}

window.addEventListener('popstate', function () {
  if (typeof switchTeacherClass !== 'function') return;
  var id = '';
  try { id = new URLSearchParams(window.location.search).get('class') || ''; } catch (e) { id = ''; }
  if (!id || String(id) === String(activeClassId)) return;
  switchTeacherClass(id, true);
});

function classAccentColor(raw) {
  const value = String(raw || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(value)) return value;
  if (/^#[0-9a-fA-F]{3}$/.test(value)) return '#' + value[1] + value[1] + value[2] + value[2] + value[3] + value[3];
  return '#7c3aed';
}

function mixHex(hex, toward, amount) {
  var from = parseInt(hex.slice(1), 16);
  var to = parseInt(toward.slice(1), 16);
  function channel(shift) {
    var a = (from >> shift) & 255;
    var b = (to >> shift) & 255;
    return Math.round(a + (b - a) * amount);
  }
  function byte(n) { var s = n.toString(16); return s.length < 2 ? '0' + s : s; }
  return '#' + byte(channel(16)) + byte(channel(8)) + byte(channel(0));
}

function applyClassAccent(cls) {
  const color = classAccentColor(cls && cls.color);
  const gem = document.getElementById('tc-class-gem');
  if (gem) gem.style.background = color;
  const root = document.documentElement;
  root.style.setProperty('--t', color);
  root.style.setProperty('--t-dark', mixHex(color, '#000000', 0.28));
  root.style.setProperty('--t-light', mixHex(color, '#ffffff', 0.84));
  root.style.setProperty('--t-soft', mixHex(color, '#ffffff', 0.93));
  root.style.setProperty('--t-mid', mixHex(color, '#ffffff', 0.42));
  root.style.setProperty('--t-deep', mixHex(color, '#000000', 0.62));
  root.dataset.classAccent = color;
  var frame = document.getElementById('class-quiz-frame');
  if (!frame || !frame.contentWindow) return;
  try {
    frame.contentWindow.postMessage({ type: 'prism-class-color', classId: String(activeClassId || ''), color: color }, location.origin);
  } catch (e) { /* the quiz page applies its own color when it loads */ }
}

function revealTeacherClass() {
  var pageWait = document.getElementById('tc-page-wait');
  if (pageWait) pageWait.remove();
  var content = document.getElementById('class-content');
  if (content) content.hidden = false;
}

function paintTeacherClassShell(cls) {
  if (!cls) return;
  applyClassAccent(cls);
  const titleEl = document.getElementById('tc-subject-title');
  if (titleEl) {
    titleEl.textContent = typeof prismTeacherClassLabel === 'function' ? prismTeacherClassLabel(cls) : (cls.subject || '');
  }
  var courseEl = document.getElementById('tc-course-text');
  if (courseEl) courseEl.textContent = cls.course_code || '';
  var editBtn = document.getElementById('tc-edit-subject');
  if (editBtn) {
    editBtn.onclick = function () {
      if (typeof prismOpenSubjectEditor !== 'function') return;
      prismOpenSubjectEditor(cls, function (next) {
        var previous = cls.code;
        Object.assign(cls, next);
        var row = CLASSES.filter(function (item) { return String(item.id) === String(cls.id); })[0];
        if (row) Object.assign(row, next);
        if (previous && previous !== cls.code) {
          try {
            var idx = getCodeIndex();
            delete idx[previous];
            if (cls.code) idx[cls.code] = { classId: cls.id, teacherId: TEACHER_ID, subject: cls.subject };
            saveCodeIndex(idx);
          } catch (e) { /* the saved class still updates */ }
        }
        persistTeacherClassesLocal();
        paintTeacherClassShell(cls);
        if (typeof initSidebar === 'function') initSidebar('home');
      });
    };
  }
  revealTeacherClass();
  ensureWorkspacePanel();
  loadWorkspaceSectionForClass(activeClassId);
  loadTeacherAssignmentViewFilter();
  loadTeacherMaterialViewFilter();
  renderWorkspacePage();
  bindMatDropZone();
  bindAsgnDropZone();
  var linkList = document.getElementById('mat-link-list');
  if (linkList && !linkList.querySelector('.mat-link-input')) linkList.innerHTML = matLinkRowHtml();
}

async function initTeacherClassPage() {
  const params = new URLSearchParams(window.location.search);
  const urlClass = params.get('class');
  if (!urlClass) {
    window.location.replace('teacher.html');
    return;
  }
  activeClassId = urlClass;
  try { sessionStorage.setItem('prism_teacher_active_class_id', activeClassId); } catch (e) {}
  compactStoredMaterials();
  seedClassCaches(urlClass);
  const cachedCls = classById(urlClass);
  paintTeacherClassShell(cachedCls || { id: urlClass, subject: 'Class', color: '#7c3aed', code: '' });
  const contentReady = refreshClassData(urlClass).then(function () {
    if (String(activeClassId) !== String(urlClass)) return;
    renderWorkspacePage();
  });
  try {
    CLASSES = await PrismClasses.getMyClasses();
    const idx = {};
    CLASSES.forEach(cls => { if (cls.code) idx[cls.code] = { classId: cls.id, teacherId: cls.teacher_id || TEACHER_ID, subject: cls.subject }; });
    saveCodeIndex(idx);
    persistTeacherClassesLocal();
  } catch (e) {
    console.error('initTeacherClassPage:', e);
    if (!CLASSES.length) CLASSES = [];
  }
  const openId = String(activeClassId || urlClass);
  const cls = classById(openId) || (openId === String(urlClass) ? cachedCls : null);
  if (!cls) {
    if (openId === String(urlClass)) window.location.replace('teacher.html');
    return;
  }
  paintTeacherClassShell(cls);
  if (typeof initSidebar === 'function') initSidebar('home');
  if (typeof markSidebarClassActive === 'function') markSidebarClassActive(activeClassId);
  await contentReady;
  if (String(activeClassId) !== String(urlClass)) return;
  renderWorkspacePage();
  var openTab = params.get('tab');
  if (openTab === 'materials' || openTab === 'assignments') openTab = 'classwork';
  if (openTab) {
    var tabBtn = document.querySelector('#class-content > .sub-tabs > .sub-tab[data-sub="' + openTab + '"]');
    if (tabBtn) switchSub(openTab, tabBtn);
    if (openTab === 'grades' && params.get('item') && typeof QG_focusNotice === 'function') {
      QG_focusNotice(params.get('item'), params.get('student') || '');
    }
  }
}

/** Saved from the markup in teacher-class.html so a cleared panel can be rebuilt from one source. */
var classContentSnapshot = '';

function ensureWorkspacePanel() {
  var wrap = document.getElementById('class-content');
  if (!wrap) return;
  if (document.getElementById('classwork-list')) {
    if (!classContentSnapshot) classContentSnapshot = wrap.innerHTML;
    return;
  }
  if (!classContentSnapshot) return;
  wrap.innerHTML = classContentSnapshot;
  activeSub = 'classwork';
  wrap.querySelectorAll('.sub-panel').forEach(function (p) { p.classList.remove('active'); });
  wrap.querySelectorAll(':scope > .sub-tabs > .sub-tab').forEach(function (t) { t.classList.remove('active'); });
  var subMat = document.getElementById('sub-classwork');
  if (subMat) subMat.classList.add('active');
  var matTab = wrap.querySelector('.sub-tab[data-sub="classwork"]');
  if (matTab) matTab.classList.add('active');
  bindMatDropZone();
  resetMatComposer();
  bindAsgnDropZone();
}

function prismFormalName(raw) {
  var name = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!name) return 'Student';
  if (name.indexOf(',') !== -1) return name;
  var parts = name.split(' ');
  if (parts.length < 2) return name;
  var last = parts.pop();
  return last + ', ' + parts.join(' ');
}
function prismFormalCompare(a, b) {
  var an = prismFormalName(a && (a.name || a.student_name));
  var bn = prismFormalName(b && (b.name || b.student_name));
  var by = an.localeCompare(bn, undefined, { sensitivity: 'base' });
  if (by) return by;
  return String((a && (a.id || a.student_id)) || '').localeCompare(String((b && (b.id || b.student_id)) || ''));
}
function classHasEnrolledStudents() {
  return (getStudents(activeClassId) || []).length > 0;
}
function studentsInSection(sec) {
  return (getStudents(activeClassId) || []).filter(function (s) {
    return String(s.section || '').trim() === String(sec || '');
  }).slice().sort(prismFormalCompare);
}
function classSectionsForBrowse() {
  var sections = uniqueSectionsFromStudents(activeClassId);
  var students = getStudents(activeClassId) || [];
  var hasBlank = students.some(function (s) { return !String(s.section || '').trim(); });
  if (hasBlank) sections = sections.concat(['']);
  return sections;
}
function paintSectionCards(host, onPick, emptyText) {
  if (!host) return;
  host.innerHTML = '';
  var cls = classById(activeClassId);
  var color = classAccentColor(cls && cls.color);
  var sections = classSectionsForBrowse();
  if (!sections.length) {
    host.innerHTML = '<div class="gc-empty">' + (emptyText || 'No students in this class yet.') + '</div>';
    return;
  }
  var grid = document.createElement('div');
  grid.className = 'gc-grid';
  sections.forEach(function (sec) {
    var people = studentsInSection(sec);
    var card = document.createElement('div');
    card.className = 'gc-card gc-card-edit';
    card.innerHTML = '<div class="gc-card-top"><div class="gc-card-title"></div></div><div class="gc-card-body"><div class="gc-meta"></div></div>';
    var top = card.querySelector('.gc-card-top');
    top.style.background = typeof prismPatternFill === 'function' ? prismPatternFill(color, String(activeClassId || '') + ':' + sec) : color;
    card.querySelector('.gc-card-title').textContent = sec || 'No section';
    card.querySelector('.gc-meta').textContent = people.length + (people.length === 1 ? ' student' : ' students');
    if (typeof prismBannerMount === 'function') {
      var scope = typeof prismAdoptLocalSectionBanner === 'function'
        ? prismAdoptLocalSectionBanner(sec)
        : ('section-' + encodeURIComponent(sec || '_'));
      prismBannerMount(top, scope, {});
      var custom = top.querySelector('.banner-custom');
      if (custom) card.appendChild(custom);
    }
    card.addEventListener('click', function () { onPick(sec); });
    grid.appendChild(card);
  });
  host.appendChild(grid);
}
function browseBackButton(label, onclick) {
  var back = document.createElement('button');
  back.type = 'button';
  back.className = 'browse-back';
  back.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg><span></span>';
  back.querySelector('span').textContent = label;
  back.onclick = onclick;
  return back;
}
var recordsBrowseSection = null;
function renderRecordsBrowse() {
  var browse = document.getElementById('records-browse');
  var sheet = document.getElementById('records-sheet');
  if (!browse) return;
  if (sheetStudentId && recordsBrowseSection != null) {
    browse.hidden = true;
    if (sheet) sheet.hidden = false;
    if (typeof renderActiveSheet === 'function') renderActiveSheet();
    return;
  }
  if (sheet) sheet.hidden = true;
  browse.hidden = false;
  if (recordsBrowseSection == null) {
    paintSectionCards(browse, function (sec) {
      syncOpenSection(sec);
      renderRecordsBrowse();
    });
    return;
  }
  var people = studentsInSection(recordsBrowseSection);
  browse.innerHTML = '';
  browse.appendChild(browseBackButton('Sections', function () {
    clearOpenSection();
    renderRecordsBrowse();
  }));
  var title = document.createElement('h2');
  title.className = 'browse-title';
  title.textContent = recordsBrowseSection || 'No section';
  browse.appendChild(title);
  if (!people.length) {
    var empty = document.createElement('div');
    empty.className = 'gc-empty';
    empty.textContent = 'No students in this section.';
    browse.appendChild(empty);
    return;
  }
  people.forEach(function (s) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'people-row roster-name';
    btn.appendChild(personAvatarNode(s));
    var main = document.createElement('div');
    main.className = 'people-main';
    var name = document.createElement('div');
    name.className = 'people-name';
    name.textContent = prismFormalName(s.name);
    main.appendChild(name);
    btn.appendChild(main);
    btn.onclick = function () {
      sheetStudentId = s.id;
      renderRecordsBrowse();
    };
    browse.appendChild(btn);
  });
  fillRecordAvatars(browse, recordsBrowseSection);
}
var recordAvatarCache = {};
var recordAvatarState = {};
function personAvatarNode(person) {
  var cached = recordAvatarCache[String(person && person.id)] || null;
  var view = person || {};
  if (cached && typeof cached === 'object') {
    view = Object.assign({}, person || {}, { has_avatar: cached.has_avatar, avatar: (person && person.avatar) || cached.avatar || '' });
  }
  var photo = typeof prismPersonAvatarSrc === 'function' ? prismPersonAvatarSrc(view) : '';
  if (photo) {
    var img = document.createElement('img');
    img.className = 'people-av';
    img.alt = '';
    img.src = photo;
    img.setAttribute('data-av-fallback', prismFormalName(person && person.name).charAt(0).toUpperCase() || '?');
    return img;
  }
  var mark = document.createElement('span');
  mark.className = 'people-av';
  mark.textContent = prismFormalName(person && person.name).charAt(0).toUpperCase() || '?';
  return mark;
}
function fillRecordAvatars(browse, section) {
  var classId = String(activeClassId || '');
  if (!classId || recordAvatarState[classId] === 'done') return;
  if (typeof PrismClasses === 'undefined' || !PrismClasses.getStudents) return;
  var stamp = classId + '|' + String(section);
  browse.dataset.avatarStamp = stamp;
  if (recordAvatarState[classId]) return;
  recordAvatarState[classId] = 'loading';
  PrismClasses.getStudents(classId).then(function (rows) {
    var mapped = (rows || []).map(function (student) {
      return typeof prismMapStudentRow === 'function' ? prismMapStudentRow(student) : student;
    });
    mapped.forEach(function (student) {
      if (student && student.id) recordAvatarCache[String(student.id)] = student;
    });
    try { localStorage.setItem('prism_students_' + classId, JSON.stringify(mapped)); } catch (e) {}
    recordAvatarState[classId] = 'done';
    if (!browse.isConnected || browse.dataset.avatarStamp !== stamp) return;
    if (String(recordsBrowseSection) !== String(section) || String(activeClassId) !== classId) return;
    renderRecordsBrowse();
  }).catch(function () {
    recordAvatarState[classId] = '';
  });
}
function backToRecordStudents() {
  if (typeof flushSave === 'function') flushSave();
  sheetStudentId = '';
  renderRecordsBrowse();
}
function closeRecordsForFilter() {
  if (typeof flushSave === 'function') flushSave();
  recordsBrowseSection = null;
  sheetStudentId = '';
  if (activeSub === 'records') renderRecordsBrowse();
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
function loadWorkspaceSectionForClass(classId) {
  try {
    let v = sessionStorage.getItem('prism_teacher_workspace_section_' + classId);
    if (v == null || v === '') {
      v = sessionStorage.getItem('prism_teacher_target_section_' + classId);
      if (v != null && v !== '') {
        sessionStorage.setItem('prism_teacher_workspace_section_' + classId, v);
      }
    }
    const secs = uniqueSectionsFromStudents(classId);
    if (v == null || v === '' || v === '__all__') {
      activeWorkspaceSection = '__all__';
      return;
    }
    if (secs.indexOf(v) >= 0) {
      activeWorkspaceSection = v;
      return;
    }
  } catch (e) { /* ignore */ }
  activeWorkspaceSection = '__all__';
}
function itemMatchesWorkspaceSectionFilter(item) {
  const t = (item && item.target_section != null) ? String(item.target_section).trim() : '';
  if (activeWorkspaceSection === '__all__') return true;
  if (!t) return true;
  return t === activeWorkspaceSection;
}
function getWorkspaceTargetSectionForApi() {
  if (activeWorkspaceSection === '__all__') return null;
  return activeWorkspaceSection;
}
var workspaceBrowseSection = null;
function usesSectionCards(name) {
  return name === 'announcements' || name === 'classwork' || name === 'quizzes' || name === 'people';
}
function syncOpenSection(sec) {
  var changed = workspaceBrowseSection == null || String(workspaceBrowseSection) !== String(sec);
  workspaceBrowseSection = sec;
  recordsBrowseSection = sec;
  if (changed) sheetStudentId = '';
  if (typeof QG_section !== 'undefined') {
    if (changed) QG_type = '';
    QG_section = sec;
  }
  activeWorkspaceSection = sec;
  try { sessionStorage.setItem('prism_teacher_workspace_section_' + activeClassId, sec || '__all__'); } catch (e) {}
}
function clearOpenSection() {
  workspaceBrowseSection = null;
  recordsBrowseSection = null;
  sheetStudentId = '';
  if (typeof QG_section !== 'undefined') {
    QG_section = null;
    QG_type = '';
  }
  activeWorkspaceSection = '__all__';
  try { sessionStorage.setItem('prism_teacher_workspace_section_' + activeClassId, '__all__'); } catch (e) {}
}
function backToSections() {
  clearOpenSection();
  applySectionGate();
}
function openWorkspaceSection(sec) {
  syncOpenSection(sec);
  applySectionGate();
  var sel = document.getElementById('asgn-assign-to');
  if (sel && activeSub === 'classwork') {
    fillAsgnSide();
    if ([].some.call(sel.options, function (opt) { return opt.value === sec; })) sel.value = sec;
  }
}
function applySectionGate() {
  var hasSections = classSectionsForBrowse().length > 0;
  var open = workspaceBrowseSection != null || !hasSections;
  var map = [
    ['announcements', 'ann-sections', 'ann-body'],
    ['classwork', 'classwork-sections', 'classwork-body'],
    ['quizzes', 'quiz-sections', 'quiz-body'],
    ['people', 'people-sections', 'people-body']
  ];
  map.forEach(function (row) {
    var showCards = activeSub === row[0] && !open;
    var showBody = activeSub === row[0] && open;
    var cards = document.getElementById(row[1]);
    var body = document.getElementById(row[2]);
    if (cards) cards.hidden = !showCards;
    if (body) body.hidden = !showBody;
    if (showCards) {
      paintSectionCards(cards, openWorkspaceSection);
    }
    if (body) {
      var back = body.querySelector(':scope > .browse-back');
      if (back) back.hidden = !hasSections;
    }
  });
  if (activeSub === 'classwork' && open) renderClasswork();
  if (activeSub === 'announcements' && open) {
    fillAnnouncementAudience();
    renderSubjectAnnouncements();
  }
  if (activeSub === 'people' && open) renderClassPeople();
  if (activeSub === 'quizzes' && open) ensureClassQuizFrame();
}
function renderWorkspaceSectionPills() {
  var wrap = document.getElementById('teacher-section-pills-wrap');
  if (wrap) {
    wrap.style.display = 'none';
    wrap.innerHTML = '';
  }
}

function fillAsgnSide() {
  var nameEl = document.getElementById('asgn-class-name');
  var sel = document.getElementById('asgn-assign-to');
  var cls = classById(activeClassId);
  if (nameEl) {
    nameEl.textContent = cls && typeof prismTeacherClassLabel === 'function'
      ? prismTeacherClassLabel(cls)
      : ((cls && cls.subject) || 'This class');
  }
  if (!sel) return;
  var keep = sel.value || activeWorkspaceSection || '__all__';
  var sections = uniqueSectionsFromStudents(activeClassId);
  sel.innerHTML = '';
  var all = document.createElement('option');
  all.value = '__all__';
  all.textContent = 'All students';
  sel.appendChild(all);
  sections.forEach(function (sec) {
    var o = document.createElement('option');
    o.value = sec;
    o.textContent = sec;
    sel.appendChild(o);
  });
  sel.value = (keep === '__all__' || sections.indexOf(keep) >= 0) ? keep : '__all__';
}

function syncAsgnReady() {
  var title = document.getElementById('asgn-title');
  var btn = document.getElementById('asgn-assign-btn');
  if (!title || !btn) return;
  btn.classList.toggle('is-ready', !!title.value.trim());
}

function assignmentTargetSection() {
  var sel = document.getElementById('asgn-assign-to');
  if (!sel) return getWorkspaceTargetSectionForApi();
  var v = String(sel.value || '').trim();
  if (!v || v === '__all__') return null;
  return v;
}

function renderWorkspacePage() {
  const cls = classById(activeClassId);
  if (!cls) return;
  applyClassAccent(cls);
  const titleEl = document.getElementById('tc-subject-title');
  if (titleEl) {
    titleEl.textContent = typeof prismTeacherClassLabel === 'function' ? prismTeacherClassLabel(cls) : (cls.subject || '');
  }
  var courseEl = document.getElementById('tc-course-text');
  if (courseEl) courseEl.textContent = cls.course_code || '';
  renderMaterials();
  renderAssignments();
  loadWorkspaceSectionForClass(activeClassId);
  renderWorkspaceSectionPills();
  fillAnnouncementAudience();
  const codeEl = document.getElementById('tc-code-text');
  if (codeEl) codeEl.textContent = cls.code || '\u2014';
  const copyBtn = document.getElementById('tc-copy-btn');
  if (copyBtn) copyBtn.onclick = function () { copyJoinCode(cls.code || '', copyBtn); };
  const newBtn = document.getElementById('tc-new-code-btn');
  if (newBtn) newBtn.onclick = function () { regenJoinCode(cls.id); };
  fillAsgnSide();
  if (activeSub === 'records' && recordsBrowseSection == null && !sheetStudentId) renderRecordsBrowse();
  if (activeSub === 'grades' && typeof QG_renderBrowse === 'function' && (typeof QG_section === 'undefined' || QG_section == null)) QG_renderBrowse();
  applySectionGate();
}

function switchSub(name, btn) {
  if (name === 'materials' || name === 'assignments') name = 'classwork';
  var changed = name !== activeSub;
  if (activeSub === 'records' && name !== 'records' && typeof flushSave === 'function') flushSave();
  activeSub = name;
  document.querySelectorAll('.sub-panel').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('#class-content > .sub-tabs > .sub-tab').forEach(t=>t.classList.remove('active'));
  var panel = document.getElementById('sub-' + name);
  if (panel) panel.classList.add('active');
  var tab = document.querySelector('#class-content > .sub-tabs > .sub-tab[data-sub="' + name + '"]');
  if (tab) tab.classList.add('active');
  var pick = document.getElementById('class-sub-pick');
  if (pick && pick.value !== name) pick.value = name;
  if (changed) clearOpenSection();
  if (name === 'grades' && typeof QG_renderBrowse === 'function') QG_renderBrowse();
  if (name === 'records') renderRecordsBrowse();
  applySectionGate();
}

function prismPeopleOrder(a, b) {
  var byName = String((a && a.name) || '').localeCompare(String((b && b.name) || ''), undefined, { sensitivity: 'base' });
  if (byName) return byName;
  return String((a && a.id) || '').localeCompare(String((b && b.id) || ''));
}

function prismPeoplePhoto(raw) {
  var s = String(raw || '').trim();
  if (!s) return '';
  if (/^data:image\//i.test(s)) return s;
  if (/^https?:\/\//i.test(s)) return s;
  if (s.charAt(0) === '/' || s.indexOf('uploads/') === 0) return s;
  return '';
}

function prismPeopleRow(person, role) {
  var row = document.createElement('div');
  row.className = 'people-row';
  var photo = typeof prismPersonAvatarSrc === 'function' ? prismPersonAvatarSrc(person) : '';
  if (photo) {
    var img = document.createElement('img');
    img.className = 'people-av';
    img.alt = '';
    img.src = photo;
    img.setAttribute('data-av-fallback', String((person && person.name) || '?').trim().charAt(0).toUpperCase() || '?');
    row.appendChild(img);
  } else {
    var mark = document.createElement('span');
    mark.className = 'people-av';
    var name = String((person && person.name) || '?').trim();
    mark.textContent = (name.charAt(0) || '?').toUpperCase();
    row.appendChild(mark);
  }
  var main = document.createElement('div');
  main.className = 'people-main';
  var title = document.createElement('div');
  title.className = 'people-name';
  title.textContent = (person && person.name) || (role === 'teacher' ? 'Teacher' : 'Student');
  main.appendChild(title);
  var meta = document.createElement('div');
  meta.className = 'people-meta';
  meta.textContent = role === 'teacher' ? 'Teacher' : (person && person.section ? person.section : '');
  if (meta.textContent) main.appendChild(meta);
  row.appendChild(main);
  if (person && person.id && typeof prismBindPeoplePeek === 'function') {
    prismBindPeoplePeek(row, {
      id: person.id,
      name: person.name || title.textContent,
      role: role,
      section: person.section || ''
    });
  }
  return row;
}

function renderClassPeople() {
  var host = document.getElementById('people-list');
  if (!host || !activeClassId) return;
  var classId = activeClassId;
  host.innerHTML = '';
  var wait = document.createElement('div');
  wait.className = 'prism-wait prism-wait-only';
  wait.setAttribute('role', 'status');
  wait.setAttribute('aria-label', 'Please wait');
  host.appendChild(wait);
  var task = (typeof PrismClasses !== 'undefined' && PrismClasses.getMembers)
    ? PrismClasses.getMembers(classId)
    : Promise.reject(new Error('missing'));
  task.then(function (data) {
    if (activeSub !== 'people' || String(activeClassId) !== String(classId)) return;
    host.innerHTML = '';
    var teacher = (data && data.teacher) || {};
    if (!teacher.name) {
      try { teacher.name = sessionStorage.getItem('prism_user_name') || 'Teacher'; } catch (e) { teacher.name = 'Teacher'; }
    }
    var teacherBlock = document.createElement('div');
    teacherBlock.className = 'people-block';
    var teacherHead = document.createElement('h2');
    teacherHead.textContent = 'Teacher';
    teacherBlock.appendChild(teacherHead);
    teacherBlock.appendChild(prismPeopleRow(teacher, 'teacher'));
    host.appendChild(teacherBlock);
    var students = ((data && data.students) || []).filter(function (student) {
      return String(student.section || '').trim() === String(workspaceBrowseSection || '');
    }).slice().sort(prismPeopleOrder);
    var studentBlock = document.createElement('div');
    studentBlock.className = 'people-block';
    var studentHead = document.createElement('h2');
    studentHead.textContent = 'Students';
    studentBlock.appendChild(studentHead);
    if (!students.length) {
      var empty = document.createElement('div');
      empty.className = 'gc-empty';
      empty.textContent = workspaceBrowseSection == null ? 'No students in this class yet.' : 'No students in this section.';
      studentBlock.appendChild(empty);
    } else {
      students.forEach(function (student) {
        studentBlock.appendChild(prismPeopleRow(student, 'student'));
      });
    }
    host.appendChild(studentBlock);
  }).catch(function () {
    if (activeSub !== 'people' || String(activeClassId) !== String(classId)) return;
    host.innerHTML = '';
    var err = document.createElement('div');
    err.className = 'gc-empty';
    err.textContent = 'Could not load the class members.';
    host.appendChild(err);
  });
}

function showQuizEnrollmentNote(show) {
  var body = document.getElementById('quiz-body');
  var frame = document.getElementById('class-quiz-frame');
  var note = document.getElementById('quiz-empty');
  if (show && body && !note) {
    note = document.createElement('div');
    note.id = 'quiz-empty';
    note.className = 'gc-empty';
    note.textContent = 'No students enrolled yet.';
    body.appendChild(note);
  }
  if (note) note.hidden = !show;
  if (frame) frame.hidden = !!show;
}
function ensureClassQuizFrame() {
  var frame = document.getElementById('class-quiz-frame');
  if (!classHasEnrolledStudents()) {
    showQuizEnrollmentNote(true);
    if (frame) {
      frame.removeAttribute('src');
      frame.dataset.src = '';
    }
    return;
  }
  showQuizEnrollmentNote(false);
  if (!frame || !activeClassId) return;
  var next = 'quizmaker.html?embed=1&v=14&class=' + encodeURIComponent(activeClassId);
  if (workspaceBrowseSection != null || !classSectionsForBrowse().length) {
    next += '&section=' + encodeURIComponent(workspaceBrowseSection || '');
  }
  if (frame.dataset.src !== next) {
    frame.dataset.src = next;
    frame.src = next;
  }
  if (frame.dataset.quizSync !== String(activeClassId)) {
    frame.dataset.quizSync = String(activeClassId);
    syncTeacherQuizzesFromApiForClass(activeClassId).catch(function () {});
  }
}

window.addEventListener('message', function (e) {
  if (e.origin !== location.origin || !e.data || e.data.type !== 'prism-quiz-height') return;
  var frame = document.getElementById('class-quiz-frame');
  if (!frame || e.source !== frame.contentWindow) return;
  var h = parseInt(e.data.height, 10) || 0;
  if (h > 200 && h < 20000) frame.style.height = h + 'px';
});

function openSubjectRecords() {
  var btn = document.querySelector('#class-content > .sub-tabs > .sub-tab[data-sub="records"]');
  if (btn) switchSub('records', btn);
}

function showSheetKind(kind, btn) {
  if (typeof flushSave === 'function') flushSave();
  activeView = kind === 'assessment' ? 'assessment' : 'attendance';
  var att = document.getElementById('view-attendance');
  var ass = document.getElementById('view-assessment');
  if (att) att.style.display = activeView === 'attendance' ? '' : 'none';
  if (ass) ass.style.display = activeView === 'assessment' ? '' : 'none';
  document.querySelectorAll('#sheet-kind-tabs .sub-tab').forEach(function (t) { t.classList.remove('active'); });
  if (btn) btn.classList.add('active');
  if (typeof loadCurrentSheet === 'function') loadCurrentSheet();
}

function announcementStudents() {
  var list = getStudents(activeClassId) || [];
  if (activeWorkspaceSection && activeWorkspaceSection !== '__all__') {
    list = list.filter(function (s) { return String(s.section || '').trim() === activeWorkspaceSection; });
  }
  return list.slice().sort(function (a, b) {
    return String(a.name || a.id || '').localeCompare(String(b.name || b.id || ''), undefined, { sensitivity: 'base' });
  });
}
function fillAnnouncementAudience() {
  var students = announcementStudents();
  var to = document.getElementById('ann-to');
  var show = document.getElementById('ann-filter');
  if (to) {
    var keepTo = to.value || '';
    to.innerHTML = '';
    var everyone = document.createElement('option');
    everyone.value = '';
    everyone.textContent = 'Everyone';
    to.appendChild(everyone);
    students.forEach(function (s) {
      var o = document.createElement('option');
      o.value = String(s.id);
      var sec = String(s.section || '').trim();
      o.textContent = (s.name || s.id) + (sec ? ' · ' + sec : '');
      to.appendChild(o);
    });
    to.value = students.some(function (s) { return String(s.id) === keepTo; }) ? keepTo : '';
  }
  if (show) {
    var keepShow = show.value || '__all__';
    show.innerHTML = '';
    [['__all__', 'All'], ['__class__', 'Whole class']].forEach(function (pair) {
      var o = document.createElement('option');
      o.value = pair[0];
      o.textContent = pair[1];
      show.appendChild(o);
    });
    students.forEach(function (s) {
      var o = document.createElement('option');
      o.value = String(s.id);
      o.textContent = s.name || s.id;
      show.appendChild(o);
    });
    var showOk = keepShow === '__all__' || keepShow === '__class__' || students.some(function (s) { return String(s.id) === keepShow; });
    show.value = showOk ? keepShow : '__all__';
  }
}
function announcementAudienceName(post) {
  var who = String(post && (post.target_student || '') || '').trim();
  if (!who) return '';
  var stud = (getStudents(activeClassId) || []).find(function (s) { return String(s.id) === who; });
  return stud && stud.name ? stud.name : who;
}
async function postSubjectAnnouncement() {
  const box = document.getElementById('stream-text');
  const text = box ? box.value.trim() : '';
  if (!text || !activeClassId) return;
  var to = document.getElementById('ann-to');
  var studentId = to && to.value ? String(to.value) : '';
  try {
    await PrismPosts.add({
      class_id: activeClassId,
      teacherId: TEACHER_ID,
      type: 'announcement',
      body: text,
      attachment: null,
      author: sessionStorage.getItem('prism_user_name') || 'Teacher',
      target_section: getWorkspaceTargetSectionForApi(),
      target_student: studentId,
    });
    box.value = '';
    await refreshClassData(activeClassId);
    fillAnnouncementAudience();
    renderSubjectAnnouncements();
  } catch (e) { alert(e.message || 'Failed to post.'); }
}

function announcementMatchesShowFilter(post) {
  if (!itemMatchesWorkspaceSectionFilter(post)) return false;
  var show = document.getElementById('ann-filter');
  var mode = show && show.value ? show.value : '__all__';
  var who = String(post.target_student || '').trim();
  if (mode === '__all__') return true;
  if (mode === '__class__') return !who;
  return who === mode;
}
function renderSubjectAnnouncements() {
  const feed = document.getElementById('stream-feed');
  if (!feed) return;
  if (!document.getElementById('ann-to') || !document.getElementById('ann-to').options.length) fillAnnouncementAudience();
  const posts = (getPosts() || []).filter(function (p) {
    return (p.class_id === activeClassId || p.classId === activeClassId) && announcementMatchesShowFilter(p);
  }).sort(function (a, b) {
    return new Date(b.created_at || b.date || 0) - new Date(a.created_at || a.date || 0);
  });
  if (!posts.length) {
    feed.innerHTML = '<div style="text-align:center;padding:2rem;color:#6b7280;font-size:.95rem;">No announcements yet.</div>';
    return;
  }
  feed.innerHTML = '';
  posts.forEach(function (p) {
    const dl = new Date(p.created_at || p.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const div = document.createElement('div');
    div.className = 'stream-post';
    div.innerHTML = '<div class="post-header"><div class="post-avatar"></div><div class="post-meta"><div class="post-author"></div><div class="post-date"></div></div><span class="post-badge ' + teacherEsc(p.type || 'announcement') + '"></span></div><div class="post-body"></div>';
    div.querySelector('.post-avatar').textContent = String(p.author || 'T').charAt(0);
    div.querySelector('.post-author').textContent = p.author || 'Teacher';
    var audience = announcementAudienceName(p);
    div.querySelector('.post-date').textContent = audience ? (dl + ' · To ' + audience) : dl;
    div.querySelector('.post-badge').textContent = p.type || 'announcement';
    div.querySelector('.post-body').textContent = p.body || '';
    feed.appendChild(div);
  });
}

function copyJoinCode(code, btn) {
  const el = btn || document.getElementById('tc-copy-btn');
  const finish = function () {
    const tip = el && el.parentElement ? el.parentElement.querySelector('.tc-tip-label') : null;
    if (!tip) return;
    const orig = tip.getAttribute('data-label') || 'Copy code';
    tip.textContent = 'Copied';
    setTimeout(function () { tip.textContent = orig; }, 1600);
  };
  const text = String(code || '');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(finish).catch(function () {});
  }
}

async function regenJoinCode(classId) {
  if (!confirm('Generate a new join code? The old code will stop working.')) return;
  const cls = CLASSES.find(c=>c.id===classId);
  if (!cls) return;
  var regenBtn = document.getElementById('tc-new-code-btn');
  if (regenBtn) { regenBtn.disabled = true; regenBtn.classList.add('is-busy'); }
  const oldCode = cls.code;
  const newCode = genJoinCode();
  try {
    const res = await fetch(API_BASE + '/classes.php?action=regen_code', {
      method:'POST', credentials:'include',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ class_id: classId, code: newCode })
    });
    const j = await res.json().catch(()=>({}));
    if (j.error) throw new Error(j.error);
    cls.code = String(j.code || newCode).toUpperCase();
  } catch(e) {
    alert(e.message || 'Could not update join code on the server.');
    if (regenBtn) { regenBtn.disabled = false; regenBtn.classList.remove('is-busy'); }
    return;
  }
  const idx = getCodeIndex();
  delete idx[oldCode];
  idx[cls.code] = { classId, teacherId:TEACHER_ID, subject:cls.subject };
  saveCodeIndex(idx);
  persistTeacherClassesLocal();
  renderWorkspacePage();
  if (regenBtn) { regenBtn.disabled = false; regenBtn.classList.remove('is-busy'); }
}

/* ═══════════════════════════ MATERIALS ═══════════════════════════ */
var _matFiles = [];
var _matKept = [];
var _asgnFile = null;
var _asgnKept = null;
var _asgnDropKept = false;
var editingMaterialId = '';
var editingAssignmentId = '';

function prismTeacherMaxBytes() {
  return (typeof PRISM_MAX_FILE_BYTES === 'number') ? PRISM_MAX_FILE_BYTES : 15 * 1024 * 1024;
}

function prismTeacherCheckFile(file) {
  if (!file) return 'Please choose a file.';
  if (file.size > prismTeacherMaxBytes()) return 'File too large. Max 15 MB. For longer videos, paste a YouTube link instead.';
  if (typeof prismAllowedUploadExt === 'function' && !prismAllowedUploadExt(file.name)) {
    return 'That file type is not allowed. Use PDF, image, video, PPT, Word, Excel, text, or ZIP.';
  }
  return '';
}


function matLinkRowHtml() {
  return '<div class="mat-link-row">'
    + '<input type="text" class="mat-link-input" placeholder="Paste a website or YouTube link"/>'
    + '<button type="button" class="gc-link-remove" onclick="removeMatLinkRow(this)">Remove</button>'
    + '</div>';
}

function showMatLinks() {
  const panel = document.getElementById('mat-link-panel');
  const list = document.getElementById('mat-link-list');
  if (list && !list.querySelector('.mat-link-input')) list.insertAdjacentHTML('beforeend', matLinkRowHtml());
  if (panel) panel.classList.add('is-open');
  const input = list && list.querySelector('.mat-link-input');
  if (input) input.focus();
}

function showAsgnLink() {
  const panel = document.getElementById('asgn-link-panel');
  if (panel) panel.classList.add('is-open');
  const input = document.getElementById('asgn-url');
  if (input) input.focus();
}

function addMatLinkRow() {
  const list = document.getElementById('mat-link-list');
  if (!list) return;
  if (list.querySelectorAll('.mat-link-input').length >= 8) {
    alert('You can attach up to 8 links.');
    return;
  }
  const panel = document.getElementById('mat-link-panel');
  if (panel) panel.classList.add('is-open');
  list.insertAdjacentHTML('beforeend', matLinkRowHtml());
  const inputs = list.querySelectorAll('.mat-link-input');
  if (inputs.length) inputs[inputs.length - 1].focus();
}

function removeMatLinkRow(btn) {
  const list = document.getElementById('mat-link-list');
  const row = btn && btn.closest ? btn.closest('.mat-link-row') : null;
  if (!list || !row) return;
  if (list.querySelectorAll('.mat-link-row').length <= 1) {
    const input = row.querySelector('.mat-link-input');
    if (input) input.value = '';
    return;
  }
  row.remove();
}

function openLocalTeacherFile(file) {
  if (!file) return;
  var url = URL.createObjectURL(file);
  if (typeof prismShowFilePreview === 'function') prismShowFilePreview(url, file.type || '', file.name || 'File');
  else window.open(url, '_blank', 'noopener');
}
function openKeptMatFile(index) {
  var file = _matKept[index];
  if (file && file.path && typeof prismOpenMaterialUrl === 'function') prismOpenMaterialUrl(file.path, file.mime || '', file.name || 'File');
}
function openPickedMatFile(index) {
  openLocalTeacherFile(_matFiles[index]);
}
function openKeptAsgnFile() {
  if (_asgnKept && _asgnKept.path && typeof prismOpenMaterialUrl === 'function') prismOpenMaterialUrl(_asgnKept.path, _asgnKept.mime || '', _asgnKept.name || 'File');
}
function openPickedAsgnFile() {
  openLocalTeacherFile(_asgnFile);
}
function matChip(name, removeCall, openCall) {
  var label = openCall
    ? '<span class="pf-chip-name" title="Open file" onclick="event.stopPropagation();' + openCall + '">' + teacherEsc(name) + '</span>'
    : '<span class="pf-chip-name">' + teacherEsc(name) + '</span>';
  return '<span class="pf-chip" onclick="event.stopPropagation()">' + label
    + '<button type="button" class="pf-chip-x" title="Remove file" aria-label="Remove file" onclick="event.stopPropagation();' + removeCall + '">\u00d7</button></span>';
}
function renderMatChosenFiles() {
  const chosen = document.getElementById('mat-file-chosen');
  if (!chosen) return;
  var chips = _matKept.map(function (file, i) { return matChip(file.name || 'File', 'removeKeptMatFile(' + i + ')', 'openKeptMatFile(' + i + ')'); })
    .concat(_matFiles.map(function (file, i) { return matChip(file.name, 'removeMatFile(' + i + ')', 'openPickedMatFile(' + i + ')'); }));
  if (!chips.length) {
    chosen.style.display = 'none';
    chosen.innerHTML = '';
    return;
  }
  chosen.style.display = 'flex';
  chosen.innerHTML = chips.join('');
}
function removeKeptMatFile(index) {
  _matKept.splice(index, 1);
  renderMatChosenFiles();
}

function removeMatFile(index) {
  _matFiles.splice(index, 1);
  renderMatChosenFiles();
}

function onMatFileChosen(input) {
  const incoming = input && input.files ? Array.prototype.slice.call(input.files) : [];
  if (!incoming.length) return;
  incoming.forEach(function (file) {
    if (_matFiles.length >= 8) {
      alert('You can attach up to 8 files.');
      return;
    }
    const err = prismTeacherCheckFile(file);
    if (err) { alert(file.name + ': ' + err); return; }
    _matFiles.push(file);
  });
  input.value = '';
  const titleEl = document.getElementById('mat-title');
  if (titleEl && !titleEl.value.trim() && _matFiles[0]) titleEl.value = _matFiles[0].name.replace(/\.[^.]+$/, '');
  renderMatChosenFiles();
}

function resetMatComposer() {
  _matFiles = [];
  _matKept = [];
  const fileInp = document.getElementById('mat-file-input');
  if (fileInp) fileInp.value = '';
  renderMatChosenFiles();
  const list = document.getElementById('mat-link-list');
  if (list) list.innerHTML = matLinkRowHtml();
  const panel = document.getElementById('mat-link-panel');
  if (panel) panel.classList.remove('is-open');
}
function fillMatLinks(urls) {
  var list = document.getElementById('mat-link-list');
  if (!list) return;
  list.innerHTML = '';
  var rows = urls && urls.length ? urls : [''];
  rows.forEach(function (url) {
    list.insertAdjacentHTML('beforeend', matLinkRowHtml());
    var inputs = list.querySelectorAll('.mat-link-input');
    if (inputs.length) inputs[inputs.length - 1].value = url || '';
  });
  var panel = document.getElementById('mat-link-panel');
  if (panel) panel.classList.toggle('is-open', !!(urls && urls.length));
}

function bindDropZone(zoneId, inputId, onChosen) {
  const zone = document.getElementById(zoneId);
  if (!zone || zone.dataset.bound === '1') return;
  zone.dataset.bound = '1';
  zone.addEventListener('dragover', function(e){ e.preventDefault(); zone.classList.add('is-drag'); });
  zone.addEventListener('dragleave', function(){ zone.classList.remove('is-drag'); });
  zone.addEventListener('click', function (e) {
    if (e.target.closest('button, input, a, .pf-chip, .gc-links, .work-gate')) return;
    var picker = document.getElementById(inputId);
    if (picker) picker.click();
  });
  zone.addEventListener('drop', function(e){
    e.preventDefault(); zone.classList.remove('is-drag');
    const file = e.dataTransfer.files[0];
    if (!file) return;
    const inp = document.getElementById(inputId);
    if (!inp) return;
    try {
      inp.files = e.dataTransfer.files;
      onChosen(inp);
    } catch (err) {
      onChosen({ files: e.dataTransfer.files });
    }
  });
}

function bindMatDropZone() {
  bindDropZone('mat-drop-zone', 'mat-file-input', onMatFileChosen, '#10b981', '#d1fae5');
}

function bindAsgnDropZone() {
  bindDropZone('asgn-drop-zone', 'asgn-file-input', onAsgnFileChosen, '#ec4899', '#fbcfe8');
}

function renderAsgnChosen() {
  var chosen = document.getElementById('asgn-file-chosen');
  if (!chosen) return;
  if (_asgnFile) {
    chosen.style.display = 'flex';
    chosen.innerHTML = matChip(_asgnFile.name, 'clearAsgnFile()', 'openPickedAsgnFile()');
    return;
  }
  if (_asgnKept && !_asgnDropKept) {
    chosen.style.display = 'flex';
    chosen.innerHTML = matChip(_asgnKept.name || 'File', 'dropKeptAsgnFile()', 'openKeptAsgnFile()');
    return;
  }
  chosen.style.display = 'none';
  chosen.innerHTML = '';
}
function onAsgnFileChosen(input) {
  const file = input.files[0];
  if (!file) return;
  const err = prismTeacherCheckFile(file);
  if (err) { alert(err); input.value = ''; _asgnFile = null; renderAsgnChosen(); return; }
  _asgnFile = file;
  renderAsgnChosen();
}
function dropKeptAsgnFile() {
  _asgnDropKept = true;
  renderAsgnChosen();
}
function clearAsgnFile() {
  _asgnFile = null;
  const input = document.getElementById('asgn-file-input');
  if (input) input.value = '';
  renderAsgnChosen();
}
function clearAssignmentFields() {
  ['asgn-title','asgn-pts','asgn-instructions','asgn-due','asgn-due-time','asgn-url'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.value = '';
  });
  var type = document.getElementById('asgn-type');
  if (type) type.value = 'written';
  clearAsgnFile();
  _asgnKept = null;
  _asgnDropKept = false;
  var linkPanel = document.getElementById('asgn-link-panel');
  if (linkPanel) linkPanel.classList.remove('is-open');
  syncAsgnReady();
}

function showMatMsg(msg,type){ const el=document.getElementById('mat-msg'); if(!el) return; el.textContent=msg; el.className='form-msg '+type; setTimeout(()=>el.textContent='',3000); }

function teacherEsc(s) {
  return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function collectMatLinks() {
  const urls = [];
  document.querySelectorAll('.mat-link-input').forEach(function (input) {
    const raw = input.value.trim();
    if (!raw) return;
    const normalized = typeof prismNormalizeHttpUrl === 'function' ? prismNormalizeHttpUrl(raw) : raw;
    if (!normalized) {
      urls.push(null);
      return;
    }
    if (urls.indexOf(normalized) === -1) urls.push(normalized);
  });
  return urls;
}

async function addMaterial(){
  const title = document.getElementById('mat-title').value.trim();
  if (!title) { showMatMsg('Please enter a title.','err'); return; }
  const descEl = document.getElementById('mat-desc');
  const desc = descEl ? descEl.value.trim() : '';
  let urls = collectMatLinks();
  if (urls.indexOf(null) !== -1) {
    showMatMsg('That link does not look valid. Use http:// or https://','err');
    return;
  }
  if (!urls.length && typeof prismExtractFirstUrl === 'function') {
    const found = prismExtractFirstUrl(desc) || '';
    if (found) urls = [found];
  }
  if (!_matFiles.length && !_matKept.length && !urls.length && !desc) {
    showMatMsg('Attach a file, paste a link, or add a short note.','err');
    return;
  }
  const type = (_matFiles.length || _matKept.length) ? 'file' : (urls[0] && typeof prismVideoEmbedFromUrl === 'function' && prismVideoEmbedFromUrl(urls[0]) ? 'video' : 'link');
  const btn=document.getElementById('mat-upload-btn');
  if (typeof prismSetBusy === 'function') prismSetBusy(btn, true, 'Saving…');
  else { btn.disabled=true; btn.textContent='Saving…'; }
  try {
    var editingId = editingMaterialId;
    var matBody = {
      id: editingId,
      class_id: activeClassId,
      title: title,
      type: type,
      urls: urls,
      files: _matFiles.slice(),
      keep_files: _matKept.map(function (file) { return file.path; }).filter(Boolean),
      desc: desc,
      target_section: editingId ? (findClassworkItem('material', editingId).target_section || '') : getWorkspaceTargetSectionForApi(),
    };
    const matRes = editingId ? await saveMaterialUpdate(matBody) : await PrismMaterials.add(matBody);
    if (!editingId) {
      const streamAttach = (matRes && matRes.file_path) ? matRes.file_path : (urls[0] || '');
    await PrismPosts.add({
      class_id:activeClassId, teacherId:TEACHER_ID, type:'material',
      body:'New material: "'+title+'"', attachment: streamAttach,
      author:sessionStorage.getItem('prism_user_name')||'Teacher',
      target_section: getWorkspaceTargetSectionForApi(),
    });
    }
    document.getElementById('mat-title').value='';
    if (descEl) descEl.value='';
    resetMatComposer();
    await refreshClassData(activeClassId);
    renderMaterials(); renderWorkspacePage();
    closeClassworkComposer();
    showMatMsg(editingId ? ' Saved.' : ' Shared with the class.','ok');
  } catch(e) { showMatMsg(e.message||'Upload failed.','err'); }
  finally {
    if (typeof prismSetBusy === 'function') prismSetBusy(btn, false);
    setComposerMode('material', !!editingMaterialId);
  }
}

function findClassworkItem(kind, id) {
  var bag = kind === 'assignment' ? (getAssignments()[activeClassId] || []) : (getMaterials()[activeClassId] || []);
  return bag.filter(function (row) { return String(row.id) === String(id); })[0] || {};
}
function saveMaterialUpdate(fields) {
  var files = fields.files || [];
  if (files.length) {
    var fd = new FormData();
    fd.append('id', fields.id || '');
    fd.append('title', fields.title || '');
    fd.append('desc', fields.desc || '');
    fd.append('urls', JSON.stringify(fields.urls || []));
    fd.append('keep_files', JSON.stringify(fields.keep_files || []));
    if (fields.target_section) fd.append('target_section', fields.target_section);
    files.forEach(function (file) { fd.append('files[]', file, file.name); });
    return apiForm('content', 'update_material', fd);
  }
  return apiCall('content', 'update_material', 'POST', fields);
}
function saveAssignmentUpdate(fields) {
  if (fields.file instanceof File) {
    var fd = new FormData();
    ['id', 'title', 'type', 'instructions', 'pts', 'due', 'due_time', 'attach_url', 'target_section', 'clear_file'].forEach(function (key) {
      if (fields[key] != null && fields[key] !== '') fd.append(key, fields[key]);
    });
    fd.append('file', fields.file, fields.file.name);
    return apiForm('content', 'update_assignment', fd);
  }
  return apiCall('content', 'update_assignment', 'POST', fields);
}
function paintAssignmentGate(it) {
  var host = document.getElementById('asgn-gate');
  if (!host) return;
  var people = [];
  try { people = getStudents(activeClassId) || []; } catch (e) { people = []; }
  host.hidden = false;
  if (!people.length) {
    host.innerHTML = '<div class="work-gate"><span class="work-gate-state">No students enrolled yet.</span></div>';
    return;
  }
  host.innerHTML = typeof prismTeacherGateControls === 'function' ? prismTeacherGateControls('assignment', it, people) : '';
}
function editMaterial(id) {
  var it = findClassworkItem('material', id);
  if (!it.id) return;
  editingMaterialId = it.id;
  document.getElementById('mat-title').value = it.title || '';
  var desc = document.getElementById('mat-desc');
  if (desc) desc.value = it.description || it.desc || '';
  var pieces = teacherMaterialPieces(it);
  _matFiles = [];
  _matKept = pieces.filter(function (piece) { return piece.kind === 'file' && piece.path; });
  fillMatLinks(pieces.filter(function (piece) { return piece.kind === 'link'; }).map(function (piece) { return piece.url; }));
  renderMatChosenFiles();
  setComposerMode('material', true);
  openClassworkComposer('material', true);
}
function editAssignment(id) {
  if (!classHasEnrolledStudents()) {
    openClassworkComposer('assignment');
    return;
  }
  var it = findClassworkItem('assignment', id);
  if (!it.id) return;
  editingAssignmentId = it.id;
  document.getElementById('asgn-title').value = it.title || '';
  document.getElementById('asgn-instructions').value = it.instructions || '';
  document.getElementById('asgn-pts').value = it.points || it.pts || '';
  document.getElementById('asgn-due').value = String(it.due_date || it.due || '').slice(0, 10);
  document.getElementById('asgn-due-time').value = String(it.due_time || '').slice(0, 5);
  var type = document.getElementById('asgn-type');
  if (type) type.value = it.type || 'written';
  var url = String(it.attach_url || it.attachUrl || '');
  var urlEl = document.getElementById('asgn-url');
  if (urlEl) urlEl.value = url;
  var panel = document.getElementById('asgn-link-panel');
  if (panel) panel.classList.toggle('is-open', !!url);
  _asgnFile = null;
  _asgnDropKept = false;
  _asgnKept = (it.attach_file_path || it.attachFilePath) ? {
    name: it.attach_file_name || it.attachFileName || 'File',
    path: it.attach_file_path || it.attachFilePath,
    mime: it.attach_mime || it.attachMime || ''
  } : null;
  renderAsgnChosen();
  paintAssignmentGate(it);
  setComposerMode('assignment', true);
  syncAsgnReady();
  openClassworkComposer('assignment', true);
  var sel = document.getElementById('asgn-assign-to');
  var sec = String(it.target_section || '').trim();
  if (sel) sel.value = sec && [].some.call(sel.options, function (opt) { return opt.value === sec; }) ? sec : '__all__';
}
function classworkEditButton(kind, id) {
  return '<button type="button" class="cw-edit" title="Edit" aria-label="Edit" data-cw-kind="' + teacherEsc(kind) + '" data-cw-id="' + teacherEsc(id) + '">'
    + '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>';
}
function bindClassworkEdits(root) {
  if (!root) return;
  root.querySelectorAll('.cw-edit').forEach(function (btn) {
    btn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      var id = btn.getAttribute('data-cw-id') || '';
      if (btn.getAttribute('data-cw-kind') === 'assignment') editAssignment(id);
      else editMaterial(id);
    });
  });
}
function teacherMaterialPieces(it) {
  var raw = it && it.attachments_json;
  if (typeof raw === 'string' && raw.trim()) {
    try { raw = JSON.parse(raw); } catch (e) { raw = []; }
  }
  var pieces = [];
  if (Array.isArray(raw)) {
    raw.forEach(function (a) {
      if (!a) return;
      if (a.path) pieces.push({ kind: 'file', name: a.name || 'Attachment', path: a.path, mime: a.mime || '' });
      else if (a.url) pieces.push({ kind: 'link', url: a.url });
    });
  }
  if (!pieces.length && it) {
    if (it.file_path || it.file_data || (it.file_name && String(it.type || 'file') !== 'link')) pieces.push({ kind: 'file', name: it.file_name || 'Attachment', path: it.file_path || '', mime: it.mime_type || '', legacyId: it.id });
    var href = typeof prismMaterialHttpUrl === 'function' ? prismMaterialHttpUrl(it) : (it.url || '');
    if (href) pieces.push({ kind: 'link', url: href });
  }
  return pieces;
}

function toggleClassworkMenu(ev) {
  if (ev && ev.stopPropagation) ev.stopPropagation();
  var menu = document.getElementById('cw-menu');
  if (menu) menu.hidden = !menu.hidden;
}
function setComposerMode(kind, editing) {
  var root = document.getElementById(kind === 'assignment' ? 'cw-composer-assignment' : 'cw-composer-material');
  var name = root && root.querySelector('.gc-name');
  if (name) name.textContent = editing ? (kind === 'assignment' ? 'Edit assignment' : 'Edit material') : (kind === 'assignment' ? 'Assignment' : 'Material');
  var btn = document.getElementById(kind === 'assignment' ? 'asgn-assign-btn' : 'mat-upload-btn');
  if (btn && btn.getAttribute('data-prism-busy') !== '1') btn.textContent = editing ? 'Save' : (kind === 'assignment' ? 'Assign' : 'Share');
}
function resetClassworkEdit() {
  editingMaterialId = '';
  editingAssignmentId = '';
  _matKept = [];
  _asgnKept = null;
  _asgnDropKept = false;
  setComposerMode('material', false);
  setComposerMode('assignment', false);
  var gate = document.getElementById('asgn-gate');
  if (gate) { gate.hidden = true; gate.innerHTML = ''; }
}
function openClassworkComposer(kind, keepEdit) {
  var menu = document.getElementById('cw-menu');
  if (menu) menu.hidden = true;
  if (kind === 'assignment' && !classHasEnrolledStudents()) {
    var matBox = document.getElementById('cw-composer-material');
    var asgnBox = document.getElementById('cw-composer-assignment');
    if (matBox) matBox.hidden = true;
    if (asgnBox) asgnBox.hidden = true;
    var list = document.getElementById('classwork-list');
    if (list) list.innerHTML = '<div class="gc-empty">No students enrolled yet.</div>';
    return;
  }
  if (!keepEdit) {
    resetClassworkEdit();
    resetMatComposer();
    clearAssignmentFields();
  }
  var mat = document.getElementById('cw-composer-material');
  var asgn = document.getElementById('cw-composer-assignment');
  if (mat) mat.hidden = kind !== 'material';
  if (asgn) asgn.hidden = kind !== 'assignment';
  if (kind === 'assignment') fillAsgnSide();
  var box = kind === 'assignment' ? asgn : mat;
  if (box && box.scrollIntoView) box.scrollIntoView({ block: 'start' });
}
function closeClassworkComposer() {
  var mat = document.getElementById('cw-composer-material');
  var asgn = document.getElementById('cw-composer-assignment');
  if (mat) mat.hidden = true;
  if (asgn) asgn.hidden = true;
  resetClassworkEdit();
}
document.addEventListener('click', function (e) {
  var menu = document.getElementById('cw-menu');
  if (!menu || menu.hidden) return;
  if (menu.contains(e.target)) return;
  menu.hidden = true;
});

function classworkPosted(raw) {
  var t = Date.parse(raw || '');
  if (!t) return '';
  return 'Posted ' + new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
function classworkIcon(kind) {
  if (kind === 'assignment') {
    return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="6" y="3" width="12" height="18" rx="2"/><path d="M9 3.5h6v2.5H9z"/></svg>';
  }
  return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 3h9l4 4v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M15 3v5h5"/></svg>';
}
function classworkTopic(title, rows) {
  return '<details class="cw-topic" open><summary><span>' + teacherEsc(title) + '</span>'
    + '<svg class="cw-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary>'
    + rows + '</details>';
}
function renderClasswork() {
  var list = document.getElementById('classwork-list');
  if (!list || !activeClassId) return;
  var filterEl = document.getElementById('cw-filter');
  var searchEl = document.getElementById('cw-search');
  var filter = filterEl ? filterEl.value : 'all';
  var q = searchEl ? String(searchEl.value || '').trim().toLowerCase() : '';
  function named(title) {
    if (!q) return true;
    return String(title || '').toLowerCase().indexOf(q) !== -1;
  }
  var enrolled = classHasEnrolledStudents();
  var mats = ((getMaterials()[activeClassId]) || []).filter(itemMatchesWorkspaceSectionFilter).filter(function (it) { return named(it.title); });
  var asgns = enrolled
    ? ((getAssignments()[activeClassId]) || []).filter(itemMatchesWorkspaceSectionFilter).filter(function (it) { return named(it.title); })
    : [];
  if (filter === 'material') asgns = [];
  else if (filter === 'assignment') mats = [];
  else if (filter === 'written' || filter === 'project' || filter === 'lab' || filter === 'oral') {
    mats = [];
    asgns = asgns.filter(function (it) { return (it.type || 'written') === filter; });
  }
  var btn = 'border:none;padding:.32rem .7rem;border-radius:8px;font-size:.72rem;font-weight:700;cursor:pointer;text-decoration:none;display:inline-block;background:#ede9fe;color:#5b21b6;';
  function matRow(it) {
    var pieces = teacherMaterialPieces(it);
    var actions = pieces.map(function (p) {
      if (p.kind === 'file' && p.path) {
        return '<button type="button" onclick=\'prismOpenMaterialUrl(' + JSON.stringify(p.path) + ',' + JSON.stringify(p.mime || '') + ',' + JSON.stringify(p.name || '') + ')\' style="' + btn + '">' + teacherEsc(p.name || 'File') + '</button>';
      }
      if (p.kind === 'file') return '<button type="button" onclick="downloadMaterial(\'' + it.id + '\')" style="' + btn + '">' + teacherEsc(p.name || 'Download') + '</button>';
      return '<a href="' + teacherEsc(p.url) + '" target="_blank" rel="noopener" style="' + btn + '">Open link</a>';
    }).join('');
    var note = it.description || it.desc || '';
    var sec = (it.target_section && String(it.target_section).trim()) ? teacherEsc(String(it.target_section).trim()) : '';
    var body = (sec ? '<div>' + sec + '</div>' : '')
      + (note ? '<div style="margin-top:.25rem;white-space:pre-wrap;">' + teacherEsc(note) + '</div>' : '')
      + '<div class="cw-actions">' + actions
      + '<button type="button" class="mat-del" onclick="deleteMaterial(\'' + it.id + '\')">Remove</button></div>';
    return '<div class="cw-line"><details class="cw-item"><summary><span class="cw-ico">' + classworkIcon('material') + '</span><span class="cw-title">' + teacherEsc(it.title || 'Material') + '</span><span class="cw-date">' + teacherEsc(classworkPosted(it.created_at || it.date)) + '</span></summary><div class="cw-body">' + body + '</div></details>' + classworkEditButton('material', it.id) + '</div>';
  }
  function asgnRow(it) {
    var dStr = it.due_date || it.due || '';
    var dTime = it.due_time || '';
    var dueDisp = dStr && typeof prismFormatAssignmentDue === 'function' ? prismFormatAssignmentDue(dStr, dTime) : dStr;
    var attachPath = String(it.attach_file_path || it.attachFilePath || '').trim();
    var attachName = String(it.attach_file_name || it.attachFileName || 'file').trim();
    var attachMime = String(it.attach_mime || it.attachMime || '').trim();
    var attachUrl = String(it.attach_url || it.attachUrl || '').trim();
    var actions = '';
    if (attachPath) actions += '<button type="button" onclick=\'prismOpenMaterialUrl(' + JSON.stringify(attachPath) + ',' + JSON.stringify(attachMime) + ',' + JSON.stringify(attachName) + ')\' style="' + btn + '">' + teacherEsc(attachName) + '</button>';
    if (attachUrl) {
      var href = typeof prismNormalizeHttpUrl === 'function' ? (prismNormalizeHttpUrl(attachUrl) || attachUrl) : attachUrl;
      actions += '<a href="' + teacherEsc(href) + '" target="_blank" rel="noopener" style="' + btn + '">Open link</a>';
    }
    var bits = [];
    if (it.points || it.pts) bits.push((it.points || it.pts) + ' pts');
    if (dueDisp) bits.push('Due ' + dueDisp);
    if (it.target_section && String(it.target_section).trim()) bits.push(String(it.target_section).trim());
    if (it.closed != null && String(it.closed) !== '' && String(it.closed) !== '0') bits.push('Closed');
    var instructions = String(it.instructions || '').trim();
    var body = (bits.length ? '<div>' + teacherEsc(bits.join(' · ')) + '</div>' : '')
      + (instructions ? '<div style="margin-top:.25rem;white-space:pre-wrap;">' + teacherEsc(instructions) + '</div>' : '')
      + '<div class="cw-actions">' + actions
      + '<button type="button" onclick="openSubjectRecords()" style="border:none;background:none;color:#059669;font-weight:700;cursor:pointer;font-family:inherit;font-size:.78rem;">Records</button>'
      + '<button type="button" class="mat-del" onclick="deleteAssignment(\'' + it.id + '\')">Remove</button></div>';
    return '<div class="cw-line"><details class="cw-item"><summary><span class="cw-ico assignment">' + classworkIcon('assignment') + '</span><span class="cw-title">' + teacherEsc(it.title || 'Assignment') + '</span><span class="cw-date">' + teacherEsc(classworkPosted(it.created_at || it.date)) + '</span></summary><div class="cw-body">' + body + '</div></details>' + classworkEditButton('assignment', it.id) + '</div>';
  }
  var groups = [];
  if (mats.length) groups.push(classworkTopic('Materials', mats.map(matRow).join('')));
  var typeNames = { written: 'Assignment', project: 'Projects', lab: 'Laboratory exercises', oral: 'Oral' };
  var typeOrder = ['lab', 'written', 'project', 'oral'];
  typeOrder.forEach(function (type) {
    var rows = asgns.filter(function (it) { return (it.type || 'written') === type; });
    if (rows.length) groups.push(classworkTopic(typeNames[type], rows.map(asgnRow).join('')));
  });
  if (!enrolled && filter !== 'material' && (filter !== 'all' || !mats.length)) {
    list.innerHTML = '<div class="gc-empty">No students enrolled yet.</div>';
    return;
  }
  var empty = (filter === 'all' && !q)
    ? 'No classwork yet. Use the plus button to add a material or an assignment.'
    : 'Nothing matches this filter.';
  list.innerHTML = groups.length ? groups.join('') : '<div class="cw-empty">' + empty + '</div>';
  bindClassworkEdits(list);
}

function renderMaterials(){
  if (document.getElementById('classwork-list')) { renderClasswork(); return; }
  loadTeacherMaterialViewFilter();
  const m=getMaterials(),list=document.getElementById('materials-list'),raw=(m[activeClassId]||[]);
  const items=raw.filter(itemMatchesWorkspaceSectionFilter);
  populateTeacherMaterialFilterSelect(items);
  if(!list) return;
  if(!items.length){list.innerHTML='<div style="text-align:center;padding:2rem;color:#9ca3af;font-size:.9rem;">No materials yet. Add a PDF, image, video, or link above.</div>';return;}
  const displayItems=teacherMaterialViewFilter==='__all__'?items:items.filter(it=>String(it.id)===teacherMaterialViewFilter);
  if(!displayItems.length){
    list.innerHTML='<div style="text-align:center;padding:2rem;color:#9ca3af;font-size:.9rem;">No material matches this filter. Choose <strong>All materials</strong> above.</div>';
    return;
  }
  const bgColor={pdf:'background:#fee2e2;',image:'background:#dbeafe;',file:'background:#dbeafe;',link:'background:#fce7f3;',video:'background:#fee2e2;','video-file':'background:#ffedd5;',ppt:'background:#ffedd5;'};
  list.innerHTML=displayItems.map(it=>{
    const kind = typeof prismMaterialKind === 'function'
      ? prismMaterialKind(it.mime_type, it.file_name || it.url, it.type)
      : (it.type || 'file');
    const icon = typeof prismMaterialIcon === 'function' ? prismMaterialIcon(kind) : '';
    const kindLabel = typeof prismMaterialKindLabel === 'function' ? prismMaterialKindLabel(kind) : (it.type || 'File');
    const secTag = (it.target_section && String(it.target_section).trim()) ? '<span style="font-size:.68rem;font-weight:700;color:#059669;margin-left:.35rem;">· '+teacherEsc(String(it.target_section).trim())+'</span>' : '';
    const pieces = teacherMaterialPieces(it);
    const filePieces = pieces.filter(function (p) { return p.kind === 'file'; });
    const linkPieces = pieces.filter(function (p) { return p.kind === 'link'; });
    const btnBase = 'border:none;padding:.38rem .9rem;border-radius:8px;font-size:.78rem;font-weight:700;white-space:nowrap;cursor:pointer;text-decoration:none;display:inline-block;margin:.2rem .35rem .2rem 0;';
    let actionBtn = filePieces.map(function (p) {
      if (p.path) {
        return '<button type="button" onclick=\'prismOpenMaterialUrl('+JSON.stringify(p.path)+','+JSON.stringify(p.mime||'')+','+JSON.stringify(p.name||'')+')\' style="'+btnBase+'background:#10b981;color:white;">'+teacherEsc(p.name || 'File')+'</button>';
      }
      return '<button type="button" onclick="downloadMaterial(\''+it.id+'\')" style="'+btnBase+'background:#10b981;color:white;">'+teacherEsc(p.name || 'Download')+'</button>';
    }).join('') + linkPieces.map(function (p) {
      return '<a href="'+teacherEsc(p.url)+'" target="_blank" rel="noopener" style="'+btnBase+'background:#6366f1;color:white;">'+teacherEsc(p.url)+'</a>';
    }).join('');
    let iconHtml;
    if (kind === 'image' && it.file_path) {
      iconHtml = '<img class="mat-thumb" src="'+teacherEsc(it.file_path)+'" alt=""/>';
    } else {
      iconHtml = '<div class="mat-icon" style="'+(bgColor[kind]||bgColor[it.type]||'')+'">'+icon+'</div>';
    }
    const metaBits = [];
    if (filePieces.length) metaBits.push(filePieces.length + (filePieces.length === 1 ? ' file' : ' files'));
    if (linkPieces.length) metaBits.push(linkPieces.length + (linkPieces.length === 1 ? ' link' : ' links'));
    if (!metaBits.length) metaBits.push(kindLabel);
    const note = it.description || it.desc || '';
    const noteHtml = note
      ? '<div class="mat-meta" style="margin-top:.25rem;white-space:pre-wrap;">'+(typeof prismLinkifyHtml==='function'?prismLinkifyHtml(note):teacherEsc(note))+'</div>'
      : '';
    return '<div class="mat-item">'
      + iconHtml
      + '<div class="mat-info"><div class="mat-title">'+teacherEsc(it.title)+'</div>'
      + '<div class="mat-meta">'+teacherEsc(metaBits.join(' · '))+secTag+' · '+new Date(it.created_at||it.date).toLocaleDateString()+'</div>'
      + noteHtml + '</div>'
      + actionBtn
      + '<button type="button" class="cw-edit" title="Edit" aria-label="Edit" onclick="editMaterial(\''+it.id+'\')"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>'
      + '<button class="mat-del" onclick="deleteMaterial(\''+it.id+'\')">Remove</button>'
      + '</div>';
  }).join('');
}

async function downloadMaterial(id){
  const items=getMaterials()[activeClassId]||[];
  const it=items.find(x=>x.id===id);
  if(!it)return;
  var src = it.file_path || it.file_data || '';
  var mime = it.mime_type || '';
  var name = it.file_name || it.title || 'file';
  if (!src && typeof apiGet === 'function') {
    try {
      var data = await apiGet('content', 'material_file', { id: id });
      src = data.file_path || data.file_data || '';
      mime = data.mime_type || mime;
      name = data.file_name || name;
    } catch (e) {
      alert((e && e.message) || 'Could not open this file.');
      return;
    }
  }
  if (!src) return;
  if (typeof prismOpenMaterialUrl === 'function') {
    prismOpenMaterialUrl(src, mime, name);
    return;
  }
  const a=document.createElement('a'); a.href=src; a.download=name;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
}

async function deleteMaterial(id){
  try {
    await PrismMaterials.delete(id);
    await refreshClassData(activeClassId);
    renderMaterials(); renderWorkspacePage();
  } catch(e){ alert(e.message||'Failed to delete material.'); }
}

/* ═══════════════════════════ ASSIGNMENTS ═══════════════════════════ */
async function addAssignment(){
  if (!classHasEnrolledStudents()) {
    openClassworkComposer('assignment');
    return;
  }
  const title=document.getElementById('asgn-title').value.trim();
  if(!title){alert('Title is required.');return;}
  const due=document.getElementById('asgn-due').value;
  const dueTimeEl=document.getElementById('asgn-due-time');
  const dueTime=due && dueTimeEl && dueTimeEl.value ? dueTimeEl.value.trim() : '';
  const urlRaw = (document.getElementById('asgn-url') && document.getElementById('asgn-url').value || '').trim();
  let attachUrl = '';
  if (urlRaw) {
    attachUrl = typeof prismNormalizeHttpUrl === 'function' ? prismNormalizeHttpUrl(urlRaw) : urlRaw;
    if (!attachUrl) { alert('Please enter a valid website or video link, or leave the link field empty.'); return; }
  }
  var asgnBtn = document.querySelector('button[onclick="addAssignment()"]');
  var editingId = editingAssignmentId;
  if (typeof prismSetBusy === 'function') prismSetBusy(asgnBtn, true, 'Saving…');
  try {
    var asgnBody = {
      id: editingId,
      class_id:activeClassId, title,
      due: due||null,
      due_time: dueTime || null,
      pts:document.getElementById('asgn-pts').value,
      type:document.getElementById('asgn-type').value,
      instructions:document.getElementById('asgn-instructions').value.trim(),
      target_section: assignmentTargetSection(),
      attach_url: attachUrl || '',
      file: _asgnFile || null,
      clear_file: (! _asgnFile && _asgnDropKept) ? '1' : '',
    };
    const asgnRes = editingId ? await saveAssignmentUpdate(asgnBody) : await PrismAssignments.add(asgnBody);
    if (!editingId) {
      const dueLine = due && typeof prismFormatAssignmentDue === 'function' ? prismFormatAssignmentDue(due, dueTime) : due;
    const streamAttach = (asgnRes && asgnRes.attach_file_path) ? asgnRes.attach_file_path : (attachUrl || null);
    await PrismPosts.add({
      class_id:activeClassId, teacherId:TEACHER_ID, type:'assignment',
      body:'New assignment: "'+title+'"'+(due?' · Due '+dueLine:''),
      attachment: streamAttach,
      author:sessionStorage.getItem('prism_user_name')||'Teacher',
        target_section: assignmentTargetSection(),
      });
    }
    clearAssignmentFields();
    closeClassworkComposer();
    await refreshClassData(activeClassId);
    renderAssignments(); renderWorkspacePage();
  } catch(e){ alert(e.message||'Could not save the assignment.'); }
  finally {
    if (typeof prismSetBusy === 'function') prismSetBusy(asgnBtn, false);
    setComposerMode('assignment', !!editingAssignmentId);
  }
}

function renderAssignments(){
  if (document.getElementById('classwork-list')) return;
  loadTeacherAssignmentViewFilter();
  const a=getAssignments(),list=document.getElementById('assignments-list'),raw=(a[activeClassId]||[]);
  const items=raw.filter(itemMatchesWorkspaceSectionFilter);
  populateTeacherAssignmentFilterSelect(items);
  if(!list) return;
  if(!items.length){list.innerHTML='<div style="text-align:center;padding:2rem;color:#9ca3af;font-size:.9rem;">No assignments yet. Create one above.</div>';return;}
  const displayItems=teacherAssignmentViewFilter==='__all__'?items:items.filter(it=>String(it.id)===teacherAssignmentViewFilter);
  if(!displayItems.length){
    list.innerHTML='<div style="text-align:center;padding:2rem;color:#9ca3af;font-size:.9rem;">No assignment matches this filter. Choose <strong>All assignments</strong> above.</div>';
    return;
  }
  const typeIcons={written:'Assignment',project:'Project',lab:'Lab',oral:'Oral'};
  const btnBase = 'border:none;padding:.32rem .7rem;border-radius:8px;font-size:.72rem;font-weight:700;white-space:nowrap;cursor:pointer;text-decoration:none;';
  list.innerHTML=displayItems.map(it=>{
    const dStr = it.due_date||it.due||'';
    const dTime = it.due_time||'';
    const overdue = dStr && typeof prismIsPastDue === 'function' ? prismIsPastDue(dStr, dTime) : false;
    const dueDisp = dStr && typeof prismFormatAssignmentDue === 'function' ? prismFormatAssignmentDue(dStr, dTime) : dStr;
    const attachPath = String(it.attach_file_path || it.attachFilePath || '').trim();
    const attachName = String(it.attach_file_name || it.attachFileName || 'file').trim();
    const attachMime = String(it.attach_mime || it.attachMime || '').trim();
    const attachUrl = String(it.attach_url || it.attachUrl || '').trim();
    let srcBtns = '';
    if (attachPath) {
      const prev = typeof prismCanPreviewInBrowser === 'function' && prismCanPreviewInBrowser(attachMime, attachName);
      srcBtns += '<button type="button" onclick=\'prismOpenMaterialUrl('+JSON.stringify(attachPath)+','+JSON.stringify(attachMime)+','+JSON.stringify(attachName)+')\' style="'+btnBase+'background:#ede9fe;color:#5b21b6;">'+(prev?' Source':' Source')+'</button>';
    }
    if (attachUrl) {
      const href = typeof prismNormalizeHttpUrl === 'function' ? (prismNormalizeHttpUrl(attachUrl) || attachUrl) : attachUrl;
      srcBtns += '<a href="'+teacherEsc(href)+'" target="_blank" rel="noopener" style="'+btnBase+'background:#ede9fe;color:#5b21b6;"> Link</a>';
    }
    const srcMeta = attachPath ? attachName : (attachUrl ? 'Link attached' : '');
    return '<div class="asgn-item">'
      +'<div style="font-size:.68rem;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:#059669;min-width:3.6rem;">'+(typeIcons[it.type]||'')+'</div>'
      +'<div class="asgn-info"><div class="asgn-title">'+teacherEsc(it.title)+'</div>'
      +'<div class="asgn-meta">'+(it.points||it.pts?((it.points||it.pts)+' pts · '):'')+((it.target_section&&String(it.target_section).trim())?('<span style="color:#059669;font-weight:700;">'+teacherEsc(String(it.target_section).trim())+'</span> · '):'')+(srcMeta?teacherEsc(srcMeta)+' · ':'')+(it.instructions?teacherEsc(it.instructions.slice(0,60))+'…':'')+'</div></div>'
      + srcBtns
      +(dStr?'<div class="asgn-due'+(overdue?' overdue':'')+'">'+( overdue?' ':'' )+'Due '+dueDisp+'</div>':'')
      +'<button type="button" onclick="openSubjectRecords()" style="font-size:.72rem;color:#059669;font-weight:700;white-space:nowrap;background:none;border:none;cursor:pointer;font-family:\'DM Sans\',sans-serif;">Records</button>'
      +'<button type="button" class="cw-edit" title="Edit" aria-label="Edit" onclick="editAssignment(\''+it.id+'\')"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>'
      +'<button class="mat-del" onclick="deleteAssignment(\''+it.id+'\')">Remove</button>'
      +'</div>';
  }).join('');
}

window.__prismAfterWorkGate = function (kind, id, res) {
  if (kind !== 'assignment' || !activeClassId) return;
  var all = getAssignments();
  var list = all[activeClassId] || [];
  list.forEach(function (it) {
    if (String(it.id) !== String(id)) return;
    it.closed = res && res.closed ? 1 : 0;
    it.reopen_json = res && res.reopen ? res.reopen : null;
  });
  _assignmentsCache[activeClassId] = list;
  try {
    var stored = JSON.parse(localStorage.getItem('prism_teacher_assignments') || '{}');
    stored[activeClassId] = list;
    localStorage.setItem('prism_teacher_assignments', JSON.stringify(stored));
  } catch (e) {}
  renderClasswork();
  renderAssignments();
  if (kind === 'assignment' && String(editingAssignmentId) === String(id)) {
    var fresh = findClassworkItem('assignment', id);
    if (fresh.id) paintAssignmentGate(fresh);
  }
};

async function deleteAssignment(id){
  try {
    await PrismAssignments.delete(id);
    await refreshClassData(activeClassId);
    renderAssignments(); renderWorkspacePage();
  } catch(e){ alert(e.message||'Failed to delete assignment.'); }
}

function loadTeacherAssignmentViewFilter() {
  if (!activeClassId) { teacherAssignmentViewFilter = '__all__'; return; }
  try {
    const v = sessionStorage.getItem('prism_teacher_asgn_view_filter_' + activeClassId);
    teacherAssignmentViewFilter = (v != null && v !== '') ? v : '__all__';
  } catch (e) { teacherAssignmentViewFilter = '__all__'; }
}
function saveTeacherAssignmentViewFilter(id) {
  teacherAssignmentViewFilter = id;
  try {
    if (activeClassId) sessionStorage.setItem('prism_teacher_asgn_view_filter_' + activeClassId, id);
  } catch (e) { /* ignore */ }
}
function populateTeacherAssignmentFilterSelect(items) {
  const wrap = document.getElementById('teacher-asgn-filter-wrap');
  const sel = document.getElementById('teacher-asgn-filter-select');
  if (!wrap || !sel) return;
  const sorted = items.slice().sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), undefined, { sensitivity: 'base' }));
  sel.innerHTML = '';
  const o0 = document.createElement('option');
  o0.value = '__all__';
  o0.textContent = 'All assignments';
  sel.appendChild(o0);
  sorted.forEach(it => {
    const o = document.createElement('option');
    o.value = String(it.id);
    o.textContent = it.title || 'Untitled';
    sel.appendChild(o);
  });
  const ids = new Set(sorted.map(it => String(it.id)));
  if (teacherAssignmentViewFilter !== '__all__' && !ids.has(teacherAssignmentViewFilter)) {
    teacherAssignmentViewFilter = '__all__';
    saveTeacherAssignmentViewFilter('__all__');
  }
  sel.value = teacherAssignmentViewFilter;
  sel.onchange = () => {
    saveTeacherAssignmentViewFilter(sel.value);
    renderAssignments();
  };
  wrap.style.display = sorted.length ? 'flex' : 'none';
}

function loadTeacherMaterialViewFilter() {
  if (!activeClassId) { teacherMaterialViewFilter = '__all__'; return; }
  try {
    const v = sessionStorage.getItem('prism_teacher_mat_view_filter_' + activeClassId);
    teacherMaterialViewFilter = (v != null && v !== '') ? v : '__all__';
  } catch (e) { teacherMaterialViewFilter = '__all__'; }
}
function saveTeacherMaterialViewFilter(id) {
  teacherMaterialViewFilter = id;
  try {
    if (activeClassId) sessionStorage.setItem('prism_teacher_mat_view_filter_' + activeClassId, id);
  } catch (e) { /* ignore */ }
}
function populateTeacherMaterialFilterSelect(items) {
  const wrap = document.getElementById('teacher-mat-filter-wrap');
  const sel = document.getElementById('teacher-mat-filter-select');
  if (!wrap || !sel) return;
  const sorted = items.slice().sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), undefined, { sensitivity: 'base' }));
  sel.innerHTML = '';
  const o0 = document.createElement('option');
  o0.value = '__all__';
  o0.textContent = 'All materials';
  sel.appendChild(o0);
  sorted.forEach(it => {
    const o = document.createElement('option');
    o.value = String(it.id);
    o.textContent = it.title || 'Untitled';
    sel.appendChild(o);
  });
  const ids = new Set(sorted.map(it => String(it.id)));
  if (teacherMaterialViewFilter !== '__all__' && !ids.has(teacherMaterialViewFilter)) {
    teacherMaterialViewFilter = '__all__';
    saveTeacherMaterialViewFilter('__all__');
  }
  sel.value = teacherMaterialViewFilter;
  sel.onchange = () => {
    saveTeacherMaterialViewFilter(sel.value);
    renderMaterials();
  };
  wrap.style.display = sorted.length ? 'flex' : 'none';
}
