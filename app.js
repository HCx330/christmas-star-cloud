const canvas = document.querySelector("#scene");
const ctx = canvas.getContext("2d");
const video = document.querySelector("#camera");
const handCanvas = document.querySelector("#handCanvas");
const handCtx = handCanvas.getContext("2d");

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

const state = {
  mode: "TREE",
  ornamentsVisible: true,
  cameraVisible: true,
  focusedPhoto: null,
  previousGesture: "",
  rotation: 0,
  cameraX: 0.5,
  cameraY: 0.5,
  photos: [],
  handLandmarker: null,
  stream: null,
  lastFrameTime: 0,
};

const TAU = Math.PI * 2;
const random = mulberry32(20261225);
const snow = Array.from({ length: 180 }, () => ({
  x: random(),
  y: random(),
  radius: 0.8 + random() * 1.8,
  speed: 8 + random() * 24,
  sway: 3 + random() * 12,
  phase: random() * TAU,
}));

const stars = Array.from({ length: 170 }, () => ({
  x: random(),
  y: random(),
  radius: 0.4 + random() * 1.2,
  alpha: 0.22 + random() * 0.5,
  phase: random() * TAU,
}));

const particles = Array.from({ length: 2800 }, () => ({
  h: Math.pow(random(), 0.82),
  angle: random() * TAU,
  k: 0.72 + random() * 0.30,
  size: 0.8 + random() * 2,
  hue: [322, 330, 337, 344, 350, 356][Math.floor(random() * 6)],
}));

