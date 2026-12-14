"use client";

import React, { useState } from "react";
import { Check, Crown, Loader2, Sparkles, X, AlertTriangle, ShieldCheck } from "lucide-react";

export interface QuotaSummary {
  enabled: boolean;
  plan: string;
  month?: string;
  limits: {
    pdfs: number;
    max_pages: number;
    questions: number;
    ocr_pages: number;
    tts_plays: number;
  };
  used: {
    pdfs: number;
    questions: number;
    ocr_pages: number;
    tts_plays: number;
  };
  remaining: {
    pdfs: number;
    questions: number;
    ocr_pages: number;
    tts_plays: number;
  };
  billing?: {
    status: string;
    expires_at: string | null;
    cancel_at_period_end: boolean;
    has_subscription: boolean;
  };
}

interface BillingModalProps {
  open: boolean;
  onClose: () => void;
  quota: QuotaSummary | null;
  backendUrl: string;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onQuotaUpdated: (updated: QuotaSummary) => void;
  highlightedPlan?: "plus" | "pro" | null;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (resp: Record<string, unknown>) => void) => void;
    };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

const PLAN_CARDS = [
  {
    id: "free" as const,
    name: "Free",
    price: "$0",
    period: "/month",
    badge: "Starter",
    description: "Try out private PDF Q&A and Vision OCR.",
    features: [
      "2 PDF uploads / month",
      "Up to 40 pages per PDF",
      "25 AI questions / month",
      "10 OCR scanned pages / month",
      "3 neural voice playbacks / month",
    ],
  },
  {
    id: "plus" as const,
    name: "Plus",
    price: "$12",
    period: "/month",
    badge: "Most Popular",
    description: "Built for students, researchers, and daily PDF workflows.",
    features: [
      "40 PDF uploads / month",
      "Up to 300 pages per PDF",
      "500 AI questions / month",
      "150 OCR scanned pages / month",
      "40 neural voice playbacks / month",
    ],
  },
  {
    id: "pro" as const,
    name: "Pro",
    price: "$29",
    period: "/month",
    badge: "Power Users",
    description: "High-volume multi-PDF analysis for teams & heavy readers.",
    features: [
      "150 PDF uploads / month",
      "Up to 1,000 pages per PDF",
      "2,000 AI questions / month",
      "500 OCR scanned pages / month",
      "150 neural voice playbacks / month",
    ],
  },
];

