# omd 参考项目跟进升级计划（v0.4.2 起持续机制）

Status: active（goal 驱动，跨会话续跑）
基线：docs/feature-parity-audit.md（45 点，34✅/1⚠️/10🚫，对照 OMC 5.4.0 + OMX 0.21.5——**轮 9 起参考快照已刷至 v5.7.0/0.21.9，本基线过期，重基线=U7**）

全维度问题链：维度框架=docs/dimension-framework.md｜闭包脚本=scripts/audit-dimension-closure.mjs｜守门=tests/docs/dimension-chain.test.js（两层门：恒跑层只依赖 git 内事实 + reference 活体层缺席 skip+警告）——本文件 IC 节为问题链台账，经 .gitignore 外科式再包含（C-1 方案 A）随 git 分发。

## 2026-02-06 漂移扫描（参考快照刷新后）

- OMC：skills 39（audit 记 38；+1 经集合差确认无实质缺口——差异项 omc-doctor/omc-setup 为 omd 自有等价物、configure-notifications=🚫R-7）；**hooks 30+→40**（R-2 结论不变：dsh 宿主仅 agent/pre-step 拦截点，复评触发条件未变——宿主事件面无更新）；agents 19 ✓ 与 audit 一致
- OMCX：skills 29；差异 11 项中 9 项为退役/已决定/等价物（ultrawork/pipeline/ultraqa=R-5 退役；worker=R-5 并入 team 协议；visual-ralph=visual-verdict 覆盖；configure-notifications=R-7；omx-setup/doctor=omd 等价物）
- **真实新候选（2 项，待评估）**：OMX `autoresearch-goal`（goal 驱动变体——与 omd 的 dsh native goal 机制同构，优先评估移植）；OMX `code-review`（独立评审工作流，omd 现有 review skill + code-reviewer 角色，评估合并或移植）
- 本轮 HUD 升级已交付（见 ralplan-hud-clarity.md 附录 A）：preset 三档 + tier 色档 + modeCatalog 路由下发 + 双语 SKILL

## 升级积压（按优先级）

| # | 项 | 来源 | 状态 |
|---|---|---|---|
| U1 | OMX autoresearch-goal 评估移植 | 本轮漂移扫描 | ✅ 关闭（R1 裁决：OMX 0.21 已退役的日落存根——重复入口；omd autoresearch 已是 dsh goal 驱动的严格超集，Contract 即 create_goal+max_goal_rounds 熔断。零移植） |
| U2 | OMX code-review 评估+移植 | 本轮漂移扫描 | ✅ 已实现（R2）。落地=assets/skills/review/SKILL.zh.md + SKILL.md 新增「Merge-readiness 模式」节（双通道 fail-closed 门禁+合成矩阵+报告契约；不持模式状态）。流程=轻量共识（比例裁量：纯 markdown 资产、无代码/契约面）：draft → 独立 critic REVISE（3 MAJOR：来源注与「不持状态」契约矛盾/architect 词表须 lane prompt 提供/缺报告契约 BLOCK 防埋没；+4 minor）→ 按其修法逐条落地 → skills.test 5/5 绿。审计锚：评审裁决全文在本会话记录；上游=reference/oh-my-codex/skills/code-review |
| U3 | HUD Follow-up：state.mjs 加性透传 state/fixLoops（AC10 danger 真实生效）+ tier 并入 detail 下发（真单源）+ focused 档补取数时间 | ralplan-hud-clarity verify O1/O2 | ✅ 已实现（R3，独立 verifier VERIFIED：6 文件、289/289 新鲜绿、五环单源链路实证——state.mjs 透传→buildHudView deriveTier→hud-route detail.tier→client resolveTier 优先；focused 取数行分支隔离实证；比例裁量=verify 报告已定案的小步加性变更，writer+独立 verifier 分离） |
| U4 | graph DAG 运行时二期（audit 唯一 ⚠️；journal 格式已冻结） | audit #45 | ❌ **Rejected / Superseded（2026-12-30，Phase 3 / ADR-0003）** — 不再建设二期（宿主原生 workflow + agent-team 覆盖，见文末附记与 [ADR-0003](../../docs/optimization/decisions/ADR-0003-capability-consolidation-and-bundling.md)）。历史：.omd/plans/u4-graph-runtime-brief.md 曾立项就绪（8 个必答设计问题 + 验收草案 + 非目标）；轮 15 已交付的一期 MVP 保持现状不删。 |
| U5 | 插件激活：发版升级路径（npm publish 0.4.2 + profile 插件升级）+ 宿主重启 | 轮 9 | ✅ 已发版+已升级（仅剩用户重启宿主 + /omd-doctor 验装；回退段见轮 9 附记。原 npm pack→本地 add 路径已被 registry 发版路径取代，同步收口） |
| U6 | 多行 agent 树（依赖 active_agents 元素形状核实） | 附录 A.2 | ✅ 已实现（轮 14：自适应两级树，详见轮 14 附记）。**轮 9 附注：用户偏好=hud.json 聚合变体（聚合 team registry，不动 getStatus MCP 形状）；P2 一次性修订与 c5 一期共享（ralplan-omd-upgrade-hud-observability.md ADR 已落锤：仅 hud.json 私有面扩展，MCP wire 零变化）；轮 4 三案论证保留供其 ralplan 裁决** |

| U7 | audit 45 点全量重基线（基线=v5.7.0/0.21.9 新快照，逐点重评 45 项） | 轮 9 快照刷新 | ✅ 已完成（轮 16，详见轮 16 附记；35✅/0⚠️/0❌/10🚫 + 11 项新能力评估；吸收 S1 勘误三处） |
| U9 | dsh 0.2.0 兼容发版（peer ranges 拓宽含 0.2.0-rc 线 + 集成面复核 + R-2 复评 + 0.4.3 发版） | 轮 10 宿主升级 | ✅ 已发版 0.4.3（轮 11，详见轮 11 附记；仅剩用户重启验装 + /omd-doctor） |
| U8 | c5 HUD 工具调用可观测性一期 MVP（.omd/state/events.jsonl 落盘 route/fallback + hud.json 聚合 team registry/events + HudPanel full preset「队员」「工具调用」两区 + fallback>0 走 AC10 warn 色档） | deep-interview spec c5 节 | ✅ 已实现（轮 12，详见轮 12 附记；二期清单=zstd 会话解析/越界规则引擎/开销占比；OQ 残留=窗口/上限默认值口味与是否当轮 bump 0.4.4，留用户拍板） |

| U10 | 2g-A：委派路由 tiers 默认值 glm-5.3-flash → 'inherit'（行为变更）+ dsh 0.2.0 stable 二次复评 | 轮 11 U9 共识 | ◐ 第一半 ✅ 已落地（轮 17，ec96619，随 0.4.5 发版；用户拍板提前，照 Follow-up ① 备忘实施）；stable 二次复评仍待 dsh 0.2.0 stable 触发 |

| U11 | 静态 inject 卫生项（E1 修正后语义：cordis INACTIVE 非永久自愈 :816/:1336-1338；残留=非 base profile 永久 unavailable；deferred 注册模式设计指针在 ralplan-dsh-021-compat D3） | dsh021 R3 D3 移交 | 📋 backlog（独立变更，不在 0.7.1 发布面） |
**建议推进顺序（轮 14 更新）**：~~U9~~ ✅ → ~~U8~~ ✅（轮 12 已实现）→ ~~U6~~ ✅（轮 14 已实现）→ U4（简报就绪，fresh session ralplan）→ U7（重基线大工程，可同时吸收 OMC 5.7 新增评估与 U10 的 stable 二次复评）。

## 全维度问题链台账（IC）

> 迁移注记：U1-U10 为 legacy 已收口链（共识=各自评审档案，执行=附记，守门=对应测试面），原文保留不重写；其 open 残留以 IC-ID 重新入链（见 IC-18）。
> 列 schema（守门断言同源，改列必同步 tests/docs/dimension-chain.test.js L1b）：
> 发现=diff\|probe\|manual\|injected\|empirical；诊断=pending\|root-caused（root-caused 须在 `#### IC-<ID>` 附记含根因+证据锚）；共识=none-needed\|pending\|approved；执行=pending\|done\|observed-only\|wontfix(理由)；守门=assertion-live(测试名)\|conditional-review(触发条件)\|none-justified；定档=P0\|P1\|P2\|OBS。
> 终态：closed=诊断 root-caused ∧ 共识≠pending ∧ 执行∈{done,wontfix} ∧ 守门∈{assertion-live,conditional-review,none-justified}（wontfix 须共识=approved 且附记含理由）；observed=定档 OBS ∧ 执行=observed-only ∧ 附记含升格条件。
> 注入构成：spec 7 类 + 实证 2 类（IC-20/IC-21）。

| ID | 维度 | 项 | 发现 | 诊断 | 共识 | 执行 | 守门 | 定档 |
|---|---|---|---|---|---|---|---|---|
| IC-01 | D14 | graph runner 错误路径不杀在飞子进程——已修复（catch 收割 inflight childPid） | injected | root-caused | approved | done | assertion-live(tests/lib/graph-runner.test.js) | P2 |
| IC-02 | D14 | parked 优先于 failed 的终态歧义——已修复（park 返回体附 failed 摘要） | injected | root-caused | approved | done | assertion-live(tests/lib/graph-runner.test.js) | P2 |
| IC-03 | D14 | staleGraceMs 不持久化——已修复（owner.json 持久化 + readOwnerJson 白名单透传 + inspect 读回） | injected | root-caused | approved | done | assertion-live(tests/lib/graph-fence.test.js) | P2 |
| IC-04 | D14 | 护栏前缀计入 32768 上限——已修复（instructionsSchema 作者面上限独立） | injected | root-caused | approved | done | assertion-live(tests/lib/graph-schema.test.js) | P2 |
| IC-05 | D14 | schema parse 死导出 vs graph.mjs 手写校验双轨——已修复（wire 长度帽补强 + 头注权威分工声明） | injected | root-caused | approved | done | assertion-live(tests/mcp-server/graph.test.js) | P2 |
| IC-06 | D14 | outputs/ 直写无 symlink 防护——已修复（openNoFollow+assertPrivateRegularFile 同款纪律） | injected | root-caused | approved | done | assertion-live(tests/lib/graph-journal.test.js) | P2 |
| IC-07 | D14 | fence epoch 续号崩溃窗口——已修复（sidecar 先于 payload 写序对调） | injected | root-caused | approved | done | assertion-live(tests/lib/graph-fence.test.js) | P2 |
| IC-08 | D14 | projectAfter 裸 catch 降级——已修复（JournalCorruptionError 透传 20，三调用点包装） | injected | root-caused | approved | done | assertion-live(tests/mcp-server/graph.test.js) | P2 |
| IC-09 | D14 | append/watchdog O(n²)——已修复（maxSeq epoch 键缓存 + watchdog 快照复用） | injected | root-caused | approved | done | assertion-live(tests/lib/graph-e2e.test.js) | P2 |
| IC-10 | D15 | 测试盲区五处——已补齐（双 takeover/unlink ENOENT/watchdog 重排/truncate 回退/status fence 形状） | injected | root-caused | approved | done | assertion-live(tests/lib/graph-fence.test.js) | P2 |
| IC-11 | D15 | flake 二次现形（publish 环境 npm test 红/隔离绿，worktree.test.js 同族）——已去化 | empirical | root-caused | approved | done | conditional-review(下次 publish 链全量绿即终验) | P1 |
| IC-12 | D12 | omd_delegate 落盘锚=宿主进程 cwd（GUI 从 home 启动时污染 ~/.omd）——已修复（args.cwd 工作区优先 + 主目录锚守卫 + 死代码 stateRoot 删除） | empirical | root-caused | approved | done | assertion-live(tests/lib/delegate.test.js) | P1 |
| IC-13 | D16 | README 徽章漂移 519 vs 523——已修复（徽章+正文刷 538，L1f 守门断言覆盖） | diff | root-caused | none-needed | done | assertion-live(tests/docs/dimension-chain.test.js) | P2 |
| IC-14 | D2 | tdd 独立 skill——**已落地**（2811754：技能本体+关键词指引+测试；台账行写于落地前未回写；残留=指引串台与上报指针，2026-12-10 补齐） | injected | root-caused | approved(ralplan-plugin-ecosystem-audit) | done @2811754(skill+关键词+测试) | assertion-live(tests/assets/skills.test.js) | P2 |
| IC-15 | D2 | refit 回顾工作流——**已落地**（2811754：技能+分工表；残留=0.9.0 仪表未接入、缺落地程序/Output/单次 run 教训归属，2026-12-10 overlay 补齐） | injected | root-caused | approved(ralplan-plugin-ecosystem-audit) | done @2811754(skill+分工表) | assertion-live(tests/assets/skills.test.js) | P2 |
| IC-16 | D2 | architecture-survey 移植形态——**评估完成：形态=现有按需技能**（不新增技能、不做默认定时盘点；移植时压缩掉的五段+diagram 提示与地图孤儿，2026-12-10 补齐） | injected | root-caused | approved(2026-12-10 评估轮 D1-A) | done | assertion-live(tests/assets/skills.test.js) | P2 |
| IC-17 | D2 | intent 移植形态——**评估完成：维持 defer**（点燃条件 0/2 未触发；台账缺口措辞已校正为五项真实缺口） | injected | root-caused | approved(2026-12-10 评估轮 D1-A) | done | conditional-review(defer-ledger 计量达 2 或每次 parity 重基线轮复核) | P2 |
| IC-18 | D12 | dsh 0.2.x 复评（U10 残留）——**0.2.1-rc.5 已收口**：真根因=subagents 服务 API 断裂（start→startActivation 无 deprecation），0.7.1 双形态迁移修复（ralplan-dsh-021-compat 三轮共识 APPROVE；实机门绿：omd_delegate 实调成功+58 MCP+hud.json 五键）；残留反向风险=检测假阳性+legacy 死代码+静态 inject 卫生项（D3 ticket），dsh stable 发布时再复评 | empirical | root-caused | approved(ralplan-dsh-021-compat) | done @5e6fa6a(0.7.1 双形态迁移) | conditional-review(dsh 0.2.x stable 发布触发) | P2 |
| IC-19 | D5 | MAGIC KEYWORD 注入实发未观察（已观察：IC-20 误触发实例证明注入链路真实发效） | injected | root-caused | none-needed | done | none-justified | P2 |
| IC-20 | D12 | c2 keyword-hook 对 delegate prompt 正文「ralplan」字样误触发并预写状态——已修复（provisional 不绑定所有权） | empirical | root-caused | approved | done | assertion-live(tests/mcp-server/state.test.js) | P1 |
| IC-21 | D11 | inactive/残留模式状态无自动回收，阻塞新模式启动——已修复（inactive 不绑定所有权，supersede 留痕） | empirical | root-caused | approved | done | assertion-live(tests/mcp-server/state.test.js) | P1 |
| IC-22 | D16 | README 测试计数（files/tests）无恒跑守门覆盖——已修复（L1f：徽章 alt↔URL↔正文三面互断 + files 锚实测 test 文件数） | diff | root-caused | none-needed | done | assertion-live(tests/docs/dimension-chain.test.js) | P2 |
| IC-23 | D13 | casWriteRunState/runstate CAS 以 ISO 毫秒 updatedAt 为唯一 token——同毫秒并发双写碰撞即丢更新（version 同值互覆）——已修复（单调 token helper monotonicIsoNow 三处归一） | manual | root-caused | approved | done | assertion-live(tests/lib/worktree.test.js) | P2 |
| IC-24 | D12 | fallback 双审计面在派发失败车次上不同步（events 立即落盘 vs run-state 校验后落盘，失败车次 events 两行/run-state 无痕迹）（lhe C1） | manual | root-caused | approved(ralplan-p2) | done @1cb8d4b(同点落盘) | assertion-live(tests/lib/delegate.test.js C1 抛错车次双面同步；EL1-1 守门回写(ralplan-u8-2 随步 2)——tests/lib/events.test.js 轮转用例：写面 ≥1MiB 锁内 rename 单档 .1、.1 不进读面/聚合，涉本条 events 落盘面) | P2 |
| IC-25 | D12 | recordFallback 与 c6 镜像写语义分叉（直写三键、version 不 +1、不经 CAS；fallback 写后队长下次 CAS 必多一次冲突重试）（lhe C2） | manual | root-caused | approved(ralplan-p2) | done @0c3b8a5(锁内 version+1+monotonicIsoNow) | assertion-live(tests/lib/routing.test.js C2 版本纪律+反向键存续) | P2 |
| IC-26 | D11 | stateDir 语义分裂：hook/state 面禁绝对路径与 .. 段、routing/events 面显式支持——Config.stateDir 绝对路径组合下预写失效而事件照常落盘（lhe C3） | manual | root-caused | approved(ralplan-p2) | done @0c3b8a5(注册期 omdPaths 预检+per-hit 降噪) | assertion-live(tests/lib/hook.test.js C3 注册期预检) | P2 |
| IC-27 | D16 | lib/events.js:36 注释引 delegate.js:38/:55 行号漂移（现码 modelId 决策在 :58/:67），文档性引注失真（lhe C4） | manual | root-caused | none-needed | done @1cb8d4b(注释符号化) | verified(p2-verify-r1 零行号抽验) | P2 |
| IC-28 | D7 | 上游 mission board 面（mission-board.ts 636 行 + elements + missions/ 子系统）任务板/时间线呈面，omd 无对应承载（lhe N1） | diff | root-caused | approved(ralplan-hud-evo) | done | conditional-review(N1 no-go 已定档；重审触发=跨会话 mission 时间线读面出现真实需求) | P2 |
| IC-29 | D7 | 上游用量/成本/上下文压力可观测面（usage-api + payload-estimate + custom-rate-provider + E3 族 6 元素），omd HUD 无此维度（lhe N2） | diff | root-caused | approved(ralplan-hud-evo) | done | conditional-review(2026-12-11 复审：重开触发①成立——宿主把 useProjection 注入 sidebar.right.pane.tab 标准 props，HUD 面板已承载上下文压力维度（占用率+三类构成，见附记）；成本/时间维度未承载、待立项；复核触发=宿主投影键集变更) | P2 |
| IC-30 | D15 | .omd/hb.log 孤儿（v0.4.1 vitest 输出重定向一次性测试产物，全仓无写入方无读者）——confirmed，F4 范式登记（lhe 疑点①） | empirical | root-caused | approved | done | conditional-review(删除仅限用户显式确认) | P2 |
| IC-31 | D7 | HUD effort 无承载=设计内缺口（上游 effort.ts 数据源 statusline stdin，omd 读面钉死两拉取无通道；补齐=管道工程）（lhe 疑点④） | empirical | root-caused | approved | done | conditional-review(二期 effort 立项时复用评估记录) | P2 |

