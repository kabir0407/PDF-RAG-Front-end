import Link from "next/link";

export default function RefundPolicyPage() {
  return (
    <div className="min-h-screen bg-[#090d16] text-slate-200 px-4 sm:px-8 py-16 font-body">
      <div className="max-w-3xl mx-auto space-y-6">
        <Link href="/" className="text-xs font-label-code text-cyan-400 hover:text-cyan-300">
          ← Back to Home
        </Link>
        <h1 className="font-headline-xl text-3xl text-slate-100">Refund &amp; Cancellation Policy</h1>
        <p className="text-xs text-slate-400 font-label-code">Last updated: December 2026</p>

        <section className="space-y-2 text-sm text-slate-300 leading-relaxed">
          <h2 className="font-headline-sm text-base text-white">1. Cancellations</h2>
          <p>
            You may cancel a recurring subscription at any time before the next billing date. Your
            paid features remain active until the end of the current billing period.
          </p>
        </section>

        <section className="space-y-2 text-sm text-slate-300 leading-relaxed">
          <h2 className="font-headline-sm text-base text-white">2. Refunds</h2>
          <p>
            If you experience a billing error, duplicate charge, or critical service failure within 7
            days of purchase without substantial usage, contact support for a full refund to your
            original payment method within 5–7 business days.
          </p>
        </section>
      </div>
    </div>
  );
}
