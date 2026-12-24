const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The page with its own card for chat apps, which read these tags without running the app. */
export function withPreview(html: string, { title, description, url }: { title: string; description: string; url: string }): string {
  const set = (page: string, tag: string, text: string) =>
    page.replace(new RegExp(`(<meta\\s+property="${tag}"\\s+content=")[^"]*`), (_, start: string) => start + escape(text));
  return set(set(set(html, 'og:title', title), 'og:description', description), 'og:url', url);
}
