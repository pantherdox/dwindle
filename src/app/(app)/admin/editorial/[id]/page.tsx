import { notFound } from "next/navigation";
import { EditorialEditor } from "@/components/admin/editorial-editor";
import { adminGetEditorial } from "@/server/actions/news";

export default async function EditEditorialPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const piece = await adminGetEditorial(id);
  if (!piece) notFound();
  return <EditorialEditor initial={piece} />;
}
