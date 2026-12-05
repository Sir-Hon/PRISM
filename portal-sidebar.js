/**
 * PRISM shared sidebar — include after api.js + script.js.
 * Call initSidebar(activePage) after DOMContentLoaded.
 * Logout is bound here so dashboards do not each paste their own handler.
 */
function prismNavIcon(name) {
  var common = 'width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
  var map = {
    home: '<svg ' + common + '><path d="M3 10.5 12 3l9 7.5"/><path d="M5 10v10h14V10"/></svg>',
    calendar: '<svg ' + common + '><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    notes: '<svg ' + common + '><path d="M8 4h8a2 2 0 0 1 2 2v14l-6-3-6 3V6a2 2 0 0 1 2-2z"/></svg>',
    quizzes: '<svg ' + common + '><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8"/><path d="M12 17h.01"/></svg>',
    classes: '<svg ' + common + '><path d="M4 19V6a2 2 0 0 1 2-2h9l5 5v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M15 4v5h5"/></svg>',
    records: '<svg ' + common + '><path d="M8 6h13M8 12h13M8 18h13"/><path d="M4 6h.01M4 12h.01M4 18h.01"/></svg>',
    cor: '<svg ' + common + '><path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5M8 13h8M8 17h5"/></svg>',
    status: '<svg ' + common + '><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3.5h6V6H9zM8 11h8M8 15h5"/></svg>',
    grading: '<svg ' + common + '><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
    plan: '<svg ' + common + '><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M8 7h8M8 11h8M8 15h5"/></svg>',
    users: '<svg ' + common + '><path d="M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="9.5" cy="7" r="3.5"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    security: '<svg ' + common + '><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    dashboard: '<svg ' + common + '><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>',
  };
  return map[name] || '';
}

var ROLE_NAV = {
  student: [
    { page: 'home', href: 'index.html', icon: 'home', label: 'Home' },
    { page: 'status', href: 'status.html', icon: 'status', label: 'Status' },
    { page: 'calendar', href: 'calendar.html', icon: 'calendar', label: 'Calendar' },
    { page: 'notes', href: 'notes.html', icon: 'notes', label: 'Notes' },
    { page: 'quizzes', href: 'quizzes.html', icon: 'quizzes', label: 'Quizzes' },
    { page: 'cor', href: 'cor.html', icon: 'cor', label: 'COR' },
  ],
  teacher: [
    { page: 'home', href: 'teacher.html', icon: 'classes', label: 'My Classes' },
    { page: 'lesson', href: 'lesson.html', icon: 'plan', label: 'Lesson Plan' },
    { page: 'calendar', href: 'calendar.html', icon: 'calendar', label: 'Calendar' },
  ],
  admin: [
    { page: 'home', href: 'admin.html', icon: 'dashboard', label: 'Dashboard', perm: 'dashboard' },
    { page: 'manage', href: 'manage.html', icon: 'security', label: 'Security', perm: 'security' },
    { page: 'roster', href: 'roster.html', icon: 'records', label: 'Roster', perm: 'roster' },
    { page: 'cor', href: 'cor.html', icon: 'cor', label: 'COR', perm: 'cor' },
    { page: 'calendar', href: 'calendar.html', icon: 'calendar', label: 'Calendar', perm: 'calendar' },
  ],
};

function prismSidebarEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function prismSidebarColor(c) {
  return /^#[0-9a-fA-F]{3,8}$/.test(String(c || '')) ? c : '#7c3aed';
}

function diamondSVG(color, size) {
  size = size || 14;
  var fill = prismSidebarColor(color);
  return '<svg class="sidebar-diamond" width="' + size + '" height="' + size + '" viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M7 1L13 7L7 13L1 7Z" fill="' + fill + '" stroke="' + fill + '" stroke-width="0.5" stroke-linejoin="round"/></svg>';
}

function prismGetTheme() {
  try {
    return localStorage.getItem('prism_theme') === 'dark' ? 'dark' : 'light';
  } catch (e) {
    return 'light';
  }
}

function prismApplyTheme(theme) {
  var next = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('prism_theme', next); } catch (e) { /* ignore */ }
  var btn = document.getElementById('prism-theme-toggle');
  if (btn) {
    btn.innerHTML = next === 'dark'
      ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
      : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M21 14.5A8.5 8.5 0 1 1 9.5 3 7 7 0 0 0 21 14.5z"/></svg>';
    btn.title = next === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    btn.setAttribute('aria-label', btn.title);
  }
}

function prismToggleTheme() {
  prismApplyTheme(prismGetTheme() === 'dark' ? 'light' : 'dark');
}

function prismEnsureThemeToggle() {
  var right = document.querySelector('.topbar-right');
  if (!right) return;
  var btn = document.getElementById('prism-theme-toggle');
  if (!btn) {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'prism-theme-toggle';
    btn.className = 'topbar-theme-btn';
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      prismToggleTheme();
    });
    var avatar = document.getElementById('topbar-avatar');
    if (avatar && avatar.parentNode === right) right.insertBefore(btn, avatar);
    else right.appendChild(btn);
  }
  prismApplyTheme(prismGetTheme());
}

function markSidebarClassActive(classId) {
  window.__prismActiveClassId = classId ? String(classId) : '';
  document.querySelectorAll('.sidebar-class-item').forEach(function (btn) {
    if (window.__prismActiveClassId && btn.getAttribute('data-class-id') === window.__prismActiveClassId) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
}

function prismBindLogoutButtons() {
  document.querySelectorAll('button.sidebar-logout').forEach(function (btn) {
    if (btn.dataset.prismLogoutBound === '1') return;
    btn.dataset.prismLogoutBound = '1';
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      if (typeof logout === 'function') logout();
    });
  });
}

