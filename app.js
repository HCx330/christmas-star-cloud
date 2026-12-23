const canvas = document.querySelector("#scene");
const ctx = canvas.getContext("2d");
const video = document.querySelector("#camera");
const handCanvas = document.querySelector("#handCanvas");
const handCtx = handCanvas.getContext("2d");
let renderDpr = 1;
let backgroundCanvas;
let lastFrameTime = 0;
let animationFrameId = 0;
const isSmallOrLowPowerDevice =
  window.matchMedia("(max-width: 760px)").matches ||
  (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4) ||
  (navigator.deviceMemory > 0 && navigator.deviceMemory <= 4);
const TARGET_FRAME_INTERVAL = isSmallOrLowPowerDevice ? 1000 / 30 : 1000 / 60;
let pageIsVisible = !document.hidden;
let sampleFrameCount = 0;
let sampleFrameTotal = 0;
let adaptiveQuality = 0.72;

const welcome = document.querySelector("#welcome");
const cameraCard = document.querySelector("#cameraCard");
const controlPanel = document.querySelector("#controlPanel");
const cameraButton = document.querySelector("#cameraButton");
const startButton = document.querySelector("#startButton");
const noCameraButton = document.querySelector("#noCameraButton");
const cameraClose = document.querySelector("#cameraClose");
const photoButton = document.querySelector("#photoButton");
const photoInput = document.querySelector("#photoInput");
const ornamentButton = document.querySelector("#ornamentButton");
const gestureStatus = document.querySelector("#gestureStatus");
const photoCount = document.querySelector("#photoCount");

const urlParameters = new URLSearchParams(window.location.search);
const themes = {
  pink: {
    particleColors: ["#e52b83", "#ff5ca8", "#ff91c1", "#ffc0d8", "#fff0f7", "#f7b2cf"],
    ornaments: ["#ffd4e5", "#ff9fc5", "#f66ca8", "#fff1f7", "#ffc5dc"],
    glow: "#ff9fc9",
    star: "#fff2f8",
    starOutline: "#f7a9cb",
    snow: "#f8ddeb",
    background: ["#40152d", "#210d1b", "#090710"],
    accent: "#f09abb",
    accent2: "#a94e78",
    accentGlow: "rgba(240,154,187,.48)",
  },
};
const theme = themes.pink;
document.documentElement.style.setProperty("--accent", theme.accent);
document.documentElement.style.setProperty("--accent-2", theme.accent2);
document.documentElement.style.setProperty("--glow", theme.accentGlow);
document.documentElement.style.setProperty("--accent-border", `${theme.accent}40`);
const modeNames = { tree: "TREE", scatter: "SCATTER", focus: "FOCUS" };
const initialMode = modeNames[urlParameters.get("mode")?.toLowerCase()] || "TREE";
const recipient = (urlParameters.get("to") || "").trim().slice(0, 32);
const sender = (urlParameters.get("from") || "").trim().slice(0, 32);
const initialOrnaments = urlParameters.get("ornaments") !== "0";
if (recipient) document.title = `${recipient}，圣诞快乐`;

const state = {
  mode: initialMode,
  ornamentsVisible: initialOrnaments,
  cameraVisible: true,
  focusedPhoto: null,
  previousGesture: "",
  rotation: 0,
  cameraX: 0.5,
  cameraY: 0.5,
  photos: [],
  handLandmarker: null,
  stream: null,
  cameraRequest: 0,
  detectionLoopRunning: false,
  lastFrameTime: 0,
};

const TAU = Math.PI * 2;
const random = mulberry32(20261225);
const snow = Array.from({ length: 48 }, () => ({
  x: random(),
  y: random(),
  radius: 0.8 + random() * 1.8,
  speed: 8 + random() * 24,
  sway: 3 + random() * 12,
  phase: random() * TAU,
}));

const stars = Array.from({ length: 140 }, () => ({
  x: random(),
  y: random(),
  radius: 0.4 + random() * 1.2,
  alpha: 0.22 + random() * 0.5,
  phase: random() * TAU,
}));

const PARTICLE_BUDGET = isSmallOrLowPowerDevice ? 420 : 850;
const particles = Array.from({ length: PARTICLE_BUDGET }, () => {
  const layerPosition = random();
  const kindRoll = random();
  return {
    h: 1 - Math.pow(layerPosition, 0.61),
    angle: random() * TAU,
    k: 0.56 + Math.pow(random(), 0.42) * 0.44,
    size: 0.75 + Math.pow(random(), 2.2) * 1.35,
    color: Math.floor(random() * theme.particleColors.length),
    shine: 0.45 + random() * 0.55,
    phase: random() * TAU,
    speed: 0.7 + random() * 2.1,
    kind: kindRoll > 0.994 ? "glint" : kindRoll > 0.94 ? "bright" : "dust",
    scatterX: random(),
    scatterY: random(),
  };
});
const particleLayers = {
  dust: particles.filter((particle) => particle.kind === "dust"),
  bright: particles.filter((particle) => particle.kind === "bright"),
  glint: particles.filter((particle) => particle.kind === "glint"),
};
const particleDrawOrder = Object.entries(particleLayers);

const ornaments = Array.from({ length: 36 }, () => ({
  h: Math.pow(random(), 1.12),
  angle: random() * TAU,
  k: 0.94 + random() * 0.13,
  size: 3.8 + random() * 5.2,
  phase: random() * TAU,
  colorIndex: Math.floor(random() * theme.ornaments.length),
  scatterX: random(),
  scatterY: random(),
  shape: random() > 0.88 ? "hex" : "sphere",
}));

const spiralLights = Array.from({ length: 64 }, (_, index) => ({
  h: index / 119,
  angle: (index / 119) * TAU * 3.75,
  k: 0.91 + (index % 5) * 0.018,
  phase: random() * TAU,
}));

