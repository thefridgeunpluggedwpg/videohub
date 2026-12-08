/* VideoHub 3 prompt engine. Pure functions, no DOM. Hammer and Pixel Studios.
   Runs in the browser (window.VH) and in Node (module.exports) so the test can call the real code. */
(function (root) {
  'use strict';

  var BASE_SECONDS = 10;

  var AUDIO_RULE =
    'AUDIO: none. Silent video: no music, no sound effects, no ambient sound, no dialogue, no voice-over.\n' +
    'ON-SCREEN TEXT: none. No captions, subtitles, titles, logos or watermarks.';

  var IMAGE_TEXT_RULE = 'No text, captions, logos or watermarks in the image.';

  var VARIATIONS = [
    'same beat, slightly different camera angle',
    'same beat, tighter framing',
    'same beat, different motion timing',
    'same beat, wider framing',
    'same beat, slower and more deliberate',
    'same beat, snappier and more energetic'
  ];

  function clean(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function sentence(s) { s = clean(s); if (!s) return ''; return /[.!?]$/.test(s) ? s : s + '.'; }
  function fmt(t) { return (Math.round(t * 10) / 10).toFixed(1); }

  function anchorTimes(n) {
    n = Math.max(1, n | 0);
    var hold = BASE_SECONDS / n, out = [];
    for (var i = 0; i < n; i++) out.push({ start: i * hold, end: (i + 1) * hold });
    return out;
  }

  function activeRefs(p) {
    return (p.refs || []).filter(function (r) { return r && (r.image || clean(r.desc)); });
  }

  function refTokens(k) {
    var a = [];
    for (var i = 1; i <= k; i++) a.push('@image' + i);
    return a;
  }

  function masterLock(p) {
    var k = activeRefs(p).length;
    if (!k) {
      return 'MASTER CONSISTENCY LOCK: the same character in every frame, exactly as described below. ' +
        'Identical face, hair, outfit, proportions, lighting, environment and style. No morphing, no drift.';
    }
    var list = k === 1 ? '@image1' : '@image1–@image' + k;
    return 'MASTER CONSISTENCY LOCK: 100% fidelity to ' + list + '. ' +
      'Identical face, hair, outfit, proportions, lighting, environment and style in every frame. No morphing, no drift.';
  }

  function refGuide(p) {
    var refs = activeRefs(p);
    if (!refs.length) return 'No reference images uploaded — using text character descriptions only.';
    return refs.map(function (r, i) {
      return '@image' + (i + 1) + ': ' + (clean(r.desc) || 'Reference ' + (i + 1)) + (r.image ? ' (uploaded)' : '');
    }).join('\n');
  }

  function characterLine(p) {
    var c = p.character || {};
    var parts = [];
    var name = clean(c.name);
    var k = activeRefs(p).length;
    if (name || k) parts.push((name || 'The character') + (k ? ' (' + refTokens(k).join(', ') + ')' : '') + '.');
    if (clean(c.look)) parts.push(sentence(c.look));
    if (clean(c.outfit)) parts.push('Outfit: ' + sentence(c.outfit));
    return parts.length ? 'CHARACTER: ' + parts.join(' ') : '';
  }

  function header(p) {
    var lines = [masterLock(p), '', 'REFERENCES', refGuide(p)];
    var ch = characterLine(p);
    if (ch) lines.push(ch);
    var style = clean(p.style) || 'Cinematic realistic, high detail';
    lines.push('STYLE: ' + style + (clean(p.aspect) ? ', ' + clean(p.aspect) : ''));
    if (clean(p.brief)) lines.push('STORY: ' + sentence(p.brief));
    if (clean(p.continuity)) lines.push('CONTINUITY: ' + sentence(p.continuity));
    return lines.join('\n');
  }

  function sceneTitle(s, i) { return clean(s.title) || 'Scene ' + (i + 1); }
  function sceneAction(s) { return clean(s.action) || '[describe a distinct action for this keyframe]'; }
  function settingOf(p, s) {
    return [clean(s.setting), clean(p.continuity)].filter(Boolean).join('; ');
  }

  function keyframeImagePrompt(p, i) {
    var s = p.scenes[i], n = p.scenes.length, t = anchorTimes(n)[i];
    var style = clean(p.style) || 'cinematic realistic';
    var lines = [
      'Keyframe image ' + (i + 1) + ' of ' + n + ' (the ' + fmt(t.start) + 's anchor) for a ' + style + ' video' +
        (clean(p.aspect) ? ', ' + clean(p.aspect) : '') + '.',
      header(p),
      '',
      'SCENE: ' + sceneTitle(s, i),
      'ACTION, frozen mid-motion: ' + sentence(sceneAction(s))
    ];
    if (clean(s.camera)) lines.push('CAMERA: ' + sentence(s.camera));
    var set = settingOf(p, s);
    if (set) lines.push('SETTING: ' + sentence(set));
    lines.push('Same lighting, time of day, weather and wardrobe as every other keyframe in this set. Single sharp still frame.');
    lines.push(IMAGE_TEXT_RULE);
    return lines.join('\n');
  }

  function basePrompt(p) {
    var n = p.scenes.length, times = anchorTimes(n), hold = BASE_SECONDS / n;
    var lines = [header(p), ''];
    lines.push('SILENT ' + BASE_SECONDS + '-SECOND BASE CLIP: ' + n + ' distinct held keyframes, one every ' +
      fmt(hold) + 's, joined by INSTANTANEOUS HARD CUTS only. Zero transition time, zero fades, zero dissolves, ' +
      'zero crossfades, zero easing, zero blending between frames.');
    lines.push('Each segment is a near-still hold (subtle breathing only, no limb or camera movement during the hold). ' +
      'Every keyframe shows the character doing a DIFFERENT action.');
    lines.push('');
    p.scenes.forEach(function (s, i) {
      var t = times[i];
      var row = fmt(t.start) + 's–' + fmt(t.end) + 's: Hard cut → Keyframe ' + (i + 1) + ' (' + sceneTitle(s, i) + '): ' +
        sentence(sceneAction(s)) + ' Held pose.';
      if (clean(s.camera)) row += ' Camera: ' + sentence(s.camera);
      if (clean(s.setting)) row += ' Setting: ' + sentence(s.setting);
      lines.push(row);
    });
    lines.push('');
    lines.push('Same lighting, time of day, weather and wardrobe in every keyframe. Zero camera movement between holds. ' +
      'Built for Extend from Frame on each hold.');
    lines.push('');
    lines.push(AUDIO_RULE);
    return lines.join('\n');
  }

  /* Where each extension starts. branch: every extension grows from its anchor in the base clip.
     sequential: extension 1 grows from 0s; each next one grows from the end of the previous accepted extension. */
  function extensionPlan(p) {
    var n = p.scenes.length, times = anchorTimes(n), cum = 0;
    return p.scenes.map(function (s, i) {
      var len = Number(s.ext) || 6;
      var item = { index: i, length: len, cutStart: cum, cutEnd: cum + len, anchor: times[i].start };
      if (p.mode === 'sequential') {
        item.source = i === 0 ? 'Base clip, frame 1' : 'End of extension ' + i;
        item.startLabel = i === 0 ? 'Extend from 0.0s of the base clip' : 'Extend from the last frame of extension ' + i;
      } else {
        item.source = 'Base clip, frame ' + (i + 1);
        item.startLabel = 'Extend from ' + fmt(times[i].start) + 's of the base clip';
      }
      cum += len;
      return item;
    });
  }

  function extensionPrompt(p, i, variation) {
    var s = p.scenes[i], n = p.scenes.length, plan = extensionPlan(p)[i];
    var next = i + 1 < n ? p.scenes[i + 1] : null;
    var lines = [header(p), ''];
    if (p.mode === 'sequential' && i > 0) {
      var prev = p.scenes[i - 1];
      lines.push('EXTEND FROM THE END OF EXTENSION ' + i + ' (its last frame, about ' + fmt(plan.cutStart) + 's into the cut): ' +
        'start from the final hold of ' + sceneTitle(prev, i - 1) + ' and move straight into ' + sceneTitle(s, i) + '.');
    } else {
      lines.push('EXTEND FROM FRAME ' + (i + 1) + ' (at ' + fmt(plan.anchor) + 's): continue exactly from the held pose at ' +
        fmt(plan.anchor) + 's — ' + sceneTitle(s, i) + '.');
    }
    lines.push('BEAT (about ' + plan.length + 's of continuous real-time motion): ' + sentence(sceneAction(s)));
    if (clean(s.camera)) lines.push('CAMERA: ' + sentence(s.camera));
    var set = settingOf(p, s);
    if (set) lines.push('SETTING: ' + sentence(set));
    if (next) {
      lines.push('HANDOFF: end on a clean, steady hold that sets up Keyframe ' + (i + 2) + ' (' + sceneTitle(next, i + 1) + '): ' +
        sentence(sceneAction(next)));
    } else {
      lines.push('HANDOFF: end on a clean, steady final hold.');
    }
    lines.push('Same lighting, style, wardrobe and character as the base clip. Seamless continuation, no cut at the start.');
    if (variation && variation > 0) {
      lines.push('VARIATION ' + (variation + 1) + ': ' + VARIATIONS[(variation - 1) % VARIATIONS.length] + '.');
    }
    lines.push('');
    lines.push(AUDIO_RULE);
    return lines.join('\n');
  }

  /* ---------- action similarity (each keyframe needs a different action) ---------- */
  var STOP = ('a an the and or but of to in on at by for with from into onto off over under up down out his her their its ' +
    'he she they him them it is are was be as this that then like while just very new old one two three quick quickly ' +
    'slowly front back side').split(' ');

  function stem(w) {
    if (w.length > 5 && /ing$/.test(w)) return w.slice(0, -3);
    if (w.length > 4 && /ed$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && /es$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && /s$/.test(w)) return w.slice(0, -1);
    return w;
  }

  function tokens(text, nameWords) {
    return clean(text).toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/)
      .filter(function (w) { return w && w.length > 1 && STOP.indexOf(w) < 0 && nameWords.indexOf(w) < 0; })
      .map(stem);
  }

  function jaccard(a, b) {
    if (!a.length || !b.length) return 0;
    var A = {}, inter = 0, union = {};
    a.forEach(function (w) { A[w] = 1; union[w] = 1; });
    var seen = {};
    b.forEach(function (w) { if (A[w] && !seen[w]) { inter++; seen[w] = 1; } union[w] = 1; });
    return inter / Object.keys(union).length;
  }

  function similarActions(p) {
    var nameWords = clean((p.character || {}).name).toLowerCase().split(/\s+/).filter(Boolean);
    var toks = p.scenes.map(function (s) { return tokens(s.action, nameWords); });
    var out = [];
    for (var i = 0; i < toks.length; i++) {
      for (var j = i + 1; j < toks.length; j++) {
        if (!toks[i].length || !toks[j].length) continue;
        var score = jaccard(toks[i], toks[j]);
        var sameLead = toks[i][0] === toks[j][0];
        if (score >= 0.5 || (sameLead && score >= 0.25) || clean(p.scenes[i].action).toLowerCase() === clean(p.scenes[j].action).toLowerCase()) {
          out.push({ a: i, b: j, score: Math.round(score * 100) / 100 });
        }
      }
    }
    return out;
  }

  /* ---------- post-production sound cue suggestions (never used in video prompts) ---------- */
  var SFX_RULES = [
    [/\bsaw|cut/, 'Circular saw spin-up and cut whine', 0.4],
    [/nail(er)?|nail gun|fires?/, 'Nail gun thwacks, quick shots', 0.6],
    [/hammer/, 'Hammer strikes on wood', 0.5],
    [/drill|screw/, 'Drill whir', 0.5],
    [/rip|tear|pull|pry/, 'Wood crack and splinter', 0.5],
    [/snow|slush/, 'Boots crunching snow', 0.1],
    [/walk|step|stride|stroll/, 'Footsteps', 0.1],
    [/spin|draw|holster|flip/, 'Fast whoosh and holster slap', 0.3],
    [/blow|smoke|breath/, 'Short breath whoosh', 0.5],
    [/hat|tip|nod/, 'Cloth rustle', 0.8],
    [/slap|press|set|place/, 'Wood knock', 0.4],
    [/door/, 'Door creak', 0.3],
    [/truck|car|van/, 'Truck door thunk', 0.2],
    [/wind|winter|cold|storm|blizzard/, 'Low winter wind bed (whole scene)', 0]
  ];

  function suggestCues(scene, project) {
    var text = (clean(scene.action) + ' ' + clean(scene.setting) + ' ' + clean(scene.title) + ' ' +
      clean(project && project.continuity)).toLowerCase();
    var len = Number(scene.ext) || 6, out = [], used = {};
    SFX_RULES.forEach(function (r) {
      if (r[0].test(text) && !used[r[1]]) {
        used[r[1]] = 1;
        out.push({ t: Math.round(r[2] * len * 10) / 10, cue: r[1] });
      }
    });
    return out.sort(function (a, b) { return a.t - b.t; });
  }

  function clock(t) {
    var m = Math.floor(t / 60), s = t - m * 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }

  function cueSheet(p) {
    var plan = extensionPlan(p), lines = [];
    p.scenes.forEach(function (s, i) {
      var pl = plan[i];
      lines.push('Scene ' + (i + 1) + ' · ' + sceneTitle(s, i) + ' · ' + clock(pl.cutStart) + '–' + clock(pl.cutEnd));
      var cues = (s.sfx || []).filter(function (c) { return clean(c.cue); })
        .slice().sort(function (a, b) { return (Number(a.t) || 0) - (Number(b.t) || 0); });
      if (!cues.length) lines.push('  (no cues yet)');
      cues.forEach(function (c) {
        lines.push('  ' + clock(pl.cutStart + (Number(c.t) || 0)) + '  ' + clean(c.cue));
      });
    });
    return lines.join('\n');
  }

  function markdown(p, meta) {
    meta = meta || {};
    var n = p.scenes.length, times = anchorTimes(n), plan = extensionPlan(p);
    var md = [];
    md.push('# ' + (clean(p.name) || 'Untitled clip'));
    md.push('');
    md.push('VideoHub ' + (meta.version || '') + ' · ' + (meta.channel || '') + ' · Hammer and Pixel Studios');
    md.push('');
    md.push('Method: text storyboard → keyframe images → silent ' + BASE_SECONDS + 's base clip (a keyframe every ' +
      fmt(BASE_SECONDS / n) + 's) → extensions ' + (p.mode === 'sequential' ? 'chained from the end of each accepted extension' : 'branched from each anchor') +
      ' → sound and music in post.');
    md.push('');
    md.push('## Cast and look');
    md.push('');
    md.push('```');
    md.push(header(p));
    md.push('```');
    md.push('');
    md.push('## 1. Storyboard');
    md.push('');
    p.scenes.forEach(function (s, i) {
      md.push('### Keyframe ' + (i + 1) + ' · ' + fmt(times[i].start) + 's · ' + sceneTitle(s, i));
      md.push('');
      md.push('- Action: ' + sceneAction(s));
      if (clean(s.camera)) md.push('- Camera: ' + clean(s.camera));
      if (clean(s.setting)) md.push('- Setting: ' + clean(s.setting));
      md.push('- Extension: ' + plan[i].length + 's (' + plan[i].startLabel + ')');
      md.push('');
    });
    md.push('## 2. Keyframe image prompts');
    md.push('');
    p.scenes.forEach(function (s, i) {
      md.push('### Keyframe ' + (i + 1));
      md.push('');
      md.push('```');
      md.push(keyframeImagePrompt(p, i));
      md.push('```');
      md.push('');
    });
    md.push('## 3. Silent base clip prompt');
    md.push('');
    md.push('```');
    md.push(basePrompt(p));
    md.push('```');
    md.push('');
    md.push('## 4. Extension prompts (' + (p.mode === 'sequential' ? 'sequential extends' : 'branch from anchors') + ')');
    md.push('');
    p.scenes.forEach(function (s, i) {
      md.push('### Extension ' + (i + 1) + ' · ' + plan[i].startLabel);
      md.push('');
      md.push('```');
      md.push(extensionPrompt(p, i, (p.variations || {})[s.id] || 0));
      md.push('```');
      md.push('');
    });
    md.push('## Sound cue sheet (post only, never in the video prompts)');
    md.push('');
    md.push('```');
    md.push(cueSheet(p));
    md.push('```');
    md.push('');
    return md.join('\n');
  }

  var api = {
    BASE_SECONDS: BASE_SECONDS, AUDIO_RULE: AUDIO_RULE, IMAGE_TEXT_RULE: IMAGE_TEXT_RULE,
    fmt: fmt, clock: clock, anchorTimes: anchorTimes, activeRefs: activeRefs, masterLock: masterLock, refGuide: refGuide,
    characterLine: characterLine, keyframeImagePrompt: keyframeImagePrompt, basePrompt: basePrompt,
    extensionPlan: extensionPlan, extensionPrompt: extensionPrompt, similarActions: similarActions,
    suggestCues: suggestCues, cueSheet: cueSheet, markdown: markdown
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.VH = api;
})(typeof window !== 'undefined' ? window : globalThis);
