import DocEdit from '@/components/DocEdit'
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <DocEdit kind="sale" id={(await params).id} />
}