function prismAnnSeenKey() {
  var uid = '';
  try { uid = sessionStorage.getItem('prism_user_id') || ''; } catch (e) { uid = ''; }
  return 'prism_ann_seen_' + (uid || 'local');
}

function prismAnnId(row) {
  if (row && row.id != null && String(row.id) !== '') return String(row.id);
  return String((row && (row.created_at || row.date)) || '') + '|' + String((row && row.text) || '').slice(0, 48);
}

function prismAnnSeen() {
  try {
    var raw = JSON.parse(localStorage.getItem(prismAnnSeenKey()) || '[]');
    return Array.isArray(raw) ? raw.map(String) : [];
  } catch (e) { return []; }
}

function prismAnnMarkOne(id) {
  id = String(id || '');
  if (!id) return;
  var seen = prismAnnSeen();
  if (seen.indexOf(id) === -1) seen.unshift(id);
  try { localStorage.setItem(prismAnnSeenKey(), JSON.stringify(seen.slice(0, 80))); } catch (e) { /* ignore */ }
  prismAnnPaintCount(window.__prismAnnRows || []);
  prismBellRefreshCounts();
}

function prismAnnPaintCount(rows) {
  if (rows) window.__prismAnnRows = rows;
  var badge = document.querySelector('#prism-ann-btn .topbar-ann-count');
  if (!badge) return;
  var failing = (window.__prismGradeAlerts || []).length;
  var seen = prismAnnSeen();
  var source = window.__prismAnnRows || [];
  var unread = source.filter(function (row) { return seen.indexOf(prismAnnId(row)) === -1; }).length;
  var work = (window.__prismWorkNotices || []).filter(function (row) { return String(row.seen) !== '1'; }).length;
  var total = unread + work + failing;
  if (!total) { badge.hidden = true; badge.textContent = ''; return; }
  badge.hidden = false;
  badge.textContent = total > 9 ? '9+' : String(total);
}

function prismGradeAckKey() {
  var uid = '';
  try { uid = sessionStorage.getItem('prism_user_id') || ''; } catch (e) { uid = ''; }
  return 'prism_grade_ack_' + uid;
}

function prismGradeAcked() {
  try {
    var raw = JSON.parse(localStorage.getItem(prismGradeAckKey()) || '[]');
    return Array.isArray(raw) ? raw.map(String) : [];
  } catch (e) { return []; }
}

function prismGradeActive(alerts) {
  var acked = prismGradeAcked();
  return (alerts || []).filter(function (row) {
    var id = row && row.id != null ? String(row.id) : '';
    return !id || acked.indexOf(id) === -1;
  });
}

function prismGradeAck(id) {
  id = String(id || '');
  if (!id) return;
  var ids = prismGradeAcked();
  if (ids.indexOf(id) === -1) ids.push(id);
  try { localStorage.setItem(prismGradeAckKey(), JSON.stringify(ids.slice(-80))); } catch (e) { /* the bell still updates for this page */ }
  prismGradeAlertPaint(window.__prismGradeAlertsRaw || []);
  prismBellRefreshCounts();
}

function prismGradeHref(row) {
  var id = row && row.id != null ? String(row.id) : '';
  var classId = row && row.class_id != null ? String(row.class_id) : '';
  if (!classId && id) {
    var parts = id.split(':');
    if ((parts[0] === 'score' || parts[0] === 'exam') && parts[1]) classId = parts[1];
  }
  if (id.indexOf('quiz:') === 0) return 'quizzes.html?quiz=' + encodeURIComponent(id.slice(5));
  if (id === 'gwa') return 'status.html';
  if (id.indexOf('score:') === 0 || id.indexOf('exam:') === 0) {
    return classId ? ('status.html?class=' + encodeURIComponent(classId) + '&tab=assessment') : 'status.html';
  }
  if (id.indexOf('work:') === 0 || classId) {
    return classId ? ('index.html?class=' + encodeURIComponent(classId) + '&tab=work') : 'index.html';
  }
  return 'index.html';
}

function prismGradeItemsHtml(alerts) {
  var acked = prismGradeAcked();
  return (alerts || []).map(function (row) {
    var id = row && row.id != null ? String(row.id) : '';
    var read = id && acked.indexOf(id) !== -1;
    return '<a class="topbar-ann-item' + (read ? ' is-read' : ' is-failing') + '" data-grade-id="' + prismSidebarEsc(id) + '" href="' + prismSidebarEsc(prismGradeHref(row)) + '">'
      + '<div style="font-weight:800;">' + prismSidebarEsc(row.subject || 'Grade')
      + '<span class="topbar-ann-pill' + (read ? '' : ' is-fail') + '">' + prismSidebarEsc(row.pill || 'Below 75%') + '</span></div>'
      + '<div class="topbar-ann-text">' + prismSidebarEsc(row.text || '') + '</div></a>';
  }).join('');
}

function prismGradeAlertPaint(alerts) {
  window.__prismGradeAlertsRaw = alerts || [];
  window.__prismGradeAlerts = prismGradeActive(window.__prismGradeAlertsRaw);
  var btn = document.getElementById('prism-ann-btn');
  if (btn) {
    var failing = window.__prismGradeAlerts.length > 0;
    btn.classList.toggle('is-failing', failing);
    var bellRole = prismBellRole();
    btn.title = failing
      ? 'A score is below 75% or your GWA is above 3.00'
      : (bellRole === 'teacher' || bellRole === 'student' ? 'Notifications' : 'Announcements');
    btn.setAttribute('aria-label', btn.title);
  }
  prismAnnPaintCount(window.__prismAnnRows || []);
}

