import { Prisma } from '@prisma/client';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, 'NOT_FOUND'));
}

export function errorHandler(err, req, res, _next) {
  let statusCode = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'An unexpected internal error occurred.';
  let details = null;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    code = err.code;
    message = err.message;
    details = err.details;
  } else if (err?.type === 'entity.parse.failed') {
    statusCode = 400;
    code = 'INVALID_JSON';
    message = 'Malformed JSON request body.';
  } else if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      statusCode = 409;
      code = 'CONFLICT';
      message = 'A record with the provided unique value already exists.';
    } else if (err.code === 'P2025') {
      statusCode = 404;
      code = 'NOT_FOUND';
      message = 'The requested resource was not found.';
    } else if (err.code === 'P2003') {
      statusCode = 409;
      code = 'CONSTRAINT_VIOLATION';
      message = 'Operation violates a related record constraint.';
    } else if (err.code === 'P2004') {
      statusCode = 400;
      code = 'CHECK_CONSTRAINT_VIOLATION';
      message = 'The provided data violates database integrity constraints.';
    } else {
      statusCode = 400;
      code = 'DATABASE_ERROR';
      message = 'Database request could not be completed.';
    }
  } else if (err instanceof Prisma.PrismaClientValidationError) {
    statusCode = 400;
    code = 'INVALID_QUERY';
    message = 'Invalid request data.';
  }

  if (statusCode >= 500) {
    logger.error('Unhandled server error', {
      method: req.method,
      path: req.originalUrl,
      errorName: err?.name,
      errorMessage: err?.message,
      ...(env.isProduction ? {} : { stack: err?.stack })
    });
  }

  const response = {
    success: false,
    error: {
      code,
      message,
      ...(details ? { details } : {})
    }
  };

  return res.status(statusCode).json(response);
}
