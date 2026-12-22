import { Module } from '@nestjs/common';
import { RedisLockService } from './redis-lock.service.js';

@Module({
  providers: [RedisLockService],
  exports: [RedisLockService],
})
export class RedisModule {}
