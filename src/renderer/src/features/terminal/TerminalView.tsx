import { RotateCw, SquareTerminal } from 'lucide-react'
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { Button } from '@renderer/components/Button'
import { cn } from '@renderer/lib/cn'
import { useDock } from './dock'
import type { Phase, TerminalSession } from './session'

/** Where a session is at, as the page re-renders it. */
export function usePhase(session: TerminalSession): Phase {
  return useSyncExternalStore(session.subscribe, session.getPhase)
}

/**
 * Whether the person's last press was a key rather than a pointer: what tells tabs browsed with
 * the keyboard from a tab that was clicked. (A clicked tab can look keyboard-focused too: Radix
 * focuses it itself as it's pressed.)
 */
let lastPressWasKey = false
addEventListener('keydown', () => void (lastPressWasKey = true), true)
addEventListener('pointerdown', () => void (lastPressWasKey = false), true)

/**
 * Ready to type once connected: focus the terminal unless focus has moved out of
 * the panel, or the tabs are being browsed with the keyboard (arrows would get
 * stuck). Focus is on the body when what had it went away, like Reconnect.
 */
function takeFocus(host: HTMLElement, session: TerminalSession) {
  const active = document.activeElement
  if (!active) return
  const browsing = active.getAttribute('role') === 'tab' && lastPressWasKey
  // 菜单还在关上时也算在这里。底部钉住的 shell 没有 aside，焦点没被挪走时仍进入终端。
  const panel = host.closest('aside')
  const here =
    active === document.body ||
    (panel ? panel.contains(active) : true) ||
    active.closest('[role="menu"]') !== null
  if (here && !browsing) session.focus()
}

/**
 * A session's terminal, shown here while this is. `owned`: the session ends
 * when this goes away (a panel's shell); otherwise its owner ends it (a dock's).
 * `children` float over it: how the shell ended, say.
 */
export function TerminalView({
  session,
  label,
  owned = true,
  focusWhenOpen = false,
  dimmed,
  idle = false,
  children,
}: {
  session: TerminalSession
  /** The terminal's accessible name: "Shell in app". */
  label: string
  owned?: boolean
  /** In a detail panel: takes focus once connected, as long as focus is in the panel. */
  focusWhenOpen?: boolean
  /** Faded, once its shell has ended (with a notice over it, saying so). */
  dimmed: boolean
  /** Its shell isn't started: one that ended as Lumovi quit, until a new one's asked for. */
  idle?: boolean
  children?: ReactNode
}) {
  const host = useRef<HTMLDivElement>(null)
  const phase = usePhase(session)

  useEffect(() => {
    if (!idle) session.start()
    const detach = session.attach(host.current!)
    const release = owned ? session.hold() : undefined
    return () => {
      detach()
      release?.()
    }
  }, [session, owned, idle])

  const open = phase.state === 'open'
  useEffect(() => {
    if (open && focusWhenOpen) takeFocus(host.current!, session)
  }, [open, focusWhenOpen, session])

  return (
    // The terminal keeps the keys it handles (Escape for vi, less…) from reaching the panel.
    <div className="relative flex min-h-0 flex-1 flex-col bg-surface-2">
      {/* The terminal sits on its own layer, so its size can't feed back into the layout. */}
      <div
        role="region"
        aria-label={label}
        aria-busy={phase.state === 'connecting'}
        className={cn('relative min-h-0 flex-1 transition-opacity', dimmed && 'opacity-60')}
      >
        <div ref={host} className="absolute inset-0 px-3 py-2" />
      </div>
      {children}
    </div>
  )
}

/** A card over a terminal: how its shell ended, and what can be done now. */
export function TerminalNotice({
  children,
  detail,
  actions,
}: {
  children: ReactNode
  detail?: ReactNode
  actions: ReactNode
}) {
  return (
    <div
      role="status"
      className="absolute inset-x-4 bottom-4 flex animate-rise items-center gap-3 rounded-xl border border-line-strong bg-surface px-4 py-3 shadow-pop"
    >
      <p className="min-w-0 flex-1 text-[13px] text-ink-1 selectable">
        {children}
        {detail && <span className="mt-0.5 block text-xs text-ink-3">{detail}</span>}
      </p>
      {actions}
    </div>
  )
}

/** 这个 shell 已经不在面板里：它在顶部终端，或者从那里关掉了。 */
export function PlacedShell({
  session,
  onAgain,
}: {
  session: TerminalSession
  onAgain: () => void
}) {
  const open = useDock((dock) => dock.tabs.some((tab) => tab.session.id === session.id))
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="max-w-sm text-[13px] leading-relaxed text-ink-2">
        {open ? 'This shell is open in the terminal.' : 'This shell was closed in the terminal.'}
      </p>
      <div className="flex gap-2">
        {open && (
          <Button
            variant="primary"
            onClick={() => useDock.getState().select(session.id)}
          >
            <SquareTerminal /> Show the terminal
          </Button>
        )}
        <Button variant={open ? 'secondary' : 'primary'} onClick={onAgain}>
          <RotateCw /> {open ? 'Start another' : 'Start again'}
        </Button>
      </div>
    </div>
  )
}
