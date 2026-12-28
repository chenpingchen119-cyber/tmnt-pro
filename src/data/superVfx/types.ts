export type SuperStructure =
  | 'beam_cannon'
  | 'teleport_flurry'
  | 'spiral_ascend'
  | 'ground_shatter'
  | 'barrage_fan'
  | 'domain_nova'
  | 'clone_rush'
  | 'vortex_pull'
  | 'meteor_rain'
  | 'cross_slash'
  | 'chain_whip'
  | 'sonic_crescent';

export type ParticleMotif =
  | 'embers'
  | 'lightning_arcs'
  | 'feathers'
  | 'ice_shards'
  | 'web_strands'
  | 'slash_crescents'
  | 'sakura_petals'
  | 'rock_debris'
  | 'energy_rings'
  | 'plasma_beads'
  | 'shadow_wisps'
  | 'ki_sparks'
  | 'blood_sparks'
  | 'star_flares'
  | 'smoke_plumes'
  | 'metal_shards'
  | 'cosmic_orbs'
  | 'wind_blades'
  | 'holy_crosses'
  | 'acid_drops';

export type CutInBandStyle =
  | 'diagonal'
  | 'horizontal_split'
  | 'radial_burst'
  | 'dual_chevron'
  | 'eclipse_ring';

export interface SuperVfxConfig {
  id: string;
  superName: string;
  subtitle: string;
  structure: SuperStructure;
  trajectory: {
    waveCount: number;
    angleSpread: number;
    dashDist: number;
    arcHeight: number;
    orbitRadius: number;
    comboHits: number;
    subDelayMs: number;
    directionPattern: 'forward' | 'radial' | 'vertical' | 'diagonal' | 'orbit' | 'converge';
  };
  particles: {
    chargeStyle: ParticleMotif;
    burstStyle: ParticleMotif;
    trailMotif: ParticleMotif;
    impactStyle: ParticleMotif;
    afterglowStyle: ParticleMotif;
  };
  palette: {
    primary: string;
    secondary: string;
    highlight: string;
  };
  cutIn: {
    bannerAngle: number;
    bandStyle: CutInBandStyle;
    flashColor: string;
  };
  pacing: {
    flashFrames: number;
    camZoom: number;
    hitstopPerHit: number;
    shakeIntensity: number;
    shakeDuration: number;
    endWhiteFlash: boolean;
    chromaticSplit: number;
  };
  audio: {
    voiceSlot: 'super' | 'special_1' | 'special_2';
    pitchRate: number;
    reverbTail: number;
    sfxLayer: 'laser' | 'thunder' | 'blade' | 'quake' | 'inferno' | 'frost' | 'void' | 'sonic';
    subBassHz: number;
  };
  origin: 'mugen_native' | 'custom_crafted' | 'hybrid_recolor';
}
