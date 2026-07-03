const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const presets = {
  candy: ["#34343c", "#ffffff", "#f7d6c4", "#f1aa86", "#ef5aa8", "#cf2163", "#ffec18", "#6be64c", "#36d9d5", "#348be7", "#6b16e8", "#d87972"],
  classic: ["#272832", "#ffffff", "#d9d9d9", "#efad83", "#dc4e54", "#f181b6", "#f6d64a", "#4ebc69", "#4cc7d8", "#407fd1", "#7654a8", "#87503c"],
};

const state = {
  levels: [],
  activeId: null,
  palette: [...presets.candy],
  selectedColor: 4,
  tool: "pencil",
  zoom: 1,
  pointerDown: false,
  lastCell: null,
  history: [],
  future: [],
};

const canvas = $("#editorCanvas");
const ctx = canvas.getContext("2d");
const sourceCanvas = document.createElement("canvas");
const sourceCtx = sourceCanvas.getContext("2d", { willReadFrequently: true });

function activeLevel() {
  return state.levels.find((level) => level.id === state.activeId);
}

function nextOrder() {
  return Math.max(0, ...state.levels.map((level) => Number(level.order) || 0)) + 1;
}

function levelKeyFor(order) {
  return `level_${String(order).padStart(3, "0")}`;
}

function hydrateLevel(level, index = 0) {
  const order = Number.isInteger(Number(level.order)) && Number(level.order) > 0 ? Number(level.order) : index + 1;
  return {
    ...level,
    levelId: level.levelId || levelKeyFor(order),
    order,
    difficulty: Math.max(1, Math.min(5, Number(level.difficulty) || 3)),
    spawnMode: ["weighted-random", "shuffle", "fixed-order"].includes(level.spawnMode) ? level.spawnMode : "weighted-random",
    maxActiveCarriers: Math.max(1, Math.min(100, Number(level.maxActiveCarriers) || 20)),
    carrierSpeed: Math.max(0.5, Math.min(3, Number(level.carrierSpeed) || 1)),
    traySlots: Math.max(1, Math.min(12, Number(level.traySlots) || 5)),
  };
}

function hexToRgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function rgbToLab([r, g, b]) {
  [r, g, b] = [r, g, b].map((v) => {
    v /= 255;
    return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
  });
  let x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  let y = (r * 0.2126 + g * 0.7152 + b * 0.0722);
  let z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  [x, y, z] = [x, y, z].map((v) => v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

function nearestPaletteIndex(rgb) {
  const lab = rgbToLab(rgb);
  let best = 0;
  let distance = Infinity;
  state.palette.forEach((hex, index) => {
    const target = rgbToLab(hexToRgb(hex));
    const next = (lab[0] - target[0]) ** 2 + (lab[1] - target[1]) ** 2 + (lab[2] - target[2]) ** 2;
    if (next < distance) {
      best = index;
      distance = next;
    }
  });
  return best + 1;
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function dataUrlToImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = dataUrl;
  });
}

function subjectBounds(image, threshold) {
  sourceCanvas.width = image.naturalWidth;
  sourceCanvas.height = image.naturalHeight;
  sourceCtx.clearRect(0, 0, sourceCanvas.width, sourceCanvas.height);
  sourceCtx.drawImage(image, 0, 0);
  const pixels = sourceCtx.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height).data;
  const bg = [pixels[0], pixels[1], pixels[2]];
  let minX = sourceCanvas.width, minY = sourceCanvas.height, maxX = 0, maxY = 0;
  for (let y = 0; y < sourceCanvas.height; y++) {
    for (let x = 0; x < sourceCanvas.width; x++) {
      const i = (y * sourceCanvas.width + x) * 4;
      const alpha = pixels[i + 3];
      const bgDistance = Math.hypot(pixels[i] - bg[0], pixels[i + 1] - bg[1], pixels[i + 2] - bg[2]);
      if (alpha > threshold && (alpha < 250 || bgDistance > 28)) {
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
      }
    }
  }
  if (minX > maxX) return { x: 0, y: 0, width: image.naturalWidth, height: image.naturalHeight, bg };
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1, bg };
}

function imageToGrid(image, width, height) {
  const threshold = Number($("#alphaThreshold").value);
  const scale = Number($("#subjectScale").value) / 100;
  const bounds = subjectBounds(image, threshold);
  sourceCanvas.width = width;
  sourceCanvas.height = height;
  sourceCtx.clearRect(0, 0, width, height);
  sourceCtx.imageSmoothingEnabled = true;
  sourceCtx.imageSmoothingQuality = "high";
  const factor = Math.min((width * scale) / bounds.width, (height * scale) / bounds.height);
  const drawWidth = bounds.width * factor;
  const drawHeight = bounds.height * factor;
  const drawX = (width - drawWidth) / 2;
  const drawY = (height - drawHeight) / 2;
  sourceCtx.drawImage(image, bounds.x, bounds.y, bounds.width, bounds.height, drawX, drawY, drawWidth, drawHeight);
  const pixels = sourceCtx.getImageData(0, 0, width, height).data;
  const grid = new Array(width * height).fill(0);
  const background = new Set();
  const queue = [];
  const x0 = Math.max(0, Math.floor(drawX));
  const x1 = Math.min(width - 1, Math.ceil(drawX + drawWidth) - 1);
  const y0 = Math.max(0, Math.floor(drawY));
  const y1 = Math.min(height - 1, Math.ceil(drawY + drawHeight) - 1);
  const similarToBackground = (index) => {
    const i = index * 4;
    return pixels[i + 3] > threshold && Math.hypot(
      pixels[i] - bounds.bg[0],
      pixels[i + 1] - bounds.bg[1],
      pixels[i + 2] - bounds.bg[2],
    ) < 34;
  };
  for (let x = x0; x <= x1; x++) queue.push(y0 * width + x, y1 * width + x);
  for (let y = y0; y <= y1; y++) queue.push(y * width + x0, y * width + x1);
  while (queue.length) {
    const index = queue.pop();
    if (background.has(index) || !similarToBackground(index)) continue;
    background.add(index);
    const x = index % width;
    if (x > x0) queue.push(index - 1);
    if (x < x1) queue.push(index + 1);
    if (index - width >= y0 * width) queue.push(index - width);
    if (index + width <= y1 * width + x1) queue.push(index + width);
  }
  for (let i = 0; i < grid.length; i++) {
    if (pixels[i * 4 + 3] > threshold && !background.has(i)) {
      grid[i] = nearestPaletteIndex([pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]]);
    }
  }
  return grid;
}

