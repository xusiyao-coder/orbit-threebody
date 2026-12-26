# Orbit 三体协作台

本地多模型科研与开发工作台，把复杂任务拆为规划、执行、监督验收和可选返修。利用用户自行安装并登录的 Codex CLI 与 Antigravity CLI，各角色可独立选择模型与推理档位。适用于代码修改、实验脚本整理、研究资料汇总以及多模型交叉审查。

## 主要功能
- 自动协作：规划者拆分任务，执行者操作指定工作目录，监督者根据证据给出 PASS/REVISE，最多两轮返修。
- 手动交接：Codex 步骤自动运行，部分 Antigravity 步骤可复制提示词、粘贴结构化结果。
- 演示模式：模拟进程、日志和文件变更，不调用模型。
- 模型目录查询、角色轮换、附件复制、实时日志、进程、修改记录、暂停/终止及历史。

## 快速开始
需要 Node.js 20+，不需要 npm install。真实任务需安装并登录 [Codex CLI](https://developers.openai.com/codex/cli/) 和 [Antigravity CLI](https://antigravity.google/docs/cli/getting-started/)。
\`\`\`bash
node server.mjs
\`\`\`
浏览器打开 http://127.0.0.1:4717；演示可访问 http://127.0.0.1:4717/#demo。点击设置刷新模型目录 → 新建任务 → 输入目标与验收要求 → 选择工作目录、模型与角色 → 开始协作 → 审阅输出和日志。

macOS 14+ 可双击启动 Orbit.command 或安装 Command Line Tools 后运行 \`zsh macOS/build.zsh\`，产物位于 dist/三体协作.app。本地签名、未公证；应用依赖原仓库和本机 CLI，移动后重建。当前桌面构建仅 macOS，Windows 源码未验证。

配置环境变量：ORBIT_AGY、ORBIT_CODEX 指定 CLI 路径，ORBIT_PORT 改端口，ORBIT_DATA 改本地数据目录，ORBIT_WORKSPACE 指定默认工作区。桌面启动器使用默认端口 4717。

## 测试与注意事项
\`node --test test.mjs attachments.test.mjs\` 为离线测试。自动任务调用已登录模型、消耗额度且可能修改工作目录；不要把密钥或未获授权信息交给模型，重要文件先备份。服务只监听本机回环地址，不要暴露到公网。日志/历史可能含个人内容，.orbit/ 不提交。长报告会被截取，返修上限后的 100% 不一定意味着通过，重启中断的任务需先检查修改。CLI/模型可用性因账号版本而异。不是官方合作项目。详见 [完整使用说明](使用说明.md)。
