import { Suspense } from 'react'
import TasksHome from '@/components/tasks/TasksHome'
import { PageLoader } from '@/components/ui/LoadingSpinner'
export const metadata = { title: 'Tasks' }
export default function Page() { return <Suspense fallback={<PageLoader />}><TasksHome /></Suspense> }