### 排序表（provisional，S6 终稿；P0/P1/P2 语义对齐轮 17 发版前审查制：P0=阻塞发版/数据损坏/宿主崩溃级；P1=功能缺陷无绕行/契约破坏；P2=质量债/文档漂移/盲区）

| 档 | ID | 项 | 依赖扇出(blocked-by) |
|---|---|---|---|
| P1 | IC-12 | home 锚定观察项 | - |
| P1 | IC-20 | keyword-hook 误触发（已闭环 0.4.8） | - |
| P1 | IC-21 | 残留模式状态无回收（已闭环 0.4.8） | - |
| P1 | IC-11 | flake 二次现形（已去化闭环） | - |
| P2 | IC-01 | graph runner 错误路径 | - |
| P2 | IC-02 | parked/failed 终态歧义 | - |
| P2 | IC-03 | staleGraceMs 不持久化 | - |
| P2 | IC-04 | 护栏前缀计入上限 | - |
| P2 | IC-05 | schema 双轨 | - |
| P2 | IC-06 | outputs/ 无 symlink 防护 | - |
| P2 | IC-07 | fence epoch 崩溃窗口 | - |
| P2 | IC-08 | projectAfter 裸 catch | - |
| P2 | IC-09 | append/watchdog O(n²) | - |
| P2 | IC-10 | 测试盲区五处 | - |
| P2 | IC-13 | README 徽章漂移 | - |
| P2 | IC-14 | tdd 立项（已闭环 2026-12-10） | - |
| P2 | IC-15 | refit 立项（已闭环 2026-12-10） | - |
| P2 | IC-16 | architecture-survey 立项（已闭环 2026-12-10） | - |
| P2 | IC-17 | intent 立项（评估完成，维持 defer） | - |
| P2 | IC-18 | dsh 0.2.0 stable 复评 | - |
| P2 | IC-19 | MAGIC KEYWORD 观察 | - |
| P2 | IC-22 | README 测试计数无守门 | - |
| P2 | IC-23 | 同毫秒 CAS token 碰撞 | - |
| P2 | IC-24 | fallback 双审计面失败车次不同步（lhe C1） | - |
| P2 | IC-25 | recordFallback 与 c6 镜像写语义分叉（lhe C2） | - |
| P2 | IC-26 | stateDir 校验口径分裂（lhe C3，详五段表） | - |
| P2 | IC-27 | lib/events.js 注释行号漂移（lhe C4，文档性引注） | - |
| P2 | IC-28 | 上游 mission board 面观察（D7，OBS 候选详五段表） | - |
| P2 | IC-29 | 上游用量/成本/上下文压力可观测面（usage-api + payload-estimate + custom-rate-provider + E3 族 6 元素）（lhe N2） | - |
| P2 | IC-30 | .omd/hb.log 孤儿（v0.4.1 vitest 输出重定向一次性测试产物，F4 范式登记）（lhe 疑点①） | - |
| P2 | IC-31 | HUD effort 无承载=设计内缺口（上游 effort.ts 数据源 statusline stdin，omd 读面钉死两拉取无通道；补齐=管道工程）（lhe 疑点④） | - |

### 逐维发现登记（S5，2026-10-15 三批执行；每维显式登记，禁止沉默维）

| 维 | 手段 | 结果 |
|---|---|---|
| D1 执行模式 | diff | 零发现（closure 零孤儿；A 组 8✅ 无新漂移） |
| D2 技能资产 | diff | 零发现（42/48/29 全对 audit 权威） |
| D3 角色卡与路由 | diff | 零发现（33 agents / omc 19 一致） |
| D4 状态/记忆/数据面 | manual | 零发现——memory 复核（spec AC7）通过：upstream-forms 两层门绿（含于 45 文件/529 全量）、形态卡在位、notepad Priority 指针在位（L6）、wiki index 挂载在位 |
| D5 Hook 矩阵 | probe | IC-19 闭环（注入实发已观察）；净零新增 |
| D6 Team 运行时 | probe | 零发现（heartbeat/team 测试面全绿） |
| D7 HUD 与通知 | probe | 零发现（hud/client 测试面全绿） |
| D8 CLI 与分发 | diff | 零发现（bin=graph-runner 专用入口，与 audit #39 一致） |
| D9 跨进程/运行时核 | probe | 零发现（graph e2e 七组真实跨进程全绿） |
| D10 插件运行时与 cordis 集成 | probe | IC-20 维持（hook.js L79/L81 预写行为 grep 实证，root-caused 在案） |
| D11 MCP state 契约与多会话锚定 | probe | IC-12/IC-21 维持 |
| D12 委派路由 c1/c3 | probe | IC-18/IC-20 维持 |
| D13 worktree c5/c6/c8 | probe | IC-11 关联维持（worktree.test 同族 flake 在案） |
| D14 graph DAG 运行时 | probe | IC-01~10 维持开放——git 实证 lib/graph 自 f95952a（U4 末提交）零后续提交，无修复 |
| D15 测试与发布门禁 | manual | IC-10/IC-11 维持；prepublishOnly 门禁在位；全量 45/529 绿 |
| D16 文档/计数一致性 | diff | **净新增 IC-22**（README files/tests 三源漂移无守门）；IC-13 维持 |

### 上游观察（OBS：只记录不修；升格条件=①reference 刷新证实上游已修复 ②用户拍板绕修）

（暂无）

### 定档规则（AC8 终版，2026-10-15 成文；量化判据=可判定问句，逐条是/否，不打分）

**P0**（满足任一即入档）：①阻塞发版门禁（prepublishOnly 红且非测试自身缺陷）②用户数据丢失或跨会话/跨仓状态污染（写错锚、覆盖他会话活数据）③宿主启动级崩溃（plugin tree 加载失败、宿主退出、级联 Invalid effect）。
**P1**（满足任一即入档）：①功能缺陷且无绕行路径 ②对外契约破坏（MCP wire 形状、Config 键语义、journal/文件格式兼容）③共识流程被机制性绕过或阻塞（如残留状态所有权挡新模式启动）④同族缺陷两现以上且污染可信度信号（flake 咬发版门禁）。
**P2**：其余一切——质量债、文档/计数漂移、有界性能损耗、测试盲区（存在替代验证路径）、可绕行的功能缺陷。
**OBS**：上游 OMC/OMX 缺陷，只记录不修，不占 P 级（升格条件见上游观察节）。
**档内排序**：blocked-by 依赖链深度降序；同深度按发现时间正序。
**对照先例**：轮 17 发版前审查制（P0=0/P1=0/P2=14 即本判据的首次隐式应用）；本表 IC-11 入 P1 的依据=判据 P1-④。

#### IC-19

S5 批 2 probe 结论（2026-10-15）：「注入实发未观察」已解——IC-20 的误触发实例（session 3cf255c3 被预写 keyword-detected 状态）证明 keyword-hook 注入链路在真实会话中发效，观察完成，本行闭环（closed）。遗留的误触发缺陷本体在 IC-20 另案。

#### IC-22

README 测试计数根因：徽章行（L3）与正文快速上手行（L169）的 files/tests 数字无任何守门断言覆盖——upstream-forms L1b 只守 description 42/55 与 omd-doctor 双语计数，不守 README 测试计数；本轮执行新增 tests/docs/dimension-chain.test.js（45 文件/529 tests）即造成第三处漂移实证（徽章 519 / 正文 44 files·523 tests / 实际 45·529）。修复=刷两行数字 + dimension-chain 增一条 README 计数断言。

#### IC-01

修复（2026-10-15，轮 20）：lib/graph/runner.js 错误路径收割在飞子进程——inflight 表提升函数级（catch 可见）、executeCommandNode 经 entry.childPid 追踪/结算清除、catch 逐个 killProcessTree。回归钉=「运行中途失权 → taskkill 实证」（fake spawn/execFileImpl 注入，双并发编排：B 结算触发失权写账抛错、A 仍在飞被收割）。

#### IC-02

修复：park 优先于 failed 系 OQ2 设计定案保留，返回体附 failed 摘要（projection.failed）消除 status:failed 派生读与 terminal_status:null 的双读矛盾。回归钉=「bad 终态失败 + gate 未决 → park 且 failed 含 bad」。探针实证：gate 若带入边会被 blocked 而非 waiting（拓扑教训记录在测试注释）。

#### IC-03

修复：stale_grace_ms 写入 owner.json（writeOwnerJson），readOwnerJson 白名单透传，inspect 优先读回持久化值、缺席回落实例默认。观测/接管口径与原 run 保护意图一致。回归钉=「60s 持久化宽限下默认 30s 观测实例不误判 stalled」+ 旧形状回落对照。e2e ①⑤ 首跑改显式短宽限（语义对齐；观测侧短宽限不再生效正是修复语义）。

#### IC-04

修复：schema.js 新增 instructionsSchema（作者面 32768 + 前缀长 + 2），护栏前缀不计入作者上限。回归钉=32768 封印通过 / 32769 拒绝。

#### IC-05

