import TicketWorkspace from '@/components/support/TicketWorkspace'
export const metadata = { title: 'Ticket' }
export default function Page({ params }) { return <TicketWorkspace key={params.id} id={params.id} base="/admin/support" projectBase="/admin/projects" /> }
