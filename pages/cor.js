/** Certificate of Registration — students download, admins send. */
var COR_FEES = [
  ['tuition', 'Tuition', '3000'],
  ['athletics', 'Athletics Fee', '200'],
  ['computer', 'Computer Fee', '400'],
  ['cultural', 'Cultural Fee', '150'],
  ['development', 'Development Fee', '2815'],
  ['guidance', 'Guidance Fee', '90'],
  ['laboratory', 'Laboratory Fee', '750'],
  ['library', 'Library Fee', '350'],
  ['medical', 'Medical and Dental Fee', '200'],
  ['registration', 'Registration Fee', '50']
];
var selectedCor = null;
var corCatalog = null;
var corCatalogPromise = null;
var corCatalogGen = 0;
var adminStudents = [];
var sendMode = 'section';
var editingCorId = '';
var selectedStudentId = '';
var irregularIds = {};
// Section rosters for the chosen academic year (see api/records.php, cor_roster).
var corRoster = { year: '', current: '', sections: [], ready: false };
var corOpen = null;
var corRosterGen = 0;
var corAddQuery = '';
var COR_PROGRAM_COLORS = ['#7c3aed', '#2563eb', '#0d9488', '#db2777', '#ea580c', '#16a34a', '#4f46e5', '#0891b2', '#b45309', '#9333ea'];
var COR_COLLEGES = {
  CoED: ['BEEd', 'BSEd-Mathematics', 'BTLEd-HE'],
  CoTE: ['BSFI', 'BSIE', 'BSIT', 'BSHM', 'BIT-ELEC', 'BIT-COMPTECH', 'BIT-AUTO']
};
var COR_COLLEGE_NAMES = { CoED: 'College of Education', CoTE: 'College of Technology' };

function corEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function corMoney(n) {
  var x = parseFloat(n);
  if (!isFinite(x)) x = 0;
  return x.toFixed(2);
}

function corUnits(n) {
  var x = parseFloat(n);
  if (!isFinite(x)) return corEsc(n || '');
  return x.toFixed(2);
}

function corOfficialName(name) {
  var raw = String(name || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  if (raw.indexOf(',') !== -1) return raw.toUpperCase();
  var parts = raw.split(' ');
  if (parts.length < 2) return raw.toUpperCase();
  var last = parts.pop();
  return (last + ', ' + parts.join(' ')).toUpperCase();
}

function corStamp(value) {
  var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match) return corEsc(value || '');
  return Number(match[2]) + '/' + Number(match[3]) + '/' + match[1];
}

function corDocument(p) {
  var subjects = Array.isArray(p.subjects) ? p.subjects : [];
  var units = 0;
  var rows = subjects.map(function (s) {
    var u = parseFloat(s.units);
    if (!isNaN(u)) units += u;
    return '<tr><td>' + corEsc(s.section) + '</td><td>' + corEsc(s.code) + '</td><td>' + corEsc(s.description) +
      '</td><td class="num">' + corUnits(s.units) + '</td><td>' + corEsc(s.time) + '</td><td>' + corEsc(s.day) + '</td><td>' + corEsc(s.room) + '</td></tr>';
  }).join('');
  var fees = p.fees || {};
  var total = 0;
  var feeRows = COR_FEES.map(function (fee) {
    var amount = parseFloat(fees[fee[0]]) || 0;
    total += amount;
    return '<tr><td>' + corEsc(fee[1]) + '</td><td class="num">' + corMoney(amount) + '</td></tr>';
  }).join('');
  var registrar = String(p.registrar || '').trim();
  return '<article class="cor-doc">' +
    '<div class="cor-letterhead">' +
      '<img class="cor-head-main" src="cor-letterhead.jpg?v=1" alt="Republic of the Philippines, Cebu Technological University, Daanbantayan Campus">' +
      '<img class="cor-head-mark" src="cor-bagong.png?v=1" alt="Bagong Pilipinas">' +
    '</div>' +
    '<div class="cor-top">' +
      '<div class="cor-stamp">' + corStamp(p.issuedOn) + '</div>' +
      '<h1>Certificate of Registration</h1>' +
      '<div class="cor-term">' + corEsc(p.semester || '') + ' SY ' + corEsc(p.schoolYear || '') + '</div>' +
    '</div>' +
    '<div class="cor-idline">' +
      '<span><strong>ID Number :</strong> ' + corEsc(p.studentId) + '</span>' +
      '<span class="cor-name"><strong>Name :</strong> ' + corEsc(p.studentName) + '</span>' +
      '<span>' + corEsc(p.program) + '</span>' +
      '<span class="cor-block">' + corEsc(p.block) + '</span>' +
    '</div>' +
    '<div class="cor-split">' +
      '<table><thead><tr><th>Section</th><th>Subject</th><th>Description</th><th class="num">Unit</th><th>Time</th><th>Day</th><th>Room</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="7">No subjects</td></tr>') +
      '<tr><td></td><td></td><td><strong>Total Units</strong></td><td class="num"><strong>' + units.toFixed(2) + '</strong></td><td colspan="3"></td></tr>' +
      '</tbody></table>' +
      '<table><thead><tr><th>Fee</th><th class="num">Amount</th></tr></thead><tbody>' + feeRows +
      '<tr><td><strong>Total Charges</strong></td><td class="num"><strong>' + corMoney(total) + '</strong></td></tr></tbody></table>' +
    '</div>' +
    '<div class="cor-sign">' +
      '<div><div class="cor-sign-name">' + corEsc(registrar) + '</div><div class="cor-line">Registrar II</div></div>' +
      '<div><div class="cor-sign-name"></div><div class="cor-line">Student Signature</div></div>' +
    '</div>' +
    '<img class="cor-foot" src="cor-footer.jpg?v=1" alt="University rankings and certifications">' +
    '</article>';
}