修复：上游 schema 类型（graphNodeResultSchema 等）与 MCP wire 校验形状本就不同（outcome/attempt_id vs node_id/attempt）——定案=wire 校验为权威并补长度帽（node_id ≤128 / output_ref ≤2048 / output_summary ≤8192），graph.mjs 头注声明分工，上游类型留 port 保真测试覆盖。回归钉=长度帽拒绝测试。

#### IC-06

修复：writeOutput 复用 openNoFollow + assertPrivateRegularFile（与 journal 主路径同款纪律）。回归钉=outputs 目标为 symlink → JournalCorruptionError（环境不支持建 symlink 时按 ⑤ 先例跳过断言）。

#### IC-07

修复：fence 写序对调（先 sidecar epoch 后 lock payload）——崩溃窗口侧从「takeover 重发同号」变为无害跳号空洞。既有 epoch 单调钉（release 续号不回退/落败者 FENCED_OUT）保持绿。

#### IC-08

修复：projectAfter 的 JournalCorruptionError 单独透传（调用点包装 projectAfterOrReject → reject(20)），其余降级不变。回归钉=「追加截断半行后 projectAfter 抛 JournalCorruptionError」。

#### IC-09

修复：journal maxSeq 进程内缓存（键=fence epoch，失权/换主自动失效；append 成功推进缓存；无 fence 不缓存）+ watchdog 快照每轮一份（原每 waiting 每轮全读）。回归=全套件含真实跨进程 e2e 绿。

#### IC-10

五盲区全补：①双 takeover 恰一胜出（fence 单测近似竞态）②unlink ENOENT 容忍（unlinkImpl 测试缝，忠实模拟文件先消失再抛）③watchdog retryable:true 重排新 agent_pending ④truncateSuffixViaFreshFd 导出直钉 size 守卫 ⑤graph_status fence 字段补 epoch=null 断言。

#### IC-11

根因（2026-10-15 AC8+去化轮定案）：vitest 非 browser 默认 testTimeout=**5000ms**（node_modules/vitest/dist/chunks/coverage.DfSpMS-b.js:3921 实证），worktree.test.js 每条测试串行 4-8 次 git 子进程（mkdtemp fixture→init→config→commit→worktree add×2→rev-parse/diff/rm），Windows spawn+AV 扫描下单次 git 可达数百 ms——全量并行（graph e2e 七条真实跨进程测试同期占 22s）与 publish 环境（npm prepublish 链）负载下，单测墙钟顶破 5s → 偶发红；隔离负载低 → 恒绿。**同族反证**：graph-e2e 作者已为全部重测试显式加 20-45s 第三参超时，worktree.test.js 被漏。修法（heartbeat 先例同款：去人工天花板、零断言削弱）=9 条重测试显式 20s 第三参（tests/lib/worktree.test.js）。两次历史现形（轮 17 补记 publish 被拦 + S4a 全量并行红）均被此机制解释。验证：套件 16/16 绿 ×2、全量 45/529 绿 ×1（本轮）；**终验已过**：0.4.8 publish 的 prepublishOnly 门禁在 publish 环境全量绿（75a4766 链，exit 0）——conditional-review 触发条件满足，本条终局闭环。

#### IC-23

S6 审查 worktree.test.js 顺带发现（manual）：lib/worktree.js casWriteRunState:72-76 与 lib/runstate.js:118 的 CAS 均以 updatedAt（toISOString 毫秒串）为唯一比对 token——同毫秒内 A 写后 B 读 cur.updatedAt 判 CAS 通过、写回同串 updatedAt，第三写者 C 对 B 的 expectUpdatedAt 校验恒真 → 并发同毫秒双写静默丢更新（version 双方同值 +1 互覆，无告警）。触发面：team run 两阶段拆除与镜像 CAS 写在真实并发下的同毫秒窗口（低概率但非零，且静默）。修法方向（须共识）：token 加单调保证（max(now, cur+1ms) 或 version 参与比对）——涉 CAS 语义行为面，单独立项。

**2026-10-15 闭环**：单调 token helper `monotonicIsoNow(prev)`（lib/worktree.js）三处归一——casWriteRunState 咽喉（runstate 镜像写经它）+ runstate.js 覆盖写路径 + state.mjs 常规写路径（supersede 内联逻辑归并同 helper）。专属断言两条：state.mjs 面（同毫秒双写旧 token 必 conflict）+ worktree 面（casWriteRunState 同毫秒单调递增 + helper 单测面）。37/37 绿。

**2026-10-15 实证更新**：IC-23 在 0.4.8 轮被 ABA 守门测试当场活捉——supersede 重打 _meta.updatedAt 与 leaf 预写落在同一毫秒，「重打」为 no-op、旧 token 照样过 CAS（首次验证即红）。state.mjs supersede 路径已按单调 token 修（now <= prev 时取 prev+1ms，mcp-server/tools/state.mjs），ABA 测试随之绿。**此实证把 IC-23 从「理论低概率」升格为「实测必现」**——lib/worktree.js 与 lib/runstate.js 两处同族修法照搬单调 token 即可，建议随下次涉 CAS 轮次顺带收口。

#### IC-12

根因（2026-10-15 定案）：lib/delegate.js 的事件/fallback 落盘锚是 **process.cwd()**（宿主进程工作目录）——四处调用点（原 L126 死代码 stateRoot + L156/158/191 三处真实写）。GUI 从用户主目录启动时锚即 ~/.omd，轮 15 流浪锚（C:\\Users\\36084\\.omd 被并发会话写 5 条 delegate 事件）由此而来。修复：①omd_delegate 参数面加可选 cwd（工作区绝对路径优先）；②守卫=锚恰为主目录本身才跳过落盘+告警（收窄后形态——初版「主目录之下」误伤 %TEMP% 夹具，被既有 c3 fallback 测试当场抓回）；③死代码 stateRoot() 删除。断言三条：cwd 透传/主目录锚跳过+告警/cwd 缺席回落行为不变。20/20 绿。

#### IC-13

README 徽章漂移根因：提交 27dea74 把测试计数同步进 docs/feature-parity-audit.md 但漏刷 README.md:3 徽章行（实测徽章 519 vs 正文 L169 与 audit 523）。同类先例=轮 7 附记（徽章滞后系轮 14 漏刷，轮 15 补）。修复=刷徽章行 + 将徽章计数纳入恒跑断言面。

#### IC-14

根因（2026-12-10 定案）：台账行写于 8ffb212（2026-10-15，立项注入时），而 tdd 的「独立 skill」本体已于 2811754（2026-10-29）落地——assets/skills/tdd/ 双语 + lib/keywords.js tdd 键 + skills/hook/protocol/commands 四个测试面（基线静态计数 66 用例；2026-12-10 评估轮起这四个测试文件又新增断言）。行是落地前的口径，此后从未回写（`git log -S"tdd 独立 skill 立项评估"` 只命中 8ffb212）。批准记录：.omd/plans/ralplan-plugin-ecosystem-audit.md:44、:68（port·P1，验收=skill+关键词+keywords 测试）。残留两处，已随本次补齐：①lib/hook.js 行内指引第二句对 review/tdd 共用，且点名了 omd 并不存在的 receiving-code-review / requesting-code-review（上游技能，全仓零命中）→ 按目标分流，tests/lib/hook.test.js 钉面；②tdd「没有接缝可用时」的上报对象未点名 architecture-survey / refit → 双语补齐，tests/assets/skills.test.js 钉面。

#### IC-15

根因（2026-12-10 定案）：与 IC-14 同源——refit 技能与分工表已于 2811754 落地（批准记录 ralplan-plugin-ecosystem-audit.md:67，验收=skill+分工表），台账行未回写。但移植（10-29）早于 0.9.0 仪表面落地（b63eb2f，11-27）：refit 的证据清单没接 omd_interventions / omd_context_audit / omd_defend_report，并缺上游的「提案与落地」四步、Output 节与单次 run 教训的归属。处置：在现有双语文件内 overlay 补齐（tests/assets/skills.test.js 钉面）；不移植依赖宿主调度面的 headless refit 与非规范键 disable-model-invocation。

#### IC-16

根因（2026-12-10 定案）：parity #1 的「⚠️部分」是移植前评级残留——专门形态已于 2811754 落地（上游 architecture-survey 自 v5.7.0 至 v5.8.10 逐字节未动，缺口全部来自移植时的压缩）：交接与当场拷问、被否→决策记录（ADR）、决策记录冲突、非目标、完成定义五段缺席，且 assets/skills/map 把「仓库越来越难改」路由到 analyze，本技能在地图上是孤儿。处置：形态取「现有按需技能」——补五段 + diagram 提示 + 改地图；不新增技能；不做默认定时盘点（宿主 0.2.2 带 dsh-tool-schedule，但系统规则限定定时任务仅在用户明确要求时创建）。连带修正 assets/skills/autoresearch 的「dsh 无原生 cron 原语」失实句。

#### IC-17

根因（2026-12-10 定案）：parity #3 的 defer 事实基础未变——上游 intent 自 v5.7.0 逐字节未动，defer-ledger 计量 0/2（无「非工程师受众批量提问需求」实例登记）；但缺口表述过强：「编号批量提问」语法已在 launch Phase 1 前沿轮（assets/skills/launch/SKILL.md:62），harbor 四记录词表已移植，交接端点（→launch 使命简报）两端都在。真实缺口五项：非工程师角色契约（人独占签字）、五段完成门禁与 `待确认` 约定、intent.md 状态机与四记录轮次/修订重审、阻塞与非阻塞分级、map 行。处置：维持 defer（approved：2026-12-10 评估轮 D1-A），defer-ledger 措辞已校正；点燃后占用下一个扩展技能槽移植（宿主适配可行：ask_user_question 的 questions 数组天然承载一轮编号批量问）。
#### IC-20（ephemeral 证据内联）

c2 keyword-hook 误触发实证（2026-10-14 本访谈会话）：主会话经 omd_delegate 派发 analyst 评分，prompt 正文含「复用 ralplan 评审面」字样（引文语境）→ keyword-hook 确定性扫描在子代理会话（3cf255c3-f403-4a7e-a8b5-8cedf9d9fcae）预写 ralplan 状态（实测载荷：current_phase=keyword-detected、keyword_route={target:ralplan, trigger:ralplan, intent:explicit, source:keyword-hook}）。leaf 会话按守卫正确拒绝激活（其回报「触发词仅出现在派发 prompt 引文内，leaf 会话关键词路由失效」），但残留状态致主会话 state_write({mode:ralplan}) 抛错「state is owned by session '3cf255c3…' and cannot be modified by session 'session-84201beb…'」。绕行修复已实证=state_clear 以该 sessionId 名义。根因：hook 侧确定性检测（零 LLM）无法区分 delegate prompt 正文中的引文提及；预写发生在模型守卫之前。注：state_clear 后该 session 目录为空壳，本段即当时输出的持久化（原锚点 ephemeral）。

#### IC-21（ephemeral 证据内联）

残留模式状态实证（2026-10-14 本访谈会话）：主会话激活 ralplan 时 state_write 抛错「state is owned by session 'session-3249cea4-3f42-4c30-9f58-5c67340230cf'」——该文件实测载荷：{active:false, handed_off_to:"ralph", plan:".omd/plans/ralplan-memory-omc-omx-forms.md", at:"2026-10-14T12:04:56.658Z"}，即 memory 先例已交接 ralph 的终态会话。同类先例：.omd/state/sessions/session-b09747c5-50fb-470a-ac8f-a1f1f3209ef5/ralplan-state.archived-20260924.json（归档命名绕开）。根因：模式状态无 TTL/回收机制，inactive+已交接状态仍持所有权。绕行修复已实证=state_clear。本段即当时输出的持久化（原锚点 ephemeral）。

#### IC-24

lhe S2 走读 C1（2026-10-29，root-caused）：events 的 route/fallback 落盘在 resolveDispatch 后立即执行（lib/delegate.js:154-166），run-state 的 recordFallback 排在 model 校验（:167-190，可抛）与 provider 注册检查（:191-192，可抛）之后（:193-201）。校验抛错车次：events.jsonl 有 route+fallback 两行、run-state.json 无 fallback 痕迹——events.js:37 注释自认「事件=路由判定，含后续失败车次」，run-state 侧无对等语义声明，两审计面对同一判定可给出分歧观测。证据锚=lhe-engine-r1.md §3 C1。定级 P2（审计观测分歧，非功能缺陷无绕行）。处置建议：落盘次序重构须共识单独立项。

#### IC-25

lhe S2 走读 C2（2026-10-29，root-caused）：recordFallback 直写 fallback/lastFallback/updatedAt 三键、version 原样保留不 +1、不经 expectUpdatedAt（lib/routing.js:109-113）；同文件 writeRunStateMirror 契约=version 每写 +1（写入方强制）+ CAS（lib/runstate.js:11/:76/:80）。后果=fallback 写后队长下一次镜像 CAS 必多一次冲突重试（重试机制兜底，非数据损坏）；同一权威文件两套写语义并存。证据锚=lhe-engine-r1.md §3 C2。与 IC-23 同族（同文件写语义），建议随下次涉 CAS 轮次顺带收口。

#### IC-26

lhe S2 走读 C3（2026-10-29，root-caused）：hook 预写与 MCP state 面经 omdPaths，stateDir 禁绝对路径与 .. 段（paths.mjs:7-11/:22；调用点 lib/hook.js:124/:129 与 state.mjs:13/:23）；routing/events 面显式支持绝对 stateDir（lib/routing.js:106-107、lib/events.js:26-29）。Config.stateDir 配绝对路径组合下：关键词预写 catch 直通失效（lib/hook.js:231-234）、state 工具报错，路由事件/审计照常落盘——同仓两套路径校验口径。证据锚=lhe-engine-r1.md §3 C3。主锚归 D11（.omd 锚定语义一致性）；涉 D12 面（events/routing 直拼侧）。

#### IC-27

