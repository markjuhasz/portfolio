import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { timingSafeEqual } from "crypto";
import { env } from "@/lib/env";

export const CASE_STUDIES_COOKIE = "case-studies-auth";

function getSecret() {
  const secret = env.CASE_STUDIES_SECRET;
  if (!secret) {
    throw new Error("CASE_STUDIES_SECRET is not configured");
  }
  return new TextEncoder().encode(secret);
}

export async function createCaseStudiesToken(): Promise<string> {
  return new SignJWT({ access: "case-studies" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getSecret());
}

export async function verifyCaseStudiesToken(
  token: string,
): Promise<boolean> {
  try {
    await jwtVerify(token, getSecret());
    return true;
  } catch {
    return false;
  }
}

export function verifyCaseStudiesPassword(password: string): boolean {
  const expected = env.CASE_STUDIES_PASSWORD;
  if (!expected) return false;

  const a = Buffer.from(password, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function isCaseStudiesAuthenticated(): Promise<boolean> {
  if (!env.ENABLE_CASE_STUDIES_AUTH) return true;

  const cookieStore = await cookies();
  const token = cookieStore.get(CASE_STUDIES_COOKIE)?.value;
  if (!token) return false;
  return verifyCaseStudiesToken(token);
}

export async function requireCaseStudiesAccess(): Promise<void> {
  if (!env.ENABLE_CASE_STUDIES_AUTH) return;

  const ok = await isCaseStudiesAuthenticated();
  if (!ok) {
    redirect("/case-studies/login");
  }
}