function todayISO() {
  var d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

document.addEventListener('DOMContentLoaded', async function () {
  var user = await prismAuthGuard(['student', 'admin']);
  if (!user) return;
  var home = document.getElementById('cor-home');
  if (home && typeof getRoleHome === 'function') home.href = getRoleHome(user.role);
  if (user.role === 'admin') initCorAdmin();
  else initCorStudent();
});

function initCorStudent() {
  document.getElementById('cor-student').style.display = 'block';
  document.getElementById('cor-view-year').addEventListener('change', loadStudentCors);
  document.getElementById('cor-view-sem').addEventListener('change', loadStudentCors);
  loadStudentCors();
}

function fillAcademicYears(select, years) {
  var current = select.value;
  select.textContent = '';
  var first = document.createElement('option');
  first.value = '';
  first.textContent = 'All academic years';
  select.appendChild(first);
  (years || []).forEach(function (year) {
    var opt = document.createElement('option');
    opt.value = year;
    opt.textContent = 'AY ' + year;
    select.appendChild(opt);
  });
  if (current && [].some.call(select.options, function (opt) { return opt.value === current; })) select.value = current;
}

function invalidateCorCatalog() {
  corCatalog = null;
  corCatalogPromise = null;
  corCatalogGen++;
}

function fetchCorCatalog() {
  if (corCatalog) return Promise.resolve(corCatalog);
  if (!corCatalogPromise) {
    var requestGen = corCatalogGen;
    corCatalogPromise = PrismRecords.listCors().then(function (data) {
      if (requestGen !== corCatalogGen) return data;
      corCatalog = {
        cors: data.cors || [],
        years: data.years || [],
        capped: !!data.capped
      };
      return corCatalog;
    }).catch(function (err) {
      if (requestGen === corCatalogGen) corCatalogPromise = null;
      throw err;
    });
  }
  return corCatalogPromise;
}

function corItemMatchesSection(item, program, year, letter) {
  program = String(program || '').trim();
  year = String(year || '').trim();
  letter = String(letter || '').trim().toUpperCase();
  if (!program || !/^[1-4]$/.test(year) || !/^[A-F]$/.test(letter)) return false;
  if (String(item.program || '').trim() !== program) return false;
  var want = corBlockText(program, year, letter);
  var block = String(item.block || '');
  if (want && block === want) return true;
  if (block === letter) return true;
  return new RegExp('-' + year + letter + '(_|$)', 'i').test(block);
}

function filterCorItems(list, year, sem, query, opts) {
  opts = opts || {};
  var q = (query || '').toLowerCase();
  var ids = opts.studentIds || null;
  return (list || []).filter(function (item) {
    if (year && item.school_year !== year) return false;
    if (sem && item.semester !== sem) return false;
    if (opts.studentId && String(item.student_id) !== String(opts.studentId)) return false;
    if (ids && ids.length) {
      var inSection = ids.indexOf(String(item.student_id)) !== -1;
      var byBlock = opts.program && corItemMatchesSection(item, opts.program, opts.year, opts.letter);
      if (!inSection && !byBlock) return false;
    } else if (opts.program) {
      if (!corItemMatchesSection(item, opts.program, opts.year, opts.letter)) return false;
    }
    if (!q) return true;
    var hay = ((item.student_name || '') + ' ' + (item.student_id || '') + ' ' + (item.label || '') + ' ' + (item.program || '') + ' ' + (item.block || '')).toLowerCase();
    return hay.indexOf(q) !== -1;
  });
}

function matchingCors(year, sem, query, opts) {
  return filterCorItems((corCatalog && corCatalog.cors) || [], year, sem, query, opts);
}

function corFailText(err) {
  var msg = err && err.message ? String(err.message) : '';
  if (!msg || /^HTTP\s+\d+/i.test(msg) || /could not load this/i.test(msg) || /invalid response/i.test(msg)) {
    return 'Certificates could not be loaded. Refresh the page and try again.';
  }
  return msg;
}

function loadStudentCors() {
  var year = document.getElementById('cor-view-year').value;
  var sem = document.getElementById('cor-view-sem').value;
  var host = document.getElementById('cor-choices');
  if (host && !corCatalog) {
    host.innerHTML = '<div class="prism-wait prism-wait-only" role="status" aria-label="Please wait"></div>';
  }
  var remote = corCatalog && corCatalog.capped && (year || sem);
  var requestGen = corCatalogGen;
  var pending = remote
    ? PrismRecords.listCors({ school_year: year, semester: sem })
    : fetchCorCatalog();
  pending.then(function (data) {
    if (requestGen !== corCatalogGen) return;
    var years = (corCatalog && corCatalog.years) || data.years || [];
    fillAcademicYears(document.getElementById('cor-view-year'), years);
    var list = remote ? (data.cors || []) : matchingCors(year, sem, '');
    renderCorChoices(list, !!(year && sem), years.length);
  }).catch(function (e) {
    document.getElementById('cor-choices').innerHTML = '<p class="cor-empty">' + corEsc(corFailText(e)) + '</p>';
  });
}

function clearStudentCor() {
  selectedCor = null;
  closeCorSheet();
  var host = document.getElementById('cor-print');
  if (host) host.innerHTML = '';
  var bar = document.getElementById('cor-download-bar');
  if (bar) bar.style.display = 'none';
}

function renderCorChoices(list, openOnlyMatch, yearCount) {
  var host = document.getElementById('cor-choices');
  host.textContent = '';
  if (!list.length) {
    var empty = document.createElement('p');
    empty.className = 'cor-empty';
    empty.textContent = yearCount ? 'No certificate matches that academic year.' : 'No certificate has been sent to you yet.';
    host.appendChild(empty);
    clearStudentCor();
    return;
  }
  var lastYear = null;
  var onlyBtn = null;
  list.forEach(function (item) {
    if (item.school_year !== lastYear) {
      lastYear = item.school_year;
      var head = document.createElement('div');
      head.className = 'cor-year-head';
      head.textContent = 'AY ' + (item.school_year || '');
      host.appendChild(head);
    }
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cor-choice';
    btn.innerHTML = '<strong>' + corEsc(item.semester || item.label) + '</strong><span>Sent ' + corEsc(item.sent_at || '') + '</span>';
    btn.addEventListener('click', function () { openCor(item.id, btn); });
    host.appendChild(btn);
    onlyBtn = btn;
  });
  var ids = list.map(function (item) { return String(item.id); });
  if (selectedCor && ids.indexOf(String(selectedCor.id)) === -1) clearStudentCor();
  if (openOnlyMatch && list.length === 1) openCor(list[0].id, onlyBtn);
}

async function openCor(id, btn) {
  var cor = await PrismRecords.getCor(id);
  selectedCor = cor;
  document.querySelectorAll('.cor-choice').forEach(function (el) { el.classList.remove('active'); });
  if (btn) btn.classList.add('active');
  document.getElementById('cor-download-bar').style.display = 'flex';
  showCorSheet(corDocument(cor.payload || {}), cor.label || 'Certificate of Registration');
}

function downloadSelectedCor() {
  downloadCorFile(selectedCor && selectedCor.label);
}

function blankSubject() {
  return { section: '', code: '', description: '', units: '', time: '', day: '', room: '' };
}

function subjectRow(subject) {
  var s = subject || blankSubject();
  var tr = document.createElement('tr');
  ['section', 'code', 'description', 'units', 'time', 'day', 'room'].forEach(function (key) {
    var td = document.createElement('td');
    var input = document.createElement('input');
    input.type = 'text';
    input.setAttribute('data-sub', key);
    input.value = s[key] || '';
    var label = key === 'description' ? 'Subject title' : key.charAt(0).toUpperCase() + key.slice(1);
    input.placeholder = label;
    input.setAttribute('aria-label', label);
    td.appendChild(input);
    tr.appendChild(td);
  });
  var remove = document.createElement('td');
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'cor-btn ghost';
  btn.textContent = 'Remove';
  btn.addEventListener('click', function () {
    var body = document.getElementById('cor-subject-body');
    if (body.children.length > 1) tr.remove();
  });
  remove.appendChild(btn);
  tr.appendChild(remove);
  return tr;
}

function initCorAdmin() {
  document.getElementById('cor-admin').style.display = 'block';
  var form = document.getElementById('cor-form');
  var feeFields = COR_FEES.map(function (fee) {
    return '<div class="cor-field"><label>' + corEsc(fee[1]) + '</label><input id="fee-' + fee[0] + '" type="text" inputmode="decimal" value="' + fee[2] + '"></div>';
  }).join('');
  form.innerHTML =
    '<div class="cor-grid">' +
      '<div class="cor-field"><label for="cor-year">Academic year</label><select id="cor-year" aria-label="Academic year"></select></div>' +
      '<div class="cor-field"><label>Semester</label><select id="cor-sem"><option>1st Semester</option><option>2nd Semester</option><option>Summer</option></select></div>' +
    '</div>' +
    '<div class="cor-modes">' +
      '<button type="button" class="cor-mode active" id="cor-mode-section">Sections</button>' +
      '<button type="button" class="cor-mode" id="cor-mode-student">One student</button>' +
    '</div>' +
    '<div class="cor-field full" id="cor-section-result">' +
      '<p class="cor-pick-count" id="cor-pick-count"></p>' +
      '<div class="cor-picker" id="cor-section-picker"></div>' +
    '</div>' +
    '<div id="cor-one-student" style="display:none;">' +
      '<input id="cor-student-search" type="text" placeholder="Search a name or ID" style="margin-top:.55rem;">' +
      '<div class="cor-people" id="cor-student-matches" style="display:none;"></div>' +
    '</div>' +
    '<div id="cor-sheet-fields" hidden>' +
      '<div class="cor-grid">' +
        '<div class="cor-field" id="cor-name-wrap"><label>Name on certificate</label><input id="cor-name"></div>' +
        '<div class="cor-field cor-identity"><label>College</label><select id="cor-college" aria-label="College"></select></div>' +
        '<div class="cor-field cor-identity"><label>Program</label><select id="cor-program" aria-label="Program"></select></div>' +
        '<div class="cor-field cor-identity"><label>Year</label><select id="cor-level" aria-label="Year"><option value=""></option><option>1</option><option>2</option><option>3</option><option>4</option></select></div>' +
        '<div class="cor-field cor-identity"><label>Block</label><select id="cor-block" aria-label="Block"><option value=""></option><option>A</option><option>B</option><option>C</option><option>D</option><option>E</option><option>F</option></select></div>' +
        '<div class="cor-field"><label>Block on certificate</label><input id="cor-block-code" readonly tabindex="-1"></div>' +
        '<div class="cor-field"><label>Registrar name</label><input id="cor-registrar" placeholder="Name printed above Registrar II"></div>' +
        '<div class="cor-field"><label>Date</label><input id="cor-date" type="date" value="' + todayISO() + '"></div>' +
      '</div>' +
      '<h2 style="font-size:.95rem;margin:1rem 0 .4rem;">Subjects</h2>' +
      '<div style="overflow-x:auto;"><table class="sub-table"><thead><tr><th>Section</th><th>Code</th><th>Description</th><th>Units</th><th>Time</th><th>Day</th><th>Room</th><th></th></tr></thead><tbody id="cor-subject-body"></tbody></table></div>' +
      '<div class="cor-actions"><button class="cor-btn ghost" type="button" id="cor-add-subject">Add subject</button></div>' +
      '<h2 style="font-size:.95rem;margin:.4rem 0;">Fees</h2>' +
      '<div class="cor-grid cor-fees">' + feeFields + '</div>' +
    '</div>';
  document.getElementById('cor-subject-body').appendChild(subjectRow());
  document.getElementById('cor-add-subject').addEventListener('click', function () {
    document.getElementById('cor-subject-body').appendChild(subjectRow());
  });
  fillCorCollegeField();
  fillCorProgramField('');
  document.getElementById('cor-mode-section').addEventListener('click', function () { setSendMode('section'); });
  document.getElementById('cor-mode-student').addEventListener('click', function () { setSendMode('student'); });
  document.getElementById('cor-student-search').addEventListener('input', renderSendTo);
  document.getElementById('cor-college').addEventListener('change', onCorCollegeChange);
  document.getElementById('cor-program').addEventListener('change', onCorProgramChange);
  document.getElementById('cor-level').addEventListener('change', onCorSectionFieldChange);
  document.getElementById('cor-block').addEventListener('change', onCorSectionFieldChange);
  document.getElementById('cor-year').addEventListener('change', onCorYearChange);
  fillCorYearSelect(corFallbackYear(), '');
  setSendMode('section');
  PrismRecords.corStudents().then(function (students) {
    adminStudents = students || [];
    adminStudents.forEach(function (s) { s._place = corPlacement(s); });
    renderSendTo();
  }).catch(function (e) {
    setCorMsg(e.message || 'Could not load students', true);
  });
  loadCorRoster();
  document.getElementById('cor-sem').addEventListener('change', function () {
    if (document.getElementById('cor-sent')) loadSentCors();
  });
}

function corCollegeLabel(code) {
  return COR_COLLEGE_NAMES[code] ? (code + ' — ' + COR_COLLEGE_NAMES[code]) : code;
}

function corPrograms(college) {
  if (college && COR_COLLEGES[college]) return COR_COLLEGES[college].slice();
  var all = [];
  Object.keys(COR_COLLEGES).forEach(function (code) {
    COR_COLLEGES[code].forEach(function (program) {
      if (all.indexOf(program) === -1) all.push(program);
    });
  });
  return all;
}

function fillCorSelect(select, values, placeholder, labeler) {
  var current = select.value;
  select.textContent = '';
  var first = document.createElement('option');
  first.value = '';
  first.textContent = placeholder;
  select.appendChild(first);
  values.forEach(function (value) {
    var opt = document.createElement('option');
    opt.value = value;
    opt.textContent = labeler ? labeler(value) : value;
    select.appendChild(opt);
  });
  if (current && values.indexOf(current) !== -1) select.value = current;
}

function collegeForProgram(program) {
  var found = '';
  Object.keys(COR_COLLEGES).forEach(function (code) {
    if (COR_COLLEGES[code].indexOf(program) !== -1) found = code;
  });
  return found;
}

function fillCorCollegeField() {
  fillCorSelect(document.getElementById('cor-college'), Object.keys(COR_COLLEGES), '', corCollegeLabel);
}

function ensureCorProgramOption(program) {
  program = String(program || '').trim();
  var select = document.getElementById('cor-program');
  if (!select || !program) return;
  var i;
  for (i = 0; i < select.options.length; i++) {
    if (select.options[i].value === program) return;
  }
  var opt = document.createElement('option');
  opt.value = program;
  opt.textContent = program;
  select.appendChild(opt);
}

function fillCorProgramField(college) {
  var select = document.getElementById('cor-program');
  if (!select) return;
  var current = select.value;
  select.textContent = '';
  var blank = document.createElement('option');
  blank.value = '';
  blank.textContent = '';
  select.appendChild(blank);
  function addPrograms(list, parent) {
    list.forEach(function (program) {
      var opt = document.createElement('option');
      opt.value = program;
      opt.textContent = program;
      parent.appendChild(opt);
    });
  }
  if (college && COR_COLLEGES[college]) addPrograms(COR_COLLEGES[college], select);
  else {
    Object.keys(COR_COLLEGES).forEach(function (code) {
      var group = document.createElement('optgroup');
      group.label = corCollegeLabel(code);
      addPrograms(COR_COLLEGES[code], group);
      select.appendChild(group);
    });
  }
  if (current && corPrograms(college).indexOf(current) !== -1) select.value = current;
}

function onCorCollegeChange() {
  var college = document.getElementById('cor-college').value;
  var programEl = document.getElementById('cor-program');
  var keep = programEl.value;
  fillCorProgramField(college);
  programEl.value = keep && corPrograms(college).indexOf(keep) !== -1 ? keep : '';
  refreshBlockCode();
  renderSendTo();
}

function onCorProgramChange() {
  var program = document.getElementById('cor-program').value;
  var college = collegeForProgram(program);
  var collegeEl = document.getElementById('cor-college');
  if (program && college && collegeEl.value !== college) {
    collegeEl.value = college;
    fillCorProgramField(college);
    document.getElementById('cor-program').value = program;
  }
  refreshBlockCode();
  renderSendTo();
}

function onCorSectionFieldChange() {
  refreshBlockCode();
  renderSendTo();
}

function corPlacement(student) {
  var section = String(student.section || '');
  var match = section.match(/^(.*) ([1-4])-([A-F])$/) || section.match(/^(.*) ([1-4])([A-F])$/);
  if (!match) return { college: '', program: '', year: '', section: '' };
  var program = match[1];
  var college = '';
  Object.keys(COR_COLLEGES).forEach(function (code) {
    if (COR_COLLEGES[code].indexOf(program) !== -1) college = code;
  });
  return { college: college, program: program, year: match[2], section: match[3] };
}

function corAdminCanChange() {
  if (typeof prismAdminCan !== 'function') return true;
  return prismAdminCan('cor.send') || prismAdminCan('cor.view') || prismAdminCan('cor.edit') || prismAdminCan('cor.delete');
}

function setSendMode(mode) {
  if (mode !== 'student') editingCorId = '';
  sendMode = mode === 'student' ? 'student' : 'section';
  if (sendMode === 'student') {
    corOpen = null;
    corAddQuery = '';
  } else if (!editingCorId) {
    selectedStudentId = '';
  }
  document.getElementById('cor-mode-section').classList.toggle('active', sendMode === 'section');
  document.getElementById('cor-mode-student').classList.toggle('active', sendMode === 'student');
  document.getElementById('cor-one-student').style.display = sendMode === 'student' ? '' : 'none';
  document.getElementById('cor-name-wrap').style.display = sendMode === 'student' ? '' : 'none';
  // Sections are picked from the cards. The plain program/year/block filters only matter for one student.
  document.querySelectorAll('.cor-identity').forEach(function (el) {
    el.style.display = sendMode === 'student' ? '' : 'none';
  });
  placeCorCount();
  var yearEl = document.getElementById('cor-year');
  if (sendMode === 'section' && corRoster.ready && yearEl && corRoster.year !== yearEl.value) {
    corOpen = null;
    loadCorRoster();
  }
  var irregularBtn = document.getElementById('cor-send-irregular');
  if (irregularBtn && sendMode !== 'section') irregularBtn.style.display = 'none';
  renderSendTo();
}

function syncCorSheet() {
  var ready = !!editingCorId || (sendMode === 'student' ? !!selectedStudentId : !!corOpen);
  var sheet = document.getElementById('cor-sheet-fields');
  var actions = document.getElementById('cor-send-actions');
  if (sheet) sheet.hidden = !ready;
  if (actions) actions.hidden = !ready;
  var btn = document.getElementById('cor-send-btn');
  if (!btn || btn.getAttribute('data-prism-busy') === '1') return;
  if (editingCorId) btn.textContent = 'Save changes';
  else if (sendMode === 'section' && corOpen) {
    var section = openSectionData();
    btn.textContent = 'Send to ' + (section && section.label ? section.label : 'section');
  } else if (sendMode === 'section') btn.textContent = 'Send certificates';
  else btn.textContent = 'Send to student';
}

/** The open section as listed for the chosen academic year, or null. Includes students who are not enrolled. */
function openSectionData() {
  if (!corOpen) return null;
  var found = null;
  corRoster.sections.forEach(function (section) {
    if (section.program === corOpen.program && section.year === corOpen.year && section.letter === corOpen.letter) found = section;
  });
  return found || { program: corOpen.program, year: corOpen.year, letter: corOpen.letter, label: corOpen.program + ' ' + corOpen.year + '-' + corOpen.letter, members: [] };
}

/** Enrolled students of the open section. Not-enrolled (gray) students never get a certificate. */
function filteredStudents() {
  var section = openSectionData();
  if (!section) return [];
  return section.members.filter(function (m) { return m.enrolled; });
}

function sectionReady() {
  return !!corOpen;
}

function corStart(year) {
  var m = /^(\d{4})-(\d{4})$/.exec(String(year || '').trim());
  return m ? parseInt(m[1], 10) : null;
}

/** Used until the server tells us today's academic year (it turns over in June). */
function corFallbackYear() {
  var d = new Date();
  var start = d.getMonth() >= 5 ? d.getFullYear() : d.getFullYear() - 1;
  return start + '-' + (start + 1);
}

/** How many years the chosen academic year is from the current one (+1 next, -1 previous). */
function corYearOffset() {
  var chosen = corStart(document.getElementById('cor-year').value);
  var current = corStart(corRoster.current || corFallbackYear());
  return chosen == null || current == null ? 0 : chosen - current;
}

function corYearOptionLabel(year, offset) {
  if (offset === 0) return year + ' (current)';
  if (offset === 1) return year + ' (next)';
  if (offset === -1) return year + ' (previous)';
  return year;
}

/** Previous, current and next academic years, plus any extra one (an old certificate being edited). */
function fillCorYearSelect(current, selected) {
  var select = document.getElementById('cor-year');
  if (!select) return;
  var base = corStart(current) || corStart(corFallbackYear());
  var keep = selected || select.value || current;
  select.textContent = '';
  var years = [];
  for (var offset = -3; offset <= 3; offset++) years.push([(base + offset) + '-' + (base + offset + 1), offset]);
  if (corStart(keep) != null && !years.some(function (y) { return y[0] === keep; })) {
    years.push([keep, corStart(keep) - base]);
    years.sort(function (a, b) { return corStart(a[0]) - corStart(b[0]); });
  }
  years.forEach(function (y) {
    var opt = document.createElement('option');
    opt.value = y[0];
    opt.textContent = corYearOptionLabel(y[0], y[1]);
    select.appendChild(opt);
  });
  select.value = keep;
  if (select.value !== keep) select.value = current;
}

function setCorYear(year) {
  fillCorYearSelect(corRoster.current || corFallbackYear(), year);
}

function onCorYearChange() {
  corOpen = null;
  corAddQuery = '';
  irregularIds = {};
  loadCorRoster();
  if (sendMode === 'student' && selectedStudentId && !editingCorId) {
    var student = adminStudents.filter(function (s) { return s.id === selectedStudentId; })[0];
    if (student) {
      var place = student._place || corPlacement(student);
      applyIdentity(place.program, corShiftedYear(place.year), place.section);
    }
  }
  renderSendTo();
}

/** A student's year level in the chosen academic year, or '' if they would not be enrolled that year. */
function corShiftedYear(year) {
  var level = parseInt(year, 10);
  if (!(level >= 1 && level <= 4)) return '';
  var shifted = level + corYearOffset();
  return shifted >= 1 && shifted <= 4 ? String(shifted) : '';
}

function loadCorRoster() {
  var year = document.getElementById('cor-year').value || '';
  var gen = ++corRosterGen;
  corRoster.ready = false;
  renderSendTo();
  return PrismRecords.corRoster(year).then(function (data) {
    if (gen !== corRosterGen) return;
    corRoster = { year: data.schoolYear, current: data.currentSchoolYear, sections: data.sections, ready: true };
    if (!year || (data.currentSchoolYear && data.currentSchoolYear !== corFallbackYear())) {
      fillCorYearSelect(data.currentSchoolYear, year || data.currentSchoolYear);
    }
    renderSendTo();
  }).catch(function (e) {
    if (gen !== corRosterGen) return;
    corRoster.ready = true;
    corRoster.sections = [];
    renderSendTo();
    setCorMsg(e.message || 'Could not load the sections', true);
  });
}

function corBlockText(program, year, letter) {
  program = String(program || '').trim();
  year = String(year || '').trim();
  letter = String(letter || '').trim().toUpperCase();
  if (!program || !/^[1-4]$/.test(year) || !/^[A-F]$/.test(letter)) return '';
  return 'BLK_' + program + '-' + year + letter + '_DAY';
}

function splitCorIdentity(program, block) {
  var prog = String(program || '').trim();
  var blk = String(block || '').trim();
  var level = '';
  var letter = '';
  var fromBlock = /^BLK_(.+)-([1-4])([A-F])_DAY$/i.exec(blk);
  if (fromBlock) {
    if (!prog || prog === fromBlock[1] || prog === fromBlock[1] + ' ' + fromBlock[2]) prog = fromBlock[1];
    level = fromBlock[2];
    letter = fromBlock[3].toUpperCase();
  } else if (/^[A-F]$/i.test(blk)) {
    letter = blk.toUpperCase();
  }
  var fromProg = /^(.*) ([1-4])$/.exec(prog);
  if (fromProg) {
    prog = fromProg[1];
    if (!level) level = fromProg[2];
  }
  return { program: prog, level: level, letter: letter };
}

function applyIdentity(program, year, letter) {
  program = String(program || '').trim();
  year = String(year || '').trim();
  letter = String(letter || '').trim().toUpperCase();
  var college = collegeForProgram(program);
  var collegeEl = document.getElementById('cor-college');
  if (collegeEl) collegeEl.value = college;
  fillCorProgramField(college);
  ensureCorProgramOption(program);
  var programEl = document.getElementById('cor-program');
  if (programEl) programEl.value = program;
  var levelEl = document.getElementById('cor-level');
  if (levelEl) levelEl.value = /^[1-4]$/.test(year) ? year : '';
  var blockEl = document.getElementById('cor-block');
  if (blockEl) blockEl.value = /^[A-F]$/.test(letter) ? letter : '';
  refreshBlockCode();
}

function refreshBlockCode() {
  var el = document.getElementById('cor-block-code');
  if (!el) return;
  var programEl = document.getElementById('cor-program');
  var levelEl = document.getElementById('cor-level');
  var blockEl = document.getElementById('cor-block');
  el.value = corBlockText(programEl && programEl.value, levelEl && levelEl.value, blockEl && blockEl.value);
}

function placeCorCount() {
  var count = document.getElementById('cor-pick-count');
  var result = document.getElementById('cor-section-result');
  var picker = document.getElementById('cor-section-picker');
  if (!count || !result) return;
  if (sendMode === 'student') {
    document.getElementById('cor-one-student').appendChild(count);
    result.style.display = 'none';
  } else {
    result.style.display = '';
    result.insertBefore(count, picker);
  }
}

function renderSendTo() {
  var count = document.getElementById('cor-pick-count');
  var matches = document.getElementById('cor-student-matches');
  if (sendMode === 'student') {
    var query = document.getElementById('cor-student-search').value.trim().toLowerCase();
    matches.textContent = '';
    var oneHost = document.getElementById('cor-one-student');
    var oldHist = oneHost && oneHost.querySelector('.cor-history');
    if (oldHist) oldHist.remove();
    if (!query) {
      matches.style.display = 'none';
      var chosen = adminStudents.filter(function (s) { return s.id === selectedStudentId; })[0];
      count.textContent = chosen ? (corOfficialName(chosen.name || '') + ' · ' + chosen.id) : 'Search for one student.';
      if (chosen && oneHost) {
        mountCorHistory(oneHost, {
          title: 'Certificate history · ' + corOfficialName(chosen.name || chosen.id),
          studentId: chosen.id
        });
      }
      syncCorSheet();
      return;
    }
    var hits = adminStudents.filter(function (student) {
      var hay = ((student.name || '') + ' ' + student.id).toLowerCase();
      return hay.indexOf(query) !== -1;
    }).slice(0, 8);
    matches.style.display = hits.length ? 'block' : 'none';
    hits.forEach(function (student) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cor-match' + (student.id === selectedStudentId ? ' active' : '');
      var place = student._place || corPlacement(student);
      var sec = place.program && place.year && place.section ? (place.program + ' ' + place.year + '-' + place.section) : (student.section || '');
      btn.textContent = corOfficialName(student.name || student.id) + ' · ' + student.id + (sec ? ' · ' + sec : '');
      btn.addEventListener('click', function () { chooseOneStudent(student.id); });
      matches.appendChild(btn);
    });
    count.textContent = hits.length ? 'Pick a student from the matches.' : 'No student matches that search.';
    syncCorSheet();
    return;
  }
  matches.style.display = 'none';
  renderSectionPicker();
  syncCorSheet();
}

