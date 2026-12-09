const TAVILY_URL = "https://api.tavily.com/search";
const TIMEOUT_MS = 20_000;

export type SearchResult = { title: string; url: string; content: string };
export type SearchResponse = { answer: string; results: SearchResult[] };

export function searchConfigured(): boolean {
  return !!process.env.TAVILY_API_KEY;
}

/** A web search through Tavily, the server's own key (TAVILY_API_KEY). */
export async function searchWeb(
  query: string,
  options: { maxResults?: number; topic?: "general" | "news"; days?: number } = {},
): Promise<SearchResponse> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) throw new Error("Pencarian web belum dikonfigurasi (TAVILY_API_KEY).");
  const response = await fetch(TAVILY_URL, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      query,
      max_results: options.maxResults ?? 5,
      topic: options.topic ?? "general",
      ...(options.topic === "news" && options.days ? { days: options.days } : {}),
      search_depth: "basic",
      include_answer: true,
    }),
  });
  if (!response.ok) {
    // The body may echo the request; only the status goes back to the model.
    await response.body?.cancel().catch(() => {});
    if (response.status === 401) throw new Error("Kunci Tavily tidak valid.");
    if (response.status === 429 || response.status === 432) throw new Error("Kuota pencarian Tavily habis.");
    throw new Error(`Tavily membalas HTTP ${response.status}.`);
  }
  const data = (await response.json()) as { answer?: string | null; results?: Partial<SearchResult>[] };
  return {
    answer: data.answer?.trim() ?? "",
    results: (data.results ?? [])
      .filter((r) => typeof r.url === "string")
      .map((r) => ({ title: r.title?.trim() ?? "", url: r.url!, content: r.content?.trim() ?? "" })),
  };
}
