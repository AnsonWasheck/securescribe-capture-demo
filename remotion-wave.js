// Motion and artwork from walkthrough/src/hero-audio/ConfluenceWave.jsx.
// The recording levels below use the original Remotion composition clock.
const restingSpeed = 0.82;
const releaseSeconds = 0.16;

export function buildPoses(levels) {
  const poses = [];
  let level = 0;
  let phase = 1.2 + 2.1 + 7 * 0.36;
  const count = levels.length + Math.ceil(12 * releaseSeconds * heroFps);
  for (let frame = 0; frame < count; frame++) {
    const target = Math.max(0, Math.min(1, levels[frame] || 0));
    const response = target > level ? 0.045 : releaseSeconds;
    level += (target - level) * (1 - Math.exp(-1 / (heroFps * response)));
    poses.push({phase, depth: 0.30 + 0.70 * level ** 0.74});
    phase += (restingSpeed + 5.1 * Math.sqrt(level)) / heroFps;
  }
  return poses;
}

export function samplePose(poses, elapsedMs) {
  const frame = Math.max(0, elapsedMs * heroFps / 1000);
  const last = poses.length - 1;
  if (frame >= last) {
    return {phase: poses[last].phase + (frame - last) * restingSpeed / heroFps, depth: poses[last].depth};
  }
  const index = Math.floor(frame);
  const mix = frame - index;
  const a = poses[index];
  const b = poses[index + 1];
  return {phase: a.phase + (b.phase - a.phase) * mix, depth: a.depth + (b.depth - a.depth) * mix};
}

const segments = 200;
const signalWidth = 468; // The visible 90% of the original 520-unit SVG.
const signalHeight = 178;
const tapers = Float64Array.from({length: segments + 1}, (_, i) =>
  Math.cos((2 * i / segments - 1) * Math.PI / 2) ** 1.35
);

// Scratch buffers are reused by each synchronous paint.
const lower = new Float64Array(segments + 1);
const fold = new Float64Array(segments + 1);

export function drawConfluenceWave(ctx, {phase, depth}, density) {
  // Rotate each sine by one evenly spaced sample. This draws the same two
  // sinusoids without recalculating their trigonometry at every vertex.
  const spineStep = 6 * density / segments;
  const crossingStep = 10.8 * density / segments;
  const spineSinStep = Math.sin(spineStep), spineCosStep = Math.cos(spineStep);
  const crossSinStep = Math.sin(crossingStep), crossCosStep = Math.cos(crossingStep);
  const spineStart = -3 * density - 0.6 * phase;
  const crossStart = -5.4 * density - phase;
  let spineSin = Math.sin(spineStart), spineCos = Math.cos(spineStart);
  let crossSin = Math.sin(crossStart), crossCos = Math.cos(crossStart);
  const crest = new Path2D();
  const amplitude = signalHeight * 0.40 * depth;

  for (let i = 0; i <= segments; i++) {
    const x = i * signalWidth / segments;
    const scale = tapers[i] * amplitude;
    const spine = 0.18 * spineSin;
    const radius = 0.13 + 0.67 * Math.abs(crossSin);
    const topY = signalHeight / 2 - (spine + radius) * scale;
    lower[i] = signalHeight / 2 - (spine - 0.84 * radius) * scale;
    fold[i] = signalHeight / 2 - (spine + 0.50 * crossSin) * scale;
    if (i === 0) crest.moveTo(x, topY);
    else crest.lineTo(x, topY);

    const nextSpine = spineSin * spineCosStep + spineCos * spineSinStep;
    spineCos = spineCos * spineCosStep - spineSin * spineSinStep;
    spineSin = nextSpine;
    const nextCross = crossSin * crossCosStep + crossCos * crossSinStep;
    crossCos = crossCos * crossCosStep - crossSin * crossSinStep;
    crossSin = nextCross;
  }

  const body = new Path2D(crest);
  const surface = new Path2D(crest);
  for (let i = segments; i >= 0; i--) {
    const x = i * signalWidth / segments;
    body.lineTo(x, lower[i]);
    surface.lineTo(x, fold[i]);
  }
  body.closePath();
  surface.closePath();
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.save();
  ctx.scale(ctx.canvas.width / signalWidth, ctx.canvas.height / signalHeight);
  ctx.fillStyle = '#88b8b7';
  ctx.fill(body);
  ctx.fillStyle = '#599b9e';
  ctx.fill(surface);
  ctx.strokeStyle = '#347e86';
  ctx.lineWidth = 1.65;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(crest);
  ctx.restore();
}

