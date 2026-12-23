# ADR-0007：插件工程化规范、0.9.2 基线升级与发布链收口（Proposed）

- **Status**：Proposed（2026-12-22 用户拍板 **`S3甲 + S6丙`** 批准立项；主仓 Phase 4 实施与发版前须二次签批；**本轮零代码改动**）
- **SemVer 终裁（2026-12-23 用户按推荐 X5=甲）**：正式版本号 **0.10.0** —— 0.x 下破坏性收缩（弃 0.2.2 / 0.3.0-rc.3 / Node 22）按 SemVer 进 minor，Release Notes 标 BREAKING，旧线用户锁 0.9.1 / 0.8.1。**正文所有 `0.9.2` 是该里程碑旧工作名**；实施/发版时以 0.10.0 为准。Phase 4 尚未实施。
- **Date**：2026-12-22
- **Owner**：lead（草案）/ 用户（终审批准）
- **Deciders**：用户
- **Supersedes / Superseded by**：—（补充 [ADR-0004](ADR-0004-default-surface-measurement-and-packaging.md) 的单包分层策略，并重开并覆盖 `HOST-003` 原“保留 `>=22.19.0`”的旧结论）

## Context

主仓 `1225Sakura/oh-my-deepseekharness@c2b1ded0`（`v0.9.1`）在插件工程化与发布链上存在 5 项集中短板（`EV-06`/`EV-15`/`EV-33`/`EV-39`/`EV-43`/`EV-44`）：

1. **宿主与 Node 基线滞后且割裂**：主仓 `package.json` 仍声明 `engines.dsh: >=0.2.2-rc.1 <0.3.0-0 || >=0.3.0-rc.3 <0.4.0-0`、`devDeps` 钉在 `0.3.0-rc.3`、`engines.node: >=22.19.0`，而宿主 `0.3.0-rc.3/rc.4` 已要求 **`^24.22.3 || >=26.13.1`**。若继续维护 `0.2.2` 与 `rc.3` 双线，既拉高测试矩阵，又阻碍对齐 `0.3.0-rc.4` 生态。
2. **清单元信息缺失**：`dsh` 字段缺少 `manifestVersion: 1`、诚实的四阶段 `capabilities[]`、`labels[]` 与 `compatibility.dshReleases`（`EV-44`）。
3. **单包内运行时与 UI 配置耦合**：虽受 `EV-24` 限制不能“同包多 bundle”，但单包内仍可通过多 patch 文件分离运行时与 UI 覆盖层（参考 `@jhcai11/oh-my-dsh` 双 patch 写法，`EV-43`），为未来可能的真拆包保留清晰边界。
4. **缺少插件工程静态自检环节**：尚未在开发/CI 引入可选的只读静态检查工具（如 `dsh-standards`，非官方辅助，`EV-44`）。
5. **npm 线上发版严重滞后且无 provenance**：线上 `@sakura12/oh-my-deepseekharness` 仍停留在 **`0.8.1`**（`2026-11-23`，`engines.dsh <0.3.0`，`prov=False`），未与主仓 `0.9.1` 同步，也未接入 npm Trusted Publishing（OIDC SLSA provenance，`EV-15`）。

> **决策锚点（`S6丙`）**：用户拍板在 **`0.9.2` 立即放弃 `0.2.2` 线与 `0.3.0-rc.3`**，直接对齐 `0.3.0-rc.4` 与 Node `^24.22.3 || >=26.13.1`（**明确禁止将 Node 上限锁死在 `<25`**）。关于此次破坏性兼容收缩的 SemVer 版本号最终取 `0.9.2` 还是 `0.10.0`，留待主仓发版前二次确认（本 ADR 按 `S6丙` 暂标 `0.9.2` 里程碑，同时显式提示 SemVer 风险）。

## Drivers

- 消除双宿主线（`0.2.2` + `0.3.x`）维护税与 `rc.3`/`rc.4` 生态撕裂；
- 坚持诚实清单原则：不虚报 `network:egress` 等未使用的能力，也不把社区检查器包装为“官方认证”；
- 保持单包单 bundle（遵守 `ADR-0004` 与 `EV-24`），不做过早多包拆分；
- 修复 npm `0.8.1` 滞后与缺失 SLSA provenance 的供应链短板（`ASI04`）；
- 本轮零代码改动，全部实施留待主仓 Phase 4 独立分支与二次签批。

## Evidence

