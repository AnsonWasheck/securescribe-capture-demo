// Amplitude samples from the original scripted takes, at 12 samples/second.
// Each hex digit is one loudness level (0–15). No media files are needed.
const envelopes = {
  'nurse-anxiety-check': 'ff4c9540003fc66153bcab9753679e24b8743b9f2f952679efe4356b520000',
  'evan-anxiety': '0005fcbdfab0294000000009c0ff9b99926f33063268410000',
  'nurse-two-questions': 'f1858aa13495f351fc164710089f851eb16a8699b241000',
  'evan-plans': '001d7f8038a154fe0000000000cdfdf428bc52ca631410000',
  'nurse-observation': '5b7f98c37e306f613978417fa2530003faff129b57856216951000',
  'evan-processing': '000df8000000001e6afae887fd8a5345fd30000',
  'maya-anxiety': '5af326efc6049a751001a4ffebccedcaf9932000',
  'nurse-sleep-check': 'dfa637af6935da754e8112000',
  'maya-sleep': '6c9df39da5937fdb95300007eff3e19fc5420000',
  'nurse-sleep-followup': 'dcdcfc736f16f7038a9930000',
  'maya-sleep-followup': '7f8cfa530000ddaf857eaf9c9f9508a2ab954d278db62200000',
  'nina-anxiety': '2966fb1afb248fba3dc9851000',
  'nurse-routine-check': 'f86497f48afe95f96fb88198502000',
  'nina-routine': '6cffac78b0297fada20000',
  'nurse-reading-followup': 'dccdf739456b663f22cc40000',
  'nina-reading-followup': '3ff7516fa85510002fe438feba4bcca795519ec5340000',
};

const sampleMs = 1000 / 12;
const restingDepth = .30;
// The original homepage drift is independent of the scripted transcript clock.
const radiansPerMs = .82 / 1000;
const responses = [
  {lag:2, gain:.88}, {lag:0, gain:1}, {lag:4, gain:.78}, {lag:1, gain:.96}
];
const idlePose = {phase:1.2 + 2.1 + 7 * .36, depths:responses.map(() => restingDepth)};

function speechLevels(turns) {
  const levels = [];
  let start = 0;
  for (const turn of turns) {
    const samples = envelopes[turn.id];
    const end = start + turn.durationMs;
    while (levels.length * sampleMs < end + 300) {
      const t = levels.length * sampleMs - start;
      let level = 0;
      if (t >= 0 && t < turn.durationMs) {
        // New intake turns have a duration but no recorded envelope.
        level = samples ? parseInt(samples[Math.floor(t / sampleMs)] || '0', 16) / 15
          : .60 * Math.sin(Math.PI * t / turn.durationMs) ** .5;
      }
      levels.push(level);
    }
    start = end + 300;
  }
  return levels;
}

// Use the homepage ConfluenceWave's 520 × 178 coordinates, two fills, and crest.
const width = 520, height = 178;
const points = Array.from({length:201}, (_, index) => {
  const fraction = index / 200;
  const x = 2 * fraction - 1;
  const position = fraction * (responses.length - 1);
  const left = Math.min(Math.floor(position), responses.length - 2);
  const t = position - left;
  return {x, px:width * (.05 + .90 * fraction), taper:Math.cos(x * Math.PI / 2) ** 1.35,
    left, blend:t * t * (3 - 2 * t)};
});
const lower = new Float32Array(points.length);
const fold = new Float32Array(points.length);

