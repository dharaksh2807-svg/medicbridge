import Link from "next/link";
export default function Home() {
  return (
    <main id="main" className="mx-auto max-w-2xl p-10">
      <p className="text-sm text-blue-800">SYNTHETIC DATA PROTOTYPE</p>
      <h1 className="my-4 text-3xl font-semibold">MediBridge</h1>
      <p className="mb-6">
        Medicine supply intelligence for connected facilities.
      </p>
      <Link className="underline" href="/login">
        Sign in to the demonstration
      </Link>
    </main>
  );
}