// ── Section picker ─────────────────────────────────────────────────────────
// The same section cards the teacher sees under Grades, Records and Classwork. Pick a card to
// open the section: enrolled students have a green light, students who are not enrolled gray.

var corNote = { text: '', error: false };

function corSectionColor(program) {
  var n = 0;
  String(program || '').split('').forEach(function (ch) { n = ((n * 31) + ch.charCodeAt(0)) >>> 0; });
  return COR_PROGRAM_COLORS[n % COR_PROGRAM_COLORS.length];
}

function corBackButton(label, onclick) {
  var back = document.createElement('button');
  back.type = 'button';
  back.className = 'browse-back';
  back.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg><span></span>';
  back.querySelector('span').textContent = label;
  back.addEventListener('click', onclick);
  return back;
}

function corMemberCompare(a, b) {
  var by = corOfficialName(a.name || a.id).localeCompare(corOfficialName(b.name || b.id), undefined, { sensitivity: 'base' });
  return by || String(a.id).localeCompare(String(b.id));
}

function corPlural(n, one, many) {
  return n + ' ' + (n === 1 ? one : many);
}

function renderSectionPicker() {
  var count = document.getElementById('cor-pick-count');
  var host = document.getElementById('cor-section-picker');
  var irregularBtn = document.getElementById('cor-send-irregular');
  if (!host || !count) return;
  host.textContent = '';
  if (!corRoster.ready) {
    count.textContent = 'Loading sections…';
    if (irregularBtn) irregularBtn.style.display = 'none';
    return;
  }
  if (corOpen) renderOpenSection(host, count);
  else renderSectionCards(host, count);
}

