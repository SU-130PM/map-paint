(() => {
  'use strict';

  const DATA = window.CHINA_MAP_DATA;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const STORAGE_KEY = 'china-map-paint:colors:v1';
  const BASE_FILL = '#f1ebdc';
  const BASE_STROKE = 'rgba(53, 68, 57, 0.42)';
  const MIN_VIEW_WIDTH = 0.12;
  const MAX_VIEW_WIDTH = 2400;
  const HISTORY_LIMIT = 60;

  const PALETTE = [
    { hex: '#C94C33', name: '朱砂' },
    { hex: '#E0893C', name: '琥珀' },
    { hex: '#E6BF4A', name: '藤黄' },
    { hex: '#98B36A', name: '豆绿' },
    { hex: '#4F9379', name: '松石' },
    { hex: '#4B8FA8', name: '天青' },
    { hex: '#4B6394', name: '黛蓝' },
    { hex: '#786A9C', name: '紫藤' },
    { hex: '#B96886', name: '胭脂' },
    { hex: '#8B5A45', name: '赭石' },
    { hex: '#8C9588', name: '苍灰' },
    { hex: '#26352E', name: '墨色' },
    { hex: '#D8B08C', name: '陶土' },
    { hex: '#A7C7B4', name: '湖绿' },
  ];

  const SHORT_PROVINCE = {
    110000: '北京',
    120000: '天津',
    130000: '河北',
    140000: '山西',
    150000: '内蒙古',
    210000: '辽宁',
    220000: '吉林',
    230000: '黑龙江',
    310000: '上海',
    320000: '江苏',
    330000: '浙江',
    340000: '安徽',
    350000: '福建',
    360000: '江西',
    370000: '山东',
    410000: '河南',
    420000: '湖北',
    430000: '湖南',
    440000: '广东',
    450000: '广西',
    460000: '海南',
    500000: '重庆',
    510000: '四川',
    520000: '贵州',
    530000: '云南',
    540000: '西藏',
    610000: '陕西',
    620000: '甘肃',
    630000: '青海',
    640000: '宁夏',
    650000: '新疆',
    710000: '台湾',
    810000: '香港',
    820000: '澳门',
  };

  const $ = (id) => document.getElementById(id);
  const dom = {
    mapSvg: $('map'),
    mapCanvas: $('mapCanvas'),
    mapCard: $('mapCard'),
    mapLoading: $('mapLoading'),
    insetSvg: $('insetSvg'),
    seaInset: $('seaInset'),
    tooltip: $('tooltip'),
    toast: $('toast'),
    crumb: $('crumb'),
    crumbSub: $('crumbSub'),
    backBtn: $('backBtn'),
    labelsBtn: $('labelsBtn'),
    zoomInBtn: $('zoomInBtn'),
    zoomOutBtn: $('zoomOutBtn'),
    fitBtn: $('fitBtn'),
    mapHint: $('mapHint'),
    saveStatus: $('saveStatus'),
    saveText: $('saveText'),
    palette: $('palette'),
    colorName: $('colorName'),
    customColor: $('customColor'),
    customSwatch: $('customSwatch'),
    customHex: $('customHex'),
    chipDot: $('chipDot'),
    chipLabel: $('chipLabel'),
    chipHex: $('chipHex'),
    brushTool: $('brushTool'),
    eraserTool: $('eraserTool'),
    handTool: $('handTool'),
    undoBtn: $('undoBtn'),
    redoBtn: $('redoBtn'),
    shortcutHint: $('shortcutHint'),
    countyCount: $('countyCount'),
    prefectureCount: $('prefectureCount'),
    provinceCount: $('provinceCount'),
    progressBar: $('progressBar'),
    progressCopy: $('progressCopy'),
    searchInput: $('searchInput'),
    searchResults: $('searchResults'),
    exportBtn: $('exportBtn'),
    exportMapBtn: $('exportMapBtn'),
    exportLabelsToggle: $('exportLabelsToggle'),
    importBtn: $('importBtn'),
    importFile: $('importFile'),
    clearBtn: $('clearBtn'),
    confirmDialog: $('confirmDialog'),
    confirmClearBtn: $('confirmClearBtn'),
  };

  if (!DATA || !DATA.countiesTopo || !DATA.prefecturesTopo || !DATA.provincesTopo || !window.topojson) {
    dom.mapLoading.innerHTML = '<p>地图数据加载失败，请检查 data/china-data.js 与 vendor/topojson-client.min.js。</p>';
    return;
  }

  function decodeTopology(topology) {
    const object = Object.values(topology.objects)[0];
    return window.topojson.feature(topology, object);
  }

  const provinceGeo = decodeTopology(DATA.provincesTopo);
  const prefectureGeo = decodeTopology(DATA.prefecturesTopo);
  const countyGeo = decodeTopology(DATA.countiesTopo);

  /* ---------------------------------------------------------------- */
  /* 投影与几何                                                       */
  /* ---------------------------------------------------------------- */

  const DEG = Math.PI / 180;
  const PHI1 = 25 * DEG;
  const PHI2 = 47 * DEG;
  const PHI0 = 35 * DEG;
  const LAMBDA0 = 105 * DEG;
  const ALBERS_N = (Math.sin(PHI1) + Math.sin(PHI2)) / 2;
  const ALBERS_C = Math.cos(PHI1) ** 2 + 2 * ALBERS_N * Math.sin(PHI1);
  const ALBERS_RHO0 = Math.sqrt(ALBERS_C - 2 * ALBERS_N * Math.sin(PHI0)) / ALBERS_N;

  function project(lon, lat) {
    const theta = ALBERS_N * (lon * DEG - LAMBDA0);
    const rho = Math.sqrt(Math.max(0, ALBERS_C - 2 * ALBERS_N * Math.sin(lat * DEG))) / ALBERS_N;
    return [
      +(rho * Math.sin(theta) * 1000).toFixed(2),
      -((ALBERS_RHO0 - rho * Math.cos(theta)) * 1000).toFixed(2),
    ];
  }

  function walkCoords(coords, fn) {
    if (typeof coords[0] === 'number') {
      fn(coords[0], coords[1]);
    } else {
      for (const child of coords) walkCoords(child, fn);
    }
  }

  function geometryBBox(geometry) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    walkCoords(geometry.coordinates, (lon, lat) => {
      const [x, y] = project(lon, lat);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    });
    return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
  }

  function ringPath(ring) {
    let d = '';
    let lastX = null;
    let lastY = null;
    let started = false;
    for (let i = 0; i < ring.length; i += 1) {
      const [x, y] = project(ring[i][0], ring[i][1]);
      if (x === lastX && y === lastY) continue;
      d += started ? `L${x} ${y}` : `M${x} ${y}`;
      started = true;
      lastX = x;
      lastY = y;
    }
    if (!started) return '';
    return `${d}Z`;
  }

  function geometryPath(geometry) {
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    const parts = [];
    for (const polygon of polygons) {
      for (const ring of polygon) {
        const d = ringPath(ring);
        if (d) parts.push(d);
      }
    }
    return parts.join('');
  }

  function prepareFeature(feature, level) {
    const props = feature.properties || {};
    const bbox = geometryBBox(feature.geometry);
    let center = null;
    if (Array.isArray(props.center) && props.center.length >= 2) {
      center = project(props.center[0], props.center[1]);
    }
    if (!center) center = [(bbox.minX + bbox.maxX) / 2, (bbox.minY + bbox.maxY) / 2];
    return {
      ...props,
      level,
      code: Number(props.code),
      _path: geometryPath(feature.geometry),
      _bbox: bbox,
      _center: center,
      _raw: feature,
    };
  }

  function bboxUnion(boxes) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const b of boxes) {
      if (!b) continue;
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    }
    return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
  }

  function bboxInView(bbox, view, margin = 0.04) {
    const padX = view.w * margin;
    const padY = view.h * margin;
    return (
      bbox.maxX > view.x - padX &&
      bbox.minX < view.x + view.w + padX &&
      bbox.maxY > view.y - padY &&
      bbox.minY < view.y + view.h + padY
    );
  }

  function path2DFor(feature) {
    if (!feature._p2d) feature._p2d = new Path2D(feature._path);
    return feature._p2d;
  }

  function pointInFeature(feature, x, y) {
    const bbox = feature._bbox;
    if (x < bbox.minX || x > bbox.maxX || y < bbox.minY || y > bbox.maxY) return false;
    hitCtx.setTransform(1, 0, 0, 1, 0, 0);
    return hitCtx.isPointInPath(path2DFor(feature), x, y);
  }

  function projectedPolygons(feature) {
    if (feature._projectedPolys) return feature._projectedPolys;
    const geometry = feature._raw?.geometry;
    if (!geometry || !geometry.coordinates) {
      feature._projectedPolys = [];
      return feature._projectedPolys;
    }
    const rawPolys = geometry.type === 'Polygon'
      ? [geometry.coordinates]
      : geometry.type === 'MultiPolygon'
        ? geometry.coordinates
        : [];
    feature._projectedPolys = rawPolys
      .map((rings) => rings
        .map((ring) => ring.map(([lon, lat]) => project(lon, lat)))
        .filter((ring) => ring.length >= 3))
      .filter((rings) => rings.length > 0);
    return feature._projectedPolys;
  }

  function ringArea(ring) {
    let area = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      area += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    }
    return area / 2;
  }

  function pointInRings(x, y, rings) {
    let inside = false;
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
        const xi = ring[i][0];
        const yi = ring[i][1];
        const xj = ring[j][0];
        const yj = ring[j][1];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
          inside = !inside;
        }
      }
    }
    return inside;
  }

  function spansAtY(rings, y) {
    const xs = [];
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
        const yi = ring[i][1];
        const yj = ring[j][1];
        if ((yi > y) !== (yj > y)) {
          const xi = ring[i][0];
          const xj = ring[j][0];
          xs.push(xi + ((y - yi) * (xj - xi)) / (yj - yi));
        }
      }
    }
    xs.sort((a, b) => a - b);
    const spans = [];
    for (let i = 0; i + 1 < xs.length; i += 2) {
      if (xs[i + 1] - xs[i] > 0.0001) spans.push([xs[i], xs[i + 1]]);
    }
    return spans;
  }

  function spansAtX(rings, x) {
    const ys = [];
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
        const xi = ring[i][0];
        const xj = ring[j][0];
        if ((xi > x) !== (xj > x)) {
          const yi = ring[i][1];
          const yj = ring[j][1];
          ys.push(yi + ((x - xi) * (yj - yi)) / (xj - xi));
        }
      }
    }
    ys.sort((a, b) => a - b);
    const spans = [];
    for (let i = 0; i + 1 < ys.length; i += 2) {
      if (ys[i + 1] - ys[i] > 0.0001) spans.push([ys[i], ys[i + 1]]);
    }
    return spans;
  }

  function computeLabelPoint(feature) {
    const polys = projectedPolygons(feature);
    if (!polys.length) return feature._center;

    // 多岛屿时优先把地名放在面积最大的陆块上。
    let rings = polys[0];
    let bestArea = Math.abs(ringArea(rings[0]));
    for (const polygon of polys) {
      const area = Math.abs(ringArea(polygon[0]));
      if (area > bestArea) {
        bestArea = area;
        rings = polygon;
      }
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const ring of rings) {
      for (const [x, y] of ring) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    const boxW = maxX - minX;
    const boxH = maxY - minY;
    if (!(boxW > 0) || !(boxH > 0)) return feature._center;
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const candidates = [];

    for (const fy of [0.5, 0.4, 0.6, 0.3, 0.7]) {
      const y = minY + boxH * fy;
      for (const [left, right] of spansAtY(rings, y)) {
        const x = (left + right) / 2;
        if (!pointInRings(x, y, rings)) continue;
        candidates.push({
          x,
          y,
          score: (right - left) / boxW,
          dist: Math.abs(x - centerX) / boxW + Math.abs(y - centerY) / boxH,
        });
      }
    }
    for (const fx of [0.5, 0.4, 0.6, 0.3, 0.7]) {
      const x = minX + boxW * fx;
      for (const [top, bottom] of spansAtX(rings, x)) {
        const y = (top + bottom) / 2;
        if (!pointInRings(x, y, rings)) continue;
        candidates.push({
          x,
          y,
          score: (bottom - top) / boxH,
          dist: Math.abs(x - centerX) / boxW + Math.abs(y - centerY) / boxH,
        });
      }
    }

    if (!candidates.length) {
      if (pointInRings(feature._center[0], feature._center[1], rings)) return feature._center;
      return [centerX, centerY];
    }

    candidates.sort((a, b) => b.score - a.score);
    const bestScore = candidates[0].score;
    const finalists = candidates
      .filter((candidate) => candidate.score >= bestScore * 0.72)
      .slice(0, 16)
      .sort((a, b) => a.dist - b.dist);
    return [finalists[0].x, finalists[0].y];
  }

  function labelPointFor(feature) {
    if (!feature._labelPoint) feature._labelPoint = computeLabelPoint(feature);
    return feature._labelPoint;
  }

  const provinces = provinceGeo.features.map((f) => prepareFeature(f, 'province'));
  const prefectures = prefectureGeo.features.map((f) => prepareFeature(f, 'prefecture'));
  const counties = countyGeo.features.map((f) => prepareFeature(f, 'county'));
  const islands = (DATA.islands?.features || []).map((f) => prepareFeature(f, 'island'));
  const countryFeature = DATA.countryOutline ? prepareFeature(DATA.countryOutline, 'country') : null;

  // 从已清洗的地级多边形直接 dissolve 出省界，保证省界与地级边界完全共用同一组弧。
  const provinceOutlines = [];
  try {
    const object = Object.values(DATA.prefecturesTopo.objects)[0];
    const geos = object?.geometries || [];
    for (const province of provinces) {
      const subset = geos.filter(
        (g) => g.properties?.provinceCode === province.code && g.properties?.code !== 460300,
      );
      if (!subset.length || !window.topojson.merge) continue;
      const merged = window.topojson.merge(DATA.prefecturesTopo, subset);
      if (!merged) continue;
      provinceOutlines.push({
        code: province.code,
        name: province.name,
        _path: geometryPath(merged),
      });
    }
  } catch (error) {
    // 省界只是为了视觉层级；失败时不影响主地图。
    provinceOutlines.length = 0;
  }



  const provinceByCode = new Map();
  const prefectureByCode = new Map();
  const countyByCode = new Map();

  for (const province of provinces) {
    province._prefectureCodes = [];
    provinceByCode.set(province.code, province);
  }

  for (const prefecture of prefectures) {
    prefecture._countyCodes = [];
    prefectureByCode.set(prefecture.code, prefecture);
    const province = provinceByCode.get(prefecture.provinceCode);
    if (province) province._prefectureCodes.push(prefecture.code);
  }

  for (const county of counties) {
    countyByCode.set(county.code, county);
    const prefecture = prefectureByCode.get(county.prefectureCode);
    if (prefecture) prefecture._countyCodes.push(county.code);
  }

  for (const prefecture of prefectures) {
    const countyBboxes = prefecture._countyCodes
      .map((code) => countyByCode.get(code)?._bbox)
      .filter(Boolean);
    prefecture._detailBBox = bboxUnion(countyBboxes.length ? countyBboxes : [prefecture._bbox]);
  }

  const mainBounds = bboxUnion(provinces.map((p) => p._bbox));
  const allCountyBounds = bboxUnion(counties.map((c) => c._bbox));
  const seaCountyCodes = [460301, 460302];
  const seaBounds = bboxUnion(
    seaCountyCodes.map((code) => countyByCode.get(code)?._bbox).filter(Boolean),
  );

  /* ---------------------------------------------------------------- */
  /* 状态                                                             */
  /* ---------------------------------------------------------------- */

  const state = {
    mode: 'prefecture',
    detail: null,
    colors: new Map(),
    activeColor: PALETTE[0].hex,
    activeName: PALETTE[0].name,
    tool: 'paint',
    labels: true,
    view: null,
    savedAt: null,
    storageAvailable: true,
  };

  let history = [];
  let future = [];
  const aggCache = new Map();
  let gesture = null;
  let animationFrame = null;
  let labelFrame = null;
  let spaceDown = false;
  let hoveredFeature = null;
  let toastTimer = null;
  let toastHideTimer = null;
  let tooltipTimer = null;
  let interactionTimer = null;
  let saveTimer = null;
  let canvasCtx = null;
  let canvasActive = false;
  let canvasDpr = 1;
  let canvasPan = null;
  let canvasZoom = null;
  const hitCanvas = document.createElement('canvas');
  const hitCtx = hitCanvas.getContext('2d');


  /* ---------------------------------------------------------------- */
  /* DOM 构建                                                         */
  /* ---------------------------------------------------------------- */

  function svgEl(tag, attrs = {}, parent = null) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value !== null && value !== undefined) el.setAttribute(key, value);
    }
    if (parent) parent.appendChild(el);
    return el;
  }

  function buildMap() {
    dom.mapSvg.replaceChildren();

    const shadowLayer = svgEl('g', { class: 'map-layer land-shadow-layer', 'aria-hidden': 'true' }, dom.mapSvg);
    const provinceBaseLayer = svgEl('g', { class: 'map-layer province-base-layer', 'aria-hidden': 'true' }, dom.mapSvg);
    const prefectureLayer = svgEl('g', { class: 'map-layer prefecture-layer' }, dom.mapSvg);
    const provinceOutlineLayer = svgEl('g', { class: 'map-layer province-outline-layer', 'aria-hidden': 'true' }, dom.mapSvg);
    for (const outline of provinceOutlines) {
      svgEl('path', {
        class: 'province-outline',
        d: outline._path,
        'fill-rule': 'evenodd',
      }, provinceOutlineLayer);
    }
    const countyLayer = svgEl('g', { class: 'map-layer county-layer' }, dom.mapSvg);
    const countryOutline = countryFeature
      ? svgEl('path', { class: 'country-outline', d: countryFeature._path, fill: 'none' }, dom.mapSvg)
      : null;
    const hoverOutline = svgEl('path', { class: 'hover-outline', fill: 'none' }, dom.mapSvg);
    const labelLayer = svgEl('g', { class: 'map-layer label-layer', 'aria-hidden': 'true' }, dom.mapSvg);

    if (countryFeature) {
      svgEl('path', {
        d: countryFeature._path,
        class: 'land-shadow',
        'fill-rule': 'nonzero',
        transform: 'translate(0 5)',
      }, shadowLayer);
      svgEl('path', {
        d: countryFeature._path,
        class: 'province-base',
        'fill-rule': 'nonzero',
      }, provinceBaseLayer);
    } else {
      for (const province of provinces) {
        svgEl('path', {
          d: province._path,
          class: 'land-shadow',
          'fill-rule': 'nonzero',
          transform: 'translate(0 5)',
        }, shadowLayer);
        svgEl('path', {
          d: province._path,
          class: 'province-base',
          'fill-rule': 'nonzero',
        }, provinceBaseLayer);
      }
    }

    for (const prefecture of prefectures) {
      const el = svgEl('path', {
        d: prefecture._path,
        class: 'prefecture',
        'data-prefecture': prefecture.code,
        'fill-rule': 'nonzero',
        fill: BASE_FILL,
      }, prefectureLayer);
      prefecture._el = el;
    }

    for (const county of counties) {
      const el = svgEl('path', {
        d: county._path,
        class: 'county',
        'data-county': county.code,
        'fill-rule': 'nonzero',
        fill: BASE_FILL,
      }, countyLayer);
      county._el = el;
    }

    const provinceLabelLayer = svgEl('g', {}, labelLayer);
    const prefectureLabelLayer = svgEl('g', {}, labelLayer);
    const countyLabelLayer = svgEl('g', {}, labelLayer);
    labelLayer._provinceLabels = provinceLabelLayer;
    labelLayer._prefectureLabels = prefectureLabelLayer;
    labelLayer._countyLabels = countyLabelLayer;

    for (const province of provinces) {
      const point = labelPointFor(province);
      const label = svgEl('text', {
        class: 'label province-label',
        x: point[0],
        y: point[1],
        'data-province': province.code,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
      }, provinceLabelLayer);
      label.textContent = SHORT_PROVINCE[province.code] || province.name;
      province._label = label;
    }

    for (const prefecture of prefectures) {
      const point = labelPointFor(prefecture);
      const label = svgEl('text', {
        class: 'label prefecture-label',
        x: point[0],
        y: point[1],
        'data-prefecture': prefecture.code,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
      }, prefectureLabelLayer);
      label.textContent = prefecture.name;
      prefecture._label = label;
    }

    // 缓存 SVG 节点，后续刷新时不必反复 query。
    dom.mapSvg._layers = {
      prefectureLayer,
      provinceOutlineLayer,
      countyLayer,
      countryOutline,
      hoverOutline,
      labelLayer,
      provinceLabelLayer,
      prefectureLabelLayer,
      countyLabelLayer,
    };
  }

  function buildInset() {
    dom.insetSvg.replaceChildren();
    if (!islands.length) return;
    const bounds = bboxUnion(islands.map((f) => f._bbox));
    const width = 100;
    const height = 124;
    const aspect = width / height;
    let w = bounds.w * 1.24;
    let h = bounds.h * 1.24;
    if (w / h < aspect) w = h * aspect;
    else h = w / aspect;
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    dom.insetSvg.setAttribute('viewBox', `${cx - w / 2} ${cy - h / 2} ${w} ${h}`);
    const group = svgEl('g', { class: 'inset-islands' }, dom.insetSvg);
    for (const island of islands) {
      svgEl('path', { d: island._path, 'fill-rule': 'evenodd' }, group);
    }
    // 三沙市的两个县级单元在缩略图上用细点提示位置。
    for (const code of seaCountyCodes) {
      const county = countyByCode.get(code);
      if (!county) continue;
      svgEl('circle', {
        cx: county._center[0],
        cy: county._center[1],
        r: Math.max(0.45, Math.min(1.1, w / 58)),
        class: 'inset-dot',
      }, group);
    }
  }

  /* ---------------------------------------------------------------- */
  /* 视图投影 / 缩放                                                  */
  /* ---------------------------------------------------------------- */

  function mapAspect() {
    const rect = dom.mapCard.getBoundingClientRect();
    return Math.max(0.45, (rect.width || 1000) / (rect.height || 700));
  }

  function makeView(bbox, padding = 1.12, minWidth = 0) {
    const aspect = mapAspect();
    let w = Math.max(bbox.w * padding, 0.0001);
    let h = Math.max(bbox.h * padding, 0.0001);
    if (w / h < aspect) w = h * aspect;
    else h = w / aspect;
    if (minWidth && w < minWidth) {
      const scale = minWidth / w;
      w *= scale;
      h *= scale;
    }
    const cx = (bbox.minX + bbox.maxX) / 2;
    const cy = (bbox.minY + bbox.maxY) / 2;
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  }

  function nationalView() {
    return makeView(mainBounds, 1.08);
  }

  function setView(view, updateLabelsNow = true) {
    state.view = { ...view };
    if (canvasActive) {
      // 交互期间 SVG 整层隐藏，viewBox 留到交互结束后一次性提交，
      // 避免每帧对数千个 SVG 节点重新布局。
      drawCanvasMap();
      return;
    }
    applyViewToSvg(updateLabelsNow);
  }

  function applyViewToSvg(updateLabelsNow = true) {
    const view = state.view;
    if (!view) return;
    dom.mapSvg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
    updateZoomClasses();
    updateSeaCountyVisibility();
    if (updateLabelsNow) scheduleLabelUpdate();
  }

  function updateZoomClasses() {
    if (!state.view) return;
    const ratio = state.view.w / mainBounds.w;
    dom.mapSvg.classList.toggle('zoom-far', ratio > 0.45);
    dom.mapSvg.classList.toggle('zoom-mid', ratio <= 0.45 && ratio > 0.12);
    dom.mapSvg.classList.toggle('zoom-near', ratio <= 0.12);
    dom.mapSvg.classList.toggle('is-detail', Boolean(state.detail));
    dom.mapSvg.classList.toggle('mode-county', state.mode === 'county' && !state.detail);
    dom.mapSvg.classList.toggle('mode-detail', Boolean(state.detail));
  }

  function updateSeaCountyVisibility() {
    if (!state.view) return;
    const hideNationwide = state.mode === 'county' && !state.detail && state.view.w > mainBounds.w * 0.8;
    const hideAsContext = Boolean(state.detail) && state.detail !== 460300;
    for (const code of seaCountyCodes) {
      const county = countyByCode.get(code);
      if (county?._el) county._el.style.display = hideNationwide || hideAsContext ? 'none' : '';
    }
    const seaPref = prefectureByCode.get(460300);
    if (seaPref?._el) {
      const showSeaPref = state.detail === 460300 ||
        (state.mode === 'county' && !state.detail && state.view.w < mainBounds.w * 0.8);
      seaPref._el.style.display = showSeaPref ? '' : 'none';
    }
  }

  function cancelAnimation() {
    if (animationFrame) {
      cancelAnimationFrame(animationFrame);
      animationFrame = null;
    }
  }

  function animateTo(target, duration = 520) {
    cancelAnimation();
    beginInteraction();
    const start = { ...state.view };
    const t0 = performance.now();
    const targetView = { ...target };
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);

    const step = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const e = ease(p);
      setView({
        x: start.x + (targetView.x - start.x) * e,
        y: start.y + (targetView.y - start.y) * e,
        w: start.w + (targetView.w - start.w) * e,
        h: start.h + (targetView.h - start.h) * e,
      }, false);
      if (p < 1) animationFrame = requestAnimationFrame(step);
      else {
        animationFrame = null;
        setView(targetView, false);
        endInteractionSoon();
      }
    };
    animationFrame = requestAnimationFrame(step);
  }

  function viewMetrics() {
    const rect = dom.mapSvg.getBoundingClientRect();
    const view = state.view;
    if (!view) return null;
    const scale = Math.min(rect.width / view.w, rect.height / view.h);
    return {
      rect,
      scale,
      offsetX: (rect.width - view.w * scale) / 2,
      offsetY: (rect.height - view.h * scale) / 2,
    };
  }

  function clientToMap(clientX, clientY) {
    const metrics = viewMetrics();
    if (!metrics) return { x: state.view.x + state.view.w / 2, y: state.view.y + state.view.h / 2 };
    return {
      x: state.view.x + (clientX - metrics.rect.left - metrics.offsetX) / metrics.scale,
      y: state.view.y + (clientY - metrics.rect.top - metrics.offsetY) / metrics.scale,
    };
  }

  function zoomAt(clientX, clientY, factor) {
    cancelAnimation();
    const view = state.view;
    if (!view) return;
    let newW = Math.max(MIN_VIEW_WIDTH, Math.min(MAX_VIEW_WIDTH, view.w * factor));
    const scale = newW / view.w;
    if (Math.abs(scale - 1) < 0.0001) return;
    const newH = view.h * scale;
    const point = clientToMap(clientX, clientY);
    const x = point.x - (point.x - view.x) * scale;
    const y = point.y - (point.y - view.y) * scale;
    setView({ x, y, w: newW, h: newH }, true);
  }

  function ensureCanvasSize() {
    const rect = dom.mapSvg.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (dom.mapCanvas.width !== width || dom.mapCanvas.height !== height) {
      dom.mapCanvas.width = width;
      dom.mapCanvas.height = height;
    }
    canvasDpr = dpr;
    canvasCtx = dom.mapCanvas.getContext('2d', { alpha: true });
    return { width, height, dpr };
  }

  function drawCanvasMap() {
    if (!state.view) return;
    const { width, height, dpr } = ensureCanvasSize();
    if (!canvasCtx) return;
    const ctx = canvasCtx;
    const view = state.view;
    const scale = Math.min(width / view.w, height / view.h);
    const offsetX = (width - view.w * scale) / 2;
    const offsetY = (height - view.h * scale) / 2;
    const lw = (px) => (px * dpr) / scale;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.setTransform(scale, 0, 0, scale, offsetX - view.x * scale, offsetY - view.y * scale);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.globalAlpha = 1;

    const overview = state.mode === 'prefecture' && !state.detail;
    const detail = Boolean(state.detail);
    const countyMode = state.mode === 'county' && !state.detail;
    const hideSea = countyMode && view.w > mainBounds.w * 0.8;

    if (countryFeature) {
      ctx.save();
      ctx.globalAlpha = 0.1;
      ctx.fillStyle = '#87988c';
      ctx.translate(0, (1.5 * dpr) / scale);
      ctx.fill(path2DFor(countryFeature));
      ctx.restore();

      ctx.fillStyle = BASE_FILL;
      ctx.globalAlpha = 1;
      ctx.fill(path2DFor(countryFeature));
    }

    const ratio = view.w / mainBounds.w;
    if (overview) {
      const prefW = ratio > 0.45 ? 0.45 : ratio > 0.12 ? 0.55 : 0.65;
      const prefA = ratio > 0.45 ? 0.3 : ratio > 0.12 ? 0.38 : 0.44;
      for (const pref of prefectures) {
        if (pref.code === 460300) continue;
        const aggregate = getCachedAggregate(pref.code);
        ctx.globalAlpha = aggregate.count ? 0.94 : 1;
        ctx.fillStyle = aggregate.count ? aggregate.mix : BASE_FILL;
        ctx.fill(path2DFor(pref));
        ctx.globalAlpha = 1;
        ctx.strokeStyle = `rgba(84, 98, 85, ${prefA})`;
        ctx.lineWidth = lw(prefW);
        ctx.stroke(path2DFor(pref));
      }
      ctx.strokeStyle = 'rgba(41, 56, 46, 0.66)';
      ctx.lineWidth = lw(ratio > 0.45 ? 1.05 : 1.15);
      for (const outline of provinceOutlines) ctx.stroke(path2DFor(outline));
    } else if (countyMode) {
      const countyW = ratio > 0.45 ? 0.28 : ratio > 0.12 ? 0.4 : 0.55;
      const countyA = ratio > 0.45 ? 0.26 : ratio > 0.12 ? 0.36 : 0.48;
      for (const county of counties) {
        if (hideSea && seaCountyCodes.includes(county.code)) continue;
        const ownColor = state.colors.get(county.code);
        const aggregate = getCachedAggregate(county.prefectureCode);
        if (ownColor) {
          ctx.globalAlpha = 1;
          ctx.fillStyle = ownColor;
          ctx.fill(path2DFor(county));
        } else if (aggregate.count > 0) {
          ctx.globalAlpha = 0.34;
          ctx.fillStyle = aggregate.mix;
          ctx.fill(path2DFor(county));
        }
        ctx.globalAlpha = 1;
        ctx.strokeStyle = `rgba(53, 68, 57, ${countyA})`;
        ctx.lineWidth = lw(countyW);
        ctx.stroke(path2DFor(county));
      }
    } else if (detail) {
      const selected = prefectureByCode.get(state.detail);
      for (const pref of prefectures) {
        if (pref.code === 460300 && pref !== selected) continue;
        ctx.globalAlpha = pref === selected ? 0.96 : 0.5;
        ctx.fillStyle = '#e9e2d2';
        ctx.fill(path2DFor(pref));
      }
      ctx.globalAlpha = 1;
      if (selected) {
        for (const code of selected._countyCodes) {
          const county = countyByCode.get(code);
          if (!county) continue;
          const ownColor = state.colors.get(code);
          const aggregate = getCachedAggregate(selected.code);
          if (ownColor) {
            ctx.globalAlpha = 1;
            ctx.fillStyle = ownColor;
            ctx.fill(path2DFor(county));
          } else if (aggregate.count > 0) {
            ctx.globalAlpha = 0.34;
            ctx.fillStyle = aggregate.mix;
            ctx.fill(path2DFor(county));
          }
          ctx.globalAlpha = 1;
          ctx.strokeStyle = 'rgba(53, 68, 57, 0.58)';
          ctx.lineWidth = lw(0.66);
          ctx.stroke(path2DFor(county));
        }
      }
    }

    if (!detail && countryFeature) {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(38, 52, 43, 0.82)';
      ctx.lineWidth = lw(1.6);
      ctx.stroke(path2DFor(countryFeature));
    }
  }

  function zoomBy(factor) {
    const rect = dom.mapCard.getBoundingClientRect();
    zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
  }

  function fitNational(animate = true) {
    const target = nationalView();
    if (animate) animateTo(target);
    else setView(target);
  }

  function fitDetail(prefecture, animate = true) {
    const target = makeView(prefecture._detailBBox, 1.28, 1.1);
    if (animate) animateTo(target);
    else setView(target);
  }

  function fitCountyContext(county) {
    const target = makeView(county._bbox, 2.5, 6);
    animateTo(target, 480);
  }

  /* ---------------------------------------------------------------- */
  /* 标签                                                             */
  /* ---------------------------------------------------------------- */

  function beginInteraction() {
    if (interactionTimer) {
      clearTimeout(interactionTimer);
      interactionTimer = null;
    }
    if (canvasActive && (canvasPan || canvasZoom)) commitInteraction();
    dom.mapSvg.classList.add('is-interacting');
    canvasActive = true;
    dom.mapCanvas.style.transformOrigin = '0 0';
    dom.mapCanvas.style.transform = 'none';
    dom.mapCanvas.style.willChange = 'transform';
    drawCanvasMap();
  }

  function commitInteraction() {
    if (!canvasActive) return;
    if (interactionTimer) {
      clearTimeout(interactionTimer);
      interactionTimer = null;
    }
    if (canvasZoom) {
      const { startView, scale: zoomScale, anchorMap } = canvasZoom;
      const newW = Math.max(MIN_VIEW_WIDTH, Math.min(MAX_VIEW_WIDTH, startView.w / zoomScale));
      const effectiveScale = startView.w / newW;
      const newH = startView.h / effectiveScale;
      state.view = {
        x: anchorMap.x - (anchorMap.x - startView.x) / effectiveScale,
        y: anchorMap.y - (anchorMap.y - startView.y) / effectiveScale,
        w: newW,
        h: newH,
      };
      canvasZoom = null;
    }
    canvasActive = false;
    dom.mapCanvas.style.transform = 'none';
    dom.mapCanvas.style.transformOrigin = '0 0';
    dom.mapCanvas.style.willChange = '';
    if (canvasCtx) {
      canvasCtx.setTransform(1, 0, 0, 1, 0, 0);
      canvasCtx.clearRect(0, 0, dom.mapCanvas.width, dom.mapCanvas.height);
    }
    dom.mapSvg.classList.remove('is-interacting');
    applyViewToSvg(false);
    scheduleLabelUpdate();
  }

  function endInteractionSoon() {
    if (interactionTimer) clearTimeout(interactionTimer);
    interactionTimer = setTimeout(commitInteraction, 150);
  }

  function scheduleLabelUpdate() {
    if (dom.mapSvg.classList.contains('is-interacting')) return;
    if (labelFrame) cancelAnimationFrame(labelFrame);
    labelFrame = requestAnimationFrame(() => {
      labelFrame = null;
      updateLabels();
    });
  }

  function updateLabels() {
    if (!state.view) return;
    const view = state.view;
    const mapWidth = dom.mapSvg.clientWidth || 1000;
    const scale = mapWidth / view.w;
    const layers = dom.mapSvg._layers;
    if (!layers) return;

    const countyLabelsOn = state.mode === 'county' && !state.detail && view.w < mainBounds.w * 0.10;
    const prefLabelThreshold = state.mode === 'prefecture' ? mainBounds.w * 0.20 : mainBounds.w * 0.15;
    const showPrefLabels = state.labels && !state.detail && !countyLabelsOn && view.w < prefLabelThreshold;

    const mapHeight = dom.mapSvg.clientHeight || 700;
    const provinceCandidates = [];
    if (state.labels && !state.detail && !countyLabelsOn) {
      for (const province of provinces) {
        if (!centerInView(province, view, -0.012)) continue;
        const screenW = province._bbox.w * scale;
        const screenH = province._bbox.h * scale;
        if (screenW < 21 && screenH < 16) continue;
        if ([110000, 120000, 310000, 810000, 820000].includes(province.code) && view.w > mainBounds.w * 0.22) continue;
        const [labelX, labelY] = labelPointFor(province);
        const sx = (labelX - view.x) * scale;
        const sy = (labelY - view.y) * scale;
        if (!labelScreenSafe(sx, sy, mapWidth, mapHeight)) continue;
        provinceCandidates.push({ province, screenW, screenH, area: screenW * screenH, sx, sy });
      }
      provinceCandidates.sort((a, b) => b.area - a.area);
    }
    const activeProvinceLabels = [];
    const provinceOccupied = [];
    const provinceFontPx = mapWidth < 560 ? 11 : 12.5;
    const maxProvinceLabels = mapWidth < 560 ? 9 : 40;
    for (const candidate of provinceCandidates.slice(0, maxProvinceLabels)) {
      const { province, sx, sy } = candidate;
      const labelW = Math.max(20, (SHORT_PROVINCE[province.code] || province.name).length * provinceFontPx * 0.95) + 4;
      const box = {
        left: sx - labelW / 2,
        right: sx + labelW / 2,
        top: sy - 7,
        bottom: sy + 7,
      };
      const overlaps = provinceOccupied.some((other) => !(
        box.right < other.left ||
        box.left > other.right ||
        box.bottom < other.top ||
        box.top > other.bottom
      ));
      const visible = !overlaps;
      applyLabel(province._label, visible, provinceFontPx, scale, 'province-label');
      if (visible) {
        provinceOccupied.push(box);
        activeProvinceLabels.push(province._label);
      }
    }
    for (const province of provinces) {
      if (!activeProvinceLabels.includes(province._label)) {
        applyLabel(province._label, false, provinceFontPx, scale, 'province-label');
      }
    }

    const activePrefLabels = [];
    const prefOccupied = [];
    const prefCandidates = [];
    if (showPrefLabels) {
      for (const prefecture of prefectures) {
        if (!centerInView(prefecture, view, -0.012)) continue;
        const screenW = prefecture._bbox.w * scale;
        const screenH = prefecture._bbox.h * scale;
        if (screenW < 18 && screenH < 13) continue;
        prefCandidates.push({ prefecture, screenW, screenH, area: screenW * screenH });
      }
      prefCandidates.sort((a, b) => b.area - a.area);
      for (const candidate of prefCandidates.slice(0, 42)) {
        const { prefecture } = candidate;
        const [labelX, labelY] = labelPointFor(prefecture);
        const sx = (labelX - view.x) * scale;
        const sy = (labelY - view.y) * scale;
        const labelW = Math.max(22, prefecture.name.length * 9.5 * 0.95) + 4;
        const box = {
          left: sx - labelW / 2,
          right: sx + labelW / 2,
          top: sy - 7,
          bottom: sy + 7,
        };
        const overlaps = prefOccupied.some((other) => !(
          box.right < other.left ||
          box.left > other.right ||
          box.bottom < other.top ||
          box.top > other.bottom
        ));
        const visible = !overlaps && labelScreenSafe(sx, sy, mapWidth, mapHeight);
        applyLabel(prefecture._label, visible, 9.5, scale, 'prefecture-label');
        if (visible) {
          prefOccupied.push(box);
          activePrefLabels.push(prefecture._label);
        }
      }
    }
    for (const prefecture of prefectures) {
      if (!activePrefLabels.includes(prefecture._label)) {
        applyLabel(prefecture._label, false, 9.5, scale, 'prefecture-label');
      }
    }

    updateCountyLabels(view, scale);
  }

  function labelScreenSafe(sx, sy, mapWidth, mapHeight) {
    const mobile = window.innerWidth <= 700;
    const top = mobile ? 72 : 104;
    const bottom = mobile ? 54 : 48;
    const side = 18;
    if (sx < side || sx > mapWidth - side || sy < top || sy > mapHeight - bottom) return false;
    const insetW = mobile ? 82 : 132;
    const insetH = mobile ? 92 : 178;
    if (sx > mapWidth - insetW && sy > mapHeight - insetH) return false;
    return true;
  }

  function centerInView(feature, view, margin = 0) {
    const padX = view.w * margin;
    const padY = view.h * margin;
    const [x, y] = labelPointFor(feature);
    return (
      x > view.x - padX &&
      x < view.x + view.w + padX &&
      y > view.y - padY &&
      y < view.y + view.h + padY
    );
  }

  const activeCountyLabels = new Set();

  function ensureCountyLabel(county) {
    if (county._label) return county._label;
    const layers = dom.mapSvg._layers;
    const point = labelPointFor(county);
    const label = svgEl('text', {
      class: 'label county-label',
      x: point[0],
      y: point[1],
      'data-county': county.code,
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
      style: 'display:none',
    }, layers.countyLabelLayer);
    label.textContent = county.name;
    county._label = label;
    return label;
  }

  function countyLabelFitsAt(county, x, y, halfW, halfH) {
    const probes = [
      [-1, -1], [0, -1], [1, -1],
      [-1, 0], [0, 0], [1, 0],
      [-1, 1], [0, 1], [1, 1],
    ];
    return probes.every(([dx, dy]) => pointInFeature(county, x + dx * halfW, y + dy * halfH));
  }

  function countyLabelFits(county, scale, fontPx) {
    const [x, y] = labelPointFor(county);
    const labelW = Math.max(18, county.name.length * fontPx * 0.98) + 4;
    const labelH = Math.max(10, fontPx * 1.43);
    return countyLabelFitsAt(county, x, y, labelW / (2 * scale), labelH / (2 * scale));
  }

  function findCountyLabelPoint(county, scale, fontPx) {
    const polys = projectedPolygons(county);
    if (!polys.length) return null;
    let rings = polys[0];
    let bestArea = Math.abs(ringArea(rings[0]));
    for (const polygon of polys) {
      const area = Math.abs(ringArea(polygon[0]));
      if (area > bestArea) {
        bestArea = area;
        rings = polygon;
      }
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const ring of rings) {
      for (const [x, y] of ring) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    const boxW = maxX - minX;
    const boxH = maxY - minY;
    if (!(boxW > 0) || !(boxH > 0)) return null;
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const labelW = Math.max(18, county.name.length * fontPx * 0.98) + 4;
    const labelH = Math.max(10, fontPx * 1.43);
    const halfW = labelW / (2 * scale);
    const halfH = labelH / (2 * scale);
    const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
    let best = null;

    const consider = (x, y) => {
      if (!countyLabelFitsAt(county, x, y, halfW, halfH)) return;
      const dist = Math.abs(x - centerX) / boxW + Math.abs(y - centerY) / boxH;
      if (!best || dist < best.dist) best = { x, y, dist };
    };

    for (let i = 1; i <= 19; i += 1) {
      const y = minY + boxH * (i / 20);
      for (const [left, right] of spansAtY(rings, y)) {
        if (right - left < halfW * 2) continue;
        consider(clamp(centerX, left + halfW, right - halfW), y);
      }
    }
    for (let i = 1; i <= 19; i += 1) {
      const x = minX + boxW * (i / 20);
      for (const [top, bottom] of spansAtX(rings, x)) {
        if (bottom - top < halfH * 2) continue;
        consider(x, clamp(centerY, top + halfH, bottom - halfH));
      }
    }
    return best ? [best.x, best.y] : null;
  }

  function updateCountyLabels(view, scale) {
    if (!state.labels) {
      for (const label of activeCountyLabels) applyLabel(label, false, 9.8, scale, 'county-label');
      activeCountyLabels.clear();
      return;
    }

    const candidates = [];
    const inDetail = Boolean(state.detail);
    const countyModeLabels = state.mode === 'county' && !inDetail && view.w < mainBounds.w * 0.10;
    const seaLabels = state.mode === 'county' && !inDetail && !countyModeLabels && view.w < mainBounds.w * 0.8;
    if (!inDetail && !countyModeLabels && !seaLabels) {
      for (const label of activeCountyLabels) applyLabel(label, false, 9.8, scale, 'county-label');
      activeCountyLabels.clear();
      return;
    }

    let source = countyModeLabels ? counties : seaCountyCodes.map((code) => countyByCode.get(code)).filter(Boolean);
    if (inDetail) {
      const pref = prefectureByCode.get(state.detail);
      if (!pref) return;
      source = pref._countyCodes.map((code) => countyByCode.get(code)).filter(Boolean);
    }

    const mapWidth = dom.mapSvg.clientWidth || 1000;
    const mapHeight = dom.mapSvg.clientHeight || 700;
    for (const county of source) {
      // 先做 bbox 剔除，避免为全国 2,875 个县都计算标签锚点。
      if (
        county._bbox.maxX < view.x ||
        county._bbox.minX > view.x + view.w ||
        county._bbox.maxY < view.y ||
        county._bbox.minY > view.y + view.h
      ) continue;
      if (!centerInView(county, view, 0)) continue;
      const screenW = county._bbox.w * scale;
      const screenH = county._bbox.h * scale;
      if (screenW < 10 && screenH < 8) continue;
      const [labelX, labelY] = labelPointFor(county);
      const sx = (labelX - view.x) * scale;
      const sy = (labelY - view.y) * scale;
      if (!labelScreenSafe(sx, sy, mapWidth, mapHeight)) continue;
      candidates.push({ county, area: screenW * screenH, screenW, sx, sy });
    }

    // 小县（尤其中心城区的区）标签容易挤在一起；优先保留面积大的县，
    // 其余通过悬停查看。
    candidates.sort((a, b) => b.area - a.area);
    const limit = inDetail ? candidates.length : 120;
    const occupied = [];
    const nextActive = new Set();

    for (const candidate of candidates.slice(0, limit)) {
      const { county } = candidate;
      const label = ensureCountyLabel(county);
      let labelPx = 9.8;
      let fits = false;
      for (const px of [9.8, 8.8, 7.8, 6.8, 6.0, 5.2]) {
        if (!countyLabelFits(county, scale, px)) {
          const better = findCountyLabelPoint(county, scale, px);
          if (better) county._labelPoint = better;
        }
        if (countyLabelFits(county, scale, px)) {
          labelPx = px;
          fits = true;
          break;
        }
        labelPx = px;
      }
      const [labelX, labelY] = labelPointFor(county);
      label.setAttribute('x', labelX);
      label.setAttribute('y', labelY);
      const sx = (labelX - view.x) * scale;
      const sy = (labelY - view.y) * scale;
      const labelW = Math.max(18, county.name.length * labelPx * 0.98) + 4;
      const labelH = Math.max(10, labelPx * 1.43);
      const box = {
        left: sx - labelW / 2,
        right: sx + labelW / 2,
        top: sy - labelH / 2,
        bottom: sy + labelH / 2,
      };
      const overlaps = occupied.some((other) => !(
        box.right < other.left ||
        box.left > other.right ||
        box.bottom < other.top ||
        box.top > other.bottom
      ));
      const visible = !overlaps && fits;
      applyLabel(label, visible, labelPx, scale, 'county-label');
      if (visible) {
        occupied.push(box);
        nextActive.add(label);
      }
    }

    for (const label of activeCountyLabels) {
      if (!nextActive.has(label)) applyLabel(label, false, 9.8, scale, 'county-label');
    }
    activeCountyLabels.clear();
    for (const label of nextActive) activeCountyLabels.add(label);
  }

  function applyLabel(label, visible, px, scale, extraClass) {
    if (!label) return;
    if (label._visible === visible && label._px === px && Math.abs((label._scale || 0) - scale) < 0.0001) {
      return;
    }
    label._visible = visible;
    label._px = px;
    label._scale = scale;
    label.style.display = visible ? '' : 'none';
    if (!visible) return;
    const fontSize = Math.max(0.0001, px / scale);
    const halo = Math.max(0.0001, 2.2 / scale);
    label.style.fontSize = `${fontSize}px`;
    label.style.strokeWidth = `${halo}px`;
    if (extraClass) label.setAttribute('class', `label ${extraClass}`);
  }

  /* ---------------------------------------------------------------- */
  /* 聚合颜色 / 视觉刷新                                              */
  /* ---------------------------------------------------------------- */

  function hexToRgb(hex) {
    const value = hex.replace('#', '');
    return {
      r: parseInt(value.slice(0, 2), 16),
      g: parseInt(value.slice(2, 4), 16),
      b: parseInt(value.slice(4, 6), 16),
    };
  }

  function rgbToHex(r, g, b) {
    return `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  }

  function mixColors(entries) {
    if (!entries.length) return null;
    if (entries.length === 1) return entries[0].color;
    let total = 0;
    let r = 0;
    let g = 0;
    let b = 0;
    for (const entry of entries) {
      const rgb = hexToRgb(entry.color);
      const weight = entry.count;
      total += weight;
      r += rgb.r * weight;
      g += rgb.g * weight;
      b += rgb.b * weight;
    }
    return rgbToHex(r / total, g / total, b / total);
  }

  function getAggregate(prefectureCode) {
    const pref = prefectureByCode.get(prefectureCode);
    if (!pref) return { count: 0, colors: [], mix: null };
    const counts = new Map();
    for (const code of pref._countyCodes) {
      const color = state.colors.get(code);
      if (!color) continue;
      counts.set(color, (counts.get(color) || 0) + 1);
    }
    if (!counts.size) return { count: 0, colors: [], mix: null };
    const entries = [...counts.entries()].map(([color, count]) => ({ color, count }));
    let count = 0;
    for (const entry of entries) count += entry.count;
    return {
      count,
      colors: entries.map((entry) => entry.color),
      mix: mixColors(entries),
    };
  }

  function getCachedAggregate(prefectureCode) {
    if (!aggCache.has(prefectureCode)) aggCache.set(prefectureCode, getAggregate(prefectureCode));
    return aggCache.get(prefectureCode);
  }

  function getStats() {
    const prefSet = new Set();
    const provSet = new Set();
    let count = 0;
    for (const code of state.colors.keys()) {
      const county = countyByCode.get(code);
      if (!county) continue;
      count += 1;
      prefSet.add(county.prefectureCode);
      provSet.add(county.provinceCode);
    }
    return { count, prefectures: prefSet.size, provinces: provSet.size };
  }

  function colorCountyPath(county, aggregate) {
    const el = county._el;
    if (!el) return;
    const ownColor = state.colors.get(county.code);
    const overview = state.mode === 'prefecture' && !state.detail;
    const inDetail = Boolean(state.detail);
    if (inDetail && state.detail !== county.prefectureCode) {
      el.style.display = 'none';
      return;
    }
    el.style.display = '';
    if (ownColor) {
      el.style.fill = ownColor;
      el.style.fillOpacity = '1';
      el.classList.remove('is-linked');
    } else if (!overview && aggregate.count > 0) {
      el.style.fill = aggregate.mix;
      el.style.fillOpacity = '0.34';
      el.classList.add('is-linked');
    } else {
      // 未涂色县由底层的国家填充提供底色；透明填充可以显著减少
      // 拖动/缩放时浏览器的重绘量，同时保留 pointer-events。
      el.style.fill = 'transparent';
      el.style.fillOpacity = '1';
      el.classList.remove('is-linked');
    }
  }

  function colorPrefecturePath(prefecture, aggregate) {
    const el = prefecture._el;
    if (!el) return;
    const overview = state.mode === 'prefecture' && !state.detail;
    el.style.fillOpacity = '1';
    el.style.opacity = '1';
    el.style.stroke = overview ? '' : 'none';
    el.style.pointerEvents = overview ? 'auto' : 'none';
    el.classList.toggle('is-touched', aggregate.count > 0);

    if (overview) {
      el.style.fill = aggregate.count > 0 ? aggregate.mix : BASE_FILL;
      el.style.fillOpacity = aggregate.count > 0 ? '.94' : '1';
      el.classList.remove('is-dimmed', 'is-context', 'is-selected-context');
    } else if (state.mode === 'county') {
      el.style.fill = BASE_FILL;
      el.classList.remove('is-dimmed', 'is-selected-context');
    } else {
      const selected = prefecture.code === state.detail;
      el.style.fill = '#e9e2d2';
      el.style.opacity = selected ? '0.96' : '0.5';
      el.classList.toggle('is-dimmed', !selected);
      el.classList.toggle('is-selected-context', selected);
    }
  }

  function refreshPrefecture(prefectureCode) {
    aggCache.delete(prefectureCode);
    const pref = prefectureByCode.get(prefectureCode);
    if (!pref) return;
    const aggregate = getCachedAggregate(prefectureCode);
    colorPrefecturePath(pref, aggregate);
    for (const code of pref._countyCodes) {
      const county = countyByCode.get(code);
      if (county) colorCountyPath(county, aggregate);
    }
  }

  function refreshAll() {
    if (canvasActive) commitInteraction();
    aggCache.clear();
    const overview = state.mode === 'prefecture' && !state.detail;
    const layers = dom.mapSvg._layers;
    if (!layers) return;
    layers.countyLayer.style.display = overview ? 'none' : '';
    layers.prefectureLayer.style.display = '';
    if (layers.provinceOutlineLayer) {
      layers.provinceOutlineLayer.style.display = overview ? '' : 'none';
    }

    for (const prefecture of prefectures) {
      const aggregate = getCachedAggregate(prefecture.code);
      colorPrefecturePath(prefecture, aggregate);
      for (const code of prefecture._countyCodes) {
        const county = countyByCode.get(code);
        if (county) colorCountyPath(county, aggregate);
      }
    }

    updateSeaCountyVisibility();
    updateStats();
    updateChrome();
    scheduleLabelUpdate();
  }

  function updateStats() {
    const stats = getStats();
    const total = counties.length;
    const percent = total ? (stats.count / total) * 100 : 0;
    dom.countyCount.textContent = stats.count.toLocaleString('zh-CN');
    dom.prefectureCount.textContent = stats.prefectures.toLocaleString('zh-CN');
    dom.provinceCount.textContent = stats.provinces.toLocaleString('zh-CN');
    dom.progressBar.style.width = stats.count ? `${Math.max(percent, 0.8)}%` : '0%';
    if (!stats.count) {
      dom.progressCopy.textContent = '还没有涂过色。选一个颜色，从一座县开始。';
    } else {
      dom.progressCopy.textContent = `已涂 ${stats.count.toLocaleString('zh-CN')} 个县，占全部 ${total.toLocaleString('zh-CN')} 个县级单位的 ${percent.toFixed(1)}%。`;
    }
  }

  function updateChrome() {
    const modeButtons = document.querySelectorAll('.mode-btn');
    for (const button of modeButtons) {
      const active = button.dataset.mode === state.mode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    }

    const toolButtons = document.querySelectorAll('.tool-btn');
    for (const button of toolButtons) {
      const active = button.dataset.tool === state.tool;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    }

    dom.backBtn.hidden = !state.detail;
    dom.labelsBtn.setAttribute('aria-pressed', String(state.labels));
    dom.undoBtn.disabled = history.length === 0;
    dom.redoBtn.disabled = future.length === 0;

    if (state.detail) {
      const pref = prefectureByCode.get(state.detail);
      if (pref) {
        const province = provinceByCode.get(pref.provinceCode);
        const aggregate = getCachedAggregate(pref.code);
        dom.crumb.textContent = pref.name;
        dom.crumbSub.textContent = `${province ? province.name : ''} · ${pref._countyCodes.length} 个县级单位 · 已涂 ${aggregate.count} 个`;
      }
    } else if (state.mode === 'county') {
      dom.crumb.textContent = '中国';
      dom.crumbSub.textContent = '县级模式 · 直接点击县，父级自动联动';
    } else {
      dom.crumb.textContent = '中国';
      dom.crumbSub.textContent = '点击地级市，进入县级涂色';
    }

    if (state.detail) {
      dom.mapHint.innerHTML = '<span class="hint-key">点击 / 拖动县</span> 涂色 <span class="hint-sep"></span><span class="hint-key">右键</span> 擦除 <span class="hint-sep"></span><span class="hint-key">滚轮</span> 缩放';
    } else if (state.mode === 'county') {
      dom.mapHint.innerHTML = '<span class="hint-key">点击 / 拖动县</span> 涂色 <span class="hint-sep"></span><span class="hint-key">右键</span> 擦除 <span class="hint-sep"></span><span class="hint-key">滚轮</span> 缩放';
    } else {
      dom.mapHint.innerHTML = '<span class="hint-key">点击地级市</span> 进入县界 <span class="hint-sep"></span><span class="hint-key">悬停</span> 查看市名 <span class="hint-sep"></span><span class="hint-key">滚轮</span> 缩放';
    }

    dom.mapCanvas.classList.toggle('is-hand', state.tool === 'move');
    dom.mapCanvas.classList.toggle('is-erase', state.tool === 'erase');
    dom.mapCanvas.classList.toggle('is-brush', state.tool === 'paint');
    updateColorUI();
  }

  /* ---------------------------------------------------------------- */
  /* 颜色与工具                                                       */
  /* ---------------------------------------------------------------- */

  function buildPalette() {
    dom.palette.replaceChildren();
    for (const color of PALETTE) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'swatch';
      button.dataset.hex = color.hex;
      button.title = `${color.name} ${color.hex}`;
      button.setAttribute('aria-label', color.name);
      button.style.background = color.hex;
      button.style.setProperty('--swatch-check', luminance(color.hex) > 0.62 ? '#1f2a24' : '#fff8ec');
      button.addEventListener('click', () => {
        setActiveColor(color.hex, color.name, true);
      });
      dom.palette.appendChild(button);
    }
  }

  function luminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  }

  function colorNameFor(hex) {
    const match = PALETTE.find((color) => color.hex.toUpperCase() === hex.toUpperCase());
    return match ? match.name : '自定义';
  }

  function setActiveColor(hex, name = null, switchTool = false) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return;
    state.activeColor = hex.toUpperCase();
    state.activeName = name || colorNameFor(hex);
    if (switchTool && state.tool !== 'paint') setTool('paint');
    updateColorUI();
    scheduleSave(180);
  }

  function updateColorUI() {
    const color = state.activeColor;
    const name = state.activeName || colorNameFor(color);
    dom.colorName.textContent = name;
    dom.customSwatch.style.background = color;
    dom.customHex.textContent = color;
    dom.customColor.value = color.toLowerCase();
    dom.chipDot.style.background = color;
    dom.chipLabel.textContent = name;
    dom.chipHex.textContent = color;
    for (const swatch of dom.palette.querySelectorAll('.swatch')) {
      swatch.classList.toggle('is-active', swatch.dataset.hex.toUpperCase() === color.toUpperCase());
    }
  }

  function setTool(tool) {
    if (!['paint', 'erase', 'move'].includes(tool)) return;
    state.tool = tool;
    updateChrome();
  }

  /* ---------------------------------------------------------------- */
  /* 历史 / 持久化                                                    */
  /* ---------------------------------------------------------------- */

  function snapshotColors() {
    return new Map(state.colors);
  }

  function mapsEqual(a, b) {
    if (a.size !== b.size) return false;
    for (const [key, value] of a) {
      if (b.get(key) !== value) return false;
    }
    return true;
  }

  function recordHistory(before) {
    if (mapsEqual(before, state.colors)) return false;
    history.push(before);
    if (history.length > HISTORY_LIMIT) history.shift();
    future = [];
    updateChrome();
    return true;
  }

  function undo() {
    if (!history.length) return;
    future.push(snapshotColors());
    state.colors = history.pop();
    refreshAll();
    saveNow();
    hideTooltip();
  }

  function redo() {
    if (!future.length) return;
    history.push(snapshotColors());
    state.colors = future.pop();
    refreshAll();
    saveNow();
    hideTooltip();
  }

  function formatTime(date = new Date()) {
    return new Intl.DateTimeFormat('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }

  function setSaveStatus(text, kind = 'ok') {
    dom.saveText.textContent = text;
    dom.saveStatus.classList.toggle('is-error', kind === 'error');
    dom.saveStatus.classList.toggle('is-saving', kind === 'saving');
  }

  function storagePayload() {
    return {
      app: 'china-map-paint',
      version: 1,
      savedAt: new Date().toISOString(),
      activeColor: state.activeColor,
      colors: Object.fromEntries([...state.colors.entries()].sort((a, b) => a[0] - b[0])),
    };
  }

  function saveNow() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    try {
      const payload = storagePayload();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      state.savedAt = new Date();
      state.storageAvailable = true;
      setSaveStatus(`已保存 · ${formatTime(state.savedAt)}`);
      dom.saveStatus.classList.remove('is-error', 'is-saving');
    } catch (error) {
      state.storageAvailable = false;
      setSaveStatus('本地存储不可用', 'error');
    }
  }

  function scheduleSave(delay = 260) {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, delay);
  }

  function loadSaved() {
    let raw = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      state.storageAvailable = false;
      return 0;
    }
    if (!raw) return 0;
    let payload;
    try {
      payload = JSON.parse(raw);
    } catch (error) {
      return 0;
    }
    const source = payload?.colors && typeof payload.colors === 'object'
      ? payload.colors
      : payload?.counties && typeof payload.counties === 'object'
        ? payload.counties
        : payload;
    if (!source || typeof source !== 'object') return 0;
    let restored = 0;
    for (const [rawCode, rawColor] of Object.entries(source)) {
      const code = Number(rawCode);
      if (!countyByCode.has(code) || typeof rawColor !== 'string' || !/^#[0-9a-f]{6}$/i.test(rawColor)) continue;
      state.colors.set(code, rawColor.toUpperCase());
      restored += 1;
    }
    if (payload?.activeColor && /^#[0-9a-f]{6}$/i.test(payload.activeColor)) {
      state.activeColor = payload.activeColor.toUpperCase();
      state.activeName = colorNameFor(state.activeColor);
    }
    if (payload?.savedAt) {
      const date = new Date(payload.savedAt);
      if (!Number.isNaN(date.getTime())) state.savedAt = date;
    }
    return restored;
  }

  /* ---------------------------------------------------------------- */
  /* 操作：模式 / 进入地级市 / 涂色                                   */
  /* ---------------------------------------------------------------- */

  function setMode(mode) {
    if (!['prefecture', 'county'].includes(mode)) return;
    if (state.mode === mode) {
      if (state.detail) closeDetail();
      else fitNational(true);
      return;
    }
    state.mode = mode;
    state.detail = null;
    hideTooltip();
    refreshAll();
    fitNational(true);
    if (window.innerWidth <= 1000) {
      dom.mapCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function openPrefecture(code, options = {}) {
    const prefecture = prefectureByCode.get(Number(code));
    if (!prefecture) return;
    if (state.mode !== 'prefecture') {
      state.mode = 'prefecture';
    }
    state.detail = prefecture.code;
    hideTooltip();
    refreshAll();
    fitDetail(prefecture, true);
    if (options.highlightCounty) {
      setTimeout(() => flashCounty(options.highlightCounty), 580);
    }
    if (window.innerWidth <= 1000) {
      dom.mapCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function closeDetail() {
    if (!state.detail) return;
    state.detail = null;
    hideTooltip();
    refreshAll();
    fitNational(true);
  }

  function paintCounty(code, color, options = {}) {
    const numericCode = Number(code);
    if (!countyByCode.has(numericCode)) return false;
    if (color === undefined || color === null) {
      if (!state.colors.has(numericCode)) return false;
      state.colors.delete(numericCode);
    } else {
      if (state.colors.get(numericCode) === color) return false;
      state.colors.set(numericCode, color);
    }
    const county = countyByCode.get(numericCode);
    aggCache.delete(county.prefectureCode);
    if (options.deferUi) return true;
    refreshPrefecture(county.prefectureCode);
    updateStats();
    updateChrome();
    if (options.save !== false) scheduleSave();
    return true;
  }

  function eraseCounty(code, options = {}) {
    return paintCounty(code, null, options);
  }

  function clearAll() {
    if (!state.colors.size) {
      showToast('地图已经是空白状态');
      return;
    }
    const before = snapshotColors();
    state.colors = new Map();
    refreshAll();
    recordHistory(before);
    saveNow();
    showToast('已清空所有涂色，可撤销');
  }

  /* ---------------------------------------------------------------- */
  /* 提示 / 悬浮信息                                                  */
  /* ---------------------------------------------------------------- */

  function showToast(message, type = 'ok', duration = 2600) {
    if (toastTimer) clearTimeout(toastTimer);
    if (toastHideTimer) clearTimeout(toastHideTimer);
    toastHideTimer = null;
    dom.toast.textContent = message;
    dom.toast.classList.toggle('is-error', type === 'error');
    dom.toast.hidden = false;
    requestAnimationFrame(() => dom.toast.classList.add('is-visible'));
    toastTimer = setTimeout(() => {
      dom.toast.classList.remove('is-visible');
      toastHideTimer = setTimeout(() => {
        dom.toast.hidden = true;
        toastHideTimer = null;
      }, 220);
    }, duration);
  }

  function hideTooltip() {
    if (tooltipTimer) {
      clearTimeout(tooltipTimer);
      tooltipTimer = null;
    }
    dom.tooltip.classList.remove('is-visible');
    hoveredFeature = null;
    dom.tooltip.hidden = true;
    const outline = dom.mapSvg._layers?.hoverOutline;
    if (outline) {
      outline.removeAttribute('d');
      outline.style.display = 'none';
    }
  }

  function showHoverOutline(feature) {
    const outline = dom.mapSvg._layers?.hoverOutline;
    if (!outline) return;
    if (!feature || !feature._path) {
      outline.removeAttribute('d');
      outline.style.display = 'none';
      return;
    }
    outline.setAttribute('d', feature._path);
    outline.style.display = '';
  }

  function tooltipHTMLForFeature(feature) {
    if (!feature) return '';
    if (feature.level === 'county') {
      const province = provinceByCode.get(feature.provinceCode);
      const prefecture = prefectureByCode.get(feature.prefectureCode);
      const color = state.colors.get(feature.code);
      const aggregate = getCachedAggregate(feature.prefectureCode);
      const name = escapeHTML(feature.name);
      const path = feature.prefectureCode === feature.provinceCode
        ? escapeHTML(province?.name || '')
        : `${escapeHTML(province?.name || '')} · ${escapeHTML(prefecture?.name || '')}`;
      let row;
      if (color) {
        row = `<span class="tooltip-dot has-color" style="background:${color}"></span>已涂色 ${escapeHTML(color)}`;
      } else if (aggregate.count > 0) {
        row = `<span class="tooltip-dot" style="background:${aggregate.mix};opacity:.55"></span>未涂色 · 父级联动着色`;
      } else {
        row = '<span class="tooltip-dot"></span>未涂色';
      }
      return `<div class="tooltip-name">${name}</div><div class="tooltip-path">${path}</div><div class="tooltip-row">${row}</div>`;
    }
    if (feature.level === 'prefecture') {
      const province = provinceByCode.get(feature.provinceCode);
      const aggregate = getCachedAggregate(feature.code);
      let row;
      if (aggregate.count > 0) {
        row = `<span class="tooltip-dot" style="background:${aggregate.mix}"></span>已涂 ${aggregate.count} 县 · 整市联动 <span class="tooltip-badge">${aggregate.colors.length > 1 ? `${aggregate.colors.length} 色` : ''}</span>`;
      } else {
        row = '<span class="tooltip-dot"></span>尚未涂色 · 点击进入';
      }
      return `<div class="tooltip-name">${escapeHTML(feature.name)}</div><div class="tooltip-path">${escapeHTML(province?.name || '')} · ${feature._countyCodes.length} 个县级单位</div><div class="tooltip-row">${row}</div>`;
    }
    return '';
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[char]));
  }

  function showTooltip(feature, clientX, clientY) {
    if (!feature) {
      hideTooltip();
      return;
    }
    hoveredFeature = feature;
    const html = tooltipHTMLForFeature(feature);
    if (!html) {
      hideTooltip();
      return;
    }
    showHoverOutline(feature);
    if (tooltipTimer) clearTimeout(tooltipTimer);
    dom.tooltip.innerHTML = html;
    dom.tooltip.hidden = false;
    tooltipTimer = setTimeout(() => {
      dom.tooltip.classList.add('is-visible');
      tooltipTimer = null;
    }, 10);
    positionTooltip(clientX, clientY);
  }

  function positionTooltip(clientX, clientY) {
    if (dom.tooltip.hidden) return;
    const gap = 14;
    const rect = dom.tooltip.getBoundingClientRect();
    let left = clientX + gap;
    let top = clientY + gap;
    if (left + rect.width > window.innerWidth - 10) left = clientX - rect.width - gap;
    if (top + rect.height > window.innerHeight - 10) top = clientY - rect.height - gap;
    if (left < 8) left = 8;
    if (top < 8) top = 8;
    dom.tooltip.style.left = `${left}px`;
    dom.tooltip.style.top = `${top}px`;
  }

  function flashCounty(code) {
    const county = countyByCode.get(code);
    if (!county?._el) return;
    county._el.classList.remove('is-flashing');
    // 强制重排以重新触发动画。
    void county._el.getBoundingClientRect();
    county._el.classList.add('is-flashing');
    setTimeout(() => county._el?.classList.remove('is-flashing'), 2100);
  }

  function flashPrefecture(code) {
    const pref = prefectureByCode.get(code);
    if (!pref?._el) return;
    pref._el.classList.remove('is-flashing');
    void pref._el.getBoundingClientRect();
    pref._el.classList.add('is-flashing');
    setTimeout(() => pref._el?.classList.remove('is-flashing'), 2100);
  }

  /* ---------------------------------------------------------------- */
  /* 指针：悬停 / 平移 / 涂色                                         */
  /* ---------------------------------------------------------------- */

  function featureAtPoint(clientX, clientY) {
    if (!state.view) return null;
    const point = clientToMap(clientX, clientY);
    let candidates;
    if (state.detail) {
      const pref = prefectureByCode.get(state.detail);
      if (!pref) return null;
      candidates = pref._countyCodes.map((code) => countyByCode.get(code)).filter(Boolean);
    } else if (state.mode === 'county') {
      candidates = counties.filter((county) => {
        if (seaCountyCodes.includes(county.code) && state.view.w > mainBounds.w * 0.8) return false;
        return true;
      });
    } else {
      candidates = prefectures.filter((pref) => pref.code !== 460300);
    }
    for (const feature of candidates) {
      if (pointInFeature(feature, point.x, point.y)) return feature;
    }
    return null;
  }

  function canPaint() {
    return state.mode === 'county' || Boolean(state.detail);
  }

  function startPan(event, options = {}) {
    cancelAnimation();
    if (canvasActive) commitInteraction();
    canvasPan = null;
    hideTooltip();
    gesture = {
      type: 'pan',
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      view: { ...state.view },
      target: options.target || featureAtPoint(event.clientX, event.clientY),
      button: event.button,
      eraseOnClick: Boolean(options.eraseOnClick),
    };
    try { dom.mapCanvas.setPointerCapture(event.pointerId); } catch (e) {}
    dom.mapCanvas.classList.add('is-panning');
  }

  function startPaint(event, county) {
    if (canvasActive) commitInteraction();
    beginInteraction();
    hideTooltip();
    gesture = {
      type: 'paint',
      pointerId: event.pointerId,
      before: snapshotColors(),
      changed: false,
      visited: new Set(),
      prefs: new Set(),
      erase: state.tool === 'erase',
      button: event.button,
    };
    try { dom.mapCanvas.setPointerCapture(event.pointerId); } catch (e) {}
    paintFromGesture(county.code);
    event.preventDefault();
  }

  function paintFromGesture(code) {
    if (!gesture || gesture.type !== 'paint') return;
    if (gesture.visited.has(code)) return;
    gesture.visited.add(code);
    const county = countyByCode.get(code);
    if (county) gesture.prefs.add(county.prefectureCode);
    const changed = gesture.erase
      ? eraseCounty(code, { save: false, deferUi: true })
      : paintCounty(code, state.activeColor, { save: false, deferUi: true });
    if (changed) {
      gesture.changed = true;
      if (canvasActive) drawCanvasMap();
    }
  }

  function finishGesture() {
    if (!gesture) return;
    const current = gesture;
    gesture = null;
    dom.mapCanvas.classList.remove('is-panning');
    if (current.type === 'pan') {
      if (current.moved && canvasPan) {
        const scale = viewMetrics()?.scale || 1;
        state.view = {
          ...state.view,
          x: state.view.x - canvasPan.dx / scale,
          y: state.view.y - canvasPan.dy / scale,
        };
      }
      canvasPan = null;
      dom.mapCanvas.style.transform = 'none';
      commitInteraction();
    }
    if (current.type === 'paint') {
      if (current.changed) {
        for (const prefCode of current.prefs) refreshPrefecture(prefCode);
        updateStats();
        updateChrome();
        recordHistory(current.before);
        saveNow();
      }
      commitInteraction();
      return;
    }
    if (current.type === 'pan') {
      if (!current.moved) {
        const feature = current.target;
        if (
          feature?.level === 'prefecture' &&
          state.mode === 'prefecture' &&
          !state.detail &&
          current.button === 0 &&
          !spaceDown &&
          state.tool !== 'move'
        ) {
          openPrefecture(feature.code);
          return;
        }
        if (feature?.level === 'county' && canPaint()) {
          if (current.button === 2) {
            const before = snapshotColors();
            if (eraseCounty(feature.code, { save: false })) {
              recordHistory(before);
              saveNow();
            }
          }
        }
      }
    }
  }

  function handlePointerDown(event) {
    if (gesture) return;
    if (event.pointerType === 'mouse' && event.button !== 0 && event.button !== 1 && event.button !== 2) return;
    const feature = featureAtPoint(event.clientX, event.clientY);
    const pan = event.button === 1 || event.button === 2 || state.tool === 'move' || spaceDown;
    if (pan) {
      startPan(event, { target: feature, eraseOnClick: event.button === 2 });
      if (event.button === 2) event.preventDefault();
      return;
    }
    if (!canPaint()) {
      startPan(event, { target: feature });
      return;
    }
    if (feature?.level === 'county') {
      startPaint(event, feature);
      return;
    }
    startPan(event, { target: feature });
  }

  function handlePointerMove(event) {
    if (gesture?.type === 'paint') {
      const feature = featureAtPoint(event.clientX, event.clientY);
      if (feature?.level === 'county') paintFromGesture(feature.code);
      if (hoveredFeature) positionTooltip(event.clientX, event.clientY);
      return;
    }

    if (gesture?.type === 'pan') {
      const totalDx = event.clientX - gesture.startX;
      const totalDy = event.clientY - gesture.startY;
      if (!gesture.moved && Math.hypot(totalDx, totalDy) > 3) {
        gesture.moved = true;
        beginInteraction();
        canvasPan = { startX: gesture.startX, startY: gesture.startY, dx: 0, dy: 0 };
      }
      if (gesture.moved && canvasPan) {
        const dx = event.clientX - canvasPan.startX;
        const dy = event.clientY - canvasPan.startY;
        canvasPan.dx = dx;
        canvasPan.dy = dy;
        dom.mapCanvas.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        // 拖动距离过大时把当前位移提交进视图并重新绘制，避免画布边缘露底。
        if (Math.abs(dx) > 280 || Math.abs(dy) > 280) {
          const scale = viewMetrics()?.scale || 1;
          state.view = {
            ...state.view,
            x: state.view.x - dx / scale,
            y: state.view.y - dy / scale,
          };
          canvasPan.startX = event.clientX;
          canvasPan.startY = event.clientY;
          canvasPan.dx = 0;
          canvasPan.dy = 0;
          dom.mapCanvas.style.transform = 'none';
          drawCanvasMap();
        }
        hideTooltip();
      }
      return;
    }

    if (canvasActive) return;
    const feature = featureAtPoint(event.clientX, event.clientY);
    if (feature) {
      if (hoveredFeature !== feature) showTooltip(feature, event.clientX, event.clientY);
      else positionTooltip(event.clientX, event.clientY);
    } else {
      hideTooltip();
    }
  }

  function handlePointerUp(event) {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    try { dom.mapCanvas.releasePointerCapture(event.pointerId); } catch (e) {}
    finishGesture();
  }

  function handlePointerCancel() {
    finishGesture();
  }

  function handleWheel(event) {
    if (gesture?.type === 'pan' || gesture?.type === 'paint') return;
    hideTooltip();
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 320 : 1;
    const delta = event.deltaY * unit;
    const factor = Math.max(0.55, Math.min(1.8, Math.exp(delta * 0.0014)));

    if (!canvasActive || !canvasZoom) {
      if (canvasActive) commitInteraction();
      beginInteraction();
      const rect = dom.mapCanvas.getBoundingClientRect();
      canvasZoom = {
        startView: { ...state.view },
        scale: 1,
        anchorMap: clientToMap(event.clientX, event.clientY),
        originX: event.clientX - rect.left,
        originY: event.clientY - rect.top,
      };
    }
    const minScale = canvasZoom.startView.w / MAX_VIEW_WIDTH;
    const maxScale = canvasZoom.startView.w / MIN_VIEW_WIDTH;
    canvasZoom.scale = Math.max(minScale, Math.min(maxScale, canvasZoom.scale / factor));
    dom.mapCanvas.style.transformOrigin = `${canvasZoom.originX}px ${canvasZoom.originY}px`;
    dom.mapCanvas.style.transform = `scale(${canvasZoom.scale})`;
    endInteractionSoon();
  }

  function zoomAtCenter(factor) {
    zoomBy(factor);
  }

  /* ---------------------------------------------------------------- */
  /* 搜索                                                             */
  /* ---------------------------------------------------------------- */

  const searchItems = [
    ...provinces.map((item) => ({ type: 'province', feature: item })),
    ...prefectures.map((item) => ({ type: 'prefecture', feature: item })),
    ...counties.map((item) => ({ type: 'county', feature: item })),
  ];

  let searchActiveIndex = -1;

  function searchPath(item) {
    const feature = item.feature;
    if (item.type === 'province') return '省级';
    if (item.type === 'prefecture') {
      const province = provinceByCode.get(feature.provinceCode);
      return `${province?.name || ''} · 地级`;
    }
    const province = provinceByCode.get(feature.provinceCode);
    const pref = prefectureByCode.get(feature.prefectureCode);
    if (feature.prefectureCode === feature.provinceCode) return `${province?.name || ''} · 县级`;
    return `${province?.name || ''} · ${pref?.name || ''}`;
  }

  function runSearch(query) {
    const q = query.trim().toLowerCase();
    if (!q) {
      hideSearchResults();
      return;
    }
    const matches = [];
    for (const item of searchItems) {
      const name = item.feature.name.toLowerCase();
      const shortName = item.type === 'province' ? (SHORT_PROVINCE[item.feature.code] || '') : '';
      let score = -1;
      if (name === q || shortName.toLowerCase() === q) score = 0;
      else if (name.startsWith(q) || shortName.toLowerCase().startsWith(q)) score = 1;
      else if (name.includes(q) || shortName.toLowerCase().includes(q)) score = 2;
      if (score >= 0) {
        matches.push({ item, score });
      }
    }
    matches.sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      const priority = { province: 0, prefecture: 1, county: 2 };
      if (priority[a.item.type] !== priority[b.item.type]) return priority[a.item.type] - priority[b.item.type];
      return a.item.feature.name.localeCompare(b.item.feature.name, 'zh-CN');
    });
    const top = matches.slice(0, 9).map((match) => match.item);
    searchActiveIndex = -1;
    renderSearchResults(top);
  }

  function renderSearchResults(items) {
    dom.searchResults.replaceChildren();
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'search-empty';
      empty.textContent = '没有找到匹配的省、市或县';
      dom.searchResults.appendChild(empty);
      dom.searchResults.hidden = false;
      return;
    }
    items.forEach((item, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'search-result';
      button.dataset.index = index;
      button.setAttribute('role', 'option');
      const type = document.createElement('span');
      type.className = 'result-type';
      type.textContent = item.type === 'province' ? '省' : item.type === 'prefecture' ? '市' : '县';
      const copy = document.createElement('span');
      copy.className = 'result-copy';
      const strong = document.createElement('strong');
      strong.textContent = item.feature.name;
      const small = document.createElement('small');
      small.textContent = searchPath(item);
      copy.append(strong, small);
      button.append(type, copy);
      button.addEventListener('click', () => selectSearchItem(item));
      dom.searchResults.appendChild(button);
    });
    dom.searchResults.hidden = false;
  }

  function hideSearchResults() {
    dom.searchResults.hidden = true;
    dom.searchResults.replaceChildren();
    searchActiveIndex = -1;
  }

  function selectSearchItem(item) {
    const feature = item.feature;
    hideSearchResults();
    dom.searchInput.value = '';
    dom.searchInput.blur();
    hideTooltip();

    if (item.type === 'province') {
      animateTo(makeView(feature._bbox, 1.35));
      showToast(`已定位到 ${feature.name}`);
      return;
    }

    if (item.type === 'prefecture') {
      if (state.mode === 'prefecture') {
        openPrefecture(feature.code);
      } else {
        animateTo(makeView(feature._bbox, 1.35));
        setTimeout(() => flashPrefecture(feature.code), 560);
        showToast(`已定位到 ${feature.name}`);
      }
      return;
    }

    // 县级搜索结果
    if (state.mode === 'prefecture') {
      openPrefecture(feature.prefectureCode, { highlightCounty: feature.code });
      const province = provinceByCode.get(feature.provinceCode);
      const pref = prefectureByCode.get(feature.prefectureCode);
      showToast(`已定位：${province?.name || ''} · ${pref?.name || ''} · ${feature.name}`);
    } else {
      fitCountyContext(feature);
      setTimeout(() => flashCounty(feature.code), 560);
      showToast(`已定位到 ${feature.name}`);
    }
  }

  function handleSearchKeydown(event) {
    const buttons = [...dom.searchResults.querySelectorAll('.search-result')];
    if (event.key === 'Escape') {
      hideSearchResults();
      dom.searchInput.blur();
      return;
    }
    if (!buttons.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      searchActiveIndex = (searchActiveIndex + step + buttons.length) % buttons.length;
      buttons.forEach((button, index) => button.classList.toggle('is-active', index === searchActiveIndex));
      buttons[searchActiveIndex]?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (searchActiveIndex >= 0) buttons[searchActiveIndex].click();
      else buttons[0].click();
    }
  }

  /* ---------------------------------------------------------------- */
  /* 导入 / 导出                                                      */
  /* ---------------------------------------------------------------- */

  function exportColors() {
    if (!state.colors.size) {
      showToast('还没有涂色可以导出', 'error');
      return;
    }
    const payload = storagePayload();
    payload.exportedAt = new Date().toISOString();
    payload.meta = {
      title: '中国涂色地图',
      countyCount: state.colors.size,
      source: DATA.meta?.source || '',
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    anchor.href = url;
    anchor.download = `china-map-colors-${stamp}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
    showToast(`已导出 ${state.colors.size} 个县的配色`);
  }

  function appendExportSeaInset(clone, view, svgNS) {
    if (!islands.length || state.detail === 460300) return;
    const insetBox = dom.insetSvg.getAttribute('viewBox');
    if (!insetBox) return;
    const parts = insetBox.split(/\s+/).map(Number);
    if (parts.length !== 4 || !parts.every(Number.isFinite)) return;

    const insetW = Math.min(
      Math.max(view.w * 0.105, view.h * 0.065),
      (view.h * 0.3) / 1.38,
    );
    const panelH = insetW * 1.38;
    const margin = Math.min(view.w, view.h) * 0.025;
    const x = view.x + view.w - insetW - margin;
    const y = view.y + view.h - panelH - margin;

    const group = document.createElementNS(svgNS, 'g');
    group.setAttribute('aria-label', '南海诸岛');

    const panel = document.createElementNS(svgNS, 'rect');
    panel.setAttribute('x', x);
    panel.setAttribute('y', y);
    panel.setAttribute('width', insetW);
    panel.setAttribute('height', panelH);
    panel.setAttribute('rx', insetW * 0.115);
    panel.setAttribute('fill', '#fcfaf2');
    panel.setAttribute('fill-opacity', '0.9');
    panel.setAttribute('stroke', 'rgba(31, 42, 36, 0.18)');
    panel.setAttribute('stroke-width', insetW * 0.009);
    group.appendChild(panel);

    const inner = document.createElementNS(svgNS, 'svg');
    inner.setAttribute('x', x + insetW * 0.09);
    inner.setAttribute('y', y + insetW * 0.06);
    inner.setAttribute('width', insetW * 0.82);
    inner.setAttribute('height', insetW * 1.017);
    inner.setAttribute('viewBox', insetBox);
    inner.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    inner.setAttribute('overflow', 'hidden');
    for (const island of islands) {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', island._path);
      path.setAttribute('fill', '#c9bda3');
      path.setAttribute('fill-rule', 'evenodd');
      path.setAttribute('stroke', 'rgba(86, 77, 61, 0.42)');
      path.setAttribute('stroke-width', Math.abs(parts[2]) * 0.0018);
      path.setAttribute('stroke-linejoin', 'round');
      inner.appendChild(path);
    }
    // 很多岛礁在小图里只有一个像素，额外用中心点放大显示。
    for (const island of islands) {
      if (!island._center) continue;
      const dot = document.createElementNS(svgNS, 'circle');
      dot.setAttribute('cx', island._center[0]);
      dot.setAttribute('cy', island._center[1]);
      dot.setAttribute('r', Math.max(0.55, Math.abs(parts[2]) * 0.012));
      dot.setAttribute('fill', '#8b6a4f');
      dot.setAttribute('fill-opacity', '0.72');
      inner.appendChild(dot);
    }
    for (const code of seaCountyCodes) {
      const county = countyByCode.get(code);
      if (!county) continue;
      const dot = document.createElementNS(svgNS, 'circle');
      dot.setAttribute('cx', county._center[0]);
      dot.setAttribute('cy', county._center[1]);
      dot.setAttribute('r', Math.max(0.5, Math.abs(parts[2]) * 0.014));
      dot.setAttribute('fill', '#9b5f45');
      inner.appendChild(dot);
    }
    group.appendChild(inner);

    const caption = document.createElementNS(svgNS, 'text');
    caption.setAttribute('x', x + insetW / 2);
    caption.setAttribute('y', y + panelH - insetW * 0.1);
    caption.setAttribute('text-anchor', 'middle');
    caption.setAttribute('dominant-baseline', 'central');
    caption.setAttribute('font-family', '"Songti SC", STSong, "Noto Serif SC", SimSun, serif');
    caption.setAttribute('font-size', insetW * 0.105);
    caption.setAttribute('font-weight', '700');
    caption.setAttribute('letter-spacing', insetW * 0.008);
    caption.setAttribute('fill', '#526056');
    caption.textContent = '南海诸岛';
    group.appendChild(caption);

    clone.appendChild(group);
  }

  function appendExportHeader(clone, view, svgNS, width) {
    // 只有进入具体地级市详情后才导出左上角标题。
    if (!state.detail) return;
    const title = dom.crumb?.textContent?.trim();
    const subtitle = dom.crumbSub?.textContent?.trim();
    if (!title) return;
    const exportScale = width / view.w;
    const titlePx = Math.max(24, Math.min(46, width * 0.023));
    const subtitlePx = titlePx * 0.48;
    const padMap = Math.max(20, width * 0.022) / exportScale;
    const titleFont = titlePx / exportScale;
    const subtitleFont = subtitlePx / exportScale;
    const x = view.x + padMap;
    const titleTop = view.y + padMap;
    const titleBaseline = titleTop + titleFont * 0.82;
    const subtitleBaseline = titleTop + titleFont * 1.28 + subtitleFont * 0.95;

    const group = document.createElementNS(svgNS, 'g');
    group.setAttribute('data-export-header', 'true');

    const addText = (content, y, font, family, weight, color, haloPx, spacing) => {
      const halo = document.createElementNS(svgNS, 'text');
      halo.setAttribute('x', x);
      halo.setAttribute('y', y);
      halo.setAttribute('text-anchor', 'start');
      halo.setAttribute('font-family', family);
      halo.setAttribute('font-size', font);
      halo.setAttribute('font-weight', weight);
      halo.setAttribute('letter-spacing', spacing);
      halo.setAttribute('style', `fill:none;stroke:#f7f2e8;stroke-width:${haloPx / exportScale};stroke-linejoin:round`);
      halo.textContent = content;
      group.appendChild(halo);

      const text = document.createElementNS(svgNS, 'text');
      text.setAttribute('x', x);
      text.setAttribute('y', y);
      text.setAttribute('text-anchor', 'start');
      text.setAttribute('font-family', family);
      text.setAttribute('font-size', font);
      text.setAttribute('font-weight', weight);
      text.setAttribute('letter-spacing', spacing);
      text.setAttribute('style', `fill:${color};stroke:none`);
      text.textContent = content;
      group.appendChild(text);
    };

    addText(
      title,
      titleBaseline,
      titleFont,
      '"Songti SC", STSong, "Noto Serif SC", SimSun, serif',
      '700',
      '#243129',
      titlePx * 0.16,
      titleFont * 0.04,
    );
    if (subtitle) {
      addText(
        subtitle,
        subtitleBaseline,
        subtitleFont,
        '"Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif',
        '500',
        '#6f7a70',
        subtitlePx * 0.18,
        subtitleFont * 0.045,
      );
    }
    clone.appendChild(group);
  }

  function exportMapSvg() {
    cancelAnimation();
    if (canvasActive) commitInteraction();
    updateLabels();
    const view = state.view;
    if (!view) return;
    // 所有视野统一由「导出时包含地名」开关控制。
    const includeLabels = Boolean(dom.exportLabelsToggle?.checked);

    const clone = dom.mapSvg.cloneNode(true);
    const screenScale = viewMetrics()?.scale || 1;
    const SVG_NS = 'http://www.w3.org/2000/svg';

    clone.removeAttribute('class');
    clone.removeAttribute('style');
    clone.removeAttribute('role');
    clone.removeAttribute('aria-hidden');
    clone.setAttribute('xmlns', SVG_NS);
    clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');

    const isTransparentColor = (color) =>
      !color || color === 'none' || color === 'transparent' || color === 'rgba(0, 0, 0, 0)';

    const sync = (original, copy) => {
      if (!original || !copy || original.nodeType !== 1) return;
      const style = getComputedStyle(original);
      if (style.display === 'none' || style.visibility === 'hidden') {
        copy.remove();
        return;
      }
      if (original.classList.contains('land-shadow-layer') || original.classList.contains('hover-outline')) {
        copy.remove();
        return;
      }
      if (!includeLabels && original.classList.contains('label-layer')) {
        copy.remove();
        return;
      }

      const tag = original.tagName.toLowerCase();
      if (tag === 'path' || tag === 'text') {
        const bbox = original.getBBox();
        const padX = view.w * 0.02;
        const padY = view.h * 0.02;
        const outside =
          bbox.x > view.x + view.w + padX ||
          bbox.x + bbox.width < view.x - padX ||
          bbox.y > view.y + view.h + padY ||
          bbox.y + bbox.height < view.y - padY;
        if (outside) {
          copy.remove();
          return;
        }
      }
      copy.removeAttribute('class');
      copy.removeAttribute('style');
      copy.removeAttribute('vector-effect');
      copy.removeAttribute('pointer-events');
      copy.removeAttribute('filter');
      copy.removeAttribute('aria-hidden');

      const css = [];
      const opacity = parseFloat(style.opacity);
      if (Number.isFinite(opacity) && opacity < 1) css.push(`opacity:${opacity}`);

      if (tag === 'text') {
        const font = [
          `font-family:${style.fontFamily}`,
          `font-size:${style.fontSize}`,
          `font-weight:${style.fontWeight}`,
          `letter-spacing:${style.letterSpacing}`,
          `text-anchor:${style.textAnchor}`,
          `dominant-baseline:${style.dominantBaseline}`,
        ];
        // 用两层 text 实现描边光晕：兼容不支持 paint-order 的矢量软件。
        if (style.stroke !== 'none' && parseFloat(style.strokeWidth) > 0) {
          const halo = copy.cloneNode(true);
          halo.removeAttribute('class');
          halo.removeAttribute('style');
          halo.setAttribute('style', [
            ...font,
            `fill:none`,
            `stroke:${style.stroke}`,
            `stroke-width:${style.strokeWidth}`,
            `stroke-linejoin:${style.strokeLinejoin}`,
            ...(Number.isFinite(opacity) && opacity < 1 ? [`opacity:${opacity}`] : []),
          ].join(';'));
          copy.parentNode.insertBefore(halo, copy);
        }
        css.push(...font);
        css.push(`fill:${style.fill}`);
        css.push('stroke:none');
      } else if (tag === 'path' || tag === 'rect' || tag === 'circle' || tag === 'polygon') {
        if (isTransparentColor(style.fill) || parseFloat(style.fillOpacity) === 0) {
          css.push('fill:none');
        } else {
          css.push(`fill:${style.fill}`);
          if (style.fillOpacity !== '1') css.push(`fill-opacity:${style.fillOpacity}`);
        }
        if (style.stroke !== 'none' && parseFloat(style.strokeWidth) > 0) {
          css.push(`stroke:${style.stroke}`);
          // 网页里描边是非缩放描边（屏幕像素）；静态 SVG 用 user unit，需要按当前比例换算。
          const width = parseFloat(style.strokeWidth) / screenScale;
          css.push(`stroke-width:${+width.toFixed(4)}`);
          if (style.strokeOpacity !== '1') css.push(`stroke-opacity:${style.strokeOpacity}`);
          css.push(`stroke-linejoin:${style.strokeLinejoin}`);
          css.push(`stroke-linecap:${style.strokeLinecap}`);
        } else {
          css.push('stroke:none');
        }
        if (style.shapeRendering && style.shapeRendering !== 'auto') {
          copy.setAttribute('shape-rendering', style.shapeRendering);
        }
      }

      if (css.length) copy.setAttribute('style', css.join(';'));

      const originalChildren = Array.from(original.children);
      const copyChildren = Array.from(copy.children);
      for (let i = 0; i < originalChildren.length; i += 1) {
        sync(originalChildren[i], copyChildren[i]);
      }
    };

    sync(dom.mapSvg, clone);

    // 导出固定尺寸的使用说明：宽度最多 1600px，保持当前 viewBox 比例。
    const width = view.w >= view.h ? 1600 : Math.round((1600 * view.w) / view.h);
    const height = view.w >= view.h ? Math.round((1600 * view.h) / view.w) : 1600;
    clone.setAttribute('width', width);
    clone.setAttribute('height', height);
    clone.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    appendExportHeader(clone, view, SVG_NS, width);

    const title = document.createElementNS(SVG_NS, 'title');
    const scope = state.detail
      ? prefectureByCode.get(state.detail)?.name || '详情'
      : state.mode === 'county'
        ? '全国县级'
        : '全国地级';
    title.textContent = `中国涂色地图 · ${scope}`;
    const desc = document.createElementNS(SVG_NS, 'desc');
    desc.textContent = `导出于 ${new Date().toLocaleString('zh-CN')}；底图来自阿里云 DataV.GeoAtlas，仅供学习与演示。`;
    const background = document.createElementNS(SVG_NS, 'rect');
    background.setAttribute('x', view.x);
    background.setAttribute('y', view.y);
    background.setAttribute('width', view.w);
    background.setAttribute('height', view.h);
    background.setAttribute('fill', '#f7f2e8');
    clone.insertBefore(background, clone.firstChild);
    clone.insertBefore(desc, background);
    clone.insertBefore(title, desc);

    const source = new XMLSerializer().serializeToString(clone);
    const svgText = `<?xml version="1.0" encoding="UTF-8"?>\n${source}`;
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    anchor.href = url;
    anchor.download = `中国涂色地图-${scope.replace(/[\\/:*?"<>|]/g, '-')}-${stamp}.svg`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
    showToast(`已导出 SVG 矢量地图（${scope}）`);
  }

  function importColorsFromFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const payload = JSON.parse(String(reader.result));
        const source = payload?.colors && typeof payload.colors === 'object'
          ? payload.colors
          : payload?.counties && typeof payload.counties === 'object'
            ? payload.counties
            : payload;
        if (!source || typeof source !== 'object' || Array.isArray(source)) {
          showToast('文件格式不正确：缺少 colors 对象', 'error');
          return;
        }
        const next = new Map();
        let ignored = 0;
        for (const [rawCode, rawColor] of Object.entries(source)) {
          const code = Number(rawCode);
          if (!countyByCode.has(code) || typeof rawColor !== 'string' || !/^#[0-9a-f]{6}$/i.test(rawColor)) {
            ignored += 1;
            continue;
          }
          next.set(code, rawColor.toUpperCase());
        }
        if (!next.size) {
          showToast('没有可导入的有效县代码/颜色', 'error');
          return;
        }
        const before = snapshotColors();
        state.colors = next;
        if (payload?.activeColor && /^#[0-9a-f]{6}$/i.test(payload.activeColor)) {
          state.activeColor = payload.activeColor.toUpperCase();
          state.activeName = colorNameFor(state.activeColor);
        }
        refreshAll();
        recordHistory(before);
        saveNow();
        const suffix = ignored ? `，忽略 ${ignored} 项` : '';
        showToast(`已导入 ${next.size} 个县的配色${suffix}`);
      } catch (error) {
        showToast('读取失败：不是有效的 JSON 备份', 'error');
      }
    };
    reader.onerror = () => showToast('文件读取失败', 'error');
    reader.readAsText(file, 'utf-8');
  }

  /* ---------------------------------------------------------------- */
  /* 事件绑定                                                         */
  /* ---------------------------------------------------------------- */

  function bindEvents() {
    dom.mapCanvas.addEventListener('pointerdown', handlePointerDown);
    dom.mapCanvas.addEventListener('pointermove', handlePointerMove);
    dom.mapCanvas.addEventListener('pointerup', handlePointerUp);
    dom.mapCanvas.addEventListener('pointercancel', handlePointerCancel);
    dom.mapCanvas.addEventListener('pointerleave', () => {
      if (!gesture) hideTooltip();
    });
    dom.mapCanvas.addEventListener('wheel', handleWheel, { passive: false });
    dom.mapCanvas.addEventListener('contextmenu', (event) => event.preventDefault());
    dom.mapCanvas.addEventListener('dblclick', (event) => {
      if (featureAtPoint(event.clientX, event.clientY)) return;
      if (state.detail) return;
      const view = state.view;
      const point = clientToMap(event.clientX, event.clientY);
      const factor = 0.55;
      const w = Math.max(MIN_VIEW_WIDTH, view.w * factor);
      const h = w / (view.w / view.h);
      animateTo({ x: point.x - w / 2, y: point.y - h / 2, w, h }, 400);
    });

    dom.backBtn.addEventListener('click', closeDetail);
    dom.fitBtn.addEventListener('click', () => {
      if (state.detail) closeDetail();
      else fitNational(true);
    });
    dom.zoomInBtn.addEventListener('click', () => {
      beginInteraction();
      zoomAtCenter(0.72);
      endInteractionSoon();
    });
    dom.zoomOutBtn.addEventListener('click', () => {
      beginInteraction();
      zoomAtCenter(1.3806);
      endInteractionSoon();
    });
    dom.labelsBtn.addEventListener('click', () => {
      state.labels = !state.labels;
      dom.labelsBtn.setAttribute('aria-pressed', String(state.labels));
      scheduleLabelUpdate();
    });

    for (const button of document.querySelectorAll('.mode-btn')) {
      button.addEventListener('click', () => setMode(button.dataset.mode));
    }
    for (const button of document.querySelectorAll('.tool-btn')) {
      button.addEventListener('click', () => setTool(button.dataset.tool));
    }

    dom.undoBtn.addEventListener('click', undo);
    dom.redoBtn.addEventListener('click', redo);

    dom.customColor.addEventListener('input', () => {
      setActiveColor(dom.customColor.value, '自定义', true);
    });

    dom.searchInput.addEventListener('input', () => runSearch(dom.searchInput.value));
    dom.searchInput.addEventListener('keydown', handleSearchKeydown);
    dom.searchInput.addEventListener('focus', () => {
      if (dom.searchInput.value.trim()) runSearch(dom.searchInput.value);
    });
    document.addEventListener('pointerdown', (event) => {
      if (!event.target.closest('.search-block')) hideSearchResults();
    });

    dom.seaInset.addEventListener('click', () => {
      if (state.mode === 'prefecture') {
        openPrefecture(460300);
      } else {
        animateTo(makeView(seaBounds, 1.8, 6));
        setTimeout(() => {
          for (const code of seaCountyCodes) flashCounty(code);
        }, 520);
        showToast('已定位到南海诸岛 · 西沙区 / 南沙区');
      }
    });

    dom.exportBtn.addEventListener('click', exportColors);
    dom.exportMapBtn.addEventListener('click', exportMapSvg);
    dom.importBtn.addEventListener('click', () => dom.importFile.click());
    dom.importFile.addEventListener('change', () => {
      importColorsFromFile(dom.importFile.files?.[0]);
      dom.importFile.value = '';
    });

    dom.clearBtn.addEventListener('click', () => {
      if (!state.colors.size) {
        showToast('地图已经是空白状态');
        return;
      }
      if (typeof dom.confirmDialog.showModal === 'function') {
        dom.confirmDialog.showModal();
      } else if (window.confirm('清空所有涂色？')) {
        clearAll();
      }
    });
    dom.confirmDialog.addEventListener('close', () => {
      if (dom.confirmDialog.returnValue === 'confirm') clearAll();
    });

    window.addEventListener('keydown', (event) => {
      const tag = event.target?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        if (typing) return;
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'y') {
        if (typing) return;
        event.preventDefault();
        redo();
        return;
      }
      if (event.key === '/' && !typing) {
        event.preventDefault();
        dom.searchInput.focus();
        return;
      }
      if (event.key === 'Escape') {
        if (!dom.searchResults.hidden) {
          hideSearchResults();
          dom.searchInput.blur();
        } else if (state.detail) {
          closeDetail();
        } else {
          hideTooltip();
        }
        return;
      }
      if (event.code === 'Space' && !typing) {
        if (!spaceDown) {
          spaceDown = true;
          if (!gesture) dom.mapCanvas.classList.add('is-hand');
        }
        event.preventDefault();
        return;
      }
      if (typing) return;
      if (event.key === 'b' || event.key === 'B') setTool('paint');
      if (event.key === 'e' || event.key === 'E') setTool('erase');
      if (event.key === 'h' || event.key === 'H') setTool('move');
    });

    window.addEventListener('keyup', (event) => {
      if (event.code === 'Space') {
        spaceDown = false;
        if (!gesture) dom.mapCanvas.classList.remove('is-hand');
        if (state.tool === 'move') dom.mapCanvas.classList.add('is-hand');
      }
    });

    const mapResize = new ResizeObserver(() => {
      if (canvasActive) drawCanvasMap();
      scheduleLabelUpdate();
    });
    mapResize.observe(dom.mapCard);

    window.addEventListener('blur', () => {
      spaceDown = false;
      dom.mapCanvas.classList.remove('is-hand');
      if (gesture) finishGesture();
    });

    window.addEventListener('beforeunload', () => {
      if (saveTimer) saveNow();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && saveTimer) saveNow();
    });

    window.addEventListener('storage', (event) => {
      if (event.key !== STORAGE_KEY || !event.newValue) return;
      try {
        const payload = JSON.parse(event.newValue);
        const source = payload?.colors || payload;
        if (!source || typeof source !== 'object') return;
        const next = new Map();
        for (const [rawCode, color] of Object.entries(source)) {
          const code = Number(rawCode);
          if (countyByCode.has(code) && typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) {
            next.set(code, color.toUpperCase());
          }
        }
        state.colors = next;
        refreshAll();
        showToast('已同步另一标签页的涂色');
      } catch (error) {}
    });


  }

  /* ---------------------------------------------------------------- */
  /* 初始化                                                           */
  /* ---------------------------------------------------------------- */

  function updateMetaCount() {
    // 总县级单位数量只用于进度文案；这里保留一个显式初始化，便于以后接数据统计。
    const total = counties.length;
    dom.countyCount.title = `共 ${total} 个县级单位`;
  }

  function init() {
    buildMap();
    buildInset();
    buildPalette();
    bindEvents();
    if (dom.shortcutHint) {
      dom.shortcutHint.textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ Z' : 'Ctrl Z';
    }
    updateMetaCount();
    const restored = loadSaved();
    if (!restored) {
      const savedActive = state.activeColor;
      state.activeName = colorNameFor(savedActive);
    }
    setSaveStatus(
      restored
        ? `已恢复 · ${formatTime(state.savedAt || new Date())}`
        : state.storageAvailable
          ? '本地自动保存已开启'
          : '本地存储不可用',
      state.storageAvailable ? 'ok' : 'error',
    );
    refreshAll();
    setView(nationalView());
    requestAnimationFrame(() => {
      updateLabels();
      dom.mapLoading.classList.add('is-hidden');
      setTimeout(() => { dom.mapLoading.style.display = 'none'; }, 420);
      if (restored) {
        setTimeout(() => showToast(`已恢复上次涂色：${restored} 个县`), 550);
      }
      if (!state.storageAvailable) {
        setTimeout(() => showToast('浏览器本地存储不可用，刷新后可能丢失涂色', 'error', 4200), 700);
      }
      const warm = () => {
        if (countryFeature) path2DFor(countryFeature);
        for (const pref of prefectures) path2DFor(pref);
        for (const outline of provinceOutlines) path2DFor(outline);
        for (const county of counties) path2DFor(county);
      };
      if ('requestIdleCallback' in window) requestIdleCallback(warm, { timeout: 3000 });
      else setTimeout(warm, 1400);
    });
  }

  init();
})();
