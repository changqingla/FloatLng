# FloatLng

FloatLng 是一个轻量级跨平台悬浮翻译器。它以桌面悬浮窗的形式常驻在屏幕上，用户可以手动输入或粘贴文本，并通过 OpenAI-compatible 云端大模型 API 获取翻译结果。

当前版本是 MVP，重点解决最基础、最稳定的桌面翻译流程：悬浮置顶、手动输入、云端模型翻译、系统托盘隐藏和恢复。

## 功能

- 跨平台桌面应用：Windows、macOS、Ubuntu/Linux
- Ubuntu/Linux 优先支持 X11 和主流桌面环境
- 始终置顶悬浮窗
- 无边框窗口，支持拖动和调整大小
- 手动输入或粘贴文本
- 目标语言切换
- 调用 OpenAI-compatible `/chat/completions` API 翻译
- 支持自定义 Base URL、模型名、API Key、System Prompt、Temperature
- 翻译结果一键复制
- 系统托盘隐藏、显示、退出
- 本地保存设置

## 暂不包含

- 划词翻译
- 自动读取其它应用选中文本
- OCR 截图翻译
- 本地模型运行
- Wayland 完整兼容保证
- 账号系统或云端同步

## 技术栈

- Tauri 2
- Rust
- React
- TypeScript
- Vite
- lucide-react
- reqwest

## 开发环境

需要安装：

- Node.js 20+
- npm
- Rust/Cargo
- Tauri 对应平台系统依赖

Ubuntu 24.04/X11 可安装以下依赖：

```bash
sudo apt update
sudo apt install -y \
  libdbus-1-dev \
  pkg-config \
  libgtk-3-dev \
  libwebkit2gtk-4.1-dev \
  libayatana-appindicator3-dev \
  librsvg2-dev
```

安装 Rust/Cargo：

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source "$HOME/.cargo/env"
```

安装前端依赖：

```bash
npm install
```

## 开发运行

启动 Tauri 桌面开发模式：

```bash
source "$HOME/.cargo/env"
npm run tauri:dev
```

只预览前端页面：

```bash
npm run dev
```

前端预览模式不能调用 Tauri 桌面能力，也不能真正执行后端翻译命令。

## 打包

生成桌面应用和安装包：

```bash
source "$HOME/.cargo/env"
npm run tauri:build
```

Linux 打包产物通常会生成在：

```text
src-tauri/target/release/bundle/
```

当前 Ubuntu 构建会生成：

```text
src-tauri/target/release/bundle/deb/FloatLng_0.1.0_amd64.deb
src-tauri/target/release/bundle/rpm/FloatLng-0.1.0-1.x86_64.rpm
src-tauri/target/release/bundle/appimage/FloatLng_0.1.0_amd64.AppImage
```

直接可执行文件位于：

```text
src-tauri/target/release/floatlng
```

## Ubuntu 安装和启动

推荐安装 `.deb` 包：

```bash
sudo apt install ./src-tauri/target/release/bundle/deb/FloatLng_0.1.0_amd64.deb
```

安装后可以：

- 从系统应用菜单搜索 `FloatLng`
- 或在终端运行：

```bash
floatlng
```

如果安装本地 `.deb` 时看到类似提示：

```text
N: 由于文件 ... 无法被用户'_apt'访问，已脱离沙盒并提权为根用户来进行下载。
```

这是 apt 对 home 目录本地 deb 文件权限的提示，不代表安装失败。看到 `正在设置 float-lng` 通常说明已经安装成功。

也可以使用 AppImage 免安装运行：

```bash
chmod +x ./src-tauri/target/release/bundle/appimage/FloatLng_0.1.0_amd64.AppImage
./src-tauri/target/release/bundle/appimage/FloatLng_0.1.0_amd64.AppImage
```

## 使用方式

1. 启动 FloatLng。
2. 点击右上角设置按钮。
3. 填写 Base URL、Model 和 API Key。
4. 选择目标语言。
5. 在原文区域输入或粘贴文本。
6. 点击翻译。
7. 点击复制按钮复制译文。

窗口交互：

- 拖动顶部标题栏移动窗口
- 点击隐藏按钮将窗口隐藏到系统托盘
- 点击系统托盘图标恢复窗口
- 托盘菜单可显示、隐藏或退出程序

## API 配置

默认配置：

```text
Base URL: https://api.openai.com/v1
Model: gpt-4.1-mini
```

FloatLng 使用 OpenAI Chat Completions 风格接口：

```text
POST {Base URL}/chat/completions
Authorization: Bearer <API Key>
Content-Type: application/json
```

请求体格式：

```json
{
  "model": "gpt-4.1-mini",
  "temperature": 0.2,
  "messages": [
    {
      "role": "system",
      "content": "You are a professional translation engine..."
    },
    {
      "role": "user",
      "content": "Translate the text below into 简体中文..."
    }
  ]
}
```

如果你的服务商 Base URL 已经包含 `/chat/completions`，程序会直接使用该地址；否则会自动追加 `/chat/completions`。

因此除了 OpenAI，也可以配置兼容 OpenAI API 格式的模型服务，例如自建网关、OpenRouter、DeepSeek 兼容接口、硅基流动、通义千问兼容接口等。具体模型名和 Base URL 以服务商文档为准。

## 设置保存位置

设置会保存到系统应用配置目录下的 `settings.json`。保存内容包括：

- Base URL
- Model
- API Key
- 目标语言
- System Prompt
- Temperature

当前版本为了 MVP 简化，API Key 存在本地配置文件中；后续可以改为系统 Keychain/Secret Service/Credential Manager。

## 平台限制

置顶窗口依赖操作系统和窗口管理器行为。Windows、macOS 和 Ubuntu X11 的普通应用窗口通常不会覆盖 FloatLng，但以下场景仍可能覆盖或影响悬浮窗：

- 系统安全弹窗
- 锁屏界面
- 全屏独占游戏或视频
- 特定窗口管理器策略
- Wayland 下的安全限制

Ubuntu/Linux 当前优先支持 X11。Wayland 下置顶、全局快捷键、跨应用交互等能力限制更多，后续需要单独适配和测试。

## 常用命令

```bash
npm install
npm run build
npm run tauri:dev
npm run tauri:build
```

Rust 检查：

```bash
source "$HOME/.cargo/env"
cd src-tauri
cargo check
```

## 项目结构

```text
.
├── src/                    # React 前端
│   ├── App.tsx             # 主界面、设置、翻译交互
│   ├── main.tsx            # React 入口
│   └── styles.css          # 界面样式
├── src-tauri/              # Tauri/Rust 桌面壳
│   ├── src/lib.rs          # Tauri 命令、托盘、翻译请求
│   ├── src/main.rs         # Rust 入口
│   ├── tauri.conf.json     # Tauri 配置
│   ├── capabilities/       # Tauri 权限配置
│   └── icons/              # 应用图标
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## Roadmap

可能的后续功能：

- 开机自启动
- 全局快捷键显示/隐藏窗口
- 翻译历史
- 术语表
- 多服务商配置预设
- 系统安全存储 API Key
- OCR 截图翻译
- 划词翻译
- Wayland 兼容性增强
