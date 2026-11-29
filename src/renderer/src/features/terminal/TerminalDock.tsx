import {
  AppWindow,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  RotateCw,
  SquareTerminal,
  X,
} from 'lucide-react'
import { ContextMenu, DropdownMenu } from 'radix-ui'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { useLocation } from 'react-router'
import { Button, IconButton } from '@renderer/components/Button'
import { Kbd } from '@renderer/components/Kbd'
import { api } from '@renderer/lib/api'
import { cn } from '@renderer/lib/cn'
import { useSettings } from '@renderer/hooks/settings'
import { useCluster } from '@renderer/state/cluster'
import { usePrefs } from '@renderer/state/prefs'
import { menuContent, menuItem } from '../shell/menu-styles'
import { tabName, useDock, type TerminalTab } from './dock'
import { KeptPanel, KeptTabButton, toggleBelowExpanded } from './Kept'
import { pressed, useKeys } from '@renderer/lib/shortcuts'
import { TerminalNotice, TerminalView, usePhase } from './TerminalView'

/** How tall the dock is unless resized, and the least it can be. */
const HEIGHT = 288
const MIN_HEIGHT = 140
/** How far an arrow key resizes it. */
const STEP = 24

/** Whether focus moved into, or out of, one of the dock's terminals (not its tabs or buttons). */
const inTerminal = (event: FocusEvent) =>
  (event.target as HTMLElement).classList.contains('xterm-helper-textarea')

/**
 * The terminal over a cluster's pages, and the objects kept open below it. Closed, nothing of the
 * terminal stays at the bottom. Full screen, it covers the page. A terminal tab is a shell on this
 * computer, or a pod or node shell placed there. A kept object sits on that same bar.
 */
