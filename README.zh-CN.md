<p align="center">
  <img src="docs/logo.png" width="96" alt="RedBridge logo" />
</p>

<h1 align="center">RedBridge</h1>

<p align="center">
  <b>让外国朋友用自己的语言看懂小红书（RedNote）。</b><br/>
  一个开源的 Chrome / Edge 浏览器插件：提供多语言分步注册指引、AI 生成中文关键词搜索小红书，并将热门笔记与评论翻译、总结为带引用的回答。
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#工作原理">工作原理</a> ·
  <a href="docs/ARCHITECTURE.md">架构文档</a> ·
  <a href="CONTRIBUTING.md">参与贡献</a>
</p>

---

## 为什么做 RedBridge

小红书（RedNote）上有数亿中国用户分享的旅游攻略、美食探店、购物测评与生活经验。越来越多海外用户注册了小红书，但很快会遇到语言障碍：**界面是中文、英文搜索几乎搜不到优质笔记、热门笔记里充满中文网络用语和评论区干货。**

RedBridge 专门解决这几个问题：

| 痛点 | RedBridge 的方案 |
| --- | --- |
| “满屏中文按钮，不知道怎么注册” | 7 种语言的**分步注册指南**（含海外手机号注册与网页版扫码登录）+ 常见按钮中英文对照词典（同意、手机号登录、获取验证码等）。 |
| “不会用中文搜关键词” | 用**任意语言**提问 → AI 自动生成地道中文搜索词（如 *“best soup dumplings in Shanghai”* → `上海 小笼包 推荐`、`上海 小笼包 避雷`）。 |
| “点进笔记看不懂正文和评论” | 每篇笔记右下角悬浮**一键翻译**按钮：翻译标题、正文、热评并提炼要点，附带解释中文热词（如 绝绝子、避雷、yyds）。 |
| “翻几十篇帖子太累了” | **带引用的 AI 回答**：自动在用户自己的标签页阅读高赞笔记，用用户母语输出精炼总结，附 `[1][2]` 原帖链接，并提示疑似广告/推广内容。 |

## 核心功能

- 💬 **多语言提问（Ask）**：任意语言提问，支持 18 种语言输出带引用的回答。
- ⚡ **原生接入 OpenAI / Google Gemini / xAI Grok**：顶部实时显示当前干活的 AI 引擎，设置页一键切换 **OpenAI**（`gpt-4.1-mini`）、**Google Gemini 原生接口**（`gemini-2.5-flash`）与 **xAI Grok**（`grok-3-mini`），分别独立记忆 API Key，同时兼容 DeepSeek、OpenRouter、本地 Ollama 等。
- 📢 **营销号 / 软广 / 引流帖自动标记**：规则引擎 + AI 语义双重识别商业合作、私信/扣1/加微引流、定制游/商家机构号与带货话术；在小红书网页卡片、翻译浮层与回答来源中直接打标，并支持一键过滤营销号，深读阶段自动优先阅读真实个人笔记。
- 📱 **手机移动端深度优化**：兼容 Kiwi / Lemur / Edge Mobile / Mises 等支持扩展的手机浏览器（无 `sidePanel` 时自动回退为全屏移动页并智能关联后台 `xiaohongshu.com` / `m.xiaohongshu.com` 标签页），底部抽屉式翻译面板、防自动缩放输入框、44px 触控热区，并支持直接粘贴小红书 App 分享口令（`xiaohongshu.com` / `xhslink.com`）一键打开翻译。
- 🌐 **当前页翻译 & 问答（This page）**：笔记页悬浮翻译按钮 + 侧边栏翻译笔记与搜索结果标题，并支持追问。
- 🧭 **交互式注册指南（Sign-up guide）**：7 种界面语言（English、日本語、한국어、Español、Français、Deutsch、简体中文）+ 常用中文按钮词典。
- 🔒 **隐私优先 & 克制设计**：无后端服务器、无埋点统计，API Key 仅保存在本机 `chrome.storage.local`（详见 [PRIVACY.md](PRIVACY.md)）；只读取用户自己已登录的标签页，模拟人工停顿。

## 快速开始

> 支持 Chrome / Edge / Brave 等 Chromium 116+ 浏览器，零依赖、无需打包编译。

1. 下载本仓库（`git clone` 或点击 *Code → Download ZIP* 解压）。
2. 打开 `chrome://extensions`（或 `edge://extensions`），开启右上角 **开发者模式（Developer mode）**。
3. 点击 **加载已解压的扩展程序（Load unpacked）**，选择本仓库根目录（包含 `manifest.json` 的文件夹）。
4. 首次安装会自动打开 **注册指南**：按指引注册小红书账号，并在 [xiaohongshu.com](https://www.xiaohongshu.com) 用 App 扫码登录网页版。
5. 点击浏览器工具栏上的 RedBridge 图标打开侧边栏 → 进入 **Settings（设置）** → 填写 API Key（默认 OpenAI，也可切换 DeepSeek / OpenRouter / 本地 Ollama）→ **测试连接** → **保存**。
6. 切换到 **Ask（提问）**，试试提问：*"What do locals say about the Great Wall at Mutianyu vs Badaling?"*

## 工作原理

1. 用户在侧边栏用母语提问。
2. 插件调用用户配置的 LLM，将问题转为 2–4 个地道的小红书中文搜索词。
3. 插件在用户自己的浏览器中打开一个后台标签页，依次访问搜索页并提取可见结果卡片（带随机停顿）。
4. 按点赞数挑选前 N 篇笔记（默认 3 篇，可在设置中调为 0–8 篇）读取正文与热评。
5. 将内容作为不可信数据放入 `<source>` 标签交给 LLM，生成用户母语的总结与 `[1][2]` 原帖引用。

更多实现细节见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 本地开发与测试

```bash
npm test          # 运行单元测试（Node 20+，零外部依赖）
npm run check     # 校验 manifest、模块导入与多语言 key 一致性
npm run package   # 打包 dist/redbridge.zip
python3 -m http.server 8000   # 打开 http://localhost:8000/dev/preview.html 预览侧边栏 UI
```

如果小红书页面结构更新导致提取失效，通常只需修改 [`src/content/selectors.js`](src/content/selectors.js)，欢迎提交 PR！

## 免责声明与开源协议

RedBridge 是一款面向个人用户的开源阅读辅助工具，与小红书（Xiaohongshu / RedNote）无任何隶属、背书或合作关系。请遵守目标平台的使用条款与社区规范，尊重原作者版权。

本项目采用 [MIT](LICENSE) 协议开源。