| 证据 ID | 等级 | 支撑结论 | 局限 |
|---|---|---|---|
| EV-01 / EV-03 | A/B | `0.3.0-rc.4` 已于 2026-12-17 发布，rc.3→rc.4 仅 Bash 省略 `description` 兼容改进 | rc 线仍可变，须持续预飞 |
| EV-06 / EV-24 | A/B | DSH 0.3 `engines.node` 为 `^24.22.3 \|\| >=26.13.1`；单包只能有一个 `dsh.bundle`，多个 `patch` 文件按顺序作为同一 layer 应用 | 官方文档 + 包元数据；未在主仓改 `package.json` |
| EV-08 / EV-25 | B | `dshmarket` 为主要社区发现渠道；`rc.4` W0 预飞退出 0（oracle 79/79 + 三真实轮次全 PASS） | 单机 Windows，Linux/其他模型未测 |
| EV-15 | A | npm Trusted Publishing（CI/OIDC）自动生成 SLSA provenance，不支持私有仓 | 仅证明发布来源，不证明源码无漏洞 |
| EV-33 / EV-39 | B | 主仓 `package.json` 仍含 `0.2.2`/`rc.3`/`node >=22.19.0`；npm `latest` 滞后在 `0.8.1`（`prov=False`） | 只读 API 核验，未克隆主仓 |
| EV-43 | B | `@jhcai11/oh-my-dsh@0.2.5` 采用 `presets/omd-runtime.patch.yml` + `presets/omd-ui.patch.yml` 双 patch 逻辑分层 | 仅参考配置组织方式，不引入代码依赖 |
| EV-44 | A/B | 官方 `manifestVersion: 1`、四阶段 `capabilities[]`、`labels[]`、`compatibility.dshReleases`；社区 `dsh-standards@1.8.0` 提供只读静态检查 | `dsh-standards` 为 3★ 非官方社区工具，仅作开发/CI 辅助参考，**不等于官方认证或安全审计** |

## Options considered

| 选项 | 说明 | 优点 | 代价/风险 | 结论 |
|---|---|---|---|---|
| A 维持现状 | 继续兼顾 `0.2.2` + `rc.3` + `node >=22.19.0`，仅手动发 npm | 兼容性宽、无破坏变更 | 测试矩阵膨大；无法统一 `rc.4` 生态；缺失 manifest v1 与 provenance | 否决（已被 `S6丙` 否定） |
| B 仅在 `0.9.x` 温和收口 `rc.3`，暂留 `0.2.2` | 保留历史 `0.2.2` 用户 | 对旧宿主温和 | 仍须背负双宿主兼容包袱与 Node 差异 | 备选（用户未选） |
| C **`S6丙` 五支柱收口（单包 + 立即切 `0.3.0-rc.4`）** | `0.9.2` 放弃 `0.2.2`/`rc.3`，对齐 Node `^24.22.3 \|\| >=26.13.1`（禁锁 `<25`），补 manifest v1、双 patch 逻辑分层、可选 `dsh-standards`、OIDC Trusted Publishing | 矩阵最干净、工程契约现代化、修复 `0.8.1` 供应链滞后 | **Breaking**：放弃 `0.2.2`/`rc.3` 与 Node 22 用户；发版前须确认 SemVer（`0.9.2` vs `0.10.0`） | **推荐（本 ADR）** |
| D 立即拆多 npm 包 | `omd-core` + `omd-hud` 独立发布 | 安装最细粒度 | 违反 `ADR-0004` 触发条件，版本/发布矩阵成本剧增 | 否决 |

## Decision（拟议，5 大支柱）

1. **支柱 1 — 基线硬切换（`S6丙`，重开 `HOST-003`）**：
   - 在主仓 Phase 4（目标里程碑 `0.9.2`）**立即放弃 `0.2.2` 线与 `0.3.0-rc.3`**：
     - `engines.dsh`: `>=0.3.0-rc.4 <0.4.0-0`
     - `devDependencies`: 将 `@deepseek-ai/dsh` 钉至 `0.3.0-rc.4`
     - `engines.node`: **`^24.22.3 || >=26.13.1`**（与 DSH 0.3 宿主严格对齐；**明确禁止像部分社区包那样把上限锁死在 `<25` 导致 Node 26+ 不可用**）
   - 同步在 `README.md` 与 `docs/host-compat.md` 写明弃用通告；发版前由用户确认 SemVer 号是否从 `0.9.2` 升为 `0.10.0`。
2. **支柱 2 — 清单契约升级（`manifestVersion: 1`）**：
   - 在 `package.json` 的 `dsh` 字段补齐：`manifestVersion: 1`、`labels[]`、`compatibility.dshReleases`、诚实且最小化的 `capabilities[]`（严格按实际使用的宿主能力声明，**绝不虚报 `network:egress`** 等未使用权限）。
3. **支柱 3 — 单包双 patch 逻辑分层（遵守 `EV-24`）**：
   - 保持单 npm 包单 `dsh.bundle`，参考 `@jhcai11/oh-my-dsh`（`EV-43`）将单一 `cordis.patch.yml` 拆为两份职责清晰的 patch 文件并在 `dsh.bundle.patch` 按顺序声明：
     - `./presets/omd-runtime.patch.yml`（核心编排、工具、协议与状态）
     - `./presets/omd-ui.patch.yml`（`ADR-0005` 瘦身后的编排覆盖层 HUD 入口）
   - 不宣称两份 patch 可独立安装；仅用作代码边界与未来触发真拆包（`ADR-0004` Option B）的准备。
