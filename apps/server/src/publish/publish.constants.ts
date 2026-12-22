export const PUBLISH_QUEUE = 'publish';

/** Redis 锁 key 前缀：lock:publish:page:{pageId} */
export const PUBLISH_LOCK_PREFIX = 'lock:publish:page:';

/** 锁的 TTL（毫秒）。只保护「创建任务」这段临界区 */
export const PUBLISH_LOCK_TTL_MS = 10_000;

/** 卡在 building 超过这个时长，认为任务已经卡死，补偿扫描时标记失败 */
export const STALE_BUILDING_MS = 2 * 60 * 1000;
