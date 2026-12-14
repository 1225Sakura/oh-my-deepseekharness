// lib/projection/schema.js
// omdActivity 投影的 zod schema（注册表契约要求 ProjectionDefinition 带 stateSchema / wire.viewSchema，都是 ZodType）。
// zod 是 omd 既有依赖（package.json dependencies ^4.6.5）——注册表只在恢复落盘状态与出站前各调一次 .parse()。
// 长度上界由折叠保证（activity.js LIMITS），schema 不卡长度：以后收紧上限时旧的检查点仍可读。
import { z } from 'zod';

const nullableStr = z.string().nullable();

export const callCountsSchema = z.object({ files: z.number(), shell: z.number(), omd: z.number(), web: z.number(), other: z.number() });

export const turnBucketSchema = z.object({
  turn: z.number(),
  start: z.number().nullable(),
  end: z.number().nullable(),
  endKind: nullableStr,
  steps: z.number(),
  calls: callCountsSchema,
  errors: z.number(),
  dispatches: z.number(),
  compactions: z.number(),
  approvals: z.number(),
  retries: z.number(),
  skills: z.number(),
});

/** recent 项的固定键集（activity.js note()）：type 由 t 区分，其余字段按事件种类取值或为 null。 */
export const recentItemSchema = z.object({
  t: z.enum(['dispatch', 'skill', 'error', 'end', 'compaction', 'approval', 'retry', 'cmd']),
  at: z.number().nullable(),
  turn: z.number().nullable(),
  step: z.number().nullable(),
  name: nullableStr,
  kind: nullableStr,
  tier: nullableStr,
  role: nullableStr,
  label: nullableStr,
  n: z.number().nullable(),
});

export const activityStateSchema = z.object({
  v: z.literal(1),
  turns: z.array(turnBucketSchema),
  recent: z.array(recentItemSchema),
  skills: z.array(z.object({ name: z.string(), n: z.number(), lastAt: z.number().nullable() })),
  pending: z.array(z.tuple([z.string(), z.string()])), // callId → 工具名，供 tool/result 关联
  totals: z.object({ calls: z.number(), errors: z.number(), dispatches: z.number() }),
});

/** 出站视图：不带 pending（内部关联用的账本不下发）。 */
export const activityViewSchema = z.object({
  turns: z.array(turnBucketSchema),
  recent: z.array(recentItemSchema),
  skills: z.array(z.object({ name: z.string(), n: z.number(), lastAt: z.number().nullable() })),
  totals: z.object({ calls: z.number(), errors: z.number(), dispatches: z.number() }),
});
