import { getCollection, type CollectionEntry } from 'astro:content';

export type Post = CollectionEntry<'posts'>;

export const SITE = {
  name: 'abdessettar.xyz',
  title: "Abdessettar's Blog.",
  description:
    'A blog about my projects, my thoughts, and the long, winding path between starting something and actually finishing it.',
  origin: 'https://abdessettar.xyz',
};

export async function getPosts(section?: 'projects' | 'blog') {
  const all = await getCollection('posts', (p) => !p.data.draft || import.meta.env.DEV);
  return all
    .filter((p) => !section || p.data.slug.startsWith(section + '/'))
    .sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf());
}

export const url = (p: Post) => `/${p.data.slug}/`;
export const section = (p: Post) => p.data.slug.split('/')[0] as 'projects' | 'blog';
export const room = (p: Post) => (section(p) === 'projects' ? 'lab' : 'essays');
export const vtName = (p: Post) => 't-' + p.data.slug.split('/')[1];

/** Reading time at 230 words a minute, counting prose only (no frontmatter, tags or URLs). */
export function minutes(p: Post) {
  const text = (p.body ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\]\([^)]*\)/g, ']')
    .replace(/[#>*_`|\\-]/g, ' ');
  return Math.max(1, Math.round(text.split(/\s+/).filter(Boolean).length / 230));
}

const fmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const dateLabel = (d: Date) => fmt.format(d);
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export function roman(n: number) {
  const map: [number, string][] = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let out = '';
  for (const [v, s] of map) while (n >= v) { out += s; n -= v; }
  return out;
}

export const tagSlug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export async function getTags() {
  const tags = new Map<string, { name: string; posts: Post[] }>();
  for (const p of await getPosts())
    for (const t of p.data.tags) {
      const k = tagSlug(t);
      if (!tags.has(k)) tags.set(k, { name: t, posts: [] });
      tags.get(k)!.posts.push(p);
    }
  return tags;
}
