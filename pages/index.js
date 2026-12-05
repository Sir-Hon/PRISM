/** Page script for index.html — keep HTML in the .html file. */
// ── Student dashboard data layer: localStorage mirrors the API so buildPanel / stream work without refetching every frame.
//     Keys: prism_joined_*, prism_teacher_posts (flat array), prism_teacher_materials (by class id), etc.

var STUDENT_ID   = sessionStorage.getItem('prism_user_id')   || 'student';
var _studentProfile = JSON.parse(localStorage.getItem('prism_profile_' + (sessionStorage.getItem('prism_user_id')||'')) || '{}');
var STUDENT_NAME = _studentProfile.name || sessionStorage.getItem('prism_user_name') || 'Student';
if (_studentProfile.name) sessionStorage.setItem('prism_user_name', _studentProfile.name);
var activeDetailId = null;
var currentQuiz    = null;
var userAnswers    = [];

var classCovers = {};
function rememberClassCover(id, cover) {
  if (!cover || String(cover).indexOf('data:image/') !== 0) return;
  classCovers[id] = cover;
  if (typeof prismCoverRemember === 'function') prismCoverRemember(id, cover);
}
function studentCardCover(id) {
  return classCovers[id] || (typeof prismCoverRecall === 'function' ? prismCoverRecall(id) : '');
}
function getJoinedClasses()   { return JSON.parse(localStorage.getItem('prism_joined_'+STUDENT_ID)||'{}'); }
function saveJoinedClasses(v) { localStorage.setItem('prism_joined_'+STUDENT_ID, JSON.stringify(v)); }
function getCodeIndex()       { return JSON.parse(localStorage.getItem('prism_join_codes')||'{}'); }
function getTeacherClasses(t) { return JSON.parse(localStorage.getItem('prism_classes_'+t)||'[]'); }
function getPosts()           { return JSON.parse(localStorage.getItem('prism_teacher_posts')||'[]'); }
function getTeacherQuizzes()  { return JSON.parse(localStorage.getItem('prism_teacher_quizzes')||'[]'); }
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
function getMaterials()       { return JSON.parse(localStorage.getItem('prism_teacher_materials')||'{}'); }
function getAssignments()     { return JSON.parse(localStorage.getItem('prism_teacher_assignments')||'{}'); }
function listForClass(map, classId) {
  if (!map) return [];
  var cid = String(classId);
  if (Array.isArray(map[cid])) return map[cid];
  if (Array.isArray(map[classId])) return map[classId];
  var keys = Object.keys(map);
  for (var i = 0; i < keys.length; i++) {
    if (String(keys[i]) === cid) return map[keys[i]] || [];
  }
  return [];
}
function studentFileUrl(path) {
  if (!path) return '';
  if (typeof prismResolveUploadUrl === 'function') return prismResolveUploadUrl(path);
  return studentAbsUploadUrl(path);
}
function getScores()          { return JSON.parse(localStorage.getItem('prism_quiz_scores_'+STUDENT_ID)||'{}'); }
function saveScores(v)        { localStorage.setItem('prism_quiz_scores_'+STUDENT_ID, JSON.stringify(v)); }

function getTeacherProfile(teacherId) {
  var profile  = JSON.parse(localStorage.getItem('prism_profile_'+teacherId)||'{}');
  var accounts = JSON.parse(localStorage.getItem('prism_accounts')||'[]');
  var account  = accounts.find(function(a){ return a.id===teacherId; }) || {};
  return { id: teacherId, name: profile.name || account.name || teacherId, avatar: profile.avatar || null, has_avatar: 1 };
}
function teacherChipPhoto(teacherId) {
  var p = getTeacherProfile(teacherId);
  var src = typeof prismPersonAvatarSrc === 'function' ? prismPersonAvatarSrc(p) : '';
  if (!src && teacherId && typeof prismApiRootPrefix === 'function') {
    src = prismApiRootPrefix() + '/profile.php?action=avatar&user_id=' + encodeURIComponent(teacherId);
  }
  return { name: p.name || 'Teacher', src: src, initial: String(p.name || 'T').charAt(0).toUpperCase() };
}
function buildTeacherChip(teacherId) {
  var p = teacherChipPhoto(teacherId);
  var av = p.src
    ? '<img src="'+p.src+'" data-av-fallback="'+p.initial+'" style="width:26px;height:26px;border-radius:50%;object-fit:cover;flex-shrink:0;"/>'
    : '<div style="width:26px;height:26px;border-radius:50%;background:linear-gradient(135deg,#10b981,#6ee7b7);display:flex;align-items:center;justify-content:center;font-size:.68rem;font-weight:800;color:white;flex-shrink:0;">'+p.initial+'</div>';
  return av+'<span style="font-size:.82rem;color:#6b7280;">'+p.name+'</span>';
}
function buildTeacherChipInline(teacherId) {
  var p = teacherChipPhoto(teacherId);
  var av = p.src
    ? '<img src="'+p.src+'" data-av-fallback="'+p.initial+'" style="width:22px;height:22px;border-radius:50%;object-fit:cover;vertical-align:middle;margin-right:.35rem;"/>'
    : '<span style="display:inline-flex;width:22px;height:22px;border-radius:50%;background:linear-gradient(135deg,#10b981,#6ee7b7);align-items:center;justify-content:center;font-size:.62rem;font-weight:800;color:white;vertical-align:middle;margin-right:.35rem;">'+p.initial+'</span>';
  return av + p.name;
}

function fmtDashEvTime(t) {
  if (!t) return '';
  var p = String(t).split(':');
  var hr = parseInt(p[0], 10) || 0;
  var m = p[1] != null ? p[1] : '00';
  return ((hr % 12) || 12) + ':' + m + (hr >= 12 ? ' PM' : ' AM');
}
function escDash(s) {
  return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
function renderDashboardIncomingEvents() {
  var el = document.getElementById('dash-events-list');
  if (!el) return;
  var raw = [];
  try { raw = (typeof prismLoadScopedList === 'function') ? prismLoadScopedList('prism_events') : []; } catch (e) { raw = []; }
  var todayStr = typeof prismLocalDateStr === 'function' ? prismLocalDateStr() : '';
  var upcoming = raw.filter(function(e) { return e.date >= todayStr; })
    .sort(function(a, b) {
      var c = a.date.localeCompare(b.date);
      return c !== 0 ? c : String(a.time || '').localeCompare(String(b.time || ''));
    })
    .slice(0, 8);
  if (!upcoming.length) {
    el.innerHTML = '<div class="empty-state" style="padding:1rem 0;">No upcoming events. Add events on the calendar.</div>';
    return;
  }
  el.innerHTML = upcoming.map(function(ev) {
    var dl = new Date(ev.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    var bar = ev.color || '#6d28d9';
    return '<div class="dash-ev-row"><div class="dash-ev-bar" style="background:' + bar + '"></div><div><div class="dash-ev-title">' + escDash(ev.title || 'Event') + '</div><div class="dash-ev-meta">' + escDash(dl) + (ev.time ? ' · ' + fmtDashEvTime(ev.time) : '') + '</div></div></div>';
  }).join('');
}

window.addEventListener('DOMContentLoaded', async function() {
  compactStoredMaterials();
  prismGuardOpenCards();
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible' || !activeDetailId) return;
    var typing = document.activeElement && document.activeElement.closest && document.activeElement.closest('.asgn-turnin');
    if (typing) return;
    var current = document.querySelector('#class-view-overlay .class-view-tab.active');
    var tab = current ? current.getAttribute('data-tab') : '';
    if (tab === 'stream' || tab === 'work') refreshOpenClassScores(tab, activeDetailId, { quiet: true });
  });
  if (typeof initSidebar === 'function') initSidebar('home');
  var hour = new Date().getHours();
  var g = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  var greetEl = document.getElementById('student-greeting');
  if (greetEl) greetEl.textContent = g + ', ' + STUDENT_NAME;
  if (typeof prismBannerMount === 'function') prismBannerMount(document.querySelector('.student-hero'), 'greet');
  window.__prismDashSettle = Promise.resolve();
  var cachedJoined = false;
  try {
    var rawJoined = localStorage.getItem('prism_joined_' + STUDENT_ID);
    cachedJoined = !!rawJoined && rawJoined !== '{}' && rawJoined !== 'null';
  } catch (eJoin) {}
  if (cachedJoined) renderClasses();
  else if (typeof prismShowWait === 'function') prismShowWait(document.getElementById('classes-area'));
  renderDashboardIncomingEvents();
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') {
      var ov = document.getElementById('class-view-overlay');
      if (ov) closeClassView();
    }
  });

      try {
        var user = typeof prismAuthGuard === 'function' ? await prismAuthGuard(['student']) : null;
        if (user) {
          STUDENT_ID = user.id;
          STUDENT_NAME = user.name || STUDENT_NAME;
          if (greetEl) greetEl.textContent = g + ', ' + STUDENT_NAME;
      if (typeof prismBannerMount === 'function') prismBannerMount(document.querySelector('.student-hero'), 'greet');
        }
      } catch (e) { console.warn('API session check failed:', e); }
  if (!cachedJoined) {
    try {
      if (localStorage.getItem('prism_joined_' + STUDENT_ID)) renderClasses();
    } catch (eCache) {}
  }
  var dashJob = loadClassDataFromAPI().then(function () {
      if (!document.getElementById('class-view-overlay')) renderClasses();
      renderStats();
      renderActivity();
  }).catch(function (loadErr) { console.warn('loadClassDataFromAPI failed:', loadErr); });
  if (window.__prismDashSettle) { try { await window.__prismDashSettle; } catch (eSettle) {} }
      if (typeof initSidebar === 'function') initSidebar('home');
  tryOpenClassFromUrl();
  try { await dashJob; } catch (eDash) {}
  await Promise.all([
    (async function() {
      try {
        if (typeof PrismEvents !== 'undefined' && PrismEvents.get) {
          var apiEv = await PrismEvents.get();
          var mapped = apiEv.map(function(e) {
            return { id: e.id, title: e.title, date: e.event_date, time: e.event_time || '', notes: e.notes || '', color: e.color || '#6d28d9', alarm: e.alarm };
          });
          if (typeof prismSaveScopedList === 'function') prismSaveScopedList('prism_events', mapped);
          renderDashboardIncomingEvents();
        }
      } catch (evErr) { console.warn('Events sync:', evErr); }
    })(),
  ]);
  tryOpenClassFromUrl();
});

/** After login: pull enrollments, then for each class fetch posts/materials/assignments/quizzes and merge into the same LS keys the legacy UI expects. */
async function loadStudentQuizzesOnce() {
  if (typeof PrismQuizzes === 'undefined' || !PrismQuizzes.getMine) return;
  try {
    var mine = await PrismQuizzes.getMine({ brief: true });
    var allQz = JSON.parse(localStorage.getItem('prism_teacher_quizzes') || '[]');
    var prevById = {};
    allQz.forEach(function (q) { prevById[String(q.id)] = q; });
    var keep = allQz.filter(function (q) {
      return !mine.some(function (row) { return String(row.id) === String(q.id); });
    });
    (mine || []).forEach(function (q) {
      var prev = prevById[String(q.id)];
      var qs = q.questions;
      if (qs == null && prev) qs = prev.questions;
      if (typeof qs === 'string') { try { qs = JSON.parse(qs || '[]'); } catch (x) { qs = []; } }
      keep.push({
        id: q.id,
        classId: q.class_id || q.classId,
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
        allowSkip: !!(+q.allow_skip || q.allowSkip),
        closed: q.closed,
        reopen_json: q.reopen_json || null,
      });
    });
    localStorage.setItem('prism_teacher_quizzes', JSON.stringify(keep));
    if (PrismQuizzes.getMyScores) {
      var apiScores = await PrismQuizzes.getMyScores();
      var scores = getScores();
      Object.keys(apiScores || {}).forEach(function (id) { scores[id] = apiScores[id]; });
      saveScores(scores);
    }
  } catch (e) { console.warn('loadStudentQuizzesOnce:', e); }
}

function prismRunPool(items, limit, worker) {
  var list = items || [];
  var size = limit > 0 ? limit : 1;
  var cursor = 0;
  var running = 0;
  return new Promise(function (resolve) {
    function step() {
      if (cursor >= list.length && running === 0) {
        resolve();
        return;
      }
      while (running < size && cursor < list.length) {
        var item = list[cursor++];
        running++;
        Promise.resolve(worker(item)).then(function () {
          running--;
          step();
        }, function () {
          running--;
          step();
        });
      }
    }
    step();
  });
}

