import { Request, Response, NextFunction } from "express";
import { supabaseAdmin } from "../services/supabase.js";

declare global {
  namespace Express {
    interface Request {
      agentId?: string;
      token?: string;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({
      error: {
        code: "UNAUTHORIZED",
        message: "Authorization token required",
      },
    });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({
      error: {
        code: "UNAUTHORIZED",
        message: "Bearer token missing",
      },
    });
    return;
  }

  try {
    const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !user) {
      res.status(401).json({
        error: {
          code: "UNAUTHORIZED",
          message: "Invalid or expired token",
        },
      });
      return;
    }

    req.agentId = user.id;
    req.token = token;
    next();
  } catch (err) {
    res.status(401).json({
      error: {
        code: "UNAUTHORIZED",
        message: "Authentication failed",
      },
    });
  }
}
