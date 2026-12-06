# Mod 效果维护

有结构化 effects 的 Mod，以 effects 为效果来源，effectDetails 使用变量引用。

- 普通词条用 {effects.0}，标签、数值和单位一起跟随 effects。
- displayName 已是完整句子时，用 {effects.0.displayName}，只维护上方完整文案。
- 带触发条件、适用对象、持续时间或限制的完整句子必须保留，可在其中引用 {effects.0.value}、{effects.0.unit} 等字段。
- 备注与组合套装效果不因迁移而删除；英文 effectDetailsEn 独立维护。
- 没有 effects 的资料原本只有一份描述，继续维护 effectDetails，不制造第二份。

例如成长之力：武器触发后 小队 {effects.0} 持续 {effects.1.value}{effects.1.unit}。禁止将完整描述直接替换为裸词条列表。

变量仅支持 effects.N 及 value、absValue、displayName、unit 字段，不执行代码。查询、聊天、DSH 和卡片生成会读取展开后的描述。

## 批量迁移

预览（不写入）：

    node scripts/migrate-mod-effect-templates.js

执行：

    node scripts/migrate-mod-effect-templates.js --apply

脚本按目录及 categoryRefs 双重排除 auramod、archonmod、4kmod；不改 effects，也不覆盖手工模板。可重复运行，已完成的条目不会重复修改。结构化标签与普通词条文案有出入时，让普通词条跟随 effects，并在输出中列明。完整句子的数值替换须保持原文展开一致。

写入前检查并发编辑，原文件备份到仓库外的 Warframe-archives。输出中的 singleSource 无需迁移；noOverlap 表示描述与 effects 没有重复内容，原样保留。

## 数值、正负号与单位

`{effects.0.amount}` 一次输出带符号、数值及单位的数量，例如 +50%、-20%、+7秒或 x1.33；不包含词条名称。

例如：`被击倒时 {effects.0.amount} 减伤`。不需要加号的句子使用 `{effects.0.value}{effects.0.unit}`，例如 `持续 {effects.1.value}{effects.1.unit}`。

已有模板的符号与单位合并：`node scripts/migrate-mod-effect-templates.js --compact-tokens --apply`。仍跳过 auramod、archonmod、4kmod。

## 描述内的图标

Mod 描述可使用与配卡相同的图标占位符，例如 `{冲击伤害图标}伤害`、`{{火焰伤害图标}伤害图标}`；默认输出图标和名称。仅显示图标用 `{{冲击伤害图标}伤害图标|}`。

例：`{effects.0.amount} {冲击伤害图标}伤害`。卡面伤害图标在绘制时变为白色，右侧描述使用现有深灰色。共享图标源文件及配卡等其他区域的颜色规则不变。

## 结构化 stat 缺失修复

运行 `node scripts/repair-mod-stat-coverage.js` 预览、`--apply` 应用、`--check` 检查漂移。备份保存在仓库外 Warframe-archives。只解析完整明确的数值属性行，写入 effects 并在 effectDetails 引用变量；解析后的文案必须逐字一致。触发条件、复杂机制及不明数值不自动推断。auramod、archonmod、4kmod 不参与此自动补齐。

sync-mods 的新建、合并和现有资料更新均复用 src/mod-stat-coverage.js。对照当前官方英文模板中已支持的移动、暴击、触发、多重、装填、减伤维度，若发现本地描述与 stat 同时漏项，写入前会阻止同步，要求先核实数值。该检查不代表已核实所有 Mod 的全部最新机制。
