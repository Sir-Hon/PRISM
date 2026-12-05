var statusRecords = [];
var statusSelected = '';
var statusKind = 'assessment';
var statusRefreshToken = 0;

function statusEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function statusMonths(yearLabel) {
  var match = String(yearLabel || '').match(/(\d{4})\s*-\s*(\d{4})/);
  var y1 = match ? parseInt(match[1], 10) : 2026;
  var y2 = match ? parseInt(match[2], 10) : y1 + 1;
  var names = ['June', 'July', 'August', 'September', 'October', 'November', 'December', 'January', 'February', 'March'];
  var nums = [6, 7, 8, 9, 10, 11, 12, 1, 2, 3];
  return names.map(function (name, i) {
    return { name: name, month: nums[i], year: nums[i] >= 6 ? y1 : y2 };
  });
}

function statusDays(year, month) {
  return new Date(year, month, 0).getDate();
}

function statusWeekday(year, month, day) {
  return ['Su', 'M', 'T', 'W', 'TH', 'F', 'Sa'][new Date(year, month - 1, day).getDay()];
}

function statusPad(arr, n) {
  var out = Array.isArray(arr) ? arr.slice(0, n) : [];
  while (out.length < n) out.push('');
  return out.map(function (v) { return v == null ? '' : String(v); });
}

function statusSum(arr) {
  var n = 0;
  var any = false;
  (arr || []).forEach(function (v) {
    if (v === '' || v == null) return;
    var x = parseFloat(v);
    if (!isNaN(x)) { n += x; any = true; }
  });
  return any ? n : null;
}

function statusPaired(scores, outs) {
  var earned = 0;
  var possible = 0;
  var any = false;
  (scores || []).forEach(function (value, i) {
    if (value === '' || value == null) return;
    var score = parseFloat(value);
    var cap = parseFloat(outs && outs[i]);
    if (!isFinite(score) || !(cap > 0)) return;
    earned += score;
    possible += cap;
    any = true;
  });
  return any ? { earned: earned, possible: possible } : null;
}

function statusPart(scores, hps, outs) {
  var paired = statusPaired(scores, outs);
  if (paired) return (paired.earned / paired.possible) * 100;
  var total = statusSum(scores);
  var h = parseFloat(hps);
  if (total == null || !(h > 0)) return null;
  return (total / h) * 100;
}

function statusIsMissing(value) {
  return String(value || '').toUpperCase() === 'M';
}

function statusMissMark() {
  return '<span class="miss-mark" title="Missing"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><path d="M8 12h8"/></svg></span>';
}

function statusExamPct(q) {
  if (!q || q.exam === '' || q.exam == null || statusIsMissing(q.exam)) return null;
  var score = parseFloat(q.exam);
  var hps = parseFloat(q.examHps);
  if (!isFinite(score) || !(hps > 0)) return null;
  return (score / hps) * 100;
}

function statusQuarter(q, tables, examWeight) {
  var list = tables && tables.length ? tables : [
    { part: 'ww' }, { part: 'pt' }, { part: 'qz' }, { part: 'rec' }
  ];
  var scored = [];
  var anyWeight = false;
  list.forEach(function (table) {
    var weight = parseFloat(table && table.weight);
    if (isFinite(weight) && weight > 0) anyWeight = true;
    var pct = statusPart(q[table.part], q[table.part + 'Hps'], q[table.part + 'Out']);
    if (pct == null || !isFinite(pct) || !(weight > 0)) return;
    scored.push({ pct: pct, weight: weight });
  });
  var examShare = parseFloat(examWeight);
  if (isFinite(examShare) && examShare > 0) anyWeight = true;
  var examPercent = statusExamPct(q);
  if (examPercent != null && examShare > 0) scored.push({ pct: examPercent, weight: examShare });
  if (!anyWeight) {
    var plain = list.map(function (table) {
      return statusPart(q[table.part], q[table.part + 'Hps'], q[table.part + 'Out']);
    }).filter(function (n) { return n != null && isFinite(n); });
    if (examPercent != null) plain.push(examPercent);
    if (!plain.length) return null;
    return plain.reduce(function (a, b) { return a + b; }, 0) / plain.length;
  }
  if (!scored.length) return null;
  var weightSum = 0;
  var weighted = 0;
  scored.forEach(function (row) {
    weightSum += row.weight;
    weighted += row.pct * row.weight;
  });
  return weightSum > 0 ? weighted / weightSum : null;
}