function prismLoadGradeAlerts(force) {
  var role = '';
  try { role = sessionStorage.getItem('prism_role') || ''; } catch (e) { role = ''; }
  if (role !== 'student' || typeof PrismRecords === 'undefined' || !PrismRecords.gradeAlerts) {
    prismGradeAlertPaint([]);
    return Promise.resolve([]);
  }
  if (!force) {
    try {
      var at = parseInt(sessionStorage.getItem('prism_grade_alerts_at') || '0', 10);
      if (Date.now() - at < 45000) {
        var cached = JSON.parse(sessionStorage.getItem('prism_grade_alerts') || '[]');
        if (Array.isArray(cached)) {
          prismGradeAlertPaint(cached);
          return Promise.resolve(cached);
        }
      }
    } catch (e2) { /* fetch a fresh list */ }
  }
  return PrismRecords.gradeAlerts().then(function (alerts) {
    alerts = alerts || [];
    try {
      sessionStorage.setItem('prism_grade_alerts', JSON.stringify(alerts));
      sessionStorage.setItem('prism_grade_alerts_at', String(Date.now()));
    } catch (e3) { /* the bell still updates for this page */ }
    prismGradeAlertPaint(alerts);
    return alerts;
  }).catch(function () {
    return window.__prismGradeAlerts || [];
  });
}

function prismAnnFill(list, rows) {
  if (!rows.length) {
    list.innerHTML = '<div class="topbar-ann-empty">' + (window.__prismBellWeek ? 'Nothing from the past week.' : 'No announcements yet.') + '</div>';
    return;
  }
  var kinds = { alert: 'Alert', info: 'Info', portal: 'General' };
  var seen = prismAnnSeen();
  list.innerHTML = rows.map(function (row) {
    var when = row.created_at || row.date;
    var date = when ? new Date(when).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
    var who = row.audience && row.audience !== 'everyone' ? (' · ' + (row.audience_label || '')) : '';
    var kind = kinds[row.type] || 'General';
    var id = prismAnnId(row);
    var read = seen.indexOf(id) !== -1;
    return '<div class="topbar-ann-item' + (read ? ' is-read' : '') + '" data-ann-id="' + prismSidebarEsc(id) + '"><div style="font-weight:800;">' + prismSidebarEsc(row.author || 'Admin')
      + '<span class="topbar-ann-pill">' + prismSidebarEsc(kind) + '</span></div>'
      + '<div class="topbar-ann-meta">' + prismSidebarEsc(date + who) + '</div>'
      + '<div class="topbar-ann-text">' + prismSidebarEsc(row.text || '') + '</div></div>';
  }).join('');
}

function prismBellRole() {
  try { return sessionStorage.getItem('prism_role') || ''; } catch (e) { return ''; }
}

