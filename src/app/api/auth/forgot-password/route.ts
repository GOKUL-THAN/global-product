import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { generateResetToken, hashResetToken } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { forgotPasswordSchema } from "@/lib/validations";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const GENERIC_MESSAGE =
    "If an account exists for this email, a reset link has been sent.";

  try {
    const body = await request.json();
    const parsed = forgotPasswordSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ message: GENERIC_MESSAGE });
    }

    const { email } = parsed.data;

    try {
      const user = await prisma.user.findUnique({
        where: { email },
        select: { id: true, email: true, firstName: true },
      });

      if (user) {
        const resetToken = generateResetToken();
        const resetExpiry = new Date(Date.now() + 60 * 60 * 1000);

        await prisma.user.update({
          where: { id: user.id },
          data: { resetToken: hashResetToken(resetToken), resetExpiry },
        });

        await recordAudit({ request, userId: user.id, action: "PASSWORD_RESET_REQUESTED", entity: "User", entityId: user.id });

        const appUrl =
          process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
        const resetLink = `${appUrl}/reset-password?token=${resetToken}`;

        if (process.env.NODE_ENV === "development") {
          console.log(
            `[Dev] Password reset link for ${user.email}: ${resetLink}`,
          );
          return NextResponse.json({
            message: GENERIC_MESSAGE,
            devResetUrl: resetLink,
          });
        }
        // Production: add your SMTP/email service call here
      }
    } catch (dbErr) {
      console.error("[ForgotPassword] DB error:", dbErr);
    }

    return NextResponse.json({ message: GENERIC_MESSAGE });
  } catch {
    return NextResponse.json({ message: GENERIC_MESSAGE });
  }
}