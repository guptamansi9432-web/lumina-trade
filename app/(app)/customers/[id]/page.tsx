import { PartyDetail } from '@/components/parties'
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <PartyDetail kind="customers" id={(await params).id} /> }