lhe S2 走读 C4（2026-10-29，root-caused，文档性）：lib/events.js:36 注释引「decision.modelId，lib/delegate.js:38/:55」——现码 modelId 决策字段实际在 lib/delegate.js:58/:67（:38 为 JSDoc 起始、:55 为 provider 校验 throw）；同文件 :6 引 runstate.js:64-69 经核仍准确（withFileLock 实码 lib/runstate.js:65-70）。F7 双态口径：注释行号仅线索，现状以实码为准。证据锚=lhe-engine-r1.md §3 C4。文档性一行修正；本审查不改源码（Non-goals），故执行 pending 至下次触碰时刷新。

#### IC-28

lhe S3 delta N1（2026-10-29）：上游 mission board 面（src/hud/mission-board.ts 636 行 + elements/mission-board.ts re-export + 顶层 missions/ 子系统）为任务板/时间线/多 mission-worker 状态呈面，omd 无对应承载——omd PRD 面是 ralph story 台账语义，非任务板时间线形态。对照列查重空集：形态卡 §顶层子系统地图（仅列名 missions/，未评估）＋ parity §上游新增能力评估 11 项全集（无 mission）＋ upgrade-tracking §2026-02-06 漂移扫描（无此项）。证据锚=lhe-delta-r1.md §3 N1（证据=mission-board.ts:1-12 状态机 import 面）。评估立项归各自 ralplan。hud-evo 裁决（2026-10-29，ralplan-hud-evo 三轮共识 Critic APPROVE）：no-go——goal+team 双面已等价承载 mission/worker 语义（dsh SDK goal 工具面 objective/phase/roundsStarted/blockedReason 为机制锚点；omd team registry/mailbox/heartbeat/PRD story board），第三板面=重复状态源+低频 YAGNI；重开语义=跨会话 mission 时间线读面出现真实需求时。

#### IC-29

lhe S3 delta N2（2026-10-29）：上游用量/成本/上下文压力可观测面（usage-api.ts + payload-estimate.ts + custom-rate-provider.ts + elements E3 族 6 元素 limits/call-counts/token-usage/enterprise-cost/context/context-warning），omd HUD 五要素（hud.js:25）与 hud.json 富面均无此维度；dsh 亦无 statusline stdin 缝。对照列查重空集：parity G #36/#37/#38（均非用量面）＋ 11 项评估全集（无用量/成本项）＋ 形态卡 §omd 映射表（HUD 行仅 effort/statusline）。证据锚=lhe-delta-r1.md §3 N2。评估立项归各自 ralplan。hud-evo 裁决（2026-10-29，ralplan-hud-evo 三轮共识 Critic APPROVE）：defer——宿主内部 TokenUsage/contextWindow 实存（dsh-api-session-controller typert.host.js:2409 TokenUsage；dsh-acp/lib/index.js:628-633 contextWindow+totalTokens）但无插件 API 投影，自建估算管道失真违数据源先行；重开条件双缝化=①宿主向插件投影 TokenUsage/contextWindow ②usage_update 事件向 client 插件暴露（dsh-acp/lib/index.js:625-636 已向客户端投影 used/size）——绑定宿主 CHANGELOG 信号；呈面落点先例=hud.json detail 私有面。

2026-12-11 复审（H-A/H-B，维护者决策「照 dsh-context 的排版与设计改」）：**重开触发①成立**——宿主槽位契约（@deepseek-ai/dsh-cordis-client-runner）把 `useProjection` 列入 `sidebar.right.pane.tab` 的 standardProps（session 作用域），@deepseek-ai/dsh-token-meter 的会话投影 `contextPressure` / `contextBreakdown` / `tokenUsage` 由此对插件可读（dsh-context 即经此取数；第一方 ContextMeter 亦同源）。已承载：HUD 面板「上下文」区=窗口占用率 + 系统提示/工具定义/消息三类构成，算法与配色逐条照第一方（contextOccupancy / formatTokens / --dsw-alias-chart-*），无投影时退回 omd 静态字符面；计数改统计瓦片、tier 分布改构成条、每个数字带「?」口径提示。**未承载**：成本与时间维度（`tokenUsage` 投影已可读，待立项）。守门维持 conditional-review（探针改为：宿主投影键集变更时复核）。

2026-12-12 **hud-cockpit 立项与 P0 完成**（维护者：「p0 还是太空乏了」→ 要求根源了解 dsh-context 后规划；已批准计划 `.omd/plans/hud-cockpit.md`：D1=A 内容优先 P0→P1→P3→P2→P4，D2=允许改服务端并重启一次，D3=只显示 token 不估算成本，D4=中英双语）。根因五证据见计划 §0（omd 自有事件只有 route/fallback；interventions/recent 未渲染；宿主 23 个会话投影只用了 2 个；插件可自注册投影；dsh-context 讲的是带时间与下钻的会话故事）。**P0 证实（Go）**：`scripts/verify-projection-e2e.mjs` 在一次性 profile 上 ALL PASS——第三方插件经 `ctx.sessionProjections.register` 注册的带 wire 投影出现在官方读面 `session/projections`，并折叠了真实会话事件；事件信封 `{type, seq, time, data}`，有 turn/step 刻度。数据契约附录：`.omd/plans/hud-cockpit-data.md`（计划与附录按仓内约定不入库，仅此台账跟踪）。过程教训：①往一次性 profile 加插件必须用 insert 补丁（按 id 覆盖对未知 id 静默跳过，首轮探针因此根本没加载）；②查「残留进程」时按命令行文本匹配会匹配到查询命令自己——其父进程是在跑的在线实例，**绝不能杀**，杀之前必须核对 PPID 与创建时间。

2026-12-12 **hud-cockpit P1 完成并送审**（提交 153b5af）：面板读 7 个宿主投影出四张卡（目标与任务 / 需要你 / 谁在干活 / 代价），`scripts/hud-audit.mjs` 成为镜子的尺子（无头 Chromium 量溢出/省略号/裁切/对比度/同级重复卡/意外折行，三档宽度 × 亮暗 75 页）。独立评审 REQUEST CHANGES → 已修：HIGH 活跃 + focused 下「谁在干活」卡重复入列（尺子第一版不量重复卡，而镜像页面当时已照出来——尺子已补该项，并先用旧页面证明它抓得住）；LOW 代价卡空态出空壳、tip 样式重复声明、技能卡条目粘连、AC-4 缺 480 档、探针脚本清理路径未全部走重解析点复查。新增全量语法门 `tests/lib/syntax-gate.test.js`（lib/bin/scripts 逐文件 `node --check` + client.js 尾部哨兵）。**计划变更**：1.3 的 `detail.teammates`（队员角色与起止时间）后移到 P3——它要改服务端，与 P3 的重启合并成一次。过程教训：⑦**读工具对大文件静默截断**（返回行数 < totalLines）——整读整写会丢尾；今天把 900 行的 client.js 写缺了尾并被热推到在线 GUI，已从 HEAD 恢复。规矩：大文件只用定点编辑；读结果行数小于 totalLines 时绝不整写；变异脚本的截断量要按字符数不是字节数（多字节中文下按字节截断可能是空操作，假绿）；⑧`job_kill` 只给作业进程发信号，不保证后代进程已死——停服务按 PID 树杀并以端口为准轮询到连接被拒（旧预览服务器的 node 子进程多活了半天，已按 PID 清掉）；⑨重启后 Playwright MCP 与视觉路由可能不在——量测不依赖会话工具，固化成仓内脚本。

2026-12-14 **hud-cockpit P3 完成，独立评审 APPROVE**（提交 4fa4239 / a784085 / c6a5aa4 / b028723）：omd 经 `ctx.sessionProjections` 自注册会话投影 `omdActivity`（`lib/projection/`，D7）——纯折叠把宿主会话事件折成逐轮计数与旗标；面板出「活动」卡（逐轮堆叠柱 + 旗标 + 点柱看该轮摘要，摘要问答读 `turnOutline`）、「已加载技能」卡；`detail.teammates`（代理名单）接进「谁在干活」卡的 full 预设（focused 只计数——尊重 0.9.0 的 U8/AC11）。真宿主 e2e：omd 自己注册的投影在官方读面可见（ALL PASS 8/8）。尺子 `scripts/hud-audit.mjs` 增两项：声明两列的 KPI 行必须真是两列（代价卡的「两列修复」此前实际是四行一列——flex-basis 按内容盒算，溢出类检查量不出，放大目检才发现；已改网格并用受控变异证明检查能红）、语法门覆盖 tests/。评审两轮：第一轮 HIGH = 入口没等注册落定就记 ok，注册表异步拒绝会变成未处理拒绝，而宿主 fail-loud 对未处理拒绝是退出进程——已改为 `await settle(上限)` 并留拒绝处理器；LOW = 字符串按条数有界但按字节无界（截到 120）、view 按四个数组引用记忆化、队员名单逐字段收口、技能卡按最近使用排序、守恒测试补委派、callId 截断。**过程教训**：⑩ vitest 对解析失败的测试文件只是静默少跑——一个多敲的右括号让 hud-route 的 10 条测试整文件消失，期间变异检查出现假绿；测试文件已纳入语法门，且每次跑测试先核对条数；⑪「声明 N 列」要在真实布局里量列数，不能只量溢出；⑫ 注册类契约写了「发布前必须 await」就要真的 await，可选缝的失败不许拖垮宿主。**待办**：P3 是服务端改动，**需维护者重启 dsh** 后面板才出时间线（`refresh` 后看「活动」卡）；镜像截图在 `.omd/tmp/hud-preview/`。

2026-12-14 **hud-cockpit P2 进行中**（已提交 e230b76、596399d）：P2.1/2.2/2.4 交互层——作用域样式表（`HUD_CSS`，焦点环/悬停/骨架屏；禁 `transition:all`、尊重减少动效、只用宿主 token）；口径气泡改为面板自绘（元素不再带 `title`，文案挂 `data-tip`，根节点事件委托，气泡画在滚动容器之外并夹在面板宽度内——画在里面会被裁切甚至撑出横向滚动）；加载态骨架屏。P2.6 预设重排——按六个问题排卡，focused = 首卡 → 需要你 → 目标与任务 → 主模式 → 上下文 → 时间线 → 计数 → 记忆 → 脚注；代价/谁在干活/技能卡/其他模式/工具调用/推理档位/数据面归 full。**与更早决定的取舍**：计划原文写 focused 只留四样，但「空闲面板要有计数与上下文」（2026-12-11）与「focused = 状态 + 记忆」（0.9.0）是既有用户决定，不回退；归 full 的是 P1 期间堆进 focused 的下钻类卡。镜子已内联 `HUD_CSS`。**剩余**：P2.3 展开/折叠、P2.5 中英双语（方案已定：渲染树出口做本地化——180 条中文里 72 条是拼接片段，整句查字典 + 动态句式用规则 + 用户内容放过；需要「英文环境全部场景文本叶子零中文」的强测试，先把 `scripts/hud-preview.mjs` 改成可 import 的渲染入口）、P4 收口。**P3 仍未生效**：维护者尚未重启 dsh（在线实例仍是 12-14 09:33 启动的）。

2026-12-17 **宿主升级到 dsh 0.3.0-rc.3（自 0.2.2-rc.5）；dsh-context 升到 0.96.0**。事实：①omd 的 `engines.dsh`/8 条 peer range 仍是 `>=0.2.2-rc.1 <0.3.0-0`，新宿主按 `incompatible-version` 拒载；②升级重写了 web profile 的 package.json 与锁文件，omd 的依赖与 bundle 条目被摘掉（node_modules 里指向 D:\omd 的 junction 仍在）——**omd 当前不在 profile 里，会话里没有 omd 工具与 HUD**；③按 `dsh-upgrade-plugin` 流程跑了预飞行 `node scripts/preflight-host.mjs --version 0.3.0-rc.3 --dir %APPDATA%\npm --skip-install`：oracle 66 条里功能判据 60 条全绿（真 dsh-subagent 形状、真 createUserMessage 的 v4 两道门、落盘恢复），仅剩版本线钉子及其级联；临时放开钉子后 oracle 全绿 → **服务端与客户端接缝零产品代码改动即可兼容**（`sidebar.right.pane.tab` 槽位、`sidebarRightTabs`、locale 运行时、`dsh-llm.createUserMessage` 均在位）；④`--e2e` 真实轮次 14 红全部是门自身的环境债：三个脚本照抄源 profile 搭一次性 profile（源里已无 omd → 前提失效、omd 相关检查全线落空），且默认路由换成 minimax-cn 而凭据取不到（MISSING_CREDENTIAL）——**0.3.0 上的真实轮次证明尚缺**。升级指南 0.2.2-rc.5→0.3.0-rc.3 共 9 个版本目录；与 omd 接缝相关的条目（工具注册表、parent 对象、React 19、useTheme 标准属性、组件工厂包、patch 层包加载）经 oracle 与类型核对未见破坏。**P2 状态**：三个提交（e230b76 / 596399d / 7ceee81）已落，但 12-14 派出的 P2 独立评审中途失败、无结论——P2 仍是「已提交、未签字」。dsh-context 0.96.0 新增：跨会话上下文洞察页（7 天用量/热力图/会话卡）、Fleet 标签（代理族实时卡）、右侧栏 Context 面板。**维护者决策（2026-12-17，全部取推荐项）**：兼容范围取并集；修真实轮次门再跑；由我装回 profile；P2 重新送审；focused 保持现状；P4 按计划内范围。**执行结果**：门已修（`scripts/lib/throwaway-profile.mjs`：一次性 profile 自带 node_modules + `ensureOmdInTestProfile` + 默认路由按 patch 取有凭据的模型 + 清理闸；`verify-projection-e2e` 同步）——途中拦下一个会写进源 profile 的坑（往源 `@scope` 的 junction 里建链接）；预飞行真实轮次三脚本在 0.3.0-rc.3 上 **ALL PASS**，放行门 **ALL PASS**（10 个官方投影键在位），`npm test` 61/573，尺子 162/162；范围放宽为 `>=0.2.2-rc.1 <0.3.0-0 || >=0.3.0-rc.3 <0.4.0-0`，`docs/host-compat.md` §1.2 逐条记录升级指南对照。**教训**：⑬ 升级宿主会重写 profile 清单——link 装的本地插件可能连依赖带 bundle 条目一起消失，先查 `list_bundles`/profile package.json 再判断是不是被拒载；⑭ 验证门的「前提」也会失效：门照抄环境（源 profile、默认路由、写死的模型名）时，环境一变门就给出一片假红或假绿（`UNKNOWN_MODEL` 的回显曾让「有模型输出」恒绿）——前提要写成「缺了就自己补、补不了就明说」。**装回 profile（2026-12-17 12:18）**：按 dsh-doc 的纪律走 `plugin_manager install_bundle`（target=包目录；不手改 profile 的 package.json、不在 profile 目录跑 pnpm），结果 `application: applied`——宿主判定已生效、**无需重启**；插件行 `include:oh-my-dsh` enabled/active，profile 里 `link:D:/omd` 依赖与 bundle 条目由 install_bundle 自己登记；`omd_hud_render` 在线可用。外部裸取 `hud.json` 为 401 是宿主对插件路由的一贯鉴权（0.2.2 上的放行门日志同样 401），页面内同源带凭据请求不受影响。**未验证**：面板在真实浏览器里的行为级表现（React 19、自绘气泡、展开按钮、英文排版）——需维护者刷新页面目检。**待办**：P2 + 0.3.0 纳入的独立评审（已重新派出）；P4。

