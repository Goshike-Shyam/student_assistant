import { cookies } from "next/headers";
import { COOKIE_NAMES, type StudentSessionPayload } from "@/lib/session-config";
import { verifyStudentSession } from "./student-session-token";

export {
  signStudentSession,
  verifyStudentSession,
} from "./student-session-token";

export async function getStudentSession(): Promise<StudentSessionPayload | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE_NAMES.student)?.value;
  return token ? verifyStudentSession(token) : null;
}