export function TerminalDock({
  clusters,
}: {
  /**
   * On a page of several clusters: + asks which one a new terminal points at, these its menu's
   * items, each picking one with `pick`. Lumovi never chooses for the person.
   */
  clusters?: (pick: (context: string) => void) => ReactNode
} = {}) {
  const { tabs, kept, order, active, open, present, belowOpen, belowExpanded, maximized, focus } =
    useDock()
  // 终端里正在看的那一个。点了钉在下面的对象之后，active 会离开终端，这里仍留在原来的 tab。
  const remembered = useRef<string | null>(null)
  if (active && tabs.some((tab) => tab.session.id === active)) remembered.current = active
  const shownTerminal =
    tabs.find((tab) => tab.session.id === remembered.current)?.session.id ??
    tabs.at(-1)?.session.id ??
    null
  const dock = useDock.getState()
  const keys = useKeys()
  const { context, namespace } = useCluster()
  const stored = usePrefs((prefs) => prefs.terminalHeight)
  const setStored = usePrefs((prefs) => prefs.setTerminalHeight)
  const section = useRef<HTMLElement>(null)
  const [asking, setAsking] = useState(false)
  const pick = (picked: string) => {
    setAsking(false)
    dock.add(picked, namespace ?? undefined)
  }
  // For the cluster (and namespace) that's open: from here, and from ⌃`, the menu and the palette.
  // (With several, asked; the last terminal is shown again, as ever, without asking.)
  const add = () => (clusters ? setAsking(true) : dock.add(context, namespace ?? undefined))
  const toggle = () =>
    clusters && dock.tabs.length === 0
      ? setAsking(true)
      : dock.toggle(context, namespace ?? undefined)
  // The first, picked: + then Enter takes it (once the menu has taken focus itself).
  const menu = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!asking) return
    const frame = requestAnimationFrame(() =>
      menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus(),
    )
    return () => cancelAnimationFrame(frame)
  }, [asking])
  const asks = useRef<(fresh: boolean) => void>(undefined)
  useEffect(() => {
    asks.current = (fresh) => (fresh ? add() : toggle())
  })
  const several = Boolean(clusters)
  useEffect(() => {
    if (several) {
      useDock.setState({ here: undefined, ask: (fresh) => asks.current?.(fresh) })
      return () => useDock.setState({ ask: undefined })
    }
    useDock.setState({ here: { context, namespace: namespace ?? undefined } })
    return () => useDock.setState({ here: undefined })
  }, [context, namespace, several])

  // What's asked to be focused (a new tab, a pasted command…), once it's shown: after a dialog
  // or the palette that asked has given focus back to what opened it.
  useEffect(() => {
    if (!open) return
    const timer = setTimeout(() => {
      // Not from a tab's name being edited (double-clicked, its first click shows the tab).
      if (document.activeElement instanceof HTMLInputElement) return
      useDock
        .getState()
        .tabs.find((tab) => tab.session.id === shownTerminal)
        ?.session.focus()
    })
    return () => clearTimeout(timer)
  }, [open, shownTerminal, focus])
  // Closed (or gone with the page), no terminal has focus: ⌘W is the window's again. And
  // if one had it (closed with ⌃`, its last tab closed), the page has it back.
  const panels = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (open) return () => api.desktop!.setTerminalFocus(false)
    const focused = document.activeElement
    if (focused === document.body || panels.current!.contains(focused)) {
      document.getElementById('content')!.focus()
    }
  }, [open])

  // 全屏盖住页面，侧栏换页时收起，和 Hide the tabs below 一样。还原时页面仍在上面，终端留在底部。
  const { pathname } = useLocation()
  const path = useRef(pathname)
  useEffect(() => {
    if (path.current === pathname) return
    path.current = pathname
    const dock = useDock.getState()
    if (dock.open && dock.maximized) dock.toggleOpen()
  }, [pathname])

  /** As tall as it may be: the page it shares. */
  const tallest = () => section.current!.parentElement!.clientHeight
  const resize = (to: number) => {
    setStored(Math.round(Math.min(tallest(), Math.max(MIN_HEIGHT, to))))
    dock.setMaximized(false)
    useDock.setState({ belowExpanded: false })
  }
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    const handle = event.currentTarget
    const bottom = section.current!.getBoundingClientRect().bottom
    handle.setPointerCapture(event.pointerId)
    const move = (moved: globalThis.PointerEvent) => resize(bottom - moved.clientY)
    const up = () => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', up)
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', up)
  }
  const resizeKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const by = ({ ArrowUp: STEP, ArrowDown: -STEP } as Record<string, number>)[event.key]
    if (by === undefined) return
    event.preventDefault()
    // From the height as kept (the page may not show the last step yet), or as shown.
    resize((usePrefs.getState().terminalHeight ?? section.current!.offsetHeight) + by)
  }
  // The dock's own keys, which its terminals leave to it, as Settings has them (macOS's ⌘T and
  // ⌘W come from the main process, before the menu has them).
  // 终端和 Overview 共用这一条。顶栏关掉终端后，钉住的对象还留在栏上。
  const visible = order.filter((id) =>
    tabs.some((tab) => tab.session.id === id) ? present : kept.some((each) => each.id === id),
  )
  const shownId = (visible.includes(active ?? '') ? active : visible.at(-1)) ?? null
  const showingTerminal = Boolean(
    shownId && present && open && tabs.some((tab) => tab.session.id === shownId),
  )
  const showingKept = Boolean(
    shownId && belowOpen && kept.some((each) => each.id === shownId),
  )
  const contentOpen = showingTerminal || showingKept
  // 关掉 Keep open below：终端按自己的高度停在页面里，铺满再盖住。打开时整条栏改成 overlay。
  const openBelow = useSettings().data?.openBelow === true
  const overlay = openBelow && contentOpen
  const [page, setPage] = useState(0)
  useLayoutEffect(() => {
    const parent = section.current?.parentElement
    if (!parent || !overlay || !belowExpanded) return
    const apply = () => setPage(parent.clientHeight)
    apply()
    const observer = new ResizeObserver(apply)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [overlay, belowExpanded])
  const openHeight = openBelow
    ? `${Math.max(MIN_HEIGHT, belowExpanded ? Math.round(page * 0.85) : (stored ?? HEIGHT))}px`
    : maximized
      ? '100%'
      : `${Math.max(MIN_HEIGHT, stored ?? HEIGHT)}px`
  const fold = () => {
    const state = useDock.getState()
    const onKept = state.kept.some((each) => each.id === shownId)
    if (onKept) {
      if (state.belowOpen) useDock.setState({ belowOpen: false })
      else if (shownId) state.select(shownId)
      return
    }
    if (state.open) state.toggleOpen()
    else if (shownId) state.select(shownId)
    else state.toggle(context, namespace ?? undefined)
  }
  const shortcuts = (event: KeyboardEvent<HTMLElement>) => {
    if (!contentOpen) return
    const step = pressed(event, 'terminal.next') ? 1 : pressed(event, 'terminal.previous') ? -1 : 0
    if (step !== 0) {
      if (!showingTerminal) return
      event.preventDefault()
      dock.step(step)
    } else if (pressed(event, 'terminal.close')) {
      if (!shownId) return
      event.preventDefault()
      dock.close(shownId)
    } else if (pressed(event, 'terminal.new')) {
      event.preventDefault()
      add()
    }
  }

  return (
    <>
    {overlay && (
      <div
        aria-hidden
        onClick={fold}
        className="absolute inset-0 z-10 animate-fade-in bg-black/30"
      />
    )}
    <section
      ref={section}
      aria-label="Tabs below"
      style={contentOpen ? { height: openHeight } : undefined}
      onKeyDown={shortcuts}
      // A terminal's ⌘ keys are its own; elsewhere below, only ⌘W is (it closes the tab shown).
      onFocus={(event) => api.desktop!.setTerminalFocus(inTerminal(event) ? true : 'below')}
      onBlur={(event) => {
        if (!section.current!.contains(event.relatedTarget as Node | null)) {
          api.desktop!.setTerminalFocus(false)
        }
      }}
      className={cn(
        'flex flex-col bg-surface-2',
        // 收起只留栏。Keep open below 打开时盖在页面上；关掉时终端停在页面里，铺满才盖住。
        overlay
          ? 'absolute inset-x-0 bottom-0 z-20 border-t border-line shadow-pop'
          : contentOpen && maximized
            ? 'absolute inset-0 z-20 border-t border-line'
            : 'relative shrink-0 border-t border-line',
        !present && kept.length === 0 && 'hidden',
      )}
    >
      {contentOpen && (
        // Taller or shorter: dragged, or with the arrow keys.
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize the tabs below"
          tabIndex={0}
          onPointerDown={drag}
          onKeyDown={resizeKeys}
          className="group absolute inset-x-0 -top-1.5 z-10 h-3 cursor-row-resize outline-none"
        >
          <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-transparent transition-colors group-hover:bg-accent/60 group-focus-visible:bg-accent" />
        </div>
      )}
      {/* As tall as the sidebar's footer, its top border in line with the footer's. */}
      <header
        className={cn(
          'flex h-[39px] shrink-0 items-center gap-1 pr-2 pl-2',
          contentOpen && 'border-b border-line',
        )}
      >
        <div
          role="tablist"
          aria-label="Tabs below"
          className="flex min-w-0 items-center gap-0.5 overflow-x-auto"
        >
          {order.map((id) => {
            const terminal = tabs.find((tab) => tab.session.id === id)
            if (terminal) {
              if (!present) return null
              return (
                <Tab key={id} tab={terminal} selected={showingTerminal && id === shownId} />
              )
            }
            const object = kept.find((each) => each.id === id)
            return (
              object && (
                <KeptTabButton key={id} kept={object} selected={showingKept && id === shownId} />
              )
            )
          })}
        </div>
        {clusters ? (
          <DropdownMenu.Root open={asking} onOpenChange={setAsking}>
            <DropdownMenu.Trigger asChild>
              <IconButton
                label={keys.label('New terminal', 'new-terminal')}
                className="size-7 shrink-0"
              >
                <Plus />
              </IconButton>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                side="top"
                align="start"
                sideOffset={6}
                className={cn(menuContent, 'w-72')}
                ref={menu}
              >
                <DropdownMenu.Label className="px-2 pt-1.5 pb-1 text-2xs font-medium tracking-wider text-ink-3 uppercase">
                  Open a terminal on
                </DropdownMenu.Label>
                {clusters(pick)}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        ) : (
          <IconButton
            label={keys.label('New terminal', 'new-terminal')}
            className="size-7 shrink-0"
            onClick={add}
          >
            <Plus />
          </IconButton>
        )}
        <span className="flex-1" />
        {contentOpen && openBelow && (
          <IconButton
            label={belowExpanded ? 'Restore' : 'Expand to 85%'}
            className="size-7"
            onClick={toggleBelowExpanded}
          >
            {belowExpanded ? <Minimize2 /> : <Maximize2 />}
          </IconButton>
        )}
        {contentOpen && !openBelow && (showingTerminal || maximized) && (
          <IconButton
            label={maximized ? 'Restore the tabs below' : 'Maximize the tabs below'}
            className="size-7"
            onClick={() => dock.setMaximized(!maximized)}
          >
            {maximized ? <Minimize2 /> : <Maximize2 />}
          </IconButton>
        )}
        <IconButton
          label={`${contentOpen ? 'Hide' : 'Show'} the tabs below`}
          aria-expanded={contentOpen}
          aria-controls="terminal-panels"
          className="size-7"
          onClick={fold}
        >
          {contentOpen ? <ChevronDown /> : <ChevronUp />}
        </IconButton>
      </header>
      <div
        ref={panels}
        id="terminal-panels"
        hidden={!showingTerminal}
        className="relative flex min-h-0 flex-1"
      >
        {tabs.map((tab) => (
          <Panel key={tab.session.id} tab={tab} shown={tab.session.id === shownTerminal} />
        ))}
      </div>
      <div id="kept-panels" hidden={!showingKept} className="relative flex min-h-0 flex-1">
        {kept.map((each) => (
          <KeptPanel key={each.id} kept={each} shown={each.id === shownId} />
        ))}
      </div>
    </section>
    </>
  )
}

