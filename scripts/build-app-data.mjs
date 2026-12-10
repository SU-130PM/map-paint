/**
 * 将高精度 TopoJSON 与南海诸岛装饰数据合并成浏览器直接加载的静态数据。
 * 使用 TopoJSON 可以在保留高精度边界的同时显著减小文件体积。
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const LAYERS = path.join(ROOT, 'data', 'layers');
const OUT = path.join(ROOT, 'data', 'china-data.js');

async function readJson(name) {
  return JSON.parse(await fs.readFile(path.join(LAYERS, name), 'utf8'));
}

const [provincesTopo, prefecturesTopo, countiesTopo, islands, country] = await Promise.all([
  readJson('provinces.labels.topojson'),
  readJson('prefectures.clean.topojson'),
  readJson('counties.clean.topojson'),
  readJson('islands.full.geojson'),
  readJson('country.main.geojson'),
]);

const countryGeometry = country.type === 'GeometryCollection'
  ? country.geometries[0]
  : country.features?.[0]?.geometry;

const provinceObj = Object.values(provincesTopo.objects)[0];
const prefectureObj = Object.values(prefecturesTopo.objects)[0];
const countyObj = Object.values(countiesTopo.objects)[0];

const payload = {
  meta: {
    title: '中国涂色地图',
    source: '阿里云 DataV.GeoAtlas（areas_v3）· 高精度边界',
    generatedAt: new Date().toISOString(),
    provinceCount: provinceObj.geometries.length,
    prefectureCount: prefectureObj.geometries.length,
    countyCount: countyObj.geometries.length,
    note: '边界数据仅用于学习与演示，不作为权威地图依据。台湾省暂以省级轮廓作为单一县级涂色单元。',
  },
  provincesTopo,
  prefecturesTopo,
  countiesTopo,
  countryOutline: {
    type: 'Feature',
    properties: { name: '中国' },
    geometry: countryGeometry,
  },
  islands: {
    type: 'FeatureCollection',
    features: islands.features.map((f) => ({
      type: 'Feature',
      properties: { name: f.properties?.name ?? '南海诸岛' },
      geometry: f.geometry,
    })),
  },
};

const js = `/* 自动生成，请勿手工修改。数据源：阿里云 DataV.GeoAtlas */\nwindow.CHINA_MAP_DATA=${JSON.stringify(payload)};\n`;
await fs.writeFile(OUT, js, 'utf8');
const stat = await fs.stat(OUT);
console.log(JSON.stringify({ out: OUT, bytes: stat.size, meta: payload.meta }, null, 2));
