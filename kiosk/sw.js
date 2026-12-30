// Only the kiosk shell and approved static audio live here. Bump RELEASE on every
// new build, even for a one-file edit, to give the replacement its own cache.
'use strict';
const RELEASE = 'ducko-20261230-014543425757';
importScripts('./faculty-audio.js');
const BASE = new URL('./', self.location.href).href;
const PREFIX = 'ducko-kiosk:' + BASE + ':';
const CACHE = PREFIX + RELEASE;
const shell = [
  'lab.png','campus.jpg','cmf.png','audio/welcome-zh.mp3','audio/welcome-en.mp3',
  'faculty.html', 'faculty-data.json', 'faculty-audio.js', 'index.html', 'app.css', 'app.js', 'ducko.png', 'welcome.png', 'dialogue-data.js',
  'dialogue-engine.js', 'captions.js', 'browser-asr.js', 'listen.js',
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'studio.js','studio.css','guide.js','voice.css','samples.js','gap-log.js','web-help.js',
  'live-audio.js','live-bridge.js',
  'vendor/vosk-browser/dist/vosk.js','models-browser/manifest.json?delivery=browser-v2',
  'audio/check/question.wav','audio/check/followup.wav'
];
for(const file of ['calm','warm','happy','english','english-calm','english-happy']){
  shell.push('audio/'+file+'.mp3');
}
const ids = [
  'abilities',
  'cmf_abs_vs_tpu',
  'cmf_additive_materials',
  'cmf_anodizing_vs_plating',
  'cmf_definition',
  'cmf_delta_e',
  'cmf_fabrication_methods',
  'cmf_feeding_product_example',
  'cmf_glass_vs_carbon_nylon',
  'cmf_lighting_metamerism',
  'cmf_material_categories',
  'cmf_matte_vs_gloss',
  'cmf_physical_sample_comparison',
  'cmf_print_layer_lines',
  'cmf_screen_vs_sample',
  'cmf_subtractive_materials',
  'cmf_wall_intro',
  'cmf_wall_narration',
  'cmf_wall_structure',
  'cmf_why_matters',
  'equipment',
  'fab_overview',
  'fabrication_tech',
  'farewell',
  'lab_team',
  'location',
  'overview',
  'research',
  'tour_start',
  'unknown',
  'visit_rules'
];
for(const id of Object.keys(self.DUCKO_FACULTY_AUDIO)){
  if(/^[a-f0-9]{64}$/.test(id))shell.push('audio/faculty/'+id+'.mp3');
}
const assets = new Set(shell.map(name => BASE + name));
for (const id of ids) for (const lang of ['zh', 'en']) {
  assets.add(BASE + 'audio/guide-v3/' + id + '-' + lang + '-warm.mp3');
}

self.addEventListener('install', event => {
  // One atomic batch. Incomplete downloads cannot displace a working release.
  const files = [...assets].map(url => new Request(url, {
    credentials: 'omit', mode: 'same-origin', redirect: 'error', cache: 'reload'
  }));
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(files)));
});

self.addEventListener('activate', event => {
  // Do not skip waiting. Visitors can finish their current tour on the old release.
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

async function audioRange(response, header) {
  // Audio elements use a single byte range for playback and seeking. A malformed
  // or multiple range can safely be ignored by serving the whole 200 response.
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return response;
  const blob = await response.blob();
  const size = blob.size;
  const from = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const to = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  if (from >= size || from > to) {
    return new Response(null, {status: 416, headers: {'Content-Range': 'bytes */' + size}});
  }
  return new Response(blob.slice(from, to + 1), {
    status: 206, statusText: 'Partial Content',
    headers: {
      'Content-Type': response.headers.get('Content-Type')||'audio/mpeg', 'Accept-Ranges': 'bytes',
      'Content-Length': String(to - from + 1),
      'Content-Range': 'bytes ' + from + '-' + to + '/' + size
    }
  });
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('Authorization')) return;
  // No runtime writes. A page URL may select a station, but its query is never
  // used as a cache key. Other paths and requests pass through untouched.
  let key = req.url;
  if (req.mode === 'navigate') {
    const page = key.split('?')[0];
    if(page===BASE||page===BASE+'index.html')key=BASE+'index.html';
    else if(page===BASE+'faculty.html')key=page;
    else return;
  }
  if (!assets.has(key)) return;
  event.respondWith((async () => {
    const hit = await (await caches.open(CACHE)).match(key);
    if (!hit) return fetch(req);
    const range = req.headers.get('Range');
    return range && /\.(mp3|wav)$/.test(key) ? audioRange(hit, range) : hit;
  })());
});
