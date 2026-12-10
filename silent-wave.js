import {buildPoses, samplePose, drawConfluenceWave, heroFps, heroLevels} from './remotion-wave.js';

const recording = buildPoses(heroLevels);
const resting = buildPoses([]);
const resizeDuration = 220;

class SilentWave extends HTMLElement {
  static observedAttributes = ['data-state', 'compact'];

  constructor() {
    super();
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
    this.idlePoses = resting;
    this.idleMs = 0;
    this.density = 1;
    this.fromDensity = 1;
    this.toDensity = 1;
    this.visibility = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      this.refresh();
    });
    this.size = new ResizeObserver(([entry]) => {
      this.width = entry.contentRect.width;
      this.height = entry.contentRect.height;
      this.queuePaint();
    });
  }

  connectedCallback() {
    this.append(this.canvas);
    this.visibility.observe(this);
    this.size.observe(this);
    document.addEventListener('visibilitychange', this.refresh);
    this.motion.addEventListener('change', this.refresh);
    this.refresh();
  }

  disconnectedCallback() {
    this.visibility.disconnect();
    this.size.disconnect();
    this.visible = false;
    document.removeEventListener('visibilitychange', this.refresh);
    this.motion.removeEventListener('change', this.refresh);
    this.refresh();
  }

  attributeChangedCallback(name, previous, next) {
    if (previous === next) return;
    if (name === 'compact') {
      this.fromDensity = this.density;
      this.toDensity = next === null ? 1 : 1.85;
      this.resizeStarted = performance.now();
    } else if (next === 'idle' && this.recordedMs !== undefined) {
      this.previousTime = undefined;
      // Release from the last displayed pose using the website's decay.
      this.idleMs = this.recordedMs;
      const count = Math.ceil(this.recordedMs * heroFps / 1000) + 1;
      this.idlePoses = buildPoses(heroLevels.slice(0, count));
      this.recordedMs = undefined;
    }
    this.queuePaint();
  }

  refresh = () => {
    cancelAnimationFrame(this.request);
    this.request = undefined;
    this.previousTime = undefined;
    this.queuePaint();
  };

  queuePaint() {
    if (this.request === undefined && this.visible && !document.hidden && this.isConnected) {
      this.request = requestAnimationFrame(this.paint);
    }
  }

  paint = now => {
    this.request = undefined;
    if (!this.ctx || !this.width || !this.height) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(this.width * dpr));
    const height = Math.max(1, Math.round(this.height * dpr));
    if (width !== this.canvas.width) this.canvas.width = width;
    if (height !== this.canvas.height) this.canvas.height = height;

    if (this.density !== this.toDensity) {
      const mix = this.motion.matches ? 1 : Math.min(1, Math.max(0, (now - this.resizeStarted) / resizeDuration));
      this.density = this.toDensity + (this.fromDensity - this.toDensity) * (1 - mix) ** 3;
    }

    const state = this.dataset.state;
    let pose;
    if (this.motion.matches) {
      pose = recording[462];
    } else if (state === 'idle') {
      this.idleMs += now - (this.previousTime ?? now);
      pose = samplePose(this.idlePoses, this.idleMs);
    } else {
      this.recordedMs = this.elapsed();
      pose = samplePose(recording, this.recordedMs);
    }
    drawConfluenceWave(this.ctx, pose, this.density);
    this.previousTime = now;
    if (!this.motion.matches && (state !== 'paused' || this.density !== this.toDensity)) this.queuePaint();
  };
}

customElements.define('confluence-wave', SilentWave);

export function createSilentWave(elapsed) {
  const wave = document.createElement('confluence-wave');
  wave.className = 'silent-wave';
  wave.setAttribute('aria-hidden', 'true');
  wave.dataset.state = 'idle';
  wave.elapsed = elapsed;
  return wave;
}
