import {ConfluenceWave, heroFps, heroLevels} from './remotion-wave.js';

const silentLevels = [];
const frameMs = 1000 / heroFps;
const svgNS = 'http://www.w3.org/2000/svg';

function makeElement({tag, props, children}) {
  const element = document.createElementNS(svgNS,tag);
  for (const [name,value] of Object.entries(props)) {
    const attribute = name.startsWith('stroke') ? name.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase()) : name;
    element.setAttribute(attribute,value);
  }
  for (const child of children) element.append(makeElement(child));
  return element;
}

class SilentWave extends HTMLElement {
  static observedAttributes = ['data-state'];
  constructor() {
    super();
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
    this.idleLevels = silentLevels;
    this.idleMs = 0;
    this.visibility = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      this.update();
    });
  }
  renderFrame(frame,levels) {
    if (this.renderedFrame === frame && this.renderedLevels === levels) return;
    const svg = ConfluenceWave({frame, fps:heroFps, levels, preserveAspectRatio:'none'});
    if (this.paths) {
      svg.children.forEach(({props}, index) => this.paths[index].setAttribute('d',props.d));
    } else {
      const root = makeElement(svg);
      this.append(root);
      this.paths = root.children;
    }
    this.renderedFrame = frame;
    this.renderedLevels = levels;
  }
  connectedCallback() {
    this.renderFrame(0,silentLevels);
    this.visibility.observe(this);
    document.addEventListener('visibilitychange',this.update);
    this.motion.addEventListener('change',this.update);
    this.update();
  }
  disconnectedCallback() {
    this.visibility.disconnect();
    this.visible = false;
    this.update();
    this.motion.removeEventListener('change',this.update);
    document.removeEventListener('visibilitychange',this.update);
  }
  attributeChangedCallback(name, previous, next) {
    if (previous===next) return;
    if (next==='idle' && this.renderedLevels===heroLevels) {
      // End with the composition's own zero-input decay at exactly the last displayed frame.
      this.idleLevels = heroLevels.slice(0,this.renderedFrame+1);
      this.idleMs = this.renderedFrame * frameMs;
    }
    if (this.isConnected) this.update();
  }
  update = () => {
    cancelAnimationFrame(this.request);
    this.previousTime = undefined;
    if (this.motion.matches) {
      if (this.isConnected) this.renderFrame(462,heroLevels);
      return;
    }
    if (this.visible && !document.hidden && this.dataset.state!=='paused') {
      this.request = requestAnimationFrame(this.draw);
    }
  };
  draw = now => {
    if (this.dataset.state==='idle') {
      this.idleMs += now - (this.previousTime ?? now);
      this.renderFrame(Math.floor(this.idleMs/frameMs),this.idleLevels);
    } else {
      this.renderFrame(Math.floor(this.elapsed()/frameMs),heroLevels);
    }
    this.previousTime = now;
    this.request = requestAnimationFrame(this.draw);
  };
}

customElements.define('confluence-wave',SilentWave);

export function createSilentWave(elapsed) {
  const wave = document.createElement('confluence-wave');
  wave.className = 'silent-wave';
  wave.setAttribute('aria-hidden','true');
  wave.dataset.state = 'idle';
  wave.elapsed = elapsed;
  return wave;
}
