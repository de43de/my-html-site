# -*- coding: utf-8 -*-
"""把 world/src 下的资料库 Markdown 编译成 world/wiki 静态站点。

路径全部相对本文件：源稿在 ../src，产物在本文件所在目录。
也可以用环境变量覆盖：WORLD_SRC / WORLD_OUT。
"""
import os, re, sys, json, html

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get("WORLD_SRC") or os.path.join(os.path.dirname(HERE), "src")
OUT = os.environ.get("WORLD_OUT") or HERE
ASSETS = os.path.join(OUT, "assets")
PAGES = [
    dict(src="README.md", out="index.html", label="总览", group="卷首", short="资料库", toc3=False),
    dict(src="长陆帝国-设定总结.md", file="长陆帝国/长陆帝国-设定总结.md", out="changlu.html", label="长陆帝国", group="国别", short="长陆帝国"),
    dict(src="北漠-社会形态.md", file="北漠/北漠-社会形态.md", out="beimo.html", label="北漠（溯国）", group="国别", short="北漠"),
    dict(src="宗教体系-总纲.md", file="宗教体系/宗教体系-总纲.md", out="religion.html", label="宗教体系 · 总纲", group="跨域体系", short="宗教总纲"),
    dict(src="元灵教.md", file="宗教体系/元灵教.md", out="yuanling.html", label="元灵教", group="跨域体系", short="元灵教"),
    dict(src="太一教.md", file="宗教体系/太一教.md", out="taiyi.html", label="太一教", group="跨域体系", short="太一教"),
    dict(src="宇衡派.md", file="宗教体系/宇衡派.md", out="yuheng.html", label="宇衡派", group="跨域体系", short="宇衡派"),
    dict(src="和光派.md", file="宗教体系/和光派.md", out="heguang.html", label="和光派", group="跨域体系", short="和光派"),
]
PAGE_BY_SRC = {p["src"]: p for p in PAGES}

GROUPS = ["卷首", "国别", "跨域体系"]

# 术语 -> (页面 out, 目标标题) ；目标标题为 None 表示页面本身
TERMS = {
    "长陆帝国": ("changlu.html", None),
    "长陆": ("changlu.html", None),
    "学士府": ("changlu.html", "4.2 学士府结构"),
    "大学士": ("changlu.html", "4.2 学士府结构"),
    "帝国宪章": ("changlu.html", "4.1 皇帝与学士府"),
    "六府": ("changlu.html", "4.3 六府与中央机构"),
    "督府": ("changlu.html", "4.3 六府与中央机构"),
    "内侍府": ("changlu.html", "4.3 六府与中央机构"),
    "法务府": ("changlu.html", "4.3 六府与中央机构"),
    "库司府": ("changlu.html", "4.3 六府与中央机构"),
    "军务府": ("changlu.html", "4.3 六府与中央机构"),
    "圣赏": ("changlu.html", "4.4 选官与人事"),
    "正考": ("changlu.html", "4.4 选官与人事"),
    "政科": ("changlu.html", "4.4 选官与人事"),
    "军科": ("changlu.html", "4.4 选官与人事"),
    "数科": ("changlu.html", "4.4 选官与人事"),
    "武科": ("changlu.html", "4.4 选官与人事"),
    "郡长": ("changlu.html", "五、地方治理"),
    "郡守": ("changlu.html", "五、地方治理"),
    "巡司": ("changlu.html", "五、地方治理"),
    "郡督司": ("changlu.html", "五、地方治理"),
    "县长": ("changlu.html", "五、地方治理"),
    "军杂司": ("changlu.html", "六、军事体制"),
    "总军司": ("changlu.html", "六、军事体制"),
    "督军司": ("changlu.html", "六、军事体制"),
    "纸钞": ("changlu.html", "3.4 金融体系（推理补全）"),
    "信用货币": ("changlu.html", "3.4 金融体系（推理补全）"),
    "银庄": ("changlu.html", "3.4 金融体系（推理补全）"),
    "银城": ("changlu.html", "2.1 新时间线（正式版）"),
    "租港": ("changlu.html", "8.1 与北漠"),
    "遥远区域强国": ("changlu.html", "8.2 与南方诸国及遥远区域强国"),
    "南方诸国": ("changlu.html", "8.2 与南方诸国及遥远区域强国"),
    "溯国": ("beimo.html", None),
    "北漠": ("beimo.html", None),
    "五大家族": ("beimo.html", "一、五大家族与轮值盟主"),
    "盟主": ("beimo.html", "一、五大家族与轮值盟主"),
    "家族奴隶制": ("beimo.html", "三、层层嵌套的家族层级"),
    "技术管事": ("beimo.html", "五、治理形态：无常设官员"),
    "元宇论": ("religion.html", "一、共同基底：元宇论"),
    "元灵教": ("yuanling.html", None),
    "太一教": ("taiyi.html", None),
    "宇衡派": ("yuheng.html", None),
    "和光派": ("heguang.html", None),
    "缺元": ("taiyi.html", "一、核心解释"),
    "正元礼": ("yuanling.html", "三、修行实践"),
    "上交礼": ("heguang.html", "三、修行实践"),
}

