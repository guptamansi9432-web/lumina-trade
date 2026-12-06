import { PartyList } from '@/components/parties'
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) { return <PartyList kind="customers" sp={await searchParams} /> }