2026-12-17 **P2 + 0.3.0 纳入 的独立评审回来了：P2 = REQUEST CHANGES，纳入 = COMMENT；P4 在评审期间完成并提交（eaace1a：编队泳道 / 设置卡 / 三并发压测场景 / 文档，尺子 198/198）。** 评审的新手段：把宿主自带的 React 19.3.1 与 omd 真包一起放进无头 Chromium——这是唯一能回答「真 React 下成不成立」的办法。**CRITICAL（已修）**：英文环境面板整块空白——`localize` 手拼元素只复制 `type/props`，丢了 `$$typeof`，真 React 抛 Minified error #31；假 React 的元素形状恰好与输出同形，所以 61 个测试文件和镜子全都没看见。修法：带 `$$typeof` 的节点走 `React.cloneElement`（保 key/ref，只在文案变化时克隆）；新增真元素形状的假 React 单测（62）。**MEDIUM（已修）**：规则改写用户内容（「第 3 轮之后重构登录模块」→「Turn 3: 之后…」、「评分 10 分」→「10m」）——目标句 / 待办 / 提问 / 提示回显 / 轮次摘要标 `data-raw` 原样放过（63）；嵌在句中的时长漏译（「Fetched 5 分钟」）——补片段规则与分钟阈值规则，词典每条都断言可译且非空（64）；纳入侧 `clearStaleProfile` 会穿过整体 junction 删掉源 node_modules 里的链接——残留清理收进库 `sweepStaleNodeModules`（整体 junction 只删链接），`cleanupThrowaway` 对「testDir 本身是链接」拒绝、对悬空 junction 用 isLink 判、拒绝时打 WARNING；devDeps 仍钉 0.2.2-rc.5（link 安装时 omd 的宿主包按真实路径解析到仓内副本，与 0.3.0 宿主混用）——升到 0.3.0-rc.3 + cordis 4.2.1 + schemastery 3.20.1 重装后：npm test 585、预飞行真实轮次三脚本（注入与取消 ALL PASS；派发脚本第一次子代理回的不是约定串、单独重跑 ALL PASS——模型随机性，两次派发路径都成功）。**LOW（已修）**：`?lang=` 让面板目录文案跟宿主 UI 语言（MCP 卡不动，65）；会话切换复位展开态与选中轮（66）；T9 缓存有界、超长串不进缓存；焦点环改主文字色半透明。**未修 / 待决**：chat 预设下 `omd_*` 会 UNKNOWN_TOOL 而注入仍在宣传（记入 host-compat §8，待维护者决策）；真浏览器里的英文面板仍未经人眼目检。**教训**：⑮ 假 React 的元素形状要跟真 React 对齐（`$$typeof` / children 在 props 里）——沙箱与镜子只能证伪不能证实，真宿主渲染至少要有一次人工或 Chromium 级验证；⑯ 验证门的「前提」失效时先修门再下结论（2026-12-17 上午的 14 条红全是门的债）；⑰ 升级宿主后 devDeps 要同步——否则 link 安装的插件在真宿主里跑的是旧 peer 副本，证据有混杂。

2026-12-17 **最终复审：A（修复复核）APPROVE——P2 签字；B（P4）APPROVE；hud-cockpit 整体宣布完成。** 评审用宿主 React 19.3.1 + omd 真包 + 无头 Chromium 重验：英文路径在 full 与 320 宽 focused 下正常渲染、无报错、key 保留；中文路径同一引用零克隆。它还纠正了我一个归因：派发脚本第一次的「子代理没回 DELEGATE-OK」**不是模型随机性**——两次子代理都一字不差回了，是父模型用 run_code 包着调 omd_delegate，门从页面里抽 ""text": "DELEGATE-OK"" 的 JSON 形状依赖父模型怎么打印；已改为以子会话存档最后一条助手文本为准（改后重跑：INFO 明示「不可抽取（run_code 包着调）」→ 子会话存档 PASS）。**复审的跟进项已做**（提交见下）：①清理边界组合反例——残留 test profile 是指向源的 junction 时，残留清理穿透 + package.json 写进源 profile → `assertDistinctProfiles` 对链接型 testDir 直接 FatalError（不清理），`sweepStaleNodeModules` 同样拒绝，文件型 symlink 改用 unlink；②派发门改以子会话存档为准；③英文残留三处——「已用 N% — 口径」「子代理 · label」补规则；干预消息里的错误样本与收尾原因透传后不再过片段循环（规则带 raw 标记）；故事名与技能名标 raw。**留给维护者的决定**：(a) 0.3.0 chat 预设只留网页工具——omd_* 在 chat 会话会 UNKNOWN_TOOL 而注入仍在宣传（host-compat §8）；(b) 编队泳道在 focused 里逐个列队员与 0.9.0「队员明细不在 focused 出场」相抵，且 full 里与「谁在干活」重复——建议 focused 只留轨道加计数、full 合并（产品取舍）；(c) 已完成（completed）的 team 仍出泳道卡且显示「进行中」、不认识的 current_phase 显示「待开始」——建议 completed 不活跃或全标已交接、未知阶段显示「—」；(d) 测试 54 的判据与压测判据偏松。**最终数字**：npm test 61 files / 586 tests；尺子 198/198；client.js 1552 行（R3 上限 1600）。

#### IC-30
lhe S1/S4 疑点①终局（2026-10-29，root-caused）：.omd/hb.log=confirmed 孤儿——全仓 grep `hb\.log` 零命中（lib/、mcp-server/、tests/、docs/、README.md 均无写入方与读者；可复现命令=lhe-evidence-r1.md §2①）；内容实证=v0.4.1 时代 `npm notice`+vitest run tests/lib/heartbeat.test.js 的完整 vitest 输出（shell `>` 重定向一次性测试产物；vitest.config.js 无任何 hb.log 配置，现行测试产物卫生）；README 户口树记 events.jsonl/trace/ 无 hb.log 行。处置=F4 范式登记（孤儿=无守门无读者；**删除须用户显式确认，任何自动化流程不得动它**）；外部口径（12factor 日志治理外置 + logrotate removal 属系统工具职责）同向背书（lhe-external-r1.md §2①）。本行执行=登记处置完成；按终态定义构成 closed——「closed」指登记闭环，非 hb.log 文件删除完成。

#### IC-31

lhe S1/S3/S4 疑点④终局（2026-10-29，root-caused）：effort 登记属实——上游 elements/effort.ts:14-30 实存（renderEffort 五档；数据源=statusline stdin effort.level，U3 字面「receives JSON session data on stdin」），omd HUD 全链（hud.js/hud-route.js/client.js/hud.mjs）grep effort 零命中；定性=设计内缺口：omd HUD 读面被设计约束钉死 state_get_status+notepad_stats 两拉取（hud.js:10-11/:192-200），无 statusline stdin 推送通道，补齐=数据管道工程（宿主注入或档位表镜像）非加 element。评估记录已落三处（lhe-evidence-r1.md §2④ / lhe-delta-r1.md §4 / lhe-external-r1.md §2④）。登记位回写（parity G#36/#10「❌未做待核」→「❌未做·设计内缺口」）按计划 Follow-ups 归编排方，非本行执行范围。hud-evo 复核注记（2026-10-29，ralplan-hud-evo 三轮共识）：defer 维持；seam 口径修正——「宿主无缝」过强，宿主内 effort 态实存（REASONING_CONFIG_ID="reasoning_effort" @dsh-acp/lib/index.js:306，session/set_config_option 可实时改；lib/thinking-effort-loaded.json 落盘），缝候选位置=session/config 投影层；重开双缝=①宿主向插件投影（session/config 投影层）②usage_update 事件向 client 插件暴露——绑定宿主 CHANGELOG 探针；历史落点维持 hud.json detail 私有面（hud_render 二键 O4 契约不动）。

#### IC-18（dsh 0.2.1-rc.5 复评收口，2026-11-02）

真根因=subagents 服务 API 形状断裂（0.2.0→0.2.1 无 deprecation 删除服务级 start，改 startActivation）。判别证据=能力矩阵 delegate=failure 且 detail 逐字=delegate.js:115 抛错串（服务可见、断在形状检查；若不可见应走 index.js:190 unavailable 另一串）；直证=rc.5 SubagentRuntime 服务面无 start（types/index.d.ts:105-317）、npm 元数据四旧线均有 start(name,request)。修复=0.7.1 双形态 feature-detect 迁移（5e6fa6a，ralplan-dsh-021-compat 三轮评审 R3 APPROVE；R2 的 inject 时序模型被 Architect 活证据证伪并否决——流程资产=tarball 实机门前置拦住了错误方案）。实机门绿：omd_delegate 实调成功（startActivation 路径+logLine+events.jsonl 恰一 route 行）、58 MCP/hud.json/skills 在线、双线 vitest 各 53 文件/652 测试绿（切线须显式补 dsh-sandbox 传递 peer）。残留反向风险（stable 复评项）：①双形态检测假阳性（未来宿主再改 startActivation 签名则静默掉 failure，三态呈面不沉默）②legacy start 路径随旧线淘汰成死代码 ③静态 inject 卫生项移交 U11。证据台账=.omd/plans/dsh-021-compat-evidence.md；评审档案=.omd/state/ralplan-reviews/dsh021-{planner,architect,critic}-r{1,2,3}.md；上游 issue 草稿=.omd/plans/upstream-issue-dsh-021-subagents-api.md（待用户发出）。

## 持续跟进机制

1. 参考快照刷新后跑漂移扫描：skills/hooks/agents 计数 + 集合差（命令见本轮 pwsh 脚本模式）
2. audit 口径不变：版本号新提交也纳入（不只看版本号）
3. 每 🚫 决定记录的复评触发条件照旧生效（R-1~R-8）
4. 变更一律走 ralplan/team 流程，禁止无共识直接移植
## 轮 2 附记（测试基建）

- heartbeat.test.js「扫描抛错静默降级」计时 flake 去化：定长 sleep(50) 改为 2s 上限轮询等待（断言强度不变：仍要求 ≥2 次重试 + warns 静默）。根因=全量并发下 interval tick 饥饿，与 U2 改动无关（隔离跑恒绿）。比例裁量：测试基建修复，非功能移植。修复后全量 34 文件 288/288 绿（两次验证）。
## 轮 4 附记（U6 依赖核实 + U4 立项准备）

- **U6 依赖核实（证据）**：`active_agents` 在 mode state 中仅当领队模型显式 state_write 时才存在（lib/team.js 零写入点，grep 实证）；权威每队员数据在 `.omd/team/<runId>/registry.json`——元素含 workerId/role/tier/phase/status/stale/spawnedAt/lastHeartbeatAt/note，恰为 agent 树所需（角色/时长=lastHeartbeatAt-spawnedAt/状态/描述）。**设计约束冲突**：HUD 读 registry = 第三数据源，违反 ralplan-hud-clarity P2（零新数据源，该 P2 是共识原则）。⇒ U6 不是呈现层快改，须独立 ralplan 立项论证：方案候选 a) getStatus 聚合 team registry（扩 state 读面，P2 修订需用户/共识批准）b) 新 MCP 工具 team_roster（warker 聚合只读面）c) 放弃 registry，维持 active_agents 手写契约并把「队员计数=0」的语义在文档讲清。立项时三选一过 Architect/Critic。
- **U4 立项锚点**：契约入口=assets/skills/graph/SKILL.md（journal 格式已冻结为恢复输入契约，audit #45）；执行语义=模型驱动今天照 journal 写，二期=确定性运行时。立项 ralplan 输入：journal 格式约定（graph skill 内）、DAG 校验面（环/孤立节点）、恢复语义（崩溃后从 journal 重放）、与 team 模式的宿主关系。建议 fresh session 启动（本会话上下文已耗尽）。
- **U5 维持等用户确认**：激活动作（npm pack → dsh plugin add → 宿主重启）会中断本会话宿主，不能由 goal 轮自治执行。
## 轮 5 附记（U6 过渡澄清）

- hud SKILL 双语新增「agents 计数语义」注：计数=领队显式写入的 active_agents（team 运行时不自动写，0 属正常）；队员明细权威面=team_registry MCP + registry.json；U6 数据面方案留其立项 ralplan。不预empt共识，纯文档澄清（可理解性延续）。skills.test+hud.test 17/17 绿。
## 轮 7 附记（文档失实修复，D-2 同类）

- README 徽章 270→289 passed、快速上手 30 files/251 tests→34 files/289 tests（本轮 U2/U3 + 去化后实测）。audit 文档内 251/270 为带日期历史存档，保留不动。
## 轮 8 附记（落盘 + 新鲜复验）