# ---------------------------------------------------------------- 工具

def slug(text):
    t = re.sub(r"^\d+(\.\d+)*\.?\s*", "", text.strip())
    t = re.sub(r"^[一二三四五六七八九十]+、\s*", "", t)
    t = t.strip()
    t = re.sub(r"[\s]+", "-", t)
    t = re.sub(r"[《》「」『』（）()【】\[\]·、，,。.：:；;“”\"'‘’!！?？/\\|—]+", "-", t)
    t = re.sub(r"-{2,}", "-", t).strip("-")
    return t or "entry"


def esc(s):
    return html.escape(s, quote=False)

# ---------------------------------------------------------------- Markdown

TOKEN = re.compile(r"(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))")


class Ctx:
    def __init__(self, page, linkmap, used, head_level=0):
        self.page = page
        self.linkmap = linkmap
        self.used = used
        self.no_autolink = head_level > 0


def resolve_link(url):
    u = url.strip()
    if u.startswith(("http://", "https://", "#", "mailto:")):
        return u
    base, _, anchor = u.partition("#")
    p = PAGE_BY_SRC.get(os.path.basename(base))
    if p:
        return p["out"] + ("#" + anchor if anchor else "")
    return u


def format_link(text, url, ctx):
    href = resolve_link(url)
    inner = re.sub(r"`([^`]+)`", r"<code>\1</code>", esc(text))
    inner = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", inner)
    return '<a href="%s">%s</a>' % (esc(href), inner)


def autolink(chunk, ctx):
    """在纯文本片段中把术语换成站内链接。用占位符避免二次匹配到已插入的 HTML。"""
    if ctx.no_autolink or not chunk:
        return chunk
    slots = []
    work = chunk
    for term in sorted(TERMS, key=len, reverse=True):
        if term in ctx.used:
            continue
        page, target = TERMS[term]
        if page == ctx.page["out"] and target is None:
            continue
        pos = work.find(term)
        if pos < 0:
            continue
        href = page + ("#" + slug(target) if target else "")
        slots.append('<a class="wl" href="%s">%s</a>' % (href, term))
        work = work[:pos] + "\x00%d\x00" % (len(slots) - 1) + work[pos + len(term):]
        ctx.used.add(term)
    for i, m in enumerate(slots):
        work = work.replace("\x00%d\x00" % i, m)
    return work


def inline(text, ctx):
    out, pos = [], 0
    for m in TOKEN.finditer(text):
        out.append(autolink(esc(text[pos:m.start()]), ctx))
        tok = m.group(0)
        if tok.startswith("`"):
            out.append("<code>%s</code>" % esc(tok[1:-1]))
        elif tok.startswith("**"):
            inner = tok[2:-2]
            out.append("<strong>%s</strong>" % re.sub(r"`([^`]+)`", r"<code>\1</code>", esc(inner)))
        else:
            mm = re.match(r"\[([^\]]+)\]\(([^)]+)\)$", tok)
            out.append(format_link(mm.group(1), mm.group(2), ctx))
        pos = m.end()
    out.append(autolink(esc(text[pos:]), ctx))
    return "".join(out)


def is_list(line):
    return re.match(r"^(\s*)([-*]|\d+\.)\s+", line) is not None


