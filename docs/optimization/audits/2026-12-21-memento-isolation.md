# M-1 审计报告：dsh-memento@0.6.5 隔离装测（rc.3 / rc.4，2026-12-21）

- **状态**：完成（只读/临时 profile 隔离测试；未安装到 `web`，未改任何产品代码/默认）。**结论：维持 `pilot`，尚不升为 adopt。**
- **执行依据**：用户选择 `M-1`（在隔离临时 profile 验证 rc.3/rc.4 安装、读写、`unattendedWrites=false`、Windows 数据保护）。
- **产物/日志**（本地 gitignored，位于 `.omd/plans/memento-isolation-test/`）：`probe-memento.mjs`、`result-rc3-{seam,unattended}.json`、`result-rc4-{seam,unattended}.json`、`log-rc3-*.txt`、`log-rc4-*.txt`。
- **隔离方式**：npm 将 `dsh-memento@0.6.5` 安装到 `.omd/tmp/memento-install/`；每次测试创建 throwaway profile `omdmementotest`（从 `web` 复制配置、链接源 `node_modules`、仅将 memento junction 到隔离安装）；DB 放在系统临时目录；无模型调用/无真实项目/无真实 `~/.dsh/dsh-memento` 写入；源 `web` profile 快照前后一致；临时 profile/workdir 清理。

## 1. 发布包 Conformance（离线、真实 store/protocol）

- 在 `npm pack` 解包的 `dsh-memento@0.6.5` 发布包中运行 `node test/protocol-conformance/run.mjs`：**23/23 passed, 0 failed**。
- 覆盖：add/query/replace/remove/consolidate 落盘与校验、版本冲突/歧义/零命中错误、审批载荷、写拒绝 `WRITE_DENIED` 与 `add-denied` 审计、预算、导出、审计字段；证明**协议/store 层读写路径可用**。

## 2. 宿主隔离装测结果（rc.3 与 rc.4）

| 测试 | rc.3 | rc.4 |
|---|---|---|
| 临时实例启动并加载 memento bundle | PASS | PASS |
| `unattendedWrites=false`（默认），headless 会话默认 `danger-full-access`（approval=never）：`/memory add` | **WRITE_DENIED**（fail-closed），无条目写入；audit 出现 `add-denied … rejected (via write gate)`；`query` 无命中 | **同左** |
| 仅测试 profile 显式 `unattendedWrites=true`，会话切至 `workspace-write`（approval=ask），并配置 `writePolicy=auto` + `writePolicies['source:command']=auto`：`/memory add` | **成功** `Added (user/workspace): memento isolation note alpha …` | **成功**（同左） |
| 同模式 `/memory query alpha` + `/memory list` 读回 | PASS（返回刚写入文本） | PASS |
| `/memory audit` 出现 `add user/workspace allowed-once` | PASS | PASS |
| 临时 DB 在指定路径创建且非空（不触碰真实 DB） | PASS（4096 bytes） | PASS（4096 bytes） |
| 源 `web` profile 快照不变 | PASS | PASS |

## 3. 重要发现（采用前必须知悉）

1. **`/memory` 命令路径在 approval=never 下不可写**：`makeCommandGate` 在 `sessionPolicy === 'never'` 时直接返回 rejected，**即使 `unattendedWrites=true` 也不会放行**。因此本机用户 `web` profile 若保持默认 `danger-full-access`（approval=never），仅靠设置 `unattendedWrites=true` 不能使 `/memory add` 成功；需要切到 approval=ask 的 preset（如 `workspace-write`）并在交互界面批准，或等待上游修复命令路径。此行为与插件报错中“headless/never 请设 unattendedWrites:true”的提示对命令路径不完全一致（**工具调用路径未在本轮测试，不能推断其行为**）。
2. **失效封闭实测**：`unattendedWrites=false` 时，审批不可用/被拒后写请求 `WRITE_DENIED`，DB 无条目，审计留 `add-denied`；符合 fail-closed 预期。
3. **Windows 数据保护不是 POSIX 0600**：实测 `icacls` 为继承 ACL——`NT AUTHORITY\SYSTEM:(F)`、`BUILTIN\Administrators:(F)`、当前用户 `sakura\36084:(F)`（完整控制）；源码的 `chmodOwned` 在 Windows 跳过。SQLite 存储未见内置加密/加密配置（源码静态未见 sqlcipher/encrypt/cipher）；若记忆含敏感信息，需依赖 Windows 账户/ACL、BitLocker 等宿主层，或选择不存敏感内容。
4. **安装路径范围**：本次通过 npm 独立前缀 + junction 装入 throwaway profile，验证的是发布包在 rc.3/rc.4 宿主上的实际加载与命令行为；**未**通过 `dsh plugin add` 事务式 CLI 执行安装，也未验证真实交互式 Web 审批 UI 的点击批准流程与卸载残留。
5. **数据位置**：测试 DB 位于指定临时路径；默认用户配置下为 `$DSH_HOME/dsh-memento/memory.db`（本次未创建/触碰该路径）。

## 4. 判断与下一步

- 维持 **pilot**：核心静态行为、协议读写、rc.3/rc.4 宿主加载、fail-closed 与 Windows ACL 行为已获实测证据；仍不足以升为 adopt 或替换 omd `omd_memory_*`。
- 若用户考虑采用：下一门应是独立 ADR + 迁移/回滚 + 交互式 Web 审批路径与 `workspace-write` preset 的 UX 验收；明确敏感数据是否允许落盘、如何保护 Windows 上的本地 SQLite；不要仅为省事默认开启 `unattendedWrites`。
- 本轮不修改 `web` profile、不安装到真实环境、不改变 omd 记忆工具。
- 证据：EV-29（见 [evidence.md](../evidence.md)）；相关 [记忆审计卡](2026-12-21-memory.md)。

## 2026-12-22 复核增补（EV-30 / EV-37）

- **版本适用边界**：本报告全部隔离装测与 conformance `23/23` 结果**仅适用于 `dsh-memento@0.6.5`**；上游已发布 `0.6.6`（unpacked `1.10 MB → 3.80 MB`、`engines.dsh >=0.3.0-rc.4 <0.4.0-0` 弃 `rc.3`、`engines.node >=24.9.0 <25` 阻断 Node 26+），必须重新执行静态与隔离装测后才能对 `0.6.6` 做出判断。
- **OWASP `ASI06` 与凭据纪律**：采用前提补增 `ASI06`（记忆/上下文投毒）写路径审计及“禁存密钥/凭据”硬边界（加密职责归 `dsh-vault` 类插件或宿主层）。
