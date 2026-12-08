/* VideoHub 3 sample project: the Carpenter Johnny Wild West fence clip. */
(function (root) {
  'use strict';
  function sample() {
    var scenes = [
      { title: 'The walk-in', action: 'Johnny walks into the yard and stops, squinting at the leaning fence like a gunslinger',
        camera: 'Wide, low angle, crooked fence in the foreground', setting: 'Leaning board in the foreground', ext: 6,
        sfx: [{ t: 0, cue: 'Low winter wind bed (whole scene)' }, { t: 0.3, cue: 'Boots crunching snow, slow steps' }, { t: 4.8, cue: 'Spur jingle as he stops' }] },
      { title: 'The rip', action: 'He grabs the rotten board with both gloved hands and tears it off the post',
        camera: 'Medium shot, slight push-in', setting: 'Snow and splinters fly off the post', ext: 6,
        sfx: [{ t: 1.2, cue: 'Glove creak on wood' }, { t: 2.6, cue: 'Wood crack and splinter' }, { t: 3.0, cue: 'Snow puff off the post' }] },
      { title: 'The cut', action: 'He runs a circular saw through a fresh cedar board on the sawhorse',
        camera: 'Side angle on the sawhorse', setting: 'Sawdust mixes with falling snow', ext: 6,
        sfx: [{ t: 0.4, cue: 'Circular saw spin-up' }, { t: 1.0, cue: 'Saw cut whine through cedar' }, { t: 4.6, cue: 'Offcut drops into snow' }] },
      { title: 'The draw', action: 'He spins the nailer off his hip, slaps the new board onto the post and fires three quick nails',
        camera: 'Close, dynamic angle on the post', setting: 'New cedar board pressed to the post', ext: 6,
        sfx: [{ t: 0.5, cue: 'Fast whoosh and holster slap' }, { t: 1.6, cue: 'Wood knock as the board lands' }, { t: 2.4, cue: 'Nail gun thwacks ×3' }] },
      { title: 'The payoff', action: 'He blows across the nailer nose like smoke off a barrel and tips his hat',
        camera: 'Hero angle, low, straight new fence behind him', setting: 'Finished straight fence in the last light', ext: 6,
        sfx: [{ t: 1.0, cue: 'Short breath whoosh' }, { t: 3.2, cue: 'Cloth rustle on the hat tip' }] }
    ];
    return {
      name: 'Wild West fence (sample)',
      character: {
        name: 'Carpenter Johnny',
        look: 'Weathered Winnipeg carpenter with a short beard and a calm, deadpan face',
        outfit: 'red cap, dark wraparound shades, canvas work jacket, leather tool belt with a nailer on the hip, work gloves, boots'
      },
      style: 'Cinematic realistic, Western standoff mood, low sun on snow, light film grain, high detail',
      aspect: '9:16 vertical',
      brief: 'Manitoba Wild West showdown: at dusk in -25 cold, Carpenter Johnny faces down a crooked backyard fence and fixes it like a gunslinger',
      continuity: 'Snowy Winnipeg backyard at dusk, light snowfall, one leaning cedar fence section, a sawhorse beside it, low sun from the left',
      refs: [
        { image: '', desc: 'Johnny, face and cap, front view' },
        { image: '', desc: 'Johnny, full outfit and tool belt' }
      ],
      mode: 'branch',
      scenes: scenes
    };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = sample;
  root.VHSample = sample;
})(typeof window !== 'undefined' ? window : globalThis);
