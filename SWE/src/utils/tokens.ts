/**
 * Why: Token utilities for generating and verifying magic links. Magic links
 * are JWTs that allow users to access swap functionality without logging in.
 * The token contains the employeeId and expires after a set time for security.
 * This enables SMS-based workflows where users click a link to complete actions.
 */

import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || "change-me-in-production";
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "1h";

export interface SwapTokenPayload {
  employeeId: string;
  type: "swap";
  iat?: number;
  exp?: number;
}

/**
 * Why: Generate a magic link token for swap operations. The token is signed
 * with a secret and contains the employeeId. This allows the swap page to
 * identify the user without requiring authentication.
 */
export function generateSwapLink(employeeId: string): string {
  const payload: SwapTokenPayload = {
    employeeId,
    type: "swap",
  };

  const token = jwt.sign(payload, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN,
  } as jwt.SignOptions);

  return token;
}

/**
 * Why: Verify and decode a swap token. Returns the payload if valid,
 * throws an error if invalid or expired. Used by the swap page to
 * authenticate the user from the magic link.
 */
export function verifySwapToken(token: string): SwapTokenPayload {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as SwapTokenPayload;

    if (decoded.type !== "swap") {
      throw new Error("Invalid token type");
    }

    if (!decoded.employeeId) {
      throw new Error("Missing employeeId in token");
    }

    return decoded;
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      throw new Error("Invalid token");
    }
    if (error instanceof jwt.TokenExpiredError) {
      throw new Error("Token expired");
    }
    throw error;
  }
}

