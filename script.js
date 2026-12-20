(() => {
  'use strict';

  // =========================================================
  // 1. 配色与常量
  // =========================================================
  const COLORS = [
    { name: '红', hex: '#D92D20' },
    { name: '金橙', hex: '#D97706' },
    { name: '草绿', hex: '#16A34A' },
    { name: '海蓝', hex: '#1D4ED8' },
    { name: '靛', hex: '#4338CA' },
    { name: '紫红', hex: '#A21CAF' },
    { name: '黑', hex: '#1C1C1E' }
  ];

  const GRID_MODES = [
    { key: 'tian', label: '田字格' },
    { key: 'mi', label: '米字格' },
    { key: 'box', label: '无内线方框' }
  ];

  const PRAISE_MESSAGES = [
    '写得真棒！笔顺完全正确！',
    '太厉害了！每一笔都很准确！',
    '工整又标准，给你点个赞！',
    '完全正确，继续加油！'
  ];

  const TONE_MARKS = 'āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ';
  const TONE_BASE  = 'aaaaeeeeiiiioooouuuuvvvv';
  const MAX_HISTORY = 35;

  // =========================================================
  // 2. DOM 引用
  // =========================================================
  const canvas = document.getElementById('board-canvas');
  const ctx = canvas.getContext('2d', { desynchronized: true });
  const eraserCursor = document.getElementById('eraser-cursor');
  const practiceGrid = document.getElementById('practice-grid');
  const templateCharEl = document.getElementById('template-char');
  const hintStrokeGroup = document.getElementById('hint-stroke-group');
  const pinyinDisplay = document.getElementById('pinyin-display');
  const strokeProgressEl = document.getElementById('stroke-progress');
  const feedbackBanner = document.getElementById('feedback-banner');

  const charListEl = document.getElementById('char-list');
  const btnPrev = document.getElementById('btn-prev');
  const btnNext = document.getElementById('btn-next');
  const btnSpeak = document.getElementById('btn-speak');
  const btnDictation = document.getElementById('btn-dictation');

  const toolbar = document.getElementById('toolbar');
  const toolButtons = Array.from(document.querySelectorAll('.tool-btn[data-tool]'));
  const btnColor = document.getElementById('btn-color');
  const currentColorDot = document.getElementById('current-color-dot');
  const colorPopover = document.getElementById('color-popover');
  const colorSwatchesEl = document.getElementById('color-swatches');
  const sizeSlider = document.getElementById('size-slider');
  const sizePreview = document.getElementById('size-preview');
  const sizePreviewDot = document.getElementById('size-preview-dot');
  const btnGrid = document.getElementById('btn-grid');
  const btnUndo = document.getElementById('btn-undo');
  const btnRedo = document.getElementById('btn-redo');
  const btnClear = document.getElementById('btn-clear');
  const undoClearToast = document.getElementById('undo-clear-toast');
  const btnUndoClear = document.getElementById('btn-undo-clear');

  const rangeMenuWrap = document.getElementById('range-menu-wrap');
  const btnRangeTrigger = document.getElementById('btn-range-trigger');
  const rangeTriggerText = document.getElementById('range-trigger-text');
  const rangeSheet = document.getElementById('range-sheet');
  const gradePillsEl = document.getElementById('grade-pills');
  const lessonStartSel = document.getElementById('lesson-start');
  const lessonEndSel = document.getElementById('lesson-end');
  const rangeCountEl = document.getElementById('range-count');
  const btnCloseRange = document.getElementById('btn-close-range');

  // =========================================================
  // 3. 应用状态
  // =========================================================
  const state = {
    tool: 'brush', // 'brush' | 'marker' | 'eraser'
    lastDrawTool: 'brush',
    colorIndex: 6, // 黑
    sizeScale: 1,
    gridModeIndex: 0, // 0: tian, 1: mi, 2: box
    dictationMode: false,

    colorPopoverOpen: false,
    rangeSheetOpen: false,
    activePointerId: null,
    dpr: 1,
    width: 0,
    height: 0,
    boardScale: 800,

    // 数据与选字状态
    allItems: [],
    grades: [],
    lessonsByGrade: {},
    strokeMap: {},
    selectedGrade: '',
    startLessonIdx: 0,
    endLessonIdx: 0,
    filteredItems: [],
    currentIndex: 0,
    completedSet: new Set(),

    // 笔画历史与笔顺侦测
    undoStack: [], // 每项：{ snapshot, matchedCount, offsetX, offsetY, offsetSamples }
    redoStack: [],
    preStrokeSnapshot: null,
    currentStrokeRawPts: [],
    matchedCount: 0,
    acceptedStrokes: [],
    dictationOffsetX: 0,
    dictationOffsetY: 0,
    dictationOffsetSamples: 0,
    charCompleted: false,
    revertTimerId: null,

    // 清空撤销 / 反馈 / 音频
    clearSnapshot: null,
    undoClearTimerId: null,
    sizePreviewTimerId: null,
    feedbackTimerId: null,
    hintTimerId: null,
    currentAudio: null,
    audioQueue: []
  };

  function getCurrentColor() {
    return COLORS[state.colorIndex].hex;
  }

  function getCurrentItem() {
    return state.filteredItems[state.currentIndex] || null;
  }

  function getCurrentStrokeData() {
    const item = getCurrentItem();
    return item ? state.strokeMap[item.char] || null : null;
  }

  function getStrokeMetrics() {
    const s = state.boardScale;
    const scale = state.sizeScale;
    const clamp = (val, min, max) => Math.max(min, Math.min(max, val));
    const eraserScale = 0.72 + (scale - 0.4) * 0.46;
    return {
      brushMin: clamp(s * 0.0068, 3.5, 10) * scale,
      brushMax: clamp(s * 0.04, 22, 46) * scale,
      markerWidth: clamp(s * 0.034, 18, 40) * scale,
      eraserWidth: clamp(s * 0.095, 52, 110) * eraserScale
    };
  }

  // =========================================================
  // 4. 画布快照、撤销上一笔与重做
  // =========================================================
  function captureCanvasSnapshot() {
    const snap = document.createElement('canvas');
    snap.width = canvas.width;
    snap.height = canvas.height;
    const sctx = snap.getContext('2d');
    sctx.drawImage(canvas, 0, 0);
    return {
      canvas: snap,
      width: state.width,
      height: state.height
    };
  }

  function restoreCanvasSnapshot(snapObj) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();

    if (!snapObj) return;
    const offsetX = Math.round((state.width - snapObj.width) * 0.5);
    const offsetY = Math.round((state.height - snapObj.height) * 0.5);
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(
      snapObj.canvas,
      0,
      0,
      snapObj.canvas.width,
      snapObj.canvas.height,
      offsetX,
      offsetY,
      snapObj.width,
      snapObj.height
    );
    ctx.restore();
  }

  function resetStrokeHistory() {
    if (state.revertTimerId !== null) {
      clearTimeout(state.revertTimerId);
      state.revertTimerId = null;
    }
    state.undoStack = [
      {
        snapshot: captureCanvasSnapshot(),
        matchedCount: 0,
        acceptedStrokes: [],
        offsetX: 0,
        offsetY: 0,
        offsetSamples: 0,
        charCompleted: false
      }
    ];
    state.redoStack = [];
    state.matchedCount = 0;
    state.acceptedStrokes = [];
    state.dictationOffsetX = 0;
    state.dictationOffsetY = 0;
    state.dictationOffsetSamples = 0;
    state.charCompleted = false;
    updateHistoryButtons();
    updateCharHeader();
  }

  function pushHistoryState() {
    state.undoStack.push({
      snapshot: captureCanvasSnapshot(),
      matchedCount: state.matchedCount,
      acceptedStrokes: state.acceptedStrokes.slice(),
      offsetX: state.dictationOffsetX,
      offsetY: state.dictationOffsetY,
      offsetSamples: state.dictationOffsetSamples,
      charCompleted: state.charCompleted
    });
    if (state.undoStack.length > MAX_HISTORY) {
      state.undoStack.shift();
    }
    state.redoStack = [];
    updateHistoryButtons();
  }

  function applyHistoryEntry(entry) {
    restoreCanvasSnapshot(entry.snapshot);
    state.matchedCount = entry.matchedCount;
    state.acceptedStrokes = (entry.acceptedStrokes || []).slice();
    state.dictationOffsetX = entry.offsetX;
    state.dictationOffsetY = entry.offsetY;
    state.dictationOffsetSamples = entry.offsetSamples;
    state.charCompleted = entry.charCompleted;
    practiceGrid.classList.toggle('is-celebrate', state.charCompleted);
    updateHistoryButtons();
    updateCharHeader();
  }

  function undoStroke() {
    if (state.undoStack.length <= 1) return;
    closePopovers();
    dismissUndoClearToast();
    clearHintAnimation();
    const current = state.undoStack.pop();
    state.redoStack.push(current);
    applyHistoryEntry(state.undoStack[state.undoStack.length - 1]);
  }

  function redoStroke() {
    if (state.redoStack.length === 0) return;
    closePopovers();
    dismissUndoClearToast();
    clearHintAnimation();
    const next = state.redoStack.pop();
    state.undoStack.push(next);
    applyHistoryEntry(next);
  }

  function updateHistoryButtons() {
    btnUndo.disabled = state.undoStack.length <= 1;
    btnRedo.disabled = state.redoStack.length === 0;
  }

  // =========================================================
  // 5. 画布 Retina 与屏幕旋转适配
  // =========================================================
  function resizeCanvas(preserveContent = true) {
    const newWidth = Math.max(1, window.innerWidth);
    const newHeight = Math.max(1, window.innerHeight);
    const newDpr = Math.min(window.devicePixelRatio || 1, 3);

    if (
      preserveContent &&
      state.width === newWidth &&
      state.height === newHeight &&
      state.dpr === newDpr
    ) {
      return;
    }

    let backup = null;
    if (preserveContent && canvas.width > 0 && canvas.height > 0 && state.width > 0) {
      backup = captureCanvasSnapshot();
    }

    state.width = newWidth;
    state.height = newHeight;
    state.dpr = newDpr;
    state.boardScale = Math.min(newWidth, newHeight);

    canvas.width = Math.round(newWidth * newDpr);
    canvas.height = Math.round(newHeight * newDpr);
    canvas.style.width = `${newWidth}px`;
    canvas.style.height = `${newHeight}px`;
    ctx.setTransform(newDpr, 0, 0, newDpr, 0, 0);

    if (backup) {
      restoreCanvasSnapshot(backup);
    }

    updateEraserCursorSize();
  }

  // =========================================================
  // 6. 毛笔物理引擎（速度 + 压感融合 + 阻尼 + 蓄墨 + 出锋 + 飞白）
  // =========================================================
  const BRISTLE_COUNT = 11;
  const brush = {
    active: false,
    pointerType: 'touch',
    vx: 0,
    vy: 0,
    tx: 0,
    ty: 0,
    lastTime: 0,
    velX: 0,
    velY: 0,
    smoothedSpeed: 0,
    currentWidth: 16,
    targetWidth: 16,
    ink: 1.0,
    hasMoved: false,
    downTime: 0,
    dwellRafId: null,
    flickRafId: null,
    bristles: []
  };

  function initBristles() {
    brush.bristles = [];
    for (let i = 0; i < BRISTLE_COUNT; i++) {
      const norm = BRISTLE_COUNT > 1 ? i / (BRISTLE_COUNT - 1) - 0.5 : 0;
      brush.bristles.push({
        offset: norm * 0.92,
        thicknessRatio: 0.22 + (1 - Math.abs(norm) * 1.4) * 0.18,
        dryThreshold: 0.25 + (1 - Math.abs(norm) * 1.65) * 0.55 + (Math.random() - 0.5) * 0.14,
        phase: Math.random() * Math.PI * 2
      });
    }
  }

  function cancelBrushAnimations() {
    if (brush.dwellRafId !== null) {
      cancelAnimationFrame(brush.dwellRafId);
      brush.dwellRafId = null;
    }
    if (brush.flickRafId !== null) {
      cancelAnimationFrame(brush.flickRafId);
      brush.flickRafId = null;
    }
  }

  function computeBrushTargetWidth(speedNorm, pressure, pointerType) {
    const { brushMin, brushMax } = getStrokeMetrics();
    const speedFactor = Math.exp(-speedNorm * 1.25);
    let factor = speedFactor;
    if (pointerType === 'pen' && pressure > 0) {
      const pressureFactor = Math.pow(Math.max(0.05, Math.min(1, pressure)), 0.8);
      factor = pressureFactor * 0.65 + speedFactor * 0.35;
    }
    return brushMin + (brushMax - brushMin) * Math.max(0, Math.min(1, factor));
  }

  function drawBrushSegment(x0, y0, x1, y1, w0, w1, speedNorm, inkLevel) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.15) return;

    const color = getCurrentColor();
    const angle = Math.atan2(dy, dx);
    const nx = -Math.sin(angle);
    const ny = Math.cos(angle);
    const feibaiStrength = Math.max(0, Math.min(1, (speedNorm - 0.72) * 0.95 + (1 - inkLevel) * 0.6));

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.fillStyle = color;
    ctx.strokeStyle = color;

    const avgW = (w0 + w1) * 0.5;
    ctx.globalAlpha = 0.08 * (1 - feibaiStrength * 0.6);
    ctx.lineWidth = avgW * 1.24;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    const coreAlpha = Math.max(0.24, 1 - feibaiStrength * 0.68);
    const r0 = Math.max(0.3, w0 * 0.5 * (1 - feibaiStrength * 0.22));
    const r1 = Math.max(0.3, w1 * 0.5 * (1 - feibaiStrength * 0.22));
    ctx.globalAlpha = coreAlpha;
    ctx.beginPath();
    ctx.arc(x0, y0, r0, angle + Math.PI * 0.5, angle - Math.PI * 0.5, false);
    ctx.arc(x1, y1, r1, angle - Math.PI * 0.5, angle + Math.PI * 0.5, false);
    ctx.closePath();
    ctx.fill();

    for (let b = 0; b < brush.bristles.length; b++) {
      const bristle = brush.bristles[b];
      const jitter = Math.sin(bristle.phase + dist * 0.15 + x1 * 0.04) * 0.12;
      const keepProb = bristle.dryThreshold + jitter;
      if (feibaiStrength > 0.15 && feibaiStrength > keepProb) continue;

      const bAlpha = Math.max(0.32, Math.min(0.95, 0.92 - feibaiStrength * 0.4 + jitter));
      const bw = Math.max(0.9, avgW * bristle.thicknessRatio);
      const off0 = w0 * bristle.offset;
      const off1 = w1 * bristle.offset;

      ctx.globalAlpha = bAlpha;
      ctx.lineWidth = bw;
      ctx.beginPath();
      ctx.moveTo(x0 + nx * off0, y0 + ny * off0);
      ctx.lineTo(x1 + nx * off1, y1 + ny * off1);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawInkDot(x, y, diameter, alpha = 1) {
    const color = getCurrentColor();
    const r = diameter * 0.5;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.08 * alpha;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function startBrushStroke(e) {
    cancelBrushAnimations();
    initBristles();

    const { brushMin, brushMax } = getStrokeMetrics();
    const now = e.timeStamp || performance.now();
    const startW =
      e.pointerType === 'pen' && e.pressure > 0
        ? computeBrushTargetWidth(0.25, e.pressure, 'pen')
        : brushMin + (brushMax - brushMin) * 0.58;

    brush.active = true;
    brush.pointerType = e.pointerType || 'touch';
    brush.vx = e.clientX;
    brush.vy = e.clientY;
    brush.tx = e.clientX;
    brush.ty = e.clientY;
    brush.lastTime = now;
    brush.velX = 0;
    brush.velY = 0;
    brush.smoothedSpeed = 0.15;
    brush.currentWidth = startW;
    brush.targetWidth = startW;
    brush.ink = 1.0;
    brush.hasMoved = false;
    brush.downTime = performance.now();

    drawInkDot(brush.vx, brush.vy, startW, 0.96);

    const dwellStep = () => {
      if (!brush.active || brush.hasMoved) {
        brush.dwellRafId = null;
        return;
      }
      const elapsed = performance.now() - brush.downTime;
      const maxDwellW = Math.min(brushMax * 1.04, startW * 1.28);
      const progress = Math.min(1, elapsed / 240);
      const nextW = startW + (maxDwellW - startW) * (1 - Math.pow(1 - progress, 2));
      if (nextW > brush.currentWidth + 0.15) {
        brush.currentWidth = nextW;
        drawInkDot(brush.vx, brush.vy, nextW, 0.85);
      }
      if (progress < 1) {
        brush.dwellRafId = requestAnimationFrame(dwellStep);
      } else {
        brush.dwellRafId = null;
      }
    };
    brush.dwellRafId = requestAnimationFrame(dwellStep);
  }

  function moveBrushStroke(e) {
    if (!brush.active) return;
    const now = e.timeStamp || performance.now();
    const dt = Math.max(4, now - brush.lastTime);
    const px = e.clientX;
    const py = e.clientY;

    const rawDist = Math.hypot(px - brush.tx, py - brush.ty);
    if (rawDist > 2) brush.hasMoved = true;

    const speedPxPerMs = rawDist / dt;
    const speedNorm = (speedPxPerMs / (state.boardScale / 800)) * 0.95;
    brush.smoothedSpeed = brush.smoothedSpeed * 0.72 + speedNorm * 0.28;

    const spring = Math.max(0.28, Math.min(0.62, 0.34 + brush.smoothedSpeed * 0.14));
    const prevVx = brush.vx;
    const prevVy = brush.vy;
    brush.vx += (px - brush.vx) * spring;
    brush.vy += (py - brush.vy) * spring;

    const segDx = brush.vx - prevVx;
    const segDy = brush.vy - prevVy;
    brush.velX = brush.velX * 0.55 + (segDx / dt) * 16 * 0.45;
    brush.velY = brush.velY * 0.55 + (segDy / dt) * 16 * 0.45;

    const moveRatio = Math.hypot(segDx, segDy) / state.boardScale;
    if (brush.smoothedSpeed > 0.65) {
      brush.ink = Math.max(0.22, brush.ink - moveRatio * 0.55 * brush.smoothedSpeed);
    } else {
      brush.ink = Math.min(1.0, brush.ink + 0.012);
    }

    brush.targetWidth = computeBrushTargetWidth(brush.smoothedSpeed, e.pressure, brush.pointerType);
    const prevW = brush.currentWidth;
    brush.currentWidth = prevW + (brush.targetWidth - prevW) * 0.32;

    drawBrushSegment(prevVx, prevVy, brush.vx, brush.vy, prevW, brush.currentWidth, brush.smoothedSpeed, brush.ink);

    brush.tx = px;
    brush.ty = py;
    brush.lastTime = now;
  }

  function endBrushStroke(onFlickDone) {
    if (!brush.active) {
      if (onFlickDone) onFlickDone();
      return;
    }
    brush.active = false;
    if (brush.dwellRafId !== null) {
      cancelAnimationFrame(brush.dwellRafId);
      brush.dwellRafId = null;
    }

    const speedMag = Math.hypot(brush.velX, brush.velY);
    if (!brush.hasMoved || speedMag < 2.2) {
      if (onFlickDone) onFlickDone();
      return;
    }

    let frame = 0;
    const totalFrames = speedMag > 10 ? 5 : 4;
    let fx = brush.vx;
    let fy = brush.vy;
    let fw = brush.currentWidth;
    let vx = brush.velX * 0.68;
    let vy = brush.velY * 0.68;
    const baseSpeed = Math.max(1.0, brush.smoothedSpeed);

    const flickStep = () => {
      frame += 1;
      const t = frame / totalFrames;
      const nextX = fx + vx;
      const nextY = fy + vy;
      const nextW = Math.max(1.2, fw * (1 - 0.42 * (0.6 + t * 0.4)));
      drawBrushSegment(fx, fy, nextX, nextY, fw, nextW, baseSpeed + t * 0.8, Math.max(0.2, brush.ink - t * 0.25));
      fx = nextX;
      fy = nextY;
      fw = nextW;
      vx *= 0.68;
      vy *= 0.68;

      if (frame < totalFrames && fw > 1.3) {
        brush.flickRafId = requestAnimationFrame(flickStep);
      } else {
        brush.flickRafId = null;
        if (onFlickDone) onFlickDone();
      }
    };
    brush.flickRafId = requestAnimationFrame(flickStep);
  }

  // =========================================================
  // 7. 马克笔与橡皮擦
  // =========================================================
  const simpleStroke = { active: false, points: [] };

  function startSimpleStroke(e) {
    simpleStroke.active = true;
    const pt = { x: e.clientX, y: e.clientY };
    simpleStroke.points = [pt];

    const isEraser = state.tool === 'eraser';
    const { markerWidth, eraserWidth } = getStrokeMetrics();
    const width = isEraser ? eraserWidth : markerWidth;

    ctx.save();
    ctx.globalCompositeOperation = isEraser ? 'destination-out' : 'source-over';
    ctx.fillStyle = isEraser ? '#000000' : getCurrentColor();
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, width * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (isEraser) showEraserCursor(pt.x, pt.y);
  }

  function moveSimpleStroke(e) {
    if (!simpleStroke.active) return;
    const pt = { x: e.clientX, y: e.clientY };
    const pts = simpleStroke.points;
    const last = pts[pts.length - 1];
    if (Math.hypot(pt.x - last.x, pt.y - last.y) < 0.8) return;

    pts.push(pt);
    const isEraser = state.tool === 'eraser';
    const { markerWidth, eraserWidth } = getStrokeMetrics();
    const width = isEraser ? eraserWidth : markerWidth;

    ctx.save();
    ctx.globalCompositeOperation = isEraser ? 'destination-out' : 'source-over';
    ctx.strokeStyle = isEraser ? '#000000' : getCurrentColor();
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    if (pts.length === 2) {
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
    } else {
      const p0 = pts[pts.length - 3];
      const p1 = pts[pts.length - 2];
      const p2 = pts[pts.length - 1];
      ctx.moveTo((p0.x + p1.x) * 0.5, (p0.y + p1.y) * 0.5);
      ctx.quadraticCurveTo(p1.x, p1.y, (p1.x + p2.x) * 0.5, (p1.y + p2.y) * 0.5);
    }
    ctx.stroke();
    ctx.restore();

    if (isEraser) showEraserCursor(pt.x, pt.y);
  }

  function endSimpleStroke() {
    if (!simpleStroke.active) return;
    const pts = simpleStroke.points;
    if (pts.length >= 3) {
      const p1 = pts[pts.length - 2];
      const p2 = pts[pts.length - 1];
      const isEraser = state.tool === 'eraser';
      const { markerWidth, eraserWidth } = getStrokeMetrics();
      ctx.save();
      ctx.globalCompositeOperation = isEraser ? 'destination-out' : 'source-over';
      ctx.strokeStyle = isEraser ? '#000000' : getCurrentColor();
      ctx.lineWidth = isEraser ? eraserWidth : markerWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo((p1.x + p2.x) * 0.5, (p1.y + p2.y) * 0.5);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.restore();
    }
    simpleStroke.active = false;
    simpleStroke.points = [];
    hideEraserCursor();
  }

  function updateEraserCursorSize() {
    const { eraserWidth } = getStrokeMetrics();
    eraserCursor.style.width = `${eraserWidth}px`;
    eraserCursor.style.height = `${eraserWidth}px`;
  }

  function showEraserCursor(x, y) {
    const { eraserWidth } = getStrokeMetrics();
    eraserCursor.style.transform = `translate3d(${x - eraserWidth * 0.5}px, ${y - eraserWidth * 0.5}px, 0)`;
    eraserCursor.classList.add('is-visible');
  }

  function hideEraserCursor() {
    eraserCursor.classList.remove('is-visible');
  }

  // =========================================================
  // 8. 笔顺侦测引擎（Make Me a Hanzi 中心轨迹比对 + 错误诊断 + 动画提示）
  // =========================================================
  function polylineLength(pts) {
    let len = 0;
    for (let i = 1; i < pts.length; i++) {
      len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    }
    return len;
  }

  function resamplePolyline(pts, n = 16) {
    if (!pts || pts.length === 0) return [];
    if (pts.length === 1) return Array.from({ length: n }, () => [pts[0][0], pts[0][1]]);
    const total = polylineLength(pts);
    if (total < 1e-3) return Array.from({ length: n }, () => [pts[0][0], pts[0][1]]);

    const res = [[pts[0][0], pts[0][1]]];
    const step = total / (n - 1);
    let acc = 0;
    let i = 1;
    let prev = pts[0];

    while (i < pts.length && res.length < n) {
      const curr = pts[i];
      const seg = Math.hypot(curr[0] - prev[0], curr[1] - prev[1]);
      if (acc + seg >= step) {
        const t = seg > 0 ? (step - acc) / seg : 0;
        const nx = prev[0] + (curr[0] - prev[0]) * t;
        const ny = prev[1] + (curr[1] - prev[1]) * t;
        res.push([nx, ny]);
        prev = [nx, ny];
        acc = 0;
      } else {
        acc += seg;
        prev = curr;
        i += 1;
      }
    }
    while (res.length < n) {
      res.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
    }
    return res;
  }

  function avgPointDistance(a, b, reverseA = false) {
    const n = a.length;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const pa = reverseA ? a[n - 1 - i] : a[i];
      const pb = b[i];
      sum += Math.hypot(pa[0] - pb[0], pa[1] - pb[1]);
    }
    return sum / n;
  }

  function describeDirection(tPts) {
    const start = tPts[0];
    const end = tPts[tPts.length - 1];
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    if (absX > absY * 1.8) return dx >= 0 ? '从左往右' : '从右往左';
    if (absY > absX * 1.8) return dy >= 0 ? '从上往下' : '从下往上';
    if (dx >= 0 && dy >= 0) return '从左上往右下';
    if (dx < 0 && dy >= 0) return '从右上往左下';
    if (dx >= 0 && dy < 0) return '从左下往右上';
    return '从右下往左上';
  }

  function describePositionError(uStart, tStart) {
    const dx = uStart[0] - tStart[0];
    const dy = uStart[1] - tStart[1];
    if (Math.abs(dx) > Math.abs(dy)) {
      return dx < 0 ? '偏左' : '偏右';
    }
    return dy < 0 ? '偏上' : '偏下';
  }

  function evaluateStrokeAgainstTarget(uResampled, uLen, targetMedian, isDictation) {
    const tResampled = resamplePolyline(targetMedian, 16);
    const tLen = polylineLength(targetMedian);
    const tolScale = isDictation ? 1.32 : 1.0;

    const uMid = uResampled[8];
    const tMid = tResampled[8];
    const midDist = Math.hypot(uMid[0] - tMid[0], uMid[1] - tMid[1]);
    const startDist = Math.hypot(uResampled[0][0] - tResampled[0][0], uResampled[0][1] - tResampled[0][1]);
    const endDist = Math.hypot(uResampled[15][0] - tResampled[15][0], uResampled[15][1] - tResampled[15][1]);
    const fwdDist = avgPointDistance(uResampled, tResampled, false);
    const revDist = avgPointDistance(uResampled, tResampled, true);
    const lenRatio = tLen > 1 ? uLen / tLen : 1;

    // 短点（如 点）放宽方向判定
    const isDot = tLen < 125;
    let passed = false;
    if (isDot) {
      passed = midDist < 170 * tolScale && uLen < 300 * tolScale;
    } else {
      const dirOk = fwdDist <= revDist * 0.88;
      passed =
        dirOk &&
        fwdDist < 150 * tolScale &&
        startDist < 180 * tolScale &&
        endDist < 190 * tolScale &&
        lenRatio >= 0.4 &&
        lenRatio <= 2.25;
    }

    return {
      passed,
      isDot,
      fwdDist,
      revDist,
      startDist,
      endDist,
      midDist,
      lenRatio,
      tResampled,
      tLen
    };
  }

  function pointToSegmentDist(p, a, b) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-6) return Math.hypot(p[0] - a[0], p[1] - a[1]);
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
    return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
  }

  function segmentsIntersect(a, b, c, d) {
    const ccw = (p1, p2, p3) => (p3[1] - p1[1]) * (p2[0] - p1[0]) > (p2[1] - p1[1]) * (p3[0] - p1[0]);
    return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
  }

  function polylineMinDistance(p1, p2) {
    for (let i = 0; i < p1.length - 1; i++) {
      for (let j = 0; j < p2.length - 1; j++) {
        if (segmentsIntersect(p1[i], p1[i + 1], p2[j], p2[j + 1])) return 0;
      }
    }
    let minD = Infinity;
    for (let i = 0; i < p1.length; i++) {
      for (let j = 0; j < p2.length - 1; j++) {
        const d = pointToSegmentDist(p1[i], p2[j], p2[j + 1]);
        if (d < minD) minD = d;
      }
    }
    for (let i = 0; i < p2.length; i++) {
      for (let j = 0; j < p1.length - 1; j++) {
        const d = pointToSegmentDist(p2[i], p1[j], p1[j + 1]);
        if (d < minD) minD = d;
      }
    }
    return minD;
  }

  /**
   * 笔画间相离/相连拓扑检查：区分「八」与「人/入」、「儿」与「几」等形近字
   */
  function checkStrokeTopology(uResampled, expectedIdx, allMedians) {
    const tCurr = resamplePolyline(allMedians[expectedIdx], 16);
    for (let j = 0; j < state.acceptedStrokes.length && j < expectedIdx; j++) {
      const uPrev = state.acceptedStrokes[j];
      if (!uPrev) continue;
      const tPrev = resamplePolyline(allMedians[j], 16);
      const tDist = polylineMinDistance(tCurr, tPrev);
      const uDist = polylineMinDistance(uResampled, uPrev);

      if (tDist >= 130 && uDist < 42) {
        return `第 ${expectedIdx + 1} 笔和第 ${j + 1} 笔不能相连，要分开写`;
      }
      if (tDist <= 42 && uDist > 145) {
        return `第 ${expectedIdx + 1} 笔要和第 ${j + 1} 笔相连，不要分太开`;
      }
    }
    return null;
  }

  function isStrokeInsideGrid(rawPts) {
    if (!rawPts || rawPts.length === 0) return false;
    const rect = practiceGrid.getBoundingClientRect();
    const pad = rect.width * 0.16;
    let insideCount = 0;
    for (let i = 0; i < rawPts.length; i++) {
      const [x, y] = rawPts[i];
      if (
        x >= rect.left - pad &&
        x <= rect.right + pad &&
        y >= rect.top - pad &&
        y <= rect.bottom + pad
      ) {
        insideCount += 1;
      }
    }
    return insideCount / rawPts.length >= 0.5;
  }

  function clearHintAnimation() {
    if (state.hintTimerId !== null) {
      clearTimeout(state.hintTimerId);
      state.hintTimerId = null;
    }
    hintStrokeGroup.innerHTML = '';
  }

  function showStrokeHint(strokeIdx) {
    const data = getCurrentStrokeData();
    if (!data || !data.m || !data.m[strokeIdx]) return;
    clearHintAnimation();

    const ns = 'http://www.w3.org/2000/svg';

    // 1) 闪烁对应标准笔画轮廓
    if (data.s && data.s[strokeIdx]) {
      const g = document.createElementNS(ns, 'g');
      g.setAttribute('transform', 'scale(1, -1) translate(0, -900)');
      const outline = document.createElementNS(ns, 'path');
      outline.setAttribute('d', data.s[strokeIdx]);
      outline.setAttribute('class', 'hint-outline');
      g.appendChild(outline);
      hintStrokeGroup.appendChild(g);
    }

    // 2) 沿中心轨迹动画演示运笔方向
    const median = data.m[strokeIdx];
    if (median.length >= 1) {
      const d = median.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt[0]} ${pt[1]}`).join(' ');
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d);
      path.setAttribute('class', 'hint-median');
      hintStrokeGroup.appendChild(path);

      const dot = document.createElementNS(ns, 'circle');
      dot.setAttribute('cx', median[0][0]);
      dot.setAttribute('cy', median[0][1]);
      dot.setAttribute('r', '26');
      dot.setAttribute('class', 'hint-start-dot');
      hintStrokeGroup.appendChild(dot);

      try {
        const len = Math.max(40, path.getTotalLength());
        path.style.strokeDasharray = `${len}`;
        path.style.strokeDashoffset = `${len}`;
        path.getBoundingClientRect();
        path.style.transition = 'stroke-dashoffset 0.75s cubic-bezier(0.25, 0.8, 0.25, 1)';
        path.style.strokeDashoffset = '0';
      } catch (_) {}
    }

    state.hintTimerId = window.setTimeout(() => {
      clearHintAnimation();
    }, 1850);
  }

  function showFeedback(text, type = 'info', duration = 2600) {
    if (state.feedbackTimerId !== null) {
      clearTimeout(state.feedbackTimerId);
      state.feedbackTimerId = null;
    }
    feedbackBanner.textContent = text;
    feedbackBanner.className = `feedback-banner is-${type}`;
    feedbackBanner.hidden = false;

    if (duration > 0) {
      state.feedbackTimerId = window.setTimeout(() => {
        feedbackBanner.hidden = true;
        state.feedbackTimerId = null;
      }, duration);
    }
  }

  function playSuccessChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ac = new AudioCtx();
      const now = ac.currentTime;
      [523.25, 659.25, 783.99].forEach((freq, idx) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.001, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.09, now + idx * 0.08 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.24);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.26);
      });
    } catch (_) {}
  }

  function evaluateCompletedUserStroke(rawPts) {
    const data = getCurrentStrokeData();
    const item = getCurrentItem();

    // 橡皮擦、已完成、无数据、或写在格子外面：不触发笔顺报错，直接计入撤销历史
    if (
      state.tool === 'eraser' ||
      !data ||
      !data.m ||
      data.m.length === 0 ||
      state.charCompleted ||
      !isStrokeInsideGrid(rawPts)
    ) {
      pushHistoryState();
      return;
    }

    const totalStrokes = data.m.length;
    const expectedIdx = state.matchedCount;
    if (expectedIdx >= totalStrokes) {
      pushHistoryState();
      return;
    }

    const rect = practiceGrid.getBoundingClientRect();
    const normPts = rawPts.map(([x, y]) => [
      ((x - rect.left) / rect.width) * 1024 - (state.dictationMode ? state.dictationOffsetX : 0),
      ((y - rect.top) / rect.height) * 1024 - (state.dictationMode ? state.dictationOffsetY : 0)
    ]);

    const uResampled = resamplePolyline(normPts, 16);
    const uLen = polylineLength(normPts);
    const expectedEval = evaluateStrokeAgainstTarget(uResampled, uLen, data.m[expectedIdx], state.dictationMode);
    const topoError = expectedEval.passed ? checkStrokeTopology(uResampled, expectedIdx, data.m) : null;

    if (expectedEval.passed && !topoError) {
      clearHintAnimation();
      state.acceptedStrokes.push(uResampled);
      state.matchedCount += 1;

      // 听写模式下累计轻微偏移量，适应学生整体写偏一点的情况
      if (state.dictationMode) {
        const dx = uResampled[8][0] - expectedEval.tResampled[8][0];
        const dy = uResampled[8][1] - expectedEval.tResampled[8][1];
        const n = state.dictationOffsetSamples;
        state.dictationOffsetX = Math.max(-140, Math.min(140, (state.dictationOffsetX * n + dx) / (n + 1)));
        state.dictationOffsetY = Math.max(-140, Math.min(140, (state.dictationOffsetY * n + dy) / (n + 1)));
        state.dictationOffsetSamples = n + 1;
      }

      if (state.matchedCount >= totalStrokes) {
        state.charCompleted = true;
        if (item) {
          state.completedSet.add(item.id);
          renderCharList();
        }
        practiceGrid.classList.add('is-celebrate');
        const msg = PRAISE_MESSAGES[Math.floor(Math.random() * PRAISE_MESSAGES.length)];
        showFeedback(msg, 'success', 3200);
        playSuccessChime();
      } else {
        feedbackBanner.hidden = true;
      }

      pushHistoryState();
      updateCharHeader();
      return;
    }

    // 未通过：诊断具体错误原因
    let errorMsg = topoError || `第 ${expectedIdx + 1} 笔形状不太对，跟着红线再试一次`;

    // 1) 拓扑错误（如该分开却连在一起）优先直接提示
    if (topoError) {
      // 保持 topoError
    } else if (!expectedEval.isDot && expectedEval.revDist < 200 && expectedEval.revDist < expectedEval.fwdDist * 0.85) {
      const dirText = describeDirection(expectedEval.tResampled);
      errorMsg = `方向写反了：第 ${expectedIdx + 1} 笔应${dirText}写`;
    } else {
      // 2) 检查是否写成了别的笔画（笔顺错误）
      let bestOtherIdx = -1;
      let bestOtherDist = Infinity;
      for (let j = 0; j < totalStrokes; j++) {
        if (j === expectedIdx) continue;
        const ev = evaluateStrokeAgainstTarget(uResampled, uLen, data.m[j], state.dictationMode);
        if (ev.passed && ev.fwdDist < bestOtherDist) {
          bestOtherDist = ev.fwdDist;
          bestOtherIdx = j;
        }
      }

      if (bestOtherIdx !== -1 && bestOtherDist < expectedEval.fwdDist * 0.82) {
        if (bestOtherIdx > expectedIdx) {
          errorMsg = `笔顺不对：你写的是第 ${bestOtherIdx + 1} 笔，应先写第 ${expectedIdx + 1} 笔`;
        } else {
          errorMsg = `第 ${bestOtherIdx + 1} 笔已经写过了，现在应写第 ${expectedIdx + 1} 笔`;
        }
      } else if (!expectedEval.isDot && expectedEval.startDist < 220 && expectedEval.lenRatio < 0.4) {
        // 3) 笔画太短
        errorMsg = `第 ${expectedIdx + 1} 笔太短了，再写完整一点`;
      } else if (expectedEval.startDist >= 225) {
        // 4) 起笔位置偏了
        const posHint = describePositionError(uResampled[0], expectedEval.tResampled[0]);
        errorMsg = `第 ${expectedIdx + 1} 笔起笔位置${posHint}了，跟着红线再试一次`;
      }
    }

    showFeedback(errorMsg, 'error', 3000);
    showStrokeHint(expectedIdx);

    practiceGrid.classList.remove('is-shake');
    void practiceGrid.offsetWidth;
    practiceGrid.classList.add('is-shake');

    // 自动撤回错笔，让学生立即重练这一笔
    const snapToRestore = state.preStrokeSnapshot;
    if (state.revertTimerId !== null) clearTimeout(state.revertTimerId);
    state.revertTimerId = window.setTimeout(() => {
      if (snapToRestore) restoreCanvasSnapshot(snapToRestore);
      state.revertTimerId = null;
    }, 260);
  }

  // =========================================================
  // 9. Pointer Events（绘图 + 多指防误触）
  // =========================================================
  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (state.activePointerId !== null) return;
    e.preventDefault();

    closePopovers();
    dismissUndoClearToast();

    // 若上一笔正在等待自动撤回，立即完成撤回再开始新笔
    if (state.revertTimerId !== null) {
      clearTimeout(state.revertTimerId);
      state.revertTimerId = null;
      if (state.preStrokeSnapshot) restoreCanvasSnapshot(state.preStrokeSnapshot);
    }

    state.preStrokeSnapshot = captureCanvasSnapshot();
    state.currentStrokeRawPts = [[e.clientX, e.clientY]];
    state.activePointerId = e.pointerId;

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (_) {}

    if (state.tool === 'brush') {
      startBrushStroke(e);
    } else {
      startSimpleStroke(e);
    }
  }

  function onPointerMove(e) {
    if (state.tool === 'eraser' && e.pointerType === 'mouse' && state.activePointerId === null) {
      showEraserCursor(e.clientX, e.clientY);
      return;
    }
    if (e.pointerId !== state.activePointerId) return;
    e.preventDefault();

    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
    const list = events && events.length > 0 ? events : [e];

    for (let i = 0; i < list.length; i++) {
      const ev = list[i];
      state.currentStrokeRawPts.push([ev.clientX, ev.clientY]);
      if (state.tool === 'brush') {
        moveBrushStroke(ev);
      } else {
        moveSimpleStroke(ev);
      }
    }
  }

  function onPointerUpOrCancel(e) {
    if (e.pointerId !== state.activePointerId) return;
    e.preventDefault();

    try {
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    } catch (_) {}

    state.activePointerId = null;
    const rawPts = state.currentStrokeRawPts.slice();
    state.currentStrokeRawPts = [];

    if (state.tool === 'brush') {
      endBrushStroke(() => evaluateCompletedUserStroke(rawPts));
    } else {
      endSimpleStroke();
      evaluateCompletedUserStroke(rawPts);
    }
  }

  canvas.addEventListener('pointerdown', onPointerDown, { passive: false });
  canvas.addEventListener('pointermove', onPointerMove, { passive: false });
  canvas.addEventListener('pointerup', onPointerUpOrCancel, { passive: false });
  canvas.addEventListener('pointercancel', onPointerUpOrCancel, { passive: false });
  canvas.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse' && state.activePointerId === null) hideEraserCursor();
  });

  ['gesturestart', 'gesturechange', 'gestureend', 'contextmenu'].forEach((evt) => {
    document.addEventListener(evt, (e) => e.preventDefault(), { passive: false });
  });

  // =========================================================
  // 10. 拼音发音（复用 HanziQuery 音频规则）
  // =========================================================
  function pinyinToFile(py) {
    let tone = 1;
    let base = '';
    for (const c of py.normalize('NFC').toLowerCase()) {
      const i = TONE_MARKS.indexOf(c);
      if (i !== -1) {
        tone = (i % 4) + 1;
        base += TONE_BASE[i];
      } else if (/[0-5]/.test(c)) {
        tone = Number(c);
      } else if (c === 'ü') {
        base += 'v';
      } else if (c >= 'a' && c <= 'z') {
        base += c;
      }
    }
    return `audio/cmn-${base}${tone}.mp3`;
  }

  function stopAudio() {
    state.audioQueue = [];
    if (state.currentAudio) {
      state.currentAudio.pause();
      state.currentAudio = null;
    }
    btnSpeak.classList.remove('is-playing');
  }

  function playNextInQueue() {
    if (state.audioQueue.length === 0) {
      btnSpeak.classList.remove('is-playing');
      state.currentAudio = null;
      return;
    }
    const src = state.audioQueue.shift();
    const audio = new Audio(src);
    state.currentAudio = audio;
    btnSpeak.classList.add('is-playing');
    audio.addEventListener('ended', () => {
      if (state.audioQueue.length > 0) {
        window.setTimeout(playNextInQueue, 200);
      } else {
        btnSpeak.classList.remove('is-playing');
        state.currentAudio = null;
      }
    });
    audio.addEventListener('error', playNextInQueue);
    audio.play().catch(playNextInQueue);
  }

  function speakCurrentChar() {
    const data = getCurrentStrokeData();
    if (!data || !data.py || data.py.length === 0) return;
    stopAudio();
    state.audioQueue = data.py.map(pinyinToFile);
    playNextInQueue();
  }

  // =========================================================
  // 11. 选字、年级/课次范围上拉菜单与界面更新
  // =========================================================
  function parseCSV(text) {
    const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    if (lines.length < 2) return [];
    const items = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((s) => s.trim());
      if (cols.length < 4) continue;
      items.push({
        id: Number(cols[0]),
        char: cols[1],
        grade: cols[2],
        lesson: cols[3]
      });
    }
    return items;
  }

  function shortLessonNum(lessonStr) {
    const map = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
    const m = lessonStr.match(/^第(.+)课$/);
    if (!m) return lessonStr;
    const s = m[1];
    if (s.length === 1 && map[s]) return String(map[s]);
    if (s.startsWith('十') && s.length === 2 && map[s[1]]) return String(10 + map[s[1]]);
    return s;
  }

  function renderGradePills() {
    gradePillsEl.innerHTML = '';
    state.grades.forEach((g) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'grade-pill' + (g === state.selectedGrade ? ' is-selected' : '');
      btn.textContent = g.replace('年级', '年');
      btn.addEventListener('click', () => {
        if (state.selectedGrade === g) return;
        state.selectedGrade = g;
        const lessons = state.lessonsByGrade[g] || [];
        state.startLessonIdx = 0;
        state.endLessonIdx = Math.max(0, lessons.length - 1);
        renderGradePills();
        renderLessonSelects();
        applyRangeFilter();
      });
      gradePillsEl.appendChild(btn);
    });
  }

  function renderLessonSelects() {
    const lessons = state.lessonsByGrade[state.selectedGrade] || [];
    lessonStartSel.innerHTML = '';
    lessonEndSel.innerHTML = '';

    lessons.forEach((l, idx) => {
      const opt1 = document.createElement('option');
      opt1.value = String(idx);
      opt1.textContent = l;
      if (idx === state.startLessonIdx) opt1.selected = true;
      lessonStartSel.appendChild(opt1);

      const opt2 = document.createElement('option');
      opt2.value = String(idx);
      opt2.textContent = l;
      if (idx === state.endLessonIdx) opt2.selected = true;
      lessonEndSel.appendChild(opt2);
    });
  }

  function applyRangeFilter() {
    const lessons = state.lessonsByGrade[state.selectedGrade] || [];
    const allowedLessons = new Set(lessons.slice(state.startLessonIdx, state.endLessonIdx + 1));
    state.filteredItems = state.allItems.filter(
      (it) => it.grade === state.selectedGrade && allowedLessons.has(it.lesson)
    );
    state.currentIndex = 0;

    const startNum = lessons[state.startLessonIdx] ? shortLessonNum(lessons[state.startLessonIdx]) : '1';
    const endNum = lessons[state.endLessonIdx] ? shortLessonNum(lessons[state.endLessonIdx]) : '1';
    const lessonRangeLabel = startNum === endNum ? `第${startNum}课` : `${startNum}–${endNum}课`;
    rangeTriggerText.textContent = `${state.selectedGrade} · ${lessonRangeLabel}`;
    rangeCountEl.textContent = `共 ${state.filteredItems.length} 字`;

    renderCharList();
    selectCharAt(0);
  }

  function renderCharList() {
    charListEl.innerHTML = '';
    state.filteredItems.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'char-item';
      if (idx === state.currentIndex) btn.classList.add('is-active');
      if (state.completedSet.has(item.id)) btn.classList.add('is-done');
      btn.textContent = item.char;
      btn.title = `${item.char}（${item.lesson}）`;
      btn.addEventListener('click', () => {
        if (idx !== state.currentIndex) {
          selectCharAt(idx);
        }
      });
      charListEl.appendChild(btn);
    });
  }

  function scrollActiveCharIntoView() {
    const activeEl = charListEl.querySelector('.char-item.is-active');
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  function updateCharHeader() {
    const item = getCurrentItem();
    const data = getCurrentStrokeData();
    const total = data && data.m ? data.m.length : 0;

    if (state.dictationMode) {
      pinyinDisplay.textContent = '听写模式';
    } else if (data && data.py && data.py.length > 0) {
      pinyinDisplay.textContent = data.py.join(' / ');
    } else {
      pinyinDisplay.textContent = item ? item.char : '';
    }

    if (total > 0) {
      if (state.charCompleted) {
        strokeProgressEl.textContent = `已完成 ${total} 笔`;
      } else {
        strokeProgressEl.textContent = `第 ${Math.min(state.matchedCount + 1, total)} / ${total} 笔`;
      }
    } else {
      strokeProgressEl.textContent = '';
    }
  }

  function selectCharAt(index) {
    if (state.filteredItems.length === 0) return;
    const clamped = Math.max(0, Math.min(state.filteredItems.length - 1, index));
    state.currentIndex = clamped;
    const item = state.filteredItems[clamped];

    stopAudio();
    clearHintAnimation();
    dismissUndoClearToast();
    feedbackBanner.hidden = true;
    practiceGrid.classList.remove('is-celebrate', 'is-shake');

    templateCharEl.textContent = item.char;

    // 清空画布并重置笔画历史
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    resetStrokeHistory();

    btnPrev.disabled = clamped <= 0;
    btnNext.disabled = clamped >= state.filteredItems.length - 1;

    renderCharList();
    scrollActiveCharIntoView();
    updateCharHeader();

    // 听写模式下切换新字时自动朗读一次
    if (state.dictationMode) {
      speakCurrentChar();
    }
  }

  // =========================================================
  // 12. 工具栏交互（工具、颜色、粗细、格子切换、清空）
  // =========================================================
  function selectTool(tool) {
    state.tool = tool;
    if (tool === 'brush' || tool === 'marker') {
      state.lastDrawTool = tool;
    }
    document.body.classList.toggle('mode-eraser', tool === 'eraser');
    if (tool !== 'eraser') hideEraserCursor();

    toolButtons.forEach((btn) => {
      const active = btn.dataset.tool === tool;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function renderColorSwatches() {
    colorSwatchesEl.innerHTML = '';
    COLORS.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-swatch' + (idx === state.colorIndex ? ' is-selected' : '');
      btn.style.backgroundColor = item.hex;
      btn.title = item.name;
      btn.setAttribute('aria-label', item.name);
      btn.addEventListener('click', () => {
        state.colorIndex = idx;
        updateColorUI();
        if (state.tool === 'eraser') selectTool(state.lastDrawTool);
        closeColorPopover();
      });
      colorSwatchesEl.appendChild(btn);
    });
  }

  function updateColorUI() {
    currentColorDot.style.backgroundColor = getCurrentColor();
    colorSwatchesEl.querySelectorAll('.color-swatch').forEach((el, idx) => {
      el.classList.toggle('is-selected', idx === state.colorIndex);
    });
  }

  function openColorPopover() {
    closeRangeSheet();
    dismissUndoClearToast();
    state.colorPopoverOpen = true;
    colorPopover.hidden = false;
    btnColor.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => colorPopover.classList.add('is-open'));
  }

  function closeColorPopover() {
    if (!state.colorPopoverOpen) return;
    state.colorPopoverOpen = false;
    btnColor.setAttribute('aria-expanded', 'false');
    colorPopover.classList.remove('is-open');
    window.setTimeout(() => {
      if (!state.colorPopoverOpen) colorPopover.hidden = true;
    }, 200);
  }

  function openRangeSheet() {
    closeColorPopover();
    dismissUndoClearToast();
    state.rangeSheetOpen = true;
    rangeSheet.hidden = false;
    btnRangeTrigger.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => rangeSheet.classList.add('is-open'));
  }

  function closeRangeSheet() {
    if (!state.rangeSheetOpen) return;
    state.rangeSheetOpen = false;
    btnRangeTrigger.setAttribute('aria-expanded', 'false');
    rangeSheet.classList.remove('is-open');
    window.setTimeout(() => {
      if (!state.rangeSheetOpen) rangeSheet.hidden = true;
    }, 200);
  }

  function closePopovers() {
    closeColorPopover();
    closeRangeSheet();
  }

  function cycleGridMode() {
    closePopovers();
    state.gridModeIndex = (state.gridModeIndex + 1) % GRID_MODES.length;
    applyGridMode();
    showFeedback(`已切换：${GRID_MODES[state.gridModeIndex].label}`, 'info', 1400);
  }

  function applyGridMode() {
    const mode = GRID_MODES[state.gridModeIndex].key;
    practiceGrid.classList.remove('grid-tian', 'grid-mi', 'grid-box');
    practiceGrid.classList.add(`grid-${mode}`);
    btnGrid.dataset.grid = mode;
    btnGrid.title = `当前：${GRID_MODES[state.gridModeIndex].label}（点击切换）`;
  }

  function toggleDictationMode() {
    closePopovers();
    state.dictationMode = !state.dictationMode;
    document.body.classList.toggle('mode-dictation', state.dictationMode);
    btnDictation.classList.toggle('is-active', state.dictationMode);
    btnDictation.setAttribute('aria-pressed', String(state.dictationMode));

    if (state.dictationMode) {
      // 开启听写时自动清空已写的字并重置笔顺进度
      cancelBrushAnimations();
      clearHintAnimation();
      dismissUndoClearToast();
      brush.active = false;
      simpleStroke.active = false;
      state.activePointerId = null;

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();

      practiceGrid.classList.remove('is-celebrate', 'is-shake');
      resetStrokeHistory();

      showFeedback('已开启听写模式，请根据读音书写', 'info', 2000);
      speakCurrentChar();
    } else {
      updateCharHeader();
      showFeedback('已关闭听写模式', 'info', 1400);
    }
  }

  function showSizePreview() {
    closePopovers();
    dismissUndoClearToast();

    const { brushMax, markerWidth, eraserWidth } = getStrokeMetrics();
    const isEraser = state.tool === 'eraser';
    const rawDiameter = isEraser ? eraserWidth : state.tool === 'marker' ? markerWidth : brushMax * 0.72;
    const displaySize = Math.max(6, Math.min(68, rawDiameter));

    sizePreviewDot.style.width = `${displaySize}px`;
    sizePreviewDot.style.height = `${displaySize}px`;
    if (isEraser) {
      sizePreviewDot.style.backgroundColor = 'transparent';
      sizePreviewDot.style.border = '2px solid var(--eraser-ring)';
    } else {
      sizePreviewDot.style.backgroundColor = getCurrentColor();
      sizePreviewDot.style.border = 'none';
    }

    if (state.sizePreviewTimerId !== null) {
      clearTimeout(state.sizePreviewTimerId);
      state.sizePreviewTimerId = null;
    }
    sizePreview.classList.add('is-visible');
  }

  function hideSizePreview(delay = 260) {
    if (state.sizePreviewTimerId !== null) clearTimeout(state.sizePreviewTimerId);
    state.sizePreviewTimerId = window.setTimeout(() => {
      sizePreview.classList.remove('is-visible');
      state.sizePreviewTimerId = null;
    }, delay);
  }

  function dismissUndoClearToast() {
    if (state.undoClearTimerId !== null) {
      clearTimeout(state.undoClearTimerId);
      state.undoClearTimerId = null;
    }
    state.clearSnapshot = null;
    undoClearToast.classList.remove('is-visible');
    window.setTimeout(() => {
      if (!undoClearToast.classList.contains('is-visible')) undoClearToast.hidden = true;
    }, 220);
  }

  function clearBoard() {
    closePopovers();
    cancelBrushAnimations();
    clearHintAnimation();
    brush.active = false;
    simpleStroke.active = false;
    state.activePointerId = null;

    state.clearSnapshot = {
      canvasSnap: captureCanvasSnapshot(),
      undoStack: state.undoStack.slice(),
      redoStack: state.redoStack.slice(),
      matchedCount: state.matchedCount,
      acceptedStrokes: state.acceptedStrokes.slice(),
      offsetX: state.dictationOffsetX,
      offsetY: state.dictationOffsetY,
      offsetSamples: state.dictationOffsetSamples,
      charCompleted: state.charCompleted
    };

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();

    practiceGrid.classList.remove('is-celebrate', 'is-shake');
    feedbackBanner.hidden = true;
    resetStrokeHistory();

    if (navigator.vibrate) navigator.vibrate(15);
    if (state.undoClearTimerId !== null) clearTimeout(state.undoClearTimerId);

    undoClearToast.hidden = false;
    requestAnimationFrame(() => undoClearToast.classList.add('is-visible'));
    state.undoClearTimerId = window.setTimeout(() => dismissUndoClearToast(), 3000);
  }

  function undoClear() {
    if (!state.clearSnapshot) return;
    const snap = state.clearSnapshot;
    restoreCanvasSnapshot(snap.canvasSnap);
    state.undoStack = snap.undoStack;
    state.redoStack = snap.redoStack;
    state.matchedCount = snap.matchedCount;
    state.acceptedStrokes = (snap.acceptedStrokes || []).slice();
    state.dictationOffsetX = snap.offsetX;
    state.dictationOffsetY = snap.offsetY;
    state.dictationOffsetSamples = snap.offsetSamples;
    state.charCompleted = snap.charCompleted;
    practiceGrid.classList.toggle('is-celebrate', state.charCompleted);
    updateHistoryButtons();
    updateCharHeader();
    dismissUndoClearToast();
  }

  // =========================================================
  // 13. 事件绑定
  // =========================================================
  toolButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectTool(btn.dataset.tool);
      closePopovers();
    });
  });

  btnColor.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.colorPopoverOpen) closeColorPopover();
    else openColorPopover();
  });

  sizeSlider.addEventListener('input', () => {
    state.sizeScale = parseFloat(sizeSlider.value) || 1;
    updateEraserCursorSize();
    showSizePreview();
  });
  sizeSlider.addEventListener('pointerdown', showSizePreview);
  sizeSlider.addEventListener('pointerup', () => hideSizePreview(260));
  sizeSlider.addEventListener('pointercancel', () => hideSizePreview(120));
  sizeSlider.addEventListener('change', () => hideSizePreview(260));

  btnGrid.addEventListener('click', cycleGridMode);
  btnUndo.addEventListener('click', undoStroke);
  btnRedo.addEventListener('click', redoStroke);
  btnClear.addEventListener('click', clearBoard);
  btnUndoClear.addEventListener('click', undoClear);

  btnPrev.addEventListener('click', () => selectCharAt(state.currentIndex - 1));
  btnNext.addEventListener('click', () => selectCharAt(state.currentIndex + 1));
  btnSpeak.addEventListener('click', speakCurrentChar);
  btnDictation.addEventListener('click', toggleDictationMode);

  btnRangeTrigger.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.rangeSheetOpen) closeRangeSheet();
    else openRangeSheet();
  });
  btnCloseRange.addEventListener('click', closeRangeSheet);

  lessonStartSel.addEventListener('change', () => {
    state.startLessonIdx = Number(lessonStartSel.value);
    if (state.endLessonIdx < state.startLessonIdx) {
      state.endLessonIdx = state.startLessonIdx;
      lessonEndSel.value = String(state.endLessonIdx);
    }
    applyRangeFilter();
  });

  lessonEndSel.addEventListener('change', () => {
    state.endLessonIdx = Number(lessonEndSel.value);
    if (state.startLessonIdx > state.endLessonIdx) {
      state.startLessonIdx = state.endLessonIdx;
      lessonStartSel.value = String(state.startLessonIdx);
    }
    applyRangeFilter();
  });

  document.addEventListener('pointerdown', (e) => {
    if (state.colorPopoverOpen && !colorPopover.contains(e.target) && !toolbar.contains(e.target)) {
      closeColorPopover();
    }
    if (state.rangeSheetOpen && !rangeMenuWrap.contains(e.target)) {
      closeRangeSheet();
    }
  });

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    if (resizeTimer) cancelAnimationFrame(resizeTimer);
    resizeTimer = requestAnimationFrame(() => resizeCanvas(true));
  });

  // =========================================================
  // 14. 启动加载 shixie.csv 与 strokes.json
  // =========================================================
  async function init() {
    resizeCanvas(false);
    renderColorSwatches();
    updateColorUI();
    selectTool('brush');
    applyGridMode();

    try {
      const [csvText, strokesJson] = await Promise.all([
        fetch('shixie.csv').then((r) => r.text()),
        fetch('strokes.json').then((r) => r.json())
      ]);

      state.allItems = parseCSV(csvText);
      state.strokeMap = strokesJson;

      const gradeOrder = [];
      const lessonsMap = {};
      state.allItems.forEach((it) => {
        if (!lessonsMap[it.grade]) {
          lessonsMap[it.grade] = [];
          gradeOrder.push(it.grade);
        }
        if (!lessonsMap[it.grade].includes(it.lesson)) {
          lessonsMap[it.grade].push(it.lesson);
        }
      });

      state.grades = gradeOrder;
      state.lessonsByGrade = lessonsMap;
      state.selectedGrade = gradeOrder[0] || '';
      state.startLessonIdx = 0;
      state.endLessonIdx = Math.max(0, (lessonsMap[state.selectedGrade] || []).length - 1);

      renderGradePills();
      renderLessonSelects();
      applyRangeFilter();
    } catch (err) {
      console.error('Failed to load XiZi data:', err);
      showFeedback('字表加载失败，请通过网页服务器打开', 'error', 0);
    }

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
    }
  }

  init();
})();