def render_list(lines, i, ctx):
    """返回 (html, next_index)，支持缩进嵌套。"""
    items = []  # (indent, ordered, text)
    while i < len(lines) and lines[i].strip():
        m = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", lines[i])
        if m:
            indent = len(m.group(1).replace("\t", "    "))
            ordered = m.group(2)[0].isdigit()
            items.append([indent, ordered, m.group(3)])
            i += 1
        elif lines[i].startswith("  ") and items:
            items[-1][2] += "\n" + lines[i].strip()
            i += 1
        else:
            break

    html_out = []
    stack = []  # (indent, tag)
    for indent, ordered, text in items:
        tag = "ol" if ordered else "ul"
        if not stack:
            html_out.append("<%s>" % tag)
            stack.append((indent, tag))
        elif indent > stack[-1][0]:
            html_out.append("<%s>" % tag)
            stack.append((indent, tag))
        else:
            while len(stack) > 1 and indent < stack[-1][0]:
                html_out.append("</%s>" % stack.pop()[1])
            if stack and stack[-1][1] != tag:
                html_out.append("</%s><%s>" % (stack.pop()[1], tag))
                stack.append((indent, tag))
        html_out.append("<li>%s</li>" % inline(text, ctx))
    while stack:
        html_out.append("</%s>" % stack.pop()[1])
    return "".join(html_out), i


def render_table(lines, i, ctx):
    def cells(row):
        row = row.strip()
        if row.startswith("|"):
            row = row[1:]
        if row.endswith("|"):
            row = row[:-1]
        return [c.strip() for c in row.split("|")]

    head = cells(lines[i])
    i += 2
    body = []
    while i < len(lines) and lines[i].strip().startswith("|"):
        body.append(cells(lines[i]))
        i += 1
    out = ['<div class="table-wrap"><table><thead><tr>']
    for c in head:
        out.append("<th>%s</th>" % inline(c, ctx))
    out.append("</tr></thead><tbody>")
    for row in body:
        out.append("<tr>")
        for c in row:
            out.append("<td>%s</td>" % inline(c, ctx))
        out.append("</tr>")
    out.append("</tbody></table></div>")
    return "".join(out), i


HEAD = re.compile(r"^(#{1,6})\s+(.*)$")


def convert(md, page, linkmap):
    lines = md.splitlines()
    used = set()
    ctx = Ctx(page, linkmap, used, 0)
    out = []
    toc = []
    ids = {}
    title = None
    i = 0
    while i < len(lines):
        raw = lines[i]
        s = raw.strip()
        if not s:
            i += 1
            continue

        m = HEAD.match(s)
        if m:
            level = len(m.group(1))
            text = m.group(2).strip()
            if level == 1:
                title = text
                out.append("<h1>%s</h1>" % inline(text, Ctx(page, linkmap, used, 1)))
                i += 1
                continue
            hid = slug(text)
            if hid in ids:
                ids[hid] += 1
                hid = "%s-%d" % (hid, ids[hid])
            else:
                ids[hid] = 1
            if level == 2:
                toc.append((2, text, hid))
            elif level == 3 and page.get("toc3", True):
                toc.append((3, text, hid))
            out.append('<h%d id="%s">%s<a class="anchor" href="#%s" aria-label="链接到此条目">§</a></h%d>'
                       % (level, hid, inline(text, Ctx(page, linkmap, used, 1)), hid, level))
            i += 1
            continue

        if re.match(r"^(-{3,}|_{3,}|\*{3,})$", s):
            out.append('<hr class="rule">')
            i += 1
            continue

        if s.startswith(">"):
            buf = []
            while i < len(lines) and lines[i].strip().startswith(">"):
                buf.append(lines[i].strip()[1:].strip())
                i += 1
            body = " ".join(x for x in buf if x)
            out.append("<blockquote><p>%s</p></blockquote>" % inline(body, ctx))
            continue

        if s.startswith("|") and i + 1 < len(lines) and re.match(r"^\|[\s:|-]+\|?$", lines[i + 1].strip()):
            html_t, i = render_table(lines, i, ctx)
            out.append(html_t)
            continue

        if is_list(lines[i]):
            html_l, i = render_list(lines, i, ctx)
            out.append(html_l)
            continue

        buf = [s]
        i += 1
        while i < len(lines) and lines[i].strip() and not HEAD.match(lines[i].strip()) \
                and not lines[i].strip().startswith("|") and not is_list(lines[i]) \
                and not lines[i].strip().startswith(">") and not re.match(r"^(-{3,})$", lines[i].strip()):
            buf.append(lines[i].strip())
            i += 1
        out.append("<p>%s</p>" % inline(" ".join(buf), ctx))

    return "".join(out), toc, title


# ---------------------------------------------------------------- 模板