async function importFiles(files) {
  const valid = [...files].filter((file) => file.type.startsWith("image/"));
  if (!valid.length) return;
  toast(`正在处理 ${valid.length} 张图片…`);
  for (const file of valid) {
    const sourceDataUrl = await fileToDataUrl(file);
    const image = await dataUrlToImage(sourceDataUrl);
    const width = Number($("#gridWidth").value);
    const height = Number($("#gridHeight").value);
    const order = nextOrder();
    const level = {
      id: crypto.randomUUID(),
      levelId: levelKeyFor(order),
      order,
      difficulty: 3,
      spawnMode: "weighted-random",
      maxActiveCarriers: 20,
      carrierSpeed: 1,
      traySlots: 5,
      name: file.name.replace(/\.[^.]+$/, ""),
      width,
      height,
      grid: imageToGrid(image, width, height),
      image,
      sourceDataUrl,
      sourceName: file.name,
      updatedAt: new Date().toISOString(),
    };
    state.levels.push(level);
    state.activeId = level.id;
  }
  state.history = [];
  state.future = [];
  renderAll();
  toast(`已生成 ${valid.length} 个关卡`);
}

function drawGridTo(target, level, options = {}) {
  const { gridLines = true, cellSize = 20 } = options;
  target.width = level.width * cellSize;
  target.height = level.height * cellSize;
  const c = target.getContext("2d");
  c.fillStyle = "#f7f7f5";
  c.fillRect(0, 0, target.width, target.height);
  level.grid.forEach((value, index) => {
    if (!value) return;
    const x = index % level.width;
    const y = Math.floor(index / level.width);
    c.fillStyle = state.palette[value - 1] || "#ff00ff";
    c.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
    if (cellSize >= 10) {
      const light = c.createLinearGradient(x * cellSize, y * cellSize, x * cellSize, (y + 1) * cellSize);
      light.addColorStop(0, "rgba(255,255,255,.18)");
      light.addColorStop(1, "rgba(0,0,0,.08)");
      c.fillStyle = light;
      c.fillRect(x * cellSize + 1, y * cellSize + 1, cellSize - 2, cellSize - 2);
    }
  });
  if (gridLines) {
    c.beginPath();
    c.strokeStyle = "rgba(45,48,55,.38)";
    c.lineWidth = 1;
    for (let x = 0; x <= level.width; x++) {
      c.moveTo(x * cellSize + .5, 0); c.lineTo(x * cellSize + .5, target.height);
    }
    for (let y = 0; y <= level.height; y++) {
      c.moveTo(0, y * cellSize + .5); c.lineTo(target.width, y * cellSize + .5);
    }
    c.stroke();
  }
}

function renderCanvas() {
  const level = activeLevel();
  if (!level) return;
  const base = Math.max(8, Math.min(20, Math.floor(700 / Math.max(level.width, level.height))));
  const cellSize = Math.round(base * state.zoom);
  drawGridTo(canvas, level, { cellSize, gridLines: true });
  $("#zoomLabel").textContent = `${Math.round(state.zoom * 100)}%`;
}

function renderLevels() {
  const list = $("#levelList");
  list.innerHTML = "";
  state.levels.forEach((level) => {
    const card = document.createElement("div");
    card.className = `level-card${level.id === state.activeId ? " active" : ""}`;
    const thumb = document.createElement("canvas");
    drawGridTo(thumb, level, { gridLines: false, cellSize: 2 });
    const info = document.createElement("div");
    info.innerHTML = `<strong>${escapeHtml(level.name)}</strong><small>${level.width}×${level.height} · ${level.grid.filter(Boolean).length} 格</small>`;
    const remove = document.createElement("button");
    remove.className = "delete-level";
    remove.textContent = "×";
    remove.title = "删除关卡";
    remove.onclick = (event) => {
      event.stopPropagation();
      state.levels = state.levels.filter((item) => item.id !== level.id);
      if (state.activeId === level.id) state.activeId = state.levels[0]?.id || null;
      renderAll();
    };
    card.append(thumb, info, remove);
    card.onclick = () => {
      state.activeId = level.id;
      state.history = [];
      state.future = [];
      renderAll();
    };
    list.append(card);
  });
  $("#levelCount").textContent = `${state.levels.length} 张`;
}

function renderPalette() {
  const root = $("#palette");
  root.innerHTML = "";
  const empty = document.createElement("button");
  empty.className = `swatch empty-swatch${state.selectedColor === 0 ? " active" : ""}`;
  empty.title = "透明 / 空白";
  empty.onclick = () => { state.selectedColor = 0; renderPalette(); };
  root.append(empty);
  state.palette.forEach((hex, index) => {
    const button = document.createElement("button");
    button.className = `swatch${state.selectedColor === index + 1 ? " active" : ""}`;
    button.style.background = hex;
    button.title = `${index + 1}: ${hex}（双击修改）`;
    button.innerHTML = `<span>${index + 1}</span>`;
    button.onclick = () => { state.selectedColor = index + 1; renderPalette(); };
    button.ondblclick = () => {
      state.selectedColor = index + 1;
      renderPalette();
      $("#paletteColorInput").click();
    };
    root.append(button);
  });
  renderPaletteEditor();
}