/** 底栏上怎么称呼这个 tab：Pod、Node 用对象名，本机终端仍用集群名。 */
function shellLabel(tab: TerminalTab): { name: string; detail?: string } {
  const request = tab.session.request
  if (request.target === 'container' || request.target === 'attach') {
    return { name: request.pod, detail: 'pod' }
  }
  if (request.target === 'node') return { name: request.node, detail: 'node' }
  return { name: tab.title ?? tab.context, ...(tab.title ? {} : { detail: tab.namespace }) }
}

function Tab({ tab, selected }: { tab: TerminalTab; selected: boolean }) {
  const phase = usePhase(tab.session)
  const dock = useDock.getState()
  const keys = useKeys()
  const [renaming, setRenaming] = useState(false)
  // (One whose shell ended as Lumovi quit says so: "ended", where a shell that exited says that.)
  const ended = phase.state === 'ended' || phase.state === 'failed'
  const word = tab.quit ? 'ended' : ended ? 'exited' : undefined
  const id = tab.session.id
  const { name, detail } = shellLabel(tab)
  // Renamed, it's shown (its name is edited where it's selected).
  const rename = () => {
    if (!selected) dock.select(id)
    setRenaming(true)
  }
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>
        <div
          className={cn(
            'group flex h-7 shrink-0 items-center rounded-md text-xs transition-colors',
            selected
              ? 'bg-surface-3 text-ink-1'
              : 'text-ink-2 hover:bg-surface-3/60 hover:text-ink-1',
          )}
        >
          {renaming ? (
            <Rename tab={tab} onDone={() => setRenaming(false)} />
          ) : (
            <button
              type="button"
              role="tab"
              aria-label={`${name}${detail ? `, ${detail}` : ''}${word ? `, ${word}` : ''}`}
              id={`terminal-tab-${id}`}
              aria-selected={selected}
              aria-controls={`terminal-${id}`}
              onClick={() => dock.select(id)}
              onDoubleClick={rename}
              onKeyDown={(event) => {
                if (event.key === 'F2') rename()
              }}
              className="flex h-full items-center gap-1.5 rounded-md pr-1 pl-2.5 outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {/* Live isn't a status, nor something to act on: not blue. */}
              <SquareTerminal
                className={cn(
                  'size-3.5',
                  word ? 'text-ink-3' : selected ? 'text-ink-1' : 'text-ink-2',
                )}
              />
              <span className="max-w-48 truncate font-medium">{name}</span>
              {detail && <span className="text-ink-3">{detail}</span>}
              {word && <span className="text-ink-3 italic">{word}</span>}
            </button>
          )}
          <button
            type="button"
            aria-label={`Close the terminal ${name}`}
            onClick={() => dock.close(id)}
            className={cn(
              'mr-1 grid size-5 place-items-center rounded text-ink-3 outline-none hover:bg-line hover:text-ink-1 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-accent',
              selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
            )}
          >
            <X className="size-3" />
          </button>
        </div>
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        {/* Focus goes where what's picked puts it: the name being changed, or the terminal. */}
        <ContextMenu.Content
          className={menuContent}
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <ContextMenu.Item className={menuItem} onSelect={rename}>
            <Pencil className="size-4 text-ink-3" />
            <span className="flex-1">Rename…</span>
            <Keys keys={['F2']} />
          </ContextMenu.Item>
          <ContextMenu.Item
            className={menuItem}
            onSelect={() => dock.add(tab.context, tab.namespace)}
          >
            <Plus className="size-4 text-ink-3" />
            <span className="flex-1">New terminal like it</span>
          </ContextMenu.Item>
          {/* (Its shell goes with it, running: one that ended has none to take.) */}
          <ContextMenu.Item
            className={cn(menuItem, 'data-[disabled]:opacity-45')}
            disabled={tab.quit || phase.state !== 'open'}
            onSelect={() => dock.moveOut(id)}
          >
            <AppWindow className="size-4 text-ink-3" />
            <span className="flex-1">Move to a new window</span>
          </ContextMenu.Item>
          <ContextMenu.Separator className="my-1 h-px bg-line" />
          <ContextMenu.Item className={menuItem} onSelect={() => dock.close(id)}>
            <X className="size-4 text-ink-3" />
            <span className="flex-1">Close</span>
            {keys.caps('terminal.close') && <Keys keys={keys.caps('terminal.close')!} />}
          </ContextMenu.Item>
          <ContextMenu.Item className={menuItem} onSelect={() => dock.closeOthers(id)}>
            <span className="size-4" />
            <span className="flex-1">Close the others</span>
          </ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  )
}