CSS = r"""
:root{
  --paper:#fbf8f2; --paper2:#f4efe4; --paper3:#efe8d9;
  --ink:#26221c; --ink2:#5f574a; --ink3:#8a8172;
  --line:#e2d9c8; --line2:#d3c7b0;
  --accent:#9a3f2c; --accent2:#c2705a; --gold:#b08a3e;
  --serif:"Songti SC","STSong","Source Han Serif SC","Noto Serif SC",Georgia,"SimSun",serif;
  --sans:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{
  margin:0;background:var(--paper);color:var(--ink);
  font-family:var(--sans);font-size:15.5px;line-height:1.85;
  -webkit-font-smoothing:antialiased;
}
a{color:var(--accent);text-decoration:none}
a:hover{text-decoration:underline}

.layout{display:grid;grid-template-columns:268px minmax(0,1fr) 232px;max-width:1480px;margin:0 auto}

/* ---------- 侧栏 ---------- */
.sidebar{
  position:sticky;top:0;height:100vh;overflow-y:auto;
  background:linear-gradient(180deg,#f7f2e7,#f0e9db);
  border-right:1px solid var(--line);padding:26px 18px 40px;
}
.brand{font-family:var(--serif);font-size:19px;letter-spacing:.16em;color:var(--ink);margin:0 0 2px;font-weight:600}
.brand small{display:block;font-size:11.5px;letter-spacing:.32em;color:var(--ink3);font-weight:400;margin-top:6px;font-family:var(--sans)}
.brand-rule{height:1px;background:linear-gradient(90deg,var(--line2),transparent);margin:16px 0 18px}

.search{position:relative;margin-bottom:20px}
.search input{
  width:100%;padding:8px 10px 8px 30px;font-size:13px;font-family:var(--sans);
  color:var(--ink);background:#fffdf8;border:1px solid var(--line2);border-radius:6px;outline:none;
}
.search input:focus{border-color:var(--accent2);box-shadow:0 0 0 3px rgba(154,63,44,.08)}
.search .ico{position:absolute;left:9px;top:9px;width:13px;height:13px;opacity:.45}
.search kbd{position:absolute;right:8px;top:7px;font-size:10px;color:var(--ink3);border:1px solid var(--line2);border-radius:3px;padding:0 4px;background:#fffdf8}
.results{display:none;position:absolute;z-index:40;left:0;right:0;top:38px;background:#fffdf8;
  border:1px solid var(--line2);border-radius:8px;box-shadow:0 12px 28px rgba(60,45,30,.14);max-height:340px;overflow:auto}
.results.on{display:block}
.results a{display:block;padding:7px 11px;border-bottom:1px solid #f0e9db;font-size:13px;color:var(--ink)}
.results a:last-child{border-bottom:0}
.results a:hover{background:var(--paper2);text-decoration:none}
.results .pg{color:var(--ink3);font-size:11px;margin-left:6px}
.results .empty{padding:10px 12px;color:var(--ink3);font-size:12.5px}

.nav-group{margin:0 0 18px}
.nav-group h4{margin:0 0 6px;font-size:11px;letter-spacing:.22em;color:var(--ink3);font-weight:600;font-family:var(--sans)}
.nav-group a{
  display:block;padding:5px 10px;border-radius:5px;color:var(--ink2);font-size:14px;
  border-left:2px solid transparent;line-height:1.6;
}
.nav-group a:hover{background:rgba(154,63,44,.06);color:var(--ink);text-decoration:none}
.nav-group a.active{background:rgba(154,63,44,.09);border-left-color:var(--accent);color:var(--accent);font-weight:600}
.side-foot{margin-top:26px;padding-top:14px;border-top:1px solid var(--line);font-size:11.5px;color:var(--ink3);line-height:1.7}

/* ---------- 正文 ---------- */
main{padding:40px 56px 90px;min-width:0}
.crumbs{font-size:12px;color:var(--ink3);letter-spacing:.08em;margin-bottom:22px}
.crumbs a{color:var(--ink3)}
.crumbs span{margin:0 6px;opacity:.6}

article{max-width:820px}
article h1{
  font-family:var(--serif);font-size:31px;line-height:1.35;margin:0 0 6px;font-weight:600;letter-spacing:.02em;
}
article h1:after{content:"";display:block;width:58px;height:3px;background:var(--accent);margin-top:16px;border-radius:2px}
article h2{
  font-family:var(--serif);font-size:22px;margin:44px 0 14px;padding-left:13px;position:relative;font-weight:600;
}
article h2:before{content:"";position:absolute;left:0;top:.32em;bottom:.28em;width:4px;background:var(--accent);border-radius:2px;opacity:.85}
article h3{font-family:var(--serif);font-size:17.5px;margin:30px 0 10px;color:#3a332a;font-weight:600}
article h4{font-size:15px;margin:22px 0 8px;color:var(--ink2)}
article p{margin:11px 0}
article ul,article ol{margin:11px 0;padding-left:23px}
article li{margin:5px 0}
article li>ul,article li>ol{margin:4px 0}
article strong{color:#1d1913;font-weight:600}
article code{font-family:"Cascadia Code",Consolas,monospace;font-size:.86em;background:#f1eadc;border:1px solid #e6dcc9;border-radius:4px;padding:1px 5px;color:#7a3524}
article hr.rule{border:0;height:1px;background:linear-gradient(90deg,var(--line2),transparent);margin:34px 0}
blockquote{
  margin:16px 0;padding:12px 18px;background:var(--paper2);border-left:3px solid var(--accent2);
  color:var(--ink2);border-radius:0 6px 6px 0;font-size:14.5px;
}
blockquote p{margin:0}
article a:not(.anchor){border-bottom:1px solid rgba(154,63,44,.22)}
article a:not(.anchor):hover{border-bottom-color:var(--accent);text-decoration:none}
a.wl{color:var(--accent);border-bottom:1px dotted rgba(154,63,44,.5);text-decoration:none}
a.wl:hover{background:rgba(154,63,44,.07);border-bottom-style:solid;text-decoration:none}
article a code,article a:hover code{color:var(--accent);background:rgba(154,63,44,.07);border-color:rgba(154,63,44,.28)}
.anchor{opacity:0;margin-left:8px;font-size:.62em;color:var(--accent2);text-decoration:none;transition:opacity .15s}
h2:hover .anchor,h3:hover .anchor,h4:hover .anchor{opacity:.75}

.table-wrap{overflow-x:auto;margin:16px 0;border:1px solid var(--line);border-radius:8px;background:#fffdf9}
table{border-collapse:collapse;width:100%;font-size:13.6px}
th,td{padding:9px 13px;text-align:left;border-bottom:1px solid #eee6d6;vertical-align:top}
th{background:var(--paper3);font-weight:600;color:#463d30;white-space:nowrap;letter-spacing:.02em}
tbody tr:last-child td{border-bottom:0}
tbody tr:hover{background:#fdfaf3}
td code{font-size:.84em}

/* ---------- 目录 ---------- */
.toc{position:sticky;top:0;height:100vh;overflow-y:auto;padding:44px 18px 40px 0;font-size:12.6px}
.toc h5{margin:0 0 10px;font-size:10.5px;letter-spacing:.22em;color:var(--ink3);font-weight:600}
.toc a{display:block;color:var(--ink3);padding:3px 0 3px 10px;border-left:2px solid transparent;line-height:1.55}
.toc a:hover{color:var(--accent);border-left-color:var(--line2);text-decoration:none}
.toc a.lv3{padding-left:22px;font-size:12px;opacity:.86}
.toc a.cur{color:var(--accent);border-left-color:var(--accent);font-weight:600}

.pager{max-width:820px;display:flex;gap:14px;margin-top:56px;padding-top:22px;border-top:1px solid var(--line)}
.pager a{
  flex:1;padding:11px 14px;border:1px solid var(--line);border-radius:8px;background:#fffdf8;
  font-size:13.5px;color:var(--ink2);
}
.pager a:hover{border-color:var(--accent2);text-decoration:none;color:var(--accent)}
.pager .dir{display:block;font-size:10.5px;letter-spacing:.18em;color:var(--ink3);margin-bottom:3px}
.pager .next{text-align:right}

/* ---------- 条目索引 ---------- */
.egroup{margin:26px 0}
.egroup h3{margin:0 0 8px;font-size:16px;font-family:var(--serif)}
.elist{columns:2;column-gap:30px;font-size:13.5px}
.elist a{display:block;padding:3px 0;color:var(--ink2);break-inside:avoid}
.elist a:hover{color:var(--accent)}
.elist .sub{color:var(--ink3);font-size:12px}

/* ---------- 响应式 ---------- */
.menu-btn{display:none}
@media (max-width:1180px){
  .layout{grid-template-columns:250px minmax(0,1fr)}
  .toc{display:none}
}
@media (max-width:820px){
  .layout{display:block}
  body{overflow-x:hidden}
  main{width:auto;max-width:100%;overflow-x:hidden}
  article{max-width:100%}
  .sidebar{position:fixed;z-index:60;left:0;top:0;bottom:0;width:280px;transform:translateX(-100%);transition:transform .22s ease}
  .sidebar.open{transform:none;box-shadow:0 0 40px rgba(0,0,0,.18)}
  main{padding:26px 20px 90px}
  article h1{font-size:25px}
  .menu-btn{
    display:block;position:fixed;left:16px;bottom:20px;z-index:70;width:44px;height:44px;
    border-radius:50%;border:1px solid var(--line2);background:#fffdf8;color:var(--accent);
    font-size:16px;line-height:1;box-shadow:0 6px 18px rgba(60,45,30,.18);cursor:pointer;
  }
}
@media print{
  .sidebar,.toc,.pager,.crumbs{display:none}
  .layout{display:block}
  body{background:#fff}
}
"""