- U2/U3/轮4-7 全部在制改动以 4 个原子提交落 master：4bd3d90（U2 review）→ cbb143b（U3 HUD 链路+呈现）→ aa201e6（heartbeat flake 去化）→ c57efef（README 徽章）。提交前新鲜全量复验 34 files/289/289 绿（非引用旧日志）。
- 宿主工具注记：本会话 dsh git_* 系列工具故障（shell.run is not a function），git 操作全程走 pwsh；如后续会话复现，按此绕行。
- 剩余积压不变：U4（简报就绪，fresh session ralplan 启动）、U5（待用户确认）、U6（阶段 3，独立 ralplan 立项）。
## 轮 9 附记（2026-10-12 发版 + 快照刷新，deep-interview→ralplan 共识链执行）

- **U5 收口**：0.4.2 已发布 npm（prepublishOnly=npm test 门禁生效；publish exit 0 + registry 确认行为主证据；npm view CDN 传播延迟为辅证挂起）→ web profile 插件升级 0.4.2（profile node_modules package.json version 断言实证）→ master 推送完成（de381c3..45014ad，含 bump 提交 45014ad；SSH 主链直连成功）。**仅剩用户手动作业：重启宿主 → /omd-doctor 验装 → HUD 冒烟。回退段：dsh plugin --profile web add @sakura12/oh-my-deepseekharness@0.4.1（重装 0.4.1）；若升级后宿主级崩溃且回退恢复 → npm deprecate 0.4.2；个别缺陷不 deprecate 走下一版本修复。**
- **快照刷新**：reference/oh-my-claudecode ff-only → v5.7.0（8262f9f，5435 提交补齐）；reference/oh-my-codex ff-only → 0.21.9（02ef37e，3978 提交）。两仓均 grafted 浅克隆，fetch+ff-only 干净通过。
- **audit 基线过期声明**：docs/feature-parity-audit.md 45 点基线对照 OMC 5.4.0/OMX 0.21.5 起整体过期；重基线=U7。
- **网络通道实证**：github 直连 443 超时；Clash 混合端口 127.0.0.1:7897 全链可用（git fetch、npm publish）；SSH 22 由 Clash 接管实证（git push SSH 主链成功）。
- **token 注记**：~/.npmrc 旧 token 对包无发布权限（E404），已替换为会话提供的新 token 后 publish 成功；**建议用户轮换该 token**（曾出现对话明文）。
- **档案**：spec=.omd/specs/deep-interview-omd-upgrade-hud-observability.md（8 轮，21% borderline PASSED）；共识计划=.omd/plans/ralplan-omd-upgrade-hud-observability.md（v2.1，Critic APPROVE R2）；评审=.omd/state/ralplan-reviews/（architect/critic r1-r2 共 4 份）。
## 轮 10 附记（2026-10-12 dsh 0.2.0-rc.2 宿主升级兼容侦察）

- **宿主升级实证**：dsh 0.1.x → 0.2.0-rc.2；omd 0.4.2 在新宿主运行层全绿——插件注册 ✓、HUD 中文卡渲染 ✓（hud.json 实测）、MCP 挂载 ✓（state_* 冒烟）、npm test 289/289 ✓。U5 至此全收口（用户已完成重启验机）。
- **唯一不兼容=声明层**：8 个 @deepseek-ai/dsh-* 全部 0.2.0-rc.2，落在 omd peer range（上限 <0.2.0）之外；安装期 pnpm peer warning。修复=U9（range 加性拓宽含 0.2.0-rc 线）。
- **R-2 复评触发条件点燃**：audit R-2「dsh 宿主仅 agent/pre-step 拦截点」的复评条件=宿主事件面更新——0.2.0 大版本升级即触发；U9 工作清单第 3 项承接。
- **复核项**：升级前会话 omd_delegate 派发 glm-5.3-flash ×3 异常终止（stopReason=error）——0.2.0 上是否已修/行为变化，列入 U9 集成面复核清单。
- **0.4.2 registry 辅证闭环**：npm view versions 已含 0.4.2（CDN 延迟消退），AC-3 双证据齐。
- **档案**：U9 立项简报=.omd/plans/dsh-02-compat-brief.md。

## 轮 11 附记（2026-10-12 U9 执行完成，ralplan deliberate 共识链）

- **共识链**：Planner R1 → Architect R1（SOUND-WITH-CHANGES，S-1～S-4）→ Critic R1（ITERATE，1 MAJOR+5 MINOR）→ Planner R2 → Architect R2（SOUND-WITH-CHANGES，F1～F3 一行级）→ **Critic R2 APPROVE（0 MAJOR/0 MINOR）**。档案：.omd/state/ralplan-reviews/u9-{planner,architect,critic}-r{1,2}.md；计划：.omd/plans/ralplan-u9-dsh-02-compat.md。
- **发版 0.4.3**：提交 2b4bb23（Step1 peer 拓宽+单测+doctor 锚点）→ d2008ce（Step2-4 doctor 2g-C+R-2 复评+README）→ 56afe7a（bump+发布说明）；tag v0.4.3；push SSH 主链远端 hash 核对一致；npm publish exit 0（prepublishOnly 门禁过）；本地 tarball SHA1 与发布 shasum 逐字节一致（9fe80e43…）；web profile 升级 0.4.3（profile node_modules 版本断言 ✓）；**pnpm peers check 中 omd 出现 0 次**（剩余 warning 全是 profile 其他插件固有噪音）。npm view 元数据 CDN 延迟照旧挂起辅证（tarball URL 已 HTTP 200）。
- **AC-1 双面试证**：npm 12.0.1 对照组（0.4.2 旧 range）ERESOLVE 硬失败 / 实验组 exit=0 零告警；pnpm 12.4.1（plugin-manager 真实面）exit=0 零 unmet peer。
- **S-2 双线图**：0.2.0-rc.2 线 vitest 35/301 绿（需 --legacy-peer-deps + 补 dsh-sandbox@0.2.0-rc.2——0.2.0 线 dsh-tools 新增传递 peer）；committed 线恢复后 301/301 复绿。
- **2g 根因定案**：宿主 child-route allowlist 拒绝 glm-5.3-flash（sakura provider 仅 k3/MiniMax-M3），omd_delegate ×2 stopReason=error 复现；绕过=subagent 继承/显式 sakura/k3（均实证走通）；默认值行为变更移 U10（0.5.0 候选）。
- **R-2 复评维持**（docs/feature-parity-audit.md L118）：0.1.7-rc.1 vs 0.2.0-rc.2 拦截面逐包对比零新增；R-3/R-4/R-7 不点燃。
- **2e 观察项**：keyword hook 注册面实证 ✓（宿主 waterfall agent/pre-step 在 0.2.0 仍派发）；MAGIC KEYWORD 注入实发未观察（本会话用户措辞正确不命中锚定形态=守卫按设计直通），留待自然触发复核。
- **剩余手动作业（交接用户）**：重启宿主 → /omd-doctor 验装（AC-7）→ HUD 冒烟。回退段：dsh plugin --profile web add @sakura12/oh-my-deepseekharness@0.4.2；宿主级崩溃且回退恢复 → npm deprecate 0.4.3。

## 轮 12 附记（2026-10-13 U8 执行完成，ralplan short 共识链 + ralph goal 降级驱动）

- **共识链档案**：.omd/state/ralplan-reviews/u8-{planner,architect,critic}-r{1,2,3}.md 共 9 份——Critic R3 APPROVE / Architect R3 SOUND，计划=.omd/plans/ralplan-u8-hud-tool-observability.md v2.1（需求权威=deep-interview spec c5 节，P2 修订边界=仅 hud.json 私有面、MCP wire 零变化）。
- **执行方式**：ralph goal 降级驱动（ralph 原生工具不可用，走 create_goal 续跑 + PRD 逐 story 证据契约），分 4 轮 executor 逐 story 落地。
- **原子提交**：6553513（S1：lib/events.js 事件总线 + delegate.js opts 注入缝挂钩 + 测试）→ 9b66ef4（S3：client.js full preset 两区 + bundle 测试）→ 9805af4（S2：hud-route.js workers/toolCalls 聚合 + 白名单 + 测试）→ 本提交④（文档同步：hud SKILL 双语 P2 修订记录 + 新数据面说明、README、本附记）。
- **测试计数**：35 files/301 → 36 files/316 全绿（+1 文件=tests/lib/events.test.js；S1 末实测 308，S2/S3 向既有测试文件追加 AC-6/7/10 与 ⑮-⑱ 断言后文档轮新鲜实测 316，两次复跑一致）；F-6 卫生闸=npm test 复跑前后仓库 .omd/state/events.jsonl ABSENT→ABSENT。
- **流程异常记录**：S3 出现双 executor 实例重复派发——后台 subagent 不进 job_list/teammate 清单导致主会话误判失踪而重派，两实例产出一致无冲突（一方补测试提交 9b66ef4，另一方独立复验全绿并留旁证）。**教训：后台派发后以文件证据为准，不以 job_list 为准。**
- **OQ 残留（留用户拍板）**：① events.jsonl 尾部窗口 64 KiB / workers 上限 50 的默认值口味（可调参数，改值不改架构）；② 是否当轮 bump 0.4.4 发版（升级面板可见性须经发版+宿主重启，U5/U9 同款链路）。
- **P2 边界终审**：MCP wire 面（hud_render/hud_summary/state_get_status 形状）与 mcp-server/tools/hud.mjs、lib/hud.js 全程零 diff（AC-9 git 级证据见 S2 PRD evidence）；workers/toolCalls 仅落 /oh-my-dsh/hud.json loopback 私有面。

## 轮 13 附记（2026-10-13 U8 发版 0.4.4 + 默认值拍板）

- **OQ 拍板**：窗口/上限默认值维持 64 KiB / 50 名（用户选定，零改动进版）；bump 0.4.4 批准。
- **发版链**：npm test 门禁 36/316 绿 → bump 提交 8105762（发布说明随提交体）→ push SSH 主链 56afe7a..8105762（5 提交：U8 四个 + bump）→ npm publish exit 0（prepublishOnly 门禁过；shasum 446cfbd3…；npm view 第 3 次重试（~90s）传播到位 0.4.4）→ web profile 升级 0.4.4（profile node_modules 版本断言 ✓；pnpm peers check 中 omd 零出现待本条复核——见下行实证）。
- **pnpm peers check**：omd 出现 0 次（Select-String 零命中实证，与轮 11 同口径）。
- **剩余手动作业（交接用户）**：重启宿主 → /omd-doctor 验装 → HUD 冒烟（full preset 应见「队员」「工具调用」两区；做一次 omd_delegate 派发后「工具调用」区有计数）。回退段：dsh plugin --profile web add @sakura12/oh-my-deepseekharness@0.4.3；宿主级崩溃且回退恢复 → npm deprecate 0.4.4。
- **剩余积压（轮 14 更新）**：U4 → U7（可吸收 U10）。

## 轮 14 附记（2026-10-13 U6 执行完成，ralplan short 共识链 + ralph goal 降级驱动）

- **共识链档案**：.omd/state/ralplan-reviews/u6-{planner,architect,critic}-r1.md 三份——Critic R1 APPROVE（0 CRITICAL/0 MAJOR，4 MINOR 执行期吸收）、Architect R1 SOUND-WITH-CHANGES（零 MAJOR，3 MINOR）；计划=.omd/plans/ralplan-u6-agent-tree.md。
- **拍板记录**：自适应组头（≥2 distinct runId 才渲染组头行、单 run 保持 U8 平铺原状）= Architect R1 Synthesis 综合路径，用户指示「继续」采纳推荐项。
- **评审吸收项（一句表）**：F-1（8 行预算措辞修正：恰 8 行由 hud.test.js:95 锁定，:55/:98 为上限断言——文档级，本附记如实记录）／F-2（⑮ 零改写变体=自适应组头，拍板采纳，⑮-⑱ 零改写仍绿实证）／F-3=M1（组头计数口径=组内已渲染队员行数，截断腰斩 run 由截断提示行兜底联读消歧）／M2（AC-7 消失断言改锚实际旧措辞 SKILL.zh.md:54「workerId/role/status/心跳时长」平铺描述，本轮 S2 文档按新形态重写该句）／M3（OQ 已决项 runId 短式不再列为开放问题）／M4（版本交叉免疫句补入 SKILL 双语：旧 client 忽略新键、新 client+旧 server 缺键跳过不炸、runId 缺席兜底「-」）。
- **原子提交**：6da9511（S1：lib/client.js 队员区自适应 run 分组两级树 + row() indent 可选参 + client-bundle 测试 ⑲）→ 本提交②（S2 文档同步：hud SKILL 双语队员区说明 + 版本交叉免疫句；本附记因 .omd/ gitignored 不入提交）。
- **测试计数实测**：36 files/317 tests 全绿（S1 后基线 316 + 新增 ⑲ 断言 1，本轮 S2 文档轮新鲜复跑实测 317 一致）；F-6 纪律延续（npm test 复跑前后仓库 .omd/state/events.jsonl 零新增）。
- **P2/契约零破坏实证（S1 AC-3）**：lib/hud.js、mcp-server/tools/hud.mjs、lib/hud-route.js、lib/events.js 四文件 git 零 diff；改动面仅 client 呈现层 + 文档。


## 轮 15 附记（2026-10-13 U6+U4 完成）

