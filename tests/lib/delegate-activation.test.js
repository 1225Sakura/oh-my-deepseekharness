// tests/lib/delegate-activation.test.js
// startActivation 调用面单测（ralplan-dsh-021-compat D4 A1-A7）。
// 2026-12 兼容加固修正：spec 是**扁平**对象（SubagentActivationSpec extends Omit<SubagentStartRequest,'label'|'signal'>：
// prompt/parent/agentOptions/maxDepth 在顶层，宿主 startActivation 首行读 spec.parent.id）。旧版 stub 把字段嵌进
// request:{} 并据此断言——把对 "extends Omit" 的误读钉成了绿灯，真宿主上 omd_delegate 自 0.9.0 起 TypeError。
// 现 stub 复刻宿主首行检查（spec.parent.id），嵌套形状会像真宿主一样炸。真模块契约见 tests/compat/host-seams.test.js。
import { test, expect } from 'vitest'
import { Config } from '../../lib/config.js'
import { DELEGATE_PROVIDER, registerDelegateTool } from '../../lib/delegate.js'

const VALID_ROUTES = [{ provider: 'glm', model: 'glm-5.3-flash' }]

function makeActivationFakes({ childText = 'OK-DELEGATE', stopReason = 'completed', diagnostic, resultError, disposeError, startError, withResolveMaxDepth = true } = {}) {
  const calls = { preflight: [], activation: [], disposed: 0 }
  const llm = {
    async resolveCallConfig(config) {
      calls.preflight.push(config)
      if (!VALID_ROUTES.some(r => r.provider === config.provider && r.model === config.model))
        throw new Error(`model "${config.provider}/${config.model}" is not resolvable`)
      return config
    },
  }
  const subagents = {
    getProvider: name => name === DELEGATE_PROVIDER ? { name } : undefined,
    ...(withResolveMaxDepth ? { resolveMaxDepth: v => (v === undefined ? 1 : v) } : {}),
    async startActivation(spec) {
      calls.activation.push(spec)
      // 复刻宿主首行（dsh-subagent startActivation）：agents.get(spec.parent.id)——嵌套形状在此 TypeError
      void spec.parent.id
      if (startError) throw startError
      return {
        childId: 'child-1',
        result: resultError
          ? Promise.reject(resultError)
          : Promise.resolve({ output: [{ type: 'text', text: childText }], stopReason, ...(diagnostic ? { diagnostic } : {}) }),
        dispose: async () => { calls.disposed++; if (disposeError) throw disposeError },
      }
    },
  }
  const parent = {
    session: { requestHeader: () => ({ config: { provider: 'glm', model: 'glm-5.3-flash', reasoningEffort: 'high' } }) },
    options: {},
  }
  return { calls, llm, subagents, parent }
}

async function setupTool(fakeOpts = {}) {
  const fakes = makeActivationFakes(fakeOpts)
  const events = []
  let captured
  const ctx = { tools: { register(def) { captured = def } }, logger: { info() {}, warn() {} } }
  await registerDelegateTool(ctx, def => def, {
    config: Config.parse(fakeOpts.configRaw ?? {}),
    roles: fakeOpts.roles ?? [{ name: 'omd-agent-explore', tier: 'low' }],
    subagents: fakes.subagents,
    llm: fakes.llm,
    recordRouteEvent: async e => { events.push(e) },
  })
  return { ...fakes, def: captured, events }
}

const EXEC_ARGS = { description: '探针', prompt: '只输出 OK-DELEGATE', model: 'glm-5.3-flash' }

test('A2/A5 activation 路径：角色卡全文内联 + 叶子豁免（与 legacy 同源 finalPrompt）', async () => {
  const { def, calls, parent } = await setupTool({ roles: [{ name: 'omd-agent-explore', tier: 'low', content: 'ROLE BODY ACTIVATION' }] })
  await def.execute({ ...EXEC_ARGS, role: 'omd-agent-explore', tier: 'low' }, { agent: parent })
  expect(calls.activation).toHaveLength(1)
  const wire = JSON.stringify(calls.activation[0].prompt)
  expect(wire).toContain('<role_card>')
  expect(wire).toContain('ROLE BODY ACTIVATION')
  expect(wire).toContain('叶子执行者')
  expect(wire).toContain('OK-DELEGATE')
  expect(wire).not.toContain('先经 skill 工具')
})

