/* 给 HTML 里的 js、css 引用打上内容指纹：
 *   <script src="js/projects.js"></script>
 * → <script src="js/projects.js?v=1a2b3c4d"></script>
 *
 * 覆盖范围：index.html、world/index.html，以及 world/wiki/*.html（wiki 的 assets/ 也一起打）。
 *
 * 为什么需要：CDN 给静态资源发了 max-age=31536000（一年），
 * 浏览器在新鲜期内不会回源校验，于是「HTML 换了、JS 还是旧的」，
 * 新结构配上旧脚本就会出现「点进去啥也没有」。带上内容指纹后，
 * 只要文件内容变了 URL 就变，缓存自然失效；内容没变则继续吃缓存。
 *
 * 顺带把页面里的 __VERSION__ 占位符换成 package.json 的版本号，
 * 版本号只有一处事实来源，不用在 HTML 里手写。
 *
 * 用法：node scripts/stamp-assets.mjs    （npm run build 会自动调用）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* 相对各自 HTML 的解析；引用形如 js/x.js、css/x.css、assets/x.css */
const REF = /(\b(?:src|href))="((?:js|css|assets)\/[^"?#]+)(?:\?v=[0-9a-f]+)?"/g;
const wikiDir = path.join(root, 'world', 'wiki');

function htmlFiles() {
    const list = ['index.html', path.join('world', 'index.html')];
    if (fs.existsSync(wikiDir)) {
        for (const name of fs.readdirSync(wikiDir)) {
            if (name.endsWith('.html')) list.push(path.join('world', 'wiki', name));
        }
    }
    return list;
}

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const VERSION = pkg.version || '0.0.0';

let total = 0;

for (const rel of htmlFiles()) {
    const htmlPath = path.join(root, rel);
    if (!fs.existsSync(htmlPath)) continue;

    const dir = path.dirname(htmlPath);
    let html = fs.readFileSync(htmlPath, 'utf8');
    let count = 0;

    html = html.replace(REF, (m, attr, file) => {
        const abs = path.join(dir, file);
        if (!fs.existsSync(abs)) {
            console.warn(`  skip (missing): ${rel} -> ${file}`);
            return m;
        }
        const hash = crypto.createHash('md5').update(fs.readFileSync(abs)).digest('hex').slice(0, 8);
        count++;
        return `${attr}="${file}?v=${hash}"`;
    });

    let versionHit = 0;
    html = html.replace(/__VERSION__/g, () => { versionHit++; return VERSION; });

    fs.writeFileSync(htmlPath, html, 'utf8');
    total += count;
    console.log(`${rel}: stamped ${count} refs` + (versionHit ? `, version v${VERSION}` : ''));
}

if (!total) console.log('nothing to stamp');