function renderSectionCards(host, count) {
  var irregularBtn = document.getElementById('cor-send-irregular');
  if (irregularBtn) irregularBtn.style.display = 'none';
  var sections = corRoster.sections;
  var ay = 'AY ' + (corRoster.year || document.getElementById('cor-year').value);
  count.textContent = sections.length
    ? 'Click a section from ' + ay + ' to send this certificate to everyone enrolled in it.'
    : 'No students are placed in ' + ay + ' yet. Open a section below to enroll students in it.';
  var lastProgram = null;
  var grid = null;
  sections.forEach(function (section) {
    if (section.program !== lastProgram) {
      lastProgram = section.program;
      var head = document.createElement('div');
      head.className = 'cor-year-head';
      head.textContent = section.program;
      host.appendChild(head);
      grid = document.createElement('div');
      grid.className = 'gc-grid';
      host.appendChild(grid);
    }
    var enrolled = section.members.filter(function (m) { return m.enrolled; }).length;
    var out = section.members.length - enrolled;
    var card = document.createElement('div');
    card.className = 'gc-card gc-card-edit';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.innerHTML = '<div class="gc-card-top"><div class="gc-card-title"></div></div><div class="gc-card-body"><div class="gc-meta"></div></div>';
    var top = card.querySelector('.gc-card-top');
    top.style.background = typeof prismPatternFill === 'function'
      ? prismPatternFill(corSectionColor(section.program), 'cor:' + section.label)
      : corSectionColor(section.program);
    card.querySelector('.gc-card-title').textContent = section.label;
    card.querySelector('.gc-meta').textContent = enrolled + ' enrolled' + (out ? ' · ' + out + ' not enrolled' : '');
    if (typeof prismBannerMount === 'function') {
      var scope = typeof prismAdoptLocalSectionBanner === 'function'
        ? prismAdoptLocalSectionBanner(section.label)
        : ('section-' + encodeURIComponent(section.label));
      prismBannerMount(top, scope, {});
      var custom = top.querySelector('.banner-custom');
      if (custom) card.appendChild(custom);
    }
    function open() { openCorSection(section.program, section.year, section.letter); }
    card.addEventListener('click', open);
    card.addEventListener('keydown', function (ev) {
      if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === card) { ev.preventDefault(); open(); }
    });
    grid.appendChild(card);
  });

  var other = document.createElement('div');
  other.className = 'cor-open-other';
  var programs = corPrograms('');
  other.innerHTML =
    '<span>Section not listed?</span>' +
    '<select id="cor-other-program" aria-label="Program">' + programs.map(function (p) { return '<option>' + corEsc(p) + '</option>'; }).join('') + '</select>' +
    '<select id="cor-other-year" aria-label="Year"><option>1</option><option>2</option><option>3</option><option>4</option></select>' +
    '<select id="cor-other-letter" aria-label="Block"><option>A</option><option>B</option><option>C</option><option>D</option><option>E</option><option>F</option></select>' +
    '<button type="button" class="cor-btn ghost" id="cor-other-open">Open</button>';
  host.appendChild(other);
  other.querySelector('#cor-other-open').addEventListener('click', function () {
    openCorSection(other.querySelector('#cor-other-program').value, parseInt(other.querySelector('#cor-other-year').value, 10), other.querySelector('#cor-other-letter').value);
  });
}

