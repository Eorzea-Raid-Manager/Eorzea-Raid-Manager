import { useEffect } from 'react'

const MESSAGE = '저장하지 않은 변경 사항이 있어요. 이 화면을 떠날까요?'

/**
 * 저장하지 않은 변경이 있을 때 새로고침·탭 닫기·앱 안 링크 이동을 확인합니다.
 * BrowserRouter에서는 useBlocker를 쓸 수 없어, 링크 클릭을 캡처 단계에서 가로챕니다.
 * (브라우저 뒤로가기 버튼은 막지 못해요.)
 */
export function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return
      const url = new URL(a.href, window.location.href)
      if (url.origin !== window.location.origin) return
      if (url.pathname === window.location.pathname && url.search === window.location.search) return
      if (!window.confirm(MESSAGE)) { e.preventDefault(); e.stopPropagation() }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [dirty])
}
