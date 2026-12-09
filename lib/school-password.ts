import { randomInt } from 'node:crypto'
import bcrypt from 'bcryptjs'

const PASSWORD_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'

export function generateSchoolTemporaryPassword(): string {
  return Array.from({ length: 8 }, () => PASSWORD_CHARS[randomInt(PASSWORD_CHARS.length)]).join('')
}

export function hashSchoolPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12)
}