function openCorSection(program, year, letter) {
  corOpen = { program: program, year: year, letter: letter };
  corAddQuery = '';
  corNote = { text: '', error: false };
  applyIdentity(program, String(year), letter);
  renderSendTo();
}

function closeCorSection() {
  corOpen = null;
  corAddQuery = '';
  corNote = { text: '', error: false };
  renderSendTo();
}

function renderOpenSection(host, count) {
  var section = openSectionData();
  var members = section.members.slice().sort(corMemberCompare);
  host.appendChild(corBackButton('Sections', closeCorSection));
  var title = document.createElement('h2');
  title.className = 'browse-title';
  title.textContent = section.label + ' · AY ' + (corRoster.year || '');
  host.appendChild(title);

  var enrolled = members.filter(function (m) { return m.enrolled; });
  var regular = enrolled.filter(function (m) { return !irregularIds[m.id]; });
  var leftOut = enrolled.length - regular.length;
  if (!enrolled.length) {
    count.textContent = 'Nobody is enrolled in ' + section.label + ' for this academic year.';
  } else {
    count.textContent = corPlural(regular.length, 'student', 'students') + ' in ' + section.label + ' will get this certificate.' +
      (leftOut ? ' ' + corPlural(leftOut, 'irregular student is', 'irregular students are') + ' left out.' : '');
  }
  var irregularBtn = document.getElementById('cor-send-irregular');
  if (irregularBtn) irregularBtn.style.display = sendMode === 'section' && leftOut ? '' : 'none';

  var note = document.createElement('p');
  note.className = 'cor-roster-note' + (corNote.error ? ' err' : '');
  note.id = 'cor-roster-note';
  note.textContent = corNote.text || 'Green means enrolled. Gray means not enrolled, so no certificate is sent. Remove students who dropped out or shifted, and add students who enrolled.';
  host.appendChild(note);

  if (!members.length) {
    var empty = document.createElement('div');
    empty.className = 'gc-empty';
    empty.textContent = 'No students are in this section yet. Search below to enroll someone.';
    host.appendChild(empty);
  }
  members.forEach(function (member) { host.appendChild(corMemberRow(member, section)); });

  var add = document.createElement('div');
  add.className = 'cor-add';
  add.innerHTML = '<label for="cor-add-q">Add a student to ' + corEsc(section.label) + '</label>' +
    '<input id="cor-add-q" type="text" autocomplete="off" placeholder="Search a name or ID to enroll">' +
    '<div class="cor-people" id="cor-add-results" style="display:none;"></div>';
  host.appendChild(add);
  var input = add.querySelector('#cor-add-q');
  input.value = corAddQuery;
  input.addEventListener('input', function () {
    corAddQuery = input.value;
    renderAddResults(section);
  });
  renderAddResults(section);
  mountCorHistory(host, {
    title: 'Certificate history · ' + section.label,
    program: section.program,
    year: section.year,
    letter: section.letter,
    studentIds: members.map(function (m) { return String(m.id); })
  });
}

function corMemberRow(member, section) {
  var row = document.createElement('div');
  row.className = 'people-row cor-member' + (member.enrolled ? '' : ' is-out');
  var avatarSrc = typeof prismPersonAvatarSrc === 'function' ? prismPersonAvatarSrc({ id: member.id, has_avatar: member.has_avatar }) : '';
  var initial = corOfficialName(member.name || member.id).charAt(0) || '?';
  var avatar;
  if (avatarSrc) {
    avatar = document.createElement('img');
    avatar.className = 'people-av';
    avatar.alt = '';
    avatar.src = avatarSrc;
    avatar.setAttribute('data-av-fallback', initial);
  } else {
    avatar = document.createElement('span');
    avatar.className = 'people-av';
    avatar.textContent = initial;
  }
  row.appendChild(avatar);

  var main = document.createElement('div');
  main.className = 'people-main';
  var name = document.createElement('div');
  name.className = 'people-name';
  name.innerHTML = '<i class="submit-light' + (member.enrolled ? ' on' : '') + '" role="img" aria-label="' + (member.enrolled ? 'Enrolled' : 'Not enrolled') + '"></i>';
  var nameText = document.createElement('span');
  nameText.textContent = corOfficialName(member.name || member.id);
  name.appendChild(nameText);
  var meta = document.createElement('div');
  meta.className = 'people-meta';
  meta.textContent = [member.id, member.enrolled ? 'Enrolled' : 'Not enrolled', member.added ? 'Added by admin' : ''].filter(Boolean).join(' · ');
  main.appendChild(name);
  main.appendChild(meta);
  row.appendChild(main);

  if (member.enrolled) {
    var label = document.createElement('label');
    label.className = 'cor-irregular';
    var box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = !!irregularIds[member.id];
    box.addEventListener('change', function () {
      if (box.checked) irregularIds[member.id] = true;
      else delete irregularIds[member.id];
      renderSendTo();
    });
    label.appendChild(box);
    label.appendChild(document.createTextNode(' Irregular'));
    row.appendChild(label);
  }

  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'cor-btn ghost cor-row-btn' + (member.enrolled ? ' danger' : '');
  btn.textContent = member.enrolled ? 'Remove' : 'Add back';
  btn.addEventListener('click', function () { changeCorEnrollment(member, section, !member.enrolled, btn); });
  row.appendChild(btn);
  return row;
}