/** A tab's name, being changed: Enter keeps it, Escape doesn't, an empty one goes back. */
function Rename({ tab, onDone }: { tab: TerminalTab; onDone: () => void }) {
  const [name, setName] = useState(tab.title ?? tab.context)
  const input = useRef<HTMLInputElement>(null)
  // Focused once a menu that asked for it has closed (and done with focus).
  useEffect(() => {
    const timer = setTimeout(() => {
      input.current!.focus()
      input.current!.select()
    })
    return () => clearTimeout(timer)
  }, [])
  const keep = () => {
    useDock.getState().rename(tab.session.id, name)
    onDone()
  }
  return (
    <input
      aria-label="Terminal name"
      value={name}
      ref={input}
      onChange={(event) => setName(event.target.value)}
      onBlur={keep}
      onKeyDown={(event) => {
        if (event.key === 'Enter') keep()
        if (event.key === 'Escape') {
          event.preventDefault()
          onDone()
          useDock.getState().refocus()
        }
      }}
      spellCheck={false}
      className="mx-1 h-6 w-36 rounded border border-accent bg-surface px-1.5 text-xs text-ink-1 ring-3 ring-accent-soft outline-none"
    />
  )
}

/** Keys, as a menu shows its shortcuts. */
function Keys({ keys }: { keys: string[] }) {
  return (
    <span className="flex gap-0.5">
      {keys.map((key) => (
        <Kbd key={key}>{key}</Kbd>
      ))}
    </span>
  )
}

