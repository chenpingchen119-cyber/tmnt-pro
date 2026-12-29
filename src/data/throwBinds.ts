import throwBindsRaw from './throwBinds.json';

export interface ThrowBindWaypoint {
  tick: number;
  duration: number;
  posX: number;
  posY: number;
  sprPriority: number;
}

export interface ThrowSprEvent {
  tick: number;
  value: number;
}

export type ThrowStyle = 'slam' | 'suplex' | 'bite';

export interface FighterThrowBindSpec {
  source: 'mugen_targetbind' | 'procedural_5stage';
  throwStateNo?: number;
  targetStateNo?: number;
  throwAnimNo?: number;
  targetAnimNo?: number;
  style: ThrowStyle;
  totalTicks: number;
  binds: ThrowBindWaypoint[];
  sprEvents: ThrowSprEvent[];
  throwFrameTicks: number[];
  targetFrameTicks: number[];
}

interface ThrowBindRegistry {
  version: number;
  total: number;
  mugenTargetBindCount: number;
  procedural5StageCount: number;
  fighters: Record<string, FighterThrowBindSpec>;
}

const REGISTRY = throwBindsRaw as unknown as ThrowBindRegistry;

const DEFAULT_SPEC: FighterThrowBindSpec = {
  source: 'procedural_5stage',
  style: 'slam',
  totalTicks: 38,
  binds: [],
  sprEvents: [
    { tick: 0, value: 2 },
    { tick: 13, value: -1 },
    { tick: 27, value: 2 },
  ],
  throwFrameTicks: [5, 10, 12, 8, 7],
  targetFrameTicks: [5, 10, 12, 8, 12],
};

export function getThrowBindSpec(fighterKey: string): FighterThrowBindSpec {
  return REGISTRY.fighters[fighterKey] ?? DEFAULT_SPEC;
}

export function getThrowBindStats(): {
  total: number;
  mugenTargetBindCount: number;
  procedural5StageCount: number;
} {
  return {
    total: REGISTRY.total,
    mugenTargetBindCount: REGISTRY.mugenTargetBindCount,
    procedural5StageCount: REGISTRY.procedural5StageCount,
  };
}
