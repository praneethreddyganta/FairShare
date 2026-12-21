import GroupApp from "@/components/GroupApp";

export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <GroupApp groupId={id} />;
}
