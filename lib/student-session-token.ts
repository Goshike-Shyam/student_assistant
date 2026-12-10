import { createHmac, timingSafeEqual } from "node:crypto";
import type { StudentSessionPayload } from "./session-config";

const TOKEN_SEPARATOR = ".";

function getStudentSessionSecret(): string {
  const secret =
    process.env.STUDENT_SESSION_SECRET ??
    process.env.NEXTAUTH_SECRET ??
    process.env.TEACHER_SESSION_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error(
      "STUDENT_SESSION_SECRET must be configured with at least 32 characters",
    );
  }

  return secret;
}

export function signStudentSession(payload: StudentSessionPayload): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString(
    "base64url",
  );
  const signature = createHmac("sha256", getStudentSessionSecret())
    .update(encodedPayload)
    .digest("base64url");

  return `${encodedPayload}${TOKEN_SEPARATOR}${signature}`;
}

export function verifyStudentSession(
  token: string,
): StudentSessionPayload | null {
  const [encodedPayload, signature, extra] = token.split(TOKEN_SEPARATOR);
  if (!encodedPayload || !signature || extra !== undefined) return null;

  const expectedSignature = createHmac("sha256", getStudentSessionSecret())
    .update(encodedPayload)
    .digest();
  const providedSignature = Buffer.from(signature, "base64url");

  if (
    providedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(providedSignature, expectedSignature)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as Partial<StudentSessionPayload>;

    if (
      typeof payload.userId !== "string" ||
      payload.role !== "STUDENT" ||
      typeof payload.board !== "string" ||
      typeof payload.exp !== "number" ||
      payload.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    return {
      userId: payload.userId,
      role: "STUDENT",
      board: payload.board,
      exp: payload.exp,
      ...(typeof payload.iat === "number" ? { iat: payload.iat } : {}),
      trialEndsAt: payload.trialEndsAt,
      subscriptionStatus: payload.subscriptionStatus,
    };
  } catch {
    return null;
  }
}
