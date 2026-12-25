import { Router } from 'express';
import { authRateLimiter } from '../../middleware/rateLimiter.js';
import { validate } from '../../middleware/validate.js';
import { loginSchema, registerSchema } from '../../validators/auth.validator.js';
import { login, register } from './auth.controller.js';

const router = Router();

router.post('/register', authRateLimiter, validate({ body: registerSchema }), register);
router.post('/login', authRateLimiter, validate({ body: loginSchema }), login);

export default router;