async function loadClassDataFromAPI(force) {
  try {
    var dashAt = 0;
    try { dashAt = Number(sessionStorage.getItem('prism_dash_at_' + STUDENT_ID) || 0); } catch (e0) { dashAt = 0; }
    if (!force && dashAt && Date.now() - dashAt < 45000 && localStorage.getItem('prism_joined_' + STUDENT_ID)) {
      return;
    }
    var classesList = typeof PrismClasses !== 'undefined'
      ? await PrismClasses.getMyClasses()
      : ((await fetch(API_BASE + '/classes.php?action=mine', { credentials: 'include' }).then(function(r){ return r.json(); })).classes || []);
    if (!classesList || !classesList.length) {
      localStorage.setItem('prism_joined_' + STUDENT_ID, '{}');
      return;
    }
    var joined = {};
    classesList.forEach(function(cls) {
      if (cls.cover && String(cls.cover).indexOf('data:image/') === 0) rememberClassCover(cls.id, cls.cover);
      joined[cls.id] = { classId: cls.id, teacherId: cls.teacher_id, subject: cls.subject, course_code: cls.course_code || '', color: cls.color || '', code: cls.code || '', joinedAt: cls.joined_at || '', has_cover: cls.has_cover == 1 || cls.has_cover === true || cls.has_cover === '1' };
      if (String(activeDetailId) === String(cls.id)) {
        var openBanner = document.getElementById('class-view-banner');
        var openCover = studentCardCover(cls.id);
        if (openBanner && openCover && typeof prismBannerApply === 'function') {
          prismBannerApply(openBanner, { color: cls.color || '#7c3aed', image: openCover });
        }
      }
      var prev = {};
      try { prev = JSON.parse(localStorage.getItem('prism_profile_' + cls.teacher_id) || '{}'); } catch (e) { prev = {}; }
      prev.name = cls.teacher_name || cls.teacher_id;
      localStorage.setItem('prism_profile_' + cls.teacher_id, JSON.stringify(prev));
    });
    localStorage.setItem('prism_joined_' + STUDENT_ID, JSON.stringify(joined));
    if (typeof prismLoadClassCovers === 'function') {
      prismLoadClassCovers(classesList, function (cls, cover) {
        rememberClassCover(cls.id, cover);
        applyStudentCover(cls.id, cover, cls.color);
      });
    }
    if (window.__prismDashSettle) await window.__prismDashSettle;
    if (!document.getElementById('class-view-overlay')) renderClasses();
    setTimeout(function () {
      prismRunPool(classesList, 2, function (cls) {
        return syncStudentClassContent(cls.id, { skipSubs: true, skipQuiz: true });
      }).then(function () { renderStats(); }).catch(function () {});
      loadStudentQuizzesOnce().catch(function () {});
    }, 1200);
    try { sessionStorage.setItem('prism_dash_at_' + STUDENT_ID, String(Date.now())); } catch (e1) {}
  } catch(e) { console.warn('loadClassDataFromAPI failed:', e); }
}

/**
 * Refresh one class after opening it: same merge pattern as loadClassDataFromAPI but only for `classId`
 * (new posts/quizzes/materials without reloading the whole dashboard).
 */
async function syncStudentClassContent(classId, opts) {
  var cid = String(classId);
  var skipSubs = opts && opts.skipSubs;
  var skipQuiz = opts && opts.skipQuiz;
  function paintIfOpen() {
    if (opts && opts.paint && String(activeDetailId) === cid && document.getElementById('class-view-overlay')) {
      refreshOpenClassPanel();
    }
  }
  function storePosts(postsList) {
    if (!postsList) return;
      var allPosts = JSON.parse(localStorage.getItem('prism_teacher_posts') || '[]').filter(function(p) { return String(p.classId || p.class_id) !== cid; });
      postsList.forEach(function(p) {
        p.classId = p.class_id || p.classId;
        p.quizId = p.quiz_id || p.quizId;
        p.date = p.created_at || p.date || new Date().toISOString();
        allPosts.push(p);
      });
      localStorage.setItem('prism_teacher_posts', JSON.stringify(allPosts));
    }
  function storeQuizzes(qzList) {
    if (!qzList) return;
    var storedQz = JSON.parse(localStorage.getItem('prism_teacher_quizzes') || '[]');
    var prevQuiz = {};
    storedQz.forEach(function (row) { prevQuiz[String(row.id)] = row; });
    var allQz = storedQz.filter(function(q) { return String(q.classId || q.class_id) !== cid; });
      qzList.forEach(function(q) {
      var prev = prevQuiz[String(q.id)];
        var qs = q.questions;
      if (qs == null && prev) qs = prev.questions;
        if (typeof qs === 'string') { try { qs = JSON.parse(qs || '[]'); } catch (x) { qs = []; } }
        allQz.push({
          id: q.id,
          classId: q.class_id || cid,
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
        allowSkip: !!(+q.allow_skip || q.allowSkip),
        closed: q.closed,
        reopen_json: q.reopen_json || null,
        });
      });
      localStorage.setItem('prism_teacher_quizzes', JSON.stringify(allQz));
    }
  function storeMaterials(matsList) {
    if (!matsList) return;
      var allMats = JSON.parse(localStorage.getItem('prism_teacher_materials') || '{}');
    allMats[cid] = matsList.map(function(m) { return slimStoredMaterial(Object.assign({}, m, { desc: m.description || m.desc || '' })); });
      localStorage.setItem('prism_teacher_materials', JSON.stringify(allMats));
    }
  function storeAssignments(asgnList) {
    if (!asgnList) return;
      var allAsgns = JSON.parse(localStorage.getItem('prism_teacher_assignments') || '{}');
      allAsgns[cid] = asgnList.map(function(a) {
        return normalizeAssignmentForUI(Object.assign({}, a, {
          due: a.due_date || a.due || '',
        due_time: a.due_time || '',
          pts: a.points || a.pts || 0,
        }));
      });
      localStorage.setItem('prism_teacher_assignments', JSON.stringify(allAsgns));
    }
  function postsCall() {
    return (typeof PrismPosts !== 'undefined' && PrismPosts.get) ? PrismPosts.get(cid) : Promise.reject(new Error('no posts api'));
  }
  function matsCall() {
    return (typeof PrismMaterials !== 'undefined' && PrismMaterials.get) ? PrismMaterials.get(cid) : Promise.reject(new Error('no materials api'));
  }
  function asgnCall() {
    return (typeof PrismAssignments !== 'undefined' && PrismAssignments.get) ? PrismAssignments.get(cid) : Promise.reject(new Error('no assignments api'));
  }
  function quizCall() {
    if (skipQuiz) return Promise.resolve({ quizzes: null });
    return (typeof apiGet === 'function') ? apiGet('quizzes', 'get', { class_id: cid }) : Promise.reject(new Error('no quizzes api'));
  }
  try {
    if (opts && opts.paint) {
      var workPacked = await Promise.allSettled([
        matsCall(),
        asgnCall(),
        skipSubs ? Promise.resolve(null) : PrismSubmissions.getMineForClass(cid),
      ]);
      if (workPacked[0].status === 'fulfilled') storeMaterials(workPacked[0].value || []);
      else console.warn('sync materials:', workPacked[0].reason);
      if (workPacked[1].status === 'fulfilled') storeAssignments(workPacked[1].value || []);
      else console.warn('sync assignments:', workPacked[1].reason);
      if (!skipSubs && workPacked[2].status === 'fulfilled' && workPacked[2].value) {
        localStorage.setItem('prism_asgn_mine_' + STUDENT_ID + '_' + cid, JSON.stringify(workPacked[2].value));
      }
      paintIfOpen();
      var restPacked = await Promise.allSettled([postsCall(), quizCall()]);
      if (restPacked[0].status === 'fulfilled') storePosts(restPacked[0].value || []);
      else console.warn('sync posts:', restPacked[0].reason);
      if (!skipQuiz && restPacked[1].status === 'fulfilled') storeQuizzes((restPacked[1].value || {}).quizzes || []);
      else if (!skipQuiz) console.warn('sync quizzes:', restPacked[1].reason);
      paintIfOpen();
      return;
    }
    var postsList = null, matsList = null, asgnList = null, qzList = null;
    var packed = await Promise.allSettled([postsCall(), matsCall(), asgnCall(), quizCall()]);
    if (packed[0].status === 'fulfilled') postsList = packed[0].value || [];
    else console.warn('sync posts:', packed[0].reason);
    if (packed[1].status === 'fulfilled') matsList = packed[1].value || [];
    else console.warn('sync materials:', packed[1].reason);
    if (packed[2].status === 'fulfilled') asgnList = packed[2].value || [];
    else console.warn('sync assignments:', packed[2].reason);
    if (skipQuiz) qzList = null;
    else if (packed[3].status === 'fulfilled') qzList = (packed[3].value || {}).quizzes || [];
    else console.warn('sync quizzes:', packed[3].reason);
    storePosts(postsList);
    storeQuizzes(qzList);
    storeMaterials(matsList);
    storeAssignments(asgnList);
    if (!skipSubs) {
      try {
        var mineSubs = await PrismSubmissions.getMineForClass(cid);
        localStorage.setItem('prism_asgn_mine_' + STUDENT_ID + '_' + cid, JSON.stringify(mineSubs));
      } catch (eSub) { /* keep previous submissions cache */ }
    }
  } catch (e) { console.warn('syncStudentClassContent:', e); }
}

/** POST join code → cache profile + joined map → reload all class content from API. */
async function joinClass() {
  var code = document.getElementById('join-code-input').value.trim().toUpperCase();
  if (!code || code.length < 4) { showJoinMsg('Enter a valid join code.', 'err'); return; }
  var joinBtn = document.querySelector('#join-class-panel .m-btn.primary');
  if (typeof prismSetBusy === 'function') prismSetBusy(joinBtn, true, 'Joining…');
  var area = document.getElementById('classes-area');
  if (area && !area.querySelector('.gc-card, .class-card, article, a') && typeof prismShowWait === 'function') {
    prismShowWait(area, 'Joining class');
  }
  try {
    var data = await PrismClasses.join(code);
    var cls  = data.class;
    // Cache teacher profile
    localStorage.setItem('prism_profile_'+cls.teacher_id, JSON.stringify({ name: data.teacher_name||cls.teacher_id, avatar: data.teacher_avatar||null }));
    // Update local joined map
    var joined = getJoinedClasses();
    joined[cls.id] = { classId:cls.id, teacherId:cls.teacher_id, subject:cls.subject, course_code: cls.course_code || '', color: cls.color || '', code: cls.code || '', joinedAt:new Date().toISOString(), has_cover: cls.has_cover == 1 || cls.has_cover === true || cls.has_cover === '1' };
    saveJoinedClasses(joined);
    document.getElementById('join-code-input').value = '';
    closeJoinClass();
    showJoinMsg(' Joined "' + cls.subject + '"!', 'ok');
    await loadClassDataFromAPI(true);
    renderClasses(); renderStats();
    if (typeof initSidebar === 'function') initSidebar('home');
  } catch(e) {
    showJoinMsg(e.message || 'Invalid code — check with your teacher.', 'err');
    if (!Object.keys(getJoinedClasses()).length) renderClasses();
  } finally {
    if (typeof prismSetBusy === 'function') prismSetBusy(joinBtn, false);
  }
}

/** API leave + remove from local joined map; close class overlay if it was showing this class. */
async function leaveClass(classId, btn) {
  if (!confirm('Leave this class? You can rejoin with the code later.')) return;
  if (typeof prismSetBusy === 'function') prismSetBusy(btn, true, 'Leaving…');
  try {
    await PrismClasses.leave(classId);
  var joined = getJoinedClasses();
  delete joined[classId];
  saveJoinedClasses(joined);
  if (activeDetailId === classId) closeClassView();
  renderClasses(); renderStats();
  if (typeof initSidebar === 'function') initSidebar('home');
  } catch(e) {
    console.warn('API leave failed:', e);
    if (typeof prismSetBusy === 'function') prismSetBusy(btn, false);
  }
}

function showJoinMsg(msg, type) {
  var el = document.getElementById('join-msg');
  if (!el) return;
  el.textContent = msg; el.className = 'join-msg ' + type;
  setTimeout(function(){ el.textContent = ''; }, 3000);
}

function toggleJoinClass() {
  var panel = document.getElementById('join-class-panel');
  var plus = document.getElementById('join-class-toggle');
  if (!panel) return;
  var open = !panel.classList.contains('open');
  panel.classList.toggle('open', open);
  if (plus) {
    plus.setAttribute('aria-expanded', open ? 'true' : 'false');
    plus.textContent = open ? '×' : '+';
  }
  if (open) {
    var input = document.getElementById('join-code-input');
    if (input) input.focus();
  }
}

function closeJoinClass() {
  var panel = document.getElementById('join-class-panel');
  var plus = document.getElementById('join-class-toggle');
  if (panel) panel.classList.remove('open');
  if (plus) {
    plus.setAttribute('aria-expanded', 'false');
    plus.textContent = '+';
  }
}

