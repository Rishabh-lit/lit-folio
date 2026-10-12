import type { Changes, Content } from "@/lib/content-model";

export type Role = "owner" | "editor" | "commenter";
export type Mode = "view" | "comment" | "edit";
export type Viewport = "desktop" | "laptop" | "tablet" | "mobile";

export type Anchor = {
  selector: string; key: string | null; x: number; y: number; viewport: Viewport; text: string;
  /** Exact text the commenter selected (if they selected text), and where it starts in the element's text. */
  quote?: string; quoteOffset?: number;
};

export type CommentRow = {
  id: string; parent_id: string | null; author_email: string; author_name: string; body: string;
  anchor: Anchor | null; version_number: number | null; resolved: boolean; resolved_by: string | null; created_at: string;
};

export type VersionRow = {
  id: string; number: number; source: "import" | "draft" | "restore"; note: string | null;
  author_name: string; author_email: string; published_by: string; created_at: string; content: Content;
};

export type DraftRow = {
  id: string; status: "editing" | "submitted" | "approved" | "rejected"; changes: Changes;
  review_note: string | null; reviewed_by: string | null; updated_at: string; submitted_at: string | null;
};

export type SubmittedDraft = {
  id: string; author_email: string; author_name: string; changes: Changes; submitted_at: string; base_content: Content;
};

export type ReviewState = {
  page: { id: string; slug: string; title: string; path: string; template: string };
  /** Pixel size of each editable image's original design, by field key (for size recommendations). */
  imageSizes?: Record<string, [number, number]>;
  viewer: { email: string; name: string; popups?: boolean; sound?: boolean };
  role: Role;
  published: { id: string; number: number; content: Content };
  myDraft: DraftRow | null;
  submitted: SubmittedDraft[];
  versions: VersionRow[];
  comments: CommentRow[];
};

export type Preview =
  | { kind: "live" }
  | { kind: "mine" }
  | { kind: "draft"; id: string; label: string }
  | { kind: "version"; number: number };

/** Real device widths. The page renders at this width, then is scaled down to fit the preview area. */
export const VIEWPORTS: Record<Viewport, { label: string; width: number; device: boolean }> = {
  desktop: { label: "Desktop", width: 1920, device: false },
  laptop: { label: "MacBook", width: 1440, device: false },
  tablet: { label: "Tablet", width: 834, device: true },
  mobile: { label: "Mobile", width: 390, device: true },
};
