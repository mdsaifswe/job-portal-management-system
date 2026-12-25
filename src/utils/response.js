export function sendSuccess(res, { statusCode = 200, message = 'OK', data = null, meta = null } = {}) {
  const payload = { success: true, message };
  if (data !== null) {
    payload.data = data;
  }
  if (meta !== null) {
    payload.meta = meta;
  }
  return res.status(statusCode).json(payload);
}

export function buildPaginationMeta({ page, limit, total }) {
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1
  };
}