function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function resize() {
  renderDpr = Math.min(
    window.devicePixelRatio || 1,
    innerWidth < 600 ? 1.1 : 1.25,
    Math.sqrt(2200000 / Math.max(1, innerWidth * innerHeight)),
  );
  canvas.width = Math.floor(innerWidth * renderDpr);
  canvas.height = Math.floor(innerWidth === 0 ? 1 : innerHeight * renderDpr);
  canvas.style.width = `${innerWidth}px`;
  canvas.style.height = `${innerHeight}px`;
  ctx.setTransform(renderDpr, 0, 0, renderDpr, 0, 0);
  drawStaticBackground();

  handCanvas.width = handCanvas.clientWidth;
  handCanvas.height = handCanvas.clientHeight;
}

function drawStaticBackground() {
  backgroundCanvas = document.createElement("canvas");
  backgroundCanvas.width = canvas.width;
  backgroundCanvas.height = canvas.height;
  const backgroundContext = backgroundCanvas.getContext("2d");
  backgroundContext.setTransform(renderDpr, 0, 0, renderDpr, 0, 0);

  const gradient = backgroundContext.createRadialGradient(
    innerWidth * 0.5,
    innerHeight * 0.43,
    20,
    innerWidth * 0.5,
    innerHeight * 0.43,
    Math.max(innerWidth, innerHeight) * 0.72,
  );
  gradient.addColorStop(0, theme.background[0]);
  gradient.addColorStop(0.55, theme.background[1]);
  gradient.addColorStop(1, theme.background[2]);
  backgroundContext.fillStyle = gradient;
  backgroundContext.fillRect(0, 0, innerWidth, innerHeight);

  backgroundContext.save();
  backgroundContext.globalCompositeOperation = "screen";
  backgroundContext.globalAlpha = 0.18;
  const nebula = backgroundContext.createRadialGradient(
    innerWidth * 0.52,
    innerHeight * 0.48,
    0,
    innerWidth * 0.52,
    innerHeight * 0.48,
    Math.min(innerWidth, innerHeight) * 0.58,
  );
  nebula.addColorStop(0, "#a82b60");
  nebula.addColorStop(0.42, "#6b1c48");
  nebula.addColorStop(1, "rgba(90,20,55,0)");
  backgroundContext.fillStyle = nebula;
  backgroundContext.fillRect(0, 0, innerWidth, innerHeight);
  backgroundContext.globalAlpha = 0.16;
  const nebulaEdge = backgroundContext.createRadialGradient(
    innerWidth * 0.73,
    innerHeight * 0.36,
    0,
    innerWidth * 0.73,
    innerHeight * 0.36,
    Math.min(innerWidth, innerHeight) * 0.44,
  );
  nebulaEdge.addColorStop(0, "#e65087");
  nebulaEdge.addColorStop(1, "rgba(90,20,55,0)");
  backgroundContext.fillStyle = nebulaEdge;
  backgroundContext.fillRect(0, 0, innerWidth, innerHeight);
  backgroundContext.restore();
}

function createParticleSprite(color, glint = false) {
  const sprite = document.createElement("canvas");
  sprite.width = glint ? 96 : 48;
  sprite.height = sprite.width;
  const spriteContext = sprite.getContext("2d");
  const center = sprite.width / 2;
  const radius = center;
  const glow = spriteContext.createRadialGradient(center, center, 0, center, center, radius);
  glow.addColorStop(0, "#fffdfd");
  glow.addColorStop(0.12, `${color}ff`);
  glow.addColorStop(glint ? 0.2 : 0.32, `${color}c8`);
  glow.addColorStop(glint ? 0.48 : 0.62, `${color}54`);
  glow.addColorStop(1, `${color}00`);
  spriteContext.fillStyle = glow;
  spriteContext.fillRect(0, 0, sprite.width, sprite.height);

  if (glint) {
    spriteContext.globalCompositeOperation = "lighter";
    for (let ray = 0; ray < 4; ray += 1) {
      spriteContext.save();
      spriteContext.translate(center, center);
      spriteContext.rotate(ray * Math.PI / 2);
      const beam = spriteContext.createLinearGradient(0, -radius, 0, radius);
      beam.addColorStop(0, `${color}00`);
      beam.addColorStop(0.48, `${color}00`);
      beam.addColorStop(0.5, "#fffdfd");
      beam.addColorStop(0.52, `${color}00`);
      beam.addColorStop(1, `${color}00`);
      spriteContext.fillStyle = beam;
      spriteContext.fillRect(-1.3, -radius, 2.6, radius * 2);
      spriteContext.restore();
    }
  }
  return sprite;
}

const particleSprites = theme.particleColors.map((color) => createParticleSprite(color));
const glintSprites = theme.particleColors.map((color) => createParticleSprite(color, true));

function createOrnamentSprite(color, shape) {
  const sprite = document.createElement("canvas");
  sprite.width = 64;
  sprite.height = 64;
  const spriteContext = sprite.getContext("2d");
  const glow = spriteContext.createRadialGradient(32, 32, 9, 32, 32, 32);
  glow.addColorStop(0, `${color}66`);
  glow.addColorStop(1, `${color}00`);
  spriteContext.fillStyle = glow;
  spriteContext.fillRect(0, 0, 64, 64);

  const ball = spriteContext.createRadialGradient(23, 21, 1, 32, 33, 22);
  ball.addColorStop(0, "#ffffff");
  ball.addColorStop(0.18, color);
  ball.addColorStop(0.76, color);
  ball.addColorStop(1, theme.starOutline);
  spriteContext.fillStyle = ball;
  spriteContext.beginPath();
  if (shape === "hex") {
    for (let side = 0; side < 6; side += 1) {
      const angle = -Math.PI / 2 + side * Math.PI / 3;
      const x = 32 + Math.cos(angle) * 21;
      const y = 32 + Math.sin(angle) * 21;
      if (side === 0) spriteContext.moveTo(x, y);
      else spriteContext.lineTo(x, y);
    }
    spriteContext.closePath();
  } else {
    spriteContext.arc(32, 32, 21, 0, TAU);
  }
  spriteContext.fill();
  spriteContext.strokeStyle = "rgba(255,255,255,.48)";
  spriteContext.lineWidth = 1.1;
  spriteContext.stroke();
  spriteContext.fillStyle = "rgba(255,255,255,.82)";
  spriteContext.beginPath();
  spriteContext.ellipse(25, 23, 4.5, 2.4, -0.5, 0, TAU);
  spriteContext.fill();
  return sprite;
}