var classPaintGen = 0;
function renderClasses() {
  var joined  = getJoinedClasses();
  var entries = Object.values(joined);
  var area    = document.getElementById('classes-area');
  if (!area) return;
  var gen = ++classPaintGen;
  var paint = function () {
  if (gen !== classPaintGen || !area.isConnected) return;
  area.innerHTML = '';
  if (!entries.length) {
    var empty = document.createElement('div');
    empty.className = 'gc-empty';
    empty.textContent = 'No classes yet. Use the plus button to join one.';
    area.appendChild(empty);
    return;
  }
  entries.forEach(function(entry) {
    var info  = getTeacherClasses(entry.teacherId).find(function(c){ return c.id===entry.classId; });
    var rawColor = entry.color || (info && info.color) || '';
    var color = /^#[0-9a-fA-F]{3,8}$/.test(String(rawColor)) ? rawColor : '#7c3aed';
    var teacherName = '';
    try {
      var profile = JSON.parse(localStorage.getItem('prism_profile_' + entry.teacherId) || 'null');
      if (profile && profile.name) teacherName = profile.name;
    } catch (e) {}
    var card = document.createElement('div');
    card.className = 'gc-card';
    card.setAttribute('data-class-id', String(entry.classId || '').replace(/[^A-Za-z0-9_-]/g, ''));
    if (activeDetailId === entry.classId) card.style.boxShadow = '0 0 0 2px ' + color;
    card.innerHTML = '<div class="gc-card-top"><div class="gc-card-title"></div></div>'
      + '<div class="gc-card-body"><div class="gc-meta"></div><button type="button" class="gc-del">Leave</button></div>';
    var top = card.querySelector('.gc-card-top');
    top.setAttribute('data-color', color);
    top.style.background = typeof prismPatternFill === 'function' ? prismPatternFill(color, entry.classId) : color;
    card.querySelector('.gc-card-title').textContent = entry.subject || 'Class';
    var bits = [];
    var course = entry.course_code || (info && info.course_code) || '';
    var code = entry.code || (info && info.code) || '';
    if (course) bits.push(course);
    if (code) bits.push(code);
    if (teacherName) bits.push(teacherName);
    card.querySelector('.gc-meta').textContent = bits.join(' · ');
    card.querySelector('.gc-del').addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      leaveClass(entry.classId, e.currentTarget);
    });
    card.addEventListener('click', function() {
      openClassDetail(entry.classId, entry.teacherId, entry.subject, color);
    });
    area.appendChild(card);
  });
  requestAnimationFrame(function () {
    if (gen !== classPaintGen) return;
    entries.forEach(function (entry) {
      var cover = studentCardCover(entry.classId);
      if (cover) applyStudentCover(entry.classId, cover, entry.color);
    });
  });
  };
  paint();
}

function applyStudentCover(classId, cover, color) {
  var id = String(classId || '').replace(/[^A-Za-z0-9_-]/g, '');
  if (!id || !cover) return;
  var top = document.querySelector('#classes-area .gc-card[data-class-id="' + id + '"] .gc-card-top');
  if (!top) return;
  var raw = color || top.getAttribute('data-color') || '#7c3aed';
  var safe = /^#[0-9a-fA-F]{3,8}$/.test(String(raw)) ? raw : '#7c3aed';
  if (typeof prismBannerApply === 'function') prismBannerApply(top, { color: safe, image: cover });
}

var __openClassGen = 0;

function wantedClassId() {
  try { return new URLSearchParams(window.location.search).get('class') || ''; } catch (e) { return ''; }
}

function wantedClassTab(classId) {
  try {
    var params = new URLSearchParams(window.location.search);
    if (classId && String(params.get('class') || '') !== String(classId)) return '';
    var tab = params.get('tab') || '';
    if (tab === 'classwork' || tab === 'work') return 'work';
    if (tab === 'people' || tab === 'stream') return tab;
  } catch (e) { /* stay on the stream */ }
  return '';
}

function findJoinedClass(want) {
  var map = getJoinedClasses();
  if (map[want]) return map[want];
  var keys = Object.keys(map);
  for (var i = 0; i < keys.length; i++) {
    var row = map[keys[i]];
    if (row && String(row.classId || keys[i]) === String(want)) return row;
  }
  return null;
}

function classMetaFor(classId) {
  if (typeof prismReadOpenClassMeta === 'function') {
    var saved = prismReadOpenClassMeta(classId);
    if (saved) return saved;
  }
  try {
    var meta = JSON.parse(sessionStorage.getItem('prism_open_class_meta') || 'null');
    if (meta && String(meta.classId) === String(classId)) return meta;
  } catch (e) { /* ignore */ }
  return null;
}

function tryOpenClassFromUrl() {
  var want = wantedClassId();
  if (!want || activeDetailId) return;
  var joined = findJoinedClass(want);
  var meta = classMetaFor(want);
  if (!joined && meta) {
    joined = { classId: meta.classId, teacherId: meta.teacherId || '', subject: meta.subject || 'Class', color: meta.color || '' };
  }
  if (!joined) return;
  try { sessionStorage.removeItem('prism_open_class'); } catch (e) {}
  var info = getTeacherClasses(joined.teacherId).find(function(c){ return c.id === joined.classId; });
  openClassDetail(joined.classId, joined.teacherId, joined.subject, (info && info.color) || joined.color || (meta && meta.color) || '#7c3aed');
}

function refreshOpenClassPanel() {
  var panel = document.getElementById('class-panel-content');
  if (!panel || !activeDetailId) return;
  snapshotOpenAcc(panel);
  var tab = document.querySelector('.class-view-tab.active');
  panel.innerHTML = buildPanel(tab ? tab.dataset.tab : 'stream', activeDetailId);
  prismFitTurnInNotes(panel);
}

function paintClassOverlay(classId, teacherId, subject, color) {
  window.__streamFocusAsgn = '';
  var info = getTeacherClasses(teacherId).find(function(c){ return c.id === classId; });
  var code = info ? info.code : '';
  var overlay = document.getElementById('class-view-overlay');
  var reuse = !!overlay;
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.className = 'class-view-overlay';
    overlay.id = 'class-view-overlay';
    document.body.appendChild(overlay);
    document.body.style.overflow = 'hidden';
  } else {
    overlay.style.animation = 'none';
  }
  var startTab = wantedClassTab(classId) || 'stream';
  overlay.innerHTML =
    '<div class="class-view-banner" id="class-view-banner" style="background:' + (typeof prismPatternFill === 'function' ? prismPatternFill(color, classId) : ('linear-gradient(135deg,' + color + ' 0%,' + shadeColor(color,-40) + ' 100%)')) + '">'
    + '<button type="button" class="class-view-back" onclick="closeClassView()" title="Back" aria-label="Back"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button>'
    + '<div class="class-view-banner-content">'
    + '<div class="class-view-name">' + prismEscHtml(subject + (function () { var row = findJoinedClass(classId); var course = row && row.course_code ? row.course_code : ''; return course ? ' · ' + course : ''; })()) + '</div>'
    + '<div class="class-view-teacher" style="display:flex;align-items:center;gap:.5rem;opacity:.9;">' + buildTeacherChipInline(teacherId) + '</div>'
    + '</div>'
    + (code ? '<div class="class-view-code"> ' + prismEscHtml(code) + '</div>' : '')
    + '</div>'
    + '<div class="class-view-tabs">'
    + '<button class="class-view-tab' + (startTab === 'stream' ? ' active' : '') + '" data-tab="stream">Stream</button>'
    + '<button class="class-view-tab' + (startTab === 'work' ? ' active' : '') + '" data-tab="work">Work</button>'
    + '<button class="class-view-tab' + (startTab === 'people' ? ' active' : '') + '" data-tab="people">People</button>'
    + '</div>'
    + '<div class="class-view-body"><div class="class-view-content" id="class-panel-content"></div></div>';
  var classBanner = overlay.querySelector('#class-view-banner');
  var classCover = studentCardCover(classId);
  var classLook = { color: color, image: classCover || '' };
  if (classCover && typeof prismBannerApply === 'function') prismBannerApply(classBanner, classLook);
  if (typeof prismBannerMount === 'function') {
    prismBannerMount(classBanner, 'class-' + classId, classCover ? { saved: classLook } : {});
  }
  overlay.querySelectorAll('.class-view-tab').forEach(function(btn) {
    btn.addEventListener('click', function() {
      overlay.querySelectorAll('.class-view-tab').forEach(function(t){ t.classList.remove('active'); });
      btn.classList.add('active');
      try {
        var params = new URLSearchParams(window.location.search);
        if (String(params.get('class') || '') === String(classId)) {
          if (btn.dataset.tab && btn.dataset.tab !== 'stream') params.set('tab', btn.dataset.tab);
          else params.delete('tab');
          history.replaceState({ prismClass: classId }, '', 'index.html?' + params.toString());
        }
      } catch (e) { /* the tab still switches */ }
      refreshOpenClassScores(btn.dataset.tab, classId);
    });
  });
  document.getElementById('class-panel-content').innerHTML = buildPanel(startTab, classId);
  prismFitTurnInNotes(document.getElementById('class-panel-content'));
  if (!reuse) overlay.scrollTop = 0;
}

/** Opens the class panel immediately from cache, then refreshes from the API. */
async function openClassDetail(classId, teacherId, subject, color) {
  classId = String(classId);
  if (activeDetailId === classId && document.getElementById('class-view-overlay')) {
    var genKeep = ++__openClassGen;
    syncStudentClassContent(classId, { paint: true }).then(function() {
      if (genKeep === __openClassGen) refreshOpenClassPanel();
    }).catch(function() {});
    return;
  }
  activeDetailId = classId;
  if (typeof markSidebarClassActive === 'function') markSidebarClassActive(classId);
  paintClassOverlay(classId, teacherId, subject, color || '#7c3aed');
  try {
    var openNow = new URLSearchParams(window.location.search).get('class') || '';
    if (String(openNow) !== classId) history.pushState({ prismClass: classId }, '', 'index.html?class=' + encodeURIComponent(classId));
  } catch (histErr) { /* the class view still opens */ }
  var gen = ++__openClassGen;
  setTimeout(function () {
    syncStudentClassContent(classId, { paint: true }).then(function () {
  if (gen !== __openClassGen) return;
  refreshOpenClassPanel();
    }).catch(function () { /* keep the class that is already on screen */ });
  }, 0);
}

/** Darken/lighten a #RRGGBB for banner gradient (second arg shifts each RGB channel by `amt`, negative = darker). */
function shadeColor(hex, amt) {
  try {
    var r = parseInt(hex.slice(1,3),16), g = parseInt(hex.slice(3,5),16), b = parseInt(hex.slice(5,7),16);
    r = Math.max(0,Math.min(255,r+amt));
    g = Math.max(0,Math.min(255,g+amt));
    b = Math.max(0,Math.min(255,b+amt));
    return '#' + r.toString(16).padStart(2,'0') + g.toString(16).padStart(2,'0') + b.toString(16).padStart(2,'0');
  } catch(e) { return hex; }
}

function closeClassView(fromPop) {
  window.__streamFocusAsgn = '';
  closeStudentAssignmentModal();
  var overlay = document.getElementById('class-view-overlay');
  if (overlay) overlay.remove();
  document.body.style.overflow = '';
  activeDetailId = null;
  __openClassGen++;
  try {
    sessionStorage.removeItem('prism_open_class');
    sessionStorage.removeItem('prism_open_class_meta');
  } catch (e) { /* ignore */ }
  if (!fromPop) {
    try {
      if (new URLSearchParams(window.location.search).get('class')) history.replaceState(null, '', 'index.html');
    } catch (histErr) { /* the class view is already closed */ }
  }
  if (typeof markSidebarClassActive === 'function') markSidebarClassActive('');
  renderClasses();
}

window.addEventListener('popstate', function () {
  var id = '';
  try { id = new URLSearchParams(window.location.search).get('class') || ''; } catch (e) { id = ''; }
  if (!id) {
    if (document.getElementById('class-view-overlay')) closeClassView(true);
    return;
  }
  if (String(activeDetailId) === String(id)) return;
  tryOpenClassFromUrl();
});

function buildPanel(tab, classId) {
  if (tab === 'stream') return buildStreamPanel(classId);
  if (tab === 'work') return buildWorkPanel(classId);
  if (tab === 'people') return buildPeoplePanel(classId);
  return '';
}

var peopleCache = {};
var peopleReq = 0;

function peopleAvatarSrc(person) {
  if (person && typeof person === 'object') {
    return typeof prismPersonAvatarSrc === 'function' ? prismPersonAvatarSrc(person) : '';
  }
  if (typeof prismSafeAvatarUrl === 'function') return prismSafeAvatarUrl(person);
  return '';
}

