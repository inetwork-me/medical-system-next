import { GroupPage } from "@/components/owner/group-page"

export default async function OwnerGroupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <GroupPage id={id} />
}
