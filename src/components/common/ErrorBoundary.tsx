import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { reportError } from '@/lib/monitoring'

/** 화면을 그리다 오류가 나도 빈 화면 대신 안내를 보여 주고, 오류는 수집합니다. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportError(error, info.componentStack ? 'render' : undefined)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-6">
        <h1 className="text-xl font-bold">화면을 불러오지 못했어요</h1>
        <p className="text-sm text-muted">잠시 문제가 생겼어요. 새로고침해도 계속되면 공지사항이나 문의처로 알려 주세요.</p>
        <div><Button onClick={() => window.location.reload()}>새로고침</Button></div>
      </div>
    )
  }
}
