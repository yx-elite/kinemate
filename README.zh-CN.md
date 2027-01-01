<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-zh-dark.png">
    <img alt="Kinemate：STEP 文件，动起来。应用中显示一个码垛单元，机器人正在搬运纸箱，左侧为浅色模式，右侧为深色模式" src="docs/images/hero-zh-light.png" width="100%">
  </picture>
</p>

<p align="center">
  Kinemate 是一款桌面应用，让设备的 3D 图纸动起来。<br>
  AI 助手完成草稿，工程师做最后决定。
</p>

<p align="center">
  <a href="https://github.com/yx-elite/kinemate/releases/download/v0.1.1/Kinemate-0.1.1-mac-arm64.dmg"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/download-mac-zh-dark.svg"><img alt="下载 macOS 版" src="docs/images/download-mac-zh-light.svg" width="184" height="56"></picture></a>
  &nbsp;
  <a href="https://github.com/yx-elite/kinemate/releases/download/v0.1.1/Kinemate-0.1.1-win-x64.exe"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/download-windows-zh-dark.svg"><img alt="下载 Windows 版" src="docs/images/download-windows-zh-light.svg" width="184" height="56"></picture></a>
</p>

<p align="center">
  <a href="https://github.com/yx-elite/kinemate/releases"><img alt="最新版本" src="https://img.shields.io/github/v/release/yx-elite/kinemate?label=%E7%89%88%E6%9C%AC&labelColor=0B0B0C&color=C6F432"></a>
  <img alt="状态：Beta" src="https://img.shields.io/badge/%E7%8A%B6%E6%80%81-Beta-C6F432?labelColor=0B0B0C">
  <a href="https://github.com/yx-elite/kinemate/actions/workflows/ci.yml"><img alt="测试" src="https://img.shields.io/github/actions/workflow/status/yx-elite/kinemate/ci.yml?branch=main&label=%E6%B5%8B%E8%AF%95&labelColor=0B0B0C"></a>
  <a href="LICENSE"><img alt="许可证：Apache 2.0" src="https://img.shields.io/badge/%E8%AE%B8%E5%8F%AF%E8%AF%81-Apache_2.0-C6F432?labelColor=0B0B0C"></a>
  <img alt="应用免费，无需账号" src="https://img.shields.io/badge/%E5%BA%94%E7%94%A8-%E5%85%8D%E8%B4%B9%EF%BC%8C%E6%97%A0%E9%9C%80%E8%B4%A6%E5%8F%B7-2EA043?labelColor=0B0B0C">
</p>

<p align="center">
  <a href="README.md">English</a> · <b>简体中文</b>
  &nbsp;|&nbsp;
  <a href="#使用方式">使用方式</a> ·
  <a href="https://github.com/yx-elite/kinemate-library">资源库</a> ·
  <a href="#ai-程序">AI 程序</a> ·
  <a href="#文档和贡献">文档</a>
</p>

## 使用方式

1. **导入。** 从任意设计软件将设备保存为 STEP 文件，然后在 Kinemate 中打开。
2. **获取草稿。** 让 AI 助手 Kinora 找出运动部件。它会给出输送带、运动组、每个运动组的行程，以及第一个循环。
3. **批准。** 逐步检查。草稿有误时，修改时间、行程或速度。
4. **播放。** 整个循环在 3D 中运行。可以放慢，也可以逐步查看。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/kinora-draft-dark.png">
    <img alt="对话列出 Kinora 在码垛单元中找到的 73 个运动组及其行程" src="docs/images/kinora-draft-light.png" width="404">
  </picture>
  &nbsp;&nbsp;
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/images/palletizing-still-dark.webp">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/palletizing-still-light.webp">
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/palletizing-loop-dark.webp">
    <img alt="机器人从输送机上取下纸箱，转动，放到托盘上，下方的时间轴同时前进" src="docs/images/palletizing-loop-light.webp" width="404">
  </picture>
  <br><sub>Kinora 的草稿：点击一个运动组，相应零件会高亮显示。右侧为循环在 3D 中运行。</sub>
</p>

## 主要功能

- **运动时间轴：** 显示每个步骤，以及步骤之间的等待关系。
- **3D 视图旁的 Kinora：** 可以输入文字，也可以说话，并可回退到任意一条消息。
- **一台设备支持多个循环**，例如正常、剔除和清洁。
- **展示导览和分享：** 保存为视频，或保存为可离线播放的 HTML 文件。
- **设计更改：** 导入较新的 STEP 文件，在 3D 中比较两个文件，并保留已有的运动。
- **版本、外观和资源库：** 资源库中有可以直接打开的示例设备。
- **通过共享文件夹协作，** 无需服务器。

## 首次启动

- **macOS**（Apple 芯片）：打开文件，将 Kinemate 拖入“应用程序”。
- **Windows**（x64）：应用尚未签名，因此最多会询问两次。Edge 提示该文件不常下载：点击 **…**，选择**保留**，再点击“删除”旁的箭头，选择**仍然保留**。Windows 可能会显示“Windows 已保护你的电脑”：点击**更多信息**，然后点击**仍要运行**。

Kinemate 会自动更新。各版本的更改见[发布页面](https://github.com/yx-elite/kinemate/releases)。

## AI 程序

Kinora 使用你已有的 AI。Kinemate 无需账号，也不会产生额外费用。

| AI 程序 | 连接方式 |
| --- | --- |
| <img alt="" src="docs/images/ai/claude-code.svg" width="18" height="18">&nbsp;&nbsp;<b>Claude&nbsp;Code</b> | Claude 套餐或 Anthropic API 密钥（**推荐**） |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/ai/codex-dark.svg"><img alt="" src="docs/images/ai/codex-light.svg" width="18" height="18"></picture>&nbsp;&nbsp;<b>Codex</b> | ChatGPT 套餐或 OpenAI API 密钥 |
| <img alt="" src="docs/images/ai/antigravity.svg" width="18" height="18">&nbsp;&nbsp;<b>Antigravity</b> | Google 登录或 Gemini API 密钥 |
| <img alt="" src="docs/images/ai/gemini-cli.svg" width="18" height="18">&nbsp;&nbsp;<b>Gemini&nbsp;CLI</b> | Google 登录或 Gemini API 密钥 |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/ai/opencode-dark.svg"><img alt="" src="docs/images/ai/opencode-light.svg" width="18" height="18"></picture>&nbsp;&nbsp;<b>OpenCode</b> | 你在其中设置的任意模型服务 |
| <b>自定义服务</b> | **即将推出：** 使用自己的密钥连接任意兼容 OpenAI 的服务 |

API 密钥保存在电脑的钥匙串中。详见 [AI providers](docs/ai-provider.md)（英文）。

## 后续计划

以下功能已在计划中，尚未实现：分享链接、供你自己的 AI 智能体使用的本地 MCP 服务器、等待传感器信号的步骤、根据描述生成 3D 设备、物理仿真和 PLC 导出。

## 文档和贡献

- **使用 Kinemate（英文）：** [运动](docs/motion.md) · [Kinora](docs/kinora-in-the-loop.md) · [语音](docs/voice.md) · [分享](docs/share.md) · [示例](docs/samples.md) · [全部文档](docs)
- **从源代码运行或参与开发：** 请从 [Contributing](.github/CONTRIBUTING.md)（英文）开始。

## 许可证

Copyright 2026 Yi Xian and Kinemate contributors.

Kinemate 采用 [Apache License 2.0](LICENSE) 许可证。第三方声明见 [NOTICE](NOTICE)。
