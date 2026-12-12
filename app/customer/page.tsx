"use client";
import { useEffect, useState } from "react";
import { CustomerPortal } from "../job-portal";
export default function Page() {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    setToken(location.hash.slice(1));
  }, []);
  return token ? (
    <CustomerPortal token={token} />
  ) : (
    <main>
      {token === null
        ? "Loading job…"
        : "Open the customer link from your mechanic."}
    </main>
  );
}
