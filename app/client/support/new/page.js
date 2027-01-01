import NewTicket from '@/components/support/NewTicket'
export const metadata = { title: 'New ticket' }
// ?project=<id> or ?product=<id> chooses what it is about
export default function Page({ searchParams }) { return <NewTicket project={searchParams.project} product={searchParams.product} /> }