function peopleAvatarHtml(person, tone) {
  var name = String((person && person.name) || '?').trim();
  var initial = (name.charAt(0) || '?').toUpperCase();
  var src = peopleAvatarSrc(person);
  if (src) return '<img class="people-av ' + tone + '" src="' + prismEscAttr(src) + '" alt="" data-av-fallback="' + prismEscAttr(initial) + '">';
  return '<span class="people-av ' + tone + '">' + prismEscHtml(initial) + '</span>';
}

function classTeacherFallback(classId) {
  var joined = getJoinedClasses();
  var keys = Object.keys(joined);
  for (var i = 0; i < keys.length; i++) {
    var row = joined[keys[i]];
    if (row && String(row.classId) === String(classId)) return getTeacherProfile(row.teacherId);
  }
  return { name: 'Teacher', avatar: null };
}

function peoplePeekAttrs(person, role) {
  if (!person || !person.id) return '';
  return ' data-peek-id="' + prismEscAttr(person.id) + '"'
    + ' data-peek-role="' + prismEscAttr(role || 'student') + '"'
    + ' data-peek-name="' + prismEscAttr(person.name || '') + '"'
    + ' data-peek-section="' + prismEscAttr(person.section || '') + '"';
}

function bindPeoplePeeks(root) {
  if (!root || typeof prismBindPeoplePeek !== 'function') return;
  root.querySelectorAll('[data-peek-id]').forEach(function (el) {
    var id = el.getAttribute('data-peek-id');
    if (!id) return;
    prismBindPeoplePeek(el, {
      id: id,
      name: el.getAttribute('data-peek-name') || '',
      role: el.getAttribute('data-peek-role') || 'student',
      section: el.getAttribute('data-peek-section') || ''
    });
  });
}