function UsageBar({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const isNear = pct >= 90;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px] font-label-code">
        <span className="text-slate-400">{label}</span>
        <span className={isNear ? "text-amber-300 font-semibold" : "text-slate-200"}>
          {used} / {limit}
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${
            isNear ? "bg-amber-400" : "bg-gradient-to-r from-cyan-400 to-indigo-500"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function BillingModal({
  open,
  onClose,
  quota,
  backendUrl,
  apiFetch,
  onQuotaUpdated,
  highlightedPlan,
}: BillingModalProps) {
  const [loadingPlan, setLoadingPlan] = useState<"plus" | "pro" | null>(null);
  const [canceling, setCanceling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!open) return null;

  const currentPlan = (quota?.plan || "free").toLowerCase();
  const billing = quota?.billing;
  const expiresLabel = billing?.expires_at
    ? new Date(billing.expires_at).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;

  const handleUpgrade = async (targetPlan: "plus" | "pro") => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoadingPlan(targetPlan);

    try {
      const res = await apiFetch(`${backendUrl}/api/billing/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: targetPlan }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `Unable to start checkout (${res.status})`);
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        if (data.short_url) {
          window.open(data.short_url, "_blank", "noopener,noreferrer");
          setLoadingPlan(null);
          return;
        }
        throw new Error("Could not load Razorpay Checkout script. Please check your connection.");
      }

      const rzp = new window.Razorpay({
        key: data.key_id,
        subscription_id: data.subscription_id,
        name: data.name || "PDF-Explain-RAG",
        description: data.description || `${targetPlan.toUpperCase()} Monthly Plan`,
        prefill: data.email ? { email: data.email } : undefined,
        theme: { color: "#6366f1" },
        handler: async (response: Record<string, unknown>) => {
          try {
            const verifyRes = await apiFetch(`${backendUrl}/api/billing/verify`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_subscription_id: response.razorpay_subscription_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });
            const verified = await verifyRes.json().catch(() => ({}));
            if (!verifyRes.ok) {
              throw new Error(verified.detail || "Payment verification failed.");
            }
            onQuotaUpdated(verified);
            setSuccessMsg(`You are now subscribed to the ${targetPlan.toUpperCase()} plan!`);
          } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : "Payment verification failed.");
          } finally {
            setLoadingPlan(null);
          }
        },
        modal: {
          ondismiss: () => {
            setLoadingPlan(null);
          },
        },
      });

      rzp.on("payment.failed", (resp: Record<string, unknown>) => {
        const errObj = resp.error as { description?: string } | undefined;
        setErrorMsg(errObj?.description || "Payment failed. Please try another card or method.");
        setLoadingPlan(null);
      });

      rzp.open();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to start checkout.");
      setLoadingPlan(null);
    }
  };

  const handleCancelSubscription = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setCanceling(true);
    try {
      const res = await apiFetch(`${backendUrl}/api/billing/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ at_period_end: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Unable to cancel subscription.");
      }
      onQuotaUpdated(data);
      setConfirmCancel(false);
      setSuccessMsg(
        expiresLabel
          ? `Subscription canceled. Your ${currentPlan.toUpperCase()} benefits remain active until ${expiresLabel}.`
          : "Subscription canceled at the end of the current billing period."
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to cancel subscription.");
    } finally {
      setCanceling(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Plan and Monthly Usage"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div className="relative w-full max-w-4xl rounded-2xl bg-[#0d1320] border border-slate-800 shadow-2xl p-6 sm:p-8 my-8">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          aria-label="Close billing modal"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 pr-8">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Crown className="w-5 h-5 text-cyan-400" />
              <h2 className="font-headline-lg text-slate-100 text-xl">
                Plan &amp; Monthly Usage
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-cyan-950/70 border border-cyan-500/40 text-cyan-300 text-[11px] font-label-code uppercase">
                {currentPlan}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              {currentPlan === "free"
                ? "Upgrade anytime with Razorpay (international cards & UPI). Cancel anytime."
                : billing?.cancel_at_period_end
                ? `Cancels at period end${expiresLabel ? ` (${expiresLabel})` : ""}.`
                : `Active monthly subscription${expiresLabel ? ` · Renews ${expiresLabel}` : ""}.`}
            </p>
          </div>
        </div>

        {/* Alerts */}
        {errorMsg && (
          <div className="mb-5 p-3 rounded-xl bg-red-950/50 border border-red-700/50 text-red-200 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="mb-5 p-3 rounded-xl bg-emerald-950/50 border border-emerald-700/50 text-emerald-200 text-xs flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Current Monthly Usage */}
        {quota && (
          <div className="mb-6 p-4 rounded-xl bg-slate-900/70 border border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <UsageBar label="PDF Uploads" used={quota.used.pdfs} limit={quota.limits.pdfs} />
            <UsageBar label="AI Questions" used={quota.used.questions} limit={quota.limits.questions} />
            <UsageBar label="Vision OCR Pages" used={quota.used.ocr_pages} limit={quota.limits.ocr_pages} />
            <UsageBar label="Neural Voice Plays" used={quota.used.tts_plays} limit={quota.limits.tts_plays} />
          </div>
        )}

        {/* Plan Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {PLAN_CARDS.map((card) => {
            const isCurrent = currentPlan === card.id;
            const isHighlighted = highlightedPlan === card.id || (card.id === "plus" && !highlightedPlan);
            const isPaidCard = card.id === "plus" || card.id === "pro";

            return (
              <div
                key={card.id}
                className={`rounded-2xl p-5 flex flex-col justify-between border transition-all ${
                  isCurrent
                    ? "bg-slate-900 border-cyan-500/70 shadow-lg"
                    : isHighlighted
                    ? "bg-slate-900/90 border-indigo-500/70 shadow-xl"
                    : "bg-slate-900/50 border-slate-800"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-headline-md text-slate-100 text-base">{card.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-label-code uppercase ${
                        isCurrent
                          ? "bg-cyan-950 text-cyan-300 border border-cyan-500/40"
                          : card.id === "plus"
                          ? "bg-indigo-950 text-indigo-300 border border-indigo-500/40"
                          : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      {isCurrent ? "Current Plan" : card.badge}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-1 mb-2">
                    <span className="text-2xl font-bold text-white">{card.price}</span>
                    <span className="text-xs text-slate-400 font-label-code">{card.period}</span>
                  </div>
                  <p className="text-xs text-slate-400 mb-4">{card.description}</p>

                  <ul className="space-y-2 text-xs text-slate-300 mb-5">
                    {card.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {isPaidCard ? (
                  isCurrent ? (
                    <button
                      disabled
                      className="w-full py-2.5 rounded-xl bg-slate-800 text-slate-400 text-xs font-semibold cursor-default"
                    >
                      Active Plan
                    </button>
                  ) : (
                    <button
                      onClick={() => handleUpgrade(card.id as "plus" | "pro")}
                      disabled={loadingPlan !== null}
                      className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-600 to-indigo-600 hover:opacity-95 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-md transition-all cursor-pointer disabled:opacity-50"
                    >
                      {loadingPlan === card.id ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Opening Checkout...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Upgrade to {card.name}</span>
                        </>
                      )}
                    </button>
                  )
                ) : (
                  <button
                    disabled
                    className="w-full py-2.5 rounded-xl bg-slate-800/70 text-slate-400 text-xs font-semibold cursor-default"
                  >
                    {isCurrent ? "Current Plan" : "Default Free Tier"}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Cancel Subscription Footer */}
        {currentPlan !== "free" && billing?.has_subscription && !billing?.cancel_at_period_end && (
          <div className="mt-6 pt-4 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-[11px] text-slate-400">
              Need to downgrade? Canceling keeps your {currentPlan.toUpperCase()} limits active until the end of your billing cycle.
            </p>
            {!confirmCancel ? (
              <button
                onClick={() => setConfirmCancel(true)}
                className="text-xs text-red-400 hover:text-red-300 underline cursor-pointer self-start sm:self-auto"
              >
                Cancel Subscription
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  onClick={handleCancelSubscription}
                  disabled={canceling}
                  className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {canceling ? "Canceling..." : "Confirm Cancel"}
                </button>
                <button
                  onClick={() => setConfirmCancel(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs cursor-pointer"
                >
                  Keep Plan
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
