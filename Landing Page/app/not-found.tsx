import Link from "next/link";

export default function NotFound() {
  return (
    <section className="wrap page notfound">
      <h1 className="display">Page not found</h1>
      <Link href="/" className="btn btn-primary">Go home</Link>
    </section>
  );
}