/** Where a student is enrolled for the chosen academic year, as a section label, or ''. */
function corEnrolledLabel(id) {
  var label = '';
  corRoster.sections.forEach(function (section) {
    section.members.forEach(function (m) {
      if (m.id === id && m.enrolled) label = section.label;
    });
  });
  return label;
}

function renderAddResults(section) {
  var host = document.getElementById('cor-add-results');
  if (!host) return;
  var query = corAddQuery.trim().toLowerCase();
  host.textContent = '';
  if (!query) {
    host.style.display = 'none';
    return;
  }
  var hits = adminStudents.filter(function (student) {
    return ((student.name || '') + ' ' + student.id).toLowerCase().indexOf(query) !== -1;
  }).slice(0, 8);
  host.style.display = 'block';
  if (!hits.length) {
    var none = document.createElement('div');
    none.className = 'cor-add-empty';
    none.textContent = 'No student matches that search.';
    host.appendChild(none);
    return;
  }
  hits.forEach(function (student) {
    var elsewhere = corEnrolledLabel(student.id);
    var here = elsewhere === section.label;
    var row = document.createElement('div');
    row.className = 'cor-person';
    var text = document.createElement('div');
    var name = document.createElement('b');
    name.textContent = corOfficialName(student.name || student.id);
    var small = document.createElement('small');
    small.textContent = student.id + ' · ' + (here ? 'Already enrolled here' : (elsewhere ? 'Enrolled in ' + elsewhere + ', will move here' : 'Not enrolled this year'));
    text.appendChild(name);
    text.appendChild(small);
    row.appendChild(text);
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cor-btn ghost cor-row-btn';
    btn.textContent = here ? 'Enrolled' : 'Add';
    btn.disabled = here;
    btn.style.marginLeft = 'auto';
    btn.addEventListener('click', function () {
      changeCorEnrollment({ id: student.id, name: student.name }, section, true, btn);
    });
    row.appendChild(btn);
    host.appendChild(row);
  });
}

async function changeCorEnrollment(member, section, enroll, btn) {
  var who = corOfficialName(member.name || member.id);
  if (typeof prismSetBusy === 'function') prismSetBusy(btn, true, enroll ? 'Adding…' : 'Removing…');
  else btn.disabled = true;
  try {
    var res = await PrismRecords.setCorEnrollment({
      school_year: corRoster.year,
      program: section.program,
      year: section.year,
      section: section.letter,
      student_id: member.id,
      enrolled: enroll
    });
    if (!enroll) delete irregularIds[member.id];
    var data = await PrismRecords.corRoster(corRoster.year);
    corRoster = { year: data.schoolYear, current: data.currentSchoolYear, sections: data.sections, ready: true };
    corAddQuery = '';
    corNote = {
      text: enroll
        ? who + ' is enrolled in ' + section.label + (res && res.moved_from ? ' (moved from ' + res.moved_from + ').' : '.')
        : who + ' is no longer enrolled in ' + section.label + '.',
      error: false
    };
    renderSendTo();
  } catch (e) {
    corNote = { text: e.message || 'Could not update the section.', error: true };
    renderSendTo();
  }
}

function chooseOneStudent(id) {
  selectedStudentId = id;
  var student = adminStudents.filter(function (s) { return s.id === id; })[0];
  if (!student) return;
  var name = document.getElementById('cor-name');
  name.value = corOfficialName(student.name || '');
  var place = student._place || corPlacement(student);
  applyIdentity(place.program, corShiftedYear(place.year), place.section);
  document.getElementById('cor-student-search').value = '';
  renderSendTo();
}

function readSubjects() {
  var rows = [];
  document.querySelectorAll('#cor-subject-body tr').forEach(function (tr) {
    var item = {};
    tr.querySelectorAll('[data-sub]').forEach(function (input) {
      item[input.getAttribute('data-sub')] = input.value.trim();
    });
    if (item.description || item.code) rows.push(item);
  });
  return rows;
}

function readFees() {
  var fees = {};
  COR_FEES.forEach(function (fee) {
    var el = document.getElementById('fee-' + fee[0]);
    fees[fee[0]] = el && el.value !== '' ? el.value : 0;
  });
  return fees;
}

function recipients() {
  if (sendMode === 'student') return selectedStudentId ? [selectedStudentId] : [];
  if (!sectionReady()) return [];
  return filteredStudents().filter(function (s) { return !irregularIds[s.id]; }).map(function (s) { return s.id; });
}

function collectCor() {
  var ids = recipients();
  return {
    student_id: ids.length === 1 ? ids[0] : '',
    student_ids: ids,
    student_name: sendMode === 'student' ? document.getElementById('cor-name').value.trim() : '',
    school_year: document.getElementById('cor-year').value.trim(),
    semester: document.getElementById('cor-sem').value,
    program: document.getElementById('cor-program').value.trim(),
    block: corBlockText(document.getElementById('cor-program').value, document.getElementById('cor-level').value, document.getElementById('cor-block').value),
    registrar: document.getElementById('cor-registrar').value.trim(),
    issued_on: document.getElementById('cor-date').value,
    subjects: readSubjects(),
    fees: readFees()
  };
}

function previewPayload(body) {
  return {
    studentId: body.student_id,
    studentName: body.student_name,
    schoolYear: body.school_year,
    semester: body.semester,
    program: body.program,
    block: body.block,
    registrar: body.registrar,
    issuedOn: body.issued_on,
    subjects: body.subjects,
    fees: body.fees
  };
}

function previewAdminCor() {
  var body = collectCor();
  var base = previewPayload(body);
  var sheets = [];
  var people = sendMode === 'section' ? (body.student_ids || []) : [];
  if (people.length) {
    people.forEach(function (id) {
      var sample = adminStudents.filter(function (s) { return s.id === id; })[0];
      var payload = Object.assign({}, base);
      if (sample) {
        payload.studentName = corOfficialName(sample.name || '');
        payload.studentId = sample.id;
      }
      sheets.push(corDocument(payload));
    });
  } else {
    sheets.push(corDocument(base));
  }
  var title = sheets.length > 1 ? (sheets.length + ' certificates') : 'Certificate preview';
  showCorSheet(sheets.join(''), title);
}

function corExportHtml() {
  var preview = document.querySelector('#cor-sheet-preview .prism-preview-body');
  if (preview && preview.querySelector('.cor-doc')) return preview.innerHTML;
  var host = document.getElementById('cor-print');
  return host ? host.innerHTML : '';
}

function corDownloadName(title) {
  var raw = title || (selectedCor && (selectedCor.label || selectedCor.student_name)) || 'Certificate-of-Registration';
  var safe = String(raw).replace(/[^\w.\-]+/g, '-').replace(/^-|-$/g, '');
  if (!safe) safe = 'Certificate-of-Registration';
  return safe.slice(0, 80) + '.pdf';
}

function corSaveBlob(blob, name) {
  var url = URL.createObjectURL(blob);
  var link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
}

function corPaintEdge(ctx, rect, origin, width, style, color, atTop) {
  var edge = parseFloat(width) || 0;
  if (!edge || style === 'none') return;
  ctx.fillStyle = color || '#111';
  var y = atTop ? rect.top - origin.y : rect.bottom - origin.y - edge;
  ctx.fillRect(rect.left - origin.x, y, rect.width, edge);
}

function corPaintNode(ctx, node, origin) {
  if (!node || node.nodeType !== 1) return;
  var tag = node.tagName;
  if (tag === 'SCRIPT' || tag === 'STYLE') return;
  var rect = node.getBoundingClientRect();
  var cs = getComputedStyle(node);
  if (tag === 'IMG' && (node._bmp || (node.complete && node.naturalWidth))) {
    var drawn = node._bmp || node;
    try { ctx.drawImage(drawn, rect.left - origin.x, rect.top - origin.y, rect.width, rect.height); } catch (e) { /* skip a broken image */ }
    return;
  }
  if (cs.backgroundColor && cs.backgroundColor !== 'transparent' && cs.backgroundColor !== 'rgba(0, 0, 0, 0)') {
    ctx.fillStyle = cs.backgroundColor;
    ctx.fillRect(rect.left - origin.x, rect.top - origin.y, rect.width, rect.height);
  }
  corPaintEdge(ctx, rect, origin, cs.borderTopWidth, cs.borderTopStyle, cs.borderTopColor, true);
  corPaintEdge(ctx, rect, origin, cs.borderBottomWidth, cs.borderBottomStyle, cs.borderBottomColor, false);
  ctx.fillStyle = cs.color || '#111';
  ctx.font = cs.font || '12px Arial';
  ctx.textBaseline = 'top';
  for (var i = 0; i < node.childNodes.length; i++) {
    var child = node.childNodes[i];
    if (child.nodeType !== 3 || !child.textContent || !child.textContent.trim()) continue;
    var range = document.createRange();
    range.selectNodeContents(child);
    var lines = range.getClientRects();
    var box = range.getBoundingClientRect();
    range.detach();
    if (!lines.length || (!box.width && !box.height)) continue;
    var text = child.textContent.replace(/\s+/g, ' ');
    if (lines.length === 1) {
      ctx.fillText(text, box.left - origin.x, box.top - origin.y);
      continue;
    }
    var host = node.getBoundingClientRect();
    var maxW = Math.max(8, host.width - 4);
    var size = parseFloat(cs.fontSize) || 12;
    var words = text.trim().split(' ');
    var line = '';
    var y = lines[0].top - origin.y;
    var x = host.left - origin.x + 2;
    words.forEach(function (word) {
      var trial = line ? line + ' ' + word : word;
      if (line && ctx.measureText(trial).width > maxW) {
        ctx.fillText(line, x, y);
        line = word;
        y += size + 1;
      } else line = trial;
    });
    if (line) ctx.fillText(line, x, y);
  }
  for (var c = 0; c < node.children.length; c++) corPaintNode(ctx, node.children[c], origin);
}

