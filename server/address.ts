import http from 'node:http';
import https from 'node:https';
import type { RequestHandler } from 'express';

/** Where the site lives. `index.html` and `public/robots.txt` name it too. */
export const SITE = 'https://huhdle.onrender.com';

/** The pages search engines should know. A new page that stands on its own needs an entry. */
const PAGES = ['/', '/auction', '/daily', '/mapple', '/mapple/learn', '/crew'];

/** Set on a server at an old address, which only sends people here. Render tells every service its own host. */
export const MOVED_TO = process.env.MOVED_TO || (process.env.RENDER_EXTERNAL_HOSTNAME === 'meridian-auction.onrender.com' ? SITE : '');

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

/**
 * The page at the old address. It is not a redirect, because an installed copy of the app ignores those, and because only
 * a page can bring along what the browser saved there (`index.html` unpacks it). The other server may be asleep, so this
 * waits until it answers.
 */
export function withForwarding(html: string): string {
  const notice = `<main class="flex min-h-screen flex-col items-center justify-center p-6 text-center">
      <h1 class="font-display-soft text-4xl font-bold">Meridian is now Huhdle</h1>
      <a id="moved" href="${MOVED_TO}" class="atlas-btn atlas-btn-forest mt-6 px-6 py-3">Open Huhdle</a>
    </main>
    <script>
      (() => {
        let to = '${MOVED_TO}' + location.pathname + location.search;
        try {
          const kept = {};
          let size = 0;
          const saved = Object.entries(localStorage).filter(([key]) => /^meridian_(?!verified_lb|profile_cache)/.test(key));
          // Some browsers take a megabyte of address at most, so a longer save stays behind.
          for (const [key, value] of saved.sort((a, b) => a[1].length - b[1].length)) {
            size += encodeURIComponent(JSON.stringify(value)).length;
            if (size < 900000) kept[key] = value;
          }
          if (size) to += '#moved=' + encodeURIComponent(JSON.stringify(kept));
        } catch {}
        document.getElementById('moved').href = to;
        fetch('${MOVED_TO}/api/health', { mode: 'no-cors' }).catch(() => {}).then(() => location.replace(to));
      })();
    </script>`;
  return html.replace(/<(script type="module"|link rel="modulepreload")[^>]*>(<\/script>)?/g, '').replace('<div id="root"></div>', () => notice);
}

const SENT_ON = ['accept', 'accept-encoding', 'authorization', 'content-length', 'content-type', 'x-firebase-id-token', 'x-player-id'];
const SENT_BACK = ['cache-control', 'content-encoding', 'content-length', 'content-type', 'x-accel-buffering', 'x-content-type-options'];
const pick = (headers: http.IncomingHttpHeaders, names: string[]) =>
  Object.fromEntries(names.flatMap((name) => (headers[name] === undefined ? [] : [[name, headers[name]]])));

/**
 * Hands a call to the server in charge, for apps still open at the old address: rooms can only live on one server.
 * shortcut: they all share this server's address there, and so its rate limits; fine while they are few.
 */
export const passOn: RequestHandler = (req, res) => {
  const { pathname, search } = new URL(req.originalUrl, MOVED_TO); // the path only: a request line can name another host
  const call = (MOVED_TO.startsWith('https:') ? https : http).request(
    MOVED_TO,
    { method: req.method, path: pathname + search, headers: pick(req.headers, SENT_ON) },
    (answer) => {
      res.writeHead(answer.statusCode ?? 502, pick(answer.headers, SENT_BACK));
      answer.on('error', () => res.destroy()).pipe(res);
    }
  );
  call.on('error', () => {
    if (res.headersSent) res.destroy();
    else res.status(502).json({ ok: false, code: 'UNAVAILABLE', message: 'The server did not answer.' });
  });
  res.on('close', () => call.destroy());
  req.pipe(call);
};
