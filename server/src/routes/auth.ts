import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { supabaseAdmin } from "../services/supabase.js";
import { AppError } from "../middleware/errors.js";

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  displayName: z.string().max(80).optional(),
  whatsappNumber: z.string().max(15).optional().nullable(),
});

// POST /api/auth/login — Proxy Supabase email/password sign-in (helps when mobile ISP DNS blocks supabase.co)
authRouter.post("/login", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = loginSchema.parse(req.body);
    const { data, error } = await supabaseAdmin.auth.signInWithPassword({
      email: body.email.trim(),
      password: body.password,
    });

    if (error && error.message.toLowerCase().includes("email not confirmed")) {
      // Auto-confirm unconfirmed accounts (mobile app has no localhost:3000 redirect handler)
      const { data: listData } = await supabaseAdmin.auth.admin.listUsers({ perPage: 200 });
      const targetUser = listData?.users?.find(
        (u) => u.email?.toLowerCase() === body.email.trim().toLowerCase()
      );
      if (targetUser) {
        await supabaseAdmin.auth.admin.updateUserById(targetUser.id, { email_confirm: true });
        const retry = await supabaseAdmin.auth.signInWithPassword({
          email: body.email.trim(),
          password: body.password,
        });
        if (!retry.error && retry.data.session) {
          res.json({
            session: {
              access_token: retry.data.session.access_token,
              refresh_token: retry.data.session.refresh_token,
            },
            user: retry.data.user,
          });
          return;
        }
      }
    }

    if (error || !data.session) {
      throw new AppError({
        code: "AUTH_FAILED",
        statusCode: 401,
        message: error?.message || "Invalid email or password",
      });
    }

    res.json({
      session: {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      },
      user: data.user,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/signup — Create and auto-confirm account immediately (no broken localhost:3000 email link)
authRouter.post("/signup", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = signupSchema.parse(req.body);
    const email = body.email.trim();
    const displayName = body.displayName?.trim() || "Agent";

    const { data: createdData, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password: body.password,
      email_confirm: true,
      user_metadata: {
        display_name: displayName,
      },
    });

    if (createError) {
      throw new AppError({
        code: "SIGNUP_FAILED",
        statusCode: 400,
        message: createError.message,
      });
    }

    if (createdData.user) {
      await supabaseAdmin
        .from("profiles")
        .update({
          display_name: displayName,
          whatsapp_number: body.whatsappNumber?.trim() || null,
        })
        .eq("agent_id", createdData.user.id);
    }

    // Immediately sign in to return a live session
    const { data: signInData, error: signInError } = await supabaseAdmin.auth.signInWithPassword({
      email,
      password: body.password,
    });

    if (signInError || !signInData.session) {
      throw new AppError({
        code: "SIGNUP_FAILED",
        statusCode: 400,
        message: signInError?.message || "Account created, please login.",
      });
    }

    res.status(201).json({
      session: {
        access_token: signInData.session.access_token,
        refresh_token: signInData.session.refresh_token,
      },
      user: signInData.user,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/refresh — Proxy Supabase token refresh
authRouter.post("/refresh", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { refreshToken } = z.object({ refreshToken: z.string().min(1) }).parse(req.body);
    const { data, error } = await supabaseAdmin.auth.refreshSession({
      refresh_token: refreshToken,
    });

    if (error || !data.session) {
      throw new AppError({
        code: "REFRESH_FAILED",
        statusCode: 401,
        message: error?.message || "Session expired. Please login again.",
      });
    }

    res.json({
      session: {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      },
    });
  } catch (err) {
    next(err);
  }
});