test('A1：spec 扁平精确形状（provider/label/prompt/parent 同一引用/agentOptions/maxDepth/delivery/signal 全在顶层；无 request 嵌套）', async () => {
  const { def, calls, parent } = await setupTool()
  const out = await def.execute(EXEC_ARGS, { agent: parent })
  expect(out.ok).toBe(true)
  expect(calls.activation).toHaveLength(1)
  const spec = calls.activation[0]
  expect(spec.provider).toBe('spawn')
  expect(spec.label).toBe('探针')
  expect(spec.delivery).toBe('caller')
  expect(spec.prompt).toEqual([{ type: 'text', text: '只输出 OK-DELEGATE' }])
  expect(spec.parent).toBe(parent) // exact live 同一引用（startActivation 恒等校验）
  expect(spec.agentOptions).toEqual({ provider: 'glm', model: 'glm-5.3-flash' })
  expect(spec.maxDepth).toBe(1)
  expect(spec.signal).toBeInstanceOf(AbortSignal)
  expect(spec, '0.9.0 的 request:{} 嵌套是对 extends Omit 的误读，宿主读 spec.parent.id 会炸').not.toHaveProperty('request')
  expect(Object.keys(spec).sort()).toEqual(['agentOptions', 'delivery', 'label', 'maxDepth', 'parent', 'prompt', 'provider', 'signal'])
})

test('tierEffort × 扁平 spec：只配档位 → spec.agentOptions = { reasoningEffort }（provider/model 继承父会话）；未配置 → 无 agentOptions 键', async () => {
  const args = { description: '探针', prompt: '只输出 OK-DELEGATE', role: 'omd-agent-explore' }
  const off = await setupTool({ roles: [{ name: 'omd-agent-explore', tier: 'low' }] })
  await off.def.execute(args, { agent: off.parent })
  expect(off.calls.activation[0]).not.toHaveProperty('agentOptions')
  const on = await setupTool({ roles: [{ name: 'omd-agent-explore', tier: 'low' }], configRaw: { tierEffort: { low: 'low' } } })
  const out = await on.def.execute(args, { agent: on.parent })
  expect(on.calls.activation[0].agentOptions).toEqual({ reasoningEffort: 'low' })
  expect(on.calls.activation[0]).not.toHaveProperty('effort') // effort 走 agentOptions，不是 spec 顶层
  expect(out.effort).toBe('low')
})

test('A2：activation.result reject → 执行失败前缀 + dispose 恰一次', async () => {
  const { def, calls, parent } = await setupTool({ resultError: new Error('CONTINUATION_UNAVAILABLE: child lost') })
  await expect(def.execute(EXEC_ARGS, { agent: parent }))
    .rejects.toThrow(/^omd_delegate: 子代理执行失败: CONTINUATION_UNAVAILABLE: child lost$/)
  expect(calls.disposed).toBe(1)
})

test('A3：dispose 失败不吞子代理结果', async () => {
  const { def, calls, parent } = await setupTool({ disposeError: new Error('teardown boom') })
  const out = await def.execute(EXEC_ARGS, { agent: parent })
  expect(out.ok).toBe(true)
  expect(out.text).toBe('OK-DELEGATE')
  expect(calls.disposed).toBe(1)
})

test('A4：stopReason≠completed → 既有 diagnostic 呈面语义不变', async () => {
  const { def, parent } = await setupTool({ stopReason: 'error', diagnostic: 'child route rejected' })
  await expect(def.execute(EXEC_ARGS, { agent: parent }))
    .rejects.toThrow(/子代理异常结束 stopReason=error；diagnostic=child route rejected/)
})

test('A5：resolveMaxDepth 缺席（旧线形状）→ spec 省略 maxDepth', async () => {
  const { def, calls, parent } = await setupTool({ withResolveMaxDepth: false })
  const out = await def.execute(EXEC_ARGS, { agent: parent })
  expect(out.ok).toBe(true)
  expect(calls.activation[0]).not.toHaveProperty('maxDepth')
})

test('A6：startActivation reject → 启动失败前缀 + 原文透传（(a)-(d) 可判别）', async () => {
  const { def, parent } = await setupTool({ startError: new Error('UNAUTHORIZED: exact live parent required') })
  await expect(def.execute(EXEC_ARGS, { agent: parent }))
    .rejects.toThrow(/^omd_delegate: 子代理启动失败（startActivation）: UNAUTHORIZED: exact live parent required$/)
})

test('A7：exec.signal 缺席时 signal 兜底为 AbortController（spec 必填契约）', async () => {
  const { def, calls, parent } = await setupTool()
  await def.execute(EXEC_ARGS, { agent: parent }) // 无 signal 的 exec
  expect(calls.activation[0].signal).toBeInstanceOf(AbortSignal)
})