function renderPaletteEditor() {
  const editor = $(".palette-editor");
  const colorInput = $("#paletteColorInput");
  const hexInput = $("#paletteHexInput");
  const deleteButton = $("#deleteColorButton");
  const isColor = state.selectedColor > 0 && state.selectedColor <= state.palette.length;
  editor.classList.toggle("disabled", !isColor);
  colorInput.disabled = !isColor;
  hexInput.disabled = !isColor;
  deleteButton.disabled = !isColor || state.palette.length <= 1;
  if (!isColor) {
    $("#selectedColorLabel").textContent = "透明色";
    $("#paletteEditorHint").textContent = "透明格不属于色板，不能修改";
    colorInput.value = "#ffffff";
    hexInput.value = "透明";
    return;
  }
  const color = state.palette[state.selectedColor - 1].toUpperCase();
  $("#selectedColorLabel").textContent = `颜色 ${state.selectedColor}`;
  $("#paletteEditorHint").textContent = "修改后会同步更新画布中的所有同色格子";
  colorInput.value = color;
  hexInput.value = color;
}

function updateSelectedColor(value) {
  if (state.selectedColor < 1 || state.selectedColor > state.palette.length) return;
  const normalized = value.toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(normalized)) return;
  state.palette[state.selectedColor - 1] = normalized;
  renderAll();
}

function deleteSelectedColor() {
  const colorNumber = state.selectedColor;
  if (colorNumber < 1 || colorNumber > state.palette.length || state.palette.length <= 1) return;
  const usedCount = state.levels.reduce(
    (total, level) => total + level.grid.filter((value) => value === colorNumber).length,
    0,
  );
  if (usedCount && !confirm(`颜色 ${colorNumber} 正被 ${usedCount} 个格子使用。删除后这些格子将变为空白，确定删除吗？`)) return;
  state.palette.splice(colorNumber - 1, 1);
  state.levels.forEach((level) => {
    level.grid = level.grid.map((value) => {
      if (value === colorNumber) return 0;
      return value > colorNumber ? value - 1 : value;
    });
  });
  state.selectedColor = Math.min(colorNumber, state.palette.length);
  state.history = [];
  state.future = [];
  renderAll();
  toast(`已删除颜色 ${colorNumber}`);
}

function renderStats() {
  const level = activeLevel();
  const root = $("#colorStats");
  root.innerHTML = "";
  if (!level) {
    $("#filledCount").textContent = "0 格";
    return;
  }
  const counts = new Array(state.palette.length + 1).fill(0);
  level.grid.forEach((value) => counts[value]++);
  const max = Math.max(1, ...counts.slice(1));
  counts.slice(1).forEach((count, index) => {
    if (!count) return;
    const row = document.createElement("div");
    row.className = "stat-row";
    row.innerHTML = `<i class="stat-color" style="background:${state.palette[index]}"></i><span class="stat-bar"><i style="width:${count / max * 100}%;background:${state.palette[index]}"></i></span><b>${count}</b>`;
    root.append(row);
  });
  $("#filledCount").textContent = `${level.grid.length - counts[0]} 格`;
}

function renderAll() {
  const hasLevel = Boolean(activeLevel());
  $("#emptyState").classList.toggle("hidden", hasLevel);
  $("#canvasWrap").classList.toggle("hidden", !hasLevel);
  $("#undoButton").disabled = !state.history.length;
  $("#redoButton").disabled = !state.future.length;
  $("#exportJsonButton").disabled = !hasLevel;
  $("#exportPngButton").disabled = !hasLevel;
  $("#exportAllButton").disabled = !state.levels.length;
  $("#saveProjectButton").disabled = !state.levels.length;
  if (hasLevel) {
    $("#gridWidth").value = activeLevel().width;
    $("#gridHeight").value = activeLevel().height;
    renderMetadata();
    renderCanvas();
  }
  renderLevels();
  renderPalette();
  renderStats();
  renderValidationSummary();
  saveProject();
}

function renderMetadata() {
  const level = activeLevel();
  if (!level) return;
  $("#levelName").value = level.name || "";
  $("#levelKey").value = level.levelId || "";
  $("#levelOrder").value = level.order || 1;
  $("#levelDifficulty").value = String(level.difficulty || 3);
  $("#spawnMode").value = level.spawnMode || "weighted-random";
  $("#maxActiveCarriers").value = level.maxActiveCarriers || 20;
  $("#carrierSpeed").value = String(Math.round((level.carrierSpeed || 1) * 10));
  $("#carrierSpeedValue").textContent = `${(level.carrierSpeed || 1).toFixed(1)}×`;
  $("#traySlots").value = level.traySlots || 5;
}

function saveProject() {
  const payload = {
    version: 1,
    palette: state.palette,
    activeId: state.activeId,
    levels: state.levels.map((level) => serializableLevel(level, false)),
  };
  localStorage.setItem("pixel-level-studio", JSON.stringify(payload));
}

function serializableLevel(level, includeSourceImage = false) {
  const data = {
    id: level.id,
    levelId: level.levelId,
    order: level.order,
    difficulty: level.difficulty,
    spawnMode: level.spawnMode,
    maxActiveCarriers: level.maxActiveCarriers,
    carrierSpeed: level.carrierSpeed,
    traySlots: level.traySlots,
    name: level.name,
    width: level.width,
    height: level.height,
    grid: [...level.grid],
    sourceName: level.sourceName,
    updatedAt: level.updatedAt,
  };
  if (includeSourceImage && level.sourceDataUrl) {
    data.sourceDataUrl = level.sourceDataUrl;
  }
  return data;
}

