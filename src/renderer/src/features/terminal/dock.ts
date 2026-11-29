/**
 * The desktop app's tabs below a cluster's pages, each window's own: terminals on this computer,
 * and objects kept open there from the detail panel (a pod's logs, a Deployment's metrics…). They
 * stay while the tabs below are hidden and while other pages (and clusters) are open; closing a
 * terminal's tab ends its shell.
 */
import { create } from 'zustand'
import type { MovedTab } from '@shared/api'
import { api } from '@renderer/lib/api'
import type { ObjectRef } from '@renderer/lib/routes'
import { TerminalSession, type HandedShell } from './session'

export interface TerminalTab {
  session: TerminalSession
  /** The cluster kubectl points at there, and its namespace (the context's own unless set). */
  context: string
  namespace?: string
  /** What it's called, once renamed. */
  title?: string
  /** Its shell ended when Lumovi quit: kept, with its name and where, for a new one. */
  quit?: true
}

/** An object kept open below: in its cluster, on one of its tabs, which it keeps as it's shown. */
export interface KeptTab {
  id: string
  context: string
  object: ObjectRef
  /** The detail's tab it's on ("overview", "logs"…). */
  tab: string
  /** When it was found deleted: its last view stays until the tab's closed. */
  deletedAt?: number
  /** Since when its cluster hasn't answered (Lumovi tries again on its own). */
  unreachableSince?: number
  /**
   * Opened again as Lumovi did, on a cluster that signs in through a program: not read until
   * someone picks it, asks with Read it now, or opens its cluster in this window. (Shown as Lumovi
   * opens, because it was when it quit, isn't asking: nothing opens a browser by itself.)
   */
  waiting?: true
}

/** What a window has below, as it keeps it for when Lumovi opens it again. */
export interface BelowSnapshot {
  open: boolean
  maximized: boolean
  /** The tab shown, by its place among them. */
  shown?: number
  tabs: (
    | { kind: 'terminal'; context: string; namespace?: string; title?: string }
    | { kind: 'kept'; context: string; object: ObjectRef; tab: string }
  )[]
}

/** The most tabs a window opens again with. */
const RESTORED_MOST = 50

/** What a tab says: its own name, or its cluster (and namespace). */
export function tabName(tab: TerminalTab): string {
  return tab.title ?? `${tab.context}${tab.namespace ? `, namespace ${tab.namespace}` : ''}`
}