function paint(ctx, {phase, depths}) {
  const crest = new Path2D();
  for (const [i, point] of points.entries()) {
    const {x, px, taper, left, blend} = point;
    const depth = depths[left] + (depths[left + 1] - depths[left]) * blend;
    const scale = height * .40 * taper * depth;
    const spine = .18 * Math.sin(3 * x - .6 * phase);
    const crossing = Math.sin(5.4 * x - phase);
    const radius = .13 + .67 * Math.abs(crossing);
    const top = height / 2 - scale * (spine + radius);
    if (i === 0) crest.moveTo(px, top);
    else crest.lineTo(px, top);
    lower[i] = height / 2 - scale * (spine - .84 * radius);
    fold[i] = height / 2 - scale * (spine + .50 * crossing);
  }
  const body = new Path2D(crest);
  const surface = new Path2D(crest);
  for (let i = points.length - 1; i >= 0; i--) {
    body.lineTo(points[i].px, lower[i]);
    surface.lineTo(points[i].px, fold[i]);
  }
  body.closePath();
  surface.closePath();
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#88b8b7';
  ctx.fill(body);
  ctx.fillStyle = '#599b9e';
  ctx.fill(surface);
  ctx.lineWidth = 1.65;
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.strokeStyle = '#347e86';
  ctx.stroke(crest);
}

class SilentWave extends HTMLElement {
  static observedAttributes = ['data-state'];

  constructor() {
    super();
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
    this.pose = idlePose;
    this.resize = new ResizeObserver(([entry]) => {
      const rect = entry.contentRect;
      this.hasSize = rect.width > 0 && rect.height > 0;
      if (this.hasSize) {
        const density = Math.min(devicePixelRatio, 2);
        this.canvas.width = Math.max(1, Math.round(rect.width * density));
        this.canvas.height = Math.max(1, Math.round(rect.height * density));
        this.ctx.setTransform(this.canvas.width / width, 0, 0, this.canvas.height / height, 0, 0);
        paint(this.ctx, this.pose);
      }
      this.update();
    });
    this.visibility = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      this.update();
    });
  }
  connectedCallback() {
    this.append(this.canvas);
    this.resize.observe(this);
    this.visibility.observe(this);
    document.addEventListener('visibilitychange', this.update);
    this.motion.addEventListener('change', this.update);
    this.update();
  }
  disconnectedCallback() {
    this.resize.disconnect();
    this.visibility.disconnect();
    this.visible = false;
    this.update();
    this.motion.removeEventListener('change', this.update);
    document.removeEventListener('visibilitychange', this.update);
  }
  attributeChangedCallback(name, previous, next) {
    if (previous === next) return;
    if (this.isConnected) this.update();
  }
  update = () => {
    const moving = this.dataset.state === 'idle' || this.dataset.state === 'running';
    if (moving && this.hasSize && this.visible && !document.hidden && !this.motion.matches) {
      // Keep the same clock when the panel animates between its two heights.
      this.frame ??= requestAnimationFrame(this.draw);
    } else {
      cancelAnimationFrame(this.frame);
      this.frame = null;
      this.previousFrame = undefined;
    }
  };
  draw = (now) => {
    const delta = now - (this.previousFrame ?? now);
    // The transcript can run faster than real time. Its clock sets the height
    // only; the same wall-clock rhythm carries both idle and recording motion.
    const phase = this.pose.phase + delta * radiansPerMs;
    const running = this.dataset.state === 'running';
    const sample = running ? Math.floor(this.elapsed() / sampleMs) : 0;
    // Each part of the fold follows a slightly different moment of the
    // same phrase. Smooth the attack and release without moving the crests.
    const depths = responses.map(({lag, gain}, i) => {
      const level = running ? this.levels[sample - lag] || 0 : 0;
      const target = restingDepth + (1 - restingDepth) * gain * level ** .74;
      const previous = this.pose.depths[i];
      const responseMs = target > previous ? 65 : 230;
      return target + (previous - target) * Math.exp(-delta / responseMs);
    });
    this.previousFrame = now;
    this.pose = {phase, depths};
    paint(this.ctx, this.pose);
    this.frame = requestAnimationFrame(this.draw);
  };
}
customElements.define('confluence-wave', SilentWave);

export function createSilentWave(turns, elapsed) {
  const wave = document.createElement('confluence-wave');
  wave.className = 'silent-wave';
  wave.setAttribute('aria-hidden', 'true');
  wave.dataset.state = 'idle';
  wave.levels = speechLevels(turns);
  wave.elapsed = elapsed;
  return wave;
}
