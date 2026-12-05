import { expect, test } from "@playwright/test";
import {
  signStudentSession,
  verifyStudentSession,
} from "../lib/student-session-token";

const TEST_SECRET = "school-project-student-session-test-secret";

test.beforeEach(() => {
  process.env.STUDENT_SESSION_SECRET = TEST_SECRET;
});

test("student sessions verify signed claims and reject tampering", () => {
  const payload = {
    userId: "student-a",
    role: "STUDENT" as const,
    board: "CBSE",
    exp: Math.floor(Date.now() / 1000) + 60,
  };
  const token = signStudentSession(payload);

  expect(verifyStudentSession(token)).toMatchObject(payload);

  const [encodedPayload, signature] = token.split(".");
  const forgedPayload = Buffer.from(
    JSON.stringify({ ...payload, userId: "student-b" }),
  ).toString("base64url");

  expect(verifyStudentSession(`${forgedPayload}.${signature}`)).toBeNull();
  expect(verifyStudentSession(JSON.stringify(payload))).toBeNull();
});

test("student sessions reject expired claims", () => {
  const token = signStudentSession({
    userId: "student-a",
    role: "STUDENT",
    board: "CBSE",
    exp: Math.floor(Date.now() / 1000) - 1,
  });

  expect(verifyStudentSession(token)).toBeNull();
});
