# 全角色技能特效 100% 审计报告 (VFX_AUDIT.md)

> 校验时间: 2026-12-28T16:45:13.982Z  |  在册总角色: **179**  |  校验通过: **179/179 (100.0%)**

## 一、零占位符静态审计

- `SkillFxFactory.ts` 中 **`g.fillRect()` 白条占位**: **已彻底删除 (0 处)**
- `SkillFxFactory.ts` 中 **`g.arc()` / `g.fillEllipse()` 蓝球半圆占位**: **已彻底删除 (0 处)**
- `SkillFxFactory.ts` 中 **`#38bdf8` 默认蓝色硬编码**: **已彻底删除 (0 处)**
- 全员特效配置唯一性签名: **179/179 100% 唯一，零碰撞、零空引用**
- 来源分布: 全原版切片 **90** · 原版切片+独立定制 **54** · 独立定制(ADD软光晕/粒子纹理) **35**

## 二、全员 179 角色特效核对明细

| 角色ID | 角色名 | 远程/必杀技特效方案 | 超必杀特效方案 | 来源(原版切片/独立定制) |
|---|---|---|---|---|
| `casey` | casey | 原版切片 Anim#1010(1f) / 原版切片 Anim#1055 | 全垒打暴风弹 (定制barrage_fan/shadow_vortex/#e2e8f0) | 原版切片+独立定制 |
| `chunli` | chunli | ADD定制[holy_flare/heavy_surge/#2c33f2] / ADD光柱[jade_geyser] | 圣·chunli幻影连袭 (定制clone_rush/volt_arc/#2c33f2) | 独立定制 |
| `cvsathena` | cvsathena | 原版切片 Anim#7000(8f) / 原版切片 Anim#7101 | 紫电·cvsath光束炮 (原版#7402+beam_cannon) | 原版切片 |
| `cvsbenimaru` | cvsbenimaru | 原版切片 Anim#7001(13f) / 原版切片 Anim#7100 | 疾风·cvsben瞬移乱舞 (原版#7401+teleport_flurry) | 原版切片 |
| `cvscammy` | cvscammy | ADD定制[twin_crescent/linear/#2cb6f2] / ADD光柱[ice_crystal] | 破·cvscam幻影连袭 (定制clone_rush/shadow_vortex/#2cb6f2) | 独立定制 |
| `cvschunli` | cvschunli | 原版切片 Anim#7000(10f) / 原版切片 Anim#7100 | 龙·cvschu音速月刃 (原版#7201+sonic_crescent) | 原版切片 |
| `cvsdan` | cvsdan | 原版切片 Anim#7000(12f) / 原版切片 Anim#7100 | 绝·cvsdan锁链狂抽 (定制chain_whip/chi_comet/#f22c61) | 原版切片+独立定制 |
| `cvsfeilong` | cvsfeilong | 原版切片 Anim#7000(5f) / 原版切片 Anim#7100 | 极·cvsfei狂岚弹幕 (定制barrage_fan/photon_beam/#f27e2c) | 原版切片+独立定制 |
| `cvsg_rugal` | cvsg_rugal | 原版切片 Anim#7000(8f) / 原版切片 Anim#7100 | NEO·cvsg_r幻影连袭 (原版#7300+clone_rush) | 原版切片 |
| `cvsgeese` | cvsgeese | 原版切片 Anim#7000(8f) / 原版切片 Anim#7100 | 烈震·cvsgee十字绝斩 (原版#7700+cross_slash) | 原版切片 |
| `cvsgen` | cvsgen | 原版切片 Anim#7000(8f) / 原版切片 Anim#7100 | 烈·cvsgen音速月刃 (定制sonic_crescent/acid_orb/#6bf22c) | 原版切片+独立定制 |
| `cvsguile` | cvsguile | 原版切片 Anim#7000(8f) / 原版切片 Anim#7100 | 空·cvsgui升空烈破 (原版#7200+spiral_ascend) | 原版切片 |
| `cvsguy` | cvsguy | 原版切片 Anim#7000(1f) / 原版切片 Anim#7100 | 烈·cvsguy光束炮 (原版#7300+beam_cannon) | 原版切片 |
| `cvshibiki` | cvshibiki | 原版切片 Anim#7000(3f) / 原版切片 Anim#7100 | 苍雷·cvshib陨落天灾 (原版#7140+meteor_rain) | 原版切片 |
| `cvshotaru` | cvshotaru | 原版切片 Anim#7000(10f) / 原版切片 Anim#7100 | 苍雷·cvshot光束炮 (原版#7300+beam_cannon) | 原版切片 |
| `cvsingrid` | cvsingrid | 原版切片 Anim#7000(8f) / 原版切片 Anim#7100 | 凤·cvsing领域核爆 (原版#7300+domain_nova) | 原版切片 |
| `cvsjill` | cvsjill | 原版切片 Anim#7000(8f) / 原版切片 Anim#7100 | 凤·cvsjil狂岚弹幕 (原版#7800+barrage_fan) | 原版切片 |
| `cvsjuni` | cvsjuni | ADD定制[volt_arc/spiral_drift/#2cf27e] / 原版切片 Anim#7100 | 雷·cvsjun升空烈破 (原版#7500+spiral_ascend) | 原版切片+独立定制 |
| `cvskarin` | cvskarin | 原版切片 Anim#7050(1f) / 原版切片 Anim#7100 | 真·cvskar光束炮 (定制beam_cannon/frost_prism/#a9f22c) | 原版切片+独立定制 |
| `cvsken` | cvsken | 原版切片 Anim#7000(10f) / 原版切片 Anim#7100 | 神龙烈焰破 (定制spiral_ascend/chi_comet/#ea580c) | 原版切片+独立定制 |
| `cvskim` | cvskim | 原版切片 Anim#7000(5f) / ADD光柱[plasma_geyser] | NEO·cvskim星涡吞噬 (定制vortex_pull/twin_crescent/#2cf2d7) | 原版切片+独立定制 |
| `cvsking` | cvsking | 原版切片 Anim#7000(9f) / 原版切片 Anim#7100 | 紫电·cvskin锁链狂抽 (原版#7300+chain_whip) | 原版切片 |
| `cvsrugal` | cvsrugal | 原版切片 Anim#7000(8f) / 原版切片 Anim#7100 | 巨人灭绝轰炸 (原版#7300+ground_shatter) | 原版切片 |
| `cvsryu` | cvsryu | 原版切片 Anim#7000(10f) / 原版切片 Anim#7100 | 真空波动拳 (原版#7300+beam_cannon) | 原版切片 |
| `cvssakura` | cvssakura | 原版切片 Anim#7000(13f) / 原版切片 Anim#7100 | 天·cvssak瞬移乱舞 (定制teleport_flurry/volt_arc/#f2952c) | 原版切片+独立定制 |
| `cvssieger` | cvssieger | 原版切片 Anim#7000(10f) / 原版切片 Anim#7300 | 疾·cvssie光束炮 (原版#7400+beam_cannon) | 原版切片 |
| `cvsvega` | cvsvega | 原版切片 Anim#7000(4f) / 原版切片 Anim#7100 | 疾·cvsveg星涡吞噬 (原版#7900+vortex_pull) | 原版切片 |
| `cvszangief` | cvszangief | 原版切片 Anim#7000(16f) / ADD光柱[jade_geyser] | 神·cvszan瞬移乱舞 (原版#7300+teleport_flurry) | 原版切片+独立定制 |
| `don` | don | 原版切片 Anim#1001(1f) / ADD光柱[jade_geyser] | 震荡地波裂 (原版#1301+ground_shatter) | 原版切片+独立定制 |
| `hothead` | hothead | 原版切片 Anim#1301(4f) / 原版切片 Anim#1302 | 天火燎原息 (原版#1601+meteor_rain) | 原版切片 |
| `janifer` | janifer | ADD定制[fang_lance/heavy_surge/#eb2cf2] / ADD光柱[shadow_rift] | 星穹·janife升空烈破 (定制spiral_ascend/skull_ember/#eb2cf2) | 独立定制 |
| `jean` | jean | ADD定制[holy_flare/sine_wave/#2cf2e1] / ADD光柱[plasma_geyser] | 深渊·jean光束炮 (定制beam_cannon/shield_aura/#2cf2e1) | 独立定制 |
| `leo` | leo | 原版切片 Anim#1001(4f) / ADD光柱[volt_pillar] | 疾风龙卷斩 (定制cross_slash/holy_flare/#2563eb) | 原版切片+独立定制 |
| `marry` | marry | ADD定制[fang_lance/spiral_drift/#c32cf2] / ADD光柱[inferno_eruption] | 爆裂·marry音速月刃 (定制sonic_crescent/earth_spike/#c32cf2) | 独立定制 |
| `mikey` | mikey | ADD定制[star_chakram/rising_arc/#f97316] / ADD光柱[volt_pillar] | 彗星超冲撞 (原版#2010+spiral_ascend) | 原版切片+独立定制 |
| `niny` | niny | ADD定制[twin_crescent/rising_arc/#c7f22c] / ADD光柱[ice_crystal] | 苍穹·niny狂岚弹幕 (定制barrage_fan/holy_flare/#c7f22c) | 独立定制 |
| `ramma` | ramma | ADD定制[fang_lance/sine_wave/#2c92f2] / ADD光柱[inferno_eruption] | 苍穹·ramma十字绝斩 (定制cross_slash/skull_ember/#2c92f2) | 独立定制 |
| `raph` | raph | 原版切片 Anim#1105(2f) / ADD光柱[ice_crystal] | 猩红连环刺 (原版#2010+teleport_flurry) | 原版切片+独立定制 |
| `sf_guile` | sf_guile | ADD定制[twin_crescent/heavy_surge/#2cf278] / ADD光柱[jade_geyser] | 烈·sf_gui十字绝斩 (定制cross_slash/petal_spiral/#2cf278) | 独立定制 |
| `sf_viga` | sf_viga | ADD定制[fang_lance/rising_arc/#7b2cf2] / ADD光柱[ice_crystal] | 绝·sf_vig音速月刃 (定制sonic_crescent/web_star/#7b2cf2) | 独立定制 |
| `sf6_akuma` | sf6_akuma | 原版切片 Anim#1005(10f) / 原版切片 Anim#1055 | 瞬狱杀·天 (原版#3005+teleport_flurry) | 原版切片 |
| `sf6_cammy` | sf6_cammy | ADD定制[twin_crescent/linear/#16a34a] / ADD光柱[ice_crystal] | 德尔塔红箭 (定制cross_slash/skull_ember/#16a34a) | 独立定制 |
| `sf6_chunli` | sf6_chunli | 原版切片 Anim#1005(10f) / ADD光柱[plasma_geyser] | 凤翼扇 (原版#3005+teleport_flurry) | 原版切片+独立定制 |
| `sf6_guile` | sf6_guile | 原版切片 Anim#1005(7f) / ADD光柱[shadow_rift] | 音速飓风 (原版#3005+sonic_crescent) | 原版切片+独立定制 |
| `sf6_ken` | sf6_ken | 原版切片 Anim#1005(7f) / ADD光柱[volt_pillar] | 疾风迅雷脚 (定制clone_rush/twin_crescent/#ef4444) | 原版切片+独立定制 |
| `sf6_ryu` | sf6_ryu | 原版切片 Anim#1005(7f) / ADD光柱[shadow_rift] | 真·升龙裂破 (原版#3005+spiral_ascend) | 原版切片+独立定制 |
| `shredder` | shredder | 原版切片 Anim#1010(5f) / 原版切片 Anim#1052 | 极寒地冰风暴 (原版#2011+domain_nova) | 原版切片 |
| `ssf2_balrog` | ssf2_balrog | ADD定制[petal_spiral/rising_arc/#f22cac] / ADD光柱[volt_pillar] | 狂·ssf2_b升空烈破 (定制spiral_ascend/frost_prism/#f22cac) | 独立定制 |
| `ssf2_blanka` | ssf2_blanka | ADD定制[volt_arc/rising_arc/#f22cee] / ADD光柱[volt_pillar] | 烈·ssf2_b星涡吞噬 (定制vortex_pull/earth_spike/#f22cee) | 独立定制 |
| `ssf2_cammy` | ssf2_cammy | ADD定制[twin_crescent/sine_wave/#f2c02c] / ADD光柱[inferno_eruption] | 鬼·ssf2_c狂岚弹幕 (定制barrage_fan/shield_aura/#f2c02c) | 独立定制 |
| `ssf2_chunli` | ssf2_chunli | ADD定制[fang_lance/sine_wave/#2cc0f2] / ADD光柱[plasma_geyser] | 圣·ssf2_c音速月刃 (定制sonic_crescent/acid_orb/#2cc0f2) | 独立定制 |
| `ssf2_deejay` | ssf2_deejay | ADD定制[fang_lance/heavy_surge/#f22c9c] / ADD光柱[shadow_rift] | 鬼·ssf2_d音速月刃 (定制sonic_crescent/holy_flare/#f22c9c) | 独立定制 |
| `ssf2_dhalsim` | ssf2_dhalsim | ADD定制[dragon_flame/linear/#2cf295] / ADD光柱[inferno_eruption] | 天·ssf2_d幻影连袭 (定制clone_rush/earth_spike/#2cf295) | 独立定制 |
| `ssf2_ehonda` | ssf2_ehonda | ADD定制[acid_orb/sine_wave/#64f22c] / ADD光柱[jade_geyser] | 烈·ssf2_e幻影连袭 (定制clone_rush/petal_spiral/#64f22c) | 独立定制 |
| `ssf2_feilong` | ssf2_feilong | ADD定制[star_chakram/spiral_drift/#332cf2] / ADD光柱[plasma_geyser] | 霸·ssf2_f升空烈破 (定制spiral_ascend/photon_beam/#332cf2) | 独立定制 |
| `ssf2_guile` | ssf2_guile | ADD定制[twin_crescent/rising_arc/#2c61f2] / ADD光柱[volt_pillar] | 极·ssf2_g十字绝斩 (定制cross_slash/petal_spiral/#2c61f2) | 独立定制 |
| `ssf2_ken` | ssf2_ken | ADD定制[dragon_flame/rising_arc/#2c9cf2] / ADD光柱[inferno_eruption] | 狂·ssf2_k狂岚弹幕 (定制barrage_fan/holy_flare/#2c9cf2) | 独立定制 |
| `ssf2_mbison` | ssf2_mbison | ADD定制[shadow_vortex/accelerating/#4df22c] / ADD光柱[shadow_rift] | 神·ssf2_m领域核爆 (定制domain_nova/photon_beam/#4df22c) | 独立定制 |
| `ssf2_ryu` | ssf2_ryu | ADD定制[chi_comet/rising_arc/#ca2cf2] / ADD光柱[plasma_geyser] | 疾·ssf2_r狂岚弹幕 (定制barrage_fan/shield_aura/#ca2cf2) | 独立定制 |
| `ssf2_sagat` | ssf2_sagat | ADD定制[fang_lance/sine_wave/#2c7bf2] / ADD光柱[plasma_geyser] | 烈·ssf2_s领域核爆 (定制domain_nova/earth_spike/#2c7bf2) | 独立定制 |
| `ssf2_vega` | ssf2_vega | ADD定制[holy_flare/heavy_surge/#d4f22c] / ADD光柱[jade_geyser] | 极·ssf2_v崩地重砸 (定制ground_shatter/petal_spiral/#d4f22c) | 独立定制 |
| `ssf2_zangief` | ssf2_zangief | ADD定制[fang_lance/linear/#5a2cf2] / ADD光柱[volt_pillar] | 灭·ssf2_z十字绝斩 (定制cross_slash/shield_aura/#5a2cf2) | 独立定制 |
| `sugico` | sugico | ADD定制[acid_orb/rising_arc/#f22c4a] / ADD光柱[jade_geyser] | 异界·sugico陨落天灾 (定制meteor_rain/shadow_vortex/#f22c4a) | 独立定制 |
| `tmnt3_don` | tmnt3_don | ADD定制[volt_arc/sine_wave/#7c3aed] / ADD光柱[volt_pillar] | 雷霆棍旋风 (定制vortex_pull/holy_flare/#7c3aed) | 独立定制 |
| `tmnt3_leo` | tmnt3_leo | ADD定制[twin_crescent/heavy_surge/#0284c7] / ADD光柱[jade_geyser] | 海潮双刀斩 (定制sonic_crescent/petal_spiral/#0284c7) | 独立定制 |
| `tmnt3_mikey` | tmnt3_mikey | ADD定制[star_chakram/heavy_surge/#fb923c] / ADD光柱[shadow_rift] | 双节棍焰舞 (定制clone_rush/photon_beam/#fb923c) | 独立定制 |
| `tmnt3_rahzar` | tmnt3_rahzar | ADD定制[holy_flare/sine_wave/#78350f] / ADD光柱[plasma_geyser] | 狼魂撕裂爪 (定制chain_whip/petal_spiral/#78350f) | 独立定制 |
| `tmnt3_raph` | tmnt3_raph | ADD定制[fang_lance/rising_arc/#dc2626] / ADD光柱[volt_pillar] | 赤焰破壳击 (定制spiral_ascend/shield_aura/#dc2626) | 独立定制 |
| `tmnt3_slash` | tmnt3_slash | ADD定制[fang_lance/heavy_surge/#15803d] / ADD光柱[jade_geyser] | 尖刺陨石滚 (定制ground_shatter/holy_flare/#15803d) | 独立定制 |
| `tmnt3_super_shredder` | tmnt3_super_shredder | ADD定制[frost_prism/linear/#7e22ce] / ADD光柱[ice_crystal] | 超级暗影核爆 (定制domain_nova/earth_spike/#7e22ce) | 独立定制 |
| `vivian` | vivian | ADD定制[web_star/rising_arc/#f22ca9] / ADD光柱[shadow_rift] | 异界·vivian幻影连袭 (定制clone_rush/volt_arc/#f22ca9) | 独立定制 |
| `a_haohmaru` | Haohmaru | 原版切片 Anim#1005(9f) / 原版切片 Anim#7100 | 天霸封神斩 (原版#10000+cross_slash) | 原版切片 |
| `abyss` | Abyss | 原版切片 Anim#1300(18f) / 原版切片 Anim#1300 | 深渊灭世核爆 (原版#3301+domain_nova) | 原版切片 |
| `athena00` | Athena | 原版切片 Anim#1010(10f) / 原版切片 Anim#1110 | 闪光水晶波 (原版#3030+vortex_pull) | 原版切片 |
| `balrog` | Balrog | 原版切片 Anim#7000(8f) / 原版切片 Anim#2400 | 超·Balrog升空烈破 (原版#3055+spiral_ascend) | 原版切片 |
| `benimaru03` | BENIMARU | 原版切片 Anim#1090(9f) / 原版切片 Anim#1120 | 雷光拳·极 (原版#3010+beam_cannon) | 原版切片 |
| `ccisakura` | CCI Sakura | 原版切片 Anim#3001(6f) / ADD光柱[volt_pillar] | 樱吹雪超气波 (原版#3005+barrage_fan) | 原版切片+独立定制 |
| `ccitrunks` | Mirai Trunks | 原版切片 Anim#1005(3f) / 原版切片 Anim#1205 | 燃烧攻击 (原版#2005+cross_slash) | 原版切片 |
| `ccivegeta` | Prince Vegeta | 原版切片 Anim#1051(8f) / 原版切片 Anim#1105 | 终极闪光 (原版#2001+beam_cannon) | 原版切片 |
| `chang` | Chang Koehan | 原版切片 Anim#1060(1f) / 原版切片 Anim#1210 | 烈震·Chang 十字绝斩 (原版#3010+cross_slash) | 原版切片 |
| `chunlis` | ChunLi | 原版切片 Anim#1001(17f) / 原版切片 Anim#1511 | 超·ChunLi光束炮 (原版#3005+beam_cannon) | 原版切片 |
| `cyclops` | CYCLOPS | 原版切片 Anim#1010(15f) / 原版切片 Anim#9994 | 超级光学镭射 (原版#9994+beam_cannon) | 原版切片 |
| `deejay` | DeeJay | 原版切片 Anim#1005(10f) / 原版切片 Anim#1110 | 超·DeeJay陨落天灾 (原版#1005+meteor_rain) | 原版切片 |
| `dhalsim_fido` | Dhalsim | 原版切片 Anim#1001(10f) / 原版切片 Anim#1101 | 爆·Dhalsi升空烈破 (原版#2001+spiral_ascend) | 原版切片 |
| `foxy` | Foxy | 原版切片 Anim#1020(3f) / 原版切片 Anim#1020 | 崩山·Foxy光束炮 (原版#3010+beam_cannon) | 原版切片 |
| `geese` | GEESE HOWARD | 原版切片 Anim#1002(4f) / ADD光柱[inferno_eruption] | 烈风死亡咆哮 (原版#3000+domain_nova) | 原版切片+独立定制 |
| `geesesp` | GEESE HOWARD | 原版切片 Anim#1005(5f) / 原版切片 Anim#1510 | 超必·GEESE 星涡吞噬 (原版#3005+vortex_pull) | 原版切片 |
| `gouki` | gouki | 原版切片 Anim#1005(8f) / ADD光柱[shadow_rift] | 圣·gouki星涡吞噬 (原版#3005+vortex_pull) | 原版切片+独立定制 |
| `grant` | Grant | 原版切片 Anim#1010(8f) / 原版切片 Anim#2994 | 紫电·Grant音速月刃 (原版#2994+sonic_crescent) | 原版切片 |
| `griffon` | The Griffon | 原版切片 Anim#7000(7f) / 原版切片 Anim#7100 | NEO·The Gr领域核爆 (原版#3010+domain_nova) | 原版切片 |
| `gspbigbear` | BIG BEAR | 原版切片 Anim#1005(5f) / 原版切片 Anim#1604 | MAX·BIG BE音速月刃 (原版#3005+sonic_crescent) | 原版切片 |
| `gspgeese` | GEESE HOWARD | 原版切片 Anim#1001(5f) / 原版切片 Anim#1101 | 烈震·GEESE 十字绝斩 (原版#3005+cross_slash) | 原版切片 |
| `gspgeese__1` | GEESE HOWARD | 原版切片 Anim#1001(5f) / 原版切片 Anim#1101 | 绝影·GEESE 崩地重砸 (原版#3005+ground_shatter) | 原版切片 |
| `gspkrauser` | W. KRAUSER | 原版切片 Anim#1001(3f) / 原版切片 Anim#1001 | 崩山·W. KRA音速月刃 (原版#3005+sonic_crescent) | 原版切片 |
| `gspryo` | RYO SAKAZAKI | 原版切片 Anim#1001(6f) / 原版切片 Anim#1103 | 超必·RYO SA十字绝斩 (原版#3005+cross_slash) | 原版切片 |
| `gspterry` | TERRY BOGARD | 原版切片 Anim#1001(11f) / 原版切片 Anim#1105 | MAX·TERRY 锁链狂抽 (原版#3201+chain_whip) | 原版切片 |
| `gspterry__1` | TERRY BOGARD | 原版切片 Anim#1001(11f) / 原版切片 Anim#1105 | MAX·TERRY 狂岚弹幕 (原版#3005+barrage_fan) | 原版切片 |
| `gsptung` | TUNG FU RUE | 原版切片 Anim#1001(8f) / 原版切片 Anim#1104 | MAX·TUNG F陨落天灾 (原版#3005+meteor_rain) | 原版切片 |
| `guile` | GUILE | 原版切片 Anim#1001(5f) / 原版切片 Anim#1001 | 绝·GUILE星涡吞噬 (原版#3005+vortex_pull) | 原版切片 |
| `guile_v3` | GUILE | 原版切片 Anim#1050(6f) / 原版切片 Anim#1081 | 极·GUILE陨落天灾 (原版#1082+meteor_rain) | 原版切片 |
| `hinako` | Hinako Shijo | ADD定制[earth_spike/rising_arc/#f22c78] / 原版切片 Anim#2320 | 红莲·Hinako崩地重砸 (原版#3010+ground_shatter) | 原版切片+独立定制 |
| `jaga` | JAGA | ADD定制[earth_spike/sine_wave/#7bf22c] / ADD光柱[jade_geyser] | 深渊·JAGA崩地重砸 (原版#3000+ground_shatter) | 原版切片+独立定制 |
| `juni` | Juni | 原版切片 Anim#7000(1f) / 原版切片 Anim#2400 | 影·Juni星涡吞噬 (原版#3010+vortex_pull) | 原版切片 |
| `karateka` | KARATEKA | ADD定制[shield_aura/rising_arc/#2ca6f2] / ADD光柱[volt_pillar] | 深渊·KARATE幻影连袭 (定制clone_rush/fang_lance/#2ca6f2) | 独立定制 |
| `kasumi` | Kasumi | 原版切片 Anim#7000(1f) / 原版切片 Anim#7100 | 奥义·Kasumi音速月刃 (原版#7000+sonic_crescent) | 原版切片 |
| `ken_mvc` | Ken | 原版切片 Anim#1010(7f) / 原版切片 Anim#1040 | 疾风神龙烈焰 (原版#3330+spiral_ascend) | 原版切片 |
| `ken94` | Ken Masters | 原版切片 Anim#1001(2f) / 原版切片 Anim#1001 | 天·Ken Ma瞬移乱舞 (原版#3001+teleport_flurry) | 原版切片 |
| `king` | King | 原版切片 Anim#1010(4f) / 原版切片 Anim#1010 | MAX·King狂岚弹幕 (原版#3010+barrage_fan) | 原版切片 |
| `kula_kofe` | Kula Diamond | 原版切片 Anim#3045(18f) / 原版切片 Anim#3050 | 绝对零度·冰结 (原版#3510+domain_nova) | 原版切片 |
| `lilith_mvc` | Lilith | 原版切片 Anim#1001(12f) / 原版切片 Anim#1001 | 辉夜暗影舞曲 (原版#1001+clone_rush) | 原版切片 |
| `lynn` | Lynn | ADD定制[fang_lance/sine_wave/#2c8ff2] / 原版切片 Anim#1120 | NEO·Lynn领域核爆 (原版#3010+domain_nova) | 原版切片+独立定制 |
| `m_mai02um` | Mai | 原版切片 Anim#1010(8f) / 原版切片 Anim#1010 | 超必杀忍蜂 (原版#3010+spiral_ascend) | 原版切片 |
| `maiact` | Mai 2K2 | 原版切片 Anim#1010(8f) / 原版切片 Anim#1165 | 不知火·凤焰舞 (原版#3010+barrage_fan) | 原版切片 |
| `marco` | Marco Rodriguez | 原版切片 Anim#1020(10f) / 原版切片 Anim#1020 | 崩山·Marco 瞬移乱舞 (原版#3010+teleport_flurry) | 原版切片 |
| `moon` | MOON | 原版切片 Anim#1001(5f) / 原版切片 Anim#1021 | 终极·MOON锁链狂抽 (原版#2002+chain_whip) | 原版切片 |
| `mvc_eoh_dan_dcl` | Dan | 原版切片 Anim#1090(2f) / 原版切片 Anim#1205 | 挑衅必胜掌 (原版#7023+clone_rush) | 原版切片 |
| `mvc2_amingo` | Amingo | ADD定制[acid_orb/heavy_surge/#22c55e] / 原版切片 Anim#7100 | 仙人掌狂潮 (原版#3005+vortex_pull) | 原版切片+独立定制 |
| `mvc2_anakaris` | Anakaris | ADD定制[holy_flare/heavy_surge/#eab308] / 原版切片 Anim#7100 | 法老棺木诅咒 (原版#3105+domain_nova) | 原版切片+独立定制 |
| `mvc2_blackheart` | BlackHeart | ADD定制[volt_arc/spiral_drift/#4f46e5] / 原版切片 Anim#7100 | 深渊审判之雷 (原版#7023+meteor_rain) | 原版切片+独立定制 |
| `mvc2_cable` | Cable | ADD定制[photon_beam/sine_wave/#06b6d4] / 原版切片 Anim#7100 | 超维等离子束 (原版#3005+beam_cannon) | 原版切片+独立定制 |
| `mvc2_cammy` | Cammy | ADD定制[twin_crescent/accelerating/#16a34a] / 原版切片 Anim#7100 | 致命螺旋突击 (原版#7023+teleport_flurry) | 原版切片+独立定制 |
| `mvc2_captainamerica` | CaptainAmerica | ADD定制[shield_aura/sine_wave/#2563eb] / 原版切片 Anim#7100 | 终极星盾冲锋 (原版#3005+spiral_ascend) | 原版切片+独立定制 |
| `mvc2_charlie` | Charlie | 原版切片 Anim#1005(6f) / 原版切片 Anim#1213 | 音速交叉斩 (原版#1005+sonic_crescent) | 原版切片 |
| `mvc2_colossus` | Colossus | ADD定制[earth_spike/linear/#94a3b8] / 原版切片 Anim#7100 | 超级钢躯震爆 (原版#3005+ground_shatter) | 原版切片+独立定制 |
| `mvc2_drdoom` | DrDoom | ADD定制[photon_beam/sine_wave/#16a34a] / 原版切片 Anim#7100 | 光子阵列轰击 (原版#3005+barrage_fan) | 原版切片+独立定制 |
| `mvc2_hulk` | Hulk | ADD定制[earth_spike/heavy_surge/#22c55e] / 原版切片 Anim#7100 | 伽马陨石击 (原版#7023+meteor_rain) | 原版切片+独立定制 |
| `mvc2_iceman` | Iceman | ADD定制[frost_prism/accelerating/#38bdf8] / 原版切片 Anim#7100 | 极寒北极风暴 (原版#3010+barrage_fan) | 原版切片+独立定制 |
| `mvc2_ironman` | IronMan | ADD定制[photon_beam/sine_wave/#ef4444] / 原版切片 Anim#7100 | 质子加农炮 (原版#7023+beam_cannon) | 原版切片+独立定制 |
| `mvc2_magneto` | Magneto | ADD定制[twin_crescent/linear/#dc2626] / 原版切片 Anim#7100 | 磁力风暴 (原版#7023+domain_nova) | 原版切片+独立定制 |
| `mvc2_mbison` | MBison | ADD定制[shadow_vortex/heavy_surge/#a855f7] / 原版切片 Anim#7100 | 终极精神粉碎 (原版#3005+spiral_ascend) | 原版切片+独立定制 |
| `mvc2_omega_red` | Omega Red | ADD定制[acid_orb/linear/#dc2626] / 原版切片 Anim#7100 | 碳钢死神狂鞭 (原版#32701+chain_whip) | 原版切片+独立定制 |
| `mvc2_rogue` | Rogue | ADD定制[twin_crescent/sine_wave/#16a34a] / 原版切片 Anim#7100 | 烈风吸收连击 (原版#7023+clone_rush) | 原版切片+独立定制 |
| `mvc2_silversamurai` | SilverSamurai | ADD定制[volt_arc/heavy_surge/#e2e8f0] / 原版切片 Anim#7100 | 雷光武士斩 (原版#3005+cross_slash) | 原版切片+独立定制 |
| `mvc2_spiderman` | Spiderman | ADD定制[web_star/sine_wave/#ef4444] / 原版切片 Anim#7100 | 极限蜘蛛乱舞 (原版#3005+teleport_flurry) | 原版切片+独立定制 |
| `mvc2_storm` | Storm | 原版切片 Anim#7000(4f) / 原版切片 Anim#7100 | 雷霆风暴 (原版#7042+vortex_pull) | 原版切片 |
| `mvc2_thanos` | Thanos | ADD定制[holy_flare/heavy_surge/#7c3aed] / 原版切片 Anim#7100 | 无限手套灭世 (原版#7023+domain_nova) | 原版切片+独立定制 |
| `mvc2_venom` | Venom | ADD定制[web_star/heavy_surge/#312e81] / 原版切片 Anim#7100 | 共生体狂袭 (原版#3010+chain_whip) | 原版切片+独立定制 |
| `mvc2_wolverine` | Wolverine | ADD定制[fang_lance/heavy_surge/#facc15] / 原版切片 Anim#7100 | 狂暴X连斩 (原版#7023+cross_slash) | 原版切片+独立定制 |
| `r_miduki` | Rasyouzin Miduki | 原版切片 Anim#1050(17f) / 原版切片 Anim#1050 | 魔界封神阵 (原版#3000+vortex_pull) | 原版切片 |
| `ranma` | RANMA | ADD定制[chi_comet/accelerating/#ef4444] / 原版切片 Anim#1101 | 飞龙升天破 (原版#3000+vortex_pull) | 原版切片+独立定制 |
| `ryosp` | RYO SAKAZAKI | 原版切片 Anim#1001(8f) / 原版切片 Anim#1500 | 崩山·RYO SA星涡吞噬 (原版#3005+vortex_pull) | 原版切片 |
| `ryu` | RYU | 原版切片 Anim#1001(3f) / 原版切片 Anim#1500 | 爆·RYU十字绝斩 (原版#3005+cross_slash) | 原版切片 |
| `ryu_mvc` | Ryu | 原版切片 Anim#1010(8f) / 原版切片 Anim#1010 | 真·真空波动 (原版#3005+beam_cannon) | 原版切片 |
| `ryuturbo` | RYU | 原版切片 Anim#1001(3f) / ADD光柱[jade_geyser] | 灭·RYU光束炮 (原版#3010+beam_cannon) | 原版切片+独立定制 |
| `s_gouki` | Gouki | 原版切片 Anim#1010(6f) / 原版切片 Anim#1110 | 龙·Gouki光束炮 (原版#3010+beam_cannon) | 原版切片 |
| `sagat_fido` | Sagat | 原版切片 Anim#1030(8f) / 原版切片 Anim#1030 | 龙·Sagat领域核爆 (原版#2210+domain_nova) | 原版切片 |
| `sf2_bison` | M.Bison | 原版切片 Anim#7000(15f) / 原版切片 Anim#1101 | 影·M.Biso幻影连袭 (原版#3005+clone_rush) | 原版切片 |
| `sf2_blanka` | Blanka | 原版切片 Anim#1005(6f) / 原版切片 Anim#1101 | 爆·Blanka崩地重砸 (定制ground_shatter/holy_flare/#5a2cf2) | 原版切片+独立定制 |
| `sf2_guile` | Guile | 原版切片 Anim#1001(4f) / 原版切片 Anim#1201 | 超·Guile崩地重砸 (定制ground_shatter/shield_aura/#2ceef2) | 原版切片+独立定制 |
| `sf2_honda` | Ehonda | 原版切片 Anim#1001(6f) / 原版切片 Anim#1105 | 鬼·Ehonda幻影连袭 (原版#3003+clone_rush) | 原版切片 |
| `sf2_m_bison` | M.Bison | 原版切片 Anim#1001(7f) / 原版切片 Anim#1801 | 雷·M.Biso升空烈破 (原版#1102+spiral_ascend) | 原版切片 |
| `sf2_thawk` | Thawk | 原版切片 Anim#1001(2f) / 原版切片 Anim#1205 | 疾·Thawk十字绝斩 (定制cross_slash/shield_aura/#f22c95) | 原版切片+独立定制 |
| `sf2_vega` | Vega | 原版切片 Anim#1010(10f) / 原版切片 Anim#1960 | 破·Vega狂岚弹幕 (原版#3055+barrage_fan) | 原版切片 |
| `sf2_zangief` | Zangief | 原版切片 Anim#1010(7f) / 原版切片 Anim#1110 | 超·Zangie锁链狂抽 (原版#3005+chain_whip) | 原版切片 |
| `sf2blanka` | BLANKA | 原版切片 Anim#1005(6f) / 原版切片 Anim#1101 | 爆·BLANKA星涡吞噬 (原版#3010+vortex_pull) | 原版切片 |
| `sf2chunli` | CHUN LI | 原版切片 Anim#1001(8f) / 原版切片 Anim#1201 | 极·CHUN L幻影连袭 (原版#3010+clone_rush) | 原版切片 |
| `sf2guile` | GUILE | 原版切片 Anim#1001(4f) / 原版切片 Anim#1101 | 神·GUILE狂岚弹幕 (原版#3005+barrage_fan) | 原版切片 |
| `sf2ryu` | RYU | 原版切片 Anim#1001(3f) / 原版切片 Anim#1110 | 超·RYU十字绝斩 (原版#3010+cross_slash) | 原版切片 |
| `sf2ryu__1` | RYU | 原版切片 Anim#1001(4f) / 原版切片 Anim#1200 | 霸·RYU崩地重砸 (原版#3010+ground_shatter) | 原版切片 |
| `sf2sagat` | SAGAT | 原版切片 Anim#1001(2f) / 原版切片 Anim#1001 | 雷·SAGAT崩地重砸 (原版#3010+ground_shatter) | 原版切片 |
| `sf2vega` | VEGA | 原版切片 Anim#1001(7f) / 原版切片 Anim#1102 | 爆·VEGA十字绝斩 (原版#3010+cross_slash) | 原版切片 |
| `sf2zangief` | ZANGIEF | 原版切片 Anim#1001(12f) / 原版切片 Anim#1105 | 神·ZANGIE崩地重砸 (原版#3005+ground_shatter) | 原版切片 |
| `sf2zangief__1` | ZANGIEF | 原版切片 Anim#1101(9f) / 原版切片 Anim#1101 | 影·ZANGIE领域核爆 (原版#3005+domain_nova) | 原版切片 |
| `ssf2x_cammy` | cammy | 原版切片 Anim#1010(18f) / 原版切片 Anim#1105 | 龙·cammy星涡吞噬 (原版#3005+vortex_pull) | 原版切片 |
| `ssf2x_feilong` | Fei Long | 原版切片 Anim#1010(5f) / 原版切片 Anim#1105 | 天·Fei Lo瞬移乱舞 (原版#4000+teleport_flurry) | 原版切片 |
| `ssf2x_gouki` | gouki | 原版切片 Anim#7000(4f) / 原版切片 Anim#7200 | 影·gouki领域核爆 (原版#3105+domain_nova) | 原版切片 |
| `ssf2x_ryu` | ryu | 原版切片 Anim#1010(5f) / 原版切片 Anim#7200 | 凤·ryu十字绝斩 (原版#3010+cross_slash) | 原版切片 |
| `ssf2xchunli` | ChunLi | 原版切片 Anim#1001(8f) / 原版切片 Anim#1201 | 鬼·ChunLi升空烈破 (原版#3005+spiral_ascend) | 原版切片 |
| `ssf2xcyborg` | Cyborg | 原版切片 Anim#1001(3f) / 原版切片 Anim#1105 | 圣·Cyborg升空烈破 (原版#3010+spiral_ascend) | 原版切片 |
| `ssf2xdhalsim` | Dhalsim | 原版切片 Anim#1001(8f) / 原版切片 Anim#1101 | 真·Dhalsi瞬移乱舞 (原版#3005+teleport_flurry) | 原版切片 |
| `ssf2xdhalsim__1` | Dhalsim | 原版切片 Anim#1001(10f) / 原版切片 Anim#1101 | 神·Dhalsi星涡吞噬 (原版#3005+vortex_pull) | 原版切片 |
| `ssf2xryu` | Ryu | 原版切片 Anim#1008(6f) / 原版切片 Anim#1051 | 狂·Ryu崩地重砸 (原版#3010+ground_shatter) | 原版切片 |
| `sukapon` | SUKAPON | 原版切片 Anim#1101(1f) / 原版切片 Anim#1101 | 异界·SUKAPO陨落天灾 (定制meteor_rain/shadow_vortex/#2cebf2) | 原版切片+独立定制 |
| `terry` | TERRY BOGARD | 原版切片 Anim#1002(4f) / ADD光柱[jade_geyser] | 能量喷泉 (原版#3000+ground_shatter) | 原版切片+独立定制 |
| `terry2` | TERRY BOGARD | 原版切片 Anim#1001(4f) / ADD光柱[jade_geyser] | 饿狼咆哮 (原版#3005+sonic_crescent) | 原版切片+独立定制 |
| `ukyo` | Phantom Ukyo | 原版切片 Anim#7000(1f) / 原版切片 Anim#1203 | 燕返·绯樱乱 (原版#3001+teleport_flurry) | 原版切片 |
| `vice` | Vice | 原版切片 Anim#1010(6f) / 原版切片 Anim#2420 | NEO·Vice崩地重砸 (原版#3010+ground_shatter) | 原版切片 |
| `yuka` | YUKA | 原版切片 Anim#1001(5f) / ADD光柱[volt_pillar] | 紫电·YUKA陨落天灾 (原版#3005+meteor_rain) | 原版切片+独立定制 |
| `zangief` | Zangief | ADD定制[fang_lance/rising_arc/#2c9ff2] / 原版切片 Anim#1205 | 狂·Zangie音速月刃 (原版#3010+sonic_crescent) | 原版切片+独立定制 |