function statusUnitEstimate(data) {
  var grade = statusFinal(data);
  var units = parseFloat(data && data.units);
  if (grade == null || !(units > 0)) return null;
  return (grade / 100) * units;
}

function statusQuarterLabel(i) {
  var names = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
  return names[i] || ((i + 1) + 'th');
}

function statusTables(saved) {
  if (saved && Array.isArray(saved.tables) && saved.tables.length) {
    return saved.tables.map(function (table, i) {
      var part = String((table && table.part) || ('t' + i)).replace(/[^a-z0-9_]/gi, '').slice(0, 24) || ('t' + i);
      var count = parseInt(table && table.count, 10);
      if (!(count >= 1)) count = 1;
      if (count > 20) count = 20;
      var title = String((table && table.title) || 'Table');
      var weight = table && table.weight != null ? String(table.weight).replace(/[^0-9.]/g, '') : '';
      var name = title.toLowerCase();
      if ((part === 'qz' || part === 'rec' || name === 'quizzes' || name.indexOf('recitation') === 0) && weight === '25') weight = '';
      return { title: title, part: part, count: count, weight: weight };
    });
  }
  return [
    { title: 'Written Works', part: 'ww', count: 10 },
    { title: 'Performance Task', part: 'pt', count: 10 },
    { title: 'Quizzes', part: 'qz', count: 6 },
    { title: 'Recitation / Assignments (Oral)', part: 'rec', count: 6 }
  ];
}

function statusAttendanceRows(saved, year) {
  if (saved && Array.isArray(saved.rows) && saved.rows.length) {
    return saved.rows.map(function (row, i) {
      return {
        id: String((row && row.id) || ('row-' + i)),
        name: String((row && row.name) || 'Row'),
        year: parseInt(row && row.year, 10) || 0,
        month: parseInt(row && row.month, 10) || 0
      };
    });
  }
  return statusMonths(year).map(function (m, i) {
    return { id: 'cal-' + i, name: m.name, year: m.year, month: m.month };
  });
}

function statusFinal(data) {
  var nums = data.quarters.map(function (q) { return statusQuarter(q, data.tables, data.examWeight); }).filter(function (n) { return n != null; });
  if (!nums.length) return null;
  return nums.reduce(function (a, b) { return a + b; }, 0) / nums.length;
}

function statusFmt(n) {
  if (n == null || !isFinite(n)) return '';
  return String(Math.round(n * 100) / 100);
}

function statusTally(marks) {
  var t = { P: 0, A: 0, L: 0, H: 0 };
  Object.keys(marks || {}).forEach(function (key) {
    var v = String(marks[key] || '').toUpperCase();
    if (t[v] != null) t[v]++;
  });
  return t;
}

