# AP3 · 光照与纹理场景

基于**原生 WebGL 2.0**（不依赖 Three.js）实现的交互式三维庭院场景，手写 Phong 光照、纹理映射、立方体环境贴图、阴影贴图与颜色编码拾取，并附带三项选做扩展。

- 技术栈：WebGL 2.0 + GLSL ES 1.00 + 教材 `Common/` 库（`MV.js` / `initShaders.js` / `webgl-utils.js`）
- 场景内容：庭院草地 + 中央石板铺装 + 三面砖砌围墙 + 树木 / 花丛 / 若干几何体，共 **19 个物体**，**方向光 + 点光源**两套光源，地面接收阴影
- 无外部图片依赖：所有纹理（石板、草地、树叶、花、木纹、砖墙、法线贴图、天空盒）均由 `<canvas>` 程序化生成，可完全离线运行

---

## 1. 运行方式

### 1.1 本地运行

由于浏览器对 `file://` 下的模块/纹理加载有限制，请用任意静态服务器打开：

```bash
# 在项目根目录（含 index.html）执行
python -m http.server 8000
# 或
npx serve .
```

然后浏览器访问 <http://localhost:8000>。

> 需要支持 WebGL 2.0 的现代浏览器（Chrome / Edge / Firefox / Safari 15+）。

### 1.2 公网运行

- **公网地址（GitHub Pages）**：<https://ssdxxsn.github.io/ap3-webg1/>
- 源码仓库：<https://github.com/ssdxxsn/ap3-webg1>

---

## 2. 目录结构

```
ap3-webg1/
├── index.html            页面骨架 + 控制面板 DOM + 脚本加载顺序
├── style.css             深色主题样式
├── README.md             本文档
├── .nojekyll             绕过 GitHub Pages 的 Jekyll 处理
├── Common/               教材配套库（见第 7 节出处）
│   ├── MV.js             向量 / 矩阵工具（mat4、lookAt、perspective、normalMatrix…）
│   ├── initShaders.js    着色器编译链接工具
│   └── webgl-utils.js    WebGL 上下文创建与 requestAnimFrame
├── js/
│   ├── geometry.js       程序化网格：平面 / 立方体 / 球 / 圆柱 / 圆环 + 切线计算
│   ├── textures.js       程序化纹理：石板 / 草地 / 树叶 / 花丛 / 木纹 / 砖墙 / 法线贴图 / cubemap
│   ├── shaders.js        三套着色器源码（主 Phong、深度、拾取）
│   ├── scene.js          场景物体、材质、光源、阴影相机配置
│   ├── camera.js         轨道相机（yaw / pitch / distance）
│   ├── shadow.js         阴影贴图 FBO 与光源空间矩阵
│   ├── picking.js        颜色编码拾取 FBO 与 id 编解码
│   ├── ui.js             控制面板与 `App.State` 的双向绑定
│   └── main.js           初始化、渲染管线、鼠标键盘输入
└── screenshots/          文档用截图与示意图
```

---

## 3. 实现要点

### 3.1 Phong 光照模型

在**片元着色器**中于世界空间计算（教材 Ch6）。对每个光源分别累加三个分量：

```
环境光   ambient  = Ka · ambientStrength · baseColor
漫反射   diffuse  = baseColor · max(N·L, 0) · lightColor
镜面反射 specular = Ks · pow(max(R·V, 0), shininess) · lightColor · specStrength
          其中 R = reflect(-L, N)
```

- `Ka / Kd / Ks`：环境色 / 漫反射色 / 镜面色（材质属性，面板可取色）
- `ambientStrength`：环境光强度；`specStrength`：镜面强度；`shininess`：高光指数
- 点光源额外带距离衰减 `1 / (1 + linear·d + quad·d²)`
- 最终颜色做一次 gamma 校正（`pow(color, 1/2.2)`）后输出