function restoreProject() {
  try {
    const saved = JSON.parse(localStorage.getItem("pixel-level-studio"));
    if (!saved?.levels?.length) return;
    state.palette = saved.palette?.length ? saved.palette : [...presets.candy];
    state.levels = saved.levels.map(hydrateLevel);
    state.activeId = state.levels.some((level) => level.id === saved.activeId) ? saved.activeId : state.levels[0].id;
  } catch {
    localStorage.removeItem("pixel-level-studio");
  }
}

function paletteFromRecord(record) {
  if (Array.isArray(record)) {
    return record
      .filter((value) => typeof value === "string")
      .map((value) => value.toLowerCase());
  }
  if (!record || typeof record !== "object") return [];
  return Object.entries(record)
    .filter(([key, value]) => Number(key) > 0 && typeof value === "string")
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([, value]) => value.toLowerCase());
}

function uniqueLevelId(preferred) {
  let safe = String(preferred || levelKeyFor(nextOrder()))
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (safe.length < 3) safe = levelKeyFor(nextOrder());
  let candidate = safe;
  let suffix = 2;
  while (state.levels.some((level) => level.levelId === candidate)) {
    candidate = `${safe}_${suffix++}`;
  }
  return candidate;
}

function remapPalette(importedPalette) {
  const mapping = [0];
  importedPalette.forEach((color) => {
    let index = state.palette.findIndex(
      (current) => current.toLowerCase() === color.toLowerCase(),
    );
    if (index < 0 && state.palette.length < 24) {
      state.palette.push(color.toLowerCase());
      index = state.palette.length - 1;
    }
    if (index < 0) {
      index = nearestPaletteIndex(hexToRgb(color)) - 1;
    }
    mapping.push(index + 1);
  });
  return mapping;
}

function internalLevelFromV2(
  data,
  importedPalette,
  sourceName,
  shouldRemap,
) {
  if (
    data?.schemaVersion !== 2
    || !data.board
    || !Number.isInteger(data.board.columns)
    || !Number.isInteger(data.board.rows)
    || !Array.isArray(data.board.cells)
    || data.board.cells.length !== data.board.columns * data.board.rows
  ) {
    throw new Error("不是有效的 Cocos V2 关卡数据");
  }
  const mapping = shouldRemap ? remapPalette(importedPalette) : null;
  const grid = data.board.cells.map((value) => {
    const color = Number(value);
    if (!Number.isInteger(color) || color < 0) return 0;
    return mapping ? mapping[color] ?? 0 : color;
  });
  const requestedOrder = Number(data.order);
  const order = Number.isInteger(requestedOrder)
    && requestedOrder > 0
    && !state.levels.some((level) => level.order === requestedOrder)
    ? requestedOrder
    : nextOrder();
  return hydrateLevel({
    id: crypto.randomUUID(),
    levelId: uniqueLevelId(data.levelId),
    order,
    name: data.name || sourceName.replace(/\.json$/i, ""),
    difficulty: Number(data.difficulty) || 3,
    spawnMode: data.gameplay?.spawnMode,
    maxActiveCarriers: data.gameplay?.maxActiveCarriers,
    carrierSpeed: data.gameplay?.carrierSpeed,
    traySlots: data.gameplay?.traySlots,
    width: data.board.columns,
    height: data.board.rows,
    grid,
    sourceName: data.metadata?.source || sourceName,
    updatedAt: data.metadata?.updatedAt || new Date().toISOString(),
  }, state.levels.length);
}

function importSingleLevel(data, sourceName) {
  const importedPalette = paletteFromRecord(data.palette);
  if (!importedPalette.length) {
    throw new Error("单关 JSON 缺少 palette");
  }
  const level = internalLevelFromV2(
    data,
    importedPalette,
    sourceName,
    true,
  );
  state.levels.push(level);
  state.activeId = level.id;
}

function replaceWithPackage(data, sourceName) {
  const paletteId = data.manifest?.paletteId;
  const importedPalette = paletteFromRecord(data.palettes?.[paletteId]);
  if (!importedPalette.length || !Array.isArray(data.levels)) {
    throw new Error("数据包缺少 palette 或 levels");
  }
  if (
    state.levels.length
    && !confirm(`导入 ${sourceName} 将替换当前项目，确定继续吗？`)
  ) {
    return false;
  }
  state.levels = [];
  state.palette = importedPalette;
  data.levels.forEach((item) => {
    const level = internalLevelFromV2(
      item,
      importedPalette,
      sourceName,
      false,
    );
    state.levels.push(level);
  });
  state.activeId = state.levels[0]?.id || null;
  return true;
}

async function replaceWithProject(data, sourceName) {
  if (data?.projectFormat !== "pixel-level-studio" || !Array.isArray(data.levels)) {
    throw new Error("不是有效的 Pixoo 项目文件");
  }
  if (
    state.levels.length
    && !confirm(`打开 ${sourceName} 将替换当前项目，确定继续吗？`)
  ) {
    return false;
  }
  state.palette = Array.isArray(data.palette) && data.palette.length
    ? data.palette.map((color) => String(color).toLowerCase())
    : [...presets.candy];
  state.levels = [];
  for (const saved of data.levels) {
    const level = hydrateLevel({
      ...saved,
      id: saved.id || crypto.randomUUID(),
      grid: Array.isArray(saved.grid) ? saved.grid.map(Number) : [],
    }, state.levels.length);
    if (saved.sourceDataUrl) {
      try {
        level.sourceDataUrl = saved.sourceDataUrl;
        level.image = await dataUrlToImage(saved.sourceDataUrl);
      } catch {
        level.sourceDataUrl = null;
      }
    }
    state.levels.push(level);
  }
  state.activeId = state.levels.some((level) => level.id === data.activeId)
    ? data.activeId
    : state.levels[0]?.id || null;
  return true;
}