function statusWhen(value) {
  if (!value) return '';
  var d = new Date(String(value).replace(' ', 'T'));
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function statusBlankQuarter(tables) {
  var q = { exam: '', examHps: '' };
  (tables || statusTables(null)).forEach(function (table) {
    q[table.part + 'Hps'] = '';
    q[table.part] = statusPad([], table.count);
    q[table.part + 'Out'] = statusPad([], table.count);
  });
  return q;
}

function statusAssessment(saved) {
  var tables = statusTables(saved);
  var data = {
    name: '',
    section: '',
    subject: '',
    tracker: '',
    year: '2026-2027',
    tables: tables,
    quarters: [statusBlankQuarter(tables), statusBlankQuarter(tables), statusBlankQuarter(tables), statusBlankQuarter(tables)],
    remarks: '',
    scheduleDays: { M: false, T: false, W: false, TH: false, F: false },
    scheduleTime: '',
    units: '',
    examWeight: ''
  };
  if (!saved || typeof saved !== 'object') return data;
  if (saved.units != null) data.units = String(saved.units).replace(/[^0-9.]/g, '').slice(0, 6);
  if (saved.examWeight != null) data.examWeight = String(saved.examWeight).replace(/[^0-9.]/g, '').slice(0, 6);
  ['name', 'section', 'subject', 'tracker', 'year', 'remarks', 'scheduleTime'].forEach(function (key) {
    if (saved[key] != null) data[key] = String(saved[key]);
  });
  var days = saved.scheduleDays || {};
  ['M', 'T', 'W', 'TH', 'F'].forEach(function (d) { data.scheduleDays[d] = !!days[d]; });
  var source = Array.isArray(saved.quarters) && saved.quarters.length ? saved.quarters.slice(0, 8) : null;
  if (source) {
    data.quarters = source.map(function (q) {
      var shaped = {
        exam: q && q.exam != null ? String(q.exam) : '',
        examHps: q && q.examHps != null ? String(q.examHps).replace(/[^0-9.]/g, '') : ''
      };
      tables.forEach(function (table) {
        shaped[table.part + 'Hps'] = q && q[table.part + 'Hps'] != null ? String(q[table.part + 'Hps']) : '';
        shaped[table.part] = statusPad(q && q[table.part], table.count);
        shaped[table.part + 'Out'] = statusPad(q && q[table.part + 'Out'], table.count);
      });
      return shaped;
    });
  }
  return data;
}

function statusQuery() {
  var input = document.getElementById('status-search');
  return input ? input.value.trim().toLowerCase() : '';
}

function statusMatches(row, query) {
  if (!query) return true;
  var hay = [row.subject, row.code, row.teacher_name].join(' ').toLowerCase();
  return hay.indexOf(query) !== -1;
}

function statusSelectedRow() {
  for (var i = 0; i < statusRecords.length; i++) {
    if (statusRecords[i].class_id === statusSelected) return statusRecords[i];
  }
  return null;
}

function statusChip(text, waiting) {
  return '<span class="chip' + (waiting ? ' waiting' : '') + '">' + statusEsc(text) + '</span>';
}

function renderStatusList() {
  var list = document.getElementById('status-list');
  var empty = document.getElementById('status-empty');
  var count = document.getElementById('status-count');
  if (!list) return;
  var query = statusQuery();
  var shown = statusRecords.filter(function (row) { return statusMatches(row, query); });
  if (count) {
    count.textContent = statusRecords.length
      ? (shown.length + ' of ' + statusRecords.length + (statusRecords.length === 1 ? ' subject' : ' subjects'))
      : '';
  }
  if (!statusRecords.length) {
    list.innerHTML = '';
    if (empty) {
      empty.style.display = '';
      empty.textContent = 'You have not joined a class yet. Once a teacher adds you, the record will show up here.';
    }
    return;
  }
  if (!shown.length) {
    list.innerHTML = '';
    if (empty) {
      empty.style.display = '';
      empty.textContent = 'No subject matches that search.';
    }
    return;
  }
  if (empty) empty.style.display = 'none';
  list.innerHTML = '';
  shown.forEach(function (row) {
    var tally = row.attendance ? statusTally(row.attendance.marks) : null;
    var assess = row.assessment ? statusAssessment(row.assessment) : null;
    var avg = assess ? statusFmt(statusFinal(assess)) : '';
    var chips = '';
    chips += tally
      ? statusChip(tally.P + ' present' + (tally.A ? ' · ' + tally.A + ' absent' : ''))
      : statusChip('No attendance yet', true);
    chips += avg ? statusChip('Final average ' + avg) : statusChip('No assessment yet', true);
    var color = /^#[0-9a-fA-F]{3,8}$/.test(String(row.color || '')) ? row.color : '#7c3aed';
    var cover = (row.cover && String(row.cover).indexOf('data:image/') === 0) ? row.cover : '';
    if (!cover && typeof prismCoverRecall === 'function') cover = prismCoverRecall(row.class_id);
    var card = document.createElement('button');
    card.type = 'button';
    card.className = 'gc-card' + (row.class_id === statusSelected ? ' active' : '');
    card.setAttribute('data-class', row.class_id);
    card.style.setProperty('--card', color);
    card.innerHTML = '<div class="gc-card-top"><div class="gc-card-title"></div></div>' +
      '<div class="gc-card-body"><div class="gc-meta"></div><div class="chips">' + chips + '</div></div>';
    card.querySelector('.gc-card-title').textContent = row.subject || 'Untitled subject';
    var meta = [];
    if (row.code) meta.push(row.code);
    if (row.teacher_name) meta.push(row.teacher_name);
    card.querySelector('.gc-meta').textContent = meta.join(' · ');
    var top = card.querySelector('.gc-card-top');
    if (cover && typeof prismBannerApply === 'function') prismBannerApply(top, { color: color, image: cover });
    else top.style.background = typeof prismPatternFill === 'function' ? prismPatternFill(color, row.class_id) : color;
    list.appendChild(card);
  });
  list.querySelectorAll('.gc-card').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var id = btn.getAttribute('data-class') || '';
      if (statusSelected === id) {
        statusSelected = '';
        renderStatusList();
        renderStatusSheet();
        return;
      }
      statusSelected = id;
      var row = statusSelectedRow();
      if (row && !row.assessment && row.attendance) statusKind = 'attendance';
      else statusKind = 'assessment';
      renderStatusList();
      renderStatusSheet();
    });
  });
}

