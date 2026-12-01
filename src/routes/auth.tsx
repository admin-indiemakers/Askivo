import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import askivoMark from "@/assets/askivo-mark.png";

const safePath = (p: unknown) =>
  typeof p === "string" && p.startsWith("/") && !p.startsWith("//") ? p : "/";

interface AuthSearchParams {
  redirect?: string | undefined;
  mode?: "up" | "in" | undefined;
  email?: string | undefined;
  name?: string | undefined;
  invite?: string | undefined;
}

export const Route = createFileRoute("/auth")({
  validateSearch: (s: Record<string, unknown>): AuthSearchParams => {
    const out: AuthSearchParams = {};
    if (typeof s["redirect"] === "string") out.redirect = s["redirect"];
    if (s["mode"] === "up" || s["mode"] === "in") out.mode = s["mode"];
    if (typeof s["email"] === "string") out.email = s["email"];
    if (typeof s["name"] === "string") out.name = s["name"];
    if (typeof s["invite"] === "string") out.invite = s["invite"];
    return out;
  },
  head: () => ({
    meta: [
      { title: "Sign in · Askivo" },
      {
        name: "description",
        content: "Sign in to your Askivo workspace to manage projects, tasks and Askivo AI.",
      },
      { property: "og:title", content: "Sign in · Askivo" },
      {
        property: "og:description",
        content: "Sign in to your Askivo workspace to manage projects, tasks and Askivo AI.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"in" | "up">(search.mode || "in");
  const [email, setEmail] = useState(search.email || "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState(search.name || "");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const target = search.invite
    ? `/invite?token=${encodeURIComponent(search.invite)}`
    : safePath(search.redirect);

  useEffect(() => {
    const goPostAuth = () => {
      if (search.invite) {
        void navigate({ to: "/invite", search: { token: search.invite }, replace: true });
      } else {
        void navigate({ to: safePath(search.redirect), replace: true });
      }
    };
    void supabase.auth.getUser().then(({ data }) => {
      if (data.user) goPostAuth();
    });
    const { data } = supabase.auth.onAuthStateChange((e) => {
      if (e === "SIGNED_IN") goPostAuth();
    });
    return () => data.subscription.unsubscribe();
  }, [navigate, search.invite, search.redirect]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    if (mode === "in") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) toast.error(error.message);
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}${target}`,
          data: { full_name: name.trim() },
        },
      });
      if (error) toast.error(error.message);
      else if (!data.session) setSent(true);
    }
    setBusy(false);
  };

  const oauth = async (provider: "google") => {
    sessionStorage.setItem("nexus-after-login", target);
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: window.location.origin },
    });
    if (error) toast.error(error.message ?? "Sign-in failed");
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm rounded-2xl border bg-card p-6 shadow-card">
        <div className="mb-5 flex items-center gap-2.5">
          <img
            src={askivoMark}
            alt="Askivo"
            className="size-8 rounded-lg object-contain"
          />
          <div>
            <p className="text-sm font-bold tracking-tight">ASKIVO</p>
            <p className="text-xs text-muted-foreground">
              {mode === "in" ? "Sign in to your workspace" : "Create your account"}
            </p>
          </div>
        </div>
        {sent ? (
          <p className="text-sm">
            Check <b>{email}</b> for a confirmation link, then come back and sign in.
          </p>
        ) : (
          <>
            <form onSubmit={submit} className="space-y-3">
              {mode === "up" && (
                <div className="space-y-1.5">
                  <Label htmlFor="name">Full name</Label>
                  <Input
                    id="name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute inset-y-0 right-0 flex items-center px-2.5 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>
              <Button type="submit" className="w-full" disabled={busy}>
                {mode === "in" ? "Sign in" : "Create account"}
              </Button>
            </form>
            <div className="my-4 flex items-center gap-2 text-[11px] text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              or
              <span className="h-px flex-1 bg-border" />
            </div>
            <div className="space-y-2">
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => void oauth("google")}
              >
                Continue with Google
              </Button>
            </div>
            <p className="mt-4 text-center text-xs text-muted-foreground">
              {mode === "in" ? "New here?" : "Already have an account?"}{" "}
              <button
                className="font-medium text-primary hover:underline"
                onClick={() => setMode(mode === "in" ? "up" : "in")}
              >
                {mode === "in" ? "Create an account" : "Sign in"}
              </button>
            </p>
            <p className="mt-2 text-center text-[11px] text-muted-foreground">
              Sign in with your workspace invitation or registered Askivo account.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
