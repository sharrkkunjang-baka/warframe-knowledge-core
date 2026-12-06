# 技能 ischanneled 字段

按用户确认的震撼连结触发名单维护，不表示持续耗能技能。

- ischanneled：布尔值。true 表示名单中存在符合的施放方式或状态；false 表示不在本次确认名单内。
- channeledConditions：结构化约束数组，须同时满足。augment 记录强化 Mod 及 equipped；cast-mode 记录 tap/hold；phase 和 state 记录有效阶段；cast-source 的 allowed:false 排除指定施放来源。
- channeledNotes：不会排除触发资格的补充说明。

规则源为 ability-channeling.json；按官方本地化名称键和官方技能身份匹配，Prime、Umbra、共享技能和提前录入技能沿用相同规则。禁止按能量消耗或技能描述猜测。

生成入口 scripts/sync-abilities.js 和 scripts/sync-frame-card-metadata.js 共用 src/ability-channeling.js；生成目录和战甲技能快照都带此字段。新增确认名单时更新规则源，条件有变化时同步维护约束。
