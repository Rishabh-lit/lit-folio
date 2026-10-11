import { notFound } from "next/navigation";
import { GroupShare } from "../../GroupShare";

export default async function ClientSharePage({ params }: PageProps<"/dashboard/clients/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return <GroupShare clientId={id} folderId={null} />;
}
