import type { DeployTarget } from '@tessery/core/domain/types'

export const onProviders = (t?: DeployTarget) => ['git', 'cloud'].includes(t?.kind ?? 'git')
