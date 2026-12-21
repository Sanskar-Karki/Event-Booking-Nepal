import Link from "next/link";

export default function NotFound() {
  return (
    <main style={{ minHeight: "100dvh", display: "grid", placeContent: "center", textAlign: "center", gap: 8 }}>
      <h1 style={{ fontSize: "1.25rem", fontWeight: 500, margin: 0 }}>This page does not exist</h1>
      <Link href="/" style={{ color: "inherit" }}>Go to Home</Link>
    </main>
  );
}
