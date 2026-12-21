---
name: team
description: 仅限显式调用的多代理流水线——队长在宿主原生 subagent 面按名编排加载角色卡的队员，走五阶段流水线，阶段间强制写交接文档
metadata:
  omd-when-to-use: '**仅限显式调用**（"用 team 做…"、"/team …"）。无关键词触发——普通文本里的 "team" 一词不得激活本 skill；队员会话内整个关键词路由表失效。用于可拆解任务的并行多代理执行。**运行时就是宿主**：队员（`subagent` / `subagent_fork`，可命名）、消息（`send_message`）、名册（`list_agents`）、等待（`wait_agent`）全部宿主原生；任务板 `team_task_*` 与打断 `interrupt_agent` 仅在宿主挂载对应包时出现。omd 只贡献五阶段纪律、交接文档与角色卡路由，不自建运行时。'
  omd-tier: core
---

# team

## 定位

team 的运行时就是宿主。先 `list_agents` 看清名册与可用工具面，再按下表选原语：

| 需要 | 原语 | 可用性 |
|---|---|---|
| 创建队员 | `subagent` / `subagent_fork`（可选 `name`）或 `omd_delegate({ role, name })` 硬路由 | 标准预置恒在 |
| 给队员发消息 | `send_message({ agent: <name>, message })` | 恒在；**按名寻址**，名来自 `omd_delegate` 返回的 `name` 或 `list_agents` |
| 看名册 | `list_agents` → `{ name, status, description }` 行 | 恒在；根代理名固定 `lead` |
| 等变更 | `wait_agent({ timeout_ms })` | 恒在 |
| 共享任务板 | `team_task_create/get/list/update` | 仅当宿主挂载 agent-team 包**且当前会话已开启 Agent Teams / Team 模式**时可见（新会话默认关闭）；缺席时先请用户在宿主开启 Team 模式，或显式回退 `.omd/plans/team-<slug>.md` 任务表 |
| 打断队员 | `interrupt_agent({ agent })` | **内置预置默认关闭**；缺席时靠 `send_message` 下 shutdown 指令 + `list_agents` 确认 |

命名规则：小写字母开头，仅小写字母/数字/连字符，≤32 字符；`lead` 为根保留；省略时宿主默认 `agent-1`、`agent-2`…。**派发时显式命名**（如 `reviewer`、`impl-auth`），队员回报与后续 `send_message` 都靠这个名字。

若工具面没有 `team_task_*`：不要声称正在使用原生任务板——告知用户可在宿主当前会话开启 Agent Teams（使用智能体团队），或说明本轮采用文件任务表降级；omd 不自动切换宿主 Team 模式。

omd 只贡献三样东西：

1. **五阶段纪律**（本文件的流程骨架）
2. **阶段交接文档**（`omd_handoff_write`/`omd_handoff_read`，五段固定格式）
3. **角色卡路由**（`omd-agent-*` 走 `omd_delegate` 的 provider/model 硬路由，角色卡全文内联进队员 prompt）

## 模式生命周期（互斥约束不变）

- **开始**：先 `omd_state_list_active()` 确认无其它活跃模式；`omd_state_write({ mode: "team", state: { active: true, started_at, current_phase: "team-plan", prompt_echo: <压缩 ≤1200 字符>, team_name: <slug>, members: [] } })`。每次派发后把队员名追加进 `members`，取消协议靠它找全队。
- **完成**：全队收尾确认后 `omd_state_clear({ mode: "team" })`。
- **取消**（`/omd-cancel` 或用户说停）：对 `members` 里每个名字 `send_message({ agent, message: "shutdown" })`，`list_agents` 确认无 running；仅当 `interrupt_agent` 在工具面时才对无视者打断；然后 `omd_state_clear({ mode: "team" })`。`.omd/handoffs/` 与 `.omd/plans/` 永不删除。

## 五阶段流水线

```
team-plan → team-prd → team-exec → team-verify → team-fix(≤3) → complete/failed/cancelled
```

每阶段完成、下一阶段派发之前，**必须** `omd_handoff_write({ stage, sections })` 写交接（五段固定格式）——只活在队长对话里的上下文，压缩/重启后会丢失。

- **team-plan**：拆解目标 → 队员角色选型（`omd-agent-*` 目录）→ 落任务板：有 `team_task_create` 就建任务（`write_scopes` 标各任务文件写入边界，`blocked_by` 标依赖，`owner` 填队员名；无主任务用 `unowned: true` 查询），没有就写 `.omd/plans/team-<slug>.md` 任务表（列：id / owner / scope / blocked_by / 验收标准）。
- **team-prd**：需求层面收敛为可验收标准（可并入同一 plans 文件）。
- **team-exec**：`omd_delegate({ role, name, prompt })` 并行派发（角色卡内联、档位路由），或无角色卡时 `subagent({ name, prompt })`。队员结果经 `send_message({ agent: "lead", message })` 回报；队长 `wait_agent` 收变、`send_message` 处置。大改动可先用宿主 `worktrees` 服务建隔离工作树。
- **team-verify**：`omd-agent-verifier`/`qa-tester` 角色独立复核；裁决用 `ask_user_question` 问用户（有唯一答案或高代价错误时归人类）。
- **team-fix（≤3）**：verify 不过 → 定向修复重验；3 轮封顶 → failed。

## 协作纪律

- 队员是**叶子执行者**：不编排、不再派发（leaf-guard 经 `tools.restrict` 机械隐藏编排工具）。
- 派发前恰一次静态评估档位（见 `omd_delegate` 工具描述）；表外角色落会话默认档。
- 任务板（或 plans 任务表）是唯一权威：有板时认领用 `team_task_update` CAS（携 `expected_revision`），完成必须附证据。
- 队员回报统一走 `send_message`（progress/blocker/done/question 四类），署名用各自 name。
- 终态前：`list_agents` 确认全队员 inactive；有板则 `team_task_list` 清板（完成的 complete、废弃的 delete）。
