import { Suspense } from 'react'
import PersonPerformance from '@/components/tasks/PersonPerformance'
import { PageLoader } from '@/components/ui/LoadingSpinner'
export const metadata = { title: 'Performance' }
export default function Page({ params }) { return <Suspense fallback={<PageLoader />}><PersonPerformance key={params.id} id={params.id} /></Suspense> }