const ornamentSprites = theme.ornaments.map((color) => ({
  sphere: createOrnamentSprite(color, "sphere"),
  hex: createOrnamentSprite(color, "hex"),
}));

window.addEventListener("resize", resize);
resize();

function prepareProjection(item) {
  const depth = Math.min(0.999999, Math.max(0, 1 - item.h));
  const tierLocal = depth * 6 - Math.floor(depth * 6);
  const tierGap = tierLocal < 0.045 ? 0.78 : 1;
  const branchProfile = 0.58 + 0.42 * Math.pow(tierLocal, 0.72);
  const tierIndex = Math.min(5, Math.floor(depth * 6));
  const tierWidth = (tierIndex + 1) / 6;
  item.radialFactor = (0.012 + tierWidth * branchProfile * tierGap) * item.k;
  item.verticalFactor = 0.5 - item.h;
  item.cosAngle = Math.cos(item.angle);
  item.sinAngle = Math.sin(item.angle);
  return item;
}

particles.forEach(prepareProjection);
ornaments.forEach(prepareProjection);
spiralLights.forEach(prepareProjection);

function project(item, metrics, cosRotation, sinRotation) {
  const cosTheta = item.cosAngle * cosRotation - item.sinAngle * sinRotation;
  const sinTheta = item.sinAngle * cosRotation + item.cosAngle * sinRotation;
  const radius = metrics.radius * item.radialFactor;
  const perspective = metrics.focal / (metrics.cameraDistance + sinTheta * radius);
  return {
    x: metrics.cx + cosTheta * radius * perspective,
    y: metrics.cy + item.verticalFactor * metrics.treeHeight * perspective,
    perspective,
  };
}

function projectSpiral(progress, metrics, rotation) {
  const radius = metrics.radius * progress * 0.985;
  const theta = progress * TAU * 3.75 + rotation;
  const z = Math.sin(theta) * radius;
  const perspective = metrics.focal / (metrics.cameraDistance + z);
  return {
    x: metrics.cx + Math.cos(theta) * radius * perspective,
    y: metrics.cy + (progress - 0.5) * metrics.treeHeight * perspective,
  };
}


let branchCacheCanvas = null;
let branchCacheKey = "";
function drawTreeBranchesToContext(targetCtx, metrics, scale) {
  // Sculpted, overlapping boughs: a readable fir silhouette instead of flat guide-lines.
  targetCtx.save();
  targetCtx.lineJoin = "round";
  targetCtx.lineCap = "round";
  const palette = [
    ["#ffe4ef", "#f18bb8", "#a94378"],
    ["#ffd7e8", "#e978aa", "#87345f"],
    ["#fff0f6", "#ee9abd", "#9c4773"],
  ];
  const tiers = 6;
  const branchCount = 13;
  for (let tier = 0; tier < tiers; tier += 1) {
    const p = (tier + 1) / tiers;
    const centerY = metrics.cy - metrics.treeHeight * 0.5 + metrics.treeHeight * (0.13 + p * 0.79);
    const width = metrics.radius * (0.12 + p * 0.83);
    const drop = (10 + p * 26) * scale;
    const depthOffset = tier % 2 ? 0.12 : 0;
    // Rear boughs first, front boughs last. Their projected widths create a rounded crown.
    for (let pass = 0; pass < 2; pass += 1) {
      for (let j = 0; j < branchCount; j += 1) {
        const angle = (j / branchCount) * TAU + (tier % 2) * 0.17 + depthOffset;
        const facing = Math.cos(angle);
        const side = Math.sin(angle);
        if ((pass === 0 && facing > 0.08) || (pass === 1 && facing <= 0.08)) continue;
        const perspective = 0.78 + (facing + 1) * 0.14;
        const reach = width * (0.72 + 0.28 * perspective);
        const x0 = metrics.cx + side * width * 0.035;
        const x1 = metrics.cx + side * reach;
        const y0 = centerY - drop * 0.30;
        const y1 = centerY + drop * (0.36 + (1 - Math.abs(side)) * 0.2);
        const tipX = x1 + side * 7 * scale;
        const tipY = y1 + drop * 0.15;
        const thick = (3.5 + p * 8.5) * scale * perspective;
        const colors = palette[(tier + j) % palette.length];
        const grad = targetCtx.createLinearGradient(x0, y0 - thick, x1, y1 + thick);
        grad.addColorStop(0, colors[0]);
        grad.addColorStop(0.48, colors[1]);
        grad.addColorStop(1, colors[2]);
        targetCtx.globalAlpha = pass === 0 ? 0.50 : 0.88;
        targetCtx.fillStyle = grad;
        targetCtx.beginPath();
        targetCtx.moveTo(x0, y0);
        targetCtx.quadraticCurveTo(
          metrics.cx + side * reach * 0.42,
          y0 + drop * 0.10,
          x1 - side * thick * 0.35,
          y1 - thick * 0.18,
        );
        targetCtx.quadraticCurveTo(tipX, tipY, x1 - side * thick * 1.45, y1 + thick * 0.62);
        targetCtx.quadraticCurveTo(
          metrics.cx + side * reach * 0.50,
          y0 + drop * 0.62,
          x0,
          y0 + thick * 0.30,
        );
        targetCtx.closePath();
        targetCtx.fill();
        if (pass === 1) {
          targetCtx.globalAlpha = 0.36;
          targetCtx.strokeStyle = "#fff3f8";
          targetCtx.lineWidth = Math.max(0.7, 1.1 * scale);
          targetCtx.beginPath();
          targetCtx.moveTo(x0, y0 - thick * 0.08);
          targetCtx.quadraticCurveTo(metrics.cx + side * reach * 0.46, y0 + drop * 0.03, x1 - side * thick, y1 - thick * 0.12);
          targetCtx.stroke();
          // Fine needle highlights make each bough read as foliage, not a flat ribbon.
          targetCtx.globalAlpha = 0.32;
          targetCtx.strokeStyle = colors[0];
          targetCtx.lineWidth = Math.max(0.55, 0.85 * scale);
          for (let needle = 1; needle <= 3; needle += 1) {
            const t = needle / 4;
            const nx = x0 + (x1 - x0) * t;
            const ny = y0 + (y1 - y0) * t;
            const spread = thick * (0.45 + t * 0.45);
            targetCtx.beginPath();
            targetCtx.moveTo(nx, ny);
            targetCtx.lineTo(nx + side * spread * 0.55 - Math.sign(side || 1) * spread * 0.42, ny + spread * 0.55);
            targetCtx.stroke();
          }
        }
      }
    }
  }
  // Soft, narrow inner core keeps the tree visually connected.
  const core = targetCtx.createLinearGradient(metrics.cx - 18 * scale, 0, metrics.cx + 18 * scale, 0);
  core.addColorStop(0, "rgba(111,39,75,.12)");
  core.addColorStop(0.5, "rgba(255,222,237,.34)");
  core.addColorStop(1, "rgba(111,39,75,.12)");
  targetCtx.globalAlpha = 0.9;
  targetCtx.fillStyle = core;
  targetCtx.fillRect(metrics.cx - 8 * scale, metrics.cy - metrics.treeHeight * 0.43, 16 * scale, metrics.treeHeight * 0.88);
  targetCtx.restore();
}


