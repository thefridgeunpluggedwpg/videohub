/* Must-not-break check: prompt generation is correct. Run: node test/prompts.test.js
   Calls the real prompts.js. Plant a bug with VH_PLANT=<name> to prove a check can fail. */
'use strict';
const assert = require('assert');
const VH = require('../prompts.js');
const sample = require('../sample.js');

let p = sample();
p.scenes.forEach((s, i) => { s.id = 's' + i; });
p.variations = {};

const plant = process.env.VH_PLANT || '';
if (plant === 'audio') VH.AUDIO_RULE_BACKUP = VH.AUDIO_RULE, p = Object.assign(p, {}), VH.basePrompt = ((orig) => (x) => orig(x).replace(/no music, /, ''))(VH.basePrompt);
if (plant === 'times') VH.anchorTimes = () => [0, 1, 2, 3, 4].map((s) => ({ start: s, end: s + 1 }));
if (plant === 'sfx') VH.extensionPrompt = ((orig) => (x, i, v) => orig(x, i, v) + '\nSFX: saw whine')(VH.extensionPrompt);
if (plant === 'similar') VH.similarActions = () => [];

let n = 0;
function check(name, fn) { fn(); n++; console.log('ok', n, name); }

const NO_AUDIO = [/no music/i, /no sound effects/i, /no dialogue/i, /no captions/i];

check('anchors land every 2 s for 5 keyframes', () => {
  assert.deepStrictEqual(VH.anchorTimes(5).map((t) => VH.fmt(t.start)), ['0.0', '2.0', '4.0', '6.0', '8.0']);
  assert.deepStrictEqual(VH.anchorTimes(4).map((t) => VH.fmt(t.start)), ['0.0', '2.5', '5.0', '7.5']);
  assert.strictEqual(VH.anchorTimes(8).length, 8);
});

check('base clip: master lock, every keyframe in order, hard cuts, silent', () => {
  const b = VH.basePrompt(p);
  assert.match(b, /^MASTER CONSISTENCY LOCK: 100% fidelity to @image1–@image2\./);
  assert.match(b, /SILENT 10-SECOND BASE CLIP: 5 distinct held keyframes, one every 2\.0s/);
  assert.match(b, /zero fades/);
  ['0.0s–2.0s', '2.0s–4.0s', '4.0s–6.0s', '6.0s–8.0s', '8.0s–10.0s'].forEach((t, i) => {
    assert.ok(b.includes(t + ': Hard cut → Keyframe ' + (i + 1)), 'missing ' + t);
  });
  let last = -1;
  p.scenes.forEach((s) => { const at = b.indexOf(s.action); assert.ok(at > last, 'order'); last = at; });
  NO_AUDIO.forEach((r) => assert.match(b, r));
});

check('extension prompts: anchor timestamp, beat, handoff to next, silent, no SFX leak', () => {
  p.mode = 'branch';
  const times = ['0.0', '2.0', '4.0', '6.0', '8.0'];
  p.scenes.forEach((s, i) => {
    const e = VH.extensionPrompt(p, i, 0);
    assert.ok(e.includes('EXTEND FROM FRAME ' + (i + 1) + ' (at ' + times[i] + 's)'), 'ts ' + i);
    assert.ok(e.includes('BEAT (about 6s'), 'beat ' + i);
    assert.ok(e.includes(s.action), 'action ' + i);
    if (i < 4) assert.ok(e.includes('sets up Keyframe ' + (i + 2) + ' (' + p.scenes[i + 1].title + ')'), 'handoff ' + i);
    else assert.ok(e.includes('final hold'));
    NO_AUDIO.forEach((r) => assert.match(e, r));
    (s.sfx || []).forEach((c) => assert.ok(!e.includes(c.cue), 'SFX cue leaked into extension ' + i));
    assert.ok(!/SFX/i.test(e), 'SFX label leaked');
  });
});

check('sequential mode chains from the end of the previous extension', () => {
  p.mode = 'sequential';
  assert.ok(VH.extensionPrompt(p, 0).includes('EXTEND FROM FRAME 1 (at 0.0s)'));
  const e2 = VH.extensionPrompt(p, 2);
  assert.ok(e2.includes('EXTEND FROM THE END OF EXTENSION 2 (its last frame, about 12.0s into the cut)'));
  assert.ok(e2.includes('final hold of The rip'));
  p.mode = 'branch';
});

check('keyframe image prompts: lock, frozen action, no text', () => {
  p.scenes.forEach((s, i) => {
    const k = VH.keyframeImagePrompt(p, i);
    assert.ok(k.startsWith('Keyframe image ' + (i + 1) + ' of 5'));
    assert.ok(k.includes('MASTER CONSISTENCY LOCK'));
    assert.ok(k.includes('ACTION, frozen mid-motion: ' + s.action));
    assert.match(k, /No text, captions, logos or watermarks/);
  });
});

check('regenerate adds a variation line without dropping the silence rule', () => {
  const a = VH.extensionPrompt(p, 1, 0), b = VH.extensionPrompt(p, 1, 1), c = VH.extensionPrompt(p, 1, 2);
  assert.ok(!/VARIATION/.test(a));
  assert.match(b, /VARIATION 2: /);
  assert.match(c, /VARIATION 3: /);
  assert.notStrictEqual(b, c);
  NO_AUDIO.forEach((r) => assert.match(c, r));
});

check('no references falls back to text-only lock', () => {
  const q = JSON.parse(JSON.stringify(p)); q.refs = [];
  assert.match(VH.basePrompt(q), /the same character in every frame/);
  assert.match(VH.basePrompt(q), /No reference images uploaded/);
});

check('similar-action warning fires on look-alike frames and not on the sample', () => {
  assert.deepStrictEqual(VH.similarActions(p), []);
  const q = JSON.parse(JSON.stringify(p));
  q.scenes[3].action = 'Johnny walks into the yard and squints at the fence';
  const w = VH.similarActions(q);
  assert.ok(w.some((x) => x.a === 0 && x.b === 3), JSON.stringify(w));
});

check('cue sheet times run on the final-cut clock and the markdown keeps cues out of prompt blocks', () => {
  const sheet = VH.cueSheet(p);
  assert.ok(sheet.includes('Scene 2 · The rip · 00:06.0–00:12.0'));
  assert.ok(sheet.includes('00:08.6  Wood crack and splinter'));
  const md = VH.markdown(p, { version: '3.0.0', channel: 'live' });
  const blocks = md.split('## Sound cue sheet')[0];
  p.scenes.forEach((s) => (s.sfx || []).forEach((c) => assert.ok(!blocks.includes(c.cue), 'cue in prompts: ' + c.cue)));
  assert.ok(!/deadly decks/i.test(md));
});

console.log('PASS', n, 'checks');
