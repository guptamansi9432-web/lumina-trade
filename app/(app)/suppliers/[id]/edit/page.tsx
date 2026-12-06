import { PartyEdit } from '@/components/parties'
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <PartyEdit kind="suppliers" id={(await params).id} /> }