async function importJsonFiles(files) {
  const valid = [...files].filter(
    (file) => file.type === "application/json" || file.name.endsWith(".json"),
  );
  if (!valid.length) return;
  let imported = 0;
  for (const file of valid) {
    try {
      const data = JSON.parse(await file.text());
      if (data.projectFormat === "pixel-level-studio") {
        if (await replaceWithProject(data, file.name)) imported++;
      } else if (Array.isArray(data.levels) && data.palettes) {
        if (replaceWithPackage(data, file.name)) imported += data.levels.length;
      } else {
        importSingleLevel(data, file.name);
        imported++;
      }
    } catch (error) {
      toast(`${file.name}：${error.message || "导入失败"}`);
    }
  }
  state.history = [];
  state.future = [];
  renderAll();
  if (imported) toast(`已导入 ${imported} 个关卡`);
}

function projectFileData() {
  return {
    projectFormat: "pixel-level-studio",
    projectVersion: 1,
    savedAt: new Date().toISOString(),
    palette: [...state.palette],
    activeId: state.activeId,
    levels: state.levels.map((level) => serializableLevel(level, true)),
  };
}

function exportProjectFile() {
  if (!state.levels.length) return;
  download(
    JSON.stringify(projectFileData(), null, 2),
    `pixoo-project-${new Date().toISOString().slice(0, 10)}.pixproject.json`,
    "application/json",
  );
}

function loadDemo() {
  const width = 32;
  const height = 32;
  const grid = new Array(width * height).fill(0);
  const set = (x, y, color) => {
    if (x >= 0 && y >= 0 && x < width && y < height) grid[y * width + x] = color;
  };
  for (let y = 5; y < 25; y++) {
    for (let x = 5; x < 27; x++) {
      const left = Math.hypot(x - 10, y - 10) < 6;
      const right = Math.hypot(x - 22, y - 10) < 6;
      const lower = y >= 9 && Math.abs(x - 16) < (26 - y) * .72;
      if (left || right || lower) set(x, y, y > 17 ? 6 : 5);
    }
  }
  const before = [...grid];
  before.forEach((value, index) => {
    if (!value) return;
    const x = index % width;
    const neighbors = [];
    if (x > 0) neighbors.push(index - 1);
    if (x < width - 1) neighbors.push(index + 1);
    if (index >= width) neighbors.push(index - width);
    if (index < before.length - width) neighbors.push(index + width);
    neighbors.forEach((next) => { if (!before[next]) grid[next] = 1; });
  });
  const level = {
    id: crypto.randomUUID(),
    levelId: levelKeyFor(nextOrder()),
    order: nextOrder(),
    difficulty: 2,
    spawnMode: "weighted-random",
    maxActiveCarriers: 16,
    carrierSpeed: 1,
    traySlots: 5,
    name: "爱心示例",
    width,
    height,
    grid,
    sourceName: "内置示例",
    updatedAt: new Date().toISOString(),
  };
  state.levels.push(level);
  state.activeId = level.id;
  state.history = [];
  state.future = [];
  renderAll();
  toast("示例已加载，可以直接绘制");
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}

function snapshot() {
  const level = activeLevel();
  if (!level) return;
  state.history.push([...level.grid]);
  if (state.history.length > 50) state.history.shift();
  state.future = [];
}

function undo() {
  const level = activeLevel();
  if (!level || !state.history.length) return;
  state.future.push([...level.grid]);
  level.grid = state.history.pop();
  renderAll();
}

function redo() {
  const level = activeLevel();
  if (!level || !state.future.length) return;
  state.history.push([...level.grid]);
  level.grid = state.future.pop();
  renderAll();
}

function eventCell(event) {
  const level = activeLevel();
  if (!level) return null;
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor((event.clientX - rect.left) / rect.width * level.width);
  const y = Math.floor((event.clientY - rect.top) / rect.height * level.height);
  if (x < 0 || y < 0 || x >= level.width || y >= level.height) return null;
  return { x, y, index: y * level.width + x };
}

function applyAt(cell) {
  const level = activeLevel();
  if (!level || !cell) return;
  if (state.tool === "picker") {
    state.selectedColor = level.grid[cell.index];
    setTool("pencil");
    renderPalette();
    return;
  }
  if (state.tool === "fill") {
    floodFill(level, cell.index, state.selectedColor);
    renderAll();
    return;
  }
  level.grid[cell.index] = state.tool === "eraser" ? 0 : state.selectedColor;
  renderCanvas();
  renderStats();
}

function floodFill(level, start, replacement) {
  const target = level.grid[start];
  if (target === replacement) return;
  const queue = [start];
  level.grid[start] = replacement;
  while (queue.length) {
    const index = queue.pop();
    const x = index % level.width;
    const candidates = [index - level.width, index + level.width];
    if (x > 0) candidates.push(index - 1);
    if (x < level.width - 1) candidates.push(index + 1);
    candidates.forEach((next) => {
      if (next >= 0 && next < level.grid.length && level.grid[next] === target) {
        level.grid[next] = replacement;
        queue.push(next);
      }
    });
  }
}

function setTool(tool) {
  state.tool = tool;
  $$(".tool").forEach((button) => button.classList.toggle("active", button.dataset.tool === tool));
  const labels = { pencil: "画笔", eraser: "橡皮", fill: "填充", picker: "吸色" };
  $("#paintStatus").textContent = `工具：${labels[tool]}`;
}

function cleanup(mutator, message) {
  const level = activeLevel();
  if (!level) return;
  snapshot();
  mutator(level);
  renderAll();
  toast(message);
}

