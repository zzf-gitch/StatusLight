# 🚦 Status Light — 开发手册

## 目录

1. [项目概述](#1-项目概述)
2. [项目结构](#2-项目结构)
3. [环境搭建](#3-环境搭建)
4. [核心架构](#4-核心架构)
5. [代码详解](#5-代码详解)
6. [调试指南](#6-调试指南)
7. [打包发布](#7-打包发布)
8. [常见问题](#8-常见问题)

---

## 1. 项目概述

Status Light 是一个 VS Code 扩展插件，在状态栏显示红绿灯图标，通过监听 VS Code 的 Diagnostics（诊断）API 实时反馈代码编译状态。

### 技术栈

| 技术 | 用途 |
|------|------|
| TypeScript | 开发语言 |
| VS Code API | 扩展宿主环境 |
| @vscode/vsce | 打包工具 |

---

## 2. 项目结构

```
d:/status_light/
│
├── src/
│   └── extension.ts        # 插件核心源代码
│
├── out/
│   ├── extension.js         # 编译后的 JS 输出
│   └── extension.js.map     # Source Map（调试用）
│
├── .vscode/
│   ├── launch.json          # VS Code 调试配置（F5 启动）
│   └── tasks.json           # 编译任务配置（Ctrl+Shift+B）
│
├── package.json             # 插件清单 & npm 依赖
├── tsconfig.json            # TypeScript 编译器配置
├── .vscodeignore            # 打包时排除的文件列表
├── .gitignore               # Git 忽略文件
├── icon.png                 # 插件图标
├── generate-icon.js         # 图标生成脚本
│
├── README.md                # 插件市场展示文档
├── DEVELOPMENT.md           # 本开发手册
│
├── status-light-1.0.0.vsix  # 打包后的插件安装包
├── package-lock.json        # npm 依赖锁定文件
└── node_modules/            # npm 依赖包（被 .vscodeignore 排除）
```

### 关键文件说明

| 文件 | 作用 |
|------|------|
| [`src/extension.ts`](src/extension.ts) | 插件唯一入口，包含全部业务逻辑 |
| [`package.json`](package.json) | 插件元信息、激活事件、命令、配置项定义 |
| [`tsconfig.json`](tsconfig.json) | TypeScript 编译选项 |
| [`.vscodeignore`](.vscodeignore) | 打包 VSIX 时排除 `src/`、`node_modules/` 等 |
| [`.vscode/launch.json`](.vscode/launch.json) | F5 调试启动配置 |
| [`.vscode/tasks.json`](.vscode/tasks.json) | 编译任务绑定 |

---

## 3. 环境搭建

### 3.1 前置要求

- [Node.js](https://nodejs.org/) >= 18.x
- [VS Code](https://code.visualstudio.com/) >= 1.85.0
- [TypeScript](https://www.typescriptlang.org/)（随 npm 安装）

### 3.2 初始化项目

```bash
# 克隆项目（或手动创建目录）
git clone <repo-url>
cd status-light

# 安装依赖
npm install
```

`npm install` 会安装以下依赖：

**dependencies**：无（纯 VS Code API，无需运行时依赖）

**devDependencies**：
- `@types/node` — Node.js 类型定义
- `@types/vscode` — VS Code API 类型定义
- `@vscode/vsce` — VS Code 扩展打包工具
- `typescript` — TypeScript 编译器

### 3.3 编译项目

```bash
# 一次性编译
npm run compile

# 监听模式（文件变化自动重新编译）
npm run watch
```

### 3.4 验证编译

```bash
# 类型检查（不产生输出文件）
npx tsc --noEmit

# 正常编译
npm run compile
```

编译成功后，`out/extension.js` 会被生成或更新。

---

## 4. 核心架构

### 4.1 整体流程

```
┌─────────────────────────────────────────────────────────────────┐
│                      VS Code 扩展生命周期                         │
│                                                                  │
│  activate()                                                      │
│    │                                                             │
│    ├─ 创建 StatusBarItem（状态栏项）                               │
│    ├─ 注册事件监听器                                               │
│    │   ├─ onDidChangeDiagnostics   ← 编译/诊断变化                 │
│    │   ├─ onDidChangeTextDocument  ← 用户输入                      │
│    │   ├─ onDidChangeActiveTextEditor ← 切换文件                   │
│    │   └─ onDidChangeConfiguration ← 配置变更                      │
│    ├─ 注册命令 statusLight.reset                                  │
│    └─ 初始化检查 checkDiagnosticsAndUpdate()                      │
│                                                                  │
│  事件触发 → 更新红绿灯 → 用户看到状态变化                           │
│                                                                  │
│  deactivate()                                                    │
│    └─ VS Code 自动清理订阅                                         │
└─────────────────────────────────────────────────────────────────┘
```

### 4.2 状态机（防抖模式）

```
          ┌──────────┐
          │  初始化   │
          └────┬─────┘
               │
          ┌────▼─────┐
    ┌─────│ 🟢 绿灯   │◄──────────────────┐
    │     │ 代码正常  │                    │
    │     └────┬─────┘                    │
    │          │                          │
    │     ┌────▼─────┐   停止输入1秒后     │
    │     │          │────────────────────┘
    │     │ 🟡 黄灯   │
    └─────│ 编辑中... │
          │          │
          └────┬─────┘
               │ 停止输入1秒后
          ┌────▼─────┐
          │ 诊断检查   │
          └────┬─────┘
               │
     ┌─────────┴─────────┐
     │                   │
     ▼                   ▼
┌──────────┐      ┌──────────┐
│ 🔴 红灯   │      │ 🟢 绿灯   │
│ N个错误   │      │ 代码正常  │
└──────────┘      └──────────┘
```

### 4.3 事件优先级

| 优先级 | 事件 | 行为 |
|--------|------|------|
| 🔴 最高 | 用户输入 | 立即变黄灯，重置防抖定时器 |
| 🟡 中等 | 诊断变化 | 黄灯防抖期间忽略，防抖结束后检查 |
| 🟢 最低 | 定时器到期 | 执行诊断检查，更新红绿灯 |

---

## 5. 代码详解

### 5.1 入口与生命周期

[`src/extension.ts`](src/extension.ts) 中有两个导出函数：

```typescript
export function activate(context: vscode.ExtensionContext) { ... }
export function deactivate() { ... }
```

- **activate** — 插件激活时调用。根据 [`package.json`](package.json) 中的 `activationEvents: "onStartupFinished"`，VS Code 启动完成后即激活。
- **deactivate** — 插件停用时调用。VS Code 会自动清理所有 `context.subscriptions` 中注册的订阅。

### 5.2 状态栏项创建

```typescript
const statusBarItem = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Left,  // 显示在状态栏左侧
    100                              // 优先级，越大越靠左
);
statusBarItem.name = 'Status Light';
statusBarItem.tooltip = '🚦 Status Light — 点击刷新';
statusBarItem.command = 'statusLight.reset';
context.subscriptions.push(statusBarItem);
```

关键参数说明：
- `StatusBarAlignment.Left` — 显示在状态栏左侧，优先级 100 确保在大多数图标前面
- `command` — 点击状态栏项触发的命令 ID
- `context.subscriptions.push()` — 将对象注册到订阅列表，插件停用时自动释放

### 5.3 更新状态栏

```typescript
function updateStatusBar(emoji: string, label: string, diagnoseSummary?: string) {
    statusBarItem.text = `${emoji} ${label}`;
    // ...
    statusBarItem.show();
}
```

`statusBarItem.text` 支持：
- 普通文本
- Emoji 字符（如 🟢 🟡 🔴）
- VS Code Codicon（`$(icon-name)` 语法）

### 5.4 诊断检查

```typescript
function checkDiagnosticsAndUpdate() {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;

    const diagnostics = vscode.languages.getDiagnostics(editor.document.uri);
    const errors = diagnostics.filter(d => d.severity === vscode.DiagnosticSeverity.Error);
    // ...
}
```

核心 API：
- `vscode.languages.getDiagnostics(uri)` — 获取指定文件的诊断信息
- `DiagnosticSeverity.Error` — 错误级别（还有 Warning、Information、Hint）
- 诊断信息由 VS Code 内置的 TypeScript/JavaScript 语言服务或其他扩展提供

### 5.5 黄灯防抖机制（定时器模式）

为了避免用户在快速输入时频繁触发诊断检查（影响性能），采用**防抖（Debounce）定时器**策略。默认防抖等待时间为 **2000ms**（可通过 [`yellowTimeout`](package.json) 配置）。

```typescript
// -------- 黄灯（防抖）逻辑 --------
/**
 * 用户输入时变黄灯，同时启动防抖定时器。
 * 每次输入都重置定时器，只有停止输入超过 yellowTimeout 后才执行诊断检查。
 */
function setYellowLight() {
    clearYellowTimerIfAny();
    showYellow();

    yellowTimer = setTimeout(() => {
        checkDiagnosticsAndUpdate();
    }, getYellowTimeout());  // 默认 2000ms
}

function clearYellowTimerIfAny() {
    if (yellowTimer !== undefined) {
        clearTimeout(yellowTimer);
        yellowTimer = undefined;
    }
}
```

**防抖逻辑**：
1. 用户每次输入 → `setYellowLight()` 被调用
2. 立即显示黄灯，同时清除现有定时器
3. 启动新定时器（`yellowTimeout` ms）
4. 用户继续输入 → 定时器被反复重置
5. 用户停止输入超过 `yellowTimeout` ms → 定时器到期 → 执行 `checkDiagnosticsAndUpdate()`

**为什么需要防抖**？
- VS Code 的 `onDidChangeDiagnostics` 事件可能在用户输入过程中频繁触发
- 如果每次诊断变化都立即更新红绿灯，会造成不必要的 UI 闪烁和性能开销
- 防抖机制确保只有在用户"暂停输入"后才进行诊断检查，兼顾实时性和性能

**数据流**：
```
用户输入 → onDidChangeTextDocument → setYellowLight()
                                      ├─ 🟡 黄灯（立即显示）
                                      └─ 启动/重置定时器（2000ms）
                                           ↓ 停止输入 2000ms 后
                                      checkDiagnosticsAndUpdate()
                                      ├─ 🔴 红灯（有错误）
                                      └─ 🟢 绿灯（无错误）
```

| 场景 | 行为 |
|------|------|
| 用户快速连续输入 | 每次输入重置定时器，持续显示黄灯 |
| 用户停止输入 > 2000ms | 定时器到期，执行诊断检查 |
| 编译产生错误 | 诊断事件触发，若不在编辑中则立即更新红灯 |
| 切换编辑器 | 清除定时器，立即诊断检查 |

### 5.6 事件监听

四种事件监听：

```typescript
// 1. 诊断变化 — 编译/类型检查完成后触发
vscode.languages.onDidChangeDiagnostics(() => { ... })

// 2. 文本变化 — 用户输入时触发
vscode.workspace.onDidChangeTextDocument((e) => { ... })

// 3. 活动编辑器切换
vscode.window.onDidChangeActiveTextEditor(() => { ... })

// 4. 配置变更
vscode.workspace.onDidChangeConfiguration((e) => { ... })
```

所有监听器都通过 `context.subscriptions.push()` 注册，确保插件停用时自动取消订阅。

### 5.7 命令注册

```typescript
context.subscriptions.push(
    vscode.commands.registerCommand('statusLight.reset', () => {
        checkDiagnosticsAndUpdate();
        vscode.window.showInformationMessage('🚦 Status Light 已刷新');
    })
);
```

命令 ID `statusLight.reset` 在 [`package.json`](package.json) 的 `contributes.commands` 中声明，用户可通过命令面板调用。

### 5.8 配置定义

[`package.json`](package.json) 中的 `contributes.configuration` 定义了插件的可配置项，共两个：

```json
"statusLight.yellowTimeout": {
    "type": "number",
    "default": 2000,
    "description": "黄灯防抖等待时间（毫秒）。用户停止输入超过此时间后才检查诊断结果。"
},
"statusLight.showTooltip": {
    "type": "boolean",
    "default": true,
    "description": "鼠标悬停时是否显示详细错误信息"
}
```

| 配置项 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| `statusLight.yellowTimeout` | `number` | `2000` | 防抖等待时间（ms），控制从黄灯到诊断检查的延迟 |
| `statusLight.showTooltip` | `boolean` | `true` | 悬停时是否显示错误详情 |

用户可在 VS Code 设置中搜索 `statusLight` 找到配置项。代码中通过 `vscode.workspace.getConfiguration('statusLight')` 读取：

```typescript
// 读取 yellowTimeout（默认 2000ms）
const getYellowTimeout = (): number =>
    vscode.workspace.getConfiguration('statusLight').get<number>('yellowTimeout', 2000);

// 读取 showTooltip（默认 true）
const getShowTooltip = (): boolean =>
    vscode.workspace.getConfiguration('statusLight').get<boolean>('showTooltip', true);
```

---

## 6. 调试指南

### 6.1 启动调试

1. 在 VS Code 中打开项目根目录
2. 按 **`F5`**（或菜单 Run → Start Debugging）
3. 会弹出一个新的 **Extension Development Host** 窗口
4. 在该窗口中的状态栏左侧即可看到红绿灯

### 6.2 断点调试

在 [`src/extension.ts`](src/extension.ts) 中点击行号左侧添加断点：
- `checkDiagnosticsAndUpdate()` 函数 — 观察诊断检查流程
- `setYellowLight()` — 观察黄灯触发
- `updateStatusBar()` — 观察状态栏更新

### 6.3 快速验证

在 Extension Development Host 窗口中：
1. 新建一个文件，输入 JavaScript/TypeScript 代码
2. 故意写一个语法错误（如 `const a = ;`）
3. 观察红绿灯是否变为红灯
4. 修复错误，观察是否变回绿灯
5. 连续输入，观察是否变为黄灯

### 6.4 查看日志

VS Code 的 **Help → Toggle Developer Tools** 可以打开开发者工具，在 Console 面板中查看错误日志。

### 6.5 测试配置变化

在 Extension Development Host 窗口中按 `Ctrl+,` 打开设置，搜索 `statusLight`，修改 `yellowTimeout` 的值测试效果。

---

## 7. 打包发布

### 7.1 打包为 VSIX

```bash
npm run package
```

这会依次执行：
1. `vscode:prepublish` → `npm run compile`（先编译 TypeScript）
2. `vsce package`（打包为 `.vsix` 文件）

输出文件：`status-light-<version>.vsix`

**打包包含的文件**（由 `.vscodeignore` 控制）：
- `out/extension.js` — 编译后的代码
- `package.json` — 插件清单
- `README.md` — 市场展示文档
- `icon.png` — 插件图标
- `LICENSE` — 许可证文件（可选）

### 7.2 发布到 VS Code 市场

```bash
# 1. 注册发布者
# 访问 https://aka.ms/vscode-create-publisher 创建

# 2. 创建 Personal Access Token
# 访问 https://dev.azure.com → User Settings → Personal Access Tokens

# 3. 登录
vsce login <publisher-name>

# 4. 发布
npm run publish

# 5. 更新版本
# 修改 package.json 中的 version 字段后重新发布
```

### 7.3 版本号规范

遵循 [SemVer](https://semver.org/) 语义化版本：
- `1.0.0` — 首个稳定版
- `1.0.1` — 补丁（bug 修复）
- `1.1.0` — 次要版本（新增功能，向后兼容）
- `2.0.0` — 主要版本（不兼容的变更）

---

## 8. 常见问题

### Q: 为什么安装后看不到红绿灯？

A: 可能原因：
1. 插件未激活 — 检查 `package.json` 中 `activationEvents` 是否正确
2. 没有打开任何编辑器 — 红绿灯只在有活动编辑器时显示
3. VS Code 版本过低 — 需要 `^1.85.0` 以上
4. 状态栏被其他插件遮挡 — 检查优先级设置

### Q: 红灯亮了但实际代码没有错误？

A: 诊断信息可能来自：
1. 编译错误（TypeScript/JavaScript 语法错误）
2. 其他扩展提供的诊断（如 ESLint、Stylelint）
3. 项目配置文件问题（如 `tsconfig.json` 配置错误）

建议检查 VS Code 的 **Problems** 面板（`Ctrl+Shift+M`）查看详细诊断信息。

### Q: 响应速度如何？会不会有延迟？

A: 采用**防抖定时器模式**。用户输入时立即显示黄灯，同时启动默认 **2000ms** 的防抖定时器。用户停止输入 2000ms 后定时器到期，执行诊断检查，更新为绿灯或红灯。这种设计避免了用户快速输入时的频繁诊断检查，兼顾了实时性和性能。防抖等待时间可通过 [`yellowTimeout`](package.json) 配置项自定义。

### Q: `yellowTimeout` 配置有什么作用？

A: [`yellowTimeout`](package.json) 控制从**黄灯变为绿灯/红灯的等待时间**（默认 2000ms）。用户输入时立即显示黄灯，同时启动定时器。如果用户在定时器到期前继续输入，定时器会被重置。只有用户停止输入超过 `yellowTimeout` 毫秒后，才会执行诊断检查更新状态。数值越小响应越快，但可能导致快速输入时频繁触发检查；数值越大越节省性能，但状态更新会有更明显的延迟感。

### Q: 如何添加新功能？

A: 建议的扩展方向：
1. **多文件诊断汇总** — 统计整个工作区的错误总数
2. **自定义颜色** — 允许用户配置红黄绿三色的色值
3. **声音提示** — 出现错误时播放提示音
4. **编译进度** — 编译进行中显示动画效果
5. **Git 分支状态** — 结合 Git API 显示分支状态

### Q: 如何贡献代码？

1. Fork 项目
2. 创建功能分支 (`git checkout -b feature/amazing-feature`)
3. 提交修改 (`git commit -m 'Add amazing feature'`)
4. 推送到分支 (`git push origin feature/amazing-feature`)
5. 创建 Pull Request

---

## API 参考

| VS Code API | 用途 | 文档链接 |
|-------------|------|----------|
| `window.createStatusBarItem` | 创建状态栏项 | [API](https://code.visualstudio.com/api/references/vscode-api#window.createStatusBarItem) |
| `languages.getDiagnostics` | 获取诊断信息 | [API](https://code.visualstudio.com/api/references/vscode-api#languages.getDiagnostics) |
| `languages.onDidChangeDiagnostics` | 诊断变化事件 | [API](https://code.visualstudio.com/api/references/vscode-api#languages.onDidChangeDiagnostics) |
| `workspace.onDidChangeTextDocument` | 文档变化事件 | [API](https://code.visualstudio.com/api/references/vscode-api#workspace.onDidChangeTextDocument) |
| `window.onDidChangeActiveTextEditor` | 编辑器切换事件 | [API](https://code.visualstudio.com/api/references/vscode-api#window.onDidChangeActiveTextEditor) |
| `workspace.getConfiguration` | 读取配置 | [API](https://code.visualstudio.com/api/references/vscode-api#workspace.getConfiguration) |
| `commands.registerCommand` | 注册命令 | [API](https://code.visualstudio.com/api/references/vscode-api#commands.registerCommand) |
