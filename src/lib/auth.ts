import crypto from "node:crypto";
import { cookies } from "next/headers";

const COOKIE_NAME = "comfy_creator_session";

function expectedPassword() {
  return process.env.APP_PASSWORD?.trim() || "studio";
}

function sessionSecret() {
  return process.env.APP_SESSION_SECRET?.trim() || "local-dev-session-secret";
}

function sessionToken() {
  return crypto
    .createHash("sha256")
    .update(`${expectedPassword()}::${sessionSecret()}`)
    .digest("hex");
}

export async function isAuthenticated() {
  const cookieStore = await cookies();
  return cookieStore.get(COOKIE_NAME)?.value === sessionToken();
}

export async function createSession() {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, sessionToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

export function validatePassword(password: string) {
  return password === expectedPassword();
}
