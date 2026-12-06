# Mod 效果分类

权威规则：src/mod-effect-categories.js。装备限制取官方分类快照与 mod-compatibility-overrides.json。

- 正面与负面属性均进入对应效果分类。
- 爆率与爆伤分别分类；两者同时存在时保留两项。
- 连击为总分类，另设初始连击、连击持续、连击获取；重击效率单独分类。
- 组合效果分类存放在 knowledge/mod-sets/*.json 的 categoryRefs，成员通过 setBonusRef 读取。
- 专属、集团、组合与效果分类并存；原有装备槽位分类保留。
- 效果持续时间、范围、触发概率、需求门槛等辅助数字不能直接视为技能持续、技能范围、触发几率或属性提升。
- 更新入口：sync-mods.js（新增与已有条目）、mod-entry-builder.js（构建与合并）、sync-mod-categories.js（分类定义）。
- 分类查询使用现有分类指令，无单独的武器查找兜底。
- 全量逐条分类投影：generated/mod-effect-category-audit.json。
