"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  CASE_STUDIES_COOKIE,
  createCaseStudiesToken,
  verifyCaseStudiesPassword,
} from "@/lib/auth/case-studies";
import { env } from "@/lib/env";

export type LoginState = { error?: string };

export async function loginAction(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  if (!env.ENABLE_CASE_STUDIES_AUTH) {
    redirect("/");
  }

  const password = formData.get("password");
  if (typeof password !== "string" || !password) {
    return { error: "Password is required." };
  }

  if (!verifyCaseStudiesPassword(password)) {
    return { error: "Incorrect password." };
  }

  const token = await createCaseStudiesToken();
  const cookieStore = await cookies();
  cookieStore.set(CASE_STUDIES_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  redirect("/case-studies/rms");
}