function prismWorkWhen(row) {
  if (!row || !row.created_at) return '';
  var at = new Date(String(row.created_at).replace(' ', 'T'));
  if (isNaN(at.getTime())) return '';
  return at.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function prismWorkHref(row) {
  var student = prismBellRole() === 'student';
  var classId = row && row.class_id ? String(row.class_id) : '';
  var ref = row && row.ref_id ? String(row.ref_id) : '';
  var kind = String((row && row.kind) || '');
  var work = String((row && row.work_kind) || '');
  if (student) {
    if (kind === 'quiz' || work === 'quiz') {
      return ref ? ('quizzes.html?quiz=' + encodeURIComponent(ref)) : 'quizzes.html';
    }
    return classId ? ('index.html?class=' + encodeURIComponent(classId) + '&tab=work') : 'index.html';
  }
  if (kind === 'quiz' || kind === 'assignment') {
    var href = 'teacher-class.html?class=' + encodeURIComponent(classId) + '&tab=grades&item=' + encodeURIComponent(ref);
    if (row && row.student_id) href += '&student=' + encodeURIComponent(row.student_id);
    return href;
  }
  return 'teacher-class.html?class=' + encodeURIComponent(classId) + '&tab=classwork';
}

function prismWorkItemsHtml(rows) {
  var student = prismBellRole() === 'student';
  if (!rows.length) {
    var empty = window.__prismBellWeek
      ? 'Nothing from the past week.'
      : (student ? 'No grades yet.' : 'Nothing waiting to be graded.');
    return '<div class="topbar-ann-empty">' + empty + '</div>';
  }
  if (student) {
    return rows.map(function (row) {
      var href = prismWorkHref(row);
      var when = prismWorkWhen(row);
      var meta = [row.subject || '', when].filter(Boolean).join(' · ');
      var read = String(row.seen) === '1';
      return '<a class="topbar-ann-item' + (read ? ' is-read' : '') + '" data-notice-id="' + prismSidebarEsc(row.id) + '" href="' + prismSidebarEsc(href) + '">'
        + '<div style="font-weight:800;">' + prismSidebarEsc((row.title || 'Your work') + ' was graded')
        + '<span class="topbar-ann-pill">' + prismSidebarEsc(row.detail || 'Graded') + '</span></div>'
        + (meta ? '<div class="topbar-ann-meta">' + prismSidebarEsc(meta) + '</div>' : '')
        + '</a>';
    }).join('');
  }
  var pills = { assignment: 'Turned in', quiz: 'Quiz', unsubmit: 'Unsubmitted' };
  return rows.map(function (row) {
    var href = prismWorkHref(row);
    var when = prismWorkWhen(row);
    var verb = row.kind === 'unsubmit' ? 'unsubmitted' : (row.kind === 'quiz' ? 'submitted' : 'turned in');
    var line = (row.student_name || 'A student') + ' ' + verb + ' ' + (row.title || 'work');
    var meta = [row.subject || '', when].filter(Boolean).join(' · ');
    var read = String(row.seen) === '1';
    return '<a class="topbar-ann-item' + (read ? ' is-read' : '') + '" data-notice-id="' + prismSidebarEsc(row.id) + '" href="' + prismSidebarEsc(href) + '">'
      + '<div style="font-weight:800;">' + prismSidebarEsc(line)
      + '<span class="topbar-ann-pill' + (read || row.kind !== 'unsubmit' ? '' : ' is-fail') + '">' + prismSidebarEsc(pills[row.kind] || 'Work') + '</span></div>'
      + (meta ? '<div class="topbar-ann-meta">' + prismSidebarEsc(meta) + '</div>' : '')
      + '</a>';
  }).join('');
}

function prismLoadWorkNotices() {
  var role = prismBellRole();
  if ((role !== 'teacher' && role !== 'student') || typeof PrismWork === 'undefined' || !PrismWork.notices) {
    window.__prismWorkNotices = [];
    prismAnnPaintCount(window.__prismAnnRows || []);
    return Promise.resolve([]);
  }
  var week = !!window.__prismBellWeek;
  return PrismWork.notices(week ? { week: '1' } : {}).then(function (rows) {
    window.__prismWorkNotices = rows || [];
    prismAnnPaintCount(window.__prismAnnRows || []);
    return window.__prismWorkNotices;
  }).catch(function () {
    return window.__prismWorkNotices || [];
  });
}

function prismBellPreferred() {
  var grades = (window.__prismGradeAlerts || []).length;
  var work = (window.__prismWorkNotices || []).filter(function (row) { return String(row.seen) !== '1'; }).length;
  return (grades || work) ? 'grades' : 'announcements';
}

function prismBellShow(which) {
  var mode = which === 'grades' ? 'grades' : 'announcements';
  window.__prismBellFilter = mode;
  var ann = document.getElementById('prism-ann-list');
  var work = document.getElementById('prism-work-list');
  document.querySelectorAll('#prism-ann-filters .topbar-ann-filter').forEach(function (btn) {
    btn.classList.toggle('is-on', btn.getAttribute('data-bell') === mode);
  });
  if (ann) ann.hidden = mode !== 'announcements';
  if (work) work.hidden = mode !== 'grades';
}

function prismBellMarkOneWork(id) {
  id = String(id || '');
  if (!id) return;
  var work = window.__prismWorkNotices || [];
  window.__prismWorkNotices = work.map(function (row) {
    if (String(row.id) !== id) return row;
    var next = {};
    Object.keys(row).forEach(function (key) { next[key] = row[key]; });
    next.seen = 1;
    return next;
  });
  prismAnnPaintCount(window.__prismAnnRows || []);
  prismBellRefreshCounts();
  if (typeof PrismWork !== 'undefined' && PrismWork.seen) PrismWork.seen(id).catch(function () {});
}

function prismBellReveal(which) {
  prismBellShow(which === 'grades' ? 'grades' : 'announcements');
}

function prismBellRefreshCounts() {
  var rows = window.__prismAnnRows || [];
  var seen = prismAnnSeen();
  var unreadAnn = rows.filter(function (row) { return seen.indexOf(prismAnnId(row)) === -1; }).length;
  var alerts = prismGradeActive(window.__prismGradeAlertsRaw || []).length;
  var work = (window.__prismWorkNotices || []).filter(function (row) { return String(row.seen) !== '1'; }).length;
  prismBellCount(document.getElementById('prism-ann-filter-count'), unreadAnn);
  prismBellCount(document.getElementById('prism-grade-filter-count'), alerts + work);
}

function prismBellCount(el, n) {
  if (!el) return;
  if (!n) { el.hidden = true; el.textContent = ''; return; }
  el.hidden = false;
  el.textContent = n > 9 ? '9+' : String(n);
}

function prismOpenAnnouncements(btn) {
  var panel = document.getElementById('prism-ann-panel');
  var list = document.getElementById('prism-ann-list');
  var workList = document.getElementById('prism-work-list');
  if (!panel || !list) return;
  var role = prismBellRole();
  var teacher = role === 'teacher';
  var student = role === 'student';
  var split = teacher || student;
  window.__prismBellHold = false;
  panel.hidden = false;
  var rect = btn.getBoundingClientRect();
  var width = Math.min(380, window.innerWidth - 16);
  panel.style.width = width + 'px';
  panel.style.top = (rect.bottom + 8) + 'px';
  panel.style.left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)) + 'px';
  if (split) prismBellShow(prismBellPreferred());
  list.innerHTML = '<div class="topbar-ann-empty">Loading…</div>';
  if (workList && split) workList.innerHTML = '<div class="topbar-ann-empty">Loading…</div>';
  var weekBtn = document.getElementById('prism-ann-week');
  if (weekBtn) weekBtn.textContent = window.__prismBellWeek ? 'Recent' : 'Past week';
  var load = (typeof PrismAdmin !== 'undefined' && PrismAdmin.getAnnouncements)
    ? PrismAdmin.getAnnouncements(window.__prismBellWeek ? { week: '1' } : {})
    : Promise.resolve([]);
  Promise.all([
    Promise.resolve(load).catch(function () { return null; }),
    prismLoadGradeAlerts(true),
    split ? prismLoadWorkNotices() : Promise.resolve([])
  ]).then(function (pair) {
    if (panel.hidden) return;
    var rows = pair[0];
    var alerts = pair[1] || [];
    var work = pair[2] || [];
    var annCount = 0;
    if (rows === null) {
      list.innerHTML = '<div class="topbar-ann-empty">Announcements could not be loaded.</div>';
    } else {
      rows = rows || [];
      annCount = rows.filter(function (row) { return prismAnnSeen().indexOf(prismAnnId(row)) === -1; }).length;
      window.__prismAnnRows = rows;
      if (rows.length) {
        var hold = document.createElement('div');
        prismAnnFill(hold, rows);
        list.innerHTML = hold.innerHTML;
      } else {
        list.innerHTML = '<div class="topbar-ann-empty">' + (window.__prismBellWeek ? 'Nothing from the past week.' : 'No announcements yet.') + '</div>';
      }
    }
    var gradeCount = 0;
    if (workList && student) {
      var unseenWork = work.filter(function (row) { return String(row.seen) !== '1'; }).length;
      gradeCount = prismGradeActive(alerts).length + unseenWork;
      var graded = prismGradeItemsHtml(alerts);
      if (work.length) graded += prismWorkItemsHtml(work);
      workList.innerHTML = graded || '<div class="topbar-ann-empty">' + (window.__prismBellWeek ? 'Nothing from the past week.' : 'No grades yet.') + '</div>';
    } else if (workList && teacher) {
      gradeCount = work.filter(function (row) { return String(row.seen) !== '1'; }).length;
      workList.innerHTML = prismWorkItemsHtml(work);
    }
    window.__prismAnnReady = rows !== null;
    prismBellCount(document.getElementById('prism-ann-filter-count'), annCount);
    prismBellCount(document.getElementById('prism-grade-filter-count'), gradeCount);
    if (!split) return;
    prismBellReveal(window.__prismBellHold ? window.__prismBellFilter : prismBellPreferred());
  });
}

