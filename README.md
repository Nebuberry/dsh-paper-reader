# Paper reader（论文阅读）

在 DeepSeek Harness 中阅读英文 PDF 论文，并按需把**被点击的标题或段落**翻译成简体中文。图片只展示、不翻译。

插件把「版面识别」和「翻译」拆成两次独立调用：

- **版面识别**始终使用 DeepSeek 官方 `deepseek-flash`，复用 DSH 自己的 DeepSeek 账号登录；未登录时，在 `visionProvider: auto` 下使用已配置的 DeepSeek API Key 路由。两条路由都通过 DSH 的 `ctx.llm.stream()` 调用，插件不保存凭据，不接入第三方 OCR / 视觉模型。
- **翻译**使用 DSH 当前默认对话模型（`agentDefaultModel.currentSelection()`），只发送被点击内容块的文字。
- 版面结果与译文按文件、页码、内容块落盘缓存；再次点击同一段落时直接读取，不再调用模型。

## 已核实的 DSH 视觉能力

在开始实现前，对运行中的 DSH 做了以下核实（运行版本 `0.3.0-rc.2`）：

1. `@deepseek-ai/dsh-llm-deepseek` 的内置模型目录中，`deepseek-flash` 的 `inputModalities` 为 `['text', 'image']`。
2. `@deepseek-ai/dsh-llm-deepseek-account`（`deepseek-account` 路由）复用 DeepSeek 账号登录，走 DeepSeek Messages 适配器；其 `prepareImages()` 明确支持 `inputModalities` 包含 `image` 的模型，并把 DSH 图片附件转成模型请求图片。
3. 参考插件 `dsh-deepseek-account-vision` 的实际做法是通过 `ctx.attachments.saveImage()` 保存页图、再向 `ctx.llm.stream()` 发送 `{ type: 'image', attachment }` 与 `{ type: 'text', text: prompt }`。本插件沿用同一图片输入方式。
4. 本插件在真正识别前还会调用 `ctx.llm.resolveModelInfo(provider, 'deepseek-flash')`，确认目标路由声明了 `image` 输入；若不支持，报 `VISION_IMAGE_UNSUPPORTED`，**不会**静默改用文本 OCR、其他模型或其他认证路由。

因此，当前 DSH 的账号路由与 `deepseek-flash` 支持图片输入，可以使用页图做版面识别。注意 DSH 的纯文本 `chat-completions` 线路本身不传图；本插件不会走那条线路，也不依赖它。

## 安装

### 从 npm / 插件市场安装

发布后可直接从 npm 安装：

```sh
dsh plugin --profile desktop add dsh-paper-trans
```

也可以在 **Plugins → Add plugin** 中输入该包名，或通过已配置的插件索引源在 **Discover** 中安装。

### 从本地目录安装

本目录是完整的 DSH bundle 包。用 DSH 的插件管理器安装本地目录：

```sh
dsh plugin --profile desktop add "D:\code2\dsh\paper_read_test_261215"
```

或打开 **Plugins → Add plugin**，选择本目录。安装后确认插件列表中的 **Paper reader / 论文阅读** 行已启用；若客户端尚未刷新，重启 DSH 一次。

要求：

- DSH `^0.3.0-rc.2`（`package.json` 的 `engines.dsh`）。
- 包名：`dsh-paper-trans`，源码仓库：<https://github.com/Nebuberry/dsh-paper-reader>。
- 已登录 DeepSeek 账号，或已配置 DeepSeek API Key（`visionProvider` 默认 `auto`：优先账号，未登录时使用已配置的 API Key 路由）。
- 可用 DSH 默认对话模型（用于翻译）。
- 浏览器端联网以加载 PDF 并调用 DeepSeek 模型；PDF.js 与 worker 已打包进 `client.js`，运行时不从 CDN 取代码。

卸载或停用插件后，侧边栏入口、阅读器覆盖层和 `/api/paper-reader/*` 路由都会随插件释放；本机缓存目录不会自动删除，可手动清理。

## 使用

