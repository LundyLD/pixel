import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function validateLevel(level, palettes) {
  assert(level?.schemaVersion === 2, `${level?.levelId || "unknown"}: schemaVersion 必须为 2`);
  assert(typeof level.levelId === "string" && level.levelId.length >= 3, "levelId 无效");
  assert(Number.isInteger(level.order) && level.order > 0, `${level.levelId}: order 无效`);
  assert(level.board?.origin === "top-left", `${level.levelId}: origin 必须为 top-left`);
  assert(level.board?.indexing === "row-major", `${level.levelId}: indexing 必须为 row-major`);
  const { columns, rows, cells } = level.board;
  assert(Number.isInteger(columns) && columns > 0, `${level.levelId}: columns 无效`);
  assert(Number.isInteger(rows) && rows > 0, `${level.levelId}: rows 无效`);
  assert(Array.isArray(cells) && cells.length === columns * rows, `${level.levelId}: cells 数量错误`);
  const palette = palettes[level.paletteId];
  assert(palette, `${level.levelId}: 找不到色板 ${level.paletteId}`);
  const actualCounts = {};
  cells.forEach((value, index) => {
    assert(Number.isInteger(value) && value >= 0, `${level.levelId}: 第 ${index + 1} 格无效`);
    if (value === 0) return;
    assert(typeof palette[String(value)] === "string", `${level.levelId}: 颜色 ${value} 不在色板中`);
    actualCounts[value] = (actualCounts[value] || 0) + 1;
  });
  assert(
    JSON.stringify(actualCounts) === JSON.stringify(level.gameplay?.targetCounts),
    `${level.levelId}: targetCounts 与 cells 不一致`,
  );
  assert(
    ["weighted-random", "shuffle", "fixed-order"].includes(level.gameplay?.spawnMode),
    `${level.levelId}: spawnMode 无效`,
  );
  assert(level.gameplay.maxActiveCarriers > 0, `${level.levelId}: maxActiveCarriers 无效`);
  assert(level.gameplay.traySlots > 0, `${level.levelId}: traySlots 无效`);
  assert(typeof level.contentHash === "string", `${level.levelId}: 缺少 contentHash`);
}

export function validatePackage(data) {
  assert(data?.schemaVersion === 2, "数据包 schemaVersion 必须为 2");
  assert(data.manifest && Array.isArray(data.manifest.levels), "缺少 manifest.levels");
  assert(data.palettes && typeof data.palettes === "object", "缺少 palettes");
  assert(Array.isArray(data.levels) && data.levels.length > 0, "数据包没有关卡");
  const ids = new Set();
  const orders = new Set();
  data.levels.forEach((level) => {
    validateLevel(level, data.palettes);
    assert(!ids.has(level.levelId), `levelId 重复：${level.levelId}`);
    assert(!orders.has(level.order), `order 重复：${level.order}`);
    ids.add(level.levelId);
    orders.add(level.order);
  });
  assert(
    data.manifest.levels.length === data.levels.length,
    "manifest 与 levels 数量不一致",
  );
  data.manifest.levels.forEach((item) => {
    const level = data.levels.find((candidate) => candidate.levelId === item.levelId);
    assert(level, `manifest 引用了不存在的关卡：${item.levelId}`);
    assert(level.contentHash === item.contentHash, `${item.levelId}: manifest 哈希不一致`);
  });
  assert(typeof data.contentHash === "string", "数据包缺少 contentHash");
  return {
    levels: data.levels.length,
    cells: data.levels.reduce((sum, level) => sum + level.board.cells.length, 0),
  };
}

const input = process.argv[2];
if (input) {
  try {
    const filePath = resolve(input);
    const data = JSON.parse(await readFile(filePath, "utf8"));
    const result = validatePackage(data);
    console.log(`Cocos V2 检查通过：${result.levels} 个关卡，${result.cells} 个格子`);
  } catch (error) {
    console.error(`Cocos V2 检查失败：${error.message}`);
    process.exitCode = 1;
  }
}
