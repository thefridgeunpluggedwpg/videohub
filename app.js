/* VideoHub 3 · Hammer and Pixel Studios. All data stays on this device (IndexedDB). */
(function () {
  'use strict';
  var VERSION = '3.0.0', CHANNEL = 'live';
  var VH = window.VH;
  var MAX_REFS = 7, MIN_KF = 4, MAX_KF = 8;
  var CAMERA_CHIPS = ['Wide', 'Medium', 'Close-up', 'Low angle', 'Over the shoulder', 'Push-in', 'Hero angle'];
  var EXT_LENGTHS = [4, 6, 8, 10];

  /* ---------- tiny helpers ---------- */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function uid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icon(id) { return '<svg aria-hidden="true"><use href="#i-' + id + '"/></svg>'; }
  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms || 8); } catch (e) { /* no haptics */ } }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* ---------- storage: IndexedDB with a localStorage fallback ---------- */
  var DB = (function () {
    var dbp = null, ok = typeof indexedDB !== 'undefined';
    function open() {
      if (!dbp) dbp = new Promise(function (res, rej) {
        var r = indexedDB.open('videohub3', 1);
        r.onupgradeneeded = function () { var d = r.result; d.createObjectStore('kv'); d.createObjectStore('library', { keyPath: 'id' }); };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { rej(r.error); };
      });
      return dbp;
    }
    function run(store, mode, fn) {
      return open().then(function (d) {
        return new Promise(function (res, rej) {
          var t = d.transaction(store, mode), req = fn(t.objectStore(store));
          t.oncomplete = function () { res(req ? req.result : undefined); };
          t.onerror = function () { rej(t.error); };
          t.onabort = function () { rej(t.error); };
        });
      });
    }
    function lsGet(k) { try { return JSON.parse(localStorage.getItem('vh3:' + k)); } catch (e) { return null; } }
    function lsSet(k, v) { localStorage.setItem('vh3:' + k, JSON.stringify(v)); }
    return {
      get: function (k) { return ok ? run('kv', 'readonly', function (s) { return s.get(k); }).catch(function () { return lsGet(k); }) : Promise.resolve(lsGet(k)); },
      set: function (k, v) { return ok ? run('kv', 'readwrite', function (s) { return s.put(v, k); }).catch(function () { lsSet(k, v); }) : Promise.resolve(lsSet(k, v)); },
      all: function () { return ok ? run('library', 'readonly', function (s) { return s.getAll(); }) : Promise.resolve(lsGet('library') || []); },
      put: function (item) {
        if (ok) return run('library', 'readwrite', function (s) { return s.put(item); });
        var l = (lsGet('library') || []).filter(function (x) { return x.id !== item.id; }); l.push(item); lsSet('library', l); return Promise.resolve();
      },
      del: function (id) {
        if (ok) return run('library', 'readwrite', function (s) { return s.delete(id); });
        lsSet('library', (lsGet('library') || []).filter(function (x) { return x.id !== id; })); return Promise.resolve();
      }
    };
  })();

  /* ---------- model ---------- */
  function blankScene() { return { id: uid(), title: '', action: '', camera: '', setting: '', ext: 6, sfx: [] }; }
  function normalize(p) {
    p = p || {};
    var out = {
      id: p.id || uid(), name: p.name || 'Untitled clip',
      character: { name: (p.character || {}).name || '', look: (p.character || {}).look || '', outfit: (p.character || {}).outfit || '' },
      style: p.style == null ? 'Cinematic realistic, high detail' : p.style,
      aspect: p.aspect || '9:16 vertical', brief: p.brief || '', continuity: p.continuity || '',
      refs: (p.refs || []).slice(0, MAX_REFS).map(function (r) { return { id: r.id || uid(), image: r.image || '', desc: r.desc || '' }; }),
      mode: p.mode === 'sequential' ? 'sequential' : 'branch',
      scenes: (p.scenes || []).map(function (s) {
        return { id: s.id || uid(), title: s.title || '', action: s.action || '', camera: s.camera || '', setting: s.setting || '',
          ext: Number(s.ext) || 6, sfx: (s.sfx || []).map(function (c) { return { id: c.id || uid(), t: Number(c.t) || 0, cue: c.cue || '' }; }) };
      }),
      spare: p.spare || [], variations: p.variations || {}, updatedAt: p.updatedAt || Date.now()
    };
    while (out.scenes.length < MIN_KF) out.scenes.push(blankScene());
    if (out.scenes.length > MAX_KF) out.scenes = out.scenes.slice(0, MAX_KF);
    if (!out.refs.length) out.refs = [{ id: uid(), image: '', desc: '' }, { id: uid(), image: '', desc: '' }];
    return out;
  }
  function newProject() { var p = normalize({}); p.scenes = [blankScene(), blankScene(), blankScene(), blankScene(), blankScene()]; return p; }
  function sampleProject() { return normalize(window.VHSample()); }

  var P = null;
  var ui = { tab: 'board', current: 0 };

  var saveTimer = null;
  function save() {
    P.updatedAt = Date.now();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { DB.set('current', P); DB.set('ui', ui); }, 250);
  }
  function saveNow() { clearTimeout(saveTimer); P.updatedAt = Date.now(); return Promise.all([DB.set('current', P), DB.set('ui', ui)]); }

  function setCount(n) {
    n = Math.max(MIN_KF, Math.min(MAX_KF, n));
    while (P.scenes.length < n) P.scenes.push(P.spare.length ? P.spare.shift() : blankScene());
    while (P.scenes.length > n) P.spare.unshift(P.scenes.pop());
    if (ui.current >= n) ui.current = n - 1;
  }

  /* ---------- toast + clipboard ---------- */
  var toastTimer = null;
  function toast(msg, actionLabel, action) {
    var slot = $('#toastSlot');
    slot.innerHTML = '<div class="toast" role="status"><span>' + esc(msg) + '</span>' + (actionLabel ? '<button type="button">' + esc(actionLabel) + '</button>' : '') + '</div>';
    if (actionLabel) $('button', slot).addEventListener('click', function () { slot.innerHTML = ''; action(); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { slot.innerHTML = ''; }, actionLabel ? 5000 : 1800);
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
    var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta); return ok;
  }
  function copyText(text, label) {
    var done = function () { buzz(10); toast('Copied ' + (label || 'prompt')); };
    var fail = function () { if (fallbackCopy(text)) done(); else toast('Copy blocked. Long-press the text box and copy.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(done, fail);
    fail(); return Promise.resolve();
  }
  var GROK_URL = 'https://grok.com/imagine';
  function openGrok() { window.open(GROK_URL, '_blank', 'noopener'); }

  /* ---------- ruler (signature) ---------- */
  function renderRuler() {
    var r = $('#ruler'), n = P.scenes.length, times = VH.anchorTimes(n);
    var show = ['board', 'frames', 'base', 'extend', 'post'].indexOf(ui.tab) >= 0;
    r.hidden = !show;
    if (!show) return;
    var cur = times[ui.current] || times[0];
    var html = '<div class="ruler__track"><span class="ruler__seg" style="left:' + (cur.start * 10) + '%;width:' + ((cur.end - cur.start) * 10) + '%"></span>';
    times.forEach(function (t, i) {
      html += '<button class="anchor" type="button" data-anchor="' + i + '" style="left:' + (t.start * 10) + '%" aria-current="' + (i === ui.current) + '" aria-label="Keyframe ' + (i + 1) + ' at ' + VH.fmt(t.start) + ' seconds"><i></i>' + VH.fmt(t.start).replace('.0', '') + 's</button>';
    });
    html += '</div><div class="ruler__caption"><span>Base clip, 10 s, ' + n + ' anchors</span><span>' + (P.mode === 'sequential' ? 'Sequential extends' : 'Branch from anchors') + '</span></div>';
    r.innerHTML = html;
  }
  function setCurrent(i, scroll) {
    ui.current = i;
    $$('.anchor').forEach(function (a) { a.setAttribute('aria-current', String(Number(a.dataset.anchor) === i)); });
    var times = VH.anchorTimes(P.scenes.length), seg = $('.ruler__seg');
    if (seg) { seg.style.left = (times[i].start * 10) + '%'; seg.style.width = ((times[i].end - times[i].start) * 10) + '%'; }
    $$('[data-scene-well]').forEach(function (w) { w.classList.toggle('is-current', Number(w.dataset.sceneWell) === i); });
    if (scroll) {
      var el = $('[data-scene-well="' + i + '"]');
      if (el) {
        var top = el.getBoundingClientRect().top + window.scrollY - $('.topbar').offsetHeight - 12;
        window.scrollTo({ top: top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
    }
    save();
  }

  /* ---------- views ---------- */
  function head(step, title, text) {
    return '<div class="view__head settle"><span class="step">' + esc(step) + '</span><h1>' + esc(title) + '</h1>' + (text ? '<p>' + esc(text) + '</p>' : '') + '</div>';
  }
  function field(label, key, value, opts) {
    opts = opts || {};
    var id = 'f-' + key.replace(/\W/g, '-') + (opts.idx != null ? '-' + opts.idx : '');
    var attrs = ' id="' + id + '" data-bind="' + key + '"' + (opts.idx != null ? ' data-idx="' + opts.idx + '"' : '') + ' placeholder="' + esc(opts.ph || '') + '"';
    var input = opts.area
      ? '<textarea class="textarea"' + attrs + ' rows="' + (opts.rows || 3) + '">' + esc(value) + '</textarea>'
      : '<input class="input" type="text" autocomplete="off"' + attrs + ' value="' + esc(value) + '">';
    return '<label class="field" for="' + id + '"><span>' + esc(label) + '</span>' + input + '</label>';
  }

  function viewCast() {
    var refs = P.refs.map(function (r, i) {
      return '<div class="ref" data-ref="' + r.id + '"><span class="ref__tag">@image' + (i + 1) + '</span>' +
        '<button type="button" class="ref__img' + (r.image ? ' has-img' : '') + '" data-ref-pick="' + r.id + '" aria-label="' + (r.image ? 'Change or remove @image' + (i + 1) : 'Add an image for @image' + (i + 1)) + '">' +
        (r.image ? '<img src="' + r.image + '" alt="">' : 'Add image') + '</button>' +
        '<input class="input ref__desc" type="text" data-ref-desc="' + r.id + '" placeholder="What it shows" value="' + esc(r.desc) + '" aria-label="Description for @image' + (i + 1) + '"></div>';
    }).join('');
    return head('Before you start', 'Cast and look', 'Who is on screen and how it looks. This locks every prompt to the same face, outfit and style.') +
      field('Project name', 'name', P.name, { ph: 'Wild West fence' }) +
      '<div class="section"><h2>Character</h2>' +
      field('Name', 'character.name', P.character.name, { ph: 'Carpenter Johnny' }) +
      field('Look', 'character.look', P.character.look, { area: true, rows: 2, ph: 'Face, hair, build, expression' }) +
      field('Outfit', 'character.outfit', P.character.outfit, { area: true, rows: 2, ph: 'Every piece, top to bottom' }) + '</div>' +
      '<div class="section"><h2>Style</h2>' +
      field('Style and finish', 'style', P.style, { ph: 'Cinematic realistic, high detail' }) +
      '<div class="field"><span class="label">Frame</span><div class="seg" data-seg="aspect">' +
      ['9:16 vertical', '16:9 horizontal', '1:1 square'].map(function (a) { return '<button type="button" data-val="' + a + '" aria-pressed="' + (P.aspect === a) + '">' + a.split(' ')[0] + '</button>'; }).join('') + '</div></div></div>' +
      '<div class="section"><h2>References</h2><p class="hint">Upload them to Grok Imagine in this order. Hold and drag an image to reorder; tap it to change or remove it. Up to 7.</p>' +
      '<div class="refs" id="refs">' + refs + '</div>' +
      '<button type="button" class="btn btn--secondary btn--block" id="addRef"' + (P.refs.length >= MAX_REFS ? ' disabled' : '') + '>' + icon('plus') + 'Add reference slot</button>' +
      '<div class="field"><span class="label">Reference order, as the prompts will name them</span><ol class="refguide" id="refGuide"></ol></div>' +
      '<button type="button" class="btn btn--secondary btn--block" id="saveCast">' + icon('library') + 'Save cast as a preset</button></div>';
  }

  function sceneWell(s, i, times) {
    var t = times[i];
    var chips = CAMERA_CHIPS.map(function (c) { return '<button type="button" class="chip" data-chip="' + i + '" data-val="' + c + '">' + c + '</button>'; }).join('');
    var lens = EXT_LENGTHS.map(function (l) { return '<button type="button" data-val="' + l + '" aria-pressed="' + (Number(s.ext) === l) + '">' + l + ' s</button>'; }).join('');
    return '<div class="swipe" data-swipe="scene" data-id="' + s.id + '"><button type="button" class="swipe__del" data-del-scene="' + s.id + '">Delete</button>' +
      '<div class="swipe__body"><div class="well' + (i === ui.current ? ' is-current' : '') + '" data-scene-well="' + i + '">' +
      '<div class="well__head" data-swipe-handle><span class="well__num">' + (i + 1) + '</span><span class="well__meta">Keyframe at ' + VH.fmt(t.start) + ' s · hold ' + VH.fmt(t.end - t.start) + ' s</span></div>' +
      field('Scene', 'scene.title', s.title, { idx: i, ph: 'The walk-in' }) +
      field('Action, different from every other frame', 'scene.action', s.action, { idx: i, area: true, rows: 3, ph: 'What the character is doing at this exact moment' }) +
      '<p class="warn" data-warn="' + i + '" hidden></p>' +
      field('Camera and shot', 'scene.camera', s.camera, { idx: i, ph: 'Wide, low angle' }) +
      '<div class="chips" aria-label="Camera shortcuts">' + chips + '</div>' +
      field('Setting continuity for this frame', 'scene.setting', s.setting, { idx: i, ph: 'What must match: props, weather, light' }) +
      '<div class="field"><span class="label">Extension length</span><div class="seg" data-seg="ext" data-idx="' + i + '">' + lens + '</div></div>' +
      '</div></div></div>';
  }

  function viewBoard() {
    var n = P.scenes.length, times = VH.anchorTimes(n);
    return head('Step 1 of 5', 'Storyboard', 'Write the scenes before making any pictures. One card per keyframe, each with its own action so the change hides drift.') +
      field('Story brief', 'brief', P.brief, { area: true, rows: 3, ph: 'The whole clip in one or two sentences' }) +
      field('Continuity for every frame', 'continuity', P.continuity, { area: true, rows: 2, ph: 'Location, time of day, weather, light direction' }) +
      '<div class="section"><div class="field"><label class="label" for="kf">Keyframes in the 10 s base clip</label>' +
      '<div class="count"><span class="fig" id="kfFig">' + n + '</span><small id="kfSub">one every ' + VH.fmt(10 / n) + ' s</small></div>' +
      '<input class="range" type="range" id="kf" min="' + MIN_KF + '" max="' + MAX_KF + '" value="' + n + '"></div>' +
      '<p class="hint">Swipe a card left to delete it. Cards scroll normally up and down.</p></div>' +
      '<div class="section"><div class="list" id="sceneList">' + P.scenes.map(function (s, i) { return sceneWell(s, i, times); }).join('') + '</div>' +
      '<button type="button" class="btn btn--secondary btn--block" id="addScene"' + (n >= MAX_KF ? ' disabled' : '') + '>' + icon('plus') + 'Add keyframe</button>' +
      '<button type="button" class="btn btn--primary btn--block" data-go="frames">Make keyframe image prompts</button></div>';
  }

  function promptBlock(id, label, text, extra, tall) {
    return '<div class="prompt"><div class="row row--split">' + (extra || '') + '<button type="button" class="btn btn--primary" data-copy="' + id + '" data-copy-label="' + esc(label) + '">' + icon('copy') + 'Copy</button></div>' +
      '<label class="label" for="' + id + '">' + esc(label) + ' <span class="badge">(editable before you copy)</span></label>' +
      '<textarea class="prompt__text' + (tall ? ' prompt__text--tall' : '') + '" id="' + id + '" spellcheck="false">' + esc(text) + '</textarea></div>';
  }

  function viewFrames() {
    var n = P.scenes.length, times = VH.anchorTimes(n);
    return head('Step 2 of 5', 'Keyframe images', 'One still per scene. Make these in Grok Imagine with your references attached, then check that the face and outfit match before moving on.') +
      '<div class="list">' + P.scenes.map(function (s, i) {
        return '<div class="well well--solid" data-scene-well="' + i + '"><div class="well__head"><span class="well__num">' + (i + 1) + '</span><span class="well__meta">' + VH.fmt(times[i].start) + ' s · ' + esc(s.title || 'Scene ' + (i + 1)) + '</span></div>' +
          promptBlock('kfp-' + i, 'Keyframe ' + (i + 1) + ' image prompt', VH.keyframeImagePrompt(P, i)) + '</div>';
      }).join('') + '</div>' +
      '<div class="section"><button type="button" class="btn btn--secondary btn--block" id="copyAllFrames">' + icon('copy') + 'Copy all keyframe prompts</button>' +
      '<button type="button" class="btn btn--primary btn--block" data-go="base">Write the silent base clip</button></div>';
  }

  function viewBase() {
    var n = P.scenes.length;
    return head('Step 3 of 5', 'Silent base clip', 'Ten seconds, ' + n + ' held keyframes, hard cuts, no audio. Extensions grow out of this clip so everything stays in one Grok Imagine project.') +
      promptBlock('basePrompt', 'Base clip prompt', VH.basePrompt(P), '', true) +
      '<div class="section"><button type="button" class="btn btn--primary btn--block" id="copyOpen">' + icon('open') + 'Copy prompt and open Grok Imagine</button>' +
      '<button type="button" class="btn btn--secondary btn--block" id="openGrok">' + icon('open') + 'Open Grok Imagine</button>' +
      '<button type="button" class="btn btn--secondary btn--block" data-go="extend">Write the extensions</button></div>';
  }

  function viewExtend() {
    var plan = VH.extensionPlan(P);
    return head('Step 4 of 5', 'Extensions', 'One prompt per anchor. Each starts where its keyframe holds, plays the beat, then hands off to the next scene.') +
      '<div class="field"><span class="label">How to extend</span><div class="seg" data-seg="mode">' +
      '<button type="button" data-val="branch" aria-pressed="' + (P.mode === 'branch') + '">Branch from anchors</button>' +
      '<button type="button" data-val="sequential" aria-pressed="' + (P.mode === 'sequential') + '">Sequential extends</button></div>' +
      '<p class="hint">' + (P.mode === 'branch'
        ? 'Every extension starts from its own anchor in the base clip. If extending from one point replaces what comes after it, switch to sequential.'
        : 'Extend from 0 s, keep the result, then extend from the end of that one, and so on.') + '</p></div>' +
      '<div class="section"><div class="list">' + P.scenes.map(function (s, i) {
        var pl = plan[i], v = P.variations[s.id] || 0;
        return '<div class="well well--solid" data-scene-well="' + i + '"><div class="well__head"><span class="well__num">' + (i + 1) + '</span><span class="well__meta">' + esc(pl.startLabel) + ' · ' + pl.length + ' s</span></div>' +
          '<span class="well__title">' + esc(s.title || 'Scene ' + (i + 1)) + '</span>' +
          promptBlock('ext-' + i, 'Extension ' + (i + 1) + ' prompt', VH.extensionPrompt(P, i, v),
            '<button type="button" class="btn btn--secondary" data-regen="' + i + '">' + icon('redo') + 'Regenerate</button>') + '</div>';
      }).join('') + '</div>' +
      '<button type="button" class="btn btn--secondary btn--block" id="openGrok2">' + icon('open') + 'Open Grok Imagine</button>' +
      '<button type="button" class="btn btn--primary btn--block" data-go="post">Plan the sound in post</button></div>';
  }

  function cueRow(c, i, base) {
    return '<div class="swipe cue" data-swipe="cue" data-id="' + c.id + '" data-scene="' + i + '"><button type="button" class="swipe__del" data-del-cue="' + c.id + '" data-scene="' + i + '">Delete</button>' +
      '<div class="swipe__body"><div class="cue__row" data-swipe-handle>' +
      '<div><input class="input cue__t" type="number" inputmode="decimal" step="0.1" min="0" data-cue-t="' + c.id + '" data-scene="' + i + '" value="' + c.t + '" aria-label="Seconds into scene ' + (i + 1) + '"><span class="cue__clock" data-cue-clock="' + c.id + '">' + VH.clock(base + (Number(c.t) || 0)) + '</span></div>' +
      '<input class="input" type="text" data-cue-text="' + c.id + '" data-scene="' + i + '" value="' + esc(c.cue) + '" placeholder="What we hear" aria-label="Sound cue"></div></div></div>';
  }

  function viewPost() {
    var plan = VH.extensionPlan(P), total = plan.length ? plan[plan.length - 1].cutEnd : 0;
    return head('Step 5 of 5', 'Sound cue sheet', 'For your editor only. These cues never go into a video prompt; add sound effects and music after the cut is locked.') +
      '<div class="count"><span class="fig">' + total + '</span><small>seconds in the final cut</small></div>' +
      '<div class="section"><div class="list">' + P.scenes.map(function (s, i) {
        var pl = plan[i];
        return '<div class="well well--solid" data-scene-well="' + i + '"><div class="well__head"><span class="well__num">' + (i + 1) + '</span><span class="well__meta">' + VH.clock(pl.cutStart) + '–' + VH.clock(pl.cutEnd) + ' · ' + esc(s.title || 'Scene ' + (i + 1)) + '</span></div>' +
          '<div class="cues">' + (s.sfx.length ? s.sfx.map(function (c) { return cueRow(c, i, pl.cutStart); }).join('') : '<p class="empty">No cues yet. Suggest some from the action, or add your own.</p>') + '</div>' +
          '<div class="row row--split"><button type="button" class="btn btn--secondary" data-suggest="' + i + '">' + icon('spark') + 'Suggest</button><button type="button" class="btn btn--secondary" data-add-cue="' + i + '">' + icon('plus') + 'Add cue</button></div></div>';
      }).join('') + '</div>' +
      '<button type="button" class="btn btn--primary btn--block" id="copySheet">' + icon('copy') + 'Copy cue sheet</button>' +
      '<button type="button" class="btn btn--secondary btn--block" id="exportAll2">' + icon('export') + 'Export everything</button></div>';
  }

  var VIEWS = { cast: viewCast, board: viewBoard, frames: viewFrames, base: viewBase, extend: viewExtend, post: viewPost };

  function render() {
    $$('.tab').forEach(function (t) { t.setAttribute('aria-selected', String(t.dataset.tab === ui.tab)); });
    $('#view').innerHTML = '<div class="view">' + VIEWS[ui.tab]() + '</div>';
    renderRuler();
    afterRender();
  }
  function go(tab) { ui.tab = tab; render(); window.scrollTo(0, 0); save(); }

  function grow(t) { if (!t || t.tagName !== 'TEXTAREA' || t.classList.contains('prompt__text')) return; t.style.height = 'auto'; t.style.height = (t.scrollHeight + 2) + 'px'; }
  function afterRender() {
    $$('#view textarea').forEach(grow);
    if (ui.tab === 'cast') { updateRefGuide(); initSortable(); }
    if (ui.tab === 'board') updateWarnings();
    $$('[data-swipe]').forEach(bindSwipe);
  }

  function updateRefGuide() { var g = $('#refGuide'); if (g) g.innerHTML = VH.refGuide(P).split('\n').map(function (l) { return '<li>' + esc(l) + '</li>'; }).join(''); }

  function updateWarnings() {
    var pairs = VH.similarActions(P), byIdx = {};
    pairs.forEach(function (x) { (byIdx[x.a] = byIdx[x.a] || []).push(x.b + 1); (byIdx[x.b] = byIdx[x.b] || []).push(x.a + 1); });
    $$('[data-warn]').forEach(function (w) {
      var i = Number(w.dataset.warn), list = byIdx[i];
      if (list) { w.hidden = false; w.textContent = 'This action looks like keyframe ' + list.join(' and ') + '. Give each frame a different action so the change hides drift.'; }
      else w.hidden = true;
    });
  }

  /* ---------- binding ---------- */
  function setPath(key, idx, val) {
    if (key.indexOf('scene.') === 0) { P.scenes[idx][key.slice(6)] = val; return; }
    if (key.indexOf('character.') === 0) { P.character[key.slice(10)] = val; return; }
    P[key] = val;
  }

  document.addEventListener('input', function (e) {
    var t = e.target;
    grow(t);
    if (t.dataset.bind) {
      setPath(t.dataset.bind, t.dataset.idx != null ? Number(t.dataset.idx) : null, t.value);
      if (t.dataset.bind === 'scene.action') updateWarnings();
      if (t.dataset.bind.indexOf('character') === 0) updateRefGuide();
      save(); return;
    }
    if (t.id === 'kf') {
      setCount(Number(t.value));
      var y = window.scrollY; render(); window.scrollTo(0, y);
      var k = $('#kf'); if (k) k.focus({ preventScroll: true });
      save(); return;
    }
    if (t.dataset.refDesc) { var r = findRef(t.dataset.refDesc); if (r) { r.desc = t.value; updateRefGuide(); save(); } return; }
    if (t.dataset.cueT || t.dataset.cueText) {
      var si = Number(t.dataset.scene), id = t.dataset.cueT || t.dataset.cueText;
      var c = P.scenes[si].sfx.filter(function (x) { return x.id === id; })[0];
      if (!c) return;
      if (t.dataset.cueT) {
        c.t = Math.max(0, Number(t.value) || 0);
        var clk = $('[data-cue-clock="' + id + '"]'); if (clk) clk.textContent = VH.clock(VH.extensionPlan(P)[si].cutStart + c.t);
      } else c.cue = t.value;
      save();
    }
  });

  document.addEventListener('focusin', function (e) {
    var w = e.target.closest && e.target.closest('[data-scene-well]');
    if (w && Number(w.dataset.sceneWell) !== ui.current) setCurrent(Number(w.dataset.sceneWell), false);
  });

  document.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.closest('.swipe') && b.closest('.swipe').dataset.justSwiped) return;
    var d = b.dataset;
    if (d.tab) { go(d.tab); return; }
    if (d.go) { go(d.go); return; }
    if (d.anchor != null) { setCurrent(Number(d.anchor), true); return; }
    if (d.copy) { var ta = document.getElementById(d.copy); if (ta) copyText(ta.value, d.copyLabel ? d.copyLabel.toLowerCase() : 'prompt'); return; }
    if (d.regen != null) {
      var i = Number(d.regen), s = P.scenes[i];
      P.variations[s.id] = (P.variations[s.id] || 0) + 1;
      $('#ext-' + i).value = VH.extensionPrompt(P, i, P.variations[s.id]);
      buzz(6); toast('New variation ' + (P.variations[s.id] + 1)); save(); return;
    }
    if (d.chip != null) {
      var si = Number(d.chip), inp = $('#f-scene-camera-' + si);
      var cur = inp.value.trim();
      inp.value = cur ? (cur.toLowerCase().indexOf(d.val.toLowerCase()) >= 0 ? cur : cur + ', ' + d.val.toLowerCase()) : d.val;
      P.scenes[si].camera = inp.value; buzz(4); save(); return;
    }
    var seg = b.closest('[data-seg]');
    if (seg) {
      var kind = seg.dataset.seg;
      $$('button', seg).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      if (kind === 'aspect') P.aspect = d.val;
      if (kind === 'ext') P.scenes[Number(seg.dataset.idx)].ext = Number(d.val);
      if (kind === 'mode') { P.mode = d.val; var y = window.scrollY; render(); window.scrollTo(0, y); }
      buzz(4); save(); return;
    }
    if (d.delScene) { deleteScene(d.delScene); return; }
    if (d.delCue) { deleteCue(Number(d.scene), d.delCue); return; }
    if (d.suggest != null) {
      var sc = P.scenes[Number(d.suggest)], have = {};
      sc.sfx.forEach(function (c) { have[c.cue.toLowerCase()] = 1; });
      var add = VH.suggestCues(sc, P).filter(function (c) { return !have[c.cue.toLowerCase()]; });
      add.forEach(function (c) { sc.sfx.push({ id: uid(), t: c.t, cue: c.cue }); });
      sc.sfx.sort(function (a, b2) { return a.t - b2.t; });
      rerenderKeep(); toast(add.length ? 'Added ' + add.length + ' suggested cue' + (add.length > 1 ? 's' : '') : 'No new suggestions for this action'); save(); return;
    }
    if (d.addCue != null) {
      var sc2 = P.scenes[Number(d.addCue)], last = sc2.sfx.length ? sc2.sfx[sc2.sfx.length - 1].t : 0;
      var c = { id: uid(), t: Math.round((last + 0.5) * 10) / 10, cue: '' }; sc2.sfx.push(c);
      rerenderKeep(); var inp2 = $('[data-cue-text="' + c.id + '"]'); if (inp2) inp2.focus(); save(); return;
    }
    if (d.refPick) { refAction(d.refPick); return; }
    if (d.lib) { libAction(d.lib, d.id); return; }
    if (d.delLib) { deleteLib(d.delLib); return; }
    switch (b.id) {
      case 'btnLibrary': openLibrary(); break;
      case 'btnExport': case 'exportAll2': openExport(); break;
      case 'addRef': if (P.refs.length < MAX_REFS) { P.refs.push({ id: uid(), image: '', desc: '' }); rerenderKeep(); save(); } break;
      case 'saveCast': saveCastPreset(); break;
      case 'addScene': if (P.scenes.length < MAX_KF) { setCount(P.scenes.length + 1); rerenderKeep(); save(); } break;
      case 'copyAllFrames': copyText(P.scenes.map(function (s, i) { return VH.keyframeImagePrompt(P, i); }).join('\n\n---\n\n'), 'all keyframe prompts'); break;
      case 'copyOpen': copyText($('#basePrompt').value, 'base clip prompt'); openGrok(); break;
      case 'openGrok': case 'openGrok2': openGrok(); break;
      case 'copySheet': copyText(VH.cueSheet(P), 'cue sheet'); break;
      case 'sheetClose': closeSheet(); break;
    }
  });

  function rerenderKeep() { var y = window.scrollY; render(); window.scrollTo(0, y); }

  function deleteScene(id) {
    if (P.scenes.length <= MIN_KF) { toast('Keep at least ' + MIN_KF + ' keyframes'); closeAllSwipes(); return; }
    var idx = -1; P.scenes.forEach(function (s, i) { if (s.id === id) idx = i; });
    if (idx < 0) return;
    var removed = P.scenes.splice(idx, 1)[0];
    if (ui.current >= P.scenes.length) ui.current = P.scenes.length - 1;
    buzz(12); rerenderKeep(); save();
    toast('Keyframe ' + (idx + 1) + ' deleted', 'Undo', function () { P.scenes.splice(idx, 0, removed); rerenderKeep(); save(); });
  }
  function deleteCue(si, id) {
    var list = P.scenes[si].sfx, idx = -1;
    list.forEach(function (c, i) { if (c.id === id) idx = i; });
    if (idx < 0) return;
    var removed = list.splice(idx, 1)[0];
    buzz(12); rerenderKeep(); save();
    toast('Cue deleted', 'Undo', function () { list.splice(idx, 0, removed); rerenderKeep(); save(); });
  }

  /* ---------- swipe left to reveal Delete (never an instant delete) ---------- */
  var openSwipe = null;
  function closeAllSwipes(except) {
    $$('.swipe.is-open').forEach(function (s) { if (s !== except) s.classList.remove('is-open'); });
    if (!except) openSwipe = null;
  }
  function bindSwipe(el) {
    if (el._swipeBound) return; el._swipeBound = true;
    var body = $('.swipe__body', el), sx = 0, sy = 0, dx = 0, mode = null, id = null, w = 96;
    body.addEventListener('pointerdown', function (e) {
      if (e.button && e.button !== 0) return;
      var tag = e.target.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'INPUT') return; /* fields keep their own horizontal drag */
      sx = e.clientX; sy = e.clientY; dx = 0; mode = null; id = e.pointerId;
      w = $('.swipe__del', el).offsetWidth || 96;
    });
    body.addEventListener('pointermove', function (e) {
      if (id !== e.pointerId) return;
      var mx = e.clientX - sx, my = e.clientY - sy;
      if (!mode) {
        if (Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(my) * 1.5) {
          mode = 'h'; el.classList.add('is-dragging'); closeAllSwipes(el);
          try { body.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
          if (document.activeElement && el.contains(document.activeElement)) document.activeElement.blur();
        } else if (Math.abs(my) > 10) { mode = 'v'; id = null; return; }
        else return;
      }
      if (mode === 'h') {
        var base = el.classList.contains('is-open') ? -w : 0;
        dx = Math.max(-w * 1.25, Math.min(0, base + mx));
        body.style.transform = 'translateX(' + dx + 'px)';
        e.preventDefault();
      }
    });
    function end(e) {
      if (id !== e.pointerId) return;
      id = null;
      if (mode === 'h') {
        el.classList.remove('is-dragging'); body.style.transform = '';
        var open = dx < -w * 0.4;
        el.classList.toggle('is-open', open); openSwipe = open ? el : null;
        el.dataset.justSwiped = '1'; setTimeout(function () { delete el.dataset.justSwiped; }, 50);
        if (open) buzz(6);
      }
      mode = null;
    }
    body.addEventListener('pointerup', end);
    body.addEventListener('pointercancel', end);
  }
  document.addEventListener('pointerdown', function (e) {
    if (openSwipe && !openSwipe.contains(e.target)) closeAllSwipes();
  }, true);

  /* ---------- references ---------- */
  function findRef(id) { return P.refs.filter(function (r) { return r.id === id; })[0]; }
  var sortable = null;
  function initSortable() {
    var grid = $('#refs');
    if (!grid || !window.Sortable) return;
    if (sortable) { try { sortable.destroy(); } catch (e) { /* stale */ } }
    sortable = window.Sortable.create(grid, {
      animation: 150, handle: '.ref__img', delay: 220, delayOnTouchOnly: true, touchStartThreshold: 6,
      ghostClass: 'sortable-ghost', chosenClass: 'sortable-chosen',
      onChoose: function () { buzz(10); },
      onEnd: function () {
        var order = $$('[data-ref]', grid).map(function (el) { return el.dataset.ref; });
        P.refs.sort(function (a, b) { return order.indexOf(a.id) - order.indexOf(b.id); });
        rerenderKeep(); save();
      }
    });
  }
  var pickingRef = null;
  function refAction(id) {
    var r = findRef(id); if (!r) return;
    if (!r.image) { pickingRef = id; $('#fileImg').click(); return; }
    var n = P.refs.indexOf(r) + 1;
    sheet('@image' + n,
      '<img src="' + r.image + '" alt="Reference ' + n + '" class="sheet__img">' +
      '<div class="row row--split"><button type="button" class="btn btn--secondary" data-lib="ref-replace" data-id="' + id + '">Replace image</button>' +
      '<button type="button" class="btn btn--secondary" data-lib="ref-clear" data-id="' + id + '">Remove image</button></div>' +
      (P.refs.length > 1 ? '<button type="button" class="btn btn--danger btn--block" data-lib="ref-slot" data-id="' + id + '">Delete this slot</button>' : ''));
  }
  $('#fileImg').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f || !pickingRef) return;
    var target = pickingRef; pickingRef = null;
    shrink(f, 1024).then(function (url) {
      var r = findRef(target); if (!r) return;
      r.image = url; rerenderKeep(); save(); toast('Image added');
    }).catch(function () { toast('That file could not be read as an image'); });
  });
  function shrink(file, max) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onerror = rej;
      fr.onload = function () {
        var img = new Image();
        img.onerror = rej;
        img.onload = function () {
          var s = Math.min(1, max / Math.max(img.width, img.height));
          var c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          res(c.toDataURL('image/jpeg', 0.86));
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }

  /* ---------- sheet (library, export) ---------- */
  function sheet(title, body) {
    var d = $('#sheet');
    $('#sheetBody').innerHTML = '<div class="sheet__head"><h2 id="sheetTitle">' + esc(title) + '</h2><button type="button" class="btn btn--ghost btn--icon" id="sheetClose" aria-label="Close">' + icon('close') + '</button></div>' + body;
    $$('[data-swipe]', d).forEach(bindSwipe);
    if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
  }
  function closeSheet() { var d = $('#sheet'); if (d.open) { if (d.close) d.close(); else d.removeAttribute('open'); } }
  $('#sheet').addEventListener('click', function (e) { if (e.target.id === 'sheet') closeSheet(); });

  function when(ts) {
    var d = new Date(ts);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ', ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  function libRow(item) {
    var meta = item.type === 'cast'
      ? (item.data.character.name || 'Unnamed') + ' · ' + VH.activeRefs(item.data).length + ' refs'
      : item.data.scenes.length + ' keyframes · ' + when(item.updatedAt);
    var act = item.type === 'cast' ? 'Apply' : 'Open';
    return '<div class="swipe" data-swipe="lib" data-id="' + item.id + '"><button type="button" class="swipe__del" data-del-lib="' + item.id + '">Delete</button>' +
      '<div class="swipe__body"><div class="lib__row" data-swipe-handle><div class="lib__info"><div class="lib__name">' + esc(item.name) + '</div><div class="lib__meta">' + esc(meta) + '</div></div>' +
      '<button type="button" class="btn btn--secondary" data-lib="' + (item.type === 'cast' ? 'apply' : 'open') + '" data-id="' + item.id + '">' + act + '</button></div></div></div>';
  }
  var libCache = [];
  function openLibrary() {
    DB.all().then(function (items) {
      libCache = items.sort(function (a, b) { return b.updatedAt - a.updatedAt; });
      var projects = libCache.filter(function (x) { return x.type === 'project'; });
      var casts = libCache.filter(function (x) { return x.type === 'cast'; });
      sheet('Library',
        '<div class="section"><p class="hint">Saved on this device only. Swipe a row left to delete it.</p>' +
        '<button type="button" class="btn btn--primary btn--block" data-lib="save">' + icon('library') + 'Save “' + esc(P.name) + '”</button>' +
        '<div class="row row--split"><button type="button" class="btn btn--secondary" data-lib="new">' + icon('plus') + 'New project</button><button type="button" class="btn btn--secondary" data-lib="sample">Load sample</button></div></div>' +
        '<div class="section"><h2>Projects</h2><div class="lib" id="libProjects">' + (projects.length ? projects.map(libRow).join('') : '<p class="empty">No saved projects yet.</p>') + '</div></div>' +
        '<div class="section"><h2>Cast presets</h2><div class="lib" id="libCasts">' + (casts.length ? casts.map(libRow).join('') : '<p class="empty">Save a cast from the Cast step to reuse a character.</p>') + '</div></div>' +
        '<div class="section"><h2>Backup</h2><p class="hint">A file you keep. Import it on another phone to bring everything across.</p>' +
        '<div class="row row--split"><button type="button" class="btn btn--secondary" data-lib="export-json">' + icon('export') + 'Export file</button><button type="button" class="btn btn--secondary" data-lib="import-json">Import file</button></div></div>');
    });
  }
  function saveProject() {
    var item = { id: 'p-' + P.id, type: 'project', name: P.name || 'Untitled clip', updatedAt: Date.now(), data: clone(P) };
    return DB.put(item).then(function () { toast('Saved to library'); });
  }
  function saveCastPreset() {
    var data = { character: clone(P.character), style: P.style, aspect: P.aspect, refs: clone(P.refs) };
    var name = (P.character.name || 'Cast') + ' · ' + (P.style || 'style').split(',')[0];
    DB.put({ id: 'c-' + uid(), type: 'cast', name: name, updatedAt: Date.now(), data: data }).then(function () { buzz(10); toast('Cast preset saved'); });
  }
  function libAction(kind, id) {
    var r;
    switch (kind) {
      case 'save': saveProject().then(openLibrary); break;
      case 'new': saveNow().then(function () { P = newProject(); ui.current = 0; closeSheet(); go('cast'); toast('New project'); }); break;
      case 'sample': P = sampleProject(); ui.current = 0; closeSheet(); go('board'); toast('Sample loaded'); break;
      case 'open':
        var it = libCache.filter(function (x) { return x.id === id; })[0];
        if (it) { P = normalize(clone(it.data)); ui.current = 0; closeSheet(); go('board'); toast('Opened ' + it.name); }
        break;
      case 'apply':
        var c = libCache.filter(function (x) { return x.id === id; })[0];
        if (c) {
          P.character = clone(c.data.character); P.style = c.data.style; P.aspect = c.data.aspect;
          P.refs = normalize({ refs: c.data.refs }).refs; closeSheet(); go('cast'); toast('Cast applied');
        }
        break;
      case 'export-json': exportJson(); break;
      case 'import-json': $('#fileJson').click(); break;
      case 'ref-replace': closeSheet(); pickingRef = id; $('#fileImg').click(); break;
      case 'ref-clear': r = findRef(id); if (r) { r.image = ''; } closeSheet(); rerenderKeep(); save(); break;
      case 'ref-slot': P.refs = P.refs.filter(function (x) { return x.id !== id; }); closeSheet(); rerenderKeep(); save(); toast('Slot deleted'); break;
      case 'copy-md': copyText(VH.markdown(P, { version: VERSION, channel: CHANNEL }), 'everything as Markdown'); break;
      case 'download-md': download(slug(P.name) + '-videohub.md', VH.markdown(P, { version: VERSION, channel: CHANNEL }), 'text/markdown'); break;
    }
  }
  function deleteLib(id) {
    var item = libCache.filter(function (x) { return x.id === id; })[0];
    if (!item) return;
    DB.del(id).then(function () {
      buzz(12); openLibrary();
      toast('Deleted ' + item.name, 'Undo', function () { DB.put(item).then(openLibrary); });
    });
  }
  function slug(s) { return (String(s || 'videohub').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'videohub'); }
  function download(name, text, type) {
    var blob = new Blob([text], { type: type }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }
  function exportJson() {
    DB.all().then(function (items) {
      var payload = { app: 'VideoHub', version: VERSION, exportedAt: new Date().toISOString(), current: P, library: items };
      download('videohub-library-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(payload), 'application/json');
      toast('Library file saved');
    });
  }
  $('#fileJson').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    f.text().then(function (txt) {
      var data = JSON.parse(txt);
      if (!data || data.app !== 'VideoHub') throw new Error('not ours');
      var items = (data.library || []).filter(function (x) { return x && x.id && (x.type === 'project' || x.type === 'cast') && x.data; });
      if (data.current) items.push({ id: 'p-' + (data.current.id || uid()), type: 'project', name: data.current.name || 'Imported clip', updatedAt: Date.now(), data: data.current });
      return Promise.all(items.map(function (x) { return DB.put(x); })).then(function () { toast('Imported ' + items.length + ' item' + (items.length === 1 ? '' : 's')); openLibrary(); });
    }).catch(function () { toast('That file is not a VideoHub backup'); });
  });

  function openExport() {
    var md = VH.markdown(P, { version: VERSION, channel: CHANNEL });
    sheet('Export',
      '<p class="hint">The storyboard, every prompt and the cue sheet as one Markdown document.</p>' +
      '<button type="button" class="btn btn--primary btn--block" data-lib="copy-md">' + icon('copy') + 'Copy everything</button>' +
      '<button type="button" class="btn btn--secondary btn--block" data-lib="download-md">' + icon('export') + 'Download .md file</button>' +
      '<textarea class="prompt__text prompt__text--tall" readonly aria-label="Export preview" id="mdPreview">' + esc(md) + '</textarea>');
  }

  /* ---------- context menu: only on fields ---------- */
  document.addEventListener('contextmenu', function (e) {
    var t = e.target.tagName;
    if (t !== 'INPUT' && t !== 'TEXTAREA') e.preventDefault();
  });

  /* ---------- service worker + update notice ---------- */
  function showUpdate(reg) {
    var slot = $('#updateSlot');
    slot.innerHTML = '<div class="update" role="status"><span>A new version of VideoHub is ready.</span><button type="button" class="btn btn--secondary" id="doUpdate">Reload</button></div>';
    $('#doUpdate').addEventListener('click', function () {
      saveNow().then(function () { if (reg.waiting) reg.waiting.postMessage('skipWaiting'); else location.reload(); });
    });
  }
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    var reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (!reloading) { reloading = true; location.reload(); } });
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg);
        reg.addEventListener('updatefound', function () {
          var nw = reg.installing;
          nw && nw.addEventListener('statechange', function () { if (nw.state === 'installed' && navigator.serviceWorker.controller) showUpdate(reg); });
        });
        document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') reg.update().catch(function () {}); });
      }).catch(function () { /* offline-first is a bonus, the app still runs */ });
    });
  }

  /* ---------- boot ---------- */
  $('#ver').textContent = VERSION + ' · ' + CHANNEL;
  $('#footVer').textContent = 'VideoHub ' + VERSION + ', ' + CHANNEL + ' channel';
  window.addEventListener('pagehide', function () { DB.set('current', P); DB.set('ui', ui); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') { DB.set('current', P); DB.set('ui', ui); } });

  Promise.all([DB.get('current'), DB.get('ui')]).then(function (res) {
    P = res[0] ? normalize(res[0]) : sampleProject();
    if (res[1] && VIEWS[res[1].tab]) { ui.tab = res[1].tab; ui.current = Math.min(res[1].current || 0, P.scenes.length - 1); }
    render();
  }).catch(function () { P = sampleProject(); render(); });

  window.VideoHub = { version: VERSION, channel: CHANNEL, get project() { return P; }, saveNow: saveNow };
})();
