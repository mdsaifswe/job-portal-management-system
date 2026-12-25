import { asyncHandler } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import { loginUser, registerUser } from './auth.service.js';

export const register = asyncHandler(async (req, res) => {
  const result = await registerUser(req.validatedBody);
  return sendSuccess(res, {
    statusCode: 201,
    message: 'User registered successfully.',
    data: result
  });
});

export const login = asyncHandler(async (req, res) => {
  const result = await loginUser(req.validatedBody);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Login successful.',
    data: result
  });
});
