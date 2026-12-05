/**
 * ═══════════════════════════════════════════════════════
 *  PRISM PORTAL — api.js
 *  Drop-in replacement for localStorage.
 *  Include this BEFORE any other scripts on every page.
 *
 *  Place at: htdocs/prism/api.js
 * ═══════════════════════════════════════════════════════
 */

(function prismResolveApiBase() {
  // On Railway (not localhost), API is at /api directly
  if (window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1') {
    window.__PRISM_API_BASE__ = '/api';
    return;
  }

  // Local XAMPP — detect from script path
  let base = '';
  try {
    const cur = document.currentScript;
    if (cur && cur.src) {
      const path = new URL(cur.src, window.location.href).pathname;
      const cut = path.lastIndexOf('/api.js');
      if (cut !== -1) base = path.slice(0, cut) + '/api';
    }
  } catch (e) { /* ignore */ }

  if (!base) {
    try {
      const scripts = document.getElementsByTagName('script');
      for (let i = scripts.length - 1; i >= 0; i--) {
        const src = scripts[i].getAttribute('src');
        if (!src || src.indexOf('api.js') === -1) continue;
        const path = new URL(src, window.location.href).pathname;
        const cut = path.lastIndexOf('/api.js');
        if (cut !== -1) {
          base = path.slice(0, cut) + '/api';
          break;
        }
      }
    } catch (e2) { /* ignore */ }
  }

  if (!base) {
    let p = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
    const last = p.split('/').pop() || '';
    if (/\.[a-z0-9]+$/i.test(last)) {
      p = p.replace(/\/[^/]+$/, '');
    }
    if (!p || p === '/') p = '';
    base = (p ? p : '') + '/api';
  }

  window.__PRISM_API_BASE__ = base;
})();

const API_BASE = window.__PRISM_API_BASE__;

var PRISM_PORTAL_ROLES = { student: 'student', faculty: 'teacher', registry: 'admin' };
function prismPortalSlug() {
  var host = (window.location.hostname || '').toLowerCase();
  var label = host.split('.')[0];
  if (PRISM_PORTAL_ROLES[label]) return label;
  var path = window.location.pathname || '';
  var match = path.match(/\/(student|faculty|registry)(\/|$)/);
  if (match) return match[1];
  // Shared host (apex / localhost): no dedicated portal lock.
  return '';
}
function prismPortalLocked() {
  return !!prismPortalSlug();
}
function prismPortalRole() {
  var slug = prismPortalSlug();
  if (slug && PRISM_PORTAL_ROLES[slug]) return PRISM_PORTAL_ROLES[slug];
  try {
    var role = sessionStorage.getItem('prism_role') || '';
    if (role === 'admin' || role === 'teacher' || role === 'student') return role;
  } catch (e) { /* ignore */ }
  return 'student';
}
function prismRememberOn() {
  try { return localStorage.getItem('prism_remember') === '1'; } catch (e) { return false; }
}
function prismRememberChoose(on) {
  try {
    if (on) localStorage.setItem('prism_remember', '1');
    else localStorage.removeItem('prism_remember');
    localStorage.removeItem('prism_return');
  } catch (e) { /* ignore */ }
}
function prismRememberClear() {
  prismRememberChoose(false);
}
function prismRoleHomePage() {
  var role = prismPortalRole();
  if (role === 'teacher') return 'teacher.html';
  if (role === 'admin') return 'admin.html';
  return 'index.html';
}
function prismRememberTarget() {
  return '';
}
function prismRememberSaveHere() {}
function prismNoteLeave() {
  try { sessionStorage.setItem('prism_left_at', String(Date.now())); } catch (e) { /* ignore */ }
  prismReleaseTab();
}
function prismTabId() {
  try {
    var id = sessionStorage.getItem('prism_tab_id');
    if (!id) {
      id = Math.random().toString(36).slice(2) + Date.now().toString(36);
      sessionStorage.setItem('prism_tab_id', id);
    }
    return id;
  } catch (e) { return ''; }
}
function prismReadTabs() {
  try {
    var map = JSON.parse(localStorage.getItem('prism_open_tabs') || '{}');
    return map && typeof map === 'object' ? map : {};
  } catch (e) { return {}; }
}
function prismTouchTab() {
  var id = prismTabId();
  if (!id) return;
  var map = prismReadTabs();
  var now = Date.now();
  Object.keys(map).forEach(function (key) {
    if (now - (parseInt(map[key], 10) || 0) > 20000) delete map[key];
  });
  map[id] = now;
  try { localStorage.setItem('prism_open_tabs', JSON.stringify(map)); } catch (e) { /* ignore */ }
}
function prismReleaseTab() {
  var id = '';
  try { id = sessionStorage.getItem('prism_tab_id') || ''; } catch (e) { return; }
  if (!id) return;
  var map = prismReadTabs();
  delete map[id];
  try { localStorage.setItem('prism_open_tabs', JSON.stringify(map)); } catch (e2) { /* ignore */ }
}
function prismAnotherTabOpen() {
  var mine = '';
  try { mine = sessionStorage.getItem('prism_tab_id') || ''; } catch (e) {}
  var map = prismReadTabs();
  var now = Date.now();
  return Object.keys(map).some(function (key) {
    return key !== mine && (now - (parseInt(map[key], 10) || 0)) < 20000;
  });
}
function prismVisitIsLive() {
  var on = false;
  var left = 0;
  try {
    on = sessionStorage.getItem('prism_tab_on') === '1';
    left = parseInt(sessionStorage.getItem('prism_left_at') || '0', 10) || 0;
  } catch (e) { return false; }
  if (!on) return false;
  if (!left) return true;
  return (Date.now() - left) < 60000;
}
function prismMarkVisit() {
  try {
    sessionStorage.setItem('prism_tab_on', '1');
    sessionStorage.removeItem('prism_left_at');
  } catch (e) { /* ignore */ }
  prismTouchTab();
  if (window.__prismLeaveWatch) return;
  window.__prismLeaveWatch = true;
  window.__prismTabPulse = setInterval(prismTouchTab, 8000);
  window.addEventListener('pagehide', prismNoteLeave);
  window.addEventListener('pageshow', prismTouchTab);
}
function prismStoreAdminAccess(data) {
  var role = data && data.role ? data.role : '';
  if (role !== 'admin') {
    try {
      sessionStorage.removeItem('prism_admin_perms');
      sessionStorage.removeItem('prism_superadmin');
    } catch (e) { /* ignore */ }
    return;
  }
  try {
    sessionStorage.setItem('prism_admin_perms', JSON.stringify(data.permissions || {}));
    sessionStorage.setItem('prism_superadmin', data.superadmin ? '1' : '0');
  } catch (e2) { /* ignore */ }
}
function prismAdminCan(perm) {
  var role = sessionStorage.getItem('prism_role') || '';
  if (role !== 'admin') return true;
  if (sessionStorage.getItem('prism_superadmin') === '1') return true;
  var gates = {
    'students.view': 'users', 'students.create': 'roster', 'students.edit': 'roster', 'students.delete': 'users',
    'teachers.view': 'users', 'teachers.create': 'roster', 'teachers.edit': 'roster', 'teachers.delete': 'users',
    'announcements.view': 'announcements', 'announcements.create': 'announcements',
    'cor.view': 'cor', 'cor.send': 'cor', 'cor.edit': 'cor', 'cor.delete': 'cor',
    'calendar.view': 'calendar', 'calendar.edit': 'calendar',
    'security.view': 'security', 'security.logs': 'security', 'security.settings': 'security'
  };
  try {
    var perms = JSON.parse(sessionStorage.getItem('prism_admin_perms') || '{}');
    if (!perms || !Object.keys(perms).length) return true;
    if (Object.prototype.hasOwnProperty.call(perms, perm)) return !!perms[perm];
    if (gates[perm]) return !!perms[gates[perm]];
    return !!perms[perm];
  } catch (e) {
    return true;
  }
}

/** CTU Daanbantayan student ID: exactly 7 digits. */
function prismIsCtuStudentId(id) {
  return /^[0-9]{7}$/.test(String(id || '').trim());
}

/** CTU institutional email (Google Workspace), e.g. name.surname@ctu.edu.ph */
function prismIsCtuEmail(email) {
  return /^[a-z0-9](?:[a-z0-9._+-]*[a-z0-9])?@ctu\.edu\.ph$/.test(String(email || '').trim().toLowerCase());
}

let __prismCsrf = '';
let __prismCsrfSynced = false;
try {
  __prismCsrf = sessionStorage.getItem('prism_csrf') || '';
} catch (e) {
  __prismCsrf = '';
}

function prismRememberCsrf(token) {
  if (!token) return;
  __prismCsrf = String(token);
  __prismCsrfSynced = true;
  try { sessionStorage.setItem('prism_csrf', __prismCsrf); } catch (e) { /* ignore */ }
}

function prismCsrfHeaders() {
  const h = {};
  if (__prismCsrf) h['X-CSRF-Token'] = __prismCsrf;
  return h;
}

function prismFriendlyApiParseError(text) {
  const t = (text || '').trim();
  if (/content-length|post_max_size|upload_max_filesize|exceeds the limit|allowed memory size/i.test(t)) {
    return 'That file is too large for the server. Keep it under 15 MB, or paste a link instead.';
  }
  if (t.startsWith('<') || t.includes('<!DOCTYPE') || t.includes('<b>')) {
    return 'The server could not accept that. If a file was attached, use one under 15 MB or paste a link, then try again.';
  }
  return t ? t.slice(0, 200) : 'Invalid response from server';
}

function prismApiRootPrefix() {
  if (typeof window !== 'undefined' && window.location && window.location.origin) {
    return window.location.origin + (API_BASE.startsWith('/') ? API_BASE : '/' + API_BASE);
  }
  return API_BASE;
}

function prismIsSessionExpiredError(err) {
  const m = err && err.message ? String(err.message) : '';
  return /session expired/i.test(m);
}

async function prismRefreshCsrf() {
  try {
    const res = await fetch(prismApiRootPrefix() + '/auth.php?action=session', {
      credentials: 'include',
      headers: prismCsrfHeaders(),
    });
    const data = await res.json();
    if (data && data.csrf_token) prismRememberCsrf(data.csrf_token);
    return data;
  } catch (e) {
    return null;
  }
}

async function prismEnsureCsrf() {
  if (__prismCsrfSynced && __prismCsrf) return;
  await prismRefreshCsrf();
}

function prismFormWithCsrf(formData) {
  const fd = new FormData();
  if (__prismCsrf) fd.append('csrf_token', __prismCsrf);
  if (!formData || typeof formData.forEach !== 'function') return fd;
  formData.forEach(function (value, key) {
    if (key === 'csrf_token') return;
    if (value instanceof File) fd.append(key, value, value.name);
    else fd.append(key, value);
  });
  return fd;
}

async function apiCall(endpoint, action, method = 'GET', body = null, _retried) {
  if (method && method !== 'GET') await prismEnsureCsrf();
  const url = `${prismApiRootPrefix()}/${endpoint}.php?action=${action}`;
  const payload = body && typeof body === 'object' ? Object.assign({}, body) : body;
  if (payload && method !== 'GET' && __prismCsrf && payload.csrf_token == null) {
    payload.csrf_token = __prismCsrf;
  }
  const opts = {
    method,
    headers: Object.assign({ 'Content-Type': 'application/json' }, prismCsrfHeaders()),
    credentials: 'include',
  };
  if (payload && method !== 'GET') opts.body = JSON.stringify(payload);
  try {
    const res  = await fetch(url, opts);
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch (parseErr) {
      throw new Error(prismFriendlyApiParseError(text));
    }
    if (data.csrf_token) prismRememberCsrf(data.csrf_token);
    if (data.error) throw new Error(data.error);
    if (!res.ok) throw new Error(data.error || 'The page could not load this. Refresh and try again.');
    return data;
  } catch (e) {
    if (!_retried && method !== 'GET' && prismIsSessionExpiredError(e)) {
      __prismCsrfSynced = false;
      await prismRefreshCsrf();
      return apiCall(endpoint, action, method, body, true);
    }
    console.error(`[PRISM API] ${endpoint}/${action}:`, e.message);
    throw e;
  }
}

