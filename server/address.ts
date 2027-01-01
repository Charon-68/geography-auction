/** Where the site lives. `index.html` and `public/robots.txt` name it too. */
export const SITE = 'https://huhdle.onrender.com';

/** The pages search engines should know. A new page that stands on its own needs an entry. */
const PAGES = ['/', '/auction', '/daily', '/football', '/mapple', '/mapple/learn', '/crew', '/hangout', '/tiers'];

export const SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${PAGES.map((page) => `  <url><loc>${SITE}${page}</loc></url>`).join('\n')}
</urlset>
`;

/** The app's page with the address search engines should keep: the listed page this one belongs to. */
export function withAddress(html: string, path: string): string {
  const page = PAGES.findLast((p) => p === '/' || `${path}/`.startsWith(`${p}/`));
  return html.replace(/(<link rel="canonical" href="|<meta property="og:url" content=")[^"]*/g, (_, start: string) => `${start}${SITE}${page}`);
}
