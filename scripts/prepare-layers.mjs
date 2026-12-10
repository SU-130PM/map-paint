/**
 * 把抓取到的层级数据整理成三个边界图层和南海诸岛装饰图层。
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const hierarchy = JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'hierarchy.json'), 'utf8'));
const national = JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'raw', '100000_full.json'), 'utf8'));

const outDir = path.join(ROOT, 'data', 'layers');
await fs.mkdir(outDir, { recursive: true });

const centerOf = (p) => p.center ?? p.centroid ?? null;
const geometryOf = (f) => f?.geometry ?? null;

function minLatitude(polygon) {
  let min = Infinity;
  const walk = (a) => {
    if (typeof a[0] === 'number') min = Math.min(min, a[1]);
    else a.forEach(walk);
  };
  walk(polygon);
  return min;
}

/**
 * DataV 的海南省多边形包含南沙群岛等大量远海岛礁。主图使用右下角缩略图
 * 单独展示南海诸岛，因此把主图中的这些碎片裁掉，避免全国视野下方出现
 * 一大片散落的小岛。
 */
function mainlandProvinceGeometry(geometry, code) {
  if (!geometry || code !== 460000) return geometry;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const filtered = polygons.filter((polygon) => minLatitude(polygon) >= 17.5);
  return { type: 'MultiPolygon', coordinates: filtered };
}

function countPoints(geometry) {
  if (!geometry) return 0;
  let n = 0;
  const walk = (a) => {
    if (typeof a[0] === 'number') n++;
    else for (const v of a) walk(v);
  };
  walk(geometry.coordinates);
  return n;
}

const provinces = [];
const prefectures = [];
const counties = [];

for (const bundle of hierarchy) {
  const p = bundle.province.properties;
  provinces.push({
    type: 'Feature',
    properties: { code: p.adcode, name: p.name, center: centerOf(p) },
    geometry: mainlandProvinceGeometry(geometryOf(bundle.province), p.adcode),
  });

  for (const entry of bundle.prefectures) {
    const ep = entry.feature.properties;
    const prefCode = ep.adcode;
    const prefName = ep.name;
    const countyList = entry.counties;
    prefectures.push({
      type: 'Feature',
      properties: {
        code: prefCode,
        name: prefName,
        provinceCode: p.adcode,
        provinceName: p.name,
        center: centerOf(ep) ?? centerOf(p),
        countyCount: countyList.length,
        direct: entry.kind !== 'normal',
      },
      geometry: geometryOf(entry.feature),
    });

    for (const county of countyList) {
      const cp = county.properties;
      counties.push({
        type: 'Feature',
        properties: {
          code: cp.adcode,
          name: cp.name,
          prefectureCode: prefCode,
          prefectureName: prefName,
          provinceCode: p.adcode,
          provinceName: p.name,
          center: centerOf(cp) ?? centerOf(ep) ?? centerOf(p),
          direct: entry.kind !== 'normal',
        },
        geometry: geometryOf(county),
      });
    }
  }
}

const southChinaSea = national.features.find((f) => f.properties?.adcode === '100000_JD');
const islands = {
  type: 'FeatureCollection',
  features: southChinaSea
    ? [{ type: 'Feature', properties: { name: '南海诸岛' }, geometry: southChinaSea.geometry }]
    : [],
};

const layers = { provinces, prefectures, counties, islands };
for (const [name, layer] of Object.entries(layers)) {
  await fs.writeFile(
    path.join(outDir, `${name}.raw.geojson`),
    JSON.stringify(Array.isArray(layer) ? { type: 'FeatureCollection', features: layer } : layer),
    'utf8',
  );
}

const summary = {
  provinces: provinces.length,
  prefectures: prefectures.length,
  counties: counties.length,
  points: Object.fromEntries(
    Object.entries(layers).map(([name, layer]) => {
      const features = Array.isArray(layer) ? layer : layer.features;
      return [name, features.reduce((sum, f) => sum + countPoints(f.geometry), 0)];
    }),
  ),
  missingGeometry: Object.fromEntries(
    Object.entries(layers).map(([name, layer]) => {
      const features = Array.isArray(layer) ? layer : layer.features;
      return [name, features.filter((f) => !f.geometry).length];
    }),
  ),
};
await fs.writeFile(path.join(outDir, 'prepare-summary.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
