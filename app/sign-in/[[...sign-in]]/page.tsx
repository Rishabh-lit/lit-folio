import { SignIn } from "@clerk/nextjs";

export default function Page() {
  return (
    <main className="min-h-screen grid place-items-center bg-stone-50 p-4">
      {/* New addresses get an account created in the same flow, so invited clients never hit "couldn't find your account". */}
      <SignIn withSignUp />
    </main>
  );
}
