# wiki · 说明

这是 `world/src/` 资料库的**自动生成**网页版。源稿是 `world/src/` 下的 Markdown，这里的 HTML 与 `assets/` 全是产物。

## 打开

双击 `index.html`。纯本地静态页，无需服务器、无需联网。

- 左侧：站点导航 + 全文搜索（`/` 聚焦，支持空格分词，`?q=关键词` 可深链）
- 右侧：本页条目目录，滚动自动高亮
- 正文中带下划线的词是交叉链接，`§` 可复制单条链接

## 重建

改完 `world/src/` 里的 Markdown 后（**不要直接改这里的 HTML**）：

```bash
python world/wiki/_build.py
```

路径全部相对脚本自身（源稿 `../src`，产物写在本目录），也可用环境变量 `WORLD_SRC` / `WORLD_OUT` 覆盖。
脚本末尾会做链接自检，正常输出 `broken links: 0`；`npm run build` 会顺带给 `assets/` 打缓存指纹。

## 链接规则

1. **显式链接**：Markdown 里的 `[文字](../北漠/北漠-社会形态.md)` 会按文件名映射到对应页面。
2. **自动链接**：脚本内 `TERMS` 表把「学士府」「盟主」「元灵教」等术语映射到「页面 + 小节」，每页每个术语只挂首次出现。

新增术语：在 `_build.py` 的 `TERMS` 里加 `"术语": ("页面.html", "小节标题")`，标题填 `None` 表示链到页面本身。小节标题要写成文档里的原文（例如 `"4.2 学士府结构"`），脚本会按同一套规则生成锚点。

## 结构映射

| 页面 | 源文件 |
| --- | --- |
| index.html | src/README.md |
| changlu.html | src/长陆帝国/长陆帝国-设定总结.md |
| beimo.html | src/北漠/北漠-社会形态.md |
| religion.html | src/宗教体系/宗教体系-总纲.md |
| yuanling / taiyi / yuheng / heguang | src/宗教体系/四派分文档 |
| entries.html | 汇总，生成 |
