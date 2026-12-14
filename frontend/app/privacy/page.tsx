import Link from "next/link";

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[#090d16] text-slate-200 px-4 sm:px-8 py-16 font-body">
      <div className="max-w-3xl mx-auto space-y-6">
        <Link href="/" className="text-xs font-label-code text-cyan-400 hover:text-cyan-300">
          ← Back to Home
        </Link>
        <h1 className="font-headline-xl text-3xl text-slate-100">Privacy Policy</h1>
        <p className="text-xs text-slate-400 font-label-code">Last updated: December 2026</p>

        <section className="space-y-2 text-sm text-slate-300 leading-relaxed">
          <h2 className="font-headline-sm text-base text-white">1. Data We Collect</h2>
          <p>
            When you sign in via Clerk, we store your user identifier to isolate your uploaded PDFs,
            extracted text, vector embeddings, and chat history from other users.
          </p>
        </section>

        <section className="space-y-2 text-sm text-slate-300 leading-relaxed">
          <h2 className="font-headline-sm text-base text-white">2. How Documents Are Processed</h2>
          <p>
            Uploaded PDFs are parsed to extract text, tables, and embeddings for search and Q&amp;A.
            Scanned pages and voice synthesis requests are processed via the Google Gemini API.
          </p>
        </section>

        <section className="space-y-2 text-sm text-slate-300 leading-relaxed">
          <h2 className="font-headline-sm text-base text-white">3. Data Deletion</h2>
          <p>
            You can delete any uploaded PDF and its associated chat history and vector index at any
            time directly from the workspace using the Delete button.
          </p>
        </section>
      </div>
    </div>
  );
}