const ornaments = Array.from({ length: 110 }, () => ({
  h: Math.pow(random(), 0.82),
  angle: random() * TAU,
  k: 0.94 + random() * 0.13,
  size: 5 + random() * 6,
  phase: random() * TAU,
  color: ["#ffc2dc", "#f48fb8", "#e879a8", "#fff0f6", "#ffb3ce"][Math.floor(random() * 5)],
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
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerWidth === 0 ? 1 : innerHeight * dpr);
  canvas.style.width = `${innerWidth}px`;
  canvas.style.height = `${innerHeight}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  handCanvas.width = handCanvas.clientWidth;
  handCanvas.height = handCanvas.clientHeight;
}

window.addEventListener("resize", resize);
resize();

function hsl(h, s, l) {
  return `hsl(${h} ${s}% ${l}%)`;
}

function project(h, angle, k, metrics, rotation) {
  const radius = metrics.radius * (1 - h) * k;
  const theta = angle + rotation;
  const z = Math.sin(theta) * radius;
  const perspective = metrics.focal / (metrics.cameraDistance + z);
  return {
    x: metrics.cx + Math.cos(theta) * radius * perspective,
    y: metrics.cy + (0.5 - h) * metrics.treeHeight * perspective,
    perspective,
  };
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

function drawPhoto(photo, x, y, width, height) {
  if (!photo.image.complete) return;
  const imageRatio = photo.image.naturalWidth / photo.image.naturalHeight;
  let w = width;
  let h = width / imageRatio;
  if (h > height) {
    h = height;
    w = height * imageRatio;
  }

  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.55)";
  ctx.shadowBlur = 18;
  ctx.fillStyle = "rgba(24,14,30,.92)";
  ctx.fillRect(x - w / 2 - 8, y - h / 2 - 8, w + 16, h + 16);
  ctx.restore();

  ctx.drawImage(photo.image, x - w / 2, y - h / 2, w, h);
  ctx.strokeStyle = "rgba(239,210,255,.9)";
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
  const elapsed = time / 1000;
  ctx.clearRect(0, 0, innerWidth, innerHeight);

  const gradient = ctx.createRadialGradient(
    innerWidth * 0.5,
    innerHeight * 0.43,
    20,
    innerWidth * 0.5,
    innerHeight * 0.43,
    Math.max(innerWidth, innerHeight) * 0.72,
  );
  gradient.addColorStop(0, "#351523");
  gradient.addColorStop(0.55, "#1a0b12");
  gradient.addColorStop(1, "#08060b");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, innerWidth, innerHeight);

  for (const star of stars) {
    const pulse = 0.75 + 0.25 * Math.sin(elapsed * 0.8 + star.phase);
    ctx.globalAlpha = star.alpha * pulse;
    ctx.fillStyle = "#ffe5f0";
    ctx.beginPath();
    ctx.arc(star.x * innerWidth, star.y * innerHeight, star.radius, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const scale = Math.min(innerWidth / 1000, innerHeight / 900);
  const metrics = {
    cx: innerWidth * 0.5,
    cy: innerHeight * 0.46,
    radius: 265 * scale,
    treeHeight: 570 * scale,
    focal: 1350 * scale,
    cameraDistance: 1400 * scale,
  };
  if (state.mode === "SCATTER") {
    state.rotation += ((state.cameraX - 0.5) * Math.PI * 1.5 - state.rotation) * 0.03;
  } else {
    state.rotation += 0.003;
  }
  const treeRotation = elapsed * 0.32 + state.rotation;

  for (let i = 0; i < particles.length; i += 1) {
    const particle = particles[i];
    let point;
    if (state.mode === "TREE") {
      point = project(particle.h, particle.angle, particle.k, metrics, treeRotation);
    } else {
      const seed = i * 12.9898;
      const sx = ((Math.sin(seed) * 43758.5453) % 1 + 1) % 1;
      const sy = ((Math.sin(seed * 1.8) * 43758.5453) % 1 + 1) % 1;
      point = {
        x: 150 + sx * (innerWidth - 300) + Math.cos(elapsed * 0.35 + i) * 8,
        y: 90 + sy * (innerHeight - 180) + Math.sin(elapsed * 0.5 + i) * 12,
        perspective: 1,
      };
    }
    if (point.x < 0 || point.x >= innerWidth || point.y < 0 || point.y >= innerHeight) continue;
    const depth = 0.5 + 0.5 * Math.sin(particle.angle + treeRotation);
    ctx.globalAlpha = 0.28 + depth * 0.48;
    ctx.fillStyle = hsl(particle.hue, 68, 28 + depth * 40);
    ctx.beginPath();
    ctx.arc(point.x, point.y, Math.max(0.7, particle.size * point.perspective * scale), 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (state.ornamentsVisible) {
    ornaments.forEach((ornament) => {
      let point;
      if (state.mode === "TREE") {
        point = project(ornament.h, ornament.angle, ornament.k, metrics, treeRotation);
      } else {
        const seed = ornament.phase * 31.415;
        const sx = ((Math.sin(seed) * 43758.5453) % 1 + 1) % 1;
        const sy = ((Math.sin(seed * 1.37) * 43758.5453) % 1 + 1) % 1;
        point = {
          x: 150 + sx * (innerWidth - 300),
          y: 100 + sy * (innerHeight - 220),
          perspective: 1,
        };
      }
      const pulse = 0.75 + 0.25 * Math.sin(elapsed * 3.5 + ornament.phase);
      const r = Math.max(3, ornament.size * point.perspective * scale * pulse);
      ctx.fillStyle = ornament.color;
      ctx.beginPath();
      ctx.arc(point.x, point.y, r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.9)";
      ctx.beginPath();
      ctx.arc(point.x - r * 0.28, point.y - r * 0.28, r * 0.28, 0, TAU);
      ctx.fill();
    });
  }

  if (state.mode === "TREE") {
    const starX = metrics.cx;
    const starY = metrics.cy - 0.50 * metrics.treeHeight;
    ctx.save();
    ctx.shadowColor = "#ffb5d2";
    ctx.shadowBlur = 34;
    ctx.fillStyle = "#fff0f6";
    ctx.strokeStyle = "#f4a8c3";
    ctx.lineWidth = 2;
    drawStar(starX, starY, 24 * scale, 10 * scale, elapsed * 0.4);
    ctx.restore();
  }

  for (const flake of snow) {
    let y = (flake.y * innerHeight + elapsed * flake.speed) % (innerHeight + 12) - 6;
    let x = (
      flake.x * innerWidth +
      elapsed * 5 +
      Math.sin(elapsed * 0.8 + flake.phase) * flake.sway
    ) % innerWidth;
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = "#f5d6e4";
    ctx.beginPath();
    ctx.arc(x, y, flake.radius, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (state.mode === "TREE") {
    for (const photo of state.photos) {
      const point = project(
        photo.treeH,
        photo.treeAngle,
        photo.treeK,
        metrics,
        treeRotation,
      );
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

  requestAnimationFrame(render);
}

requestAnimationFrame(render);

async function startCamera() {
  welcome.remove();

  if (!navigator.mediaDevices?.getUserMedia) {
    cameraCard.classList.add("hidden");
    gestureStatus.textContent = "当前浏览器不支持摄像头，请使用按钮或键盘";
    return;
  }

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
  cameraButton.textContent = "摄像头已开启";
  gestureStatus.textContent = "摄像头已开启，正在加载手势识别…";

  try {
    await initHandLandmarker();
    gestureStatus.textContent = "手势识别已就绪，请将手掌对准镜头";
  } catch (error) {
    console.error("手势识别模型加载失败", error);
    const detail = error instanceof Error
      ? `${error.name}: ${error.message}`
      : String(error);
    gestureStatus.textContent = `手势识别加载失败：${detail.slice(0, 70)}`;
  }
}

async function initHandLandmarker() {
  if (state.handLandmarker) return;
  const vision = await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/+esm");
  const fileset = await vision.FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm",
  );
  const options = {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
    },
    runningMode: "VIDEO",
    numHands: 2,
  };
  try {
    state.handLandmarker = await vision.HandLandmarker.createFromOptions(fileset, {
      ...options,
      baseOptions: { ...options.baseOptions, delegate: "GPU" },
    });
  } catch (gpuError) {
    console.warn("GPU 手势识别不可用，尝试使用 CPU", gpuError);
    state.handLandmarker = await vision.HandLandmarker.createFromOptions(fileset, {
      ...options,
      baseOptions: { ...options.baseOptions, delegate: "CPU" },
    });
  }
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
      ornamentButton.querySelector("span").textContent =
        `彩灯：${state.ornamentsVisible ? "开启" : "关闭"}`;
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
  requestAnimationFrame(detectHands);
}

startButton.addEventListener("click", startCamera);
cameraButton.addEventListener("click", startCamera);
noCameraButton.addEventListener("click", () => {
  welcome.remove();
  cameraCard.classList.add("hidden");
  gestureStatus.textContent = "按键模式";
});
cameraClose.addEventListener("click", () => {
  cameraCard.classList.toggle("hidden");
  state.cameraVisible = cameraCard.classList.contains("hidden") ? false : true;
});

document.querySelectorAll(".mode-button").forEach((button) => {
  button.addEventListener("click", () => setMode(button.dataset.mode));
});

photoButton.addEventListener("click", () => photoInput.click());
photoInput.addEventListener("change", () => {
  Array.from(photoInput.files).forEach((file) => {
    const image = new Image();
    image.onload = () => {
      state.photos.push({
        image,
        phase: random() * TAU,
        angle: random() * TAU,
        orbit: 190 + random() * 200,
        speed: (random() > 0.5 ? 1 : -1) * (0.18 + random() * 0.20),
        treeH: 0.20 + random() * 0.62,
        treeAngle: random() * TAU,
        treeK: 0.96 + random() * 0.08,
        screenX: innerWidth / 2,
        screenY: innerHeight / 2,
      });
      photoCount.textContent = `${state.photos.length} 张照片`;
    };
    image.src = URL.createObjectURL(file);
  });
});

ornamentButton.addEventListener("click", () => {
  state.ornamentsVisible = !state.ornamentsVisible;
  ornamentButton.querySelector("span").textContent =
    `彩灯：${state.ornamentsVisible ? "开启" : "关闭"}`;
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
