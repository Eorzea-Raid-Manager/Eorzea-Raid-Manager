import { Link } from 'react-router'
import { buttonClass } from '@/components/ui/Button'

export function NotFoundPage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col items-start justify-center gap-4 px-5">
      <h1 className="text-2xl font-bold">페이지를 찾을 수 없어요</h1>
      <p className="text-sm text-muted">주소가 바뀌었거나 없는 페이지예요.</p>
      <Link to="/" className={buttonClass('secondary')}>처음으로</Link>
    </div>
  )
}