interface Dock {
  tabs: TerminalTab[]
  /** The objects kept open below. */
  kept: KeptTab[]
  /** Every tab below, terminals' and kept objects' alike, by id, in the bar's order. */
  order: string[]
  /** The detail panel's object and the tab it shows: what the palette keeps open below. */
  panelTab?: { ref: string; tab: string }
  /** The tab shown, by its id (a terminal's is its session's). */
  active: string | null
  open: boolean
  /**
   * The bottom bar is on the page. False after the header closes the terminal: nothing stays
   * below. Hide the tabs below only folds the panels and leaves this bar.
   */
  present: boolean
  /** Kept objects, shown in their own strip. Not the terminal. */
  belowOpen: boolean
  /** 下方对象放大到页面的 85%。再点一次还原。 */
  belowExpanded: boolean
  maximized: boolean
  /** Asks the dock to focus the shown terminal (a counter: each ask is new). */
  focus: number
  /**
   * Where a new terminal points: the cluster whose pages are shown, and their
   * namespace (the one picked, else its context's). None on the start screen.
   */
  here?: { context: string; namespace?: string }
  /**
   * On a page of several clusters, where there's no one cluster `here`: asks which one a terminal
   * points at (never chosen for the person). `fresh`, a new one; else the last one, or a new one.
   */
  ask?: (fresh: boolean) => void
  /** A new terminal for `context`, shown at once. */
  add(context: string, namespace?: string): TerminalTab
  /**
   * Keeps an object open below, on `tab`, and shows that strip. A shell tab is kept on its
   * overview: a pod or node shell joins the terminal only through `place`.
   */
  keep(context: string, object: ObjectRef, tab: string): KeptTab
  /**
   * Moves a shell that is already running (a pod's, a node's) into the terminal and shows it.
   * The panel lets go of it afterwards; the terminal holds it.
   */
  place(
    session: TerminalSession,
    where: { context: string; namespace?: string; title: string },
  ): void
  /** The kept object, where it is. */
  keptOf(context: string, object: ObjectRef): KeptTab | undefined
  /** A kept object's tab, as it's shown. */
  setKeptTab(id: string, tab: string): void
  /** What became of a kept object: deleted, its cluster out of reach, or neither again. */
  setKeptState(id: string, state: Pick<KeptTab, 'deletedAt' | 'unreachableSince'>): void
  /** Ends a terminal, or lets a kept object go; hidden once the last one is gone. */
  close(id: string): void
  /**
   * Moves a tab into a window of its own: a terminal's shell goes on there, running. (Only a
   * terminal whose shell is open: one that ended has nothing to take.)
   */
  moveOut(id: string): void
  /**
   * A tab taken from here, to go to another page: a terminal's shell with it, running (its
   * terminal here let go of, not ended). None for a terminal whose shell isn't open.
   */
  take(id: string): MovedTab | undefined
  /** A tab come here from a window of its own (or into one), shown: its running shell taken on. */
  receive(tab: MovedTab): void
  /** Closes every tab but this one. */
  closeOthers(id: string): void
  /** Names a terminal; an empty name goes back to its cluster's. */
  rename(id: string, title: string): void
  /** Shows the next tab (or, -1, the one before), round. */
  step(by: 1 | -1): void
  /** Gives the shown terminal focus again (after its tab's name was edited, say). */
  refocus(): void
  /** Starts the shell again, in the same tab. */
  restart(id: string): void
  /** Shows a tab (opening the tabs below, from its bar): a kept object waiting reads, asked for. */
  select(id: string): void
  /**
   * A terminal: the last one shown is shown (opening the tabs below), or one is opened for
   * `context` if there's none; shown already, the tabs below are hidden.
   */
  toggle(context: string, namespace?: string): void
  /** Shows the tabs below, on the tab last shown, or hides them. The bar stays. */
  toggleOpen(): void
  /** Puts the terminal away: no bar left below. The header button. */
  dismiss(): void
  /** What this window has below, to keep for when Lumovi opens it again. */
  snapshot(): BelowSnapshot
  /**
   * Opens with what the window had below as Lumovi last closed (`kept`, checked here: it's
   * only data). Terminals come back ended, their names and places kept; kept objects come back
   * as just opened, waiting where their cluster signs in through a program (`signsIn`).
   */
  restore(kept: unknown, signsIn: (context: string) => boolean): void
  /** A waiting kept object may now be read. */
  read(id: string): void
  setMaximized(maximized: boolean): void
  setPanelTab(panelTab: { ref: string; tab: string } | undefined): void
  /**
   * Types a command into the shown terminal (or a new one for `context`) for
   * the person to run: it isn't run until they press Enter.
   */
  paste(context: string, text: string): void
}

const tabFor = (context: string, namespace?: string, handed?: HandedShell): TerminalTab => ({
  session: new TerminalSession({ target: 'local', context, namespace }, handed),
  context,
  namespace,
})

const same = (a: ObjectRef, b: ObjectRef) =>
  a.kind === b.kind && a.name === b.name && (a.namespace ?? '') === (b.namespace ?? '')

