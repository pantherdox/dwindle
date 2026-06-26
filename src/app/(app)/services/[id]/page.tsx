import { notFound } from "next/navigation";
import { getService, getBookableSlots } from "@/server/actions/services";
import { listProfessionalReviews } from "@/server/actions/reviews";
import { ServiceDetailShell } from "@/components/services/detail-shell";
import { auth } from "@/lib/auth";

export default async function ServiceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const svc = await getService(id);
  if (!svc) notFound();

  const session = await auth();
  const meId = session?.user?.id ?? "";
  const isOwner = svc.professional?.id === meId;

  const [slots, reviews] = await Promise.all([
    svc.professional ? getBookableSlots(svc.professional.id) : { slots: [], slotMinutes: 60, timezone: "Asia/Kolkata" },
    svc.professional ? listProfessionalReviews(svc.professional.id) : [],
  ]);

  return <ServiceDetailShell svc={svc} slots={slots} reviews={reviews} isOwner={isOwner} />;
}
