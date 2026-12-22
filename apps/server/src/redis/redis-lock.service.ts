import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';

const RELEASE_LOCK_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
else
  return 0
end
`;

@Injectable()
export class RedisLockService implements OnModuleDestroy {
  private readonly redis: Redis;

  constructor() {
    this.redis = new Redis(
      process.env.REDIS_URL ?? 'redis://127.0.0.1:6379',
    );
  }

  /**
   * 加锁：SET key token PX ttl NX
   * 成功返回 token，失败返回 null
   */
  async acquire(key: string, ttlMs: number): Promise<string | null> {
    const token = randomUUID();
    const result = await this.redis.set(key, token, 'PX', ttlMs, 'NX');
    return result === 'OK' ? token : null;
  }

  /**
   * 释放锁：Lua compare-and-delete，只有值等于 token 才删除
   * 返回是否成功删除
   */
  async release(key: string, token: string): Promise<boolean> {
    const deleted = await this.redis.eval(RELEASE_LOCK_LUA, 1, key, token);
    return deleted === 1;
  }

  async onModuleDestroy() {
    await this.redis.quit();
  }
}
