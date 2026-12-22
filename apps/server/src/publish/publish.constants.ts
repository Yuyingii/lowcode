export const PUBLISH_QUEUE = 'publish';

/** Redis 锁 key 前缀：lock:publish:page:{pageId} */
export const PUBLISH_LOCK_PREFIX = 'lock:publish:page:';

/** 锁的 TTL（毫秒）。只保护「创建任务」这段临界区 */
export const PUBLISH_LOCK_TTL_MS = 30_000;

/** 卡在 pending 超过这个时长，认为入队/消费异常，补偿扫描重新入队 */
export const STALE_PENDING_MS = 60 * 1000;

/** 卡在 building 超过这个时长，认为 worker 已卡死，补偿扫描重置并重新入队 */
export const STALE_BUILDING_MS = 5 * 60 * 1000;

/** 卡在 uploaded 超过这个时长，认为最后切指针阶段中断，补偿扫描补 finalize */
export const STALE_UPLOADED_MS = 2 * 60 * 1000;

/** 单个任务最多被补偿重建次数，超过后标记 failed */
export const MAX_RECOVERIES = 3;