function drawTreeBranches(metrics, scale) {
  const key = [canvas.width, canvas.height, metrics.cx, metrics.cy, metrics.treeHeight, metrics.radius, scale].join(":");
  if (!branchCacheCanvas || branchCacheKey !== key) {
    branchCacheCanvas = document.createElement("canvas");
    branchCacheCanvas.width = canvas.width;
    branchCacheCanvas.height = canvas.height;
    const branchCtx = branchCacheCanvas.getContext("2d");
    branchCtx.setTransform(renderDpr, 0, 0, renderDpr, 0, 0);
    drawTreeBranchesToContext(branchCtx, metrics, scale);
    branchCacheKey = key;
  }
  ctx.drawImage(branchCacheCanvas, 0, 0, innerWidth, innerHeight);
}

function drawLightRibbon(metrics, rotation, scale) {
  if (!state.ornamentsVisible) return;
  const steps = 120;
  const strands = [
    { offset: 0, color: theme.particleColors[4], width: 1.8, alpha: 0.9 },
    { offset: 0.055, color: theme.particleColors[3], width: 0.8, alpha: 0.42 },
  ];
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let strand = 0; strand < strands.length; strand += 1) {
    const style = strands[strand];
    ctx.globalAlpha = style.alpha;
    ctx.strokeStyle = style.color;
    ctx.lineWidth = Math.max(0.55, style.width * scale);
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.beginPath();
    for (let i = 0; i <= steps; i += 1) {
      const progress = i / steps;
      const point = projectSpiral(progress, metrics, rotation + style.offset);
      if (i === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
      if (strand === 0 && i > 0 && i % 46 === 0) {
        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.fillStyle = theme.star;
        ctx.shadowBlur = 12 * scale;
        ctx.beginPath();
        ctx.arc(point.x, point.y, Math.max(0.8, 1.45 * scale), 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawStar(cx, cy, outer, inner, angle) {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outer : inner;
    const theta = -Math.PI / 2 + i * Math.PI / 5 + angle;
    const x = cx + Math.cos(theta) * r;
    const y = cy + Math.sin(theta) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawStarGlow(cx, cy, scale, elapsed) {
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = 0.5;
  let glow = ctx.createRadialGradient(cx, cy, 2 * scale, cx, cy, 58 * scale);
  glow.addColorStop(0, theme.star);
  glow.addColorStop(0.22, theme.glow);
  glow.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, 58 * scale, 0, TAU);
  ctx.fill();

  ctx.globalAlpha = 0.25;
  glow = ctx.createRadialGradient(cx, cy, 14 * scale, cx, cy, 88 * scale);
  glow.addColorStop(0, theme.glow);
  glow.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, 88 * scale, 0, TAU);
  ctx.fill();

  ctx.globalAlpha = 0.12;
  glow = ctx.createRadialGradient(cx, cy, 30 * scale, cx, cy, 118 * scale);
  glow.addColorStop(0, theme.glow);
  glow.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, 118 * scale, 0, TAU);
  ctx.fill();

  ctx.globalAlpha = 0.52;
  ctx.lineWidth = Math.max(0.6, 1.2 * scale);
  ctx.strokeStyle = theme.star;
  for (let i = 0; i < 4; i += 1) {
    const angle = i * Math.PI / 2;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const ray = ctx.createLinearGradient(cx - dx * 42 * scale, cy - dy * 42 * scale, cx + dx * 42 * scale, cy + dy * 42 * scale);
    ray.addColorStop(0, "rgba(255,255,255,0)");
    ray.addColorStop(0.5, theme.star);
    ray.addColorStop(1, "rgba(255,255,255,0)");
    ctx.strokeStyle = ray;
    ctx.beginPath();
    ctx.moveTo(cx - dx * 42 * scale, cy - dy * 42 * scale);
    ctx.lineTo(cx + dx * 42 * scale, cy + dy * 42 * scale);
    ctx.stroke();
  }
  ctx.restore();

  const breath = 1 + Math.sin(elapsed * Math.PI) * 0.03;
  const starGradient = ctx.createRadialGradient(
    cx - 6 * scale * breath,
    cy - 8 * scale * breath,
    2 * scale,
    cx,
    cy,
    26 * scale * breath,
  );
  starGradient.addColorStop(0, "#ffffff");
  starGradient.addColorStop(0.42, theme.star);
  starGradient.addColorStop(1, theme.starOutline);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(breath, breath);
  ctx.translate(-cx, -cy);
  ctx.fillStyle = starGradient;
  ctx.strokeStyle = theme.starOutline;
  ctx.lineWidth = 1.5 * scale;
  drawStar(cx, cy, 24 * scale, 10 * scale, elapsed * 0.4);
  ctx.restore();
}

function drawPhoto(photo, x, y, width, height) {
  if (!photo.image.complete) return;
  const imageRatio = photo.image.naturalWidth / photo.image.naturalHeight;
  let w = width;
  let h = width / imageRatio;
  if (h > height) {
    h = height;
    w = height * imageRatio;
  }

  ctx.fillStyle = "rgba(24,14,30,.92)";
  ctx.fillRect(x - w / 2 - 8, y - h / 2 - 8, w + 16, h + 16);

  ctx.drawImage(photo.image, x - w / 2, y - h / 2, w, h);
  ctx.strokeStyle = theme.starOutline;
  ctx.lineWidth = 2;
  ctx.strokeRect(x - w / 2 - 1, y - h / 2 - 1, w + 2, h + 2);
}

function setMode(mode) {
  state.mode = mode;
  if (mode !== "FOCUS") state.focusedPhoto = null;
  document.querySelectorAll(".mode-button").forEach((button) => {
    button.classList.toggle("active", button.dataset.mode === mode);
  });
}

function syncOrnamentLabel() {
  ornamentButton.querySelector("span").textContent =
    `彩灯：${state.ornamentsVisible ? "开启" : "关闭"}`;
}

setMode(state.mode);
syncOrnamentLabel();

function grabPhoto() {
  if (state.mode !== "SCATTER" || state.photos.length === 0) {
    gestureStatus.textContent = "请先散开并导入照片";
    return;
  }
  const cx = innerWidth / 2;
  const cy = innerHeight / 2;
  const closest = state.photos
    .map((photo) => ({
      photo,
      distance: Math.hypot(photo.screenX - cx, photo.screenY - cy),
    }))
    .sort((a, b) => a.distance - b.distance)[0];

  if (closest.distance <= Math.min(210, innerWidth * 0.25)) {
    state.focusedPhoto = closest.photo;
    setMode("FOCUS");
    gestureStatus.textContent = "已抓取照片";
  } else {
    gestureStatus.textContent = "照片靠近中央再捏合";
  }
}

function render(time) {
  if (!pageIsVisible) {
    animationFrameId = 0;
    return;
  }
  if (lastFrameTime && time - lastFrameTime < TARGET_FRAME_INTERVAL - 1) {
    animationFrameId = requestAnimationFrame(render);
    return;
  }
  const renderStartedAt = performance.now();
  const elapsed = time / 1000;
  const frameDelta = lastFrameTime
    ? Math.min(0.05, Math.max(0, time - lastFrameTime) / 1000)
    : 1 / 60;
  lastFrameTime = time;
  sampleFrameCount += 1;

  ctx.drawImage(backgroundCanvas, 0, 0, innerWidth, innerHeight);

  const starCount = Math.ceil(stars.length * adaptiveQuality);
  for (let i = 0; i < starCount; i += 1) {
    const star = stars[i];
    const pulse = 0.75 + 0.25 * Math.sin(elapsed * 0.8 + star.phase);
    ctx.globalAlpha = star.alpha * pulse;
    ctx.fillStyle = theme.snow;
    ctx.beginPath();
    ctx.arc(star.x * innerWidth, star.y * innerHeight, star.radius, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const mobileLayout = innerWidth <= 760;
  const viewScale = Math.min(innerHeight / 900, mobileLayout ? 1 : innerWidth / 1000);
  const treeHeight = Math.min(
    innerHeight * (mobileLayout ? 0.66 : 0.70),
    630 * viewScale,
  );
  const scale = treeHeight / 570;
  const metrics = {
    cx: innerWidth * 0.5,
    cy: innerHeight * (mobileLayout ? 0.405 : 0.43),
    radius: Math.min(265 * scale, innerWidth * (mobileLayout ? 0.44 : 0.42)),
    treeHeight,
    focal: 1350 * scale,
    cameraDistance: 1400 * scale,
  };
  if (state.mode === "SCATTER") {
    const targetRotation = (state.cameraX - 0.5) * Math.PI * 1.5;
    state.rotation += (targetRotation - state.rotation) * (1 - Math.exp(-1.83 * frameDelta));
  } else {
    state.rotation += 0.18 * frameDelta;
  }
  const treeRotation = elapsed * 0.32 + state.rotation;
  const cosTreeRotation = Math.cos(treeRotation);
  const sinTreeRotation = Math.sin(treeRotation);

  if (state.mode === "TREE") {
    drawTreeBranches(metrics, scale);
    const baseY = metrics.cy + metrics.treeHeight * 0.50;
    const trunkWidth = Math.max(12, 19 * scale);
    const trunkGradient = ctx.createLinearGradient(
      metrics.cx - trunkWidth,
      baseY - metrics.treeHeight * 0.16,
      metrics.cx + trunkWidth,
      baseY,
    );
    trunkGradient.addColorStop(0, "rgba(60,34,25,.04)");
    trunkGradient.addColorStop(0.5, "rgba(32,19,20,.22)");
    trunkGradient.addColorStop(1, "rgba(8,7,12,.04)");
    ctx.fillStyle = trunkGradient;
    ctx.fillRect(
      metrics.cx - trunkWidth / 2,
      baseY - metrics.treeHeight * 0.16,
      trunkWidth,
      metrics.treeHeight * 0.16,
    );

    ctx.save();
    const groundGlow = ctx.createRadialGradient(
      metrics.cx,
      baseY + 8 * scale,
      0,
      metrics.cx,
      baseY + 8 * scale,
      205 * scale,
    );
    groundGlow.addColorStop(0, `${theme.snow}38`);
    groundGlow.addColorStop(0.58, `${theme.snow}18`);
    groundGlow.addColorStop(1, `${theme.snow}00`);
    ctx.fillStyle = groundGlow;
    ctx.beginPath();
    ctx.ellipse(metrics.cx, baseY + 8 * scale, 205 * scale, 24 * scale, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    const snowLine = ctx.createLinearGradient(metrics.cx - 210 * scale, 0, metrics.cx + 210 * scale, 0);
    snowLine.addColorStop(0, "rgba(220,240,248,0)");
    snowLine.addColorStop(0.5, theme.snow);
    snowLine.addColorStop(1, "rgba(220,240,248,0)");
    ctx.globalAlpha = 0.34;
    ctx.strokeStyle = snowLine;
    ctx.lineWidth = Math.max(1, 1.2 * scale);
    ctx.beginPath();
    ctx.moveTo(metrics.cx - 185 * scale, baseY + 3 * scale);
    ctx.quadraticCurveTo(metrics.cx, baseY + 22 * scale, metrics.cx + 185 * scale, baseY + 3 * scale);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  const particleCount = Math.floor(particles.length * adaptiveQuality);
  const treeScale = state.mode === "TREE" ? scale : 1;
  ctx.globalCompositeOperation = "lighter";
  for (const [kind, layer] of particleDrawOrder) {
    const limit = Math.ceil(particleCount * layer.length / particles.length);
    for (let i = 0; i < limit; i += 1) {
      const particle = layer[i];
      let point;
      if (state.mode === "TREE") {
        point = project(particle, metrics, cosTreeRotation, sinTreeRotation);
      } else {
        point = {
          x: 150 + particle.scatterX * Math.max(0, innerWidth - 300) + Math.cos(elapsed * 0.35 + i) * 8,
          y: 90 + particle.scatterY * Math.max(0, innerHeight - 180) + Math.sin(elapsed * 0.5 + i) * 12,
          perspective: 1,
        };
      }
      if (point.x < -24 || point.x >= innerWidth + 24 || point.y < -24 || point.y >= innerHeight + 24) continue;
      const depth = 0.5 + 0.5 * Math.sin(particle.angle + treeRotation);
      const twinkle = 0.5 + 0.5 * Math.sin(particle.phase + particle.speed * elapsed);
      const visible = 0.22 + depth * 0.48;
      const gain = kind === "glint" ? 0.95 : kind === "bright" ? 0.72 : 0.42;
      const alpha = visible * particle.shine * (0.68 + twinkle * 0.32) * gain;
      if (kind === "dust") {
        const radius = Math.max(0.65, particle.size * point.perspective * treeScale * 0.78);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = theme.particleColors[particle.color];
        ctx.fillRect(point.x - radius * 0.5, point.y - radius * 0.5, radius, radius);
      } else {
        const sizeGain = kind === "glint" ? 2.5 : 1.25;
        const size = Math.max(1.4, particle.size * sizeGain * point.perspective * treeScale);
        const sprite = kind === "glint" ? glintSprites[particle.color] : particleSprites[particle.color];
        ctx.globalAlpha = alpha;
        ctx.drawImage(sprite, point.x - size / 2, point.y - size / 2, size, size);
      }
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";

  if (state.mode === "TREE") drawLightRibbon(metrics, treeRotation, scale);

  if (state.ornamentsVisible) {
    const ornamentCount = Math.ceil(ornaments.length * adaptiveQuality);
    for (let i = 0; i < ornamentCount; i += 1) {
      const ornament = ornaments[i];
      let point;
      if (state.mode === "TREE") {
        point = project(ornament, metrics, cosTreeRotation, sinTreeRotation);
      } else {
        point = {
          x: 150 + ornament.scatterX * Math.max(0, innerWidth - 300),
          y: 100 + ornament.scatterY * Math.max(0, innerHeight - 220),
          perspective: 1,
        };
      }
      const pulse = 0.75 + 0.25 * Math.sin(elapsed * 3.5 + ornament.phase);
      const sizeFactor = 0.75 + (1 - ornament.h) * 0.55;
      const r = Math.max(3, ornament.size * sizeFactor * point.perspective * scale * pulse);
      const sprites = ornamentSprites[ornament.colorIndex];
      const sprite = ornament.shape === "hex" ? sprites.hex : sprites.sphere;
      const size = r * 2.8;
      ctx.globalAlpha = 0.82 + pulse * 0.18;
      ctx.drawImage(sprite, point.x - size / 2, point.y - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
  }

  if (state.mode === "TREE" && state.ornamentsVisible) {
    const lightCount = Math.ceil(spiralLights.length * adaptiveQuality);
    for (let i = 0; i < lightCount; i += 1) {
      const light = spiralLights[i];
      const point = project(light, metrics, cosTreeRotation, sinTreeRotation);
      const pulse = 0.72 + 0.28 * Math.sin(elapsed * 4.2 + light.phase);
      const r = Math.max(1.1, 1.9 * point.perspective * scale * pulse);
      ctx.globalAlpha = 0.68 + pulse * 0.22;
      ctx.fillStyle = theme.star;
      ctx.beginPath();
      ctx.arc(point.x, point.y, r, 0, TAU);
      ctx.fill();
    }
  }

  if (state.mode === "TREE") {
    const starX = metrics.cx;
    const starY = metrics.cy - 0.50 * metrics.treeHeight;
    drawStarGlow(starX, starY, scale, elapsed);
  }

  for (const flake of snow) {
    let y = (flake.y * innerHeight + elapsed * flake.speed) % (innerHeight + 12) - 6;
    let x = (
      flake.x * innerWidth +
      elapsed * 5 +
      Math.sin(elapsed * 0.8 + flake.phase) * flake.sway
    ) % innerWidth;
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = theme.snow;
    ctx.beginPath();
    ctx.arc(x, y, flake.radius, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (recipient || sender) {
    const centerY = innerHeight - (innerWidth <= 760 ? 150 : 62);
    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = theme.star;
    ctx.font = '22px "Songti SC", "Noto Serif SC", "SimSun", serif';
    ctx.letterSpacing = "0.12em";
    ctx.fillText(
      recipient ? `${recipient}，圣诞快乐` : "圣诞快乐",
      innerWidth / 2,
      centerY,
      innerWidth - 48,
    );
    const textWidth = Math.min(220, ctx.measureText(recipient ? `${recipient}，圣诞快乐` : "圣诞快乐").width);
    const lineGradient = ctx.createLinearGradient(innerWidth / 2 - textWidth / 2, 0, innerWidth / 2 + textWidth / 2, 0);
    lineGradient.addColorStop(0, "rgba(255,255,255,0)");
    lineGradient.addColorStop(0.5, theme.starOutline);
    lineGradient.addColorStop(1, "rgba(255,255,255,0)");
    ctx.strokeStyle = lineGradient;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(innerWidth / 2 - textWidth / 2, centerY + 12);
    ctx.lineTo(innerWidth / 2 + textWidth / 2, centerY + 12);
    ctx.stroke();
    if (sender) {
      ctx.fillStyle = theme.ornaments[0];
      ctx.font = '13px "Microsoft YaHei", sans-serif';
      ctx.fillText(`—— ${sender}`, innerWidth / 2, centerY + 38, innerWidth - 48);
    }
    ctx.restore();
  }

  if (state.mode === "TREE") {
    for (const photo of state.photos) {
      const point = project(photo, metrics, cosTreeRotation, sinTreeRotation);
      drawPhoto(photo, point.x, point.y, 58, 68);
    }
  } else if (state.mode === "SCATTER") {
    state.photos.forEach((photo, index) => {
      const angle = photo.angle + elapsed * photo.speed;
      const radius = photo.orbit;
      const x = innerWidth * 0.5 + Math.cos(angle) * radius;
      const y = innerHeight * 0.5 + Math.sin(angle * 0.73 + photo.phase) * radius * 0.62;
      photo.screenX = x;
      photo.screenY = y;
      drawPhoto(photo, x, y, 78 + index * 0.1, 78);
    });
  } else if (state.mode === "FOCUS" && state.focusedPhoto) {
    drawPhoto(state.focusedPhoto, innerWidth / 2, innerHeight / 2, Math.min(430, innerWidth * 0.72), Math.min(430, innerHeight * 0.72));
  }

  const renderCost = performance.now() - renderStartedAt;
  sampleFrameTotal += renderCost;
  if (sampleFrameCount >= 30) {
    const averageRenderCost = sampleFrameTotal / sampleFrameCount;
    if (averageRenderCost > 17) adaptiveQuality = Math.max(0.42, adaptiveQuality * 0.82);
    else if (averageRenderCost < 10) adaptiveQuality = Math.min(1, adaptiveQuality + 0.05);
    sampleFrameCount = 0;
    sampleFrameTotal = 0;
  }
  animationFrameId = requestAnimationFrame(render);
}

function startRenderLoop() {
  if (!pageIsVisible || animationFrameId) return;
  animationFrameId = requestAnimationFrame(render);
}

function handleVisibilityChange() {
  pageIsVisible = !document.hidden;
  if (!pageIsVisible) {
    if (animationFrameId) cancelAnimationFrame(animationFrameId);
    animationFrameId = 0;
    lastFrameTime = 0;
    return;
  }
  lastFrameTime = 0;
  startRenderLoop();
}

document.addEventListener("visibilitychange", handleVisibilityChange);
startRenderLoop();

async function startCamera() {
  welcome.remove();

  if (!navigator.mediaDevices?.getUserMedia) {
    cameraCard.classList.add("hidden");
    gestureStatus.textContent = "当前浏览器不支持摄像头，请使用按钮或键盘";
    cameraButton.disabled = false;
    cameraButton.textContent = "重试摄像头";
    return;
  }

  const cameraRequest = ++state.cameraRequest;
  cameraButton.disabled = true;
  cameraButton.textContent = "正在开启…";
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
  } catch (error) {
    console.error("无法开启摄像头", error);
    gestureStatus.textContent = `无法开启摄像头：${error.name || "请检查权限"}`;
    cameraButton.disabled = false;
    cameraButton.textContent = "重试摄像头";
    return;
  }

  state.stream = stream;
  for (const track of stream.getTracks()) {
    track.addEventListener("ended", () => {
      if (state.stream === stream) stopCamera();
    }, { once: true });
  }
  video.srcObject = stream;
  try {
    await video.play();
  } catch (error) {
    console.error("摄像头预览播放失败", error);
    gestureStatus.textContent = "摄像头已连接，但预览无法播放；可继续使用按键";
  }

  cameraCard.classList.remove("hidden");
  state.cameraVisible = true;
  cameraButton.disabled = false;
  cameraButton.textContent = "关闭摄像头";
  gestureStatus.textContent = "摄像头已开启，正在加载手势识别…";

  try {
    await initHandLandmarker(cameraRequest);
    if (cameraRequest === state.cameraRequest && state.stream?.active) {
      gestureStatus.textContent = "手势识别已就绪，请将手掌对准镜头";
    }
  } catch (error) {
    if (cameraRequest !== state.cameraRequest) return;
    console.error("手势识别模型加载失败", error);
    const detail = error instanceof Error
      ? `${error.name}: ${error.message}`
      : String(error);
    gestureStatus.textContent = `手势识别加载失败：${detail.slice(0, 70)}`;
  }
}

function stopCamera() {
  state.cameraRequest += 1;
  state.detectionLoopRunning = false;
  const stream = state.stream;
  state.stream = null;
  stream?.getTracks().forEach((track) => track.stop());
  video.pause();
  video.srcObject = null;
  cameraCard.classList.add("hidden");
  handCtx.clearRect(0, 0, handCanvas.width, handCanvas.height);
  state.handLandmarker?.close();
  state.handLandmarker = null;
  state.lastFrameTime = 0;
  cameraButton.disabled = false;
  cameraButton.textContent = "开启摄像头";
  gestureStatus.textContent = "摄像头已关闭，可使用按钮或键盘";
}

async function initHandLandmarker(cameraRequest) {
  if (state.handLandmarker) return;
  const vision = await import("./vendor/mediapipe/vision_bundle.mjs");
  const fileset = await vision.FilesetResolver.forVisionTasks(
    new URL("./vendor/mediapipe/wasm/", import.meta.url).href,
  );
  const options = {
    baseOptions: {
      modelAssetPath: new URL(
        "./vendor/mediapipe/hand_landmarker.task",
        import.meta.url,
      ).href,
    },
    runningMode: "VIDEO",
    numHands: 2,
  };
  let landmarker;
  try {
    landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
      ...options,
      baseOptions: { ...options.baseOptions, delegate: "GPU" },
    });
  } catch (gpuError) {
    console.warn("GPU 手势识别不可用，尝试使用 CPU", gpuError);
    landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
      ...options,
      baseOptions: { ...options.baseOptions, delegate: "CPU" },
    });
  }
  if (cameraRequest !== state.cameraRequest || !state.stream?.active) {
    landmarker.close();
    return;
  }
  state.handLandmarker = landmarker;
  state.detectionLoopRunning = true;
  detectHands();
}

function isPinching(hand) {
  const dx1 = hand[4].x - hand[8].x;
  const dy1 = hand[4].y - hand[8].y;
  const dx2 = hand[4].x - hand[12].x;
  const dy2 = hand[4].y - hand[12].y;
  const thumbIndex = Math.hypot(dx1, dy1);
  const thumbMiddle = Math.hypot(dx2, dy2);
  const palm = Math.hypot(hand[9].x - hand[0].x, hand[9].y - hand[0].y);
  return Math.min(thumbIndex, thumbMiddle) / Math.max(palm, 0.001) < 0.30;
}

function recognizeHands(result) {
  if (!result.landmarks?.length) return "NONE";
  if (result.landmarks.length >= 2) {
    return result.landmarks.slice(0, 2).every(isPinching) ? "TWO_PINCH" : "TWO_HANDS";
  }

  const hand = result.landmarks[0];
  if (isPinching(hand)) return "PINCH";

  const extended = [
    hand[8].y < hand[6].y,
    hand[12].y < hand[10].y,
    hand[16].y < hand[14].y,
    hand[20].y < hand[18].y,
  ].filter(Boolean).length;

  if (extended >= 3) return "OPEN";
  if (extended === 0) return "FIST";
  return "OTHER";
}

function detectHands() {
  if (!state.detectionLoopRunning) return;
  if (!state.handLandmarker || video.readyState < 2) {
    requestAnimationFrame(detectHands);
    return;
  }
  if (video.currentTime !== state.lastFrameTime) {
    state.lastFrameTime = video.currentTime;
    let result;
    try {
      result = state.handLandmarker.detectForVideo(video, performance.now());
    } catch (error) {
      console.error("手势识别运行失败", error);
      gestureStatus.textContent = "手势识别运行失败，请刷新页面重试";
      state.detectionLoopRunning = false;
      state.handLandmarker.close();
      state.handLandmarker = null;
      return;
    }
    const gesture = recognizeHands(result);
    handCtx.clearRect(0, 0, handCanvas.width, handCanvas.height);

    if (result.landmarks?.length) {
      handCtx.fillStyle = "#f2d8ff";
      handCtx.strokeStyle = "rgba(211,170,232,.8)";
      handCtx.lineWidth = 1.5;
      for (const hand of result.landmarks) {
        for (const point of hand) {
          handCtx.beginPath();
          handCtx.arc(point.x * handCanvas.width, point.y * handCanvas.height, 3, 0, TAU);
          handCtx.fill();
        }
      }

      const hand = result.landmarks[0];
      state.cameraX = hand[9].x;
      state.cameraY = hand[9].y;
    }

    if (gesture === "OPEN") setMode("SCATTER");
    if (gesture === "FIST") setMode("TREE");
    if (gesture === "PINCH" && state.previousGesture !== "PINCH") {
      if (state.mode === "FOCUS") setMode("SCATTER");
      else grabPhoto();
    }
    if (gesture === "TWO_PINCH" && state.previousGesture !== "TWO_PINCH") {
      state.ornamentsVisible = !state.ornamentsVisible;
      syncOrnamentLabel();
    }

    const labels = {
      NONE: "未检测到手",
      OPEN: "张开手掌：星云散开",
      FIST: "握拳：聚合成树",
      PINCH: "捏合：抓取照片",
      TWO_PINCH: "双手捏合：切换彩灯",
      TWO_HANDS: "双手操作",
      OTHER: "移动手掌：旋转星云",
    };
    gestureStatus.textContent = labels[gesture];
    state.previousGesture = gesture;
  }
  if (state.detectionLoopRunning) requestAnimationFrame(detectHands);
}

startButton.addEventListener("click", startCamera);
cameraButton.addEventListener("click", () => {
  if (state.stream?.active) stopCamera();
  else startCamera();
});
noCameraButton.addEventListener("click", () => {
  welcome.remove();
  cameraCard.classList.add("hidden");
  gestureStatus.textContent = "按键模式";
});
cameraClose.addEventListener("click", () => {
  stopCamera();
});

document.querySelectorAll(".mode-button").forEach((button) => {
  button.addEventListener("click", () => setMode(button.dataset.mode));
});

photoButton.addEventListener("click", () => photoInput.click());

photoInput.addEventListener("change", () => {
  Array.from(photoInput.files).forEach((file) => {
    const image = new Image();
    image.onload = () => {
      const photo = {
        image,
        phase: random() * TAU,
        angle: random() * TAU,
        orbit: 190 + random() * 200,
        speed: (random() > 0.5 ? 1 : -1) * (0.18 + random() * 0.20),
        h: 0.20 + random() * 0.62,
        k: 0.96 + random() * 0.08,
        screenX: innerWidth / 2,
        screenY: innerHeight / 2,
      };
      prepareProjection(photo);
      state.photos.push(photo);
      photoCount.textContent = `${state.photos.length} 张照片`;
    };
    image.src = URL.createObjectURL(file);
  });
});

ornamentButton.addEventListener("click", () => {
  state.ornamentsVisible = !state.ornamentsVisible;
  syncOrnamentLabel();
});

window.addEventListener("keydown", (event) => {
  if (event.key === "1" || event.key === " ") setMode("TREE");
  if (event.key === "2" || event.key.toLowerCase() === "z") setMode("SCATTER");
  if (event.key === "3") setMode("FOCUS");
  if (event.key.toLowerCase() === "o") ornamentButton.click();
  if (event.key.toLowerCase() === "p") photoInput.click();
  if (event.key.toLowerCase() === "h") controlPanel.classList.toggle("hidden");
  if (event.key.toLowerCase() === "c") cameraClose.click();
  if (event.key.toLowerCase() === "x") {
    if (state.mode === "FOCUS") setMode("SCATTER");
    else grabPhoto();
  }
});