function prismEnsureAnnouncements() {
  var right = document.querySelector('.topbar-right');
  if (!right || document.getElementById('prism-ann-btn')) return;
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'prism-ann-btn';
  btn.className = 'topbar-ann-btn';
  var bellRole = prismBellRole();
  var bellLabel = bellRole === 'teacher' || bellRole === 'student' ? 'Notifications' : 'Announcements';
  btn.title = bellLabel;
  btn.setAttribute('aria-label', bellLabel);
  btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg><span class="topbar-ann-count" hidden></span>';
  var theme = document.getElementById('prism-theme-toggle');
  if (theme && theme.parentNode === right) right.insertBefore(btn, theme);
  else right.appendChild(btn);
  var panel = document.createElement('div');
  panel.id = 'prism-ann-panel';
  panel.className = 'topbar-ann-panel';
  panel.hidden = true;
  var bellSplit = bellRole === 'teacher' || bellRole === 'student';
  var bellSecond = bellRole === 'teacher' ? 'To be graded' : 'Grades';
  panel.innerHTML = '<div class="topbar-ann-head">' + (bellSplit ? 'Notifications' : 'Announcements') + '</div>'
    + (bellSplit
      ? '<div class="topbar-ann-filters" id="prism-ann-filters">'
        + '<button type="button" class="topbar-ann-filter is-on" data-bell="announcements">Announcements<span class="topbar-ann-filter-count" id="prism-ann-filter-count" hidden></span></button>'
        + '<button type="button" class="topbar-ann-filter" data-bell="grades">' + bellSecond + '<span class="topbar-ann-filter-count" id="prism-grade-filter-count" hidden></span></button>'
        + '</div>'
      : '')
    + '<div id="prism-ann-list"></div>'
    + (bellSplit ? '<div id="prism-work-list" hidden></div>' : '')
    + '<button type="button" class="topbar-ann-week" id="prism-ann-week">Past week</button>';
  document.body.appendChild(panel);
  panel.addEventListener('click', function (e) {
    var week = e.target && e.target.closest ? e.target.closest('.topbar-ann-week') : null;
    if (week) {
      e.preventDefault();
      window.__prismBellWeek = !window.__prismBellWeek;
      window.__prismBellHold = true;
      prismOpenAnnouncements(btn);
      return;
    }
    var filter = e.target && e.target.closest ? e.target.closest('.topbar-ann-filter') : null;
    if (filter) {
      e.preventDefault();
      window.__prismBellHold = true;
      prismBellReveal(filter.getAttribute('data-bell'));
      return;
    }
    var item = e.target && e.target.closest ? e.target.closest('.topbar-ann-item') : null;
    if (item) item.classList.add('is-read');
    var grade = e.target && e.target.closest ? e.target.closest('a[data-grade-id]') : null;
    if (grade) prismGradeAck(grade.getAttribute('data-grade-id'));
    var notice = e.target && e.target.closest ? e.target.closest('a[data-notice-id]') : null;
    if (notice) prismBellMarkOneWork(notice.getAttribute('data-notice-id'));
    var ann = e.target && e.target.closest ? e.target.closest('[data-ann-id]') : null;
    if (ann && !grade && !notice) prismAnnMarkOne(ann.getAttribute('data-ann-id'));
  });
  btn.addEventListener('click', function (e) {
    e.preventDefault();
    e.stopPropagation();
    if (panel.hidden) prismOpenAnnouncements(btn);
    else closeBell();
  });
  function closeBell() {
    panel.hidden = true;
    window.__prismBellHold = false;
  }
  document.addEventListener('click', function (e) {
    if (panel.hidden) return;
    if (panel.contains(e.target) || btn.contains(e.target)) return;
    closeBell();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeBell();
  });
  if (typeof PrismAdmin !== 'undefined' && PrismAdmin.getAnnouncements) {
    PrismAdmin.getAnnouncements().then(function (rows) { prismAnnPaintCount(rows || []); }).catch(function () {});
  }
  prismLoadGradeAlerts(false);
  prismLoadWorkNotices();
}

