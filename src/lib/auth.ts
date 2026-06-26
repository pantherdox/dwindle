import NextAuth, { type DefaultSession } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { connectDB } from "./db";
import { User } from "@/models/User";
import type { Role } from "./types";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role?: Role;
      verified?: boolean;
    } & DefaultSession["user"];
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  secret: process.env.NEXTAUTH_SECRET,
  providers: [
    Credentials({
      name: "Email & Password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(creds) {
        await connectDB();
        const email = String(creds?.email || "").toLowerCase();
        const password = String(creds?.password || "");
        if (!email || !password) return null;
        const user = await User.findOne({ email });
        if (!user || !user.passwordHash) return null;
        const ok = await bcrypt.compare(password, user.passwordHash);
        if (!ok) return null;
        return {
          id: String(user._id),
          email: user.email,
          name: user.name,
          image: user.avatarUrl,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger }) {
      if (user?.id) token.uid = user.id;
      if (token.uid && (trigger === "signIn" || !token.role)) {
        await connectDB();
        const dbUser = await User.findById(token.uid).lean<{
          role?: Role;
          verified?: boolean;
        }>();
        if (dbUser) {
          token.role = dbUser.role;
          token.verified = dbUser.verified;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (token?.uid) {
        session.user.id = String(token.uid);
        session.user.role = token.role as Role | undefined;
        session.user.verified = token.verified as boolean | undefined;
      }
      return session;
    },
  },
});