1. 点击左侧栏底部的 **论文阅读 / Paper reader**；如果底部操作位被其他插件占用，也可以点击任意会话标题栏里的论文图标（两个入口打开的是同一个阅读器）。
2. 选择本地 PDF，或把 PDF 拖入上传区。
3. PDF 只在滚动到附近时渲染；当前页需要版面时才识别。页脚会显示「正在识别版面…」「已识别」「识别失败」等状态。
4. 点击页面上的**标题、正文段落、图注/表注、列表或表格**，会打开译文气泡；译文按 Markdown 渲染，支持列表、加粗、代码/符号和 LaTeX 数学公式，气泡头部可一键复制译文（复制 Markdown 源文，公式保持 TeX 写法）。再次点击同一块、点击气泡的关闭按钮、按 `Esc` 或点击页面空白处都可以收起。公式、参考文献、页眉页脚与图片不参与翻译。
5. 图片只展示，不触发翻译；点击图片位置不会打开译文气泡，只会收起当前译文。
6. 工具栏支持上一页/下一页、页码跳转、缩放（50%–250%）、适合宽度、更换 PDF。滚动时当前页码会自动更新；缩放会尽量保持当前阅读位置，关闭再打开会恢复阅读位置、缩放和已加载的 PDF。
7. 底部显示实际使用的视觉路由与翻译模型。若模型不可用或认证缺失，顶部会显示明确警告和「刷新」按钮。

译文气泡贴近被点击的内容块：位于页面上半部的块在下方展开，下半部的块在上方展开，不会超出页面左右边界。气泡为了实现「贴近原文」会覆盖其下方/上方相邻的部分页面内容；收起气泡后即可继续点击被遮住的内容块。

## 架构

更完整的结构、数据流和坐标映射见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

### 模块划分

| 路径 | 职责 |
|---|---|
| `index.js` | Host 入口：校验配置，通过 `ctx.connection.fetch.register()` 注册四个需要 DSH 认证的 `POST /api/paper-reader/*` 路由 |
| `host/config.js` | 配置默认值与校验 |
| `host/routes.js` | 路由请求解析、统一 `{ ok, value } / { ok, error }` 响应 |
| `host/vision.js` | 选择账号/API Key 路由、校验图片输入能力、调用 `deepseek-flash` 识别单页、缓存 |
| `host/layout.js` | 版面提示词、模型 JSON 解析、类型归一化、原生文本与视觉区域合并 |
| `host/translate.js` | 读取当前默认对话模型、发送单块文本、译文缓存 |
| `host/llm.js` | 对 `ctx.llm.stream()` 的流式收集、超时、终止原因与错误映射 |
| `host/cache.js` | 内容寻址 JSON 缓存、原子写入、并发请求合并（SingleFlight） |
| `src/client/**` | PDF.js 阅读器、透明热区、译文气泡、上传与工具栏、i18n/主题样式 |
| `src/client/MarkdownTranslation.jsx` | 译文 Markdown + KaTeX 的 Shadow DOM 渲染隔离 |
| `src/client/lib/markdown.js` | 安全的 Markdown/数学公式渲染，保留代码块与公式定界符，过滤原始 HTML、远程图片和不安全链接 |
| `client.js` | 构建产物：单个浏览器模块，内嵌 PDF.js worker、marked、KaTeX 及 KaTeX 字体/样式 |
| `locale/*.json`、`icon.svg` | 插件管理器的标题、说明与图标 |

PDF.js 版本 `4.10.38`，仅在构建时由 esbuild 打包；Host 侧只使用 Node 内建模块，不依赖运行时 npm 包。

### 数据流

```text
本地 PDF
  └─ 浏览器：SHA-256 → fileId；PDF.js 打开文档
       └─ 页面进入懒加载窗口：canvas 渲染 + getTextContent() 原生文本（归一化 bbox）
            ├─ 识别队列：仅当前页 ±1 页，单并发；当前页优先
            ├─ POST /api/paper-reader/layout {fileId,page}
            │    └─ 有缓存 → 直接返回块结构
            └─ 无缓存 → 页图缩到最长边 1400px、JPEG 0.85
                 POST /api/paper-reader/analyze-page {fileId,page,image,nativeText}
                   ├─ deepseek-flash（账号/API Key 路由，默认关闭思考模式）→ 视觉区域 + 阅读顺序
                   ├─ 有原生文本：按文本行/段落组匹配，重算文本与 bbox
                   └─ 无原生文本：保留视觉 OCR 文本与视觉 bbox
                        └─ 写缓存，返回 blocks（0..1 bbox）
点击某个可翻译块
  └─ POST /api/paper-reader/translate {fileId,page,blockId,type,text}
       └─ 只向当前默认对话模型发送该块 text；译文写入内容块缓存
            └─ 浏览器在原文附近渲染 Markdown + KaTeX 译文气泡（Shadow DOM 样式隔离）
```

### 译文渲染与缓存格式