- **U6 收口（轮 14 见上）** + **U4 收口（本轮）**：graph DAG 确定性运行时一期 MVP 落地。
- **U4 共识链**：deliberate 全程——Planner r1→r3（v2.1 final）、Architect r1→r2（2 MAJOR：journal append 绑 fence / gate 授权面；F-9~F-13 微修）、Critic r1→r2（ITERATE 3 MAJOR→APPROVE）。档案 .omd/state/ralplan-reviews/u4-*（9 份）。关键裁决：**扁平 journal 格式一期坚守，决定 driver=模型可手写性**（包络 fingerprint 模型无法手写，SKILL「今天模型写的 journal 就是明天的恢复输入」承诺不破产）；包络升级触发条件=runtime 成为唯一写入方（ADR §8）。
- **U4 交付**（6 提交）：3de69b7（descriptor 层，上游 D1-D25 全 25 组向量对照零漂移）→ bad078b（journal 层；**复审抓出 win32 O_APPEND 句柄 ftruncate EPERM 死代码**→第二 fd+size 守卫回退）→ b9b6fd0（scheduler 投影）→ 93600f4（owner fence+runner 核心；Windows 四项实证：kill(pid,0) 语义/taskkill 树杀/close 事件 exitCode=1/pwsh 启动余量）→ c397397（e2e 七组全真实跨进程：kill 恢复 seq 续号零重跑/篡改 21/截断 20/双写者 fence-19/stale 接管/timeout 整树收割/并发峰值≤2）→ f95952a（MCP 六工具面 49→55 + bin 入口 + 词汇表登记 agent_pending/fence_acquired + Q7 护栏双入口同 hash）。
- **S6 收口**：43 文件/519 tests 全量绿（36/317 → +7 文件/+202 测试）；F-6 纪律 hash 不变；multirepo C3 **测试卫生封闭化**——resolveRunStateDir 加性 ceiling 选项（用户级 ~/.omd 合法祖先锚不泄漏进夹具判定）。
- **⚠️ 环境事件**：C:\Users\36084\.omd 流浪锚两度出现——**肇事者是另一并发 dsh 会话（D:\xiaoguai\p0-prototype）**，其 omd_delegate 派发事件（planner/analyst/explore 共 5 条）错锚写到用户主目录。首次误判为本会话所留已合并回正仓；二次确认外来后**不再删除**（他会话活数据），改为测试封闭化根治。omd 潜在缺陷观察项：子代理/MCP 状态写面可能锚到 home。
- **README 计数**：316→519（徽章行滞后系 U6 轮 14 漏刷，本轮补）。
- **推进顺序**：~~U4~~ ✅ ~~U6~~ ✅ → U7（重基线大工程，吸收 U10 复评）。

## 轮 16 附记（2026-10-13 U7 完成——45 点全量重基线）

- **U7 收口**：docs/feature-parity-audit.md 重基线（对照 OMC v5.7.0 8262f9f / OMX 0.21.9 02ef37e，tag 双锚实证）。**45 点终态：35✅ / 0⚠️ / 0❌ / 10🚫**（唯一迁移 #45 graph ⚠️→✅，U4 轮 15 落地）；R-1～R-8 全部维持零点燃。
- **S1 勘误（三处失实纠正）**：OMC skills 48（轮 9 记 39=v5.4.0 旧数，口径错位）；hooks 30 条注册（轮 9「40」五口径无出处，作废）；omd assets/skills 42（audit 记 44，47b5050 删 2 未同步）。commands 21 首次补录。
- **上游新增能力评估 11 项**（评估全集 56=45+11）：4⚠️（architecture-survey/intent/refit/tdd）+ 7❌（diagram/minimal-prose-discipline/map/pr/session-flow/HUD effort/GLOSSARY）；0✅ 不凑数。refit 与 remember/self-improve、tdd 形态差异的归并分析已落 audit。
- **收口**：npm test 43/519 全绿；原子提交 c94b587（audit 恰 1 文件，历史存档逐字节保留；S3 纯验证无独立提交——.omd/ gitignored 无可提交面）；upgrade-tracking U7 行 ✅（本行即实物）。
- **U10 残留**：stable 二次复评待 dsh 0.2.0 stable 发布后随其落地（#16/#17 证据行届时更新）；tiers 默认值变更维持 0.5.0 候选。
- **推进顺序终态**：~~U9~~ ~~U8~~ ~~U4~~ ~~U6~~ ~~U7~~ 全部 ✅。**积压清零**——剩余仅 U10（0.5.0 候选，须 dsh 0.2.0 stable 触发）与各 ⚠️/❌ 新能力项（audit 重基线段已列，按需单独立项）。

## 轮 17 附记（2026-10-13 U10 第一半 + 发版前审查 + 0.4.5 发版）

- **U10 第一半落地**：tiers 三档默认值 glm-5.3-flash → inherit（用户拍板提前，照 U9 Follow-up ① 备忘实施）；提交 ec96619（! 标行为变更）；protocol.test.js 豁免语义=改 fixture 输入、断言逐字不动；全仓 glm-5.3-flash 残留 31 处逐一判定（迁移文档/显式 fixture/运行时示例，零处锚定生产默认）。**stable 二次复评仍待 dsh 0.2.0 stable 触发**。
- **发版前全量审查**（8105762..HEAD，12 提交，code-reviewer 独立）：**P0=0 / P1=0 / P2=14**，APPROVE COMMENT 级。档案=.omd/state/ralplan-reviews/u4-u6-u7-prerelease-review.md。正面观察：三段式 assertOwnership+失权截断=教科书级 OCC；fail-closed 全线一致；e2e 七组真实跨进程扎实。
- **顺手收 4 项**（55d0fda）：P2-8（graph_validate 补 status）/P2-9（graph_run 信任声明）/P2-12（stale_grace_ms min(1)）+ audit U10 句刷新 + graph SKILL 双语补 output? 与 sealed 例外句。
- **0.4.5 发版链**：门禁 43/519 → bump 8c65722（发布说明随提交体）→ push SSH 主链 8105762..8c65722（18 提交）→ npm publish exit 0（prepublishOnly 过）→ CDN 传播 ~2.5min（8 次重试）→ web profile 升级 0.4.5（版本断言 ✓）→ pnpm peers check omd 零出现。
- **P2 follow-up 台账（10 项，audit 后续轮次消化）**：①runner 错误路径不杀在飞子进程 ②parked 优先于 failed 的终态歧义 ③staleGraceMs 不持久化 ④护栏前缀计入 32768 上限 ⑤schema parse 死导出 vs graph.mjs 手写校验双轨 ⑥outputs/ 直写无 symlink 防护 ⑦fence epoch 续号崩溃窗口（写序对调即闭合）⑧projectAfter 裸 catch 降级 20 ⑨append/watchdog O(n²) ⑩测试盲区五处。
- **新能力立项记录（用户拍板四项，均待各自 ralplan）**：tdd 独立 skill（形态缺口最小，优先）；refit 回顾工作流（须先析与 remember/self-improve 分工）；architecture-survey + intent（移植形态评估）。
- **用户手动作业**：重启宿主 → /omd-doctor 验装 → HUD 冒烟（full preset 队员两级树 + graph_* 六工具）。回退段：dsh plugin --profile web add @sakura12/oh-my-deepseekharness@0.4.4；宿主级崩溃且回退恢复 → npm deprecate 0.4.5。
- **推进顺序终态**：积压 U1-U10 全部关闭或收口。持续跟进=快照刷新后漂移扫描（下轮基线已刷 v5.7.0/0.21.9）+ R-1~R-8 复评条件照旧。

## 轮 17 补记（0.4.6 marketplace metadata 发版）

- 用户问「插件市场简介更新了吗」→ 核实：README 市场页已随 0.4.5 生效，但 **description 仍是老句、keywords 字段缺失**（市场搜索面为零）。→ 0.4.6 patch：description 刷新（44 skills/55 MCP tools/graph DAG runtime/team pipeline & HUD）+ keywords 12 项（deepseek-harness/dsh-plugin/multi-agent/orchestration/claude-code/oh-my-claudecode/graph-dag/mcp/hud/autopilot/ralph）。提交 871d781，push+publish exit 0；registry 侧 description/keywords 实测生效。
- ⚠️ **flake 二次现形**：首次 publish 被 prepublishOnly 拦下（npm test 在 publish 环境红，隔离复跑全绿）——与 S4a 报告的 worktree.test.js 全量并行偶发红同族，累计两现。建议后续单独立项：定位抖动用例并去化（heartbeat 同款疗法）。
- profile 是否升 0.4.6：元数据变更对插件运行零影响（代码与 0.4.5 逐字节同），**不必升级**；下个功能版一起走。

## 轮 18 附记（2026-10-15 全维度问题链机制落地，deep-interview→共识计划→执行）

- **共识链**：spec=.omd/specs/deep-interview-full-dimension-issue-chain.md（7 轮访谈，模糊度 53%→18% PASSED；含勘误节 E-1——约束 5「git 分发」在访谈时点失实，C-1 方案 A 落地后成立）；计划=.omd/plans/ralplan-full-dimension-issue-chain.md（R2 修订版；Architect R1 SOUND-WITH-CHANGES→R2 SOUND + Critic R1 ITERATE→R2 APPROVE，15 条评审意见 100% 吸收；档案 .omd/state/ralplan-reviews/fd-{architect,critic}-r{1,2}.md）；用户拍板 C-1=方案 A 外科式 .gitignore 再包含。
- **交付**（提交 8ffb212，5 文件 +1096 行）：docs/dimension-framework.md（16 维八字段权威+45 点映射+114 键映射表）；scripts/audit-dimension-closure.mjs（闭包取数：根域自闭合白名单 15 项+reference 漂移哨兵+零孤儿）；tests/docs/dimension-chain.test.js（两层门 L1a-L1e 恒跑+L2 缺席 skip）；本文件 IC 节（22 条问题链+排序表+逐维发现登记 16/16）首次入 git。
- **S5 发现**：三批子代理因宿主子代理路由异常（glm-5.3-flash stopReason=error，轮 11 同族）全部失败，改主会话直采。净新增 IC-22（README files/tests 计数无守门，三源漂移 519/523/529）；IC-19 闭环（IC-20 误触发实例反证注入链路真实，本账首条 closed 终态）；D1-D4/D6-D9 零发现；D14 的 IC-01~10 经 git 实证维持开放（lib/graph 自 f95952a 零后续提交）。
- **验证**：守门 6/6 绿+负例四连红（非法枚举/伪 closed/排序漏 ID/wontfix 缺 approved）；全量 45 文件/529 tests 绿；fresh-clone 真模拟（临时 clone→npm install→两守门）8 passed+2 skipped+WARNING 可见——台账随 git 分发实证；独立 verifier VERIFIED（抽样五段/负例复演/断言强度/全量回归五项全过）。
- **剩余积压**：P1 档 IC-11（flake 去化）/IC-12（home 锚定）/IC-20（keyword 误触发）/IC-21（残留状态回收）待各自共识立项；P2 档按排序表台账消化；执行期顺手修订 m1/m2/NTH-R2-1 已按修正口径执行（porcelain -uall/check-ignore 负向行断言），计划文本不回改。

## 轮 19 附记（2026-10-15 0.4.8 发版——IC-11 去化 + IC-20/21 生命周期修复）

- **IC-11 去化**（68f2818）：根因=vitest 非 browser 默认 testTimeout 5000ms × worktree.test.js git 子进程链在并行/publish 负载下顶破；修=9 条重测试显式 20s（graph-e2e 同款先例）；负例四连验证。
- **IC-20/IC-21 修复**（75a4766）：共识链=ralplan-mode-state-lifecycle.md（Architect R1 SOUND-WITH-CHANGES + Critic R1 ITERATE 全吸收，15 条对照表）；state.mjs write 所有权谓词收窄——仅存活态（active===true 且非 provisional 合取签名）绑定所有权；inactive/keyword-hook 未确认预写被取代（supersede：active:false + supersededBy/At + 重打 _meta.updatedAt 单调 token）。hook.js 补 provisional 语义注释。测试 +6 → 15/15。
- **IC-23 实证升格**：ABA 守门测试当场活捉同毫秒 token 碰撞（supersede 重打为 no-op）——「理论低概率」→「实测必现」；state.mjs 侧单调 token 已修；lib/worktree.js 与 lib/runstate.js 同族修法照搬即可（随下次涉 CAS 轮次收口）。
- **0.4.8 发版链**：门禁 45/529（68f2818 时点）→ bump+修复提交 75a4766 → npm publish exit 0（shasum ffad75a8；**prepublishOnly 全量绿=IC-11 conditional-review 终验通过**）→ web profile 升 0.4.8（第 3 次重试，CDN 传播后到位；profile node_modules 版本断言 ✓）。
- **测试面**：45 文件/535 tests 全绿（529+6 条所有权生命周期测试）。
- **用户手动作业**：重启宿主 → /omd-doctor 验装 → 冒烟（复现一次 keyword 误触发场景验证不再阻塞：leaf 残留 provisional 后主会话可直接激活同 mode）。回退段：dsh plugin --profile web add @sakura12/oh-my-deepseekharness@0.4.7；宿主级崩溃且回退恢复 → npm deprecate 0.4.8。
- **剩余积压**：P1 档仅剩 IC-12（home 锚定，涉宿主边界待析）；P2 档 IC-01~10/13/14~19/22/23 按排序表台账消化（IC-23 已升格实测必现，建议随下次涉 CAS 轮次优先）。

## 轮 20 附记（2026-10-15 剩余积压清零 + 0.4.9 发版）

- **清零批次**：IC-23 单调 token 三处归一（e74e63a，monotonicIsoNow helper：casWriteRunState 咽喉+runstate 覆盖写+state.mjs 常规/supersede 归并，专属断言两条）；IC-13/IC-22 README 计数根治（7e47e01，数字刷 538 + dimension-chain L1f 徽章三面互断+files 锚实数）；IC-12 home 锚定（79e21c0，根因=delegate.js 四处 process.cwd() 落盘锚——GUI 从 home 启动污染 ~/.omd；修=args.cwd 工作区优先+主目录锚守卫+死代码 stateRoot 删除；守卫谓词初版误伤 %TEMP% 夹具被既有测试抓回后收窄为「锚恰为主目录本身」）；IC-01~10 graph 十项清零（4026199，轮 17 P2 台账全落地：收割/park 摘要/grace 持久化/前缀上限/wire 帽/outputs safe-fs/epoch 写序/corruption 透传/maxSeq 缓存/五盲区）。
- **自体捕获两则**：P2-3 落地使 e2e ①⑤ 变红——观测侧短宽限失效正是修复语义（首跑显式短宽限对齐）；P2-2 测试暴露「带 in-边的 entry 不会首轮 waiting」拓扑事实。
- **IC-11 终局闭环**：0.4.8 publish prepublishOnly 全量绿=conditional-review 终验通过。
- **0.4.9 发版链**：门禁 45/552 绿 → 2091403（bump+README 552）→ push 1eef5a5..2091403 → npm publish exit 0（shasum 13eaae9d）→ web profile 升 0.4.9（第 3 次重试 CDN 传播到位；版本断言 ✓）。
- **测试面**：45 文件/552 tests 全绿（新增：生命周期 6+CAS 2+IC-12 3+graph 九钉+盲区五补+L1f 等）。
- **台账终态**：P1 清零（IC-11/12/20/21）；P2 清零（IC-01~10/13/22/23）；仅剩 gated 项 IC-14~17（新能力立项，待用户拍板）+ IC-18（dsh 0.2.0 stable 上游触发）。
- **用户手动作业**：重启宿主 → /omd-doctor 验装（应见 0.4.9）→ HUD 冒烟。回退段：dsh plugin --profile web add @sakura12/oh-my-deepseekharness@0.4.8。

