import ClientTicket from '@/components/support/ClientTicket'
export const metadata = { title: 'Ticket' }
export default function Page({ params }) { return <ClientTicket key={params.id} id={params.id} /> }
