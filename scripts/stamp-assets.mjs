/* 给 index.html / world/index.html 里的 js、css 引用打上内容指纹：
 *   <script src="js/projects.js"></script>
 * → <script src="js/projects.js?v=1a2b3c4d"></script>
 *
 * 为什么需要：CDN 给静态资源发了 max-age=31536000（一年），
 * 浏览器在新鲜期内不会回源校验，于是「HTML 换了、JS 还是旧的」，
 * 新结构配上旧脚本就会出现「点进去啥也没有」。带上内容指纹后，
 * 只要文件内容变了 URL 就变，缓存自然失效；内容没变则继续吃缓存。
 *
 * 用法：node scripts/stamp-assets.mjs    （npm run build 会自动调用）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML_FILES = ['index.html', path.join('world', 'index.html')];
const REF = /(\b(?:src|href))="((?:js|css)\/[^"?#]+)(?:\?v=[0-9a-f]+)?"/g;

let total = 0;

for (const rel of HTML_FILES) {
    const htmlPath = path.join(root, rel);
    if (!fs.existsSync(htmlPath)) continue;

    let html = fs.readFileSync(htmlPath, 'utf8');
    let count = 0;

    html = html.replace(REF, (m, attr, file) => {
        const abs = path.join(root, file);
        if (!fs.existsSync(abs)) {
            console.warn(`  skip (missing): ${file}`);
            return m;
        }
        const hash = crypto.createHash('md5').update(fs.readFileSync(abs)).digest('hex').slice(0, 8);
        count++;
        return `${attr}="${file}?v=${hash}"`;
    });

    fs.writeFileSync(htmlPath, html, 'utf8');
    total += count;
    console.log(`${rel}: stamped ${count} refs`);
}

if (!total) console.log('nothing to stamp');
