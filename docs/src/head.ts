// Runs on every page's <head> after the title template and site tags (clarusjs reads src/head.ts).
// The home page's title is the full name, without the site's " | KickJS" (titleTemplate: false on the VitePress site).
// Every page names its generator.
export function transformHead(head: string, page: { route: string }): string {
  const own =
    page.route === '/' ? head.replace(/(<title>[^<]*) \| KickJS<\/title>/, '$1</title>') : head
  return `${own}<meta name="generator" content="clarusjs">`
}
