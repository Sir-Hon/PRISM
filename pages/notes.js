/** Page script for notes.html — keep HTML in the .html file. */
const NB_DESIGNS = [
  { id:'ember', color:'#e74c3c', bg:'linear-gradient(90deg, rgba(0,0,0,.22) 0 12px, transparent 12px), radial-gradient(circle at 84% 16%, rgba(255,214,150,.5), transparent 34%), repeating-linear-gradient(135deg, rgba(255,255,255,.16) 0 2px, transparent 2px 11px), linear-gradient(150deg, #fb923c, #e74c3c 42%, #7f1d1d)' },
  { id:'violet', color:'#6d28d9', bg:'linear-gradient(90deg, rgba(0,0,0,.22) 0 12px, transparent 12px), radial-gradient(circle at 18% 82%, rgba(255,255,255,.26), transparent 36%), radial-gradient(circle at 88% 10%, rgba(196,181,253,.75), transparent 32%), linear-gradient(160deg, #8b5cf6, #5b21b6 55%, #1e1b4b)' },
  { id:'gold', color:'#f1c40f', bg:'linear-gradient(90deg, rgba(0,0,0,.2) 0 12px, transparent 12px), repeating-linear-gradient(115deg, rgba(255,255,255,.2) 0 8px, transparent 8px 16px), linear-gradient(145deg, #f59e0b, #d97706 42%, #78350f)' },
  { id:'grove', color:'#2ecc71', bg:'linear-gradient(90deg, rgba(0,0,0,.2) 0 12px, transparent 12px), radial-gradient(circle, rgba(255,255,255,.26) 1.2px, transparent 1.4px) 0 0 / 14px 14px, linear-gradient(160deg, #34d399, #059669 46%, #064e3b)' },
  { id:'lagoon', color:'#1abc9c', bg:'linear-gradient(90deg, rgba(0,0,0,.2) 0 12px, transparent 12px), repeating-radial-gradient(circle at 0 130%, rgba(255,255,255,.18) 0 8px, transparent 8px 18px), linear-gradient(155deg, #5eead4, #0d9488 48%, #134e4a)' },
  { id:'ocean', color:'#3498db', bg:'linear-gradient(90deg, rgba(0,0,0,.2) 0 12px, transparent 12px), repeating-linear-gradient(180deg, rgba(255,255,255,.16) 0 10px, transparent 10px 22px), linear-gradient(150deg, #7dd3fc, #0284c7 46%, #0c4a6e)' },
  { id:'plum', color:'#9b59b6', bg:'linear-gradient(90deg, rgba(0,0,0,.22) 0 12px, transparent 12px), repeating-linear-gradient(45deg, rgba(255,255,255,.14) 0 1px, transparent 1px 12px), repeating-linear-gradient(-45deg, rgba(255,255,255,.14) 0 1px, transparent 1px 12px), linear-gradient(155deg, #e879f9, #9333ea 42%, #4c1d95)' },
  { id:'bloom', color:'#e91e63', bg:'linear-gradient(90deg, rgba(0,0,0,.2) 0 12px, transparent 12px), radial-gradient(circle at 28% 30%, rgba(255,255,255,.3) 0 6px, transparent 7px) 0 0 / 22px 22px, radial-gradient(circle at 80% 72%, rgba(255,255,255,.22), transparent 30%), linear-gradient(150deg, #fb7185, #e11d48 46%, #881337)' },
  { id:'ink', color:'#607d8b', bg:'linear-gradient(90deg, rgba(0,0,0,.28) 0 12px, transparent 12px), linear-gradient(rgba(255,255,255,.1) 1px, transparent 1px) 0 0 / 100% 16px, linear-gradient(90deg, rgba(255,255,255,.1) 1px, transparent 1px) 0 0 / 16px 100%, linear-gradient(160deg, #94a3b8, #475569 50%, #1e293b)' },
  { id:'cocoa', color:'#795548', bg:'linear-gradient(90deg, rgba(0,0,0,.25) 0 12px, transparent 12px), repeating-linear-gradient(90deg, rgba(255,255,255,.1) 0 1px, transparent 1px 7px), linear-gradient(155deg, #d6a184, #8d6e63 40%, #4e342e)' }
];
const NB_COLORS = NB_DESIGNS.map(function (d) { return d.color; });

  let notebooks     = (typeof prismLoadScopedList === 'function') ? prismLoadScopedList('prism_notebooks') : [];
  let activeNbId    = null, activeNoteId = null, editingNbId = null;
  let selNbColor    = NB_DESIGNS[2].color;
  let selNbDesignId = NB_DESIGNS[2].id;
  let autosaveTimer = null;

  const colorPicker = document.getElementById('nb-color-picker');
  if (colorPicker) {
    NB_DESIGNS.forEach(function (d) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'nb-color-chip';
      chip.style.background = d.bg;
      chip.dataset.design = d.id;
      chip.setAttribute('aria-label', d.id);
      chip.onclick = function () { selNbDesign(d.id); };
      colorPicker.appendChild(chip);
    });
  }

  function nbInitial(name) { return String(name || 'N').charAt(0).toUpperCase(); }
  function coverById(id) { return NB_DESIGNS.find(function (d) { return d.id === id; }) || null; }
  function hexParts(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    if (!/^[0-9a-f]{6}$/i.test(h)) return [109, 40, 217];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function hexShift(hex, amt) {
    return '#' + hexParts(hex).map(function (n) {
      var v = Math.max(0, Math.min(255, n + amt));
      return v.toString(16).padStart(2, '0');
    }).join('');
  }
  function coverSeed(text) {
    var n = 0;
    String(text || '').split('').forEach(function (ch) { n = ((n * 31) + ch.charCodeAt(0)) >>> 0; });
    return n;
  }
  function designedCover(hex, seed) {
    var base = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(hex || '')) ? hex : '#6d28d9';
    var wash = 'linear-gradient(150deg, ' + hexShift(base, 36) + ', ' + base + ' 46%, ' + hexShift(base, -72) + ')';
    var patterns = [
      'repeating-linear-gradient(135deg, rgba(255,255,255,.18) 0 2px, transparent 2px 12px)',
      'radial-gradient(circle, rgba(255,255,255,.28) 1.1px, transparent 1.3px) 0 0 / 14px 14px',
      'repeating-linear-gradient(180deg, rgba(255,255,255,.16) 0 9px, transparent 9px 20px)',
      'repeating-linear-gradient(45deg, rgba(255,255,255,.14) 0 1px, transparent 1px 11px), repeating-linear-gradient(-45deg, rgba(255,255,255,.14) 0 1px, transparent 1px 11px)'
    ];
    var pattern = patterns[coverSeed(seed) % patterns.length];
    return { id: '', color: base, bg: 'linear-gradient(90deg, rgba(0,0,0,.22) 0 12px, transparent 12px), ' + pattern + ', ' + wash };
  }
  function notebookCover(nb) {
    var picked = coverById(nb && nb.design);
    if (picked) return picked;
    var color = String(nb && nb.color || '').toLowerCase();
    var match = NB_DESIGNS.find(function (d) { return d.color === color; });
    if (match) return match;
    return designedCover(color, (nb && nb.id) || color || 'notebook');
  }
  function applyNotebookCover(el, nb) {
    if (!el) return;
    var cover = notebookCover(nb);
    el.style.background = cover.bg;
    el.style.backgroundColor = cover.color;
  }
  function selNbDesign(id) {
    var design = coverById(id) || NB_DESIGNS[2];
    selNbDesignId = design.id;
    selNbColor = design.color;
    document.querySelectorAll('.nb-color-chip').forEach(function (ch) {
      ch.classList.toggle('selected', ch.dataset.design === design.id);
    });
  }
  selNbDesign(NB_DESIGNS[2].id);

  var notebookSaveTimer = null;

  function writeNotebooksLocal() {
    if (typeof prismSaveScopedList === 'function') prismSaveScopedList('prism_notebooks', notebooks);
    else localStorage.setItem('prism_notebooks_' + (sessionStorage.getItem('prism_user_id') || 'guest'), JSON.stringify(notebooks));
  }

  function saveData() {
    writeNotebooksLocal();
    if (typeof PrismNotebooks === 'undefined') return;
    clearTimeout(notebookSaveTimer);
    notebookSaveTimer = setTimeout(function () {
      PrismNotebooks.save(notebooks).catch(function () { /* this browser still has the copy */ });
    }, 400);
  }

  function newerNote(a, b) {
    return (Number(a && a.updated) || 0) >= (Number(b && b.updated) || 0) ? a : b;
  }

  function mergeNotebooks(localList, remoteList) {
    var byId = {};
    (remoteList || []).forEach(function (nb) { if (nb && nb.id != null) byId[String(nb.id)] = JSON.parse(JSON.stringify(nb)); });
    (localList || []).forEach(function (nb) {
      if (!nb || nb.id == null) return;
      var key = String(nb.id);
      var have = byId[key];
      if (!have) { byId[key] = JSON.parse(JSON.stringify(nb)); return; }
      var notes = {};
      (have.notes || []).forEach(function (n) { if (n && n.id != null) notes[String(n.id)] = n; });
      (nb.notes || []).forEach(function (n) {
        if (!n || n.id == null) return;
        var id = String(n.id);
        notes[id] = notes[id] ? newerNote(notes[id], n) : n;
      });
      have.notes = Object.keys(notes).map(function (id) { return notes[id]; });
      have.notes.sort(function (a, b) { return (Number(b.updated) || 0) - (Number(a.updated) || 0); });
      if ((Number(nb.updated) || 0) > (Number(have.updated) || 0)) {
        have.name = nb.name;
        have.color = nb.color;
        have.icon = nb.icon;
        if (nb.design) have.design = nb.design;
      }
      if (nb.design && !have.design) have.design = nb.design;
    });
    return Object.keys(byId).map(function (id) { return byId[id]; });
  }

  function renderNotebooks() {
    const grid = document.getElementById('notebooks-grid');
    if (!grid) return;
    grid.innerHTML='';
    if (!notebooks.length) { grid.innerHTML='<p style="color:#9ca3af;grid-column:1/-1;font-size:1rem;">No notebooks yet. Create your first one!</p>'; return; }
    notebooks.forEach(nb => {
      const cnt = (nb.notes||[]).length;
      const card = document.createElement('div');
      card.className='notebook-card'+(nb.id===activeNbId?' active-nb':'');
      applyNotebookCover(card, nb);
      card.innerHTML = '<div><div class="nb-icon">' + nbInitial(nb.name) + '</div>'
        + '<div class="nb-title">' + String(nb.name || '').replace(/</g,'&lt;') + '</div>'
        + '<div class="nb-count">' + cnt + ' note' + (cnt !== 1 ? 's' : '') + '</div></div>'
        + '<button type="button" class="nb-menu-btn" onclick="toggleNbMenu(event,\'' + nb.id + '\')">⋯</button>'
        + '<div class="nb-context-menu" id="nbmenu-' + nb.id + '">'
        + '<div class="nb-ctx-item" onclick="openEditor(\'' + nb.id + '\')">Open</div>'
        + '<div class="nb-ctx-item" onclick="openRenameNb(\'' + nb.id + '\')">Rename</div>'
        + '<div class="nb-ctx-item danger" onclick="deleteNotebook(\'' + nb.id + '\')">Delete</div>'
        + '</div>';
      card.addEventListener('click',e=>{ if(e.target.closest('.nb-menu-btn')||e.target.closest('.nb-context-menu'))return; openEditor(nb.id); });
      grid.appendChild(card);
    });
  }

  function toggleNbMenu(e,id) { e.stopPropagation(); document.querySelectorAll('.nb-context-menu').forEach(m=>{if(m.id!=='nbmenu-'+id)m.classList.remove('open');}); document.getElementById('nbmenu-'+id).classList.toggle('open'); }
  document.addEventListener('click',()=>document.querySelectorAll('.nb-context-menu').forEach(m=>m.classList.remove('open')));

  function openNewNotebookModal() { editingNbId=null; document.getElementById('nb-modal-title').textContent='New Notebook'; document.getElementById('nb-name-input').value=''; selNbDesign(NB_DESIGNS[Math.floor(Math.random()*NB_DESIGNS.length)].id); document.getElementById('nb-overlay').classList.add('active'); setTimeout(()=>document.getElementById('nb-name-input').focus(),200); }
  function openRenameNb(id) { const nb=notebooks.find(n=>n.id===id); if(!nb)return; editingNbId=id; document.getElementById('nb-modal-title').textContent='Rename Notebook'; document.getElementById('nb-name-input').value=nb.name; selNbDesign(nb.design || notebookCover(nb).id || NB_DESIGNS[2].id); document.getElementById('nb-overlay').classList.add('active'); }
  function closeNbModal() { document.getElementById('nb-overlay').classList.remove('active'); }

  function saveNotebook() {
    const name=document.getElementById('nb-name-input').value.trim(); if(!name){alert('Please enter a name.');return;}
    if(editingNbId){const nb=notebooks.find(n=>n.id===editingNbId);nb.name=name;nb.color=selNbColor;nb.design=selNbDesignId;nb.icon=nbInitial(name);nb.updated=Date.now();}
    else{notebooks.push({id:Date.now().toString(),name,color:selNbColor,design:selNbDesignId,icon:nbInitial(name),notes:[],updated:Date.now()});}
    saveData();closeNbModal();renderNotebooks();
  }

  function deleteNotebook(id){if(!confirm('Delete this notebook and all its notes?'))return;notebooks=notebooks.filter(n=>n.id!==id);if(activeNbId===id)closeEditor();saveData();renderNotebooks();}

  function syncNotePane() {
    var side = document.querySelector('.notes-list-sidebar');
    var back = document.getElementById('editor-back-btn');
    var narrow = window.matchMedia('(max-width: 760px)').matches;
    if (side) side.classList.toggle('note-open', !!activeNoteId);
    document.body.classList.toggle('note-editing', !!activeNbId);
    if (back) {
      var label = (narrow && activeNoteId) ? 'Notes' : 'Back';
      back.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg><span></span>';
      back.querySelector('span').textContent = label;
      back.style.display = 'inline-flex';
      back.style.alignItems = 'center';
      back.style.gap = '.3rem';
    }
  }

  function openEditor(nbId){activeNbId=nbId;const nb=notebooks.find(n=>n.id===nbId);document.getElementById('notes-editor-wrap').classList.add('visible');const badge=document.getElementById('editor-nb-badge');badge.textContent=nb.name;applyNotebookCover(badge, nb);badge.style.color='#fff';renderNoteList();renderNotebooks();if(nb.notes&&nb.notes.length)loadNote(nb.notes[0].id);else clearEditor();}
  function closeEditor(){activeNbId=null;activeNoteId=null;document.getElementById('notes-editor-wrap').classList.remove('visible');syncNotePane();renderNotebooks();}
  function editorBack(){
    if (window.matchMedia('(max-width: 760px)').matches && activeNoteId) {
      clearEditor();
      renderNoteList();
      return;
    }
    closeEditor();
  }

  function renderNoteList(){const nb=notebooks.find(n=>n.id===activeNbId);if(!nb)return;const c=document.getElementById('note-list-items');c.innerHTML='';if(!(nb.notes||[]).length){c.innerHTML='<p class="empty-state" style="padding:.8rem;">No notes in this notebook yet.</p>';return;}(nb.notes||[]).forEach(note=>{const item=document.createElement('div');item.className='note-list-item'+(note.id===activeNoteId?' active':'');item.innerHTML=`<div class="note-list-title">${note.title||'Untitled'}</div><div class="note-list-date">${fmtDate(note.updated)}</div>`;item.onclick=()=>loadNote(note.id);c.appendChild(item);});}

  function loadNote(noteId){const nb=notebooks.find(n=>n.id===activeNbId);const note=(nb.notes||[]).find(n=>n.id===noteId);if(!note)return;activeNoteId=noteId;document.getElementById('empty-msg').style.display='none';const ed=document.getElementById('active-note-editor');ed.style.display='flex';document.getElementById('note-title').value=note.title||'';document.getElementById('note-body').innerHTML=note.body||'';document.getElementById('note-meta').textContent='Last edited: '+fmtDate(note.updated);renderNoteList();syncNotePane();}
  function clearEditor(){activeNoteId=null;document.getElementById('empty-msg').style.display='flex';document.getElementById('active-note-editor').style.display='none';syncNotePane();}

  function addNote(){const nb=notebooks.find(n=>n.id===activeNbId);if(!nb)return;if(!nb.notes)nb.notes=[];const note={id:Date.now().toString(),title:'',body:'',updated:Date.now()};nb.notes.unshift(note);saveData();renderNoteList();loadNote(note.id);document.getElementById('note-title').focus();}
  function deleteNote(){if(!confirm('Delete this note?'))return;const nb=notebooks.find(n=>n.id===activeNbId);nb.notes=(nb.notes||[]).filter(n=>n.id!==activeNoteId);saveData();renderNoteList();if(nb.notes.length)loadNote(nb.notes[0].id);else clearEditor();renderNotebooks();}

  function autosave(){clearTimeout(autosaveTimer);autosaveTimer=setTimeout(()=>{const nb=notebooks.find(n=>n.id===activeNbId);const note=(nb.notes||[]).find(n=>n.id===activeNoteId);if(!note)return;note.title=document.getElementById('note-title').value;note.body=document.getElementById('note-body').innerHTML;note.updated=Date.now();saveData();document.getElementById('note-meta').textContent='Last edited: '+fmtDate(note.updated);document.getElementById('autosave-label').textContent='Saved ';setTimeout(()=>{document.getElementById('autosave-label').textContent='';},1500);renderNoteList();renderNotebooks();},600);}

  function execFmt(cmd){document.execCommand(cmd,false,null);document.getElementById('note-body').focus();autosave();}
  function execFmtArg(cmd,val){document.execCommand(cmd,false,val);document.getElementById('note-body').focus();autosave();}
  function fmtDate(ts){if(!ts)return'';return new Date(ts).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});}

  var nbOverlay = document.getElementById('nb-overlay');
  if (nbOverlay) nbOverlay.addEventListener('click', function(e){ if (e.target === this) closeNbModal(); });

  function bootNotesPage() {
    if (typeof initSidebar === 'function') initSidebar('notes');
    renderNotebooks();
    window.addEventListener('resize', syncNotePane);
    if (typeof PrismNotebooks === 'undefined') return;
    PrismNotebooks.get().then(function (remote) {
      var merged = mergeNotebooks(notebooks, remote || []);
      notebooks = merged;
      writeNotebooksLocal();
      if (activeNbId) renderNoteList();
      renderNotebooks();
      var remoteJson = JSON.stringify(remote || []);
      if (JSON.stringify(merged) !== remoteJson) {
        PrismNotebooks.save(merged).catch(function () {});
      }
    }).catch(function () { /* keep the copy already on this browser */ });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootNotesPage);
  } else {
    bootNotesPage();
  }
