import { Inject, Injectable } from '@nestjs/common';
import type { UserResponseDto } from '@semcache/shared-dtos';
import { UserRole } from '@semcache/shared-types';
import { asc, eq } from 'drizzle-orm';
import { type AuthDatabase, DRIZZLE } from '../db/database.module';
import { type UserRecord, users } from '../db/schema';

export function normalizeEmail(email: string): string {
  return email.trim().normalize('NFC').toLowerCase();
}

export function toUserResponseDto(record: UserRecord): UserResponseDto {
  return {
    id: record.id,
    email: record.email,
    role: record.role as UserRole,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

/**
 * Only `UserResponseDto` objects leave this repository: password hashes stay inside
 * except for explicit credential verification (`findCredentials`).
 */
@Injectable()
export class UsersRepository {
  constructor(@Inject(DRIZZLE) private readonly db: AuthDatabase) {}

  async create(
    email: string,
    options: { passwordHash: string; role?: UserRole },
  ): Promise<UserResponseDto> {
    const [created] = await this.db
      .insert(users)
      .values({
        email: normalizeEmail(email),
        passwordHash: options.passwordHash,
        role: options.role ?? UserRole.CUSTOMER,
      })
      .returning();

    if (!created) {
      throw new Error('Failed to insert user record');
    }
    return toUserResponseDto(created);
  }

  async findById(id: string): Promise<UserResponseDto | null> {
    const [record] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    return record ? toUserResponseDto(record) : null;
  }

  async findByEmail(email: string): Promise<UserResponseDto | null> {
    const [record] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, normalizeEmail(email)))
      .limit(1);
    return record ? toUserResponseDto(record) : null;
  }

  /** For password sign-in only. */
  async findCredentials(
    email: string,
  ): Promise<{ user: UserResponseDto; passwordHash: string } | null> {
    const [record] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, normalizeEmail(email)))
      .limit(1);
    if (!record) {
      return null;
    }
    return {
      user: toUserResponseDto(record),
      passwordHash: record.passwordHash,
    };
  }

  async findAll(): Promise<UserResponseDto[]> {
    const rows = await this.db.select().from(users).orderBy(asc(users.createdAt));
    return rows.map(toUserResponseDto);
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.db
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, id));
  }

  async updateProfile(
    id: string,
    data: { email?: string; passwordHash?: string },
  ): Promise<UserResponseDto | null> {
    const [updated] = await this.db
      .update(users)
      .set({
        updatedAt: new Date(),
        email: data.email !== undefined ? normalizeEmail(data.email) : undefined,
        passwordHash: data.passwordHash,
      })
      .where(eq(users.id, id))
      .returning();
    return updated ? toUserResponseDto(updated) : null;
  }
}
