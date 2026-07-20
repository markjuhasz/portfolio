import { lazy, type ComponentType } from 'react'
import type { InteractiveSection } from '@data/essays/types'

export type InteractiveModuleProps = {
  section: InteractiveSection
  mode: string
  onModeChange: (mode: string) => void
}

type RegistryEntry = {
  component: ComponentType<InteractiveModuleProps>
  defaultMode?: string
  modes?: string[]
}

export const interactiveRegistry: Record<string, RegistryEntry> = {
  'lava-lamp': {
    component: lazy(() =>
      import('./lava-lamp/LavaLampModule').then((m) => ({ default: m.LavaLampModule })),
    ),
    defaultMode: 'visual',
    modes: ['visual', 'text'],
  },
}

export function getInteractiveModule(moduleId: string): RegistryEntry | undefined {
  return interactiveRegistry[moduleId]
}