三个分量分别由 uniform 开关 `uAmbientOn` / `uDiffuseOn` / `uSpecularOn` 独立控制，面板上三个开关实时生效。四种组合的对比截图见 [第 5 节](#5-截图)。

> 说明：三分量对比截图关闭了环境贴图并取消了选中描边，只保留 Phong 项，避免环境反射掩盖光照差异。

### 3.2 纹理映射与 UV 数据流

纹理流程与数据流如下（示意图见 [screenshots/uv-dataflow.svg](screenshots/uv-dataflow.svg)）：

```
geometry.js 生成每个顶点的 texcoords (u,v)
        ↓  顶点属性 aTexCoord
顶点着色器  vTexCoord = aTexCoord
        ↓  varying 插值（光栅化阶段按重心坐标插值）
片元着色器  texture2D(uTexture, vTexCoord * uTexRepeat) → 纹素颜色
        ↓
baseColor = Kd × 纹素颜色        （纹理与材质漫反射色相乘）
```

- **立方体 UV**：每个面使用一张 `(0,0)–(1,1)` 的独立 UV 四边形（六个面各自完整贴一张图），因此立方体六个面纹理不会拉伸到其他面。
- **各向异性平铺**：`uTexRepeat` 是 `vec2`，可对不同方向分别设置重复次数。例如 17 m 长的围墙用 `[4.7, 0.92]`，保证砖块在横向与纵向上都接近真实比例，而不是被拉成长条。
- **圆环 / 球 / 圆柱**：UV 由参数角 `u = i/segs`、`v = j/rings` 直接给出，形成环绕展开。

### 3.3 立方体环境贴图（反射）

教材 7.6 reflection mapping。天空盒由 6 张程序化 canvas（天空渐变 + 太阳 + 地面）上传为 `TEXTURE_CUBE_MAP`；片元中：

```glsl
vec3 reflDir = reflect(-V, N);
vec3 envColor = textureCube(uEnvMap, reflDir).rgb;
color = mix(color, envColor, uReflectivity);
```

金属球 `reflectivity = 0.9`，呈现明显的镜面环境反射；其余物体为 0，不参与混合。

### 3.4 阴影贴图（两遍渲染）

原理示意图见 [screenshots/shadow-pipeline.svg](screenshots/shadow-pipeline.svg)。

**第一遍（深度遍）**：把相机放到光源位置，用正交投影渲染整个场景，只写深度：

1. 创建 FBO，深度附件为 `DEPTH_COMPONENT24` 纹理（`drawBuffers([NONE])`，不写颜色）
2. 光源空间矩阵 `uLightSpaceMatrix = ortho(...) · lookAt(光源位置, 场景中心, up)`
3. 用极简的深度着色器（`void main(){}`）绘制所有 `castShadow` 物体

**第二遍（主渲染遍）**：每个片元判断自己是否被遮挡：

```glsl
vec3 proj = (uLightSpaceMatrix * worldPos).xyz / w;   // 转到光空间并做透视除法
proj = proj * 0.5 + 0.5;                              // [-1,1] → [0,1]
float currentDepth = proj.z;                          // 本片元到光源的深度
float bias = max(0.0015 * (1.0 - dot(N, L)), 0.0003); // 斜率相关偏移，抑制自阴影摩尔纹
// 3×3 PCF：在阴影贴图上取 9 个邻域样本求平均，柔化锯齿
shadow += (currentDepth - bias > texture2D(uShadowMap, proj.xy + offset).r) ? 1.0 : 0.0;
lit = 1.0 - shadow / 9.0;
```

- `lit` 乘到方向光的漫反射与镜面项上，处于阴影中的片元只剩环境光
- 面板可调**阴影范围**（正交投影的 left/right/top/bottom）与**阴影精度**（512 / 1024 / 2048 / 4096）。范围过小会导致阴影被裁掉，精度过低会出现明显锯齿；偏移量不足会出现条纹状“自阴影漏光”，这些都是课堂上可以现场演示的现象。

### 3.5 颜色编码拾取

教材 3.9 拾取思想，用离屏颜色缓冲实现（不做 CPU 端射线求交）：

1. 离屏 FBO：`RGBA8` 颜色纹理 + `DEPTH_COMPONENT24` 深度缓冲
2. 每个物体用唯一纯色绘制，颜色即 id 编码：`encodeId(id) → [r, g, b] = [id&0xff, (id>>8)&0xff, (id>>16)&0xff] / 255`
3. 鼠标点击时按该像素渲染一遍，`gl.readPixels(x, fbY, 1, 1, RGBA, UNSIGNED_BYTE)` 读回一个像素
4. `decodeId(r,g,b) = r + g*256 + b*65536`，`0` 表示点到空白背景 → 取消选中
5. 选中物体用**背面外扩描边**高亮：沿法线把顶点向外推 `0.06`、`cullFace(FRONT)`、`polygonOffset(-1,-1)`，再画一次纯色

> 注意：`opacity < 0.5` 的透明物体不参与拾取，这样点击半透明玻璃球时可以选到它背后的物体；点击圆环中心孔洞也会选中背后的物体（孔是空的，符合遮挡关系）。深度测试开启，因此拾取结果与画面遮挡一致。

### 3.6 选做扩展

| 编号 | 内容 | 实现位置 |
|---|---|---|
| **E1** | 法线 / 凹凸贴图对比 | `geometry.js` 的 `computeTangents()` 逐顶点计算切线；片元中构造 TBN 矩阵，采样法线贴图 `×2-1` 后变换到世界空间再参与光照。圆环默认启用，面板「启用法线贴图」可实时开关对比 |
| **E2** | 透明物体混合 | 玻璃球 `opacity = 0.35`。渲染时把透明物体排在不透明物体之后，按到相机距离**从远到近**排序，`blendFunc(SRC_ALPHA, ONE_MINUS_SRC_ALPHA)` 且 `depthMask(false)`，因此透过玻璃球能看到后方场景 |
| **E3** | Blinn–Phong / 卡通着色并排对比 | 片元中 `uShadingModel` 切换：Phong（`R·V`）/ Blinn-Phong（`N·H`，并放大高光指数）/ Toon（漫反射量化成 4 段、镜面阈值 0.5）。按 `C` 或勾选「分屏对比」把画面左右分屏，左 Phong、右变体，用 `gl.scissor` 实现 |

---

## 4. 交互说明

### 4.1 鼠标

| 操作 | 效果 |
|---|---|
| 左键拖动 | 绕场景旋转（轨道相机） |
| 右键拖动 | 平移视野中心 |
| 滚轮 | 缩放（距离 2–40） |
| 单击物体 | 颜色编码拾取 → 该物体出现黄色描边，右侧「选中物体材质」面板切换为它的参数 |
| 单击空白处 | 取消选中 |

### 4.2 键盘快捷键

| 键 | 功能 |
|---|---|
| `1` / `2` / `3` | 切换着色模型：Phong / Blinn-Phong / Toon |
| `N` | 开/关法线贴图（E1 对比） |
| `C` | 开/关左右分屏对比（E3） |
| `P` | 把当前画面导出为 PNG |

### 4.3 控制面板

| 分组 | 可调项 |
|---|---|
| 01 光照分量 | 环境光 / 漫反射 / 镜面反射三个独立开关；着色模型下拉框；分屏对比开关与右侧变体选择 |
| 02 选中物体材质 | 漫反射色 / 环境色 / 镜面色取色；高光指数、环境强度、镜面强度、不透明度、反射率滑块；启用纹理贴图 / 启用法线贴图 / 启用环境反射开关（按物体能力显示，标签互不相同） |
| 03 光源 | 方向光强度、点光源强度、点光源高度（移动点光源与其标记球） |
| 04 阴影贴图 | 启用阴影、阴影范围、阴影精度 |
| 05 显示与扩展 | 纹理贴图、法线贴图（E1）、环境反射（金属球）、相机自动旋转 |

---

## 5. 截图

### 5.1 Phong 三分量独立开关（同机位、无环境反射、无描边）

| 只开环境光 | 只开漫反射 |
|---|---|
| ![只开环境光](screenshots/ambient-only.png) | ![只开漫反射](screenshots/diffuse-only.png) |

| 只开镜面反射 | 三分量全开 |
|---|---|
| ![只开镜面反射](screenshots/specular-only.png) | ![三分量全开](screenshots/all-on.png) |

- **只开环境光**：画面整体变平，仅有 `Ka` 提供的底色，无明暗与高光
- **只开漫反射**：出现明确的受光面/背光面与投影，但表面无高光点
- **只开镜面反射**：几乎全黑，只在特定视角出现高光斑，说明镜面项依赖 `R·V`
- **全开**：三个分量叠加，即标准 Phong 效果

### 5.2 UV 数据流与阴影两遍原理

![UV 数据流](screenshots/uv-dataflow.svg)

![阴影两遍渲染管线](screenshots/shadow-pipeline.svg)

### 5.3 阴影贴图开/关

| 关闭阴影 | 开启阴影（默认） |
|---|---|
| ![关闭阴影](screenshots/no-shadow.png) | ![开启阴影](screenshots/all-on.png) |

关闭后物体下方不再有投影，只保留 Phong 明暗；开启后可见物体在地面的投影与 3×3 PCF 柔化边缘。

### 5.4 选做扩展

| 分屏对比（左 Phong / 右 Blinn-Phong） | 法线贴图开启 |
|---|---|
| ![分屏对比](screenshots/split-compare.png) | ![法线贴图开启](screenshots/normalmap-on.png) |

| 法线贴图关闭 | 点击拾取（选中后围墙） |
|---|---|
| ![法线贴图关闭](screenshots/normalmap-off.png) | ![点击拾取](screenshots/picking-click.png) |

法线贴图开启时圆环表面有明显凹凸明暗，关闭后表面变得平整；拾取截图中鼠标点击后围墙，右侧面板同步切换为该物体的材质参数。

---

## 6. 已知限制

- 阴影只做了**方向光**一套，点光源未投射阴影（选做 E2 采用透明物体方案）。
- 透明物体按物体中心距离排序，多个透明物体相互穿插时排序会不准确；本场景只有一个透明物体，无此问题。
- 法线贴图使用统一的程序化凹凸图，未针对每个物体单独绘制。
- 纹理全部程序化生成，延续了“零外部资源、可离线运行”的取舍。

---

## 7. 引用与致谢

- `Common/MV.js`、`Common/initShaders.js`、`Common/webgl-utils.js` 取自教材 **Edward Angel, _Interactive Computer Graphics: A Top-Down Approach with WebGL_**（中译《交互式计算机图形学》）的官方配套代码示例（<https://www.interactivecomputergraphics.com>），用于矩阵运算、着色器编译与上下文创建。
- Phong 光照模型、反射贴图、阴影贴图、颜色编码拾取的**算法思路**参考该教材第 6 章（光照与着色）、第 7.6 节（反射映射）、第 8.8 节（阴影）与第 3.9 节（拾取）。
- 除上述公共库外，`js/` 目录下的网格生成、纹理生成、着色器、渲染管线、交互逻辑均为独立编写。

---

## 8. 部署说明

本项目通过 **GitHub Pages** 部署，仓库地址 <https://github.com/ssdxxsn/ap3-webg1>，公网地址 <https://ssdxxsn.github.io/ap3-webg1/>。

- 仓库根目录的 `.nojekyll` 文件用于绕过 GitHub Pages 默认的 Jekyll 处理，确保 `Common/`、`js/` 等静态资源按原样提供。
- 页面内所有脚本与资源引用均为**相对路径**，因此可在 `https://ssdxxsn.github.io/ap3-webg1/` 子路径下正常加载。
- 若公网页面显示异常，先 `Ctrl + F5` 强制刷新排除缓存；仍异常则检查浏览器 Console 的 404 或着色器报错。