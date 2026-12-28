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

export interface CharacterVfxEntry {
  id: string;
  displayName: string;
  category: string;
  source: 'mugen_slice' | 'hybrid_slice_custom' | 'custom_add_vfx';
  palette: [string, string, string];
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
    name: string;
  };
  special: {
    mode: 'mugen_slice' | 'custom_add_vfx';
    animId?: number;
    frameCount?: number;
    shape: CustomProjShape;
    waveStyle: CustomWaveStyle;
    name: string;
  };
  super: {
    mode: 'mugen_slice' | 'custom_add_vfx';
    animId?: number;
    frameCount?: number;
    structure: string;
    shape: CustomProjShape;
    waveStyle: CustomWaveStyle;
    name: string;
  };
}
