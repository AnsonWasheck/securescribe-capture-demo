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
const idlePose = {phase: 2.4, depth: .49};
const radiansPerMs = 2 * Math.PI / 8200;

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

// Two independently phased fills travel along one sine-wave centerline.
const layers = [
  {color:'rgba(142, 190, 178, .74)', offset:.7, frequency:.88, speed:.68},
  {color:'rgba(60, 140, 148, .63)', offset:2.35, frequency:1.07, speed:1.12}
];
function makeGeometry(width, height) {
  const span = width * .88;
  const cycles = Math.min(2.25, Math.max(1.65, span / 310));
  const amplitude = Math.min(height / 2.85, span * .155, 114);
  const band = Math.min(height, Math.ceil(amplitude * 2.85 + 4));
  const segments = Math.ceil(cycles * 46);
  const points = Array.from({length: segments + 1}, (_, i) => {
    const t = i / segments;
    return {
      x: (width - span) / 2 + span * t,
      angle: 2 * Math.PI * (t - .5) * cycles,
      taper: Math.sin(t * Math.PI) ** .90
    };
  });
  return {width, band, amplitude, points, centers:new Float32Array(points.length), radii:new Float32Array(points.length), lower:new Float32Array(points.length)};
}

function paint(ctx, geometry, phase, depth) {
  const {width, band, amplitude, points, centers, radii, lower} = geometry;
  ctx.clearRect(0, 0, width, band);
  points.forEach(({angle, taper}, i) => {
    const scale = amplitude * depth * taper;
    centers[i] = band / 2 + scale * .59 * Math.sin(angle - .51 * phase);
    radii[i] = scale * .75;
  });
  for (const {color, offset, frequency, speed} of layers) {
    const path = new Path2D();
    const layerPhase = speed * phase + offset;
    points.forEach(({x, angle}, i) => {
      const tilt = .36 * Math.sin(frequency * angle - layerPhase);
      const halfHeight = .56 + .08 * Math.cos(.63 * angle + layerPhase);
      // Both reaches lie in [0.12, 1]. Each layer contains the centerline
      // and stays inside the common envelope, even at opposite phases.
      const upper = centers[i] - radii[i] * (halfHeight + tilt);
      lower[i] = centers[i] + radii[i] * (halfHeight - tilt);
      if (i === 0) path.moveTo(x, upper);
      else path.lineTo(x, upper);
    });
    for (let i = points.length - 1; i >= 0; i--) path.lineTo(points[i].x, lower[i]);
    path.closePath();
    ctx.fillStyle = color;
    ctx.fill(path);
  }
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
      const {width, height} = entry.contentRect;
      if (width <= 0 || height <= 0) {
        this.geometry = null;
        this.update();
        return;
      }
      const geometry = makeGeometry(width, height);
      const density = Math.min(devicePixelRatio, 2);
      const pixelsX = Math.max(1, Math.round(width * density));
      const pixelsY = Math.max(1, Math.round(geometry.band * density));
      if (this.canvas.width !== pixelsX) this.canvas.width = pixelsX;
      if (this.canvas.height !== pixelsY) this.canvas.height = pixelsY;
      this.canvas.style.height = geometry.band + 'px';
      this.ctx.setTransform(pixelsX / width, 0, 0, pixelsY / geometry.band, 0, 0);
      this.geometry = geometry;
      paint(this.ctx, geometry, this.pose.phase, this.pose.depth);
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
    if (moving && this.geometry && this.visible && !document.hidden && !this.motion.matches) {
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
    let target = idlePose.depth;
    if (this.dataset.state === 'running') {
      const level = this.levels[Math.floor(this.elapsed() / sampleMs)] || 0;
      target += (1 - idlePose.depth) * level;
    }
    const depth = target + (this.pose.depth - target) * Math.exp(-delta / 340);
    this.previousFrame = now;
    this.pose = {phase, depth};
    paint(this.ctx, this.geometry, phase, depth);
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