function statusHead(data) {
  return '<div class="paper-head">' +
    '<div><label>Name</label><div class="paper-value">' + statusEsc(data.name || '—') + '</div></div>' +
    '<div><label>Grade &amp; Section</label><div class="paper-value">' + statusEsc(data.section || '—') + '</div></div>' +
    '<div><label>Subject</label><div class="paper-value">' + statusEsc(data.subject || '—') + '</div></div>' +
    '</div>';
}

function renderAttendancePaper(row) {
  var saved = row.attendance || {};
  var marks = saved.marks && typeof saved.marks === 'object' ? saved.marks : {};
  var year = saved.year ? String(saved.year) : '2026-2027';
  var months = statusAttendanceRows(saved, year);
  var head = '<tr><th>Month</th>';
  for (var d = 1; d <= 31; d++) head += '<th>' + d + '</th>';
  head += '<th>Total</th></tr>';
  var body = months.map(function (month) {
    var cells = '';
    var calendar = month.year && month.month;
    var max = calendar ? statusDays(month.year, month.month) : 31;
    var present = 0;
    for (var day = 1; day <= 31; day++) {
      if (day > max) {
        cells += '<td class="mark-cell invalid"></td>';
        continue;
      }
      var key = calendar ? (month.year + '-' + month.month + '-' + day) : (month.id + '-' + day);
      var val = String(marks[key] || '').toUpperCase().replace(/[^PALH]/g, '').slice(0, 1);
      if (val === 'P') present++;
      var letter = calendar ? statusWeekday(month.year, month.month, day) : '';
      var weekend = letter === 'Su' || letter === 'Sa' ? ' weekend' : '';
      cells += '<td class="mark-cell' + weekend + '">' +
        (letter ? '<span class="wd">' + letter + '</span>' : '') +
        '<span class="mark-show' + (val ? ' mk-' + val.toLowerCase() : '') + '">' + statusEsc(val) + '</span></td>';
    }
    return '<tr><th class="month">' + statusEsc(month.name) + '</th>' + cells + '<td class="att-total">' + present + '</td></tr>';
  }).join('');
  var updated = statusWhen(row.attendance_updated);
  return '<div class="paper">' +
    '<div class="paper-title">Individual Attendance Record</div>' +
    '<div class="paper-year">Academic year ' + statusEsc(year) + (updated ? ' · Updated ' + statusEsc(updated) : '') + '</div>' +
    '<div class="paper-teacher">Teacher ' + statusEsc(row.teacher_name || '') + '</div>' +
    statusHead({
      name: saved.name,
      section: saved.section,
      subject: saved.subject || row.subject,
      tracker: saved.tracker
    }) +
    '<div class="legend"><span><b>P</b> Present</span><span><b>A</b> Absent</span><span><b>L</b> Late</span><span><b>H</b> Holiday</span><span>Total counts days marked present.</span></div>' +
    '<div class="att-scroll"><table class="att-table"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>' +
    '</div>';
}

function statusComponent(title, part, count, data) {
  var heads = '<tr><th>Quarter</th>';
  for (var i = 1; i <= count; i++) heads += '<th>' + i + '</th>';
  heads += '<th>Total</th></tr>';
  var rows = data.quarters.map(function (q, qi) {
    var label = statusQuarterLabel(qi);
    var cells = '';
    var outs = q[part + 'Out'] || [];
    for (var n = 0; n < count; n++) {
      var scoreText = statusIsMissing(q[part][n]) ? statusMissMark() : statusEsc(q[part][n] || '—');
      cells += '<td class="exam-pair">' + scoreText + ' / ' + statusEsc(outs[n] || '—') + '</td>';
    }
    var paired = statusPaired(q[part], outs);
    var earned = paired ? paired.earned : statusSum(q[part]);
    var possible = paired ? paired.possible : q[part + 'Hps'];
    return '<tr><th class="q-name">' + label + '</th>' + cells +
      '<td class="score-total exam-pair">' + statusEsc(statusFmt(earned)) + ' / ' + statusEsc(possible || '—') + '</td></tr>';
  }).join('');
  return '<div class="sheet-block"><h3>' + statusEsc(title) + '</h3><div class="score-scroll"><table class="score-table"><thead>' + heads + '</thead><tbody>' + rows + '</tbody></table></div></div>';
}

