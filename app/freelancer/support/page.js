import { Suspense } from 'react'
import SupportHome from '@/components/support/SupportHome'
import { PageLoader } from '@/components/ui/LoadingSpinner'
export const metadata = { title: 'Support' }
export default function Page() { return <Suspense fallback={<PageLoader />}><SupportHome base="/freelancer/support" partner /></Suspense> }
