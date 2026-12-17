// tests/lib/delegate-contract.test.js
// 真实形状契约（ralplan-dsh-021-compat D4）：对**已安装宿主树**里那份 @deepseek-ai/dsh-subagent 的
// SubagentRuntime.prototype 做 line-aware 断言——stub 假绿的解药。
// 2026-12-03 评审修正：旧版 import('@deepseek-ai/dsh-subagent') 在仓内因依赖不全而抛错，被 catch 吞成「不可解析——显式 skip」，
// 于是本文件从未真正跑过；且期望集 hasList:true 固化了幻觉（宿主原型无 list）。现改经 host-oracle 加载宿主树那份，
// 宿主缺席默认红（OMD_HOST_ORACLE=skip 可跳），期望按 0.2.2 实装原型写。
import { test, expect, describe } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadV4Oracle, loadHostModule } from '../helpers/host-oracle.mjs'
import { detectStartApi } from '../../lib/delegate.js'
import semver from 'semver'

const oracle = await loadV4Oracle()

describe.skipIf(oracle.skip)('契约：已安装宿主 dsh-subagent 的运行时形状 ↔ detectStartApi 判定（line-aware，意外形状硬失败）', () => {
  test('宿主树真模块加载 + 原型形状 + 版本线判定', async () => {
    const mod = await loadHostModule(oracle.root, 'dsh-subagent')
    const rt = mod.SubagentRuntime ?? mod.default
    expect(rt?.prototype, 'SubagentRuntime 导出缺席').toBeTruthy()
    const version = JSON.parse(readFileSync(join(oracle.seams, 'dsh-subagent', 'package.json'), 'utf8')).version
    const proto = Object.getOwnPropertyNames(rt.prototype)
    const shape = {
      hasStart: proto.includes('start'),
      hasStartActivation: proto.includes('startActivation'),
      hasGetProvider: proto.includes('getProvider'),
      hasResolveMaxDepth: proto.includes('resolveMaxDepth'),
      hasList: proto.includes('list'),
    }
    const detail = 'dsh-subagent ' + version + ' 原型=[' + proto.join(',') + ']'
    // engines 下限 ≥0.2.2-rc.1：唯一受支持的线 = activation 形状（legacy start 回退已退役）
    expect(semver.satisfies(version, '>=0.2.2-rc.1 <0.3.0-0 || >=0.3.0-rc.3 <0.4.0-0', { includePrerelease: true }), '宿主线 ' + version + ' 不在 engines 范围内').toBe(true) // 与 package.json 同口径（0.2.10 等双位次版本不会被误判）
    expect(shape, 'dsh-subagent ' + version + ' 期望 activation 形状，实测原型=[' + proto.join(',') + ']')
      .toEqual({ hasStart: false, hasStartActivation: true, hasGetProvider: true, hasResolveMaxDepth: true, hasList: false })
    expect(detectStartApi(rt.prototype)).toBe('activation')
  })
})

// ---- detectStartApi 纯单元（只认 startActivation；legacy start 不再被接受）----
test('detectStartApi：有 startActivation → activation；只有 legacy start 或俱缺 → 抛形状不兼容串', () => {
  expect(detectStartApi({ startActivation() {}, start() {} })).toBe('activation')
  expect(() => detectStartApi({ start() {} })).toThrow(/无兼容派发 API（startActivation 缺席/)
  expect(() => detectStartApi({})).toThrow(/无兼容派发 API（startActivation 缺席/)
})

test('detectStartApi：错误串与 unavailable 串可判别（不冒充「宿主未挂载 subagent 缝」）', () => {
  expect(() => detectStartApi({})).not.toThrow(/宿主未挂载 subagent 缝/)
})
