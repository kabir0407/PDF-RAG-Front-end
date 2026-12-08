import Link from "next/link";

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-[#090d16] text-slate-200 px-4 sm:px-8 py-16 font-body">
      <div className="max-w-3xl mx-auto space-y-6">
        <Link href="/" className="text-xs font-label-code text-cyan-400 hover:text-cyan-300">
          ← Back to Home
        </Link>
        <h1 className="font-headline-xl text-3xl text-slate-100">Terms of Service</h1>
        <p className="text-xs text-slate-400 font-label-code">Last updated: December 2026</p>

        <section className="space-y-2 text-sm text-slate-300 leading-relaxed">
          <h2 className="font-headline-sm text-base text-white">1. Acceptable Use</h2>
          <p>
            You are responsible for the PDFs you upload and must have the right to process them.
            Automated scraping, account sharing, or bypassing monthly plan quotas is prohibited.
          </p>
        </section>

        <section className="space-y-2 text-sm text-slate-300 leading-relaxed">
          <h2 className="font-headline-sm text-base text-white">2. Plans &amp; Fair-Use Limits</h2>
          <p>
            Free accounts include monthly limits on PDF uploads, page counts, AI questions, OCR
            pages, and neural voice playbacks. Paid tiers expand these limits subject to fair use.
          </p>
        </section>

        <section className="space-y-2 text-sm text-slate-300 leading-relaxed">
          <h2 className="font-headline-sm text-base text-white">3. AI Output Disclaimer</h2>
          <p>
            AI answers include page citations to help you verify information. Always verify
            critical legal, financial, or medical details against the original PDF.
          </p>
        </section>
      </div>
    </div>
  );
}
