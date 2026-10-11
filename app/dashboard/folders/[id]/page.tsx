import { notFound } from "next/navigation";
import { sql } from "@/lib/db";
import { GroupShare } from "../../GroupShare";

export default async function FolderSharePage({ params }: PageProps<"/dashboard/folders/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [folder] = await sql`SELECT client_id FROM folders WHERE id = ${id}`;
  if (!folder) notFound();
  return <GroupShare clientId={folder.client_id} folderId={id} />;
}