export const useDock = create<Dock>()((set, get) => {
  /** The terminal shown, or last shown: what ⌃` and the bar's left button show. */
  let lastTerminal: string | null = null
  const isTerminal = (id: string | null) => get().tabs.some((tab) => tab.session.id === id)
  const show = (id: string) => {
    if (isTerminal(id)) lastTerminal = id
  }
  /** A tab gone from here (its shell ended, or gone on elsewhere): the next one shown. */
  const forget = (id: string) => {
    const { order, active } = get()
    if (lastTerminal === id) lastTerminal = null
    const index = order.indexOf(id)
    const rest = order.filter((each) => each !== id)
    // The neighbour takes its place: the one after it, or before it at the end.
    const next = rest[Math.min(index, rest.length - 1)] ?? null
    if (active === id && next) show(next)
    const terminalsLeft = get().tabs.some((tab) => tab.session.id !== id)
    set((dock) => ({
      tabs: dock.tabs.filter((tab) => tab.session.id !== id),
      kept: dock.kept.filter((each) => each.id !== id),
      order: rest,
      active: active === id ? next : active,
      // 最后一个 shell 关掉后，底栏一并收起。还有 shell 时，钉住的对象那一条单独留着。
      open: dock.open && terminalsLeft,
      present: dock.present && terminalsLeft,
      belowOpen: get().belowOpen && get().kept.some((each) => each.id !== id),
      focus: dock.focus + 1,
    }))
  }
  return {
    tabs: [],
    kept: [],
    order: [],
    active: null,
    open: false,
    present: false,
    belowOpen: false,
    belowExpanded: false,
    // 第一次打开是铺满。Restore 之后保持还原，直到再 Maximize。
    maximized: true,
    focus: 0,
    add(context, namespace) {
      const tab = tabFor(context, namespace)
      tab.session.start()
      lastTerminal = tab.session.id
      set((dock) => ({
        tabs: [...dock.tabs, tab],
        order: [...dock.order, tab.session.id],
        active: tab.session.id,
        open: true,
        present: true,
        focus: dock.focus + 1,
      }))
      return tab
    },
    keep(context, object, tab) {
      // Shell 留在详情里。钉到下面会在底部再开一个 shell，看起来就像进了顶部终端。
      const on = tab === 'shell' ? 'overview' : tab
      const there = get().keptOf(context, object)
      if (there) {
        if (there.tab === 'shell') get().setKeptTab(there.id, 'overview')
        get().select(there.id)
        return get().keptOf(context, object) ?? there
      }
      const kept: KeptTab = { id: crypto.randomUUID(), context, object, tab: on }
      set((dock) => ({
        kept: [...dock.kept, kept],
        order: [...dock.order, kept.id],
        active: kept.id,
        belowOpen: true,
      }))
      return kept
    },
    place(session, where) {
      const there = get().tabs.find((tab) => tab.session.id === session.id)
      if (there) {
        lastTerminal = there.session.id
        set((dock) => ({
          active: there.session.id,
          open: true,
          present: true,
          focus: dock.focus + 1,
        }))
        return
      }
      // 面板还握着这次会话。先在这里握住，面板卸下时才不会把它关掉。
      session.hold()
      const tab: TerminalTab = {
        session,
        context: where.context,
        ...(where.namespace ? { namespace: where.namespace } : {}),
        title: where.title,
      }
      lastTerminal = session.id
      set((dock) => ({
        tabs: [...dock.tabs, tab],
        order: [...dock.order, session.id],
        active: session.id,
        open: true,
        present: true,
        focus: dock.focus + 1,
      }))
    },
    keptOf(context, object) {
      return get().kept.find((each) => each.context === context && same(each.object, object))
    },
    setKeptTab(id, tab) {
      set((dock) => ({
        kept: dock.kept.map((each) => (each.id === id ? { ...each, tab } : each)),
      }))
    },
    setKeptState(id, { deletedAt, unreachableSince }) {
      set((dock) => ({
        kept: dock.kept.map((each) =>
          each.id === id ? { ...each, deletedAt, unreachableSince } : each,
        ),
      }))
    },
    close(id) {
      get()
        .tabs.find((tab) => tab.session.id === id)
        ?.session.dispose()
      forget(id)
    },
    moveOut(id) {
      const tab = get().take(id)
      // (Not moved after all: it's back here, its shell with it.)
      if (tab) api.desktop!.moveToWindow(tab).catch(() => get().receive(tab))
    },
    take(id) {
      const terminal = get().tabs.find((tab) => tab.session.id === id)
      const kept = get().kept.find((each) => each.id === id)
      let tab: MovedTab
      if (terminal) {
        if (terminal.quit || terminal.session.phase.state !== 'open') return undefined
        const { context, namespace, title } = terminal
        tab = {
          kind: 'terminal',
          context,
          ...(namespace ? { namespace } : {}),
          ...(title ? { title } : {}),
          shell: terminal.session.handOver(),
        }
      } else if (kept) {
        const { context, object, tab: on, waiting } = kept
        tab = { kind: 'kept', context, object, tab: on, ...(waiting ? { waiting } : {}) }
      } else return undefined
      forget(id)
      return tab
    },
    receive(tab) {
      if (tab.kind === 'kept') {
        const there = get().keptOf(tab.context, tab.object as ObjectRef)
        if (there) return get().select(there.id)
        const kept: KeptTab = {
          id: crypto.randomUUID(),
          context: tab.context,
          object: tab.object as ObjectRef,
          tab: tab.tab,
          ...(tab.waiting ? { waiting: true } : {}),
        }
        return set((dock) => ({
          kept: [...dock.kept, kept],
          order: [...dock.order, kept.id],
          active: kept.id,
          belowOpen: true,
        }))
      }
      // (Its shell running, taken on; else ended, its name and place kept for a new one.)
      const terminal: TerminalTab = {
        ...tabFor(tab.context, tab.namespace, tab.shell),
        ...(tab.title ? { title: tab.title } : {}),
        ...(tab.shell ? {} : { quit: true as const }),
      }
      if (tab.shell) terminal.session.start()
      lastTerminal = terminal.session.id
      set((dock) => ({
        tabs: [...dock.tabs, terminal],
        order: [...dock.order, terminal.session.id],
        active: terminal.session.id,
        open: true,
        present: true,
        focus: dock.focus + 1,
      }))
    },
    closeOthers(id) {
      for (const tab of get().tabs) if (tab.session.id !== id) tab.session.dispose()
      lastTerminal = isTerminal(id) ? id : null
      set((dock) => ({
        tabs: dock.tabs.filter((tab) => tab.session.id === id),
        kept: dock.kept.filter((each) => each.id === id),
        order: [id],
        active: id,
        focus: dock.focus + 1,
      }))
    },
    rename(id, title) {
      const name = title.trim() || undefined
      set((dock) => ({
        tabs: dock.tabs.map((tab) => (tab.session.id === id ? { ...tab, title: name } : tab)),
        focus: dock.focus + 1,
      }))
    },
    refocus() {
      set((dock) => ({ focus: dock.focus + 1 }))
    },
    step(by) {
      const ids = get().tabs.map((tab) => tab.session.id)
      if (ids.length === 0) return
      const current = ids.indexOf(get().active ?? '')
      const index = current === -1 ? Math.max(0, ids.indexOf(lastTerminal ?? '')) : current
      get().select(ids[(index + by + ids.length) % ids.length]!)
    },
    restart(id) {
      const index = get().tabs.findIndex((tab) => tab.session.id === id)
      const old = get().tabs[index]!
      old.session.dispose()
      // A new shell, under the same name, in the same place.
      const fresh = { ...tabFor(old.context, old.namespace), title: old.title }
      fresh.session.start()
      lastTerminal = fresh.session.id
      set((dock) => ({
        tabs: dock.tabs.map((tab) => (tab.session.id === id ? fresh : tab)),
        order: dock.order.map((each) => (each === id ? fresh.session.id : each)),
        active: fresh.session.id,
        focus: dock.focus + 1,
      }))
    },
    select(id) {
      show(id)
      const kept = get().kept.some((each) => each.id === id)
      // (Picked, a kept object that waits to be read is asked for: it reads now.)
      // 钉住的对象只打开自己那一条，不把顶部终端打开。
      set((dock) => ({
        active: id,
        open: kept ? dock.open : true,
        present: kept ? dock.present : true,
        belowOpen: kept ? true : dock.belowOpen,
        focus: dock.focus + 1,
        kept: dock.kept.map((each) =>
          each.id === id && each.waiting ? { ...each, waiting: undefined } : each,
        ),
      }))
    },
    toggle(context, namespace) {
      const { open, tabs } = get()
      if (open && tabs.length > 0) return set({ open: false })
      const terminal = tabs.find((tab) => tab.session.id === lastTerminal) ?? tabs.at(-1)
      if (terminal) get().select(terminal.session.id)
      else get().add(context, namespace)
    },
    toggleOpen() {
      const { open, tabs } = get()
      if (open) return set({ open: false })
      const terminal =
        tabs.find((tab) => tab.session.id === lastTerminal) ?? tabs.at(-1)
      if (!terminal) return
      lastTerminal = terminal.session.id
      set((dock) => ({
        open: true,
        present: true,
        active: terminal.session.id,
        focus: dock.focus + 1,
      }))
    },
    dismiss() {
      set({ present: false, open: false })
    },
    setMaximized(maximized) {
      set({ maximized, ...(maximized ? { belowExpanded: false } : {}) })
    },
    snapshot() {
      const { tabs, kept, order, active, open, maximized } = get()
      const shown = active ? order.indexOf(active) : -1
      return {
        open,
        maximized,
        ...(shown >= 0 ? { shown } : {}),
        tabs: order.flatMap((id): BelowSnapshot['tabs'] => {
          const terminal = tabs.find((tab) => tab.session.id === id)
          if (terminal) {
            // Pod、node 的 shell 跟着这次进程走，退出后再打开不会变成一台本机终端。
            if (terminal.session.request.target !== 'local') return []
            const { context, namespace, title } = terminal
            return [{ kind: 'terminal', context, namespace, title }]
          }
          const object = kept.find((each) => each.id === id)
          if (!object) return []
          return [{ kind: 'kept', context: object.context, object: object.object, tab: object.tab }]
        }),
      }
    },
    restore(saved, signsIn) {
      const text = (value: unknown) =>
        typeof value === 'string' && value.length > 0 && value.length <= 253 ? value : undefined
      const { tabs: given, open, maximized, shown } = (saved ?? {}) as Partial<BelowSnapshot>
      if (!Array.isArray(given) || get().order.length > 0) return
      const terminals: TerminalTab[] = []
      const objects: KeptTab[] = []
      const order: string[] = []
      for (const each of given.slice(0, RESTORED_MOST) as Record<string, unknown>[]) {
        const context = text(each?.context)
        if (!context) continue
        if (each.kind === 'terminal') {
          // (Its shell isn't started again by itself: it runs the person's profile.)
          const namespace = text(each.namespace)
          const title = text(each.title)
          const tab: TerminalTab = {
            ...tabFor(context, namespace),
            ...(title ? { title } : {}),
            quit: true,
          }
          terminals.push(tab)
          order.push(tab.session.id)
        } else if (each.kind === 'kept') {
          const object = each.object as Partial<ObjectRef> | undefined
          const kind = text(object?.kind)
          const name = text(object?.name)
          // (Never on a shell, a pod's or a node's: shown, that would start one, or a node's debug
          // pod, before anyone asks. On its overview instead.)
          const saved = text(each.tab) ?? 'overview'
          const tab = saved === 'shell' ? 'overview' : saved
          if (!kind || !name) continue
          const namespace = text(object?.namespace)
          const one: KeptTab = {
            id: crypto.randomUUID(),
            context,
            object: { kind: kind as ObjectRef['kind'], name, ...(namespace ? { namespace } : {}) },
            tab,
            ...(signsIn(context) ? { waiting: true as const } : {}),
          }
          objects.push(one)
          order.push(one.id)
        }
      }
      if (order.length === 0) return
      const active = (typeof shown === 'number' && order[shown]) || order.at(-1)!
      const showingKept = objects.some((one) => one.id === active)
      const wasOpen = open === true
      set({
        tabs: terminals,
        kept: objects,
        order,
        active,
        // 当时看的是钉住的对象：只打开那一条，不把终端打开。
        open: wasOpen && !showingKept && terminals.length > 0,
        present: wasOpen && !showingKept && terminals.length > 0,
        belowOpen: wasOpen && showingKept,
        maximized: maximized === true,
      })
    },
    read(id) {
      set((dock) => ({
        kept: dock.kept.map((each) => (each.id === id ? { ...each, waiting: undefined } : each)),
      }))
    },
    setPanelTab(panelTab) {
      set({ panelTab })
    },
    paste(context, text) {
      const { tabs, active } = get()
      const shown = tabs.find((tab) => tab.session.id === active)
      const ready = shown && ['connecting', 'open'].includes(shown.session.phase.state)
      const tab = ready ? shown : get().add(context)
      tab.session.paste(text)
      show(tab.session.id)
      set((dock) => ({ open: true, present: true, active: tab.session.id, focus: dock.focus + 1 }))
    },
  }
})
