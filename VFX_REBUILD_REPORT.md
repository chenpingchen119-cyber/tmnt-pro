# 全角色空间高度修复与 40 纹理重粒子重构报告 (VFX_REBUILD_REPORT.md)

> 更新时间: 2026-12-29T02:12:36.966Z  |  在册总角色: **179**  |  校验通过: **179/179 (100.0%)**

## 一、空间模式 (`spatialMode`) 分布总览

| 空间模式 | 角色数 | 高度/轨迹规则 |
|---|---:|---|
| `MID_TORSO` | **34** | 平射胸口/手部高度 `fighter.y - H * 0.52`，绝不贴地 |
| `RISING_ANTI_AIR` | **23** | 随角色起跳实时向上爆发推进的火焰/气旋/电光柱 |
| `SKY_DROP` | **13** | 从屏幕顶部之外 (`y = -120 ~ 0`) 高速砸下，触地瞬间才生成弹坑裂纹 |
| `AIRBORNE_DIVE` | **49** | 空中实时坐标斜下 30°~60° 俯冲/连斩，空中命中空中爆开 |
| `GROUND_WAVE` | **18** | 仅纯地波/震地/扫腿贴合 `groundY` 行进 |
| `FULLSCREEN_AERIAL` | **42** | 视口中上部全屏立体光幕/弹幕雨，地面仅受光反射 |

## 二、全员 179 角色空间模式与纹理明细