JS = r"""
(function(){
  var idx = window.WIKI_INDEX || [];
  var q = document.getElementById('q');
  var box = document.getElementById('results');
  if(!q || !box) return;
  var cur = -1;

  function render(items, term){
    if(!term){ box.className='results'; box.innerHTML=''; cur=-1; return; }
    if(!items.length){ box.className='results on'; box.innerHTML='<div class="empty">没有找到「'+term+'」</div>'; return; }
    box.className='results on';
    box.innerHTML = items.map(function(it,i){
      return '<a href="'+it.u+'" data-i="'+i+'"><span>'+it.t+'</span><span class="pg">'+it.p+'</span></a>';
    }).join('');
    cur=-1;
  }

  function search(term){
    var toks = term.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if(!toks.length) return [];
    var hit = [];
    idx.forEach(function(it){
      var s = (it.t+' '+it.s+' '+it.p).toLowerCase();
      if(toks.every(function(t){ return s.indexOf(t) >= 0; })) hit.push(it);
    });
    hit.sort(function(a,b){
      var ai = a.t.toLowerCase().indexOf(toks[0]), bi = b.t.toLowerCase().indexOf(toks[0]);
      if(ai >= 0 && bi < 0) return -1;
      if(bi >= 0 && ai < 0) return 1;
      return a.t.length - b.t.length;
    });
    return hit.slice(0, 12);
  }

  q.addEventListener('input', function(){ render(search(q.value), q.value); });
  q.addEventListener('focus', function(){ if(q.value) render(search(q.value), q.value); });
  q.addEventListener('keydown', function(e){
    var links = box.querySelectorAll('a');
    if(e.key === 'ArrowDown'){ e.preventDefault(); cur = Math.min(cur+1, links.length-1); }
    else if(e.key === 'ArrowUp'){ e.preventDefault(); cur = Math.max(cur-1, 0); }
    else if(e.key === 'Enter'){
      if(links.length){ e.preventDefault(); window.location.href = (links[Math.max(cur,0)]).getAttribute('href'); }
      return;
    }
    else if(e.key === 'Escape'){ box.className='results'; q.blur(); return; }
    links.forEach(function(l,i){ l.style.background = (i===cur) ? '#f4ede0' : ''; });
  });
  document.addEventListener('click', function(e){
    if(!box.contains(e.target) && e.target !== q) box.className='results';
  });
  document.addEventListener('keydown', function(e){
    if(e.key === '/' && document.activeElement !== q){ e.preventDefault(); q.focus(); }
  });

  var btn = document.querySelector('.menu-btn');
  var side = document.querySelector('.sidebar');
  if(btn && side){ btn.addEventListener('click', function(){ side.classList.toggle('open'); }); }

  // 支持 ?q=关键词 深链
  try{
    var qs = new URLSearchParams(location.search).get('q');
    if(qs){ q.value = qs; q.focus(); render(search(qs), qs); }
  }catch(e){}

  // 目录高亮
  var toc = document.querySelectorAll('.toc a');
  if(toc.length){
    var map = {};
    toc.forEach(function(a){ map[a.getAttribute('href').slice(1)] = a; });
    var obs = new IntersectionObserver(function(entries){
      entries.forEach(function(en){
        if(en.isIntersecting){
          toc.forEach(function(a){ a.classList.remove('cur'); });
          var a = map[en.target.id];
          if(a) a.classList.add('cur');
        }
      });
    }, {rootMargin:'-10% 0px -80% 0px'});
    document.querySelectorAll('article h2[id], article h3[id]').forEach(function(h){ obs.observe(h); });
  }
})();
"""

