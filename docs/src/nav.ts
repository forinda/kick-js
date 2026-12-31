// The docs theme's settings. The sidebar is the VitePress one (src/sidebar-data.ts), converted.
import type { Group, GroupIcon, Item, Section, ThemeConfig } from '@clarusjs/theme-docs/nav.ts'
import pages from 'virtual:theme-docs/pages'
import { sharedSidebar } from './sidebar-data.ts'

type VpItem = { text: string; link?: string; collapsed?: boolean; items?: VpItem[] }

// '/guide/database/' -> '/guide/database': clean URLs, no trailing slash.
const href = (link: string) => (link.length > 1 ? link.replace(/\/$/, '') : link)
const item = (i: VpItem): Item | Group =>
  i.items
    ? { title: i.text, collapsed: i.collapsed, items: i.items.map(item) }
    : { title: i.text, href: href(i.link!) }
// An icon for each top-level sidebar group, by its title.
const icons: Record<string, GroupIcon> = {
  Support: 'sparkles',
  Introduction: 'info',
  'Tutorial: Build Taskboard': 'rocket',
  'Core Concepts': 'layers',
  Features: 'box',
  CLI: 'terminal',
  Database: 'table',
  Testing: 'shield',
  'Tutorials: Building a Shared Task App': 'book',
  'Tutorials: Framework Deep Dives': 'code',
  'Project Direction': 'chart',
  '@forinda/kickjs': 'code',
  'Core packages': 'layers',
  'Optional packages': 'box',
  Tooling: 'wrench',
  Examples: 'grid',
  'Schema Abstraction': 'form',
}
const group = (g: VpItem): Group => ({
  title: g.text,
  icon: icons[g.text],
  collapsed: g.collapsed,
  // A group with its own link (VitePress allows it) gets that link as its first item.
  items: [...(g.link ? [{ title: g.text, href: href(g.link) }] : []), ...(g.items ?? []).map(item)],
})
const section = (key: string, title: string, start: string, groups: VpItem[]): Section => ({
  key,
  title,
  href: start,
  groups: groups.map(group),
})

export const theme: ThemeConfig = {
  brand: { text: 'KickJS', logo: '/logo.svg' },
  siteUrl: 'https://kickjs.app',
  // The plugin's `site.image`, repeated here so each page's TechArticle JSON-LD
  // carries it: the theme reads the picture from the theme config, not from the
  // plugin's.
  image: '/og-image.png',
  sections: [
    section('guide', 'Guide', '/guide/getting-started', sharedSidebar['/guide/']),
    section('api', 'API', '/api/kickjs', sharedSidebar['/api/']),
    section('schemas', 'Schemas', '/schemas', sharedSidebar['/schemas/']),
    section('examples', 'Examples', '/examples', sharedSidebar['/examples/']),
  ],
  social: [
    { label: 'GitHub', href: 'https://github.com/forinda/kick-js', icon: 'github' },
    { label: 'npm', href: 'https://www.npmjs.com/package/@forinda/kickjs', icon: 'npm' },
  ],
  search: true,
  editLink: 'https://github.com/forinda/kick-js/edit/main/docs/src/pages/:file',
  pages,
}
