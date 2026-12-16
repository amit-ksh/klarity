import Link from "next/link";
import { LogoMark } from "@/components/ui";

/** Shared frame for sign-in, sign-up and password reset. */
export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-ink px-4 py-10 sm:px-6 sm:py-12">
      <div className="w-full max-w-sm">
        <Link href="/" className="inline-flex items-center gap-2 text-sm text-fg">
          <LogoMark className="text-white" />
          <span className="font-medium tracking-tight">Klarity</span>
        </Link>
        <h1 className="mt-8 text-3xl font-medium tracking-tight">{title}</h1>
        <p className="mt-2 text-sm leading-6 text-muted">{subtitle}</p>
        <div className="mt-6 panel p-5">{children}</div>
        {footer ? <div className="mt-4 text-sm text-muted">{footer}</div> : null}
      </div>
    </main>
  );
}

export const authInput =
  "h-10 w-full border border-line bg-panel-2 px-3 text-sm text-fg placeholder:text-muted focus:border-pink focus:outline-none";

export function AuthError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="border border-ember/40 bg-ember/10 px-3 py-2 text-xs leading-5 text-ember"
    >
      {message}
    </p>
  );
}