PAGE_TMPL = """<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title} · 四向大陆设定集</title>
<link rel="stylesheet" href="assets/wiki.css">
</head>
<body>
<button class="menu-btn" aria-label="目录">☰</button>
<div class="layout">
  <aside class="sidebar">
    <div class="brand">四向大陆<small>设 定 库 · WIKI</small></div>
    <div class="brand-rule"></div>
    <div class="search">
      <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="#7a7264" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
      <input id="q" type="text" placeholder="搜索条目…" autocomplete="off">
      <kbd>/</kbd>
      <div class="results" id="results"></div>
    </div>
    <nav>{nav}</nav>
    <div class="side-foot">
      资料库镜像 · 随源稿重建<br>锚点 约 520—530 年<br>
      <a href="entries.html">全部条目 →</a>
    </div>
  </aside>

  <main>
    <div class="crumbs">{crumbs}</div>
    <article>
{content}
    </article>
    <div class="pager">{pager}</div>
  </main>

  <aside class="toc">
    <h5>本页条目</h5>
    {toc}
  </aside>
</div>
<script src="assets/search-index.js"></script>
<script src="assets/wiki.js"></script>
</body>
</html>
"""


def build_nav(active_out):
    parts = []
    for g in GROUPS:
        parts.append('<div class="nav-group"><h4>%s</h4>' % g)
        for p in PAGES:
            if p["group"] != g:
                continue
            cls = "active" if p["out"] == active_out else ""
            parts.append('<a class="%s" href="%s">%s</a>' % (cls, p["out"], p["label"]))
        if g == GROUPS[-1]:
            cls = "active" if active_out == "entries.html" else ""
            parts.append('<a class="%s" href="entries.html">条目索引</a>' % cls)
        parts.append("</div>")
    return "".join(parts)


