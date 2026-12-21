# 复用审计卡：dsh-gungnir（2026-12-21）

- **结论**：`reference`（仅作 Evidence/verification 设计参考，不采用为依赖）。
- **Owner**：lead；**复审触发**：发布支持 0.3.x 的新版本、提供真实自动化测试与 provenance、维护显著改善。
- **范围**：npm 元数据、GitHub 包清单/README 与仓库元数据；**未安装、未运行**。

## 身份与事实

| 项 | 值 | 证据 |
|---|---|---|
| 包/版本 | `dsh-gungnir@0.2.1`，仓库子包 `packages/dsh-plugin` | GitHub raw package.json；EV-13 |
| 许可证/维护 | Apache-2.0；6★；GitHub 最后推送 2026-10-27；npm `time.modified` 2026-09-04 | GitHub API / npm view |
| npm provenance | `npm view` 未返回 `dist.attestations`（截至 2026-12-21）；unpacked 约 250 KB | npm view |
| 宿主兼容 | peerDependencies 对 11 个 `@deepseek-ai/dsh-*` 包**逐个锁定 `0.1.2-rc.1`**（不是范围）；README 自称以 v0.1.2-rc.1 为基线 | packages/dsh-plugin/package.json |
| 测试入口 | `package.json` 的 `test` 脚本是 `echo "integration tests live in real-profile smoke (see docs/plan)" && exit 0`，不是真实断言 | GitHub package.json |
| 定位 | 目标契约 + 环境证据（命令退出码/文件状态/探针）+ 确定性 verifier（L1/L2/L4）+ goal-round-driver 上的 reconcile loop；另提供离线 CLI `dsh-gungnir-verify`（宣称零模型调用） | README |

## 六门核对

| 门 | 状态 | 说明 |
|---|---|---|
| 1 缺口证据 | 通过（作为想法来源） | 原生 Ralph 完成依赖 worker 自报（EV-04/EV-06）；基于环境证据的拦截是有价值的方向 |
| 2 来源/溯源 | **未通过** | 有 LICENSE/仓库，但 npm 无 provenance 返回；需解释发布链 |
| 3 权限/安全 | **未评估** | 未做源码审计；本卡不将其视作安全候选 |
| 4 宿主兼容/验证 | **未通过** | peer 锁 0.1.2-rc.1，与当前 0.3.0-rc.3/rc.4 不匹配；无真实自动化测试；大概率无法直接装入当前宿主 |
| 5 维护/退出 | **弱** | 最后推送 2026-10-27，npm 包最后更新 2026-09-04；单维护者/小规模；实验自述每臂 n=2，统计证据弱 |
| 6 记录/复审 | 完成 | 本卡；registry REUSE-004/EV-13 |

## 可借鉴与下一步

- **可借鉴**：把模型完成声明当作待验证主张；判据来自确定性环境证据；离线 `verify` 与运行时控制面解耦；README 公开反例（健康任务有误拦、延迟增加）值得学习。
- **不采用**：不把 `dsh-gungnir` 作为 omd 依赖或默认工具；不据其小样本实验结果推论 omd verifier 有效。
- **下一步**：若 omd 的 Evidence Contract 提案进入 Phase 2，可把 gungnir 作为设计对照与反证来源；是否自研 verifier 仍需 Gap Memo + A/B 外部证据 + 独立 Critic + 用户批准。
