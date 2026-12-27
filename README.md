# DeepSeek 潮汐提醒 · DSH 插件

> 把 DeepSeek API 的峰期 / 谷期变成侧栏里一眼就能看懂的卡片，并在状态切换时用颜色、果冻弹簧动画和提示音提醒你。

[![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.5-0A84FF)](https://github.com/hutaodog/dsh-tide-reminder)
[![License](https://img.shields.io/badge/license-MIT-30D158)](LICENSE)
[![Tests](https://img.shields.io/badge/tests-63%20passed-brightgreen)](tests/core.test.cjs)
[![Dependencies](https://img.shields.io/badge/runtime%20dependencies-0-8E8E93)](#开发与测试)

![DeepSeek 潮汐提醒界面示意图](docs/preview.png)

*示意图：左侧的精致HuD常驻卡片，以及右侧谷期翡翠绿 / 峰期琥珀橙两类切换提醒。实际界面由 DSH 的主题、侧栏宽度和当前时刻决定。*

DeepSeek 潮汐提醒是一个运行在 **DeepSeek Harness (DSH)** Desktop 中的**纯本地、纯客户端**插件。它不调用模型、不读取 API Key、不发网络请求，也不需要任何运行时依赖。

## 功能亮点

- **侧栏内常驻，不是悬浮窗**：卡片注册在 `sidebar.footer.action` 中，参与正常布局；宽度跟随侧栏内容区，按 284:228 的比例自动缩放，不遮挡工作区列表或主聊天区。
- **两种风格可选，点击立即生效**：
  - **精致HuD**（默认）：系统绿（谷期）/ 系统橙（峰期）纯色圆角卡，带环形进度、大号倒计时、下次切换时间。
  - **简约HuD**：深色半透明卡片，带状态图标、大号白色倒计时、目标时间与细进度条。
- **倒计时真实跟随时钟**：每 500ms 读取一次 `Date.now()`，按北京时间（全年 UTC+8）重新计算 `下次切换时间 − 当前时间`；环形进度与进度条也由当前所处区间实时计算。不是本地自减计数，退出重进、休眠恢复后都会自动对齐真实时间。
- **独立的切换提醒横幅**：
  - 谷期用**翡翠绿**，深绿文字、潮汐波纹图标，提示 API 单价为峰期的 5 折；
  - 峰期用**琥珀橙**，深棕文字、太阳图标，提示 API 单价为谷期的 2 倍；
  - 固定在右上角、避开 Windows 标题栏按钮，约 12 秒后自动收起。
- **从上往下的果冻弹簧动画**：整张横幅和图标只沿竖直轴运动。图标从横幅上方掉下，落地压扁拉宽、反弹拉长收窄，再经多次衰减回弹稳定；退场时先下蹲蓄力，再沿原路向上拉伸缩小淡出。只使用 `translate3d / scale / opacity` 等合成器友好属性，并支持 `prefers-reduced-motion`。
- **轻柔的 Windows 风格提示音**：弹窗出现时用 Web Audio 在本机合成约半秒的三音（E6–G6–B6）短促提示音；不读取音频文件、不联网、不调用系统播放器。首次点击或按键后自动解锁音频，点击「预览切换提醒」也会播放以便试听。
- **设置与预览分离**：「预览切换提醒」模拟的是**跨入当前时段**时的通知横幅与提示音，不会改变或预览常驻卡片；常驻卡片的两种外观单独选择并保存。
- **本地偏好持久化**：常驻卡片风格、提醒开关保存在当前 DSH 页面 origin 的 `localStorage`（键 `dsh-tide-reminder.preferences.v1`）。旧版保存的 `widget` / `hud` 继续沿用，其它旧弹窗样式迁移到默认 `widget`。

## 规则与倒计时

按 DeepSeek API 官方定价说明的公开时段：

| 时段 | 计费时段 |
|---|---|
| 峰期 | 北京时间周一至周五（不含中国大陆法定节假日）09:00–12:00、14:00–18:00 |
| 谷期 | 其余全部时间：午间 12:00–14:00、晚间、周六 / 周日、法定节假日全天 |

- 峰期相对牌价为谷期的 2 倍；谷期为峰期的 5 折。界面只展示官方公开相对倍率，不代表你的实际账号账单、套餐或速度。
- 周末调休上班日仍按周末全天谷期处理，因为官方价格说明只对周一至周五的峰期窗口收费。
- 内置规则包 `2026.12-r2`，覆盖 **2026-01-01 至 2027-12-31**，包含国务院办公厅发布的 2026、2027 年放假安排。
- 超出规则覆盖范围时卡片显示「规则待更新 / 未覆盖今天」，不会猜测，也不会触发切换提醒。
- 页面加载时只进入当前状态，不会为“已经处于谷期 / 峰期”补弹；之后才在真实跨越边界时提醒。休眠或定时器停顿后只提示最新状态；完全退出 DSH 期间不弹窗、不响铃，重开也不会补发错过的切换。

官方依据：

- [DeepSeek API 价格说明](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)
- [国务院办公厅关于 2026 年部分节假日安排的通知](https://www.gov.cn/zhengce/content/202511/content_7047090.htm)
- [国务院办公厅关于 2027 年部分节假日安排的通知](https://www.gov.cn/zhengce/content/202611/content_7085101.htm)

## 安装

**环境**：DSH Desktop `0.3.0-rc.5`（`engines.dsh: ^0.3.0-rc.5`），在 Windows 的 DSH Desktop 中开发与验证。构建 / 测试脚本需要 Node.js 20+。

仓库已包含构建好的 `client.js`，安装不需要运行 `npm install`，也没有第三方运行时依赖。

1. 克隆或下载本仓库到本机目录（目录内应直接看到 `package.json`）：

   ```powershell
   git clone https://github.com/hutaodog/dsh-tide-reminder.git <你的插件目录>
   ```

2. 在 DSH Desktop 的插件管理页面选择从本地目录 / 本地 bundle 安装，目标指向 `<你的插件目录>`（含 `package.json` 的那一层）。包标识为 `@local/dsh-tide-reminder`，安装后应处于启用状态。
3. 刷新 DSH Desktop 窗口（`Ctrl + R` 或 `Ctrl + F5`）。左侧栏底部、Settings 上方会出现常驻的潮汐卡片；若当前没有峰期或谷期覆盖，会显示中性「规则待更新」卡片。

> 更新源码或拉取新版本后，重新构建并让 DSH 重新组合 `include:tide-reminder`（或重新打开 DSH）即可。若安装后界面没有更新，先刷新一次窗口让 HMR 重新挂载客户端模块。

## 使用

| 操作 | 结果 |
|---|---|
| 点击侧栏里的常驻卡片 | 打开 / 收起卡片上方的状态与设置面板 |
| 「切换时提醒」开关 | 控制真实边界是否弹通知、是否播放提示音；关闭时不会消费或补发提醒 |
| 「常驻卡片」选择精致HuD / 简约HuD | 立即更换侧栏卡片皮肤并记住偏好，不影响提醒横幅的设计 |
| 「预览切换提醒」 | 立刻弹出当前时段的通知横幅并播放提示音；同时验证颜色、文案、动画与声音，不改常驻卡片 |
| 点击横幅 `×`、按 `Esc` 或等约 12 秒 | 关闭 / 自动到期，图标先下蹲再沿原路向上收回 |
| 点击横幅主体 | 收起提醒并打开状态与设置面板 |
| 点击面板外部、面板右上角 × 或 `Esc` | 收起设置面板 |

状态面板会显示当前时段官方名称、相对单价、距下一次切换的大号倒计时、区间进度、起止时间与原因说明。设置面板通过 `useDocumentPortal()` 渲染到 `document.body`，因此打开它不会改动侧栏底部那组按钮或壁纸主题的页脚布局。

## 隐私与限制

- **纯本地**：规则判断、计时、动画、提示音全部在 DSH 的浏览器客户端完成；Host 半边为空。无 API Key、无账号读取、无模型调用、无网络请求、无遥测。
- **只在 DSH 页面运行时工作**：完全退出 DSH 后不会弹窗或响铃；没有系统托盘、没有原生 Windows Toast，也不使用 Windows 自带的 WAV 文件。提示音是插件自己用 Web Audio 合成的通知风格短音，不是微软原版音频。
- **浏览器自动播放策略**：Electron / Chromium 要求至少一次用户交互来解锁音频。插件会在任意按键或指针点击时预热音频；如果从未交互且环境禁止自动播放，首次真实切换可能只有视觉效果。点一次卡片或「预览切换提醒」即可。
- **依赖本机时钟**：倒计时以系统时钟为准；手动修改系统时间会改变结果。
- **规则快照有期限**：内置节假日到 2027-12-31。2028 年起需要根据新一年官方通知更新 `src/engine.cjs` 的规则包并重新构建。官方规则或价格调整时也需同步更新。

## 文件结构

```text
dsh-tide-reminder/
├─ package.json             DSH bundle + web client manifest、engines、exports 与仓库元数据
├─ cordis.patch.yml         DSH bundle 插入行（id: tide-reminder）
├─ index.js                 Host 入口（空 apply；插件完全在 Client 半边运行）
├─ client.js                构建产物：浏览器 ModuleLoader 加载的单个客户端 bundle（已提交）
├─ icon.svg                 原创 36×36 扁平潮汐图标
├─ locale/{en,zh}.json      插件管理器本地化元数据
├─ src/
│  ├─ engine.cjs            北京时间、峰谷规则、2026–2027 节假日、格式化
│  ├─ controller.cjs        与 DOM 无关的状态机、切换检测、偏好、预览 / 提醒生命周期
│  ├─ options.cjs           两种常驻卡片选项、提醒横幅样式与旧模板清单
│  ├─ popups.cjs            真实时段数据驱动的通知 / 两种常驻卡片 HTML 模板
│  ├─ sound.cjs             Web Audio 合成提示音，可解锁、可优雅降级、可释放
│  ├─ popup-core.css        已限定在 .tide-root 内的扁平系统风弹窗样式
│  ├─ plugin.css            侧栏卡片、设置面板、提醒定位、配色与弹簧关键帧
│  └─ client.template.js    React Client：常驻卡片、Portal 设置面板、切换横幅、DOM 缓存
├─ tools/
│  ├─ build.cjs             把各源模块 / CSS 内联进 client.js
│  └─ smoke-factory.cjs     校验 ModuleLoader 包装、依赖接线与两个 slot 注册
├─ tests/core.test.cjs      63 项离线单元 / 约束检查
├─ docs/preview.{png,svg}   README 界面示意图（不是实机截图）及其可编辑 SVG 源稿
├─ CHANGELOG.md             版本记录
├─ LICENSE                  MIT
└─ README.md
```

## 开发与测试

无需安装依赖。使用 Node.js 20+：

```powershell
node tools/build.cjs           # 重新生成 client.js
node --check client.js         # 检查构建产物语法
node tools/smoke-factory.cjs   # 校验工厂依赖接线、定时器与两个 slot 注册
node tests/core.test.cjs       # 63 项核心检查
```

测试覆盖：

- 工作日 09:00 / 12:00 / 14:00 / 18:00 每个边界、午间谷期、跨周末与跨长假的连续区间合并；
- 2026 / 2027 官方法定节假日、周末调休日仍为谷期、超出覆盖范围不猜测；
- 倒计时与边界标签格式、北京时间独立于宿主系统时区；
- 冷启动不补弹、双向切换各只弹一次、重复 tick 不重复、休眠 / 卡顿后只提示最新状态；
- 关闭提醒、停用后重新启用不追溯、预览不改变真实状态、自动到期与手动关闭、偏好持久化与脏数据回退；
- 两种常驻卡片（绿 / 橙纯色卡、绿 / 橙深色 HUD）真实数据、规则过期中性与旧偏好迁移；
- 切换横幅独立于卡片选择、谷期绿 / 峰期橙与波纹 / 太阳图标、两行文案不拆词、避开标题栏；
- 竖直果冻入场 / 原路收回关键帧、X 位移为 0、每段缓动、无 blur / backdrop 重绘、缓存 DOM 只改倒计时文字节点；
- Web Audio 三音振荡器 / 泛音 / 包络、单上下文复用与销毁、无音频环境安全回退。

DSH 中实际验证过：`plugin_manager install_bundle` 返回 `application: applied`、`warnings: []`；`sidebar.footer.action` 与 `shell.overlay` 里本插件的占用者均为 `active: true`。欢迎在 DSH Desktop 中目视确认最终观感；遇到问题请带上 DSH 版本、主题和复现步骤提 Issue。

### 更新规则包或修改界面

- 规则：编辑 `src/engine.cjs` 的 `RULES`（coverageFrom / coverageTo、holidays 与官方通知来源），同步更新测试期望与 README 的覆盖说明。
- 卡片 / 弹窗：`src/plugin.css` + `src/popups.cjs` + `src/client.template.js`；`src/options.cjs` 控制设置项 ID。
- 任何源码修改后运行 `node tools/build.cjs`，把更新后的 `client.js` 一并提交；运行全部测试通过再发版。
- 提交信息建议使用 Conventional Commits；版本与更新记录见 [CHANGELOG.md](CHANGELOG.md)。

## License

[MIT](LICENSE) © 2026 [hutaodog](https://github.com/hutaodog)

本项目是社区第三方插件，与 DeepSeek 官方无隶属或背书关系。DeepSeek、DeepSeek Harness 及 DSH 的名称归其各自权利人所有。
