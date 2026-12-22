import { beforeEach, describe, expect, it, vi } from 'vitest';

const redisMocks = vi.hoisted(() => ({
  set: vi.fn(),
  eval: vi.fn(),
  quit: vi.fn(),
}));

vi.mock('ioredis', () => ({
  Redis: class {
    set = redisMocks.set;
    eval = redisMocks.eval;
    quit = redisMocks.quit;
  },
}));

import { RedisLockService } from './redis-lock.service.js';

describe('RedisLockService', () => {
  let service: RedisLockService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new RedisLockService();
  });

  it('acquire 成功时返回随机 token', async () => {
    redisMocks.set.mockResolvedValue('OK');

    const token = await service.acquire('lock:key', 30_000);

    expect(token).toEqual(expect.any(String));
    expect(redisMocks.set).toHaveBeenCalledWith(
      'lock:key',
      token,
      'PX',
      30_000,
      'NX',
    );
  });

  it('acquire 失败时返回 null', async () => {
    redisMocks.set.mockResolvedValue(null);

    await expect(service.acquire('lock:key', 30_000)).resolves.toBeNull();
  });

  it('release 使用 Lua 校验 token 后删除', async () => {
    redisMocks.eval.mockResolvedValue(1);

    await expect(service.release('lock:key', 'token-1')).resolves.toBe(true);
    expect(redisMocks.eval).toHaveBeenCalledWith(
      expect.stringContaining('redis.call'),
      1,
      'lock:key',
      'token-1',
    );
  });

  it('release token 不匹配时返回 false', async () => {
    redisMocks.eval.mockResolvedValue(0);

    await expect(service.release('lock:key', 'token-1')).resolves.toBe(false);
  });

  it('模块销毁时关闭连接', async () => {
    redisMocks.quit.mockResolvedValue('OK');

    await service.onModuleDestroy();

    expect(redisMocks.quit).toHaveBeenCalledTimes(1);
  });
});