function renderPeopleHtml(data) {
  var teacher = (data && data.teacher) || { name: 'Teacher' };
  var students = ((data && data.students) || []).slice().sort(function (a, b) {
    var byName = String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' });
    if (byName) return byName;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
  var html = '<div class="people-block"><h2>Teacher</h2><div class="people-row"' + peoplePeekAttrs(teacher, 'teacher') + '>'
    + peopleAvatarHtml(teacher, 'teacher')
    + '<div class="people-main"><div class="people-name">' + prismEscHtml(teacher.name || 'Teacher') + '</div>'
    + '<div class="people-meta">Teacher</div></div></div></div>';
  html += '<div class="people-block"><h2>Classmates</h2>';
  if (!students.length) {
    html += '<div class="empty-state">No classmates yet.</div>';
  } else {
    students.forEach(function (s) {
      var mine = String(s.id) === String(STUDENT_ID);
      html += '<div class="people-row"' + peoplePeekAttrs(s, 'student') + '>'
        + peopleAvatarHtml(s, 'student')
        + '<div class="people-main"><div class="people-name">' + prismEscHtml(s.name || 'Student') + '</div>'
        + (s.section ? '<div class="people-meta">' + prismEscHtml(s.section) + '</div>' : '')
        + '</div>'
        + (mine ? '<span class="people-you">You</span>' : '')
        + '</div>';
    });
  }
  html += '</div>';
  return html;
}

function paintPeoplePanel(classId) {
  var panel = document.getElementById('class-panel-content');
  var tab = document.querySelector('.class-view-tab.active');
  if (!panel || !tab || tab.getAttribute('data-tab') !== 'people') return;
  if (String(activeDetailId) !== String(classId)) return;
  var data = peopleCache[String(classId)];
  if (!data) return;
  panel.innerHTML = renderPeopleHtml(data);
  bindPeoplePeeks(panel);
}

function loadClassPeople(classId) {
  var req = ++peopleReq;
  var task = (typeof PrismClasses !== 'undefined' && PrismClasses.getMembers)
    ? PrismClasses.getMembers(classId)
    : Promise.reject(new Error('People list is unavailable'));
  task.then(function (data) {
    if (!data.teacher || !data.teacher.name) {
      data.teacher = classTeacherFallback(classId);
    }
    peopleCache[String(classId)] = data;
    if (req !== peopleReq) return;
    paintPeoplePanel(classId);
  }).catch(function () {
    if (req !== peopleReq) return;
    if (peopleCache[String(classId)]) return;
    var panel = document.getElementById('class-panel-content');
    var tab = document.querySelector('.class-view-tab.active');
    if (!panel || !tab || tab.getAttribute('data-tab') !== 'people') return;
    if (String(activeDetailId) !== String(classId)) return;
    panel.innerHTML = '<div class="empty-state">Could not load the class members.</div>';
  });
}

function buildPeoplePanel(classId) {
  var cached = peopleCache[String(classId)];
  loadClassPeople(classId);
  if (cached) return renderPeopleHtml(cached);
  return '<div class="prism-wait prism-wait-only" role="status" aria-label="Please wait"></div>';
}

var classPanelToken = 0;
function paintOpenClassPanel(tab, classId) {
  var panel = document.getElementById('class-panel-content');
  if (!panel || String(activeDetailId) !== String(classId)) return;
  snapshotOpenAcc(panel);
  panel.innerHTML = buildPanel(tab, classId);
  bindPeoplePeeks(panel);
  prismFitTurnInNotes(panel);
}
function refreshOpenClassScores(tab, classId, opts) {
  if (!(opts && opts.quiet)) paintOpenClassPanel(tab, classId);
  if (tab !== 'stream' && tab !== 'work') return Promise.resolve();
  var token = ++classPanelToken;
  var subKey = 'prism_asgn_mine_' + STUDENT_ID + '_' + classId;
  var quizKey = 'prism_quiz_scores_' + STUDENT_ID;
  var subBefore = '';
  var quizBefore = '';
  try { subBefore = localStorage.getItem(subKey) || ''; } catch (e) {}
  try { quizBefore = localStorage.getItem(quizKey) || ''; } catch (e2) {}
  var jobs = [];
  if (typeof PrismSubmissions !== 'undefined' && PrismSubmissions.getMineForClass) {
    jobs.push(PrismSubmissions.getMineForClass(classId).then(function (rows) {
      localStorage.setItem(subKey, JSON.stringify(rows || []));
    }));
  }
  if (typeof PrismQuizzes !== 'undefined' && PrismQuizzes.getMyScores) {
    jobs.push(PrismQuizzes.getMyScores().then(function (apiScores) {
      var scores = getScores();
      Object.keys(apiScores || {}).forEach(function (id) { scores[id] = apiScores[id]; });
      saveScores(scores);
    }));
  }
  if (!jobs.length) return Promise.resolve();
  return Promise.all(jobs).then(function () {
    if (token !== classPanelToken || String(activeDetailId) !== String(classId)) return;
    var subAfter = '';
    var quizAfter = '';
    try { subAfter = localStorage.getItem(subKey) || ''; } catch (e3) {}
    try { quizAfter = localStorage.getItem(quizKey) || ''; } catch (e4) {}
    if (subAfter === subBefore && quizAfter === quizBefore) return;
    var current = document.querySelector('#class-view-overlay .class-view-tab.active');
    if (current && current.getAttribute('data-tab') !== tab) return;
    paintOpenClassPanel(tab, classId);
  }, function () {});
}
function showStudentClassTab(tab) {
  var overlay = document.getElementById('class-view-overlay');
  if (!overlay || !activeDetailId) return Promise.resolve();
  overlay.querySelectorAll('.class-view-tab').forEach(function (btn) {
    btn.classList.toggle('active', btn.getAttribute('data-tab') === tab);
  });
  return refreshOpenClassScores(tab, activeDetailId);
}

function openWorkInStream(classId, asgnId) {
  window.__streamFocusAsgn = String(asgnId);
  Promise.resolve(showStudentClassTab('stream')).then(function () {
    var el = document.getElementById('stream-asgn-' + asgnDomId(asgnId));
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
  });
}




/** Link stream post text/attachment fields to a material record (title match, then url/file_path). */
function resolveStudentStreamMaterial(classId, p) {
  if (p.type !== 'material') return null;
  var items = listForClass(getMaterials(), classId);
  var tm = p.body && p.body.match(/New material: "([^"]+)"/);
  if (tm) {
    var found = items.find(function(it) { return it.title === tm[1]; });
    if (found) return found;
  }
  var att = (p.attachment || '').trim();
  return items.find(function(it) {
    return it.url === att || it.file_name === att || (it.file_path && it.file_path === att);
  }) || null;
}

/** View/Download HTML for materials: server path, base64 cache, or raw URL in attachment. */
function streamMaterialActionsStudent(classId, p) {
  if (p.type !== 'material') return '';
  var mat = resolveStudentStreamMaterial(classId, p);
  var att = (p.attachment || '').trim();
  var btn = 'display:inline-flex;align-items:center;gap:.35rem;padding:.45rem .95rem;border-radius:10px;font-size:.82rem;font-weight:700;text-decoration:none;';
  var row = 'margin-top:.8rem;display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;';
  var bits = '';
  if (mat && mat.file_path) {
    bits += '<button type="button" onclick=\'prismOpenMaterialUrl('+JSON.stringify(mat.file_path)+','+JSON.stringify(mat.mime_type||'')+','+JSON.stringify(mat.file_name||'')+')\' style="'+btn+'background:linear-gradient(135deg,#7c3aed,#6d28d9);color:#fff;border:none;cursor:pointer;">View</button>';
  }
  if (mat && !mat.file_path && (mat.file_data || mat.file_name)) {
    bits += '<button type="button" onclick="previewStudentMaterialBlob(\''+classId+'\',\''+mat.id+'\')" style="'+btn+'background:linear-gradient(135deg,#7c3aed,#6d28d9);color:#fff;border:none;cursor:pointer;">View</button>';
  }
  var hrefM = '';
  if (mat && mat.url) {
    hrefM = typeof prismNormalizeHttpUrl === 'function' ? (prismNormalizeHttpUrl(mat.url) || mat.url) : mat.url;
  } else if (att.indexOf('http') === 0) {
    hrefM = att;
  }
  if (hrefM && (hrefM.indexOf('http') === 0 || hrefM.indexOf('www.') === 0)) {
    bits += '<a href="'+prismEscAttr(hrefM)+'" target="_blank" rel="noopener" style="'+btn+'background:linear-gradient(135deg,#7c3aed,#6d28d9);color:#fff;"> Open link</a>';
  } else if (!bits && att.charAt(0) === '/') {
    bits += '<button type="button" onclick=\'prismOpenMaterialUrl('+JSON.stringify(att)+',"","")\' style="'+btn+'background:linear-gradient(135deg,#7c3aed,#6d28d9);color:#fff;border:none;cursor:pointer;"> Open</button>';
  }
  return bits ? '<div style="'+row+'">'+bits+'</div>' : '';
}

function downloadStudentMaterial(classId, id) {
  previewStudentMaterialBlob(classId, id);
}
async function previewStudentMaterialBlob(classId, id) {
  var items = listForClass(getMaterials(), classId);
  var it = items.find(function(x) { return String(x.id) === String(id); });
  if (!it) return;
  var src = it.file_path || it.file_data || '';
  var mime = it.mime_type || '';
  var name = it.file_name || it.title || 'file';
  if (!src && typeof apiGet === 'function') {
    try {
      var data = await apiGet('content', 'material_file', { id: id });
      src = data.file_path || data.file_data || '';
      mime = data.mime_type || mime;
      name = data.file_name || name;
    } catch (e) { return; }
  }
  if (!src || typeof prismOpenMaterialUrl !== 'function') return;
  prismOpenMaterialUrl(src, mime, name);
}

function prismEscAttr(s) {
  return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
}
function prismEscHtml(s) {
  return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
function asgnDomId(id) { return String(id).replace(/[^a-zA-Z0-9_-]/g, '_'); }
/** Normalize API/localStorage assignment row (snake_case + occasional camelCase). */
function normalizeAssignmentForUI(a) {
  if (!a) return a;
  var o = Object.assign({}, a);
  o.attach_url = String(o.attach_url || o.attachUrl || '').trim();
  o.attach_file_path = String(o.attach_file_path || o.attachFilePath || '').trim();
  o.attach_file_name = String(o.attach_file_name || o.attachFileName || '').trim();
  o.attach_mime = String(o.attach_mime || o.attachMime || '').trim();
  o.target_section = o.target_section != null ? String(o.target_section).trim() : '';
  o.instructions = o.instructions != null ? o.instructions : '';
  if (!o.due) o.due = o.due_date || '';
  o.due_time = o.due_time || o.dueTime || '';
  if (o.pts == null && o.points != null) o.pts = o.points;
  return o;
}
function getSubmissionMap(classId) {
  try {
    var raw = localStorage.getItem('prism_asgn_mine_'+STUDENT_ID+'_'+classId);
    var rows = raw ? JSON.parse(raw) : [];
    var m = {};
    (rows || []).forEach(function(r) {
      var aid = r.assignment_id != null ? String(r.assignment_id) : (r.assignmentId != null ? String(r.assignmentId) : '');
      if (aid) m[aid] = r;
    });
    return m;
  } catch (e) { return {}; }
}

function studentAbsUploadUrl(path) {
  if (typeof prismResolveUploadUrl === 'function') return prismResolveUploadUrl(path);
  if (!path) return '';
  var s = String(path);
  if (/^https?:\/\//i.test(s)) return s;
  if (s.charAt(0) === '/') return (window.location.origin || '') + s;
  try { return new URL(s, window.location.href).href; } catch (e) { return s; }
}
function studentIsImageMime(mime, name) {
  var m = String(mime || '').toLowerCase();
  if (m.indexOf('image/') === 0) return true;
  var ext = (String(name || '').split('.').pop() || '').toLowerCase();
  return ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg'].indexOf(ext) >= 0;
}
function studentHasSubmission(sub) {
  if (!sub) return false;
  var json = sub.attachments_json != null ? String(sub.attachments_json).trim() : '';
  return !!(sub.note || sub.link_url || sub.file_path || sub.file_name || sub.file_data || (json && json !== '[]' && json !== 'null'));
}
function studentSubmissionFilesHtml(sub) {
  if (!sub) return '';
  var parts = [];
  if (sub.link_url && String(sub.link_url).trim()) {
    var rawLink = String(sub.link_url).trim();
    var href = typeof prismNormalizeHttpUrl === 'function' ? (prismNormalizeHttpUrl(rawLink) || rawLink) : rawLink;
    parts.push('<a class="asgn-file-row" href="' + prismEscAttr(href) + '" target="_blank" rel="noopener">' + prismEscHtml(rawLink) + '</a>');
  }
  var items = [];
  var parsed = null;
  try {
    if (sub.attachments_json != null && sub.attachments_json !== '') {
      var raw = sub.attachments_json;
      if (typeof raw === 'string') {
        var t = raw.trim();
        parsed = t ? JSON.parse(t) : [];
      } else if (Array.isArray(raw)) {
        parsed = raw;
      }
    }
  } catch (e) { parsed = null; }
  var hasList = Array.isArray(parsed) && parsed.length > 0;
  if (hasList) {
    parsed.forEach(function(a) {
      if (a && a.path) items.push({ path: a.path, mime: a.mime || '', name: a.name || 'file' });
    });
  }
  if (!items.length && sub.file_path) {
    items.push({ path: sub.file_path, mime: sub.mime_type || '', name: sub.file_name || 'file' });
  }
  var inlineCount = 0;
  if (hasList) parsed.forEach(function(a) { if (a && a.inline) inlineCount++; });

  items.forEach(function(it) {
    var name = it.name || 'file';
    parts.push('<button type="button" class="asgn-file-row" onclick=\'prismOpenMaterialUrl(' + JSON.stringify(it.path) + ',' + JSON.stringify(it.mime || '') + ',' + JSON.stringify(name) + ')\'>' + prismEscHtml(name) + '</button>');
  });
  if ((sub.file_data || sub.file_name) && !items.length) {
    var fn = prismEscHtml(sub.file_name || 'Submitted file');
    var openInline = sub.file_data
      ? ' onclick=\'prismOpenMaterialUrl(' + JSON.stringify(sub.file_data) + ',' + JSON.stringify(sub.mime_type || '') + ',' + JSON.stringify(sub.file_name || 'submission') + ')\''
      : '';
    parts.push('<button type="button" class="asgn-file-row student-sub-dl-btn"' + openInline + '>' + fn + '</button>');
  } else if (inlineCount > 0 && !items.length && !sub.file_data && parsed) {
    parsed.forEach(function(a) {
      if (a && a.inline) parts.push('<div class="asgn-file-row">' + prismEscHtml(a.name || 'file') + '</div>');
    });
  }
  return parts.join('');
}
function studentTurnInBlock(classId, a) {
  var sid = asgnDomId(a.id);
  var sub = getSubmissionMap(classId)[String(a.id)];
  var hasSub = studentHasSubmission(sub);
  var lock = typeof prismWorkLockReason === 'function' ? prismWorkLockReason(a) : '';
  if (!hasSub && lock) {
    return '<p class="asgn-lock">' + (lock === 'closed'
      ? 'Your teacher closed this assignment.'
      : 'The deadline has passed. Contact your teacher if you still need to turn this in.') + '</p>';
  }
  if (hasSub) {
    var note = sub.note ? String(sub.note).trim() : '';
    var noteHtml = note
      ? '<div class="asgn-done-note">' + (typeof prismLinkifyHtml === 'function' ? prismLinkifyHtml(note) : prismEscHtml(note)) + '</div>'
      : '';
    var actions = '<button type="button" class="asgn-send is-done" disabled>Turned in</button>';
    if (!lock) {
      actions += '<button type="button" class="asgn-unsubmit" onclick=\'unsubmitStudentAssignment(' + JSON.stringify(classId) + ',' + JSON.stringify(a.id) + ')\'>Unsubmit</button>';
    }
    return '<div class="asgn-turnin is-done">'
      + '<div class="asgn-turnin-title">Your work</div>'
      + noteHtml
      + studentSubmissionFilesHtml(sub)
      + '<div class="asgn-actions">' + actions + '</div>'
      + '</div>';
  }
  var pickOnchange = 'onStudentAsgnFilesChosen(' + JSON.stringify(classId) + ',' + JSON.stringify(a.id) + ',this)';
  return '<div class="asgn-turnin">'
    + '<div class="asgn-turnin-title">Your work</div>'
    + '<textarea id="asgn-note-' + sid + '" rows="8" placeholder="Write your response…" oninput="prismFitTurnInNote(this)"></textarea>'
    + '<div id="asgn-file-chosen-' + sid + '" class="pf-chips" style="display:none;"></div>'
    + '<div class="asgn-row">'
    + '<label class="asgn-link-label"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.1.1l2.8-2.8a5 5 0 0 0-7.1-7.1L11 4.9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M14 11a5 5 0 0 0-7.1-.1L4.1 13.7a5 5 0 0 0 7.1 7.1L13 19.1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>'
    + '<input type="url" id="asgn-link-' + sid + '" placeholder="Paste a link"/></label>'
    + '<button type="button" class="asgn-tool" title="Attach up to 5 files" aria-label="Attach files" onclick="document.getElementById(\'asgn-file-' + sid + '\').click()">'
    + '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.4 11.6l-8.5 8.5a5 5 0 0 1-7.1-7.1l8.5-8.5a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-2.8-2.8l7.8-7.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>'
    + '<button type="button" class="asgn-send" id="asgn-submit-' + sid + '" onclick=\'submitStudentAssignment(' + JSON.stringify(classId) + ',' + JSON.stringify(a.id) + ')\'>Turn in</button>'
    + '</div>'
    + '<input type="file" id="asgn-file-' + sid + '" multiple accept=".pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.txt,.png,.jpg,.jpeg,.gif,.webp,.svg,.bmp,.mp4,.webm,.mov,.ogg,.ogv,.zip" style="display:none;" onchange=\'' + pickOnchange + '\'/>'
    + '</div>';
}
window.__studentAsgnPickedFiles = window.__studentAsgnPickedFiles || {};
function studentAsgnFileKey(classId, asgnId) {
  return String(classId) + '|' + String(asgnId);
}
function studentPickedFiles(classId, asgnId) {
  return window.__studentAsgnPickedFiles[studentAsgnFileKey(classId, asgnId)] || [];
}
function paintStudentPickedFiles(classId, asgnId) {
  var list = studentPickedFiles(classId, asgnId);
  var label = document.getElementById('asgn-file-chosen-' + asgnDomId(asgnId));
  if (!label) return;
  if (!list.length) {
    label.style.display = 'none';
    label.innerHTML = '';
    return;
  }
  label.style.display = 'flex';
  label.innerHTML = list.map(function (file, index) {
    return '<span class="pf-chip">' + prismEscHtml(file.name)
      + '<button type="button" aria-label="Remove ' + prismEscAttr(file.name) + '" onclick=\'event.stopPropagation();removeStudentAsgnFile('
      + JSON.stringify(classId) + ',' + JSON.stringify(asgnId) + ',' + index + ')\'>\u00d7</button></span>';
  }).join('');
}
function removeStudentAsgnFile(classId, asgnId, index) {
  var list = studentPickedFiles(classId, asgnId).slice();
  if (index < 0 || index >= list.length) return;
  list.splice(index, 1);
  window.__studentAsgnPickedFiles[studentAsgnFileKey(classId, asgnId)] = list;
  paintStudentPickedFiles(classId, asgnId);
}
function onStudentAsgnFilesChosen(classId, asgnId, input) {
  var files = input && input.files ? Array.prototype.slice.call(input.files) : [];
  var maxBytes = typeof PRISM_MAX_FILE_BYTES === 'number' ? PRISM_MAX_FILE_BYTES : 15 * 1024 * 1024;
  var kept = studentPickedFiles(classId, asgnId).slice();
  var overCap = false;
  for (var i = 0; i < files.length; i++) {
    var f = files[i];
    if (f.size > maxBytes) {
      alert(f.name + ' is too large. Max 15 MB. For longer videos, paste a YouTube link instead.');
      continue;
    }
    if (typeof prismAllowedUploadExt === 'function' && !prismAllowedUploadExt(f.name)) {
      alert(f.name + ' is not an allowed type. Use PDF, image, video, PPT, Word, Excel, text, or ZIP.');
      continue;
    }
    if (kept.length >= 5) { overCap = true; continue; }
    kept.push(f);
  }
  if (overCap) alert('You can attach up to 5 files.');
  if (input) input.value = '';
  window.__studentAsgnPickedFiles[studentAsgnFileKey(classId, asgnId)] = kept;
  paintStudentPickedFiles(classId, asgnId);
}

async function refreshStudentWorkView(classId, asgnId) {
  window.__streamFocusAsgn = String(asgnId);
  closeStudentAssignmentModal();
  await syncStudentClassContent(classId);
  var ov = document.getElementById('class-view-overlay');
  if (ov && String(activeDetailId) === String(classId)) {
    var activeTab = ov.querySelector('.class-view-tab.active');
    var tab = activeTab ? activeTab.dataset.tab : 'stream';
    var el = document.getElementById('class-panel-content');
    if (el) {
      snapshotOpenAcc(el);
      el.innerHTML = buildPanel(tab, classId);
      bindPeoplePeeks(el);
      prismFitTurnInNotes(el);
    }
  }
  var focused = document.getElementById('stream-asgn-' + asgnDomId(asgnId));
  if (focused && focused.scrollIntoView) focused.scrollIntoView({ block: 'nearest' });
}

/** Submit note/link/files to API, reload class data, refresh open overlay panel if still on this class. */
async function submitStudentAssignment(classId, asgnId) {
  var sid = asgnDomId(asgnId);
  var noteEl = document.getElementById('asgn-note-'+sid);
  var linkEl = document.getElementById('asgn-link-'+sid);
  var note = noteEl ? noteEl.value.trim() : '';
  var linkUrl = linkEl ? linkEl.value.trim() : '';
  if (linkUrl && typeof prismNormalizeHttpUrl === 'function') {
    linkUrl = prismNormalizeHttpUrl(linkUrl) || linkUrl;
  }
  var files = studentPickedFiles(classId, asgnId);
  var prev = getSubmissionMap(classId)[String(asgnId)];
  var hasExistingFiles = prev && (prev.file_path || prev.file_name || prev.file_data || (prev.attachments_json && String(prev.attachments_json).trim() && String(prev.attachments_json).trim() !== '[]'));
  if (!note && !linkUrl && !files.length && !hasExistingFiles) {
    alert('Add a written response, a file (PDF, image, video…), or a link.');
    return;
  }
  var payload = { assignment_id: asgnId, class_id: classId, note: note, link_url: linkUrl };
  if (files.length) payload.files = files;
  var submitBtn = document.getElementById('asgn-submit-' + sid);
  if (typeof prismSetBusy === 'function') prismSetBusy(submitBtn, true, 'Submitting…');
  try {
    await PrismSubmissions.submit(payload);
    window.__studentAsgnPickedFiles[studentAsgnFileKey(classId, asgnId)] = [];
    await refreshStudentWorkView(classId, asgnId);
  } catch (err) {
    alert(err.message || 'Could not submit.');
  } finally {
    if (typeof prismSetBusy === 'function') prismSetBusy(submitBtn, false);
  }
}

async function unsubmitStudentAssignment(classId, asgnId) {
  if (!confirm('Unsubmit this work? It comes off the assignment, and you can turn it in again before the deadline.')) return;
  var btn = document.querySelector('#class-panel-content .asgn-unsubmit, #student-asgn-modal-overlay .asgn-unsubmit');
  if (typeof prismSetBusy === 'function') prismSetBusy(btn, true, 'Unsubmitting…');
  try {
    await PrismSubmissions.unsubmit({ assignment_id: asgnId, class_id: classId });
    try {
      var key = 'prism_asgn_mine_' + STUDENT_ID + '_' + classId;
      var rows = JSON.parse(localStorage.getItem(key) || '[]');
      rows = (rows || []).filter(function (r) {
        var aid = r.assignment_id != null ? String(r.assignment_id) : (r.assignmentId != null ? String(r.assignmentId) : '');
        return aid !== String(asgnId);
      });
      localStorage.setItem(key, JSON.stringify(rows));
    } catch (e) {}
    await refreshStudentWorkView(classId, asgnId);
  } catch (err) {
    alert(err.message || 'Could not unsubmit.');
  } finally {
    if (typeof prismSetBusy === 'function') prismSetBusy(btn, false);
  }
}

function postVisibleToThisStudent(p) {
  var me = String(sessionStorage.getItem('prism_user_id') || '');
  var who = String(p && (p.target_student || '') || '').trim();
  if (who && who !== me) return false;
  var aimed = String(p && p.target_section || '').trim();
  var mine = String(sessionStorage.getItem('prism_section') || '').trim();
  if (aimed && mine && aimed !== mine) return false;
  return true;
}
function postsNewestFirstStudent(arr) {
  return arr.slice().sort(function(a, b) {
    var ta = new Date(a.created_at || a.date || 0).getTime();
    var tb = new Date(b.created_at || b.date || 0).getTime();
    return tb - ta;
  });
}

function postBelongsToStudentClass(p, classId) {
  var cid = String(classId);
  var pc = String(p.classId != null ? p.classId : (p.class_id != null ? p.class_id : ''));
  return pc === cid;
}

function resolveStudentStreamAssignment(classId, p) {
  if (!p || p.type !== 'assignment') return null;
  var match = p.body && String(p.body).match(/New assignment: "([^"]+)"/);
  if (!match) return null;
  var items = listForClass(getAssignments(), classId);
  for (var i = 0; i < items.length; i++) {
    var row = normalizeAssignmentForUI(items[i]);
    if (row.title === match[1]) return row;
  }
  return null;
}

function studentWorkState(a, sub) {
  var hasSub = studentHasSubmission(sub);
  var lock = typeof prismWorkLockReason === 'function' ? prismWorkLockReason(a) : '';
  var dueLine = a.due && typeof prismFormatAssignmentDue === 'function' ? prismFormatAssignmentDue(a.due, a.due_time) : (a.due || '');
  if (hasSub) return { key: 'done', label: 'Turned in', rank: 2 };
  if (lock === 'closed') return { key: 'missing', label: 'Closed', rank: 0 };
  if (lock === 'deadline') return { key: 'missing', label: 'Missing', rank: 0 };
  return { key: 'due', label: dueLine ? ('Due ' + dueLine) : 'Due', rank: 1 };
}

function prismFitTurnInNote(el) {
  if (!el) return;
  el.style.height = 'auto';
  var next = el.scrollHeight;
  if (!next) return;
  el.style.height = (next + 4) + 'px';
}
function studentAccIsOpen(key, fallback) {
  if (fallback) return true;
  var map = window.__openStudentAcc;
  var id = String(activeDetailId || '') + ':' + key;
  if (map && Object.prototype.hasOwnProperty.call(map, id)) return !!map[id];
  return false;
}
function snapshotOpenAcc(root) {
  if (!root || !root.querySelectorAll || !activeDetailId) return;
  if (!window.__openStudentAcc) window.__openStudentAcc = {};
  var cid = String(activeDetailId);
  root.querySelectorAll('details[data-acc]').forEach(function (el) {
    window.__openStudentAcc[cid + ':' + el.getAttribute('data-acc')] = !!el.open;
  });
}
function prismRememberAcc(details) {
  if (!details || !details.getAttribute || !activeDetailId) return;
  var key = details.getAttribute('data-acc');
  if (!key) return;
  if (!window.__openStudentAcc) window.__openStudentAcc = {};
  window.__openStudentAcc[String(activeDetailId) + ':' + key] = !!details.open;
}
function prismFitTurnInNotes(root) {
  if (root && root.tagName === 'DETAILS') prismRememberAcc(root);
  var scope = root && root.querySelectorAll ? root : document;
  function run() {
    scope.querySelectorAll('.asgn-turnin textarea').forEach(prismFitTurnInNote);
  }
  run();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
}
function prismGuardOpenCards() {
  var wheelAt = 0;
  var press = null;
  function markWheel() { wheelAt = Date.now(); }
  window.addEventListener('wheel', markWheel, { capture: true, passive: true });
  window.addEventListener('touchmove', markWheel, { capture: true, passive: true });
  document.addEventListener('pointerdown', function (e) {
    var summary = e.target && e.target.closest && e.target.closest('.student-mat-acc > summary, .student-asgn-acc > summary');
    press = summary ? { x: e.clientX, y: e.clientY, t: Date.now(), node: summary, moved: false } : null;
  }, true);
  document.addEventListener('pointermove', function (e) {
    if (!press || press.moved) return;
    if (Math.abs(e.clientX - press.x) + Math.abs(e.clientY - press.y) > 8) press.moved = true;
  }, true);
  function scrollClose(details) {
    var recentWheel = Date.now() - wheelAt < 400;
    var realPress = press && !press.moved && Date.now() - press.t < 700 && (!details || details.contains(press.node));
    return recentWheel && !realPress;
  }
  document.addEventListener('click', function (e) {
    var summary = e.target && e.target.closest && e.target.closest('.student-mat-acc > summary, .student-asgn-acc > summary');
    if (!summary) return;
    var dragging = press && press.node === summary && press.moved;
    if (dragging || scrollClose(summary.parentElement)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
  document.addEventListener('toggle', function (e) {
    var details = e.target;
    if (!details || !details.classList) return;
    if (!details.classList.contains('student-mat-acc') && !details.classList.contains('student-asgn-acc')) return;
    if (!details.open && scrollClose(details)) {
      requestAnimationFrame(function () { details.open = true; });
      return;
    }
    prismRememberAcc(details);
  }, true);
}
function studentAssignmentStreamHtml(classId, a, startOpen) {
  var sub = getSubmissionMap(classId)[String(a.id)];
  var state = studentWorkState(a, sub);
  var dueLine = a.due && typeof prismFormatAssignmentDue === 'function' ? prismFormatAssignmentDue(a.due, a.due_time) : (a.due || '');
  var instructions = String(a.instructions || '').trim();
  var metaBits = [];
  if (a.pts) metaBits.push(a.pts + ' points');
  metaBits.push(dueLine ? ('Due ' + dueLine) : 'No due date');
  if (state.key !== 'due') metaBits.push(state.label);
  var scored = sub && sub.score != null && String(sub.score) !== '';
  var scoreBadge = scored
    ? '<div class="asgn-score"><b>' + prismEscHtml(String(sub.score)) + (a.pts ? '<small>/' + prismEscHtml(String(a.pts)) + '</small>' : '') + '</b><span>Score</span></div>'
    : '';
  var accKey = 'asgn-' + asgnDomId(a.id);
  var html = '<details class="student-mat-acc" data-acc="' + prismEscAttr(accKey) + '"' + (studentAccIsOpen(accKey, startOpen) ? ' open' : '') + ' ontoggle="prismFitTurnInNotes(this)">'
    + '<summary><div class="mat-icon-box" style="background:#fce7f3;">ASG</div>'
    + '<div class="mat-info"><div class="mat-title">' + prismEscHtml(a.title || 'Assignment') + '</div>'
    + '<div class="mat-meta">' + prismEscHtml(metaBits.join(' · ')) + '</div></div>'
    + scoreBadge + '</summary>'
    + '<div class="student-mat-body">';
  if (instructions) {
    html += '<div class="student-mat-note">' + (typeof prismLinkifyHtml === 'function' ? prismLinkifyHtml(instructions) : prismEscHtml(instructions)) + '</div>';
  }
  if (a.attach_url) {
    var href = typeof prismNormalizeHttpUrl === 'function' ? (prismNormalizeHttpUrl(a.attach_url) || a.attach_url) : a.attach_url;
    var embedded = studentMaterialEmbedHtml(href);
    html += embedded || ('<a class="student-mat-link" href="' + prismEscAttr(href) + '" target="_blank" rel="noopener">' + prismEscHtml(href) + '</a>');
  }
  if (a.attach_file_path) {
    html += '<button type="button" class="asgn-file-row" onclick=\'prismOpenMaterialUrl(' + JSON.stringify(a.attach_file_path) + ',' + JSON.stringify(a.attach_mime || '') + ',' + JSON.stringify(a.attach_file_name || 'Attachment') + ')\'>' + prismEscHtml(a.attach_file_name || 'Attachment') + '</button>';
  }
  html += studentTurnInBlock(classId, a);
  return html + '</div></details>';
}

function studentQuizKind(quiz) {
  var type = String((quiz && quiz.type) || 'quiz').toLowerCase();
  if (type === 'exam') return { label: 'EXM', bg: '#fee2e2', name: 'Exam' };
  if (type === 'activity') return { label: 'ACT', bg: '#ffedd5', name: 'Activity' };
  return { label: 'QUIZ', bg: '#ede9fe', name: 'Quiz' };
}

function studentQuizQuestionCount(quiz, body) {
  var n = quiz && Array.isArray(quiz.questions) ? quiz.questions.length : 0;
  if (n) return n;
  var match = String(body || '').match(/(\d+)\s+questions/i);
  return match ? parseInt(match[1], 10) : 0;
}

function studentQuizStreamHtml(quiz, scoreVal, done, body) {
  var kind = studentQuizKind(quiz);
  var qDue = quiz.due || quiz.due_date || '';
  var dueLine = qDue && typeof prismFormatAssignmentDue === 'function' ? prismFormatAssignmentDue(qDue, quiz.due_time) : (qDue || '');
  var qLock = !done && typeof prismWorkLockReason === 'function' ? prismWorkLockReason(quiz) : '';
  var overdue = qLock === 'deadline' || (!qLock && qDue && typeof prismIsPastDue === 'function' && prismIsPastDue(qDue, quiz.due_time) && !done);
  var qCount = studentQuizQuestionCount(quiz, body);
  var points = quiz.totalPoints;
  if (!points) {
    var ptsMatch = String(body || '').match(/(\d+)\s+pts/i);
    if (ptsMatch) points = ptsMatch[1];
  }
  var metaBits = [];
  if (qCount) metaBits.push(qCount + (qCount === 1 ? ' question' : ' questions'));
  if (points) metaBits.push(points + ' points');
  metaBits.push(dueLine ? ('Due ' + dueLine) : 'No due date');
  if (done) metaBits.push('Turned in');
  else if (qLock === 'closed') metaBits.push('Closed');
  else if (overdue) metaBits.push('Missing');
  var scoreBadge = done
    ? '<div class="asgn-score"><b>' + prismEscHtml(String(scoreVal)) + (points ? '<small>/' + prismEscHtml(String(points)) + '</small>' : '') + '</b><span>Score</span></div>'
    : '';
  var action = '';
  var noun = kind.name.toLowerCase();
  if (!done && qLock === 'closed') {
    action = '<p class="asgn-lock">Your teacher closed this ' + noun + '.</p>';
  } else if (!done && overdue) {
    action = '<p class="asgn-lock">This ' + noun + ' is past its due date. Contact your teacher if you need an extension.</p>';
  } else if (!done) {
    action = '<div class="asgn-actions"><button type="button" class="asgn-send" onclick="window.location.href=\'quizzes.html?quiz=' + encodeURIComponent(quiz.id) + '\'">Take ' + kind.name + '</button></div>';
  } else {
    action = '<p class="asgn-done-note">Turned in.</p>';
  }
  var accKey = 'quiz-' + asgnDomId(quiz.id);
  return '<details class="student-mat-acc" data-acc="' + prismEscAttr(accKey) + '"' + (studentAccIsOpen(accKey, false) ? ' open' : '') + '>'
    + '<summary><div class="mat-icon-box" style="background:' + kind.bg + ';">' + kind.label + '</div>'
    + '<div class="mat-info"><div class="mat-title">' + prismEscHtml(quiz.title || kind.name) + '</div>'
    + '<div class="mat-meta">' + prismEscHtml(metaBits.join(' · ')) + '</div></div>'
    + scoreBadge + '</summary>'
    + '<div class="student-mat-body">' + action + '</div></details>';
}

/** Stream tab: posts newest-first; quiz posts match quiz row by id or title; material posts get View/Download. */
function buildStreamPanel(classId) {
  var posts = postsNewestFirstStudent(getPosts().filter(function(p){ return postBelongsToStudentClass(p, classId) && postVisibleToThisStudent(p); }));
  var scores = getScores();
  var allQuizzes = getTeacherQuizzes().filter(function(q){ return String(q.classId || q.class_id) === String(classId) && q.published; });
  var focusId = window.__streamFocusAsgn ? String(window.__streamFocusAsgn) : '';
  var seenFocus = false;
  var html = posts.map(function(p) {
    var dl = new Date(p.date || p.created_at).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
    if (String(p.target_student || '').trim()) dl += ' · For you';
    // For quiz-type posts, find matching quiz and render a Take Quiz button
    var quizCardHtml = '';
    var quizBadge = '';
    if (p.type === 'quiz') {
      var matchedQuiz = null;
      if (p.quizId) {
        matchedQuiz = allQuizzes.find(function(q){ return String(q.id) === String(p.quizId); });
      }
      if (!matchedQuiz) {
        var titleMatch = p.body && p.body.match(/New quiz: "([^"]+)"/);
        if (titleMatch) {
          matchedQuiz = allQuizzes.find(function(q){ return q.title === titleMatch[1]; });
        }
      }
      if (matchedQuiz) {
        var done = scores[matchedQuiz.id] !== undefined || scores[String(matchedQuiz.id)] !== undefined;
        var scoreVal = scores[matchedQuiz.id] !== undefined ? scores[matchedQuiz.id] : scores[String(matchedQuiz.id)];
        quizCardHtml = studentQuizStreamHtml(matchedQuiz, scoreVal, done, p.body || '');
        quizBadge = studentQuizKind(matchedQuiz).name;
      }
    }
    var materialCardHtml = '';
    if (p.type === 'material') {
      var streamMat = resolveStudentStreamMaterial(classId, p);
      materialCardHtml = streamMat
        ? studentMaterialCardHtml(classId, streamMat)
        : studentMaterialCardHtml(classId, {
            title: 'Material',
            desc: p.body || '',
            url: /^https?:\/\//i.test(String(p.attachment || '')) ? p.attachment : '',
            file_path: String(p.attachment || '').charAt(0) === '/' ? p.attachment : ''
          });
    }
    var streamAsgn = p.type === 'assignment' ? resolveStudentStreamAssignment(classId, p) : null;
    if (streamAsgn && focusId && String(streamAsgn.id) === focusId) seenFocus = true;
    var postDomId = streamAsgn ? ('stream-asgn-' + asgnDomId(streamAsgn.id)) : '';
    var focused = streamAsgn && focusId && String(streamAsgn.id) === focusId;
    return '<div class="stream-post' + (focused ? ' stream-post-focus' : '') + '"' + (postDomId ? ' id="' + postDomId + '"' : '') + '>'
      + '<div class="post-header">'
      + '<div class="post-avatar">'+(p.author||'T').charAt(0)+'</div>'
      + '<div class="post-meta"><div class="post-author">'+(p.author||'Teacher')+'</div><div class="post-date">'+dl+'</div></div>'
      + '<span class="post-badge '+p.type+'">'+(quizBadge || p.type)+'</span>'
      + '</div>'
      + (p.type === 'material'
        ? materialCardHtml
        : (streamAsgn
          ? studentAssignmentStreamHtml(classId, streamAsgn, focused)
          : (quizCardHtml
            ? quizCardHtml
            : '<div class="post-body">'+(typeof prismLinkifyHtml==='function'?prismLinkifyHtml(p.body||''):prismEscHtml(p.body||''))+'</div>')))
      + '</div>';
  }).join('');
  if (focusId && !seenFocus) {
    var focusedRow = null;
    listForClass(getAssignments(), classId).forEach(function (row) {
      var item = normalizeAssignmentForUI(row);
      if (String(item.id) === focusId) focusedRow = item;
    });
    if (focusedRow) {
      html = '<div class="stream-post stream-post-focus" id="stream-asgn-' + asgnDomId(focusedRow.id) + '">'
        + studentAssignmentStreamHtml(classId, focusedRow, true)
        + '</div>' + html;
    }
  }
  return html || '<div class="empty-state">No posts in this class yet.</div>';
}

function closeStudentAssignmentModal() {
  if (window.__studentAsgnModalEsc) {
    document.removeEventListener('keydown', window.__studentAsgnModalEsc);
    window.__studentAsgnModalEsc = null;
  }
  var el = document.getElementById('student-asgn-modal-overlay');
  if (el) el.remove();
  document.body.style.overflow = '';
}

/** Assignment modal: refresh row from API (instructions/attachments), merge into LS, then build modal DOM. */
async function openStudentAssignmentModal(classId, asgnId) {
  var aid = String(asgnId);
  var items = listForClass(getAssignments(), classId);
  var a = items.find(function(x) { return String(x.id) === aid; });
  if (!a) return;
  try {
    // Fresh copy so teacher edits after page load still show
    var res = await fetch(API_BASE + '/content.php?action=get_assignments&class_id=' + encodeURIComponent(classId), { credentials: 'include' });
    var text = await res.text();
    var data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch (parseErr) {
      data = {};
    }
    if (data.assignments && data.assignments.length) {
      var fresh = data.assignments.find(function(x) { return String(x.id) === aid; });
      if (fresh) {
        a = normalizeAssignmentForUI(Object.assign({}, a, fresh));
        var allAsgns = JSON.parse(localStorage.getItem('prism_teacher_assignments') || '{}');
        var list = allAsgns[classId] || [];
        var ix = list.findIndex(function(x) { return String(x.id) === aid; });
        if (ix >= 0) list[ix] = Object.assign({}, list[ix], a);
        else list.push(a);
        allAsgns[classId] = list;
        localStorage.setItem('prism_teacher_assignments', JSON.stringify(allAsgns));
      }
    }
  } catch (e) {
    console.warn('openStudentAssignmentModal: refresh from API failed', e);
  }
  a = normalizeAssignmentForUI(a);
  closeStudentAssignmentModal();
  var dueLine = a.due && typeof prismFormatAssignmentDue === 'function' ? prismFormatAssignmentDue(a.due, a.due_time) : a.due;
  var instRaw = a.instructions || '';
  var instructionsBlock = '';
  if (String(instRaw).trim()) {
    var instHtml = typeof prismLinkifyHtml === 'function' ? prismLinkifyHtml(instRaw) : prismEscHtml(instRaw);
    instructionsBlock = '<div style="margin-top:.65rem;">'
      + '<div style="font-size:.72rem;font-weight:700;color:#374151;text-transform:uppercase;letter-spacing:.04em;margin-bottom:.35rem;">Instructions</div>'
      + '<div style="font-size:.88rem;color:#374151;line-height:1.55;white-space:pre-wrap;">' + instHtml + '</div></div>';
  }
  var title = prismEscHtml(a.title || '');
  var icons = { written: 'Assignment', project: 'Project', lab: 'Lab', oral: 'Oral' };
  var teacherRefInner = '';
  if (a.attach_url) {
    var au = String(a.attach_url).trim();
    var hrefAu = /^https?:\/\//i.test(au) ? au : ('https://' + au);
    var vidEmb = typeof prismVideoEmbedFromUrl === 'function' ? prismVideoEmbedFromUrl(hrefAu) : null;
    if (vidEmb && vidEmb.embed) {
      teacherRefInner += '<div style="margin:.35rem 0 0;">'
        + '<div style="position:relative;padding-bottom:56.25%;height:0;overflow:hidden;border-radius:10px;background:#0f172a;margin-bottom:.5rem;">'
        + '<iframe src="' + prismEscAttr(vidEmb.embed) + '" title="Reference video" style="position:absolute;top:0;left:0;width:100%;height:100%;border:0;" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>'
        + '<a href="' + prismEscAttr(hrefAu) + '" target="_blank" rel="noopener" style="font-size:.8rem;font-weight:700;color:#7c3aed;"> Open video in new tab</a></div>';
    } else {
      teacherRefInner += '<div style="margin:.35rem 0 0;"><a href="' + prismEscAttr(hrefAu) + '" target="_blank" rel="noopener" style="font-size:.85rem;font-weight:700;color:#7c3aed;word-break:break-all;"> ' + prismEscHtml(au.length > 72 ? au.slice(0, 72) + '…' : au) + '</a></div>';
    }
  }
  var attachPath = String(a.attach_file_path || '').trim();
  if (attachPath) {
    var attachKind = typeof prismMaterialKind === 'function' ? prismMaterialKind(a.attach_mime, a.attach_file_name, 'file') : '';
    var absAttach = studentAbsUploadUrl(attachPath);
    if (attachKind === 'image' || studentIsImageMime(a.attach_mime, a.attach_file_name)) {
      teacherRefInner += '<div style="margin:.5rem 0 0;"><img src="' + prismEscAttr(absAttach) + '" alt="" style="max-width:100%;max-height:220px;border-radius:10px;border:1px solid #e2e8f0;"/></div>';
    } else if (attachKind === 'video-file') {
      teacherRefInner += '<video src="' + prismEscAttr(absAttach) + '" controls style="width:100%;max-height:240px;border-radius:10px;margin-top:.5rem;background:#0f172a;"></video>';
    }
    teacherRefInner += '<button type="button" class="asgn-file-row" onclick=\'prismOpenMaterialUrl(' + JSON.stringify(attachPath) + ',' + JSON.stringify(a.attach_mime || '') + ',' + JSON.stringify(a.attach_file_name || 'Attachment') + ')\'>' + prismEscHtml(a.attach_file_name || 'Attachment') + '</button>';
  }
  var teacherRef = teacherRefInner;
  var submitBlock = studentTurnInBlock(classId, a);
  var inner = '<div class="student-asgn-modal" role="dialog" aria-modal="true" aria-labelledby="student-asgn-modal-title">'
    + '<button type="button" class="student-asgn-modal-close" onclick="closeStudentAssignmentModal()" aria-label="Close">×</button>'
    + '<div style="display:flex;align-items:flex-start;gap:.75rem;padding-right:1.5rem;">'
    + '<div style="font-size:.68rem;font-weight:800;letter-spacing:.04em;color:#be185d;flex-shrink:0;text-transform:uppercase;">' + (icons[a.type] || '') + '</div>'
    + '<div style="flex:1;min-width:0;">'
    + '<div id="student-asgn-modal-title" style="font-family:DM Sans,sans-serif;font-weight:800;font-size:1.05rem;color:#16132b;">' + title + '</div>'
    + '<div style="font-size:.8rem;color:#6b7280;margin-top:.25rem;">' + (a.pts ? a.pts + ' points · ' : '') + (a.due ? 'Due ' + dueLine : 'No due date') + '</div>'
    + instructionsBlock
    + teacherRef
    + submitBlock
    + '</div></div></div>';
  var overlay = document.createElement('div');
  overlay.id = 'student-asgn-modal-overlay';
  overlay.className = 'student-asgn-modal-overlay';
  overlay.innerHTML = inner;
  overlay.addEventListener('click', function(e) {
    if (e.target === overlay) closeStudentAssignmentModal();
  });
  document.body.appendChild(overlay);
  document.body.style.overflow = 'hidden';
  prismFitTurnInNotes(overlay);
  window.__studentAsgnModalEsc = function(e) {
    if (e.key === 'Escape') closeStudentAssignmentModal();
  };
  document.addEventListener('keydown', window.__studentAsgnModalEsc);
}

function buildWorkPanel(classId) {
  var raw = listForClass(getAssignments(), classId);
  if (!raw.length) return '<div class="empty-state">No work yet.</div>';
  var subMap = getSubmissionMap(classId);
  var items = raw.map(function (x) { return normalizeAssignmentForUI(x); });
  items.sort(function (a, b) {
    var sa = studentWorkState(a, subMap[String(a.id)]);
    var sb = studentWorkState(b, subMap[String(b.id)]);
    if (sa.rank !== sb.rank) return sa.rank - sb.rank;
    var da = a.due || '9999-99-99';
    var db = b.due || '9999-99-99';
    if (da !== db) return da < db ? -1 : 1;
    return String(a.title || '').localeCompare(String(b.title || ''));
  });
  return '<div class="work-list">' + items.map(function (a) {
    var state = studentWorkState(a, subMap[String(a.id)]);
    return '<button type="button" class="work-row" onclick=\'openWorkInStream(' + JSON.stringify(classId) + ',' + JSON.stringify(a.id) + ')\'>'
      + '<div class="mat-info"><div class="mat-title">' + prismEscHtml(a.title || 'Untitled') + '</div></div>'
      + '<span class="work-status ' + state.key + '">' + prismEscHtml(state.label) + '</span>'
      + '</button>';
  }).join('') + '</div>';
}

function studentMaterialMessage(it) {
  return String((it && (it.desc || it.description)) || '').trim();
}

function studentMaterialPreviewText(text) {
  var t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length > 110) return t.slice(0, 110) + '…';
  return t;
}

function studentMaterialEmbedHtml(pageUrl) {
  var href = typeof prismNormalizeHttpUrl === 'function' ? (prismNormalizeHttpUrl(pageUrl) || pageUrl) : pageUrl;
  var emb = typeof prismVideoEmbedFromUrl === 'function' ? prismVideoEmbedFromUrl(href) : null;
  if (!emb || !emb.embed) return '';
  return '<div class="student-mat-embed"><iframe src="' + prismEscAttr(emb.embed) + '" title="Video" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>';
}

function studentMaterialPieces(it) {
  var raw = it && (it.attachments_json || it.attachments);
  if (typeof raw === 'string' && raw.trim()) {
    try { raw = JSON.parse(raw); } catch (e) { raw = []; }
  }
  var pieces = [];
  if (Array.isArray(raw)) {
    raw.forEach(function (a) {
      if (!a) return;
      var path = a.path || a.file_path || '';
      var url = a.url || '';
      if (path) {
        pieces.push({ kind: 'file', file_path: path, file_name: a.name || a.file_name || 'Attachment', mime_type: a.mime || a.mime_type || '' });
      } else if (url) {
        pieces.push({ kind: 'link', url: url });
      }
    });
  }
  if (!pieces.length && it) {
    if (it.file_path || it.file_data || (it.file_name && String(it.type || 'file') !== 'link')) {
      pieces.push({
        kind: 'file',
        file_path: it.file_path || '',
        file_name: it.file_name || 'Attachment',
        mime_type: it.mime_type || '',
        id: it.id
      });
    }
    var href = typeof prismMaterialHttpUrl === 'function' ? prismMaterialHttpUrl(it) : (it.url || '');
    if (href) pieces.push({ kind: 'link', url: href });
  }
  return pieces;
}

function studentPieceIsVideo(piece) {
  if (!piece) return false;
  if (piece.kind === 'link') {
    return typeof prismVideoEmbedFromUrl === 'function' && !!prismVideoEmbedFromUrl(piece.url);
  }
  var kind = typeof prismMaterialKind === 'function' ? prismMaterialKind(piece.mime_type, piece.file_name, 'file') : '';
  return kind === 'video-file';
}

function studentMaterialPieceInner(classId, piece) {
  if (piece.kind === 'link') {
    var href = typeof prismNormalizeHttpUrl === 'function' ? (prismNormalizeHttpUrl(piece.url) || piece.url) : piece.url;
    var embedded = studentMaterialEmbedHtml(href);
    return embedded || ('<a class="student-mat-link" href="' + prismEscAttr(href) + '" target="_blank" rel="noopener">' + prismEscHtml(href) + '</a>');
  }
  var kind = typeof prismMaterialKind === 'function' ? prismMaterialKind(piece.mime_type, piece.file_name, 'file') : 'file';
  var fileSrc = piece.file_path ? studentFileUrl(piece.file_path) : (piece.file_data || '');
  var name = piece.file_name || 'Attachment';
  var isImage = kind === 'image' || studentIsImageMime(piece.mime_type, piece.file_name);
  if (isImage && fileSrc) {
    return '<img class="student-mat-media" src="' + prismEscAttr(fileSrc) + '" alt="' + prismEscAttr(name) + '"/>';
  }
  if (kind === 'video-file' && fileSrc) {
    return '<video class="student-mat-video" src="' + prismEscAttr(fileSrc) + '" controls></video>';
  }
  if (kind === 'pdf' && fileSrc) {
    return '<iframe class="student-mat-frame" src="' + prismEscAttr(fileSrc) + '" title="' + prismEscAttr(name) + '"></iframe>';
  }
  if (piece.file_path) {
    return '<button type="button" class="student-mat-file" onclick=\'prismOpenMaterialUrl(' + JSON.stringify(piece.file_path) + ',' + JSON.stringify(piece.mime_type || '') + ',' + JSON.stringify(name) + ')\'>' + prismEscHtml(name) + '</button>';
  }
  if (piece.id) {
    return '<button type="button" class="student-mat-file" onclick=\'previewStudentMaterialBlob(' + JSON.stringify(classId) + ',' + JSON.stringify(piece.id || '') + ')\'>' + prismEscHtml(name) + '</button>';
  }
  return '';
}

function studentMaterialAttachHtml(classId, it) {
  var pieces = studentMaterialPieces(it);
  var groups = { file: [], video: [], link: [] };
  pieces.forEach(function (piece) {
    if (studentPieceIsVideo(piece)) groups.video.push(piece);
    else if (piece.kind === 'link') groups.link.push(piece);
    else groups.file.push(piece);
  });
  var order = [
    ['file', 'Files', 'File'],
    ['video', 'Videos', 'Video'],
    ['link', 'Links', 'Link']
  ];
  return order.map(function (spec) {
    var list = groups[spec[0]];
    if (!list.length) return '';
    return '<div class="student-mat-group"><div class="student-mat-group-label">' + spec[1] + '</div>'
      + list.map(function (piece) {
        return '<div class="student-mat-piece' + (spec[0] === 'video' ? ' is-video' : '') + '">'
          + '<div class="student-mat-piece-label">' + spec[2] + '</div>'
          + studentMaterialPieceInner(classId, piece)
          + '</div>';
      }).join('')
      + '</div>';
  }).join('');
}

function studentMaterialCardHtml(classId, it) {
  var kind = typeof prismMaterialKind === 'function' ? prismMaterialKind(it.mime_type, it.file_name || it.url, it.type) : (it.type || 'file');
  var icon = typeof prismMaterialIcon === 'function' ? prismMaterialIcon(kind) : '';
  var bgs = { file:'#dbeafe', pdf:'#fee2e2', image:'#dbeafe', link:'#fce7f3', video:'#fee2e2', 'video-file':'#ffedd5', ppt:'#ffedd5' };
  var message = studentMaterialMessage(it);
  var preview = studentMaterialPreviewText(message);
  if (!preview) preview = it.file_name || (typeof prismMaterialHttpUrl === 'function' ? prismMaterialHttpUrl(it) : '') || 'View this material';
  var noteHtml = message
    ? '<div class="student-mat-note">' + (typeof prismLinkifyHtml === 'function' ? prismLinkifyHtml(message) : prismEscHtml(message)) + '</div>'
    : '';
  var accKey = 'mat-' + asgnDomId(it.id || it.title || 'material');
  return '<details class="student-mat-acc" data-acc="' + prismEscAttr(accKey) + '"' + (studentAccIsOpen(accKey, false) ? ' open' : '') + ' ontoggle="prismFitTurnInNotes(this)">'
    + '<summary>'
    + '<div class="mat-icon-box" style="background:' + (bgs[kind] || '#f5f3ff') + '">' + icon + '</div>'
    + '<div class="mat-info"><div class="mat-title">' + prismEscHtml(it.title || 'Material') + '</div>'
    + '<div class="mat-meta">' + prismEscHtml(preview) + '</div></div>'
    + '</summary>'
    + '<div class="student-mat-body">' + noteHtml + studentMaterialAttachHtml(classId, it) + '</div>'
    + '</details>';
}

function buildMaterialsPanel(classId) {
  var items = listForClass(getMaterials(), classId);
  if (!items.length) return '<div class="empty-state">No materials uploaded yet.</div>';
  return items.map(function(it) { return studentMaterialCardHtml(classId, it); }).join('');
}



function renderStats() {
  var classesEl = document.getElementById('stat-classes');
  if (!classesEl) return;
  var joined   = getJoinedClasses();
  var classIds = Object.keys(joined);
  classesEl.textContent = classIds.length;
  var qCount=0, aCount=0, mCount=0;
  classIds.forEach(function(cid) {
    getTeacherQuizzes().filter(function(q){ return String(q.classId || q.class_id) === String(cid) && q.published; }).forEach(function(){ qCount++; });
    listForClass(getAssignments(), cid).forEach(function(){ aCount++; });
    listForClass(getMaterials(), cid).forEach(function(){ mCount++; });
  });
  document.getElementById('stat-quizzes').textContent     = qCount;
  document.getElementById('stat-assignments').textContent = aCount;
  document.getElementById('stat-materials').textContent   = mCount;
}

async function renderAnnouncements() {
  var feed = document.getElementById('ann-feed');
  if (!feed) return;
  var anns = [];
  try {
    if (typeof PrismAdmin !== 'undefined' && PrismAdmin.getAnnouncements) {
      anns = await PrismAdmin.getAnnouncements();
    }
  } catch (e) { console.warn('Portal announcements:', e); }
  if (!anns.length) {
    feed.innerHTML = '<div class="empty-state">No portal announcements yet.</div>';
    return;
  }
  try { localStorage.setItem('prism_admin_announcements', JSON.stringify(anns)); } catch (e) {}
  var typeCls = { portal:'background:#fef3c7;color:#92400e;', alert:'background:#fee2e2;color:#991b1b;', info:'background:#dbeafe;color:#1d4ed8;' };
  var typeIco = { portal:'General', alert:'Alert', info:'Info' };
  feed.innerHTML = anns.slice(0, 5).map(function(a) {
    var rawDate = a.created_at || a.date;
    var dl = rawDate ? new Date(rawDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
    var t = a.type || 'portal';
    var pill = '<span style="font-size:.68rem;font-weight:700;padding:2px 8px;border-radius:20px;margin-left:.4rem;' + (typeCls[t] || typeCls.portal) + '">' + (typeIco[t] || '') + '</span>';
    var who = a.audience && a.audience !== 'everyone' ? (' · ' + String(a.audience_label || '').replace(/</g, '')) : '';
    var text = String(a.text == null ? '' : a.text).replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return '<div style="display:flex;gap:.8rem;padding:.8rem 0;border-bottom:1px solid #f5f3ff;">'
      + '<div style="width:34px;height:34px;border-radius:50%;background:linear-gradient(135deg,#f59e0b,#d97706);color:white;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:.85rem;flex-shrink:0;">' + String(a.author || 'A').charAt(0) + '</div>'
      + '<div><div class="ann-author" style="font-size:.88rem;font-weight:700;">' + String(a.author || 'Admin').replace(/</g, '&lt;') + pill + ' <span style="font-size:.74rem;color:#9ca3af;">' + dl + who.replace(/</g, '&lt;') + '</span></div>'
      + '<div class="ann-text" style="font-size:.88rem;line-height:1.65;margin-top:.25rem;">' + text + '</div></div></div>';
  }).join('');
}

function renderActivity() {
  var joined   = getJoinedClasses();
  var classIds = Object.keys(joined).map(function(id) { return String(id); });
  var posts    = postsNewestFirstStudent(getPosts().filter(function(p) {
    var pc = String(p.classId != null ? p.classId : (p.class_id != null ? p.class_id : ''));
    return classIds.indexOf(pc) !== -1 && postVisibleToThisStudent(p);
  }));
  var feed     = document.getElementById('activity-feed');
  if (!feed) return;
  if (!posts.length) { feed.innerHTML = '<div class="empty-state">No activity from your classes yet.</div>'; return; }
  var cfg = { announcement:{bg:'#ede9fe',icon:'AN'}, material:{bg:'#d1fae5',icon:'MT'}, assignment:{bg:'#fce7f3',icon:'AS'}, quiz:{bg:'#dbeafe',icon:'QZ'} };
  feed.innerHTML = posts.slice(0,8).map(function(p) {
    var c    = cfg[p.type] || {bg:'#f5f3ff',icon:''};
    var dl   = new Date(p.date || p.created_at).toLocaleDateString('en-US',{month:'short',day:'numeric'});
    var pk = String(p.classId != null ? p.classId : (p.class_id != null ? p.class_id : ''));
    var subj = joined[pk] ? joined[pk].subject : '';
    return '<div style="display:flex;align-items:flex-start;gap:.8rem;padding:.8rem 0;border-bottom:1px solid #f5f3ff;">'
      + '<div style="width:34px;height:34px;border-radius:8px;background:'+c.bg+';display:flex;align-items:center;justify-content:center;font-size:.62rem;font-weight:800;letter-spacing:.04em;color:#4c1d95;flex-shrink:0;">'+c.icon+'</div>'
      + '<div style="flex:1;min-width:0;"><div style="font-size:.88rem;font-weight:600;color:#16132b;line-height:1.4;">'+(p.body.length>65?p.body.slice(0,65)+'…':p.body)+'</div>'
      + '<div style="font-size:.75rem;color:#9ca3af;margin-top:.15rem;">'+(subj?subj+' · ':'')+dl+'</div></div></div>';
  }).join('');
}