// The recording portion of the homepage composition, from its timeline.js.
export const heroFps = 24;
export const heroLevels = [
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.036, 0.494, 0.956, 1, 0.633, 0.647, 0.398, 0.966, 0.759, 0.064, 0.13, 0.804,
  0.613, 0.061, 0.2, 0.254, 0.919, 0.807, 0.777, 0.719, 0.845, 0.46, 0.19, 0.303, 0.655, 0.829, 0.654, 0.142, 0.312, 0.388, 0.574, 0.543, 0.672, 0.642, 0.545, 0.455,
  0.445, 0.436, 0.363, 0.179, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.02, 0.347, 0.853, 0.273, 0.024, 0.457, 0.891, 0.819, 0.848, 0.982,
  0.778, 0.829, 0.865, 0.548, 0.089, 0.488, 0.7, 0.703, 0.588, 0.574, 0.669, 0.52, 0.27, 0.03, 0.229, 0.811, 0.654, 0.636, 0.588, 0.738, 0.647, 0.596, 0.516, 0.41,
  0.287, 0.03, 0.043, 0.031, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.021, 0.651, 0.408, 0.004, 0.257, 0.931, 1,
  0.814, 0.735, 0.507, 0.759, 0.762, 0.168, 0.578, 0.957, 0.802, 0.045, 0.058, 0.162, 0.785, 0.792, 0.604, 0.222, 0.111, 0.182, 0.465, 0.818, 0.642, 0.67, 0.646, 0.449,
  0.489, 0.524, 0.437, 0.199, 0.211, 0.483, 0.538, 0.388, 0.027, 0.245, 0.528, 0.237, 0.665, 0.626, 0.6, 0.783, 0.766, 0.63, 0.433, 0.231, 0.065, 0, 0.137, 0.653,
  0.695, 0.54, 0.398, 0.246, 0.289, 0.277, 0.247, 0.173, 0.064, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.383,
  0.899, 0.939, 0.397, 0.342, 0.841, 1, 1, 0.482, 0.209, 0.705, 0.427, 0, 0.086, 0.542, 0.796, 0.738, 0.219, 0.104, 0.487, 0.376, 0.225, 0.161, 0.193, 0.181,
  0.143, 0.016, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.177, 0.892,
  1, 0.813, 0.649, 0.517, 0.808, 0.944, 0.215, 0.301, 0.636, 0.871, 0.887, 0.648, 0.661, 0.476, 0.362, 0.137, 0.257, 0.682, 0.41, 0.305, 0.326, 0.617, 0.796, 0.444,
  0.217, 0.143, 0.232, 0.778, 0.915, 0.714, 0.371, 0.477, 0.628, 0.025, 0.165, 0.139, 0.728, 0.813, 0.642, 0.5, 0.443, 0.438, 0.413, 0.25, 0.095, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.021, 0.651, 0.408, 0.004, 0.257, 0.931, 1, 0.814, 0.735, 0.507, 0.759, 0.762, 0.168,
  0.578, 0.957, 0.802, 0.045, 0.058, 0.162, 0.785, 0.792, 0.604, 0.222, 0.111, 0.182, 0.465, 0.818, 0.642, 0.67, 0.646, 0.449, 0.489, 0.524, 0.437, 0.199, 0.211, 0.483,
  0.538, 0.388, 0.027, 0.245, 0.528, 0.237, 0.665, 0.626, 0.6, 0.783, 0.766, 0.63, 0.433, 0.231, 0.065, 0, 0.137, 0.653, 0.695, 0.54, 0.398, 0.246, 0.289, 0.277,
  0.247, 0.173, 0.064, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.252, 0.652, 0.292, 0.381, 0.93, 0.838, 0.881, 0.904, 0.952, 1,
  0.493, 0.359, 0.339, 0.94, 0.743, 0.539, 0.459, 0.415, 0.247, 0.004, 0, 0, 0, 0, 0, 0, 0, 0, 0.231, 0.643, 0.747, 0.818, 0.924, 0.888,
  0.807, 0.744, 0.697, 0.537, 0.041, 0.161, 0.975, 0.959, 0.744, 0.608, 0.315, 0.026, 0.421, 0.818, 0.817, 0.498, 0.006, 0.118, 0.62, 0.64, 0.674, 0.675, 0.557, 0.528,
  0.555, 0.471, 0.251, 0.084, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0.611, 1, 1, 1, 0.901, 0.78, 0.739, 1, 1, 1, 0.798, 0.703, 0.954, 0.925, 0.6, 0.593, 0.591, 0.404, 0.315, 0.244, 0.244, 0.274, 0.223, 0.083,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0
];
