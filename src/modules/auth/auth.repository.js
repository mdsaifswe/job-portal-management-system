import { prisma } from '../../config/prisma.js';

export const safeUserSelect = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  companyName: true,
  createdAt: true,
  updatedAt: true
};

export function findUserByEmail(email) {
  return prisma.user.findUnique({
    where: { email }
  });
}

export function createUser(data) {
  return prisma.user.create({
    data: {
      email: data.email,
      passwordHash: data.passwordHash,
      fullName: data.fullName,
      role: data.role,
      companyName: data.companyName ?? null
    },
    select: safeUserSelect
  });
}