## 2026-12-10 评估轮附记（IC-14～17 闭环 + 上游三候选落地）

- **评估**：三名净上下文调查员（research 通道，omd-agent-explore 角色卡）并行调研，结论逐条带 文件:行；关键断言由 lead 抽查 5 条全部属实。中途三人同分钟被网关 `422 model not found: glm-5.4` 打断（provider 侧瞬时故障，非 omd 缺陷），经续谈 salvage 交付。
- **裁决**（用户 D1-A～D5-A）：IC-14 tdd / IC-15 refit / IC-16 architecture-survey 判「已落地、销项」并补齐残留；IC-17 intent 维持 defer（措辞校正为五项真实缺口）；上游 `blast-radius`、`fix-ci` 新增为第 49/50 个扩展技能（fix-ci 按 GitHub+`gh` 书写）；`technical-writing` 以 overlay 并入 minimal-prose-discipline；HUD 加「上下文」固定负载行（`detail.context`）。
- **落地**：c05a8e7（D1）、30b0eaf（D4）、9739945（D2+D3）；D5 与本附记同提交。全量 55 文件 / 507 tests。
- **过程教训（均已入测试或流程）**：①约 1.5 万 token 的台账/parity 文件经读工具整读会被截断，整写即丢尾——已从 HEAD 恢复并用定点编辑重做，tests/docs L1g 钉住两文件尾部哨兵（变异检查会红）；②提交信息临时文件曾因 `git add -A` 入库（已 amend 移除，改写到 %TEMP%）；③`with` 是严格模式保留字，不能当变量名；④（2026-12-11）EOF 换行门与 L1a 闭包门只扫 git 已跟踪文件——新文件提交前是未跟踪状态，门禁看不见，独立评审在提交后抓到两条红：**先 `git add` 再跑门禁**；⑤「镜子」也会骗人：`scripts/hud-preview.mjs` 首日两个 bug（场景 props 工厂没调用→预览无投影数据；宿主样式表外链被无头浏览器拦截→令牌全不解析、渲染出兜底色）差点把视觉评审带偏——镜子本身已加冒烟测试（tests/lib/hud-preview-script.test.js）；小尺度下的视觉模型判断不可靠（把「看不清」报成「不存在」、把黑色数字说成红色），细节以放大图与像素/DOM 量测为准；⑥教训①当天重犯一次（整读整写台账，L1g 哨兵门拦下，未提交即恢复）——**大文件只用定点编辑，读工具的行数组拼回的文本会丢尾**。
- **仍 gated**：IC-18（dsh 0.2.x stable 上游触发）。


## 2026-12-17 附记（omd 瘦身机制 V-3 判定 + 两项上游跟进）

- **V-3 判定（本轮 S1，已结）**：本部署可用的瘦身机制只有 **Config 开关**。三路判定与实测依据见 `.omd/plans/omd-prompt-websearch-ralplan.md` 的 V-3 行。
- **上游跟进项 1 — DSH 原生 eager/defer 机制**：profile 的 `cordis.patch.yml` 已配 `deferUnlistedTools: true` + `eagerTools: [read, edit, write, grep, glob, pwsh, skill, tool_search, tool_schema]`（注释原文：「Keep the model-visible context separate from the executable tool surface.」），但当前 dsh 0.3.0-rc.3 的 `@deepseek-ai/dsh-tools` 全树 31 个 .ts/.js 文件里这四个标识各 **0 命中**——配置键在当前版本为惰性。一旦上游实现，1-B 可从「默认关闭能力」升级为「延后加载但保留能力」，是严格更好的方案。
- **上游跟进项 2 — Anthropic defer_loading**：官方契约要求 tool search 工具作加载器，而 DSH core（7,992 文件）与 profile 安装树（5,144 文件）扫描 `tool_search` 均 **0 命中**；且 `dsh-llm` 的延迟投影依赖路由 `toolUpdate` 能力、Anthropic 支持模型列表不含本机在用的 `sakura/glm-5.4`。
- **待复查标记（S1-C5）**：**若后续 DSH 版本实现了 eager/defer 机制（或本机路由切到支持 tool search 的模型），V-3 的三路判定需重跑**——重跑入口 = 重跑 S1 的两条扫描断言（dsh-tools 树四标识、core/profile 树 tool_search），并据结果决定 1-B 是否从 Config 开关切到延迟加载。

## 2026-12-17 附记（1-B 瘦身：默认关 8 个工具 + 反向风险评估）

- **变更**：`tools.diagnostics`（诊断族 5 个）与 `tools.notepadPrune` 新增默认 `false`；`codeIntel.astGrep` 默认由 `true` 改 `false`。默认注册 32 → 24（无缝）/ 25（有 lsp 缝），工具 schema 8,410 → 6,085 字符（省 2,325）。
- **依据**：全量语料 3,198 会话 / 424,253 次工具调用实测——`omd_context_audit` 7 / `omd_interventions` 2 / `omd_lookout` 1 / `omd_defend_report` 1 / `omd_defend_scan` 1 / `omd_notepad_prune` 0 / `omd_ast_grep_search` 0 / `omd_ast_grep_replace` 0，合计 12 次（0.0028%）。
- **`codeIntel.astGrep` 默认关闭属低证据强度变更**：该工具族为 0.9.0 新增，观测窗口仅约 1 周；**零调用**不等于长期无用。一键恢复：`codeIntel.astGrep: true`。
- **一键恢复全部 8 个**：`tools: { diagnostics: true, notepadPrune: true }` + `codeIntel: { astGrep: true }`（实测恢复后 32 个 / 8,410 字符）。
- **只撤工具面**：defend 三条安全缝（agent/pre-step / tools/pre-execute / tools/post-execute）与 interventions 五条事件订阅照常注册——实测断言全绿。故 `defend.mode` 的 monitor/enforce 行为与 HUD 干预信号**零变化**。
- **不在关闭集合内**：`omd_hud_render`(2 次) / `omd_hud_summary`(1 次) / `omd_lsp_query`(1 次) —— hud 是 HUD 数据面、lsp 走宿主 `ctx.lsp` 缝。
- **反向风险评估（DSH tool-design.md「Evaluate total work: saving context is useful only if it does not cause more searches, repeated reads, or mistakes」）**：关闭 8 个工具省 2,325 字符，但若模型因此需要它们而多走弯路则净收益为负。本轮以 12 次 / 424,253 次为据判定风险低；若后续观测到模型反复尝试调用这些能力（表现为 UNKNOWN_TOOL 错误或绕路），应立即把对应开关打开。

## 2026-12-17 附记（S5：首轮提示 token 实测 —— DSH tool-design.md「Measure the change」）

- **BEFORE（S4 前，32 工具）**：schema 8,410 字符 / 3,239 token；协议 2,254 + 目录 2,868 + 运行时 0；首轮固定负载合计 13,568 字符 / **6,044 token**。
- **AFTER（S4 后，24 工具）**：schema 6,085 字符 / 2,295 token；协议 2,254 + 目录 2,868 + 运行时 0；首轮固定负载合计 11,235 字符 / **5,100 token**。
- **delta**：schema −2,325 字符 / −944 token；首轮固定负载 −2,333 字符 / **−944 token**（−15.6%）。
- **口径订正（独立 verifier 2026-12-17 指出）**：上行「schema 8,410 / 6,085」是**逐工具投影求和**口径（ToolSchema 形状），而「合计 13,568 / 11,235」用的是 `JSON.stringify(工具数组)` 口径（实测 8,443 / 6,110）——两者差 33 / 25 字符。token 数（3,239 / 2,295 / 6,044 / 5,100）经 verifier 复算完全一致。
- **注**：运行时 context 在本测量中为 0 字符（mock 宿主四工具全在场、无降级公告的「全 ok」态）；真实会话有活跃模式或降级时会更长。
- **口径**：两次数值均用 `lib/context-audit.js` 的 `estimateTokens`（CJK 每字 1 token，其余每 4 字符 1 token），同一脚本同一次运行测得，口径一致；未用宿主 `tokenMeter.estimateMessage`（mock 宿主无该服务）。

## 2026-12-17 附记（omd 提示词 + websearch 优化全轮收口：1-0/1-A/1-B/2-A/2-B/2-C/3-A/3-B）

- **范围**：1-0+1-A+1-B（系统提示）/ 2-A+2-B+2-C（websearch）/ 3-A+3-B（run_code 错误）。用户 2026-12-17 裁决。
- **关键实测数字**：常驻固定负载 **13,435 → 11,358 字符（−2,077，−15.4%）** = 协议 2,977 字符（**5,015 字节**，门禁 5,120）+ 工具 schema 6,085 字符 + 技能目录 2,296 字符 + 运行时 0 字符（**四工具全在场、无降级公告的「全 ok」态**；web 通道缺席时运行时约 117 字符）。默认注册工具 32 → 24；首轮提示 token 6,044 → 5,100（−944，−15.6%）。**注**：协议字节在独立 verifier 评审后由 4,995 升至 5,015——verifier 指出「最多带 10 个 query」把可配置默认值写成固定上限，改为「默认上限 10 个 query（部署可调）」+20 字节，仍在门禁内。**注**：H1 开放决策曾估「约 10,400 可达」——实测为 11,420，未达该估计（协议段因 S6/S8/S9 新增 web 通道、批量预算、run_code 纪律三段而回涨 442 字符）；把常驻压到 10,400 以下需动 `omd_delegate` 的 811 字符参数 schema（属 1-C，本轮未做）。
- **S0 的 V-1 结论**：tools/pre-execute 缝**覆盖 PTC 内层**（源码确证：dsh-tool-registry-ptc/src/ptc.ts:427「prepare = pre-execute/guards」、:440「await prepare (pre-execute/guards)」、:647 `await executor.prepare(input)`；dsh-tools/src/pipeline.ts:315 发出 'tools/pre-execute'）。探针机制实测可用（1 条记录，hasParent=false）；`hasParent===true` 的经验确证为残留项——headless 一次性 profile 进不了 PTC 形态（92 个扁平工具、has run_code=false）。
- **S1 的 V-3 结论**：本部署可用的瘦身机制**只有 Config 开关**。dsh-tools 树 31 文件 `eagerTools`/`deferUnlistedTools`/`tool_search`/`tool_schema` 各 0 命中；DSH core 7,992 文件与 profile 5,144 文件 `tool_search` 各 0 命中；lib/ 44 文件 `deferLoading` 0 命中。
- **ast_grep 默认关闭的证据强度**：**低**——该工具族为 0.9.0 新增，观测窗口仅约 1 周；全量语料 3,198 会话 / 424,253 次调用实测零调用，不等于长期无用。设 `codeIntel.astGrep: true` 即恢复。
- **最重工具清单**：`omd_delegate` **1,110 字符（占全开 9,918 的 11.2%）** = description 245 + parameters 811，是最大单块；它有 371 次调用**不能关**，参数 schema 可按 tool-design.md「Put parameter rules on the parameter」压缩——属 1-C 范围，本轮只出清单未改。
- **两项上游跟进**：(1) **DSH 原生 eager/defer**——profile 的 cordis.patch.yml 已配 `deferUnlistedTools: true` + `eagerTools: [..., tool_search, tool_schema]`，但当前 dsh 0.3.0-rc.3 的 dsh-tools 全树无这四个标识，配置键为惰性；一旦上游实现，1-B 可从「默认关闭」升级为「延后加载但保留能力」（严格更好）。(2) **Anthropic defer_loading**——官方契约要求 tool search 作加载器，而 DSH 无 tool catalog 搜索器，且 `dsh-llm` 的延迟投影依赖路由 `toolUpdate` 能力、Anthropic 支持模型列表不含本机 `sakura/glm-5.4`。
- **本轮记录收口**：本节为 S11 追加的收口记录；上文各轮附记（V-3 判定、1-B 瘦身、首轮 token 实测）仍原样保留。

## 2026-12-30 Phase 3 附记：U4 正式关闭（Rejected / Superseded）

- **项**：U4 graph DAG 运行时二期（原 audit #45；非其他 U 条目）。
- **终态**：**Rejected / Superseded** —— 不继续建设、不立二期 runtime。
- **依据**：DSH 0.3 已原生提供 `workflow`（脚本子代理编排）与 `agent-team` 共享任务板（EV-02/EV-04/EV-45）；继续自研通用 DAG 运行时违背 ADR-0002 Host-first 与非目标纪律。ADR-0003 §4「U4 正式关闭决议」与 roadmap Phase 3 已记录；本轮只关闭欠账，不改/不删既有 `lib/graph/`、`bin/graph-runner.mjs`、graph 技能或节点资产。
- **历史区分**：上文轮 15「U4 收口（graph DAG 确定性运行时一期 MVP 落地）」保留为历史事实；本次关闭的是后续二期立项，不把已完成的一期改写为未实现。
- **本轮记录收口**：Phase 3 U4 关闭记录（2026-12-30）。