function removeNoise(level) {
  const before = [...level.grid];
  level.grid.forEach((value, index) => {
    if (!value) return;
    const x = index % level.width;
    const neighbors = [];
    if (x > 0) neighbors.push(before[index - 1]);
    if (x < level.width - 1) neighbors.push(before[index + 1]);
    if (index >= level.width) neighbors.push(before[index - level.width]);
    if (index < before.length - level.width) neighbors.push(before[index + level.width]);
    const same = neighbors.filter((item) => item === value).length;
    if (same === 0) {
      const candidates = neighbors.filter(Boolean);
      level.grid[index] = candidates.sort((a, b) => candidates.filter(v => v === b).length - candidates.filter(v => v === a).length)[0] || 0;
    }
  });
}

function fillHoles(level) {
  const before = [...level.grid];
  before.forEach((value, index) => {
    if (value) return;
    const x = index % level.width;
    if (x === 0 || x === level.width - 1 || index < level.width || index >= before.length - level.width) return;
    const neighbors = [before[index - 1], before[index + 1], before[index - level.width], before[index + level.width]];
    const solid = neighbors.filter(Boolean);
    if (solid.length >= 3) {
      level.grid[index] = solid.sort((a, b) => solid.filter(v => v === b).length - solid.filter(v => v === a).length)[0];
    }
  });
}

function addOutline(level) {
  const before = [...level.grid];
  const outline = 1;
  before.forEach((value, index) => {
    if (!value) return;
    const x = index % level.width;
    const candidates = [];
    if (x > 0) candidates.push(index - 1);
    if (x < level.width - 1) candidates.push(index + 1);
    if (index >= level.width) candidates.push(index - level.width);
    if (index < before.length - level.width) candidates.push(index + level.width);
    candidates.forEach((next) => {
      if (!before[next]) level.grid[next] = outline;
    });
  });
}

function centerSubject(level) {
  const filled = level.grid.map((value, index) => value ? index : -1).filter((index) => index >= 0);
  if (!filled.length) return;
  const xs = filled.map((index) => index % level.width);
  const ys = filled.map((index) => Math.floor(index / level.width));
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const offsetX = Math.round((level.width - (maxX - minX + 1)) / 2 - minX);
  const offsetY = Math.round((level.height - (maxY - minY + 1)) / 2 - minY);
  const next = new Array(level.grid.length).fill(0);
  level.grid.forEach((value, index) => {
    if (!value) return;
    const x = index % level.width + offsetX;
    const y = Math.floor(index / level.width) + offsetY;
    if (x >= 0 && y >= 0 && x < level.width && y < level.height) next[y * level.width + x] = value;
  });
  level.grid = next;
}

function colorCounts(level) {
  const counts = {};
  state.palette.forEach((_, index) => {
    const count = level.grid.filter((value) => value === index + 1).length;
    if (count) counts[index + 1] = count;
  });
  return counts;
}