function initSidebar(activePage) {
  prismEnsureThemeToggle();
  prismEnsureAnnouncements();
  var uid = sessionStorage.getItem('prism_user_id') || '';
  var profile = {};
  try {
    profile = JSON.parse(localStorage.getItem('prism_profile_' + uid) || '{}');
  } catch (e) {
    profile = {};
  }
  var userName = profile.name || sessionStorage.getItem('prism_user_name') || uid || 'User';
  if (profile.name) sessionStorage.setItem('prism_user_name', profile.name);
  var roleRaw = sessionStorage.getItem('prism_role') || 'student';
  var role = String(roleRaw).toLowerCase().trim();
  if (!ROLE_NAV[role]) role = 'student';
  try { document.body.setAttribute('data-prism-role', role); } catch (e2) { /* ignore */ }
  var initial = String(userName).charAt(0).toUpperCase();

  var logoLinks = document.querySelectorAll('.topbar-logo');
  var homeHref = role === 'admin' ? 'admin.html' : role === 'teacher' ? 'teacher.html' : 'index.html';
  for (var li = 0; li < logoLinks.length; li++) {
    logoLinks[li].href = homeHref;
    var gem = logoLinks[li].querySelector('.topbar-logo-gem');
    if (gem) {
      gem.innerHTML = '<img src="Prismcrys.png" style="width:100%;height:100%;object-fit:contain;display:block;" alt="PRISM"/>';
    }
  }

  var tbName = document.getElementById('topbar-name');
  var tbRole = document.getElementById('topbar-role');
  var tbAvatar = document.getElementById('topbar-avatar');
  if (tbName) tbName.textContent = userName;
  if (tbRole) {
    tbRole.textContent = (role === 'admin' && sessionStorage.getItem('prism_superadmin') === '1') ? 'Superadmin' : role;
    var roleColors = { student: '#7c3aed', teacher: '#10b981', admin: '#f59e0b' };
    var roleBgs = { student: '#ede9fe', teacher: '#d1fae5', admin: '#fef3c7' };
    tbRole.style.color = roleColors[role] || '#7c3aed';
    tbRole.style.background = roleBgs[role] || '#ede9fe';
    tbRole.style.borderColor = (roleColors[role] || '#7c3aed') + '33';
  }
  if (tbAvatar) {
    if (typeof prismPaintTopbarAvatar === 'function') prismPaintTopbarAvatar(profile);
    else tbAvatar.textContent = initial;
  }

  var userCard = document.getElementById('sidebar-user-card');
  if (userCard) userCard.innerHTML = '';

  var placeholder = document.getElementById('sidebar-nav');
  if (placeholder) {
    var links = ROLE_NAV[role] || ROLE_NAV.student;
    var navKey = role + '|' + String(activePage || '');
    if (placeholder.dataset.prismNavKey === navKey) {
      placeholder.querySelectorAll('.sidebar-link').forEach(function (a) {
        if (a.getAttribute('data-page') === activePage) a.classList.add('active');
        else a.classList.remove('active');
      });
    } else {
      var lbl = role === 'admin' ? 'Admin' : role === 'teacher' ? 'Teacher' : 'Main';
      var sec = document.createElement('div');
      sec.className = 'sidebar-section';
      var secLbl = document.createElement('div');
      secLbl.className = 'sidebar-section-label';
      secLbl.textContent = lbl;
      sec.appendChild(secLbl);
      for (var i = 0; i < links.length; i++) {
        var l = links[i];
        if (role === 'admin' && l.perm && typeof prismAdminCan === 'function' && !prismAdminCan(l.perm)) continue;
        var a = document.createElement('a');
        a.className = 'sidebar-link' + (l.page === activePage ? ' active' : '');
        a.setAttribute('data-page', l.page);
        a.href = l.href;
        a.innerHTML = '<span class="s-icon">' + prismNavIcon(l.icon) + '</span> ' + prismSidebarEsc(l.label);
        sec.appendChild(a);
      }
      sec.id = 'sidebar-nav';
      sec.dataset.prismNavKey = navKey;
      placeholder.parentNode.replaceChild(sec, placeholder);
    }
  }

  var classCont = document.getElementById('sidebar-classes');
  if (classCont) {
    if (role === 'admin') {
      var node = classCont.parentNode;
      while (node && !(node.className && String(node.className).indexOf('sidebar-section') !== -1)) {
        node = node.parentNode;
      }
      if (node) node.style.display = 'none';
      var prev = node && node.previousElementSibling;
      if (prev && prev.className && String(prev.className).indexOf('sidebar-divider') !== -1) {
        prev.style.display = 'none';
      }
      prismBindLogoutButtons();
      prismMarkSidebarReady();
      return;
    }

    var classSection = classCont.parentNode;
    if (classSection) {
      var classLabel = classSection.querySelector('.sidebar-section-label');
      if (classLabel) classLabel.textContent = role === 'teacher' ? 'Classes' : 'My Classes';
    }
    if (role === 'teacher') {
      var teacherId = sessionStorage.getItem('prism_user_id') || 'teacher';
      var teacherClasses = [];
      try {
        teacherClasses = JSON.parse(localStorage.getItem('prism_classes_' + teacherId) || '[]');
      } catch (e3) {
        teacherClasses = [];
      }
      var tSig = teacherClasses.map(function (c) { return String(c.id) + '|' + String(c.subject || '') + '|' + String(c.color || ''); }).join(',');
      if (classCont.dataset.prismClassSig !== tSig) {
        classCont.dataset.prismClassSig = tSig;
        classCont.innerHTML = '';
        if (!teacherClasses.length) {
          var emp = document.createElement('div');
          emp.style.cssText = 'font-size:.78rem;color:#6b7280;padding:.4rem 1.3rem;';
          if (window.__prismClassesFetched) emp.textContent = 'No subjects yet';
          else {
            emp.className = 'prism-wait prism-wait-only';
            emp.setAttribute('role', 'status');
            emp.setAttribute('aria-label', 'Please wait');
          }
          classCont.appendChild(emp);
        } else {
          teacherClasses.forEach(function (cls) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'sidebar-class-item';
            btn.setAttribute('data-class-id', cls.id);
            btn.innerHTML = diamondSVG(cls.color || '#7c3aed', 13) +
              '<span class="sidebar-class-name">' + prismSidebarEsc(cls.subject) + '</span>';
            btn.onclick = function () {
              if (typeof switchTeacherClass === 'function') {
                switchTeacherClass(cls.id, false, cls.color);
                return;
              }
              window.location.href = 'teacher-class.html?class=' + encodeURIComponent(cls.id);
            };
            classCont.appendChild(btn);
          });
        }
      }
    } else {
      var studentId = sessionStorage.getItem('prism_user_id') || 'student';
      var joinedRaw = {};
      try {
        joinedRaw = JSON.parse(localStorage.getItem('prism_joined_' + studentId) || '{}');
      } catch (e4) {
        joinedRaw = {};
      }
      var joinedList = Object.values(joinedRaw);
      var sSig = joinedList.map(function (e) { return String(e.classId) + '|' + String(e.subject || '') + '|' + String(e.color || ''); }).join(',');
      if (classCont.dataset.prismClassSig !== sSig) {
        classCont.dataset.prismClassSig = sSig;
        classCont.innerHTML = '';
        if (!joinedList.length) {
          var emp2 = document.createElement('div');
          emp2.style.cssText = 'font-size:.78rem;color:#6b7280;padding:.4rem 1.3rem;';
          if (window.__prismClassesFetched) emp2.textContent = 'No classes joined yet';
          else {
            emp2.className = 'prism-wait prism-wait-only';
            emp2.setAttribute('role', 'status');
            emp2.setAttribute('aria-label', 'Please wait');
          }
          classCont.appendChild(emp2);
        } else {
          var colors = ['#7c3aed', '#0d9488', '#d97706', '#2563eb', '#be123c', '#15803d'];
          joinedList.forEach(function (entry, idx) {
            (function (e, i) {
              var btn = document.createElement('button');
              btn.type = 'button';
              btn.className = 'sidebar-class-item';
              btn.setAttribute('data-class-id', e.classId);
              btn.innerHTML = diamondSVG(e.color || colors[i % colors.length], 13) +
                '<span class="sidebar-class-name">' + prismSidebarEsc(e.subject) + '</span>';
              btn.onclick = function (ev) {
                if (ev) { ev.preventDefault(); ev.stopPropagation(); }
                prismGoToStudentClass(e.classId, e.teacherId, e.subject, e.color || colors[i % colors.length]);
              };
              classCont.appendChild(btn);
            })(entry, idx);
          });
        }
      }
    }
    markSidebarClassActive(window.__prismActiveClassId || '');
  }

  prismBindLogoutButtons();
  if (!window.__prismSidebarSkipRefresh && role !== 'admin') {
    prismRefreshSidebarClasses(role, activePage);
  } else if (!window.__prismSidebarHold) {
    prismMarkSidebarReady();
  }
}

