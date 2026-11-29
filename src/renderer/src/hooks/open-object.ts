import { useContext } from 'react'
import type { ResourceKind } from '@shared/resources'
import { api } from '@renderer/lib/api'
import { formatRef, type ObjectRef } from '@renderer/lib/routes'
import { ClusterContext } from '@renderer/state/cluster'
import { useDock } from '@renderer/features/terminal/dock'
import { OPEN_CLUSTER_PARAM } from '@renderer/features/several/set'
import { useSettings } from './settings'
import { useUpdateParams } from './update-params'

export type OpenObject = (kind: ResourceKind, name: string, namespace?: string) => void

/** 把对象放到列表下方，并换掉之前留在下面的。和侧栏一样，一次只开一个。 */
export function openKept(context: string, object: ObjectRef): void {
  const dock = useDock.getState()
  const there = dock.keptOf(context, object)
  for (const each of dock.kept) {
    if (each.id !== there?.id) dock.close(each.id)
  }
  useDock.getState().keep(context, object, 'overview')
}

/**
 * Opens an object in the detail panel, keeping the rest of the URL (list filters, page…). On a
 * page of several clusters, on the cluster it's on: the panel reads it there alone.
 * Settings → Keep open below 打开时改放到列表下方，不留侧栏。
 */
export function useOpenObject(): OpenObject {
  const updateParams = useUpdateParams()
  const cluster = useContext(ClusterContext)
  const openBelow = useSettings().data?.openBelow === true
  return (kind, name, namespace) => {
    if (openBelow && api.host === 'desktop' && cluster) {
      openKept(cluster.context, { kind, name, ...(namespace ? { namespace } : {}) })
      updateParams((params) => {
        params.delete('open')
        params.delete(OPEN_CLUSTER_PARAM)
      })
      return
    }
    updateParams((params) => {
      params.set('open', formatRef({ kind, name, namespace }))
      if (cluster?.oneOfSeveral) params.set(OPEN_CLUSTER_PARAM, cluster.context)
    })
  }
}
