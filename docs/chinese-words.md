# The Chinese word list

Kinemate says the same thing with the same word everywhere. This list is fixed before anything is translated into
simplified Chinese (`packages/words/src/zh-CN.json`). To change a word, change it here and in every text that has it.

## How the texts are written

- As a Chinese engineer would write them, never word for word. Short, calm and plain, as the English is.
- The reader is 你, never 您. Leave it out where the sentence is clear without it. Never 请 in every line: only where someone must wait or ask another person, and in 请重试 (Try again), which is curt without it.
- Chinese marks: ，。：；？！（）“”. A button, a title and a label have no full stop. "…" stays "…" on what opens a window, and on what is going on.
- One space between Chinese and Latin letters or numbers: `导入 STEP 文件`, `{{count}} 个零件`. None beside a Chinese mark. A blank that holds a name counts as Latin letters. A blank that always holds a Chinese word of Kinemate's, such as a colour or a page, takes none: `关于{{setting}}`.
- A measured time keeps its unit, `0.5 s`. A length of time in words is 秒, 分钟, 小时. From one value to another is `0 → 1.2 s`.
- A name in quotes stays in quotes: “{{name}}”.
- A count has one form, `_other`, with its measure word: `{{count}} 个零件`.
- Never changed: Kinemate, Kinora (`{{agent}}`), STEP, HTML, CAD, 3D (never 三维), AI, API, MCP, token, the names of AI programs and companies, file names and paths, mm, mm/s, °, key names, part names, v001, rev01.

## The place and the work

| English | Chinese | Note |
|---|---|---|
| Workspace (the first page, with all workspaces) | 工作区 | Never 主页. The home folder of a person on their computer is named as the system names it |
| workspace | 工作区 | |
| module | 模块 | |
| machine | 设备 | Never 机器 |
| part, parts | 零件 | |
| assembly, group (of parts) | 装配体、组 | One inside the machine is 子装配体 |
| fastener | 紧固件 | |
| copy (of a part) | 相同件 | Two parts of one shape. A copy of a file, or of a carried item, is 副本 |
| STEP file | STEP 文件 | |
| revision (rev01) | 修订版 | Only where the English says revision |
| version (v001) | 版本 | |
| save a version, restore a version | 保存版本、恢复版本 | |
| restore point | 保存点 | What a version is |
| reset (settings) | 还原 | Never 恢复: that is for a version. A plan limit resets with 重置 |
| pin (a workspace, a module), pin (a tab) | 置顶、固定 | |
| note | 备注 | |
| history | 历史记录 | |
| build, Start building, Stop building | 编辑、开始编辑、停止编辑 | One person at a time may change a module. Not 搭建: nobody builds the real machine here |
| builder | 编辑者 | |
| take over | 接管 | |
| processing (a STEP file) | 处理 | |
| teammate | 同事 | |
| sample machine | 示例设备 | |
| edition (of a machine in the Library) | 版次 | Never 版本: that is a saved version |
| type (of a machine, RA-800) | 型号 | |
| material handling (a tag in the Library) | 物料搬运 | |

## The pages

