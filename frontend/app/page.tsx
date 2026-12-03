"use client";

import { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Show, SignInButton, SignUpButton, UserButton } from "@clerk/nextjs";
import WorkspaceDemo from "./components/WorkspaceDemo";

// 3D Canvas visual element
const ThreeCanvas = dynamic(() => import("./components/ThreeCanvas"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[520px] rounded-2xl bg-[#090d16] flex items-center justify-center">
      <div className="flex items-center gap-3 text-cyan-400 font-label-code text-sm">
        <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-ping"></span>
        Loading 3D Visual Space...
      </div>
    </div>
  ),
});

const DEMO_DOCS = [
  { id: "NVIDIA_SEC_10-K_FY2024.pdf", label: "Financial 10-K" },
  { id: "Attention_Is_All_You_Need.pdf", label: "Research Paper" },
  { id: "Employment_Agreement.pdf", label: "Legal Contract" },
];

export default function Home() {
  const [demoDoc, setDemoDoc] = useState<string>(DEMO_DOCS[0].id);

  return (
    <div className="bg-[#090d16] font-body text-slate-100 min-h-screen relative selection:bg-indigo-600 selection:text-white">
      {/* Background Ambient Glows & Dot Grid */}
      <div className="fixed inset-0 pointer-events-none -z-10 overflow-hidden">
        <div className="absolute -top-40 left-1/4 w-[600px] h-[600px] bg-indigo-600/15 rounded-full blur-[140px] animate-pulse-glow"></div>
        <div className="absolute top-1/2 -right-40 w-[500px] h-[500px] bg-cyan-500/10 rounded-full blur-[140px] animate-pulse-glow"></div>
        <div className="absolute inset-0 bg-[radial-gradient(#262c3e_1px,transparent_1px)] [background-size:32px_32px] opacity-30"></div>
      </div>

      {/* Sticky Navigation Header */}
      <header className="fixed top-0 left-0 w-full z-50 bg-[#090d16]/85 backdrop-blur-xl border-b border-slate-800/80 shadow-[0_2px_15px_rgba(0,0,0,0.5)]">
        <div className="h-16 w-full px-4 sm:px-8 lg:px-12 flex items-center justify-between">
          {/* Logo & Brand */}
          <a href="#" className="flex items-center gap-3 group">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-500 via-purple-500 to-cyan-400 flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
              <span className="material-symbols-outlined text-white text-[20px]">
                neurology
              </span>
            </div>
            <div className="flex flex-col">
              <span className="font-headline-sm font-bold text-slate-100 tracking-tight leading-none">
                PDF Conversation
              </span>
              <span className="font-label-code text-[10px] text-cyan-400 tracking-wider">
                DOCUMENT INTELLIGENCE
              </span>
            </div>
          </a>

          {/* Desktop Nav */}
          <nav className="hidden md:flex items-center gap-1 bg-slate-900/90 px-3 py-1 rounded-full border border-slate-800 shadow-inner">
            <a
              href="#stage-3d"
              className="px-4 py-1.5 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/80 transition-colors rounded-full"
            >
              Overview
            </a>
            <a
              href="#console-preview"
              className="px-4 py-1.5 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/80 transition-colors rounded-full"
            >
              Console
            </a>
            <a
              href="#features"
              className="px-4 py-1.5 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/80 transition-colors rounded-full"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              className="px-4 py-1.5 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/80 transition-colors rounded-full"
            >
              How It Works
            </a>
            <a
              href="#pricing"
              className="px-4 py-1.5 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/80 transition-colors rounded-full"
            >
              Pricing
            </a>
          </nav>

          {/* Header Action Buttons with Clerk Auth */}
          <div className="flex items-center gap-3">
            <Show when="signed-out">
              <SignInButton mode="modal">
                <button className="hidden sm:inline-flex px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer">
                  Sign In
                </button>
              </SignInButton>
              <SignUpButton mode="modal">
                <button className="bg-purple-700 hover:bg-purple-600 text-white rounded-full font-medium text-xs sm:text-sm h-9 px-4 cursor-pointer transition-colors shadow-lg">
                  Sign Up
                </button>
              </SignUpButton>
            </Show>
            <Show when="signed-in">
              <Link
                href="/pdf-discuss"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-indigo-600/25 hover:bg-indigo-600/40 text-indigo-300 hover:text-white border border-indigo-500/40 text-xs font-medium transition-all shadow-sm"
              >
                <span className="material-symbols-outlined text-[16px]">forum</span>
                <span>Open Discuss Workspace</span>
              </Link>
              <UserButton />
            </Show>
          </div>
        </div>
      </header>

      {/* Main Page Content */}
      <main className="w-full pt-20">
        {/* HERO SECTION */}
        <section className="w-full px-4 sm:px-8 lg:px-12 pt-10 pb-16 flex flex-col items-center text-center">
          {/* Status Badge */}
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-slate-900/90 border border-slate-800 shadow-md backdrop-blur-md mb-6">
            <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse"></span>
            <span className="font-label-code text-xs text-cyan-300 uppercase tracking-wider font-semibold">
              AI PDF Workspace • Scanned &amp; Searchable PDFs
            </span>
          </div>

          {/* Primary Headline */}
          <h1 className="font-display-hero text-slate-100 max-w-5xl tracking-tight mb-5">
            Turn Static PDFs Into{" "}
            <span className="text-gradient-hero">Dynamic Conversations</span>
          </h1>

          {/* Subheadline */}
          <p className="font-body-lg text-slate-400 max-w-3xl mb-8 leading-relaxed">
            Upload searchable or scanned PDFs, inspect pages inline, search
            across every page, and chat with one or multiple documents—complete
            with clickable page sources and natural voice playback.
          </p>

          {/* Call to Actions */}
          <div className="flex flex-col sm:flex-row items-center gap-4 mb-10 w-full sm:w-auto">
            <Link
              href="/pdf-discuss"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-600 to-indigo-600 text-white font-headline-sm text-sm shadow-[0_0_30px_rgba(99,102,241,0.4)] hover:shadow-[0_0_45px_rgba(99,102,241,0.6)] transition-all transform hover:-translate-y-0.5 cursor-pointer"
            >
              <span>Launch PDF Discuss</span>
              <span className="material-symbols-outlined text-[18px]">
                arrow_forward
              </span>
            </Link>
            <a
              href="#console-preview"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-slate-200 border border-slate-800 font-headline-sm text-sm backdrop-blur-md shadow-md transition-all cursor-pointer"
            >
              <span>Explore Interactive Demo</span>
              <span className="material-symbols-outlined text-[18px]">
                arrow_downward
              </span>
            </a>
          </div>

          {/* Capability Strip */}
          <div className="flex flex-wrap items-center justify-center gap-3 mb-12">
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-900/80 border border-slate-800 text-xs font-label-code text-slate-300">
              <span className="material-symbols-outlined text-cyan-400 text-[16px]">
                document_scanner
              </span>
              <span>Scanned PDF Vision OCR</span>
            </div>
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-900/80 border border-slate-800 text-xs font-label-code text-slate-300">
              <span className="material-symbols-outlined text-purple-400 text-[16px]">
                verified_user
              </span>
              <span>Private Per-User Workspaces</span>
            </div>
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-900/80 border border-slate-800 text-xs font-label-code text-slate-300">
              <span className="material-symbols-outlined text-indigo-400 text-[16px]">
                graphic_eq
              </span>
              <span>Natural Voice &amp; Multi-PDF Chat</span>
            </div>
          </div>

          {/* 3D INTERACTIVE HERO STAGE */}
          <div
            id="stage-3d"
            className="relative w-full max-w-6xl rounded-2xl overflow-hidden shadow-2xl border border-slate-800/90 bg-[#090d16]"
          >
            <ThreeCanvas />

            {/* Bottom Visual Tag */}
            <div className="absolute inset-x-4 sm:inset-x-8 bottom-4 sm:bottom-6 p-3 sm:p-4 rounded-xl bg-slate-900/85 backdrop-blur-xl border border-slate-800 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 text-slate-300">
                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping"></span>
                <span className="font-semibold text-slate-100">
                  Interactive 3D Neural Viewport
                </span>
                <span className="text-slate-500 hidden md:inline">•</span>
                <span className="text-slate-400 hidden md:inline">
                  Drag and tilt to inspect floating document layers &amp;
                  semantic citation graphs
                </span>
              </div>
              <span className="font-label-code text-cyan-300 text-[11px] uppercase tracking-wider hidden sm:inline">
                Real-Time WebGL
              </span>
            </div>
          </div>
        </section>

        {/* INTERACTIVE CONSOLE PREVIEW */}
        <section
          id="console-preview"
          className="w-full px-4 sm:px-8 lg:px-12 py-20 border-t border-slate-800/80"
        >
          <div className="max-w-6xl mx-auto flex flex-col gap-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <span className="font-label-code text-xs text-cyan-400 uppercase tracking-wider block mb-1">
                  {"// INTERACTIVE CONSOLE"}
                </span>
                <h2 className="font-headline-xl text-slate-100 mb-2">
                  Try the Document Workspace
                </h2>
                <p className="font-body-md text-slate-400 max-w-2xl">
                  Switch between sample documents and click any citation badge to see instant page navigation.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {DEMO_DOCS.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setDemoDoc(doc.id)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                      demoDoc === doc.id
                        ? "bg-indigo-600 text-white border-indigo-500 shadow-md"
                        : "bg-slate-900/90 text-slate-300 hover:text-white border-slate-800 hover:border-slate-700"
                    }`}
                  >
                    {doc.label}
                  </button>
                ))}
              </div>
            </div>

            <WorkspaceDemo key={demoDoc} activeDoc={demoDoc} />
          </div>
        </section>

        {/* WORKSPACE FEATURES */}
        <section
          id="features"
          className="w-full px-4 sm:px-8 lg:px-12 py-20 border-t border-slate-800/80"
        >
          <div className="max-w-6xl mx-auto flex flex-col gap-10">
            <div className="text-center max-w-2xl mx-auto">
              <span className="font-label-code text-xs text-indigo-400 uppercase tracking-wider block mb-1">
                {"// WORKSPACE CAPABILITIES"}
              </span>
              <h2 className="font-headline-xl text-slate-100 mb-3">
                Everything Built Into Your PDF Workspace
              </h2>
              <p className="font-body-md text-slate-400">
                Designed for fast reading, accurate answers, and effortless
                navigation across both digital and scanned PDFs.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {/* Feature 1 */}
              <div className="rounded-2xl p-6 bg-slate-900/60 border border-slate-800 hover:border-cyan-500/40 transition-all shadow-xl flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-12 h-12 rounded-xl bg-cyan-950/60 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                      <span className="material-symbols-outlined text-[26px]">
                        pin_drop
                      </span>
                    </div>
                    <span className="font-label-code text-xs text-cyan-300 px-3 py-1 rounded-full bg-slate-800 border border-cyan-500/20">
                      Page Sources
                    </span>
                  </div>
                  <h3 className="font-headline-lg text-slate-100 mb-2">
                    Inline Viewer &amp; Clickable Citations
                  </h3>
                  <p className="font-body-md text-slate-400 mb-5 leading-relaxed">
                    Every answer includes clickable page badges and expandable
                    source excerpts. Jump straight to the exact page in PDF View
                    or Text View.
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-950/80 border border-slate-800 flex items-center justify-between font-label-code text-xs text-cyan-300">
                  <span className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[15px]">
                      picture_as_pdf
                    </span>
                    PDF View &amp; Text View
                  </span>
                  <span>Live Jump</span>
                </div>
              </div>

              {/* Feature 2 */}
              <div className="rounded-2xl p-6 bg-slate-900/60 border border-slate-800 hover:border-purple-500/40 transition-all shadow-xl flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-12 h-12 rounded-xl bg-purple-950/60 border border-purple-500/30 flex items-center justify-center text-purple-400">
                      <span className="material-symbols-outlined text-[26px]">
                        document_scanner
                      </span>
                    </div>
                    <span className="font-label-code text-xs text-purple-300 px-3 py-1 rounded-full bg-slate-800 border border-purple-500/20">
                      Vision OCR
                    </span>
                  </div>
                  <h3 className="font-headline-lg text-slate-100 mb-2">
                    Scanned &amp; Image PDF Support
                  </h3>
                  <p className="font-body-md text-slate-400 mb-5 leading-relaxed">
                    Upload scanned certificates, forms, or image-only PDFs.
                    Automatic Gemini Vision OCR extracts readable text so you
                    can search and ask questions right away.
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-950/80 border border-slate-800 flex items-center justify-between font-label-code text-xs text-purple-300">
                  <span className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[15px]">
                      auto_awesome
                    </span>
                    Automatic OCR Fallback
                  </span>
                  <span>Ready</span>
                </div>
              </div>

              {/* Feature 3 */}
              <div className="rounded-2xl p-6 bg-slate-900/60 border border-slate-800 hover:border-indigo-500/40 transition-all shadow-xl flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-12 h-12 rounded-xl bg-indigo-950/60 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                      <span className="material-symbols-outlined text-[26px]">
                        library_books
                      </span>
                    </div>
                    <span className="font-label-code text-xs text-indigo-300 px-3 py-1 rounded-full bg-slate-800 border border-indigo-500/20">
                      Compare PDFs
                    </span>
                  </div>
                  <h3 className="font-headline-lg text-slate-100 mb-2">
                    Multi-Document Conversations
                  </h3>
                  <p className="font-body-md text-slate-400 mb-5 leading-relaxed">
                    Select one or multiple uploaded PDFs to compare details
                    across files in a single chat, with source badges that
                    switch directly to the right document and page.
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-950/80 border border-slate-800 flex items-center justify-between font-label-code text-xs text-indigo-300">
                  <span className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[15px]">
                      layers
                    </span>
                    Cross-Document Sources
                  </span>
                  <span>Multi-PDF</span>
                </div>
              </div>

              {/* Feature 4 */}
              <div className="rounded-2xl p-6 bg-slate-900/60 border border-slate-800 hover:border-cyan-500/40 transition-all shadow-xl flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-12 h-12 rounded-xl bg-cyan-950/60 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                      <span className="material-symbols-outlined text-[26px]">
                        search
                      </span>
                    </div>
                    <span className="font-label-code text-xs text-cyan-300 px-3 py-1 rounded-full bg-slate-800 border border-cyan-500/20">
                      Smart Search
                    </span>
                  </div>
                  <h3 className="font-headline-lg text-slate-100 mb-2">
                    Cross-Page Search &amp; Tables
                  </h3>
                  <p className="font-body-md text-slate-400 mb-5 leading-relaxed">
                    Search across every page with relevance scores, jump to
                    matching passages with highlighted terms, and view extracted
                    tables cleanly in Text View.
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-950/80 border border-slate-800 flex items-center justify-between font-label-code text-xs text-cyan-300">
                  <span className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[15px]">
                      table_chart
                    </span>
                    Table &amp; Term Highlighting
                  </span>
                  <span>All Pages</span>
                </div>
              </div>

              {/* Feature 5 */}
              <div className="rounded-2xl p-6 bg-slate-900/60 border border-slate-800 hover:border-purple-500/40 transition-all shadow-xl flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-12 h-12 rounded-xl bg-purple-950/60 border border-purple-500/30 flex items-center justify-center text-purple-400">
                      <span className="material-symbols-outlined text-[26px]">
                        volume_up
                      </span>
                    </div>
                    <span className="font-label-code text-xs text-purple-300 px-3 py-1 rounded-full bg-slate-800 border border-purple-500/20">
                      Neural Voice
                    </span>
                  </div>
                  <h3 className="font-headline-lg text-slate-100 mb-2">
                    Human-Like Voice &amp; Mic Input
                  </h3>
                  <p className="font-body-md text-slate-400 mb-5 leading-relaxed">
                    Click Listen on any answer to hear natural neural speech
                    with instant replay caching, or use your microphone to
                    dictate questions hands-free.
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-950/80 border border-slate-800 flex items-center justify-between font-label-code text-xs text-purple-300">
                  <span className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[15px]">
                      mic
                    </span>
                    Listen &amp; Voice Dictation
                  </span>
                  <span>Natural Audio</span>
                </div>
              </div>

              {/* Feature 6 */}
              <div className="rounded-2xl p-6 bg-slate-900/60 border border-slate-800 hover:border-slate-600 transition-all shadow-xl flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-200">
                      <span className="material-symbols-outlined text-[26px]">
                        lock
                      </span>
                    </div>
                    <span className="font-label-code text-xs text-slate-300 px-3 py-1 rounded-full bg-slate-800 border border-slate-700">
                      Clerk Auth
                    </span>
                  </div>
                  <h3 className="font-headline-lg text-slate-100 mb-2">
                    Saved History, Share &amp; Export
                  </h3>
                  <p className="font-body-md text-slate-400 mb-5 leading-relaxed">
                    Every account has an isolated document library and saved
                    conversation history. Copy, regenerate, share deep links, or
                    export chats to Markdown and JSON.
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-950/80 border border-slate-800 flex items-center justify-between font-label-code text-xs text-slate-400">
                  <span className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[15px]">
                      download
                    </span>
                    Per-User Isolation &amp; Export
                  </span>
                  <span>.md / .json</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3-STEP PIPELINE SECTION */}
        <section
          id="how-it-works"
          className="w-full px-4 sm:px-8 lg:px-12 py-20 bg-[#0c101a] border-t border-slate-800/80"
        >
          <div className="max-w-6xl mx-auto flex flex-col gap-12">
            <div className="text-center max-w-2xl mx-auto">
              <span className="font-label-code text-xs text-purple-400 uppercase tracking-wider block mb-1">
                {"// PROCESSING LIFECYCLE"}
              </span>
              <h2 className="font-headline-xl text-slate-100 mb-3">
                From Raw PDF to Verified Answers
              </h2>
              <p className="font-body-md text-slate-400">
                Instant document ingestion backed by asynchronous neural
                parsing.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 relative">
              {/* Step 1 */}
              <div className="rounded-2xl p-6 bg-slate-900/70 border border-slate-800 shadow-xl flex flex-col justify-between relative overflow-hidden">
                <span className="absolute -right-2 -top-4 font-display-hero text-slate-800/40 select-none text-7xl font-extrabold">
                  01
                </span>
                <div>
                  <div className="w-10 h-10 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold mb-4 shadow-md">
                    <span className="material-symbols-outlined">
                      cloud_upload
                    </span>
                  </div>
                  <h3 className="font-headline-md text-slate-100 mb-2">
                    Upload Any PDF
                  </h3>
                  <p className="font-body-sm text-slate-400 leading-relaxed">
                    Drop in standard or scanned PDFs up to 100 MB. Pages,
                    tables, and images are automatically extracted, OCR-processed
                    if needed, and summarized.
                  </p>
                </div>
                <div className="mt-6 pt-3 font-label-code text-xs text-indigo-400 flex items-center gap-1 border-t border-slate-800">
                  <span>Text, Tables &amp; Vision OCR</span>
                  <span className="material-symbols-outlined text-[15px]">
                    arrow_forward
                  </span>
                </div>
              </div>

              {/* Step 2 */}
              <div className="rounded-2xl p-6 bg-slate-900/70 border border-slate-800 shadow-xl flex flex-col justify-between relative overflow-hidden">
                <span className="absolute -right-2 -top-4 font-display-hero text-slate-800/40 select-none text-7xl font-extrabold">
                  02
                </span>
                <div>
                  <div className="w-10 h-10 rounded-lg bg-purple-600 text-white flex items-center justify-center font-bold mb-4 shadow-md">
                    <span className="material-symbols-outlined">chat</span>
                  </div>
                  <h3 className="font-headline-md text-slate-100 mb-2">
                    Ask &amp; Compare Naturally
                  </h3>
                  <p className="font-body-sm text-slate-400 leading-relaxed">
                    Pick a suggested question, type or speak with voice input,
                    click &ldquo;Explain this&rdquo; on any paragraph, or compare
                    multiple PDFs at once.
                  </p>
                </div>
                <div className="mt-6 pt-3 font-label-code text-xs text-purple-400 flex items-center gap-1 border-t border-slate-800">
                  <span>Single or Multi-PDF Q&amp;A</span>
                  <span className="material-symbols-outlined text-[15px]">
                    arrow_forward
                  </span>
                </div>
              </div>

              {/* Step 3 */}
              <div className="rounded-2xl p-6 bg-slate-900/70 border border-slate-800 shadow-xl flex flex-col justify-between relative overflow-hidden">
                <span className="absolute -right-2 -top-4 font-display-hero text-slate-800/40 select-none text-7xl font-extrabold">
                  03
                </span>
                <div>
                  <div className="w-10 h-10 rounded-lg bg-cyan-600 text-white flex items-center justify-center font-bold mb-4 shadow-md">
                    <span className="material-symbols-outlined">task_alt</span>
                  </div>
                  <h3 className="font-headline-md text-slate-100 mb-2">
                    Verify, Listen &amp; Export
                  </h3>
                  <p className="font-body-sm text-slate-400 leading-relaxed">
                    Jump directly to cited pages in the inline PDF viewer,
                    listen to answers in a natural voice, or export your saved
                    discussion to Markdown and JSON.
                  </p>
                </div>
                <div className="mt-6 pt-3 font-label-code text-xs text-cyan-400 flex items-center gap-1 border-t border-slate-800">
                  <span>Markdown &amp; JSON Export</span>
                  <span className="material-symbols-outlined text-[15px]">
                    check
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* WORKSPACE ACCESS & PLANS */}
        <section
          id="pricing"
          className="w-full px-4 sm:px-8 lg:px-12 py-20 border-t border-slate-800/80"
        >
          <div className="max-w-5xl mx-auto flex flex-col gap-10">
            <div className="text-center max-w-xl mx-auto">
              <span className="font-label-code text-xs text-cyan-400 uppercase tracking-wider block mb-1">
                {"// WORKSPACE ACCESS"}
              </span>
              <h2 className="font-headline-xl text-slate-100 mb-3">
                Start Free, Scale Anytime
              </h2>
              <p className="font-body-md text-slate-400 mb-4">
                Every core workspace feature is included out of the box with
                private per-user authentication.
              </p>
            </div>

            {/* Plan Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
              {/* Included Workspace Tier */}
              <div className="rounded-2xl p-6 bg-slate-900 border-2 border-indigo-500/80 flex flex-col justify-between shadow-2xl relative">
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-4 py-0.5 rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 text-slate-950 font-label-code text-[11px] font-bold uppercase tracking-wider shadow-md">
                  Included Now
                </div>
                <div>
                  <div className="flex justify-between items-center mb-3 pt-2">
                    <span className="font-headline-md text-slate-100">
                      Personal Workspace
                    </span>
                    <span className="px-2.5 py-0.5 rounded bg-indigo-950 text-indigo-300 font-label-code text-xs border border-indigo-500/30">
                      Full Feature Set
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1 mb-4">
                    <span className="font-display-hero text-slate-100">$0</span>
                    <span className="text-xs text-slate-500 font-label-code">
                      /free tier
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mb-6">
                    Everything you need to read, search, listen to, and discuss
                    your PDFs privately.
                  </p>
                  <ul className="space-y-3 text-xs text-slate-300">
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-cyan-400 text-[17px]">
                        check
                      </span>
                      Upload searchable or scanned PDFs (up to 100 MB)
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-cyan-400 text-[17px]">
                        check
                      </span>
                      Single &amp; multi-document Compare PDFs chat
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-cyan-400 text-[17px]">
                        check
                      </span>
                      Inline PDF View, Text View &amp; extracted tables
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-cyan-400 text-[17px]">
                        check
                      </span>
                      Natural neural voice playback &amp; microphone dictation
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-cyan-400 text-[17px]">
                        check
                      </span>
                      Saved chat history, share links &amp; .md / .json export
                    </li>
                  </ul>
                </div>
                <Link
                  href="/pdf-discuss"
                  className="mt-8 w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-600 to-indigo-600 hover:opacity-95 text-white text-xs font-semibold text-center shadow-lg transition-all"
                >
                  Open PDF Discuss Workspace
                </Link>
              </div>

              {/* Self-Hosted Tier */}
              <div className="rounded-2xl p-6 bg-slate-900/60 border border-slate-800 flex flex-col justify-between shadow-lg">
                <div>
                  <div className="flex justify-between items-center mb-3 pt-2">
                    <span className="font-headline-md text-slate-100">
                      Self-Hosted Stack
                    </span>
                    <span className="px-2.5 py-0.5 rounded bg-slate-800 font-label-code text-xs text-slate-300">
                      Your Own Keys
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1 mb-4">
                    <span className="font-display-hero text-slate-100">
                      BYO
                    </span>
                    <span className="text-xs text-slate-500 font-label-code">
                      /API keys
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mb-6">
                    Run the Next.js frontend and FastAPI + ChromaDB backend on
                    your own infrastructure.
                  </p>
                  <ul className="space-y-3 text-xs text-slate-300">
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-cyan-400 text-[17px]">
                        check
                      </span>
                      Bring your own Google Gemini API key
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-cyan-400 text-[17px]">
                        check
                      </span>
                      Clerk JWT verification &amp; per-user SQLite isolation
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-cyan-400 text-[17px]">
                        check
                      </span>
                      Docker-ready FastAPI backend + persistent ChromaDB
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-cyan-400 text-[17px]">
                        check
                      </span>
                      Full control over uploaded files &amp; retention rules
                    </li>
                  </ul>
                </div>
                <a
                  href="#console-preview"
                  className="mt-8 w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold text-center transition-colors border border-slate-700"
                >
                  Try Interactive Preview
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* FINAL CTA BANNER */}
        <section className="w-full px-4 sm:px-8 lg:px-12 py-16">
          <div className="max-w-5xl mx-auto rounded-3xl p-8 sm:p-12 bg-gradient-to-br from-indigo-950/80 via-slate-900 to-cyan-950/80 border border-indigo-500/30 shadow-2xl relative overflow-hidden text-center flex flex-col items-center">
            <span className="font-label-code text-xs text-cyan-400 uppercase tracking-wider mb-2 block font-semibold">
              {"// START READING SMARTER"}
            </span>
            <h2 className="font-headline-xl text-slate-100 max-w-2xl mb-4">
              Ready to Chat With Your PDFs?
            </h2>
            <p className="text-sm text-slate-300 max-w-xl mb-8 leading-relaxed">
              Upload a document, explore pages with cross-page search, and get
              verified answers with natural voice playback.
            </p>
            <Link
              href="/pdf-discuss"
              className="inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-400 text-slate-950 font-semibold text-sm shadow-xl hover:opacity-95 transition-all cursor-pointer transform hover:-translate-y-0.5"
            >
              <span>Launch PDF Discuss</span>
              <span className="material-symbols-outlined text-[18px]">
                arrow_forward
              </span>
            </Link>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="w-full bg-[#080b13] py-12 border-t border-slate-800/80">
        <div className="w-full px-4 sm:px-8 lg:px-12 max-w-6xl mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-10">
            <div className="md:col-span-2 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center text-white">
                  <span className="material-symbols-outlined text-[16px]">
                    neurology
                  </span>
                </div>
                <span className="font-headline-sm font-bold text-slate-200">
                  PDF Conversation
                </span>
              </div>
              <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
                AI workspace for reading, searching, listening to, and
                discussing searchable or scanned PDFs with clickable page
                sources.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <span className="px-2.5 py-0.5 bg-slate-900 border border-slate-800 rounded font-label-code text-[10px] text-cyan-400">
                  GEMINI OCR &amp; TTS
                </span>
                <span className="px-2.5 py-0.5 bg-slate-900 border border-slate-800 rounded font-label-code text-[10px] text-purple-400">
                  CLERK AUTH
                </span>
                <span className="px-2.5 py-0.5 bg-slate-900 border border-slate-800 rounded font-label-code text-[10px] text-slate-400">
                  PER-USER ISOLATION
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="font-semibold text-xs text-slate-200 uppercase tracking-wider font-label-code">
                Workspace
              </span>
              <a
                href="#stage-3d"
                className="text-xs text-slate-400 hover:text-slate-200 transition-colors"
              >
                3D Document Space
              </a>
              <a
                href="#console-preview"
                className="text-xs text-slate-400 hover:text-slate-200 transition-colors"
              >
                Interactive Console
              </a>
              <a
                href="#features"
                className="text-xs text-slate-400 hover:text-slate-200 transition-colors"
              >
                Features
              </a>
              <Link
                href="/pdf-discuss"
                className="text-xs text-slate-400 hover:text-slate-200 transition-colors"
              >
                Open PDF Discuss
              </Link>
            </div>

            <div className="flex flex-col gap-2">
              <span className="font-semibold text-xs text-slate-200 uppercase tracking-wider font-label-code">
                Built-In Capabilities
              </span>
              <span className="text-xs text-slate-400">
                Inline PDF &amp; Text View
              </span>
              <span className="text-xs text-slate-400">
                Scanned PDF Vision OCR
              </span>
              <span className="text-xs text-slate-400">
                Multi-PDF Compare &amp; Search
              </span>
              <span className="text-xs text-slate-400">
                Saved History &amp; .md/.json Export
              </span>
            </div>
          </div>

          <div className="pt-6 border-t border-slate-800/60 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
            <span>© 2026 PDF Conversation. All rights reserved.</span>
            <div className="flex items-center gap-4">
              <a href="#features" className="hover:text-slate-300 transition-colors">
                Capabilities
              </a>
              <a href="#how-it-works" className="hover:text-slate-300 transition-colors">
                How It Works
              </a>
              <Link href="/pdf-discuss" className="hover:text-slate-300 transition-colors">
                Workspace
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
