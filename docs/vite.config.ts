import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import markdown, { vitepressSlugify } from '@clarusjs/content'
import { themeDocs } from '@clarusjs/theme-docs/vite.js'
import netlify from '@clarusjs/deploy/netlify'

const gaId = process.env.DOCS_GA_ID

export default defineConfig({
  // Fonts stay files: inlined as data: URIs they would load with the CSS on every page, used or not.
  build: { assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined) },
  plugins: [
    themeDocs({
      // The footer with the licence and copyright links (the theme's takes plain text).
      components: { footer: '/src/theme/footer.tscl' },
      llms: {
        title: 'KickJS',
        summary:
          'A decorator-driven TypeScript backend framework powered by Vite, on Express, Fastify or h3.',
        site: 'https://kickjs.app',
      },
    }),
    clarusjs({
      site: { url: 'https://kickjs.app', name: 'KickJS', image: '/og-image.png' },
      head: {
        titleTemplate: '%s | KickJS',
        tags: [
          ['link', { rel: 'icon', type: 'image/svg+xml', href: '/logo.svg' }],
          [
            'meta',
            { name: 'robots', content: 'index, follow, max-image-preview:large, max-snippet:-1' },
          ],
          [
            'meta',
            {
              name: 'google-site-verification',
              content: '7K2ToZEha4-8GYymarMDrEi5pbiAa8Bl8vsAWp4sr2M',
            },
          ],
          ['meta', { name: 'theme-color', content: '#3b82f6' }],
          ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
          ...(gaId
            ? ([
                [
                  'script',
                  { async: '', src: `https://www.googletagmanager.com/gtag/js?id=${gaId}` },
                ],
                [
                  'script',
                  {},
                  `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${gaId}')`,
                ],
              ] as const)
            : []),
        ],
      },
      sources: [
        markdown({
          // VitePress's heading ids, so links into the old site keep their anchors.
          slugify: vitepressSlugify,
          layout: '/src/layouts/docs.tscl',
          components: '/src/components',
          // Numbered lines everywhere, so prose can point at one. Shell blocks
          // (sh, bash, console) stay unnumbered on their own — they are copied,
          // not referred to by line — unless titled or starting with a shebang.
          lineNumbers: true,
          container: { tag: 'callout', from: '@clarusjs/theme-docs/callout.tscl' },
          copy: { tag: 'copy', from: '@clarusjs/theme-docs/copy.tscl', label: true },
          codeGroups: { tag: 'codeTabs', from: '@clarusjs/theme-docs/code-tabs.tscl' },
        }),
      ],
    }),
    // Also writes guide/x.html beside guide/x/index.html, so Netlify serves /guide/x itself — the address the
    // canonical link and sitemap give — instead of redirecting it to /guide/x/.
    netlify(),
  ],
})
