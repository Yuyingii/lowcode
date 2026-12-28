/** 业务错误码：0 = 成功；非 0 按模块分段（case by case） */
export enum RpcErrorCode {
  OK = 0,

  /** 通用参数 / 请求错误 */
  INVALID_PARAMS = 1001,
  SCHEMA_INVALID = 1002,

  /** 404 类 */
  NOT_FOUND = 2000,
  PAGE_NOT_FOUND = 2001,
  PAGE_VERSION_NOT_FOUND = 2002,
  MATERIAL_NOT_FOUND = 2003,
  PUBLISH_TASK_NOT_FOUND = 2004,
  PUBLISH_NOT_FOUND = 2005,
  ARTIFACT_NOT_FOUND = 2006,

  /** 状态冲突类 */
  CONFLICT = 3000,
  PUBLISH_IN_PROGRESS = 3001,

  /** 外部依赖 / 服务不可用 */
  SERVICE_UNAVAILABLE = 4000,
  LLM_NOT_CONFIGURED = 4001,

  /** 未知内部错误 */
  INTERNAL_ERROR = 5000,
}
