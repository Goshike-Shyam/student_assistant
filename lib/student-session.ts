import { cookies } from "next/headers";
import { COOKIE_NAMES, type StudentSessionPayload } from "@/lib/session-config";
import { verifyStudentSession } from "./student-session-token";
import { isSessionRevoked } from "@/lib/session-revocation";

export {
  signStudentSession,
  verifyStudentSession,
} from "./student-session-token";

export async function getStudentSession(): Promise<StudentSessionPayload | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE_NAMES.student)?.value;
  const payload = token ? verifyStudentSession(token) : null;
  if (!payload || await isSessionRevoked("user", payload.userId, payload.iat)) return null;
  return payload;
}

export async function clearStudentSession(): Promise<void> {
  const jar = await cookies();
  jar.delete(COOKIE_NAMES.student);
}
