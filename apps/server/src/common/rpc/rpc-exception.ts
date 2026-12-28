import { HttpException, HttpStatus } from '@nestjs/common';
import { RpcErrorCode } from './error-codes.js';

/** 带业务错误码的 RpcException：HTTP 状态码保持语义，body.code 给业务用 */
export class RpcException extends HttpException {
  readonly code: RpcErrorCode;

  constructor(
    code: RpcErrorCode,
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    data?: unknown,
  ) {
    super(
      {
        code,
        message,
        ...(data === undefined ? {} : { data }),
      },
      status,
    );
    this.code = code;
  }
}
