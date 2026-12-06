import DocDetail from '@/components/DocDetail'
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <DocDetail kind="purchase" id={(await params).id} />
}