function contentHash(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function levelData(level, includePalette = true) {
  const data = {
    schemaVersion: 2,
    levelId: level.levelId,
    order: Number(level.order),
    name: level.name,
    difficulty: Number(level.difficulty),
    paletteId: "main",
    board: {
      columns: level.width,
      rows: level.height,
      origin: "top-left",
      indexing: "row-major",
      cells: [...level.grid],
    },
    gameplay: {
      winCondition: "fill-all",
      spawnMode: level.spawnMode,
      maxActiveCarriers: Number(level.maxActiveCarriers),
      carrierSpeed: Number(level.carrierSpeed),
      traySlots: Number(level.traySlots),
      targetCounts: colorCounts(level),
    },
    metadata: {
      source: level.sourceName,
      updatedAt: level.updatedAt || new Date().toISOString(),
    },
  };
  if (includePalette) data.palette = { 0: null, ...Object.fromEntries(state.palette.map((color, index) => [index + 1, color])) };
  data.contentHash = contentHash({
    schemaVersion: data.schemaVersion,
    levelId: data.levelId,
    order: data.order,
    difficulty: data.difficulty,
    paletteId: data.paletteId,
    palette: includePalette ? data.palette : undefined,
    board: data.board,
    gameplay: data.gameplay,
  });
  return data;
}

function validateLevel(level) {
  const errors = [];
  const warnings = [];
  if (!/^[a-z0-9][a-z0-9_-]{2,47}$/.test(level.levelId || "")) errors.push("稳定 ID 仅支持小写字母、数字、_、-，长度 3–48");
  if (!level.name?.trim()) errors.push("关卡名称不能为空");
  if (!Number.isInteger(Number(level.order)) || Number(level.order) < 1) errors.push("关卡顺序必须是正整数");
  if (!Number.isInteger(Number(level.difficulty)) || level.difficulty < 1 || level.difficulty > 5) errors.push("难度必须在 1–5 之间");
  if (!["weighted-random", "shuffle", "fixed-order"].includes(level.spawnMode)) errors.push("生成模式无效");
  if (!Number.isInteger(Number(level.maxActiveCarriers)) || level.maxActiveCarriers < 1 || level.maxActiveCarriers > 100) errors.push("同时搬运数量必须在 1–100 之间");
  if (!Number.isFinite(Number(level.carrierSpeed)) || level.carrierSpeed < 0.5 || level.carrierSpeed > 3) errors.push("移动速度必须在 0.5–3.0 之间");
  if (!Number.isInteger(Number(level.traySlots)) || level.traySlots < 1 || level.traySlots > 12) errors.push("暂存槽位必须在 1–12 之间");
  if (!Number.isInteger(level.width) || !Number.isInteger(level.height) || level.width < 8 || level.height < 8 || level.width > 96 || level.height > 96) errors.push("网格尺寸必须在 8–96 之间");
  if (level.grid.length !== level.width * level.height) errors.push("格子数量与网格尺寸不一致");
  const invalidCell = level.grid.findIndex((value) => !Number.isInteger(value) || value < 0 || value > state.palette.length);
  if (invalidCell >= 0) errors.push(`第 ${invalidCell + 1} 个格子的颜色编号无效`);
  if (!level.grid.some(Boolean)) errors.push("关卡不能是空白画布");
  if (level.grid.filter(Boolean).length > 1600) warnings.push("有效格子超过 1600，建议在低端机实测性能");
  return { errors, warnings };
}

function validateProject() {
  const errors = [];
  const warnings = [];
  const ids = new Map();
  const orders = new Map();
  if (!state.levels.length) errors.push("项目中没有关卡");
  state.palette.forEach((color, index) => {
    if (!/^#[0-9a-f]{6}$/i.test(color)) errors.push(`色板颜色 ${index + 1} 不是合法 HEX`);
  });
  state.levels.forEach((level) => {
    const result = validateLevel(level);
    result.errors.forEach((message) => errors.push(`${level.name || level.levelId}: ${message}`));
    result.warnings.forEach((message) => warnings.push(`${level.name || level.levelId}: ${message}`));
    if (ids.has(level.levelId)) errors.push(`稳定 ID 重复：${level.levelId}`);
    ids.set(level.levelId, true);
    if (orders.has(Number(level.order))) errors.push(`关卡顺序重复：${level.order}`);
    orders.set(Number(level.order), true);
  });
  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}

function renderValidationSummary(result = validateProject()) {
  const badge = $("#validationBadge");
  const root = $("#validationResult");
  root.classList.remove("ok", "error");
  if (!state.levels.length) {
    $("#exportJsonButton").disabled = true;
    $("#exportAllButton").disabled = true;
    badge.textContent = "等待关卡";
    root.textContent = "导出前会检查 Cocos 数据协议。";
    return;
  }
  if (result.errors.length) {
    $("#exportJsonButton").disabled = true;
    $("#exportAllButton").disabled = true;
    badge.textContent = `${result.errors.length} 个错误`;
    root.classList.add("error");
    root.textContent = result.errors.slice(0, 3).join("；");
    return;
  }
  $("#exportJsonButton").disabled = !activeLevel();
  $("#exportAllButton").disabled = false;
  badge.textContent = result.warnings.length ? `${result.warnings.length} 个提示` : "可以导出";
  root.classList.add("ok");
  root.textContent = result.warnings.length ? result.warnings.slice(0, 2).join("；") : "协议、编号、网格和色板检查通过。";
}

function ensureExportable() {
  const result = validateProject();
  renderValidationSummary(result);
  if (result.errors.length) {
    toast(`存在 ${result.errors.length} 个错误，暂不能导出`);
    return false;
  }
  return true;
}

function cocosPackageData() {
  const contentVersion = new Date().toISOString().slice(0, 10).replaceAll("-", ".");
  const levels = state.levels
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((level) => levelData(level, false));
  const packageData = {
    schemaVersion: 2,
    contentVersion,
    manifest: {
      paletteId: "main",
      origin: "top-left",
      indexing: "row-major",
      levels: levels.map(({ levelId, order, name, difficulty, contentHash: hash }) => ({ levelId, order, name, difficulty, contentHash: hash })),
    },
    palettes: {
      main: { 0: null, ...Object.fromEntries(state.palette.map((color, index) => [index + 1, color])) },
    },
    levels,
  };
  packageData.contentHash = contentHash({
    schemaVersion: packageData.schemaVersion,
    contentVersion: packageData.contentVersion,
    manifest: packageData.manifest,
    palettes: packageData.palettes,
    levelHashes: levels.map((level) => level.contentHash),
  });
  return packageData;
}

function download(content, filename, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function exportJson() {
  const level = activeLevel();
  if (!level || !ensureExportable()) return;
  download(JSON.stringify(levelData(level), null, 2), `${level.name}.json`, "application/json");
}

function exportPng() {
  const level = activeLevel();
  if (!level) return;
  const output = document.createElement("canvas");
  drawGridTo(output, level, { gridLines: true, cellSize: 20 });
  output.toBlob((blob) => download(blob, `${level.name}-preview.png`, "image/png"));
}

function toast(message) {
  const element = $("#toast");
  element.textContent = message;
  element.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => element.classList.remove("show"), 1800);
}

$("#fileInput").addEventListener("change", (event) => importFiles(event.target.files));
$("#emptyImportButton").onclick = () => $("#fileInput").click();
$("#loadDemoButton").onclick = loadDemo;
$("#importJsonButton").onclick = () => $("#jsonFileInput").click();
$("#jsonFileInput").addEventListener("change", async (event) => {
  await importJsonFiles(event.target.files);
  event.target.value = "";
});
$("#openProjectButton").onclick = () => $("#projectFileInput").click();
$("#projectFileInput").addEventListener("change", async (event) => {
  await importJsonFiles(event.target.files);
  event.target.value = "";
});
$("#saveProjectButton").onclick = exportProjectFile;
$("#dropZone").addEventListener("dragover", (event) => { event.preventDefault(); $("#dropZone").classList.add("dragging"); });
$("#dropZone").addEventListener("dragleave", () => $("#dropZone").classList.remove("dragging"));
$("#dropZone").addEventListener("drop", (event) => {
  event.preventDefault();
  $("#dropZone").classList.remove("dragging");
  importFiles(event.dataTransfer.files);
});

$$(".tool").forEach((button) => button.onclick = () => setTool(button.dataset.tool));
canvas.addEventListener("pointerdown", (event) => {
  state.pointerDown = true;
  state.lastCell = null;
  snapshot();
  canvas.setPointerCapture(event.pointerId);
  const cell = eventCell(event);
  state.lastCell = cell?.index;
  applyAt(cell);
});
canvas.addEventListener("pointermove", (event) => {
  const cell = eventCell(event);
  $("#cursorStatus").textContent = cell ? `格子：${cell.x + 1}, ${cell.y + 1}` : "格子：—";
  if (!state.pointerDown || state.tool === "fill" || state.tool === "picker" || cell?.index === state.lastCell) return;
  state.lastCell = cell?.index;
  applyAt(cell);
});
canvas.addEventListener("pointerup", () => { state.pointerDown = false; renderLevels(); });
canvas.addEventListener("pointerleave", () => { $("#cursorStatus").textContent = "格子：—"; });
canvas.addEventListener("contextmenu", (event) => event.preventDefault());

$("#undoButton").onclick = undo;
$("#redoButton").onclick = redo;
$("#exportJsonButton").onclick = exportJson;
$("#exportPngButton").onclick = exportPng;
$("#exportAllButton").onclick = () => {
  if (!ensureExportable()) return;
  download(JSON.stringify(cocosPackageData(), null, 2), "pixel-levels.cocos.json", "application/json");
};
$("#clearAllButton").onclick = () => {
  if (!state.levels.length || confirm("确定清空当前项目中的全部关卡吗？")) {
    state.levels = []; state.activeId = null; state.history = []; state.future = []; renderAll();
  }
};

$("#zoomInButton").onclick = () => { state.zoom = Math.min(2.5, state.zoom + .25); renderCanvas(); };
$("#zoomOutButton").onclick = () => { state.zoom = Math.max(.5, state.zoom - .25); renderCanvas(); };
$("#fitButton").onclick = () => { state.zoom = 1; renderCanvas(); };
$("#subjectScale").oninput = (event) => $("#subjectScaleValue").textContent = `${event.target.value}%`;
$("#alphaThreshold").oninput = (event) => $("#alphaValue").textContent = event.target.value;
$("#reprocessButton").onclick = () => {
  const level = activeLevel();
  if (!level) return;
  if (!level.image) return toast("恢复的关卡没有原图，请重新导入后生成");
  const width = Math.max(8, Math.min(96, Number($("#gridWidth").value)));
  const height = Math.max(8, Math.min(96, Number($("#gridHeight").value)));
  snapshot();
  level.width = width;
  level.height = height;
  level.grid = imageToGrid(level.image, width, height);
  renderAll();
  toast("已按新设置重新生成");
};

function updateLevelMetadata() {
  const level = activeLevel();
  if (!level) return;
  level.name = $("#levelName").value.trim();
  level.levelId = $("#levelKey").value.trim().toLowerCase();
  level.order = Number($("#levelOrder").value);
  level.difficulty = Number($("#levelDifficulty").value);
  level.spawnMode = $("#spawnMode").value;
  level.maxActiveCarriers = Number($("#maxActiveCarriers").value);
  level.carrierSpeed = Number($("#carrierSpeed").value) / 10;
  level.traySlots = Number($("#traySlots").value);
  $("#carrierSpeedValue").textContent = `${level.carrierSpeed.toFixed(1)}×`;
  level.updatedAt = new Date().toISOString();
  renderLevels();
  renderValidationSummary();
  saveProject();
}

$("#levelName").oninput = updateLevelMetadata;
$("#levelKey").oninput = updateLevelMetadata;
$("#levelOrder").oninput = updateLevelMetadata;
$("#levelDifficulty").onchange = updateLevelMetadata;
$("#spawnMode").onchange = updateLevelMetadata;
$("#maxActiveCarriers").oninput = updateLevelMetadata;
$("#carrierSpeed").oninput = updateLevelMetadata;
$("#traySlots").oninput = updateLevelMetadata;
$("#validateButton").onclick = () => {
  const result = validateProject();
  renderValidationSummary(result);
  toast(result.errors.length ? `发现 ${result.errors.length} 个错误` : "Cocos 接入检查通过");
};

$("#addColorButton").onclick = () => {
  if (state.palette.length >= 24) return toast("最多支持 24 种颜色");
  state.palette.push("#888888");
  state.selectedColor = state.palette.length;
  renderAll();
};
$("#paletteColorInput").oninput = (event) => updateSelectedColor(event.target.value);
$("#paletteHexInput").oninput = (event) => {
  let value = event.target.value.trim();
  if (value && !value.startsWith("#")) value = `#${value}`;
  if (/^#[0-9a-fA-F]{6}$/.test(value)) updateSelectedColor(value);
};
$("#paletteHexInput").onblur = renderPaletteEditor;
$("#paletteHexInput").onkeydown = (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    event.target.blur();
  }
};
$("#deleteColorButton").onclick = deleteSelectedColor;
$("#presetCandyButton").onclick = () => { state.palette = [...presets.candy]; state.selectedColor = 4; renderAll(); toast("已切换为糖果色板"); };
$("#presetClassicButton").onclick = () => { state.palette = [...presets.classic]; state.selectedColor = 4; renderAll(); toast("已切换为经典色板"); };
$("#removeNoiseButton").onclick = () => cleanup(removeNoise, "已清除孤立格");
$("#fillHolesButton").onclick = () => cleanup(fillHoles, "已填补小孔");
$("#outlineButton").onclick = () => cleanup(addOutline, "已添加外轮廓");
$("#centerButton").onclick = () => cleanup(centerSubject, "主体已居中");

document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
    event.preventDefault();
    event.shiftKey ? redo() : undo();
  }
  if (event.target.matches("input")) return;
  const shortcuts = { b: "pencil", e: "eraser", g: "fill", i: "picker" };
  if (shortcuts[event.key.toLowerCase()]) setTool(shortcuts[event.key.toLowerCase()]);
});

restoreProject();
renderAll();