| English | Chinese | Note |
|---|---|---|
| Overview | 概览 | |
| Model (the page) | 模型 | |
| Look (the page, the look of the machine) | 外观 | Never the app |
| Motion | 运动 | |
| Versions | 版本 | |
| Library | 资源库 | |
| Settings | 设置 | |
| Appearance (how the app looks) | 界面 | Never 外观 |
| Search | 搜索 | |
| Share | 分享 | |
| Usage | 用量 | |
| Voice | 语音 | |
| panel, side panel, sidebar | 面板、侧面板、侧边栏 | |
| Transparency (the app's cards) | 透明效果 | |
| transparent, Transparency (a part) | 半透明 | |
| hide, show | 隐藏、显示 | To mark parts in 3D is 突出显示 |
| Display (the card) | 显示设置 | Never 显示 alone: that is Show |
| Set up AI | 接入 AI | Never 设置 AI: that is the page AI 设置 |
| Connect AI | 连接 AI | The button and the list over a machine |
| collapse, expand (a panel, a row) | 收起、展开 | |
| stage, 3D view | 3D 视图 | |
| Fit to screen | 适合屏幕 | |
| view (a saved view, a view of the machine) | 视图 | To view a version is 查看 |
| background, lighting, material, quality | 背景、光照、材质、画质 | Quality of a voice model is 质量 |
| visual style: shaded, outline, realistic, ray traced | 视觉样式：着色、轮廓、真实、光线追踪 | |
| resolution (of a video) | 分辨率 | Never 画质: that is Quality on the Look page |
| placement, section | 摆放、剖切 | |

## Motion

| English | Chinese | Note |
|---|---|---|
| Set up motion | 设置运动 | |
| Add motion | 添加运动 | |
| New motion | 新建运动 | |
| step | 步骤 | |
| cycle | 循环 | The work a machine repeats |
| loop of a tour or a video | 轮、轮次 | One time the cycle plays. Never 循环: that is which cycle |
| cycle time | 循环时间 | Not 节拍: the time between two products can differ from it |
| timeline | 时间轴 | |
| playhead | 播放头 | |
| moving group | 运动组 | |
| slide (a moving group) | 滑动 | As a kind: 滑动组 |
| turn (a moving group) | 转动 | As a kind: 转动组 |
| travel, max stroke | 行程、最大行程 | Max stroke is the furthest it can go; a step has its own 行程 |
| speed, motion profile | 速度、速度曲线 | |
| extend, retract | 伸出、缩回 | |
| belt, conveyor | 输送带、输送机 | |
| pulley, roller | 带轮、滚筒 | |
| station | 工位 | |
| sensor | 传感器 | |
| gripper, lift, stopper, cylinder | 夹爪、升降机、挡停器、气缸 | |
| carried item | 物料 | A carton, a pallet. Never 物体 |
| carries, lifts, pushes | 带动、托起、推送 | What a moving group does with a carried item |
| contact at, passes to | 接触位置、转移到 | |
| the ground, away (where a carried item goes) | 地面、设备外 | |
| carton, pallet | 纸箱、托盘 | |
| pin, pinned | 铰接 | Two parts that turn about one point |
| drawn at | 建模位置 | Where the STEP file has a moving part |
| wait | 等待 | |
| play, pause | 播放、暂停 | |

## Kinora

| English | Chinese | Note |
|---|---|---|
| Detect motion, detected motion | 识别运动部件、运动部件 | |
| proposal | 方案 | |
| draft | 草稿 | |
| suggest, suggestion | 建议 | |
| accept, Accept all | 采纳、全部采纳 | |
| approve, approved | 批准、已批准 | |
| undo, redo | 撤销、重做 | |
| rewind (to a message) | 回退 | Never 恢复: that is for a version |
| Allow, Deny | 允许、拒绝 | |
| Recommended | 推荐 | |
| skill | 技能 | |
| chat | 对话 | |
| run (of Kinora) | 运行 | |
| model (the AI model) | AI 模型 | Always with AI, so it is never the Model page |
| effort | 思考强度 | |
| AI provider | AI 服务商 | |
| plan, plan limit | 套餐、套餐额度 | |
| pay as you go, spending limit | 按量付费、费用上限 | |
| web search | 联网搜索 | |
| sign in, sign out | 登录、退出登录 | |
| API key, keychain | API 密钥、系统钥匙串 | |
| Settings › AI | 设置 › AI 设置 | As the page is called |

## Design

| English | Chinese | Note |
|---|---|---|
| Design (the page, a design) | 设计 | |
| concept, layout, details (the steps) | 概念、布局、细节 | An idea is a 概念 too |
| plan (of a machine) | 计划 | Never 方案: that is a proposal of a motion |
| build (parts) | 生成 | Never 编辑: that is who may change a module |
| drawing | 图纸 | |
| exploded view | 爆炸视图 | |
| replay | 回放 | |
| made, bought (a part), product | 加工件、外购件、产品 | |
| supplier | 供应商 | |
| check, tolerance, requirement | 检查、公差、要求 | |
| dowel pin | 定位销 | |
| weld | 焊缝 | |
| profile (aluminium) | 型材 | |

## The tour and the shared file

| English | Chinese | Note |
|---|---|---|
| Showcase tour, tour | 展示导览、导览 | Also what its shots show together, never 影片. A recorded file is 视频 |
| main tour, Set as main | 默认导览、设为默认 | The one that plays where nobody picked one. Never 主导览 |
| shot | 镜头 | |
| whole tour, this shot | 整个导览、这个镜头 | Where a part is hidden |
| description (of a shot) | 说明 | The words under its title |
| camera | 相机 | Never 镜头 |
| Hold, Push in, Pull back, Orbit, Slide, Crane up, Follow, Walk | 固定、推近、拉远、环绕、平移、升高、跟随、漫游 | |
| transition (into a shot) | 转场 | |
| Glide, Cut, Fade | 平滑过渡、硬切、淡入淡出 | |
| camera row (on the timeline) | 相机轨道 | |
| start view, first view | 初始视图 | |
| caption | 字幕 | |
| video, frame, frames per second | 视频、帧、帧/秒 | The picture itself is 画面, to frame it is 取景 |
| watermark | 水印 | |
| record | 录制 | |