- 译文 Prompt 版本为 `translate-v2`，要求模型输出规范 Markdown，并保留数学公式（`$...$` / `$$...$$`）、术语、缩写、单位、引用和图/表编号。
- 渲染使用 `marked` + `marked-katex-extension` + `katex`，同时兼容 `\(...\)` / `\[...\]`。原始 HTML 会被转义，Markdown 图片不加载，链接只允许 `http(s)` / `mailto`，KaTeX 关闭可信命令。
- 渲染结果放在译文气泡内部的 Shadow DOM 中；KaTeX 样式和内嵌字体不会影响 PDF canvas、透明热区或页面坐标。
- 复制按钮复制译文 Markdown 源文（保留公式 TeX）；Host 缓存仍只保存 `translation` 字符串，结构不变。
- 译文缓存键包含翻译提示词版本；升级到 `translate-v2` 后，旧的 `translate-v1` 缓存不会被复用，首次点击旧块会重新翻译并写入新缓存。

### 核心数据结构

版面块（Host 返回、Client 渲染）：

```json
{
  "id": "p3-b7",
  "page": 3,
  "type": "paragraph",
  "text": "Only the clicked paragraph...",
  "bbox": [0.08, 0.23, 0.47, 0.36],
  "reading_order": 7,
  "translatable": true
}
```

- `bbox` 为 `[x0, y0, x1, y1]`，相对整页左上角，取值 `0..1`。
- `id` 由 Host 按页面与阅读顺序重排（`p{page}-b{rank}`），不依赖模型返回的 id。
- `reading_order` 从 1 连续递增。
- `type` 归一化为 `title / paragraph / image / caption / table / formula / list / reference / header / footer / other`。
- `image` 块的 `text` 永远为空，`translatable` 为 `false`。

识别结果还返回 `mode: "native-text" | "vision-ocr"`、`vision: { provider, model, authKind, reasoningEffort }`、图像元信息、`cached` 与 `timings`。

### 坐标映射（缩放与滚动）

1. **PDF.js → 归一化**：页面在 `scale=1` 的 viewport 下，`viewport.transform × item.transform` 得到文本基线坐标；字体高度取变换后的向量长度，项目宽度为 `item.width × viewport.scale`；再除以页面宽高得到 `0..1` 的 bbox。
2. **视觉模型 → 归一化**：提示词要求模型返回 `0..1000` 的 `[left, top, right, bottom]`；Host 统一除以 1000（也兼容模型已返回 `0..1` 的情况）并截断到 `0..1`。
3. **原生文本精修 bbox**：有原生文本层的页面不再直接使用视觉 bbox。Host 先把原生文本项合成物理行，再按正常行距/段间距把行组成段落组，将每个段落组匹配到最合适的视觉块；最终块 `bbox` 是该块实际原生文本行的包围盒并集。视觉框漏掉的行会被重新纳入，伸入下一段的视觉框会被截回本段。扫描页或无原生文本的块保留视觉 bbox。
4. **归一化 → 页面**：交互层与每个内容块都用百分比定位在页面卡片内：
   `left = x0×100%`、`top = y0×100%`、`width = (x1-x0)×100%`、`height = (y1-y0)×100%`。
5. **缩放**：缩放只改变页面卡片的像素宽度（`fitWidth × zoom`），高度由 `aspect-ratio` 自动推导。百分比热区与 canvas 都没有单独的像素坐标，因此始终与页面同步缩放。页面比容器宽时从左侧开始横向滚动，不会因居中裁掉左半页。
6. **滚动**：热区属于页面卡片的局部坐标系，滚动只是移动父容器；不需要也不应该用 `scrollTop` 二次补偿。
7. **译文气泡**：用页面当前像素尺寸（`widthPx`、`widthPx / aspect`）把 bbox 换算成气泡的像素 `left/top` 或 `left/bottom`，水平位置限制在页面内；缩放时气泡位置和宽度随页面重新计算。

`test/client-libs.test.js` 覆盖了百分比热区、气泡在上下半页的翻转、窄页面约束以及缩放前后位置比例不变；`test/layout.test.js` 与 `test/vision.test.js` 覆盖原生段落包围盒精修与跨段覆盖修正。

### 识别与翻译的分离

- 视觉请求只包含当前页 JPEG 与版面提示词；**不发送** PDF.js 提取的原生文本（原生文本由 Host 在本地几何合并）。
- 翻译请求只包含 `{fileId,page,blockId,type,text}`；Host 向模型发送的 `messages` 中只有一个 `text` 块，内容就是被点击块的文字。不会发送页图、整页文本或整篇论文。
- 翻译不使用 `deepseek-flash` 的视觉能力，只调用当前默认对话模型。

