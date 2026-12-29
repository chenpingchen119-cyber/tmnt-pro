export type CustomProjShape =
  | 'chi_comet'
  | 'twin_crescent'
  | 'fang_lance'
  | 'dragon_flame'
  | 'photon_beam'
  | 'volt_arc'
  | 'frost_prism'
  | 'star_chakram'
  | 'shadow_vortex'
  | 'petal_spiral'
  | 'web_star'
  | 'shield_aura'
  | 'skull_ember'
  | 'earth_spike'
  | 'holy_flare'
  | 'acid_orb';

export type CustomWaveStyle =
  | 'ice_crystal'
  | 'volt_pillar'
  | 'inferno_eruption'
  | 'plasma_geyser'
  | 'shadow_rift'
  | 'jade_geyser';

export type ProjTrajectory =
  | 'linear'
  | 'sine_wave'
  | 'accelerating'
  | 'rising_arc'
  | 'spiral_drift'
  | 'heavy_surge';

export type SpatialMode =
  | 'MID_TORSO'
  | 'RISING_ANTI_AIR'
  | 'SKY_DROP'
  | 'AIRBORNE_DIVE'
  | 'GROUND_WAVE'
  | 'FULLSCREEN_AERIAL';

export interface CharacterVfxEntry {
  id: string;
  displayName: string;
  category: string;
  source: 'mugen_slice' | 'hybrid_slice_custom' | 'custom_add_vfx';
  palette: [string, string, string];
  spatialMode: SpatialMode;
  textures: {
    body: string;
    accent: string;
    trail: string;
    impact: string;
    decal: string;
  };
  projectile: {
    mode: 'mugen_slice' | 'custom_add_vfx';
    animId?: number;
    frameCount?: number;
    shape: CustomProjShape;
    trajectory: ProjTrajectory;
    trail: string;
    scale: number;
    spinSpeed: number;
    hitW: number;
    hitH: number;
    yOffset: number;
    spatialMode: SpatialMode;
    name: string;
  };
  special: {
    mode: 'mugen_slice' | 'custom_add_vfx';
    animId?: number;
    frameCount?: number;
    shape: CustomProjShape;
    waveStyle: CustomWaveStyle;
    spatialMode: SpatialMode;
    name: string;
  };
  super: {
    mode: 'mugen_slice' | 'custom_add_vfx';
    animId?: number;
    frameCount?: number;
    structure: string;
    shape: CustomProjShape;
    waveStyle: CustomWaveStyle;
    spatialMode: SpatialMode;
    name: string;
  };
}