async function apiGet(endpoint, action, params = {}) {
  let url = `${prismApiRootPrefix()}/${endpoint}.php?action=${action}`;
  for (const [k,v] of Object.entries(params)) url += `&${k}=${encodeURIComponent(v)}`;
  const res  = await fetch(url, { credentials: 'include', headers: prismCsrfHeaders() });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch (parseErr) {
    throw new Error(prismFriendlyApiParseError(text));
  }
  if (data.csrf_token) prismRememberCsrf(data.csrf_token);
  if (data.error) throw new Error(data.error);
  if (!res.ok) throw new Error(data.error || 'The page could not load this. Refresh and try again.');
  return data;
}

function prismDueEndMs(dateStr, timeStr) {
  if (!dateStr) return null;
  let t = timeStr != null && String(timeStr).trim() !== '' ? String(timeStr).trim() : '23:59:59';
  if (t && /^\d{1,2}:\d{2}:\d{2}/.test(t)) t = t.slice(0, 8);
  if (/^\d{2}:\d{2}$/.test(t)) t += ':00';
  const ms = new Date(dateStr + 'T' + t).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function prismIsPastDue(dateStr, timeStr) {
  const end = prismDueEndMs(dateStr, timeStr);
  if (end === null) return false;
  return Date.now() > end;
}

function prismLocalDateStr(date) {
  var d = date || new Date();
  var m = d.getMonth() + 1;
  var day = d.getDate();
  return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
}

function prismPageSettle(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms || 700); });
}

function prismCopyWorkGate(item) {
  var reopen = item && (item.reopen_json != null ? item.reopen_json : item.reopen);
  if (typeof reopen === 'string') {
    try { reopen = JSON.parse(reopen || '{}'); } catch (e) { reopen = {}; }
  }
  if (!reopen || typeof reopen !== 'object') reopen = {};
  return {
    closed: !!(item && item.closed != null && String(item.closed) !== '' && String(item.closed) !== '0'),
    sections: Array.isArray(reopen.sections) ? reopen.sections.map(function (s) { return String(s).trim(); }).filter(Boolean) : [],
    students: Array.isArray(reopen.students) ? reopen.students.map(function (s) { return String(s); }) : [],
  };
}

function prismWorkLockReason(item) {
  if (!item) return '';
  var gate = prismCopyWorkGate(item);
  var due = item.due || item.due_date || '';
  var past = !!(due && prismIsPastDue(due, item.due_time || ''));
  if (!gate.closed && !past) return '';
  var me = '';
  var section = '';
  try {
    me = sessionStorage.getItem('prism_user_id') || '';
    section = String(sessionStorage.getItem('prism_section') || '').trim();
  } catch (e) {}
  if (me && gate.students.some(function (id) { return String(id) === String(me); })) return '';
  if (section && gate.sections.some(function (s) { return s === section; })) return '';
  return gate.closed ? 'closed' : 'deadline';
}

function prismTeacherGateControls(kind, item, people) {
  var gate = prismCopyWorkGate(item);
  var id = String(item.id || '');
  var safe = id.replace(/[^A-Za-z0-9_-]/g, '');
  var sections = [];
  (people || []).forEach(function (person) {
    var section = String(person.section || '').trim();
    if (section && sections.indexOf(section) < 0) sections.push(section);
  });
  sections.sort();
  var bits = [];
  if (gate.sections.length) bits.push('open for ' + gate.sections.join(', '));
  if (gate.students.length) {
    var names = gate.students.map(function (sid) {
      var person = (people || []).find(function (row) { return String(row.id) === String(sid); });
      return person && person.name ? person.name : sid;
    });
    bits.push('open for ' + names.join(', '));
  }
  var secOpts = '<option value="">Choose a section</option>' + sections.map(function (section) {
    return '<option value="' + prismEscAttr(section) + '">' + prismEscHtml(section) + '</option>';
  }).join('');
  var stuOpts = '<option value="">Choose a student</option>' + (people || []).map(function (person) {
    var label = (person.name || person.id || 'Student') + (person.section ? ' · ' + person.section : '');
    return '<option value="' + prismEscAttr(person.id || '') + '">' + prismEscHtml(label) + '</option>';
  }).join('');
  var state = gate.closed ? 'Closed' : 'Open';
  var status = state + (bits.length ? ' · ' + bits.join(' · ') : '');
  var main = gate.closed
    ? '<div class="work-gate-actions">'
      + '<button type="button" title="Open for everyone" onclick=\'prismSetWorkGate(' + JSON.stringify(kind) + ',' + JSON.stringify(id) + ',"open")\'>Open for everyone</button>'
      + '<div class="work-gate-line"><select id="gate-sec-' + safe + '" aria-label="Section" title="Choose a section">' + secOpts + '</select>'
      + '<button type="button" title="Open for the section you chose" onclick=\'prismSetWorkGate(' + JSON.stringify(kind) + ',' + JSON.stringify(id) + ',"section", document.getElementById("gate-sec-' + safe + '").value)\'>Open for section</button></div>'
      + '<div class="work-gate-line"><select id="gate-stu-' + safe + '" aria-label="Student" title="Choose a student">' + stuOpts + '</select>'
      + '<button type="button" title="Open for the student you chose" onclick=\'prismSetWorkGate(' + JSON.stringify(kind) + ',' + JSON.stringify(id) + ',"student", document.getElementById("gate-stu-' + safe + '").value)\'>Open for student</button></div>'
      + '</div>'
    : '<div class="work-gate-actions"><button type="button" title="Close this for students" onclick=\'prismSetWorkGate(' + JSON.stringify(kind) + ',' + JSON.stringify(id) + ',"close")\'>Close</button></div>';
  return '<div class="work-gate"><p class="work-gate-state">' + prismEscHtml(status) + '</p>' + main + '</div>';
}

async function prismSetWorkGate(kind, id, mode, value) {
  if ((mode === 'section' || mode === 'student') && !String(value || '').trim()) {
    alert(mode === 'section' ? 'Choose a section.' : 'Choose a student.');
    return;
  }
  var body = { id: id, mode: mode };
  if (mode === 'section') body.section = value;
  if (mode === 'student') body.student_id = value;
  var api = kind === 'quiz' ? PrismQuizzes : PrismAssignments;
  try {
    var res = await api.setGate(body);
    if (typeof window.__prismAfterWorkGate === 'function') window.__prismAfterWorkGate(kind, id, res || {});
  } catch (e) {
    alert((e && e.message) || 'Could not update that item.');
  }
}

function prismFormatDueLine(dateStr, timeStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T12:00:00');
  const ds = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  let tRaw = timeStr != null && String(timeStr).trim() !== '' ? String(timeStr).trim() : '';
  if (tRaw && /^\d{1,2}:\d{2}:\d{2}/.test(tRaw)) tRaw = tRaw.slice(0, 8);
  if (!tRaw) return ds + ' · end of day';
  const m = tRaw.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return ds + ' · ' + tRaw;
  let hh = parseInt(m[1], 10);
  const mm = m[2];
  const am = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 || 12;
  return ds + ' · ' + h12 + ':' + mm + ' ' + am;
}

function prismFormatAssignmentDue(dateStr, timeStr) {
  if (!dateStr) return '';
  var t = timeStr != null ? String(timeStr).trim() : '';
  if (t) return prismFormatDueLine(dateStr, t);
  const d = new Date(dateStr + 'T12:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function prismOpenSubjectEditor(cls, onSaved) {
  if (!cls || !cls.id) return;
  var old = document.getElementById('subject-edit');
  if (old) old.remove();
  var colors = ['#7c3aed', '#0d9488', '#2563eb', '#d97706', '#be123c', '#15803d', '#0f766e', '#6d28d9'];
  var chosen = /^#[0-9a-fA-F]{6}$/.test(String(cls.color || '')) ? String(cls.color).toLowerCase() : '#7c3aed';
  var overlay = document.createElement('div');
  overlay.id = 'subject-edit';
  overlay.className = 'subject-edit';
  overlay.innerHTML = '<form class="subject-edit-sheet">'
    + '<h2>Edit subject</h2>'
    + '<label>Subject name<input name="subject" maxlength="120" required></label>'
    + '<label>Course code<input name="course_code" maxlength="40" placeholder="Optional, such as IT 301"></label>'
    + '<label>Join code<input name="code" maxlength="12" autocapitalize="characters" spellcheck="false"></label>'
    + '<div class="subject-edit-colors"></div>'
    + '<p class="subject-edit-msg" role="status"></p>'
    + '<div class="subject-edit-actions"><button type="button" class="subject-edit-cancel">Cancel</button><button type="submit" class="subject-edit-save">Save</button></div>'
    + '</form>';
  var form = overlay.querySelector('form');
  form.subject.value = cls.subject || '';
  form.course_code.value = cls.course_code || '';
  form.code.value = cls.code || '';
  var swatches = overlay.querySelector('.subject-edit-colors');
  colors.forEach(function (color) {
    var dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'subject-edit-dot' + (color === chosen ? ' is-on' : '');
    dot.style.background = color;
    dot.setAttribute('aria-label', 'Color ' + color);
    dot.onclick = function () {
      chosen = color;
      swatches.querySelectorAll('.subject-edit-dot').forEach(function (el) { el.classList.toggle('is-on', el === dot); });
    };
    swatches.appendChild(dot);
  });
  function shut() { overlay.remove(); }
  overlay.querySelector('.subject-edit-cancel').onclick = shut;
  overlay.addEventListener('click', function (ev) { if (ev.target === overlay) shut(); });
  form.onsubmit = function (ev) {
    ev.preventDefault();
    var msg = overlay.querySelector('.subject-edit-msg');
    var save = overlay.querySelector('.subject-edit-save');
    var subject = String(form.subject.value || '').trim();
    var course = String(form.course_code.value || '').trim();
    var code = String(form.code.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!subject) { msg.textContent = 'Subject name is required.'; return; }
    if (code.length < 4) { msg.textContent = 'The join code needs at least 4 letters or numbers.'; return; }
    msg.textContent = '';
    if (typeof prismSetBusy === 'function') prismSetBusy(save, true, 'Saving…');
    PrismClasses.update({
      class_id: cls.id,
      subject: subject,
      course_code: course,
      code: code,
      color: chosen
    }).then(function (data) {
      var next = {
        subject: (data && data.subject) || subject,
        course_code: (data && data.course_code) || course,
        code: (data && data.code) || code,
        color: (data && data.color) || chosen
      };
      shut();
      if (typeof onSaved === 'function') onSaved(next);
    }).catch(function (err) {
      msg.textContent = (err && err.message) ? err.message : 'Could not save this subject.';
      if (typeof prismSetBusy === 'function') prismSetBusy(save, false);
    });
  };
  document.body.appendChild(overlay);
  form.subject.focus();
}

function prismTeacherClassLabel(c) {
  if (!c) return '';
  return String(c.subject || '').trim() || 'Class';
}

const PRISM_MAX_FILE_BYTES = 15 * 1024 * 1024;
const PRISM_UPLOAD_EXTS = [
  'pdf', 'ppt', 'pptx', 'doc', 'docx', 'xls', 'xlsx', 'txt',
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp',
  'mp4', 'webm', 'mov', 'ogg', 'ogv', 'zip',
];

function prismFileExt(name) {
  return (String(name || '').split('.').pop() || '').toLowerCase();
}

function prismGuessMimeFromName(name) {
  const ext = prismFileExt(name);
  const map = {
    pdf: 'application/pdf',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    bmp: 'image/bmp',
    txt: 'text/plain;charset=utf-8',
    mp4: 'video/mp4',
    webm: 'video/webm',
    ogg: 'video/ogg',
    ogv: 'video/ogg',
    mov: 'video/quicktime',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    zip: 'application/zip',
  };
  return map[ext] || '';
}

function prismAllowedUploadExt(name) {
  return PRISM_UPLOAD_EXTS.indexOf(prismFileExt(name)) >= 0;
}

function prismNormalizeHttpUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (/^(javascript|data|file|vbscript):/i.test(s)) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.href;
  } catch (e) {
    return '';
  }
}