### 单页识别性能与耗时拆解

客户端渲染/编码不是分钟级耗时的来源；真正的大头是视觉模型请求里的推理与输出 token。用单栏测试夹具做本地 PDF.js 渲染压测（Node canvas，非真实浏览器）得到：

| 阶段 | 修改前 | 修改后 |
|---|---|---|
| Canvas 渲染（2.6×，1592×2060） | ~22–45 ms | 不变（保证显示清晰度） |
| 原生文本提取 | ~6–8 ms | 不变 |
| 送入视觉模型的页图 | 1592×2060 JPEG 0.90，约 26.9 KB | 最长边 1400px，1082×1400 JPEG 0.85，约 14.2 KB |
| 页面图片编码 | ~34–55 ms | ~35–55 ms |

也就是说，页面渲染与编码通常在几十到几百毫秒量级，无法解释约 1 分钟/页；`deepseek-flash` 请求的推理和输出才是主因。因此本次针对模型侧做了以下修改：

1. **降低视觉请求的推理开销**：新增 `visionReasoningEffort`，默认 `off`（关闭思考模式），仍使用同一个 `deepseek-flash` 模型和原有账号/API Key 路由；翻译模型不受影响。已核对 DSH 的请求序列化：`off` 会发送 `thinking: { type: "disabled" }` 且不发送 `output_config.effort`。
2. **精简 Prompt 与输出**：有原生文本层的页面只要求返回 `id`、`type`、`bbox`、`reading_order`，不再要求输出 `text`；提示词从约 2242 字符压缩到约 1095 字符。扫描页为了保留点击翻译能力，仍要求输出文本。
3. **压缩页图**：显示用 canvas 仍按最高 2.6× / 2400px 渲染；送入视觉模型的图像单独缩到最长边 1400px、JPEG 0.85，兼顾清晰度与请求体积。
4. **控制并发与预读**：识别队列并发固定为 1，只识别当前页及前后各 1 页；滚动离开窗口的排队页会退回 idle，不会整篇排队。渲染懒加载窗口保持不变。
5. **耗时日志**：浏览器控制台输出 `[paper-reader] page N timing`，包含 `queuedMs`、`pageLookupMs`、`canvasRenderMs`、`nativeTextMs`、`cacheProbeMs`、`imageEncodeMs`、`analyzeRequestMs`、`clientTotalMs`、视觉图像尺寸及 Host 阶段耗时；Host 日志输出 `paper-reader: page N layout timing`，包含 `cacheReadMs`、`routeResolveMs`、`attachmentSaveMs`、`visionCallMs`、`postProcessMs`、`cacheWriteMs`、`totalMs`、`promptChars`、`outputChars`、`reasoningEffort`、`blocks`、`usage`，以及 `stream` 细粒度观测：`firstChunkMs`、`firstReasoningMs`、`firstTextMs`、`reasoningChars`、`visibleChars`、`totalMs`、`chunks`。

扫描页/无文本层页面仍需完整 OCR 文本才能翻译，因此其输出 token 会比原生文本页多；本次已通过降分辨率与低推理强度降低其开销，但不会为了速度移除扫描页的文本提取。

**`off` 实测摘要（真实论文页图，同一账号与 `deepseek-flash`）**

- 5 个真实页面（含双栏段落、图/图注、表格）：`off` 总耗时 **1.07–1.90 s**、`outputTokens` **200–251**、`reasoning-delta` 字符数 **0**；此前同页 `low` 为 **6.4–64.7 s**、`outputTokens` **1,531–14,346**。
- 同一页图配对 `low`：第 3 页 `low` 为 **20.2 s / 5,246 tokens / 19,235 reasoning 字符**，`off` 为 **1.5 s / 200 tokens / 0**；第 5 页 `low` 为 **5.4 s / 1,312 tokens / 3,129 reasoning 字符**，`off` 为 **1.9 s / 251 tokens / 0**。
- 用真实第 3 页图模拟无原生文本页（扫描提示词）：`off` 为 **4.8 s / 1,107 tokens / 0 reasoning 字符**，`low` 为 **35.0 s / 8,492 tokens / 28,639 reasoning 字符**；两者 OCR 文本长度相同（约 5,600 字符），但 `low` 对底部标题/页脚的块位置更准确。
- 分块质量：`off` 保留了主体段落、图、图注和表格的阅读顺序；在内容密集的页面底部，`off` 偶尔会把小标题合并进相邻段落或遗漏页脚小块。默认保留 `off` 以优先速度；需要最高分块粒度时设置 `visionReasoningEffort: low`。

