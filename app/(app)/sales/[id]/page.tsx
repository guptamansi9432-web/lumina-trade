import DocDetail from '@/components/DocDetail'
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <DocDetail kind="sale" id={(await params).id} />
}
