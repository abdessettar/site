// Heading ids that match Bear Blog's, so old links like /projects/x/#ia-the-search-logic keep working.
// Bear slugifies like Django: ASCII-fold, drop anything not a word char, space or hyphen, then join with "-".
// "I. Reconnaissance & Reverse Engineering" -> "i-reconnaissance-reverse-engineering" (Bear's text said "and").
const text = (n) => (n.type === 'text' ? n.value : (n.children || []).map(text).join(''));

export function bearSlug(s) {
  return s
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\w\s-]/g, '').trim().toLowerCase()
    .replace(/[-\s]+/g, '-');
}

// Also normalises heading levels for assistive tech: the page title is the only h1 and no level is
// skipped (the posts jump from ## to #####). The author's level stays as a class (h5...) for styling.
export default function rehypeBearIds() {
  return (tree) => {
    const seen = new Map();
    let last = 1;
    const walk = (node) => {
      if (node.type === 'element' && /^h[1-6]$/.test(node.tagName)) {
        const orig = +node.tagName[1];
        const level = Math.max(2, Math.min(orig, last + 1));
        last = level;
        node.tagName = 'h' + level;
        const cls = [].concat(node.properties?.className || []);
        node.properties = { ...node.properties, className: [...cls, 'h' + orig] };
        if (!node.properties.id) {
          let id = bearSlug(text(node)) || 'section';
          const n = seen.get(id) || 0;
          seen.set(id, n + 1);
          if (n) id += '-' + n;
          node.properties.id = id;
        }
      }
      (node.children || []).forEach(walk);
    };
    walk(tree);
  };
}