function renderAssessmentPaper(row) {
  var data = statusAssessment(row.assessment);
  if (!data.subject) data.subject = row.subject || '';
  var exams = '<tr>' + data.quarters.map(function (q, qi) {
    return '<th>' + statusQuarterLabel(qi) + '</th>';
  }).join('') + '</tr><tr>' + data.quarters.map(function (q) {
    var examText = statusIsMissing(q.exam) ? statusMissMark() : statusEsc(q.exam || '—');
    return '<td class="exam-pair">' + examText + ' / ' + statusEsc(q.examHps || '—') + '</td>';
  }).join('') + '</tr>';
  var days = ['M', 'T', 'W', 'TH', 'F'].map(function (d) {
    return '<span class="day-pill' + (data.scheduleDays[d] ? ' on' : '') + '">' + d + '</span>';
  }).join('');
  var avgs = data.quarters.map(function (q, qi) {
    return '<div class="avg-box"><span>' + statusQuarterLabel(qi) + '</span><strong>' + statusEsc(statusFmt(statusQuarter(q, data.tables, data.examWeight))) + '</strong></div>';
  }).join('');
  var updated = statusWhen(row.assessment_updated);
  return '<div class="paper">' +
    '<div class="paper-title">Learner\'s Individual Assessment Record</div>' +
    '<div class="paper-year">Academic year ' + statusEsc(data.year) + (updated ? ' · Updated ' + statusEsc(updated) : '') + '</div>' +
    '<div class="paper-teacher">Teacher ' + statusEsc(row.teacher_name || '') + '</div>' +
    statusHead(data) +
    '<div class="sheet-grid">' +
      (data.tables || []).map(function (table) {
        return statusComponent(table.title, table.part, table.count, data);
      }).join('') +
      '<div class="sheet-block sheet-span"><h3>Quarterly Examination</h3><div class="score-scroll"><table class="score-table exam-fit">' + exams + '</table></div></div>' +
      '<div class="sheet-block"><h3>Grade weights</h3><div class="weight-list">' +
        ((data.tables || []).map(function (table) {
          return '<div class="weight-row"><span>' + statusEsc(table.title || 'Table') + '</span><strong>' + statusEsc(table.weight || '—') + '%</strong></div>';
        }).join('') +
          '<div class="weight-row"><span>Quarterly Examination</span><strong>' + statusEsc(data.examWeight || '—') + '%</strong></div>') +
        '</div><p class="avg-note">Units ' + statusEsc(data.units || '—') + '</p></div>' +
      '<div class="sheet-block"><h3>General Average</h3><div class="avg-row">' + avgs +
        '<div class="avg-box"><span>Final grade</span><strong>' + statusEsc(statusFmt(statusFinal(data))) + '</strong></div>' +
        '<div class="avg-box"><span>Unit estimate</span><strong>' + statusEsc(statusFmt(statusUnitEstimate(data))) + '</strong></div></div>' +
        '<p class="avg-note">Each quarter uses the percent of the score tables and the exam score out of its highest possible score. The unit estimate is that final grade times the subject units.</p></div>' +
      '<div class="sheet-block"><h3>Remarks</h3><div class="remarks-view">' + statusEsc(data.remarks || 'No remarks') + '</div></div>' +
      '<div class="sheet-block"><h3>Schedule</h3><div class="sched-days">' + days +
        '<span class="sched-time">' + statusEsc(data.scheduleTime || 'No time set') + '</span></div></div>' +
    '</div></div>';
}

function renderStatusSheet() {
  var host = document.getElementById('status-sheet');
  var tabs = document.getElementById('status-tabs');
  var row = statusSelectedRow();
  if (!host || !tabs) return;
  if (!row || !statusMatches(row, statusQuery())) {
    tabs.style.display = 'none';
    var query = statusQuery();
    var any = statusRecords.some(function (item) { return statusMatches(item, query); });
    host.innerHTML = any ? '<p class="status-empty">Choose a subject to open the record.</p>' : '';
    return;
  }
  tabs.style.display = 'flex';
  tabs.querySelectorAll('.status-tab').forEach(function (btn) {
    btn.classList.toggle('active', btn.getAttribute('data-kind') === statusKind);
  });
  if (statusKind === 'attendance') {
    host.innerHTML = row.attendance
      ? renderAttendancePaper(row)
      : '<p class="status-empty">Your teacher has not saved an attendance record for this subject yet.</p>';
  } else {
    host.innerHTML = row.assessment
      ? renderAssessmentPaper(row)
      : '<p class="status-empty">Your teacher has not saved an assessment for this subject yet.</p>';
  }
}

