import DocList, { type DocListParams } from '@/components/DocList'
export default async function Page({ searchParams }: { searchParams: Promise<DocListParams> }) {
  return <DocList kind="sale" sp={await searchParams} />
}
