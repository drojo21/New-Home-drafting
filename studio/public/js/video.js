// Turns the scenes into a vertical MP4 inside the browser: no video service, no per-video cost.
import { h, mediaUrl } from './lib.js';

const W = 1080, H = 1920, FPS = 30, SECONDS = 3, FADE = 0.4;

const load = (src) => new Promise((ok, no) => {
  const img = new Image();
  img.onload = () => ok(img); img.onerror = () => no(new Error('A picture did not load. Please try again.'));
  img.src = src;
});

function wrap(g, text, width) {
  const lines = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines.at(-1);
    if (last && g.measureText(`${last} ${word}`).width <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

function drawScene(g, scene, p, alpha, brand) {
  g.globalAlpha = alpha;
  const zoom = 1.04 + 0.08 * p;
  const s = Math.max(W / scene.img.width, H / scene.img.height) * zoom;
  g.drawImage(scene.img, (W - scene.img.width * s) / 2, (H - scene.img.height * s) / 2, scene.img.width * s, scene.img.height * s);
  if (scene.text) {
    let size = 92, lines;
    do { size -= 4; g.font = `800 ${size}px Archivo, sans-serif`; lines = wrap(g, scene.text, W - 260); }
    while (size > 44 && (lines.length > 4 || lines.some((l) => g.measureText(l).width > W - 260)));
    const lh = size * 1.15, height = lines.length * lh + 90;
    // Kept clear of the buttons and captions that TikTok and Reels draw at the edges.
    const y = H * 0.66 - height;
    g.fillStyle = 'rgba(13,20,28,.86)'; g.fillRect(90, y, W - 180, height);
    g.fillStyle = brand.color; g.fillRect(90, y, 16, height);
    g.fillStyle = '#fff'; g.textBaseline = 'top';
    lines.forEach((l, i) => g.fillText(l, 145, y + 45 + i * lh));
  }
  g.font = '700 38px Archivo, sans-serif'; g.textBaseline = 'top'; g.fillStyle = '#fff';
  g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 14;
  g.fillText(brand.name, 90, 250, W - 180);
  g.shadowBlur = 0; g.globalAlpha = 1;
}

export async function makeVideo(scenes, brand, sound, onProgress) {
  const usable = scenes.filter((s) => s.media);
  if (!usable.length) throw new Error('Add at least one scene picture first.');
  const { Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, canEncodeVideo, canEncodeAudio } = await import('/vendor/mediabunny.js');
  if (!(await canEncodeVideo('avc', { width: W, height: H, bitrate: 8e6 }))) {
    throw new Error('This browser can’t make videos. Use an up-to-date Chrome, Edge or Safari, or upload your own video.');
  }
  await document.fonts.load('800 80px Archivo');
  const ready = await Promise.all(usable.map(async (s) => ({ text: s.text, img: await load(mediaUrl(s.media)) })));
  const canvas = h('canvas'); canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d', { alpha: false });
  const total = ready.length * SECONDS;

  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: 'avc', bitrate: 8e6 });
  output.addVideoTrack(video, { frameRate: FPS });

  let audio, clip;
  if (sound) {
    if (!(await canEncodeAudio('aac'))) throw new Error('This browser can’t add sound to videos. Use Chrome or Safari, or make it without sound.');
    let decoded;
    try { decoded = await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(await sound.arrayBuffer()); } catch { throw new Error('That sound file could not be opened. Try an MP3.'); }
    const mix = new OfflineAudioContext(2, total * 48000, 48000);
    const node = mix.createBufferSource(), gain = mix.createGain();
    node.buffer = decoded; node.connect(gain).connect(mix.destination);
    gain.gain.setValueAtTime(1, total - 1); gain.gain.linearRampToValueAtTime(0, total);
    node.start(); clip = await mix.startRendering();
    audio = new AudioBufferSource({ codec: 'aac', bitrate: 128e3 });
    output.addAudioTrack(audio);
  }

  await output.start();
  if (audio) { await audio.add(clip); audio.close(); }
  const frames = total * FPS;
  for (let f = 0; f < frames; f++) {
    const t = f / FPS, i = Math.floor(t / SECONDS), into = t - i * SECONDS;
    if (i > 0 && into < FADE) {
      drawScene(g, ready[i - 1], 1, 1, brand);
      drawScene(g, ready[i], into / SECONDS, into / FADE, brand);
    } else drawScene(g, ready[i], into / SECONDS, 1, brand);
    await video.add(t, 1 / FPS);
    if (f % 15 === 0) onProgress(f / frames);
  }
  await output.finalize();
  return new Blob([output.target.buffer], { type: 'video/mp4' });
}
