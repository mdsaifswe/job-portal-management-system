import bcrypt from 'bcrypt';
import { ROLES } from '../../config/constants.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';
import { signAccessToken } from '../../utils/jwt.js';
import { createUser, findUserByEmail } from './auth.repository.js';

export async function registerUser(input) {
  const existing = await findUserByEmail(input.email);
  if (existing) {
    throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
  }

  const passwordHash = await bcrypt.hash(input.password, env.bcryptSaltRounds);

  const user = await createUser({
    email: input.email,
    passwordHash,
    fullName: input.fullName,
    role: input.role,
    companyName: input.role === ROLES.EMPLOYER ? input.companyName : null
  });

  const token = signAccessToken(user);
  return { user, token };
}

export async function loginUser(input) {
  const user = await findUserByEmail(input.email);
  if (!user) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);
  if (!passwordMatches) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  const safeUser = {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    companyName: user.companyName,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };

  const token = signAccessToken(safeUser);
  return { user: safeUser, token };
}