function prismExtractFirstUrl(text) {
  const m = String(text || '').match(/https?:\/\/[^\s<>"']+|www\.[^\s<>"']+/i);
  if (!m) return '';
  return prismNormalizeHttpUrl(m[0]);
}

function prismLinkifyHtml(text) {
  const esc = typeof prismEscHtml === 'function' ? prismEscHtml(text) : String(text || '');
  return esc.replace(/(https?:\/\/[^\s<]+|www\.[^\s<]+)/gi, function (raw) {
    const href = prismNormalizeHttpUrl(raw.replace(/&amp;/g, '&'));
    if (!href) return raw;
    const attr = typeof prismEscAttr === 'function' ? prismEscAttr(href) : href;
    return '<a href="' + attr + '" target="_blank" rel="noopener">' + raw + '</a>';
  });
}

function prismMaterialHttpUrl(it) {
  if (!it || !it.url) return '';
  const s = String(it.url).trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s) || /^www\./i.test(s)) return prismNormalizeHttpUrl(s);
  return '';
}

function prismMaterialKind(mime, fileName, type) {
  const t = String(type || '').toLowerCase();
  if (t === 'video') return 'video';
  if (t === 'link') return 'link';
  const m = String(mime || '').toLowerCase();
  const ext = prismFileExt(fileName);
  if (m === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (m.indexOf('image/') === 0 || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].indexOf(ext) >= 0) return 'image';
  if (m.indexOf('video/') === 0 || ['mp4', 'webm', 'mov', 'ogg', 'ogv'].indexOf(ext) >= 0) return 'video-file';
  if (['ppt', 'pptx'].indexOf(ext) >= 0 || m.indexOf('powerpoint') >= 0 || m.indexOf('presentation') >= 0) return 'ppt';
  return 'file';
}

function prismMaterialIcon(kind) {
  const icons = {
    pdf: 'PDF',
    image: 'IMG',
    'video-file': 'VID',
    video: 'VID',
    ppt: 'PPT',
    link: 'URL',
    file: 'FILE',
  };
  return icons[kind] || 'FILE';
}

function prismMaterialKindLabel(kind) {
  const labels = {
    pdf: 'PDF',
    image: 'Image',
    'video-file': 'Video',
    video: 'Video link',
    ppt: 'Presentation',
    link: 'Link',
    file: 'File',
  };
  return labels[kind] || 'File';
}

function prismCloseFilePreview() {
  const el = document.getElementById('prism-file-preview');
  if (el) el.remove();
}

function prismDownloadNamed(url, fileName) {
  const name = fileName || 'download';
  if (String(url || '').indexOf('data:') === 0) {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return;
  }
  fetch(url, { credentials: 'same-origin' })
    .then((r) => {
      if (!r.ok) throw new Error('missing');
      return r.blob();
    })
    .then((blob) => {
      const u = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = u;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 2000);
    })
    .catch(() => {
      alert('This file could not be downloaded.');
    });
}

function prismOfficeExt(name) {
  const ext = prismFileExt(name);
  return ext === 'docx' || ext === 'pptx';
}

function prismXmlLocal(node) {
  return (node && (node.localName || node.nodeName || '')).replace(/^.*:/, '');
}

function prismXmlChildren(el, local) {
  const out = [];
  if (!el) return out;
  for (let i = 0; i < el.childNodes.length; i++) {
    const node = el.childNodes[i];
    if (node.nodeType === 1 && prismXmlLocal(node) === local) out.push(node);
  }
  return out;
}

function prismXmlText(el) {
  let text = '';
  if (!el) return text;
  for (let i = 0; i < el.childNodes.length; i++) {
    const node = el.childNodes[i];
    if (node.nodeType !== 1) continue;
    const name = prismXmlLocal(node);
    if (name === 't') text += node.textContent || '';
    else if (name === 'tab') text += '\t';
    else if (name === 'br' || name === 'cr') text += '\n';
    else text += prismXmlText(node);
  }
  return text;
}

function prismDocxHtml(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const body = doc.getElementsByTagName('w:body')[0] || doc.getElementsByTagName('body')[0];
  if (!body) return '';
  const blocks = [];
  for (let i = 0; i < body.childNodes.length; i++) {
    const node = body.childNodes[i];
    if (node.nodeType !== 1) continue;
    const name = prismXmlLocal(node);
    if (name === 'p') {
      const text = prismXmlText(node);
      blocks.push('<p>' + (text.trim() ? prismEscHtml(text) : '&nbsp;') + '</p>');
    } else if (name === 'tbl') {
      const rows = prismXmlChildren(node, 'tr').map(function (row) {
        const cells = prismXmlChildren(row, 'tc').map(function (cell) {
          return '<td>' + prismEscHtml(prismXmlText(cell)) + '</td>';
        }).join('');
        return '<tr>' + cells + '</tr>';
      }).join('');
      if (rows) blocks.push('<table>' + rows + '</table>');
    }
  }
  return blocks.join('');
}

function prismPptxHtml(files) {
  const names = Object.keys(files).filter(function (name) {
    return /^ppt\/slides\/slide\d+\.xml$/i.test(name);
  }).sort(function (a, b) {
    return (parseInt(a.replace(/\D/g, ''), 10) || 0) - (parseInt(b.replace(/\D/g, ''), 10) || 0);
  });
  return names.map(function (name, index) {
    const xml = new TextDecoder().decode(files[name]);
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const bits = [];
    const nodes = doc.getElementsByTagName('*');
    for (let i = 0; i < nodes.length; i++) {
      if (prismXmlLocal(nodes[i]) !== 't') continue;
      const text = String(nodes[i].textContent || '').trim();
      if (text) bits.push(text);
    }
    if (!bits.length) return '';
    return '<h3>Slide ' + (index + 1) + '</h3>' + bits.map(function (text) {
      return '<p>' + prismEscHtml(text) + '</p>';
    }).join('');
  }).join('');
}

async function prismZipEntries(buffer, want) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let eocd = -1;
  const scan = Math.max(0, bytes.length - 22 - 65535);
  for (let i = bytes.length - 22; i >= scan; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0 || typeof DecompressionStream !== 'function') return {};
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const files = {};
  for (let n = 0; n < count && offset + 46 <= bytes.length; n++) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const compSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    offset += 46 + nameLen + extraLen + commentLen;
    if (!want(name) || localOffset + 30 > bytes.length) continue;
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const comp = bytes.subarray(dataStart, dataStart + compSize);
    let out = null;
    if (method === 0) out = comp;
    else if (method === 8) {
      const stream = new Blob([comp]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      out = new Uint8Array(await new Response(stream).arrayBuffer());
    }
    if (out) files[name] = out;
  }
  return files;
}

var prismScriptLoads = {};
function prismVendorSrc(file) {
  var prefix = '';
  try {
    var path = window.location.pathname || '';
    prefix = /\.html$/i.test(path) ? path.replace(/[^/]+$/, '') : path.replace(/[^/]*$/, '');
  } catch (e) { prefix = ''; }
  return prefix + 'vendor/' + file;
}
function prismLoadScript(src) {
  if (prismScriptLoads[src]) return prismScriptLoads[src];
  prismScriptLoads[src] = new Promise(function (resolve, reject) {
    var s = document.createElement('script');
    s.src = src;
    s.onload = function () { resolve(); };
    s.onerror = function () {
      delete prismScriptLoads[src];
      reject(new Error('viewer'));
    };
    document.head.appendChild(s);
  });
  return prismScriptLoads[src];
}
function prismPreviewIsDark() {
  return document.documentElement.getAttribute('data-theme') === 'dark';
}
async function prismRenderDocxFile(url, host) {
  await prismLoadScript(prismVendorSrc('jszip.min.js'));
  await prismLoadScript(prismVendorSrc('docx-preview.min.js'));
  if (!window.JSZip || !window.docx || typeof window.docx.renderAsync !== 'function') throw new Error('viewer');
  var response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new Error('missing');
  var blob = await response.blob();
  host.textContent = '';
  host.className = 'prism-doc-file';
  await window.docx.renderAsync(blob, host, null, {
    className: 'docx',
    inWrapper: true,
    breakPages: true,
    ignoreWidth: false,
    ignoreHeight: false,
    useBase64URL: true,
    renderHeaders: true,
    renderFooters: true,
    renderFootnotes: true,
    renderEndnotes: true
  });
}
async function prismOfficePreviewHtml(url, fileName) {
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new Error('missing');
  const buffer = await response.arrayBuffer();
  const ext = prismFileExt(fileName);
  const files = await prismZipEntries(buffer, function (name) {
    if (ext === 'docx') return name === 'word/document.xml';
    return /^ppt\/slides\/slide\d+\.xml$/i.test(name);
  });
  if (ext === 'docx' && files['word/document.xml']) {
    return prismDocxHtml(new TextDecoder().decode(files['word/document.xml']));
  }
  if (ext === 'pptx') return prismPptxHtml(files);
  return '';
}

function prismShowFilePreview(url, mime, fileName) {
  prismCloseFilePreview();
  const name = fileName || 'File';
  const dark = prismPreviewIsDark();
  const ink = dark ? '#f3f4f6' : '#111827';
  const paper = dark ? '#161222' : '#fff';
  const line = dark ? '#3f2a55' : '#e5e7eb';
  const type = mime && mime !== 'application/octet-stream' ? mime : (typeof prismGuessMimeFromName === 'function' ? prismGuessMimeFromName(name) : '');
  const preview = typeof prismCanPreviewInBrowser === 'function' && prismCanPreviewInBrowser(type, name);
  const kind = typeof prismMaterialKind === 'function' ? prismMaterialKind(type, name, 'file') : 'file';
  const overlay = document.createElement('div');
  overlay.id = 'prism-file-preview';
  if (dark) overlay.classList.add('is-dark');
  overlay.style.cssText = 'position:fixed;inset:0;z-index:12000;background:' + (dark ? 'rgba(6,8,16,.78)' : 'rgba(15,23,42,.62)') + ';display:flex;align-items:center;justify-content:center;padding:1.2rem;';
  const box = document.createElement('div');
  box.className = 'prism-preview-box';
  box.style.cssText = 'background:' + paper + ';border-radius:16px;width:min(920px,100%);max-height:90vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.28);';
  const bar = document.createElement('div');
  bar.className = 'prism-preview-bar';
  bar.style.cssText = 'display:flex;align-items:center;gap:.6rem;padding:.85rem 1rem;border-bottom:1px solid ' + line + ';background:' + paper + ';color:' + ink + ';-webkit-text-fill-color:' + ink + ';';
  const title = document.createElement('div');
  title.textContent = name;
  title.style.cssText = 'flex:1;min-width:0;font-weight:800;font-size:.95rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:inherit;-webkit-text-fill-color:inherit;';
  const dl = document.createElement('button');
  dl.type = 'button';
  dl.className = 'prism-preview-dl';
  dl.textContent = 'Download';
  dl.style.cssText = 'border:none;background:#7c3aed;color:#fff;-webkit-text-fill-color:#fff;border-radius:10px;padding:.45rem .85rem;font-weight:800;cursor:pointer;';
  dl.addEventListener('click', () => prismDownloadNamed(url, name));
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'prism-preview-close';
  close.textContent = 'Close';
  close.style.cssText = 'border:1px solid ' + (dark ? '#4c3a62' : '#d1d5db') + ';background:' + (dark ? '#2a2438' : '#fff') + ';color:' + ink + ';-webkit-text-fill-color:' + ink + ';border-radius:10px;padding:.45rem .85rem;font-weight:700;cursor:pointer;';
  close.addEventListener('click', prismCloseFilePreview);
  bar.appendChild(title);
  bar.appendChild(dl);
  bar.appendChild(close);
  const body = document.createElement('div');
  body.className = 'prism-preview-body';
  body.style.cssText = 'padding:1rem;overflow:auto;background:' + (dark ? '#0e0c14' : '#f8fafc') + ';min-height:180px;';
  if (preview && (kind === 'image' || /^image\//i.test(type))) {
    const img = document.createElement('img');
    img.src = url;
    img.alt = name;
    img.style.cssText = 'max-width:100%;max-height:70vh;display:block;margin:0 auto;border-radius:8px;';
    body.appendChild(img);
  } else if (preview && (kind === 'video-file' || /^video\//i.test(type))) {
    const video = document.createElement('video');
    video.src = url;
    video.controls = true;
    video.style.cssText = 'width:100%;max-height:70vh;background:#0f172a;border-radius:8px;';
    body.appendChild(video);
  } else if (preview) {
    const frame = document.createElement('iframe');
    frame.src = url;
    frame.title = name;
    frame.style.cssText = 'width:100%;height:70vh;border:0;background:#fff;border-radius:8px;';
    body.appendChild(frame);
  } else if (prismFileExt(name) === 'docx') {
    const host = document.createElement('div');
    host.className = 'prism-doc-file';
    host.textContent = 'Opening the document…';
    host.style.cssText = 'text-align:center;padding:1.5rem 1rem;color:' + ink + ';-webkit-text-fill-color:' + ink + ';';
    body.appendChild(host);
    prismRenderDocxFile(url, host).then(function () {
      if (!document.body.contains(host)) return;
      host.style.cssText = '';
    }).catch(function () {
      if (!document.body.contains(host)) return;
      host.textContent = 'This document could not be opened here. Use Download to open the original file.';
    });
  } else if (prismOfficeExt(name)) {
    const note = document.createElement('div');
    note.className = 'prism-doc-view';
    note.textContent = 'Opening the document…';
    body.appendChild(note);
    prismOfficePreviewHtml(url, name).then(function (html) {
      if (!document.body.contains(body)) return;
      if (!html || !String(html).replace(/<[^>]+>/g, '').trim()) {
        note.textContent = 'This document has no text to show here. Use Download to open the original file.';
        return;
      }
      note.innerHTML = html;
    }).catch(function () {
      if (!document.body.contains(body)) return;
      note.textContent = 'This document could not be opened here. Use Download to open the original file.';
    });
  } else {
    const note = document.createElement('p');
    note.textContent = 'This file opens from the Download button. Excel and zip files stay as downloads after you look at this window.';
    note.style.cssText = 'margin:1.5rem auto;max-width:36rem;text-align:center;color:' + ink + ';-webkit-text-fill-color:' + ink + ';line-height:1.5;';
    body.appendChild(note);
  }
  box.appendChild(bar);
  box.appendChild(body);
  overlay.appendChild(box);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) prismCloseFilePreview();
  });
  document.body.appendChild(overlay);
}

