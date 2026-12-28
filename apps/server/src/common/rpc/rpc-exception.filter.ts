import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { RpcErrorCode } from './error-codes.js';
import { RpcException } from './rpc-exception.js';

interface RpcErrorBody {
  code: number;
  message: string;
  data?: unknown;
}

@Catch()
export class RpcExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(RpcExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const { status, body } = this.toErrorResponse(exception);

    if (status >= 500) {
      const detail =
        exception instanceof Error ? exception.stack ?? exception.message : String(exception);
      this.logger.error(`${request.method} ${request.url} -> ${status} ${body.message}`, detail);
    }

    response.status(status).json(body);
  }

  private toErrorResponse(exception: unknown): {
    status: number;
    body: RpcErrorBody;
  } {
    if (exception instanceof RpcException) {
      const res = exception.getResponse() as any;
      return {
        status: exception.getStatus(),
        body: {
          code: res.code,
          message: res.message,
          ...(res.data !== undefined ? { data: res.data } : {}),
        },
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const res = exception.getResponse() as any;
      const rawMessage =
        typeof res === 'string' ? res : res?.message ?? exception.message;
      const message = Array.isArray(rawMessage)
        ? rawMessage.join('; ')
        : String(rawMessage);

      if (status === HttpStatus.BAD_REQUEST) {
        const schemaErrors =
          res && typeof res === 'object' && Array.isArray(res.errors)
            ? res.errors
            : undefined;
        return {
          status,
          body: {
            code: schemaErrors
              ? RpcErrorCode.SCHEMA_INVALID
              : RpcErrorCode.INVALID_PARAMS,
            message,
            ...(schemaErrors
              ? { data: { errors: schemaErrors } }
              : Array.isArray(rawMessage)
                ? { data: { errors: rawMessage } }
                : {}),
          },
        };
      }

      const codeByStatus: Record<number, RpcErrorCode> = {
        [HttpStatus.NOT_FOUND]: RpcErrorCode.NOT_FOUND,
        [HttpStatus.CONFLICT]: RpcErrorCode.CONFLICT,
        [HttpStatus.SERVICE_UNAVAILABLE]: RpcErrorCode.SERVICE_UNAVAILABLE,
      };
      return {
        status,
        body: {
          code: codeByStatus[status] ?? RpcErrorCode.INTERNAL_ERROR,
          message,
          ...(res && typeof res === 'object' && res.data !== undefined
            ? { data: res.data }
            : {}),
        },
      };
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: {
        code: RpcErrorCode.INTERNAL_ERROR,
        message: 'Internal server error',
      },
    };
  }
}
