import type { DailyReport } from "../../api";

// Each listed commit's short hash, linked to the commit on GitHub.
export function commitLinks(report: DailyReport) {
  return new Map(
    report.github.flatMap((g) => g.recentCommits.filter((c) => c.hash && c.url).map((c) => [c.hash!, c.url!] as const)),
  );
}

// Report text with the commit hashes split out to render as links.
export function linkParts(text: string, links: Map<string, string>) {
  return text.split(/(?<=• )([0-9a-f]{7})\b/).map((part) => ({ text: part, url: links.get(part) ?? null }));
}
