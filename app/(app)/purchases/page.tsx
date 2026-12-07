import DocList from '@/components/DocList'
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string; size?: string }> }) {
  return <DocList kind="purchase" sp={await searchParams} />
}