| 角色ID | 角色名 | spatialMode(空间模式) | 主体/辅助/留存纹理组合 | 超必杀名 | 来源 |
|---|---|---|---|---|---|
| `abyss` | Abyss | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:SKY_DROP) | `vfx_void_vortex` + `vfx_sky_pillar` + `vfx_scorch_mark` | 深渊灭世核爆 | 原版切片+40纹理 |
| `cyclops` | CYCLOPS | **MID_TORSO** (投:MID_TORSO/技:MID_TORSO) | `vfx_beam_core_layered` + `vfx_sonic_cone` + `vfx_scorch_mark` | 超级光学镭射 | 原版切片+40纹理 |
| `ken_mvc` | Ken | **RISING_ANTI_AIR** (投:MID_TORSO/技:RISING_ANTI_AIR) | `vfx_tornado_coil` + `vfx_sonic_cone` + `vfx_scorch_mark` | 疾风神龙烈焰 | 原版切片+40纹理 |
| `lilith_mvc` | Lilith | **AIRBORNE_DIVE** (投:MID_TORSO/技:MID_TORSO) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 辉夜暗影舞曲 | 原版切片+40纹理 |
| `mvc_eoh_dan_dcl` | Dan | **MID_TORSO** (投:MID_TORSO/技:MID_TORSO) | `vfx_plasma_orb` + `vfx_sonic_cone` + `vfx_scorch_mark` | 挑衅必胜掌 | 原版切片+40纹理 |
| `mvc2_amingo` | Amingo | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:MID_TORSO) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 仙人掌狂潮 | 混合切片+40纹理 |
| `mvc2_anakaris` | Anakaris | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:SKY_DROP) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 法老棺木诅咒 | 混合切片+40纹理 |
| `mvc2_blackheart` | BlackHeart | **SKY_DROP** (投:MID_TORSO/技:SKY_DROP) | `vfx_chain_lightning` + `vfx_sky_pillar` + `vfx_crater_pit` | 深渊审判之雷 | 混合切片+40纹理 |
| `mvc2_cable` | Cable | **MID_TORSO** (投:MID_TORSO/技:MID_TORSO) | `vfx_beam_core_layered` + `vfx_sonic_cone` + `vfx_scorch_mark` | 超维等离子束 | 混合切片+40纹理 |
| `mvc2_cammy` | Cammy | **AIRBORNE_DIVE** (投:MID_TORSO/技:AIRBORNE_DIVE) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 致命螺旋突击 | 混合切片+40纹理 |
| `mvc2_captainamerica` | CaptainAmerica | **RISING_ANTI_AIR** (投:MID_TORSO/技:RISING_ANTI_AIR) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_scorch_mark` | 终极星盾冲锋 | 混合切片+40纹理 |
| `mvc2_charlie` | Charlie | **MID_TORSO** (投:MID_TORSO/技:RISING_ANTI_AIR) | `vfx_plasma_orb` + `vfx_sonic_cone` + `vfx_scorch_mark` | 音速交叉斩 | 原版切片+40纹理 |
| `mvc2_colossus` | Colossus | **GROUND_WAVE** (投:GROUND_WAVE/技:GROUND_WAVE) | `vfx_debris_rock` + `vfx_ground_crack` + `vfx_crater_pit` | 超级钢躯震爆 | 混合切片+40纹理 |
| `mvc2_drdoom` | DrDoom | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:AIRBORNE_DIVE) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 光子阵列轰击 | 混合切片+40纹理 |
| `mvc2_hulk` | Hulk | **SKY_DROP** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_meteor_streak` + `vfx_sky_pillar` + `vfx_crater_pit` | 伽马陨石击 | 混合切片+40纹理 |
| `mvc2_iceman` | Iceman | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:SKY_DROP) | `vfx_glass_shatter` + `vfx_sky_pillar` + `vfx_frost_patch` | 极寒北极风暴 | 混合切片+40纹理 |
| `mvc2_ironman` | IronMan | **MID_TORSO** (投:MID_TORSO/技:MID_TORSO) | `vfx_beam_core_layered` + `vfx_sonic_cone` + `vfx_scorch_mark` | 质子加农炮 | 混合切片+40纹理 |
| `mvc2_magneto` | Magneto | **FULLSCREEN_AERIAL** (投:AIRBORNE_DIVE/技:FULLSCREEN_AERIAL) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 磁力风暴 | 混合切片+40纹理 |
| `mvc2_mbison` | MBison | **RISING_ANTI_AIR** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_scorch_mark` | 终极精神粉碎 | 混合切片+40纹理 |
| `mvc2_omega_red` | Omega Red | **AIRBORNE_DIVE** (投:MID_TORSO/技:MID_TORSO) | `vfx_shuriken_trail` + `vfx_ember_ribbon` + `vfx_ground_crack` | 碳钢死神狂鞭 | 混合切片+40纹理 |
| `mvc2_rogue` | Rogue | **AIRBORNE_DIVE** (投:MID_TORSO/技:MID_TORSO) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 烈风吸收连击 | 混合切片+40纹理 |
| `mvc2_silversamurai` | SilverSamurai | **AIRBORNE_DIVE** (投:MID_TORSO/技:SKY_DROP) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_ground_crack` | 雷光武士斩 | 混合切片+40纹理 |
| `mvc2_spiderman` | Spiderman | **AIRBORNE_DIVE** (投:AIRBORNE_DIVE/技:RISING_ANTI_AIR) | `vfx_web_burst` + `vfx_sakura_petal` + `vfx_ground_crack` | 极限蜘蛛乱舞 | 混合切片+40纹理 |
| `mvc2_storm` | Storm | **FULLSCREEN_AERIAL** (投:AIRBORNE_DIVE/技:SKY_DROP) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 雷霆风暴 | 原版切片+40纹理 |
| `mvc2_thanos` | Thanos | **SKY_DROP** (投:MID_TORSO/技:SKY_DROP) | `vfx_meteor_streak` + `vfx_sky_pillar` + `vfx_crater_pit` | 无限手套灭世 | 混合切片+40纹理 |
| `mvc2_venom` | Venom | **AIRBORNE_DIVE** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_web_burst` + `vfx_sonic_cone` + `vfx_ground_crack` | 共生体狂袭 | 混合切片+40纹理 |
| `mvc2_wolverine` | Wolverine | **AIRBORNE_DIVE** (投:MID_TORSO/技:RISING_ANTI_AIR) | `vfx_crescent_vertical` + `vfx_core_star` + `vfx_ground_crack` | 狂暴X连斩 | 混合切片+40纹理 |
| `ryu_mvc` | Ryu | **MID_TORSO** (投:MID_TORSO/技:RISING_ANTI_AIR) | `vfx_beam_core_layered` + `vfx_sonic_cone` + `vfx_scorch_mark` | 真·真空波动 | 原版切片+40纹理 |
| `chunli` | chunli | **MID_TORSO** (投:MID_TORSO/技:MID_TORSO) | `vfx_plasma_orb` + `vfx_sonic_cone` + `vfx_scorch_mark` | 圣·chunli幻影连袭 | 纯40纹理定制 |
| `cvscammy` | cvscammy | **MID_TORSO** (投:MID_TORSO/技:MID_TORSO) | `vfx_plasma_orb` + `vfx_sonic_cone` + `vfx_scorch_mark` | 破·cvscam幻影连袭 | 纯40纹理定制 |
| `cvschunli` | cvschunli | **MID_TORSO** (投:MID_TORSO/技:MID_TORSO) | `vfx_plasma_orb` + `vfx_sonic_cone` + `vfx_scorch_mark` | 龙·cvschu音速月刃 | 原版切片+40纹理 |
| `cvsdan` | cvsdan | **MID_TORSO** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_plasma_orb` + `vfx_sonic_cone` + `vfx_scorch_mark` | 绝·cvsdan锁链狂抽 | 混合切片+40纹理 |
| `cvsfeilong` | cvsfeilong | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:MID_TORSO) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 极·cvsfei狂岚弹幕 | 混合切片+40纹理 |
| `cvsgen` | cvsgen | **MID_TORSO** (投:MID_TORSO/技:MID_TORSO) | `vfx_plasma_orb` + `vfx_sonic_cone` + `vfx_scorch_mark` | 烈·cvsgen音速月刃 | 混合切片+40纹理 |
| `cvsguile` | cvsguile | **RISING_ANTI_AIR** (投:MID_TORSO/技:MID_TORSO) | `vfx_tornado_coil` + `vfx_beam_core_layered` + `vfx_scorch_mark` | 空·cvsgui升空烈破 | 原版切片+40纹理 |
| `cvsguy` | cvsguy | **MID_TORSO** (投:MID_TORSO/技:MID_TORSO) | `vfx_beam_core_layered` + `vfx_sonic_cone` + `vfx_scorch_mark` | 烈·cvsguy光束炮 | 原版切片+40纹理 |
| `cvsingrid` | cvsingrid | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:MID_TORSO) | `vfx_wing_burst` + `vfx_sky_pillar` + `vfx_scorch_mark` | 凤·cvsing领域核爆 | 原版切片+40纹理 |
| `cvsjill` | cvsjill | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:MID_TORSO) | `vfx_wing_burst` + `vfx_sky_pillar` + `vfx_scorch_mark` | 凤·cvsjil狂岚弹幕 | 原版切片+40纹理 |
| `cvsjuni` | cvsjuni | **RISING_ANTI_AIR** (投:MID_TORSO/技:SKY_DROP) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_scorch_mark` | 雷·cvsjun升空烈破 | 混合切片+40纹理 |
| `cvskarin` | cvskarin | **MID_TORSO** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_beam_core_layered` + `vfx_sonic_cone` + `vfx_scorch_mark` | 真·cvskar光束炮 | 混合切片+40纹理 |
| `cvsken` | cvsken | **RISING_ANTI_AIR** (投:MID_TORSO/技:RISING_ANTI_AIR) | `vfx_flame_wisp` + `vfx_sonic_cone` + `vfx_scorch_mark` | 神龙烈焰破 | 混合切片+40纹理 |
| `cvsryu` | cvsryu | **MID_TORSO** (投:MID_TORSO/技:RISING_ANTI_AIR) | `vfx_beam_core_layered` + `vfx_ember_ribbon` + `vfx_scorch_mark` | 真空波动拳 | 原版切片+40纹理 |
| `cvssakura` | cvssakura | **AIRBORNE_DIVE** (投:MID_TORSO/技:SKY_DROP) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 天·cvssak瞬移乱舞 | 混合切片+40纹理 |
| `cvssieger` | cvssieger | **MID_TORSO** (投:MID_TORSO/技:MID_TORSO) | `vfx_beam_core_layered` + `vfx_sonic_cone` + `vfx_scorch_mark` | 疾·cvssie光束炮 | 原版切片+40纹理 |
| `cvsvega` | cvsvega | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:MID_TORSO) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 疾·cvsveg星涡吞噬 | 原版切片+40纹理 |
| `cvszangief` | cvszangief | **AIRBORNE_DIVE** (投:GROUND_WAVE/技:MID_TORSO) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 神·cvszan瞬移乱舞 | 混合切片+40纹理 |
| `sf_guile` | sf_guile | **AIRBORNE_DIVE** (投:MID_TORSO/技:MID_TORSO) | `vfx_crescent_vertical` + `vfx_core_star` + `vfx_ground_crack` | 烈·sf_gui十字绝斩 | 纯40纹理定制 |
| `sf_viga` | sf_viga | **MID_TORSO** (投:MID_TORSO/技:MID_TORSO) | `vfx_plasma_orb` + `vfx_sonic_cone` + `vfx_scorch_mark` | 绝·sf_vig音速月刃 | 纯40纹理定制 |
| `sf6_akuma` | sf6_akuma | **FULLSCREEN_AERIAL** (投:AIRBORNE_DIVE/技:RISING_ANTI_AIR) | `vfx_void_vortex` + `vfx_sky_pillar` + `vfx_scorch_mark` | 瞬狱杀·天 | 原版切片+40纹理 |
| `sf6_cammy` | sf6_cammy | **AIRBORNE_DIVE** (投:MID_TORSO/技:AIRBORNE_DIVE) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 德尔塔红箭 | 纯40纹理定制 |
| `sf6_chunli` | sf6_chunli | **AIRBORNE_DIVE** (投:MID_TORSO/技:MID_TORSO) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 凤翼扇 | 混合切片+40纹理 |
| `sf6_guile` | sf6_guile | **MID_TORSO** (投:MID_TORSO/技:RISING_ANTI_AIR) | `vfx_plasma_orb` + `vfx_sonic_cone` + `vfx_scorch_mark` | 音速飓风 | 混合切片+40纹理 |
| `sf6_ken` | sf6_ken | **RISING_ANTI_AIR** (投:MID_TORSO/技:RISING_ANTI_AIR) | `vfx_tornado_coil` + `vfx_flame_wisp` + `vfx_scorch_mark` | 疾风迅雷脚 | 混合切片+40纹理 |
| `sf6_ryu` | sf6_ryu | **RISING_ANTI_AIR** (投:MID_TORSO/技:RISING_ANTI_AIR) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_scorch_mark` | 真·升龙裂破 | 混合切片+40纹理 |
| `ssf2_balrog` | ssf2_balrog | **RISING_ANTI_AIR** (投:MID_TORSO/技:SKY_DROP) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_scorch_mark` | 狂·ssf2_b升空烈破 | 纯40纹理定制 |
| `ssf2_blanka` | ssf2_blanka | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:SKY_DROP) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 烈·ssf2_b星涡吞噬 | 纯40纹理定制 |
| `ssf2_cammy` | ssf2_cammy | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:MID_TORSO) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 鬼·ssf2_c狂岚弹幕 | 纯40纹理定制 |
| `ssf2_chunli` | ssf2_chunli | **MID_TORSO** (投:MID_TORSO/技:MID_TORSO) | `vfx_plasma_orb` + `vfx_sky_pillar` + `vfx_scorch_mark` | 圣·ssf2_c音速月刃 | 纯40纹理定制 |
| `ssf2_deejay` | ssf2_deejay | **MID_TORSO** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_plasma_orb` + `vfx_sonic_cone` + `vfx_scorch_mark` | 鬼·ssf2_d音速月刃 | 纯40纹理定制 |
| `ssf2_dhalsim` | ssf2_dhalsim | **MID_TORSO** (投:MID_TORSO/技:MID_TORSO) | `vfx_plasma_orb` + `vfx_sonic_cone` + `vfx_scorch_mark` | 天·ssf2_d幻影连袭 | 纯40纹理定制 |
| `ssf2_ehonda` | ssf2_ehonda | **MID_TORSO** (投:MID_TORSO/技:MID_TORSO) | `vfx_poison_bubble` + `vfx_tornado_coil` + `vfx_scorch_mark` | 烈·ssf2_e幻影连袭 | 纯40纹理定制 |
| `ssf2_feilong` | ssf2_feilong | **RISING_ANTI_AIR** (投:MID_TORSO/技:MID_TORSO) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_scorch_mark` | 霸·ssf2_f升空烈破 | 纯40纹理定制 |
| `ssf2_guile` | ssf2_guile | **AIRBORNE_DIVE** (投:MID_TORSO/技:SKY_DROP) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_ground_crack` | 极·ssf2_g十字绝斩 | 纯40纹理定制 |
| `ssf2_ken` | ssf2_ken | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:MID_TORSO) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 狂·ssf2_k狂岚弹幕 | 纯40纹理定制 |
| `ssf2_mbison` | ssf2_mbison | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_void_vortex` + `vfx_sky_pillar` + `vfx_scorch_mark` | 神·ssf2_m领域核爆 | 纯40纹理定制 |
| `ssf2_ryu` | ssf2_ryu | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:MID_TORSO) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 疾·ssf2_r狂岚弹幕 | 纯40纹理定制 |
| `ssf2_sagat` | ssf2_sagat | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:MID_TORSO) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 烈·ssf2_s领域核爆 | 纯40纹理定制 |
| `ssf2_vega` | ssf2_vega | **GROUND_WAVE** (投:MID_TORSO/技:MID_TORSO) | `vfx_dust_wall` + `vfx_ground_crack` + `vfx_crater_pit` | 极·ssf2_v崩地重砸 | 纯40纹理定制 |
| `ssf2_zangief` | ssf2_zangief | **AIRBORNE_DIVE** (投:MID_TORSO/技:SKY_DROP) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_ground_crack` | 灭·ssf2_z十字绝斩 | 纯40纹理定制 |
| `balrog` | Balrog | **RISING_ANTI_AIR** (投:MID_TORSO/技:MID_TORSO) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_scorch_mark` | 超·Balrog升空烈破 | 原版切片+40纹理 |
| `ccisakura` | CCI Sakura | **AIRBORNE_DIVE** (投:AIRBORNE_DIVE/技:SKY_DROP) | `vfx_shuriken_trail` + `vfx_dust_wall` + `vfx_ground_crack` | 樱吹雪超气波 | 混合切片+40纹理 |
| `chunlis` | ChunLi | **AIRBORNE_DIVE** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_shuriken_trail` + `vfx_meteor_streak` + `vfx_ground_crack` | 超·ChunLi光束炮 | 原版切片+40纹理 |
| `deejay` | DeeJay | **SKY_DROP** (投:MID_TORSO/技:MID_TORSO) | `vfx_meteor_streak` + `vfx_sky_pillar` + `vfx_crater_pit` | 超·DeeJay陨落天灾 | 原版切片+40纹理 |
| `dhalsim_fido` | Dhalsim | **RISING_ANTI_AIR** (投:MID_TORSO/技:MID_TORSO) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_scorch_mark` | 爆·Dhalsi升空烈破 | 原版切片+40纹理 |
| `gouki` | gouki | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_void_vortex` + `vfx_sky_pillar` + `vfx_scorch_mark` | 圣·gouki星涡吞噬 | 混合切片+40纹理 |
| `guile` | GUILE | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:MID_TORSO) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 绝·GUILE星涡吞噬 | 原版切片+40纹理 |
| `guile_v3` | GUILE | **SKY_DROP** (投:MID_TORSO/技:MID_TORSO) | `vfx_meteor_streak` + `vfx_sky_pillar` + `vfx_crater_pit` | 极·GUILE陨落天灾 | 原版切片+40纹理 |
| `juni` | Juni | **FULLSCREEN_AERIAL** (投:AIRBORNE_DIVE/技:AIRBORNE_DIVE) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 影·Juni星涡吞噬 | 原版切片+40纹理 |
| `ken94` | Ken Masters | **AIRBORNE_DIVE** (投:MID_TORSO/技:MID_TORSO) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 天·Ken Ma瞬移乱舞 | 原版切片+40纹理 |
| `ryu` | RYU | **AIRBORNE_DIVE** (投:MID_TORSO/技:AIRBORNE_DIVE) | `vfx_crescent_vertical` + `vfx_halo_arc` + `vfx_ground_crack` | 爆·RYU十字绝斩 | 原版切片+40纹理 |
| `ryuturbo` | RYU | **AIRBORNE_DIVE** (投:MID_TORSO/技:MID_TORSO) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 灭·RYU光束炮 | 混合切片+40纹理 |
| `s_gouki` | Gouki | **AIRBORNE_DIVE** (投:AIRBORNE_DIVE/技:GROUND_WAVE) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 龙·Gouki光束炮 | 原版切片+40纹理 |
| `sagat_fido` | Sagat | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 龙·Sagat领域核爆 | 原版切片+40纹理 |
| `sf2_bison` | M.Bison | **MID_TORSO** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_plasma_orb` + `vfx_sonic_cone` + `vfx_scorch_mark` | 影·M.Biso幻影连袭 | 原版切片+40纹理 |
| `sf2_blanka` | Blanka | **GROUND_WAVE** (投:MID_TORSO/技:SKY_DROP) | `vfx_dust_wall` + `vfx_ground_crack` + `vfx_crater_pit` | 爆·Blanka崩地重砸 | 混合切片+40纹理 |
| `sf2_guile` | Guile | **GROUND_WAVE** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_dust_wall` + `vfx_ground_crack` + `vfx_crater_pit` | 超·Guile崩地重砸 | 混合切片+40纹理 |
| `sf2_honda` | Ehonda | **MID_TORSO** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_plasma_orb` + `vfx_wing_burst` + `vfx_scorch_mark` | 鬼·Ehonda幻影连袭 | 原版切片+40纹理 |
| `sf2_m_bison` | M.Bison | **RISING_ANTI_AIR** (投:MID_TORSO/技:SKY_DROP) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_scorch_mark` | 雷·M.Biso升空烈破 | 原版切片+40纹理 |
| `sf2_thawk` | Thawk | **AIRBORNE_DIVE** (投:MID_TORSO/技:MID_TORSO) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_ground_crack` | 疾·Thawk十字绝斩 | 混合切片+40纹理 |
| `sf2_vega` | Vega | **AIRBORNE_DIVE** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 破·Vega狂岚弹幕 | 原版切片+40纹理 |
| `sf2_zangief` | Zangief | **AIRBORNE_DIVE** (投:GROUND_WAVE/技:RISING_ANTI_AIR) | `vfx_shuriken_trail` + `vfx_poison_bubble` + `vfx_ground_crack` | 超·Zangie锁链狂抽 | 原版切片+40纹理 |
| `sf2blanka` | BLANKA | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:SKY_DROP) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 爆·BLANKA星涡吞噬 | 原版切片+40纹理 |
| `sf2chunli` | CHUN LI | **AIRBORNE_DIVE** (投:GROUND_WAVE/技:MID_TORSO) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 极·CHUN L幻影连袭 | 原版切片+40纹理 |
| `sf2guile` | GUILE | **AIRBORNE_DIVE** (投:AIRBORNE_DIVE/技:MID_TORSO) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 神·GUILE狂岚弹幕 | 原版切片+40纹理 |
| `sf2ryu` | RYU | **AIRBORNE_DIVE** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_ground_crack` | 超·RYU十字绝斩 | 原版切片+40纹理 |
| `sf2ryu__1` | RYU | **GROUND_WAVE** (投:GROUND_WAVE/技:MID_TORSO) | `vfx_dust_wall` + `vfx_ground_crack` + `vfx_crater_pit` | 霸·RYU崩地重砸 | 原版切片+40纹理 |
| `sf2sagat` | SAGAT | **GROUND_WAVE** (投:MID_TORSO/技:SKY_DROP) | `vfx_dust_wall` + `vfx_ground_crack` + `vfx_crater_pit` | 雷·SAGAT崩地重砸 | 原版切片+40纹理 |
| `sf2vega` | VEGA | **AIRBORNE_DIVE** (投:MID_TORSO/技:AIRBORNE_DIVE) | `vfx_crescent_vertical` + `vfx_water_splash` + `vfx_ground_crack` | 爆·VEGA十字绝斩 | 原版切片+40纹理 |
| `sf2zangief` | ZANGIEF | **GROUND_WAVE** (投:GROUND_WAVE/技:RISING_ANTI_AIR) | `vfx_debris_rock` + `vfx_ground_crack` + `vfx_crater_pit` | 神·ZANGIE崩地重砸 | 原版切片+40纹理 |
| `sf2zangief__1` | ZANGIEF | **FULLSCREEN_AERIAL** (投:GROUND_WAVE/技:MID_TORSO) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 影·ZANGIE领域核爆 | 原版切片+40纹理 |
| `ssf2x_cammy` | cammy | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 龙·cammy星涡吞噬 | 原版切片+40纹理 |
| `ssf2x_feilong` | Fei Long | **AIRBORNE_DIVE** (投:AIRBORNE_DIVE/技:MID_TORSO) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 天·Fei Lo瞬移乱舞 | 原版切片+40纹理 |
| `ssf2x_gouki` | gouki | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:RISING_ANTI_AIR) | `vfx_void_vortex` + `vfx_sky_pillar` + `vfx_scorch_mark` | 影·gouki领域核爆 | 原版切片+40纹理 |
| `ssf2x_ryu` | ryu | **AIRBORNE_DIVE** (投:MID_TORSO/技:MID_TORSO) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_ground_crack` | 凤·ryu十字绝斩 | 原版切片+40纹理 |
| `ssf2xchunli` | ChunLi | **RISING_ANTI_AIR** (投:MID_TORSO/技:AIRBORNE_DIVE) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_scorch_mark` | 鬼·ChunLi升空烈破 | 原版切片+40纹理 |
| `ssf2xcyborg` | Cyborg | **RISING_ANTI_AIR** (投:GROUND_WAVE/技:MID_TORSO) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_scorch_mark` | 圣·Cyborg升空烈破 | 原版切片+40纹理 |
| `ssf2xdhalsim` | Dhalsim | **AIRBORNE_DIVE** (投:MID_TORSO/技:MID_TORSO) | `vfx_shuriken_trail` + `vfx_shock_ring` + `vfx_ground_crack` | 真·Dhalsi瞬移乱舞 | 原版切片+40纹理 |
| `ssf2xdhalsim__1` | Dhalsim | **FULLSCREEN_AERIAL** (投:AIRBORNE_DIVE/技:MID_TORSO) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 神·Dhalsi星涡吞噬 | 原版切片+40纹理 |
| `ssf2xryu` | Ryu | **GROUND_WAVE** (投:GROUND_WAVE/技:MID_TORSO) | `vfx_dust_wall` + `vfx_ground_crack` + `vfx_crater_pit` | 狂·Ryu崩地重砸 | 原版切片+40纹理 |
| `zangief` | Zangief | **AIRBORNE_DIVE** (投:AIRBORNE_DIVE/技:SKY_DROP) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 狂·Zangie音速月刃 | 混合切片+40纹理 |
| `cvsathena` | cvsathena | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:FULLSCREEN_AERIAL) | `vfx_wing_burst` + `vfx_sky_pillar` + `vfx_scorch_mark` | 紫电·cvsath光束炮 | 原版切片+40纹理 |
| `cvsbenimaru` | cvsbenimaru | **SKY_DROP** (投:MID_TORSO/技:RISING_ANTI_AIR) | `vfx_chain_lightning` + `vfx_sky_pillar` + `vfx_crater_pit` | 疾风·cvsben瞬移乱舞 | 原版切片+40纹理 |
| `cvsg_rugal` | cvsg_rugal | **FULLSCREEN_AERIAL** (投:GROUND_WAVE/技:RISING_ANTI_AIR) | `vfx_void_vortex` + `vfx_sky_pillar` + `vfx_scorch_mark` | NEO·cvsg_r幻影连袭 | 原版切片+40纹理 |
| `cvsgeese` | cvsgeese | **GROUND_WAVE** (投:GROUND_WAVE/技:MID_TORSO) | `vfx_dust_wall` + `vfx_ground_crack` + `vfx_crater_pit` | 烈震·cvsgee十字绝斩 | 原版切片+40纹理 |
| `cvshibiki` | cvshibiki | **SKY_DROP** (投:MID_TORSO/技:SKY_DROP) | `vfx_chain_lightning` + `vfx_sky_pillar` + `vfx_crater_pit` | 苍雷·cvshib陨落天灾 | 原版切片+40纹理 |
| `cvshotaru` | cvshotaru | **MID_TORSO** (投:MID_TORSO/技:SKY_DROP) | `vfx_beam_core_layered` + `vfx_sonic_cone` + `vfx_scorch_mark` | 苍雷·cvshot光束炮 | 原版切片+40纹理 |
| `cvskim` | cvskim | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:MID_TORSO) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | NEO·cvskim星涡吞噬 | 混合切片+40纹理 |
| `cvsking` | cvsking | **MID_TORSO** (投:MID_TORSO/技:MID_TORSO) | `vfx_plasma_orb` + `vfx_sonic_cone` + `vfx_scorch_mark` | 紫电·cvskin锁链狂抽 | 原版切片+40纹理 |
| `cvsrugal` | cvsrugal | **FULLSCREEN_AERIAL** (投:GROUND_WAVE/技:RISING_ANTI_AIR) | `vfx_void_vortex` + `vfx_sky_pillar` + `vfx_scorch_mark` | 巨人灭绝轰炸 | 原版切片+40纹理 |
| `athena00` | Athena | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:FULLSCREEN_AERIAL) | `vfx_wing_burst` + `vfx_sky_pillar` + `vfx_scorch_mark` | 闪光水晶波 | 原版切片+40纹理 |
| `benimaru03` | BENIMARU | **SKY_DROP** (投:MID_TORSO/技:SKY_DROP) | `vfx_chain_lightning` + `vfx_sky_pillar` + `vfx_crater_pit` | 雷光拳·极 | 原版切片+40纹理 |
| `chang` | Chang Koehan | **AIRBORNE_DIVE** (投:AIRBORNE_DIVE/技:MID_TORSO) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_ground_crack` | 烈震·Chang 十字绝斩 | 原版切片+40纹理 |
| `foxy` | Foxy | **AIRBORNE_DIVE** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 崩山·Foxy光束炮 | 原版切片+40纹理 |
| `geese` | GEESE HOWARD | **GROUND_WAVE** (投:GROUND_WAVE/技:MID_TORSO) | `vfx_dust_wall` + `vfx_ground_crack` + `vfx_crater_pit` | 烈风死亡咆哮 | 混合切片+40纹理 |
| `geesesp` | GEESE HOWARD | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:MID_TORSO) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 超必·GEESE 星涡吞噬 | 原版切片+40纹理 |
| `grant` | Grant | **AIRBORNE_DIVE** (投:MID_TORSO/技:MID_TORSO) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 紫电·Grant音速月刃 | 原版切片+40纹理 |
| `griffon` | The Griffon | **FULLSCREEN_AERIAL** (投:AIRBORNE_DIVE/技:AIRBORNE_DIVE) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | NEO·The Gr领域核爆 | 原版切片+40纹理 |
| `gspbigbear` | BIG BEAR | **AIRBORNE_DIVE** (投:MID_TORSO/技:AIRBORNE_DIVE) | `vfx_shuriken_trail` + `vfx_crescent_slash` + `vfx_ground_crack` | MAX·BIG BE音速月刃 | 原版切片+40纹理 |
| `gspgeese` | GEESE HOWARD | **AIRBORNE_DIVE** (投:MID_TORSO/技:MID_TORSO) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_ground_crack` | 烈震·GEESE 十字绝斩 | 原版切片+40纹理 |
| `gspgeese__1` | GEESE HOWARD | **GROUND_WAVE** (投:GROUND_WAVE/技:RISING_ANTI_AIR) | `vfx_dust_wall` + `vfx_ground_crack` + `vfx_crater_pit` | 绝影·GEESE 崩地重砸 | 原版切片+40纹理 |
| `gspkrauser` | W. KRAUSER | **AIRBORNE_DIVE** (投:MID_TORSO/技:MID_TORSO) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 崩山·W. KRA音速月刃 | 原版切片+40纹理 |
| `gspryo` | RYO SAKAZAKI | **AIRBORNE_DIVE** (投:AIRBORNE_DIVE/技:MID_TORSO) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_ground_crack` | 超必·RYO SA十字绝斩 | 原版切片+40纹理 |
| `gspterry` | TERRY BOGARD | **AIRBORNE_DIVE** (投:GROUND_WAVE/技:RISING_ANTI_AIR) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | MAX·TERRY 锁链狂抽 | 原版切片+40纹理 |
| `gspterry__1` | TERRY BOGARD | **AIRBORNE_DIVE** (投:GROUND_WAVE/技:MID_TORSO) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | MAX·TERRY 狂岚弹幕 | 原版切片+40纹理 |
| `gsptung` | TUNG FU RUE | **SKY_DROP** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_meteor_streak` + `vfx_sky_pillar` + `vfx_crater_pit` | MAX·TUNG F陨落天灾 | 原版切片+40纹理 |
| `hinako` | Hinako Shijo | **GROUND_WAVE** (投:GROUND_WAVE/技:RISING_ANTI_AIR) | `vfx_dust_wall` + `vfx_ground_crack` + `vfx_crater_pit` | 红莲·Hinako崩地重砸 | 混合切片+40纹理 |
| `kasumi` | Kasumi | **AIRBORNE_DIVE** (投:AIRBORNE_DIVE/技:SKY_DROP) | `vfx_shuriken_trail` + `vfx_debris_rock` + `vfx_ground_crack` | 奥义·Kasumi音速月刃 | 原版切片+40纹理 |
| `king` | King | **AIRBORNE_DIVE** (投:AIRBORNE_DIVE/技:AIRBORNE_DIVE) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | MAX·King狂岚弹幕 | 原版切片+40纹理 |
| `kula_kofe` | Kula Diamond | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:RISING_ANTI_AIR) | `vfx_glass_shatter` + `vfx_sky_pillar` + `vfx_frost_patch` | 绝对零度·冰结 | 原版切片+40纹理 |
| `lynn` | Lynn | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:MID_TORSO) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | NEO·Lynn领域核爆 | 混合切片+40纹理 |
| `m_mai02um` | Mai | **RISING_ANTI_AIR** (投:MID_TORSO/技:RISING_ANTI_AIR) | `vfx_flame_wisp` + `vfx_sonic_cone` + `vfx_scorch_mark` | 超必杀忍蜂 | 原版切片+40纹理 |
| `maiact` | Mai 2K2 | **AIRBORNE_DIVE** (投:MID_TORSO/技:MID_TORSO) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 不知火·凤焰舞 | 原版切片+40纹理 |
| `marco` | Marco Rodriguez | **AIRBORNE_DIVE** (投:MID_TORSO/技:SKY_DROP) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 崩山·Marco 瞬移乱舞 | 原版切片+40纹理 |
| `ryosp` | RYO SAKAZAKI | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:AIRBORNE_DIVE) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 崩山·RYO SA星涡吞噬 | 原版切片+40纹理 |
| `terry` | TERRY BOGARD | **GROUND_WAVE** (投:GROUND_WAVE/技:MID_TORSO) | `vfx_dust_wall` + `vfx_ground_crack` + `vfx_crater_pit` | 能量喷泉 | 混合切片+40纹理 |
| `terry2` | TERRY BOGARD | **MID_TORSO** (投:GROUND_WAVE/技:MID_TORSO) | `vfx_plasma_orb` + `vfx_sonic_cone` + `vfx_scorch_mark` | 饿狼咆哮 | 混合切片+40纹理 |
| `vice` | Vice | **GROUND_WAVE** (投:MID_TORSO/技:AIRBORNE_DIVE) | `vfx_ice_shard` + `vfx_ground_crack` + `vfx_frost_patch` | NEO·Vice崩地重砸 | 原版切片+40纹理 |
| `yuka` | YUKA | **SKY_DROP** (投:MID_TORSO/技:SKY_DROP) | `vfx_meteor_streak` + `vfx_sky_pillar` + `vfx_crater_pit` | 紫电·YUKA陨落天灾 | 混合切片+40纹理 |
| `a_haohmaru` | Haohmaru | **RISING_ANTI_AIR** (投:MID_TORSO/技:RISING_ANTI_AIR) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_scorch_mark` | 天霸封神斩 | 原版切片+40纹理 |
| `r_miduki` | Rasyouzin Miduki | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:SKY_DROP) | `vfx_void_vortex` + `vfx_sky_pillar` + `vfx_scorch_mark` | 魔界封神阵 | 原版切片+40纹理 |
| `ukyo` | Phantom Ukyo | **AIRBORNE_DIVE** (投:MID_TORSO/技:AIRBORNE_DIVE) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_ground_crack` | 燕返·绯樱乱 | 原版切片+40纹理 |
| `casey` | casey | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:MID_TORSO) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 全垒打暴风弹 | 混合切片+40纹理 |
| `don` | don | **GROUND_WAVE** (投:GROUND_WAVE/技:RISING_ANTI_AIR) | `vfx_debris_rock` + `vfx_ground_crack` + `vfx_crater_pit` | 震荡地波裂 | 混合切片+40纹理 |
| `hothead` | hothead | **SKY_DROP** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_meteor_streak` + `vfx_sky_pillar` + `vfx_scorch_mark` | 天火燎原息 | 原版切片+40纹理 |
| `leo` | leo | **RISING_ANTI_AIR** (投:MID_TORSO/技:RISING_ANTI_AIR) | `vfx_tornado_coil` + `vfx_frost_patch` + `vfx_scorch_mark` | 疾风龙卷斩 | 混合切片+40纹理 |
| `mikey` | mikey | **RISING_ANTI_AIR** (投:MID_TORSO/技:RISING_ANTI_AIR) | `vfx_tornado_coil` + `vfx_sonic_cone` + `vfx_scorch_mark` | 彗星超冲撞 | 混合切片+40纹理 |
| `raph` | raph | **RISING_ANTI_AIR** (投:MID_TORSO/技:MID_TORSO) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_scorch_mark` | 猩红连环刺 | 混合切片+40纹理 |
| `shredder` | shredder | **GROUND_WAVE** (投:GROUND_WAVE/技:GROUND_WAVE) | `vfx_ice_shard` + `vfx_ground_crack` + `vfx_frost_patch` | 极寒地冰风暴 | 原版切片+40纹理 |
| `tmnt3_don` | tmnt3_don | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:SKY_DROP) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 雷霆棍旋风 | 纯40纹理定制 |
| `tmnt3_leo` | tmnt3_leo | **MID_TORSO** (投:MID_TORSO/技:MID_TORSO) | `vfx_plasma_orb` + `vfx_sonic_cone` + `vfx_scorch_mark` | 海潮双刀斩 | 纯40纹理定制 |
| `tmnt3_mikey` | tmnt3_mikey | **MID_TORSO** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_plasma_orb` + `vfx_crescent_vertical` + `vfx_scorch_mark` | 双节棍焰舞 | 纯40纹理定制 |
| `tmnt3_rahzar` | tmnt3_rahzar | **MID_TORSO** (投:MID_TORSO/技:MID_TORSO) | `vfx_plasma_orb` + `vfx_sonic_cone` + `vfx_scorch_mark` | 狼魂撕裂爪 | 纯40纹理定制 |
| `tmnt3_raph` | tmnt3_raph | **RISING_ANTI_AIR** (投:MID_TORSO/技:SKY_DROP) | `vfx_crescent_vertical` + `vfx_speed_needle` + `vfx_scorch_mark` | 赤焰破壳击 | 纯40纹理定制 |
| `tmnt3_slash` | tmnt3_slash | **GROUND_WAVE** (投:MID_TORSO/技:MID_TORSO) | `vfx_dust_wall` + `vfx_ground_crack` + `vfx_crater_pit` | 尖刺陨石滚 | 纯40纹理定制 |
| `tmnt3_super_shredder` | tmnt3_super_shredder | **FULLSCREEN_AERIAL** (投:GROUND_WAVE/技:SKY_DROP) | `vfx_void_vortex` + `vfx_sky_pillar` + `vfx_scorch_mark` | 超级暗影核爆 | 纯40纹理定制 |
| `janifer` | janifer | **RISING_ANTI_AIR** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_scorch_mark` | 星穹·janife升空烈破 | 纯40纹理定制 |
| `jean` | jean | **MID_TORSO** (投:MID_TORSO/技:RISING_ANTI_AIR) | `vfx_beam_core_layered` + `vfx_ember_dot` + `vfx_scorch_mark` | 深渊·jean光束炮 | 纯40纹理定制 |
| `marry` | marry | **MID_TORSO** (投:MID_TORSO/技:MID_TORSO) | `vfx_plasma_orb` + `vfx_sonic_cone` + `vfx_scorch_mark` | 爆裂·marry音速月刃 | 纯40纹理定制 |
| `niny` | niny | **FULLSCREEN_AERIAL** (投:MID_TORSO/技:MID_TORSO) | `vfx_halo_arc` + `vfx_sky_pillar` + `vfx_scorch_mark` | 苍穹·niny狂岚弹幕 | 纯40纹理定制 |
| `ramma` | ramma | **AIRBORNE_DIVE** (投:MID_TORSO/技:MID_TORSO) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_ground_crack` | 苍穹·ramma十字绝斩 | 纯40纹理定制 |
| `sugico` | sugico | **SKY_DROP** (投:MID_TORSO/技:MID_TORSO) | `vfx_meteor_streak` + `vfx_sky_pillar` + `vfx_crater_pit` | 异界·sugico陨落天灾 | 纯40纹理定制 |
| `vivian` | vivian | **MID_TORSO** (投:MID_TORSO/技:GROUND_WAVE) | `vfx_plasma_orb` + `vfx_sonic_cone` + `vfx_scorch_mark` | 异界·vivian幻影连袭 | 纯40纹理定制 |
| `ccitrunks` | Mirai Trunks | **AIRBORNE_DIVE** (投:MID_TORSO/技:SKY_DROP) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 燃烧攻击 | 原版切片+40纹理 |
| `ccivegeta` | Prince Vegeta | **MID_TORSO** (投:MID_TORSO/技:MID_TORSO) | `vfx_beam_core_layered` + `vfx_sonic_cone` + `vfx_scorch_mark` | 终极闪光 | 原版切片+40纹理 |
| `jaga` | JAGA | **GROUND_WAVE** (投:GROUND_WAVE/技:MID_TORSO) | `vfx_dust_wall` + `vfx_ground_crack` + `vfx_crater_pit` | 深渊·JAGA崩地重砸 | 混合切片+40纹理 |
| `karateka` | KARATEKA | **MID_TORSO** (投:MID_TORSO/技:SKY_DROP) | `vfx_plasma_orb` + `vfx_smoke_puff` + `vfx_scorch_mark` | 深渊·KARATE幻影连袭 | 纯40纹理定制 |
| `moon` | MOON | **AIRBORNE_DIVE** (投:MID_TORSO/技:MID_TORSO) | `vfx_shuriken_trail` + `vfx_sonic_cone` + `vfx_ground_crack` | 终极·MOON锁链狂抽 | 原版切片+40纹理 |
| `ranma` | RANMA | **RISING_ANTI_AIR** (投:MID_TORSO/技:RISING_ANTI_AIR) | `vfx_crescent_vertical` + `vfx_sonic_cone` + `vfx_scorch_mark` | 飞龙升天破 | 混合切片+40纹理 |
| `sukapon` | SUKAPON | **SKY_DROP** (投:AIRBORNE_DIVE/技:SKY_DROP) | `vfx_meteor_streak` + `vfx_sky_pillar` + `vfx_crater_pit` | 异界·SUKAPO陨落天灾 | 混合切片+40纹理 |
