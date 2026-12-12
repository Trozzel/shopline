"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
export default function Account() {
  const [token, setToken] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => setToken(location.hash.slice(1)), []);
  return (
    <main className="mx-auto max-w-md space-y-4 p-6">
      <h1 className="text-2xl font-semibold">
        {token ? "Set account password" : "Reset password"}
      </h1>
      <form
        className="grid gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const data = new FormData(e.currentTarget);
          try {
            const r = await fetch(
              (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080") +
                "/api/v1/auth/" +
                (token ? "claim" : "recover"),
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(
                  token
                    ? {
                        token,
                        password: data.get("password"),
                        display_name: data.get("name"),
                      }
                    : { email: data.get("email") },
                ),
              },
            );
            if (!r.ok)
              throw Error(
                "Request failed. Check your details or request a fresh link.",
              );
            setMessage(
              token
                ? "Password saved. You can sign in."
                : "Check your email for a reset link.",
            );
          } catch (e) {
            setMessage(String(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {token ? (
          <>
            <label>
              Your name
              <Input name="name" required />
            </label>
            <label>
              New password
              <Input
                name="password"
                type="password"
                minLength={12}
                required
                autoComplete="new-password"
              />
            </label>
          </>
        ) : (
          <label>
            Email
            <Input type="email" name="email" required />
          </label>
        )}
        <Button disabled={busy}>
          {token ? "Set password" : "Request reset link"}
        </Button>
      </form>
      <p role="status">{message}</p>
      <a href="/">Return to sign in</a>
    </main>
  );
}
