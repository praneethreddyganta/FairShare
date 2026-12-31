import Link from "next/link";

// Shown publicly. Replace with the email people should write to.
const CONTACT_EMAIL = "praneethreddyganta@gmail.com";

export const metadata = { title: "Privacy Policy - FairShare" };

export default function PrivacyPage() {
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 px-6 py-10">
      <h1 className="font-serif text-4xl font-semibold tracking-tight">Privacy Policy</h1>
      <p>FairShare helps flatmates split the cost of shared items by how much each person used.</p>

      <h2 className="text-xl font-semibold">What we store</h2>
      <ul className="list-disc pl-5">
        <li>Your name, email address and profile picture from your Google account.</li>
        <li>Flats you create or join, and their members.</li>
        <li>Purchases, egg counts, settlements and the history of edits.</li>
        <li>If you turn on notifications: an address your browser gives us to reach that device, and your choices.</li>
        <li>The name and email of anyone a flat head adds, even before they sign in.</li>
      </ul>

      <h2 className="text-xl font-semibold">How it is used</h2>
      <p>
        Only to run the app: signing you in and calculating who pays whom. Members of your flat can see its
        records. We do not sell your data or show ads.
      </p>
      <p>We use cookies to keep you signed in.</p>

      <h2 className="text-xl font-semibold">Where it is stored</h2>
      <p>Data is stored with Supabase. The website is hosted on Vercel. Notifications are encrypted and
        delivered by your browser&apos;s push service (Google, Apple, Mozilla or Microsoft).</p>

      <h2 className="text-xl font-semibold">Deleting your data</h2>
      <p>To have your data deleted, write to {CONTACT_EMAIL}.</p>

      <Link href="/login" className="underline">
        Back to FairShare
      </Link>
    </main>
  );
}
