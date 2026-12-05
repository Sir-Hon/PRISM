var http = require('http');
var fs = require('fs');
var path = require('path');
var url = require('url');

var root = __dirname;
var port = 8777;
var types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

var admin = {
  loggedIn: true,
  user: {
    id: 'admin001',
    name: 'Registry Admin',
    role: 'admin',
    superadmin: true,
    permissions: { dashboard: true, roster: true, cor: true, users: true }
  }
};

function send(res, code, body, type) {
  var payload = Buffer.isBuffer(body) || typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(code, { 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(payload);
}

function rosterSections(q) {
  var year = q.school_year || '2026-2027';
  var offset = year === '2027-2028' ? 1 : (year === '2025-2026' ? -1 : 0);
  var viewed = 3 + offset;
  var sections = [];
  if (viewed >= 1 && viewed <= 4 && (q.program || 'BSIT') === 'BSIT' && (q.college || 'CoTE') === 'CoTE') {
    sections.push({
      college: 'CoTE',
      program: 'BSIT',
      year: String(viewed),
      letter: 'A',
      label: 'BSIT ' + viewed + '-A',
      count: 1
    });
  }
  return { sections: sections, school_year: year, current_school_year: '2026-2027', offset: offset };
}

function rosterList(q) {
  var sections = rosterSections(q).sections;
  var match = sections.filter(function (s) {
    return s.year === String(q.year || '') && s.letter === String(q.section || '') && s.program === String(q.program || '');
  })[0];
  var rows = [];
  if (match && (!q.q || 'ana cruz'.indexOf(String(q.q).toLowerCase()) !== -1 || '2024001'.indexOf(q.q) !== -1)) {
    rows.push({
      id_number: '2024001',
      first_name: 'Ana',
      last_name: 'Cruz',
      email: 'ana.cruz@ctu.edu.ph',
      college: 'CoTE',
      program: 'BSIT',
      year: match.year,
      section: 'A',
      placed_year: String(3),
      year_level: match.year + '-A'
    });
  }
  return { rows: rows, pages: 1, page: 1, offset: rosterSections(q).offset, school_year: q.school_year || '2026-2027', can_view_passwords: false };
}

function corRoster(q) {
  var year = q.school_year || '2026-2027';
  var offset = year === '2027-2028' ? 1 : (year === '2025-2026' ? -1 : 0);
  var viewed = 3 + offset;
  var sections = [];
  if (viewed >= 1 && viewed <= 4) {
    sections.push({
      program: 'BSIT',
      year: String(viewed),
      letter: 'A',
      label: 'BSIT ' + viewed + '-A',
      members: [{ id: '2024001', name: 'Ana Cruz', enrolled: true, has_avatar: false }]
    });
  }
  return { school_year: year, current_school_year: '2026-2027', offset: offset, sections: sections };
}

var server = http.createServer(function (req, res) {
  var parsed = url.parse(req.url, true);
  var pathname = decodeURIComponent(parsed.pathname || '/');
  if (pathname.indexOf('/api/') === 0) {
    var file = path.basename(pathname);
    var action = String(parsed.query.action || '');
    if (file === 'auth.php' && action === 'session') return send(res, 200, admin);
    if (file === 'roster.php' && action === 'catalog') {
      return send(res, 200, { colleges: { CoTE: ['BSIT', 'BSFI'] }, years: ['1', '2', '3', '4'], sections: ['A', 'B', 'C', 'D', 'E', 'F'], current_school_year: '2026-2027' });
    }
    if (file === 'roster.php' && action === 'sections') return send(res, 200, rosterSections(parsed.query));
    if (file === 'roster.php' && action === 'list') return send(res, 200, rosterList(parsed.query));
    if (file === 'records.php' && action === 'cor_roster') return send(res, 200, corRoster(parsed.query));
    if (file === 'records.php' && action === 'cor_students') {
      return send(res, 200, { students: [{ id: '2024001', name: 'Ana Cruz', section: 'BSIT 3-A' }] });
    }
    if (file === 'records.php' && action === 'cors') return send(res, 200, { cors: [], years: ['2026-2027'] });
    return send(res, 200, {});
  }
  var rel = pathname === '/' ? '/roster.html' : pathname;
  var filePath = path.normalize(path.join(root, rel));
  if (filePath.indexOf(root) !== 0) return send(res, 403, 'no');
  fs.readFile(filePath, function (err, buf) {
    if (err) return send(res, 404, 'missing');
    send(res, 200, buf, types[path.extname(filePath).toLowerCase()] || 'application/octet-stream');
  });
});

server.listen(port, '127.0.0.1');