/** A terminal's tab, shown: here, or alone in a window of its own. */
export function Panel({ tab, shown }: { tab: TerminalTab; shown: boolean }) {
  const phase = usePhase(tab.session)
  const dock = useDock.getState()
  const ended = tab.quit
    ? 'The shell ended when Lumovi quit.'
    : phase.state === 'failed'
      ? phase.error
      : phase.state === 'ended'
        ? `The shell exited with code ${phase.exit.code}.`
        : undefined
  return (
    <div
      role="tabpanel"
      id={`terminal-${tab.session.id}`}
      aria-labelledby={`terminal-tab-${tab.session.id}`}
      hidden={!shown}
      className="absolute inset-0 flex flex-col"
    >
      <TerminalView
        session={tab.session}
        label={`Terminal ${tabName(tab)}`}
        owned={false}
        dimmed={Boolean(ended)}
        idle={tab.quit}
      >
        {ended && (
          <TerminalNotice
            {...(tab.quit
              ? {
                  detail:
                    'A terminal’s shell can’t outlive Lumovi. Its name, cluster and namespace are kept for a new one.',
                }
              : {})}
            actions={
              tab.session.request.target === 'local' ? (
                <Button variant="primary" onClick={() => dock.restart(tab.session.id)}>
                  <RotateCw /> {tab.quit ? 'Start a new shell' : 'Restart'}
                </Button>
              ) : (
                <Button onClick={() => dock.close(tab.session.id)}>
                  <X /> Close
                </Button>
              )
            }
          >
            {ended}
          </TerminalNotice>
        )}
      </TerminalView>
    </div>
  )
}
