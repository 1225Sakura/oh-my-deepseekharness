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
    if (/^0\.2\.[1-9]/.test(version)) {
      // dsh >=0.2.1 线（含 0.2.2-rc.5 实装）：activation 形状；list() 从未存在
      expect(shape, detail).toEqual({ hasStart: false, hasStartActivation: true, hasGetProvider: true, hasResolveMaxDepth: true, hasList: false })
      expect(detectStartApi(rt.prototype)).toBe('activation')
    } else if (/^0\.(1\.|2\.0)/.test(version)) {
      // 旧线：仓内无实测环境，只钉可判定的两点——legacy 判定与 list() 不存在
      expect(detectStartApi(rt.prototype), '旧线 ' + version + ' 应判 legacy').toBe('legacy')
      expect(shape.hasList, 'list() 从未是宿主 API').toBe(false)
    } else {
      throw new Error('未建档的 dsh-subagent 线别 ' + version + '——契约测试不猜形状，先更新本断言集（' + detail + '）')
    }
  })
})

// ---- detectStartApi 纯单元（形状判别三态 + 新错误串钉死 (c) 支可判别性）----
test('detectStartApi：startActivation 优先于 start（双在场=新线）', () => {
  expect(detectStartApi({ startActivation() {}, start() {} })).toBe('activation')
  expect(detectStartApi({ startActivation() {} })).toBe('activation')
  expect(detectStartApi({ start() {} })).toBe('legacy')
})

test('detectStartApi：俱缺抛形状不兼容串（替代旧 :115 误导串——与 unavailable 串可判别）', () => {
  expect(() => detectStartApi({})).toThrow(/无兼容派发 API（startActivation\/start 均缺席/)
  expect(() => detectStartApi(undefined)).toThrow(/无兼容派发 API/)
  expect(() => detectStartApi({})).not.toThrow(/宿主未挂载 subagent 缝/)
})
