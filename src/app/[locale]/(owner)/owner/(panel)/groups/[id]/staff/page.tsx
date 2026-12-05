import { GroupStaffPage } from "@/components/owner/group-staff-page"

export default async function OwnerGroupStaffRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <GroupStaffPage id={id} />
}
