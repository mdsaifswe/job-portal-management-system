import { AppError } from '../utils/errors.js';

export function validate({ body, params, query }) {
  return (req, _res, next) => {
    const errors = [];

    if (params) {
      const parsed = params.safeParse(req.params);
      if (!parsed.success) {
        errors.push(...formatZodErrors(parsed.error, 'params'));
      } else {
        req.validatedParams = parsed.data;
      }
    }

    if (query) {
      const parsed = query.safeParse(req.query);
      if (!parsed.success) {
        errors.push(...formatZodErrors(parsed.error, 'query'));
      } else {
        req.validatedQuery = parsed.data;
      }
    }

    if (body) {
      const parsed = body.safeParse(req.body);
      if (!parsed.success) {
        errors.push(...formatZodErrors(parsed.error, 'body'));
      } else {
        req.validatedBody = parsed.data;
      }
    }

    if (errors.length > 0) {
      return next(new AppError('Validation failed.', 422, 'VALIDATION_ERROR', errors));
    }

    return next();
  };
}

function formatZodErrors(zodError, location) {
  return zodError.issues.map((issue) => ({
    location,
    field: issue.path.join('.') || location,
    message: issue.message
  }));
}