def build_pager(idx):
    prev_p = PAGES[idx - 1] if idx > 0 else None
    next_p = PAGES[idx + 1] if idx + 1 < len(PAGES) else None
    out = []
    if prev_p:
        out.append('<a class="prev" href="%s"><span class="dir">← 上一页</span>%s</a>' % (prev_p["out"], prev_p["label"]))
    else:
        out.append('<a class="prev" href="entries.html"><span class="dir">← 索引</span>全部条目</a>')
    if next_p:
        out.append('<a class="next" href="%s"><span class="dir">下一页 →</span>%s</a>' % (next_p["out"], next_p["label"]))
    else:
        out.append('<a class="next" href="entries.html"><span class="dir">索引 →</span>全部条目</a>')
    return "".join(out)


def build_toc(toc):
    if not toc:
        return '<a href="#top" style="opacity:.5">（无小节）</a>'
    return "".join('<a class="lv%d" href="#%s">%s</a>' % (lv, hid, esc(text)) for lv, text, hid in toc)


# ---------------------------------------------------------------- 主流程

def snippet_for(body, hid, length=64):
    pos = body.find('id="%s"' % hid)
    if pos < 0:
        return ""
    start = body.rfind("<h", 0, pos)
    seg = body[max(start, 0):pos + 900]
    txt = re.sub(r"<[^>]+>", "", seg)
    txt = re.sub(r"\s+", " ", txt).strip()
    if "§" in txt:
        txt = txt.split("§", 1)[1].strip()
    txt = re.sub(r"^[\d\.]+\s*", "", txt)
    return txt[:length]


