// =============================================================================
// ZuriDrive — NextAuth Type Extensions
// Augments the default Session and JWT types with our custom user fields
// These must match the fields we return in the jwt() and session() callbacks
// =============================================================================

import { UserRole, AdminRoleModule } from "@prisma/client";
import type { ViewedUser } from "@/lib/view-as";
import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      phone: string;          // Primary identifier — always present
      email?: string | null;
      name?: string | null;
      role: UserRole;
      isSuspended: boolean;
      isVerified: boolean;
      // Sub-admin only — which modules they can access
      roleModules?: AdminRoleModule[];
      // Owner only — onboarding state
      isOnboardingComplete?: boolean;
      // An admin gave this account a temporary password; until it is
      // replaced every page sends them to /change-password.
      mustChangePassword?: boolean;
    };
    /** Set while an admin is viewing as this user (lib/view-as.ts). */
    viewAs?: {
      sessionId: string;
      mode: "VIEW" | "ACT";
      expiresAt: number;
      adminId: string;
      adminName: string | null;
      userName: string | null;
    };
  }

  interface User {
    id: string;
    phone: string;
    email?: string | null;
    name?: string | null;
    role: UserRole;
    isSuspended: boolean;
    isVerified: boolean;
    roleModules?: AdminRoleModule[];
    isOnboardingComplete?: boolean;
    mustChangePassword?: boolean;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    phone: string;
    role: UserRole;
    isSuspended: boolean;
    isVerified: boolean;
    roleModules?: AdminRoleModule[];
    isOnboardingComplete?: boolean;
    mustChangePassword?: boolean;
    /** An admin's live view as someone: the session id, its mode and end (ms). */
    viewAs?: { sid: string; mode: "VIEW" | "ACT"; exp: number };
    viewAsUser?: ViewedUser;
  }
}
