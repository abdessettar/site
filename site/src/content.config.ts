import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// One collection for everything written. The folder decides the section:
//   src/content/posts/projects/<slug>/index.mdx -> /projects/<slug>/  (lab room)
//   src/content/posts/blog/<slug>/index.mdx     -> /blog/<slug>/      (essays room)
const posts = defineCollection({
  loader: glob({ pattern: '**/index.{md,mdx}', base: './src/content/posts' }),
  schema: z.object({
    title: z.string(),
    slug: z.string().regex(/^(projects|blog)\/[a-z0-9-]+$/),
    date: z.coerce.date(),
    updated: z.coerce.date().optional(),
    summary: z.string(),
    tags: z.array(z.string()).default([]),
    color: z.enum(['green', 'amber', 'cyan', 'violet', 'rose']).default('green'),
    // which data sources feed the post on the Projects graph (0 Spotify, 1 listings, 2 contracts, 3 open data)
    sources: z.array(z.number().int().min(0).max(3)).default([]),
    stats: z.array(z.object({ value: z.string(), label: z.string() })).optional(),
    draft: z.boolean().default(false),
  }),
});

export const collections = { posts };