function prismOpenMaterialUrl(url, mime, fileName) {
  if (!url) return;
  let abs = typeof prismResolveUploadUrl === 'function' ? prismResolveUploadUrl(url) : url;
  if (!abs) abs = url;
  if (!/^https?:\/\//i.test(abs) && abs.indexOf('data:') !== 0) {
    if (abs.charAt(0) === '/') {
      abs = (window.location.origin || '') + abs;
    } else {
      try {
        abs = new URL(abs, window.location.href).href;
      } catch (e) {
        abs = url;
      }
    }
  }
  try {
    const absUrl = new URL(abs, window.location.href);
    if (absUrl.origin !== window.location.origin && /^https?:$/i.test(absUrl.protocol)) {
      window.open(absUrl.href, '_blank', 'noopener');
      return;
    }
  } catch (e) { /* same-origin or data URL */ }
  prismShowFilePreview(abs, mime || '', fileName || '');
}

function prismVideoEmbedFromUrl(pageUrl) {
  if (!pageUrl || typeof pageUrl !== 'string') return null;
  const s = pageUrl.trim();
  let m;
  if ((m = s.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/))) {
    return { type: 'youtube', embed: 'https://www.youtube.com/embed/' + m[1] };
  }
  if ((m = s.match(/[?&]v=([a-zA-Z0-9_-]{11})/))) {
    return { type: 'youtube', embed: 'https://www.youtube.com/embed/' + m[1] };
  }
  if ((m = s.match(/youtube\.com\/embed\/([a-zA-Z0-9_-]{11})/))) {
    return { type: 'youtube', embed: 'https://www.youtube.com/embed/' + m[1] };
  }
  if ((m = s.match(/youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/))) {
    return { type: 'youtube', embed: 'https://www.youtube.com/embed/' + m[1] };
  }
  if ((m = s.match(/vimeo\.com\/(?:video\/)?(\d+)/))) {
    return { type: 'vimeo', embed: 'https://player.vimeo.com/video/' + m[1] };
  }
  return null;
}