function bindStatusPage() {
  var search = document.getElementById('status-search');
  if (search) {
    search.addEventListener('input', function () {
      renderStatusList();
      renderStatusSheet();
    });
  }
  var tabs = document.getElementById('status-tabs');
  if (tabs) {
    tabs.addEventListener('click', function (e) {
      var btn = e.target.closest('.status-tab');
      if (!btn) return;
      statusKind = btn.getAttribute('data-kind') || 'assessment';
      renderStatusSheet();
      refreshOpenStatus();
    });
  }
}

function statusRowStamp(row) {
  if (!row) return '';
  try { return JSON.stringify({ attendance: row.attendance || null, assessment: row.assessment || null }); }
  catch (e) { return ''; }
}

function refreshOpenStatus() {
  if (!statusSelected || typeof PrismRecords === 'undefined' || !PrismRecords.myStatus) return Promise.resolve();
  var token = ++statusRefreshToken;
  var selected = statusSelected;
  var before = statusRowStamp(statusSelectedRow());
  return PrismRecords.myStatus().then(function (rows) {
    if (token !== statusRefreshToken || statusSelected !== selected) return;
    statusRecords = rows || [];
    statusRecords.forEach(function (row) {
      if (typeof prismCoverRecall === 'function') row.cover = prismCoverRecall(row.class_id);
    });
    var after = statusRowStamp(statusSelectedRow());
    if (after === before) return;
    renderStatusList();
    renderStatusSheet();
  }).catch(function () {});
}

function statusFromJoined() {
  var uid = '';
  try { uid = sessionStorage.getItem('prism_user_id') || ''; } catch (e) { uid = ''; }
  var joined = {};
  try { joined = JSON.parse(localStorage.getItem('prism_joined_' + uid) || '{}'); } catch (e2) { joined = {}; }
  return Object.keys(joined).map(function (id) {
    var row = joined[id] || {};
    return {
      class_id: row.classId || id,
      subject: row.subject || 'Subject',
      code: row.code || '',
      color: row.color || '#7c3aed',
      cover: '',
      teacher_name: '',
      attendance: null,
      assessment: null
    };
  });
}

async function loadStatus() {
  try {
    var params = new URLSearchParams(window.location.search);
    var wantClass = params.get('class') || '';
    var wantKind = params.get('tab') || '';
    if (wantClass) statusSelected = wantClass;
    if (wantKind === 'assessment' || wantKind === 'attendance') statusKind = wantKind;
  } catch (e0) { /* the list still opens */ }
  var empty = document.getElementById('status-empty');
  var cached = statusFromJoined();
  if (cached.length) {
    statusRecords = cached;
    renderStatusList();
    renderStatusSheet();
  }
  try {
    statusRecords = await PrismRecords.myStatus();
    statusRecords.forEach(function (row) {
      if (typeof prismCoverRecall === 'function') row.cover = prismCoverRecall(row.class_id);
    });
  } catch (e) {
    if (statusRecords.length) {
      renderStatusList();
      if (empty) {
        empty.style.display = '';
        empty.textContent = 'The saved record could not be refreshed. The subjects already on this page are still here.';
      }
      return;
    }
    statusRecords = [];
    var list = document.getElementById('status-list');
    if (list) list.innerHTML = '';
    if (empty) {
      empty.style.display = '';
      empty.textContent = 'The records could not be loaded. Refresh the page and try again.';
    }
    return;
  }
  if (!statusRecords.length && empty) {
    empty.style.display = '';
    empty.textContent = 'You have not joined a class yet. Once a teacher adds you, the record will show up here.';
  }
  renderStatusList();
  renderStatusSheet();
}

document.addEventListener('DOMContentLoaded', function () {
  bindStatusPage();
  if (typeof initSidebar === 'function') initSidebar('status');
  loadStatus();
});

document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'visible') refreshOpenStatus();
});
