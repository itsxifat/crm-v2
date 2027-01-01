import TaskWorkspace from '@/components/tasks/TaskWorkspace'
export const metadata = { title: 'Task' }
export default function Page({ params }) { return <TaskWorkspace key={params.id} id={params.id} /> }
