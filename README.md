# 中国涂色地图

一个以**县**为最小单位的中国行政区划填色网页。支持地级市逐级浏览、全国县级直涂、父级自动联动，以及浏览器本地持久化。

本轮边界数据已从“网页演示级”的粗简化升级为**高精度边界**：县级清洗后保留约 40 万顶点（此前约 6 万），并使用 TopoJSON 做体积压缩。相邻地级 / 县级多边形用 mapshaper `-clean` 对齐共享边界，放大后不会出现两条错位的平行线。

拖动和缩放时，页面使用一层与地图同坐标的 Canvas 快照做实时位移 / 缩放，交互结束后再一次性提交 SVG 高精度视图；因此拖动、滚轮缩放不再需要每帧重排数千个 SVG 节点。

![界面预览](preview.png)

局部下钻效果（高精度县界与父级联动着色）：

![高精度县界与父级联动](preview-detail.png)

## 快速开始

- **方式一（最简单）**：直接双击 `index.html`，用 Chrome / Edge 打开。
- **方式二（推荐，存储更稳定）**：双击 `启动地图.bat`，脚本会启动本地静态服务器并打开 `http://127.0.0.1:8765/index.html`。

> 同一次浏览请固定使用一种打开方式。浏览器会把 `file://` 和 `http://127.0.0.1` 视为两个不同的存储来源，换方式后旧的涂色不会自动带过去。需要迁移时，用侧栏的「导出配色 / 导入配色」即可。

## 功能

- **高精度边界**：省级、地级、县级都采用原始高精度边界数据，圆角线帽与随缩放变化的线宽，避免全国视野糊成一团。
- **拓扑清理**：用 mapshaper `-clean` 清掉 3.4 万条县界窄缝/碎片，相邻地级 / 县级多边形共享完全一致的边界，放大后不会出现多条平行线。
- **省界层级**：省界由已清洗的地级多边形 `dissolve` 得到，与地级边界共用同一组弧，不会出现“省界和地级界各画一条”的错位。
- **流畅的拖动与缩放**：Canvas 快照负责手势期间的实时变换，手势结束后提交 SVG 高精度视图；滚轮以鼠标位置为中心缩放，拖动时隐藏文字标签。
- **详情视图去重描边**：进入地级市后不再叠加省界、国界和虚线外框，只保留县界。
- **地级模式**：全国显示地级行政区边界，点击任意地级市进入其县级视图，再点击县涂色。
- **县级模式**：直接显示全国约 2,875 个县级单元，点击或拖动即可连续涂色。
- **父级联动**：县是唯一可涂色单位。任意一个县被涂色后，其所属地级行政区会同步着色；地级模式中表现为整市聚合颜色，县级模式中同市其余县也会明显联动着色。
- **自由配色**：14 个预设颜色 + 任意自定义颜色。
- **本地持久化**：每次涂色自动保存在浏览器 `localStorage`，关闭或刷新页面后自动恢复。
- **撤销 / 重做**：支持按钮和 `Ctrl+Z` / `Ctrl+Shift+Z`（macOS 为 `⌘Z`）。
- **搜索定位**：按省 / 地级市 / 县搜索，自动缩放到目标；地级模式下搜索县会直接打开所属地级市。
- **导入 / 导出**：导出 JSON 配色备份，可在其他浏览器或另一打开方式中导入恢复。
- **导出地图**：把当前视野导出为独立 SVG 矢量文件，保留县 / 地级填色、父级联动、省界；不包含右下角的南海诸岛缩略图。全国视野不导出左上角标题，只有进入具体地级市详情后才导出标题 / 统计信息。所有视野都只在勾选「导出时包含地名」时才带地名；勾选后地级详情会带县名。视口外的图元会自动裁掉。需要完整全国图时先点「回到全国」。
- **南海诸岛**：主图不再散落南海岛礁，右下角缩略图可进入南海诸岛视图；地级模式下会打开三沙市的两个县级单元。
- **地名标签**：可一键显示 / 隐藏；全国视野只显示省名，放大后逐步显示地级、县级名称。县名会按行政区内部位置放置，并检查文字框是否完整落在县界内，必要时自动缩小字号；不会把文字放到边界外。
- **响应式**：桌面为地图 + 侧栏，平板和手机自动改为上下布局。

## 操作

| 操作 | 说明 |
| --- | --- |
| 点击县 | 使用当前颜色涂色 |
| 按住拖动 | 连续涂色多个县 |
| 右键单击县 | 擦除该县 |
| 空格 + 拖拽 / 右键拖拽 | 平移地图 |
| 滚轮 | 以鼠标位置为中心缩放 |
| `B` / `E` / `H` | 涂色 / 橡皮 / 移动工具 |
| `/` | 聚焦搜索框 |
| `Esc` | 关闭搜索；返回全国；关闭提示 |
| 侧栏「导出地图」 | 按当前视野导出 SVG 矢量图；默认不含地名，可勾选包含地名 |

