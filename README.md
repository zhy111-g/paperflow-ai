# PaperFlow AI 文献工作台

一个可直接部署的纯前端 PDF 文献速读工具。它在浏览器中批量读取论文，调用用户选择的云端模型 API，生成结构化解读、通俗摘要和可直接使用的口播稿。

## 主要功能

- 批量上传 PDF，在浏览器中自动提取文字
- 提取期刊、原文标题、作者、年份、关键词和 DOI，并自动生成规范的中文标题译名
- 生成约 200 字摘要
- 分项整理研究背景、研究内容、研究方法、数据样本、实验结果与分析
- 汇总上述字段生成完整的综合总结
- 生成符合短视频风格的中文口播文案：开头吸引注意力、表达轻松幽默、结尾引导互动
- 已完成的论文可单独按该风格重新生成口播稿，无需重新解析 PDF
- 保存文献、处理进度和分析结果，刷新页面不会丢失
- 支持单篇重新分析、失败重试、复制摘要和复制口播稿

## 支持的 API

- OpenRouter：DeepSeek R1 0528 免费入口、Free Models Router
- DeepSeek 官方：V4 Flash、V4 Pro
- 硅基流动：DeepSeek R1、R1 Pro、V4 Flash
- 自定义 OpenAI Chat Completions 兼容接口

API Key 只写入当前浏览器的 `sessionStorage`，不会放入项目源码或论文分析记录。PDF 在浏览器内解析，提取的文字会直接发送给用户所选的 API 服务商。OpenRouter 最适合纯静态网页；其他服务商如果限制浏览器跨域请求，需要改用支持浏览器直连的服务或自行配置兼容代理。

## 本地运行

要求 Node.js 22 或更高版本。

```bash
npm ci
npm run dev
```

## 发布到 GitHub Pages

项目已包含 `.github/workflows/pages.yml`。将源码推送到 GitHub 后：

1. 打开仓库的 **Settings → Pages**。
2. 在 **Build and deployment → Source** 选择 **GitHub Actions**。
3. 推送到 `main` 分支，或在 Actions 页面手动运行 `Deploy GitHub Pages`。

工作流会执行 `npm run build:github-pages`，然后发布 `dist-pages`。由于 GitHub Pages 仅提供静态托管，建议在 Pages 版本中使用支持浏览器直连的 OpenRouter。

## 其他命令

- `npm run build`：构建 Cloudflare/Sites 版本
- `npm run build:github-pages`：构建纯静态 GitHub Pages 版本
- `npm run lint`：代码检查

## 使用提醒

- 免费模型存在速率、每日额度和临时可用性限制。
- 当前不包含 OCR，扫描版 PDF 需先转换为带文字层的 PDF。
- AI 生成结果仅用于研究辅助，重要结论应回到论文原文核验。
