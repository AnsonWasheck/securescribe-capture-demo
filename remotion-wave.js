// Compiled from the original, unmodified website component in
// walkthrough/src/hero-audio/ConfluenceWave.jsx. JSX produces SVG descriptors
// so the standalone player can update just the three paths at the hero frame rate.
// wave:svg-descriptors
var tables = /* @__PURE__ */ new WeakMap();
function useMemo(compute, [levels, fps]) {
  let entry = tables.get(levels);
  if (!entry || entry.fps !== fps) {
    entry = { fps, frames: compute() };
    tables.set(levels, entry);
  }
  return entry.frames;
}
var svg_descriptors_default = { createElement(tag, props, ...children) {
  return { tag, props, children };
} };

// walkthrough/src/hero-audio/ConfluenceWave.jsx
var width = 520;
var height = 178;
var restingDepth = 0.3;
var restingSpeed = 0.82;
var releaseSeconds = 0.16;
var emptyLevels = [];
var points = Array.from({ length: 201 }, (_, index) => {
  const fraction = index / 200;
  const x = 2 * fraction - 1;
  return {
    x,
    screenX: (width * (0.05 + 0.9 * fraction)).toFixed(2),
    taper: Math.pow(Math.cos(x * Math.PI / 2), 1.35)
  };
});
function signalFrames(levels, fps) {
  let level = 0;
  let phase = 1.2 + 2.1 + 7 * 0.36;
  const frames = [];
  const count = levels.length + Math.ceil(12 * releaseSeconds * fps);
  for (let index = 0; index < count; index++) {
    const target = Math.max(0, Math.min(1, levels[index] || 0));
    const response = target > level ? 0.045 : releaseSeconds;
    level += (target - level) * (1 - Math.exp(-1 / (fps * response)));
    frames.push({ phase, depth: restingDepth + (1 - restingDepth) * level ** 0.74 });
    phase += (restingSpeed + 5.1 * Math.sqrt(level)) / fps;
  }
  return frames;
}
function ConfluenceWave({ frame, fps, levels = emptyLevels, ...svgProps }) {
  const frames = useMemo(() => signalFrames(levels, fps), [levels, fps]);
  const index = Math.max(0, Math.floor(frame));
  const last = frames.length - 1;
  const pose = frames[Math.min(index, last)];
  const phase = pose.phase + Math.max(0, index - last) * restingSpeed / fps;
  const amplitude = height * 0.4 * pose.depth;
  const upper = [];
  const lower = [];
  const fold = [];
  for (const { x, screenX, taper } of points) {
    const spine = 0.18 * Math.sin(3 * x - 0.6 * phase);
    const crossing = Math.sin(5.4 * x - phase);
    const radius = 0.13 + 0.67 * Math.abs(crossing);
    const point = (value) => screenX + "," + (height / 2 - value * taper * amplitude).toFixed(2);
    upper.push(point(spine + radius));
    lower.push(point(spine - 0.84 * radius));
    fold.push(point(spine + 0.5 * crossing));
  }
  const crest = "M" + upper.join(" L");
  return /* @__PURE__ */ svg_descriptors_default.createElement("svg", { viewBox: `0 0 ${width} ${height}`, width: "100%", height: "100%", "aria-hidden": "true", ...svgProps }, /* @__PURE__ */ svg_descriptors_default.createElement("path", { d: crest + " L" + lower.reverse().join(" L") + " Z", fill: "#88b8b7" }), /* @__PURE__ */ svg_descriptors_default.createElement("path", { d: crest + " L" + fold.reverse().join(" L") + " Z", fill: "#599b9e" }), /* @__PURE__ */ svg_descriptors_default.createElement("path", { d: crest, fill: "none", stroke: "#347e86", strokeWidth: "1.65", strokeLinecap: "round", strokeLinejoin: "round" }));
}
export {
  ConfluenceWave
};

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
