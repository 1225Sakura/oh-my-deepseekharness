// vitest.config.js
import { defineConfig } from 'vitest/config'
// testTimeout 20s（默认 5s）：仓内多条静态门禁要读上百个技能文件或做 35×81 抽样（context-budget / glossary-rename / routing），
// 单跑 100–700ms，但开发机常驻 dsh web 等负载、三套 vitest 并发时会被 CPU 饿死到 5s 以上而假红（2026-12-09 实测）。
// 真实挂起仍会在 20s 变红；不掩盖任何逻辑断言。
export default defineConfig({ test: { include: ['tests/**/*.test.js'], testTimeout: 20_000 } })
