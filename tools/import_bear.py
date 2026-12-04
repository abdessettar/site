#!/usr/bin/env python3
"""One-off: convert the Bear Blog export (Markdown) into MDX posts for the Astro site.

Keeps slugs, dates and wording. Changes only what MDX or the new site needs:
- frontmatter: Bear fields -> the site's schema (summary and tags are editorial, from design/)
- `{` `}` and a bare `<` escaped; `<br>` closed
- Bear's hand-made contents list (links + <br> + &nbsp; indents) -> a nested list in <nav class="toc">
- images downloaded from Bear's CDN (research/bear-images) -> copied next to the post, linked relatively
Usage: tools/import_bear.py --force   (overwrites site/src/content/posts/projects/*)
Ran once on 2026-12-04. Since then the MDX files are the source and carry later edits
(animated diagrams, interactive charts): re-running would erase them.
"""
import re, shutil, pathlib, json

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "bear_blog_data/abdessettar-export/projects"
IMG = ROOT / "research/bear-images"
OUT = ROOT / "site/src/content/posts"

# Editorial metadata (summary, tags, colour): drafted during the design phase, for the owner to edit.
META = {
    "belgian-houses-fair-value": dict(color="amber", sources=[1, 3], tags=["machine learning", "real estate", "LightGBM"],
        updated="2026-05-21T20:16:16Z",
        summary="Every house for sale comes with one number: the asking price. This gives buyers a second one, a fair value with a calibrated interval."),
    "spotify-gold-eda": dict(color="green", sources=[0], tags=["data viz", "Spotify", "lakehouse"],
        summary="The Gold layer, charted: a listening timeline, a daily heatmap, a polar listening clock, and what years of plays reveal about taste."),
    "designing-building-personal-spotify-data-lakehouse": dict(color="cyan", sources=[0], tags=["Azure", "Spotify", "lakehouse"],
        updated="2026-04-10T06:56:53Z",
        summary="Wrapped tells you your top five artists, not how your taste changed. So I built the lakehouse that can."),
    "private-ai-system-for-legal-contracts": dict(color="violet", sources=[2], tags=["RAG", "LLM", "privacy"],
        updated="2026-03-06T13:34:57Z",
        summary="Finding the right clause across thousands of contracts, fast, inside a secure perimeter."),
    "serverless-at-scale-real-estate-scraper": dict(color="rose", sources=[1], tags=["AWS", "serverless", "real estate"],
        updated="2026-02-03T14:18:34Z",
        summary="Reverse engineering a listings platform, then fanning the work out across Lambda and SQS."),
}

def front(path):
    text = path.read_text()
    _, fm, body = text.split("---\n", 2)
    meta = dict(line.split(": ", 1) for line in fm.strip().splitlines())
    return meta, body

TOC_LINE = re.compile(r"^(?:- |<br>\s*)?\[((?:&nbsp;)*)(.+?)\]\((#[^)]+)\)\s*$")

def convert_toc(lines):
    """Replace runs of contents-link lines with a nested list."""
    out, i = [], 0
    while i < len(lines):
        if TOC_LINE.match(lines[i]):
            run = []
            while i < len(lines) and (TOC_LINE.match(lines[i]) or (lines[i].strip() == "" and i + 1 < len(lines) and TOC_LINE.match(lines[i + 1]))):
                if lines[i].strip():
                    m = TOC_LINE.match(lines[i])
                    # anchors as Bear's heading ids (fixes one link Bear itself broke: #v-what's-next)
                    href = "#" + re.sub(r"[^\w-]", "", m.group(3)[1:])
                    run.append((len(m.group(1)) // 24, m.group(2).strip(), href))
                i += 1
            if len(run) >= 3:
                out += ['<nav class="toc" aria-label="Contents">', ""]
                out += [("  " if lvl or (txt[:1].isupper() and re.match(r"^[IVX]+\.[A-Z]", txt)) else "") + f"- [{txt}]({href})" for lvl, txt, href in run]
                out += ["", "</nav>"]
                continue
            out += [f"- [{t}]({h})" for _, t, h in run]
            continue
        out.append(lines[i]); i += 1
    return out

def escape(line):
    if line.startswith(("<nav", "</nav")): return line
    # an HTML tag meant as an example (Bear rendered it as a real, invisible element): show it as code
    line = re.sub(r"\*(<[a-z]+ [^>*]*>)\*", r"`\1`", line)
    line = line.replace("{", "\\{").replace("}", "\\}")
    line = re.sub(r"<(?![a-zA-Z/!])", "&lt;", line)
    line = re.sub(r"<br\s*>", "<br />", line)
    return line

def main():
    import sys
    if "--force" not in sys.argv: sys.exit("already imported; the MDX files are the source now (see docstring)")
    for path in sorted(SRC.glob("*.md")):
        meta, body = front(path)
        slug = meta["slug"].split("/", 1)[1]
        dest = OUT / "projects" / slug
        if dest.exists(): shutil.rmtree(dest)
        (dest / "images").mkdir(parents=True)
        def img(m):
            name = m.group(2).rsplit("/", 1)[1]
            shutil.copy(IMG / name, dest / "images" / name)
            return f"![{m.group(1)}](./images/{name})"
        body = re.sub(r"!\[([^\]]*)\]\((https://bear-images[^)]+)\)", img, body)
        lines = [escape(l) for l in convert_toc(body.strip("\n").splitlines())]
        e = META[slug]
        fm = {
            "title": meta["title"],
            "slug": meta["slug"],
            "date": meta["published_date"].replace("+00:00", "Z"),
            **({"updated": e["updated"]} if "updated" in e else {}),
            "summary": e["summary"],
            "tags": e["tags"],
            "color": e["color"],
            "sources": e["sources"],
        }
        head = "---\n" + "\n".join(f"{k}: {json.dumps(v, ensure_ascii=False)}" for k, v in fm.items()) + "\n---\n\n"
        (dest / "index.mdx").write_text(head + "\n".join(lines) + "\n")
        print(slug, len(lines), "lines,", len(list((dest / "images").iterdir())), "images")

main()
