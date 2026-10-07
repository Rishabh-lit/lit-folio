import { SignUp } from "@clerk/nextjs";

export default function Page() {
  return (
    <main className="min-h-screen grid place-items-center bg-stone-50 p-4">
      <SignUp />
    </main>
  );
}
