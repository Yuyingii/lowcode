import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { map, type Observable } from 'rxjs';
import { RpcErrorCode } from './error-codes.js';

/** 统一成功响应：{ code: 0, message: 'ok', data } */
@Injectable()
export class RpcResponseInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next
      .handle()
      .pipe(map((data) => ({ code: RpcErrorCode.OK, message: 'ok', data: data ?? null })));
  }
}
