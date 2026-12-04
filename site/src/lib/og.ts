// Open Graph images (1200x630), rendered at build time with satori -> resvg. No runtime, no external calls.
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const font = (pkg: string, file: string) => readFileSync(require.resolve(`@fontsource/${pkg}/files/${file}`));
const fonts = [
  { name: 'Serif', data: font('source-serif-4', 'source-serif-4-latin-400-normal.woff'), weight: 400 as const, style: 'normal' as const },
  { name: 'Mono', data: font('jetbrains-mono', 'jetbrains-mono-latin-500-normal.woff'), weight: 500 as const, style: 'normal' as const },
  { name: 'Sans', data: font('inter', 'inter-latin-700-normal.woff'), weight: 700 as const, style: 'normal' as const },
];

const LAB = { green: '#3ddc97', amber: '#ffb454', cyan: '#5ccfe6', violet: '#b49cff', rose: '#ff7a90' } as const;
type H = { type: string; props: Record<string, unknown> };
const h = (type: string, style: Record<string, unknown>, ...children: unknown[]): H => ({ type, props: { style, children } });

export interface OgInput { title: string; kicker: string; room: 'essays' | 'lab'; color?: keyof typeof LAB; meta?: string }

export async function ogPng({ title, kicker, room, color = 'green', meta = '' }: OgInput) {
  const size = title.length > 80 ? 54 : title.length > 50 ? 64 : 76;
  const tree = room === 'lab'
    ? h('div', { width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72,
        background: '#0a0e13', backgroundImage: 'linear-gradient(#141c26 1px, transparent 1px), linear-gradient(90deg, #141c26 1px, transparent 1px)',
        backgroundSize: '48px 48px', color: '#d6dde6' },
        h('div', { display: 'flex', alignItems: 'center', gap: 16, fontFamily: 'Mono', fontSize: 26, color: LAB[color] },
          h('div', { width: 16, height: 16, borderRadius: 8, background: LAB[color] }), kicker),
        h('div', { fontFamily: 'Sans', fontSize: size, lineHeight: 1.08, letterSpacing: -2, maxWidth: 1000 }, title),
        h('div', { display: 'flex', justifyContent: 'space-between', fontFamily: 'Mono', fontSize: 24, color: '#7d8a99' },
          h('span', {}, 'abdessettar.xyz'), h('span', {}, meta)))
    : h('div', { width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72,
        background: '#f3efe6', color: '#1c1a16' },
        h('div', { display: 'flex', alignItems: 'center', gap: 16, fontFamily: 'Mono', fontSize: 24, color: '#6d675c', letterSpacing: 2 },
          h('div', { width: 16, height: 16, borderRadius: 8, background: '#c8442a' }), kicker.toUpperCase()),
        h('div', { fontFamily: 'Serif', fontSize: size + 4, lineHeight: 1.06, letterSpacing: -1.5, maxWidth: 1000 }, title),
        h('div', { display: 'flex', justifyContent: 'space-between', fontFamily: 'Mono', fontSize: 24, color: '#6d675c', borderTop: '2px solid #1c1a16', paddingTop: 18 },
          h('span', {}, 'abdessettar.xyz'), h('span', {}, meta)));
  const svg = await satori(tree as never, { width: 1200, height: 630, fonts });
  return new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng();
}
