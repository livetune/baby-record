import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'

type ToastAction = { label: string; onClick: () => void }
type ToastState = { id: number; message: string; action?: ToastAction } | null

type Ctx = {
  toast: (message: string, action?: ToastAction) => void
  /** 数据变更后递增，页面据此重新拉取 */
  version: number
  refresh: () => void
}

const AppContext = createContext<Ctx>(null as unknown as Ctx)

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ToastState>(null)
  const [version, setVersion] = useState(0)
  const timer = useRef<number>()

  const toast = useCallback((message: string, action?: ToastAction) => {
    window.clearTimeout(timer.current)
    setState({ id: Date.now(), message, action })
    timer.current = window.setTimeout(() => setState(null), action ? 4000 : 2000)
  }, [])

  const refresh = useCallback(() => setVersion((v) => v + 1), [])

  return (
    <AppContext.Provider value={{ toast, version, refresh }}>
      {children}
      {state && (
        <div className="toast" key={state.id}>
          <span>{state.message}</span>
          {state.action && (
            <button
              className="toast-action"
              onClick={() => {
                state.action!.onClick()
                setState(null)
              }}
            >
              {state.action.label}
            </button>
          )}
        </div>
      )}
    </AppContext.Provider>
  )
}

export const useApp = () => useContext(AppContext)
