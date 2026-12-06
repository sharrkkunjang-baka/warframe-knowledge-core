# 组合 Mod 的共享效果

每套 Mod 只在本目录的一份 JSON 中维护 `setBonusDetails`。例如角斗士套是 `gladiator-set.json`。

成员 Mod 保留 `setFamily`，通过 `setBonusRef` 指向共享文件：

```json
"setFamily": "Gladiator Set",
"setBonusRef": "knowledge/mod-sets/gladiator-set.json"
```

修改共享文件中的 `setBonusDetails`，即可影响整套成员的 Mod 卡面、描述和效果检索。成员文件不再保存组合效果文案或其证据的副本。修改后，现有消息图片不会变化；重新查询生成新图。

成员自身属性仍在成员 JSON 的 `effects` 中维护；`displayName` 只写属性名，`value` 写数值，`unit` 写单位，完整条件句放在 `effectDetails` 并引用这些字段。

维护命令（位于 warframe-knowledge-core 根目录）：

```text
node scripts/repair-mod-fields-and-sets.js
node scripts/repair-mod-fields-and-sets.js --apply
node scripts/sync-set-mod-bonuses.js --check
```

迁移默认只预览。应用时备份在仓库外的 `D:/Warframe-archives`，遇到同套效果文案冲突会停止，避免覆盖人工编辑。同步脚本只维护引用，不覆盖共享文案。
