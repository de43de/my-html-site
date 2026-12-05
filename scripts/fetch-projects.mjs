/* 拉 GitHub 仓库列表，生成 js/projects.generated.js
 *
 * 用法：
 *   node scripts/fetch-projects.mjs            # 默认用户 de43de
 *   node scripts/fetch-projects.mjs someuser
 *   npm run projects
 *
 * 可选环境变量：
 *   GITHUB_TOKEN  有 token 时速率上限 5000/h，没有则是匿名 60/h
 *   GITHUB_USER   默认用户名
 */
import fs from 'node:fs';
import path from 'node:path';

const USER = process.argv[2] || process.env.GITHUB_USER || 'de43de';
const TOKEN = process.env.GITHUB_TOKEN || '';
const OUT = path.join(process.cwd(), 'js', 'projects.generated.js');

/* GitHub 上没写简介、或想写得比仓库简介更贴站内口吻的，在这里覆盖 */
const DESC_OVERRIDES = {
    'my-html-site': '你正在看的这一页：无框架无构建的静态主页，带 8 个小游戏、一个工具箱和一颗 43 彩蛋。',
    'atlas-workshop': 'Atlas Studio · 仿 Photoshop 工作区的多图层世界地图编辑器：图层树、画笔、导出，纯原生 JS + Canvas。',
    'gal-story-bridge': '把聊天记录变成 LetsGal Studio 的剧情树，只产结构不碰素材；DSH 插件 + CLI 两种用法。'
};

const url = `https://api.github.com/users/${USER}/repos?per_page=100&sort=pushed&type=owner`;
const headers = {
    'User-Agent': 'my-html-site-build',
    Accept: 'application/vnd.github+json'
};
if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;

const res = await fetch(url, { headers });
if (!res.ok) {
    console.error(`GitHub API ${res.status}: ${await res.text()}`);
    process.exit(1);
}

const repos = await res.json();
const projects = repos
    .filter(r => !r.fork)
    .map(r => ({
        name: r.name,
        desc: DESC_OVERRIDES[r.name] || r.description || '',
        lang: r.language || '',
        stars: r.stargazers_count || 0,
        updated: (r.pushed_at || r.updated_at || '').slice(0, 10),
        repo: r.html_url,
        demo: r.homepage && /^https?:\/\//i.test(r.homepage) ? r.homepage : ''
    }));

const banner =
    '/* 自动生成，不要手改：改内容请跑 `npm run projects`\n' +
    `   数据来源 https://api.github.com/users/${USER}/repos\n` +
    `   生成于 ${new Date().toISOString()} */\n`;

fs.writeFileSync(OUT, banner + `window.GITHUB_PROJECTS = ${JSON.stringify(projects, null, 4)};\n`, 'utf8');
console.log(`wrote ${OUT} — ${projects.length} repos`);