function prismMarkSidebarReady() {
  window.__prismSidebarReady = true;
  if (typeof window.prismReleaseChrome === 'function') window.prismReleaseChrome();
}

var __prismSidebarRefreshGen = 0;

function prismRefreshSidebarClasses(role, activePage) {
  if (typeof PrismClasses === 'undefined' || !PrismClasses.getMyClasses) {
    prismMarkSidebarReady();
    return;
  }
  var gen = ++__prismSidebarRefreshGen;
  window.__prismSidebarHold = true;
  PrismClasses.getMyClasses().then(function (list) {
    if (gen !== __prismSidebarRefreshGen) return;
    var uid = sessionStorage.getItem('prism_user_id') || '';
    if (!uid) return;
    if (role === 'teacher') {
      var normalized = (list || []).map(function (c) {
        return {
          id: c.id,
          subject: c.subject,
          color: c.color || '#7c3aed',
          code: c.code,
          course_code: c.course_code || '',
          teacher_id: c.teacher_id || uid,
          student_count: parseInt(c.student_count, 10) || 0,
          has_cover: c.has_cover == 1 || c.has_cover === true || c.has_cover === '1'
        };
      });
      localStorage.setItem('prism_classes_' + uid, JSON.stringify(normalized));
    } else {
      var joined = {};
      (list || []).forEach(function (cls) {
        joined[cls.id] = {
          classId: cls.id,
          teacherId: cls.teacher_id,
          subject: cls.subject,
          course_code: cls.course_code || '',
          color: cls.color || '',
          code: cls.code || '',
          joinedAt: cls.joined_at || '',
          has_cover: cls.has_cover == 1 || cls.has_cover === true || cls.has_cover === '1'
        };
      });
      localStorage.setItem('prism_joined_' + uid, JSON.stringify(joined));
    }
    window.__prismClassesFetched = true;
    window.__prismSidebarSkipRefresh = true;
    window.__prismSidebarHold = true;
    initSidebar(activePage || prismActivePageFromPath());
    window.__prismSidebarSkipRefresh = false;
    window.__prismSidebarHold = false;
  }).catch(function () { /* keep the list already on screen */ }).then(function () {
    if (gen !== __prismSidebarRefreshGen) return;
    window.__prismSidebarHold = false;
    prismMarkSidebarReady();
  });
}