## 数据与参考

- 省级：34 个（含港澳台）。
- 地级 / 地级聚合单元：370 个。其中包括直辖市、自治州、地区、盟，以及省直辖县级市等没有中间地级节点的聚合单元。
- 县级：2,875 个。
- 县级 TopoJSON 清洗后保留约 40 万顶点，gzip 前约 4.4 MB；最终页面数据约 5.3 MB，通过本地 `topojson-client` 解码，无需网络。

边界数据来自 **阿里云 DataV.GeoAtlas（areas_v3）**，仅用于学习和演示，不作为权威地图依据。台湾省暂以省级轮廓作为单个县级涂色单元；南海诸岛通过缩略图单独查看。

视觉与数据方案参考了这些开源项目/资料：

- [TangSY/echarts-map-demo](https://github.com/TangSY/echarts-map-demo)：省市区县 GeoJSON 与下钻结构参考。
- [acanzaima/echarts-drill-down](https://github.com/acanzaima/echarts-drill-down)：AntV L7 边界数据的拆分方式参考。
- [AntV L7 GISDATA](https://l7.antv.antgroup.com/custom/tools/map)：高精度行政边界与地图视觉参考。
- [topojson/topojson-client](https://github.com/topojson/topojson-client)：TopoJSON 解码，MIT License。

## 文件结构

```text
China_map_paint/
├─ index.html              页面结构
├─ styles.css              视觉样式
├─ app.js                  SVG 地图、Canvas 手势层、投影、交互、持久化
├─ data/
│  └─ china-data.js        内联的省 / 地级 / 县级 TopoJSON 数据
├─ vendor/
│  └─ topojson-client.min.js
├─ 启动地图.bat            本地静态服务器启动器
├─ preview.png             全国界面预览
├─ preview-detail.png      县级下钻与父级联动预览
└─ scripts/                数据抓取与构建脚本（可选）
```

## 重建数据（可选）

需要 Node.js 18+ 与网络连接：

```powershell
node scripts/fetch-data.mjs
node scripts/prepare-layers.mjs

# 县级：简化后用 -clean 清掉窄缝和重叠碎片，再转 TopoJSON
npx mapshaper data/layers/counties.raw.geojson -simplify 65% keep-shapes -o data/layers/counties.65.geojson format=geojson precision=0.0001
npx mapshaper data/layers/counties.65.geojson -clean -o data/layers/counties.clean.geojson format=geojson precision=0.0001
npx mapshaper data/layers/counties.clean.geojson -o data/layers/counties.clean.topojson format=topojson

# 地级：同样先 clean，避免相邻地级边界各自留下一条错位线
npx mapshaper data/layers/prefectures.raw.geojson -simplify 65% keep-shapes -o data/layers/prefectures.65.geojson format=geojson precision=0.0001
npx mapshaper data/layers/prefectures.65.geojson -clean -o data/layers/prefectures.clean.geojson format=geojson precision=0.0001
npx mapshaper data/layers/prefectures.clean.geojson -o data/layers/prefectures.clean.topojson format=topojson

# 省级只用于标签和基础底色；省界轮廓由已清洗地级边界 dissolve 得到
npx mapshaper data/layers/provinces.raw.geojson -simplify 75% keep-shapes -o data/layers/provinces.75.geojson format=geojson precision=0.0001
npx mapshaper data/layers/provinces.75.geojson -o data/layers/provinces.labels.topojson format=topojson

# 主图轮廓去掉三沙远海岛礁；南海诸岛仍保留在缩略图
npx mapshaper data/layers/prefectures.clean.geojson -filter 'code != 460300' -dissolve -o data/layers/country.main.geojson format=geojson precision=0.0001
npx mapshaper data/layers/islands.raw.geojson -o data/layers/islands.full.geojson format=geojson precision=0.0001
node scripts/build-app-data.mjs
```

`data/raw`、`data/hierarchy.json` 和 `data/layers` 是中间产物，不参与页面运行；当前交付目录只保留最终数据，脚本会在重新构建时自动生成它们。

省界轮廓不单独存储：页面运行时从清洗后的地级 TopoJSON 按省 `merge` 得到，因此省界和地级边界共用同一组弧，不会出现两套线。

## 持久化说明

- 数据保存在当前浏览器、当前站点来源的 `localStorage` 中，键名为 `china-map-paint:colors:v1`。
- 清除浏览器网站数据、使用无痕窗口，或换设备 / 换浏览器后，涂色不会保留；请使用「导出配色」做长期备份。
- 页面不需要账号，也不会把涂色内容上传。
- 页面会优先加载本地数据；如果 GitHub Pages 的较大数据文件被网络截断或超时，会自动回退到 jsDelivr 镜像，再失败才显示加载错误。
