/** Page statuses, set by hand from the dashboard. Shared by server and client code. */
export const STATUSES = [
  { key: "not_started", label: "Not started", className: "bg-stone-100 text-stone-600" },
  { key: "design", label: "Design", className: "bg-violet-100 text-violet-800" },
  { key: "development", label: "Development", className: "bg-sky-100 text-sky-800" },
  { key: "in_progress", label: "In progress", className: "bg-blue-100 text-blue-800" },
  { key: "waiting_client", label: "Waiting on client", className: "bg-amber-100 text-amber-900" },
  { key: "in_review", label: "In review", className: "bg-orange-100 text-orange-800" },
  { key: "on_hold", label: "On hold", className: "bg-red-100 text-red-800" },
  { key: "done", label: "Live / Done", className: "bg-green-100 text-green-800" },
] as const;

export type StatusKey = (typeof STATUSES)[number]["key"];

export const statusOf = (key: string | null | undefined) => STATUSES.find((s) => s.key === key) ?? STATUSES[0];
export const isStatus = (key: unknown): key is StatusKey => STATUSES.some((s) => s.key === key);