function prismActivePageFromPath() {
  var raw = (window.location.pathname || '').split('/').pop() || '';
  var file = raw.split('?')[0].split('#')[0].replace(/\.html$/i, '');
  var map = {
    index: 'home',
    teacher: 'home',
    'teacher-class': 'home',
    admin: 'home',
    notes: 'notes',
    calendar: 'calendar',
    quizzes: 'quizzes',
    quizmaker: 'quizmaker',
    records: 'records',
    grading: 'lesson',
    lesson: 'lesson',
    cor: 'cor',
    status: 'status',
    manage: 'manage',
    roster: 'roster',
    profile: 'home',
  };
  return map[file] || file || 'home';
}

function prismStudentPageFile() {
  return ((window.location.pathname || '').split('/').pop() || '').split('?')[0].split('#')[0].toLowerCase();
}

function prismRememberOpenClass(classId, teacherId, subject, color) {
  try {
    sessionStorage.setItem('prism_open_class', String(classId));
    sessionStorage.setItem('prism_open_class_meta', JSON.stringify({
      classId: String(classId),
      teacherId: teacherId || '',
      subject: subject || 'Class',
      color: color || '#7c3aed'
    }));
  } catch (e) { /* ignore */ }
}

function prismReadOpenClassMeta(classId) {
  try {
    var meta = JSON.parse(sessionStorage.getItem('prism_open_class_meta') || 'null');
    if (meta && String(meta.classId) === String(classId)) return meta;
  } catch (e) { /* ignore */ }
  return null;
}

function prismGoToStudentClass(classId, teacherId, subject, color) {
  if (!classId) return;
  prismRememberOpenClass(classId, teacherId, subject, color);
  var here = prismStudentPageFile();
  if (typeof openClassDetail === 'function' && (here === '' || here === 'index.html')) {
    openClassDetail(classId, teacherId, subject, color || '#7c3aed');
    return;
  }
  window.location.assign('index.html?class=' + encodeURIComponent(classId));
}

function prismOpenClassFromLocation() {
  var here = prismStudentPageFile();
  if (here !== '' && here !== 'index.html') return;
  if (typeof openClassDetail !== 'function') return;
  if (document.getElementById('class-view-overlay')) return;
  var classId = '';
  try { classId = new URLSearchParams(window.location.search).get('class') || ''; } catch (e) { classId = ''; }
  if (!classId) return;
  var meta = prismReadOpenClassMeta(classId);
  var teacherId = meta ? meta.teacherId : '';
  var subject = meta ? meta.subject : '';
  var color = meta ? meta.color : '';
  if (!subject) {
    try {
      var uid = sessionStorage.getItem('prism_user_id') || '';
      var joined = JSON.parse(localStorage.getItem('prism_joined_' + uid) || '{}');
      var row = joined[classId];
      if (!row) {
        Object.keys(joined).some(function (key) {
          var item = joined[key];
          if (item && String(item.classId || key) === String(classId)) { row = item; return true; }
          return false;
        });
      }
      if (row) {
        teacherId = row.teacherId || teacherId;
        subject = row.subject || subject;
        color = row.color || color;
      }
    } catch (e3) { /* ignore */ }
  }
  openClassDetail(classId, teacherId, subject || 'Class', color || '#7c3aed');
}

function prismPaintSidebarEarly() {
  if (!document.querySelector('aside.sidebar button.sidebar-logout')) return false;
  if (document.documentElement.dataset.prismSidebarEarly === '1') return true;
  document.documentElement.dataset.prismSidebarEarly = '1';
  try { initSidebar(prismActivePageFromPath()); } catch (e) { /* the page script paints again */ }
  return true;
}

if (!prismPaintSidebarEarly()) {
  var prismSidebarBoot = new MutationObserver(function () {
    if (prismPaintSidebarEarly()) prismSidebarBoot.disconnect();
  });
  prismSidebarBoot.observe(document.documentElement, { childList: true, subtree: true });
}

document.addEventListener('DOMContentLoaded', function () {
  prismEnsureThemeToggle();
  prismBindLogoutButtons();
  if (typeof initSidebar === 'function') initSidebar(prismActivePageFromPath());
  prismOpenClassFromLocation();
});
