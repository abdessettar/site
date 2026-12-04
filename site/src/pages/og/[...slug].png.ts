import type { APIRoute, GetStaticPaths } from 'astro';
import { getPosts, room, minutes, dateLabel, SITE, type Post } from '../../lib/posts';
import { ogPng, type OgInput } from '../../lib/og';

export const getStaticPaths = (async () => {
  const posts = await getPosts();
  const pages: { params: { slug: string }; props: OgInput }[] = posts.map((p: Post) => ({
    params: { slug: p.data.slug },
    props: { title: p.data.title, kicker: p.data.slug.startsWith('projects/') ? 'projects' : 'blog', room: room(p) as OgInput['room'],
             color: p.data.color, meta: `${dateLabel(p.data.date)} · ${minutes(p)} min read` },
  }));
  pages.push({ params: { slug: 'site' }, props: { title: 'Notes from the long, winding path between starting something and actually finishing it.', kicker: 'field notes · data & analytics engineering', room: 'essays', meta: SITE.name === 'abdessettar.xyz' ? 'blog · projects' : '' } });
  return pages;
}) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ props }) =>
  new Response(new Uint8Array(await ogPng(props as OgInput)), { headers: { 'Content-Type': 'image/png' } });
