/**
 * AI assistants: connecting them, the person's own (on a server), what
 * they may do and where (Permissions), and what they did (Activity). The
 * desktop app's and a server's, each with its tabs.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import type { LumoviApi } from '@shared/api'
import { useContexts } from '@renderer/hooks/queries'
import { api } from '@renderer/lib/api'
import { cn } from '@renderer/lib/cn'
import { useSession } from '@renderer/state/session'
import { Commands } from '../shell/Commands'
import { PageHeader } from '../shell/PageHeader'
import { ActivityTab } from './ActivityTab'
import { DesktopConnectTab } from './DesktopConnect'
import { PermissionsTab, type Scope } from './PermissionsTab'
import { plural } from './permissions-model'
import { ServerConnectTab, useServerStatus, YourAssistantsTab } from './ServerConnect'

interface Tab {
  path: string
  label: string
  count?: number
  content: ReactNode
}

export function AssistantsPage({ embedded = false }: { embedded?: boolean }) {
  useEffect(() => {
    if (embedded) return
    document.title = 'AI assistants — Lumovi'
  }, [embedded])
  return api.serverAssistants ? (
    <ServerAssistants
      embedded={embedded}
      assistants={api.serverAssistants}
      permissions={api.aiPermissions!}
    />
  ) : (
    <DesktopAssistants
      embedded={embedded}
      assistants={api.assistants!}
      permissions={api.aiPermissions!}
    />
  )
}

function DesktopAssistants({
  embedded,
  assistants,
  permissions,
}: {
  embedded: boolean
  assistants: NonNullable<LumoviApi['assistants']>
  permissions: NonNullable<LumoviApi['aiPermissions']>
}) {
  const contexts = useContexts().data
  return (
    <Page
      embedded={embedded}
      scope="Kubeconfig"
      scopeLine={contexts && plural(contexts.contexts.length, 'context', 'contexts')}
      end={
        contexts && (
          <span className="min-w-0 truncate font-mono text-xs text-ink-3 [direction:rtl]">
            <bdi>{contexts.source}</bdi>
          </span>
        )
      }
      tabs={[
        {
          path: 'connect',
          label: 'Connect',
          content: <DesktopConnectTab assistants={assistants} />,
        },
        {
          path: 'permissions',
          label: 'Permissions',
          content: <PermissionsTab permissions={permissions} scope="desktop" />,
        },
        { path: 'activity', label: 'Activity', content: <ActivityTab /> },
      ]}
    />
  )
}

function ServerAssistants({
  embedded,
  assistants,
  permissions,
}: {
  embedded: boolean
  assistants: NonNullable<LumoviApi['serverAssistants']>
  permissions: NonNullable<LumoviApi['aiPermissions']>
}) {
  const session = useSession()!
  const status = useServerStatus(assistants)
  const contexts = useContexts().data
  const scope: Scope = session.fleet ? 'fleet' : 'single'
  if (!status) return null
  return (
    <Page
      embedded={embedded}
      scope={session.fleet ? 'Fleet' : session.cluster!}
      scopeLine={
        session.fleet && contexts
          ? plural(contexts.contexts.length, 'cluster', 'clusters')
          : undefined
      }
      end={<span className="truncate text-xs text-ink-2">{session.user.name}</span>}
      tabs={
        status.enabled
          ? [
              { path: 'connect', label: 'Connect', content: <ServerConnectTab url={status.url} /> },
              {
                path: 'assistants',
                label: 'Your assistants',
                count: status.clients.length,
                content: <YourAssistantsTab status={status} assistants={assistants} />,
              },
              {
                path: 'permissions',
                label: 'Permissions',
                content: <PermissionsTab permissions={permissions} scope={scope} />,
              },
              { path: 'activity', label: 'Activity', content: <ActivityTab /> },
            ]
          : []
      }
    />
  )
}

/** The page: where it is (and who), its tabs, and the one chosen. */
function Page({
  embedded,
  scope,
  scopeLine,
  end,
  tabs,
}: {
  /** Open inside Settings: no header of its own, and its tab stays in the page. */
  embedded: boolean
  scope: string
  scopeLine?: string
  end?: ReactNode
  tabs: Tab[]
}) {
  const { tab } = useParams()
  const [here, setHere] = useState(tabs[0]?.path)
  const chosen = embedded ? here : tab
  const current = tabs.find(({ path }) => path === chosen)
  if (!embedded && tabs.length && !current) {
    return <Navigate replace to={`/assistants/${tabs[0]!.path}`} />
  }
  const intro =
    api.host === 'desktop'
      ? 'Lumovi is an MCP server, so any AI assistant or agent that speaks MCP can use your clusters through it. Assistants never get more than your kubeconfig allows, and your permissions narrow it further.'
      : 'Lumovi is an MCP server, so any AI assistant or agent that speaks MCP can act as you through it. Assistants never get more than your own access, and your permissions narrow it further.'
  return (
    // Inside Settings it takes the panel's own surface and type, as Appearance does. On its own
    // page it's the gray page, with the large title.
    <div className={cn('vt-page flex h-full flex-col overflow-hidden', !embedded && 'bg-app')}>
      {!embedded && <PageHeader scope={scope} scopeLine={scopeLine} end={end} />}
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div
          className={cn(
            embedded ? 'px-8 pt-5 pb-16 phone:px-4 phone:pt-1' : 'mx-auto max-w-[1240px] px-5 pt-8 pb-16',
          )}
        >
          {embedded ? (
            <>
              <h2 className="text-[17px] leading-6 font-semibold tracking-[-0.01em] text-ink-1">
                AI assistants
              </h2>
              <p className="mt-0.5 text-[13px] text-ink-3">What they may do, wherever they work.</p>
              <p className="mt-3 max-w-[640px] text-[13px] text-ink-2">{intro}</p>
            </>
          ) : (
            <div className="flex flex-wrap items-start gap-4">
              <h1 className="flex-[1_1_420px] text-[28px] leading-[1.15] headline text-ink-1">
                <span className="block">AI assistants</span>
                <span className="block text-ink-3">What they may do, wherever they work.</span>
              </h1>
              <p className="max-w-[520px] flex-[1_1_360px] pt-0.5 text-[13px] text-ink-2">{intro}</p>
            </div>
          )}
          {tabs.length === 0 ? (
            <p className="mt-8 text-[13px] text-ink-2">
              This server’s administrator has turned AI assistants off.
            </p>
          ) : (
            <>
              <nav
                aria-label="AI assistants"
                className="mt-6 flex flex-wrap gap-5 border-b border-line"
              >
                {tabs.map(({ path, label, count }) => (
                  <Link
                    key={path}
                    to={`/assistants/${path}`}
                    replace
                    aria-current={path === chosen ? 'page' : undefined}
                    onClick={
                      embedded
                        ? (event) => {
                            event.preventDefault()
                            setHere(path)
                          }
                        : undefined
                    }
                    className={cn(
                      'flex items-center gap-1.5 py-2.5 text-[13px] transition-colors',
                      path === chosen
                        ? 'font-semibold text-ink-1 shadow-[inset_0_-2px_0_var(--color-ink-1)]'
                        : 'text-ink-2 hover:text-ink-1',
                    )}
                  >
                    {label}
                    {count !== undefined && (
                      <span className="rounded-full bg-surface-3 px-1.5 text-2xs text-ink-2">
                        {count}
                      </span>
                    )}
                  </Link>
                ))}
              </nav>
              <div className="mt-6">{current!.content}</div>
            </>
          )}
        </div>
      </main>
      {!embedded && <Commands />}
    </div>
  )
}