def main():
    os.makedirs(ASSETS, exist_ok=True)
    rendered = {}
    index_entries = []

    for p in PAGES:
        path = os.path.join(ROOT, p.get("file", p["src"]))
        with open(path, encoding="utf-8-sig") as f:
            md = f.read()
        if p["out"] == "transcript.html":
            # 问答记录里的 AI 正文含大量 Markdown 标题，压平成加粗段落，避免污染页面结构
            md = re.sub(r"(?m)^(#{2,6})\s+(?!第\s*\d+\s*轮)(.*)$", r"**\2**", md)
        body, toc, title = convert(md, p, None)
        rendered[p["out"]] = dict(body=body, toc=toc, title=title or p["label"], page=p)
        p["_toc"] = toc
        if p["out"] != "transcript.html":
            for lv, text, hid in toc:
                index_entries.append(dict(t=text, u="%s#%s" % (p["out"], hid), p=p["short"],
                                          s=snippet_for(body, hid)))
            index_entries.append(dict(t=p["label"], u=p["out"], p=p["short"], s=""))

    for i, p in enumerate(PAGES):
        r = rendered[p["out"]]
        crumbs = '<a href="index.html">总览</a><span>/</span>%s' % p["label"]
        if p["out"] == "index.html":
            crumbs = '<a href="index.html">总览</a>'
        doc = PAGE_TMPL.format(
            title=r["title"],
            nav=build_nav(p["out"]),
            crumbs=crumbs,
            content=r["body"],
            pager=build_pager(i),
            toc=build_toc(r["toc"]),
        )
        with open(os.path.join(OUT, p["out"]), "w", encoding="utf-8") as f:
            f.write(doc)

    # 条目索引页
    by_page = []
    for p in PAGES:
        if p["out"] == "transcript.html":
            continue
        items = [(t, "%s#%s" % (p["out"], hid), lv) for lv, t, hid in p.get("_toc", [])]
        by_page.append((p, items))

    rows = []
    total = 0
    for p, items in by_page:
        total += len(items) + 1
        rows.append('<div class="egroup"><h3><a href="%s">%s</a></h3><div class="elist">' % (p["out"], p["label"]))
        rows.append('<a href="%s"><strong>%s</strong> <span class="sub">页面</span></a>' % (p["out"], p["label"]))
        for t, u, lv in items:
            cls = ' class="sub"' if lv >= 3 else ""
            rows.append('<a href="%s"%s>%s</a>' % (u, cls, esc(t)))
        rows.append("</div></div>")

    body = ('<h1>全部条目</h1>'
            '<blockquote><p>本资料库共 <strong>%d</strong> 个条目，按页面分组。点击任意条目直达对应小节，'
            '也可以从左侧搜索框按关键词查找。页面正文中的<span style="color:#9a3f2c">红色细线词</span>都是条目之间的交叉链接。</p></blockquote>'
            % total) + "".join(rows)
    doc = PAGE_TMPL.format(
        title="全部条目",
        nav=build_nav("entries.html"),
        crumbs='<a href="index.html">总览</a><span>/</span>全部条目',
        content=body,
        pager='<a class="prev" href="index.html"><span class="dir">← 返回</span>总览</a><a class="next" href="changlu.html"><span class="dir">下一页 →</span>长陆帝国</a>',
        toc='<a href="#top" style="opacity:.5">（见正文）</a>',
    )
    with open(os.path.join(OUT, "entries.html"), "w", encoding="utf-8") as f:
        f.write(doc)

    with open(os.path.join(ASSETS, "wiki.css"), "w", encoding="utf-8") as f:
        f.write(CSS)
    with open(os.path.join(ASSETS, "wiki.js"), "w", encoding="utf-8") as f:
        f.write(JS)
    with open(os.path.join(ASSETS, "search-index.js"), "w", encoding="utf-8") as f:
        f.write("window.WIKI_INDEX = " + json.dumps(index_entries, ensure_ascii=False) + ";\n")

    print("pages:", len(PAGES) + 1)
    print("entries:", len(index_entries), "| index total:", total)

    # 链接自检
    ids_by_file = {}
    for name in os.listdir(OUT):
        if not name.endswith(".html"):
            continue
        with open(os.path.join(OUT, name), encoding="utf-8") as f:
            src = f.read()
        ids_by_file[name] = set(re.findall(r'id="([^"]+)"', src))
    bad = 0
    for name, ids in ids_by_file.items():
        with open(os.path.join(OUT, name), encoding="utf-8") as f:
            src = f.read()
        for href in set(re.findall(r'href="([^"]+)"', src)):
            if href.startswith(("http", "#", "mailto:")):
                continue
            fn, _, anchor = href.partition("#")
            if fn and not fn.endswith(".html"):
                continue
            if fn not in ids_by_file:
                print("BROKEN FILE:", name, "->", href); bad += 1
            elif anchor and anchor not in ids_by_file[fn]:
                print("BROKEN ANCHOR:", name, "->", href); bad += 1
    print("broken links:", bad)


if __name__ == "__main__":
    main()

