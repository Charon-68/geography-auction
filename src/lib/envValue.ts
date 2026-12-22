/** An environment variable as it was meant: hosting dashboards keep quotes that were pasted with the value. */
export function envValue(raw: string | undefined): string {
  return (raw ?? '').trim().replace(/^(["'])(.*)\1$/, '$2').trim();
}