版面缓存文件名现在包含推理强度：`page-<page>-layout-v2-<effort>.json`。升级后旧的 `layout-v2.json`（`low`）缓存不再命中，首次打开每一页会重新识别；切回 `low` 时会使用 `low` 自己的缓存，不会误用 `off` 的结果。翻译 Prompt 升至 `translate-v2` 后，旧译文缓存也不再复用。如果关闭思考后复杂版面的分块/阅读顺序质量下降，可把 `visionReasoningEffort` 设为 `low`、`high` 或 `max`。

### 缓存设计

缓存目录默认是 `$DSH_HOME/paper-reader-cache`，可用 `cacheDir` 配置覆盖：

```text
<cacheDir>/
  layout/v1/<fileId>/page-<page>-layout-v2-<effort>.json
  translation/v1/<fileId>/<sha256>.json
```

- `fileId` 是本地 PDF 字节的 SHA-256，因此不同文件天然拥有独立空间；同一文件重新打开可复用识别结果。
- 版面缓存键：文件、页码、版面提示词版本。
- 译文缓存键：`fileId | page | blockId | type | sha256(原文) | 目标语言 | 翻译提示词版本 | 翻译模型 provider/model`。切换默认翻译模型、原文变化或翻译 Prompt 版本变化时不会误用旧译文；切换回原模型仍可命中该模型与当前 Prompt 版本的缓存。
- 相同请求并发时由 Host 的 SingleFlight 合并，只发起一次模型调用。
- 缓存写入采用临时文件 + 原子改名；读取损坏或缺失的缓存视为未命中，不阻塞功能。

### 错误处理

所有 Host 错误以稳定 `code` + 可读 `message` 返回；客户端按 `code` 显示中文/英文提示，未知 code 才回退到 Host 的 `message`。主要代码：

| code | 含义 |
|---|---|
| `VISION_AUTH_REQUIRED` | 账号未登录且没有可用 API Key 路由，或 API Key 认证失败 |
| `VISION_IMAGE_UNSUPPORTED` | 目标 `deepseek-flash` 路由未声明图片输入能力；不会降级 |
| `VISION_UNAVAILABLE` | 没有任何已注册的 DeepSeek 视觉路由 |
| `VISION_QUOTA` / `VISION_RATE_LIMIT` / `VISION_TIMEOUT` / `VISION_FAILED` | 额度、限流、超时、其他视觉调用失败 |
| `VISION_CAPABILITY_FAILED` | 无法查询模型能力 |
| `LAYOUT_PARSE_FAILED` / `LAYOUT_EMPTY` / `LAYOUT_TRUNCATED` | 模型返回的 JSON 无效、没有有效块、输出被截断 |
| `PAGE_IMAGE_*` | 页图缺失、格式不支持、过大或被附件服务拒绝 |
| `TRANSLATION_AUTH_REQUIRED` / `TRANSLATION_MODEL_UNAVAILABLE` / `TRANSLATION_FAILED` / `TRANSLATION_TIMEOUT` / `TRANSLATION_RATE_LIMIT` / `TRANSLATION_TRUNCATED` / `TRANSLATION_EMPTY` | 翻译模型或调用错误 |
| `NOT_TRANSLATABLE` / `EMPTY_BLOCK_TEXT` / `UNSUPPORTED_TARGET_LANGUAGE` | 对图片、公式或空块发起翻译，或目标语言不是 `zh-CN` |
| `BAD_REQUEST` | 请求体或参数非法 |

## 配置

默认配置写在 `cordis.patch.yml`。可在 profile 的 `cordis.patch.yml` 中用相同 id 覆盖。未在表中列出的键会使用默认值。

| 键 | 默认 | 说明 |
|---|---|---|
| `visionProvider` | `auto` | `auto`：已登录账号时用 `deepseek-account`，否则用已配置的 `deepseek-official`；也可显式指定其中之一 |
| `visionReasoningEffort` | `off` | 视觉版面识别的推理强度：`off` / `low` / `high` / `max`；默认关闭思考模式，仍使用同一个 `deepseek-flash` 模型 |
| `visionMaxTokens` | `16384` | 单页版面识别输出上限 |
| `layoutTimeoutMs` | `180000` | 单页版面识别超时 |
| `translationMaxTokens` | `8192` | 单块译文输出上限 |
| `translationTimeoutMs` | `180000` | 单块翻译超时 |
| `minNativeTextChars` | `20` | 原生文本去空白后达到多少字符才按「原生文本页」处理，否则按扫描页交由视觉 OCR |
| `maxPageImageBytes` | `25165824` | 单页图像字节上限（24 MiB） |
| `cacheDir` | `''` | 留空时使用 `$DSH_HOME/paper-reader-cache` |