async function corRasterPages(html) {
  var stage = document.createElement('div');
  stage.className = 'cor-export-stage';
  stage.style.cssText = 'position:fixed;left:0;top:0;width:816px;visibility:hidden;pointer-events:none;';
  stage.innerHTML = '<style>.cor-export-stage .cor-split{grid-template-columns:minmax(0,1.75fr) minmax(180px,.72fr) !important;}.cor-export-stage .cor-idline .cor-block{margin-left:auto !important;}</style>' + html;
  document.body.appendChild(stage);
  try {
    var imgs = stage.querySelectorAll('img');
    await Promise.all([].map.call(imgs, function (img) {
      return new Promise(function (resolve) {
        function ready() {
          fetch(img.src).then(function (res) { return res.blob(); }).then(function (blob) {
            return createImageBitmap(blob);
          }).then(function (bmp) {
            img._bmp = bmp;
            resolve();
          }).catch(function () { resolve(); });
        }
        if (img.complete && img.naturalWidth) ready();
        else { img.onload = ready; img.onerror = resolve; }
      });
    }));
    await new Promise(function (resolve) {
      requestAnimationFrame(function () { requestAnimationFrame(resolve); });
    });
    var docs = stage.querySelectorAll('.cor-doc');
    var pages = [];
    for (var d = 0; d < docs.length; d++) {
      var doc = docs[d];
      var w = Math.max(1, doc.offsetWidth);
      var h = Math.max(1, Math.ceil(doc.getBoundingClientRect().height), doc.scrollHeight);
      var canvas = document.createElement('canvas');
      var scale = 2;
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      var ctx = canvas.getContext('2d');
      ctx.scale(scale, scale);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      corPaintNode(ctx, doc, doc.getBoundingClientRect());
      var blob = await new Promise(function (resolve) { canvas.toBlob(resolve, 'image/jpeg', 0.92); });
      if (!blob) throw new Error('blank');
      pages.push({ bytes: new Uint8Array(await blob.arrayBuffer()), pxW: canvas.width, pxH: canvas.height });
    }
    if (!pages.length) throw new Error('blank');
    return pages;
  } finally {
    stage.remove();
  }
}

function corPdfBytes(pages) {
  var enc = new TextEncoder();
  var chunks = [];
  var pos = 0;
  var xref = [0];
  function add(data) {
    var bytes = typeof data === 'string' ? enc.encode(data) : data;
    chunks.push(bytes);
    pos += bytes.length;
  }
  function start(id) {
    xref[id] = pos;
    add(id + ' 0 obj\n');
  }
  add('%PDF-1.4\n');
  var catalogId = 1;
  var pagesId = 2;
  var next = 3;
  var built = pages.map(function (page) {
    var imgId = next++;
    var contentId = next++;
    var pageId = next++;
    return { page: page, imgId: imgId, contentId: contentId, pageId: pageId };
  });
  start(catalogId);
  add('<< /Type /Catalog /Pages ' + pagesId + ' 0 R >>\nendobj\n');
  start(pagesId);
  add('<< /Type /Pages /Count ' + built.length + ' /Kids [' + built.map(function (item) { return item.pageId + ' 0 R'; }).join(' ') + '] >>\nendobj\n');
  built.forEach(function (item) {
    var img = item.page.bytes;
    var fit = Math.min(612 / item.page.pxW, 792 / item.page.pxH);
    var dw = item.page.pxW * fit;
    var dh = item.page.pxH * fit;
    var x = (612 - dw) / 2;
    var y = (792 - dh) / 2;
    var content = 'q ' + dw.toFixed(2) + ' 0 0 ' + dh.toFixed(2) + ' ' + x.toFixed(2) + ' ' + y.toFixed(2) + ' cm /Im' + item.imgId + ' Do Q\n';
    start(item.imgId);
    add('<< /Type /XObject /Subtype /Image /Width ' + item.page.pxW + ' /Height ' + item.page.pxH + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + img.length + ' >>\nstream\n');
    add(img);
    add('\nendstream\nendobj\n');
    start(item.contentId);
    add('<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream\nendobj\n');
    start(item.pageId);
    add('<< /Type /Page /Parent ' + pagesId + ' 0 R /MediaBox [0 0 612 792] /Contents ' + item.contentId + ' 0 R /Resources << /XObject << /Im' + item.imgId + ' ' + item.imgId + ' 0 R >> >> >>\nendobj\n');
  });
  var xrefPos = pos;
  add('xref\n0 ' + next + '\n');
  add('0000000000 65535 f \n');
  for (var i = 1; i < next; i++) {
    add(String(xref[i] || 0).padStart(10, '0') + ' 00000 n \n');
  }
  add('trailer << /Size ' + next + ' /Root ' + catalogId + ' 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF');
  var total = 0;
  chunks.forEach(function (part) { total += part.length; });
  var out = new Uint8Array(total);
  var at = 0;
  chunks.forEach(function (part) { out.set(part, at); at += part.length; });
  return out;
}

async function downloadCorFile(title) {
  var html = corExportHtml();
  if (!html || html.indexOf('cor-doc') === -1) return;
  try {
    var pages = await corRasterPages(html);
    corSaveBlob(new Blob([corPdfBytes(pages)], { type: 'application/pdf' }), corDownloadName(title));
  } catch (e) {
    alert('This certificate could not be downloaded.');
  }
}

function closeCorSheet() {
  var open = document.getElementById('cor-sheet-preview');
  if (open) open.remove();
  document.removeEventListener('keydown', corSheetEscape);
}

function showCorSheet(html, title) {
  closeCorSheet();
  var host = document.getElementById('cor-print');
  if (host) host.innerHTML = html || '';
  if (!html) return;
  var overlay = document.createElement('div');
  overlay.id = 'cor-sheet-preview';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:12000;background:rgba(15,23,42,.62);display:flex;align-items:center;justify-content:center;padding:1.2rem;';
  var box = document.createElement('div');
  box.className = 'prism-preview-box';
  box.style.cssText = 'background:#fff;color:#111827;-webkit-text-fill-color:#111827;border-radius:16px;width:min(980px,100%);max-height:92vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.28);';
  var bar = document.createElement('div');
  bar.style.cssText = 'display:flex;align-items:center;gap:.6rem;padding:.85rem 1rem;border-bottom:1px solid #e5e7eb;background:#fff;color:#111827;-webkit-text-fill-color:#111827;';
  var heading = document.createElement('div');
  heading.textContent = title || 'Certificate of Registration';
  heading.style.cssText = 'flex:1;min-width:0;font-weight:800;font-size:.95rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#111827;-webkit-text-fill-color:#111827;';
  var download = document.createElement('button');
  download.type = 'button';
  download.className = 'prism-preview-dl';
  download.textContent = 'Download';
  download.style.cssText = 'border:none;background:#7c3aed;color:#fff;-webkit-text-fill-color:#fff;border-radius:10px;padding:.45rem .85rem;font-weight:800;cursor:pointer;';
  download.addEventListener('click', function () { downloadCorFile(title); });
  var close = document.createElement('button');
  close.type = 'button';
  close.className = 'prism-preview-close';
  close.textContent = 'Close';
  close.style.cssText = 'border:1px solid #d1d5db;background:#fff;color:#111827;-webkit-text-fill-color:#111827;border-radius:10px;padding:.45rem .85rem;font-weight:700;cursor:pointer;';
  close.addEventListener('click', closeCorSheet);
  bar.appendChild(heading);
  bar.appendChild(download);
  bar.appendChild(close);
  var body = document.createElement('div');
  body.className = 'prism-preview-body';
  body.style.cssText = 'padding:1rem;overflow:auto;flex:1 1 auto;min-height:0;background:#e8eaef;color:#111827;-webkit-text-fill-color:#111827;';
  body.innerHTML = html;
  box.appendChild(bar);
  box.appendChild(body);
  overlay.appendChild(box);
  overlay.addEventListener('click', function (e) {
    if (e.target === overlay) closeCorSheet();
  });
  document.addEventListener('keydown', corSheetEscape);
  document.body.appendChild(overlay);
}

