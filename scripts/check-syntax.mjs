/* 文案级自检：改完 js / css / html 先跑一遍，别等上线才发现整页白掉。
 *
 * 用法：
 *   npm run check
 *   node scripts/check-syntax.mjs
 *
 * 检查项：
 *   1. 每个 js 文件能否被 JS 引擎解析（语法错会给出文件:行:列）
 *   2. html 里成对标签、注释是否配平
 *   3. css 花括号是否配平
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failed = 0;

function fail(msg) { failed++; console.log('  ✗ ' + msg); }
function ok(msg) { console.log('  ✓ ' + msg); }

/* ---------- 1. JS 语法 ---------- */
function walkJs(dir, list = []) {
    for (const name of fs.readdirSync(dir)) {
        const abs = path.join(dir, name);
        const st = fs.statSync(abs);
        if (st.isDirectory()) {
            if (name === 'vendor' || name === 'node_modules') continue;
            walkJs(abs, list);
        } else if (name.endsWith('.js')) {
            list.push(abs);
        }
    }
    return list;
}

console.log('JS 语法');
for (const file of walkJs(path.join(root, 'js'))) {
    const rel = path.relative(root, file);
    const src = fs.readFileSync(file, 'utf8');
    try {
        new vm.Script(src, { filename: rel });
        ok(rel);
    } catch (e) {
        const line = e.stack.split('\n')[0];
        fail(`${rel} → ${e.message}`);
        if (line) console.log('      ' + line.trim());
    }
}

/* ---------- 2. HTML 配平 ---------- */
console.log('HTML 结构');
const PAIRED = ['div', 'section', 'main', 'aside', 'header', 'footer', 'article', 'nav', 'p', 'h1', 'h2', 'h3', 'span', 'button', 'a', 'style', 'script', 'noscript'];

for (const rel of ['index.html', path.join('world', 'index.html')]) {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) continue;
    const html = fs.readFileSync(abs, 'utf8');

    const comments = (html.match(/<!--/g) || []).length;
    const commentEnds = (html.match(/-->/g) || []).length;
    if (comments !== commentEnds) fail(`${rel} 注释未配平：<!-- ${comments} 个，--> ${commentEnds} 个`);
    else ok(`${rel} 注释配平 (${comments})`);

    /* 去掉注释与脚本内容，避免把 js 里的字符串算进标签统计 */
    const cleaned = html
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/(<script\b[^>]*>)[\s\S]*?(<\/script>)/gi, '$1$2')
        .replace(/(<style\b[^>]*>)[\s\S]*?(<\/style>)/gi, '$1$2');

    let bad = 0;
    for (const tag of PAIRED) {
        const open = (cleaned.match(new RegExp('<' + tag + '(?=[\\s>])', 'gi')) || []).length;
        const close = (cleaned.match(new RegExp('</' + tag + '>', 'gi')) || []).length;
        if (open !== close) { fail(`${rel} <${tag}> 开 ${open} / 闭 ${close}`); bad++; }
    }
    if (!bad) ok(`${rel} 标签配平`);
}

/* ---------- 3. CSS 花括号 ---------- */
console.log('CSS 结构');
const cssAbs = path.join(root, 'css', 'style.css');
if (fs.existsSync(cssAbs)) {
    const css = fs.readFileSync(cssAbs, 'utf8');
    const open = (css.match(/\{/g) || []).length;
    const close = (css.match(/\}/g) || []).length;
    if (open !== close) fail(`css/style.css 花括号 { ${open} / } ${close}`);
    else ok(`css/style.css 花括号配平 (${open})`);
}

console.log(failed ? `\n${failed} 处需要修` : '\n全部通过');
process.exit(failed ? 1 : 0);
