// lib/projection/definition.js
// omdActivity 的 ProjectionDefinition（@deepseek-ai/dsh-session-projection lib/types/index.d.ts:62-112）。
// 注册是可选的：会话投影注册表缺席的组合（非会话宿主）里 omd 照常加载——接线见 lib/index.js。
// stateVersion：状态字段或折叠语义变化时递增（可选新增字段、且旧检查点后缀重放与全量重放等价时可不动）。
import { initialState, apply, view } from './activity.js';
import { activityStateSchema, activityViewSchema } from './schema.js';

export const ACTIVITY_KEY = 'omdActivity';
export const ACTIVITY_STATE_VERSION = 1;

export function activityProjectionDefinition() {
  return {
    key: ACTIVITY_KEY,
    stateSchema: activityStateSchema,
    stateVersion: ACTIVITY_STATE_VERSION,
    init: () => initialState(),
    apply,
    wire: { viewSchema: activityViewSchema, view, summary: false }, // summary:false——逐会话的活动明细不进会话摘要
  };
}
