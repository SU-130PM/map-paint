/**
 * 抓取阿里云 DataV.GeoAtlas 的中国省 / 地级 / 县级边界。
 * 仅用于生成静态演示数据，运行后把原始 JSON 缓存在 data/raw。
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const RAW = path.join(ROOT, 'data', 'raw');
const BASE = 'https://geo.datav.aliyun.com/areas_v3/bound';
const CONCURRENCY = 8;
const retryDelays = [400, 1200, 2500];

await fs.mkdir(RAW, { recursive: true });

const stats = { fetched: 0, cached: 0, failed: [] };

async function fetchJson(url, cacheName, attempt = 0) {
  const file = path.join(RAW, `${cacheName}.json`);
  try {
    const text = await fs.readFile(file, 'utf8');
    stats.cached++;
    return JSON.parse(text);
  } catch {}
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': 'China-Map-Paint/1.0 (local educational project)' },
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status} for ${url}`);
      err.status = res.status;
      throw err;
    }
    const text = await res.text();
    JSON.parse(text);
    await fs.writeFile(file, text, 'utf8');
    stats.fetched++;
    return JSON.parse(text);
  } catch (err) {
    if (attempt < retryDelays.length && (!err.status || err.status >= 500 || err.status === 429)) {
      await new Promise((r) => setTimeout(r, retryDelays[attempt]));
      return fetchJson(url, cacheName, attempt + 1);
    }
    stats.failed.push({ cacheName, message: err.message, status: err.status });
    return null;
  }
}

async function pool(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (cursor < items.length) {
        const index = cursor++;
        results[index] = await worker(items[index], index);
      }
    }),
  );
  return results;
}

const national = await fetchJson(`${BASE}/100000_full.json`, '100000_full');
if (!national) throw new Error('全国边界下载失败');
console.log('全国要素', national.features.length);

const provinceFeatures = national.features.filter(
  (f) => f.properties && typeof f.properties.adcode === 'number' && f.properties.adcode % 10000 === 0,
);

const provinceBundles = await pool(provinceFeatures, CONCURRENCY, async (province) => {
  const code = province.properties.adcode;
  const full = await fetchJson(`${BASE}/${code}_full.json`, `${code}_full`);
  return { province, full };
});

const tasks = [];
const bundles = [];
for (const { province, full } of provinceBundles) {
  const p = province.properties;
  const children = full?.features ?? [];
  // 北京、天津、上海、重庆：children 直接是县级区；香港、澳门同理。
  // 台湾没有下级数据；其他 children 全部是“区”的省也按直辖市处理。
  const allDistrict = children.length > 0 && children.every((f) => f.properties?.level === 'district');
  const municipality = [110000, 120000, 310000, 500000, 810000, 820000].includes(p.adcode);
  const noChildren = children.length === 0;

  if (municipality || allDistrict || noChildren) {
    bundles.push({
      province,
      prefectures: [
        {
          kind: 'self',
          feature: province,
          counties: noChildren ? [province] : children,
        },
      ],
    });
    continue;
  }

  // 常规省份：每个地级要素拉取县级列表。
  const prefectureEntries = await pool(children, CONCURRENCY, async (child) => {
    const cp = child.properties;
    if (!cp || cp.childrenNum === 0) {
      return { kind: 'county-self', feature: child, counties: [child] };
    }
    const countyFull = await fetchJson(`${BASE}/${cp.adcode}_full.json`, `${cp.adcode}_full`);
    if (!countyFull || !countyFull.features.length) {
      return { kind: 'county-self', feature: child, counties: [child] };
    }
    return { kind: 'normal', feature: child, counties: countyFull.features };
  });
  bundles.push({ province, prefectures: prefectureEntries });
}

const summary = {
  provinces: bundles.length,
  prefectures: 0,
  counties: 0,
  provinceNames: [],
  warnings: [],
};
for (const { province, prefectures } of bundles) {
  summary.provinceNames.push(province.properties.name);
  summary.prefectures += prefectures.length;
  for (const entry of prefectures) {
    summary.counties += entry.counties.length;
    for (const c of entry.counties) {
      if (!c.geometry) summary.warnings.push(`missing geometry: ${c.properties?.name}`);
    }
  }
}

await fs.writeFile(
  path.join(ROOT, 'data', 'hierarchy.json'),
  JSON.stringify(
    bundles.map(({ province, prefectures }) => ({
      province: province.features ? province : { type: 'Feature', properties: province.properties, geometry: province.geometry },
      prefectures,
    })),
    null,
    0,
  ),
  'utf8',
);
await fs.writeFile(path.join(ROOT, 'data', 'crawl-summary.json'), JSON.stringify({ ...stats, summary }, null, 2));
console.log(JSON.stringify({ ...stats, summary }, null, 2));
