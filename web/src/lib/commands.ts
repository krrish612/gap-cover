export interface Command {
  id: string;
  label: string;
  /** Shortcut hint shown beside the label, for example "G then M". */
  hint?: string;
  href: string;
}

/** Every word of the query must appear in the label; a label that starts with the query comes first. */
export function filterCommands(commands: readonly Command[], query: string): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...commands];
  const first = words[0] ?? '';
  const matches = commands.filter((c) => {
    const label = c.label.toLowerCase();
    return words.every((w) => label.includes(w));
  });
  const starts = (c: Command) => (c.label.toLowerCase().startsWith(first) ? 0 : 1);
  return matches.sort((a, b) => starts(a) - starts(b));
}