function prismCanPreviewInBrowser(mime, fileName) {
  const ext = prismFileExt(fileName);
  if (['pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'txt', 'html', 'htm', 'mp4', 'webm', 'mov', 'ogg', 'ogv'].indexOf(ext) >= 0) return true;
  if (mime && /^image\//.test(mime)) return true;
  if (mime === 'application/pdf') return true;
  if (mime && /^text\//.test(mime)) return true;
  if (mime && /^video\/(mp4|webm|ogg|quicktime)/.test(mime)) return true;
  return false;
}

/** JSON-encode a value for use inside a single-quoted onclick='...' attribute (file names may contain apostrophes). */
function prismJsArg(value) {
  return JSON.stringify(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e');
}

function prismEscAttr(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function prismEscHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function prismAppRootPrefix() {
  if (typeof API_BASE === 'string' && API_BASE) {
    return String(API_BASE).replace(/\/api\/?$/, '');
  }
  return '';
}

/** Turn a stored upload path into a URL that works whether Prism is at /prism or site root. */
function prismResolveUploadUrl(path) {
  if (!path) return '';
  let s = String(path);
  if (s.indexOf('data:') === 0) return s;
  if (/^https?:\/\//i.test(s)) {
    try {
      const abs = new URL(s, window.location.href);
      if (abs.pathname.indexOf('/uploads/') !== -1) {
        s = abs.pathname;
      } else {
        return s;
      }
    } catch (e) {
      return s;
    }
  }
  const root = prismAppRootPrefix();
  if (s.indexOf('/prism/uploads/') === 0) {
    s = '/uploads/' + s.slice('/prism/uploads/'.length);
  } else if (s.indexOf('uploads/') === 0) {
    s = '/' + s;
  }
  const uploadAt = s.indexOf('/uploads/');
  if (uploadAt !== -1) {
    const stored = s.slice(uploadAt);
    const api = (typeof API_BASE === 'string' && API_BASE) ? API_BASE.replace(/\/$/, '') : ((root || '') + '/api');
    return (window.location.origin || '') + api + '/file.php?path=' + encodeURIComponent(stored);
  }
  if (s.charAt(0) === '/') return (window.location.origin || '') + s;
  try {
    return new URL(s, window.location.href).href;
  } catch (e) {
    return s;
  }
}

function prismSafeAvatarUrl(avatar) {
  const s = String(avatar || '');
  if (s.indexOf('data:image/') === 0) return s;
  if (/^https?:\/\//i.test(s)) return s;
  if (s.charAt(0) === '/' || s.indexOf('uploads/') === 0) return prismResolveUploadUrl(s);
  return '';
}

function prismPersonHasAvatar(person) {
  if (!person) return false;
  const flag = person.has_avatar;
  return flag === 1 || flag === true || flag === '1';
}

function prismPersonAvatarSrc(person) {
  const direct = prismSafeAvatarUrl(person && person.avatar);
  if (direct) return direct;
  const id = person && (person.id || person.user_id) ? String(person.id || person.user_id) : '';
  if (!id || !prismPersonHasAvatar(person)) return '';
  const root = typeof prismApiRootPrefix === 'function' ? prismApiRootPrefix() : 'api';
  return root + '/profile.php?action=avatar&user_id=' + encodeURIComponent(id);
}

function prismAvatarFallback(img) {
  if (!img || !img.getAttribute) return;
  const initial = img.getAttribute('data-av-fallback');
  if (initial == null) return;
  const span = document.createElement('span');
  span.className = img.className;
  span.textContent = initial || '?';
  if (img.parentNode) img.parentNode.replaceChild(span, img);
}
if (typeof document !== 'undefined') {
  document.addEventListener('error', function (e) {
    const img = e.target;
    if (img && img.tagName === 'IMG') prismAvatarFallback(img);
  }, true);
}

function prismRosterAvatarHtml(person, sizePx) {
  const size = sizePx || 30;
  const name = String((person && (person.name || person.id)) || '?');
  const initial = name.charAt(0).toUpperCase();
  const src = prismPersonAvatarSrc(person);
  const box = 'width:' + size + 'px;height:' + size + 'px;border-radius:50%;flex-shrink:0;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;';
  if (src) {
    return '<span class="student-avatar" style="' + box + 'padding:0;background:#e5e7eb;"><img src="' + prismEscAttr(src) + '" alt="" data-av-fallback="' + prismEscAttr(initial) + '" style="width:100%;height:100%;object-fit:cover;display:block;"/></span>';
  }
  return '<span class="student-avatar" style="' + box + '">' + prismEscHtml(initial) + '</span>';
}

function prismMapStudentRow(s) {
  return {
    id: s && s.id,
    name: (s && s.name) || '',
    section: (s && s.section) || '',
    avatar: (s && s.avatar) || '',
    has_avatar: prismPersonHasAvatar(s) ? 1 : 0,
  };
}

async function apiForm(endpoint, action, formData, _retried) {
  await prismEnsureCsrf();
  const payload = prismFormWithCsrf(formData);
  const url = `${prismApiRootPrefix()}/${endpoint}.php?action=${action}`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: prismCsrfHeaders(),
      body: payload,
    });
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch (parseErr) {
      throw new Error(prismFriendlyApiParseError(text));
    }
    if (data.csrf_token) prismRememberCsrf(data.csrf_token);
    if (data.error) throw new Error(data.error);
    if (!res.ok) throw new Error(data.error || 'The page could not load this. Refresh and try again.');
    return data;
  } catch (e) {
    if (!_retried && prismIsSessionExpiredError(e)) {
      __prismCsrfSynced = false;
      await prismRefreshCsrf();
      return apiForm(endpoint, action, formData, true);
    }
    console.error(`[PRISM API] ${endpoint}/${action}:`, e.message);
    throw e;
  }
}

// ══════════════════════════════════════════════════════
//  AUTH
// ══════════════════════════════════════════════════════
function prismPaintTopbarAvatar(profile) {
  const tb = document.getElementById('topbar-avatar');
  if (!tb) return;
  const name = (profile && profile.name) || sessionStorage.getItem('prism_user_name') || '';
  const initial = String(name || 'U').charAt(0).toUpperCase();
  const src = prismPersonAvatarSrc(profile);
  if (src) {
    tb.innerHTML = '<img src="' + prismEscAttr(src) + '" data-av-fallback="' + prismEscAttr(initial) + '" style="width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;" alt=""/>';
    return;
  }
  tb.textContent = initial;
}

function prismCacheUserProfile(user) {
  if (!user || !user.id) return;
  let prev = {};
  try {
    prev = JSON.parse(localStorage.getItem('prism_profile_' + user.id) || '{}');
  } catch (e) { /* ignore */ }
  const next = Object.assign({}, prev);
  if (user.name != null) next.name = user.name;
  if (Object.prototype.hasOwnProperty.call(user, 'has_avatar')) next.has_avatar = prismPersonHasAvatar(user) ? 1 : 0;
  if (user.id) next.id = user.id;
  if (Object.prototype.hasOwnProperty.call(user, 'avatar')) {
    const incoming = user.avatar || '';
    if (user.avatarPending) {
      next.avatar = incoming || prev.avatar || '';
      next.avatarPending = true;
    } else if (prev.avatarPending && prev.avatar && prev.avatar !== incoming) {
      next.avatar = prev.avatar;
      next.avatarPending = true;
    } else {
      next.avatar = incoming;
      next.avatarPending = false;
    }
  }
  try {
    localStorage.setItem('prism_profile_' + user.id, JSON.stringify(next));
  } catch (e) { /* keep the previous photo if this one cannot be stored */ }
  prismPaintTopbarAvatar(next);
}

const PrismAuth = {
  async login(id, password, role, email, remember) {
    const data = await apiCall('auth', 'login', 'POST', { id, password, role, email: email || '', remember: !!remember });
    sessionStorage.setItem('prism_logged_in', 'true');
    sessionStorage.setItem('prism_user_id',   data.id);
    sessionStorage.setItem('prism_user_name', data.name);
    sessionStorage.setItem('prism_role',      data.role);
    sessionStorage.setItem('prism_section',   data.section || '');
    prismStoreAdminAccess(data);
    prismCacheUserProfile({ id: data.id, name: data.name, avatar: data.avatar });
    return data;
  },

  async logout() {
    try {
      await apiCall('auth', 'logout', 'POST');
    } catch (e) { /* still leave the page */ }
    try { sessionStorage.clear(); } catch (e2) { /* ignore */ }
    if (typeof prismRememberClear === 'function') prismRememberClear();
    window.location.href = 'login.html';
  },

  async checkSession() {
    const data = await apiGet('auth', 'session');
    if (data.loggedIn && data.user) {
      sessionStorage.setItem('prism_logged_in', 'true');
      sessionStorage.setItem('prism_user_id',   data.user.id);
      sessionStorage.setItem('prism_user_name', data.user.name);
      sessionStorage.setItem('prism_role',      data.user.role);
      sessionStorage.setItem('prism_section',   data.user.section || '');
      prismStoreAdminAccess(data.user);
      prismCacheUserProfile(data.user);
    }
    return data;
  },

};

// ══════════════════════════════════════════════════════
//  CLASSES
// ══════════════════════════════════════════════════════
const PrismRoster = {
  async catalog() {
    return await apiGet('roster', 'catalog');
  },
  async sections(filters) {
    filters = filters || {};
    return await apiGet('roster', 'sections', {
      college: filters.college || '',
      program: filters.program || '',
      school_year: filters.school_year || ''
    });
  },
  async list(q, status, page, filters) {
    filters = filters || {};
    return await apiGet('roster', 'list', {
      q: q || '',
      status: status || '',
      page: page || 1,
      college: filters.college || '',
      program: filters.program || '',
      year: filters.year || '',
      section: filters.section || '',
      school_year: filters.school_year || ''
    });
  },
  async add(row) {
    return await apiCall('roster', 'add', 'POST', row);
  },
  async update(row) {
    return await apiCall('roster', 'update', 'POST', row);
  },
  async listTeachers(q, college, page) {
    return await apiGet('roster', 'teacher_list', { q: q || '', college: college || '', page: page || 1 });
  },
  async addTeacher(row) {
    return await apiCall('roster', 'teacher_add', 'POST', row);
  },
  async updateTeacher(row) {
    return await apiCall('roster', 'teacher_update', 'POST', row);
  },
  async removeTeacher(id) {
    return await apiCall('roster', 'teacher_delete', 'POST', { id: id });
  },
  async listAdmins(q, type, page) {
    return await apiGet('roster', 'admin_list', { q: q || '', type: type || '', page: page || 1 });
  },
  async addAdmin(row) {
    return await apiCall('roster', 'admin_add', 'POST', row);
  },
  async updateAdmin(row) {
    return await apiCall('roster', 'admin_update', 'POST', row);
  },
  async removeAdmin(id) {
    return await apiCall('roster', 'admin_delete', 'POST', { id: id });
  },
  async preview(file) {
    const fd = new FormData();
    fd.append('file', file);
    return await apiForm('roster', 'preview', fd);
  },
  async import(file) {
    const fd = new FormData();
    fd.append('file', file);
    return await apiForm('roster', 'import', fd);
  },
  async regenerate(idNumber) {
    return await apiCall('roster', 'regenerate', 'POST', { id_number: idNumber });
  },
  async revoke(idNumber) {
    return await apiCall('roster', 'revoke', 'POST', { id_number: idNumber });
  },
  async remove(idNumber) {
    return await apiCall('roster', 'delete', 'POST', { id_number: idNumber });
  },
};

const PrismClasses = {
  async getMyClasses() {
    const data = await apiGet('classes', 'mine');
    return data.classes || [];
  },
  async cover(class_id) {
    const data = await apiGet('classes', 'cover', { class_id });
    return data.cover || '';
  },
  async create(subject, color, course_code) {
    return await apiCall('classes', 'create', 'POST', { subject, color, course_code: course_code || '' });
  },
  async update(fields) {
    return await apiCall('classes', 'update', 'POST', fields || {});
  },
  async join(code) {
    return await apiCall('classes', 'join', 'POST', { code });
  },
  async leave(class_id) {
    return await apiCall('classes', 'leave', 'POST', { class_id });
  },
  async getStudents(class_id, opts) {
    const params = { class_id };
    if (opts && opts.avatars) params.avatars = '1';
    const data = await apiGet('classes', 'students', params);
    return data.students || [];
  },
  async getMembers(class_id) {
    const data = await apiGet('classes', 'students', { class_id: class_id });
    return {
      teacher: data.teacher || null,
      students: data.students || [],
    };
  },
  async delete(class_id) {
    return await apiCall('classes', 'delete', 'DELETE', { class_id });
  },
  async style(class_id, look) {
    look = look || {};
    return await apiCall('classes', 'style', 'POST', {
      class_id: class_id,
      color: look.color || '',
      cover: look.cover || '',
    });
  },
};

// ══════════════════════════════════════════════════════
//  POSTS
// ══════════════════════════════════════════════════════
const PrismPosts = {
  async get(class_id) {
    const data = await apiGet('content', 'get_posts', { class_id });
    return data.posts || [];
  },
  async add(post) {
    return await apiCall('content', 'add_post', 'POST', post);
  },
  async delete(id) {
    return await apiCall('content', 'delete_post', 'POST', { id });
  },
};

// ══════════════════════════════════════════════════════
//  MATERIALS
// ══════════════════════════════════════════════════════
const PrismMaterials = {
  async get(class_id) {
    const data = await apiGet('content', 'get_materials', { class_id });
    return data.materials || [];
  },
  async add(mat) {
    const files = [];
    if (mat && Array.isArray(mat.files)) {
      mat.files.forEach(function (f) { if (f instanceof File) files.push(f); });
    }
    if (mat && mat.file instanceof File) files.push(mat.file);
    const urls = [];
    if (mat && Array.isArray(mat.urls)) {
      mat.urls.forEach(function (u) { if (u) urls.push(String(u)); });
    } else if (mat && mat.url) {
      urls.push(String(mat.url));
    }
    if (files.length) {
      const fd = new FormData();
      fd.append('class_id', mat.class_id || '');
      fd.append('title', mat.title || '');
      fd.append('type', mat.type || 'file');
      fd.append('url', urls[0] || '');
      fd.append('urls', JSON.stringify(urls));
      fd.append('desc', mat.desc || '');
      if (mat.target_section != null && mat.target_section !== '') {
        fd.append('target_section', mat.target_section);
      }
      files.forEach(function (f) { fd.append('files[]', f, f.name); });
      return await apiForm('content', 'add_material', fd);
    }
    const payload = Object.assign({}, mat || {});
    delete payload.file;
    delete payload.files;
    payload.urls = urls;
    payload.url = urls[0] || '';
    return await apiCall('content', 'add_material', 'POST', payload);
  },
  async delete(id) {
    return await apiCall('content', 'delete_material', 'POST', { id });
  },
};

// ══════════════════════════════════════════════════════
//  ASSIGNMENTS
// ══════════════════════════════════════════════════════
const PrismAssignments = {
  async get(class_id) {
    const data = await apiGet('content', 'get_assignments', { class_id });
    return data.assignments || [];
  },
  async add(asgn) {
    if (asgn && asgn.file instanceof File) {
      const fd = new FormData();
      fd.append('class_id', asgn.class_id || '');
      fd.append('title', asgn.title || '');
      fd.append('type', asgn.type || 'written');
      fd.append('instructions', asgn.instructions || '');
      fd.append('pts', asgn.pts != null ? String(asgn.pts) : '0');
      if (asgn.due) fd.append('due', asgn.due);
      if (asgn.due_time) fd.append('due_time', asgn.due_time);
      if (asgn.target_section != null && asgn.target_section !== '') {
        fd.append('target_section', asgn.target_section);
      }
      if (asgn.attach_url) fd.append('attach_url', asgn.attach_url);
      fd.append('file', asgn.file, asgn.file.name);
      return await apiForm('content', 'add_assignment', fd);
    }
    return await apiCall('content', 'add_assignment', 'POST', asgn);
  },
  async delete(id) {
    return await apiCall('content', 'delete_assignment', 'POST', { id });
  },
  async setGate(body) {
    return await apiCall('content', 'work_gate', 'POST', body);
  },
};

// ══════════════════════════════════════════════════════
//  SUBMISSIONS
// ══════════════════════════════════════════════════════
const PrismSubmissions = {
  async getAll(assignment_id) {
    const data = await apiGet('content', 'get_submissions', { assignment_id });
    return data.submissions || [];
  },
  async getMine(assignment_id, class_id) {
    const data = await apiGet('content', 'get_my_submission', { assignment_id, class_id });
    return data.submission;
  },
  async getMineForClass(class_id) {
    const data = await apiGet('content', 'get_my_submissions', { class_id });
    return data.submissions || [];
  },
  async grade(assignment_id, student_id, score) {
    return await apiCall('content', 'grade_submission', 'POST', {
      assignment_id: assignment_id,
      student_id: student_id,
      score: score
    });
  },
  async submit(submission) {
    const files = submission && Array.isArray(submission.files)
      ? submission.files.filter(function (f) { return f instanceof File; })
      : (submission && submission.file instanceof File ? [submission.file] : []);
    if (files.length) {
      const fd = new FormData();
      fd.append('assignment_id', submission.assignment_id || '');
      fd.append('class_id', submission.class_id || '');
      fd.append('note', submission.note || '');
      fd.append('link_url', submission.link_url || '');
      files.forEach(function (f) {
        fd.append('files[]', f, f.name);
      });
      return await apiForm('content', 'submit', fd);
    }
    return await apiCall('content', 'submit', 'POST', submission);
  },
  async unsubmit(body) {
    return await apiCall('content', 'unsubmit', 'POST', body);
  },
};

const PrismWork = {
  async notices(opts) {
    opts = opts || {};
    const data = await apiGet('content', 'teacher_notices', opts.week ? { week: '1' } : {});
    return data.notices || [];
  },
  async seen(id) {
    return await apiCall('content', 'seen_teacher_notices', 'POST', { id: id || 0 });
  },
};

if (typeof window !== 'undefined') {
  window.PrismSubmissions = PrismSubmissions;
  window.PrismAssignments = PrismAssignments;
  window.PrismWork = PrismWork;
}

// ══════════════════════════════════════════════════════
//  QUIZZES
// ══════════════════════════════════════════════════════
const PrismNotebooks = {
  async get() {
    const data = await apiGet('notebooks', 'get');
    return data.notebooks || [];
  },
  async save(notebooks) {
    return await apiCall('notebooks', 'save', 'POST', { notebooks: notebooks || [] });
  },
};

const PrismQuizzes = {
  async get(class_id, opts) {
    const params = { class_id: class_id };
    if (opts && opts.brief) params.brief = '1';
    const data = await apiGet('quizzes', 'get', params);
    return data.quizzes || [];
  },
  async getOne(id) {
    const data = await apiGet('quizzes', 'get', { id: id });
    return data.quiz || null;
  },
  async getMine(opts) {
    const params = (opts && opts.brief) ? { brief: '1' } : {};
    const data = await apiGet('quizzes', 'get_mine', params);
    return data.quizzes || [];
  },
  async save(quiz) {
    return await apiCall('quizzes', 'save', 'POST', quiz);
  },
  async uploadImage(file) {
    const fd = new FormData();
    fd.append('image', file, file.name);
    return await apiForm('quizzes', 'upload_image', fd);
  },
  async delete(id) {
    return await apiCall('quizzes', 'delete', 'DELETE', { id });
  },
  async setGate(body) {
    return await apiCall('quizzes', 'work_gate', 'POST', body);
  },
  async getScores(quiz_id) {
    const data = await apiGet('quizzes', 'get_scores', { quiz_id });
    return data.scores || data.score;
  },
  async getMyScores() {
    const data = await apiGet('quizzes', 'get_my_scores');
    if (data.detail) {
      try { localStorage.setItem('prism_quiz_teacher_detail', JSON.stringify(data.detail)); } catch (e) { /* keep the score map */ }
    }
    return data.scores || {};
  },
  async submitScore(quiz_id, score, answers) {
    return await apiCall('quizzes', 'submit_score', 'POST', { quiz_id, score, answers });
  },
  async reviewScore(quiz_id, student_id, item_scores) {
    return await apiCall('quizzes', 'review_score', 'POST', { quiz_id, student_id, item_scores });
  },
  async log(quiz_id, type, detail) {
    return await apiCall('quizzes', 'log', 'POST', { quiz_id, type, detail });
  },
  async getLog(quiz_id) {
    const data = await apiGet('quizzes', 'get_log', { quiz_id });
    return data.log || [];
  },
};

// ══════════════════════════════════════════════════════
//  RECORDS
// ══════════════════════════════════════════════════════
const PrismRecords = {
  async get(class_id, session_date = '') {
    const data = await apiGet('content', 'get_records', { class_id, session_date });
    return data.records || [];
  },
  async getSessionDates(class_id) {
    const data = await apiGet('content', 'get_session_dates', { class_id });
    return data.dates || [];
  },
  async save(record) {
    return await apiCall('content', 'save_record', 'POST', record);
  },
  async myStatus() {
    const data = await apiGet('records', 'my_status');
    return data.records || [];
  },
  async gradeAlerts() {
    const data = await apiGet('records', 'grade_alerts');
    return data.alerts || [];
  },
  async getSheet(classId, studentId, kind) {
    return await apiGet('records', 'sheet', { class_id: classId, student_id: studentId, kind: kind });
  },
  async saveSheet(classId, studentId, kind, payload) {
    return await apiCall('records', 'save_sheet', 'POST', {
      class_id: classId,
      student_id: studentId,
      kind: kind,
      payload: payload,
    });
  },
  async listCors(filters) {
    filters = filters || {};
    const data = await apiGet('records', 'cors', {
      school_year: filters.school_year || '',
      semester: filters.semester || '',
      q: filters.q || ''
    });
    return { cors: data.cors || [], years: data.years || [], capped: !!data.capped };
  },
  async getCor(id) {
    const data = await apiGet('records', 'cor', { id: id });
    return data.cor;
  },
  async sendCor(body) {
    return await apiCall('records', 'send_cor', 'POST', body);
  },
  async deleteCor(id) {
    return await apiCall('records', 'delete_cor', 'POST', { id: id });
  },
  async corRoster(schoolYear) {
    const data = await apiGet('records', 'cor_roster', schoolYear ? { school_year: schoolYear } : {});
    return {
      schoolYear: data.school_year || '',
      currentSchoolYear: data.current_school_year || '',
      offset: data.offset || 0,
      sections: data.sections || [],
    };
  },
  async corStudents() {
    const data = await apiGet('records', 'cor_students');
    return data.students || [];
  },
  async setCorEnrollment(body) {
    return await apiCall('records', 'cor_roster_set', 'POST', body);
  },
};

const PrismLessons = {
  async list(classId) {
    const data = await apiGet('lessons', 'list', { class_id: classId });
    return data.lessons || [];
  },
  async save(fields) {
    const fd = new FormData();
    fd.append('class_id', fields.class_id || '');
    fd.append('title', fields.title || '');
    fd.append('lesson_date', fields.lesson_date || '');
    fd.append('plan', fields.plan || '');
    (fields.files || []).forEach(function (file) {
      if (file instanceof File) fd.append('files[]', file, file.name);
    });
    return await apiForm('lessons', 'save', fd);
  },
  async remove(id) {
    return await apiCall('lessons', 'delete', 'POST', { id: id });
  },
};

// ══════════════════════════════════════════════════════
//  PROFILE
// ══════════════════════════════════════════════════════
const PrismProfile = {
  async get(user_id = '') {
    const data = await apiGet('profile', 'get', user_id ? { user_id } : {});
    return data.profile;
  },
  async peek(user_id) {
    const data = await apiGet('profile', 'peek', { user_id: user_id });
    return data.card || null;
  },
  async save(profile) {
    return await apiCall('profile', 'save', 'POST', profile);
  },
  async changePassword(old_password, new_password) {
    return await apiCall('profile', 'change_password', 'POST', { old_password, new_password });
  },
};

// ══════════════════════════════════════════════════════
//  EVENTS
// ══════════════════════════════════════════════════════
const PrismEvents = {
  async get() {
    const data = await apiGet('profile', 'get_events');
    return data.events || [];
  },
  async save(event) {
    return await apiCall('profile', 'save_event', 'POST', event);
  },
  async delete(id) {
    return await apiCall('profile', 'delete_event', 'DELETE', { id });
  },
};

// ══════════════════════════════════════════════════════
//  ADMIN
// ══════════════════════════════════════════════════════
const PrismAdmin = {
  async getAllUsers() {
    const data = await apiGet('profile', 'get_all_users');
    return data.users || [];
  },
  async deleteUser(id) {
    return await apiCall('profile', 'delete_user', 'POST', { id });
  },
  async setUserEmail(id, email) {
    return await apiCall('profile', 'set_user_email', 'POST', { id, email });
  },
  async getAnnouncements(opts) {
    opts = opts || {};
    const params = {};
    if (opts.manage) params.manage = '1';
    if (opts.week) params.week = '1';
    const data = await apiGet('profile', 'get_announcements', params);
    return data.announcements || [];
  },
  async setAdminPerms(id, permissions) {
    return await apiCall('profile', 'set_admin_perms', 'POST', { id, permissions });
  },
  async addAnnouncement(ann) {
    return await apiCall('profile', 'add_announcement', 'POST', ann);
  },
};

const PrismSecurity = {
  async bootstrap() {
    return await apiGet('security', 'bootstrap');
  },
  async log() {
    const data = await apiGet('security', 'log');
    return data.rows || [];
  },
  async saveAccess(body) {
    return await apiCall('security', 'save_access', 'POST', body);
  },
  async saveRole(body) {
    return await apiCall('security', 'save_role', 'POST', body);
  },
  async deleteRole(id) {
    return await apiCall('security', 'delete_role', 'POST', { id });
  },
  async savePolicy(body) {
    return await apiCall('security', 'save_policy', 'POST', body);
  },
};

// ══════════════════════════════════════════════════════
//  AUTH GUARD
// ══════════════════════════════════════════════════════
let __prismAuthPromise = null;

function prismCachedSessionUser() {
  const id = sessionStorage.getItem('prism_user_id') || '';
  const role = sessionStorage.getItem('prism_role') || '';
  if (!id || !role) return null;
  return {
    id: id,
    name: sessionStorage.getItem('prism_user_name') || id,
    role: role,
    section: sessionStorage.getItem('prism_section') || '',
  };
}

async function prismAuthGuard(allowedRoles = []) {
  try {
    const cached = prismCachedSessionUser();
    const cachedOk = !!(cached && (!allowedRoles.length || allowedRoles.includes(cached.role)));
    if (!__prismAuthPromise) {
      __prismAuthPromise = PrismAuth.checkSession();
    }
    if (cachedOk) {
      __prismAuthPromise.then(function (data) {
        if (!data || !data.loggedIn || !data.user) window.location.replace('login.html');
      }).catch(function () {});
      return cached;
    }
    let data;
    try {
      data = await __prismAuthPromise;
    } catch (e) {
      __prismAuthPromise = null;
      try {
        __prismAuthPromise = PrismAuth.checkSession();
        data = await __prismAuthPromise;
      } catch (e2) {
        const cached = prismCachedSessionUser();
        if (cached) return cached;
        window.location.replace('login.html');
        return null;
      }
    }
    const loggedIn = data && data.loggedIn;
    const user = data && data.user;
    if (!loggedIn || !user) {
      window.location.replace('login.html');
      return null;
    }
    if (allowedRoles.length && !allowedRoles.includes(user.role)) {
      const home = user.role === 'teacher' ? 'teacher.html' : user.role === 'admin' ? 'admin.html' : 'index.html';
      window.location.replace(home);
      return null;
    }
    return user;
  } catch (e) {
    __prismAuthPromise = null;
    const cached = prismCachedSessionUser();
    if (cached) return cached;
    window.location.replace('login.html');
    return null;
  }
}

var PRISM_BANNER_COLORS = ['#1e1b2e','#064e3b','#0f766e','#0d9488','#1d4ed8','#7c3aed','#be123c','#9a3412','#1e293b','#0e7490'];

function prismHexParts(hex) {
  var h = String(hex || '').replace('#', '');
  if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
  if (!/^[0-9a-f]{6}$/i.test(h)) return [124, 58, 237];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function prismHexShift(hex, amt) {
  return '#' + prismHexParts(hex).map(function (n) {
    var v = Math.max(0, Math.min(255, n + amt));
    return v.toString(16).padStart(2, '0');
  }).join('');
}

function prismPatternFill(hex, seed) {
  var raw = String(hex || '');
  var base = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw) ? raw : '#7c3aed';
  var wash = 'linear-gradient(155deg,' + prismHexShift(base, 48) + ',' + prismHexShift(base, 0) + ' 48%,' + prismHexShift(base, -78) + ')';
  var patterns = [
    'repeating-linear-gradient(135deg, rgba(255,255,255,.32) 0 2px, transparent 2px 10px)',
    'radial-gradient(circle, rgba(255,255,255,.5) 1.3px, transparent 1.6px) 0 0 / 12px 12px',
    'repeating-linear-gradient(180deg, rgba(255,255,255,.26) 0 8px, transparent 8px 18px)',
    'repeating-linear-gradient(45deg, rgba(255,255,255,.28) 0 1px, transparent 1px 10px), repeating-linear-gradient(-45deg, rgba(255,255,255,.28) 0 1px, transparent 1px 10px)',
    'repeating-linear-gradient(115deg, rgba(255,255,255,.3) 0 7px, transparent 7px 14px)',
    'radial-gradient(circle at 86% 16%, rgba(255,255,255,.42), transparent 28%), repeating-linear-gradient(135deg, rgba(255,255,255,.24) 0 2px, transparent 2px 11px)'
  ];
  var n = 0;
  String(seed || base).split('').forEach(function (ch) { n = ((n * 33) + ch.charCodeAt(0)) >>> 0; });
  return patterns[n % patterns.length] + ',' + wash;
}
var __prismBannerPop = null;

var __prismBannerLegacy = {};

function prismSectionBannerScope(section) {
  var name = String(section || '').trim().replace(/\s+/g, ' ');
  if (!name) return 'section-_';
  var slug = name.toUpperCase().replace(/\s+/g, '_').replace(/[^A-Za-z0-9_-]/g, '');
  if (!slug) slug = '_';
  if (slug.length > 60) slug = slug.slice(0, 60);
  return 'section-' + slug;
}

function prismSectionBannerLegacySuffix(section) {
  var raw = String(section || '').trim();
  if (!raw) raw = '_';
  return encodeURIComponent(raw).replace(/[^A-Za-z0-9_-]/g, '');
}

function prismBannerLookFromRaw(raw) {
  try {
    var data = JSON.parse(raw || 'null');
    if (!data || typeof data !== 'object') return null;
    var color = /^#[0-9a-fA-F]{6}$/.test(data.color || '') ? data.color : '';
    var image = typeof data.image === 'string' && data.image.indexOf('data:image/') === 0 ? data.image : '';
    if (!color && !image) return null;
    return { color: color, image: image };
  } catch (e) {
    return null;
  }
}

/** A section banner used to be stored inside one class. Move the first saved design onto the section. */
function prismAdoptLocalSectionBanner(section) {
  var scope = prismSectionBannerScope(section);
  var suffix = prismSectionBannerLegacySuffix(section);
  __prismBannerLegacy[scope] = suffix;
  var uid = 'local';
  try { uid = sessionStorage.getItem('prism_user_id') || 'local'; } catch (e) { uid = 'local'; }
  var prefix = 'prism_banner_' + uid + '_section-';
  var marker = '-' + suffix;
  var keys = [];
  var best = null;
  for (var i = 0; i < localStorage.length; i++) {
    var key = localStorage.key(i);
    if (!key || key.indexOf(prefix) !== 0 || key.slice(-marker.length) !== marker) continue;
    var classPart = key.slice(prefix.length, key.length - marker.length);
    if (!classPart) continue;
    keys.push(key);
    var look = prismBannerLookFromRaw(localStorage.getItem(key));
    if (look && (!best || (look.image && !best.image))) best = look;
  }
  var current = prismBannerRead(scope);
  if (!current && best) {
    prismBannerWrite(scope, best);
    current = prismBannerRead(scope);
  }
  if (current) {
    keys.forEach(function (key) {
      try { localStorage.removeItem(key); } catch (e) { /* the shared copy is already kept */ }
    });
  }
  return scope;
}

function prismBannerKey(scope) {
  var uid = '';
  try { uid = sessionStorage.getItem('prism_user_id') || ''; } catch (e) { uid = ''; }
  return 'prism_banner_' + (uid || 'local') + '_' + String(scope || 'greet').replace(/[^A-Za-z0-9_-]/g, '');
}

function prismBannerRead(scope) {
  try {
    var raw = localStorage.getItem(prismBannerKey(scope));
    if (!raw) return null;
    var data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return null;
    var color = /^#[0-9a-fA-F]{6}$/.test(data.color || '') ? data.color : '';
    var image = typeof data.image === 'string' && data.image.indexOf('data:image/') === 0 ? data.image : '';
    if (!color && !image) return null;
    return { color: color, image: image };
  } catch (e) { return null; }
}

var __prismBannerServer = {};
var __prismBannerGen = {};

function prismBannerWrite(scope, data, skipServer) {
  var key = prismBannerKey(scope);
  if (!skipServer) __prismBannerGen[scope] = (__prismBannerGen[scope] || 0) + 1;
  try {
    if (!data || (!data.color && !data.image)) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify({ color: data.color || '', image: data.image || '' }));
  } catch (e) { /* this browser may refuse a large photo; the account copy still saves */ }
  if (skipServer) return;
  __prismBannerServer[scope] = data && (data.color || data.image) ? { color: data.color || '', image: data.image || '' } : null;
  prismBannerServerPut(scope, data);
}

function prismBannerServerPut(scope, data) {
  var color = data && data.color ? data.color : '';
  var image = data && data.image ? data.image : '';
  var body = { scope: scope, color: color, image: image };
  if (__prismBannerLegacy[scope]) body.legacy = __prismBannerLegacy[scope];
  return apiCall('profile', 'save_banner', 'POST', body).catch(function () {
    return null;
  });
}

function prismBannerServerGet(scope) {
  var cached = __prismBannerServer[scope];
  if (cached && cached.__promise) return cached.__promise;
  if (cached && cached.__pending !== true && (cached.color || cached.image)) return Promise.resolve(cached);
  var gen = __prismBannerGen[scope] || 0;
  var params = { scope: scope };
  if (__prismBannerLegacy[scope]) params.legacy = __prismBannerLegacy[scope];
  var promise = apiGet('profile', 'banner', params).then(function (res) {
    var banner = res && res.banner;
    var saved = banner && (banner.color || banner.image) ? { color: banner.color || '', image: banner.image || '' } : null;
    if ((__prismBannerGen[scope] || 0) !== gen) {
      var newer = __prismBannerServer[scope];
      return newer && (newer.color || newer.image) ? newer : saved;
    }
    __prismBannerServer[scope] = saved;
    if (saved) prismBannerWrite(scope, saved, true);
    return saved;
  }).catch(function () {
    if ((__prismBannerGen[scope] || 0) === gen) __prismBannerServer[scope] = null;
    return null;
  });
  __prismBannerServer[scope] = { __pending: true, __promise: promise };
  return promise;
}

var __prismPeekCache = {};
var __prismPeekCard = null;
var __prismPeekToken = 0;
var __prismPeekHideTimer = 0;
var __prismPeekReplacing = false;
var __prismPeekWatch = false;

function prismPeekClip(text) {
  var clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= 160) return clean;
  return clean.slice(0, 157).replace(/\s+\S*$/, '') + '…';
}

function prismCancelPeekHide() {
  clearTimeout(__prismPeekHideTimer);
}

function prismSchedulePeekHide() {
  prismCancelPeekHide();
  __prismPeekHideTimer = setTimeout(prismHidePeoplePeek, 140);
}

function prismHidePeoplePeek() {
  prismCancelPeekHide();
  __prismPeekToken++;
  if (__prismPeekCard) {
    __prismPeekCard.remove();
    __prismPeekCard = null;
  }
}

function prismWatchPeoplePeek() {
  if (__prismPeekWatch) return;
  __prismPeekWatch = true;
  window.addEventListener('scroll', prismHidePeoplePeek, true);
  document.addEventListener('pointerdown', function (ev) {
    if (!__prismPeekCard) return;
    var target = ev.target;
    if (target && target.closest && (target.closest('.people-peek') || target.closest('[data-peek-bound="1"]'))) return;
    prismHidePeoplePeek();
  });
}

function prismPlacePeoplePeek(anchor) {
  if (!__prismPeekCard || !anchor) return;
  var box = anchor.getBoundingClientRect();
  var card = __prismPeekCard;
  var width = card.offsetWidth || 260;
  var height = card.offsetHeight || 160;
  var left = box.left;
  if (left + width > window.innerWidth - 12) left = window.innerWidth - width - 12;
  if (left < 8) left = 8;
  var top = box.bottom + 8;
  if (top + height > window.innerHeight - 8) top = Math.max(8, box.top - height - 8);
  card.style.left = left + 'px';
  card.style.top = top + 'px';
}

function prismPersonPhoto(person, card, anchor) {
  var src = prismPersonAvatarSrc(person);
  if (!src && card) src = prismPersonAvatarSrc({ id: person && person.id, has_avatar: card.has_avatar, avatar: card.avatar });
  if (src) return src;
  return prismPeekPhoto(anchor);
}

function prismPeekPhoto(anchor) {
  var row = anchor && anchor.closest ? anchor.closest('.people-row') : null;
  var img = row && row.querySelector('img.people-av');
  var src = img ? String(img.getAttribute('src') || '') : '';
  if (typeof prismSafeAvatarUrl === 'function') return prismSafeAvatarUrl(src);
  return /^data:image\/|^https?:\/\//i.test(src) ? src : '';
}

function prismPaintPeoplePeek(anchor, person, card) {
  var holding = (anchor && anchor.matches && anchor.matches(':hover'))
    || (__prismPeekCard && __prismPeekCard.matches && __prismPeekCard.matches(':hover'));
  __prismPeekReplacing = true;
  if (holding) prismCancelPeekHide();
  if (__prismPeekCard) {
    __prismPeekCard.remove();
    __prismPeekCard = null;
  }
  var node = document.createElement('div');
  node.className = 'people-peek';
  node.dataset.for = String(person.id || '');
  var banner = document.createElement('div');
  banner.className = 'people-peek-banner';
  var look = card && card.banner;
  var color = (look && /^#[0-9a-fA-F]{6}$/.test(look.color || '')) ? look.color : (person.role === 'teacher' ? '#0d9488' : '#7c3aed');
  var image = look && typeof prismSafeAvatarUrl === 'function' ? prismSafeAvatarUrl(look.image) : '';
  banner.style.backgroundColor = color;
  if (image) {
    var pic = document.createElement('img');
    pic.className = 'people-peek-banner-img';
    pic.alt = '';
    pic.src = image;
    banner.appendChild(pic);
  }
  node.appendChild(banner);
  var body = document.createElement('div');
  body.className = 'people-peek-body';
  var photo = prismPersonPhoto(person, card, anchor);
  if (photo) {
    var av = document.createElement('img');
    av.className = 'people-peek-av';
    av.alt = '';
    av.src = photo;
    body.appendChild(av);
  } else {
    var mark = document.createElement('span');
    mark.className = 'people-peek-av';
    var who = (card && card.name) || person.name || '?';
    mark.textContent = String(who).trim().charAt(0).toUpperCase() || '?';
    body.appendChild(mark);
  }
  var name = document.createElement('div');
  name.className = 'people-peek-name';
  name.textContent = (card && card.name) || person.name || 'Member';
  body.appendChild(name);
  var meta = document.createElement('div');
  meta.className = 'people-peek-meta';
  var role = ((card && card.role) || person.role || '') === 'teacher' ? 'Teacher' : 'Student';
  var section = (card && card.section) || person.section || '';
  meta.textContent = section ? role + ' · ' + section : role;
  body.appendChild(meta);
  var bio = document.createElement('div');
  bio.className = 'people-peek-bio';
  var said = prismPeekClip(card && card.bio);
  bio.textContent = said || (card ? 'No bio yet.' : 'Please wait');
  if (!said) bio.classList.add('is-empty');
  body.appendChild(bio);
  node.appendChild(body);
  node.addEventListener('mouseenter', prismCancelPeekHide);
  node.addEventListener('mouseleave', function () {
    if (__prismPeekReplacing) return;
    prismSchedulePeekHide();
  });
  document.body.appendChild(node);
  __prismPeekCard = node;
  prismPlacePeoplePeek(anchor);
  __prismPeekReplacing = false;
}

function prismProfileSince(value) {
  var raw = String(value || '').trim();
  if (!raw) return '';
  var when = new Date(raw.replace(' ', 'T'));
  if (isNaN(when.getTime())) return '';
  return when.toLocaleDateString(undefined, { year: 'numeric', month: 'long' });
}

function prismOpenPeopleProfile(anchor, person, card) {
  prismHidePeoplePeek();
  var old = document.getElementById('people-profile');
  if (old) old.remove();
  var overlay = document.createElement('div');
  overlay.id = 'people-profile';
  overlay.className = 'people-profile';
  var sheet = document.createElement('div');
  sheet.className = 'people-profile-sheet';
  overlay.appendChild(sheet);
  function paint(data) {
    sheet.textContent = '';
    var look = data && data.banner;
    var color = (look && /^#[0-9a-fA-F]{6}$/.test(look.color || '')) ? look.color : (person.role === 'teacher' ? '#0d9488' : '#7c3aed');
    var banner = document.createElement('div');
    banner.className = 'people-profile-banner';
    banner.style.backgroundColor = color;
    var image = look && typeof prismSafeAvatarUrl === 'function' ? prismSafeAvatarUrl(look.image) : '';
    if (image) {
      var pic = document.createElement('img');
      pic.alt = '';
      pic.src = image;
      banner.appendChild(pic);
    }
    sheet.appendChild(banner);
    var close = document.createElement('button');
    close.type = 'button';
    close.className = 'people-profile-close';
    close.setAttribute('aria-label', 'Close profile');
    close.textContent = 'Close';
    close.addEventListener('click', shut);
    sheet.appendChild(close);
    var body = document.createElement('div');
    body.className = 'people-profile-body';
    var photo = prismPersonPhoto(person, data, anchor);
    if (photo) {
      var av = document.createElement('img');
      av.className = 'people-profile-av';
      av.alt = '';
      av.src = photo;
      body.appendChild(av);
    } else {
      var mark = document.createElement('span');
      mark.className = 'people-profile-av';
      mark.textContent = String((data && data.name) || person.name || '?').trim().charAt(0).toUpperCase() || '?';
      body.appendChild(mark);
    }
    var name = document.createElement('h2');
    name.textContent = (data && data.name) || person.name || 'Member';
    body.appendChild(name);
    var meta = document.createElement('p');
    meta.className = 'people-profile-meta';
    var role = ((data && data.role) || person.role || '') === 'teacher' ? 'Teacher' : 'Student';
    var section = (data && data.section) || person.section || '';
    meta.textContent = section ? role + ' · ' + section : role;
    body.appendChild(meta);
    var since = prismProfileSince(data && data.since);
    if (since) {
      var joined = document.createElement('p');
      joined.className = 'people-profile-since';
      joined.textContent = 'Member since ' + since;
      body.appendChild(joined);
    }
    var bio = document.createElement('p');
    bio.className = 'people-profile-bio';
    var said = String((data && data.bio) || '').trim();
    bio.textContent = said || (data ? 'No bio yet.' : 'Please wait');
    if (!said) bio.classList.add('is-empty');
    body.appendChild(bio);
    sheet.appendChild(body);
  }
  function shut() {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  }
  function onKey(ev) {
    if (ev.key === 'Escape') shut();
  }
  paint(card || __prismPeekCache[String(person.id)] || null);
  overlay.addEventListener('click', function (ev) {
    if (ev.target === overlay) shut();
  });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
  var closer = sheet.querySelector('.people-profile-close');
  if (closer) closer.focus();
  if (card || __prismPeekCache[String(person.id)]) return;
  if (typeof PrismProfile === 'undefined' || !PrismProfile.peek) return;
  PrismProfile.peek(person.id).then(function (next) {
    if (!next || !document.body.contains(overlay)) return;
    __prismPeekCache[String(person.id)] = next;
    paint(next);
  }).catch(function () {
    if (!document.body.contains(overlay)) return;
    var bio = sheet.querySelector('.people-profile-bio');
    if (bio) bio.textContent = 'Profile is unavailable.';
  });
}

function prismShowPeoplePeek(anchor, person) {
  if (!anchor || !person || !person.id) return;
  prismWatchPeoplePeek();
  var token = ++__prismPeekToken;
  var cached = __prismPeekCache[String(person.id)];
  if (cached) {
    prismPaintPeoplePeek(anchor, person, cached);
    return;
  }
  prismPaintPeoplePeek(anchor, person, null);
  var id = String(person.id);
  if (typeof PrismProfile === 'undefined' || !PrismProfile.peek) return;
  PrismProfile.peek(id).then(function (card) {
    if (!card) return;
    __prismPeekCache[id] = card;
    if (token !== __prismPeekToken) return;
    prismPaintPeoplePeek(anchor, person, card);
  }).catch(function () {
    if (token !== __prismPeekToken) return;
    var bio = __prismPeekCard && __prismPeekCard.querySelector('.people-peek-bio');
    if (bio) bio.textContent = 'Profile is unavailable.';
  });
}

function prismBindPeoplePeek(el, person) {
  if (!el || !person || !person.id || el.dataset.peekBound === '1') return;
  el.dataset.peekBound = '1';
  var timer = 0;
  el.addEventListener('mouseenter', function () {
    prismCancelPeekHide();
    clearTimeout(timer);
    timer = setTimeout(function () { prismShowPeoplePeek(el, person); }, 160);
  });
  el.addEventListener('mouseleave', function () {
    clearTimeout(timer);
    prismSchedulePeekHide();
  });
  el.addEventListener('click', function (ev) {
    if (!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) return;
    ev.preventDefault();
    clearTimeout(timer);
    if (__prismPeekCard && __prismPeekCard.dataset.for === String(person.id)) {
      prismHidePeoplePeek();
      return;
    }
    prismShowPeoplePeek(el, person);
  });
}

function prismCoverKey(id) {
  return 'prism_cover_' + String(id || '').replace(/[^A-Za-z0-9_-]/g, '');
}

function prismCoverRecall(id) {
  try {
    var cover = localStorage.getItem(prismCoverKey(id)) || '';
    return cover.indexOf('data:image/') === 0 ? cover : '';
  } catch (e) {
    return '';
  }
}

function prismCoverRemember(id, cover) {
  try {
    if (cover && String(cover).indexOf('data:image/') === 0) localStorage.setItem(prismCoverKey(id), cover);
    else localStorage.removeItem(prismCoverKey(id));
  } catch (e) {
    try { localStorage.removeItem(prismCoverKey(id)); } catch (err) {}
  }
}

function prismHasCoverFlag(row) {
  if (!row) return false;
  if (row.cover && String(row.cover).indexOf('data:image/') === 0) return true;
  return row.has_cover == 1 || row.has_cover === true || row.has_cover === '1';
}

function prismLoadClassCovers(list, onOne) {
  (list || []).forEach(function (cls) {
    const id = cls && (cls.id || cls.class_id || cls.classId);
    if (!id || !prismHasCoverFlag(cls) || prismCoverRecall(id)) return;
    if (typeof PrismClasses === 'undefined' || !PrismClasses.cover) return;
    PrismClasses.cover(id).then(function (cover) {
      if (!cover || String(cover).indexOf('data:image/') !== 0) return;
      prismCoverRemember(id, cover);
      cls.cover = cover;
      if (onOne) onOne(cls, cover);
    }).catch(function () {});
  });
}

function prismCoversWarm(urls) {
  return Promise.all((urls || []).map(function (src) {
    if (!src || String(src).indexOf('data:image/') !== 0) return Promise.resolve();
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = img.onerror = function () { resolve(); };
      img.src = src;
    });
  }));
}

function prismBannerApply(el, saved) {
  if (!el) return;
  if (el.dataset.bannerReady !== '1') {
    el.dataset.bannerReady = '1';
    el.dataset.bannerDefault = el.style.background || '';
  }
  el.style.backgroundSize = '';
  el.style.backgroundPosition = '';
  if (!saved || (!saved.color && !saved.image)) {
    el.style.background = el.dataset.bannerDefault || '';
    return;
  }
  var color = saved.color || '#1e1b2e';
  if (saved.image) {
    var safe = String(saved.image).replace(/["\\()]/g, '');
    el.style.backgroundColor = color;
    el.style.backgroundImage = 'linear-gradient(180deg,rgba(0,0,0,.22) 0%,rgba(0,0,0,.58) 62%,rgba(0,0,0,.78) 100%),url("' + safe + '")';
    el.style.backgroundSize = 'cover';
    el.style.backgroundPosition = 'center';
    el.style.backgroundRepeat = 'no-repeat';
    return;
  }
  el.style.background = color;
}

function prismBannerClose() {
  document.querySelectorAll('.banner-open').forEach(function (node) { node.classList.remove('banner-open'); });
  if (__prismBannerPop) {
    __prismBannerPop.remove();
    __prismBannerPop = null;
  }
}

function prismBannerEncode(file, done) {
  if (!file || !/^image\/(jpeg|png|webp)$/i.test(file.type)) {
    done(new Error('Use a JPG, PNG, or WebP photo.'));
    return;
  }
  if (file.size > 8 * 1024 * 1024) {
    done(new Error('Choose a photo under 8 MB.'));
    return;
  }
  var reader = new FileReader();
  reader.onerror = function () { done(new Error('Could not read that photo.')); };
  reader.onload = function () {
    var img = new Image();
    img.onload = function () {
      var max = 1100;
      var w = img.width;
      var h = img.height;
      if (w > max) { h = Math.round(h * max / w); w = max; }
      var canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      var url = canvas.toDataURL('image/jpeg', 0.72);
      if (url.length > 900000) url = canvas.toDataURL('image/jpeg', 0.5);
      if (url.length > 1200000) { done(new Error('That photo is too large to save.')); return; }
      done(null, url);
    };
    img.onerror = function () { done(new Error('Could not read that photo.')); };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function prismBannerOpen(wrap, el, scope, opts) {
  prismBannerClose();
  opts = opts || {};
  var saved = opts.saved || prismBannerRead(scope) || { color: '', image: '' };
  var pop = document.createElement('div');
  pop.className = 'banner-pop';
  pop.addEventListener('click', function (ev) { ev.stopPropagation(); });
  var label = document.createElement('div');
  label.className = 'banner-pop-label';
  label.textContent = opts.onSave ? 'Card color' : 'Banner color';
  pop.appendChild(label);
  var row = document.createElement('div');
  row.className = 'banner-swatches';
  function prismBannerCommit(next) {
    if (typeof opts.onSave === 'function') {
      var note = pop.querySelector('.banner-pop-msg');
      if (note) note.textContent = 'Saving…';
      Promise.resolve(opts.onSave(next)).then(function () {
        prismBannerClose();
      }).catch(function (err) {
        if (note) note.textContent = (err && err.message) ? err.message : 'Could not save that look.';
      });
      return;
    }
    prismBannerApply(el, next && (next.color || next.image) ? next : null);
    prismBannerWrite(scope, next && (next.color || next.image) ? next : null);
    prismBannerClose();
  }
  PRISM_BANNER_COLORS.forEach(function (hex) {
    var swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.className = 'banner-swatch' + (saved.color === hex && (opts.onSave || !saved.image) ? ' selected' : '');
    swatch.style.background = hex;
    swatch.title = hex;
    swatch.addEventListener('click', function () {
      var keep = (opts.onSave && saved.image) ? saved.image : '';
      prismBannerCommit({ color: hex, image: keep });
    });
    row.appendChild(swatch);
  });
  pop.appendChild(row);
  var upload = document.createElement('label');
  upload.className = 'banner-upload';
  upload.textContent = 'Use a photo';
  var file = document.createElement('input');
  file.type = 'file';
  file.accept = 'image/jpeg,image/png,image/webp';
  file.hidden = true;
  file.addEventListener('change', function () {
    var chosen = file.files && file.files[0];
    var msg = pop.querySelector('.banner-pop-msg');
    prismBannerEncode(chosen, function (err, url) {
      if (err) { if (msg) msg.textContent = err.message; return; }
      var prev = opts.saved || prismBannerRead(scope) || __prismBannerServer[scope] || {};
      if (prev && prev.__pending) prev = {};
      var next = { color: prev.color || saved.color || '#1e1b2e', image: url };
      prismBannerCommit(next);
    });
  });
  upload.appendChild(file);
  pop.appendChild(upload);
  var reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'banner-reset';
  reset.textContent = opts.onSave ? 'Remove photo' : 'Use default';
  reset.addEventListener('click', function () {
    prismBannerCommit(null);
  });
  pop.appendChild(reset);
  var msg = document.createElement('div');
  msg.className = 'banner-pop-msg';
  pop.appendChild(msg);
  wrap.appendChild(pop);
  el.classList.add('banner-open');
  __prismBannerPop = pop;
}

function prismBannerMount(el, scope, opts) {
  if (!el) return;
  opts = opts || {};
  if (opts.saved) prismBannerApply(el, opts.saved);
  else {
    var local = prismBannerRead(scope);
    if (local) prismBannerApply(el, local);
    else {
      prismBannerServerGet(scope).then(function (remote) {
        if (!el.isConnected || !remote) return;
        prismBannerApply(el, remote);
      });
    }
  }
  if (el.querySelector('.banner-custom')) return;
  var wrap = document.createElement('div');
  wrap.className = 'banner-custom';
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'banner-custom-btn';
  btn.setAttribute('aria-label', 'Customize');
  btn.title = 'Customize';
  var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  [
    'm14.622 17.897-10.68-2.913',
    'M18.376 2.622a1 1 0 1 1 3.002 3.002L17.36 9.643a.5.5 0 0 0 0 .707l.944.944a2.41 2.41 0 0 1 0 3.408l-.944.944a.5.5 0 0 1-.707 0L8.354 7.348a.5.5 0 0 1 0-.707l.944-.944a2.41 2.41 0 0 1 3.408 0l.944.944a.5.5 0 0 0 .707 0z',
    'M9 8c-1.804 2.71-3.97 3.46-6.583 3.948a.507.507 0 0 0-.302.819l7.32 8.883a1 1 0 0 0 1.185.204C12.735 20.405 16 16.792 16 15'
  ].forEach(function (d) {
    var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  });
  btn.appendChild(svg);
  btn.addEventListener('click', function (ev) {
    ev.preventDefault();
    ev.stopPropagation();
    if (wrap.querySelector('.banner-pop')) prismBannerClose();
    else prismBannerOpen(wrap, el, scope, opts);
  });
  wrap.appendChild(btn);
  el.appendChild(wrap);
}

document.addEventListener('click', function () { prismBannerClose(); });