视觉模型固定为 `deepseek-flash`，不提供切换到其他视觉模型的配置项。

## 测试与验证

```sh
npm test
npm run check
```

测试覆盖单栏、双栏、无文本层（扫描/图像）PDF 夹具，原生文本与视觉区域合并、页面独立缓存、强制重新识别、账号/API Key 路由选择、图片能力失败时不降级、翻译仅发送单块文本、重复点击缓存、模型切换后缓存隔离、旧 Prompt 版本缓存失效、Markdown/KaTeX 渲染与安全过滤、剪贴板复制、错误映射，以及缩放/译文气泡的坐标计算。夹具生成方式与验证边界见 [docs/TESTING.md](docs/TESTING.md)。

本轮开发中，真实浏览器无法由自动化工具操作，因此「在运行中的页面里点击 PDF 并肉眼核对高亮对齐」这一项需要人工做一次快速验收；运行中的插槽注册与插件安装结果已通过 DSH 检查工具核实，详见验证文档。

## 开发

```sh
npm install --ignore-scripts   # 安装构建/测试依赖；不执行依赖的生命周期脚本
npm run build                  # 重新生成 client.js（内嵌 PDF.js worker、KaTeX 样式/字体与 Markdown 依赖）
npm run bench                  # 本地打印 PDF 渲染/原生文本/图片编码/后处理的单页耗时
npm test                       # Node 内置测试运行器，进程内执行
npm run check                  # 静态检查清单、图标、locale、client 产物
```

`client.js` 是构建产物，不要手工修改；请修改 `src/client/**` 后重新构建。

## 范围与已知限制

只做「阅读 PDF → 版面识别 → 点击按需翻译 → 缓存」。不做论文总结、问答、知识库等。

- 版面识别依赖 `deepseek-flash` 的视觉质量；复杂表格、跨栏公式、密集脚注可能被切分得不理想。可通过调整提示词版本或重新识别改进，但本版本不提供人工拖拽修订。
- 扫描页的文字由视觉模型 OCR，识别质量取决于扫描清晰度与模型能力；本插件不接入独立 OCR 服务。
- 没有原生文本的页面无法用 PDF.js 校正 OCR 错字；有原生文本的页面优先使用原生文本，减少 OCR 错误。
- PDF.js 只渲染页面图像进行显示与识别；极小的上标/下标或某些特殊字体可能显示误差。缩放不会重新以更高分辨率渲染页面图像。
- 图片只展示；没有图片内文字翻译或图片 OCR 按钮。
- 浏览器一次只展开一个译文气泡；切换内容块会关闭前一个气泡。已翻译的文本仍保留在缓存中。
- 译文气泡贴近原文时可能覆盖相邻内容块；使用关闭按钮、`Esc`、再次点击原块或点击页面空白处收起后即可点击被覆盖的块。
- 侧边栏底部操作位与 DSH 自带的 Cordis 动态插件入口共用同一行；如果该入口占用整行，侧边栏按钮可能被挤占，此时请使用会话标题栏的论文图标。
- 译文缓存与翻译模型绑定；切换默认对话模型后会按模型重新翻译。
- 译文中的 Markdown 与数学公式由 `marked` / KaTeX 渲染；复制按钮复制译文 Markdown 源文，保留公式 TeX，不把公式转成图片。
- 版面识别时渲染的页图会作为 DSH 图片附件保存（内容寻址），插件自身只长期保存版面 JSON 与译文 JSON；两者都在本机 `cacheDir` 下。
- 仅支持翻译为简体中文；界面提供中文与英文（`locale/zh.json`、`locale/en.json` 以及客户端字典）。

## 许可与第三方

- 插件代码：MIT。
- PDF.js：Apache-2.0（作为构建产物内嵌于 `client.js`）。
- marked、marked-katex-extension、KaTeX：MIT（作为构建产物内嵌于 `client.js`，KaTeX 字体以 data URL 内嵌）。
- 测试夹具构建使用 `pdf-lib`（MIT）与 `@napi-rs/canvas`（MIT），仅开发依赖。
