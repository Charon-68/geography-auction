/** The picture of every flag, by ISO code. Small ones sit in this file, detailed ones load when they are first shown. */
const files = import.meta.glob<string>('../assets/flags/*.svg', { eager: true, query: '?url', import: 'default' });

export const FLAG_IMAGES: Record<string, string> = Object.fromEntries(Object.entries(files).map(([path, url]) => [path.slice(-6, -4), url]));