4. **支柱 4 — 可选只读静态检查（非官方辅助）**：
   - 将 `npx dsh-standards check / compat / skill / tool`（`EV-44`）列为开发期与 CI 的**可选、非阻断（或经试跑后再决定是否阻断）只读静态参考**；不在运行时引入该依赖，也不将其结果标注为“官方认证”或“安全审计”。
5. **支柱 5 — 自动化发布链与分发渠道收口**：
   - 建立 GitHub Actions + **npm Trusted Publishing（OIDC 自动生成 SLSA provenance，`EV-15`）** 发布流水线，彻底解决 npm `latest` 停滞于 `0.8.1` 且 `prov=False` 的问题；
   - 分发入口统一对齐原生 `plugin_market`、`dsh.market` 与 `awesome-dsh-plugin`（均仅作发现/分发渠道，不自研市场）；发布前必须同步 README、CHANGELOG、许可证与权限声明。

## Consequences / Risks

- **正面**：消除多宿主线/旧 Node 兼容包袱；manifest v1 透明权限符合 `ASI04`；双 patch 理清 runtime/UI 边界；npm OIDC provenance 补齐发布链可信度；补上 `0.8.1 → 0.9.x` 的长期断档。
- **风险与缓解**：
  - *`0.2.2` / `0.3.0-rc.3` / Node 22 用户受影响*：缓解：在 Release Notes 与 README 顶部醒目提示旧线用户锁定 `0.9.1`（或 `0.8.1`）；发版前二次确认 `0.9.2` vs `0.10.0` SemVer 策略。
  - *`0.3.0-rc.4` 属 rc 线，后续 `0.3.0 stable` 可能微调字段*：缓解：范围保持 `<0.4.0-0`，`0.3.0 stable` 发布即重跑预飞行。
  - *误将 `dsh-standards` 当作官方门禁*：缓解：文档与 CI 注释显式标明“社区非官方只读参考”。
  - *OIDC 配置误配导致发布中断*：缓解：先在 dry-run workflow 校验 `npm publish --provenance --dry-run` 与包内容清单（`npm pack --dry-run`）。

## Acceptance & Verification

1. **宿主与引擎契约**：`package.json` 的 `engines.dsh` 为 `>=0.3.0-rc.4 <0.4.0-0`、`devDependencies` 钉 `0.3.0-rc.4`、`engines.node` 为 `^24.22.3 || >=26.13.1`（不含 `<25` 上限），`npm test` 与 `node scripts/preflight-host.mjs --version 0.3.0-rc.4 --e2e` 全绿。
2. **清单与双 patch 校验**：`dsh.manifestVersion === 1`；`capabilities[]` 与源码实际权限逐项核对一致（无虚报）；`omd-runtime.patch.yml` + `omd-ui.patch.yml` 在临时 profile 加载顺序与合并行为通过回归测试。
3. **静态参考试跑**：记录 `npx dsh-standards check/compat/skill/tool` 输出及误报/采纳明细（不把社区工具报错直接等同阻断）。
4. **发布链演练**：`npm pack --dry-run` 文件白名单无脏文件/秘钥；GitHub Actions OIDC provenance 演练通过；**正式 `npm publish` 必须单独由用户二次签批触发**。

## Rollback

- `package.json`、双 patch 文件与 CI workflow 均在独立分支提交，若发现兼容或加载问题直接 `git revert`；
- 已弃用 `0.2.2` / `rc.3` 线的用户在 npm 上仍可固定安装历史版本（`0.9.1` 视发版史而定 / `0.8.1`）；
- 若新版本发布后现网异常，按 npm dist-tag 回退指引处置（**不擅自 unpublish**）。

## Review trigger

Phase 4 启动前与正式发版前；DSH `0.3.0 stable` 或 `0.4.0` 预发布；`dsh-standards` 出现破坏性变化或长期停更；或 npm Trusted Publishing 规则调整。

## Approval

- **External evidence review**：已引用 `EV-01`、`EV-03`、`EV-06`、`EV-08`、`EV-15`、`EV-24`、`EV-25`、`EV-33`、`EV-39`、`EV-43`、`EV-44`。
- **Human approval**：用户 2026-12-22 拍板 **`S3甲 + S6丙`** 批准立项并重开 `HOST-003`；**本轮零代码改动**。主仓 Phase 4 实施、SemVer 终裁（`0.9.2` vs `0.10.0`）与 `npm publish` 须另行二次签批。