function corSheetEscape(e) {
  if (e.key !== 'Escape') return;
  if (!document.getElementById('cor-sheet-preview')) {
    document.removeEventListener('keydown', corSheetEscape);
    return;
  }
  closeCorSheet();
}

function setCorMsg(text, isError) {
  var el = document.getElementById('cor-msg');
  el.textContent = text || '';
  el.className = 'cor-msg' + (text ? (isError ? ' err' : ' ok') : '');
}

async function sendIrregular() {
  if (!sectionReady()) {
    setCorMsg('Open a section first.', true);
    return;
  }
  var ids = filteredStudents().filter(function (s) { return irregularIds[s.id]; }).map(function (s) { return s.id; });
  if (!ids.length) {
    setCorMsg('Mark the irregular students in this section first.', true);
    return;
  }
  var body = collectCor();
  body.student_ids = ids;
  body.student_id = ids.length === 1 ? ids[0] : '';
  body.student_name = '';
  await deliverCor(body, document.getElementById('cor-send-irregular'));
}

async function sendCor() {
  var body = collectCor();
  if (editingCorId) {
    body.id = editingCorId;
    if (selectedStudentId) {
      body.student_ids = [selectedStudentId];
      body.student_id = selectedStudentId;
    }
  }
  if (!body.student_ids.length) {
    setCorMsg(sendMode === 'section' ? 'Open a section that has enrolled students to send to.' : 'Search for a student first.', true);
    return;
  }
  await deliverCor(body, document.getElementById('cor-send-btn'));
}

async function deliverCor(body, sendBtn) {
  if (typeof prismSetBusy === 'function') prismSetBusy(sendBtn, true, 'Sending…');
  setCorMsg('Sending…', false);
  try {
    var saving = !!body.id;
    var res = await PrismRecords.sendCor(body);
    var n = res && res.count ? res.count : (body.student_ids || []).length;
    if (saving) {
      editingCorId = '';
      setSendMode(sendMode);
      setCorMsg('Saved ' + (res.label || 'the certificate') + '.', false);
    } else {
      setCorMsg('Sent ' + (res.label || 'certificate') + ' to ' + n + (n === 1 ? ' student.' : ' students.'), false);
    }
    invalidateCorCatalog();
    loadSentCors();
  } catch (e) {
    setCorMsg(e.message || 'Could not send the certificate', true);
  } finally {
    if (typeof prismSetBusy === 'function') prismSetBusy(sendBtn, false);
    syncCorSheet();
  }
}

function mountCorHistory(host, opts) {
  opts = opts || {};
  if (!host) return;
  var wrap = document.createElement('div');
  wrap.className = 'cor-history';
  wrap.innerHTML =
    '<h3></h3>' +
    '<div class="cor-filter-row">' +
      '<input id="cor-sent-q" type="text" placeholder="Search student name or ID" aria-label="Search certificates in this section">' +
    '</div>' +
    '<div id="cor-sent"></div>';
  wrap.querySelector('h3').textContent = opts.title || 'Certificate history';
  host.appendChild(wrap);
  wrap.querySelector('#cor-sent-q').addEventListener('input', loadSentCors);
  wrap._corHistoryOpts = opts;
  loadSentCors();
}

function corHistoryOpts() {
  var host = document.getElementById('cor-sent');
  var wrap = host && host.closest ? host.closest('.cor-history') : null;
  return (wrap && wrap._corHistoryOpts) || null;
}

function loadSentCors() {
  var host = document.getElementById('cor-sent');
  if (!host) return;
  var yearEl = document.getElementById('cor-year');
  var semEl = document.getElementById('cor-sem');
  var qEl = document.getElementById('cor-sent-q');
  var year = yearEl ? yearEl.value : '';
  var sem = semEl ? semEl.value : '';
  var query = qEl ? qEl.value.trim() : '';
  var opts = corHistoryOpts() || {};
  var remote = corCatalog && corCatalog.capped && (year || sem || query || opts.studentId || opts.program);
  var requestGen = corCatalogGen;
  var pending = remote
    ? PrismRecords.listCors({ school_year: year, semester: sem, q: query })
    : fetchCorCatalog();
  pending.then(function (data) {
    if (requestGen !== corCatalogGen) return;
    if (!document.getElementById('cor-sent')) return;
    host = document.getElementById('cor-sent');
    opts = corHistoryOpts() || opts;
    var years = (corCatalog && corCatalog.years) || data.years || [];
    var filter = {
      program: opts.program || '',
      year: opts.year || '',
      letter: opts.letter || '',
      studentId: opts.studentId || '',
      studentIds: opts.studentIds || null
    };
    var source = remote ? (data.cors || []) : ((corCatalog && corCatalog.cors) || []);
    var list = filterCorItems(source, year, sem, query, filter);
    host.textContent = '';
    if (!list.length) {
      var empty = document.createElement('p');
      empty.className = 'cor-empty';
      empty.textContent = years.length || source.length ? 'No certificates for this section yet.' : 'No certificates have been sent yet.';
      host.appendChild(empty);
      return;
    }
    var lastYear = null;
    var canChange = corAdminCanChange();
    list.forEach(function (item) {
      if (item.school_year !== lastYear) {
        lastYear = item.school_year;
        var head = document.createElement('div');
        head.className = 'cor-year-head';
        head.textContent = 'AY ' + (item.school_year || '');
        host.appendChild(head);
      }
      var row = document.createElement('div');
      row.className = 'sent-row';
      var main = document.createElement('div');
      main.className = 'sent-main';
      var detail = [item.semester, item.student_id, item.program, item.block, item.sent_at ? ('Sent ' + item.sent_at) : ''].filter(Boolean).join(' · ');
      main.innerHTML = '<strong>' + corEsc(item.student_name || item.student_id) + '</strong><span>' + corEsc(detail) + '</span>';
      row.appendChild(main);
      if (canChange) {
        var actions = document.createElement('div');
        actions.className = 'sent-actions';
        var edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'cor-btn ghost';
        edit.textContent = 'Edit';
        edit.addEventListener('click', function () { editSentCor(item.id); });
        var remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'cor-btn ghost danger';
        remove.textContent = 'Delete';
        remove.addEventListener('click', function () { deleteSentCor(item, remove); });
        actions.appendChild(edit);
        actions.appendChild(remove);
        row.appendChild(actions);
      }
      host.appendChild(row);
    });
  }).catch(function () {});
}

async function editSentCor(id) {
  var cor = await PrismRecords.getCor(id);
  var p = cor.payload || {};
  document.getElementById('cor-student-search').value = '';
  editingCorId = String(cor.id || id);
  selectedStudentId = cor.student_id || '';
  setSendMode('student');
  document.getElementById('cor-name').value = p.studentName || '';
  setCorYear(p.schoolYear || cor.school_year || '');
  document.getElementById('cor-sem').value = p.semester || cor.semester || '1st Semester';
  var ident = splitCorIdentity(p.program, p.block);
  applyIdentity(ident.program, ident.level, ident.letter);
  document.getElementById('cor-registrar').value = p.registrar || '';
  if (p.issuedOn) document.getElementById('cor-date').value = p.issuedOn;
  var body = document.getElementById('cor-subject-body');
  body.innerHTML = '';
  var subjects = p.subjects && p.subjects.length ? p.subjects : [blankSubject()];
  subjects.forEach(function (s) { body.appendChild(subjectRow(s)); });
  var fees = p.fees || {};
  COR_FEES.forEach(function (fee) {
    var el = document.getElementById('fee-' + fee[0]);
    if (el) el.value = fees[fee[0]] != null ? fees[fee[0]] : '';
  });
  setCorMsg('Loaded ' + (cor.label || 'certificate') + '. Save changes to update this certificate.', false);
  var form = document.getElementById('cor-form');
  if (form && form.scrollIntoView) form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function deleteSentCor(item, button) {
  var name = item.student_name || item.student_id || 'this student';
  var when = [item.semester, item.school_year].filter(Boolean).join(' ');
  if (!window.confirm('Delete the certificate for ' + name + (when ? ' (' + when + ')' : '') + '?')) return;
  if (typeof prismSetBusy === 'function') prismSetBusy(button, true, 'Deleting…');
  try {
    await PrismRecords.deleteCor(item.id);
    invalidateCorCatalog();
    loadSentCors();
    setCorMsg('Deleted the certificate for ' + name + '.', false);
  } catch (e) {
    setCorMsg(e.message || 'Could not delete the certificate', true);
  } finally {
    if (typeof prismSetBusy === 'function') prismSetBusy(button, false);
  }
}
