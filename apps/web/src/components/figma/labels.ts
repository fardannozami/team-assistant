export const TYPE_LABEL: Record<string, string> = {
  version_saved: "menyimpan versi",
  file_edited: "mengedit",
  commented: "berkomentar",
  comment_replied: "membalas komentar",
  file_updated: "file diperbarui",
  dev_status: "status Dev Mode",
};
export const EDITOR_LABEL: Record<string, string> = { figma: "Design", figjam: "FigJam", slides: "Slides" };

export function when(iso: string) {
  return new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
